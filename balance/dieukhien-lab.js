#!/usr/bin/env node
// Lab sizing of Điều Khiển (dieukhien, skill 27, ENG-7): the paired lift of ONE skill on the same tables, for the default numbers and for candidate files.
//
//   node balance/dieukhien-lab.js --board tycoon2:hex --mode solo --players 2-6 --pairs 600 --seed 8401 [--balance a.json,b.json] [--power-aware] [--json out.json]
//   node balance/dieukhien-lab.js --board tycoon-hex --mode team --players 4 --pairs 600 --balance balance/config/candidates/dieukhien-turns-2.json,balance/config/candidates/dieukhien-recharge-10.json
//
// What the skill does: while the mark is on the target, the SERVER throws his dice (a plain random pair) and the throw power he holds the ĐỔ button for is dropped. So its value is
// "what the target loses by not aiming". The built-in computers (Thường) and today's Hard seats NEVER send a power, so against them the lift is ~0 BY CONSTRUCTION: the first table
// (builtin) is the structural result: how often the skill fires, how many throws are taken over, how many powers were dropped (0), and the lift for completeness.
//
// --power-aware: every seat is a Hard seat (strategic policy) and the run only counts if Hard seats really send a power on some rolls. The probe (one short batch of games) counts the
//   `{ t: 'roll', power }` actions of the decide hook. Until V5c lands (the Hard bot aiming the dice by power; it only needs to send `power` in the roll action, nothing else changes here)
//   the probe sees none and the run is SKIPPED with the message "Hard seats send no power yet": only the structural table is printed. When V5c lands nothing has to change in this script;
//   weights of the strategic policy can be given with --hard '{"..."}' (JSON, a policy spec suffix: balance/policies.js 'strategic:{...}'), default = the bot's own defaults.
//
// Pair i is a table whose focal seat holds Điều Khiển plus one other skill; every other seat holds two skills drawn uniformly from the other pool (Điều Khiển left out, so the "off" game does not
// depend on the candidate). The same game is played again with Điều Khiển removed from the focal seat in the first commit (the lift games of balance/skillreport.js). The paired win-rate difference
// (on - off) of the focal seat (its team in Team Mode) uses Newcombe's interval and the exact McNemar test (balance/compare.js pairedRate). Tooling only: it measures, it does not tune.
'use strict';
const fs = require('fs');
const { runGame, botSeats } = require('./runner.js');
const { makeRng, hash32 } = require('./rng.js');
const { pairedRate } = require('./compare.js');
const { DEFAULT_OPTS, parseArgs } = require('./simulate.js');
const { seatWon } = require('./skillstats.js');
const Policies = require('./policies.js');

const ID = 'dieukhien';
const engineOf = (board, ovr) => {
  const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js');
  return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr);
};
const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const f = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? '-' : x.toFixed(d));

function plan(T, cfg, i) {
  const [lo, hi] = cfg.players, n = lo + (i % (hi - lo + 1)), rng = makeRng(hash32(cfg.seed + '/dieukhien-picks/' + i));
  const pool = T.SKILLS.ids.filter(id => id !== ID && (cfg.mode === 'team' || !T.SKILLS.byId[id].teamOnly) && !require('../tycoon-skills/skills.js').isHidden(id)).sort(), P = pool.length;
  const two = () => { const a = Math.floor(rng.random('pick') * P); let b = Math.floor(rng.random('pick') * (P - 1)); if (b >= a) b++; return [pool[a], pool[b]]; };
  const focal = Math.floor(rng.random('seat') * n), picks = Array.from({ length: n }, () => two());
  picks[focal] = [ID, two()[0]];
  return { index: i, seed: hash32(cfg.seed + '/' + i), n, focal, picks };
}

