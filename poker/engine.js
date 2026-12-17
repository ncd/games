// Luật Xì Tố (Texas Hold'em) dùng chung: trang web (chơi với máy) và máy chủ (engines/poker.js).
// Không đụng DOM. Mọi hàm nhận G (toàn bộ trạng thái, kể cả cỗ bài và tẩy) làm tham số.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PokerCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Lá bài là số nguyên c = số * 4 + chất (số 2..14 với A = 14; chất 0 ♠, 1 ♣, 2 ♦, 3 ♥).
const NSEAT = 6;
const RL = r => (r <= 10 ? String(r) : 'JQKA'[r - 11]);
const rk = c => c >> 2, su = c => c & 3;
const ANIMALS = ['Hổ', 'Cáo', 'Gấu Trúc', 'Ếch', 'Khỉ', 'Thỏ'];
const DECK = []; for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) DECK.push(r * 4 + s);
const START_OPTS = [500, 1000, 2000, 5000], BLIND_OPTS = [10, 20, 50, 100];
const TURN_MS = 15000; // có bật đồng hồ: mỗi lượt 15 giây, hết giờ tự úp bài
const fmt = n => Number(n || 0).toLocaleString('vi-VN');
const cryptoObj = (typeof globalThis !== 'undefined' && globalThis.crypto) || require('crypto').webcrypto;
const rnd = n => cryptoObj.getRandomValues(new Uint32Array(1))[0] % n;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// điểm của đúng 5 lá: [loại, các số so lần lượt]. Loại 8 thùng phá sảnh … 0 mậu thầu
function evalFive(cs) {
  const rs = cs.map(rk).sort((a, b) => b - a), cnt = {};
  for (const r of rs) cnt[r] = (cnt[r] || 0) + 1;
  const groups = Object.keys(cnt).map(r => [+r, cnt[r]]).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranks = groups.map(g => g[0]), flush = cs.every(c => su(c) === su(cs[0]));
  let top = 0;
  if (groups.length === 5) {
    if (rs[0] - rs[4] === 4) top = rs[0];
    else if (rs[0] === 14 && rs[1] === 5) top = 5; // A-2-3-4-5
  }
  if (top && flush) return [8, top];
  if (groups[0][1] === 4) return [7, ...ranks];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, ...ranks];
  if (flush) return [5, ...rs];
  if (top) return [4, top];
  if (groups[0][1] === 3) return [3, ...ranks];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, ...ranks];
  if (groups[0][1] === 2) return [1, ...ranks];
  return [0, ...rs];
}
function cmpKey(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; }
  return 0;
}
// 5 lá đẹp nhất trong 5–7 lá
function best(cs) {
  let key = null, cards = null;
  const tryHand = h => { const k = evalFive(h); if (!key || cmpKey(k, key) > 0) { key = k; cards = h; } };
  const n = cs.length;
  if (n === 5) tryHand(cs);
  else if (n === 6) for (let i = 0; i < 6; i++) tryHand(cs.filter((_, j) => j !== i));
  else for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) tryHand(cs.filter((_, k) => k !== i && k !== j));
  return { key, cards };
}
function keyName(k) {
  switch (k[0]) {
    case 0: return 'Mậu thầu ' + RL(k[1]);
    case 1: return 'Đôi ' + RL(k[1]);
    case 2: return 'Thú ' + RL(k[1]) + '–' + RL(k[2]);
    case 3: return 'Sám cô ' + RL(k[1]);
    case 4: return 'Sảnh đến ' + RL(k[1]);
    case 5: return 'Thùng';
    case 6: return 'Cù lũ';
    case 7: return 'Tứ quý ' + RL(k[1]);
    default: return k[1] === 14 ? 'Thùng phá sảnh lớn' : 'Thùng phá sảnh';
  }
}
// tên bài của mình giữa ván: chưa có lá chung thì gọi tên hai lá tẩy
function holeName(hole, board) {
  if (board.length >= 3) return keyName(best(hole.concat(board)).key);
  const [a, b] = hole.slice().sort((x, y) => y - x);
  if (rk(a) === rk(b)) return 'Đôi ' + RL(rk(a));
  return RL(rk(a)) + '–' + RL(rk(b)) + (su(a) === su(b) ? ' đồng chất' : '');
}
// chia tiền bàn thành tụ chính và tụ phụ khi có người tất tay
function buildPots(H) {
  const t = H.total.slice(), pots = [];
  while (t.some(v => v > 0)) {
    const live = [];
    for (let s = 0; s < NSEAT; s++) if (t[s] > 0 && H.cards[s] && !H.folded[s]) live.push(s);
    if (!live.length) { if (pots.length) pots[pots.length - 1].amt += t.reduce((a, b) => a + b, 0); break; }
    const m = Math.min(...live.map(s => t[s]));
    let amt = 0;
    for (let s = 0; s < NSEAT; s++) { const x = Math.min(t[s], m); amt += x; t[s] -= x; }
    pots.push({ amt, elig: live });
  }
  return pots;
}

