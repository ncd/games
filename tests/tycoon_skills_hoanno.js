// Hoãn Nợ (skill 26, ENG-5c, docs/design/skills-engine-integration.md §3.5 / §9.16, docs/design/team-skills.md §5): an ACTIVE skill of group 1. The holder activates it (windows: the debt step, and its own
// turn while it has a loan or a mortgage) and ALL its current debts are deferred at once for params.rounds of its own turns: the open mandatory debt (rent, tax, card fine) becomes a pending debt (same creditor,
// no interest, due at the start of its turn rounds + 1, paid by itself when the cash is there, payable early with { t: 'payDefer' }); the interest of the bank loan and of every mortgage is paused (the
// principal stays due on its schedule). Not usable while a deferral state exists; the state vanishes at once when everything deferred is repaid.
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
  const REGp = SK.byId.hoanno.params, XR = REGp.rounds, SKILL = { t: 'skill', id: 'hoanno' };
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
  // the debt step of the debtor (rent R, cash 0)
  const debtScene = (o = {}) => { const h = scene(o); throwAt(h, DEB, D, F); ok(h.G.step === 'debt' && h.G.turn === DEB && h.G.debt.amt === R, `${W} control: the debt step is open (${h.G.step}, ${h.G.debt && h.G.debt.amt})`); return h; };
  // the start of the debtor's next turn: the player before it ends its turn (the round advances)
  function nextStart(h) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = LAST; G.step = 'end'; G.again = false; G.doubles = 0; G.debt = null; G.visit = null; G.pick = null;
    use(h, LAST, { t: 'end' });
    return stepsFrom(h, n);
  }
  const toDeb = h => { const { G } = h; G.turn = DEB; G.step = 'roll'; G.again = false; G.doubles = 0; G.debt = null; G.visit = null; G.pick = null; G.pl[DEB].jail = 0; bind(h); };
  const listed = (h, s = DEB) => T.legalActions(h.G, s).some(a => a.t === 'skill' && a.id === 'hoanno');
  const recharged = h => { h.S.pl[DEB].rc.hoanno.q = []; };
  const act = h => { const n = h.log.length; const r = use(h, DEB, SKILL); return r ? stepsFrom(h, n) : null; };
  const loanOw = h => T.loanOwed(h.G.pl[DEB].loan, h.G.round);
  const must = (h, m) => ok(h.G.turn === DEB, `${W} ${m}: it is the debtor's turn (turn ${h.G.turn})`);
  const Y = CITIES.find(i => i !== X && SQ[i].g !== SQ[X].g);
  const withLoan = (o = {}) => { const h = fresh(Object.assign({ loan: true }, o)); toDeb(h); h.G.pl[DEB].cash = 3000; ok(use(h, DEB, { t: 'borrow', amt: 1000 }), `${W} control: borrow accepted`); return h; };
  const withMort = (o = {}) => { const h = fresh(Object.assign({ loan: true }, o)); toDeb(h); own(h, Y, DEB, 5); h.G.pl[DEB].cash = 100; ok(use(h, DEB, { t: 'mortgage', i: Y }), `${W} control: mortgage accepted`); return h; };

  // ═══ 1. the debt window: the debt is deferred ═══
  {
    const h = debtScene(), { G } = h, foe0 = G.pl[FOE].cash, tot0 = total(G);
    ok(T.liquid(G, DEB) >= R && G.pl[DEB].cash < R, `${W} control: payable only by selling`);
    ok(listed(h), `${W} the skill is listed in the debt step`);
    ok(!T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is not offered without a pending debt`);
    const st = act(h), d = hs(st, 'defer');
    ok(st !== null, `${W} the intent is accepted`);
    eq(st.filter(x => x.k === 'skill' && x.outcome === 'use'), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'use', window: 'debt' }], `${W} one use step, window debt`);
    eq(d, [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'defer', amt: R, due: XR + 1, left: XR, creditor: FOE, why: 'rent', i: X }], `${W} defer step`);
    eq(hs(st, 'interest').length, 0, `${W} no loan, no mortgage: no interest step`);
    ok(!st.some(x => x.k === 'sell' || x.k === 'bankrupt' || (x.k === 'pay' && x.why === 'rent')), `${W} no sale, no rent paid`);
    ok(G.step !== 'debt' && G.debt === null && !G.pl[DEB].out, `${W} the debt step is closed (${G.step})`);
    eq(mark(h), { id: 'deferred', to: FOE, amt: R, why: 'rent', i: X, turn: XR + 1 }, `${W} the state is a mark`);
    eq([G.pl[DEB].cash, G.pl[FOE].cash, total(G)], [0, foe0, tot0], `${W} no money moved: the creditor is not paid yet`);
    eq(h.S.pl[DEB].used.hoanno, 1, `${W} one use spent`);
    eq(K.nextCharge(h.S, DEB, 'hoanno'), h.S.round + 8, `${W} the recharge clock starts at the activation`);
    eq(h.metrics.filter(e => e.id === 'hoanno').map(e => [e.kind, e.value]), [['use', R]], `${W} telemetry: one use with the amount`);
    eq(T.netWorth(G, DEB), T.netWorth(scene().G, DEB) - R, `${W} the pending debt is a liability of the net worth`);
    ok(JSON.parse(JSON.stringify(G)).skills.pl[DEB].fx.length === 1, `${W} the mark survives serialisation`);
    eq(Object.keys(d[0]).sort(), ['amt', 'creditor', 'due', 'i', 'id', 'k', 'left', 'outcome', 's', 'what', 'why'], `${W} defer step fields`);
    ok(!listed(h), `${W} not listed again`);
  }
  // nothing is deferred by itself any more: the debt step opens for a holder who does not activate, even with cash for nothing else
  {
    const h = debtScene(); ok(!hs(stepsFrom(h, 0)).length && !mark(h), `${W} a passive roll deferred nothing: the skill is chosen, not automatic`);
    // the debt can still be paid the normal way
    const h2 = debtScene(); for (const i of CITIES.filter(j => h2.G.props[j].owner === DEB)) { if (h2.G.pl[DEB].cash >= R) break; use(h2, DEB, { t: 'sell', i }); }
    ok(use(h2, DEB, { t: 'pay' }) && !hs(stepsFrom(h2, 0)).length && !mark(h2), `${W} selling and paying the normal way leaves no state`);
  }
  for (const mode of ['solo', 'team']) {
    const h = debtScene({ mode, picks: [PICK, null, mode === 'team' ? ['dongsinh', 'hoancot'] : null, null] }), st = act(h);
    eq(hs(st, 'defer').length, 1, `${W} ${mode}: deferred`);
    ok(!st.some(x => x.k === 'skill' && (x.id === 'dongsinh' || x.id === 'hoancot')), `${W} ${mode}: an activation wastes no Viện Trợ / Hoán Cốt`);
  }
  {
    // Hoán Cốt's fullSale mark set before the debt step goes with the deferral (no debt, no sale at the better price)
    const h = debtScene({ picks: [['hoanno', 'hoancot'], null, null, null] }), { G } = h;
    ok(h.S.pl[DEB].fx.some(f => f.id === 'fullSale') && h.S.pl[DEB].used.hoancot === 1, `${W} Hoán Cốt fired before the debt step`);
    const st = act(h);
    ok(!h.S.pl[DEB].fx.some(f => f.id === 'fullSale') && st.some(x => x.k === 'skill' && x.id === 'hoancot' && x.outcome === 'end' && x.what === 'fullSale'), `${W} the fullSale mark ends with the debt step it served`);
  }

  // ═══ 2. tax debt (the bank is the creditor, pot) ═══
  {
    const h = scene(), { G } = h;
    own(h, X, -1, 0); G.turn = DEB; G.step = 'roll';
    G.pl[DEB].pos = (T.TAX_POS - 6 + T.N) % T.N; faces(h, [2, 4]);
    const pot0 = G.pot || 0, n = h.log.length; bind(h); h.ctl.apply(DEB, { t: 'roll' });
    ok(G.step === 'debt' && G.debt.why === 'tax', `${W} tax: the debt step is open`);
    const st = act(h), d = hs(st, 'defer');
    if (d.length) {
      eq([d[0].creditor, d[0].why], [-1, 'tax'], `${W} tax: deferred to the bank`);
      eq(G.pot || 0, pot0, `${W} tax: the pot gets nothing yet`);
      const amt = mark(h).amt; G.pl[DEB].cash = amt + 50;
      const st2 = nextStart(h);
      eq(st2.filter(x => x.k === 'pay' && x.why === 'tax').map(x => [x.s, x.to, x.amt]), [[DEB, -1, amt]], `${W} tax: paid at the next turn start`);
      eq((G.pot || 0) - pot0, amt, `${W} tax: the pot got it once`);
    } else ok(false, `${W} tax: no deferral (${JSON.stringify((st || []).map(x => x.k))})`);
  }

  // ═══ 3. who may use it, and when ═══
  {
    // roll step, no loan, no mortgage: no window. Not picked: nothing listed
    const h = fresh(); toDeb(h);
    ok(!listed(h) && !use(h, DEB, SKILL), `${W} the roll step without a loan or mortgage: no window`);
    const h0 = mk(T, { picks: [null, null, null, null] }); h0.S.pl[DEB].ids = []; const hd = (() => { rich(h0); own(h0, X, FOE, XLV); h0.G.pl[DEB].cash = 0; throwAt(h0, DEB, D, F); return h0; })();
    ok(hd.G.step === 'debt' && !listed(hd) && !use(hd, DEB, SKILL), `${W} not picked: not listed, refused`);
    // an unpayable debt: no debt step, nothing to defer (instant bankruptcy)
    const hb = fresh(); own(hb, X, FOE, XLV); hb.G.pl[DEB].cash = 0; own(hb, CITIES.find(i => i !== X), DEB, 1);
    const stb = throwAt(hb, DEB, D, F); ok(hb.G.pl[DEB].out && stb.some(x => x.k === 'bankrupt') && !hs(stb).length && !hb.S.pl[DEB].used.hoanno, `${W} an unpayable debt is not deferrable (instant bankruptcy)`);
    // sealed: the debt step opens, nothing is listed, the intent is refused, no use spent
    const hs1 = debtScene(); K.addMark(hs1.S, DEB, { id: 'seal', by: FOE, untilRound: 50 });
    ok(!listed(hs1) && !use(hs1, DEB, SKILL) && !hs1.S.pl[DEB].used.hoanno && hs1.G.step === 'debt', `${W} sealed: not listed, refused, the debt step stays`);
    // a wrong seat / a wrong step
    const h3 = debtScene(); ok(!use(h3, FOE, SKILL), `${W} another seat cannot use it`);
    const h4 = withLoan(); h4.G.step = 'visit'; ok(!listed(h4) && !use(h4, DEB, SKILL), `${W} not in the visit step`);
    const h5 = withLoan(); h5.G.turn = FOE; ok(!listed(h5, DEB) && !use(h5, DEB, SKILL), `${W} not out of turn`);
    // an operand is refused
    const h6 = debtScene(); ok(!use(h6, DEB, { t: 'skill', id: 'hoanno', target: FOE }) && !use(h6, DEB, { t: 'skill', id: 'hoanno', opt: 1 }), `${W} operands are refused`);
    // a loan due is not a mandatory payment: no debt step, nothing deferred by itself
    const h7 = scene({ loan: true }); h7.G.round = 3; h7.G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 };
    const st7 = nextStart(h7); ok(st7.some(x => x.k === 'loanDue') && !hs(st7).length && !mark(h7), `${W} a loan due is settled as before, nothing is deferred`);
  }

  // ═══ 4. the grace period: auto payment, due turn, the turn goes on, no second deferral ═══
  {
    const h = debtScene(), { G } = h; act(h);
    G.pl[DEB].cash = R + 70; const tot0 = total(G), foe0 = G.pl[FOE].cash;
    const st = nextStart(h);
    must(h, 'auto');
    eq(st.filter(x => x.k === 'pay' && x.why === 'rent').map(x => [x.s, x.to, x.amt, x.i]), [[DEB, FOE, R, X]], `${W} auto: one rent payment step`);
    eq(hs(st, 'paid').map(x => [x.amt, x.creditor, x.how]), [[R, FOE, 'auto']], `${W} auto: paid step`);
    eq([G.pl[FOE].cash - foe0, G.pl[DEB].cash, total(G) - tot0], [R, 70, 0], `${W} auto: the creditor got the rent once, the total is conserved`);
    ok(!mark(h) && G.step === 'roll' && G.turn === DEB, `${W} auto: the state is gone at once (no timer left), the turn goes on`);
    eq(hs(st, 'clear').length, 0, `${W} auto: the paid step already tells it (no clear step)`);
    ok(st.findIndex(x => x.k === 'pay') < st.findIndex(x => x.k === 'skill' && x.what === 'paid'), `${W} auto: the pay step comes before the paid step`);
  }
  {
    // x = 2: turns 1 and 2 only check the cash; the debt falls due at the start of turn 3 (debt step), the turn resumes after it; no second deferral even when the charge is back
    const h = debtScene(), { G } = h; act(h);
    let st = nextStart(h);
    ok(G.turn === DEB && G.step === 'roll' && mark(h) && !hs(st).length, `${W} due: turn 1 passes (nothing to pay, not due)`);
    st = nextStart(h);
    ok(G.turn === DEB && G.step === 'roll' && mark(h) && !hs(st).length, `${W} due: turn 2 passes`);
    recharged(h); h.metrics.length = 0;
    st = nextStart(h);
    eq(hs(st, 'due').map(x => [x.amt, x.creditor]), [[R, FOE]], `${W} due: turn 3 falls due`);
    ok(st.some(x => x.k === 'debt' && x.s === DEB && x.amt === R && x.to === FOE && x.why === 'rent'), `${W} due: the debt step of the normal flow`);
    ok(G.step === 'debt' && G.turn === DEB && G.debt && G.debt.amt === R && !mark(h) && G.resume === DEB, `${W} due: the debt step is open, no state, resume noted`);
    ok(G.debt.nd === true && !listed(h) && !use(h, DEB, SKILL), `${W} due: the skill (charge back) is not offered on a debt that fell due (no second deferral)`);
    eq(h.metrics.filter(e => e.id === 'hoanno').map(e => [e.kind, e.value]), [['wasted', R]], `${W} due: telemetry 'wasted'`);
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
    G.turn = DEB; G.step = 'roll'; G.pl[DEB].pos = F; faces(h, D); h.ctl.apply(DEB, { t: 'roll' }); ok(use(h, DEB, SKILL), `${W} rounds ${x}: activated`);
    const m0 = mark(h); ok(m0 && m0.turn === x + 1, `${W} rounds ${x}: due at turn ${x + 1} (${m0 && m0.turn})`);
    let dueAt = 0;
    for (let k = 1; k <= x + 1; k++) { const n = h.log.length; G.turn = LAST; G.step = 'end'; G.debt = null; bind(h); h.ctl.apply(LAST, { t: 'end' }); if (stepsFrom(h, n).some(y => y.k === 'skill' && y.what === 'due')) { dueAt = k; break; } }
    eq(dueAt, x + 1, `${W} rounds ${x}: falls due at the start of turn ${x + 1}`);
  }

  // ═══ 5. payDefer, the creditor, the holder leaving ═══
  {
    const h = debtScene(), { G } = h; act(h);
    ok(!use(h, DEB, { t: 'payDefer' }), `${W} payDefer refused (not the debtor's turn)`);
    toDeb(h); G.step = 'end';
    ok(!use(h, DEB, { t: 'payDefer' }), `${W} payDefer refused without the cash`);
    G.pl[DEB].cash = R + 30; const foe0 = G.pl[FOE].cash, n = h.log.length;
    ok(T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is listed with the cash (end step)`);
    G.step = 'roll'; ok(T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} payDefer is listed with the cash (roll step)`);
    ok(use(h, DEB, { t: 'payDefer' }), `${W} payDefer accepted`);
    const st = stepsFrom(h, n);
    eq(hs(st, 'paid').map(x => [x.amt, x.creditor, x.how]), [[R, FOE, 'manual']], `${W} payDefer: paid step`);
    eq([G.pl[FOE].cash - foe0, G.pl[DEB].cash, !!mark(h), G.step, G.turn], [R, 30, false, 'roll', DEB], `${W} payDefer: money and state (the state is gone at once)`);
    ok(!use(h, DEB, { t: 'payDefer' }), `${W} payDefer refused with nothing pending`);
    ok(h.S.pl[DEB].used.hoanno === 1 && K.nextCharge(h.S, DEB, 'hoanno') !== null, `${W} an early repayment does not refund the charge`);
    ok(!listed(h), `${W} the charge is not back yet`);
    recharged(h); ok(!listed(h), `${W} charge back, no debt, no loan: no window`);
    const h2 = debtScene(); act(h2); toDeb(h2); h2.G.pl[DEB].cash = R; h2.G.step = 'visit'; ok(!use(h2, DEB, { t: 'payDefer' }), `${W} payDefer refused outside roll / end`);
  }
  {
    // the creditor went bankrupt in the meantime: the debt is void, the turn is not blocked
    const h = debtScene(), { G } = h; act(h); G.pl[FOE].out = true;
    const st = nextStart(h);
    eq(hs(st, 'expired').map(x => [x.why, x.creditor, x.amt]), [['creditor', FOE, R]], `${W} creditor out: expired step`);
    ok(!mark(h) && !st.some(x => x.k === 'pay') && G.turn === DEB && G.step === 'roll', `${W} creditor out: nothing is paid, the turn goes on`);
  }
  {
    // creditor out while a loan is paused: the pending debt is void, the interest pause (and the state) goes on until its own end
    const h = scene({ loan: true }), { G } = h; G.pl[DEB].loan = { amt: 500, from: G.round, due: G.round + T.LOAN_ROUNDS }; throwAt(h, DEB, D, F); act(h); G.pl[FOE].out = true;
    const st = nextStart(h);
    ok(hs(st, 'expired').length === 1 && !!mark(h) && mark(h).amt === 0 && !!G.pl[DEB].loan.pause, `${W} creditor out with a paused loan: the debt expires, the pause stays`);
    nextStart(h); eq(hs(nextStart(h)).map(x => x.what), ['resume'], `${W} creditor out with a paused loan: the pause ends on time`);
  }
  {
    // the holder goes bankrupt through another debt: the state goes with it and its creditor gets nothing
    const h = debtScene(), { G } = h; act(h);
    const n = h.log.length;
    for (const i of CITIES) if (G.props[i].owner === DEB) G.props[i].owner = -1;
    own(h, Y, 3, 5); G.pl[DEB].cash = 0; G.turn = DEB; G.step = 'roll'; G.pl[DEB].pos = Y - 6; G.again = false; faces(h, D); bind(h);
    h.ctl.apply(DEB, { t: 'roll' });
    const st = stepsFrom(h, n);
    ok(G.pl[DEB].out && st.some(x => x.k === 'bankrupt') && hs(st, 'expired').some(x => x.why === 'bankrupt' && x.amt === R && x.creditor === FOE) && !mark(h), `${W} bankrupt: the pending debt expires with the holder`);
  }
  {
    // a frozen turn does not check the debt (it is postponed to the next real turn)
    const h = debtScene(), { G } = h; act(h); G.pl[DEB].cash = R + 10;
    K.addMark(h.S, DEB, { id: 'freeze', by: FOE, turn: 1, last: 1 });
    const st = nextStart(h);
    ok(!hs(st).length && !!mark(h) && G.turn !== DEB, `${W} frozen: no payment at a skipped turn start`);
    const st2 = nextStart(h);
    eq(hs(st2, 'paid').length, 1, `${W} frozen: the debt is paid at the next real turn start`);
  }

  // ═══ 6. the interest of a bank loan (the turn window) ═══
  {
    const h = withLoan(), { G } = h, L = G.pl[DEB].loan, r0 = G.round, owed0 = loanOw(h), base = h.G.pl[DEB].cash, tot0 = total(G);
    eq([L.amt, L.from, L.due, owed0], [1000, r0, r0 + T.LOAN_ROUNDS, 1000 + 50 * 1], `${W} control: a fresh loan of 1000 owes 1050`);
    ok(listed(h), `${W} the loan opens the turn window`);
    const st = act(h);
    eq(st.filter(x => x.k === 'skill' && x.outcome === 'use'), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'use', window: 'turn' }], `${W} loan: use step, window turn`);
    eq(hs(st), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'interest', due: XR + 1, left: XR, loan: true, owed: owed0, mort: 0 }], `${W} loan: one interest step`);
    eq(mark(h), { id: 'deferred', to: -1, amt: 0, why: '', i: -1, turn: XR + 1 }, `${W} loan: the state has no fixed debt`);
    eq([G.pl[DEB].cash, total(G)], [base, tot0], `${W} loan: no money moves at the activation`);
    ok(G.pl[DEB].loan.pause && G.pl[DEB].loan.pause.at === r0 && G.pl[DEB].loan.due === r0 + T.LOAN_ROUNDS, `${W} loan: paused, the principal due round is untouched`);
    ok(!listed(h) && !use(h, DEB, SKILL), `${W} loan: not offered again`);
    recharged(h); ok(!listed(h) && !use(h, DEB, SKILL), `${W} loan: even with the charge back, no second activation while the state exists`);
    // the interest stands still for XR own turns, runs again at turn XR + 1 from where it stopped
    const seen = [];
    for (let k = 1; k <= XR; k++) { const s2 = nextStart(h); seen.push([G.round, loanOw(h), hs(s2).length]); }
    eq(seen.map(x => x[1]), Array(XR).fill(owed0), `${W} loan: the amount owed stays ${owed0} for ${XR} own turns (rounds ${seen.map(x => x[0])})`);
    eq(seen.map(x => x[2]), Array(XR).fill(0), `${W} loan: no step in the grace turns`);
    ok(!!mark(h) && !!G.pl[DEB].loan.pause, `${W} loan: the state is still there at turn ${XR}`);
    const s3 = nextStart(h);
    eq(hs(s3), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'resume', why: 'time', loan: true, mort: 0 }], `${W} loan: the pause ends at the start of turn ${XR + 1}`);
    ok(!mark(h) && !G.pl[DEB].loan.pause && G.pl[DEB].loan.skew === G.round - r0, `${W} loan: the state is gone, the paused rounds are booked (skew ${G.pl[DEB].loan.skew})`);
    eq(loanOw(h), owed0, `${W} loan: it owes what it owed when it was paused`);
    nextStart(h); eq(loanOw(h), owed0 + 50, `${W} loan: one round later the interest has grown by one step (it runs again)`);
    ok(G.pl[DEB].loan.due === r0 + T.LOAN_ROUNDS, `${W} loan: the principal is still due on the same round`);
    // the skill can be used again once its charge is back and nothing is deferred
    recharged(h); toDeb(h); ok(listed(h) && use(h, DEB, SKILL), `${W} loan: a new activation is possible after the state ended (charge back)`);
  }
  {
    // repaying the loan while paused: exactly the paused amount, and the state vanishes at once with it
    const h = withLoan(), { G } = h; act(h); nextStart(h); toDeb(h);
    const cash0 = G.pl[DEB].cash, owed0 = loanOw(h), n = h.log.length;
    ok(T.legalActions(G, DEB).some(a => a.t === 'repay'), `${W} repay is listed`);
    ok(use(h, DEB, { t: 'repay' }), `${W} repay accepted`);
    const st = stepsFrom(h, n);
    eq([cash0 - G.pl[DEB].cash, G.pl[DEB].loan], [owed0, null], `${W} repay: the loan costs ${owed0} (no interest for the paused rounds)`);
    ok(!mark(h), `${W} repay: the state is gone at once, no leftover timer`);
    eq(hs(st), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'clear', why: 'repaid' }], `${W} repay: one clear step`);
    // its charge is spent for the usual time, but a new loan and a returned charge may start a new deferral
    ok(!listed(h), `${W} repay: the charge is not refunded`);
    recharged(h); toDeb(h); G.pl[DEB].cash = 2000; ok(use(h, DEB, { t: 'borrow', amt: 500 }) && listed(h), `${W} repay: charge back and a new loan: usable again`);
  }
  {
    // a loan that falls due while paused is collected on its schedule, for the paused amount; the state goes with it
    const h = scene({ loan: true }), { G } = h; G.round = 2; G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 }; G.pl[DEB].cash = 5000; toDeb(h);
    const owed2 = loanOw(h); ok(listed(h) && use(h, DEB, SKILL), `${W} due loan: activated at round 2`);
    const cash0 = G.pl[DEB].cash, st = nextStart(h);
    eq(st.filter(x => x.k === 'repay' && x.due).map(x => x.amt), [owed2], `${W} due loan: the principal falls due on schedule and costs the paused amount ${owed2}`);
    eq(cash0 - G.pl[DEB].cash, owed2, `${W} due loan: cash paid once`);
    ok(!mark(h) && G.pl[DEB].loan === null, `${W} due loan: the state vanished with the loan`);
  }

  // ═══ 7. mortgages, and mixed debts ═══
  {
    const h = withMort(), { G } = h, m0 = G.props[Y].mort, r0 = G.round, back0 = T.mortBack(m0, r0);
    ok(listed(h), `${W} a mortgage opens the turn window`);
    const st = act(h);
    eq(hs(st), [{ k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'interest', due: XR + 1, left: XR, loan: false, owed: 0, mort: 1 }], `${W} mortgage: one interest step`);
    ok(G.props[Y].mort.pause && G.props[Y].mort.due === m0.due && G.props[Y].mort.amt === m0.amt, `${W} mortgage: paused, principal and due round untouched`);
    nextStart(h);
    eq(T.mortBack(G.props[Y].mort, G.round), back0, `${W} mortgage: the redemption price stays ${back0} while paused`);
    toDeb(h); G.pl[DEB].cash = back0 + 5; const n = h.log.length;
    ok(T.legalActions(G, DEB).some(a => a.t === 'redeem' && a.i === Y) && use(h, DEB, { t: 'redeem', i: Y }), `${W} mortgage: redeem accepted`);
    eq([G.pl[DEB].cash, G.props[Y].mort === undefined], [5, true], `${W} mortgage: redeeming within the window costs no extra interest`);
    ok(!mark(h), `${W} mortgage: the state is gone at once`);
    eq(hs(stepsFrom(h, n)).map(x => x.what), ['clear'], `${W} mortgage: one clear step`);
  }
  {
    // the pause ends in time: the mortgage interest runs again from where it stopped
    const h = withMort(), { G } = h, r0 = G.round, back0 = T.mortBack(G.props[Y].mort, r0); act(h);
    for (let k = 1; k <= XR; k++) nextStart(h);
    eq(T.mortBack(G.props[Y].mort, G.round), back0, `${W} mortgage: still ${back0} at turn ${XR}`);
    const st = nextStart(h);
    eq(hs(st).map(x => [x.what, x.why, x.loan, x.mort]), [['resume', 'time', false, 1]], `${W} mortgage: resumes at turn ${XR + 1}`);
    ok(!mark(h) && !G.props[Y].mort.pause, `${W} mortgage: the state is gone`);
    nextStart(h); ok(T.mortBack(G.props[Y].mort, G.round) > back0, `${W} mortgage: the interest grows again`);
  }
  {
    // mixed: a rent in the debt step together with a loan and a mortgage: all three at once
    const h = scene({ loan: true }), { G } = h; own(h, Y, DEB, 5); G.props[Y].mort = { amt: 400, from: G.round, due: G.round + T.MORT_ROUNDS }; G.pl[DEB].loan = { amt: 500, from: G.round, due: G.round + T.LOAN_ROUNDS };
    throwAt(h, DEB, D, F); ok(G.step === 'debt', `${W} mixed: the debt step is open`);
    const owed0 = loanOw(h), st = act(h);
    eq(hs(st).map(x => x.what), ['defer', 'interest'], `${W} mixed: defer and interest steps`);
    eq(hs(st, 'interest')[0], { k: 'skill', id: 'hoanno', s: DEB, outcome: 'effect', what: 'interest', due: XR + 1, left: XR, loan: true, owed: owed0, mort: 1 }, `${W} mixed: interest step`);
    ok(G.pl[DEB].loan.pause && G.props[Y].mort.pause && mark(h).amt === R, `${W} mixed: the fixed debt, the loan and the mortgage are all deferred`);
    // pay the fixed debt early: the state stays (interest still paused)
    toDeb(h); G.pl[DEB].cash = R + 3000; const n = h.log.length;
    ok(use(h, DEB, { t: 'payDefer' }), `${W} mixed: payDefer accepted`);
    ok(!!mark(h) && mark(h).amt === 0 && !!G.pl[DEB].loan.pause, `${W} mixed: a partial repayment keeps the state (amount 0, interest still paused)`);
    eq(hs(stepsFrom(h, n)).map(x => x.what), ['paid'], `${W} mixed: only a paid step`);
    ok(!listed(h) && !T.legalActions(G, DEB).some(a => a.t === 'payDefer'), `${W} mixed: not usable again, nothing left to pay early`);
    // repay the loan: still a mortgage under the pause
    ok(use(h, DEB, { t: 'repay' }) && !!mark(h), `${W} mixed: the loan repaid, the state stays (the mortgage is still paused)`);
    // redeem the mortgage: everything is repaid, the state is gone
    const n2 = h.log.length; ok(use(h, DEB, { t: 'redeem', i: Y }) && !mark(h), `${W} mixed: the mortgage redeemed, the state is gone`);
    eq(hs(stepsFrom(h, n2)).map(x => x.what), ['clear'], `${W} mixed: one clear step`);
  }
  {
    // mixed, due time: the fixed debt falls due and the interest resumes at the same moment
    const h = scene({ loan: true }), { G } = h; G.pl[DEB].loan = { amt: 500, from: G.round, due: G.round + T.LOAN_ROUNDS };
    throwAt(h, DEB, D, F); act(h); const owed0 = loanOw(h);
    for (let k = 1; k <= XR; k++) nextStart(h);
    const st = nextStart(h);
    eq(hs(st).map(x => x.what), ['resume', 'due'], `${W} mixed due: resume, then due`);
    ok(G.step === 'debt' && !mark(h) && !G.pl[DEB].loan.pause && loanOw(h) === owed0, `${W} mixed due: the debt step opens (no deferral), the loan resumes at ${owed0}`);
  }
  {
    // the loan interest is paused, the holder goes bankrupt: the state expires and the loan goes with the seat
    const h = withLoan(), { G } = h; act(h);
    for (const i of CITIES) if (G.props[i].owner === DEB) G.props[i].owner = -1;
    own(h, Y, 3, 5); G.pl[DEB].cash = 0; G.turn = DEB; G.step = 'roll'; G.pl[DEB].pos = Y - 6; faces(h, D); bind(h); const n = h.log.length;
    h.ctl.apply(DEB, { t: 'roll' });
    const st = stepsFrom(h, n);
    ok(G.pl[DEB].out && !mark(h) && hs(st, 'expired').some(x => x.why === 'bankrupt' && x.amt === 0), `${W} bankrupt with a paused loan: expired step, no state`);
  }
  {
    // Đóng Băng on the holder: the frozen turn does not end the pause; it ends at the next real turn
    const h = withLoan(), { G } = h, owed0 = loanOw(h); act(h);
    for (let k = 1; k <= XR; k++) nextStart(h);
    K.addMark(h.S, DEB, { id: 'freeze', by: FOE, turn: XR + 1, last: XR + 1 });
    const st = nextStart(h);
    ok(G.turn !== DEB && !hs(st).length && !!mark(h) && loanOw(h) === owed0, `${W} frozen: the frozen turn leaves the pause as it is`);
    const st2 = nextStart(h);
    eq(hs(st2).map(x => x.what), ['resume'], `${W} frozen: the pause ends at the next real turn`);
    eq(loanOw(h), owed0, `${W} frozen: nothing was charged for the extra paused round`);
  }
  {
    // Khóa Kỹ Năng placed after the activation does not undo it
    const h = withLoan(), { G } = h; act(h); K.addMark(h.S, DEB, { id: 'seal', by: FOE, untilRound: 50 });
    ok(!!mark(h) && !!G.pl[DEB].loan.pause, `${W} a seal after the activation keeps the state`);
    for (let k = 1; k <= XR; k++) nextStart(h);
    eq(hs(nextStart(h)).map(x => x.what), ['resume'], `${W} the pause still ends on time while sealed`);
  }

  // ═══ 8. interactions ═══
  {
    // due debt: Hoán Cốt fires at the due time (it was spent before the debt step for the first debt only if still charged)
    const h = debtScene({ picks: [['hoanno', 'hoancot'], null, null, null] }), { G } = h; act(h); recharged(h); h.S.pl[DEB].rc.hoancot.q = [];
    nextStart(h); nextStart(h);
    const st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'hoancot' && x.what === 'fullSale') && G.step === 'debt', `${W} Hoán Cốt fires when the debt falls due`);
    ok(st.findIndex(x => x.k === 'skill' && x.what === 'due') < st.findIndex(x => x.k === 'skill' && x.id === 'hoancot'), `${W} due before the Hoán Cốt step`);
  }
  {
    // team: Viện Trợ of the teammate pays at the due time; Chia Lộc of the creditor's team runs when the rent is really paid, not when it is deferred
    const h = debtScene({ mode: 'team', picks: [PICK, ['tamlinh', 'bequan'], ['dongsinh', 'bequan'], ['tamlinh', 'bequan']] }), { G } = h; G.pl[MATE].cash = 3000;
    ok(T.teamOf(G, DEB) === T.teamOf(G, MATE) && T.teamOf(G, FOE) === T.teamOf(G, 3), `${W} team: seats ${DEB} and ${MATE} are teammates, ${FOE} and 3 too`);
    ok(h.S.pl[MATE].used.dongsinh === 1, `${W} team: the aid of the teammate fired before the debt step, as the hook order says (the skill is chosen after the automatic aids)`);
    const mate0 = G.pl[3].cash, st0 = act(h);
    ok(hs(st0, 'defer').length === 1 && !st0.some(x => x.id === 'dongsinh' || x.id === 'tamlinh') && G.pl[3].cash === mate0, `${W} team: the activation moves nothing (no share for the creditor's team)`);
    h.S.pl[MATE].rc.dongsinh.q = []; G.pl[MATE].cash = 3000;
    nextStart(h); nextStart(h);
    const mateBefore = G.pl[MATE].cash, st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'dongsinh' && x.what === 'aid' && x.on === DEB), `${W} team: Viện Trợ runs at the due time`);
    ok(G.pl[MATE].cash < mateBefore && G.step === 'debt', `${W} team: the teammate paid and the rest is the normal debt step`);
    ok(st.filter(x => x.k === 'skill' && x.what === 'due').length === 1, `${W} team: one due step`);
    // Viện Trợ before the debt step does not make the holder lose the skill: with the aid enough, the rent is paid and the turn goes on
    const h2 = debtScene({ mode: 'team', picks: [PICK, ['tamlinh', 'bequan'], ['dongsinh', 'bequan'], ['tamlinh', 'bequan']] }); act(h2); h2.G.pl[DEB].cash = R + 20;
    const paidSt = nextStart(h2); ok(hs(paidSt, 'paid').length === 1 && paidSt.some(x => x.k === 'skill' && x.id === 'tamlinh') === paidSt.some(x => x.k === 'skill' && x.id === 'tamlinh' && x.money), `${W} team: the rent paid later runs the payment hooks (Chia Lộc steps, if any, come with the real payment)`);
  }
  {
    // payment hooks fire when the rent is really paid (Hoàn Tiền of the debtor)
    const h = debtScene({ picks: [['hoanno', 'kimdan'], null, null, null] }), { G } = h;
    const st0 = act(h);
    ok(hs(st0, 'defer').length === 1 && !st0.some(x => x.id === 'kimdan'), `${W} Hoàn Tiền: nothing is refunded while the debt is deferred`);
    G.pl[DEB].cash = R + 10; const st = nextStart(h);
    ok(st.some(x => x.k === 'skill' && x.id === 'kimdan' && x.what === 'refund') === (R >= K.share(h.S.v0, SK.byId.kimdan.params.minPaymentV0, 1)), `${W} Hoàn Tiền: refunded when the rent is paid`);
  }
  {
    // a loan due at the same turn start is settled before the deferred debt; an auction blocks payDefer
    const h = debtScene({ loan: true }), { G } = h; act(h);
    G.round = 3; G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 }; G.pl[DEB].cash = 1000 + R + 500;
    const lo = T.loanOwed(G.pl[DEB].loan, 4), st = nextStart(h);
    ok(st.findIndex(x => x.k === 'loanDue') >= 0 && st.findIndex(x => x.k === 'loanDue') < st.findIndex(x => x.k === 'skill' && x.what === 'paid'), `${W} loan due first, then the pending debt`);
    ok(G.pl[DEB].cash === 1000 + R + 500 - lo - R, `${W} both paid exactly once (cash ${G.pl[DEB].cash})`);
    const h2 = debtScene(); act(h2); toDeb(h2); h2.G.pl[DEB].cash = R; h2.G.auc = { id: 1, s: FOE, i: X, val: 100, floor: 50, bid: 0, by: -1, left: 1000 };
    ok(!use(h2, DEB, { t: 'payDefer' }) && !!mark(h2), `${W} payDefer is refused while an auction runs`);
    const h3 = withLoan(); h3.G.auc = { id: 1, s: FOE, i: X, val: 100, floor: 50, bid: 0, by: -1, left: 1000 };
    ok(!listed(h3) && !use(h3, DEB, SKILL), `${W} the skill is refused while an auction runs`);
  }
  {
    // resync: a copy of the state in the middle of the grace period (fixed debt and paused loan) plays the same future
    const h = scene({ loan: true }); h.G.pl[DEB].loan = { amt: 500, from: h.G.round, due: h.G.round + T.LOAN_ROUNDS }; throwAt(h, DEB, D, F); act(h);
    const copy = JSON.parse(JSON.stringify(h.G)), h2 = { T, G: copy, S: copy.skills, rng: rngOf(1), log: [], metrics: [] };
    h2.ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => h2.log.push(ev) }); h2.ctl.setG(copy);
    eq(JSON.stringify(copy.pl[DEB].loan), JSON.stringify(h.G.pl[DEB].loan), `${W} resync: the paused loan survives serialisation`);
    for (const k of [h, h2]) { k.G.pl[DEB].cash = R + 5; }
    const a = nextStart(h), b = nextStart(h2);
    eq(b.filter(x => x.k === 'pay').map(x => x.amt), a.filter(x => x.k === 'pay').map(x => x.amt), `${W} a copy of the state replays the payment`);
    eq(b.filter(x => x.k === 'skill').map(x => x.what), a.filter(x => x.k === 'skill').map(x => x.what), `${W} a copy of the state replays the skill steps`);
    for (let k = 0; k < XR; k++) { nextStart(h); nextStart(h2); }
    eq([h2.G.pl[DEB].loan, !!h2.G.skills.pl[DEB].fx.length], [h.G.pl[DEB].loan, !!h.G.skills.pl[DEB].fx.length], `${W} a copy of the state ends the pause the same way`);
  }
  {
    // ENG-5c fix (2026-12-25): in the debt window the skill is legal only while the debt is still unpaid (cash < amount). After borrowing enough to pay, the debt step stays open but the skill is refused
    const h = debtScene({ loan: true }), { G } = h;
    G.pl[DEB].cash = R - 10; ok(listed(h), `${W} debt window: cash below the debt (${R - 10} < ${R}): listed`);
    G.pl[DEB].cash = R; ok(!listed(h) && !use(h, DEB, SKILL), `${W} debt window: cash equal to the debt: refused`);
    const e = debtScene({ loan: true }), E = e.G; E.pl[DEB].cash = 0; E.pl[FOE].cash = 1000;
    ok(listed(e), `${W} exp1: debt ${R}, cash 0: listed`);
    ok(use(e, DEB, { t: 'borrow', amt: T.LOAN_PKGS.find(x => x >= R + 100) || T.LOAN_PKGS[T.LOAN_PKGS.length - 1] }) && E.step === 'debt' && E.pl[DEB].cash >= R, `${W} exp1: after borrowing the debt step is still open with cash ${E.pl[DEB].cash}`);
    const foe1 = E.pl[FOE].cash, n = e.log.length;
    ok(!listed(e) && !use(e, DEB, SKILL), `${W} exp1: cash >= debt after borrowing: the skill is refused`);
    ok(E.step === 'debt' && !!E.debt && !mark(e) && !e.S.pl[DEB].used.hoanno && E.pl[FOE].cash === foe1 && !E.pl[DEB].loan.pause && !stepsFrom(e, n).length, `${W} exp1: refused: debt step, creditor, loan interest and the use are untouched`);
    // paying the debt the normal way closes the step; the turn window then pauses the loan interest but defers no fixed debt
    ok(use(e, DEB, { t: 'pay' }) && E.step === 'roll' && E.debt === null, `${W} exp1: the debt is paid normally (${E.step})`);
    toDeb(e); ok(listed(e), `${W} exp1: on its next turn the loan opens the turn window`);
    const n2 = e.log.length; ok(use(e, DEB, SKILL), `${W} exp1: turn window accepted`);
    const st2 = stepsFrom(e, n2);
    eq([hs(st2, 'defer').length, hs(st2, 'interest').length, mark(e).amt, mark(e).to], [0, 1, 0, -1], `${W} exp1: the turn window pauses the interest and defers no fixed debt`);
    ok(!!E.pl[DEB].loan.pause, `${W} exp1: loan interest paused`);
  }
  {
    // the interest pause branch of deferring(): while only the pause state remains (no fixed debt), a NEW unpaused mortgage opens the turn window again, but the skill must stay refused even with the charge back
    const h = withLoan(), { G } = h; act(h);
    ok(!!mark(h) && mark(h).amt === 0 && !!G.pl[DEB].loan.pause, `${W} pause only: the state has no fixed debt and the loan is paused`);
    recharged(h); own(h, Y, DEB, 5); G.pl[DEB].cash = Math.max(G.pl[DEB].cash, 100);
    ok(use(h, DEB, { t: 'mortgage', i: Y }) && !!G.props[Y].mort && !G.props[Y].mort.pause, `${W} pause only: a mortgage taken during the pause is not paused`);
    ok(!listed(h) && !use(h, DEB, SKILL), `${W} pause only: re-activation refused while only the pause state remains (charge back, new mortgage)`);
    ok(!G.props[Y].mort.pause && h.S.pl[DEB].used.hoanno === 1, `${W} pause only: the new mortgage stays unpaused`);
  }
  {
    // the room intent: { t: 'skill', id: 'hoanno' } goes through apply; legalActions lists exactly the accepted skill actions in each window
    const h = debtScene(); const acts = T.legalActions(h.G, DEB).filter(a => a.t === 'skill' && a.id === 'hoanno'); eq(acts, [SKILL], `${W} legalActions: the skill in the debt step`);
    const h2 = withLoan(); eq(T.legalActions(h2.G, DEB).filter(a => a.t === 'skill' && a.id === 'hoanno'), [SKILL], `${W} legalActions: the skill in the turn window`);
  }
}

