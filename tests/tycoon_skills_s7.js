// Roadmap S7 (skills 13, 14, 15, 16, 2, 20: Phong Tỏa Kinh Mạch, Diệu Thủ Không Không, Tẩu Hỏa Nhập Ma, Tiệt Lộ Đoạt Lương, Bế Quan Tu Luyện, Càn Khôn Kính),
// docs/design/team-skills.md §5 and docs/design/skills-engine-integration.md §9. Skills 13, 15, 16, 2 and 20 were wired in S2-C .. S2-F and are pinned in detail in
// tests/tycoon_skills_{hooks,rent,move,debt}.js; this file adds
//   1. Diệu Thủ Không Không (14), wired in S7: listing (target x card type), validity, the take (takeCount, the even / odd cap), Thám Tử's shields, mirror (random card back),
//      skill shield, limits, seal, Team / Solo, telemetry, computer rule;
//   2. one exact-formula pin per other S7 skill (13, 15, 16, 2, 20), computed from the registry parameters and checked against the engine in a hand-built case, including
//      the edge cases the roadmap names (free ticket / 0 rent, mirror vs debuff.rent, sealed user, zen length, one mark per target);
//   3. seeded all-computer games with the six skills on (both boards, Solo and Team): the game finishes, no refused action, limits, step shapes, same seed = same game.
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue. PROVISIONAL choices are named in the test labels.
//   node tests/tycoon_skills_s7.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const { refill } = require('./lib_recharge.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'mode', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname'];

