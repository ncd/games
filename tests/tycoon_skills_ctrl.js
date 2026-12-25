// Điều Khiển (dieukhien, skill 27, ENG-7): the target cannot throw the dice by power; while the ctrl mark is armed the SERVER throws a plain random pair for him (whatever power the
// client sends), for params.turns of his throwing turns (every throw of such a turn, the extra roll after doubles included). It only locks the way of throwing: his skills still work after
// the throw. Targeting / Phản Đòn / Khiên follow the other single-foe attacks; the mark is public and ends with the last controlled turn or the bankruptcy.
//   node tests/tycoon_skills_ctrl.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three boards, Solo and Team)
// How a test tells "power honoured" from "power dropped": the dice stream is queued with the faces F; a plain throw takes two u8 draws = exactly F, a power throw takes one random() draw
// (the queued value is huge as a probability) and ends on [6, 6]. So every face pair used below is not [6, 6].
'use strict';
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };

// ── harness (same idea as tests/tycoon_skills_hot.js) ──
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
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: o.off ? false : true, noEv: true, mortOn: true, aucOn: true, loanOn: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const dk = (steps, outcome) => steps.filter(x => x.k === 'skill' && x.id === 'dieukhien' && (!outcome || x.outcome === outcome));
const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
const clean = h => { const G = h.G; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; if (G.roll) delete G.roll; };
// the seat on turn ends its turn (the rules' own nextTurn: end steps, turn start of the next seat); returns the steps
function endTurn(h) {
  const t = h.G.turn, n = h.log.length; clean(h); h.G.step = 'end';
  ok(use(h, t, { t: 'end' }), `end of the turn of seat ${t}`);
  return stepsFrom(h, n);
}
function turnTo(h, s) { const all = []; for (let k = 0; k < 12 && h.G.turn !== s; k++) all.push(...endTurn(h)); return all; }
// seat s (on turn, step roll / jail) throws with the faces d and the client power `power` (undefined: no power); returns the steps of that commit
function throwAs(h, s, d, power) {
  const n = h.log.length;
  faces(h, d);
  ok(use(h, s, power === undefined ? { t: 'roll' } : { t: 'roll', power }), `roll accepted for seat ${s}`);
  return stepsFrom(h, n);
}
const diceOf = steps => { const x = steps.find(y => y.k === 'dice'); return x ? x.d : null; };
const ctrlOf = (h, s) => h.S.pl[s].fx.find(f => f.id === 'ctrl') || null;
// seat 0 holds the skill and uses it on `on`; returns the use steps
function cast(h, on) {
  const n = h.log.length; h.G.turn = 0; h.G.step = 'roll'; clean(h);
  ok(use(h, 0, { t: 'skill', id: 'dieukhien', target: on }), `Điều Khiển on seat ${on} accepted`);
  return stepsFrom(h, n);
}
const PICKS = [['dieukhien', 'sucdia'], null, null];

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, P = T.SKILLS.byId.dieukhien.params;
  const setup = (o = {}) => mk(T, Object.assign({ n: 3, picks: PICKS }, o));

  // ── registry ──
  {
    const d = T.SKILLS.byId.dieukhien;
    eq([d.num, d.group, d.kind, d.limit.per, d.limit.n, d.target, d.window, d.tags, d.teamOnly], [27, 5, 'active', 'recharge', 1, 'foe', ['roll'], ['attack.single'], false], `${W} registry: number, group, active, recharge limit, foe, roll window, attack.single`);
    eq([P.turns, P.rechargeRounds, P.rechargeLate, P.lateRound, P.uses], [1, 12, 6, 20, 1], `${W} params: 1 turn, recharge 12 / 6 from round 20, 1 use (provisional)`);
    ok(!K.isHidden('dieukhien') && K.pool(T.SKILLS, 'solo').includes('dieukhien') && K.pool(T.SKILLS, 'team').includes('dieukhien'), `${W} not hidden: in both pools`);
    eq([K.pool(T.SKILLS, 'solo').length, K.pool(T.SKILLS, 'team').length], [22, 26], `${W} pools: 22 solo, 26 team`);
    ok(T.SKILLS_WIRED.includes('dieukhien'), `${W} wired`);
    eq(K.MARKS.ctrl, { max: 1 }, `${W} the ctrl mark: at most one per seat`);
  }

  // ── activation, the mark, the step stream ──
  {
    const h = setup(); const n = h.log.length;
    h.G.turn = 0; h.G.step = 'roll';
    const acts = T.legalActions(h.G, 0).filter(a => a.t === 'skill' && a.id === 'dieukhien').map(a => a.target).sort();
    eq(acts, [1, 2], `${W} legalActions: one action per foe (not me, not an empty seat)`);
    ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 0 }) !== null && T.skillWhy(h.G, 0, { id: 'dieukhien' }) !== null && T.skillWhy(h.G, 0, { id: 'dieukhien', target: 1, i: 3 }) !== null, `${W} no target / myself / extra operand are refused`);
    const st = cast(h, 1);
    eq(dk(st).map(x => [x.outcome, x.s, x.on, x.what, x.left]), [['use', 0, 1, 'ctrl', 1]], `${W} the use step { s: caster, on, what: 'ctrl', left: turns }`);
    eq(ctrlOf(h, 1), { id: 'ctrl', by: 0, left: 1, armed: false, thrown: false }, `${W} the public mark on the target`);
    ok(T.legalActions(h.G, 0).every(a => !(a.t === 'skill' && a.id === 'dieukhien')), `${W} no second use before the charge returns`);
    ok(h.metrics.some(e => e.id === 'dieukhien' && e.seat === 0 && e.kind === 'use'), `${W} telemetry: use`);
    // nothing changes for the others before his turn: the caster and the third seat still throw by power (the queued faces are not honoured: a power throw ends on [6, 6])
    h.G.turn = 0; h.G.step = 'roll';
    eq(diceOf(throwAs(h, 0, [2, 3], 1)), [6, 6], `${W} the caster still throws by power`);
    ok(!h.log.slice(n).flatMap(e => e.steps).some(x => x.what === 'server-roll'), `${W} no server-roll step for the caster`);
  }

  // ── the target's turn: every form of power is dropped ──
  for (const [label, power] of [['1', 1], ['0', 0], ['0.37', 0.37], ['2 (out of range)', 2], ['-1', -1], ['"1" (string)', '1'], ['NaN', NaN], ['null', null], ['true', true], ['none', undefined]]) {
    const h = setup(); cast(h, 1);
    const st0 = endTurn(h);
    ok(h.G.turn === 1 && ctrlOf(h, 1) && ctrlOf(h, 1).armed === true, `${W} [${label}] the mark is armed at the start of the target's turn`);
    ok(dk(st0).length === 0, `${W} [${label}] arming writes no step`);
    const st = throwAs(h, 1, [2, 3], power);
    eq(diceOf(st), [2, 3], `${W} [${label}] the server threw a plain pair: the power was dropped`);
    eq(dk(st, 'effect').map(x => [x.what, x.s, x.by, x.left]), [['server-roll', 1, 0, 1]], `${W} [${label}] one server-roll step { s: target, by: caster, left }`);
    ok(h.metrics.some(e => e.id === 'dieukhien' && e.seat === 0 && e.kind === 'trigger'), `${W} [${label}] telemetry: trigger for the caster`);
  }
  // an even / odd card still works on a controlled throw (it only fixes the parity, the pair stays plain)
  { const h = setup(); cast(h, 1); endTurn(h); h.G.pl[1].hold.parity = 1; faces(h, [2, 2]); const n = h.log.length; use(h, 1, { t: 'roll', par: 'even', power: 1 }); const st = stepsFrom(h, n);
    eq(diceOf(st), [2, 2], `${W} even card: plain pair with the right parity`); eq(dk(st, 'effect').length, 1, `${W} even card: still a server throw`); }

  // ── all throws of the turn: the extra roll after doubles ──
  {
    const h = setup(); cast(h, 1); endTurn(h);
    let st = throwAs(h, 1, [3, 3], 1);
    eq([diceOf(st), dk(st, 'effect').length], [[3, 3], 1], `${W} doubles: first throw plain`);
    ok(h.G.again === true && ctrlOf(h, 1) && ctrlOf(h, 1).left === 1 && ctrlOf(h, 1).thrown === true, `${W} doubles: the mark is still on (armed, thrown), one turn is not used up by a throw`);
    clean(h); h.G.step = 'roll'; h.G.turn = 1;
    st = throwAs(h, 1, [2, 5], 1);
    eq([diceOf(st), dk(st, 'effect').length], [[2, 5], 1], `${W} the extra roll after doubles is a server throw too`);
    eq(dk(endTurn(h), 'end').map(x => [x.s, x.what, x.why, x.by]), [[1, 'ctrl', 'turn', 0]], `${W} the mark ends with the turn: end step { what: 'ctrl', why: 'turn' }`);
    ok(ctrlOf(h, 1) === null, `${W} the mark is gone`);
    // the next turn of the target: power is honoured again
    turnTo(h, 1); eq(diceOf(throwAs(h, 1, [2, 3], 1)), [6, 6], `${W} the next turn: power is honoured again`);
  }

  // ── Côn Đảo: a controlled turn in jail is a server throw too (he was jailed after the mark) ──
  { const h = setup(); cast(h, 1); h.G.pl[1].jail = 1; endTurn(h);
    ok(h.G.step === 'jail' && ctrlOf(h, 1).armed === true, `${W} jail turn: step jail, mark armed`);
    const st = throwAs(h, 1, [2, 3], 1); eq([diceOf(st), dk(st, 'effect').length], [[2, 3], 1], `${W} the jail throw is a server throw`); }

  // ── turns = 2 (Lab candidate): two throwing turns, the mark waits between them ──
  {
    const T2 = load(board, { skills: { dieukhien: { params: { turns: 2 } } } }), h = mk(T2, { n: 3, picks: PICKS });
    const st = cast(h, 1);
    eq([dk(st)[0].left, ctrlOf(h, 1).left], [2, 2], `${W} turns=2: the mark carries left 2`);
    endTurn(h);
    let t = throwAs(h, 1, [2, 3], 1); eq([diceOf(t), dk(t, 'effect')[0].left], [[2, 3], 2], `${W} turns=2: first controlled turn`);
    t = endTurn(h);
    ok(ctrlOf(h, 1) && ctrlOf(h, 1).left === 1 && ctrlOf(h, 1).armed === false && dk(t, 'end').length === 0, `${W} turns=2: after the first turn left is 1, disarmed, no end step`);
    // seat 0 and 2 throw by power in between
    turnTo(h, 0); eq(diceOf(throwAs(h, 0, [2, 3], 1)), [6, 6], `${W} turns=2: the others still throw by power in between`);
    turnTo(h, 1);
    ok(ctrlOf(h, 1).armed === true, `${W} turns=2: armed again at his next turn`);
    t = throwAs(h, 1, [4, 3], 1); eq([diceOf(t), dk(t, 'effect')[0].left], [[4, 3], 1], `${W} turns=2: second controlled turn`);
    t = endTurn(h);
    eq(dk(t, 'end').map(x => [x.s, x.why]), [[1, 'turn']], `${W} turns=2: the mark ends after the second turn`);
    ok(ctrlOf(h, 1) === null, `${W} turns=2: gone`);
    turnTo(h, 1); eq(diceOf(throwAs(h, 1, [2, 3], 1)), [6, 6], `${W} turns=2: the third turn honours power`);
  }

  // ── a turn without a throw is not used up (replace-the-roll skill, frozen) ──
  {
    const h = setup({ picks: [['dieukhien', 'sucdia'], ['sucdia', 'thoikhong'], null] }); cast(h, 1); endTurn(h);
    clean(h); h.G.step = 'roll'; h.G.turn = 1; const n = h.log.length;
    ok(use(h, 1, { t: 'skill', id: 'sucdia', opt: 2 }), `${W} the target uses Đi Đường Tắt (no throw)`);
    ok(!stepsFrom(h, n).some(x => x.what === 'server-roll'), `${W} no throw, no server-roll step`);
    const t = endTurn(h);
    ok(ctrlOf(h, 1) && ctrlOf(h, 1).left === 1 && ctrlOf(h, 1).armed === false && dk(t, 'end').length === 0, `${W} a turn without a throw keeps the mark (left 1, disarmed)`);
    turnTo(h, 1); eq(diceOf(throwAs(h, 1, [2, 3], 1)), [2, 3], `${W} the next turn is controlled`);
  }
  // frozen (Đóng Băng is hidden but still in the engine): the frozen turn throws nothing and costs nothing
  { const h = setup({ picks: [['dieukhien', 'dinhthan'], null, null] }); cast(h, 1); K.addMark(h.S, 1, { id: 'freeze', by: 0, turn: 1, last: 1 });
    endTurn(h); ok(h.G.turn !== 1, `${W} frozen: his turn was skipped`);
    ok(ctrlOf(h, 1) && ctrlOf(h, 1).left === 1 && ctrlOf(h, 1).armed === false, `${W} frozen: the mark waits`);
    turnTo(h, 1); eq(diceOf(throwAs(h, 1, [2, 3], 1)), [2, 3], `${W} after the frozen turn: controlled`); }

  // ── his skills still work after the throw ──
  {
    const h = setup({ picks: [['dieukhien', 'sucdia'], ['thoikhong', 'thienco'], null] }); cast(h, 1); endTurn(h);
    throwAs(h, 1, [2, 3], 1);
    ok(h.G.step === 'dice' && h.G.roll && h.G.roll.power === null, `${W} the dice step opens and remembers no power`);
    eq(h.G.roll && h.G.roll.d, [2, 3], `${W} the dice step shows the server throw`);
    faces(h, [4, 2]); ok(use(h, 1, { t: 'skill', id: 'thoikhong' }), `${W} Đổi Vận works after a controlled throw`);
    eq(h.G.dice, [4, 2], `${W} the Đổi Vận reroll is a plain pair too`);
    ok(use(h, 1, { t: 'skill', id: 'thienco', opt: 1 }), `${W} Thần Xúc Xắc works after a controlled throw`);
  }

  // ── blocked / reflected ──
  {
    const h = setup(); K.addMark(h.S, 1, { id: 'shield', by: 1 });
    const st = cast(h, 1);
    eq(dk(st).map(x => [x.outcome, x.blocked, x.what]), [['use', 'shield', undefined]], `${W} Khiên: blocked 'shield', no what / left on the step`);
    ok(ctrlOf(h, 1) === null && !h.S.pl[1].fx.some(f => f.id === 'shield') && K.usesLeft(h.S, T.SKILLS, 0, 'dieukhien') === 0, `${W} Khiên: nothing placed, the shield and the use are spent`);
    ok(h.metrics.some(e => e.id === 'songlong' && e.kind === 'trigger') && h.metrics.some(e => e.id === 'dieukhien' && e.kind === 'blocked'), `${W} Khiên: telemetry`);
  }
  {
    const h = setup(); K.addMark(h.S, 1, { id: 'mirror', by: 1 });
    const st = cast(h, 1);
    eq(dk(st).map(x => [x.outcome, x.reflected, x.blocked, x.what, x.left]), [['use', true, 'mirror', 'ctrl', 1]], `${W} Phản Đòn: reflected, the mark lands on the caster`);
    eq([ctrlOf(h, 1), ctrlOf(h, 0)], [null, { id: 'ctrl', by: 1, left: 1, armed: false, thrown: false }], `${W} Phản Đòn: the caster carries the mark (by the target), the target nothing`);
    // the caster is mid-turn: this turn he still throws by power; the mark waits for his next turn
    h.G.turn = 0; h.G.step = 'roll'; clean(h);
    eq(diceOf(throwAs(h, 0, [2, 3], 1)), [6, 6], `${W} Phản Đòn: the caster's current turn is not controlled`);
    endTurn(h); turnTo(h, 0);
    eq(diceOf(throwAs(h, 0, [2, 3], 1)), [2, 3], `${W} Phản Đòn: his next turn is controlled`);
    ok(h.metrics.some(e => e.id === 'cankhon' && e.kind === 'trigger'), `${W} Phản Đòn: telemetry`);
  }

  // ── targets ──
  {
    const h = setup(); h.G.turn = 0; h.G.step = 'roll';
    // ENG-8 (2026-12-25): a target in Côn Đảo is valid only while cash > the exit fee (jailFeeOf); the Tourist pays 0, so only a broke Tourist is protected
    const why = t => T.skillWhy(h.G, 0, { id: 'dieukhien', target: t });
    h.G.pl[1].jail = 1; h.G.pl[1].cash = T.JAIL_FEE; ok(why(1) === 'target', `${W} a poor target in Côn Đảo (cash = fee) is refused`);
    h.G.pl[1].cash = 0; ok(why(1) === 'target', `${W} a broke target in Côn Đảo is refused`);
    h.G.pl[1].cash = T.JAIL_FEE + 1; ok(why(1) === null, `${W} a rich target in Côn Đảo (cash = fee + 1) is valid`);
    ok(T.legalActions(h.G, 0).some(a => a.t === 'skill' && a.id === 'dieukhien' && a.target === 1), `${W} the rich jailed target is listed in legalActions`);
    h.G.pl[1].cash = T.JAIL_FEE; ok(!T.legalActions(h.G, 0).some(a => a.t === 'skill' && a.id === 'dieukhien' && a.target === 1), `${W} the poor jailed target is not listed`);
    h.G.pl[1].cash = 2500;
    { const th = setup({ chars: { 1: 'tourist' } }); th.G.turn = 0; th.G.step = 'roll'; th.G.pl[1].jail = 1; th.G.pl[1].cash = 0;
      ok(T.skillWhy(th.G, 0, { id: 'dieukhien', target: 1 }) === 'target', `${W} a broke Tourist in Côn Đảo is refused (fee 0, cash 0)`);
      th.G.pl[1].cash = 1; ok(T.skillWhy(th.G, 0, { id: 'dieukhien', target: 1 }) === null, `${W} a Tourist with $1 in Côn Đảo is valid (his fee is 0)`); }
    h.G.pl[1].jail = 0; h.G.pl[1].out = true; ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 1 }) === 'target', `${W} a target that is out of the game is refused`);
    h.G.pl[1].out = false; ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 1 }) === null, `${W} a free foe is valid`);
    K.addMark(h.S, 1, { id: 'freeze', by: 2, turn: 1, last: 1 }); K.addMark(h.S, 1, { id: 'lock', by: 2, turn: 1, last: 1 });
    ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 1 }) === null, `${W} a frozen / locked foe is still valid`);
    K.addMark(h.S, 1, { id: 'ctrl', by: 2, left: 1, armed: false, thrown: false });
    ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 1 }) === 'marked', `${W} a target that is already controlled is refused ('marked'), nothing is spent`);
    h.G.turn = 0; h.G.step = 'roll'; ok(!use(h, 0, { t: 'skill', id: 'dieukhien', target: 1 }) && K.usesLeft(h.S, T.SKILLS, 0, 'dieukhien') === 1, `${W} the refused use changes nothing`);
    ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 2 }) === null, `${W} another foe is valid`);
    K.addMark(h.S, 0, { id: 'seal', by: 2, untilRound: 99 }); ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: 2 }) === 'sealed', `${W} a sealed caster cannot use it`);
  }
  if (T.NS >= 4) { // Team Mode: the teammate is not a foe
    const h = mk(T, { n: 4, mode: 'team', picks: [['dieukhien', 'tamhuu'], null, null, null] });
    const mate = [1, 2, 3].find(x => T.teamOf(h.G, x) === T.teamOf(h.G, 0)), foe = [1, 2, 3].find(x => T.teamOf(h.G, x) !== T.teamOf(h.G, 0));
    h.G.turn = 0; h.G.step = 'roll';
    ok(T.skillWhy(h.G, 0, { id: 'dieukhien', target: mate }) === 'target', `${W} Team: the teammate is refused`);
    const targets = T.legalActions(h.G, 0).filter(a => a.t === 'skill' && a.id === 'dieukhien').map(a => a.target).sort();
    eq(targets, [1, 2, 3].filter(x => T.teamOf(h.G, x) !== T.teamOf(h.G, 0)), `${W} Team: legalActions lists the foes only`);
    cast(h, foe); turnTo(h, foe);
    eq(diceOf(throwAs(h, foe, [2, 3], 1)), [2, 3], `${W} Team: a foe is controlled`);
    turnTo(h, mate); eq(diceOf(throwAs(h, mate, [2, 3], 1)), [6, 6], `${W} Team: the teammate was not touched`);
  }

  // ── Tàng Hình: an invisible target is still locked ──
  {
    const h = setup(); cast(h, 1); K.addMark(h.S, 1, { id: 'zen', by: 1, turn: 1, last: 1 });
    endTurn(h);
    ok(T.invisNow(h.G, 1), `${W} invisible: Tàng Hình is on during his turn`);
    const st = throwAs(h, 1, [2, 3], 1);
    eq([diceOf(st), dk(st, 'effect').length], [[2, 3], 1], `${W} invisible: Điều Khiển still locks the power`);
  }

  // ── bankruptcy and new game clear the mark ──
  {
    const h = setup(); cast(h, 1); endTurn(h);
    h.G.pl[1].cash = 0; h.G.step = 'debt'; h.G.debt = { amt: 99999, to: -1, why: 'tax' }; const n = h.log.length;
    ok(use(h, 1, { t: 'bankrupt' }), `${W} bankrupt accepted`);
    ok(h.G.pl[1].out && ctrlOf(h, 1) === null, `${W} bankruptcy removes the mark`);
    eq(dk(stepsFrom(h, n), 'end').map(x => [x.s, x.what, x.why]), [[1, 'ctrl', 'bankrupt']], `${W} bankruptcy: end step why 'bankrupt'`);
  }
  { const h = setup(); cast(h, 1); const steps = []; T.dropSeatEffects(h.G, 1, steps);
    ok(ctrlOf(h, 1) === null && dk(steps, 'end').length === 1, `${W} dropSeatEffects clears an unarmed mark too`);
    // a new game: the state is rebuilt, no mark
    const g2 = T.freshGame(h.G.seats.map(x => x && { type: x.type, name: x.name, char: null, skills: null }), 25, 'base', { skills: true, noEv: true });
    ok(g2.skills.pl.every(p => p.fx.length === 0), `${W} a new game starts without marks`); }

  // ── resync / serialization: the state survives JSON, the rules read the mark from it ──
  {
    const h = setup(); cast(h, 1); endTurn(h);
    const clone = JSON.parse(JSON.stringify(h.G)), h2 = { T, G: clone, S: clone.skills, rng: h.rng, log: [], metrics: [] };
    h2.ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => h2.log.push(ev) }); h2.ctl.setG(clone);
    eq(h2.S.pl[1].fx.find(f => f.id === 'ctrl'), { id: 'ctrl', by: 0, left: 1, armed: true, thrown: false }, `${W} the armed mark survives JSON`);
    eq(diceOf(throwAs(h2, 1, [2, 3], 1)), [2, 3], `${W} a resumed state still throws for the target`);
    ok(h2.S.pl[1].fx[0].thrown === true, `${W} the thrown flag is part of the state`);
  }

  // ── skills off: nothing changes (power is honoured, no key in the state) ──
  { const h = mk(T, { n: 3, off: true }); ok(!h.G.skills && !h.G.skillsOn, `${W} skills off: no G.skills`); h.G.turn = 1; h.G.step = 'roll'; eq(diceOf(throwAs(h, 1, [2, 3], 1)), [6, 6], `${W} skills off: power is honoured`); }

  // ── the computer rule: the foe who leads by net worth, once per recharge ──
  {
    const h = setup(); h.G.turn = 0; h.G.step = 'roll';
    h.G.pl[2].cash += 3000;
    const a = T.botSkillPick(h.G, 0);
    ok(a && a.id === 'dieukhien' && a.target === 2, `${W} computer: aims at the richest foe (${JSON.stringify(a)})`);
    cast(h, 2); h.G.turn = 0; h.G.step = 'roll';
    const b = T.botSkillPick(h.G, 0); ok(!b || b.id !== 'dieukhien', `${W} computer: once per recharge`);
  }
}

