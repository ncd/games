#!/usr/bin/env node
// Balance Lab, skill and character-ability report (roadmap B1): plays all-computer games with the optional skills on, measures every skill and every character
// ability, and plays a share of the games again with one skill of one seat switched off (the paired lift).
//
//   node balance/skillreport.js --board tycoon2:hex --games 1000 --seed 7 --players 2-6 [--lift 2] [--skills a,b,c] [--policy builtin] [--run-id name]
//   node balance/skillreport.js --report <run dir> [--format md,json,csv]      only writes the report again from a finished run
//   npm run balance:skillreport -- <options>
//
// Options (the table setup is the one of balance/simulate.js, see --help there):
//   --board --games --seed --players --chars --max-round --cash --opts [--opts-replace] --balance --out --run-id   (--opts is merged over the defaults, skills: true is always added; see simulate.js)
//   --policy <spec> --alt <spec> --alts <n>   seat policies (balance/policies.js); default the built-in computer (Thường)
//   --lift <n|all>        skills of a game that are played again with the skill removed from one seat; default 2 (all = every skill of the table, about 8 per game)
//   --skills <a,b,..>     picks come from these skills only (default: every wired skill of the mode); a small pool makes pairs and trios dense enough to read
//   --min-combo <n>       finished games a pair / trio row needs to be tested               default 30
//   --format <list>       md, json, csv                                                   default md,json,csv
// Picks are drawn by this tool, uniformly from the pool and independent of the seats' characters: seat s of game i holds two different skills, a pure function of
// (seed, i). Characters and every dice stream are the engine's, so a game and its lift game share the table, the characters, the picks and the dice.
// Lift: for a skill X that a seat picked (the lowest seat holding it is the focal seat), the game is played again with X removed from that seat after the game is set
// up; the seat keeps its other pick. The paired win-rate difference (on - off) of the focal seat uses Newcombe's interval and the exact McNemar test.
//
// Output (balance/runs/<run-id>/, the usual run directory): games.jsonl (the base games, the shape of balance/simulate.js plus `abil`, the events of the character
// abilities), lift.jsonl (the games with one skill off), manifest.json, then skillreport.md / skillreport.json / skillreport-<table>.csv.
// Tooling only: it measures, it does not tune. The statistics are in balance/skillstats.js.
'use strict';
const fs = require('fs');
const path = require('path');
const { DEFAULT_OPTS, parseOpts, optsHint, sameOpts, sameCfg, normalize, loadGames, loadEngine, parseArgs, gameSeed, engineHash, balanceHash, skillsHash, skillsEffective, configHashOf } = require('./simulate.js');
const { runGame, botSeats } = require('./runner.js');
const { makeRng, hash32 } = require('./rng.js');
const Policies = require('./policies.js');
const { wiredOf } = require('./skillsim.js');
const { isFinished, CI_Z } = require('./metrics.js');
const { toCsv, pct, num, level, table } = require('./report.js');
const St = require('./skillstats.js');

const crypto = require('crypto');
// what the games of a run depend on besides the engine files (those are in configHash): the plan and play of this tool and the ability events of skillstats.js
const labHash = () => crypto.createHash('sha256').update('schema' + St.SCHEMA).update(fs.readFileSync(__filename)).update(fs.readFileSync(path.join(__dirname, 'skillstats.js'))).digest('hex').slice(0, 16);
const FORMATS = ['md', 'json', 'csv'];
const MANIFEST = 'manifest.json', GAMES = 'games.jsonl', LIFT = 'lift.jsonl', OUT = 'skillreport';
const ROOT = path.join(__dirname, '..');
const rel = f => path.relative(process.cwd(), f) || '.';

