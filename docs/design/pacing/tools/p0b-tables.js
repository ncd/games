#!/usr/bin/env node
// P0b tables: win target "Chuẩn" (today) against "Cao" on the P1 cadence, X73 reference cells, the guards of decisions.md R2.5 (G5, G6, G9 rewritten, G10) and the new metrics.
//   node docs/design/pacing/tools/p0b-tables.js > docs/design/pacing/data/p0b-tables.md          (runs pace-b-<variant>-<cell>[-a|-b] in balance/runs, see run-p0b.sh)
//   node docs/design/pacing/tools/p0b-tables.js --csv docs/design/pacing/data/p0b-raw                 also writes per-game and per-hit CSVs (gzip them by hand)
'use strict';
const fs = require('fs'), path = require('path');
const A = require('./aggregate.js'), L = require('./liftsummary.js'), RI = require('./p0-richest.js');
const f = A.f, pct = A.pct, pp = x => (100 * x).toFixed(1), sgn = x => (x >= 0 ? '+' : '') + f(x, 1);
const sd = a => { const m = A.mean(a); return Math.sqrt(A.mean(a.map(x => (x - m) ** 2)) * a.length / (a.length - 1)); };
const q = (a, p) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const CELLS = [ // key, label, team, board, [baseline ids], [Cao ids]
  { k: 'hexS', label: 'hex Solo (4-6 players)', team: false, board: 'hex', std: ['pace-b-V1S-hexS-a', 'pace-b-V1S-hexS-b'], cao: ['pace-b-V1C-hexS-a', 'pace-b-V1C-hexS-b'], x: [] },
  { k: 'hexT4', label: 'hex Team 4', team: true, board: 'hex', std: ['pace-b-V1S-hexT4'], cao: ['pace-b-V1C-hexT4'], x: [] },
  { k: 'hexT6', label: 'hex Team 6', team: true, board: 'hex', std: ['pace-b-V1S-hexT6'], cao: ['pace-b-V1C-hexT6'], x: [] },
  { k: 'sqS', label: 'square Solo (4 players)', team: false, board: 'sq', std: ['pace-b-V1S-sqS'], cao: ['pace-b-V1C-sqS'], x: [['X73S', ['pace-b-X73S-sqS']], ['X73C', ['pace-b-X73C-sqS']]] },
  { k: 'sqT4', label: 'square Team 4', team: true, board: 'sq', std: ['pace-b-V1S-sqT4'], cao: ['pace-b-V1C-sqT4'], x: [['X73S', ['pace-b-X73S-sqT4']], ['X73C', ['pace-b-X73C-sqT4']]] } ];
