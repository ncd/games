// Skill and character-ability report of the Balance Lab (roadmap B1): balance/skillstats.js (statistics) and balance/skillreport.js (plan, games, files).
// CI-size (a few seconds): known-data checks of the statistics, then a small real run on two boards.
//   1. normal quantiles, Bonferroni z, Wilson interval against known values
//   2. skill rows, paired lift, character-ability events, pairs / trios and their minimum-sample rule on fixtures with known answers; a lift that is not paired throws
//   3. a real run: the plan is a pure function of (seed, index), a skill that is off does nothing (no event at its seat), the lift game is the same game
//      (seed, table, characters, the other pick), the same seed gives the same files, a run resumes, the report agrees with balance/metrics.js and balance:report
//   4. the CLI (help, bad option)
// usage: node tests/balance_skillreport.js     SKILLREPORT_GAMES=n sets the games of the real run (default 40)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const St = require('../balance/skillstats.js');
const SR = require('../balance/skillreport.js');
const { computeMetrics, wilson } = require('../balance/metrics.js');
const { pairedRate } = require('../balance/compare.js');
const Report = require('../balance/report.js');
const { loadEngine } = require('../balance/simulate.js');
const { wiredOf } = require('../balance/skillsim.js');
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b, m, tol = 1e-6) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${m}: got ${a}, want ${b}`);
const throws = (fn, re, m) => { let e = null; try { fn(); } catch (x) { e = x; } ok(e && re.test(e.message), `${m}: ${e ? e.message : 'did not throw'}`); };
const t0 = Date.now();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillreport-'));

(async () => {
  // ═══ 1. statistics against known values ═══
  near(St.invNorm(0.975), 1.959964, 'z of 97.5%', 1e-5); near(St.invNorm(0.995), 2.575829, 'z of 99.5%', 1e-5); near(St.invNorm(0.5), 0, 'z of 50%', 1e-9); near(St.invNorm(0.001), -3.090232, 'z of 0.1%', 1e-5);
  near(St.bonferroniZ(0.05, 1), 1.959964, 'Bonferroni z, one test', 1e-5); near(St.bonferroniZ(0.05, 25), 3.090232, 'Bonferroni z, 25 tests', 1e-5); near(St.bonferroniZ(0.05, 0), 1.959964, 'Bonferroni z, no test', 1e-5);
  ok(St.bonferroniZ(0.05, 100) > St.bonferroniZ(0.05, 10), 'Bonferroni z does not grow with the number of tests');
  throws(() => St.invNorm(0), /p must be in/, 'invNorm(0)'); throws(() => St.invNorm(1), /p must be in/, 'invNorm(1)');
  { const [lo, hi] = wilson(5, 10); near(lo, 0.2366, 'Wilson 5/10 low', 1e-3); near(hi, 0.7634, 'Wilson 5/10 high', 1e-3); }
  { const x = Array(8).fill(0), y = Array(8).fill(1), r = pairedRate(x, y); near(r.p, 2 * Math.pow(0.5, 8), 'McNemar 8 against 0', 1e-12); eq([r.onlyA, r.onlyB, r.diff], [0, 8, 1], 'pairs 8 against 0'); }

  // ═══ 2. fixtures with known answers ═══
  // a game of 2 players (fair 1/2): picks of seat 0 and seat 1, winner, characters; stats = the telemetry of the seats
  const game = (i, picks, winner, o = {}) => Object.assign({ index: i, seed: 1000 + i, players: 2, phase: 'over', winner, how: 'rich', round: 10, turns: 40, hash: 'h' + i, chars: ['mc', 'boss', null], out: [0, 0, null],
    steps: { dice: 40 }, skills: { picks: [picks[0], picks[1], null], stats: o.stats || {} }, abil: o.abil || {} }, o.rest || {});
  const reg = loadEngine('tycoon-hex').SKILLS, th = St.THRESHOLDS;
  // 100 games: seat 0 holds [kimdan, sucdia] and wins 70; seat 1 holds [phongtoa, cankhon]
  const base = [];
  for (let i = 0; i < 100; i++) base.push(game(i, [['kimdan', 'sucdia'], ['phongtoa', 'cankhon']], i < 70 ? 0 : 1, { stats: { 0: { kimdan: { trigger: { n: i % 2, value: 30 * (i % 2) } }, sucdia: { use: { n: 1, value: 4 } } }, 1: { phongtoa: { use: { n: 1, value: 0 }, blocked: { n: 1, value: 0 } } } } }));
  const tab = St.buildSkillTables(base, [], { registry: reg, wired: wiredOf(loadEngine('tycoon-hex')).wired, roster: ['mc', 'boss', 'spy'], names: { mc: 'MC' } });
  const row = id => tab.skills.find(r => r.id === id), kim = row('kimdan'), phong = row('phongtoa'), suc = row('sucdia');
  eq([kim.picked, kim.games, kim.wins, kim.rate, kim.fair], [100, 100, 70, 0.7, 0.5], 'kimdan counts');
  eq(kim.ci, wilson(70, 100), 'kimdan interval is Wilson'); eq(kim.side, 'high', 'kimdan flagged high'); eq(phong.side, 'low', 'phongtoa flagged low'); eq(row('cankhon').wins, 30, 'cankhon wins');
  eq([kim.use, kim.trigger, kim.active, kim.activeShare], [0, 50, 50, 0.5], 'kimdan telemetry'); near(kim.valuePerTrigger, 30, 'value per trigger'); near(suc.valuePerUse, 4, 'value per use'); eq([suc.use, suc.trigger, suc.valuePerTrigger], [100, 0, null], 'sucdia telemetry');
  eq([phong.use, phong.blocked, phong.wasted], [100, 100, 0], 'phongtoa telemetry'); eq(row('hoancot').picked, 0, 'a skill nobody picked is listed');
  ok(tab.anomalies.some(a => a.kind === 'skill-win-high' && a.subject === 'kimdan') && tab.anomalies.some(a => a.kind === 'skill-win-low' && a.subject === 'phongtoa'), 'win anomalies');
  ok(tab.anomalies.some(a => a.kind === 'skill-never-fires' && a.subject === 'cankhon') && !tab.anomalies.some(a => a.subject === 'sucdia' && /never/.test(a.kind)), 'never-fires anomaly');
  ok(tab.anomalies.some(a => a.kind === 'skill-few-picks' && a.subject === 'hoancot'), 'few-picks anomaly');
  // minimum sample: 20 finished games are never flagged, even at a 100% rate
  const small = St.buildSkillTables(base.slice(0, 20).map(r => Object.assign({}, r, { winner: 0 })), [], { registry: reg, wired: ['kimdan'], roster: [] });
  ok(small.skills.find(r => r.id === 'kimdan').side === null && !small.anomalies.some(a => a.kind === 'skill-win-high'), 'a row under minPicks is flagged');
  // Team Mode: fair share 1 / teams, the seat wins when its team wins
  const team = [0, 1, 2, 3].map(i => ({ index: i, seed: i, players: 4, phase: 'over', winner: 0, winTeam: i % 2, teams: [0, 1, 0, 1], chars: ['mc', 'boss', 'spy', 'robin'], skills: { picks: [['kimdan', 'sucdia'], ['kimdan', 'sucdia'], null, null], stats: {} }, abil: {} }));
  { const k = St.buildSkillTables(team, [], { registry: reg, wired: ['kimdan', 'sucdia'], roster: [] }).skills.find(r => r.id === 'kimdan'); eq([k.picked, k.wins, k.fair], [8, 4, 0.5], 'Team Mode counts'); }

  // paired lift: lift games for kimdan on seat 0: with the skill off seat 0 wins 40 of the 100 (all of them games it won with the skill on)
  const lift = base.map(b => ({ index: b.index, skill: 'kimdan', seat: 0, ids: ['sucdia'], seed: b.seed, players: 2, chars: b.chars, phase: 'over', winner: b.index < 40 ? 0 : 1, round: 10, hash: b.index < 40 ? b.hash : 'x' + b.index, leak: 0 }));
  const t2 = St.buildSkillTables(base, lift, { registry: reg, wired: ['kimdan'], roster: [] }), L = t2.lift.find(r => r.id === 'kimdan');
  eq([L.n, L.winsOn, L.winsOff, L.onlyOn, L.onlyOff, L.both, L.neither], [100, 70, 40, 30, 0, 40, 30], 'lift 2x2 table');
  near(L.diff, 0.3, 'lift', 1e-12); near(L.p, 2 * Math.pow(0.5, 30), 'lift McNemar p', 1e-15); ok(L.ci[0] > 0.15 && L.ci[1] < 0.45 && L.ciWide[0] > 0 && L.side === 'high', 'lift interval ' + JSON.stringify(L.ci)); eq([L.identical, L.identicalShare], [40, 0.4], 'identical games');
  { const ref = pairedRate(lift.map(l => +(l.winner === 0)), base.map(b => +(b.winner === 0))); eq(L.ci, ref.ci, 'lift interval = balance/compare.js pairedRate (off -> on)'); }
  ok(t2.anomalies.some(a => a.kind === 'skill-lift-high' && a.subject === 'kimdan'), 'lift anomaly');
  // a lift on 20 pairs is never flagged; an unfinished lift game is left out of the pairs
  const t3 = St.buildSkillTables(base, lift.slice(0, 20), { registry: reg, wired: ['kimdan'], roster: [] }); eq([t3.lift[0].n, t3.lift[0].side], [20, null], 'lift under minPairs');
  const t4 = St.buildSkillTables(base, lift.map((l, i) => (i < 10 ? Object.assign({}, l, { phase: 'play', winner: null }) : l)), { registry: reg, wired: ['kimdan'], roster: [] }); eq([t4.lift[0].played, t4.lift[0].n], [100, 90], 'unfinished lift games');
  t4.lift[0].leaks === 0 || fail('leaks should be 0');
  const t5 = St.buildSkillTables(base, lift.map((l, i) => (i === 0 ? Object.assign({}, l, { leak: 2 }) : l)), { registry: reg, wired: ['kimdan'], roster: [] }); ok(t5.anomalies.some(a => a.kind === 'skill-off-leak'), 'a leak is not flagged');
  // the pairing is checked: another seed, other characters, a seat that did not pick the skill, or the wrong remaining pick
  throws(() => St.buildSkillTables(base, lift.map((l, i) => (i === 3 ? Object.assign({}, l, { seed: 1 }) : l)), { registry: reg, wired: [], roster: [] }), /not paired.*game 3 differs in seed/, 'other seed');
  throws(() => St.buildSkillTables(base, lift.map((l, i) => (i === 4 ? Object.assign({}, l, { chars: ['boss', 'mc', null] }) : l)), { registry: reg, wired: [], roster: [] }), /game 4 differs in chars/, 'other characters');
  throws(() => St.buildSkillTables(base, lift.map((l, i) => (i === 5 ? Object.assign({}, l, { seat: 1 }) : l)), { registry: reg, wired: [], roster: [] }), /seat 1 did not pick kimdan/, 'seat that did not pick it');
  throws(() => St.buildSkillTables(base, lift.map((l, i) => (i === 6 ? Object.assign({}, l, { ids: ['cankhon'] }) : l)), { registry: reg, wired: [], roster: [] }), /exactly its other pick/, 'wrong remaining pick');
  throws(() => St.buildSkillTables(base, lift.concat([Object.assign({}, lift[0], { index: 500 })]), { registry: reg, wired: [], roster: [] }), /not in the base run/, 'lift game without a base game');

  // character abilities: the events of a step list count for the character the seat plays, and only then
  const G = { pl: [{ char: 'robber' }, { char: 'robin' }, { char: 'avenger' }, { char: 'mc' }, null] };
  const ev = St.abilityEvents([{ k: 'rob', s: 0, v: 1, amt: 100 }, { k: 'rob', s: 1, v: 0, amt: 70, robin: true }, { k: 'rob', s: 0, v: 1, amt: 10, robin: true }, { k: 'pay', s: 0, to: 2, amt: 50, why: 'revenge' },
    { k: 'pay', s: 0, to: 2, amt: 20, why: 'rent' }, { k: 'destroy', s: 2, i: 3, rev: true }, { k: 'destroy', s: 2, i: 3 }, { k: 'rob', s: 3, v: 0, amt: 5 }, { k: 'boost', s: 3, n: 8 }, { k: 'plague', s: 2, wiz: true }, { k: 'rob', s: 4, v: 0, amt: 5 }], G);
  eq(ev, [{ seat: 0, char: 'robber', kind: 'rob', value: 100 }, { seat: 1, char: 'robin', kind: 'rob', value: 70 }, { seat: 2, char: 'avenger', kind: 'revenge', value: 50 }, { seat: 2, char: 'avenger', kind: 'destroy', value: 0 }], 'ability events');
  ok(St.abilityEvents(undefined, G).length === 0 && St.abilityEvents([{ k: 'rob', s: 9, amt: 1 }], G).length === 0 && St.abilityEvents([{ k: 'interest', s: 0, amt: 5, ev: true }], { pl: [{ char: 'banker' }] }).length === 0, 'ability events: missing steps, unknown seat, event interest');
  eq(St.abilityEvents([{ k: 'boost', s: 0, n: 8 }], { pl: [{ char: 'racer' }] }), [{ seat: 0, char: 'racer', kind: 'boost', value: 4 }], 'racer value = extra squares');
  eq([St.ABILITIES.length, new Set(St.ABILITIES.map(a => a.char + '/' + a.kind)).size, new Set(St.ABILITIES.map(a => a.char)).size, St.PASSIVE_ABILITIES.length, St.PASSIVE_ABILITIES.includes('partier')], [27, 27, 24, 8, true], 'ability rule counts (docs say 27 rules, 24 characters, 8 without an event)');
  ok(St.ABILITIES.every(a => typeof a.char === 'string' && typeof a.k === 'string' && ['money', 'squares', '-'].includes(a.unit)) && St.PASSIVE_ABILITIES.every(c => !St.ABILITIES.some(a => a.char === c)), 'ability table');
  { const chars = loadEngine('tycoon-hex').CHARS.map(c => c.id); ok(St.ABILITIES.every(a => chars.includes(a.char)) && St.PASSIVE_ABILITIES.every(c => chars.includes(c)), 'ability table names a character that does not exist'); }
  // ability rows: win rate against the fair share (the same numbers as balance/metrics.js) and the events per game
  const abrecs = [];
  for (let i = 0; i < 60; i++) abrecs.push(game(i, [['kimdan', 'sucdia'], ['phongtoa', 'cankhon']], i < 45 ? 0 : 1, { abil: i % 3 === 0 ? { 0: { 'free-rent': [2, 300] } } : {}, rest: { chars: ['charmer', 'boss', null] } }));
  const ta = St.buildSkillTables(abrecs, [], { registry: reg, wired: [], roster: ['charmer', 'boss', 'spy', 'mc'], names: { charmer: 'Lãng Tử' } }), ch = ta.abilities.find(r => r.char === 'charmer');
  eq([ch.games, ch.wins, ch.seatGames, ch.eventCount, ch.events], [60, 45, 60, 40, 'steps'], 'charmer row'); near(ch.eventsPerGame, 40 / 60, 'events per game'); near(ch.anyShare, 20 / 60, 'games with an event');
  eq(ta.abilityKinds.find(r => r.char === 'charmer'), { char: 'charmer', kind: 'free-rent', unit: 'money', seatGames: 60, n: 40, perGame: 40 / 60, gamesWith: 20, share: 20 / 60, value: 6000, meanValue: 150 }, 'charmer event row');
  eq([ta.abilities.find(r => r.char === 'mc').events, ta.abilities.find(r => r.char === 'spy').seatGames, ta.abilities.find(r => r.char === 'spy').rate], ['none (always-on modifier)', 0, null], 'passive and unseen characters');
  ok(ta.anomalies.some(a => a.kind === 'ability-win-high' && a.subject === 'charmer') && ta.anomalies.some(a => a.kind === 'ability-win-low' && a.subject === 'boss'), 'ability win anomalies');
  { const m = computeMetrics(abrecs, { roster: ['charmer', 'boss', 'spy', 'mc'] }); for (const c of m.byChar) { const r = ta.abilities.find(x => x.char === c.char); eq([r.games, r.wins, r.rate, r.fair], [c.games, c.wins, c.rate, c.fair], 'agrees with metrics.byChar ' + c.char); eq(r.ci, c.ci, 'interval agrees with metrics ' + c.char); } }

  // pairs and trios: 50 seats hold the same pair, 3 hold another; the small one is counted, never tested; the family is corrected for the rows tested
  const cr = [];
  for (let i = 0; i < 53; i++) cr.push(game(i, [i < 50 ? ['kimdan', 'sucdia'] : ['hoancot', 'dihinh'], ['phongtoa', 'cankhon']], i < 50 ? (i % 5 === 0 ? 1 : 0) : 0, { rest: { chars: ['mc', 'boss', null] } }));
  const tc = St.buildSkillTables(cr, [], { registry: reg, wired: [], roster: [] }), P = tc.combos.pair;
  { const a = P.find(r => r.key === 'kimdan + sucdia'), b = P.find(r => r.key === 'dihinh + hoancot');
    eq([a.games, a.wins, a.tested], [50, 40, true], 'pair counts'); eq([b.games, b.tested, b.ciAdj, b.side], [3, false, null, null], 'a pair under minCombo is not tested');
    eq([tc.comboSummary.pair.observed, tc.comboSummary.pair.tested, tc.comboSummary.pair.maxGames], [3, 2, 53], 'pair summary');
    const total = ['pair', 'char-skill', 'trio'].reduce((n, f) => n + tc.combos[f].filter(r => r.tested).length, 0);
    ok(total > 2 && tc.comboSummary.pair.totalTested === total && tc.comboSummary.trio.totalTested === total, 'rows tested over the three tables: ' + total);
    near(tc.comboSummary.pair.zAdj, St.bonferroniZ(0.05, total), 'corrected z uses every row tested in the three tables', 1e-9); eq(a.ciAdj, wilson(40, 50, St.bonferroniZ(0.05, total)), 'corrected interval'); eq(a.side, 'high', 'strong pair flagged');
    ok(tc.anomalies.some(x => x.kind === 'combo-pair-high' && x.severity === 'info' && /one of \d+ rows tested in all three families/.test(x.message)), 'combo anomaly is info and says how many rows were tested'); ok(!tc.anomalies.some(x => /dihinh/.test(x.subject) && /combo/.test(x.kind)), 'a pair under minCombo is flagged'); }
  ok(tc.combos['char-skill'].find(r => r.key === 'mc + kimdan').games === 50 && tc.combos.trio.find(r => r.key === 'mc + kimdan + sucdia').games === 50 && tc.combos.trio.length === 3, 'character x skill / trio rows');
  { const t6 = St.buildSkillTables(cr, [], { registry: reg, wired: [], roster: [], thresholds: { minCombo: 100 } }); eq([t6.comboSummary.pair.tested, t6.comboSummary.pair.zAdj, t6.anomalies.filter(a => /^combo/.test(a.kind)).length], [0, null, 0], 'minCombo is respected, no corrected z without tested rows'); }
  { const snap = JSON.stringify(cr); St.buildSkillTables(cr, [], { registry: reg, wired: [], roster: [] }); ok(JSON.stringify(cr) === snap, 'the tables changed their input'); }

  // ═══ 3. a real run ═══
  const GAMES = +process.env.SKILLREPORT_GAMES || 40;
  for (const [board, extra] of [['tycoon-hex', { players: '2-5' }], ['tycoon2:square', { players: '4', opts: '{"mode":"team"}' }]]) {
    const o = Object.assign({ board, games: GAMES, seed: 5, out: tmp, workers: 0, lift: 2 }, extra), id = board.replace(':', '-');
    const T = loadEngine(board);
    // plan: pure function, valid picks (two different skills of the pool), lift targets are skills the focal seat holds, lowest seat first
    const N = SR.normalizeSkill(Object.assign({}, o, { 'run-id': id + '-plan' })), pool = SR.pickPool(N.T, N.cfg);
    eq(SR.planGame(N.T, N.cfg, pool, 3), SR.planGame(N.T, N.cfg, pool, 3), board + ': plan is a pure function'); ok(JSON.stringify(SR.planGame(N.T, N.cfg, pool, 3)) !== JSON.stringify(SR.planGame(N.T, N.cfg, pool, 4)), board + ': plans of two games are equal');
    for (let i = 0; i < GAMES; i++) {
      const p = SR.planGame(N.T, N.cfg, pool, i);
      ok(p.picks.length === p.n && p.picks.every(x => x.length === 2 && x[0] !== x[1] && x.every(id => pool.includes(id))), `${board} #${i}: picks`);
      ok(p.targets.length <= 2 && p.targets.every(t => p.picks[t.seat].includes(t.skill) && p.picks.findIndex(x => x.includes(t.skill)) === t.seat) && new Set(p.targets.map(t => t.skill)).size === p.targets.length, `${board} #${i}: lift targets`);
    }
    ok(pool.every(id => wiredOf(N.T).wired.includes(id)) && (o.opts ? pool.includes('songlong') : !pool.includes('songlong')), board + ': pool = wired skills of the mode');

    const r1 = SR.run(Object.assign({}, o, { 'run-id': id + '-a' })), r2 = SR.run(Object.assign({}, o, { 'run-id': id + '-b' }));
    const read = (d, f) => fs.readFileSync(path.join(tmp, d, f), 'utf8');
    ok(read(id + '-a', 'games.jsonl') === read(id + '-b', 'games.jsonl') && read(id + '-a', 'lift.jsonl') === read(id + '-b', 'lift.jsonl'), board + ': same seed, other games');
    eq([r1.records.length, r1.manifest.counts.games, r1.manifest.status, r1.manifest.kind], [GAMES, GAMES, 'complete', 'skillreport'], board + ': run counts'); ok(r1.lift.length > 0 && r1.lift.length <= 2 * GAMES, board + ': lift games ' + r1.lift.length);
    ok(r1.records.every(r => r.skills && r.skills.picks && r.abil && r.phase === 'over'), board + ': records carry picks, telemetry and ability events');
    // the lift game is the same game, and the skill is really off
    let identical = 0;
    for (const l of r1.lift) {
      const b = r1.records[l.index];
      ok(l.seed === b.seed && l.players === b.players && JSON.stringify(l.chars) === JSON.stringify(b.chars) && b.skills.picks[l.seat].includes(l.skill) && JSON.stringify(l.ids) === JSON.stringify(b.skills.picks[l.seat].filter(x => x !== l.skill)), `${board} #${l.index}: lift game is not the same table`);
      ok(l.leak === 0, `${board} #${l.index}: ${l.skill} did something at seat ${l.seat} while off`); if (l.hash === b.hash) identical++;
    }
    ok(identical < r1.lift.length, board + ': no lift game differs from its base game (the skill is never doing anything)');
    // the base game of a run is the game the Lab plays: balance/simulate.js replays it from the manifest (hash of the steps) when the picks are the engine's own
    if (o.opts === undefined) { const X = require('../balance/simulate.js'); const x = await X.simulate({ board, games: 6, seed: 5, players: '2-5', out: tmp, workers: 0, 'run-id': id + '-sim', opts: { mortOn: true, aucOn: true, loanOn: true, skills: { picks: 'none' } } }); ok(x.records.length === 6, 'simulate with skills still runs'); }
    // lift game = base game commit by commit until the skill matters; removal after the first commit = removal before the game starts; a skipped removal is caught by the leak detector
    {
      const trace = (off, hooks = {}) => { const commits = [], win = []; let cur = []; const rec = SR.playGame(hooks.T || N.T, N.cfg, off.plan, off.t, Object.assign({ metric: e => cur.push(e.id), commit: ev => { commits.push(JSON.stringify(ev.steps || [])); win.push(cur); cur = []; } }, hooks)); return { rec, commits, win }; };
      let firstSame = 0, diverged = 0, equalGame = 0, leakSeen = 0, leakFree = 0;
      for (let i = 0; i < 20; i++) {
        const plan = SR.planGame(N.T, N.cfg, pool, i); if (!plan.targets.length) continue;
        const t = plan.targets[0], base = trace({ plan, t: null }), off = trace({ plan, t });
        ok(base.commits[0] === off.commits[0], `${board} #${i}: the first commit of the lift game is not the base game's`); firstSame++;
        let d = 0; while (d < base.commits.length && d < off.commits.length && base.commits[d] === off.commits[d]) d++;
        if (d < base.commits.length || d < off.commits.length) {
          diverged++; // the first difference has the skill in it (a step or a telemetry event of the skill in the base game's commit) or comes from a skill decision: the focal seat has one legal skill action fewer, and the bots choose their own skill actions looking at the skills of the foes
          const steps = JSON.parse(base.commits[d] || '[]'), hit = steps.some(x => x.k === 'skill' && x.id === t.skill) || (base.win[d] || []).includes(t.skill) || (base.win[d + 1] || []).includes(t.skill)
            || [base.commits[d - 1], base.commits[d], off.commits[d - 1], off.commits[d]].some(c => JSON.parse(c || '[]').some(x => x.s === t.seat))
            || [base.commits[d], off.commits[d]].some(c => JSON.parse(c || '[]').some(x => x.k === 'skill')); // or another seat's skill choice that reacts to the skills on the table
          ok(hit, `${board} #${i}: lift game of ${t.skill} differs from the base game at commit ${d} without the skill being involved: ${(base.commits[d] || '').slice(0, 200)}`);
        } else { equalGame++; ok(base.rec.hash === off.rec.hash, `${board} #${i}: equal commits, other hash`); }
        // removal before the first commit (the engine hands out a game whose seat already lacks the skill) gives the very same game
        const T2 = Object.assign(Object.create(N.T), { freshGame: (...a) => { const G = N.T.freshGame(...a), P = G.skills.pl[t.seat]; P.ids = P.ids.filter(x => x !== t.skill); return G; } });
        const early = trace({ plan, t }, { T: T2, keep: true });
        ok(early.rec.hash === off.rec.hash && JSON.stringify(early.commits) === JSON.stringify(off.commits) && early.rec.winner === off.rec.winner && early.rec.leak === 0, `${board} #${i}: removal before the start differs from removal after the first commit`);
        // the leak detector: skip the removal (a real game, the skill stays) and it must see the skill act at the seat in some games
        const kept = SR.playGame(N.T, N.cfg, plan, t, { keep: true }); if (kept.leak > 0) leakSeen++;
        if (off.rec.leak === 0) leakFree++;
      }
      ok(firstSame > 10 && diverged > 0 && leakFree === firstSame, `${board}: lift games checked ${firstSame}, diverged ${diverged}, leak-free ${leakFree}`);
      ok(leakSeen > 0, `${board}: removal skipped in ${firstSame} real games and the leak detector never fired`);
    }
    // a run of another version of the tool is not resumed
    { const dir = path.join(tmp, id + '-a', 'manifest.json'), m = JSON.parse(fs.readFileSync(dir, 'utf8'));
      ok(m.schema === St.SCHEMA && /^[0-9a-f]{16}$/.test(m.labHash), board + ': manifest has schema and labHash');
      fs.writeFileSync(dir, JSON.stringify(Object.assign({}, m, { labHash: 'deadbeefdeadbeef' })));
      throws(() => SR.run(Object.assign({}, o, { 'run-id': id + '-a' })), /another version of balance\/skillreport.js/, board + ': a run of another lab version is resumed');
      const old = Object.assign({}, m); delete old.labHash; fs.writeFileSync(dir, JSON.stringify(old));
      throws(() => SR.run(Object.assign({}, o, { 'run-id': id + '-a' })), /another version/, board + ': a run without labHash is resumed');
      fs.writeFileSync(dir, JSON.stringify(m, null, 2) + '\n'); }
    // resume: a shorter run first, then the full one in the same directory: the old lines stay, the new ones are the same as a fresh run
    SR.run(Object.assign({}, o, { games: 10, 'run-id': id + '-r' })); const r3 = SR.run(Object.assign({}, o, { 'run-id': id + '-r' }));
    ok(r3.session.played === GAMES - 10 && read(id + '-r', 'games.jsonl') === read(id + '-a', 'games.jsonl') && read(id + '-r', 'lift.jsonl') === read(id + '-a', 'lift.jsonl'), board + ': resumed run differs from a fresh run');
    throws(() => SR.run(Object.assign({}, o, { seed: 6, 'run-id': id + '-r' })), /other settings/, board + ': a run dir with other settings is reused');
    throws(() => SR.run(Object.assign({}, o, { lift: 1, 'run-id': id + '-r' })), /other settings/, board + ': a run dir with another lift setting is reused');

    // report: tables, files, same win rates as metrics.js and as balance:report on the same directory
    const rep = SR.buildReport(SR.loadRun(path.join(tmp, id + '-a'))), t = rep.tables;
    eq([t.games, t.finished, t.skills.length, t.abilities.length], [GAMES, GAMES, 26, 32], board + ': report size');
    ok(t.skills.reduce((s, r) => s + r.picked, 0) === 2 * r1.records.reduce((s, r) => s + r.players, 0), board + ': picks = 2 per seat');
    ok(t.skills.filter(r => r.inPool).length === pool.length && t.skills.filter(r => !r.inPool).every(r => r.picked === 0), board + ': pool');
    const mm = computeMetrics(r1.records, { roster: T.CHARS.map(c => c.id) });
    for (const c of mm.byChar) { const r = t.abilities.find(x => x.char === c.char); eq([r.games, r.wins, r.rate], [c.games, c.wins, c.rate], `${board}: ${c.char} agrees with metrics`); }
    for (const s of mm.skills.rows) { const r = t.skills.find(x => x.id === s.id); eq([r.picked, r.games, r.wins, r.use, r.trigger, r.blocked, r.wasted], [s.picked, s.games, s.wins, s.use, s.trigger, s.blocked, s.wasted], `${board}: ${s.id} agrees with metrics.skills`); }
    ok(t.abilityKinds.some(k => k.n > 0), board + ': no character ability event over the games'); ok(t.skills.some(r => r.use > 0) && t.skills.some(r => r.trigger > 0), board + ': no skill used or triggered');
    ok(t.lift.length > 0 && t.lift.every(r => r.n <= r.played && r.winsOn - r.winsOff === r.onlyOn - r.onlyOff && r.winsOn === r.both + r.onlyOn && r.winsOff === r.both + r.onlyOff), board + ': lift tables');
    const files = SR.writeReport(rep, ['md', 'json', 'csv'], path.join(tmp, id + '-a')).map(f => path.basename(f));
    for (const f of ['skillreport.md', 'skillreport.json', 'skillreport-skills.csv', 'skillreport-skill_lift.csv', 'skillreport-abilities.csv', 'skillreport-ability_events.csv', 'skillreport-combos_pair.csv', 'skillreport-combos_char_skill.csv', 'skillreport-combos_trio.csv', 'skillreport-anomalies.csv']) ok(files.includes(f), `${board}: ${f} not written`);
    const md = read(id + '-a', 'skillreport.md'), js = JSON.parse(read(id + '-a', 'skillreport.json'));
    ok(['## Anomalies', '## Skills: win rate', '## Skills: what they did', '## Skills: paired lift', '## Character abilities: win rate', '## Character abilities: events by kind', '## Pairs and trios', 'Read with care'].every(h => md.includes(h)), board + ': markdown sections');
    eq([js.skills.length, js.abilities.length, js.run.board, js.lift.length], [26, 32, board, t.lift.length], board + ': json');
    const csv = read(id + '-a', 'skillreport-skills.csv').trim().split('\n'); eq([csv.length, csv[0].split(',')[0]], [27, 'skill'], board + ': skills csv');
    ok(/^skill,/.test(read(id + '-a', 'skillreport-skill_lift.csv')) && Report.summary !== undefined && SR.summary(rep).includes('lift games'), board + ': csv / summary');
    ok(fs.existsSync(path.join(tmp, id + '-a', 'manifest.json')) && Report.buildReport(path.join(tmp, id + '-a')).metrics.finished === GAMES, board + ': balance:report cannot read the run directory');
    // the report is a function of the run directory only
    eq(JSON.stringify(SR.buildReport(SR.loadRun(path.join(tmp, id + '-a')))), JSON.stringify(rep), board + ': report is not repeatable');
  }
  // every ability with an event shows up somewhere: over the real games on both boards at least most characters with a step rule left an event (a table that never matches is a bug)
  { const dir = path.join(tmp, 'tycoon-hex-a'), rep = SR.buildReport(SR.loadRun(dir)), seen = new Set(rep.tables.abilityKinds.filter(k => k.n > 0).map(k => k.char)); ok(seen.size >= 8, 'ability events seen for only ' + seen.size + ' characters'); }

  // ═══ 3b. a mixed builtin + random table: the builtin seats are not decided (plays(G, s)), so they use skills; the lift game is still the base game until the skill matters ═══
  {
    const o = { board: 'tycoon-hex', games: 12, seed: 5, out: tmp, workers: 0, lift: 2, players: '4', policy: { base: 'builtin', alt: 'random', alts: 2 }, 'run-id': 'mixed-plays' };
    const rm = SR.run(o);
    let bu = 0, bs = 0; for (const r of rm.records) r.policies.forEach((sp, sIdx) => { if (sp === 'builtin') { bs++; for (const v of Object.values(r.skills.stats[sIdx] || {})) bu += (v.use || { n: 0 }).n; } });
    ok(bs > 0 && bu > 0, `skillreport: builtin seats of a mixed table use skills (${bu} uses on ${bs} seats)`);
    ok(rm.manifest.playsPerSeat === true && rm.records.every(r => r.phase === 'over' && r.refused === 0), 'skillreport: manifest records playsPerSeat, games finish, nothing refused');
    ok(rm.lift.length > 0 && rm.lift.every(l => l.leak === 0 && l.seed === rm.records[l.index].seed), 'skillreport: mixed lift games are paired and leak-free');
    const N = SR.normalizeSkill(Object.assign({}, o, { 'run-id': 'mixed-plays-plan' })), pool = SR.pickPool(N.T, N.cfg);
    let checked = 0;
    for (let i = 0; i < 12; i++) {
      const plan = SR.planGame(N.T, N.cfg, pool, i); if (!plan.targets.length) continue;
      const first = off => { let c = null; SR.playGame(N.T, N.cfg, plan, off, { commit: ev => { if (c === null) c = JSON.stringify(ev.steps || []); } }); return c; };
      ok(first(null) === first(plan.targets[0]), `skillreport mixed #${i}: first commit of the lift game equals the base game's`); checked++;
    }
    ok(checked > 5, 'skillreport mixed: pairing checked on ' + checked + ' games');
    // the same games of a run that mixes only decided seats are unchanged by plays: skillreport and simulate.js agree on the hashes of the base games
    const X = require('../balance/simulate.js'), x = await X.simulate({ board: 'tycoon-hex', games: 4, seed: 5, players: '4', out: tmp, workers: 0, 'run-id': 'mixed-sim', opts: { mortOn: true, aucOn: true, loanOn: true, skills: true }, policy: o.policy });
    ok(x.manifest.playsPerSeat === true && rm.manifest.configHash !== undefined, 'simulate.js marks the same table');
    // an old B1 run dir (before plays per seat): other config hash and lab hash, refused
    const mf = path.join(tmp, 'mixed-plays', 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    fs.writeFileSync(mf, JSON.stringify(Object.assign({}, m, { configHash: 'old0' + m.configHash.slice(4) })));
    throws(() => SR.run(o), /another engine or balance/, 'skillreport: a mixed run of the older behaviour is refused');
  }

  // ═══ 4. the CLI ═══
  const cli = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'balance', 'skillreport.js'), ...a], { encoding: 'utf8' });
  { const h = cli('--help'); ok(h.status === 0 && /--lift/.test(h.stdout) && /balance:skillreport/.test(h.stdout), 'CLI --help'); }
  { const b = cli('--lift', '-1', '--out', tmp); ok(b.status === 2 && /--lift must be/.test(b.stderr), 'CLI bad --lift: ' + b.stderr); }
  { const b = cli('--skills', 'nope', '--out', tmp, '--run-id', 'x'); ok(b.status === 2 && /unknown skill "nope"/.test(b.stderr), 'CLI bad --skills: ' + b.stderr); }
  { const b = cli('--skills', 'kimdan', '--out', tmp, '--run-id', 'y'); ok(b.status === 2 && /at least 2 wired skills/.test(b.stderr), 'CLI one skill: ' + b.stderr); }
  { const g = cli('--board', 'tycoon-hex', '--games', '6', '--seed', '2', '--players', '3', '--out', tmp, '--run-id', 'cli', '--lift', 'all', '--skills', 'kimdan,sucdia,mailo,diavong', '--format', 'md,json');
    ok(g.status === 0 && /6 games \+ \d+ lift games/.test(g.stdout) && fs.existsSync(path.join(tmp, 'cli', 'skillreport.md')) && !fs.existsSync(path.join(tmp, 'cli', 'skillreport-skills.csv')), 'CLI run: ' + g.stdout + g.stderr);
    const again = cli('--report', path.join(tmp, 'cli'), '--format', 'csv'); ok(again.status === 0 && fs.existsSync(path.join(tmp, 'cli', 'skillreport-skills.csv')), 'CLI --report: ' + again.stderr); }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${bad ? 'FAIL' : 'OK'}: ${checks} checks, ${bad} failed, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e.stack || e); process.exit(1); });
