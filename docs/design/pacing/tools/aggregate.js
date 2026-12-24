#!/usr/bin/env node
// Aggregates a pace.js run (balance/runs/<run-id>/pace.jsonl) into tables.
//   node docs/design/pacing/tools/aggregate.js <run-id> [--json out.json] [--md out.md] [--quiet]
// summarize(records) → { length, end, skills, dice, tempo, aligned }  (exported for compare.js)
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const Skills = require(path.join(ROOT, 'tycoon-skills/skills.js'));
const KIND = Object.fromEntries(Skills.REGISTRY.list.map(d => [d.id, d.kind]));
const ACTIVE = id => KIND[id] === 'active';

const sum = a => a.reduce((x, y) => x + y, 0), mean = a => (a.length ? sum(a) / a.length : NaN);
const median = a => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const pct = (x, d = 1) => (Number.isFinite(x) ? (100 * x).toFixed(d) + '%' : '-');
const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const gini = a => { const b = a.filter(x => x >= 0).sort((x, y) => x - y), n = b.length, t = sum(b); if (n < 2 || !t) return 0; let c = 0; b.forEach((x, i) => { c += (2 * (i + 1) - n - 1) * x; }); return c / (n * t); };
const lines = (...x) => x.join('\n');

function load(runId) {
  const file = fs.existsSync(runId) ? runId : path.join(ROOT, 'balance/runs', runId, 'pace.jsonl');
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}
// scores of a record per round: individual net worth, or team worth in Team Mode (units = teams)
function unitsOf(r, q) { // q = round index; → array of values per unit (alive units only) and the unit of each entry
  const nw = r.nw[q]; if (!nw) return null;
  if (r.teams) { const m = {}; nw.forEach((v, s) => { if (v !== null) m[r.teams[s]] = (m[r.teams[s]] || 0) + v; }); return Object.entries(m).map(([u, v]) => [Number(u), v]); }
  const out = []; nw.forEach((v, s) => { if (v !== null) out.push([s, v]); }); return out;
}
const winnerUnit = r => (r.teams ? r.winTeam : r.winner);
function leaderOf(u) { let b = null; for (const [k, v] of u) if (b === null || v > b[1]) b = [k, v]; return b ? b[0] : null; }

