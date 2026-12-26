// server integration: node tests/tycoon_srv.js tycoon|tycoon-hex PORT
const game = process.argv[2] || "tycoon", PORT = process.argv[3] || '3462';
// tycoon2:<map>: Tycoon 2 room, the creator picks that board (cfg.map)
const [gameDir, mapKey] = game.split(':'), mod = require('../' + gameDir + '/engine.js'), TT = mod.forMap ? mod.forMap(mapKey) : mod;
const prefix = { tycoon: 'typhu2-vibe-', 'tycoon-hex': 'typhu6-vibe-', tycoon2: 'tycoon2-' }[gameDir];
const WebSocket = require('ws'), { spawn } = require('child_process');
const sv = spawn('node', ['server.js'], { env: { ...process.env, PORT } }); sv.stderr.on('data', d => process.stderr.write('[srv] ' + d));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
function cl(code, dev, create, extra) {
  return new Promise(res => {
    const w = new WebSocket('ws://localhost:' + PORT + '/ws'), c = { w, log: [], dev, wc: 'c-' + Math.random().toString(36).slice(2) };
    w.on('open', () => w.send(JSON.stringify({ _t: create ? 'create' : 'join', code, cid: c.wc })));
    w.on('message', m => { const d = JSON.parse(m); c.log.push(d); if (d._t === 'joined') { c.send(Object.assign({ t: 'hello', cid: dev, name: 'P' + dev, char: null, color: null }, extra)); res(c); } if (d._t === 'err') res(c); });
    c.send = p => w.send(JSON.stringify({ _t: 'up', payload: p }));
    c.last = t => [...c.log].reverse().find(x => x.t === t);
    c.state = () => c.last('state');
  });
}
// the server never outlives the test (an uncaught socket error used to leave it behind, holding the port for the next run)
process.on('exit', () => { try { sv.kill(); } catch (e) { /* already gone */ } });
process.on('uncaughtException', e => { console.error(e); process.exit(1); });
// wait until the server listens (a fixed sleep was too short on a busy machine: ECONNREFUSED), at most 30 s
const up = () => new Promise(res => { const s = require('net').connect(+PORT, 'localhost'); s.on('connect', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });
(async () => {
  for (let k = 0; k < 300 && !(await up()); k++) await sleep(100);
  const code = prefix + 'abc123';
  const A = await cl(code, 'devA', true, { cfg: { noEv: true, mortOn: true, aucOn: true, loanOn: true, map: mapKey } });
  await sleep(150);
  let st = A.state();
  ok(st && st.G.phase === 'lobby' && st.seat === 0 && st.owner, 'creator gets seat 0 + owner, lobby');
  ok(st.G.noEv === true && st.G.mortOn === true && st.G.aucOn === true, 'creator cfg applied');
  ok(!st.G.seats[0].cid && st.G.deck.length === 0, 'cid + deck stripped from view');
  const B = await cl(code, 'devB'); await sleep(150);
  ok(B.state().seat > 0 && !B.state().owner, 'guest gets another seat, not owner');
  ok(A.state().G.seats.filter(Boolean).length === 2, 'owner sees 2 seats');
  B.send({ t: 'cfg', noEv: false }); await sleep(80); ok(A.state().G.noEv === true, 'non-owner cfg ignored');
  B.send({ t: 'start', fill: true, len: 'short', cash: 'base' }); await sleep(80); ok(A.state().G.phase === 'lobby', 'non-owner start ignored');
  A.send({ t: 'start', fill: true, len: 'short', cash: 'base' }); await sleep(100); ok(A.state().G.phase === 'lobby', 'start blocked until guest ready');
  B.send({ t: 'ready', v: true }); await sleep(80); ok(A.state().G.seats[B.state().seat].ready, 'ready relayed');
  B.send({ t: 'name', name: 'Bob' }); await sleep(80); ok(A.state().G.seats[B.state().seat].name === 'Bob', 'rename');
  A.send({ t: 'start', fill: true, len: 'short', cash: 'base' }); await sleep(150);
  st = A.state(); ok(st.G.phase === 'play' && st.ev && st.ev.type === 'start' && st.G.maxRound === TT.LENS[0].rounds, 'game started, short = 15 rounds');
  ok(st.G.seats.filter(Boolean).length === (st.G.slots || TT.NS), 'bots fill the open seats (hex: 6 slots by default)');
  ok(st.G.pl.every(p => p.cash >= TT.START_CASH && p.cash <= TT.START_CASH * (1 + TT.CHEF_BONUS) + 1), "cash=base (+chef bonus)");
  // play: whoever's turn it is (human) rolls; bots move on their own
  const humans = { [A.state().seat]: A, [B.state().seat]: B };
  let rolled = 0, turns = 0;
  for (let i = 0; i < 1200 * Math.ceil(TT.NS / 4) && rolled < 3; i++) {
    const g = A.state().G, t = g.turn;
    if (g.phase !== 'play') break;
    const h = humans[t];
    if (h && !g.auc) {
      const cl2 = h;
      if (g.step === 'roll') { cl2.send({ t: 'roll' }); rolled++; }
      else if (g.step === 'jail') cl2.send({ t: 'roll' });
      else if (g.step === 'visit') cl2.send({ t: 'skip' });
      else if (g.step === 'pick') cl2.send(g.pick.optional ? { t: 'pickSkip' } : { t: 'pick', i: g.pick.opts[0] });
      else if (g.step === 'casino') cl2.send({ t: 'casino', choice: 'even' });
      else if (g.step === 'spy') cl2.send({ t: 'spy', k: 0 });
      else if (g.step === 'debt') cl2.send({ t: 'bankrupt' });
      else if (g.step === 'end') cl2.send({ t: 'end' });
    }
    // out-of-turn intents must be ignored
    const other = Object.values(humans).find(x => x !== h);
    if (other && i % 7 === 0) other.send({ t: 'roll' });
    await sleep(60);
  }
  ok(rolled >= 3, 'humans rolled through ' + rolled + ' turns; seq=' + A.state().G.seq + ' round=' + A.state().G.round);
  ok(A.state().G.seq === B.state().G.seq, 'both clients converge on same seq');
  // emote / ping relay
  A.send({ t: 'emo', e: '😀' }); A.send({ t: 'ping', i: 3 }); await sleep(80);
  ok(B.last('emo') && B.last('ping') && B.last('ping').i === 3, 'emo/ping broadcast');
  // reconnect: B drops, comes back with the same dev id → same seat
  const bSeat = B.state().seat; B.w.close(); await sleep(150);
  ok(A.state().G.seats[bSeat].online === false, 'drop marks seat offline');
  const B2 = await cl(code, 'devB'); await sleep(150);
  ok(B2.state().seat === bSeat && A.state().G.seats[bSeat].online === true, 'rejoin reclaims same seat');
  // second tab with the same device: old gets dup
  const B3 = await cl(code, 'devB'); await sleep(200);
  ok(B2.last('dup'), 'older tab told dup');
  // owner leaves (bye): ownership moves to B, game continues
  const aSeat = A.state().seat; A.send({ t: 'bye' }); A.w.close(); await sleep(200);
  ok(B3.state().owner === true && B3.state().G.seats[aSeat].online === false, 'owner handed to B; A seat stays (offline) mid-game');
  // spectator joins mid-game: no free bot seat for hex? -> gets bot seat
  const C = await cl(code, 'devC'); await sleep(150);
  ok(C.state() && C.state().seat >= 0, 'late joiner sits in a bot seat: ' + C.state().seat);
  ok(B3.state().G.seats[C.state().seat].type === 'human', 'bot seat converted to human');
  // owner kicks C
  const cSeat = C.state().seat; B3.send({ t: 'kick', s: cSeat }); await sleep(200);
  ok(C.last('kicked') && B3.state().G.seats[cSeat].type === 'bot', 'kick -> kicked msg, seat back to bot');
  const C2 = await cl(code, 'devC'); await sleep(150);
  ok(C2.last('kicked'), 'banned device cannot rejoin');
  // restart
  B3.send({ t: 'restart', len: 'mid', cash: 'luck' }); await sleep(150);
  ok(B3.state().ev.type === 'start' && B3.state().G.seq > 0 && B3.state().G.maxRound === TT.LENS[1].rounds && B3.state().G.round === 1, 'owner restart -> fresh game (25 rounds)');
  for (const x of [A, B, B2, B3, C, C2]) try { x.w.close(); } catch (e) {}
  await sleep(200); sv.kill(); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
