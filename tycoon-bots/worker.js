// Decision worker for the strategic computer (roadmap V9): runs TycoonStrategicBot.make(engine) away from the page's main thread.
// One file for both hosts: a browser Web Worker (importScripts, paths relative to this file) and a Node worker_thread (require).
// The worker only reads a snapshot of the game and answers an action; it never changes the page's game state.
// Protocol:
//   in  { init: { map } }     optional, first: map = 'square' | 'hex' picks the Tycoon 2 engine; omitted = tycoon-hex/engine.js
//   in  { id, G, s, legal }   G = snapshot of the game (structured clone), s = seat, legal = legalActions(G, s)
//   out { id, action, ms }    action = the decision, or null = the bot declines (the caller lets the built-in computer play)
//   out { id, error: true, ms } the worker could not decide (engine failed to load, or the bot threw): the caller plays that turn with the synchronous bot
//   out { ready: bool }       after init (ready: false = the engine for that map failed to load; the worker then answers error to every decision, it never loads another engine)
// The skill module (tycoon-skills/skills.js) is loaded before the engine on both hosts, so engine SKILLS is not null and a game with G.skills can be read.
// Used through tycoon-bots/async.js, which adds the timeout, the error handling and the synchronous fallback.
(function () {
  'use strict';
  const isNode = typeof module === 'object' && typeof require === 'function' && typeof importScripts !== 'function';
  let post, onMsg, Bot, decide = null, initFailed = false;
  const load = map => {
    let T;
    if (isNode) require('../tycoon-skills/skills.js'); else importScripts('../tycoon-skills/skills.js'); // before the engine, which looks TycoonSkills up when it loads
    if (isNode) T = map ? require('../tycoon2/engine.js').forMap(map) : require('../tycoon-hex/engine.js');
    else if (map) { importScripts('../tycoon2/maps.js', '../tycoon2/engine.js'); T = self.Tycoon2Engine.forMap(map); }
    else { importScripts('../tycoon-hex/engine.js'); T = self.TycoonHexEngine; }
    decide = Bot.make(T);
  };
  if (isNode) {
    const wt = require('worker_threads');
    Bot = require('./strategic.js');
    const reply = wt.workerData && wt.workerData.port || wt.parentPort; // a benchmark may give a private reply port to read it synchronously
    post = m => reply.postMessage(m); onMsg = f => wt.parentPort.on('message', f);
  } else {
    importScripts('board-model.js', 'strategic.js');
    Bot = self.TycoonStrategicBot;
    post = m => self.postMessage(m); onMsg = f => { self.onmessage = e => f(e.data); };
  }
  onMsg(m => {
    if (m.init) { try { load(m.init.map || null); } catch (e) { decide = null; initFailed = true; } post({ ready: !!decide }); return; }
    const { id, G, s, legal, flag } = m; // flag (Node only, optional): Int32Array on a SharedArrayBuffer, bumped and notified after the reply so a benchmark can wait synchronously
    const t = performance.now();
    let action = null, error = false;
    try { if (!decide) { if (initFailed) throw new Error('engine failed to load for the requested map'); load(null); } action = decide(G, s, legal) || null; } catch (e) { action = null; error = true; } // an error is answered as such (never a silent null), so the caller can fall back
    post(error ? { id, error: true, ms: performance.now() - t } : { id, action, ms: performance.now() - t });
    if (flag) { Atomics.add(flag, 0, 1); Atomics.notify(flag, 0); }
  });
})();
