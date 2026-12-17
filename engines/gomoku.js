const R = require('../gomoku/engine.js');

// Two seats (by persistent device id). Seat s plays X (piece 1) when s === firstSeat, else O.
// Seats are kept while a game is in progress; otherwise leaving frees the seat.
module.exports = {
  prefix: 'caro-vibe-',
  create(ctx) {
    const seats = [null, null];
    const score = [{ w: 0, l: 0, d: 0 }, { w: 0, l: 0, d: 0 }];
    const dev2cid = new Map(), cid2dev = new Map(), banned = new Set();
    let moves = [], over = null, firstSeat = 0, ownerDev = null;

    const seatOf = dev => seats.indexOf(dev);
    const pieceOf = s => (s === firstSeat ? 1 : 2);
    const turnPiece = () => (moves.length % 2 === 0 ? 1 : 2);
    const connDev = dev => dev != null && dev2cid.has(dev);
    const inProgress = () => moves.length > 0 && !over;
    const owner = () => {
      if (connDev(ownerDev) && seatOf(ownerDev) >= 0) return ownerDev;
      ownerDev = seats.find(connDev) || (connDev(ownerDev) ? ownerDev : null) || [...dev2cid.keys()][0] || null;
      return ownerDev;
    };

    function sendRoom(dev) {
      const cid = dev2cid.get(dev); if (!cid) return;
      const s = seatOf(dev), o = s < 0 ? -1 : 1 - s;
      ctx.send(cid, { t: 'room', owner: owner() === dev, seated: o >= 0 && seats[o] != null, opp: o >= 0 && connDev(seats[o]), player: s >= 0 });
    }
    function sendState(dev, why) {
      const cid = dev2cid.get(dev); if (!cid) return;
      const s = seatOf(dev);
      if (s < 0) return;
      const sc = score[s];
      ctx.send(cid, { t: 'state', moves, me: pieceOf(s), score: { w: sc.w, l: sc.l, d: sc.d }, why });
      sendRoom(dev);
    }
    const roomAll = () => { owner(); for (const d of dev2cid.keys()) sendRoom(d); };
    const stateAll = why => { for (const d of dev2cid.keys()) sendState(d, why); };
    function freeSeat(s) { seats[s] = null; score[s] = { w: 0, l: 0, d: 0 }; }

    function reset(newFirst) {
      moves = []; over = null;
      if (newFirst != null) firstSeat = newFirst;
    }

    function boardCells() {
      const c = new Array(R.NN).fill(0);
      moves.forEach((q, i) => { c[q] = i % 2 === 0 ? 1 : 2; });
      return c;
    }

    function hello(cid, dev) {
      dev = String(dev || '').slice(0, 40);
      if (!dev) return;
      if (banned.has(dev)) { ctx.send(cid, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(cid), 300); return; }
      let s = seatOf(dev);
      if (s < 0) {
        s = seats.indexOf(null);
        if (s < 0) { ctx.send(cid, { t: 'full' }); ctx.setTimeout(() => ctx.kick(cid), 500); return; }
        seats[s] = dev;
      }
      const old = dev2cid.get(dev);
      if (old && old !== cid) cid2dev.delete(old);
      dev2cid.set(dev, cid); cid2dev.set(cid, dev);
      if (ownerDev == null || !connDev(ownerDev) || seatOf(ownerDev) < 0) ownerDev = dev;
      sendState(dev);
      roomAll();
    }

    function onLeave(cid) {
      const dev = cid2dev.get(cid);
      cid2dev.delete(cid);
      if (dev == null || dev2cid.get(dev) !== cid) return;
      dev2cid.delete(dev);
      const s = seatOf(dev);
      if (s >= 0 && !inProgress()) freeSeat(s);
      if (ownerDev === dev) ownerDev = null;
      roomAll();
    }

    function onMsg(cid, m) {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') return hello(cid, m.cid);
      const dev = cid2dev.get(cid);
      if (dev == null) return;
      const s = seatOf(dev);
      if (s < 0) return;
      switch (m.t) {
        case 'move': {
          const q = m.q;
          if (over || !Number.isInteger(q) || q < 0 || q >= R.NN || m.n !== moves.length || pieceOf(s) !== turnPiece() || moves.includes(q) || !connDev(seats[1 - s])) return sendState(dev);
          moves.push(q);
          const cells = boardCells();
          const p = pieceOf(s);
          if (R.lineThrough(cells, q)) { over = p; score[s].w++; score[1 - s].l++; }
          else if (moves.length === R.NN) { over = 'draw'; score[0].d++; score[1].d++; }
          const od = seats[1 - s];
          ctx.send(dev2cid.get(od), { t: 'move', q, n: moves.length - 1 });
          break;
        }
        case 'new': {
          if (!connDev(seats[1 - s])) return;
          if (moves.length) firstSeat = 1 - firstSeat;
          reset();
          stateAll();
          break;
        }
        case 'kick': {
          if (owner() !== dev) return;
          const o = seats[1 - s];
          if (o == null) return;
          banned.add(o);
          const oc = dev2cid.get(o);
          if (oc) { ctx.send(oc, { t: 'kicked' }); dev2cid.delete(o); cid2dev.delete(oc); ctx.kick(oc); }
          freeSeat(1 - s);
          score[s] = { w: 0, l: 0, d: 0 };
          reset(s);
          stateAll('kick');
          roomAll();
          break;
        }
      }
    }

    return { onJoin() {}, onLeave, onMsg, destroy() {} };
  },
};
