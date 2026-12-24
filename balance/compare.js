#!/usr/bin/env node
// Balance Lab compare: plays two configurations A and B over the SAME per-game seeds and reports the paired differences
// B - A (win rate by character and seat, game length, bankruptcies, finished rate, games where the winner changed).
//
//   node balance/compare.js --a <run dir> --b <run dir>
//   node balance/compare.js --games 500 --seed 7 --board tycoon2:hex --players 2-6 --b-balance candidate.json
//   npm run balance:compare -- --a-balance base.json --b-balance candidate.json --games 500 --seed 7
//
// A side is an existing run dir (--a / --b <dir>, the games are read, nothing is played) or a set of settings that is
// simulated into <compare dir>/a or /b. The settings come from, in this order: the run dir of the other side (so
// "--a <run dir> --b-balance candidate.json" is the same table played with another balance), the shared options, the
// options of the side (--a-<name> / --b-<name>).
// Shared options (simulate.js, see --help there):
//   --board --games --seed --players --chars --max-round --cash --opts [--opts-replace] --balance --workers   (--opts is merged over the defaults, as in simulate.js)
// Options of one side (the table setup, i.e. board, seed, players and characters, must be the same on both sides):
//   --a-balance <file> --a-cash <mode> --a-opts <json> [--a-opts-replace] --a-max-round <n>      (and --b-...)
// Other options:
//   --out <dir>         parent directory of the compare dir                                 default balance/runs
//   --compare-id <id>   name of the compare dir; an existing one is resumed                 default compare-board-time-seed
//   --format <list>     comma separated: md, json, csv                                      default md,json,csv
// Files in <out>/<compare-id>/: compare.md, compare.json, compare-<table>.csv (summary, win_by_char, win_by_seat, winner_changes,
// flags) and the played sides a/, b/ (games.jsonl + manifest.json, replayable with balance/simulate.js --replay). A short
// summary goes to stdout.
//
// Pairing: game i of A and game i of B have the same seed, the same table size and the same characters on the same seats
// (checked before anything is compared). The games drift apart once the change matters, so the pairing helps most for
// the table setup (seats, characters) and the early dice; the intervals use the paired differences and are valid either way.
// Statistics (comparePaired, no I/O, reusable for bot-vs-bot): rates use the paired Newcombe interval (method 10, Wilson
// based) and the exact McNemar test; means use the paired differences with a normal interval. Win rates and game length
// use the games that finished on both sides; finished rate and bankruptcies use every game. Thresholds: THRESHOLDS below.
'use strict';
const fs = require('fs');
const path = require('path');
const { simulate, loadGames, loadEngine, normalize, parseArgs } = require('./simulate.js');
const { wilson, CI_Z, isFinished, hasWinner, isTeam, fairOf } = require('./metrics.js');
const { toCsv, pct, num, level, table } = require('./report.js');

// Flag thresholds: the only place to tune what the comparison marks as significant.
const THRESHOLDS = {
  z: CI_Z,        // interval of a single metric (finished rate, rounds, turns, bankruptcies): 95%
  zRows: 2.576,   // intervals of the per-character and per-seat rows (32 characters at once): 99%, as in metrics.js
  minGames: 30,   // rows (and metrics) with fewer paired games than this are never flagged
  listMax: 10,    // game indices listed as examples
};
const FORMATS = ['md', 'json', 'csv'];
const PAIR_FIELDS = { seed: true, players: true, chars: true, teams: true }; // fields that must be equal in the two records of a game

// ══ pure core: no I/O ══

// Exact two-sided McNemar test (binomial test of the discordant pairs b = only A, c = only B against 1/2)
function mcnemar(b, c) {
  const m = b + c;
  if (!m) return 1;
  const lf = [0]; for (let i = 1; i <= m; i++) lf.push(lf[i - 1] + Math.log(i));
  let s = 0; for (let i = 0; i <= Math.min(b, c); i++) s += Math.exp(lf[m] - lf[i] - lf[m - i] - m * Math.LN2);
  return Math.min(1, 2 * s);
}
// standard normal CDF (Abramowitz-Stegun 7.1.26 for erf, error < 1.5e-7)
function normCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

