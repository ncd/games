#!/usr/bin/env node
// Balance Lab CLI: plays many all-computer games of the real rules, one seed per game, in parallel worker threads.
//
//   node balance/simulate.js --board tycoon2:hex --games 200 --seed 7 --players 4 [--workers N] [--run-id name]
//   node balance/simulate.js --replay balance/runs/<run-id> --game 17
//
// Options (run):
//   --board <b>         tycoon | tycoon-hex | tycoon2:square | tycoon2:hex   (tycoon = tycoon2:square)   default tycoon2:square
//   --games <n>         number of games (indices 0..n-1)                                                   default 100
//   --seed <s>          base seed; game i uses seed = gameSeed(s, i), so any game can be replayed alone    default 1
//   --players <n|a-b>   computer seats per game; a range cycles with the game index                       default 4
//   --chars <a,b,..>    characters of the first seats (ids of CHARS), the rest are drawn by the rules      default none
//   --max-round <n>     round limit of a game                                                              default 25
//   --cash <luck|double|…>  starting cash mode of freshGame                                                default luck
//   --opts <json>       freshGame options, e.g. '{"mode":"team"}'. The keys you give are MERGED over the defaults {"mortOn":true,"aucOn":true,"loanOn":true}
//                       (so '{"mode":"team"}' keeps mortgage / auction / loan); switch a default off by naming it: '{"mortOn":false}'
//   --opts-replace      use --opts exactly as given, without the defaults (the behaviour before 2026-12-24; needed to resume a run dir made that way)
//                       The manifest keeps cfg.opts (the effective options), optsDefaults and optsRule ("merge" | "replace"). The config hash does not contain the options
//                       (the settings check of a resume does): a run dir made with the old replace rule is refused with a message that names --opts-replace.
//                       "mode": "team" plays Team Mode (4 / 6 / 8 players, one table size per run; records then carry teams / winTeam / teamWorth).
//                       "skills": true | { "picks": "random" | "none" } switches the optional skills on (the built-in computer never uses one yet, S3); the
//                       effective skill params then count in the config hash (manifest skillsHash / skillsEffective), skills off keeps the old hash
//   --balance <file>    JSON file of balance overrides, or a candidate file (balance/validate.js; its `overrides` are used) ({ "ROB_RATE": 0.12, … }), applied with withBalance / forMap; the reserved key "skills"
//                       ({ "<skill id>": { "params": {…}, "variant": … } }) overrides the optional skills (validated by withSkillParams)
//   --workers <n>       worker threads (0 or 1 = in this thread); results do not depend on it       default CPUs - 1
//   --out <dir>         parent directory of the runs                                                       default balance/runs
//   --run-id <id>       run directory name; an existing run is resumed (finished games are skipped)        default board-time-seed
// Per-seat policies (not a CLI option; balance/bots.js and other code pass `policy` to simulate()): { base, alt, alts } = every seat plays
// the policy `base` of balance/policies.js and `alts` seats play `alt`, rotating with the game index. Records then also carry
// `policies` (the policy of each seat) and `refused` (decide actions the rules refused). Without `policy` nothing changes.
// With skills on, seats of `builtin` / `default` are not decided (controller option plays(G, s)): they use the built-in skill rules even at a table with bots. Such a mixed
// table adds `|plays` to the config hash (manifest playsPerSeat: true), so a run dir of the older behaviour is refused on resume ("another engine or balance").
// Config hash: only runs WITHOUT a policy keep the hash they had; every run with a policy changes it (policies.js / personalities.js are hashed), so its older run dir is refused on resume.
// Replay: --replay <run dir | manifest.json> --game <i>   plays game i again from its seed and compares the hash.
//
// Output (balance/runs/<run-id>/): games.jsonl (one JSON line per game, in index order, without the full G) and manifest.json.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { runGame, botSeats } = require('./runner.js');
const { hash32 } = require('./rng.js');
const Policies = require('./policies.js');
const { overridesOf, validateCandidate } = require('./validate.js');

