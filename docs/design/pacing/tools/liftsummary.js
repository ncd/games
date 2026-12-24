#!/usr/bin/env node
// Impact of each skill from a skillreport run with --lift all (balance/runs/<run-id>/games.jsonl + lift.jsonl): the same game played with the skill removed from one seat.
//   node docs/design/pacing/tools/liftsummary.js <run-id> [--md out.md] [--json out.json]
// Per skill: pairs, paired lift of the focal seat (pp, 95% interval on the discordant pairs), P(the game changes at all) = 1 - identical hashes, P(the winner changes),
// P(the winner changes | the game changes), activations per pair in the base game, P(winner changes) per activation, mean change in the number of rounds (on - off).
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const Skills = require(path.join(ROOT, 'tycoon-skills/skills.js'));
const ACTIVE = id => Skills.REGISTRY.byId[id].kind === 'active';
const rd = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const pct = (x, d = 1) => (Number.isFinite(x) ? (100 * x).toFixed(d) : '-'), f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');

// pace.js runs with --lift: pace.jsonl lines carry lift[] (the same game with one skill removed from the lowest seat that holds it)
function summarizePace(runId) {
  const dir = fs.existsSync(runId) ? runId : path.join(ROOT, 'balance/runs', runId);
  return summarizeRecs(rd(path.join(dir, 'pace.jsonl')));
}
function summarizeRecs(recs) { // also used by p0b-tables.js to pool several seeds
  const by = {};
  for (const B of recs) {
    const act = {}; for (const [r, s, id, kind] of B.tel) if (B.picks[s] && B.picks[s].includes(id) && (kind === 'use' || (kind === 'trigger' && !ACTIVE(id)))) act[s + id] = (act[s + id] || 0) + 1;
    for (const L of B.lift || []) {
      const unit = r => (B.teams ? r.winTeam : r.winner), focal = B.teams ? B.teams[L.seat] : L.seat;
      const k = by[L.skill] || (by[L.skill] = { id: L.skill, n: 0, onOnly: 0, offOnly: 0, identical: 0, changed: 0, acts: 0, dRound: 0, dRoundN: 0, diff: 0 });
      k.n++; const wOn = unit(B) === focal, wOff = unit(L) === focal; if (wOn && !wOff) k.onOnly++; if (!wOn && wOff) k.offOnly++;
      if (B.hash === L.hash) k.identical++; else k.diff++; if (unit(B) !== unit(L)) k.changed++; k.dRound += B.round - L.round; k.dRoundN++; k.acts += act[L.seat + L.skill] || 0;
    }
  }
  return rows(by);
}
function summarize(runId) {
  const dir = fs.existsSync(runId) ? runId : path.join(ROOT, 'balance/runs', runId);
  const base = new Map(rd(path.join(dir, 'games.jsonl')).map(r => [r.index, r]));
  const by = {};
  for (const L of rd(path.join(dir, 'lift.jsonl'))) {
    const B = base.get(L.index); if (!B) continue;
    const unit = r => (r.teams ? r.winTeam : r.winner), focal = r => (r.teams ? r.teams[L.seat] : L.seat);
    const k = by[L.skill] || (by[L.skill] = { id: L.skill, n: 0, onOnly: 0, offOnly: 0, identical: 0, changed: 0, acts: 0, dRound: 0, dRoundN: 0, changedWhenDiff: 0, diff: 0 });
    k.n++;
    const wOn = unit(B) === focal(B), wOff = unit(L) === focal(B);
    if (wOn && !wOff) k.onOnly++; if (!wOn && wOff) k.offOnly++;
    const same = B.hash === L.hash; if (same) k.identical++; else k.diff++;
    const ch = unit(B) !== unit(L); if (ch) { k.changed++; }
    k.dRound += B.round - L.round; k.dRoundN++;
    const st = B.skills && B.skills.stats[L.seat] && B.skills.stats[L.seat][L.skill] || {};
    k.acts += (st.use ? st.use.n : 0) + (!ACTIVE(L.skill) && st.trigger ? st.trigger.n : 0);
  }
  return rows(by);
}
function rows(by) {
  return Object.values(by).map(k => {
    const d = (k.onOnly - k.offOnly) / k.n, se = Math.sqrt(Math.max(k.onOnly + k.offOnly - (k.onOnly - k.offOnly) ** 2 / k.n, 0)) / k.n;
    return { id: k.id, n: k.n, lift: d, lo: d - 1.96 * se, hi: d + 1.96 * se, pChange: 1 - k.identical / k.n, pWinner: k.changed / k.n, pWinnerGivenDiff: k.diff ? k.changed / k.diff : NaN, acts: k.acts / k.n, pWinnerPerAct: k.acts ? k.changed / k.acts : NaN, dRound: k.dRound / k.dRoundN };
  }).sort((a, b) => Skills.REGISTRY.byId[a.id].num - Skills.REGISTRY.byId[b.id].num);
}
function render(rows) {
  return ['| skill | pairs | lift pp [95%] | P(game changes) | P(winner changes) | acts / pair | P(winner changes) per act | rounds on - off |', '|---|---:|---|---:|---:|---:|---:|---:|']
    .concat(rows.map(r => `| ${r.id} | ${r.n} | ${r.lift >= 0 ? '+' : ''}${pct(r.lift)} [${pct(r.lo)}, ${pct(r.hi)}] | ${pct(r.pChange)}% | ${pct(r.pWinner)}% | ${f(r.acts)} | ${pct(r.pWinnerPerAct)}% | ${f(r.dRound, 2)} |`)).join('\n');
}
module.exports = { summarize, summarizePace, summarizeRecs, render };
if (require.main === module) {
  const a = process.argv.slice(2), rows = (fs.existsSync(path.join(ROOT, 'balance/runs', a[0], 'pace.jsonl')) ? summarizePace : summarize)(a[0]), md = `## ${a[0]}\n\n${render(rows)}\n`;
  const m = a.indexOf('--md'); if (m > 0) fs.writeFileSync(a[m + 1], md); const j = a.indexOf('--json'); if (j > 0) fs.writeFileSync(a[j + 1], JSON.stringify(rows));
  console.log(md);
}
