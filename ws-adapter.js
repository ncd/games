/**
 * ws-adapter.js
 * Drop-in replacement for PeerJS using WebSocket relay server.
 * Exposes window.Peer (and window.WsPeer) with the same API surface games use.
 */
(function () {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const WS_URL = proto + '//' + location.host + '/ws';

  // ── WsConn — emulates PeerJS DataConnection ──────────────────────────────
  class WsConn {
    constructor(ws, remoteCid, isHost) {
      this._ws = ws;
      this._cid = remoteCid;
      this._isHost = isHost;
      this._handlers = {};
      this.open = false;
      this.hb = false;
      this.peer = remoteCid;        // PeerJS compat: conn.peer = remote peer id
      this.peerConnection = null;   // PeerJS compat: watchIce checks this — null = no ICE
    }

    send(data) {
      if (!this._ws || this._ws.readyState !== 1) return;
      if (this._isHost) {
        this._ws.send(JSON.stringify({ _t: 'to', cid: this._cid, payload: data }));
      } else {
        this._ws.send(JSON.stringify({ _t: 'up', payload: data }));
      }
    }

    close() {
      if (!this.open) return;
      this.open = false;
      this._emit('close');
    }

    // called by WsPeer when a data message arrives for this conn
    _recv(data) {
      this.open = true;
      this._emit('data', data);
    }

    _emit(evt, data) {
      (this._handlers[evt] || []).forEach(fn => fn(data));
    }

    on(evt, fn) {
      if (!this._handlers[evt]) this._handlers[evt] = [];
      this._handlers[evt].push(fn);
      return this;
    }
  }

  // ── WsPeer — emulates PeerJS Peer ────────────────────────────────────────
  class WsPeer {
    constructor(id, opts) {
      // id: ROOM_PREFIX+code for host, undefined/null/object for client
      // Some games call new Peer(PEER_OPTS) passing opts as first arg
      if (id && typeof id === 'object') { opts = id; id = null; }
      this._id = id || null;
      this._opts = opts || {};
      this._handlers = {};
      this._ws = null;
      this._conns = new Map();   // cid → WsConn  (host side)
      this._clientConn = null;   // WsConn         (client side)
      this._myCid = null;        // our own cid on server

      this.id = id || null;
      this.destroyed = false;
      this.disconnected = false;

      this._open();
    }

    _open() {
      const ws = this._ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        if (this.destroyed) return;
        if (this._id) {
          // HOST — register room
          this._myCid = this._id;
          ws.send(JSON.stringify({ _t: 'host', code: this._id, cid: this._id }));
        } else {
          // CLIENT — just fire 'open'; connect() called separately
          this._myCid = 'c-' + Math.random().toString(36).slice(2, 10);
          this.id = this._myCid;
          this._emit('open', this._myCid);
        }
      };

      ws.onmessage = ({ data }) => {
        let msg;
        try { msg = JSON.parse(data); } catch { return; }
        this._handle(msg);
      };

      ws.onclose = () => {
        if (this.destroyed) return;
        this.disconnected = true;
        this._emit('disconnected');
      };

      ws.onerror = () => {};
    }

    _handle(msg) {
      // ── server control messages ──
      if (msg._t === 'hosted') {
        this.disconnected = false;
        this.id = this._id;
        this._emit('open', this._id);
        return;
      }
      if (msg._t === 'joined') {
        // client successfully joined room — open event was already fired in ws.onopen
        // if host was online, trigger the connection immediately
        if (msg.hostOnline && this._clientConn) {
          this._clientConn.open = true;
          this._clientConn._emit('open');
        }
        return;
      }
      if (msg._t === 'err') {
        const err = { type: msg.reason === 'taken' ? 'unavailable-id' : 'server-error', message: msg.reason };
        this._emit('error', err);
        return;
      }
      if (msg._t === 'client_conn') {
        // HOST: new client connected
        const conn = new WsConn(this._ws, msg.cid, true);
        conn.open = true;
        this._conns.set(msg.cid, conn);
        this._emit('connection', conn);
        return;
      }
      if (msg._t === 'client_left') {
        const conn = this._conns.get(msg.cid);
        if (conn) { conn.open = false; conn._emit('close'); this._conns.delete(msg.cid); }
        return;
      }
      if (msg._t === 'host_back') {
        // CLIENT: host reconnected
        if (this._clientConn) {
          this._clientConn.open = true;
          this._clientConn._emit('open');
        }
        return;
      }
      if (msg._t === 'host_gone') {
        // CLIENT: host disconnected
        if (this._clientConn) {
          this._clientConn.open = false;
          this._clientConn._emit('close');
        }
        return;
      }
      if (msg._t === 'pong') return;

      // ── data messages ──
      if (msg._cid) {
        // HOST receives data from a client
        const conn = this._conns.get(msg._cid);
        if (conn) {
          const d = Object.assign({}, msg);
          delete d._cid;
          conn._recv(d);
        }
        return;
      }
      // CLIENT receives data from host (no _t, no _cid)
      if (this._clientConn) {
        this._clientConn._recv(msg);
      }
    }

    // CLIENT calls this after peer.on('open')
    connect(remoteId, opts) {
      const conn = this._clientConn = new WsConn(this._ws, remoteId, false);
      // remoteId = ROOM_PREFIX + code = the room code on server
      this._ws.send(JSON.stringify({ _t: 'join', code: remoteId, cid: this._myCid }));
      return conn;
    }

    reconnect() {
      if (this.destroyed) return;
      if (this._ws && this._ws.readyState === 1) { this.disconnected = false; return; }
      this.disconnected = false;
      this._open();
    }

    destroy() {
      this.destroyed = true;
      if (this._ws) this._ws.close();
    }

    _emit(evt, data) {
      (this._handlers[evt] || []).forEach(fn => fn(data));
    }

    on(evt, fn) {
      if (!this._handlers[evt]) this._handlers[evt] = [];
      this._handlers[evt].push(fn);
      return this;
    }
  }

  // Expose as window.Peer so games use it transparently
  // loadPeerJs() checks `if (window.Peer) return Promise.resolve()` — this satisfies it
  window.Peer = WsPeer;
  window.WsPeer = WsPeer;
})();
