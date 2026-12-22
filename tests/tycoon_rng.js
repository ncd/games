// Seeded random source (balance/rng.js + T.setRng): the same seed must replay the same all-computer game,
// different seeds must give different games, and without setRng the rules still use the default source.
// usage: node tests/tycoon_rng.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
const { makeRng } = require('../balance/rng.js');
const crypto = require('crypto');
const games = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };

function load(game) {
  const [dir, map] = game.split(':'), mod = require('../' + dir + '/engine.js');
  return mod.forMap ? mod.forMap(map) : mod;
}
// one all-computer game on a virtual clock; returns a fingerprint of everything that happened
function play(T, seed, nSeats, opts) {
  let now = 0, q = [], id = 1;
  const sT = (fn, ms) => { const t = { id: id++, at: now + ms, fn }; q.push(t); return t.id; };
  const cT = h => { q = q.filter(t => t.id !== h); };
  T.setRng(seed === null ? null : makeRng(seed));
  const log = crypto.createHash('sha256');
  const ctl = T.createController({ onCommit: ev => log.update(JSON.stringify(ev.steps || [])), setTimeout: sT, clearTimeout: cT, now: () => now });
  const seats = Array(T.NS).fill(null);
  for (let k = 0; k < nSeats; k++) seats[k] = { type: 'bot', name: 'B' + k, char: null }; // fixed names: BOT_NAMES order is random per load
  const G = T.freshGame(seats, 25, 'luck', opts);
  ctl.setG(G);
  ctl.commit({ type: 'start', steps: T.startSteps(G) });
  let guard = 0;
  while (G.phase === 'play' && q.length && guard++ < 200000) { q.sort((a, b) => a.at - b.at || a.id - b.id); const t = q.shift(); now = Math.max(now, t.at); t.fn(); }
  ctl.stop();
  T.setRng(null);
  return { phase: G.phase, winner: G.winner, round: G.round, hash: log.update(JSON.stringify(G.pl)).digest('hex').slice(0, 16) };
}

for (const game of games) {
  const T = load(game), opts = { mortOn: true, aucOn: true, loanOn: true };
  const seen = new Set();
  for (let seed = 1; seed <= 8; seed++) {
    const n = 2 + (seed % (T.NS - 1));
    const a = play(T, seed, n, opts), b = play(T, seed, n, opts);
    if (a.phase !== 'over') fail(`${game} seed ${seed}: game did not finish (${a.phase})`);
    if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${game} seed ${seed}: replay differs ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    seen.add(a.hash);
  }
  if (seen.size < 8) fail(`${game}: different seeds gave identical games (${seen.size}/8 distinct)`);
  // default source (no setRng): games still finish and are not all the same
  const d1 = play(T, null, 4, opts), d2 = play(T, null, 4, opts);
  if (d1.phase !== 'over' || d2.phase !== 'over') fail(`${game}: default random source game did not finish`);
  if (d1.hash === d2.hash) fail(`${game}: default random source gave two identical games`);
  console.log(game, 'seeded replay OK,', seen.size, 'distinct games; default source OK');
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
