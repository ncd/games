// Tiến Lên Miền Nam — luật chơi và bộ điều khiển ván bài dùng chung cho trình duyệt
// (chơi với máy) và máy chủ (engines/thirteen.js). Không đụng tới DOM.
// Lá bài là số nguyên c = số * 4 + chất, số 0..12 là 3 4 … K A 2, chất 0 ♠, 1 ♣,
// 2 ♦, 3 ♥. Như vậy so lá chỉ cần so số nguyên: 0 là 3♠, 51 là 2♥.
// Một bộ bài (combo) là { t, n, top }: t là loại, n số lá, top lá lớn nhất.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TienLen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const NSEAT = 4;
const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SUITS = ['♠', '♣', '♦', '♥'];
const HEO = 12;
const rk = c => c >> 2, su = c => c & 3;
const cardName = c => RANKS[rk(c)] + SUITS[su(c)];
const byVal = (a, b) => a - b;
const SEAT_COLORS = ['#e8323c', '#1e6fd8', '#f5a300', '#2e9d4f'];
const AVATARS = ['🐯', '🦊', '🐼', '🐸'];
const ANIMALS = ['Hổ', 'Cáo', 'Gấu Trúc', 'Ếch'];
const DECK = [...Array(52).keys()];
const cr = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : require('crypto').webcrypto;
const rnd = n => cr.getRandomValues(new Uint32Array(1))[0] % n;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const heoPts = c => (su(c) >= 2 ? 2 : 1); // heo đỏ 2 điểm, heo đen 1 điểm
// điểm theo thứ hạng (nhất → bét) tuỳ số người chơi
const RANK_PTS = { 2: [1, -1], 3: [1, 0, -1], 4: [2, 1, -1, -2] };
const placeName = (i, n) => (i === n - 1 ? 'Bét' : ['Nhất', 'Nhì', 'Ba'][i]);

function comboOf(cards) {
  const cs = cards.slice().sort(byVal), n = cs.length;
  if (!n) return null;
  const top = cs[n - 1], rs = cs.map(rk);
  if (n === 1) return { t: 'single', n, top };
  if (rs.every(r => r === rs[0])) return n <= 4 ? { t: ['', '', 'pair', 'triple', 'quad'][n], n, top } : null;
  if (n >= 3 && rs[n - 1] < HEO && rs.every((r, i) => i === 0 || r === rs[i - 1] + 1)) return { t: 'seq', n, top };
  if (n >= 6 && n % 2 === 0 && rs[n - 1] < HEO) {
    for (let i = 0; i < n; i += 2) if (rs[i] !== rs[i + 1] || (i && rs[i] !== rs[i - 2] + 1)) return null;
    return { t: 'dseq', n, top };
  }
  return null;
}
const isBomb = k => !!k && (k.t === 'quad' || k.t === 'dseq');
const isHeo = k => !!k && (k.t === 'single' || k.t === 'pair') && rk(k.top) === HEO;
// bộ a có đè được bộ b đang nằm trên bàn không
function beats(a, b) {
  if (!a) return false;
  if (!b) return true;
  if (a.t === b.t && a.n === b.n) return a.top > b.top;
  const ds = a.t === 'dseq' ? a.n / 2 : 0;
  if (b.t === 'single' && rk(b.top) === HEO) return ds >= 3 || a.t === 'quad';
  if (b.t === 'pair' && rk(b.top) === HEO) return ds >= 4 || a.t === 'quad';
  if (b.t === 'dseq' && b.n === 6) return ds >= 4 || a.t === 'quad';
  if (b.t === 'quad') return ds >= 4;
  if (b.t === 'dseq') return ds > b.n / 2;
  return false;
}
function comboName(k) {
  if (!k) return '';
  const r = rk(k.top);
  switch (k.t) {
    case 'single': return r === HEO ? 'heo ' + SUITS[su(k.top)] : cardName(k.top);
    case 'pair': return r === HEO ? 'đôi heo' : 'đôi ' + RANKS[r];
    case 'triple': return 'sám cô ' + RANKS[r];
    case 'quad': return 'tứ quý ' + RANKS[r];
    case 'seq': return `sảnh ${k.n} lá`;
    default: return `${k.n / 2} đôi thông`;
  }
}
// giá trị bị chặt: heo theo màu, hàng chặt bị chặt chồng thì theo độ lớn
function cutValue(last) {
  if (isHeo(last.k)) return last.cards.reduce((a, c) => a + heoPts(c), 0);
  if (last.k.t === 'quad') return 2;
  if (last.k.t === 'dseq') return last.k.n / 2 - 2;
  return 0;
}
// tới trắng: thắng ngay khi vừa chia
function toiTrang(hand) {
  const cnt = Array(13).fill(0);
  for (const c of hand) cnt[rk(c)]++;
  if (cnt[HEO] === 4) return 'tứ quý heo';
  if (cnt.slice(0, HEO).every(x => x > 0)) return 'sảnh rồng';
  for (let r = 0; r + 4 < HEO; r++) if ([0, 1, 2, 3, 4].every(i => cnt[r + i] >= 2)) return '5 đôi thông';
  if (cnt.reduce((a, x) => a + (x >> 1), 0) >= 6) return '6 đôi';
  return null;
}

