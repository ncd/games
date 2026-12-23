// V9: decideAsync in createController + tycoon-bots/async.js (timeout, worker error, stale answer, fallback to the synchronous bot).
//   node tycoon-bots/test/async.js
const T = require('../../tycoon-hex/engine.js'), S = require('../strategic.js'), A = require('../async.js'), { makeRng } = require('../../balance/rng.js');
const { botSeats } = require('../../balance/runner.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const tick = () => new Promise(r => setImmediate(r));
const OPTS = { mortOn: true, aucOn: true, loanOn: true };

// virtual-clock game (like balance/runner.js) that lets promises settle between timers; hooks = { decide, decideAsync }, after(ctl, G) runs once at start
async function play(seed, hooks, { maxEvents = 100000, between } = {}) {
  let now = 0, q = [], id = 1;
  const sT = (fn, ms) => { q.push({ id, at: now + ms, fn }); return id++; }, cT = h => { q = q.filter(t => t.id !== h); };
  T.setRng(makeRng(seed));
  try {
    const ctl = T.createController({ setTimeout: sT, clearTimeout: cT, now: () => now, onCommit() {}, ...hooks });
    const G = T.freshGame(botSeats(T, 4), 25, 'luck', OPTS);
    ctl.setG(G); ctl.commit({ type: 'start', steps: T.startSteps(G) });
    let n = 0;
    while (G.phase === 'play' && n++ < maxEvents) {
      await tick();
      if (between) await between(G, ctl);
      if (!q.length) { await tick(); if (!q.length) break; }
      q.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = q.shift(); now = Math.max(now, t.at); t.fn();
    }
    ctl.stop();
    return { G, hash: JSON.stringify(G.pl) + G.winner + G.round };
  } finally { T.setRng(null); }
}
// worker stand-in: answers (or not) on the next macrotask, like a real worker
function fakeWorker(mode, strat) {
  const w = { posted: [], terminated: false, postMessage(m) {
    if (m.init) return;
    w.posted.push(m);
    if (mode === 'silent') return;
    if (mode === 'err') return void setImmediate(() => w.onmessage({ data: { id: m.id, error: true, ms: 0.1 } }));
    if (mode === 'error') return void setImmediate(() => w.onerror && w.onerror(new Error('boom')));
    setImmediate(() => { if (w.terminated) return; const a = strat(m.G, m.s, m.legal) || null; w.onmessage({ data: { id: m.id, action: a, ms: 0.1 } }); });
  }, terminate() { w.terminated = true; } };
  return w;
}
// real timers are not used by the game here; the wrapper needs its own: manual timers fired from `between`
function manualTimers() { let list = [], id = 1; return { setTimeout: (fn, ms) => { list.push({ id, fn }); return id++; }, clearTimeout: h => { list = list.filter(t => t.id !== h); }, fireAll() { const l = list; list = []; l.forEach(t => t.fn()); }, size: () => list.length }; }

(async () => {
  const seed = 7, strat = S.make(T);
  const hard = (g, s, legal) => (s === 0 ? strat(g, s, legal) : null);
  const ref = await play(seed, { decide: hard });
  ok(ref.G.phase === 'over', 'reference game finishes');

  // success: the worker's answers are applied; same game as the synchronous bot
  let w = fakeWorker('ok', hard), a = A.make({ worker: w, sync: hard, timeoutMs: 1000 });
  let r = await play(seed, { decideAsync: a });
  ok(r.hash === ref.hash, 'success: same game as the synchronous bot');
  ok(a.stats.ok > 50 && a.stats.fallbacks === 0 && a.stats.timeouts === 0, 'success: answers came from the worker ' + JSON.stringify(a.stats));
  ok(w.posted.every(m => typeof m.G === 'object' && Number.isInteger(m.s) && Array.isArray(m.legal)), 'success: the worker gets a snapshot, seat and legal actions');

  // timeout: the worker never answers; the timer fires, the synchronous bot decides, same game
  const tm = manualTimers();
  w = fakeWorker('silent'); a = A.make({ worker: w, sync: hard, timeoutMs: 50, ...tm });
  r = await play(seed, { decideAsync: a }, { between: () => tm.fireAll() });
  ok(r.hash === ref.hash, 'timeout: falls back to the synchronous bot, same game');
  ok(a.stats.timeouts > 50 && a.stats.fallbacks === a.stats.timeouts, 'timeout: counted ' + JSON.stringify(a.stats));

  // late answer after the timeout is ignored: it must not resolve twice or reach the game
  { const tm2 = manualTimers(), w2 = fakeWorker('silent'), a2 = A.make({ worker: w2, sync: () => ({ t: 'sync' }), timeoutMs: 5, ...tm2 });
    const p = a2({}, 0, []); tm2.fireAll(); const got = await p;
    w2.onmessage({ data: { id: w2.posted[0].id, action: { t: 'late' } } });
    ok(got.t === 'sync' && a2.stats.ok === 0, 'late answer after a timeout is ignored'); }

  // worker error: dropped for good, the synchronous bot plays on
  w = fakeWorker('error'); a = A.make({ worker: w, sync: hard, timeoutMs: 1000 });
  r = await play(seed, { decideAsync: a });
  ok(r.hash === ref.hash && w.terminated, 'worker error: fallback, worker terminated, same game');
  ok(a.stats.errors === 1 && w.posted.length === 1, 'worker error: dropped after the first failure ' + JSON.stringify(a.stats));
  // the worker answers { id, error: true } (an exception inside it): counted, the synchronous bot plays that turn, the worker is kept
  w = fakeWorker('err'); a = A.make({ worker: w, sync: hard, timeoutMs: 1000 });
  r = await play(seed, { decideAsync: a });
  ok(r.hash === ref.hash && !w.terminated, 'error answer: synchronous fallback, same game, worker kept');
  ok(a.stats.errors > 50 && a.stats.errors === a.stats.fallbacks && a.stats.ok === 0 && a.stats.timeouts === 0, 'error answer: stats.errors counted ' + JSON.stringify(a.stats));
  // a null answer is not an error: the bot declines, the built-in computer plays, no fallback
  { const w3 = fakeWorker('ok', () => null), a3 = A.make({ worker: w3, sync: () => ({ t: 'sync' }), timeoutMs: 1000 }), got = await a3({}, 0, []);
    ok(got === null && a3.stats.errors === 0 && a3.stats.fallbacks === 0, 'null answer: the bot declines, no fallback'); }
  // no worker at all (Worker unsupported / blocked)
  a = A.make({ worker: null, sync: hard }); r = await play(seed, { decideAsync: a });
  ok(r.hash === ref.hash, 'no worker: the synchronous bot plays the same game');
  // a throwing / rejecting hook: the built-in computer plays, the game finishes
  r = await play(seed, { decideAsync: () => Promise.reject(new Error('x')) }); ok(r.G.phase === 'over', 'rejected promise: game finishes with the built-in computer');
  r = await play(seed, { decideAsync: () => { throw new Error('x'); } }); ok(r.G.phase === 'over', 'throwing hook: game finishes with the built-in computer');

  // an exception in autoDone (here onReject throws after an illegal action): the seat is not stuck, the built-in computer plays it
  { const bogus = () => Promise.resolve({ t: 'buy', lv: 99 }); let rej = 0;
    r = await play(seed, { decideAsync: bogus, onReject: () => { rej++; throw new Error('onReject boom'); } }); ok(rej > 0 && r.G.phase === 'over', 'exception in autoDone: the game finishes (no stuck seat)'); }

  // stale: the game moves on while the answer is on its way; the old answer must not be applied
  { let calls = 0, applied = 0, release = null, last = null;
    const slow = (g, s, legal) => { calls++; last = { seq: g.seq, s }; return new Promise(res => { release = () => res(strat(g, s, legal) || { t: 'roll' }); }); };
    let now = 0, q = [], id = 1;
    const ctl = T.createController({ setTimeout: (fn, ms) => { q.push({ id, at: now + ms, fn }); return id++; }, clearTimeout: h => { q = q.filter(t => t.id !== h); }, now: () => now, onCommit() {}, decideAsync: slow });
    T.setRng(makeRng(3));
    const G = T.freshGame(botSeats(T, 4), 25, 'luck', OPTS); ctl.setG(G); ctl.commit({ type: 'start', steps: T.startSteps(G) });
    q.sort((x, y) => x.at - y.at); const t = q.shift(); now = t.at; t.fn(); await tick();
    ok(calls === 1 && release, 'stale: a decision is pending');
    const before = JSON.stringify(G.pl), seq0 = G.seq;
    G.seq++; // the game moved on (another commit)
    release(); await tick(); await tick();
    ok(G.seq === seq0 + 1 && JSON.stringify(G.pl) === before, 'stale: an answer for an old G.seq changes nothing');
    // stop(): a pending answer after stop is dropped too
    G.seq--; ctl.stop(); const seq1 = G.seq; release(); await tick(); await tick();
    ok(G.seq === seq1 && JSON.stringify(G.pl) === before, 'stale: an answer after stop() changes nothing');
    T.setRng(null); }

  // the sync `decide` contract is unchanged, and decideAsync wins when both are given
  { let sy = 0, as = 0; await play(seed, { decide: () => { sy++; return null; }, decideAsync: () => { as++; return null; } }); ok(as > 0 && sy === 0, 'decideAsync is preferred over decide'); }
  // `plays` false: the hook is not even asked, the built-in computer plays the seat
  { let asked = 0; r = await play(seed, { decideAsync: () => { asked++; return Promise.resolve(null); }, plays: () => false }); ok(asked === 0 && r.G.phase === 'over', 'plays false: the hook is not asked'); }
  console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
