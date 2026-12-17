const T = require('../thirteen/engine.js');

const JOIN_ORDER = [0, 2, 1, 3]; // người đầu (chủ phòng) ghế 0, khách thứ nhất ngồi đối diện
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 16);

// Tiến Lên: máy chủ giữ ván (G) và chạy luật. Mỗi người chỉ nhận viewFor(G, ghế của mình) nên không bao giờ thấy bài người khác.
// client → server: hello {cid, name} · play {cards} · pass · name {name} · start {fill} · new · kick {s}
// server → client: state {G, ev, seat, owner, ownerSeat} · nack · full · kicked
module.exports = {
  prefix: 'tienlen-vibe-',
  create(ctx) {
    let G = Object.assign(T.freshSession([null, null, null, null]), { phase: 'lobby' });
    const conns = new Map(); // cid -> device id (sau hello)
    const banned = new Set();
    let ownerDid = null, timer = null, lastEv = null;

    const seatOfDid = did => G.seats.findIndex(x => x && x.did === did);
    const seatOfCid = cid => G.seats.findIndex(x => x && x.cid === cid && conns.get(cid) === x.did);

    function fixOwner() {
      const cur = ownerDid && G.seats[seatOfDid(ownerDid)];
      if (cur && cur.online && cur.type === 'human') return;
      const s = G.seats.findIndex(x => x && x.type === 'human' && x.online);
      ownerDid = s >= 0 ? G.seats[s].did : null;
    }
    const stateFor = (cid, ev) => {
      const s = seatOfCid(cid);
      return { t: 'state', G: T.viewFor(G, s, false), ev: ev || null, seat: s, owner: s >= 0 && G.seats[s].did === ownerDid, ownerSeat: ownerDid ? seatOfDid(ownerDid) : -1 };
    };
    function broadcast(ev) {
      fixOwner();
      for (const cid of conns.keys()) ctx.send(cid, stateFor(cid, ev));
    }
    function drive() {
      ctx.clearTimeout(timer); timer = null;
      if (!conns.size) return;
      const p = T.plan(G, lastEv);
      if (!p) return;
      timer = ctx.setTimeout(() => { const ev = p.run(); if (ev) commit(ev); else drive(); }, p.delay);
    }
    function commit(ev) {
      G.seq++; lastEv = ev;
      broadcast(ev);
      drive();
    }
    const isOwner = cid => { const d = conns.get(cid); return !!d && d === ownerDid; };

    function startGame(fill) {
      const seats = G.seats.map((x, k) => x ? Object.assign({}, x) : fill ? { type: 'bot', name: T.botName(k) } : null);
      if (seats.filter(Boolean).length < 2) return;
      G = Object.assign(T.freshSession(seats), { seq: G.seq });
      commit({ type: 'start' });
    }

    function hello(cid, d) {
      const did = String(d.cid || '').slice(0, 40), name = cleanName(d.name);
      if (!did) return;
      if (banned.has(did)) { ctx.send(cid, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(cid), 300); return; }
      // bỏ kết nối cũ của cùng người (tải lại trang)
      for (const [oc, od] of conns) if (od === did && oc !== cid) conns.delete(oc);
      let s = seatOfDid(did);
      if (s >= 0) {
        const x = G.seats[s];
        x.cid = cid; x.online = true;
        if (name && G.phase === 'lobby') x.name = name;
      } else {
        s = JOIN_ORDER.find(k => !G.seats[k]);
        if (s === undefined) {
          if (G.phase === 'lobby') { ctx.send(cid, { t: 'full' }); ctx.setTimeout(() => ctx.kick(cid), 500); return; }
          // hết ghế giữa ván: vào xem
        } else {
          G.seats[s] = { type: 'human', name: name || (G.seats.some(Boolean) ? 'Người chơi ' + (s + 1) : 'Chủ phòng'), did, cid, online: true, remote: true };
          G.score[s] = 0; // vào giữa chừng: chơi từ ván sau
        }
      }
      conns.set(cid, did);
      commit({ type: 'lobby' });
    }

    return {
      onJoin() {},
      onLeave(cid) {
        const did = conns.get(cid);
        conns.delete(cid);
        const s = G.seats.findIndex(x => x && x.cid === cid && x.did === did);
        if (s >= 0) {
          if (G.phase === 'lobby') G.seats[s] = null; else G.seats[s].online = false;
        }
        commit({ type: 'lobby' });
      },
      onMsg(cid, d) {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'hello') return hello(cid, d);
        if (!conns.get(cid)) return;
        const s = seatOfCid(cid);
        if (d.t === 'play') {
          const ev = s >= 0 && Array.isArray(d.cards) && d.cards.length <= 13 ? T.doPlay(G, s, d.cards.map(Number)) : null;
          if (ev) commit(ev); else ctx.send(cid, { t: 'nack' });
        } else if (d.t === 'pass') {
          const ev = s >= 0 ? T.doPass(G, s) : null;
          if (ev) commit(ev); else ctx.send(cid, { t: 'nack' });
        } else if (d.t === 'name') {
          const nm = cleanName(d.name);
          if (s >= 0 && G.phase === 'lobby' && nm) { G.seats[s].name = nm; commit({ type: 'lobby' }); }
        } else if (d.t === 'start') {
          if (isOwner(cid) && G.phase === 'lobby') startGame(!!d.fill);
        } else if (d.t === 'new') {
          if (isOwner(cid) && G.phase === 'play') { G = Object.assign(T.freshSession(G.seats), { seq: G.seq }); commit({ type: 'start' }); }
        } else if (d.t === 'kick') {
          const k = d.s;
          if (!isOwner(cid) || !Number.isInteger(k) || k < 0 || k > 3 || k === s) return;
          const x = G.seats[k];
          if (!x || x.type !== 'human' || !x.remote) return;
          banned.add(x.did);
          const kc = [...conns].find(([, v]) => v === x.did);
          G.seats[k] = G.phase === 'lobby' ? null : { type: 'bot', name: T.botName(k) };
          if (kc) { conns.delete(kc[0]); ctx.send(kc[0], { t: 'kicked' }); ctx.kick(kc[0]); }
          commit({ type: 'lobby' });
        }
      },
      destroy() { ctx.clearTimeout(timer); },
    };
  },
};
