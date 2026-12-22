// engine-only simulation: all-bot games run to completion on a virtual clock
const game = process.argv[2] || 'tycoon';
// tycoon2:<map> runs Tycoon 2 on one board (square / hex)
const [gameDir, mapKey] = game.split(':'), mod = require('../' + gameDir + '/engine.js'), T = mod.forMap ? mod.forMap(mapKey) : mod;
let now = 0, q = [], id = 1;
const realNow = Date.now; Date.now = () => now;
const sT = (fn, ms) => { const t = { id: id++, at: now + ms, fn }; q.push(t); return t.id; };
const cT = h => { q = q.filter(t => t.id !== h); };
function runGame(seed, nSeats, opts) {
  now = 0; q = []; let evs = 0, steps = {}, last = null;
  const ctl = T.createController({ onCommit: ev => { evs++; last = ev; for (const st of ev.steps || []) steps[st.k] = (steps[st.k] || 0) + 1; }, setTimeout: sT, clearTimeout: cT });
  const seats = Array(T.NS).fill(null);
  for (let k = 0; k < nSeats; k++) seats[k] = { type: 'bot', name: null, char: null };
  const G = T.freshGame(seats, 25, 'luck', opts);
  ctl.setG(G);
  ctl.commit({ type: 'start', steps: T.startSteps(G) });
  let guard = 0;
  while (G.phase === 'play' && q.length && guard++ < 200000) { q.sort((a, b) => a.at - b.at); const t = q.shift(); now = Math.max(now, t.at); t.fn(); }
  return { phase: G.phase, winner: G.winner, how: G.winHow, round: G.round, evs, steps };
}
const all = {};
let over = 0, n = 12;
for (let i = 0; i < n; i++) {
  const r = runGame(i, 2 + (i % (T.NS - 1)), { noEv: i % 3 === 0, mortOn: true, aucOn: true, loanOn: true });
  if (r.phase === 'over') over++;
  for (const k in r.steps) all[k] = (all[k] || 0) + r.steps[k];
  if (i < 3) console.log(game, 'game', i, r.phase, 'winner', r.winner, r.how, 'round', r.round, 'events', r.evs);
}
console.log(game, over + '/' + n, 'games finished; step kinds seen:', Object.keys(all).length);
console.log(Object.keys(all).sort().join(' '));
