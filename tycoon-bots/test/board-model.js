// Board model (roadmap V2): landing shares sum to 1; they match an independent Monte Carlo walk of the same
// simplified rules; and they track the landings seen in real all-computer games of the engine (both boards).
const M = require('../board-model.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const { makeRng } = require('../../balance/rng.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return s / Math.sqrt(sa * sb); };

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const m = M.of(T), N = T.N;
  ok(Math.abs(m.landing.reduce((a, b) => a + b) - 1) < 1e-9, `${name}: shares sum to 1`);
  ok(m.turnLandings > 1.1 && m.turnLandings < 1.35, `${name}: landings per turn ${m.turnLandings.toFixed(3)}`);
  ok(M.of(T) === m, `${name}: cached per engine`);
  // independent Monte Carlo of the same simplified rules
  const R = makeRng('board/' + name), d6 = () => 1 + Math.floor(R.random('d') * 6), cnt = new Float64Array(N);
  const go = { start: T.START_POS, tax: T.TAX_POS, festival: T.FEST_POS, bus: T.BUS_POS };
  let pos = 0, total = 0, free = false;
  const land = (q, depth) => {
    cnt[q]++; total++;
    const t = T.SQ[q].t;
    if (t === 'island') return 'jail';
    if (t === 'bus') return 'free';
    if (t !== 'chance' || depth) return q;
    const a = T.CARDS[Math.floor(R.random('c') * T.CARDS.length)].a;
    if (a.go === 'island') return 'jail';
    if (a.go && go[a.go] !== undefined && go[a.go] >= 0) return land(go[a.go], 1);
    if (a.go === 'festCity' || a.pick === 'flyAny') return land(Math.floor(R.random('c') * N), 1);
    return q;
  };
  for (let turn = 0; turn < 400000; turn++) {
    if (free) { free = false; let r; do r = Math.floor(R.random('b') * N); while (r === T.BUS_POS); const o = land(r, 0); pos = o === 'jail' ? T.ISLAND_POS : o === 'free' ? (free = true, r) : o; continue; }
    for (let d = 0; d < 3; d++) {
      const a = d6(), b = d6();
      if (a === b && d === 2) { pos = T.ISLAND_POS; break; }
      const o = land((pos + a + b) % N, 0);
      if (o === 'jail') { pos = T.ISLAND_POS; break; }
      if (o === 'free') { pos = T.BUS_POS; free = true; break; }
      pos = o;
      if (a !== b) break;
    }
  }
  const mc = Array.from(cnt, v => v / total), maxDiff = Math.max(...mc.map((v, i) => Math.abs(v - m.landing[i])));
  ok(maxDiff < 0.0012, `${name}: Monte Carlo agrees (max difference ${(maxDiff * 100).toFixed(3)} pp)`);
  // real engine games: landings of every move
  const real = new Float64Array(N);
  let turns = 0, players = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const n = Math.min(T.NS, 2 + (seed % 5));
    players += n;
    runGame(T, { seed, seats: botSeats(T, n), onCommit: ev => { for (const st of ev.steps || []) { if (st.k === 'move') real[st.to]++; if (st.k === 'dice' || st.k === 'stay') turns++; } } });
  }
  // real games also move by character abilities, purposeful bus choices, jail fees… so they only roughly follow the
  // model: it must clearly beat the "every square alike" guess (mean absolute error)
  const rs = real.reduce((a, b) => a + b), share = Array.from(real, v => v / rs), c = corr(share, m.landing);
  const mae = f => share.reduce((t, v, i) => t + Math.abs(v - f(i)), 0) / N, eModel = mae(i => m.landing[i]), eFlat = mae(() => 1 / N);
  // a game is short and starts on Bắt Đầu: the finite-horizon model from square 0 must do better than the long run
  const h = m.fromPos(0, turns / players), hs = h.reduce((a, b) => a + b), eHor = mae(i => h[i] / hs), cH = corr(share, h);
  ok(eHor < eFlat * 0.75 && eHor <= eModel, `${name}: fromPos(0, ${(turns / players).toFixed(0)} turns) tracks real games (error ${(eHor * 100).toFixed(3)} pp, long run ${(eModel * 100).toFixed(3)}, flat ${(eFlat * 100).toFixed(3)})`);
  // fromPos(p, 1) of one turn ≈ landings of one turn
  const one = m.fromPos(5, 1).reduce((a, b) => a + b);
  ok(Math.abs(one - m.turnLandings) < 0.05, `${name}: one turn from a square lands ${one.toFixed(3)} times`);
  console.log(`${name}: ${m.turnLandings.toFixed(3)} landings/turn, Monte Carlo max diff ${(maxDiff * 100).toFixed(3)} pp; real games (${(turns / players).toFixed(0)} turns/player): error horizon ${(eHor * 100).toFixed(3)} / long run ${(eModel * 100).toFixed(3)} / flat ${(eFlat * 100).toFixed(3)} pp, correlation ${cH.toFixed(2)}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
