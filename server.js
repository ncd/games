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

// Server-authoritative rooms live in hub.js (shared with the Cloudflare Worker). Each game has an engine in engines/<game>.js:
//   module.exports = { prefix: 'caro-vibe-', create(ctx) { return { onJoin(cid, info), onLeave(cid), onMsg(cid, msg), destroy() }; } };
const ENGINES = [];
for (const g of GAMES) {
  try { ENGINES.push(require('./engines/' + g + '.js')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}
const hub = require('./hub.js').createHub(ENGINES);

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
wss.on('connection', ws => {
  hub.onOpen(ws); ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => hub.onMessage(ws, raw));
  ws.on('close', () => hub.onClose(ws));
  ws.on('error', () => {});
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false; try { ws.ping(); } catch (e) {}
  }
}, 30_000);

httpServer.listen(PORT, () => console.log(`Server on port ${PORT}`));
setInterval(() => { if (hub.roomCount()) console.log(`Active rooms: ${hub.roomCount()}`); }, 60_000);
