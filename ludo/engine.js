// Luật & trạng thái ván Cờ Cá Ngựa, dùng chung cho trình duyệt (chơi trên máy) và server (engines/ludo.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LudoEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GATE = 59;
  const START = s => s * 15 + 8;
  const absOf = (s, p) => (START(s) + p) % 60;

  const cr = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : require('crypto').webcrypto;
  const rand6 = () => 1 + (cr.getRandomValues(new Uint8Array(1))[0] % 6);
  const randIdx = n => cr.getRandomValues(new Uint32Array(1))[0] % n;

  function occupant(G, abs) {
    for (let s = 0; s < 4; s++) for (let h = 0; h < 4; h++) {
      const p = G.horses[s][h];
      if (p >= 0 && p <= GATE && absOf(s, p) === abs) return { s, h };
    }
    return null;
  }
  // hai xúc xắc: tung 1 và 6 hoặc một đôi thì được ra quân và được tung thêm
  const isBonus = d => Array.isArray(d) && (d[0] === d[1] || (d[0] + d[1] === 7 && (d[0] === 1 || d[0] === 6)));
  // các nước đi hợp lệ của bên s với hai xúc xắc [a, b]: trên đường đi theo
  // tổng (vào đúng cửa đích thì được dùng một xúc xắc); ở cửa đích và trong
  // đích dùng số của một xúc xắc hoặc tổng
  function legalMoves(G, s, dice) {
    const out = [], mine = G.horses[s];
    if (!Array.isArray(dice)) return out;
    const sum = dice[0] + dice[1], homeVals = [...new Set([dice[0], dice[1], sum])].filter(v => v <= 6);
    let exit = false;
    for (let h = 0; h < 4; h++) {
      const p = mine[h];
      if (p < 0) {
        if (!isBonus(dice) || exit) continue;
        exit = true;
        const o = occupant(G, START(s));
        if (!o || o.s !== s) out.push({ h, to: 0, kick: o, kicks: o ? [{ ...o, at: 0 }] : [] });
      } else if (p === GATE) {
        for (const v of homeVals) {
          let ok = true;
          for (let q = 60; q <= GATE + v; q++) if (mine.includes(q)) ok = false;
          if (ok) out.push({ h, to: GATE + v, kick: null, kicks: [] });
        }
      } else if (p < GATE) {
        // Đi theo tổng, không được nhảy qua ngựa nào. Dừng trúng ngựa đối thủ thì đá rồi được
        // đi tiếp thêm đúng chừng ấy bước, cứ thế (tổng 3: đá được ngựa ở 3, 6, 9, 12…).
        // Ra đôi thì được chọn đi cả tổng hoặc chỉ một nửa; mỗi cách đều đá nối tiếp theo chặng của nó
        // (đôi 3: chặng 3 đá ngựa ở 3, 6…; chặng 6 đá ngựa ở 6, 12…).
        // Nước vừa đúng tới cửa đích thì dùng một xúc xắc cũng được (không thì ngựa cách
        // cửa 1 ô sẽ kẹt mãi vì tổng nhỏ nhất là 2).
        const [a, b] = dice, cand = chainMoves(G, s, p, sum);
        if (a === b) cand.push(...chainMoves(G, s, p, a));
        for (const d of new Set([a, b])) if (p + d === GATE) cand.push(...chainMoves(G, s, p, d, true));
        const best = new Map(); // to → nước đá được nhiều ngựa nhất
        for (const m of cand) if (!best.has(m.to) || m.kicks.length > best.get(m.to).kicks.length) best.set(m.to, m);
        for (const m of best.values()) out.push({ h, ...m });
      } else {
        const step = p - GATE; // bậc hiện tại 1..6
        if (step < 6 && homeVals.includes(step + 1) && !mine.includes(p + 1)) out.push({ h, to: p + 1, kick: null, kicks: [] });
      }
    }
    return out;
  }
  // từ ô p đi từng chặng k ô: không nhảy qua ngựa nào, không dừng vào ô ngựa mình; dừng trúng
  // ngựa đối thủ thì đá; chặng kế tiếp còn trúng ngựa đối thủ thì đi tiếp đá luôn, không thì
  // dừng ở ô con vừa đá. once: chỉ đi một chặng, không đá nối tiếp.
  // Trả về [{ to, kick, kicks }], rỗng nếu chặng đầu đã không đi được.
  function chainMoves(G, s, p, k, once = false) {
    const kicks = [];
    let last = null;
    for (let cur = p; cur + k <= GATE; cur += k) {
      let free = true;
      for (let i = 1; i < k; i++) if (occupant(G, absOf(s, cur + i))) free = false;
      const o = free ? occupant(G, absOf(s, cur + k)) : null;
      if (!free || (o && o.s === s) || (!o && kicks.length)) break; // đá xong mà chặng sau trống thì dừng ở con vừa đá
      if (o) kicks.push({ ...o, at: cur + k });
      last = { to: cur + k, kick: o, kicks: kicks.slice() };
      if (!o || once) break;
    }
    return last ? [last] : [];
  }
  const hasWon = hs => hs.slice().sort((a, b) => a - b).join() === '62,63,64,65';
  const homeCount = hs => hs.filter(p => p > GATE).length;

  // máy chọn nước: ưu tiên đá, lên đích, ra quân; tránh đứng ngay trước mũi ngựa đối thủ
  function inDanger(G, s, abs) {
    for (let o = 0; o < 4; o++) {
      if (o === s || !G.seats[o]) continue;
      const hs = G.horses[o];
      if (abs === START(o) && hs.some(p => p < 0)) return true;
      for (const p of hs) {
        if (p < 0 || p >= GATE) continue;
        const a = absOf(o, p), dist = (abs - a + 60) % 60;
        if (dist < 2 || dist > 12 || p + dist > GATE) continue;
        let free = true;
        for (let i = 1; i < dist && free; i++) if (occupant(G, (a + i) % 60)) free = false;
        if (free) return true;
      }
    }
    return false;
  }
  function botPick(G, s, moves) {
    let best = moves[0], bv = -Infinity;
    for (const m of moves) {
      const p = G.horses[s][m.h];
      let v = Math.random() * 4;
      for (const k of m.kicks) v += 70 + Math.max(0, G.horses[k.s][k.h]) * 0.6;
      if (p < 0) v += 45;
      if (m.to > GATE) v += 55 + m.to - GATE;
      else if (m.to === GATE) v += 35;
      else {
        v += m.to * 0.2;
        const was = p >= 0 && inDanger(G, s, absOf(s, p));
        G.horses[s][m.h] = m.to;
        const now = inDanger(G, s, absOf(s, m.to));
        G.horses[s][m.h] = p;
        if (now) v -= 30 + m.to * 0.4;
        if (was && !now) v += 25;
      }
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }

  // ── trạng thái ván ──
  // 36 cặp xúc xắc chia làm hai nhóm: 8 cặp ra quân (6 đôi + 1-6, 6-1) và 28 cặp còn lại
  const ALL_PAIRS = []; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) ALL_PAIRS.push([a, b]);
  const BONUS_PAIRS = ALL_PAIRS.filter(isBonus), PLAIN_PAIRS = ALL_PAIRS.filter(d => !isBonus(d));
  const FIRST_TRIES = 3;                      // lượt đầu được tung tối đa 3 lần cho tới khi ra quân
  const BOOST_BASE = 0.8, BOOST_STEP = 0.1;   // không có ngựa trên đường: 80% ra quân, mỗi lần trượt +10%
  const STEP_MS = 130, KICK_MS = 1150, ENTER_MS = 1050;
  const onTrack = hs => hs.some(p => p >= 0 && p <= GATE);
  const boostOn = (G, s) => !onTrack(G.horses[s]) && G.horses[s].includes(-1);
  const exitChance = (G, s) => Math.min(1, BOOST_BASE + BOOST_STEP * ((G.boost || [])[s] || 0));
  // lượt đầu: còn chưa ra con nào và chưa tung đủ 3 lần thì được tung lại
  const firstRetry = (G, s) => !!(G.first || [])[s] && G.horses[s].every(p => p < 0) && (G.tries || 0) < FIRST_TRIES;

  function firstTurn(seats) {
    const act = [0, 1, 2, 3].filter(s => seats[s]);
    return act[Math.floor(Math.random() * act.length)];
  }
  function freshGame(seats) {
    return { phase: 'play', seats, horses: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
      turn: firstTurn(seats), dice: 0, rolled: false, winner: null, seq: 0,
      first: seats.map(x => !!x), tries: 0, boost: [0, 0, 0, 0], retry: false };
  }
  function nextTurn(G, again) {
    G.rolled = false; G.retry = false;
    if (again) return;
    if (G.first) G.first[G.turn] = false;
    G.tries = 0;
    let t = G.turn;
    do t = (t + 1) % 4; while (!G.seats[t]);
    G.turn = t;
  }
  // các hàm dưới sửa G tại chỗ và trả về sự kiện (hoặc null nếu không hợp lệ); người gọi tăng G.seq
  function roll(G, s) {
    if (G.phase !== 'play' || G.turn !== s || G.rolled) return null;
    if (!G.boost) G.boost = [0, 0, 0, 0];
    const boosted = boostOn(G, s), chance = boosted ? exitChance(G, s) : 0;
    if (boosted) { const pool = randIdx(1000) < chance * 1000 ? BONUS_PAIRS : PLAIN_PAIRS; G.dice = pool[randIdx(pool.length)].slice(); }
    else G.dice = [rand6(), rand6()];
    G.rolled = true;
    const bonus = isBonus(G.dice);
    G.boost[s] = boosted && !bonus ? G.boost[s] + 1 : 0;
    if (firstRetry(G, s)) G.tries = (G.tries || 0) + 1;
    G.retry = !bonus && firstRetry(G, s);
    return { type: 'roll', s, d: G.dice.slice(), none: !legalMoves(G, s, G.dice).length, chance, retry: G.retry ? FIRST_TRIES - G.tries : 0 };
  }
  function move(G, s, h, to) {
    if (G.phase !== 'play' || G.turn !== s || !G.rolled) return null;
    const m = legalMoves(G, s, G.dice).find(x => x.h === h && (to === undefined || x.to === to));
    if (!m) return null;
    const from = G.horses[s][h];
    G.horses[s][h] = m.to;
    const kicks = m.kicks.map(k => ({ s: k.s, h: k.h, at: k.at, from: G.horses[k.s][k.h] }));
    for (const k of kicks) G.horses[k.s][k.h] = -1;
    const won = hasWon(G.horses[s]), again = isBonus(G.dice) && !won;
    if (won) { G.phase = 'over'; G.winner = s; G.rolled = false; } else nextTurn(G, again);
    return { type: 'move', s, h, from, to: m.to, kicks, again, won };
  }
  function pass(G) {
    if (G.phase !== 'play' || !G.rolled) return null;
    const s = G.turn, again = isBonus(G.dice) || !!G.retry;
    nextTurn(G, again);
    return { type: 'pass', s, again };
  }
  function animMs(ev) {
    if (!ev) return 0;
    if (ev.type === 'roll') return 1050;
    if (ev.type === 'move') return (ev.from < 0 ? ENTER_MS : (ev.to - ev.from) * STEP_MS) + (Array.isArray(ev.kicks) ? ev.kicks.length * KICK_MS : 0);
    return 0;
  }
  // bước kế tiếp mà bộ điều khiển (máy chủ hoặc chơi trên máy) phải làm sau sự kiện ev:
  // { delay, run(G) → sự kiện } hoặc null. isAuto(s): ghế do máy đánh.
  function plan(G, ev, isAuto) {
    if (!G || G.phase !== 'play') return null;
    const s = G.turn, auto = isAuto(s), wait = animMs(ev);
    if (!G.rolled) return auto ? { delay: wait + 700, run: () => roll(G, s) } : null;
    const ms = legalMoves(G, s, G.dice);
    if (!ms.length) return { delay: wait + 900, run: () => pass(G) };
    if (auto) return { delay: wait + 600, run: () => { const m = botPick(G, s, ms); return move(G, s, m.h, m.to); } };
    if (ms.length === 1) return { delay: wait + 650, run: () => move(G, s, ms[0].h, ms[0].to) };
    return null;
  }
  function validState(g) {
    return !!g && typeof g === 'object' && Array.isArray(g.seats) && g.seats.length === 4 && Array.isArray(g.horses) && g.horses.length === 4 &&
      g.horses.every(hs => Array.isArray(hs) && hs.length === 4 && hs.every(p => Number.isInteger(p) && p >= -1 && p <= 65)) &&
      Number.isInteger(g.turn) && g.turn >= 0 && g.turn < 4 &&
      (g.dice === 0 || (Array.isArray(g.dice) && g.dice.length === 2 && g.dice.every(v => Number.isInteger(v) && v >= 1 && v <= 6)));
  }

  return { GATE, START, absOf, occupant, isBonus, legalMoves, chainMoves, hasWon, homeCount, inDanger, botPick,
    freshGame, firstTurn, nextTurn, roll, move, pass, animMs, plan, validState,
    firstRetry, boostOn, exitChance, STEP_MS, KICK_MS, ENTER_MS, FIRST_TRIES };
});
