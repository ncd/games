// Balance Lab compare (balance/compare.js): paired statistics against hand-checked values, pairing validation, identical
// sides give no difference and no flags, rigged synthetic data is flagged, and one small real comparison where side B has
// another BALANCE value (MC_MULT), through the module and through the CLI.
// usage: node tests/balance_compare.js
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const C = require('../balance/compare.js');
const { simulate } = require('../balance/simulate.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const near = (a, b, eps = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= eps;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-compare-'));
const ROOT = path.join(__dirname, '..');
const cli = args => execFileSync('node', ['balance/compare.js', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const throws = (f, re, m) => { try { f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const rejects = async (f, re, m) => { try { await f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const arr = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// one record in the shape simulate.js writes
function rec(index, chars, winner, o = {}) {
  const players = chars.filter(Boolean).length, fin = o.phase !== 'play';
  return Object.assign({ index, seed: 1000 + index, players, phase: 'over', winner: fin ? winner : null, winnerChar: fin ? chars[winner] : null, how: 'groups', round: 15, turns: 15 * players,
    hash: 'x', chars, out: chars.map(c => (c ? 0 : null)), steps: { dice: 15 * players, bankrupt: 0 } }, o);
}

(async () => {
  // 1. paired rate: 2x2 table (30 both, 5 only A, 15 only B, 50 neither) checked against an independent implementation of Newcombe method 10
  const table = (a, b, c, d) => [[...Array(a).fill(1), ...Array(b).fill(1), ...Array(c).fill(0), ...Array(d).fill(0)], [...Array(a).fill(1), ...Array(b).fill(0), ...Array(c).fill(1), ...Array(d).fill(0)]];
  let r = C.pairedRate(...table(30, 5, 15, 50));
  ok(r.n === 100 && r.winsA === 35 && r.winsB === 45 && r.onlyA === 5 && r.onlyB === 15 && near(r.diff, 0.1) && near(r.ci[0], 0.014438, 1e-5) && near(r.ci[1], 0.182802, 1e-5), 'paired rate 95%: ' + JSON.stringify(r));
  r = C.pairedRate(...table(30, 5, 15, 50), 2.576);
  ok(near(r.ci[0], -0.011811, 1e-5) && near(r.ci[1], 0.207154, 1e-5), 'paired rate 99%: ' + r.ci);
  r = C.pairedRate(...table(5, 0, 10, 85));
  ok(near(r.diff, 0.1) && near(r.ci[0], 0.043299, 1e-5) && near(r.ci[1], 0.171399, 1e-5), 'paired rate (no only-A pairs): ' + r.ci);
  r = C.pairedRate(...table(2, 0, 0, 98));
  ok(r.diff === 0 && r.ci[0] < 0 && r.ci[1] > 0 && near(r.ci[1], 0.035515, 1e-5) && r.p === 1, 'paired rate of identical sides: ' + JSON.stringify(r));
  ok(C.pairedRate([], []).ci === null && C.pairedRate([], []).diff === null, 'paired rate of no games');
  // pairing narrows the interval: the same marginal rates (A 35%, B 45%) with strongly matching pairs are tighter than with independent ones
  const tight = C.pairedRate(...table(35, 0, 10, 55)), loose = C.pairedRate(...table(16, 19, 29, 36));
  ok(near(tight.diff, 0.1) && near(loose.diff, 0.1) && tight.ci[1] - tight.ci[0] < loose.ci[1] - loose.ci[0], `pairing does not narrow the interval: ${tight.ci} vs ${loose.ci}`);
  // exact McNemar: 2 vs 10 → 2 * (1 + 12 + 66) / 4096
  ok(near(C.mcnemar(2, 10), 0.0385742, 1e-6) && near(C.mcnemar(10, 2), 0.0385742, 1e-6) && C.mcnemar(3, 3) === 1 && C.mcnemar(0, 0) === 1 && near(C.mcnemar(0, 5), 2 / 32), 'mcnemar');
  ok(C.mcnemar(5, 45) < 1e-7 && C.mcnemar(200, 260) > 0 && C.mcnemar(200, 260) < 0.01, 'mcnemar with large counts');

  // 2. paired mean: differences 1..10 → mean 5.5, sd 3.0277, interval 5.5 ± 1.96 * 0.9574
  const x = arr(10, i => 10 + 3 * i), y = x.map((v, i) => v + i + 1);
  r = C.pairedMean(x, y);
  ok(near(r.diff, 5.5) && near(r.sd, 3.02765, 1e-4) && near(r.ci[0], 3.6234, 1e-3) && near(r.ci[1], 7.3766, 1e-3) && near(r.meanB - r.meanA, 5.5) && r.p < 0.001, 'paired mean: ' + JSON.stringify(r));
  r = C.pairedMean([1, 2, 3], [1, 2, 3]);
  ok(r.diff === 0 && r.ci[0] === 0 && r.ci[1] === 0 && r.p === 1, 'paired mean of identical values');
  r = C.pairedMean([1, 2, 3], [3, 4, 5]);
  ok(r.diff === 2 && r.ci[0] === 2 && r.p === 0, 'constant shift is always significant');
  ok(C.pairedMean([], []).ci === null, 'paired mean of no games');

  // 3. pairing validation
  const A = arr(40, i => rec(i, ['a', 'b', 'c'], i % 3));
  const B = A.map(q => Object.assign({}, q));
  ok(C.checkPairing(A, B).ok && C.checkPairing(A, B).games === 40, 'identical records are not paired');
  ok(C.checkPairing(A, B.slice().reverse()).ok, 'order of the records matters');
  const bad1 = B.map(q => (q.index === 7 ? Object.assign({}, q, { seed: 5 }) : q));
  throws(() => C.comparePaired(A, bad1), /not paired.*differ in seed.*7/, 'different seed accepted');
  throws(() => C.comparePaired(A, B.map(q => (q.index === 3 ? Object.assign({}, q, { chars: ['a', 'c', 'b'] }) : q))), /characters \/ seats/, 'different characters / seat order accepted');
  throws(() => C.comparePaired(A, B.map(q => (q.index === 3 ? Object.assign({}, q, { players: 2 }) : q))), /table size/, 'different table size accepted');
  throws(() => C.comparePaired(A, B.slice(1)), /missing in B.*0/, 'missing game accepted');
  throws(() => C.comparePaired(A.slice(0, 39), B), /missing in A.*39/, 'extra game accepted');
  throws(() => C.comparePaired(A, B.concat(B[0])), /appears twice/, 'duplicate game accepted');
  throws(() => C.comparePaired([], []), /no game is in both/, 'no games accepted');
  throws(() => C.comparePaired(A, B.map((q, i) => (i ? q : { phase: 'over' }))), /no game index/, 'record without index accepted');
  let err = null; try { C.comparePaired(A, bad1); } catch (e) { err = e; }
  ok(err && Array.isArray(err.problems) && err.problems.length === 1, 'error carries no problem list');
  ok(C.comparePaired(A, B.map(q => Object.assign({}, q, { chars: ['x', 'y', 'z'] })), { pair: { chars: false } }).games === 40, 'pair option does not relax the characters check');

  // 4. identical sides: zero differences, no flag, no winner changed (a spread of winners, rounds and bankruptcies)
  const big = arr(200, i => rec(i, ['a', 'b'], i % 2, { round: 12 + (i % 9), turns: 40 + (i % 13), steps: { dice: 40, bankrupt: i % 3 === 0 ? 1 : 0 } }));
  const same = C.comparePaired(big, big.map(q => Object.assign({}, q)), { roster: ['a', 'b', 'z'] });
  ok(same.flags.length === 0 && same.winnerChanges.changed === 0 && same.winnerChanges.share === 0 && same.winnerChanges.examples.length === 0, 'identical sides: ' + JSON.stringify(same.flags));
  ok(same.byChar.every(q => q.diff === 0 || q.diff === null) && same.bySeat.every(q => q.diff === 0 && !q.significant) && same.length.rounds.diff === 0 && same.bankruptcies.diff === 0 && same.finished.diff === 0, 'identical sides: differences are not zero');
  ok(same.byChar.length === 3 && same.byChar.find(q => q.char === 'z').n === 0 && !same.byChar.find(q => q.char === 'z').significant, 'roster character that never played');
  ok(JSON.stringify(C.comparePaired(big, big)) === JSON.stringify(C.comparePaired(big, big)), 'comparison is not repeatable');

  // 5. rigged B: winner always seat 0 (a), games 3 rounds longer, one bankruptcy in every game, the last 30 games never finish in B
  const rigged = big.map(q => Object.assign({}, q, { winner: 0, winnerChar: 'a', round: q.round + 3, turns: q.turns + 9, steps: Object.assign({}, q.steps, { bankrupt: 1 }) }))
    .map(q => (q.index >= 170 ? Object.assign({}, q, { phase: 'play', winner: null, winnerChar: null, how: null }) : q));
  const rg = C.comparePaired(big, rigged);
  const kinds = rg.flags.map(f => f.kind).sort().join();
  ok(kinds === 'bankruptcies-diff,char-win-diff,char-win-diff,finished-rate-diff,rounds-diff,seat-win-diff,seat-win-diff,turns-diff', 'rigged flags: ' + kinds);
  const ca = rg.byChar.find(q => q.char === 'a'), cb = rg.byChar.find(q => q.char === 'b');
  ok(ca.significant && ca.diff > 0 && ca.ci[0] > 0 && cb.significant && cb.diff < 0 && cb.ci[1] < 0 && rg.byChar[0].char === 'a', 'rigged characters: ' + JSON.stringify([ca, cb]));
  ok(ca.n === 170 && ca.onlyB === 85 && ca.onlyA === 0 && ca.winsB === 170 && ca.winsA === 85 && ca.z === 2.576 && rg.finished.z === 1.96, 'rigged counts / z: ' + JSON.stringify(ca));
  ok(rg.winnerChanges.bothFinished === 170 && rg.winnerChanges.changed === 85 && near(rg.winnerChanges.share, 0.5) && rg.winnerChanges.finishedOnlyA === 30 && rg.winnerChanges.finishedOnlyB === 0 && rg.winnerChanges.examples.length === 10, 'winner changes: ' + JSON.stringify(rg.winnerChanges));
  ok(near(rg.length.rounds.diff, 3) && near(rg.length.turns.diff, 9) && near(rg.bankruptcies.diff, 1 - 67 / 200) && near(rg.finished.diff, -0.15) && rg.finished.significant, 'rigged differences: ' + JSON.stringify([rg.length.rounds.diff, rg.bankruptcies.diff, rg.finished.diff]));
  ok(rg.flags.every(f => (f.ci[0] > 0) === (f.ci[1] > 0) && f.message.includes(f.subject)), 'a flag whose interval contains 0');
  // thresholds: minGames silences small samples, a stricter z removes flags; the input is left alone
  ok(C.comparePaired(big.slice(0, 20), rigged.slice(0, 20)).flags.length === 0, 'rows under minGames flagged');
  ok(C.comparePaired(big, rigged, { thresholds: { z: 8, zRows: 8 } }).flags.length < rg.flags.length, 'thresholds option is ignored');
  const snapshot = JSON.stringify(big); C.comparePaired(big, rigged);
  ok(JSON.stringify(big) === snapshot, 'comparePaired changed its input');

  // 5b. Team Mode records: a seat wins when its TEAM wins (as report / skillreport), the fair share is 1 / teams, a changed winner is a changed winning team.
  // 6 seats, teams [0,1,2,0,1,2]; A: winning team i % 3 (winner seat = team), B: team 0 always, the winner seat is the teammate (seat 3)
  const tchars = ['a', 'b', 'c', 'd', 'e', 'f'], tteams = [0, 1, 2, 0, 1, 2];
  const trec = (i, winTeam, winner, o = {}) => rec(i, tchars, winner, Object.assign({ teams: tteams, winTeam, teamWorth: [1, 1, 1] }, o));
  const tA = arr(100, i => trec(i, i % 3, i % 3)), tB = arr(100, i => trec(i, 0, 3));
  const tc = C.comparePaired(tA, tB, { roster: tchars }), tcr = k => tc.byChar.find(q => q.char === k);
  ok(tc.team === true && tcr('a').n === 100 && tcr('a').winsA === 34 && tcr('a').winsB === 100 && tcr('a').onlyB === 66 && tcr('a').onlyA === 0, 'team paired lift of a: ' + JSON.stringify(tcr('a')));
  ok(tcr('d').winsA === 34 && tcr('d').winsB === 100 && near(tcr('d').rateA, 0.34) && near(tcr('d').diff, 0.66), 'the teammate d of the winning team must win too (seat 3 never won in A): ' + JSON.stringify(tcr('d')));
  ok(tcr('b').winsA === 33 && tcr('b').winsB === 0 && tcr('e').winsA === 33 && tcr('c').winsA === 33 && tcr('f').onlyA === 33, 'team rows of the other teams');
  ok(near(tcr('a').fair, 1 / 3) && tc.bySeat.every(q => near(q.fair, 1 / 3)) && tc.bySeat.find(q => q.seat === 3).winsA === 34, 'fair share is 1 / teams (not 1 / players), by seat: ' + JSON.stringify(tc.bySeat[3]));
  ok(tc.winnerChanges.bothFinished === 100 && tc.winnerChanges.changed === 66 && near(tc.winnerChanges.share, 0.66), 'winner changed by team (not by seat, which would give 100): ' + JSON.stringify(tc.winnerChanges));
  ok(tcr('a').significant && tcr('a').ci[0] > 0 && tc.flags.some(f => f.kind === 'char-win-diff' && f.subject === 'a'), 'team lift of a not flagged');
  ok(C.comparePaired(tA, tA.map(q => Object.assign({}, q)), { roster: tchars }).flags.length === 0, 'identical team sides flagged');
  // a team game with an unfinished side: the draw (no winTeam) is no win for anybody and a changed winner when the other side has one
  const tD = tA.map(q => (q.index < 6 ? Object.assign({}, q, { winTeam: null, winner: null }) : q));
  const td = C.comparePaired(tA, tD, { roster: tchars });
  ok(td.winnerChanges.changed === 6 && td.byChar.every(q => q.winsB <= q.winsA), 'team game without a winning team: ' + JSON.stringify(td.winnerChanges));
  throws(() => C.comparePaired(tA, tB.map(q => (q.index === 2 ? Object.assign({}, q, { teams: [0, 0, 1, 1, 2, 2] }) : q))), /differ in teams/, 'different teams accepted');
  const tmd = C.renderMarkdown(tc, { id: 't', a: { label: 'A', source: 'a', engineHash: 'x', balanceHash: 'y', cfg: { board: 'b', seed: 1, players: [6, 6], chars: [], balance: {} } }, b: { label: 'B', source: 'b', engineHash: 'x', balanceHash: 'y', cfg: { board: 'b', seed: 1, players: [6, 6], chars: [], balance: {} } } }, {});
  ok(/winner \(team\) changed in 66 of 100/.test(tmd) && /Fair/.test(tmd) && /fair share = 1 \/ teams/.test(tmd) && /33\.3%/.test(tmd), 'team compare.md');
  ok('fair' in C.tables(tc, {}).win_by_char[0] && 'fair' in C.tables(tc, {}).win_by_seat[0], 'team CSV tables lack the fair column');
  // a Solo comparison keeps the files it always had: no `team` key, no `fair` key / column (compare.json, the CSV tables, compare.md)
  const sc = C.comparePaired(big, rigged, { roster: ['a', 'b'] }), smd = C.renderMarkdown(sc, { id: 's', a: { label: 'A', source: 'a', engineHash: 'x', balanceHash: 'y', cfg: { board: 'b', seed: 1, players: [2, 2], chars: [], balance: {} } }, b: { label: 'B', source: 'b', engineHash: 'x', balanceHash: 'y', cfg: { board: 'b', seed: 1, players: [2, 2], chars: [], balance: {} } } }, {});
  ok(!('team' in sc) && sc.byChar.every(q => !('fair' in q)) && sc.bySeat.every(q => !('fair' in q)), 'Solo comparison carries team / fair keys: ' + JSON.stringify(Object.keys(sc)));
  ok(!('fair' in C.tables(sc, {}).win_by_char[0]) && !('fair' in C.tables(sc, {}).win_by_seat[0]) && !/Fair/.test(smd) && /winner \(seat\) changed/.test(smd) && /\| Seat \| Games \| A wins \| B wins \| A rate \| B rate \| B - A \|/.test(smd), 'Solo compare.md / CSV changed');

  // 6. real comparison: same table, B has another BALANCE value (MC_MULT: salary of the MC character, a real key of BALANCE)
  ok('MC_MULT' in require('../tycoon-hex/engine.js').BALANCE, 'MC_MULT is not a BALANCE key any more; pick another one for this test');
  fs.writeFileSync(path.join(tmp, 'cand.json'), JSON.stringify({ MC_MULT: 6 }));
  const base = { out: tmp, games: 40, seed: 3, players: '2-3', chars: 'mc', workers: 0 };
  const e = await C.compareRuns(Object.assign({}, base, { 'compare-id': 'e2e', 'b-balance': path.join(tmp, 'cand.json') }));
  const mc = e.cmp.byChar.find(q => q.char === 'mc');
  ok(e.cmp.games === 40 && e.cmp.pairing.ok && e.info.a.runId === 'a' && e.info.b.cfg.balance.MC_MULT === 6 && Object.keys(e.info.a.cfg.balance).length === 0, 'e2e setup');
  ok(fs.existsSync(path.join(tmp, 'e2e', 'a', 'games.jsonl')) && fs.existsSync(path.join(tmp, 'e2e', 'b', 'manifest.json')), 'sides are not kept in the compare dir');
  ok(mc.n === 40 && mc.diff > 0 && mc.significant && mc.onlyB > mc.onlyA && e.cmp.flags.some(f => f.kind === 'char-win-diff' && f.subject === 'mc'), 'MC_MULT 6 did not lift mc: ' + JSON.stringify(mc));
  ok(e.cmp.winnerChanges.changed > 0 && e.cmp.winnerChanges.changed <= 40, 'no winner changed');
  const recs = d => fs.readFileSync(path.join(d, 'games.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const ra = recs(path.join(tmp, 'e2e', 'a')), rb = recs(path.join(tmp, 'e2e', 'b'));
  ok(ra.length === 40 && ra.every((q, i) => q.seed === rb[i].seed && q.players === rb[i].players && q.chars.join() === rb[i].chars.join()), 'A and B do not share seeds / seats / characters');
  ok(ra.some((q, i) => q.hash !== rb[i].hash), 'the balance override did not change any game');
  // run dirs as sides give the same comparison without playing again; one side can be a run dir and the other settings
  const dirs = await C.compareRuns({ a: path.join(tmp, 'e2e', 'a'), b: path.join(tmp, 'e2e', 'b'), out: tmp, 'compare-id': 'fromdirs' });
  ok(JSON.stringify(dirs.cmp) === JSON.stringify(e.cmp) && !fs.existsSync(path.join(tmp, 'fromdirs', 'a')), 'run dirs as sides: other result, or played again');
  const half = await C.compareRuns({ a: path.join(tmp, 'e2e', 'a'), 'b-balance': path.join(tmp, 'cand.json'), out: tmp, 'compare-id': 'half', workers: 0 });
  ok(JSON.stringify(half.cmp) === JSON.stringify(e.cmp) && fs.existsSync(path.join(tmp, 'half', 'b', 'games.jsonl')) && !fs.existsSync(path.join(tmp, 'half', 'a')), 'run dir + settings side: other result');
  // the same settings on both sides: zero difference, no flag
  const idn = await C.compareRuns(Object.assign({}, base, { 'compare-id': 'identical', games: 20 }));
  ok(idn.cmp.flags.length === 0 && idn.cmp.winnerChanges.changed === 0 && idn.cmp.byChar.every(q => !q.diff) && idn.cmp.length.rounds.diff === 0 && idn.cmp.bankruptcies.diff === 0, 'identical real sides: ' + JSON.stringify(idn.cmp.flags));
  // skill params (S2-C): with skills on, B with other params is another configuration (hash, settings that differ, note in the report); the same params written
  // differently are the same configuration (same hash); the games themselves are equal while no skill is used
  fs.writeFileSync(path.join(tmp, 'skcand.json'), JSON.stringify({ skills: { kimdan: { params: { refundRate: 0.5 } } } }));
  fs.writeFileSync(path.join(tmp, 'skdef.json'), JSON.stringify({ skills: { kimdan: { params: { refundRate: 0.3 } } } }));
  const sbase = Object.assign({}, base, { games: 6, chars: undefined, opts: { mortOn: true, skills: true } });
  const sk = await C.compareRuns(Object.assign({}, sbase, { 'compare-id': 'skills', 'b-balance': path.join(tmp, 'skcand.json') }));
  const skd = await C.compareRuns(Object.assign({}, sbase, { 'compare-id': 'skillsdef', 'b-balance': path.join(tmp, 'skdef.json') }));
  ok(sk.info.a.skillsHash && sk.info.b.skillsHash && sk.info.a.skillsHash !== sk.info.b.skillsHash, 'balance:compare: other skill params give the same skills hash');
  ok(sk.info.a.cfg.balance && JSON.stringify(sk.info.b.cfg.balance) === JSON.stringify({ skills: { kimdan: { params: { refundRate: 0.5 } } } }), 'balance:compare: the skills override is not in the side settings');
  const skMd = C.renderMarkdown(sk.cmp, sk.info, sk.names);
  ok(/Settings that differ: balance/.test(skMd) && /different skill params/.test(skMd), 'balance:compare report does not say the skill params differ');
  ok(skd.info.a.skillsHash === skd.info.b.skillsHash && !/different skill params/.test(C.renderMarkdown(skd.cmp, skd.info, skd.names)), 'balance:compare: the same effective skill params counted as different');
  // a table that differs (other base seed) is refused before anything is played
  await simulate(Object.assign({}, base, { seed: 4, games: 4, runId: 'seed4' }));
  await rejects(() => C.compareRuns({ a: path.join(tmp, 'e2e', 'a'), b: path.join(tmp, 'seed4'), out: tmp, 'compare-id': 'bad' }), /not the same table.*seed 3 vs 4/, 'mismatched seeds between run dirs accepted');
  ok(!fs.existsSync(path.join(tmp, 'bad')), 'a refused comparison left files');
  await rejects(() => C.compareRuns({ a: path.join(tmp, 'e2e', 'a'), 'a-balance': 'x.json', out: tmp }), /run dir.*--a-balance/, 'run dir combined with settings of the same side accepted');
  await rejects(() => C.compareRuns({ a: path.join(tmp, 'nope'), out: tmp }), /not a run dir/, 'missing run dir accepted');
  await rejects(() => C.compareRuns({ 'b-balance': path.join(tmp, 'cand.json'), bogus: 1, out: tmp }), /unknown option/, 'unknown option accepted');

  // 7. CLI: files, summary, the compare dir is resumable, exit codes
  const args = ['--b-balance', path.join(tmp, 'cand.json'), '--games', '40', '--seed', '3', '--players', '2-3', '--chars', 'mc', '--workers', '0', '--out', tmp, '--compare-id', 'cli'];
  const out = cli(args), dir = path.join(tmp, 'cli');
  for (const f of ['compare.md', 'compare.json', 'compare-summary.csv', 'compare-win_by_char.csv', 'compare-win_by_seat.csv', 'compare-winner_changes.csv', 'compare-flags.csv']) ok(fs.existsSync(path.join(dir, f)), 'compare file missing: ' + f);
  ok(/cli: 40 paired games/.test(out) && /winner changed in \d+\/40/.test(out) && /flagged: \d+/.test(out) && /mc: win rate/.test(out) && /wrote .*compare\.md/.test(out), 'stdout summary: ' + out);
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'compare.json'), 'utf8'));
  ok(json.compare.games === 40 && json.compare.byChar.length === 32 && json.info.b.cfg.balance.MC_MULT === 6 && json.compare.flags.length === e.cmp.flags.length && near(json.compare.byChar[0].diff, e.cmp.byChar[0].diff, 1e-5), 'compare.json');
  const md = fs.readFileSync(path.join(dir, 'compare.md'), 'utf8');
  ok(/^# Balance comparison: cli/.test(md) && /## Win rate by character/.test(md) && /## Winner changes/.test(md) && /MC_MULT/.test(md) && /Siêu MC/.test(md), 'compare.md sections');
  const csv = fs.readFileSync(path.join(dir, 'compare-win_by_char.csv'), 'utf8').trim().split('\n');
  ok(csv[0].startsWith('char,name,games,wins_a,wins_b,rate_a,rate_b,diff,ci_low,ci_high') && csv.length === 33 && csv.every(l => l.split(',').length === csv[0].split(',').length), 'win_by_char.csv shape');
  const before = fs.readFileSync(path.join(dir, 'compare.json'), 'utf8'), aBefore = fs.readFileSync(path.join(dir, 'a', 'games.jsonl'), 'utf8');
  cli(args.concat(['--format', 'json']));
  ok(fs.readFileSync(path.join(dir, 'compare.json'), 'utf8') === before && fs.readFileSync(path.join(dir, 'a', 'games.jsonl'), 'utf8') === aBefore, 'second run of the same compare dir is not repeatable');
  const code = a => { try { cli(a); return 0; } catch (x) { return x.status; } };
  ok(code(['--a', path.join(tmp, 'e2e', 'a'), '--b', path.join(tmp, 'seed4'), '--out', tmp, '--compare-id', 'bad2']) === 2, 'mismatched run dirs should exit with 2');
  ok(code(['--bogus', '1']) === 2 && code(['--format', 'pdf']) === 2 && code(['--b-balance', path.join(tmp, 'nope.json'), '--out', tmp]) === 2 && code(['--games', '0']) === 2, 'bad CLI arguments should exit with 2');
  ok(/--a-balance/.test(execFileSync('node', ['balance/compare.js', '--help'], { cwd: ROOT, encoding: 'utf8' })), '--help');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
