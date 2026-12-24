// Owner report 2026-12-24 (Hoán Cốt Đoạt Thai / "Bán Đúng Giá"): "sell everything to the bank, the total is more than the debt, and still bankrupt".
// Regression guard for every way a human seat can continue a Hoán Cốt debt: all sale orders (single sale enough, everything sold), the shape of the sandbox
// scenario (Solo, computers at the other seats, cash 60, two cities, rent from a foe's city), a loan taken in the debt, a mortgaged city, the loan-due
// trigger, and the two documented non-bugs: a SECOND debt gets no mark (the skill is "the first debt", O11 / texts.js) and the explicit { t: 'bankrupt' }
// is accepted even when the sale would cover the debt. Invariant: a seat is never bankrupt (nor stuck) while cash + the full-value sales cover the debt.
//   node tests/tycoon_skills_hoancot_bug.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { makeRng } = require('../balance/rng.js');
const { exhaust } = require('./lib_recharge.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = board => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? mod : mod.forMap(map); };

function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
// seat 0 = the human debtor (Hoán Cốt), seats 1-3 computers (as in the sandbox); loan / mortgage / auction switches as the real game
function mk(T, o = {}) {
  const rng = rngOf(o.seed || 1); T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < 4 ? { type: k === 0 ? 'human' : 'bot', name: 'P' + k, char: ['boss', 'diva', 'tourist', 'fairy'][k], skills: null } : null));
  const G = T.freshGame(seats, 0, 'base', { skills: true, noEv: true, mortOn: !!o.mort, aucOn: false, loanOn: !!o.loan, mode: 'solo' });
  const log = [], ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  ctl.setG(G); G.skills.pl[0].ids = ['hoancot'];
  for (const s of T.SEATS) if (G.seats[s]) G.pl[s].cash = 2500;
  return { T, G, ctl, rng, log };
}
const own = (h, i, s, lv) => { const p = h.G.props[i]; p.owner = s; if ('lv' in p) p.lv = lv; };
const act = (h, a) => { h.T.setRng(h.rng); const q = h.G.seq; h.ctl.apply(0, a); return h.G.seq !== q; };
const marked = h => h.G.skills.pl[0].fx.some(f => f.id === 'fullSale');

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, GI = T.GROUP_IDX, FOE = 1, N = T.N;
  const RATE = T.SKILLS.byId.hoancot.params.sellRate;
  const X = GI[5][0], back = (i, n) => (((i - n) % N) + N) % N;
  // the debtor rolls 3 + 4 onto the foe's city X (one real commit); returns the steps
  const land = (h, d = [3, 4]) => { const n = h.log.length; h.G.turn = 0; h.G.step = 'roll'; h.G.pl[0].pos = back(X, d[0] + d[1]); h.rng.queue.dice = [d[0] - 1, d[1] - 1]; h.T.setRng(h.rng); h.ctl.doRoll(0); return h.log.slice(n).flatMap(e => e.steps); };
  // the rent of X for the debtor, read from a rich control game; the luck double of the rent is switched off by asking until it is stable
  const rentOf = (lvX = 3) => { const h = mk(T); own(h, X, FOE, lvX); h.G.pl[0].cash = 9000; const st = land(h); return st.find(x => x.k === 'pay' && x.why === 'rent').amt; };
  const R = rentOf();
  const cities = T.CITIES.filter(i => i !== X && !GI[5].includes(i));
  // a pair (a, b) of the debtor's cities with half < R - cash <= full for a given cash
  const cand = [];
  for (const i of cities) for (let lv = 1; lv <= 5; lv++) { const h = mk(T); own(h, i, 0, lv); cand.push({ i, lv, inv: T.invested(h.G, i) }); }
  const pairFor = cash => { for (const a of cand) for (const b of cand) if (a.i !== b.i && (a.inv + b.inv) / 2 + cash < R && a.inv + b.inv + cash >= R && a.inv + cash < R && b.inv + cash < R && a.inv / 2 + b.inv / 2 + cash < R) return [a, b]; return null; };
  const setup = (h, pair, cash, lvX = 3) => { for (const p of pair) own(h, p.i, 0, p.lv); own(h, X, FOE, lvX); h.G.pl[0].cash = cash; };

  for (const cash of [0, 60]) {
    const pair = pairFor(cash);
    if (!pair) { ok(false, `${W} no pair of cities for cash ${cash}`); continue; }
    const tag0 = `${W} cash ${cash} rent ${R} half-sum ${(pair[0].inv + pair[1].inv) / 2} full-sum ${pair[0].inv + pair[1].inv}`;
    // ── all sale orders, then pay; and "sell until it can be paid" ──
    for (const order of [[0, 1], [1, 0]]) for (const all of [true, false]) {
      const h = mk(T), tag = `${tag0} order ${order} all ${all}`;
      setup(h, pair, cash);
      const st = land(h);
      ok(!st.some(x => x.k === 'bankrupt'), `${tag}: no instant bankruptcy (the full sale covers the debt)`);
      eq(h.G.step, 'debt', `${tag}: debt step`); ok(marked(h), `${tag}: fullSale mark on`);
      ok(T.liquid(h.G, 0) >= R, `${tag}: liquid() covers`);
      const la = T.legalActions(h.G, 0); ok(pair.every(p => la.some(a => a.t === 'sell' && a.i === p.i)), `${tag}: sell listed for both cities`);
      for (const k of order) {
        if (h.G.step !== 'debt' || (!all && h.G.pl[0].cash >= R)) break;
        const p = pair[k];
        eq(T.sellValue(h.G, p.i), p.inv * RATE, `${tag}: the page price is the full value`);
        const before = h.G.pl[0].cash; ok(act(h, { t: 'sell', i: p.i }), `${tag}: sell accepted`);
        eq(h.G.pl[0].cash, before + p.inv * RATE, `${tag}: sold at the full value`); ok(!h.G.pl[0].out && marked(h), `${tag}: still in, mark kept after a sale`);
      }
      ok(h.G.pl[0].cash >= R, `${tag}: cash covers the debt after the sales`);
      ok(act(h, { t: 'pay' }), `${tag}: pay accepted`);
      ok(!h.G.pl[0].out && h.G.step === 'roll' && !marked(h), `${tag}: paid, in the game, mark gone`);
      eq(h.G.pl[FOE].cash, 2500 + R, `${tag}: creditor paid`);
    }
    // ── the debt step lists the sales and the bankrupt button, and pay only once the cash is there ──
    { const h = mk(T), tag = `${tag0} legal`; setup(h, pair, cash); land(h);
      ok(!T.legalActions(h.G, 0).some(a => a.t === 'pay'), `${tag}: pay not listed while short`); ok(T.legalActions(h.G, 0).some(a => a.t === 'bankrupt'), `${tag}: bankrupt listed`); }
    // ── the explicit bankrupt button is accepted although the sale would cover (documented: the owner may give up at any time) ──
    { const h = mk(T), tag = `${tag0} voluntary`; setup(h, pair, cash); land(h);
      ok(act(h, { t: 'bankrupt' }), `${tag}: accepted`); ok(h.G.pl[0].out, `${tag}: out`); ok(!marked(h), `${tag}: mark gone`); }
    // ── a loan in the debt, a mortgaged city (kept out of the sale), the loan-due trigger ──
    { const h = mk(T, { loan: true, mort: true }), tag = `${tag0} loan`; setup(h, pair, cash); land(h);
      ok(!h.G.pl[0].out && h.G.step === 'debt' && marked(h), `${tag}: debt with the mark`);
      ok(act(h, { t: 'borrow', amt: T.LOAN_PKGS[0] }), `${tag}: borrow accepted`);
      if (h.G.pl[0].cash < R) for (const p of pair) if (h.G.pl[0].cash < R) ok(act(h, { t: 'sell', i: p.i }), `${tag}: sell accepted`);
      ok(act(h, { t: 'pay' }), `${tag}: pay after the loan`); ok(!h.G.pl[0].out && !marked(h), `${tag}: paid, mark gone`); }
    { const h = mk(T, { loan: true, mort: true }), tag = `${tag0} loan due`;
      for (const p of pair) own(h, p.i, 0, p.lv);
      h.G.round = 3; h.G.pl[0].cash = cash;
      // the amount due is read from control games (a rich debtor) so it follows whatever round the turn change brings
      const dueOf = q => { const c = mk(T, { loan: true }); c.G.round = 3; c.G.pl[0].cash = 9000; c.G.pl[0].loan = { amt: q, from: 1, due: 3 }; c.G.turn = 3; c.G.step = 'end'; const m = c.log.length; c.T.setRng(c.rng); c.ctl.apply(3, { t: 'end' }); return c.log.slice(m).flatMap(e => e.steps).find(x => x.k === 'loanDue').amt; };
      let pr = 10; for (let q = 10; q <= 1500; q += 10) if (dueOf(q) <= pair[0].inv + pair[1].inv + cash) pr = q; else break;
      const LOAN = dueOf(pr); h.G.pl[0].loan = { amt: pr, from: 1, due: 3 };
      ok(LOAN > (pair[0].inv + pair[1].inv) / 2 + cash, `${tag}: the loan due needs the full sale (${LOAN})`);
      const n = h.log.length; h.G.turn = 3; h.G.step = 'end'; h.T.setRng(h.rng); h.ctl.apply(3, { t: 'end' }); // the loan is settled when the turn of seat 0 starts
      const st = h.log.slice(n).flatMap(e => e.steps), full = h.G.pl[0].cash;
      ok(!st.some(x => x.k === 'bankrupt') && !h.G.pl[0].out, `${tag}: not bankrupt (loan ${LOAN})`); ok(st.some(x => x.k === 'repay' && x.due), `${tag}: loan repaid`); ok(!marked(h) && full >= 0, `${tag}: mark gone`); }
    // ── a SECOND debt gets no mark: the skill covers only the first debt (texts.js, O11); the sale is at 50 % and the instant test too ──
    { const h = mk(T), tag = `${tag0} second debt`; setup(h, pair, cash); exhaust(h.G.skills, 0, 'hoancot');
      const st = land(h);
      ok(!marked(h) && !st.some(x => x.k === 'skill' && x.id === 'hoancot'), `${tag}: no mark`);
      ok(st.some(x => x.k === 'bankrupt') && h.G.pl[0].out, `${tag}: bankrupt at the half value (documented)`);
      eq(st.filter(x => x.k === 'sell').map(x => x.amt).sort((a, b) => a - b), pair.map(p => p.inv / 2).sort((a, b) => a - b), `${tag}: sold at half`); }
  }
  // ── random hand-built debts: whatever the human does, the seat is never bankrupt or stuck while the full sale covers the debt ──
  { let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, ri = n => Math.floor(rnd() * n);
    let games = 0, debts = 0;
    for (let it = 0; it < 400; it++) {
      const h = mk(T, { seed: it + 1, loan: rnd() < 0.5, mort: rnd() < 0.5 }), { G } = h;
      for (const i of T.CITIES.slice().sort(() => rnd() - 0.5)) { const o = i === X ? FOE : rnd() < 0.35 ? 0 : rnd() < 0.5 ? FOE : -1; own(h, i, o, o < 0 ? 0 : 1 + ri(5)); if (o === 0 && G.mortOn && rnd() < 0.15) G.props[i].mort = { amt: 100, from: 1, due: 6 }; }
      G.pl[0].cash = ri(400); games++;
      const fullAfter = () => G.pl[0].cash + T.PROPS.filter(i => G.props[i].owner === 0 && !G.props[i].mort).reduce((t, i) => t + T.invested(G, i) * RATE, 0);
      const cash0 = G.pl[0].cash, pre = fullAfter(), st = land(h, [1 + ri(6), 1 + ri(6)]);
      const d = st.find(x => x.k === 'debt'); if (!d || G.phase !== 'play') continue; // a random layout may complete a monopoly: the game is over
      debts++;
      const tag = `${W} random ${it} debt ${d.amt} cash0 ${cash0} full ${pre}`;
      if (pre >= d.amt) ok(!st.some(x => x.k === 'bankrupt') && G.step === 'debt', `${tag}: full sale covers, no bankruptcy`); // the first debt has the mark
      let guard = 0;
      while (G.step === 'debt' && guard++ < 40) {
        if (G.pl[0].cash >= G.debt.amt) { ok(act(h, { t: 'pay' }), `${tag}: pay accepted`); break; }
        const mine = T.PROPS.filter(i => G.props[i].owner === 0 && !G.props[i].mort);
        if (G.loanOn && !G.pl[0].out && !G.pl[0].loan && rnd() < 0.5) { ok(act(h, { t: 'borrow', amt: T.LOAN_PKGS[ri(T.LOAN_PKGS.length)] }), `${tag}: borrow accepted`); continue; }
        if (!mine.length) break;
        ok(act(h, { t: 'sell', i: mine[ri(mine.length)] }), `${tag}: sell accepted`);
      }
      if (pre >= d.amt) ok(!G.pl[0].out, `${tag}: not bankrupt after selling everything it could`);
    }
    ok(debts > 30, `${W} random: enough debts exercised (${debts}/${games})`);
  }
}
console.log(bad ? `${bad} FAILED of ${checks} checks` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
