const P = require('../poker/engine.js');

const JOIN_ORDER = [0, 3, 2, 4, 1, 5]; // người đầu (chủ phòng) ghế 0, khách thứ nhất ngồi đối diện
const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 16);
const EMOJIS = ['😀', '😂', '😎', '😍', '😮', '😢', '😭', '😡', '🤔', '😏', '🤑', '😱', '👍', '👏', '🔥', '🃏'];
const CHAT_MAX = 60;
const cleanChat = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);

module.exports = {
  prefix: 'xito-vibe-',
  create(ctx) {
    const seats0 = Array(P.NSEAT).fill(null);
    // phòng chờ: chưa chia bài, ai cũng chưa có tiền
    let G = Object.assign(P.freshSession(seats0, { start: 1000, blind: 20, timer: false }), { phase: 'lobby', chips: Array(P.NSEAT).fill(0) });
    const conns = new Map(); // cid -> device id (sau hello)
    const banned = new Set();
    const emoteLast = Array(P.NSEAT).fill(0);
    let ownerDid = null, timer = null, fresh = true;

    const seatOfDid = did => G.seats.findIndex(x => x && x.did === did);
    const seatOfCid = cid => G.seats.findIndex(x => x && x.cid === cid && conns.get(cid) === x.did);
    const auto = s => P.seatAuto(G, s);

    function fixOwner() {
      const cur = ownerDid && G.seats[seatOfDid(ownerDid)];
      if (cur && cur.online && cur.type === 'human') return;
      const s = G.seats.findIndex(x => x && x.type === 'human' && x.online);
      ownerDid = s >= 0 ? G.seats[s].did : null;
    }
    const ownerSeat = () => { fixOwner(); return ownerDid ? seatOfDid(ownerDid) : -1; };

    function broadcast(ev) {
      const os = ownerSeat();
      for (const cid of conns.keys()) {
        const s = seatOfCid(cid);
        ctx.send(cid, { t: 'state', G: P.viewFor(G, s, false, os), ev: ev || null });
      }
    }
    function commit(ev) {
      G.seq++;
      P.armTurn(G, ev);
      broadcast(ev);
      drive(ev);
    }
    const apply = ev => { if (ev) commit(ev); };

    // chạy lượt máy / người rớt mạng, lật lá chung, sang ván mới
    function drive(ev) {
      ctx.clearTimeout(timer); timer = null;
      if (!conns.size || G.phase !== 'play') return;
      const H = G.hand, wait = P.animMs(ev);
      if (!H) { timer = ctx.setTimeout(() => apply(P.startHand(G)), wait + 500); return; }
      if (H.stage === 'bet') {
        if (H.toAct < 0) { timer = ctx.setTimeout(() => apply(P.endRound(G)), wait + 500); return; }
        const s = H.toAct;
        if (!auto(s)) {
          if (H.deadline) timer = ctx.setTimeout(() => { if (G.hand === H && H.toAct === s) apply(P.doAct(G, s, 'fold')); }, Math.max(0, H.deadline - Date.now()));
          return;
        }
        timer = ctx.setTimeout(() => {
          if (G.hand !== H || H.toAct !== s) return;
          const d = G.seats[s].type === 'bot' ? P.botDecide(G, s) : { a: H.curBet > H.bet[s] ? 'fold' : 'check' };
          apply(P.doAct(G, s, d.a, d.to));
        }, wait + 650 + Math.random() * 750);
      } else if (H.stage === 'done') timer = ctx.setTimeout(() => apply(P.startHand(G)), wait + 3600);
    }

    function freshFrom(seats) {
      return Object.assign(P.freshSession(seats, G.cfg), { seq: G.seq });
    }

    function hello(cid, d) {
      const did = String(d.cid || '').slice(0, 40), name = cleanName(d.name);
      if (!did) return;
      if (banned.has(did)) { ctx.send(cid, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(cid), 300); return; }
      let s = seatOfDid(did);
      if (s >= 0) {
        // vào lại (mạng rớt / mở lại trang): thay kết nối cũ
        for (const [oc, od] of conns) if (od === did && oc !== cid) conns.delete(oc);
        const x = G.seats[s];
        x.cid = cid; x.online = true;
        if (name && G.phase === 'lobby') x.name = name;
      } else {
        s = JOIN_ORDER.find(k => !G.seats[k]);
        // ván đã bắt đầu thì không nhận người mới (người cũ rớt mạng vẫn vào lại được ở trên)
        const why = G.phase !== 'lobby' ? 'started' : s === undefined ? 'full' : '';
        if (why) { ctx.send(cid, { t: why }); ctx.setTimeout(() => ctx.kick(cid), 500); return; }
        G.seats[s] = { type: 'human', name: name || 'Người chơi ' + (s + 1), did, cid, online: true, remote: true };
        // người đầu tiên của phòng mới mang theo cấu hình của họ
        if (fresh && d.cfg && typeof d.cfg === 'object') setCfg(d.cfg);
      }
      fresh = false;
      conns.set(cid, did);
      ctx.send(cid, { t: 'welcome', seat: s });
      commit({ type: 'lobby' });
    }
    function setCfg(c) {
      if (P.START_OPTS.includes(c.start)) G.cfg.start = c.start;
      if (P.BLIND_OPTS.includes(c.blind)) G.cfg.blind = c.blind;
      if (typeof c.timer === 'boolean') G.cfg.timer = c.timer;
    }

    return {
      onJoin() {},
      onLeave(cid) {
        const did = conns.get(cid);
        conns.delete(cid);
        const s = G.seats.findIndex(x => x && x.cid === cid && x.did === did);
        if (s < 0) return;
        if (G.phase === 'lobby') G.seats[s] = null; else G.seats[s].online = false;
        commit({ type: 'lobby' });
      },
      onMsg(cid, d) {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'hello') return hello(cid, d);
        if (!conns.has(cid)) return;
        const s = seatOfCid(cid);
        if (s < 0) return;
        const owner = s === ownerSeat();
        switch (d.t) {
          case 'act': if (typeof d.a === 'string') apply(P.doAct(G, s, d.a, d.to)); break;
          case 'loan': apply(P.loan(G, s)); break;
          case 'emo': {
            const now = Date.now();
            if (EMOJIS.includes(d.e) && now - emoteLast[s] >= 1000) { emoteLast[s] = now; ctx.bcast({ t: 'emo', s, e: d.e }); }
            break;
          }
          case 'chat': {
            const m = cleanChat(d.m), now = Date.now();
            if (m && now - emoteLast[s] >= 1000) { emoteLast[s] = now; ctx.bcast({ t: 'chat', s, m }); }
            break;
          }
          case 'name': {
            const nm = cleanName(d.name);
            if (G.phase === 'lobby' && nm) { G.seats[s].name = nm; commit({ type: 'lobby' }); }
            break;
          }
          case 'cfg':
            if (owner && G.phase === 'lobby') { setCfg(d); commit({ type: 'lobby' }); }
            break;
          case 'start': {
            if (!owner || G.phase !== 'lobby') break;
            const seats = G.seats.map((x, k) => (x ? Object.assign({}, x) : d.fill ? { type: 'bot', name: 'Máy ' + P.ANIMALS[k] } : null));
            if (seats.filter(Boolean).length < 2) break;
            G = freshFrom(seats);
            commit({ type: 'start' });
            break;
          }
          case 'restart':
            if (owner && G.phase !== 'lobby') { G = freshFrom(G.seats); commit({ type: 'start' }); }
            break;
          case 'kick': {
            const k = d.s, x = Number.isInteger(k) && G.seats[k];
            if (!owner || !x || k === s || x.type !== 'human' || !x.remote) break;
            banned.add(x.did);
            const kc = [...conns].find(([, v]) => v === x.did);
            G.seats[k] = G.phase === 'lobby' ? null : { type: 'bot', name: 'Máy ' + P.ANIMALS[k] };
            if (kc) { ctx.send(kc[0], { t: 'kicked' }); conns.delete(kc[0]); ctx.setTimeout(() => ctx.kick(kc[0]), 300); }
            commit({ type: 'lobby' });
            break;
          }
        }
      },
      destroy() { ctx.clearTimeout(timer); },
    };
  },
};