// Paired rate difference B - A from two 0/1 arrays of the same games. Newcombe's method 10 for the interval (Wilson intervals of both rates
// combined with the correlation of the pairs), exact McNemar p-value. both / onlyA / onlyB / neither = the 2x2 table of the pairs.
function pairedRate(x, y, z = CI_Z) {
  let both = 0, onlyA = 0, onlyB = 0, neither = 0;
  for (let i = 0; i < x.length; i++) { if (x[i] && y[i]) both++; else if (x[i]) onlyA++; else if (y[i]) onlyB++; else neither++; }
  const n = x.length, r = { n, winsA: both + onlyA, winsB: both + onlyB, both, onlyA, onlyB, neither, rateA: null, rateB: null, diff: null, ci: null, p: null };
  if (!n) return r;
  const pA = r.winsA / n, pB = r.winsB / n, [lA, uA] = wilson(r.winsA, n, z), [lB, uB] = wilson(r.winsB, n, z);
  const den = Math.sqrt(r.winsA * (onlyB + neither) * r.winsB * (onlyA + neither)), phi = den > 0 ? (both * neither - onlyA * onlyB) / den : 0, D = pB - pA;
  const lo = D - Math.sqrt(Math.max(0, (pB - lB) ** 2 + (uA - pA) ** 2 - 2 * phi * (pB - lB) * (uA - pA)));
  const hi = D + Math.sqrt(Math.max(0, (uB - pB) ** 2 + (pA - lA) ** 2 - 2 * phi * (uB - pB) * (pA - lA)));
  return Object.assign(r, { rateA: pA, rateB: pB, diff: D, ci: [Math.max(-1, lo), Math.min(1, hi)], p: mcnemar(onlyA, onlyB) });
}
// Paired mean difference B - A of two number arrays of the same games: mean of the differences, normal interval, two-sided normal p-value
function pairedMean(x, y, z = CI_Z) {
  const n = x.length, r = { n, meanA: null, meanB: null, diff: null, sd: null, ci: null, p: null };
  if (!n) return r;
  const d = x.map((v, i) => y[i] - v), mean = d.reduce((s, v) => s + v, 0) / n, sd = n > 1 ? Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0, se = sd / Math.sqrt(n);
  return Object.assign(r, { meanA: x.reduce((s, v) => s + v, 0) / n, meanB: y.reduce((s, v) => s + v, 0) / n, diff: mean, sd, ci: [mean - z * se, mean + z * se],
    p: se > 0 ? 2 * (1 - normCdf(Math.abs(mean) / se)) : (mean === 0 ? 1 : 0) });
}

// Are the two record arrays the same games? Same index set, and for every index the same seed, table size and characters on the seats
// (`pair` can switch a field off, e.g. { chars: false }). → { ok, games, problems: [text] }
function checkPairing(recsA, recsB, pair = {}) {
  const need = Object.assign({}, PAIR_FIELDS, pair), problems = [], mA = new Map(), mB = new Map();
  const load = (recs, map, name) => { for (const r of recs) { if (!r || !Number.isInteger(r.index)) { problems.push(`${name}: a record has no game index`); continue; } if (map.has(r.index)) problems.push(`${name}: game ${r.index} appears twice`); map.set(r.index, r); } };
  load(recsA, mA, 'A'); load(recsB, mB, 'B');
  const list = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ', ...' : '');
  const missB = [...mA.keys()].filter(i => !mB.has(i)), missA = [...mB.keys()].filter(i => !mA.has(i));
  if (missB.length) problems.push(`${missB.length} game(s) of A are missing in B (index ${list(missB)})`);
  if (missA.length) problems.push(`${missA.length} game(s) of B are missing in A (index ${list(missA)})`);
  const shared = [...mA.keys()].filter(i => mB.has(i)).sort((a, b) => a - b);
  if (!shared.length) problems.push('no game is in both A and B');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const f of ['seed', 'players', 'chars', 'teams']) {
    if (!need[f]) continue;
    const bad = shared.filter(i => !same(mA.get(i)[f], mB.get(i)[f]));
    if (bad.length) problems.push(`${bad.length} game(s) differ in ${f === 'chars' ? 'characters / seats' : f === 'seed' ? 'seed' : f === 'teams' ? 'teams' : 'table size'} (index ${list(bad)}; game ${bad[0]}: A ${JSON.stringify(mA.get(bad[0])[f])}, B ${JSON.stringify(mB.get(bad[0])[f])})`);
  }
  return { ok: problems.length === 0, games: shared.length, problems };
}

