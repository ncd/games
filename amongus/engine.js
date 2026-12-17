// Kẻ Giả Mạo — luật chơi và bộ điều khiển ván online (không đụng DOM), chạy trên máy chủ (engines/amongus.js).
// Máy chủ giữ toàn bộ ván: vai, nhiệm vụ, giết/bắn, phá hoại, thảm hoạ, họp & bỏ phiếu, máy chơi (bot), đồng hồ, xét thắng.
// Trình duyệt chỉ tự đi lại (gửi {t:'pos'}), làm nhiệm vụ mini (gửi {t:'task'}) và gửi ý định (kill, report, vote…).
// Vị trí do khách báo lên (máy chủ chỉ kiểm tra trong bản đồ / chỗ đứng được); mọi thứ khác do máy chủ quyết định.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./maps.js'));
  else root.AmongEngine = factory(root.AmongMaps);
})(typeof self !== 'undefined' ? self : this, function (MAPS) {
'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const T = () => Date.now();

const SPEED = 175, BOT_SPEED = 140, VIS_CREW = 640, VIS_IMP = 720, VIS_DARK = 140, IDLE_T = 90, KILL_RANGE = 72, KILL_CD = 25, SABO_CD = 30, REACTOR_T = 30, TASK_N = 5, USE_RANGE = 60;
const SABO_FIX = { lights: ['lights'], reactor: ['reactor'], o2: ['o2a', 'o2b'] };
const SABO_KINDS = ['lights', 'reactor', 'o2'], O2_T = 40, SHOOT_CD = 15, SHOOT_RANGE = 170, O2_HOLD = 3;
const EVT_WARN = 8, EVT_HIT = 4, EVT_STUN = 4, SHEL_R = 36, EVT_N = 2, EVT_SAFE = 10;
const FLY_MAX = 560, REVEAL_MS = 3200, MAX_P = 10;
const TIME_OPTS = [5, 8, 12], TIME_DEF = 8;
const COLORS = [['Đỏ', '#c51111'], ['Xanh', '#132ed1'], ['Lục', '#117f2d'], ['Hồng', '#ed54ba'], ['Cam', '#ef7d0d'], ['Vàng', '#f5f557'], ['Đen', '#3f474e'], ['Trắng', '#d6e0f0'], ['Tím', '#6b2fbb'], ['Nâu', '#71491e'], ['Lam', '#38fedc'], ['Chanh', '#50ef39']];
const BOT_NAMES = ['Tí', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
const saboT0 = kind => (kind === 'o2' ? O2_T : REACTOR_T);
const pickMap = v => (Number.isInteger(v) && MAPS[v] ? v : Math.floor(Math.random() * MAPS.length));

// ═══════════════════════════ hình học bản đồ + tìm đường ═══════════════════════════
const GC = 10, R_BODY = 12, TABLE_H = 20, PG = 20;
const geoCache = [];
function makeGeo(i) {
  const m = MAPS[i] || MAPS[0], idx = MAPS.indexOf(m);
  if (geoCache[idx]) return geoCache[idx];
  const g = { MAP_I: idx, id: m.id };
  const MAP_W = g.MAP_W = m.W, MAP_H = g.MAP_H = m.H, ROOMS = g.ROOMS = m.rooms, HALLS = m.halls, OBST = m.obst, VENTS = g.VENTS = m.vents, BUTTON = g.BUTTON = m.button;
  const WALK = [...ROOMS.map(r => r.r), ...HALLS];
  const GW = MAP_W / GC, GH = MAP_H / GC, GRID = new Uint8Array(GW * GH), TOP = new Uint8Array(GW * GH);
  for (const r of WALK) for (let j = r[1] / GC; j < (r[1] + r[3]) / GC; j++) for (let k = r[0] / GC; k < (r[0] + r[2]) / GC; k++) GRID[j * GW + k] = 1;
  for (const o0 of OBST) {
    const o = o0[5] === 'btn' ? [BUTTON.x - 20, BUTTON.y - 20, 40, 40, 0, 'btn'] : o0;
    for (let j = o[5] === 'btn' ? o[1] / GC : Math.floor((o[1] - (o[4] ? 30 : 12) + 5) / GC); j < (o[1] + o[3]) / GC; j++) for (let k = Math.round(o[0] / GC); k < Math.round((o[0] + o[2]) / GC); k++) {
      if (j < o[1] / GC && GRID[j * GW + k] !== 1) continue;
      GRID[j * GW + k] = o[4] ? 3 : 2; TOP[j * GW + k] = o[4] || o[5] === 'btn' ? 0 : TABLE_H;
    }
  }
  const cellAt = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? 0 : GRID[((y / GC) | 0) * GW + ((x / GC) | 0)]);
  const inRect = (x, y, r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
  const walkable = (x, y) => cellAt(x, y) === 1;
  const opaque = (x, y) => { const c = cellAt(x, y); return c === 0 || c === 3; };
  const canStand = (x, y) => walkable(x - R_BODY, y) && walkable(x + R_BODY, y) && walkable(x, y - R_BODY) && walkable(x, y + R_BODY);
  const topAt = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? 0 : TOP[((y / GC) | 0) * GW + ((x / GC) | 0)]);
  const okAtZ = (x, y, z) => { if (walkable(x, y)) return true; const t = topAt(x, y); return t > 0 && z >= t - 1; };
  const canStandZ = (x, y, z) => okAtZ(x - R_BODY, y, z) && okAtZ(x + R_BODY, y, z) && okAtZ(x, y - R_BODY, z) && okAtZ(x, y + R_BODY, z);
  const losClear = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 7);
    for (let k = 1; k < n; k++) { const t = k / n; if (opaque(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false; }
    return true;
  };
  const roomAt = (x, y) => ROOMS.find(r => inRect(x, y, r.r));
  const roomName = (x, y) => { const r = roomAt(x, y); if (r) return r.name; let best = null, bd = 1e9; for (const q of ROOMS) { const d = Math.hypot(q.r[0] + q.r[2] / 2 - x, q.r[1] + q.r[3] / 2 - y); if (d < bd) { bd = d; best = q; } } return 'hành lang gần ' + best.name; };
  const FIX = {}; for (const [k, f] of Object.entries(m.fix)) FIX[k] = { x: f.x, y: f.y, room: roomName(f.x, f.y) };
  const TASKS = m.tasks.map((t, k) => Object.assign({}, t, { id: k, room: roomName(t.x, t.y) }));
  Object.assign(g, { FIX, TASKS, walkable, canStand, canStandZ, losClear, roomAt, roomName, inRect });

  // A* trên lưới 20px các chỗ đứng được, rồi kéo căng đường
  const PW = MAP_W / PG, PH = MAP_H / PG, PSTAND = new Uint8Array(PW * PH);
  for (let j = 0; j < PH; j++) for (let k = 0; k < PW; k++) PSTAND[j * PW + k] = canStand(k * PG + PG / 2, j * PG + PG / 2) ? 1 : 0;
  const pgG = new Float32Array(PW * PH), pgP = new Int32Array(PW * PH), pgS = new Uint32Array(PW * PH); let pgStamp = 0;
  const segClear = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 8));
    for (let k = 0; k <= n; k++) { const t = k / n; if (!canStand(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false; }
    return true;
  };
  const nearCell = (x, y) => {
    const ci = clamp(Math.floor(x / PG), 0, PW - 1), cj = clamp(Math.floor(y / PG), 0, PH - 1);
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const k = ci + di, j = cj + dj; if (k >= 0 && j >= 0 && k < PW && j < PH && PSTAND[j * PW + k]) return j * PW + k;
    }
    return -1;
  };
  g.pathTo = (a, b) => {
    if (segClear(a, b)) return [{ x: b.x, y: b.y }];
    const s = nearCell(a.x, a.y), e = nearCell(b.x, b.y);
    if (s < 0 || e < 0) return [{ x: b.x, y: b.y }];
    const ex = e % PW, ey = (e / PW) | 0, h = c => { const dx = Math.abs(c % PW - ex), dy = Math.abs(((c / PW) | 0) - ey); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const heap = [];
    const push = (f, c) => { heap.push([f, c]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let mm = k; if (l < heap.length && heap[l][0] < heap[mm][0]) mm = l; if (r < heap.length && heap[r][0] < heap[mm][0]) mm = r; if (mm === k) break; [heap[mm], heap[k]] = [heap[k], heap[mm]]; k = mm; } } return top; };
    pgStamp++; pgS[s] = pgStamp; pgG[s] = 0; pgP[s] = -1; push(h(s), s);
    let found = false;
    while (heap.length) {
      const [f, c] = pop();
      if (c === e) { found = true; break; }
      const gg = pgG[c]; if (f - h(c) > gg + 1e-3) continue;
      const ci = c % PW, cj = (c / PW) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const k = ci + di, j = cj + dj; if (k < 0 || j < 0 || k >= PW || j >= PH) continue;
        const n = j * PW + k; if (!PSTAND[n]) continue;
        if (di && dj && (!PSTAND[cj * PW + k] || !PSTAND[j * PW + ci])) continue;
        const ng = gg + (di && dj ? 1.414 : 1);
        if (pgS[n] !== pgStamp || ng < pgG[n]) { pgS[n] = pgStamp; pgG[n] = ng; pgP[n] = c; push(ng + h(n), n); }
      }
    }
    if (!found) return [{ x: b.x, y: b.y }];
    const pts = [];
    for (let c = e; c >= 0; c = pgP[c]) pts.unshift({ x: (c % PW) * PG + PG / 2, y: ((c / PW) | 0) * PG + PG / 2 });
    pts.push({ x: b.x, y: b.y });
    const out = []; let cur = a, k = 0;
    while (k < pts.length) { let far = k; for (let mm = Math.min(pts.length - 1, k + 40); mm > k; mm--) if (segClear(cur, pts[mm])) { far = mm; break; } out.push(pts[far]); cur = pts[far]; k = far + 1; }
    return out;
  };
  geoCache[idx] = g;
  return g;
}

