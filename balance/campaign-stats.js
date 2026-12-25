// Balance campaign statistics (BAL-SCRIPT). Pure functions, plain node, no dependency: the same records always give the same numbers.
//
//   regress(recs, { pool, team })     linear probability model of "the seat won" on skill indicators, character fixed effects and seat / table-size controls,
//                                     with standard errors clustered by game → { skills: Map id → { lift, se, ci, held }, chars: [...], p, obs, games }
//   verdictOf(row, th)                the verdict of a skill (Vietnamese labels, see VERDICTS)
//   selectEdge(rows, th, max)         which skills need the paired counterfactual stage
//   leverFor(registry, id, verdict)   suggested parameter change of a flagged skill
//
// Records are the slim lines of balance/campaign.js: { i, n (players), ph, w (winner seat), wt (winning team), tm (team of each seat or null), ch (character per seat),
// pk (the two skills of each seat), u (per seat and skill [uses, triggers]), bk (bankrupt per seat), r (rounds), rf (refused actions) }.
//
// What the lift of the regression means: every seat holds exactly two skills, so the skill indicators add up to 2 and the intercept is not separate. The skill effects are
// coded as deviations from the average skill of the pool (they add up to zero): "lift +3 pp" = a seat holding this skill wins 3 pp more often than a seat holding an
// average skill of the pool, same character, same seat, same table size. In Team Mode the outcome is "my team won" and the regression also holds the skills of the
// teammate (the `mate` indicators), so the own coefficient is the effect of holding the skill yourself.
'use strict';
const { pairedRate } = require('./compare.js');

const Z95 = 1.959964;
const VERDICTS = Object.freeze({ STRONG2: 'quá mạnh', STRONG: 'mạnh', OK: 'ổn', WEAK: 'yếu', HARM: 'có hại', NA: 'không đo được / bot hạn chế' });
// thresholds in win-rate points (fractions): the only place to tune the verdicts
const THRESHOLDS = { tooStrong: 0.04, strong: 0.03, weakUpper: 0.01, minUsage: 0.4, minHeld: 30, stopHalfWidth: 0.02 };

const finished = r => r.ph === 'over';
const seatWon = (r, s) => (Array.isArray(r.tm) ? Number.isInteger(r.wt) && r.tm[s] === r.wt : r.w === s);
const fairOf = r => (Array.isArray(r.tm) ? 1 / new Set(r.tm.filter(Number.isInteger)).size : 1 / r.n);

// ── linear algebra on flat Float64Array matrices ──
function invert(A, p) {
  const M = new Float64Array(p * 2 * p);
  for (let i = 0; i < p; i++) { for (let j = 0; j < p; j++) M[i * 2 * p + j] = A[i * p + j]; M[i * 2 * p + p + i] = 1; }
  const w = 2 * p;
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(M[r * w + c]) > Math.abs(M[piv * w + c])) piv = r;
    if (Math.abs(M[piv * w + c]) < 1e-12) throw new Error('the regression matrix is singular (column ' + c + ')');
    if (piv !== c) for (let j = 0; j < w; j++) { const t = M[c * w + j]; M[c * w + j] = M[piv * w + j]; M[piv * w + j] = t; }
    const d = M[c * w + c];
    for (let j = 0; j < w; j++) M[c * w + j] /= d;
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = M[r * w + c];
      if (f !== 0) for (let j = 0; j < w; j++) M[r * w + j] -= f * M[c * w + j];
    }
  }
  const out = new Float64Array(p * p);
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) out[i * p + j] = M[i * w + p + j];
  return out;
}

