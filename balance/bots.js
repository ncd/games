#!/usr/bin/env node
// Balance Lab bots (roadmap V1): measures a computer policy against another one on the same games.
// For the same per-game seeds it plays a BASELINE table (every seat plays the old policy) and a MIXED table (`--seats-new` seats play the
// new policy, the others the old one). Which seat holds the new policy rotates with the game index, so the seat bias cancels.
//
//   node balance/bots.js --board tycoon2:hex --games 1000 --seed 1 --players 4 --new strategic --old builtin
//   npm run balance:bots -- --board tycoon2:square --games 500 --new strategic:{\"horizon\":6} --seats-new 2
//   npm run balance:bots -- --new strategic --new-weights candidate-weights.json
//
// Options:
//   --new <policy>      policy under test: a spec of balance/policies.js                                            default strategic
//   --old <policy>      policy of the other seats (and of every seat of the baseline)                                default builtin
//                       a spec is `name`, `name:{"weight":value,...}` or `name:weights.json` (names: builtin, strategic, default, random, aggressive, conservative, investor, tactical)
//   --new-weights <f>   JSON file of weights added to the --new spec (--old-weights: the same for --old)
//   --seats-new <k>     seats of a game that play the new policy (1 <= k < players)                                  default 1
//   Table and run options of balance/simulate.js (see --help there; --players may be a range):
//   --board --games --seed --players --chars --max-round --cash --opts [--opts-replace] --balance --workers --out                     (same defaults)
//   --run-id <id>       name of the bots dir; an existing one is resumed                                             default bots-board-time-seed
// Files in <out>/<run-id>/: bots.md, bots.json, and the two tables base/ and mixed/ (games.jsonl + manifest.json, replayable with
// balance/simulate.js --replay <dir>/mixed --game <i>: the records carry the policy of each seat). A short summary goes to stdout.
//
// Statistics (analyzeBots, no I/O, over the games finished in both tables; the new seats = the seats that hold the new policy in game i):
//   - win rate of the new seat(s) against its fair share (mean of seats/players): Wilson interval, the interval must exclude the fair share.
//     Team Mode: a new seat wins when its TEAM wins (as report / compare); the fair share is (teams that hold a new seat) / teams
//   - lift = the same game and the same seat(s) played by the old policy (baseline) vs the new policy (mixed): paired difference of the
//     win rates with Newcombe's paired interval and the exact McNemar p-value (balance/compare.js)
//   - game length (rounds, turns), bankruptcies per game and the winner changes: comparePaired of balance/compare.js (baseline = A, mixed = B)
//   - bankruptcy rate of the new seat(s): Wilson interval, paired mean difference against the old policy at the same seat(s)
//   - refused actions: decide actions the rules refused (the built-in computer then played the move); must be 0
// The games of the two tables drift apart once the new policy plays differently, so the pairing mostly fixes the table (seats, characters,
// early dice); the intervals use the paired differences either way.
'use strict';
const fs = require('fs');
const path = require('path');
const { simulate, normalize, parseArgs } = require('./simulate.js');
const Policies = require('./policies.js');
const { comparePaired, pairedRate, pairedMean } = require('./compare.js');
const { wilson, CI_Z, isFinished, hasWinner, isTeam } = require('./metrics.js');
const { pct, num, level, table } = require('./report.js');

const THRESHOLDS = { z: CI_Z, minGames: 30 }; // interval of every rate / mean; fewer paired games than minGames are never called significant

// ══ pure core: no I/O ══

const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => (a.length ? sum(a) / a.length : null);
// every seat of a record plays the policy the table description says (the records come from the matching runs)
function checkSeats(rec, where, seats, pol) {
  if (!Array.isArray(rec.policies)) throw new Error(`${where} game ${rec.index} has no policies: not a run with seat policies (balance/bots.js)`);
  (rec.chars || []).forEach((c, s) => {
    const want = seats.includes(s) ? pol.alt : pol.base;
    if (c && rec.policies[s] !== want) throw new Error(`${where} game ${rec.index}: seat ${s} plays ${rec.policies[s]}, expected ${want}`);
  });
}

