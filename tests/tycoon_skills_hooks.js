// Skill hooks of the rules (roadmap S2-C, docs/design/skills-engine-integration.md §1.2, §2.1, §2.4, §2.5, §6): lifecycle (turn start, table round, lap), the lock
// gates, zen, jumpTo, mateOf, doSkill / okSkill / windowOpen, legalActions skill entries and the appliers of the mark-placing skills
// (2, 13, 15, 16, 17, 18, 19, 20, 21, 23), on every board, Solo and Team. Hand-built states on a controller without timers; the computer plays turns with the
// built-in computer (it never uses a skill), skills are used through apply() exactly as an online intent would.
// Tests named "PROVISIONAL" or "OPEN POINT" pin a behaviour the owner has NOT decided (see docs/design/skills-engine-integration.md §9.3): they are expected to change.
// Decided on 2026-12-23 (§9.1): Q5, Q7, Q9, Định Thân (jail === 0), the turn-count rule of freeze / lock / zen, telemetry outside G and the steps, `applied` / `reflected`
// (S1 assumption 5), the roll windows (S1 assumption 11).
//   node tests/tycoon_skills_hooks.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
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
const WIRED = ['bequan', 'phongtoa', 'tauhoa', 'tietlo', 'diavong', 'dinhthan', 'phongan', 'cankhon', 'cuucung', 'songlong']; // the S2-C skills (the dice skills of S2-D are tested in tests/tycoon_skills_dice.js)
const DICE_WIRED = ['thoikhong', 'thienco', 'nguctrung'];
const MOVE_WIRED = ['sucdia']; // S2-E (tested in tests/tycoon_skills_move.js)
const S5_WIRED = ['hoathach'], S6_WIRED = ['dihinh'], S7_WIRED = ['dieuthu'], S9_WIRED = ['tamhuu']; // S5 (tested in tests/tycoon_skills_s5.js)