// comparePaired(recsA, recsB, { roster, thresholds, pair }) → paired statistics of B - A.
//   recsA / recsB  game records in the shape of games.jsonl (index, seed, players, chars, phase, winner, round, turns, steps); game i of A is
//                  paired with game i of B. They may come from any source (two configs of the Lab, or one config played with two `decide` policies).
//   roster         all character ids (a character that never appeared is still listed)
//   thresholds     override of THRESHOLDS;  pair  override of the fields that must match (default seed, players, chars)
// Throws (error.problems) when the records are not paired. Result: { games, pairing, winnerChanges, finished, length, bankruptcies, bySeat, byChar, flags }.
function comparePaired(recsA, recsB, { roster = null, thresholds = null, pair = {} } = {}) {
  const th = Object.assign({}, THRESHOLDS, thresholds || {}), pairing = checkPairing(recsA, recsB, pair);
  if (!pairing.ok) { const e = new Error('the games are not paired: ' + pairing.problems.join('; ')); e.problems = pairing.problems; throw e; }
  const mB = new Map(recsB.map(r => [r.index, r]));
  const all = recsA.slice().sort((a, b) => a.index - b.index).map(a => [a, mB.get(a.index)]);
  const fin = all.filter(([a, b]) => isFinished(a) && isFinished(b));
  const flagOf = r => r.n >= th.minGames && r.ci !== null && (r.ci[0] > 0 || r.ci[1] < 0);
  const rate = (x, y, z, extra = {}) => { const r = Object.assign(extra, pairedRate(x, y, z)); r.z = z; r.significant = flagOf(r); return r; };
  const mean = (x, y, z, extra = {}) => { const r = Object.assign(extra, pairedMean(x, y, z)); r.z = z; r.significant = flagOf(r); return r; };

  // winner changes (seat of the winner, in Team Mode the winning TEAM like report / skillreport; a game that finished on one side only counts as changed)
  const win = r => (isTeam(r) ? (isFinished(r) && Number.isInteger(r.winTeam) ? 't' + r.winTeam : null) : (hasWinner(r) ? r.winner : null));
  // does seat s win game r: Solo = the seat is the winner, Team Mode = the seat's team is the winning team (metrics.js)
  const seatWon = (r, s) => (isTeam(r) ? Number.isInteger(r.winTeam) && r.teams[s] === r.winTeam : r.winner === s);
  const changed = all.filter(([a, b]) => (isFinished(a) || isFinished(b)) && (isFinished(a) !== isFinished(b) || win(a) !== win(b)));
  const nChanged = fin.filter(([a, b]) => win(a) !== win(b)).length;
  const winnerChanges = { games: all.length, bothFinished: fin.length, changed: nChanged, share: fin.length ? nChanged / fin.length : null, ci: fin.length ? wilson(nChanged, fin.length) : null,
    finishedOnlyA: all.filter(([a, b]) => isFinished(a) && !isFinished(b)).length, finishedOnlyB: all.filter(([a, b]) => !isFinished(a) && isFinished(b)).length,
    examples: changed.slice(0, th.listMax).map(([a]) => a.index) };

  const finished = rate(all.map(([a]) => +isFinished(a)), all.map(([, b]) => +isFinished(b)), th.z);
  const length = { rounds: mean(fin.map(([a]) => a.round), fin.map(([, b]) => b.round), th.z), turns: mean(fin.map(([a]) => a.turns), fin.map(([, b]) => b.turns), th.z) };
  const withSteps = all.filter(([a, b]) => a.steps && b.steps);
  const bankruptcies = mean(withSteps.map(([a]) => a.steps.bankrupt || 0), withSteps.map(([, b]) => b.steps.bankrupt || 0), th.z);

  // win rate per seat and per character, over the games finished on both sides (per-seat: the seat is taken in both; characters are unique per game)
  // Team Mode only: `fair` = mean fair share of the games of the row (1 / teams). A Solo comparison has neither `fair` nor `team`: its files stay as they were
  const team = all.some(([a]) => isTeam(a));
  const bySeat = new Map(), byChar = new Map(), push = (map, key, x, y, f) => { if (!map.has(key)) map.set(key, [[], [], []]); const e = map.get(key); e[0].push(x); e[1].push(y); e[2].push(f); };
  const fairMean = f => (f && f.length ? f.reduce((q, v) => q + v, 0) / f.length : null);
  for (const [a, b] of fin) (a.chars || []).forEach((c, s) => {
    if (!c) return;
    const x = +seatWon(a, s), y = +seatWon(b, s), f = fairOf(a);
    push(bySeat, s, x, y, f); push(byChar, c, x, y, f);
  });
  const row = (map, key, extra) => { const e = map.get(key) || [[], [], []]; return rate(e[0], e[1], th.zRows, team ? Object.assign(extra, { fair: fairMean(e[2]) }) : extra); };
  const seatRows = [...bySeat.keys()].sort((p, q) => p - q).map(s => row(bySeat, s, { seat: s }));
  const ids = new Set([...byChar.keys(), ...(roster || [])]);
  const charRows = [...ids].map(c => row(byChar, c, { char: c }))
    .sort((p, q) => (q.diff ?? -2) - (p.diff ?? -2) || (p.char < q.char ? -1 : 1));

  const res = { games: all.length, ...(team ? { team } : {}), pairing, thresholds: th, winnerChanges, finished, length, bankruptcies, bySeat: seatRows, byChar: charRows };
  res.flags = findFlags(res);
  return res;
}