// ── the plan of a game: a pure function of the config and the index ──
// → { index, seed, n, picks: [[a, b] per seat], specs, targets: [{ skill, seat }] (the lift games of this game) }
function pickPool(T, cfg) {
  const team = cfg.opts.mode === 'team', all = wiredOf(T).wired.filter(id => team || !T.SKILLS.byId[id].teamOnly);
  // hidden skills (TycoonSkills.HIDDEN_SKILLS) are out of the default pool; `--skills a,b` names them explicitly
  const pool = cfg.sk.skills ? all.filter(id => cfg.sk.skills.includes(id)) : all.filter(id => !require('../tycoon-skills/skills.js').isHidden(id));
  if (pool.length < 2) throw new Error(`the pick pool has ${pool.length} skill(s); it needs at least 2 wired skills${team ? '' : ' that are not for Team Mode only'}`);
  return pool.sort();
}
function planGame(T, cfg, pool, index) {
  const n = cfg.players[0] + (index % (cfg.players[1] - cfg.players[0] + 1)), rng = makeRng(hash32(cfg.seed + '/skillpicks/' + index)), P = pool.length;
  const picks = Array.from({ length: n }, () => { const a = Math.floor(rng.random('pick') * P); let b = Math.floor(rng.random('pick') * (P - 1)); if (b >= a) b++; return [pool[a], pool[b]]; });
  const first = new Map(); // skill -> lowest seat holding it
  picks.forEach((ids, s) => { for (const id of ids) if (!first.has(id)) first.set(id, s); });
  const cand = [...first.keys()].sort(), r2 = makeRng(hash32(cfg.seed + '/skilllift/' + index));
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(r2.random('lift') * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
  const k = cfg.sk.lift === 'all' ? cand.length : cfg.sk.lift;
  return { index, seed: gameSeed(cfg.seed, index), n, picks, specs: cfg.policy ? Policies.assign(cfg.policy, n, index, cfg.players[1] - cfg.players[0] + 1) : null,
    targets: cand.slice(0, k).sort().map(skill => ({ skill, seat: first.get(skill) })) };
}

// ── one game ──
// off = { skill, seat }: the skill is removed from the seat in the first commit (before any move), so the game is set up exactly as the base game.
// Base game (off null) → the record of balance/simulate.js (+ `abil`); a lift game → { index, skill, seat, ids (what the seat keeps), seed, players, chars, ... }
// hooks (tests only): { commit(ev, G), metric(e), keep: true (do not remove the skill: the leak detector must then fire) }
function playGame(T, cfg, plan, off, hooks = {}) {
  const seats = botSeats(T, plan.n, cfg.chars);
  seats.forEach((x, s) => { if (x) x.skills = plan.picks[s].slice(); });
  const sk = off ? null : {}, abil = off ? null : {};
  // leak: events of the removed skill at its seat (must stay 0: a skill that is off does nothing). A passive 'trigger' also counts only when no other seat holds the skill: a team
  // shield of a mate lands on this seat
  const shared = off ? plan.picks.some((ids, s) => s !== off.seat && ids.includes(off.skill)) : false;
  let first = true, refused = 0, leak = 0;
  const r = runGame(T, { seed: plan.seed, seats, maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts,
    decide: plan.specs ? Policies.makeDecide(T, plan.specs) : null, plays: plan.specs ? Policies.makePlays(T, plan.specs) : null, onReject: plan.specs ? () => refused++ : null,
    onMetric: off ? e => { if (hooks.metric) hooks.metric(e); if (e.id === off.skill && e.seat === off.seat && !(shared && e.kind === 'trigger')) leak++; } : e => { if (hooks.metric) hooks.metric(e); const c = (((sk[e.seat] = sk[e.seat] || {})[e.id] = sk[e.seat][e.id] || {})[e.kind] = sk[e.seat][e.id][e.kind] || { n: 0, value: 0 }); c.n++; c.value += e.value; },
    onCommit: (ev, G) => {
      if (hooks.commit) hooks.commit(ev, G);
      if (first) { first = false; if (off && !hooks.keep) { const P = G.skills.pl[off.seat]; P.ids = P.ids.filter(id => id !== off.skill); } }
      if (abil) for (const e of St.abilityEvents(ev.steps, G)) { const c = (((abil[e.seat] = abil[e.seat] || {})[e.kind] = abil[e.seat][e.kind] || [0, 0])); c[0]++; c[1] += e.value; }
    } });
  const G = r.G, chars = G.pl.map(p => (p ? p.char : null));
  const team = G.mode === 'team' ? { teams: G.seats.map(x => (x ? x.team : null)), winTeam: G.winTeam } : {};
  if (off) return Object.assign({ index: plan.index, skill: off.skill, seat: off.seat, ids: G.skills.pl[off.seat].ids.slice(), seed: plan.seed, players: plan.n, chars, phase: r.phase, winner: r.winner, round: r.round, hash: r.hash, leak }, team);
  const rec = { index: plan.index, seed: plan.seed, players: plan.n, phase: r.phase, winner: r.winner, winnerChar: typeof r.winner === 'number' && G.pl[r.winner] ? G.pl[r.winner].char : null,
    how: r.how, round: r.round, turns: r.turns, ms: r.ms, hash: r.hash, chars, out: G.pl.map(p => (p ? (p.out ? 1 : 0) : null)), steps: r.steps };
  if (G.mode === 'team') { rec.teams = team.teams; rec.winTeam = G.winTeam; rec.teamWorth = []; for (const e of T.teamRanking(G)) rec.teamWorth[e.team] = e.worth; }
  rec.skills = { picks: G.skills.pl.map((p, s) => (G.pl[s] ? plan.picks[s] : null)), stats: sk };
  rec.abil = abil;
  if (plan.specs) { rec.policies = G.pl.map((p, s) => (p ? plan.specs[s] : null)); rec.refused = refused; }
  return rec;
}

// ── configuration ──
function normalizeSkill(o) {
  const liftRaw = o.lift === undefined ? 2 : o.lift;
  const lift = liftRaw === 'all' ? 'all' : Number(liftRaw);
  if (lift !== 'all' && (!Number.isInteger(lift) || lift < 0)) throw new Error(`--lift must be an integer >= 0 or "all" (got ${liftRaw})`);
  const skills = o.skills === undefined ? null : (typeof o.skills === 'string' ? o.skills.split(',').filter(Boolean) : o.skills);
  const minCombo = o['min-combo'] !== undefined ? Number(o['min-combo']) : (o.minCombo !== undefined ? Number(o.minCombo) : St.THRESHOLDS.minCombo);
  if (!Number.isInteger(minCombo) || minCombo < 1) throw new Error('--min-combo must be an integer >= 1');
  const policy = o.policy === undefined ? undefined : (typeof o.policy === 'object' ? o.policy : { base: o.policy, ...(o.alt ? { alt: o.alt, alts: o.alts === undefined ? 1 : Number(o.alts) } : {}) });
  const base = Object.assign({}, o, { policy, opts: Object.assign({}, parseOpts(o.opts), { skills: true }), runId: o.runId || o['run-id'] });
  const n = normalize(base);
  if (!n.cfg.opts.skills || !n.T.SKILLS) throw new Error('this board has no optional skills');
  if (skills) for (const id of skills) if (!n.T.SKILLS.byId[id]) throw new Error(`--skills: unknown skill "${id}"`);
  if (!o.runId && !o['run-id']) { n.runId = 'skills-' + n.runId; n.runDir = path.join(path.dirname(n.runDir), n.runId); }
  n.cfg.sk = { lift, skills: skills ? skills.slice().sort() : null };
  return Object.assign(n, { minCombo });
}

// ── files ──
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
// lift.jsonl: one line per game with a skill off; a half-written last line (killed run) is cut off like in games.jsonl
function loadLift(file, repair) {
  const done = new Map();
  if (!fs.existsSync(file)) return done;
  const text = fs.readFileSync(file, 'utf8'), cut = text.lastIndexOf('\n') + 1;
  if (repair && cut < text.length) fs.truncateSync(file, Buffer.byteLength(text.slice(0, cut)));
  for (const line of text.slice(0, cut).split('\n')) { if (line) { const r = JSON.parse(line); done.set(r.index + '|' + r.skill, r); } }
  return done;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── run ──
// → { runDir, manifest, records, lift, session }. An existing run dir is resumed (finished games are not played again) when its settings are the same.
function run(o, log = () => {}) {
  const { cfg, T, optsInfo, games, runDir, runId } = normalizeSkill(o);
  const pool = pickPool(T, cfg), mf = path.join(runDir, MANIFEST), gf = path.join(runDir, GAMES), lf = path.join(runDir, LIFT);
  const configHash = configHashOf(cfg, T);
  let manifest = null;
  if (fs.existsSync(mf)) {
    manifest = readJson(mf);
    if (manifest.kind !== 'skillreport' || !sameCfg(manifest.cfg, cfg)) throw new Error(`${runDir} exists with other settings; use another --run-id.${manifest.kind === 'skillreport' && !sameOpts(manifest.cfg.opts, cfg.opts) ? optsHint(manifest.cfg.opts, Object.assign({}, parseOpts(o.opts), { skills: true })) : ''}`);
    if (manifest.configHash !== configHash) throw new Error(`${runDir} was played with another engine or balance; use another --run-id`);
    if (manifest.labHash !== labHash()) throw new Error(`${runDir} was played with another version of balance/skillreport.js / skillstats.js (lab ${manifest.labHash}, now ${labHash()}); use another --run-id`);
  } else if (fs.existsSync(gf) || fs.existsSync(lf)) throw new Error(`${runDir} has games without a manifest; use another --run-id`);
  fs.mkdirSync(runDir, { recursive: true });
  const doneG = loadGames(gf, true), doneL = loadLift(lf, true), t0 = Date.now();
  const session = { startedAt: new Date(t0).toISOString(), played: 0, playedLift: 0 };
  const prev = manifest ? manifest.sessions : [];
  const save = (status, extra) => {
    const m = Object.assign({}, manifest || { kind: 'skillreport', schema: St.SCHEMA, labHash: labHash(), runId, createdAt: session.startedAt, cfg, optsDefaults: DEFAULT_OPTS, optsRule: optsInfo.replace ? 'replace' : 'merge', configHash, engineHash: engineHash(cfg.board, cfg), balanceHash: balanceHash(T),
      balanceEffective: T.BAL, skillsHash: skillsHash(T.SKILLS), skillsEffective: skillsEffective(T.SKILLS), ...(Policies.mixesBuiltin(T, cfg.policy) ? { playsPerSeat: true } : {}), pool, node: process.version }, { status, games }, extra);
    m.sessions = prev.concat(session);
    fs.writeFileSync(mf + '.tmp', JSON.stringify(m, null, 2) + '\n'); fs.renameSync(mf + '.tmp', mf);
    return m;
  };
  save('running');
  let bufG = [], bufL = [];
  const flush = () => { if (bufG.length) { fs.appendFileSync(gf, bufG.join('')); bufG = []; } if (bufL.length) { fs.appendFileSync(lf, bufL.join('')); bufL = []; } };
  try {
    for (let i = 0; i < games; i++) {
      const plan = planGame(T, cfg, pool, i);
      if (!doneG.has(i)) { const r = playGame(T, cfg, plan, null); doneG.set(i, r); bufG.push(JSON.stringify(r) + '\n'); session.played++; }
      for (const t of plan.targets) {
        if (doneL.has(i + '|' + t.skill)) continue;
        const r = playGame(T, cfg, plan, t); doneL.set(i + '|' + t.skill, r); bufL.push(JSON.stringify(r) + '\n'); session.playedLift++;
      }
      if (bufG.length + bufL.length >= 50) flush();
      if ((i + 1) % Math.max(1, Math.ceil(games / 10)) === 0) log(`  ${i + 1}/${games}`);
    }
  } finally { flush(); }
  session.wallMs = Date.now() - t0; session.finishedAt = new Date().toISOString();
  const records = [...doneG.values()].filter(r => r.index < games).sort((a, b) => a.index - b.index);
  const lift = [...doneL.values()].filter(r => r.index < games).sort((a, b) => a.index - b.index || (a.skill < b.skill ? -1 : 1));
  const counts = { games: records.length, over: records.filter(isFinished).length, unfinished: records.filter(r => !isFinished(r)).length, liftGames: lift.length };
  manifest = save(records.length === games ? 'complete' : 'incomplete', { counts });
  return { runDir, manifest, records, lift, session, minCombo: o['min-combo'] || o.minCombo };
}

// ── report ──
function loadRun(target) {
  const dir = path.resolve(target), mf = path.join(dir, MANIFEST);
  if (!fs.existsSync(mf)) throw new Error('manifest.json not found in ' + dir);
  const manifest = readJson(mf);
  if (manifest.kind !== 'skillreport') throw new Error(`${dir} is not a skill report run (made by balance/skillreport.js)`);
  const records = [...loadGames(path.join(dir, GAMES), false).values()].sort((a, b) => a.index - b.index);
  if (!records.length) throw new Error('no games in ' + dir);
  return { dir, manifest, records, lift: [...loadLift(path.join(dir, LIFT), false).values()] };
}
function buildReport({ dir, manifest, records, lift }, thresholds = {}) {
  const T = loadEngine(manifest.cfg.board, manifest.cfg.balance), names = Object.fromEntries(T.CHARS.map(c => [c.id, c.name]));
  const tables = St.buildSkillTables(records, lift, { registry: T.SKILLS, wired: wiredOf(T).wired, pool: manifest.pool, roster: T.CHARS.map(c => c.id), names, thresholds });
  const { runId, createdAt, status, cfg, games, git } = manifest;
  return { dir, run: { runId, createdAt, status, board: cfg.board, seed: cfg.seed, players: cfg.players, maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts, policy: cfg.policy || null, chars: cfg.chars,
    balance: cfg.balance, sk: cfg.sk, games, recorded: records.length, liftGames: lift.length, engineHash: manifest.engineHash, balanceHash: manifest.balanceHash, skillsHash: manifest.skillsHash, git: git || null },
  names, skillNames: Object.fromEntries(T.SKILLS.ids.map(id => [id, T.SKILLS.byId[id].nameVi])), ciZ: CI_Z, tables };
}

// CSV tables: the Markdown report shows the same rows
const csvTables = rep => {
  const t = rep.tables, rate = r => ({ games: r.games, wins: r.wins, rate: r.rate, ci_low: r.ci && r.ci[0], ci_high: r.ci && r.ci[1], fair: r.fair, diff: r.diff });
  const combo = fam => t.combos[fam].filter(r => r.games >= t.thresholds.comboListMin).map(r => Object.assign({ key: r.key, picked: r.picked }, rate(r), { tested: r.tested ? 1 : 0, ci_adj_low: r.ciAdj && r.ciAdj[0], ci_adj_high: r.ciAdj && r.ciAdj[1], flag: r.side || '' }));
  return {
    skills: t.skills.map(r => Object.assign({ skill: r.id, name: r.name, wired: r.wired ? 1 : 0, in_pool: r.inPool ? 1 : 0, picked: r.picked }, rate(r), { flag: r.side || '', use: r.use, trigger: r.trigger, blocked: r.blocked, wasted: r.wasted,
      active_picks: r.active, active_share: r.activeShare, use_per_pick: r.usePerPick, trigger_per_pick: r.triggerPerPick, value_per_use: r.valuePerUse, value_per_trigger: r.valuePerTrigger })),
    skill_lift: t.lift.map(r => ({ skill: r.id, lift_games: r.played, paired_games: r.n, wins_on: r.winsOn, wins_off: r.winsOff, only_on: r.onlyOn, only_off: r.onlyOff, rate_on: r.rateOn, rate_off: r.rateOff, lift: r.diff,
      ci_low: r.ci && r.ci[0], ci_high: r.ci && r.ci[1], ci99_low: r.ciWide && r.ciWide[0], ci99_high: r.ciWide && r.ciWide[1], p_mcnemar: r.p, identical_games: r.identical, flag: r.side || '' })),
    abilities: t.abilities.map(r => Object.assign({ char: r.char, name: r.name, events: r.events, seat_games: r.seatGames }, rate(r), { flag: r.side || '', event_count: r.eventCount, events_per_game: r.eventsPerGame, games_with_event: r.anyShare })),
    ability_events: t.abilityKinds.map(r => ({ char: r.char, event: r.kind, unit: r.unit, seat_games: r.seatGames, count: r.n, per_game: r.perGame, games_with: r.gamesWith, share: r.share, value: r.value, mean_value: r.meanValue })),
    combos_pair: combo('pair'), combos_char_skill: combo('char-skill'), combos_trio: combo('trio'),
    anomalies: t.anomalies.map(a => ({ severity: a.severity, kind: a.kind, subject: a.subject, message: a.message })),
  };
};

const pp = x => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' pp');
const ciOf = c => (c ? `[${pct(c[0])}, ${pct(c[1])}]` : '-');
const ciPp = c => (c ? `[${pp(c[0])}, ${pp(c[1])}]` : '-');
const flagOf = s => (s ? (s === 'high' ? 'HIGH' : 'LOW') : '');

function renderMarkdown(rep) {
  const t = rep.tables, th = t.thresholds, r = rep.run, o = [`# Skill and ability report${r.runId ? ': ' + r.runId : ''}`, ''];
  o.push(`- Board \`${r.board}\`, base seed ${r.seed}, players ${r.players[0] === r.players[1] ? r.players[0] : r.players.join('-')}, round limit ${r.maxRound}, ${r.opts.mode === 'team' ? 'Team Mode' : 'Solo'}, `
    + `bots ${r.policy ? JSON.stringify(r.policy) : 'built-in computer (Thường)'}, picks drawn uniformly from ${r.sk.skills ? r.sk.skills.join(', ') : 'every wired skill of the mode'}`);
  o.push(`- ${t.games} games (${t.finished} finished); ${t.summary.liftGames} games replayed with one skill off (${r.sk.lift} per game); engine ${r.engineHash}, balance ${r.balanceHash}, skills ${r.skillsHash}`);
  o.push(`- Rates come with a ${level(CI_Z)} Wilson interval; a flag uses ${level(th.z)}. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.`);
  o.push('- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". '
    + `${t.summary.inPool * 2 + t.abilities.length} rows are looked at together: at ${level(th.z)} about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.`);

  o.push('', '## Anomalies', '');
  o.push(`Flags: win rate or paired lift whose ${level(th.z)} interval excludes the fair share / 0 (rows with at least ${th.minPicks} games, ${th.minPairs} pairs), a wired skill or ability that never fires, a skill picked too rarely to read; `
    + `pair / trio rows (at least ${th.minCombo} games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).`, '');
  o.push(t.anomalies.length ? t.anomalies.map(a => `- **${a.severity}** \`${a.kind}\`: ${a.message}`).join('\n') : '_No anomalies._');

  const sk = id => (rep.skillNames[id] ? `${id} (${rep.skillNames[id]})` : id);
  o.push('', '## Skills: win rate of the seats that picked it', '');
  o.push(table(['Skill', 'In the pool', 'Picked', 'Finished', 'Wins', 'Win rate', '95% CI', 'Fair', 'Diff', 'Flag'],
    t.skills.map(x => [sk(x.id), x.inPool ? 'yes' : x.wired ? 'no (other mode / --skills)' : 'no (not wired)', x.picked, x.games, x.wins, pct(x.rate), ciOf(x.ci), pct(x.fair), pp(x.diff), flagOf(x.side)])));
  o.push('', '## Skills: what they did (telemetry of the seats that picked them)', '');
  o.push(table(['Skill', 'Picked', 'Use', 'Trigger', 'Blocked', 'Wasted', 'Use / pick', 'Trigger / pick', 'Picks that did something', 'Value / use', 'Value / trigger'],
    t.skills.filter(x => x.inPool || x.picked).map(x => [sk(x.id), x.picked, x.use, x.trigger, x.blocked, x.wasted, num(x.usePerPick, 2), num(x.triggerPerPick, 2), pct(x.activeShare), num(x.valuePerUse), num(x.valuePerTrigger)])));
  o.push('', 'Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.');

  o.push('', '## Skills: paired lift (skill on - skill off, same game)', '');
  if (!t.lift.length) o.push('_No lift games (run with --lift >= 1)._');
  else {
    o.push(table(['Skill', 'Paired games', 'Wins on', 'Wins off', 'Only on', 'Only off', 'Rate on', 'Rate off', 'Lift', '95% CI', 'p (McNemar)', 'Same game', 'Flag'],
      t.lift.map(x => [sk(x.id), x.n, x.winsOn, x.winsOff, x.onlyOn, x.onlyOff, pct(x.rateOn), pct(x.rateOff), pp(x.diff), ciPp(x.ci), x.p === null ? '-' : x.p.toFixed(3), pct(x.identicalShare, 0), flagOf(x.side)])));
    o.push('', 'Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). '
      + 'The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.');
  }

  const rateHead = first => [first, 'Games', 'Wins', 'Win rate', '95% CI', 'Fair', 'Diff', 'Flag'];
  o.push('', '## Character abilities: win rate and events', '');
  o.push(table(rateHead('Character').concat(['Events', 'Events / game', 'Games with an event']),
    t.abilities.map(x => [x.name ? `${x.char} (${x.name})` : x.char, x.games, x.wins, pct(x.rate), ciOf(x.ci), pct(x.fair), pp(x.diff), flagOf(x.side), x.events === 'steps' ? x.eventCount : x.events, x.events === 'steps' ? num(x.eventsPerGame, 2) : '-', x.events === 'steps' ? pct(x.anyShare) : '-'])));
  o.push('', 'Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.');
  o.push('', '## Character abilities: events by kind', '');
  o.push(table(['Character', 'Event', 'Unit', 'Count', 'Per game', 'Games with it', 'Value', 'Value / event'],
    t.abilityKinds.map(x => [x.char, x.kind, x.unit, x.n, num(x.perGame, 2), pct(x.share), num(x.value, 0), num(x.meanValue)])));

  const fam = { pair: ['Pairs of skills (the two picks of a seat)', 'Skills'], 'char-skill': ['Character with one skill', 'Character + skill'], trio: ['Trios (character with both picks)', 'Character + skills'] };
  o.push('', '## Pairs and trios', '');
  o.push(`A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need ${th.minCombo} finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise ${pct(th.comboAlpha, 0)}), `
    + 'so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.');
  for (const [k, [title, head]] of Object.entries(fam)) {
    const s = t.comboSummary[k], rows = t.combos[k];
    o.push('', `### ${title}`, '', `${s.observed} combinations seen, ${s.listed} with at least ${th.comboListMin} finished games, ${s.tested} with at least ${th.minCombo} (tested${s.zAdj ? `, corrected z ${s.zAdj.toFixed(2)} over ${s.totalTested} rows of the three tables` : ', no corrected interval'}); most games for one combination ${s.maxGames}, median ${s.medianGames}; ${s.flagged} flagged.`);
    const show = rows.filter(x => x.games >= th.comboListMin).slice(0, th.topCombos);
    if (show.length) o.push('', table([head, 'Games', 'Wins', 'Win rate', '95% CI', 'Fair', 'Diff', 'Corrected CI', 'Flag'], show.map(x => [x.key, x.games, x.wins, pct(x.rate), ciOf(x.ci), pct(x.fair), pp(x.diff), ciOf(x.ciAdj), flagOf(x.side)])), '', `Top ${show.length} by games; the CSV file has every listed row.`);
  }
  return o.join('\n') + '\n';
}

function writeReport(rep, formats, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const files = [], put = (name, text) => { const f = path.join(outDir, name); fs.writeFileSync(f, text); files.push(f); };
  if (formats.includes('md')) put(OUT + '.md', renderMarkdown(rep));
  const r6 = (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  if (formats.includes('json')) put(OUT + '.json', JSON.stringify({ run: rep.run, names: rep.names, skillNames: rep.skillNames, ciZ: rep.ciZ, ...rep.tables }, r6, 2) + '\n');
  if (formats.includes('csv')) for (const [name, rows] of Object.entries(csvTables(rep))) put(`${OUT}-${name}.csv`, toCsv(rows));
  return files;
}

function summary(rep) {
  const t = rep.tables, w = t.skills.filter(x => x.inPool), warn = t.anomalies.filter(a => a.severity === 'warn');
  const o = [`${rep.run.runId}: ${t.games} games (${t.finished} finished), ${t.summary.liftGames} lift games over ${t.summary.liftSkills} skills; ${w.length} skills in the pool, ${t.abilities.length} characters`];
  const lifts = t.lift.filter(x => x.n).sort((a, b) => b.diff - a.diff);
  if (lifts.length) o.push(`  paired lift: best ${lifts[0].id} ${pp(lifts[0].diff)} (n ${lifts[0].n}), worst ${lifts[lifts.length - 1].id} ${pp(lifts[lifts.length - 1].diff)} (n ${lifts[lifts.length - 1].n}); the extremes of ${lifts.length} skills are biased upward / downward by chance: read the interval, not the rank`);
  const cs = t.comboSummary;
  o.push(`  combinations tested (>= ${t.thresholds.minCombo} games): pairs ${cs.pair.tested}/${cs.pair.observed}, character+skill ${cs['char-skill'].tested}/${cs['char-skill'].observed}, trios ${cs.trio.tested}/${cs.trio.observed}`);
  o.push(`  anomalies: ${t.anomalies.length ? t.anomalies.length + ' (' + warn.length + ' warn)' : 'none'}`);
  for (const a of warn.slice(0, 6)) o.push('    - ' + a.message);
  return o.join('\n');
}

async function main(argv) {
  const a = parseArgs(argv);
  if (a.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  const formats = (a.format || FORMATS.join(',')).split(',').map(s => s.trim()).filter(Boolean);
  for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`--format: unknown format "${f}" (md, json, csv)`);
  if (!formats.length) throw new Error('--format is empty');
  const th = a['min-combo'] !== undefined ? { minCombo: Number(a['min-combo']) } : {};
  let dir;
  if (a.report !== undefined) dir = path.resolve(a.report);
  else {
    const t0 = Date.now();
    const res = run(Object.assign({}, a), m => console.error(m));
    dir = res.runDir;
    console.log(`${res.manifest.runId}: ${res.records.length} games + ${res.lift.length} lift games (${res.session.played} and ${res.session.playedLift} played now in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
  const rep = buildReport(loadRun(dir), th), files = writeReport(rep, formats, dir);
  console.log(summary(rep));
  console.log(`  wrote ${rel(dir)}/{${files.map(f => path.basename(f)).join(', ')}}`);
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { run, planGame, pickPool, playGame, normalizeSkill, loadRun, buildReport, renderMarkdown, csvTables, writeReport, summary, loadLift };