// the decide hook of an all-Hard table that counts the powers it sends
function hardTable(T, n, spec, count) {
  const specs = Array.from({ length: n }, () => spec), base = Policies.makeDecide(T, specs), plays = Policies.makePlays(T, specs);
  const decide = (G, s, legal) => {
    const a = base(G, s, legal);
    if (a && a.t === 'roll') { count.rolls++; if (typeof a.power === 'number') count.power++; }
    return a;
  };
  return { decide, plays };
}

function play(T, cfg, pl, off, hard) {
  const seats = botSeats(T, pl.n);
  seats.forEach((x, s) => { if (x) x.skills = pl.picks[s].slice(); });
  const ev = { use: 0, controlled: 0, mirror: 0, shield: 0, ended: 0, reflectedOnMe: 0 }, tele = { trigger: 0, blocked: 0 }, count = { rolls: 0, power: 0 };
  let first = true, bankruptAt = null;
  const table = hard ? hardTable(T, pl.n, hard, count) : { decide: null, plays: null };
  const r = runGame(T, { seed: pl.seed, seats, maxRound: 25, cash: 'luck', decide: table.decide, plays: table.plays,
    opts: Object.assign({}, DEFAULT_OPTS, { skills: true }, cfg.mode === 'team' ? { mode: 'team' } : {}),
    onMetric: e => { if (e.id === ID && e.seat === pl.focal && tele[e.kind] !== undefined) tele[e.kind]++; },
    onCommit: (e, G) => {
      if (first) { first = false; if (off) { const P = G.skills.pl[pl.focal]; P.ids = P.ids.filter(id => id !== ID); } }
      for (const st of e.steps || []) {
        if (st.k === 'bankrupt' && st.s === pl.focal && bankruptAt === null) bankruptAt = G.round;
        if (st.k !== 'skill' || st.id !== ID) continue;
        if (st.outcome === 'use' && st.s === pl.focal) { ev.use++; if (st.blocked === 'mirror') { ev.mirror++; if (st.reflected) ev.reflectedOnMe++; } if (st.blocked === 'shield') ev.shield++; }
        else if (st.outcome === 'effect' && st.what === 'server-roll' && st.by === pl.focal) ev.controlled++;
        else if (st.outcome === 'end' && st.by === pl.focal) ev.ended++;
      }
    } });
  const G = r.G, team = G.mode === 'team' ? { teams: G.seats.map(x => (x ? x.team : null)), winTeam: G.winTeam } : {};
  const rec = Object.assign({ players: pl.n, phase: r.phase, winner: r.winner }, team);
  return { won: r.phase === 'over' ? +seatWon(rec, pl.focal) : null, finished: r.phase === 'over', out: G.pl[pl.focal].out ? 1 : 0, round: r.round, turns: r.turns, ev, tele, count };
}

// all the pairs of one engine: { off, on[], rows }
function measure(label, T0, T, cfg, plans, hard) {
  const off = plans.map(p => play(T0, cfg, p, true, hard)), offOk = off.map((o, i) => (o.finished ? i : -1)).filter(i => i >= 0);
  const on = plans.map(p => play(T, cfg, p, false, hard)), idx = offOk.filter(i => on[i].finished);
  const lift = pairedRate(idx.map(i => off[i].won), idx.map(i => on[i].won)), sum = k => on.reduce((s, o) => s + o.ev[k], 0), n = on.length;
  const powers = on.reduce((s, o) => s + o.count.power, 0), rolls = on.reduce((s, o) => s + o.count.rolls, 0);
  return {
    label, pairs: idx.length, lift_pp: 100 * lift.diff, ci_pp: lift.ci.map(v => 100 * v), p: lift.p, winOn: lift.rateB, winOff: lift.rateA,
    usesPerGame: sum('use') / n, controlledThrowsPerGame: sum('controlled') / n, throwsPerUse: sum('use') ? sum('controlled') / sum('use') : null,
    mirrorRate: sum('use') ? sum('mirror') / sum('use') : null, shieldRate: sum('use') ? sum('shield') / sum('use') : null, gamesWithUse: on.filter(o => o.ev.use > 0).length / n,
    powerRolls: powers, decidedRolls: rolls, bankruptOn: mean(on.map(o => o.out)), bankruptOff: mean(off.map(o => o.out)), roundOn: mean(on.map(o => o.round)), roundOff: mean(off.map(o => o.round)),
  };
}

