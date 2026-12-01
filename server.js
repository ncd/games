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
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const GAMES = ['tycoon', 'tycoon-hex', 'poker', 'thirteen', 'ludo', 'gomoku', 'amongus'];

const httpServer = http.createServer((req, res) => {
  let p = req.url.split('?')[0].split('#')[0];
  if (p === '/' || p === '') p = '/index.html';
  for (const g of GAMES) {
    if (p === '/' + g || p === '/' + g + '/') { p = '/' + g + '/index.html'; break; }
  }
  const file = path.join(STATIC_DIR, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// rooms[code] = { host: ws|null, hostCid: string|null, clients: Map<cid, ws>, _closeTimer: timeout|null }
const rooms = new Map();
const HOST_GONE_TTL = 30_000; // keep room 30s after host disconnects so host can reconnect
const scheduleRoomClose = code => {
  const room = rooms.get(code);
  if (!room) return;
  clearTimeout(room._closeTimer);
  room._closeTimer = setTimeout(() => {
    const r = rooms.get(code);
    if (r && !r.host && r.clients.size === 0) rooms.delete(code);
  }, HOST_GONE_TTL);
};
const getRoom = code => {
  if (!rooms.has(code)) rooms.set(code, { host: null, hostCid: null, clients: new Map(), _closeTimer: null });
  return rooms.get(code);
};
const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
wss.on('connection', ws => {
  ws._room = null; ws._role = null; ws._cid = null;

  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }

    // Host registers room
    if (msg._t === 'host') {
      const room = getRoom(msg.code);
      if (room.host && room.host !== ws && room.host.readyState === 1) {
        send(ws, { _t: 'err', reason: 'taken' }); return;
      }
      room.host = ws; room.hostCid = msg.cid;
      ws._room = msg.code; ws._role = 'host'; ws._cid = msg.cid;
      clearTimeout(room._closeTimer); room._closeTimer = null;
      send(ws, { _t: 'hosted', code: msg.code });
      // re-notify host about existing clients, then notify clients host is back
      for (const [cid, c] of room.clients.entries()) {
        send(ws, { _t: 'client_conn', cid });
        send(c, { _t: 'host_back' });
      }
      return;
    }

    // Client joins room
    if (msg._t === 'join') {
      const room = getRoom(msg.code);
      room.clients.set(msg.cid, ws);
      ws._room = msg.code; ws._role = 'client'; ws._cid = msg.cid;
      const hostOnline = !!(room.host && room.host.readyState === 1);
      send(ws, { _t: 'joined', code: msg.code, hostOnline });
      if (room.host) send(room.host, { _t: 'client_conn', cid: msg.cid });
      return;
    }

    // Host broadcasts to all clients
    if (msg._t === 'bcast') {
      const room = rooms.get(ws._room);
      if (!room || ws._role !== 'host') return;
      for (const c of room.clients.values()) send(c, msg.payload);
      return;
    }

    // Host sends to specific client (poker/thirteen per-seat state)
    if (msg._t === 'to') {
      const room = rooms.get(ws._room);
      if (!room || ws._role !== 'host') return;
      const c = room.clients.get(msg.cid);
      if (c) send(c, msg.payload);
      return;
    }

    // Client sends to host
    if (msg._t === 'up') {
      const room = rooms.get(ws._room);
      if (!room || ws._role !== 'client') return;
      send(room.host, Object.assign({}, msg.payload, { _cid: ws._cid }));
      return;
    }

    if (msg._t === 'ping') { send(ws, { _t: 'pong' }); return; }
  });

  ws.on('close', () => {
    const room = rooms.get(ws._room);
    if (!room) return;
    if (ws._role === 'host') {
      room.host = null;
      for (const c of room.clients.values()) send(c, { _t: 'host_gone' });
      if (room.clients.size === 0) scheduleRoomClose(ws._room);
    } else if (ws._cid) {
      room.clients.delete(ws._cid);
      if (room.host) send(room.host, { _t: 'client_left', cid: ws._cid });
      if (!room.host && room.clients.size === 0) scheduleRoomClose(ws._room);
    }
  });

  ws.on('error', () => {});
});

httpServer.listen(PORT, () => console.log(`Server on port ${PORT}`));
setInterval(() => { if (rooms.size) console.log(`Active rooms: ${rooms.size}`); }, 60_000);
