// Movement and path of the optional skills (roadmap S2-E, docs/design/skills-engine-integration.md §1.2 H6 / H7, §2.2, §3.5, §9.1, §9.5): the path scan of moveBy (Địa Võng
// traps cut a move, Mãi Lộ tolls of the Landmarks passed before the cut), the salary split of Tiệt Lộ (`move.salary` is the NET amount, the cut is its own skill step with
// `money`), Súc Địa Thành Thốn (replaces the roll, moves 1..4 squares through moveBy), the exemption of flights (how: 'fly'), and the games with no skill in use.
// Hand-built states on controllers without timers (seats of type 'human'); the 'skill' random stream is scripted with rng.queue.skill. Tests named "OPEN POINT" pin a behaviour
// the design does not settle: they are expected to change when the owner decides.
//   node tests/tycoon_skills_move.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const { exhaust } = require('./lib_recharge.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir']; // payload fields of design §3.5

// ── harness (same idea as tests/tycoon_skills_dice.js) ──
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];
function mk(T, o = {}) {
  const n = Math.min(o.n || 3, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: (o.chars || {})[k] || NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const snap = G => JSON.stringify(G);
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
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
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const moveOf = steps => steps.find(x => x.k === 'move');
const sk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome !== 'blocked' && (!id || x.id === id)); // blocked / locked steps (a sealed passive that did not fire) are checked with the `lk` helper below
// the 'dice' stream for faces d (u8 = face - 1; a Ngộ Không throw that is not a double also draws one float)
const faces = (h, d) => { h.rng.queue.dice = [d[0] - 1, d[1] - 1]; };
// seat s (first roll, not in jail) at square `pos` throws the faces d; returns the steps of that commit
function throwAt(h, s, d, pos, o = {}) {
  const { G } = h, n = h.log.length;
  bind(h);
  G.turn = s; G.again = !!o.again; G.doubles = o.doubles || 0; G.visit = null; G.pick = null; G.debt = null; G.roll && delete G.roll; G.party = null; G.partyGo = false;
  G.pl[s].jail = 0; G.step = 'roll'; G.pl[s].pos = pos;
  faces(h, d);
  h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
const own = (h, sq, o, lv) => { const p = h.G.props[sq]; if (!p) return; p.owner = o; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; };
const landmark = (h, sq, o) => own(h, sq, o, 5);
const trap = (h, sq, o) => { if (h.G.props[sq].owner !== o) own(h, sq, o, 1); h.S.traps[sq] = { owner: o, until: 99 }; };
const cashes = h => h.G.pl.map(p => (p ? p.cash : null));
// every cash change of a commit must be explained by the steps: move.salary (net) for the mover and the `money` of skill steps (the page's cash mirror)
function explained(h, s, before, steps, m) {
  const want = before.slice();
  for (const x of steps) { if (x.k === 'move') want[x.s] += x.salary; else if (x.k === 'skill' && x.money) for (const [t, d] of x.money) want[t] += d; }
  eq(cashes(h), want, `${m}: cash explained by the steps`);
}
const lk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome === 'blocked' && (!id || x.id === id)); // the `blocked` / what 'locked' steps (U2: a passive that did not fire because its holder is sealed)
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));

