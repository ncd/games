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
ok(n > 50 && same === n, `worker answered ${same}/${n} decisions like the in-process bot`);
ok(acts > 0, 'the bot decided something itself');
port1.close();
w.terminate().then(() => {
  const out = execFileSync('node', [path.join(__dirname, '..', 'bench.js'), '--games', '3', '--slow', '1,4'], { encoding: 'utf8' });
  ok(/p95 ms/.test(out) && /fallback/.test(out), 'bench.js prints the latency table');
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
});
