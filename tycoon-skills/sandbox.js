// Skill sandbox (roadmap U2 prep): an offline-only test bench that shows every optional skill on a tiny prepared game, so the activation
// animations can be watched without playing a whole match. Owner request 2026-12-24: "a simulator part so I can use ALL skills to test the animation".
//
// Two halves in one file (UMD like icons.js / texts.js):
//   * scenarios (pure, no DOM; Node + browser): SCENARIOS[id] = { hint, list: [ { key, title, see, mode, setup(h), run, pick, expect, expectNot, check, why } ] } and build(env, id, { key, primary }) -> { G, h, sc }.
//     `setup` mutates a fresh offline game (me + 3 computers, 4 players; Team Mode for the four Team skills) only through supported entry points:
//     the public state `G` (the same shape the tests build by hand), the skill state `G.skills` through TycoonSkills (addMark / placeEffect),
//     the controller (ctl.jumpTo for a silent landing, ctl.doRoll / doBuy / doSkill for the one real commit of a trigger) and a scripted random
//     source (T.setRng) so a roll lands where the scenario needs it. The engine file is NOT edited.
//   * the page part (browser only): open() loads on `?sandbox=1` or from the settings menu (the page injects this file lazily). It cuts the game
//     off from everything persistent (store.set, WebSocket, the online entry points, analytics, the AFK timer), builds the panel and drives the REAL
//     UI path: the skill bar, target picking and ctl.doSkill are the page's own; the sandbox only prepares state, resets use counters and logs steps.
// Adding a scenario for a new skill: DEVELOPMENT.md, section "Skill sandbox".
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonSandbox = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ME = 0;
  const CHARS = ['boss', 'diva', 'tourist', 'fairy']; // characters without a rule that would disturb a skill scenario (same idea as the S9 tests)

  // ── random source: the engine default plus per-stream queues, so a roll can be scripted (dice faces = value % 6 + 1 for u8('dice')) ──
  function makeRng() {
    const q = {};
    const take = tag => (q[tag] && q[tag].length ? q[tag].shift() : undefined);
    const buf = n => (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(n)) : Uint32Array.from({ length: n }, () => Math.floor(Math.random() * 4294967296)));
    return {
      queue: q,
      random: tag => { const v = take(tag); return v === undefined ? Math.random() : v; },
      u8: tag => { const v = take(tag); return v === undefined ? buf(1)[0] & 255 : v; },
      u32s: (n, tag) => buf(n),
    };
  }

  // ── helpers handed to every scenario ──
  function makeHelpers(env, G, rng, primary) {
    const { T, K, ctl } = env, S = G.skills, N = T.N, me = ME;
    const REG = K.REGISTRY;
    const foes = T.SEATS.filter(s => G.seats[s] && s !== me && T.isFoe(G, me, s));
    const P = foes.includes(primary) ? primary : foes[0];
    const mate = typeof T.mateOf === 'function' ? T.mateOf(G, me) : null;
    const C = T.CITIES, GI = T.GROUP_IDX, back = (i, n) => (((i - n) % N) + N) % N;
    const h = {
      T, K, G, S, ctl, rng, N, me, P, foes, memo: {}, others: foes.filter(s => s !== P), mate, C, GI, back, REG,
      // squares: mg = a group of mine, fg = the primary foe's, ug = a free group, og = another group, hg = a group for the "pass the turn" landmark
      mg: GI[3], fg: GI[5], ug: GI[2], og: GI[6], hg: GI[0], pool: GI[1].concat(GI[4], GI[7]).filter(i => i >= 6),
      chance: T.SQ.findIndex(q => q.t === 'chance'), tax: T.TAX_POS,
      own(i, s, lv) { const p = G.props[i]; p.owner = s; if ('lv' in p) p.lv = lv === undefined ? 1 : lv; return p; },
      free(i) { const p = G.props[i]; p.owner = -1; if ('lv' in p) p.lv = 0; delete p.mort; },
      cash(s, v) { G.pl[s].cash = v; },
      at(s, pos) { G.pl[s].pos = ((pos % N) + N) % N; },
      rent: (i, payer) => T.rentFor(G, i, payer),
      queue(tag, vals) { rng.queue[tag] = vals.slice(); },
      // the seat s has the turn at the roll step with nothing pending
      turnOf(s) {
        G.turn = s; G.step = 'roll'; G.again = false; G.doubles = 0; G.visit = null; G.pick = null; G.debt = null; G.spy = null; G.party = null; G.partyGo = false; G.auc = null;
        G.pl[s].jail = 0; G.pl[s].bus = false; G.pl[s].fly = false; delete G.roll;
      },
      // silent landing (no commit, no animation): the square is resolved as a normal landing, the steps are thrown away
      land(s, i) { h.at(s, i); ctl.jumpTo(s, i, []); },
      // ONE real commit: seat s rolls the two faces a and b from `pos` (a normal dice move, scripted), after clearing whatever was pending
      roll(s, pos, a, b) { h.turnOf(s); h.at(s, pos); h.throw(s, a, b); },
      throw(s, a, b) { h.queue('dice', [a - 1, b - 1]); ctl.doRoll(s); }, // the same roll from where the seat stands now, nothing else touched
      rollTo(s, target, a, b) { h.roll(s, back(target, a + b), a, b); },
      go(s) { ctl.doGo(s); },
      // the seat before `s` in turn order (active seats only)
      prevOf(s) { const act = T.SEATS.filter(x => G.seats[x] && !G.pl[x].out); return act[(act.indexOf(s) - 1 + act.length) % act.length]; },
      // seat `s` ends its turn at once without anything pending (it rolls onto its own Landmark pool[k]), so the next seat's turn starts inside this commit
      endTurn(s, k) { const H = h.pool[k || 0]; h.own(H, s, 5); h.rollTo(s, H, 2, 3); },
      passTurnTo(s) { h.endTurn(h.prevOf(s)); },
      skills(s, ids) { S.pl[s].ids = ids.slice(); },
      mark(s, m) { return K.addMark(S, s, m); },
      place(id, ctx) { return K.placeEffect(S, REG, id, ctx); },
      seal(s) { h.place('phongan', { by: s === P ? me : P, on: s }); },
      mirror(s) { h.place('cankhon', { by: s }); },
      shield(s) { h.mark(s, { id: 'shield', by: s }); },
      jail(s) { G.pl[s].pos = T.ISLAND_POS; G.pl[s].jail = 1; G.pl[s].bus = false; if (G.turn === s) G.step = 'jail'; },
      legal(id) { return T.legalActions(G, me).filter(a => a.t === 'skill' && a.id === id); },
      actFor(id, pick) { pick = pick || {}; const t = pick.target === undefined ? (REG.byId[id].target === 'ally' ? mate : P) : pick.target; return h.legal(id).find(a => (a.target === undefined || a.target === t) && (pick.opt === undefined || a.opt === pick.opt) && (pick.i === undefined || a.i === pick.i)) || null; },
      use(id, pick) { const a = h.actFor(id, pick); if (!a) throw new Error('sandbox: ' + id + ' is not usable now'); ctl.doSkill(me, a); },
      usable: id => h.legal(id).length > 0,
      // the foe seat s does the skill act (a computer attacking in a scenario)
      foeUse(s, a) { h.turnOf(s); ctl.doSkill(s, a); },
      // sell my properties one at a time while still short, then pay (real commits; a phase that has nothing to do commits nothing)
      sell(s) { if (G.step !== 'debt' || G.turn !== s || G.pl[s].cash >= G.debt.amt) return; const i = T.PROPS.find(j => G.props[j].owner === s); if (i !== undefined) ctl.doSell(s, i); },
      pay(s) { if (G.step === 'debt' && G.turn === s && G.pl[s].cash >= G.debt.amt) ctl.doPayDebt(s); },
      // base layout: everybody rich, tokens apart, a few properties around (the scenario overrides what it needs)
      base() {
        for (const s of T.SEATS) if (G.seats[s]) G.pl[s].cash = 2500;
        for (const s of T.SEATS) if (G.seats[s] && s !== me) G.pl[s].hold.parity = 0; // a computer with even / odd cards would re-throw until the parity fits and eat the scripted faces
        h.at(me, 0); h.at(P, C[3]); if (h.others[0] !== undefined) h.at(h.others[0], C[9]); if (h.others[1] !== undefined) h.at(h.others[1], C[14]);
        if (mate !== null) h.at(mate, C[7]);
        h.own(h.mg[0], me, 1); h.own(h.fg[0], P, 2);
        h.turnOf(me);
      },
      // raise the level of city i (owned by `owner`) until its rent for `payer` is at least `min`, then own the whole group if that is still not enough
      richRent(i, owner, payer, min) {
        for (let lv = 1; lv <= 5; lv++) { h.own(i, owner, lv); if (h.rent(i, payer) >= min) return lv; }
        for (const j of GI[T.SQ[i].g]) if (G.props[j].owner < 0) h.own(j, owner, 1);
        return 5;
      },
      // city i of `owner` so that the rent `payer` pays is as close as possible to `lim`: above = the smallest rent >= lim, else the largest rent < lim
      setRent(i, owner, payer, lim, above) {
        const g = GI[T.SQ[i].g], was = g.map(j => ({ o: G.props[j].owner, lv: G.props[j].lv })), best = { r: null };
        for (const full of [false, true]) for (let lv = 1; lv <= 5; lv++) {
          g.forEach((j, k) => { if (j === i || full) h.own(j, owner, lv); else { const w = was[k]; G.props[j].owner = w.o; G.props[j].lv = w.lv; } });
          const r = h.rent(i, payer);
          if (above ? r >= lim && (best.r === null || r < best.r) : r < lim && (best.r === null || r > best.r)) { best.r = r; best.full = full; best.lv = lv; }
        }
        g.forEach((j, k) => { if (j === i || best.full) h.own(j, owner, best.lv); else { const w = was[k]; G.props[j].owner = w.o; G.props[j].lv = w.lv; } });
        return h.rent(i, payer);
      },
      // my debt-to-be: my two cities mg[0], mg[1] and the foe's X = fg[0] such that, with `cash` in hand, the rent R of X satisfies the relation to what I can raise
      // by selling: 'between' = 50 % of my property value + cash < R <= 100 % + cash, 'beyond' = R > 100 % + cash
      fitDebt(kind, cash, minR) {
        const X = h.fg[0];
        for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let x = 1; x <= 5; x++) {
          h.own(h.mg[0], me, a); h.own(h.mg[1], me, b); h.own(X, P, x);
          const inv = T.invested(G, h.mg[0]) + T.invested(G, h.mg[1]), R = h.rent(X, me);
          if ((kind === 'between' ? R > cash + inv * 0.5 && R <= cash + inv : kind === 'under' ? R > cash && R <= cash + inv * 0.5 : R > cash + inv) && R >= (minR || 0)) { h.cash(me, cash); return { R, inv }; }
        }
        throw new Error('sandbox: no debt fits ' + kind);
      },
    };
    return h;
  }
  // ── scenarios ──
  // Each skill has a list of scenarios (the first one is the standard case). A scenario = { key, title, see, mode, team?, setup(h), run?, pick?, expect?, expectNot?, check?, why? }
  //   mode 'use'   : the owner taps the skill (target / option picking on the real UI); `expect` is matched against the steps of that commit
  //   mode 'dice'  : `run` (phases) rolls until the dice step is open, then the owner taps the skill; `pick = { opt }`
  //   mode 'run'   : the "Kích hoạt tình huống" button runs the phases `run` (functions of h; each real commit is awaited before the next one)
  //   mode 'limit' : nothing fires, the skill must be dimmed with the reason `why` (a text of the skill bar)
  // `expect` / `expectNot`: a step pattern or a list of them; { k?, id?, outcome?, what?, waived?, on?, blocked?, reflected?, times? } (k defaults to 'skill' when id is given; times = exactly that many).
  // `check(h, steps, phaseSteps)` (Node only) is a free-form condition on the final state. `keepUses`: the use counters are NOT reset (limit scenarios). Preconditions only: no scenario writes an outcome.
  // `fragile`: the scenario scripts the engine's random streams (dice faces, the trap chance); it breaks loudly in Node if the engine changes the order of its draws.
  const SC = {};
  // header line of a skill: the one-line summary of tycoon-skills/texts.js when that module is loaded (page, Node), else the fallback given here
  const TX = (() => { try { return typeof module === 'object' && module.exports ? require('./texts.js') : (typeof self !== 'undefined' ? self.TycoonSkillTexts : null); } catch (e) { return null; } })();
  const sumOf = (id, fallback) => { try { return (TX && TX.get(id).summary) || fallback; } catch (e) { return fallback; } };
  function skill(id, hint) {
    const e = SC[id] = { id, hint, list: [] };
    return (key, title, see, mode, o) => { e.list.push(Object.assign({ id, skill: id, key, title, see, mode }, o)); };
  }
  const bday = h => { h.G.deck[h.G.deckPos] = h.T.CARDS.findIndex(c => c.a.fn === 'bday'); };
  const potCard = h => { h.G.deck[h.G.deckPos] = h.T.CARDS.findIndex(c => c.a.pot); };
  const ph = (...f) => f;
  const startPass = h => h.roll(h.me, h.N - 3, 2, 4); // a roll that crosses Bắt Đầu and ends on square 3 (a Cơ Hội square on all boards)
  const MS = { sealed: 'phong ấn', used: 'đã dùng hết', idle: 'chưa dùng được', turn: 'tới lượt' };

  {
    const a = skill('hoancot', 'Bị động: khi nợ không trả nổi, bán đất cho ngân hàng được 100% vốn đã xây thay vì 50%.');
    a('debt-between', 'Nợ giữa 50% và 100%', 'Bạn thiếu tiền; thấy "Bán Đúng Giá" bật, bán đất được 100% nên đủ trả, chưa phá sản.', 'run', {
      setup: h => { h.fitDebt('between', 20); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4),
      expect: [{ id: 'hoancot', outcome: 'effect', what: 'fullSale' }, { k: 'debt' }], check: h => h.G.step === 'debt' });
    a('sell-steps', 'Bán từng ô rồi trả nợ', 'Bán từng thành phố (mỗi ô đủ 100% vốn), rồi trả nợ; kỹ năng kết thúc khi nợ xong.', 'run', {
      setup: h => { h.fitDebt('between', 20); }, run: ph(h => h.rollTo(h.me, h.fg[0], 3, 4), h => h.sell(h.me), h => h.sell(h.me), h => h.pay(h.me)),
      expect: [{ id: 'hoancot', outcome: 'effect' }, { k: 'sell' }, { id: 'hoancot', outcome: 'end', what: 'fullSale' }], check: h => h.G.step !== 'debt' && !h.G.pl[h.me].out });
    a('not-enough', 'Cả 100% vẫn không đủ', 'Dù bán đúng giá vẫn không đủ trả: phá sản ngay (đây là tình huống thật của engine để so với báo cáo lỗi).', 'run', {
      setup: h => { h.fitDebt('beyond', 20); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4),
      expect: [{ id: 'hoancot', outcome: 'effect' }, { k: 'bankrupt' }] });
    a('can-pay', 'Đủ tiền, không nợ', 'Bạn đủ tiền trả phí: không có nợ nên kỹ năng không bật.', 'run', {
      setup: h => { h.cash(h.me, 2500); h.own(h.fg[0], h.P, 2); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expectNot: { id: 'hoancot' } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không bật, bán đất chỉ được 50%.', 'run', {
      setup: h => { h.fitDebt('between', 20); h.seal(h.me); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: { id: 'hoancot', outcome: 'blocked', what: 'locked' }, expectNot: { id: 'hoancot', outcome: 'effect' } });
    a('mate-first', 'Đồng đội giúp trước (Team)', 'Trong Team Mode, Viện Trợ Đồng Đội của đồng đội chuyển tiền trước; còn thiếu thì Bán Đúng Giá bật.', 'run', {
      team: true, setup: h => { h.fitDebt('between', 20, 400); h.skills(h.mate, ['dongsinh']); h.cash(h.mate, 2500); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4),
      expect: [{ id: 'dongsinh', outcome: 'effect' }, { id: 'hoancot', outcome: 'effect' }] });
  }
  {
    // ENG-5 / ENG-5c + UI-HN: the debt popup button (defer), the turn window (loan), payDefer (pay-early), the turn-start auto payment, the due turn and the creditor leaving
    const a = skill('hoanno', 'Chủ động: hoãn mọi khoản nợ vài lượt của bạn (không trả ngay, vay và thế chấp ngừng tính lãi); khi đang nợ, hoặc sau khi vừa vay.');
    a('defer', 'Hoãn khoản nợ', 'Đang nợ phí mà bán đất mới đủ trả: bấm hoãn thì chưa phải bán đất, chủ nợ chưa nhận tiền, không tính lãi.', 'use', {
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); }, expect: [{ id: 'hoanno', outcome: 'use' }, { id: 'hoanno', outcome: 'effect', what: 'defer' }],
      check: h => h.G.step !== 'debt' && !h.G.pl[h.me].out && h.G.skills.pl[h.me].fx.some(f => f.id === 'deferred') });
    a('hopeless', 'Hết đường xoay: phá sản ngay', 'Bán hết đất vẫn không đủ: không có bước nợ để hoãn, phá sản như thường.', 'run', {
      setup: h => { h.fitDebt('beyond', 20); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: [{ k: 'bankrupt' }], expectNot: { id: 'hoanno' } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút, vào bước nợ như thường.', 'run', {
      setup: h => { h.fitDebt('under', 20); h.seal(h.me); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: [{ k: 'debt' }], expectNot: { id: 'hoanno', outcome: 'effect' }, check: h => h.G.step === 'debt' && !h.usable('hoanno') });
    // UI-HN: the life of a deferral, one scenario per way it ends. No computer plays (nothing could pay me by accident): `next` hands the turn to me (the seat before me ends its turn on a Landmark of its own),
    // `quiet` ends my turn on a level-1 Landmark of mine
    const hasMark = h => h.G.skills.pl[h.me].fx.some(f => f.id === 'deferred');
    const pending = h => { const f = h.G.skills.pl[h.me].fx.find(x => x.id === 'deferred'); return f ? f.amt : null; };
    const quiet = h => { h.own(h.pool[1], h.me, 1); h.rollTo(h.me, h.pool[1], 2, 3); };
    const next = h => h.passTurnTo(h.me);
    a('loan', 'Hoãn sau khi vay', 'Bạn vừa vay ngân hàng, chưa có nợ phải trả ngay: bấm hoãn để lãi khoản vay tạm ngừng vài lượt (thẻ của bạn hiện "lãi tạm ngừng").', 'run', {
      setup: h => { h.G.loanOn = true; }, run: ph(h => h.ctl.doBorrow(h.me, 500), h => h.use('hoanno')),
      expect: [{ id: 'hoanno', outcome: 'use' }, { id: 'hoanno', outcome: 'effect', what: 'interest' }], expectNot: { id: 'hoanno', what: 'defer' },
      check: h => !!h.G.pl[h.me].loan.pause && hasMark(h) && pending(h) === 0 && !h.usable('hoanno') });
    a('pay-early', 'Trả sớm', 'Hoãn xong, bạn có tiền: bấm "Trả nợ hoãn" để trả khoản nợ ngay (chủ nợ nhận tiền, hết hoãn).', 'run', {
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); },
      run: ph(h => h.use('hoanno'), h => { h.cash(h.me, 3000); h.turnOf(h.me); }, h => h.ctl.apply(h.me, { t: 'payDefer' })),
      expect: [{ id: 'hoanno', outcome: 'effect', what: 'defer' }, { id: 'hoanno', outcome: 'effect', what: 'paid' }, { k: 'pay' }], check: h => !hasMark(h) && h.G.step === 'roll' });
    a('auto-pay', 'Tự trả đầu lượt', 'Hoãn xong, sang lượt sau bạn đã có đủ tiền: khoản nợ tự được trả ngay đầu lượt, không phải bán đất.', 'run', {
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); },
      run: ph(h => h.use('hoanno'), h => h.cash(h.me, 3000), next),
      expect: [{ id: 'hoanno', outcome: 'effect', what: 'defer' }, { id: 'hoanno', outcome: 'effect', what: 'paid' }], check: h => !hasMark(h) && h.G.step !== 'debt' });
    a('due', 'Tới hạn mà vẫn thiếu tiền', 'Hết thời gian hoãn mà bạn vẫn không đủ tiền: khoản nợ tới hạn, bạn vào bước nợ như thường và không được hoãn lần nữa.', 'run', {
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); },
      run: ph(h => h.use('hoanno'), next, quiet, next, quiet, next),
      expect: [{ id: 'hoanno', outcome: 'effect', what: 'defer' }, { id: 'hoanno', outcome: 'effect', what: 'due' }, { k: 'debt' }], expectNot: { id: 'hoanno', what: 'paid' }, check: h => h.G.step === 'debt' && !h.usable('hoanno') });
    a('expired', 'Chủ nợ bị loại', 'Chủ nợ phá sản trong lúc bạn đang được hoãn: khoản nợ chờ trả được xóa, không ai nhận tiền.', 'run', {
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); },
      run: ph(h => h.use('hoanno'), h => { h.turnOf(h.P); h.cash(h.P, 0); h.G.step = 'debt'; h.G.debt = { amt: 99999, to: -1, why: 'tax' }; h.ctl.doBankrupt(h.P); }, next),
      expect: [{ id: 'hoanno', outcome: 'effect', what: 'defer' }, { k: 'bankrupt' }, { id: 'hoanno', outcome: 'effect', what: 'expired' }], check: h => pending(h) === null || pending(h) === 0 });
  }
  {
    const a = skill('bequan', 'Chủ động, đi như thường: trong lượt đi đó không dính bẫy, phí, tiền thuê, thuế, Côn Đảo, thẻ phạt; không mua lại được đất đã có chủ.');
    a('use', 'Tàng hình', 'Bạn đi như thường và tàng hình trong lượt đi này.', 'use', { setup: h => h.base(), expect: { id: 'bequan', outcome: 'use' } });
    a('no-rent', 'Không trả tiền thuê', 'Bạn tàng hình rồi dừng ở đất của đối thủ: dấu MIỄN trên ô, một dòng "miễn tiền thuê", không phải trả tiền.', 'run', {
      setup: h => { h.own(h.fg[0], h.P, 2); }, run: ph(h => h.use('bequan'), h => h.rollTo(h.me, h.fg[0], 3, 4)), expect: [{ id: 'bequan', outcome: 'use' }, { id: 'bequan', outcome: 'effect', what: 'invisible', waived: 'rent' }], expectNot: { k: 'pay' } });
    a('no-trap', 'Bẫy trên đường không nổ', 'Đối thủ có bẫy trên đường bạn đi: bạn đi xuyên qua, dấu MIỄN "bẫy không nổ", bẫy vẫn còn đó.', 'run', {
      setup: h => { h.skills(h.P, ['diavong']); h.own(h.fg[0], h.P, 1); h.place('diavong', { by: h.P, square: h.fg[0] }); },
      run: ph(h => h.use('bequan'), h => h.roll(h.me, h.back(h.fg[0], 2), 3, 4)), expect: [{ id: 'bequan', outcome: 'effect', what: 'invisible', waived: 'trap' }], expectNot: { id: 'diavong', outcome: 'effect' } });
    a('no-card', 'Ô Cơ Hội không bốc thẻ', 'Bạn tàng hình rồi dừng ở ô Cơ Hội: dấu MIỄN "không bốc thẻ", không có thẻ nào (tốt hay xấu).', 'run', {
      run: ph(h => h.use('bequan'), h => h.rollTo(h.me, h.chance, 3, 4)), expect: [{ id: 'bequan', outcome: 'effect', what: 'invisible', waived: 'card' }], expectNot: { k: 'card' } });
    a('no-takeover', 'Không mua lại được ô của người khác', 'Bạn có đủ tiền nhưng ô đích là đất của đối thủ: không có lời đề nghị mua lại, dòng "không được mua lại ô này".', 'run', {
      setup: h => { h.cash(h.me, 6000); h.own(h.fg[0], h.P, 2); }, run: ph(h => h.use('bequan'), h => h.rollTo(h.me, h.fg[0], 3, 4)), expect: [{ id: 'bequan', outcome: 'effect', what: 'invisible', waived: 'takeover' }], expectNot: { k: 'takeoverOffer' } });
    a('zen-ends', 'Hết tàng hình khi hết lượt', 'Tới khi lượt đi của bạn kết thúc thì hết tàng hình.', 'run', {
      run: ph(h => h.use('bequan'), h => h.endTurn(h.me, 0)), expect: { id: 'bequan', outcome: 'end', what: 'zen' } });
    a('used', 'Hết lượt dùng', 'Tình huống: bạn đã dùng Tàng Hình một lần rồi (vừa dùng xong, chưa hồi lại) và giờ lại tới lượt: nút Tàng Hình không hiện vì đã hết lượt dùng.', 'run', {
      keepUses: true, why: MS.used, run: ph(h => h.use('bequan'), h => h.endTurn(h.me, 0), h => h.turnOf(h.me)), expect: { id: 'bequan', outcome: 'use', times: 1 },
      check: h => !h.usable('bequan') && h.K.usesLeft(h.S, h.REG, h.me, 'bequan') === 0 });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút (không dùng được lúc này).', 'limit', { setup: h => h.seal(h.me), why: MS.sealed });
  }
  {
    const a = skill('kimdan', 'Bị động: trả một khoản bắt buộc từ 10% tiền khởi đầu đầu ván trở lên thì được ngân hàng hoàn 30%; mỗi lần dùng xong phải chờ vài vòng mới có lại.');
    const T0 = h => h.G.skills.v0 * 0.1;
    a('big-rent', 'Phí lớn', 'Bạn trả phí tham quan lớn; ngân hàng hoàn một phần.', 'run', { setup: h => h.richRent(h.fg[0], h.P, h.me, T0(h) * 1.2), run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: { id: 'kimdan', outcome: 'effect', what: 'refund' } });
    a('just-above', 'Vừa chạm ngưỡng', 'Phí vừa đủ 10% tiền khởi đầu đầu ván: được hoàn.', 'run', { setup: h => h.setRent(h.fg[0], h.P, h.me, T0(h), true), run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: { id: 'kimdan', outcome: 'effect' } });
    a('just-below', 'Vừa dưới ngưỡng', 'Phí chỉ thấp hơn 10% tiền khởi đầu một chút: không hoàn.', 'run', { setup: h => h.setRent(h.fg[0], h.P, h.me, T0(h), false), run: h => h.rollTo(h.me, h.fg[0], 3, 4), expectNot: { id: 'kimdan' }, expect: { k: 'pay' } });
    a('tax', 'Nộp thuế', 'Thuế cũng là khoản bắt buộc: nếu từ 10% tiền khởi đầu trở lên thì được hoàn.', 'run', { setup: h => { h.cash(h.me, 5000); }, run: h => h.rollTo(h.me, h.tax, 3, 4), expect: [{ k: 'pay', why: 'tax' }, { id: 'kimdan', outcome: 'effect' }] });
    a('toll-small', 'Phí qua đường nhỏ', 'Phí qua đường của Biểu tượng nhỏ hơn 10% tiền khởi đầu nên không được hoàn.', 'run', {
      setup: h => { h.skills(h.P, ['mailo']); h.own(h.hg[0], h.P, 5); }, run: h => h.roll(h.me, h.back(h.hg[0], 3), 2, 4), expect: { id: 'mailo', outcome: 'effect' }, expectNot: { id: 'kimdan' } });
    a('card-small', 'Thẻ Sinh nhật nhỏ', 'Quà Sinh nhật cho đối thủ chỉ 100, dưới ngưỡng: không hoàn.', 'run', { run: h => { bday(h); h.rollTo(h.P, h.chance, 1, 2); }, expect: { k: 'gift' }, expectNot: { id: 'kimdan' } });
    a('exhausted', 'Chưa hồi lại', 'Trả phí lớn 3 lần liền: chỉ hai lần đầu được hoàn, lần ba chưa hồi lại.', 'run', {
      setup: h => h.richRent(h.fg[0], h.P, h.me, T0(h) * 1.2), run: ph(h => h.rollTo(h.me, h.fg[0], 3, 4), h => h.rollTo(h.me, h.fg[0], 3, 4), h => h.rollTo(h.me, h.fg[0], 3, 4)), expect: { id: 'kimdan', outcome: 'effect', times: 2 } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không được hoàn.', 'run', { setup: h => { h.richRent(h.fg[0], h.P, h.me, T0(h) * 1.2); h.seal(h.me); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: { id: 'kimdan', outcome: 'blocked', what: 'locked' }, expectNot: { id: 'kimdan', outcome: 'effect' } });
  }
  {
    const a = skill('nguctrung', 'Bị động: ' + sumOf('nguctrung', 'mỗi lần xúc xắc ra đôi, được chọn đi thêm 0 đến 1 ô.'));
    const LM = h => (h.T.ISLAND_POS + 4) % h.N; // 4 squares from the island: a Landmark of mine, so the move ends with nothing to decide
    const stage = h => { h.own(LM(h), h.me, 5); };
    const pay = h => h.ctl.doJailPay(h.me);
    a('jail-doubles', 'Ra đảo bằng đôi', 'Bạn đang ở Côn Đảo, tung ra đôi: ra đảo và được chọn đi thêm +0..+1 ngay lần đi này.', 'dice', {
      fragile: true, setup: h => { h.jail(h.me); }, run: h => h.throw(h.me, 3, 3), pick: { opt: 1 }, expect: { id: 'nguctrung', outcome: 'use' } });
    a('jail-pay', 'Ra đảo bằng nộp phí', 'Nộp phí rời đảo rồi tung ra đôi: chọn đi thêm +0..+1 (chỉ khi xúc xắc ra đôi).', 'dice', {
      fragile: true, setup: h => { h.jail(h.me); }, run: ph(pay, h => h.throw(h.me, 2, 2)), pick: { opt: 1 }, expect: { id: 'nguctrung', outcome: 'use' } });
    a('between', 'Đi Đường Tắt xen giữa', 'Đi Đường Tắt không dùng xúc xắc nên không kích hoạt; lần tung ra đôi sau đó vẫn được chọn đi thêm.', 'dice', {
      fragile: true, setup: h => { h.jail(h.me); h.skills(h.me, ['nguctrung', 'sucdia']); }, run: ph(pay, h => h.use('sucdia', { opt: 2 }), h => h.turnOf(h.me), h => h.throw(h.me, 2, 2)), pick: { opt: 1 }, expect: [{ id: 'sucdia', outcome: 'use' }, { id: 'nguctrung', outcome: 'use' }] });
    // two of my Landmarks, so each move of these scenarios ends with nothing to decide; `leg(k)` throws the double 2+2 so that it ends on Landmark k
    const two = h => { h.own(h.pool[0], h.me, 5); h.own(h.pool[1], h.me, 5); };
    const leg = (k, pick) => h => { h.at(h.me, h.back(h.pool[k], 4)); h.throw(h.me, 2, 2); h.use('nguctrung', pick); };
    const first = h => { h.turnOf(h.me); leg(0, { opt: 0 })(h); };
    a('no-double', 'Không ra đôi thì không', 'Tung hai xúc xắc khác nhau: không có gì để chọn thêm.', 'run', {
      fragile: true, setup: h => { h.jail(h.me); stage(h); }, run: ph(pay, h => h.throw(h.me, 1, 3)), expectNot: { id: 'nguctrung' }, check: h => h.G.step !== 'dice' });
    a('extra-roll', 'Đôi ở lần tung thêm', 'Ra đôi, chọn +0 (không tốn lượt dùng); lần tung thêm lại ra đôi: chọn đi thêm +1 ở lần này.', 'run', {
      fragile: true, setup: two, run: ph(first, leg(1, { opt: 1 })), expect: { id: 'nguctrung', outcome: 'use', times: 1 } });
    a('third-double', 'Đôi thứ ba: không còn gì để cộng', 'Ra đôi ba lần liên tiếp: lần thứ ba vào Côn Đảo, không có nước đi để cộng thêm.', 'run', {
      fragile: true, setup: two, run: ph(first, leg(1, { opt: 0 }), h => { h.at(h.me, h.back(h.pool[2], 4)); h.throw(h.me, 2, 2); }), expectNot: { id: 'nguctrung' }, check: h => h.G.pl[h.me].jail > 0 });
    a('plus-zero', 'Chọn +0', 'Chọn +0: không đi thêm, không tốn lượt dùng, không có bước kỹ năng.', 'run', {
      fragile: true, setup: h => { h.jail(h.me); stage(h); }, run: ph(pay, h => h.throw(h.me, 2, 2), h => h.use('nguctrung', { opt: 0 })), expectNot: { id: 'nguctrung' }, check: h => h.K.usesLeft(h.S, h.REG, h.me, 'nguctrung') === 1 });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: ra đảo rồi tung xúc xắc cũng không được đi thêm.', 'run', {
      fragile: true, setup: h => { h.jail(h.me); stage(h); h.seal(h.me); }, run: ph(pay, h => h.throw(h.me, 1, 3)), expectNot: { id: 'nguctrung' }, check: h => h.G.step !== 'dice' });
  }
  // a computer turn played by the real engine (the page's botAct): `passed` = run the computers until the turn of that seat is over ('P' = the aimed foe, 'me' = until my turn);
  // `before(h)` runs before every computer action (it aims the foe: position and scripted dice for ITS turn only)
  const aim = (sq, a, b, more) => ({ passed: 'P', before: h => { if (h.G.turn === h.P && h.G.step === 'roll') { h.at(h.P, h.back(sq(h), a + b)); h.queue('dice', [a - 1, b - 1]); if (more) more(h); } } });
  const keepFree = h => h.free(h.ug[0]);
  const idle = { passed: 'P' }; // let the foe play its turn as the computer would
  const toMe = { passed: 'me' };
  const endMe = h => h.endTurn(h.me, 0);
  // the computers other than the targeted foe sit still (in jail, no cash) while the scenario runs, so none of them can buy / take over / force-sell the square under test
  const quiet = h => { for (const s of h.others) { h.jail(s); h.cash(s, 0); } };
  const freeCity = h => h.ug[0];
  // my turn ends and the targeted foe plays NEXT: the computers seated between us are skipped. Parking them (`quiet`) was not enough: a jailed computer can roll a double, leave,
  // draw a "forced sale" card on the very square under test (the ward / trap ends: 'owner') or buy / take it over before the foe arrives, and the expected step never happens.
  const endToFoe = h => { h.endTurn(h.me, 0); if (h.G.phase === 'play' && h.G.turn !== h.P) h.turnOf(h.P); };

  {
    const a = skill('nhatban', 'Bị động: ' + sumOf('nhatban', 'gom đủ nhóm màu, hoặc thiếu một ô, thì ngân hàng thưởng một phần giá gốc của nhóm.'));
    const setupLast = h => { const g = h.ug, last = g[g.length - 1]; for (const i of g) { if (i === last) h.free(i); else h.own(i, h.me, 1); } h.land(h.me, last); return last; };
    a('buy-third', 'Mua thành phố cuối của nhóm', 'Bạn mua thành phố thứ ba: tiền mua ra trước, rồi thưởng đủ bộ màu về sau.', 'run', {
      setup: setupLast, run: h => h.ctl.doBuy(h.me, 1), expect: { id: 'nhatban', outcome: 'effect', what: 'group' }, expectNot: { what: 'partial' },
      check: (h, st) => st.findIndex(s => s.k === 'build') >= 0 && st.findIndex(s => s.k === 'build') < st.findIndex(s => s.id === 'nhatban') });
    a('lose-rebuy', 'Mất rồi lấy lại: thưởng nhỏ hơn', 'Đối thủ mua lại một ô của bạn, bạn mua lại: gom đủ lần nữa được thưởng, nhưng ít hơn lần đầu.', 'run', {
      setup: setupLast, run: ph(h => h.ctl.doBuy(h.me, 1), h => { const L = h.ug[h.ug.length - 1]; h.turnOf(h.P); h.land(h.P, L); h.ctl.doTakeover(h.P); }, h => { const L = h.ug[h.ug.length - 1]; h.turnOf(h.me); h.land(h.me, L); h.ctl.doTakeover(h.me); }),
      expect: [{ id: 'nhatban', outcome: 'effect', what: 'group', times: 1 }, { id: 'nhatban', outcome: 'effect', what: 'again', times: 1 }], check: h => h.G.props[h.ug[h.ug.length - 1]].owner === h.me });
    a('partial', 'Thiếu một ô', 'Bạn đã có mọi thành phố của nhóm trừ một: mua ô kế cuối là được thưởng nhỏ.', 'run', {
      setup: h => { const g = h.GI[1]; g.forEach((i, k) => { if (k < g.length - 2) h.own(i, h.me, 1); else h.free(i); }); h.land(h.me, g[g.length - 2]); }, run: h => h.ctl.doBuy(h.me, 1), expect: { id: 'nhatban', outcome: 'effect', what: 'partial', times: 1 }, expectNot: { what: 'group' } });
    a('partial-then-full', 'Thiếu một ô rồi đủ bộ', 'Thưởng nhỏ khi thiếu một ô, rồi thưởng đủ bộ khi mua nốt ô cuối: cả hai đều được trả.', 'run', {
      setup: h => { const g = h.GI[1]; g.forEach((i, k) => { if (k < g.length - 2) h.own(i, h.me, 1); else h.free(i); }); h.land(h.me, g[g.length - 2]); },
      run: ph(h => h.ctl.doBuy(h.me, 1), h => { h.turnOf(h.me); h.land(h.me, h.GI[1][h.GI[1].length - 1]); h.ctl.doBuy(h.me, 1); }), expect: [{ id: 'nhatban', what: 'partial', times: 1 }, { id: 'nhatban', what: 'group', times: 1 }] });
    a('takeover-completes', 'Mua lại đất đối thủ để đủ bộ', 'Bạn có hai ô, ô thứ ba của đối thủ: mua lại là đủ bộ màu và được thưởng.', 'run', {
      setup: h => { const g = h.ug, last = g[g.length - 1]; for (const i of g) { if (i === last) h.own(i, h.P, 1); else h.own(i, h.me, 1); } h.land(h.me, last); }, run: h => h.ctl.doTakeover(h.me), expect: { id: 'nhatban', outcome: 'effect' } });
    a('sealed-then-free', 'Bị Khóa Kỹ Năng rồi hết', 'Bị Khóa Kỹ Năng nên mua đủ bộ không được thưởng; qua Bắt Đầu phong ấn hết, lần kiểm tra sau mới được thưởng.', 'run', {
      setup: h => { setupLast(h); h.seal(h.me); }, run: ph(h => h.ctl.doBuy(h.me, 1), startPass),
      expect: [{ id: 'phongan', outcome: 'end' }, { id: 'nhatban', outcome: 'effect', times: 1 }],
      check: (h, st, ps) => !ps[0].some(s => s.id === 'nhatban' && s.outcome === 'effect') && ps[0].some(s => s.id === 'nhatban' && s.outcome === 'blocked' && s.what === 'locked') && ps[1].some(s => s.id === 'nhatban' && s.outcome === 'effect') });
    a('no-group', 'Chưa đủ bộ', 'Mua ô khi chưa đủ bộ màu: không có thưởng.', 'run', {
      setup: h => { const g = h.ug, last = g[g.length - 1]; for (const i of g) h.free(i); h.land(h.me, last); }, run: h => h.ctl.doBuy(h.me, 1), expect: { k: 'build' }, expectNot: { id: 'nhatban' } });
  }
  {
    const a = skill('mailo', 'Bị động: đối thủ đi ngang qua Biểu tượng của bạn (không dừng) phải nộp phí qua đường 7,5% phí gốc, tối đa 1 lần mỗi lượt đi.');
    const L = h => h.fg[1], pass = h => h.roll(h.P, h.back(L(h), 3), 2, 4), own = h => { h.own(L(h), h.me, 5); };
    a('pass', 'Đối thủ đi ngang', 'Đối thủ đi ngang Biểu tượng của bạn và nộp phí qua đường.', 'run', { fragile: true, setup: own, run: pass, expect: { id: 'mailo', outcome: 'effect' } });
    a('stop', 'Đối thủ dừng đúng ô', 'Dừng đúng ô thì trả phí tham quan thường, không có phí qua đường.', 'run', { fragile: true, setup: own, run: h => h.rollTo(h.P, L(h), 3, 4), expect: { k: 'pay' }, expectNot: { id: 'mailo' } });
    a('mortgaged', 'Biểu tượng đang thế chấp', 'Biểu tượng đang thế chấp vẫn thu phí qua đường.', 'run', { fragile: true, setup: h => { own(h); h.G.props[L(h)].mort = { amt: 100, from: 1, due: 9 }; }, run: pass, expect: { id: 'mailo', outcome: 'effect' } });
    a('mate', 'Đồng đội đi ngang (Team)', 'Đồng đội đi ngang Biểu tượng của bạn: không phải nộp.', 'run', { fragile: true, team: true, setup: own, run: h => h.roll(h.mate, h.back(L(h), 3), 2, 4), expectNot: { id: 'mailo' } });
    a('poor', 'Đối thủ gần hết tiền', 'Đối thủ chỉ còn ít tiền: nộp đúng số đang có.', 'run', { fragile: true, setup: h => { own(h); h.cash(h.P, 10); }, run: pass, expect: { id: 'mailo', outcome: 'effect' } });
    a('broke', 'Đối thủ hết sạch tiền', 'Hết tiền thì không phải nộp, không rơi vào nợ.', 'run', { fragile: true, setup: h => { own(h); h.cash(h.P, 0); }, run: pass, expectNot: { id: 'mailo' }, check: h => h.G.step !== 'debt' });
    a('two-landmarks', 'Hai Biểu tượng: chỉ một lần', 'Đi ngang hai Biểu tượng của bạn trong một lượt đi: chỉ nộp một lần (ô đắt hơn).', 'run', {
      fragile: true, setup: h => { h.own(h.fg[1], h.me, 5); h.own(h.fg[2], h.me, 5); }, run: h => h.roll(h.P, h.back(h.fg[1], 2), 2, 4), expect: { id: 'mailo', outcome: 'effect', times: 1 } });
    a('trap-cut', 'Bẫy cắt đường trước Biểu tượng', 'Đối thủ vướng bẫy Địa Võng trước khi tới Biểu tượng: dừng sớm, không nộp phí.', 'run', {
      fragile: true, setup: h => { h.skills(h.me, ['mailo', 'diavong']); own(h); h.own(h.fg[0], h.me, 1); h.place('diavong', { by: h.me, square: h.fg[0] }); },
      run: h => { h.queue('skill', [0]); h.roll(h.P, h.back(h.fg[0], 1), 2, 4); }, expect: { id: 'diavong', outcome: 'effect' }, expectNot: { id: 'mailo' } });
    a('foe-sucdia', 'Đối thủ dùng Đi Đường Tắt', 'Đi Đường Tắt vẫn là đi bộ qua từng ô: đi ngang Biểu tượng vẫn nộp phí qua đường.', 'run', {
      fragile: true, setup: h => { own(h); h.skills(h.P, ['sucdia']); h.at(h.P, h.back(L(h), 2)); }, run: h => h.foeUse(h.P, { t: 'skill', id: 'sucdia', opt: 4 }), expect: [{ id: 'sucdia', outcome: 'use' }, { id: 'mailo', outcome: 'effect' }] });
    a('foe-dihinh', 'Đối thủ bay bằng Hoán Đổi', 'Hoán Đổi là nhảy cóc, không đi ngang ô nào: không nộp phí qua đường.', 'run', {
      fragile: true, setup: h => { own(h); h.skills(h.P, ['dihinh']); h.at(h.P, h.back(L(h), 2)); h.at(h.others[0], (L(h) + 3) % h.N); }, run: h => h.foeUse(h.P, { t: 'skill', id: 'dihinh', target: h.others[0] }), expect: { id: 'dihinh', outcome: 'use' }, expectNot: { id: 'mailo' } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không thu phí qua đường.', 'run', { fragile: true, setup: h => { own(h); h.seal(h.me); }, run: pass, expect: { id: 'mailo', outcome: 'blocked', what: 'locked' }, expectNot: { id: 'mailo', outcome: 'effect' } });
  }
  {
    const a = skill('thienhang', 'Bị động: ' + sumOf('thienhang', 'tiền từ thẻ Cơ Hội và lương qua Bắt Đầu được ngân hàng cộng thêm.'));
    const toCh = h => h.rollTo(h.me, h.chance, 1, 2);
    a('pot', 'Thẻ Quỹ Thuế', 'Bạn rút thẻ Quỹ Thuế: tiền thuế dồn lại được cộng thêm 50%.', 'run', { setup: h => { h.G.pot = 800; }, run: h => { potCard(h); toCh(h); }, expect: [{ k: 'pot' }, { id: 'thienhang', outcome: 'effect', what: 'bonus' }] });
    a('bday', 'Thẻ Sinh nhật', 'Rút Sinh nhật: tiền nhận từ cả bàn được cộng thêm 50%.', 'run', { run: h => { bday(h); toCh(h); }, expect: { id: 'thienhang', outcome: 'effect' } });
    a('twice', 'Lần hai trong cùng vòng', 'Rút thêm lần nữa trong cùng một vòng: không được cộng thêm.', 'run', { run: ph(h => { bday(h); toCh(h); }, h => { bday(h); toCh(h); }), expect: { id: 'thienhang', outcome: 'effect', times: 1 } });
    a('new-lap', 'Vòng mới', 'Qua Bắt Đầu là vòng mới: thẻ được cộng thêm lần nữa, và lương qua Bắt Đầu cũng được cộng thêm.', 'run', { run: ph(h => { bday(h); toCh(h); }, h => { bday(h); startPass(h); }), expect: [{ id: 'thienhang', outcome: 'effect', what: 'bonus', times: 2 }, { id: 'thienhang', outcome: 'effect', what: 'start', times: 1 }] });
    const salary = h => h.roll(h.me, h.N - 2, 1, 2); // crosses Bắt Đầu and ends on square 1 (a city): no card
    a('salary', 'Chỉ có lương', 'Qua Bắt Đầu mà không rút thẻ nào: ngân hàng vẫn cộng thêm vào lương.', 'run', { run: salary, expect: { id: 'thienhang', outcome: 'effect', what: 'start', times: 1 }, expectNot: { what: 'bonus' } });
    a('salary-each-lap', 'Mỗi lần nhận lương', 'Lương cộng thêm ở mọi lần qua Bắt Đầu, không bị giới hạn một lần mỗi vòng như thẻ.', 'run', { run: ph(salary, salary), expect: { id: 'thienhang', outcome: 'effect', what: 'start', times: 2 } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có phần cộng thêm.', 'run', { setup: h => h.seal(h.me), run: h => { bday(h); toCh(h); }, expect: { id: 'thienhang', outcome: 'blocked', what: 'locked' }, expectNot: { id: 'thienhang', outcome: 'effect' } });
  }
  {
    const a = skill('hoathach', 'Chủ động: ngân hàng trả bạn 12% tiền khởi đầu, lúc sắp tung xúc xắc hoặc khi đang nợ.');
    a('roll', 'Trước khi tung', 'Dùng khi tiền vẫn khỏe: ngân hàng trả ngay 12% tiền khởi đầu.', 'use', { setup: h => h.cash(h.me, 1500), expect: { id: 'hoathach', outcome: 'use' } });
    a('debt', 'Khi đang nợ', 'Đang nợ phí: dùng để có thêm tiền; khoản nợ không đổi, bạn vẫn phải tự trả. Dùng xong nút biến mất.', 'use', { keepUses: true,
      setup: h => { h.fitDebt('under', 20); h.land(h.me, h.fg[0]); h.memo.debt = h.G.debt.amt; }, expect: { id: 'hoathach', outcome: 'use' }, check: h => h.G.step === 'debt' && h.G.debt.amt === h.memo.debt });
    a('twice', 'Dùng lần hai', 'Vừa dùng xong chưa hồi lại: không có nút.', 'run', { keepUses: true, why: MS.used, run: ph(h => h.use('hoathach'), h => { if (h.usable('hoathach')) h.use('hoathach'); }), expect: { id: 'hoathach', outcome: 'use', times: 1 }, check: h => !h.usable('hoathach') });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút.', 'limit', { setup: h => h.seal(h.me), why: MS.sealed });
    a('not-turn', 'Chưa tới lượt', 'Không phải lượt bạn: không có nút.', 'limit', { setup: h => h.turnOf(h.P), why: MS.turn });
  }
  {
    const a = skill('sucdia', 'Chủ động, thay lần tung: đi thẳng 1 đến 4 ô, không tung xúc xắc.');
    a('three', 'Đi 3 ô', 'Chọn 3 ô: quân đi thẳng 3 ô và xử lý ô mới như bình thường.', 'use', { pick: { opt: 3 }, expect: { id: 'sucdia', outcome: 'use' } });
    a('salary', 'Đi ngang Bắt Đầu', 'Đứng sát Bắt Đầu, đi 4 ô: vẫn nhận lương khi qua Bắt Đầu.', 'use', { setup: h => h.at(h.me, h.N - 2), pick: { opt: 4 }, expect: [{ id: 'sucdia', outcome: 'use' }, { k: 'move', passGo: true }] });
    a('trap-cut', 'Vướng bẫy', 'Có bẫy Địa Võng của đối thủ trên đường đi: bị cắt đường, dừng tại ô có bẫy.', 'use', {
      fragile: true, setup: h => { h.skills(h.P, ['diavong']); h.own(h.mg[0], h.P, 1); h.place('diavong', { by: h.P, square: h.mg[0] }); h.at(h.me, h.back(h.mg[0], 2)); h.queue('skill', [0]); }, pick: { opt: 4 }, expect: [{ id: 'sucdia', outcome: 'use' }, { id: 'diavong', outcome: 'effect' }] });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút.', 'limit', { setup: h => h.seal(h.me), why: MS.sealed });
    a('used', 'Hết lượt dùng', 'Tình huống: bạn vừa dùng hết lượt dùng của Đi Đường Tắt; lượt sau nút không hiện nữa.', 'run', { keepUses: true, why: MS.used, run: ph(h => h.use('sucdia', { opt: 2 }), h => h.turnOf(h.me)), expect: { id: 'sucdia', outcome: 'use', times: 1 }, check: h => !h.usable('sucdia') });
  }
  {
    const a = skill('thoikhong', 'Chủ động: sau khi tung xúc xắc, tung lại cả hai viên (hồi lại sau 7 vòng, từ vòng 20 sau 4 vòng; không dùng được trong Côn Đảo).');
    const R = h => h.throw(h.me, 1, 3);
    a('reroll', 'Tung lại', 'Xúc xắc đã ra, chạm kỹ năng để tung lại cả hai viên.', 'dice', { run: R, expect: { id: 'thoikhong', outcome: 'use' } });
    a('once-lap', 'Chưa hồi lại', 'Dùng rồi, lần tung kế (chưa đủ 7 vòng) chưa hồi lại: không mở bước xúc xắc.', 'run', { keepUses: true, why: MS.used, run: ph(R, h => h.use('thoikhong'), h => h.turnOf(h.me), R), expect: { id: 'thoikhong', outcome: 'use', times: 1 }, check: h => h.G.step !== 'dice' });
    a('jail', 'Trong Côn Đảo', 'Đang ở Côn Đảo, tung ra đôi: không dùng được Đổi Vận, nên không mở bước xúc xắc.', 'run', { setup: h => h.jail(h.me), run: h => h.throw(h.me, 3, 3), expectNot: { id: 'thoikhong' }, check: h => h.G.step !== 'dice' });
    a('then-thienco', 'Kết hợp Thần Xúc Xắc', 'Có cả Đổi Vận và Thần Xúc Xắc: tung lại rồi chỉnh ±1.', 'run', { setup: h => h.skills(h.me, ['thoikhong', 'thienco']), run: ph(R, h => h.use('thoikhong'), h => h.use('thienco', { opt: 1 })), expect: [{ id: 'thoikhong', outcome: 'use' }, { id: 'thienco', outcome: 'use' }] });
  }
  {
    const a = skill('thienco', 'Chủ động: sau khi tung xúc xắc, cộng hoặc trừ 1 vào tổng bước đi (tối thiểu đi 1 ô; dùng xong, vài vòng sau mới dùng lại được).');
    const R = h => h.throw(h.me, 1, 3);
    a('plus', '+1', 'Xúc xắc đã ra, chọn +1: đi nhiều hơn một ô.', 'dice', { run: R, pick: { opt: 1 }, expect: { id: 'thienco', outcome: 'use' } });
    a('minus', '−1', 'Chọn −1: đi ít hơn một ô.', 'dice', { run: R, pick: { opt: -1 }, expect: { id: 'thienco', outcome: 'use' } });
    a('min-move', 'Không dưới 1 ô', 'Tung hai con 1 (tổng 2), chọn −1: vẫn đi tối thiểu 1 ô.', 'dice', { run: h => h.throw(h.me, 1, 1), pick: { opt: -1 }, expect: { id: 'thienco', outcome: 'use' } });
    a('triple', 'Đôi thứ ba', 'Tung đôi lần thứ ba liên tiếp là vào đảo, không có bước đi: không dùng được Thần Xúc Xắc.', 'run', { setup: h => { h.G.doubles = 2; h.G.again = true; }, run: h => h.throw(h.me, 3, 3), expectNot: { id: 'thienco' }, check: h => h.G.step !== 'dice' });
    a('used', 'Hết lượt dùng', 'Vừa dùng xong chưa hồi lại: lần hai không mở bước xúc xắc.', 'run', { keepUses: true, why: MS.used, run: ph(R, h => h.use('thienco', { opt: 1 }), h => h.turnOf(h.me), R), expect: { id: 'thienco', outcome: 'use', times: 1 }, check: h => h.G.step !== 'dice' });
  }
  {
    const a = skill('dihinh', 'Chủ động, thay lần tung: đổi chỗ với một đối thủ, bạn xử lý ô mới như vừa đi tới (dùng xong, vài vòng sau mới dùng lại được).');
    a('swap', 'Đổi chỗ', 'Chạm kỹ năng rồi thẻ đối thủ: hai quân bay đổi chỗ.', 'use', { expect: [{ id: 'dihinh', outcome: 'use' }, { k: 'move', fly: true }] });
    a('mirror', 'Đối thủ có Phản Đòn', 'Đối thủ có gương: kỹ năng bị phản lại, không ai đổi chỗ, lần tung vẫn mất.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'dihinh', outcome: 'use', reflected: true } });
    a('shield', 'Đối thủ có khiên', 'Đối thủ có khiên Song Long: bị chặn, không ai đổi chỗ.', 'use', { setup: h => h.shield(h.P), expect: { id: 'dihinh', outcome: 'use', blocked: 'shield' } });
    a('no-target', 'Không có mục tiêu hợp lệ', 'Mọi đối thủ đều ở Côn Đảo: không có ai để đổi chỗ, không có nút.', 'limit', { setup: h => { for (const f of h.foes) h.jail(f); }, why: MS.idle });
    a('team', 'Team: không nhắm đồng đội', 'Trong Team Mode chỉ đổi chỗ được với đối thủ, không phải đồng đội.', 'use', { team: true, expect: { id: 'dihinh', outcome: 'use' }, check: h => h.legal('dihinh').every(x => x.target !== h.mate) });
  }
  {
    const a = skill('phongtoa', 'Chủ động: đối thủ không được mua đất, xây, nâng cấp, mua lại hay hack trong cả lượt kế tiếp của họ (dùng xong, vài vòng sau mới dùng lại được).');
    const X = freeCity, aimX = aim(X, 2, 3, keepFree);
    a('use', 'Khoá một đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ.', 'use', { expect: { id: 'phongtoa', outcome: 'use' } });
    a('watch', 'Xem đối thủ không đầu tư được', 'Khoá xong, tới lượt đối thủ: họ bước vào đất trống nhưng không được mua; khoá hết ở lượt sau, họ đầu tư lại được.', 'run', {
      fragile: true, run: [h => h.use('phongtoa'), endMe, aimX, toMe, endMe, aimX, toMe],
      expect: [{ id: 'phongtoa', outcome: 'use' }, { id: 'phongtoa', outcome: 'effect', what: 'lock' }, { id: 'phongtoa', outcome: 'end', what: 'lock' }],
      check: (h, st, ps) => !ps[2].some(s => s.k === 'build' && s.s === h.P) && !ps[2].some(s => s.k === 'buyTour' && s.s === h.P) });
    a('mirror', 'Bị Phản Đòn', 'Đối thủ có gương: khoá quay lại bạn, bạn bị khoá lượt sau.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'phongtoa', outcome: 'use', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không khoá được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'phongtoa', outcome: 'use', blocked: 'shield' } });
    a('sealed-foe', 'Khoá người đang bị phong ấn', 'Đối thủ đã bị phong ấn kỹ năng vẫn bị khoá đầu tư.', 'use', { setup: h => h.seal(h.P), expect: { id: 'phongtoa', outcome: 'use' } });
    a('frozen-foe', 'Khoá người đang bị đóng băng', 'Đối thủ đang bị đóng băng (mất lượt) vẫn nhận khoá; khoá bắt đầu tính từ lượt họ chơi.', 'use', { setup: h => h.place('dinhthan', { by: h.me, on: h.P }), expect: { id: 'phongtoa', outcome: 'use' } });
    a('team', 'Team: không nhắm đồng đội', 'Trong Team Mode chỉ khoá được đối thủ.', 'use', { team: true, expect: { id: 'phongtoa', outcome: 'use' }, check: h => h.legal('phongtoa').every(x => x.target !== h.mate) });
  }
  {
    const a = skill('dieuthu', 'Chủ động: lấy một thẻ bài đang giữ của đối thủ (dùng xong, vài vòng sau mới dùng lại được; thẻ Chẵn/Lẻ tối đa 3).');
    const stock = h => Object.assign(h.G.pl[h.P].hold, { free: 2, half: 1, shield: 1, jail: 1, parity: 2 });
    a('steal', 'Lấy một thẻ', 'Chạm kỹ năng rồi thẻ đối thủ đang giữ bài: bạn lấy một thẻ của họ.', 'use', { setup: stock, expect: { id: 'dieuthu', outcome: 'use' }, check: h => Object.values(h.G.pl[h.me].hold).reduce((x, y) => x + y, 0) > 0 });
    a('mirror', 'Đối thủ có Phản Đòn', 'Bị phản lại: đối thủ lấy một thẻ ngẫu nhiên của bạn.', 'use', { setup: h => { stock(h); h.mirror(h.P); Object.assign(h.G.pl[h.me].hold, { free: 1, half: 1 }); }, expect: { id: 'dieuthu', outcome: 'use', reflected: true } });
    a('shield', 'Đối thủ có khiên', 'Khiên chặn: không lấy được thẻ nào.', 'use', { setup: h => { stock(h); h.shield(h.P); }, expect: { id: 'dieuthu', outcome: 'use', blocked: 'shield' } });
    a('no-cards', 'Đối thủ không có thẻ', 'Không ai đang giữ thẻ: không có nút.', 'limit', { setup: h => { for (const f of h.foes) Object.assign(h.G.pl[f].hold, { free: 0, half: 0, shield: 0, jail: 0, parity: 0 }); }, why: MS.idle });
    a('parity-cap', 'Thẻ Chẵn/Lẻ đã đầy', 'Bạn đã giữ đủ 3 thẻ Chẵn/Lẻ và đối thủ chỉ có thẻ Chẵn/Lẻ: không lấy được.', 'limit', { setup: h => { for (const f of h.foes) Object.assign(h.G.pl[f].hold, { free: 0, half: 0, shield: 0, jail: 0, parity: 2 }); h.G.pl[h.me].hold.parity = 3; }, why: MS.idle });
  }
  {
    const a = skill('tauhoa', 'Chủ động: lần trả phí tham quan kế tiếp của đối thủ bị nhân 1,2 (dùng xong, vài vòng sau mới dùng lại được).');
    const X = h => h.mg[0];
    a('use', 'Đánh dấu đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ.', 'use', { expect: { id: 'tauhoa', outcome: 'use' } });
    a('watch', 'Xem phí cao hơn', 'Sau khi đánh dấu, đối thủ bước vào đất của bạn và trả phí tăng 20%.', 'run', {
      fragile: true, setup: h => h.own(h.mg[0], h.me, 3), run: [h => h.use('tauhoa'), endMe, aim(X, 3, 4, h => h.own(h.mg[0], h.me, 3)), toMe], expect: [{ id: 'tauhoa', outcome: 'use' }, { id: 'tauhoa', outcome: 'effect', what: 'rentUp' }, { k: 'pay', s: 'P' }] });
    a('mirror', 'Đối thủ có Phản Đòn', 'Gương chỉ phản kỹ năng tấn công đơn lẻ: Tăng Giá Thuê không bị phản, dấu vẫn lên đối thủ.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'tauhoa', outcome: 'use' }, expectNot: { id: 'tauhoa', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không đánh dấu được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'tauhoa', outcome: 'use', blocked: 'shield' } });
  }
  {
    const a = skill('tietlo', 'Chủ động: lần nhận lương kế tiếp của đối thủ (khi qua Bắt Đầu) bị cắt một nửa, phần đó chuyển cho bạn (dùng xong, vài vòng sau mới dùng lại được).');
    const X = h => 2; // not used: the foe is placed by absolute position below
    const pass = { passed: 'P', before: h => { if (h.G.turn === h.P && h.G.step === 'roll') { h.at(h.P, h.N - 3); h.queue('dice', [1, 5]); } } };
    a('use', 'Đánh dấu đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ.', 'use', { expect: { id: 'tietlo', outcome: 'use' } });
    a('watch', 'Xem lương bị cắt', 'Đối thủ qua Bắt Đầu ở lượt kế: lương bị cắt một nửa, phần cắt chuyển cho bạn.', 'run', { fragile: true, run: [h => h.use('tietlo'), endMe, pass, toMe], expect: [{ id: 'tietlo', outcome: 'use' }, { id: 'tietlo', outcome: 'effect' }] });
    a('mirror', 'Bị Phản Đòn', 'Đối thủ có gương: lương của bạn bị cắt thay.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'tietlo', outcome: 'use', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không cắt được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'tietlo', outcome: 'use', blocked: 'shield' } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút.', 'limit', { setup: h => h.seal(h.me), why: MS.sealed });
  }
  {
    const a = skill('diavong', 'Chủ động: đặt bẫy trên một ô đất của bạn; đối thủ đi ngang bị cắt đường với xác suất 35%, bẫy hết sau một vòng của bạn.');
    const T0 = h => h.mg[0];
    const trapWalk = { passed: 'P', before: h => { if (h.G.turn === h.P && h.G.step === 'roll') { h.at(h.P, h.back(T0(h), 3)); h.queue('dice', [1, 5]); h.queue('skill', [0]); h.own(T0(h), h.me, 1); } } };
    a('place', 'Đặt bẫy', 'Chạm kỹ năng rồi một ô đất đang sáng: bẫy được đặt.', 'use', { setup: h => h.own(h.mg[1], h.me, 1), expect: { id: 'diavong', outcome: 'use' } });
    a('fires', 'Đối thủ vướng bẫy', 'Sau khi đặt bẫy, đối thủ đi ngang ô đó và bị cắt đường, dừng tại ô có bẫy.', 'run', { fragile: true, run: [h => h.use('diavong', { i: T0(h) }), quiet, endToFoe, trapWalk, toMe], expect: [{ id: 'diavong', outcome: 'use' }, { id: 'diavong', outcome: 'effect', what: 'trap' }] });
    a('stop-on', 'Dừng đúng ô có bẫy', 'Dừng đúng ô có bẫy thì bẫy không bật (chỉ đi ngang mới bị).', 'run', { fragile: true, setup: h => h.place('diavong', { by: h.me, square: T0(h) }), run: h => { h.queue('skill', [0]); h.rollTo(h.P, T0(h), 3, 4); }, expectNot: { id: 'diavong' } });
    a('own', 'Bạn đi ngang bẫy của mình', 'Bẫy không hại chủ: bạn đi ngang thoải mái.', 'run', { fragile: true, setup: h => { h.place('diavong', { by: h.me, square: T0(h) }); h.at(h.me, h.back(T0(h), 3)); }, run: h => { h.queue('skill', [0]); h.roll(h.me, h.back(T0(h), 3), 2, 4); }, expectNot: { id: 'diavong' } });
    a('expires', 'Bẫy hết hạn', 'Bạn đi hết một vòng quanh bàn: bẫy tự biến mất.', 'run', { run: [h => h.use('diavong', { i: T0(h) }), h => startPass(h)], expect: [{ id: 'diavong', outcome: 'use' }, { id: 'diavong', outcome: 'end', what: 'trap' }] });
  }
  {
    const a = skill('dinhthan', 'Chủ động: đối thủ bị bỏ cả lượt kế tiếp của họ (không đi, không hành động, vẫn giữ vé và nghĩa vụ). Dùng xong, vài vòng sau mới dùng lại được.');
    const walk = aim(freeCity, 2, 3, keepFree);
    a('use', 'Đóng băng một đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ.', 'use', { expect: { id: 'dinhthan', outcome: 'use' } });
    a('watch', 'Xem mất lượt rồi chơi lại', 'Tới lượt đối thủ bị bỏ qua (không đi); lượt sau họ đi lại bình thường.', 'run', {
      fragile: true, run: [h => h.use('dinhthan'), endMe, walk, endMe, walk, toMe], expect: [{ id: 'dinhthan', outcome: 'effect', what: 'frozen', times: 1 }],
      check: (h, st, ps) => !ps[2].some(s => s.k === 'dice' && s.s === h.P) && ps.slice(3).flat().some(s => s.k === 'dice' && s.s === h.P) });
    a('mirror', 'Bị Phản Đòn', 'Đối thủ có gương: bạn bị đóng băng thay.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'dinhthan', outcome: 'use', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không đóng băng được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'dinhthan', outcome: 'use', blocked: 'shield' } });
    a('jailed-foe-poor', 'Đối thủ nghèo ở Côn Đảo', 'Đối thủ ở Côn Đảo mà hết tiền (không nhiều hơn phí ra đảo) thì được bảo vệ: không có nút.', 'limit', { setup: h => { for (const f of h.foes) { h.jail(f); h.cash(f, 0); } }, why: MS.idle });
    a('jailed-foe-rich', 'Đối thủ giàu ở Côn Đảo', 'Đối thủ ở Côn Đảo mà còn nhiều tiền hơn phí ra đảo vẫn bị nhắm được.', 'use', { setup: h => { h.jail(h.P); h.cash(h.P, h.T.JAIL_FEE + 1); }, expect: { id: 'dinhthan', outcome: 'use' } });
  }
  {
    const a = skill('dieukhien', 'Chủ động: ở lượt tung kế tiếp của đối thủ, máy tung xúc xắc ngẫu nhiên thay họ (họ không chọn được lực tung). Dùng xong, vài vòng sau mới dùng lại được.');
    a('use', 'Điều khiển một đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ: thẻ họ có dấu Điều Khiển.', 'use', { expect: { id: 'dieukhien', outcome: 'use' } });
    a('watch', 'Xem server tung thay', 'Tới lượt đối thủ: ổ khóa hiện cạnh xúc xắc, server tung thay họ; tung xong dấu Điều Khiển biến mất.', 'run', {
      fragile: true, run: [h => h.use('dieukhien'), endMe, aim(freeCity, 2, 3, keepFree), toMe], expect: [{ id: 'dieukhien', outcome: 'use' }, { id: 'dieukhien', outcome: 'effect', what: 'server-roll', times: 1 }, { id: 'dieukhien', outcome: 'end', what: 'ctrl' }] });
    a('mirror', 'Bị Phản Đòn', 'Đối thủ có gương: bạn bị điều khiển thay (từ lượt tung kế tiếp của bạn).', 'use', { setup: h => h.mirror(h.P), expect: { id: 'dieukhien', outcome: 'use', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không điều khiển được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'dieukhien', outcome: 'use', blocked: 'shield' } });
    a('jailed-foe-poor', 'Đối thủ nghèo ở Côn Đảo', 'Đối thủ ở Côn Đảo mà hết tiền (không nhiều hơn phí ra đảo) thì được bảo vệ: không có nút.', 'limit', { setup: h => { for (const f of h.foes) { h.jail(f); h.cash(f, 0); } }, why: MS.idle });
    a('jailed-foe-rich', 'Đối thủ giàu ở Côn Đảo', 'Đối thủ ở Côn Đảo mà còn nhiều tiền hơn phí ra đảo vẫn bị nhắm được.', 'use', { setup: h => { h.jail(h.P); h.cash(h.P, h.T.JAIL_FEE + 1); }, expect: { id: 'dieukhien', outcome: 'use' } });
  }
  {
    const a = skill('phongan', 'Chủ động: kỹ năng của đối thủ bị phong ấn tới khi họ qua Bắt Đầu hoặc sau 4 vòng bàn (dùng xong, vài vòng sau mới dùng lại được).');
    a('use', 'Phong ấn một đối thủ', 'Chạm kỹ năng rồi thẻ đối thủ: kỹ năng của họ chuyển mờ.', 'use', { setup: h => h.skills(h.P, ['phongtoa', 'tietlo']), expect: { id: 'phongan', outcome: 'use' } });
    a('refused', 'Đối thủ bị từ chối', 'Đối thủ bị phong ấn thử dùng kỹ năng: engine từ chối, không có gì xảy ra; hết phong ấn khi qua Bắt Đầu thì dùng lại được.', 'run', {
      fragile: true, setup: h => h.skills(h.P, ['phongtoa']), run: [h => h.use('phongan'), h => { h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: h.me }); }, h => { h.roll(h.P, h.N - 3, 2, 4); }, h => h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: h.me })],
      expect: [{ id: 'phongan', outcome: 'use' }, { id: 'phongan', outcome: 'end', what: 'seal' }, { id: 'phongtoa', outcome: 'use', s: 'P', times: 1 }], check: (h, st, ps) => ps[1].length === 0 });
    a('mirror', 'Bị Phản Đòn', 'Đối thủ có gương: bạn bị phong ấn thay.', 'use', { setup: h => h.mirror(h.P), expect: { id: 'phongan', outcome: 'use', reflected: true } });
    a('shield', 'Bị khiên chặn', 'Đối thủ có khiên: không phong ấn được.', 'use', { setup: h => h.shield(h.P), expect: { id: 'phongan', outcome: 'use', blocked: 'shield' } });
    a('already', 'Đối thủ đã bị phong ấn', 'Mục tiêu đã mang phong ấn thì không phong ấn thêm: không có nút.', 'limit', { setup: h => { for (const f of h.foes) h.seal(f); }, why: MS.idle });
  }
  {
    const a = skill('cankhon', 'Chủ động: dựng gương phản đòn, kỹ năng nhắm vào bạn bị quay lại người dùng (chặn một đòn, vài vòng sau mới dựng lại được).');
    const atk = h => { h.skills(h.P, ['phongtoa']); h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: h.me }); };
    a('use', 'Dựng gương', 'Chạm kỹ năng: bạn có gương phản đòn.', 'use', { expect: { id: 'cankhon', outcome: 'use' } });
    a('reflect', 'Phản lại tấn công', 'Sau khi dựng gương, đối thủ nhắm kỹ năng vào bạn: bị phản lại.', 'run', { run: [h => h.use('cankhon'), atk], expect: [{ id: 'cankhon', outcome: 'use' }, { id: 'phongtoa', outcome: 'use', reflected: true }] });
    a('once', 'Chỉ chặn một lần', 'Gương chỉ phản một đòn: đòn thứ hai trúng bạn.', 'run', { run: [h => h.use('cankhon'), atk, h => { h.G.skills.pl[h.P].used = {}; delete h.G.skills.pl[h.P].rc; h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: h.me }); }], expect: [{ id: 'phongtoa', outcome: 'use', reflected: true, times: 1 }, { id: 'phongtoa', outcome: 'use', times: 2 }] });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không có nút.', 'limit', { setup: h => h.seal(h.me), why: MS.sealed });
  }
  {
    const a = skill('cuucung', 'Chủ động: làm nóng một ô đất của bạn; đối thủ đầu tiên dừng ở ô đó trả thêm 50% phí (vé và giảm giá chỉ còn nửa tác dụng), rồi ô nguội đi; dùng lại thì ô nóng chuyển sang ô mới.');
    const X = h => h.mg[0];
    const walk = aim(X, 3, 4, h => { h.G.pl[h.P].hold.free = 1; h.richRent(X(h), h.me, h.P, 150); });
    a('place', 'Làm nóng ô', 'Chạm kỹ năng rồi một ô đất đang sáng.', 'use', { setup: h => h.own(h.mg[1], h.me, 1), expect: { id: 'cuucung', outcome: 'use' } });
    a('ward', 'Khách có vé vẫn trả thêm', 'Đối thủ giữ vé miễn phí dừng ở ô nóng: vé chỉ giảm nửa phí đã tăng.', 'run', { fragile: true, setup: h => h.richRent(X(h), h.me, h.P, 150), run: [h => h.use('cuucung', { i: X(h) }), quiet, endToFoe, walk, toMe], expect: [{ id: 'cuucung', outcome: 'use' }, { id: 'cuucung', outcome: 'effect', what: 'hot' }, { k: 'pay' }] });
    a('no-ticket', 'Khách không có vé', 'Khách không có vé: trả phí tăng thêm 50%.', 'run', { fragile: true, setup: h => h.richRent(X(h), h.me, h.P, 150), run: [h => h.use('cuucung', { i: X(h) }), quiet, endToFoe, aim(X, 3, 4, h => h.richRent(X(h), h.me, h.P, 150)), toMe], expect: { k: 'pay' } });
    a('expires', 'Ô nguội sau khách', 'Sau khi một đối thủ dừng ở ô, ô nguội đi.', 'run', { fragile: true, setup: h => h.richRent(X(h), h.me, h.P, 150), run: [h => h.use('cuucung', { i: X(h) }), quiet, endToFoe, walk, toMe], expect: [{ id: 'cuucung', outcome: 'use' }, { id: 'cuucung', outcome: 'end', what: 'hot', why: 'used' }] });
    const again = h => { const sp = h.G.skills.pl[h.me]; sp.used = {}; delete sp.rc; h.turnOf(h.me); };
    a('ally', 'Đồng đội dừng ở ô nóng (Team)', 'Đồng đội của bạn dừng ở ô nóng: không ai trả phí, ô vẫn nóng.', 'run', { fragile: true, team: true, setup: h => h.own(X(h), h.me, 2), run: [h => h.use('cuucung', { i: X(h) }), h => h.rollTo(h.mate, X(h), 3, 4)], expect: { id: 'cuucung', outcome: 'use' }, expectNot: [{ id: 'cuucung', outcome: 'effect' }, { id: 'cuucung', outcome: 'end' }] });
    a('moved', 'Dùng lại: ô nóng đổi chỗ', 'Dùng Sốt Đất lần nữa ở ô khác: ô cũ nguội, ô mới nóng lên.', 'run', { setup: h => { h.own(h.mg[0], h.me, 1); h.own(h.mg[1], h.me, 1); }, run: [h => h.use('cuucung', { i: h.mg[0] }), h => { again(h); h.use('cuucung', { i: h.mg[1] }); }], expect: [{ id: 'cuucung', outcome: 'use', times: 2 }, { id: 'cuucung', outcome: 'end', what: 'hot', why: 'moved' }] });
    a('mortgage', 'Thế chấp ô nóng', 'Bạn thế chấp ô đang nóng: ô nguội ngay.', 'run', { setup: h => { h.own(X(h), h.me, 5); h.G.mortOn = true; }, run: [h => h.use('cuucung', { i: X(h) }), h => { h.turnOf(h.me); h.ctl.doMortgage(h.me, X(h)); }], expect: [{ id: 'cuucung', outcome: 'use' }, { id: 'cuucung', outcome: 'end', what: 'hot', why: 'mortgage' }] });
  }
  {
    const a = skill('tamlinh', 'Bị động, Team: khi bạn thu phí tham quan, đồng đội của bạn nhận thêm 5% số phí đó từ ngân hàng.');
    const seeRent = h => h.richRent(h.mg[0], h.me, h.P, 400);
    a('share', 'Đồng đội nhận phần', 'Đối thủ trả phí cho bạn: đồng đội nhận thêm 5%.', 'run', { team: true, setup: seeRent, run: h => h.rollTo(h.P, h.mg[0], 3, 4), expect: { id: 'tamlinh', outcome: 'effect', what: 'share' } });
    a('small', 'Phí quá nhỏ', 'Phí nhỏ đến mức 5% làm tròn về 0: không có phần chia.', 'run', { team: true, setup: h => h.own(h.hg[0], h.me, 1), run: h => h.rollTo(h.P, h.hg[0], 3, 4), expectNot: { id: 'tamlinh' } });
    a('bank-pays', 'Ngân hàng trả phần chia', 'Phần 5% do ngân hàng trả: người trả phí chỉ mất đúng số phí, không mất thêm.', 'run', { team: true, setup: h => { seeRent(h); h.memo.cash = h.G.pl[h.P].cash; h.memo.rent = h.rent(h.mg[0], h.P); }, run: h => h.rollTo(h.P, h.mg[0], 3, 4),
      expect: { id: 'tamlinh', outcome: 'effect', what: 'share' }, check: h => h.G.pl[h.P].cash === h.memo.cash - h.memo.rent });
    a('mate-pays', 'Đồng đội trả phí', 'Đối thủ trả phí cho đồng đội (không phải cho bạn): Chia Lộc chỉ tính khi chính bạn thu phí, nên không chia.', 'run', { team: true, setup: h => h.richRent(h.mg[0], h.mate, h.P, 400), run: h => h.rollTo(h.P, h.mg[0], 3, 4), expectNot: { id: 'tamlinh' } });
    a('solo', 'Chơi một mình', 'Không phải Team Mode: không có đồng đội nên không có gì xảy ra.', 'run', { team: false, setup: seeRent, run: h => h.rollTo(h.P, h.mg[0], 3, 4), expectNot: { id: 'tamlinh' } });
    a('sealed', 'Bị Khóa Kỹ Năng', 'Bị Khóa Kỹ Năng: không chia.', 'run', { team: true, setup: h => { seeRent(h); h.seal(h.me); }, run: h => h.rollTo(h.P, h.mg[0], 3, 4), expect: { id: 'tamlinh', outcome: 'blocked', what: 'locked' }, expectNot: { id: 'tamlinh', outcome: 'effect' } });
  }
  {
    const a = skill('songlong', 'Chủ động, Team: bạn và đồng đội mỗi người có một khiên, chặn một kỹ năng tấn công nhắm vào (dùng xong, vài vòng sau mới dùng lại được).');
    const atk = (who) => h => { h.skills(h.P, ['phongtoa']); h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: who(h) }); };
    a('use', 'Dựng khiên', 'Chạm kỹ năng: bạn và đồng đội cùng có khiên.', 'use', { team: true, expect: { id: 'songlong', outcome: 'use' } });
    a('mate', 'Khiên chặn đòn vào đồng đội', 'Đối thủ nhắm kỹ năng vào đồng đội và bị khiên chặn.', 'run', { team: true, run: [h => h.use('songlong'), atk(h => h.mate)], expect: { id: 'phongtoa', outcome: 'use', blocked: 'shield' } });
    a('me', 'Khiên chặn đòn vào bạn', 'Đối thủ nhắm vào bạn: khiên của bạn chặn.', 'run', { team: true, run: [h => h.use('songlong'), atk(h => h.me)], expect: { id: 'phongtoa', outcome: 'use', blocked: 'shield' } });
    a('once', 'Khiên dùng một lần', 'Đòn thứ hai vào cùng người không còn khiên: trúng.', 'run', { team: true, run: [h => h.use('songlong'), atk(h => h.me), h => { h.G.skills.pl[h.P].used = {}; delete h.G.skills.pl[h.P].rc; h.G.skills.pl[h.P].fx = []; h.foeUse(h.P, { t: 'skill', id: 'phongtoa', target: h.me }); }], expect: [{ id: 'phongtoa', outcome: 'use', blocked: 'shield', times: 1 }, { id: 'phongtoa', outcome: 'use', times: 2 }] });
    a('both', 'Hai người cùng có khiên', 'Dùng xong, cả bạn và đồng đội đều mang khiên; nút chuyển sang đã dùng.', 'run', { team: true, run: h => h.use('songlong'), expect: { id: 'songlong', outcome: 'use' },
      check: h => [h.me, h.mate].every(x => h.G.skills.pl[x].fx.some(f => f.id === 'shield')) && !h.usable('songlong') });
    a('foe-shield', 'Khiên chặn cả Hoán Đổi', 'Đối thủ có Hoán Đổi nhắm vào đồng đội: khiên chặn, hai quân không đổi chỗ.', 'run', { team: true, run: [h => h.use('songlong'), h => { h.skills(h.P, ['dihinh']); h.foeUse(h.P, { t: 'skill', id: 'dihinh', target: h.mate }); }], expect: { id: 'dihinh', outcome: 'use', blocked: 'shield' } });
    a('solo', 'Chơi một mình', 'Không có đồng đội: không có nút ngoài Team Mode.', 'limit', { team: false, why: MS.idle });
  }
  {
    const a = skill('dongsinh', 'Bị động, Team: khi đồng đội thiếu tiền trả nợ, bạn chuyển giúp tối đa 10% tiền khởi đầu, đồng đội nhận 75% số đó (làm tròn xuống $10).');
    const setup = (cashMate, min) => h => { h.cash(h.mate, cashMate); h.richRent(h.fg[0], h.P, h.mate, min); };
    a('aid', 'Chuyển tiền giúp', 'Đồng đội thiếu tiền trả phí: bạn chuyển giúp, đồng đội trả được.', 'run', { team: true, setup: setup(30, 200), run: h => h.rollTo(h.mate, h.fg[0], 3, 4), expect: { id: 'dongsinh', outcome: 'effect', what: 'aid' } });
    a('capped', 'Giúp tối đa 10% tiền khởi đầu', 'Đồng đội thiếu nhiều hơn mức trần: bạn chỉ chuyển tối đa 10% tiền khởi đầu (đồng đội nhận 75%), phần còn lại thành nợ.', 'run', { team: true, setup: h => { h.cash(h.mate, 0); h.richRent(h.fg[0], h.P, h.mate, 700); }, run: h => h.rollTo(h.mate, h.fg[0], 3, 4), expect: [{ id: 'dongsinh', outcome: 'effect' }, { k: 'debt' }] });
    a('poor-me', 'Bạn cũng gần hết tiền', 'Bạn chỉ còn ít tiền: chỉ chuyển được đúng số bạn có.', 'run', { team: true, setup: h => { setup(30, 200)(h); h.cash(h.me, 50); }, run: h => h.rollTo(h.mate, h.fg[0], 3, 4), expect: { id: 'dongsinh', outcome: 'effect' } });
    a('debtor-me', 'Bạn là người được giúp', 'Đồng đội có Viện Trợ: bạn thiếu tiền trả phí, đồng đội chuyển giúp rồi khoản nợ còn lại hiện đúng số bạn phải trả.', 'run', { team: true,
      setup: h => { h.skills(h.mate, ['dongsinh']); h.cash(h.me, 0); h.richRent(h.fg[0], h.P, h.me, 700); }, run: h => h.rollTo(h.me, h.fg[0], 3, 4), expect: [{ id: 'dongsinh', outcome: 'effect' }, { k: 'debt' }]});
    a('cap-10', 'Trần 10% tiền khởi đầu', 'Đồng đội có thừa tiền nhưng chỉ chuyển tối đa 10% tiền khởi đầu; đồng đội nhận 75% số đó.', 'run', { team: true, setup: h => { h.cash(h.mate, 0); h.cash(h.me, 4000); h.richRent(h.fg[0], h.P, h.mate, 700); h.memo.me = 4000; },
      run: h => h.rollTo(h.mate, h.fg[0], 3, 4), expect: { id: 'dongsinh', outcome: 'effect', what: 'aid' }, check: h => { const d = h.memo.me - h.G.pl[h.me].cash; return d > 0 && d <= h.S.v0 * 0.1; } });
    a('solo', 'Chơi một mình', 'Không có đồng đội: không ai giúp.', 'run', { team: false, setup: h => { h.cash(h.foes[1], 30); h.richRent(h.fg[0], h.P, h.foes[1], 200); }, run: h => h.rollTo(h.foes[1], h.fg[0], 3, 4), expectNot: { id: 'dongsinh' } });
    a('twice', 'Chưa hồi lại', 'Đồng đội nợ lần hai ngay sau đó: bạn chưa giúp được nữa.', 'run', { team: true, setup: setup(30, 200), run: ph(h => h.rollTo(h.mate, h.fg[0], 3, 4), h => { h.turnOf(h.mate); h.G.step = 'roll'; h.cash(h.mate, 30); h.rollTo(h.mate, h.fg[0], 3, 4); }), expect: { id: 'dongsinh', outcome: 'effect', times: 1 } });
  }
  {
    const a = skill('tamhuu', 'Chủ động, Team, thay lần tung: bay tới ô đang đứng của đồng đội, xử lý ô đó như vừa đi tới (dùng xong, vài vòng sau mới dùng lại được).');
    a('jump', 'Bay tới đồng đội', 'Chạm kỹ năng rồi thẻ đồng đội: quân bay tới ô của đồng đội.', 'use', { team: true, setup: h => { h.free(h.ug[0]); h.at(h.mate, h.ug[0]); }, expect: [{ id: 'tamhuu', outcome: 'use' }, { k: 'move', fly: true }] });
    a('mate-land', 'Ô đất của đồng đội', 'Đồng đội đứng trên đất của chính họ: bay tới không mất phí.', 'use', { team: true, setup: h => { h.own(h.ug[0], h.mate, 2); h.at(h.mate, h.ug[0]); }, expect: [{ id: 'tamhuu', outcome: 'use' }, { k: 'norent' }], expectNot: { k: 'pay' } });
    a('mate-jailed', 'Đồng đội ở Côn Đảo', 'Đồng đội đang ở Côn Đảo: không bay tới được, không có nút.', 'limit', { team: true, setup: h => h.jail(h.mate), why: MS.idle });
    a('same-square', 'Cùng một ô', 'Đồng đội đang đứng cùng ô với bạn: không cần bay, không có nút.', 'limit', { team: true, setup: h => h.at(h.mate, h.G.pl[h.me].pos), why: MS.idle });
    a('solo', 'Chơi một mình', 'Không có đồng đội: không có nút.', 'limit', { team: false, why: MS.idle });
  }

  const IDS = Object.keys(SC);
  const flat = a => [].concat(a === undefined ? [] : a);

  // ── building and running a scenario ──
  // build(env, id, opts): a fresh offline game prepared for scenario opts.key (default: the first) of skill `id` (null = a blank board).
  // env = { T, K, ctl, rng? } (T = the engine, K = TycoonSkills, ctl = a controller of T); opts = { key, primary: seat of the foe to aim at }
  function build(env, id, opts) {
    opts = opts || {};
    const { T, K } = env, def = id ? SC[id] : null;
    if (id && !def) throw new Error('sandbox: unknown skill ' + id);
    const sc = def ? (def.list.find(x => x.key === opts.key) || def.list[0]) : null;
    const team = !!(sc && (sc.team !== undefined ? sc.team : K.REGISTRY.byId[id].teamOnly));
    const rng = env.rng || makeRng();
    T.setRng(rng);
    const seats = Array.from({ length: T.NS }, (_, k) => (k < 4 ? (k === ME ? { type: 'human', name: 'Bạn', me: true, char: CHARS[0], skills: null } : { type: 'bot', name: null, char: CHARS[k], skills: null }) : null));
    const G = T.freshGame(seats, 0, 'base', { skills: { picks: 'none' }, noEv: true, mortOn: false, aucOn: false, loanOn: false, mode: team ? 'team' : 'solo' });
    env.ctl.setG(G);
    const h = makeHelpers(env, G, rng, opts.primary);
    h.base();
    if (sc) { G.skills.pl[ME].ids = [id]; if (sc.setup) sc.setup(h); if (!sc.keepUses) resetUses(G); }
    return { G, h, sc, id, team, key: sc && sc.key };
  }
  // unlimited uses: every counter of every seat back to zero (limits per match / recharge / lap / group, the recharge clocks and the once-per-turn flag)
  function resetUses(G) { if (G.skills) for (const P of G.skills.pl) if (P) { P.used = {}; delete P.rc; P.lapUsed = {}; P.groups = {}; P.rollSkill = false; } }

  // the phases of a scenario: functions of h (a phase that makes no commit is silent) and loop objects { passed, before } (computer turns played by the real engine)
  function phasesOf(sc) {
    if (!sc) return [];
    if (sc.mode === 'use') return [h => h.use(sc.skill, sc.pick)];
    if (sc.mode === 'dice') return flat(sc.run).concat([h => h.use(sc.skill, sc.pick)]);
    if (sc.mode === 'run') return flat(sc.run);
    return [];
  }
  // a loop: the computers play (ctl.botAct) one action per step() until the turn of seat `passed` is over ('P' = the aimed foe, 'me' = until it is my turn)
  function makeLoop(h, lp) {
    const G = h.G, seat = lp.passed === 'P' ? h.P : lp.passed === 'me' ? h.me : lp.passed;
    let seen = false, n = 0;
    return {
      done() {
        if (G.phase !== 'play' || n >= (lp.cap || 80)) return true;
        if (seat === h.me) return G.turn === h.me;
        if (G.turn === seat) seen = true; else if (seen) return true;
        return G.turn === h.me && !seen;
      },
      step() { n++; if (lp.before) lp.before(h); h.ctl.botAct(G.turn); },
    };
  }
  // the one-turn fast forward used by the "Chạy lượt tiếp theo" button: the computer whose turn it is plays until the turn passes
  const NEXT_TURN = { passed: 'turn' };
  function makeNextTurn(h) {
    const G = h.G, seat = G.turn; let n = 0;
    return { done: () => G.phase !== 'play' || G.turn !== seat || G.turn === h.me || n >= 80, step() { n++; h.ctl.botAct(G.turn); } };
  }

  // ── judging: expect / expectNot against the steps a scenario produced ──
  const FIELDS = ['id', 'outcome', 'what', 'waived', 'on', 'blocked', 'reflected', 's', 'why', 'passGo', 'fly', 'n'];
  function matches(st, e, h) {
    if (st.k !== (e.k || 'skill')) return false;
    for (const f of FIELDS) if (e[f] !== undefined) { const v = e[f] === 'P' ? h.P : e[f]; if (st[f] !== v) return false; }
    return true;
  }
  function judge(h, sc, steps) {
    const bad = [];
    for (const e of flat(sc.expect)) { const n = steps.filter(s => matches(s, e, h)).length; if (e.times !== undefined ? n !== e.times : n < 1) bad.push('expected ' + JSON.stringify(e) + ' x' + (e.times === undefined ? '>=1' : e.times) + ', got ' + n); }
    for (const e of flat(sc.expectNot)) { const n = steps.filter(s => matches(s, e, h)).length; if (n) bad.push('unexpected ' + JSON.stringify(e) + ' x' + n); }
    return bad;
  }
  // Node (and tests): run the whole scenario synchronously on `env` (env.log = the committed events) and judge it. Returns { steps, phaseSteps, bad }
  function execute(env, b) {
    const { h, sc } = b, log = env.log, phaseSteps = [], bad = [];
    const n0 = log.length;
    if (sc.mode === 'limit') {
      if (h.usable(sc.skill)) bad.push('the skill must not be usable');
      return { steps: [], phaseSteps, bad };
    }
    for (const p of phasesOf(sc)) {
      const from = log.length;
      if (typeof p === 'function') p(h); else { const lp = makeLoop(h, p); while (!lp.done()) lp.step(); }
      phaseSteps.push(log.slice(from).flatMap(e => e.steps));
    }
    const steps = log.slice(n0).flatMap(e => e.steps);
    bad.push(...judge(h, sc, steps));
    if (sc.check && !sc.check(h, steps, phaseSteps)) bad.push('check() failed');
    return { steps, phaseSteps, bad };
  }

  const api = { SCENARIOS: SC, IDS, ME, build, resetUses, makeRng, CHARS, phasesOf, makeLoop, makeNextTurn, judge, matches, execute };
  if (typeof window === 'undefined' || typeof document === 'undefined') return api;
  return Object.assign(api, browserPart());

  // ═══════════════════════════ page part (browser only) ═══════════════════════════
  function browserPart() {
    // The page's top-level let / const / function names (G, ctl, show, store, ...) are visible here by name: this file is a classic script of the same page.
    const W = window, $ = id => document.getElementById(id);
    const st = { on: false, id: null, key: null, primary: null, sc: null, built: null, speed: 1, auto: true, log: [], steps: [], lastEv: null, lastBase: null, nlog: 0, listOpen: true, logOpen: false, min: false, group: 0, q: '', autoT: 0, running: false, seq: 0 };
    const origST = W.setTimeout, origAnim = Element.prototype.animate;
    const idle = fn => { const f = () => { if (typeof busy === 'function' && busy()) origST.call(W, f, 80); else fn(); }; f(); };
    const env = () => ({ T: SKE, K: TycoonSkills, ctl, rng: st.built ? st.built.h.rng : undefined });
    const keep = ['k', 'id', 'outcome', 'what', 'waived', 'on', 'blocked', 'reflected', 's', 'why', 'passGo', 'fly', 'n', 'amt'];

    // cut the game off from everything persistent or networked (see DEVELOPMENT.md, "Skill sandbox")
    function isolate() {
      store.set = () => {};                                   // saved game, settings, names: nothing is written
      W.gtag = function () {};                                // analytics events
      W.WebSocket = function () { throw new Error('sandbox: offline'); };
      for (const n of ['onlineMenu', 'joinOnline', 'openLobby', 'leaveOnline', 'hostRestart']) if (typeof W[n] === 'function') W[n] = () => {};
      W.newLocalGame = () => rebuild();                       // "Chơi lại" on the result sheet
      W.resumeLocal = () => {};
      W.afkArm = () => { try { afkAt = 0; } catch (e) {} };   // no AFK takeover while the owner watches an animation
      const css = document.createElement('style');
      css.textContent = '#bOnline,#bInvite,#bLeave,#bNew{display:none!important}';
      document.head.appendChild(css);
      for (const id of ['settingsSheet', 'setupSheet', 'lobbySheet']) if ($(id)) $(id).hidden = true;
    }

    // playback speed: the page animates with sleep() timers and Web Animations; scaling both keeps them in step. The wrappers exist only while the speed is not 1x (1x puts the
    // originals back). Loops with fixed constants in requestAnimationFrame (plane, bus) and CSS transitions are not scaled; every timer >= 20 ms is, also toasts.
    function setSpeed(v) {
      st.speed = v;
      if (v === 1) { W.setTimeout = origST; Element.prototype.animate = origAnim; }
      else {
        W.setTimeout = function (fn, ms, ...a) { return origST.call(W, fn, typeof ms === 'number' && ms >= 20 ? ms / v : ms, ...a); };
        Element.prototype.animate = function (kf, o) { if (o) o = typeof o === 'number' ? o / v : Object.assign({}, o, { duration: (o.duration || 0) / v, delay: (o.delay || 0) / v }); return origAnim.call(this, kf, o); };
      }
      renderBar();
    }

    // every commit of the controller passes through show(): keep the steps for the log, the verdict and the replay, keep the computers idle
    function hookShow() {
      const orig = W.show;
      W.show = function (ng, ev) {
        const base = typeof shownSnap !== 'undefined' ? shownSnap : null;
        if (ev && Array.isArray(ev.steps) && ev.steps.length && !st.replaying) { st.lastEv = ev; st.lastBase = base; record(ev); }
        const r = orig.apply(this, arguments);
        origST.call(W, () => { try { ctl.stop(); } catch (e) {} }, 0); // drive() runs right after onCommit: cancel the computer's / AFK timers it just armed
        if (ev && ev.type === 'turn' && !st.running) afterCommit();
        return r;
      };
    }
    function record(ev) {
      for (const s of ev.steps) {
        const e = {}; for (const f of keep) if (s[f] !== undefined) e[f] = s[f];
        if (s.money) e.money = JSON.stringify(s.money);
        st.log.push(e); st.steps.push(e); st.nlog++;
      }
      if (st.log.length > 60) st.log = st.log.slice(-60);
      const rp = $('sbxReplay'); if (rp) rp.disabled = false;
      renderLog();
    }
    const verdict = from => (st.built && st.sc ? judge(st.built.h, st.sc, st.steps.slice(from || 0)) : ['no scenario']); // the steps logged since the scenario was built (from = an index to skip)

    // after the animation of a commit: counters back to zero (unlimited uses); when the skill is no longer usable the scenario is rebuilt after a short pause
    function afterCommit() {
      if (!st.built) return;
      clearTimeout(st.autoT);
      idle(() => {
        if (!st.built || st.running) return;
        if (!(st.sc && st.sc.keepUses)) resetUses(G);
        try { skBarKey = ''; paint(); } catch (e) {}
        if (!st.auto || !st.id || !st.sc || st.sc.mode !== 'use' && st.sc.mode !== 'dice') return; // run / limit scenarios keep their aftermath until "Dùng lại" / the next trigger
        const my = st.seq; // a rebuild / another scenario in between cancels this one (the idle() retry loop below cannot be cleared by clearTimeout)
        st.autoT = origST.call(W, () => idle(() => { if (my === st.seq && !usable()) rebuild(true); }), 1200 / (st.speed || 1));
      });
    }
    // can the owner use the skill again right now, as prepared?
    function usable() {
      const sc = st.sc;
      if (!sc || !G || G.phase !== 'play' || G.turn !== ME) return false;
      if (sc.mode === 'dice') return G.step === 'roll' || (G.step === 'dice' && SKE.legalActions(G, ME).some(a => a.t === 'skill' && a.id === st.id));
      if (sc.mode === 'use') return (G.step === 'roll' || G.step === 'debt') && SKE.legalActions(G, ME).some(a => a.t === 'skill' && a.id === st.id);
      return false;
    }

    function rebuild(fromAuto) {
      ctl.stop(); clearTimeout(st.autoT); st.seq++; st.running = false;
      const b = build(env(), st.id, { key: st.key, primary: st.primary });
      st.built = b; st.sc = b.sc; st.primary = b.h.P; st.steps = [];
      animTok++; animating = false; pending = false; skSel = null;
      G = b.G; ctl.setG(G);
      shownSnap = null; statusEv = ''; skBarKey = '';
      show(G, { type: 'start', steps: [] });
      if (typeof toast === 'function' && fromAuto) toast('Đã dựng lại tình huống', 1200);
      renderBar();
    }

    // run a phase list: a function = silent or one commit, a loop object = the computers play; each commit is awaited (animation) before the next phase
    function runPhases(h, list, done) {
      const my = st.seq; let i = 0, lp = null;
      st.running = true;
      const next = () => idle(() => {
        if (my !== st.seq) return; // the scenario was rebuilt meanwhile
        try {
          if (lp) { if (lp.done()) lp = null; else { lp.step(); return next(); } }
          if (i >= list.length) { st.running = false; if (!(st.sc && st.sc.keepUses)) resetUses(G); try { skBarKey = ''; paint(); } catch (e) {} renderBar(); if (done) done(); return; }
          const p = list[i++];
          if (typeof p === 'function') p(h); else lp = typeof p === 'function' ? null : (p === NEXT_TURN ? makeNextTurn(h) : makeLoop(h, p));
          next();
        } catch (e) { st.running = false; console.error(e); if (typeof toast === 'function') toast('Sandbox: ' + e.message, 4000); renderBar(); }
      });
      next();
    }
    // the owner presses "Kích hoạt tình huống": rebuild fresh, then the phases of the scenario
    function trigger() {
      const sc = st.sc; if (!sc || sc.mode === 'use' || sc.mode === 'limit') return;
      idle(() => { rebuild(); runPhases(st.built.h, phasesOf(sc).slice(0, sc.mode === 'dice' ? -1 : undefined)); });
    }
    // "Chạy lượt tiếp theo": the computer whose turn it is plays its turn (real engine, one action at a time)
    function nextTurn() {
      idle(() => { if (!st.built || G.turn === ME || G.phase !== 'play') { if (typeof toast === 'function') toast('Đang tới lượt bạn', 1500); return; } runPhases(st.built.h, [NEXT_TURN]); });
    }
    function replay() {
      if (!st.lastEv || !G) return;
      idle(() => { st.replaying = true; shownSnap = st.lastBase; try { show(G, st.lastEv); } finally { st.replaying = false; } });
    }

    // ── panel ──
    const GROUPS = () => [1, 2, 3, 4, 5, 6].map(g => (SKI.groups().find(x => x.g === g) || { g, color: '#888', name: 'Nhóm ' + g }));
    function css() {
      const s = document.createElement('style');
      s.textContent = `
#sbx{position:fixed;z-index:30;left:calc(50% + (var(--sal) - var(--sar)) / 2);transform:translateX(-50%);bottom:calc(4px + var(--sab));width:min(840px,calc(100vw - 440px - var(--sal) - var(--sar)));font:600 12px/1.3 system-ui,sans-serif;color:#e8eef7;background:rgba(15,23,42,.94);border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:6px 8px;box-shadow:0 6px 24px rgba(0,0,0,.45);display:flex;gap:10px;align-items:flex-start}
#sbx.cover{visibility:hidden}
#sbx .sbx-l{flex:0 1 250px;display:flex;flex-direction:column;gap:3px;min-width:0} #sbx .sbx-r{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
#sbx button,#sbx select,#sbx input,#sbxList button{font:inherit;color:inherit}
#sbx .sbx-row,#sbxList .sbx-row{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#sbx .sbx-b,#sbxList .sbx-b{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);border-radius:8px;padding:3px 8px;cursor:pointer;min-height:26px;white-space:nowrap}
#sbx .sbx-b:hover{background:rgba(255,255,255,.2)} #sbx .sbx-b.on{background:#2563eb;border-color:#93c5fd} #sbx .sbx-b.pri{background:#16a34a;border-color:#86efac} #sbx .sbx-b[disabled]{opacity:.4;cursor:default}
#sbx .sbx-hint{font-weight:500;color:#cbd5e1} #sbx .sbx-t{font-weight:800;display:flex;gap:6px;align-items:center}
#sbx .sbx-s{display:none} #sbx.min .sbx-det{display:none}
@media (max-width:1100px){#sbx{width:min(840px,calc(100vw - 12px));bottom:4px}}
#sbxList{position:fixed;z-index:31;right:calc(6px + var(--sar));top:calc(6px + var(--sat));bottom:calc(6px + var(--sab));width:min(340px,calc(100vw - 12px));background:rgba(15,23,42,.97);border:1px solid rgba(255,255,255,.22);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;font:600 12px/1.3 system-ui,sans-serif;color:#e8eef7;box-shadow:0 8px 30px rgba(0,0,0,.5)}
#sbxList[hidden],#sbx[hidden]{display:none}
#sbxList input[type=search]{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);border-radius:8px;padding:5px 8px;color:inherit}
#sbxItems{overflow:auto;display:flex;flex-direction:column;gap:3px;min-height:0;flex:1}
.sbx-it{display:flex;gap:8px;align-items:center;background:rgba(255,255,255,.06);border:1px solid transparent;border-radius:9px;padding:3px 6px;cursor:pointer;text-align:left;min-height:36px;color:#e8eef7;font:inherit}
.sbx-it:hover{background:rgba(255,255,255,.14)} .sbx-it.sel{border-color:#93c5fd;background:rgba(59,130,246,.25)} .sbx-it small{color:#94a3b8;font-weight:500}
.sbx-it .ic{flex:none;width:28px;height:28px;display:grid;place-items:center}
.sbx-sub{display:none;flex-direction:column;gap:2px;margin:0 0 4px 22px} .sbx-sub.open{display:flex}
.sbx-sc{text-align:left;background:rgba(255,255,255,.05);border:1px solid transparent;border-radius:8px;padding:3px 7px;cursor:pointer;color:#e8eef7;font:inherit}
.sbx-sc:hover{background:rgba(255,255,255,.14)} .sbx-sc.sel{border-color:#86efac;background:rgba(22,163,74,.22)} .sbx-sc small{display:block;color:#a8b3c4;font-weight:500}
.sbx-sc i{font-style:normal;font-size:10px;background:rgba(255,255,255,.14);border-radius:6px;padding:0 5px;margin-left:4px;color:#cbd5e1}
.sbx-leg{display:flex;flex-wrap:wrap;gap:4px} .sbx-leg button{display:flex;gap:4px;align-items:center;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);border-radius:999px;padding:2px 8px 2px 4px;cursor:pointer;font:inherit;color:inherit}
.sbx-leg button.on{background:rgba(59,130,246,.35);border-color:#93c5fd} .sbx-leg i{width:12px;height:12px;border-radius:50%;display:inline-block;border:1px solid rgba(255,255,255,.7)}
#sbxLog{max-height:90px;overflow:auto;font:500 11px/1.35 ui-monospace,monospace;background:rgba(0,0,0,.3);border-radius:8px;padding:4px 6px;white-space:pre}`;
      document.head.appendChild(s);
    }
    const mk = (tag, cls, text, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (parent) parent.appendChild(e); return e; };
    const kindTag = id => { const d = SKREG.byId[id]; return d.teamOnly ? 'Đồng đội' : d.kind === 'passive' ? 'Bị động' : 'Chủ động'; };
    const MODE_TAG = { use: 'dùng', dice: 'xúc xắc', run: 'tình huống', limit: 'không có nút' };
    function buildPanel() {
      css();
      const bar = mk('div', '', '', document.body); bar.id = 'sbx'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Sandbox kỹ năng');
      const list = mk('div', '', '', document.body); list.id = 'sbxList'; list.setAttribute('role', 'dialog'); list.setAttribute('aria-label', 'Danh sách kỹ năng');
      list.innerHTML = '<div class="sbx-row" style="justify-content:space-between"><b>🧪 Thử kỹ năng (25)</b><span class="sbx-row" style="gap:6px"><button class="sbx-b" id="sbxExit" title="Thoát sandbox (tải lại trang)">Thoát</button><button class="sbx-b" id="sbxClose" aria-label="Đóng danh sách">✕</button></span></div>' +
        '<input type="search" id="sbxQ" placeholder="Tìm kỹ năng..." aria-label="Tìm kỹ năng"><div class="sbx-leg" id="sbxLeg"></div><div id="sbxItems"></div>';
      $('sbxQ').oninput = e => { st.q = e.target.value.trim().toLowerCase(); renderList(); };
      $('sbxClose').onclick = () => { st.listOpen = false; renderBar(); };
      $('sbxExit').onclick = exit;
      renderList(); renderBar();
    }
    const exit = () => { location.href = location.pathname + location.search.replace(/([?&])sandbox=1(&|$)/, (m, a, b) => (b ? a : '')).replace(/[?&]$/, ''); };
    function renderList() {
      const leg = $('sbxLeg'); leg.innerHTML = '';
      const all = mk('button', st.group === 0 ? 'on' : '', 'Tất cả', leg); all.type = 'button'; all.onclick = () => { st.group = 0; renderList(); };
      for (const g of GROUPS()) { const b = mk('button', st.group === g.g ? 'on' : '', '', leg); b.type = 'button'; b.title = g.meaning || g.name; b.innerHTML = `<i style="background:${g.color}"></i>${g.name}`; b.onclick = () => { st.group = st.group === g.g ? 0 : g.g; renderList(); }; }
      const box = $('sbxItems'); box.innerHTML = '';
      for (const d of SKREG.list) {
        if (st.group && d.group !== st.group) continue;
        const def = SC[d.id]; if (!def) continue;
        if (st.q && !(d.nameVi.toLowerCase().includes(st.q) || d.id.includes(st.q) || String(d.num) === st.q || def.list.some(x => x.title.toLowerCase().includes(st.q)))) continue;
        const b = mk('button', 'sbx-it' + (st.id === d.id ? ' sel' : ''), '', box); b.type = 'button'; b.dataset.skill = d.id; b.style.setProperty('--sc', SKI.color(d.id));
        b.innerHTML = `<span class="ic">${SKI.svg(d.id, { size: 28 })}</span><span><b>${d.num}. ${d.nameVi}</b><br><small>${kindTag(d.id)} · ${def.list.length} tình huống</small></span>`;
        b.onclick = () => select(d.id);
        const sub = mk('div', 'sbx-sub' + (st.id === d.id ? ' open' : ''), '', box); sub.dataset.skill = d.id;
        for (const sc of def.list) {
          const c = mk('button', 'sbx-sc' + (st.id === d.id && st.key === sc.key ? ' sel' : ''), '', sub); c.type = 'button'; c.dataset.skill = d.id; c.dataset.key = sc.key;
          const t = mk('span', '', sc.title, c); mk('i', '', MODE_TAG[sc.mode] + (sc.team ? ' · Team' : ''), t); mk('small', '', sc.see, c);
          c.onclick = () => select(d.id, sc.key);
        }
      }
    }
    // a button with a full and a short label (the short one on phones: the full one stays in the title and the aria-label)
    function lbtn(parent, id, full, short, fn, cls) {
      const b = mk('button', 'sbx-b' + (cls ? ' ' + cls : ''), '', parent); b.type = 'button'; if (id) b.id = id; b.title = full; b.setAttribute('aria-label', full); b.onclick = fn;
      mk('span', 'sbx-f', full, b); mk('span', 'sbx-s', short, b); return b;
    }
    function renderBar() {
      const bar = $('sbx'); if (!bar) return;
      $('sbxList').hidden = !st.listOpen;
      bar.innerHTML = ''; bar.classList.toggle('min', st.min);
      const sc = st.sc, d = st.id ? SKREG.byId[st.id] : null;
      const L = mk('div', 'sbx-l', '', bar), R = mk('div', 'sbx-r', '', bar);
      const t = mk('div', 'sbx-t', '', L); t.id = 'sbxTitle';
      t.innerHTML = d ? `<span style="display:inline-flex">${SKI.svg(d.id, { size: 22 })}</span>${d.nameVi}` : '🧪 Sandbox kỹ năng';
      const r1 = mk('div', 'sbx-row', '', R);
      lbtn(r1, 'sbxOpenList', 'Danh sách kỹ năng', '☰', () => { st.listOpen = true; renderBar(); });
      lbtn(r1, 'sbxExitBar', 'Thoát sandbox', '✕', exit).querySelector('.sbx-f').textContent = '✕ Thoát';
      if (!d) { mk('div', 'sbx-hint sbx-det', 'Chọn một kỹ năng trong danh sách để dựng tình huống thử.', L); return; }
      mk('div', 'sbx-hint sbx-det', sc.title + ': ' + sc.see, L).id = 'sbxHint';
      if (sc.mode === 'run' || sc.mode === 'dice') { const b = lbtn(r1, 'sbxTrigger', 'Kích hoạt tình huống', '⚡', trigger, 'pri'); b.querySelector('.sbx-f').textContent = '⚡ Kích hoạt tình huống'; b.title = sc.title; b.disabled = st.running; }
      lbtn(r1, 'sbxAgain', 'Dùng lại', '↻', () => idle(() => rebuild())).querySelector('.sbx-f').textContent = '↻ Dùng lại';
      lbtn(r1, 'sbxReset', 'Đặt lại', '⟲', () => idle(() => rebuild())).querySelector('.sbx-f').textContent = '⟲ Đặt lại';
      const nt = lbtn(r1, 'sbxNext', 'Chạy lượt tiếp theo', '⏭', nextTurn); nt.querySelector('.sbx-f').textContent = '⏭ Chạy lượt tiếp theo';
      const rp = lbtn(r1, 'sbxReplay', 'Phát lại bước vừa rồi', '▶', replay); rp.querySelector('.sbx-f').textContent = '▶ Phát lại bước vừa rồi'; rp.disabled = !st.lastEv;
      const mn = mk('button', 'sbx-b', st.min ? '▴' : '▾', r1); mn.type = 'button'; mn.id = 'sbxMin'; mn.title = st.min ? 'Mở rộng' : 'Thu gọn'; mn.setAttribute('aria-label', mn.title); mn.onclick = () => { st.min = !st.min; renderBar(); };
      const r2 = mk('div', 'sbx-row sbx-det', '', R);
      for (const v of [0.5, 1, 2]) { const b = mk('button', 'sbx-b' + (st.speed === v ? ' on' : ''), v === 1 ? '1x' : v === 0.5 ? 'Chậm 0.5x' : 'Nhanh 2x', r2); b.type = 'button'; b.dataset.speed = v; b.onclick = () => setSpeed(v); }
      const h = st.built && st.built.h;
      if (h && h.foes.length > 1) {
        const sel = mk('select', 'sbx-b', '', r2); sel.id = 'sbxTarget'; sel.setAttribute('aria-label', 'Đối thủ mục tiêu');
        for (const f of h.foes) { const o = mk('option', '', 'Mục tiêu: ' + (G.seats[f] && G.seats[f].name || 'Máy ' + f) + ' (#' + f + ')', sel); o.value = f; if (f === st.primary) o.selected = true; }
        sel.onchange = () => { st.primary = +sel.value; idle(() => rebuild()); };
      }
      const au = mk('label', 'sbx-row', '', r2); const cb = mk('input', '', '', au); cb.type = 'checkbox'; cb.checked = st.auto; cb.id = 'sbxAuto'; cb.onchange = () => { st.auto = cb.checked; }; mk('span', '', 'Tự dựng lại', au);
      const lg = mk('button', 'sbx-b' + (st.logOpen ? ' on' : ''), 'Nhật ký', r2); lg.type = 'button'; lg.id = 'sbxLogBtn'; lg.onclick = () => { st.logOpen = !st.logOpen; renderBar(); };
      if (st.logOpen) { const l = mk('div', 'sbx-det', '', R); l.id = 'sbxLog'; renderLog(); }
    }
    function renderLog() {
      const l = $('sbxLog'); if (!l) return;
      l.textContent = st.log.slice(-14).map(e => `${e.k}${e.id ? ' ' + e.id : ''}${e.outcome ? ' ' + e.outcome : ''}${e.what ? ' ' + e.what : ''}${e.s !== undefined ? ' #' + e.s : ''}${e.on !== undefined ? '→#' + e.on : ''}${e.blocked ? ' chặn:' + e.blocked : ''}${e.reflected ? ' phản' : ''}${e.money ? ' $' + e.money : e.amt !== undefined ? ' $' + e.amt : ''}`).join('\n') || '(chưa có bước nào)';
      l.scrollTop = l.scrollHeight;
    }
    function select(id, key) {
      st.id = id; st.key = key || SC[id].list[0].key; st.sc = SC[id].list.find(x => x.key === st.key); st.primary = null; st.lastEv = null; st.log = []; if (key) st.listOpen = false; // choosing a skill keeps the list open (to pick a scenario); choosing a scenario closes it
      idle(() => { rebuild(); renderList(); const sel = document.querySelector('.sbx-sc.sel'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' }); });
    }
    // the bar never sits on the option buttons / the "Đi tiếp" button of #actions (portrait tablets and phones): while it would, it is hidden
    function guard() {
      const bar = $('sbx'); if (!bar) return;
      bar.classList.remove('cover');
      const r = bar.getBoundingClientRect();
      for (const e of document.querySelectorAll('#actions button, #actions .sk-opts')) { const q = e.getBoundingClientRect(); if (q.width && q.height && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) { bar.classList.add('cover'); return; } }
    }

    function open(o) {
      if (st.on) { st.listOpen = true; renderBar(); return true; }
      if (typeof net !== 'undefined' && net.on) { if (typeof toast === 'function') toast('Thoát phòng online trước khi mở sandbox', 3000); return false; }
      if (!SKREG || !SKE.skillPicksOk) return false;
      st.on = true; W.__sandboxOn = true;
      st.min = innerHeight < 520 || innerWidth < 900;
      isolate(); hookShow(); buildPanel();
      st.built = null; st.id = null; st.sc = null;
      const b = build(env(), null, {}); st.built = b;
      ctl.stop(); animTok++; animating = false; pending = false; G = b.G; ctl.setG(G); shownSnap = null; statusEv = ''; skSel = null; show(G, { type: 'start', steps: [] });
      origST.call(W, function tick() { guard(); origST.call(W, tick, 250); }, 250);
      if (o && o.skill && SC[o.skill]) select(o.skill);
      return true;
    }
    return { open, select, trigger, rebuild: () => rebuild(), replay, nextTurn, setSpeed, state: st, usable, verdict, isOpen: () => st.on };
  }
});
