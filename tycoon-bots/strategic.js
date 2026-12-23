// Strategic computer player (roadmap V3, Bot v2 "Khó"): rule-based, no search, no AI calls. It plugs into the
// controller as decide(G, s, legal) (see createController in tycoon-hex/engine.js) and only takes the decisions it
// models better than the built-in computer; for everything else it returns null and botAct plays.
//   const decide = TycoonStrategicBot.make(T, { weights })
// Ideas: money spent on land and houses stays in net worth (invested value), so buying is not a loss, the real risks
// are running out of cash (bankruptcy) and giving foes income. Squares are valued by where the foes actually are:
// expected foe landings over the next turns (TycoonBoardModel.fromPos) × the rent the square would charge.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./board-model.js'));
  else root.TycoonStrategicBot = factory(root.TycoonBoardModel);
})(typeof self !== 'undefined' ? self : this, function (BoardModel) {
  'use strict';
  // tunable weights (roadmap V8 tunes them with batch simulation). Measured 2026-12-23, one strategic seat vs the
  // built-in computer, 2000 paired-seed games each: keeping a cash reserve LOST games (money spent on land stays in
  // net worth and loans / mortgages cover debts), so the reserve is off by default: square 4p 22.9% → 28.7%,
  // hex 4p 25.4% → 27.9%, hex 6p 17.3% → 20.0% win rate for that seat.
  // Measured 2026-12-23 on top of that, 8000 paired games per board, new vs the version without the money decisions (the two tables
  // share the table setup, so the difference of the seat's wins has a tight interval): `debt` + `repay` +0.1 pp hex 4p [-0.1, +0.4],
  // +0.2 square 4p [-0.2, +0.5], +0.2 hex 6p [-0.1, +0.4] (on by default: principled, never worse). `jail` (waiting in Côn Đảo when
  // the board is dangerous) cut the bankruptcies of the seat by 1.5-3 pp but not the wins: jailTurn 250 hex 4p -0.1 [-0.8, +0.5],
  // square 4p +0.3 [-0.4, +0.9], hex 6p -0.5 [-1.1, +0.2] (-0.6 [0.0, +1.3] against the same bot without jail); jailTurn 0 (waits
  // a lot) -2.1 hex / -1.3 square; jailTurn 600 (= always pay, what the built-in computer does) 0.0 / +0.2: a free turn is worth more
  // than the rent it risks, so `jail` stays off. Tried and dropped (no effect): a loan to redeem a mortgage in its last round (the loan
  // slot is usually taken), cash kept back for loans / mortgages falling due (+0.07 [-0.06, +0.20]).
  const WEIGHTS = Object.freeze({
    horizon: 8,          // turns of foe movement used to value a square (capped by the turns left in the game)
    reserveMin: 0,       // cash always kept
    reserveExp: 0,       // × expected rent I pay during my next 2 turns
    reserveWorst: 0,     // × the highest rent I could land on next turn (squares with ≥ 2% chance)
    nearWinRelax: 0.5,   // reserve factor when the move completes a goal one step from a monopoly win
    takeoverMin: 0.05,
    picks: true,         // choose festival / free upgrade / attack-card targets with the board model   // takeover when the income swing over the horizon ≥ this share of the price (or it completes / breaks a group)
    jail: false,         // Côn Đảo: pay / use the card / wait for doubles by the rent I would pay vs what a free turn is worth
    jailTurn: 250,       // money value of one free turn besides the salary share (development, buying chances)
    jailEnd: 6,          // that value fades when fewer rounds than this are left
    jailCardKeep: 50,    // use a jail card only when a free turn is worth at least this much (the card saves a later fee)
    debt: true,          // debt: loan / mortgage first (lowest cost per money raised), then sell the square whose income I miss least
    loanHold: 3,         // rounds a loan is expected to run (interest = LOAN_INT × (1 + this))
    mortHold: 3,         // same for a mortgage
    mortRisk: 1.5,       // a mortgage that is not redeemed loses the landmark: its interest counts this much more than a loan's
    repay: true,         // repay loans / redeem mortgages by my own thresholds (the built-in ones are skipped)
    repayKeep: 300,      // cash kept after repaying a loan
    redeemKeep: 300,     // cash kept after redeeming a mortgage
    repayDue: 1,         // ... or repay / redeem anyway when this many rounds or fewer are left and the cash is enough
    bidIncome: 1,        // auction: the income the square brings me over the horizon counts this much on top of what it cost to build
    bidKeep: 300,        // auction: cash never bid away
    bidNear: 1.5,        // auction: the value rises by this factor when the square brings me one step from a monopoly win
  });

  function make(T, opts = {}) {
    const W = Object.assign({}, WEIGHTS, opts.weights || {}), M = BoardModel.of(T);
    const { SQ, N, CITIES, TOURS, GROUP_IDX } = T;
    const posOf = (G, v) => (G.pl[v].jail ? T.ISLAND_POS : G.pl[v].bus ? 'free' : G.pl[v].pos);
    const foes = (G, s) => T.active(G).filter(v => (T.isFoe ? T.isFoe(G, s, v) : v !== s));
    const turnsLeft = G => (G.maxRound ? Math.max(1, G.maxRound - G.round + 1) : W.horizon);
    // expected landings of all foes of s per square over the horizon
    function foeLandings(G, s) {
      const H = Math.max(1, Math.min(W.horizon, turnsLeft(G))), acc = new Float64Array(N);
      for (const v of foes(G, s)) { const f = M.fromPos(posOf(G, v), H); for (let i = 0; i < N; i++) acc[i] += f[i]; }
      return acc;
    }
    // rent of square i if owner o had level lv there (temporarily changes G, restores it before returning)
    function rentAt(G, i, o, lv) {
      const p = G.props[i], keep = { owner: p.owner, lv: p.lv };
      p.owner = o; if (SQ[i].t === 'city') p.lv = lv;
      const r = T.rentBase(G, i);
      p.owner = keep.owner; p.lv = keep.lv;
      return r;
    }
    // income of owner o over the horizon from square i and the other squares whose rent depends on it
    // (same colour group for cities, all tours for tours), with square i set to (owner, lv)
    function income(G, land, i, o, lv) {
      const p = G.props[i], keep = { owner: p.owner, lv: p.lv };
      p.owner = o; if (SQ[i].t === 'city') p.lv = lv;
      const sqs = SQ[i].t === 'city' ? GROUP_IDX[SQ[i].g] : TOURS;
      let v = 0;
      for (const j of sqs) if (G.props[j].owner === o) v += T.rentBase(G, j) * land[j];
      p.owner = keep.owner; p.lv = keep.lv;
      return v;
    }
    // cash I should keep: expected rent of my next 2 turns + part of the worst rent I may hit next turn
    function reserve(G, s) {
      const mine = M.fromPos(posOf(G, s), 2), next = M.fromPos(posOf(G, s), 1);
      let exp = 0, worst = 0;
      for (const i of T.PROPS) {
        const o = G.props[i].owner;
        if (o < 0 || !(T.isFoe ? T.isFoe(G, s, o) : o !== s)) continue;
        const r = T.rentFor(G, i, s);
        exp += mine[i] * r;
        if (next[i] >= 0.02) worst = Math.max(worst, r);
      }
      return Math.max(W.reserveMin, W.reserveExp * exp + W.reserveWorst * worst);
    }
    // does owning square i (at level lv) bring s to one step of a monopoly win or complete one?
    function nearWin(G, s, i, lv) {
      const p = G.props[i], keep = { owner: p.owner, lv: p.lv };
      p.owner = s; if (SQ[i].t === 'city') p.lv = lv;
      const g = T.goalsOf(G, s);
      p.owner = keep.owner; p.lv = keep.lv;
      return g.some(x => x.max - x.n <= 1 && x.n > 0);
    }

    function visit(G, s, legal) {
      const { i, mode } = G.visit, P = G.pl[s], p = G.props[i];
      const has = t => legal.some(a => a.t === t);
      const land = foeLandings(G, s), res = reserve(G, s);
      if (mode === 'buy' || mode === 'upgrade') {
        const from = mode === 'buy' ? 0 : p.lv, base = mode === 'buy' ? 0 : income(G, land, i, s, from);
        let best = null;
        for (const a of legal) {
          if (a.t !== 'buy') continue;
          const cost = T.cumCost(i, from, a.lv, G, s), gain = income(G, land, i, s, a.lv) - base;
          const need = nearWin(G, s, i, a.lv) ? res * W.nearWinRelax : res;
          if (P.cash - cost < need) continue;
          if (gain <= 0 && !(mode === 'buy' && a.lv === 1)) continue;
          if (!best || a.lv > best.lv) best = a; // money stays in net worth: build as high as the reserve allows
        }
        return best || { t: 'skip' };
      }
      if (mode === 'tour') {
        if (!has('buyTour')) return { t: 'skip' };
        const cost = T.tourPrice(G, s, i), need = nearWin(G, s, i, 0) ? res * W.nearWinRelax : res;
        return P.cash - cost >= need ? { t: 'buyTour' } : { t: 'skip' };
      }
      if (mode === 'takeover') {
        if (!has('takeover')) return { t: 'skip' };
        const o = p.owner, price = T.takeoverPrice(G, i, s);
        const mineGain = income(G, land, i, s, p.lv) - 0;
        // the old owner's loss is valued with the old owner's foes' landings (me included)
        const oLand = foeLandings(G, o), theirLoss = income(G, oLand, i, o, p.lv) - income(G, oLand, i, -1, p.lv);
        const completes = GROUP_IDX[SQ[i].g].every(j => j === i || G.props[j].owner === s), breaks = T.ownsGroup(G, o, SQ[i].g);
        const foeNear = T.goalsOf(G, o).some(x => x.max - x.n <= 1);
        const need = completes || nearWin(G, s, i, p.lv) ? res * W.nearWinRelax : res;
        if (P.cash - price < need) return { t: 'skip' };
        return completes || breaks || foeNear || mineGain + theirLoss >= W.takeoverMin * price ? { t: 'takeover' } : { t: 'skip' };
      }
      return null;
    }

    // landings of s and its teammates over the horizon (how much a foe's square costs my side)
    function myLandings(G, s) {
      const H = Math.max(1, Math.min(W.horizon, turnsLeft(G))), acc = new Float64Array(N);
      for (const v of T.active(G)) { if (T.isFoe && T.isFoe(G, s, v)) continue; if (!T.isFoe && v !== s) continue; const f = M.fromPos(posOf(G, v), H); for (let i = 0; i < N; i++) acc[i] += f[i]; }
      return acc;
    }
    // squares picked for a festival, a free upgrade or a hostile Cơ Hội card
    function pick(G, s, legal) {
      const kind = G.pick.kind, opts = legal.filter(a => a.t === 'pick').map(a => a.i);
      if (!opts.length) return null;
      let score;
      if (kind === 'festival' || kind === 'festivalFree') { const land = foeLandings(G, s); score = i => T.rentBase(G, i) * land[i]; }
      else if (kind === 'upgradeFree' || kind === 'upgrade') { const land = foeLandings(G, s); score = i => (G.props[i].lv < 5 ? income(G, land, i, s, G.props[i].lv + 1) : 0) - income(G, land, i, s, G.props[i].lv); }
      else if (['forceSell', 'destroy', 'plague', 'blackout', 'swapTheirs'].includes(kind)) {
        // hurt the foe square that costs my side most; a group it breaks counts too; Luật Sư's cities are a trap
        const land = myLandings(G, s);
        score = i => { const o = G.props[i].owner; if (T.hasSkill(G, o, 'lawyer')) return -1; return T.rentBase(G, i) * (land[i] + 0.2) * (T.ownsGroup(G, o, SQ[i].g) ? 1.5 : 1); };
      } else return null;
      const i = opts.reduce((a, b) => (score(b) > score(a) ? b : a));
      if (score(i) < 0) return G.pick.optional ? { t: 'pickSkip' } : null;
      return { t: 'pick', i };
    }
    // is `a` among the legal actions? (decisions only ever return one of them)
    const legalOf = (legal, t, f) => legal.find(a => a.t === t && (!f || f(a)));

    // Côn Đảo: leave now (card / fee) or roll for doubles. Moving normally is worth the salary share plus the value of a free turn,
    // minus the rent and tax I expect from the squares I would land on; waiting is safe from rent (and rent still comes in).
    function jail(G, s, legal) {
      const pay = legalOf(legal, 'jailpay'), card = legalOf(legal, 'jailcard');
      if (!pay && !card) return null;
      const f = M.fromPos(T.ISLAND_POS, 1), H = G.pl[s].hold;
      let cost = 0;
      for (let i = 0; i < N; i++) {
        if (!f[i]) continue;
        if (i === T.TAX_POS) { cost += f[i] * T.netWorth(G, s) * T.TAX_RATE; continue; }
        if (!T.isProp(i)) continue;
        const o = G.props[i].owner;
        if (o >= 0 && !G.pl[o].out && (T.isFoe ? T.isFoe(G, s, o) : o !== s)) cost += f[i] * T.rentFor(G, i, s);
      }
      cost *= H.free > 0 ? 0.3 : H.half > 0 ? 0.6 : 1; // a free ticket / half-price coupon covers a big rent
      const left = G.maxRound ? Math.max(0, G.maxRound - G.round) : W.jailEnd;
      const gain = T.SALARY * Math.min(1, M.rollsPerTurn * 7 / N) + W.jailTurn * Math.min(1, left / W.jailEnd) - cost;
      const worth = gain * 5 / 6; // 1 / 6 of the waiting turns end in doubles anyway
      if (card && worth > W.jailCardKeep) return card;
      if (pay && worth > T.jailFeeOf(G, s)) return pay;
      return legalOf(legal, 'roll', a => !a.par);
    }

    // debt: pay when the cash is there; otherwise raise money where it costs least per money raised
    function debt(G, s, legal) {
      const P = G.pl[s], D = G.debt;
      const pay = legalOf(legal, 'pay');
      if (pay) return pay;
      const short = D.amt - P.cash;
      // 1. loan or mortgage: they keep the squares (and their income), only the interest is lost
      const cheap = [];
      for (const a of legal) {
        if (a.t === 'borrow') cheap.push({ a, raise: a.amt, cost: a.amt * T.LOAN_INT * (1 + W.loanHold) });
        else if (a.t === 'mortgage') { const raise = T.mortAmt(G, a.i); cheap.push({ a, raise, cost: raise * T.MORT_INT * (1 + W.mortHold) * W.mortRisk }); }
      }
      const pickBest = xs => { const c = xs.filter(x => x.raise >= short); return c.length ? c.reduce((a, b) => (b.cost < a.cost ? b : a)) : xs.reduce((a, b) => (b.raise > a.raise ? b : a)); };
      if (cheap.length) return pickBest(cheap).a;
      // 2. sell (a landmark goes to auction: at least 80% of what it cost instead of 50%): lose the value that is not paid back
      //    plus the income the square (and the group / tours it supports) would bring over the horizon
      const land = foeLandings(G, s), sells = [];
      for (const a of legal) {
        if (a.t !== 'sell' && a.t !== 'auction') continue;
        const i = a.i, inv = T.invested(G, i), p = G.props[i];
        if (a.t === 'sell' && legal.some(x => x.t === 'auction' && x.i === i)) continue;
        const raise = a.t === 'auction' ? T.aucFloor(G, i) : T.sellValue(G, i);
        sells.push({ a, raise, cost: inv - raise + income(G, land, i, s, p.lv) - income(G, land, i, -1, p.lv) });
      }
      if (!sells.length) return null;
      const cover = sells.filter(x => x.raise >= short);
      return (cover.length ? cover.reduce((a, b) => (b.cost < a.cost ? b : a)) : sells.reduce((a, b) => (b.cost / b.raise < a.cost / a.raise ? b : a))).a;
    }

    // repay a loan / redeem mortgages when the cash allows it (interest grows every round; a mortgage that is not redeemed in time loses the landmark)
    function liquidity(G, s, legal) {
      const P = G.pl[s];
      const rep = legalOf(legal, 'repay');
      if (rep) { const owe = T.loanOwed(P.loan, G.round); if (P.cash >= owe + W.repayKeep || (P.loan.due - G.round <= W.repayDue && P.cash >= owe)) return rep; }
      let best = null;
      for (const a of legal) {
        if (a.t !== 'redeem') continue;
        const m = G.props[a.i].mort, back = T.mortBack(m, G.round), left = m.due - G.round;
        if (!(P.cash >= back + W.redeemKeep || (left <= W.repayDue && P.cash >= back))) continue;
        if (!best || left < best.left) best = { a, left };
      }
      return best ? best.a : null;
    }

    // Highest bid of seat v in the auction A of a landmark (never above the cash minus bidKeep, 0 = do not bid): what the square is
    // worth to me = what it cost to build (it stays in net worth at that value) + the extra income it brings me (a group it completes
    // doubles the rent of the other squares too); a bid that wins the game is worth all the cash.
    function bidMax(G, v, A) {
      const P = G.pl[v], i = A.i, p = G.props[i], cap = P.cash - W.bidKeep;
      if (cap < T.aucFloor(G, i) || A.s === v) return 0;
      const keep = { owner: p.owner, lv: p.lv }, land = foeLandings(G, v), sum = () => GROUP_IDX[SQ[i].g].reduce((t, j) => t + (G.props[j].owner === v ? T.rentBase(G, j) * land[j] : 0), 0);
      let val, win;
      try {
        p.owner = -1; p.lv = 5; const without = sum();
        p.owner = v; const gain = sum() - without;
        win = !!T.monopolyWin(G, v);
        val = A.val + W.bidIncome * Math.max(0, gain);
      } finally { p.owner = keep.owner; p.lv = keep.lv; }
      if (win) return T.r10(cap);
      if (nearWin(G, v, i, 5)) val *= W.bidNear;
      return Math.max(0, T.r10(Math.min(cap, val)));
    }

    function decide(G, s, legal) {
      if (W.jail && G.step === 'jail') return jail(G, s, legal);
      if (W.debt && G.step === 'debt' && G.debt) return debt(G, s, legal);
      if (W.repay && (G.step === 'roll' || G.step === 'end')) {
        const a = liquidity(G, s, legal);
        if (a) return a;
        if (G.step === 'roll') { const par = T.botParity(G, s); return par ? { t: 'roll', par } : { t: 'roll' }; } // the built-in repay / redeem rules are skipped
        return null;
      }
      if (G.step === 'visit' && G.visit) return visit(G, s, legal);
      if (W.picks && G.step === 'pick' && G.pick) return pick(G, s, legal);
      return null; // the built-in computer plays every other decision
    }
    decide.bidMax = bidMax; // auctions are not turns, so the controller has no hook for them yet (see docs/design/team-skills.md V3)
    return decide;
  }
  return { make, WEIGHTS };
});
