#!/usr/bin/env node
// Side-by-side tables of pace.js runs.  node docs/design/pacing/tools/compare.js tempo <runId>...   |   skills <runId>...   |   lift <runId>...
'use strict';
const fs = require('fs'), path = require('path');
const A = require('./aggregate.js'), L = require('./liftsummary.js');
const [mode, ...ids] = process.argv.slice(2);
const avg = (t, a, b, k) => A.mean(t.filter(x => x.r >= a && x.r <= b && Number.isFinite(x[k])).map(x => x[k]));
const f = A.f, pct = A.pct;
const label = id => id.replace(/^pace-p-/, '').replace(/^pace-/, '');
if (mode === 'tempo') {
  console.log('| run | mean rounds | p90 | reach 30 | limit % | bankr./game | rent/cash r16-20 | r21-30 | r31-40 | txn/round r11-20 | r21-30 | r31-40 | leader change r11-20 | r21-30 | r31-40 | Gini r20 | r30 | P(leader wins) r10 | r20 | r30 | bankr./round r21-30 | r31-40 |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const id of ids) {
    const sm = A.summarize(A.load(id)), t = sm.tempo, L0 = sm.length;
    console.log(`| ${label(id)} | ${f(L0.meanRound, 1)} | ${L0.p90} | ${pct(sm.end.reachedRounds[30], 0)} | ${pct(sm.end.how.rich || 0, 0)} | ${f(L0.bankruptcies)} | ${pct(avg(t, 16, 20, 'rentPctCash'), 0)} | ${pct(avg(t, 21, 30, 'rentPctCash'), 0)} | ${pct(avg(t, 31, 40, 'rentPctCash'), 0)} | ${f(avg(t, 11, 20, 'txnPerGame'))} | ${f(avg(t, 21, 30, 'txnPerGame'))} | ${f(avg(t, 31, 40, 'txnPerGame'))} | ${pct(avg(t, 11, 20, 'leadChange'), 0)} | ${pct(avg(t, 21, 30, 'leadChange'), 0)} | ${pct(avg(t, 31, 40, 'leadChange'), 0)} | ${f(avg(t, 20, 20, 'gini'))} | ${f(avg(t, 30, 30, 'gini'))} | ${pct(avg(t, 10, 10, 'pLeaderWins'), 0)} | ${pct(avg(t, 20, 20, 'pLeaderWins'), 0)} | ${pct(avg(t, 30, 30, 'pLeaderWins'), 0)} | ${f(avg(t, 21, 30, 'bkPerGame'), 3)} | ${f(avg(t, 31, 40, 'bkPerGame'), 3)} |`);
  }
} else if (mode === 'endmix') {
  for (const id of ids) { const sm = A.summarize(A.load(id)); console.log(`${label(id)}: ${Object.entries(sm.end.how).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + pct(v, 0)).join(', ')}`); }
} else if (mode === 'skills') {
  console.log('| run | mean rounds | acts / seat (all) | active uses / seat | seat-skills never fired (actives) | skill acts / round r1-10 | r11-20 | r21-30 | r31-40 | median acts of an active skill | share of active skills with >= 3 acts |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const id of ids) {
    const sm = A.summarize(A.load(id)), t = sm.tempo, s = sm.seatTot, act = Object.values(sm.skills).filter(k => k.kind === 'active');
    const ge3 = A.mean(act.map(k => A.mean(k.acts.map(x => (x >= 3 ? 1 : 0)))));
    console.log(`| ${label(id)} | ${f(sm.length.meanRound, 1)} | ${f(s.mean)} | ${f(s.activeMean)} | ${pct(act.reduce((a, k) => a + k.zero, 0) / act.reduce((a, k) => a + k.seats, 0), 0)} | ${f(avg(t, 1, 10, 'actsPerGame'))} | ${f(avg(t, 11, 20, 'actsPerGame'))} | ${f(avg(t, 21, 30, 'actsPerGame'))} | ${f(avg(t, 31, 40, 'actsPerGame'))} | ${f(A.mean(act.map(k => A.median(k.acts))), 1)} | ${pct(ge3, 0)} |`);
  }
} else if (mode === 'lift') {
  const rows = ids.map(id => L.summarizePace(id)), skillIds = rows[0].map(r => r.id);
  console.log('| skill | ' + ids.map(label).join(' | ') + ' |\n|---|' + ids.map(() => '---:').join('|') + '|');
  for (const sid of skillIds) console.log(`| ${sid} | ` + rows.map(rs => { const r = rs.find(x => x.id === sid); return r ? `${r.lift >= 0 ? '+' : ''}${pct(r.lift)}${r.lo > 0 || r.hi < 0 ? '*' : ''} (${f(r.acts, 1)})` : '-'; }).join(' | ') + ' |');
  console.log('| spread |' + rows.map(rs => { const l = rs.map(r => r.lift * 100); return ` max ${f(Math.max(...l), 1)} / min ${f(Math.min(...l), 1)}; sd ${f(Math.sqrt(A.mean(l.map(x => x * x))), 1)}; |lift|>=5: ${l.filter(x => Math.abs(x) >= 5).length}`; }).join(' |') + ' |');
}
if (mode === 'money') { // money moved by the telemetry per seat-game that holds the skill, in % of V0
  const ms = ['kimdan', 'thienhang', 'hoathach', 'nhatban', 'hoancot', 'tietlo', 'mailo', 'tauhoa', 'bequan'];
  console.log('| skill | ' + ids.map(label).join(' | ') + ' |\n|---|' + ids.map(() => '---:').join('|') + '|');
  const data = ids.map(id => { const R = A.load(id), val = {}, seats = {}, acts = {}; for (const r of R) { if (!r.picks) continue; r.picks.forEach(p => (p || []).forEach(x => { seats[x] = (seats[x] || 0) + 1; })); for (const [rd, s, sk, kind, v] of r.tel) if (r.picks[s] && r.picks[s].includes(sk) && (kind === 'use' || kind === 'trigger')) { val[sk] = (val[sk] || 0) + v; acts[sk] = (acts[sk] || 0) + 1; } } return { val, seats, acts, V0: R[0].V0 }; });
  for (const sk of ms) console.log(`| ${sk} | ` + data.map(d => `${f(100 * (d.val[sk] || 0) / d.seats[sk] / d.V0, 1)}% (${f((d.val[sk] || 0) / (d.acts[sk] || 1), 0)}/act)`).join(' | ') + ' |');
}
