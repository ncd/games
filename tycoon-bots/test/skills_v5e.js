// Hard bot and the optional skills, slice V5e: Tàng Hình (bequan), Hoãn Nợ (hoanno) and Điều Khiển (dieukhien) by expected value, on hand-built positions;
// full games with the three skills forced (no refused action, deterministic); `v5e:false` is the V5d bot (built-in fallback rules for the three skills).
//   node tycoon-bots/test/skills_v5e.js [games per board]
const S = require('../strategic.js');
const SKM = require('../../tycoon-skills/skills.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const { makeRng } = require('../../balance/rng.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
const GAMES = +process.argv[2] || 40;
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];
const NONE = ['hoancot', 'kimdan']; // passive picks that act nowhere

// n computer seats (3 Solo, 4 Team), seat 0 to move, everybody at Start with 1500; o.hard = seats flagged as Hard computers (skillsDistinct), o.human = seats that are people
function mk(T, picks, o = {}) {
  const n = o.mode === 'team' ? 4 : 3;
  T.setRng(makeRng('v5e/' + (o.seed || 1)));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: (o.human || []).includes(k) ? 'human' : 'bot', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null, ...((o.hard || []).includes(k) ? { skillsDistinct: true } : {}) } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  G.turn = 0; G.step = 'roll'; G.round = 5;
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; }
  return G;
}
const use = (T, G, seat, id) => SKM.countUse(G.skills, T.SKILLS, seat, id);
const mark = (G, seat, m) => SKM.addMark(G.skills, seat, m);

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const bot = S.make(T), W = `[${name}]`, decide = (G, s = 0) => bot(G, s, T.legalActions(G, s)), V = bot.v5e;
  const N = T.N, wrap = k => ((k % N) + N) % N;
  const own = (G, list, o, lv) => { for (const i of list) { G.props[i].owner = o; G.props[i].lv = lv; } };
  const ahead = (pos, a, b) => T.PROPS.filter(i => { const d = wrap(i - pos); return d >= a && d <= b; });

  // ── Tàng Hình: the cloaked move turn is worth it only when the aimed landing still costs ──
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); own(G, ahead(0, 2, 12), 1, 5);
    eq(decide(G), { t: 'skill', id: 'bequan' }, `${W} Tàng Hình used when every square one throw can reach holds a heavy rent`);
    ok(V.cloakGain(G, 0, T.legalActions(G, 0)) > 450, `${W} ... its value is large (${V.cloakGain(G, 0, T.legalActions(G, 0)).toFixed(0)})`); } // 2026-12-26: 600 -> 450, POWER_SD 3.75 -> 1.75 makes the plain aimed throw better, so the cloak gain over it is smaller (507 at 1.75)
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]);
    const a = decide(G); ok(a && a.t === 'roll', `${W} Tàng Hình kept on an empty board: ${JSON.stringify(a)}`); }
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); const at = ahead(0, 7, 7); own(G, at, 1, 5); // one heavy rent, the aim steers around it
    const a = decide(G); ok(a && a.t === 'roll', `${W} Tàng Hình kept when one heavy rent can simply be aimed around: ${JSON.stringify(a)}`); }
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); const cities = ahead(0, 2, 12).filter(i => T.SQ[i].t === 'city'); own(G, cities, 1, 4);
    const legal = T.legalActions(G, 0), g0 = V.cloakGain(G, 0, legal);
    // the same rents, but the bot can take every one of those squares over (a completed group is worth more than the saved rent): the cloak is worth less
    const grp = T.GROUP_IDX[T.SQ[cities[0]].g], H2 = mk(T, [['bequan', 'hoancot'], NONE, NONE]); own(H2, cities, 1, 4);
    for (const j of grp) if (!cities.includes(j)) { H2.props[j].owner = 0; H2.props[j].lv = 1; }
    H2.pl[0].cash = 9000; const g1 = V.cloakGain(H2, 0, T.legalActions(H2, 0));
    ok(g1 < g0, `${W} the chance to take over a foe's city lowers the cloak's value (${g0.toFixed(0)} -> ${g1.toFixed(0)})`); }
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); own(G, ahead(0, 2, 12), 1, 5); use(T, G, 0, 'bequan');
    const a = decide(G); ok(!a || a.id !== 'bequan', `${W} Tàng Hình not used while its charge is recharging`); }
  { // the cloak is on: the throw aims for the best square and ignores the rent that cannot bite; without it the same position aims around the rent
    const mkG = () => { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); G.pl[0].cash = 0; own(G, ahead(0, 7, 7), 1, 5); return G; };
    const G = mkG(), c = mkG(); mark(c, 0, { id: 'zen', by: 0, turn: c.skills.pl[0].turns, last: c.skills.pl[0].turns });
    ok(T.invisNow(c, 0) && !T.invisNow(G, 0), `${W} (setup) the cloak mark is live`);
    ok(bot.aimPower(G, 0) !== null, `${W} uncloaked: the throw aims around the heavy rent (${bot.aimPower(G, 0)})`);
    ok(bot.aimPower(c, 0) === null, `${W} cloaked: no reason to aim around a rent that cannot bite (${bot.aimPower(c, 0)})`); }
  { // cloaked: every other square ahead is a foe's (nothing to gain there, no takeover possible): the throw aims at the one square it can buy
    const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]), rng = ahead(0, 2, 12), buy = rng.find(i => T.SQ[i].t === 'city' && i >= 4);
    own(G, rng.filter(i => i !== buy), 1, 5); mark(G, 0, { id: 'zen', by: 0, turn: G.skills.pl[0].turns, last: G.skills.pl[0].turns });
    const p = bot.aimPower(G, 0), chance = q => (q === null ? 0 : T.rollTotalDist(q).p[buy]);
    ok(p !== null && chance(p) > chance(null) + 0.05, `${W} cloaked: aims at the one square it can buy (${buy}): power ${p}, chance ${chance(p).toFixed(2)} vs plain ${chance(null).toFixed(2)}`); }
  { const G = mk(T, [['bequan', 'hoancot'], NONE, NONE]); own(G, ahead(0, 2, 12), 1, 5);
    const old = S.make(T, { weights: { v5e: false } }), a = old(G, 0, T.legalActions(G, 0));
    ok(!a || a.t === 'roll' || a.id === 'bequan', `${W} v5e:false leaves Tàng Hình to the built-in rule (${JSON.stringify(a)})`); }

  // ── Hoãn Nợ in a debt ──
  const debtG = (o = {}) => { const G = mk(T, [['hoanno', 'hoancot'], NONE, NONE]); G.step = 'debt'; G.pl[0].cash = o.cash === undefined ? 100 : o.cash; G.pl[0].pos = o.pos === undefined ? 0 : o.pos;
    const sq = T.CITIES.filter(i => G.props[i].owner < 0).slice(0, 12); G.debt = { to: 1, amt: o.amt || 900, why: 'rent', i: sq[0] };
    if (o.loanUsed) G.pl[0].loan = { amt: 300, from: 3, due: 11 };
    return G; };
  { // a landmark income and Start next door: the cash comes in time, selling would lose the income: defer
    const G = debtG({ pos: N - 4, loanUsed: true, amt: 900 }); const cs = T.CITIES.slice(0, 40), mine = cs.filter(i => T.SQ[i].g === T.SQ[cs[3]].g); own(G, mine, 0, 5);
    G.pl[1].pos = wrap(mine[0] - 6); G.pl[2].pos = wrap(mine[1] - 6);
    eq(decide(G), { t: 'skill', id: 'hoanno' }, `${W} Hoãn Nợ pressed when the salary and the rent income will cover the debt and selling would destroy value`); }
  { // nothing to sell, no loan: bankruptcy is certain without it: the deferral costs nothing
    const G = debtG({ loanUsed: true, amt: 900, pos: 5 });
    eq(decide(G), { t: 'skill', id: 'hoanno' }, `${W} Hoãn Nợ pressed when the debt cannot be raised at all (it only delays, and costs nothing)`); }
  { // a cheap loan covers a small shortfall and no cash will come: kept for a better moment
    const G = debtG({ amt: 300, cash: 100, pos: 5 });
    const a = decide(G); ok(a && a.t === 'borrow', `${W} Hoãn Nợ kept when a cheap loan covers the gap (${JSON.stringify(a)})`); }
  { const G = debtG({ amt: 300, cash: 100, pos: 5 }); G.step = 'debt'; use(T, G, 0, 'hoanno');
    const a = decide(G); ok(!a || a.id !== 'hoanno', `${W} Hoãn Nợ not pressed while its charge is recharging`); }
  { const G = debtG({ pos: N - 4, loanUsed: true, amt: 900 }); mark(G, 0, { id: 'deferred', to: 1, amt: 100, why: 'rent', i: -1, turn: 99 });
    const a = decide(G); ok(!a || a.id !== 'hoanno', `${W} Hoãn Nợ never pressed while a deferral is active (${JSON.stringify(a)})`); }
  { const G = debtG({ pos: N - 4, loanUsed: true, amt: 900 }); G.pl[0].cash = 1000; const a = decide(G); ok(a && a.t === 'pay', `${W} a debt the cash covers is paid, not deferred`); }
  { const G = debtG({ pos: N - 4, loanUsed: true, amt: 900 }); const old = S.make(T, { weights: { v5e: false } });
    eq(old(G, 0, T.legalActions(G, 0)), { t: 'skill', id: 'hoanno' }, `${W} v5e:false presses it whenever it is listed (V5d)`);
    const G2 = debtG({ amt: 300, cash: 100, pos: 5 }); eq(old(G2, 0, T.legalActions(G2, 0)), { t: 'skill', id: 'hoanno' }, `${W} v5e:false: even for a small gap (V5d)`); }

  // ── Hoãn Nợ after a loan / mortgage, and paying a deferred debt early ──
  const turnG = (amt, cash) => { const G = mk(T, [['hoanno', 'hoancot'], NONE, NONE]); G.pl[0].cash = cash; G.pl[0].loan = { amt, from: G.round, due: G.round + 8 }; return G; };
  { const G = turnG(1500, 900); eq(decide(G), { t: 'skill', id: 'hoanno' }, `${W} Hoãn Nợ pauses the interest of a big fresh loan (saved ${V.deferInterest(G, 0, T.legalActions(G, 0))})`); }
  { const G = turnG(200, 300); const a = decide(G); ok(a && a.t === 'roll', `${W} ... but not a small loan (${JSON.stringify(a)})`); }
  { const G = turnG(1500, 3500); const a = decide(G); ok(a && a.t === 'repay', `${W} ... and a loan the bot repays now is not paused first (${JSON.stringify(a)})`); }
  { const G = turnG(1500, 900); mark(G, 0, { id: 'deferred', to: -1, amt: 0, why: 'rent', i: -1, turn: 99 }); G.pl[0].loan.pause = { at: G.round };
    const a = decide(G); ok(!a || a.id !== 'hoanno', `${W} not pressed while a deferral is active`); }
  { const G = mk(T, [['hoanno', 'hoancot'], NONE, NONE]); G.pl[0].cash = 2000; mark(G, 0, { id: 'deferred', to: 1, amt: 300, why: 'rent', i: -1, turn: 99 });
    eq(decide(G), { t: 'payDefer' }, `${W} a deferred debt is paid early when the cash is plentiful`);
    G.pl[0].cash = 450; const a = decide(G); ok(a && a.t !== 'payDefer', `${W} ... but not when it would leave less than deferKeep (${JSON.stringify(a)})`);
    G.pl[0].cash = 200; ok(!T.legalActions(G, 0).some(x => x.t === 'payDefer') && decide(G).t !== 'payDefer', `${W} ... and never when the cash is short`);
    G.step = 'end'; G.pl[0].cash = 2000; eq(decide(G), { t: 'payDefer' }, `${W} ... also at the end of the turn`); }
  { // the reserve counts a deferred debt: the money is not for buying
    const G = mk(T, [['hoanno', 'hoancot'], NONE, NONE]); const sq = T.CITIES.find(i => G.props[i].owner < 0 && T.SQ[i].base <= 200); G.step = 'visit'; G.visit = { i: sq, mode: 'buy' }; G.pl[0].pos = sq; G.pl[0].cash = 1500;
    const a = decide(G); ok(a && a.t === 'buy', `${W} (setup) buys a cheap city with plenty of cash`);
    mark(G, 0, { id: 'deferred', to: 1, amt: 1490, why: 'rent', i: -1, turn: 99 });
    const b = decide(G); ok(b && b.t === 'skip', `${W} with 1490 still owed (deferred) the same purchase is skipped (${JSON.stringify(b)})`); }

  // ── Điều Khiển: the foe that gains most by aiming ──
  // foe v stands 6..8 squares before cities of seat 0 at level 5: its aim avoids them, a controlled (random) throw does not
  const ctrlG = (o = {}) => { const G = mk(T, [['dieukhien', 'hoancot'], NONE, NONE], o); const mine = ahead(0, 0, 40).filter(i => T.SQ[i].t === 'city').slice(8, 16); own(G, mine, 0, 5);
    G.pl[1].pos = wrap(mine[0] - 7); G.pl[2].pos = wrap(mine[0] - 7); return G; };
  { const G = ctrlG({ hard: [1, 2] }), a = decide(G);
    ok(a && a.id === 'dieukhien' && (a.target === 1 || a.target === 2), `${W} Điều Khiển used on a Hard foe that aims into a field of my rents: ${JSON.stringify(a)}`);
    ok(V.ctrlGain(G, 1) > 150, `${W} ... its aim gain is ${V.ctrlGain(G, 1).toFixed(0)}`); }
  { const G = ctrlG({}), a = decide(G); ok(!a || a.id !== 'dieukhien', `${W} Điều Khiển never used when every foe is a built-in computer (it does not aim): ${JSON.stringify(a)}`);
    eq(V.ctrlGain(G, 1), 0, `${W} ... gain 0`); }
  { const G = ctrlG({ human: [1, 2] }), a = decide(G); ok(a && a.id === 'dieukhien', `${W} Điều Khiển used on a human foe (it may aim): ${JSON.stringify(a)}`);
    const H2 = ctrlG({ hard: [1] }); ok(V.ctrlGain(G, 1) < V.ctrlGain(H2, 1), `${W} ... but a human counts less than a Hard seat (${V.ctrlGain(G, 1).toFixed(0)} < ${V.ctrlGain(H2, 1).toFixed(0)})`); }
  { const G = ctrlG({ hard: [2] }), a = decide(G); ok(a && a.id === 'dieukhien' && a.target === 2, `${W} the Hard foe is the target, not the built-in one: ${JSON.stringify(a)}`); }
  { const G = ctrlG({ hard: [1, 2] }); mark(G, 1, { id: 'ctrl', by: 0, left: 1, armed: false, thrown: false });
    const a = decide(G); ok(a && a.id === 'dieukhien' && a.target === 2, `${W} not twice on the same foe: the other one is taken (${JSON.stringify(a)})`);
    mark(G, 2, { id: 'ctrl', by: 0, left: 1, armed: false, thrown: false }); const b = decide(G); ok(!b || b.id !== 'dieukhien', `${W} ... and nothing is left to control: ${JSON.stringify(b)}`); }
  { const G = ctrlG({ hard: [1, 2] }); G.pl[1].cash = 6000; const a = decide(G); ok(a && a.target === 1, `${W} of two equal Hard foes the one that leads is taken (${JSON.stringify(a)})`); }
  { const G = mk(T, [['dieukhien', 'hoancot'], NONE, NONE], { hard: [1, 2] }); const a = decide(G); ok(!a || a.id !== 'dieukhien', `${W} Điều Khiển kept when no foe has anything to aim at (empty board): ${JSON.stringify(a)}`); }
  { const G = ctrlG({ hard: [1, 2] }); use(T, G, 0, 'dieukhien'); const a = decide(G); ok(!a || a.id !== 'dieukhien', `${W} Điều Khiển not used while recharging`); }
  // ENG-8: a jailed foe is a target only while he can pay his way out (the legal list decides); a rich one is worth as much as a free foe on the same square
  { const jailed = cash => { const G = ctrlG({ hard: [1, 2] }); for (const v of [1, 2]) { G.pl[v].jail = 1; G.pl[v].pos = T.ISLAND_POS; G.pl[v].cash = cash(G, v); }
      own(G, ahead(T.ISLAND_POS, 6, 8).filter(i => T.SQ[i].t === 'city'), 0, 5); return G; };
    const G = jailed(() => 1500), legal = T.legalActions(G, 0), a = decide(G), g = V.ctrlGain(G, 1);
    ok(legal.some(x => x.id === 'dieukhien' && x.target === 1), `${W} a rich jailed foe is in the legal list`);
    ok(a && a.id === 'dieukhien' && legal.some(x => x.id === a.id && x.target === a.target), `${W} ... and Điều Khiển is used on him: ${JSON.stringify(a)}`);
    G.pl[1].jail = 0; eq(g, V.ctrlGain(G, 1), `${W} ... his value is that of a free foe on the same square`);
    const P = jailed((G, v) => T.jailFeeOf(G, v)), b = decide(P);
    ok(!T.legalActions(P, 0).some(x => x.id === 'dieukhien'), `${W} a jailed foe with cash = the exit fee is not a target`); ok(!b || b.id !== 'dieukhien', `${W} ... the bot does not try: ${JSON.stringify(b)}`); }
  { const G = ctrlG({ hard: [1, 2] }), old = S.make(T, { weights: { v5e: false } }), a = old(G, 0, T.legalActions(G, 0));
    ok(!a || a.t !== 'skill' || a.id === 'dieukhien', `${W} v5e:false: the built-in rule (richest foe) decides (${JSON.stringify(a)})`); }
}

