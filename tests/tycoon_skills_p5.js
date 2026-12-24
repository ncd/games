// P5 (owner request 2026-12-24): trigger redesign of three rare passives, docs/design/skills-engine-integration.md §9.13.
//   Lộc Trời (thienhang): a SECOND trigger, the salary of every pass over Start (params.startRate of the net salary, no use limit of its own); the card bonus is unchanged.
//   Sưu Tầm Sinh Lời (nhatban): pays when a LEVEL of a colour group is reached: one city short in a group of three or more (params.partialRate, once per group and match),
//     the whole group (params.rate the first time, params.laterRate for every later completion, params.uses completions per group), with no cooldown (owner decision).
//   Cướp Đường (nguctrung): usable on ANY double (the dice step tests are in tests/tycoon_skills_dice.js section 4; here the cross-board fuzz and the computer).
// Hand-built states on controllers without timers; random streams scripted with rng.queue (same harness as tests/tycoon_skills_rent.js).
//   node tests/tycoon_skills_p5.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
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
  const log = [], aucTimers = [];
  const ctl = T.createController({ setTimeout: (fn, ms) => { if (ms === T.AUC_MS + 300) aucTimers.push(fn); return 0; }, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [], aucTimers };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome !== 'blocked' && (!id || x.id === id)); // blocked / locked steps (a sealed passive that did not fire) are checked with the `lk` helper below
