// Hard bot and the optional skills, slice V5b: Phản Đòn, Khiên Đồng Đội, Sốt Đất, Đi Đường Tắt, Hội Quân, Hoán Đổi, the trap by passing foes and the ticket pick,
// on hand-built positions; determinism and no refused action in full games (Solo and Team); `v5b:false` is the V5a bot.
//   node tycoon-bots/test/skills_v5b.js [games per board]
const S = require('../strategic.js');
const SKM = require('../../tycoon-skills/skills.js');
const { runGame, botSeats } = require('../../balance/runner.js');
const { makeRng } = require('../../balance/rng.js');
const H = require('../../tycoon-hex/engine.js'), E = require('../../tycoon2/engine.js');
const GAMES = +process.argv[2] || 60;
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];
const NONE = ['hoancot', 'kimdan']; // passive picks that act nowhere

// n computer seats (3 Solo, 4 Team: teams 0+2 and 1+3), seat 0 to move; picks[s] = the 2 skills of seat s; everybody at Start with 1500
function mk(T, picks, o = {}) {
  const n = o.mode === 'team' ? 4 : 3;
  T.setRng(makeRng('v5b/' + (o.seed || 1)));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'bot', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  G.turn = 0; G.step = 'roll';
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; }
  return G;
}
const use = (T, G, seat, id) => SKM.countUse(G.skills, T.SKILLS, seat, id); // spend the charge of a skill (the recharge clock starts)
const ticket = (G, kind, opts) => { G.step = 'pick'; G.pl[0][kind] = true; G.pick = { kind, opts, optional: true, data: null }; };
const hot = (G, seat, i) => { G.skills.wards[i] = { owner: seat }; };