// ── the room path (engines/_tycoon_room.js): a { t: 'roll', power } message of the controlled seat is accepted (not rejected) and the server drops the power ──
{
  const rooms = { 'tycoon-hex': require('../engines/tycoon-hex.js'), tycoon: require('../engines/tycoon.js'), tycoon2: require('../engines/tycoon2.js') };
  for (const game of Object.keys(rooms)) {
    const W = `[room ${game}]`, T = game === 'tycoon-hex' ? require('../tycoon-hex/engine.js') : require('../tycoon2/engine.js').forMap(game === 'tycoon' ? 'square' : require('../tycoon2/maps.js').DEFAULT_MAP); // the room's default board
    const q = rngOf('ctrlroom/' + game); T.setRng(q);
    const timers = [], sent = new Map();
    const ctx = { code: 'x', send: (wc, p) => { (sent.get(wc) || sent.set(wc, []).get(wc)).push(p); }, bcast: () => {}, kick: () => {},
      setTimeout: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; }, clearTimeout: t => { if (t) t.live = false; } };
    const room = rooms[game].create(ctx);
    const state = wc => [...(sent.get(wc) || [])].reverse().find(x => x.t === 'state'), G = wc => state(wc).G;
    const join = (wc, dev, extra) => { room.onJoin(wc, { creator: sent.size === 0 }); room.onMsg(wc, Object.assign({ t: 'hello', cid: dev, name: 'P' + dev, char: null, color: null }, extra)); };
    const run = (pred, guard = 4000) => { while (guard-- > 0 && !pred()) { const live = timers.filter(t => t.live).sort((a, b) => a.ms - b.ms); if (!live.length) break; const t = live[0]; t.live = false; t.fn(); } return pred(); };
    join('a', 'devA', { cfg: { noEv: true, skillsOn: true } }); join('b', 'devB');
    const B = state('b').seat;
    room.onMsg('a', { t: 'picks', ids: ['dieukhien', 'sucdia'] }); room.onMsg('b', { t: 'picks', ids: ['thoikhong', 'thienco'] });
    room.onMsg('b', { t: 'ready', v: true });
    room.onMsg('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    ok(run(() => { const g = G('a'); return g.phase === 'play' && g.turn === 0 && g.step === 'roll' && !g.auc; }), `${W} the owner gets a turn`);
    const g0 = G('a');
    room.onMsg('a', { t: 'skill', id: 'dieukhien', target: B, seq: g0.seq });
    const mark = G('a').skills.pl[B].fx.find(f => f.id === 'ctrl');
    ok(!!mark && mark.by === 0 && mark.left === 1 && mark.armed === false, `${W} the mark is on the target in the broadcast state (public)`);
    ok(!!G('b').skills.pl[B].fx.find(f => f.id === 'ctrl'), `${W} the target sees it too`);
    // the owner finishes his turn, the computers play theirs, then the human target is on turn
    let guard = 80, g;
    while (guard-- > 0) {
      g = G('a');
      if (g.phase !== 'play' || (g.turn === B && g.step === 'roll' && !g.auc)) break;
      if (g.turn === 0 && !g.auc) {
        const m = { roll: { t: 'roll' }, jail: { t: 'roll' }, visit: { t: 'skip' }, end: { t: 'end' }, pick: { t: 'pickSkip' }, dice: { t: 'go', seq: g.seq }, spy: { t: 'spy', k: 0 }, casino: { t: 'casino', choice: 'even' }, debt: { t: 'bankrupt' } }[g.step];
        if (m) { room.onMsg('a', m); if (G('a').seq !== g.seq) continue; }
      }
      run(() => { const x = G('a'); return x.seq !== g.seq; }, 400);
      if (G('a').seq === g.seq) break;
    }
    ok(G('a').turn === B && G('a').step === 'roll', `${W} the target's turn came (turn ${G('a').turn}, step ${G('a').step})`);
    ok(G('b').skills.pl[B].fx.find(f => f.id === 'ctrl').armed === true, `${W} the mark is armed on his turn`);
    room.onMsg('b', { t: 'back' }); // the timers ran while the computers played: the human may have been marked away (AFK), which would make the built-in computer throw for him
    // his throw: faces [2, 3] queued; the message asks for the strongest throw
    q.queue.dice = [1, 2];
    const s0 = G('b').seq; room.onMsg('b', { t: 'roll', power: 1 });
    ok(G('b').seq > s0, `${W} the roll with a power is accepted by the room`);
    const r = G('b');
    ok(r.step === 'dice' && r.roll && JSON.stringify(r.roll.d) === '[2,3]' && r.roll.power === null, `${W} the server threw [2,3] for him and kept no power (step ${r.step}, roll ${JSON.stringify(r.roll)}, dice ${JSON.stringify(r.dice)}, turn ${r.turn}, B ${B})`);
    // a dice skill still works afterwards, through the room (his own skill)
    q.queue.dice = [3, 4];
    room.onMsg('b', { t: 'skill', id: 'thoikhong', seq: r.seq });
    ok(JSON.stringify(G('b').roll && G('b').roll.d) === '[4,5]', `${W} his Đổi Vận works after the controlled throw`);
  }
}

// ── texts, icon, names ──
{
  const Tx = require('../tycoon-skills/texts.js'), Ic = require('../tycoon-skills/icons.js'), t = Tx.get('dieukhien');
  ok(t.num === 27 && t.group === 5 && t.kind === 'active' && t.summary.length <= 90 && t.used.includes('turns') && t.used.includes('rechargeRounds'), 'texts: dieukhien entry (num, group, summary length, params interpolated)');
  ok(/12 vòng/.test(t.limits.join(' ')) && /6 vòng/.test(t.limits.join(' ')), 'texts: the recharge numbers come from the registry');
  const t2 = Tx.get('dieukhien', { params: { turns: 2, rechargeRounds: 10, rechargeLate: 5 } });
  ok(/2 lượt/.test(t2.effect) && /10 vòng/.test(t2.limits.join(' ')), 'texts: follow a candidate (turns 2, recharge 10 / 5)');
  ok(Ic.has('dieukhien') && Ic.groupOf('dieukhien') === 5 && /data-skill="dieukhien"/.test(Ic.svg('dieukhien')), 'icons: dieukhien in group 5');
}
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