// ── máy đánh: ước lượng khả năng thắng bằng cách chia thử ngẫu nhiên phần bài chưa biết ──
function equity(H, s, sims = 140) {
  const mine = H.cards[s].map(x => x.c), board = H.board.slice();
  const nOpp = [...Array(NSEAT).keys()].filter(p => p !== s && H.cards[p] && !H.folded[p]).length;
  if (!nOpp) return 1;
  const known = new Set(mine.concat(board)), pool = DECK.filter(c => !known.has(c));
  let wins = 0;
  for (let i = 0; i < sims; i++) {
    let k = 0;
    const draw = () => { const j = k + Math.floor(Math.random() * (pool.length - k)); [pool[k], pool[j]] = [pool[j], pool[k]]; return pool[k++]; };
    const b = board.slice(); while (b.length < 5) b.push(draw());
    const mk = best(mine.concat(b)).key;
    let score = 1;
    for (let o = 0; o < nOpp && score > 0; o++) {
      const d = cmpKey(best([draw(), draw()].concat(b)).key, mk);
      if (d > 0) score = 0; else if (d === 0) score = Math.min(score, 0.5);
    }
    wins += score;
  }
  return wins / sims;
}
function botDecide(G, s) {
  const H = G.hand, eq = equity(H, s), owe = H.curBet - H.bet[s], stack = G.chips[s];
  const pot = H.total.reduce((a, b) => a + b, 0), unit = Math.max(1, G.cfg.blind / 2), r = Math.random();
  const opp = [...Array(NSEAT).keys()].filter(p => p !== s && H.cards[p] && !H.folded[p]);
  const rivals = opp.filter(p => G.chips[p] > 0);
  // ngưỡng tính theo phần "chia đều" 1/(số người + 1): càng đông người càng dễ tố
  const fair = 1 / (opp.length + 1), good = fair + (1 - fair) * 0.35, great = fair + (1 - fair) * 0.62;
  const canRaise = stack > owe && rivals.length > 0 && H.raises < 4;
  const raise = frac => {
    const add = Math.max(H.minRaise, Math.round(pot * frac / unit) * unit);
    const to = Math.min(H.curBet + add, H.bet[s] + stack);
    return to > H.curBet ? { a: 'raise', to } : { a: 'call' };
  };
  if (owe === 0) {
    if (canRaise && (eq > great || (eq > good && r < 0.45) || r < 0.07)) return raise(eq > great ? 0.8 : 0.5);
    return { a: 'check' };
  }
  const odds = owe / (pot + owe);
  if (canRaise && eq > great && r < 0.6) return raise(eq > great + 0.1 ? 1 : 0.6);
  if (eq >= odds + 0.04 || (owe <= G.cfg.blind && eq > fair * 0.8) || r < 0.03) return { a: 'call' };
  return { a: 'fold' };
}

// ── trạng thái ván ──
const seatIdx = () => [...Array(NSEAT).keys()];
function freshSession(seats, c) {
  return { phase: 'play', seats, chips: seats.map(x => (x ? c.start : 0)), debt: Array(NSEAT).fill(0), cfg: { start: c.start, blind: c.blind, timer: !!c.timer },
    hand: null, handNo: 0, dealer: -1, winner: null, seq: 0 };
}
const seatAuto = (G, s) => { const x = G.seats[s]; return !!x && (x.type === 'bot' || (x.remote && !x.online)); };
const liveSeats = H => seatIdx().filter(s => H.cards[s] && !H.folded[s]);
const canBet = (G, s) => { const H = G.hand; return !!H.cards[s] && !H.folded[s] && G.chips[s] > 0; };
const potOf = H => H.total.reduce((a, b) => a + b, 0) - H.bet.reduce((a, b) => a + b, 0);
// ghế kế tiếp theo chiều kim đồng hồ trong danh sách
const nextIn = (list, from) => { for (let i = 1; i <= NSEAT; i++) { const p = (from + i + NSEAT) % NSEAT; if (list.includes(p)) return p; } return -1; };
// p còn phải nói trong vòng này không (một mình còn tiền thì chỉ cần theo cho đủ)
function needAction(G, p) {
  const H = G.hand;
  if (!canBet(G, p)) return false;
  if (H.bet[p] < H.curBet) return true;
  return !H.acted[p] && seatIdx().filter(s => canBet(G, s)).length >= 2;
}
function firstActor(G, from) {
  for (let i = 1; i <= NSEAT; i++) { const p = (from + i) % NSEAT; if (needAction(G, p)) return p; }
  return -1;
}
function nextActor(G, s) {
  for (let i = 1; i < NSEAT; i++) { const p = (s + i) % NSEAT; if (needAction(G, p)) return p; }
  return -1;
}