const noDihinh = (T, f) => { const w = T.SKILLS_WIRED, back = ['dihinh', 'dieuthu'].map(id => [id, w.indexOf(id)]).filter(x => x[1] >= 0); back.slice().reverse().forEach(x => w.splice(x[1], 1)); try { return f(); } finally { back.forEach(x => w.splice(x[1], 0, x[0])); } }; // S7: Diệu Thủ acts too since S7 // S6: Di Hình acts since S6; these cases need a pick that never acts
for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS, W = `[${board}]`, N = T.N, PROPS = T.PROPS, CITIES = T.CITIES;
  const isP = q => PROPS.includes(((q % N) + N) % N);
  const isC = q => CITIES.includes(((q % N) + N) % N);
  // geometry: `from` (forward) such that the squares from+1 .. from+5 hold at least two properties and the stop square from+6 (dice [2, 4]) is a city that nobody owns
  const geo = (() => {
    for (let f = 1; f + 6 < N; f++) { const mid = [1, 2, 3, 4, 5].map(k => f + k).filter(isC); if (mid.length >= 3 && isC(f + 6)) return { from: f, a: mid[0], b: mid[1], c: mid[2], stop: f + 6 }; }
    return null;
  })();
  ok(!!geo, `${W} no geometry for the tests`);
  if (!geo) continue;
  const { from: F, a: A, b: B, c: C, stop: STOP } = geo, D = [2, 4];
  const dist = q => q - F; // squares from F to q (forward)
  // a move that passes Start: from wf with dice wd (not doubles) it lands on the city WS after Start; WP = a city passed before Start
  const WRAP = (() => {
    for (let f = N - 10; f < N; f++) for (const dd of [[1, 3], [2, 3], [1, 4], [2, 4], [1, 5], [3, 4]]) {
      const n = dd[0] + dd[1]; if (f + n < N + 1) continue;
      const pre = Array.from({ length: n - 1 }, (_, k) => f + 1 + k).filter(q => q < N && isC(q));
      if (pre.length && isC((f + n) % N)) return { wf: f, wd: dd, ws: (f + n) % N, wp: pre[0] };
    }
    return null;
  })();
  ok(!!WRAP, `${W} no wrapping geometry for the salary tests`);
  // Súc Địa (opt 4 from sf stops on sf + 4): two cities among the squares passed and a city to stop on
  const SG = (() => { for (let f = 1; f + 4 < N; f++) { const mid = [1, 2, 3].map(k => f + k).filter(isC); if (mid.length >= 2 && isC(f + 4)) return { f, x: mid[0], y: mid[1], stop: f + 4 }; } return null; })();
  ok(!!SG, `${W} no geometry for Súc Địa`);

  // ═══ 1. trap: cut distance, recomputed move, trap used up, doubles chain ends, resolved normally ═══
  {
    const h = mk(T, { picks: [null, ['diavong', 'bequan'], null] }), P = h.G.pl[0];
    trap(h, B, 1); own(h, STOP, 2, 1); h.rng.queue.skill = [0];
    const before = cashes(h), st = throwAt(h, 0, D, F), mv = moveOf(st);
    ok(mv && mv.to === B && mv.n === dist(B) && mv.from === F && mv.passGo === false && P.pos === B, `${W} the move is cut at the trap: ${JSON.stringify(mv)}`);
    eq(sk(st), [{ k: 'skill', id: 'diavong', s: 0, outcome: 'effect', what: 'trap', by: 1, i: B }], `${W} the trap step (it fired and is used up)`);
    ok(st.indexOf(sk(st)[0]) < st.indexOf(mv), `${W} the trap step comes before the move step`);
    ok(!h.S.traps[B] && h.rng.queue.skill.length === 0, `${W} the trap is removed, one draw`);
    ok(st.some(x => x.k === 'pay' && x.i === B && x.s === 0 && x.to === 1), `${W} the trap square is resolved normally (rent): ${JSON.stringify(st.map(x => x.k))}`);
    ok(h.metrics.some(e => e.id === 'diavong' && e.seat === 1 && e.kind === 'trigger' && e.value === dist(STOP) - dist(B)), `${W} telemetry: trigger of the trap owner, value = squares lost`);
    ok(SQ_OK(st), `${W} step vocabulary (no new field / outcome)`);
    // doubles: the chain ends (control: the same throw without a trap keeps the extra roll)
    const d1 = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(d1, B, 1); d1.rng.queue.skill = [0];
    throwAt(d1, 0, [3, 3], F - 0);
    ok(d1.G.again === false && d1.G.doubles === 1, `${W} doubles + trap: the chain ends (again ${d1.G.again})`);
    const c1 = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    own(c1, F + 6, 1, 1); throwAt(c1, 0, [3, 3], F);
    ok(c1.G.again === true && c1.G.doubles === 1, `${W} control: the same doubles without a trap give the extra roll`);
    // the trap fires at the first square it is on: the cut is at the earliest firing trap
    const t2 = mk(T, { picks: [null, ['diavong', 'bequan'], ['diavong', 'bequan']] });
    trap(t2, A, 2); trap(t2, B, 1); t2.rng.queue.skill = [0.9, 0]; // A does not fire (0.9), B fires
    const s2 = throwAt(t2, 0, D, F);
    ok(moveOf(s2).to === B && !t2.S.traps[B] && t2.S.traps[A] && t2.S.traps[A].owner === 2, `${W} the first trap does not fire, the second does: stop ${moveOf(s2).to}`);
    const t3 = mk(T, { picks: [null, ['diavong', 'bequan'], ['diavong', 'bequan']] });
    trap(t3, A, 2); trap(t3, B, 1); t3.rng.queue.skill = [0, 0];
    const s3 = throwAt(t3, 0, D, F);
    ok(moveOf(s3).to === A && !t3.S.traps[A] && t3.S.traps[B] && t3.rng.queue.skill.length === 1, `${W} the first firing trap cuts, the one behind it is not even drawn for`);
  }

  // ═══ 2. no trap on the stop square, foes only, never the owner or teammates, dead entries ═══
  {
    const h = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(h, STOP, 1); h.rng.queue.skill = [0];
    const st = throwAt(h, 0, D, F);
    ok(moveOf(st).to === STOP && h.S.traps[STOP] && h.rng.queue.skill.length === 1 && sk(st, 'diavong').length === 0, `${W} a trap on the stop square of the unmodified move does not fire (no draw)`);
    // a foe that merely stops on the trap square resolves it normally and the trap stays (O9)
    ok(h.S.traps[STOP].owner === 1, `${W} O9: the trap stays`);
    // the owner's own trap
    const o = mk(T, { picks: [['diavong', 'bequan'], null, null] });
    trap(o, B, 0); o.rng.queue.skill = [0];
    const so = throwAt(o, 0, D, F);
    ok(moveOf(so).to === STOP && o.S.traps[B] && o.rng.queue.skill.length === 1, `${W} the owner's own trap is ignored (no draw)`);
    // teammate: team mode, seats 0 and 2 are teammates of each other when teams are [0,2]/[1,3]? use the engine's own teamOf
    const tm = mk(T, { n: 4, mode: 'team', picks: [null, null, null, null] });
    const mate = [1, 2, 3].find(x => tm.T.teamOf(tm.G, x) === tm.T.teamOf(tm.G, 0)), foe = [1, 2, 3].find(x => tm.T.teamOf(tm.G, x) !== tm.T.teamOf(tm.G, 0));
    trap(tm, B, mate); tm.rng.queue.skill = [0];
    const stm = throwAt(tm, 0, D, F);
    ok(moveOf(stm).to === STOP && tm.S.traps[B] && tm.rng.queue.skill.length === 1, `${W} a teammate's trap never fires (no draw)`);
    trap(tm, A, foe); tm.rng.queue.skill = [0];
    const sf = throwAt(tm, 0, D, F);
    ok(moveOf(sf).to === A && !tm.S.traps[A], `${W} a foe's trap fires in Team Mode`);
    // dead entries are inactive and are not even drawn for: the placer lost the square / the placer is out / expired (the placer passed Start)
    const lost = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(lost, B, 1); lost.G.props[B].owner = 2; lost.rng.queue.skill = [0];
    ok(moveOf(throwAt(lost, 0, D, F)).to === STOP && lost.rng.queue.skill.length === 1, `${W} orphan trap (the square changed hands): inactive, no draw`);
    const gone = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(gone, B, 1); gone.G.pl[1].out = true; gone.rng.queue.skill = [0];
    ok(moveOf(throwAt(gone, 0, D, F)).to === STOP && gone.rng.queue.skill.length === 1, `${W} the placer is out: inactive, no draw`);
    const ex = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(ex, B, 1); ex.S.traps[B].until = 1; // the owner passes Start: the trap ends (tickLap), a later pass of a foe finds nothing
    throwAt(ex, 1, [2, 3], N - 3);
    ok(!ex.S.traps[B] && ex.G.pl[1].laps === 1, `${W} expired: the owner's pass of Start ended it`);
    ex.rng.queue.skill = [0];
    ok(moveOf(throwAt(ex, 0, D, F)).to === STOP && ex.rng.queue.skill.length === 1, `${W} expired trap: nothing to fire`);
    // a sealed placer's trap still acts (team-skills 5.19: "effects already placed stay") -- the S1 scanTraps comment says the same. To confirm with the owner
    const se = mk(T, { picks: [null, ['diavong', 'bequan'], null] });
    trap(se, B, 1); K.addMark(se.S, 1, { id: 'seal', by: 0, untilRound: 99 }); se.rng.queue.skill = [0];
    ok(moveOf(throwAt(se, 0, D, F)).to === B && !se.S.traps[B], `${W} OPEN POINT: a trap of a sealed placer still fires (placed effects stay)`);
    // the mover's own picks do not matter: a trap cuts a seat with no skills at all
  }

  // ═══ 3. 35% over many seeded passes, params of the registry ═══
  {
    const ch = REG.byId.diavong.params.chance, h = mk(T, { picks: [null, ['diavong', 'bequan'], null], seed: 7 });
    let fired = 0; const TR = 4000;
    for (let i = 0; i < TR; i++) {
      h.S.traps[B] = { owner: 1, until: 99 }; h.G.props[B].owner = 1;
      throwAt(h, 0, D, F);
      if (!h.S.traps[B]) fired++;
    }
    ok(Math.abs(fired / TR - ch) < 0.03, `${W} the trap fires ${fired}/${TR} = ${(fired / TR).toFixed(3)}, want ${ch} +- 0.03`);
    for (const [c, want] of [[1, true], [0, false]]) {
      const T2 = load(board, { skills: { diavong: { params: { chance: c } } } }), g = mk(T2, { picks: [null, ['diavong', 'bequan'], null] });
      trap(g, B, 1); throwAt(g, 0, D, F);
      ok(!g.S.traps[B] === want, `${W} param chance = ${c}: fires ${want}`);
    }
  }

  // ═══ 4. salary only if Start was passed BEFORE the cut; police / robber with the cut ═══
  {
    // geometry that wraps: from near the end, one prop before Start and one after
    let wrap = null;
    for (let f = N - 10; f < N - 1 && !wrap; f++) for (const dd of [[2, 4], [3, 4], [4, 5], [2, 5]]) {
      const n = dd[0] + dd[1]; if (dd[0] === dd[1] || f + n < N) continue;
      const path = Array.from({ length: n - 1 }, (_, k) => f + 1 + k), pre = path.filter(q => q < N && isP(q)), post = path.filter(q => q >= N && isP(q % N)).map(q => q % N);
      if (pre.length && post.length && isC((f + n) % N)) { wrap = { f, dd, n, pre: pre[0], post: post[0] }; break; }
    }
    ok(!!wrap, `${W} no wrapping geometry`);
    if (wrap) {
      const hp = mk(T, { picks: [null, ['diavong', 'bequan'], null] }), P = hp.G.pl[0];
      trap(hp, wrap.pre, 1); hp.rng.queue.skill = [0]; const c0 = P.cash, l0 = P.laps, st = throwAt(hp, 0, wrap.dd, wrap.f), mv = moveOf(st);
      ok(mv.to === wrap.pre && mv.passGo === false && mv.salary === 0 && P.laps === l0 && !st.some(x => x.k === 'phoenix'), `${W} cut BEFORE Start: no pass of Start (${JSON.stringify(mv)})`);
      ok(P.cash === c0 || st.some(x => x.k === 'pay' || x.k === 'build'), `${W} cut before Start: no salary`);
      const ha = mk(T, { picks: [null, ['diavong', 'bequan'], null] }), Pa = ha.G.pl[0];
      trap(ha, wrap.post, 1); ha.rng.queue.skill = [0]; const la = Pa.laps, sa = throwAt(ha, 0, wrap.dd, wrap.f), ma = moveOf(sa);
      ok(ma.to === wrap.post && ma.passGo === true && ma.salary === T.SALARY && Pa.laps === la + 1 && ma.n === (wrap.post - wrap.f + N) % N, `${W} cut AFTER Start: passGo recomputed, salary paid, lap counted (${JSON.stringify(ma)})`);
      eq(ha.S.pl[0].laps, Pa.laps, `${W} S.laps follows P.laps after a cut move`);
    }
    // police / robber: cut distance
    const hc = mk(T, { picks: [null, ['diavong', 'bequan'], null], chars: { 0: 'police' } });
    trap(hc, B, 1); own(hc, STOP, 2, 1);
    hc.G.pl[2].pos = A; hc.G.pl[1].pos = STOP; // foe 2 stands on a passed square before the cut, foe 1 beyond it (on the original stop)
    hc.rng.queue.skill = [0]; hc.rng.queue.proc = [0, 0];
    throwAt(hc, 0, D, F);
    ok(hc.G.pl[2].jail === 1 && hc.G.pl[2].pos === T.ISLAND_POS, `${W} police: a foe within the cut distance is arrested`);
    ok(hc.G.pl[1].jail === 0 && hc.G.pl[1].pos === STOP, `${W} police: a foe beyond the cut (on the original stop square) is not`);
    const hr = mk(T, { picks: [null, ['diavong', 'bequan'], null], chars: { 0: 'robber' } });
    trap(hr, B, 1); own(hr, STOP, 2, 1); hr.G.pl[2].pos = STOP; hr.G.pl[2].cash = 1000; hr.G.pl[1].pos = B; hr.G.pl[1].cash = 1000; hr.rng.queue.skill = [0];
    const sr = throwAt(hr, 0, D, F), robs = sr.filter(x => x.k === 'rob');
    ok(robs.length === 1 && robs[0].v === 1, `${W} robber: only the foe on the (cut) stop square is robbed ${JSON.stringify(robs)}`);
  }

  // ═══ 5. Mãi Lộ ═══
  {
    const p = REG.byId.mailo.params, mkM = (o = {}) => mk(T, Object.assign({ picks: [null, ['mailo', 'bequan'], ['mailo', 'bequan']] }, o));
    const h = mkM(); landmark(h, A, 1); own(h, STOP, 2, 1); const before = cashes(h), base = T.rentBase(h.G, A), toll = K.share(base, p.tollRate, 10);
    const st = throwAt(h, 0, D, F);
    eq(sk(st), [{ k: 'skill', id: 'mailo', s: 0, outcome: 'effect', by: 1, i: A, money: [[0, -toll], [1, toll]] }], `${W} toll step`);
    ok(st.indexOf(sk(st)[0]) < st.indexOf(moveOf(st)), `${W} the toll step comes before the move step`);
    ok(h.G.pl[0].cash === before[0] - toll - (st.find(x => x.k === 'pay') ? st.find(x => x.k === 'pay').amt : 0) && h.G.pl[1].cash === before[1] + toll, `${W} toll cash`);
    ok(h.metrics.some(e => e.id === 'mailo' && e.seat === 1 && e.kind === 'trigger' && e.value === toll), `${W} telemetry: trigger of the toll owner`);
    ok(SQ_OK(st), `${W} step vocabulary`);
    // conservation on a clean stop (nobody owns the stop square): the steps explain every cash change
    const c = mkM(); landmark(c, A, 1); const bc = cashes(c), sc = throwAt(c, 0, D, F); explained(c, 0, bc, sc, `${W} toll`);
    // highest rentBase first, one toll per move
    const hi = mkM(); landmark(hi, A, 1); landmark(hi, B, 2); hi.G.gold = [B];
    ok(T.rentBase(hi.G, B) > T.rentBase(hi.G, A), `${W} (precondition: B pays more)`);
    const sh = throwAt(hi, 0, D, F), mt = sk(sh, 'mailo');
    ok(mt.length === 1 && mt[0].by === 2 && mt[0].i === B, `${W} the highest rentBase is the one toll of the move: ${JSON.stringify(mt)}`);
    const lo = mkM(); landmark(lo, A, 1); landmark(lo, B, 2); lo.G.gold = [A];
    const sl = sk(throwAt(lo, 0, D, F), 'mailo');
    ok(sl.length === 1 && sl[0].by === 1 && sl[0].i === A, `${W} ... and the other way round: ${JSON.stringify(sl)}`);
    // a tie: the earliest on the path
    {
      const sA = T.SQ[A], sB = T.SQ[B], ob = sB.base, og = sB.g;
      try {
        sB.base = sA.base; sB.g = sA.g;
        const tie = mkM(); landmark(tie, A, 1); landmark(tie, B, 2);
        ok(T.rentBase(tie.G, A) === T.rentBase(tie.G, B), `${W} (precondition: equal rentBase)`);
        const stt = sk(throwAt(tie, 0, D, F), 'mailo');
        ok(stt.length === 1 && stt[0].i === A, `${W} a tie: the earliest Landmark on the path ${JSON.stringify(stt)}`);
      } catch (e) { fail(`${W} tie test: ${e.message}`); } finally { sB.base = ob; sB.g = og; }
    }
    // a sealed owner of several Landmarks on the path: ONE locked step per move (maxPerMove = 1), the highest rentBase first (Mãi Lộ has no use limit)
    {
      const s = mkM(); landmark(s, A, 1); landmark(s, B, 1); landmark(s, C, 1); K.addMark(s.S, 1, { id: 'seal', by: 0, untilRound: 99 });
      eq(lk(throwAt(s, 0, D, F), 'mailo').length, 1, `${W} a sealed Mãi Lộ owner of three Landmarks: one locked step per move`);
    }
    // the seal of one owner never changes who else is paid: the sealed owner of the dearest Landmark is told, the unsealed owner of the other one still collects
    {
      const z = mkM(); landmark(z, A, 1); landmark(z, B, 2); z.G.gold = [B]; K.addMark(z.S, 2, { id: 'seal', by: 0, untilRound: 99 });
      const sz = throwAt(z, 0, D, F), tz = sk(sz, 'mailo'), lz = lk(sz, 'mailo');
      ok(lz.length === 1 && lz[0].s === 2 && lz[0].i === B && tz.length === 1 && tz[0].by === 1 && tz[0].i === A, `${W} a sealed owner takes no toll place: ${JSON.stringify([lz, tz])}`);
    }
    // params: maxPerMove 2 gives two tolls, highest first; tollRate
    {
      const T2 = load(board, { skills: { mailo: { params: { maxPerMove: 2, tollRate: 0.2 } } } }), g = mk(T2, { picks: [null, ['mailo', 'bequan'], ['mailo', 'bequan']] });
      landmark(g, A, 1); landmark(g, B, 2); g.G.gold = [B];
      const m2 = sk(throwAt(g, 0, D, F), 'mailo');
      ok(m2.length === 2 && m2[0].i === B && m2[1].i === A && m2[0].money[1][1] === K.share(T2.rentBase(g.G, B), 0.2, 10), `${W} param maxPerMove = 2 / tollRate = 0.2: ${JSON.stringify(m2)}`);
    }
    // the toll stops at the cut: a Landmark behind the trap pays nothing; the one before it pays; the trap square itself pays rent, not a toll
    {
      const t = mkM({ picks: [null, ['mailo', 'diavong'], ['mailo', 'bequan']] });
      landmark(t, A, 2); trap(t, B, 1); landmark(t, B, 1); landmark(t, C, 2); t.rng.queue.skill = [0];
      const stc = throwAt(t, 0, D, F), mm = sk(stc, 'mailo');
      ok(moveOf(stc).to === B && mm.length === 1 && mm[0].i === A, `${W} toll before the cut only: ${JSON.stringify(mm)} to ${moveOf(stc).to}`);
      ok(stc.some(x => x.k === 'pay' && x.i === B && x.why !== 'toll'), `${W} the trap square (a Landmark of the trap's owner) charges rent, not a toll`);
      const t2 = mkM({ picks: [null, ['mailo', 'diavong'], ['mailo', 'bequan']] });
      trap(t2, A, 1); landmark(t2, B, 2); t2.rng.queue.skill = [0];
      ok(sk(throwAt(t2, 0, D, F), 'mailo').length === 0, `${W} a Landmark behind the trap pays no toll`);
    }
    // the mover pays what it has, never debt
    {
      const t = mkM(); landmark(t, A, 1); own(t, STOP, 2, 1); t.G.pl[0].cash = 20; const b = cashes(t), stp = throwAt(t, 0, D, F), m = sk(stp, 'mailo');
      ok(toll > 20 && m.length === 1 && m[0].money[0][1] === -20 && t.G.pl[1].cash === b[1] + 20, `${W} short of cash: pays what it has ${JSON.stringify(m)}`);
      ok(t.G.pl[0].cash >= 0 && t.G.step !== 'debt', `${W} no debt from a toll (cash ${t.G.pl[0].cash}, step ${t.G.step})`);
      const z = mkM(); landmark(z, A, 1); z.G.pl[0].cash = 0; const bz = cashes(z), sz = throwAt(z, 0, D, F);
      ok(sk(sz, 'mailo').length === 0 && z.G.pl[0].cash === 0 && z.G.pl[1].cash === bz[1] && z.G.step !== 'debt', `${W} no cash: no toll step, no debt`);
    }
    // not paid: sealed owner, owner without the skill, own Landmark, a teammate, mortgaged still collects, plague (rent 0), a tour is not a Landmark, a level-4 city
    {
      const s = mkM(); landmark(s, A, 1); K.addMark(s.S, 1, { id: 'seal', by: 0, untilRound: 99 });
      const b = cashes(s); throwAt(s, 0, D, F); ok(sk(s.log.flatMap(e => e.steps), 'mailo').length === 0 && s.G.pl[1].cash === b[1], `${W} a sealed Mãi Lộ owner takes nothing`);
      eq(lk(s.log.flatMap(e => e.steps), 'mailo'), [{ k: 'skill', id: 'mailo', s: 1, outcome: 'blocked', what: 'locked', by: 0, i: A, on: 0 }], `${W} a sealed Mãi Lộ owner: one locked step (square, mover)`);
      const n = mk(T, { picks: [null, ['bequan', 'phongtoa'], null] }); landmark(n, A, 1); ok(sk(throwAt(n, 0, D, F), 'mailo').length === 0, `${W} the owner did not pick Mãi Lộ`);
      const m = mk(T, { picks: [['mailo', 'bequan'], null, null] }); landmark(m, A, 0); ok(sk(throwAt(m, 0, D, F), 'mailo').length === 0, `${W} the mover's own Landmark`);
      const tm = mk(T, { n: 4, mode: 'team', picks: [null, null, null, null] });
      const mate = [1, 2, 3].find(x => tm.T.teamOf(tm.G, x) === tm.T.teamOf(tm.G, 0)), foe = [1, 2, 3].find(x => tm.T.teamOf(tm.G, x) !== tm.T.teamOf(tm.G, 0));
      give(tm, mate, ['mailo', 'bequan']); give(tm, foe, ['mailo', 'bequan']); landmark(tm, A, mate); ok(sk(throwAt(tm, 0, D, F), 'mailo').length === 0, `${W} a teammate's Landmark: no toll`);
      landmark(tm, A, foe); ok(sk(throwAt(tm, 0, D, F), 'mailo').length === 1, `${W} a foe's Landmark in Team Mode: toll`);
      const mo = mkM(); landmark(mo, A, 1); if ('mort' in mo.G.props[A] || true) mo.G.props[A].mort = { amt: 100, from: 1, due: 9 };
      ok(sk(throwAt(mo, 0, D, F), 'mailo').length === 1, `${W} a mortgaged Landmark still collects`);
      const l4 = mkM(); own(l4, A, 1, 4); ok(sk(throwAt(l4, 0, D, F), 'mailo').length === 0, `${W} a level-4 city is not a Landmark`);
      const tourSq = PROPS.find(q => !isC(q) && q > F && q < F + 6);
      if (tourSq !== undefined) { const tr = mkM(); own(tr, tourSq, 1); ok(sk(throwAt(tr, 0, D, F), 'mailo').length === 0, `${W} a tour is not a Landmark`); }
      const pl = mkM(); landmark(pl, A, 1); pl.G.props[A].plague = 999; pl.G.turnNo = 1; ok(T.rentBase(pl.G, A) === 0 && sk(throwAt(pl, 0, D, F), 'mailo').length === 0, `${W} rentBase 0 (plague): the toll rounds to 0, no step`);
      // OPEN POINT: a Bế Quan (zen) mover is not protected from a toll (zen is not read on the path; only reachable with turns >= 2)
      const z = mkM(); landmark(z, A, 1); K.addMark(z.S, 0, { id: 'zen', by: 0, turn: 99 }); ok(sk(throwAt(z, 0, D, F), 'mailo').length === 1, `${W} OPEN POINT: a zen mover still pays the toll`);
    }
    // S2-F (hook H13): a toll counts for Cửu Chuyển (the payer's refund) and fires no Tâm Linh / no other money step; the rules are tested in tests/tycoon_skills_rent.js
    {
      const k = mk(T, { picks: [['kimdan', 'bequan'], ['mailo', 'bequan'], null] }); landmark(k, A, 1); k.G.pl[0].cash = 3000;
      const sk2 = throwAt(k, 0, D, F);
      ok(sk(sk2).every(x => x.id === 'mailo' || x.id === 'kimdan') && sk(sk2, 'mailo').length === 1, `${W} a toll fires at most Cửu Chuyển, no other skill step`);
    }
  }

  // ═══ 6. Tiệt Lộ: net salary, the cut as its own step, consumed once ═══
  {
    const cutMark = (h, by, rate) => K.addMark(h.S, 0, { id: 'salaryCut', by, rate: rate === undefined ? 0.5 : rate });
    const wf = WRAP.wf, wd = WRAP.wd;
    const h = mk(T, { picks: [null, ['tietlo', 'bequan'], null] }); cutMark(h, 1);
    const before = cashes(h), st = throwAt(h, 0, wd, wf), mv = moveOf(st), cut = K.share(T.SALARY, 0.5, 10);
    ok(mv.passGo && mv.salary === T.SALARY - cut, `${W} move.salary is the NET amount (${mv.salary})`);
    eq(sk(st, 'tietlo'), [{ k: 'skill', id: 'tietlo', s: 0, outcome: 'effect', by: 1, money: [[1, cut]] }], `${W} the cut is its own skill step with money`);
    ok(st.indexOf(sk(st, 'tietlo')[0]) === st.indexOf(mv) + 1, `${W} the cut step follows the move step`);
    ok(h.G.pl[0].cash === before[0] + mv.salary && h.G.pl[1].cash === before[1] + cut && fxOf(h, 0, 'salaryCut').length === 0, `${W} cash and the mark consumed`);
    explained(h, 0, before, st.filter(x => x.k !== 'pay'), `${W} Tiệt Lộ`);
    ok(h.metrics.some(e => e.id === 'tietlo' && e.seat === 1 && e.kind === 'trigger' && e.value === cut), `${W} telemetry: trigger of the caster`);
    ok(SQ_OK(st), `${W} step vocabulary`);
    const st2 = throwAt(h, 0, wd, wf);
    ok(moveOf(st2).salary === T.SALARY && sk(st2, 'tietlo').length === 0, `${W} consumed once: the next pass pays the full salary`);
    // after the multipliers (Siêu MC), not Nhà Sưu Tầm's bonus
    const mc = mk(T, { picks: [null, ['tietlo', 'bequan'], null], chars: { 0: 'mc' } }); cutMark(mc, 1);
    const gross = T.r10(T.SALARY * T.BAL.MC_MULT), sm = throwAt(mc, 0, wd, wf);
    ok(moveOf(sm).salary === gross - K.share(gross, 0.5, 10) && sk(sm, 'tietlo')[0].money[0][1] === K.share(gross, 0.5, 10), `${W} the cut is taken after the multiplier (gross ${gross}): ${moveOf(sm).salary}`);
    const co = mk(T, { picks: [null, ['tietlo', 'bequan'], null], chars: { 0: 'collector' } }); cutMark(co, 1); landmark(co, A, 0);
    const sc = throwAt(co, 0, wd, wf), col = sc.find(x => x.k === 'collect');
    ok(col && col.amt === T.COLLECTOR_BONUS * T.landmarks(co.G, 0) && moveOf(sc).salary === T.SALARY - cut, `${W} Nhà Sưu Tầm's bonus is not cut ${JSON.stringify(col)}`);
    // param cutRate
    const T2 = load(board, { skills: { tietlo: { params: { cutRate: 0.3 } } } }), g = mk(T2, { picks: [null, ['tietlo', 'bequan'], null] }); K.addMark(g.S, 0, { id: 'salaryCut', by: 1, rate: 0.3 });
    ok(moveOf(throwAt(g, 0, wd, wf)).salary === T.SALARY - K.share(T.SALARY, 0.3, 10), `${W} the mark carries its rate (cutRate 0.3)`);
    // end to end through the skill: cast, then the target passes Start
    const e = mk(T, { picks: [['tietlo', 'bequan'], null, null] }); accepts(e, 0, { t: 'skill', id: 'tietlo', target: 1 }, `${W} cast`);
    ok(fxOf(e, 1, 'salaryCut').length === 1 && fxOf(e, 1, 'salaryCut')[0].rate === REG.byId.tietlo.params.cutRate, `${W} the mark is on the target`);
    const c0e = e.G.pl[0].cash, se = throwAt(e, 1, wd, wf);
    ok(moveOf(se).salary === T.SALARY - cut && e.G.pl[0].cash === c0e + cut && fxOf(e, 1, 'salaryCut').length === 0, `${W} cast -> target passes Start: the caster gets the cut (${e.G.pl[0].cash})`);
    // a move that does not pass Start keeps the mark; a trap cut before Start keeps it
    const np = mk(T, { picks: [null, ['tietlo', 'diavong'], null] }); cutMark(np, 1); throwAt(np, 0, D, F);
    ok(fxOf(np, 0, 'salaryCut').length === 1, `${W} no pass of Start: the mark stays`);
    const tc = mk(T, { picks: [null, ['tietlo', 'diavong'], null] }); cutMark(tc, 1); trap(tc, WRAP.wp, 1); tc.rng.queue.skill = [0];
    const st3 = throwAt(tc, 0, wd, wf); ok(moveOf(st3).to === WRAP.wp && !moveOf(st3).passGo && fxOf(tc, 0, 'salaryCut').length === 1, `${W} a trap cut before Start: no salary, the mark stays`);
    // OPEN POINT: the cut rounds to 0, or the caster is out: the mark is used up, nothing is taken, no step
    const z = mk(T, { picks: [null, ['tietlo', 'bequan'], null] }); cutMark(z, 1, 0.01); const sz = throwAt(z, 0, wd, wf);
    ok(sk(sz, 'tietlo').length === 0 && moveOf(sz).salary === T.SALARY && fxOf(z, 0, 'salaryCut').length === 0, `${W} OPEN POINT: a cut that rounds to 0 does nothing but the mark is used up`);
    const o = mk(T, { picks: [null, ['tietlo', 'bequan'], null] }); cutMark(o, 1); o.G.pl[1].out = true; const so = throwAt(o, 0, wd, wf);
    ok(sk(so, 'tietlo').length === 0 && moveOf(so).salary === T.SALARY && fxOf(o, 0, 'salaryCut').length === 0, `${W} OPEN POINT: the caster is out: no cut, the mark is used up`);
    // passing Start never touches freeze / lock / zen
    const fz = mk(T, { picks: [null, null, null] }); K.addMark(fz.S, 0, { id: 'freeze', by: 1, turn: 9 }); K.addMark(fz.S, 0, { id: 'lock', by: 1, turn: 9, last: 9 }); K.addMark(fz.S, 0, { id: 'zen', by: 0, turn: 9 });
    const fb = snap(fz.S.pl[0].fx); throwAt(fz, 0, wd, wf);
    ok(snap(fz.S.pl[0].fx) === fb, `${W} passing Start never touches freeze / lock / zen`);
  }

  // ═══ 7. Súc Địa ═══
  {
    const p = REG.byId.sucdia.params, mkS = (o = {}) => mk(T, Object.assign({ picks: [['sucdia', 'bequan'], ['diavong', 'mailo'], ['tietlo', 'mailo']] }, o));
    const h = mkS(), P = h.G.pl[0];
    const want = []; for (let k = p.minSteps; k <= p.maxSteps; k++) want.push({ t: 'skill', id: 'sucdia', opt: k });
    eq(h.T.legalActions(h.G, 0).filter(a => a.id === 'sucdia'), want, `${W} legalActions lists opt ${p.minSteps}..${p.maxSteps}`);
    P.pos = F; h.S.pl[0].fx.length = 0; K.addMark(h.S, 0, { id: 'jailExit' });
    const n = h.log.length, rolls = P.rolls, dice = JSON.stringify(h.G.dice); own(h, F + 3, -1);
    accepts(h, 0, { t: 'skill', id: 'sucdia', opt: 3 }, `${W} sucdia 3`);
    const st = stepsFrom(h, n);
    eq(st.slice(0, 2).map(x => x.k + (x.id || '')), ['skillsucdia', 'move'], `${W} steps: the use, then the move`);
    eq(st[0], { k: 'skill', id: 'sucdia', s: 0, outcome: 'use', n: 3 }, `${W} the use step`);
    ok(moveOf(st).from === F && moveOf(st).to === F + 3 && moveOf(st).n === 3 && moveOf(st).how === undefined, `${W} the move: ${JSON.stringify(moveOf(st))}`);
    ok(P.rolls === rolls && !st.some(x => x.k === 'dice' || x.k === 'boost' || x.k === 'reverse') && JSON.stringify(h.G.dice) === dice && h.G.step !== 'dice', `${W} not a roll: no dice step, P.rolls ${P.rolls}`);
    ok(fxOf(h, 0, 'jailExit').length === 1, `${W} Q10: Súc Địa does not consume the jailExit mark`);
    ok(h.G.again === false && h.G.doubles === 0 && h.S.pl[0].rollSkill === true, `${W} counts as a non-double move that used the roll`);
    ok(h.metrics.some(e => e.id === 'sucdia' && e.kind === 'use' && e.value === 3), `${W} telemetry: use`);
    refused(h, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} sucdia again (once per match)`);
    // refusals: bad operands, windows
    const r = mkS();
    for (const [a, m] of [[{ t: 'skill', id: 'sucdia' }, 'no opt'], [{ t: 'skill', id: 'sucdia', opt: 0 }, 'opt 0'], [{ t: 'skill', id: 'sucdia', opt: p.maxSteps + 1 }, 'opt too big'], [{ t: 'skill', id: 'sucdia', opt: -2 }, 'negative'],
      [{ t: 'skill', id: 'sucdia', opt: 2.5 }, 'fraction'], [{ t: 'skill', id: 'sucdia', opt: '3' }, 'string'], [{ t: 'skill', id: 'sucdia', opt: null }, 'null'], [{ t: 'skill', id: 'sucdia', opt: 2, target: 1 }, 'stray target'],
      [{ t: 'skill', id: 'sucdia', opt: 2, i: A }, 'stray i']]) refused(r, 0, a, `${W} ${m}`);
    refused(r, 1, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} not the picker`);
    r.G.pl[0].jail = 1; r.G.step = 'jail'; refused(r, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} in Côn Đảo`); r.G.pl[0].jail = 0; r.G.step = 'roll';
    r.G.again = true; r.G.doubles = 1; refused(r, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} only before the first roll (extra roll after doubles)`); r.G.again = false; r.G.doubles = 0;
    r.G.step = 'dice'; r.G.roll = { d: [1, 2], par: null, power: null, jail: false, stage: 1 }; refused(r, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} not at the dice step`); delete r.G.roll; r.G.step = 'roll';
    r.G.auc = {}; refused(r, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} during an auction`); delete r.G.auc;
    K.addMark(r.S, 0, { id: 'seal', by: 1, untilRound: 99 }); refused(r, 0, { t: 'skill', id: 'sucdia', opt: 2 }, `${W} sealed`);
    // a second replace-the-roll skill in the same turn
    const t2 = mkS({ picks: [['sucdia', 'bequan'], null, null] }); accepts(t2, 0, { t: 'skill', id: 'sucdia', opt: 1 }, `${W} sucdia 1`); ok(t2.G.turn !== 0 || t2.G.step === 'visit' || t2.G.step === 'pick', `${W} (turn goes on or a landing is pending)`);
    // Racer / Dancer / Ngộ Không: no character dice effect
    const rc = mkS({ chars: { 0: 'racer' }, picks: [['sucdia', 'bequan'], null, null] }); rc.rng.queue.proc = [0]; rc.G.pl[0].pos = F; own(rc, F + 3, -1);
    const sr = (use(rc, 0, { t: 'skill', id: 'sucdia', opt: 3 }), stepsFrom(rc, 0));
    ok(moveOf(sr).n === 3 && !sr.some(x => x.k === 'boost') && rc.G.pl[0].rolls === 0, `${W} Tay Đua: not doubled, not counted`);
    const dn = mkS({ chars: { 0: 'dancer' }, picks: [['sucdia', 'bequan'], null, null] }); dn.rng.queue.proc = [0]; dn.G.pl[0].pos = F; own(dn, F + 3, -1);
    const sd = (use(dn, 0, { t: 'skill', id: 'sucdia', opt: 3 }), stepsFrom(dn, 0));
    ok(moveOf(sd).n === 3 && !sd.some(x => x.k === 'reverse') && !dn.G.pl[0].danced && dn.rng.queue.proc.length === 1, `${W} Vũ Công: not reversed, no draw, the first real roll still reverses later`);
    // a Súc Địa move goes through moveBy: trap, toll, salary + Tiệt Lộ, passing effects
    const tr = mkS({ picks: [['sucdia', 'bequan'], ['diavong', 'mailo'], null] }); tr.G.pl[0].pos = SG.f; trap(tr, SG.x, 1); tr.rng.queue.skill = [0]; own(tr, SG.stop, 2, 1);
    const sT = (use(tr, 0, { t: 'skill', id: 'sucdia', opt: 4 }), stepsFrom(tr, 0));
    ok(moveOf(sT).to === SG.x && moveOf(sT).n === SG.x - SG.f && !tr.S.traps[SG.x] && sk(sT, 'diavong').length === 1, `${W} Súc Địa is cut by a trap: ${JSON.stringify(moveOf(sT))}`);
    const tl = mkS({ picks: [['sucdia', 'bequan'], ['mailo', 'bequan'], null] }); tl.G.pl[0].pos = SG.f; landmark(tl, SG.x, 1); own(tl, SG.stop, -1);
    const sL = (use(tl, 0, { t: 'skill', id: 'sucdia', opt: 4 }), stepsFrom(tl, 0));
    ok(sk(sL, 'mailo').length === 1 && sk(sL, 'mailo')[0].i === SG.x, `${W} Súc Địa pays a toll`);
    const sa = mkS({ picks: [['sucdia', 'bequan'], ['tietlo', 'bequan'], null] }); K.addMark(sa.S, 0, { id: 'salaryCut', by: 1, rate: 0.5 });
    sa.G.pl[0].pos = N - 2; const bsa = cashes(sa), sS = (use(sa, 0, { t: 'skill', id: 'sucdia', opt: 4 }), stepsFrom(sa, 0)), cu = K.share(T.SALARY, 0.5, 10);
    ok(moveOf(sS).passGo && moveOf(sS).salary === T.SALARY - cu && sk(sS, 'tietlo').length === 1 && sa.G.pl[1].cash === bsa[1] + cu && sa.S.pl[0].laps === 1, `${W} Súc Địa passes Start: net salary and the Tiệt Lộ split`);
    const col = mkS({ chars: { 0: 'collector' }, picks: [['sucdia', 'bequan'], null, null] }); landmark(col, A, 0); col.G.pl[0].pos = N - 2;
    const sCo = (use(col, 0, { t: 'skill', id: 'sucdia', opt: 4 }), stepsFrom(col, 0));
    ok(sCo.some(x => x.k === 'collect'), `${W} Súc Địa through Start: the passing effects (Nhà Sưu Tầm) fire`);
    const po = mkS({ chars: { 0: 'police' }, picks: [['sucdia', 'bequan'], null, null] }); po.G.pl[0].pos = F; po.G.pl[1].pos = F + 2; po.rng.queue.proc = [0]; own(po, F + 3, -1);
    use(po, 0, { t: 'skill', id: 'sucdia', opt: 3 }); ok(po.G.pl[1].jail === 1, `${W} Súc Địa: police fires`);
    // params minSteps / maxSteps
    const T2 = load(board, { skills: { sucdia: { params: { minSteps: 2, maxSteps: 6 } } } }), g = mk(T2, { picks: [['sucdia', 'bequan'], null, null] });
    eq(T2.legalActions(g.G, 0).filter(a => a.id === 'sucdia').map(a => a.opt), [2, 3, 4, 5, 6], `${W} params minSteps 2 / maxSteps 6`);
    refused(g, 0, { t: 'skill', id: 'sucdia', opt: 1 }, `${W} below minSteps`);
    // exactness over a universe, on copies of G
    {
      const ex = mkS(), univ = [{ t: 'go' }];
      for (let o = -2; o <= 8; o++) univ.push({ t: 'skill', id: 'sucdia', opt: o });
      univ.push({ t: 'skill', id: 'sucdia' }, { t: 'skill', id: 'sucdia', opt: 2, target: 1 }, { t: 'skill', id: 'sucdia', opt: 2, i: A }, { t: 'skill', id: 'sucdia', target: 1 });
      const states = [['start', g0 => g0], ['jail', g0 => { g0.pl[0].jail = 1; g0.step = 'jail'; }], ['again', g0 => { g0.again = true; g0.doubles = 1; }], ['other turn', g0 => { g0.turn = 1; }], ['used', g0 => { exhaust(g0.skills, 0, 'sucdia'); }],
        ['sealed', g0 => { g0.skills.pl[0].fx.push({ id: 'seal', by: 1, untilRound: 99 }); }], ['visit', g0 => { g0.step = 'visit'; g0.visit = { i: A, mode: 'buy' }; }]];
      let listedN = 0;
      for (const [name, f] of states) {
        const g0 = JSON.parse(JSON.stringify(ex.G)); f(g0);
        const wantL = T.legalActions(g0, g0.turn).filter(a => a.id === 'sucdia').map(key).sort(), got = [];
        T.setTelemetry(null);
        for (const a of univ) { const g1 = JSON.parse(JSON.stringify(g0)), ct = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }); ct.setG(g1); const sq = g1.seq, bf = snap(g1); ct.apply(g1.turn, a); ct.stop(); if (g1.seq !== sq) { if (a.id === 'sucdia') got.push(key(a)); } else if (snap(g1) !== bf) fail(`${W} refused ${key(a)} left a trace (${name})`); }
        bind(ex);
        eq(got.sort(), wantL, `${W} legalActions exactness for sucdia (${name})`); listedN += wantL.length;
      }
      ok(listedN === p.maxSteps - p.minSteps + 1, `${W} only the start state lists Súc Địa (${listedN})`);
    }
  }

  // ═══ 8. flights are exempt; a bus ride is a step move ═══
  {
    const mkF = () => mk(T, { picks: [null, ['mailo', 'diavong'], ['mailo', 'diavong']] });
    // Dân Chơi's flight to the festival square (moveBy with how 'fly'): a Landmark and a trap on the way
    let sq = null;
    for (let q = 1; q < N && sq === null; q++) { if (!isP(q) || q === T.FEST_POS) continue; const between = []; for (let k = 1; k < (T.FEST_POS - q + N) % N; k++) between.push((q + k) % N); const pp = between.filter(isP); if (isC(q) && pp.length >= 2 && between.filter(isC).length >= 2 && (T.FEST_POS - q + N) % N < N - 2) sq = { q, pp, cc: between.filter(isC) }; }
    ok(!!sq, `${W} no geometry for the flight`);
    if (sq) {
      const h = mkF(); landmark(h, sq.cc[0], 1); trap(h, sq.cc[1], 2); h.rng.queue.skill = [0]; own(h, sq.q, -1);
      h.G.turn = 0; h.G.step = 'visit'; h.G.visit = { i: sq.q, mode: 'buy' }; h.G.pl[0].pos = sq.q; h.G.party = 0; h.G.partyGo = false;
      const b = cashes(h), n = h.log.length; bind(h); h.ctl.apply(0, { t: 'buy', lv: 1 });
      const st = stepsFrom(h, n), fl = st.find(x => x.k === 'move' && x.how === 'fly');
      ok(fl && fl.to === T.FEST_POS && fl.fly === true && fl.plane === false, `${W} partyJump flew to the festival ${JSON.stringify(fl)}`);
      ok(sk(st).length === 0 && h.S.traps[sq.cc[1]] && h.rng.queue.skill.length === 1, `${W} partyJump ignores traps and tolls (no skill step, the trap stays, no draw)`);
      ok(h.G.pl[1].cash === b[1], `${W} partyJump: the Landmark owner got nothing`);
    }
    // jumpTo (Di Hình / Tâm Hữu) and flyTo (Phi Công / Vé máy bay): no scan
    const j = mkF(); landmark(j, A, 1); trap(j, B, 2); j.rng.queue.skill = [0]; j.G.pl[0].pos = F; own(j, STOP, -1);
    const js = []; bind(j); j.ctl.jumpTo(0, STOP, js);
    ok(moveOf(js).how === 'fly' && moveOf(js).passGo === false && sk(js).length === 0 && j.S.traps[B] && j.rng.queue.skill.length === 1, `${W} jumpTo: no trap, no toll, no draw`);
    const f = mkF(); landmark(f, A, 1); trap(f, B, 2); f.rng.queue.skill = [0]; f.G.pl[0].pos = F; f.G.pl[0].fly = true; f.G.step = 'pick'; f.G.pick = { kind: 'fly', opts: [STOP], optional: true, data: null };
    const nf = f.log.length; use(f, 0, { t: 'pick', i: STOP }); const fs = stepsFrom(f, nf);
    ok(fs.some(x => x.k === 'move' && x.fly) && sk(fs).length === 0 && f.S.traps[B], `${W} a flight ticket (flyTo): no trap, no toll`);
    // a bus ride is a step move: a Landmark on the way pays, a trap cuts
    const b = mkF(); landmark(b, A, 1); b.G.pl[0].pos = F; b.G.pl[0].bus = true; b.G.step = 'pick'; b.G.pick = { kind: 'bus', opts: [STOP], optional: true, data: null }; own(b, STOP, -1);
    const nb = b.log.length; use(b, 0, { t: 'pick', i: STOP }); const bs = stepsFrom(b, nb);
    ok(sk(bs, 'mailo').length === 1 && moveOf(bs).how === 'bus', `${W} a bus ride pays the toll of a Landmark it passes`);
    const bt = mkF(); trap(bt, B, 2); bt.rng.queue.skill = [0]; bt.G.pl[0].pos = F; bt.G.pl[0].bus = true; bt.G.step = 'pick'; bt.G.pick = { kind: 'bus', opts: [STOP], optional: true, data: null }; own(bt, STOP, -1);
    const nbt = bt.log.length; use(bt, 0, { t: 'pick', i: STOP }); ok(moveOf(stepsFrom(bt, nbt)).to === B && !bt.S.traps[B], `${W} a bus ride is cut by a trap`);
    // backward (Vũ Công): the scan goes the other way, passGo for a backward pass of Start
    let back = null;
    for (let f0 = 8; f0 < N && !back; f0++) { const path = [1, 2, 3, 4, 5].map(k => f0 - k).filter(isP); if (path.length >= 2 && isC(f0 - 6) && f0 + 0 < N) back = { f0, a: path[0], b: path[1], stop: f0 - 6 }; }
    ok(!!back, `${W} no backward geometry`);
    if (back) {
      const d = mk(T, { picks: [null, ['mailo', 'diavong'], ['mailo', 'bequan']], chars: { 0: 'dancer' } });
      landmark(d, back.a, 2); trap(d, back.b, 1); d.rng.queue.skill = [0]; d.rng.queue.proc = [0]; own(d, back.stop, -1);
      const sd = throwAt(d, 0, [2, 4], back.f0), mv = moveOf(sd);
      ok(mv.n === -(back.f0 - back.b) && mv.to === back.b && sk(sd, 'diavong').length === 1 && sk(sd, 'mailo').length === 1 && sk(sd, 'mailo')[0].i === back.a, `${W} backward move: cut at the trap, the Landmark before it pays ${JSON.stringify(mv)}`);
    }
  }

  // ═══ 9. cash conservation: the steps explain every cash change of a move ═══
  {
    const h = mk(T, { picks: [null, ['tietlo', 'mailo'], ['mailo', 'diavong']] });
    K.addMark(h.S, 0, { id: 'salaryCut', by: 1, rate: 0.5 }); landmark(h, WRAP.wp, 2);
    const before = cashes(h), st = throwAt(h, 0, WRAP.wd, WRAP.wf);
    ok(sk(st, 'mailo').length === 1 && sk(st, 'tietlo').length === 1, `${W} toll and cut in one move`);
    explained(h, 0, before, st.filter(x => !['pay', 'build', 'buyTour'].includes(x.k)), `${W} toll + Start + cut in one move`);
  }

  // ═══ 10. games with no skill in use equal the skills-off game ═══
  {
    for (const [seed, n, mode] of [[11, 4, 'solo'], [12, 3, 'solo'], [13, 4, 'team']]) {
      const run = (seats, o, E = T) => { const r = runGame(E, { seed, seats, opts: Object.assign({ mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined }, o) }); const G = JSON.parse(JSON.stringify(r.G)); delete G.skills; delete G.skillsOn; G.seats.forEach(x => { if (x) { delete x.name; delete x.skills; } }); return { r, g: JSON.stringify(G) }; };
      const off = run(botSeats(T, n), {}), empty = run(botSeats(T, n), { skills: { picks: 'none' } });
      const picked = botSeats(T, n); picked.forEach(x => { if (x) x.skills = ['dihinh', 'dieuthu']; }); const on = noDihinh(T, () => run(picked, { skills: true })); // passive picks that act nowhere yet: the built-in computer uses actives since S3
      for (const [name, x] of [['empty picks', empty], ['passive picks that do nothing', on]]) ok(x.r.hash === off.r.hash && x.g === off.g && x.r.turns === off.r.turns && JSON.stringify(x.r.steps) === JSON.stringify(off.r.steps), `${W} ${mode} seed ${seed}: ${name} differs from the skills-off game`);
      ok(off.r.phase === 'over', `${W} the games finished`);
    }
  }
}

