// Dice step of the optional skills (roadmap S2-D, docs/design/skills-engine-integration.md §1.2 H5 / H22 / H24, §2.2, §3.5, §9.1): doRoll split into throwDice /
// resolveDice, the waiting step G.step = 'dice' with G.roll = { d, par, power, jail, stage }, the dice skills Thời Không (10, reroll), Thiên Cơ (11, +-delta) and
// Ngục Trung (4, any double, +0..maxExtra, last; P5), the intent { t: 'go' }, the retired jailExit mark of the five ways out of Côn Đảo, and the built-in computer / AFK passing the step.
// Hand-built states on controllers without timers (a seat of type 'human' stops at the dice step; a seat played by the built-in computer alone never does, so a game
// with the built-in computer stays the one without skills). Tests named "OPEN POINT" pin a behaviour the owner has NOT decided: they are expected to change.
//   node tests/tycoon_skills_dice.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const { exhaust } = require('./lib_recharge.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const DICE = ['thoikhong', 'thienco', 'nguctrung'];
// (the S2-C lock `effect` step carries an undocumented `mode`: a known gap of S2-C, tolerated here and not copied)
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'waived', 'amt', 'ward', 'dir']; // 'dir': Đồng Sinh Cộng Tử aid steps (ENG-6), a field the fuzz had not met yet until the 27-skill pool changed the random picks // payload fields of design §3.5

