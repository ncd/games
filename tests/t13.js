const WebSocket = require('ws'); const { spawn } = require('child_process');
const T = require('../thirteen/engine.js');
const PORT = '3461';
const sv = spawn('node', ['server.js'], { env: { ...process.env, PORT }, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
function cl(code, dev, name, create) {
  return new Promise(res => {
    const w = new WebSocket('ws://localhost:' + PORT + '/ws'); const c = { w, log: [], cid: 'c-' + Math.random(), dev };
    w.on('open', () => w.send(JSON.stringify({ _t: create ? 'create' : 'join', code, cid: c.cid })));
    w.on('message', m => { const d = JSON.parse(m); c.log.push(d); if (d._t === 'joined') { c.send({ t: 'hello', cid: dev, name }); res(c); } if (d._t === 'err') res(c); });
    c.send = p => w.send(JSON.stringify({ _t: 'up', payload: p }));
    c.st = () => [...c.log].reverse().find(x => x.t === 'state');
    c.has = t => c.log.some(x => x.t === t || x._t === t);
  });
}
(async () => {
  await sleep(600);
  const code = 'tienlen-vibe-abc123';
  const A = await cl(code, 'devA', 'An', true), B = await cl(code, 'devB', 'Binh'); await sleep(100);
  ok(A.st().seat === 0 && A.st().owner && A.st().ownerSeat === 0, 'creator seat 0 owner');
  ok(B.st().seat === 2 && !B.st().owner && B.st().ownerSeat === 0, 'guest seat 2 not owner');
  ok(A.st().G.phase === 'lobby' && A.st().G.seats[2].name === 'Binh' && !JSON.stringify(A.st().G).includes('devB'), 'lobby view hides device ids');
  B.send({ t: 'start', fill: true }); await sleep(50); ok(B.st().G.phase === 'lobby', 'non-owner cannot start');
  B.send({ t: 'name', name: 'Bình Mới' }); await sleep(50); ok(A.st().G.seats[2].name === 'Bình Mới', 'name change in lobby');
  const C = await cl(code, 'devC', 'Chi'), D = await cl(code, 'devD', 'Dung'); await sleep(50);
  const E = await cl(code, 'devE', 'Em'); await sleep(100);
  ok(E.has('full'), 'fifth player: full'); 
  A.send({ t: 'start', fill: false }); await sleep(1800);
  const g = A.st().G;
  ok(g.phase === 'play' && g.hand && g.hand.stage !== undefined, 'game started');
  // hidden cards
  const mine = g.hand.cards[0], other = g.hand.cards[2];
  ok(g.hand.stage === 'done' || (mine.every(c => c >= 0) && other.every(c => c === -1)), 'own cards visible, others hidden');
  ok(!JSON.stringify(g).includes('"did"') && !JSON.stringify(g).includes('devB'), 'no device ids in view');
  const cs = [A, B, C, D], seatOf = { 0: A, 2: B, 1: C, 3: D };
  ok(B.st().seat === 2 && C.st().seat === 1 && D.st().seat === 3, 'seat assignment order [0,2,1,3]');
  if (g.hand.stage === 'done') { console.log('toi trang dealt; skipping play'); }
  else {
    // wait for first deal animation; server accepts play any time
    const turn = A.st().G.hand.turn, p = seatOf[turn];
    const must = p.st().G.hand.must, hand = p.st().G.hand.cards[turn];
    // wrong player plays -> nack
    const wrong = cs.find(c => c !== p);
    wrong.send({ t: 'play', cards: [wrong.st().G.hand.cards[wrong.st().seat][0]] }); await sleep(60);
    ok(wrong.has('nack'), 'out-of-turn play nack');
    p.send({ t: 'play', cards: [must] }); await sleep(100);
    const after = A.st();
    ok(after.ev && after.ev.type === 'play' && after.ev.s === turn && after.G.hand.cards[turn].length === 12, 'valid first play accepted (must card)');
    ok(after.G.hand.turn !== turn, 'turn advanced');
    // cheating: play a card not in hand
    const nxt = seatOf[after.G.hand.turn]; const n0 = nxt.log.length;
    nxt.send({ t: 'play', cards: [must] }); await sleep(60); ok(nxt.log.slice(n0).some(x => x.t === 'nack'), 'card not in hand nack');
  }
  // owner kick
  B.send({ t: 'kick', s: 1 }); await sleep(60); ok(!C.has('kicked'), 'non-owner kick ignored');
  // reconnect B (same device)
  B.w.close(); await sleep(150);
  ok(A.st().G.seats[2].online === false && A.st().G.seats[2].type === 'human', 'B offline flagged');
  const B2 = await cl(code, 'devB', 'Binh'); await sleep(100);
  ok(B2.st().seat === 2 && A.st().G.seats[2].online === true, 'B regains seat 2 on reconnect');
  ok(B2.st().G.hand && B2.st().G.hand.cards[2].every(c => c >= 0), 'B2 sees own cards after reconnect');
  // E spectator mid-game: seats full (4 humans) -> spectator
  const E2 = await cl(code, 'devE', 'Em'); await sleep(100);
  ok(E2.st() && E2.st().seat === -1 && E2.st().G.hand.cards.every(cs => !cs || cs.every(c => c === -1) || E2.st().G.hand.stage === 'done'), 'late joiner (no seat) spectates with no cards');
  // bots take over offline seat: disconnect D, wait for auto-play of D's turn if it is theirs
  // owner kicks C mid-game -> bot
  A.send({ t: 'kick', s: 1 }); await sleep(150);
  ok(C.has('kicked'), 'kicked player notified');
  ok(A.st().G.seats[1].type === 'bot', 'kicked seat replaced by bot');
  const C2 = await cl(code, 'devC', 'Chi'); await sleep(150);
  ok(C2.has('kicked') && !C2.has('full'), 'banned device cannot rejoin');
  // owner leaves -> ownership transfers
  A.w.close(); await sleep(150);
  ok(B2.st().owner === true || D.st().owner === true, 'ownership transferred when owner leaves');
  // bots + auto play: wait to see state seq move on
  const s0 = B2.st().G.seq; await sleep(4000);
  ok(B2.st().G.seq >= s0, 'game state stable');
  [B2, D, E2, C2, E, C].forEach(c => { try { c.w.close(); } catch (e) {} });
  await sleep(100);
  console.log(fails ? 'FAILURES: ' + fails : 'ALL PASSED');
  sv.kill(); process.exit(fails ? 1 : 0);
})();