const load = ids => { const R = []; for (const id of ids) { if (!fs.existsSync(path.join(__dirname, '..', '..', '..', '..', 'balance/runs', id, 'pace.jsonl'))) return null; R.push(...A.load(id)); } return R; };
function drag(R) { const d = []; for (const r of R) { const w = r.teams ? r.winTeam : r.winner; let last = -1; for (let i = 0; i < r.nw.length; i++) { const nw = r.nw[i]; if (!nw) continue; const m = {}; nw.forEach((v, s) => { if (v !== null) { const u = r.teams ? r.teams[s] : s; m[u] = (m[u] || 0) + v; } }); let b = null; for (const [u, x] of Object.entries(m)) if (b === null || x > b[1]) b = [Number(u), x]; if (b && b[0] !== w) last = i + 1; } d.push(r.round - last); } return d; }
const avg = (t, a, b, k) => A.mean(t.filter(x => x.r >= a && x.r <= b && Number.isFinite(x[k])).map(x => x[k]));
function charRates(R) { const w = {}, n = {}; for (const r of R) r.chars.forEach((c, s) => { if (!c || r.out === undefined) return; if (r.picks && !r.picks[s]) return; n[c] = (n[c] || 0) + 1; if (r.teams ? r.teams[s] === r.winTeam : r.winner === s) w[c] = (w[c] || 0) + 1; }); return { w, n }; }
function posWins(R) { const w = {}, n = {}; for (const r of R) for (let s = 0; s < r.n; s++) { n[s] = (n[s] || 0) + 1; if (r.teams ? r.teams[s] === r.winTeam : r.winner === s) w[s] = (w[s] || 0) + 1; } return { w, n }; }
function metrics(R) {
  const sm = A.summarize(R), t = sm.tempo, act = Object.values(sm.skills).filter(k => k.kind === 'active'), lifts = L.summarizeRecs(R), lf = lifts.map(x => x.lift * 100), med = A.median(lf), byId = Object.fromEntries(lifts.map(x => [x.id, x]));
  const rounds = R.map(r => r.round), N = R.length, ctl = []; for (const r of R) r.ctl.forEach((c, s) => { if (r.picks && r.picks[s]) ctl.push(c); });
  let srB = 0, srT = 0, bk = 0, gr = 0; for (const r of R) { r.alive.forEach((a, s) => { if (a === null) return; srT += r.round; if (r.out[s] === 1) srB += r.round - a; }); bk += r.out.filter(x => x === 1).length; gr += r.round; }
  const dr = drag(R), posMeans = Object.values(sm.seatTot.byPos).map(x => x.mean);
  const dm = {}; for (const id of ['tauhoa', 'tietlo']) dm[id] = []; for (const r of R) for (const [rd, vic, id, amt, nwPre, nwAfter] of r.dmg || []) if (nwPre > 0) dm[id].push({ amt, share: amt / nwPre, bk: nwAfter === 0, solvent: nwPre > amt / (id === 'tauhoa' ? 0.2 : 0.5) });
  const pos = posMeans.length ? Math.max(...posMeans.map(m => Math.abs(m / sm.seatTot.mean - 1))) : 0;
  const rich = RI.stats(R, 20, 40);
  return { R, N, sm, t, lifts, byId, med, rounds, how: sm.end.how, ctl, dm, rich, pos: posWins(R), chars: charRates(R),
    median: A.median(rounds), mean: A.mean(rounds), p10: q(rounds, 0.1), p90: q(rounds, 0.9), before20: A.mean(rounds.map(x => (x < 20 ? 1 : 0))), reach30: A.mean(rounds.map(x => (x >= 30 ? 1 : 0))), reach40: A.mean(rounds.map(x => (x >= 40 ? 1 : 0))),
    bkGame: bk / N, hazAll: bk / gr, haz31: avg(t, 31, 40, 'bkPerGame'), srB: srB / srT, drag: A.mean(dr), dragShare: A.mean(dr) / A.mean(rounds),
    uses: sm.seatTot.activeMean, uses10: sm.seatTot.activeMean / A.mean(rounds) * 10, medAct: A.median(act.map(k => A.median(k.acts))), ratio: avg(t, 21, 30, 'actsPerGame') / avg(t, 11, 20, 'actsPerGame'),
    ctlMean: A.mean(ctl), ctlP95: q(ctl, 0.95), g1: Math.max(...lifts.filter(x => x.id !== 'mailo' && x.id !== 'thoikhong').map(x => x.lift * 100)) - med, g1id: lifts.filter(x => x.id !== 'mailo' && x.id !== 'thoikhong').sort((a, b) => b.lift - a.lift)[0].id, sd: sd(lf), g2: lifts.filter(x => x.hi * 100 < -3).map(x => x.id),
    p20: avg(t, 19, 21, 'pLeaderWins'), p30: avg(t, 29, 31, 'pLeaderWins'), lc: avg(t, 21, 30, 'leadChange'), seatBias: pos, pairs: lifts[0] ? lifts[0].n : 0 };
}
const z2 = (w1, n1, w0, n0) => { const p1 = w1 / n1, p0 = w0 / n0, pp_ = (w1 + w0) / (n1 + n0); return (p1 - p0) / Math.sqrt(pp_ * (1 - pp_) * (1 / n1 + 1 / n0)); };
// G10 (c) by damage class (decisions.md Round 3). Params = registry defaults the runs used (tycoon-skills/skills.js: tauhoa rentMult 1.2, tietlo cutRate 0.5).
const RENT_MULT = 1.2, CUT_RATE = 0.5;
// c1 add-on to a payable amount (tauhoa): solvent hits above 15% of own net worth <= 2% and maximum <= 20%. c2 income retention (tietlo): cutRate <= 0.5, the 15% share is only reported. c3 taking from assets: no skill yet; an engine clamp at 15% is mandatory with the first one.
const c1Pass = d => !d.n || !d.sol || (d.sol.over15 / d.sol.n <= 0.02 && d.sol.max <= 0.20);
const pf = x => (x === null ? 'n/a' : x ? 'pass' : 'FAIL');
function charMoves(m, b, minN = 100) { let maxZ = 0, maxD = 0, who = '', whoD = ''; const rows = []; for (const c of Object.keys(m.chars.n)) { const n1 = m.chars.n[c], n0 = b.chars.n[c]; if (!(n1 >= minN && n0 >= minN)) continue; const w1 = m.chars.w[c] || 0, w0 = b.chars.w[c] || 0, z = z2(w1, n1, w0, n0), d = (w1 / n1 - w0 / n0) * 100; rows.push({ c, z, d, n1, n0 }); if (Math.abs(z) > maxZ) { maxZ = Math.abs(z); who = c; } if (Math.abs(d) > maxD) { maxD = Math.abs(d); whoD = c; } } return { maxZ, who, maxD, whoD, rows }; }
function poolChars(ms) { const o = { chars: { w: {}, n: {} } }; for (const m of ms) for (const c of Object.keys(m.chars.n)) { o.chars.n[c] = (o.chars.n[c] || 0) + m.chars.n[c]; o.chars.w[c] = (o.chars.w[c] || 0) + (m.chars.w[c] || 0); } return o; }
function posDiff(m, b) { let mx = 0, at = -1; for (const s of Object.keys(m.pos.n)) { if (m.pos.n[s] < 300 || !(b.pos.n[s] >= 300)) continue; const d = Math.abs((m.pos.w[s] || 0) / m.pos.n[s] - (b.pos.w[s] || 0) / b.pos.n[s]) * 100; if (d > mx) { mx = d; at = s; } } return { mx, at }; }
function dmgRow(m, id) { // share of the victim own net worth just before the hit; "solvent" = the victim's net worth was above the base payment the skill rides on (tauhoa: the rent = extra / 0.2; tietlo: the salary = cut / 0.5)
  const all = m.dm[id], n = all.length; if (!n) return { n: 0 };
  const st = a => { const b = a.slice().sort((x, y) => x - y); return { n: b.length, mean: A.mean(b), p95: q(b, 0.95), p99: q(b, 0.99), p999: q(b, 0.999), max: b[b.length - 1], over15: b.filter(x => x > 0.15).length }; };
  const sv = all.filter(x => x.solvent);
  return { n, all: st(all.map(x => x.share)), sol: sv.length ? st(sv.map(x => x.share)) : null, solN: sv.length, bkHits: all.filter(x => x.bk).length, maxAmt: Math.max(...all.map(x => x.amt)) };
}