const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
// seat s (first roll, not in jail) at square `pos` throws the faces d; returns the steps of that commit
function throwAt(h, s, d, pos) {
  const { G } = h, n = h.log.length;
  bind(h);
  G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.roll && delete G.roll; G.party = null; G.partyGo = false;
  G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = ((pos % h.T.N) + h.T.N) % h.T.N;
  faces(h, d);
  h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
// the visit step of seat s on square i (the buy / skip menu), as in tests/tycoon_skills_rent.js
const visit = (h, s, i, mode) => { h.G.turn = s; h.G.step = 'visit'; h.G.visit = { i, mode }; h.G.pl[s].pos = i; };

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, N = T.N, SQ = T.SQ, REG = T.SKILLS;
  const P = id => REG.byId[id].params;

  // ═══ 1. Lộc Trời: the salary trigger ═══
  {
    const tc = (o = {}) => mk(T, Object.assign({ picks: [['thienhang', 'bequan'], ['thienhang', 'kimdan'], null] }, o));
    const bonusOf = st => sk(st, 'thienhang').filter(x => x.what === 'start');
    // passing Start: the move step carries the salary, the bonus is its own skill step right after
    let h = tc(); h.G.pl[0].cash = 1000; let st = throwAt(h, 0, [1, 2], N - 3); // 3 squares from Start: lands on Start itself
    const mv = st.find(x => x.k === 'move');
    ok(mv && mv.passGo && mv.salary === T.SALARY, `${W} the move passed Start with the salary ${T.SALARY} (${JSON.stringify(mv)})`);
    const want = K.share(T.SALARY, P('thienhang').startRate, 10);
    eq(bonusOf(st), [{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'start', src: 'start', base: T.SALARY, bonus: want, money: [[0, want]] }], `${W} one start bonus of startRate x salary (${want})`);
    ok(want > 0 && st.indexOf(bonusOf(st)[0]) > st.indexOf(mv), `${W} the bonus step follows the move step`);
    eq(h.G.pl[0].cash, 1000 + T.SALARY + want, `${W} cash: salary + bonus (the landing on Start costs nothing)`);
    ok(h.metrics.some(e => e.id === 'thienhang' && e.seat === 0 && e.kind === 'trigger' && e.value === want), `${W} telemetry: a trigger worth ${want}`);
    // no use limit of its own: the lap use of the CARD bonus is untouched, and every pass pays
    ok(!h.S.pl[0].lapUsed.thienhang && !h.S.pl[0].used.thienhang && K.canUse(h.S, REG, 0, 'thienhang'), `${W} the start bonus spends no use (the card bonus of this lap is still free)`);
    st = throwAt(h, 0, [3, 3], N - 6); // a second pass: no limit
    eq(bonusOf(st).length, 1, `${W} a second pass pays again`);
    // not passing Start: nothing
    h = tc(); st = throwAt(h, 0, [1, 2], 5);
    eq(sk(st, 'thienhang').length, 0, `${W} a move that does not reach Start pays nothing`);
    // only the holder is paid, and a seat without the skill gets none
    h = tc({ picks: [null, ['thienhang', 'bequan'], null] }); st = throwAt(h, 0, [1, 2], N - 3);
    eq(sk(st, 'thienhang').length, 0, `${W} a seat that did not pick Lộc Trời passes Start without a bonus`);
    h = tc(); st = throwAt(h, 1, [1, 2], N - 3); eq(bonusOf(st).map(x => x.s), [1], `${W} the other holder is paid for its own pass`);
    // the bonus is on the NET salary: Siêu MC multiplies it, Tiệt Lộ takes its cut first
    h = tc({ chars: { 0: 'mc' } }); st = throwAt(h, 0, [1, 2], N - 3);
    const mc = st.find(x => x.k === 'move').salary;
    eq(bonusOf(st).map(x => x.money[0][1]), [K.share(mc, P('thienhang').startRate, 10)], `${W} Siêu MC: the bonus follows the salary ${mc}`);
    ok(mc > T.SALARY, `${W} Siêu MC salary is higher (${mc})`);
    h = tc(); mark(h, 0, { id: 'salaryCut', by: 1, rate: 0.5 }); st = throwAt(h, 0, [1, 2], N - 3);
    const net = st.find(x => x.k === 'move').salary;
    ok(net < T.SALARY, `${W} Tiệt Lộ cut the salary to ${net}`);
    eq(bonusOf(st).map(x => x.money[0][1]), [K.share(net, P('thienhang').startRate, 10)], `${W} Tiệt Lộ: the bonus is on the net salary ${net}, not on ${T.SALARY}`);
    // a payment hook never fires on it: Cửu Chuyển of the same seat refunds nothing (the bonus is not a forced payment), and no Tâm Linh share
    h = mk(load(board, { skills: { kimdan: { params: { minPaymentV0: 0 } } } }), { picks: [['thienhang', 'kimdan'], null, null] }); st = throwAt(h, 0, [1, 2], N - 3);
    eq(sk(st).map(x => x.id), ['thienhang'], `${W} the start bonus fires no payment hook (only Lộc Trời appears: ${JSON.stringify(sk(st).map(x => x.id))})`);
    // salary that never happens: a jump to Start (Di Hình / Hội Quân / flight) is a move without salary
    h = tc(); h.G.turn = 0; h.G.step = 'roll'; bind(h); const sj = []; h.G.pl[0].pos = N - 4; h.ctl.jumpTo(0, 0, sj);
    ok(!sj.some(x => x.k === 'skill') && !sj.some(x => x.salary), `${W} a jump onto Start gives no salary and no bonus (${JSON.stringify(sj.map(x => x.k))})`);
    // params: startRate flows, 0 switches it off
    const hi = mk(load(board, { skills: { thienhang: { params: { startRate: 0.5 } } } }), { picks: [['thienhang', 'bequan'], null, null] }); st = throwAt(hi, 0, [1, 2], N - 3);
    eq(bonusOf(st).map(x => x.money[0][1]), [K.share(T.SALARY, 0.5, 10)], `${W} startRate 0.5 pays half the salary`);
    const off = mk(load(board, { skills: { thienhang: { params: { startRate: 0 } } } }), { picks: [['thienhang', 'bequan'], null, null] }); st = throwAt(off, 0, [1, 2], N - 3);
    eq(sk(st).length, 0, `${W} startRate 0: no step, no cash`);
    // a sealed seat: the seal of a lap-limited seal ends WITH this pass of Start (tickLap), so the pass is paid; a seal that outlives the pass pays nothing
    h = tc(); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); st = throwAt(h, 0, [1, 2], N - 3);
    eq(bonusOf(st).length, 1, `${W} OPEN POINT: a seal ends with the pass of Start, so that very pass is paid (a seal is lap-bound)`);
    h = tc(); st = throwAt(h, 0, [1, 2], N - 3); eq(bonusOf(st).length, 1, `${W} control: unsealed pays`);
  }

  // ═══ 2. Sưu Tầm Sinh Lời: partial group, first completion, later completions ═══
  {
    const GI = g => T.GROUP_IDX[g], TOT = g => GI(g).reduce((t, i) => t + SQ[i].base, 0);
    const g3 = T.GROUP_IDX.findIndex(g => g.length >= 3), g2 = T.GROUP_IDX.findIndex(g => g.length === 2); // g2 is -1 on the hex board (every group has 3 cities)
    const nb = (o = {}) => mk(o.T || T, Object.assign({ picks: [['nhatban', 'bequan'], ['nhatban', 'bequan'], null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }, o));
    const nbSteps = h => sk(h.log.flatMap(e => e.steps), 'nhatban');
    const give = (h, s, g, n) => GI(g).slice(0, n).forEach(i => own(h, i, s, 1));
    const p = P('nhatban'), what = h => nbSteps(h).map(x => x.what + ':' + x.money[0][1]);
    // a scan runs at the end of any action that goes through finish(): a plain skip at a visit is enough
    const scan = (h, s) => { visit(h, s, GI(g3)[0], 'buy'); use(h, s, { t: 'skip' }); };
    ok(g3 >= 0, `${W} a group of three exists`);
    // one city short pays the partial reward, once
    let h = nb(); h.G.pl[0].cash = 3000; give(h, 0, g3, GI(g3).length - 1); scan(h, 0);
    eq(what(h), ['partial:' + K.share(TOT(g3), p.partialRate, 10)], `${W} one city short pays partialRate of the group total`);
    scan(h, 0); eq(nbSteps(h).length, 1, `${W} the partial reward is not paid again while the group stays as it is`);
    ok(h.metrics.some(e => e.id === 'nhatban' && e.kind === 'trigger' && e.value === K.share(TOT(g3), p.partialRate, 10)), `${W} telemetry`);
    // completing: the first completion pays the full rate, and the partial reward is never paid again for this group
    const last = GI(g3)[GI(g3).length - 1]; h.G.pl[0].cash = 3000; visit(h, 0, last, 'buy'); const n0 = h.log.length;
    ok(use(h, 0, { t: 'buy', lv: 1 }), `${W} bought the last city`);
    eq(sk(stepsFrom(h, n0), 'nhatban').map(x => x.what + ':' + x.money[0][1]), ['group:' + K.share(TOT(g3), p.rate, 10)], `${W} the first completion pays rate`);
    eq(h.S.pl[0].groups.nhatban[String(g3)], 1, `${W} one completion counted`);
    // lose the partial level and win it back: no second partial reward (and no completion)
    h = nb(); give(h, 0, g3, GI(g3).length - 1); scan(h, 0); own(h, GI(g3)[0], -1); scan(h, 0); own(h, GI(g3)[0], 0); scan(h, 0);
    eq(nbSteps(h).length, 1, `${W} a partial group lost and won back pays the partial reward only once per match (${JSON.stringify(what(h))})`);
    // a seat that goes straight from nothing to the whole group is paid the completion only
    h = nb(); give(h, 0, g3, GI(g3).length); scan(h, 0);
    eq(what(h), ['group:' + K.share(TOT(g3), p.rate, 10)], `${W} 0 -> whole group: the completion only (${JSON.stringify(what(h))})`);
    // later completions: lost (a real sale at a visit) and won again pays laterRate, up to params.uses completions, no cooldown between them
    h = nb(); give(h, 0, g3, GI(g3).length); scan(h, 0);
    const paid = [];
    for (let k = 0; k < p.uses + 2; k++) {
      own(h, GI(g3)[0], -1); scan(h, 0); // the loss is noted by the commit
      own(h, GI(g3)[0], 0); const n = h.log.length; scan(h, 0); paid.push(sk(stepsFrom(h, n), 'nhatban').map(x => x.what + ':' + x.money[0][1]).join());
    }
    const later = 'again:' + K.share(TOT(g3), p.laterRate, 10);
    eq(paid, Array.from({ length: p.uses + 2 }, (_, k) => (k < p.uses - 1 ? later : '')), `${W} completions 2..uses pay laterRate (${later}) at once after each loss, none after params.uses = ${p.uses}`);
    ok(p.laterRate > 0 && p.laterRate < p.rate, `${W} the later rate is positive and smaller than the first (${p.laterRate} < ${p.rate})`);
    // the partial level lost by a foe: seat 1 takes a city from seat 0 -> seat 0 drops a level (no payment), seat 1 may reach its own level
    h = nb(); give(h, 0, g3, GI(g3).length - 1); give(h, 1, g3, 0); scan(h, 0);
    const mine = GI(g3)[0]; own(h, mine, 1); scan(h, 1); // seat 1 now holds one city of the group: nothing for it
    eq(nbSteps(h).filter(x => x.s === 1).length, 0, `${W} a single city is no level`);
    // seat 1 takes over a second city: if the group has three cities, seat 1 holds 2 and seat 0 holds 1: still no level for either
    if (GI(g3).length >= 3) {
      own(h, GI(g3)[1], 1); scan(h, 1); eq(nbSteps(h).filter(x => x.s === 1).length, GI(g3).length === 3 ? 1 : 0, `${W} seat 1 reaches its own partial level after taking cities (${GI(g3).length} cities)`);
    }
    // the partial reward is each seat's own: both holders of the skill reach a level of two different groups
    h = nb(); const gA = g3, gB = T.GROUP_IDX.findIndex((g, k) => k !== g3 && g.length >= 3);
    if (gB >= 0) { give(h, 0, gA, GI(gA).length - 1); give(h, 1, gB, GI(gB).length - 1); scan(h, 0); eq(nbSteps(h).map(x => x.s + ':' + x.n).sort(), ['0:' + gA, '1:' + gB].sort(), `${W} each holder is paid its own partial level`); }
    // groups of two have no partial level (square board)
    if (g2 >= 0) { h = nb(); give(h, 0, g2, 1); scan(h, 0); eq(nbSteps(h).length, 0, `${W} a group of two pays nothing for one city`); h = nb(); give(h, 0, g2, 2); scan(h, 0); eq(what(h), ['group:' + K.share(TOT(g2), p.rate, 10)], `${W} a group of two pays the completion`); }
    // a foe's takeover: the seat that completes is paid, the seat that loses a level is not and can win it back
    h = nb(); give(h, 0, g3, GI(g3).length - 1); scan(h, 0); const stolen = GI(g3)[0]; own(h, stolen, 1);
    h.G.pl[1].cash = 3000; give(h, 1, g3, 0); // seat 1 now owns `stolen` only; give seat 0 back a state with a level lost
    scan(h, 1); own(h, stolen, 0); scan(h, 0);
    eq(nbSteps(h).filter(x => x.s === 0).map(x => x.what), ['partial'], `${W} a partial level lost to a foe and won back pays no second partial reward`);
    // sealed: a level reached under a seal is paid at the first scan after it, if still held
    h = nb(); give(h, 0, g3, GI(g3).length - 1); mark(h, 0, { id: 'seal', by: 1, untilRound: 99 }); scan(h, 0);
    eq(nbSteps(h).length, 0, `${W} sealed: the partial reward waits`);
    h.S.pl[0].fx = []; scan(h, 0); eq(what(h), ['partial:' + K.share(TOT(g3), p.partialRate, 10)], `${W} after the seal: paid at the first scan`);
    // Team mode: cities of a teammate do not count towards a level of the seat (the level is per seat, as ownsGroup always was)
    {
      const th = nb({ mode: 'team', n: 4, picks: [['nhatban', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan'], ['kimdan', 'bequan']] }), mate = th.T.mateOf(th.G, 0);
      ok(Number.isInteger(mate), `${W} team: seat 0 has a teammate (${mate})`);
      own(th, GI(g3)[0], 0); for (const i of GI(g3).slice(1)) own(th, i, mate); scan(th, 0);
      eq(sk(th.log.flatMap(e => e.steps), 'nhatban').length, 0, `${W} team: a group split between teammates pays no level to either seat (seat 0 holds 1, the teammate holds the rest)`);
    }
    // lowerLevels (commit, no finish): a city sold during a DEBT (doSell commits without finish()) lowers the level, so buying it back pays the later rate
    h = nb(); give(h, 0, g3, GI(g3).length); scan(h, 0);
    {
      const sold = GI(g3)[0]; h.G.turn = 0; h.G.step = 'debt'; h.G.debt = { s: 0, to: -1, amt: 99999, why: 'rent', i: null }; h.G.pl[0].cash = 0;
      const lvBefore = h.S.pl[0].groups.nhatban['l' + g3]; ok(use(h, 0, { t: 'sell', i: sold }), `${W} sold a city of the complete group in a debt`);
      ok(h.G.props[sold].owner === -1 && h.S.pl[0].groups.nhatban['l' + g3] < lvBefore, `${W} the commit of the sale noted the lower level (${lvBefore} -> ${h.S.pl[0].groups.nhatban['l' + g3]})`);
      h.G.debt = null; h.G.pl[0].cash = 3000; visit(h, 0, sold, 'buy'); const n = h.log.length; ok(use(h, 0, { t: 'buy', lv: 1 }), `${W} bought it back`);
      eq(sk(stepsFrom(h, n), 'nhatban').map(x => x.what + ':' + x.money[0][1]), ['again:' + K.share(TOT(g3), p.laterRate, 10)], `${W} sale in a debt then buy back: the later rate (needs lowerLevels)`);
    }
    // params: the rates and the number of completions are read from the registry (uses 1 and the rates 0 reproduce the pre-P5 skill)
    const old = load(board, { skills: { nhatban: { params: { uses: 1, partialRate: 0, laterRate: 0 } } } });
    h = nb({ T: old }); give(h, 0, g3, GI(g3).length - 1); scan(h, 0); eq(nbSteps(h).length, 0, `${W} partialRate 0: the partial level pays nothing`);
    give(h, 0, g3, GI(g3).length); scan(h, 0); eq(what(h), ['group:' + K.share(TOT(g3), p.rate, 10)], `${W} uses 1: the first completion only`);
    own(h, GI(g3)[0], -1); scan(h, 0); own(h, GI(g3)[0], 0); scan(h, 0); eq(nbSteps(h).length, 1, `${W} uses 1: the same group never pays twice (the pre-P5 rule)`);
    const hiP = load(board, { skills: { nhatban: { params: { partialRate: 0.5, laterRate: 0.4 } } } });
    h = nb({ T: hiP }); give(h, 0, g3, GI(g3).length - 1); scan(h, 0); eq(what(h), ['partial:' + K.share(TOT(g3), 0.5, 10)], `${W} partialRate 0.5 flows`);
  }

  // ═══ 3. Cướp Đường / Ngục Trung: the computer, and every use sits on a double (seeded games) ═══
  {
    const st = { games: 0, finished: 0, uses: 0, onDouble: 0, jail: 0, refused: 0 };
    for (let seed = 1; seed <= 24; seed++) {
      const mode = seed % 4 === 0 ? 'team' : 'solo', seats = botSeats(T, 4);
      seats.forEach((x, k) => { if (x) x.skills = k % 2 ? ['nguctrung', 'thienco'] : ['thoikhong', 'nguctrung']; });
      const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode }, onCommit: (ev, G) => {
        for (const x of ev.steps || []) if (x.k === 'skill' && x.id === 'nguctrung' && x.outcome === 'use') {
          st.uses++; if (G.dice && G.dice[0] === G.dice[1]) st.onDouble++; else fail(`${board} seed ${seed}: Ngục Trung used on dice ${JSON.stringify(G.dice)}`);
          if (!(x.n >= 1 && x.n <= P('nguctrung').maxExtra)) fail(`${board} seed ${seed}: Ngục Trung step n ${x.n}`);
          if ((ev.steps || []).some(y => y.k === 'free')) st.jail++;
        }
        for (const s of G.skills ? G.skills.pl.keys() : []) if (G.skills.pl[s].fx.some(f => f.id === 'jailExit')) fail(`${board} seed ${seed}: a jailExit mark was placed`);
      } });
      st.games++; if (r.phase === 'over') st.finished++;
    }
    ok(st.finished === st.games, `${W} ${st.finished}/${st.games} computer games finished`);
    ok(st.uses > 0 && st.uses === st.onDouble, `${W} the computer used Ngục Trung ${st.uses} times, every one on a double (${st.onDouble}), ${st.jail} of them on the jail roll that leaves Côn Đảo`);
  }
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
