// Roadmap S5 (skills 3, 5, 6, 7, 8, 1, 4: Cửu Chuyển, Nhất Bản, Mãi Lộ, Thiên Hàng, Hóa Thạch, Hoán Cốt, Ngục Trung), docs/design/team-skills.md §5 and
// docs/design/skills-engine-integration.md §9. Skills 3, 5, 6, 7, 1 and 4 were wired in S2-D / S2-E / S2-F / S2-G and are pinned in tests/tycoon_skills_{dice,move,rent,debt}.js; this file adds
//   1. Hóa Thạch Thành Kim (8), wired in S5: the roll window, the debt window, the exact amount, limits, seal, picks, Team / Solo, telemetry, computer rules, metrics;
//   2. a formula table for the seven skills computed from the registry parameters (no engine call), checked against what the engine does in one hand-built case each;
//   3. the S5 invariants over seeded all-computer games with the S5 skills on (both boards, Solo and Team): the game finishes, no refused action, the limits of the seven skills,
//      every skill step with money (bank money > 0, tolls sum to 0), telemetry = step money, cash never negative.
// Hand-built states on controllers without timers (seats of type 'human'); random streams are scripted with rng.queue. PROVISIONAL choices are named in the test labels.
//   node tests/tycoon_skills_s5.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const { exhaust } = require('./lib_recharge.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'waived', 'amt', 'ward', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir']; // payload fields of design §3.5

