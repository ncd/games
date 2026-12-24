// Sốt Đất (cuucung, ENG-4): what consumes the hot mark and what does not, on all three boards. Pipeline numbers are in tycoon_skills_rent.js (section 1) and tycoon_skills_s8.js (section 4),
// lifecycle (owner change, bankruptcy, mortgage, sale) in tycoon_skills_rent.js section 5 and tycoon_skills_hooks.js.
//   node tests/tycoon_skills_hot.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const fs = require('fs'), path = require('path');
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const ALLOWED = ['k', 'id', 's', 'outcome', 'on', 'i', 'blocked', 'reflected', 'what', 'why', 'by', 'd', 'n', 'card', 'money', 'void', 'gain', 'mult', 'eased', 'left', 'src', 'from', 'base', 'bonus', 'g', 'color', 'gname', 'dir']; // payload fields of design §3.5

// ── harness (same idea as tests/tycoon_skills_move.js) ──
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
const lk = (steps, id) => steps.filter(x => x.k === 'skill' && x.outcome === 'blocked' && (!id || x.id === id)); // the `blocked` / what 'locked' steps (U2: a passive that did not fire because its holder is sealed)
const eqj = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
const SQ_OK = steps => steps.filter(x => x.k === 'skill').every(x => Object.keys(x).every(f => ALLOWED.includes(f)) && ['use', 'effect', 'end', 'blocked'].includes(x.outcome));
const place = (h, s, id, i) => { const G = h.G; G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.pl[s].jail = 0; ok(use(h, s, { t: 'skill', id, i }), `placing ${id} on ${i} by ${s}`); };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const c1 = T => T.CITIES.find(i => i >= 8); // a city the tests keep for a second property