// ── flags: every metric whose interval excludes 0 ──
function findFlags(c) {
  const out = [], sgn = (x, f) => (x >= 0 ? '+' : '') + f(x), pp = x => sgn(100 * x, v => v.toFixed(1)) + ' pp', ci = (r, f) => `[${f(r.ci[0])}, ${f(r.ci[1])}]`;
  const add = (kind, subject, r, text) => out.push({ kind, severity: 'warn', subject, message: `${subject}: ${text}`, diff: r.diff, ci: r.ci, z: r.z, n: r.n, p: r.p });
  const lv = r => level(r.z);
  const rateText = r => `${pct(r.rateA)} -> ${pct(r.rateB)} (B-A ${pp(r.diff)}, ${lv(r)} CI [${pp(r.ci[0])}, ${pp(r.ci[1])}], ${r.n} games, lost ${r.onlyA} / gained ${r.onlyB})`;
  const meanText = (r, d) => `mean ${num(r.meanA, d)} -> ${num(r.meanB, d)} (B-A ${sgn(r.diff, v => v.toFixed(d))}, ${lv(r)} CI ${ci(r, v => sgn(v, w => w.toFixed(d)))}, ${r.n} games)`;
  for (const r of c.byChar) if (r.significant) add('char-win-diff', r.char, r, 'win rate ' + rateText(r));
  for (const r of c.bySeat) if (r.significant) add('seat-win-diff', 'seat ' + r.seat, r, 'win rate ' + rateText(r));
  if (c.finished.significant) add('finished-rate-diff', 'finished rate', c.finished, `${pct(c.finished.rateA)} -> ${pct(c.finished.rateB)} (B-A ${pp(c.finished.diff)}, ${lv(c.finished)} CI [${pp(c.finished.ci[0])}, ${pp(c.finished.ci[1])}])`);
  if (c.length.rounds.significant) add('rounds-diff', 'rounds', c.length.rounds, meanText(c.length.rounds, 2));
  if (c.length.turns.significant) add('turns-diff', 'turns', c.length.turns, meanText(c.length.turns, 2));
  if (c.bankruptcies.significant) add('bankruptcies-diff', 'bankruptcies per game', c.bankruptcies, meanText(c.bankruptcies, 3));
  return out;
}