// OLS with cluster-robust (by game) covariance. obs: [{ c: [column indices (0 = intercept)], y, g }] with 0/1 indicators only, sorted by g.
function olsCluster(obs, p) {
  const A = new Float64Array(p * p), b = new Float64Array(p);
  for (const o of obs) { for (const a of o.c) { b[a] += o.y; for (const d of o.c) A[a * p + d] += 1; } }
  for (let i = 0; i < p; i++) A[i * p + i] += 1e-9;
  const Ai = invert(A, p), beta = new Float64Array(p);
  for (let i = 0; i < p; i++) { let s = 0; for (let j = 0; j < p; j++) s += Ai[i * p + j] * b[j]; beta[i] = s; }
  const resid = new Float64Array(obs.length), M = new Float64Array(p * p), sc = new Float64Array(p);
  let G = 0, touched = new Set(), last = null;
  const flush = () => { if (last === null) return; const t = [...touched]; for (const a of t) for (const d of t) M[a * p + d] += sc[a] * sc[d]; for (const a of t) sc[a] = 0; touched = new Set(); G++; };
  obs.forEach((o, k) => {
    let f = 0; for (const a of o.c) f += beta[a];
    const e = o.y - f; resid[k] = e;
    if (o.g !== last) { flush(); last = o.g; }
    for (const a of o.c) { sc[a] += e; touched.add(a); }
  });
  flush();
  const T = new Float64Array(p * p), V = new Float64Array(p * p);
  for (let i = 0; i < p; i++) for (let k = 0; k < p; k++) { const a = Ai[i * p + k]; if (a !== 0) for (let j = 0; j < p; j++) T[i * p + j] += a * M[k * p + j]; }
  for (let i = 0; i < p; i++) for (let k = 0; k < p; k++) { const a = T[i * p + k]; if (a !== 0) for (let j = 0; j < p; j++) V[i * p + j] += a * Ai[k * p + j]; }
  const corr = G > 1 ? G / (G - 1) : 1;
  for (let i = 0; i < V.length; i++) V[i] *= corr;
  return { beta, V, resid, p, G };
}
// c'beta and its standard error; weights: Map column → weight
function contrast(fit, weights) {
  let est = 0, v = 0;
  for (const [a, wa] of weights) { est += wa * fit.beta[a]; for (const [d, wd] of weights) v += wa * wd * fit.V[a * fit.p + d]; }
  return { est, se: Math.sqrt(Math.max(0, v)) };
}