// Các hàm dưới đây đổi G và trả về sự kiện cần phát đi (null nếu không hợp lệ / không làm gì).
// `me`: ghế của người ngồi máy này khi chơi offline (-1 khi chạy trên máy chủ).
function startHand(G, me = -1) {
  if (!G || G.phase !== 'play') return null;
  const parts = seatIdx().filter(s => G.seats[s] && G.chips[s] > 0);
  if (parts.length < 2 || (me >= 0 && G.chips[me] <= 0)) {
    G.phase = 'over';
    G.winner = parts.reduce((w, s) => (w < 0 || G.chips[s] > G.chips[w] ? s : w), -1);
    return { type: 'over' };
  }
  G.handNo++;
  G.dealer = G.dealer < 0 ? parts[rnd(parts.length)] : nextIn(parts, G.dealer);
  const heads = parts.length === 2;
  const sb = heads ? G.dealer : nextIn(parts, G.dealer), bb = nextIn(parts, sb);
  const z = () => Array(NSEAT).fill(0), f = () => Array(NSEAT).fill(false);
  const H = { no: G.handNo, street: 0, stage: 'bet', deck: shuffle(DECK.slice()), board: [],
    cards: Array(NSEAT).fill(null), folded: f(), acted: f(), shown: f(), last: Array(NSEAT).fill(''),
    bet: z(), total: z(), curBet: G.cfg.blind, minRaise: G.cfg.blind, raises: 0, toAct: -1,
    dealer: G.dealer, sb, bb, result: null };
  G.hand = H;
  for (let k = 0; k < 2; k++) for (const s of parts) (H.cards[s] = H.cards[s] || []).push({ c: H.deck.pop() });
  const post = (s, amt, label) => { const a = Math.min(amt, G.chips[s]); G.chips[s] -= a; H.bet[s] += a; H.total[s] += a; H.last[s] = label; };
  post(sb, G.cfg.blind / 2, 'Mù nhỏ');
  post(bb, G.cfg.blind, 'Mù lớn');
  H.toAct = firstActor(G, bb);
  return { type: 'deal', parts, dealer: G.dealer, sb, bb };
}
function beginRound(G) {
  const H = G.hand;
  H.bet.fill(0); H.acted.fill(false); H.curBet = 0; H.raises = 0; H.minRaise = G.cfg.blind;
  for (const s of seatIdx()) if (!H.folded[s]) H.last[s] = '';
  H.toAct = firstActor(G, H.dealer);
}
function doAct(G, s, a, to) {
  const H = G && G.hand;
  if (!H || G.phase !== 'play' || H.stage !== 'bet' || H.toAct !== s) return null;
  const owe = H.curBet - H.bet[s], stack = G.chips[s];
  let pay = 0, label = '', kind = a;
  if (a === 'fold') { H.folded[s] = true; label = 'Úp'; }
  else if (a === 'check') { if (owe > 0) return null; label = 'Xem'; }
  else if (a === 'call') {
    if (owe <= 0) return null;
    pay = Math.min(owe, stack);
    if (pay === stack) { label = 'Tất tay'; kind = 'allin'; } else label = 'Theo';
  } else if (a === 'raise') {
    to = Math.floor(Number(to));
    if (!Number.isFinite(to) || to <= H.curBet) return null;
    pay = to - H.bet[s];
    if (pay > stack || (pay < stack && to - H.curBet < H.minRaise)) return null;
    if (pay === stack) { label = 'Tất tay'; kind = 'allin'; } else label = (H.curBet > 0 ? 'Tố ' : 'Cược ') + fmt(to - H.curBet);
    H.minRaise = Math.max(H.minRaise, to - H.curBet);
    H.curBet = to; H.raises++;
    for (const p of seatIdx()) if (p !== s) H.acted[p] = false;
  } else return null;
  G.chips[s] -= pay; H.bet[s] += pay; H.total[s] += pay; H.acted[s] = true; H.last[s] = label;
  const ev = { type: 'act', s, a: kind, pay, label };
  const alive = liveSeats(H);
  if (alive.length === 1) { settle(G, alive, false); ev.end = true; return ev; }
  H.toAct = nextActor(G, s); // -1: hết vòng, bộ điều khiển sẽ lật lá chung tiếp
  return ev;
}
function endRound(G) {
  const H = G && G.hand;
  if (!H || G.phase !== 'play' || H.stage !== 'bet' || H.toAct >= 0) return null;
  if (H.street >= 3) {
    for (const s of liveSeats(H)) H.shown[s] = true;
    settle(G, liveSeats(H), true);
    return { type: 'showdown' };
  }
  H.street++;
  H.deck.pop(); // đốt một lá như chia thật
  const add = H.street === 1 ? 3 : 1;
  for (let i = 0; i < add; i++) H.board.push(H.deck.pop());
  beginRound(G);
  return { type: 'street', street: H.street, add };
}
function settle(G, alive, show) {
  const H = G.hand, pots = buildPots(H), gains = Array(NSEAT).fill(0), names = Array(NSEAT).fill(''), bestCards = Array(NSEAT).fill(null), keys = {};
  if (show) for (const s of alive) {
    const b = best(H.cards[s].map(x => x.c).concat(H.board));
    keys[s] = b.key; names[s] = keyName(b.key); bestCards[s] = b.cards;
  }
  const fromDealer = s => (s - H.dealer - 1 + 2 * NSEAT) % NSEAT;
  for (const p of pots) {
    let bk = null, ws = [];
    for (const s of p.elig) {
      const d = !show ? 0 : bk ? cmpKey(keys[s], bk) : 1;
      if (!show) ws.push(s);
      else if (d > 0) { bk = keys[s]; ws = [s]; } else if (d === 0) ws.push(s);
    }
    // chia đều, phỉnh lẻ cho người ngồi gần bên trái nút cái nhất
    ws.sort((a, b) => fromDealer(a) - fromDealer(b));
    const share = Math.floor(p.amt / ws.length);
    let rem = p.amt - share * ws.length;
    for (const w of ws) { const g = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; gains[w] += g; G.chips[w] += g; }
    p.win = ws;
  }
  H.stage = 'done'; H.toAct = -1; H.bet.fill(0);
  H.result = { pots: pots.map(p => ({ amt: p.amt, win: p.win })), gains, names, best: bestCards };
}