const ROOT = path.join(__dirname, '..');
const BOARDS = ['tycoon', 'tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
const DEFAULT_OPTS = Object.freeze({ mortOn: true, aucOn: true, loanOn: true });
const MANIFEST = 'manifest.json', GAMES = 'games.jsonl';


// ── options (freshGame) ──
// The one rule of every Lab tool (simulate, compare, bots, skillreport): the keys a user gives are merged over DEFAULT_OPTS; `replace` uses them as given.
// parseOpts: CLI string / object / undefined → plain object (or null when nothing was given). resolveOpts → { opts (effective), given, replace }.
function parseOpts(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch (e) { throw new Error(`--opts must be a JSON object (${e.message})`); } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('--opts must be a JSON object, e.g. \'{"mode":"team"}\'');
  for (const k of Object.keys(DEFAULT_OPTS)) if (k in v && typeof v[k] !== 'boolean') throw new Error(`--opts: "${k}" must be true or false (got ${JSON.stringify(v[k])})`);
  return Object.assign({}, v);
}
// Options are equal whatever the order of their keys: the stored order (defaults first, then the keys given) is kept as it is, so run dirs made before stay
// resumable; only the comparison is canonical. sameCfg = the settings check of a resume.
const canon = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v);
const sameOpts = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const sameCfg = (a, b) => !!a && !!b && JSON.stringify(Object.assign({}, a, { opts: canon(a.opts) })) === JSON.stringify(Object.assign({}, b, { opts: canon(b.opts) }));
const isFlag = v => v === true || v === 'true' || v === '1';
function resolveOpts(raw, replace = false) {
  const given = parseOpts(raw), rep = isFlag(replace);
  return { given, replace: rep, opts: rep ? (given || Object.assign({}, DEFAULT_OPTS)) : Object.assign({}, DEFAULT_OPTS, given) };
}
// resume message when the stored options are what the OLD rule (replace) made of the options now given
function optsHint(storedOpts, given) {
  return given && sameOpts(storedOpts, given) ? ` The run dir was made when --opts replaced the defaults (options ${JSON.stringify(storedOpts)} without mortOn / aucOn / loanOn); to continue it use --opts-replace with the same --opts, otherwise start a new --run-id.` : '';
}

// ── seeds ──
// Per-game seed: 32-bit hash of "<base>/<index>", so game i of a run is replayable alone and does not depend on the others.
const gameSeed = (base, index) => hash32(base + '/' + index);