// ══ files and CLI ══
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const SHARED = ['board', 'seed', 'players', 'chars', 'max-round', 'cash', 'opts', 'opts-replace', 'balance'];
const SIDE = ['max-round', 'cash', 'opts', 'opts-replace', 'balance'];
const OPTIONS = new Set(['help', 'a', 'b', 'games', 'workers', 'out', 'compare-id', 'format', ...SHARED, ...SIDE.flatMap(k => ['a-' + k, 'b-' + k])]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const playersOpt = p => (p[0] === p[1] ? p[0] : p[0] + '-' + p[1]);

// A side given as a run dir: its manifest, and the records it holds
function readRunDir(dir) {
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) throw new Error(`${dir} is not a run dir (no manifest.json)`);
  return { manifest: readJson(mf), records: [...loadGames(path.join(dir, 'games.jsonl'), false).values()] };
}
// Settings of the sides → what to play or read. o = parsed CLI options (strings).
function planSides(o) {
  for (const k of Object.keys(o)) if (!OPTIONS.has(k)) throw new Error('unknown option --' + k);
  const sides = {};
  for (const s of ['a', 'b']) {
    const own = {}; for (const k of SIDE) if (o[`${s}-${k}`] !== undefined) own[k] = o[`${s}-${k}`];
    if (o[s] !== undefined && Object.keys(own).length) throw new Error(`--${s} is a run dir; it cannot be combined with --${s}-${Object.keys(own)[0]}`);
    sides[s] = { dir: o[s] !== undefined ? path.resolve(o[s]) : null, own };
    if (sides[s].dir) Object.assign(sides[s], readRunDir(sides[s].dir));
  }
  const dirs = ['a', 'b'].filter(s => sides[s].dir);
  const games = o.games !== undefined ? Number(o.games) : (dirs.length ? Math.min(...dirs.map(s => sides[s].manifest.games)) : 100);
  if (!Number.isInteger(games) || games < 1) throw new Error(`--games must be an integer >= 1 (got ${o.games})`);
  const base = dirs.length ? sides[dirs[0]].manifest.cfg : null; // a side played from settings starts from the settings of the run dir
  const shared = {}; for (const k of SHARED) if (o[k] !== undefined) shared[k] = o[k];
  for (const s of ['a', 'b']) {
    const sd = sides[s]; if (sd.dir) continue;
    const fromDir = base ? { board: base.board, seed: base.seed, players: playersOpt(base.players), chars: base.chars, maxRound: base.maxRound, cash: base.cash, opts: base.opts, optsReplace: true, balance: base.balance } : {}; // the options of a run dir are already effective: used as they are
    const camel = k => k === 'max-round' ? 'maxRound' : k;
    const opts = Object.assign({}, fromDir); const given = Object.assign({}, shared, sd.own);
    if (given.opts !== undefined) delete opts.optsReplace; // new --opts: merged over the defaults unless --opts-replace
    for (const [k, v] of Object.entries(given)) opts[camel(k)] = v;
    sd.opts = Object.assign(opts, { games, workers: o.workers });
  }
  return { sides, games };
}
// Both sides must play the same table: board, base seed, players and characters (what the pairing is made of)
function checkConfigs(cfgA, cfgB) {
  const bad = ['board', 'seed', 'players', 'chars'].filter(k => !same(cfgA[k], cfgB[k]));
  if (bad.length) throw new Error(`A and B are not the same table: ${bad.map(k => `${k} ${JSON.stringify(cfgA[k])} vs ${JSON.stringify(cfgB[k])}`).join('; ')}`);
}
const describe = cfg => (cfg && Object.keys(cfg.balance).length ? 'balance ' + JSON.stringify(cfg.balance) : 'default balance');