for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) {
  const bot = S.make(T), W = `[${name}]`, decide = G => bot(G, 0, T.legalActions(G, 0));
  const N = T.N, wrap = k => ((k % N) + N) % N;
  const g3 = Object.keys(T.GROUP_IDX).map(g => T.GROUP_IDX[g]).find(l => l.length >= 3 && l.every(i => T.SQ[i].t === 'city'));
  const target = g3[g3.length - 1], mine = g3.slice(0, -1);
  const city = T.PROPS.find(i => T.SQ[i].t === 'city');
  const own = (G, list, o, lv) => { for (const i of list) { G.props[i].owner = o; G.props[i].lv = lv; } };

  // ── Phản Đòn: used when a foe has a ready attack skill, kept when no foe has one or all are spent ──
  { const G = mk(T, [['cankhon', 'hoancot'], ['dinhthan', 'hoancot'], NONE]);
    eq(decide(G), { t: 'skill', id: 'cankhon' }, `${W} Phản Đòn raised against a foe with a ready attack`);
    const k = mk(T, [['cankhon', 'hoancot'], NONE, NONE]); const a = decide(k); ok(!a || a.id !== 'cankhon', `${W} Phản Đòn kept when no foe holds an attack`);
    const sp = mk(T, [['cankhon', 'hoancot'], ['dinhthan', 'hoancot'], NONE]); use(T, sp, 1, 'dinhthan');
    const b = decide(sp); ok(!b || b.id !== 'cankhon', `${W} Phản Đòn kept while the foe's attack is spent for 10 rounds`);
  }
  // the recharge state is public: a foe's attack back within 2 rounds counts half
  { const G = mk(T, [['cankhon', 'hoancot'], ['phongtoa', 'hoancot'], NONE]); G.pl[0].pos = 0;
    use(T, G, 1, 'phongtoa'); const due = SKM.nextCharge(G.skills, 1, 'phongtoa'); G.round = due - 1;
    eq(decide(G), { t: 'skill', id: 'cankhon' }, `${W} Phản Đòn raised when the foe's attack returns next round`);
    G.round = due - 6; const a = decide(G); ok(!a || a.id !== 'cankhon', `${W} Phản Đòn kept when the foe's attack is 6 rounds away: ${JSON.stringify(a)}`); }
  // ── Khiên Đồng Đội: Team Mode only; not when both sides already carry a shield ──
  { const G = mk(T, [['songlong', 'hoancot'], ['dinhthan', 'hoancot'], NONE, NONE], { mode: 'team' });
    eq(decide(G), { t: 'skill', id: 'songlong' }, `${W} Khiên Đồng Đội raised against a foe with a ready attack`);
    SKM.addMark(G.skills, 0, { id: 'shield', by: 0 }); SKM.addMark(G.skills, 2, { id: 'shield', by: 0 });
    const a = decide(G); ok(!a || a.id !== 'songlong', `${W} Khiên Đồng Đội kept when both teammates carry a shield`);
    const k = mk(T, [['songlong', 'hoancot'], NONE, NONE, NONE], { mode: 'team' }); const b = decide(k); ok(!b || b.id !== 'songlong', `${W} Khiên Đồng Đội kept when no foe holds an attack`); }
  // ── Sốt Đất: the own square the foes are about to stop on; an old mark moves only to a clearly better one ──
  { const G = mk(T, [['cuucung', 'hoancot'], NONE, NONE]); const a1 = target, a2 = mine[0];
    own(G, [a1, a2], 0, 4); G.pl[1].pos = wrap(a1 - 7); G.pl[2].pos = wrap(a1 - 6);
    const a = decide(G); ok(a && a.id === 'cuucung' && a.i === a1, `${W} Sốt Đất goes on the square the foes will most probably stop on: ${JSON.stringify(a)}`);
    // same position but nobody is near anything of mine: the mark is worth little over the horizon -> kept (or placed where it counts); never on a square I do not own
    G.step = 'roll'; const legal = T.legalActions(G, 0); ok(legal.filter(x => x.id === 'cuucung').every(x => G.props[x.i].owner === 0), `${W} Sốt Đất only offers own squares`); }
  { const G = mk(T, [['cuucung', 'hoancot'], NONE, NONE]); const a1 = target, a2 = mine[0];
    own(G, [a1, a2], 0, 4); G.pl[1].pos = wrap(a1 - 7); G.pl[2].pos = wrap(a1 - 7);
    // the mark is on a1 (best square): no move
    hot(G, 0, a1); const a = decide(G); ok(!a || a.id !== 'cuucung', `${W} Sốt Đất: the old mark stays on the best square: ${JSON.stringify(a)}`);
    // the mark is on a square no foe will reach soon and another square is hot -> moves
    const k = mk(T, [['cuucung', 'hoancot'], NONE, NONE]); own(k, [a1, a2], 0, 5); k.pl[1].pos = wrap(a1 - 7); k.pl[2].pos = wrap(a1 - 7);
    hot(k, 0, a2); k.props[a2].lv = 1; const m = decide(k);
    ok(m && m.id === 'cuucung' && m.i === a1, `${W} Sốt Đất moves an old mark to a clearly better square: ${JSON.stringify(m)}`); }
  // ── Đi Đường Tắt: a hop of 1..4 squares onto the completing square; none when nothing is gained ──
  { const G = mk(T, [['sucdia', 'hoancot'], NONE, NONE]); own(G, mine, 0, 1); G.pl[0].pos = wrap(target - 3);
    eq(decide(G), { t: 'skill', id: 'sucdia', opt: 3 }, `${W} Đi Đường Tắt hops 3 onto the square that completes the group`);
    const k = mk(T, [['sucdia', 'hoancot'], NONE, NONE]); const a = decide(k); ok(!a || a.id !== 'sucdia', `${W} Đi Đường Tắt kept on a quiet board: ${JSON.stringify(a)}`); }
  // a hop out of a rent zone: the squares 5..12 ahead are heavy rents of a foe, a hop of 4 lands on a free square, a normal roll almost never does
  { const G = mk(T, [['sucdia', 'hoancot'], NONE, NONE]); const base = T.PROPS.indexOf(city);
    G.pl[0].pos = 0; own(G, T.PROPS.filter(i => i >= 2 && i <= 14), 1, 4);
    const a = decide(G); ok(a && a.id === 'sucdia', `${W} Đi Đường Tắt dodges a street of heavy rents: ${JSON.stringify(a)}`); void base; }
  // ── Hội Quân (Team): jump to the teammate's square when it completes my group ──
  { const G = mk(T, [['tamhuu', 'hoancot'], NONE, NONE, NONE], { mode: 'team' }); own(G, mine, 0, 1); G.pl[2].pos = target; G.pl[0].pos = 0;
    eq(decide(G), { t: 'skill', id: 'tamhuu', target: 2 }, `${W} Hội Quân jumps to the teammate on the completing square`);
    const k = mk(T, [['tamhuu', 'hoancot'], NONE, NONE, NONE], { mode: 'team' }); k.pl[2].pos = 5; const a = decide(k); ok(!a || a.id !== 'tamhuu', `${W} Hội Quân kept when the teammate's square is worth nothing: ${JSON.stringify(a)}`);
    const r = mk(T, [['tamhuu', 'hoancot'], NONE, NONE, NONE], { mode: 'team' }); own(r, [city], 1, 5); r.pl[2].pos = city; const b = decide(r); ok(!b || b.id !== 'tamhuu', `${W} Hội Quân never jumps onto a foe's heavy rent: ${JSON.stringify(b)}`); }
  // ── Hoán Đổi: a foe standing on a square that completes my group; the foe is moved to my square (not an own-goal) ──
  { const G = mk(T, [['dihinh', 'hoancot'], NONE, NONE]); own(G, mine, 0, 1); G.pl[1].pos = target; G.pl[0].pos = 0;
    const a = decide(G); ok(a && a.id === 'dihinh' && a.target === 1, `${W} Hoán Đổi takes the foe's square that completes my group: ${JSON.stringify(a)}`);
    const k = mk(T, [['dihinh', 'hoancot'], NONE, NONE]); const b = decide(k); ok(!b || b.id !== 'dihinh', `${W} Hoán Đổi kept on a quiet board`); }
  // ── Thiên La Địa Võng: a foe 20 squares ahead PASSES my square but never stops on it ──
  { const G = mk(T, [['diavong', 'hoancot'], NONE, NONE]); const sq = T.PROPS.find(i => i > 6 && T.SQ[i].t === 'city');
    own(G, [sq], 0, 5); G.pl[0].pos = 0; G.pl[1].pos = wrap(sq - 14); G.pl[2].pos = wrap(sq - 15);
    const a = decide(G); ok(a && a.id === 'diavong' && a.i === sq, `${W} the trap goes on the dear square the foes must pass: ${JSON.stringify(a)}`);
    const k = mk(T, [['diavong', 'hoancot'], NONE, NONE]); own(k, [sq], 0, 5); k.pl[0].pos = wrap(-3); k.pl[1].pos = wrap(sq + 3); k.pl[2].pos = wrap(sq + 5);
    const b = decide(k); ok(!b || b.id !== 'diavong', `${W} no trap when the foes are past the square and the lap ends soon: ${JSON.stringify(b)}`); }
  // ── ticket pick: the destination by value ──
  for (const kind of ['bus', 'fly']) {
    const G = mk(T, [NONE, NONE, NONE]); own(G, mine, 0, 1);
    const opts = kind === 'bus' ? T.ALL.filter(i => i !== 0) : T.TOURS;
    ticket(G, kind, opts); const L = T.legalActions(G, 0);
    const a = bot(G, 0, L); ok(L.some(x => x.t === 'pick'), `${W} ${kind}: setup has pick actions`);
    if (kind === 'bus') ok(a && a.t === 'pick' && a.i === target, `${W} bus pick: the square that completes my group: ${JSON.stringify(a)}`);
    else ok(a && a.t === 'pick' && T.TOURS.includes(a.i), `${W} fly pick: a tour square: ${JSON.stringify(a)}`);
  }
  { // bus pick: avoid the rent, take the free square next to Start (the salary: the squares behind the token pay it)
    const G = mk(T, [NONE, NONE, NONE]); G.pl[0].pos = 10; const dear = T.PROPS.filter(i => T.SQ[i].t === 'city').slice(0, 14);
    own(G, dear, 1, 5); ticket(G, 'bus', T.ALL.filter(i => i !== 10)); const L = T.legalActions(G, 0), a = bot(G, 0, L);
    ok(a && a.t === 'pick' && !dear.includes(a.i), `${W} bus pick never rides onto a heavy rent: ${JSON.stringify(a)}`); }
  { // a skill before the ticket pick: Phong Tỏa on a foe with cash (ENG-2 window), and then the pick
    const G = mk(T, [['phongtoa', 'hoancot'], NONE, NONE]); G.pl[1].cash = 3000; G.pl[0].pos = 10; ticket(G, 'bus', T.ALL.filter(i => i !== 10));
    const a = bot(G, 0, T.legalActions(G, 0)); ok(a && a.t === 'skill' && a.id === 'phongtoa', `${W} an attack skill is used in the roll window before the ticket pick: ${JSON.stringify(a)}`); }
  { // the V5a bot (v5b:false) is unchanged: no destination rule (the built-in pick), no Phản Đòn rule
    const old = S.make(T, { weights: { v5b: false } }), G = mk(T, [NONE, NONE, NONE]); own(G, mine, 0, 1); ticket(G, 'bus', T.ALL.filter(i => i !== 0));
    eq(old(G, 0, T.legalActions(G, 0)), null, `${W} v5b:false leaves the ticket pick to the built-in computer`); }
  // skills weight off: still no skill action, and the ticket pick is the built-in one
  { const off = S.make(T, { weights: { skills: false } }), G = mk(T, [['cankhon', 'hoancot'], ['dinhthan', 'hoancot'], NONE]); const a = off(G, 0, T.legalActions(G, 0)); ok(!a || a.t !== 'skill', `${W} skills:false never uses a skill`); }
}

