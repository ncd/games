// Tycoon 2 room: the owner switches board in the lobby.   node tests/tycoon2_map.js [PORT]
const PORT = process.argv[2] || '3555';
const WebSocket = require('ws'), { spawn } = require('child_process');
const sv = spawn('node', ['server.js'], { env: { ...process.env, PORT } }); sv.stderr.on('data', d => process.stderr.write('[srv] ' + d));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
function cl(code, dev, create, extra) {
  return new Promise(res => {
    const w = new WebSocket('ws://localhost:' + PORT + '/ws'), c = { w, log: [], dev };
    w.on('open', () => w.send(JSON.stringify({ _t: create ? 'create' : 'join', code, cid: 'c-' + Math.random().toString(36).slice(2) })));
    w.on('message', m => { const d = JSON.parse(m); c.log.push(d); if (d._t === 'joined') { c.send(Object.assign({ t: 'hello', cid: dev, name: 'P-' + dev, char: null, color: null }, extra)); res(c); } if (d._t === 'err') res(c); });
    c.send = p => w.send(JSON.stringify({ _t: 'up', payload: p }));
    c.state = () => [...c.log].reverse().find(x => x.t === 'state');
  });
}
const humans = G => G.seats.filter(x => x && x.type === 'human');
(async () => {
  await sleep(600);
  const code = 'tycoon2-maptest';
  const A = await cl(code, 'devA', true, { cfg: { map: 'square', loanOn: true } }); await sleep(150);
  ok(A.state().G.map === 'square' && A.state().G.seats.length === 4, 'room starts on the square board (4 seats)');
  const B = await cl(code, 'devB'), C = await cl(code, 'devC'); await sleep(150);
  ok(humans(A.state().G).length === 3, '3 players on square');
  B.send({ t: 'cfg', map: 'hex' }); await sleep(100);
  ok(A.state().G.map === 'square', 'non-owner cannot switch board');
  A.send({ t: 'cfg', map: 'hex' }); await sleep(150);
  let g = A.state().G;
  ok(g.map === 'hex' && g.seats.length === 10 && g.pl.length === 10, 'owner switches to hex: 10 seats');
  ok(humans(g).length === 3 && g.loanOn === true, 'players and settings kept');
  ok(A.state().seat === 0 && A.state().owner, 'owner keeps seat 0 and ownership');
  ok(B.state().G.map === 'hex' && B.state().seat >= 0 && C.state().seat >= 0 && B.state().seat !== C.state().seat, 'guests get distinct seats on the new board');
  // clients reload onto the new board: owner drops and comes back with the same device id
  const seatB = B.state().seat;
  A.w.close(); B.w.close(); await sleep(200);
  const A2 = await cl(code, 'devA'), B2 = await cl(code, 'devB'); await sleep(200);
  ok(A2.state().seat === 0 && A2.state().owner, 'owner reclaims seat 0 and stays owner after reload');
  ok(B2.state().seat === seatB, 'guest reclaims the same seat after reload');
  // 5 players: square (4 seats) is refused
  const D = await cl(code, 'devD'), F = await cl(code, 'devF'); await sleep(150);
  ok(humans(A2.state().G).length === 5, '5 players on hex');
  A2.send({ t: 'cfg', map: 'square' }); await sleep(150);
  ok(A2.state().G.map === 'hex', 'switch to square refused with 5 players');
  F.send({ t: 'bye' }); F.w.close(); await sleep(150);
  A2.send({ t: 'cfg', map: 'square' }); await sleep(150);
  g = A2.state().G;
  ok(g.map === 'square' && g.seats.length === 4 && humans(g).length === 4, 'switch to square with 4 players');
  A2.send({ t: 'cfg', map: 'nope' }); await sleep(100);
  ok(A2.state().G.map === 'square', 'unknown board ignored');
  // start on square: everybody ready
  for (const c of [B2, C, D]) c.send({ t: 'ready', v: true });
  await sleep(150);
  A2.send({ t: 'start', fill: true, len: 'short', cash: 'base' }); await sleep(200);
  g = A2.state().G;
  ok(g.phase === 'play' && g.map === 'square' && g.pl.every(p => p.cash >= 2000 && p.cash <= 2000 * 1.4 + 1), 'game starts on square with its start cash');
  A2.send({ t: 'cfg', map: 'hex' }); await sleep(150);
  ok(A2.state().G.map === 'square' && A2.state().G.phase === 'play', 'no board switch during a game');
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  sv.kill(); process.exit(fails ? 1 : 0);
})();