// ── harness ──
// seeded random with a script: rng.queue.dice = [0..5, 0..5] feeds the next two dice faces (value + 1), rng.queue.proc = [..] the next chances
function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'mc', 'spy', 'charmer']; // characters with nothing the tests below depend on
// n players (type 'bot' so botAct can play their turns), picks[s] = the two skills of seat s (null = none), a controller with no timers
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'bot', name: 'P' + k, char: (o.chars || NEUTRAL)[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, o.maxRound || 25, o.cash || 'base', Object.assign({ skills: true, noEv: true }, o.opts, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [], aucTimers = []; // the end of an auction is the only timer a test lets run (h.aucTimers.shift()())
  const ctl = T.createController({ setTimeout: (fn, ms) => { if (ms === T.AUC_MS + 300) aucTimers.push(fn); return 0; }, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [], aucTimers };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
// the engine has one random source and one telemetry sink: the game made last installs its own, so every helper re-binds its game first
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const metric = (h, id, kind, seat) => h.metrics.filter(e => e.id === id && e.kind === kind && (seat === undefined || e.seat === seat));
const snap = G => JSON.stringify(G);
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; }; // true = the rules accepted it
function refused(h, s, a, m) {
  const before = snap(h.G), n = h.log.length;
  ok(!use(h, s, a), `${m}: was accepted`);
  ok(snap(h.G) === before && h.log.length === n, `${m}: a refused intent left a trace`);
  ok(!h.T.legalActions(h.G, s).some(x => JSON.stringify(x) === JSON.stringify(a)), `${m}: legalActions lists a refused action`);
}
function accepts(h, s, a, m) {
  ok(h.T.legalActions(h.G, s).some(x => JSON.stringify(x) === JSON.stringify(a)), `${m}: not listed by legalActions`);
  ok(use(h, s, a), `${m}: refused`);
}
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const skillSteps = (steps, f) => steps.filter(x => x.k === 'skill' && (!f || f(x)));
const turnOf = h => h.G.turn;
// the computer plays until the turn changes (G.turnNo moves with every turn change, also when a frozen seat is skipped and the same seat comes back).
// It plays WITHOUT skills here: since S3 the built-in computer uses its picks, so the list of wired skills is emptied for the turn (tests/tycoon_skills_bot.js covers its use)
function playOut(h, guard = 80) {
  bind(h); const t0 = h.G.turnNo, wired = h.T.SKILLS_WIRED.splice(0);
  try { while (h.G.phase === 'play' && h.G.turnNo === t0 && guard-- > 0) h.ctl.botAct(h.G.turn); } finally { h.T.SKILLS_WIRED.push(...wired); }
}
// seat s (made the player to move, first roll) rolls the scripted dice from the square `sum` before `target`; returns the steps of that roll
function rollTo(h, s, target, dice = [1, 2]) {
  const { G, T } = h, sum = dice[0] + dice[1], n = h.log.length;
  bind(h);
  G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[s].jail = 0; G.visit = null; G.pick = null;
  G.pl[s].pos = ((target - sum) % T.N + T.N) % T.N;
  h.rng.queue.dice = [dice[0] - 1, dice[1] - 1];
  h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
const give = (h, s, ids) => { h.S.pl[s].ids = ids; };
const mark = (h, s, m) => K.addMark(h.S, s, m);
const fxOf = (h, s, id) => h.S.pl[s].fx.filter(f => !id || f.id === id);
const cityAt = (T, min) => T.CITIES.find(i => i >= min);
// legalActions of the skills of seat s == the skill intents of the whole universe that the rules accept (on copies of G); a refused one leaves no trace. Returns how many are listed
function exactSkills(T, G, s, m) {
  const univ = [];
  for (const id of WIRED) { univ.push({ t: 'skill', id }); for (let k = 0; k < T.NS; k++) univ.push({ t: 'skill', id, target: k }); for (let i = 0; i < T.N; i++) univ.push({ t: 'skill', id, i }); }
  const got = [];
  for (const a of univ) {
    const g = JSON.parse(JSON.stringify(G)), ct = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }), bf = JSON.stringify(g), sq = g.seq;
    T.setTelemetry(null); ct.setG(g); ct.apply(s, a); ct.stop();
    if (g.seq !== sq) got.push(JSON.stringify(a)); else if (JSON.stringify(g) !== bf) fail(`${m}: refused ${JSON.stringify(a)} left a trace`);
  }
  const want = T.legalActions(G, s).filter(a => a.t === 'skill').map(a => JSON.stringify(a)).sort();
  eq(got.sort(), want, `exactness ${m}`);
  return want.length;
}
const startOf = (h, s, id) => h.S.pl[s].used[id] || 0;

for (const board of BOARDS) {
  const T = load(board), W = `${board}`, REG = T.SKILLS;
  const tours = T.TOURS, c1 = cityAt(T, 8), c2 = T.CITIES.find(i => i > c1 + 3);

  // ═══ 1. skills off: nothing is accepted, nothing is listed ═══
  {
    const h = mk(T, { n: 3, opts: { skills: false } });
    ok(!h.G.skills && !h.G.skillsOn && T.sk(h.G) === null, `${W} off: G has skill keys`);
    refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} off: skill intent`);
    ok(!T.legalActions(h.G, 0).some(a => a.t === 'skill') && !T.okSkill(h.G, 0, { id: 'bequan' }), `${W} off: skill listed`);
    ok(T.skillWhy(h.G, 0, { id: 'bequan' }) === 'off', `${W} off: reason`);
    h.G.skills = { fake: true }; // G.skills without G.skillsOn is not a skills game
    ok(T.sk(h.G) === null, `${W}: sk() must need skillsOn`);
  }

  // ═══ 2. helpers: mateOf, windowOpen, jumpTo ═══
  {
    const solo = mk(T, { n: 4 });
    ok([0, 1, 2, 3, 7].every(s => T.mateOf(solo.G, s) === null), `${W} mateOf in Solo is null`);
    const tm = mk(T, { n: 4, mode: 'team', picks: [['songlong', 'bequan']] });
    const G = tm.G, pairs = [0, 1, 2, 3].map(s => T.mateOf(G, s));
    ok(pairs.every((m, s) => Number.isInteger(m) && m !== s && G.seats[m].team === G.seats[s].team && T.mateOf(G, m) === s), `${W} mateOf in Team: ${pairs}`);
    ok(T.mateOf(G, 5) === null || !G.seats[5], `${W} mateOf of an empty seat`);
    const m0 = T.mateOf(G, 0); G.pl[m0].out = true;
    ok(T.mateOf(G, 0) === null, `${W} mateOf: teammate out`);
    // windowOpen
    const h = mk(T, { n: 3 }), g = h.G;
    ok(T.windowOpen(g, 0, 'roll') && !T.windowOpen(g, 1, 'roll') && !T.windowOpen(g, 0, 'debt') && !T.windowOpen(g, 0, 'dice') && !T.windowOpen(g, 0, 'nope'), `${W} windowOpen at the start`);
    g.again = true; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed after a double (G.again)`); g.again = false;
    g.doubles = 1; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed with doubles`); g.doubles = 0;
    g.pl[0].jail = 1; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed in Côn Đảo`); g.pl[0].jail = 0;
    g.auc = { id: 1 }; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed during an auction`); g.auc = null;
    for (const st of ['jail', 'visit', 'pick', 'casino', 'spy', 'end']) { g.step = st; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed at step ${st}`); }
    g.step = 'debt'; g.debt = { to: -1, amt: 50, why: 'tax' }; ok(T.windowOpen(g, 0, 'debt') && !T.windowOpen(g, 0, 'roll'), `${W} debt window`);
    g.step = 'roll'; g.pl[0].out = true; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed for a seat that is out`);
    g.phase = 'over'; g.pl[0].out = false; ok(!T.windowOpen(g, 0, 'roll'), `${W} window closed when the game is over`);
  }
  {
    // jumpTo: a flight that never calls moveBy (no salary, no pass-Start effect, no movement ability), then a normal landing
    const h = mk(T, { n: 3, chars: ['robber', 'police', 'insurer', 'mc'] }), G = h.G, P = G.pl[0];
    P.pos = T.N - 4; G.pl[1].pos = c1; G.pl[1].cash = 1000; const cash0 = P.cash, laps0 = P.laps, c1cash = G.pl[1].cash;
    const steps = [];
    h.ctl.jumpTo(0, c1, steps);
    const mv = steps[0];
    ok(mv.k === 'move' && mv.how === 'fly' && mv.fly === true && mv.plane === false && mv.passGo === false && mv.salary === 0 && mv.n === 0 && mv.from === T.N - 4 && mv.to === c1, `${W} jumpTo move step ${JSON.stringify(mv)}`);
    ok(P.pos === c1 && P.laps === laps0 && P.cash === cash0, `${W} jumpTo past Start: laps / salary changed`);
    ok(!steps.some(x => ['rob', 'arrest', 'premium'].includes(x.k)) && G.pl[1].cash === c1cash && !G.pl[1].jail, `${W} jumpTo fired a movement ability (robber / police / insurer)`);
    ok(G.step === 'visit' && G.visit && G.visit.i === c1 && steps.some(x => x.k === 'offer'), `${W} jumpTo did not resolve the landing (offer)`);
    // landing on a foe's city: rent is charged
    const h2 = mk(T, { n: 3 }); h2.G.props[c1].owner = 1; h2.G.props[c1].lv = 2; const s2 = []; h2.ctl.jumpTo(0, c1, s2);
    ok(s2.some(x => x.k === 'pay' && x.why === 'rent' && x.s === 0 && x.to === 1), `${W} jumpTo onto a foe's city did not charge rent`);
    // onto Côn Đảo: the normal landing sends the user to jail
    const h3 = mk(T, { n: 3 }); const s3 = []; h3.ctl.jumpTo(0, T.ISLAND_POS, s3);
    ok(h3.G.pl[0].jail === 1 && s3.some(x => x.k === 'island'), `${W} jumpTo onto Côn Đảo is an ordinary landing`);
  }

  // ═══ 2b. windows (S1 assumption 11, decided 2026-12-23): a skill that changes the dice outcome only before the FIRST roll, the others before any roll of the turn ═══
  {
    const dice = id => REG.byId[id].tags.includes('replaces-roll') || REG.byId[id].window.includes('dice');
    eq(WIRED.filter(dice), ['bequan'], `${W} the dice-changing skills among the wired ones (tag replaces-roll or window dice)`);
    const a0 = (id, h) => (REG.byId[id].target === 'foe' ? { t: 'skill', id, target: 1 } : REG.byId[id].target === 'square' ? { t: 'skill', id, i: tours[0] } : { t: 'skill', id });
    const game = (id, o) => {
      const team = REG.byId[id].teamOnly, h = mk(T, Object.assign({ n: 4, mode: team ? 'team' : 'solo', picks: [[id, id === 'dinhthan' ? 'phongtoa' : 'dinhthan']] }, o));
      h.G.props[tours[0]].owner = 0; return h;
    };
    // the extra roll after a double: seat 0 rolls (3,3) onto Start, nothing to offer, and the same seat is to roll again
    const extra = h => { rollTo(h, 0, 0, [3, 3]); ok(h.G.turn === 0 && h.G.again === true && h.G.doubles === 1 && h.G.step === 'roll', `${W} windows: the extra roll is ready (turn ${h.G.turn} again ${h.G.again} step ${h.G.step})`); };
    for (const id of WIRED) {
      const a = a0(id);
      let h = game(id); ok(T.windowOpen(h.G, 0, 'roll', id), `${W} ${id}: window open before the first roll`); accepts(h, 0, a, `${W} ${id} on the first roll`);
      h = game(id); extra(h);
      if (dice(id)) {
        ok(!T.windowOpen(h.G, 0, 'roll', id) && T.skillWhy(h.G, 0, a) === 'window', `${W} ${id}: closed on the extra roll (changes the dice)`);
        refused(h, 0, a, `${W} ${id} on the extra roll`);
      } else {
        ok(T.windowOpen(h.G, 0, 'roll', id), `${W} ${id}: window open on the extra roll`); accepts(h, 0, a, `${W} ${id} on the extra roll`);
        ok(h.G.step === 'roll' && h.G.turn === 0 && h.G.again === true, `${W} ${id}: still the extra roll after the use`);
      }
      // in Côn Đảo both groups are closed (also with the step forced to `roll`), and at any other step
      h = game(id); h.G.pl[0].jail = 1; refused(h, 0, a, `${W} ${id} in Côn Đảo`);
      h = game(id); extra(h); h.G.pl[0].jail = 1; refused(h, 0, a, `${W} ${id} in Côn Đảo on an extra roll`);
      h = game(id); h.G.step = 'jail'; h.G.pl[0].jail = 2; refused(h, 0, a, `${W} ${id} at the jail step`);
      for (const st of ['visit', 'pick', 'casino', 'spy', 'debt', 'end']) { h = game(id); extra(h); h.G.step = st; refused(h, 0, a, `${W} ${id} at step ${st} after a double`); }
      h = game(id); extra(h); h.G.auc = { id: 1, s: 1, i: c1 }; refused(h, 0, a, `${W} ${id} during an auction`);
      h = game(id); extra(h); h.G.turn = 1; refused(h, 0, a, `${W} ${id} on another seat's extra roll`);
    }
    // the windows in the exactness check: first roll, extra roll, jail
    { const h = game('phongtoa'); give(h, 0, ['phongtoa', 'bequan']);
      const n1 = exactSkills(T, h.G, 0, `${W} first roll`); extra(h); const n2 = exactSkills(T, h.G, 0, `${W} extra roll`);
      ok(n1 > n2 && n2 > 0 && !T.legalActions(h.G, 0).some(a => a.id === 'bequan') && T.legalActions(h.G, 0).some(a => a.id === 'phongtoa'), `${W} listing: bequan only on the first roll, phongtoa on both (${n1} / ${n2})`);
      h.G.pl[0].jail = 1; ok(exactSkills(T, h.G, 0, `${W} in jail`) === 0, `${W} nothing listed in Côn Đảo`); }
    // once per turn: the replace-the-roll group (a flag set by any such skill, S1); it does not hold back the other skills
    { const h = game('bequan'); give(h, 0, ['bequan', 'phongtoa']); h.S.pl[0].rollSkill = true;
      ok(T.skillWhy(h.G, 0, { id: 'bequan' }) === 'turn' && !T.legalActions(h.G, 0).some(a => a.id === 'bequan') && T.legalActions(h.G, 0).some(a => a.id === 'phongtoa'), `${W} once per turn: a replace-the-roll skill is refused after another one, the others are not`);
      refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan after another replace-the-roll skill this turn`);
      accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} phongtoa after a replace-the-roll skill`);
      exactSkills(T, h.G, 0, `${W} once per turn`); }
    // a non-dice skill on the first roll AND on the extra roll when its own limit allows (uses = 2), refused when the limit is used up
    { const T2 = load(board, { skills: { phongtoa: { params: { uses: 2 } } } }), mk2 = () => mk(T2, { n: 4, picks: [['phongtoa', 'dinhthan']] });
      const h = mk2(); accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} uses 2: first roll`);
      rollTo(h, 0, 0, [3, 3]); ok(h.G.again && h.G.turn === 0, `${W} uses 2: the extra roll`);
      accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 2 }, `${W} uses 2: the extra roll`);
      refused(h, 0, { t: 'skill', id: 'phongtoa', target: 3 }, `${W} uses 2: a third use is over the limit`);
      ok(startOf(h, 0, 'phongtoa') === 2 && T2.skillWhy(h.G, 0, { id: 'phongtoa', target: 3 }) === 'limit', `${W} uses 2: limit reached, uses kept`);
      exactSkills(T2, h.G, 0, `${W} uses 2`); }
    { const h = game('phongtoa'); accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} default limit: first roll`); rollTo(h, 0, 0, [3, 3]);
      refused(h, 0, { t: 'skill', id: 'phongtoa', target: 2 }, `${W} default limit: refused on the extra roll (once per match)`); ok(startOf(h, 0, 'phongtoa') === 1, `${W} default limit: use kept`); }
    // windowOpen without a skill is the strict rule
    { const h = game('bequan'); extra(h); ok(!T.windowOpen(h.G, 0, 'roll') && T.windowOpen(h.G, 0, 'roll', 'cuucung') && !T.windowOpen(h.G, 0, 'roll', 'bequan') && !T.windowOpen(h.G, 0, 'roll', 'nope'), `${W} windowOpen: strict without an id, per skill with one`); }
  }

  // ═══ 3. Định Thân (18) and the turn start (H3) ═══
  {
    const h = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], ['kimdan', 'sucdia']] }), G = h.G, S = h.S;
    refused(h, 0, { t: 'skill', id: 'dinhthan' }, `${W} dinhthan without a target`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 0 }, `${W} dinhthan on myself`);
    refused(h, 1, { t: 'skill', id: 'dinhthan', target: 0 }, `${W} dinhthan, not my turn`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1.5 }, `${W} dinhthan, fractional target`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: '1' }, `${W} dinhthan, string target`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1, i: 3 }, `${W} dinhthan with a stray field`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 9 }, `${W} dinhthan on an empty seat`);
    const pos1 = G.pl[1].pos, rolls1 = G.pl[1].rolls, n0 = h.log.length;
    accepts(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} dinhthan`);
    const use0 = stepsFrom(h, n0);
    eq(use0, [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1 }], `${W} dinhthan use step: only what the UI and a replay need`);
    ok(G.step === 'roll' && G.turn === 0 && startOf(h, 0, 'dinhthan') === 1, `${W} dinhthan does not end the turn / spends one use`);
    ok(fxOf(h, 1, 'freeze').length === 1 && S.events.length === 0 && Object.keys(S.stats).length === 0 && metric(h, 'dinhthan', 'use', 0).length === 1, `${W} dinhthan: mark placed, telemetry told, G.skills.events / stats untouched`);
    refused(h, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} dinhthan again (once per match, target already frozen)`);
    ok(startOf(h, 0, 'dinhthan') === 1, `${W} refused second use kept the first`);
    const n1 = h.log.length; playOut(h);
    // seat 1's turn start: frozen, skipped; seat 0 plays again in the next round
    const sk = skillSteps(stepsFrom(h, n1), x => x.what === 'frozen');
    eq(sk, [{ k: 'skill', id: 'dinhthan', s: 1, outcome: 'effect', what: 'frozen', by: 0, left: 0 }], `${W} frozen step (one turn: left 0)`);
    ok(G.turn === 0 && G.round === 2 && G.pl[1].rolls === rolls1 && G.pl[1].pos === pos1 && fxOf(h, 1, 'freeze').length === 0, `${W} freeze: turn skipped (turn ${G.turn}, round ${G.round})`);
    ok(metric(h, 'dinhthan', 'trigger', 0).length === 1 && S.events.length === 0 && Object.keys(S.stats).length === 0, `${W} freeze trigger goes to telemetry only`);
    playOut(h);
    ok(G.turn === 1 && G.step !== undefined && G.pl[1].rolls === rolls1, `${W} freeze lasts one turn only: seat 1 plays next (turn ${G.turn})`);
    playOut(h); ok(G.pl[1].rolls > rolls1, `${W} the following turn is played normally`);
    // U2: a freeze of three turns says how many frozen turns follow each one (left 2, 1, 0); every one of them is skipped
    { const T3 = load(board, { skills: { dinhthan: { params: { turns: 3 } } } }), f = mk(T3, { n: 2, picks: [['dinhthan', 'phongtoa'], ['kimdan', 'sucdia']] });
      accepts(f, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} freeze 3: placed`);
      const n3 = f.log.length; for (let k = 0; k < 8; k++) playOut(f);
      eq(skillSteps(stepsFrom(f, n3), x => x.what === 'frozen').map(x => x.left), [2, 1, 0], `${W} freeze 3: left 2, 1, 0 on the three frozen turns`); }
    // Q7 (decided 2026-12-23): turn-start obligations first, then the freeze; the frozen turn skips everything; ticket kept; jail counter untouched
    const t = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], null], chars: ['boss', 'banker'] });
    t.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    t.G.pl[1].bus = true; t.G.pl[1].fly = true; t.G.pl[1].jail = 2; t.G.pl[1].pos = T.ISLAND_POS; const cash1 = t.G.pl[1].cash;
    const n2 = t.log.length; playOut(t);
    const st = stepsFrom(t, n2);
    ok(st.findIndex(x => x.k === 'interest' && x.s === 1) >= 0 && st.findIndex(x => x.k === 'interest') < st.findIndex(x => x.k === 'skill' && x.what === 'frozen'), `${W} Q7: banker interest is paid before the freeze`);
    ok(t.G.pl[1].cash > cash1 && t.G.pl[1].bus === true && t.G.pl[1].fly === true && t.G.pl[1].jail === 2, `${W} Q7: ticket / flight ticket / jail counter untouched by the frozen turn`);
    playOut(t);
    ok(t.G.turn === 1 && t.G.step === 'jail' && t.G.pl[1].jail === 2, `${W} Q7: the next turn is the normal jail turn (step ${t.G.step})`);
    // Q7: the mortgage that falls due is foreclosed before the freeze (it is a turn-start obligation), and the frozen seat can do nothing in its skipped turn
    const m = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], null], opts: { mortOn: true } });
    m.G.props[c1].owner = 1; m.G.props[c1].lv = 5; m.G.props[c1].mort = { amt: 100, from: 1, due: 1 };
    m.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    const nm = m.log.length; playOut(m); const sm = stepsFrom(m, nm);
    ok(m.G.props[c1].owner === -1 && sm.findIndex(x => x.k === 'foreclose' && x.i === c1) >= 0 && sm.findIndex(x => x.k === 'foreclose') < sm.findIndex(x => x.what === 'frozen'), `${W} Q7: the mortgage due is foreclosed before the freeze`);
    ok(m.G.turn === 0, `${W} Q7: ... and the turn then passes`);
    for (const [a, w] of [[{ t: 'roll' }, 'roll'], [{ t: 'end' }, 'end'], [{ t: 'buy', lv: 1 }, 'buy'], [{ t: 'skill', id: 'phongtoa', target: 0 }, 'skill'], [{ t: 'pay' }, 'pay']]) refused(m, 1, a, `${W} Q7: a frozen seat cannot ${w}`);
    // every turn-start obligation of the frozen seat in one: loan due, banker interest, bank event happen, nothing else does
    const f = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], null], chars: ['boss', 'banker'], opts: { loanOn: true, noEv: false } });
    f.G.pl[1].loan = { amt: 500, from: 1, due: 1 }; f.G.pl[1].cash += 500; f.G.ev = { id: 'bank', round: 1 }; f.G.evLast = 'bank'; f.G.noEv = true;
    f.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    const nf = f.log.length, rf = f.G.pl[1].rolls; playOut(f); const sf = stepsFrom(f, nf).map(x => x.k + (x.what ? ':' + x.what : ''));
    ok(sf.indexOf('loanDue') >= 0 && sf.indexOf('interest') >= 0 && sf.indexOf('skill:frozen') > sf.indexOf('loanDue') && sf.slice(0, sf.indexOf('skill:frozen')).filter(k => k === 'interest').length === 2 && f.G.pl[1].rolls === rf && f.G.pl[1].loan === null, `${W} Q7: loan due, banker interest and bank event come before the freeze (${sf.join(',')})`);
    // target in Côn Đảo is invalid for Định Thân; a released seat standing on the island square is not "in Côn Đảo" (jail 0)
    const j = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], null] });
    j.G.pl[1].jail = 1; j.G.pl[1].pos = T.ISLAND_POS;
    refused(j, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} dinhthan on a seat in Côn Đảo`);
    j.G.pl[1].jail = 0; accepts(j, 0, { t: 'skill', id: 'dinhthan', target: 1 }, `${W} dinhthan on a released seat standing on the island square`);
  }
  {
    // recursion: every seat frozen, no endless loop, each mark consumed once; a frozen seat whose loan comes due still pays it (turn-start effects first)
    const h = mk(T, { n: 4, picks: [['dinhthan', 'phongtoa'], null, null, null] }), G = h.G;
    for (const s of [0, 1, 2, 3]) mark(h, s, { id: 'freeze', by: 0, turn: h.S.pl[s].turns + 1 });
    const n = h.log.length; playOut(h);
    const fr = skillSteps(stepsFrom(h, n), x => x.what === 'frozen').map(x => x.s);
    eq(fr, [1, 2, 3, 0], `${W} all seats frozen: skipped in order, then the next round starts at 1`);
    ok(G.turn === 1 && G.round === 2, `${W} after the frozen turns seat 1 plays in round 2 (turn ${G.turn}, round ${G.round})`);
    ok([0, 1, 2, 3].every(s => fxOf(h, s, 'freeze').length === 0), `${W} every freeze consumed`);
    // frozen seat with a loan due: the loan is collected, then the turn is skipped
    const l = mk(T, { n: 2, picks: [['dinhthan', 'phongtoa'], null], opts: { loanOn: true } });
    l.G.pl[1].loan = { amt: 500, from: 1, due: 2 }; l.G.pl[1].cash += 500;
    l.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    const n2 = l.log.length; playOut(l); playOut(l);
    const ls = stepsFrom(l, n2);
    ok(ls.some(x => x.k === 'loanDue' && x.s === 1) && ls.some(x => x.k === 'repay' && x.due) && ls.some(x => x.k === 'skill' && x.what === 'frozen'), `${W} Q7: frozen seat: the loan due is still collected`);
    ok(l.G.pl[1].loan === null && l.G.phase === 'play', `${W} frozen seat: loan settled, game goes on`);
  }

  // ═══ 4. Phong Tỏa (13): lock gates (H9 - H11) ═══
  {
    const h = mk(T, { n: 2, picks: [['phongtoa', 'dinhthan'], null] }), G = h.G;
    accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} phongtoa`);
    ok(fxOf(h, 1, 'lock').length === 1 && fxOf(h, 1, 'lock')[0].by === 0, `${W} lock placed`);
    refused(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} phongtoa again`);
    playOut(h);
    ok(G.turn === 1 && T.lockedSeat(G, 1), `${W} lock is active during the target's next turn`);
    // unowned city: no offer, trigger step; the same landing without a lock offers it
    const free = h.G.props[c1]; free.owner = -1; free.lv = 0;
    const steps = rollTo(h, 1, c1);
    ok(!steps.some(x => x.k === 'offer') && G.step !== 'visit' && G.visit === null, `${W} lock: an unowned city is not offered`);
    const tr = skillSteps(steps, x => x.what === 'lock');
    eq(tr, [{ k: 'skill', id: 'phongtoa', s: 1, outcome: 'effect', what: 'lock', by: 0, i: c1, mode: 'buy' }], `${W} lock step`);
    ok(metric(h, 'phongtoa', 'trigger', 0).length === 1 && h.S.events.length === 0 && Object.keys(h.S.stats).length === 0, `${W} lock metric goes to telemetry only`);
    ok(G.turn === 0, `${W} lock: the locked turn ended without a purchase`);
    // control: a seat with no lock gets the offer
    const k = mk(T, { n: 2 }); const s2 = rollTo(k, 1, c1);
    ok(s2.some(x => x.k === 'offer') && k.G.step === 'visit' && k.G.visit.mode === 'buy', `${W} control: unlocked seat is offered the city`);
    // the lock ends exactly after that turn: seat 0 plays, seat 1's next turn is free
    playOut(h);
    ok(G.turn === 1 && !T.lockedSeat(G, 1) && fxOf(h, 1, 'lock').length === 0, `${W} lock is gone at the following turn start`);
    const ended = skillSteps(stepsFrom(h, 0), x => x.outcome === 'end' && x.what === 'lock');
    ok(ended.length === 1 && ended[0].s === 1 && ended[0].id === 'phongtoa', `${W} lock end step ${JSON.stringify(ended)}`);
    free.owner = -1; free.lv = 0;
    const s3 = rollTo(h, 1, c1);
    ok(s3.some(x => x.k === 'offer') && G.step === 'visit', `${W} after the lock turn the offer is back`);
    // defence in depth (H11): buying / upgrading / taking over is refused for a locked seat, and legalActions agrees
    for (const mode of ['buy', 'upgrade', 'takeover', 'tour']) {
      const d = mk(T, { n: 2, picks: [['phongtoa', 'dinhthan'], null] });
      const sq = mode === 'tour' ? tours[0] : c1, p = d.G.props[sq];
      if (mode === 'upgrade') { p.owner = 1; p.lv = 1; } else if (mode === 'takeover') { p.owner = 0; p.lv = 1; }
      d.G.turn = 1; d.G.step = 'visit'; d.G.visit = { i: sq, mode }; d.G.pl[1].cash = 5000;
      const before = d.T.legalActions(d.G, 1).filter(a => a.t !== 'skip' && a.t !== 'mortgage' && a.t !== 'auction' && a.t !== 'borrow' && a.t !== 'repay' && a.t !== 'redeem').length;
      ok(before > 0, `${W} control (${mode}): the unlocked seat can act at the offer`);
      mark(d, 1, { id: 'lock', by: 0, turn: d.S.pl[1].turns });
      ok(T.lockedSeat(d.G, 1), `${W} ${mode}: lock active`);
      const la = d.T.legalActions(d.G, 1).map(a => a.t);
      ok(!la.some(t => ['buy', 'buyTour', 'takeover'].includes(t)), `${W} ${mode}: legalActions lists a purchase under a lock`);
      for (const a of [{ t: 'buy', lv: 1 }, { t: 'buyTour' }, { t: 'takeover' }]) refused(d, 1, a, `${W} ${mode}: ${a.t} under a lock`);
      ok(la.includes('skip'), `${W} ${mode}: skip stays legal`);
    }
    // pick options (H10): the free upgrade card and the Start upgrade have no option under a lock
    const o = mk(T, { n: 2 }); o.G.props[c1].owner = 1; o.G.props[c1].lv = 1; o.G.pl[1].laps = 1;
    ok(T.pickOptsOf(o.G, 1, 'upgradeFree').includes(c1) && T.pickOptsOf(o.G, 1, 'upgrade').includes(c1), `${W} control: upgrade options exist`);
    mark(o, 1, { id: 'lock', by: 0, turn: o.S.pl[1].turns });
    ok(T.pickOptsOf(o.G, 1, 'upgradeFree').length === 0 && T.pickOptsOf(o.G, 1, 'upgrade').length === 0, `${W} lock: no upgrade option`);
  }
  {
    // landing sites: own city (upgrade), foe's city (takeover after rent), tour, Start upgrade, Hacker
    const mkLock = (extra) => { const h = mk(T, Object.assign({ n: 3, picks: [['phongtoa', 'dinhthan'], null, null] }, extra)); h.G.turn = 1; mark(h, 1, { id: 'lock', by: 0, turn: h.S.pl[1].turns }); return h; };
    // own city
    let h = mkLock(); h.G.props[c1].owner = 1; h.G.props[c1].lv = 1;
    let st = rollTo(h, 1, c1);
    ok(!st.some(x => x.k === 'visit') && h.G.step !== 'visit' && st.some(x => x.k === 'home' && x.can === false) && skillSteps(st, x => x.mode === 'upgrade').length === 1, `${W} lock: no upgrade offer on my own city ${JSON.stringify(st.map(x => x.k))}`);
    h = mk(T, { n: 3 }); h.G.props[c1].owner = 1; h.G.props[c1].lv = 1; st = rollTo(h, 1, c1);
    ok(h.G.step === 'visit' && h.G.visit.mode === 'upgrade' && st.some(x => x.k === 'home' && x.can === true), `${W} control: upgrade offer on my own city`);
    // foe's city: rent is paid, the takeover offer is not made
    h = mkLock(); h.G.props[c2].owner = 0; h.G.props[c2].lv = 1; st = rollTo(h, 1, c2);
    ok(st.some(x => x.k === 'pay' && x.why === 'rent') && !st.some(x => x.k === 'takeoverOffer') && skillSteps(st, x => x.mode === 'takeover').length === 1, `${W} lock: rent still paid, no takeover offer`);
    h = mk(T, { n: 3 }); h.G.props[c2].owner = 0; h.G.props[c2].lv = 1; st = rollTo(h, 1, c2);
    ok(st.some(x => x.k === 'takeoverOffer') && h.G.visit.mode === 'takeover', `${W} control: takeover offer`);
    // tour
    h = mkLock(); st = rollTo(h, 1, tours[1]);
    ok(!st.some(x => x.k === 'offer') && skillSteps(st, x => x.mode === 'tour').length === 1, `${W} lock: no tour offer`);
    // lock does not hide "no cash": a seat that could not afford it gets the usual noCash step and no trigger
    h = mkLock(); h.G.pl[1].cash = 0; st = rollTo(h, 1, c1);
    ok(st.some(x => x.k === 'noCash') && skillSteps(st, x => x.what === 'lock').length === 0, `${W} lock: noCash seat records no trigger`);
    // Start upgrade
    h = mkLock(); h.G.props[c1].owner = 1; h.G.props[c1].lv = 1; h.G.pl[1].laps = 1; h.S.pl[1].laps = 1;
    st = rollTo(h, 1, 0);
    ok(!st.some(x => x.k === 'startUp') && h.G.step !== 'pick' && skillSteps(st, x => x.mode === 'start').length === 1, `${W} lock: no Start upgrade pick ${JSON.stringify(st.map(x => x.k))}`);
    h = mk(T, { n: 3 }); h.G.props[c1].owner = 1; h.G.props[c1].lv = 1; h.G.pl[1].laps = 1; h.S.pl[1].laps = 1; st = rollTo(h, 1, 0);
    ok(st.some(x => x.k === 'startUp') && h.G.step === 'pick', `${W} control: Start upgrade pick`);
    // Hacker (O8): the lock is checked after the HACK_CHANCE draw and before the owner's shield card, so the shield is not wasted; the same draws happen
    const hk = (lock, shield) => {
      const g = mk(T, { n: 3, chars: ['boss', 'hacker', 'fairy'], picks: [['phongtoa', 'dinhthan'], null, null] }); g.G.turn = 1;
      if (lock) mark(g, 1, { id: 'lock', by: 0, turn: g.S.pl[1].turns });
      g.G.props[c2].owner = 0; g.G.props[c2].lv = 1; g.G.pl[0].hold.shield = shield;
      g.rng.queue.proc = [0]; // HACK_CHANCE draw succeeds
      return { g, st: rollTo(g, 1, c2) };
    };
    let r = hk(false, 0); ok(r.st.some(x => x.k === 'hack') && r.g.G.props[c2].owner === 1, `${W} control: the Hacker takes the city`);
    r = hk(true, 1); ok(!r.st.some(x => x.k === 'hack' && x.s === 1) && r.g.G.props[c2].owner === 0 && r.g.G.pl[0].hold.shield === 1 && skillSteps(r.st, x => x.mode === 'hack').length === 1 && r.st.some(x => x.k === 'pay' && x.why === 'rent'), `${W} lock stops the Hacker, the owner's shield card is kept and the rent is paid`);
    r = hk(false, 1); ok(r.st.some(x => x.k === 'shield') && r.g.G.pl[0].hold.shield === 0, `${W} control: without a lock the shield card is used`);
  }

  // ═══ 5. Bế Quan (2) and zen (H14a) ═══
  {
    const h = mk(T, { n: 3, picks: [null, ['bequan', 'cankhon'], null] }), G = h.G, S = h.S;
    G.turn = 1;
    refused(h, 1, { t: 'skill', id: 'bequan', target: 2 }, `${W} bequan with a target`);
    refused(h, 1, { t: 'skill', id: 'bequan', i: c1 }, `${W} bequan with a square`);
    const pos = G.pl[1].pos, rolls = G.pl[1].rolls, n0 = h.log.length;
    accepts(h, 1, { t: 'skill', id: 'bequan' }, `${W} bequan`);
    ok(G.turn === 2 && G.pl[1].pos === pos && G.pl[1].rolls === rolls, `${W} bequan ends the turn without a roll or a move (turn ${G.turn})`);
    ok(h.log.length === n0 + 1 && h.log[n0].s === 1 && h.log[n0].steps[0].id === 'bequan' && h.log[n0].steps[0].outcome === 'use', `${W} bequan commit ${JSON.stringify(h.log[n0].steps)}`);
    ok(fxOf(h, 1, 'zen').length === 1 && K.isProtected(S, 1) && S.pl[1].rollSkill === true, `${W} zen raised`);
    refused(h, 1, { t: 'skill', id: 'bequan' }, `${W} bequan, not my turn / limit`);
    G.turn = 1; G.step = 'roll'; refused(h, 1, { t: 'skill', id: 'bequan' }, `${W} bequan again (limit 1, mark up)`); G.turn = 2;
    // zen lasts until the start of the holder's next turn: seats 2, 0 play first
    playOut(h); ok(G.turn === 0 && K.isProtected(S, 1), `${W} zen still up while the others play`);
    playOut(h);
    ok(G.turn === 1 && !K.isProtected(S, 1) && skillSteps(stepsFrom(h, n0), x => x.outcome === 'end' && x.what === 'zen' && x.s === 1 && x.id === 'bequan').length === 1, `${W} zen ends at the holder's next turn start`);
    // one replace-the-roll skill per turn: a second one the same turn is refused (rollSkill); not tested with wired skills only (they are 1 per match)
    ok(S.pl[1].rollSkill === false, `${W} rollSkill cleared at the turn start`);
  }
  {
    // Bế Quan while a double is pending / after a roll: window closed
    const h = mk(T, { n: 2, picks: [['bequan', 'cankhon'], null] });
    h.G.again = true; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan after a double`); h.G.again = false;
    h.G.doubles = 2; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan with doubles on the counter`); h.G.doubles = 0;
    h.G.pl[0].jail = 2; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan in Côn Đảo`); h.G.pl[0].jail = 0;
    for (const st of ['jail', 'visit', 'pick', 'debt', 'casino', 'spy']) { h.G.step = st; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan at step ${st}`); }
    h.G.step = 'roll'; h.G.auc = { id: 1, s: 1, i: c1 }; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan during an auction`); h.G.auc = null;
    h.G.phase = 'over'; refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} bequan after the game`); h.G.phase = 'play';
    ok(use(h, 0, { t: 'skill', id: 'bequan' }), `${W} bequan accepted once the window is open again`);
  }
  {
    // zen at the six loss sites: money only, the rest still happens; teammates are not protected
    const zen = (h, s) => mark(h, s, { id: 'zen', by: s, turn: h.S.pl[s].turns + 1 });
    const trig = (st, v) => skillSteps(st, x => x.what === 'zen' && x.outcome === 'effect' && x.s === v);
    const saved = (hh, v) => metric(hh, 'bequan', 'trigger', v).reduce((a, e) => a + e.value, 0); // the money saved goes to telemetry
    // Kẻ Cướp: lands on the square of a foe
    let h = mk(T, { n: 3, chars: ['robber', 'boss', 'fairy'] }); h.G.pl[1].pos = c1; h.G.turn = 0;
    let st = rollTo(h, 0, c1); const robAmt = st.find(x => x.k === 'rob').amt;
    ok(robAmt > 0 && h.G.pl[1].cash === T.START_CASH - robAmt, `${W} control: robber takes ${robAmt}`);
    h = mk(T, { n: 3, chars: ['robber', 'boss', 'fairy'], picks: [null, ['bequan', 'cankhon']] }); h.G.pl[1].pos = c1; zen(h, 1);
    st = rollTo(h, 0, c1);
    ok(!st.some(x => x.k === 'rob') && h.G.pl[1].cash === T.START_CASH && trig(st, 1).length === 1 && saved(h, 1) === robAmt && trig(st, 1)[0].by === 0 && !('value' in trig(st, 1)[0]) && !('kind' in trig(st, 1)[0]), `${W} zen blocks the robber (value ${robAmt}): ${JSON.stringify(trig(st, 1))}`);
    ok(saved(h, 1) === robAmt && h.S.events.length === 0 && Object.keys(h.S.stats).length === 0, `${W} zen metric (telemetry): value = money saved, nothing stored in G`);
    // Người Bảo Hiểm: premium on passing Start
    const prem = zenOn => { const g = mk(T, { n: 3, chars: ['insurer', 'boss', 'fairy'], picks: [null, ['bequan', 'cankhon']] }); if (zenOn) zen(g, 1); return { g, st: rollTo(g, 0, 0) }; };
    let r = prem(false); ok(r.st.find(x => x.k === 'premium').from.length === 2, `${W} control: both foes pay the premium`);
    r = prem(true); const pr = r.st.find(x => x.k === 'premium');
    ok(pr && pr.from.length === 1 && pr.from[0][0] === 2 && r.g.G.pl[1].cash === T.START_CASH && trig(r.st, 1).length === 1, `${W} zen: the premium skips the holder`);
    ok(saved(r.g, 1) === T.INSURE_PREMIUM, `${W} zen premium value`);
    // Hiệp Đạo (Q9): the richest foe is protected, the take fizzles, no other victim
    const rb = zenOn => { const g = mk(T, { n: 3, chars: ['robin', 'boss', 'fairy'], picks: [null, ['bequan', 'cankhon']] }); g.G.pl[1].cash = 9000; if (zenOn) zen(g, 1); return { g, st: rollTo(g, 0, 0) }; };
    r = rb(false); ok(r.st.some(x => x.k === 'rob' && x.robin && x.v === 1 && x.amt === 900), `${W} control: Hiệp Đạo takes 10% of the richest foe`);
    r = rb(true); ok(!r.st.some(x => x.k === 'rob') && r.g.G.pl[1].cash === 9000 && r.g.G.pl[2].cash === T.START_CASH && trig(r.st, 1).length === 1 && saved(r.g, 1) === 900, `${W} Q9: Hiệp Đạo against zen fizzles (no re-target)`);
    // Kiến Trúc Sư: the pull happens, no money is taken (the pull step carries 0)
    const ar = zenOn => {
      const g = mk(T, { n: 3, chars: ['architect', 'boss', 'fairy'], picks: [null, ['bequan', 'cankhon']] }); g.G.pl[0].laps = 1; g.S.pl[0].laps = 1;
      g.G.props[c1].owner = 0; g.G.props[c1].lv = 4; g.G.pl[1].pos = c1 + 1; if (zenOn) zen(g, 1);
      g.G.turn = 0; g.G.step = 'visit'; g.G.visit = { i: c1, mode: 'upgrade' }; const n = g.log.length; g.ctl.doBuy(0, 5);
      return { g, st: stepsFrom(g, n) };
    };
    r = ar(false); const pl0 = r.st.find(x => x.k === 'pull'); ok(pl0 && pl0.amt > 0 && r.g.G.pl[1].pos === c1, `${W} control: the architect pulls and collects`);
    r = ar(true); const pl1 = r.st.find(x => x.k === 'pull');
    ok(pl1 && pl1.amt === 0 && pl1.v === 1 && r.g.G.pl[1].pos === c1 && r.g.G.pl[1].cash === T.START_CASH && trig(r.st, 1).length === 1 && saved(r.g, 1) === pl0.amt, `${W} Q9: zen: the pull still moves the token, takes nothing (${JSON.stringify(pl1)})`);
    // Kẻ Báo Thù: pays rent to the owner, wrecks a level, the refund from a protected owner is 0
    const av = zenOn => {
      const g = mk(T, { n: 3, chars: ['avenger', 'boss', 'fairy'], picks: [null, ['bequan', 'cankhon']] });
      g.G.props[c1].owner = 1; g.G.props[c1].lv = 2; if (zenOn) zen(g, 1);
      return { g, st: rollTo(g, 0, c1) };
    };
    r = av(false); const rev = r.st.find(x => x.k === 'pay' && x.why === 'revenge'); ok(rev && rev.amt > 0, `${W} control: the avenger takes money back`);
    r = av(true); ok(!r.st.some(x => x.k === 'pay' && x.why === 'revenge') && r.st.some(x => x.k === 'destroy') && r.g.G.props[c1].lv === 1 && saved(r.g, 1) === rev.amt, `${W} zen: no refund, the level is still destroyed`);
    // Sinh nhật (Team): foe pays nothing, the teammate pays
    const bd = mk(T, { n: 4, mode: 'team', chars: ['boss', 'chef', 'fairy', 'rich'], picks: [null, ['bequan', 'cankhon'], null, null] });
    const mate = T.mateOf(bd.G, 0), foes = [1, 2, 3].filter(x => x !== mate), zs = foes[0];
    bd.S.pl[zs].ids = ['bequan', 'cankhon']; zen(bd, zs);
    const bday = T.CARDS.findIndex(c => c.a.fn === 'bday'), chance = T.SQ.findIndex(q => q.t === 'chance');
    bd.G.deck = T.CARDS.map((_, i) => i); bd.G.deck.splice(bday, 1); bd.G.deck.unshift(bday); bd.G.deckPos = 0;
    const cashB = bd.G.pl.map(p => p && p.cash);
    st = rollTo(bd, 0, chance);
    const gifts = st.filter(x => x.k === 'gift').map(x => x.s).sort();
    ok(gifts.includes(mate) && !gifts.includes(zs) && gifts.includes(foes[1]) && bd.G.pl[zs].cash === cashB[zs] && trig(st, zs).length === 1 && saved(bd, zs) === T.BDAY_GIFT, `${W} zen: birthday gifts from ${gifts} (protected foe ${zs}, mate ${mate})`);
    ok(trig(st, mate).length === 0, `${W} a teammate is never "protected" against the card`);
    // zen: a protected seat is not protected from a teammate (isFoe) and the helper skips amounts of 0
    const tm = mk(T, { n: 4, mode: 'team', chars: ['robber', 'boss', 'fairy', 'rich'], picks: [null, null, null, null] }), m0 = T.mateOf(tm.G, 0);
    tm.S.pl[m0].ids = ['bequan', 'cankhon']; tm.G.pl[m0].pos = c1; zen(tm, m0); // teammates are not foes: the robber does not rob them anyway
    st = rollTo(tm, 0, c1);
    ok(!st.some(x => x.k === 'rob' && x.v === m0) && trig(st, m0).length === 0, `${W} teammate on the same square: no rob, no zen trigger`);
  }

  // ═══ 5b. zen with turns = N: a direct take is refused through the N complete turns and goes through from the START of turn N + 1 (N = 1: from the start of turn 1) ═══
  {
    const bdayCard = T.CARDS.findIndex(c => c.a.fn === 'bday'), chance = T.SQ.findIndex(q => q.t === 'chance');
    // attacker = seat 0 with the taker's character, holder = seat 1 (zen from a real Bế Quan), seat 2 bystander
    const takers = {
      robber: { char: 'robber', setup: h => { h.G.pl[1].pos = c1; }, go: h => rollTo(h, 0, c1), took: st => st.some(x => x.k === 'rob' && x.v === 1 && !x.robin) },
      robin: { char: 'robin', setup: h => { h.G.pl[1].cash = 9000; }, go: h => rollTo(h, 0, 0), took: st => st.some(x => x.k === 'rob' && x.robin && x.v === 1) },
      insurer: { char: 'insurer', setup: () => {}, go: h => rollTo(h, 0, 0), took: st => (st.find(x => x.k === 'premium') || { from: [] }).from.some(f => f[0] === 1) },
      birthday: { char: 'boss', setup: h => { h.G.deck = T.CARDS.map((_, i) => i); h.G.deck.splice(bdayCard, 1); h.G.deck.unshift(bdayCard); h.G.deckPos = 0; }, go: h => rollTo(h, 0, chance), took: st => st.some(x => x.k === 'gift' && x.s === 1 && x.to === 0) },
    };
    for (const N of [1, 2, 3]) {
      const TN = load(board, { skills: { bequan: { params: { turns: N } } } }), expiry = N === 1 ? 1 : N + 1; // the turn whose START ends the protection
      for (const [name, tk] of Object.entries(takers)) {
        for (let j = 0; j <= expiry + 1; j++) { // j turn starts of the holder have happened since the placement
          const h = mk(TN, { n: 3, chars: [tk.char, 'chef', 'fairy'], picks: [null, ['bequan', 'cankhon'], null] });
          h.G.turn = 1; h.G.step = 'roll'; ok(use(h, 1, { t: 'skill', id: 'bequan' }), `${W} ${name} N=${N}: bequan`);
          for (let k = 0; k < j; k++) K.tickTurnStart(h.S, 1); // (the engine does this at each turn start of the holder)
          tk.setup(h); const cash = h.G.pl[1].cash, st = tk.go(h), took = tk.took(st);
          const protectedNow = j < expiry;
          ok(took === !protectedNow && (protectedNow ? h.G.pl[1].cash === cash && skillSteps(st, x => x.what === 'zen' && x.outcome === 'effect' && x.s === 1).length === 1 : h.G.pl[1].cash < cash || name === 'birthday'),
            `${W} zen turns = ${N}, ${name}, after ${j} turn starts: ${protectedNow ? 'must be refused' : 'must go through'} (took ${took})`);
        }
      }
    }
    // the same through real play: a robber moves onto the holder's square just before each of the holder's turns (turns = 2: refused before turns 1, 2 and 3, allowed after turn 3 starts),
    // the holder passes Start in the middle of protected turn 1, and a new round does not cut it
    const T2 = load(board, { skills: { bequan: { params: { turns: 2 } } } });
    const h = mk(T2, { n: 3, chars: ['boss', 'chef', 'robber'], picks: [['bequan', 'dinhthan'], null, null] }), G = h.G;
    ok(use(h, 0, { t: 'skill', id: 'bequan' }), `${W} real play: bequan`); // ends the turn of seat 0, seat 1 is next
    const attempt = () => { // the robber (seat 2, the turn before the holder's) lands on the holder's square; its offer to buy the city is skipped so the turn passes to the holder
      const before = G.pl[0].cash; G.pl[0].pos = c1; G.pl[0].jail = 0; G.pl[2].jail = 0; G.pl[2].bus = false; G.pl[2].fly = false;
      const st = rollTo(h, 2, c1); if (G.step === 'visit') h.ctl.doSkip(2);
      return { took: st.some(x => x.k === 'rob' && x.v === 0), before, after: G.pl[0].cash };
    };
    const log0 = [];
    playOut(h); log0.push(attempt()); // seat 1 plays; the robber moves before the holder's turn 1: protected
    ok(G.turn === 0, `${W} real play: the holder's turn 1`);
    rollTo(h, 0, 0); // passes Start in the middle of protected turn 1 (the roll ends the turn)
    ok(G.pl[0].laps === 1 && K.isProtected(h.S, 0), `${W} real play: passing Start does not cut zen`);
    playOut(h); log0.push(attempt()); // before turn 2 (a later round): protected
    rollTo(h, 0, 0); playOut(h); log0.push(attempt()); // turn 2 happened; before turn 3's start: still protected
    ok(G.turn === 0 && !K.isProtected(h.S, 0), `${W} real play: the holder's turn 3 starts and zen is over`);
    rollTo(h, 0, 0); playOut(h); log0.push(attempt()); // after turn 3 started: not protected
    eq(log0.map(x => !x.took && x.before === x.after), [true, true, true, false], `${W} real play, zen turns = 2: robber attempts before turns 1, 2, 3 refused, after turn 3 started it takes`);
    ok(G.round >= 3, `${W} real play: rounds passed (${G.round})`);
  }

  // ═══ 6. seal (19): by round and by lap (H2, H7) ═══
  {
    const h = mk(T, { n: 3, picks: [['phongan', 'dinhthan'], ['kimdan', 'sucdia'], ['cankhon', 'bequan']] }), G = h.G, S = h.S;
    refused(h, 0, { t: 'skill', id: 'phongan', target: 0 }, `${W} phongan on myself`);
    accepts(h, 0, { t: 'skill', id: 'phongan', target: 1 }, `${W} phongan`);
    const seal = fxOf(h, 1, 'seal')[0];
    ok(seal && seal.by === 0 && seal.untilRound === 1 + REG.byId.phongan.params.maxRounds, `${W} seal until round ${seal && seal.untilRound}`);
    refused(h, 0, { t: 'skill', id: 'phongan', target: 1 }, `${W} phongan on a sealed target`);
    ok(K.isSealed(S, 1), `${W} sealed`);
    // a sealed seat cannot use its skills: not listed, refused, nothing spent
    G.turn = 1; G.step = 'roll'; give(h, 1, ['bequan', 'dinhthan']);
    ok(!T.legalActions(G, 1).some(a => a.t === 'skill') && T.skillWhy(G, 1, { id: 'bequan' }) === 'sealed', `${W} sealed seat: no skill listed, reason sealed`);
    refused(h, 1, { t: 'skill', id: 'bequan' }, `${W} sealed seat uses a skill`);
    ok(startOf(h, 1, 'bequan') === 0, `${W} sealed refusal spends nothing`);
    // a sealed target is also not protected from another seal, but marks placed stay: raise a mirror before being sealed (kept while sealed)
    G.turn = 0;
    // by round: untilRound = 4: ends when G.round reaches 4
    let ended = null, rounds = [];
    for (let g = 0; g < 30 && G.phase === 'play' && K.isSealed(S, 1); g++) { const n = h.log.length; if (G.turn === 1) G.pl[1].pos = 1; /* never reaches Start: only the round can end it */ playOut(h); const e = skillSteps(stepsFrom(h, n), x => x.outcome === 'end' && x.what === 'seal'); if (e.length) ended = { round: G.round, e }; rounds.push(G.round); }
    ok(ended && ended.round === seal.untilRound && ended.e.length === 1 && ended.e[0].s === 1 && ended.e[0].why === 'round' && ended.e[0].id === 'phongan', `${W} seal ends when G.round reaches ${seal.untilRound}: ${JSON.stringify(ended)}`);
    ok(!K.isSealed(S, 1) && fxOf(h, 1, 'seal').length === 0 && S.round === G.round, `${W} seal gone, S.round follows G.round`);
    G.turn = 1; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[1].jail = 0;
    ok(T.legalActions(G, 1).some(a => a.t === 'skill' && a.id === 'bequan'), `${W} after the seal the skill is listed again`);
  }
  {
    // by lap: passing Start ends the seal at once, with a step after the move
    const h = mk(T, { n: 3, picks: [['phongan', 'dinhthan'], null, null] }), G = h.G;
    h.ctl.apply(0, { t: 'skill', id: 'phongan', target: 1 });
    ok(K.isSealed(h.S, 1), `${W} sealed`);
    const st = rollTo(h, 1, 0);
    const i = st.findIndex(x => x.k === 'move'), e = st.findIndex(x => x.k === 'skill' && x.what === 'seal');
    ok(st[i].passGo && e > i && st[e].s === 1 && st[e].why === 'lap' && st[e].outcome === 'end', `${W} seal ends by lap after the move step ${JSON.stringify(st.map(x => x.k))}`);
    ok(!K.isSealed(h.S, 1) && G.round === 1 && h.S.pl[1].laps === 1 && G.pl[1].laps === 1, `${W} lap: seal gone in round 1, laps in sync`);
    // PARAMETER: maxRounds
    const T2 = load(board, { skills: { phongan: { params: { maxRounds: 1 } } } }), h2 = mk(T2, { n: 3, picks: [['phongan', 'dinhthan'], null, null] });
    h2.ctl.apply(0, { t: 'skill', id: 'phongan', target: 1 });
    ok(fxOf(h2, 1, 'seal')[0].untilRound === 2, `${W} param maxRounds = 1 -> untilRound 2`);
    playOut(h2); playOut(h2); playOut(h2);
    ok(h2.G.round === 2 && !K.isSealed(h2.S, 1), `${W} param maxRounds = 1: seal over after one round`);
  }

  // ═══ 7. trap (17) and ward (21): placement, validity, expiry (H7) ═══
  {
    const h = mk(T, { n: 3, picks: [['diavong', 'cuucung'], ['diavong', 'cuucung'], null] }), G = h.G, S = h.S;
    G.props[c1].owner = 0; G.props[c1].lv = 1; G.props[c2].owner = 1; G.props[c2].lv = 1; G.props[tours[0]].owner = 0;
    refused(h, 0, { t: 'skill', id: 'diavong' }, `${W} trap without a square`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: c2 }, `${W} trap on a foe's property`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: c1 + 1 === c2 ? c1 + 2 : c1 + 1 }, `${W} trap on a square that is nobody's`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: 0 }, `${W} trap on Start`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: -1 }, `${W} trap on square -1`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: T.N }, `${W} trap beyond the board`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: c1, target: 1 }, `${W} trap with a stray target`);
    refused(h, 0, { t: 'skill', id: 'diavong', i: String(c1) }, `${W} trap with a string square`);
    const n0 = h.log.length;
    accepts(h, 0, { t: 'skill', id: 'diavong', i: c1 }, `${W} trap`);
    const u = stepsFrom(h, n0);
    eq(u, [{ k: 'skill', id: 'diavong', s: 0, outcome: 'use', i: c1 }], `${W} trap use step`);
    ok(S.traps[c1] && S.traps[c1].owner === 0 && S.traps[c1].until === G.pl[0].laps + REG.byId.diavong.params.laps && G.step === 'roll' && G.turn === 0, `${W} trap placed ${JSON.stringify(S.traps)}`);
    refused(h, 1, { t: 'skill', id: 'diavong', i: c1 }, `${W} trap: not my turn`);
    G.turn = 1; refused(h, 1, { t: 'skill', id: 'diavong', i: c1 }, `${W} trap on a square that already has one (another owner's property)`); G.turn = 0;
    refused(h, 0, { t: 'skill', id: 'diavong', i: tours[0] }, `${W} trap: second use (limit)`);
    // ward on the same square: allowed (one trap + one ward per square)
    accepts(h, 0, { t: 'skill', id: 'cuucung', i: c1 }, `${W} ward on a trapped square`);
    ok(S.wards[c1] && S.wards[c1].owner === 0, `${W} ward placed`);
    // Q5 (decided 2026-12-23): a trap / ward goes on a city or tour of its owner, never on a mortgaged property
    const t = mk(T, { n: 2, picks: [['diavong', 'cuucung'], null] }); t.G.props[tours[0]].owner = 0; t.G.props[c1].owner = 0; t.G.props[c1].lv = 5; t.G.props[c1].mort = { amt: 100, from: 1, due: 6 };
    refused(t, 0, { t: 'skill', id: 'cuucung', i: c1 }, `${W} Q5: ward on a mortgaged city`);
    refused(t, 0, { t: 'skill', id: 'diavong', i: c1 }, `${W} Q5: trap on a mortgaged city`);
    ok(use(t, 0, { t: 'skill', id: 'diavong', i: tours[0] }) && t.S.traps[tours[0]], `${W} Q5: a trap on a tour is fine`);
    ok(t.T.legalActions(t.G, 0).every(a => !(a.t === 'skill' && a.i === c1)) && t.T.legalActions(t.G, 0).some(a => a.t === 'skill' && a.id === 'cuucung' && a.i === tours[0]), `${W} Q5: legalActions agrees (no mortgaged square, the tour is listed)`);
    delete t.G.props[c1].mort; ok(use(t, 0, { t: 'skill', id: 'cuucung', i: c1 }), `${W} Q5: once redeemed the same city takes a ward`);
    // ENG-4: mortgaging a property that carries a Sốt Đất mark clears the mark ('end' why 'mortgage'); a trap stays (Q5 open point for traps)
    const mo = mk(T, { n: 2, picks: [['diavong', 'cuucung'], null], opts: { mortOn: true } }); mo.G.props[c1].owner = 0; mo.G.props[c1].lv = 5; mo.G.pl[0].laps = 1; mo.S.pl[0].laps = 1;
    mo.ctl.apply(0, { t: 'skill', id: 'diavong', i: c1 }); mo.ctl.apply(0, { t: 'skill', id: 'cuucung', i: c1 }); mo.ctl.doMortgage(0, c1);
    ok(mo.G.props[c1].mort && mo.S.traps[c1] && !mo.S.wards[c1] && T.squareEffectOf(mo.G, 'trap', c1) && T.squareEffectOf(mo.G, 'ward', c1) === null, `${W} a trap stays on a property mortgaged later, the hot mark is cleared`);
    // expiry: the owner's next pass of Start ends the trap (one lap); the Sốt Đất mark has no duration and stays
    const st = rollTo(h, 0, 0);
    const mv = st.findIndex(x => x.k === 'move' && x.passGo), en = skillSteps(st, x => x.outcome === 'end');
    ok(mv >= 0 && en.length === 1 && en.every(x => st.indexOf(x) > mv && x.s === 0 && x.why === 'lap' && x.i === c1) && en[0].what === 'trap', `${W} the trap ends at the owner's Start pass, the hot mark does not ${JSON.stringify(en)}`);
    ok(Object.keys(S.traps).length === 0 && S.wards[c1] && S.wards[c1].owner === 0 && !('until' in S.wards[c1]) && S.pl[0].laps === G.pl[0].laps, `${W} trap removed, hot mark stays (no until)`);
    // another seat passing Start does not end them
    const o = mk(T, { n: 3, picks: [['diavong', 'cuucung'], null, null] }); o.G.props[c1].owner = 0; o.ctl.apply(0, { t: 'skill', id: 'diavong', i: c1 }); rollTo(o, 1, 0);
    ok(o.S.traps[c1], `${W} another seat's lap does not end my trap`);
    // PARAMETER: laps = 2 keeps it through the first pass
    const T2 = load(board, { skills: { diavong: { params: { laps: 2 } } } }), h2 = mk(T2, { n: 3, picks: [['diavong', 'cuucung'], null, null] });
    h2.G.props[c1].owner = 0; h2.ctl.apply(0, { t: 'skill', id: 'diavong', i: c1 }); h2.ctl.apply(0, { t: 'skill', id: 'cuucung', i: c1 });
    ok(h2.S.traps[c1].until === 2 && h2.S.wards[c1].owner === 0, `${W} param laps = 2`);
    let s1 = rollTo(h2, 0, 0);
    ok(h2.S.traps[c1] && h2.S.wards[c1] && !s1.some(x => x.k === 'skill' && x.outcome === 'end'), `${W} param laps = 2: still there after the first pass`);
    s1 = rollTo(h2, 0, 0); h2.G.pl[0].pos = 0;
    ok(!h2.S.traps[c1] && h2.S.wards[c1], `${W} param laps = 2: the trap is gone after the second pass, the hot mark stays`);
    // S2-F (Q4): the rules dissolve a trap and a ward when the property is sold; the helpers do the same by hand (details: tests/tycoon_skills_rent.js)
    const p = mk(T, { n: 2, picks: [['diavong', 'cuucung'], null] }); p.G.props[c1].owner = 0; p.G.props[c1].lv = 2;
    p.ctl.apply(0, { t: 'skill', id: 'diavong', i: c1 }); p.ctl.apply(0, { t: 'skill', id: 'cuucung', i: c1 });
    p.G.turn = 0; p.G.step = 'debt'; p.G.debt = { to: -1, amt: 99999, why: 'tax' }; const nSell = p.log.length; p.ctl.doSell(0, c1);
    ok(p.G.props[c1].owner === -1 && !p.S.traps[c1] && !p.S.wards[c1] && stepsFrom(p, nSell).filter(x => x.k === 'skill' && x.outcome === 'end' && x.why === 'owner').length === 2, `${W} a sold property loses its trap and ward (two end steps)`);
    p.S.traps[c1] = { owner: 0, until: 9 }; p.S.wards[c1] = { owner: 0, until: 9 };
    const ds = []; T.dropSquareEffects(p.G, c1, ds);
    ok(!p.S.traps[c1] && !p.S.wards[c1] && ds.length === 2 && ds.every(x => x.k === 'skill' && x.outcome === 'end' && x.i === c1 && x.s === 0 && x.why === 'owner'), `${W} dropSquareEffects removes both and writes end steps ${JSON.stringify(ds)}`);
    // dropSeatEffects (bankrupt seat): its traps and wards go, marks and stats stay
    const b = mk(T, { n: 3, picks: [['diavong', 'cuucung'], null, null] }); b.G.props[c1].owner = 0; b.G.props[c2].owner = 0;
    b.ctl.apply(0, { t: 'skill', id: 'diavong', i: c1 }); b.ctl.apply(0, { t: 'skill', id: 'cuucung', i: c2 }); mark(b, 0, { id: 'mirror', by: 0 }); mark(b, 1, { id: 'lock', by: 0, turn: 5 });
    const bs = []; T.dropSeatEffects(b.G, 0, bs);
    ok(Object.keys(b.S.traps).length === 0 && Object.keys(b.S.wards).length === 0 && bs.length === 2 && fxOf(b, 0, 'mirror').length === 1 && fxOf(b, 1, 'lock').length === 1 && metric(b, 'diavong', 'use', 0).length === 1 && bs.every(x => x.why === 'bankrupt'), `${W} dropSeatEffects`);
    const off = mk(T, { n: 2, opts: { skills: false } }); T.dropSquareEffects(off.G, c1, []); T.dropSeatEffects(off.G, 0, []);
    ok(!off.G.skills, `${W} the drop helpers do nothing when skills are off`);
  }

  // ═══ 7b. ownership safety: with the S2-C code a trap / ward never takes effect for a placer who no longer owns the square or who is bankrupt ═══
  // Nothing dissolves them yet (the ownership writes are S2-F, bankruptcy S2-G): they stay in G.skills, and squareEffectOf, the ONLY accessor the rules may read
  // traps and wards through, treats them as inactive. An entry that is not live does not count as "already there": the NEW owner places its own at once, and the
  // stale entries of the square are removed right before that placement (the one cleanup of S2-C)
  {
    const trapped = extra => {
      const h = mk(T, Object.assign({ n: 3, picks: [['diavong', 'cuucung'], ['diavong', 'cuucung'], null], opts: { mortOn: true, aucOn: true, loanOn: true } }, extra));
      h.G.props[c1].owner = 0; h.G.props[c1].lv = 1;
      ok(use(h, 0, { t: 'skill', id: 'diavong', i: c1 }) && use(h, 0, { t: 'skill', id: 'cuucung', i: c1 }), `${W} ownership: effects placed`);
      ok(T.squareEffectOf(h.G, 'trap', c1) && T.squareEffectOf(h.G, 'ward', c1) && T.squareEffectOf(h.G, 'trap', c1).owner === 0, `${W} ownership: control: active while the placer owns the square`);
      return h;
    };
    const inactive = (h, label, sq = c1, kept = false) => {
      if (kept) ok(h.S.traps[sq] && h.S.wards[sq] && h.S.traps[sq].owner === 0 && h.S.wards[sq].owner === 0, `${W} ${label}: kept`);
      else ok(!h.S.traps[sq] && !h.S.wards[sq], `${W} ${label}: dissolved by the rules (S2-F)`);
      ok(T.squareEffectOf(h.G, 'trap', sq) === null && T.squareEffectOf(h.G, 'ward', sq) === null, `${W} ${label}: the accessor reports them inactive (owner now ${h.G.props[sq].owner}, placer out: ${h.G.pl[0].out})`);
    };
    const buy = (h, who = 1, sq = c1) => { h.G.props[sq].owner = who; h.G.props[sq].lv = 1; h.G.pl[who].cash = 5000; }; // the bank sells it to `who`
    const newOwnerPlaces = (h, label, buyer = 1, sq = c1, stale = false) => { // stale: a hand-made owner write left the old entries behind (the rules never do)
      const G = h.G;
      G.turn = buyer; G.step = 'roll'; G.again = false; G.doubles = 0; G.pick = null; G.visit = null; G.debt = null; G.auc = null; G.pl[buyer].jail = 0; G.pl[buyer].bus = false; G.pl[buyer].fly = false;
      if (stale) ok(G.props[sq].owner === buyer && h.S.traps[sq] && h.S.wards[sq] && h.S.traps[sq].owner !== buyer, `${W} ${label}: new owner ${buyer}, the old entries are still in G.skills`);
      else ok(G.props[sq].owner === buyer && !h.S.traps[sq] && !h.S.wards[sq], `${W} ${label}: new owner ${buyer}, nothing of the old owner is left`);
      const trap = { t: 'skill', id: 'diavong', i: sq }, ward = { t: 'skill', id: 'cuucung', i: sq }, before = snap(G);
      const wt = T.skillWhy(G, buyer, trap), ww = T.skillWhy(G, buyer, ward), la = T.legalActions(G, buyer), okt = T.okSkill(G, buyer, trap);
      ok(snap(G) === before, `${W} ${label}: checking and listing leave no trace`);
      ok(wt === null && ww === null && okt && la.some(a => a.id === 'diavong' && a.i === sq) && la.some(a => a.id === 'cuucung' && a.i === sq), `${W} ${label}: the new owner may place a trap and a ward (${wt} / ${ww})`);
      ok(T.squareEffectOf(G, 'trap', sq) === null && T.squareEffectOf(G, 'ward', sq) === null, `${W} ${label}: in between, nothing counts as an effect`);
      exactSkills(T, G, buyer, `${W} ${label} (new owner)`);
      ok(snap(G) === before, `${W} ${label}: exactness probing left no trace`);
      ok(use(h, buyer, trap) && use(h, buyer, ward), `${W} ${label}: placed`);
      ok(h.S.traps[sq].owner === buyer && h.S.wards[sq].owner === buyer && T.squareEffectOf(G, 'trap', sq) === h.S.traps[sq] && T.squareEffectOf(G, 'ward', sq) === h.S.wards[sq], `${W} ${label}: the new entries replace the old ones and are active ${JSON.stringify([h.S.traps[sq], h.S.wards[sq]])}`);
      ok(h.S.traps[sq].until === G.pl[buyer].laps + REG.byId.diavong.params.laps, `${W} ${label}: the new trap has the new owner's lap`);
    };
    // takeover
    let h = trapped(); h.G.pl[1].cash = 5000; rollTo(h, 1, c1); ok(h.G.step === 'visit' && h.G.visit.mode === 'takeover', `${W} takeover offered`); h.ctl.doTakeover(1);
    ok(h.G.props[c1].owner === 1, `${W} takeover done`); inactive(h, 'takeover');
    newOwnerPlaces(h, 'takeover');
    // the lap tick still expires entries, stale ones too: the old owner (still in the game) passes Start
    h = trapped(); h.G.props[c1].owner = 1; const ls = rollTo(h, 0, 0);
    ok(!h.S.traps[c1] && h.S.wards[c1] && T.squareEffectOf(h.G, 'ward', c1) === null && skillSteps(ls, x => x.outcome === 'end' && x.why === 'lap' && x.i === c1).length === 1, `${W} the lap tick expires stale entries too`);
    // buy-back by the ORIGINAL placer (owner decision 2026-12-23, done in S2-F): the rules dissolved the entries when the property was sold, so nothing comes back to life
    h = trapped(); h.G.step = 'debt'; h.G.debt = { to: -1, amt: 99999, why: 'tax' }; h.ctl.doSell(0, c1); h.G.props[c1].owner = 0; h.G.props[c1].lv = 1; h.G.debt = null; h.G.step = 'roll';
    ok(!h.S.traps[c1] && !h.S.wards[c1] && T.squareEffectOf(h.G, 'trap', c1) === null && T.squareEffectOf(h.G, 'ward', c1) === null, `${W} bought back by the original placer: no trap, no ward (no revival)`);
    h.S.pl[0].used = {}; delete h.S.pl[0].rc; h.G.turn = 0; h.G.again = false; h.G.doubles = 0;
    ok(T.skillWhy(h.G, 0, { id: 'diavong', i: c1 }) === null, `${W} ... and the square is free for a new placement`);
    // a hand-made owner write (a stale entry the rules never leave): a NEW owner places its own, which removes the stale ones; the original placer's buy-back then revives nothing
    h = trapped(); h.G.props[c1].owner = 1; newOwnerPlaces(h, 'hand-made sale, then placed', 1, c1, true); h.G.props[c1].owner = 0;
    ok(T.squareEffectOf(h.G, 'trap', c1) === null && h.S.traps[c1].owner === 1, `${W} after a new owner placed its own, the original placer's buy-back revives nothing`);
    // Hacker takeover
    h = trapped({ chars: ['boss', 'hacker', 'fairy'] }); h.rng.queue.proc = [0]; const hs = rollTo(h, 1, c1);
    ok(hs.some(x => x.k === 'hack' && x.s === 1) && h.G.props[c1].owner === 1, `${W} Hacker took the city`); inactive(h, 'Hacker takeover'); newOwnerPlaces(h, 'Hacker takeover');
    // Cơ Hội swap card: seat 0 loses c1 to seat 1 and gets c2 (seat 1's own trap on c2 would be stale for seat 0 the same way)
    h = trapped(); h.G.props[c2].owner = 1; h.G.props[c2].lv = 1; h.G.turn = 1; h.G.step = 'pick'; h.G.pick = { kind: 'swapTheirs', opts: [c1], optional: true, data: { mine: c2 } }; h.ctl.doPick(1, c1);
    ok(h.G.props[c1].owner === 1 && h.G.props[c2].owner === 0, `${W} swap done`); inactive(h, 'swap card', c1); newOwnerPlaces(h, 'swap card');
    // forced sale card (the bank buys it)
    h = trapped(); h.G.turn = 1; h.G.step = 'pick'; h.G.pick = { kind: 'forceSell', opts: [c1], optional: false, data: null }; h.ctl.doPick(1, c1);
    ok(h.G.props[c1].owner === -1, `${W} forced sale done`); inactive(h, 'forced sale'); buy(h); newOwnerPlaces(h, 'forced sale, then bought');
    // sale in debt
    h = trapped(); h.G.step = 'debt'; h.G.debt = { to: -1, amt: 99999, why: 'tax' }; h.ctl.doSell(0, c1);
    ok(h.G.props[c1].owner === -1, `${W} sale in debt done`); inactive(h, 'sale in debt');
    // the property sold to the bank and bought by a NEW owner
    buy(h); h.G.debt = null; newOwnerPlaces(h, 'sale in debt, then bought');
    // bankruptcy (liquidate): every property of the placer goes, the placer is out
    h = trapped(); h.G.props[c2].owner = 0; h.G.step = 'debt'; h.G.debt = { to: 1, amt: 99999, why: 'rent', i: c1 }; h.ctl.doBankrupt(0);
    ok(h.G.pl[0].out && h.G.props[c1].owner === -1, `${W} bankruptcy done`); inactive(h, 'bankruptcy'); give(h, 2, ['diavong', 'cuucung']); buy(h, 2); newOwnerPlaces(h, 'bankruptcy of the placer, then bought', 2);
    // a placer who is out but whose square still carries its name (hand-made): inactive as well
    h = trapped(); h.G.pl[0].out = true; ok(h.G.props[c1].owner === 0 && T.squareEffectOf(h.G, 'trap', c1) === null && T.squareEffectOf(h.G, 'ward', c1) === null, `${W} a placer who is out has no active effect`);
    h.G.pl[0].out = false; delete h.G.seats[0]; ok(T.squareEffectOf(h.G, 'trap', c1) === null, `${W} a placer without a seat has no active effect`);
    // Người Bảo Hiểm rescue: the kept (cheapest) property keeps its effect ACTIVE, the properties sold lose theirs
    h = mk(T, { n: 3, chars: ['insurer', 'boss', 'fairy'], picks: [['diavong', 'cuucung'], null, null] });
    h.G.props[c1].owner = 0; h.G.props[c1].lv = 1; h.G.props[c2].owner = 0; h.G.props[c2].lv = 3;
    ok(use(h, 0, { t: 'skill', id: 'diavong', i: c2 }) && use(h, 0, { t: 'skill', id: 'cuucung', i: c1 }), `${W} insurer: effects placed`);
    h.G.step = 'debt'; h.G.debt = { to: 1, amt: 99999, why: 'rent', i: c1 }; h.ctl.doBankrupt(0);
    ok(!h.G.pl[0].out && h.G.pl[0].insured && h.G.props[c1].owner === 0 && h.G.props[c2].owner === -1, `${W} insurer rescue: the cheapest property is kept, the other sold`);
    ok(!h.S.traps[c2] && h.S.wards[c1], `${W} insurer rescue: the sold property's trap is dissolved, the kept property's ward stays`);
    ok(T.squareEffectOf(h.G, 'ward', c1) && T.squareEffectOf(h.G, 'ward', c1).owner === 0 && T.squareEffectOf(h.G, 'trap', c2) === null, `${W} insurer rescue: the kept property's ward is active, the sold property's trap is not`);
    // auction: bought by a bidder, and bought by the bank at the floor
    for (const bid of [true, false]) {
      h = trapped(); h.G.props[c1].lv = 5; h.G.seats[1].type = 'human'; h.G.seats[2].type = 'human'; h.G.pl[0].laps = 1; h.S.pl[0].laps = 1;
      h.G.turn = 0; h.G.step = 'roll'; h.ctl.doAuction(0, c1); ok(h.G.auc && h.aucTimers.length === 1, `${W} auction opened`);
      if (bid) h.ctl.doBid(1, h.G.auc.id, h.G.auc.floor + 50);
      h.aucTimers.shift()();
      ok(!h.G.auc && h.G.props[c1].owner === (bid ? 1 : -1), `${W} auction ${bid ? 'won by a bidder' : 'bought by the bank'}`); inactive(h, bid ? 'auction (bidder)' : 'auction (bank)');
      if (!bid) buy(h);
      newOwnerPlaces(h, bid ? 'auction (bidder)' : 'auction (bank, then bought)');
    }
    // foreclosure of a mortgage that fell due: the trap was placed before the mortgage (placement on a mortgaged property is refused)
    h = trapped(); h.G.props[c1].lv = 5; h.G.props[c1].mort = { amt: 100, from: 1, due: 1 }; h.G.turn = 1; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; playOut(h); playOut(h); // seats 1 and 2 play, then the owner's turn starts
    ok(h.G.props[c1].owner === -1 && stepsFrom(h, 0).some(x => x.k === 'foreclose' && x.i === c1), `${W} foreclosure done`); inactive(h, 'foreclosure');
    // loan due: the cheapest property is sold at the placer's turn start
    h = trapped({ opts: { loanOn: true, mortOn: true } }); h.G.pl[0].cash = 0; h.G.pl[0].loan = { amt: 100, from: 1, due: 1 }; h.G.props[c1].lv = 5; h.G.turn = 1; h.G.step = 'roll'; h.G.again = false; h.G.doubles = 0; playOut(h); playOut(h);
    ok(h.G.props[c1].owner === -1 && h.G.pl[0].loan === null && stepsFrom(h, 0).some(x => x.k === 'loanDue'), `${W} loan due sold the property`); inactive(h, 'loan due sale');
    // the engine reads traps and wards nowhere but in squareEffectOf (and the two drop helpers): S2-E / S2-F must keep it that way. S2-E adds exactly two lines in the
    // path scan (pathScan): scanTraps is given a view built from squareEffectOf (never G.skills.traps), and the fired trap is deleted (the one write)
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'tycoon-hex', 'engine.js'), 'utf8').split('\n');
    const reads = src.map((l, n) => [l, n]).filter(([l]) => !/^\s*\/\//.test(l) && /\bS\.(traps|wards)\b|trapAt|wardAt|scanTraps/.test(l)).map(([l]) => l.trim());
    ok(reads.length === 3 && /\(kind === 'trap' \? S\.traps : S\.wards\)\[i\]/.test(reads[0]) && /^const hit = any \? SK\.scanTraps\(live, REG, path, s,/.test(reads[1]) && /^delete S\.traps\[hit\.square\];$/.test(reads[2]), `${W} no other code reads G.skills.traps / wards: ${JSON.stringify(reads)}`);
  }

  // ═══ 8. mirror (20), shield (23), debuff.rent (15), salary cut (16): placement and consumption through doSkill ═══
  {
    const h = mk(T, { n: 4, picks: [['phongtoa', 'dinhthan'], ['cankhon', 'tauhoa'], ['tietlo', 'phongan'], null] }), G = h.G, S = h.S;
    G.turn = 1; accepts(h, 1, { t: 'skill', id: 'cankhon' }, `${W} cankhon`);
    ok(fxOf(h, 1, 'mirror').length === 1 && G.turn === 1 && G.step === 'roll', `${W} mirror raised, turn goes on`);
    refused(h, 1, { t: 'skill', id: 'cankhon' }, `${W} cankhon with the mirror up`);
    refused(h, 1, { t: 'skill', id: 'cankhon', target: 2 }, `${W} cankhon with a target`);
    // tauhoa is not reflected by the mirror: it lands on the mirror holder's target... aimed at the mirror holder from seat 2 (picks differ): use a fresh state below
    // attack.single on the mirror holder: reflected, mirror consumed exactly once
    G.turn = 0; G.step = 'roll'; const n0 = h.log.length;
    accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} phongtoa on a mirror`);
    const st = stepsFrom(h, n0);
    ok(fxOf(h, 1, 'mirror').length === 0 && fxOf(h, 1, 'lock').length === 0 && fxOf(h, 0, 'lock').length === 1 && fxOf(h, 0, 'lock')[0].by === 1, `${W} mirror: the lock lands on the attacker, the mirror is gone`);
    eq(st, [{ k: 'skill', id: 'phongtoa', s: 0, outcome: 'use', on: 1, blocked: 'mirror', reflected: true }], `${W} mirror: one step tells it all`);
    ok(metric(h, 'cankhon', 'trigger', 1).length === 1 && metric(h, 'phongtoa', 'blocked', 0).length === 1 && metric(h, 'phongtoa', 'use', 0).length === 1 && S.events.length === 0 && Object.keys(S.stats).length === 0, `${W} mirror metrics go to telemetry`);
    // the next attack on seat 1 is not reflected (mirror used up)
    G.turn = 2; G.step = 'roll'; accepts(h, 2, { t: 'skill', id: 'phongan', target: 1 }, `${W} phongan after the mirror was used`);
    ok(fxOf(h, 1, 'seal').length === 1 && fxOf(h, 2, 'seal').length === 0, `${W} mirror consumed exactly once`);
  }
  {
    // a reflected attack that meets a mark the attacker already carries: the use is spent and the effect is wasted (the one race of Q3)
    const h = mk(T, { n: 3, picks: [['phongtoa', 'dinhthan'], ['cankhon', 'tauhoa'], null] });
    mark(h, 1, { id: 'mirror', by: 1 }); mark(h, 0, { id: 'lock', by: 2, turn: 9 });
    const n0 = h.log.length; accepts(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} reflected onto a locked attacker`);
    const st = stepsFrom(h, n0);
    ok(st.length === 1 && st[0].reflected === true && metric(h, 'phongtoa', 'wasted', 0).length === 1 && startOf(h, 0, 'phongtoa') === 1 && fxOf(h, 0, 'lock').length === 1 && fxOf(h, 1, 'lock').length === 0, `${W} wasted reflection (telemetry only) ${JSON.stringify(st)}`);
    // debuff.rent is blocked by a shield but never reflected: the mirror stays
    const d = mk(T, { n: 3, picks: [['tauhoa', 'dinhthan'], ['cankhon', 'bequan'], null] });
    mark(d, 1, { id: 'mirror', by: 1 });
    accepts(d, 0, { t: 'skill', id: 'tauhoa', target: 1 }, `${W} tauhoa on a mirror`);
    const r = fxOf(d, 1, 'rentUp');
    ok(fxOf(d, 1, 'mirror').length === 1 && r.length === 1 && r[0].by === 0 && r[0].x === REG.byId.tauhoa.params.rentMult && fxOf(d, 0, 'rentUp').length === 0, `${W} tauhoa is not reflected: ${JSON.stringify(d.S.pl[1].fx)}`);
    refused(d, 0, { t: 'skill', id: 'tauhoa', target: 1 }, `${W} tauhoa on a target that already carries rentUp`);
    // salary cut (16): placement only here (the split is S2-E)
    const c = mk(T, { n: 3, picks: [['tietlo', 'dinhthan'], null, null] }); const ct = c.log.length;
    accepts(c, 0, { t: 'skill', id: 'tietlo', target: 2 }, `${W} tietlo`);
    const sc = fxOf(c, 2, 'salaryCut');
    ok(sc.length === 1 && sc[0].by === 0 && sc[0].rate === REG.byId.tietlo.params.cutRate, `${W} salaryCut mark ${JSON.stringify(sc)}`);
    refused(c, 0, { t: 'skill', id: 'tietlo', target: 2 }, `${W} tietlo again`);
    // an attacker's shield stops a reflected effect
    const s = mk(T, { n: 3, picks: [['phongtoa', 'dinhthan'], ['cankhon', 'bequan'], null] });
    mark(s, 1, { id: 'mirror', by: 1 }); mark(s, 0, { id: 'shield', by: 0 });
    const ns = s.log.length; accepts(s, 0, { t: 'skill', id: 'phongtoa', target: 1 }, `${W} reflected onto a shielded attacker`);
    const ss = stepsFrom(s, ns);
    ok(fxOf(s, 0, 'shield').length === 0 && fxOf(s, 0, 'lock').length === 0 && fxOf(s, 1, 'mirror').length === 0 && ss.length === 1 && ss[0].blocked === 'shield' && ss[0].reflected === true && metric(s, 'songlong', 'trigger', 0).length === 1 && metric(s, 'cankhon', 'trigger', 1).length === 1, `${W} the attacker's shield absorbs the reflection ${JSON.stringify(ss)}`);
  }
  {
    // Song Long (Team Mode only): shields for both; consumed once each; teammate out = user only; Solo refuses it
    const h = mk(T, { n: 4, mode: 'team', picks: [['songlong', 'bequan'], null, null, null] }), G = h.G;
    const mate = T.mateOf(G, 0), foe = [1, 2, 3].find(x => x !== mate);
    const n0 = h.log.length; accepts(h, 0, { t: 'skill', id: 'songlong' }, `${W} songlong`);
    ok(fxOf(h, 0, 'shield').length === 1 && fxOf(h, mate, 'shield').length === 1 && stepsFrom(h, n0)[0].on === mate, `${W} songlong: a shield each (${JSON.stringify(stepsFrom(h, n0))})`);
    refused(h, 0, { t: 'skill', id: 'songlong' }, `${W} songlong again`);
    refused(h, 0, { t: 'skill', id: 'songlong', target: foe }, `${W} songlong with a target`);
    // a foe's attack on the teammate is blocked once, the user's shield stays
    give(h, foe, ['phongtoa', 'dinhthan']); G.turn = foe; G.step = 'roll';
    const n1 = h.log.length; accepts(h, foe, { t: 'skill', id: 'phongtoa', target: mate }, `${W} phongtoa on a shielded teammate`);
    const sb = stepsFrom(h, n1);
    ok(fxOf(h, mate, 'shield').length === 0 && fxOf(h, mate, 'lock').length === 0 && fxOf(h, 0, 'shield').length === 1 && sb.length === 1 && sb[0].blocked === 'shield' && !sb[0].reflected && metric(h, 'songlong', 'trigger', mate).length === 1 && metric(h, 'phongtoa', 'blocked', foe).length === 1 && startOf(h, foe, 'phongtoa') === 1, `${W} shield blocked it once and the use is spent ${JSON.stringify(sb)}`);
    const n2 = h.log.length; accepts(h, foe, { t: 'skill', id: 'dinhthan', target: 0 }, `${W} dinhthan on the other shielded seat`);
    ok(fxOf(h, 0, 'shield').length === 0 && fxOf(h, 0, 'freeze').length === 0 && metric(h, 'songlong', 'trigger', 0).length === 1, `${W} the user's shield is consumed by its own attack, exactly once`);
    // teammate out: only the user gets a shield
    const o = mk(T, { n: 4, mode: 'team', picks: [['songlong', 'bequan'], null, null, null] }), m2 = T.mateOf(o.G, 0); o.G.pl[m2].out = true;
    accepts(o, 0, { t: 'skill', id: 'songlong' }, `${W} songlong with the teammate out`);
    ok(fxOf(o, 0, 'shield').length === 1 && fxOf(o, m2, 'shield').length === 0 && stepsFrom(o, 0)[0].on === undefined, `${W} songlong teammate out: only the user`);
    // Solo: forged picks are refused (team-only)
    const s = mk(T, { n: 3 }); give(s, 0, ['songlong', 'bequan']);
    refused(s, 0, { t: 'skill', id: 'songlong' }, `${W} songlong in Solo`);
    ok(T.skillWhy(s.G, 0, { id: 'songlong' }) === 'team-only' && !T.legalActions(s.G, 0).some(a => a.id === 'songlong'), `${W} solo: reason team-only`);
    // PARAMETER: shields = 2
    const T2 = load(board, { skills: { songlong: { params: { shields: 2 } } } }), p = mk(T2, { n: 4, mode: 'team', picks: [['songlong', 'bequan'], null, null, null] });
    p.ctl.apply(0, { t: 'skill', id: 'songlong' });
    ok(fxOf(p, 0, 'shield').length === 2 && fxOf(p, T2.mateOf(p.G, 0), 'shield').length === 2, `${W} param shields = 2`);
    // Team Mode: foe skills never target a teammate, and the listing agrees
    const tm = mk(T, { n: 4, mode: 'team', picks: [['phongtoa', 'dinhthan'], null, null, null] }), tmate = T.mateOf(tm.G, 0);
    refused(tm, 0, { t: 'skill', id: 'phongtoa', target: tmate }, `${W} phongtoa on my teammate`);
    const tg = T.legalActions(tm.G, 0).filter(a => a.t === 'skill' && a.id === 'phongtoa').map(a => a.target).sort();
    eq(tg, [1, 2, 3].filter(x => x !== tmate), `${W} legal targets exclude the teammate`);
    const sm = mk(T, { n: 4, picks: [['phongtoa', 'dinhthan'], null, null, null] });
    eq(T.legalActions(sm.G, 0).filter(a => a.t === 'skill' && a.id === 'phongtoa').map(a => a.target), [1, 2, 3], `${W} solo targets are every other seat`);
  }

  // ═══ 8b. turns: N (decided 2026-12-23): a freeze / lock covers the holder's next N COMPLETE turns, counted from the first turn that starts after the placement ═══
  {
    const T2 = load(board, { skills: { phongtoa: { params: { turns: 2 } }, dinhthan: { params: { turns: 2 } }, bequan: { params: { turns: 2 } }, tauhoa: { params: { rentMult: 1.5 } }, tietlo: { params: { cutRate: 0.25 } } } });
    // lock, N = 2: locked on both of seat 1's next turns, free on the third; passing Start during the first one does not cut it
    let h = mk(T2, { n: 2, picks: [['phongtoa', 'dinhthan'], null] });
    h.ctl.apply(0, { t: 'skill', id: 'phongtoa', target: 1 });
    ok(fxOf(h, 1, 'lock')[0].turn === 1 && fxOf(h, 1, 'lock')[0].last === 2, `${W} turns = 2: lock covers turns 1..2 of the holder`);
    playOut(h); ok(h.G.turn === 1 && T2.lockedSeat(h.G, 1), `${W} turns = 2: locked on the first following turn`);
    rollTo(h, 1, 0); // seat 1 passes Start in the middle of the covered turn (the roll ends the turn)
    ok(h.G.pl[1].laps === 1 && fxOf(h, 1, 'lock').length === 1, `${W} turns = 2: passing Start does not cut a lock`);
    playOut(h); ok(h.G.turn === 1 && T2.lockedSeat(h.G, 1), `${W} turns = 2: still locked on the second following turn (after a lap)`);
    playOut(h); playOut(h); ok(h.G.turn === 1 && !T2.lockedSeat(h.G, 1) && fxOf(h, 1, 'lock').length === 0, `${W} turns = 2: free on the third turn`);
    // freeze, N = 2: two consecutive turns skipped, then normal; the telemetry has two triggers
    h = mk(T2, { n: 2, picks: [['phongtoa', 'dinhthan'], null] });
    h.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    ok(fxOf(h, 1, 'freeze')[0].turn === 1 && fxOf(h, 1, 'freeze')[0].last === 2, `${W} turns = 2: freeze covers turns 1..2`);
    const rolls = h.G.pl[1].rolls;
    playOut(h); ok(h.G.turn === 0 && fxOf(h, 1, 'freeze').length === 1, `${W} turns = 2: first following turn skipped, mark still there`);
    playOut(h); ok(h.G.turn === 0 && fxOf(h, 1, 'freeze').length === 0 && h.G.pl[1].rolls === rolls, `${W} turns = 2: second following turn skipped too, mark gone`);
    playOut(h); ok(h.G.turn === 1 && h.G.pl[1].rolls === rolls, `${W} turns = 2: seat 1 plays on the third`);
    playOut(h); ok(h.G.pl[1].rolls > rolls && skillSteps(stepsFrom(h, 0), x => x.what === 'frozen').length === 2 && metric(h, 'dinhthan', 'trigger', 0).length === 2, `${W} turns = 2: exactly two frozen turns`);
    // a mark placed on the LAST turn of a round counts from the first seat's turn of the next round
    h = mk(T2, { n: 3, picks: [null, null, ['dinhthan', 'phongtoa']] });
    playOut(h); playOut(h); ok(h.G.turn === 2 && h.G.round === 1, `${W} seat 2 is the last of round 1`);
    h.G.pl[2].bus = false; h.G.pl[2].fly = false; h.G.pl[2].jail = 0; h.G.pl[0].jail = 0; h.G.pl[0].bus = false; h.G.pl[0].fly = false; h.G.pick = null; h.G.step = 'roll'; // (the computer's earlier turns may have left a ticket or a jail term: a seat in Côn Đảo is no target)
    ok(use(h, 2, { t: 'skill', id: 'dinhthan', target: 0 }), `${W} turns = 2: freeze cast on the last turn of the round`);
    const r0 = h.G.pl[0].rolls; playOut(h);
    ok(h.G.round === 2 && h.G.turn === 1 && h.G.pl[0].rolls === r0 && fxOf(h, 0, 'freeze').length === 1, `${W} turns = 2: round 2 starts with seat 0 frozen (first of two), seat 1 plays`);
    playOut(h); playOut(h);
    ok(h.G.round === 3 && h.G.turn === 1 && h.G.pl[0].rolls === r0 && fxOf(h, 0, 'freeze').length === 0, `${W} turns = 2: round 3: seat 0 frozen again (second), then free`);
    playOut(h); playOut(h); playOut(h); ok(h.G.pl[0].rolls > r0, `${W} turns = 2: seat 0 rolls again in round 4`);
    // zen, turns = 2 (decided 2026-12-23): protected through 2 complete following turns of the holder, over at the START of turn 3
    h = mk(T2, { n: 2, picks: [['bequan', 'dinhthan'], null] }); h.ctl.apply(0, { t: 'skill', id: 'bequan' });
    ok(fxOf(h, 0, 'zen')[0].turn === 3, `${W} zen turns = 2: the mark ends at the start of turn 3`);
    playOut(h); ok(h.G.turn === 0 && K.isProtected(h.S, 0), `${W} bequan turns = 2: protected at the start of turn 1`);
    playOut(h); playOut(h); ok(h.G.turn === 0 && K.isProtected(h.S, 0), `${W} bequan turns = 2: still protected at the start of turn 2 (turn 1 was a complete protected turn)`);
    playOut(h); playOut(h);
    ok(h.G.turn === 0 && !K.isProtected(h.S, 0) && skillSteps(stepsFrom(h, 0), x => x.outcome === 'end' && x.what === 'zen').length === 1, `${W} bequan turns = 2: gone at the start of turn 3`);
    // the default (turns = 1) is the old behaviour: one turn
    h = mk(T, { n: 2, picks: [['phongtoa', 'dinhthan'], null] });
    h.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 }); h.ctl.apply(0, { t: 'skill', id: 'phongtoa', target: 1 });
    ok(fxOf(h, 1, 'freeze')[0].turn === 1 && fxOf(h, 1, 'freeze')[0].last === 1 && fxOf(h, 1, 'lock')[0].last === 1, `${W} default turns = 1: first == last`);
    playOut(h); playOut(h); ok(h.G.turn === 1 && fxOf(h, 1, 'freeze').length === 0, `${W} default: one frozen turn, then seat 1 plays`);
    h = mk(T2, { n: 3, picks: [['tauhoa', 'tietlo'], null, null] });
    h.ctl.apply(0, { t: 'skill', id: 'tauhoa', target: 1 }); h.ctl.apply(0, { t: 'skill', id: 'tietlo', target: 2 });
    ok(fxOf(h, 1, 'rentUp')[0].x === 1.5 && fxOf(h, 2, 'salaryCut')[0].rate === 0.25, `${W} rentMult / cutRate come from the registry`);
  }

  // ═══ 9. refused intents: no state change ═══
  {
    const h = mk(T, { n: 4, picks: [['phongtoa', 'dieuthu'], ['kimdan', 'sucdia'], null, null] }), G = h.G;
    G.pl[3].out = true;
    for (const [a, m] of [
      [{ t: 'skill', id: 'phongtoa', target: 3 }, 'target out of the game'], [{ t: 'skill', id: 'phongtoa', target: 0 }, 'self'], [{ t: 'skill', id: 'phongtoa', target: -1 }, 'negative target'],
      [{ t: 'skill', id: 'phongtoa', target: null }, 'null target'], [{ t: 'skill', id: 'phongtoa' }, 'no target'], [{ t: 'skill', id: 'dieuthu' }, 'Diệu Thủ without a target (S7: wired, needs target and card type)'],
      [{ t: 'skill', id: 'kimdan' }, 'a passive skill'], [{ t: 'skill', id: 'sucdia' }, 'a skill the seat did not pick'], [{ t: 'skill', id: 'nope' }, 'unknown skill'],
      [{ t: 'skill', id: 'constructor' }, 'prototype name'], [{ t: 'skill', id: '__proto__' }, 'prototype name'], [{ t: 'skill' }, 'no id'], [{ t: 'skill', id: 7 }, 'numeric id'],
      [{ t: 'skill', id: 'phongtoa', target: 1, opt: 1 }, 'stray opt'], [{ t: 'skill', id: 'phongtoa', target: [1] }, 'array target'],
    ]) refused(h, 0, a, `${W} ${m}`);
    refused(h, 1, { t: 'skill', id: 'kimdan' }, `${W} not my turn`);
    ok(use(h, 0, { t: 'skill', id: 'phongtoa', target: 1 }), `${W} the legal one is accepted after all that`);
    refused(h, 0, { t: 'skill', id: 'phongtoa', target: 2 }, `${W} limit: second use refused`);
    ok(startOf(h, 0, 'phongtoa') === 1, `${W} use kept after a refused second use`);
    // PARAMETER: uses = 2 (limit through the registry)
    const T2 = load(board, { skills: { phongtoa: { params: { uses: 2 } } } }), p = mk(T2, { n: 4, picks: [['phongtoa', 'dinhthan'], null, null, null] });
    ok(use(p, 0, { t: 'skill', id: 'phongtoa', target: 1 }) && use(p, 0, { t: 'skill', id: 'phongtoa', target: 2 }), `${W} uses = 2: two uses`);
    refused(p, 0, { t: 'skill', id: 'phongtoa', target: 3 }, `${W} uses = 2: third refused`);
    // an unknown intent shape never throws
    for (const bad of [null, undefined, 5, 'skill', [], { t: 'skill', id: {} }]) { const before = snap(h.G); h.ctl.apply(0, bad); ok(snap(h.G) === before, `${W} apply(${JSON.stringify(bad)}) changed G`); }
    // the per-lap counter resets at the lap hook: spend a per-lap skill (S1, thienhang since P1b) and pass Start
    const l = mk(T, { n: 2, picks: [['thienhang', 'dinhthan'], null] });
    ok(K.spend(l.S, REG, 0, 'thienhang') && K.usesLeft(l.S, REG, 0, 'thienhang') === 0, `${W} per-lap use spent`);
    rollTo(l, 0, 0);
    ok(K.usesLeft(l.S, REG, 0, 'thienhang') === 1 && l.S.pl[0].laps === 1, `${W} the lap hook resets per-lap counters`);
  }
  {
    // every invalid same-kind target (Q3): freeze, lock, seal, rentUp, salaryCut, trap, ward, mirror
    const h = mk(T, { n: 3, picks: [['phongtoa', 'dinhthan'], ['phongan', 'tauhoa'], ['tietlo', 'cankhon']] });
    mark(h, 2, { id: 'freeze', by: 1, turn: 5 }); mark(h, 2, { id: 'lock', by: 1, turn: 5 }); mark(h, 2, { id: 'seal', by: 1, untilRound: 9 }); mark(h, 2, { id: 'rentUp', by: 1, x: 1.2 }); mark(h, 2, { id: 'salaryCut', by: 1, rate: 0.5 });
    for (const [id, who] of [['phongtoa', 0], ['dinhthan', 0], ['phongan', 1], ['tauhoa', 1], ['tietlo', 2]]) { if (who !== 0) h.G.turn = who; else h.G.turn = 0; give(h, who, [id, 'cankhon']); h.G.step = 'roll'; refused(h, who, { t: 'skill', id, target: who === 2 ? 0 : 2 }, `${W} ${id}: target`); }
    // the same seats are valid targets for the other kinds
    h.G.turn = 0; give(h, 0, ['phongtoa', 'dinhthan']); h.S.pl[2].fx = [];
    ok(T.okSkill(h.G, 0, { t: 'skill', id: 'phongtoa', target: 2 }), `${W} control: unmarked target`);
    mark(h, 0, { id: 'mirror', by: 0 }); give(h, 0, ['cankhon', 'phongtoa']); refused(h, 0, { t: 'skill', id: 'cankhon' }, `${W} mirror already raised`);
    mark(h, 0, { id: 'zen', by: 0, turn: 9 }); give(h, 0, ['bequan', 'phongtoa']); refused(h, 0, { t: 'skill', id: 'bequan' }, `${W} zen already up`);
  }

  // ═══ 10. Solo vs Team, legalActions exactness on built states, serialisation ═══
  {
    const h = mk(T, { n: 4, mode: 'team', picks: [['phongtoa', 'songlong'], ['diavong', 'cuucung'], null, null] }), G = h.G, S = h.S;
    G.props[c1].owner = 0; G.props[c2].owner = 0; G.props[tours[0]].owner = 0; G.props[tours[1]].owner = 1;
    const univ = [];
    for (const id of WIRED) { univ.push({ t: 'skill', id }); for (let k = 0; k < T.NS; k++) univ.push({ t: 'skill', id, target: k }); for (let i = 0; i < T.N; i++) univ.push({ t: 'skill', id, i }); }
    univ.push({ t: 'skill', id: 'hoathach' }, { t: 'skill', id: 'kimdan' });
    const accept = (g, s, a) => { const c = JSON.parse(JSON.stringify(g)), ct = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }); ct.setG(c); const sq = c.seq, bf = snap(c); ct.apply(s, a); ct.stop(); if (c.seq === sq) ok(snap(c) === bf, `${W} exactness: refused ${JSON.stringify(a)} left a trace`); return c.seq !== sq; };
    const exact = (g, s, m) => {
      const want = T.legalActions(g, s).filter(a => a.t === 'skill').map(a => JSON.stringify(a)).sort(), got = univ.filter(a => accept(g, s, a)).map(a => JSON.stringify(a)).sort();
      eq(got, want, `${W} exactness ${m} seat ${s}`);
      return want.length;
    };
    const n0 = exact(G, 0, 'start'), n1 = (G.turn = 1, G.step = 'roll', exact(G, 1, 'seat 1'));
    ok(n0 > 0 && n1 > 0, `${W} the exactness states list something (${n0}, ${n1})`);
    G.turn = 0; exact(G, 2, 'not the mover (must be empty)');
    // after uses, marks and a closed window the set shrinks, still exact
    h.ctl.apply(0, { t: 'skill', id: 'phongtoa', target: 1 }); h.ctl.apply(0, { t: 'skill', id: 'songlong' });
    exact(G, 0, 'after uses');
    G.again = true; ok(exact(G, 0, 'after a double') === 0, `${W} no skill listed after a double`); G.again = false;
    G.turn = 1; G.step = 'roll'; mark(h, 1, { id: 'seal', by: 0, untilRound: 99 }); ok(exact(G, 1, 'sealed') === 0, `${W} sealed seat lists no skill`);
    // JSON round trip of G with marks, traps, wards and statistics present; the copy plays on identically
    const copy = JSON.parse(JSON.stringify(G));
    ok(snap(copy) === snap(G) && Object.keys(S.traps).length + Object.keys(S.wards).length >= 0 && fxOf(h, 0, 'shield').length === 1, `${W} G with marks survives a JSON round trip`);
    const ctl2 = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }); ctl2.setG(copy);
    G.turn = 2; G.step = 'roll'; copy.turn = 2; copy.step = 'roll'; give(h, 2, ['diavong', 'cuucung']); copy.skills.pl[2].ids = ['diavong', 'cuucung']; G.props[c1 + 0].owner = 0; copy.props[c1].owner = 0;
    G.props[c1].owner = 2; copy.props[c1].owner = 2;
    h.ctl.apply(2, { t: 'skill', id: 'diavong', i: c1 }); ctl2.apply(2, { t: 'skill', id: 'diavong', i: c1 });
    ok(snap(copy) === snap(G), `${W} a restored copy of G reacts to the same intent exactly like the original`);
    eq(T.legalActions(copy, 1), T.legalActions(G, 1), `${W} legalActions of the copy`);
    ctl2.stop();
  }
  {
    // skills on, empty picks: nothing listed, nothing accepted; built-in computer picks: never a skill used
    const e = mk(T, { n: 3 });
    ok(!T.legalActions(e.G, 0).some(a => a.t === 'skill'), `${W} empty picks: nothing listed`);
    for (const id of WIRED) refused(e, 0, id === 'diavong' || id === 'cuucung' ? { t: 'skill', id, i: c1 } : { t: 'skill', id }, `${W} empty picks: ${id}`);
  }

  // ═══ 11. step shape ═══
  {
    const m = T.skillStep('kimdan', 2, 'effect', { money: [[1, -30], [2, 30], [0, 0]], by: 1 });
    eq(m, { k: 'skill', id: 'kimdan', s: 2, outcome: 'effect', money: [[1, -30], [2, 30]], by: 1 }, `${W} skillStep keeps non-zero money deltas, no metric field`);
    ok(!('money' in T.skillStep('kimdan', 2, 'effect', { money: [[1, 0]] })) && !('money' in T.skillStep('kimdan', 2, 'use')) && !('value' in T.skillStep('kimdan', 2, 'use')), `${W} skillStep: an amount that rounds to 0 writes no money`);
    ok(T.stepMs({ k: 'skill', outcome: 'use' }) > 0 && T.stepMs({ k: 'skill', outcome: 'end' }) > 0 && T.stepMs({ k: 'skill', outcome: 'effect', what: 'frozen' }) > 0 && T.stepMs({ k: 'skill', outcome: 'effect', money: [[0, 1]] }) > T.stepMs({ k: 'skill', outcome: 'use' }), `${W} stepMs of skill steps`);
    eq(T.SKILLS_WIRED, [...WIRED, ...DICE_WIRED, ...MOVE_WIRED, ...S5_WIRED, ...S6_WIRED, ...S7_WIRED, ...S9_WIRED], `${W} wired skills`);
  }
}