// full games, four Hard seats holding the skill under test + a random second: finish, no refused action, same seed same game, the skill is used
const FORCE = ['bequan', 'hoanno', 'dieukhien'], seconds = ['mailo', 'kimdan', 'thoikhong', 'diavong', 'dinhthan', 'hoathach'];
for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) for (const mode of ['solo', 'team']) for (const id of FORCE) {
  const bot = S.make(T); let refused = 0, done = 0, uses = 0;
  const play = seed => runGame(T, { seed, seats: botSeats(T, 4).map((x, k) => x && Object.assign(x, { skills: [id, seconds[(seed + k) % seconds.length]], skillsDistinct: true })), maxRound: 40,
    opts: Object.assign({ skills: true, mortOn: true, aucOn: true, loanOn: true }, mode === 'team' ? { mode: 'team' } : {}), decide: bot, onReject: () => refused++, onMetric: e => { if (e.id === id && e.kind === 'use') uses++; } });
  const games = mode === 'team' && name === 'square' ? Math.ceil(GAMES / 2) : GAMES;
  for (let seed = 1; seed <= games; seed++) { const r = play(seed); if (r.phase === 'over') done++; if (seed <= 3) eq(play(seed).hash, r.hash, `[${name}/${mode}/${id}] seed ${seed} replays identically`); }
  ok(refused === 0, `[${name}/${mode}/${id}] ${refused} refused actions`); ok(done === games, `[${name}/${mode}/${id}] ${done}/${games} finished`);
  ok(uses > 0, `[${name}/${mode}/${id}] the skill is used`);
  console.log(`[${name}/${mode}] ${id}: ${games} games, ${(uses / games).toFixed(2)} uses per game (4 holders)`);
}
console.log(bad ? `${bad} FAILED of ${checks}` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
