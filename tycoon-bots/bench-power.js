// Cost and gain of the Hard bot's throw power (roadmap V5c). One Hard seat against 3 built-in computers; every decision of the Hard seat is timed, in process (synchronous bot) and
// through the decision worker (tycoon-bots/worker.js, a real round trip like the page's). Reports p50 / p95 / max per decision, for the roll decisions (where the aim is computed)
// and for all decisions, with the power on and off, and the expected landing-value gain of the aim per roll (what the best aimed throw is worth against a plain throw).
//   node tycoon-bots/bench-power.js [--games 30] [--board hex|square] [--seed 5]
'use strict';
const path = require('path');
const { Worker, receiveMessageOnPort, MessageChannel } = require('worker_threads');
const { performance } = require('perf_hooks');
const S = require('./strategic.js');
const { runGame, botSeats } = require('../balance/runner.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const GAMES = +arg('games', 30), SEED = arg('seed', '5'), BOARDS = arg('board', 'hex,square').split(',');
const q = (a, p) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const OPTS = { mortOn: true, aucOn: true, loanOn: true };

function client(map) {
  const { port1, port2 } = new MessageChannel(), w = new Worker(path.join(__dirname, 'worker.js'), { workerData: { port: port2 }, transferList: [port2] });
  const flag = new Int32Array(new SharedArrayBuffer(4)); let id = 0;
  w.postMessage({ init: { map } }); while (!receiveMessageOnPort(port1)) Atomics.wait(flag, 0, 0, 20); // ready answer
  return { call(G, s, legal) { const b = Atomics.load(flag, 0); w.postMessage({ id: ++id, G, s, legal, flag }); while (Atomics.load(flag, 0) === b) Atomics.wait(flag, 0, b, 1000); const m = receiveMessageOnPort(port1).message; return m.action; }, close() { port1.close(); return w.terminate(); } };
}

(async () => {
  for (const board of BOARDS) {
    const T = board === 'hex' ? require('../tycoon-hex/engine.js') : require('../tycoon2/engine.js').forMap('square');
    const row = {};
    for (const mode of ['power', 'noPower', 'worker']) {
      const gains = [], allMs = [], rollMs = [], acts = { roll: 0, aimed: 0 }; let ca = null;
      const bot = S.make(T, { weights: { power: mode !== 'noPower' }, onAim: x => gains.push(x) });
      if (mode === 'worker') ca = client(board === 'hex' ? null : 'square');
      for (let g = 0; g < GAMES; g++) {
        const me = g % 4;
        runGame(T, { seed: `${SEED}-${board}-${g}`, seats: botSeats(T, 4), opts: OPTS, decide: (G, s, legal) => {
          if (s !== me) return null;
          const t0 = performance.now(), a = mode === 'worker' ? ca.call(G, s, legal) : bot(G, s, legal), ms = performance.now() - t0;
          allMs.push(ms); if (G.step === 'roll' && a && a.t === 'roll') { rollMs.push(ms); acts.roll++; if (typeof a.power === 'number') acts.aimed++; }
          return a;
        } });
      }
      if (ca) await ca.close();
      row[mode] = { all: allMs, roll: rollMs, gains, acts };
    }
    const g = row.power.gains, n = g.length, mean = g.reduce((a, x) => a + x.gain, 0) / n, best = g.reduce((a, x) => a + x.best, 0) / n;
    console.log(`## ${board}: ${GAMES} games per mode, Hard seat vs 3 built-in`);
    for (const mode of ['noPower', 'power', 'worker']) { const r = row[mode];
      console.log(`${mode.padEnd(8)} all decisions n=${r.all.length} p50 ${f(q(r.all, .5))} ms p95 ${f(q(r.all, .95))} ms max ${f(Math.max(...r.all))} ms | roll decisions n=${r.roll.length} p50 ${f(q(r.roll, .5))} p95 ${f(q(r.roll, .95))} max ${f(Math.max(...r.roll))} | aimed ${r.acts.aimed}/${r.acts.roll}`); }
    console.log(`expected landing value gain of the aim: ${f(mean, 1)} money per roll over ${n} plain-roll decisions (${f(100 * g.filter(x => x.aimed).length / n, 1)}% of them aimed; best aimed - plain on average ${f(best, 1)})`);
  }
})();