// ── the regression of a board ──
// recs: slim records of the board; pool: skill ids of the pick pool; opts.team: Team Mode board. Only finished games count.
function regress(recs, { pool, team = false, topChars = 3 } = {}) {
  const games = recs.filter(finished);
  const cnt = new Map(), bump = k => cnt.set(k, (cnt.get(k) || 0) + 1);
  const rows = []; // { g, y, keys: [...] }
  const mateOf = (r, s) => { if (!Array.isArray(r.tm)) return -1; for (let t = 0; t < r.n; t++) if (t !== s && r.tm[t] === r.tm[s]) return t; return -1; };
  for (const r of games) {
    for (let s = 0; s < r.n; s++) {
      if (!r.ch[s] || !r.pk[s]) continue;
      const keys = ['i', 'c:' + r.ch[s], 'p:' + s, 'n:' + r.n];
      for (const id of r.pk[s]) keys.push('s:' + id);
      if (team) { const m = mateOf(r, s); if (m >= 0 && r.pk[m]) for (const id of r.pk[m]) keys.push('m:' + id); }
      for (const k of keys) bump(k);
      rows.push({ g: r.i, y: seatWon(r, s) ? 1 : 0, keys, r, s });
    }
  }
  // references: the most frequent level of each family is the left-out level (skills: effect-coded afterwards)
  const fam = k => k.split(':')[0], refOf = {};
  for (const [k, c] of cnt) { const f = fam(k); if (f === 'i') continue; if (!refOf[f] || c > cnt.get(refOf[f]) || (c === cnt.get(refOf[f]) && k < refOf[f])) refOf[f] = k; }
  const col = new Map([['i', 0]]);
  for (const k of [...cnt.keys()].sort()) if (k !== 'i' && refOf[fam(k)] !== k) col.set(k, col.size);
  const p = col.size;
  const obs = rows.map(o => ({ g: o.g, y: o.y, c: o.keys.filter(k => col.has(k)).map(k => col.get(k)) }));
  if (!obs.length || p < 1) return { skills: new Map(), chars: [], seats: [], p, obs: obs.length, games: games.length };
  const fit = olsCluster(obs, p);
  // effect-coded contrast of a family: level - mean of all levels of the family
  const levels = f => [...cnt.keys()].filter(k => fam(k) === f).sort();
  const eff = (f, key) => {
    const lv = levels(f), K = lv.length, w = new Map();
    for (const k of lv) if (col.has(k)) w.set(col.get(k), (k === key ? 1 : 0) - 1 / K);
    return contrast(fit, w);
  };
  const skills = new Map(), held = new Map();
  for (const o of rows) for (const id of o.r.pk[o.s]) held.set(id, (held.get(id) || 0) + 1);
  for (const id of pool) {
    const key = 's:' + id;
    if (!cnt.has(key)) { skills.set(id, { lift: null, se: null, ci: null, held: 0 }); continue; }
    const c = eff('s', key);
    skills.set(id, { lift: c.est, se: c.se, ci: [c.est - Z95 * c.se, c.est + Z95 * c.se], held: held.get(id) || 0 });
  }
  const mates = new Map();
  if (team) for (const id of pool) { const key = 'm:' + id; if (cnt.has(key)) { const c = eff('m', key); mates.set(id, { lift: c.est, se: c.se }); } }
  const chars = levels('c').map(k => { const c = eff('c', k); return { char: k.slice(2), effect: c.est, se: c.se, seatGames: cnt.get(k) }; }).sort((a, b) => b.effect - a.effect);
  const top = chars.slice(0, topChars).map(c => c.char);
  // interaction of a skill with a character: mean residual of the seats that hold it and play the character (n >= 30)
  const cell = new Map();
  rows.forEach((o, k) => {
    const e = fit.resid[k], ch = o.r.ch[o.s];
    for (const id of o.r.pk[o.s]) { const key = id + '|' + ch, c = cell.get(key) || { n: 0, s: 0, ss: 0 }; c.n++; c.s += e; c.ss += e * e; cell.set(key, c); }
  });
  const cellOf = (id, ch) => {
    const c = cell.get(id + '|' + ch); if (!c || c.n < 1) return { char: ch, n: 0, resid: null, z: null };
    const m = c.s / c.n, sd = c.n > 1 ? Math.sqrt(Math.max(0, (c.ss - c.n * m * m) / (c.n - 1))) : 0, se = sd / Math.sqrt(c.n);
    return { char: ch, n: c.n, resid: m, z: se > 0 ? m / se : null };
  };
  const interact = new Map();
  for (const id of pool) {
    const withTop = top.map(ch => cellOf(id, ch));
    const all = []; for (const key of cell.keys()) { if (key.startsWith(id + '|')) { const c = cellOf(id, key.slice(id.length + 1)); if (c.n >= 30 && c.z !== null) all.push(c); } }
    all.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    interact.set(id, { top: withTop, strongest: all.slice(0, 3) });
  }
  // seat bias: raw win rate against the fair share, per seat position
  const seat = new Map();
  for (const r of games) for (let s = 0; s < r.n; s++) { if (!r.ch[s]) continue; const t = seat.get(s) || { seat: s, games: 0, wins: 0, fair: 0 }; t.games++; t.fair += fairOf(r); if (seatWon(r, s)) t.wins++; seat.set(s, t); }
  const seats = [...seat.values()].sort((a, b) => a.seat - b.seat).map(t => ({ seat: t.seat, games: t.games, rate: t.wins / t.games, fair: t.fair / t.games, diff: t.wins / t.games - t.fair / t.games,
    se: Math.sqrt((t.wins / t.games) * (1 - t.wins / t.games) / t.games) }));
  return { skills, mates, chars, topChars: top, interact, seats, p, obs: obs.length, games: games.length, clusters: fit.G };
}

// ── usage ──
// share of the seats holding the skill that ever used it (active skill: used; passive: triggered)
function usageOf(recs, id) {
  let held = 0, any = 0, total = 0;
  for (const r of recs) { if (!r.pk || !r.u) continue; for (let s = 0; s < r.n; s++) { const ids = r.pk[s]; if (!ids) continue; const j = ids.indexOf(id); if (j < 0) continue; held++; const u = r.u[s] && r.u[s][j] ? r.u[s][j] : [0, 0]; if (u[0] + u[1] > 0) any++; total += u[0] + u[1]; } }
  return { held, share: held ? any / held : null, perGame: held ? total / held : null };
}

