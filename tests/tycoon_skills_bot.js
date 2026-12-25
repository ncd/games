// Computer use of the optional skills (roadmap S3): the simple rules of the built-in computer (T.botSkillPick, used by botAct at the roll and dice steps, by
// autoAct when a decide hook only wants a plain roll, and by openDiceStep) and the picks of computers (random, from the 'skillpick' stream, at freshGame).
// Hand-built states for each rule (it fires under its condition and not otherwise, and what it returns is accepted by the rules), then all-computer games on the
// three boards, Solo and Team: they finish, every skill action the rules propose is listed by legalActions, the same seed gives the same game, the strategic
// ("Khó") computer uses skills too, skills off never uses one. Only the skills in SKILLS_WIRED are used (the others are not listed by legalActions).
// usage: node tests/tycoon_skills_bot.js
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const { exhaust } = require('./lib_recharge.js');
const Strategic = require('../tycoon-bots/strategic.js');
const BOARDS = ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const load = board => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };
const NONE = ['hoancot', 'kimdan']; // passive picks that act nowhere: a seat that holds them never uses a skill and is no threat to anybody
const NEUTRAL = ['boss', 'chef', 'diva', 'tourist', 'detective', 'fairy', 'rich', 'spy', 'charmer'];

// ── hand-built states: 3 computer seats, seat 0 to move at the roll step, picks[s] = the two skills of seat s ──
function mk(T, picks, o = {}) {
  T.setRng(makeRng('bot/' + (o.seed || 1)));
  const seats = Array.from({ length: T.NS }, (_, k) => (k < 3 ? { type: 'bot', name: 'P' + k, char: NEUTRAL[k], skills: picks[k] || null } : null));
  const G = T.freshGame(seats, 25, 'base', Object.assign({ skills: true, noEv: true }, o.mode === 'team' ? { mode: 'team' } : {}));
  const log = [], ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) });
  ctl.setG(G); G.turn = 0; G.step = 'roll';
  for (const p of G.pl) { p.cash = 1500; p.pos = 0; } // everybody at Start with the same cash: nothing but the situation under test
  return { T, G, S: G.skills, ctl, log };
}
const pick = h => h.T.botSkillPick(h.G, 0);
const legal = (h, a) => h.T.legalActions(h.G, 0).some(x => JSON.stringify(x) === JSON.stringify(a));
// the squares, by the board: first n properties that are not corners, as plain indices
const PROP = T => T.PROPS.filter(i => T.SQ[i].t !== 'tour');