// ── engines ──
const sha = (s, n = 16) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);
const fileOf = rel => fs.readFileSync(path.join(ROOT, rel));
// sources the result of a game depends on (the engine of the board, Tycoon 2 also its maps, the runner and the seeded random,
// the bots of the seat policies when the run has any, and the skill module when the run has skills on: cfg.opts.skills)
function engineFiles(board, cfg) {
  const lab = ['balance/runner.js', 'balance/rng.js'];
  const bots = cfg && cfg.policy ? Policies.filesOf(cfg.policy) : [];
  const skills = cfg && cfg.opts && cfg.opts.skills ? ['tycoon-skills/skills.js'] : []; // runs without skills: same files, same hash as before
  return (board === 'tycoon-hex' ? ['tycoon-hex/engine.js'] : ['tycoon2/engine.js', 'tycoon2/maps.js']).concat(lab, bots, skills);
}
function loadEngine(board, balance) {
  const ovr = balance && Object.keys(balance).length ? balance : null;
  if (board === 'tycoon-hex') { const H = require('../tycoon-hex/engine.js'); return ovr ? H.withBalance(ovr) : H; }
  const key = board === 'tycoon' ? 'square' : board.split(':')[1];
  return require('../tycoon2/engine.js').forMap(key, ovr);
}
const engineHash = (board, cfg) => sha(engineFiles(board, cfg).map(f => fileOf(f).toString('latin1')).join('\0'));
const balanceHash = T => sha(JSON.stringify(Object.keys(T.BAL).sort().map(k => [k, T.BAL[k]])));
// effective params of the optional skills (S2-C): the registry a run plays with, written canonically (skills by id, params by key, the selected variant) so the
// order of the keys of an override file and the way an override is written (explicit default or absent) do not matter; any changed param or variant changes it
const skillsEffective = reg => reg.ids.slice().sort().map(id => { const d = reg.byId[id]; return [id, d.variant, Object.keys(d.params).sort().map(k => [k, d.params[k]])]; });
const skillsHash = reg => sha(JSON.stringify(skillsEffective(reg)));
const skillsOn = cfg => !!(cfg && cfg.opts && cfg.opts.skills);
// what a run's results depend on besides the files: the balance numbers and, only when the run has skills on, the skill params. A run without skills keeps
// exactly the hash it always had (its skill params cannot change a game)
// plays: a skills-on table that mixes seats with and without a decide function (builtin / default vs a bot) passes plays(G, s) per seat (the built-in seats use the
// built-in skill rules); that changes its games, so it adds `|plays` to the hash. Skills off, tables of one kind and runs without policy keep the old hash.
const playsPerSeat = (cfg, T) => skillsOn(cfg) && Policies.mixesBuiltin(T, cfg.policy);
const configHashOf = (cfg, T) => sha(engineHash(cfg.board, cfg) + balanceHash(T) + (skillsOn(cfg) && T.SKILLS ? skillsHash(T.SKILLS) : '') + (playsPerSeat(cfg, T) ? '|plays' : ''));

// ── run description (what decides the result of game i) ──
// cfg = { board, seed, players: [min, max], chars: [], maxRound, cash, opts, balance[, policy] }
const playersOf = (cfg, index) => cfg.players[0] + (index % (cfg.players[1] - cfg.players[0] + 1));
function playOne(T, cfg, index) {
  const seed = gameSeed(cfg.seed, index), n = playersOf(cfg, index);
  const seatSpecs = cfg.policy ? Policies.assign(cfg.policy, n, index, cfg.players[1] - cfg.players[0] + 1) : null; // policy of each seat
  let refused = 0;
  const sk = skillsOn(cfg) ? {} : null; // skill telemetry of this game (B0): seat -> skill id -> kind -> { n, value }; a game without skills collects nothing
  const seats = botSeats(T, n, cfg.chars);
  if (seatSpecs && skillsOn(cfg)) Policies.seatPicks(seatSpecs, cfg.opts && cfg.opts.mode).forEach((ids, s) => { if (!seats[s]) return; if (ids) seats[s].skills = ids; else if (Policies.hasPicks(seatSpecs[s])) seats[s].skillsDistinct = true; }); // V5a / V5d: a Hard seat with a forced pair (skillPicks) holds it, otherwise it is drawn by the engine like the others but never the pair of another Hard seat
  if (seatSpecs && skillsOn(cfg)) seatSpecs.forEach((spec, s) => { // V5e: a seat whose policy forces a skill (weight skillForce) holds it + a random second one (a pure function of seed / game / seat, not an engine stream)
    const f = Policies.forcedSkill(spec); if (!f || !seats[s]) return;
    const SKM = require('../tycoon-skills/skills.js'), pool = SKM.pool(T.SKILLS, cfg.opts && cfg.opts.mode === 'team' ? 'team' : 'solo').filter(id => id !== f);
    if (!SKM.pool(T.SKILLS, 'team').includes(f)) throw new Error('skillForce: unknown or hidden skill ' + f);
    seats[s].skills = [f, pool[hash32(`${cfg.seed}/force/${index}/${s}`) % pool.length]]; seats[s].skillsDistinct = true;
  });
  const r = runGame(T, { seed, seats, maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts,
    decide: seatSpecs ? Policies.makeDecide(T, seatSpecs) : null, plays: seatSpecs && skillsOn(cfg) ? Policies.makePlays(T, seatSpecs) : null, onReject: seatSpecs ? () => refused++ : null,
    onMetric: sk ? e => { const c = (((sk[e.seat] = sk[e.seat] || {})[e.id] = sk[e.seat][e.id] || {})[e.kind] = sk[e.seat][e.id][e.kind] || { n: 0, value: 0 }); c.n++; c.value += e.value; } : null });
  const rec = { index, seed, players: n, phase: r.phase, winner: r.winner, winnerChar: typeof r.winner === 'number' && r.G.pl[r.winner] ? r.G.pl[r.winner].char : null,
    how: r.how, round: r.round, turns: r.turns, ms: r.ms, hash: r.hash, chars: r.G.pl.map(p => (p ? p.char : null)),
    out: r.G.pl.map(p => (p ? (p.out ? 1 : 0) : null)), steps: r.steps }; // out[s] = 1: seat s went bankrupt (added with the metrics; older lines lack it)
  if (r.G.mode === 'team') { // Team Mode games (opts.mode = 'team'): team of each seat, winning team, final team worth (indexed by team) for the team reports
    rec.teams = r.G.seats.map(x => (x ? x.team : null)); rec.winTeam = r.G.winTeam;
    rec.teamWorth = []; for (const e of T.teamRanking(r.G)) rec.teamWorth[e.team] = e.worth;
  }
  if (sk && r.G.skills) rec.skills = { picks: r.G.skills.pl.map((p, s) => (r.G.pl[s] ? p.ids : null)), stats: sk }; // only runs with skills on (additive: no existing field changes)
  if (seatSpecs) { rec.policies = r.G.pl.map((p, s) => (p ? seatSpecs[s] : null)); rec.refused = refused; } // only runs with a seat policy
  return rec;
}