// mọi bộ có thể đánh từ một tay bài (sảnh và đôi thông chỉ lấy lá nhỏ nhất ở các số dưới,
// thử mọi lá ở số trên cùng — đủ để tìm cách đè với lá cao nhất nhỏ nhất)
function genCombos(hand) {
  const hs = hand.slice().sort(byVal), by = Array.from({ length: 13 }, () => []), out = [];
  for (const c of hs) by[rk(c)].push(c);
  const add = cs => { const k = comboOf(cs); if (k) out.push({ cards: cs.slice().sort(byVal), k }); };
  for (const c of hs) add([c]);
  for (const g of by) {
    const m = g.length;
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      add([g[i], g[j]]);
      for (let l = j + 1; l < m; l++) add([g[i], g[j], g[l]]);
    }
    if (m === 4) add(g);
  }
  for (let r = 0; r < 10; r++) {
    if (!by[r].length) continue;
    const base = [by[r][0]];
    for (let e = r + 1; e < HEO && by[e].length; e++) {
      if (e - r >= 2) for (const top of by[e]) add(base.concat(top));
      base.push(by[e][0]);
    }
  }
  for (let r = 0; r < 10; r++) {
    if (by[r].length < 2) continue;
    const base = by[r].slice(0, 2);
    for (let e = r + 1; e < HEO && by[e].length >= 2; e++) {
      const g = by[e];
      if (e - r >= 2) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) add(base.concat(g[i], g[j]));
      base.push(g[0], g[1]);
    }
  }
  return out;
}
const active = (H, p) => !!H.cards[p] && H.cards[p].length > 0 && !H.cong[p];
// 4 đôi thông trở lên chặt heo bất cứ lúc nào, không cần tới lượt (kể cả đã bỏ lượt)
const cutAnytime = (H, s, k) => !!H.last && H.last.s !== s && active(H, s) && !!k && k.t === 'dseq' && k.n >= 8
  && (isHeo(H.last.k) || (isBomb(H.last.k) && H.stake > 0)) && beats(k, H.last.k);
function anytimeCut(H, s) {
  return genCombos(H.cards[s]).filter(o => cutAnytime(H, s, o.k)).sort((a, b) => a.k.n - b.k.n || a.k.top - b.k.top)[0] || null;
}
function legalPlays(H, s) {
  const last = H.last && H.last.k;
  let cs = genCombos(H.cards[s]).filter(o => beats(o.k, last));
  if (H.must >= 0) cs = cs.filter(o => o.cards.includes(H.must));
  return cs;
}
// ── máy đánh: xếp các nước theo "giá", nước rẻ nhất là nước nên đánh ──
function rankPlays(H, s) {
  const hand = H.cards[s], all = legalPlays(H, s), lead = !H.last;
  if (!all.length) return { list: [], pass: true };
  const fin = all.find(o => o.cards.length === hand.length);
  if (fin) return { list: [fin], pass: false }; // đánh một lần là hết bài
  const opps = [...Array(NSEAT).keys()].filter(p => p !== s && active(H, p));
  const oppMin = Math.min(99, ...opps.map(p => H.cards[p].length));
  const cnt = Array(13).fill(0);
  for (const c of hand) cnt[rk(c)]++;
  const low = hand.slice().sort(byVal)[0];
  const cost = o => {
    const k = o.k;
    let v = k.top;
    v += 40 * o.cards.filter(c => rk(c) === HEO).length;
    if (isBomb(k)) v += 140;
    if (k.t !== 'seq' && k.t !== 'dseq') for (const c of o.cards) if (cnt[rk(c)] > o.cards.filter(x => rk(x) === rk(c)).length) v += 9;
    if (lead) v -= o.cards.length * 7;
    return v;
  };
  let pool = all.slice();
  if (lead) {
    const noBomb = pool.filter(o => !isBomb(o.k));
    if (noBomb.length) pool = noBomb;
    if (oppMin === 1) {
      const multi = pool.filter(o => o.k.n > 1);
      if (multi.length) pool = multi;
      else return { list: pool.sort((a, b) => b.k.top - a.k.top), pass: false };
    } else if (rk(low) !== HEO && H.must < 0) {
      const withLow = pool.filter(o => o.cards.includes(low));
      if (withLow.length) pool = withLow;
    }
    return { list: pool.sort((a, b) => cost(a) - cost(b)), pass: false };
  }
  const bombs = pool.filter(o => isBomb(o.k)), plain = pool.filter(o => !isBomb(o.k));
  if (bombs.length && (isHeo(H.last.k) || isBomb(H.last.k))) return { list: bombs.sort((a, b) => cost(a) - cost(b)).concat(plain.sort((a, b) => cost(a) - cost(b))), pass: false };
  plain.sort((a, b) => cost(a) - cost(b));
  const list = plain.concat(bombs.sort((a, b) => cost(a) - cost(b)));
  const best = list[0];
  let pass = false;
  if (isBomb(best.k)) pass = oppMin > 3;
  else if (best.cards.some(c => rk(c) === HEO)) pass = !(oppMin <= 5 || hand.length <= 5 || Math.random() < 0.4);
  else if (rk(best.k.top) >= 11 && hand.length > 8 && rk(H.last.k.top) < 6 && oppMin > 6) pass = Math.random() < 0.5;
  return { list, pass };
}
function botPick(H, s) {
  const r = rankPlays(H, s);
  if (!r.list.length || (r.pass && H.last)) return null;
  return r.list[0].cards;
}


