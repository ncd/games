// Balance Lab Team Player (roadmap T4): a computer personality for Team Mode games, built on the same `decide(G, s, legal)` hook
// and `legalActions` as the L6 personalities (balance/personalities.js). Registered in balance/policies.js as `team`, so it is
// selected like any policy (`--new team`, `team:{"yieldGroup":false}`) and its spec (weights) is stored in the run's cfg and compared on resume; the config hash covers the source files only, not the weights.
//
//   team   plays for the team, not only for itself:
//          - leaves a colour group the teammate has started (monopoly win is per player, so two members on one group would only
//            block each other); buys a group nobody holds, its own, or one a foe is about to complete (to block it)
//          - takes a square over only when that completes its own group or breaks a foe's group (a teammate's square is never
//            offered by the rules: `canTakeover` uses isFoe)
//          - skills: when a listed skill can target the teammate (a Team skill) it is aimed at the teammate (`aid`), otherwise at
//            the richest foe; a skill on a square goes at the square with the highest rent
//
// Like the L6 rule-based personalities it only decides the visit (buy / build / tour / takeover) and skills; everything else is
// `null` = the built-in computer plays it. In a Solo game (no teammate) it plays like a group-focused investor. It cannot gift money
// to the teammate: `doGift` is outside legalActions (a decision of the roadmap, not of the Lab). No state is kept between decisions or
// games: chances come from a hash of the game state, so the same seed gives the same game for any worker count and a replay.
'use strict';
const { hash32 } = require('./rng.js');

//   skillRate      chance to use a listed skill at a decision where some are legal (0..0.9: the cap guarantees the turn goes on)
//   reserve        cash kept after buying / building on a visit; tourReserve / takeoverReserve: the same after a tour / a takeover
//   maxLv          highest level built in one visit (5 = landmark)
//   yieldGroup     do not buy a city of a colour group the teammate started (and I have no square of)
//   aid            aim a skill that can target the teammate at the teammate
const DEFAULTS = { skillRate: 0.4, reserve: 300, maxLv: 5, tourReserve: 150, takeoverReserve: 300, yieldGroup: true, aid: true };

// deterministic uniform draw in [0, 1) from the state the decision is taken in (same recipe as personalities.js)
const draw = (G, s, tag) => { const P = G.pl[s]; return hash32(`${tag}/${G.seq}/${s}/${G.round}/${G.step}/${P.cash}/${P.pos}`) / 4294967296; };
const pickOf = (xs, u) => xs[Math.min(xs.length - 1, Math.floor(u * xs.length))];

function make(T, weights) {
  const W = Object.assign({}, DEFAULTS, weights), { SQ, GROUP_IDX } = T;
  const foesOf = (G, s) => T.active(G).filter(v => T.isFoe(G, s, v));
  const isMate = (G, s, v) => v !== s && !T.isFoe(G, s, v);
  // highest legal level of a buy / build action within the reserve and the level cap
  function build(G, s, legal, from, i) {
    let best = null;
    for (const a of legal) if (a.t === 'buy' && a.lv <= W.maxLv && T.cumCost(i, from, a.lv, G, s) <= G.pl[s].cash - W.reserve && (!best || a.lv > best.lv)) best = a;
    return best;
  }
  // does the colour group of city i deserve my money?
  function groupWorth(G, s, i) {
    const owners = GROUP_IDX[SQ[i].g].filter(j => j !== i).map(j => G.props[j].owner);
    const mine = owners.filter(o => o === s).length;
    if (mine > 0) return true;
    if (W.yieldGroup && owners.some(o => isMate(G, s, o))) return false; // the teammate started it: leave it to them
    const foe = new Set(owners.filter(o => o >= 0 && o !== s));
    return foe.size === 0 || (foe.size === 1 && owners.every(o => o >= 0 && o !== s && foe.has(o))); // open group, or block the foe who holds all the others
  }
  function visit(G, s, legal) {
    const { i, mode } = G.visit, P = G.pl[s], p = G.props[i], has = t => legal.some(a => a.t === t);
    if (mode === 'buy' || mode === 'upgrade') {
      if (mode === 'buy' && SQ[i].t === 'city' && !groupWorth(G, s, i)) return { t: 'skip' };
      return build(G, s, legal, mode === 'buy' ? 0 : p.lv, i) || { t: 'skip' };
    }
    if (mode === 'tour') return has('buyTour') && P.cash - T.tourPrice(G, s, i) >= W.tourReserve ? { t: 'buyTour' } : { t: 'skip' };
    if (mode === 'takeover') {
      if (!has('takeover') || P.cash - T.takeoverPrice(G, i, s) < W.takeoverReserve) return { t: 'skip' };
      const completes = GROUP_IDX[SQ[i].g].every(j => j === i || G.props[j].owner === s), breaks = T.ownsGroup(G, p.owner, SQ[i].g);
      return completes || breaks ? { t: 'takeover' } : { t: 'skip' };
    }
    return null;
  }
  // the action of one chosen skill (`mine`: its listed actions): the teammate when it can be targeted, else the richest foe; a square: the highest rent
  function aimed(G, s, mine) {
    const a0 = mine[0];
    if (a0.target !== undefined) {
      const mates = mine.filter(a => isMate(G, s, a.target));
      if (W.aid && mates.length) return mates[0];
      const foes = foesOf(G, s), at = mine.filter(a => foes.includes(a.target));
      return (at.length ? at : mine).reduce((a, b) => (T.netWorth(G, b.target) > T.netWorth(G, a.target) ? b : a));
    }
    if (a0.i !== undefined) return mine.reduce((a, b) => (T.rentBase(G, b.i) > T.rentBase(G, a.i) ? b : a));
    return pickOf(mine, draw(G, s, 'skillopt'));
  }
  return function decide(G, s, legal) {
    if (!legal.length) return null;
    if (G.step === 'roll' || G.step === 'dice') {
      const sk = legal.filter(a => a.t === 'skill');
      if (sk.length && draw(G, s, 'skill') < Math.min(0.9, Math.max(0, W.skillRate))) {
        const ids = [...new Set(sk.map(a => a.id))]; // a skill chosen uniformly, not among its options
        return aimed(G, s, sk.filter(a => a.id === pickOf(ids, draw(G, s, 'skillid'))));
      }
    }
    if (G.step === 'visit' && G.visit) return visit(G, s, legal);
    return null;
  };
}

module.exports = { TEAM_PLAYER: { defaults: DEFAULTS, make: (T, w) => make(T, w) } };
