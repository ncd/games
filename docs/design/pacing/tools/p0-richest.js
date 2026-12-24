#!/usr/bin/env node
// Victim-fairness metric (owner Q5): when the RICHEST unit at the end of round r-1 is the victim of a control / attack skill in round r, how often does it lose within 10 rounds
// (bankrupt, or the game ends within 10 rounds and another unit wins), against the richest unit of other rounds that was not targeted; and the swing of the hit in % of its net worth
// (change of net worth over the next 2 rounds, targeted minus untargeted richest unit = difference of differences).   node p0-richest.js <run-id>...
'use strict';
const A = require('./aggregate.js');
function unitVals(r, q) { const nw = r.nw[q]; if (!nw) return null; if (r.teams) { const m = {}; nw.forEach((v, s) => { if (v !== null) m[r.teams[s]] = (m[r.teams[s]] || 0) + v; }); return m; } const m = {}; nw.forEach((v, s) => { if (v !== null) m[s] = v; }); return m; }
function stats(R, lo, hi) {
  const T = { n: 0, lose: 0, sw: [] }, U = { n: 0, lose: 0, sw: [] };
  for (const r of R) {
    const win = r.teams ? r.winTeam : r.winner, hitBy = {};
    for (const [rd, vic] of r.hits || []) { const u = r.teams ? r.teams[vic] : vic; (hitBy[rd] = hitBy[rd] || new Set()).add(u); }
    for (let rd = Math.max(lo, 2); rd <= Math.min(hi, r.round - 1); rd++) {
      const v = unitVals(r, rd - 2); if (!v) continue;
      let best = null; for (const [u, x] of Object.entries(v)) if (best === null || x > best[1]) best = [Number(u), x];
      if (!best || best[1] <= 0) continue;
      const u = best[0], tgt = !!(hitBy[rd] && hitBy[rd].has(u));
      let lose = false;
      for (let q = rd - 1; q <= rd + 8 && q < r.nw.length; q++) { const w = unitVals(r, q); if (w && !(w[u] > 0)) { lose = true; break; } }
      if (!lose && r.round <= rd + 10 && win !== u) lose = true;
      const a = unitVals(r, rd - 2)[u], b = unitVals(r, Math.min(rd, r.nw.length - 1)); const after = b ? (b[u] || 0) : 0;
      const G = tgt ? T : U; G.n++; if (lose) G.lose++; G.sw.push(a > 0 ? after / a - 1 : 0);
    }
  }
  const m = A.mean;
  return { tn: T.n, un: U.n, pT: T.lose / T.n, pU: U.lose / U.n, swing: m(T.sw) - m(U.sw), se: Math.sqrt(T.lose / T.n * (1 - T.lose / T.n) / T.n + U.lose / U.n * (1 - U.lose / U.n) / U.n) };
}
module.exports = { stats };
if (require.main === module) {
  console.log('| run | rounds | richest targeted: n | P(loses within 10 rounds) targeted | not targeted | difference [+-1.96 se] | net-worth swing of a hit (2 rounds, diff-in-diff) |\n|---|---|---:|---:|---:|---|---:|');
  for (const id of process.argv.slice(2)) for (const [lo, hi] of [[10, 19], [20, 40]]) { const s = stats(A.load(id), lo, hi); console.log(`| ${id.replace('pace-', '')} | ${lo}-${hi} | ${s.tn} | ${A.pct(s.pT)} | ${A.pct(s.pU)} | ${(100 * (s.pT - s.pU)).toFixed(1)} pp [${(100 * 1.96 * s.se).toFixed(1)}] | ${(100 * s.swing).toFixed(1)}% |`); }
}