// ═══ 9. all-computer games with the skill in every seat: no deferral state is ever left behind, the games finish, the replay is identical ═══
{
  const { runGame, botSeats } = require('../balance/runner.js');
  for (const board of BOARDS) {
    const T = load(board);
    const cnt = { use: 0, useDebt: 0, useTurn: 0, defer: 0, interest: 0, resume: 0, clear: 0, due: 0, paidAuto: 0, paidManual: 0, expired: 0 };
    let games = 0, finished = 0, lingering = 0, repeat = 0;
    for (let g = 0; g < 24; g++) {
      for (const mode of ['solo', 'team']) {
        const n = mode === 'team' ? 4 : 2 + (g % 3), seed = hash32('hoanno/' + board + '/' + g + mode);
        const seats = botSeats(T, n); seats.forEach((x, s) => { if (x) x.skills = s % 2 ? ['hoanno', 'kimdan'] : ['hoanno', 'hoancot']; });
        const play = () => runGame(T, { seed: makeRng(seed), seats: botSeats(T, n).map((x, s) => x && Object.assign(x, { skills: s % 2 ? ['hoanno', 'kimdan'] : ['hoanno', 'hoancot'] })), maxRound: 25, opts: Object.assign({ skills: true, noEv: false, mortOn: true, aucOn: true, loanOn: true }, mode === 'team' ? { mode: 'team' } : {}),
          onCommit: ev => { for (const st of ev.steps || []) if (st.k === 'skill' && st.id === 'hoanno') {
            if (st.outcome === 'use') { cnt.use++; st.window === 'debt' ? cnt.useDebt++ : cnt.useTurn++; }
            else if (st.what === 'paid') st.how === 'auto' ? cnt.paidAuto++ : cnt.paidManual++; else if (cnt[st.what] !== undefined) cnt[st.what]++; } } });
        const r = play();
        games++; if (r.G && r.G.phase === 'over') finished++;
        const G = r.G; if (G) for (let s = 0; s < G.pl.length; s++) if (G.pl[s] && G.pl[s].out && G.skills.pl[s].fx.some(f => f.id === 'deferred')) lingering++;
        if (g < 4) { const r2 = play(); if (r2.hash === r.hash) repeat++; else fail(`[${board}] bots: game ${g} ${mode} is not deterministic`); }
      }
    }
    ok(finished === games, `[${board}] bots: ${finished}/${games} games finished`);
    ok(cnt.use > 0 && cnt.defer > 0, `[${board}] bots: the skill is used (${JSON.stringify(cnt)})`);
    ok(lingering === 0, `[${board}] bots: no bankrupt seat keeps a deferral state`);
    ok(cnt.defer >= cnt.due + cnt.paidAuto + cnt.paidManual + cnt.expired && cnt.defer - (cnt.due + cnt.paidAuto + cnt.paidManual + cnt.expired) <= games * 4, `[${board}] bots: every deferred debt ends with a paid / due / expired step (${JSON.stringify(cnt)})`);
    console.log(`[${board}] bots: ${games} games, ${repeat} replayed identically; steps ${JSON.stringify(cnt)}`);
  }
}

if (bad) { console.log(`${bad} FAILED of ${checks} checks`); process.exit(1); }
console.log(`ALL OK (${checks} checks)`);