// analyzeBots(baseRecs, mixRecs, cfg, { thresholds }) → statistics of the new policy against the old one.
//   baseRecs / mixRecs  game records (games.jsonl) of the baseline table and of the mixed table of the same games
//   cfg                 cfg of the mixed run: players range and policy { base, alt, alts } (which seats hold `alt` is derived from it)
// Throws when the records are not the same games (comparePaired) or the seats do not play the policies cfg says.
function analyzeBots(baseRecs, mixRecs, cfg, { thresholds = null } = {}) {
  const pol = cfg.policy;
  if (!pol || !pol.alt) throw new Error('cfg.policy has no alternative policy: not a bots run');
  const th = Object.assign({}, THRESHOLDS, thresholds || {}), cycle = cfg.players[1] - cfg.players[0] + 1;
  const cmp = comparePaired(baseRecs, mixRecs, { thresholds: th });
  const mixBy = new Map(mixRecs.map(r => [r.index, r]));
  const games = baseRecs.slice().sort((a, b) => a.index - b.index).map(a => {
    const b = mixBy.get(a.index), seats = Policies.altSeats(pol, b.players, a.index, cycle);
    checkSeats(a, 'baseline', [], pol); checkSeats(b, 'mixed', seats, pol);
    return { a, b, seats, n: b.players };
  });
  const sig = (ci, v) => ci !== null && ci !== undefined && (ci[0] > v || ci[1] < v);

  // win rate of the new seat(s) in the games finished in both tables, and the same seat(s) played by the old policy
  const fin = games.filter(g => isFinished(g.a) && isFinished(g.b)), N = fin.length;
  // Team Mode: the new seat(s) win when one of their teams is the winning team (the win of a team, like report / compare); Solo: one of the seats is the winner
  const wonBy = (r, seats) => (isTeam(r) ? +(isFinished(r) && Number.isInteger(r.winTeam) && seats.some(s => r.teams[s] === r.winTeam)) : (hasWinner(r) && seats.includes(r.winner) ? 1 : 0));
  const teamCount = (r, seats) => new Set((seats || r.teams.map((t, s) => s)).map(s => r.teams[s]).filter(Number.isInteger)).size;
  const fairGame = g => (isTeam(g.b) ? teamCount(g.b, g.seats) / teamCount(g.b) : g.seats.length / g.n);
  const team = fin.some(g => isTeam(g.b));
  const lift = pairedRate(fin.map(g => wonBy(g.a, g.seats)), fin.map(g => wonBy(g.b, g.seats)), th.z);
  const fair = mean(fin.map(fairGame));
  const vsFair = wins => {
    const rate = N ? wins / N : null, ci = wilson(wins, N, th.z);
    return { n: N, wins, rate, ci, fair, diff: rate === null ? null : rate - fair, significant: N >= th.minGames && sig(ci, fair) };
  };
  const win = { fair, new: vsFair(lift.winsB), old: vsFair(lift.winsA), lift: Object.assign(lift, { z: th.z, significant: N >= th.minGames && sig(lift.ci, 0) }) };

  // bankruptcy of the new seat(s): share of those seats that went bankrupt, every game (older records lack `out`)
  const withOut = games.filter(g => g.a.out && g.b.out), seatCount = sum(withOut.map(g => g.seats.length));
  const out = (r, seats) => seats.filter(s => r.out[s]).length;
  const bk = pairedMean(withOut.map(g => out(g.a, g.seats) / g.seats.length), withOut.map(g => out(g.b, g.seats) / g.seats.length), th.z);
  const rateOf = k => ({ k, seats: seatCount, rate: seatCount ? k / seatCount : null, ci: wilson(k, seatCount, th.z) });
  const bankruptcy = { games: withOut.length, new: rateOf(sum(withOut.map(g => out(g.b, g.seats)))), old: rateOf(sum(withOut.map(g => out(g.a, g.seats)))),
    diff: bk.diff, ci: bk.ci, p: bk.p, z: th.z, significant: withOut.length >= th.minGames && sig(bk.ci, 0) };

  const refused = { base: sum(baseRecs.map(r => r.refused || 0)), mixed: sum(mixRecs.map(r => r.refused || 0)) };
  const finished = { games: games.length, base: baseRecs.filter(isFinished).length, mixed: mixRecs.filter(isFinished).length, both: N };
  const length = {};
  for (const k of ['rounds', 'turns']) { const r = cmp.length[k]; length[k] = { n: r.n, old: r.meanA, new: r.meanB, diff: r.diff, ci: r.ci, p: r.p, z: r.z, significant: r.significant }; }
  const flags = [];
  if (refused.base + refused.mixed) flags.push({ kind: 'refused-actions', severity: 'error', message: `${refused.base + refused.mixed} decide action(s) were refused by the rules (base ${refused.base}, mixed ${refused.mixed}); the policy must only play legal actions` });
  if (finished.base < games.length || finished.mixed < games.length) flags.push({ kind: 'unfinished', severity: 'warn', message: `games that never finished: baseline ${games.length - finished.base}, mixed ${games.length - finished.mixed}` });

  const verdict = N < th.minGames ? 'too few games to tell' : win.lift.ci[0] > 0 ? 'better than the old policy' : win.lift.ci[1] < 0 ? 'worse than the old policy' : 'no significant difference to the old policy';
  return { games: games.length, paired: N, ...(team ? { team } : {}), seatsNew: pol.alts, policy: pol, thresholds: th, verdict, win, length, bankruptcy,
    bankruptciesPerGame: { n: cmp.bankruptcies.n, old: cmp.bankruptcies.meanA, new: cmp.bankruptcies.meanB, diff: cmp.bankruptcies.diff, ci: cmp.bankruptcies.ci, significant: cmp.bankruptcies.significant },
    winnerChanges: cmp.winnerChanges, refused, finished, flags };
}

