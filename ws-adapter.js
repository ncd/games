/**
 * ws-adapter.js
 * Drop-in replacement for PeerJS: every participant is a client of the server, which runs the game engine.
 * peer.connect(code) joins a room; peer.connect(code, { create: true }) creates it.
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
      this._ws.send(JSON.stringify({ _t: 'up', payload: data }));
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

  // ── Voice: WebRTC mesh, tín hiệu (offer/answer/ICE) chuyển qua server (_t:'rtc') ──
  // peer.call(pid, stream) → MediaConn giống PeerJS MediaConnection: on('stream'|'close'|'error'), answer(stream), close(), peerConnection.
  // ICE server lấy từ /ice.json (server đọc biến môi trường ICE_SERVERS để thêm TURN); không có thì dùng STUN công cộng.
  const DEFAULT_ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  let icePromise = null;
  const iceServers = () => icePromise || (icePromise = fetch('/ice.json', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : DEFAULT_ICE)).then(a => (Array.isArray(a) && a.length ? a : DEFAULT_ICE)).catch(() => DEFAULT_ICE));

  class MediaConn {
    constructor(peer, remote, id, offer) {
      this._peer = peer; this.peer = remote; this._id = id; this._offer = offer || null;
      this._handlers = {}; this._ice = []; this._remoteSet = false;
      this.open = false; this.closed = false; this.peerConnection = null; this._gotStream = false;
    }
    _sig(d) {
      const ws = this._peer._ws;
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ _t: 'rtc', to: this.peer, d: Object.assign({ id: this._id }, d) }));
    }
    async _init(stream) {
      const servers = await iceServers();
      if (this.closed) return null;
      const pc = this.peerConnection = new RTCPeerConnection({ iceServers: servers });
      pc.onicecandidate = e => { if (e.candidate) this._sig({ k: 'ice', c: e.candidate }); };
      pc.ontrack = e => {
        if (this._gotStream) return;
        this._gotStream = true; this.open = true;
        this._emit('stream', e.streams[0] || new MediaStream([e.track]));
      };
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this._end(false); };
      if (stream) for (const t of stream.getTracks()) pc.addTrack(t, stream);
      return pc;
    }
    async _flushIce() {
      this._remoteSet = true;
      for (const c of this._ice.splice(0)) { try { await this.peerConnection.addIceCandidate(c); } catch (e) {} }
    }
    async start(stream) { // bên gọi
      try {
        const pc = await this._init(stream); if (!pc) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this._sig({ k: 'offer', sdp: pc.localDescription });
      } catch (e) { this._emit('error', e); this._end(true); }
    }
    async answer(stream) { // bên nghe
      if (this._answered || this.closed) return;
      this._answered = true;
      try {
        const pc = await this._init(stream); if (!pc) return;
        await pc.setRemoteDescription(this._offer);
        await this._flushIce();
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        this._sig({ k: 'answer', sdp: pc.localDescription });
      } catch (e) { this._emit('error', e); this._end(true); }
    }
    async _signal(d) {
      try {
        if (d.k === 'answer' && this.peerConnection && !this._remoteSet) {
          await this.peerConnection.setRemoteDescription(d.sdp);
          await this._flushIce();
        } else if (d.k === 'ice' && d.c) {
          if (this._remoteSet && this.peerConnection) await this.peerConnection.addIceCandidate(d.c);
          else this._ice.push(d.c);
        } else if (d.k === 'close') this._end(false);
      } catch (e) {}
    }
    _end(notify) {
      if (this.closed) return;
      this.closed = true; this.open = false;
      if (notify) this._sig({ k: 'close' });
      try { if (this.peerConnection) this.peerConnection.close(); } catch (e) {}
      this._peer._media.delete(this.peer + ':' + this._id);
      this._emit('close');
    }
    close() { this._end(true); }
    _emit(evt, data) { (this._handlers[evt] || []).forEach(fn => fn(data)); }
    on(evt, fn) { (this._handlers[evt] || (this._handlers[evt] = [])).push(fn); return this; }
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
      this._clientConn = null;   // WsConn
      this._media = new Map();   // 'pid:id' → MediaConn (voice)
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
        this._myCid = 'c-' + Math.random().toString(36).slice(2, 10);
        this.id = this._myCid;
        this._emit('open', this._myCid);
      };

      ws.onmessage = ({ data }) => {
        let msg;
        try { msg = JSON.parse(data); } catch { return; }
        this._handle(msg);
      };

      ws.onclose = () => {
        if (this.destroyed) return;
        this.disconnected = true;
        if (this._clientConn) this._clientConn.close();
        this._emit('disconnected');
      };

      ws.onerror = () => {};
    }

    _handle(msg) {
      if (msg._t === 'joined') {
        if (this._clientConn) { this._clientConn.open = true; this._clientConn._emit('open'); }
        return;
      }
      if (msg._t === 'err') {
        const type = msg.reason === 'noroom' ? 'peer-unavailable' : msg.reason === 'taken' ? 'unavailable-id' : 'server-error';
        this._emit('error', { type, message: msg.reason });
        return;
      }
      if (msg._t === 'kicked') {
        if (this._clientConn) this._clientConn.close();
        return;
      }
      if (msg._t === 'pong') return;
      if (msg._t === 'rtc') { this._rtcIn(msg.from, msg.d); return; }
      if (this._clientConn) this._clientConn._recv(msg);
    }

    // voice: gọi một người trong phòng (remoteId = peer.id của họ) bằng stream của mình
    call(remoteId, stream) {
      const id = 'm' + Math.random().toString(36).slice(2, 10);
      const c = new MediaConn(this, String(remoteId), id);
      this._media.set(c.peer + ':' + id, c);
      c.start(stream);
      return c;
    }

    _rtcIn(from, d) {
      if (!from || !d || typeof d !== 'object' || typeof d.id !== 'string') return;
      const key = from + ':' + d.id;
      let c = this._media.get(key);
      if (!c && d.k === 'offer' && d.sdp) {
        c = new MediaConn(this, from, d.id, d.sdp);
        this._media.set(key, c);
        this._emit('call', c);
        return;
      }
      if (c) c._signal(d);
    }

    connect(remoteId, opts) {
      const conn = this._clientConn = new WsConn(this._ws, remoteId, false);
      this._ws.send(JSON.stringify({ _t: (opts && opts.create) ? 'create' : 'join', code: remoteId, cid: this._myCid }));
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
      for (const c of [...this._media.values()]) c._end(false);
      if (this._ws) {
        try { if (this._ws.readyState === 1) this._ws.send(JSON.stringify({ _t: 'leave' })); } catch (e) {}
        this._ws.close();
      }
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
