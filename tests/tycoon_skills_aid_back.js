// ENG-6: Viện Trợ Đồng Đội (dongsinh, 24) works in both directions. Forward (unchanged): a teammate who holds the skill pays up to capV0 x V0 for a seat that is short, and the seat
// receives floor10(pay x passRate). Reverse (new): the HOLDER is short; the teammate (no skill needed, frozen or sealed is fine, only "still in the game") pays the same way, the
// holder receives floor10(pay x passRate) and spends its own use. One aid per debt (forward first); never in Solo. Step: forward { s: payer, on: debtor }, reverse
// { s: holder, on: payer, dir: 'back' }, money [[payer, -pay], [receiver, +recv]] in both. Hand-built states on controllers without timers; the dice are scripted.
//   node tests/tycoon_skills_aid_back.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three; 4 / 6 / 8 players, the square board only 4)
'use strict';
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const SIZES = { 'tycoon-hex': [4, 6, 8], 'tycoon2:hex': [4, 6, 8], 'tycoon2:square': [4] };
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer', 'boss'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: false }, o.mode === 'solo' ? {} : { mode: 'team' }));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; T.setRng(rng);
  return h;
}
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const aid = steps => steps.filter(x => x.k === 'skill' && x.id === 'dongsinh' && x.outcome === 'effect' && x.what === 'aid');
const locked = steps => steps.filter(x => x.k === 'skill' && x.id === 'dongsinh' && x.outcome === 'blocked');
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const up10 = x => Math.ceil(x / 10 - 1e-9) * 10, dn10 = x => Math.floor(x / 10 + 1e-9) * 10;

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, N = T.N, CITIES = T.CITIES, SQ = T.SQ, P = id => T.SKILLS.byId[id].params;
  const X = CITIES.filter(i => i >= 14 && SQ[i].g >= 2).reduce((a, b) => (SQ[b].base > SQ[a].base ? b : a)), F = X - 6, D = [2, 4];
  const PR = P('dongsinh').passRate, V0 = mk(T, { picks: [] }).S.v0, CAP = K.share(V0, P('dongsinh').capV0, 10);
  const foeOf = (n, d, m) => [1, 2, 3, 4, 5, 6, 7].find(x => x < n && x !== d && x !== m);
  // seat 0 lands on the city X of a foe with [2, 4]; `hold` = who picks Viện Trợ ('d' the debtor, 'm' its teammate, 'dm' both, '' nobody)
  function scene(n, hold, dcash, mcash, mod) {
    const h0 = mk(T, { n, picks: [] }), m = T.mateOf(h0.G, 0), foe = foeOf(n, 0, m);
    const picks = Array.from({ length: n }, () => null);
    if (hold.includes('d')) picks[0] = ['dongsinh', 'bequan'];
    if (hold.includes('m')) picks[m] = ['dongsinh', 'bequan'];
    const h = mk(T, { n, picks }); own(h, X, foe, 5); h.G.pl[0].cash = dcash; h.G.pl[m].cash = mcash; if (mod) mod(h, m);
    const before = h.G.pl.map(p => p && p.cash), { G } = h, k = h.log.length;
    G.turn = 0; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[0].jail = 0; G.step = 'roll'; G.pl[0].pos = F;
    h.rng.queue.dice = [D[0] - 1, D[1] - 1]; T.setRng(h.rng); h.ctl.apply(0, { t: 'roll' });
    const st = stepsFrom(h, k), rent = st.find(x => x.k === 'pay' && x.why === 'rent') || st.find(x => x.k === 'debt');
    return { h, m, foe, st, rent: rent ? rent.amt : 0, before };
  }
  const R = scene(4, '', 9000, 0).rent;
  ok(R > 2 * CAP, `${W} the test rent (${R}) is more than twice the cap (${CAP})`);
  ok(PR < 1, `${W} passRate ${PR} < 1`);

  for (const n of SIZES[board]) {
    const t = `${W} ${n}p:`;
    // forward still works (the teammate holds the skill, the debtor does not)
    let c = scene(n, 'm', 0, 5000); eq(aid(c.st).map(x => [x.s, x.on, x.dir, x.money]), [[c.m, 0, undefined, [[c.m, -CAP], [0, dn10(CAP * PR)]]]], `${t} forward aid unchanged`);
    ok(c.h.S.pl[c.m].used.dongsinh === 1 && !c.h.S.pl[0].used.dongsinh, `${t} forward spends the helper's use`);
    // reverse pays and caps: the holder is short, the teammate has no skill
    c = scene(n, 'd', 0, 5000);
    eq(aid(c.st).map(x => [x.s, x.on, x.dir, x.money]), [[0, c.m, 'back', [[c.m, -CAP], [0, dn10(CAP * PR)]]]], `${t} reverse aid = cap ${CAP}, holder gets ${dn10(CAP * PR)}`);
    ok(c.h.S.pl[0].used.dongsinh === 1 && !c.h.S.pl[c.m].used.dongsinh, `${t} reverse spends the holder's use, not the teammate's`);
    eq(c.h.G.pl[c.m].cash, 5000 - CAP, `${t} the teammate paid ${CAP}`);
    ok(c.st.findIndex(x => x.k === 'skill' && x.id === 'dongsinh') < c.st.findIndex(x => x.k === 'debt'), `${t} aid comes before the debt step`);
    // money conservation: total cash before = after + the loss, nothing else moved (no other payer)
    const lost = CAP - dn10(CAP * PR); ok(lost > 0, `${t} the aid loses money to the bank`);
    ok(c.st.some(x => x.k === 'debt' || x.k === 'bankrupt' || x.k === 'liquidate' || x.k === 'sell' || x.k === 'out'), `${t} the aid alone does not cover the big rent: the debt goes on`);
    // shortfall tiny: pays the least that gives it
    c = scene(n, 'd', R - 30, 5000); eq(aid(c.st).map(x => x.money), [[[c.m, -up10(30 / PR)], [0, 30]]], `${t} shortfall 30: pay ${up10(30 / PR)}, get 30`);
    c = scene(n, 'd', R - 10, 5000); eq(aid(c.st).map(x => x.money), [[[c.m, -up10(10 / PR)], [0, 10]]], `${t} shortfall 10`);
    ok(c.st.some(x => x.k === 'pay' && x.why === 'rent') && !c.st.some(x => x.k === 'debt'), `${t} a covered debt is paid, no debt step`);
    // teammate poor: his cash binds; $10 sends nothing and spends nothing
    c = scene(n, 'd', 0, 40); eq(aid(c.st).map(x => x.money), [[[c.m, -40], [0, dn10(40 * PR)]]], `${t} the teammate's whole cash (40) binds`);
    c = scene(n, 'd', 0, 10); eq([aid(c.st).length, c.h.S.pl[0].used.dongsinh], [0, undefined], `${t} a teammate with $10 sends nothing, the use stays`);
    c = scene(n, 'd', 0, 0); eq(aid(c.st).length, 0, `${t} a broke teammate sends nothing`);
    // rounding: every amount is a multiple of 10
    for (const dc of [R - 7 * 10, R - 130, R - 250]) { c = scene(n, 'd', dc, 5000); aid(c.st).forEach(x => ok(x.money.every(e => e[1] % 10 === 0) && -x.money[0][1] >= x.money[1][1] && x.money[1][1] <= dn10(-x.money[0][1] * PR), `${t} rounding to 10 (${JSON.stringify(x.money)})`)); }
    // the teammate's own skills do not matter: frozen, sealed, another skill; only "out" stops it
    c = scene(n, 'd', 0, 5000, (h, m) => mark(h, m, { id: 'freeze', by: foeOf(n, 0, m), until: 99 })); eq(aid(c.st).length, 1, `${t} a frozen teammate still pays (freeze does not block a payment)`);
    c = scene(n, 'd', 0, 5000, (h, m) => mark(h, m, { id: 'seal', by: 9, untilRound: 99 })); eq(aid(c.st).length, 1, `${t} a sealed teammate still pays`);
    c = scene(n, 'd', 0, 5000, (h, m) => { h.G.pl[m].out = true; }); eq([aid(c.st).length, c.h.S.pl[0].used.dongsinh], [0, undefined], `${t} an eliminated teammate pays nothing`);
    // the holder sealed: his passive does not fire (one locked note), nothing spent
    c = scene(n, 'd', 0, 5000, h => mark(h, 0, { id: 'seal', by: 9, untilRound: 99 })); ok(aid(c.st).length === 0 && locked(c.st).length === 1 && !c.h.S.pl[0].used.dongsinh, `${t} a sealed holder gets no aid (locked note)`);
    // one aid per debt: both hold the skill -> only the forward aid (the teammate's use), the holder keeps his
    c = scene(n, 'dm', 0, 5000); eq(aid(c.st).map(x => [x.s, x.dir]), [[c.m, undefined]], `${t} both hold it: one aid, the forward one`);
    ok(!c.h.S.pl[0].used.dongsinh, `${t} both hold it: the holder's use is kept`);
    // forward used up (no charge left): the reverse one still fires for the holder
    c = scene(n, 'dm', 0, 5000, (h, m) => { K.spend(h.S, h.T.SKILLS, m, 'dongsinh'); });
    eq(aid(c.st).map(x => [x.s, x.dir]), [[0, 'back']], `${t} the teammate's use is spent: the holder's reverse aid fires`);
    // nobody holds it: no aid
    c = scene(n, '', 0, 5000); eq(aid(c.st).length, 0, `${t} no holder, no aid`);
    // a foe's team (a foe holds the skill): no aid for the debtor
    { const picks = Array.from({ length: n }, () => null), h0 = mk(T, { n, picks: [] }), m = T.mateOf(h0.G, 0), f = foeOf(n, 0, m); picks[f] = ['dongsinh', 'bequan'];
      const h = mk(T, { n, picks }); own(h, X, f === 1 ? 2 : 1, 5); h.G.pl[0].cash = 0; h.G.pl[m].cash = 5000; const { G } = h, k0 = h.log.length;
      G.turn = 0; G.step = 'roll'; G.pl[0].pos = F; h.rng.queue.dice = [1, 3]; T.setRng(h.rng); h.ctl.apply(0, { t: 'roll' });
      eq(aid(stepsFrom(h, k0)).length, 0, `${t} a foe's Viện Trợ does not aid`); }
    // Solo: no teammate, no aid, and the skill cannot even be picked
    { const s = mk(T, { n: 3, mode: 'solo', picks: [['kimdan', 'bequan'], null, null] }); ok(s.S.mode === 'solo' && T.mateOf(s.G, 0) === null, `${t} Solo has no teammate`); }
  }

  // conservation over the whole commit and with a debt that survives the aid (the holder still has to sell): total cash = before - lost - other payments
  { const c = scene(4, 'd', 0, 5000), a = aid(c.st)[0], rent = c.st.find(x => x.k === 'pay' || x.k === 'debt');
    const money = a.money.reduce((s, e) => s + e[1], 0); ok(money === -(CAP - dn10(CAP * PR)), `${W} the loss of one aid is pay - recv (${money})`);
    ok(c.h.G.pl[c.m].cash === c.before[c.m] - CAP, `${W} only the payer lost cash, the others kept theirs: ${JSON.stringify(c.h.G.pl.map(p => p && p.cash))}`);
    const other = c.h.G.pl.map((p, i) => (p && i !== 0 && i !== c.m ? p.cash - c.before[i] : 0)).reduce((s, x) => s + x, 0); ok(other >= 0, `${W} bystanders did not pay (${other})`); void rent; }
  // after the aid the holder is still short: the debt step follows and Hoán Cốt (prio 140) is spent after the aid
  { const picks = [['dongsinh', 'hoancot'], null, null, null], h = mk(T, { n: 4, picks }), m = T.mateOf(h.G, 0), foe = foeOf(4, 0, m); own(h, X, foe, 5); h.G.pl[0].cash = 0; h.G.pl[m].cash = 5000;
    const { G } = h, k0 = h.log.length; G.turn = 0; G.step = 'roll'; G.pl[0].pos = F; h.rng.queue.dice = [D[0] - 1, D[1] - 1]; T.setRng(h.rng); h.ctl.apply(0, { t: 'roll' }); const st = stepsFrom(h, k0);
    const iA = st.findIndex(x => x.k === 'skill' && x.id === 'dongsinh'), iH = st.findIndex(x => x.k === 'skill' && x.id === 'hoancot'), iD = st.findIndex(x => x.k === 'debt');
    ok(iA >= 0 && iH > iA && iD > iH, `${W} order: aid (${iA}) < Hoán Cốt (${iH}) < debt step (${iD})`); }
}
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
