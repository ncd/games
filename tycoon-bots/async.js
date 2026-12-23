// Asynchronous Hard bot (roadmap V9): decideAsync(G, s, legal) → Promise<action | null> for createController (tycoon-hex/engine.js).
// The decision is made by a Web Worker (tycoon-bots/worker.js) on a snapshot of the game. Whatever goes wrong falls back to the
// synchronous bot (strategic.js) so a computer seat never waits for long and never stalls:
//   - the worker answers later than timeoutMs      → the synchronous bot decides, the late answer is ignored
//   - the worker raises an error / cannot start     → the synchronous bot decides, now and for every later call (the worker is dropped)
//   - the worker answers { id, error: true }       → stats.errors, the synchronous bot decides this turn (the worker stays; the next turn is tried again)
//   - the worker says null                          → null (the bot declines: the built-in computer plays, same as the synchronous bot returning null)
//   - an answer without an id is ignored (the timeout then falls back); an action is not validated here: the controller refuses an illegal one (onReject → built-in computer)
// A stale answer (the game moved on while the worker thought) is dropped by the controller, which compares G.seq.
//   const decideAsync = TycoonAsyncBot.make({ worker, sync, timeoutMs, map })
//   worker: { postMessage, terminate?, onmessage, onerror } (a Web Worker or anything shaped like it); sync: decide(G, s, legal)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonAsyncBot = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function make({ worker, sync, timeoutMs = 250, map = null, setTimeout: st = setTimeout, clearTimeout: ct = clearTimeout }) {
    const pending = new Map(); // id → settle(action | undefined); undefined = use the synchronous bot
    const stats = { calls: 0, ok: 0, timeouts: 0, errors: 0, fallbacks: 0, late: 0 };
    let id = 0, alive = !!worker;
    const drop = () => { if (!alive) return; alive = false; stats.errors++; try { worker.terminate && worker.terminate(); } catch (e) {} for (const f of [...pending.values()]) f(undefined); };
    if (worker) {
      worker.onmessage = e => { const m = e && e.data; if (!m || !m.id) return; if (pending.has(m.id)) { if (m.error) { stats.errors++; pending.get(m.id)(undefined); } else pending.get(m.id)(m.action || null); } else stats.late++; }; // an unknown id = a late answer (after its timeout): ignored, counted
      worker.onerror = () => drop();
      try { worker.postMessage({ init: { map } }); } catch (e) { alive = false; }
    }
    const viaSync = (G, s, legal) => { stats.fallbacks++; try { return sync ? sync(G, s, legal) : null; } catch (e) { return null; } };
    const decideAsync = (G, s, legal) => new Promise(resolve => {
      stats.calls++;
      if (!alive) return resolve(viaSync(G, s, legal));
      const my = ++id; let timer = 0;
      const settle = a => {
        if (!pending.delete(my)) return;
        ct(timer);
        if (a === undefined) resolve(viaSync(G, s, legal)); else { stats.ok++; resolve(a); }
      };
      pending.set(my, settle);
      timer = st(() => { if (pending.has(my)) { stats.timeouts++; settle(undefined); } }, timeoutMs);
      try { worker.postMessage({ id: my, G, s, legal }); } catch (e) { drop(); }
    });
    decideAsync.stats = stats;
    decideAsync.stop = () => { alive = false; try { worker && worker.terminate && worker.terminate(); } catch (e) {} for (const f of [...pending.values()]) f(undefined); };
    return decideAsync;
  }
  return { make };
});