function main(argv) {
  const a = parseArgs(argv.map(x => (x === '--power-aware' ? '--power-aware=1' : x))), board = a.board || 'tycoon2:hex', mode = a.mode || 'solo';
  const pl = String(a.players || (mode === 'team' ? '4' : '2-6')).split('-').map(Number), players = [pl[0], pl[pl.length - 1]];
  const cfg = { board, mode, players, pairs: Number(a.pairs || 600), seed: Number(a.seed || 8401) };
  const cands = String(a.balance || '').split(',').filter(Boolean).map(p => { const j = JSON.parse(fs.readFileSync(p, 'utf8')); return { id: j.id || p, ovr: j.overrides || j }; });
  const T0 = engineOf(board, null), plans = Array.from({ length: cfg.pairs }, (_, i) => plan(T0, cfg, i)), t0 = Date.now();
  const runs = [{ id: 'default', ovr: null }, ...cands], res = { cfg, builtin: {}, powerAware: null };
  for (const c of runs) res.builtin[c.id] = measure(c.id, T0, c.ovr ? engineOf(board, c.ovr) : T0, cfg, plans, null);
  if (a['power-aware']) {
    const hard = a.hard ? 'strategic:' + a.hard : 'strategic', probe = plans.slice(0, Math.min(12, plans.length)), seen = { rolls: 0, power: 0 };
    for (const p of probe) { const o = play(T0, cfg, p, false, hard); seen.rolls += o.count.rolls; seen.power += o.count.power; }
    if (!seen.power) res.powerAware = { skipped: true, reason: `Hard seats send no power yet (probe: ${seen.power} of ${seen.rolls} decided rolls carried a power): V5c has not landed; only the structural (builtin) result is reported` };
    else { res.powerAware = { skipped: false, probe: seen, runs: {} }; for (const c of runs) res.powerAware.runs[c.id] = measure(c.id, T0, c.ovr ? engineOf(board, c.ovr) : T0, cfg, plans, hard); }
  }
  res.seconds = Math.round((Date.now() - t0) / 1000);
  if (a.json) fs.writeFileSync(a.json, JSON.stringify(res, null, 1));
  const line = (tag, r) => console.log(`${tag} ${r.label.padEnd(22)} lift ${f(r.lift_pp)} pp [${f(r.ci_pp[0])}, ${f(r.ci_pp[1])}] p ${f(r.p, 3)} (n ${r.pairs}); uses/game ${f(r.usesPerGame, 2)} (games with a use ${f(100 * r.gamesWithUse, 0)}%), `
    + `controlled throws/game ${f(r.controlledThrowsPerGame, 2)} (${f(r.throwsPerUse, 2)} per use), mirror ${f(100 * r.mirrorRate, 0)}% shield ${f(100 * r.shieldRate, 0)}% of uses; powers sent by the table ${r.powerRolls} of ${r.decidedRolls} decided rolls; `
    + `holder bankrupt ${f(100 * r.bankruptOn)}% vs ${f(100 * r.bankruptOff)}% off; rounds ${f(r.roundOn)} vs ${f(r.roundOff)}`);
  console.log(`${board} ${mode} players ${players.join('-')} pairs ${cfg.pairs} seed ${cfg.seed} (${res.seconds}s)`);
  for (const r of Object.values(res.builtin)) line('builtin', r);
  console.log('builtin computers never send a power: the lift is ~0 by construction, the rows above are the structural result');
  if (res.powerAware) {
    if (res.powerAware.skipped) console.log('power-aware: SKIPPED. ' + res.powerAware.reason);
    else for (const r of Object.values(res.powerAware.runs)) line('power-aware', r);
  }
}
main(process.argv.slice(2));
