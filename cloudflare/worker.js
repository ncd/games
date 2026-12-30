// Cloudflare entry: static files come from the assets binding (cloudflare/public, built by build-assets.js); /ws and /ice.json run here.
// All rooms live in ONE Durable Object (RoomHub): the client only names the room after the socket is open, so it cannot be routed per room.
import { DurableObject } from 'cloudflare:workers';
import { createHub } from '../hub.js';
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

export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url);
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