for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, P = PROP(T);
  const a = P[0], b = P[1];
  // does `want` come back, is it listed by legalActions, and does botAct play it (the seq moves, the skill is spent)
  const plays = (h, want, label) => {
    const got = pick(h);
    eq(got, want, `${W} ${label}`);
    if (!want) return;
    ok(legal(h, got), `${W} ${label}: not listed by legalActions`);
    const used = h.S.pl[0].used[got.id] || 0, seq = h.G.seq;
    h.ctl.botAct(0);
    ok(h.G.seq > seq && (h.S.pl[0].used[got.id] || 0) === used + (got.id === 'nguctrung' && got.opt === 0 ? 0 : 1), `${W} ${label}: botAct did not play it`);
  };

  // skills off / empty picks / not my turn / other steps: nothing
  { const off = T.freshGame(botSeats(T, 3), 25, 'base', {}); eq(T.botSkillPick(off, 0), null, `${W} skills off: nothing`);
    const h = mk(T, [null, null, null]); eq(pick(h), null, `${W} empty picks: nothing`);
    const h2 = mk(T, [['dinhthan', 'phongtoa'], NONE, NONE]); h2.G.turn = 1; eq(h2.T.botSkillPick(h2.G, 0), null, `${W} not my turn: nothing`);
    for (const st of ['jail', 'visit', 'pick', 'end', 'debt']) { const h3 = mk(T, [['dinhthan', 'phongtoa'], NONE, NONE]); h3.G.step = st; eq(pick(h3), null, `${W} step ${st}: nothing`); } }

  // Định Thân: the foe who is at least as rich as me (the richest of them); nobody richer -> keep it
  { const h = mk(T, [['dinhthan', 'hoancot'], NONE, NONE]); h.G.pl[2].cash = 2600; plays(h, { t: 'skill', id: 'dinhthan', target: 2 }, 'Định Thân freezes the richest foe');
    const h2 = mk(T, [['dinhthan', 'hoancot'], NONE, NONE]); h2.G.pl[0].cash = 9000; plays(h2, null, 'Định Thân is kept while I lead'); }
  // Phong Tỏa: a foe with a third of the starting capital or more
  { const h = mk(T, [['phongtoa', 'hoancot'], NONE, NONE]); h.G.pl[1].cash = T.startCapital(h.G) / 3 + 10; h.G.pl[2].cash = 100; h.G.pl[0].cash = 9000; plays(h, { t: 'skill', id: 'phongtoa', target: 1 }, 'Phong Tỏa on a foe with cash');
    const h2 = mk(T, [['phongtoa', 'hoancot'], NONE, NONE]); h2.G.pl[0].cash = 9000; h2.G.pl[1].cash = 200; h2.G.pl[2].cash = 300; plays(h2, null, 'Phong Tỏa is kept against poor foes'); }
  // Phong Ấn: a foe that still has an active skill to use
  { const h = mk(T, [['phongan', 'hoancot'], ['sucdia', 'kimdan'], NONE]); plays(h, { t: 'skill', id: 'phongan', target: 1 }, 'Phong Ấn on the foe with an unused active');
    const h2 = mk(T, [['phongan', 'hoancot'], NONE, NONE]); plays(h2, null, 'Phong Ấn is kept against foes with passives only');
    const h3 = mk(T, [['phongan', 'hoancot'], ['sucdia', 'kimdan'], NONE]); exhaust(h3.S, 1, 'sucdia'); plays(h3, null, 'Phong Ấn is kept when the foe used up its active'); }
  // Tiệt Lộ: a foe within one roll of Start (not one that just left it)
  { const h = mk(T, [['tietlo', 'hoancot'], NONE, NONE]); h.G.pl[1].pos = T.N - 5; plays(h, { t: 'skill', id: 'tietlo', target: 1 }, 'Tiệt Lộ on a foe about to pass Start');
    const h2 = mk(T, [['tietlo', 'hoancot'], NONE, NONE]); h2.G.pl[1].pos = 3; h2.G.pl[2].pos = Math.floor(T.N / 2); plays(h2, null, 'Tiệt Lộ is kept while no foe is near Start'); }
  // Tẩu Hỏa Nhập Ma: a foe with a property of mine one roll ahead
  { const h = mk(T, [['tauhoa', 'hoancot'], NONE, NONE]); h.G.props[a].owner = 0; h.G.props[a].lv = 1; h.G.pl[1].pos = ((a - 6) % T.N + T.N) % T.N; h.G.pl[2].pos = T.ISLAND_POS; h.G.pl[2].jail = 1; plays(h, { t: 'skill', id: 'tauhoa', target: 1 }, 'Tẩu Hỏa Nhập Ma on the foe about to pay me');
    const h2 = mk(T, [['tauhoa', 'hoancot'], NONE, NONE]); plays(h2, null, 'Tẩu Hỏa Nhập Ma is kept when I own nothing'); }
  // Địa Võng / Cửu Cung: my property a foe can reach (trap: pass it, ward: stop on it); the dearer one when two qualify
  { const h = mk(T, [['diavong', 'cuucung'], NONE, NONE]); h.G.props[a].owner = 0; h.G.props[a].lv = 1; h.G.props[b].owner = 0; h.G.props[b].lv = 3; h.G.pl[1].pos = ((a - 5) % T.N + T.N) % T.N; h.G.pl[2].pos = ((b - 5) % T.N + T.N) % T.N;
    const got = pick(h); ok(got && got.id === 'diavong' && (got.i === a || got.i === b), `${W} Địa Võng picks one of my squares a foe can reach (got ${JSON.stringify(got)})`);
    if (got) { const dear = T.rentBase(h.G, a) >= T.rentBase(h.G, b) ? a : b; ok(got.i === dear || h.G.pl[1].pos === ((a - 5) % T.N + T.N) % T.N, `${W} Địa Võng: the dearer square`); }
    plays(h, got, 'Địa Võng is played by botAct');
    const h2 = mk(T, [['diavong', 'cuucung'], NONE, NONE]); h2.G.props[a].owner = 0; h2.G.props[a].lv = 1; plays(h2, null, 'Địa Võng / Cửu Cung are kept when no foe can reach my squares (all at Start)'); h2.G.pl[1].pos = ((a - 4) % T.N + T.N) % T.N;
    const g2 = pick(h2); ok(g2 && g2.id === 'diavong' && g2.i === a, `${W} Địa Võng once a foe is behind my square`);
    const h3 = mk(T, [['cuucung', 'hoancot'], NONE, NONE]); h3.G.props[a].owner = 0; h3.G.props[a].lv = 1; h3.G.pl[1].pos = ((a - 4) % T.N + T.N) % T.N; plays(h3, { t: 'skill', id: 'cuucung', i: a }, 'Cửu Cung on my square a foe can stop on'); }
  // Càn Khôn Kính: only while a foe still holds an attack
  { const h = mk(T, [['cankhon', 'hoancot'], ['phongtoa', 'kimdan'], NONE]); plays(h, { t: 'skill', id: 'cankhon' }, 'Càn Khôn Kính against a foe with an attack');
    const h2 = mk(T, [['cankhon', 'hoancot'], NONE, NONE]); plays(h2, null, 'Càn Khôn Kính is kept when no foe has an attack');
    const h3 = mk(T, [['cankhon', 'hoancot'], ['phongtoa', 'kimdan'], NONE]); exhaust(h3.S, 1, 'phongtoa'); plays(h3, null, 'Càn Khôn Kính is kept when the attack is used up'); }
  // Song Long Hợp Bích: Team Mode, with a teammate and a foe attack
  if (T.TEAM_SIZES) {
    const seats = Array.from({ length: T.NS }, (_, k) => (k < 4 ? { type: 'bot', name: 'P' + k, char: NEUTRAL[k], skills: [['songlong', 'hoancot'], NONE, ['phongtoa', 'kimdan'], NONE][k] } : null));
    T.setRng(makeRng('bot/team'));
    const G = T.freshGame(seats, 25, 'base', { skills: true, noEv: true, mode: 'team' });
    const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: () => {} }); ctl.setG(G); G.turn = 0; G.step = 'roll';
    const mate = T.SEATS.find(v => G.seats[v] && v !== 0 && !T.isFoe(G, 0, v)), foe = T.SEATS.find(v => G.seats[v] && T.isFoe(G, 0, v));
    if (mate !== undefined && foe !== undefined) {
      G.skills.pl[foe].ids = ['phongtoa', 'kimdan'];
      eq(T.botSkillPick(G, 0), { t: 'skill', id: 'songlong' }, `${W} Song Long Hợp Bích with a teammate and a foe attack`);
      G.skills.pl[foe].ids = NONE; eq(T.botSkillPick(G, 0), null, `${W} Song Long Hợp Bích is kept without a threat`);
    }
  }
  // Tàng Hình (ENG-3): hide when the road ahead is dangerous (roadDanger >= 0.08 of my cash: a heavy foe rent a roll away, a foe's trap, a Landmark toll); the old rule (short of cash) stays as the simple fallback
  { const h = mk(T, [['bequan', 'hoancot'], NONE, NONE]); h.G.pl[0].cash = 200; plays(h, { t: 'skill', id: 'bequan' }, 'Tàng Hình when short of cash (fallback)');
    ok(h.G.turn === 0 && h.G.step === 'roll' && h.T.legalActions(h.G, 0).some(x => x.t === 'roll') && h.S.pl[0].fx.some(f => f.id === 'zen'), `${W} Tàng Hình does not end the turn: the computer rolls next`);
    const h2 = mk(T, [['bequan', 'hoancot'], NONE, NONE]); plays(h2, null, 'Tàng Hình is kept with cash and a quiet road');
    const q = P[2], rich = mk(T, [['bequan', 'hoancot'], NONE, NONE]); rich.G.pl[0].cash = T.startCapital(rich.G) / 4 + 10; rich.G.props[q].owner = 1; rich.G.props[q].lv = 5; rich.G.pl[0].pos = ((q - 7) % T.N + T.N) % T.N;
    ok(T.roadDanger(rich.G, 0) >= 0.08, `${W} (setup: the danger ${T.roadDanger(rich.G, 0).toFixed(3)}, rent ${T.rentFor(rich.G, q, 0)} of cash ${rich.G.pl[0].cash})`);
    plays(rich, { t: 'skill', id: 'bequan' }, 'Tàng Hình before a heavy foe rent a roll away');
    const mild = mk(T, [['bequan', 'hoancot'], NONE, NONE]); mild.G.pl[0].cash = 9000; mild.G.props[q].owner = 1; mild.G.props[q].lv = 1; mild.G.pl[0].pos = ((q - 7) % T.N + T.N) % T.N; plays(mild, null, 'Tàng Hình is kept for a light rent and a full wallet');
    const own = mk(T, [['bequan', 'hoancot'], NONE, NONE]); own.G.pl[0].cash = T.startCapital(own.G) / 4 + 10; own.G.props[q].owner = 0; own.G.props[q].lv = 5; own.G.pl[0].pos = ((q - 7) % T.N + T.N) % T.N; plays(own, null, 'Tàng Hình is kept when the heavy square is mine');
    const trap = mk(T, [['bequan', 'hoancot'], ['diavong', 'hoancot'], NONE]); trap.G.pl[0].cash = 9000;
    let any = 0; for (let m = 1; m <= 11; m++) { const sq = (trap.G.pl[0].pos + m) % T.N; if (T.PROPS.includes(sq) && T.SQ[sq].t === 'city') { trap.G.props[sq].owner = 1; trap.S.traps[sq] = { owner: 1, until: 99 }; any++; } }
    ok(T.roadDanger(trap.G, 0) > 0, `${W} (a foe's trap on the road adds to the danger: ${T.roadDanger(trap.G, 0).toFixed(3)} from ${any} traps)`); }
  // Súc Địa: a hop onto a square I can buy; nothing when every landing is a foe's rent or nothing
  { const h = mk(T, [['sucdia', 'hoancot'], NONE, NONE]); h.G.pl[0].pos = ((a - 3) % T.N + T.N) % T.N;
    const g = pick(h); const land = g ? (h.G.pl[0].pos + g.opt) % T.N : -1;
    ok(!!g && g.id === 'sucdia' && T.PROPS.includes(land) && h.G.props[land].owner < 0, `${W} Súc Địa hops onto a square I can buy (got ${JSON.stringify(g)})`);
    plays(h, g, 'Súc Địa is played by botAct');
    const h2 = mk(T, [['sucdia', 'hoancot'], NONE, NONE]); h2.G.pl[0].pos = ((a - 3) % T.N + T.N) % T.N; h2.G.pl[0].cash = 0; for (const i of T.PROPS) h2.G.props[i].owner = 1; plays(h2, null, 'Súc Địa is kept when no landing is worth it'); }

  // dice step: Thời Không on a dear rent, Thiên Cơ / Ngục Trung toward a square I can buy, otherwise go
  const dice = (picks, d, mut) => { const h = mk(T, picks); mut && mut(h); h.G.step = 'dice'; h.G.dice = d.slice(); h.G.roll = { d: d.slice(), par: null, power: null, jail: false, stage: 1 }; return h; };
  { // a foe owns the square 7 ahead (a 3 and a 4): a landmark rent worth far more than a fifth of my cash
    const to = P.find(i => i >= 7 && i < T.N - 8) ;
    const own = h => { h.G.pl[0].pos = to - 7; h.G.props[to].owner = 1; h.G.props[to].lv = 5; h.G.pl[0].cash = 1500; };
    const h = dice([['thoikhong', 'hoancot'], NONE, NONE], [3, 4], own);
    ok(T.rentFor(h.G, to, 0) / 1500 >= 0.2, `${W} (dice test setup) the rent is worth a fifth of my cash`);
    eq(h.T.botSkillPick(h.G, 0), { t: 'skill', id: 'thoikhong' }, `${W} Thời Không on a dear rent`);
    const h2 = dice([['thoikhong', 'hoancot'], NONE, NONE], [3, 4], x => { own(x); x.G.props[to].owner = 0; });
    eq(h2.T.botSkillPick(h2.G, 0), null, `${W} Thời Không is kept on my own square`);
    // Thiên Cơ: the roll lands on a foe's rent, one step further is a free square I can buy
    const t2 = P.find(i => i >= 8 && i < T.N - 8 && T.PROPS.includes(i + 1) && T.PROPS.includes(i)), mut = x => { x.G.pl[0].pos = t2 - 7; x.G.props[t2].owner = 1; x.G.props[t2].lv = 5; };
    const h3 = dice([['thienco', 'hoancot'], NONE, NONE], [3, 4], mut);
    const g3 = h3.T.botSkillPick(h3.G, 0); ok(g3 && g3.id === 'thienco' && g3.opt === 1 && h3.T.legalActions(h3.G, 0).some(x => JSON.stringify(x) === JSON.stringify(g3)), `${W} Thiên Cơ moves off a dear rent (got ${JSON.stringify(g3)})`);
    const adj0 = h3.G.pl[0].pos; h3.ctl.botAct(0); ok(h3.G.step !== 'dice' && h3.G.pl[0].pos !== adj0, `${W} Thiên Cơ: botAct moved the token`);
    const t4 = P.find(i => i >= 8 && i < T.N - 8 && T.PROPS.includes(i - 1) && T.PROPS.includes(i + 1));
    const h4 = dice([['thienco', 'hoancot'], NONE, NONE], [3, 4], x => { x.G.pl[0].pos = t4 - 7; for (const i of T.PROPS) { x.G.props[i].owner = 0; x.G.props[i].lv = 1; } }); // the roll and both neighbours are mine: nothing to gain
    eq(h4.T.botSkillPick(h4.G, 0), null, `${W} Thiên Cơ is kept when the roll is fine`);
    // Ngục Trung (this very jail roll is a double, so its move leaves Côn Đảo and the window is open): the roll lands on a foe's landmark, one square further is free
    const p5 = Array.from({ length: T.N }, (_, k) => k).find(k => k + 9 < T.N && T.PROPS.includes(k + 8) && T.PROPS.includes(k + 9));
    const h5 = dice([['nguctrung', 'hoancot'], NONE, NONE], [4, 4], x => { x.G.pl[0].pos = p5; for (const i of T.PROPS) { x.G.props[i].owner = 1; x.G.props[i].lv = 5; } x.G.props[p5 + 9].owner = -1; x.G.pl[0].cash = 5000; });
    h5.G.pl[0].jail = 1; h5.G.roll.jail = true;
    eq(h5.T.botSkillPick(h5.G, 0), { t: 'skill', id: 'nguctrung', opt: 1 }, `${W} Ngục Trung: one square further, onto a free square`);
    const h6 = dice([['nguctrung', 'hoancot'], NONE, NONE], [3, 4], x => { x.G.pl[0].pos = p5; for (const i of T.PROPS) { x.G.props[i].owner = 1; x.G.props[i].lv = 5; } x.G.props[p5 + 9].owner = -1; x.G.pl[0].cash = 5000; });
    eq(h6.T.botSkillPick(h6.G, 0), null, `${W} Ngục Trung is not offered without a move out of Côn Đảo`);
  }
}

