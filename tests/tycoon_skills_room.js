// Optional skills over the room transport (roadmap S3, design skills-engine-integration §6 / Q18): the `skillsOn` cfg key, the `picks` message of the lobby, the `skill`
// intent with its `seq` anti-replay and the `go` intent, on the room that serves the three Tycoon games (engines/_tycoon_room.js), driven through onMsg with a fake
// server context and a virtual clock (no sockets, no real timers). Forged, repeated, stale, wrong-seat, wrong-window and used-up messages are ignored without a trace.
// usage: node tests/tycoon_skills_room.js
const SKH = require('../tycoon-skills/skills.js');
const { makeRng } = require('../balance/rng.js');
const rooms = { 'tycoon-hex': require('../engines/tycoon-hex.js'), tycoon: require('../engines/tycoon.js'), tycoon2: require('../engines/tycoon2.js') };
let bad = 0, checks = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// a room with a fake context: sends are recorded per connection, timers are run by hand (smallest delay first) on a virtual clock
const engineOf = game => (game === 'tycoon-hex' ? require('../tycoon-hex/engine.js') : require('../tycoon2/engine.js').forMap(game === 'tycoon' ? 'square' : 'hex'));
// Every property below is asserted over several derived seeds ('room/<k>/...'), so a change of the skill pool / registry (which shifts the computers' random picks and the flow of a
// seeded game) cannot break the test by moving one golden outcome: nothing here depends on one particular seed.
const SEEDS = 6, MIN_VIABLE = 2, viable = { play: {}, dice: {} }; for (const k of Object.keys(rooms)) viable.play[k] = viable.dice[k] = 0; let seedNo = 0, seedK = 0;
function mkRoom(game) {
  engineOf(game).setRng(makeRng('room/' + seedK + '/' + game + '/' + ++seedNo)); // the server draws from the engine's random source: seeded, so the test is the same every run
  const timers = [], sent = new Map();
  const ctx = { code: 'x', send: (wc, p) => { (sent.get(wc) || sent.set(wc, []).get(wc)).push(p); }, bcast: () => {}, kick: () => {},
    setTimeout: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; }, clearTimeout: t => { if (t) t.live = false; } };
  const room = rooms[game].create(ctx);
  const h = { room, sent, timers,
    join(wc, dev, extra) { room.onJoin(wc, { creator: sent.size === 0 }); room.onMsg(wc, Object.assign({ t: 'hello', cid: dev, name: 'P' + dev, char: null, color: null }, extra)); },
    send(wc, m) { room.onMsg(wc, m); },
    state(wc) { return [...(sent.get(wc) || [])].reverse().find(x => x.t === 'state'); },
    G(wc) { return h.state(wc).G; },
    // run due timers (smallest delay first) until pred() or the guard
    run(pred, guard = 4000) { while (guard-- > 0 && !pred()) { const live = timers.filter(t => t.live).sort((a, b) => a.ms - b.ms); if (!live.length) break; const t = live[0]; t.live = false; t.fn(); } return pred(); },
  };
  return h;
}

