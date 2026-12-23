// Balance Lab personalities (roadmap L6): computer players built on the `decide(G, s, legal)` hook and `legalActions` (L3).
// They are registered in balance/policies.js, so they are selected like any policy (`--new aggressive`, `--old random`,
// `aggressive:{"reserve":100}`) and their spec (weights) is stored in the run's cfg and compared on resume; the config hash covers the source files only, not the weights.
//
//   default        today's computer (decide = null): the built-in rules play; same as `builtin`, named for the Lab roster
//   random         the fuzz player of B0: a uniformly random legal action (finishing turns often enough for games to end)
//   aggressive     buys and builds everything it can afford, takes squares over whenever it can pay, uses skills a lot
//   conservative   keeps a large cash reserve, builds low, never takes over, repays loans early, rarely uses a skill
//   investor       builds to landmarks and buys tours, takes over only to complete or break a monopoly
//   tactical       plays for colour groups (own group, block a foe's group), upgrades a complete group only, aims skills at the richest foe
//
// Every personality except `default` / `random` only takes the decisions below and returns null for the rest, so the built-in computer
// plays them (debts, auctions, jail, picks, casino, spy, loans on offer): the personalities differ in HOW they invest and use skills,
// not in how they get out of trouble. All of them can choose a `{ t: 'skill', ... }` action when legalActions lists one (skills on),
// and play the dice step. They never rely on a particular skill: the candidates come from `legal`.
// No state is kept between decisions or games: the chance draws come from a hash of the game state (seat, seq, round, step, cash,
// position), so the same seed gives the same game for any worker count and a replay.
'use strict';
const { hash32 } = require('./rng.js');

// shared weights of the rule-based personalities
//   skillRate      chance to use a listed skill at a decision where some are legal (0..0.9: the cap guarantees the turn goes on)
//   reserve        cash kept after buying / building on a visit
//   maxLv          highest level built in one visit (5 = landmark)
//   tours          buy a tour square; tourReserve = cash kept after it
//   takeover       0 never, 1 only when it completes or breaks a colour group, 2 whenever affordable; takeoverReserve = cash kept
//   groupFocus     buy cities only for the colour groups (own, open or blocking a foe about to complete one), upgrade only a complete group
//   repayKeep      repay a loan when the cash is at least what is owed plus this (the built-in computer: 800)
const RULE_BASE = { skillRate: 0.4, reserve: 300, maxLv: 5, tours: true, tourReserve: 150, takeover: 1, takeoverReserve: 300, groupFocus: false, repayKeep: 800 };
const DEFS = {
  aggressive:   Object.assign({}, RULE_BASE, { skillRate: 0.6, reserve: 0, tourReserve: 0, takeover: 2, takeoverReserve: 0 }),
  conservative: Object.assign({}, RULE_BASE, { skillRate: 0.15, reserve: 600, maxLv: 2, tourReserve: 800, takeover: 0, repayKeep: 200 }),
  investor:     Object.assign({}, RULE_BASE, { skillRate: 0.3, reserve: 200, tourReserve: 200, takeoverReserve: 400 }),
  tactical:     Object.assign({}, RULE_BASE, { skillRate: 0.5, groupFocus: true }),
};
const RANDOM_DEFAULTS = { skillRate: 0.5, mix: 0.9 }; // mix: share of decisions taken among the turn-moving actions (roll, end, buy, pay, ...)

// deterministic uniform draw in [0, 1) from the state the decision is taken in
const draw = (G, s, tag) => { const P = G.pl[s]; return hash32(`${tag}/${G.seq}/${s}/${G.round}/${G.step}/${P.cash}/${P.pos}`) / 4294967296; };
const pickOf = (xs, u) => xs[Math.min(xs.length - 1, Math.floor(u * xs.length))];

// a skill action of `legal`: skill chosen uniformly among the listed ones (not among their options, so skills with many targets are not favoured);
// `choose(actions)` picks the action of that skill (default: uniform)
function skillAction(G, s, legal, rate, choose) {
  const sk = legal.filter(a => a.t === 'skill');
  if (!sk.length || draw(G, s, 'skill') >= Math.min(0.9, Math.max(0, rate))) return null;
  const ids = [...new Set(sk.map(a => a.id))], id = pickOf(ids, draw(G, s, 'skillid')), mine = sk.filter(a => a.id === id);
  return choose ? choose(mine) : pickOf(mine, draw(G, s, 'skillopt'));
}

function makeRandom(T, W) {
  const PREFERRED = ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay', 'go'];
  return function decide(G, s, legal) {
    if (!legal.length) return null;
    const sk = skillAction(G, s, legal, W.skillRate);
    if (sk) return sk;
    const pref = legal.filter(a => PREFERRED.includes(a.t)), pool = pref.length && draw(G, s, 'mix') < W.mix ? pref : legal;
    return pickOf(pool, draw(G, s, 'choice'));
  };
}