// Plays or reads both sides, checks the pairing and compares. → { dir, cmp, info, names }
async function compareRuns(o, log = () => {}) {
  const { sides, games } = planSides(o);
  const norm = {}; // validate the settings of both sides before anything is played
  for (const s of ['a', 'b']) if (!sides[s].dir) norm[s] = normalize(Object.assign({}, sides[s].opts, { out: '.', runId: s }));
  const cfgs = { a: sides.a.dir ? sides.a.manifest.cfg : norm.a.cfg, b: sides.b.dir ? sides.b.manifest.cfg : norm.b.cfg };
  checkConfigs(cfgs.a, cfgs.b);
  const id = o['compare-id'] || `compare-${cfgs.a.board.replace(':', '-')}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}-s${cfgs.a.seed}`;
  if (!/^[\w.-]+$/.test(id)) throw new Error('--compare-id may only contain letters, digits, _ . -');
  const dir = path.resolve(o.out || path.join(__dirname, 'runs'), id), recs = {}, info = { id, games, a: null, b: null };
  for (const s of ['a', 'b']) {
    let manifest, records, source;
    if (sides[s].dir) { ({ manifest, records } = sides[s]); source = sides[s].dir; records = records.filter(r => r.index < games); }
    else {
      const r = await simulate(Object.assign({}, sides[s].opts, { out: dir, runId: s }), m => log(`[${s.toUpperCase()}] ${m}`));
      ({ manifest, records } = r); source = r.runDir;
    }
    recs[s] = records;
    info[s] = { runId: manifest.runId, source: path.relative(process.cwd(), source) || source, label: `${manifest.runId}: ${describe(manifest.cfg)}`, cfg: manifest.cfg, engineHash: manifest.engineHash, balanceHash: manifest.balanceHash, skillsHash: manifest.skillsHash, status: manifest.status, git: manifest.git };
  }
  const engine = loadEngine(cfgs.a.board, cfgs.a.balance);
  const names = Object.fromEntries(engine.CHARS.map(c => [c.id, c.name]));
  const cmp = comparePaired(recs.a, recs.b, { roster: Object.keys(names) });
  return { dir, cmp, info, names };
}

// ── tables (CSV) and Markdown ──
const r6 = x => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
function tables(res, names) {
  const rate = r => ({ games: r.n, wins_a: r.winsA, wins_b: r.winsB, rate_a: r.rateA, rate_b: r.rateB, diff: r.diff, ci_low: r.ci && r.ci[0], ci_high: r.ci && r.ci[1], lost: r.onlyA, gained: r.onlyB, p: r.p, significant: +r.significant, ...(res.team ? { fair: r.fair ?? null } : {}) });
  const cmpRow = (metric, r) => ({ metric, games: r.n, a: r.rateA ?? r.meanA, b: r.rateB ?? r.meanB, diff: r.diff, ci_low: r.ci && r.ci[0], ci_high: r.ci && r.ci[1], p: r.p, significant: +r.significant });
  const w = res.winnerChanges;
  return {
    summary: [cmpRow('finished_rate', res.finished), cmpRow('rounds', res.length.rounds), cmpRow('turns', res.length.turns), cmpRow('bankruptcies_per_game', res.bankruptcies)],
    win_by_char: res.byChar.map(r => Object.assign({ char: r.char, name: names[r.char] || '' }, rate(r))),
    win_by_seat: res.bySeat.map(r => Object.assign({ seat: r.seat }, rate(r))),
    winner_changes: [{ games: w.games, both_finished: w.bothFinished, changed: w.changed, share: w.share, ci_low: w.ci && w.ci[0], ci_high: w.ci && w.ci[1], finished_only_a: w.finishedOnlyA, finished_only_b: w.finishedOnlyB }],
    flags: res.flags.map(f => ({ severity: f.severity, kind: f.kind, subject: f.subject, diff: f.diff, ci_low: f.ci[0], ci_high: f.ci[1], message: f.message })),
  };
}
const ppc = x => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' pp');
const ppci = c => (c ? `[${ppc(c[0])}, ${ppc(c[1])}]` : '-');
const pv = p => (p === null ? '-' : p < 0.001 ? '<0.001' : p.toFixed(3));
const mark = r => (r.significant ? '**yes**' : '');
const ci0 = c => (c ? `[${pct(c[0])}, ${pct(c[1])}]` : '-');

