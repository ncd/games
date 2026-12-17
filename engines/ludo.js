const L = require('../ludo/engine.js');

const JOIN_ORDER = [0, 2, 1, 3]; // người đầu (chủ phòng) ghế 0, khách thứ nhất ngồi đối diện
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 16);
const EMOJIS = ['😀', '😂', '😍', '😎', '😮', '😢', '😭', '😡', '🤔', '😴', '🤣', '😜', '👍', '👏', '🔥', '🐴'];

module.exports = {
  prefix: 'cangua-vibe-',
  create(ctx) {
    const G = { phase: 'lobby', seats: [null, null, null, null], horses: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
      turn: 0, dice: 0, rolled: false, winner: null, seq: 0 };
    const conns = new Map(); // cid -> device id (sau hello)
    const banned = new Set();
    const lastEmote = {};
    let ownerDid = null, timer = null, lastEv = null;

    const seatOfDid = did => G.seats.findIndex(x => x && x.did === did);
    const seatOfCid = cid => G.seats.findIndex(x => x && x.cid === cid && conns.get(cid) === x.did);
    const isAuto = s => { const x = G.seats[s]; return !!x && (x.type === 'bot' || (x.remote && !x.online)); };
    const pub = () => Object.assign({}, G, { seats: G.seats.map(x => x && { type: x.type, name: x.name, remote: x.remote, online: x.online }) });

    function fixOwner() {
      const cur = ownerDid && G.seats[seatOfDid(ownerDid)];
      if (cur && cur.online) return;
      const s = G.seats.findIndex(x => x && x.type === 'human' && x.online);
      ownerDid = s >= 0 ? G.seats[s].did : null;
    }
    function broadcast(ev) {
      fixOwner();
      const state = pub();
      for (const cid of conns.keys()) {
        const s = seatOfCid(cid);
        ctx.send(cid, { t: 'state', G: state, ev: ev || null, seat: s, owner: s >= 0 && G.seats[s].did === ownerDid });
      }
    }
    function drive() {
      ctx.clearTimeout(timer); timer = null;
      if (!conns.size) return;
      const p = L.plan(G, lastEv, isAuto);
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
      const seats = G.seats.map((x, k) => x ? Object.assign({}, x) : fill ? { type: 'bot', name: 'Máy ' + ['Đỏ', 'Xanh dương', 'Vàng', 'Xanh lá'][k] } : null);
      if (seats.filter(Boolean).length < 2) return;
      Object.assign(G, L.freshGame(seats), { seq: G.seq });
      commit({ type: 'start' });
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
        if (d.t === 'hello') {
          const did = String(d.cid || '').slice(0, 40), name = cleanName(d.name);
          if (!did) return;
          if (banned.has(did)) { ctx.send(cid, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(cid), 300); return; }
          conns.set(cid, did);
          let s = seatOfDid(did);
          if (s >= 0) {
            const x = G.seats[s];
            x.cid = cid; x.online = true;
            if (name && G.phase === 'lobby') x.name = name;
          } else if (G.phase === 'lobby') {
            s = JOIN_ORDER.find(k => !G.seats[k]);
            if (s === undefined) { ctx.send(cid, { t: 'full' }); conns.delete(cid); ctx.kick(cid); return; }
            G.seats[s] = { type: 'human', name: name || 'Người chơi ' + (s + 1), did, cid, online: true, remote: true };
          }
          commit({ type: 'lobby' });
          return;
        }
        const did = conns.get(cid);
        if (!did) return;
        const s = seatOfCid(cid);
        if (d.t === 'emo') {
          const now = Date.now();
          if (s >= 0 && EMOJIS.includes(d.e) && now - (lastEmote[s] || 0) >= 1000) { lastEmote[s] = now; ctx.bcast({ t: 'emo', s, e: d.e }); }
        } else if (d.t === 'roll') { if (s >= 0) { const ev = L.roll(G, s); if (ev) commit(ev); } }
        else if (d.t === 'move') {
          if (s >= 0 && Number.isInteger(d.h)) { ctx.clearTimeout(timer); const ev = L.move(G, s, d.h, Number.isInteger(d.to) ? d.to : undefined); if (ev) commit(ev); else drive(); }
        } else if (d.t === 'name') {
          const nm = cleanName(d.name);
          if (s >= 0 && G.phase === 'lobby' && nm) { G.seats[s].name = nm; commit({ type: 'lobby' }); }
        } else if (d.t === 'start') { if (isOwner(cid) && G.phase === 'lobby') startGame(!!d.fill); }
        else if (d.t === 'new') {
          if (isOwner(cid) && G.phase !== 'lobby') { Object.assign(G, L.freshGame(G.seats), { seq: G.seq }); commit({ type: 'start' }); }
        } else if (d.t === 'kick') {
          const k = d.s;
          if (!isOwner(cid) || !Number.isInteger(k) || k < 0 || k > 3 || k === s) return;
          const x = G.seats[k];
          if (!x || x.type !== 'human' || !x.remote) return;
          banned.add(x.did);
          const kc = [...conns].find(([, v]) => v === x.did);
          G.seats[k] = G.phase === 'lobby' ? null : { type: 'bot', name: 'Máy ' + ['Đỏ', 'Xanh dương', 'Vàng', 'Xanh lá'][k] };
          if (kc) { ctx.send(kc[0], { t: 'kicked' }); conns.delete(kc[0]); ctx.setTimeout(() => ctx.kick(kc[0]), 300); }
          commit({ type: 'lobby' });
        }
      },
      destroy() { ctx.clearTimeout(timer); },
    };
  },
};
