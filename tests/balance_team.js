// Balance Lab Team Player and team reports (T4): `team` is registered in balance/policies.js, deterministic, never refused by the rules in Team
// Mode games of 4 / 6 / 8 players (4 on the square board), the games finish with a winning team, it plays differently from the built-in computer;
// simulate() with opts.mode 'team' records teams / winTeam / teamWorth; the metrics and the report have the team tables and flag a biased team.
// usage: node tests/balance_team.js
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../balance/policies.js');
const { simulate } = require('../balance/simulate.js');
const { runGame, botSeats } = require('../balance/runner.js');
const { computeMetrics } = require('../balance/metrics.js');
const R = require('../balance/report.js');
let bad = 0;
const fail = m => { bad++; if (bad < 25) console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const throws = (f, re, m) => { try { f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const BOARDS = [['tycoon-hex', () => require('../tycoon-hex/engine.js'), [4, 6, 8]], ['tycoon2:square', () => require('../tycoon2/engine.js').forMap('square'), [4]], ['tycoon2:hex', () => require('../tycoon2/engine.js').forMap('hex'), [4, 6, 8]]];
const OPTS = { mortOn: true, aucOn: true, loanOn: true, mode: 'team' };

(async () => {
  // 1. registry and specs
  ok(P.names().includes('team'), 'team is not registered');
  ok(P.parseSpec('team:{"reserve":100,"aid":false}').spec === 'team:{"aid":false,"reserve":100}', 'canonical spec of team');
  throws(() => P.parseSpec('team:{"reserv":1}'), /unknown weight "reserv"/, 'unknown team weight');
  throws(() => P.parseSpec('team:{"aid":"yes"}'), /must be a boolean/, 'weight of the wrong type');
  ok(P.filesOf({ base: 'team' }).includes('balance/team.js'), 'team source missing from the engine hash files');
  ok(P.names().slice(0, 2).join() === 'builtin,strategic', 'builtin and strategic stay first');

  // 2. Team Mode games of 4 / 6 / 8 players on each board, without and with skills
  for (const [board, load, sizes] of BOARDS) {
    const T = load();
    ok(sizes.every(n => T.TEAM_SIZES.includes(n)), `${board}: team sizes`);
    for (const n of sizes) for (const skills of [false, true]) {
      const opts = skills ? Object.assign({ skills: true }, OPTS) : OPTS, seats = botSeats(T, n);
      const specs = Array.from({ length: n }, (_, s) => (s % 2 ? 'team' : 'builtin')); // team vs builtin at the same table
      for (const [label, table] of [['all team', Array(n).fill('team')], ['mixed', specs]]) {
        let refused = 0, skillActs = 0, finished = 0, differs = 0, mateTargets = 0, teamsOk = 0;
        for (const seed of [1, 2, 3, 4, 5]) {
          const make = () => { const d = P.makeDecide(T, table); return (G, s, l) => { const a = d(G, s, l); if (a && a.t === 'skill') { skillActs++; if (a.target !== undefined && !T.isFoe(G, s, a.target)) mateTargets++; } return a; }; };
          const r = runGame(T, { seed, seats, opts, decide: make(), onReject: () => refused++ });
          const again = runGame(T, { seed, seats, opts, decide: P.makeDecide(T, table) });
          if (r.phase === 'over') finished++;
          ok(r.hash === again.hash, `${board} ${n}p skills=${skills} ${label} seed ${seed}: same seed gave another game`);
          if (r.hash !== runGame(T, { seed, seats, opts }).hash) differs++;
          const G = r.G, teams = G.seats.filter(Boolean).map(x => x.team);
          if (r.phase === 'over' && G.mode === 'team' && Number.isInteger(G.winTeam) && G.seats[G.winner].team === G.winTeam && new Set(teams).size === n / 2) teamsOk++;
        }
        const at = `${board} ${n}p skills=${skills} ${label}`;
        ok(refused === 0, `${at}: ${refused} refused actions`);
        ok(finished === 5, `${at}: only ${finished}/5 games finished`);
        ok(teamsOk === 5, `${at}: ${teamsOk}/5 games with n / 2 teams and a winning team`);
        ok(differs > 0, `${at} plays exactly like the built-in computer`);
        if (skills) ok(skillActs > 0 || !T.SKILLS_WIRED.length, `${at}: never chose a skill action`);
        else ok(skillActs === 0, `${at}: chose a skill with skills off`);
      }
    }
  }
  // a Solo game works too (no teammate: the personality plays on its own)
  { const T = BOARDS[0][1](), r = runGame(T, { seed: 3, seats: botSeats(T, 4), opts: { mortOn: true }, decide: P.makeDecide(T, Array(4).fill('team')) }); ok(r.phase === 'over' && r.G.mode === 'solo', 'team personality in a Solo game'); }

  // 3. simulate(): records, validation, same games for any worker count
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-team-'));
  const recs = d => fs.readFileSync(path.join(d, 'games.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const run = (id, o) => simulate(Object.assign({ out: tmp, runId: id, games: 6, seed: 9, board: 'tycoon2:hex', players: 6, workers: 0, opts: OPTS, policy: { base: 'team' } }, o));
  const a = await run('a'), b = await run('b', { workers: 2 });
  const ra = recs(path.join(tmp, 'a'));
  ok(ra.every(r => r.refused === 0 && r.teams.slice(0, 6).join('') === '012012' && r.winTeam === r.teams[r.winner] && r.teamWorth.length === 3 && r.teamWorth.every(Number.isFinite)), 'team records: teams / winTeam / teamWorth');
  ok(JSON.stringify(ra.map(r => r.hash)) === JSON.stringify(recs(path.join(tmp, 'b')).map(r => r.hash)), 'same seeds gave other games with 2 workers');
  ok(a.manifest.configHash === b.manifest.configHash, 'config hash differs between worker counts');
  const solo = await run('solo', { opts: { mortOn: true } });
  ok(recs(path.join(tmp, 'solo')).every(r => r.teams === undefined && r.winTeam === undefined), 'solo records have no team fields');
  ok(solo.manifest.cfg.opts.mode === undefined && a.manifest.cfg.opts.mode === 'team', 'the mode is part of the run settings');
  let msg = ''; try { await run('bad', { players: 5 }); } catch (e) { msg = e.message; }
  ok(/Team Mode on tycoon2:hex needs 4 \/ 6 \/ 8 players/.test(msg), 'team games need 4 / 6 / 8 players: ' + msg);
  msg = ''; try { await run('bad2', { board: 'tycoon2:square', players: 2 }); } catch (e) { msg = e.message; }
  ok(/Team Mode on tycoon2:square needs 4 players/.test(msg), 'square team games are 4 players: ' + msg);

  // 4. metrics and report on known records: 2 teams of 2, team 0 wins 70 of 100 (flagged), seats win with their team, fair share 1 / teams
  const rec = (i, winTeam, how = 'monopoly', out = [0, 0, 0, 0]) => ({ index: i, phase: 'over', players: 4, winner: winTeam === 0 ? 0 : 1, winTeam, how, round: 20, turns: 80, chars: ['a', 'b', 'c', 'd'], out, steps: {}, teams: [0, 1, 0, 1], teamWorth: [winTeam === 0 ? 9000 : 5000, winTeam === 1 ? 8000 : 4000] });
  const known = Array.from({ length: 100 }, (_, i) => rec(i, i < 70 ? 0 : 1, i % 10 === 0 ? 'rich' : 'monopoly', i < 5 ? [0, 1, 0, 1] : [0, 0, 0, 0]));
  const m = computeMetrics(known, { roster: ['a', 'b', 'c', 'd'] }), t0 = m.team.byTeam.find(x => x.team === 0), t1 = m.team.byTeam.find(x => x.team === 1);
  ok(t0.games === 100 && t0.wins === 70 && Math.abs(t0.fair - 0.5) < 1e-9 && Math.abs(t0.rate - 0.7) < 1e-9, 'team win rate on known data');
  ok(t1.wins === 30 && t0.teamOut === 0 && t1.teamOut === 5, `both members out: ${t0.teamOut} / ${t1.teamOut}`);
  ok(m.team.byPlayers[0].players === 4 && m.team.byPlayers[0].teams === 2 && Math.abs(m.team.byPlayers[0].roundLimitShare - 0.1) < 1e-9, 'round limit share of team games');
  ok(m.team.byPlayers[0].marginMean === 4400, 'margin at the round limit: ' + m.team.byPlayers[0].marginMean);
  const sa = m.bySeat.find(x => x.seat === 0), sb = m.bySeat.find(x => x.seat === 1), sc = m.bySeat.find(x => x.seat === 2);
  ok(sa.wins === 70 && sc.wins === 70 && sb.wins === 30 && Math.abs(sa.fair - 0.5) < 1e-9, 'seat rates in team games count the team win and the fair share 1 / teams');
  ok(m.anomalies.some(x => x.kind === 'team-win-high' && /team 0/.test(x.subject)) && m.anomalies.some(x => x.kind === 'team-win-low' && /team 1/.test(x.subject)), 'biased team not flagged');
  ok(m.anomalies.some(x => x.kind === 'seat-win-high'), 'biased seat of a team game not flagged');
  const even = computeMetrics(Array.from({ length: 100 }, (_, i) => rec(i, i % 2)), { roster: [] });
  ok(!even.anomalies.some(x => /team-win/.test(x.kind)), 'balanced teams flagged');
  ok(computeMetrics(known.map(r => { const c = Object.assign({}, r); delete c.teams; return c; }), { roster: [] }).team === null, 'solo records: m.team must be null');
  const rep = R.buildReport(path.join(tmp, 'a')), files = R.writeReport(rep, ['md', 'csv', 'json'], path.join(tmp, 'a'));
  ok(rep.metrics.team && rep.metrics.team.byTeam.length === 3 && rep.metrics.team.games === 6, 'report has the team metrics');
  ok(files.some(f => f.endsWith('report-win_by_team.csv')) && files.some(f => f.endsWith('report-team_by_players.csv')), 'team csv tables');
  ok(/## Team Mode/.test(fs.readFileSync(path.join(tmp, 'a', 'report.md'), 'utf8')), 'report.md has a Team Mode section');
  const rs = R.buildReport(path.join(tmp, 'solo')), fs2 = R.writeReport(rs, ['md', 'csv'], path.join(tmp, 'solo'));
  ok(!rs.metrics.team && !fs2.some(f => /win_by_team/.test(f)) && !/Team Mode/.test(fs.readFileSync(path.join(tmp, 'solo', 'report.md'), 'utf8')), 'solo report has no team section');
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
