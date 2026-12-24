#!/usr/bin/env node
// Merges the activation numbers (pace.js runs) and the paired lifts (skillreport --lift runs) into one impact table per skill. Writes docs/design/pacing/data/impact-table.md
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const A = require('./aggregate.js'), L = require('./liftsummary.js');
const Skills = require(path.join(ROOT, 'tycoon-skills/skills.js'));
const MONEY = ['kimdan', 'thienhang', 'nhatban', 'tamlinh', 'hoathach', 'mailo', 'dongsinh', 'tietlo', 'hoancot', 'bequan', 'diavong', 'tauhoa', 'cuucung']; // skills whose telemetry value is money (the others report 0 or squares)
const cells = [['hex Solo', 'pace-hex-solo-L', 'pace-lift-hex-solo-L'], ['square Solo', 'pace-sq-solo-L', 'pace-lift-sq-solo-L'], ['hex Team 4', 'pace-hex-team4-L', 'pace-lift-hex-team4-L'], ['hex Team 6', 'pace-hex-team6-L', 'pace-lift-hex-team6-L'], ['square Team 4', 'pace-sq-team4-L', 'pace-lift-sq-team4-L']];
const out = {};
for (const [name, run, lift] of cells) {
  const R = A.load(run), sm = A.summarize(R), lf = Object.fromEntries(L.summarize(lift).map(r => [r.id, r]));
  const V0 = R[0].V0;
  // money per seat-game as a share of V0, by skill
  const val = {}, seats = {};
  for (const r of R) { if (!r.picks) continue; r.picks.forEach(ids => (ids || []).forEach(id => { seats[id] = (seats[id] || 0) + 1; })); for (const [rd, s, id, kind, v] of r.tel) if (r.picks[s] && r.picks[s].includes(id) && (kind === 'use' || kind === 'trigger')) val[id] = (val[id] || 0) + v; }
  out[name] = { sm, lf, V0, val, seats };
}
const f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-'), sgn = x => (x >= 0 ? '+' : '') + f(100 * x);
const rows = Skills.REGISTRY.list.map(d => d.id);
let md = '## Impact per skill (long, 40 rounds; activation runs seed 24122801, 3,000 games per cell; lifts seed 24122802, 3,000-4,000 base games per cell)\n\n';
md += 'Columns: acts = activations per seat that holds the skill (hex Solo); money = money moved per seat-game in % of V0 (only skills whose telemetry is money; hex Solo / square Solo; V0 = 3,000 / 2,000); lift = paired win-rate lift in pp (95% interval excludes 0 marked *); P(game changes) = games whose course differs when the skill is removed (hex Solo).\n\n';
md += '| skill | kind | acts hex Solo | acts sq Solo | money % V0 hex / sq | lift hex Solo | lift sq Solo | lift hex T4 | lift hex T6 | lift sq T4 | P(game changes) hex Solo |\n|---|---|---:|---:|---|---|---|---|---|---|---:|\n';
for (const id of rows) {
  const c = k => out[k].lf[id], s = k => out[k].sm.skills[id];
  const lf = k => { const r = c(k); return r ? `${sgn(r.lift)}${r.lo > 0 || r.hi < 0 ? '*' : ''}` : '-'; };
  const money = k => (MONEY.includes(id) && out[k].seats[id] ? f((100 * out[k].val[id]) / out[k].seats[id] / out[k].V0) : '-');
  const kind = Skills.REGISTRY.byId[id].kind[0];
  md += `| ${id} | ${kind} | ${s('hex Solo') ? f(A.mean(s('hex Solo').acts)) : '-'} | ${s('square Solo') ? f(A.mean(s('square Solo').acts)) : '-'} | ${money('hex Solo')} / ${money('square Solo')} | ${lf('hex Solo')} | ${lf('square Solo')} | ${lf('hex Team 4')} | ${lf('hex Team 6')} | ${lf('square Team 4')} | ${c('hex Solo') ? f(100 * c('hex Solo').pChange, 0) + '%' : '-'} |\n`;
}
fs.writeFileSync(path.join(ROOT, 'docs/design/pacing/data/impact-table.md'), md);
console.log(md);
