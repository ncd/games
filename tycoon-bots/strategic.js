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
  const WEIGHTS = Object.freeze({
    horizon: 8,          // turns of foe movement used to value a square (capped by the turns left in the game)
    reserveMin: 0,       // cash always kept
    reserveExp: 0,       // × expected rent I pay during my next 2 turns
    reserveWorst: 0,     // × the highest rent I could land on next turn (squares with ≥ 2% chance)
    nearWinRelax: 0.5,   // reserve factor when the move completes a goal one step from a monopoly win
    takeoverMin: 0.05,
    picks: true,         // choose festival / free upgrade / attack-card targets with the board model   // takeover when the income swing over the horizon ≥ this share of the price (or it completes / breaks a group)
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
    return function decide(G, s, legal) {
      if (G.step === 'visit' && G.visit) return visit(G, s, legal);
      if (W.picks && G.step === 'pick' && G.pick) return pick(G, s, legal);
      return null; // the built-in computer plays every other decision
    };
  }
  return { make, WEIGHTS };
});