function makeRules(T, W) {
  const { SQ, GROUP_IDX } = T;
  const foes = (G, s) => T.active(G).filter(v => (T.isFoe ? T.isFoe(G, s, v) : v !== s));
  // highest legal level of a buy / build action within the reserve and the level cap
  function build(G, s, legal, from, i, reserve) {
    let best = null;
    for (const a of legal) if (a.t === 'buy' && a.lv <= W.maxLv && T.cumCost(i, from, a.lv, G, s) <= G.pl[s].cash - reserve && (!best || a.lv > best.lv)) best = a;
    return best;
  }
  // does the colour group of city i deserve my money? (own group, a group nobody has started, or one a foe is about to complete)
  function groupWorth(G, s, i) {
    const grp = GROUP_IDX[SQ[i].g], owners = grp.filter(j => j !== i).map(j => G.props[j].owner);
    const mine = owners.filter(o => o === s).length, foe = new Set(owners.filter(o => o >= 0 && o !== s));
    if (mine > 0 || foe.size === 0) return true;
    return foe.size === 1 && owners.every(o => o >= 0 && o !== s && foe.has(o)); // the one foe holds all the others: block it
  }
  function visit(G, s, legal) {
    const { i, mode } = G.visit, P = G.pl[s], p = G.props[i], has = t => legal.some(a => a.t === t);
    if (mode === 'buy' || mode === 'upgrade') {
      const from = mode === 'buy' ? 0 : p.lv;
      if (W.groupFocus && SQ[i].t === 'city') {
        if (mode === 'buy' && !groupWorth(G, s, i)) return { t: 'skip' };
        if (mode === 'upgrade' && !T.ownsGroup(G, s, SQ[i].g) && p.lv >= 2) return { t: 'skip' };
      }
      return build(G, s, legal, from, i, W.reserve) || { t: 'skip' };
    }
    if (mode === 'tour') return has('buyTour') && P.cash - T.tourPrice(G, s, i) >= W.tourReserve ? { t: 'buyTour' } : { t: 'skip' };
    if (mode === 'takeover') {
      if (!has('takeover') || !W.takeover) return { t: 'skip' };
      const price = T.takeoverPrice(G, i, s);
      if (P.cash - price < W.takeoverReserve) return { t: 'skip' };
      const completes = GROUP_IDX[SQ[i].g].every(j => j === i || G.props[j].owner === s), breaks = T.ownsGroup(G, p.owner, SQ[i].g);
      return W.takeover >= 2 || completes || breaks ? { t: 'takeover' } : { t: 'skip' };
    }
    return null;
  }
  // tactical: the skill against a foe goes at the richest foe, one on a square at the square with the highest rent
  function aimed(G, s) {
    return mine => {
      const a0 = mine[0];
      if (a0.target !== undefined) { const w = foes(G, s); return mine.reduce((a, b) => (T.netWorth(G, b.target) > T.netWorth(G, a.target) && w.includes(b.target) ? b : a)); }
      if (a0.i !== undefined) return mine.reduce((a, b) => (T.rentBase(G, b.i) > T.rentBase(G, a.i) ? b : a));
      return pickOf(mine, draw(G, s, 'skillopt'));
    };
  }
  return function decide(G, s, legal) {
    if (!legal.length) return null;
    if (G.step === 'roll' || G.step === 'dice') {
      const a = skillAction(G, s, legal, W.skillRate, W.groupFocus ? aimed(G, s) : null);
      if (a) return a;
    }
    if (G.step === 'roll' && W.repayKeep !== RULE_BASE.repayKeep) { // repay on my own threshold; the rest of the roll step is left to the built-in computer (which also repays at its own threshold)
      const rep = legal.find(a => a.t === 'repay'), P = G.pl[s];
      if (rep && P.loan && P.cash >= T.loanOwed(P.loan, G.round) + W.repayKeep) return rep;
    }
    if (G.step === 'visit' && G.visit) return visit(G, s, legal);
    return null;
  };
}

// usesSkills: the policy chooses skill actions itself (all of them; `default` is the built-in computer, which uses its own skill rules when it is not decided)
// name → { defaults, usesSkills, make(T, weights) } (policies.js registers them; weights = the overrides of the spec, defaults are added here)
const PERSONALITIES = {
  default: { defaults: null, usesSkills: true, make: () => null },
  random: { defaults: RANDOM_DEFAULTS, usesSkills: true, make: (T, w) => makeRandom(T, Object.assign({}, RANDOM_DEFAULTS, w)) },
};
for (const name of Object.keys(DEFS)) PERSONALITIES[name] = { defaults: DEFS[name], usesSkills: true, make: (T, w) => makeRules(T, Object.assign({}, DEFS[name], w)) };

module.exports = { PERSONALITIES };
