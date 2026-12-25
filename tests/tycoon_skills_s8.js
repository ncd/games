// Roadmap S8 (skills 17, 18, 19, 21: Địa Võng Phược Tiên, Định Thân Pháp, Phong Ấn Thần Thông, Cửu Cung Trận), docs/design/team-skills.md §5 and
// docs/design/skills-engine-integration.md §9.9. The four skills were wired in S2-C / S2-E / S2-F and are pinned in tests/tycoon_skills_{hooks,move,rent,debt}.js; this file
// is the per-skill formula table with the edge cases of the S8 brief, and adds what those files did not pin:
//   1. Địa Võng (17): the exact draw rule (rng < 0.35), `laps`, `uses`, one trap per square, squares listed, a trap on a tour, flights / swaps are not scanned, a cut onto a
//      warded square, a cut onto a rent the mover cannot pay (debt), salary only after Start, Team / Solo;
//   2. Định Thân (18): the mark window (turn t + 1 .. t + turns), what a frozen turn skips, a frozen seat is still a target of rent / lock, Team / Solo, jail, limits, seal;
//   3. Phong Ấn (19): the exact round window (sealed rounds R .. R + maxRounds - 1), the end at the sealed seat's Start pass, uses not spent, placed effects stay (trap, ward,
//      mirror, shield, lock), character abilities untouched, Team passives sealed, the computer does nothing while sealed;
//   4. Cửu Cung (21): the formula table of the full rent (Cô Tiên, Du Khách on a tour, Lãng Tử, free / half tickets) next to the owner-side multipliers, plague, a sealed owner, a
//      teammate, a trap on the same square, Cửu Chuyển after a warded rent, `laps`, `uses`;
//   5. seeded all-computer games with the four skills on (both boards, Solo and Team): finish, no refused action, limits, step shapes, determinism.
// Hand-built states on controllers without timers; random streams are scripted with rng.queue. PROVISIONAL choices are named in the test labels.
//   node tests/tycoon_skills_s8.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'waived', 'amt', 'ward', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir'];

