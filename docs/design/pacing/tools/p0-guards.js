#!/usr/bin/env node
// P0: guards G1-G9 and milestone M1 of decisions.md for the runs pace-r-<variant>-<cell>.   node docs/design/pacing/tools/p0-guards.js > docs/design/pacing/data/p0-tables.md
'use strict';
const A = require('./aggregate.js'), L = require('./liftsummary.js');
const SETS = {
  p0: { title: 'P0 cadence variants (seed 24122901, runs pace-r-<variant>-<cell>)', vars: ['base', 'HO', 'U84', 'V1', 'W7', 'TC63', 'TK63'], id: (v, c) => `pace-r-${v}-${c}`, cells: ['hexS', 'sqS', 'hexT4', 'sqT4', 'hexT6'] },
  scale: { title: 'Late-game skill scaling and length candidates (seed 24122902, runs pace-s-<variant>-<cell>, pace-g-*)', vars: ['base', 'V1', 'SC1', 'SC2', 'SC3', 'LG'], id: (v, c) => (v === 'LG' ? `pace-g-${c === 'sqS' ? 'LG2' : 'LG1'}-${c}` : `pace-s-${v}-${c}`), cells: ['hexS', 'sqS', 'hexT4'] } };
const SET = SETS[process.argv[2] || 'p0'], VARS = SET.vars;
const CELLS = SET.cells.map(c => [c, { hexS: 'hex Solo', sqS: 'square Solo', hexT4: 'hex Team 4', sqT4: 'square Team 4', hexT6: 'hex Team 6' }[c], c.includes('T')]);
const avg = (t, a, b, k) => A.mean(t.filter(x => x.r >= a && x.r <= b && Number.isFinite(x[k])).map(x => x[k]));
const sd = a => { const m = A.mean(a); return Math.sqrt(A.mean(a.map(x => (x - m) ** 2)) * a.length / (a.length - 1)); };
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const pp = x => (100 * x).toFixed(1);
function charRates(R) { const w = {}, n = {}; for (const r of R) r.chars.forEach((c, s) => { if (!c || r.out === undefined) return; if (r.picks && !r.picks[s]) return; n[c] = (n[c] || 0) + 1; const win = r.teams ? r.teams[s] === r.winTeam : r.winner === s; if (win) w[c] = (w[c] || 0) + 1; }); return { w, n }; }
function metrics(id, team) {
  const R = A.load(id), sm = A.summarize(R), t = sm.tempo, lifts = L.summarizePace(id), act = Object.values(sm.skills).filter(k => k.kind === 'active');
  const ctl = []; for (const r of R) r.ctl.forEach((c, s) => { if (r.picks && r.picks[s]) ctl.push(c); });
  const lf = lifts.map(x => x.lift * 100), med = A.median(lf), byId = Object.fromEntries(lifts.map(x => [x.id, x]));
  const posMeans = Object.values(sm.seatTot.byPos).map(x => x.mean), allM = sm.seatTot.mean;
  return { R, sm, lifts, byId, uses: sm.seatTot.activeMean, medAct: A.median(act.map(k => A.median(k.acts))), ge3: A.mean(act.map(k => A.mean(k.acts.map(x => (x >= 3 ? 1 : 0))))), maxMean: Math.max(...act.map(k => A.mean(k.acts))),
    ratio: avg(t, 21, 30, 'actsPerGame') / avg(t, 11, 20, 'actsPerGame'), ratio3: avg(t, 31, 40, 'actsPerGame') / avg(t, 11, 20, 'actsPerGame'), rounds: sm.length.meanRound, bk: sm.length.bankruptcies, haz: avg(t, 31, 40, 'bkPerGame'),
    p20: avg(t, 19, 21, 'pLeaderWins'), p30: avg(t, 29, 31, 'pLeaderWins'), lc: avg(t, 21, 30, 'leadChange'), ctlMean: A.mean(ctl), ctlP95: q(ctl, 0.95),
    g1: Math.max(...lifts.filter(x => x.id !== 'mailo' && x.id !== 'thoikhong').map(x => x.lift * 100)) - med, gap: Object.fromEntries(lifts.map(x => [x.id, x.lift * 100 - med])), g2: lifts.filter(x => x.hi * 100 < -3).map(x => x.id), sd: sd(lf), seatBias: Math.max(...posMeans.map(m => Math.abs(m / allM - 1))), chars: charRates(R), n: R.length };
}
const out = [], grid = [];
for (const [cell, label, team] of CELLS) {
  const M = {}; for (const v of VARS) { try { M[v] = metrics(SET.id(v, cell), team); } catch (e) { /* missing run */ } }
  const b = M.base; if (!b) continue;
  out.push(`## ${label} (${b.n} games per variant, ${b.lifts[0] ? b.lifts[0].n : '?'}+ pairs per skill)\n`);
  out.push('| variant | active uses / seat | median acts of an active skill | share of actives with >= 3 | highest mean of a skill | acts/round r21-30 vs r11-20 | r31-40 vs r11-20 | mean rounds | bankr. / game | hazard r31-40 | P(leader wins) r20 / r30 | lead changes r21-30 | control hits mean / p95 | lift sd | max (lift - median) | mailo / thoikhong lift |');
  out.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---|---:|---:|---|');
  for (const v of VARS) { const m = M[v]; if (!m) continue; out.push(`| ${v} | ${A.f(m.uses)} | ${A.f(m.medAct, 1)} | ${A.pct(m.ge3, 0)} | ${A.f(m.maxMean)} | ${A.f(m.ratio)} | ${A.f(m.ratio3)} | ${A.f(m.rounds, 1)} | ${A.f(m.bk)} | ${A.f(m.haz, 3)} | ${A.pct(m.p20, 0)} / ${A.pct(m.p30, 0)} | ${A.pct(m.lc, 0)} | ${A.f(m.ctlMean)} / ${m.ctlP95} | ${A.f(m.sd, 1)} | ${A.f(m.g1, 1)} | ${pp(m.byId.mailo.lift)} / ${pp(m.byId.thoikhong.lift)} |`); }
  out.push('');
  // guards
  const rows = [];
  for (const v of VARS.filter(x => x !== 'base')) {
    const m = M[v]; if (!m) continue;
    let maxChar = 0, maxCharId = ''; for (const c of Object.keys(m.chars.n)) { if (m.chars.n[c] < 100 || !(b.chars.n[c] >= 100)) continue; const d = Math.abs(m.chars.w[c] / m.chars.n[c] - (b.chars.w[c] || 0) / b.chars.n[c]) * 100; if (d > maxChar) { maxChar = d; maxCharId = c; } }
    let charZ = 0; for (const c of Object.keys(m.chars.n)) { const n1 = m.chars.n[c], n0 = b.chars.n[c]; if (!(n1 >= 100 && n0 >= 100)) continue; const p1 = m.chars.w[c] / n1, p0 = (b.chars.w[c] || 0) / n0, pp_ = (m.chars.w[c] + (b.chars.w[c] || 0)) / (n1 + n0), z = Math.abs(p1 - p0) / Math.sqrt(pp_ * (1 - pp_) * (1 / n1 + 1 / n0)); if (z > charZ) charZ = z; }
    const g = {
      M1a: m.uses >= 3.5, M1b: m.medAct >= 2.5, M1c: m.ratio >= 0.85,
      G1: m.g1 <= 6 && m.byId.mailo.lift * 100 <= b.byId.mailo.lift * 100 + 1 && m.byId.thoikhong.lift * 100 <= b.byId.thoikhong.lift * 100 + 1, G2: m.g2.length === 0, G3: m.sd <= (team ? 5 : 4.5), G4: m.ctlMean <= 2 && m.ctlP95 <= 4,
      G5: m.bk <= 1.25 * b.bk && m.haz >= 0.9 * b.haz, G6: m.rounds >= 26 && m.rounds <= 30, G7: m.p20 <= b.p20 + 0.028 && m.p30 <= b.p30 + 0.028 && m.lc >= b.lc - 0.015, G9: charZ <= 3 && m.seatBias <= 0.1 };
    rows.push([v, g, { maxChar, maxCharId, g1: m.g1, mt: [m.byId.mailo.lift * 100 - b.byId.mailo.lift * 100, m.byId.thoikhong.lift * 100 - b.byId.thoikhong.lift * 100], bad: m.g2, bias: m.seatBias }]);
  }
  out.push('| variant | M1 uses >= 3.5 | M1 median >= 2.5 | M1 r21-30 >= 0.85x | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G9 | notes |'); out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const pf = x => (x ? 'pass' : 'FAIL');
  for (const [v, g, n] of rows) { out.push(`| ${v} | ${['M1a', 'M1b', 'M1c', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G9'].map(k => pf(g[k])).join(' | ')} | G1 max gap ${A.f(n.g1, 1)}, mailo / thoikhong vs base ${n.mt.map(x => (x >= 0 ? '+' : '') + A.f(x, 1)).join(' / ')}; G9 max character change ${A.f(n.maxChar, 1)} pp (${n.maxCharId}; noise-limited, tested by z < 3), seat bias ${A.pct(n.bias, 0)}${n.bad.length ? '; harmful: ' + n.bad.join(',') : ''} |`); grid.push([label, v, g]); }
  out.push('');
}
console.log('# ' + SET.title + ' (generated by tools/p0-guards.js)\n\n' + out.join('\n'));
