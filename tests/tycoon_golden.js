// Golden trace of the rules (roadmap S2-B, docs/design/skills-engine-integration.md §3.4 / §7): the all-computer games below are played on the
// Balance Lab's runner (virtual clock, built-in computer, seeded random) and compared with a trace recorded from the engine BEFORE the skill
// hooks existed. Any change of the rules, of a random draw (count, order or stream) or of a key of G shows up here, which the other tests cannot
// see (they compare the engine with itself). Recording is a deliberate act: only re-record when a rule change is meant to change the games.
//   node tests/tycoon_golden.js [verify] [board ...]    compare with tests/golden/<board>.json (default: every board)
//   node tests/tycoon_golden.js record [board ...]      (re)write the golden files from the engine as it is now
// boards: tycoon-hex | tycoon2:square | tycoon2:hex (tycoon = tycoon2:square)
//
// What a golden file holds (tests/golden/<board>.json, one case per line):
//   per game  - the setup (players, seed, mode, cash, options, characters), the result (phase, winner, win team / how, round, turns), the Lab hash
//               (balance/runner.js `hash`), the number of commits and steps, and the draws taken from every random stream
//               { tag: [values drawn, calls] } (counted through T.setRng with a wrapper around balance/rng.js), plus the hash of the final G;
//   hashed    - a chain over EVERY commit: h = sha256(h + JSON(commit event: type, seat, steps) + JSON(whole G after the commit)); it is stored
//               at every 16th commit and at the end ("checkpoints"), so a drift is localised to a window of 16 commits;
//   in full   - the cases named full-*: every commit event as JSON plus the hash of G after it, so the first different commit is shown.
// Bot names (G.seats[].name) come from a list shuffled with Math.random at module load, so they differ between processes: they are removed
// from everything that is hashed or stored. Nothing else is removed from a skills-off game: a new key on G or G.pl[s] changes the hash.
//
// Skills (S2-B): the same games are played with skills switched on and every seat's picks empty (opts.skills = { picks: 'none' }): the whole
// trace must be identical except for G.skills / G.skillsOn, and nothing may be drawn from the new 'skillpick' stream. The scaffolding checks
// (section B, run when no board is named) cover the rest of S2-B.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const { runGame, botSeats } = require('../balance/runner.js');

const DIR = path.join(__dirname, 'golden');
const BOARDS = ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
const FILE = b => path.join(DIR, b.replace(':', '-') + '.json');
const CHECK_EVERY = 16; // commits between two stored chain checkpoints

const load = board => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// ── what is played ──
const OPTSETS = [
  { name: 'all-luck', cash: 'luck', maxRound: 25, opts: { mortOn: true, aucOn: true, loanOn: true }, chars: [] },
  { name: 'double-noev', cash: 'double', maxRound: 12, opts: { noEv: true, aucOn: true }, chars: [] },
  { name: 'base-chars', cash: 'base', maxRound: 25, opts: { mortOn: true, aucOn: true, loanOn: true }, chars: ['racer', 'dancer', 'monkey', 'insurer', 'hacker', 'police'] },
];
const SEEDS = [1, 2, 3, 4];
function casesOf(T) {
  const cases = [], mk = (id, mode, players, seed, set, full, maxRound) => cases.push({ id, mode, players, seed, set: set.name, cash: set.cash, maxRound: maxRound || set.maxRound,
    opts: Object.assign({}, set.opts, mode === 'team' ? { mode: 'team' } : {}), chars: set.chars.slice(0, players), full: !!full });
  for (const mode of ['solo', 'team']) {
    for (const n of mode === 'solo' ? [2, 4, 6].filter(n => n <= T.NS) : [4, 6].filter(n => T.TEAM_SIZES.includes(n))) {
      for (const seed of SEEDS) { const set = OPTSETS[(seed + n) % OPTSETS.length]; mk(`${mode}-${n}p-s${seed}-${set.name}`, mode, n, seed, set); }
    }
  }
  // short games kept in full (every commit event stored)
  mk('full-solo-2p-s5', 'solo', 2, 5, OPTSETS[0], true, 4);
  mk('full-team-4p-s6', 'team', 4, 6, OPTSETS[0], true, 3);
  return cases;
}

