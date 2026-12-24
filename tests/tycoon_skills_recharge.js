// Skill recharge cadence in the engine (P1, docs/design/skills-engine-integration.md §9.12): a skill of `per: 'recharge'` regains one use
// `rechargeRounds` table rounds after the use (`rechargeLate` rounds when the use was in round `lateRound` or later), the `recharge` step and the
// telemetry event at the round change, the computer's rules read the charges, skills off / empty picks show nothing.
//   node tests/tycoon_skills_recharge.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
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
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'human', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 60, 'base', Object.assign({ skills: true, noEv: true, mortOn: true, aucOn: true, loanOn: false }, o.opts));
  const log = [], metrics = [];
  const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics, n };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const act = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const steps = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const recharges = st => st.filter(x => x.k === 'skill' && x.what === 'recharge');
// a whole table round: every seat ends its turn (seat 0 .. n - 1), the last one closes the round
function endRound(h) {
  const n0 = h.log.length;
  for (let s = 0; s < h.n; s++) { if (h.G.pl[s].out) continue; h.G.turn = s; h.G.step = 'end'; h.G.again = false; h.G.doubles = 0; h.G.debt = null; h.G.auc = null; act(h, s, { t: 'end' }); }
  return steps(h, n0);
}
// the round of the table is G.round; set both (the state follows G.round in tickRound)
function setRound(h, r) { h.G.round = r; h.S.round = r; }
function useAt(h, id, r) { setRound(h, r); h.G.turn = 0; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; h.S.pl[0].rollSkill = false; return act(h, 0, { t: 'skill', id }); }
// play rounds r+1 .. until the charge is back; returns the round the recharge step came in (or null after `max` rounds)
function waitBack(h, from, id, max) {
  for (let r = from + 1; r <= from + max; r++) {
    const st = endRound(h);
    if (h.G.round !== r) { fail(`round counter ${h.G.round}, expected ${r}`); return null; }
    const rc = recharges(st).filter(x => x.id === id && x.s === 0);
    if (rc.length) { eq(rc, [{ k: 'skill', id, s: 0, outcome: 'effect', what: 'recharge', n: 1 }], `${id}: the recharge step`); return r; }
    if (K.usesLeft(h.S, K.REGISTRY, 0, id) !== 0) fail(`${id}: charge back at round ${r} without a recharge step`);
  }
  return null;
}

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`;
  // the cadence of a normal skill: used in round 3 comes back at the start of round 11 (8 rounds), not before
  for (const [id, round, wait] of [['hoathach', 3, 8], ['hoathach', 19, 8], ['hoathach', 20, 4], ['hoathach', 33, 4], ['bequan', 3, 8]]) {
    const h = mk(T, { picks: [[id, id === 'hoathach' ? 'bequan' : 'hoathach'], null, null] });
    ok(useAt(h, id, round), `${W} ${id} used in round ${round}`);
    eq(K.usesLeft(h.S, K.REGISTRY, 0, id), 0, `${W} ${id}: spent`);
    eq(K.nextCharge(h.S, 0, id), round + wait, `${W} ${id}: used in round ${round} is due in round ${round + wait}`);
    ok(!h.T.legalActions(h.G, 0).some(a => a.t === 'skill' && a.id === id), `${W} ${id}: not listed while spent`);
    const back = waitBack(h, round, id, wait + 3);
    eq(back, round + wait, `${W} ${id}: used in round ${round}, back in round ${round + wait}`);
    eq(K.usesLeft(h.S, K.REGISTRY, 0, id), 1, `${W} ${id}: usable again`);
    h.G.turn = 0; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; h.S.pl[0].rollSkill = false;
    ok(h.T.legalActions(h.G, 0).some(a => a.t === 'skill' && a.id === id), `${W} ${id}: listed again`);
    eq(h.metrics.filter(e => e.kind === 'recharge' && e.id === id && e.seat === 0).length, 1, `${W} ${id}: one telemetry event of kind recharge`);
    ok(act(h, 0, { t: 'skill', id }), `${W} ${id}: the second use is accepted`);
  }
  // control class: 10 rounds, 5 from round 20
  for (const [round, wait] of [[2, 10], [19, 10], [20, 5]]) {
    const h = mk(T, { picks: [['dinhthan', 'bequan'], null, null] });
    // frozen target: seat 1 (a foe)
    setRound(h, round); h.G.turn = 0; h.G.step = 'roll';
    ok(act(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }), `${W} dinhthan used in round ${round}`);
    eq(K.nextCharge(h.S, 0, 'dinhthan'), round + wait, `${W} dinhthan: used in round ${round} is due in round ${round + wait}`);
    eq(waitBack(h, round, 'dinhthan', wait + 2), round + wait, `${W} dinhthan: back after ${wait} rounds`);
  }
  // no recharge before the round, and never more than `uses` stored: nothing happens while the charge is there
  { const h = mk(T, { picks: [['hoathach', 'bequan'], null, null] }); const st = endRound(h); eq(recharges(st), [], `${W} a full skill produces no recharge step`); eq(K.usesLeft(h.S, K.REGISTRY, 0, 'hoathach'), 1, `${W} cap stays at uses`); }
  // a Lab registry (skills.<id>.params) changes the cadence
  { const T2 = load(board, { skills: { hoathach: { params: { rechargeRounds: 3, rechargeLate: 2, lateRound: 6 } } } });
    for (const [round, wait] of [[1, 3], [6, 2]]) {
      const h = mk(T2, { picks: [['hoathach', 'bequan'], null, null] }); ok(useAt(h, 'hoathach', round), `${W} candidate: used in round ${round}`);
      eq(waitBack(h, round, 'hoathach', wait + 2), round + wait, `${W} candidate 3 / 2 / 6: used in round ${round} back after ${wait}`);
    } }
  // uses = 2 (Lab params): every charge has its own clock, counted from the round of its use (exact return rounds, also through the engine's round change)
  { const T2 = load(board, { skills: { hoathach: { params: { uses: 2 } } } });
    const play = (rounds, until) => { // rounds = the rounds of the uses; returns [[round, n]...] of the recharge steps of seat 0
      const h = mk(T2, { picks: [['hoathach', 'bequan'], null, null] }), got = [];
      for (const r of rounds) ok(useAt(h, 'hoathach', r), `${W} uses 2: used in round ${r}`);
      for (let r = h.G.round + 1; r <= until; r++) { const st = endRound(h); eq(h.G.round, r, `${W} round counter`); for (const x of recharges(st)) if (x.s === 0 && x.id === 'hoathach') got.push([r, x.n]); }
      return { got, h };
    };
    eq(play([2, 3], 14).got, [[10, 1], [11, 2]], `${W} uses 2: used in rounds 2 and 3 -> back in rounds 10 and 11`);
    eq(play([2, 2], 14).got, [[10, 1], [10, 2]], `${W} uses 2: both used in round 2 -> both back in round 10`);
    eq(play([2, 5], 16).got, [[10, 1], [13, 2]], `${W} uses 2: used in rounds 2 and 5 -> back in rounds 10 and 13`);
    eq(play([19, 20], 30).got, [[24, 1], [27, 2]], `${W} uses 2: used in rounds 19 and 20 -> back in rounds 24 (late wait) and 27`);
    // a charge used after the first one came back gets a fresh clock; the other one is not touched
    const h = mk(T2, { picks: [['hoathach', 'bequan'], null, null] }), got = [];
    useAt(h, 'hoathach', 2); useAt(h, 'hoathach', 3);
    for (let r = 4; r <= 20; r++) { const st = endRound(h); for (const x of recharges(st)) if (x.s === 0) got.push([r, x.n]); if (r === 10) useAt(h, 'hoathach', 10); }
    eq(got, [[10, 1], [11, 1], [18, 2]], `${W} uses 2: a use in round 10 (one charge back at 10) is due again in round 18; the charge due in 11 is untouched (n counts what is stored)`); }
  // a seat that is out of the game gets no step and no telemetry (its clocks run silently)
  { const h = mk(T, { picks: [['hoathach', 'bequan'], ['hoathach', 'bequan'], null] }); useAt(h, 'hoathach', 3);
    h.G.turn = 1; h.G.step = 'roll'; h.S.pl[1].rollSkill = false; setRound(h, 3); act(h, 1, { t: 'skill', id: 'hoathach' }); // seat 1 spends its charge too
    h.G.pl[1].out = true; h.metrics.length = 0;
    const seen = []; for (let r = 4; r <= 11; r++) { const st = endRound(h); seen.push(...recharges(st).map(x => x.s)); }
    eq(seen, [0], `${W} only the seat in the game gets its recharge step (seat 1 is out)`);
    eq(h.metrics.filter(e => e.kind === 'recharge').map(e => e.seat), [0], `${W} ... and its telemetry event`); }
  // skills off: no skill state, no step; skills on with empty picks: nothing recharges
  { const h = mk(T, { opts: { skills: false } }); ok(!h.G.skills, `${W} skills off: no state`); const st = endRound(h); eq(st.filter(x => x.k === 'skill'), [], `${W} skills off: no skill step`); }
  { const h = mk(T, { opts: { skills: true }, picks: [null, null, null] }); const st = endRound(h); eq(st.filter(x => x.k === 'skill'), [], `${W} skills on, empty picks: no skill step`); }
  // the computer reads the charges: a spent skill is not proposed, a back one is again (Hóa Thạch in a debt-free poor state)
  { const h = mk(T, { picks: [['hoathach', 'kimdan'], null, null] }); h.G.pl[0].cash = T.startCapital(h.G) / 2 - 10; h.G.turn = 0; h.G.step = 'roll';
    eq(h.T.botSkillPick(h.G, 0), { t: 'skill', id: 'hoathach' }, `${W} computer: poor, charged -> Hóa Thạch`);
    useAt(h, 'hoathach', 3); h.G.pl[0].cash = T.startCapital(h.G) / 2 - 10; h.G.turn = 0; h.G.step = 'roll'; eq(h.T.botSkillPick(h.G, 0), null, `${W} computer: spent -> nothing`);
    waitBack(h, 3, 'hoathach', 9); h.G.pl[0].cash = T.startCapital(h.G) / 2 - 10; h.G.turn = 0; h.G.step = 'roll';
    eq(h.T.botSkillPick(h.G, 0), { t: 'skill', id: 'hoathach' }, `${W} computer: charge back -> Hóa Thạch again`); }
  // whole games with the computer: recharge steps exist, n is a stored-use count, each is preceded by a use of that seat
  { let games = 0, rc = 0, uses = 0, again = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const T3 = load(board), seen = {}, last = {};
      const r = runGame(T3, { seed, seats: botSeats(T3, 4), maxRound: 40, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true }, onReject: () => fail(`${W} seed ${seed}: refused action`),
        onCommit: (ev, G) => { for (const x of ev.steps || []) if (x.k === 'skill') {
          const k = x.id + '|' + x.s;
          if (x.outcome === 'use') { uses++; if (last[k] !== undefined && G.round - last[k] < K.REGISTRY.byId[x.id].limit.late && K.REGISTRY.byId[x.id].limit.per === 'recharge' && K.REGISTRY.byId[x.id].limit.n === 1) fail(`${W} seed ${seed}: ${k} used twice within ${G.round - last[k]} rounds`); }
          if (x.outcome === 'use' || (x.outcome === 'effect' && x.what !== 'recharge' && K.REGISTRY.byId[x.id].kind === 'passive')) last[k] = G.round; // a use, or the effect step of a passive that spent a charge
          if (x.what === 'recharge') { rc++; ok(x.n >= 1 && x.n <= K.REGISTRY.byId[x.id].limit.n && x.outcome === 'effect', `${W} seed ${seed}: recharge step shape ${JSON.stringify(x)}`); if (last[k] === undefined) fail(`${W} seed ${seed}: recharge of ${k} before any use`); else again++; }
        } } });
      games++; ok(r.phase === 'over', `${W} seed ${seed}: finished`);
    }
    ok(rc > 0 && uses > rc / 3, `${W} computer games: ${rc} recharge steps over ${games} games, ${uses} uses`); }
}
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