// ═══ 11. fuzz: random legal skills games (Súc Địa, traps, Tiệt Lộ, Mãi Lộ among the picks) finish with no refused action ═══
const OUT = ['use', 'effect', 'end', 'blocked'];
for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS, W = `[${board}]`, st = { games: 0, finished: 0, refused: 0, decisions: 0, trap: 0, toll: 0, cut: 0, sucdia: 0, tollPaid: 0 };
  const play = (seed, mode, n) => {
    const seats = botSeats(T, n), rng = makeRng('move/' + board + '/' + seed);
    const mixes = [['sucdia', 'diavong'], ['mailo', 'tietlo'], ['sucdia', 'mailo'], ['diavong', 'tietlo'], ['sucdia', 'tietlo'], ['mailo', 'diavong']];
    seats.forEach((x, k) => { if (x) x.skills = mixes[(seed + k) % mixes.length]; });
    const decide = (G, s, legal) => {
      st.decisions++;
      if (!legal.length) { fail(`${W} fuzz: no legal action for seat ${s} at step ${G.step}`); return null; }
      const sk2 = legal.filter(a => a.t === 'skill');
      if (sk2.length && rng.random('use') < 0.8) return sk2[Math.floor(rng.random('which') * sk2.length)];
      const pref = legal.filter(a => ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay', 'go'].includes(a.t));
      const pool = pref.length && rng.random('mix') < 0.9 ? pref : legal.filter(a => a.t !== 'skill');
      return pool[Math.floor(rng.random('choice') * pool.length)] || legal[0];
    };
    let refusedHere = 0;
    const r = runGame(T, { seed, seats, onMetric: () => {}, opts: { mortOn: true, aucOn: true, loanOn: true, skills: true, mode: mode === 'team' ? 'team' : undefined }, decide,
      onReject: (s, a) => { refusedHere++; fail(`${W} fuzz ${mode} seed ${seed}: decide action refused ${JSON.stringify(a)}`); },
      onCommit: (ev, G) => {
        G.pl.forEach((P, s) => { if (P && P.cash < 0) fail(`${W} fuzz: negative cash seat ${s} (${P.cash})`); });
        const steps = ev.steps || [];
        steps.forEach((x, i) => {
          if (x.k === 'move' && x.how !== 'fly' && x.salary > 0) { /* salary may be net */ }
          if (x.k !== 'skill') return;
          if (!REG.byId[x.id] || !OUT.includes(x.outcome) || Object.keys(x).some(f => !(['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'mode', 'waived', 'amt', 'ward'].includes(f)))) fail(`${W} fuzz: bad skill step ${JSON.stringify(x)}`);
          if (x.id === 'sucdia' && x.outcome === 'use') st.sucdia++;
          if (x.id === 'diavong' && x.outcome === 'effect' && x.what === 'trap') st.trap++;
          if (x.id === 'mailo') { st.toll++; const [[a, da], [b, db]] = x.money; if (a !== x.s || b !== x.by || da !== -db || da >= 0) fail(`${W} fuzz: bad toll step ${JSON.stringify(x)}`); }
          if (x.id === 'tietlo' && x.outcome === 'effect' && x.what !== 'recharge') { st.cut++; if (!(steps[i - 1] && steps[i - 1].k === 'move' && steps[i - 1].s === x.s && x.money.length === 1 && x.money[0][0] === x.by && x.money[0][1] > 0)) fail(`${W} fuzz: bad cut step ${JSON.stringify(steps.slice(Math.max(0, i - 1), i + 1))}`); }
        });
      } });
    st.games++; if (r.phase === 'over') st.finished++; st.refused += refusedHere;
    if (JSON.stringify(JSON.parse(JSON.stringify(r.G))) !== JSON.stringify(r.G)) fail(`${W} fuzz: final G does not survive JSON`);
  };
  const games = [];
  for (let seed = 1; seed <= 16; seed++) games.push(['solo', seed, 2 + (seed % Math.min(3, T.NS - 1))]);
  for (let seed = 1; seed <= 8; seed++) games.push(['team', seed, 4]);
  for (const [mode, seed, n] of games) play(seed, mode, n);
  ok(st.finished === st.games && st.refused === 0, `${W} fuzz: ${st.finished}/${st.games} finished, ${st.refused} refused`);
  ok(st.sucdia > 0 && st.trap > 0 && st.cut > 0, `${W} fuzz exercised Súc Địa ${st.sucdia}, trap hits ${st.trap}, Tiệt Lộ cuts ${st.cut}`);
  console.log(`${board}: ${st.games} fuzz games (${st.finished} finished, ${st.refused} refused), ${st.decisions} decisions; Súc Địa ${st.sucdia}, trap hits ${st.trap}, tolls ${st.toll}, Tiệt Lộ cuts ${st.cut}`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
// helper used above (hoisted): give a seat its two picks in a hand-built game
function give(h, s, ids) { h.S.pl[s].ids = ids; }