// vay thêm một phần vốn khi hết tiền (chỉ lúc không đang cầm bài trong ván)
function canLoan(W, s) {
  const H = W && W.hand;
  return s >= 0 && !!W.seats[s] && W.chips[s] <= 0 && (W.phase === 'play' || W.phase === 'over') &&
    (!H || !H.cards[s] || H.stage === 'done');
}
function loan(G, s) {
  if (!G || !canLoan(G, s)) return null;
  const amt = G.cfg.start;
  G.chips[s] += amt;
  if (!Array.isArray(G.debt)) G.debt = Array(NSEAT).fill(0);
  G.debt[s] = (G.debt[s] || 0) + amt;
  if (G.phase === 'over') { G.phase = 'play'; G.winner = null; G.hand = null; }
  return { type: 'loan', s, amt };
}

// màn hình của ghế v: giấu cỗ bài và tẩy của người khác, bỏ mã máy của người chơi
function viewFor(G, v, offline, ownerSeat) {
  const W = JSON.parse(JSON.stringify(G));
  W.seats = W.seats.map(x => x && { type: x.type, name: x.name, online: x.online, remote: x.remote, me: !!offline && !!x.me });
  if (ownerSeat !== undefined) W.ownerSeat = ownerSeat;
  const H = W.hand;
  if (H) {
    delete H.deck;
    H.left = H.deadline ? Math.max(0, H.deadline - Date.now()) : 0; // đồng hồ máy chủ khác máy khách nên gửi số ms còn lại
    delete H.deadline;
    for (const s of seatIdx()) if (s !== v && H.cards[s] && !H.shown[s]) H.cards[s] = H.cards[s].map(() => ({ c: -1 }));
  }
  return W;
}

// lượt mới của người thật thì đặt hạn chót (tính cả lúc hoạt hoạ đang chạy)
function armTurn(G, ev) {
  const H = G.hand;
  if (!H || H.stage !== 'bet' || H.toAct < 0 || !G.cfg.timer || seatAuto(G, H.toAct)) { if (H) H.deadline = 0; return; }
  if (ev && (ev.type === 'deal' || ev.type === 'act' || ev.type === 'street')) H.deadline = Date.now() + animMs(ev) + TURN_MS;
  else if (!H.deadline) H.deadline = Date.now() + TURN_MS;
}
function animMs(ev) {
  if (!ev) return 0;
  switch (ev.type) {
    case 'deal': return 350 + ev.parts.length * 2 * 90 + 380;
    case 'act': return ev.end ? 2000 : 420;
    case 'street': return 450 + (ev.add || 1) * 160 + 380;
    case 'showdown': return 2700;
    default: return 0;
  }
}

return { NSEAT, ANIMALS, DECK, START_OPTS, BLIND_OPTS, TURN_MS, RL, rk, su, fmt, rnd, shuffle, evalFive, cmpKey, best, keyName, holeName, buildPots,
  equity, botDecide, seatIdx, freshSession, seatAuto, liveSeats, canBet, potOf, nextIn, needAction, firstActor, nextActor,
  startHand, beginRound, doAct, endRound, settle, canLoan, loan, viewFor, armTurn, animMs };
});
