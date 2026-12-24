// Rent, payments, cards and ownership of the optional skills (roadmap S2-F, docs/design/skills-engine-integration.md §1.2 H12 / H13 / H14b / H15 / H16, §2.3, §6, §9.1):
// the rent pipeline (Cửu Cung ward, Lãng Tử, tickets, Tẩu Hỏa), Cửu Chuyển and Tâm Linh after every forced payment (rent, tax, toll, takes, card payments, loan interest,
// the payment of a debt), Thiên Hàng at the two card sites, Nhất Bản through ownershipScan at every owner write, the anti-loop rule (bank money fires no hook), and the life
// cycle of the trap / ward markers (dissolved when the property changes owner, is sold, foreclosed or its owner goes bankrupt, expired by laps, NEVER revived by a buy-back).
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue. Tests named "OPEN POINT" pin a behaviour the design
// does not settle: they are expected to change when the owner decides.
//   node tests/tycoon_skills_rent.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const fs = require('fs'), path = require('path');
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'waived', 'amt', 'ward', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir']; // payload fields of design §3.5

// ── harness (same idea as tests/tycoon_skills_move.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 3, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: true }, o.opts, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [], aucTimers = [];
  const ctl = T.createController({ setTimeout: (fn, ms) => { if (ms === T.AUC_MS + 300) aucTimers.push(fn); return 0; }, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [], aucTimers };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome !== 'blocked' && (!id || x.id === id)); // blocked / locked steps (a sealed passive that did not fire) are checked with the `lk` helper below
const lk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome === 'blocked' && (!id || x.id === id)); // the `blocked` / what 'locked' steps (U2: a passive that did not fire because its holder is sealed)
const eqj = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
// seat s (first roll, not in jail) at square `pos` throws the faces d; returns the steps of that commit
function throwAt(h, s, d, pos) {
  const { G } = h, n = h.log.length;
  bind(h);
  G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.roll && delete G.roll; G.party = null; G.partyGo = false;
  G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = ((pos % h.T.N) + h.T.N) % h.T.N;
  faces(h, d);
  h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));
