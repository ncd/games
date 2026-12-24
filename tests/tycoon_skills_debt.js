// Debt and bankruptcy of the optional skills (roadmap S2-G, docs/design/skills-engine-integration.md §1.2 H17-H21, §2.6, team-skills §6.8):
// the order Đồng Sinh Cộng Tử -> Hoán Cốt Đoạt Thai -> `debt` step -> Người Bảo Hiểm -> bankruptcy, in charge() (rent) and in loanDue(); the fullSale mark and sellValue
// (100 % while the owner is in debt), the instant-bankruptcy test with the full value, the mark cleared at the four exits (doPayDebt, liquidate, insure, loanDue), traps /
// wards dropped on bankruptcy, and the limits (uses, seal, teammate out, Solo). The 2^3 matrix {teammate aid, Hoán Cốt, Người Bảo Hiểm} runs over three tiers of debt
// (the aid alone covers it / the full sale covers it / nothing covers it) and two triggers (a rent, a loan due), against a small reference model written in this file.
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue.
//   node tests/tycoon_skills_debt.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'waived', 'amt', 'ward', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir']; // payload fields of design §3.5

// ── harness (same idea as tests/tycoon_skills_rent.js) ──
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
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome !== 'blocked' && (!id || x.id === id)); // blocked / locked steps (a sealed passive that did not fire) are checked with the `lk` helper below
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const lk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome === 'blocked' && (!id || x.id === id)); // the `blocked` / what 'locked' steps (U2: a passive that did not fire because its holder is sealed)
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));
const kinds = steps => steps.map(x => x.k + (x.k === 'skill' ? ':' + x.id + ':' + x.outcome : ''));

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, N = T.N, CITIES = T.CITIES, SQ = T.SQ;
  const P = id => T.SKILLS.byId[id].params, RATE = P('hoancot').sellRate, INS = T.INSURE_CASH;
  const X = CITIES.filter(i => i >= 14 && SQ[i].g >= 2).reduce((a, b) => (SQ[b].base > SQ[a].base ? b : a)), F = X - 6, D = [2, 4]; // the debtor lands on the foe's city X with dice [2, 4]
  // seat 0 = debtor, 2 = its teammate, 1 = foe (owns X), 3 = foe; seat 3 ends its turn before seat 0 (loan due)
  const DEB = 0, MATE = 2, FOE = 1;
  const probe = () => mk(T, { picks: [null, null, null, null], loan: true });
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = F;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }
  // the amount of the rent and of the loan due (read from a control game where the debtor can pay)
  let R;
  { const h = probe(); own(h, X, FOE, 5); h.G.pl[DEB].cash = 9000; const st = throwAt(h, DEB, D, F); const p = st.find(x => x.k === 'pay' && x.why === 'rent'); R = p ? p.amt : 0; }
  ok(R >= 2 * 300 + 100, `${W} the test rent is more than twice the aid cap (${R})`);
  const loanState = h => { h.G.round = 3; h.G.pl[DEB].loan = { amt: 1000, from: 1, due: 3 }; };
  let LOAN;
  { const h = probe(); loanState(h); h.G.pl[DEB].cash = 9000; h.G.turn = 3; h.G.step = 'end'; const n = h.log.length; use(h, 3, { t: 'end' }); const l = stepsFrom(h, n).find(x => x.k === 'loanDue'); LOAN = l ? l.amt : 0; }
  ok(LOAN > 1000, `${W} the loan due is more than the principal (${LOAN})`);
  const V0 = probe().S.v0, CAP = K.share(V0, P('dongsinh').capV0, 10);
  ok(CAP >= 20, `${W} the aid cap is at least 20 (${CAP})`);

  // two cities of the debtor, the sum of their invested capital in [lo, hi]; returns [[square, level], [square, level]] with the cheaper one last
  const cands = [];
  for (const i of CITIES) if (i !== X) for (let lv = 1; lv <= 5; lv++) { const h = probe(); own(h, i, DEB, lv); cands.push({ i, lv, inv: T.invested(h.G, i) }); }
  const pairFor = (lo, hi) => {
    for (const a of cands) for (const b of cands) if (a.i !== b.i && b.inv < a.inv && a.inv + b.inv >= lo && a.inv + b.inv < hi) return [a, b];
    return null;
  };

  // ═══ 1. the matrix: 2^3 combinations x 3 tiers x 2 triggers against a reference model ═══
  // model of one debt: cash0 own cash, mateCash the teammate's, `props` invested capital of the debtor's properties (the cheapest is kept by the insurer)
  function model(c, amt, cash0, mateCash, props, kind) {
    const m = { aid: 0, hoan: false, kind: null, sales: [], cash: cash0 };
    if (c.aid) { // lossy aid (passRate): the helper pays, the debtor gets passRate of it, at most the shortfall
      const PR = P('dongsinh').passRate, need = amt - cash0, up = x => Math.ceil(x / 10 - 1e-9) * 10, pay0 = Math.min(CAP, up(need / PR), mateCash);
      m.aid = Math.max(0, Math.min(need, Math.floor(pay0 * PR / 10 + 1e-9) * 10)); m.pay = m.aid > 0 ? Math.min(pay0, up(m.aid / PR)) : 0;
    }
    m.cash += m.aid;
    if (m.cash >= amt) { m.kind = 'pay'; m.cash -= amt; return m; }
    m.hoan = c.hoan;
    const rate = c.hoan ? RATE : 0.5, order = [...props].sort((a, b) => a - b);
    const liq = m.cash + props.reduce((t, v) => t + v * rate, 0);
    if (kind === 'loan') {
      for (const v of order) { if (m.cash >= amt) break; m.sales.push(v * rate); m.cash += v * rate; }
      if (m.cash >= amt) { m.kind = 'pay'; m.cash -= amt; return m; }
      // the loop sold every property: the insurer / the bank take what is left (nothing to sell any more)
      if (c.ins) { m.kind = 'insure'; m.cash = m.cash - Math.min(m.cash, amt) + INS; return m; }
      m.kind = 'bankrupt'; m.paid = 0; return m;
    } else if (liq >= amt) { m.kind = 'debt'; return m; }
    if (c.ins) {
      const keep = order[0], sold = props.filter(v => v !== keep).map(v => v * rate);
      m.kind = 'insure'; m.sales = sold; m.cash += sold.reduce((t, v) => t + v, 0);
      m.cash = m.cash - Math.min(m.cash, amt) + INS;
      return m;
    }
    m.kind = 'bankrupt'; m.sales = props.map(v => v * rate); m.cash += m.sales.reduce((t, v) => t + v, 0); m.paid = m.cash;
    return m;
  }
  const tiers = {
    A: { cash0: kind => (kind === 'loan' ? LOAN : R) - Math.floor(CAP / 2 / 10) * 10, lo: kind => (kind === 'loan' ? LOAN : R), span: 2 },   // the aid alone covers the debt
    B: { cash0: () => 0, lo: kind => (kind === 'loan' ? LOAN : R), span: 1 },                                                           // the full sale covers it, the half sale does not
    C: { cash0: () => 0, lo: () => 0, span: 0 },                                                                                         // nothing covers it
  };
  let combos = 0;
  for (const kind of ['rent', 'loan']) for (const tier of ['A', 'B', 'C']) for (let bits = 0; bits < 8; bits++) {
    const c = { aid: !!(bits & 1), hoan: !!(bits & 2), ins: !!(bits & 4) }, amt = kind === 'loan' ? LOAN : R, tt = tiers[tier];
    const cash0 = Math.max(0, tt.cash0(kind));
    let pair;
    if (tier === 'C') pair = pairFor(1, amt - CAP); else if (tier === 'B') pair = pairFor(amt, 2 * (amt - CAP)); else pair = pairFor(amt, 2 * (amt - CAP));
    const tag = `${W} ${kind} tier ${tier} aid ${+c.aid} hoan ${+c.hoan} ins ${+c.ins}`;
    if (!pair) { ok(false, `${tag}: no pair of cities for the tier`); continue; }
    const picks = [c.hoan ? ['hoancot', 'bequan'] : null, null, c.aid ? ['dongsinh', 'bequan'] : null, null];
    const h = mk(T, { picks, chars: { [DEB]: c.ins ? 'insurer' : 'boss', [MATE]: 'rich' }, loan: false });
    const { G } = h;
    for (const p of pair) own(h, p.i, DEB, p.lv);
    G.pl[DEB].cash = cash0; G.pl[MATE].cash = 3000; G.pl[FOE].cash = 500;
    const props = pair.map(p => p.inv), mod = model(c, amt, cash0, 3000, props, kind), mateBefore = G.pl[MATE].cash, foeBefore = G.pl[FOE].cash;
    let st;
    if (kind === 'rent') { own(h, X, FOE, 5); st = throwAt(h, DEB, D, F); }
    else { loanState(h); G.turn = 3; G.step = 'end'; const n = h.log.length; use(h, 3, { t: 'end' }); st = stepsFrom(h, n); }
    const dsS = sk(st, 'dongsinh'), hcS = sk(st, 'hoancot').filter(x => x.outcome === 'effect');
    // aid
    eq(dsS.length, mod.aid > 0 ? 1 : 0, `${tag}: Đồng Sinh steps`);
    if (mod.aid > 0) { eq(dsS[0], { k: 'skill', id: 'dongsinh', s: MATE, outcome: 'effect', what: 'aid', on: DEB, money: [[MATE, -mod.pay], [DEB, mod.aid]] }, `${tag}: the aid step`); ok(mod.pay > mod.aid, `${tag}: the helper pays more than the debtor gets`); eq(G.pl[MATE].cash, mateBefore - mod.pay, `${tag}: the teammate paid`); eq(h.S.pl[MATE].used.dongsinh, 1, `${tag}: aid use spent`); }
    else eq(h.S.pl[MATE].used.dongsinh || 0, 0, `${tag}: aid not spent`);
    // Hoán Cốt
    eq(hcS.length, mod.hoan ? 1 : 0, `${tag}: Hoán Cốt steps`);
    eq(h.S.pl[DEB].used.hoancot || 0, mod.hoan ? 1 : 0, `${tag}: Hoán Cốt use`);
    // order: aid, Hoán Cốt, then the debt step (rent only)
    const ix = f => st.findIndex(f), iAid = ix(x => x.k === 'skill' && x.id === 'dongsinh'), iHc = ix(x => x.k === 'skill' && x.id === 'hoancot'), iDebt = ix(x => x.k === 'debt');
    if (mod.aid > 0 && mod.hoan) ok(iAid < iHc, `${tag}: Đồng Sinh before Hoán Cốt`);
    if (kind === 'rent' && mod.hoan) ok(iHc < iDebt, `${tag}: Hoán Cốt before the debt step`);
    if (kind === 'rent' && mod.kind === 'pay') ok(iDebt < 0 && st.some(x => x.k === 'pay' && x.why === 'rent') && (mod.aid === 0 || iAid < ix(x => x.k === 'pay')), `${tag}: paid after the aid, no debt step`);
    if (kind === 'rent' && mod.kind !== 'pay') ok(iDebt >= 0, `${tag}: a debt step`);
    ok(SQ_OK(st), `${tag}: step vocabulary`);
    // outcome
    const soldInv = st.filter(x => x.k === 'sell').map(x => x.amt / (mod.hoan ? RATE : 0.5));
    if (mod.kind === 'pay') {
      eq(G.pl[DEB].cash, mod.cash, `${tag}: paid, cash`);
      ok(!st.some(x => x.k === 'bankrupt' || x.k === 'insure'), `${tag}: no bankruptcy`);
      if (kind === 'loan') { ok(st.some(x => x.k === 'repay' && x.due), `${tag}: loan repaid`); eq(st.filter(x => x.k === 'sell').map(x => x.amt), mod.sales, `${tag}: loan sales`); }
      else ok(!st.some(x => x.k === 'sell'), `${tag}: nothing sold`);
    } else if (mod.kind === 'debt') {
      eq(G.step, 'debt', `${tag}: debt step open`); ok(T.liquid(G, DEB) >= amt, `${tag}: liquid() (full value) covers the debt`);
      eq(h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), c.hoan, `${tag}: the mark is on during the debt exactly with Hoán Cốt`);
      let sold = 0;
      const afterSell = [];
      for (const v of [...props].sort((a, b) => a - b)) { // sell the cheapest first until the debt can be paid
        if (G.pl[DEB].cash >= amt) break;
        const p = pair.find(q => q.inv === v), n = h.log.length;
        ok(use(h, DEB, { t: 'sell', i: p.i }), `${tag}: sell accepted`);
        const sell = stepsFrom(h, n).find(x => x.k === 'sell'); eq(sell.amt, v * (c.hoan ? RATE : 0.5), `${tag}: sold at the ${c.hoan ? 'full' : 'half'} value`); sold += sell.amt; soldInv.push(sell.amt / (c.hoan ? RATE : 0.5));
      }
      ok(G.pl[DEB].cash >= amt, `${tag}: cash covers the debt after the sales`);
      const n = h.log.length; ok(use(h, DEB, { t: 'pay' }), `${tag}: pay accepted`); const ps = stepsFrom(h, n);
      ok(!h.S.pl[DEB].fx.some(f => f.id === 'fullSale') && sk(ps, 'hoancot').some(x => x.outcome === 'end' && x.what === 'fullSale' && x.why === 'paid') === c.hoan, `${tag}: doPayDebt clears the mark`);
      eq(G.pl[FOE].cash, foeBefore + amt, `${tag}: the creditor was paid`); eq(G.pl[DEB].cash, cash0 + mod.aid + sold - amt, `${tag}: cash after paying`);
    } else if (mod.kind === 'insure') {
      ok(st.some(x => x.k === 'insure'), `${tag}: the insurer rescued`); ok(!G.pl[DEB].out, `${tag}: still in the game`);
      eq(st.filter(x => x.k === 'sell').map(x => x.amt), mod.sales, `${tag}: rescue sales`); eq(G.pl[DEB].cash, mod.cash, `${tag}: cash after the rescue`);
      if (kind === 'rent') eq(G.pl[FOE].cash, foeBefore + amt, `${tag}: the creditor got the whole rent`);
      ok(!h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), `${tag}: insure clears the mark`);
    } else {
      ok(G.pl[DEB].out && st.some(x => x.k === 'bankrupt'), `${tag}: bankrupt`);
      eq(st.filter(x => x.k === 'sell').map(x => x.amt).sort((a, b) => a - b), [...mod.sales].sort((a, b) => a - b), `${tag}: liquidation sales`);
      if (kind === 'rent') eq(G.pl[FOE].cash, foeBefore + mod.paid, `${tag}: the creditor got the proceeds`);
      ok(!h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), `${tag}: bankruptcy clears the mark`);
    }
    if (mod.kind !== 'debt') ok(!h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), `${tag}: no mark left`);
    // the metric: one 'trigger' per Hoán Cốt debt, value = the extra money the sales brought
    const mh = h.metrics.filter(e => e.id === 'hoancot');
    if (mod.hoan) { const extra = soldInv.reduce((t, v) => t + v * (RATE - 0.5), 0); eq(mh.length, 1, `${tag}: one Hoán Cốt metric`); if (mh.length) eq(mh[0].value, extra, `${tag}: metric value`); }
    else eq(mh.length, 0, `${tag}: no Hoán Cốt metric`);
    combos++;
  }
  ok(combos === 48, `${W} the matrix ran ${combos} combinations`);

  // ═══ 2. the instant-bankruptcy test uses the full value ═══
  {
    const pair = pairFor(R, 2 * R), h = mk(T, { picks: [['hoancot', 'bequan'], null, null, null] }), { G } = h;
    for (const p of pair) own(h, p.i, DEB, p.lv);
    G.pl[DEB].cash = 0; own(h, X, FOE, 5);
    ok(T.liquid(G, DEB) < R, `${W} control: half value does not cover the rent (${T.liquid(G, DEB)} < ${R})`);
    const st = throwAt(h, DEB, D, F);
    ok(!G.pl[DEB].out && G.step === 'debt' && !st.some(x => x.k === 'bankrupt'), `${W} with Hoán Cốt the debtor is not liquidated at once`);
    eq(T.sellValue(G, pair[0].i), pair[0].inv * RATE, `${W} sellValue reads the mark`);
    // without the skill the same state is an instant bankruptcy
    const h2 = mk(T, { picks: [null, null, null, null] }); for (const p of pair) own(h2, p.i, DEB, p.lv); h2.G.pl[DEB].cash = 0; own(h2, X, FOE, 4);
    const st2 = throwAt(h2, DEB, D, F); ok(h2.G.pl[DEB].out && st2.some(x => x.k === 'bankrupt'), `${W} control: no skill, instant bankruptcy`);
  }

  // ═══ 3. limits and refusals ═══
  {
    const setup = o => { const h = mk(T, Object.assign({ picks: [['hoancot', 'bequan'], null, ['dongsinh', 'bequan'], null] }, o)), pair = pairFor(R, 2 * (R - CAP)); for (const p of pair) own(h, p.i, DEB, p.lv); own(h, X, FOE, 5); h.G.pl[DEB].cash = 0; h.G.pl[MATE].cash = 3000; return { h, pair }; };
    // a sealed debtor: no Hoán Cốt (seal blocks every use), so the half value does not cover the rent
    let { h } = setup(); mark(h, DEB, { id: 'seal', by: FOE, untilRound: 99 }); let st = throwAt(h, DEB, D, F);
    ok(h.S.pl[DEB].used.hoancot === undefined || h.S.pl[DEB].used.hoancot === 0, `${W} sealed debtor: Hoán Cốt not spent`);
    ok(!st.some(x => x.k === 'skill' && x.id === 'hoancot' && x.outcome !== 'blocked'), `${W} sealed debtor: no Hoán Cốt step`);
    eq(lk(st, 'hoancot'), [{ k: 'skill', id: 'hoancot', s: DEB, outcome: 'blocked', what: 'locked', by: FOE }], `${W} sealed debtor: one locked step`);
    // a sealed teammate gives no aid; Hoán Cốt of the debtor still fires
    ({ h } = setup()); mark(h, MATE, { id: 'seal', by: FOE, untilRound: 99 }); st = throwAt(h, DEB, D, F);
    ok(sk(st, 'dongsinh').length === 0 && h.S.pl[MATE].used.dongsinh === undefined && h.G.pl[MATE].cash === 3000, `${W} sealed teammate: no aid, nothing spent`);
    ok(sk(st, 'hoancot').length === 1, `${W} sealed teammate: Hoán Cốt still fires`);
    eq(lk(st, 'dongsinh'), [{ k: 'skill', id: 'dongsinh', s: MATE, outcome: 'blocked', what: 'locked', by: FOE, on: DEB }], `${W} sealed teammate: one locked step for the aid`);
    // a teammate with no cash: a transfer of 0 spends nothing
    ({ h } = setup()); h.G.pl[MATE].cash = 0; st = throwAt(h, DEB, D, F);
    ok(sk(st, 'dongsinh').length === 0 && h.S.pl[MATE].used.dongsinh === undefined, `${W} teammate without cash: aid not spent`);
    // a teammate out of the game: no aid
    ({ h } = setup()); h.G.pl[MATE].out = true; st = throwAt(h, DEB, D, F);
    ok(sk(st, 'dongsinh').length === 0 && h.S.pl[MATE].used.dongsinh === undefined, `${W} teammate out: no aid`);
    // Solo: the team-only skill is refused (it cannot even be picked), so no aid
    { const s = mk(T, { mode: 'solo', n: 3, picks: [['hoancot', 'bequan'], null, null] }); ok(s.S.mode === 'solo' && !s.S.pl[2].ids.includes('dongsinh'), `${W} Solo: Đồng Sinh is not in the game`); }
    // the aid is spent once per match, Hoán Cốt too: a second debt gets neither
    ({ h } = setup()); st = throwAt(h, DEB, D, F);
    ok(h.S.pl[MATE].used.dongsinh === 1 && h.S.pl[DEB].used.hoancot === 1, `${W} first debt spends both`);
    K.removeMarks(h.S, DEB, 'fullSale'); h.G.pl[DEB].out = false; h.G.pl[DEB].cash = 0; h.G.pl[MATE].cash = 3000; h.G.step = 'roll'; h.G.debt = null;
    for (const i of T.PROPS) if (h.G.props[i].owner === DEB) { h.G.props[i].owner = -1; }
    const n = h.log.length; st = throwAt(h, DEB, D, F); st = st.concat([]);
    ok(sk(stepsFrom(h, n)).filter(x => x.id === 'dongsinh' || x.id === 'hoancot').length === 0, `${W} a second debt: no aid, no Hoán Cốt`);
    // the mark lasts only for the debtor's own debt: selling on another seat's property is at half value (forceSell reads the owner's mark, which is gone)
    ({ h } = setup()); throwAt(h, DEB, D, F); ok(h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), `${W} the mark is on during the debt`);
    const sq = T.PROPS.find(i => h.G.props[i].owner === DEB); eq(T.sellValue(h.G, sq), T.invested(h.G, sq) * RATE, `${W} sellValue: full value during the debt`);
    // a voluntary bankruptcy in a debt (doBankrupt) clears the mark and drops traps / wards of the debtor
    ({ h } = setup()); st = throwAt(h, DEB, D, F); h.S.traps[F + 1] = { owner: DEB, until: 99 }; h.S.wards[sq] = { owner: DEB, until: 99 };
    const n2 = h.log.length; ok(use(h, DEB, { t: 'bankrupt' }), `${W} voluntary bankruptcy accepted`); st = stepsFrom(h, n2);
    ok(h.G.pl[DEB].out && !h.S.pl[DEB].fx.some(f => f.id === 'fullSale'), `${W} doBankrupt: out, mark cleared`);
    ok(Object.keys(h.S.traps).length === 0 && Object.keys(h.S.wards).length === 0, `${W} bankruptcy: traps and wards dropped (H21)`);
    ok(h.metrics.filter(e => e.id === 'hoancot' && e.seat === DEB && e.kind === 'trigger').length === 1, `${W} the Hoán Cốt metric is emitted once, at the bankruptcy`);
    ok(h.S.pl[DEB] !== undefined && h.S.pl[DEB].used.hoancot === 1, `${W} S.pl[seat] stays after the bankruptcy`);
  }

  // ═══ 4. no payment hook fires on skill money, and a mortgage / auction is not a sale at full value ═══
  {
    // Đồng Sinh's transfer and the rescue / bankruptcy payments fire neither Cửu Chuyển nor Tâm Linh (anti-loop); the rent actually paid after the aid still does
    const low = load(board, { skills: { kimdan: { params: { minPaymentV0: 0.01 } } } });
    const h = mk(low, { picks: [['kimdan', 'bequan'], null, ['dongsinh', 'tamlinh'], null] }); own(h, X, FOE, 5);
    const pair = pairFor(R, 2 * R); for (const p of pair) own(h, p.i, DEB, p.lv);
    h.G.pl[DEB].cash = R - 10; h.G.pl[MATE].cash = 3000;
    const st = throwAt(h, DEB, D, F);
    ok(sk(st, 'dongsinh').length === 1 && sk(st, 'kimdan').length === 1, `${W} aid, then the rent is paid and Cửu Chuyển refunds it (${JSON.stringify(kinds(st))})`);
    ok(st.findIndex(x => x.k === 'skill' && x.id === 'dongsinh') < st.findIndex(x => x.k === 'pay') && st.findIndex(x => x.k === 'pay') < st.findIndex(x => x.k === 'skill' && x.id === 'kimdan'), `${W} order: aid, pay, refund`);
    // insurer rescue and bankruptcy fire no afterPay hook (S2-F decision)
    const g = mk(low, { picks: [['kimdan', 'bequan'], null, null, null], chars: { 0: 'insurer' } }); own(g, X, FOE, 4); g.G.pl[DEB].cash = 0;
    const s2 = throwAt(g, DEB, D, F); ok(s2.some(x => x.k === 'insure') && sk(s2, 'kimdan').length === 0, `${W} rescue: no Cửu Chuyển`);
  }

  // ═══ 5. skills off: sellValue and the debt path are the old ones ═══
  {
    const h = mk(T, { picks: [null, null, null, null] }), o = load(board);
    const G2 = h.G; G2.skillsOn = false; delete G2.skills;
    const i = CITIES[3]; G2.props[i].owner = 0; G2.props[i].lv = 3;
    eq(T.sellValue(G2, i), T.invested(G2, i) / 2, `${W} skills off: sellValue is invested / 2`);
    ok(typeof o.sellValue === 'function', `${W} sellValue is exported`);
  }
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