// ═══════════════════════════ ván bài ═══════════════════════════
// G là toàn bộ trạng thái, kể cả bài trên tay của mọi người. Các hàm dưới sửa G tại chỗ và trả về
// sự kiện (hoặc null nếu không hợp lệ); người gọi tăng G.seq rồi gửi/vẽ. Chơi với máy thì trình
// duyệt giữ G; chơi online thì máy chủ giữ G và chỉ gửi viewFor(G, ghế) cho từng người.
const seatIdx = () => [...Array(NSEAT).keys()];
function freshSession(seats) {
  return { phase: 'play', seats, score: Array(NSEAT).fill(0), hand: null, handNo: 0, lastWin: -1, seq: 0 };
}
const botName = k => 'Máy ' + ANIMALS[k];
// ghế do máy đánh: máy thật, hoặc người chơi online đang rớt mạng
const seatAuto = (G, s) => { const x = G.seats[s]; return !!x && (x.type === 'bot' || (x.remote && !x.online)); };

function startHand(G) {
  if (!G || G.phase !== 'play') return null;
  const parts = seatIdx().filter(s => G.seats[s]);
  if (parts.length < 2) return null;
  G.handNo++;
  const deck = shuffle(DECK.slice());
  const H = { no: G.handNo, stage: 'play', cards: Array(NSEAT).fill(null), passed: Array(NSEAT).fill(false), cong: Array(NSEAT).fill(false),
    played: Array(NSEAT).fill(0), gain: Array(NSEAT).fill(0), finish: [], last: null, pile: [], stake: 0, turn: -1, must: -1, result: null };
  for (const s of parts) H.cards[s] = deck.splice(0, 13).sort(byVal);
  G.hand = H;
  if (G.lastWin >= 0 && H.cards[G.lastWin]) H.turn = G.lastWin;
  else {
    // ván đầu: ai cầm lá nhỏ nhất (thường là 3♠) đi trước và phải đánh kèm lá đó
    let lo = 99;
    for (const s of parts) if (H.cards[s][0] < lo) { lo = H.cards[s][0]; H.turn = s; }
    H.must = lo;
  }
  const ev = { type: 'deal', parts };
  // tới trắng: xét từ người đi trước
  for (let i = 0; i < NSEAT; i++) {
    const s = (H.turn + i) % NSEAT;
    const t = H.cards[s] && toiTrang(H.cards[s]);
    if (t) { settle(G, s, t); ev.toi = s; ev.toiName = t; break; }
  }
  return ev;
}
function newRound(G, p) {
  const H = G.hand;
  H.last = null; H.pile = []; H.stake = 0; H.passed.fill(false); H.turn = p;
}
// chuyển lượt sau người vừa đánh / bỏ; hết vòng thì người đánh cuối ra bài mới
// (người đó đã hết bài thì người kế tiếp sau họ được ra)
function advance(G, from, ev) {
  const H = G.hand;
  for (let i = 1; i <= NSEAT; i++) {
    const p = (from + i) % NSEAT;
    if (p === H.last.s) { if (active(H, p)) { newRound(G, p); ev.round = true; return; } continue; }
    if (active(H, p) && !H.passed[p]) { H.turn = p; return; }
  }
  for (let i = 1; i <= NSEAT; i++) {
    const p = (H.last.s + i) % NSEAT;
    if (active(H, p)) { newRound(G, p); ev.round = true; return; }
  }
}
function doPlay(G, s, cards) {
  const H = G && G.hand;
  if (!H || G.phase !== 'play' || H.stage !== 'play' || !Array.isArray(cards) || cards.length > 13 || !H.cards[s]) return null;
  const hand = H.cards[s], cs = [...new Set(cards)];
  if (cs.length !== cards.length || !cs.every(c => hand.includes(c))) return null;
  const k = comboOf(cs);
  if (H.turn !== s) { if (!cutAnytime(H, s, k)) return null; }
  else if (!k || !beats(k, H.last && H.last.k) || (H.must >= 0 && !cs.includes(H.must))) return null;
  cs.sort(byVal);
  const ev = { type: 'play', s, cards: cs, name: comboName(k) };
  // chặt: hàng (tứ quý / đôi thông) đè heo hoặc đè hàng khác
  if (H.last && isBomb(k) && (isHeo(H.last.k) || isBomb(H.last.k))) {
    const amt = cutValue(H.last) + H.stake, from = H.last.s;
    if (amt > 0) { G.score[from] -= amt; G.score[s] += amt; H.gain[from] -= amt; H.gain[s] += amt; }
    H.stake = amt;
    ev.cut = { from, amt, over: comboName(H.last.k) };
  } else H.stake = 0;
  H.must = -1;
  H.cards[s] = hand.filter(c => !cs.includes(c));
  H.played[s] += cs.length;
  H.last = { s, cards: cs, k };
  H.pile.push({ s, cards: cs });
  if (H.pile.length > 3) H.pile.shift();
  if (!H.cards[s].length) {
    H.finish.push(s);
    ev.out = H.finish.length;
    if (H.finish.length === 1) {
      const cong = seatIdx().filter(p => p !== s && H.cards[p] && H.played[p] === 0);
      for (const p of cong) H.cong[p] = true;
      if (cong.length) ev.cong = cong;
    }
  }
  const left = seatIdx().filter(p => active(H, p));
  if (left.length <= 1) {
    if (left.length) H.finish.push(left[0]);
    settle(G);
    ev.end = true;
  } else advance(G, s, ev);
  return ev;
}
function doPass(G, s) {
  const H = G && G.hand;
  if (!H || G.phase !== 'play' || H.stage !== 'play' || H.turn !== s || !H.last) return null;
  H.passed[s] = true;
  const ev = { type: 'pass', s };
  advance(G, s, ev);
  return ev;
}
// tính điểm cuối ván. toi: ghế tới trắng (nếu có)
function settle(G, toi, toiName) {
  const H = G.hand, parts = seatIdx().filter(p => H.cards[p]), n = parts.length;
  const delta = Array(NSEAT).fill(0), notes = Array(NSEAT).fill('');
  let order;
  if (toi !== undefined) {
    order = [toi].concat(parts.filter(p => p !== toi).sort((a, b) => ((a - toi + NSEAT) % NSEAT) - ((b - toi + NSEAT) % NSEAT)));
    for (const p of order.slice(1)) { delta[p] -= 3; delta[toi] += 3; }
    notes[toi] = 'Tới trắng · ' + toiName;
  } else {
    order = H.finish.concat(parts.filter(p => H.cong[p] && !H.finish.includes(p)));
    const pts = RANK_PTS[n], win = order[0];
    order.forEach((p, i) => { delta[p] += pts[i]; });
    for (const p of parts) {
      const add = [];
      if (H.cong[p]) { delta[p] -= 2; delta[win] += 2; add.push('cóng −2'); }
      const heo = H.cards[p].filter(c => rk(c) === HEO).reduce((a, c) => a + heoPts(c), 0);
      if (heo && p !== win) { delta[p] -= heo; delta[win] += heo; add.push('thối heo −' + heo); }
      notes[p] = add.join(' · ');
    }
  }
  for (const p of parts) { G.score[p] += delta[p]; H.gain[p] += delta[p]; }
  H.stage = 'done'; H.turn = -1; H.must = -1;
  H.result = { order, notes, toi: toi !== undefined ? toi : -1 };
  G.lastWin = order[0];
}