const place = (h, s, id, i) => { const G = h.G; G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.pl[s].jail = 0; ok(use(h, s, { t: 'skill', id, i }), `placing ${id} on ${i} by ${s}`); };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const c1 = T => T.CITIES.find(i => i >= 8); // a city the tests keep for a second property

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, N = T.N, CITIES = T.CITIES, SQ = T.SQ;
  const P = id => T.SKILLS.byId[id].params;
  const low = load(board, { skills: { kimdan: { params: { minPaymentV0: 0.01 } } } }); // every payment of the tests counts for Cửu Chuyển
  // geometry: a city X six squares ahead of F by dice [2, 4]
  const X = CITIES.find(i => i >= 14 && SQ[i].g >= 2), F = X - 6, D = [2, 4];
  const paySteps = st => st.filter(x => x.k === 'pay' && x.why === 'rent');
  const payOf = st => { const r = paySteps(st); return r.length === 1 ? r[0].amt : null; };

  // ═══ 1. rent pipeline: Cửu Cung ward, Lãng Tử, tickets, Thần Bài, Tẩu Hỏa ═══
  {
    const setup = (o = {}) => { const h = mk(T, Object.assign({ picks: [null, ['cuucung', 'tauhoa'], ['tauhoa', 'cuucung']], chars: { 0: 'fairy', 1: 'boss', 2: 'diva' } }, o)); h.G.pl[0].cash = 3000; return h; };
    const wardIt = h => { own(h, X, 1, 4); h.S.wards[X] = { owner: 1 }; };
    // ENG-4 Sốt Đất: surcharge x (1 + rentUp) first, then the payer's relief (discounts, tickets, Lãng Tử) at only ticketKeep of its strength; the ticket is used as usual
    const rp = P('cuucung').rentUp, keep = P('cuucung').ticketKeep, hotRent = (b, f = 1) => T.r10(b * f * (1 + rp)), r10 = T.r10;
    const hotSteps = st => sk(st, 'cuucung').filter(x => x.outcome === 'effect'), endSteps = st => sk(st, 'cuucung').filter(x => x.outcome === 'end');
    // (a) a hot square: the surcharge, then Cô Tiên at keep strength
    let h = setup(); own(h, X, 1, 4); const base = T.rentBase(h.G, X), disc = T.r10(base * (1 - T.FAIRY_OFF));
    ok(base >= 100 && disc < base, `${W} the test city has a rent of at least 100 (${base})`);
    let st = throwAt(h, 0, D, F); eq(payOf(st), disc, `${W} control: Cô Tiên pays the discounted rent`); eq(sk(st), [], `${W} control: no skill step without a hot mark`);
    h = setup(); wardIt(h); const c0 = h.G.pl[0].cash, want = r10(base * (1 - T.FAIRY_OFF * keep) * (1 + rp)); st = throwAt(h, 0, D, F);
    eq(payOf(st), want, `${W} hot: surcharge on the rent before discounts, Cô Tiên at keep strength`); eq(hotSteps(st).length, 1, `${W} hot: one effect step`);
    eq(hotSteps(st)[0], { k: 'skill', id: 'cuucung', s: 1, outcome: 'effect', what: 'hot', on: 0, i: X, mult: 1 + rp, gain: want - disc, eased: keep < 1 ? ['fairy'] : [] }, `${W} hot: the step`);
    eq(endSteps(st), [{ k: 'skill', id: 'cuucung', s: 1, outcome: 'end', what: 'hot', i: X, why: 'used' }], `${W} hot: the mark ends with the stop (why used)`);
    ok(st.indexOf(hotSteps(st)[0]) < st.indexOf(paySteps(st)[0]), `${W} hot: the effect step comes before the pay step`);
    ok(!h.S.wards[X] && T.rentFor(h.G, X, 0) === disc, `${W} hot: the mark is used up, the next payer pays the plain rent`);
    ok(h.metrics.some(e => e.id === 'cuucung' && e.seat === 1 && e.kind === 'trigger' && e.value === want - disc), `${W} hot: telemetry value = the extra rent`);
    ok(SQ_OK(st), `${W} step vocabulary`); eq(h.G.pl[0].cash, c0 - want, `${W} hot: cash of the payer`);
    // a payer with no discount: the plain surcharge
    h = setup({ chars: { 0: 'boss', 1: 'boss' } }); wardIt(h); st = throwAt(h, 0, D, F);
    eq(payOf(st), hotRent(base), `${W} hot: plain surcharge`); eq(hotSteps(st).map(x => [x.gain, x.eased]), [[hotRent(base) - base, []]], `${W} hot: gain = the surcharge, nothing eased`);
    // a stale entry (the placer no longer owns the square) is not a hot mark
    h = setup(); own(h, X, 1, 4); h.S.wards[X] = { owner: 2 }; st = throwAt(h, 0, D, F); eq(payOf(st), disc, `${W} a stale mark is no mark`);
    // Du Khách on a tour: the half rent is eased by keep
    const tour = T.TOURS[1];
    if (tour !== undefined) {
      const tt = mk(T, { picks: [null, ['cuucung', 'tauhoa'], null], chars: { 0: 'tourist', 1: 'boss' } }); own(tt, tour, 1, 1); const tb = T.rentBase(tt.G, tour);
      eq(T.rentFor(tt.G, tour, 0), T.r10(tb * 0.5), `${W} control: Du Khách pays half`);
      tt.S.wards[tour] = { owner: 1 }; eq(T.rentFor(tt.G, tour, 0), r10(tb * (1 - 0.5 * keep) * (1 + rp)), `${W} hot tour: Du Khách at keep strength after the surcharge`);
    }
    // (b) Lãng Tử: the random number is drawn anyway; on a hot square the free pass only cuts the raised rent by keep
    h = setup({ chars: { 0: 'charmer', 1: 'boss' } }); own(h, X, 1, 4); h.rng.queue.proc = [0, 0.99]; st = throwAt(h, 0, D, F);
    ok(st.some(x => x.k === 'charmFree') && payOf(st) === null && h.rng.queue.proc.length === 1, `${W} control: Lãng Tử free pass`);
    h = setup({ chars: { 0: 'charmer', 1: 'boss' } }); wardIt(h); h.rng.queue.proc = [0, 0.99]; st = throwAt(h, 0, D, F);
    const charmPay = r10(hotRent(base) * (1 - keep));
    ok(h.rng.queue.proc.length === 1, `${W} hot: Lãng Tử draws its random number once`);
    if (keep < 1) { ok(!st.some(x => x.k === 'charmFree') && payOf(st) === charmPay, `${W} hot: Lãng Tử works at keep strength (${payOf(st)} vs ${charmPay})`); eq(hotSteps(st).map(x => [x.eased, x.gain]), [[['charm'], charmPay]], `${W} hot: step eased charm, gain = what was paid (a free pass would have cost nothing)`); }
    else ok(st.some(x => x.k === 'charmFree') && hotSteps(st)[0].gain === 0, `${W} hot, keep 1: the free pass is a free pass`);
    ok(h.metrics.some(e => e.id === 'cuucung' && e.value === (keep < 1 ? charmPay : 0)), `${W} hot: telemetry of the Lãng Tử case`);
    // (c) tickets: used as usual, at keep strength
    for (const kind of ['free', 'half']) {
      h = setup({ chars: { 0: 'boss', 1: 'boss' } }); own(h, X, 1, 4); h.G.pl[0].hold[kind] = 1; st = throwAt(h, 0, D, F);
      ok(h.G.pl[0].hold[kind] === 0 && st.some(x => x.k === (kind === 'free' ? 'useFree' : 'useHalf')), `${W} control: the ${kind} ticket is used`);
      h = setup({ chars: { 0: 'boss', 1: 'boss' } }); wardIt(h); h.G.pl[0].hold[kind] = 1; st = throwAt(h, 0, D, F);
      const raised = hotRent(base), pay = kind === 'free' ? r10(raised * (1 - keep)) : r10(raised * (1 - 0.5 * keep)), plainTicket = kind === 'free' ? 0 : r10(base / 2);
      ok(h.G.pl[0].hold[kind] === 0 && st.some(x => x.k === (kind === 'free' ? 'useFree' : 'useHalf')), `${W} hot: the ${kind} ticket is used up`);
      eq(paySteps(st).length ? payOf(st) : 0, pay, `${W} hot: the ${kind} ticket cuts the raised rent by keep x ${kind === 'free' ? 100 : 50}%`);
      eq(hotSteps(st).map(x => [x.eased, x.gain]), [[keep < 1 ? [kind] : [], Math.max(0, pay - plainTicket)]], `${W} hot: the step names the eased ticket (${kind}) and the extra paid`);
      ok(h.metrics.some(e => e.id === 'cuucung' && e.value === Math.max(0, pay - plainTicket)), `${W} hot: telemetry value (${kind})`);
    }
    // a payer who cannot pay: the (eased) ticket is used, the rest goes to debt
    h = setup({ chars: { 0: 'boss', 1: 'boss' } }); wardIt(h); h.G.pl[0].hold.free = 1; h.G.pl[0].cash = 50; own(h, c1(T), 0, 3); st = throwAt(h, 0, D, F);
    ok(h.G.pl[0].hold.free === 0 && (keep < 1 ? h.G.step === 'debt' && h.G.debt.amt === r10(hotRent(base) * (1 - keep)) : true), `${W} hot: an eased ticket is used, the rest of the rent goes to debt (${h.G.debt && h.G.debt.amt})`);
    // (d) Thần Bài (owner side) still doubles the raised rent
    h = setup({ chars: { 0: 'fairy', 1: 'gambler' } }); wardIt(h); h.rng.queue.proc = [0]; st = throwAt(h, 0, D, F);
    eq(payOf(st), r10(r10(base * (1 - T.FAIRY_OFF * keep) * (1 + rp)) * 2), `${W} hot + Thần Bài: the owner multiplier applies to the raised rent`);
    // no relief at all: the surcharge is exact (also with ticketKeep 0 the pre-ENG-4 ward ignores every relief, the surcharge is the only change)
    { const T0 = load(board, { skills: { cuucung: { params: { ticketKeep: 0 } } } }), h0 = mk(T0, { picks: [null, ['cuucung', 'tauhoa'], null], chars: { 0: 'fairy', 1: 'boss' } }); h0.G.pl[0].cash = 3000; own(h0, X, 1, 4); h0.S.wards[X] = { owner: 1 }; h0.G.pl[0].hold.free = 1;
      const st0 = throwAt(h0, 0, D, F), b0 = T0.rentBase(h0.G, X); eq(payOf(st0), T0.r10(b0 * (1 + rp)), `${W} ticketKeep 0: fairy and tickets ignored, only the surcharge`); ok(h0.G.pl[0].hold.free === 0 && st0.some(x => x.k === 'useFree' && x.paid === payOf(st0)), `${W} ticketKeep 0: the ticket is still used up (it gives no relief)`); }
    { const T1 = load(board, { skills: { cuucung: { params: { ticketKeep: 1 } } } }), h1 = mk(T1, { picks: [null, ['cuucung', 'tauhoa'], null], chars: { 0: 'boss', 1: 'boss' } }); h1.G.pl[0].cash = 3000; own(h1, X, 1, 4); h1.S.wards[X] = { owner: 1 }; h1.G.pl[0].hold.free = 1;
      const st1 = throwAt(h1, 0, D, F); ok(h1.G.pl[0].hold.free === 0 && st1.some(x => x.k === 'useFree') && !st1.some(x => x.k === 'pay' && x.why === 'rent') && hotSteps(st1)[0].gain === 0 && hotSteps(st1)[0].eased.length === 0, `${W} ticketKeep 1: a free ticket is a free ticket, the mark is still used up (gain 0)`); ok(!h1.S.wards[X], `${W} ticketKeep 1: mark consumed`); }
    // (e) Tẩu Hỏa: x1.2 after Thần Bài, mark used up when the rent is charged
    const up = (hh, by = 2) => mark(hh, 0, { id: 'rentUp', by, x: P('tauhoa').rentMult });
    h = setup({ chars: { 0: 'boss', 1: 'gambler', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.rng.queue.proc = [0]; st = throwAt(h, 0, D, F);
    eq(payOf(st), T.r10(base * 2 * 1.2), `${W} Tẩu Hỏa x1.2 after Thần Bài`); eq(fxOf(h, 0, 'rentUp').length, 0, `${W} Tẩu Hỏa: the mark is used up`);
    eq(sk(st, 'tauhoa'), [{ k: 'skill', id: 'tauhoa', s: 2, outcome: 'effect', what: 'rentUp', on: 0, i: X }], `${W} Tẩu Hỏa: the step`);
    ok(h.metrics.some(e => e.id === 'tauhoa' && e.seat === 2 && e.kind === 'trigger' && e.value === T.r10(base * 2 * 1.2) - base * 2), `${W} Tẩu Hỏa: telemetry value = the extra rent`);
    ok(st.indexOf(sk(st, 'tauhoa')[0]) < st.indexOf(paySteps(st)[0]), `${W} Tẩu Hỏa: the effect step comes before the pay step`);
    eq(paySteps(st).length, 1, `${W} rent charged exactly once`);
    // the multiplied rent feeds the tickets: a half ticket halves the multiplied rent
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.G.pl[0].hold.half = 1; st = throwAt(h, 0, D, F);
    eq(payOf(st), T.r10(T.r10(base * 1.2) / 2), `${W} Tẩu Hỏa then the half ticket`); eq(fxOf(h, 0, 'rentUp').length, 0, `${W} Tẩu Hỏa + half ticket: used up (rent charged)`);
    // not used up: a free ticket, a Lãng Tử free pass, a rent of 0 (Q11: it does not use up the free pass either)
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.G.pl[0].hold.free = 1; st = throwAt(h, 0, D, F);
    ok(st.some(x => x.k === 'useFree') && fxOf(h, 0, 'rentUp').length === 1 && sk(st, 'tauhoa').length === 0 && paySteps(st).length === 0, `${W} Tẩu Hỏa kept: free ticket`);
    h = setup({ chars: { 0: 'charmer', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.rng.queue.proc = [0]; st = throwAt(h, 0, D, F);
    ok(st.some(x => x.k === 'charmFree') && fxOf(h, 0, 'rentUp').length === 1, `${W} Tẩu Hỏa kept: Lãng Tử free pass (Q11)`);
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.G.props[X].plague = 999; h.G.turnNo = 1; st = throwAt(h, 0, D, F);
    ok(st.some(x => x.k === 'norent') && fxOf(h, 0, 'rentUp').length === 1, `${W} Tẩu Hỏa kept: rent 0`);
    // on a hot square: surcharge, Tẩu Hỏa x1.2, then the ticket at keep strength (used up); the Tẩu Hỏa mark is used up because the rent is charged
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); wardIt(h); up(h); h.G.pl[0].hold.free = 1; st = throwAt(h, 0, D, F);
    eq(payOf(st), keep < 1 ? r10(r10(hotRent(base) * 1.2) * (1 - keep)) : null, `${W} hot + Tẩu Hỏa: surcharge, x1.2, then the eased ticket`); ok(h.G.pl[0].hold.free === 0 && fxOf(h, 0, 'rentUp').length === (keep < 1 ? 0 : 1), `${W} hot + Tẩu Hỏa: ticket used, mark used up when the rent is charged`);
    // Tẩu Hỏa is for rent only: a tax payment keeps the mark
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); up(h); st = throwAt(h, 0, [1, 3], T.TAX_POS - 4);
    ok(st.some(x => x.k === 'pay' && x.why === 'tax') && fxOf(h, 0, 'rentUp').length === 1, `${W} Tẩu Hỏa is not used up by a tax`);
    // the mark is used up when the rent goes to debt; the debt is the multiplied rent
    h = setup({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); up(h); h.G.pl[0].cash = 50; own(h, c1(T), 0, 3); st = throwAt(h, 0, D, F);
    ok(h.G.step === 'debt' && h.G.debt.amt === T.r10(base * 1.2) && fxOf(h, 0, 'rentUp').length === 0, `${W} Tẩu Hỏa + debt: used up when the rent is charged (${h.G.debt && h.G.debt.amt})`);
    // a teammate's property: no rent, no ward effect
    const tm = mk(T, { n: 4, mode: 'team', picks: [null, ['cuucung', 'tauhoa'], null, null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss', 3: 'boss' } }); own(tm, X, 2, 4); tm.S.wards[X] = { owner: 2, until: 99 };
    st = throwAt(tm, 0, D, F); ok(st.some(x => x.k === 'norent' && x.ally) && sk(st, 'cuucung').length === 0, `${W} no rent, no ward effect, for a teammate's property`);
    // owner question 2026-12-24: whose land raises the rent? The mark of Tẩu Hỏa is on ONE foe (the target) and covers the next rent he pays to ANY owner not on his team: the user, or a third player (the cases above: the user is seat 2, the owner of X is seat 1); a teammate's land has no rent so the mark is kept
    mark(tm, 0, { id: 'rentUp', by: 1, x: P('tauhoa').rentMult }); tm.G.pl[0].cash = 3000; st = throwAt(tm, 0, D, F);
    ok(st.some(x => x.k === 'norent' && x.ally) && fxOf(tm, 0, 'rentUp').length === 1 && sk(st, 'tauhoa').length === 0, `${W} Tẩu Hỏa kept on a teammate's property (no rent there)`);
  }

  // ═══ 2. Cửu Chuyển and Tâm Linh after every forced payment; anti-loop ═══
  {
    const hi = () => mk(T, { picks: [['kimdan', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } });
    const lm = CITIES.filter(i => SQ[i].base >= 300)[0], f2 = lm - 6; // a Landmark of this city rents far above 10 % of V0
    let h = hi(); own(h, lm, 1, 5); const rent = T.rentBase(h.G, lm), v0 = h.S.v0, refund = K.share(rent, P('kimdan').refundRate, 10);
    ok(rent >= P('kimdan').minPaymentV0 * v0, `${W} the test rent counts for Cửu Chuyển (${rent} of ${v0})`);
    h.G.pl[0].cash = 4000; let c = h.G.pl.map(p => (p ? p.cash : null)), st = throwAt(h, 0, D, f2);
    eq(payOf(st), rent, `${W} rent paid`); eq(sk(st, 'kimdan'), [{ k: 'skill', id: 'kimdan', s: 0, outcome: 'effect', what: 'refund', money: [[0, refund]] }], `${W} Cửu Chuyển: the refund step (30 %, r10)`);
    eq(h.G.pl.slice(0, 2).map(p => p.cash), [c[0] - rent + refund, c[1] + rent], `${W} cash: payer -rent +refund, owner +rent`);
    ok(st.indexOf(sk(st, 'kimdan')[0]) === st.indexOf(paySteps(st)[0]) + 1, `${W} the refund is right after the pay step`);
    eq(h.S.pl[0].used.kimdan, 1, `${W} one use spent`); ok(h.metrics.some(e => e.id === 'kimdan' && e.seat === 0 && e.kind === 'trigger' && e.value === refund), `${W} telemetry`); ok(SQ_OK(st), `${W} vocabulary`);
    // two uses per match, the third rent is not refunded
    for (let k = 0; k < 2; k++) { h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, f2); eq(sk(st, 'kimdan').length, k === 0 ? 1 : 0, `${W} payment ${k + 2}: ${k === 0 ? 'refunded' : 'no more uses'}`); }
    // below 10 % of V0: nothing happens and no use is spent
    h = hi(); own(h, X, 1, 1); h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, F);
    ok(payOf(st) < P('kimdan').minPaymentV0 * h.S.v0 && sk(st).length === 0 && !h.S.pl[0].used.kimdan, `${W} a small payment (${payOf(st)}) fires nothing and spends nothing`);
    // sealed: nothing, and the use is kept
    h = hi(); own(h, lm, 1, 5); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, f2);
    ok(sk(st, 'kimdan').length === 0 && !h.S.pl[0].used.kimdan, `${W} a sealed payer is not refunded, nothing spent`);
    eq(lk(st), [{ k: 'skill', id: 'kimdan', s: 0, outcome: 'blocked', what: 'locked', by: 1 }], `${W} a sealed payer: one locked step (Cửu Chuyển would have fired), no spam`);
    ok(!h.metrics.some(e => e.kind === 'blocked'), `${W} the locked step has no telemetry`);
    // a free ticket: no payment, no hook
    h = hi(); own(h, lm, 1, 5); h.G.pl[0].hold.free = 1; h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, f2); ok(sk(st).length === 0 && !h.S.pl[0].used.kimdan, `${W} a free ticket is no payment`);
    // team: Tâm Linh of the RECEIVER pays the receiver's teammate; anti-loop
    const tm = (o = {}) => mk(T, Object.assign({ n: 4, mode: 'team', picks: [['kimdan', 'bequan'], ['tamlinh', 'kimdan'], ['kimdan', 'tamlinh'], ['tamlinh', 'bequan']], chars: { 0: 'boss', 1: 'boss', 2: 'boss', 3: 'boss' } }, o));
    h = tm(); own(h, lm, 1, 5); h.G.pl[0].cash = 4000; c = h.G.pl.map(p => (p ? p.cash : null)); const mate = T.mateOf(h.G, 1), share = K.share(rent, P('tamlinh').shareRate, 10);
    st = throwAt(h, 0, D, f2);
    eq(sk(st, 'tamlinh'), [{ k: 'skill', id: 'tamlinh', s: 1, outcome: 'effect', what: 'share', on: mate, money: [[mate, share]] }], `${W} Tâm Linh: the share step (5 %, r10, to the owner's teammate ${mate})`);
    eq(h.G.pl.map(p => (p ? p.cash : null)), c.map((x, k) => (x === null ? null : x + (k === 0 ? -rent + refund : 0) + (k === 1 ? rent : 0) + (k === mate ? share : 0))), `${W} cash after refund and share`);
    eq(sk(st).map(x => x.id), ['kimdan', 'tamlinh'], `${W} order: Cửu Chuyển, then Tâm Linh`);
    eq([h.S.pl[0].used.kimdan, h.S.pl[1].used.kimdan, h.S.pl[mate].used.kimdan], [1, undefined, undefined], `${W} anti-loop: the share does not spend the teammate's Cửu Chuyển, the refund does not fire Tâm Linh`);
    ok(h.metrics.filter(e => e.kind === 'trigger').length === 2 && sk(st).length === 2, `${W} anti-loop: exactly two skill steps, refund and share, nothing else`);
    // the teammate of the PAYER does not get a share: the holder is the receiver
    h = tm({ picks: [['kimdan', 'bequan'], ['bequan', 'cankhon'], ['tamlinh', 'bequan'], null] }); own(h, lm, 1, 5); h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, f2);
    eq(sk(st, 'tamlinh').length, 0, `${W} Tâm Linh of another seat does not fire`);
    h = tm(); own(h, lm, 1, 5); h.G.pl[T.mateOf(h.G, 1)].out = true; h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, f2); eq(sk(st, 'tamlinh').length, 0, `${W} no share when the teammate is out`);
    // a toll counts for Cửu Chuyển (on the amount paid), fires no Tâm Linh
    h = mk(low, { n: 4, mode: 'team', picks: [['kimdan', 'bequan'], ['tamlinh', 'mailo'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss', 3: 'boss' } });
    const pass = [1, 2, 3, 4, 5].map(k => F + k).filter(q => CITIES.includes(q % N));
    own(h, pass[0], 1, 5); h.G.pl[0].cash = 4000; st = throwAt(h, 0, D, F);
    const toll = sk(st, 'mailo')[0], tollAmt = toll ? toll.money[1][1] : 0;
    ok(!!toll && sk(st, 'kimdan').length === 1 && sk(st, 'tamlinh').length === 0, `${W} toll: Cửu Chuyển yes, Tâm Linh no (${JSON.stringify(sk(st).map(x => x.id))})`);
    eq(sk(st, 'kimdan')[0].money, [[0, K.share(tollAmt, P('kimdan').refundRate, 10)]], `${W} toll: the refund is on the amount actually paid`);
    ok(st.indexOf(toll) < st.indexOf(sk(st, 'kimdan')[0]), `${W} toll: the refund after the toll step`);
    // tax: payer refund; the bank is the receiver
    h = mk(low, { picks: [['kimdan', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); st = throwAt(h, 0, [1, 3], T.TAX_POS - 4);
    const tx = st.find(x => x.k === 'pay' && x.why === 'tax');
    ok(tx && sk(st, 'kimdan').length === 1 && sk(st, 'kimdan')[0].money[0][1] === K.share(tx.amt, P('kimdan').refundRate, 10), `${W} tax: Cửu Chuyển refunds the payer`);
    // the payment of a debt (doPayDebt) goes through the same hook: rent debt (owner's Tâm Linh) and tax debt
    h = tm(); own(h, lm, 1, 5); h.G.pl[0].cash = rent - 10; own(h, c1(T), 0, 3); st = throwAt(h, 0, D, f2);
    ok(h.G.step === 'debt' && sk(st).length === 0, `${W} debt: the rent is not paid yet, no hook`);
    h.G.pl[0].cash = rent + 100; const n1 = h.log.length; ok(use(h, 0, { t: 'pay' }), `${W} debt paid`); st = stepsFrom(h, n1);
    eq(sk(st).map(x => x.id), ['kimdan', 'tamlinh'], `${W} doPayDebt: Cửu Chuyển then Tâm Linh`);
    h = mk(low, { picks: [['kimdan', 'bequan'], null, null] }); h.G.pl[0].cash = 10; own(h, c1(T), 0, 3); st = throwAt(h, 0, [1, 3], T.TAX_POS - 4);
    if (h.G.step === 'debt') { h.G.pl[0].cash = h.G.debt.amt + 50; const n2 = h.log.length; use(h, 0, { t: 'pay' }); eq(sk(stepsFrom(h, n2), 'kimdan').length, 1, `${W} doPayDebt (tax): Cửu Chuyển`); }
    else ok(false, `${W} the tax debt was not reached`);
  }

  // ═══ 3. direct takes and card payments (H14b), Thiên Hàng (H15), loan interest ═══
  {
    const cardAt = (h, s, card) => { const CH = SQ.findIndex(q => q.t === 'chance'); h.G.deck = Array.from({ length: T.CARDS.length }, (_, k) => (k + card) % T.CARDS.length); h.G.deckPos = 0; return throwAt(h, s, [1, 2], CH - 3); };
    const POT = T.CARDS.findIndex(c => c.a.pot), BDAY = T.CARDS.findIndex(c => c.a.fn === 'bday'), TREAT = T.CARDS.findIndex(c => c.a.fn === 'treat');
    const kd = (s, st) => sk(st, 'kimdan').filter(x => x.s === s && x.what === 'refund');
    const wf = N - 4;
    let h = mk(low, { picks: [['thienhang', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan']], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }), c0 = h.G.pl[0].cash, st = cardAt(h, 0, BDAY);
    const gifts = st.filter(x => x.k === 'gift'), sum = gifts.reduce((t, x) => t + x.amt, 0);
    ok(gifts.length === 2 && kd(1, st).length === 1 && kd(2, st).length === 1, `${W} Sinh nhật: both foes refunded (${gifts.length})`);
    const bonus = K.share(sum, P('thienhang').bonusRate, 10);
    eq(sk(st, 'thienhang'), [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'bonus', src: 'card', from: 'bday', base: sum, bonus, money: [[0, bonus]] }], `${W} Thiên Hàng: +50 % of what was received`);
    ok(st.indexOf(sk(st, 'thienhang')[0]) > st.indexOf(gifts[gifts.length - 1]), `${W} Thiên Hàng: after the card's own steps`);
    eq(h.G.pl[0].cash, c0 + sum + bonus, `${W} cash of the receiver`); eq(h.S.pl[0].used.thienhang, 1, `${W} one use`);
    st = cardAt(h, 0, BDAY); eq(sk(st, 'thienhang').length, 0, `${W} Thiên Hàng: once per lap`);
    h.G.pl[0].laps = 1; h.S.pl[0].laps = 1; st = cardAt(h, 0, BDAY); eq(sk(st, 'thienhang').length, 1, `${W} Thiên Hàng: again in the next lap`);
    h = mk(low, { picks: [['thienhang', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); h.G.pot = 1000; st = cardAt(h, 0, POT);
    eq(sk(st, 'thienhang')[0].money, [[0, 500]], `${W} Thiên Hàng on the Quỹ Thuế pot`); ok(st.some(x => x.k === 'pot' && x.amt === 1000), `${W} the pot step`);
    h.G.pot = 0; h.S.pl[0].lapUsed = {}; h.S.pl[0].used = {}; delete h.S.pl[0].rc; st = cardAt(h, 0, POT); eq(sk(st).length, 0, `${W} an empty pot gives nothing and spends nothing`);
    h = mk(low, { picks: [['thienhang', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); h.G.pot = 1000; st = cardAt(h, 0, POT);
    ok(sk(st).length === 0 && !h.S.pl[0].used.thienhang, `${W} a sealed seat gets no bonus`);
    eq(lk(st), [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'blocked', what: 'locked', by: 1 }], `${W} a sealed seat: one locked step for the card bonus`);
    // sealed AND used up (second Quỹ Thuế card of the lap): used up says nothing, no locked step
    h = mk(low, { picks: [['thienhang', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); h.G.pot = 1000; st = cardAt(h, 0, POT);
    eq(sk(st, 'thienhang').length, 1, `${W} (precondition: the first card pays the bonus)`);
    mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); h.G.pot = 1000; st = cardAt(h, 0, POT);
    eq([sk(st).length, lk(st).length], [0, 0], `${W} sealed and used up for the lap: no locked step`);
    // base / bonus / src of the Quỹ Thuế bonus
    h = mk(low, { picks: [['thienhang', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); h.G.pot = 1000; st = cardAt(h, 0, POT);
    eq(sk(st, 'thienhang'), [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'bonus', src: 'card', from: 'pot', base: 1000, bonus: 500, money: [[0, 500]] }], `${W} Thiên Hàng on the pot: src card, from pot, base 1000, bonus 500`);
    // Bao cả bàn: one aggregated payment for the card (refund on the total); no Thiên Hàng (paying, not receiving)
    h = mk(low, { picks: [['kimdan', 'thienhang'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); st = cardAt(h, 0, TREAT);
    const tg = st.filter(x => x.k === 'gift'), total = tg.reduce((t, x) => t + x.amt, 0);
    eq(kd(0, st).map(x => x.money), [[[0, K.share(total, P('kimdan').refundRate, 10)]]], `${W} Bao cả bàn: ONE refund on the total ${total}`); eq(sk(st, 'thienhang').length, 0, `${W} Bao cả bàn: no Thiên Hàng`);
    // takes: Kẻ Cướp (rob), Người Bảo Hiểm (premium), Hiệp Đạo (robin), Kiến Trúc Sư (pull), Luật Sư (fine)
    h = mk(low, { picks: [null, ['kimdan', 'bequan'], null], chars: { 0: 'robber', 1: 'boss', 2: 'boss' } }); h.G.pl[0].cash = 3000; h.G.pl[1].pos = F + 6; own(h, F + 6, -1, 0);
    st = throwAt(h, 0, D, F); const rb = st.find(x => x.k === 'rob');
    ok(rb && rb.v === 1 && kd(1, st).length === 1 && kd(1, st)[0].money[0][1] === K.share(rb.amt, P('kimdan').refundRate, 10), `${W} rob: the victim is refunded ${rb && rb.amt}`);
    ok(rb && st.indexOf(kd(1, st)[0]) > st.indexOf(rb), `${W} rob: refund after the rob step`);
    h = mk(low, { picks: [null, ['kimdan', 'bequan'], ['kimdan', 'bequan']], chars: { 0: 'insurer', 1: 'boss', 2: 'boss' } });
    st = throwAt(h, 0, [1, 4], wf); const pm = st.find(x => x.k === 'premium');
    ok(pm && pm.from.length === 2 && kd(1, st).length === 1 && kd(2, st).length === 1, `${W} premium: each payer is refunded`);
    ok(pm && st.indexOf(kd(1, st)[0]) > st.indexOf(pm), `${W} premium: refunds after the premium step`);
    h = mk(low, { picks: [null, ['kimdan', 'bequan'], null], chars: { 0: 'robin', 1: 'boss', 2: 'boss' } }); h.G.pl[1].cash = 4000; h.G.pl[0].cash = 500; st = throwAt(h, 0, [1, 4], wf);
    ok(st.some(x => x.k === 'rob' && x.robin) && kd(1, st).length === 1, `${W} Hiệp Đạo: the victim is refunded`);
    h = mk(low, { picks: [null, ['kimdan', 'bequan'], null], chars: { 0: 'architect', 1: 'boss', 2: 'boss' } }); own(h, X, 0, 4); h.G.pl[0].cash = 4000; h.G.pl[1].pos = X + 1; h.G.pl[1].cash = 3000;
    h.G.pl[0].laps = 1; h.G.turn = 0; h.G.step = 'visit'; h.G.visit = { i: X, mode: 'upgrade' }; h.G.pl[0].pos = X; const n5 = h.log.length; use(h, 0, { t: 'buy', lv: 5 }); st = stepsFrom(h, n5);
    ok(st.some(x => x.k === 'pull' && x.v === 1 && x.amt > 0) && kd(1, st).length === 1, `${W} Kiến Trúc Sư pull: the victim is refunded (${JSON.stringify(st.map(x => x.k))})`);
    h = mk(low, { picks: [['kimdan', 'bequan'], null, null], chars: { 0: 'boss', 1: 'lawyer', 2: 'boss' } }); own(h, X, 1, 2); h.G.pl[0].cash = 2000; h.G.turn = 0; h.G.step = 'pick';
    h.G.pick = { kind: 'forceSell', opts: [X], optional: false, data: null }; const n6 = h.log.length; h.ctl.doPick(0, X); st = stepsFrom(h, n6);
    ok(st.some(x => x.k === 'lawyer' && x.amt > 0) && kd(0, st).length === 1, `${W} Luật Sư fine: the payer is refunded`);
    // Tàng Hình: an invisible payer is not fined by the Luật Sư (no payment, so no refund); a zen mark off its holder's own turn protects nothing
    h = mk(low, { picks: [['kimdan', 'bequan'], null, null], chars: { 0: 'boss', 1: 'lawyer', 2: 'boss' } }); own(h, X, 1, 2); h.G.pl[0].cash = 2000; h.G.turn = 0; h.G.step = 'pick'; mark(h, 0, { id: 'zen', by: 0, turn: h.S.pl[0].turns, last: h.S.pl[0].turns });
    h.G.pick = { kind: 'forceSell', opts: [X], optional: false, data: null }; const n6b = h.log.length; h.ctl.doPick(0, X); st = stepsFrom(h, n6b);
    ok(st.some(x => x.k === 'lawyer' && x.amt === 0) && kd(0, st).length === 0 && h.G.pl[0].cash === 2000, `${W} an invisible payer: the fine is waived, nothing is paid, nothing refunded`);
    h = mk(low, { picks: [null, ['kimdan', 'bequan'], null], chars: { 0: 'robber', 1: 'boss', 2: 'boss' } }); h.G.pl[1].pos = F + 6; mark(h, 1, { id: 'zen', by: 1, turn: 0, last: 0 }); st = throwAt(h, 0, D, F);
    ok(st.some(x => x.k === 'rob') && sk(st, 'kimdan').length === 1, `${W} a zen mark does not protect its holder on a foe's turn: the robber takes, the refund is paid`);
    // loan interest: the bank takes principal + interest when due; the refund is on the interest part only
    h = mk(low, { picks: [['kimdan', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); h.G.round = 3; h.G.pl[0].loan = { amt: 1000, from: 1, due: 3 }; h.G.pl[0].cash = 3000;
    const n7 = h.log.length; h.G.turn = 2; h.G.step = 'end'; use(h, 2, { t: 'end' }); st = stepsFrom(h, n7); const owed = (st.find(x => x.k === 'repay' && x.due) || { amt: 0 }).amt;
    ok(st.some(x => x.k === 'loanDue') && st.some(x => x.k === 'repay' && x.due), `${W} the loan fell due`);
    ok(owed > 1000 && kd(0, st).length === 1 && kd(0, st)[0].money[0][1] === K.share(owed - 1000, P('kimdan').refundRate, 10), `${W} loan: refund on the interest part only (${owed - 1000})`);
    // Thiên Hàng: the CARD bonus does not fire on salary (P5 gave salary its own trigger, what 'start', tests/tycoon_skills_p5.js)
    h = mk(low, { picks: [['thienhang', 'bequan'], null, null] }); st = throwAt(h, 0, [1, 4], wf); eq(sk(st).filter(x => x.what !== 'start').length, 0, `${W} Thiên Hàng: the card bonus is not paid on salary`);
  }

  // ═══ 4. Nhất Bản: ownershipScan at every owner write, once per group ═══
  {
    const G0 = T.GROUP_IDX[0], L0 = G0[G0.length - 1], g0amt = K.share(G0.reduce((t, i) => t + SQ[i].base, 0), P('nhatban').rate, 10);
    const nb = (o = {}) => mk(T, Object.assign({ picks: [['nhatban', 'bequan'], ['nhatban', 'bequan'], null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }, o));
    const giveGroup = (h, s, g, except) => { for (const i of T.GROUP_IDX[g]) if (i !== except) own(h, i, s, 1); };
    const nbSteps = st => sk(st, 'nhatban');
    const visit = (h, s, i, mode) => { h.G.turn = s; h.G.step = 'visit'; h.G.visit = { i, mode }; h.G.pl[s].pos = i; };
    let h = nb(); giveGroup(h, 0, 0, L0); h.G.pl[0].cash = 3000; visit(h, 0, L0, 'buy');
    let c = h.G.pl[0].cash, n = h.log.length; ok(use(h, 0, { t: 'buy', lv: 1 }), `${W} bought`); let st = stepsFrom(h, n);
    eq(nbSteps(st), [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', n: 0, g: 0, color: T.GROUPS[0].color, gname: T.GROUPS[0].name, money: [[0, g0amt]] }], `${W} Nhất Bản: the group pays ${g0amt} (20 % of the base prices, r10)`);
    eq(h.G.pl[0].cash, c - T.levelCost(L0, 1, h.G, 0) + g0amt, `${W} cash`); eq(h.S.pl[0].groups.nhatban, { 0: 1, p0: 1, l0: 2 }, `${W} one paid completion for the group (P5: partial closed, level 2 noted)`); ok(g0amt > 0, `${W} amount > 0`);
    ok(h.metrics.some(e => e.id === 'nhatban' && e.seat === 0 && e.kind === 'trigger' && e.value === g0amt), `${W} telemetry`);
    // lost and won again (P5): no cooldown, the same group pays again at the REDUCED later rate (what 'again'); another group pays its own first completion
    h.G.props[L0].owner = -1; visit(h, 0, L0, 'buy'); use(h, 0, { t: 'skip' }); /* a commit with the group lost: the lower level is noted */ visit(h, 0, L0, 'buy'); n = h.log.length; use(h, 0, { t: 'buy', lv: 1 });
    eq(nbSteps(stepsFrom(h, n)).map(x => [x.what, x.money[0][1]]), [['again', K.share(T.GROUP_IDX[0].reduce((t, i) => t + T.SQ[i].base, 0), P('nhatban').laterRate, 10)]], `${W} Nhất Bản: the same group pays the later rate when won again`);
    const G1 = T.GROUP_IDX[1]; giveGroup(h, 0, 1, G1[0]); visit(h, 0, G1[0], 'buy'); n = h.log.length; use(h, 0, { t: 'buy', lv: 1 });
    eq(nbSteps(stepsFrom(h, n)).map(x => x.n), [1], `${W} Nhất Bản: another group pays`);
    // a group the seat does not complete, a seat without the skill: nothing
    h = nb(); giveGroup(h, 0, 0, L0); visit(h, 0, L0, 'buy'); use(h, 0, { t: 'skip' }); eq(nbSteps(h.log.flatMap(e => e.steps)).filter(x => x.what !== 'partial').length, 0, `${W} an incomplete group pays no completion (a group one city short pays the partial reward, tests/tycoon_skills_p5.js)`);
    h = nb({ picks: [null, ['nhatban', 'bequan'], null] }); giveGroup(h, 0, 0); visit(h, 0, G0[0], 'upgrade'); use(h, 0, { t: 'skip' }); eq(nbSteps(h.log.flatMap(e => e.steps)).length, 0, `${W} a seat without Nhất Bản gets nothing`);
    // takeover: the taker is paid, the loser is not
    h = nb(); giveGroup(h, 0, 0, L0); own(h, L0, 1, 2); h.G.pl[0].cash = 3000; visit(h, 0, L0, 'takeover'); n = h.log.length;
    ok(use(h, 0, { t: 'takeover' }), `${W} takeover`); eq(nbSteps(stepsFrom(h, n)).map(x => x.s), [0], `${W} takeover completes the group: the taker is paid`);
    // swap card: BOTH parties may complete a group
    h = nb(); giveGroup(h, 0, 0, L0); own(h, L0, 1, 1); const H1 = T.GROUP_IDX[1]; giveGroup(h, 1, 1, H1[0]); own(h, H1[0], 0, 1);
    h.G.turn = 0; h.G.step = 'pick'; h.G.pick = { kind: 'swapTheirs', opts: [L0], optional: true, data: { mine: H1[0] } }; n = h.log.length; h.ctl.doPick(0, L0);
    eq(nbSteps(stepsFrom(h, n)).map(x => x.s).sort(), [0, 1], `${W} swap: both parties complete a group and are both paid`);
    // Hacker takeover (completes the group for the hacker)
    h = nb({ picks: [['nhatban', 'bequan'], null, null], chars: { 0: 'hacker', 1: 'boss', 2: 'boss' } }); giveGroup(h, 0, 0, L0); own(h, L0, 1, 1); h.rng.queue.proc = [0];
    st = throwAt(h, 0, [1, 2], L0 - 3); ok(st.some(x => x.k === 'hack') && nbSteps(st).length === 1, `${W} Hacker: the group is paid (${JSON.stringify(st.map(x => x.k))})`);
    // auction: the buyer is paid even though it is not the turn player
    h = nb(); giveGroup(h, 1, 0, L0); own(h, L0, 2, 5); h.G.pl[1].cash = 3000; h.G.turn = 2; h.G.step = 'roll'; h.G.pl[2].laps = 1; h.S.pl[2].laps = 1; h.G.pl[2].pos = 0;
    h.ctl.doAuction(2, L0); ok(h.G.auc && h.aucTimers.length === 1, `${W} auction opened`);
    h.ctl.doBid(1, h.G.auc.id, h.G.auc.floor + 10); n = h.log.length; h.aucTimers.shift()(); st = stepsFrom(h, n);
    ok(h.G.props[L0].owner === 1 && eqj(nbSteps(st).map(x => x.s), [1]), `${W} auction buyer completes the group: paid (${JSON.stringify(nbSteps(st))})`);
    ok(st.indexOf(nbSteps(st)[0]) > st.findIndex(x => x.k === 'aucWin'), `${W} the payout follows the aucWin step`);
    // owner decision: the payout is rate of the base price of EVERY property of the colour group, rounded r10 (a group holds nothing but its cities today; this pins that)
    for (let g = 0; g < h.T.GROUPS.length; g++) ok(h.T.SQ.every((q, i) => (q.g === g) === h.T.GROUP_IDX[g].includes(i)), `${W} group ${g}: GROUP_IDX holds every square of the colour group and nothing else`);
    // sealed: not paid while sealed, paid at the first scan after the seal while it still owns the group
    h = nb(); giveGroup(h, 0, 0, L0); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); h.G.pl[0].cash = 3000; visit(h, 0, L0, 'buy'); use(h, 0, { t: 'buy', lv: 1 });
    ok(nbSteps(h.log.flatMap(e => e.steps)).length === 0 && !h.S.pl[0].groups.nhatban, `${W} sealed: no payout, nothing spent`);
    eq(lk(h.log.flatMap(e => e.steps), 'nhatban'), [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'blocked', what: 'locked', by: 1, n: 0, g: 0, color: T.GROUPS[0].color }], `${W} sealed: one locked step naming the group`);
    visit(h, 0, G0[0], 'upgrade'); use(h, 0, { t: 'skip' }); eq(lk(h.log.flatMap(e => e.steps), 'nhatban').length, 1, `${W} sealed: a second scan under the same seal announces nothing again`);
    h.S.pl[0].fx = []; visit(h, 0, G0[0], 'upgrade'); n = h.log.length; use(h, 0, { t: 'skip' });
    eq(nbSteps(stepsFrom(h, n)).length, 1, `${W} a group owned while sealed is paid at the first scan after the seal (owner decision)`);
    // before the monopoly check: a completing purchase that also wins is paid first
    h = nb({ picks: [['nhatban', 'bequan'], null, null] });
    if (T.GROUP_WIN >= 2 && T.GROUP_WIN <= T.GROUP_IDX.length) {
      for (let g = 1; g < T.GROUP_WIN; g++) giveGroup(h, 0, g);
      giveGroup(h, 0, 0, L0); h.G.pl[0].cash = 3000; visit(h, 0, L0, 'buy'); n = h.log.length; use(h, 0, { t: 'buy', lv: 1 }); st = stepsFrom(h, n);
      ok(st.some(x => x.k === 'won') && nbSteps(st).length >= 1 && st.indexOf(nbSteps(st)[0]) < st.findIndex(x => x.k === 'won'), `${W} the payout comes before the monopoly win (${JSON.stringify(st.map(x => x.k))})`);
    }
  }

  // ═══ 5. trap / ward life cycle: dissolved with the owner, bankruptcy, expiry; never revived ═══
  {
    const c1x = c1(T), c2x = CITIES.find(i => i > c1x + 3);
    const trapped = (o = {}) => {
      const h = mk(T, Object.assign({ picks: [['diavong', 'cuucung'], ['diavong', 'cuucung'], ['diavong', 'cuucung']], chars: { 0: 'boss', 1: 'fairy', 2: 'diva' } }, o));
      own(h, c1x, 0, 1); place(h, 0, 'diavong', c1x); place(h, 0, 'cuucung', c1x);
      ok(T.squareEffectOf(h.G, 'trap', c1x) && T.squareEffectOf(h.G, 'ward', c1x), `${W} placed and live`);
      return h;
    };
    const gone = (h, label, sq = c1x) => ok(!h.S.traps[sq] && !h.S.wards[sq] && T.squareEffectOf(h.G, 'trap', sq) === null && T.squareEffectOf(h.G, 'ward', sq) === null, `${W} ${label}: trap and ward dissolved`);
    const ends = (st, why, sq = c1x) => sk(st).filter(x => x.outcome === 'end' && x.why === why && x.i === sq);
    const debtSale = (h, sq = c1x) => { h.G.turn = 0; h.G.step = 'debt'; h.G.debt = { to: -1, amt: 99999, why: 'tax' }; h.ctl.doSell(0, sq); };
    // after the buy-back by the original placer nothing is active, nothing blocks a new placement, the old ward / trap do nothing
    const noRevival = (h, label, sq = c1x) => {
      h.G.props[sq].owner = 0; h.G.props[sq].lv = 1; h.G.debt = null;
      gone(h, `${label}: bought back by the original placer`, sq);
      h.S.pl[0].used = {}; delete h.S.pl[0].rc; h.S.pl[0].lapUsed = {}; h.G.turn = 0; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; h.G.visit = null; h.G.pick = null; h.G.auc = null; h.G.pl[0].jail = 0;
      ok(T.skillWhy(h.G, 0, { id: 'diavong', i: sq }) === null && T.skillWhy(h.G, 0, { id: 'cuucung', i: sq }) === null, `${W} ${label}: the old placer may place again (nothing is "already marked")`);
      ok(T.rentFor(h.G, sq, 1) === T.r10(T.rentBase(h.G, sq) * (1 - T.FAIRY_OFF)), `${W} ${label}: the foe's discount is back (no ward)`);
      const f = sq - 4; h.rng.queue.skill = [0, 0, 0]; const st = throwAt(h, 1, [1, 3], f);
      ok(sk(st, 'diavong').length === 0 && h.rng.queue.skill.length === 3, `${W} ${label}: the old trap does not fire and is not even drawn for`);
    };
    // (a) sold to the bank in a debt, bought back
    let h = trapped(), n = h.log.length; debtSale(h); let st = stepsFrom(h, n);
    gone(h, 'sold in a debt'); eq(ends(st, 'owner').map(x => x.what).sort(), ['hot', 'trap'], `${W} sold: two end steps (why owner)`); ok(st.findIndex(x => x.k === 'sell') < st.indexOf(ends(st, 'owner')[0]), `${W} the end steps follow the sell step`);
    ok(SQ_OK(st), `${W} vocabulary`); noRevival(h, 'sold, bought back');
    // (b) forced sale card; takeover by a foe and take-back; swap and swap back
    h = trapped(); h.G.turn = 1; h.G.step = 'pick'; h.G.pick = { kind: 'forceSell', opts: [c1x], optional: false, data: null }; h.ctl.doPick(1, c1x); gone(h, 'forced sale'); noRevival(h, 'forced sale, bought back');
    h = trapped(); h.G.pl[1].cash = 5000; h.G.turn = 1; h.G.pl[1].pos = c1x; h.G.step = 'visit'; h.G.visit = { i: c1x, mode: 'takeover' }; n = h.log.length; ok(use(h, 1, { t: 'takeover' }), `${W} takeover`);
    gone(h, 'takeover'); eq(ends(stepsFrom(h, n), 'owner').length, 2, `${W} takeover: two end steps`);
    h.G.pl[0].cash = 9000; h.G.turn = 0; h.G.pl[0].pos = c1x; h.G.step = 'visit'; h.G.visit = { i: c1x, mode: 'takeover' }; ok(use(h, 0, { t: 'takeover' }), `${W} taken back`); gone(h, 'taken back by the original placer');
    h.S.pl[0].used = {}; delete h.S.pl[0].rc; h.G.turn = 0; h.G.step = 'roll'; h.G.visit = null; ok(T.skillWhy(h.G, 0, { id: 'diavong', i: c1x }) !== 'marked', `${W} taken back: no revival`);
    h = trapped(); own(h, c2x, 1, 1); h.G.turn = 1; h.G.step = 'pick'; h.G.pick = { kind: 'swapTheirs', opts: [c1x], optional: true, data: { mine: c2x } }; h.ctl.doPick(1, c1x);
    ok(h.G.props[c1x].owner === 1 && h.G.props[c2x].owner === 0, `${W} swap done`); gone(h, 'swap');
    h.G.turn = 0; h.G.step = 'pick'; h.G.pick = { kind: 'swapTheirs', opts: [c1x], optional: true, data: { mine: c2x } }; h.ctl.doPick(0, c1x); ok(h.G.props[c1x].owner === 0, `${W} swapped back`); gone(h, 'swapped back');
    h = trapped(); own(h, c2x, 1, 1); h.S.traps[c2x] = { owner: 1, until: 99 }; h.G.turn = 1; h.G.step = 'pick'; h.G.pick = { kind: 'swapTheirs', opts: [c1x], optional: true, data: { mine: c2x } }; h.ctl.doPick(1, c1x);
    ok(!h.S.traps[c1x] && !h.S.wards[c1x] && !h.S.traps[c2x], `${W} swap: the markers of both squares are dissolved`);
    // Hacker
    h = trapped({ chars: { 0: 'boss', 1: 'hacker', 2: 'diva' } }); h.rng.queue.proc = [0]; st = throwAt(h, 1, [1, 2], c1x - 3); ok(st.some(x => x.k === 'hack'), `${W} hacked`); gone(h, 'Hacker takeover');
    // auctions: bidder, bank
    for (const bid of [true, false]) {
      h = trapped(); h.G.props[c1x].lv = 5; h.G.pl[0].laps = 1; h.S.pl[0].laps = 1; h.G.turn = 0; h.G.step = 'roll'; h.ctl.doAuction(0, c1x); ok(h.G.auc, `${W} auction`);
      if (bid) h.ctl.doBid(1, h.G.auc.id, h.G.auc.floor + 50); n = h.log.length; h.aucTimers.shift()(); st = stepsFrom(h, n);
      gone(h, bid ? 'auction (bidder)' : 'auction (bank)'); eq(ends(st, 'owner').length, 2, `${W} auction: two end steps`); noRevival(h, bid ? 'auction (bidder)' : 'auction (bank)');
    }
    // (c) mortgage: the trap stays (decided 2026-12-23), the Sốt Đất mark is cleared (ENG-4, 'end' why mortgage); redeeming does not bring it back
    h = trapped(); h.G.props[c1x].lv = 5; h.G.turn = 0; h.G.step = 'roll'; n = h.log.length; ok(use(h, 0, { t: 'mortgage', i: c1x }), `${W} mortgage`); ok(!!h.G.props[c1x].mort, `${W} mortgaged`);
    ok(T.squareEffectOf(h.G, 'trap', c1x) && !T.squareEffectOf(h.G, 'ward', c1x) && !h.S.wards[c1x], `${W} a trap placed before the mortgage keeps working, the hot mark is cleared`);
    eq(ends(stepsFrom(h, n), 'mortgage').map(x => x.what), ['hot'], `${W} mortgage: one end step (hot, why mortgage)`);
    h.G.pl[0].cash = 9000; h.G.turn = 0; h.G.step = 'roll'; ok(use(h, 0, { t: 'redeem', i: c1x }), `${W} redeem`); ok(!h.G.props[c1x].mort && h.S.traps[c1x] && !h.S.wards[c1x], `${W} redeemed in time: the trap was never lost, the hot mark does not come back`);
    // a mortgage that falls due: the bank takes the property, the markers dissolve, a buy-back is a new start
    h = trapped(); h.G.props[c1x].lv = 5; h.G.props[c1x].mort = { amt: 100, from: 1, due: 1 }; h.G.turn = 2; h.G.step = 'end'; h.G.round = 2; n = h.log.length; ok(use(h, 2, { t: 'end' }), `${W} turn ends`); st = stepsFrom(h, n);
    ok(h.G.props[c1x].owner === -1 && st.some(x => x.k === 'foreclose' && x.i === c1x), `${W} foreclosed`); gone(h, 'foreclosure'); eq(ends(st, 'owner').length, 2, `${W} foreclosure: two end steps`);
    ok(st.findIndex(x => x.k === 'foreclose') < st.indexOf(ends(st, 'owner')[0]), `${W} the end steps follow the foreclose step`); noRevival(h, 'foreclosed, bought back');
    // (d) bankruptcy of the placer: its markers go (why bankrupt), those of others stay, marks stay
    h = trapped(); own(h, c2x, 1, 1); h.S.traps[c2x] = { owner: 1, until: 99 }; mark(h, 0, { id: 'mirror', by: 0 }); h.G.turn = 0; h.G.step = 'debt'; h.G.debt = { to: 1, amt: 99999, why: 'rent', i: c1x }; n = h.log.length; h.ctl.doBankrupt(0); st = stepsFrom(h, n);
    ok(h.G.pl[0].out && h.G.props[c1x].owner === -1, `${W} bankrupt`); gone(h, 'bankruptcy'); eq(ends(st, 'bankrupt').map(x => x.what).sort(), ['hot', 'trap'], `${W} bankruptcy: two end steps with why bankrupt`);
    eq(ends(st, 'owner').length, 0, `${W} bankruptcy: not reported twice as an owner change`); ok(h.S.traps[c2x] && h.S.traps[c2x].owner === 1 && T.squareEffectOf(h.G, 'trap', c2x), `${W} another seat's trap stays and is live`);
    ok(fxOf(h, 0, 'mirror').length === 1, `${W} the bankrupt seat's marks are not touched here (S2-G)`);
    h.G.props[c1x].owner = 2; h.G.props[c1x].lv = 1; ok(!h.S.traps[c1x] && T.skillWhy(h.G, 2, { id: 'diavong', i: c1x }) !== 'marked', `${W} after a bankruptcy the next owner starts clean`);
    // Người Bảo Hiểm rescue: sold properties lose their markers, the kept one keeps them
    h = mk(T, { picks: [['diavong', 'cuucung'], null, null], chars: { 0: 'insurer', 1: 'boss', 2: 'diva' } }); own(h, c1x, 0, 1); own(h, c2x, 0, 3); place(h, 0, 'diavong', c2x); place(h, 0, 'cuucung', c1x);
    h.G.step = 'debt'; h.G.debt = { to: 1, amt: 99999, why: 'rent', i: c1x }; h.ctl.doBankrupt(0);
    ok(!h.G.pl[0].out && !h.S.traps[c2x] && h.S.wards[c1x] && T.squareEffectOf(h.G, 'ward', c1x), `${W} insurer rescue: sold property's trap gone, kept property's ward stays`);
    // (e) expiry by laps: the placer passes Start
    h = trapped(); st = throwAt(h, 0, [1, 2], N - 2);
    ok(!h.S.traps[c1x] && h.S.wards[c1x] && ends(st, 'lap').length === 1, `${W} the trap expires when the owner passes Start (why lap), the hot mark has no lap`);
    h = trapped(); own(h, c2x, 1, 1); place(h, 1, 'diavong', c2x); st = throwAt(h, 1, [1, 2], N - 2);
    ok(h.S.traps[c1x] && h.S.wards[c1x] && !h.S.traps[c2x], `${W} another seat's lap expires only its own markers`);
    h = trapped(); debtSale(h); h.G.props[c1x].owner = 0; h.G.props[c1x].lv = 1; st = throwAt(h, 0, [1, 2], N - 2);
    ok(ends(st, 'lap').length === 0 && !h.S.traps[c1x], `${W} sold, bought back, lap passed: nothing left to expire, nothing revived`);
    // a sale dissolves only the markers of that square
    h = trapped(); own(h, c2x, 0, 1); h.S.pl[0].used = {}; delete h.S.pl[0].rc; place(h, 0, 'cuucung', c2x); debtSale(h); ok(h.S.wards[c2x] && h.S.wards[c2x].owner === 0, `${W} a sale dissolves only the markers of that square`);
    // skills off: nothing to dissolve, no step
    const off = mk(T, { opts: { skills: false } }); own(off, c1x, 0, 1); off.G.turn = 0; off.G.step = 'debt'; off.G.debt = { to: -1, amt: 99999, why: 'tax' }; n = off.log.length; off.ctl.doSell(0, c1x);
    ok(!off.G.skills && stepsFrom(off, n).every(x => x.k !== 'skill'), `${W} skills off: no skill step`);
  }

  // ═══ 6. every owner-write site of the engine is covered (R23): the list is pinned ═══
  {
    const file = path.join(__dirname, '..', board.startsWith('tycoon-hex') ? 'tycoon-hex' : 'tycoon2', 'engine.js');
    const src = fs.readFileSync(file, 'utf8').split('\n');
    const sites = src.map((l, n) => ({ n, l })).filter(({ l }) => !/^\s*\/\//.test(l) && /\.owner = (?!=)/.test(l));
    const fnOf = n => { for (let k = n; k >= 0; k--) { const m = /^function (\w+)/.exec(src[k]); if (m) return m[1]; } return '?'; };
    const list = sites.map(x => fnOf(x.n)).sort();
    eq(list, ['doAucEnd', 'doBuy', 'doBuyTour', 'doPick', 'doTakeover', 'land', 'resetProp'], `${W} the owner-write sites are exactly the pinned ones (a new one must call dropSquareEffects)`);
    for (const x of sites) ok(/dropSquareEffects\(/.test(src.slice(x.n, x.n + 14).join('\n')), `${W} owner write in ${fnOf(x.n)} (${x.l.trim().slice(0, 50)}) is followed by dropSquareEffects`);
    const calls = src.filter(l => /\bresetProp\(/.test(l) && !/^function /.test(l) && !/^\s*\/\//.test(l));
    ok(calls.length >= 7 && calls.every(l => /resetProp\([^)]*, steps\)/.test(l)), `${W} resetProp always gets the steps: ${calls.filter(l => !/resetProp\([^)]*, steps\)/.test(l)).map(l => l.trim()).join(' | ')}`);
  }
}

// ═══ 7. games: the payment hooks and markers over many seeded games (invariants after every commit) ═══
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, st = { games: 0, finished: 0, refund: 0, share: 0, bonus: 0, group: 0, ward: 0, rentUp: 0, dissolved: 0 };
  for (let seed = 1; seed <= 24; seed++) {
    const mode = seed % 3 === 0 ? 'team' : 'solo', n = mode === 'team' ? 4 : 3 + (seed % 2), seats = botSeats(T, n), rng = makeRng(`rent/${board}/${seed}`);
    const pool = ['kimdan', 'thienhang', 'nhatban', 'cuucung', 'tauhoa', 'diavong', 'mailo', 'tietlo'].concat(mode === 'team' ? ['tamlinh'] : []);
    seats.forEach(x => { if (x) { const a = pool[Math.floor(rng.random('p') * pool.length)]; let b; do { b = pool[Math.floor(rng.random('p') * pool.length)]; } while (b === a); x.skills = [a, b]; } });
    let dangling = false;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (x.what === 'refund') st.refund++; else if (x.what === 'share') st.share++; else if (x.what === 'bonus') st.bonus++; else if (x.what === 'group') st.group++; else if (x.what === 'ward') st.ward++; else if (x.what === 'rentUp') st.rentUp++;
        else if (x.outcome === 'end' && (x.why === 'owner' || x.why === 'bankrupt')) st.dissolved++;
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
      }
      // Q4 invariant: after every commit every trap / ward belongs to the owner of its square, who is in the game
      if (!dangling) for (const [table, name] of [['traps', 'trap'], ['wards', 'ward']]) for (const sq of Object.keys(S[table])) {
        const e = S[table][sq], p = G.props[sq];
        if (!p || p.owner !== e.owner || G.pl[e.owner].out) { dangling = true; fail(`${W} seed ${seed}: dangling ${name} on ${sq} ${JSON.stringify(e)} (owner now ${p && p.owner})`); }
      }
      // limits: Cửu Chuyển at most 2 per match, Nhất Bản once per group
      for (let s = 0; s < S.pl.length; s++) {
        if (K.usesLeft(S, K.REGISTRY, s, 'kimdan') < 0) fail(`${W} seed ${seed}: kimdan has ${K.usesLeft(S, K.REGISTRY, s, 'kimdan')} charges`);
        for (const [k, g] of Object.entries(S.pl[s].groups.nhatban || {})) if (/^\d+$/.test(k) && g > K.REGISTRY.byId.nhatban.params.uses) fail(`${W} seed ${seed}: a group paid more than params.uses completions`); // P5: p<g> / l<g> are notes, not payments
      }
    } });
    st.games++; if (r.phase === 'over') st.finished++; else fail(`${W} seed ${seed}: game did not finish`);
  }
  console.log(`${board}: ${st.games} games (${st.finished} finished); refunds ${st.refund}, shares ${st.share}, bonuses ${st.bonus}, group payouts ${st.group}, wards ${st.ward}, rentUp ${st.rentUp}, markers dissolved ${st.dissolved}`);
  ok(st.refund + st.group + st.bonus > 0, `${W} the games exercised the new hooks`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
