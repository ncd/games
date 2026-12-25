// Hard bot and the optional skills (roadmap V5a): expected-value rules on hand-built positions, determinism, no refused action in full games.
//   node tycoon-bots/test/skills.js [games per board]
const S = require('../strategic.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const { makeRng } = require('../../balance/rng.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
const GAMES = +process.argv[2] || 100;
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];
const NONE = ['hoancot', 'kimdan']; // passive picks that act nowhere

// 3 computer seats, seat 0 to move; picks[s] = the 2 skills of seat s; everybody at Start with 1500
function mk(T, picks, o = {}) {
  T.setRng(makeRng('v5a/' + (o.seed || 1)));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < 3 ? { type: 'bot', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  G.turn = 0; G.step = 'roll';
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; }
  return G;
}
const dice = (G, d0, d1) => { G.step = 'dice'; G.dice = [d0, d1]; G.roll = { d: [d0, d1], par: null, power: null, jail: false, stage: 1 }; };

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const bot = S.make(T), W = `[${name}]`, decide = G => bot(G, 0, T.legalActions(G, 0));
  const cities = T.CITIES, grp = g => T.GROUP_IDX[g];
  // the first group with 3+ cities, as a list of squares
  const g3 = Object.keys(T.GROUP_IDX).map(g => T.GROUP_IDX[g]).find(l => l.length >= 3 && l.every(i => T.SQ[i].t === 'city'));
  const target = g3[g3.length - 1], mine = g3.slice(0, -1);

  // Thần Xúc Xắc: the roll lands next to the square that completes my group: +1 / -1 to land on it
  for (const [dir, base] of [[1, 7], [-1, 7]]) {
    const G = mk(T, [['thienco', 'hoancot'], NONE, NONE]);
    for (const i of mine) { G.props[i].owner = 0; G.props[i].lv = 1; }
    G.pl[0].pos = ((target - base - dir) % T.N + T.N) % T.N; // landing = target - dir after a 7
    dice(G, 3, 4);
    const a = decide(G);
    ok(![...mine, target].includes(G.pl[0].pos), `${W} test setup: start square not in the group`);
    eq(a, { t: 'skill', id: 'thienco', opt: dir }, `${W} Thần Xúc Xắc shifts ${dir > 0 ? '+1' : '-1'} onto the completing square`);
  }
  // Thần Xúc Xắc: the roll already lands on the completing square -> go on
  { const G = mk(T, [['thienco', 'hoancot'], NONE, NONE]); for (const i of mine) { G.props[i].owner = 0; G.props[i].lv = 1; }
    G.pl[0].pos = ((target - 7) % T.N + T.N) % T.N; dice(G, 3, 4); eq(decide(G), { t: 'go' }, `${W} Thần Xúc Xắc keeps a roll that already completes the group`); }
  // Thần Xúc Xắc: a foe's rent one square past the roll: -1/+1 away from it
  { const G = mk(T, [['thienco', 'hoancot'], NONE, NONE]); const sq = T.PROPS.find(i => T.SQ[i].t === 'city');
    G.props[sq].owner = 1; G.props[sq].lv = 4; G.pl[0].pos = ((sq - 7) % T.N + T.N) % T.N; dice(G, 3, 4);
    const a = decide(G); ok(a && a.id === 'thienco', `${W} Thần Xúc Xắc steps away from a heavy foe rent: ${JSON.stringify(a)}`); }
  // Đổi Vận: a roll onto a heavy rent is rerolled; a roll onto my own completing square is kept
  { const G = mk(T, [['thoikhong', 'hoancot'], NONE, NONE]); const sq = T.PROPS.find(i => T.SQ[i].t === 'city');
    for (const i of T.GROUP_IDX[T.SQ[sq].g]) { G.props[i].owner = 1; G.props[i].lv = 5; }
    G.pl[0].pos = ((sq - 7) % T.N + T.N) % T.N; dice(G, 3, 4);
    eq(decide(G), { t: 'skill', id: 'thoikhong' }, `${W} Đổi Vận rerolls a roll onto a very heavy rent`); }
  { const G = mk(T, [['thoikhong', 'hoancot'], NONE, NONE]); for (const i of mine) { G.props[i].owner = 0; G.props[i].lv = 1; }
    G.pl[0].pos = ((target - 7) % T.N + T.N) % T.N; dice(G, 3, 4); eq(decide(G), { t: 'go' }, `${W} Đổi Vận keeps a roll onto the completing square`); }
  // Đổi Vận: nothing special about the landing -> keep (the charge is worth more later)
  { const G = mk(T, [['thoikhong', 'hoancot'], NONE, NONE]); G.pl[0].pos = 0; dice(G, 2, 4); const a = decide(G); ok(a && a.t === 'go', `${W} Đổi Vận kept on an unremarkable roll: ${JSON.stringify(a)}`); }
  // Hóa Vàng: kept with cash, used when cash-starved, always used first in a debt
  { const G = mk(T, [['hoathach', 'hoancot'], NONE, NONE]);
    const a = decide(G); ok(!a || a.id !== 'hoathach', `${W} Hóa Vàng is kept while the cash is fine`);
    G.pl[0].cash = 300; eq(decide(G), { t: 'skill', id: 'hoathach' }, `${W} Hóa Vàng used when cash-starved`);
    const D = mk(T, [['hoathach', 'hoancot'], NONE, NONE]); D.pl[0].cash = 100; D.step = 'debt'; D.debt = { amt: 500, to: 1 };
    eq(decide(D), { t: 'skill', id: 'hoathach' }, `${W} Hóa Vàng first in a debt`); }
  // skills weight off: never a skill action
  { const off = S.make(T, { weights: { skills: false } }), G = mk(T, [['hoathach', 'thoikhong'], NONE, NONE]); G.pl[0].cash = 300; const a = off(G, 0, T.legalActions(G, 0)); ok(!a || a.t !== 'skill', `${W} skills:false never uses a skill`); }
  // an action the bot returns is always one of the legal actions
  // picks
  eq(S.pickSkills('solo'), null, 'pickSkills default (V5d) = random draw by the engine'); eq(S.pickSkills('team'), null, 'pickSkills team default = random');
  eq(S.pickSkills('solo', { skillPicks: 'thoikhong,mailo' }), ['thoikhong', 'mailo'], 'pickSkills forced pair (Lab option skillPicks)'); eq(S.pickSkills('team', { skillPicks: 'thoikhong,mailo' }), ['thoikhong', 'mailo'], 'pickSkills forced pair in Team'); eq(S.pickSkills('solo', { skillPicks: '' }), null, 'pickSkills empty = random');
  eq(S.pickSkills('solo', { skillPicks: 'thoikhong,nosuch' }), null, 'pickSkills unknown id rejected');
}
// full games with Hard on every seat, skills on: finish, no refused action, same seed same game, skills are used
for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const bot = S.make(T); let refused = 0, done = 0, used = 0;
  const play = seed => runGame(T, { seed, seats: botSeats(T, 4), opts: { skills: true }, decide: bot, onReject: () => refused++, onMetric: e => { if (e.kind === 'use') used++; } });
  for (let seed = 1; seed <= GAMES; seed++) { const r = play(seed); if (r.phase === 'over') done++; if (seed <= 5) eq(play(seed).hash, r.hash, `[${name}] seed ${seed} replays identically`); }
  ok(refused === 0, `[${name}] ${refused} refused actions`); ok(done === GAMES, `[${name}] ${done}/${GAMES} finished`); ok(used > 0, `[${name}] Hard used skills`);
  console.log(`[${name}] ${GAMES} games, ${used} skill uses`);
}
console.log(bad ? `${bad} FAILED of ${checks}` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
