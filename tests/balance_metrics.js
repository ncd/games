// Balance Lab metrics and report (balance/metrics.js, balance/report.js): Wilson interval against known values, metrics of a
// small hand-made games.jsonl, anomaly flags on synthetic data, and one real run through the report CLI.
// usage: node tests/balance_metrics.js
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const M = require('../balance/metrics.js');
const { simulate } = require('../balance/simulate.js');
const { buildReport } = require('../balance/report.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const near = (a, b, eps = 1e-4) => typeof a === 'number' && Math.abs(a - b) <= eps;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-metrics-'));
const ROOT = path.join(__dirname, '..');
const cli = args => execFileSync('node', ['balance/report.js', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const kinds = m => m.anomalies.map(a => a.kind).sort().join(',');

// one record in the shape simulate.js writes. chars: ids per seat (null = empty seat)
function rec(index, chars, winner, o = {}) {
  const players = chars.filter(Boolean).length, fin = o.phase !== 'play';
  return Object.assign({ index, seed: index, players, phase: 'over', winner: fin ? winner : null, winnerChar: fin ? chars[winner] : null, how: 'groups', round: 15, turns: 15 * players,
    hash: 'x', chars, out: chars.map(c => (c ? 0 : null)), steps: { dice: 15 * players } }, o);
}

(async () => {
  // 1. Wilson score interval: known values (n = 10), edge cases, shape
  const w = (k, n, z) => M.wilson(k, n, z);
  ok(near(w(5, 10)[0], 0.2366) && near(w(5, 10)[1], 0.7634), 'wilson(5, 10) is not [0.2366, 0.7634]: ' + w(5, 10));
  ok(near(w(0, 10)[0], 0) && near(w(0, 10)[1], 0.2775), 'wilson(0, 10) is not [0, 0.2775]: ' + w(0, 10));
  ok(near(w(10, 10)[0], 0.7225) && near(w(10, 10)[1], 1), 'wilson(10, 10) is not [0.7225, 1]: ' + w(10, 10));
  ok(w(0, 0).join() === '0,1', 'wilson with no trials is not [0, 1]');
  ok(near(w(5, 10, 2.576)[0], 0.1842) && near(w(5, 10, 2.576)[1], 0.8158), 'wilson(5, 10, z 2.576) is not [0.1842, 0.8158]: ' + w(5, 10, 2.576));
  const [l1, h1] = w(30, 100), [l2, h2] = w(300, 1000);
  ok(l1 < 0.3 && h1 > 0.3 && h2 - l2 < h1 - l1 && l2 < 0.3 && h2 > 0.3, 'wilson interval should contain the rate and narrow with n');

  // 2. summary statistics
  const s = M.summarize([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  ok(s.n === 10 && s.mean === 5.5 && s.median === 5.5 && near(s.p10, 1.9) && near(s.p90, 9.1) && s.min === 1 && s.max === 10 && near(s.sd, 3.0277, 1e-3), 'summarize: ' + JSON.stringify(s));
  ok(M.summarize([]).mean === null && M.summarize([7]).sd === 0, 'summarize of 0 / 1 values');

  // 3. metrics of a small hand-made run (a record of an older run has no `out`, `players` is derived from `chars`)
  const hand = [
    rec(0, ['a', 'b', null, null], 0, { round: 10, turns: 20, how: 'groups', out: [0, 1, null, null], steps: { dice: 20, bankrupt: 1, build: 4 } }),
    rec(1, ['a', 'b', null, null], 1, { round: 20, turns: 40, how: 'landmark', steps: { dice: 40, build: 8 } }),
    rec(2, ['b', 'c', 'a', null], 0, { round: 26, turns: 78, how: 'rich', steps: { dice: 78, bankrupt: 1, build: 6 }, out: [0, 0, 1, null] }),
    rec(3, ['c', 'a', 'b', null], 2, { round: 12, turns: 36, how: 'last', out: [1, 1, 0, null], steps: { dice: 36, bankrupt: 2 } }),
    rec(4, ['a', 'b', null, null], 0, { phase: 'play', round: 30, turns: 60, how: null, steps: { dice: 60 } }),
  ];
  delete hand[1].out; delete hand[1].players; // old-format line
  const hm = M.computeMetrics(hand);
  ok(hm.games === 5 && hm.finished === 4 && hm.unfinished === 1 && hm.unfinishedGames.join() === '4' && hm.roundLimit === 1 && hm.decided === 3, 'counts: ' + JSON.stringify([hm.games, hm.finished, hm.unfinished, hm.roundLimit, hm.decided]));
  ok(hm.winHow.map(x => x.how + x.games).sort().join() === 'groups1,landmark1,last1,rich1,unfinished1', 'win-how: ' + JSON.stringify(hm.winHow));
  const seat = n => hm.bySeat.find(x => x.seat === n), chr = c => hm.byChar.find(x => x.char === c);
  ok(seat(0).games === 4 && seat(0).wins === 2 && seat(1).wins === 1 && seat(2).wins === 1 && seat(2).games === 2, 'seat wins: ' + JSON.stringify(hm.bySeat.map(x => [x.seat, x.games, x.wins])));
  ok(near(seat(0).fair, (0.5 + 0.5 + 1 / 3 + 1 / 3) / 4) && near(seat(0).rate, 0.5) && seat(0).ci[0] < 0.5 && seat(0).ci[1] > 0.5, 'seat 0 rate / fair share / interval');
  ok(chr('a').games === 4 && chr('a').wins === 1 && chr('b').games === 4 && chr('b').wins === 3 && chr('c').games === 2 && chr('c').wins === 0, 'char wins: ' + JSON.stringify(hm.byChar.map(x => [x.char, x.games, x.wins])));
  ok(hm.byChar[0].rate >= hm.byChar[1].rate && hm.byChar.map(x => x.char).join() === 'b,a,c', 'characters are not sorted by win rate: ' + hm.byChar.map(x => x.char));
  ok(near(chr('a').fair, (0.5 + 0.5 + 1 / 3 + 1 / 3) / 4), 'fair share of a character does not follow the table sizes');
  ok(hm.byChar.reduce((t, x) => t + x.wins, 0) === 4 && hm.bySeat.reduce((t, x) => t + x.wins, 0) === 4, 'wins do not add up to the finished games');
  ok(chr('b').bankrupt === 1 && chr('b').bankruptRate === 1 / 3 && chr('c').bankrupt === 1 && chr('a').bankrupt === 2, 'bankruptcies per character: ' + JSON.stringify(hm.byChar.map(x => [x.char, x.bankrupt, x.bankruptRate]))); // game 1 has no `out`
  ok(hm.bankruptcy.perGame === 4 / 5 && hm.bankruptcy.distribution.map(x => x.bankruptcies + ':' + x.games).join() === '0:2,1:2,2:1', 'bankruptcy: ' + JSON.stringify(hm.bankruptcy));
  ok(hm.length.rounds.n === 4 && near(hm.length.rounds.mean, 17) && near(hm.length.rounds.median, 16) && hm.length.turns.max === 78 && hm.length.rounds.ci[0] < 17, 'length: ' + JSON.stringify(hm.length.rounds));
  const st = Object.fromEntries(hm.steps.map(x => [x.kind, x]));
  ok(st.dice.total === 234 && near(st.dice.perGame, 46.8) && st.build.total === 18 && near(st.build.perGame, 3.6) && st.bankrupt.total === 4 && near(st.dice.perTurn, 1), 'step frequencies: ' + JSON.stringify(st));
  ok(hm.byPlayers.map(x => x.players + ':' + x.games).join() === '2:2,3:2' && hm.seatByPlayers.length === 5, 'by players');
  ok(M.computeMetrics(hand, { roster: ['a', 'b', 'c', 'z'] }).byChar.find(x => x.char === 'z').games === 0, 'roster character that never played is not listed');
  ok(hm.anomalies.some(a => a.kind === 'unfinished' && a.games[0] === 4), 'unfinished game not flagged');
  ok(M.computeMetrics([]).games === 0, 'no records');

  // 4. anomalies on synthetic data
  // fair: alternating winners, 2 players, sizes of the thresholds respected
  const fair = Array.from({ length: 200 }, (_, i) => rec(i, ['a', 'b'], i % 2, { round: 15 + (i % 7) }));
  ok(kinds(M.computeMetrics(fair)) === '', 'fair data flagged: ' + kinds(M.computeMetrics(fair)));
  // a always wins: character and seat flags both ways (b never wins at all, so it is the never-wins flag)
  const rig = Array.from({ length: 200 }, (_, i) => rec(i, ['a', 'b'], 0, { round: 15 + (i % 7) }));
  const rm = M.computeMetrics(rig);
  ok(kinds(rm) === 'char-never-wins,char-win-high,seat-win-high,seat-win-low', 'rigged data: ' + kinds(rm));
  const hiA = rm.anomalies.find(a => a.kind === 'char-win-high');
  ok(hiA.subject === 'a' && hiA.ci[0] > hiA.fair && /excludes the fair share/.test(hiA.message), 'flag details: ' + JSON.stringify(hiA));
  // too few games: never flagged
  ok(kinds(M.computeMetrics(rig.slice(0, M.THRESHOLDS.minGames - 1))) === '', 'rows under minGames flagged');
  // a character that never wins although it was expected to
  const never = Array.from({ length: 120 }, (_, i) => rec(i, ['a', 'b', 'c'], i % 2, { round: 15 + (i % 7) }));
  const nm = M.computeMetrics(never);
  ok(nm.anomalies.some(a => a.kind === 'char-never-wins' && a.subject === 'c') && !nm.anomalies.some(a => a.subject === 'c' && a.kind === 'char-win-low'), 'char that never wins: ' + kinds(nm));
  // games that run to the round limit, short games, long games, unfinished games, no winner seat
  const limit = Array.from({ length: 60 }, (_, i) => rec(i, ['a', 'b'], i % 2, { how: 'rich', round: 26 }));
  ok(kinds(M.computeMetrics(limit)) === 'round-limit', 'round limit share: ' + kinds(M.computeMetrics(limit)));
  const odd = fair.map(r => r.index < 5 ? Object.assign({}, r, { round: 3 }) : r.index < 8 ? Object.assign({}, r, { round: 90 }) : r);
  const om = M.computeMetrics(odd);
  ok(om.anomalies.find(a => a.kind === 'short-games').count === 5 && om.anomalies.find(a => a.kind === 'long-games').count === 3 && om.oddGames.short.join() === '0,1,2,3,4', 'short / long games: ' + JSON.stringify(om.anomalies));
  ok(om.anomalies.find(a => a.kind === 'short-games').severity === 'warn' && om.anomalies.find(a => a.kind === 'long-games').severity === 'info', 'short / long severity follows oddGameShare');
  const hung = fair.map(r => (r.index < 3 ? Object.assign({}, r, { phase: 'play', winner: null, winnerChar: null, how: null }) : r));
  ok(M.computeMetrics(hung).anomalies.some(a => a.kind === 'unfinished' && a.count === 3), 'games that never finish not flagged');
  ok(M.computeMetrics(fair.map(r => (r.index === 0 ? Object.assign({}, r, { winner: null }) : r))).anomalies.some(a => a.kind === 'no-winner'), 'finished game without a winner not flagged');
  ok(M.findAnomalies(rm, Object.assign({}, M.THRESHOLDS, { z: 100 })).every(a => a.kind !== 'char-win-high'), 'thresholds argument is ignored');

  // 5. report from a hand-made run dir without a manifest, then a real run through the CLI
  const hd = path.join(tmp, 'hand'); fs.mkdirSync(hd);
  fs.writeFileSync(path.join(hd, 'games.jsonl'), hand.map(r => JSON.stringify(r)).join('\n') + '\n');
  ok(buildReport(hd).metrics.finished === 4, 'report of a run without manifest');
  const out = cli([hd, '--format', 'md', '--out', path.join(tmp, 'o')]);
  ok(/anomalies/.test(out) && fs.existsSync(path.join(tmp, 'o', 'report.md')) && !fs.existsSync(path.join(tmp, 'o', 'report.json')), '--format md --out did not write only report.md');

  const r = await simulate({ out: tmp, runId: 'real', games: 40, seed: 3, players: '2-4', workers: 0 });
  const o = cli([path.join(tmp, 'real')]);
  const dir = path.join(tmp, 'real'), json = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')), m = json.metrics;
  for (const f of ['report.md', 'report.json', 'report-win_by_seat.csv', 'report-win_by_char.csv', 'report-win_how.csv', 'report-length.csv', 'report-steps.csv', 'report-anomalies.csv', 'report-bankruptcies.csv']) ok(fs.existsSync(path.join(dir, f)), 'report file missing: ' + f);
  ok(/40 games/.test(o) && /anomalies:/.test(o), 'stdout summary: ' + o);
  ok(m.games === 40 && m.finished === r.records.filter(x => x.phase === 'over').length && m.byChar.length === 32 && json.run.board === 'tycoon2:square', 'report.json header / roster');
  ok(m.bySeat.reduce((t, x) => t + x.wins, 0) === m.finished - m.noWinner && m.byChar.reduce((t, x) => t + x.wins, 0) === m.finished - m.noWinner, 'real run: wins do not add up');
  const total = k => r.records.reduce((t, x) => t + (x.steps[k] || 0), 0);
  ok(m.steps.find(x => x.kind === 'dice').total === total('dice') && near(m.bankruptcy.perGame, total('bankrupt') / 40, 1e-5), 'real run: step totals differ from games.jsonl');
  ok(m.bySeat.reduce((t, x) => t + x.bankrupt, 0) === total('bankrupt') && m.byChar.reduce((t, x) => t + x.bankrupt, 0) === total('bankrupt'), 'real run: bankrupt seats (out) differ from bankrupt steps');
  ok(m.length.rounds.n === m.finished && m.length.turns.mean > m.length.rounds.mean, 'real run: game length');
  const md = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
  ok(/^# Balance report: real/.test(md) && /## Win rate by character/.test(md) && /## Anomalies/.test(md) && /Phượng Hoàng/.test(md), 'report.md sections');
  const csv = fs.readFileSync(path.join(dir, 'report-win_by_char.csv'), 'utf8').trim().split('\n');
  ok(csv[0].startsWith('char,name,games,wins,rate,ci_low,ci_high') && csv.length === 33 && csv.every(l => l.split(',').length === csv[0].split(',').length), 'win_by_char.csv shape');
  const again = cli([dir]);
  ok(fs.readFileSync(path.join(dir, 'report.md'), 'utf8') === md && JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).metrics.games === 40 && again, 'report is not repeatable');

  // 6. CLI errors exit with 2
  const code = args => { try { cli(args); return 0; } catch (e) { return e.status; } };
  ok(code([]) === 2 && code([path.join(tmp, 'nope')]) === 2 && code([dir, '--format', 'pdf']) === 2 && code([dir, '--bogus', '1']) === 2, 'bad CLI arguments should exit with 2');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