// ── harness ──
// seeded random with a script: rng.queue.dice = [..] feeds the next values of the 'dice' stream (u8: face - 1, random: a float), rng.queue.proc the next chances
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'mc', 'spy', 'charmer'];
// n seats of type 'human' (the dice step stops for them), picks[s] = the skills of seat s; o.timers = a controller whose timers are kept and run by hand; o.decide = a hook
function mk(T, o = {}) {
  const n = Math.min(o.n || 3, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: o.type || 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: o.ev ? false : true }, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [], timers = [];
  const ctl = T.createController({
    setTimeout: o.timers ? (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length; } : () => 0,
    clearTimeout: o.timers ? id => { if (timers[id - 1]) timers[id - 1].live = false; } : () => {}, now: () => 0, decide: o.decide, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [], timers };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const snap = G => JSON.stringify(G);
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const key = a => JSON.stringify(a);
const listed = (h, s, a) => h.T.legalActions(h.G, s).some(x => key(x) === key(a));
function refused(h, s, a, m) {
  const before = snap(h.G), n = h.log.length;
  ok(!use(h, s, a), `${m}: was accepted`);
  ok(snap(h.G) === before && h.log.length === n, `${m}: a refused intent left a trace`);
  ok(!listed(h, s, a), `${m}: legalActions lists a refused action`);
}
function accepts(h, s, a, m) { ok(listed(h, s, a), `${m}: not listed by legalActions`); ok(use(h, s, a), `${m}: refused`); }
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const kinds = steps => steps.map(x => x.k + (x.k === 'skill' ? ':' + x.id : ''));
const give = (h, s, ids) => { h.S.pl[s].ids = ids; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const moveOf = steps => steps.find(x => x.k === 'move');
// the 'dice' stream for faces d (u8 = face - 1; a throw that is not a double and belongs to a Ngộ Không seat also draws one float: 0.99 = no extra double)
function faces(h, s, d, extra) { const q = [d[0] - 1, d[1] - 1]; if (d[0] !== d[1] && h.G.pl[s].char === 'monkey') q.push(0.99); h.rng.queue.dice = q.concat(extra || []); }
// seat s (to move, first roll, not in jail unless o.jail) throws the faces d; returns the steps of that commit
function throwAt(h, s, d, o = {}) {
  const { G } = h, n = h.log.length;
  bind(h);
  G.turn = s; G.again = !!o.again; G.doubles = o.doubles || 0; G.visit = null; G.pick = null; G.debt = null; G.roll && delete G.roll;
  G.pl[s].jail = o.jail || 0; G.step = o.jail ? 'jail' : 'roll'; G.pl[s].pos = o.pos === undefined ? 10 : o.pos;
  faces(h, s, d, o.extra);
  h.ctl.apply(s, o.par || o.power !== undefined ? { t: 'roll', par: o.par, power: o.power } : { t: 'roll' });
  return stepsFrom(h, n);
}
// the intents of the dice step that the rules accept == the ones legalActions lists (exactness on copies of G); a refused one leaves no trace
function exactDice(h, s, m) {
  const T = h.T, ids = [...T.SKILLS_WIRED, 'hoathach', 'kimdan'], univ = [{ t: 'go' }, { t: 'roll' }];
  for (const id of ids) { univ.push({ t: 'skill', id }); for (let o = -1; o <= 7; o++) univ.push({ t: 'skill', id, opt: o }); }
  univ.push({ t: 'skill', id: 'thoikhong', target: 1 }, { t: 'skill', id: 'thienco', opt: 1, i: 3 });
  const want = T.legalActions(h.G, s).filter(a => a.t === 'skill' || a.t === 'go').map(key).sort(), got = [];
  T.setTelemetry(null);
  for (const a of univ) {
    const g = JSON.parse(JSON.stringify(h.G)), ct = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }); ct.setG(g);
    const sq = g.seq, bf = snap(g); ct.apply(s, a); ct.stop();
    if (g.seq !== sq) { if (a.t === 'skill' || a.t === 'go') got.push(key(a)); } else if (snap(g) !== bf) fail(`${m}: refused ${key(a)} left a trace`);
  }
  bind(h);
  eq(got.sort(), want, `${m}: exactness`);
  return want.length;
}

const noDihinh = (T, f) => { const w = T.SKILLS_WIRED, back = ['dihinh', 'dieuthu'].map(id => [id, w.indexOf(id)]).filter(x => x[1] >= 0); back.slice().reverse().forEach(x => w.splice(x[1], 1)); try { return f(); } finally { back.forEach(x => w.splice(x[1], 0, x[0])); } }; // S7: Diệu Thủ acts too since S7 // S6: Di Hình acts since S6; these cases need a pick that never acts
for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS, W = `[${board}]`;
  const tours = T.TOURS, N = T.N;

  // ═══ 1. the step opens, one { k: 'dice' } per roll, go continues ═══
  {
    const h = mk(T, { picks: [['thoikhong', 'bequan']] }), P = h.G.pl[0];
    const st = throwAt(h, 0, [1, 2]);
    ok(h.G.step === 'dice' && h.G.turn === 0, `${W} the step did not open`);
    eq(h.G.roll, { d: [1, 2], par: null, power: null, jail: false, stage: 1 }, `${W} G.roll`);
    eq(st, [{ k: 'dice', s: 0, d: [1, 2], dbl: false, par: null }], `${W} the throw is committed alone`);
    ok(P.rolls === 1 && P.pos === 10 && h.G.dice[0] === 1 && h.G.dice[1] === 2, `${W} the throw counted, nothing moved yet`);
    eq(h.T.legalActions(h.G, 0), [{ t: 'go' }, { t: 'skill', id: 'thoikhong' }], `${W} legalActions at the dice step`);
    eq(h.T.legalActions(h.G, 1), [], `${W} legalActions of another seat at the dice step`);
    const n = h.log.length;
    accepts(h, 0, { t: 'go' }, `${W} go`);
    const st2 = stepsFrom(h, n);
    ok(!st2.some(x => x.k === 'dice'), `${W} the continuation wrote a second dice step`);
    ok(moveOf(st2) && moveOf(st2).n === 3 && moveOf(st2).from === 10, `${W} go moves the dice total (${JSON.stringify(moveOf(st2))})`);
    ok(!('roll' in h.G) && h.G.step !== 'dice' && P.rolls === 1, `${W} G.roll is gone after the step`);
    refused(h, 0, { t: 'go' }, `${W} go again`);
    // no usable dice skill: the roll resolves in the same commit, exactly as without skills
    const g = mk(T, { picks: [['nguctrung', 'bequan']] }), s2 = throwAt(g, 0, [1, 2]);
    ok(g.G.step !== 'dice' && !('roll' in g.G) && kinds(s2)[0] === 'dice' && s2.some(x => x.k === 'move'), `${W} no usable dice skill: one commit (${kinds(s2)})`);
    // the same for a seat without any skill, and with skills off the step never exists
    const e = mk(T, { picks: [] }), s3 = throwAt(e, 0, [1, 2]);
    ok(e.G.step !== 'dice' && s3.some(x => x.k === 'move'), `${W} a seat without skills`);
  }
  {
    const h = mk(T, { picks: [['thoikhong', 'bequan']] }); bind(h);
    h.G.turn = 0; h.G.step = 'roll'; h.rng.queue.dice = [0];
    h.ctl.apply(0, { t: 'roll', power: 0.5 });
    eq(h.G.dice, [1, 1], `${W} a throw with power draws one float (queued 0)`);
    eq(h.G.roll && h.G.roll.power, 0.5, `${W} G.roll keeps the throw power`);
    h.rng.queue.dice = [1 - 1e-12];
    accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll with power`);
    eq(h.G.dice, [6, 6], `${W} the reroll uses the same throw power (not the plain faces)`);
    const bad = mk(T, { picks: [['thoikhong', 'bequan']] }); bind(bad); bad.G.turn = 0; bad.rng.queue.dice = [0, 5];
    bad.ctl.apply(0, { t: 'roll', power: 7 });
    eq(bad.G.roll && bad.G.roll.power, null, `${W} an out-of-range power is stored as null`);
  }

  // ═══ 2. Thời Không: reroll, same power, no parity card, P.rolls once, recharges 6 / 3 rounds (P1b) ═══
  {
    const h = mk(T, { picks: [['thoikhong', 'bequan']] }), P = h.G.pl[0], c0 = P.cash;
    throwAt(h, 0, [1, 3], { par: 'even' });
    ok(h.G.step === 'dice' && P.hold.parity === 2 && h.G.roll.par === 'even', `${W} the parity card is spent by the raw throw only`);
    h.rng.queue.dice = [1, 2]; // [2, 3] (odd: no card applies to a reroll)
    const n = h.log.length;
    accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll`);
    const st = stepsFrom(h, n);
    eq(st[0], { k: 'skill', id: 'thoikhong', s: 0, outcome: 'use', d: [2, 3] }, `${W} the reroll is announced as a skill step`);
    ok(P.hold.parity === 2 && P.rolls === 1, `${W} no second parity card, P.rolls counted once (${P.hold.parity}, ${P.rolls})`);
    ok(!st.some(x => x.k === 'dice') && moveOf(st) && moveOf(st).n === 5, `${W} the reroll resolves on its own (nothing else to use): move ${JSON.stringify(moveOf(st))}`);
    ok(h.G.step !== 'dice' && !('roll' in h.G), `${W} the step closed after the last usable skill`);
    ok(h.S.pl[0].used.thoikhong === 1 && h.metrics.filter(e => e.id === 'thoikhong' && e.kind === 'use').length === 1, `${W} one use, one telemetry event`);
    ok(T.stepMs({ k: 'skill', outcome: 'use', d: [2, 3] }) === T.stepMs({ k: 'dice' }), `${W} a reroll lasts as long as a throw`);
    void c0;
    // recharge: the next roll in the same round opens nothing; 6 rounds after the use (round < 20) it opens again
    throwAt(h, 0, [1, 2]);
    ok(h.G.step !== 'dice', `${W} spent: no second reroll before the charge is back`);
    h.G.round += 5; h.S.round = h.G.round; K.tickRound(h.S, h.G.round); throwAt(h, 0, [1, 2]);
    ok(h.G.step !== 'dice', `${W} still spent 5 rounds after the use (6 are needed)`);
    h.G.round += 1; h.S.round = h.G.round; K.tickRound(h.S, h.G.round);
    throwAt(h, 0, [1, 2]);
    ok(h.G.step === 'dice' && listed(h, 0, { t: 'skill', id: 'thoikhong' }), `${W} usable again 6 rounds after the use`);
    // not in Côn Đảo: a jail double does not open it
    const j = mk(T, { picks: [['thoikhong', 'bequan']] });
    throwAt(j, 0, [2, 2], { jail: 1 });
    ok(j.G.step !== 'dice' && j.G.pl[0].jail === 0, `${W} Thời Không alone never opens in Côn Đảo`);
  }

  // ═══ 3. Thiên Cơ: +-delta, never below the minimum move, doubles stay doubles ═══
  {
    const h = mk(T, { picks: [['thienco', 'bequan']] });
    throwAt(h, 0, [1, 2]);
    eq(h.T.legalActions(h.G, 0), [{ t: 'go' }, { t: 'skill', id: 'thienco', opt: 1 }, { t: 'skill', id: 'thienco', opt: -1 }], `${W} Thiên Cơ listed`);
    const n = h.log.length;
    accepts(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} +1`);
    const st = stepsFrom(h, n);
    eq(st[0], { k: 'skill', id: 'thienco', s: 0, outcome: 'use', n: 1 }, `${W} +1 step`);
    ok(moveOf(st).n === 4 && h.G.step !== 'dice', `${W} +1 moves 4 (${JSON.stringify(moveOf(st))})`);
    const m = mk(T, { picks: [['thienco', 'bequan']] }); throwAt(m, 0, [1, 2]); const n2 = m.log.length;
    accepts(m, 0, { t: 'skill', id: 'thienco', opt: -1 }, `${W} -1`);
    ok(moveOf(stepsFrom(m, n2)).n === 2, `${W} -1 moves 2`);
    // minimum move: 2 - 1 = 1 is the floor with the default minMove
    const f = mk(T, { picks: [['thienco', 'bequan']] }); throwAt(f, 0, [1, 1]); const n3 = f.log.length;
    accepts(f, 0, { t: 'skill', id: 'thienco', opt: -1 }, `${W} -1 on a 2`);
    const fs = stepsFrom(f, n3);
    ok(moveOf(fs).n === 1 && f.G.again === true && f.G.doubles === 1, `${W} a double stays a double (n ${moveOf(fs).n}, again ${f.G.again}, doubles ${f.G.doubles})`);
    ok(f.S.pl[0].used.thienco === 1, `${W} Thiên Cơ: 1 per match`);
    throwAt(f, 0, [1, 2]); ok(f.G.step !== 'dice', `${W} Thiên Cơ is used up`);
    // refused shapes leave no trace
    const r = mk(T, { picks: [['thienco', 'bequan']] }); throwAt(r, 0, [3, 4]);
    for (const a of [{ t: 'skill', id: 'thienco' }, { t: 'skill', id: 'thienco', opt: 0 }, { t: 'skill', id: 'thienco', opt: 2 }, { t: 'skill', id: 'thienco', opt: '1' }, { t: 'skill', id: 'thienco', opt: 1, target: 1 }, { t: 'skill', id: 'thienco', opt: 1, i: 5 }])
      refused(r, 0, a, `${W} Thiên Cơ ${key(a)}`);
    // the doubles that cannot move (third double in a row) leave nothing to adjust
    const t = mk(T, { picks: [['thienco', 'bequan']] }); throwAt(t, 0, [4, 4], { doubles: 2, again: true });
    ok(t.G.step !== 'dice' && t.G.pl[0].jail === 1, `${W} third doubles: no step, island`);
  }

  // ═══ 4. Ngục Trung (P5): on ANY double, +0..maxExtra, last. The jailExit mark of the old trigger is retired ═══
  {
    const MX = T.SKILLS.byId.nguctrung.params.maxExtra, OPT = Array.from({ length: MX + 1 }, (_, k) => k), NT = k => ({ t: 'skill', id: 'nguctrung', opt: k });
    // the five ways out of Côn Đảo no longer place a mark: leaving the island is not what the skill reads
    const sites = {
      fee: h => { h.G.pl[0].jail = 2; h.G.step = 'jail'; h.G.turn = 0; h.G.pl[0].cash = 2000; h.ctl.apply(0, { t: 'jailpay' }); },
      card: h => { h.G.pl[0].jail = 2; h.G.step = 'jail'; h.G.turn = 0; h.G.pl[0].hold.jail = 1; h.ctl.apply(0, { t: 'jailcard' }); },
      served: h => { h.G.pl[1].jail = 4; h.G.turn = 0; h.G.step = 'end'; h.ctl.apply(0, { t: 'end' }); },
      amnesty: h => {
        h.G.noEv = false; h.G.ev = null; h.G.pl[0].jail = 2; h.G.turn = h.G.seats.map((x, k) => (x ? k : -1)).reduce((a, b) => Math.max(a, b)); h.G.step = 'end'; h.G.round = T.EVENT_EVERY - 1;
        const pool = T.EVENTS.filter(e => e.id !== h.G.evLast); h.rng.queue.proc = [0, (pool.findIndex(e => e.id === 'amnesty') + 0.5) / pool.length];
        h.ctl.apply(h.G.turn, { t: 'end' });
      },
      doubles: h => { throwAt(h, 0, [2, 2], { jail: 1 }); if (h.G.step === 'dice') h.ctl.apply(0, { t: 'go' }); },
    };
    for (const [name, f] of Object.entries(sites)) {
      const seatOf = name === 'served' ? 1 : 0, h = mk(T, { picks: [['nguctrung', 'bequan'], ['nguctrung', 'bequan']], n: 3 });
      bind(h); f(h);
      ok(h.G.pl[seatOf].jail === 0, `${W} ${name}: the seat left Côn Đảo (jail ${h.G.pl[seatOf].jail})`);
      ok(fxOf(h, seatOf, 'jailExit').length === 0, `${W} ${name}: no jailExit mark any more (${JSON.stringify(h.S.pl[seatOf].fx)})`);
    }
    // leaving Côn Đảo by a way that is not a double opens nothing: the first roll after it is judged on its own dice
    const lv = mk(T, { picks: [['nguctrung', 'bequan']] }); lv.G.pl[0].jail = 1; lv.G.step = 'jail'; lv.G.turn = 0; lv.G.pl[0].cash = 2000; use(lv, 0, { t: 'jailpay' });
    throwAt(lv, 0, [1, 2]); ok(lv.G.step !== 'dice' && !lv.S.pl[0].used.nguctrung, `${W} the roll after paying the fee, no double: nothing to use`);

    // a roll that is not a double never opens the step; a double does, and +0 uses no charge
    let h = mk(T, { picks: [['nguctrung', 'bequan']] });
    throwAt(h, 0, [1, 2]); ok(h.G.step !== 'dice', `${W} no double, no step`);
    h = mk(T, { picks: [['nguctrung', 'bequan']] });
    throwAt(h, 0, [1, 1]);
    ok(h.G.step === 'dice', `${W} a double opens the dice step and waits`);
    eq(h.T.legalActions(h.G, 0).filter(a => a.t === 'skill'), OPT.map(NT), `${W} Ngục Trung offers 0..maxExtra`);
    let n = h.log.length; accepts(h, 0, NT(0), `${W} +0`);
    let st = stepsFrom(h, n);
    ok(moveOf(st).n === 2 && !st.some(x => x.k === 'skill') && !h.S.pl[0].used.nguctrung && h.G.again === true, `${W} +0: moves 2, no skill step, no charge, the double still gives a roll (${kinds(st)})`);
    h = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(h, 0, [1, 1]); n = h.log.length; accepts(h, 0, NT(MX), `${W} +${MX}`);
    st = stepsFrom(h, n);
    eq(st[0], { k: 'skill', id: 'nguctrung', s: 0, outcome: 'use', n: MX }, `${W} +${MX} step`);
    ok(moveOf(st).n === 2 + MX && h.S.pl[0].used.nguctrung === 1 && h.G.again === true, `${W} +${MX}: moves ${2 + MX}, one charge, the extra roll follows`);
    ok(h.metrics.some(e => e.id === 'nguctrung' && e.kind === 'use' && e.value === MX), `${W} telemetry: use with value ${MX}`);
    // go without using it: no charge
    h = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(h, 0, [1, 1]); use(h, 0, { t: 'go' });
    ok(!h.S.pl[0].used.nguctrung && h.G.step !== 'dice', `${W} go: no charge`);
    // the charges of the registry (params.uses): a spent one opens nothing, a double on the extra roll of the same turn is a double like any other
    h = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(h, 0, [1, 1], { doubles: 1, again: true });
    ok(h.G.step === 'dice', `${W} a double on the extra roll of a turn opens the step too`);
    use(h, 0, NT(1)); ok(h.S.pl[0].used.nguctrung === 1, `${W} one charge used`);
    const left = h.T.SKILLS.byId.nguctrung.params.uses - 1;
    throwAt(h, 0, [2, 2]);
    ok(left > 0 ? h.G.step === 'dice' : h.G.step !== 'dice', `${W} ${left} charge(s) left: the next double ${left > 0 ? 'opens' : 'does not open'} the step`);
    // the third double in a row is the island, not a move: nothing to add to
    const t = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(t, 0, [4, 4], { doubles: 2, again: true });
    ok(t.G.pl[0].jail === 1 && t.G.step !== 'dice', `${W} the island instead of a move opens nothing`);
    // a move that is not made with dice rolls (a jump, a bus ride) is not a double and triggers nothing
    const j = mk(T, { picks: [['nguctrung', 'bequan']], n: 3 }); j.G.turn = 0; j.G.step = 'roll';
    const sj = []; bind(j); j.ctl.jumpTo(0, tours[0], sj);
    ok(j.G.step !== 'dice' && !j.S.pl[0].used.nguctrung && fxOf(j, 0, 'jailExit').length === 0, `${W} a jump (Di Hình / Tâm Hữu) is no dice move: no step, no mark`);
    // in Côn Đảo: a double leaves it and is the move, so the skill is usable on that very roll (the roll that leaves the island)
    const dj = mk(T, { picks: [['nguctrung', 'thienco']] });
    throwAt(dj, 0, [2, 2], { jail: 1 });
    ok(dj.G.step === 'dice' && dj.G.roll.jail === true, `${W} a jail double opens the step`);
    eq(dj.T.legalActions(dj.G, 0).filter(a => a.t === 'skill').map(a => a.id + (a.opt === undefined ? '' : ':' + a.opt)), OPT.map(k => 'nguctrung:' + k).concat(['thienco:1', 'thienco:-1']), `${W} jail double: Ngục Trung and Thiên Cơ (pick order)`);
    n = dj.log.length; accepts(dj, 0, NT(MX), `${W} jail double +${MX}`);
    st = stepsFrom(dj, n);
    ok(kinds(st).slice(0, 3).join() === 'skill:nguctrung,free,move' && moveOf(st).n === 4 + MX && dj.G.pl[0].jail === 0 && dj.G.doubles === 1 && dj.G.again === true, `${W} jail double +${MX}: ${kinds(st)} n ${moveOf(st) && moveOf(st).n}`);
    ok(dj.G.step !== 'dice' && dj.G.again === true, `${W} jail double: extra roll to come (${dj.G.step})`);
    // a jail roll that is not a double never opens the step (no move)
    const nd = mk(T, { picks: [['nguctrung', 'thienco']] }); throwAt(nd, 0, [1, 2], { jail: 1 });
    ok(nd.G.step === 'roll' && nd.G.pl[0].jail === 2 && kinds(stepsFrom(nd, 0)).join() === 'dice,stay', `${W} jail, no double: dice and stay only (${kinds(stepsFrom(nd, 0))})`);
    // Thời Không rerolls the dice: the double is judged on the FINAL dice (a double rerolled away loses the step, a reroll into a double gains it)
    const rr = mk(T, { picks: [['thoikhong', 'nguctrung']] }); throwAt(rr, 0, [1, 1]); rr.rng.queue.dice = [2, 3]; // reroll -> [3, 4]
    use(rr, 0, { t: 'skill', id: 'thoikhong' });
    ok(rr.G.step !== 'dice' && !rr.S.pl[0].used.nguctrung, `${W} reroll away from a double: Ngục Trung has nothing to offer`);
    const rg = mk(T, { picks: [['thoikhong', 'nguctrung']] }); throwAt(rg, 0, [1, 2]); rg.rng.queue.dice = [3, 3]; // reroll -> [4, 4]
    ok(rg.G.step === 'dice' && !rg.T.legalActions(rg.G, 0).some(a => a.id === 'nguctrung'), `${W} no double yet: only Thời Không is offered`);
    use(rg, 0, { t: 'skill', id: 'thoikhong' });
    ok(rg.G.step === 'dice' && rg.T.legalActions(rg.G, 0).some(a => a.id === 'nguctrung'), `${W} reroll into a double: Ngục Trung is offered`);
  }

  // ═══ 5. order of the stages and the total ═══
  {
    const MX = T.SKILLS.byId.nguctrung.params.maxExtra, OPT = Array.from({ length: MX + 1 }, (_, k) => k);
    const h = mk(T, { picks: [['thoikhong', 'thienco']] }); give(h, 0, ['thoikhong', 'thienco', 'nguctrung']);
    throwAt(h, 0, [1, 1]);
    eq(h.T.legalActions(h.G, 0).map(a => a.t === 'go' ? 'go' : a.id + (a.opt === undefined ? '' : ':' + a.opt)), ['go', 'thoikhong', 'thienco:1', 'thienco:-1'].concat(OPT.map(k => 'nguctrung:' + k)), `${W} stage 1 lists all three (a double)`);
    h.rng.queue.dice = [2, 2]; // [3, 3]: the reroll is a double again
    accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} stage 1: reroll`);
    ok(h.G.step === 'dice' && h.G.roll.stage === 2 && key(h.G.roll.d) === '[3,3]', `${W} stays at the step after the reroll (${key(h.G.roll)})`);
    refused(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll twice`);
    accepts(h, 0, { t: 'skill', id: 'thienco', opt: -1 }, `${W} stage 2: -1`);
    ok(h.G.roll.stage === 3 && h.G.roll.adj === -1, `${W} stage 3, adj -1 (${key(h.G.roll)})`);
    refused(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll after Thiên Cơ`);
    refused(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} Thiên Cơ twice`);
    eq(h.T.legalActions(h.G, 0).map(a => a.t === 'go' ? 'go' : a.id + ':' + a.opt), ['go'].concat(OPT.map(k => 'nguctrung:' + k)), `${W} stage 3 lists Ngục Trung and go`);
    exactDice(h, 0, `${W} stage 3`);
    const n = h.log.length; accepts(h, 0, { t: 'skill', id: 'nguctrung', opt: MX }, `${W} stage 3: +${MX}`);
    const st = stepsFrom(h, n);
    ok(moveOf(st).n === 6 - 1 + MX && h.G.step !== 'dice', `${W} total = reroll 6, -1, +${MX} = ${5 + MX} (${moveOf(st) && moveOf(st).n})`);
    eq(h.S.pl[0].used, { thoikhong: 1, thienco: 1, nguctrung: 1 }, `${W} each used once`);
    // skipping a stage: Thiên Cơ first closes the reroll for this roll
    const g = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(g, 0, [1, 2]); use(g, 0, { t: 'skill', id: 'thienco', opt: 1 });
    ok(g.G.step !== 'dice' && g.S.pl[0].used.thoikhong === undefined, `${W} Thiên Cơ first: nothing else to use, the roll resolved`);
    const g2 = mk(T, { picks: [['thienco', 'nguctrung']] }); throwAt(g2, 0, [1, 1]); use(g2, 0, { t: 'skill', id: 'thienco', opt: 1 });
    ok(g2.G.step === 'dice' && g2.G.roll.stage === 3, `${W} Thiên Cơ then Ngục Trung`);
    use(g2, 0, { t: 'go' }); ok(g2.G.step !== 'dice', `${W} go closes the step`);
  }

  // ═══ 6. final-dice consequences (design §2.2 "Order facts"): Ngộ Không, doubles, triple, Tay Đua, Vũ Công ═══
  {
    const pick = [['thoikhong', 'bequan']];
    // Ngộ Không's $50 on the FINAL dice only
    let h = mk(T, { picks: pick, chars: { 0: 'monkey' } });
    throwAt(h, 0, [1, 2]); ok(h.G.step === 'dice' && !kinds(stepsFrom(h, 0)).includes('bonus'), `${W} Monkey: no bonus at the throw`);
    h.rng.queue.dice = [1, 1]; let n = h.log.length; accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} Monkey reroll to a double`);
    let st = stepsFrom(h, n);
    eq(st.filter(x => x.k === 'bonus'), [{ k: 'bonus', s: 0, amt: T.MONKEY_PAY }], `${W} Monkey: one $50 for the final double`);
    ok(h.G.doubles === 1 && h.G.again === true, `${W} Monkey: the final double counts (doubles ${h.G.doubles})`);
    h = mk(T, { picks: pick, chars: { 0: 'monkey' } }); throwAt(h, 0, [3, 3]);
    h.rng.queue.dice = [0, 1, 0.99]; n = h.log.length; use(h, 0, { t: 'skill', id: 'thoikhong' }); st = stepsFrom(h, n);
    ok(!st.some(x => x.k === 'bonus') && h.G.doubles === 0 && h.G.again === false, `${W} Monkey: a double rerolled away pays nothing and does not count`);
    // Ngộ Không's extra chance of a double applies to the reroll too
    h = mk(T, { picks: pick, chars: { 0: 'monkey' } }); throwAt(h, 0, [3, 4]);
    h.rng.queue.dice = [0, 1, 0.0]; n = h.log.length; use(h, 0, { t: 'skill', id: 'thoikhong' }); st = stepsFrom(h, n);
    ok(h.G.dice[0] === h.G.dice[1] && st.some(x => x.k === 'bonus'), `${W} Monkey: the reroll can become a double (${key(h.G.dice)})`);
    // triple doubles are decided on the FINAL dice (decided 2026-12-23: Thời Không and Thiên Cơ before every valid roll, the extra rolls too)
    // (a) the third roll of the turn is a double: Thời Không is offered (it may undo the island), Thiên Cơ is not (no move happens)
    h = mk(T, { picks: [['thoikhong', 'thienco']] });
    throwAt(h, 0, [4, 4], { doubles: 2, again: true });
    ok(h.G.step === 'dice' && h.G.roll.stage === 1, `${W} the dice step opens on the third roll`);
    eq(h.T.legalActions(h.G, 0), [{ t: 'go' }, { t: 'skill', id: 'thoikhong' }], `${W} third double: go and Thời Không only (no move to adjust)`);
    refused(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} third double: Thiên Cơ`);
    h.rng.queue.dice = [0, 1]; n = h.log.length; accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} third double: reroll away`);
    ok(h.G.step === 'dice' && h.G.roll.stage === 2 && listed(h, 0, { t: 'skill', id: 'thienco', opt: 1 }), `${W} after the reroll Thiên Cơ is offered (a move happens now)`);
    use(h, 0, { t: 'go' }); st = stepsFrom(h, n);
    ok(!kinds(st).includes('triple') && h.G.pl[0].jail === 0 && moveOf(st).n === 3 && (h.G.doubles === 2 || h.G.turn !== 0) && h.G.again === false, `${W} the reroll avoids the island: ${kinds(st)}, doubles ${h.G.doubles} (the rerolled dice are the only ones counted)`);
    // a reroll that is a double on the third roll still goes to the island, exactly as without skills
    h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [3, 4], { doubles: 2, again: true });
    h.rng.queue.dice = [4, 4]; n = h.log.length; use(h, 0, { t: 'skill', id: 'thoikhong' }); st = stepsFrom(h, n);
    ok(kinds(st).join() === 'skill:thoikhong,triple,island' && h.G.pl[0].jail === 1 && h.G.pl[0].pos === T.ISLAND_POS && h.G.again === false, `${W} a rerolled third double goes to the island (${kinds(st)}); the turn passed`);
    h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [4, 4], { doubles: 2, again: true });
    n = h.log.length; accepts(h, 0, { t: 'go' }, `${W} go on a third double`); st = stepsFrom(h, n);
    ok(kinds(st).join() === 'triple,island' && h.G.pl[0].jail === 1 && h.G.pl[0].pos === T.ISLAND_POS, `${W} go: the third double is the island (${kinds(st)})`);
    // the doubles count follows the FINAL dice: second roll [3,3] rerolled to a non-double does not count, [3,4] rerolled to a double does
    h = mk(T, { picks: [['thoikhong', 'bequan']] }); throwAt(h, 0, [3, 3], { doubles: 1, again: true }); h.rng.queue.dice = [0, 4]; use(h, 0, { t: 'skill', id: 'thoikhong' });
    ok((h.G.doubles === 1 || h.G.turn !== 0) && h.G.again === false, `${W} a double rerolled away does not count (doubles ${h.G.doubles}, turn ${h.G.turn})`);
    h = mk(T, { picks: [['thoikhong', 'bequan']] }); throwAt(h, 0, [3, 4], { doubles: 1, again: true }); h.rng.queue.dice = [1, 1]; use(h, 0, { t: 'skill', id: 'thoikhong' });
    ok(h.G.doubles === 2 && h.G.again === true, `${W} a rerolled double counts (doubles ${h.G.doubles})`);
    // Ngộ Không: the third double is no island; the $50 and the move come after the final dice
    h = mk(T, { picks: pick, chars: { 0: 'monkey' } }); throwAt(h, 0, [4, 4], { doubles: 2, again: true });
    ok(h.G.step === 'dice', `${W} Monkey: the third roll stops at the dice step`);
    n = h.log.length; use(h, 0, { t: 'go' }); st = stepsFrom(h, n);
    ok(kinds(st).includes('bonus') && !kinds(st).includes('triple') && moveOf(st).n === 8, `${W} Monkey: the third double is no island, $50, moves 8 (${kinds(st)})`);
    // Thiên Cơ on the extra roll after a double (a move happens)
    h = mk(T, { picks: [['thienco', 'bequan']] }); throwAt(h, 0, [3, 4], { doubles: 1, again: true });
    ok(h.G.step === 'dice' && listed(h, 0, { t: 'skill', id: 'thienco', opt: 1 }), `${W} Thiên Cơ is offered on the extra roll`);
    n = h.log.length; accepts(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} Thiên Cơ on the extra roll`); ok(moveOf(stepsFrom(h, n)).n === 8, `${W} +1 on the extra roll moves 8`);
    // Ngục Trung (P5): any double, so also the extra roll of a turn; a roll that is not a double offers nothing
    h = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(h, 0, [3, 4], { doubles: 1, again: true });
    ok(h.G.step !== 'dice', `${W} Ngục Trung is not offered on an extra roll that is not a double`);
    h = mk(T, { picks: [['nguctrung', 'bequan']] }); throwAt(h, 0, [3, 3], { doubles: 1, again: true });
    ok(h.G.step === 'dice' && listed(h, 0, { t: 'skill', id: 'nguctrung', opt: 1 }), `${W} Ngục Trung is offered on an extra roll that is a double`);
    const GD = (d) => Object.assign(JSON.parse(JSON.stringify(h.G)), { step: 'dice', roll: { d, stage: 1 } });
    ok(T.windowOpen(GD([3, 4]), 0, 'dice', 'nguctrung') && T.windowOpen(GD([3, 4]), 0, 'dice', 'thoikhong') && T.windowOpen(GD([3, 4]), 0, 'dice', 'thienco'), `${W} windowOpen: the dice group is open on every roll (the double is checked by the operand rule)`);
    // Tay Đua: x2 on the adjusted total
    h = mk(T, { picks: [['thoikhong', 'thienco']], chars: { 0: 'racer' } }); throwAt(h, 0, [1, 2]); h.rng.queue.dice = [2, 3]; use(h, 0, { t: 'skill', id: 'thoikhong' });
    n = h.log.length; use(h, 0, { t: 'skill', id: 'thienco', opt: 1 }); st = stepsFrom(h, n);
    eq(st.filter(x => x.k === 'boost'), [{ k: 'boost', s: 0, n: 16 }], `${W} Racer: (7 + 1) x 2`);
    ok(moveOf(st).n === 16, `${W} Racer moves 16`);
    h = mk(T, { picks: [['thienco', 'nguctrung']], chars: { 0: 'racer' } }); throwAt(h, 0, [3, 3]);
    const MXR = T.SKILLS.byId.nguctrung.params.maxExtra;
    use(h, 0, { t: 'skill', id: 'thienco', opt: -1 }); n = h.log.length; use(h, 0, { t: 'skill', id: 'nguctrung', opt: MXR }); st = stepsFrom(h, n);
    ok(moveOf(st).n === (6 - 1 + MXR) * 2, `${W} Racer: (6 - 1 + ${MXR}) x 2 = ${(5 + MXR) * 2} (${moveOf(st) && moveOf(st).n})`);
    // Vũ Công: the reverse applies to the adjusted total, and P.danced is set at the resolve
    h = mk(T, { picks: [['thoikhong', 'thienco']], chars: { 0: 'dancer' } }); bind(h);
    h.rng.queue.proc = [0]; throwAt(h, 0, [1, 2]);
    ok(h.G.step === 'dice' && !h.G.pl[0].danced, `${W} Dancer: not decided at the throw`);
    h.rng.queue.proc = [0]; h.rng.queue.dice = [2, 3]; use(h, 0, { t: 'skill', id: 'thoikhong' });
    n = h.log.length; use(h, 0, { t: 'skill', id: 'thienco', opt: 1 }); st = stepsFrom(h, n);
    ok(moveOf(st).n === -8 && h.G.pl[0].danced === true && st.some(x => x.k === 'reverse' && x.n === 8), `${W} Dancer: reverse of (7 + 1) (${moveOf(st) && moveOf(st).n})`);
  }

  // ═══ 7. sealed seat, windows, refused intents, exactness ═══
  {
    let h = mk(T, { picks: [['thoikhong', 'thienco']] }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 });
    throwAt(h, 0, [1, 2]); ok(h.G.step !== 'dice', `${W} a sealed seat: no dice step`);
    // sealed after the throw (hand-built): the skills are refused, go works
    h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [1, 2]); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 });
    refused(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} sealed: reroll`); refused(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} sealed: Thiên Cơ`);
    eq(h.T.legalActions(h.G, 0), [{ t: 'go' }], `${W} sealed: only go is listed`);
    accepts(h, 0, { t: 'go' }, `${W} sealed: go`);
    // refused intents at the dice step leave no trace
    h = mk(T, { picks: [['thoikhong', 'thienco'], ['thoikhong', 'nguctrung']] }); throwAt(h, 0, [1, 2]);
    for (const [s, a] of [[1, { t: 'go' }], [1, { t: 'skill', id: 'thoikhong' }], [0, { t: 'roll' }], [0, { t: 'roll', par: 'even' }], [0, { t: 'end' }], [0, { t: 'skill', id: 'bequan' }], [0, { t: 'skill', id: 'nguctrung', opt: 1 }],
      [0, { t: 'skill', id: 'thoikhong', opt: 1 }], [0, { t: 'skill', id: 'thoikhong', target: 1 }], [0, { t: 'skill', id: 'thienco', opt: 3 }], [0, { t: 'skill', id: 'nope' }], [0, { t: 'mortgage', i: 3 }], [0, { t: 'borrow', amt: 500 }]])
      refused(h, s, a, `${W} dice step: ${s} ${key(a)}`);
    exactDice(h, 0, `${W} dice step`);
    // go and dice skills at any other step: refused
    const r = mk(T, { picks: [['thoikhong', 'thienco']] });
    for (const a of [{ t: 'go' }, { t: 'skill', id: 'thoikhong' }, { t: 'skill', id: 'thienco', opt: 1 }]) refused(r, 0, a, `${W} step roll: ${key(a)}`);
    r.G.step = 'jail'; r.G.pl[0].jail = 1; for (const a of [{ t: 'go' }, { t: 'skill', id: 'thienco', opt: 1 }]) refused(r, 0, a, `${W} step jail: ${key(a)}`);
    // auction in progress: closed
    h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [1, 2]); h.G.auc = { i: 3 };
    refused(h, 0, { t: 'go' }, `${W} auction: go`); delete h.G.auc;
    // a state where Thiên Cơ cannot move any more and Thời Không remains: after a double on a third roll nothing opens (OPEN POINT above); here exactness over a few built states
    for (const d of [[1, 2], [3, 3], [6, 6], [1, 1]]) { const e = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(e, 0, d); exactDice(e, 0, `${W} exact ${key(d)}`); }
    const e2 = mk(T, { picks: [['thienco', 'nguctrung']] }); throwAt(e2, 0, [2, 2], { jail: 1 }); exactDice(e2, 0, `${W} exact jail double`);
  }

  // ═══ 8. the built-in computer and AFK pass the step; a decide hook is stopped like a human ═══
  {
    // a seat played by the built-in computer alone is only stopped when its simple rules use a dice skill (S3, tests/tycoon_skills_bot.js); with picks that
    // never act at the dice step its roll resolves in one commit, so a skills game equals the skills-off game
    const b = mk(T, { picks: [['dihinh', 'dieuthu']], type: 'bot' });
    const st = noDihinh(T, () => throwAt(b, 0, [1, 2]));
    ok(b.G.step !== 'dice' && !('roll' in b.G) && st.some(x => x.k === 'move'), `${W} built-in computer: the roll resolves in one commit`);
    // botAct at a hand-built dice step goes on
    const h = mk(T, { picks: [['dihinh', 'dieuthu']], type: 'bot' }); bind(h);
    Object.assign(h.G, { turn: 0, step: 'dice', dice: [1, 2], roll: { d: [1, 2], par: null, power: null, jail: false, stage: 1 } });
    noDihinh(T, () => h.ctl.botAct(0));
    ok(h.G.step !== 'dice' && !('roll' in h.G) && h.log.length && h.log[h.log.length - 1].steps.some(x => x.k === 'move') && !h.S.pl[0].used.thoikhong, `${W} botAct at the dice step: go, no skill to use`);
    // AFK: a human at the dice step times out, the computer continues with go
    const a = mk(T, { picks: [['thoikhong', 'thienco']], timers: true }); bind(a);
    throwAt(a, 0, [1, 2]);
    ok(a.G.step === 'dice', `${W} AFK: the step is open for a human`);
    const live = () => a.timers.filter(t => t.live), afk = live().sort((x, y) => y.ms - x.ms)[0];
    ok(!!afk && afk.ms >= T.AFK_MS, `${W} AFK: a timer waits for the human`);
    afk.fn(); afk.live = false;
    ok(a.G.seats[0].afk === true && a.G.step === 'dice', `${W} AFK: the seat is away, the step still waits`);
    const next = live().sort((x, y) => x.ms - y.ms)[0];
    ok(!!next, `${W} AFK: the computer is scheduled`); bind(a); next.fn();
    ok(a.G.step !== 'dice' && !('roll' in a.G) && a.G.pl[0].pos !== 10 && !a.S.pl[0].used.thoikhong, `${W} AFK: the computer continued with go and used no skill (step ${a.G.step})`);
    // a decide hook (Balance Lab personality): a bot seat stops at the step and the hook is asked; null -> the built-in computer goes on
    let asked = [];
    const d = mk(T, { picks: [['thoikhong', 'thienco']], type: 'bot', timers: true, decide: (G, s, legal) => { asked.push(G.step); return G.step === 'dice' ? { t: 'skill', id: 'thoikhong' } : null; } }); bind(d);
    throwAt(d, 0, [1, 2]);
    ok(d.G.step === 'dice', `${W} decide: a bot seat with a hook stops at the dice step`);
    d.rng.queue.dice = [3, 4]; const drv = d.timers.filter(t => t.live).sort((x, y) => x.ms - y.ms)[0]; bind(d); drv.fn();
    ok(asked.includes('dice') && d.S.pl[0].used.thoikhong === 1, `${W} decide: the hook used the reroll (asked at ${asked})`);
    const d2 = mk(T, { picks: [['thoikhong', 'thienco']], type: 'bot', timers: true, decide: () => null }); bind(d2); throwAt(d2, 0, [1, 2]);
    const drv2 = d2.timers.filter(t => t.live).sort((x, y) => x.ms - y.ms)[0]; bind(d2); drv2.fn();
    ok(d2.G.step !== 'dice' && !d2.S.pl[0].used.thoikhong, `${W} decide: null falls back to the built-in computer, which goes on`);
  }

  // ═══ 9. parameters (no skill number in the engine) ═══
  {
    const T2 = load(board, { skills: { thienco: { params: { delta: 2 } }, nguctrung: { params: { maxExtra: 5 } } } });
    let h = mk(T2, { picks: [['thienco', 'nguctrung']] });
    throwAt(h, 0, [1, 1]);
    eq(h.T.legalActions(h.G, 0).filter(a => a.id === 'nguctrung').map(a => a.opt), [0, 1, 2, 3, 4, 5], `${W} maxExtra 5 widens the offer`);
    let n = h.log.length; use(h, 0, { t: 'skill', id: 'thienco', opt: 1 }); use(h, 0, { t: 'skill', id: 'nguctrung', opt: 5 }); let st = stepsFrom(h, n);
    ok(moveOf(st).n === 2 + 2 + 5, `${W} delta 2 and +5: ${moveOf(st) && moveOf(st).n}`);
    refused(h, 0, { t: 'skill', id: 'nguctrung', opt: 6 }, `${W} opt above maxExtra`);
    h = mk(T2, { picks: [['thienco', 'bequan']] }); throwAt(h, 0, [1, 1]); n = h.log.length; use(h, 0, { t: 'skill', id: 'thienco', opt: -1 }); st = stepsFrom(h, n);
    eq(st[0].n, -1, `${W} delta 2 on a 2: floored at the minimum move 1`);
    const T3 = load(board, { skills: { thienco: { params: { minMove: 4 } } } });
    h = mk(T3, { picks: [['thienco', 'bequan']] }); throwAt(h, 0, [1, 3]); n = h.log.length; use(h, 0, { t: 'skill', id: 'thienco', opt: -1 }); st = stepsFrom(h, n);
    ok(moveOf(st).n === 4 && st[0].n === 0, `${W} minMove 4: -1 on a 4 changes nothing (${moveOf(st) && moveOf(st).n})`);
  }

  // ═══ 10. protocol: only the documented payload fields ═══
  {
    const h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [1, 2]); h.rng.queue.dice = [2, 3]; use(h, 0, { t: 'skill', id: 'thoikhong' }); use(h, 0, { t: 'skill', id: 'thienco', opt: 1 });
    const sk = h.log.flatMap(e => e.steps).filter(x => x.k === 'skill');
    ok(sk.length === 2 && sk.every(x => Object.keys(x).every(k => ALLOWED.includes(k)) && x.outcome === 'use' && !('what' in x) && !('why' in x)), `${W} dice skill steps use only documented fields (${JSON.stringify(sk)})`);
    ok(h.log.every(e => e.type === 'turn'), `${W} every commit of the roll is a turn`);
  }
}

// ═══ 10b. G.roll.adj (decided 2026-12-23): schema { d, par, power, jail, stage, adj? }, lifecycle, every legal order of the stages, no leak ═══
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, hasAdj = G => !!G.roll && 'adj' in G.roll;
  const clean = (h, m) => { ok(!('roll' in h.G) && !JSON.stringify(h.G).includes('"adj"'), `${W} ${m}: G has no roll key and no stray adj`); };
  // initialisation: absent at the throw, absent for a seat without Thiên Cơ, absent after a reroll, present (an integer) only after Thiên Cơ
  {
    const h = mk(T, { picks: [['thoikhong', 'thienco']] });
    throwAt(h, 0, [1, 2]);
    ok(h.G.step === 'dice' && !hasAdj(h.G) && Object.keys(h.G.roll).join() === 'd,par,power,jail,stage', `${W} adj absent at the throw (${Object.keys(h.G.roll)})`);
    h.rng.queue.dice = [2, 3]; use(h, 0, { t: 'skill', id: 'thoikhong' });
    ok(h.G.step === 'dice' && !hasAdj(h.G) && h.G.roll.stage === 2, `${W} adj absent after a reroll`);
    use(h, 0, { t: 'skill', id: 'thienco', opt: -1 });
    clean(h, 'after 10 then 11 (nothing else to use)');
    const g = mk(T, { picks: [['thoikhong', 'nguctrung']] }); throwAt(g, 0, [1, 1]);
    ok(!hasAdj(g.G), `${W} adj absent when the seat has no Thiên Cơ`); use(g, 0, { t: 'skill', id: 'nguctrung', opt: 1 }); clean(g, 'Ngục Trung');
    const k = mk(T, { picks: [['thienco', 'nguctrung']] }); throwAt(k, 0, [1, 1]); use(k, 0, { t: 'skill', id: 'thienco', opt: 1 });
    ok(k.G.step === 'dice' && k.G.roll.adj === 1 && Number.isInteger(k.G.roll.adj) && k.G.roll.stage === 3, `${W} adj present after Thiên Cơ: ${key(k.G.roll)}`);
    // reset: go resolves the roll and deletes the roll with its adj
    use(k, 0, { t: 'go' }); clean(k, 'go after Thiên Cơ');
    // a following roll of the same seat and of another seat never sees the old adj
    const n = mk(T, { picks: [['thienco', 'nguctrung'], ['thoikhong', 'thienco']] });
    throwAt(n, 0, [1, 1]); use(n, 0, { t: 'skill', id: 'thienco', opt: -1 }); ok(n.G.roll.adj === -1, `${W} adj -1`); use(n, 0, { t: 'go' });
    throwAt(n, 0, [3, 3]);
    ok(n.G.step === 'dice' && !hasAdj(n.G) && n.G.roll.stage === 1, `${W} the next roll of the same seat starts clean (${key(n.G.roll)})`);
    throwAt(n, 1, [2, 3]);
    ok(n.G.step === 'dice' && !hasAdj(n.G) && n.G.turn === 1, `${W} the roll of another seat starts clean`);
  }
  // every legal order of the stages: total and what is refused
  {
    const X = T.SKILLS.byId.nguctrung.params.maxExtra; // the first throw is [1, 1] (a double, so that Ngục Trung is on offer), a reroll gives [3, 3]
    const ORD = [['10-11-4', ['thoikhong', 'thienco', 'nguctrung'], 7 + X], ['11-4', ['thienco', 'nguctrung'], 3 + X], ['10-4', ['thoikhong', 'nguctrung'], 6 + X], ['10-11', ['thoikhong', 'thienco'], 7], ['11', ['thienco'], 3], ['4', ['nguctrung'], 2 + X], ['10', ['thoikhong'], 6]];
    const act = { thoikhong: { t: 'skill', id: 'thoikhong' }, thienco: { t: 'skill', id: 'thienco', opt: 1 }, nguctrung: { t: 'skill', id: 'nguctrung', opt: X } };
    for (const [name, order, total] of ORD) {
      const h = mk(T, { picks: [['bequan', 'dinhthan']] }); give(h, 0, order);
      throwAt(h, 0, [1, 1]); const n = h.log.length;
      order.forEach((id, k) => {
        if (id === 'thoikhong') h.rng.queue.dice = [2, 2];
        ok(h.G.step === 'dice', `${W} order ${name}: still waiting before ${id}`);
        accepts(h, 0, act[id], `${W} order ${name}: ${id}`);
      });
      const st = stepsFrom(h, n);
      ok(moveOf(st) && moveOf(st).n === total && h.G.step !== 'dice', `${W} order ${name}: total ${total} (${moveOf(st) && moveOf(st).n}, step ${h.G.step})`);
      clean(h, `order ${name}`);
      eq(Object.keys(h.S.pl[0].used).sort(), order.slice().sort(), `${W} order ${name}: each skill used once`);
    }
    // illegal orders and repeats
    let h = mk(T, { picks: [['bequan', 'dinhthan']] }); give(h, 0, ['thoikhong', 'thienco', 'nguctrung']); throwAt(h, 0, [1, 1]);
    accepts(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} 11 first`);
    refused(h, 0, { t: 'skill', id: 'thienco', opt: -1 }, `${W} Thiên Cơ twice`); refused(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} 10 after 11`);
    ok(h.G.roll.adj === 1, `${W} a refused repeat leaves adj as it was`);
    accepts(h, 0, { t: 'skill', id: 'nguctrung', opt: 0 }, `${W} 4 last`); clean(h, 'after 4');
    h = mk(T, { picks: [['bequan', 'dinhthan']] }); give(h, 0, ['thoikhong', 'thienco', 'nguctrung']); throwAt(h, 0, [1, 1]);
    h.rng.queue.dice = [0, 0]; accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} 10`); refused(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} 10 twice`);
    exactDice(h, 0, `${W} stage 2`);
  }
  // reset by the other paths: a jail double, the turn end, bankruptcy; skills off G unchanged
  {
    const j = mk(T, { picks: [['thienco', 'nguctrung']] }); throwAt(j, 0, [2, 2], { jail: 1 }); use(j, 0, { t: 'skill', id: 'thienco', opt: 1 }); use(j, 0, { t: 'go' });
    ok(j.G.pl[0].jail === 0 && j.G.pl[0].pos !== 10, `${W} jail double with Thiên Cơ moved`); clean(j, 'jail double');
    const t = mk(T, { picks: [['thienco', 'bequan'], ['thienco', 'bequan']] }); throwAt(t, 0, [1, 2]); use(t, 0, { t: 'skill', id: 'thienco', opt: 1 });
    bind(t); const t0 = t.G.turnNo; for (let g = 80; t.G.phase === 'play' && t.G.turnNo === t0 && g-- > 0;) { t.G.seats.forEach(x => { if (x) x.type = 'bot'; }); t.ctl.botAct(t.G.turn); }
    ok(t.G.turnNo !== t0, `${W} the turn ended`); clean(t, 'turn end');
    // bankruptcy right after the move
    const c = T.CITIES[5], b = mk(T, { picks: [['thienco', 'bequan'], ['thoikhong', 'bequan']] });
    b.G.props[c].owner = 1; b.G.props[c].lv = 3; b.G.pl[0].cash = 0;
    throwAt(b, 0, [1, 2], { pos: c - 4 }); use(b, 0, { t: 'skill', id: 'thienco', opt: 1 });
    if (b.G.step === 'debt') use(b, 0, { t: 'bankrupt' });
    ok(b.G.pl[0].out === true, `${W} the seat went bankrupt on the landing`); clean(b, 'bankruptcy');
    throwAt(b, 1, [2, 3]); ok(b.G.step === 'dice' && !hasAdj(b.G), `${W} after a bankruptcy the next seat's roll starts clean`);
  }
  // skills-off G unchanged by the split (keys), and G of a finished skills game carries neither roll nor adj
  {
    const seats = botSeats(T, 3), r = runGame(T, { seed: 5, seats, opts: { mortOn: true } });
    ok(['roll', 'adj', 'skills', 'skillsOn'].every(k => !(k in r.G)) && !JSON.stringify(r.G).includes('"adj"'), `${W} skills off: no roll / skills key in G after a whole game`);
    const sk = botSeats(T, 3); sk.forEach(x => { if (x) x.skills = ['thoikhong', 'thienco']; });
    const r2 = runGame(T, { seed: 5, seats: sk, opts: { mortOn: true, skills: true }, decide: (G, s, legal) => (G.step === 'dice' ? legal.find(a => a.t === 'skill') || { t: 'go' } : null) });
    ok(!('roll' in r2.G) && !JSON.stringify(r2.G).includes('"adj"'), `${W} a finished skills game: no roll key, no adj`);
  }
}

