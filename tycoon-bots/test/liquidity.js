// Strategic computer, money decisions (roadmap V3): Côn Đảo, debt, loans / mortgages and the auction bid cap, on hand-made
// states of the real rules. Every returned action must be one of the legal actions of the seat.
//   node tycoon-bots/test/liquidity.js
const S = require('../strategic.js');
const { botSeats } = require('../../balance/runner.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const OPTS = { mortOn: true, aucOn: true, loanOn: true };

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const decide = S.make(T), jailer = S.make(T, { weights: { jail: true } }), land = [...T.CITIES]; // jail is off by default (measured: no gain)
  // 4 seats without character abilities; seat 0 to move
  const fresh = (step, opts = OPTS) => {
    const G = T.freshGame(botSeats(T, 4), 25, 'luck', opts);
    for (const P of G.pl) { P.char = 'none'; P.cash = 3000; }
    G.turn = 0; G.step = step; G.round = 5;
    return G;
  };
  const own = (G, i, owner, lv) => { G.props[i].owner = owner; G.props[i].lv = lv; };
  const act = G => { const legal = T.legalActions(G, 0), a = (G.step === 'jail' ? jailer : decide)(G, 0, legal); const key = x => JSON.stringify(x && x.t === 'roll' && x.power !== undefined ? { t: 'roll' } : x); /* V5c: a throw power is free, the legal list holds the plain roll */ if (a) ok(legal.some(x => key(x) === key(a)), `${name}: ${JSON.stringify(a)} is not legal at step ${G.step}`); return a; };

  // ── Côn Đảo ──
  { // quiet board: leave by paying the fee
    const G = fresh('jail'); G.pl[0].jail = 1; G.pl[0].pos = T.ISLAND_POS;
    ok(act(G).t === 'jailpay', `${name}: jail on a quiet board pays the fee`);
    G.pl[0].hold.jail = 1; ok(act(G).t === 'jailcard', `${name}: jail card is used when leaving is worth it`);
    G.pl[0].hold.jail = 0;
    // cannot afford the fee: never jailpay
    // (null = the built-in computer, which then rolls: it cannot pay either)
    for (const cash of [T.JAIL_FEE - 1, 0]) { G.pl[0].cash = cash; const a = act(G); ok(a === null || a.t === 'roll', `${name}: with ${cash} it never pays the fee (got ${JSON.stringify(a)})`); }
  }
  { // every square owned by foes at the top level: the board is deadly, stay in jail (roll for doubles)
    const G = fresh('jail'); G.pl[0].jail = 1; G.pl[0].pos = T.ISLAND_POS;
    for (const i of land) own(G, i, 1 + (i % 3), 5);
    const a = act(G);
    ok(a.t === 'roll', `${name}: deadly board waits in jail (got ${JSON.stringify(a)})`);
    G.pl[0].hold.jail = 1; ok(act(G).t === 'roll', `${name}: ... and keeps the card`);
  }
  { // free fee (amnesty / tourist): never refused
    const G = fresh('jail'); G.pl[0].jail = 2; G.pl[0].pos = T.ISLAND_POS; G.pl[0].char = 'tourist';
    const a = act(G); ok(a && (a.t === 'jailpay' || a.t === 'roll'), `${name}: free fee`);
  }

  // ── debt ──
  { // cash covers the debt: pay it
    const G = fresh('debt'); G.debt = { to: 1, amt: 500, why: 'rent', i: land[0] };
    ok(act(G).t === 'pay', `${name}: pays a debt it can afford`);
  }
  { // short of cash, a loan is open: smallest package that covers the gap, never bankruptcy
    const G = fresh('debt'); G.pl[0].cash = 200; G.debt = { to: 1, amt: 1100, why: 'rent', i: land[0] };
    for (const i of land.slice(0, 4)) own(G, i, 0, 2);
    const a = act(G); ok(a.t === 'borrow' && a.amt === 1000, `${name}: borrows the smallest covering package (got ${JSON.stringify(a)})`);
  }
  { // loan used up: a landmark is mortgaged before anything is sold
    const G = fresh('debt'); G.pl[0].cash = 200; G.pl[0].loan = { amt: 500, from: 4, due: 12 }; G.debt = { to: 1, amt: 900, why: 'rent', i: land[0] };
    own(G, land[0], 0, 5); own(G, land[5], 0, 2);
    const a = act(G); ok(a.t === 'mortgage' && a.i === land[0], `${name}: mortgages the landmark first (got ${JSON.stringify(a)})`);
  }
  { // nothing cheap left: sell the square whose income I miss least per money raised, never bankrupt while a sale helps
    const G = fresh('debt'); G.pl[0].cash = 200; G.pl[0].loan = { amt: 500, from: 4, due: 12 }; G.debt = { to: -1, amt: 400, why: 'tax' };
    own(G, land[0], 0, 4); own(G, land[10], 0, 4); own(G, land[5], 0, 1);
    const a = act(G); ok(a.t === 'sell', `${name}: sells when nothing cheaper is left (got ${JSON.stringify(a)})`);
    ok(a.t === 'sell' && T.sellValue(G, a.i) >= 200, `${name}: one sale covers the gap of 200, not the cheap lv1 square (sells ${T.sellValue(G, a.i)})`);
  }
  { // nothing to sell and no loan: the built-in computer decides (null), the bot never invents an action
    const G = fresh('debt'); G.pl[0].cash = 0; G.pl[0].loan = { amt: 500, from: 4, due: 12 }; G.debt = { to: -1, amt: 400, why: 'tax' };
    const a = act(G); ok(a === null || a.t === 'bankrupt', `${name}: broke and out of options (got ${JSON.stringify(a)})`);
  }

  // ── loans and mortgages ──
  { // repay when the cash is there, not before
    const G = fresh('roll'); G.pl[0].loan = { amt: 1000, from: 4, due: 12 };
    G.pl[0].cash = 1100; let a = act(G); ok(a.t === 'roll', `${name}: keeps the cash it needs (got ${JSON.stringify(a)})`);
    G.pl[0].cash = 3000; a = act(G); ok(a.t === 'repay', `${name}: repays with spare cash (got ${JSON.stringify(a)})`);
    G.pl[0].cash = 1500; G.round = 11; a = act(G); ok(a.t === 'repay', `${name}: repays when the loan is about to fall due (got ${JSON.stringify(a)})`);
    G.pl[0].cash = 500; a = act(G); ok(a.t === 'roll', `${name}: never repays more than it has`);
  }
  { // redeem a mortgage in its last round
    const G = fresh('end'); own(G, land[0], 0, 5); G.props[land[0]].mort = { amt: 1000, from: 4, due: 6 };
    G.pl[0].cash = 1100; ok(act(G).t === 'redeem', `${name}: redeems a mortgage in its last round`);
    G.pl[0].cash = 900; ok(act(G) === null, `${name}: cannot redeem without the cash`);
  }

  // ── auction bid cap ──
  { // never above cash - bidKeep, never below the floor, a group completion is worth more
    const G = fresh('end'); G.round = 5; const i = land[0], seller = 1;
    own(G, i, seller, 5);
    const A = { id: 1, s: seller, i, val: T.invested(G, i), floor: T.aucFloor(G, i), bid: 0, by: -1, left: 15000 };
    const keepOwner = G.props[i].owner;
    for (const cash of [0, A.floor, A.floor + 300, 2 * A.val, 100000]) {
      G.pl[0].cash = cash; const m = decide.bidMax(G, 0, A);
      ok(m === 0 || (m >= A.floor && m <= cash - 300), `${name}: bid ${m} with cash ${cash} (floor ${A.floor})`);
      ok(m % 10 === 0, `${name}: bid ${m} is a multiple of 10`);
    }
    ok(decide.bidMax(G, seller, A) === 0, `${name}: the seller does not bid on its own square`);
    ok(G.props[i].owner === keepOwner && G.props[i].lv === 5, `${name}: bidMax leaves the state as it was`);
    G.pl[0].cash = 100000;
    const alone = decide.bidMax(G, 0, A);
    for (const j of T.GROUP_IDX[T.SQ[i].g]) if (j !== i) own(G, j, 0, 4);
    ok(decide.bidMax(G, 0, A) >= alone, `${name}: completing a group is worth at least as much`);
  }
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