// ── verdict ──
// row: { lift (fraction), ci [lo, hi], held, usage (share or null), kind ('active' | 'passive'), botLimited (bool) }
function verdictOf(row, th = THRESHOLDS) {
  if (row.botLimited) return VERDICTS.NA;
  if (!row.held || row.held < th.minHeld || row.lift === null || row.lift === undefined || !row.ci) return VERDICTS.NA;
  if (row.kind === 'active' && (row.usage === null || row.usage < th.minUsage)) return VERDICTS.NA; // the bot hardly uses it: the number would measure the bot
  const [lo, hi] = row.ci;
  if (lo >= th.tooStrong) return VERDICTS.STRONG2;
  if (row.lift >= th.strong) return VERDICTS.STRONG;
  if (hi < 0) return VERDICTS.HARM;
  if (hi <= th.weakUpper) return VERDICTS.WEAK;
  return VERDICTS.OK;
}

// skills whose verdict is still open: the interval contains a threshold (0 only for a negative point), so more data can decide it. Sorted by how close the point is to the
// nearest threshold in standard errors; `max` of them. Skills the bot cannot be measured on are not selected.
function selectEdge(rows, th = THRESHOLDS, max = 8) {
  const marks = [th.weakUpper, th.strong, th.tooStrong], out = [];
  for (const r of rows) {
    if (r.botLimited || r.lift === null || !r.ci || !r.se) continue;
    if (r.kind === 'active' && (r.usage === null || r.usage < th.minUsage)) continue;
    const ms = marks.concat(r.lift < 0 ? [0] : []);
    let best = null;
    for (const t of ms) { if (r.ci[0] < t && t < r.ci[1]) { const z = Math.abs(r.lift - t) / r.se; if (best === null || z < best.z) best = { t, z }; } }
    if (best) out.push({ skill: r.id, lift: r.lift, ci: r.ci, threshold: best.t, z: best.z, reason: `95% CI ${fmtCi(r.ci)} contains the ${(best.t * 100).toFixed(0)} pp mark` });
  }
  // rank: closeness to the mark (z) first, importance second: a skill far from 0 (strongest / weakest) goes before a near-zero one at the same closeness
  for (const e of out) e.rank = e.z - 0.5 * Math.abs(e.lift) / (rows.find(r => r.id === e.skill).se || 1);
  return out.sort((a, b) => a.rank - b.rank || (a.skill < b.skill ? -1 : 1)).slice(0, max);
}
// how sure the verdict is: 'đã chắc' = decided with margin (CI entirely above +4, entirely below +1, or half-width <= 2 pp), 'tạm' = the CI still crosses a threshold but is
// narrow enough to lean on, 'chưa đủ dữ liệu' = no verdict or a CI wider than +-6 pp
function confidenceOf(ci, verdict, th = THRESHOLDS) {
  if (!ci || verdict === VERDICTS.NA) return 'chưa đủ dữ liệu';
  if (earlyStopReason(ci, th)) return 'đã chắc';
  return (ci[1] - ci[0]) / 2 > 0.06 ? 'chưa đủ dữ liệu' : 'tạm';
}
// paired CI decided with margin (stage 2 early stop): entirely above the too-strong mark, entirely below the weak mark, or narrower than +-2 pp → reason | null
function earlyStopReason(ci, th = THRESHOLDS) {
  if (!ci) return null;
  if (ci[0] >= th.tooStrong) return `CI above +${th.tooStrong * 100} pp`;
  if (ci[1] <= th.weakUpper) return `CI below +${th.weakUpper * 100} pp`;
  if ((ci[1] - ci[0]) / 2 <= th.stopHalfWidth) return `half-width <= ${th.stopHalfWidth * 100} pp`;
  return null;
}
const fmtCi = c => `[${(c[0] * 100).toFixed(1)}, ${(c[1] * 100).toFixed(1)}] pp`;

