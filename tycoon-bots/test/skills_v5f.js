// Hard bot and the optional skills, slice V5f: a policy table tells the bot which foes are Hard computers (Điều Khiển), and what Khóa Kỹ Năng (phongan) is worth (sealGain).
//   node tycoon-bots/test/skills_v5f.js
const S = require('../strategic.js');
const SKM = require('../../tycoon-skills/skills.js');
const Policies = require('../../balance/policies.js');
const { makeRng } = require('../../balance/rng.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const CHARS = ['boss', 'chef', 'diva'];
const NONE = ['hoancot', 'kimdan']; // two passive picks

// three computer seats without any Hard flag (as the campaign builds them), seat 0 to roll, everybody at Start with 1500
function mk(T, picks) {
  T.setRng(makeRng('v5f/1'));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < 3 ? { type: 'bot', name: 'P' + k, char: CHARS[k], skills: picks[k] } : null));
  const G = T.freshGame(seats, 25, 'base', { skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: true });
  G.turn = 0; G.step = 'roll'; G.round = 5;
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; }
  return G;
}

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const W = `[${name}]`, bot = S.make(T), V = bot.v5e, decide = G => bot(G, 0, T.legalActions(G, 0));
  const use = (G, seat, id) => SKM.countUse(G.skills, T.SKILLS, seat, id);

  // ── (a) makeDecide marks the Hard seats: the foes stand 7 squares before cities of seat 0 at level 5, aiming is worth a lot to them ──
  const ctrlG = () => { const G = mk(T, [['dieukhien', 'hoancot'], NONE, NONE]);
    const mine = Array.from({ length: Math.min(41, T.N) }, (_, d) => d).filter(i => T.SQ[i].t === 'city').slice(8, 16);
    for (const i of mine) { G.props[i].owner = 0; G.props[i].lv = 5; }
    G.pl[1].pos = G.pl[2].pos = (mine[0] - 7 + T.N) % T.N; return G; };
  const table = (G, specs) => Policies.makeDecide(T, specs)(G, 0, T.legalActions(G, 0));
  { const G = ctrlG(), a = decide(G);
    ok(T.legalActions(G, 0).some(x => x.id === 'dieukhien'), `${W} (setup) Điều Khiển is legal`);
    ok(!a || a.id !== 'dieukhien', `${W} (setup) unflagged seats look like built-in computers: not used (${JSON.stringify(a)})`); eq(V.ctrlGain(G, 1), 0, `${W} ... gain 0`); }
  { const G = ctrlG(), a = table(G, ['strategic', 'strategic', 'strategic']);
    eq(G.seats.slice(0, 3).map(x => x.hard === true), [true, true, true], `${W} a policy table marks every Hard seat`);
    ok(V.ctrlGain(G, 1) > 150, `${W} ... the foe is recognised (gain ${V.ctrlGain(G, 1).toFixed(0)})`);
    ok(a && a.id === 'dieukhien' && T.legalActions(G, 0).some(x => x.id === a.id && x.target === a.target), `${W} ... Điều Khiển is chosen from the legal list: ${JSON.stringify(a)}`); }
  { const G = ctrlG(), a = table(G, ['strategic', 'builtin', 'strategic']);
    eq(G.seats.slice(0, 3).map(x => x.hard === true), [true, false, true], `${W} a built-in seat of a mixed table is not marked`);
    ok(a && a.id === 'dieukhien' && a.target === 2, `${W} ... and only the Hard foe is a target: ${JSON.stringify(a)}`); }
  { const G = ctrlG(); Policies.makeDecide(T, ['builtin', 'strategic', 'builtin'])(G, 0, T.legalActions(G, 0));
    eq(G.seats.slice(0, 3).map(x => x.hard === true), [false, true, false], `${W} the marks are set even when a built-in seat decides first`); }

  // ── (b) Khóa Kỹ Năng: two ready active skills of a foe are worth the charge, the leader first ──
  const ACT = ['phongtoa', 'dinhthan'], sealG = (p1, p2) => mk(T, [['phongan', 'hoancot'], p1, p2]);
  { const G = sealG(ACT, NONE); eq(decide(G), { t: 'skill', id: 'phongan', target: 1 }, `${W} Khóa Kỹ Năng used on the foe with two ready active skills`); }
  { const G = sealG(ACT, ACT); const flat = V.sealGain(G, 2); G.pl[2].cash = 4000;
    ok(V.sealGain(G, 2) > flat, `${W} the lead raises the value (${flat.toFixed(0)} -> ${V.sealGain(G, 2).toFixed(0)})`);
    eq(decide(G), { t: 'skill', id: 'phongan', target: 2 }, `${W} ... of two equal foes the leader is sealed`); }
  { const G = sealG(NONE, NONE), a = decide(G); ok(T.legalActions(G, 0).some(x => x.id === 'phongan'), `${W} (setup) Khóa Kỹ Năng is legal against passive holders`);
    ok(a && a.id !== 'phongan', `${W} ... but kept when no foe holds an active skill: ${JSON.stringify(a)}`); }
  { const G = sealG(ACT, NONE); for (const id of ACT) use(G, 1, id); const a = decide(G);
    ok(a && a.id !== 'phongan', `${W} kept while both skills of the foe recharge: ${JSON.stringify(a)}`); }
  { const G = sealG(ACT, NONE); use(G, 0, 'phongan'); const a = decide(G); ok(a && a.id !== 'phongan', `${W} not used while recharging`); }

  // ── (c) sealGain grows with the ready skills ──
  { const at = (p, ...spent) => { const G = sealG(p, NONE); for (const id of spent) use(G, 1, id); return V.sealGain(G, 1); };
    const g = [at(ACT, ...ACT), at(ACT, ACT[0]), at(ACT)];
    eq(g, [0, 1, 2].map(n => n * S.WEIGHTS.skSeal), `${W} 0 / 1 / 2 ready active skills, no lead`); ok(g[0] < g[1] && g[1] < g[2], `${W} ... strictly growing ${g}`);
    eq(at(NONE), 2 * S.WEIGHTS.skSealPassive, `${W} two passive skills`); ok(at(NONE) < at([ACT[0], NONE[0]]) && at([ACT[0], NONE[0]]) < at(ACT), `${W} an active skill counts more than a passive one`); }
}
console.log(bad ? `${bad}/${checks} FAILED` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