function renderMarkdown(res, info, names) {
  const th = res.thresholds, nm = c => (names[c] ? `${c} (${names[c]})` : c), w = res.winnerChanges;
  const o = [`# Balance comparison${info.id ? ': ' + info.id : ''}`, ''];
  o.push(`- **A**: ${info.a.label} (${info.a.source}, engine ${info.a.engineHash}, balance ${info.a.balanceHash})`);
  o.push(`- **B**: ${info.b.label} (${info.b.source}, engine ${info.b.engineHash}, balance ${info.b.balanceHash})`);
  const ca = info.a.cfg, cb = info.b.cfg, diffs = ['maxRound', 'cash', 'opts', 'balance'].filter(k => !same(ca[k], cb[k]));
  o.push(`- Table: board \`${ca.board}\`, base seed ${ca.seed}, players ${ca.players[0] === ca.players[1] ? ca.players[0] : ca.players.join('-')}${ca.chars.length ? ', fixed characters ' + ca.chars.join(', ') : ''}; ${res.games} paired games`);
  o.push(`- Settings that differ: ${diffs.length ? diffs.map(k => `${k} A ${JSON.stringify(ca[k])} / B ${JSON.stringify(cb[k])}`).join('; ') : 'none (A and B are played with the same settings)'}`);
  if (info.a.engineHash !== info.b.engineHash) o.push('- Note: the two sides were played with different engine sources.');
  if (info.a.skillsHash !== info.b.skillsHash) o.push(`- Note: the two sides were played with different skill params (skills hash A ${info.a.skillsHash || 'none'}, B ${info.b.skillsHash || 'none'}).`);
  o.push(`- All differences are **B - A**. Game i of A and game i of B have the same seed, table size and characters on the same seats (checked); the games drift apart once the change matters. Rates: paired Newcombe interval (Wilson based) and exact McNemar p-value; means: paired differences with a normal interval. Win rates and length use the ${w.bothFinished} games finished on both sides.`);

  o.push('', '## Flags', '', `Flagged: the ${level(th.z)} interval of a metric, or the ${level(th.zRows)} interval of a character / seat win rate (32 characters at once), excludes 0 (rows with at least ${th.minGames} paired games). Thresholds: \`THRESHOLDS\` in balance/compare.js.`, '');
  o.push(res.flags.length ? res.flags.map(f => `- **${f.severity}** \`${f.kind}\`: ${f.message}`).join('\n') : '_No significant difference._');

  o.push('', '## Winner changes', '', `The winner (${res.team ? 'team' : 'seat'}) changed in ${w.changed} of ${w.bothFinished} games finished on both sides (${pct(w.share)}, 95% CI ${ci0(w.ci)}). Finished only in A: ${w.finishedOnlyA}, only in B: ${w.finishedOnlyB}.`
    + (w.examples.length ? ` Examples (game index): ${w.examples.join(', ')}.` : ''));

  o.push('', '## Overall', '');
  const m = (name, r, d) => [name, r.n, num(r.meanA, d), num(r.meanB, d), (r.diff >= 0 ? '+' : '') + num(r.diff, d), r.ci ? `[${num(r.ci[0], d)}, ${num(r.ci[1], d)}]` : '-', pv(r.p), mark(r)];
  const f = res.finished;
  o.push(table(['Metric', 'Games', 'A', 'B', 'B - A', `${level(th.z)} CI`, 'p', 'Significant'],
    [['Finished rate', f.n, pct(f.rateA), pct(f.rateB), ppc(f.diff), ppci(f.ci), pv(f.p), mark(f)], m('Rounds (mean)', res.length.rounds, 2), m('Turns (mean)', res.length.turns, 2), m('Bankruptcies per game', res.bankruptcies, 3)]));

  const fairCol = v => (res.team ? [v] : []); // the fair share column: Team Mode only (a Solo compare.md stays as it was)
  const head = first => [first, 'Games', 'A wins', 'B wins', 'A rate', 'B rate', ...fairCol('Fair'), 'B - A', 'CI', 'Lost', 'Gained', 'p', 'Significant'];
  const row = (label, r) => [label, r.n, r.winsA, r.winsB, pct(r.rateA), pct(r.rateB), ...fairCol(r.fair === null || r.fair === undefined ? '-' : pct(r.fair)), ppc(r.diff), ppci(r.ci), r.onlyA, r.onlyB, pv(r.p), mark(r)];
  o.push('', `## Win rate by character (${level(th.zRows)} CI, sorted by B - A)`, '', 'Lost = games a character won in A and not in B, gained = the other way round.', '', table(head('Character'), res.byChar.map(r => row(nm(r.char), r))));
  o.push('', `## Win rate by seat (${level(th.zRows)} CI)`, '', ...(res.team ? ['Team Mode: a seat wins when its team wins; fair share = 1 / teams.', ''] : []), table(head('Seat'), res.bySeat.map(r => row(r.seat, r))));
  return o.join('\n') + '\n';
}
function writeCompare(res, info, names, formats, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [], put = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); files.push(f); };
  if (formats.includes('md')) put('compare.md', renderMarkdown(res, info, names));
  if (formats.includes('json')) put('compare.json', JSON.stringify({ info, names, ciZ: CI_Z, compare: res }, (k, v) => r6(v), 2) + '\n');
  if (formats.includes('csv')) for (const [name, rows] of Object.entries(tables(res, names))) put(`compare-${name}.csv`, toCsv(rows));
  return files;
}

