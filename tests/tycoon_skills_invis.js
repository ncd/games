// Tàng Hình (skill 2, bequan, ENG-3, owner decisions 2026-12-24): the player moves as usual and, during that one move turn, nothing on the road or at the destination touches him:
// no rent (not even a Cửu Cung ward's), no trap, no Mãi Lộ toll, no tax, no Côn Đảo (island square, third double), no Cơ Hội card at all (no draw on the square), no Tăng Giá Thuê /
// Chặn Lương / Phong Tỏa bite; passing Start still pays; an UNOWNED property can be bought and an own one upgraded,
// but a property another player owns cannot be taken over (no offer, no Hacker takeover). Each case plays a control (same seed, no Tàng Hình) and the invisible turn, on every board, Solo and Team.
//   node tests/tycoon_skills_invis.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
'use strict';
const { makeRng } = require('../balance/rng.js');
const K = require('../tycoon-skills/skills.js');
const BOARDS = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = (board, ovr) => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr); };
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'mc', 'spy', 'charmer'];

function rngOf(seed) {
  const base = makeRng(seed), q = {};
  const take = (t, f) => (q[t] && q[t].length ? q[t].shift() : f());
  return { seed, queue: q, random: t => take(t, () => base.random(t)), u8: t => take(t, () => base.u8(t)), u32s: (n, t) => base.u32s(n, t) };
}
// o: { n, mode, chars: [..], picks: [[a, b] | null per seat], T }
function mk(T, o = {}) {
  const n = Math.min(o.n || 4, T.NS), rng = rngOf(o.seed || 1), picks = o.picks || [];
  T.setRng(rng);
  const seats = Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'bot', name: 'P' + k, char: (o.chars || NEUTRAL)[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [], ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  const h = { T, G, S: G.skills, ctl, rng, log, metrics: [] };
  ctl.setG(G); G.turn = 0; G.step = 'roll'; bind(h);
  return h;
}
const bind = h => { h.T.setRng(h.rng); h.T.setTelemetry(ev => h.metrics.push(ev)); };
const use = (h, s, a) => { bind(h); const seq = h.G.seq; h.ctl.apply(s, a); return h.G.seq !== seq; };
const stepsFrom = (h, n) => h.log.slice(n).flatMap(e => e.steps);
const sk = (steps, f) => steps.filter(x => x.k === 'skill' && (!f || f(x)));
const inv = steps => sk(steps, x => x.id === 'bequan' && x.what === 'invisible');
const waived = (steps, w) => inv(steps).filter(x => x.waived === w);
function rollFrom(h, s, pos, dice) { // seat s rolls the scripted dice from square pos (turn state reset); returns the steps
  const { G, T } = h, n = h.log.length; bind(h);
  G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[s].jail = 0; G.pl[s].bus = false; G.pl[s].fly = false; G.visit = null; G.pick = null; G.pl[s].pos = pos;
  h.rng.queue.dice = [dice[0] - 1, dice[1] - 1];
  h.ctl.apply(s, { t: 'roll' });
  return stepsFrom(h, n);
}
const back = (T, i, n) => (((i - n) % T.N) + T.N) % T.N;
const rollTo = (h, s, target, dice = [1, 2]) => rollFrom(h, s, back(h.T, target, dice[0] + dice[1]), dice);
const cash = (h, s) => h.G.pl[s].cash;
const hideFirst = h => { h.G.turn = 0; h.G.step = 'roll'; return use(h, 0, { t: 'skill', id: 'bequan' }); };
const free = (h, i) => { const p = h.G.props[i]; p.owner = -1; if ('lv' in p) p.lv = 0; };
const own = (h, i, s, lv) => { const p = h.G.props[i]; p.owner = s; if ('lv' in p) p.lv = lv; };

for (const board of BOARDS) for (const mode of ['solo', 'team']) {
  const T = load(board), W = `[${board} ${mode}]`, K0 = T.SKILLS.byId.bequan;
  // a fresh table: seat 0 holds Tàng Hình (+ the given second skill), seat 1 is the foe that owns things (a foe in Team too: seat 0's mate is not seat 1)
  const table = (o = {}) => {
    const h = mk(T, Object.assign({ n: 4, mode: mode === 'team' ? 'team' : 'solo', picks: [['bequan', o.second || 'cankhon'], o.p1 || null, o.p2 || null, null], chars: o.chars }, o.mk));
    const foe = [1, 2, 3].find(v => T.isFoe(h.G, 0, v)), mate = T.mateOf(h.G, 0);
    h.foe = foe; h.mate = mate; return h;
  };
  const cs = T.CITIES.filter(i => i > 8), C1 = cs[0], C2 = cs[2], C3 = cs[4];
  ok(Number.isInteger(K0.params.turns) && K0.params.turns === 1 && K0.params.uses === 1, `${W} defaults: one move turn, one use`);

  // ═══ 1. rent: a foe's city and a foe's tour ═══
  for (const [label, sq] of [['city', C1], ['tour', T.TOURS[0]]]) {
    const ctl = table(); own(ctl, sq, ctl.foe, T.SQ[sq].t === 'city' ? 2 : 0);
    const st0 = rollTo(ctl, 0, sq), pay0 = st0.find(x => x.k === 'pay' && x.why === 'rent' && x.s === 0);
    ok(pay0 && pay0.amt > 0, `${W} control ${label}: the rent is paid (${pay0 && pay0.amt})`);
    const h = table(); own(h, sq, h.foe, T.SQ[sq].t === 'city' ? 2 : 0); ok(hideFirst(h), `${W} ${label}: Tàng Hình used`);
    const c0 = cash(h, 0), f0 = cash(h, h.foe), st = rollTo(h, 0, sq);
    const w = waived(st, 'rent');
    ok(!st.some(x => x.k === 'pay' || x.k === 'debt') && cash(h, 0) === c0 && cash(h, h.foe) === f0, `${W} ${label}: nothing is paid, cash unchanged`);
    ok(st.some(x => x.k === 'norent' && x.invisible && x.i === sq) && w.length === 1 && w[0].amt === pay0.amt && w[0].by === h.foe && w[0].i === sq && w[0].s === 0, `${W} ${label}: a norent step and one waived-rent effect step with the rent that would have been charged (${JSON.stringify(w)})`);
    ok(h.G.step !== 'visit' && !st.some(x => x.k === 'takeoverOffer' || x.k === 'noCash') && h.G.turn !== 0, `${W} ${label}: no takeover offer, the turn passes`);
    ok(h.metrics.filter(e => e.id === 'bequan' && e.kind === 'trigger').reduce((a, e) => a + e.value, 0) === pay0.amt && h.S.events.length === 0, `${W} ${label}: telemetry (value = the rent saved), nothing stored in G`);
    ok(!K.isInvisible(h.S, 0) && !h.S.pl[0].fx.some(f => f.id === 'zen') && sk(st, x => x.outcome === 'end' && x.what === 'zen' && x.why === 'turn').length === 1, `${W} ${label}: the aura ends with the turn (one end step)`);
    // the next move turn is visible again
    const after = table(); own(after, sq, after.foe, T.SQ[sq].t === 'city' ? 2 : 0); hideFirst(after); rollTo(after, 0, sq);
    const nxt = rollTo(after, 0, sq); ok(nxt.some(x => x.k === 'pay' && x.why === 'rent' && x.s === 0), `${W} ${label}: on the next turn the rent is paid again`);
  }

  // an invisible visit does not raise the foe's tour rent (owner default, 2026-12-25); a visible one does
  {
    const tq = T.TOURS[0], vis = tr => { const h = table(); own(h, tq, h.foe, 0); h.G.props[tq].visits = 0; if (tr) hideFirst(h); const st = rollTo(h, 0, tq); return { h, st }; };
    const a = vis(false), b = vis(true);
    ok(a.h.G.props[tq].visits === 1 && a.st.some(x => x.k === 'tourUp'), `${W} control: a visible visit counts`);
    ok(b.h.G.props[tq].visits === 0 && !b.st.some(x => x.k === 'tourUp'), `${W} invisible visit to a foe's tour is not counted`);
  }

  // ═══ 2. Cửu Cung ward and Tẩu Hỏa mark: nothing is used up ═══
  {
    const h = table();
    const fo = h.foe; h.S.pl[fo].ids = ['cuucung', 'tauhoa']; own(h, C1, fo, 2); h.S.wards[C1] = { owner: fo }; // a Sốt Đất hot mark (ENG-4: the wards table, no `until`)
    K.addMark(h.S, 0, { id: 'rentUp', by: fo, x: 1.2 });
    h.G.pl[0].hold.half = 1; // a half-price ticket: on a hot square it only works in part
    const ctl2 = table(); ctl2.S.pl[ctl2.foe].ids = ['cuucung', 'tauhoa']; own(ctl2, C1, ctl2.foe, 2); ctl2.S.wards[C1] = { owner: ctl2.foe }; K.addMark(ctl2.S, 0, { id: 'rentUp', by: ctl2.foe, x: 1.2 }); ctl2.G.pl[0].hold.half = 1;
    const st0 = rollTo(ctl2, 0, C1), pay0 = st0.find(x => x.k === 'pay' && x.why === 'rent');
    ok(pay0 && sk(st0, x => x.id === 'cuucung' && x.outcome === 'effect' && x.what === 'hot').length === 1 && !ctl2.S.wards[C1] && sk(st0, x => x.id === 'tauhoa' && x.what === 'rentUp').length === 1, `${W} control: the hot mark (Sốt Đất) and Tăng Giá Thuê bite, the hot mark is used up`);
    hideFirst(h); const c0 = cash(h, 0), st = rollTo(h, 0, C1);
    ok(cash(h, 0) === c0 && !st.some(x => x.k === 'pay') && sk(st, x => x.id === 'cuucung').length === 0 && sk(st, x => x.id === 'tauhoa').length === 0, `${W} ward / rent mark: no charge, neither of them acts`);
    ok(!!h.S.wards[C1] && h.S.pl[0].fx.some(f => f.id === 'rentUp') && h.G.pl[0].hold.half === 1, `${W} the ward stays on the square, the Tăng Giá Thuê mark waits and the ticket is kept (nothing consumed)`);
    const w = waived(st, 'rent'); ok(w.length === 1 && w[0].ward === true && w[0].amt > 0 && waived(st, 'rentUp').length === 1 && waived(st, 'rentUp')[0].by === h.foe, `${W} the steps say it: rent with ward: true, rentUp waived`);
    const nxt = rollTo(h, 0, C1); ok(nxt.some(x => x.k === 'pay' && x.why === 'rent') && sk(nxt, x => x.id === 'tauhoa' && x.what === 'rentUp').length === 1, `${W} the kept mark bites on the next visible turn`);
  }

  // ═══ 3. traps and tolls on the road ═══
  {
    // a destination t that is an unowned city with the two squares before it (a roll of 3 passes both): a trap needs a property of the foe, a toll a Landmark
    const t = T.CITIES.find(i => i > 12 && (T.CITIES.includes(i - 1) || T.CITIES.includes(i - 2)));
    ok(t !== undefined, `${W} (a road with properties was found: ${t})`);
    if (t !== undefined) {
      const p0 = T.CITIES.includes(t - 1) ? t - 1 : t - 2;
      const setup = h => { const fo = h.foe, p = p0; own(h, p, fo, 2); h.S.traps[p] = { owner: fo, until: 99 }; h.rng.queue.skill = [0]; h.S.pl[fo].ids = ['diavong', 'mailo']; free(h, t); return h; };
      const c = setup(table()), st0 = rollTo(c, 0, t);
      ok(sk(st0, x => x.id === 'diavong' && x.what === 'trap').length === 1 && c.G.pl[0].pos === p0, `${W} control: the trap fires and cuts the move at ${p0} (now ${c.G.pl[0].pos})`);
      const h = setup(table()); hideFirst(h); h.rng.queue.skill = [0]; const st = rollTo(h, 0, t);
      ok(sk(st, x => x.id === 'diavong').length === 0 && h.G.pl[0].pos === t && !!h.S.traps[p0], `${W} invisible: no trap fires, the move reaches ${t}, the trap stays`);
      const w = waived(st, 'trap'); ok(w.length === 1 && w[0].i === p0 && w[0].by === h.foe, `${W} one waived-trap step (${JSON.stringify(w)})`);
      ok(h.G.step === 'visit' && h.G.visit.mode === 'buy', `${W} the unowned destination is offered for sale as usual`);
      // a Landmark on the road: toll
      const lm = (hh) => { own(hh, p0, hh.foe, 5); hh.S.pl[hh.foe].ids = ['mailo', 'kimdan']; free(hh, t); return hh; };
      const c2 = lm(table()), s2 = rollTo(c2, 0, t), toll = sk(s2, x => x.id === 'mailo' && x.outcome === 'effect');
      ok(toll.length === 1 && toll[0].money && toll[0].money[0][1] < 0, `${W} control: the Landmark toll is paid`);
      const h2 = lm(table()); hideFirst(h2); const c0 = cash(h2, 0), uses = h2.S.pl[h2.foe].used.mailo || 0, s3 = rollTo(h2, 0, t);
      ok(cash(h2, 0) === c0 && sk(s3, x => x.id === 'mailo').length === 0 && waived(s3, 'toll').length === 1 && waived(s3, 'toll')[0].amt === -toll[0].money[0][1] && waived(s3, 'toll')[0].by === h2.foe, `${W} invisible: no toll, one waived-toll step with the amount`);
      ok(h2.G.pl[0].pos === t, `${W} the move is whole`);
    }
  }

  // ═══ 4. tax and Côn Đảo ═══
  {
    const c = table(); const st0 = rollTo(c, 0, T.TAX_POS), tax0 = st0.find(x => x.k === 'pay' && x.why === 'tax');
    ok(tax0 && tax0.amt > 0, `${W} control: tax paid ${tax0 && tax0.amt}`);
    const h = table(); hideFirst(h); const c0 = cash(h, 0), pot = h.G.pot || 0, st = rollTo(h, 0, T.TAX_POS);
    ok(cash(h, 0) === c0 && (h.G.pot || 0) === pot && !st.some(x => x.k === 'pay') && waived(st, 'tax').length === 1 && waived(st, 'tax')[0].amt === tax0.amt, `${W} invisible: no tax, the pot is untouched, one waived-tax step`);
    const c1 = table(); const s1 = rollTo(c1, 0, T.ISLAND_POS); ok(c1.G.pl[0].jail >= 1 && s1.some(x => x.k === 'island'), `${W} control: the island square sends to Côn Đảo`);
    const h1 = table(); hideFirst(h1); const s2 = rollTo(h1, 0, T.ISLAND_POS);
    ok(h1.G.pl[0].jail === 0 && h1.G.pl[0].pos === T.ISLAND_POS && !s2.some(x => x.k === 'island') && waived(s2, 'island').length === 1 && waived(s2, 'island')[0].why === 'square', `${W} invisible: the island square is only a square (not in jail, ${JSON.stringify(waived(s2, 'island'))})`);
    // a third double
    const dbl = hh => { hh.G.turn = 0; hh.G.step = 'roll'; hh.G.doubles = 2; hh.G.again = true; hh.G.pl[0].pos = 0; hh.rng.queue.dice = [2, 2]; const n = hh.log.length; bind(hh); hh.ctl.apply(0, { t: 'roll' }); return stepsFrom(hh, n); };
    const c3 = table(), s3 = dbl(c3); ok(s3.some(x => x.k === 'triple') && c3.G.pl[0].jail >= 1, `${W} control: the third double sends to Côn Đảo`);
    const h3 = table(); hideFirst(h3); const s4 = dbl(h3);
    ok(!s4.some(x => x.k === 'triple' || x.k === 'island') && h3.G.pl[0].jail === 0 && h3.G.pl[0].pos === 6 && waived(s4, 'island')[0].why === 'triple' && h3.G.again === true, `${W} invisible: the third double does not jail, the move is made and the chain goes on (pos ${h3.G.pl[0].pos})`);
  }

  // ═══ 5. Cơ Hội square: no draw at all (owner decision 2026-12-24) ═══
  {
    const chance = T.SQ.findIndex(q => q.t === 'chance'), card = id => T.CARDS.findIndex(c => (c.a.fn || c.a.go || (c.a.pot && 'pot') || c.a.hold) === id);
    const stack = (hh, idx) => { hh.G.deck = T.CARDS.map((_, i) => i); hh.G.deck.splice(idx, 1); hh.G.deck.unshift(idx); hh.G.deckPos = 0; return hh; };
    for (const [label, id] of [['Vào Côn Đảo', 'island'], ['Bao cả bàn', 'treat'], ['Đi đến ô Thuế', 'tax'], ['Sinh nhật', 'bday'], ['Quỹ Thuế', 'pot'], ['vé miễn phí', 'free'], ['Về Bắt Đầu', 'start']]) {
      const idx = card(id); ok(idx >= 0, `${W} (card ${label} exists)`);
      const c = stack(table(), idx); const s0 = rollTo(c, 0, chance); ok(s0.some(x => x.k === 'card' && x.c === idx), `${W} control ${label}: the card is drawn`);
      const h = stack(table(), idx); h.G.pot = 500; hideFirst(h); const c0 = cash(h, 0), hold0 = JSON.stringify(h.G.pl[0].hold), pos0 = h.G.deckPos, rs = h.rng.queue.proc = [], st = rollTo(h, 0, chance);
      ok(!st.some(x => x.k === 'card' || x.k === 'gift' || x.k === 'pot' || x.k === 'hold' || x.k === 'island' || x.k === 'pay') && cash(h, 0) === c0 && h.G.pl[0].jail === 0 && h.G.pl[0].pos === chance && JSON.stringify(h.G.pl[0].hold) === hold0,
        `${W} invisible, ${label}: no draw, nothing happens (${JSON.stringify(st.map(x => x.k))})`);
      ok(h.G.deckPos === pos0 && h.G.deck[0] === idx && waived(st, 'card').length === 1 && waived(st, 'card')[0].why === 'square', `${W} invisible, ${label}: the deck is not consumed, one waived-card step`);
    }
    // determinism: no random number is drawn by the skipped square (the next draw of every stream is the same as without the visit)
    const a = table(), b = table(); hideFirst(a); hideFirst(b); rollTo(a, 0, chance); rollFrom(b, 0, back(T, chance, 3), [1, 2]);
    ok(JSON.stringify(a.G.deck) === JSON.stringify(b.G.deck) && a.G.deckPos === b.G.deckPos, `${W} the deck is the same however often the invisible seat stops on the square`);
    // a Gián Điệp does not flip two cards either
    const sp = table({ chars: ['spy', 'boss', 'fairy', 'rich'] }); hideFirst(sp); const ss = rollTo(sp, 0, chance); ok(!ss.some(x => x.k === 'spyDraw') && sp.G.step !== 'spy' && sp.G.spy == null, `${W} invisible spy: no cards flipped`);
    // visible again the next turn: the square draws normally
    const nx = stack(table(), card('free')); hideFirst(nx); rollTo(nx, 0, chance); const n2 = rollTo(nx, 0, chance); ok(n2.some(x => x.k === 'card') && nx.G.pl[0].hold.free === 1, `${W} the next (visible) turn draws the card that was left on the deck`);
    // a card move over Start is no longer a case (no card): passing Start by dice still pays (section 6)
  }

  // ═══ 6. salary, Chặn Lương, Phong Tỏa ═══
  {
    const go = hh => rollFrom(hh, 0, back(T, 0, 3) , [1, 2]); // passes Start, lands on Start (square 0)
    const c = table({ p1: ['tietlo', 'kimdan'] }); const fo = c.foe; c.S.pl[fo].ids = ['tietlo', 'kimdan']; K.addMark(c.S, 0, { id: 'salaryCut', by: fo, rate: 0.5 });
    const s0 = go(c), m0 = s0.find(x => x.k === 'move'); ok(m0 && m0.passGo && sk(s0, x => x.id === 'tietlo').length === 1 && m0.salary < T.SALARY, `${W} control: the salary is cut (${m0 && m0.salary})`);
    const h = table(); const fo2 = h.foe; h.S.pl[fo2].ids = ['tietlo', 'kimdan']; K.addMark(h.S, 0, { id: 'salaryCut', by: fo2, rate: 0.5 }); hideFirst(h);
    const f0 = cash(h, fo2), c0 = cash(h, 0), s1 = go(h), m1 = s1.find(x => x.k === 'move');
    ok(m1.passGo && m1.salary === T.SALARY && cash(h, 0) === c0 + T.SALARY && cash(h, fo2) === f0 && sk(s1, x => x.id === 'tietlo' && x.what !== 'recharge').length === 0, `${W} invisible: passing Start pays the full salary ${m1.salary}, the cut does not bite`);
    ok(h.S.pl[0].fx.some(f => f.id === 'salaryCut') && waived(s1, 'salaryCut').length === 1, `${W} the mark waits and the step says it`);
    // Phong Tỏa: an own / unowned square is offered, the buy works; the lock turn is still counted
    const lockIt = hh => { K.addMark(hh.S, 0, { id: 'lock', by: hh.foe, turn: hh.S.pl[0].turns, last: hh.S.pl[0].turns }); return hh; };
    const cl = lockIt(table()); free(cl, C2); const sl = rollTo(cl, 0, C2); ok(sl.some(x => x.k === 'skill' && x.id === 'phongtoa' && x.what === 'lock') && cl.G.step !== 'visit', `${W} control: the lock blocks the offer`);
    const hl = lockIt(table()); hideFirst(hl); free(hl, C2); const s2 = rollTo(hl, 0, C2);
    ok(hl.G.step === 'visit' && hl.G.visit.mode === 'buy' && waived(s2, 'lock').length === 1 && !sk(s2, x => x.id === 'phongtoa').length, `${W} invisible: the lock does not block the offer (one waived-lock step)`);
    ok(use(hl, 0, { t: 'buy', lv: 1 }) && hl.G.props[C2].owner === 0, `${W} invisible and locked: the unowned city can be bought`);
  }

  // ═══ 7. buying: unowned yes, own upgrade yes, another player's NO ═══
  {
    const h = table(); hideFirst(h); free(h, C1); const st = rollTo(h, 0, C1);
    ok(h.G.step === 'visit' && h.G.visit.mode === 'buy' && T.legalActions(h.G, 0).some(a => a.t === 'buy'), `${W} an unowned city: the offer and the buy action are there`);
    ok(use(h, 0, { t: 'buy', lv: 1 }) && h.G.props[C1].owner === 0 && h.G.props[C1].lv === 1, `${W} ... and the buy goes through`);
    const ht = table(); hideFirst(ht); free(ht, T.TOURS[0]); rollTo(ht, 0, T.TOURS[0]);
    ok(ht.G.step === 'visit' && ht.G.visit.mode === 'tour' && use(ht, 0, { t: 'buyTour' }) && ht.G.props[T.TOURS[0]].owner === 0, `${W} an unowned tour can be bought`);
    const up = table(); hideFirst(up); own(up, C1, 0, 1); rollTo(up, 0, C1); ok(up.G.step === 'visit' && up.G.visit.mode === 'upgrade' && use(up, 0, { t: 'buy', lv: 2 }) && up.G.props[C1].lv === 2, `${W} an own city can be upgraded`);
    // another player's property: no offer at all, not even with the cash for it; forcing the step does not help
    const g = table(); g.G.pl[0].cash = 9000; own(g, C1, g.foe, 1); const sc = rollTo(g, 0, C1);
    ok(sc.some(x => x.k === 'takeoverOffer'), `${W} control: a foe's cheap city is offered for takeover`);
    const t2 = table(); t2.G.pl[0].cash = 9000; hideFirst(t2); own(t2, C1, t2.foe, 1); const s2 = rollTo(t2, 0, C1);
    ok(!s2.some(x => x.k === 'takeoverOffer') && t2.G.step !== 'visit' && waived(s2, 'takeover').length === 1 && waived(s2, 'takeover')[0].i === C1, `${W} invisible: no takeover offer, one waived-takeover step`);
    t2.G.turn = 0; K.addMark(t2.S, 0, { id: 'zen', by: 0, turn: t2.S.pl[0].turns, last: t2.S.pl[0].turns }); // (the aura ended with the turn: put it back to ask the rules directly)
    ok(!T.canTakeover(t2.G, 0, C1) && T.takeoverOk(t2.G, 0, C1) === true, `${W} canTakeover is false for the invisible seat (the plain rule stays true)`);
    t2.G.turn = 0; t2.G.step = 'visit'; t2.G.visit = { i: C1, mode: 'takeover' }; t2.G.pl[0].cash = 9000; const own0 = t2.G.props[C1].owner;
    ok(!T.legalActions(t2.G, 0).some(a => a.t === 'takeover') && !use(t2, 0, { t: 'takeover' }) && t2.G.props[C1].owner === own0, `${W} a forced takeover intent is refused and nothing changes`);
    // Kẻ Hack: no forced takeover
    const hk = table({ chars: ['hacker', 'boss', 'fairy', 'rich'] }); hideFirst(hk); own(hk, C1, hk.foe, 2); hk.rng.queue.proc = [0, 0, 0];
    const sh = rollTo(hk, 0, C1); ok(!sh.some(x => x.k === 'hack') && hk.G.props[C1].owner === hk.foe, `${W} invisible hacker: no forced takeover`);
    const hc = table({ chars: ['hacker', 'boss', 'fairy', 'rich'] }); own(hc, C1, hc.foe, 2); hc.rng.queue.proc = [0, 0, 0];
    ok(rollTo(hc, 0, C1).some(x => x.k === 'hack'), `${W} control hacker: the forced takeover happens`);
    // a teammate's property: nothing changes (no rent, no takeover in any case)
    if (mode === 'team') { const m = table(); hideFirst(m); own(m, C1, m.mate, 2); const sm = rollTo(m, 0, C1); ok(sm.some(x => x.k === 'norent' && x.ally) && inv(sm).length === 0, `${W} a teammate's city: the ordinary free visit, no aura step`); }
  }

  // ═══ 8. the whole turn: extra rolls, combined skills, the ticket pick, the end, bankruptcy ═══
  {
    // a double: the aura covers the extra roll too
    const h = table(); own(h, C1, h.foe, 2); own(h, C2, h.foe, 2); hideFirst(h);
    const a = rollTo(h, 0, C1, [1, 1]); ok(waived(a, 'rent').length === 1 && h.G.again === true && h.G.turn === 0 && K.isInvisible(h.S, 0), `${W} a double: rent waived on the first roll, the turn goes on, still invisible`);
    h.rng.queue.dice = [0, 1]; const n = h.log.length; bind(h); h.G.pl[0].pos = back(T, C2, 3); h.ctl.apply(0, { t: 'roll' }); const b = stepsFrom(h, n);
    ok(waived(b, 'rent').length === 1 && !b.some(x => x.k === 'pay') && h.G.turn !== 0 && !K.isInvisible(h.S, 0), `${W} the extra roll: rent waived again; the aura ends when the turn passes`);
    // Tàng Hình then Súc Địa (a replace-the-roll skill) the same turn: the hop is invisible too
    const hs = table({ second: 'sucdia' }); own(hs, C1, hs.foe, 2); ok(hideFirst(hs), `${W} Tàng Hình first`);
    hs.G.pl[0].pos = back(T, C1, 3); const ns = hs.log.length; ok(use(hs, 0, { t: 'skill', id: 'sucdia', opt: 3 }), `${W} Súc Địa after Tàng Hình is accepted (once-per-turn flag is not set by Tàng Hình)`);
    const ss = stepsFrom(hs, ns); ok(waived(ss, 'rent').length === 1 && !ss.some(x => x.k === 'pay'), `${W} the Súc Địa hop onto a foe's city: the rent is waived`);
    // the ticket pick (ENG-2 window): Tàng Hình before choosing the bus destination, then the bus ride is covered
    const tk = table(); own(tk, C1, tk.foe, 2); tk.G.pl[0].bus = true; tk.G.turn = 0; tk.G.step = 'pick'; tk.G.pick = { kind: 'bus', opts: T.PROPS.slice(), optional: true, data: null };
    ok(T.windowOpen(tk.G, 0, 'roll', 'bequan') && use(tk, 0, { t: 'skill', id: 'bequan' }) && tk.G.step === 'pick', `${W} Tàng Hình at the bus ticket pick: accepted, the pick is still open`);
    const nt = tk.log.length; tk.G.pl[0].pos = back(T, C1, 5); use(tk, 0, { t: 'pick', i: C1 }); const sp = stepsFrom(tk, nt);
    ok(sp.some(x => x.k === 'busGo') && waived(sp, 'rent').length === 1 && !sp.some(x => x.k === 'pay' && x.why === 'rent'), `${W} the bus ride lands on a foe's city: rent waived`);
    // a flight ticket the same way
    const fl = table(); own(fl, C1, fl.foe, 2); fl.G.pl[0].fly = true; fl.G.turn = 0; fl.G.step = 'pick'; fl.G.pick = { kind: 'fly', opts: T.TOURS.slice(), optional: true, data: null }; own(fl, T.TOURS[0], fl.foe, 0);
    ok(use(fl, 0, { t: 'skill', id: 'bequan' }), `${W} Tàng Hình at the flight ticket pick`); const nf = fl.log.length; use(fl, 0, { t: 'pick', i: T.TOURS[0] });
    ok(waived(stepsFrom(fl, nf), 'rent').length === 1, `${W} the flight onto a foe's tour: rent waived`);
    // multi-turn aura (turns = 2): inert between the turns, a foe's turn sees nothing
    const T2 = load(board, { skills: { bequan: { params: { turns: 2 } } } });
    const m2 = mk(T2, { n: 4, mode: mode === 'team' ? 'team' : 'solo', picks: [['bequan', 'cankhon'], null, null, null] }); const foe2 = [1, 2, 3].find(v => T2.isFoe(m2.G, 0, v));
    m2.G.props[C1].owner = foe2; m2.G.props[C1].lv = 1; hideFirst(m2);
    const t1 = rollTo(m2, 0, C1); ok(sk(t1, x => x.what === 'invisible' && x.waived === 'rent').length === 1 && m2.S.pl[0].fx.some(f => f.id === 'zen'), `${W} turns = 2: first move turn invisible, the aura stays`);
    ok(!T2.invisNow(m2.G, 0) || m2.G.turn === 0, `${W} turns = 2: between its turns the aura is inert (invisNow needs the holder's own turn)`);
    m2.G.turn = foe2; ok(!T2.invisNow(m2.G, 0) && K.isInvisible(m2.S, 0), `${W} turns = 2: on a foe's turn invisNow is false although the mark is up (kills 'aura on foes' turns')`);
    m2.G.turn = 0; m2.S.pl[0].turns++; // the holder's next turn starts
    const t2 = rollTo(m2, 0, C1); ok(sk(t2, x => x.what === 'invisible' && x.waived === 'rent').length === 1 && !m2.S.pl[0].fx.some(f => f.id === 'zen'), `${W} turns = 2: the second move turn is invisible and ends the aura`);
    // bankruptcy / resync: the mark goes with the seat
    const bk = table(); hideFirst(bk); const es = []; T.dropSeatEffects(bk.G, 0, es);
    ok(!bk.S.pl[0].fx.some(f => f.id === 'zen') && sk(es, x => x.outcome === 'end' && x.what === 'zen' && x.why === 'bankrupt').length === 1, `${W} bankruptcy clears the aura (one end step)`);
    const rs = JSON.parse(JSON.stringify(table().G)); ok(!rs.skills.pl[0].fx.length, `${W} a new game starts without any aura`);
    // the aura is public state: part of G.skills.pl[seat].fx, plain JSON that survives a resync
    const pb = table(); hideFirst(pb); const copy = JSON.parse(JSON.stringify(pb.G)); ok(copy.skills.pl[0].fx.some(f => f.id === 'zen' && f.last === f.turn), `${W} the aura is in the serialised state (visible to all)`);
    // frozen seat: the turn is skipped, the aura (turns = 2, second turn) is consumed with it
    // seal / jail: not usable
    const sl = table(); K.addMark(sl.S, 0, { id: 'seal', by: sl.foe, untilRound: 99 }); ok(!use(sl, 0, { t: 'skill', id: 'bequan' }) && T.skillWhy(sl.G, 0, { id: 'bequan' }) === 'sealed', `${W} sealed: refused as any active skill`);
    const jl = table(); jl.G.pl[0].jail = 1; jl.G.step = 'jail'; ok(!use(jl, 0, { t: 'skill', id: 'bequan' }), `${W} in Côn Đảo: refused`);
    const used = table(); hideFirst(used); used.G.turn = 0; used.G.step = 'roll'; ok(!use(used, 0, { t: 'skill', id: 'bequan' }) && T.skillWhy(used.G, 0, { id: 'bequan' }) === 'limit', `${W} not twice while the aura is up`);
    // a frozen turn under a multi-turn aura
    const fz = mk(T2, { n: 4, mode: mode === 'team' ? 'team' : 'solo', picks: [['bequan', 'dinhthan'], null, null, null] }); hideFirst(fz);
    const foeF = [1, 2, 3].find(v => T2.isFoe(fz.G, 0, v)); K.addMark(fz.S, 0, { id: 'freeze', by: foeF, turn: fz.S.pl[0].turns + 1, last: fz.S.pl[0].turns + 1 });
    const nonRoll = fz.G.pl[0].rolls; fz.G.step = 'end'; fz.G.turn = 0; use(fz, 0, { t: 'end' }); // seat 0 ends its first move turn (the aura is kept: turns = 2)
    ok(fz.S.pl[0].fx.some(f => f.id === 'zen') && fz.S.pl[0].fx.some(f => f.id === 'freeze'), `${W} turns = 2: the aura waits for the next own turn, the freeze too`);
    const wired = T2.SKILLS_WIRED.splice(0); try { for (let g = 0; g < 400 && fz.G.phase === 'play' && fz.S.pl[0].fx.some(f => f.id === 'freeze'); g++) { bind(fz); fz.ctl.botAct(fz.G.turn); } } finally { T2.SKILLS_WIRED.push(...wired); }
    ok(fz.G.pl[0].rolls === nonRoll && !fz.S.pl[0].fx.some(f => f.id === 'zen') && !fz.S.pl[0].fx.some(f => f.id === 'freeze'), `${W} the frozen turn is skipped (no roll) and takes the aura with it`);
  }

  // ═══ 9. skills off: the engine is the one without skills ═══
  {
    const off = mk(T, { n: 4, opts: { skills: false } }); ok(!T.invisNow(off.G, 0) && T.canTakeover(off.G, 0, C1) === T.takeoverOk(off.G, 0, C1), `${W} skills off: invisNow false, canTakeover = the plain rule`);
  }
}

// ═══ 10. computer players: the aura is used and handled by the built-in rules; whole games on every board ═══
{
  const { runGame, botSeats } = require('../balance/runner.js');
  for (const board of BOARDS) for (const mode of ['solo', 'team']) {
    const T = load(board), W = `[${board} ${mode}]`; let uses = 0, waivedN = 0, stuck = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const seats = botSeats(T, 4); seats.forEach((x, s) => { if (x) x.skills = s % 2 === 0 ? ['bequan', 'mailo'] : ['diavong', 'cuucung']; });
      const r = runGame(T, { seed: 'invis' + seed, seats, maxRound: 40, cash: 'base', opts: Object.assign({ skills: true }, mode === 'team' ? { mode: 'team' } : {}),
        onCommit: ev => { for (const st of ev.steps || []) if (st.k === 'skill' && st.id === 'bequan') { if (st.outcome === 'use') uses++; if (st.what === 'invisible') waivedN++; } } });
      if (!r || r.stuck) stuck++;
    }
    ok(uses > 0 && stuck === 0, `${W} computers: Tàng Hình is used in whole games (${uses} uses, ${waivedN} waived things, ${stuck} stuck)`);
  }
}

console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