const ids = ['tietlo', 'phongtoa'];
for (const game of Object.keys(rooms)) for (seedK = 0; seedK < SEEDS; seedK++) {
  seedNo = 0;
  const W = `[${game}#${seedK}]`, T = engineOf(game);
  const h = mkRoom(game);
  h.join('a', 'devA', { cfg: { noEv: true, skillsOn: true } });
  ok(h.G('a').phase === 'lobby' && h.G('a').skillsOn === true, `${W} the creator's cfg skillsOn is applied`);
  h.join('b', 'devB');
  const B = h.state('b').seat;
  // ── lobby picks ──
  h.send('a', { t: 'picks', ids });
  eq(h.G('a').seats[0].skills, ids, `${W} picks stored on the seat (public)`);
  const sa = JSON.stringify(h.G('a').seats[0].skills);
  for (const bad2 of [['tietlo'], ['tietlo', 'tietlo'], ['tietlo', 'nope'], ['tietlo', 'phongtoa', 'bequan'], ['tietlo', 'tamhuu'], 'tietlo', [1, 2], { 0: 'tietlo', 1: 'phongtoa', length: 2 }, ['__proto__', 'constructor']]) {
    h.send('a', { t: 'picks', ids: bad2 });
    ok(JSON.stringify(h.G('a').seats[0].skills) === sa, `${W} bad picks ${JSON.stringify(bad2)} are ignored`);
  }
  h.send('a', { t: 'picks', ids: ['dinhthan', 'phongtoa'] }); // HIDDEN_SKILLS: a hidden skill cannot be picked in the lobby
  ok(JSON.stringify(h.G('a').seats[0].skills) === sa, `${W} a hidden skill (dinhthan) is refused as a lobby pick`);
  h.send('b', { t: 'cfg', skillsOn: false });
  ok(h.G('a').skillsOn === true, `${W} a guest cannot change skillsOn`);
  h.send('b', { t: 'picks', ids: ['kimdan', 'sucdia'] });
  h.send('b', { t: 'ready', v: true });
  h.send('b', { t: 'picks', ids: null });
  ok(!h.G('a').seats[B].skills, `${W} picks: null clears them (the seat gets random picks)`);
  h.send('b', { t: 'picks', ids: ['kimdan', 'sucdia'] });
  // a team skill is refused in Solo (no teamMode), accepted once Team Mode is on
  h.send('b', { t: 'picks', ids: ['tamhuu', 'songlong'] });
  eq(h.G('a').seats[B].skills, ['kimdan', 'sucdia'], `${W} team-only picks refused in Solo`);
  h.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
  const g0 = h.G('a');
  ok(g0.phase === 'play' && g0.skillsOn === true && !!g0.skills, `${W} the game starts with skills (G.skills in the broadcast)`);
  eq(g0.skills.pl[0].ids, ids, `${W} the owner's picks are used`);
  eq(g0.skills.pl[B].ids, ['kimdan', 'sucdia'], `${W} the guest's picks are used`);
  ok(g0.seats.every((x, s) => !x || (g0.skills.pl[s] && g0.skills.pl[s].ids.length === 2)), `${W} every seat has 2 picks (computers get random ones)`);
  ok(g0.seats.filter(x => x && x.type === 'bot').every((x, k, a) => a.length > 0), `${W} computers fill the table`);
  // picks after the start are ignored
  h.send('a', { t: 'picks', ids: ['bequan', 'cankhon'] }); eq(h.G('a').skills.pl[0].ids, ids, `${W} picks are lobby-only`);

  // ── play: wait for the owner's turn (a human seat) ──
  // the computers may seal / lock the owner before his first turn (it depends on the seed): wait for a turn of his that no effect of a foe blocks and before the room's AFK play (the computer's rules for an idle human) spent his picks
  const mine = () => { const g = h.G('a'); return g.phase === 'play' && g.turn === 0 && g.step === 'roll' && !g.auc && !g.skills.pl[0].fx.length && !g.pl[0].jail && !Object.keys(g.skills.pl[0].used).length; };
  const gotTurn = h.run(mine); viable.play[game] += gotTurn ? 1 : 0; // a seed where the computers' AFK play spends the owner's picks before he gets a free turn proves nothing here: skipped, counted
  if (gotTurn) {
  const log = () => h.state('a'), seq0 = () => h.G('a').seq;
  let foe = h.G('a').seats.findIndex((x, k) => x && k !== 0 && !(h.G('a').mode === 'team'));
  const hit = (m, label) => { const s = seq0(), n = (h.sent.get('a') || []).length; h.send('a', m); return seq0() !== s || (h.sent.get('a') || []).length !== n ? 'moved' : 'ignored'; };
  // refused messages leave no trace (no commit, G.seq unchanged, nothing sent)
  const refusedMsg = (m, label) => { const s = seq0(), n = (h.sent.get('a') || []).length, gs = JSON.stringify(h.G('a')); h.send('a', m); ok(seq0() === s && (h.sent.get('a') || []).length === n && JSON.stringify(h.G('a')) === gs, `${W} ${label}: left a trace`); };
  const sq = seq0();
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe }, 'no seq');
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, seq: sq - 1 }, 'stale seq');
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, seq: sq + 1 }, 'future seq');
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, seq: String(sq) }, 'seq as a string');
  refusedMsg({ t: 'skill', id: 'cankhon', seq: sq }, 'a skill that was not picked');
  refusedMsg({ t: 'skill', id: 'nope', seq: sq }, 'unknown id');
  refusedMsg({ t: 'skill', id: '__proto__', seq: sq }, '__proto__ id');
  refusedMsg({ t: 'skill', id: ['tietlo'], target: foe, seq: sq }, 'id as an array');
  refusedMsg({ t: 'skill', seq: sq }, 'no id');
  refusedMsg({ t: 'skill', id: 'tietlo', target: 0, seq: sq }, 'target = myself');
  refusedMsg({ t: 'skill', id: 'tietlo', target: -1, seq: sq }, 'target out of range');
  refusedMsg({ t: 'skill', id: 'tietlo', target: '1', seq: sq }, 'target as a string');
  refusedMsg({ t: 'skill', id: 'tietlo', target: null, seq: sq }, 'target null');
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, i: 3, seq: sq }, 'extra operand');
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, opt: 1, seq: sq }, 'extra opt');
  refusedMsg({ t: 'skill', id: 'tietlo', target: { toString: 1 }, seq: sq }, 'target as an object');
  refusedMsg({ t: 'go', seq: sq }, 'go outside the dice step');
  // the guest's message out of turn is ignored too (b is a human at another seat)
  { const s = seq0(), gs = JSON.stringify(h.G('a')); h.send('b', { t: 'skill', id: 'sucdia', opt: 2, seq: s }); ok(seq0() === s && JSON.stringify(h.G('a')) === gs, `${W} a skill of a seat that is not on turn is ignored`); }
  // the real thing: fresh seq, accepted once
  // a computer may hold a mirror / ward or already carry the mark (the seed): the skill must be accepted against at least one foe
  { const cands = [foe, ...h.G('a').seats.map((x, k) => (x && k !== 0 && k !== foe ? k : -1)).filter(k => k > 0)]; for (const f of cands) { h.send('a', { t: 'skill', id: 'tietlo', target: f, seq: sq }); if (seq0() > sq) { foe = f; break; } } }
  ok(seq0() > sq, `${W} a skill with the right seq is accepted`);
  const used = h.G('a').skills.pl[0].used.tietlo;
  ok(used === 1 && h.G('a').skills.pl[foe] && h.G('a').pl[foe].sk === undefined, `${W} the skill was spent (used ${used})`);
  const after = JSON.stringify(h.G('a'));
  h.send('a', { t: 'skill', id: 'tietlo', target: foe, seq: sq });
  ok(JSON.stringify(h.G('a')) === after, `${W} the same message again (replay) is ignored`);
  // the current seq with a used-up skill is ignored as well
  refusedMsg({ t: 'skill', id: 'tietlo', target: foe, seq: seq0() }, 'used-up skill with the current seq');
  // the other pick, with the current seq, is accepted (same turn, step roll); then the roll continues
  const foe2 = h.G('a').seats.findIndex((x, k) => x && k !== 0 && k !== foe);
  if (foe2 >= 0) { h.send('a', { t: 'skill', id: 'phongtoa', target: foe2, seq: seq0() }); ok(h.G('a').skills.pl[0].used.phongtoa === 1, `${W} the second skill is accepted with the current seq`); }
  // a skill is refused during an auction / by a seat out of turn is covered by windowOpen; the roll still works
  h.send('a', { t: 'roll' }); ok(h.G('a').step !== 'roll' || h.G('a').turn !== 0 || h.G('a').pl[0].rolls > 0, `${W} the normal roll still works`);
  // reconnect: a new connection of the same device receives G.skills in its state message
  h.join('a2', 'devA'); ok(!!h.state('a2') && !!h.state('a2').G.skills && h.state('a2').seat === 0, `${W} a reconnecting client gets G.skills`);
  }

  // ── dice step through the room: go ──
  {
    const r = mkRoom(game);
    r.join('a', 'devA', { cfg: { skillsOn: true, noEv: true } });
    r.send('a', { t: 'picks', ids: ['thoikhong', 'thienco'] });
    r.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    // whether a roll opens the dice step depends on the roll and the board (the seed): roll on the owner's free turns until one does (a few turns at most)
    const free = () => { const g = r.G('a'); return g.phase === 'play' && g.turn === 0 && g.step === 'roll' && !g.auc && !g.skills.pl[0].fx.length && !g.pl[0].jail; };
    let rolls = 0;
    // the scenario needs the dice step open with BOTH picks still usable: on some seeds the game is over first, or the turns the computer played for the absent owner already spent one of them.
    // A dice step without both is left with `go` and the search goes on; a seed that never offers it is skipped (counted in `viable`)
    const ready = () => { const g = r.G('a'); if (g.phase !== 'play' || g.step !== 'dice' || g.turn !== 0) return false; const la = engineOf(game).legalActions(g, 0); return la.some(x => x.id === 'thoikhong') && la.some(x => x.id === 'thienco'); };
    for (; rolls < 25 && r.run(free); rolls++) { r.send('a', { t: 'roll' }); if (ready()) break; if (r.G('a').step === 'dice' && r.G('a').turn === 0) r.send('a', { t: 'go', seq: r.G('a').seq }); }
    const dOk = ready(); viable.dice[game] += dOk ? 1 : 0;
    if (dOk) {
    const g = r.G('a');
    ok(g.step === 'dice' && !!g.roll && g.roll.d.length === 2, `${W} (dice) a human with a dice skill waits at the dice step`);
    const s1 = g.seq;
    r.send('a', { t: 'skill', id: 'thoikhong', seq: s1 - 1 }); ok(r.G('a').seq === s1, `${W} (dice) stale seq ignored at the dice step`);
    r.send('a', { t: 'skill', id: 'thoikhong', seq: s1 }); ok(r.G('a').seq > s1 && r.G('a').step === 'dice' && r.G('a').roll.stage === 2, `${W} (dice) Thời Không with the right seq: the step stays open for Thiên Cơ`);
    const s2 = r.G('a').seq;
    r.send('a', { t: 'skill', id: 'thoikhong', seq: s2 }); ok(r.G('a').seq === s2, `${W} (dice) the same skill again with the current seq is ignored (used up)`);
    r.send('a', { t: 'go' }); ok(r.G('a').seq === s2 && r.G('a').step === 'dice', `${W} (dice) go without seq is ignored`);
    r.send('a', { t: 'go', seq: s2 - 1 }); ok(r.G('a').seq === s2 && r.G('a').step === 'dice', `${W} (dice) go with a stale seq is ignored`);
    r.send('a', { t: 'go', seq: s2 }); ok(r.G('a').seq > s2 && r.G('a').step !== 'dice' && !r.G('a').roll, `${W} (dice) go with the current seq leaves the dice step`);
    const s3 = r.G('a').seq; r.send('a', { t: 'go', seq: s2 }); ok(r.G('a').seq === s3, `${W} (dice) a repeated go is ignored`);
    }
  }

  // ── V5a: Khó (botHard) computers hold the bot's pair, Thường computers are drawn at random; a human's picks stay ──
  for (const hard of [true, false]) {
    const r = mkRoom(game);
    r.join('a', 'devA', { cfg: { skillsOn: true, noEv: true, botHard: hard } });
    r.send('a', { t: 'picks', ids: ['tietlo', 'phongtoa'] });
    r.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    const g = r.G('a'), bots = g.seats.map((x, k) => (x && x.type === 'bot' ? g.skills.pl[k].ids.join('+') : null)).filter(Boolean);
    ok(g.botHard === hard && g.skills.pl[0].ids.join('+') === 'tietlo+phongtoa', `${W} (V5a) botHard ${hard}: the human keeps his picks`);
    // V5d: Khó computers are drawn at random like Thường ones (no fixed pair), valid and not hidden, and no pair repeats on two Khó seats
    ok(bots.length > 0 && bots.every(x => { const ids = x.split('+'); return ids.length === 2 && ids[0] !== ids[1] && T.skillPicksOk(ids, 'solo') && !ids.some(SKH.isHidden); }), `${W} (V5d) botHard ${hard}: computer picks are valid, distinct and not hidden ${JSON.stringify(bots)}`);
    ok(!bots.every(x => x === 'thoikhong+mailo'), `${W} (V5d) botHard ${hard}: no fixed thoikhong+mailo ${JSON.stringify(bots)}`);
    if (hard) ok(new Set(bots.map(x => x.split('+').sort().join('+'))).size === bots.length, `${W} (V5d) Khó: no identical pair on two computer seats ${JSON.stringify(bots)}`);
  }

  // ── restart keeps the cfg; a game without skills drops G.skills ──
  {
    const r = mkRoom(game);
    r.join('a', 'devA', { cfg: { skillsOn: false, noEv: true } });
    r.send('a', { t: 'picks', ids });
    r.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    const g = r.G('a');
    ok(g.phase === 'play' && !g.skills && !g.roll, `${W} skillsOn off: no G.skills`);
    r.send('a', { t: 'skill', id: 'tietlo', target: 1, seq: g.seq }); ok(r.G('a').seq === g.seq, `${W} skillsOn off: a skill intent is ignored`);
    r.send('a', { t: 'restart', len: 'short', cash: 'base' }); ok(!r.G('a').skills, `${W} skillsOn off: restart keeps skills off`);
    // on -> restart keeps picks of the seat
    const q = mkRoom(game);
    q.join('a', 'devA', { cfg: { skillsOn: true, noEv: true } });
    q.send('a', { t: 'picks', ids });
    q.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    q.send('a', { t: 'restart', len: 'short', cash: 'base' });
    eq(q.G('a').skills.pl[0].ids, ids, `${W} restart keeps the seat's picks`);
  }
  // Team Mode: team picks accepted, and dropped (random picks) when Team Mode is switched off before the start
  if (T.TEAM_SIZES) {
    const r = mkRoom(game);
    r.join('a', 'devA', { cfg: { skillsOn: true, noEv: true, teamMode: true } });
    r.send('a', { t: 'picks', ids: ['tamhuu', 'songlong'] });
    eq(r.G('a').seats[0].skills, ['tamhuu', 'songlong'], `${W} team picks accepted in Team Mode`);
    r.send('a', { t: 'cfg', teamMode: false });
    r.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    const g = r.G('a');
    ok(g.phase === 'play' && g.mode === 'solo' && g.skills.pl[0].ids.every(id => !T.SKILLS.byId[id].teamOnly), `${W} picks that became invalid are replaced by random ones, the game starts`);
  }
}
for (const game of Object.keys(rooms)) { // last: the extra rooms shift the seed numbers of the tests above
  const W = `[${game}]`;
  // ── V5c: a Khó seat throws by power: { t: 'roll', power } from the bot goes through the same controller as a human's, nothing is refused; a human's power is accepted too ──
  {
    const Strategic = require('../tycoon-bots/strategic.js'), made = Strategic.make, acts = [];
    Strategic.make = (...a) => { const d = made(...a); return (g, s, l) => { const x = d(g, s, l); if (x && x.t === 'roll') acts.push({ s, x, seq: g.seq }); return x; }; }; // record what the Khó bot answers at a roll
    let r;
    try { r = mkRoom(game); } finally { Strategic.make = made; } // the room made its Khó bot at creation
    r.join('a', 'devA', { cfg: { skillsOn: true, noEv: true, botHard: true } });
    r.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    const me = r.state('a').seat; let humanRolled = false, guard = 400;
    while (guard-- > 0 && !(acts.some(a => typeof a.x.power === 'number') && humanRolled)) {
      const g = r.G('a');
      if (g.phase !== 'play') break;
      if (g.turn === me && g.step === 'roll' && !humanRolled) { const seq = g.seq; r.send('a', { t: 'roll', power: 0.7 }); humanRolled = r.G('a').seq !== seq; ok(humanRolled && r.G('a').pl[me].rolls === 1, `${W} (V5c) a human roll with a power is accepted`); continue; }
      r.run(() => { const q = r.G('a'); return q.turn === me && q.step === 'roll' || q.phase !== 'play'; }, 200);
      if (g.seq === r.G('a').seq && g.turn !== me) break;
    }
    ok(acts.some(a => typeof a.x.power === 'number'), `${W} (V5c) the Khó seat asked for a throw power (${acts.length} roll decisions)`);
    ok(acts.every(a => a.x.power === undefined || (a.x.power >= 0 && a.x.power <= 1)), `${W} (V5c) every power is within 0..1`);
    // the Khó seat's roll was played, not refused: after each recorded roll decision of a seat the dice were thrown (rolls counted)
    const g = r.G('a'); ok(acts.length > 0 && g.pl.some((p, k) => k !== me && p && p.rolls > 0), `${W} (V5c) the Khó seats rolled`);
    // forged powers from a human are plain throws, never an error
    const sq = r.G('a').seq; r.send('a', { t: 'roll', power: 'x' }); r.send('a', { t: 'roll', power: 7 }); ok(true, `${W} (V5c) an invalid power does not break the room (${sq})`);
  }
}
// ── room slots 6 / 8 / 10 and phone players (hex only; the square board keeps its seats) ──
{
  seedK = 0; seedNo = 0;
  const W = '[slots]', h = mkRoom('tycoon-hex');
  const say2 = (rm, wc, t) => [...(rm.sent.get(wc) || [])].some(m => m.t === t);
  const sayIn = (rm, wc, t) => [...(rm.sent.get(wc) || [])].reverse().find(m => m.t === t), say = (wc, t) => sayIn(h, wc, t);
  h.join('a', 'devA');
  eq(h.G('a').slots, 6, `${W} default 6 slots`); eq(h.G('a').open, [0, 5, 2, 7, 3, 8], `${W} open seats follow joinOrder`);
  for (const c of 'bcdef') h.join(c, 'dev' + c.toUpperCase());
  ok(h.G('a').seats.filter(Boolean).length === 6, `${W} six seated`);
  h.join('g', 'devG'); ok(say('g', 'full') && say('g', 'full').slots === 6 && !h.state('g'), `${W} the 7th person is refused in a 6 slot room ('full' with slots)`);
  h.send('a', { t: 'cfg', slots: 7 }); h.send('a', { t: 'cfg', slots: 'x' }); eq(h.G('a').slots, 6, `${W} invalid slot counts ignored`);
  h.send('b', { t: 'cfg', slots: 8 }); eq(h.G('a').slots, 6, `${W} a guest cannot change the slots`);
  h.send('a', { t: 'cfg', slots: 8 }); eq(h.G('a').slots, 8, `${W} owner raises to 8`);
  h.join('h', 'devH'); ok(h.state('h') && h.state('h').seat === 1, `${W} 7th person sits in the next joinOrder seat at 8 slots`);
  h.join('i', 'devI'); h.join('j', 'devJ'); ok(say('j', 'full') && say('j', 'full').slots === 8, `${W} 9th person refused at 8 slots`);
  h.send('a', { t: 'cfg', slots: 6 }); eq(h.G('a').slots, 8, `${W} lowering refused with more people than slots`);
  const no = say('a', 'slotsNo'); ok(no && no.why === 'seated' && no.n === 6 && no.have === 8, `${W} owner told why: ${JSON.stringify(no)}`);
  ok(h.G('a').seats.filter(Boolean).length === 8, `${W} nobody dropped`);
  h.send('a', { t: 'cfg', slots: 10 }); eq(h.G('a').slots, 10, `${W} owner raises to 10`);
  // a phone: refused at 8 / 10, fine at 6; an old client (no phone field) is a normal player
  h.join('p', 'devP', { phone: true }); ok(say('p', 'phone6') && say('p', 'phone6').slots === 10 && !h.state('p'), `${W} phone refused at 10 slots (phone6)`);
  const r = mkRoom('tycoon-hex');
  r.join('a', 'devA'); r.join('p', 'devP', { phone: true, name: 'Dế' });
  ok(r.state('p') && r.state('p').seat > 0 && r.G('a').seats[r.state('p').seat].phone === true, `${W} phone joins a 6 slot room, flagged on its seat`);
  r.join('q', 'devQ', { phone: true }); r.join('x', 'devX', { phone: false });
  ok(r.state('q') && r.state('x'), `${W} more phones / non-phones join at 6`);
  r.send('a', { t: 'cfg', slots: 8 }); eq(r.G('a').slots, 6, `${W} raise refused while phones are seated`);
  const np = sayIn(r, 'a', 'slotsNo'); ok(np && np.why === 'phone' && np.names.length === 2 && np.names.includes('Dế'), `${W} refusal lists the phone players: ${JSON.stringify(np)}`);
  r.send('a', { t: 'kick', s: r.state('p').seat }); r.send('a', { t: 'kick', s: r.state('q').seat });
  r.send('a', { t: 'cfg', slots: 8 }); eq(r.G('a').slots, 8, `${W} raise allowed once the phones are kicked`);
  // reconnect of a seated player keeps the seat; a phone that was seated at 6 can reconnect even though nobody else could join
  r.join('x2', 'devX'); ok(r.state('x2') && r.state('x2').seat === r.state('x').seat, `${W} reconnect keeps the seat`);
  // lowering with people sitting on closing seats moves them (nobody lost)
  const m = mkRoom('tycoon-hex'); m.join('a', 'devA', { cfg: { slots: 10 } }); eq(m.G('a').slots, 10, `${W} the creator picks the slots in cfg`);
  for (const c of 'bcdefgh') m.join(c, 'dev' + c);
  m.send('a', { t: 'kick', s: m.state('c').seat }); m.send('a', { t: 'kick', s: m.state('d').seat });
  m.send('a', { t: 'cfg', slots: 6 }); eq(m.G('a').slots, 6, `${W} lowering ok when 6 people fit`);
  ok(m.G('a').seats.filter(Boolean).length === 6 && m.G('a').seats.every((x, k) => !x || m.G('a').open.includes(k)), `${W} everyone sits on an open seat`);
  // bots only fill open seats
  for (const c of 'bcdefgh') m.send(c, { t: 'ready', v: true });
  m.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
  ok(m.G('a').phase === 'play' && m.G('a').seats.filter(Boolean).length === 6, `${W} game starts with the 6 open seats only`);
  // a guest that dropped (offline, seat held for the grace time) and is moved by a lowering still gets its seat freed when the grace runs out
  const gh = mkRoom('tycoon-hex'); gh.join('a', 'devA'); gh.send('a', { t: 'cfg', slots: 8 });
  for (const c of 'bcdefgh') gh.join(c, 'dev' + c);
  const gSeat = gh.state('g').seat; ok(gSeat === 1, `${W} guest g sits on seat 1 (got ${gSeat})`);
  gh.room.onLeave('g'); gh.send('h', { t: 'bye' }); gh.send('b', { t: 'bye' });
  gh.send('a', { t: 'cfg', slots: 6 }); eq(gh.G('a').slots, 6, `${W} lowering ok with an offline guest`);
  const moved = gh.G('a').seats.findIndex(x => x && x.cid === undefined && x.online === false); ok(moved >= 0 && gh.G('a').open.includes(moved), `${W} the offline guest was moved to an open seat (${moved})`);
  ok(gh.run(() => gh.G('a').seats.every(x => !x || x.online !== false)), `${W} the moved offline guest's seat is freed after the grace time`);
  // reconnect of a seated PHONE player is never refused: in the lobby and in play
  const pr = mkRoom('tycoon-hex'); pr.join('a', 'devA'); pr.join('p', 'devP', { phone: true }); const pSeat = pr.state('p').seat;
  pr.room.onLeave('p'); pr.join('p2', 'devP', { phone: true }); ok(pr.state('p2') && pr.state('p2').seat === pSeat && !say2(pr, 'p2', 'phone6'), `${W} phone reconnects to its seat in the lobby`);
  pr.send('p2', { t: 'ready', v: true }); pr.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' }); eq(pr.G('a').phase, 'play', `${W} game started`);
  pr.room.onLeave('p2'); pr.join('p3', 'devP', { phone: true }); ok(pr.state('p3') && pr.state('p3').seat === pSeat && !say2(pr, 'p3', 'phone6'), `${W} phone reconnects to its seat in play`);
  // team mode at 6 slots: fill stays on open seats (3 people -> 4, 5 people -> 6)
  for (const [n, want] of [[3, 4], [5, 6]]) {
    const tr = mkRoom('tycoon-hex'); tr.join('a', 'devA', { cfg: { teamMode: true } });
    for (let i = 1; i < n; i++) { tr.join('t' + i, 'devT' + i); tr.send('t' + i, { t: 'ready', v: true }); }
    tr.send('a', { t: 'start', fill: true, len: 'short', cash: 'base' });
    const g = tr.G('a'); ok(g.phase === 'play' && g.seats.filter(Boolean).length === want && g.seats.every((x, k) => !x || g.open.includes(k)), `${W} team start with ${n} people fills to ${want} on open seats`);
  }
  // old server field: a creator on a phone that asks for 8 stays at 6
  const pc = mkRoom('tycoon-hex'); pc.join('a', 'devA', { phone: true, cfg: { slots: 8 } }); eq(pc.G('a').slots, 6, `${W} a phone creator cannot get 8 slots`);
  // square board untouched
  const sq = mkRoom('tycoon'); sq.join('a', 'devA'); sq.send('a', { t: 'cfg', slots: 8 });
  ok(sq.G('a').slots === undefined && !sq.G('a').open, `${W} the square board has no slots`);
  sq.join('p', 'devP', { phone: true }); ok(sq.state('p') && sq.state('p').seat > 0, `${W} a phone can join a square room`);
}
for (const k of Object.keys(rooms)) for (const w of ['play', 'dice']) ok(viable[w][k] >= MIN_VIABLE, `[${k}] the ${w} scenario ran on at least ${MIN_VIABLE} of ${SEEDS} seeds (ran on ${viable[w][k]})`);
console.log('viable seeds', JSON.stringify(viable));
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