function summarize(R) {
  const N = R.length, maxR = Math.max(...R.map(r => r.round));
  // ── length and end condition ──
  const how = {}; for (const r of R) how[r.how] = (how[r.how] || 0) + 1;
  const rounds = R.map(r => r.round);
  const length = { games: N, meanRound: mean(rounds), medianRound: median(rounds), p10: rounds.slice().sort((a, b) => a - b)[Math.floor(N * 0.1)], p90: rounds.slice().sort((a, b) => a - b)[Math.floor(N * 0.9)], maxRound: maxR,
    meanTurns: mean(R.map(r => r.turns)), bankruptcies: mean(R.map(r => sum(r.out.filter(x => x === 1)))), withBankrupt: mean(R.map(r => (r.out.some(x => x === 1) ? 1 : 0))) };
  const end = { how: Object.fromEntries(Object.entries(how).map(([k, v]) => [k, v / N])), reachedRounds: {} };
  for (const t of [10, 15, 20, 25, 30, 35, 40]) end.reachedRounds[t] = mean(R.map(r => (r.round >= t ? 1 : 0)));

  // ── skills ──
  const skills = {};
  const slot = id => skills[id] || (skills[id] = { id, kind: KIND[id], seats: 0, acts: [], opps: [], oppSeats: 0, zero: 0, neverUsable: 0, usableUnused: 0, blocks: [0, 0, 0, 0], expo: [0, 0, 0, 0], byRoundAct: Array(41).fill(0), val: 0, valN: 0, blocked: 0, wasted: 0, actsFull: [], games30: 0, aliveSum: 0, firstAct: [], oppTurns: 0, oppUsedTurns: 0 });
  for (const r of R) {
    if (!r.picks) continue;
    const acts = {}; // seat → id → [rounds of activations]
    for (const [rd, s, id, kind, v] of r.tel) {
      if (kind === 'blocked') { if (r.picks[s] && r.picks[s].includes(id)) slot(id).blocked++; continue; }
      if (kind === 'wasted') { if (r.picks[s] && r.picks[s].includes(id)) slot(id).wasted++; continue; }
      if (!r.picks[s] || !r.picks[s].includes(id)) continue; // an effect that fell on a seat that does not hold the skill
      const isAct = kind === 'use' || (kind === 'trigger' && !ACTIVE(id));
      if (!isAct) continue;
      ((acts[s] = acts[s] || {})[id] = acts[s][id] || []).push(rd);
      const k = slot(id); k.val += v; k.valN++;
    }
    r.picks.forEach((ids, s) => {
      if (!ids) return;
      const alive = r.alive[s];
      for (const id of ids) {
        const k = slot(id), a = (acts[s] && acts[s][id]) || [], o = (r.opp[s] && r.opp[s][id]) || [];
        k.seats++; k.acts.push(a.length); k.aliveSum += alive; if (r.round >= 30) { k.games30++; k.actsFull.push(a.length); }
        for (const rd of a) k.byRoundAct[Math.min(rd, 40)]++;
        for (let b = 0; b < 4; b++) { k.expo[b] += Math.max(0, Math.min(alive, 10 * (b + 1)) - 10 * b); }
        for (const rd of a) { const b = Math.min(3, Math.floor((rd - 1) / 10)); k.blocks[b]++; }
        if (a.length) k.firstAct.push(a[0]); else k.zero++;
        if (ACTIVE(id)) {
          k.opps.push(new Set(o).size); k.oppTurns += o.length; if (o.length) k.oppSeats++;
          if (!a.length) { if (!o.length) k.neverUsable++; else k.usableUnused++; }
        } else if (!a.length) k.neverUsable++; // passive: never triggered
      }
    });
  }
  // per seat (all skills together): activations of the two picks, active skills and passives apart
  const seatTot = { n: 0, all: [], act: [], byPos: {}, byPol: {} };
  for (const r of R) {
    if (!r.picks) continue;
    r.picks.forEach((ids, s) => {
      if (!ids) return;
      let a = 0, c = 0;
      for (const [rd, ss, id, kind] of r.tel) { if (ss !== s || !ids.includes(id)) continue; if (kind === 'use' || (kind === 'trigger' && !ACTIVE(id))) { a++; if (ACTIVE(id) || id === 'nguctrung') c++; } }
      seatTot.all.push(a); seatTot.act.push(c); if (r.policies) { const pk = r.policies[s]; (seatTot.byPol[pk] = seatTot.byPol[pk] || { all: [], act: [] }); seatTot.byPol[pk].all.push(a); seatTot.byPol[pk].act.push(c); } (seatTot.byPos[s] = seatTot.byPos[s] || []).push(a);
    });
  }
  // blocks: activations per 10 rounds of exposure
  for (const k of Object.values(skills)) k.per10 = k.blocks.map((b, i) => (k.expo[i] ? (b / k.expo[i]) * 10 : NaN));

  // ── dice counterfactual ──
  const dice = {};
  for (const r of R) if (r.dv) for (const [key, d] of Object.entries(r.dv)) { const t = dice[key] || (dice[key] = {}); for (const x in d) t[x] = (t[x] || 0) + d[x]; }

  // ── tempo ──
  const T = [];
  for (let q = 0; q < maxR; q++) {
    const row = { r: q + 1, atRisk: 0, ended: 0, turns: 0, rent: 0, tax: 0, salary: 0, cash: 0, txn: 0, buy: 0, up: 0, take: 0, auc: 0, sell: 0, bk: 0, lc: 0, lcN: 0, gini: [], share: [], gap: [], lead: 0, leadN: 0, acts: 0, ev: 0, loan: 0, alive: [] };
    T.push(row);
  }
  const leadSeen = {}; // for p(r) by progress
  for (const r of R) {
    const wu = winnerUnit(r);
    const actsByRound = Array(maxR + 2).fill(0);
    if (r.picks) for (const [rd, s, id, kind] of r.tel) { if (!r.picks[s] || !r.picks[s].includes(id)) continue; if (kind === 'use' || (kind === 'trigger' && !ACTIVE(id))) actsByRound[rd]++; }
    let prevLeader = null;
    for (let q = 0; q < r.rounds.length; q++) {
      const o = r.rounds[q], t = T[q]; if (!o || !r.nw[q]) continue;
      t.atRisk++; if (q + 1 === r.round) t.ended++;
      t.turns += o.turns; t.rent += (o.pay.rent || 0) + (o.pay.revenge || 0) + (o.pay.take || 0); t.tax += o.pay['tax>bank'] || 0; t.salary += o.salary; t.cash += o.cash;
      t.buy += o.buy; t.up += o.up; t.take += o.take; t.auc += o.auc; t.sell += o.sell; t.txn += o.buy + o.up + o.take + o.auc + o.sell; t.bk += o.bk; t.loan += o.loan;
      t.acts += actsByRound[q + 1]; t.ev += o.evOn ? 1 : 0;
      const u = unitsOf(r, q); if (!u) continue;
      const vals = u.map(x => x[1]), tot = sum(vals), ld = leaderOf(u);
      t.gini.push(gini(vals)); t.share.push(tot ? Math.max(...vals) / tot : 0);
      const sorted = vals.slice().sort((a, b) => b - a); t.gap.push(tot && sorted.length > 1 ? (sorted[0] - sorted[1]) / tot : 0);
      t.alive.push(u.length);
      if (prevLeader !== null) { t.lcN++; if (ld !== prevLeader) t.lc++; }
      prevLeader = ld;
      t.leadN++; if (ld === wu) t.lead++;
    }
  }
  const tempo = T.filter(t => t.atRisk >= 30).map(t => ({ r: t.r, n: t.atRisk, endHazard: t.ended / t.atRisk, turnsPerGame: t.turns / t.atRisk,
    rentPctCash: t.cash ? t.rent / t.cash : NaN, rentPerTurn: t.turns ? t.rent / t.turns : NaN, taxPerGame: t.tax / t.atRisk, salaryPerGame: t.salary / t.atRisk, turnover: (t.rent + t.tax + t.salary) / t.atRisk,
    txnPerGame: t.txn / t.atRisk, buyPerGame: t.buy / t.atRisk, upPerGame: t.up / t.atRisk, takePerGame: t.take / t.atRisk, sellPerGame: t.sell / t.atRisk, bkPerGame: t.bk / t.atRisk, loanPerGame: t.loan / t.atRisk,
    leadChange: t.lcN ? t.lc / t.lcN : NaN, gini: mean(t.gini), leaderShare: mean(t.share), gap: mean(t.gap), pLeaderWins: t.leadN ? t.lead / t.leadN : NaN, actsPerGame: t.acts / t.atRisk, evShare: t.ev / t.atRisk, aliveUnits: mean(t.alive) }));

  // ── aligned to the end: k = rounds before the last round (k = 0 is the final round), games that lasted >= 20 rounds, by end type ──
  const aligned = {};
  for (const grp of ['limit', 'other']) {
    const rows = Array.from({ length: 15 }, (_, k) => ({ k, n: 0, rent: 0, cash: 0, txn: 0, bk: 0, lc: 0, lcN: 0, turns: 0, share: [], gini: [] }));
    for (const r of R) {
      if (r.round < 20 || (grp === 'limit') !== (r.how === 'rich')) continue;
      let prevLeader = null;
      for (let q = 0; q < r.rounds.length; q++) {
        const k = r.round - 1 - q, o = r.rounds[q]; if (k > 14 || !o || !r.nw[q]) { if (r.nw[q]) { const u = unitsOf(r, q); prevLeader = u ? leaderOf(u) : prevLeader; } continue; }
        const row = rows[k]; row.n++; row.turns += o.turns; row.rent += (o.pay.rent || 0) + (o.pay.revenge || 0) + (o.pay.take || 0); row.cash += o.cash; row.txn += o.buy + o.up + o.take + o.auc + o.sell; row.bk += o.bk;
        const u = unitsOf(r, q), ld = leaderOf(u), vals = u.map(x => x[1]), tot = sum(vals);
        if (prevLeader !== null) { row.lcN++; if (ld !== prevLeader) row.lc++; }
        prevLeader = ld; row.share.push(tot ? Math.max(...vals) / tot : 0); row.gini.push(gini(vals));
      }
    }
    aligned[grp] = rows.filter(x => x.n >= 20).map(x => ({ k: x.k, n: x.n, rentPctCash: x.cash ? x.rent / x.cash : NaN, txn: x.txn / x.n, bk: x.bk / x.n, leadChange: x.lcN ? x.lc / x.lcN : NaN, share: mean(x.share), gini: mean(x.gini) })).reverse();
  }
  return { length, end, skills, dice, tempo, aligned, seatTot: { n: seatTot.all.length, mean: mean(seatTot.all), median: median(seatTot.all), zero: mean(seatTot.all.map(x => (x === 0 ? 1 : 0))), activeMean: mean(seatTot.act), activeZero: mean(seatTot.act.map(x => (x === 0 ? 1 : 0))), activeMedian: median(seatTot.act), byPol: Object.fromEntries(Object.entries(seatTot.byPol).map(([k, v]) => [k, { n: v.all.length, mean: mean(v.all), activeMean: mean(v.act), activeNone: mean(v.act.map(x => (x === 0 ? 1 : 0))) }])), byPos: Object.fromEntries(Object.entries(seatTot.byPos).map(([k, v]) => [k, { n: v.length, mean: mean(v) }])) } };
}