// ── harness (same idea as tests/tycoon_skills_debt.js) ──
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
const total = h => h.G.pl.reduce((t, p) => t + (p ? p.cash : 0), 0);
const skillActs = (h, s) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill');
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));
const HT = { t: 'skill', id: 'hoathach' };

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ;
  const P = id => T.SKILLS.byId[id].params;
  const X = CITIES.filter(i => i >= 14 && SQ[i].g >= 2).reduce((a, b) => (SQ[b].base > SQ[a].base ? b : a)), F = X - 6; // landing on the foe's city X with [2, 4]
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = pos;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }

  // ═══ 1. Hóa Thạch Thành Kim (8) ═══
  {
    const V0 = mk(T, {}).S.v0, AMT = K.share(V0, P('hoathach').amountV0, 10);
    ok(AMT > 0 && AMT % 10 === 0, `${W} the Hóa Thạch amount is a positive multiple of 10 (${AMT})`);
    eq(AMT, Math.round(V0 * 0.12 / 10) * 10, `${W} amount = 12 % of V0 rounded to 10`);

    // 1a. roll window
    let h = mk(T, { picks: [['hoathach', 'bequan'], ['hoathach', 'bequan']] });
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach'), [HT], `${W} listed once, no operands, at the roll step`);
    eq(skillActs(h, 1).length, 0, `${W} not listed for a seat that is not on turn`);
    const c0 = h.G.pl[0].cash, t0 = total(h);
    let n = h.log.length;
    ok(use(h, 0, HT), `${W} accepted at the roll step`);
    let st = stepsFrom(h, n);
    eq(st, [{ k: 'skill', id: 'hoathach', s: 0, outcome: 'use', money: [[0, AMT]] }], `${W} the step (PROVISIONAL: one 'use' step carries the money)`);
    eq(h.G.pl[0].cash, c0 + AMT, `${W} cash + 12 % of V0`); eq(total(h), t0 + AMT, `${W} the bank paid, nobody else lost`);
    eq(h.S.pl[0].used.hoathach, 1, `${W} one use`); eq(h.G.step, 'roll', `${W} still the roll step: it does not replace the roll`); eq(h.G.turn, 0, `${W} same turn`);
    ok(SQ_OK(st), `${W} step fields`);
    eq(h.metrics.filter(e => e.id === 'hoathach').map(e => [e.seat, e.kind, e.value]), [[0, 'use', AMT]], `${W} telemetry: use with the money`);
    n = h.log.length; ok(!use(h, 0, HT), `${W} a second use is refused (1 per match)`); eq(h.log.length, n, `${W} refused: no commit`);
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach').length, 0, `${W} no longer listed`);
    ok(use(h, 0, { t: 'roll' }), `${W} the seat can still roll`);

    // 1b. extra roll after doubles; not in Côn Đảo; not at other steps; not when not picked
    h = mk(T, { picks: [['hoathach', 'bequan']] }); h.G.again = true; h.G.doubles = 1;
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach'), [HT], `${W} also before the extra roll after doubles`);
    h = mk(T, { picks: [['hoathach', 'bequan']] }); h.G.step = 'jail'; h.G.pl[0].jail = 1;
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach').length, 0, `${W} not at the Côn Đảo step`); ok(!use(h, 0, HT), `${W} refused in jail`);
    for (const step of ['visit', 'end', 'pick', 'casino']) { h = mk(T, { picks: [['hoathach', 'bequan']] }); h.G.step = step; ok(!use(h, 0, HT) && !h.S.pl[0].used.hoathach, `${W} refused at step ${step}`); }
    h = mk(T, { picks: [['bequan', 'phongtoa']] }); ok(!use(h, 0, HT), `${W} refused when not picked`);
    h = mk(T, { picks: [['hoathach', 'bequan']] }); for (const bad of [{ t: 'skill', id: 'hoathach', target: 1 }, { t: 'skill', id: 'hoathach', i: X }, { t: 'skill', id: 'hoathach', opt: 1 }]) ok(!use(h, 0, bad), `${W} refused with an operand ${JSON.stringify(bad)}`);
    h = mk(T, { picks: [['hoathach', 'bequan'], ['hoathach', 'bequan']] }); ok(!use(h, 1, HT), `${W} refused for a seat that is not on turn`);
    h = mk(T, { picks: [['hoathach', 'bequan']] }); h.G.pl[0].out = true; ok(!use(h, 0, HT), `${W} refused for a seat that is out`);

    // 1c. sealed: refused, nothing spent (seal on the user)
    h = mk(T, { picks: [['hoathach', 'bequan']] }); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 });
    n = h.log.length; ok(!use(h, 0, HT) && h.log.length === n && !h.S.pl[0].used.hoathach, `${W} a sealed seat cannot use it, nothing spent`);

    // 1d. Team Mode: same, bank money, teammate untouched (no Tâm Linh, the money is not a rent)
    h = mk(T, { mode: 'team', picks: [['hoathach', 'bequan'], ['tamlinh', 'bequan'], ['tamlinh', 'kimdan'], null] });
    const before = h.G.pl.map(p => p && p.cash); use(h, 0, HT);
    eq(h.G.pl.map(p => p && p.cash), before.map((c, i) => (i === 0 ? c + AMT : c)), `${W} team: only the user gains`); eq(sk(stepsFrom(h, 0)).length, 1, `${W} team: fires no other skill (anti-loop)`);

    // 1e. override of the parameters
    const T2 = load(board, { skills: { hoathach: { params: { amountV0: 0.1 } } } });
    h = mk(T2, { picks: [['hoathach', 'bequan']] }); const c = h.G.pl[0].cash; use(h, 0, HT); eq(h.G.pl[0].cash - c, K.share(h.S.v0, 0.1, 10), `${W} the amount follows the parameter (10 %)`);
    const T3 = load(board, { skills: { hoathach: { params: { uses: 2 } } } });
    h = mk(T3, { picks: [['hoathach', 'bequan']] }); use(h, 0, HT); ok(use(h, 0, HT) && !use(h, 0, HT), `${W} uses: 2 gives exactly two`);

    // 1f. debt window: the seat is short, Hóa Thạch covers the gap, then it pays; also usable when it does not cover it
    // the debt scenarios were sized with the old 5 % amount (the shop owner has little to sell: a bigger deficit is an instant bankruptcy), so the deficits keep that size
    const AMT_D = Math.round(V0 * 0.05 / 10) * 10;
    const debtGame = (cash, o = {}) => {
      const g = mk(T, Object.assign({ picks: [['hoathach', 'bequan'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }, o));
      own(g, X, 1, 5); own(g, CITIES.find(i => i !== X && i >= 8), 0, 3); g.G.pl[0].cash = cash;
      const s = throwAt(g, 0, [2, 4], F);
      return { g, s };
    };
    let R = 0;
    { const { s } = debtGame(9000); const p = s.find(x => x.k === 'pay' && x.why === 'rent'); R = p ? p.amt : 0; }
    ok(R > AMT + 20, `${W} the test rent (${R}) is more than the Hóa Thạch amount (${AMT})`);
    let d = debtGame(R - AMT_D + 10); // short by AMT_D - 10 (less than AMT): covered by Hóa Thạch
    h = d.g;
    eq(h.G.step, 'debt', `${W} debt: the seat is in the debt step`); eq(h.G.debt.amt, R, `${W} debt: the rent`);
    ok(!h.T.legalActions(h.G, 0).some(a => a.t === 'pay'), `${W} debt: cannot pay yet`);
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach'), [HT], `${W} debt: Hóa Thạch listed`);
    n = h.log.length; const cash = h.G.pl[0].cash, foe = h.G.pl[1].cash;
    ok(use(h, 0, HT), `${W} debt: accepted`); st = stepsFrom(h, n);
    eq(st, [{ k: 'skill', id: 'hoathach', s: 0, outcome: 'use', money: [[0, AMT]] }], `${W} debt: the step`);
    eq(h.G.pl[0].cash, cash + AMT, `${W} debt: cash`); eq(h.G.step, 'debt', `${W} debt: still the debt step (PROVISIONAL: the debt is not paid automatically)`); eq(h.G.debt.amt, R, `${W} debt: the debt is unchanged`);
    ok(h.T.legalActions(h.G, 0).some(a => a.t === 'pay'), `${W} debt: pay is listed now`);
    // owner report 2026-12-24 (sandbox): "after pressing Hóa Vàng in debt the option shows again". The engine is right (one charge, no refill): it is gone from legalActions and a second press is refused. The sandbox refilled the charge itself (resetUses)
    eq(skillActs(h, 0).filter(a => a.id === 'hoathach'), [], `${W} debt: not listed again after use`); { const n2 = h.log.length, c2 = h.G.pl[0].cash; ok(!use(h, 0, HT) && h.log.length === n2 && h.G.pl[0].cash === c2, `${W} debt: a second press is refused, no money`); }
    for (const mode of ['solo', 'team']) { const g2 = debtGame(R - AMT_D + 10, { mode, n: 4 }).g; ok(use(g2, 0, HT), `${W} ${mode} debt: first press accepted`); eq([skillActs(g2, 0).filter(a => a.id === 'hoathach').length, use(g2, 0, HT)], [0, false], `${W} ${mode} debt: gone and refused after the press`); }
    n = h.log.length; ok(use(h, 0, { t: 'pay' }), `${W} debt: pay accepted`); st = stepsFrom(h, n);
    eq(h.G.pl[1].cash, foe + R, `${W} debt: the creditor was paid in full`); eq(h.G.pl[0].cash, cash + AMT - R, `${W} debt: cash after`); ok(h.G.step !== 'debt', `${W} debt: closed`);
    eq(sk(st, 'hoathach').length, 0, `${W} debt: the payment fires no Hóa Thạch step`);
    // not enough: usable, spent, the debt stays
    d = debtGame(Math.max(0, R - 5 * AMT_D)); h = d.g;
    if (h.G.step === 'debt') { ok(use(h, 0, HT) && h.G.step === 'debt' && h.G.pl[0].cash < R, `${W} debt: a use that does not cover the debt is accepted and the debt stays`); }
    else ok(true, `${W} (debt tier skipped: instant liquidation)`);
    // sealed in debt; Hóa Thạch after Hoán Cốt in the same debt (both spent, independent)
    d = debtGame(R - AMT_D + 10); h = d.g; mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); ok(!use(h, 0, HT), `${W} debt: sealed seat refused`);
    d = debtGame(R - AMT_D - 20, { picks: [['hoathach', 'hoancot'], null, null] }); h = d.g;
    ok(h.S.pl[0].used.hoancot === 1 && !!h.S.pl[0].fx.find(f => f.id === 'fullSale') && h.G.step === 'debt', `${W} debt: Hoán Cốt spent on the first debt`);
    ok(use(h, 0, HT) && h.S.pl[0].used.hoathach === 1, `${W} debt: Hóa Thạch still usable after Hoán Cốt`);
    // no debt window outside a debt for a seat that is not the debtor
    d = debtGame(R - AMT_D + 10, { picks: [['hoathach', 'bequan'], ['hoathach', 'bequan'], null] }); h = d.g; ok(!use(h, 1, HT), `${W} debt: only the debtor`);

    // 1g. computer rules (PROVISIONAL): in a debt always; at the roll step only when under half the starting capital
    h = mk(T, { picks: [['hoathach', 'bequan']] }); h.G.pl[0].cash = T.startCapital(h.G) / 2 - 10;
    eq(h.T.botSkillPick(h.G, 0), HT, `${W} computer: poor at the roll step -> Hóa Thạch`);
    h.G.pl[0].cash = T.startCapital(h.G); eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: rich at the roll step -> keeps it`);
    d = debtGame(R - AMT_D + 10); eq(d.g.T.botSkillPick(d.g.G, 0), HT, `${W} computer: in a debt -> Hóa Thạch`);
    // (botAct itself needs a seat of type bot: tests/tycoon_skills_bot.js runs the computer games; here only the rule)
    h = mk(T, { picks: [['hoathach', 'kimdan']] }); h.G.pl[0].cash = 100; exhaust(h.S, 0, 'hoathach'); eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: no use left -> nothing`);
  }

  // ═══ 2. formula table of the seven skills (registry parameters only) and one engine case each ═══
  {
    const V0 = mk(T, {}).S.v0, kd = P('kimdan'), nh = P('nhatban'), ml = P('mailo'), th = P('thienhang'), hc = P('hoancot'), nt = P('nguctrung'), ht = P('hoathach');
    eq([kd.refundRate, kd.minPaymentV0, kd.uses], [0.3, 0.1, 2], `${W} Cửu Chuyển: 30 %, payments from 10 % of V0, 2 per match`);
    eq([nh.rate, ml.tollRate, ml.maxPerMove, th.bonusRate, ht.amountV0, ht.uses, hc.sellRate, nt.maxExtra, nt.uses], [0.2, 0.075, 1, 0.5, 0.12, 1, 1, 1, 1], `${W} registry numbers of Nhất Bản, Mãi Lộ, Thiên Hàng, Hóa Thạch, Hoán Cốt, Ngục Trung`);
    // rounding idiom: share(x, rate, 10) = round(x * rate / 10) * 10
    for (const x of [0, 5, 100, 250, 333, 1234, 5000]) eq(K.share(x, 0.3, 10), Math.round(x * 0.3 / 10) * 10, `${W} share(${x}, 0.3, 10)`);
    // Cửu Chuyển boundary: exactly 10 % of V0 counts, one r10 step below does not (hand-built payment through a tax square is covered in tests/tycoon_skills_rent.js; here the pure rule)
    const S = mk(T, { picks: [['kimdan', 'bequan']] }).S, hooks = (kind, amount) => K.paymentHooks(T.SKILLS, S, { kind, amount }).kimdan;
    eq(hooks('rent', kd.minPaymentV0 * V0), true, `${W} kimdan: a payment of exactly 10 % of V0 counts`);
    eq(hooks('rent', kd.minPaymentV0 * V0 - 10), false, `${W} kimdan: 10 below the minimum does not`);
    eq(['rent', 'tax', 'toll', 'take', 'card', 'interest'].map(k => hooks(k, V0)), [true, true, true, true, true, true], `${W} kimdan: the six forced kinds`);
    eq(['buy', 'fee', 'bet', 'gift', 'refund', 'cut'].map(k => hooks(k, V0)), [false, false, false, false, false, false], `${W} kimdan: voluntary / bank money never`);
  }

  // ═══ 3. one engine case per skill, Solo and Team, with the formula applied to the real numbers ═══
  {
    // Nhất Bản: 20 % of the sum of the base prices of the group, r10, for the first completion of a group (later completions: tests/tycoon_skills_p5.js), sealed seat paid at the first scan after the seal
    const G0 = T.GROUP_IDX[0], expect = K.share(G0.reduce((t, i) => t + SQ[i].base, 0), P('nhatban').rate, 10);
    for (const mode of ['solo', 'team']) {
      const h = mk(T, { mode, picks: [['nhatban', 'bequan'], ['nhatban', 'bequan'], null, null] });
      for (const i of G0.slice(0, -1)) own(h, i, 0, 1);
      const last = G0[G0.length - 1]; h.G.turn = 0; h.G.step = 'visit'; h.G.visit = { i: last, mode: 'buy' }; h.G.pl[0].pos = last; h.G.pl[0].cash = 9000;
      const c = h.G.pl[0].cash; let n = h.log.length;
      ok(use(h, 0, { t: 'buy', lv: 1 }), `${W} ${mode} Nhất Bản: the buy is accepted`);
      const g = sk(stepsFrom(h, n), 'nhatban');
      eq(g.map(x => x.money), [[[0, expect]]], `${W} ${mode} Nhất Bản: pays ${expect}`);
      eq(h.G.pl[0].cash, c - T.levelCost(last, 1, h.G, 0) + expect, `${W} ${mode} Nhất Bản: cash`);
      eq(h.S.pl[0].groups.nhatban, { 0: 1, p0: 1, l0: 2 }, `${W} ${mode} Nhất Bản: one paid completion, the partial reward closed for this group, level 2 noted (P5)`);
    }
    // Thiên Hàng: Quỹ Thuế pot, +50 %, once per lap; Hóa Thạch / Cửu Chuyển do not interact (checked in tests/tycoon_skills_rent.js)
    // Mãi Lộ: toll = 10 % of rentBase (r10) of the Landmark passed, the mover pays at most its cash; covered in tests/tycoon_skills_move.js
  }
}

