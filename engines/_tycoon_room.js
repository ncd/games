// Phòng chơi Cờ Tỷ Phú (cả bản vuông và lục giác) chạy trên máy chủ. Luật nằm trong <game>/engine.js (dùng chung với trình duyệt).
// Mọi người chơi đều là khách nối vào phòng; máy chủ giữ G, chạy luật, đánh thay máy / người vắng mặt và gửi
// {t:'state', G, ev, seat, owner} cho từng người sau mỗi thay đổi. Chủ phòng = người thật đang online sớm nhất (chuyển
// sang người khác khi họ thoát); chỉ chủ phòng được cài đặt, bắt đầu, mời ra, chơi lại.
const LOBBY_GRACE = 15000; // phòng chờ: giữ ghế cho khách rớt mạng chừng này ms

// Room slots (hex board only, NS 10): the owner picks how many seats are open (6 / 8 / 10, default 6), in the order of joinOrder; the others are closed.
// A phone (hello.phone === true) may only sit in a 6 slot room; the slot count cannot be raised above 6 while a phone is seated.
const SLOT_CHOICES = [6, 8, 10], PHONE_SLOTS = 6;

const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 16);

// maps (Tycoon 2): { key: { engine, joinOrder } } — the room starts on mapKey and the owner can switch board in the lobby
// ({t:'cfg', map}); G.map tells clients which board to show. Without maps the room uses engine / joinOrder.
const Strategic = require('../tycoon-bots/strategic.js');
const SKH = require('../tycoon-skills/skills.js'); // HIDDEN_SKILLS: a human lobby pick of a hidden skill is refused

