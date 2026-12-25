// Skill simulation with the base bots (roadmap B0, harness part of S2-H; library and CLI: balance/skillsim.js).
// CI-size run (a few seconds): all-computer games with the optional skills on, Solo and Team Mode, on the three engines, played by the built-in computer (Thường),
// the strategic bot and the Lab personalities (random is the fuzz player). Per game the checker enforces: no refused action, the game finishes, skill money adds
// up (against the step `money` fields and the telemetry), no negative cash, limits and durations (uses, laps, groups, once per turn, marks, seals, traps), no double
// trigger, no orphan trap / ward, fullSale only inside its debt, same seed => same game (any worker count), legalActions = what the rules accept (sampled states).
// Over the games every WIRED skill must fire, be blocked (when it is aimed at a foe) and be wasted (when it places a mark that a mirror can turn back) at least once;
// the skills that are not wired yet are only listed, so later milestones just extend the set. Then the checker is tried on injected faults, and the Lab runner is
// checked to return the skill stats in its records (skills off: records unchanged), to replay with opts.skills and to feed the report.
// usage: node tests/balance_skillsim.js     SKILLSIM_GAMES=n sets the number of games (default 300), SKILLSIM_SEED=s the base seed (default 1)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const Sim = require('../balance/skillsim.js');
const { simulate, replay } = require('../balance/simulate.js');
const { computeMetrics } = require('../balance/metrics.js');
const R = require('../balance/report.js');
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const t0 = Date.now();