// V5d: a Hard seat draws its picks at random like a normal computer (engine stream 'skillpick', seat flag skillsDistinct), no pair repeated on two Hard seats;
// pickSkills itself only returns a pair when the weights force one (the Lab option skillPicks)
eq(S.pickSkills('solo'), null, 'pickSkills default: the engine draws'); eq(S.pickSkills('team'), null, 'pickSkills team default: the engine draws');
eq(S.pickSkills('solo', { skillPicks: 'thoikhong,mailo' }), ['thoikhong', 'mailo'], 'skillPicks forces the V5a pair (Lab)');
{
  const draw = (T, mode, seed) => { T.setRng(makeRng('v5d/' + seed));
    const seats = Array.from({ length: T.NS }, (_, k) => (k < 4 ? { type: 'bot', name: 'P' + k, char: null, skillsDistinct: true } : null));
    const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, mode === 'team' ? { mode: 'team' } : {}));
    return G.skills.pl.slice(0, 4).map(p => p.ids.slice()); };
  for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) for (const mode of ['solo', 'team']) {
    const seen = new Set(); let dup = 0, sawTeam = false;
    for (let seed = 1; seed <= 60; seed++) {
      const a = draw(T, mode, seed), b = draw(T, mode, seed);
      eq(a, b, `[${name}/${mode}] seed ${seed}: the Hard draw is deterministic`);
      for (const p of a) {
        ok(SKM.validatePicks(SKM.REGISTRY, p, { mode }).ok && p[0] !== p[1], `[${name}/${mode}] a Hard pair is valid and distinct: ${JSON.stringify(p)}`);
        ok(!p.some(id => SKM.isHidden(id)), `[${name}/${mode}] a Hard pair has no hidden skill: ${JSON.stringify(p)}`);
        if (p.some(id => (SKM.REGISTRY.list.find(d => d.id === id) || {}).teamOnly)) sawTeam = true;
        seen.add(p.slice().sort().join('+'));
      }
      if (new Set(a.map(p => p.slice().sort().join('+'))).size !== a.length) dup++;
    }
    ok(seen.size > 20, `[${name}/${mode}] the picks vary across seeds (${seen.size} different pairs in 60 tables)`);
    ok(dup === 0, `[${name}/${mode}] no identical pair on two Hard seats of a table (${dup} of 60 tables repeat)`);
    ok(mode === 'team' ? sawTeam : !sawTeam, `[${name}/${mode}] team skills only in team mode (seen: ${sawTeam})`);
  }
}
eq(S.pickSkills('solo', { skillPicks: 'thoikhong,tamhuu' }), null, 'a team-only skill is refused in Solo (falls back to the engine draw)');
eq(S.pickSkills('team', { skillPicksTeam: 'thoikhong,tamhuu' }), ['thoikhong', 'tamhuu'], 'a team pair is accepted in Team Mode');
eq(S.pickSkills('team', { skillPicksTeam: '', skillPicks: '' }), null, 'empty = engine draw');
eq(S.pickSkills('team', { skillPicksTeam: '', skillPicks: 'thoikhong,mailo' }), ['thoikhong', 'mailo'], 'an empty team pick uses the Solo pick');
{ const hid = SKM.HIDDEN_SKILLS[0]; ok(!!hid && SKM.isHidden(hid), 'the registry has a hidden skill (HIDDEN_SKILLS)'); eq(S.pickSkills('solo', { skillPicks: hid + ',mailo' }), null, 'a hidden skill is never picked (isHidden of the registry)'); eq(S.pickSkills('team', { skillPicksTeam: 'thoikhong,tamhuu' }), ['thoikhong', 'tamhuu'], 'the rest stays valid'); }

