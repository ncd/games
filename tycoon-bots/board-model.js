// Board model for computer players (roadmap V2): how often a player lands on each square, from a Markov chain of the
// real board (two dice, doubles roll again, third double → Côn Đảo, Côn Đảo corner and the "go to" Cơ Hội cards,
// Bến Xe = free choice of the next square). Pure computation on the engine's board data, no game state, no DOM.
//   const M = TycoonBoardModel.of(T)        T = engine of one board (tycoon-hex/engine.js, Tycoon2 forMap(key))
//   M.perTurn[i]   expected landings on square i during one turn of one player (stationary, long run)
//   M.landing[i]   share of all landings that are on square i (sums to 1)
//   M.turnLandings expected landings per turn (> 1 because of doubles); M.rollsPerTurn
//   M.fromPos(pos, turns) expected landings per square during the next `turns` turns from square pos (or 'free')
// Approximations (documented so bots know their limits): Côn Đảo is left on the next turn (short jail, what computers
// usually do by paying), Bến Xe's free choice and the moving Cơ Hội cards (lễ hội, vé máy bay) are spread evenly over
// the board, character abilities that change moves (Tay Đua, Vũ Công, Phi Công…) are ignored.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonBoardModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const cache = new WeakMap();

  function build(T) {
    const N = T.N, SQ = T.SQ, JAIL = T.ISLAND_POS;
    const nCards = T.CARDS.length;
    // where a Cơ Hội card sends the player: fixed square, jail, or anywhere (spread evenly)
    const goTo = { start: T.START_POS, tax: T.TAX_POS, festival: T.FEST_POS, bus: T.BUS_POS };
    const cardMoves = []; // [{ to: square | 'jail' | 'any', p }]
    for (const c of T.CARDS) {
      const a = c.a;
      if (a.go === 'island') cardMoves.push({ to: 'jail', p: 1 / nCards });
      else if (a.go && goTo[a.go] !== undefined && goTo[a.go] >= 0) cardMoves.push({ to: goTo[a.go], p: 1 / nCards });
      else if (a.go === 'festCity' || a.pick === 'flyAny') cardMoves.push({ to: 'any', p: 1 / nCards });
    }
    const stayCard = 1 - cardMoves.reduce((t, m) => t + m.p, 0);
    // states: (square, doubles so far this turn 0..2) plus "free move" (after Bến Xe) — index = d * N + pos, FREE = 3N
    const S = 3 * N + 1, FREE = 3 * N, idx = (pos, d) => d * N + pos;
    // arriving on square q with probability p → outcomes { lands: squares landed on, at: where the token ends,
    // p, next: 'end' (turn over) | 'cont' (doubles: roll again) | 'jail' | 'free' (Bến Xe: free move next turn) }
    function arrive(q, p, cont, depth = 0) {
      const t = SQ[q].t;
      if (t === 'island') return [{ lands: [q], at: JAIL, p, next: 'jail' }];
      if (t === 'bus') return [{ lands: [q], at: q, p, next: 'free' }];
      if (t !== 'chance' || depth > 0) return [{ lands: [q], at: q, p, next: cont }];
      const out = [{ lands: [q], at: q, p: p * stayCard, next: cont }];
      for (const m of cardMoves) {
        if (m.to === 'jail') { out.push({ lands: [q], at: JAIL, p: p * m.p, next: 'jail' }); continue; }
        const dests = m.to === 'any' ? Array.from({ length: N }, (_, r) => [r, 1 / N]) : [[m.to, 1]];
        for (const [r, w] of dests) for (const o of arrive(r, p * m.p * w, cont, depth + 1)) out.push(Object.assign(o, { lands: [q, ...o.lands] }));
      }
      return out;
    }
    // transition matrix (sparse rows) and expected landings per square for each state
    const rows = Array.from({ length: S }, () => new Map()), lands = Array.from({ length: S }, () => new Float64Array(N));
    const add = (from, to, p) => rows[from].set(to, (rows[from].get(to) || 0) + p);
    const take = (from, d, outs) => {
      for (const o of outs) {
        if (!o.p) continue;
        for (const q of o.lands) lands[from][q] += o.p;
        add(from, o.next === 'jail' ? idx(JAIL, 0) : o.next === 'free' ? FREE : idx(o.at, o.next === 'cont' ? d + 1 : 0), o.p);
      }
    };
    for (let d = 0; d < 3; d++) for (let pos = 0; pos < N; pos++) {
      const from = idx(pos, d);
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
        const dbl = a === b;
        if (dbl && d === 2) { add(from, idx(JAIL, 0), 1 / 36); continue; } // third double: Côn Đảo, no landing
        take(from, d, arrive((pos + a + b) % N, 1 / 36, dbl ? 'cont' : 'end'));
      }
    }
    // Bến Xe: the next turn goes to any other square (spread evenly), lands there, turn ends
    for (let r = 0; r < N; r++) if (r !== T.BUS_POS) take(FREE, 0, arrive(r, 1 / (N - 1), 'end'));
    // stationary distribution over states (power iteration)
    let pi = new Float64Array(S).fill(1 / S);
    for (let it = 0; it < 2000; it++) {
      const nx = new Float64Array(S);
      for (let s = 0; s < S; s++) { const w = pi[s]; if (w) for (const [t, p] of rows[s]) nx[t] += w * p; }
      let tot = 0; for (let s = 0; s < S; s++) tot += nx[s];
      let diff = 0; for (let s = 0; s < S; s++) { nx[s] /= tot; diff += Math.abs(nx[s] - pi[s]); }
      pi = nx;
      if (diff < 1e-12) break;
    }
    // landings per roll-state → per turn: a turn starts in a d = 0 state (or FREE); share of states that start a turn
    const perState = new Float64Array(N);
    for (let s = 0; s < S; s++) if (pi[s]) for (let q = 0; q < N; q++) perState[q] += pi[s] * lands[s][q];
    let starts = pi[FREE]; for (let pos = 0; pos < N; pos++) starts += pi[idx(pos, 0)];
    const perTurn = Array.from(perState, v => v / starts);
    const turnLandings = perTurn.reduce((a, b) => a + b, 0), rollsPerTurn = 1 / starts;
    // expected landings on each square during the next `turns` turns of a player now at `pos` (start of a turn):
    // what a computer needs to value a square against where the players really are, not the long-run average
    function fromPos(pos, turns) {
      const acc = new Float64Array(N), midTurn = t => t < 3 * N && t >= N; // d = 1, 2: same turn, roll again
      let v = new Map([[pos === 'free' ? FREE : idx(pos, 0), 1]]);
      for (let k = 0; k < turns; k++) {
        const next = new Map();
        let cur = v;
        for (let r = 0; r < 3 && cur.size; r++) {
          const again = new Map();
          for (const [s, w] of cur) {
            const L = lands[s];
            for (let q = 0; q < N; q++) if (L[q]) acc[q] += w * L[q];
            for (const [t, p] of rows[s]) { const m = midTurn(t) ? again : next; m.set(t, (m.get(t) || 0) + w * p); }
          }
          cur = again;
        }
        v = next;
      }
      return Array.from(acc);
    }
    return { perTurn, landing: perTurn.map(v => v / turnLandings), turnLandings, rollsPerTurn, fromPos };
  }

  // cached per engine (board data never changes for an engine)
  function of(T) { let m = cache.get(T); if (!m) { m = Object.freeze(build(T)); cache.set(T, m); } return m; }
  return { of };
});