// ── playing one game with instrumentation ──
// variant: 'off' (skills not requested), 'empty' (skills on, nobody picks), 'random' (skills on, random picks from the 'skillpick' stream)
const SKILL_KEYS = ['skills', 'skillsOn'];
function play(T, c, variant) {
  const draws = {}, origSetRng = T.setRng;
  const wrap = r => {
    const bump = (tag, n) => { const e = draws[tag || 'misc'] || (draws[tag || 'misc'] = [0, 0]); e[0] += n; e[1]++; };
    return { seed: r.seed, random: tag => { bump(tag, 1); return r.random(tag); }, u8: tag => { bump(tag, 1); return r.u8(tag); }, u32s: (n, tag) => { bump(tag, n); return r.u32s(n, tag); } };
  };
  T.setRng = r => origSetRng(r ? wrap(r) : r); // the runner calls T.setRng(makeRng(seed)); restored below
  let h = '', commits = 0, nSteps = 0;
  const checkpoints = [], full = [];
  let curG = null;
  // replacer: bot names are removed everywhere; with skills on, G.skills / G.skillsOn are removed from the top level (compared separately)
  const strip = function (k, v) {
    if (k === 'name' && this && this.type === 'bot') return undefined;
    if (variant !== 'off' && this === curG && SKILL_KEYS.includes(k)) return undefined;
    return v;
  };
  const opts = Object.assign({}, c.opts, variant === 'empty' ? { skills: { picks: 'none' } } : variant === 'random' ? { skills: true } : {});
  let events = 0;
  try {
    const r = runGame(T, { seed: c.seed, seats: botSeats(T, c.players, c.chars), maxRound: c.maxRound, cash: c.cash, opts,
      onMetric: variant === 'random' ? () => { events++; } : null,
      onCommit: (ev, G) => {
        curG = G;
        const evS = JSON.stringify(ev, strip), gS = JSON.stringify(G, strip), gh = sha(gS);
        h = sha(h + evS + '\n' + gS);
        commits++; nSteps += (ev.steps || []).length;
        if (c.full) full.push({ ev: JSON.parse(evS), g: gh.slice(0, 12) });
        if (commits % CHECK_EVERY === 0) checkpoints.push(h.slice(0, 12));
      } });
    curG = r.G;
    const G = r.G, P = G.pl;
    const out = {
      phase: r.phase, winner: r.winner, winTeam: G.winTeam, how: r.how, round: r.round, turns: r.turns, labHash: r.hash, commits, steps: nSteps,
      final: { cash: P.map(p => p && p.cash), pos: P.map(p => p && p.pos), laps: P.map(p => p && p.laps), out: P.map(p => (p ? +p.out : null)), char: P.map(p => p && p.char),
        owners: G.props.map(p => (p ? p.owner : null)).join(','), pot: G.pot, seq: G.seq, turnNo: G.turnNo },
      gHash: sha(JSON.stringify(G, strip)).slice(0, 16), chain: h.slice(0, 16), checkpoints,
      draws: Object.fromEntries(Object.keys(draws).sort().map(k => [k, draws[k]])),
    };
    if (c.full) out.commitsFull = full;
    out.hasSkills = [!!G.skills, G.skillsOn === true, Object.keys(G).filter(k => SKILL_KEYS.includes(k)).length];
    if (variant === 'random') out.events = events;
    return out;
  } finally { T.setRng = origSetRng; }
}