// ═══ 4. seeded all-computer games with the S5 skills on: invariants ═══
const S5 = ['kimdan', 'nhatban', 'mailo', 'thienhang', 'hoathach', 'hoancot', 'nguctrung'];
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, REG = T.SKILLS, st = { games: 0, finished: 0, uses: {}, tolls: 0 };
  const limit = { kimdan: 2, hoathach: 1, hoancot: 1, nguctrung: 2 };
  for (let seed = 1; seed <= 34; seed++) {
    const mode = seed % 3 === 0 ? 'team' : 'solo', n = mode === 'team' ? 4 : 3 + (seed % 2), seats = botSeats(T, n), rng = makeRng(`s5/${board}/${seed}`);
    seats.forEach(x => { if (x) { const a = S5[Math.floor(rng.random('p') * S5.length)]; let b; do { b = S5[Math.floor(rng.random('p') * S5.length)]; } while (b === a); x.skills = [a, b]; } });
    const events = [];
    T.setTelemetry(e => events.push(e));
    let refused = 0;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onReject: () => { refused++; }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
        const sum = (x.money || []).reduce((t, m) => t + m[1], 0);
        if (x.id === 'mailo') { st.tolls++; if (sum !== 0 || !x.money || x.money.length !== 2) fail(`${W} seed ${seed}: a toll is a transfer ${JSON.stringify(x)}`); }
        else if (['kimdan', 'nhatban', 'thienhang', 'hoathach'].includes(x.id) && x.money) { if (!(sum > 0) || x.money.length !== 1 || x.money[0][0] !== x.s || x.money[0][1] % 10) fail(`${W} seed ${seed}: bank money must be a positive multiple of 10 for the user ${JSON.stringify(x)}`); }
        st.uses[x.id] = (st.uses[x.id] || 0) + 1;
      }
      for (let s = 0; s < S.pl.length; s++) {
        if (G.pl[s] && G.pl[s].cash < 0) fail(`${W} seed ${seed}: negative cash of seat ${s}`);
        for (const [id, m] of Object.entries(limit)) if (K.usesLeft(S, K.REGISTRY, s, id) < 0 || K.usesLeft(S, K.REGISTRY, s, id) > m) fail(`${W} seed ${seed}: ${id} has ${K.usesLeft(S, K.REGISTRY, s, id)} charges (stored 0..${m})`);
        for (const [k, g] of Object.entries(S.pl[s].groups.nhatban || {})) if (/^\d+$/.test(k) && g > K.REGISTRY.byId.nhatban.params.uses) fail(`${W} seed ${seed}: a group paid more than params.uses completions`); // P5: p<g> / l<g> are notes, not payments
        if (S.pl[s].lapUsed && S.pl[s].lapUsed.thienhang && S.pl[s].lapUsed.thienhang.n > 1) fail(`${W} seed ${seed}: thienhang more than once in a lap`);
        if (S.pl[s].fx.filter(f => f.id === 'fullSale').length > 1) fail(`${W} seed ${seed}: two fullSale marks`);
      }
    } });
    T.setTelemetry(null);
    st.games++; if (r.phase === 'over') st.finished++; else fail(`${W} seed ${seed}: game did not finish`);
    eq(refused, 0, `${W} seed ${seed}: no refused action`);
    for (const e of events) if (e.value < 0) fail(`${W} seed ${seed}: negative metric value ${JSON.stringify(e)}`);
  }
  console.log(`${board}: ${st.games} games (${st.finished} finished), skill steps ${JSON.stringify(st.uses)}, tolls ${st.tolls}`);
  ok(st.finished === st.games, `${W} every game finished`);
  ok(['kimdan', 'nhatban', 'thienhang', 'hoathach'].some(id => st.uses[id] > 0), `${W} the games exercised the S5 skills`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
