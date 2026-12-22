// Strategic computer (roadmap V3): never refused by the rules, games finish, and one strategic seat against the
// built-in computer wins more often than its fair share (paired seeds, Wilson 95% interval).
//   node tycoon-bots/test/strategic.js [games per board]
const S = require('../strategic.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
const GAMES = +process.argv[2] || 400;
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const wilson = (w, n) => { const z = 1.96, p = w / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [c - h, c + h]; };
for (const [name, T, n] of [['hex 4p', H, 4], ['hex 6p', H, 6], ['square 4p', E.forMap('square'), 4]]) {
  const strat = S.make(T);
  let wins = 0, refused = 0, done = 0, bankrupt = 0, rounds = 0;
  for (let seed = 1; seed <= GAMES; seed++) {
    const me = seed % n;
    const decide = (G, s, legal) => (s === me ? strat(G, s, legal) : null);
    const r = runGame(T, { seed, seats: botSeats(T, n), opts: { mortOn: true, aucOn: true, loanOn: true }, decide, onReject: () => refused++ });
    if (r.phase === 'over') done++;
    if (r.winner === me) wins++;
    if (r.G.pl[me].out) bankrupt++;
    rounds += r.round;
  }
  const [lo, hi] = wilson(wins, GAMES);
  ok(refused === 0, `${name}: ${refused} refused actions`);
  ok(done === GAMES, `${name}: ${done}/${GAMES} games finished`);
  console.log(`${name}: strategic seat wins ${(100 * wins / GAMES).toFixed(1)}% [${(100 * lo).toFixed(1)}–${(100 * hi).toFixed(1)}] vs fair ${(100 / n).toFixed(1)}%, bankrupt ${(100 * bankrupt / GAMES).toFixed(1)}%, avg rounds ${(rounds / GAMES).toFixed(1)}`);
  if (process.env.REQUIRE_BETTER) ok(lo > 1 / n, `${name}: not clearly better than the built-in computer`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