// full games with Hard on every seat: finish, no refused action, same seed same game, the V5b skills are used
const IDS = ['cankhon', 'songlong', 'cuucung', 'sucdia', 'tamhuu', 'dihinh', 'diavong'];
for (const [name, T] of [['hex', H], ['square', E.forMap('square')]]) for (const mode of ['solo', 'team']) {
  const bot = S.make(T); let refused = 0, done = 0, tick = 0; const seen = {};
  const play = (seed, rnd) => runGame(T, { seed, seats: botSeats(T, mode === 'team' ? 4 : 4), opts: Object.assign({ skills: true }, mode === 'team' ? { mode: 'team' } : {}), decide: bot, onReject: () => refused++, onMetric: e => { if (e.kind === 'use') seen[e.id] = (seen[e.id] || 0) + 1; } });
  for (let seed = 1; seed <= GAMES; seed++) { const r = play(seed); if (r.phase === 'over') done++; if (seed <= 4) eq(play(seed).hash, r.hash, `[${name}/${mode}] seed ${seed} replays identically`); }
  ok(refused === 0, `[${name}/${mode}] ${refused} refused actions`); ok(done === GAMES, `[${name}/${mode}] ${done}/${GAMES} finished`);
  console.log(`[${name}/${mode}] ${GAMES} games; uses: ${IDS.map(i => i + ' ' + (seen[i] || 0)).join(', ')}`); void tick;
}
console.log(bad ? `${bad} FAILED of ${checks}` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
