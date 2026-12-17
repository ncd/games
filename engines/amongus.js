const E = require('../amongus/engine.js');

const MAX_P = E.MAX_P, LOBBY_GRACE = 15000;
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 12);
const okColor = v => Number.isInteger(v) && v >= 0 && v < E.COLORS.length;
const PTS = { win: 3, jester: 4, kill: 1, vote: 1, tasks: 1 };
const MAPS = E.MAPS;
const okMap = v => v === 'random' || (Number.isInteger(v) && !!MAPS[v]);

// Phòng Kẻ Giả Mạo: máy chủ giữ danh sách phòng chờ (tên, màu, sẵn sàng, ai là chủ phòng), bảng xếp hạng và cả ván chơi (amongus/engine.js).
// Chủ phòng chỉ là người đang giữ nút bắt đầu / chỉnh luật / mời ra: người đó thoát thì quyền sang người khác, phòng không đóng.
// Mã máy (cid trong tin hello) nhận ra người chơi khi vào lại: ván đang dở thì được trả lại nhân vật (máy chơi thay lúc rớt mạng).
module.exports = {
  prefix: 'kegiamao-vibe-',
  create(ctx) {
    let M = [];                       // thành viên: { cid(mã máy), name, ci, host, ready, online, wait }
    let S = { bots: 3, imps: 1, confirm: true, voice: 'meet', sheriff: true, jester: true, evt: true, time: E.TIME_DEF, map: 'random', view: '3' };
    let board = {};                   // cid → { name, ci, g, w, k, pts }
    const banned = new Set();
    const dev2cid = new Map(), cid2dev = new Map();
    let loop = null, last = 0, snapAt = 0;

    const game = E.createGame({
      send: (did, msg) => { const c = dev2cid.get(did); if (c) ctx.send(c, msg); },
      bcast: msg => ctx.bcast(msg),
      later: (fn, ms) => ctx.setTimeout(fn, ms),
      cancel: h => ctx.clearTimeout(h),
      board: () => board,
      score(side, P) {
        const add = {};
        for (const p of P) {
          if (!p.cid) continue; // máy chơi không lên bảng
          const won = side === 'jester' ? !!p.jester : side === 'imp' ? !!p.imp : !p.imp && !p.jester;
          let pts = won ? (p.jester ? PTS.jester : PTS.win) : 0;
          pts += (p.kills | 0) * PTS.kill + (p.votesOk | 0) * PTS.vote;
          if (!p.imp && !p.jester && p.tasks.length && p.tasks.every(t => t.done)) pts += PTS.tasks;
          const m = M.find(x => x.cid === p.cid), b = board[p.cid] || (board[p.cid] = { g: 0, w: 0, k: 0, pts: 0 });
          b.name = m ? m.name : p.name; b.ci = m ? m.ci : p.ci;
          b.g++; if (won) b.w++; b.k += p.kills | 0; b.pts += pts; add[p.cid] = pts;
        }
        return add;
      },
    });

    const phase = () => game.phase;
    const inLobby = () => phase() === 'lobby';
    const online = () => M.filter(m => m.online !== false);
    const sendDev = (did, msg) => { const c = dev2cid.get(did); if (c) ctx.send(c, msg); };

    function fixS() {
      const humans = online().length;
      S.bots = Math.max(0, Math.min(S.bots | 0, MAX_P - humans));
      const total = humans + S.bots;
      if (S.imps > 1 && S.imps > Math.floor((total - 1) / 2)) S.imps = Math.max(1, Math.floor((total - 1) / 2));
    }
    function fixOwner() {
      const cur = M.find(m => m.host);
      if (cur && cur.online !== false) return;
      const next = M.find(m => m.online !== false);
      if (!next) return;
      for (const m of M) m.host = m === next;
    }
    const isOwner = dev => { const m = M.find(x => x.cid === dev); return !!m && !!m.host; };
    const roomMsg = () => ({ t: 'room', M: M.map(m => ({ cid: m.cid, name: m.name, ci: m.ci, host: !!m.host, ready: !!m.ready, online: m.online !== false, wait: !!m.wait, vc: !!m.vc && m.online !== false, mic: !!m.mic && m.online !== false, pid: m.online !== false ? dev2cid.get(m.cid) || null : null })), S, B: board, ph: inLobby() ? 'lobby' : 'game' });
    function roomChanged() { fixS(); fixOwner(); ctx.bcast(roomMsg()); }
    function freeColor(want, dev) {
      const taken = M.filter(m => m.cid !== dev).map(m => m.ci);
      if (okColor(want) && !taken.includes(want)) return want;
      return E.COLORS.map((c, k) => k).find(k => !taken.includes(k)) ?? 0;
    }
    function cleanS(s0, into) {
      if (!s0 || typeof s0 !== 'object') return into;
      const s = into;
      if (Number.isInteger(s0.imps)) s.imps = Math.max(1, Math.min(3, s0.imps));
      if (Number.isInteger(s0.bots)) s.bots = Math.max(0, Math.min(8, s0.bots));
      if (E.TIME_OPTS.includes(s0.time)) s.time = s0.time;
      if (okMap(s0.map)) s.map = s0.map;
      if (s0.view === '1' || s0.view === '3') s.view = s0.view;
      if (s0.voice === 'meet' || s0.voice === 'near') s.voice = s0.voice;
      for (const k of ['confirm', 'sheriff', 'jester', 'evt']) if (typeof s0[k] === 'boolean') s[k] = s0[k];
      return s;
    }

    // ── vòng mô phỏng (chỉ chạy khi có ván và có người nối) ──
    function startLoop() {
      if (loop) return;
      last = Date.now(); snapAt = 0;
      loop = ctx.setInterval(() => {
        const now = Date.now();
        if (!ctx.connected().length) { last = now; return; } // không ai nối: đứng yên chờ người vào lại
        let el = Math.min(3, Math.max(0, (now - last) / 1000)); last = now;
        do { const dt = Math.min(0.05, el); el -= dt; game.step(dt); } while (el > 1e-4);
        if (now - snapAt >= 60) { snapAt = now; game.snapshot(); }
      }, 33);
    }
    function stopLoop() { if (loop) { ctx.clearInterval(loop); loop = null; } }

    function dropMember(dev, why) { // người vào phòng này rớt mạng / thoát / bị mời
      const m = M.find(x => x.cid === dev); if (!m) return;
      const c = dev2cid.get(dev); dev2cid.delete(dev); if (c) cid2dev.delete(c);
      Object.assign(m, { online: false, vc: false, mic: false });
      if (inLobby()) {
        if (why === 'bye') M = M.filter(x => x !== m);
        else ctx.setTimeout(() => { if (inLobby() && m.online === false && M.includes(m)) { M = M.filter(x => x !== m); roomChanged(); } }, LOBBY_GRACE);
      } else game.takeOver(dev);
    }

    function hello(cid, d) {
      const dev = String(d.cid || '').slice(0, 40); if (!dev) return;
      if (banned.has(dev)) { ctx.send(cid, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(cid), 500); return; }
      const oc = dev2cid.get(dev);
      if (oc && oc !== cid) { ctx.send(oc, { t: 'dup' }); cid2dev.delete(oc); ctx.setTimeout(() => ctx.kick(oc), 500); }
      let m = M.find(x => x.cid === dev);
      if (!m) {
        if (inLobby() && online().filter(x => !x.wait).length >= MAX_P) { ctx.send(cid, { t: 'roomfull' }); ctx.setTimeout(() => ctx.kick(cid), 500); return; }
        if (!M.length) cleanS(d.S0, S); // người đầu tiên (người tạo phòng) đặt luật ban đầu
        m = { cid: dev, name: cleanName(d.name) || 'Phi hành gia ' + (M.length + 1), ci: freeColor(d.ci, dev), ready: false, wait: !inLobby(), host: false };
        M.push(m);
      }
      dev2cid.set(dev, cid); cid2dev.set(cid, dev);
      m.online = true;
      ctx.send(cid, { t: 'welcome' });
      const p = inLobby() ? null : game.giveBack(dev);
      roomChanged();
      if (p) {
        ctx.send(cid, game.fullFor(p));
        if (phase() === 'over' && game.lastOver) ctx.send(cid, game.lastOver);
      }
    }

    function startGame() {
      if (!inLobby()) return;
      fixS();
      const humans = online(), total = humans.length + S.bots;
      if (total < 4 || humans.some(m => !m.host && !m.ready)) return;
      M = humans; M.forEach(m => { m.wait = false; });
      game.start(humans.map(m => ({ cid: m.cid, name: m.name, ci: m.ci })), Object.assign({}, S));
      ctx.bcast(roomMsg());
      for (const p of game.P) if (p.cid && !p.bot) sendDev(p.cid, game.fullFor(p));
      startLoop();
    }

    function backToLobby() {
      stopLoop();
      game.reset();
      M = M.filter(m => m.online !== false);
      M.forEach(m => { m.wait = false; if (!m.host) m.ready = false; });
      roomChanged();
    }

    function kickMember(dev) {
      const m = M.find(x => x.cid === dev); if (!m || m.host) return;
      banned.add(dev); delete board[dev];
      const c = dev2cid.get(dev);
      if (c) { ctx.send(c, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(c), 500); }
      dev2cid.delete(dev); if (c) cid2dev.delete(c);
      if (!inLobby()) game.takeOver(dev);
      M = M.filter(x => x !== m);
      roomChanged();
    }

    function onMsg(cid, d) {
      if (!d || typeof d !== 'object') return;
      if (d.t === 'hello') return hello(cid, d);
      if (d.t === 'hb') { ctx.send(cid, { t: 'hbr', ts: d.ts }); return; }
      const dev = cid2dev.get(cid); if (!dev) return;
      const m = M.find(x => x.cid === dev); if (!m) return;
      switch (d.t) {
        case 'name': if (inLobby()) { const nm = cleanName(d.name); if (nm) { m.name = nm; roomChanged(); } } return;
        case 'color': if (inLobby() && okColor(d.c) && freeColor(d.c, dev) === d.c) m.ci = d.c; roomChanged(); return;
        case 'ready': if (inLobby()) { m.ready = !!d.v; roomChanged(); } return;
        case 'set': {
          if (!inLobby() || !isOwner(dev) || typeof d.k !== 'string') return;
          cleanS({ [d.k]: d.v }, S); roomChanged(); return;
        }
        case 'start': if (isOwner(dev)) startGame(); return;
        case 'lobby': if (isOwner(dev) && phase() === 'over') backToLobby(); return;
        case 'kick': if (isOwner(dev) && d.cid !== dev) kickMember(String(d.cid || '')); return;
        case 'bye': dropMember(dev, 'bye'); roomChanged(); return;
        case 'pos': game.onPos(dev, d); return;
        case 'vc': m.vc = !!d.on; m.mic = m.vc && !!d.mic; roomChanged(); return; // voice chat: pid = mã kết nối ws, các máy tự nối WebRTC với nhau
        case 'nr': return;
      }
      game.onAct(dev, d);
    }

    function onLeave(cid) {
      const dev = cid2dev.get(cid);
      cid2dev.delete(cid);
      if (dev == null || dev2cid.get(dev) !== cid) return;
      dropMember(dev, 'drop');
      roomChanged();
    }

    return { onJoin() {}, onLeave, onMsg, destroy() { stopLoop(); } };
  },
};
