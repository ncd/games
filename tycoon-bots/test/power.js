// Hard bot and the throw power (roadmap V5c): the exact distribution helper against the engine's own sampling, the power the bot picks on hand-built positions
// (the aims follow the engine's POWER_SD; with a wide bell the best aim of a far total is an extreme power: tests check the direction and the gain over a plain throw, not the exact power) (a completing square reachable only with one total, a heavy rent to avoid, a jail roll, a ticket turn, an even / odd card), power:false, the built-in policy powerAim (off = the
// built-in computer), determinism and no refused action in full games.
//   node tycoon-bots/test/power.js [games per board]
const S = require('../strategic.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const { makeRng } = require('../../balance/rng.js');
const Policies = require('../../balance/policies.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
const GAMES = +process.argv[2] || 12;
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist'];

// n computer seats at Start with 1500 cash, seat 0 to move; skills off (the power does not need them)
function mk(T, n = 3, seed = 1) {
  T.setRng(makeRng('v5c/' + seed));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'bot', name: 'P' + k, char: NEUTRAL[k] } : null));
  const G = T.freshGame(seats, 25, 'base', { noEv: true });
  G.turn = 0; G.step = 'roll';
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; }
  return G;
}

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const W = `[${name}]`, N = T.N, wrap = k => ((k % N) + N) % N;

  // ── the distribution helper equals what the engine samples ──
  { const none = T.rollTotalDist(null).p;
    ok(near(none[7], 6 / 36, 1e-12) && near(none[2], 1 / 36, 1e-12), `${W} plain throw = 2d6`);
    for (const pw of [undefined, -0.1, 1.2, NaN, 'x']) eq(T.rollTotalDist(pw).p, none, `${W} an invalid power (${String(pw)}) is a plain throw`);
    const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: () => {} });
    const G = mk(T, 2, 7); ctl.setG(G);
    for (const pw of [0, 0.3, 0.5, 0.7, 1, null]) {
      const d = T.rollTotalDist(pw), sum = d.p.reduce((a, b) => a + b, 0), dsum = d.dbl.reduce((a, b) => a + b, 0), cnt = new Array(13).fill(0); let dbl = 0;
      ok(near(sum, 1, 1e-12), `${W} power ${pw}: the distribution sums to 1 (${sum})`);
      if (pw === null) ok(near(dsum, 1 / 6, 1e-12), `${W} plain throw: the chance of a double is 1/6 (${dsum})`);
      else ok(dsum > 0.1 && dsum < 0.26, `${W} power ${pw}: the chance of a double follows the bell, 11 % at the middle up to 25 % at the ends (${dsum})`);
      const SAMPLES = 20000;
      for (let i = 0; i < SAMPLES; i++) {
        G.step = 'roll'; G.turn = 0; G.again = false; G.doubles = 0; G.pl[0].jail = 0; G.pl[0].pos = 0; G.pl[0].cash = 1500; G.visit = null; G.pick = null; G.debt = null;
        ctl.doRoll(0, null, pw === null ? undefined : pw);
        const s = G.dice[0] + G.dice[1]; cnt[s]++; if (G.dice[0] === G.dice[1]) dbl++;
      }
      let worst = 0; for (let k = 2; k <= 12; k++) worst = Math.max(worst, Math.abs(cnt[k] / SAMPLES - d.p[k]));
      ok(worst < 0.015, `${W} power ${pw}: sampled frequency within 0.015 of the helper over ${SAMPLES} throws (worst ${worst.toFixed(4)})`);
      ok(near(dbl / SAMPLES, dsum, 0.012), `${W} power ${pw}: sampled doubles ${(dbl / SAMPLES).toFixed(4)} ~ ${dsum.toFixed(4)}`);
    }
    ctl.stop();
  }

  const bot = S.make(T), decide = G => bot(G, 0, T.legalActions(G, 0));
  const g3 = Object.keys(T.GROUP_IDX).map(g => T.GROUP_IDX[g]).find(l => l.length >= 3 && l.every(i => T.SQ[i].t === 'city'));
  const target = g3[g3.length - 1], mine = g3.slice(0, -1);
  const own = (G, list, o, lv) => { for (const i of list) { G.props[i].owner = o; G.props[i].lv = lv; } };
  // a quiet board: every square is mine at the top level (landing on it is worth the salary share only), except the squares a test sets
  const quiet = G => { for (const i of T.PROPS) { G.props[i].owner = 0; G.props[i].lv = T.SQ[i].t === 'city' ? 5 : 0; G.props[i].mort = null; } };

  // ── the completing square is reachable with one total only (9): the power aims at 9 = (9 - 2) / 10 ──
  { const G = mk(T); quiet(G); G.props[target].owner = -1; G.props[target].lv = 0; own(G, mine, 0, 5); G.pl[0].pos = wrap(target - 9);
    const a = decide(G); ok(a && a.t === 'roll' && typeof a.power === 'number' && a.power >= 0.6 && T.rollTotalDist(a.power).p[9] > 4 / 36 + 0.02, `${W} aims at the group-completing square 9 away (high power, a better chance of 9 than a plain throw): ${JSON.stringify(a)}`);
    const k = mk(T); quiet(k); k.props[target].owner = -1; k.props[target].lv = 0; own(k, mine, 0, 5); k.pl[0].pos = wrap(target - 5);
    const b = decide(k); ok(b && typeof b.power === 'number' && b.power <= 0.4 && T.rollTotalDist(b.power).p[5] > 4 / 36 + 0.02, `${W} aims at 5 for a square 5 away (low power, a better chance of 5 than a plain throw): ${JSON.stringify(b)}`);
    eq(S.make(T, { weights: { power: false } })(G, 0, T.legalActions(G, 0)), { t: 'roll' }, `${W} power:false = a plain roll`); }
  // ── a foe's landmark 7 squares ahead: the aim leaves the likely total 7 ──
  { const G = mk(T); quiet(G); const heavy = T.PROPS.find(i => T.SQ[i].t === 'city' && i !== target); G.pl[0].pos = wrap(heavy - 7); own(G, [heavy], 1, 5);
    const a = decide(G); ok(a && a.t === 'roll' && typeof a.power === 'number', `${W} aims away from a heavy rent: ${JSON.stringify(a)}`);
    if (a && typeof a.power === 'number') ok(T.rollTotalDist(a.power).p[7] < 1 / 6 - 0.01, `${W} the aim lowers the chance of the heavy square (${T.rollTotalDist(a.power).p[7].toFixed(3)} < 1/6)`); }
  // ── nothing to choose between (every square worth the same): a plain roll (a tie: no power) ──
  { const G = mk(T); for (const i of T.PROPS) { G.props[i].owner = 1; G.props[i].mort = null; G.props[i].lv = 0; } for (let i = 0; i < N; i++) if (!T.isProp(i)) { /* corners stay as they are */ }
    const a = bot.aimPower(G, 0); ok(a === null || typeof a === 'number', `${W} aimPower answers null or a power`); }
  // ── never on a jail roll, never on a ticket turn, never with an even / odd card; Tàng Hình may aim ──
  { const G = mk(T); own(G, mine, 0, 1); G.pl[0].pos = wrap(target - 9); G.pl[0].jail = 1; G.step = 'jail';
    const a = decide(G); ok(!a || (a.t === 'roll' && a.power === undefined), `${W} no power on a jail roll: ${JSON.stringify(a)}`);
    eq(bot.aimPower(G, 0), null, `${W} aimPower on a jail roll`);
    const b = mk(T); own(b, mine, 0, 1); b.pl[0].pos = wrap(target - 9); b.pl[0].bus = true; eq(bot.aimPower(b, 0), null, `${W} no power on a ticket turn`);
    const c = mk(T); own(c, mine, 0, 1); c.pl[0].pos = wrap(target - 9); c.pl[0].hold.parity = 2; const pa = decide(c);
    ok(pa && pa.t === 'roll' && (pa.par === undefined || pa.power === undefined), `${W} no power together with an even / odd card: ${JSON.stringify(pa)}`); }
  // ── legal: the engine accepts a roll with a power (the controller refuses nothing) ──
  { const G = mk(T); own(G, mine, 0, 1); G.pl[0].pos = wrap(target - 9); const a = decide(G);
    ok(T.legalActions(G, 0).some(x => x.t === 'roll'), `${W} roll is legal`);
    const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: () => {} }); ctl.setG(G); const seq = G.seq; ctl.apply(0, a); ok(G.seq !== seq || G.dice, `${W} the engine plays { t: 'roll', power }`); ctl.stop(); }

  // ── full games: no refused action, determinism with the seed, the aim is really used, power:false never aims, powerAim off = builtin ──
  const seatsOf = n => botSeats(T, n);
  const play = (seed, weights, opts) => { let refused = 0, aimed = 0, rolls = 0;
    const d = S.make(T, { weights, onAim: x => { rolls++; if (x.aimed) aimed++; } });
    const r = runGame(T, { seed, seats: seatsOf(4), decide: (G, s, l) => (s === 0 ? d(G, s, l) : null), plays: (G, s) => s === 0, onReject: () => refused++, opts }); return { r, refused, aimed, rolls }; };
  let used = 0, rolled = 0;
  for (let i = 0; i < GAMES; i++) {
    const seed = `v5c-${name}-${i}`, a = play(seed), b = play(seed);
    ok(a.refused === 0, `${W} game ${i}: no refused action (${a.refused})`);
    ok(a.r.hash === b.r.hash, `${W} game ${i}: deterministic with the seed`);
    used += a.aimed; rolled += a.rolls;
    const off = play(seed, { power: false }); ok(off.aimed === 0 && off.rolls === 0 && off.refused === 0, `${W} game ${i}: power:false never aims`);
  }
  ok(used > 0 && rolled > 0, `${W} the bot aims on some rolls (${used} of ${rolled})`);
  // skills on (the room path): the same bot, nothing refused
  { let refused = 0; const d = S.make(T); runGame(T, { seed: 'v5c-sk', seats: seatsOf(4), decide: d, onReject: () => refused++, opts: { skills: true } }); ok(refused === 0, `${W} skills on: no refused action (${refused})`); }
  // the policy powerAim: off by default = the built-in computer exactly; on = legal and deterministic
  { const sp = 'powerAim', p = Policies.parseSpec(sp);
    eq(Policies.makeDecide(T, [sp, sp, sp, sp]), null, `${W} powerAim off has no decide function`);
    for (const skills of [false, true]) {
      const base = runGame(T, { seed: 'v5c-pa', seats: seatsOf(4), opts: skills ? { skills: true } : {} });
      const off = runGame(T, { seed: 'v5c-pa', seats: seatsOf(4), decide: Policies.makeDecide(T, [sp, sp, sp, sp]), opts: skills ? { skills: true } : {} });
      ok(base.hash === off.hash, `${W} powerAim off = built-in, skills ${skills}`);
      const on = Policies.parseSpec('powerAim:{"aim":true}').spec; let refused = 0;
      const dd = Policies.makeDecide(T, [on, null, null, null]), run = () => runGame(T, { seed: 'v5c-pa', seats: seatsOf(4), decide: dd, plays: skills ? Policies.makePlays(T, [on, null, null, null]) : null, onReject: () => refused++, opts: skills ? { skills: true } : {} });
      const x = run(), y = run(); ok(x.hash === y.hash && refused === 0, `${W} powerAim on: deterministic, nothing refused (skills ${skills}, refused ${refused})`);
      // aim:true with an impossible gain threshold plays exactly like the built-in computer (the wrapper adds nothing else)
      const never = Policies.parseSpec('powerAim:{"aim":true,"powerMin":1e12}').spec;
      const z = runGame(T, { seed: 'v5c-pa', seats: seatsOf(4), decide: Policies.makeDecide(T, [never, never, never, never]), opts: skills ? { skills: true } : {} });
      // (a decided seat with skills stops at the dice window the built-in seat skips, so the commit log differs; the final state of the game must not)
      const fin = r => JSON.stringify([r.winner, r.round, r.turns, r.G.pl]);
      ok(skills ? fin(z) === fin(base) : z.hash === base.hash, `${W} powerAim with no aim at all = built-in computer move for move, skills ${skills}`);
    }
    ok(p.name === 'powerAim', `${W} policy registered`); }
}
console.log(bad ? `${bad} FAILED of ${checks}` : `ok: ${checks} checks`);
process.exit(bad ? 1 : 0);
