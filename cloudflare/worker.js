// Cloudflare entry: static files come from the assets binding (cloudflare/public, built by build-assets.js); /ws and /ice.json run here.
// All rooms live in ONE Durable Object (RoomHub): the client only names the room after the socket is open, so it cannot be routed per room.
import { DurableObject } from 'cloudflare:workers';
import { createHub } from '../hub.js';
import { validate, GAMES, KINDS } from './feedback.js';
import tycoon from '../engines/tycoon.js';
import tycoonHex from '../engines/tycoon-hex.js';
import tycoon2 from '../engines/tycoon2.js';
import poker from '../engines/poker.js';
import thirteen from '../engines/thirteen.js';
import ludo from '../engines/ludo.js';
import gomoku from '../engines/gomoku.js';
import amongus from '../engines/amongus.js';

const ENGINES = [tycoon, tycoonHex, tycoon2, poker, thirteen, ludo, gomoku, amongus];

export class RoomHub extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.hub = createHub(ENGINES);
  }
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept(); // not the hibernation API: rooms keep timers and game state in memory while someone is connected
    this.hub.onOpen(server);
    server.addEventListener('message', e => { if (typeof e.data === 'string') this.hub.onMessage(server, e.data); });
    server.addEventListener('close', () => this.hub.onClose(server));
    server.addEventListener('error', () => {});
    return new Response(null, { status: 101, webSocket: client });
  }
}

// Feedback box: one Durable Object with SQLite storage. No personal data is kept: the sender is only a salted hash that lives in memory for the rate limit.
const RATE_MAX = 5, RATE_WINDOW = 3600_000, KEEP = 5000;
export class FeedbackStore extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, game TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL, problem TEXT NOT NULL, idea TEXT NOT NULL)');
    this.hits = new Map();
  }
  async fetch(req) {
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'GET') {
      const rows = this.sql.exec('SELECT id, ts, game, kind, target, problem, idea FROM feedback ORDER BY id DESC LIMIT 500').toArray();
      return json({ total: this.sql.exec('SELECT COUNT(*) AS n FROM feedback').one().n, games: GAMES, kinds: KINDS, items: rows });
    }
    const v = validate(await req.json().catch(() => null));
    if (!v.ok) return json({ error: v.error }, 400);
    const now = Date.now(), who = req.headers.get('X-Sender') || '', recent = (this.hits.get(who) || []).filter(t => now - t < RATE_WINDOW);
    if (recent.length >= RATE_MAX) return json({ error: 'rate' }, 429);
    recent.push(now); this.hits.set(who, recent);
    if (this.hits.size > 2000) for (const [k, a] of this.hits) if (!a.some(t => now - t < RATE_WINDOW)) this.hits.delete(k);
    const e = v.entry;
    this.sql.exec('INSERT INTO feedback (ts, game, kind, target, problem, idea) VALUES (?, ?, ?, ?, ?, ?)', now, e.game, e.kind, e.target, e.problem, e.idea);
    this.sql.exec('DELETE FROM feedback WHERE id <= (SELECT MAX(id) FROM feedback) - ?', KEEP);
    return json({ ok: true });
  }
}

const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/api/feedback') {
      const store = env.FEEDBACK.get(env.FEEDBACK.idFromName('main'));
      if (req.method === 'GET') return store.fetch(req); // TEMPORARY: open to everyone, put a token on it before the list holds anything private
      if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
      if (Number(req.headers.get('Content-Length') || 0) > 8000) return new Response('Too large', { status: 413 });
      const who = await sha('fb|' + (req.headers.get('CF-Connecting-IP') || ''));
      return store.fetch(new Request(req, { headers: { 'Content-Type': 'application/json', 'X-Sender': who } }));
    }
    if (pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.HUB.get(env.HUB.idFromName('main')).fetch(req);
    }
    if (pathname === '/ice.json') { // ICE servers of the voice chat; a TURN server goes in the ICE_SERVERS variable (JSON array of RTCIceServer)
      let list = [];
      try { list = JSON.parse(env.ICE_SERVERS || '[]'); } catch (e) { console.error('ICE_SERVERS is not valid JSON'); }
      return new Response(JSON.stringify(Array.isArray(list) ? list : []), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    return env.ASSETS.fetch(req);
  },
};