// ═══ 10c. use limits, also across the extra rolls of one turn (decided 2026-12-23) ═══
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`;
  // Thời Không: one charge, across the extra rolls
  let h = mk(T, { picks: [['thoikhong', 'bequan']] });
  throwAt(h, 0, [3, 3]); h.rng.queue.dice = [0, 0]; accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll on the first roll`);
  ok(h.G.again === true && h.G.doubles === 1 && h.G.step !== 'dice', `${W} the rerolled double gives an extra roll`);
  const doubles = h.G.doubles; throwAt(h, 0, [2, 2], { again: true, doubles });
  ok(h.G.step !== 'dice' && h.S.pl[0].used.thoikhong === 1, `${W} Thời Không: no second use on the extra roll of the same lap`);
  h.G.round += 6; h.S.round = h.G.round; K.tickRound(h.S, h.G.round);
  throwAt(h, 0, [2, 2], { again: true, doubles: 1 });
  ok(h.G.step === 'dice', `${W} Thời Không: usable on an extra roll once the charge is back`);
  // used on the second roll, refused on the third
  h = mk(T, { picks: [['thoikhong', 'bequan']] }); throwAt(h, 0, [3, 4], { again: true, doubles: 1 }); h.rng.queue.dice = [1, 1]; accepts(h, 0, { t: 'skill', id: 'thoikhong' }, `${W} reroll on the second roll`);
  throwAt(h, 0, [4, 4], { again: true, doubles: 2 }); ok(h.G.step !== 'dice' && h.G.pl[0].jail === 1, `${W} the third double after a used Thời Không is the island`);
  // Thiên Cơ: 1 per match, also across extra rolls
  h = mk(T, { picks: [['thienco', 'bequan']] });
  throwAt(h, 0, [3, 3]); accepts(h, 0, { t: 'skill', id: 'thienco', opt: 1 }, `${W} Thiên Cơ on the first roll`);
  throwAt(h, 0, [3, 4], { again: true, doubles: 1 }); ok(h.G.step !== 'dice' && h.S.pl[0].used.thienco === 1, `${W} Thiên Cơ used up: nothing opens on the extra roll`);
  h.S.pl[0].laps++; h.G.pl[0].laps++; K.tickLap(h.S, 0, h.G.pl[0].laps); throwAt(h, 0, [3, 4]); ok(h.G.step !== 'dice', `${W} Thiên Cơ is per match: a new lap does not renew it`);
  // Ngục Trung: params.uses charges (recharging); the intents are refused without a trace once used up (a second skill keeps the step open)
  h = mk(T, { picks: [['nguctrung', 'thienco']] }); exhaust(h.S, 0, 'nguctrung'); throwAt(h, 0, [1, 1]);
  ok(h.G.step === 'dice', `${W} the step is open for Thiên Cơ`);
  for (let o = 0; o <= 3; o++) refused(h, 0, { t: 'skill', id: 'nguctrung', opt: o }, `${W} Ngục Trung used up, opt ${o}`);
  exactDice(h, 0, `${W} Ngục Trung used up`);
  // refused intents leave no trace: wrong stage / operands / limits (a snapshot of G and of the log)
  h = mk(T, { picks: [['thoikhong', 'thienco']] }); throwAt(h, 0, [1, 2]); exhaust(h.S, 0, 'thienco'); exhaust(h.S, 0, 'thoikhong');
  ok(h.G.step === 'dice', `${W} (forced open)`);
  for (const a of [{ t: 'skill', id: 'thoikhong' }, { t: 'skill', id: 'thienco', opt: 1 }, { t: 'skill', id: 'thienco', opt: -1 }]) refused(h, 0, a, `${W} limit reached: ${key(a)}`);
  eq(h.T.legalActions(h.G, 0), [{ t: 'go' }], `${W} limits reached: only go`);
}

