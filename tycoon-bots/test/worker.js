// V9: the decision worker returns exactly what the bot returns in-process, and the benchmark runs end to end (Node proxy).
//   node tycoon-bots/test/worker.js
const path = require('path'), { Worker, MessageChannel, receiveMessageOnPort } = require('worker_threads'), { execFileSync } = require('child_process');
const T = require('../../tycoon-hex/engine.js'), S = require('../strategic.js'), { runGame, botSeats } = require('../../balance/runner.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const { port1, port2 } = new MessageChannel(), flag = new Int32Array(new SharedArrayBuffer(4));
const w = new Worker(path.join(__dirname, '..', 'worker.js'), { workerData: { port: port2 }, transferList: [port2] });
const direct = S.make(T); let n = 0, same = 0, acts = 0;
for (let seed = 1; seed <= 3; seed++) {
  runGame(T, { seed, seats: botSeats(T, 4), opts: { mortOn: true, aucOn: true, loanOn: true }, decide: (G, s, legal) => {
    if (s !== 0) return null;
    const b = Atomics.load(flag, 0), want = direct(G, s, legal) || null;
    w.postMessage({ id: ++n, G, s, legal, flag });
    while (Atomics.load(flag, 0) === b) Atomics.wait(flag, 0, b, 2000);
    const m = receiveMessageOnPort(port1).message;
    if (JSON.stringify(m.action) === JSON.stringify(want)) same++;
    if (want) acts++;
    return want;
  } });
}
// a game with skills (G.skills, G.skillsOn): the worker loads tycoon-skills/skills.js, so the bot's reads of the skill state (sellValue, hasMark…) must not throw: no error answers
{ let m = 0, same2 = 0, errs = 0, withSk = 0;
  for (const seed of [11, 12, 13]) {
    runGame(T, { seed, seats: botSeats(T, 4), opts: { skills: true, mortOn: true, aucOn: true, loanOn: true }, decide: (G, s, legal) => {
      if (s !== 0) return null;
      const b = Atomics.load(flag, 0), want = direct(G, s, legal) || null;
      w.postMessage({ id: 1000 + (++m), G, s, legal, flag }); if (G.skills && G.skillsOn) withSk++;
      while (Atomics.load(flag, 0) === b) Atomics.wait(flag, 0, b, 2000);
      const r = receiveMessageOnPort(port1).message;
      if (r.error) errs++; else if (JSON.stringify(r.action) === JSON.stringify(want)) same2++;
      return want;
    } });
  }
  ok(m > 50 && withSk === m && errs === 0 && same2 === m, `skills games: ${same2}/${m} answers like the in-process bot, ${errs} errors, ${withSk} with G.skills`); }
ok(n > 50 && same === n, `worker answered ${same}/${n} decisions like the in-process bot`);
ok(acts > 0, 'the bot decided something itself');
port1.close();
// an exception inside the bot is answered { id, error: true } (not a silent null); the worker stays alive for the next decision
// (the init-failure path, ready:false, cannot be provoked from outside: an unknown map falls back to the default board)
{ const { port1: p1, port2: p2 } = new MessageChannel(), fl = new Int32Array(new SharedArrayBuffer(4));
  const w2 = new Worker(path.join(__dirname, '..', 'worker.js'), { workerData: { port: p2 }, transferList: [p2] });
  const ask = msg => { w2.postMessage({ ...msg, flag: fl }); const t0 = Date.now(); let r; while (!(r = receiveMessageOnPort(p1)) && Date.now() - t0 < 5000) Atomics.wait(fl, 0, 0, 20); return r && r.message; };
  const bad = ask({ id: 1, G: null, s: 0, legal: [{ t: 'roll' }] });
  ok(bad && bad.id === 1 && bad.error === true && !('action' in bad), 'a throwing bot is answered error:true ' + JSON.stringify(bad));
  const G0 = T.freshGame(botSeats(T, 4), 25, 'luck', {}), good = ask({ id: 2, G: G0, s: 0, legal: T.legalActions(G0, 0) });
  ok(good && good.id === 2 && !good.error, 'the worker still answers after an error ' + JSON.stringify(good));
  w2.terminate(); p1.close(); }
w.terminate().then(() => {
  const out = execFileSync('node', [path.join(__dirname, '..', 'bench.js'), '--games', '3', '--slow', '1,4'], { encoding: 'utf8' });
  ok(/p95 ms/.test(out) && /fallback/.test(out), 'bench.js prints the latency table');
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
});
