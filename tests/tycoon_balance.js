// Balance numbers as data (BALANCE in tycoon-hex/engine.js, withBalance / forMap(key, overrides)):
// defaults are what the game exports, overrides only change the engine they were given to, an override of an
// unused ability leaves a seeded game unchanged, a used one changes it, and bad overrides are rejected.
const { runGame, botSeats } = require('../balance/runner.js');
const H = require('../tycoon-hex/engine.js'), E = require('../tycoon2/engine.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };

// 1. exported constants = BALANCE defaults (BANKER_CAP null = Infinity)
for (const [name, T] of [['tycoon-hex', H], ['tycoon2:square', E.forMap('square')], ['tycoon2:hex', E.forMap('hex')]]) {
  for (const k of Object.keys(T.BALANCE)) ok(T[k] === (T.BALANCE[k] ?? Infinity), `${name}: ${k} = ${T[k]} but BALANCE says ${T.BALANCE[k]}`);
  ok(Object.keys(T.BALANCE).length >= 39, `${name}: BALANCE lost keys (${Object.keys(T.BALANCE).length})`);
}

// 2. overrides are local to the engine they create
const H2 = H.withBalance({ ROB_RATE: 0.3, BANKER_CAP: 500 });
ok(H2.ROB_RATE === 0.3 && H2.BANKER_CAP === 500 && H2.BAL.ROB_RATE === 0.3, 'withBalance did not apply');
ok(H.ROB_RATE === 0.15 && H.BANKER_CAP === Infinity, 'withBalance changed the default engine');
const S2 = E.forMap('square', { MC_MULT: 3 });
ok(S2.MC_MULT === 3 && E.forMap('square').MC_MULT === 2 && E.forMap('square') === E.forMap('square'), 'forMap(key, overrides) leaked into the cached engine');
ok(S2.CHARS.find(c => c.id === 'mc').skill.includes('×3'), 'ability text does not follow the override');
ok(typeof H2.withBalance === 'function', 'withBalance engine cannot be re-derived');

// 3. bad overrides are rejected
for (const o of [{ NOPE: 1 }, { ROB_RATE: '0.2' }, { ROB_RATE: NaN }, { ROB_RATE: Infinity }]) {
  let threw = false; try { H.withBalance(o); } catch (e) { threw = true; }
  ok(threw, 'accepted bad override ' + JSON.stringify(o));
}

// 4. seeded games: {} = default; an unused ability's number changes nothing; a used one changes the game
const opts = { mortOn: true, aucOn: true, loanOn: true };
for (const [name, base, mk] of [['tycoon-hex', H, o => H.withBalance(o)], ['tycoon2:hex', E.forMap('hex'), o => E.forMap('hex', o)], ['tycoon2:square', E.forMap('square'), o => E.forMap('square', o)]]) {
  let changed = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const seats = botSeats(base, 4, ['mc', 'boss', 'fairy', 'rich']); // no hacker in these games
    const ref = runGame(base, { seed, seats, opts }).hash;
    ok(runGame(mk({}), { seed, seats, opts }).hash === ref, `${name} seed ${seed}: withBalance({}) differs from the default engine`);
    ok(runGame(mk({ HACK_CHANCE: 0.9 }), { seed, seats, opts }).hash === ref, `${name} seed ${seed}: an unused ability's number changed the game`);
    if (runGame(mk({ MC_MULT: 4 }), { seed, seats, opts }).hash !== ref) changed++;
  }
  ok(changed === 6, `${name}: MC_MULT override changed only ${changed}/6 games`);
  console.log(name, 'balance overrides OK');
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