module.exports = function makeRoom({ prefix, engine, joinOrder: order, maps = null, mapKey: firstMap = null, cfgKeys, extraIntents = {} }) {
  // Optional skills (S3): `skill` carries the `seq` the player saw (a stale or repeated message is ignored: no commit, G.seq unchanged); `go` (leave the dice step) carries `seq` too
  // (missing or stale: ignored). Only the operands of a skill are passed on (the engine validates them). Games add their own intents (borrow, repay) on top
  extraIntents = Object.assign({
    skill: (ctl, s, d, G) => {
      if (d.seq !== G.seq || typeof d.id !== 'string') return;
      const a = { t: 'skill', id: d.id };
      for (const k of ['target', 'i', 'opt']) if (d[k] !== undefined) a[k] = d[k];
      ctl.doSkill(s, a);
    },
    go: (ctl, s, d, G) => { if (d.seq !== G.seq) return; ctl.doGo(s); },
    payDefer: (ctl, s) => ctl.doPayDefer(s), // ENG-5 Hoãn Nợ: pay the pending debt early (doPayDefer checks the step, the cash and that skills are on)
  }, extraIntents);
  const INTENTS = ['roll', 'buy', 'buyTour', 'takeover', 'skip', 'pick', 'pickSkip', 'casino', 'spy', 'end', 'pay', 'sell', 'bankrupt', 'jailpay', 'jailcard', 'mortgage', 'redeem', 'auction'];

  return {
    prefix,
    create(ctx) {
      const conns = new Map(); // ws cid -> mã máy của người chơi (cid trong hello)
      const banned = new Set();
      let ownerDev = null, creatorWs = null, switchedAt = 0;
      // luật của bàn đang chơi (đổi được trong phòng chờ khi có maps)
      let T, NS, N, CHARS, COLORS, EMOJIS, LENS, CASHES, joinOrder, lastEmo, lastPing, G = null, ctl = null;
      const cleanChar = v => (CHARS.some(x => x.id === v) ? v : null);
      const cleanColor = v => (Number.isInteger(v) && COLORS[v] ? v : null);
      const roundsOf = key => (LENS.find(x => x.key === key) || LENS[1]).rounds;
      function useMap(key) {
        const m = maps ? maps[key] : { engine, joinOrder: order };
        T = m.engine; joinOrder = m.joinOrder;
        ({ NS, N, CHARS, COLORS, EMOJIS, LENS, CASHES } = T);
        lastEmo = Array(NS).fill(0); lastPing = Array(NS).fill(0);
        if (ctl) ctl.stop();
        // máy chơi Khó (G.botHard, chủ phòng chọn): Bot v2 quyết định thay cho máy có sẵn ở những bước nó biết làm
        const hard = Strategic.make(T);
        ctl = T.createController({ onCommit: ev => broadcast(ev), setTimeout: ctx.setTimeout, clearTimeout: ctx.clearTimeout, canDrive: () => conns.size > 0,
          decide: (g, s, legal) => (g.botHard ? hard(g, s, legal) : null),
          plays: g => !!g.botHard }); // only Khó is a decided seat (as in the page): Thường keeps the built-in computer and its built-in skill rules
        G = Object.assign(T.freshGame(Array(NS).fill(null), roundsOf('mid'), 'luck', {}), { phase: 'lobby' }, maps ? { map: key } : {}, NS >= SLOT_CHOICES[2] ? { slots: PHONE_SLOTS } : {});
        ctl.setG(G);
      }
      useMap(maps ? firstMap : null);

      const openSeats = () => (G.slots ? joinOrder.slice(0, G.slots) : joinOrder); // seats that can be taken (closed seats stay empty)
      const online = dev => [...conns.values()].includes(dev);
      const seatOfDev = dev => G.seats.findIndex(x => x && x.cid === dev);
      const flags = () => ({ noEv: !!G.noEv, mortOn: !!G.mortOn, aucOn: !!G.aucOn, loanOn: !!G.loanOn, mode: G.teamMode ? 'team' : 'solo' });
      function fixOwner() {
        const s = ownerDev ? seatOfDev(ownerDev) : -1;
        if (s >= 0 && G.seats[s].type === 'human' && online(ownerDev)) return;
        if (s >= 0 && G.phase === 'lobby' && Date.now() - switchedAt < LOBBY_GRACE) return; // vừa đổi bàn: chủ phòng đang tải lại trang
        const x = G.seats.find(q => q && q.type === 'human' && q.cid && online(q.cid));
        ownerDev = x ? x.cid : null;
      }
      const isOwner = dev => { fixOwner(); return !!dev && dev === ownerDev; };
      const view = () => Object.assign({}, G, G.slots ? { open: openSeats() } : {}, { deck: [], seats: G.seats.map(x => x && Object.assign({}, x, { cid: undefined })) });
      function broadcast(ev) {
        fixOwner();
        const g = view();
        for (const [wc, dev] of conns) {
          const s = seatOfDev(dev);
          ctx.send(wc, { t: 'state', G: g, ev: ev || null, seat: s, owner: s >= 0 && dev === ownerDev });
        }
      }
      const commitLobby = () => ctl.commit({ type: 'lobby' });
      function dropConn(wc, why) { // kết nối bị đuổi / thay thế: báo rồi đóng
        conns.delete(wc);
        if (why) ctx.send(wc, { t: why });
        ctx.setTimeout(() => ctx.kick(wc), 400);
      }
      // màu / nhân vật còn trống trong phòng (không trùng người khác)
      function freeColor(want, seat) {
        const taken = G.seats.map((x, k) => (x && k !== seat ? x.color : null));
        if (want !== null && !taken.includes(want)) return want;
        return [seat, ...COLORS.keys()].find(c => !taken.includes(c));
      }
      function freeChar(want, seat) {
        const taken = G.seats.map((x, k) => (x && k !== seat ? x.char : null));
        if (want && !taken.includes(want)) return want;
        return CHARS.map(c => c.id).find(id => !taken.includes(id)) || 'mc';
      }
      // phòng chờ: khách mất kết nối thì giữ ghế LOBBY_GRACE cho họ nối lại, quá hạn mà chưa quay lại thì trả ghế
      function lobbyHold(s) {
        const dev = G.seats[s].cid;
        ctx.setTimeout(() => {
          const s = seatOfDev(dev), x = G.seats[s]; // by device: setSlots may have moved the seat meanwhile
          if (G.phase !== 'lobby' || !x || x.cid !== dev || x.online !== false || online(dev)) return;
          G.seats[s] = null; commitLobby();
        }, LOBBY_GRACE);
      }
      function applyCfg(c) {
        if (!c || typeof c !== 'object') return;
        if (maps && typeof c.map === 'string') switchMap(c.map);
        for (const k of cfgKeys) if (typeof c[k] === 'boolean') G[k] = c[k];
        if (c.slots !== undefined) setSlots(c.slots);
      }
      // owner changes the slot count (lobby only). Refused (the owner gets {t:'slotsNo', why}) when: a phone is seated and the new count is above 6 (why 'phone', names),
      // or more people are seated than the new count (why 'seated', n, have). Never drops anybody. People sitting on a seat that closes are moved to free open seats
      function setSlots(n) {
        if (!G.slots || G.phase !== 'lobby' || !SLOT_CHOICES.includes(n) || n === G.slots) return;
        const owner = [...conns].find(([, dev]) => dev === ownerDev), no = m => { if (owner) ctx.send(owner[0], Object.assign({ t: 'slotsNo' }, m)); };
        const people = G.seats.filter(Boolean);
        const phones = people.filter(x => x.phone).map(x => x.name);
        if (n > PHONE_SLOTS && phones.length) return no({ why: 'phone', names: phones });
        if (people.length > n) return no({ why: 'seated', n, have: people.length });
        const open = joinOrder.slice(0, n);
        for (let k = 0; k < NS; k++) {
          if (!G.seats[k] || open.includes(k)) continue;
          const to = open.find(j => !G.seats[j]);
          G.seats[to] = G.seats[k]; G.seats[k] = null;
          G.pl[to].char = G.seats[to].char; G.pl[k].char = null;
        }
        G.slots = n;
      }
      // đổi bàn trong phòng chờ: tạo lại phòng chờ với số ghế của bàn mới, giữ người chơi (chủ phòng ngồi đầu) và cài đặt.
      // Không đổi nếu số người trong phòng nhiều hơn số ghế của bàn mới. Mọi người tải lại trang sang bàn mới (G.map)
      // và nhận lại ghế theo mã máy (trong lúc tải lại: onLeave giữ ghế LOBBY_GRACE như rớt mạng)
      function switchMap(key) {
        if (!maps || !maps[key] || key === G.map || G.phase !== 'lobby') return;
        const old = G, people = old.seats.filter(x => x && x.type === 'human');
        if (people.length > maps[key].engine.NS) return;
        people.sort((a, b) => (b.cid === ownerDev) - (a.cid === ownerDev));
        useMap(key);
        G.seq = old.seq;
        for (const k of cfgKeys) G[k] = old[k];
        people.forEach((x, n) => {
          const s = joinOrder[n];
          G.seats[s] = Object.assign({}, x);
          G.seats[s].color = freeColor(cleanColor(x.color), s);
          G.seats[s].char = freeChar(cleanChar(x.char), s); G.pl[s].char = G.seats[s].char;
        });
        switchedAt = Date.now();
      }

      function hello(wc, d) {
        const dev = String(d.cid || '').slice(0, 40), name = cleanName(d.name);
        if (!dev) return;
        if (banned.has(dev)) { conns.delete(wc); ctx.send(wc, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(wc), 400); return; }
        for (const [ow, odev] of [...conns]) if (odev === dev && ow !== wc) dropConn(ow, 'dup');
        conns.set(wc, dev);
        let s = seatOfDev(dev), joined = null;
        const phone = d.phone === true;
        // giữa ván mà mở link trong tab mới (cid khác): trùng tên với ghế đang mất kết nối thì nhận lại ghế đó
        if (s < 0 && G.phase !== 'lobby' && name) s = G.seats.findIndex(x => x && x.type === 'human' && x.remote && !x.online && cleanName(x.name).toLowerCase() === name.toLowerCase());
        // a phone cannot take a NEW seat in a room with more than 6 slots (a seated player reconnecting is never refused)
        if (s < 0 && phone && G.slots > PHONE_SLOTS) { conns.delete(wc); ctx.send(wc, { t: 'phone6', slots: G.slots }); ctx.setTimeout(() => ctx.kick(wc), 500); return; }
        if (s >= 0) {
          Object.assign(G.seats[s], { cid: dev, online: true }); delete G.seats[s].lostAt;
          if (G.seats[s].remote) G.seats[s].phone = phone || undefined;
          if (name && G.phase === 'lobby') G.seats[s].name = name;
        } else if (G.phase === 'lobby') {
          s = openSeats().find(k => !G.seats[k]);
          if (s === undefined) { conns.delete(wc); ctx.send(wc, { t: 'full', slots: G.slots || NS }); ctx.setTimeout(() => ctx.kick(wc), 500); return; }
          G.seats[s] = { type: 'human', name: name || 'Người chơi ' + (s + 1), cid: dev, online: true, remote: true, char: freeChar(cleanChar(d.char), s), color: null, ready: false, ...(phone ? { phone: true } : {}) };
          G.seats[s].color = freeColor(cleanColor(d.color), s);
          G.pl[s].char = G.seats[s].char;
        } else {
          // ván đang chơi (hoặc vừa xong): người vào sau ngồi vào ghế máy còn trong ván, nhận luôn tiền và đất của máy; hết ghế máy thì xem
          s = joinOrder.find(k => G.seats[k] && G.seats[k].type === 'bot' && (G.phase !== 'play' || !G.pl[k].out));
          if (s === undefined) s = -1;
          if (s >= 0) {
            const bot = G.seats[s];
            G.seats[s] = { type: 'human', name: name || 'Người chơi ' + (s + 1), cid: dev, online: true, remote: true, char: G.pl[s].char, color: bot.color, ...(phone ? { phone: true } : {}), ...(Number.isInteger(bot.team) ? { team: bot.team } : {}) };
            joined = { s, bot: bot.name };
          }
        }
        fixOwner();
        if (wc === creatorWs) { creatorWs = null; if (G.phase === 'lobby' && s >= 0 && isOwner(dev)) applyCfg(d.cfg); }
        if (joined && G.phase === 'play') ctl.commit({ type: 'turn', s: joined.s, steps: [{ k: 'join', s: joined.s, bot: joined.bot }] });
        else commitLobby();
      }

      function startGame(restart, d) {
        const len = LENS.some(x => x.key === d.len) ? d.len : 'mid', cash = CASHES.some(x => x.key === d.cash) ? d.cash : 'luck', f = flags();
        const owner = ownerDev ? seatOfDev(ownerDev) : -1;
        // optional skills: cfg key `skillsOn` (G.skillsOn) when the engine has them. Picks that are not valid for the final mode (e.g. a team skill after Team Mode was
        // switched off) are dropped, so that seat gets random picks; a game without skills must not keep the skills of the previous game
        const skillsOn = !!G.skillsOn && !!T.SKILLS, fresh = Object.assign({}, f, skillsOn ? { skills: { picks: 'random' } } : {});
        delete G.skills; delete G.roll;
        const cleanPicks = seats => { for (const x of seats) if (x && x.skills && !T.skillPicksOk(x.skills, f.mode)) delete x.skills; return seats; };
        // V5d: a computer seat is drawn by the engine from the seeded 'skillpick' stream (computers have no lobby picks of their own); on a Khó table it is flagged skillsDistinct
        // (no identical pair on two Khó seats). Strategic.pickSkills(mode) is only non-null when the weights force a fixed pair (skillPicks, the Lab option; V5a pair)
        const botPicks = seats => { const hard = skillsOn && G.botHard, ids = hard ? Strategic.pickSkills(f.mode) : null; for (const x of seats) if (x && x.type === 'bot') { delete x.skillsDistinct; if (ids) x.skills = ids.slice(); else { delete x.skills; if (hard) x.skillsDistinct = true; } } return seats; };
        if (restart) {
          Object.assign(G, T.freshGame(botPicks(cleanPicks(G.seats)), roundsOf(len), cash, fresh), { seq: G.seq }, f);
        } else {
          const open = openSeats();
          let seats = G.seats.map((x, k) => x ? Object.assign({}, x) : d.fill && open.includes(k) ? { type: 'bot', name: null, char: null } : null); // tên máy: assignColors đặt
          if (G.teamMode) {
            // Team Mode: teams of 2 → 4 / 6 / 8 players; "fill with computers" only fills up to the next allowed size
            const people = G.seats.filter(Boolean).length, want = d.fill ? T.TEAM_SIZES.find(n => n >= people) : people;
            if (!T.TEAM_SIZES.includes(want)) return;
            let extra = want - people;
            if (want > open.length) return;
            seats = G.seats.map((x, k) => (x ? Object.assign({}, x) : open.includes(k) && extra-- > 0 ? { type: 'bot', name: null, char: null } : null));
          }
          if (seats.filter(Boolean).length < 2) return;
          if (seats.some((x, k) => x && x.remote && k !== owner && (!x.ready || x.online === false))) return; // mọi khách phải bấm Sẵn sàng (và đang kết nối)
          if (G.charRand) for (const x of seats) if (x) x.char = null; // nhân vật ngẫu nhiên: freshGame chia lại, không trùng nhau
          Object.assign(G, T.freshGame(botPicks(cleanPicks(seats)), roundsOf(len), cash, fresh), { seq: G.seq }, f);
        }
        ctl.commit({ type: 'start', steps: T.startSteps(G) });
      }

      function kick(k) {
        const x = G.seats[k];
        if (!x || x.type !== 'human' || !x.remote) return;
        banned.add(x.cid);
        for (const [wc, dev] of [...conns]) if (dev === x.cid) { conns.delete(wc); ctx.send(wc, { t: 'kicked' }); ctx.setTimeout(() => ctx.kick(wc), 400); }
        if (G.phase === 'lobby') G.seats[k] = null;
        else G.seats[k] = { type: 'bot', name: T.botName(G.seats, k), char: G.pl[k].char || x.char || null, color: x.color, ...(Number.isInteger(x.team) ? { team: x.team } : {}) };
        commitLobby();
      }

      function onMsg(wc, d) {
        if (!d || typeof d !== 'object') return;
        if (d.t === 'hello') return hello(wc, d);
        const dev = conns.get(wc);
        if (!dev) return;
        const s = seatOfDev(dev);
        if (d.t === 'bye') {
          conns.delete(wc);
          if (s >= 0) {
            // khách bấm rời phòng: ở phòng chờ thì trả ghế ngay, không giữ chỗ
            if (G.phase === 'lobby') G.seats[s] = null;
            else Object.assign(G.seats[s], { online: false, lostAt: Date.now(), vc: false, mic: false });
            commitLobby();
          }
          return;
        }
        if (s < 0) return;
        const x = G.seats[s], play = G.phase === 'play';
        switch (d.t) {
          case 'name': if (G.phase === 'lobby') { const nm = cleanName(d.name); if (nm) { x.name = nm; commitLobby(); } } return;
          case 'char': if (G.phase === 'lobby' && !G.charRand) { const ch = cleanChar(d.c); if (ch && freeChar(ch, s) === ch) { x.char = ch; G.pl[s].char = ch; commitLobby(); } } return;
          case 'color': if (G.phase === 'lobby') { const c = cleanColor(d.c); if (c !== null && freeColor(c, s) === c) { x.color = c; commitLobby(); } } return;
          // optional skills (S3): the seat's two picks for the next game ([] / null = random), public like the rest of G.seats; checked again at start
          case 'picks':
            if (G.phase === 'lobby' && (d.ids === null || (Array.isArray(d.ids) && d.ids.length === 0))) { delete x.skills; commitLobby(); }
            else if (G.phase === 'lobby' && Array.isArray(d.ids) && d.ids.every(v => typeof v === 'string') && T.skillPicksOk(d.ids, G.teamMode ? 'team' : 'solo') && !d.ids.some(SKH.isHidden)) { x.skills = d.ids.slice(); commitLobby(); }
            return;
          case 'ready': if (G.phase === 'lobby') { x.ready = !!d.v; commitLobby(); } return;
          case 'cfg': if (G.phase === 'lobby' && isOwner(dev)) { applyCfg(d); commitLobby(); } return;
          // Team Mode: the owner puts a player in a team (d.team 0..3, or null = automatic); checked again at start (assignTeams)
          case 'team':
            if (G.phase === 'lobby' && isOwner(dev) && G.teamMode && Number.isInteger(d.s) && G.seats[d.s] && (d.team === null || (Number.isInteger(d.team) && d.team >= 0 && d.team < T.TEAM_NAMES.length))) {
              if (d.team === null) delete G.seats[d.s].team; else G.seats[d.s].team = d.team;
              commitLobby();
            }
            return;
          case 'start': if (G.phase === 'lobby' && isOwner(dev)) startGame(false, d); return;
          case 'restart': if (G.phase !== 'lobby' && isOwner(dev)) startGame(true, d); return;
          case 'kick': if (isOwner(dev) && Number.isInteger(d.s) && d.s >= 0 && d.s < NS && d.s !== s) kick(d.s); return;
          case 'vc': Object.assign(x, { vc: !!d.on, mic: !!d.on && !!d.mic, pid: wc }); commitLobby(); return; // voice chat: pid = mã kết nối ws, các máy tự nối WebRTC với nhau
          case 'back': return ctl.doBack(s);
          case 'away': return ctl.doAway(s);
          case 'bid': if (Number.isInteger(d.id) && Number.isInteger(d.amt)) ctl.doBid(s, d.id, d.amt); return;
          case 'gift': if (Number.isInteger(d.to) && Number.isInteger(d.amt)) ctl.doGift(s, d.to, d.amt); return;
          case 'ping':
            if (!Number.isInteger(d.i) || d.i < 0 || d.i >= N || Date.now() - lastPing[s] < 800) return;
            lastPing[s] = Date.now(); ctx.bcast({ t: 'ping', s, i: d.i }); return;
          case 'emo':
            if (!EMOJIS.includes(d.e) || Date.now() - lastEmo[s] < 500) return;
            lastEmo[s] = Date.now(); ctx.bcast({ t: 'emo', s, e: d.e }); return;
        }
        if (INTENTS.includes(d.t) && play && G.turn === s) {
          const i = Number.isInteger(d.i) ? d.i : -1;
          switch (d.t) {
            case 'roll': return ctl.doRoll(s, d.par, d.power); case 'buy': return ctl.doBuy(s, d.lv); case 'buyTour': return ctl.doBuyTour(s); case 'takeover': return ctl.doTakeover(s);
            case 'skip': return ctl.doSkip(s); case 'pick': return ctl.doPick(s, i); case 'pickSkip': return ctl.doPickSkip(s); case 'casino': return ctl.doCasino(s, d.choice); case 'spy': return ctl.doSpy(s, d.k);
            case 'end': return ctl.doEnd(s); case 'pay': return ctl.doPayDebt(s); case 'sell': return ctl.doSell(s, i); case 'bankrupt': return ctl.doBankrupt(s);
            case 'jailpay': return ctl.doJailPay(s); case 'jailcard': return ctl.doJailCard(s);
            case 'mortgage': return ctl.doMortgage(s, i); case 'redeem': return ctl.doRedeem(s, i); case 'auction': return ctl.doAuction(s, i);
          }
        }
        if (Object.prototype.hasOwnProperty.call(extraIntents, d.t) && play && G.turn === s) extraIntents[d.t](ctl, s, d, G);
      }

      function onLeave(wc) {
        const dev = conns.get(wc);
        conns.delete(wc);
        if (dev === undefined || online(dev)) return; // đã bye, hoặc còn tab khác của cùng người
        const s = seatOfDev(dev);
        if (s < 0) return;
        Object.assign(G.seats[s], { online: false, lostAt: Date.now(), vc: false, mic: false }); // chờ OFF_GRACE cho họ nối lại rồi máy mới đánh thay
        if (G.phase === 'lobby') lobbyHold(s);
        commitLobby();
      }

      return {
        onJoin(wc, info) { if (info && info.creator) creatorWs = wc; },
        onLeave, onMsg,
        destroy() { ctl.stop(); },
      };
    },
  };
};
