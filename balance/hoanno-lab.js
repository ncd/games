#!/usr/bin/env node
// Lab sizing of Hoãn Nợ (ENG-5, ENG-5c: the ACTIVE skill played by the built-in computer rule, balance: botWantsDefer / right after borrowing): the paired lift of ONE skill for several values of its `rounds` param, on the same tables.
//
//   node balance/hoanno-lab.js --board tycoon2:hex --mode solo --players 2-6 --pairs 1500 --seed 8301 --rounds 1,2,3 [--json out.json]
//   node balance/hoanno-lab.js --board tycoon-hex --mode team --players 4 --pairs 1500 --seed 8301 --rounds 1,2,3
//
// Pair i is a table whose focal seat holds Hoãn Nợ plus one other skill; every other seat holds two skills drawn uniformly from the other 25 (the whole pool of the mode, Hoãn Nợ
// left out, so the "off" game does not depend on `rounds`). The same game is played again with Hoãn Nợ removed from the focal seat in the first commit (the lift games of
// balance/skillreport.js: same seed, same characters, same picks otherwise). The paired win-rate difference (on - off) of the focal seat (its team in Team Mode) uses Newcombe's
// interval and the exact McNemar test (balance/compare.js pairedRate). Besides the lift it reports how often the skill fires (games with a deferral / deferrals per holder-game),
// how the deferrals end (paid in the grace period / fell due / expired), the bankruptcy rate of the focal seat on and off, and the length of the games.
// Players: the computer (Thường, builtin). Tooling only: it measures, it does not tune.
'use strict';
const fs = require('fs');
const { runGame, botSeats } = require('./runner.js');
const { makeRng, hash32 } = require('./rng.js');
const { pairedRate } = require('./compare.js');
const { DEFAULT_OPTS, parseArgs } = require('./simulate.js');
const { seatWon, wilson } = require('./skillstats.js');

const engineOf = (board, rounds) => {
  const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'), ovr = rounds === null ? undefined : { skills: { hoanno: { params: { rounds } } } };
  return dir === 'tycoon-hex' ? (ovr ? mod.withBalance(ovr) : mod) : mod.forMap(map, ovr);
};
const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

function plan(T, cfg, i) {
  const [lo, hi] = cfg.players, n = lo + (i % (hi - lo + 1)), rng = makeRng(hash32(cfg.seed + '/hoanno-picks/' + i));
  const pool = T.SKILLS.ids.filter(id => id !== 'hoanno' && (cfg.mode === 'team' || !T.SKILLS.byId[id].teamOnly)).sort(), P = pool.length;
  const two = () => { const a = Math.floor(rng.random('pick') * P); let b = Math.floor(rng.random('pick') * (P - 1)); if (b >= a) b++; return [pool[a], pool[b]]; };
  const focal = Math.floor(rng.random('seat') * n), picks = Array.from({ length: n }, (_, s) => two());
  picks[focal] = ['hoanno', two()[0]];
  return { index: i, seed: hash32(cfg.seed + '/' + i), n, focal, picks };
}
function play(T, cfg, pl, off) {
  const seats = botSeats(T, pl.n);
  seats.forEach((x, s) => { if (x) x.skills = pl.picks[s].slice(); });
  const ev = { useDebt: 0, useTurn: 0, interest: 0, defer: 0, due: 0, paidAuto: 0, paidManual: 0, expired: 0, amt: 0, dueAmt: 0 }, tele = { trigger: 0, wasted: 0 };
  let first = true, bankruptAt = null;
  const r = runGame(T, { seed: pl.seed, seats, maxRound: 25, cash: 'luck', opts: Object.assign({}, DEFAULT_OPTS, { skills: true }, cfg.mode === 'team' ? { mode: 'team' } : {}),
    onMetric: e => { if (e.id === 'hoanno' && e.seat === pl.focal && tele[e.kind] !== undefined) tele[e.kind]++; },
    onCommit: (e, G) => {
      if (first) { first = false; if (off) { const P = G.skills.pl[pl.focal]; P.ids = P.ids.filter(id => id !== 'hoanno'); } }
      for (const st of e.steps || []) {
        if (st.k === 'bankrupt' && st.s === pl.focal && bankruptAt === null) bankruptAt = G.round;
        if (st.k === 'skill' && st.id === 'hoanno' && st.outcome === 'use' && st.s === pl.focal) { st.window === 'debt' ? ev.useDebt++ : ev.useTurn++; continue; }
        if (st.k !== 'skill' || st.id !== 'hoanno' || st.outcome !== 'effect' || st.s !== pl.focal) continue;
        if (st.what === 'interest') { ev.interest++; continue; }
        if (st.what === 'defer') { ev.defer++; ev.amt += st.amt; } else if (st.what === 'due') { ev.due++; ev.dueAmt += st.amt; } else if (st.what === 'paid') { st.how === 'auto' ? ev.paidAuto++ : ev.paidManual++; } else if (st.what === 'expired') ev.expired++;
      }
    } });
  const G = r.G, team = G.mode === 'team' ? { teams: G.seats.map(x => (x ? x.team : null)), winTeam: G.winTeam } : {};
  const rec = Object.assign({ players: pl.n, phase: r.phase, winner: r.winner }, team);
  return { won: r.phase === 'over' ? +seatWon(rec, pl.focal) : null, finished: r.phase === 'over', out: G.pl[pl.focal].out ? 1 : 0, round: r.round, turns: r.turns, ev, tele, how: r.how };
}