const out = [], summary = [], csv = process.argv.indexOf('--csv') > 0 ? process.argv[process.argv.indexOf('--csv') + 1] : null;
if (csv) fs.mkdirSync(csv, { recursive: true });
const ALL = {};
for (const C of CELLS) {
  const Rs = load(C.std), Rc = load(C.cao); if (!Rs || !Rc) { out.push(`## ${C.label}: runs missing\n`); continue; }
  const S = metrics(Rs), K = metrics(Rc); ALL[C.k] = { S, K };
  const rows = [['Chuẩn (V1S)', S, null], ['**Cao (V1C)**', K, S]]; const X = {};
  for (const [name, ids] of C.x) { const R = load(ids); if (R) { X[name] = metrics(R); rows.push([`${name} (reference)`, X[name], S]); } }
  out.push(`## ${C.label}: ${S.N} games per variant, about ${S.pairs} paired lifts per skill\n`);
  out.push('Win target: ' + (C.board === 'hex' ? 'Chuẩn 6 Landmarks / 2 groups, Cao 7 / 3' : 'Chuẩn 5 / 3, Cao 6 / 4') + '. X73 = default cadence 7/3, control class 10/5. Seeds: ' + C.std.map(i => i.replace('pace-b-V1S-', '')).join(', ') + ' (see report).\n');
  out.push('| variant | median | mean | p10 / p90 | before r20 | reach r30 | reach r40 | end mix (LM / groups / rich / last) | bankr. / game | hazard whole / r31-40 | seat-rounds bankrupt | decided-to-end (rounds, share) | P(leader wins) r20 / r30 | lead chg r21-30 |');
  out.push('|---|---:|---:|---|---:|---:|---:|---|---:|---|---:|---|---|---:|');
  for (const [name, m] of rows) out.push(`| ${name} | ${f(m.median, 0)} | ${f(m.mean, 1)} | ${m.p10} / ${m.p90} | ${pct(m.before20, 1)} | ${pct(m.reach30, 0)} | ${pct(m.reach40, 1)} | ${pct(m.how.landmark || 0, 0)} / ${pct(m.how.groups || 0, 0)} / ${pct(m.how.rich || 0, 0)} / ${pct(m.how.last || 0, 0)} | ${f(m.bkGame)} | ${f(m.hazAll, 3)} / ${f(m.haz31, 3)} | ${pct(m.srB, 1)} | ${f(m.drag, 1)}, ${pct(m.dragShare, 0)} | ${pct(m.p20, 0)} / ${pct(m.p30, 0)} | ${pct(m.lc, 0)} |`);
  out.push('');
  out.push('| variant | active uses / seat | per 10 rounds | median acts of an active skill | acts r21-30 / r11-20 | control hits mean / p95 | G1 max gap (skill) | lift sd | G2 harmful | thienco / mailo / thoikhong lift | seat bias of activations |');
  out.push('|---|---:|---:|---:|---:|---|---|---:|---|---|---:|');
  for (const [name, m] of rows) out.push(`| ${name} | ${f(m.uses)} | ${f(m.uses10)} | ${f(m.medAct, 1)} | ${f(m.ratio)} | ${f(m.ctlMean)} / ${m.ctlP95} | ${f(m.g1, 1)} (${m.g1id}) | ${f(m.sd, 1)} | ${m.g2.join(',') || '-'} | ${['thienco', 'mailo', 'thoikhong'].map(i => sgn(m.byId[i].lift * 100)).join(' / ')} | ${pct(m.seatBias, 0)} |`);
  out.push('');
  // guards
  const g = (m, b, name) => {
    const G = {}; const solo = !C.team;
    G.M1a = m.uses10 >= (solo ? 1.3 : 1.15); G.M1b = m.medAct >= (C.board === 'hex' ? 2.5 : 2.0); G.M1c = b ? m.ratio >= b.ratio - 0.05 : null;
    G.G1 = m.g1 <= 6 && (!b || (m.byId.mailo.lift * 100 <= b.byId.mailo.lift * 100 + 1 && m.byId.thoikhong.lift * 100 <= b.byId.thoikhong.lift * 100 + 1)); G.G2 = m.g2.length === 0; G.G3 = m.sd <= (solo ? 4.5 : 5.0);
    const cao = /Cao|C \(/.test(name) || name.includes('V1C') || name.includes('X73C');
    G.G4 = m.ctlMean <= 2 && m.ctlP95 <= (cao ? 5 : 4);
    if (b) { const hr = m.hazAll / b.hazAll; G.G5a = hr >= 0.85 && hr <= 1.15; G.G5b = m.haz31 >= 0.85 * b.haz31; G.G5c = cao ? (solo ? m.bkGame <= 2.0 : true) && m.srB <= b.srB + 0.05 : m.bkGame <= 1.25 * b.bkGame; }
    else { G.G5a = G.G5b = G.G5c = null; }
    // G6
    if (b && !cao) G.G6 = Math.abs(m.median - b.median) <= 1;
    else if (cao && C.k === 'hexS') G.G6 = m.median >= 33 && m.median <= 35 && m.mean >= 31.5 && m.mean <= 35 && m.before20 <= 0.05 && m.reach40 >= 0.10 && m.reach40 <= 0.30 && m.dragShare <= 0.38;
    else if (!cao && C.k === 'hexT4') G.G6 = m.median >= 32 && m.median <= 35 && m.reach40 <= 0.30;
    else G.G6 = null;
    G.G7 = b ? m.p20 <= b.p20 + 0.028 && m.p30 <= b.p30 + 0.028 && m.lc >= b.lc - 0.015 : null;
    if (b) { const cm = charMoves(m, b); G.G9a = cm.maxZ < 3; G.G9d = m.seatBias <= 0.1 && posDiff(m, b).mx <= 3; } else { G.G9a = null; G.G9d = m.seatBias <= 0.1; }
    const r = m.rich, lim = (r.pT - r.pU + 1.96 * r.se) * 100; G.G10a = lim <= 3; G.G10b = r.swing <= 0.05; const dt = dmgRow(m, 'tauhoa'), ds = dmgRow(m, 'tietlo'); G.G10c = c1Pass(dt) && RENT_MULT <= 1.2 && CUT_RATE <= 0.5; void ds; /* c1 tauhoa (limits measured), c2 tietlo (by construction, ratio only reported), c3 none yet: decisions.md Round 3 */
    return G;
  };
  const KEYS = ['M1a', 'M1b', 'M1c', 'G1', 'G2', 'G3', 'G4', 'G5a', 'G5b', 'G5c', 'G6', 'G7', 'G9a', 'G9d', 'G10a', 'G10b', 'G10c'];
  out.push('Guards (R2.5 rewritten; baseline = Chuẩn on the same seed; blank baseline cells for Chuẩn itself are `n/a`). M1a = active uses per seat per 10 rounds (Solo 1.3, Team 1.15); M1b median acts (hex 2.5, square 2.0); M1c r21-30 / r11-20 ratio >= baseline - 0.05; G5a hazard per round over the whole game 0.85-1.15x; G5b hazard r31-40 >= 0.85x; G5c Cao: <= 2.0 per game in Solo and seat-rounds bankrupt <= baseline + 5 pp, X73: <= +25% per game; G6 median etc. (hex Solo Cao 33-35 ...; hex Team 4 Chuẩn 32-35 and reach 40 <= 30%; X73 median within +-1; other cells have no limit); G9a no character z >= 3; G9d seat bias <= 10% and win rate per seat position within 3 pp; G10a/b/c victim fairness.\n');
  out.push('| variant | ' + KEYS.join(' | ') + ' |'); out.push('|---|' + KEYS.map(() => '---').join('|') + '|');
  for (const [name, m, b] of rows) { const G = g(m, b, name); out.push(`| ${name} | ${KEYS.map(k => pf(G[k])).join(' | ')} |`); summary.push([C.label, name, G]); }
  out.push('');
  // details: characters, position, richest, damage
  out.push('Details (Cao against Chuẩn): ' + (() => { const cm = charMoves(K, S), pd = posDiff(K, S); return `largest character change ${f(cm.maxD, 1)} pp (${cm.whoD}), largest z ${f(cm.maxZ, 2)} (${cm.who}); largest seat-position win-rate change ${f(pd.mx, 1)} pp (seat ${pd.at}); G1 max gaps ${f(S.g1, 1)} (${S.g1id}) -> ${f(K.g1, 1)} (${K.g1id}); thoikhong lift vs Chuẩn ${sgn(K.byId.thoikhong.lift * 100 - S.byId.thoikhong.lift * 100)}, mailo ${sgn(K.byId.mailo.lift * 100 - S.byId.mailo.lift * 100)}.`; })() + '\n');
  out.push('Ratios Cao / Chuẩn: hazard per round whole game ' + f(K.hazAll / S.hazAll, 3) + ', hazard r31-40 ' + f(K.haz31 / S.haz31, 3) + ', bankruptcies per game ' + f(K.bkGame / S.bkGame, 2) + ', seat-rounds bankrupt ' + sgn((K.srB - S.srB) * 100) + ' pp; P(leader wins) r20 ' + sgn((K.p20 - S.p20) * 100) + ' pp, r30 ' + sgn((K.p30 - S.p30) * 100) + ' pp (G7 limit +2.8), lead changes r21-30 ' + sgn((K.lc - S.lc) * 100) + ' pp.\n');
  out.push('G10 (rounds 20-40; victim = richest unit):\n');
  out.push('| variant | richest hit (n) | P(loses in 10 rounds) hit / not hit | difference, upper 95% bound | swing of a hit (2 rounds) | tauhoa hits (marginal money = extra rent, as a share of the victim own net worth just before the hit) | tietlo hits (the salary cut, same measure) |'); out.push('|---|---:|---|---|---:|---|---|');
  const dfm = d => (d.n ? `${d.n}; all: mean ${pp(d.all.mean)}%, p99 ${pp(d.all.p99)}%, max ${pp(d.all.max)}%, over 15%: ${d.all.over15}; solvent victim (${d.solN}): p99 ${d.sol ? pp(d.sol.p99) : '-'}%, p99.9 ${d.sol ? pp(d.sol.p999) : '-'}%, **max ${d.sol ? pp(d.sol.max) : '-'}%**, over 15%: ${d.sol ? d.sol.over15 : 0}; bankrupt right after: ${d.bkHits}` : '0 hits');
  for (const [name, m] of rows) { const r = m.rich; out.push(`| ${name} | ${r.tn} | ${pct(r.pT)} / ${pct(r.pU)} | ${sgn((r.pT - r.pU) * 100)} pp, upper ${sgn((r.pT - r.pU + 1.96 * r.se) * 100)} | ${pp(r.swing)}% | ${dfm(dmgRow(m, 'tauhoa'))} | ${dfm(dmgRow(m, 'tietlo'))} |`); }
  out.push('');
  out.push('G10 (c) by damage class (decisions.md Round 3; solvent victims, share of the victim own net worth just before the hit):\n');
  out.push('| variant | (c1) tauhoa: rentMult <= 1.2, hits over 15% <= 2%, max <= 20% | (c2) tietlo: cutRate <= 0.5; share over 15% (information only, not gated) | (c3) none yet (clamp mandatory) | G10 (c) |'); out.push('|---|---|---|---|---|');
  for (const [name, m] of rows) { const dt = dmgRow(m, 'tauhoa'), ds = dmgRow(m, 'tietlo'); const sh = d => (d.n && d.sol ? `${d.sol.over15} of ${d.sol.n} (${pp(d.sol.over15 / d.sol.n)}%)` : '0 hits'), mx = d => (d.n && d.sol ? pp(d.sol.max) + '%' : '-');
    out.push(`| ${name} | ${pf(c1Pass(dt) && RENT_MULT <= 1.2)}: over 15% ${sh(dt)}, max ${mx(dt)} | ${pf(CUT_RATE <= 0.5)}: over 15% ${sh(ds)}, max ${mx(ds)} | none | ${pf(c1Pass(dt) && RENT_MULT <= 1.2 && CUT_RATE <= 0.5)} |`); }
  out.push('');
  if (C.k === 'hexS') { // noise: the two seeds apart
    out.push('Seeds apart (noise of one 2,500-game run):\n'); out.push('| run | median | mean | before r20 | reach r40 | bankr. / game | hazard r31-40 | active uses / seat |'); out.push('|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const id of [...C.std, ...C.cao]) { const m = metrics(A.load(id)); out.push(`| ${id.replace('pace-b-', '')} | ${f(m.median, 0)} | ${f(m.mean, 1)} | ${pct(m.before20, 1)} | ${pct(m.reach40, 1)} | ${f(m.bkGame)} | ${f(m.haz31, 3)} | ${f(m.uses)} |`); }
    out.push('');
  }
  if (csv) for (const id of [...C.std, ...C.cao, ...C.x.flatMap(x => x[1])]) { const R = A.load(id), gl = ['run,index,players,rounds,how,winner_unit,bankruptcies,seat_rounds_bankrupt,max_control_hits']; const dl = ['run,index,round,victim,skill,amount,victim_nw_before,victim_nw_after'];
    for (const r of R) { gl.push([id, r.index, r.n, r.round, r.how, r.teams ? r.winTeam : r.winner, r.out.filter(x => x === 1).length, r.alive.reduce((a, v, s) => a + (v !== null && r.out[s] === 1 ? r.round - v : 0), 0), Math.max(0, ...r.ctl)].join(',')); for (const d of r.dmg || []) dl.push([id, r.index, ...d].join(',')); }
    fs.writeFileSync(path.join(csv, id + '-games.csv'), gl.join('\n') + '\n'); fs.writeFileSync(path.join(csv, id + '-hits.csv'), dl.join('\n') + '\n');
    fs.writeFileSync(path.join(csv, id + '-lifts.json'), JSON.stringify(L.summarizePace(id))); }
}
// G9 (b): pooled over the cells of one board
out.push('## G9 (b): characters pooled over the cells of one board (Cao against Chuẩn)\n');
for (const [board, ks] of [['hex board (Solo + Team 4 + Team 6)', ['hexS', 'hexT4', 'hexT6']], ['square board (Solo + Team 4)', ['sqS', 'sqT4']]]) {
  const have = ks.filter(k => ALL[k]); if (!have.length) continue; const b = poolChars(have.map(k => ALL[k].S)), m = poolChars(have.map(k => ALL[k].K)), cm = charMoves(m, b, 200);
  const flagged = cm.rows.filter(r => Math.abs(r.d) > 3 && Math.abs(r.z) >= 2);
  out.push(`- ${board}: ${have.length} cells, ${cm.rows.length} characters with >= 200 appearances per side; largest change ${f(cm.maxD, 1)} pp (${cm.whoD}), largest z ${f(cm.maxZ, 2)} (${cm.who}); characters moving by more than 3 pp with z >= 2: ${flagged.length ? flagged.map(r => `${r.c} ${sgn(r.d)} pp (z ${f(r.z, 1)}, n ${r.n1}/${r.n0})`).join(', ') : 'none'} -> **${flagged.length ? 'FAIL' : 'pass'}**`);
}
out.push('');
console.log('# P0b tables (generated by tools/p0b-tables.js)\n\n' + out.join('\n'));