// ═══════════════════════════ ván chơi ═══════════════════════════
// hooks: { send(did, msg) gửi riêng một người (did = mã máy), bcast(msg) gửi cả phòng,
//          later(fn, ms) → handle, cancel(handle), score(side, P) → {did: điểm}, board() → bảng xếp hạng }
function createGame(hooks) {
  let geo = makeGeo(0), MAP_W, MAP_H, ROOMS, VENTS, BUTTON, FIX, TASKS;
  let canStand, canStandZ, losClear, roomAt, roomName, pathTo;
  function useMap(i) {
    geo = makeGeo(i); ({ MAP_W, MAP_H, ROOMS, VENTS, BUTTON, FIX, TASKS, canStand, canStandZ, losClear, roomAt, roomName, pathTo } = geo);
  }
  useMap(0);

  let P = [], bodies = [], phase = 'lobby', sabo = null, saboCd = 0, meeting = null, evt = null, evtUsed = 0, evtLast = Infinity;
  let gameLeft = 0, progShown = 0, impN = 0, winner = null, lastOver = null, S = {}, snapSq = 0, revealT = null, endT = null;
  const actLast = {};

  const place = (p, x, y) => { p.x = p.tx = x; p.y = p.ty = y; };
  const alive = () => P.filter(p => !p.dead);
  const impsAlive = () => alive().filter(p => p.imp);
  const taskTotal = () => P.filter(p => !p.imp && !p.jester).reduce((a, p) => a + (p.dead ? p.tasks.filter(t => t.done).length : p.tasks.length), 0);
  const taskDone = () => P.filter(p => !p.imp && !p.jester).reduce((a, p) => a + p.tasks.filter(t => t.done).length, 0);
  const realPct = () => (taskTotal() ? Math.round(taskDone() / taskTotal() * 100) : 0);
  const hostPct = () => (phase === 'over' ? realPct() : progShown);
  const timeMin = () => (TIME_OPTS.includes(S.time) ? S.time : TIME_DEF);
  const evtOn = () => S.evt !== false;
  const inBunk = p => !!evt && !!p && evt.sp.some(s => s.by === p.id);
  const visOf = p => (p.dead ? 9999 : p.imp ? VIS_IMP : sabo && sabo.kind === 'lights' ? VIS_DARK : VIS_CREW);
  const botVis = p => (p.dead ? 9999 : p.imp ? 390 : sabo && sabo.kind === 'lights' ? 100 : 280);
  const sees = (w, q, k = 1) => !inBunk(w) && !inBunk(q) && dist(w, q) < (w.bot ? botVis(w) : visOf(w)) * k && losClear(w, q);
  const timedSabo = () => !!sabo && (sabo.kind === 'reactor' || sabo.kind === 'o2');
  const saboLeft = () => (sabo ? sabo.left || SABO_FIX[sabo.kind] : []);

  function newPlayer(id, name, ci, bot) {
    return { id, name, ci, bot, imp: false, dead: false, ejected: false, x: BUTTON.x, y: BUTTON.y, vx: 0, vy: 0, dir: 1, anim: 0, tasks: [], path: [], target: null, state: 'idle', timer: 0, think: Math.random(),
      z: 0, vz: 0, cr: 0, sus: {}, saw: [], killCd: 10, sheriff: false, jester: false, ammo: 0, shootCd: SHOOT_CD, vent: -1, ventT: 0, emergency: 1, lastRooms: [], fix: false, remote: false, cid: null, tx: BUTTON.x, ty: BUTTON.y };
  }

  // ── bắt đầu ván: humans = [{cid (mã máy), name, ci}] ──
  function start(humans, settings) {
    clearTimers();
    S = settings;
    useMap(pickMap(S.map));
    P = humans.map((m, k) => Object.assign(newPlayer(k, m.name, m.ci, false), { cid: m.cid, remote: true }));
    const cols = shuffle(COLORS.map((c, k) => k).filter(k => !humans.some(m => m.ci === k)));
    const names = shuffle(BOT_NAMES.filter(n => !humans.some(m => m.name.toLowerCase() === n.toLowerCase())));
    for (let k = 0; k < S.bots; k++) P.push(newPlayer(P.length, names[k] || 'Máy ' + (k + 1), cols[k], true));
    const imps = Math.max(1, Math.min(S.imps, Math.floor((P.length - 1) / 2)));
    for (const id of shuffle(P.map(p => p.id)).slice(0, imps)) P[id].imp = true;
    if (S.jester) pickJester();
    if (S.sheriff) pickSheriff();
    lastOver = null;
    for (const p of P) p.emergency = 1;
    beginRound();
  }
  function pickSheriff() {
    const crew = P.filter(p => !p.imp && !p.jester); if (crew.length < 2) return;
    const s = pick(crew); s.sheriff = true; s.ammo = 1;
  }
  function pickJester() {
    if (P.length < 6) return;
    const c = P.filter(p => !p.imp); if (c.length < 3) return;
    pick(c).jester = true;
  }
  function dealTasks() {
    const useT = {}, useR = {}, room = t => roomAt(t.x, t.y) || { id: t.room };
    for (const p of shuffle(P)) {
      const got = [];
      while (got.length < Math.min(TASK_N, TASKS.length)) {
        const rooms = new Set(got.map(t => room(t).id));
        let best = null, bs = Infinity;
        for (const t of TASKS) {
          if (got.includes(t)) continue;
          const near = got.length ? Math.min(...got.map(g => dist(g, t))) : 900;
          const sc = (useT[t.id] || 0) * 2 + (useR[room(t).id] || 0) + (rooms.has(room(t).id) ? 6 : 0) - Math.min(near, 900) / 450 + Math.random() * 1.2;
          if (sc < bs) { bs = sc; best = t; }
        }
        got.push(best); useT[best.id] = (useT[best.id] || 0) + 1; useR[room(best).id] = (useR[room(best).id] || 0) + 1;
      }
      p.tasks = got.map(t => ({ id: t.id, done: false }));
    }
  }
  function beginRound() {
    impN = P.filter(p => p.imp).length;
    dealTasks();
    P.forEach((p, k) => { const a = (k / P.length) * Math.PI * 2; place(p, BUTTON.x + Math.cos(a) * 95, BUTTON.y + Math.sin(a) * 70); p.dir = Math.cos(a) < 0 ? 1 : -1; });
    bodies = []; sabo = null; saboCd = 10; meeting = null; winner = null; evt = null; evtUsed = 0; evtLast = Infinity;
    for (const p of P) { p.killCd = 10; p.shootCd = SHOOT_CD; p.idleT = 0; p.idleWarn = false; p.stun = 0; p.kills = 0; p.votesOk = 0; p.psq = 0; }
    progShown = 0; gameLeft = timeMin() * 60;
    phase = 'reveal';
    // trình duyệt tự đếm 3,2 giây lộ vai rồi mới đi được: máy chủ cũng chờ chừng đó
    revealT = hooks.later(() => { revealT = null; if (phase === 'reveal') phase = 'play'; }, REVEAL_MS);
  }
  function clearTimers() { if (revealT) hooks.cancel(revealT); if (endT) hooks.cancel(endT); revealT = endT = null; }
  function reset() { clearTimers(); P = []; bodies = []; sabo = null; meeting = null; evt = null; phase = 'lobby'; winner = null; lastOver = null; }

  // ── thắng thua ──
  function checkWin() {
    if (phase !== 'play' && phase !== 'meeting') return false;
    const imps = impsAlive().length, crew = alive().length - imps;
    const jw = P.find(p => p.jester && p.ejected); if (jw) return endGame('jester', `${jw.name} là Kẻ Pha Trò — đã lừa cả tàu đẩy mình ra ngoài!`);
    if (taskTotal() && taskDone() >= taskTotal()) return endGame('crew', 'Phi hành đoàn đã hoàn thành toàn bộ nhiệm vụ!');
    if (imps === 0) return endGame('crew', 'Toàn bộ Kẻ Giả Mạo đã bị đẩy ra ngoài!');
    if (imps >= crew) return endGame('imp', 'Kẻ Giả Mạo đã áp đảo phi hành đoàn.');
    return false;
  }
  function endGame(side, why) {
    if (phase === 'over') return true;
    const add = hooks.score(side, P);
    lastOver = { t: 'over', side, why, B: hooks.board(), add, imps: P.filter(p => p.imp).map(p => p.id), sh: P.filter(p => p.sheriff).map(p => p.id), jt: P.filter(p => p.jester).map(p => p.id) };
    hooks.bcast(lastOver);
    phase = 'over'; winner = side; evt = null; meeting = null;
    clearTimers();
    return true;
  }

  // ── hạn nhiệm vụ: phi hành gia (người thật) quá IDLE_T giây không làm xong cái nào thì bị loại ──
  const idleOn = p => !!p && !p.dead && !p.imp && !p.jester && !p.bot && p.tasks.some(t => !t.done);
  const idleReset = p => { p.idleT = 0; p.idleWarn = false; };
  function idleTick(dt) {
    for (const p of P) {
      if (!idleOn(p)) continue;
      p.idleT = (p.idleT || 0) + dt;
      if (p.idleT >= IDLE_T) { idleOut(p); if (phase !== 'play') return; }
    }
  }
  function idleOut(p) {
    p.dead = true; p.vx = p.vy = 0; idleReset(p);
    hooks.bcast({ t: 'idle', v: p.id });
    checkWin();
  }

  // ── luật: giết, bắn, phá hoại ──
  function kill(k, v) {
    if (inBunk(v) || inBunk(k)) return;
    v.dead = true; v.vx = v.vy = 0; v.path = []; v.state = 'idle';
    bodies.push({ x: v.x, y: v.y, ci: v.ci, id: v.id, t: T(), killer: k.id });
    k.kills = (k.kills | 0) + 1;
    if (!(k.remote && !k.bot) && canStand(v.x + 8, v.y)) place(k, v.x + 8, v.y);
    k.killCd = KILL_CD;
    hooks.bcast({ t: 'kill', v: v.id, k: k.id });
    const room = roomName(v.x, v.y);
    for (const w of alive()) if (w !== k && w !== v && sees(w, k, 0.95)) { w.saw.push({ k: k.id, v: v.id, room, kind: 'kill' }); w.sus[k.id] = (w.sus[k.id] || 0) + 200; }
    checkWin();
  }
  function shoot(s, v) {
    s.ammo = 0; s.path = []; s.state = 'idle';
    const ok = !!v.imp || !!v.jester, die = q => { q.dead = true; q.vx = q.vy = 0; q.path = []; q.state = 'idle'; q.vent = -1; bodies.push({ x: q.x, y: q.y, ci: q.ci, id: q.id, t: T(), killer: s.id, shot: true }); };
    die(v); if (!ok) die(s); else s.kills = (s.kills | 0) + 1;
    hooks.bcast({ t: 'shot', s: s.id, v: v.id, ok });
    checkWin();
  }
  function witnessVent(p) { for (const w of alive()) if (w !== p && !w.imp && sees(w, p, 0.9)) { w.saw.push({ k: p.id, room: roomName(p.x, p.y), kind: 'vent' }); w.sus[p.id] = (w.sus[p.id] || 0) + 200; } }
  function doSabotage(kind, by) {
    if (sabo || evt || saboCd > 0 || phase !== 'play') return;
    hooks.bcast({ t: 'sabo', kind });
    sabo = { kind, t: saboT0(kind), by: by.id, fixing: 0, left: SABO_FIX[kind].slice(), both: 0 }; for (const p of P) p.grip = null;
    saboCd = SABO_CD;
    const st = SABO_FIX[kind], crewBots = alive().filter(p => p.bot && !p.imp);
    const go = (b, id) => { b.fix = true; b.fixAt = id; b.state = 'fix'; b.path = pathTo(b, FIX[id]); b.timer = 0; };
    if (kind === 'o2') crewBots.sort((a, b) => (dist(a, FIX[st[0]]) - dist(a, FIX[st[1]])) - (dist(b, FIX[st[0]]) - dist(b, FIX[st[1]]))).forEach((b, k, all) => go(b, st[k < all.length / 2 ? 0 : 1]));
    else { crewBots.sort((a, b) => dist(a, FIX[st[0]]) - dist(b, FIX[st[0]])); (kind === 'reactor' ? crewBots : crewBots.slice(0, 2)).forEach(b => go(b, st[0])); }
  }
  function fixSabotage(id) {
    if (!sabo) return;
    const left = saboLeft(); if (id && left.length > 1) {
      if (!left.includes(id)) return;
      sabo.left = left.filter(x => x !== id);
      hooks.bcast({ t: 'fixpart', s: id });
      return;
    }
    const kind = sabo.kind; sabo = null;
    hooks.bcast({ t: 'fixed', kind });
    for (const p of P) { p.grip = null; if (p.fix) { p.fix = false; p.state = 'idle'; p.path = []; } }
  }
  function o2Held(id) {
    if (!sabo || sabo.kind !== 'o2') return false;
    return P.some(p => !p.dead && p.grip === id && p.vent < 0 && dist(p, FIX[id]) < USE_RANGE + 70);
  }
  function o2Tick(dt) {
    if (!sabo || sabo.kind !== 'o2') return;
    const both = o2Held('o2a') && o2Held('o2b');
    sabo.both = both ? (sabo.both || 0) + dt : Math.max(0, (sabo.both || 0) - dt * 2);
    if (sabo.both >= O2_HOLD) { sabo.left = ['o2a']; fixSabotage('o2a'); }
  }

  // ── thảm hoạ giữa ván ──
  const shelClear = (x, y) => {
    for (let dy = -64; dy <= 36; dy += 8) for (let dx = -54; dx <= 54; dx += 9) if (!geo.walkable(x + dx, y + dy)) return false;
    const pt = { x, y };
    return dist(pt, BUTTON) > 170 && !TASKS.some(t => dist(t, pt) < 80) && !Object.values(FIX).some(f => dist(f, pt) < 80)
      && !VENTS.some(v => Math.hypot(v[0] - x, v[1] - y) < 75);
  };
  function cornerSpots(r) {
    const [rx, ry, rw, rh] = r.r, L = rx + 56, Rt = rx + rw - 56, Tp = ry + 70, B = ry + rh - 40, out = [];
    for (const [cx, cy, sx, sy] of shuffle([[L, Tp, 1, 1], [Rt, Tp, -1, 1], [L, B, 1, -1], [Rt, B, -1, -1]])) {
      let hit = null;
      for (let d = 0; d <= 160 && !hit; d += 10) for (let a = 0; a <= d && !hit; a += 10) {
        for (const [ox, oy] of [[a, d - a], [d - a, a]]) { const x = cx + sx * ox, y = cy + sy * oy; if (x >= L && x <= Rt && y >= Tp && y <= B && shelClear(x, y)) { hit = { x: Math.round(x), y: Math.round(y) }; break; } }
      }
      if (hit) out.push(hit);
    }
    return out;
  }
  function makeShelters(n) {
    const rooms = shuffle(ROOMS.slice()), cand = new Map(rooms.map(r => [r, cornerSpots(r)])), out = [];
    const add = (r, gap) => { const c = cand.get(r).find(c => out.every(o => dist(o, c) > gap)); if (c) { out.push({ x: c.x, y: c.y, by: -1 }); cand.get(r).splice(cand.get(r).indexOf(c), 1); return true; } return false; };
    for (const r of rooms) if (out.length < n) add(r, 200);
    for (const gap of [200, 140]) for (const r of rooms) if (out.length < n) add(r, gap);
    return out;
  }
  function claimShelters() {
    for (const s of evt.sp) { const p = P[s.by]; if (s.by >= 0 && !(p && !p.dead)) s.by = -1; }
    for (const s of evt.sp) if (s.by < 0) {
      const q = alive().filter(p => p.vent < 0 && dist(p, s) < SHEL_R && !evt.sp.some(o => o.by === p.id)).sort((a, b) => dist(a, s) - dist(b, s))[0];
      if (q) { s.by = q.id; place(q, s.x, s.y); q.path = []; q.vx = q.vy = 0; }
    }
  }
  function evtTick(dt) {
    for (const p of P) if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
    if (!evt) {
      if (evtUsed >= EVT_N || !evtOn() || sabo || gameLeft > timeMin() * 60 * (EVT_N - evtUsed) / (EVT_N + 1) || evtLast - gameLeft < 30) return;
      return startEvt();
    }
    evt.t = Math.max(0, evt.t - dt);
    if (evt.st === 'warn') { claimShelters(); if (evt.t <= 0) evtHit(); }
    else if (evt.t <= 0) evtEnd();
  }
  function startEvt() {
    evtUsed++;
    evt = { st: 'warn', t: EVT_WARN, sp: makeShelters(alive().length + 2) };
    for (const p of P) if (p.imp) p.killCd = 0;
    hooks.bcast({ t: 'evt', st: 'warn', tt: evt.t, sp: evt.sp.map(s => [s.x, s.y]) });
    botsShelter();
  }
  function evtHit() {
    claimShelters();
    const safe = new Set(evt.sp.filter(s => s.by >= 0).map(s => s.by)), hurt = [];
    for (const p of alive()) {
      if (safe.has(p.id) || p.imp) continue;
      const done = p.imp || p.jester ? [] : p.tasks.filter(t => t.done), t = done.length ? pick(done) : null;
      if (t) t.done = false;
      p.stun = EVT_STUN; if (p.bot) { p.path = []; p.state = 'idle'; }
      hurt.push([p.id, t ? t.id : -1]);
    }
    evt.st = 'hit'; evt.t = EVT_HIT;
    hooks.bcast({ t: 'evt', st: 'hit', tt: evt.t, hurt });
  }
  function evtEnd() {
    evt = null; evtLast = gameLeft;
    for (const p of P) if (p.imp) p.killCd = Math.max(p.killCd, EVT_SAFE);
    for (const p of P) if (p.bot && p.state === 'shelter') { p.state = 'idle'; p.path = []; }
    hooks.bcast({ t: 'evt', st: 'end' });
  }
  function botsShelter() {
    const taken = new Set();
    for (const b of alive().filter(p => p.bot && !p.imp).sort(() => Math.random() - .5)) {
      b.fix = false;
      const k = evt.sp.map((s, i) => i).filter(i => !taken.has(i)).sort((x, y) => dist(b, evt.sp[x]) - dist(b, evt.sp[y]))[0];
      b.shel = k; if (k === undefined) continue; taken.add(k);
      goTo(b, evt.sp[k], 'shelter');
    }
  }
  function botShelter(b) {
    if (b.stun > 0 || inBunk(b)) { b.path = []; return true; }
    let s = evt.sp[b.shel];
    if (!s || (s.by >= 0 && s.by !== b.id)) {
      const mine = new Set(alive().filter(p => p.bot && p !== b).map(p => p.shel));
      const k = evt.sp.map((x, i) => i).filter(i => evt.sp[i].by < 0 && !mine.has(i)).sort((x, y) => dist(b, evt.sp[x]) - dist(b, evt.sp[y]))[0];
      if (k === undefined) { b.path = []; return true; }
      b.shel = k; s = evt.sp[k]; b.path = [];
    }
    if (b.imp && evt.st === 'warn' && b.killCd <= 0) {
      const v = alive().find(q => q !== b && !q.imp && q.vent < 0 && !inBunk(q) && !inBunk(b) && dist(b, q) < KILL_RANGE - 10 && losClear(b, q) && !alive().some(w => w !== b && w !== q && !w.imp && (sees(w, q, 0.95) || sees(w, b, 0.95))));
      if (v) { kill(b, v); b.path = []; }
    }
    if (dist(b, s) > 10 && (!b.path.length || b.state !== 'shelter')) goTo(b, s, 'shelter');
    return true;
  }
  function impEvt(b) {
    if (b.stun > 0) { b.path = []; return; }
    const prey = alive().filter(q => q !== b && !q.imp && q.vent < 0 && !inBunk(q));
    if (b.killCd <= 0) {
      const v = prey.find(q => dist(b, q) < KILL_RANGE - 10 && losClear(b, q) && !alive().some(w => w !== b && w !== q && !w.imp && w.stun <= 0 && (sees(w, q, 0.95) || sees(w, b, 0.95))));
      if (v) { kill(b, v); b.path = []; return; }
    }
    const t = prey.sort((x, y) => (x.stun > 0 ? 0 : 1) - (y.stun > 0 ? 0 : 1) || dist(b, x) - dist(b, y))[0];
    if (t && dist(b, t) < 700 && (!b.path.length || Math.random() < .3)) goTo(b, t, 'hunt');
  }

  // ── máy chơi ──
  function moveBody(p, dx, dy) {
    if (p.dead) { p.x = clamp(p.x + dx, 20, MAP_W - 20); p.y = clamp(p.y + dy, 20, MAP_H - 20); return; }
    const ok = (x, y) => canStandZ(x, y, 0);
    if (ok(p.x + dx, p.y)) p.x += dx; else { for (let s = Math.abs(dx); s > 0.5; s /= 2) if (ok(p.x + Math.sign(dx) * s, p.y)) { p.x += Math.sign(dx) * s; break; } }
    if (ok(p.x, p.y + dy)) p.y += dy; else { for (let s = Math.abs(dy); s > 0.5; s /= 2) if (ok(p.x, p.y + Math.sign(dy) * s)) { p.y += Math.sign(dy) * s; break; } }
  }
  function botStep(b, dt) {
    if (b.vent >= 0) {
      b.ventT -= dt; if (b.ventT <= 0) { const g = VENTS[b.vent][2], list = VENTS.map((v, k) => k).filter(k => VENTS[k][2] === g && k !== b.vent); const v = pick(list); b.x = VENTS[v][0]; b.y = VENTS[v][1]; b.vent = -1; witnessVent(b); b.path = []; b.state = 'idle'; }
      return;
    }
    if (b.stun > 0) { b.vx = b.vy = 0; return; }
    b.think -= dt;
    if (b.think <= 0) { b.think = 0.25 + Math.random() * 0.15; botThink(b); }
    if (b.path.length) {
      const t = b.path[0], d = dist(b, t), sp = (b.dead ? BOT_SPEED * 1.3 : BOT_SPEED) * (evt && evt.st === 'hit' && !b.dead && !b.imp ? .6 : 1) * dt, x0 = b.x, y0 = b.y;
      if (d <= sp + 1) { b.x = t.x; b.y = t.y; b.path.shift(); if (!b.path.length) b.vx = b.vy = 0; }
      else { const dx = (t.x - b.x) / d * sp, dy = (t.y - b.y) / d * sp; if (b.dead) { b.x += dx; b.y += dy; } else moveBody(b, dx, dy); if (Math.abs(dx) > 0.01) b.dir = dx > 0 ? 1 : -1; }
      b.vx = (b.x - x0) / dt; b.vy = (b.y - y0) / dt;
      b.stuck = b.path.length && Math.hypot(b.x - x0, b.y - y0) < sp * 0.3 ? (b.stuck || 0) + dt : 0;
      if (b.stuck > 0.6) { b.path = b.target ? pathTo(b, b.target) : []; b.stuck = 0; }
    } else b.vx = b.vy = 0;
  }
  function goTo(b, pt, state) { b.target = { x: pt.x, y: pt.y }; b.path = b.dead ? [{ x: pt.x, y: pt.y }] : pathTo(b, pt); b.state = state; b.timer = 0; }
  function botThink(b) {
    const now = T();
    const rn = roomAt(b.x, b.y); if (rn && (!b.lastRooms.length || b.lastRooms[b.lastRooms.length - 1].id !== rn.id)) { b.lastRooms.push({ id: rn.id, t: now }); if (b.lastRooms.length > 4) b.lastRooms.shift(); }
    if (b.dead) {
      if (!b.path.length && Math.random() < 0.03) { const r = pick(ROOMS); goTo(b, { x: r.r[0] + r.r[2] / 2, y: r.r[1] + r.r[3] / 2 }, 'wander'); }
      return;
    }
    if (evt) { if (b.imp) impEvt(b); else botShelter(b); return; }
    if (sabo && b.fix && !b.imp) {
      const left = saboLeft(); if (!left.includes(b.fixAt)) { b.fixAt = left.slice().sort((x, y) => dist(b, FIX[x]) - dist(b, FIX[y]))[0]; b.path = []; b.timer = 0; }
      const f = FIX[b.fixAt];
      if (dist(b, f) < USE_RANGE + 10) { b.path = []; if (sabo.kind === 'o2') b.grip = b.fixAt; else { b.timer += 0.3; if (b.timer > 4) { b.timer = 0; fixSabotage(b.fixAt); } } }
      else if (b.grip) b.grip = null;
      else if (!b.path.length || b.state !== 'fix') goTo(b, f, 'fix');
      return;
    }
    if (b.sheriff && b.ammo > 0 && b.shootCd <= 0) {
      const t = alive().filter(q => q !== b && q.vent < 0 && (b.sus[q.id] || 0) >= 140 && dist(b, q) < 320 && losClear(b, q)).sort((x, y) => dist(b, x) - dist(b, y))[0];
      if (t) { if (dist(b, t) < SHOOT_RANGE - 10) shoot(b, t); else goTo(b, t, 'hunt'); return; }
    }
    const body = bodies.find(d => dist(b, d) < 160 && now - d.t > 700 && losClear(b, d));
    if (body && (!b.imp ? Math.random() < 0.6 : Math.random() < 0.08)) { startMeeting(b, body); return; }
    if (b.imp) return impThink(b);
    if (b.state === 'doing') { b.timer += 0.3; if (b.timer > b.need) { const t = b.tasks.find(t => t.id === b.target.id); if (t) t.done = true; b.state = 'idle'; checkWin(); } return; }
    if (!b.path.length) {
      if (b.state === 'task' && b.target && dist(b, b.target) < 40) { b.state = 'doing'; b.timer = 0; b.need = 4 + Math.random() * 5; return; }
      const t = b.tasks.find(t => !t.done);
      if (t) { goTo(b, TASKS[t.id], 'task'); b.target.id = t.id; }
      else { const r = pick(ROOMS); goTo(b, { x: r.r[0] + rnd(30, r.r[2] - 30), y: r.r[1] + rnd(30, r.r[3] - 30) }, 'wander'); }
    }
  }
  function impThink(b) {
    if (b.killCd <= 0) {
      const victims = alive().filter(q => q !== b && !q.imp && q.vent < 0 && !inBunk(q) && dist(b, q) < 260 && losClear(b, q));
      const safe = q => !alive().some(w => w !== b && w !== q && !w.imp && (sees(w, q, 0.95) || sees(w, b, 0.95)));
      const v = victims.filter(safe).sort((a, c) => dist(b, a) - dist(b, c))[0];
      if (v) { if (dist(b, v) < KILL_RANGE - 10) { kill(b, v); b.path = []; b.state = 'idle';
          const vi = VENTS.findIndex(vt => Math.hypot(vt[0] - b.x, vt[1] - b.y) < 90); if (vi >= 0 && Math.random() < 0.5) { b.vent = vi; b.ventT = 2 + Math.random() * 3; witnessVent(b); } else { const r = pick(ROOMS); goTo(b, { x: r.r[0] + r.r[2] / 2, y: r.r[1] + r.r[3] / 2 }, 'wander'); }
          return; }
        if (b.state !== 'hunt' || !b.path.length || Math.random() < 0.5) { goTo(b, v, 'hunt'); } return; }
    }
    if (!sabo && saboCd <= 0 && Math.random() < 0.08) { const r = Math.random(); doSabotage(r < 0.45 ? 'lights' : r < 0.75 ? 'reactor' : 'o2', b); return; }
    if (b.state === 'doing') { b.timer += 0.3; if (b.timer > b.need) { b.state = 'idle'; } return; }
    if (!b.path.length) {
      if (b.state === 'task' && b.target && dist(b, b.target) < 40) { b.state = 'doing'; b.timer = 0; b.need = 2 + Math.random() * 3; return; }
      const t = pick(TASKS); goTo(b, t, 'task'); b.target.id = t.id;
    }
  }

  // ── họp & bỏ phiếu ──
  function startMeeting(reporter, body) {
    if (phase !== 'play') return;
    phase = 'meeting';
    for (const p of P) { if (p.vent >= 0) p.vent = -1; p.path = []; p.state = 'idle'; p.vx = p.vy = 0; }
    if (timedSabo()) sabo = null;
    const victim = body ? P[body.id] : null, room = body ? roomName(body.x, body.y) : null;
    progShown = realPct();
    meeting = { reporter, body, victim, room, t: 0, votes: {}, picked: null, chat: [], acc: {}, lines: [], phaseV: 'talk', talkT: 25, voteT: 45, nextTalk: 3, botLines: 0, allAt: null };
    if (body) for (const w of alive().filter(p => p.bot)) {
      for (const o of alive()) if (o !== reporter && o !== w && dist(o, body) < 220) { w.sus[o.id] = (w.sus[o.id] || 0) + 25; w.near = w.near || []; w.near.push(o.id); }
      if (reporter !== w) w.sus[reporter.id] = (w.sus[reporter.id] || 0) + 6;
    }
    hooks.bcast({ t: 'meet', r: reporter.id, v: victim ? victim.id : -1, room, bx: body ? Math.round(body.x) : -1, by: body ? Math.round(body.y) : -1, talkT: meeting.talkT, voteT: meeting.voteT, pr: progShown });
    buildChat();
  }
  function buildChat() {
    const L = [], m = meeting, bots = alive().filter(p => p.bot);
    const say = (p, text, fx) => L.push({ p, text, fx });
    if (m.body) say(m.reporter, `Tôi tìm thấy xác ${m.victim.name} ở ${m.room}!`); else say(m.reporter, 'Có chuyện khả nghi, mọi người tập trung!');
    for (const w of bots) for (const s of w.saw) {
      if (s.told) continue; s.told = true;
      const k = P[s.k]; if (k.dead) continue;
      if (s.kind === 'kill') say(w, `TÔI THẤY ${k.name.toUpperCase()} GIẾT ${P[s.v].name} ở ${s.room}!!`, () => { for (const o of bots) if (o !== w && !o.imp) o.sus[k.id] = (o.sus[k.id] || 0) + 120; });
      else say(w, `Tôi thấy ${k.name} chui ống thông gió ở ${s.room}! Chắc chắn là giả mạo!`, () => { for (const o of bots) if (o !== w && !o.imp) o.sus[k.id] = (o.sus[k.id] || 0) + 120; });
    }
    for (const w of bots) { if (!w.near || !w.near.length) continue; const o = P[pick(w.near)]; w.near = []; if (!o.dead && Math.random() < 0.7) say(w, `${o.name} đứng ngay cạnh xác ở ${m.room}...`, () => { for (const q of bots) if (q !== w && !q.imp) q.sus[o.id] = (q.sus[o.id] || 0) + 20; }); }
    for (const w of shuffle(bots).slice(0, 2)) { const r = w.lastRooms[w.lastRooms.length - 1]; if (!r) continue; const o = alive().find(q => q !== w && q.lastRooms.length && q.lastRooms[q.lastRooms.length - 1].id === r.id); if (o && !w.imp) say(w, `Tôi ở ${ROOMS.find(x => x.id === r.id).name} với ${o.name}, ${o.bot ? o.name : 'bạn ấy'} ổn.`, () => { for (const q of bots) if (!q.imp) q.sus[o.id] = Math.max(0, (q.sus[o.id] || 0) - 20); }); }
    const jb = bots.find(b => b.jester);
    if (jb && Math.random() < 0.75) say(jb, pick(['Hehe… biết đâu tôi là Kẻ Giả Mạo thật 😏', 'Tôi chẳng làm nhiệm vụ nào cả, thì sao nào?', 'Bỏ phiếu cho tôi đi, dám không?', 'Lúc nãy tôi đứng gần xác thật đấy.', 'Tôi không nói tôi ở đâu đâu.']), () => { for (const o of bots) if (o !== jb) o.sus[jb.id] = (o.sus[jb.id] || 0) + 35; });
    const fillers = ['Chưa đủ bằng chứng, bỏ phiếu trắng đi.', 'Ai ở phòng Điện lúc nãy?', 'Mất điện tôi chẳng thấy gì cả.', 'Tôi làm nhiệm vụ ở Kho suốt.', 'Nghi quá... mọi người lúc nãy ở đâu?', 'Đừng bỏ phiếu bừa nhé.'];
    for (const w of shuffle(bots).slice(0, 2)) if (!L.some(l => l.p === w)) say(w, pick(fillers));
    m.lines = L.slice(0, 7);
    m.lines.forEach((l, k) => { l.at = 0.6 + k * (m.talkT * .6) / Math.max(1, m.lines.length); });
    for (const b of bots) b.voteAt = m.talkT + 3 + Math.random() * 16;
  }
  function addChat(p, text, depth = 0) {
    hooks.bcast({ t: 'chat', p: p.id, text });
    if (phase === 'meeting' && meeting && meeting.phaseV !== 'done') botsHear(p, text, depth);
  }
  const normTx = s => ' ' + String(s).toLowerCase().normalize('NFC').replace(/\?/g, ' ? ').replace(/[^\p{L}\p{N}?]+/gu, ' ').trim() + ' ';
  const COMMON = [' bạn ', ' tôi ', ' mình ', ' ai ', ' người '];
  const mentioned = text => { const t = normTx(text); return P.filter(p => { const n = normTx(p.name); return (n.trim() && !COMMON.includes(n) && t.includes(n)) || t.includes(normTx(COLORS[p.ci][0])); }); };
  const lastRoomOf = b => { const r = b.lastRooms[b.lastRooms.length - 1]; return r ? ROOMS.find(x => x.id === r.id).name : roomName(b.x, b.y); };
  const taskOf = b => { const t = b.imp ? null : b.tasks.filter(x => x.done).pop(); return t ? TASKS[t.id].n : b.imp ? pick(TASKS).n : null; };
  const buddyOf = b => { const r = b.lastRooms[b.lastRooms.length - 1]; return r ? alive().find(q => q !== b && q.lastRooms.length && q.lastRooms[q.lastRooms.length - 1].id === r.id) : null; };
  const sus = (o, x, v) => { o.sus[x.id] = Math.max(0, (o.sus[x.id] || 0) + v); };
  const crewBots = () => alive().filter(o => o.bot && !o.imp);
  function botSay(p, text, delay, depth = 0, fx) {
    const m = meeting; if (!m || p.dead || m.phaseV === 'done' || m.botLines >= 48) return;
    m.said = m.said || new Set(); const key = p.id + '|' + text; if (m.said.has(key)) return; m.said.add(key);
    m.botLines++; p.lastSay = m.t + delay; m.lines.push({ p, text, at: m.t + delay, depth, fx });
  }
  function botsHear(sp, text, depth) {
    const m = meeting; if (depth >= 4) return;
    const t = normTx(text), q = / \? | đâu | làm gì | sao | giải thích /.test(t) && !/ nghi | giết | bỏ /.test(t);
    const pos = / ổn | an toàn | vô tội | không phải | tin | sạch | cảm ơn | với | đi cùng | ở đó | nói chuẩn | nói đúng /.test(t) && !/ nghi | giết | bỏ phiếu | mới là | tố | tật | lạc hướng | một mình | bằng chứng | đáng | không phải tôi | hỏi /.test(t);
    const ask = / hỏi [^?]* xem /.test(t);
    const hit = mentioned(text).filter(b => b !== sp && !b.dead);
    if (!hit.length) return;
    for (const x of hit) for (const o of crewBots()) if (o !== x && o !== sp && (o.sus[sp.id] || 0) < 50) sus(o, x, pos ? -8 : q ? 2 : 9);
    for (const b of hit.filter(b => b.bot).slice(0, 2)) {
      if (sp.bot && m.t - (b.lastReply ?? -9) < 2) continue;
      b.lastReply = m.t; ask ? botConfirm(b, sp) : botReply(b, sp, pos, q, depth + 1);
    }
    if (pos || q || ask || Math.random() > .5) return;
    const x = hit[0], o = pick(alive().filter(o => o.bot && o !== sp && o !== x && m.t - (o.lastSay ?? -9) > 2).concat([null]));
    if (!o) return;
    const d = 2.6 + Math.random() * 1.6;
    if (o.imp && x.imp) botSay(o, `Khoan, ${x.name} ở ${x.fake && x.fake.m === m ? x.fake.r : lastRoomOf(x)} với tôi mà, ${x.name} vô tội.`, d, 9, () => { for (const c of crewBots()) sus(c, x, -10); });
    else if (o.imp) botSay(o, pick([`Đúng, ${x.name} khả nghi thật.`, `Tôi cũng thấy ${x.name} lạ lắm.`, `Đồng ý, bỏ ${x.name} đi.`]), d, depth + 1);
    else if ((o.sus[x.id] || 0) >= 30) botSay(o, pick([`Đồng ý, tôi cũng nghi ${x.name}.`, `${x.name} khả nghi thật, lúc nãy đi một mình.`]), d, depth + 1);
    else if (buddyOf(o) === x) botSay(o, `Không phải ${x.name} đâu, lúc nãy ${x.name} ở ${lastRoomOf(o)} với tôi.`, d, depth + 1, () => { for (const c of crewBots()) if (c !== o) sus(c, x, -15); });
    else botSay(o, pick([`${x.name} giải thích đi?`, `${sp.name} có bằng chứng không? Đừng đổ oan ${x.name}.`, `${x.name} lúc nãy ở đâu?`]), d, depth + 1);
  }
  function botConfirm(b, sp) {
    const d = 1 + Math.random() * 1.2;
    if (!b.imp && buddyOf(b) === sp) botSay(b, `Đúng, ${sp.name} ở ${lastRoomOf(b)} với tôi.`, d, 9, () => { for (const c of crewBots()) if (c !== b) sus(c, sp, -12); });
    else if (b.imp && !sp.imp) botSay(b, `Tôi có thấy ${sp.name} ở đó đâu?`, d, 9, () => { for (const c of crewBots()) if (Math.random() < .5) sus(c, sp, 10); });
    else if (b.imp) botSay(b, `Đúng, ${sp.name} ở với tôi.`, d, 9, () => { for (const c of crewBots()) sus(c, sp, -8); });
    else botSay(b, `Tôi không để ý ${sp.name} lắm.`, d, 9);
  }
  function botReply(b, sp, pos, q, depth) {
    const d = 1 + Math.random() * 1.4, room = lastRoomOf(b), task = taskOf(b), buddy = buddyOf(b);
    if (pos) return botSay(b, pick([`Cảm ơn ${sp.name}!`, 'Đúng vậy, tôi vô tội mà.', `${sp.name} nói chuẩn.`]), d, 9);
    const saw = b.saw.find(x => x.k === sp.id);
    if (saw && !b.imp) return botSay(b, `Chính ${sp.name} ${saw.kind === 'kill' ? 'giết người' : 'chui ống gió'}, tôi thấy tận mắt!`, d, depth, () => { for (const c of crewBots()) if (c !== b) sus(c, sp, 60); });
    if (b.imp) {
      const fake = b.fake && b.fake.m === meeting ? b.fake.r : (b.fake = { m: meeting, r: pick(ROOMS.filter(r => r.name !== (meeting.room || ''))).name }).r;
      if (q) botSay(b, pick([`Tôi ở ${fake}, làm ${task}.`, `Lúc nãy tôi ở ${fake} mà.`, `Tôi ở ${fake} suốt, làm ${task}.`]), d, depth);
      else botSay(b, pick([`Vô lý! Tôi ở ${fake} cả buổi. ${sp.name} tố tôi để đánh lạc hướng đấy!`, `${sp.name} đổ tội cho tôi nhanh thế, có tật giật mình à?`, `Không phải tôi. ${sp.name} mới là người đi một mình suốt.`, `Tôi đang làm ${task} ở ${fake}. ${sp.name} nói xem lúc đó bạn ở đâu?`]), d, depth,
        () => { for (const c of crewBots()) if (Math.random() < .35) sus(c, sp, 12); });
      const mate = alive().find(o => o.bot && o.imp && o !== b);
      if (mate && !q && Math.random() < .6) botSay(mate, `Tôi đi cùng ${b.name} ở ${fake}, ${b.name} vô tội.`, d + 2, 9, () => { for (const c of crewBots()) sus(c, b, -8); });
      return;
    }
    const where = pick([`Tôi ở ${room}${task ? ` làm ${task}` : ''}`, `Lúc nãy tôi ở ${room}${task ? `, vừa xong ${task}` : ''}`, `Tôi ở ${room} suốt${task ? `, làm ${task}` : ''}`]);
    if (q) botSay(b, `${where}.${buddy ? ` Có ${buddy.name} ở đó nữa.` : ''}`, d, depth);
    else botSay(b, pick(['Không phải tôi!', 'Oan quá!', 'Tôi vô tội!']) + ` ${where}.` + ((b.sus[sp.id] || 0) >= 35 ? ` ${sp.name} tố tôi làm gì, chính ${sp.name} mới đáng nghi!` : buddy ? ` Hỏi ${buddy.name} xem.` : ` ${sp.name} có bằng chứng gì không?`), d, depth,
      () => { for (const c of crewBots()) if (c !== b) sus(c, b, -6); });
    if (buddy && buddy.bot && !buddy.imp && !q) botSay(buddy, `Đúng, ${b.name} ở ${room} với tôi.`, d + 2.2, 9, () => { for (const c of crewBots()) if (c !== buddy) sus(c, b, -18); });
  }
  function botChatter() {
    const m = meeting, bots = alive().filter(b => b.bot && m.t - (b.lastSay ?? -9) > 3);
    if (!bots.length) return;
    const b = pick(bots), others = alive().filter(o => o !== b);
    let top = null, tv = 0;
    for (const o of others) { let v = (b.sus[o.id] || 0) + Math.random() * 8; if (b.imp) v = o.imp ? -99 : v + 18 + (o.sus[b.id] || 0) * .4; if (v > tv) { tv = v; top = o; } }
    if (top && tv >= 30) return botSay(b, pick([`Tôi vẫn nghi ${top.name} nhất.`, `${top.name} giải thích đi, lúc nãy ở đâu?`, `Bỏ phiếu ${top.name} đi mọi người.`, `${top.name} cứ im im, khả nghi lắm.`, `Lúc nãy tôi thấy ${top.name} đi một mình ở ${lastRoomOf(top)}.`]), .2);
    if (Math.random() < .5) { const x = pick(others); return botSay(b, pick([`${x.name} ơi, lúc nãy bạn ở đâu?`, `${x.name} làm nhiệm vụ gì rồi?`]), .2); }
    const fill = ['Chưa đủ bằng chứng thì bỏ phiếu trắng thôi.', 'Ai ở phòng Điện lúc nãy?', 'Đừng bỏ phiếu bừa nhé.', 'Mọi người nói rõ lúc nãy ở đâu đi.', 'Có ai thấy ai chui ống gió không?', 'Tôi làm nhiệm vụ suốt, chẳng thấy gì.'];
    if (m.victim) fill.push(`${m.victim.name} chết ở ${m.room}, ai vừa đi qua đó?`, `Ai ở gần ${m.room} nhất?`);
    botSay(b, pick(fill), .2);
  }
  function accuse(h, p) {
    const m = meeting; if (!m || m.phaseV === 'done' || h.dead || p.dead || m.acc[h.id] === p.id) return;
    m.acc[h.id] = p.id;
    addChat(h, `Tôi nghi ${p.name}! Lúc nãy ${p.name} ở ${roomName(p.x, p.y)}.`);
    for (const b of alive().filter(q => q.bot && !q.imp)) if ((b.sus[h.id] || 0) < 60) b.sus[p.id] = (b.sus[p.id] || 0) + 30;
  }
  function botVote(b) {
    const t = botChoice(b); castVote(b, t);
    b.revoteAt = meeting.t + 4 + Math.random() * 9;
    if (t && Math.random() < .55) botSay(b, pick([`Tôi bỏ phiếu cho ${t.name}.`, `Phiếu của tôi: ${t.name}.`]), .3);
    else if (!t && Math.random() < .3) botSay(b, 'Tôi bỏ phiếu trắng.', .3);
  }
  function botRevote(b) {
    const m = meeting; b.revoteAt = Infinity;
    const cur = m.votes[b.id], t = botChoice(b), nv = t ? t.id : -1;
    if (nv === cur || (t && cur >= 0 && (b.sus[t.id] || 0) < (b.sus[cur] || 0) + 25 && !b.imp)) return;
    castVote(b, t);
    botSay(b, t ? `Tôi đổi phiếu, giờ bỏ cho ${t.name}.` : 'Nghĩ lại thì tôi chuyển sang phiếu trắng.', .2);
  }
  function botChoice(b) {
    const m = meeting, cands = alive().filter(p => p !== b);
    let best = null, bv = -Infinity;
    for (const c of cands) {
      let v = (b.sus[c.id] || 0) + Math.random() * 10;
      if (b.imp) v = c.imp ? -999 : v + 45;
      for (const [h, t] of Object.entries(m.acc)) if (t === c.id && !b.imp && (b.sus[h] || 0) < 60) v += 30;
      if (v > bv) { bv = v; best = c; }
    }
    return bv >= 60 ? best : (b.imp ? best : Math.random() < 0.2 ? best : null);
  }
  function castVote(voter, target) {
    const m = meeting, v = target ? target.id : -1; if (!m || m.phaseV === 'done' || voter.dead || m.votes[voter.id] === v) return;
    m.votes[voter.id] = v;
    hooks.bcast({ t: 'voted', v: voter.id });
  }
  function cancelVote(voter) {
    const m = meeting; if (!m || m.phaseV === 'done' || m.votes[voter.id] === undefined) return;
    delete m.votes[voter.id];
    hooks.bcast({ t: 'unvoted', v: voter.id });
  }
  function finishVotes() {
    const m = meeting; if (m.phaseV === 'done') return; m.phaseV = 'done';
    const tally = {}; for (const v of Object.values(m.votes)) tally[v] = (tally[v] || 0) + 1;
    let top = -1, tv = -1, tie = false;
    for (const [k, n] of Object.entries(tally)) { if (n > tv) { tv = n; top = +k; tie = false; } else if (n === tv) tie = true; }
    const ej = top >= 0 && !tie ? P[top] : null, n = impsAlive().length - (ej && ej.imp ? 1 : 0), conf = S.confirm !== false;
    if (ej && ej.imp) for (const [vid, t] of Object.entries(m.votes)) if (+t === ej.id && P[vid]) P[vid].votesOk = (P[vid].votesOk | 0) + 1;
    hooks.bcast({ t: 'reveal', votes: m.votes, ej: ej ? ej.id : -1, tie, imp: !!(ej && ej.imp && conf), jt: !!(ej && ej.jester && conf), n });
    // trình duyệt: 1,8 s hiện phiếu, rồi cảnh đẩy ra ngoài 4,2 s, rồi hết họp
    endT = hooks.later(() => {
      if (ej) { ej.dead = true; ej.ejected = true; }
      endT = hooks.later(() => { endT = null; endMeeting(); }, 4200);
    }, 1800);
  }
  function endMeeting() {
    if (phase !== 'meeting') return;
    meeting = null; bodies = [];
    for (const p of P) { p.saw = p.saw.filter(s => !s.told); p.near = []; p.killCd = Math.max(p.killCd, 12); p.shootCd = Math.max(p.shootCd, 10); p.path = []; p.state = 'idle'; p.fix = false; idleReset(p); }
    P.forEach((p, k) => { if (p.dead) return; const a = (k / P.length) * Math.PI * 2; place(p, BUTTON.x + Math.cos(a) * 95, BUTTON.y + Math.sin(a) * 70); });
    sabo = null; saboCd = Math.max(saboCd, 15);
    phase = 'play';
    if (evt && evt.st === 'warn') { evt.t = EVT_WARN; for (const sp of evt.sp) sp.by = -1; botsShelter(); }
    hooks.bcast({ t: 'meetEnd' });
    checkWin();
  }
  function meetingTick(dt) {
    const m = meeting; if (!m || m.phaseV === 'done') return;
    m.t += dt;
    for (const l of m.lines.slice()) if (!l.said && m.t >= l.at) { l.said = true; if (l.p.dead) continue; addChat(l.p, l.text, l.depth || 0); if (l.fx) l.fx(); }
    if (m.t >= m.nextTalk) { m.nextTalk = m.t + 2.2 + Math.random() * 2.2; botChatter(); }
    if (m.phaseV === 'talk') { if (m.t >= m.talkT) m.phaseV = 'vote'; return; }
    const left = m.talkT + m.voteT - m.t;
    for (const b of alive().filter(p => p.bot)) {
      if (m.votes[b.id] === undefined && m.t >= b.voteAt) botVote(b);
      else if (m.votes[b.id] !== undefined && m.t >= (b.revoteAt ?? Infinity)) botRevote(b);
    }
    const all = alive().every(p => m.votes[p.id] !== undefined);
    if (all && m.allAt == null) m.allAt = m.t; else if (!all) m.allAt = null;
    if (left <= 0 || (m.allAt != null && m.t - m.allAt >= 5)) finishVotes();
  }

  // ── mỗi bước mô phỏng ──
  function step(dt) {
    if (phase === 'play') {
      for (const p of P) { if (p.bot && !(p.dead && p.imp)) botStep(p, dt); if (p.imp) p.killCd = Math.max(0, p.killCd - dt); if (p.sheriff) p.shootCd = Math.max(0, p.shootCd - dt); }
      saboCd = Math.max(0, saboCd - dt);
      idleTick(dt); if (phase !== 'play') return;
      evtTick(dt); if (phase !== 'play') return;
      gameLeft = Math.max(0, gameLeft - dt);
      if (gameLeft <= 0) { endGame('imp', 'Hết giờ mà phi hành đoàn chưa làm xong nhiệm vụ!'); return; }
      o2Tick(dt);
      if (timedSabo()) { sabo.t -= dt; if (sabo.t <= 0) { const k = sabo.kind; sabo = null; endGame('imp', k === 'o2' ? 'Phi thuyền đã cạn oxy!' : 'Lò phản ứng đã nổ!'); } }
    } else if (phase === 'meeting') meetingTick(dt);
  }

  // ── tin nhắn từ khách ──
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const humanOf = did => P.find(q => q.cid === did && q.remote && !q.bot);
  function onPos(did, d) {
    const p = humanOf(did); if (!p) return;
    if (d.sq) { if (!(d.sq > (p.psq || 0))) return; p.psq = d.sq; }
    if (phase !== 'play' || inBunk(p)) return;
    const x = num(d.x), y = num(d.y); if (x === null || y === null) return;
    const nx = clamp(x, 0, MAP_W), ny = clamp(y, 0, MAP_H);
    if (!p.dead && !canStand(nx, ny)) return; // người sống không đứng trong tường
    p.x = p.tx = nx; p.y = p.ty = ny; p.dir = d.d < 0 ? -1 : 1; p.vx = d.m ? SPEED : 0; p.vy = 0;
    p.rvx = clamp(num(d.vx) || 0, -SPEED * 1.3, SPEED * 1.3); p.rvy = clamp(num(d.vy) || 0, -SPEED * 1.3, SPEED * 1.3); p.rAt = T();
    p.z = clamp(num(d.z) || 0, 0, FLY_MAX); p.cr = d.c ? 1 : 0; p.la = num(d.a) === null ? undefined : clamp(num(d.a), -4, 4);
    const v = p.imp && !p.dead && Number.isInteger(d.v) && d.v >= 0 && d.v < VENTS.length ? d.v : -1;
    if ((v >= 0) !== (p.vent >= 0)) { p.vent = v; if (v >= 0) place(p, VENTS[v][0], VENTS[v][1]); witnessVent(p); } else p.vent = v;
  }
  function onAct(did, d) {
    const p = humanOf(did); if (!p) return;
    if (Date.now() - (actLast[did] || 0) < 300 && d.t !== 'vote' && d.t !== 'task' && d.t !== 'grip') return;
    actLast[did] = Date.now();
    const ps = p;
    switch (d.t) {
      case 'kill': { const v = P[d.v]; if (phase === 'play' && p.imp && !p.dead && p.killCd <= 0 && p.vent < 0 && v && !v.dead && !v.imp && !inBunk(v) && !inBunk(p) && dist(ps, v) < KILL_RANGE + 60) kill(p, v); return; }
      case 'report': { const b = bodies.find(x => x.id === d.b); if (phase === 'play' && !p.dead && b && dist(ps, b) < 170) startMeeting(p, b); return; }
      case 'emerg': if (phase === 'play' && !p.dead && !sabo && p.emergency > 0 && dist(ps, BUTTON) < 160) { p.emergency--; startMeeting(p, null); } return;
      case 'sabo': if (phase === 'play' && p.imp && !p.dead && SABO_KINDS.includes(d.kind)) doSabotage(d.kind, p); return;
      case 'grip': p.grip = d.s === 'o2a' || d.s === 'o2b' ? d.s : null; return;
      case 'fix': { if (d.s === 'o2a' || d.s === 'o2b') return; const id = saboLeft().includes(d.s) ? d.s : saboLeft().length === 1 ? saboLeft()[0] : null; if (phase === 'play' && id && !p.dead && dist(ps, FIX[id]) < USE_RANGE + 70) { idleReset(p); fixSabotage(id); } return; }
      case 'shoot': { const v = P[d.v]; if (phase === 'play' && p.sheriff && p.ammo > 0 && !p.dead && p.shootCd <= 1 && p.vent < 0 && v && v !== p && !v.dead && !inBunk(v) && !inBunk(p) && dist(ps, v) < SHOOT_RANGE + 60 && losClear(ps, v)) shoot(p, v); return; }
      case 'task': { const t = p.tasks.find(x => x.id === d.id); if (t && !t.done && !p.imp && !p.jester && !p.dead && (phase === 'play' || phase === 'meeting')) { t.done = true; idleReset(p); checkWin(); } return; }
      case 'vote': if (phase === 'meeting' && meeting && meeting.phaseV !== 'done') { if (d.p === -2) { cancelVote(p); return; } const t = d.p === -1 ? null : P[d.p]; if (d.p === -1 || (t && !t.dead)) castVote(p, t); } return;
      case 'acc': { const t = P[d.p]; if (phase === 'meeting' && t && t !== p) accuse(p, t); return; }
      case 'say': { const tx = String(d.text || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (phase === 'meeting' && meeting && !p.dead && tx) addChat(p, tx); return; }
    }
  }
  // người chơi rớt mạng / bị mời ra → máy chơi thay; vào lại → trả quyền
  function takeOver(did) {
    const p = P.find(q => q.cid === did && q.remote && !q.bot); if (!p) return;
    Object.assign(p, { bot: true, path: [], state: 'idle', target: null, vx: 0, vy: 0, vent: -1, voteAt: meeting ? meeting.t + 4 : 0, grip: null });
  }
  function giveBack(did) {
    const p = P.find(q => q.cid === did && q.remote); if (!p) return null;
    if (p.bot) { p.bot = false; p.path = []; p.state = 'idle'; p.target = null; }
    p.psq = 0; delete actLast[did];
    return p;
  }

  // ── gói tin gửi khách ──
  function fullFor(p) {
    const see = p.imp || p.dead || phase === 'over', m = meeting;
    return {
      t: 'full', id: p.id, ph: phase, S, impN, mp: geo.MAP_I,
      P: P.map(q => ({ id: q.id, name: q.name, ci: q.ci, cid: q.cid, imp: see && q.imp, dead: q.dead, ej: q.ejected, x: Math.round(q.x), y: Math.round(q.y), dir: q.dir })),
      tasks: p.tasks, em: p.emergency, kc: p.killCd, sh: p.sheriff ? 1 : 0, jt: p.jester ? 1 : 0, am: p.ammo, scd: p.shootCd, sabo: sabo ? { kind: sabo.kind, t: sabo.t, left: saboLeft() } : null, sc: saboCd,
      b: bodies.map(b => [b.id, Math.round(b.x), Math.round(b.y)]), pr: hostPct(), gl: gameLeft,
      ev: evt ? { st: evt.st, t: evt.t, sp: evt.sp.map(x => [x.x, x.y, x.by]) } : null, st: p.stun || 0,
      m: m ? { pr: progShown, r: m.reporter.id, v: m.victim ? m.victim.id : -1, room: m.room, bx: m.body ? Math.round(m.body.x) : -1, by: m.body ? Math.round(m.body.y) : -1, t: m.t, phaseV: m.phaseV === 'done' ? 'vote' : m.phaseV, talkT: m.talkT, voteT: m.voteT, voted: Object.keys(m.votes).map(Number), my: m.votes[p.id] } : null,
    };
  }
  const netVel = q => (q.remote && !q.bot ? (T() - (q.rAt || 0) < 300 ? [q.rvx || 0, q.rvy || 0] : [0, 0]) : q.vent >= 0 ? [0, 0] : [q.vx || 0, q.vy || 0]);
  // ảnh chụp nhanh ~15 lần/giây tới từng người (riêng từng người: chỉ kẻ giả mạo / hồn ma mới biết ai là kẻ giả mạo)
  function snapshot() {
    if (phase !== 'play') return;
    const imps = P.filter(q => q.imp).map(q => q.id);
    snapSq++;
    const base = { t: 's', sq: snapSq, p: P.map(q => { const [vx, vy] = netVel(q); return [Math.round(q.x), Math.round(q.y), q.dir, Math.hypot(q.vx, q.vy) > 5 ? 1 : 0, q.dead ? 1 : 0, q.vent >= 0 ? 1 : 0, Math.round(vx), Math.round(vy), Math.round(q.z || 0), q.cr > .5 ? 1 : 0, q.la === undefined ? null : q.la]; }),
      b: bodies.map(b => [b.id, Math.round(b.x), Math.round(b.y)]), sb: sabo ? [sabo.kind, Math.round(sabo.t * 10) / 10, saboLeft(), sabo.kind === 'o2' ? (o2Held('o2a') ? 1 : 0) | (o2Held('o2b') ? 2 : 0) : 0, Math.round((sabo.both || 0) * 10) / 10] : 0, pr: hostPct(), gl: Math.round(gameLeft * 10) / 10, ev: evt ? [evt.st === 'hit' ? 1 : 0, Math.round(evt.t * 10) / 10, evt.sp.map(x => x.by)] : 0 };
    for (const p of P) if (p.cid && p.remote && !p.bot) hooks.send(p.cid, Object.assign({}, base, { kc: Math.round(p.killCd * 10) / 10, em: p.emergency, sc: Math.round(saboCd), im: p.imp || p.dead ? imps : undefined }));
  }

  return {
    start, step, snapshot, onPos, onAct, takeOver, giveBack, fullFor, reset,
    get phase() { return phase; }, get lastOver() { return lastOver; }, get P() { return P; }, get meeting() { return meeting; }, get sabo() { return sabo; }, get evt() { return evt; }, get bodies() { return bodies; },
    get gameLeft() { return gameLeft; }, set gameLeft(v) { gameLeft = v; }, get progShown() { return progShown; },
    _force: { endGame, startMeeting, kill, checkWin },
  };
}

return { createGame, makeGeo, MAPS, COLORS, BOT_NAMES, MAX_P, TIME_OPTS, TIME_DEF, SPEED };
});