function summary(res, info) {
  const f = res.finished, w = res.winnerChanges, L = res.length, b = res.bankruptcies, d = (r, n) => `${num(r.meanA, n)} -> ${num(r.meanB, n)} (${(r.diff >= 0 ? '+' : '') + num(r.diff, n)}, CI [${num(r.ci && r.ci[0], n)}, ${num(r.ci && r.ci[1], n)}])${r.significant ? ' *' : ''}`;
  const o = [`${info.id}: ${res.games} paired games`, `  A ${info.a.label}`, `  B ${info.b.label}`,
    `  winner changed in ${w.changed}/${w.bothFinished} games (${pct(w.share)}); finished ${pct(f.rateA)} -> ${pct(f.rateB)}${f.significant ? ' *' : ''}`,
    `  rounds ${d(L.rounds, 2)}; turns ${d(L.turns, 1)}; bankruptcies/game ${d(b, 3)}`,
    `  flagged: ${res.flags.length ? res.flags.length : 'none'}${res.flags.length ? ' (* = significant)' : ''}`];
  for (const x of res.flags.slice(0, 8)) o.push('    - ' + x.message);
  if (res.flags.length > 8) o.push(`    ... ${res.flags.length - 8} more in compare.md`);
  return o.join('\n');
}

async function main(argv) {
  const a = parseArgs(argv);
  if (a.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  const formats = (a.format || FORMATS.join(',')).split(',').map(s => s.trim()).filter(Boolean);
  for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`--format: unknown format "${f}" (md, json, csv)`);
  if (!formats.length) throw new Error('--format is empty');
  const { dir, cmp, info, names } = await compareRuns(a, m => console.error(m));
  const files = writeCompare(cmp, info, names, formats, dir);
  console.log(summary(cmp, info));
  console.log(`  wrote ${path.relative(process.cwd(), dir) || '.'}/{${files.map(f => path.basename(f)).join(', ')}}`);
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { comparePaired, checkPairing, pairedRate, pairedMean, mcnemar, compareRuns, planSides, renderMarkdown, tables, writeCompare, summary, THRESHOLDS };
