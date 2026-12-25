// Browser benchmark of the Hard bot (roadmap V9). Reports decision latency p50 / p95 / p99 (worker round trip included), main-thread
// cost of a decision, CPU time and memory per game, timeouts, fallbacks and decision quality (paired win-rate lift of the throttled /
// timed-out Hard against unthrottled Hard). No acceptance criteria: the numbers are for the owner (V9 row 4).
//   node tycoon-bots/bench.js [--games 40] [--timeout 100] [--slow 1,4,6] [--players 4] [--json file]
// Node proxy: the real bot runs in a worker_thread (tycoon-bots/worker.js) and every decision waits for its reply, so the latency is a
//   real round trip. CPU slowdown k is a model: latency × k, a decision slower than --timeout ms is dropped (the built-in computer plays).
// The real-Chrome benchmark (real Web Worker, whole games, process-level CPU contention) is tycoon-bots/bench-chrome.js.
'use strict';
const path = require('path'), fs = require('fs');
const { Worker, receiveMessageOnPort, MessageChannel } = require('worker_threads');
const { performance } = require('perf_hooks');
const T = require('../tycoon-hex/engine.js');
const { runGame, botSeats } = require('../balance/runner.js');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const GAMES = +arg('games', 40), TIMEOUT = +arg('timeout', 100), N = +arg('players', 4), SLOW = String(arg('slow', '1,4,6')).split(',').map(Number);
const SKILLS = process.argv.includes('--skills'); // V5a: optional skills on; the Hard seat picks its skills (pickSkills), the others are the built-in computer with its skill rules
const OPTS = Object.assign({ mortOn: true, aucOn: true, loanOn: true }, SKILLS ? { skills: true } : {});
const pct = (a, q) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '-');

// synchronous worker client: post the state, wait on a shared flag, read the reply
function makeClient() {
  const { port1, port2 } = new MessageChannel(), w = new Worker(path.join(__dirname, 'worker.js'), { workerData: { port: port2 }, transferList: [port2] });
  const flag = new Int32Array(new SharedArrayBuffer(4));
  let id = 0;
  return {
    call(G, s, legal) {
      const before = Atomics.load(flag, 0), t0 = performance.now();
      w.postMessage({ id: ++id, G, s, legal, flag });
      const tPost = performance.now() - t0; // main thread: structured clone + post (what the page pays itself)
      while (Atomics.load(flag, 0) === before) Atomics.wait(flag, 0, before, 1000);
      const m = receiveMessageOnPort(port1).message;
      return { action: m.action, total: performance.now() - t0, inside: m.ms, post: tPost, apply: 0 };
    },
    close() { port1.close(); return w.terminate(); },
  };
}

function playAll(client, k, seeds) {
  // one scenario: seat `seed % N` is Hard, the others are the built-in computer. k = CPU slowdown model, TIMEOUT dropped decisions
  const lat = [], post = [], out = { wins: [], decisions: 0, fallbacks: 0, timeouts: 0, cpuMs: [], heapMB: [] };
  for (const seed of seeds) {
    const me = seed % N, c0 = process.cpuUsage(), h0 = process.memoryUsage().heapUsed;
    const decide = (G, s, legal) => {
      if (s !== me) return null;
      const r = client.call(G, s, legal), eff = r.total * k;
      out.decisions++; lat.push(eff); post.push(r.post * k);
      if (k > 1 && eff > TIMEOUT) { out.timeouts++; out.fallbacks++; return null; }
      if (!r.action) out.fallbacks++;
      return r.action;
    };
    const seats = botSeats(T, N);
    if (SKILLS) { const ids = require('./strategic.js').pickSkills('solo'); if (ids) seats[me].skills = ids; } // V5d: null = drawn by the engine (random, the default); a fixed pair only with weights skillPicks
    const r = runGame(T, { seed, seats, opts: OPTS, decide, ...(SKILLS ? { plays: (G, s) => s === me } : {}) });
    const c1 = process.cpuUsage(c0);
    out.wins.push(r.winner === me ? 1 : 0);
    out.cpuMs.push((c1.user + c1.system) / 1000); // includes the worker thread: it shares the process
    out.heapMB.push(Math.max(0, process.memoryUsage().heapUsed - h0) / 1048576);
  }
  return Object.assign(out, { lat, post });
}

async function nodeBench() {
  const seeds = Array.from({ length: GAMES }, (_, i) => i + 1), client = makeClient();
  playAll(client, 1, seeds.slice(0, 3)); // warm up the worker (JIT, board model)
  const base = playAll(client, 1, seeds), rows = [];
  for (const k of SLOW) {
    const r = k === 1 ? base : playAll(client, k, seeds);
    const d = r.wins.map((w, i) => w - base.wins[i]), m = d.reduce((a, b) => a + b, 0) / d.length;
    const sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, d.length - 1)), hw = 1.96 * sd / Math.sqrt(d.length);
    rows.push({ slow: k, decisions: r.decisions, p50: pct(r.lat, .5), p95: pct(r.lat, .95), p99: pct(r.lat, .99), postP95: pct(r.post, .95),
      cpuPerGame: r.cpuMs.reduce((a, b) => a + b, 0) / r.cpuMs.length, heapMB: pct(r.heapMB, .5), timeouts: r.timeouts, fallbackShare: r.fallbacks / r.decisions,
      winRate: r.wins.reduce((a, b) => a + b, 0) / r.wins.length, liftVsUnthrottledPP: 100 * m, ci95PP: [100 * (m - hw), 100 * (m + hw)] });
  }
  await client.close();
  return rows;
}

// ── Chrome: replay recorded decision states through a real Web Worker under CPU throttling ──
(async () => {
  const res = { games: GAMES, players: N, timeoutMs: TIMEOUT };
  console.log(`Hard bot benchmark: hex ${N}p, ${GAMES} games, timeout ${TIMEOUT} ms (bench parameter, not an acceptance criterion)`);
  res.node = await nodeBench();
  console.log('Node proxy (worker_thread round trip; slowdown k = latency × k):');
  console.table(res.node.map(r => ({ slow: r.slow, decisions: r.decisions, 'p50 ms': f(r.p50), 'p95 ms': f(r.p95), 'p99 ms': f(r.p99), 'main post p95 ms': f(r.postP95), 'cpu ms/game': f(r.cpuPerGame, 1), 'heap MB': f(r.heapMB, 2), timeouts: r.timeouts, 'fallback %': f(100 * r.fallbackShare, 1), 'win %': f(100 * r.winRate, 1), 'lift vs k=1 pp': `${f(r.liftVsUnthrottledPP, 2)} [${f(r.ci95PP[0], 2)}, ${f(r.ci95PP[1], 2)}]` })));
  const j = arg('json', null); if (j && j !== true) fs.writeFileSync(j, JSON.stringify(res, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