// ── comparing ──
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const brief = x => { const s = JSON.stringify(x) ?? 'undefined'; return s.length > 220 ? s.slice(0, 220) + '…' : s; };
function diff(want, got, ignoreSkillpick) {
  const d = [];
  for (const k of ['phase', 'winner', 'winTeam', 'how', 'round', 'turns', 'labHash', 'commits', 'steps', 'final', 'gHash', 'chain']) if (!same(want[k], got[k])) d.push(`${k}: want ${brief(want[k])}, got ${brief(got[k])}`);
  const gd = Object.assign({}, got.draws); if (ignoreSkillpick) delete gd.skillpick;
  if (!same(want.draws, gd)) {
    const tags = [...new Set([...Object.keys(want.draws), ...Object.keys(gd)])].filter(t => !same(want.draws[t], gd[t]));
    d.push('draws differ on stream(s) ' + tags.map(t => `${t} (want ${brief(want.draws[t])}, got ${brief(gd[t])})`).join(', '));
  }
  if (!same(want.checkpoints, got.checkpoints)) {
    const i = want.checkpoints.findIndex((x, j) => x !== got.checkpoints[j]);
    d.push(`first different chain checkpoint at commit ${(i < 0 ? Math.min(want.checkpoints.length, got.checkpoints.length) : i + 1) * CHECK_EVERY} (the drift is in the 16 commits before it)`);
  }
  if (want.commitsFull && got.commitsFull) {
    const n = Math.max(want.commitsFull.length, got.commitsFull.length);
    for (let i = 0; i < n; i++) {
      const w = want.commitsFull[i], g = got.commitsFull[i];
      if (!same(w, g)) { d.push(`first different commit: #${i}${w && g && same(w.ev, g.ev) ? ' (same event, other G)' : ''}\n      want ${brief(w)}\n      got  ${brief(g)}`); break; }
    }
  }
  return d;
}

// ── record / verify ──
function record(board) {
  const T = load(board), cases = casesOf(T), rows = [];
  for (const c of cases) {
    const r = play(T, c, 'off');
    if (r.phase !== 'over') throw new Error(`${board} ${c.id}: game did not finish (${r.phase}); not recorded`);
    if (r.hasSkills[2] !== 0) throw new Error(`${board} ${c.id}: G already has skill keys; record from the engine without skills`);
    delete r.hasSkills;
    // run twice: a trace that depends on anything but the seed cannot be a golden trace
    const again = play(T, c, 'off'); delete again.hasSkills;
    if (!same(r, again)) throw new Error(`${board} ${c.id}: two runs in this process differ`);
    rows.push(Object.assign({ id: c.id, mode: c.mode, players: c.players, seed: c.seed, cash: c.cash, maxRound: c.maxRound, opts: c.opts, chars: c.chars }, r));
  }
  let git = ''; try { git = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { /* not a git checkout */ }
  const engineFile = board === 'tycoon-hex' ? 'tycoon-hex/engine.js' : 'tycoon2/engine.js';
  const head = { version: 1, board, checkEvery: CHECK_EVERY, recordedFrom: git, engineFile, engineSha256: sha(fs.readFileSync(path.join(__dirname, '..', engineFile))).slice(0, 16), games: rows.length };
  const text = '{\n"head": ' + JSON.stringify(head) + ',\n"cases": [\n' + rows.map(r => {
    const full = r.commitsFull; if (!full) return JSON.stringify(r);
    const rest = Object.assign({}, r); delete rest.commitsFull;
    return JSON.stringify(rest).slice(0, -1) + ',\n"commitsFull": [\n' + full.map(x => JSON.stringify(x)).join(',\n') + '\n]}';
  }).join(',\n') + '\n]\n}\n';
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE(board), text);
  console.log(`recorded ${board}: ${rows.length} games, ${rows.reduce((a, r) => a + r.commits, 0)} commits -> ${path.relative(process.cwd(), FILE(board))} (${text.length} bytes)`);
}