(async () => {
  const GAMES = +process.env.SKILLSIM_GAMES || 300, SEED = process.env.SKILLSIM_SEED === undefined ? 1 : +process.env.SKILLSIM_SEED;
  // the strategic bot thinks ~50x longer than the others per game (about half a second): it plays its own few games below, not the big run
  const FAST = Sim.ALL_POLICIES.filter(p => p !== 'strategic');
  const cfg = Sim.normalizeCfg({ seed: SEED, games: GAMES, legalSamples: 0, policies: FAST });

  // ═══ 1. the plan: a pure function of the config and the index, valid for the engine ═══
  const plans = Array.from({ length: GAMES }, (_, i) => Sim.planGame(cfg, i));
  eq(plans, Array.from({ length: GAMES }, (_, i) => Sim.planGame(cfg, i)), 'plan is a pure function of (config, index)');
  ok(new Set(plans.map(p => p.seed)).size === GAMES, 'every game has its own seed');
  for (const b of Sim.ALL_BOARDS) ok(plans.some(p => p.board === b && p.mode === 'solo') && plans.some(p => p.board === b && p.mode === 'team'), `${b}: Solo and Team games planned`);
  for (const sp of FAST) ok(plans.some(p => p.specs.every(x => x === sp)), `policy ${sp} plays whole tables`);
  ok(plans.some(p => new Set(p.specs).size > 1), 'mixed tables planned');
  ok(['all', 'dense', 'engine', 'mirror', 'dice'].every(f => plans.some(p => p.flavor === f)), 'every pick flavor planned');
  for (const p of plans) { const T = Sim.engineOf(p.board); ok(p.mode === 'solo' ? p.n >= 2 && p.n <= T.NS : T.TEAM_SIZES.includes(p.n), `${p.board} #${p.index}: table size ${p.n} (${p.mode})`); }

  // ═══ 2. the games: invariants per game, coverage over the games ═══
  const results = await Sim.playAll(cfg, plans.map(p => p.index), 1);
  const sum = Sim.summarize(results, cfg);
  console.log(Sim.format(sum));
  ok(sum.finished === GAMES, `every game finished (${sum.finished}/${GAMES})`);
  eq(sum.refused, 0, 'no refused action');
  for (const r of results) for (const v of r.violations) fail(`${v.code}: ${v.msg}`);
  ok(sum.ok, 'no invariant violation');
  const T0 = Sim.engineOf('tycoon-hex'), W = Sim.wiredOf(T0);
  ok(T0.SKILLS_WIRED.every(id => W.wired.includes(id)) && Sim.HOOKED.every(id => W.wired.includes(id)), 'wired set = T.SKILLS_WIRED plus the hooked passives');
  for (const row of sum.rows.filter(r => r.wired)) {
    ok(row.fire > 0, `wired skill ${row.id} fired (use ${row.use}, trigger ${row.trigger})`);
    if (row.cells.blocked) ok(row.blocked > 0, `wired skill ${row.id} was blocked by a mirror or a shield`);
    if (row.cells.wasted) ok(row.wasted > 0, `wired skill ${row.id} was wasted (a reflected mark landed on an attacker that carried it)`);
  }
  ok(sum.missing.length === 0, 'coverage gaps: ' + sum.missing.join(', '));
  for (const id of sum.unwired) ok(!W.wired.includes(id), `${id} is listed as unwired`); // listed in the printout above, never failed
  ok(sum.created > 0 && sum.legal.states === 0, 'bank money created by skills is counted');
  // the strategic bot plays without the skills (it never returns a skill action): its seats only trigger passives; the built-in computer and the personalities use them
  { // the strategic bot as it is (V5a: it chooses its own skills by expected value): plays whole tables and mixed ones, finishes, is never refused, uses skills; with the weight `skills: false` (the Hard bot before V5a) it never activates one
    const scfg = Sim.normalizeCfg({ seed: SEED, games: 6, legalSamples: 0, policies: ['strategic', 'builtin'] });
    const sres = await Sim.playAll(scfg, [0, 1, 2, 3, 4, 5], 1), ssum = Sim.summarize(sres, scfg);
    ok(ssum.finished === 6 && ssum.refused === 0 && ssum.ok, 'strategic games: finished, never refused, invariants: ' + JSON.stringify(ssum.violations));
    ok(ssum.byPolicy.strategic && ssum.byPolicy.strategic.uses > 0 && ssum.byPolicy.strategic.seats > 0, 'the strategic bot activates skills (V5a): ' + JSON.stringify(ssum.byPolicy.strategic));
    const OFF = 'strategic:{"skills":false}', ocfg = Sim.normalizeCfg({ seed: SEED, games: 6, legalSamples: 0, policies: [OFF, 'builtin'] });
    const osum = Sim.summarize(await Sim.playAll(ocfg, [0, 1, 2, 3, 4, 5], 1), ocfg), orow = osum.byPolicy[OFF] || osum.byPolicy.strategic;
    ok(osum.finished === 6 && osum.refused === 0 && osum.ok && orow && orow.uses === 0 && orow.seats > 0, 'the strategic bot with skills off never activates a skill: ' + JSON.stringify(osum.byPolicy));
  }
  // mixed tables: a builtin seat is not decided (plays(G, s) is false), so it uses the built-in skill rules next to a bot (tests/balance_plays.js has the numbers)
  ok(sum.byPolicy['mixed:builtin'] && sum.byPolicy['mixed:builtin'].uses > 0, 'builtin seats of mixed tables activate skills');
  for (const sp of ['builtin', 'random', 'aggressive', 'conservative', 'investor', 'tactical', 'team']) ok(sum.byPolicy[sp] && sum.byPolicy[sp].uses > 0, `policy ${sp} activates skills`);

  // ═══ 3. same seed => same game: replay, other worker counts ═══
  eq(Sim.determinismCheck(cfg, results, 12), [], 'a replay of every 12th game gives the same hash');
  const idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], inThread = results.filter(r => idx.includes(r.index));
  const w2 = await Sim.playAll(cfg, idx, 2), w3 = await Sim.playAll(cfg, idx, 3);
  eq(w2, inThread, '2 workers: same games, hashes, stats and violations as one thread');
  eq(w3, inThread, '3 workers: same games as one thread');
  const bad2 = results.slice(0, 3).map(r => Object.assign({}, r, { hash: 'x' }));
  eq(Sim.determinismCheck(cfg, bad2, 1), [0, 1, 2], 'a changed hash is reported as non-deterministic');

  // ═══ 4. legalActions = what the rules accept, on sampled states with skills in play (the sampling does not change the game) ═══
  const lcfg = Sim.normalizeCfg({ seed: SEED, games: 12, legalSamples: 1, policies: FAST });
  let states = 0;
  for (let i = 0; i < 12; i++) {
    const r = Sim.playGame(lcfg, i), ref = results[i];
    states += r.legal.states;
    for (const v of r.violations) fail(`legal sample: ${v.code}: ${v.msg}`);
    ok(r.hash === ref.hash, `#${i}: probing legalActions did not change the game (hash ${r.hash} vs ${ref.hash})`);
    eq(r.byId, ref.byId, `#${i}: probing legalActions did not change the skill telemetry`);
  }
  ok(states >= 3, `legalActions compared with the rules on ${states} sampled states`);

  // ═══ 5. the checker on faults injected into the STATE and the steps it looks at (each violation code). This only shows that every check can fire; it says nothing about
  //        engine bugs: those are tried in tests/balance_skillsim_mut.js on mutated copies of the engine source ═══
  // seed 4 (was 3): the pick pool grew by Hoãn Nợ (ENG-5), which changes the picks of every seeded game, so seed 3 no longer reached every injected fault
  const base = Sim.normalizeCfg({ seed: 4, games: 40, legalSamples: 0, policies: ['builtin'], flavors: ['all'] });
  const T = Sim.engineOf('tycoon-hex');
  const hexIdx = Array.from({ length: 40 }, (_, i) => i).find(i => { const p = Sim.planGame(base, i); return p.board === 'tycoon-hex' && p.mode === 'solo' && p.n >= 3; });
  // inject once, at the first commit from `at` on; fault(ev, G) edits the state the checker is about to look at
  const inject = (code, fault, at = 30, extra = {}) => {
    let done = 0;
    const r = Sim.playGame(base, hexIdx, Object.assign({ before: (ev, G) => { if (G.seq >= at && done < 2) { done++; fault(ev, G, done); } } }, extra));
    ok(r.viol[code] > 0, `injected fault is reported as ${code}: ${JSON.stringify(r.viol)}`);
    return r;
  };
  ok(Object.keys(Sim.playGame(base, hexIdx).viol).length === 0, 'the game of the fault tests is clean without a fault');
  // ENG-5 Hoãn Nợ: the `debt` pick flavor (every seat holds the skill and a debt-flow skill) plays clean and defers debts; a pending-debt mark the steps never announced is a 'defer' violation
  {
    const dc = Sim.normalizeCfg({ seed: 5, games: 24, legalSamples: 0, policies: ['builtin'], flavors: ['debt'] });
    let defers = 0, vio = 0;
    for (let i = 0; i < 24; i++) {
      const p = Sim.planGame(dc, i); ok(p.flavor === 'debt' && p.picks.every(x => x[0] === 'hoanno' && x[1] !== 'hoanno'), `debt flavor #${i}: Hoãn Nợ on every seat`);
      const r = Sim.playGame(dc, i); vio += Object.keys(r.viol).length; defers += (r.byId.hoanno && r.byId.hoanno.use ? r.byId.hoanno.use.n : 0);
    }
    ok(vio === 0, 'the debt flavor plays without a violation'); ok(defers > 0, `the debt flavor defers debts (${defers})`);
  }
  // ENG-7 Điều Khiển: the `ctrl` pick flavor (every seat holds it next to a mirror / replace-the-roll / dice skill) plays clean and the server really throws for controlled seats; faults of the mark are 'ctrl' violations
  {
    const cc = Sim.normalizeCfg({ seed: 5, games: 24, legalSamples: 0, flavors: ['ctrl'] });
    let rolls = 0, vio = 0;
    for (let i = 0; i < 24; i++) {
      const p = Sim.planGame(cc, i); ok(p.flavor === 'ctrl' && p.picks.every(x => x[0] === 'dieukhien' && x[1] !== 'dieukhien'), `ctrl flavor #${i}: Điều Khiển on every seat`);
      const r = Sim.playGame(cc, i); vio += Object.keys(r.viol).length; rolls += (r.byId.dieukhien && r.byId.dieukhien.trigger ? r.byId.dieukhien.trigger.n : 0);
    }
    ok(vio === 0, 'the ctrl flavor plays without a violation'); ok(rolls > 20, `the ctrl flavor has controlled throws (${rolls})`);
  }
  inject('ctrl', (ev, G) => { G.skills.pl[0].fx.push({ id: 'ctrl', by: 1, left: 0, armed: false, thrown: false }); });
  inject('ctrl', (ev, G) => { G.skills.pl[0].fx.push({ id: 'ctrl', by: 1, left: 1, armed: true, thrown: false }); G.turn = 1; });
  inject('defer', (ev, G) => { G.skills.pl[0].fx.push({ id: 'deferred', to: 1, amt: 50, why: 'rent', i: 0, turn: 9 }); });
  inject('cash', (ev, G) => { G.pl[0].cash = -10; });
  inject('cash', (ev, G) => { G.pl[0].cash = 12.5; });
  inject('limit', (ev, G) => { const S = G.skills; const id = S.pl[0].ids.find(x => T.SKILLS.byId[x].limit.per === 'recharge'); S.pl[0].used[id] = 99; (S.pl[0].rc = S.pl[0].rc || {})[id] = { cap: 1, every: 8, late: 4, from: 20, q: [{ at: S.round, due: S.round + 5 }, { at: S.round, due: S.round + 5 }, { at: S.round, due: S.round + 5 }] }; }); // more charges spent than stored
  // recharge cadence faults (P1): a due charge still missing, a clock that moved, a wrong due round, a charge that vanished, a recharge step nobody earned
  const rcOf = (G, s = 0) => { const P = G.skills.pl[s]; const id = P.ids.find(x => T.SKILLS.byId[x].limit.per === 'recharge'); return { P, id }; };
  const spent = (P, id, G, at, due) => { P.rc = P.rc || {}; const e = P.rc[id] || (P.rc[id] = { cap: 1, every: 8, late: 4, from: 20, q: [] }); e.q.push({ at, due }); P.used[id] = (P.used[id] || 0) + 1; };
  inject('recharge', (ev, G) => { const { P, id } = rcOf(G); spent(P, id, G, G.round - 3, G.round - 1); }); // a charge due in the past is still missing (late) [and an unearned use]
  inject('recharge', (ev, G, n) => { const { P, id } = rcOf(G); if (n === 1) { spent(P, id, G, G.round, G.round + 30); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'use' }]); } else if (P.rc && P.rc[id]) P.rc[id].q = []; }); // a charge back with no recharge step and before its round
  inject('recharge', (ev, G, n) => { const { P, id } = rcOf(G); if (n === 1) { spent(P, id, G, G.round, G.round + 8); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'use' }]); } else if (P.rc && P.rc[id] && P.rc[id].q.length) P.rc[id].q[0].due += 1; }); // a clock that moves later
  inject('recharge', (ev, G) => { const { P, id } = rcOf(G); spent(P, id, G, G.round, G.round + 9); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'use' }]); }); // first clock one round too long (the rule says 8)
  inject('recharge', (ev, G) => { const { id } = rcOf(G); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'effect', what: 'recharge', n: 1 }]); }); // a recharge step with no charge coming back
  inject('tele-recharge', (ev, G) => { const { id } = rcOf(G); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'effect', what: 'recharge', n: 1 }]); });
  inject('limit', (ev, G) => { const S = G.skills; S.pl[0].lapUsed.thoikhong = { lap: S.pl[0].laps, n: 5 }; S.pl[0].ids[0] = 'thoikhong'; });
  inject('picks', (ev, G) => { G.skills.pl[0].used.nguctrung = 1; G.skills.pl[0].ids = ['bequan', 'cankhon']; });
  inject('mark', (ev, G) => { G.skills.pl[0].fx.push({ id: 'seal', by: 1, untilRound: G.skills.round }); });
  inject('mark', (ev, G) => { const P = G.skills.pl[0]; P.fx.push({ id: 'lock', by: 1, turn: 1, last: 1 }, { id: 'lock', by: 2, turn: 1, last: 1 }); P.turns = 5; });
  inject('mark', (ev, G) => { G.skills.pl[0].fx.push({ id: 'zen', by: 0, turn: 0 }); });
  inject('fullsale', (ev, G) => { if (G.step !== 'debt') G.skills.pl[0].fx.push({ id: 'fullSale', extra: 0 }); });
  inject('orphan', (ev, G) => { const sq = T.PROPS.find(i => G.props[i].owner !== 0); G.skills.traps[sq] = { owner: 0, until: G.skills.pl[0].laps + 1 }; });
  inject('orphan', (ev, G) => { const sq = T.PROPS.find(i => G.props[i].owner !== 0); G.skills.wards[sq] = { owner: 0, until: G.skills.pl[0].laps + 1 }; });
  inject('hot-new', (ev, G) => { const sq = T.PROPS.find(i => G.props[i].owner === 0); if (sq !== undefined) G.skills.wards[sq] = { owner: 0 }; }, 90); // a hot mark with no use step (injected at commit 90: since ENG-7 changed the random picks of this game, seat 0 owns nothing yet at commit 30)
  inject('hot-state', (ev, G) => { const sq = T.PROPS.find(i => G.props[i].owner === 0); if (sq !== undefined) G.skills.wards[sq] = { owner: 0, until: 9 }; }); // a hot mark with an `until`
  inject('hot-lost', (ev, G) => { const S = G.skills; if (!G.__hot) { const sq = T.PROPS.find(i => G.props[i].owner === 0); if (sq !== undefined) { S.wards[sq] = { owner: 0 }; G.__hot = sq; } } else if (S.wards[G.__hot]) { delete S.wards[G.__hot]; } }); // a mark that goes with no end step
  inject('trap-expired', (ev, G) => { const sq = T.PROPS.find(i => G.props[i].owner === 0 || G.props[i].owner === 1 || G.props[i].owner === 2); const o = G.props[sq].owner; G.skills.traps[sq] = { owner: o, until: G.skills.pl[o].laps }; }, 60);
  const money = (code, steps) => inject(code, ev => { ev.steps = (ev.steps || []).concat(steps); });
  money('money-sum', [{ k: 'skill', id: 'mailo', s: 0, outcome: 'effect', by: 1, i: 1, money: [[0, -10], [1, 20]] }]);
  money('money-sum', [{ k: 'skill', id: 'kimdan', s: 0, outcome: 'effect', what: 'refund', money: [[0, 10], [1, -10]] }]);
  money('money-class', [{ k: 'skill', id: 'bequan', s: 0, outcome: 'use', money: [[0, 10]] }]);
  money('money-tele', [{ k: 'skill', id: 'kimdan', s: 0, outcome: 'effect', what: 'refund', money: [[0, 10]] }]);
  money('money-10', [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'bonus', money: [[0, 15]] }]);
  // P5: the second triggers of Thiên Hàng (Start salary) and Nhất Bản (partial group, later completion)
  money('semantic', [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'start', money: [[0, 30]] }]); // a start bonus with no salary move in the commit
  // U2 step fields: each one missing / wrong is a violation (the checks above only see the fields; these see their absence)
  money('semantic', [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'effect', what: 'frozen', by: 1 }]); // frozen without left
  money('semantic', [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'bonus', money: [[0, 30]] }]); // Lộc Trời without base / bonus / src
  money('semantic', [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'partial', n: 0, money: [[0, 40]] }]); // Sưu Tầm without g / color / gname
  money('semantic', [{ k: 'skill', id: 'cuucung', s: 0, outcome: 'effect', what: 'hot', on: 1, i: 1 }]); // hot effect without mult / gain / eased (and without its end step)
  money('semantic', [{ k: 'skill', id: 'kimdan', s: 0, outcome: 'blocked', what: 'locked', by: 1 }]); // locked step of a seat that is not sealed
  money('semantic', [{ k: 'skill', id: 'bequan', s: 0, outcome: 'blocked', what: 'locked', by: 1 }]); // locked step of an active skill
  // locked steps of a sealed seat (seal pushed in the first fault call): twice in one commit, and for a skill that is used up (§3.5: one per commit, used up says nothing)
  const LK = { k: 'skill', id: 'kimdan', s: 0, outcome: 'blocked', what: 'locked', by: 1 };
  inject('semantic', (ev, G, n) => { const S = G.skills; if (n === 1) { S.pl[0].fx.push({ id: 'seal', by: 1, untilRound: S.round + 3 }); S.pl[0].ids = ['kimdan', 'bequan']; } else ev.steps = (ev.steps || []).concat([LK, LK]); });
  inject('semantic', (ev, G, n) => { const S = G.skills; if (n === 1) { S.pl[0].fx.push({ id: 'seal', by: 1, untilRound: S.round + 3 }); S.pl[0].ids = ['thienhang', 'bequan']; S.pl[0].lapUsed.thienhang = { lap: S.pl[0].laps, n: 1 }; S.pl[0].used.thienhang = 1; } else ev.steps = (ev.steps || []).concat([Object.assign({}, LK, { id: 'thienhang' })]); });
  money('limit', [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'partial', n: 0, money: [[0, 40]] }, { k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'partial', n: 0, money: [[0, 40]] }]); // a partial reward paid twice
  money('semantic', [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'again', n: 0, money: [[0, 40]] }]); // a first completion paid as a later one
  money('semantic', [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', n: 0, money: [[0, 10]] }]); // a completion paid with the wrong amount
  inject('money-pure', ev => { ev.steps = [{ k: 'skill', id: 'hoathach', s: 0, outcome: 'use', money: [[0, 10]] }]; });
  inject('sealed-use', (ev, G, n) => { const S = G.skills; if (n === 1) S.pl[0].fx.push({ id: 'seal', by: 1, untilRound: S.round + 3 }); else ev.steps = (ev.steps || []).concat([{ k: 'skill', id: S.pl[0].ids[0], s: 0, outcome: 'use' }]); });
  inject('locked-buy', (ev, G, n) => { const S = G.skills, P = S.pl[0]; if (n === 1) { P.fx = P.fx.filter(f => f.id !== 'zen'); /* a Tàng Hình move turn is not locked (ENG-3): the fault is injected in a visible turn */ P.fx.push({ id: 'lock', by: 1, turn: P.turns, last: P.turns + 1 }); /* still on when seat 0's next turn starts */ } else ev.steps = (ev.steps || []).concat([{ k: 'buyTour', s: 0, i: T.TOURS[0], cost: 100, n: 1 }]); });
  { // ENG-3: the immunity audit. Seat v (whose turn it is) gets the aura at the end of one commit; the next commit then pays rent / tax / a toll, or is a Côn Đảo, for it
    const faults = {
      rent: v => ({ k: 'pay', s: v, to: (v + 1) % 3, amt: 10, why: 'rent' }), tax: v => ({ k: 'pay', s: v, to: -1, amt: 10, why: 'tax' }), island: v => ({ k: 'island', s: v }),
      toll: v => ({ k: 'skill', id: 'mailo', s: v, outcome: 'effect', by: (v + 1) % 3, i: 1, money: [[v, -10], [(v + 1) % 3, 10]] }), trap: v => ({ k: 'skill', id: 'diavong', s: v, outcome: 'effect', what: 'trap', by: (v + 1) % 3, i: 1 }),
      takeover: v => ({ k: 'takeover', s: v, i: 1, o: (v + 1) % 3, price: 10 }),
    };
    for (const [name, mkStep] of Object.entries(faults)) {
      let v = -1;
      inject('invisible', (ev, G, n) => { if (n === 1) { v = G.turn; const P = G.skills.pl[v]; P.fx.push({ id: 'zen', by: v, turn: P.turns, last: P.turns }); } else ev.steps = (ev.steps || []).concat([mkStep(v)]); });
    }
    // an aura step on somebody else's turn, and an aura that is not on any seat
    inject('invisible', (ev, G, n) => { if (n === 2) ev.steps = (ev.steps || []).concat([{ k: 'skill', id: 'bequan', s: (G.turn + 1) % 3, outcome: 'effect', what: 'invisible', waived: 'tax', amt: 10 }]); });
    // a zen mark that outlives its move turns
    inject('mark', (ev, G, n) => { const P = G.skills.pl[(G.turn + 1) % 3]; if (n === 1) P.fx.push({ id: 'zen', by: 0, turn: P.turns, last: P.turns - 1 }); });
  }
  inject('tele-use', (ev, G, n) => { ev.steps = (ev.steps || []).concat([{ k: 'skill', id: G.skills.pl[0].ids[0], s: 0, outcome: 'use' }]); });
  { // a replace-the-roll skill twice in one turn
    const r = inject('limit', (ev, G) => { const id = G.skills.pl[0].ids[0]; ev.steps = (ev.steps || []).concat([{ k: 'skill', id: 'bequan', s: 0, outcome: 'use' }, { k: 'skill', id: 'bequan', s: 0, outcome: 'use' }]); G.skills.pl[0].ids.push('bequan'); });
    ok(r.viol.limit > 0, 'two replace-the-roll uses in one turn');
  }
  inject('money-ledger', ev => { ev.steps = (ev.steps || []).concat([{ k: 'sell', s: 0, i: T.PROPS[0], amt: 70 }]); }); // a declared sale nobody paid
  inject('window', (ev, G) => { ev.steps = (ev.steps || []).concat([{ k: 'skill', id: 'cankhon', s: 1, outcome: 'use' }]); G.skills.pl[1].ids = ['cankhon', 'bequan']; }, 30); // used out of turn
  inject('semantic', (ev, G) => { ev.steps = (ev.steps || []).concat([{ k: 'sell', s: 0, i: T.PROPS[0], amt: 12345 }]); });
  inject('limit', (ev, G) => { const id = G.skills.pl[0].ids.find(x => T.SKILLS.byId[x].limit.per === 'recharge' && T.SKILLS.byId[x].kind === 'active'); ev.steps = (ev.steps || []).concat([{ k: 'skill', id, s: 0, outcome: 'use' }, { k: 'skill', id, s: 0, outcome: 'use' }]); }); // two uses in the step log, counters untouched
  { const r = Sim.playGame(Object.assign({}, base, { maxCommits: 40 }), hexIdx); ok(r.viol.stuck === 1 && r.phase === 'error', 'a game over the commit cap is reported as stuck, not left to hang'); }
  { const r = Sim.playGame(Object.assign({}, base, { maxMs: 0 }), hexIdx); ok(r.viol.stuck === 1, 'a game over the time cap is reported as stuck'); }
  inject('refused', () => {}, 30, { wrapDecide: d => (G, s, legal) => (G.seq > 30 && G.seq < 60 ? { t: 'skill', id: 'nope' } : d ? d(G, s, legal) : null) });
  inject('throw', () => {}, 30, { wrapDecide: d => (G, s, legal) => { if (G.seq > 40) throw new Error('boom'); return d ? d(G, s, legal) : null; } });
  { // legal: an action listed that the rules refuse, and one the rules accept that is not listed
    const lc = Sim.normalizeCfg({ seed: 4, games: 40, legalSamples: 3, policies: ['builtin'], flavors: ['all'] }), orig = T.legalActions;
    try {
      T.legalActions = (G, s) => orig(G, s).concat([{ t: 'skill', id: 'nope' }]);
      ok(Sim.playGame(lc, hexIdx).viol.legal > 0, 'a listed action the rules refuse is reported');
      T.legalActions = (G, s) => orig(G, s).filter(a => !['roll', 'go', 'end'].includes(a.t));
      ok(Sim.playGame(lc, hexIdx).viol.legal > 0, 'an accepted action that is not listed is reported');
    } finally { T.legalActions = orig; }
  }

  // ═══ 6. the Lab runner: skill stats in the records, replay with opts.skills, skills off unchanged, metrics and report ═══
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsim-'));
  try {
    const run = (o, id) => simulate(Object.assign({ out: tmp, runId: id, games: 6, seed: 4, workers: 0, board: 'tycoon2:hex', players: 4 }, o));
    const on = await run({ opts: { mortOn: true, aucOn: true, loanOn: true, skills: true }, policy: { base: 'random' } }, 'on');
    ok(on.records.every(r => r.phase === 'over' && r.skills && r.skills.picks.length === 10 && r.skills.stats), 'records of a skills run carry picks and stats');
    ok(on.records.some(r => Object.keys(r.skills.stats).length), 'some record has skill telemetry');
    ok(on.records.every(r => Object.values(r.skills.stats).every(per => Object.values(per).every(kinds => Object.entries(kinds).every(([k, c]) => Sim.KINDS.includes(k) && c.n > 0 && Number.isFinite(c.value))))), 'stat shape: seat -> id -> kind -> { n, value }');
    const on2 = await run({ opts: { mortOn: true, aucOn: true, loanOn: true, skills: true }, policy: { base: 'random' }, workers: 2 }, 'on2');
    eq(fs.readFileSync(path.join(tmp, 'on', 'games.jsonl'), 'utf8') === fs.readFileSync(path.join(tmp, 'on2', 'games.jsonl'), 'utf8'), true, 'skills run: same games.jsonl for 0 and 2 workers');
    for (const i of [0, 3, 5]) { const rp = replay(path.join(tmp, 'on'), i); ok(rp.match && !rp.engineChanged, `replay of game ${i} of a skills run matches (hash and skill stats)`); }
    const off = await run({}, 'off'), off2 = await run({ opts: { mortOn: true, aucOn: true, loanOn: true } }, 'off2');
    ok(off.records.every(r => !('skills' in r)), 'skills off: records carry no skills field');
    eq(off.records, off2.records, 'skills off: records are the same as before');
    const m = computeMetrics(on.records, { roster: [] });
    ok(m.skills && m.skills.games === 6 && m.skills.rows.length > 0 && m.skills.rows.every(x => x.picked > 0 || x.use + x.trigger > 0), 'metrics.skills from the records');
    ok(m.skills.rows.reduce((s, x) => s + x.picked, 0) === 6 * 4 * 2, 'every seat picked two skills: ' + m.skills.rows.reduce((s, x) => s + x.picked, 0));
    ok(!('skills' in computeMetrics(off.records, { roster: [] })), 'metrics: no skills key when the records have no skill telemetry');
    const rep = R.buildReport(path.join(tmp, 'on')), files = R.writeReport(rep, ['md', 'csv'], path.join(tmp, 'on'));
    ok(files.some(f => f.endsWith('report-skills.csv')) && /## Optional skills/.test(fs.readFileSync(path.join(tmp, 'on', 'report.md'), 'utf8')), 'report has the skills table');
    ok(!/Optional skills/.test(R.renderMarkdown(R.buildReport(path.join(tmp, 'off')))), 'report of a run without skills has no skills section');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  console.log(`${GAMES} games + ${states} legalActions states + fault tests in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