// ── harness (same idea as tests/tycoon_skills_s6.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || (o.boss ? 'boss' : NEUTRAL[k]), skills: picks[k] || null } : null));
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
const skillActs = (h, s, id) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill' && (!id || a.id === id));
const hold = (h, s, o) => Object.assign(h.G.pl[s].hold, { free: 0, half: 0, shield: 0, jail: 0, parity: 0 }, o);
const holdOf = (h, s) => Object.assign({}, h.G.pl[s].hold);
const cashes = h => h.G.pl.map(p => p && p.cash);
const over = g => g.turn !== 0 || g.step === 'end';
const DT = (t, c) => ({ t: 'skill', id: 'dieuthu', target: t, opt: c });
const metr = (h, id) => h.metrics.filter(e => !id || e.id === id).map(e => [e.id, e.seat, e.kind, e.value]);

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ, N = T.N;
  const P = id => T.SKILLS.byId[id].params;
  const [A, B, C] = CITIES.filter(i => i >= 8 && SQ[i].g >= 1 && i < N - 14);
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = pos;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }

  // ═══ 1. Diệu Thủ Không Không (14) ═══
  {
    const PK = [['dieuthu', 'bequan'], ['cankhon', 'hoathach'], ['kimdan', 'bequan'], ['kimdan', 'bequan']];
    const fresh = (o = {}) => { const h = mk(T, Object.assign({ picks: PK }, o)); hold(h, 1, { free: 1, parity: 2 }); hold(h, 2, { shield: 1 }); hold(h, 3, {}); hold(h, 0, {}); return h; };
    const p = P('dieuthu');
    eq([p.uses, p.takeCount, p.reflectCount, p.parityCap], [1, 1, 1, 3], `${W} registry numbers of Diệu Thủ`);
    // 1a. listing: one action per (foe holding the type) and nothing else; the card type is the operand
    let h = fresh();
    eq(skillActs(h, 0, 'dieuthu').map(a => [a.target, a.opt]), [[1, 'free'], [1, 'parity'], [2, 'shield']], `${W} listed once per foe and card type held`);
    eq(skillActs(h, 1, 'dieuthu').length, 0, `${W} not listed for a seat not on turn`);
    hold(h, 0, { parity: 3 }); eq(skillActs(h, 0, 'dieuthu').map(a => [a.target, a.opt]), [[1, 'free'], [2, 'shield']], `${W} a full even / odd stack cannot take another one: parity not listed`);
    hold(h, 0, { parity: 2 }); ok(skillActs(h, 0, 'dieuthu').some(a => a.opt === 'parity'), `${W} room for one more: parity listed`);
    h.G.pl[2].out = true; ok(!skillActs(h, 0, 'dieuthu').some(a => a.target === 2), `${W} a foe that is out is not a target`); h.G.pl[2].out = false;
    for (const bad of [{ t: 'skill', id: 'dieuthu' }, { t: 'skill', id: 'dieuthu', target: 1 }, { t: 'skill', id: 'dieuthu', opt: 'free' }, DT(1, 'half'), DT(1, 'xx'), DT(1, 1), DT(1, 'toString'), DT(1, null), DT(0, 'free'), DT(3, 'free'),
      DT(9, 'free'), DT(-1, 'free'), DT('1', 'free'), Object.assign(DT(1, 'free'), { i: A }), DT(2, 'free'), DT(1, 'jail')]) {
      const n = h.log.length; ok(!use(h, 0, bad) && h.log.length === n && !h.S.pl[0].used.dieuthu, `${W} refused ${JSON.stringify(bad)}`);
    }
    ok(!use(h, 1, DT(0, 'free')), `${W} refused for a seat not on turn`);

    // 1b. the take: one card of the chosen type moves, nothing else changes; the roll is NOT replaced (the seat may still roll)
    h = fresh(); hold(h, 0, { half: 1 }); const c0 = cashes(h), pos0 = h.G.pl[0].pos; let n = h.log.length;
    ok(use(h, 0, DT(1, 'free')), `${W} accepted`);
    let st = stepsFrom(h, n);
    eq([holdOf(h, 0), holdOf(h, 1)], [{ free: 1, half: 1, shield: 0, jail: 0, parity: 0 }, { free: 0, half: 0, shield: 0, jail: 0, parity: 2 }], `${W} the user took one free ticket`);
    eq(st, [{ k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, card: 'free', n: 1 }], `${W} one use step with the card and the count`);
    eq(cashes(h), c0, `${W} no money moves`); eq(h.G.pl[0].pos, pos0, `${W} nobody moves`);
    ok(h.G.turn === 0 && h.G.step === 'roll', `${W} the seat is still in its roll step: it does not replace the roll`);
    eq(h.S.pl[0].used.dieuthu, 1, `${W} one use`); eq(metr(h), [['dieuthu', 0, 'use', 1]], `${W} PROVISIONAL telemetry: one use, value = cards gained`);
    ok(!skillActs(h, 0, 'dieuthu').length && !use(h, 0, DT(1, 'parity')), `${W} once per match`);
    n = h.log.length; ok(use(h, 0, { t: 'roll' }), `${W} the seat can roll after stealing`); ok(stepsFrom(h, n).some(x => x.k === 'dice'), `${W} ... and the dice step follows`);
    // the stolen card works for the thief: a stolen even / odd card is a legal roll choice
    h = fresh(); use(h, 0, DT(1, 'parity'));
    eq(holdOf(h, 0).parity, 1, `${W} even / odd card stolen`); ok(h.T.legalActions(h.G, 0).some(a => a.t === 'roll' && a.par === 'even'), `${W} the stolen even / odd card can be played`);
    // extra roll after doubles: it is not a replace-the-roll skill, so the window is open there too
    h = fresh(); h.G.again = true; h.G.doubles = 1; ok(use(h, 0, DT(1, 'free')), `${W} usable before the extra roll after doubles`);

    // 1c. the even / odd cap: a stack of parityCap cannot take more; takeCount larger than the room takes only the room (PROVISIONAL reading of "cannot take another")
    const T2 = load(board, { skills: { dieuthu: { params: { takeCount: 2 } } } });
    const fresh2 = () => { const x = mk(T2, { picks: PK }); hold(x, 0, {}); hold(x, 1, { free: 1, parity: 3 }); hold(x, 2, {}); hold(x, 3, {}); return x; };
    let h2 = fresh2(); use(h2, 0, DT(1, 'parity')); eq([holdOf(h2, 0).parity, holdOf(h2, 1).parity], [2, 1], `${W} takeCount 2: two cards`);
    h2 = fresh2(); hold(h2, 0, { parity: 2 }); use(h2, 0, DT(1, 'parity')); eq([holdOf(h2, 0).parity, holdOf(h2, 1).parity], [3, 2], `${W} takeCount 2 with room for one: takes one (the cap holds)`);
    h2 = fresh2(); use(h2, 0, DT(1, 'free')); eq([holdOf(h2, 0).free, holdOf(h2, 1).free], [1, 0], `${W} takeCount 2 with one card held: takes the one`);
    h2 = fresh2(); hold(h2, 0, { parity: 3 }); ok(!use(h2, 0, DT(1, 'parity')) && !h2.S.pl[0].used.dieuthu, `${W} a user at the cap cannot take parity: refused, nothing spent`);
    const T3 = load(board, { skills: { dieuthu: { params: { parityCap: 2 } } } });
    { const x = mk(T3, { picks: PK }); hold(x, 0, { parity: 2 }); hold(x, 1, { parity: 2 }); ok(!use(x, 0, DT(1, 'parity')), `${W} parityCap 2: the cap is the parameter`); }

    // 1d. Thám Tử's starting shields are normal held cards (approved exception 3)
    h = mk(T, { picks: PK, chars: { 2: 'detective' } }); eq(holdOf(h, 2).shield, 2, `${W} the detective starts with two shield cards`);
    ok(use(h, 0, DT(2, 'shield')), `${W} a detective's starting shield can be taken`); eq([holdOf(h, 0).shield, holdOf(h, 2).shield], [1, 1], `${W} one shield moved`);
    // the stolen city shield is a card: it protects the thief's cities afterwards
    // 1e. jail card and half ticket are cards too
    h = fresh(); hold(h, 3, { jail: 1, half: 1 }); eq(skillActs(h, 0, 'dieuthu').filter(a => a.target === 3).map(a => a.opt), ['half', 'jail'], `${W} every card type is listed`);
    use(h, 0, DT(3, 'jail')); eq([holdOf(h, 0).jail, holdOf(h, 3).jail], [1, 0], `${W} a jail card can be taken`);

    // 1f. Càn Khôn Kính of the target: the card taken is a RANDOM card of the user, given to the target (every card equally likely, sorted types)
    const mir = (uh, rnd, o = {}) => { const x = fresh(o); mark(x, 1, { id: 'mirror', by: 1 }); hold(x, 0, uh); x.rng.queue.skill = rnd; return x; };
    h = mir({ free: 1, jail: 1 }, [0]); const th = holdOf(h, 1); n = h.log.length; use(h, 0, DT(1, 'free')); st = stepsFrom(h, n);
    eq([holdOf(h, 0), holdOf(h, 1)], [{ free: 0, half: 0, shield: 0, jail: 1, parity: 0 }, Object.assign({}, th, { free: th.free + 1 })], `${W} mirror: the target took the user's first card (random 0)`);
    eq(st, [{ k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, blocked: 'mirror', reflected: true, card: 'free', n: 1 }], `${W} mirror: the step says blocked 'mirror', reflected, the card`);
    ok(!K.hasMark(h.S, 1, 'mirror'), `${W} mirror: consumed`); eq(h.S.pl[0].used.dieuthu, 1, `${W} mirror: the use is spent`); ok(h.G.step === 'roll', `${W} mirror: the seat keeps its roll`);
    eq(metr(h), [['dieuthu', 0, 'use', 0], ['cankhon', 1, 'trigger', 0], ['dieuthu', 0, 'blocked', 0]], `${W} mirror: telemetry`);
    h = mir({ free: 1, jail: 1 }, [0.99]); use(h, 0, DT(1, 'free')); eq([holdOf(h, 0).jail, holdOf(h, 0).free], [0, 1], `${W} mirror: random 0.99 takes the last type (jail)`);
    h = mir({ free: 3, jail: 1 }, [0.5]); use(h, 0, DT(1, 'free')); eq([holdOf(h, 0).free, holdOf(h, 0).jail], [2, 1], `${W} mirror: each CARD is equally likely (3 free + 1 jail: 0.5 gives a free)`);
    h = mir({}, []); n = h.log.length; use(h, 0, DT(1, 'free')); st = stepsFrom(h, n);
    eq(sk(st)[0], { k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, blocked: 'mirror', reflected: true, n: 0 }, `${W} mirror: the user holds nothing: nothing taken, the use and the mirror are spent`);
    eq(holdOf(h, 1), { free: 1, half: 0, shield: 0, jail: 0, parity: 2 }, `${W} mirror: the target's cards are untouched`);
    h = mir({ parity: 2, free: 0 }, [0]); hold(h, 1, { parity: 3 }); use(h, 0, DT(1, 'parity')); eq([holdOf(h, 0).parity, holdOf(h, 1).parity], [2, 3], `${W} mirror: a taker with a full stack cannot receive parity (only parity held: nothing)`);
    h = mir({ parity: 1, free: 1 }, [0]); hold(h, 1, { parity: 3, free: 1 }); use(h, 0, DT(1, 'free')); eq([holdOf(h, 0).parity, holdOf(h, 0).free, holdOf(h, 1).free], [1, 0, 2], `${W} mirror: parity is left out of the draw when the taker is full (the free card moves)`);
    // the user's skill shield stops the reflected effect; the user's own shield is not spent otherwise
    h = mir({ free: 1 }, [0]); mark(h, 0, { id: 'shield', by: 0 }); use(h, 0, DT(1, 'free'));
    eq([holdOf(h, 0).free, K.hasMark(h.S, 0, 'shield'), K.hasMark(h.S, 1, 'mirror')], [1, false, false], `${W} mirror then the user's shield: nothing moves, both marks consumed, the use is spent`);

    // 1g. skill shield of the target (Song Long): nothing moves, the shield and the use are spent
    h = fresh(); mark(h, 1, { id: 'shield', by: 1 }); n = h.log.length; use(h, 0, DT(1, 'free')); st = stepsFrom(h, n);
    eq([holdOf(h, 0).free, holdOf(h, 1).free], [0, 1], `${W} shield: no card moves`); ok(!K.hasMark(h.S, 1, 'shield'), `${W} shield: consumed`);
    eq(sk(st), [{ k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, blocked: 'shield' }], `${W} shield: the step says blocked 'shield'`);
    eq(h.S.pl[0].used.dieuthu, 1, `${W} shield: use spent`); eq(metr(h), [['dieuthu', 0, 'use', 0], ['songlong', 1, 'trigger', 0], ['dieuthu', 0, 'blocked', 0]], `${W} shield: telemetry`);
    // the city shield CARD is a separate system: holding one does not stop the theft of a card
    h = fresh(); hold(h, 1, { shield: 2 }); use(h, 0, DT(1, 'shield')); eq([holdOf(h, 0).shield, holdOf(h, 1).shield], [1, 1], `${W} the city shield card does not protect against Diệu Thủ`);

    // 1h. limits and states: sealed user, not picked, out, other steps, jail
    h = fresh(); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); ok(!use(h, 0, DT(1, 'free')) && !h.S.pl[0].used.dieuthu, `${W} sealed: refused, nothing spent`);
    ok(!skillActs(h, 0, 'dieuthu').length, `${W} sealed: not listed`);
    h = fresh({ picks: [['bequan', 'kimdan'], null, null, null] }); hold(h, 1, { free: 1 }); ok(!use(h, 0, DT(1, 'free')), `${W} not picked: refused`);
    for (const [name, f] of [['in Côn Đảo', g => { g.pl[0].jail = 1; g.step = 'jail'; }], ['visit step', g => { g.step = 'visit'; }], ['dice step', g => { g.step = 'dice'; g.roll = { d: [1, 2], par: null, power: null, jail: false, stage: 1 }; }],
      ['auction', g => { g.auc = {}; }], ['not my turn', g => { g.turn = 1; }], ['debt step', g => { g.step = 'debt'; }], ['end step', g => { g.step = 'end'; }]]) {
      const x = fresh(); f(x.G); const seq = x.G.seq; x.ctl.apply(0, DT(1, 'free')); ok(x.G.seq === seq && !x.S.pl[0].used.dieuthu, `${W} refused: ${name}`);
    }
    // a target carrying other marks is still valid (no "already marked" rule for a theft): sealed / locked / frozen / mirrored foes
    h = fresh(); mark(h, 1, { id: 'seal', by: 2, untilRound: 99 }); ok(use(h, 0, DT(1, 'free')), `${W} a sealed target is a valid target`);
    // zen (Bế Quan) protects money only: a protected foe can still be robbed of cards
    h = fresh(); mark(h, 1, { id: 'zen', by: 1, turn: 99 }); ok(use(h, 0, DT(1, 'free')), `${W} a Bế Quan target is a valid target (money only is protected)`);

    // 1i. Team Mode: a teammate is not a foe (refused, not listed); the foes are
    h = fresh({ mode: 'team' }); const mate = h.T.teamOf(h.G, 0), mates = [1, 2, 3].filter(v => h.T.teamOf(h.G, v) === mate), foes = [1, 2, 3].filter(v => h.T.teamOf(h.G, v) !== mate);
    for (const v of [1, 2, 3]) hold(h, v, { free: 1 });
    eq([...new Set(skillActs(h, 0, 'dieuthu').map(a => a.target))], foes, `${W} team: only foes are listed`);
    for (const m of mates) ok(!use(h, 0, DT(m, 'free')), `${W} team: the teammate ${m} is refused`);
    ok(use(h, 0, DT(foes[0], 'free')), `${W} team: a foe is accepted`);

    // 1j. a card taken at the right moment: the foe about to pay rent no longer has its free ticket
    h = mk(T, { picks: PK, boss: true }); own(h, B, 2, 3); hold(h, 1, { free: 1 }); hold(h, 0, {}); h.G.pl[1].cash = 5000;
    use(h, 0, DT(1, 'free')); const r = h.T.rentFor(h.G, B, 1), c1 = h.G.pl[1].cash; throwAt(h, 1, [2, 3], B - 5);
    ok(r >= 100 && h.G.pl[1].cash === c1 - r && holdOf(h, 1).free === 0, `${W} without its ticket the foe pays the rent (${r})`);

    // 1k. computer rule (PROVISIONAL): the most valuable card (free 6, half 4, shield 3, jail 2, parity 2), the lowest seat first, then the card order
    h = mk(T, { picks: [['dieuthu', 'bequan'], null, null, null] }); for (const v of [0, 1, 2, 3]) hold(h, v, {});
    eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: no card held by a foe: keeps it`);
    hold(h, 2, { parity: 1, shield: 1 }); hold(h, 1, { jail: 1 }); eq(h.T.botSkillPick(h.G, 0), DT(2, 'shield'), `${W} computer: the best card (shield 3 over jail 2 / parity 2)`);
    hold(h, 3, { half: 1 }); hold(h, 1, { free: 1 }); eq(h.T.botSkillPick(h.G, 0), DT(1, 'free'), `${W} computer: a free ticket first`);
    hold(h, 1, { half: 1 }); eq(h.T.botSkillPick(h.G, 0), DT(1, 'half'), `${W} computer: ties go to the lowest seat`);
    hold(h, 0, { parity: 3 }); for (const v of [1, 2, 3]) hold(h, v, { parity: 2 }); eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: only parity cards and a full stack: keeps it`);
  }

  // ═══ 2. pins of the other S7 skills (the detailed cases are in tycoon_skills_{hooks,rent,move,debt}.js) ═══
  {
    const R = T.SKILLS.byId, pt = P('phongtoa'), th = P('tauhoa'), tl = P('tietlo'), bq = P('bequan'), ck = P('cankhon');
    eq([pt.uses, pt.turns, th.uses, th.rentMult, tl.uses, tl.cutRate, bq.uses, bq.turns, ck.uses], [1, 1, 1, 1.2, 1, 0.5, 1, 1, 1], `${W} registry numbers of skills 13 / 15 / 16 / 2 / 20`);
    eq([R.phongtoa.tags, R.tauhoa.tags, R.tietlo.tags, R.bequan.tags.includes('replaces-roll'), R.dieuthu.tags], [['attack.single'], ['debuff.rent'], ['attack.single'], true, ['attack.single']], `${W} tags: 13 / 16 / 14 attack.single, 15 debuff.rent, 2 replaces the roll`);
    const PKA = [['cankhon', 'bequan'], ['phongtoa', 'tauhoa'], ['tietlo', 'dieuthu'], ['kimdan', 'bequan']];
    const fresh = (o = {}) => mk(T, Object.assign({ picks: PKA, boss: true }, o));
    const PT = t => ({ t: 'skill', id: 'phongtoa', target: t }), TH = t => ({ t: 'skill', id: 'tauhoa', target: t }), TL = t => ({ t: 'skill', id: 'tietlo', target: t });

    // 13 Phong Tỏa: the target's next turn only; no buy offer, one `effect` step; a seat that could not afford it records nothing; expires after one turn (turns param)
    { let h = fresh(); h.G.turn = 1; use(h, 1, PT(0)); ok(K.hasMark(h.S, 0, 'lock') || h.S.pl[0].fx.some(f => f.id === 'lock'), `${W} 13: the lock mark is on the target`);
      eq(h.S.pl[1].used.phongtoa, 1, `${W} 13: one use`); ok(!use(h, 1, PT(2)), `${W} 13: once per match`);
      h.G.turn = 1; h.G.step = 'roll'; h.S.pl[1].fx = h.S.pl[1].fx.filter(f => f.id !== 'lock');
      K.tickTurnStart(h.S, 0); ok(K.isLocked(h.S, 0), `${W} 13: locked during the target's next turn`);
      const n = h.log.length, st = throwAt(h, 0, [2, 3], A - 5);
      ok(h.G.step !== 'visit' && h.G.props[A].owner === -1, `${W} 13: the free city is not offered (step ${h.G.step})`);
      ok(sk(stepsFrom(h, n), 'phongtoa').some(x => x.outcome === 'effect' && x.what === 'lock' && x.by === 1 && x.i === A && x.mode === 'buy'), `${W} 13: one lock effect step (mode buy)`);
      ok(!st.some(x => x.k === 'buy'), `${W} 13: nothing bought`);
      K.tickTurnStart(h.S, 0); ok(!K.isLocked(h.S, 0), `${W} 13: the lock is gone at the start of the following turn (turns 1)`);
      const T4 = load(board, { skills: { phongtoa: { params: { turns: 2 } } } }); const g = mk(T4, { picks: PKA }); g.G.turn = 1; use(g, 1, { t: 'skill', id: 'phongtoa', target: 0 });
      K.tickTurnStart(g.S, 0); K.tickTurnStart(g.S, 0); ok(K.isLocked(g.S, 0), `${W} 13: turns 2: still locked on the second turn`); K.tickTurnStart(g.S, 0); ok(!K.isLocked(g.S, 0), `${W} 13: turns 2: free on the third`);
      h = fresh(); h.G.turn = 1; use(h, 1, PT(0)); ok(!use(h, 1, PT(0)) && h.S.pl[1].used.phongtoa === 1, `${W} 13: a target that is already locked is refused (Q3)`); }

    // 15 Tẩu Hỏa: the next rent the target pays is x1.2 (r10, after the owner multipliers, before tickets); not used up by a free ticket or a 0 rent; one rent only
    { let h;
      h = fresh(); own(h, B, 2, 1); h.G.pl[1].cash = 9000; h.G.turn = 0; h.G.pl[0].cash = 9000;
      // seat 1 curses seat 3 (the payer), seat 2 owns the city
      h.G.turn = 1; ok(use(h, 1, TH(3)), `${W} 15: accepted`); h.G.pl[3].cash = 9000; h.G.pl[3].pos = 0;
      const rent = h.T.rentFor(h.G, B, 3), want = T.r10(rent * th.rentMult), c3 = h.G.pl[3].cash, c2 = h.G.pl[2].cash;
      const st = throwAt(h, 3, [2, 3], B - 5);
      eq([h.G.pl[3].cash, h.G.pl[2].cash], [c3 - want, c2 + want], `${W} 15: the cursed rent is r10(rent x 1.2) = ${want} (base ${rent})`);
      ok(want > rent, `${W} 15: it is more than the plain rent`); ok(!h.S.pl[3].fx.some(f => f.id === 'rentUp'), `${W} 15: the mark is used up`);
      ok(sk(st, 'tauhoa').some(x => x.outcome === 'effect' && x.what === 'rentUp' && x.s === 1 && x.on === 3 && x.i === B), `${W} 15: one effect step`);
      eq(metr(h, 'tauhoa').filter(e => e[2] === 'trigger').map(e => [e[1], e[3]]), [[1, want - rent]], `${W} 15: telemetry: the extra money`);
      // the second rent is plain
      h.G.pl[3].cash = 9000; const c3b = h.G.pl[3].cash; h.G.props[B].lv = 1; throwAt(h, 3, [2, 3], B - 5); eq(h.G.pl[3].cash, c3b - rent, `${W} 15: the next rent is plain again`);
      // a free ticket cancels the rent: the mark is NOT used up
      h = fresh(); own(h, B, 2, 3); h.G.turn = 1; use(h, 1, TH(3)); hold(h, 3, { free: 1 }); h.G.pl[3].cash = 9000; throwAt(h, 3, [2, 3], B - 5);
      ok(holdOf(h, 3).free === 0 && h.S.pl[3].fx.some(f => f.id === 'rentUp'), `${W} 15: a free ticket is used and the mark waits`);
      // a city without a building charges nothing: the mark waits
      h = fresh(); own(h, B, 2, 0); h.G.turn = 1; use(h, 1, TH(3)); h.G.pl[3].cash = 9000; throwAt(h, 3, [2, 3], B - 5);
      ok(h.S.pl[3].fx.some(f => f.id === 'rentUp'), `${W} 15: a 0 rent does not use it up`);
      // Càn Khôn Kính never reflects a debuff.rent: the mark lands on the mirror holder and the mirror stays
      h = fresh(); mark(h, 0, { id: 'mirror', by: 0 }); h.G.turn = 1; use(h, 1, TH(0));
      ok(h.S.pl[0].fx.some(f => f.id === 'rentUp') && K.hasMark(h.S, 0, 'mirror') && !h.S.pl[1].fx.some(f => f.id === 'rentUp'), `${W} 15: not reflected by the mirror`);
      // a skill shield of the target blocks it (spent)
      h = fresh(); mark(h, 0, { id: 'shield', by: 0 }); h.G.turn = 1; use(h, 1, TH(0)); ok(!h.S.pl[0].fx.some(f => f.id === 'rentUp') && !K.hasMark(h.S, 0, 'shield') && h.S.pl[1].used.tauhoa === 1, `${W} 15: a shield blocks it`);
      h = fresh(); h.G.turn = 1; use(h, 1, TH(0)); h.G.turn = 1; h.G.step = 'roll'; refill(h.S, 1, 'tauhoa'); ok(!use(h, 1, TH(0)), `${W} 15: one mark per target at a time (Q3)`); }

    // 16 Tiệt Lộ: the next salary of the target is cut by share(salary, cutRate, 10); the user gets the cut; the move step shows the net salary; one mark per target
    { let h = fresh(); h.G.turn = 2; h.G.step = 'roll'; ok(use(h, 2, TL(0)), `${W} 16: accepted`); ok(!use(h, 2, TL(1)) && h.S.pl[2].used.tietlo === 1, `${W} 16: once per match`);
      const sal = T.SALARY, cut = K.share(sal, tl.cutRate, 10), c0 = h.G.pl[0].cash, c2 = h.G.pl[2].cash;
      const st = throwAt(h, 0, [2, 3], N - 3), mv = st.find(x => x.k === 'move');
      eq([mv.salary, h.G.pl[0].cash - c0, h.G.pl[2].cash - c2], [sal - cut, sal - cut, cut], `${W} 16: the mover keeps ${sal - cut}, the user gets ${cut} (half of ${sal}, r10)`);
      eq(sk(st, 'tietlo').filter(x => x.outcome === 'effect').map(x => [x.s, x.by, x.money]), [[0, 2, [[2, cut]]]], `${W} 16: the cut is its own step with money`);
      eq(metr(h, 'tietlo').filter(e => e[2] === 'trigger').map(e => [e[1], e[3]]), [[2, cut]], `${W} 16: telemetry: the cut`);
      ok(!h.S.pl[0].fx.some(f => f.id === 'salaryCut'), `${W} 16: the mark is used up`);
      h.G.pl[0].pos = N - 3; const c0b = h.G.pl[0].cash; throwAt(h, 0, [2, 3], N - 3); eq(h.G.pl[0].cash - c0b, sal, `${W} 16: the next salary is whole`);
      // Mãi Lộ / MC multipliers come first: the cut is on the multiplied salary
      h = fresh({ chars: { 0: 'mc', 1: 'boss', 2: 'boss', 3: 'boss' } }); h.G.turn = 2; use(h, 2, TL(0)); const sm = T.r10(sal * T.MC_MULT), cm = K.share(sm, tl.cutRate, 10);
      const c2m = h.G.pl[2].cash, mv2 = throwAt(h, 0, [2, 3], N - 3).find(x => x.k === 'move'); eq([mv2.salary, h.G.pl[2].cash - c2m], [sm - cm, cm], `${W} 16: the cut applies after the MC multiplier (${sm} -> ${sm - cm})`);
      // mirror: the attacker's salary is cut and the target's mirror is spent
      h = fresh(); mark(h, 0, { id: 'mirror', by: 0 }); h.G.turn = 2; use(h, 2, TL(0));
      ok(h.S.pl[2].fx.some(f => f.id === 'salaryCut' && f.by === 0) && !h.S.pl[0].fx.some(f => f.id === 'salaryCut') && !K.hasMark(h.S, 0, 'mirror'), `${W} 16: reflected: the user's own next salary is cut, in favour of the mirror holder`);
      // a Start landing without a lap (flight) and a jail do not use it up; only a salary does
      h = fresh(); h.G.turn = 2; use(h, 2, TL(0)); h.G.pl[0].pos = 3; throwAt(h, 0, [2, 3], 3); ok(h.S.pl[0].fx.some(f => f.id === 'salaryCut'), `${W} 16: a move that does not pass Start keeps the mark`);
      h = fresh(); h.G.turn = 2; use(h, 2, TL(0)); ok(!(h.G.turn = 2, use(h, 2, TL(0))), `${W} 16: one mark per target`); }

    // 2 Bế Quan: no roll, no move, the turn ends; zen until the START of the next turn (turns 1) / of turn N + 1; money only
    { let h = fresh({ picks: [['bequan', 'cankhon'], null, null, null] }); const pos = h.G.pl[0].pos, rolls = h.G.pl[0].rolls; ok(use(h, 0, { t: 'skill', id: 'bequan' }), `${W} 2: accepted`);
      ok(over(h.G) && h.G.pl[0].pos === pos && h.G.pl[0].rolls === rolls, `${W} 2: no roll, no move, the turn ends`); ok(K.isProtected(h.S, 0), `${W} 2: zen is up`);
      K.tickTurnStart(h.S, 0); ok(!K.isProtected(h.S, 0), `${W} 2: zen ends at the start of the holder's next turn (turns 1)`);
      const T5 = load(board, { skills: { bequan: { params: { turns: 2 } } } }), g = mk(T5, { picks: [['bequan', 'cankhon'], null, null, null] }); use(g, 0, { t: 'skill', id: 'bequan' });
      K.tickTurnStart(g.S, 0); ok(K.isProtected(g.S, 0), `${W} 2: turns 2: protected through the first following turn`); K.tickTurnStart(g.S, 0); ok(K.isProtected(g.S, 0), `${W} 2: turns 2: ... and the second`); K.tickTurnStart(g.S, 0); ok(!K.isProtected(g.S, 0), `${W} 2: turns 2: ends at the start of turn 3`);
      // a foe's character ability loses money to a protected seat: Kẻ Cướp stops on the holder and takes nothing, with an effect step; the token still stops there
      h = fresh({ picks: [['bequan', 'cankhon'], null, null, null], chars: { 0: 'boss', 1: 'robber', 2: 'boss', 3: 'boss' } }); use(h, 0, { t: 'skill', id: 'bequan' }); h.G.pl[1].pos = 3; h.G.pl[0].pos = 3 + 5;
      const c = cashes(h), st = throwAt(h, 1, [2, 3], 3);
      eq(cashes(h).slice(0, 2), c.slice(0, 2), `${W} 2: the robber takes nothing from a protected seat`); ok(sk(st, 'bequan').some(x => x.outcome === 'effect' && x.what === 'zen' && x.s === 0 && x.by === 1), `${W} 2: an effect step says why`);
      ok(h.G.pl[1].pos === 8, `${W} 2: the robber still moves (only money is protected)`);
      // a teammate is not a foe: nothing to protect from
      h = fresh({ mode: 'team', picks: [['bequan', 'cankhon'], null, null, null] }); use(h, 0, { t: 'skill', id: 'bequan' }); ok(K.isProtected(h.S, 0), `${W} 2: team: the mark is up (a teammate's ability is not a foe's: checked by isFoe at each site)`);
      // a sealed seat cannot use it
      h = fresh({ picks: [['bequan', 'cankhon'], null, null, null] }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); ok(!use(h, 0, { t: 'skill', id: 'bequan' }), `${W} 2: sealed: refused`); }

    // 20 Càn Khôn Kính: raised in advance, stays until used; the next attack.single aimed at the seat is turned back (same parameters, on the attacker); only once
    { let h = fresh(); ok(use(h, 0, { t: 'skill', id: 'cankhon' }), `${W} 20: raised`); ok(h.G.step === 'roll' && h.G.turn === 0 && K.hasMark(h.S, 0, 'mirror'), `${W} 20: the seat keeps its roll`);
      ok(!use(h, 0, { t: 'skill', id: 'cankhon' }) && h.S.pl[0].used.cankhon === 1, `${W} 20: once per match / already raised: refused, nothing spent`);
      for (const bad of [{ t: 'skill', id: 'cankhon', target: 1 }, { t: 'skill', id: 'cankhon', i: A }, { t: 'skill', id: 'cankhon', opt: 1 }]) { const x = fresh(); ok(!use(x, 0, bad), `${W} 20: refused ${JSON.stringify(bad)}`); }
      // Phong Tỏa aimed at the holder lands on the attacker; the mirror is spent; the next one lands normally
      h = fresh(); use(h, 0, { t: 'skill', id: 'cankhon' }); h.G.turn = 1; h.G.step = 'roll'; const n = h.log.length; use(h, 1, PT(0)); const st = stepsFrom(h, n);
      ok(h.S.pl[1].fx.some(f => f.id === 'lock') && !h.S.pl[0].fx.some(f => f.id === 'lock') && !K.hasMark(h.S, 0, 'mirror'), `${W} 20: the lock lands on the attacker, the mirror is spent`);
      eq(sk(st, 'phongtoa')[0], { k: 'skill', id: 'phongtoa', s: 1, outcome: 'use', on: 0, blocked: 'mirror', reflected: true }, `${W} 20: the step says reflected`);
      eq(metr(h, 'cankhon'), [['cankhon', 0, 'use', 0], ['cankhon', 0, 'trigger', 0]], `${W} 20: telemetry: use, then trigger`);
      // a reflected effect cannot be reflected again: the attacker's own mirror is not touched; it can be blocked by the attacker's shield
      h = fresh(); use(h, 0, { t: 'skill', id: 'cankhon' }); mark(h, 1, { id: 'mirror', by: 1 }); h.G.turn = 1; use(h, 1, PT(0));
      ok(K.hasMark(h.S, 1, 'mirror') && h.S.pl[1].fx.some(f => f.id === 'lock'), `${W} 20: a reflected effect is not reflected again (the attacker's mirror stays, the lock lands)`);
      h = fresh(); use(h, 0, { t: 'skill', id: 'cankhon' }); mark(h, 1, { id: 'shield', by: 1 }); h.G.turn = 1; use(h, 1, PT(0));
      ok(!h.S.pl[1].fx.some(f => f.id === 'lock') && !K.hasMark(h.S, 1, 'shield'), `${W} 20: the attacker's shield blocks the reflected effect`);
      // Tiệt Lộ and Diệu Thủ are attack.single too: reflected
      h = fresh(); use(h, 0, { t: 'skill', id: 'cankhon' }); h.G.turn = 2; use(h, 2, TL(0)); ok(h.S.pl[2].fx.some(f => f.id === 'salaryCut') && !h.S.pl[0].fx.some(f => f.id === 'salaryCut'), `${W} 20: Tiệt Lộ is reflected`);
      // the mirror survives a rent curse (tested in 15) and does not affect the holder's own attacks
      h = fresh({ picks: [['cankhon', 'phongtoa'], null, null, null] }); use(h, 0, { t: 'skill', id: 'cankhon' }); use(h, 0, PT(1)); ok(h.S.pl[1].fx.some(f => f.id === 'lock') && K.hasMark(h.S, 0, 'mirror'), `${W} 20: the holder's own attack is normal and keeps the mirror`);
      // a mirror does not make the seat a non-target for validity: the attack is accepted, the use is spent (Q3 only refuses a target that already carries the SAME mark)
      h = fresh(); use(h, 0, { t: 'skill', id: 'cankhon' }); h.G.turn = 1; ok(use(h, 1, PT(0)) && h.S.pl[1].used.phongtoa === 1, `${W} 20: the attacker's use is spent`); }
  }
}