// ── arguments ──
function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) throw new Error('unexpected argument: ' + argv[i]);
    if (m[2] !== undefined) a[m[1]] = m[2];
    else if (m[1] === 'help') a.help = true;
    else if (/(^|-)opts-replace$/.test(m[1])) a[m[1]] = true; // flag without a value
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) a[m[1]] = argv[++i];
    else throw new Error('missing value for --' + m[1]);
  }
  return a;
}
const int = (v, name, min) => { const n = Number(v); if (!Number.isInteger(n) || n < min) throw new Error(`--${name} must be an integer >= ${min} (got ${v})`); return n; };

// raw option object (CLI strings or programmatic values) → { cfg, games, workers, outDir, runId }
function normalize(o) {
  const board = o.board || 'tycoon2:square';
  if (!BOARDS.includes(board)) throw new Error(`--board must be one of ${BOARDS.join(', ')} (got ${board})`);
  let balance = o.balance || null;
  if (typeof balance === 'string') { // a candidate file (has id / kind) must pass validateCandidate before any game; a plain overrides file keeps the old path
    const file = balance, json = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (json && typeof json === 'object' && ('id' in json || 'kind' in json)) {
      const r = validateCandidate(json, { name: path.basename(file, '.json') });
      if (!r.ok) throw new Error(`${file} is not a valid candidate (balance/validate.js):\n  - ${r.errors.join('\n  - ')}`);
    }
    balance = overridesOf(json);
  }
  balance = balance || {};
  const T = loadEngine(board, balance); // throws on unknown or bad balance keys
  const pl = String(o.players ?? 4), pm = /^(\d+)(?:-(\d+))?$/.exec(pl);
  if (!pm) throw new Error(`--players must be N or A-B (got ${pl})`);
  const players = [Number(pm[1]), Number(pm[2] ?? pm[1])];
  if (players[0] < 2 || players[1] < players[0] || players[1] > T.NS) throw new Error(`--players must be within 2..${T.NS} for ${board} (got ${pl})`);
  const chars = typeof o.chars === 'string' ? o.chars.split(',').filter(Boolean) : (o.chars || []);
  const known = new Set(T.CHARS.map(c => c.id));
  for (const c of chars) if (!known.has(c)) throw new Error(`--chars: unknown character "${c}" (known: ${[...known].join(', ')})`);
  if (new Set(chars).size !== chars.length) throw new Error('--chars: a character is listed twice');
  if (chars.length > players[0]) throw new Error('--chars lists more characters than the smallest player count');
  const ro = resolveOpts(o.opts, o.optsReplace ?? o['opts-replace']), opts = ro.opts;
  if (opts.mode === 'team') { // Team Mode: teams of 2 (4 / 6 / 8 players, the square board 4), a player range cannot hold an odd count
    const sizes = T.TEAM_SIZES || [];
    for (let n = players[0]; n <= players[1]; n++) if (!sizes.includes(n)) throw new Error(`Team Mode on ${board} needs ${sizes.join(' / ')} players (got ${pl}); play one table size per run`);
  }
  const cfg = { board, seed: int(o.seed ?? 1, 'seed', 0), players, chars, maxRound: int(o.maxRound ?? o['max-round'] ?? 25, 'max-round', 1), cash: o.cash || 'luck', opts, balance };
  if (o.policy) cfg.policy = Policies.normalizePolicy(o.policy, players[0]); // only runs with a seat policy have the key (older manifests stay valid)
  const runId = o.runId || o['run-id'] || `${board.replace(':', '-')}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}-s${cfg.seed}`;
  if (!/^[\w.-]+$/.test(runId)) throw new Error('--run-id may only contain letters, digits, _ . -');
  const outDir = path.resolve(o.out || path.join(ROOT, 'balance', 'runs'));
  const w = o.workers === undefined ? Math.max(1, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 1) : int(o.workers, 'workers', 0);
  return { cfg, T, optsInfo: { given: ro.given, replace: ro.replace }, games: int(o.games ?? 100, 'games', 1), workers: w, runDir: path.join(outDir, runId), runId };
}