// ═══ 10d. no-skill behaviour: skills off, skills on with empty picks, skills on with passive picks that do nothing yet all give the skills-off game ═══
for (const board of BOARDS) {
  const T = load(board);
  for (const [seed, n, mode] of [[1, 4, 'solo'], [2, 3, 'solo'], [3, 4, 'team']]) {
    const base = () => botSeats(T, n), opt = { mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined };
    const run = (seats, o, E = T) => { let commits = 0, tolls = 0; const r = runGame(E, { seed, seats, opts: Object.assign({}, opt, o), onMetric: ev => { if (ev.id === 'mailo') tolls++; }, onCommit: () => { commits++; } }); const G = JSON.parse(JSON.stringify(r.G)); delete G.skills; delete G.skillsOn; G.seats.forEach(x => { if (x) { delete x.name; delete x.skills; } }); return { r, commits, tolls, g: JSON.stringify(G) }; };
    const off = run(base(), {}), empty = run(base(), { skills: { picks: 'none' } });
    const picked = base(); picked.forEach(x => { if (x) x.skills = ['dihinh', 'dieuthu']; }); const on = noDihinh(T, () => run(picked, { skills: true }));
    // (random picks are not compared any more: the built-in computer uses skills, S3)
    for (const [name, x] of [['empty picks', empty], ['picks that never act', on]]) {
      ok(x.r.hash === off.r.hash && x.r.turns === off.r.turns && x.commits === off.commits && x.g === off.g && JSON.stringify(x.r.steps) === JSON.stringify(off.r.steps), `${board} ${mode} seed ${seed}: skills on, ${name}, differs from the skills-off game`);
    }
    ok(off.r.phase === 'over', `${board} ${mode} seed ${seed}: the games finished`);
  }
}

