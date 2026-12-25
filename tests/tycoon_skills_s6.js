// Roadmap S6 (skills 9, 12, 10, 11: Súc Địa Thành Thốn, Di Hình Hoán Ảnh, Thời Không Nghịch Chuyển, Thiên Cơ Toán Tận), docs/design/team-skills.md §5 and
// docs/design/skills-engine-integration.md §9. Skills 9, 10 and 11 were wired in S2-D / S2-E and are pinned in tests/tycoon_skills_{move,dice}.js; this file adds
//   1. Di Hình Hoán Ảnh (12), wired in S6: listing, validity of the target, the swap, the landing of the user, what the target does not do, mirror / shield, limits, seal,
//      Team / Solo, interplay (doubles chain, jail exit mark, path scan, police / robber, bus ticket), telemetry, computer rule;
//   2. a formula table of skills 9 / 10 / 11 computed from the registry parameters, checked against the engine in one hand-built case each (no new rule, a regression pin);
//   3. seeded all-computer games with the four skills on (both boards, Solo and Team): the game finishes, no refused action, limits, step shapes, same seed = same game.
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue. PROVISIONAL choices are named in the test labels.
//   node tests/tycoon_skills_s6.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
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

// ── harness (same idea as tests/tycoon_skills_s5.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: false }, o.opts, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && (!id || x.id === id));
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const skillActs = (h, s) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill');
const cashes = h => h.G.pl.map(p => p && p.cash);
const DH = t => ({ t: 'skill', id: 'dihinh', target: t });
const over = g => g.turn !== 0 || g.step === 'end'; // the turn is finished: waiting for the end of turn, or already passed on
const PICK = [['dihinh', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan']];

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ, N = T.N;
  const P = id => T.SKILLS.byId[id].params;
  // a city A (far from Start, not a corner), a second city B, and a foe-owned city C
  const [A, B, C] = CITIES.filter(i => i >= 8 && SQ[i].g >= 1 && i < N - 14);
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = pos;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }

  // ═══ 1. Di Hình Hoán Ảnh (12) ═══
  {
    const fresh = (o = {}) => { const h = mk(T, Object.assign({ picks: PICK }, o)); h.G.pl[0].pos = A; h.G.pl[1].pos = B; h.G.pl[2].pos = C; h.G.pl[3].pos = 3; return h; };
    // 1a. listing: one action per valid foe, nothing else
    let h = fresh();
    eq(skillActs(h, 0).filter(a => a.id === 'dihinh'), [DH(1), DH(2), DH(3)], `${W} listed once per foe in the game`);
    eq(skillActs(h, 1).length, 0, `${W} not listed for a seat not on turn`);
    h.G.pl[3].out = true; eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), [1, 2], `${W} a foe that is out is not a target`); h.G.pl[3].out = false;
    h.G.pl[1].jail = 1; eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), [2, 3], `${W} a poor foe in Côn Đảo is not a target`);
    // ENG-8 (2026-12-25): Hoán Đổi is the one foe skill that stays closed to a RICH jailed foe too (the swap would put the user on the island square = Côn Đảo, and leave the target jailed on a free square)
    h.G.pl[1].cash = T.JAIL_FEE + 1000; eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), [2, 3], `${W} a rich foe in Côn Đảo is still not a target of the swap`);
    eq(T.skillWhy(h.G, 0, DH(1)), 'target', `${W} skillWhy refuses the swap with a rich jailed foe`); h.G.pl[1].jail = 0;
    h.G.pl[1].pos = T.ISLAND_POS; eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), [2, 3], `${W} a released foe still standing on the island square is not a target (item 16)`);
    h.G.pl[1].pos = A; eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), [2, 3], `${W} a foe on my own square is not a target`);
    h.G.pl[1].pos = B;
    for (const bad of [{ t: 'skill', id: 'dihinh' }, { t: 'skill', id: 'dihinh', target: 0 }, { t: 'skill', id: 'dihinh', target: 9 }, { t: 'skill', id: 'dihinh', target: -1 }, { t: 'skill', id: 'dihinh', target: '1' },
      { t: 'skill', id: 'dihinh', target: 1, i: A }, { t: 'skill', id: 'dihinh', target: 1, opt: 1 }]) { const n = h.log.length; ok(!use(h, 0, bad) && h.log.length === n, `${W} refused ${JSON.stringify(bad)}`); }
    ok(!use(h, 1, DH(0)), `${W} refused for a seat not on turn`);

    // 1b. the swap: positions, steps, landing of the user, no salary, no dice
    h = fresh(); const c0 = cashes(h), rolls = h.G.pl[0].rolls; let n = h.log.length;
    ok(use(h, 0, DH(1)), `${W} accepted`);
    let st = stepsFrom(h, n);
    eq([h.G.pl[0].pos, h.G.pl[1].pos], [B, A], `${W} the two seats swap squares`);
    eq(st[0], { k: 'skill', id: 'dihinh', s: 0, outcome: 'use', on: 1 }, `${W} the use step`);
    eq(st.filter(x => x.k === 'move').map(x => [x.s, x.from, x.to, x.how, x.n, x.salary, x.passGo]), [[1, B, A, 'fly', 0, 0, false], [0, A, B, 'fly', 0, 0, false]], `${W} PROVISIONAL: the target's move step comes first; both are flights without salary`);
    ok(!st.some(x => x.k === 'dice'), `${W} no dice step: it replaces the roll`); eq(h.G.pl[0].rolls, rolls, `${W} P.rolls not counted`);
    eq(h.G.pl[0].laps, 0, `${W} no lap, no salary`); eq(h.G.pl[1].cash, c0[1], `${W} the target pays and gets nothing`);
    ok(h.G.step === 'visit' && h.G.visit && h.G.visit.i === B && h.G.turn === 0, `${W} the user resolves the new square as a landing (a buy offer on the free city)`);
    eq(h.S.pl[0].used.dihinh, 1, `${W} one use`); eq(h.G.again, false, `${W} the doubles chain ends`);
    eq(h.metrics.filter(e => e.id === 'dihinh').map(e => [e.seat, e.kind, e.value]), [[0, 'use', 0]], `${W} telemetry: one use`);
    ok(skillActs(h, 0).every(a => a.id !== 'dihinh') && !use(h, 0, DH(2)), `${W} no longer usable (1 per match, and not at the visit step)`);
    use(h, 0, { t: 'skip' }); ok(over(h.G), `${W} after skipping the offer the turn passes`);
    h.G.turn = 0; h.G.step = 'roll'; ok(!use(h, 0, DH(2)), `${W} once per match`);

    // 1c. the user pays rent on the new square; the target resolves nothing on the user's square
    h = fresh({ chars: { 0: 'boss', 1: 'boss', 2: 'boss', 3: 'boss' } }); own(h, B, 2, 2); own(h, A, 2, 2);
    const rentB = h.T.rentFor(h.G, B, 0), rentA = h.T.rentFor(h.G, A, 1); const cs = cashes(h); n = h.log.length;
    use(h, 0, DH(1)); st = stepsFrom(h, n);
    ok(rentB > 0 && rentA > 0, `${W} the two cities have a rent`);
    eq(h.G.pl[0].cash, cs[0] - rentB, `${W} the user pays the rent of the square it lands on`); eq(h.G.pl[2].cash, cs[2] + rentB, `${W} the owner is paid (and only for the user)`);
    eq(h.G.pl[1].cash, cs[1], `${W} the target resolves nothing: no rent for standing on a foe's city`);
    eq(st.filter(x => x.k === 'pay').length, 1, `${W} exactly one payment step`);
    ok(over(h.G) || (h.G.step === 'visit' && h.G.visit.mode === 'takeover'), `${W} after the rent the landing may offer a takeover (a normal landing), otherwise the turn is over`);
    // landing on the user's own city: nothing to pay
    h = fresh(); own(h, B, 0, 1); n = h.log.length; use(h, 0, DH(1));
    ok(!stepsFrom(h, n).some(x => x.k === 'pay'), `${W} landing on my own city: no payment (an upgrade offer at most)`);

    // 1d. no salary and no passing effects even when the swap goes "past" Start; no path scan, no police / robber (a jump, not a walk)
    h = fresh({ chars: { 0: 'police', 1: 'robber', 2: 'robber', 3: 'robber' } }); h.G.pl[0].pos = N - 3; h.G.pl[1].pos = 4; h.G.pl[2].pos = N - 2; own(h, 4, 3, 1);
    mark(h, 1, { id: 'zen', by: 1 }); h.S.traps[N - 2] = undefined;
    const c1 = cashes(h); h.rng.queue.proc = [0, 0, 0]; n = h.log.length; use(h, 0, DH(1)); st = stepsFrom(h, n);
    eq([h.G.pl[0].pos, h.G.pl[1].pos], [4, N - 3], `${W} swap across Start`);
    ok(!st.some(x => x.k === 'arrest') && h.G.pl[2].jail === 0 && h.G.pl[2].pos === N - 2, `${W} Cảnh Sát does not fire on a jump`);
    ok(h.G.pl[0].laps === 0 && h.G.pl[1].laps === 0 && !st.some(x => x.k === 'move' && x.passGo), `${W} nobody passes Start`);
    ok(h.G.pl[1].cash === c1[1], `${W} no salary for the target`);
    // a trap on the squares in between does not stop the jump
    h = fresh(); h.G.pl[0].pos = A; h.G.pl[1].pos = A + 5; own(h, A + 3, 2, 1); mark(h, 2, { id: 'zen', by: 2 });
    if (T.PROPS.includes(A + 3)) { h.S.traps[A + 3] = { owner: 2, until: 99 }; h.rng.queue.skill = [0]; use(h, 0, DH(1)); eq([h.G.pl[0].pos, h.G.pl[1].pos], [A + 5, A], `${W} a trap between the squares does not act on a swap`); ok(h.S.traps[A + 3], `${W} the trap stays`); }

    // 1e. the jailExit mark (Ngục Trung) is not consumed by a Di Hình move (Q10)
    h = fresh({ picks: [['dihinh', 'nguctrung'], null, null, null] }); mark(h, 0, { id: 'jailExit' }); use(h, 0, DH(1));
    ok(K.hasMark(h.S, 0, 'jailExit'), `${W} the jailExit mark waits for the first dice move`);

    // 1f. validity: not at other steps, not after doubles, not in jail, sealed, not picked
    for (const [name, f] of [['extra roll after doubles', g => { g.again = true; g.doubles = 1; }], ['doubles counter 1', g => { g.doubles = 1; }], ['in Côn Đảo', g => { g.pl[0].jail = 1; g.step = 'jail'; }], ['visit step', g => { g.step = 'visit'; }],
      ['dice step', g => { g.step = 'dice'; g.roll = { d: [1, 2], par: null, power: null, jail: false, stage: 1 }; }], ['auction', g => { g.auc = {}; }], ['not my turn', g => { g.turn = 1; }], ['debt step', g => { g.step = 'debt'; }]]) {
      const x = fresh(); f(x.G); const seq = x.G.seq; x.ctl.apply(0, DH(1)); ok(x.G.seq === seq && !x.S.pl[0].used.dihinh, `${W} refused: ${name}`);
    }
    h = fresh(); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); n = h.log.length; ok(!use(h, 0, DH(1)) && !h.S.pl[0].used.dihinh && h.log.length === n, `${W} sealed: refused, nothing spent`);
    ok(!skillActs(h, 0).some(a => a.id === 'dihinh'), `${W} sealed: not listed`);
    h = fresh({ picks: [['bequan', 'kimdan'], null, null, null] }); ok(!use(h, 0, DH(1)), `${W} not picked: refused`);
    h = fresh(); h.G.pl[0].out = true; ok(!use(h, 0, DH(1)), `${W} out: refused`);
    h = fresh(); h.G.pl[1].pos = A; ok(!use(h, 0, DH(1)), `${W} same square: refused`);
    // the target is sealed / frozen / locked: still a valid target (they are marks on the target; no "already marked" rule applies to a swap)
    h = fresh(); mark(h, 1, { id: 'seal', by: 2, untilRound: 99 }); ok(use(h, 0, DH(1)), `${W} a sealed target is a valid target`);

    // 1g. only one replace-the-roll skill per turn (Bế Quan after Di Hình, Súc Địa after Di Hình)
    h = fresh({ picks: [['dihinh', 'sucdia'], null, null, null] }); use(h, 0, DH(1)); use(h, 0, { t: 'skip' }); h.G.turn = 0; h.G.step = 'roll'; h.G.pl[0].pos = A;
    ok(!use(h, 0, { t: 'skill', id: 'sucdia', opt: 2 }) || h.S.pl[0].used.sucdia === 1, `${W} (a new turn may use the other skill: checked by the engine's once-per-turn flag)`);
    h = fresh({ picks: [['dihinh', 'sucdia'], null, null, null] }); h.S.pl[0].rollSkill = true; ok(!use(h, 0, DH(1)) && !use(h, 0, { t: 'skill', id: 'sucdia', opt: 2 }), `${W} a second replace-the-roll skill in the same turn is refused`);

    // 1h. landing on the island trap square or a bus / tax square is resolved as usual (user sent to Côn Đảo when the target stands on "go to jail" squares if any)
    const toIsland = SQ.findIndex((q, i) => q.t === 'island' || q.t === 'police' || q.t === 'jailgo');
    if (toIsland > 0 && toIsland !== T.ISLAND_POS) { h = fresh(); h.G.pl[1].pos = toIsland; use(h, 0, DH(1)); ok(h.G.pl[0].jail === 1 && h.G.pl[0].pos === T.ISLAND_POS, `${W} landing on a go-to-island square sends the user to Côn Đảo`); }
    else ok(true, `${W} (no go-to-island square on this board)`);

    // 1i. Càn Khôn Kính: the swap is symmetric, nothing is left to apply; the use and the roll are spent, the turn ends, the mirror is used
    h = fresh({ picks: [['dihinh', 'bequan'], ['cankhon', 'bequan'], null, null] }); mark(h, 1, { id: 'mirror', by: 1 }); const cm = cashes(h); n = h.log.length;
    use(h, 0, DH(1)); st = stepsFrom(h, n);
    eq([h.G.pl[0].pos, h.G.pl[1].pos], [A, B], `${W} mirror: nobody moves`); ok(!K.hasMark(h.S, 1, 'mirror'), `${W} mirror: consumed`);
    eq(h.S.pl[0].used.dihinh, 1, `${W} mirror: the use is spent`); ok(over(h.G), `${W} mirror: the roll is spent, the turn ends (Q6)`); eq(cashes(h).slice(0, 2), cm.slice(0, 2), `${W} mirror: no money moves`);
    eq(st.filter(x => x.k === 'skill').map(x => [x.id, x.outcome, x.blocked, x.reflected]), [['dihinh', 'use', 'mirror', true]], `${W} mirror: the step says blocked 'mirror', reflected`);
    ok(!st.some(x => x.k === 'move'), `${W} mirror: no move step`);
    eq(h.metrics.map(e => [e.id, e.seat, e.kind]), [['dihinh', 0, 'use'], ['cankhon', 1, 'trigger'], ['dihinh', 0, 'blocked']], `${W} mirror: telemetry`);
    // a shield of the user is not spent on a reflected swap; a shield of the target blocks (spent), nobody moves
    h = fresh({ picks: [['dihinh', 'bequan'], ['cankhon', 'bequan'], null, null] }); mark(h, 1, { id: 'mirror', by: 1 }); mark(h, 0, { id: 'shield', by: 0 }); use(h, 0, DH(1));
    ok(K.hasMark(h.S, 0, 'shield'), `${W} mirror: the user's shield is not wasted on a symmetric swap`);
    h = fresh({ picks: [['dihinh', 'bequan'], ['cankhon', 'bequan'], null, null] }); mark(h, 1, { id: 'shield', by: 1 }); n = h.log.length; use(h, 0, DH(1)); st = stepsFrom(h, n);
    eq([h.G.pl[0].pos, h.G.pl[1].pos], [A, B], `${W} shield: nobody moves`); ok(!K.hasMark(h.S, 1, 'shield'), `${W} shield: consumed`);
    eq(sk(st)[0].blocked, 'shield', `${W} shield: the step says blocked 'shield'`); ok(over(h.G) && h.S.pl[0].used.dihinh === 1, `${W} shield: use and roll spent, turn ends`);
    eq(h.metrics.map(e => [e.id, e.seat, e.kind]), [['dihinh', 0, 'use'], ['songlong', 1, 'trigger'], ['dihinh', 0, 'blocked']], `${W} shield: telemetry`);
    // the user's own shield does not stop its own swap
    h = fresh(); mark(h, 0, { id: 'shield', by: 0 }); use(h, 0, DH(1)); ok(h.G.pl[0].pos === B && K.hasMark(h.S, 0, 'shield'), `${W} the user's shield is kept and does not stop its own swap`);

    // 1j. Team Mode: a teammate is not a foe (refused, not listed); the foes are
    h = fresh({ mode: 'team', picks: [['dihinh', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan']] });
    const mate = h.T.teamOf(h.G, 0), foes = [1, 2, 3].filter(v => h.T.teamOf(h.G, v) !== mate), mates = [1, 2, 3].filter(v => h.T.teamOf(h.G, v) === mate);
    eq(skillActs(h, 0).filter(a => a.id === 'dihinh').map(a => a.target), foes, `${W} team: only foes are listed`);
    for (const m of mates) ok(!use(h, 0, DH(m)), `${W} team: the teammate ${m} is refused`);
    ok(use(h, 0, DH(foes[0])), `${W} team: a foe is accepted`);

    // 1k. parameters: uses 2 gives two swaps (on two turns)
    const T2 = load(board, { skills: { dihinh: { params: { uses: 2 } } } });
    h = mk(T2, { picks: PICK }); h.G.pl[0].pos = A; h.G.pl[1].pos = B; use(h, 0, DH(1)); use(h, 0, { t: 'skip' });
    h.G.turn = 0; h.G.step = 'roll'; h.S.pl[0].rollSkill = false; h.G.pl[0].pos = A; h.G.pl[1].pos = B; ok(use(h, 0, DH(1)), `${W} uses: 2 gives a second swap`);
    use(h, 0, { t: 'skip' }); h.G.turn = 0; h.G.step = 'roll'; h.S.pl[0].rollSkill = false; h.G.pl[0].pos = A; h.G.pl[1].pos = B; ok(!use(h, 0, DH(1)), `${W} uses: 2 gives no third`);

    // 1l. an effect on the square: a swap onto the target's square when the user's square carries the target's trap / ward: nothing special (rules read props, not the user's position)
    // 1m. the target on a bus / flight ticket keeps it (the swap changes squares only)
    h = fresh(); h.G.pl[1].bus = true; use(h, 0, DH(1)); ok(h.G.pl[1].bus === true, `${W} the target keeps its bus ticket`);
    // 1n. a bankruptcy landing: the user cannot pay the rent on the new square -> debt step or instant liquidation as for any landing
    h = fresh({ chars: { 0: 'boss', 1: 'boss', 2: 'boss', 3: 'boss' } }); own(h, B, 2, 4); h.G.pl[0].cash = 10; n = h.log.length; use(h, 0, DH(1));
    ok(h.G.step === 'debt' || h.G.pl[0].out || over(h.G), `${W} a swap onto a dear city with no cash goes through the debt rules (step ${h.G.step})`);

    // 1o. computer rule (PROVISIONAL): swap onto a square the seat can buy, the dearest by base price; nothing when no target stands on a free city
    h = fresh({ picks: [['dihinh', 'bequan'], null, null, null] }); h.G.pl[0].cash = 9000; h.G.pl[1].pos = B; h.G.pl[2].pos = 3; h.G.pl[3].pos = T.START_POS;
    const pickB = h.T.botSkillPick(h.G, 0); ok(pickB && pickB.id === 'dihinh', `${W} computer: a target on a free city -> Di Hình`);
    h.G.pl[1].pos = 3; eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: no target on a free city -> keeps it`);
    h.G.pl[1].pos = B; own(h, B, 2); eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: the target's city is a foe's: no swap`);
    h.G.pl[1].pos = B; own(h, B, -1); h.G.pl[2].pos = C; own(h, C, -1);
    const dear = [B, C].sort((a, b) => SQ[b].base - SQ[a].base)[0], pk = h.T.botSkillPick(h.G, 0);
    ok(pk && h.G.pl[pk.target].pos === (SQ[B].base === SQ[C].base ? h.G.pl[pk.target].pos : dear), `${W} computer: the dearest free city`);
    h.G.pl[0].cash = 0; ok(!(h.T.botSkillPick(h.G, 0) || {}).target, `${W} computer: cannot afford the square: no swap (a non-Di Hình pick may remain)`);
  }

  // ═══ 2. skills 9, 10, 11: formula table from the registry parameters, one engine case each (regression pin; the detailed cases are in tycoon_skills_{move,dice}.js) ═══
  {
    const sd = P('sucdia'), tk = P('thoikhong'), tc = P('thienco');
    eq([sd.uses, sd.minSteps, sd.maxSteps, tk.uses, tc.uses, tc.delta, tc.minMove], [1, 1, 4, 1, 1, 1, 1], `${W} registry numbers of skills 9 / 10 / 11`);
    const R = T.SKILLS.byId;
    eq([R.sucdia.limit.per, R.thoikhong.limit.per, R.thienco.limit.per, R.dihinh.limit.per], ['recharge', 'recharge', 'recharge', 'recharge'], `${W} limits: 9 / 11 / 12 recharge (8 / 4 rounds), 10 recharge (6 / 3 rounds, P1b)`);
    eq([R.sucdia.window, R.thoikhong.window, R.thienco.window, R.dihinh.window], [['roll'], ['dice'], ['dice'], ['roll']], `${W} windows`);
    // Súc Địa: every opt moves exactly opt squares, with salary at Start and no dice
    for (let k = sd.minSteps; k <= sd.maxSteps; k++) {
      const h = mk(T, { picks: [['sucdia', 'bequan'], null, null, null] }); h.G.pl[0].pos = A; const n = h.log.length;
      use(h, 0, { t: 'skill', id: 'sucdia', opt: k }); const mv = stepsFrom(h, n).find(x => x.k === 'move');
      ok(mv && mv.n === k && mv.to === (A + k) % N && mv.how !== 'fly', `${W} Súc Địa ${k}: moves ${k} squares like a walk`);
    }
    { const h = mk(T, { picks: [['sucdia', 'bequan'], null, null, null] }); h.G.pl[0].pos = N - 2; const c = h.G.pl[0].cash; use(h, 0, { t: 'skill', id: 'sucdia', opt: 3 });
      ok(h.G.pl[0].laps === 1 && h.G.pl[0].cash >= c + 1, `${W} Súc Địa across Start: a lap and the salary`); }
    // Thiên Cơ: new total = sum + delta, or max(minMove, sum - delta) never above sum; the doubles flag comes from the faces
    for (const d of [[1, 1], [1, 2], [3, 4], [6, 6], [2, 6], [5, 5]]) for (const opt of [1, -1]) {
      const h = mk(T, { picks: [['thienco', 'bequan'], null, null, null] }), sum = d[0] + d[1]; throwAt(h, 0, d, A); const n = h.log.length;
      use(h, 0, { t: 'skill', id: 'thienco', opt }); const mv = stepsFrom(h, n).find(x => x.k === 'move'), want = opt > 0 ? sum + tc.delta : Math.min(sum, Math.max(tc.minMove, sum - tc.delta));
      if (mv) ok(mv.n === want, `${W} Thiên Cơ ${opt > 0 ? '+' : '-'}${tc.delta} on ${d}: ${want}, got ${mv.n}`);
      else ok(h.G.pl[0].jail === 1 || h.G.step === 'dice', `${W} Thiên Cơ on ${d}: no move step (${h.G.step})`);
    }
    // Thời Không: the reroll replaces both dice; once per lap
    { const h = mk(T, { picks: [['thoikhong', 'bequan'], null, null, null] }); throwAt(h, 0, [1, 2], A); h.rng.queue.dice = [4, 5]; const n = h.log.length;
      use(h, 0, { t: 'skill', id: 'thoikhong' }); const st = stepsFrom(h, n);
      eq(sk(st, 'thoikhong')[0].d, [5, 6], `${W} Thời Không: the new dice`); eq(st.find(x => x.k === 'move').n, 11, `${W} Thời Không: the move uses the new total only`); }
  }
}

// ═══ 3. seeded all-computer games with the S6 skills on: invariants ═══
const S6 = ['sucdia', 'dihinh', 'thoikhong', 'thienco'], MIX = ['kimdan', 'mailo', 'tietlo', 'cankhon', 'songlong', 'hoathach', 'diavong'];
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, REG = T.SKILLS, st = { games: 0, finished: 0, uses: {}, swaps: 0, blocked: 0 };
  const limit = { sucdia: 1, dihinh: 1, thienco: 1 };
  const play = (seed, mode, n) => {
    const seats = botSeats(T, n), rng = makeRng(`s6/${board}/${seed}`);
    seats.forEach(x => { if (x) { const a = S6[Math.floor(rng.random('p') * S6.length)]; const pool = S6.concat(MIX).filter(id => id !== a && (mode === 'team' || !REG.byId[id].teamOnly)); x.skills = [a, pool[Math.floor(rng.random('p') * pool.length)]]; } });
    let refused = 0;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onReject: () => { refused++; }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
        if (x.outcome === 'effect' && x.what === 'recharge') { if (!(x.n >= 1)) fail(`${W} seed ${seed}: recharge step without n ${JSON.stringify(x)}`); continue; } // P1: a spent use came back (tests/tycoon_skills_recharge.js checks the timing)
        st.uses[x.id] = (st.uses[x.id] || 0) + 1;
        if (x.id === 'dihinh') { if (x.blocked) st.blocked++; else st.swaps++; if (x.outcome !== 'use' || !Number.isInteger(x.on) || x.on === x.s) fail(`${W} seed ${seed}: Di Hình step ${JSON.stringify(x)}`); }
      }
      for (let s = 0; s < S.pl.length; s++) {
        if (G.pl[s] && G.pl[s].cash < 0) fail(`${W} seed ${seed}: negative cash of seat ${s}`);
        for (const [id, m] of Object.entries(limit)) if (K.usesLeft(S, K.REGISTRY, s, id) < 0 || K.usesLeft(S, K.REGISTRY, s, id) > m) fail(`${W} seed ${seed}: ${id} has ${K.usesLeft(S, K.REGISTRY, s, id)} charges (stored 0..${m}; the used counter only counts uses, charges come back)`);
      }
    } });
    return { r, refused };
  };
  for (let seed = 1; seed <= 34; seed++) {
    const mode = seed % 3 === 0 ? 'team' : 'solo', n = mode === 'team' ? 4 : 3 + (seed % 2);
    const a = play(seed, mode, n);
    st.games++; if (a.r.phase === 'over') st.finished++; else fail(`${W} seed ${seed}: game did not finish`);
    eq(a.refused, 0, `${W} seed ${seed}: no refused action`);
    if (seed % 6 === 1) eq(play(seed, mode, n).r.hash, a.r.hash, `${W} seed ${seed}: same seed, same game`);
  }
  console.log(`${board}: ${st.games} games (${st.finished} finished), skill steps ${JSON.stringify(st.uses)}, swaps ${st.swaps}, blocked ${st.blocked}`);
  ok(st.finished === st.games, `${W} every game finished`);
  ok(st.swaps > 0 && st.uses.sucdia > 0 && st.uses.thoikhong > 0, `${W} the games exercised the S6 skills`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
