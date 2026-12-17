const WebSocket = require('ws'); const { spawn } = require('child_process');
const PORT = 3470;
const sv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
let svErr = ''; sv.stderr.on('data', d => { svErr += d; }); sv.stdout.on('data', () => {});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
function cl(code, dev, create, extra) {
  return new Promise(res => {
    const w = new WebSocket('ws://localhost:' + PORT + '/ws'); const c = { w, log: [], dev, cid: 'c-' + Math.random() };
    w.on('open', () => w.send(JSON.stringify({ _t: create ? 'create' : 'join', code, cid: c.cid })));
    w.on('message', m => { const d = JSON.parse(m); c.log.push(d); if (d._t === 'joined') { c.send(Object.assign({ t: 'hello', cid: dev, name: dev, ci: -1 }, extra || {})); res(c); } if (d._t === 'err') res(c); });
    c.send = p => w.readyState === 1 && w.send(JSON.stringify({ _t: 'up', payload: p }));
    c.last = t => [...c.log].reverse().find(x => x.t === t);
    c.all = t => c.log.filter(x => x.t === t);
  });
}
(async () => {
  await sleep(600);
  const code = 'kegiamao-vibe-abc123';
  const A = await cl(code, 'devA', true, { S0: { bots: 3, imps: 1, time: 5, map: 0, view: '3', evt: false } });
  await sleep(150);
  ok(A.last('welcome'), 'A welcome'); const ra = A.last('room');
  ok(ra && ra.ph === 'lobby' && ra.M.length === 1 && ra.M[0].host && ra.S.bots === 3 && ra.S.evt === false, 'A is owner, S0 applied');
  const B = await cl(code, 'devB', false); await sleep(150);
  ok(B.last('room').M.length === 2 && !B.last('room').M.find(m => m.cid === 'devB').host, 'B joined, not host');
  ok(new Set(B.last('room').M.map(m => m.ci)).size === 2, 'distinct colors');
  // non-owner can't change settings / start
  B.send({ t: 'set', k: 'bots', v: 8 }); B.send({ t: 'start' }); await sleep(100);
  ok(A.last('room').S.bots === 3 && !A.last('full'), 'non-owner set/start ignored');
  A.send({ t: 'set', k: 'bots', v: 1 }); await sleep(100);
  ok(A.last('room').S.bots === 1, 'owner set bots=1 (needs total>=4 -> 3 total)');
  A.send({ t: 'start' }); await sleep(100); ok(!A.last('full'), 'cannot start with <4 players');
  A.send({ t: 'set', k: 'bots', v: 2 }); A.send({ t: 'set', k: 'map', v: 'random' }); A.send({ t: 'set', k: 'bogus', v: 1 }); A.send({ t: 'set', k: 'imps', v: 99 }); await sleep(100);
  const S = A.last('room').S; ok(S.bots === 2 && S.imps === 1 && !('bogus' in S), 'validated settings (imps clamped by total)');
  A.send({ t: 'start' }); await sleep(100); ok(!A.last('full'), 'cannot start until guests ready');
  B.send({ t: 'ready', v: true }); await sleep(100);
  A.send({ t: 'hb', ts: 1 }); await sleep(50); ok(A.last('hbr') && A.last('hbr').ts === 1, 'hb -> hbr');
  A.send({ t: 'start' }); await sleep(300);
  const fA = A.last('full'), fB = B.last('full');
  ok(fA && fB && fA.P.length === 4 && fA.ph === 'reveal' && fA.tasks.length === 5, 'both got full (4 players)');
  ok(A.last('room').ph === 'game', 'room ph=game');
  const imps = [fA, fB].filter(f => f.P.some(q => q.imp)); ok(imps.length <= 1 && (fA.P.filter(q => q.imp).length + fB.P.filter(q => q.imp).length) <= 1, 'roles hidden from the other crew');
  await sleep(3800);
  const nSnap0 = A.all('s').length; await sleep(700);
  const nSnap = A.all('s').length - nSnap0; ok(nSnap >= 6, 'snapshots flowing (~15/s): ' + nSnap + ' in 0.7s');
  const s = A.last('s'); ok(s.p.length === 4 && typeof s.gl === 'number' && s.kc !== undefined, 'snapshot shape');
  // movement echo
  const myid = fA.id, bid = fB.id; const p0 = fA.P[myid];
  A.send({ t: 'pos', sq: 1, x: p0.x + 40, y: p0.y, d: 1, m: 1, v: -1, vx: 100, vy: 0, z: 0, c: 0 }); await sleep(250);
  ok(B.last('s').p[myid][0] === p0.x + 40, 'A pos visible to B in snapshots');
  // B drops -> bot takes over; reconnect gets full again
  B.w.close(); await sleep(300);
  ok(A.last('room').M.find(m => m.cid === 'devB').online === false, 'B offline in room list');
  const B2 = await cl(code, 'devB', false); await sleep(200);
  const f2 = B2.last('full'); ok(f2 && f2.id === bid && f2.ph === 'play', 'B regains seat via full');
  // late joiner waits
  const C = await cl(code, 'devC', false); await sleep(200);
  ok(C.last('room') && C.last('room').M.find(m => m.cid === 'devC').wait && !C.last('full') && !C.all('s').length, 'late joiner waits, no game data');
  // idle impostor etc skipped; kick C by owner
  A.send({ t: 'kick', cid: 'devC' }); await sleep(900);
  ok(C.last('kicked') && !A.last('room').M.find(m => m.cid === 'devC'), 'owner kicked C');
  const C2 = await cl(code, 'devC', false); await sleep(200); ok(C2.last('kicked'), 'banned C cannot rejoin');
  // duplicate tab
  const A2 = await cl(code, 'devA', false); await sleep(200);
  ok(A.last('dup'), 'old tab got dup'); ok(A2.last('full') && A2.last('full').id === myid, 'new tab got full');
  // owner leaves (drop): ownership passes
  A2.w.close(); await sleep(300);
  ok(B2.last('room').M.find(m => m.host && m.cid === 'devB'), 'owner passes to B when A drops');
  // actions: report with no body ignored; emerg far from button ignored
  B2.send({ t: 'emerg' }); await sleep(100);
  ok(B2.all('meet').length === 1 && B2.last('meet').r === bid, 'emergency near button starts meeting (reporter B)');
  await sleep(350); B2.send({ t: 'say', text: 'xin chào' }); await sleep(150); ok(B2.all('chat').some(c => c.text === 'xin chào' && c.p === bid), 'chat echoed to sender');
  B2.send({ t: 'vote', p: -1 }); await sleep(100); ok(B2.all('voted').some(v => v.v === bid), 'vote broadcast');
  B2.w.close(); A.w.close(); C.w.close(); C2.w.close(); await sleep(300);
  ok(!/Error|at /.test(svErr), 'no server errors' + (svErr ? '\n' + svErr.slice(0, 500) : ''));
  sv.kill(); console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