// ═══ 11. games: the built-in computer equals the game without skills; random legal seats with dice skills never stall, invariants after every commit ═══
const OUT = ['use', 'effect', 'end', 'blocked'];
for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS;
  {
    // skills on, passive picks, built-in computer: the very same game as without skills (the dice step never stops a seat the computer plays alone)
    for (const seed of [1, 2, 3]) {
      const seats = botSeats(T, 4); seats.forEach(x => { if (x) x.skills = ['dihinh', 'dieuthu']; });
      const on = noDihinh(T, () => runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true } })), off = runGame(T, { seed, seats: botSeats(T, 4), opts: { mortOn: true, aucOn: true, loanOn: true } });
      ok(on.phase === 'over' && on.hash === off.hash && on.turns === off.turns, `${board} built-in computer with passive picks: seed ${seed} differs from the game without skills`);
    }
  }
  const stats = { games: 0, finished: 0, refused: 0, decisions: 0, used: {}, dice: 0, rolls: 0, stops: 0, exits: 0 };
  const play = (seed, mode, n) => {
    const rng = makeRng(`dice/${board}/${mode}/${seed}`), seats = botSeats(T, n), pool = REG.list.map(d => d.id).filter(id => mode === 'team' || !REG.byId[id].teamOnly);
    for (const x of seats) if (x) { const a = DICE[Math.floor(rng.random('p') * 3)]; let b = pool[Math.floor(rng.random('p') * pool.length)]; if (b === a) b = DICE[(DICE.indexOf(a) + 1) % 3]; x.skills = [a, b]; }
    let dice = 0, prevDice = false, refusedHere = 0, r2 = null;
    const decide = (G, s, legal) => {
      stats.decisions++;
      if (!legal.length) { fail(`${board} fuzz: no legal action for seat ${s} at step ${G.step}`); return null; }
      if (G.step === 'dice') { stats.stops++; const sk = legal.filter(a => a.t === 'skill'); if (sk.length && rng.random('use') < 0.7) return sk[Math.floor(rng.random('which') * sk.length)]; return { t: 'go' }; }
      const sk = legal.filter(a => a.t === 'skill');
      if (sk.length && rng.random('use2') < 0.3) return sk[Math.floor(rng.random('which2') * sk.length)];
      const pref = legal.filter(a => ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay'].includes(a.t));
      const pool2 = pref.length && rng.random('mix') < 0.9 ? pref : legal.filter(a => a.t !== 'skill' && a.t !== 'go');
      return pool2[Math.floor(rng.random('choice') * pool2.length)] || legal[0];
    };
    const r = runGame(T, { seed, seats, opts: { mortOn: true, aucOn: true, loanOn: true, skills: true, mode: mode === 'team' ? 'team' : undefined }, decide, onReject: (s, a) => { refusedHere++; fail(`${board} fuzz ${mode} seed ${seed}: refused ${key(a)} at ${r2 && r2.step}`); },
      onCommit: (ev, G) => {
        const S = G.skills, st = ev.steps || [];
        const nd = st.filter(x => x.k === 'dice').length; dice += nd;
        if (prevDice && nd) fail(`${board} fuzz: a second dice step during the dice step`);
        prevDice = G.step === 'dice';
        if (G.step === 'dice' !== !!G.roll) fail(`${board} fuzz: G.step ${G.step} but G.roll ${JSON.stringify(G.roll)}`);
        r2 = G;
        for (const x of st) if (x.k === 'skill') {
          if (!REG.byId[x.id] || !OUT.includes(x.outcome) || Object.keys(x).some(k => !ALLOWED.includes(k) && !(k === 'mode' && (x.id === 'phongtoa' || x.id === 'bequan')) && !(x.id === 'hoanno' && ['amt', 'due', 'creditor', 'how', 'left', 'why', 'i', 'window', 'loan', 'owed', 'mort'].includes(k)))) fail(`${board} fuzz: bad skill step ${JSON.stringify(x)}`);
          if (x.outcome === 'use') stats.used[x.id] = (stats.used[x.id] || 0) + 1;
        }
        S.pl.forEach((P, s) => {
          if (G.pl[s] && P.laps !== G.pl[s].laps) fail(`${board} fuzz: S.laps != P.laps seat ${s}`);
          for (const id of P.ids) if (REG.byId[id].limit.per === 'match' && P.used[id] > REG.byId[id].limit.n) fail(`${board} fuzz: ${id} used ${P.used[id]} times`);
          const ex = P.fx.filter(f => f.id === 'jailExit').length;
          if (ex) fail(`${board} fuzz: jailExit marks ${ex} on seat ${s} (the mark is retired)`);
          stats.exits += ex;
        });
        if (G.step !== 'dice' && 'roll' in G) fail(`${board} fuzz: G.roll outside the dice step`);
        if (G.step === 'dice' && nd && 'adj' in G.roll) fail(`${board} fuzz: adj present right after a throw`);
        if (G.step === 'dice' && 'adj' in G.roll && G.roll.stage !== 3) fail(`${board} fuzz: adj at stage ${G.roll.stage}`);
        if (G.step === 'dice') { const R = G.roll, s = G.turn; if (!(R.stage >= 1 && R.stage <= 3) || R.d[0] !== G.dice[0] || R.d[1] !== G.dice[1] || (R.adj !== undefined && !Number.isInteger(R.adj))) fail(`${board} fuzz: bad G.roll ${JSON.stringify(R)} dice ${JSON.stringify(G.dice)} seat ${s}`); }
      } });
    stats.games++; if (r.phase === 'over') stats.finished++; stats.refused += refusedHere;
    const rolls = r.G.pl.reduce((a, P) => a + (P ? P.rolls : 0), 0);
    stats.dice += dice; stats.rolls += rolls;
    if (dice !== rolls || r.turns !== rolls) fail(`${board} fuzz ${mode} seed ${seed}: ${dice} dice steps, ${r.turns} turns metric, ${rolls} rolls`);
    if (JSON.stringify(JSON.parse(JSON.stringify(r.G))) !== JSON.stringify(r.G)) fail(`${board} fuzz: final G does not survive JSON`);
    return r;
  };
  for (let seed = 1; seed <= 30; seed++) play(seed, 'solo', 2 + (seed % Math.min(4, T.NS - 1)));
  for (let seed = 1; seed <= 10; seed++) play(seed, 'team', 4);
  ok(stats.finished === stats.games, `${board} fuzz: ${stats.finished}/${stats.games} games finished (a stalled seat would end the run unfinished)`);
  ok(stats.refused === 0, `${board} fuzz: ${stats.refused} refused actions`);
  for (const id of DICE) ok(stats.used[id] > 0, `${board} fuzz: ${id} never used (${JSON.stringify(stats.used)})`);
  ok(stats.dice === stats.rolls, `${board} fuzz: ${stats.dice} dice steps for ${stats.rolls} rolls`);
  console.log(`${board}: ${stats.games} games (${stats.finished} finished, ${stats.refused} refused), ${stats.decisions} decisions, ${stats.stops} stops at the dice step, ${stats.dice} dice steps = ${stats.rolls} rolls, uses ${JSON.stringify(stats.used)}`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