// ── paired counterfactual ──
// pairs: pair lines of balance/campaign.js { on: { w, wt, ph, r, bk }, off: {...}, f (focal seat), n, tm }
function pairedOf(pairs) {
  const ok = pairs.filter(p => p.on.ph === 'over' && p.off.ph === 'over');
  const won = (p, side) => (Array.isArray(p.tm) ? Number.isInteger(p[side].wt) && p.tm[p.f] === p[side].wt : p[side].w === p.f);
  const off = ok.map(p => +won(p, 'off')), on = ok.map(p => +won(p, 'on'));
  const r = pairedRate(off, on, Z95);
  const key = (p, side) => (Array.isArray(p.tm) ? 't' + p[side].wt : 's' + p[side].w);
  const changed = ok.filter(p => key(p, 'on') !== key(p, 'off')).length;
  // victims: the seats that are not the focal seat (Team Mode: not its team), their bankruptcy rate and win rate on and off
  const foes = p => { const a = []; for (let s = 0; s < p.n; s++) if (s !== p.f && !(Array.isArray(p.tm) && p.tm[s] === p.tm[p.f])) a.push(s); return a; };
  let bkOn = 0, bkOff = 0, nFoe = 0, wOn = 0, wOff = 0;
  const haveBk = ok.length > 0 && ok.every(p => p.on.bk && p.off.bk);
  for (const p of (haveBk ? ok : [])) for (const s of foes(p)) { nFoe++; bkOn += p.on.bk[s] ? 1 : 0; bkOff += p.off.bk[s] ? 1 : 0; wOn += seatWonPair(p, 'on', s) ? 1 : 0; wOff += seatWonPair(p, 'off', s) ? 1 : 0; }
  let use = 0, usedGames = 0, uses = 0;
  for (const p of ok) { uses++; const u = p.uOn || [0, 0]; use += u[0] + u[1]; if (u[0] + u[1] > 0) usedGames++; }
  const half = r.n ? Z95 * Math.sqrt(Math.max(r.onlyA + r.onlyB - (r.onlyA - r.onlyB) ** 2 / r.n, 0)) / r.n : null;
  return { n: ok.length, played: pairs.length, lift: r.diff, ci: r.ci, p: r.p, rateOn: r.rateB, rateOff: r.rateA, onlyOn: r.onlyB, onlyOff: r.onlyA, se: half === null ? null : half / Z95,
    winnerChange: ok.length ? changed / ok.length : null, victimBankruptcyDelta: nFoe ? (bkOn - bkOff) / nFoe : null, victimWinDelta: nFoe ? (wOn - wOff) / nFoe : null,
    usePerGame: uses ? use / uses : null, usedShare: uses ? usedGames / uses : null };
}
const seatWonPair = (p, side, s) => (Array.isArray(p.tm) ? Number.isInteger(p[side].wt) && p.tm[s] === p[side].wt : p[side].w === s);

// ── the 'balanced' criterion ──
// rows: [{ id, lift, ci, verdict }] of the skills (or of the characters) of one board. Only measurable rows count. Offender = point lift more than 3 pp from the mean of the
// measured rows, or a CI that lies entirely above mean + 4 pp or entirely below mean - 1 pp. Target: standard deviation of the lifts <= 2.5 pp (it includes sampling noise).
const BALANCE = { band: 0.03, hi: 0.04, lo: -0.01, sd: 0.025 };
function balanceOf(rows, th = BALANCE) {
  const ms = rows.filter(r => r.lift !== null && r.lift !== undefined && r.ci && r.verdict !== VERDICTS.NA), n = ms.length;
  if (n < 3) return { n, mean: null, sd: null, offenders: [], ok: null, note: 'not enough measurable rows' };
  const mean = ms.reduce((a, r) => a + r.lift, 0) / n, sd = Math.sqrt(ms.reduce((a, r) => a + (r.lift - mean) ** 2, 0) / (n - 1)), off = [];
  for (const r of ms) {
    const d = r.lift - mean, why = [];
    if (Math.abs(d) > th.band) why.push(`${d >= 0 ? '+' : ''}${(100 * d).toFixed(1)} pp from the mean`);
    if (r.ci[0] - mean > th.hi) why.push(`CI lower bound above +${100 * th.hi} pp`);
    if (r.ci[1] - mean < th.lo) why.push(`CI upper bound below ${100 * th.lo} pp`);
    if (why.length) off.push({ id: r.id, lift: r.lift, why: why.join('; ') });
  }
  return { n, mean, sd, offenders: off, ok: off.length === 0 && sd <= th.sd };
}