// ── files ──
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
function gitInfo() {
  const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try { return { commit: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain']).length > 0 }; } catch (e) { return null; }
}
// Reads games.jsonl of a run. A half-written last line (killed run) is cut off so the file stays valid. → Map index → record
function loadGames(file, repair) {
  const done = new Map();
  if (!fs.existsSync(file)) return done;
  const text = fs.readFileSync(file, 'utf8'), cut = text.lastIndexOf('\n') + 1;
  if (repair && cut < text.length) fs.truncateSync(file, Buffer.byteLength(text.slice(0, cut)));
  for (const line of text.slice(0, cut).split('\n')) {
    if (!line) continue;
    let r; try { r = JSON.parse(line); } catch (e) { throw new Error(`${file}: corrupt line: ${line.slice(0, 80)}`); }
    if (Number.isInteger(r.index) && !done.has(r.index)) done.set(r.index, r);
  }
  return done;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── workers ──
// A worker loads the engine once and plays the batches of game indices it is sent; the main thread writes results in index order.
if (!isMainThread && workerData && workerData.simWorker) {
  const T = loadEngine(workerData.cfg.board, workerData.cfg.balance);
  parentPort.on('message', m => {
    try { parentPort.postMessage({ results: m.indices.map(i => playOne(T, workerData.cfg, i)) }); }
    catch (e) { parentPort.postMessage({ error: e && e.stack ? e.stack : String(e) }); }
  });
}

// Plays `pending` (sorted indices) with `workers` threads (<= 1: this thread); onResult(record) is called in index order.
function playAll(T, cfg, pending, workers, onResult) {
  const n = Math.min(workers, pending.length);
  if (n <= 1) { for (const i of pending) onResult(playOne(T, cfg, i)); return Promise.resolve(); }
  const batch = Math.max(1, Math.min(16, Math.ceil(pending.length / (n * 4))));
  const batches = []; for (let k = 0; k < pending.length; k += batch) batches.push(pending.slice(k, k + batch));
  const results = new Map(); let next = 0, flushed = 0, failed = false;
  return new Promise((resolve, reject) => {
    const pool = [];
    const stop = err => { failed = true; Promise.all(pool.map(w => w.terminate())).then(() => (err ? reject(err) : resolve())); };
    const flush = () => { while (results.has(pending[flushed])) { onResult(results.get(pending[flushed])); results.delete(pending[flushed++]); } };
    const feed = w => { if (next < batches.length) w.postMessage({ indices: batches[next++] }); else w.idle = true; };
    for (let k = 0; k < n; k++) {
      const w = new Worker(__filename, { workerData: { simWorker: true, cfg } });
      pool.push(w);
      w.on('message', m => {
        if (failed) return;
        if (m.error) return stop(new Error('worker failed: ' + m.error));
        try { for (const r of m.results) results.set(r.index, r); flush(); } catch (e) { return stop(e); }
        if (flushed >= pending.length) return stop(null);
        feed(w);
      });
      w.on('error', e => { if (!failed) stop(e); });
      feed(w);
    }
  });
}

// ── run ──
async function simulate(o, log = () => {}) {
  const { cfg, T, optsInfo, games, workers, runDir, runId } = normalize(o);
  const mf = path.join(runDir, MANIFEST), gf = path.join(runDir, GAMES);
  const eHash = engineHash(cfg.board, cfg), bHash = balanceHash(T), sOn = skillsOn(cfg) && !!T.SKILLS, configHash = configHashOf(cfg, T);
  let manifest = null;
  if (fs.existsSync(mf)) {
    manifest = readJson(mf);
    if (!sameCfg(manifest.cfg, cfg)) throw new Error(`${runDir} exists with other settings; use another --run-id (settings differ: ${Object.keys(cfg).filter(k => (k === 'opts' ? !sameOpts(manifest.cfg[k], cfg[k]) : !same(manifest.cfg[k], cfg[k]))).join(', ')}).${sameOpts(manifest.cfg.opts, cfg.opts) ? '' : optsHint(manifest.cfg.opts, optsInfo.given)}`);
    if (manifest.configHash !== configHash) throw new Error(`${runDir} was played with another engine or balance (config ${manifest.configHash}, now ${configHash}); use another --run-id`);
  } else if (fs.existsSync(gf)) throw new Error(`${gf} exists without a manifest; use another --run-id`);
  fs.mkdirSync(runDir, { recursive: true });
  const done = loadGames(gf, true);
  const pending = []; for (let i = 0; i < games; i++) if (!done.has(i)) pending.push(i);
  const t0 = Date.now(), session = { startedAt: new Date(t0).toISOString(), workers: Math.min(workers, pending.length) || 0, played: pending.length };
  const save = (status, extra) => {
    const m = Object.assign({}, first || { runId, createdAt: session.startedAt, cfg, configHash, engineHash: eHash, balanceHash: bHash, optsDefaults: DEFAULT_OPTS, optsRule: optsInfo.replace ? 'replace' : 'merge', balanceEffective: T.BAL, ...(sOn ? { skillsHash: skillsHash(T.SKILLS), skillsEffective: skillsEffective(T.SKILLS) } : {}), ...(playsPerSeat(cfg, T) ? { playsPerSeat: true } : {}), git: gitInfo(), node: process.version }, { status, games }, extra);
    m.sessions = prevSessions.concat(session); // one entry per invocation of the run (resumes add one)
    fs.writeFileSync(mf + '.tmp', JSON.stringify(m, null, 2) + '\n'); fs.renameSync(mf + '.tmp', mf);
    return m;
  };
  const first = manifest, prevSessions = manifest ? manifest.sessions : [];
  save('running');
  log(`${runId}: ${done.size} games already done, ${pending.length} to play (${session.workers || 1} worker${session.workers > 1 ? 's' : ''})`);
  let buf = [], count = 0;
  const flushLines = () => { if (buf.length) { fs.appendFileSync(gf, buf.join('')); buf = []; } };
  await playAll(T, cfg, pending, workers, r => {
    done.set(r.index, r); buf.push(JSON.stringify(r) + '\n');
    if (buf.length >= 25) flushLines();
    if (++count % Math.max(1, Math.ceil(pending.length / 10)) === 0) log(`  ${count}/${pending.length}`);
  }).finally(flushLines);
  session.wallMs = Date.now() - t0; session.finishedAt = new Date().toISOString();
  const recs = [...done.values()].filter(r => r.index < games);
  const how = {}; for (const r of recs) how[r.how || r.phase] = (how[r.how || r.phase] || 0) + 1;
  const counts = { games: recs.length, over: recs.filter(r => r.phase === 'over').length, unfinished: recs.filter(r => r.phase !== 'over').length, how };
  manifest = save(recs.length === games ? 'complete' : 'incomplete', { counts });
  return { runDir, manifest, records: recs.sort((a, b) => a.index - b.index), session };
}

// ── replay ──
// Plays game `index` of a finished or partial run again from the settings in its manifest and compares the hash with games.jsonl.
function replay(target, index) {
  const mf = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, MANIFEST) : target;
  if (!fs.existsSync(mf)) throw new Error('manifest not found: ' + mf);
  const m = readJson(mf), stored = loadGames(path.join(path.dirname(mf), GAMES), false).get(index);
  if (!Number.isInteger(index) || index < 0) throw new Error('--game must be a game index >= 0');
  const T = loadEngine(m.cfg.board, m.cfg.balance), got = playOne(T, m.cfg, index);
  const engineChanged = m.configHash !== configHashOf(m.cfg, T);
  return { index, seed: got.seed, got, stored: stored || null, engineChanged, match: !!stored && stored.hash === got.hash && Object.keys(stored).every(k => same(stored[k], got[k])) }; // fields a line lacks (older runs) are not compared
}

// ── CLI ──
async function main(argv) {
  const a = parseArgs(argv);
  if (a.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  if (a.replay !== undefined) {
    if (a.game === undefined) throw new Error('--replay needs --game <index>');
    const r = replay(path.resolve(a.replay), int(a.game, 'game', 0));
    const g = r.got;
    console.log(`game ${r.index} seed ${r.seed}: winner ${g.winner} (${g.winnerChar}) by ${g.how}, round ${g.round}, ${g.turns} turns, hash ${g.hash}`);
    if (!r.stored) { console.log('no stored record for this game; nothing to compare'); return 1; }
    console.log(r.match ? `MATCH (stored hash ${r.stored.hash})` : `MISMATCH (stored hash ${r.stored.hash}, replayed ${g.hash})${r.engineChanged ? ' - engine or balance changed since the run' : ''}`);
    return r.match ? 0 : 1;
  }
  const t0 = Date.now();
  const { runDir, manifest, records, session } = await simulate(a, m => console.error(m));
  const c = manifest.counts, avg = k => (records.reduce((s, r) => s + r[k], 0) / records.length).toFixed(1);
  console.log(`${manifest.runId}: ${c.games} games (${c.over} finished, ${c.unfinished} unfinished); ${session.played} played now in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
  console.log(`  ended by: ${Object.entries(c.how).map(([k, v]) => k + ' ' + v).join(', ')}; average round ${avg('round')}, turns ${avg('turns')}`);
  console.log(`  ${path.relative(process.cwd(), runDir) || runDir}/{${GAMES},${MANIFEST}}`);
  return 0;
}

if (require.main === module && isMainThread) main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { DEFAULT_OPTS, parseOpts, resolveOpts, optsHint, sameOpts, sameCfg, simulate, replay, gameSeed, loadGames, loadEngine, normalize, parseArgs, engineHash, balanceHash, skillsHash, skillsEffective, configHashOf };
