// Roadmap S9 (skills 22-25, the Team skills: Tâm Linh Tương Thông, Song Long Hợp Bích, Đồng Sinh Cộng Tử, Tâm Hữu Linh Tê), docs/design/team-skills.md §5 (Group 6) and
// docs/design/skills-engine-integration.md §9.10. 22 was wired in S2-F (afterPay), 23 in S2-C / S2-E, 24 in S2-G; they are pinned in tests/tycoon_skills_{rent,hooks,debt}.js.
// This file is the per-skill formula table with the edge cases of the S9 brief (Team vs Solo, teammate out / sealed / frozen / absent, 4 / 6 / 8 players, each board that has
// Team Mode) and adds the one skill that was missing, Tâm Hữu Linh Tê (25):
//   1. Tâm Hữu (25): listing, operand validity, the jump (no salary, no path scan, normal landing, no rent on the teammate's land), what it replaces, limits, seal, mirror /
//      shield not applicable, telemetry, computer rule;
//   2. Tâm Linh (22): 5 % of the rent (r10) to the teammate of the receiver, 4 / 6 / 8 players, teammate out / sealed / frozen, Solo;
//   3. Song Long (23): one shield each, the teammate out, shield spent by an attack on the teammate, 6 / 8 players, Solo;
//   4. Đồng Sinh (24): min(capV0 x V0, shortfall, teammate cash), teammate frozen, 6 / 8 players;
//   5. seeded all-computer Team games with the four skills on (4 / 6 / 8 players), plus Solo sanity.
// Hand-built states on controllers without timers; random streams are scripted with rng.queue. PROVISIONAL choices are named in the test labels.
//   node tests/tycoon_skills_s9.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three; the square board only has 4-player teams)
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