const bin = (tempo, size, field, agg = mean) => { const out = []; for (let s = 1; s <= 40; s += size) { const rows = tempo.filter(t => t.r >= s && t.r < s + size && Number.isFinite(t[field])); if (rows.length) out.push(agg(rows.map(t => t[field]))); else out.push(NaN); } return out; };

function renderSkills(sm) {
  const rows = Object.values(sm.skills).sort((a, b) => Skills.REGISTRY.byId[a.id].num - Skills.REGISTRY.byId[b.id].num);
  const out = ['| skill | kind | seats | mean acts | median | % none | of which never usable | usable, not used | acts/10r (1-10 / 11-20 / 21-30 / 31-40) | opp turns / seat | use per opp turn | $ per act | blocked | wasted |', '|---|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|'];
  for (const k of rows) {
    const act = ACTIVE(k.id) || k.id === 'nguctrung';
    out.push(`| ${k.id} | ${k.kind[0]} | ${k.seats} | ${f(mean(k.acts))} | ${f(median(k.acts), 1)} | ${pct(k.zero / k.seats)} | ${pct(k.neverUsable / k.seats)} | ${act ? pct(k.usableUnused / k.seats) : '-'} | ${k.per10.map(x => f(x)).join(' / ')} | ${act ? f(k.oppTurns / k.seats, 1) : '-'} | ${act && k.oppTurns ? f(sum(k.acts) / k.oppTurns, 3) : '-'} | ${k.valN ? f(k.val / k.valN, 0) : '-'} | ${f(k.blocked / k.seats)} | ${f(k.wasted / k.seats, 3)} |`);
  }
  return out.join('\n');
}
function renderTempo(sm, size = 5) {
  const t = sm.tempo, col = (name, field, fmt = x => f(x, 2)) => `| ${name} | ${bin(t, size, field).map(fmt).join(' | ')} |`;
  const head = []; for (let s = 1; s <= 40; s += size) head.push(`${s}-${s + size - 1}`);
  return lines('| metric | ' + head.join(' | ') + ' |', '|---|' + head.map(() => '---:').join('|') + '|',
    `| games at risk (first round of bin) | ${head.map((_, i) => { const row = t.find(x => x.r === 1 + i * size); return row ? row.n : '-'; }).join(' | ')} |`,
    col('P(game ends in the round)', 'endHazard', x => pct(x)), col('turns / round', 'turnsPerGame'), col('rent paid / total cash', 'rentPctCash', x => pct(x)), col('rent per turn ($)', 'rentPerTurn', x => f(x, 0)),
    col('tax paid ($/round)', 'taxPerGame', x => f(x, 0)), col('salary ($/round)', 'salaryPerGame', x => f(x, 0)), col('property transactions / round', 'txnPerGame'), col('  of which new buys', 'buyPerGame'), col('  upgrades', 'upPerGame'), col('  takeovers', 'takePerGame'),
    col('bankruptcies / round / game', 'bkPerGame', x => f(x, 3)), col('P(leader changes)', 'leadChange', x => pct(x)), col('Gini of net worth', 'gini'), col('leader share of wealth', 'leaderShare', x => pct(x)), col('lead gap (1st-2nd)/total', 'gap', x => pct(x)),
    col('P(leader at r wins)', 'pLeaderWins', x => pct(x)), col('skill activations / round', 'actsPerGame'), col('event active share', 'evShare', x => pct(x)), col('units alive', 'aliveUnits'));
}
function renderAligned(sm) {
  const out = [];
  for (const g of ['limit', 'other']) {
    const a = sm.aligned[g]; if (!a.length) continue;
    out.push(`End-aligned, games ending ${g === 'limit' ? 'at the round limit (richest wins)' : 'otherwise (landmarks / groups / row / tour / last standing)'}, lasting >= 20 rounds (k = rounds before the final round):`, '', '| k | games | rent / cash | txn / round | bankr. / round | P(leader changes) | leader share | Gini |', '|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const x of a) out.push(`| ${x.k} | ${x.n} | ${pct(x.rentPctCash)} | ${f(x.txn)} | ${f(x.bk, 3)} | ${pct(x.leadChange)} | ${pct(x.share)} | ${f(x.gini)} |`);
    out.push('');
  }
  return out.join('\n');
}
function renderDice(sm) {
  const names = { t1: 'Thần Xúc Xắc as is (+-1)', t2: 'choose within +-2', t3: 'choose within +-3', s4: 'Súc Địa 1..4 instead of the roll', rr: 'Đổi Vận reroll (expected)' };
  const out = ['| option set | rolls | P(a better square exists) | $-equivalent gain / roll | gain when better | rent at rolled sq / roll | rent at best sq / roll | P(buy opp) rolled -> best | P(jail) rolled -> best |', '|---|---:|---:|---:|---:|---:|---:|---|---|'];
  for (const k of ['t1', 't2', 't3', 's4', 'rr'].flatMap(k => [k, k + '@1', k + '@2', k + '@3'])) { const d = sm.dice[k]; if (!d || !d.n) continue; const nm = names[k.split('@')[0]] + (k.includes('@') ? ' [rounds ' + ['1-10', '11-20', '21+'][k.split('@')[1] - 1] + ']' : ''); out.push(`| ${nm} | ${d.n} | ${pct(d.imp / d.n)} | ${f(d.gain / d.n, 1)} | ${f(d.imp ? d.gain / d.imp : NaN, 0)} | ${f(d.rent0 / d.n, 1)} | ${f(d.rent1 / d.n, 1)} | ${pct(d.buy0 / d.n)} -> ${pct(d.buy1 / d.n)} | ${pct(d.jail0 / d.n, 2)} -> ${pct(d.jail1 / d.n, 2)} |`); }
  return out.join('\n');
}
function renderLength(sm) {
  const L = sm.length, E = sm.end;
  return lines(`games ${L.games}; rounds mean ${f(L.meanRound, 1)}, median ${f(L.medianRound, 0)}, p10 ${L.p10}, p90 ${L.p90}, max ${L.maxRound}; turns mean ${f(L.meanTurns, 0)}; bankruptcies / game ${f(L.bankruptcies)}, games with one ${pct(L.withBankrupt)}`,
    'end condition: ' + Object.entries(E.how).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v)}`).join(', '),
    'share of games still running at round: ' + Object.entries(E.reachedRounds).map(([k, v]) => `${k}: ${pct(v)}`).join(', '));
}

function renderSeat(sm) { const t = sm.seatTot; return `per seat (two picks together): mean activations ${f(t.mean)}, median ${f(t.median, 1)}, seats with none ${pct(t.zero)}; active-skill uses only: mean ${f(t.activeMean)}, median ${f(t.activeMedian, 1)}, none ${pct(t.activeZero)}; ${Object.keys(t.byPol).length ? 'by policy: ' + Object.entries(t.byPol).map(([k, v]) => k + ' n=' + v.n + ' all ' + f(v.mean) + ' active ' + f(v.activeMean) + ' none ' + pct(v.activeNone)).join('; ') + '; ' : ''}by seat position: ${Object.entries(t.byPos).map(([k, v]) => k + ':' + f(v.mean)).join(' ')}`; }

module.exports = { renderSeat, load, summarize, renderSkills, renderTempo, renderAligned, renderDice, renderLength, mean, median, pct, f, bin };

if (require.main === module) {
  const a = process.argv.slice(2), id = a[0];
  const R = load(id), sm = summarize(R);
  const j = a.indexOf('--json'); if (j > 0) fs.writeFileSync(a[j + 1], JSON.stringify({ run: id, ...sm }, (k, v) => (Number.isNaN(v) ? null : v)));
  const md = `## ${id}\n\n${renderLength(sm)}\n\n${renderSeat(sm)}\n\n### Skills (activations per seat that holds the skill)\n\n${renderSkills(sm)}\n\n### Tempo by round (bins of 5)\n\n${renderTempo(sm)}\n\n### End-aligned\n\n${renderAligned(sm)}\n### Dice counterfactual (board model, all rolls)\n\n${renderDice(sm)}\n`;
  const m = a.indexOf('--md'); if (m > 0) fs.writeFileSync(a[m + 1], md);
  if (!a.includes('--quiet')) console.log(md);
}