for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, CITIES = T.CITIES, SQ = T.SQ, P = T.SKILLS.byId.cuucung.params;
  const X = CITIES.find(i => i >= 14 && SQ[i].g >= 2), F = X - 6, D = [2, 4];
  const hotEffects = st => sk(st, 'cuucung').filter(x => x.outcome === 'effect' && x.what === 'hot'), hotEnds = st => sk(st, 'cuucung').filter(x => x.outcome === 'end' && x.what === 'hot');
  const setup = (o = {}) => { const h = mk(T, Object.assign({ n: 3, picks: [null, ['cuucung', 'tauhoa'], null], chars: { 0: 'boss', 1: 'boss', 2: 'boss' } }, o)); h.G.pl[0].cash = 4000; h.G.pl[2].cash = 4000; return h; };
  const rent = (st, s) => { const r = st.filter(x => x.k === 'pay' && x.why === 'rent' && x.s === s); return r.length === 1 ? r[0].amt : null; };

  // activation through the rules: window roll, own city / tour, not mortgaged, the holder's own square only
  { const h = setup(); own(h, X, 1, 4); const n = h.log.length;
    h.G.turn = 1; h.G.step = 'roll';
    ok(T.skillWhy(h.G, 1, { id: 'cuucung', i: X }) === null, `${W} activation: own city, roll window`);
    ok(T.skillWhy(h.G, 1, { id: 'cuucung', i: F }) !== null && T.skillWhy(h.G, 1, { id: 'cuucung' }) !== null, `${W} activation: a square that is not mine, or no square, is refused`);
    ok(use(h, 1, { t: 'skill', id: 'cuucung', i: X }), `${W} activation accepted`);
    eq(h.S.wards[X], { owner: 1 }, `${W} the mark is { owner } with no end by laps`); eq(sk(stepsFrom(h, n)).map(x => [x.outcome, x.i]), [['use', X]], `${W} the use step`);
    ok(T.legalActions(h.G, 1).every(a => !(a.t === 'skill' && a.id === 'cuucung')), `${W} no second use before a charge returns`);
    ok(T.skillWhy(h.G, 1, { id: 'cuucung', i: X }) !== null, `${W} the same square twice is refused`); }
  // legalActions lists every own property (city or tour, not mortgaged) as an action
  { const h = setup(); own(h, X, 1, 4); h.G.turn = 1; h.G.step = 'roll'; const acts = T.legalActions(h.G, 1).filter(a => a.t === 'skill' && a.id === 'cuucung');
    ok(acts.length === T.PROPS.filter(i => h.G.props[i].owner === 1 && !h.G.props[i].mort).length && acts.some(a => a.i === X), `${W} legalActions: one action per own property`); }
  // consumed by an opponent's stop: the next foe pays the plain rent
  { const h = setup(); own(h, X, 1, 4); h.S.wards[X] = { owner: 1 }; const base = T.rentBase(h.G, X), want = T.r10(base * (1 + P.rentUp));
    let st = throwAt(h, 0, D, F); eq(rent(st, 0), want, `${W} the first foe pays the raised rent`); eq(hotEffects(st).length, 1, `${W} one effect step`); eq(hotEnds(st).map(x => x.why), ['used'], `${W} ended: used`);
    ok(!h.S.wards[X], `${W} the mark is gone`); st = throwAt(h, 2, D, F); eq(rent(st, 2), base, `${W} the next foe pays the plain rent`); eq(sk(st, 'cuucung').length, 0, `${W} no step for the next foe`); }
  // not consumed: the owner stops, a pass-through, a foe who lands elsewhere
  { const h = setup(); own(h, X, 1, 4); h.S.wards[X] = { owner: 1 };
    let st = throwAt(h, 1, D, F); ok(h.S.wards[X] && sk(st, 'cuucung').length === 0, `${W} the owner stopping on his own hot square keeps it`);
    st = throwAt(h, 0, [3, 4], X - 3); ok(h.G.pl[0].pos !== X && h.S.wards[X] && sk(st, 'cuucung').filter(x => x.outcome !== 'effect' || x.what !== 'recharge').length === 0, `${W} passing through without stopping keeps it`);
    st = throwAt(h, 0, [1, 2], F); ok(h.G.pl[0].pos !== X && h.S.wards[X], `${W} stopping short keeps it`); }
  // an ally (Team Mode) stopping on the owner's hot square: no rent, the mark stays
  { const tm = mk(T, { n: 4, mode: 'team', picks: [null, ['cuucung', 'tauhoa'], null, null], chars: { 0: 'boss', 1: 'boss', 2: 'boss', 3: 'boss' } });
    const mate = [0, 2, 3].find(x => T.teamOf(tm.G, x) === T.teamOf(tm.G, 1)), foe = [0, 2, 3].find(x => T.teamOf(tm.G, x) !== T.teamOf(tm.G, 1));
    own(tm, X, 1, 4); tm.S.wards[X] = { owner: 1 }; tm.G.pl[mate].cash = 4000; tm.G.pl[foe].cash = 4000;
    let st = throwAt(tm, mate, D, F); ok(st.some(x => x.k === 'norent' && x.ally) && tm.S.wards[X] && sk(st, 'cuucung').length === 0, `${W} Team: an ally stopping keeps the mark and pays nothing`);
    st = throwAt(tm, foe, D, F); ok(!tm.S.wards[X] && hotEffects(st).length === 1 && rent(st, foe) === T.r10(T.rentBase(tm.G, X) * (1 + P.rentUp)), `${W} Team: a foe consumes it and pays the raised rent`); }
  // re-activation: needs a charge; moves the mark (old square ends with why moved); one mark per holder
  { const h = setup(); own(h, X, 1, 4); const Y = CITIES.find(i => i !== X && i > 8 && SQ[i].g !== SQ[X].g) ; own(h, Y, 1, 1); place(h, 1, 'cuucung', X);
    ok(T.skillWhy(h.G, 1, { id: 'cuucung', i: Y }) !== null, `${W} re-activation without a returned charge is refused`);
    h.S.pl[1].used = {}; delete h.S.pl[1].rc; const n = h.log.length; place(h, 1, 'cuucung', Y); const st = stepsFrom(h, n);
    ok(!h.S.wards[X] && h.S.wards[Y] && Object.keys(h.S.wards).length === 1, `${W} the mark moved to the new square`); eq(sk(st, 'cuucung').map(x => [x.outcome, x.what, x.i, x.why]), [['use', undefined, Y, undefined], ['end', 'hot', X, 'moved']], `${W} use then end (moved)`);
    const st2 = throwAt(h, 0, D, F); eq(rent(st2, 0), T.rentBase(h.G, X), `${W} the old square is plain again`); }
  // lock / seal interplay: a locked or sealed holder keeps his mark working; a sealed holder cannot activate
  { const h = setup(); own(h, X, 1, 4); h.S.wards[X] = { owner: 1 }; mark(h, 1, { id: 'lock', by: 0, turn: 9 }); mark(h, 1, { id: 'seal', by: 2, untilRound: 99 });
    const st = throwAt(h, 0, D, F); ok(hotEffects(st).length === 1 && rent(st, 0) === T.r10(T.rentBase(h.G, X) * (1 + P.rentUp)), `${W} a locked and sealed holder's mark still acts`);
    const h2 = setup(); own(h2, X, 1, 4); h2.G.turn = 1; h2.G.step = 'roll'; mark(h2, 1, { id: 'seal', by: 2, untilRound: 99 }); ok(T.skillWhy(h2.G, 1, { id: 'cuucung', i: X }) === 'sealed', `${W} a sealed holder cannot activate`); }
  // the Kiến Trúc Sư pull: the foe pulled onto the hot Biểu tượng pays the raised rent and uses the mark up
  { const h = setup({ chars: { 0: 'boss', 1: 'architect', 2: 'boss' } }); own(h, X, 1, 4); h.S.wards[X] = { owner: 1 }; h.G.pl[1].cash = 9000; h.G.pl[1].laps = 1; h.G.pl[1].pos = X; h.G.pl[0].pos = (X - 2 + T.N) % T.N; h.G.pl[0].cash = 4000;
    h.G.turn = 1; h.G.step = 'visit'; h.G.visit = { i: X, mode: 'upgrade' }; const n = h.log.length, c0 = h.G.pl[0].cash; const did = use(h, 1, { t: 'buy', lv: 5 }); const st = stepsFrom(h, n);
    if (did && st.some(x => x.k === 'pull' && x.v === 0)) { ok(!h.S.wards[X] && hotEffects(st).length === 1 && c0 - h.G.pl[0].cash === st.find(x => x.k === 'pull' && x.v === 0).amt, `${W} the pull uses the hot mark up and takes the raised rent`); ok(SQ_OK(st), `${W} step vocabulary`); }
    else ok(false, `${W} the pull did not happen (${JSON.stringify(st.map(x => x.k))})`); }
  // the computer: picks the own property foes can reach with the highest rent; skills off / no skill: nothing
  { const h = setup({ picks: [null, ['cuucung', 'bequan'], null] }); own(h, X, 1, 4); const Z = CITIES.find(i => i !== X && i >= 4); own(h, Z, 1, 1); h.G.pl[0].pos = (X - 6 + T.N) % T.N; h.G.pl[2].pos = (X - 5 + T.N) % T.N; h.G.turn = 1; h.G.step = 'roll';
    const a = T.botSkillPick(h.G, 1); ok(a && a.id === 'cuucung' && a.i === X, `${W} computer: the dearest reachable own property (${JSON.stringify(a)})`);
    h.S.wards[X] = { owner: 1 }; h.S.pl[1].used = {}; delete h.S.pl[1].rc; const b = T.botSkillPick(h.G, 1); ok(!b || b.id !== 'cuucung' || b.i !== X, `${W} computer: an existing mark is not re-placed on the same square`); }
}
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