// ═══ 3. seeded all-computer games with the S7 skills on: invariants ═══
const S7 = ['phongtoa', 'dieuthu', 'tauhoa', 'tietlo', 'bequan', 'cankhon'], MIX = ['kimdan', 'mailo', 'sucdia', 'songlong', 'hoathach', 'diavong', 'dihinh'];
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, REG = T.SKILLS, st = { games: 0, finished: 0, uses: {}, cards: 0, refl: 0 };
  const limit = { phongtoa: 1, dieuthu: 1, tauhoa: 1, tietlo: 1, bequan: 1, cankhon: 1 };
  const play = (seed, mode, n) => {
    const seats = botSeats(T, n), rng = makeRng(`s7/${board}/${seed}`);
    seats.forEach(x => { if (x) { const a = S7[Math.floor(rng.random('p') * S7.length)]; const pool = S7.concat(MIX).filter(id => id !== a && (mode === 'team' || !REG.byId[id].teamOnly)); x.skills = [a, pool[Math.floor(rng.random('p') * pool.length)]]; } });
    let refused = 0, prevTotal = null;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onReject: () => { refused++; }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
        if (x.outcome === 'effect' && x.what === 'recharge') { if (!(x.n >= 1)) fail(`${W} seed ${seed}: recharge step without n ${JSON.stringify(x)}`); continue; } // P1: a spent use came back (tests/tycoon_skills_recharge.js checks the timing)
        st.uses[x.id] = (st.uses[x.id] || 0) + 1;
        if (x.id === 'dieuthu') {
          if (x.outcome !== 'use' || !Number.isInteger(x.on) || x.on === x.s) fail(`${W} seed ${seed}: Diệu Thủ step ${JSON.stringify(x)}`);
          if (x.n > 0) { st.cards += x.n; if (x.reflected) st.refl++; if (typeof x.card !== 'string') fail(`${W} seed ${seed}: Diệu Thủ step without a card ${JSON.stringify(x)}`); }
        }
      }
      for (let s = 0; s < S.pl.length; s++) {
        if (G.pl[s] && G.pl[s].cash < 0) fail(`${W} seed ${seed}: negative cash of seat ${s}`);
        if (G.pl[s] && G.pl[s].hold.parity > 3) fail(`${W} seed ${seed}: parity cards above the cap`);
        for (const [id, m] of Object.entries(limit)) if (K.usesLeft(S, K.REGISTRY, s, id) < 0 || K.usesLeft(S, K.REGISTRY, s, id) > m) fail(`${W} seed ${seed}: ${id} has ${K.usesLeft(S, K.REGISTRY, s, id)} charges (stored 0..${m}; the used counter only counts uses, charges come back)`);
      }
      // cards are only moved between seats: the total of each type never grows by a theft (draws and uses change it, so only checked on commits that hold a Diệu Thủ step)
      if (ev.steps && ev.steps.some(x => x.k === 'skill' && x.id === 'dieuthu' && x.n > 0)) {
        const tot = G.pl.reduce((a, p) => a + (p ? p.hold.free + p.hold.half + p.hold.shield + p.hold.jail + p.hold.parity : 0), 0);
        if (prevTotal !== null && tot !== prevTotal && !ev.steps.some(x => x.k === 'hold' || x.k === 'dice' || x.k === 'useFree' || x.k === 'useHalf' || x.k === 'shield')) fail(`${W} seed ${seed}: a theft changed the total of cards`);
      }
      prevTotal = G.pl.reduce((a, p) => a + (p ? p.hold.free + p.hold.half + p.hold.shield + p.hold.jail + p.hold.parity : 0), 0);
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
  console.log(`${board}: ${st.games} games (${st.finished} finished), skill steps ${JSON.stringify(st.uses)}, cards moved ${st.cards} (${st.refl} reflected)`);
  ok(st.finished === st.games, `${W} every game finished`);
  ok(st.uses.phongtoa > 0 && st.uses.tietlo > 0 && st.uses.bequan > 0 && st.uses.dieuthu > 0, `${W} the games exercised the S7 skills`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
