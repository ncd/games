// legalActions(G, s) + createController({ decide }): a decide hook plays computer seats through apply();
// legalActions must list exactly the actions the rules accept (checked on copies of real game states), a random
// legal player must never be refused and games must still finish; without decide the built-in computer plays.
// usage: node tests/tycoon_legal.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const games = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0;
const fail = m => { bad++; if (bad < 20) console.log('FAIL', m); };
const load = game => { const [dir, map] = game.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };

// every action shape the rules know, for any seat state (superset of what can be legal)
function universe(T) {
  const a = [{ t: 'roll' }, { t: 'roll', par: 'even' }, { t: 'roll', par: 'odd' }, { t: 'jailpay' }, { t: 'jailcard' }, { t: 'buyTour' }, { t: 'takeover' }, { t: 'skip' },
    { t: 'pickSkip' }, { t: 'end' }, { t: 'pay' }, { t: 'bankrupt' }, { t: 'repay' }];
  for (let lv = 1; lv <= 5; lv++) a.push({ t: 'buy', lv });
  for (const choice of ['even', 'odd', 'double']) a.push({ t: 'casino', choice });
  a.push({ t: 'spy', k: 0 }, { t: 'spy', k: 1 });
  for (let i = 0; i < T.N; i++) a.push({ t: 'pick', i }, { t: 'sell', i }, { t: 'mortgage', i }, { t: 'redeem', i }, { t: 'auction', i });
  for (const amt of T.LOAN_PKGS) a.push({ t: 'borrow', amt });
  return a;
}
const key = a => JSON.stringify(a);
// does the rule engine accept action a for seat s in state G? (on a deep copy, timers disabled)
function accepted(T, G, s, a) {
  const g = JSON.parse(JSON.stringify(G)), ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 });
  ctl.setG(g);
  const seq = g.seq;
  try { ctl.apply(s, a); } catch (e) { fail('apply threw ' + key(a) + ': ' + e.message); }
  ctl.stop();
  return g.seq !== seq;
}

for (const game of games) {
  const T = load(game), U = universe(T), opts = { mortOn: true, aucOn: true, loanOn: true };
  let checked = 0, decisions = 0, rejected = 0, finished = 0, empty = 0;
  const kinds = new Set();
  for (let seed = 1; seed <= 10; seed++) {
    const pick = makeRng('legal/' + seed);
    let sampled = 0;
    const decide = (G, s, legal) => {
      decisions++;
      if (!legal.length) { empty++; return null; }
      // compare with the rules on a sample of states (exact set equality)
      if (sampled < 60 && pick.random('check') < 0.35) {
        sampled++; checked++;
        const want = new Set(legal.map(key)), got = new Set(U.filter(a => accepted(T, G, s, a)).map(key));
        for (const k of want) if (!got.has(k)) fail(`${game} seed ${seed} step ${G.step}: listed but refused ${k}`);
        for (const k of got) if (!want.has(k)) fail(`${game} seed ${seed} step ${G.step}: accepted but not listed ${k}`);
      }
      // random legal player, but finish turns often enough for games to end
      const pref = legal.filter(a => ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay'].includes(a.t));
      const pool = pref.length && pick.random('mix') < 0.9 ? pref : legal;
      const a = pool[Math.floor(pick.random('choice') * pool.length)];
      kinds.add(a.t);
      return a;
    };
    const seats = botSeats(T, 2 + (seed % Math.min(5, T.NS - 1)));
    const r = runGame(T, { seed, seats, opts, decide, onReject: (s, a) => { rejected++; fail(`${game} seed ${seed}: decide action refused ${key(a)}`); } });
    if (r.phase === 'over') finished++;
  }
  if (finished < 10) fail(`${game}: only ${finished}/10 random-legal games finished`);
  if (empty) fail(`${game}: ${empty} decisions with no legal action`);
  // without decide: the built-in computer, same game as before for a seed
  const seats = botSeats(T, 4);
  if (runGame(T, { seed: 7, seats, opts }).hash !== runGame(T, { seed: 7, seats, opts, decide: null }).hash) fail(`${game}: decide: null changed the built-in computer's game`);
  console.log(`${game}: ${decisions} decisions, ${checked} states checked against the rules, ${rejected} refused, ${finished}/10 finished; action kinds used: ${[...kinds].sort().join(' ')}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