let bad = 0;
const fail = m => { bad++; if (bad <= 30) console.log('FAIL', m); else if (bad === 31) console.log('... (further failures not printed)'); };
function verify(board) {
  if (!fs.existsSync(FILE(board))) { fail(`${board}: no golden file ${FILE(board)} (node tests/tycoon_golden.js record)`); return; }
  const gold = JSON.parse(fs.readFileSync(FILE(board), 'utf8')), T = load(board), cases = casesOf(T);
  if (gold.cases.length !== cases.length || cases.some((c, i) => gold.cases[i].id !== c.id)) { fail(`${board}: the golden file does not list the games this test plays (re-record only if the matrix changed on purpose)`); return; }
  const skills = !!T.SKILLS;
  let nOff = 0, nEmpty = 0, nRandom = 0, nUsed = 0, commits = 0;
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i], want = gold.cases[i], where = `${board} ${c.id}`;
    const off = play(T, c, 'off');
    if (off.hasSkills[2] !== 0) fail(`${where}: a skills-off game has G.skills / G.skillsOn`);
    for (const m of diff(want, off, false)) fail(`${where} [skills off]: ${m}`);
    nOff++; commits += off.commits;
    if (!skills) continue;
    // skills on, nobody picks: identical trace, G.skills present, no draw on the new stream
    const e = play(T, c, 'empty');
    if (!(e.hasSkills[0] && e.hasSkills[1])) fail(`${where} [skills on, empty picks]: G.skills / G.skillsOn missing`);
    for (const m of diff(want, e, false)) fail(`${where} [skills on, empty picks]: ${m}`);
    if (e.draws.skillpick) fail(`${where} [skills on, empty picks]: drew from the 'skillpick' stream`);
    nEmpty++;
    // random picks: the built-in computer now uses skills (S3, simple rules) and some passive skills act without a choice (Mãi Lộ), so a game where any skill fired
    // (a telemetry event) is a different game on purpose: it must only finish. A game where nothing fired is the skills-off game except for the 'skillpick' draws
    // (players x pool size values; the pool leaves out the hidden skill: 21 solo, 25 team)
    {
      const r = play(T, c, 'random'), pool = (c.mode === 'team' ? 25 : 21) * c.players; // 27 skills (ENG-7: Điều Khiển) minus the two hidden ones (Đóng Băng, Cướp Đường): 25 in Team Mode, 21 in Solo
      if (r.events) { nUsed++; if (r.phase !== 'over') fail(`${where} [skills on, random picks]: a game where skills fired did not finish`); }
      else for (const m of diff(want, r, true)) fail(`${where} [skills on, random picks]: ${m}`);
      if (!r.draws.skillpick || r.draws.skillpick[0] !== pool || r.draws.skillpick[1] !== c.players) fail(`${where} [random picks]: 'skillpick' draws ${brief(r.draws.skillpick)}, want [${pool}, ${c.players}]`);
      nRandom++;
    }
  }
  console.log(`${board}: ${nOff} games / ${commits} commits identical to the golden trace (skills off)` +
    (skills ? `; skills on with empty picks: ${nEmpty} identical; with random picks: ${nRandom - nUsed} identical (only 'skillpick' draws added), ${nUsed} with skills fired (finished)` : '; engine has no skills yet'));
}

// ── B. S2-B scaffolding: loading, the reserved `skills` key, freshGame picks, the Lab ──
const KEYS_G = ['phase', 'lift', 'seats', 'pl', 'props', 'turn', 'dice', 'doubles', 'again', 'step', 'visit', 'pick', 'debt', 'spy', 'gold', 'deck', 'deckPos', 'turnNo', 'pot', 'round', 'maxRound',
  'winner', 'winTeam', 'winHow', 'seq', 'noEv', 'mortOn', 'aucOn', 'loanOn', 'ev', 'evLast', 'mode', 'cash']; // G of a skills-off game, as recorded in the golden trace