// ═══ 12. fuzz: random legal seats (skills on, Solo and Team) finish with 0 refused actions, invariants after every commit, reproducible, exact listing ═══
const OUTCOMES = ['use', 'effect', 'end', 'blocked'];
for (const board of BOARDS) {
  const T = load(board), REG = T.SKILLS;
  const univ = [];
  for (const id of WIRED) { univ.push({ t: 'skill', id }); for (let k = 0; k < T.NS; k++) univ.push({ t: 'skill', id, target: k }); for (let i = 0; i < T.N; i++) univ.push({ t: 'skill', id, i }); }
  const stats = { games: 0, finished: 0, refused: 0, decisions: 0, used: {}, checked: 0, commits: 0 };
  const play = (seed, mode, n, check) => {
    const rng = makeRng(`hooks/${board}/${mode}/${seed}`), pool = WIRED.filter(id => mode === 'team' || !REG.byId[id].teamOnly);
    const seats = botSeats(T, n);
    for (const x of seats) if (x) { const a = Math.floor(rng.random('p') * pool.length); let b = Math.floor(rng.random('p') * (pool.length - 1)); if (b >= a) b++; x.skills = [pool[a], pool[b]]; }
    let sampled = 0, refusedHere = 0;
    const sink = e => metrics.push(e), metrics = [], usedHere = {};
    const decide = (G, s, legal) => {
      stats.decisions++;
      if (!legal.length) { fail(`${board} fuzz: no legal action for seat ${s} at step ${G.step}`); return null; }
      const sk = legal.filter(a => a.t === 'skill');
      if (check && sk.length && sampled < 4 && rng.random('chk') < 0.4) {
        sampled++; stats.checked++;
        const want = sk.map(a => JSON.stringify(a)).sort(), got = [];
        T.setTelemetry(null); // the probes below play copies of G: the engine's one sink must not hear them
        for (const a of univ) {
          const g = JSON.parse(JSON.stringify(G)), ct = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 }); ct.setG(g); const sq = g.seq, bf = JSON.stringify(g); ct.apply(s, a); ct.stop();
          if (g.seq !== sq) got.push(JSON.stringify(a)); else if (JSON.stringify(g) !== bf) fail(`${board} fuzz: refused ${JSON.stringify(a)} left a trace`);
        }
        T.setTelemetry(sink);
        got.sort(); if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${board} fuzz ${mode} seed ${seed}: legal skills ${want} but accepted ${got}`);
      }
      if (sk.length && rng.random('use') < 0.7) return sk[Math.floor(rng.random('which') * sk.length)];
      const pref = legal.filter(a => ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay'].includes(a.t));
      const pool2 = pref.length && rng.random('mix') < 0.9 ? pref : legal.filter(a => a.t !== 'skill');
      return pool2[Math.floor(rng.random('choice') * pool2.length)] || legal[0];
    };
    const trace = [];
    const r = runGame(T, { seed, seats, onMetric: sink, opts: { mortOn: true, aucOn: true, loanOn: true, skills: true, mode: mode === 'team' ? 'team' : undefined }, decide, onReject: (s, a) => { refusedHere++; fail(`${board} fuzz ${mode} seed ${seed}: decide action refused ${JSON.stringify(a)}`); },
      onCommit: (ev, G) => {
        stats.commits++;
        const S = G.skills;
        if (S.events.length || Object.keys(S.stats).length || S.dropped) fail(`${board} fuzz: the engine wrote statistics into G.skills`);
        if (S.round !== G.round) fail(`${board} fuzz: S.round ${S.round} != G.round ${G.round}`);
        for (const x of ev.steps || []) if (x.k === 'skill') {
          if (!REG.byId[x.id] || !Number.isInteger(x.s) || !OUTCOMES.includes(x.outcome) || 'value' in x || 'kind' in x) fail(`${board} fuzz: bad skill step ${JSON.stringify(x)}`);
          if (x.outcome === 'use') { stats.used[x.id] = (stats.used[x.id] || 0) + 1; usedHere[x.id] = (usedHere[x.id] || 0) + 1; }
          if ('money' in x && !(x.outcome === 'effect' && (x.id === 'tietlo' || x.id === 'mailo'))) fail(`${board} fuzz: a skill moved money outside the Tiệt Lộ cut / Mãi Lộ toll steps of S2-E ${JSON.stringify(x)}`);
        }
        S.pl.forEach((P, s) => {
          if (G.pl[s] && P.laps !== G.pl[s].laps) fail(`${board} fuzz: S.laps != P.laps seat ${s}`);
          for (const id of P.ids) if (K.usesLeft(S, REG, s, id) < 0) fail(`${board} fuzz: ${id} has ${K.usesLeft(S, REG, s, id)} charges`);
          for (const m of Object.keys(K.MARKS)) { const max = K.MARKS[m].max; if (max !== null && P.fx.filter(f => f.id === m).length > max) fail(`${board} fuzz: more than ${max} ${m} on seat ${s}`); }
        });
        trace.push(ev.type + ':' + (ev.steps || []).length);
      } });
    stats.games++; if (r.phase === 'over') stats.finished++; stats.refused += refusedHere;
    // telemetry: every event has the metricEvent shape, one 'use' per use step, nothing was stored in G
    const useEv = {}; for (const e of metrics) { if (!REG.byId[e.id] || !K.KINDS.includes(e.kind) || !Number.isInteger(e.seat) || typeof e.value !== 'number' || Object.keys(e).length !== 4) fail(`${board} fuzz: bad telemetry event ${JSON.stringify(e)}`); if (e.kind === 'use') useEv[e.id] = (useEv[e.id] || 0) + 1; }
    if (JSON.stringify(Object.entries(useEv).sort()) !== JSON.stringify(Object.entries(usedHere).sort())) fail(`${board} fuzz ${mode} seed ${seed}: telemetry uses ${JSON.stringify(useEv)} != use steps ${JSON.stringify(usedHere)}`);
    stats.events = (stats.events || 0) + metrics.length;
    if (r.G.skills.events.length || Object.keys(r.G.skills.stats).length || r.G.skills.dropped) fail(`${board} fuzz: G.skills carries statistics`);
    if (JSON.stringify(JSON.parse(JSON.stringify(r.G))) !== JSON.stringify(r.G)) fail(`${board} fuzz: final G does not survive JSON`);
    return { r, trace: trace.join(',') };
  };
  const games = [];
  for (let seed = 1; seed <= 14; seed++) games.push(['solo', seed, 2 + (seed % Math.min(3, T.NS - 1))]);
  for (let seed = 1; seed <= 8; seed++) games.push(['team', seed, 4]);
  for (const [mode, seed, n] of games) play(seed, mode, n, true);
  ok(stats.finished === stats.games, `${board} fuzz: ${stats.finished}/${stats.games} games finished`);
  ok(stats.refused === 0, `${board} fuzz: ${stats.refused} refused actions`);
  for (const id of WIRED) ok(stats.used[id] > 0, `${board} fuzz: skill ${id} never used (${JSON.stringify(stats.used)})`);
  // reproducible: same seed, same game and same skill state; other seed, other game
  const a = play(3, 'solo', 4, false), b = play(3, 'solo', 4, false), c = play(4, 'solo', 4, false);
  ok(a.r.hash === b.r.hash && a.trace === b.trace && a.r.hash !== c.r.hash, `${board} fuzz: same seed gave another game`);
  // telemetry is a side channel: with or without a sink the same game (hash, final G, steps), the sink is removed after the run, also when the game throws
  {
    const seats = botSeats(T, 4); seats.forEach(x => { if (x) x.skills = ['phongtoa', 'dinhthan']; });
    const dec = () => { const r = makeRng('tele/' + board); return (G, s, legal) => { const sk = legal.filter(a => a.t === 'skill'); return sk.length && r.random('u') < 0.7 ? sk[Math.floor(r.random('w') * sk.length)] : null; }; };
    const finals = [], got = [];
    for (const sink of [null, e => got.push(e)]) { const r = runGame(T, { seed: 11, seats, opts: { skills: true, mortOn: true }, decide: dec(), onMetric: sink }); finals.push(r.hash + JSON.stringify(r.G)); }
    ok(finals[0] === finals[1] && got.length > 0, `${board}: a telemetry sink changed the game or received nothing (${got.length})`);
    const n = got.length; let thrown = null;
    try { runGame(T, { seed: 11, seats, opts: { skills: true, mortOn: true }, decide: dec(), onMetric: e => got.push(e), onCommit: (ev, G) => { if (G.seq === 40) throw new Error('boom'); } }); } catch (e) { thrown = e; }
    const n2 = got.length;
    ok(thrown && thrown.message === 'boom' && n2 > n, `${board}: the failing run did not report (${n} -> ${n2})`);
    // the sink is gone: a skill used afterwards reports nowhere
    const g = mk(T, { n: 2, picks: [['phongtoa', 'dinhthan'], null] }); T.setTelemetry(null); g.ctl.apply(0, { t: 'skill', id: 'dinhthan', target: 1 });
    ok(got.length === n2 && fxOf(g, 1, 'freeze').length === 1, `${board}: runGame left its sink installed`);
    try { T.setTelemetry(5); fail('setTelemetry(5) did not throw'); } catch (e) { ok(e instanceof TypeError, `${board}: setTelemetry(5) threw ${e}`); }
    T.setTelemetry(undefined); T.setTelemetry(null);
  }
  // the built-in computer (no decide) uses its picks by the simple rules of S3 (details in tests/tycoon_skills_bot.js); here only that a game finishes and it does use one
  const seats = botSeats(T, 4); seats.forEach(x => { if (x) x.skills = ['phongtoa', 'dinhthan']; });
  let uses = 0; const bot = runGame(T, { seed: 5, seats, opts: { skills: true, mortOn: true }, onCommit: ev => { uses += (ev.steps || []).filter(x => x.k === 'skill' && x.outcome === 'use').length; } });
  ok(bot.phase === 'over' && uses > 0, `${board}: the built-in computer with attack picks: phase ${bot.phase}, ${uses} skill uses`);
  console.log(`${board}: ${stats.games} fuzz games (${stats.finished} finished, ${stats.refused} refused actions), ${stats.decisions} decisions, ${stats.commits} commits, ${stats.events} telemetry events, ${stats.checked} states checked for exact listing; uses ${JSON.stringify(stats.used)}`);
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
