// Balance Lab bots (balance/policies.js, balance/bots.js): policy specs, per-seat policies in simulate.js, paired analysis of a mixed
// table against its baseline on hand-made records, and small real runs (same seeds => same results for any worker count, the new
// policy only on the assigned seats and rotating, no refused action, files, CLI, resume).
// usage: node tests/balance_bots.js
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const P = require('../balance/policies.js');
const B = require('../balance/bots.js');
const { simulate } = require('../balance/simulate.js');
const { runGame, botSeats } = require('../balance/runner.js');
const { wilson } = require('../balance/metrics.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const near = (a, b, eps = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= eps;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-bots-'));
const ROOT = path.join(__dirname, '..');
const cli = args => execFileSync('node', ['balance/bots.js', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const code = a => { try { cli(a); return 0; } catch (x) { return x.status; } };
const throws = (f, re, m) => { try { f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const rejects = async (f, re, m) => { try { await f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const read = f => fs.readFileSync(f, 'utf8');
const recs = d => read(path.join(d, 'games.jsonl')).trim().split('\n').map(l => JSON.parse(l));
const H = require('../tycoon-hex/engine.js');

(async () => {
  // 1. policy specs: canonical form, defaults, weights from JSON or a file, everything unknown is rejected
  ok(P.parseSpec('builtin').spec === 'builtin' && P.parseSpec('strategic').spec === 'strategic' && Object.keys(P.parseSpec('strategic').weights).length === 0, 'plain specs');
  ok(P.parseSpec('strategic:{"picks":false,"horizon":6}').spec === 'strategic:{"horizon":6,"picks":false}', 'spec is not canonical (sorted keys)');
  fs.writeFileSync(path.join(tmp, 'w.json'), JSON.stringify({ takeoverMin: 0.1, horizon: 5 }));
  ok(P.parseSpec('strategic:' + path.join(tmp, 'w.json')).spec === 'strategic:{"horizon":5,"takeoverMin":0.1}', 'weights file not resolved into the spec');
  ok(P.withWeights('strategic:{"horizon":5}', { horizon: 7, reserveMin: 50 }) === 'strategic:{"horizon":7,"reserveMin":50}', 'withWeights');
  ok(B.specOf('strategic', path.join(tmp, 'w.json')) === 'strategic:{"horizon":5,"takeoverMin":0.1}', 'specOf with a weights file');
  ok(P.names().includes('builtin') && P.names().includes('strategic'), 'registry names');
  throws(() => P.parseSpec('nobody'), /unknown policy "nobody".*builtin, strategic/, 'unknown policy accepted');
  throws(() => P.parseSpec('strategic:{"horizn":6}'), /unknown weight "horizn"/, 'unknown weight accepted');
  throws(() => P.parseSpec('strategic:{"horizon":"six"}'), /weight "horizon" must be a number/, 'weight of the wrong type accepted');
  throws(() => P.parseSpec('strategic:{"picks":1}'), /"picks" must be a boolean/, 'number for a boolean weight accepted');
  throws(() => P.parseSpec('strategic:{"horizon":'), /not valid JSON/, 'broken JSON accepted');
  throws(() => P.parseSpec('strategic:' + path.join(tmp, 'nope.json')), /cannot read weights file/, 'missing weights file accepted');
  throws(() => P.parseSpec('strategic:[1]'), /weights must be a JSON object/, 'JSON array accepted');
  throws(() => P.parseSpec('builtin:{"a":1}'), /has no weights/, 'weights for the built-in computer accepted');
  throws(() => P.parseSpec(''), /non-empty string/, 'empty spec accepted');
  throws(() => P.register('strategic', { make: () => null }), /already registered/, 'duplicate policy name accepted');
  throws(() => P.normalizePolicy({ base: 'builtin', alt: 'strategic', alts: 4 }, 4), /1 to 3/, 'all seats on the new policy accepted');
  throws(() => P.normalizePolicy({ base: 'builtin', alt: 'strategic', alts: 0 }, 4), /1 to 3/, 'zero new seats accepted');
  throws(() => P.normalizePolicy({ base: 'builtin', alt: 'nope' }, 4), /unknown policy/, 'unknown alternative policy accepted');
  ok(JSON.stringify(P.normalizePolicy({ base: 'builtin' }, 2)) === '{"base":"builtin"}' && P.normalizePolicy({ base: 'builtin', alt: 'strategic' }, 2).alts === 1, 'normalizePolicy defaults');

  // 2. seat rotation: every seat holds the new policy equally often, for any table size of a range; seats are consecutive
  const pol = { base: 'builtin', alt: 'strategic', alts: 1 };
  ok([0, 1, 2, 3, 4, 5].map(i => P.altSeats(pol, 4, i)[0]).join() === '0,1,2,3,0,1', 'seat rotation with a fixed table size');
  for (const n of [3, 4]) { // players 3-4 cycle with the game index: games of one size are every 2nd game
    const seats = new Set(); for (let i = 0; i < 24; i++) if (3 + (i % 2) === n) seats.add(P.altSeats(pol, n, i, 2)[0]);
    ok(seats.size === n, `table of ${n}: new seat covers ${[...seats]} of ${n} seats`);
  }
  ok(P.altSeats({ base: 'builtin', alt: 'strategic', alts: 2 }, 4, 3).join() === '3,0' && P.assign({ base: 'builtin', alt: 'strategic', alts: 2 }, 4, 3).join() === 'strategic,builtin,builtin,strategic', 'two new seats wrap around');
  ok(P.altSeats({ base: 'builtin' }, 4, 3).length === 0 && P.assign({ base: 'builtin' }, 3, 0).every(s => s === 'builtin'), 'no alternative: every seat plays base');
  ok(P.makeDecide(H, ['builtin', 'builtin', null]) === null && typeof P.makeDecide(H, ['builtin', 'strategic']) === 'function', 'all built-in seats must give decide = null');

  // 3. per-seat dispatch: a spy policy (plays nothing, asks the built-in computer) is consulted only on its seats, and a table of spies
  //    plays exactly the game of the built-in computer (decide returning null = botAct); simulate() with a policy keeps the plain run's hashes
  const seen = new Set();
  P.register('spy', { files: [], make: () => (G, s) => { seen.add(s); return null; } });
  const policy = { base: 'builtin', alt: 'spy', alts: 2 };
  for (let i = 0; i < 4; i++) {
    seen.clear();
    const specs = P.assign(policy, 4, i), want = P.altSeats(policy, 4, i);
    const r = runGame(H, { seed: 100 + i, seats: botSeats(H, 4), opts: { mortOn: true, aucOn: true, loanOn: true }, decide: P.makeDecide(H, specs) });
    const plain = runGame(H, { seed: 100 + i, seats: botSeats(H, 4), opts: { mortOn: true, aucOn: true, loanOn: true } });
    ok([...seen].sort().join() === want.slice().sort().join(), `game ${i}: the spy policy was consulted for seats ${[...seen].sort()}, assigned ${want.slice().sort()}`);
    ok(r.hash === plain.hash && r.phase === 'over', `game ${i}: spy-only decide changed the game`);
  }
  const spy = await simulate({ out: tmp, runId: 'spy', games: 4, seed: 9, board: 'tycoon-hex', workers: 0, policy }), plainRun = await simulate({ out: tmp, runId: 'plain', games: 4, seed: 9, board: 'tycoon-hex', workers: 0 });
  ok(spy.records.map(r => r.hash).join() === plainRun.records.map(r => r.hash).join(), 'a table with a policy plays other games than the plain run');
  ok(spy.records.every((r, i) => r.refused === 0 && r.policies.filter(Boolean).join() === P.assign(P.normalizePolicy(policy, 4), 4, i).join()) && !('policies' in plainRun.records[0]) && !('policy' in plainRun.manifest.cfg), 'records / manifest of runs with and without policy');
  ok(require('../balance/simulate.js').replay(path.join(tmp, 'spy'), 2).match, 'replay of a run with seat policies did not match');

  // 4. analysis on hand-made records: 40 games of 4 players, the new seat of game i is seat i % 4
  const cfg = { players: [4, 4], policy: { base: 'builtin', alt: 'strategic', alts: 1 } };
  const mk = (i, mixed, o = {}) => {
    const k = i % 4, win = mixed ? (i % 5 < 2 ? k : (k + 1) % 4) : (i % 5 === 0 ? k : (k + 1) % 4); // old wins 8 games, new the same 8 and 8 more
    const out = [0, 0, 0, 0]; out[(k + 1) % 4] = 1; if (mixed ? i % 20 === 0 : i % 10 === 0) out[k] = 1; // another seat always goes bankrupt; the new seat 2 / 4 times
    return Object.assign({ index: i, seed: 1000 + i, players: 4, phase: 'over', winner: win, winnerChar: 'abcd'[win], how: 'groups', round: mixed ? 14 : 15, turns: mixed ? 56 : 60, hash: 'x',
      chars: ['a', 'b', 'c', 'd'], out, steps: { dice: 60, bankrupt: out.reduce((s, v) => s + v, 0) }, refused: 0,
      policies: ['a', 'b', 'c', 'd'].map((c, s) => (mixed && s === k ? 'strategic' : 'builtin')) }, o);
  };
  const A = Array.from({ length: 40 }, (_, i) => mk(i, false)), M = Array.from({ length: 40 }, (_, i) => mk(i, true));
  const r = B.analyzeBots(A, M, cfg), w = r.win;
  ok(r.games === 40 && r.paired === 40 && w.old.wins === 8 && w.new.wins === 16 && near(w.fair, 0.25) && near(w.new.rate, 0.4) && near(w.old.rate, 0.2), 'win counts: ' + JSON.stringify(w));
  ok(w.lift.both === 8 && w.lift.onlyA === 0 && w.lift.onlyB === 8 && near(w.lift.diff, 0.2) && near(w.lift.p, 2 / 256) && w.lift.ci[0] > 0 && w.lift.significant, 'lift: ' + JSON.stringify(w.lift));
  ok(near(w.new.ci[0], wilson(16, 40)[0]) && near(w.new.ci[1], wilson(16, 40)[1]) && w.new.significant === (wilson(16, 40)[0] > 0.25) && !w.old.significant, 'win rate vs fair share');
  ok(near(r.length.rounds.diff, -1) && near(r.length.turns.diff, -4) && r.length.rounds.significant && near(r.length.rounds.old, 15) && near(r.length.rounds.new, 14), 'length');
  ok(r.bankruptcy.old.k === 4 && r.bankruptcy.new.k === 2 && r.bankruptcy.new.seats === 40 && near(r.bankruptcy.diff, -0.05) && near(r.bankruptcy.new.rate, 0.05) && near(r.bankruptciesPerGame.old, 1.1) && near(r.bankruptciesPerGame.new, 1.05), 'bankruptcies of the new seat: ' + JSON.stringify(r.bankruptcy));
  ok(r.winnerChanges.changed === 8 && r.refused.base + r.refused.mixed === 0 && r.finished.base === 40 && r.finished.mixed === 40 && r.flags.length === 0 && /better/.test(r.verdict), 'winner changes / checks / verdict: ' + JSON.stringify([r.winnerChanges.changed, r.flags, r.verdict]));
  ok(JSON.stringify(B.analyzeBots(A, M, cfg)) === JSON.stringify(r), 'analysis is not repeatable');
  ok(!('team' in r), 'a Solo bots analysis carries a team key');
  // Team Mode records (teams [0,1,0,1]): the new seat wins when its TEAM wins, the fair share is 1 / teams, winner changes count the team
  // baseline: seat k + 1 wins (the other team); mixed: the teammate of the new seat wins (seat k + 2) in the even games
  const tm = (q, mixed) => { const k = q.index % 4, win = mixed && q.index % 2 === 0 ? (k + 2) % 4 : (k + 1) % 4; return Object.assign({}, q, { teams: [0, 1, 0, 1], winner: win, winnerChar: 'abcd'[win], winTeam: win % 2, teamWorth: [1, 1] }); };
  const tr0 = B.analyzeBots(A.map(q => tm(q, false)), M.map(q => tm(q, true)), cfg);
  ok(tr0.team === true && near(tr0.win.fair, 0.5) && tr0.win.old.wins === 0 && tr0.win.new.wins === 20 && near(tr0.win.lift.diff, 0.5) && tr0.winnerChanges.changed === 20, 'team bots analysis (win of the team, fair 1 / teams): ' + JSON.stringify([tr0.team, tr0.win.fair, tr0.win.old.wins, tr0.win.new.wins, tr0.winnerChanges.changed]));
  ok(/its team wins/.test(B.renderMarkdown(tr0, { id: 't', new: 'strategic', old: 'builtin', seatsNew: 1, board: 'b', seed: 1, players: [4, 4], games: 40, maxRound: 25, cash: 'luck', chars: [], balance: {}, engineHash: 'x' })), 'team bots.md does not say how a win is counted');
  const same = B.analyzeBots(A, A.map(q => Object.assign({}, q, { policies: M[q.index].policies })), cfg);
  ok(same.win.lift.diff === 0 && same.win.lift.onlyA === 0 && same.win.lift.onlyB === 0 && same.length.rounds.diff === 0 && same.bankruptcy.diff === 0 && !same.win.lift.significant && /no significant/.test(same.verdict), 'identical tables must show no lift');
  const fl = B.analyzeBots(A, M.map(q => (q.index === 3 ? Object.assign({}, q, { refused: 2 }) : q)), cfg);
  ok(fl.refused.mixed === 2 && fl.flags.some(f => f.kind === 'refused-actions' && f.severity === 'error'), 'refused actions not flagged');
  const un = B.analyzeBots(A, M.map(q => (q.index === 5 ? Object.assign({}, q, { phase: 'play', winner: null }) : q)), cfg);
  ok(un.finished.mixed === 39 && un.paired === 39 && un.flags.some(f => f.kind === 'unfinished'), 'unfinished game not reported');
  ok(/too few/.test(B.analyzeBots(A.slice(0, 10), M.slice(0, 10), cfg).verdict), 'a verdict on 10 games');
  throws(() => B.analyzeBots(A, M.map(q => (q.index === 6 ? Object.assign({}, q, { policies: A[6].policies }) : q)), cfg), /game 6: seat 2 plays builtin, expected strategic/, 'a mixed game without the new policy accepted');
  throws(() => B.analyzeBots(A, M.map(q => (q.index === 7 ? Object.assign({}, q, { policies: ['strategic', 'strategic', 'builtin', 'strategic'] }) : q)), cfg), /game 7/, 'wrong seats of the new policy accepted');
  throws(() => B.analyzeBots(A, M.map(q => { const o = Object.assign({}, q); delete o.policies; return o; }), cfg), /no policies/, 'records without policies accepted');
  throws(() => B.analyzeBots(A, M.slice(1), cfg), /not paired/, 'unpaired records accepted');
  throws(() => B.analyzeBots(A, M, { players: [4, 4], policy: { base: 'builtin' } }), /not a bots run/, 'cfg without alternative accepted');
  const md = B.renderMarkdown(r, { id: 'x', new: 'strategic', old: 'builtin', seatsNew: 1, board: 'tycoon2:hex', seed: 1, players: [4, 4], games: 40, maxRound: 25, cash: 'luck', chars: [], balance: {}, engineHash: 'h', git: null });
  ok(/^# Bot comparison: x/.test(md) && /## Win rate of the new seat/.test(md) && /Lift \(new - old/.test(md) && /Refused actions \(must be 0\)/.test(md), 'bots.md sections');

  // 5. real runs (hex, 4 players): same seeds => same results for any worker count; new policy only on the assigned seats, rotating; no refused action
  const o = { board: 'tycoon2:hex', games: 6, seed: 3, players: 4, out: tmp };
  const w0 = await B.runBots(Object.assign({}, o, { 'run-id': 'w0', workers: 0 })), w2 = await B.runBots(Object.assign({}, o, { 'run-id': 'w2', workers: 2 }));
  for (const side of ['base', 'mixed']) ok(read(path.join(tmp, 'w0', side, 'games.jsonl')) === read(path.join(tmp, 'w2', side, 'games.jsonl')), `${side}: 0 and 2 workers wrote different games.jsonl`);
  ok(JSON.stringify(w0.res) === JSON.stringify(w2.res), 'analysis depends on the worker count');
  const base = recs(path.join(tmp, 'w0', 'base')), mixed = recs(path.join(tmp, 'w0', 'mixed'));
  ok(base.every(q => q.policies.filter(Boolean).length === 4 && q.policies.every(p => p === null || p === 'builtin')) && base.every((q, i) => q.seed === mixed[i].seed && q.chars.join() === mixed[i].chars.join()), 'baseline table: other policy / other seeds than the mixed table');
  ok(mixed.every((q, i) => q.policies.filter(p => p === 'strategic').length === 1 && q.policies[i % 4] === 'strategic' && q.policies.filter(p => p === 'builtin').length === 3), 'the new policy is not on exactly the rotating seat: ' + mixed.map(q => q.policies.map(p => (p ? p[0] : '-')).join('')));
  ok(mixed.some((q, i) => q.hash !== base[i].hash), 'the strategic policy changed no game');
  ok(w0.res.refused.base === 0 && w0.res.refused.mixed === 0 && w0.res.finished.base === 6 && w0.res.finished.mixed === 6 && w0.res.paired === 6 && w0.res.flags.length === 0, 'refused / unfinished: ' + JSON.stringify([w0.res.refused, w0.res.finished, w0.res.flags]));
  ok(w0.info.new === 'strategic' && w0.info.old === 'builtin' && w0.res.policy.alts === 1 && require('../balance/simulate.js').replay(path.join(tmp, 'w0', 'mixed'), 5).match, 'info / replay of the mixed table');
  // a baseline of built-in seats is the plain simulate run of the same seeds
  const plain = await simulate({ out: tmp, runId: 'plain-hex', games: 6, seed: 3, board: 'tycoon2:hex', players: 4, workers: 0 });
  ok(plain.records.map(q => q.hash).join() === base.map(q => q.hash).join(), 'the baseline table differs from a plain simulate run');
  // resume: nothing is played again, same analysis; another policy in the same dir is refused
  const again = await B.runBots(Object.assign({}, o, { 'run-id': 'w0', workers: 0 }));
  ok(JSON.stringify(again.res) === JSON.stringify(w0.res), 'resumed bots dir gives another result');
  await rejects(() => B.runBots(Object.assign({}, o, { 'run-id': 'w0', new: 'strategic:{"horizon":3}' })), /other settings/, 'another new policy on an existing dir accepted');
  // several new seats and a player range: seats rotate over every table size
  const two = await B.runBots({ board: 'tycoon-hex', games: 8, seed: 4, players: '3-4', 'seats-new': 2, out: tmp, 'run-id': 'two', workers: 0 });
  const tr = recs(path.join(tmp, 'two', 'mixed'));
  ok(tr.every(q => q.policies.filter(p => p === 'strategic').length === 2) && two.res.refused.mixed === 0 && two.res.seatsNew === 2 && two.res.win.fair > 0.5 && two.res.win.fair < 0.67, 'two new seats per game: ' + JSON.stringify(two.res.win.fair));
  for (const n of [3, 4]) ok(new Set(tr.filter(q => q.players === n).map(q => q.policies.indexOf('strategic'))).size >= 2, `players ${n}: the new seats do not rotate`);
  await rejects(() => B.runBots({ out: tmp, 'run-id': 'bad', 'seats-new': 4, players: 4 }), /1 to 3/, 'all seats new accepted');
  await rejects(() => B.runBots({ out: tmp, 'run-id': 'bad', new: 'nope' }), /unknown policy/, 'unknown policy accepted');
  await rejects(() => B.runBots({ out: tmp, 'run-id': 'bad', bogus: 1 }), /unknown option/, 'unknown option accepted');
  ok(!fs.existsSync(path.join(tmp, 'bad')), 'a refused bots run left files');

  // 6. CLI: A/A (the same policy on both sides) is exactly zero, files and summary, weights file in the manifest, exit codes
  const args = ['--board', 'tycoon2:hex', '--games', '4', '--seed', '2', '--workers', '0', '--out', tmp];
  const out = cli(args.concat(['--new', 'builtin', '--old', 'builtin', '--run-id', 'aa']));
  const dir = path.join(tmp, 'aa'), aa = JSON.parse(read(path.join(dir, 'bots.json')));
  ok(/aa: 4 paired games/.test(out) && /lift \+0\.0 pp/.test(out) && /refused actions 0/.test(out) && /wrote .*bots\.md, bots\.json/.test(out), 'stdout summary: ' + out);
  ok(aa.bots.win.lift.diff === 0 && aa.bots.winnerChanges.changed === 0 && recs(path.join(dir, 'base')).every((q, i) => q.hash === recs(path.join(dir, 'mixed'))[i].hash), 'A/A: the two tables differ');
  ok(/^# Bot comparison: aa/.test(read(path.join(dir, 'bots.md'))) && aa.info.new === 'builtin' && aa.bots.paired === 4, 'bots.md / bots.json');
  fs.writeFileSync(path.join(tmp, 'cand.json'), JSON.stringify({ horizon: 6 }));
  cli(args.concat(['--new-weights', path.join(tmp, 'cand.json'), '--run-id', 'wt']));
  const wm = JSON.parse(read(path.join(tmp, 'wt', 'mixed', 'manifest.json')));
  ok(wm.cfg.policy.alt === 'strategic:{"horizon":6}' && wm.cfg.policy.base === 'builtin' && wm.cfg.policy.alts === 1 && /^[0-9a-f]{16}$/.test(wm.engineHash), 'weights not in the manifest: ' + JSON.stringify(wm.cfg.policy));
  ok(recs(path.join(tmp, 'wt', 'mixed')).every(q => q.policies.includes('strategic:{"horizon":6}')), 'records do not carry the weights of the new policy');
  fs.writeFileSync(path.join(tmp, 'badw.json'), JSON.stringify({ horizn: 6 }));
  ok(code(['--new', 'nope']) === 2 && code(['--new-weights', path.join(tmp, 'badw.json'), '--out', tmp]) === 2 && code(['--new-weights', path.join(tmp, 'none.json'), '--out', tmp]) === 2 && code(['--bogus', '1']) === 2 && code(['--seats-new', '9', '--out', tmp]) === 2 && code(['--board', 'nope']) === 2, 'bad CLI arguments should exit with 2');
  ok(/--seats-new/.test(execFileSync('node', ['balance/bots.js', '--help'], { cwd: ROOT, encoding: 'utf8' })), '--help');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