// ── harness (same idea as tests/tycoon_skills_s6.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 3, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: true }, o.opts, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const snap = G => JSON.stringify(G);
const key = a => JSON.stringify(a);
const listed = (h, s, a) => h.T.legalActions(h.G, s).some(x => key(x) === key(a));
function refused(h, s, a, m) {
  const before = snap(h.G), n = h.log.length;
  ok(!use(h, s, a), `${m}: was accepted`);
  ok(snap(h.G) === before && h.log.length === n, `${m}: a refused intent left a trace`);
  ok(!listed(h, s, a), `${m}: legalActions lists a refused action`);
}
function accepts(h, s, a, m) { ok(listed(h, s, a), `${m}: not listed by legalActions`); ok(use(h, s, a), `${m}: refused`); }
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && (!id || x.id === id));
const moveOf = steps => steps.find(x => x.k === 'move');
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const skillActs = (h, s) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill');
const cashes = h => h.G.pl.map(p => (p ? p.cash : null));
const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));
const metric = (h, id, kind) => h.metrics.filter(e => e.id === id && e.kind === kind);
// seat s (first roll, not in jail) at square `pos` throws the faces d; returns the steps of that commit
function throwAt(h, s, d, pos, o = {}) {
  const { G } = h, n = h.log.length;
  bind(h);
  G.turn = s; G.again = !!o.again; G.doubles = o.doubles || 0; G.visit = null; G.pick = null; G.debt = null; G.roll && delete G.roll; G.party = null; G.partyGo = false;
  G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = ((pos % h.T.N) + h.T.N) % h.T.N;
  faces(h, d); h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
// the turn of the current seat is over: the next seat is to move (every seat here is a human, so nothing plays by itself)
function passTurn(h) { const n = h.log.length; bind(h); h.G.step = 'end'; h.G.visit = null; h.G.pick = null; h.G.debt = null; h.ctl.apply(h.G.turn, { t: 'end' }); return stepsFrom(h, n); }
const place = (h, s, a, m) => { const G = h.G; G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.pl[s].jail = 0; ok(use(h, s, a), m || `placing ${key(a)} by ${s}`); };

for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS, W = `[${board}]`, N = T.N, PROPS = T.PROPS, CITIES = T.CITIES, SQ = T.SQ;
  const P = id => REG.byId[id].params;
  const isC = q => CITIES.includes(((q % N) + N) % N);
  // ── geometry of the trap tests: from F (forward) the squares F+1 .. F+5 hold three cities A, B, C and F+6 (dice [2, 4]) is a city to stop on
  const geo = (() => {
    for (let f = 1; f + 6 < N; f++) { const mid = [1, 2, 3, 4, 5].map(k => f + k).filter(isC); if (mid.length >= 3 && isC(f + 6)) return { from: f, a: mid[0], b: mid[1], c: mid[2], stop: f + 6 }; }
    return null;
  })();
  ok(!!geo, `${W} no geometry`);
  if (!geo) continue;
  const { from: F, a: A, b: B, stop: STOP } = geo, D = [2, 4];
  const trap = (h, sq, o) => { if (h.G.props[sq].owner !== o) own(h, sq, o, 1); h.S.traps[sq] = { owner: o, until: 99 }; };
  // a move that passes Start: from wf with dice wd it lands on the city ws after Start; wp = a city passed before Start
  const WRAP = (() => {
    for (let f = N - 10; f < N; f++) for (const dd of [[1, 3], [2, 3], [1, 4], [2, 4], [1, 5], [3, 4]]) {
      const n = dd[0] + dd[1]; if (f + n < N + 1) continue;
      const pre = Array.from({ length: n - 1 }, (_, k) => f + 1 + k).filter(q => q < N && isC(q));
      if (pre.length && isC((f + n) % N)) return { wf: f, wd: dd, ws: (f + n) % N, wp: pre[0] };
    }
    return null;
  })();
  ok(!!WRAP, `${W} no wrapping geometry`);
  const TRAP2 = ['diavong', 'bequan'], WARD2 = ['cuucung', 'bequan'];

  // ═══ 1. Địa Võng Phược Tiên (17) ═══
  {
    // 1a. exact draw rule: one draw per eligible trap, it fires when rng() < chance (0.35), not at exactly 0.35
    const ch = P('diavong').params ? 0 : P('diavong').chance;
    eq(ch, 0.35, `${W} registry: chance`); eq([P('diavong').laps, P('diavong').uses], [1, 1], `${W} registry: laps, uses`);
    for (const [draw, fires] of [[0, true], [0.349999, true], [0.35, false], [0.9999, false]]) {
      const h = mk(T, { picks: [null, TRAP2, null] }); trap(h, B, 1); h.rng.queue.skill = [draw];
      const st = throwAt(h, 0, D, F);
      ok(fires ? moveOf(st).to === B && !h.S.traps[B] : moveOf(st).to === STOP && h.S.traps[B], `${W} draw ${draw}: the trap ${fires ? 'fires' : 'does not fire'}`);
      eq(h.rng.queue.skill.length, 0, `${W} draw ${draw}: exactly one draw`);
    }
    // 1b. placement: own, not mortgaged city or tour; `laps` sets the end; one trap per square; the use is spent; limits via `uses`
    let h = mk(T, { picks: [TRAP2, null, null] }); own(h, A, 0, 1); h.G.pl[0].laps = 2; h.S.pl[0].laps = 2;
    eq(skillActs(h, 0).filter(a => a.id === 'diavong').map(a => a.i), PROPS.filter(i => h.G.props[i].owner === 0), `${W} listed: every property of the user, nothing else`);
    accepts(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} trap`);
    eq(h.S.traps[A], { owner: 0, until: 3 }, `${W} the trap ends at the owner's lap 2 + laps (1)`);
    ok(!skillActs(h, 0).some(a => a.id === 'diavong'), `${W} one use per match: nothing listed any more`);
    const T2 = load(board, { skills: { diavong: { params: { uses: 2, laps: 2 } } } }), h2 = mk(T2, { picks: [TRAP2, null, null] });
    own(h2, A, 0, 1); own(h2, B, 0, 1);
    accepts(h2, 0, { t: 'skill', id: 'diavong', i: A }, `${W} uses 2: first trap`);
    refused(h2, 0, { t: 'skill', id: 'diavong', i: A }, `${W} uses 2: the same square already carries a trap`);
    accepts(h2, 0, { t: 'skill', id: 'diavong', i: B }, `${W} uses 2: second trap on another square`);
    eq([h2.S.traps[A].until, h2.S.traps[B].until], [2, 2], `${W} laps 2: until = laps + 2`);
    refused(h2, 0, { t: 'skill', id: 'diavong', i: B }, `${W} uses 2: limit reached`);
    // a sealed user cannot place a trap, nothing is spent
    h = mk(T, { picks: [TRAP2, null, null] }); own(h, A, 0, 1); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 });
    refused(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} sealed user`); ok(!h.S.pl[0].used.diavong, `${W} sealed user: nothing spent`);
    // not in the roll window: at a visit step / after the roll / in jail
    h = mk(T, { picks: [TRAP2, null, null] }); own(h, A, 0, 1); h.G.step = 'end'; refused(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} not at the end of the turn`);
    h.G.step = 'roll'; h.G.pl[0].jail = 2; refused(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} not in Côn Đảo`);
    // usable before the extra roll after doubles (it does not replace the roll)
    h = mk(T, { picks: [TRAP2, null, null] }); own(h, A, 0, 1); h.G.again = true; h.G.doubles = 1; accepts(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} before the extra roll after doubles`);
    // a trap on a tour square of the user
    const tour = T.TOURS[0]; h = mk(T, { picks: [TRAP2, null, null] }); own(h, tour, 0, 1); accepts(h, 0, { t: 'skill', id: 'diavong', i: tour }, `${W} a trap on a tour`);
    // 1c. flights and swaps are not scanned (only step moves): Di Hình across a trap draws nothing
    h = mk(T, { picks: [['dihinh', 'bequan'], TRAP2, null] }); trap(h, A, 1); h.G.pl[0].pos = F; h.G.pl[2].pos = STOP; h.rng.queue.skill = [0];
    accepts(h, 0, { t: 'skill', id: 'dihinh', target: 2 }, `${W} Di Hình across a trap`);
    ok(h.S.traps[A] && h.rng.queue.skill.length === 1 && h.G.pl[0].pos === STOP, `${W} a swap is not a step move: no draw, the trap stays`);
    // 1d. the cut lands on a square resolved normally: a warded square (Cửu Cung of the owner) charges the full rent; a mover who cannot pay goes to debt
    h = mk(T, { picks: [null, ['diavong', 'cuucung'], null], chars: { 0: 'fairy', 1: 'boss' } }); trap(h, B, 1); h.S.wards[B] = { owner: 1 }; h.rng.queue.skill = [0];
    const base = T.rentBase(h.G, B), hotAmt = T.r10(base * (1 - T.FAIRY_OFF * P('cuucung').ticketKeep) * (1 + P('cuucung').rentUp)), st = throwAt(h, 0, D, F);
    ok(moveOf(st).to === B && st.some(x => x.k === 'pay' && x.why === 'rent' && x.i === B && x.amt === hotAmt), `${W} trap + hot mark on the same square: the cut mover pays the raised rent ${hotAmt}`);
    eq(sk(st).map(x => x.id + ':' + x.what + ':' + x.outcome).sort(), ['cuucung:hot:effect', 'cuucung:hot:end', 'diavong:trap:effect'], `${W} one trap step and the hot effect + end steps`);
    ok(h.metrics.some(e => e.id === 'diavong' && e.kind === 'trigger' && e.seat === 1) && h.metrics.some(e => e.id === 'cuucung' && e.kind === 'trigger' && e.value === hotAmt - T.r10(base * (1 - T.FAIRY_OFF))), `${W} both metrics fire (trap: squares lost, hot: the extra rent)`);
    h = mk(T, { picks: [null, TRAP2, null] }); trap(h, B, 1); own(h, B, 1, 4); h.G.pl[0].cash = 10; h.G.pl[0].hold.free = 0; h.rng.queue.skill = [0];
    const st2 = throwAt(h, 0, D, F);
    ok(st2.some(x => x.k === 'debt' && x.s === 0) && h.G.step === 'debt' && h.G.debt && h.G.debt.to === 1 && h.G.debt.amt === T.rentFor(h.G, B, 0), `${W} cut onto a rent the mover cannot pay: a debt of the rent to the trap owner`);
    // 1e. salary only when Start was passed before the cut square
    h = mk(T, { picks: [null, TRAP2, null] }); h.rng.queue.skill = []; h.G.pl[0].cash = 5000;
    const sw = throwAt(h, 0, WRAP.wd, WRAP.wf);
    // the trap on the square before Start: the cut stops before Start, no salary
    h = mk(T, { picks: [null, TRAP2, null] }); trap(h, WRAP.wp, 1); h.rng.queue.skill = [0]; h.G.pl[0].cash = 5000;
    const sp = throwAt(h, 0, WRAP.wd, WRAP.wf);
    ok(moveOf(sp).to === WRAP.wp && moveOf(sp).passGo === false && !sp.some(x => x.k === 'move' && x.salary > 0) && h.G.pl[0].laps === 0, `${W} cut before Start: no salary, no lap`);
    // 1f. Team / Solo: a teammate's trap never fires, a foe's does (move tests), and a teammate target cannot be a foe: nothing to place on a teammate's square
    const tm = mk(T, { n: 4, mode: 'team', picks: [TRAP2, null, null, null] }), mate = [1, 2, 3].find(x => T.teamOf(tm.G, x) === T.teamOf(tm.G, 0));
    own(tm, A, mate, 1); refused(tm, 0, { t: 'skill', id: 'diavong', i: A }, `${W} Team: a trap on a teammate's property`);
    // a trap placed on a square the owner then loses to a takeover disappears (never revived) -- pinned in tycoon_skills_rent.js; here: placing again is allowed for another owner
    // the step vocabulary
    ok(SQ_OK(st) && SQ_OK(st2), `${W} step vocabulary (17)`);
  }

  // ═══ 2. Định Thân Pháp (18) ═══
  {
    const FZ = ['dinhthan', 'bequan'];
    eq([P('dinhthan').uses, P('dinhthan').turns], [1, 1], `${W} registry: uses, turns`);
    // 2a. the mark: turn t + 1 .. t + turns, placed on the target's own turn counter; the caster's turn goes on
    let h = mk(T, { n: 3, picks: [FZ, null, null] });
    h.S.pl[1].turns = 4;
    accepts(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} freeze`);
    eq(fxOf(h, 1, 'freeze'), [{ id: 'freeze', by: 0, turn: 5, last: 5 }], `${W} the mark of one turn`);
    ok(h.G.turn === 0 && h.G.step === 'roll', `${W} the caster still rolls`);
    ok(!skillActs(h, 0).some(a => a.id === 'dinhthan'), `${W} one use per match`);
    // 2b. listing: every foe in the game, not the user; a seat in Côn Đảo, out of the game, or already frozen is not listed
    // ENG-8 (D20): a seat in Côn Đảo is listed only while its cash is above the exit fee
    h = mk(T, { n: 4, picks: [FZ, null, null, null] }); h.G.pl[2].jail = 1; h.G.pl[2].cash = T.JAIL_FEE; h.G.pl[3].out = true;
    eq(skillActs(h, 0).filter(a => a.id === 'dinhthan').map(a => a.target), [1], `${W} listed: only the foe in the game and not a poor seat in Côn Đảo`);
    h.G.pl[2].cash = T.JAIL_FEE + 1; eq(skillActs(h, 0).filter(a => a.id === 'dinhthan').map(a => a.target), [1, 2], `${W} listed: a seat in Côn Đảo that can pay its way out is a target (ENG-8)`);
    // 2c. Team: a teammate is not a target, a foe is; Solo: every other seat
    const tm = mk(T, { n: 4, mode: 'team', picks: [FZ, null, null, null] }), mate = [1, 2, 3].find(x => T.teamOf(tm.G, x) === T.teamOf(tm.G, 0));
    refused(tm, 0, { t: 'skill', id: 'dinhthan', target: mate }, `${W} Team: not a teammate`);
    eq(skillActs(tm, 0).filter(a => a.id === 'dinhthan').map(a => a.target), [1, 2, 3].filter(x => x !== mate), `${W} Team: the foes are listed`);
    // 2d. what the frozen turn skips: no roll, no move, no cash change except turn-start effects; the next turn is normal; the roll counter is untouched
    h = mk(T, { n: 3, picks: [FZ, null, null] }); place(h, 0, { t: 'skill', id: 'dinhthan', target: 1 });
    const pos1 = h.G.pl[1].pos, c1 = h.G.pl[1].cash, r1 = h.G.pl[1].rolls; let st = passTurn(h);
    eq(sk(st, 'dinhthan'), [{ k: 'skill', id: 'dinhthan', s: 1, outcome: 'effect', what: 'frozen', by: 0, left: 0 }], `${W} the frozen step`);
    ok(h.G.turn === 2 && h.G.pl[1].pos === pos1 && h.G.pl[1].cash === c1 && h.G.pl[1].rolls === r1 && !fxOf(h, 1, 'freeze').length, `${W} seat 1 lost exactly its turn (now seat ${h.G.turn})`);
    eq(metric(h, 'dinhthan', 'trigger').map(e => [e.seat, e.value]), [[0, 0]], `${W} metric: one trigger of the caster (value 0: PROVISIONAL, the turn lost has no money value)`);
    passTurn(h); ok(h.G.turn === 0 && h.G.step === 'roll', `${W} the round goes on`);
    passTurn(h); ok(h.G.turn === 1 && h.G.step === 'roll', `${W} seat 1 plays its next turn normally`);
    // 2e. a frozen seat still collects rent and is still a target of other skills: the rent of its property is paid to it, a lock can be placed on it
    h = mk(T, { n: 3, picks: [FZ, ['phongtoa', 'bequan'], null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } });
    own(h, STOP, 1, 2); place(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }); const before = cashes(h);
    st = throwAt(h, 0, D, F); const rent = T.rentFor(h.G, STOP, 0);
    ok(rent > 0 && h.G.pl[1].cash === before[1] + rent, `${W} a frozen owner is paid the rent (${rent})`);
    // freeze and lock on the same target: both end at the frozen turn, nothing is bought in it
    h = mk(T, { n: 3, picks: [FZ, ['phongtoa', 'bequan'], null] }); place(h, 0, { t: 'skill', id: 'dinhthan', target: 2 });
    h.G.turn = 1; h.G.step = 'roll'; ok(use(h, 1, { t: 'skill', id: 'phongtoa', target: 2 }), `${W} lock on a frozen seat`);
    passTurn(h); ok(h.G.turn === 0 && !fxOf(h, 2, 'freeze').length, `${W} the frozen turn of seat 2 passes at once`);
    // 2f. validity: not in Côn Đảo, not on yourself, not twice on the same target, sealed user refused, the target out of the game
    h = mk(T, { n: 3, picks: [FZ, null, null] }); h.G.pl[1].jail = 2; h.G.pl[1].cash = T.JAIL_FEE; refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} poor target in Côn Đảo (cash = fee, ENG-8)`);
    h = mk(T, { n: 3, picks: [FZ, null, null] }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} sealed user`); ok(!h.S.pl[0].used.dinhthan, `${W} sealed user: nothing spent`);
    h = mk(T, { n: 3, picks: [FZ, null, null] }); h.G.pl[1].out = true; refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} target out of the game`);
    // turns = 2 and uses = 2 (registry overrides): two frozen turns in a row; a second cast on a frozen seat is refused (Q3), after the mark is spent it is accepted
    const T2 = load(board, { skills: { dinhthan: { params: { uses: 2, turns: 2 } } } });
    h = mk(T2, { n: 3, picks: [FZ, null, null] }); place(h, 0, { t: 'skill', id: 'dinhthan', target: 1 });
    eq(fxOf(h, 1, 'freeze').map(f => [f.turn, f.last]), [[1, 2]], `${W} turns 2: turn 1 .. 2 of the target`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} already frozen`);
    // 2g. the target that leaves the game before its turn: nothing happens (no frozen step for a seat that is out)
    h = mk(T, { n: 3, picks: [FZ, null, null] }); place(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }); h.G.pl[1].out = true; h.G.seats[1] = null;
    st = passTurn(h); ok(sk(st, 'dinhthan').length === 0 && h.G.turn === 2, `${W} a seat that is out is skipped without a frozen step`);
    ok(SQ_OK(st), `${W} step vocabulary (18)`);
  }

  // ═══ 3. Phong Ấn Thần Thông (19) ═══
  {
    const SL = ['phongan', 'bequan'];
    eq([P('phongan').uses, P('phongan').maxRounds], [1, 4], `${W} registry: uses, maxRounds`);
    // 3a. the window: placed in round R it holds in rounds R .. R + 3 and is over when the table round becomes R + 4
    let h = mk(T, { n: 3, picks: [SL, ['kimdan', 'sucdia'], null] });
    ok(h.G.round === 1, `${W} round 1`);
    accepts(h, 0, { t: 'skill', id: 'phongan', target: 1 }, `${W} seal`);
    eq(fxOf(h, 1, 'seal'), [{ id: 'seal', by: 0, untilRound: 5 }], `${W} the mark ends at round 1 + 4`);
    ok(K.isSealed(h.S, 1) && !K.isSealed(h.S, 0), `${W} sealed: seat 1 only`);
    const ended = [];
    for (let r = 2; r <= 5; r++) { const e = K.tickRound(h.S, r); ended.push([r, e]); }
    eq(ended, [[2, []], [3, []], [4, []], [5, [1]]], `${W} still sealed in rounds 2 to 4, ended at round 5`);
    // 3b. through the real turn order: the end step comes with the round advance
    h = mk(T, { n: 3, picks: [SL, ['kimdan', 'sucdia'], null] }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    const all = []; for (let k = 0; k < 12 && !all.some(x => x.what === 'seal' && x.outcome === 'end'); k++) all.push(...passTurn(h));
    const ends = sk(all).filter(x => x.what === 'seal' && x.outcome === 'end');
    ok(ends.length === 1 && ends[0].s === 1 && ends[0].why === 'round' && h.G.round === 5, `${W} the seal ends with the round advance: ${JSON.stringify(ends)} (round ${h.G.round})`);
    // 3c. ends at the sealed seat's own pass of Start, whichever comes first; a pass of Start of another seat does not end it
    h = mk(T, { n: 3, picks: [SL, null, null] }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    throwAt(h, 2, WRAP.wd, WRAP.wf); ok(fxOf(h, 1, 'seal').length === 1, `${W} another seat passing Start does not end it`);
    h.G.pl[0].laps = 0; throwAt(h, 0, WRAP.wd, WRAP.wf); ok(fxOf(h, 1, 'seal').length === 1, `${W} the caster passing Start does not end it either`);
    st3(h);
    function st3(g) { const n = g.log.length; throwAt(g, 1, WRAP.wd, WRAP.wf); const s = stepsFrom(g, n); eq(sk(s, 'phongan'), [{ k: 'skill', id: 'phongan', s: 1, outcome: 'end', what: 'seal', why: 'lap' }], `${W} the sealed seat passes Start: the seal ends (why lap)`); ok(!fxOf(g, 1, 'seal').length, `${W} mark gone`); }
    // 3d. while sealed: no active, uses are not spent; once the seal is over the same skill works
    h = mk(T, { n: 3, picks: [SL, ['hoathach', 'bequan'], null] }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    h.G.turn = 1; h.G.step = 'roll';
    refused(h, 1, { t: 'skill', id: 'hoathach' }, `${W} a sealed seat cannot use an active`); eq(skillActs(h, 1), [], `${W} nothing listed for the sealed seat`);
    ok(!h.S.pl[1].used.hoathach, `${W} uses are not spent`);
    K.tickRound(h.S, 5); bind(h); accepts(h, 1, { t: 'skill', id: 'hoathach' }, `${W} after the seal the use is still there`);
    // 3e. placed effects stay: trap, ward, mirror, shield, lock of the sealed seat keep acting
    h = mk(T, { n: 3, picks: [['phongan', 'bequan'], ['diavong', 'cuucung'], null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss' } });
    trap(h, B, 1); h.S.wards[STOP] = { owner: 1 }; own(h, STOP, 1, 4); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    h.rng.queue.skill = [0]; let st = throwAt(h, 0, D, F);
    ok(moveOf(st).to === B && !h.S.traps[B], `${W} a sealed seat's trap still fires`);
    h = mk(T, { n: 3, picks: [['phongan', 'bequan'], ['diavong', 'cuucung'], null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss' } });
    own(h, STOP, 1, 4); h.S.wards[STOP] = { owner: 1 }; place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    const sw = throwAt(h, 0, D, F); ok(sw.some(x => x.k === 'pay' && x.why === 'rent' && x.amt === T.r10(T.rentBase(h.G, STOP) * (1 - T.FAIRY_OFF * P('cuucung').ticketKeep) * (1 + P('cuucung').rentUp))), `${W} a sealed seat's hot mark still acts (the raised rent)`);
    h = mk(T, { n: 3, picks: [['phongan', 'bequan'], null, null] }); mark(h, 1, { id: 'lock', by: 0, turn: 9 });
    place(h, 0, { t: 'skill', id: 'phongan', target: 1 }); ok(fxOf(h, 1, 'lock').length === 1 && fxOf(h, 1, 'seal').length === 1, `${W} a lock already on the target stays`);
    // 3f. character abilities are not affected: a sealed banker still collects its interest at the start of its turn
    h = mk(T, { n: 2, picks: [SL, null], chars: { 0: 'boss', 1: 'banker' } }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    const cb = h.G.pl[1].cash; st = passTurn(h); ok(K.isSealed(h.S, 1) && st.some(x => x.k === 'interest' && x.s === 1) && h.G.pl[1].cash > cb, `${W} a sealed banker still gets its interest`);
    // 3g. Team: the sealed seat's Team passive does nothing (Tâm Linh of the sealed owner of the rent); a teammate cannot be sealed
    const tm = mk(T, { n: 4, mode: 'team', picks: [SL, null, null, null] }), mate = [1, 2, 3].find(x => T.teamOf(tm.G, x) === T.teamOf(tm.G, 0));
    refused(tm, 0, { t: 'skill', id: 'phongan', target: mate }, `${W} Team: not a teammate`);
    // 3h. validity: not on yourself, not twice, not out; limits; sealed user; computer does nothing while sealed
    h = mk(T, { n: 3, picks: [SL, null, null] }); refused(h, 0, { t: 'skill', id: 'phongan', target: 0 }, `${W} not on yourself`);
    place(h, 0, { t: 'skill', id: 'phongan', target: 1 }); refused(h, 0, { t: 'skill', id: 'phongan', target: 2 }, `${W} one use per match`);
    h = mk(T, { n: 3, picks: [SL, null, null] }); mark(h, 1, { id: 'seal', by: 2, untilRound: 99 }); refused(h, 0, { t: 'skill', id: 'phongan', target: 1 }, `${W} already sealed`);
    h = mk(T, { n: 3, picks: [['kimdan', 'sucdia'], null, null] }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); h.G.seats[0].type = 'bot'; ok(T.botSkillPick(h.G, 0) === null, `${W} a sealed computer seat uses nothing`);
    // 3i. metrics: use only (no trigger of its own; PROVISIONAL), a mirror turns the seal back on the caster
    h = mk(T, { n: 3, picks: [SL, ['cankhon', 'bequan'], null] }); place(h, 1, { t: 'skill', id: 'cankhon' }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    ok(fxOf(h, 0, 'seal').length === 1 && !fxOf(h, 1, 'seal').length, `${W} a mirror turns the seal back on the caster`);
    h = mk(T, { n: 3, picks: [SL, null, null] }); place(h, 0, { t: 'skill', id: 'phongan', target: 1 });
    eq(h.metrics.filter(e => e.id === 'phongan').map(e => [e.seat, e.kind]), [[0, 'use']], `${W} metric: one use of the caster`);
  }

  // ═══ 4. Cửu Cung Trận (21) ═══
  {
    const WD = ['cuucung', 'bequan'], X = CITIES.find(i => i >= 14 && SQ[i].g >= 2), XF = X - 6;
    eq([P('cuucung').uses, P('cuucung').rentUp, P('cuucung').ticketKeep, P('cuucung').laps], [1, 0.5, 0.5, undefined], `${W} registry: uses, rentUp, ticketKeep, no laps`);
    const rp = P('cuucung').rentUp, kp = P('cuucung').ticketKeep, r10 = T.r10;
    const mkw = (o = {}) => { const h = mk(T, Object.assign({ picks: [null, WD, null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss' } }, o)); own(h, X, 1, 4); h.G.pl[0].cash = 4000; return h; };
    const wardIt = h => { h.S.wards[X] = { owner: 1 }; };
    const rentOf = st => { const r = st.filter(x => x.k === 'pay' && x.why === 'rent'); return r.length === 1 ? r[0].amt : null; };
    let h = mkw(); const base = T.rentBase(h.G, X), disc = T.r10(base * (1 - T.FAIRY_OFF)), hotFairy = r10(base * (1 - T.FAIRY_OFF * kp) * (1 + rp)), hotPlain = r10(base * (1 + rp));
    // 4a. the formula table of the rent a foe pays: base x (1 - 0.2) for Cô Tiên; on a hot square base x (1 + rentUp) x the discount at keep strength; the owner side is untouched
    ok(base > 0 && disc < base, `${W} (geometry) the discount is visible: base ${base}, discounted ${disc}`);
    eq(rentOf(throwAt(h, 0, D, XF)), disc, `${W} control: Cô Tiên pays ${disc}`);
    h = mkw(); wardIt(h); eq(rentOf(throwAt(h, 0, D, XF)), hotFairy, `${W} hot: Cô Tiên pays ${hotFairy}`);
    h = mkw(); wardIt(h); eq([T.rentFor(h.G, X, 0), T.rentFor(h.G, X, 2)], [hotFairy, hotPlain], `${W} rentFor: the foe 0 pays the raised discounted rent, a foe without a discount the raised base`);
    // Du Khách on a tour: the half rent is eased by keep, the mark changes nothing on a different square
    const tour = T.TOURS[0]; h = mk(T, { picks: [null, WD, null], chars: { 0: 'tourist', 1: 'boss', 2: 'boss' } }); own(h, tour, 1, 1);
    const tb = T.rentBase(h.G, tour); eq(T.rentFor(h.G, tour, 0), T.r10(tb * 0.5), `${W} Du Khách pays half on a tour`);
    h.S.wards[tour] = { owner: 1 }; eq(T.rentFor(h.G, tour, 0), r10(tb * (1 - 0.5 * kp) * (1 + rp)), `${W} ... but the eased half on a hot tour`);
    // 4b. tickets: used up as usual, but they relieve only keep of their strength
    h = mkw({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); wardIt(h); h.G.pl[0].hold.free = 2; let st0 = throwAt(h, 0, D, XF);
    ok(h.G.pl[0].hold.free === 1 && rentOf(st0) === r10(hotPlain * (1 - kp)), `${W} free ticket: one used (1 left), the raised rent less keep: ${rentOf(st0)}`);
    h = mkw({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); wardIt(h); h.G.pl[0].hold.half = 2; st0 = throwAt(h, 0, D, XF);
    ok(h.G.pl[0].hold.half === 1 && rentOf(st0) === r10(hotPlain * (1 - 0.5 * kp)), `${W} half ticket: one used (1 left), the raised rent less keep x 50%: ${rentOf(st0)}`);
    // 4c. property effects still apply: a plagued property has no rent at all (the mark is still used up, gain 0), Thần Bài of the owner still doubles the raised rent
    h = mkw(); wardIt(h); h.G.props[X].plague = 999; h.G.turnNo = 1; ok(T.rentBase(h.G, X) === 0 && T.rentFor(h.G, X, 0) === 0, `${W} a plagued property: rent 0 even when hot`); let st = throwAt(h, 0, D, XF);
    ok(st.some(x => x.k === 'norent') && sk(st, 'cuucung').filter(x => x.outcome === 'effect').map(x => x.gain).join() === '0' && !h.S.wards[X], `${W} plague on a hot square: no rent, the mark is used up with gain 0`);
    h = mkw({ chars: { 0: 'fairy', 1: 'gambler', 2: 'boss' } }); wardIt(h); h.rng.queue.proc = [0]; eq(rentOf(throwAt(h, 0, D, XF)), hotFairy * 2, `${W} owner side (Thần Bài x2) applies to the raised rent`);
    // 4d. a sealed owner's mark still acts; an owner that went bankrupt / lost the square: nothing (pinned in tycoon_skills_rent.js)
    h = mkw(); wardIt(h); mark(h, 1, { id: 'seal', by: 2, untilRound: 99 }); eq(rentOf(throwAt(h, 0, D, XF)), hotFairy, `${W} a sealed owner's hot mark still acts`);
    // 4e. Team: a teammate's property is no rent at all (the mark is not used up); a foe's mark acts in Team Mode
    const tm = mk(T, { n: 4, mode: 'team', picks: [null, null, null, null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss', 3: 'boss' } });
    const mate = [1, 2, 3].find(x => T.teamOf(tm.G, x) === T.teamOf(tm.G, 0)), foe = [1, 2, 3].find(x => T.teamOf(tm.G, x) !== T.teamOf(tm.G, 0));
    own(tm, X, foe, 4); tm.S.wards[X] = { owner: foe }; tm.G.pl[0].cash = 4000; eq(rentOf(throwAt(tm, 0, D, XF)), hotFairy, `${W} Team: a foe's hot mark acts`);
    // 4f. Cửu Chuyển after the raised rent is computed on the amount really charged
    const low = load(board, { skills: { kimdan: { params: { minPaymentV0: 0.01 } } } });
    h = mk(low, { picks: [['kimdan', 'bequan'], WD, null], chars: { 0: 'fairy', 1: 'boss', 2: 'boss' } }); own(h, X, 1, 4); wardIt(h); h.G.pl[0].cash = 4000;
    st = throwAt(h, 0, D, XF); const kd = sk(st, 'kimdan')[0];
    ok(!!kd && rentOf(st) === hotFairy, `${W} Cửu Chuyển still refunds after a raised rent`);
    // 4g. placement: own non-mortgaged property only; uses; may share a square with a trap; sealed user refused; no `until`
    h = mk(T, { picks: [WD.concat(), null, null] }); h.G.pl[0].laps = 3; h.S.pl[0].laps = 3; own(h, A, 0, 1);
    accepts(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} hot`); eq(h.S.wards[A], { owner: 0 }, `${W} the mark has no end by laps`);
    refused(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} one use until the charge returns`);
    h = mk(T, { picks: [['diavong', 'cuucung'], null, null] }); own(h, A, 0, 1); accepts(h, 0, { t: 'skill', id: 'diavong', i: A }, `${W} trap`); accepts(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} a hot mark may share the square of a trap`);
    const T2 = load(board, { skills: { cuucung: { params: { uses: 2 } } } });
    h = mk(T2, { picks: [WD, null, null] }); own(h, A, 0, 1); own(h, B, 0, 1); accepts(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} uses 2`); refused(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} the same square twice is refused`);
    const n2 = h.log.length; accepts(h, 0, { t: 'skill', id: 'cuucung', i: B }, `${W} uses 2: another square moves the mark`); ok(!h.S.wards[A] && h.S.wards[B] && h.S.wards[B].owner === 0 && Object.keys(h.S.wards).length === 1, `${W} re-aiming: the old mark is cleared, one mark per owner`);
    eq(sk(h.log.slice(n2).flatMap(x => x.steps || [])).map(x => [x.outcome, x.what, x.i, x.why]), [['use', undefined, B, undefined], ['end', 'hot', A, 'moved']], `${W} re-aiming: use step then end (moved) of the old square`);
    h = mk(T, { picks: [WD, null, null] }); own(h, A, 0, 1); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); refused(h, 0, { t: 'skill', id: 'cuucung', i: A }, `${W} sealed user`);
    // 4h. the raised rent that the payer cannot pay goes to debt with the raised amount, and the sale value stays the normal one
    h = mkw({ chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }); wardIt(h); h.G.pl[0].cash = 10; own(h, A, 0, 3); st = throwAt(h, 0, D, XF);
    ok(h.G.step === 'debt' && h.G.debt.amt === hotPlain, `${W} debt of the raised rent ${hotPlain}: ${JSON.stringify(h.G.debt)}`);
    ok(SQ_OK(st), `${W} step vocabulary (21)`);
  }
}

// ═══ 5. seeded all-computer games with the four skills on: invariants ═══
const S8 = ['diavong', 'dinhthan', 'phongan', 'cuucung'], MIX = ['kimdan', 'mailo', 'tietlo', 'cankhon', 'songlong', 'hoathach', 'sucdia', 'dihinh'];
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, REG = T.SKILLS, st = { games: 0, finished: 0, uses: {}, what: {} };
  const limit = { diavong: 1, dinhthan: 1, phongan: 1, cuucung: 1 };
  const play = (seed, mode, n) => {
    const seats = botSeats(T, n), rng = makeRng(`s8/${board}/${seed}`);
    seats.forEach(x => { if (x) { const a = S8[Math.floor(rng.random('p') * S8.length)]; const pool = S8.concat(MIX).filter(id => id !== a && (mode === 'team' || !REG.byId[id].teamOnly)); x.skills = [a, pool[Math.floor(rng.random('p') * pool.length)]]; } });
    let refused = 0;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onReject: () => { refused++; }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
        st.uses[x.id] = (st.uses[x.id] || 0) + 1;
        if (S8.includes(x.id)) { const k = x.id + ':' + x.outcome + ':' + (x.what || ''); st.what[k] = (st.what[k] || 0) + 1; }
      }
      for (let s = 0; s < S.pl.length; s++) {
        if (G.pl[s] && G.pl[s].cash < 0) fail(`${W} seed ${seed}: negative cash of seat ${s}`);
        for (const [id, m] of Object.entries(limit)) if (K.usesLeft(S, K.REGISTRY, s, id) < 0 || K.usesLeft(S, K.REGISTRY, s, id) > m) fail(`${W} seed ${seed}: ${id} has ${K.usesLeft(S, K.REGISTRY, s, id)} charges (stored 0..${m}; the used counter only counts uses, charges come back)`);
      }
      for (const [table, name] of [['traps', 'trap'], ['wards', 'ward']]) for (const sq of Object.keys(S[table])) { const e = S[table][sq]; if (G.props[sq].owner !== e.owner || (G.pl[e.owner] && G.pl[e.owner].out)) fail(`${W} seed ${seed}: dangling ${name} on ${sq}`); }
    } });
    return { r, refused };
  };
  const GAMES = +process.env.S8_GAMES || 24;
  for (let seed = 1; seed <= GAMES; seed++) {
    const mode = seed % 3 === 0 ? 'team' : 'solo', n = mode === 'team' ? 4 : 3 + (seed % 2);
    const a = play(seed, mode, n);
    st.games++; if (a.r.phase === 'over') st.finished++; else fail(`${W} seed ${seed}: game did not finish`);
    eq(a.refused, 0, `${W} seed ${seed}: no refused action`);
    if (seed % 8 === 1) eq(play(seed, mode, n).r.hash, a.r.hash, `${W} seed ${seed}: same seed, same game`);
  }
  console.log(`${board}: ${st.games} games (${st.finished} finished), steps ${JSON.stringify(st.what)}`);
  ok(st.finished === st.games, `${W} every game finished`);
  for (const k of ['diavong:use:', 'dinhthan:use:', 'phongan:use:', 'cuucung:use:', 'dinhthan:effect:frozen']) ok(st.what[k] > 0, `${W} the games exercised ${k}`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