// ══ files and CLI ══
const SHARED = ['board', 'games', 'seed', 'players', 'chars', 'max-round', 'cash', 'opts', 'opts-replace', 'balance', 'workers'];
const OPTIONS = new Set(['help', 'out', 'run-id', 'new', 'old', 'new-weights', 'old-weights', 'seats-new', ...SHARED]);

// policy spec + optional weights file → canonical spec
function specOf(spec, weightsFile) {
  const s = Policies.parseSpec(spec).spec;
  return weightsFile === undefined ? s : Policies.withWeights(s, Policies.readWeights(weightsFile));
}

// Plays (or resumes) the baseline and the mixed table, analyzes them. o = parsed CLI options (strings) or the same keys with values.
// → { dir, res, info }
async function runBots(o, log = () => {}) {
  for (const k of Object.keys(o)) if (!OPTIONS.has(k)) throw new Error('unknown option --' + k);
  const oldSpec = specOf(o.old || 'builtin', o['old-weights']), newSpec = specOf(o.new || 'strategic', o['new-weights']);
  const shared = {}; for (const k of SHARED) if (o[k] !== undefined) shared[k] = o[k];
  const board = o.board || 'tycoon2:square';
  const id = o['run-id'] || `bots-${board.replace(':', '-')}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')}-s${o.seed ?? 1}`;
  if (!/^[\w.-]+$/.test(id)) throw new Error('--run-id may only contain letters, digits, _ . -');
  const dir = path.resolve(o.out || path.join(__dirname, 'runs'), id);
  const sides = { base: { policy: { base: oldSpec } }, mixed: { policy: { base: oldSpec, alt: newSpec, alts: o['seats-new'] ?? 1 } } }, recs = {}, manifests = {};
  for (const s of Object.keys(sides)) sides[s].opts = Object.assign({}, shared, { out: dir, runId: s, policy: sides[s].policy });
  for (const s of Object.keys(sides)) normalize(sides[s].opts); // validate both tables before anything is played
  for (const s of Object.keys(sides)) { const r = await simulate(sides[s].opts, m => log(`[${s}] ${m}`)); recs[s] = r.records; manifests[s] = r.manifest; }
  const cfg = manifests.mixed.cfg, res = analyzeBots(recs.base, recs.mixed, cfg);
  const info = { id, board: cfg.board, seed: cfg.seed, players: cfg.players, chars: cfg.chars, maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts, balance: cfg.balance,
    games: manifests.mixed.games, new: newSpec, old: oldSpec, seatsNew: res.seatsNew, engineHash: manifests.mixed.engineHash, balanceHash: manifests.mixed.balanceHash,
    git: manifests.mixed.git, status: [manifests.base.status, manifests.mixed.status] };
  return { dir, res, info };
}

