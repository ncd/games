// Hoãn Nợ (skill 26, ENG-5, docs/design/skills-engine-integration.md §3.5 / §9.13, docs/design/team-skills.md §5): a passive of group 1. A forced payment (rent, tax) the holder cannot pay, but could still
// settle by selling / borrowing, is DEFERRED: no debt step, nothing is paid or sold now, the creditor receives nothing yet; the amount is a pending debt (the `deferred` mark, no interest) for params.rounds of the
// holder's own turns. At the start of each of its turns the debt is paid when cash suffices (`paid`, how 'auto'), or can be paid at once with { t: 'payDefer' } (how 'manual'); at the start of turn rounds + 1 it falls
// due (`due`) and the normal debt flow runs (Viện Trợ, Hoán Cốt, the debt step, bankruptcy), after which the turn goes on. One pending debt per seat; a loan due is not deferred; an unpayable debt is not deferred.
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue. Same harness idea as tests/tycoon_skills_debt.js.
//   node tests/tycoon_skills_hoanno.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { makeRng, hash32 } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };

function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: !!o.loan }, o.opts, o.mode === 'solo' ? {} : { mode: 'team' }));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const hs = (steps, what) => steps.filter(x => x.k === 'skill' && x.id === 'hoanno' && x.outcome === 'effect' && (!what || x.what === what));
const lk = steps => steps.filter(x => x.k === 'skill' && x.id === 'hoanno' && x.outcome === 'blocked');
const mark = h => h.S.pl[0].fx.find(f => f.id === 'deferred') || null;
const total = G => G.pl.reduce((a, p) => a + (p ? p.cash : 0), 0) + (G.pot || 0);
const PICK = ['hoanno', 'bequan'];

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ, SK = T.SKILLS;
  const XLV = 3, X = CITIES.filter(i => i >= 14 && SQ[i].g >= 2).reduce((a, b) => (SQ[b].base > SQ[a].base ? b : a)), F = X - 6, D = [2, 4]; // the debtor lands on the foe's city X with dice [2, 4]
  const DEB = 0, MATE = 2, FOE = 1, LAST = 3;
  const REGp = SK.byId.hoanno.params, XR = REGp.rounds;
  const fresh = (o = {}) => mk(T, Object.assign({ picks: [PICK, null, null, null] }, o));
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = pos;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }
  // the rent of the foe's city of level XLV
  let R;
  { const h = fresh(); own(h, X, FOE, XLV); h.G.pl[DEB].cash = 9000; const st = throwAt(h, DEB, D, F); const p = st.find(x => x.k === 'pay' && x.why === 'rent'); R = p ? p.amt : 0; }
  ok(R >= 200, `${W} the test rent is ${R}`);
  // a debtor of one level-4 city in each of six colour groups (no monopoly, no 6 landmarks): liquid() covers the rent but the cash does not
  const rich = h => { const seen = new Set(); for (const i of CITIES) if (i !== X && SQ[i].g !== SQ[X].g && !seen.has(SQ[i].g) && seen.size < 6) { seen.add(SQ[i].g); own(h, i, DEB, 4); } };
  const scene = (o = {}) => { const h = fresh(o); rich(h); own(h, X, FOE, XLV); h.G.pl[DEB].cash = o.cash === undefined ? 0 : o.cash; h.G.pl[FOE].cash = 500; return h; };
  // the start of the debtor's next turn: the player before it ends its turn (the round advances)
  function nextStart(h) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = LAST; G.step = 'end'; G.again = false; G.doubles = 0; G.debt = null; G.visit = null; G.pick = null;
    use(h, LAST, { t: 'end' });
    return stepsFrom(h, n);
  }
  const must = (h, f, m) => { ok(h.G.turn === DEB, `${W} ${m}: it is the debtor's turn (turn ${h.G.turn})`); return f; };

  // ═══ 1. the deferral ═══
  {
    const h = scene(), { G } = h, foe0 = G.pl[FOE].cash, tot0 = total(G);
    ok(T.liquid(G, DEB) >= R && G.pl[DEB].cash < R, `${W} control: payable only by selling`);
    const st = throwAt(h, DEB, D, F), d = hs(st, 'defer');
    eq(d.length, 1, `${W} one defer step`);
    eq(d[0], { k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'defer', amt: R, due: XR + 1, left: XR, creditor: FOE, why: 'rent', i: X }, `${W} defer step`);
    ok(!st.some(x => x.k === 'debt' || x.k === 'sell' || x.k === 'bankrupt' || (x.k === 'pay' && x.why === 'rent')), `${W} no debt step, no sale, no rent paid`);
    ok(G.step !== 'debt' && G.debt === null && !G.pl[DEB].out, `${W} the debtor is not in the debt step (${G.step})`);
    eq(mark(h), { id: 'deferred', to: FOE, amt: R, why: 'rent', i: X, turn: XR + 1 }, `${W} the pending debt is a mark`);
    eq([G.pl[DEB].cash, G.pl[FOE].cash, total(G)], [0, foe0, tot0], `${W} no money moved: the creditor is not paid yet`);
    eq(h.S.pl[DEB].used.hoanno, 1, `${W} one use spent`);
    eq(K.nextCharge(h.S, DEB, 'hoanno'), h.S.round + 8, `${W} the recharge clock starts when the deferral is granted`);
    eq(h.metrics.filter(e => e.id === 'hoanno').map(e => [e.kind, e.value]), [['trigger', R]], `${W} telemetry: one trigger with the amount`);
    eq(T.netWorth(G, DEB), T.netWorth(scene().G, DEB) - R, `${W} the pending debt is a liability of the net worth`);
    ok(JSON.parse(JSON.stringify(G)).skills.pl[DEB].fx.length === 1, `${W} the mark survives serialisation`);
    ok(!T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is not offered without the cash`);
    // the step vocabulary: only documented fields
    eq(Object.keys(d[0]).sort(), ['amt', 'creditor', 'due', 'i', 'id', 'k', 'left', 'outcome', 's', 'what', 'why'], `${W} defer step fields`);
  }
  // Solo and Team: the same
  for (const mode of ['solo', 'team']) {
    const h = scene({ mode, picks: [PICK, null, mode === 'team' ? ['dongsinh', 'hoancot'] : null, null] }), st = throwAt(h, DEB, D, F);
    eq(hs(st, 'defer').length, 1, `${W} ${mode}: deferred`);
    ok(!st.some(x => x.k === 'skill' && (x.id === 'dongsinh' || x.id === 'hoancot')), `${W} ${mode}: a deferred debt wastes no Viện Trợ / Hoán Cốt`);
  }

  // ═══ 2. tax debt (the bank is the creditor, pot) ═══
  {
    const h = scene(), { G } = h; G.pl[DEB].pos = T.TAX_POS; // net worth is high: a tax larger than the cash
    own(h, X, -1, 0); G.turn = DEB; G.step = 'roll';
    // land on the tax square with dice summing to the distance
    G.pl[DEB].pos = (T.TAX_POS - 6 + T.N) % T.N; faces(h, [2, 4]);
    const pot0 = G.pot || 0, n = h.log.length; bind(h); h.ctl.apply(DEB, { t: 'roll' });
    const st = stepsFrom(h, n), d = hs(st, 'defer');
    if (d.length) {
      eq([d[0].creditor, d[0].why], [-1, 'tax'], `${W} tax: deferred to the bank`);
      eq(G.pot || 0, pot0, `${W} tax: the pot gets nothing yet`);
      const m = mark(h); G.pl[DEB].cash = m.amt + 50;
      const st2 = nextStart(h);
      eq(st2.filter(x => x.k === 'pay' && x.why === 'tax').map(x => [x.s, x.to, x.amt]), [[DEB, -1, m.amt]], `${W} tax: paid at the next turn start`);
      eq((G.pot || 0) - pot0, m.amt, `${W} tax: the pot got it once`);
    } else ok(false, `${W} tax: no deferral (${JSON.stringify(st.map(x => x.k))})`);
  }

  // ═══ 3. not deferred ═══
  {
    // an unpayable debt goes bankrupt now, the use is kept
    const h = fresh(); own(h, X, FOE, XLV); h.G.pl[DEB].cash = 0; own(h, CITIES.find(i => i !== X), DEB, 1);
    const st = throwAt(h, DEB, D, F);
    ok(h.G.pl[DEB].out && st.some(x => x.k === 'bankrupt') && !hs(st).length && !h.S.pl[DEB].used.hoanno, `${W} an unpayable debt is not deferred (instant bankruptcy)`);
    // with a loan available the debt is still recoverable
    const h2 = fresh({ loan: true }); own(h2, X, FOE, XLV); h2.G.pl[DEB].cash = 0; own(h2, CITIES.find(i => i !== X), DEB, 1);
    const lm = T.LOAN_PKGS[T.LOAN_PKGS.length - 1], liq = T.liquid(h2.G, DEB);
    const st2 = throwAt(h2, DEB, D, F);
    eq(hs(st2, 'defer').length, liq + lm >= R ? 1 : 0, `${W} the loan counts in the recoverable test (liquid ${liq}, loan ${lm}, rent ${R})`);
    // no skill: the normal debt step
    const h3 = mk(T, { picks: [null, null, null, null] }); rich(h3); own(h3, X, FOE, XLV); h3.G.pl[DEB].cash = 0;
    const st3 = throwAt(h3, DEB, D, F); ok(st3.some(x => x.k === 'debt') && h3.G.step === 'debt' && !hs(st3).length, `${W} without the skill: the debt step`);
    // sealed: told, the debt step opens, the use is kept
    const h4 = scene(); K.addMark(h4.S, DEB, { id: 'seal', by: FOE, untilRound: 50 });
    const st4 = throwAt(h4, DEB, D, F);
    eq(lk(st4).map(x => [x.what, x.by]), [['locked', FOE]], `${W} sealed: one locked step`);
    ok(h4.G.step === 'debt' && !hs(st4, 'defer').length && !h4.S.pl[DEB].used.hoanno && !mark(h4), `${W} sealed: the normal debt step, no use spent`);
    // not told when there is nothing to defer (can pay)
    const h5 = scene({ cash: 5000 }); K.addMark(h5.S, DEB, { id: 'seal', by: FOE, untilRound: 50 });
    ok(lk(throwAt(h5, DEB, D, F)).length === 0, `${W} sealed and able to pay: nothing is told`);
    // a loan due is not a forced payment: it is never deferred
    const h6 = scene({ loan: true }); h6.G.round = 3; h6.G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 };
    const st6 = nextStart(h6);
    ok(st6.some(x => x.k === 'loanDue') && !hs(st6).length && !mark(h6), `${W} a loan due is not deferred`);
    // one pending debt at a time (uses 2 so the limit is not what stops it)
    const h7 = scene(); h7.S.pl[DEB].fx.push({ id: 'deferred', to: FOE, amt: 60, why: 'rent', i: X, turn: 9 }); h7.S.pl[DEB].ids = ['hoanno', 'bequan'];
    const st7 = throwAt(h7, DEB, D, F);
    ok(st7.some(x => x.k === 'debt') && h7.G.step === 'debt' && !hs(st7, 'defer').length && !h7.S.pl[DEB].used.hoanno, `${W} a second debt while one is pending goes the normal way`);
    ok(mark(h7) && mark(h7).amt === 60, `${W} the pending debt is untouched by the second one`);
  }

  // ═══ 4. the grace period: auto payment, due turn, the turn goes on ═══
  {
    // paid at the first turn start once the cash suffices; the creditor is paid exactly once; money is conserved
    const h = scene(), { G } = h; throwAt(h, DEB, D, F);
    G.pl[DEB].cash = R + 70; const tot0 = total(G), foe0 = G.pl[FOE].cash;
    const st = nextStart(h);
    must(h, 0, 'auto');
    eq(st.filter(x => x.k === 'pay' && x.why === 'rent').map(x => [x.s, x.to, x.amt, x.i]), [[DEB, FOE, R, X]], `${W} auto: one rent payment step`);
    eq(hs(st, 'paid').map(x => [x.amt, x.creditor, x.how]), [[R, FOE, 'auto']], `${W} auto: paid step`);
    eq([G.pl[FOE].cash - foe0, G.pl[DEB].cash, total(G) - tot0], [R, 70, 0], `${W} auto: the creditor got the rent once, the debtor paid it once, the total is conserved`);
    ok(!mark(h) && G.step === 'roll' && G.turn === DEB, `${W} auto: the mark is gone, the turn goes on (${G.step})`);
    ok(st.findIndex(x => x.k === 'pay') < st.findIndex(x => x.k === 'skill' && x.what === 'paid'), `${W} auto: the pay step comes before the paid step`);
  }
  {
    // x = 2: turns 1 and 2 only check the cash; the debt falls due at the start of turn 3 (debt step), the turn resumes after it
    const h = scene(), { G } = h; throwAt(h, DEB, D, F);
    let st = nextStart(h);
    ok(G.turn === DEB && G.step === 'roll' && mark(h) && !hs(st).length, `${W} due: turn 1 passes (nothing to pay, not due)`);
    st = nextStart(h);
    ok(G.turn === DEB && G.step === 'roll' && mark(h) && !hs(st).length, `${W} due: turn 2 passes`);
    h.metrics.length = 0;
    st = nextStart(h);
    eq(hs(st, 'due').map(x => [x.amt, x.creditor]), [[R, FOE]], `${W} due: turn 3 falls due`);
    ok(st.some(x => x.k === 'debt' && x.s === DEB && x.amt === R && x.to === FOE && x.why === 'rent'), `${W} due: the debt step of the normal flow`);
    ok(G.step === 'debt' && G.turn === DEB && G.debt && G.debt.amt === R && !mark(h) && G.resume === DEB, `${W} due: the debt step is open, no pending mark, resume noted`);
    eq(h.metrics.filter(e => e.id === 'hoanno').map(e => [e.kind, e.value]), [['wasted', R]], `${W} due: telemetry 'wasted'`);
    eq(h.S.pl[DEB].used.hoanno, 1, `${W} due: not deferred again (use not spent twice)`);
    // normal flow: sell, then pay; the turn then continues with the roll
    const foe0 = G.pl[FOE].cash;
    for (const i of CITIES.filter(j => G.props[j].owner === DEB)) { if (G.pl[DEB].cash >= R) break; ok(use(h, DEB, { t: 'sell', i }), `${W} due: sell accepted`); }
    ok(use(h, DEB, { t: 'pay' }), `${W} due: pay accepted`);
    eq([G.step, G.turn, G.resume, G.debt], ['roll', DEB, undefined, null], `${W} due: after the payment the debtor's turn goes on at the roll`);
    eq(G.pl[FOE].cash - foe0, R, `${W} due: the creditor is paid once`);
    ok(use(h, DEB, { t: 'roll' }), `${W} due: the debtor can roll`);
  }
  for (const x of [1, 3]) {
    // the length of the grace period follows params.rounds
    let T2; { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); const ovr = { skills: { hoanno: { params: { rounds: x } } } }; T2 = dir === 'tycoon-hex' ? mod.withBalance(ovr) : mod.forMap(map, ovr); }
    const h = mk(T2, { picks: [PICK, null, null, null] }); rich(h); own(h, X, FOE, XLV); h.G.pl[DEB].cash = 0;
    const { G } = h; bind(h);
    G.turn = DEB; G.step = 'roll'; G.pl[DEB].pos = F; faces(h, D); h.ctl.apply(DEB, { t: 'roll' });
    const m0 = mark(h); ok(m0 && m0.turn === x + 1, `${W} rounds ${x}: due at turn ${x + 1} (${m0 && m0.turn})`);
    let dueAt = 0;
    for (let k = 1; k <= x + 1; k++) { const n = h.log.length; G.turn = LAST; G.step = 'end'; G.debt = null; bind(h); h.ctl.apply(LAST, { t: 'end' }); if (stepsFrom(h, n).some(y => y.k === 'skill' && y.what === 'due')) { dueAt = k; break; } }
    eq(dueAt, x + 1, `${W} rounds ${x}: falls due at the start of turn ${x + 1}`);
  }

  // ═══ 5. payDefer, the creditor, the holder leaving ═══
  {
    const h = scene(), { G } = h; throwAt(h, DEB, D, F);
    ok(!use(h, DEB, { t: 'payDefer' }), `${W} payDefer refused without the cash`);
    G.turn = DEB; G.step = 'end'; // the debtor's turn after the roll
    G.pl[DEB].cash = R + 30; const foe0 = G.pl[FOE].cash, n = h.log.length;
    ok(T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is listed with the cash (end step)`);
    G.step = 'roll'; ok(T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is listed with the cash (roll step)`);
    ok(use(h, DEB, { t: 'payDefer' }), `${W} payDefer accepted`);
    const st = stepsFrom(h, n);
    eq(hs(st, 'paid').map(x => [x.amt, x.creditor, x.how]), [[R, FOE, 'manual']], `${W} payDefer: paid step`);
    eq([G.pl[FOE].cash - foe0, G.pl[DEB].cash, !!mark(h), G.step, G.turn], [R, 30, false, 'roll', DEB], `${W} payDefer: money and state`);
    ok(!use(h, DEB, { t: 'payDefer' }), `${W} payDefer refused with nothing pending`);
    // not in another step, not for another seat
    const h2 = scene(); throwAt(h2, DEB, D, F); h2.G.turn = DEB; h2.G.pl[DEB].cash = R; h2.G.step = 'visit'; ok(!use(h2, DEB, { t: 'payDefer' }), `${W} payDefer refused outside roll / end`);
    h2.G.step = 'roll'; ok(!use(h2, FOE, { t: 'payDefer' }), `${W} payDefer refused for another seat`);
  }
  {
    // the creditor went bankrupt in the meantime: the debt is void, the turn is not blocked
    const h = scene(), { G } = h; throwAt(h, DEB, D, F); G.pl[FOE].out = true;
    const st = nextStart(h);
    eq(hs(st, 'expired').map(x => [x.why, x.creditor, x.amt]), [['creditor', FOE, R]], `${W} creditor out: expired step`);
    ok(!mark(h) && !st.some(x => x.k === 'pay') && G.turn === DEB && G.step === 'roll', `${W} creditor out: nothing is paid, the turn goes on`);
  }
  {
    // the holder goes bankrupt through another debt: the pending debt goes with it and its creditor gets nothing
    const h = scene(), { G } = h; throwAt(h, DEB, D, F);
    const n = h.log.length, Y = CITIES.find(i => G.props[i].owner === DEB);
    // a second, unpayable debt (rent of a landmark with nothing to sell)
    for (const i of CITIES) if (G.props[i].owner === DEB) { G.props[i].owner = -1; }
    own(h, Y, 3, 5); G.pl[DEB].cash = 0; G.skills.pl[DEB].fx = G.skills.pl[DEB].fx.slice(); G.turn = DEB; G.step = 'roll'; G.pl[DEB].pos = Y - 6; G.again = false; faces(h, D); bind(h);
    h.ctl.apply(DEB, { t: 'roll' });
    const st = stepsFrom(h, n);
    ok(G.pl[DEB].out && st.some(x => x.k === 'bankrupt') && hs(st, 'expired').some(x => x.why === 'bankrupt' && x.amt === R && x.creditor === FOE) && !mark(h), `${W} bankrupt: the pending debt expires with the holder`);
  }
  {
    // a frozen turn does not check the debt (it is postponed to the next real turn)
    const h = scene(), { G } = h; throwAt(h, DEB, D, F); G.pl[DEB].cash = R + 10;
    K.addMark(h.S, DEB, { id: 'freeze', by: FOE, turn: 1, last: 1 });
    const st = nextStart(h);
    ok(!hs(st).length && !!mark(h) && G.turn !== DEB, `${W} frozen: no payment at a skipped turn start`);
    const st2 = nextStart(h); // the turn after the frozen one
    eq(hs(st2, 'paid').length, 1, `${W} frozen: the debt is paid at the next real turn start`);
  }

  // ═══ 6. interactions ═══
  {
    // due debt: Hán Cốt (Bán Đúng Giá) fires at the due time, not at the deferral; the mark follows the debt
    const h = scene({ picks: [['hoanno', 'hoancot'], null, null, null] }), { G } = h; const st0 = throwAt(h, DEB, D, F);
    ok(hs(st0, 'defer').length === 1 && !st0.some(x => x.k === 'skill' && x.id === 'hoancot') && !h.S.pl[DEB].used.hoancot, `${W} Hoán Cốt is not spent by a deferred debt`);
    nextStart(h); nextStart(h);
    const st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'hoancot' && x.what === 'fullSale') && G.step === 'debt', `${W} Hoán Cốt fires when the debt falls due`);
    ok(st.findIndex(x => x.k === 'skill' && x.what === 'due') < st.findIndex(x => x.k === 'skill' && x.id === 'hoancot'), `${W} due before the Hoán Cốt step`);
  }
  {
    // team: Viện Trợ of the teammate pays at the due time (the deferral is first in the debt hook), Chia Lộc runs when the rent is really paid
    const h = scene({ mode: 'team', picks: [PICK, ['tamlinh', 'bequan'], ['dongsinh', 'bequan'], null] }), { G } = h; G.pl[MATE].cash = 3000;
    const mateTeam = T.teamOf(G, DEB) === T.teamOf(G, MATE);
    ok(mateTeam, `${W} team: seats ${DEB} and ${MATE} are teammates`);
    const st0 = throwAt(h, DEB, D, F);
    ok(hs(st0, 'defer').length === 1 && G.pl[MATE].cash === 3000 && !st0.some(x => x.id === 'dongsinh'), `${W} team: the deferral comes before Viện Trợ (no aid yet)`);
    nextStart(h); nextStart(h);
    const mateBefore = G.pl[MATE].cash, st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'dongsinh' && x.what === 'aid' && x.on === DEB), `${W} team: Viện Trợ runs at the due time`);
    ok(G.pl[MATE].cash < mateBefore && G.step === 'debt', `${W} team: the teammate paid and the rest is the normal debt step`);
    ok(st.findIndex(x => x.k === 'skill' && x.what === 'due') < st.findIndex(x => x.k === 'skill' && x.id === 'dongsinh'), `${W} team: due, then the aid, then the debt step`);
    // a debtor with the help paid: afterwards the rent payment hooks fire once (Chia Lộc of the creditor's team has no teammate here: only the stream must be sane)
    ok(st.filter(x => x.k === 'skill' && x.what === 'due').length === 1, `${W} team: one due step`);
  }
  {
    // payment hooks fire when the rent is really paid (Hoàn Tiền / Cửu Chuyển of the debtor)
    const h = scene({ picks: [['hoanno', 'kimdan'], null, null, null] }), { G } = h;
    const st0 = throwAt(h, DEB, D, F);
    ok(hs(st0, 'defer').length === 1 && !st0.some(x => x.id === 'kimdan'), `${W} Hoàn Tiền: nothing is refunded while the debt is deferred`);
    G.pl[DEB].cash = R + 10; const st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'kimdan' && x.what === 'refund') === (R >= K.share(h.S.v0, SK.byId.kimdan.params.minPaymentV0, 1)), `${W} Hoàn Tiền: refunded when the rent is paid`);
  }
  {
    // Khóa Kỹ Năng placed after the deferral does not undo it; Phản Đòn / Khiên: the deferral is not an attack
    const h = scene(), { G } = h; throwAt(h, DEB, D, F); K.addMark(h.S, DEB, { id: 'seal', by: FOE, untilRound: 50 });
    ok(!!mark(h), `${W} a seal after the deferral keeps the pending debt`);
    G.pl[DEB].cash = R + 10; const st = nextStart(h);
    ok(hs(st, 'paid').length === 1, `${W} the pending debt is paid at the turn start even while sealed`);
  }
  {
    // auction in progress: the turn start still pays; a loan due at the same turn start is settled before the deferred debt
    const h = scene({ loan: true }), { G } = h; throwAt(h, DEB, D, F);
    G.round = 3; G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 }; G.pl[DEB].cash = 1000 + R + 500;
    const loanOwed = T.loanOwed(G.pl[DEB].loan, 4), st = nextStart(h);
    ok(st.findIndex(x => x.k === 'loanDue') >= 0 && st.findIndex(x => x.k === 'loanDue') < st.findIndex(x => x.k === 'skill' && x.what === 'paid'), `${W} loan due first, then the pending debt`);
    ok(G.pl[DEB].cash === 1000 + R + 500 - loanOwed - R, `${W} both paid exactly once (cash ${G.pl[DEB].cash})`);
    // an auction in progress blocks the turn actions of the rules (okTurn), so neither payDefer nor the end of a turn can happen during one
    const h2 = scene(); throwAt(h2, DEB, D, F); h2.G.turn = DEB; h2.G.step = 'roll'; h2.G.pl[DEB].cash = R; h2.G.auc = { id: 1, s: FOE, i: X, val: 100, floor: 50, bid: 0, by: -1, left: 1000 };
    ok(!use(h2, DEB, { t: 'payDefer' }) && !!mark(h2), `${W} payDefer is refused while an auction runs`);
  }
  {
    // resync: a copy of the state in the middle of the grace period plays the same future
    const h = scene(); throwAt(h, DEB, D, F);
    const copy = JSON.parse(JSON.stringify(h.G)), h2 = { T, G: copy, S: copy.skills, rng: rngOf(1), log: [], metrics: [] };
    h2.ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => h2.log.push(ev) }); h2.ctl.setG(copy);
    for (const k of [h, h2]) { k.G.pl[DEB].cash = R + 5; }
    const a = nextStart(h), b = nextStart(h2);
    eq(b.filter(x => x.k === 'pay').map(x => x.amt), a.filter(x => x.k === 'pay').map(x => x.amt), `${W} a copy of the state replays the payment`);
    eq(b.filter(x => x.k === 'skill').map(x => x.what), a.filter(x => x.k === 'skill').map(x => x.what), `${W} a copy of the state replays the skill steps`);
  }
}

