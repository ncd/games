// Strategic computer player (roadmap V3, Bot v2 "Khó"): rule-based, no search, no AI calls. It plugs into the
// controller as decide(G, s, legal) (see createController in tycoon-hex/engine.js) and only takes the decisions it
// models better than the built-in computer; for everything else it returns null and botAct plays.
//   const decide = TycoonStrategicBot.make(T, { weights })
// Ideas: money spent on land and houses stays in net worth (invested value), so buying is not a loss, the real risks
// are running out of cash (bankruptcy) and giving foes income. Squares are valued by where the foes actually are:
// expected foe landings over the next turns (TycoonBoardModel.fromPos) × the rent the square would charge.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./board-model.js'), () => require('../tycoon-skills/skills.js'));
  else root.TycoonStrategicBot = factory(root.TycoonBoardModel, () => root.TycoonSkills); // the skill module is looked up when a bot is made (the Worker loads it after this file)
})(typeof self !== 'undefined' ? self : this, function (BoardModel, skillModule) {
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
    // optional skills (V5a). Money values: a skill is used when its expected gain (one step lookahead, no game copy) beats the cost of the spent charge.
    skills: true,        // use the active skills of the seat by expected value (false: the seat never uses one; the engine does not give a decided seat the built-in skill rules)
    skillPicks: '', // V5d (owner order 2026-12-25): '' = a Hard seat draws its 2 skills at random like a normal computer (the engine's seeded 'skillpick' stream; hidden skills excluded; seat flag skillsDistinct = no identical pair on two Hard seats). 'thoikhong,mailo' = the fixed pair of V5a/V5b (Lab, --hardpicks). Before V5d: the pair every Hard seat picked in the lobby. Lab ranking of docs/design/b2/data: Đổi Vận and Thu Phí Qua Đường lead in both modes
    skillPicksTeam: '', // the same in Team Mode ('' = use skillPicks, so random by default). V5b measured 6 pairs (hex Team 4, 1500 paired games vs the built-in computer, teammate built-in): Đổi Vận + Thu Phí Qua Đường +16.3 pp [+13.0, +19.6]; with a team skill: Đổi Vận + Khiên Đồng Đội +10.7, + Hội Quân +9.7, + Viện Trợ +8.2, + Chia Lộc +8.0, Thu Phí Qua Đường + Viện Trợ +5.3: the personal pair stays; its two skills are complementary (a dice engine that steers the token + toll income on the squares it passes)
    skReroll: 80,        // Đổi Vận (reroll): charge cost (it comes back after 6 rounds, 3 late)
    skShift: 50,         // Thần Xúc Xắc (±1): charge cost
    skExtra: 30,         // Cướp Đường (+1 square on a double): charge cost
    skDouble: 60,        // value of a rolled double (the extra roll): a reroll gives it up, it is a 1 in 6 chance in the new roll
    skNear: 300,         // landing: bonus when buying the square brings me one step from a monopoly win
    skAtk: 150,          // an attack skill (Phong Tỏa, Đóng Băng, Chặn Lương, Tăng Giá Thuê, Khóa Kỹ Năng, Trộm Thẻ) needs an expected gain of at least this much
    skFreeze: 250,       // Đóng Băng: what a lost turn costs a foe (× 1 + its lead), a foe one step from a win counts skStop more
    skLock: 0.12,        // Phong Tỏa: share of the foe's cash (up to the starting capital) it cannot invest this turn (× 1 + its lead)
    skStop: 400,         // control skills: extra value against a foe one step from a monopoly win
    skSeal: 110,         // Khóa Kỹ Năng (V5f, was 70): per active skill of the foe that is ready to act (V5a: two ready skills made 140, below skAtk, so it was never used)
    skSealPassive: 40,   // Khóa Kỹ Năng (V5f): per passive skill of the foe (a passive fires only on some events; the seal switches it off too)
    skSwap: 120,         // Hoán Đổi: the landing on the foe's square must beat the normal roll by this much
    skTrap: 80,          // Thiên La Địa Võng: the expected rent of the trap must reach this much
    skLowCash: 0.4,      // Hóa Vàng: use before a roll when the cash is below this share of the starting capital (in a debt it is always used first)
    // V5b: the remaining stable active skills, the ticket pick turns and the team pick. v5b:false = the V5a bot exactly (the A/B baseline of the Lab)
    v5b: true,
    skFoeUse: 0.7,       // Phản Đòn / Khiên Đồng Đội: chance that a foe's ready attack skill is really used before my mark is consumed
    skReflect: 0.5,      // Phản Đòn: an attack turned back also hurts the attacker (this share of what it would have cost me)
    skMirror: 40,        // Phản Đòn: the expected loss it prevents must reach this much (it is a standing mark; the charge comes back after the usual recharge)
    skShield: 40,        // Khiên Đồng Đội: the same, summed over me and my teammate (a side that already carries a shield is not counted)
    skHot: 40,           // Sốt Đất: the extra rent expected from the first foe stop (over the horizon) must reach this much
    skHotMove: 1.6,      // Sốt Đất: an existing mark moves only to a square worth this factor more (and skHot more)
    skHop: 60,           // Đi Đường Tắt: the best of the 1..4 squares must beat a normal roll (its doubles chance included) by this much
    skMuster: 120,       // Hội Quân: the teammate's square must beat a normal roll by this much
    skSwapRel: 1,        // Hoán Đổi: weight of the change of the rent the swapped foe will pay my side from its new place (my square)
    // V5c: throw power. Before a plain roll the bot aims the dice (the same hold-the-button throw a human has, { t: 'roll', power }): the power whose expected landing value is the best
    power: true,         // false = the bot never aims (plain random rolls): the Lab switch to measure what power is worth
    powerMin: 1,         // the best aimed throw must beat a plain throw by this much (money) to be used, otherwise the roll stays plain (ties -> no power)
    // V5e: Tàng Hình, Hoãn Nợ, Điều Khiển by expected value. v5e:false = the V5d bot exactly (the A/B baseline of the Lab; the three skills go back to the built-in fallback rules)
    v5e: true,
    skillForce: '',      // Lab only (balance/simulate.js, V5e measurements): a Hard seat holds this skill + a random second one (a pure function of the seed, game index and seat); '' = the usual picks
    skInvis: 150,        // Tàng Hình: the cloaked move turn (best aimed landing, rents / traps / tax / Côn Đảo waived) must beat the uncloaked one (takeover chances and a bust counted) by this much
    skInvisBust: 800,    // Tàng Hình: a rent the seat cannot pay at all (cash + sale values) counts this much more than the rent (it is a bankruptcy)
    skInvisForced: 0.25, // Tàng Hình: a rent above the cash forces sales; the part of the rent above the cash counts this share more
    skDefer: 60,         // Hoãn Nợ in a debt: the liquidation cost it saves (times the chance the cash comes in time) must reach this much
    skDeferRisk: 0.25,   // Hoãn Nợ in a debt: when the cash does not come in time the liquidation only happens later, at this share of its cost extra
    skDeferInt: 60,      // Hoãn Nợ after a loan / mortgage: the interest it saves over the grace must reach this much
    deferKeep: 200,      // a deferred debt is paid early (payDefer) when this much cash is left after it; the reserve of the bot also counts the pending debt
    skCtrl: 150,         // Điều Khiển: the expected landing gain a foe makes by aiming its next throw (times how likely it is to aim) must reach this much
    skCtrlHuman: 0.6,    // Điều Khiển: chance that a human seat aims its throw by expected value (a Khó seat counts 1, a built-in computer 0)
  });

  // the 2 skills a Hard seat picks in the lobby (an array of ids valid for the mode), or null = leave it to the engine's random picks. The lobby of a
  // game with Khó seats (and the Balance Lab) puts the result in seats[s].skills; weights: skillPicks (Solo) / skillPicksTeam (Team Mode); '' = random.
  // A pair that is invalid for the mode, or holds a hidden skill (`isHidden` of tycoon-skills/skills.js, HIDDEN_SKILLS), is never returned: null
  function pickSkills(mode, weights) {
    const W = Object.assign({}, WEIGHTS, weights), team = mode === 'team', SKM = skillModule();
    const ids = String(team && W.skillPicksTeam ? W.skillPicksTeam : W.skillPicks).split(',').map(x => x.trim()).filter(Boolean);
    if (!ids.length || !SKM) return null;
    if (ids.some(id => SKM.isHidden(id))) return null;
    return SKM.validatePicks(SKM.REGISTRY, ids, { mode: team ? 'team' : 'solo' }).ok ? ids : null;
  }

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
      const dm = W.v5e && G.skills && G.skills.pl[s] ? G.skills.pl[s].fx.find(f => f.id === 'deferred') : null; // V5e: a deferred debt is still owed: its money is not for buying
      return Math.max(W.reserveMin, W.reserveExp * exp + W.reserveWorst * worst) + (dm && dm.amt > 0 ? dm.amt : 0);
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

    // ── optional skills (V5a): expected value with one-step lookahead. No copy of the game and no search: every number comes from the board model,
    // the rent / price functions of the engine and the marks in G.skills. A decided seat never gets the built-in skill rules, so this is the only place that uses skills ──
    const SKM = skillModule(), REGS = T.SKILLS, P2 = k => (6 - Math.abs(k - 7)) / 36; // P2: chance of the sum k of two dice
    const skp = id => REGS.byId[id].params;
    const fx = (G, v, id) => !!G.skills.pl[v] && G.skills.pl[v].fx.some(f => f.id === id);
    const skillOf = (legal, id) => legal.filter(a => a.t === 'skill' && a.id === id);
    // what ending a move on square q is worth to s (money): the salary when it passes Start, the rent it would pay, the tax, Côn Đảo, or the income of the square it can buy
    // (a group it completes is inside income(): the rent of the other squares of the group rises) or build on. ctx = { land, locked }
    function landValue(G, s, q, wrap, ctx) {
      const P = G.pl[s], t = SQ[q].t;
      const v = wrap ? T.SALARY : 0;
      if (t === 'tax') return v - (ctx.cloak ? 0 : T.netWorth(G, s) * T.TAX_RATE); // V5e: Tàng Hình waives the tax, the island, a foe's rent (the salary stays)
      if (t === 'island') return v - (ctx.cloak ? 0 : W.jailTurn);
      if (!T.isProp(q)) return v;
      const p = G.props[q], o = p.owner;
      if (o >= 0) {
        if (o !== s && (T.isFoe ? T.isFoe(G, s, o) : true) && !p.mort && !G.pl[o].out) return ctx.cloak ? v : v - T.rentFor(G, q, s);
        if (o !== s || ctx.locked || t !== 'city' || p.lv >= 5) return v;
        return P.cash >= T.cumCost(q, p.lv, p.lv + 1, G, s) ? v + Math.max(0, income(G, ctx.land, q, s, p.lv + 1) - income(G, ctx.land, q, s, p.lv)) : v;
      }
      if (ctx.locked) return v;
      const cost = t === 'tour' ? T.tourPrice(G, s, q) : T.cumCost(q, 0, 1, G, s);
      if (P.cash < cost) return v;
      const lv = t === 'tour' ? 0 : 1;
      return v + income(G, ctx.land, q, s, lv) + (nearWin(G, s, q, lv) ? W.skNear : 0);
    }
    // the context of a landing valuation: foes' landings, a Phong Tỏa lock, and (V5e) whether the seat is cloaked now (Tàng Hình: the lock does not bite either)
    const mkCtx = (G, s) => { const cloak = !!(W.v5e && T.invisNow && T.invisNow(G, s)); return { land: foeLandings(G, s), locked: !cloak && !!G.skills && fx(G, s, 'lock'), cloak }; };
    const valAt = (G, s, ctx, k) => landValue(G, s, (G.pl[s].pos + k) % N, G.pl[s].pos + k >= N, ctx);
    // the dice window: the squares are the dice total plus Thần Xúc Xắc's change plus Cướp Đường's extra square; the best use of Đổi Vận (reroll), Thần Xúc Xắc, Cướp Đường, or { t: 'go' }
    function diceSkill(G, s, legal) {
      const R = G.roll, ctx = mkCtx(G, s);
      const memo = new Map(), val = k => { let x = memo.get(k); if (x === undefined) memo.set(k, x = valAt(G, s, ctx, k)); return x; };
      const base = R.d[0] + R.d[1] + (R.adj || 0), dbl = R.d[0] === R.d[1];
      const shifts = skillOf(legal, 'thienco'), extras = skillOf(legal, 'nguctrung'), reroll = skillOf(legal, 'thoikhong')[0];
      const tp = shifts.length ? skp('thienco') : null;
      // value of a total (no reroll left): Thần Xúc Xắc and Cướp Đường are used when they pay for their charge
      const bestAt = (sum, dbl2, canShift, canExtra) => {
        let best = { v: val(sum) + (dbl2 ? W.skDouble : 0), a: null };
        if (canShift) for (const o of [1, -1]) {
          const to = o > 0 ? sum + tp.delta : Math.min(sum, Math.max(tp.minMove, sum - tp.delta));
          const v = val(to) + (dbl2 ? W.skDouble : 0) - W.skShift;
          if (v > best.v) best = { v, a: { o } };
        }
        if (canExtra && dbl2) { const v = val(sum + 1) + W.skDouble - W.skExtra; if (v > best.v) best = { v, a: { extra: 1 } }; } // Cướp Đường: +1 square on any double (P5)
        return best;
      };
      const now = bestAt(base, dbl, shifts.length > 0, extras.length > 0);
      if (reroll) {
        let ev = 0;
        for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) ev += bestAt(a + b, a === b, shifts.length > 0, extras.length > 0).v / 36;
        if (ev - W.skReroll > now.v) return reroll;
      }
      if (now.a && now.a.o) return shifts.find(a => a.opt === now.a.o) || { t: 'go' };
      if (now.a && now.a.extra) return extras.find(a => a.opt === now.a.extra) || { t: 'go' };
      return { t: 'go' };
    }
    // chance the foe passes Start with its next roll (it needs at least dist squares)
    const reachP = dist => { let p = 0; for (let k = Math.max(2, dist); k <= 12; k++) p += P2(k); return p; };
    const CARD_VALUE = { free: 220, half: 130, shield: 130, jail: 90, parity: 30 }; // what a stolen card is worth (money)
    // ── V5b: Phản Đòn, Khiên Đồng Đội, Sốt Đất, Đi Đường Tắt, Hội Quân, the trap by passing foes and the ticket pick. Public information only (marks, skills of the foes and their recharge) ──
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const avgRoll = (G, s, ctx) => { let a = 0; for (let k = 2; k <= 12; k++) a += P2(k) * valAt(G, s, ctx, k); return a; }; // a normal roll, no salary credit for doubles
    const leadOf = (G, w) => { const act = T.active(G); return clamp((T.netWorth(G, w) - act.reduce((t, v) => t + T.netWorth(G, v), 0) / act.length) / G.skills.v0, -0.5, 1); };
    // chance (0..1) that the skill id of seat v is ready now (1) or within 2 rounds (0.5): the recharge state is public
    const readyP = (G, v, id) => { if (SKM.usesLeft(G.skills, REGS, v, id) > 0) return 1; const due = SKM.nextCharge(G.skills, v, id); return due !== null && due - G.round <= 2 ? 0.5 : 0; };
    const hostile = (G, a, b) => (T.isFoe ? T.isFoe(G, a, b) : a !== b);
    // rent seat w expects to pay over its next turns
    const rentOwed = (G, w, turns) => {
      const f = M.fromPos(posOf(G, w), turns); let r = 0;
      for (const i of T.PROPS) { const o = G.props[i].owner; if (o >= 0 && o !== w && !G.props[i].mort && !G.pl[o].out && hostile(G, w, o)) r += f[i] * T.rentFor(G, i, w); }
      return r;
    };
    // V5f: what a seal costs seat w (money, public information): the seal stops its ready active skills (skSeal each) and every passive skill it holds (skSealPassive each, they fire only now and then)
    // until it passes Start or 3 rounds; the leader loses more (it is the seat whose skills decide the game). Before V5f only 2 ready skills x 70 = 140 < skAtk 150: never reached
    function sealGain(G, w) {
      let n = 0;
      for (const x of G.skills.pl[w].ids) n += REGS.byId[x].kind === 'active' ? (SKM.usesLeft(G.skills, REGS, w, x) > 0 ? W.skSeal : 0) : W.skSealPassive;
      return n * (1 + Math.max(0, leadOf(G, w)));
    }
    // what the attack skill id costs seat w when it hits (the same figures the attacker's EV uses in rollSkill, seen from the victim)
    function attackDmg(G, w, id) {
      const V0 = G.skills.v0, ld = leadOf(G, w), P = G.pl[w];
      switch (id) {
        case 'dinhthan': return W.skFreeze * (1 + ld) + (T.goalsOf(G, w).some(x => x.max - x.n <= 1 && x.n > 0) ? W.skStop : 0);
        case 'phongtoa': return W.skLock * Math.min(P.cash, V0) * (1 + ld);
        case 'tietlo': { const dist = N - P.pos, p1 = reachP(dist); return T.SALARY * (p1 + (dist <= 24 ? 0.4 * (1 - p1) : 0)) * skp('tietlo').cutRate; }
        case 'tauhoa': return (skp('tauhoa').rentMult - 1) * rentOwed(G, w, 2);
        case 'phongan': return sealGain(G, w);
        case 'dieuthu': return Math.max(0, ...Object.keys(CARD_VALUE).filter(c => P.hold[c] > 0).map(c => CARD_VALUE[c]));
        default: return 0; // Hoán Đổi (a swap turned back is the same swap) and the rest
      }
    }
    // expected loss of seat w from the foes' skills that carry one of the tags (ready attacks, public skills of the foes); a leader is hit more often
    function threatOn(G, w, tags) {
      let tot = 0;
      const ld = leadOf(G, w), act = T.active(G);
      for (const v of act) {
        if (v === w || !hostile(G, w, v) || !G.skills.pl[v] || fx(G, v, 'seal')) continue;
        const nT = act.filter(u => u !== v && hostile(G, v, u)).length || 1;
        for (const id of G.skills.pl[v].ids) {
          const d = REGS.byId[id];
          if (d.kind !== 'active' || !d.tags.some(t => tags.includes(t))) continue;
          const r = readyP(G, v, id);
          if (r) tot += r * Math.min(1, (1 + Math.max(0, ld)) / nT) * W.skFoeUse * attackDmg(G, w, id);
        }
      }
      return tot;
    }
    // Sốt Đất: the extra rent of the first foe stop on square i (the mark waits for it, no time limit; the horizon bounds what I count)
    const hotEv = (G, i, land) => skp('cuucung').rentUp * T.rentBase(G, i) * (1 - Math.exp(-land[i]));
    // Thiên La Địa Võng: a trap cuts the move of any foe whose path crosses the square (chance each time), so it makes the foe stop there and pay. Foes who would stop there anyway pay
    // already: only the passing ones count. Lifetime: until the owner passes Start (laps).
    function trapEv(G, s, i, live) {
      const tp = skp('diavong'), mu = M.rollsPerTurn * 7, L = clamp(((N - G.pl[s].pos) + (tp.laps - 1) * N) / mu, 1, W.horizon);
      let e = 0;
      for (const v of live) {
        const d = ((i - posOf(G, v)) % N + N) % N || N, pass = clamp((L * mu - d) / mu + 0.5, 0, 1), stop = Math.min(1, M.fromPos(posOf(G, v), Math.ceil(L))[i]);
        e += T.rentFor(G, i, v) * tp.chance * Math.max(0, pass - stop);
      }
      return e;
    }
    // the V5b rules of the roll window (before the roll, also before a ticket pick: the legal list then only holds skills that leave the move alone)
    function v5bRoll(G, s, legal, add, repl) {
      const P = G.pl[s];
      // Phản Đòn: a standing mark that turns the next attack back; worth what the foes' ready attacks would cost me (and a share of it for them)
      for (const a of skillOf(legal, 'cankhon')) add(a, threatOn(G, s, ['attack.single']) * (1 + W.skReflect), W.skMirror);
      // Khiên Đồng Đội: a shield for me and for my teammate (one that already carries a shield is not counted)
      for (const a of skillOf(legal, 'songlong')) {
        const m = T.mateOf ? T.mateOf(G, s) : null; let ev = 0;
        for (const w of m === null ? [s] : [s, m]) if (!fx(G, w, 'shield')) ev += threatOn(G, w, ['attack.single', 'debuff.rent']);
        add(a, ev, W.skShield);
      }
      // Sốt Đất: the own square the foes will most probably stop on (times its rent); an old mark moves only when the new square is clearly better
      const hots = skillOf(legal, 'cuucung');
      if (hots.length) {
        const land = foeLandings(G, s), S = G.skills;
        const old = Object.keys(S.wards).map(Number).filter(i => S.wards[i].owner === s && T.squareEffectOf(G, 'ward', i));
        const cur = old.length ? Math.max(...old.map(i => hotEv(G, i, land))) : 0;
        for (const a of hots) {
          if (old.includes(a.i)) continue;
          const ev = hotEv(G, a.i, land);
          if (!old.length || (ev >= cur * W.skHotMove && ev - cur >= W.skHot)) add(a, ev, W.skHot);
        }
      }
      // Đi Đường Tắt / Hội Quân replace the roll: a 1..4 hop or the teammate's square against what a normal roll is worth (a double included)
      const hops = skillOf(legal, 'sucdia'), musters = skillOf(legal, 'tamhuu').filter(a => !G.pl[a.target].bus);
      if ((hops.length || musters.length) && !P.bus) {
        const ctx = mkCtx(G, s), normal = avgRoll(G, s, ctx) + W.skDouble / 6;
        for (const a of hops) add(a, valAt(G, s, ctx, a.opt) - normal, W.skHop, repl);
        for (const a of musters) add(a, landValue(G, s, G.pl[a.target].pos, false, ctx) - normal, W.skMuster, repl);
      }
    }
    // the ticket pick (bus / flight ticket, or a card that flies anywhere): the destination by value, like a landing: its own completion square, rent to avoid, the salary of Start
    function ticketAct(G, s, legal) {
      const kind = G.pick.kind, opts = legal.filter(a => a.t === 'pick');
      if (!opts.length || !['bus', 'fly', 'flyAny'].includes(kind)) return null;
      const P = G.pl[s], ctx = mkCtx(G, s), fee = kind === 'bus' ? T.busFeeOf(G, s) : 0;
      let best = null;
      for (const a of opts) {
        const v = landValue(G, s, a.i, kind === 'bus' && a.i < P.pos, ctx) - fee; // a bus ride passes Start when it wraps; a flight never pays the salary
        if (!best || v > best.v) best = { a, v };
      }
      const skip = (kind === 'bus' || kind === 'fly') && legalOf(legal, 'pickSkip');
      if (skip && avgRoll(G, s, ctx) + W.skDouble / 6 > best.v) return skip; // the ticket is lost either way: a normal roll is better than every square
      return best.a;
    }
    // the roll window (before the roll): Hóa Vàng, the attack skills with the best target, the trap; the best expected gain wins when it reaches its threshold
    function rollSkill(G, s, legal) {
      const P = G.pl[s], V0 = G.skills.v0, mine = T.netWorth(G, s), cand = [], repl = []; // repl: skills that replace the roll (the turn is spent), used only when no other skill is worth its charge
      const add = (a, ev, min, to) => { if (ev >= min) (to || cand).push({ a, ev }); };
      // Hóa Vàng: free money, kept for a debt unless the cash is short (or the game is about to end)
      for (const a of skillOf(legal, 'hoathach')) add(a, 0, P.cash < W.skLowCash * V0 || (G.maxRound && G.maxRound - G.round <= 1) ? 0 : Infinity);
      const hit = v => !fx(G, v, 'mirror') && !fx(G, v, 'shield'); // a mirror turns the attack back, a shield eats it: the charge would be wasted
      const lead = v => Math.max(-0.5, Math.min(1, (T.netWorth(G, v) - mine) / V0));
      const nearWinFoe = v => T.goalsOf(G, v).some(x => x.max - x.n <= 1 && x.n > 0);
      const rentFromV = (v, turns, from) => { // rent my side expects from foe v over its next turns (from: a square instead of where it is, Hoán Đổi)
        const f = M.fromPos(from === undefined ? posOf(G, v) : from, turns); let r = 0;
        for (const i of T.PROPS) { const o = G.props[i].owner; if (o >= 0 && o !== v && !G.props[i].mort && !(T.isFoe ? T.isFoe(G, s, o) : o !== s)) r += f[i] * T.rentFor(G, i, v); }
        return r;
      };
      const on = id => skillOf(legal, id).filter(a => hit(a.target) && (id === 'dinhthan' || !G.pl[a.target].jail)); // ENG-8: a rich jailed foe is a legal Đóng Băng target, the engine decides (legal); the other attacks stay off a jailed foe as before (a bot choice: he is not on the road, pays no rent, passes no Start)
      for (const a of on('dinhthan')) add(a, W.skFreeze * (1 + lead(a.target)) + (nearWinFoe(a.target) ? W.skStop : 0) - rentFromV(a.target, 1), W.skAtk);
      for (const a of on('phongtoa')) add(a, W.skLock * Math.min(G.pl[a.target].cash, V0) * (1 + lead(a.target)) + (nearWinFoe(a.target) ? W.skStop : 0), W.skAtk);
      for (const a of on('tietlo')) {
        const dist = N - G.pl[a.target].pos, p1 = reachP(dist);
        add(a, T.SALARY * (p1 + (dist <= 24 ? 0.4 * (1 - p1) : 0)) * skp('tietlo').cutRate * 2, W.skAtk); // half of the salary moves to me and the foe loses it: a swing of twice the cut
      }
      for (const a of on('tauhoa')) add(a, (skp('tauhoa').rentMult - 1) * rentFromV(a.target, 2), W.skAtk);
      for (const a of skillOf(legal, 'phongan')) {
        if (!hit(a.target)) continue;
        add(a, sealGain(G, a.target), W.skAtk);
      }
      for (const a of skillOf(legal, 'dieuthu')) if (hit(a.target)) add(a, (CARD_VALUE[a.opt] || 0) * Math.min(skp('dieuthu').takeCount, G.pl[a.target].hold[a.opt]), W.skAtk);
      // Hoán Đổi replaces the roll: worth the foe's square against what a normal roll is worth on average (no salary, nothing resolved on the way). V5b: the foe is moved
      // to my square, so the rent it will pay my side from there instead of from where it was counts too
      const swaps = skillOf(legal, 'dihinh').filter(a => hit(a.target) && !G.pl[a.target].bus);
      if (swaps.length && !P.bus) {
        const ctx = mkCtx(G, s);
        const avg = avgRoll(G, s, ctx);
        for (const a of swaps) {
          const rel = W.v5b && !G.pl[a.target].jail ? W.skSwapRel * (rentFromV(a.target, 2, P.pos) - rentFromV(a.target, 2)) : 0;
          add(a, landValue(G, s, G.pl[a.target].pos, false, ctx) - avg + rel, W.skSwap, W.v5b ? repl : cand);
        }
      }
      if (W.v5b) v5bRoll(G, s, legal, add, repl);
      if (W.v5e) v5eRoll(G, s, legal, add, hit);
      // the trap: my property that costs the foes most (chance × rent × laps). V5b: foes that PASS the square count (a trap cuts any move that crosses it), not only the stops
      const traps = skillOf(legal, 'diavong');
      if (traps.length) {
        const tp = skp('diavong'), live = foes(G, s).filter(v => !G.pl[v].jail && !G.pl[v].bus);
        for (const a of traps) {
          if (W.v5b) { add(a, trapEv(G, s, a.i, live), W.skTrap); continue; }
          let e = 0; for (const v of live) e += T.rentFor(G, a.i, v); add(a, e * tp.chance * tp.laps * (1 - M.landing[a.i]), W.skTrap);
        }
      }
      const best = xs => xs.reduce((x, y) => (y.ev > x.ev ? y : x));
      return cand.length ? best(cand).a : repl.length ? best(repl).a : null;
    }
    // skills the Hard bot has no expected-value rule for: the built-in rules of the engine decide those (V5a also left the ones V5b now rates)
    const FALLBACK = W.v5e ? [] : W.v5b ? ['bequan', 'hoanno', 'dieukhien'] : ['cankhon', 'songlong', 'cuucung', 'bequan', 'sucdia', 'tamhuu', 'dieukhien']; // dieukhien (ENG-7): the built-in rule (the foe who leads) decides
    const ticketWindow = G => G.step === 'pick' && !!G.pick && !G.again && G.doubles === 0 && ((G.pick.kind === 'bus' && !!G.pl[G.turn].bus) || (G.pick.kind === 'fly' && !!G.pl[G.turn].fly));
    function skillAct(G, s, legal) {
      if (!G.skills.pl[s] || !legal.some(a => a.t === 'skill')) return null;
      if (G.step === 'dice') return G.roll ? diceSkill(G, s, legal) : null;
      if (G.step === 'debt') return skillOf(legal, 'hoathach')[0] || (W.v5e ? deferDebt(G, s, legal) : skillOf(legal, 'hoanno')[0]) || null; // before anything is sold (Hoãn Nợ: the Hard seat would otherwise sell land, mortgage or go bankrupt)
      if (G.step !== 'roll' && !(W.v5b && ticketWindow(G))) return null;
      const a = rollSkill(G, s, legal);
      if (a) return a;
      if (!FALLBACK.length || G.step === 'roll' && G.pl[s].bus || !T.botSkillPick) return null; // a ticket turn has no dice to replace
      const b = T.botSkillPick(G, s);
      return b && FALLBACK.includes(b.id) ? b : null;
    }

    // ── V5c: throw power. The dice total of a throw by power (engine rollTotalDist, exact) is known for the 11 aims 2..12 (computed once), so one decision = the value of the 11 totals
    // (landValue, the same function Thần Xúc Xắc / Đổi Vận use; a foe's trap on the way cuts the move short) × 11 distributions. No copy of the game, no search. The chance of a double is
    // 1/6 whatever the power (the engine keeps it), so the extra turn does not change which aim is best and is not valued. A jail roll, a ticket turn and an even / odd card stay plain.
    const AIM = [], PLAIN = T.rollTotalDist ? T.rollTotalDist(null).p : null;
    if (PLAIN) for (let t = 2; t <= 12; t++) AIM[t] = T.rollTotalDist((t - 2) / 10).p;
    const aimStat = opts.onAim || null;
    // value of moving k squares: a live foe trap on the way stops the mover there with the trap's chance (the first trap that fires; Tàng Hình ignores them)
    function aimVal(G, s, ctx, k, traps) {
      if (!traps) return valAt(G, s, ctx, k);
      const pos = G.pl[s].pos; let alive = 1, v = 0;
      for (let j = 1; j <= k; j++) { const q = (pos + j) % N; if (traps[q]) { v += alive * traps[q] * valAt(G, s, ctx, j); alive *= 1 - traps[q]; } }
      return v + alive * valAt(G, s, ctx, k);
    }
    // the live foe traps on the 12 squares ahead of s (square -> chance a trap stops the mover), null when none or when s is cloaked (Tàng Hình ignores them)
    function trapsOf(G, s) {
      const P = G.pl[s]; let traps = null;
      if (G.skills && !T.invisNow(G, s)) for (let j = 1; j <= 12; j++) { const q = (P.pos + j) % N, e = T.squareEffectOf(G, 'trap', q); if (e && hostile(G, s, e.owner)) (traps || (traps = {}))[q] = skp('diavong').chance; }
      return traps;
    }
    // the power (0..1) to throw with now, or null = a plain throw
    function aimPower(G, s) {
      const P = G.pl[s];
      if (!W.power || !PLAIN || G.step !== 'roll' || P.jail || P.bus || P.fly) return null;
      const ctx = mkCtx(G, s);
      const traps = trapsOf(G, s);
      const val = [];
      for (let k = 2; k <= 12; k++) val[k] = aimVal(G, s, ctx, k, traps);
      const ev = d => { let e = 0; for (let k = 2; k <= 12; k++) e += d[k] * val[k]; return e; };
      const plain = ev(PLAIN);
      let bt = 0, best = -Infinity;
      for (let t = 2; t <= 12; t++) { const e = ev(AIM[t]); if (e > best + 1e-9) { best = e; bt = t; } }
      const gain = best - plain, use = gain >= W.powerMin;
      if (aimStat) aimStat({ s, gain: use ? gain : 0, best: gain, aimed: use, total: use ? bt : 0 });
      return use ? (bt - 2) / 10 : null;
    }

    // ── V5e: Tàng Hình (bequan), Hoãn Nợ (hoanno), Điều Khiển (dieukhien) by expected value. Same style as the rest: public information, the board model and the engine's price functions, no game copy ──
    const expect = (d, val) => { let e = 0; for (let k = 2; k <= 12; k++) e += d[k] * val[k]; return e; };
    const bestAim = val => { let b = -Infinity; for (let t = 2; t <= 12; t++) b = Math.max(b, expect(AIM[t], val)); return b; };
    const aims = () => !!(W.power && PLAIN);
    // what the seat would have paid / lost on landing on q when it can be avoided: a bust (rent above cash + sale values) and the forced sales of a rent above the cash (extra on top of landValue)
    function hardship(G, s, q) {
      if (!T.isProp(q)) return 0;
      const p = G.props[q], o = p.owner;
      if (o < 0 || o === s || !hostile(G, s, o) || p.mort || G.pl[o].out) return 0;
      const rent = T.rentFor(G, q, s), P = G.pl[s];
      return (rent > T.liquid(G, s) ? W.skInvisBust : 0) + Math.max(0, rent - P.cash) * W.skInvisForced;
    }
    // what being unable to take over a foe's city at q costs: the offer the bot would have taken (a completed group, or the income beating the price)
    function takeoverLoss(G, s, q, ctx) {
      if (!T.takeoverOk(G, s, q) || G.props[q].mort) return 0;
      const P = G.pl[s], p = G.props[q], price = T.takeoverPrice(G, q, s);
      if (P.cash - price < reserve(G, s)) return 0;
      const completes = GROUP_IDX[SQ[q].g].every(j => j === q || G.props[j].owner === s);
      return Math.max(0, income(G, ctx.land, q, s, p.lv) - W.takeoverMin * price) + (completes ? W.skNear : 0);
    }
    // Tàng Hình: how much better the cloaked move turn is than the best uncloaked one (money). Roll window: the 11 totals with the bot's own aim (the landing distribution is known);
    // ticket window: the best destination. The cloak waives the rents, tolls, traps, tax, Côn Đảo and the Chance cards (the average card is worth about nothing) and keeps the salary and every
    // purchase; it takes away the takeover offers (counted as a loss) and a Phong Tỏa lock stops biting.
    function cloakGain(G, s, legal) {
      const P = G.pl[s], base = mkCtx(G, s), cl = Object.assign({}, base, { cloak: true, locked: false });
      if (G.step === 'pick') {
        const kind = G.pick.kind, fee = kind === 'bus' ? T.busFeeOf(G, s) : 0; let bn = -Infinity, bc = -Infinity;
        for (const a of legal.filter(x => x.t === 'pick')) {
          const wrap = kind === 'bus' && a.i < P.pos;
          bn = Math.max(bn, landValue(G, s, a.i, wrap, base) - fee - hardship(G, s, a.i) + takeoverLoss(G, s, a.i, base));
          bc = Math.max(bc, landValue(G, s, a.i, wrap, cl) - fee);
        }
        return bn === -Infinity ? 0 : bc - bn;
      }
      const traps = trapsOf(G, s), vn = [], vc = [];
      for (let k = 2; k <= 12; k++) {
        const q = (P.pos + k) % N;
        vn[k] = aimVal(G, s, base, k, traps) - hardship(G, s, q) + takeoverLoss(G, s, q, base);
        vc[k] = valAt(G, s, cl, k);
      }
      return aims() ? bestAim(vc) - bestAim(vn) : expect(PLAIN, vc) - expect(PLAIN, vn);
    }
    // Hoãn Nợ: the cheapest way the bot would raise `short` money in the debt step (loans / mortgages first, then sales: the order of debt()), { ok: can it be raised at all, cost: the value lost doing it }
    function raiseCost(G, s, legal, short) {
      const land = foeLandings(G, s), opts = [];
      for (const a of legal) {
        if (a.t === 'borrow') opts.push({ raise: a.amt, cost: a.amt * T.LOAN_INT * (1 + W.loanHold), tier: 0 });
        else if (a.t === 'mortgage') { const raise = T.mortAmt(G, a.i); opts.push({ raise, cost: raise * T.MORT_INT * (1 + W.mortHold) * W.mortRisk, tier: 0 }); }
        else if ((a.t === 'sell' && !legal.some(x => x.t === 'auction' && x.i === a.i)) || a.t === 'auction') {
          const i = a.i, p = G.props[i], raise = a.t === 'auction' ? T.aucFloor(G, i) : T.sellValue(G, i);
          opts.push({ raise, cost: T.invested(G, i) - raise + income(G, land, i, s, p.lv) - income(G, land, i, -1, p.lv), tier: 1 });
        }
      }
      opts.sort((a, b) => a.tier - b.tier || a.cost / a.raise - b.cost / b.raise);
      let left = short, cost = 0;
      for (const o of opts) { if (left <= 0) break; const f = Math.min(1, left / o.raise); cost += o.cost * f; left -= o.raise * f; }
      return { ok: left <= 0, cost: Math.max(0, cost) };
    }
    // cash the bot expects to hold when a deferral of `x` own turns is over: now + the salary if Start is reached + the rent the foes pay it - the rent it pays
    function cashAfter(G, s, x) {
      const P = G.pl[s], mu = M.rollsPerTurn * 7, toGo = N - P.pos;
      let cash = P.cash + T.SALARY * clamp((mu * x - toGo) / mu + 0.5, 0, 1) - rentOwed(G, s, x);
      for (const v of foes(G, s)) { const f = M.fromPos(posOf(G, v), x); for (const i of T.PROPS) { const p = G.props[i]; if (p.owner === s && !p.mort && f[i]) cash += f[i] * T.rentFor(G, i, v); } }
      return cash;
    }
    // Hoãn Nợ in the debt step (after Hóa Vàng): defer when the cash probably comes in time (the liquidation it saves is worth its charge), or when the debt cannot be raised at all
    // (selling everything is not enough: the deferral only delays, but it costs nothing and the cash may still come)
    function deferDebt(G, s, legal) {
      const a = skillOf(legal, 'hoanno')[0];
      if (!a) return null;
      const D = G.debt, short = D.amt - G.pl[s].cash, x = skp('hoanno').rounds, r = raiseCost(G, s, legal, short);
      if (!r.ok) return a;
      const p = clamp((cashAfter(G, s, x) / D.amt - 0.7) / 0.6, 0, 1);
      return p * r.cost - (1 - p) * W.skDeferRisk * r.cost >= W.skDefer ? a : null;
    }
    // Hoãn Nợ after a loan / mortgage (own turn, no debt): the interest the pause saves (0 when the bot is about to repay anyway)
    function deferInterest(G, s, legal) {
      if (G.step !== 'roll' || liquidity(G, s, legal)) return 0;
      const P = G.pl[s], x = skp('hoanno').rounds; let saved = 0;
      if (P.loan && !P.loan.pause) saved += T.loanOwed(P.loan, G.round + x) - T.loanOwed(P.loan, G.round);
      for (const i of T.CITIES) { const m = G.props[i].mort; if (m && G.props[i].owner === s && !m.pause) saved += T.mortBack(m, G.round + x) - T.mortBack(m, G.round); }
      return saved;
    }
    // Điều Khiển: does seat v throw by power? A human may (the quality of its aim is not known), a Khó seat does, a built-in computer never aims: only public facts (the seat kind)
    const aimsWhen = (G, v) => { const x = G.seats[v]; return !x ? 0 : x.type !== 'bot' ? W.skCtrlHuman : (G.botHard || x.skillsDistinct || x.hard) ? 1 : 0; };
    // what aiming its next throw is worth to seat v (money): the best of the 11 aims against a plain throw, from where it stands; the controlled seat loses exactly this.
    // A foe in Côn Đảo is valued like any other: the engine (ENG-8, jailTargetOk) only offers the jailed foes who can pay their way out
    function ctrlGain(G, v) {
      const w = aimsWhen(G, v), Pv = G.pl[v];
      if (!w || !PLAIN || Pv.bus || Pv.fly || fx(G, v, 'ctrl')) return 0;
      const ctx = mkCtx(G, v), val = [];
      for (let k = 2; k <= 12; k++) val[k] = valAt(G, v, ctx, k);
      return w * (1 + Math.max(0, leadOf(G, v))) * Math.max(0, bestAim(val) - expect(PLAIN, val));
    }
    // the V5e rules of the roll window: add(action, value, threshold)
    function v5eRoll(G, s, legal, add, hit) {
      const cloaks = skillOf(legal, 'bequan');
      if (cloaks.length && !G.pl[s].bus && !T.invisNow(G, s)) { const g = cloakGain(G, s, legal); for (const a of cloaks) add(a, g, W.skInvis); }
      for (const a of skillOf(legal, 'dieukhien')) if (hit(a.target)) add(a, ctrlGain(G, a.target), W.skCtrl);
      const hn = skillOf(legal, 'hoanno'); if (hn.length) { const d = deferInterest(G, s, legal); for (const a of hn) add(a, d, W.skDeferInt); }
    }
    const rollOf = (G, s) => { const par = T.botParity(G, s); if (par) return { t: 'roll', par }; const power = aimPower(G, s); return power === null ? { t: 'roll' } : { t: 'roll', power }; };

    function decide(G, s, legal) {
      if (W.skills && G.skills && (G.step === 'dice' || G.step === 'debt' || G.step === 'roll' || (W.v5b && G.step === 'pick'))) { const a = skillAct(G, s, legal); if (a) return a; }
      if (W.jail && G.step === 'jail') return jail(G, s, legal);
      if (W.debt && G.step === 'debt' && G.debt) return debt(G, s, legal);
      if (W.v5e && (G.step === 'roll' || G.step === 'end')) { const pd = legalOf(legal, 'payDefer'); if (pd && G.pl[s].cash - G.skills.pl[s].fx.find(f => f.id === 'deferred').amt >= W.deferKeep) return pd; } // V5e: pay a deferred debt early, do not hoard
      if (W.repay && (G.step === 'roll' || G.step === 'end')) {
        const a = liquidity(G, s, legal);
        if (a) return a;
        if (G.step === 'roll') return rollOf(G, s); // the built-in repay / redeem rules are skipped
        return null;
      }
      if (G.step === 'visit' && G.visit) return visit(G, s, legal);
      if (W.v5b && W.skills && G.skills && G.step === 'pick' && G.pick) { const a = ticketAct(G, s, legal); if (a) return a; }
      if (W.picks && G.step === 'pick' && G.pick) return pick(G, s, legal);
      return null; // the built-in computer plays every other decision
    }
    decide.pickSkills = mode => pickSkills(mode, W);
    decide.aimPower = aimPower; // V5c: the power the bot would throw with now (null = plain), for the tests and the Lab
    decide.v5e = { cloakGain, ctrlGain, deferDebt, deferInterest, cashAfter, raiseCost, sealGain }; // V5e / V5f: the values behind the rules, for the tests and the Lab
    decide.bidMax = bidMax; // auctions are not turns, so the controller has no hook for them yet (see docs/design/team-skills.md V3)
    return decide;
  }
  // V5c: `powerAim`, the built-in computer that also aims its throws (Lab policy powerAim, off by default). It does exactly what the built-in computer does (the same skill rules, loan repay, redeem,
  // even / odd card, everything else is null = botAct) and only the plain roll gets a power from the bot's aim. weights: { aim } (false: the policy is the built-in computer, make returns null), powerMin
  function makeAim(T, weights) {
    const w = Object.assign({ aim: false, powerMin: WEIGHTS.powerMin }, weights || {});
    if (!w.aim) return null;
    const bot = make(T, { weights: { power: true, powerMin: w.powerMin } });
    return (G, s, legal) => {
      const P = G.pl[s], sk = !!G.skills && !!T.botSkillPick;
      if (sk && (G.step === 'roll' || G.step === 'pick' || G.step === 'debt')) { const a = T.botSkillPick(G, s); if (a) return a; }
      if (sk && G.step === 'dice') return T.botSkillPick(G, s) || { t: 'go' };
      if (G.step !== 'roll') return null;
      if (P.loan) { const owe = T.loanOwed(P.loan, G.round); if (P.cash >= owe + 800 || (P.loan.due - G.round <= 1 && P.cash >= owe)) return { t: 'repay' }; }
      const r = T.botRedeemPick(G, s);
      if (r >= 0) return { t: 'redeem', i: r };
      const par = T.botParity(G, s); if (par) return { t: 'roll', par };
      const power = bot.aimPower(G, s);
      return power === null ? { t: 'roll' } : { t: 'roll', power };
    };
  }
  return { make, makeAim, WEIGHTS, pickSkills };
});