const KEYS_PL = ['pos', 'cash', 'jail', 'bus', 'laps', 'rolls', 'hold', 'out', 'char']; // + luck for seats that got the luck bonus
const throwsRe = (f, re, m) => { let e = null; try { f(); } catch (x) { e = x; } if (!e || (re && !re.test(e.message))) fail(`${m}: ${e ? 'threw ' + e.message : 'did not throw'}`); };
const okB = (c, m) => { if (!c) fail(m); };
async function scaffold() {
  const SKM = require('../tycoon-skills/skills.js'), vm = require('vm'), os = require('os');
  const mkSeats = (T, n, extra) => Array.from({ length: T.NS }, (_, k) => (k < n ? Object.assign({ type: 'bot', name: null, char: null }, extra && extra[k]) : null));
  for (const board of BOARDS) {
    const T = load(board), w = `${board} scaffold`, [dir, map] = board.split(':');
    const withOvr = o => (dir === 'tycoon-hex' ? require('../tycoon-hex/engine.js').withBalance(o) : require('../tycoon2/engine.js').forMap(map, o));
    // loading: the registry in use is the module's default one; skills-off games carry nothing
    okB(T.SKILLS === SKM.REGISTRY && typeof T.sk === 'function', `${w}: T.SKILLS is not the default registry of tycoon-skills/skills.js`);
    const g0 = T.freshGame(mkSeats(T, 3), 25, 'luck', {});
    okB(same(Object.keys(g0), KEYS_G), `${w}: keys of a skills-off G changed: ${Object.keys(g0)}`);
    okB(g0.pl.every(p => Object.keys(p).filter(k => k !== 'luck').join() === KEYS_PL.join()), `${w}: keys of G.pl[s] changed`);
    for (const off of [undefined, false, null, 0]) okB(same(Object.keys(T.freshGame(mkSeats(T, 3), 25, 'luck', { skills: off })), KEYS_G), `${w}: opts.skills = ${off} is not "off"`);
    okB(T.sk(g0) === null && T.sk(null) === null && T.sk({ skills: {} }) === null, `${w}: sk(G) must be null without skillsOn`);

    // reserved key `skills` of withBalance / forMap
    const ovr = { kimdan: { params: { refundRate: 0.4 } }, sucdia: { params: { maxSteps: 6 } } };
    const T2 = withOvr({ skills: ovr });
    okB(T2.SKILLS.byId.kimdan.params.refundRate === 0.4 && T2.SKILLS.byId.sucdia.params.maxSteps === 6 && T2.SKILLS.byId.kimdan.params.minPaymentV0 === 0.1, `${w}: skills overrides not applied`);
    okB(T.SKILLS.byId.kimdan.params.refundRate === 0.3 && SKM.REGISTRY.byId.kimdan.params.refundRate === 0.3, `${w}: a skills override leaked into the default engine / registry`);
    okB(same(T2.BAL, T.BAL) && !('skills' in T2.BAL), `${w}: the reserved key must not enter BAL`);
    const T3 = withOvr({ MC_MULT: 3, skills: { songlong: { params: { shields: 2 } } } });
    okB(T3.MC_MULT === 3 && T3.BAL.MC_MULT === 3 && T3.SKILLS.byId.songlong.params.shields === 2, `${w}: balance numbers and skills overrides together`);
    okB(withOvr({ skills: null }).SKILLS === SKM.REGISTRY && withOvr({ skills: undefined }).SKILLS === SKM.REGISTRY, `${w}: skills null / undefined = the default registry`);
    okB(same(withOvr({ skills: {} }).SKILLS, SKM.REGISTRY), `${w}: skills {} gives the same data`);
    throwsRe(() => withOvr({ NOPE: 1, skills: {} }), /unknown balance key NOPE/, `${w}: unknown balance keys are still rejected next to skills`);
    for (const [bad, why] of [[{ nope: { params: {} } }, 'unknown skill'], [{ kimdan: { params: { nope: 1 } } }, 'unknown param'], [{ kimdan: { params: { refundRate: 2 } } }, 'out of range'],
      [{ kimdan: { params: { uses: 1.5 } } }, 'non-integer count'], [{ kimdan: { params: { refundRate: '0.4' } } }, 'string'], [{ kimdan: { variant: 'x' } }, 'unknown variant'], [{ kimdan: { nope: 1 } }, 'unknown field'],
      [{ sucdia: { params: { minSteps: 5 } } }, 'contradicting params'], [5, 'not an object'], [[], 'array'], ['kimdan', 'string'], [{ constructor: {} }, 'prototype name']])
      throwsRe(() => withOvr({ skills: bad }), /withSkillParams/, `${w}: skills override rejected (${why})`);
    // a skills override changes nothing in a game without skills
    const seats = botSeats(T, 3), ref = runGame(T, { seed: 9, seats, opts: { mortOn: true, aucOn: true, loanOn: true } }).hash;
    okB(runGame(T2, { seed: 9, seats, opts: { mortOn: true, aucOn: true, loanOn: true } }).hash === ref, `${w}: a skills override changed a game that has skills off`);

    // freshGame with skills on
    const v0 = c => (c === 'double' ? 2 : 1) * T.START_CASH;
    for (const cash of ['luck', 'double', 'base']) {
      const G = T.freshGame(mkSeats(T, 3), 25, cash, { skills: { picks: 'none' } }), S = G.skills;
      okB(G.skillsOn === true && T.sk(G) === S && S.v === 1 && S.mode === 'solo' && S.v0 === v0(cash) && S.round === 1 && S.pl.length === T.NS && S.pl.every(p => p.ids.length === 0), `${w}: skills on, no picks (${cash}): state ${brief(S)}`);
      okB(same(JSON.parse(JSON.stringify(G)), G), `${w}: G with skills does not survive a JSON round trip`);
      okB(same(Object.keys(G).filter(k => !SKILL_KEYS.includes(k)), KEYS_G), `${w}: skills on added a key other than skills / skillsOn`);
    }
    okB(T.freshGame(mkSeats(T, 4), 25, 'luck', { mode: 'team', skills: true }).skills.mode === 'team', `${w}: team mode state`);
    // random picks: 2 distinct skills of the pool, seat order, deterministic from the seed, the seats of empty places stay empty
    const picksOf = (seed, o) => { const { makeRng } = require('../balance/rng.js'); T.setRng(makeRng(seed)); try { return T.freshGame(mkSeats(T, 4), 25, 'luck', o || { skills: true }).skills.pl.map(p => p.ids); } finally { T.setRng(null); } };
    const a = picksOf(5), b = picksOf(5), c = picksOf(6);
    okB(same(a, b) && !same(a, c), `${w}: random picks are not a pure function of the seed`);
    okB(a.slice(0, 4).every(ids => ids.length === 2 && ids[0] !== ids[1] && ids.every(id => T.SKILLS.byId[id] && !T.SKILLS.byId[id].teamOnly)) && a.slice(4).every(ids => ids.length === 0), `${w}: solo picks ${brief(a)}`);
    let teamOnly = 0; for (let sd = 1; sd <= 30; sd++) for (const ids of picksOf(sd, { mode: 'team', skills: true }).slice(0, 4)) { okB(ids.length === 2 && ids[0] !== ids[1] && ids.every(id => T.SKILLS.byId[id]), `${w}: team picks ${ids}`); teamOnly += ids.filter(id => T.SKILLS.byId[id].teamOnly).length; }
    okB(teamOnly > 0, `${w}: team mode never drew a team skill in 30 games`);
    okB(same(picksOf(5, { skills: { picks: 'none' } }), picksOf(5, { skills: { picks: 'none' } }).map(() => [])), `${w}: picks 'none'`);
    // the pool follows the registry in use (a skills override cannot change it, but the engine must read T.SKILLS, not a copy)
    // explicit picks per seat: valid ones are kept, null / [] = none, undefined follows `picks`
    const ex = T.freshGame(mkSeats(T, 4, [{ skills: ['kimdan', 'sucdia'] }, { skills: null }, { skills: [] }, {}]), 25, 'luck', { skills: { picks: 'none' } }).skills.pl.map(p => p.ids);
    okB(same(ex.slice(0, 4), [['kimdan', 'sucdia'], [], [], []]), `${w}: explicit picks ${brief(ex)}`);
    const ex2 = T.freshGame(mkSeats(T, 3, [{ skills: ['kimdan', 'sucdia'] }, { skills: null }]), 25, 'luck', { skills: true }).skills.pl.map(p => p.ids);
    okB(same(ex2[0], ['kimdan', 'sucdia']) && ex2[1].length === 0 && ex2[2].length === 2, `${w}: explicit picks mixed with random ones ${brief(ex2)}`);
    for (const [bp, why] of [[['kimdan'], 'one pick'], [['kimdan', 'kimdan'], 'duplicate'], [['kimdan', 'nope'], 'unknown id'], [['kimdan', 'tamlinh'], 'team-only skill in a solo game'], [['kimdan', 7], 'not a string'], ['kimdan', 'not an array'], [['constructor', 'kimdan'], 'prototype name']])
      throwsRe(() => T.freshGame(mkSeats(T, 3, [{ skills: bp }]), 25, 'luck', { skills: true }), /freshGame: seat 0 skills/, `${w}: bad seat picks rejected (${why})`);
    okB(T.freshGame(mkSeats(T, 4, [{ skills: ['kimdan', 'tamlinh'] }]), 25, 'luck', { mode: 'team', skills: true }).skills.pl[0].ids[1] === 'tamlinh', `${w}: team skill accepted in a team game`);
    for (const bad of ['yes', [], 1, { picks: 'x' }, { picks: true }, { foo: 1 }]) throwsRe(() => T.freshGame(mkSeats(T, 3), 25, 'luck', { skills: bad }), /opts\.skills/, `${w}: opts.skills = ${JSON.stringify(bad)} rejected`);
    // a seat's own skills field means nothing while skills are off
    okB(same(Object.keys(T.freshGame(mkSeats(T, 3, [{ skills: ['kimdan', 'sucdia'] }]), 25, 'luck', {})), KEYS_G), `${w}: seat picks with skills off must change nothing`);
  }

  // loading as a browser page does (no require): with the TycoonSkills global, without it, and a game that asks for skills without the module
  {
    const webcrypto = require('crypto').webcrypto, srcOf = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const run = withSkills => { const sb = { crypto: webcrypto, console }; sb.self = sb; vm.createContext(sb); if (withSkills) vm.runInContext(srcOf('tycoon-skills/skills.js'), sb); vm.runInContext(srcOf('tycoon-hex/engine.js'), sb); return sb.TycoonHexEngine; };
    const P1 = run(true), P0 = run(false);
    okB(P1.SKILLS && P1.SKILLS.ids.length === 27 && P1.freshGame(mkSeats(P1, 2), 25, 'luck', { skills: true }).skillsOn === true, 'page-style load with the TycoonSkills global: skills work');
    okB(P0.SKILLS === null && Object.keys(P0.freshGame(mkSeats(P0, 2), 25, 'luck', {})).join() === KEYS_G.join(), 'page-style load without the skill module: skills-off games work');
    throwsRe(() => P0.freshGame(mkSeats(P0, 2), 25, 'luck', { skills: true }), /not loaded/, 'skills requested without the module');
    throwsRe(() => P0.withBalance({ skills: {} }), /not loaded/, 'skills overrides without the module');
    okB(P0.withBalance({ MC_MULT: 3 }).MC_MULT === 3, 'balance overrides without the module');
  }

  // Balance Lab: opts.skills through cfg.opts; the engine hash covers skills.js only when skills are on; runs replay
  const S = require('../balance/simulate.js'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-skills-'));
  try {
    for (const board of BOARDS) {
      const base = { mortOn: true, aucOn: true, loanOn: true }, eh = o => S.engineHash(board, { opts: o });
      okB(eh(base) === S.engineHash(board) && eh(base) === S.engineHash(board, {}) && eh(Object.assign({ skills: false }, base)) === eh(base), `${board}: a run without skills must keep its engine hash`);
      okB(eh(Object.assign({ skills: true }, base)) !== eh(base) && eh(Object.assign({ skills: { picks: 'none' } }, base)) === eh(Object.assign({ skills: true }, base)), `${board}: the engine hash must include skills.js exactly when skills are on`);
      const id = x => x + '-' + board.replace(':', '-'), run = (name, o) => S.simulate({ board, games: 4, seed: 3, players: '2-4', workers: 0, out: tmp, runId: id(name), opts: Object.assign({}, base, o) });
      const off = await run('off', {}), none = await run('none', { skills: { picks: 'none' } }), rnd = await run('rnd', { skills: true });
      const hs = r => r.records.map(x => x.hash).join();
      okB(off.records.every(x => x.phase === 'over') && none.records.every(x => x.phase === 'over') && rnd.records.every(x => x.phase === 'over'), `${board}: Lab games with skills on did not finish`);
      okB(hs(none) === hs(off), `${board}: Lab games with skills on and no picks differ from skills off`);
      // (no equality of the random-picks games with skills off any more: the built-in computer uses skills, S3)
      okB(none.manifest.engineHash !== off.manifest.engineHash && none.manifest.cfg.opts.skills.picks === 'none' && !('skills' in off.manifest.cfg.opts), `${board}: manifest of a skills run`);
      for (const [name, i] of [['off', 1], ['none', 2], ['rnd', 3]]) okB(S.replay(path.join(tmp, id(name)), i).match, `${board}: replay of the ${name} run, game ${i}`);
      // the reserved key through the Lab's balance file
      const bal = await S.simulate({ board, games: 2, seed: 3, players: '2-3', workers: 0, out: tmp, runId: id('bal'), opts: Object.assign({}, base, { skills: true }), balance: { MC_MULT: 3, skills: { kimdan: { params: { refundRate: 0.4 } } } } });
      okB(bal.records.every(x => x.phase === 'over') && bal.manifest.cfg.balance.skills.kimdan.params.refundRate === 0.4 && bal.manifest.balanceEffective.MC_MULT === 3 && !('skills' in bal.manifest.balanceEffective), `${board}: Lab run with a skills override`);
      await throwsAsync(() => S.simulate({ board, games: 1, workers: 0, out: tmp, runId: id('badskills'), balance: { skills: { nope: {} } } }), /unknown skill id/, `${board}: Lab refuses a bad skills override`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
const throwsAsync = async (f, re, m) => { let e = null; try { await f(); } catch (x) { e = x; } if (!e || (re && !re.test(e.message))) fail(`${m}: ${e ? 'threw ' + e.message : 'did not throw'}`); };

// ── main ──
const args = process.argv.slice(2), mode = ['record', 'verify'].includes(args[0]) ? args.shift() : 'verify';
const boards = args.length ? args.map(b => (b === 'tycoon' ? 'tycoon2:square' : b)) : BOARDS;
for (const b of boards) if (!BOARDS.includes(b)) { console.log('unknown board ' + b + ' (' + BOARDS.join(', ') + ')'); process.exit(2); }
if (mode === 'record') { for (const b of boards) record(b); process.exit(0); }
(async () => {
  for (const b of boards) verify(b);
  if (!args.length) { await scaffold(); console.log('scaffolding checks (loading, reserved skills key, freshGame picks, Lab) done'); }
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
