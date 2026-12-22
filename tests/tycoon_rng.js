// Seeded random source (balance/rng.js + T.setRng): the same seed must replay the same all-computer game,
// different seeds must give different games, and without setRng the rules still use the default source.
// usage: node tests/tycoon_rng.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
const { runGame, botSeats } = require('../balance/runner.js');
const games = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const load = game => { const [dir, map] = game.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };
const brief = r => ({ phase: r.phase, winner: r.winner, round: r.round, hash: r.hash });

for (const game of games) {
  const T = load(game), opts = { mortOn: true, aucOn: true, loanOn: true };
  const seen = new Set();
  for (let seed = 1; seed <= 8; seed++) {
    const seats = botSeats(T, 2 + (seed % (T.NS - 1)));
    const a = brief(runGame(T, { seed, seats, opts })), b = brief(runGame(T, { seed, seats, opts }));
    if (a.phase !== 'over') fail(`${game} seed ${seed}: game did not finish (${a.phase})`);
    if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${game} seed ${seed}: replay differs ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
    seen.add(a.hash);
  }
  if (seen.size < 8) fail(`${game}: different seeds gave identical games (${seen.size}/8 distinct)`);
  // default source (no setRng): games still finish and are not all the same
  const d1 = runGame(T, { seats: botSeats(T, 4), opts }), d2 = runGame(T, { seats: botSeats(T, 4), opts });
  if (d1.phase !== 'over' || d2.phase !== 'over') fail(`${game}: default random source game did not finish`);
  if (d1.hash === d2.hash) fail(`${game}: default random source gave two identical games`);
  console.log(game, 'seeded replay OK,', seen.size, 'distinct games; default source OK');
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
