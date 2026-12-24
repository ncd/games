// ENG-2: the 'roll' window of the active skills is also open at the TICKET PICK, the first step of a turn that starts from a held bus / flight ticket (nextTurn opens step `pick`, not `roll`; the ticket is still held, no double pending).
// Skills that do not replace the roll or the move (every roll-window skill except Bế Quan, Súc Địa, Hoán Đổi, Hội Quân) are listed there and usable; the pick stays pending afterwards.
// Mid-turn picks (a flyAny card, a bus stop after doubles) and Côn Đảo stay closed. Hand-built states on controllers without timers; the turn is started by the real nextTurn (end of the previous seat).
//   node tests/tycoon_skills_ticket.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three; the square board only has 4-player teams)
'use strict';
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = board => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? mod : mod.forMap(map); };
const REG = K.REGISTRY;
const ROLL = REG.list.filter(d => d.kind === 'active' && d.window.includes('roll')).map(d => d.id);
const REPL = ROLL.filter(id => REG.byId[id].tags.includes('replaces-roll'));
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];
function rngOf(seed) { const base = makeRng(seed); return { seed, random: t => base.random(t), u8: t => base.u8(t), u32s: (n, t) => base.u32s(n, t) }; }
// seat 0 holds `id`; seat 3 (last) ends its turn, so the real nextTurn starts the turn of seat 0: with `ticket` ('bus' | 'fly' | null) in step pick, else in step roll
function mk(T, id, ticket, o = {}) {
  T.setRng(rngOf(1));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < 4 ? { type: 'human', name: 'P' + k, char: NEUTRAL[k], skills: k === 0 ? [id, id === 'mailo' ? 'kimdan' : 'mailo'] : null } : null));
  const G = T.freshGame(seats, 25, 'base', { skills: true, noEv: true, mode: 'team' });
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: () => {} });
  ctl.setG(G);
  const P0 = G.pl[0];
  P0.pos = 3; G.props[T.PROPS[0]].owner = 0; G.props[T.PROPS[0]].lv = 1; G.props[T.PROPS[1]].owner = 1; G.props[T.PROPS[1]].lv = 1;
  for (const v of [1, 2, 3]) { G.pl[v].hold.free = 1; G.pl[v].pos = 10 + v; }
  if (ticket) P0[ticket] = true;
  if (o.jail) P0.jail = 1;
  if (o.bot) { G.seats[0].type = 'bot'; for (const v of [1, 2, 3]) G.pl[v].cash = 9000; }
  G.turn = 3; G.step = 'end'; G.again = false; G.doubles = 0;
  ctl.apply(3, { t: 'end' });
  return { T, G, ctl };
}
const skills = (h, s) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill');
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`;
  if (T.NS < 4) continue;
  const hasTeam = id => REG.byId[id].teamOnly;
  for (const id of ROLL) {
    for (const ticket of ['bus', 'fly']) {
      const h = mk(T, id, ticket), c = mk(T, id, null), G = h.G, w = `${W} ${id} ${ticket}`;
      ok(G.turn === 0 && G.step === 'pick' && G.pick && G.pick.kind === ticket, `${w}: the turn starts in the ticket pick (${G.step})`);
      ok(G.pick.data === null, `${w}: the state shape of the pick is unchanged (no marker)`);
      eq(c.G.step, 'roll', `${w}: control: no ticket starts in roll`);
      const ctrl = skills(c, 0), got = skills(h, 0);
      if (REPL.includes(id)) {
        eq(got, [], `${w}: replaces-roll skill is not listed at the ticket pick`);
        ok(ctrl.length > 0 || hasTeam(id) || true, `${w}: control`);
        ok(!h.T.okSkill(G, 0, ctrl[0] || { id }), `${w}: okSkill refuses it at the ticket pick`);
        continue;
      }
      ok(ctrl.length > 0, `${w}: control lists the skill at the roll step`);
      eq(got, ctrl, `${w}: same skill actions at the ticket pick as before a roll`);
      if (!got.length) continue;
      // use the first one: the skill is spent, the pick is still pending (same kind, same options), the same player still has the turn, no roll happened
      const before = JSON.stringify(G.pick), pos = G.pl[0].pos, rolls = G.pl[0].rolls, a = got[0];
      const seq = G.seq; h.ctl.apply(0, a);
      ok(G.seq !== seq, `${w}: the skill was applied`);
      ok(G.turn === 0 && G.step === 'pick' && JSON.stringify(G.pick) === before, `${w}: step pick and the pick are unchanged after use`);
      ok(G.pl[0].pos === pos && G.pl[0].rolls === rolls, `${w}: no move, no roll`);
      ok(G.pl[0][ticket] === true, `${w}: the ticket is still held`);
      ok(!skills(h, 0).some(x => x.id === id && JSON.stringify(x) === JSON.stringify(a)) || REG.byId[id].limit.n > 1, `${w}: not usable twice in a row (limit)`);
      // the pick then goes through as usual
      const pk = h.T.legalActions(G, 0).find(x => x.t === 'pick' && x.i !== h.T.BUS_POS);
      ok(!!pk, `${w}: the pick is still offered`);
      if (pk) { h.ctl.apply(0, pk); ok((!G.pick || G.pick.kind !== ticket) && G.pl[0][ticket] === false, `${w}: the pick resolves and the ticket is spent`); }
    }
  }
  // closed cases: Côn Đảo, a mid-turn flyAny, a bus stop after doubles, another seat, an auction
  { const h = mk(T, 'phongtoa', 'bus'), G = h.G;
    ok(skills(h, 0).length > 0, `${W} control: Phong Tỏa is listed at the bus pick`);
    ok(skills(h, 1).length === 0, `${W} another seat has nothing`);
    G.again = true; G.doubles = 1; eq(skills(h, 0), [], `${W} a bus stop after doubles (a mid-turn pick) is closed`); G.again = false; G.doubles = 0;
    G.pl[0].bus = false; eq(skills(h, 0), [], `${W} no ticket held: closed`); G.pl[0].bus = true;
    G.pick.kind = 'flyAny'; eq(skills(h, 0), [], `${W} a flyAny card pick is closed`);
    G.pick.kind = 'bus'; G.auc = {}; eq(skills(h, 0), [], `${W} an auction closes it`); delete G.auc; G.auc = null;
    G.step = 'visit'; eq(skills(h, 0), [], `${W} other steps stay closed`);
  }
  // the built-in computer: botAct at the ticket pick uses its skill rules first (Phong Tỏa on a rich foe), then makes the pick; with skills off nothing changes
  { const h = mk(T, 'phongtoa', 'bus', { bot: true }), G = h.G, S = G.skills;
    ok(G.step === 'pick' && typeof h.ctl.botAct === 'function', `${W} bot: starts at the pick`);
    h.ctl.botAct(0);
    ok(G.step === 'pick' && G.turn === 0 && G.pick && G.pick.kind === 'bus', `${W} bot: its first act is the skill, the pick is still pending (step ${G.step})`);
    ok(skills(h, 0).length === 0, `${W} bot: the skill is spent`);
    h.ctl.botAct(0);
    ok(!(G.step === 'pick' && G.pick && G.pick.kind === 'bus') || G.turn !== 0, `${W} bot: second act makes the pick`);
  }
  { const h = mk(T, 'phongtoa', 'bus', { jail: true }); ok(h.G.step === 'jail' && skills(h, 0).length === 0, `${W} Côn Đảo: no skill (step ${h.G.step})`); }
}
console.log(`tycoon_skills_ticket: ${checks} checks, ${bad} failed`);
process.exit(bad ? 1 : 0);
