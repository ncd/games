// Runs one all-computer game of the real rules on a virtual clock (no browser, no timers, no AI).
// runGame(T, { seed, seats, maxRound, cash, opts, decide, onReject, onCommit, onMetric }) → { phase, winner, how, round, turns, ms, steps, hash, G }
//   T      engine of one board (tycoon-hex/engine.js, or tycoon2 forMap(key[, balance overrides]))
//   seed   seeded random source (balance/rng.js); null = the game's default random source; an rng object (makeRng result: has random()) is used as it is, so a
//          checker (balance/skillsim.js) can swap another source in and out around a probe of its own
//   seats  array of NS entries: null or { type: 'bot', name, char }
//   decide (G, s, legal) → action | null: plays the computer seats (personalities); omitted = the built-in computer
//   plays (G, s) → boolean (optional, with decide): whether the hook serves seat s; false = the built-in computer, with the built-in skill rules
//   onReject (s, action): decide returned an action the rules refused (the built-in computer then plays that move)
//   onMetric ({ id, seat, kind, value }): optional telemetry sink for the optional skills (tycoon-skills metricEvent shape), installed with T.setTelemetry for the
//          run and removed afterwards, also when the game throws; without it the engine reports nothing and G / the steps are the same
//   opts   freshGame options; opts.skills (true | { picks: 'random' | 'none' }) switches the optional skills on: G.skills exists; the built-in computer uses its simple skill rules (S3, botSkillPick) on the seats it plays (no `decide`, or `plays` false), `decide` chooses the skills of its own seats
'use strict';
const crypto = require('crypto');
const { makeRng } = require('./rng.js');

const MAX_EVENTS = 200000; // safety stop for a game that never ends (reported, not thrown)

function runGame(T, { seed = null, seats, maxRound = 25, cash = 'luck', opts = {}, decide = null, plays = null, onReject = null, onCommit = null, onMetric = null } = {}) {
  let now = 0, q = [], id = 1, turns = 0;
  const steps = {};
  const sT = (fn, ms) => { const t = { id: id++, at: now + ms, fn }; q.push(t); return t.id; };
  const cT = h => { q = q.filter(t => t.id !== h); };
  const log = crypto.createHash('sha256');
  T.setRng(seed === null ? null : (typeof seed === 'object' && typeof seed.random === 'function' ? seed : makeRng(seed)));
  if (onMetric) T.setTelemetry(onMetric);
  try {
    const ctl = T.createController({
      setTimeout: sT, clearTimeout: cT, now: () => now, decide, onReject, ...(plays ? { plays } : {}),
      onCommit: (ev, G) => {
        const st = ev.steps || [];
        log.update(JSON.stringify(st));
        for (const x of st) { steps[x.k] = (steps[x.k] || 0) + 1; if (x.k === 'dice') turns++; }
        if (onCommit) onCommit(ev, G);
      },
    });
    const G = T.freshGame(seats.map(x => (x ? Object.assign({}, x) : null)), maxRound, cash, opts);
    ctl.setG(G);
    ctl.commit({ type: 'start', steps: T.startSteps(G) });
    let guard = 0;
    while (G.phase === 'play' && q.length && guard++ < MAX_EVENTS) {
      q.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = q.shift();
      now = Math.max(now, t.at);
      t.fn();
    }
    ctl.stop();
    return { phase: G.phase, winner: G.winner, how: G.winHow, round: G.round, turns, ms: now, steps,
      hash: log.update(JSON.stringify(G.pl)).digest('hex').slice(0, 16), G };
  } finally {
    T.setRng(null);
    if (onMetric) T.setTelemetry(null);
  }
}

// n computer seats (first n seats), fixed names so results do not depend on the random BOT_NAMES order
const botSeats = (T, n, chars = []) => Array.from({ length: T.NS }, (_, k) => (k < n ? { type: 'bot', name: 'B' + k, char: chars[k] || null } : null));

module.exports = { runGame, botSeats };
