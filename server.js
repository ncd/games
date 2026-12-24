const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const STATIC_DIR = __dirname;

const MIME = {
  '.html': 'text/html;charset=utf-8', '.js': 'application/javascript',
  '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg',
  '.json': 'application/json', '.mjs': 'application/javascript',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const GAMES = ['tycoon', 'tycoon-hex', 'tycoon2', 'poker', 'thirteen', 'ludo', 'gomoku', 'amongus'];

const httpServer = http.createServer((req, res) => {
  let p = req.url.split('?')[0].split('#')[0];
  if (p === '/' || p === '') p = '/index.html';
  for (const g of GAMES) {
    // /tycoon (không có dấu / cuối) phải chuyển sang /tycoon/ để đường dẫn tương đối (engine.js, maps.js…) trỏ đúng thư mục game
    if (p === '/' + g) { const q = req.url.indexOf('?'); res.writeHead(301, { Location: '/' + g + '/' + (q >= 0 ? req.url.slice(q) : '') }); res.end(); return; }
    if (p === '/' + g + '/') { p = '/' + g + '/index.html'; break; }
  }
  // ICE server cho voice chat (WebRTC). Muốn có TURN: đặt biến môi trường ICE_SERVERS = JSON mảng RTCIceServer.
  if (p === '/ice.json') {
    let list = [];
    try { list = JSON.parse(process.env.ICE_SERVERS || '[]'); } catch (e) { console.error('ICE_SERVERS không phải JSON hợp lệ'); }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(Array.isArray(list) ? list : []));
    return;
  }
  const file = path.join(STATIC_DIR, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// Server-authoritative rooms. Each game has an engine in engines/<game>.js:
//   module.exports = { prefix: 'caro-vibe-', create(ctx) { return { onJoin(cid, info), onLeave(cid), onMsg(cid, msg), destroy() }; } };
// ctx = { code, send(cid, payload), bcast(payload), connected(), isConnected(cid), kick(cid),
//         setTimeout, clearTimeout, setInterval, clearInterval, close() }   (timers are cleared on room close)
// A room lives until every participant has left (or stayed disconnected for ROOM_IDLE_TTL); the creator has no special lifetime role.
const ENGINES = [];
for (const g of GAMES) {
  try { ENGINES.push(require('./engines/' + g + '.js')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
const engineFor = code => ENGINES.find(e => typeof code === 'string' && code.startsWith(e.prefix));

const ROOM_IDLE_TTL = 5 * 60_000; // keep an empty room so participants can reconnect after a network drop
const rooms = new Map(); // code -> { engine, clients: Map<cid, ws>, timers: Set, idleTimer }
const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };

function closeRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  rooms.delete(code);
  clearTimeout(room.idleTimer);
  for (const t of room.timers) { clearTimeout(t); clearInterval(t); }
  try { room.engine.destroy && room.engine.destroy(); } catch (e) { console.error(e); }
  for (const ws of room.clients.values()) { ws._room = null; try { ws.close(); } catch (e) {} }
}

function touchIdle(code) {
  const room = rooms.get(code);
  if (!room) return;
  clearTimeout(room.idleTimer);
  if (room.clients.size === 0) room.idleTimer = setTimeout(() => closeRoom(code), ROOM_IDLE_TTL);
}

function createRoom(code, def) {
  const room = { engine: null, clients: new Map(), timers: new Set(), idleTimer: null };
  const guard = fn => (...a) => { try { return fn(...a); } catch (e) { console.error('[engine ' + def.prefix + ']', e); } };
  const ctx = {
    code,
    send: (cid, payload) => send(room.clients.get(cid), payload),
    bcast: payload => { for (const ws of room.clients.values()) send(ws, payload); },
    connected: () => [...room.clients.keys()],
    isConnected: cid => room.clients.has(cid),
    kick: cid => { const ws = room.clients.get(cid); if (ws) { send(ws, { _t: 'kicked' }); ws._room = null; room.clients.delete(cid); try { ws.close(); } catch (e) {} touchIdle(code); } },
    setTimeout: (fn, ms) => { const t = setTimeout(guard(() => { room.timers.delete(t); fn(); }), ms); room.timers.add(t); return t; },
    clearTimeout: t => { clearTimeout(t); room.timers.delete(t); },
    setInterval: (fn, ms) => { const t = setInterval(guard(fn), ms); room.timers.add(t); return t; },
    clearInterval: t => { clearInterval(t); room.timers.delete(t); },
    close: () => closeRoom(code),
  };
  room.engine = def.create(ctx);
  rooms.set(code, room);
  return room;
}

function enter(ws, room, code, cid, info) {
  const old = room.clients.get(cid);
  if (old && old !== ws) { old._room = null; try { old.close(); } catch (e) {} }
  room.clients.set(cid, ws);
  ws._room = code; ws._cid = cid;
  clearTimeout(room.idleTimer);
  send(ws, { _t: 'joined', code, hostOnline: true });
  try { room.engine.onJoin(cid, info || {}); } catch (e) { console.error(e); }
}

function leave(ws) {
  const code = ws._room;
  const room = code && rooms.get(code);
  ws._room = null;
  if (!room || room.clients.get(ws._cid) !== ws) return;
  room.clients.delete(ws._cid);
  try { room.engine.onLeave(ws._cid); } catch (e) { console.error(e); }
  touchIdle(code);
}

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
wss.on('connection', ws => {
  ws._room = null; ws._cid = null; ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg._t === 'create' || msg._t === 'join') {
      if (ws._room) leave(ws);
      const code = String(msg.code || ''), cid = String(msg.cid || '').slice(0, 64);
      if (!cid) return;
      const def = engineFor(code);
      if (!def || code.length > 64) { send(ws, { _t: 'err', reason: 'noroom' }); return; }
      let room = rooms.get(code);
      if (msg._t === 'create') {
        if (room) { send(ws, { _t: 'err', reason: 'taken' }); return; }
        room = createRoom(code, def);
        enter(ws, room, code, cid, { creator: true });
      } else {
        if (!room) { send(ws, { _t: 'err', reason: 'noroom' }); return; }
        enter(ws, room, code, cid, { creator: false });
      }
      return;
    }

    if (msg._t === 'up') {
      const room = rooms.get(ws._room);
      if (!room || room.clients.get(ws._cid) !== ws) return;
      try { room.engine.onMsg(ws._cid, msg.payload); } catch (e) { console.error(e); }
      return;
    }

    // voice (WebRTC): chuyển offer/answer/ICE giữa hai người trong cùng phòng, server không đọc nội dung
    if (msg._t === 'rtc') {
      const room = rooms.get(ws._room);
      if (!room || room.clients.get(ws._cid) !== ws || typeof msg.to !== 'string' || !msg.d || typeof msg.d !== 'object') return;
      if (JSON.stringify(msg.d).length > 20000) return;
      send(room.clients.get(msg.to), { _t: 'rtc', from: ws._cid, d: msg.d });
      return;
    }

    if (msg._t === 'leave') { leave(ws); return; }
    if (msg._t === 'ping') { send(ws, { _t: 'pong' }); return; }
  });

  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false; try { ws.ping(); } catch (e) {}
  }
}, 30_000);

httpServer.listen(PORT, () => console.log(`Server on port ${PORT}`));
setInterval(() => { if (rooms.size) console.log(`Active rooms: ${rooms.size}`); }, 60_000);