// ── Markdown, JSON, stdout ──
const r6 = x => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
const ppc = x => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' pp');
const ppci = c => (c ? `[${ppc(c[0])}, ${ppc(c[1])}]` : '-');
const ci0 = c => (c ? `[${pct(c[0])}, ${pct(c[1])}]` : '-');
const pv = p => (p === null || p === undefined ? '-' : p < 0.001 ? '<0.001' : p.toFixed(3));
const mark = r => (r.significant ? '**yes**' : '');
const sgn = (x, d) => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + x.toFixed(d));
const seatsText = (k, n) => `${k} seat${k > 1 ? 's' : ''}${n ? ' of ' + n : ''}`;
const playersText = p => (p[0] === p[1] ? p[0] : p.join('-'));

function renderMarkdown(res, info) {
  const z = res.thresholds.z, w = res.win, L = res.length, b = res.bankruptcy, f = res.finished, wc = res.winnerChanges;
  const o = [`# Bot comparison: ${info.id}`, ''];
  o.push(`- **New** \`${info.new}\` on ${seatsText(info.seatsNew)} per game, **old** \`${info.old}\` on the other seats. Baseline table: every seat plays \`${info.old}\`.`);
  o.push(`- Table: board \`${info.board}\`, base seed ${info.seed}, players ${playersText(info.players)}, ${info.games} games per table, round limit ${info.maxRound}, cash \`${info.cash}\``
    + (info.chars.length ? `, fixed characters ${info.chars.join(', ')}` : '') + (Object.keys(info.balance).length ? `, balance overrides ${JSON.stringify(info.balance)}` : '')
    + (info.git ? `, commit ${info.git.commit.slice(0, 8)}${info.git.dirty ? ' (dirty)' : ''}` : '') + `, engine ${info.engineHash}`);
  o.push('- Game i of both tables has the same seed, table size and characters; the seat of the new policy rotates with the game index (the seat bias cancels). The games drift apart once the new policy plays differently, so the pairing mostly fixes the table; the intervals use the paired differences either way.');
  o.push(`- Rates: Wilson ${level(z)} interval; lift: paired Newcombe interval (Wilson based) and exact McNemar p-value; means: paired differences with a normal interval. Win rates and length use the ${res.paired} games finished in both tables.`);
  o.push('', `**Verdict: ${res.verdict}.** Win rate of the new seat ${pct(w.new.rate)} ${ci0(w.new.ci)} against ${pct(w.fair)} fair share; lift against the old policy at the same seat ${ppc(w.lift.diff)} ${ppci(w.lift.ci)}.`);

  o.push('', '## Flags', '');
  o.push(res.flags.length ? res.flags.map(x => `- **${x.severity}** \`${x.kind}\`: ${x.message}`).join('\n') : '_None: no refused action, every game finished._');

  o.push('', `## Win rate of the new seat${info.seatsNew > 1 ? 's' : ''} (${level(z)} CI)`, '');
  o.push(res.team ? `Team Mode: the new seat${info.seatsNew > 1 ? 's win when one of their teams wins' : ' wins when its team wins'} (the teammate may play the old policy); the fair share is (teams that hold a new seat) / teams. Winner changes below count the winning team.`
    : info.seatsNew > 1 ? `The ${info.seatsNew} seats together: a win by any of them counts once; the fair share is seats / players.` : 'One seat per game; the fair share is 1 / players.', '');
  const wr = (name, r) => [name, r.n, r.wins, pct(r.rate), ci0(r.ci), pct(r.fair), ppc(r.diff), mark(r)];
  o.push(table(['', 'Games', 'Wins', 'Win rate', 'CI', 'Fair share', 'Rate - fair', 'Excludes fair'], [wr(`Old policy at those seats (baseline)`, w.old), wr('New policy (mixed table)', w.new)]));
  const l = w.lift;
  o.push('', `**Lift (new - old, same game, same seats):** ${ppc(l.diff)}, ${level(z)} CI ${ppci(l.ci)}, p ${pv(l.p)} (McNemar). Won with the old policy only: ${l.onlyA}, with the new policy only: ${l.onlyB}, with both: ${l.both}. ${l.significant ? '**Significant.**' : 'Not significant.'}`);

  o.push('', '## Game length and bankruptcies', '');
  const m = (name, r, d) => [name, r.n, num(r.old, d), num(r.new, d), sgn(r.diff, d), r.ci ? `[${num(r.ci[0], d)}, ${num(r.ci[1], d)}]` : '-', pv(r.p), mark(r)];
  const bp = b => [`Bankrupt new seat${info.seatsNew > 1 ? 's' : ''}`, b.games, pct(b.old.rate), pct(b.new.rate), ppc(b.diff), ppci(b.ci), pv(b.p), mark(b)];
  const bg = res.bankruptciesPerGame;
  o.push(table(['Metric', 'Games', 'Old (baseline)', 'New (mixed)', 'New - old', `${level(z)} CI`, 'p', 'Significant'],
    [m('Rounds (mean)', L.rounds, 2), m('Turns (mean)', L.turns, 1), bp(b), m('Bankruptcies per game (all seats)', bg, 3)]));
  o.push('', `Bankruptcy rate of the new seat(s): ${b.new.k} of ${b.new.seats} seats (${pct(b.new.rate)}, ${level(z)} CI ${ci0(b.new.ci)}); old policy at the same seats ${b.old.k} (${pct(b.old.rate)}, CI ${ci0(b.old.ci)}).`);
  o.push(`The winner (seat) changed in ${wc.changed} of ${wc.bothFinished} games finished in both tables (${pct(wc.share)}).`);

  o.push('', '## Checks', '');
  o.push(table(['Check', 'Baseline', 'Mixed'], [['Games finished', `${f.base} / ${f.games}`, `${f.mixed} / ${f.games}`], ['Refused actions (must be 0)', res.refused.base, res.refused.mixed]]));
  return o.join('\n') + '\n';
}