// màn hình của ghế v: giấu bài người khác (trừ khi hết ván thì lật hết), bỏ mã máy của người chơi
function viewFor(G, v, local) {
  const W = JSON.parse(JSON.stringify(G));
  W.seats = W.seats.map(x => x && { type: x.type, name: x.name, online: x.online, remote: x.remote, me: !!local && !!x.me });
  const H = W.hand;
  if (H && H.stage !== 'done') for (const s of seatIdx()) if (s !== v && H.cards[s]) H.cards[s] = H.cards[s].map(() => -1);
  return W;
}
function animMs(ev) {
  if (!ev) return 0;
  switch (ev.type) {
    case 'deal': return 350 + 13 * 55 + 400 + (ev.toi !== undefined ? 1200 : 0);
    case 'play': return 480 + (ev.cut ? 900 : 0) + (ev.end ? 1500 : 0);
    case 'pass': return 260;
    default: return 0;
  }
}
// bước kế tiếp mà bộ điều khiển (máy chủ hoặc chơi trên máy) phải làm sau sự kiện ev:
// { delay, run() → sự kiện hoặc null } hoặc null. Máy đánh, người rớt mạng bị máy đánh thay, chia ván mới.
function plan(G, ev) {
  if (!G || G.phase !== 'play') return null;
  const H = G.hand, wait = animMs(ev);
  if (!H) return { delay: wait + 400, run: () => startHand(G) };
  // còn bài lật ra thì chờ lâu hơn cho mọi người kịp xem
  if (H.stage === 'done') return { delay: wait + (H.cards.some(c => c && c.length) ? 8000 : 5500), run: () => startHand(G) };
  const s = H.turn;
  // máy có 4 đôi thông thì chặt heo ngay, không chờ lượt
  const cutter = seatIdx().find(p => p !== s && seatAuto(G, p) && anytimeCut(H, p));
  if (cutter !== undefined) {
    return { delay: wait + 700 + Math.random() * 500, run: () => { const x = anytimeCut(G.hand, cutter); return x ? doPlay(G, cutter, x.cards) : null; } };
  }
  if (!seatAuto(G, s)) return null;
  return { delay: wait + 550 + Math.random() * 650, run: () => {
    const cs = botPick(G.hand, s);
    return cs ? doPlay(G, s, cs) : doPass(G, s);
  } };
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const arr4 = (a, ok) => Array.isArray(a) && a.length === NSEAT && a.every(ok);
const isCards = (a, lo) => Array.isArray(a) && a.length <= 13 && a.every(c => isInt(c, lo, 51));
function validState(g) {
  if (!g || typeof g !== 'object' || !arr4(g.seats, x => x === null || (x && typeof x === 'object')) || !arr4(g.score, v => isInt(v, -1e6, 1e6))) return false;
  const H = g.hand;
  if (H === null || H === undefined) return true;
  return typeof H === 'object' && isInt(H.no, 1, 1e9) && (H.stage === 'play' || H.stage === 'done') &&
    arr4(H.cards, cs => cs === null || isCards(cs, -1)) &&
    arr4(H.passed, v => typeof v === 'boolean') && arr4(H.cong, v => typeof v === 'boolean') &&
    arr4(H.gain, v => isInt(v, -1e6, 1e6)) && isInt(H.turn, -1, NSEAT - 1) && isInt(H.must, -1, 51) &&
    Array.isArray(H.finish) && H.finish.every(p => isInt(p, 0, NSEAT - 1)) &&
    Array.isArray(H.pile) && H.pile.every(p => p && isInt(p.s, 0, NSEAT - 1) && isCards(p.cards, 0)) &&
    (H.last === null || (H.last && isInt(H.last.s, 0, NSEAT - 1) && isCards(H.last.cards, 0) && !!comboOf(H.last.cards))) &&
    (H.stage === 'play' || (H.result && Array.isArray(H.result.order) && H.result.order.every(p => isInt(p, 0, NSEAT - 1)) && Array.isArray(H.result.notes)));
}

return { NSEAT, RANKS, SUITS, HEO, rk, su, cardName, byVal, SEAT_COLORS, AVATARS, ANIMALS, DECK, shuffle, heoPts, RANK_PTS, placeName,
  comboOf, isBomb, isHeo, beats, comboName, cutValue, toiTrang, genCombos, active, cutAnytime, anytimeCut, legalPlays, rankPlays, botPick,
  seatIdx, botName, seatAuto, freshSession, startHand, doPlay, doPass, settle, viewFor, animMs, plan, validState };
});