// ── levers ──
// up: +1 = a larger value makes the skill stronger, -1 = a larger value makes it weaker. rel: relative step; abs: absolute step
const LEVERS = {
  hoancot: [{ p: 'sellRate', up: 1, rel: 0.1 }], bequan: [{ p: 'rechargeRounds', up: -1, abs: 2 }, { p: 'turns', up: 1, abs: 1 }], kimdan: [{ p: 'refundRate', up: 1, rel: 0.25 }],
  nguctrung: [{ p: 'rechargeRounds', up: -1, abs: 2 }], nhatban: [{ p: 'rate', up: 1, rel: 0.25 }], mailo: [{ p: 'tollRate', up: 1, rel: 0.25 }], thienhang: [{ p: 'bonusRate', up: 1, rel: 0.25 }],
  hoathach: [{ p: 'amountV0', up: 1, rel: 0.25 }, { p: 'rechargeRounds', up: -1, abs: 2 }], sucdia: [{ p: 'rechargeRounds', up: -1, abs: 2 }], thoikhong: [{ p: 'rechargeRounds', up: -1, abs: 1 }],
  thienco: [{ p: 'rechargeRounds', up: -1, abs: 2 }], dihinh: [{ p: 'rechargeRounds', up: -1, abs: 2 }], phongtoa: [{ p: 'rechargeRounds', up: -1, abs: 2 }, { p: 'turns', up: 1, abs: 1 }],
  dieuthu: [{ p: 'rechargeRounds', up: -1, abs: 2 }], tauhoa: [{ p: 'rentMult', up: 1, abs: 0.1 }], tietlo: [{ p: 'cutRate', up: 1, rel: 0.25 }], diavong: [{ p: 'chance', up: 1, rel: 0.25 }, { p: 'rechargeRounds', up: -1, abs: 2 }],
  dinhthan: [{ p: 'rechargeRounds', up: -1, abs: 2 }], phongan: [{ p: 'maxRounds', up: 1, abs: 1 }, { p: 'rechargeRounds', up: -1, abs: 2 }], cankhon: [{ p: 'rechargeRounds', up: -1, abs: 2 }],
  cuucung: [{ p: 'rentUp', up: 1, rel: 0.25 }], tamlinh: [{ p: 'shareRate', up: 1, rel: 0.25 }], songlong: [{ p: 'rechargeRounds', up: -1, abs: 2 }], dongsinh: [{ p: 'capV0', up: 1, rel: 0.25 }, { p: 'passRate', up: 1, rel: 0.1 }],
  tamhuu: [{ p: 'rechargeRounds', up: -1, abs: 2 }], hoanno: [{ p: 'rounds', up: 1, abs: 1 }, { p: 'rechargeRounds', up: -1, abs: 2 }],
};
// suggestion text for a skill with the given verdict: weaken the strong ones, strengthen the weak ones; null when the verdict needs no change
function leverFor(registry, id, verdict) {
  const dir = verdict === VERDICTS.STRONG2 || verdict === VERDICTS.STRONG ? -1 : verdict === VERDICTS.WEAK || verdict === VERDICTS.HARM ? 1 : 0;
  if (!dir) return null;
  const d = registry.byId[id]; if (!d) return null;
  const defs = LEVERS[id] || (d.params.rechargeRounds !== undefined ? [{ p: 'rechargeRounds', up: -1, abs: 2 }] : []);
  const out = [];
  for (const L of defs) {
    if (d.params[L.p] === undefined) continue;
    const v = d.params[L.p], rg = (d.ranges || {})[L.p] || {}, sign = dir * L.up; // +1: raise the value
    let nv = L.abs !== undefined ? v + sign * L.abs : v * (1 + sign * L.rel);
    if (rg.int) nv = Math.round(nv); else nv = Math.round(nv * 1000) / 1000;
    if (rg.min !== undefined) nv = Math.max(rg.min, nv); if (rg.max !== undefined) nv = Math.min(rg.max, nv);
    if (nv !== v) out.push(`${L.p} ${v} → ${nv}`);
  }
  return out.length ? (dir < 0 ? 'làm yếu: ' : 'làm mạnh: ') + out.join('; ') : null;
}

module.exports = { BALANCE, balanceOf, confidenceOf, earlyStopReason, regress, verdictOf, selectEdge, pairedOf, usageOf, leverFor, olsCluster, contrast, invert, seatWon, fairOf, finished, VERDICTS, THRESHOLDS, LEVERS, Z95 };