function summary(res, info) {
  const w = res.win, l = w.lift, L = res.length, b = res.bankruptcy, f = res.finished, z = level(res.thresholds.z);
  const o = [`${info.id}: ${res.games} paired games on ${info.board}, ${playersText(info.players)} players; new ${info.new} on ${seatsText(info.seatsNew)}, old ${info.old}`,
    `  verdict: ${res.verdict}`,
    `  new seat wins ${pct(w.new.rate)} ${ci0(w.new.ci)} vs fair ${pct(w.fair)} (${ppc(w.new.diff)})${w.new.significant ? ' *' : ''}`,
    `  old policy at the same seat/game: ${pct(w.old.rate)} -> new ${pct(w.new.rate)}: lift ${ppc(l.diff)}, ${z} CI ${ppci(l.ci)}, p ${pv(l.p)}${l.significant ? ' *' : ''} (lost ${l.onlyA}, gained ${l.onlyB})`,
    `  rounds ${num(L.rounds.old, 2)} -> ${num(L.rounds.new, 2)} (${sgn(L.rounds.diff, 2)})${L.rounds.significant ? ' *' : ''}; turns ${num(L.turns.old, 1)} -> ${num(L.turns.new, 1)} (${sgn(L.turns.diff, 1)})${L.turns.significant ? ' *' : ''}`,
    `  bankrupt new seat ${pct(b.old.rate)} -> ${pct(b.new.rate)} (${ppc(b.diff)})${b.significant ? ' *' : ''}`,
    `  finished ${f.base}/${f.games} baseline, ${f.mixed}/${f.games} mixed; refused actions ${res.refused.base + res.refused.mixed}`];
  for (const x of res.flags) o.push(`  ${x.severity.toUpperCase()}: ${x.message}`);
  o.push('  (* = the interval excludes the reference: the fair share, or 0 for a difference)');
  return o.join('\n');
}

function writeBots(res, info, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [path.join(dir, 'bots.md'), path.join(dir, 'bots.json')];
  fs.writeFileSync(files[0], renderMarkdown(res, info));
  fs.writeFileSync(files[1], JSON.stringify({ info, ciZ: CI_Z, bots: res }, (k, v) => r6(v), 2) + '\n');
  return files;
}

async function main(argv) {
  const a = parseArgs(argv);
  if (a.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  const { dir, res, info } = await runBots(a, m => console.error(m));
  const files = writeBots(res, info, dir);
  console.log(summary(res, info));
  console.log(`  wrote ${path.relative(process.cwd(), dir) || '.'}/{${files.map(f => path.basename(f)).join(', ')}} and base/, mixed/ (replayable with balance/simulate.js --replay)`);
  return res.refused.base + res.refused.mixed > 0 ? 1 : 0;
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { analyzeBots, runBots, renderMarkdown, summary, writeBots, specOf, THRESHOLDS };