// ── harness (same idea as tests/tycoon_skills_s8.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'detective', 'rich', 'spy', 'tourist', 'fairy', 'charmer', 'boss'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: false }, o.opts, o.mode === 'solo' ? {} : { mode: 'team' }));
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
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome !== 'blocked' && (!id || x.id === id));
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const skillActs = (h, s) => h.T.legalActions(h.G, s).filter(a => a.t === 'skill');
const cashes = h => h.G.pl.map(p => p && p.cash);
const TH = t => ({ t: 'skill', id: 'tamhuu', target: t });
const over = g => g.turn !== 0 || g.step === 'end';
const SIZES = { 'tycoon-hex': [4, 6, 8], 'tycoon2:hex': [4, 6, 8], 'tycoon2:square': [4] };
const seal = (h, s) => mark(h, s, { id: 'seal', by: 9, untilRound: 99 });

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ, N = T.N, P = id => T.SKILLS.byId[id].params;
  const [A, B, C] = CITIES.filter(i => i >= 8 && SQ[i].g >= 1 && i < N - 14);
  const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
  function throwAt(h, s, d, pos) {
    const { G } = h, n = h.log.length;
    bind(h);
    G.turn = s; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = ((pos % N) + N) % N;
    faces(h, d); h.ctl.apply(s, { t: 'roll' });
    return stepsFrom(h, n);
  }
  const chars = n => Object.fromEntries(Array.from({ length: n }, (_, k) => [k, 'boss']));
  const TEAMPICK = n => Array.from({ length: n }, (_, k) => (k === 0 ? ['tamhuu', 'bequan'] : ['kimdan', 'bequan']));

  // ═══ 0. availability: the four are Team-only ═══
  for (const id of ['tamlinh', 'songlong', 'dongsinh', 'tamhuu']) {
    ok(T.skillPicksOk([id, 'bequan'], 'team') && !T.skillPicksOk([id, 'bequan'], 'solo'), `${W} ${id}: pickable in Team Mode only`);
    let threw = false;
    try { mk(T, { mode: 'solo', n: 3, picks: [[id, 'bequan'], null, null] }); } catch (e) { threw = true; }
    ok(threw, `${W} ${id}: a Solo game refuses the pick`);
  }
  eq(T.SKILLS.byId.tamhuu.params, { uses: 1, rechargeRounds: 8, rechargeLate: 4, lateRound: 20 }, `${W} Tâm Hữu registry: 1 stored use, recharge 8 / 4 from round 20`);

  // ═══ 1. Tâm Hữu Linh Tê (25) ═══
  {
    const fresh = (o = {}) => { const h = mk(T, Object.assign({ picks: TEAMPICK(4), chars: chars(4) }, o)); h.M = T.mateOf(h.G, 0); h.G.pl[0].pos = A; h.G.pl[h.M].pos = B; return h; };
    let h = fresh();
    ok(h.M !== null && h.M !== 0, `${W} seat 0 has a teammate (${h.M})`);
    // 1a. listing: exactly one action, the teammate
    eq(skillActs(h, 0).filter(a => a.id === 'tamhuu'), [TH(h.M)], `${W} listed once, operand = the teammate`);
    eq(skillActs(h, h.M).length, 0, `${W} not listed for a seat not on turn`);
    for (const f of [1, 2, 3]) if (f !== h.M) refused(h, 0, TH(f), `${W} a foe is not a valid target`);
    for (const bad of [{ t: 'skill', id: 'tamhuu' }, { t: 'skill', id: 'tamhuu', target: 0 }, { t: 'skill', id: 'tamhuu', target: 9 }, { t: 'skill', id: 'tamhuu', target: String(h.M) },
      { t: 'skill', id: 'tamhuu', target: h.M, i: A }, { t: 'skill', id: 'tamhuu', target: h.M, opt: 1 }]) refused(h, 0, bad, `${W} ${key(bad)}`);
    ok(!use(h, h.M, TH(h.M)), `${W} refused for a seat not on turn`);
    // 1b. the jump: lands on the teammate's square, resolved as a normal landing, no salary, the roll is replaced
    const C0 = cashes(h), n0 = h.log.length;
    ok(use(h, 0, TH(h.M)), `${W} accepted`);
    let st = stepsFrom(h, n0);
    eq(sk(st, 'tamhuu'), [{ k: 'skill', id: 'tamhuu', s: 0, outcome: 'use', on: h.M }], `${W} use step`);
    eq(st.find(x => x.k === 'move'), { k: 'move', s: 0, from: A, to: B, n: 0, passGo: false, salary: 0, how: 'fly', fly: true, plane: false }, `${W} a flight-like move, no salary`);
    eq(h.G.pl[0].pos, B, `${W} the user stands on the teammate's square`);
    ok(h.G.pl[h.M].pos === B, `${W} the teammate did not move`);
    ok(h.S.pl[0].used.tamhuu === 1, `${W} one use spent`);
    ok(!st.some(x => x.k === 'dice'), `${W} no dice step: the roll is replaced`);
    ok(h.G.again === false && h.G.doubles === 0, `${W} the doubles chain ends`);
    const mvs = h.metrics.filter(e => e.id === 'tamhuu');
    eq(mvs.map(e => [e.kind, e.seat, e.value]), [['use', 0, (B - A + N) % N]], `${W} telemetry: use, value = squares moved forward (PROVISIONAL)`);
    // limit: one per match (a second turn)
    h.G.turn = 0; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; h.G.pl[h.M].pos = A; h.G.visit = null; h.G.pick = null;
    refused(h, 0, TH(h.M), `${W} second use`);

    // 1c. a landing on the teammate's property costs no rent (norent ally); the step says so
    h = fresh(); own(h, B, h.M, 3);
    let n = h.log.length; const before = cashes(h); use(h, 0, TH(h.M)); st = stepsFrom(h, n);
    ok(st.some(x => x.k === 'norent' && x.ally === true && x.o === h.M && x.i === B) && !st.some(x => x.k === 'pay'), `${W} no rent on the teammate's land`);
    eq(cashes(h), before, `${W} no cash moved`);
    // an unowned square: the normal buy offer (visit); a foe's property: rent
    h = fresh(); n = h.log.length; use(h, 0, TH(h.M)); st = stepsFrom(h, n);
    ok(h.G.pl[0].pos === B && !st.some(x => x.k === 'norent' || x.k === 'pay') && h.G.step !== 'roll', `${W} an unowned square is a normal landing (step ${h.G.step})`);
    const foe = [1, 2, 3].find(f => f !== h.M);
    h = fresh(); own(h, B, foe, 2); n = h.log.length; const c2 = cashes(h); use(h, 0, TH(h.M)); st = stepsFrom(h, n);
    const pay = st.find(x => x.k === 'pay' && x.why === 'rent');
    ok(pay && pay.amt > 0 && h.G.pl[0].cash === c2[0] - pay.amt && h.G.pl[foe].cash === c2[foe] + pay.amt, `${W} the teammate's square owned by a foe: the rent is paid as usual`);
    // 1d. no salary even when the teammate is "behind" (the jump wraps past Start)
    h = fresh(); h.G.pl[0].pos = B; h.G.pl[h.M].pos = A; const c3 = h.G.pl[0].cash; n = h.log.length; use(h, 0, TH(h.M)); st = stepsFrom(h, n);
    ok(h.G.pl[0].cash === c3 && !st.some(x => x.k === 'salary' || (x.k === 'move' && x.salary)), `${W} no salary on a backward jump`);
    eq(h.metrics.filter(e => e.id === 'tamhuu')[0].value, (A - B + N) % N, `${W} telemetry value is the forward distance`);
    // 1f. where it is not usable
    h = fresh(); h.G.pl[h.M].jail = 1; refused(h, 0, TH(h.M), `${W} teammate in Côn Đảo`);
    h = fresh(); h.G.pl[h.M].pos = T.ISLAND_POS; refused(h, 0, TH(h.M), `${W} teammate released but standing on the island square (item 16)`);
    h = fresh(); h.G.pl[h.M].pos = A; refused(h, 0, TH(h.M), `${W} teammate on my own square`);
    h = fresh(); h.G.pl[h.M].out = true; eq(skillActs(h, 0).filter(a => a.id === 'tamhuu'), [], `${W} teammate out: not listed`); refused(h, 0, TH(h.M), `${W} teammate out`);
    h = fresh(); h.G.pl[0].jail = 1; refused(h, 0, TH(h.M), `${W} user in Côn Đảo`);
    h = fresh(); h.G.again = true; refused(h, 0, TH(h.M), `${W} after doubles (replaces the roll: first roll only)`);
    h = fresh(); h.G.step = 'dice'; h.G.roll = { d: [1, 2], stage: 1 }; refused(h, 0, TH(h.M), `${W} not at the dice step`);
    h = fresh(); seal(h, 0); refused(h, 0, TH(h.M), `${W} sealed user`);
    h = fresh(); h.G.pl[0].pos = B; h.G.pl[h.M].pos = B; refused(h, 0, TH(h.M), `${W} same square`);
    // (Team Mode needs 4 / 6 / 8 players, so 'no teammate' only happens when the teammate is out: tested above)
    // 1g. the teammate's state does not matter: sealed, frozen, zen, locked, mirror, shield, in a debt-free state
    for (const m of [{ id: 'seal', by: 1, untilRound: 99 }, { id: 'freeze', by: 1, until: 99 }, { id: 'zen', by: 1, until: 99 }, { id: 'lock', by: 1, until: 99 }, { id: 'mirror', by: 1 }, { id: 'shield', by: 1 }]) {
      h = fresh(); mark(h, h.M, m); const had = h.S.pl[h.M].fx.length;
      ok(listed(h, 0, TH(h.M)) && use(h, 0, TH(h.M)) && h.G.pl[0].pos === B, `${W} teammate carrying ${m.id}: the jump works`);
      eq(h.S.pl[h.M].fx.length, had, `${W} teammate carrying ${m.id}: the mark is not consumed (an ally effect is not an attack)`);
    }
    // the user's own marks: a mirror / shield of the user stay; a zen / frozen user cannot be on turn anyway; the jailExit mark of Ngục Trung is not consumed
    h = fresh(); mark(h, 0, { id: 'jailExit', by: 0 }); use(h, 0, TH(h.M)); ok(K.hasMark(h.S, 0, 'jailExit'), `${W} the jailExit mark is not consumed (a jump is not a dice move)`);
    // 1j. computer rule: jump when the teammate stands on a square the seat can buy (landScore 0.3), otherwise play on
    h = fresh(); h.G.pl[0].cash = 5000; const pick = T.botSkillPick(h.G, 0);
    ok(pick && pick.id === 'tamhuu' && pick.target === h.M, `${W} computer rule: jump to a buyable square (${key(pick)})`);
    h = fresh(); own(h, B, foe, 2); const p2 = T.botSkillPick(h.G, 0); ok(!p2 || p2.id !== 'tamhuu', `${W} computer rule: not onto a foe's square`);
    h = fresh(); own(h, B, h.M, 2); const p3 = T.botSkillPick(h.G, 0); ok(!p3 || p3.id !== 'tamhuu', `${W} computer rule: not onto the teammate's own property (nothing to buy)`);
    h = fresh(); h.G.pl[0].cash = 0; const p4 = T.botSkillPick(h.G, 0); ok(!p4 || p4.id !== 'tamhuu', `${W} computer rule: not when it cannot buy`);
    // 1k. 6 and 8 players: the teammate is the one paired seat, others are foes
    for (const n of SIZES[board].filter(x => x > 4)) {
      h = mk(T, { n, picks: TEAMPICK(n), chars: chars(n) }); const m = T.mateOf(h.G, 0); h.G.pl[0].pos = A; h.G.pl[m].pos = B;
      for (let v = 1; v < n; v++) if (v !== m) { h.G.pl[v].pos = B; }
      eq(skillActs(h, 0).filter(a => a.id === 'tamhuu'), [TH(m)], `${W} ${n} players: the only operand is the teammate ${m}`);
      ok(use(h, 0, TH(m)) && h.G.pl[0].pos === B, `${W} ${n} players: jump`);
    }
  }

  // ═══ 2. Tâm Linh Tương Thông (22) ═══
  {
    const lm = CITIES.find(i => i >= 14 && SQ[i].g >= 2), F = lm - 6, D = [2, 4];
    for (const n of SIZES[board]) {
      const mkT = (o = {}) => { const h = mk(T, Object.assign({ n, mode: 'team', picks: Array.from({ length: n }, (_, k) => (k === 1 ? ['tamlinh', 'bequan'] : null)), chars: chars(n) }, o)); own(h, lm, 1, 3); h.G.pl[0].cash = 5000; return h; };
      let h = mkT(); const mate = T.mateOf(h.G, 1), c = cashes(h); let st = throwAt(h, 0, D, F);
      const rent = st.find(x => x.k === 'pay' && x.why === 'rent');
      ok(!!rent && mate !== null && mate !== 0, `${W} ${n}p: a rent is paid (${rent && rent.amt}) and seat 1 has a teammate ${mate}`);
      const share = K.share(rent.amt, P('tamlinh').shareRate, 10);
      ok(share > 0 && share % 10 === 0, `${W} ${n}p: the share is 5 % rounded to 10 (${share} of ${rent.amt})`);
      eq(sk(st, 'tamlinh'), [{ k: 'skill', id: 'tamlinh', s: 1, outcome: 'effect', what: 'share', on: mate, money: [[mate, share]] }], `${W} ${n}p: share step`);
      eq(cashes(h), c.map((x, k) => (x === null ? null : x + (k === 0 ? -rent.amt : 0) + (k === 1 ? rent.amt : 0) + (k === mate ? share : 0))), `${W} ${n}p: the bank pays the share, the rent is untouched`);
      eq(h.metrics.filter(e => e.id === 'tamlinh').map(e => [e.kind, e.seat, e.value]), [['trigger', 1, share]], `${W} ${n}p: telemetry`);
      ok(h.S.pl[1].used.tamlinh === undefined, `${W} ${n}p: no limit, nothing spent`);
      // the same rent twice: fires again (no limit)
      h.G.pl[0].cash = 5000; st = throwAt(h, 0, D, F); eq(sk(st, 'tamlinh').length, 1, `${W} ${n}p: fires on every rent`);
      // teammate out of the game: no share
      h = mkT(); h.G.pl[T.mateOf(h.G, 1)].out = true; st = throwAt(h, 0, D, F); eq(sk(st, 'tamlinh').length, 0, `${W} ${n}p: teammate out: no share`);
      // teammate sealed / frozen / in Côn Đảo: still receives (it is only money)
      for (const [nm, f] of [['sealed', (hh, m) => seal(hh, m)], ['frozen', (hh, m) => mark(hh, m, { id: 'freeze', by: 0, until: 99 })], ['in Côn Đảo', (hh, m) => { hh.G.pl[m].jail = 1; hh.G.pl[m].pos = T.ISLAND_POS; }]]) {
        h = mkT(); const m = T.mateOf(h.G, 1); f(h, m); const c1 = h.G.pl[m].cash; st = throwAt(h, 0, D, F);
        ok(sk(st, 'tamlinh').length === 1 && h.G.pl[m].cash === c1 + share, `${W} ${n}p: teammate ${nm}: still gets the share`);
      }
      // the holder (receiver) sealed: the passive does not work
      h = mkT(); seal(h, 1); st = throwAt(h, 0, D, F); eq(sk(st, 'tamlinh').length, 0, `${W} ${n}p: sealed holder: no share`);
      eq(st.filter(x => x.k === 'skill' && x.id === 'tamlinh' && x.outcome === 'blocked').map(x => [x.s, x.what, x.by, x.on]), [[1, 'locked', 9, T.mateOf(h.G, 1)]], `${W} ${n}p: sealed holder: one locked step`);
      // a foe's teammate of the PAYER is not paid; only the receiver's team
      if (n >= 6) { h = mkT(); const pm = T.mateOf(h.G, 0), c2 = cashes(h); throwAt(h, 0, D, F); ok(h.G.pl[pm].cash === c2[pm], `${W} ${n}p: the payer's teammate gets nothing`); }
    }
    // a teammate as payer (rent between teammates is not paid at all): no rent, no share
    let h = mk(T, { mode: 'team', picks: [null, ['tamlinh', 'bequan'], null, null], chars: chars(4) }); const mate = T.mateOf(h.G, 1); own(h, lm, 1, 3);
    const st = throwAt(h, mate, D, F); ok(!st.some(x => x.k === 'pay' && x.why === 'rent') && sk(st, 'tamlinh').length === 0, `${W} a teammate landing on the holder's city pays no rent, no share`);
    // the share is only for rent: a tax / toll / card payment gives nothing
    h = mk(T, { mode: 'team', picks: [['tamlinh', 'bequan'], null, null, null], chars: chars(4) }); const st2 = throwAt(h, 0, [1, 3], T.TAX_POS - 4); ok(sk(st2, 'tamlinh').length === 0, `${W} a tax payer is not a rent receiver`);
    // exact formula: share = share(amt, 0.05, 10): table
    for (const [amt, want] of [[100, 10], [150, 10], [250, 10], [300, 20], [10, 0], [1000, 50], [1290, 60]]) eq(K.share(amt, P('tamlinh').shareRate, 10), want, `${W} share(${amt}, 5 %, r10)`);
  }

  // ═══ 3. Song Long Hợp Bích (23) ═══
  {
    const SL = { t: 'skill', id: 'songlong' };
    for (const n of SIZES[board]) {
      const picks = Array.from({ length: n }, (_, k) => (k === 0 ? ['songlong', 'bequan'] : k === 1 ? ['dihinh', 'bequan'] : null));
      let h = mk(T, { n, mode: 'team', picks: picks.map(p => (p && p[0] === 'dihinh' ? p : p)), chars: chars(n) });
      const m = T.mateOf(h.G, 0), shields = s => h.S.pl[s].fx.filter(f => f.id === 'shield').length;
      ok(listed(h, 0, SL) && use(h, 0, SL), `${W} ${n}p: listed and used`);
      eq([shields(0), shields(m)], [P('songlong').shields, P('songlong').shields], `${W} ${n}p: ${P('songlong').shields} shield(s) on each member`);
      for (let v = 1; v < n; v++) if (v !== m) eq(shields(v), 0, `${W} ${n}p: no shield on foe ${v}`);
      ok(h.S.pl[0].used.songlong === 1, `${W} ${n}p: one use spent`);
      ok(!h.G.again && h.G.turn === 0 && h.G.step === 'roll', `${W} ${n}p: does not replace the roll`);
      refused(h, 0, SL, `${W} ${n}p: second use`);
      eq(h.metrics.filter(e => e.id === 'songlong').map(e => e.kind), ['use'], `${W} ${n}p: telemetry use`);
      // out teammate: only the user
      h = mk(T, { n, mode: 'team', picks, chars: chars(n) }); h.G.pl[T.mateOf(h.G, 0)].out = true; const m2 = T.mateOf(h.G, 0);
      eq(m2, null, `${W} ${n}p: mate out`); ok(use(h, 0, SL), `${W} ${n}p: usable with the teammate out (S1-d)`);
      eq(h.S.pl[0].fx.filter(f => f.id === 'shield').length, P('songlong').shields, `${W} ${n}p: only the user is shielded`);
    }
    // the shield on the teammate stops an attack on the teammate (Di Hình by a foe), and is spent, user's use of the foe is spent too
    let h = mk(T, { mode: 'team', picks: [['songlong', 'bequan'], null, ['dihinh', 'bequan'], null], chars: chars(4) });
    const m = T.mateOf(h.G, 0), f = 2 === m ? 1 : 2; h.G.pl[m].pos = A; h.G.pl[f].pos = B;
    ok(use(h, 0, SL), `${W} shield up`);
    h.G.turn = f; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0;
    if (h.S.pl[f].ids.includes('dihinh')) {
      const n = h.log.length; ok(use(h, f, { t: 'skill', id: 'dihinh', target: m }), `${W} the attack on the shielded teammate is used`);
      eq([h.G.pl[m].pos, h.G.pl[f].pos], [A, B], `${W} blocked by the shield: nobody moves`);
      eq(h.S.pl[m].fx.filter(x => x.id === 'shield').length, 0, `${W} the shield is gone`); ok(h.S.pl[0].fx.filter(x => x.id === 'shield').length === P('songlong').shields || m === 0, `${W} the user's own shield stays`);
      ok(sk(stepsFrom(h, n), 'dihinh')[0].blocked === 'shield', `${W} step says blocked: shield`);
    }
    // Solo: refused (not even pickable, §0). A sealed user: refused
    h = mk(T, { mode: 'team', picks: [['songlong', 'bequan'], null, null, null], chars: chars(4) }); seal(h, 0); refused(h, 0, SL, `${W} sealed user`);
    h = mk(T, { mode: 'team', picks: [['songlong', 'bequan'], null, null, null], chars: chars(4) }); h.G.pl[0].jail = 1; refused(h, 0, SL, `${W} user in Côn Đảo`);
    // teammate sealed / frozen: still shielded (the shield is a mark, it is not a skill use of the teammate)
    h = mk(T, { mode: 'team', picks: [['songlong', 'bequan'], null, null, null], chars: chars(4) }); const mm = T.mateOf(h.G, 0); seal(h, mm); mark(h, mm, { id: 'freeze', by: 1, until: 99 }); use(h, 0, SL);
    eq(h.S.pl[mm].fx.filter(x => x.id === 'shield').length, P('songlong').shields, `${W} a sealed / frozen teammate still gets its shield`);
    // usable again before an extra roll after doubles (own limit still 1)
    h = mk(T, { mode: 'team', picks: [['songlong', 'bequan'], null, null, null], chars: chars(4) }); h.G.again = true; h.G.doubles = 1; ok(listed(h, 0, SL), `${W} not a replaces-roll skill: also before the extra roll`);
  }

  // ═══ 4. Đồng Sinh Cộng Tử (24) ═══
  {
    const X = CITIES.filter(i => i >= 14 && SQ[i].g >= 2).reduce((a, b) => (SQ[b].base > SQ[a].base ? b : a)), F = X - 6, D = [2, 4];
    const V0 = mk(T, { mode: 'team', picks: [] }).S.v0, CAP = K.share(V0, P('dongsinh').capV0, 10);
    ok(CAP >= 20, `${W} the aid cap is at least 20 (${CAP} of V0 ${V0})`);
    for (const n of SIZES[board]) {
      const setup = (o = {}) => { const h = mk(T, Object.assign({ n, mode: 'team', picks: Array.from({ length: n }, (_, k) => (k === 0 ? [null] : null)), chars: chars(n) }, o)); return h; };
      const trial = (dcash, mcash, mod) => {
        const picks = Array.from({ length: n }, () => null), h0 = mk(T, { n, mode: 'team', chars: chars(n) }), m = T.mateOf(h0.G, 0);
        picks[m] = ['dongsinh', 'bequan'];
        const h = mk(T, { n, mode: 'team', picks, chars: chars(n) }); own(h, X, 1 === m ? 2 : 1, 5); h.G.pl[0].cash = dcash; h.G.pl[m].cash = mcash; if (mod) mod(h, m);
        const st = throwAt(h, 0, D, F), rent = st.find(x => x.k === 'pay' && x.why === 'rent'); return { h, m, st };
      };
      // reference rent
      const R = (() => { const t = trial(9000, 0); return t.st.find(x => x.k === 'pay' && x.why === 'rent').amt; })();
      ok(R > 2 * CAP, `${W} ${n}p: the test rent (${R}) is more than twice the cap`);
      // lossy aid: the helper pays `pay`, the debtor gets floor10(pay x passRate) at most the shortfall (passRate 0.75 by default)
      const PR = P('dongsinh').passRate, up10 = x => Math.ceil(x / 10 - 1e-9) * 10, dn10 = x => Math.floor(x / 10 + 1e-9) * 10;
      ok(PR < 1, `${W} ${n}p: the debtor gets less than the helper pays (passRate ${PR})`);
      // cap binds: the helper pays CAP, the debtor gets passRate of it
      let t = trial(0, 5000); eq(sk(t.st, 'dongsinh').map(x => x.money), [[[t.m, -CAP], [0, dn10(CAP * PR)]]], `${W} ${n}p: aid = pay capV0 x V0 (${CAP}), get ${dn10(CAP * PR)}`);
      ok(t.h.S.pl[t.m].used.dongsinh === 1, `${W} ${n}p: one use spent`);
      // the shortfall binds: the debtor gets exactly the shortfall, the helper pays the least that gives it
      t = trial(R - 30, 5000); eq(sk(t.st, 'dongsinh').map(x => x.money), [[[t.m, -up10(30 / PR)], [0, 30]]], `${W} ${n}p: aid = shortfall (30), pay ${up10(30 / PR)}`);
      // the teammate's cash binds
      t = trial(0, 40); eq(sk(t.st, 'dongsinh').map(x => x.money), [[[t.m, -40], [0, dn10(40 * PR)]]], `${W} ${n}p: aid = the teammate's whole cash (40), get ${dn10(40 * PR)}`);
      // a teammate with too little cash to send even $10 (floor10(pay x passRate) = 0): nothing happens, nothing spent
      t = trial(0, 10); eq([sk(t.st, 'dongsinh').length, t.h.S.pl[t.m].used.dongsinh], [0, undefined], `${W} ${n}p: a helper with $10 sends nothing and keeps the use`);
      // teammate frozen: still aids (a frozen seat keeps every obligation... PROVISIONAL: aid is automatic and costs no turn)
      t = trial(0, 5000, (h, m) => mark(h, m, { id: 'freeze', by: 1, until: 99 })); eq(sk(t.st, 'dongsinh').length, 1, `${W} ${n}p: frozen teammate still aids (PROVISIONAL)`);
      // sealed / out teammate: no aid, nothing spent
      t = trial(0, 5000, (h, m) => seal(h, m)); ok(sk(t.st, 'dongsinh').length === 0 && t.h.S.pl[t.m].used.dongsinh === undefined, `${W} ${n}p: sealed teammate: no aid`);
      t = trial(0, 5000, (h, m) => { h.G.pl[m].out = true; }); ok(sk(t.st, 'dongsinh').length === 0, `${W} ${n}p: teammate out: no aid`);
      // a foe's team skill does not aid: the holder must be the debtor's teammate
      const picks = Array.from({ length: n }, () => null); const m0 = T.mateOf(mk(T, { n, mode: 'team' }).G, 0); const other = [1, 2, 3].find(x => x !== m0); picks[other] = ['dongsinh', 'bequan'];
      const h = mk(T, { n, mode: 'team', picks, chars: chars(n) }); own(h, X, other === 1 ? 2 : 1, 5); h.G.pl[0].cash = 0; const st = throwAt(h, 0, D, F);
      eq(sk(st, 'dongsinh').length, 0, `${W} ${n}p: a foe's Đồng Sinh does not aid the debtor`);
    }
    // the teammate's aid is for a forced payment; Solo refuses the pick (section 0)
  }

  // ═══ 5. seeded all-computer games ═══
  const S9 = ['tamlinh', 'songlong', 'dongsinh', 'tamhuu'], MIX = ['kimdan', 'mailo', 'tietlo', 'cankhon', 'hoathach', 'diavong', 'dihinh', 'dinhthan', 'phongan'];
  const st = { games: 0, finished: 0, uses: {}, jumps: 0, shields: 0, aid: 0, share: 0 };
  const limit = { songlong: 1, dongsinh: 1, tamhuu: 1 };
  const play = (seed, mode, n) => {
    const seats = botSeats(T, n), rng = makeRng(`s9/${board}/${seed}`);
    seats.forEach(x => { if (x) { const pool0 = mode === 'team' ? S9 : MIX, a = pool0[Math.floor(rng.random('p') * pool0.length)]; const pool = S9.concat(MIX).filter(id => id !== a && (mode === 'team' || !T.SKILLS.byId[id].teamOnly)); x.skills = [a, pool[Math.floor(rng.random('p') * pool.length)]]; } });
    let refused = 0;
    const r = runGame(T, { seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, onReject: () => { refused++; }, onCommit: (ev, G) => {
      const S = G.skills;
      for (const x of ev.steps || []) if (x.k === 'skill') {
        if (!Object.keys(x).every(f => ALLOWED.includes(f))) fail(`${W} seed ${seed}: unknown field in a skill step ${JSON.stringify(x)}`);
        if (x.outcome === 'effect' && x.what === 'recharge') { if (!(x.n >= 1)) fail(`${W} seed ${seed}: recharge step without n ${JSON.stringify(x)}`); continue; } // P1: a spent use came back (tests/tycoon_skills_recharge.js checks the timing)
        st.uses[x.id] = (st.uses[x.id] || 0) + 1;
        if (x.id === 'tamhuu') { st.jumps++; if (mode !== 'team' || x.outcome !== 'use' || x.on !== T.mateOf(G, x.s) && !G.pl[x.on].out) fail(`${W} seed ${seed}: Tâm Hữu step ${JSON.stringify(x)}`); }
        if (x.id === 'songlong' && x.outcome === 'use') st.shields++;
        if (x.id === 'dongsinh') st.aid++;
        if (x.id === 'tamlinh') st.share++;
        if (['tamlinh', 'songlong', 'dongsinh', 'tamhuu'].includes(x.id) && mode !== 'team') fail(`${W} seed ${seed}: a Team skill fired in a Solo game`);
      }
      for (let s = 0; s < S.pl.length; s++) {
        if (G.pl[s] && G.pl[s].cash < 0) fail(`${W} seed ${seed}: negative cash of seat ${s}`);
        for (const [id, m] of Object.entries(limit)) if (S.pl[s] && K.usesLeft(S, K.REGISTRY, s, id) < 0 || K.usesLeft(S, K.REGISTRY, s, id) > m) fail(`${W} seed ${seed}: ${id} has ${K.usesLeft(S, K.REGISTRY, s, id)} charges (stored 0..${m}; the used counter only counts uses, charges come back)`);
      }
    } });
    return { r, refused };
  };
  const nGames = +process.env.S9_GAMES || 18, sizes = SIZES[board];
  for (let seed = 1; seed <= nGames; seed++) {
    const mode = seed % 6 === 0 ? 'solo' : 'team', n = mode === 'team' ? sizes[seed % sizes.length] : 3 + (seed % 2);
    const a = play(seed, mode, n);
    st.games++; if (a.r.phase === 'over') st.finished++; else fail(`${W} seed ${seed} (${mode} ${n}p): game did not finish`);
    eq(a.refused, 0, `${W} seed ${seed}: no refused action`);
    if (seed % 6 === 1) eq(play(seed, mode, n).r.hash, a.r.hash, `${W} seed ${seed}: same seed, same game`);
  }
  console.log(`${board}: ${st.games} games (${st.finished} finished), skill steps ${JSON.stringify(st.uses)}`);
  ok(st.finished === st.games, `${W} every game finished`);
  ok(st.jumps > 0 && st.share > 0, `${W} the games exercised Tâm Hữu (${st.jumps}) and Tâm Linh (${st.share})`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