// ── games: all computers, random picks (the 'skillpick' stream), the simple rules play them ──
function play(T, seed, n, mode, extra) {
  const seats = botSeats(T, n), st = { uses: {}, refused: 0, proposals: 0, dice: 0 };
  const r = runGame(T, Object.assign({ seed, seats, opts: { skills: true, mortOn: true, aucOn: true, loanOn: true, mode: mode === 'team' ? 'team' : undefined },
    onCommit: (ev, G) => {
      for (const x of ev.steps || []) if (x.k === 'skill' && x.outcome === 'use') st.uses[x.id] = (st.uses[x.id] || 0) + 1;
      if (G.step === 'dice') st.dice++;
      // every proposal of the rules for the seat to move is a legal action (so botAct / autoAct never get a refusal)
      if (G.phase === 'play' && G.skillsOn && !G.auc && G.seats[G.turn] && G.seats[G.turn].type === 'bot') { const a = T.botSkillPick(G, G.turn); if (a) { st.proposals++; if (!T.legalActions(G, G.turn).some(x => JSON.stringify(x) === JSON.stringify(a))) st.refused++; } }
    } }, extra || {}));
  return { r, st };
}
for (const board of BOARDS) {
  const T = load(board), W = `[${board}]`, used = {}, all = { games: 0, finished: 0, refused: 0, proposals: 0, dice: 0 };
  for (const [mode, n, seeds] of [['solo', 4, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]], ['solo', 2, [21, 22, 23, 24]], ['team', 4, [31, 32, 33, 34, 35, 36]], ['team', Math.min(6, T.NS), [41, 42, 43]]]) {
    for (const seed of seeds) {
      const { r, st } = play(T, seed, n, mode);
      all.games++; if (r.phase === 'over') all.finished++; all.refused += st.refused; all.proposals += st.proposals; all.dice += st.dice;
      for (const [id, k] of Object.entries(st.uses)) used[id] = (used[id] || 0) + k;
      ok(r.phase === 'over', `${W} ${mode} ${n}p seed ${seed}: the game did not finish (phase ${r.phase}, round ${r.round})`);
    }
  }
  // S9: Tâm Hữu is rarely picked at random: three Team games where every seat holds it (the jump is proposed whenever the teammate stands on a buyable square)
  // Khiên Đồng Đội is in the same position since the pick pool changed (26 skills, Đóng Băng hidden): two Team games where every seat holds it next to an attack skill
  for (const [seed, pinned] of [[71, ['tamhuu', 'sucdia']], [72, ['tamhuu', 'sucdia']], [73, ['tamhuu', 'sucdia']], [74, ['songlong', 'tietlo']], [75, ['songlong', 'tietlo']], [76, ['hoanno', 'kimdan']], [77, ['hoanno', 'kimdan']]]) { // 76 / 77 (ENG-7): the 27-skill pool changed the random picks again, so Hoãn Nợ was no longer drawn by chance on tycoon-hex / tycoon2:hex
    const seats = botSeats(T, 4); seats.forEach(x => { if (x) x.skills = pinned.slice(); });
    const { r, st } = play(T, seed, 4, 'team', { seats });
    all.games++; if (r.phase === 'over') all.finished++; all.refused += st.refused; all.proposals += st.proposals;
    for (const [id, k] of Object.entries(st.uses)) used[id] = (used[id] || 0) + k;
    ok(r.phase === 'over', `${W} team ${seed} (${pinned[0]}): the game did not finish`);
  }
  ok(all.refused === 0, `${W} ${all.refused} proposals of the rules were not legal actions`);
  ok(all.proposals > 0, `${W} the computer never wanted a skill`);
  const missing = T.SKILLS_WIRED.filter(id => !used[id] && !require('../tycoon-skills/skills.js').isHidden(id)); // hidden skills are never drawn
  ok(missing.length === 0, `${W} wired skills never used by the computers over ${all.games} games: ${missing.join(', ')} (used ${JSON.stringify(used)})`);
  // the same seed plays the same game, with skills (determinism of the rules and of the picks)
  const x = play(T, 7, 4, 'solo').r, y = play(T, 7, 4, 'solo').r;
  ok(x.hash === y.hash && x.turns === y.turns, `${W} the same seed gave two different skills games`);
  // a computer never uses a skill that is not wired (and never one of a passive pick)
  const off = runGame(T, { seed: 7, seats: botSeats(T, 4), opts: { mortOn: true, aucOn: true, loanOn: true }, onCommit: (ev, G) => { for (const s2 of ev.steps || []) if (s2.k === 'skill') fail(`${W} skills off: a skill step`); ok(G.step !== 'dice', `${W} skills off: a dice step`); } });
  ok(off.phase === 'over', `${W} skills off game finished`);
  // the strategic computer with `skills: false` (a decide hook that plays a plain roll; V5a: Khó uses skills by default, tycoon-bots/test/skills.js): it never gets the built-in skill rules (owner decision, S3), the game finishes, every action is accepted
  const hard = Strategic.make(T, { weights: { skills: false } }), hs = { uses: 0, rejects: 0, finished: 0 };
  for (const [seed, mode] of [[1, 'solo'], [2, 'solo'], [3, 'team'], [4, 'team'], [5, 'solo']]) {
    const g = play(T, seed, 4, mode, { decide: hard, onReject: () => { hs.rejects++; } });
    hs.finished += g.r.phase === 'over' ? 1 : 0; hs.uses += Object.values(g.st.uses).reduce((p, q) => p + q, 0);
  }
  ok(hs.finished === 5 && hs.uses === 0 && hs.rejects === 0, `${W} strategic computer with skills on plays none: ${hs.finished}/5 finished, ${hs.uses} skill uses, ${hs.rejects} refused decisions`);
  // `plays` (controller option): a hook that answers null. plays false = a plain seat (built-in skill rules, no extra dice stop): the very same game as without a hook;
  // plays true / omitted = a decided seat: the built-in skill rules never run, even though the hook declines every step
  { const sum = st => Object.values(st.uses).reduce((p, q) => p + q, 0);
    for (const [seed, mode] of [[1, 'solo'], [3, 'team'], [5, 'solo']]) {
      const base = play(T, seed, 4, mode), plain = play(T, seed, 4, mode, { decide: () => null, plays: () => false });
      ok(sum(base.st) > 0, `${W} plays: seed ${seed} the built-in computer uses skills`);
      ok(plain.r.hash === base.r.hash && sum(plain.st) === sum(base.st) && plain.st.dice === base.st.dice, `${W} plays false: seed ${seed} is the game without a hook (${sum(plain.st)} uses, ${plain.st.dice} dice stops vs ${sum(base.st)}, ${base.st.dice})`);
      for (const extra of [{ decide: () => null, plays: () => true }, { decide: () => null }]) {
        const d = play(T, seed, 4, mode, extra);
        ok(sum(d.st) === 0 && d.r.phase === 'over', `${W} plays ${extra.plays ? 'true' : 'omitted'}: seed ${seed} a decided seat gets no built-in skill use (${sum(d.st)})`);
      }
    } }
  console.log(`${W} ${all.games} games (${all.finished} finished), ${all.proposals} proposals of the rules, ${all.dice} dice stops; uses ${JSON.stringify(used)}; strategic ${hs.uses} uses`);
}
console.log(bad ? `${bad} FAILED (${checks} checks)` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