function main(argv) {
  const a = parseArgs(argv), board = a.board || 'tycoon2:hex', mode = a.mode || 'solo';
  const pl = String(a.players || (mode === 'team' ? '4' : '2-6')).split('-').map(Number), players = [pl[0], pl[pl.length - 1]];
  const cfg = { board, mode, players, pairs: Number(a.pairs || 1500), seed: Number(a.seed || 8301) }, rounds = String(a.rounds || '1,2,3').split(',').map(Number);
  const T0 = engineOf(board, null), plans = Array.from({ length: cfg.pairs }, (_, i) => plan(T0, cfg, i));
  const t0 = Date.now(), off = plans.map(p => play(T0, cfg, p, true)), res = { cfg, rounds: {}, off: null };
  const offOk = off.map((o, i) => o.finished ? i : -1).filter(i => i >= 0);
  res.off = { finished: offOk.length, winRate: mean(offOk.map(i => off[i].won)), bankrupt: mean(off.map(o => o.out)), round: mean(off.map(o => o.round)), turns: mean(off.map(o => o.turns)) };
  for (const x of rounds) {
    const T = engineOf(board, x), on = plans.map(p => play(T, cfg, p, false)), idx = offOk.filter(i => on[i].finished);
    const lift = pairedRate(idx.map(i => off[i].won), idx.map(i => on[i].won)), bk = pairedRate(idx.map(i => 1 - off[i].out), idx.map(i => 1 - on[i].out));
    const hold = on.length, fired = on.filter(o => o.ev.defer + o.ev.interest > 0), sum = k => on.reduce((s, o) => s + o.ev[k], 0), defers = sum('defer');
    res.rounds[x] = {
      pairs: idx.length, lift_pp: 100 * lift.diff, ci_pp: lift.ci.map(v => 100 * v), p: lift.p, winOn: lift.rateB, winOff: lift.rateA,
      useDebtPerGame: sum('useDebt') / hold, useTurnPerGame: sum('useTurn') / hold, interestPerGame: sum('interest') / hold, gamesWithDeferral: fired.length / hold, deferralsPerGame: defers / hold, deferredMoneyPerDeferral: defers ? sum('amt') / defers : 0,
      ends: { paidAuto: sum('paidAuto') / (defers || 1), paidManual: sum('paidManual') / (defers || 1), due: sum('due') / (defers || 1), expired: sum('expired') / (defers || 1), open: (defers - sum('paidAuto') - sum('paidManual') - sum('due') - sum('expired')) / (defers || 1) },
      dueRate: sum('due') / (defers || 1),
      bankruptOn: mean(on.map(o => o.out)), bankruptOff: res.off.bankrupt, bankruptDiff_pp: 100 * (mean(on.map(o => o.out)) - res.off.bankrupt),
      bankruptFiredOn: mean(fired.map(o => o.out)), bankruptFiredOff: mean(fired.map(o => off[on.indexOf(o)].out)),
      roundOn: mean(on.map(o => o.round)), roundOff: res.off.round, turnsOn: mean(on.map(o => o.turns)), turnsOff: res.off.turns,
    };
  }
  res.seconds = Math.round((Date.now() - t0) / 1000);
  if (a.json) fs.writeFileSync(a.json, JSON.stringify(res, null, 1));
  const f = (x, d = 1) => (x === null || x === undefined ? '-' : x.toFixed(d));
  console.log(`${board} ${mode} players ${players.join('-')} pairs ${cfg.pairs} seed ${cfg.seed}: off win ${f(100 * res.off.winRate)}% bankrupt ${f(100 * res.off.bankrupt)}% rounds ${f(res.off.round)}`);
  for (const x of rounds) {
    const r = res.rounds[x];
    console.log(`rounds ${x}: lift ${f(r.lift_pp)} pp [${f(r.ci_pp[0])}, ${f(r.ci_pp[1])}] p ${f(r.p, 3)} (n ${r.pairs}); fires in ${f(100 * r.gamesWithDeferral)}% of games (debt window ${f(r.useDebtPerGame, 2)}, turn window ${f(r.useTurnPerGame, 2)} per game, ${f(r.deferralsPerGame, 2)} debts deferred per game); `
      + `ends: paid ${f(100 * (r.ends.paidAuto + r.ends.paidManual))}% (auto ${f(100 * r.ends.paidAuto)}) due ${f(100 * r.ends.due)}% expired ${f(100 * r.ends.expired)}% open ${f(100 * r.ends.open)}%; `
      + `holder bankrupt ${f(100 * r.bankruptOn)}% vs ${f(100 * r.bankruptOff)}% off (${f(r.bankruptDiff_pp)} pp); rounds ${f(r.roundOn)} vs ${f(r.roundOff)}`);
  }
}
main(process.argv.slice(2));