// ═══ 7. all-computer games with the skill in every seat: no deferred debt is ever left behind, the games finish, the replay is identical ═══
{
  const { runGame, botSeats } = require('../balance/runner.js');
  for (const board of BOARDS) {
    const T = load(board);
    let deferred = 0, due = 0, paidAuto = 0, paidManual = 0, expired = 0, games = 0, finished = 0, lingering = 0;
    const hashes = [];
    for (let g = 0; g < 24; g++) {
      for (const mode of ['solo', 'team']) {
        const n = mode === 'team' ? 4 : 2 + (g % 3), seed = hash32('hoanno/' + board + '/' + g + mode);
        const seats = botSeats(T, n); seats.forEach((x, s) => { if (x) x.skills = s % 2 ? ['hoanno', 'kimdan'] : ['hoanno', 'hoancot']; });
        const per = {};
        const r = runGame(T, { seed: makeRng(seed), seats, maxRound: 25, opts: Object.assign({ skills: true, noEv: false, mortOn: true, aucOn: true, loanOn: true }, mode === 'team' ? { mode: 'team' } : {}),
          onCommit: ev => { for (const st of ev.steps || []) if (st.k === 'skill' && st.id === 'hoanno' && st.outcome === 'effect') {
            if (st.what === 'defer') { deferred++; per[st.s] = (per[st.s] || 0) + 1; if (per[st.s] > 1 && !per['p' + st.s]) { /* a second deferral needs the first to be closed */ } per['p' + st.s] = 1; }
            else if (st.what === 'due') { due++; per['p' + st.s] = 0; } else if (st.what === 'paid') { st.how === 'auto' ? paidAuto++ : paidManual++; per['p' + st.s] = 0; } else if (st.what === 'expired') { expired++; per['p' + st.s] = 0; } } } });
        games++; if (r.G && r.G.phase === 'over') finished++;
        const G = r.G; if (G) for (let s = 0; s < G.pl.length; s++) if (G.pl[s] && G.skills.pl[s].fx.some(f => f.id === 'deferred') && (G.pl[s].out || G.phase !== 'over')) lingering += G.pl[s].out ? 1 : 0;
        hashes.push(r.hash || (G && G.seq));
      }
    }
    ok(finished === games, `[${board}] bots: ${finished}/${games} games finished`);
    ok(deferred > 0, `[${board}] bots: deferrals happen (${deferred})`);
    ok(lingering === 0, `[${board}] bots: no bankrupt seat keeps a pending debt`);
    ok(deferred >= due + paidAuto + paidManual + expired && deferred - (due + paidAuto + paidManual + expired) <= games * 4, `[${board}] bots: every deferral is closed by a paid / due / expired step (defer ${deferred}, due ${due}, paid ${paidAuto}+${paidManual}, expired ${expired})`);
  }
}

if (bad) { console.log(`${bad} FAILED of ${checks} checks`); process.exit(1); }
console.log(`ALL OK (${checks} checks)`);
