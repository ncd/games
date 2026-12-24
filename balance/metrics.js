// Balance Lab metrics: pure functions that turn the game records of a run (games.jsonl lines) into numbers and anomaly flags.
//
//   computeMetrics(records, { roster, thresholds }) → metrics   (no I/O; the same records always give the same metrics)
//     roster = all character ids (so a character that never appeared is listed), thresholds = override of THRESHOLDS
//   findAnomalies(metrics, thresholds = THRESHOLDS) → [{ kind, severity, subject, message, ... }]   (computeMetrics calls it; metrics.anomalies)
//   wilson(k, n, z = CI_Z) → [low, high]   Wilson score interval of a rate
//
// What counts: win rates, bankruptcies per seat / character and game length use the games that finished (phase 'over',
// including those that ended by the round limit); game counts, win-how and step frequencies use every record.
// Fair share of a seat or character = the mean of 1/players over the games it was seated in (so mixed table sizes and
// characters drawn at random need no special case). Records written before a field existed (e.g. `out`) are still read.
'use strict';

const CI_Z = 1.96; // 95% confidence interval of every rate / mean shown in a report

// Anomaly thresholds: the only place to tune what the report flags.
const THRESHOLDS = {
  // A character / seat win rate is flagged when its Wilson interval at this z excludes the fair share. 2.576 = 99%: a
  // report compares 32 characters at once, 95% would flag about one innocent character per run.
  z: 2.576,
  minGames: 30,            // rows with fewer finished games than this are never flagged
  neverWinExpected: 5,     // a character with 0 wins is flagged when it was expected to win at least this many games
  roundLimitShare: 0.5,    // more than this share of the finished games ending by the round limit ("rich") is flagged
  shortRounds: 4,          // a game that ends within this many rounds is "short"
  fenceK: 3,               // Tukey fences on the round count: below Q1 - k*IQR is short, above Q3 + k*IQR is long
  oddGameShare: 0.02,      // short / long games are only a warning when they are more than this share of the games
  listMax: 10,             // game indices listed in one anomaly
};

// ── statistics ──
// Wilson score interval of k successes in n trials. n = 0 → [0, 1]
function wilson(k, n, z = CI_Z) {
  if (!(n > 0)) return [0, 1];
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
// q-quantile (0..1) of an ascending array, linear interpolation between neighbours (null when empty)
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const x = (sorted.length - 1) * q, lo = Math.floor(x), hi = Math.ceil(x);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (x - lo);
}
// n, mean, sd, 95% interval of the mean (normal approximation), min, p10, q1, median, q3, p90, max
function summarize(values) {
  const n = values.length;
  if (!n) return { n: 0, mean: null, sd: null, ci: null, min: null, p10: null, q1: null, median: null, q3: null, p90: null, max: null };
  const v = values.slice().sort((a, b) => a - b), mean = v.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (n - 1)) : 0, h = CI_Z * sd / Math.sqrt(n);
  return { n, mean, sd, ci: [mean - h, mean + h], min: v[0], p10: quantile(v, 0.1), q1: quantile(v, 0.25), median: quantile(v, 0.5), q3: quantile(v, 0.75), p90: quantile(v, 0.9), max: v[n - 1] };
}

// ── records ──
const isFinished = r => r.phase === 'over';
const playersOf = r => r.players || (r.chars ? r.chars.filter(Boolean).length : 0);
const hasWinner = r => isFinished(r) && Number.isInteger(r.winner) && r.chars && r.chars[r.winner];
// Team Mode records (opts.mode 'team') carry `teams` (team of each seat), `winTeam` and `teamWorth`; a seat then wins when its team wins, and its
// fair share is 1 / teams (not 1 / players)
const isTeam = r => Array.isArray(r.teams);
const teamsOf = r => new Set(r.teams.filter(t => Number.isInteger(t))).size;
const fairOf = r => (isTeam(r) ? 1 / teamsOf(r) : 1 / playersOf(r));

// Win / bankruptcy tally of one group (a seat position or a character)
const tally = () => ({ games: 0, wins: 0, fair: 0, bankruptGames: 0, bankrupt: 0 });
function addSeat(t, r, seat, won) {
  t.games++; t.fair += fairOf(r); if (won) t.wins++;
  if (r.out) { t.bankruptGames++; if (r.out[seat]) t.bankrupt++; } // `out` is missing in records of older runs
}
function row(t, extra) {
  const rate = t.games ? t.wins / t.games : null, fair = t.games ? t.fair / t.games : null;
  return Object.assign(extra, {
    games: t.games, wins: t.wins, rate, ci: t.games ? wilson(t.wins, t.games) : null, fair, diff: rate === null ? null : rate - fair, expectedWins: t.fair,
    bankrupt: t.bankrupt, bankruptRate: t.bankruptGames ? t.bankrupt / t.bankruptGames : null,
  });
}

function computeMetrics(records, { roster = null, thresholds = THRESHOLDS } = {}) {
  const recs = records.slice().sort((a, b) => a.index - b.index), fin = recs.filter(isFinished);
  const m = { games: recs.length, finished: fin.length, unfinished: recs.length - fin.length };
  m.unfinishedGames = recs.filter(r => !isFinished(r)).map(r => r.index);
  m.roundLimit = fin.filter(r => r.how === 'rich').length; // games that went the full length: the winner is the richest player
  m.decided = fin.length - m.roundLimit;                   // games decided before the limit (monopoly, last player standing)

  // win-how distribution (every record; a game that never finished counts as 'unfinished')
  const how = {};
  for (const r of recs) { const k = isFinished(r) ? (r.how || 'unknown') : 'unfinished'; (how[k] = how[k] || []).push(r); }
  m.winHow = Object.keys(how).sort((a, b) => how[b].length - how[a].length || (a < b ? -1 : 1)).map(k => ({
    how: k, games: how[k].length, share: how[k].length / recs.length, roundsMean: summarize(how[k].map(r => r.round)).mean }));

  // game length (finished games). Games ended by the round limit have round = maxRound + 1.
  m.length = { rounds: summarize(fin.map(r => r.round)), turns: summarize(fin.map(r => r.turns)) };
  // unusually short / long games: at most shortRounds rounds, or outside the Tukey fences of the round count
  const rq = m.length.rounds, iqr = rq.n ? rq.q3 - rq.q1 : 0, th = thresholds;
  const low = rq.n ? rq.q1 - th.fenceK * iqr : null, high = rq.n ? rq.q3 + th.fenceK * iqr : null;
  m.oddGames = { lowFence: low, highFence: high,
    short: fin.filter(r => r.round <= th.shortRounds || r.round < low).map(r => r.index), long: fin.filter(r => r.round > high).map(r => r.index) };
  const sizes = [...new Set(recs.map(playersOf))].sort((a, b) => a - b);
  m.byPlayers = sizes.map(n => {
    const g = fin.filter(r => playersOf(r) === n);
    return { players: n, games: g.length, roundsMean: summarize(g.map(r => r.round)).mean, turnsMean: summarize(g.map(r => r.turns)).mean,
      roundLimitShare: g.length ? g.filter(r => r.how === 'rich').length / g.length : null };
  });

  // win rate and bankruptcies per seat position and per character, and the seat rates for each table size
  const seats = new Map(), chars = new Map(), seatBySize = new Map();
  for (const r of fin) {
    if (!r.chars) continue;
    r.chars.forEach((c, s) => {
      if (!c) return;
      const won = isTeam(r) ? Number.isInteger(r.winTeam) && r.teams[s] === r.winTeam : hasWinner(r) && r.winner === s, n = playersOf(r);
      for (const [map, key] of [[seats, s], [chars, c], [seatBySize, n * 100 + s]]) { if (!map.has(key)) map.set(key, tally()); addSeat(map.get(key), r, s, won); }
    });
  }
  m.bySeat = [...seats.keys()].sort((a, b) => a - b).map(s => row(seats.get(s), { seat: s }));
  m.seatByPlayers = [...seatBySize.keys()].sort((a, b) => a - b).map(k => row(seatBySize.get(k), { players: Math.floor(k / 100), seat: k % 100 }));
  const ids = new Set([...chars.keys(), ...(roster || [])]);
  m.byChar = [...ids].map(c => row(chars.get(c) || tally(), { char: c }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || (a.char < b.char ? -1 : 1));
  m.noWinner = fin.filter(r => !hasWinner(r)).length;
  m.team = teamMetrics(fin);

  // bankruptcies per game (step counts: one `bankrupt` step each)
  const bk = recs.filter(r => r.steps).map(r => r.steps.bankrupt || 0), dist = {};
  for (const b of bk) dist[b] = (dist[b] || 0) + 1;
  m.bankruptcy = { games: bk.length, perGame: bk.length ? bk.reduce((s, x) => s + x, 0) / bk.length : null,
    share: bk.length ? bk.filter(b => b > 0).length / bk.length : null,
    distribution: Object.keys(dist).map(Number).sort((a, b) => a - b).map(k => ({ bankruptcies: k, games: dist[k], share: dist[k] / bk.length })) };

  // step kinds: total, mean per game and per turn (dice step), over every record
  const tot = {}; let turns = 0, withSteps = 0;
  for (const r of recs) { if (!r.steps) continue; withSteps++; turns += r.turns || 0; for (const k of Object.keys(r.steps)) tot[k] = (tot[k] || 0) + r.steps[k]; }
  m.steps = Object.keys(tot).sort((a, b) => tot[b] - tot[a] || (a < b ? -1 : 1)).map(k => ({ kind: k, total: tot[k], perGame: tot[k] / withSteps, perTurn: turns ? tot[k] / turns : null }));

  const sk = skillMetrics(recs);
  if (sk) m.skills = sk; // only when the records carry skill telemetry (a run with skills on); no key otherwise
  m.anomalies = findAnomalies(m, thresholds);
  return m;
}

// ── optional skills (B0; records of a run with opts.skills carry `skills: { picks, stats }`, null when none does) ──
// per skill id: seats that picked it, finished games those seats played and won (a seat wins when it is the winner or, in Team Mode, on the winning team), and the
// telemetry totals (use / trigger / blocked / wasted: events and the money or squares they moved)
function skillMetrics(recs) {
  const g = recs.filter(r => r.skills && r.skills.picks);
  if (!g.length) return null;
  const rows = new Map();
  const row = id => rows.get(id) || (rows.set(id, { id, picked: 0, games: 0, wins: 0, use: 0, trigger: 0, blocked: 0, wasted: 0, value: 0 }), rows.get(id));
  for (const r of g) {
    const done = isFinished(r), won = s => (isTeam(r) ? Number.isInteger(r.winTeam) && r.teams[s] === r.winTeam : r.winner === s);
    r.skills.picks.forEach((ids, s) => { for (const id of ids || []) { const e = row(id); e.picked++; if (done) { e.games++; if (won(s)) e.wins++; } } });
    for (const per of Object.values(r.skills.stats || {})) for (const [id, kinds] of Object.entries(per)) { const e = row(id); for (const [k, c] of Object.entries(kinds)) { if (k in e) e[k] += c.n; e.value += c.value; } }
  }
  return { games: g.length, rows: [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

// ── Team Mode (finished team games only; null when the records have none) ──
// byTeam: win rate of each team number (team 0 plays first, so this is the turn-order bias) for each table size, fair share 1 / teams;
// byPlayers: per table size the games, round-limit share and mean margin of the winning team's worth over the best other team at the round limit;
// the winning seat of the engine is not used (at the round limit it is the first member of the best team, not a measure of anything)
function teamMetrics(fin) {
  const g = fin.filter(isTeam);
  if (!g.length) return null;
  const by = new Map(), sizes = new Map();
  for (const r of g) {
    const n = playersOf(r), nt = teamsOf(r), size = sizes.get(n) || { players: n, teams: nt, games: 0, rich: 0, margin: [] };
    sizes.set(n, size); size.games++;
    if (r.how === 'rich') { size.rich++; const w = r.teamWorth || []; if (Number.isInteger(r.winTeam) && w.length > 1) size.margin.push(w[r.winTeam] - Math.max(...w.filter((x, t) => t !== r.winTeam && x !== undefined))); }
    for (let t = 0; t < nt; t++) {
      const key = n * 100 + t, e = by.get(key) || { players: n, team: t, games: 0, wins: 0, fair: 0, outGames: 0, bothOut: 0 };
      by.set(key, e); e.games++; e.fair += 1 / nt; if (r.winTeam === t) e.wins++;
      if (r.out) { e.outGames++; if (r.teams.every((x, s) => x !== t || r.out[s])) e.bothOut++; }
    }
  }
  const rows = [...by.keys()].sort((a, b) => a - b).map(k => {
    const e = by.get(k), rate = e.wins / e.games, fair = e.fair / e.games;
    return { players: e.players, team: e.team, games: e.games, wins: e.wins, rate, ci: wilson(e.wins, e.games), fair, diff: rate - fair, expectedWins: e.fair, teamOut: e.bothOut, teamOutRate: e.outGames ? e.bothOut / e.outGames : null };
  });
  return {
    games: g.length,
    byTeam: rows,
    byPlayers: [...sizes.keys()].sort((a, b) => a - b).map(n => { const x = sizes.get(n); return { players: x.players, teams: x.teams, games: x.games, roundLimitShare: x.rich / x.games, marginMean: summarize(x.margin).mean }; }),
  };
}

// ── anomalies ──
function findAnomalies(m, th = THRESHOLDS) {
  const out = [], pct = x => (100 * x).toFixed(1) + '%';
  const add = (kind, severity, subject, message, extra) => out.push(Object.assign({ kind, severity, subject, message }, extra));
  const fin = m.finished;

  if (m.unfinished) add('unfinished', 'warn', 'games', `${m.unfinished} game(s) never finished (event limit reached): index ${m.unfinishedGames.slice(0, th.listMax).join(', ')}${m.unfinishedGames.length > th.listMax ? ', ...' : ''}`, { games: m.unfinishedGames.slice(0, th.listMax), count: m.unfinished });
  if (m.noWinner) add('no-winner', 'warn', 'games', `${m.noWinner} finished game(s) have no winner seat`, { count: m.noWinner });
  if (fin && m.roundLimit / fin > th.roundLimitShare) add('round-limit', 'warn', 'games', `${pct(m.roundLimit / fin)} of the finished games ran to the round limit (more than ${pct(th.roundLimitShare)}): games are rarely decided`, { share: m.roundLimit / fin });

  // win rates whose interval excludes the fair share, characters that never win
  for (const [type, rows, name] of [['seat', m.bySeat, r => 'seat ' + r.seat], ['char', m.byChar, r => r.char]]) {
    for (const r of rows) {
      if (r.games < th.minGames) continue;
      if (type === 'char' && r.wins === 0 && r.expectedWins >= th.neverWinExpected) { add('char-never-wins', 'warn', name(r), `${name(r)} never won in ${r.games} games (expected about ${r.expectedWins.toFixed(1)} wins)`, { games: r.games, expectedWins: r.expectedWins }); continue; }
      const [lo, hi] = wilson(r.wins, r.games, th.z), hiSide = lo > r.fair, loSide = hi < r.fair;
      if (hiSide || loSide) add(`${type}-win-${hiSide ? 'high' : 'low'}`, 'warn', name(r), `${name(r)} wins ${pct(r.rate)} (${r.wins}/${r.games}), CI [${pct(lo)}, ${pct(hi)}] excludes the fair share ${pct(r.fair)}`, { rate: r.rate, ci: [lo, hi], fair: r.fair, games: r.games, wins: r.wins });
    }
  }
  // Team Mode: a team number (turn order) whose win rate excludes the fair share 1 / teams, per table size
  if (m.team) for (const r of m.team.byTeam) {
    if (r.games < th.minGames) continue;
    const [lo, hi] = wilson(r.wins, r.games, th.z), hiSide = lo > r.fair, loSide = hi < r.fair, who = `team ${r.team} of ${r.players} players`;
    if (hiSide || loSide) add(`team-win-${hiSide ? 'high' : 'low'}`, 'warn', who, `${who} wins ${pct(r.rate)} (${r.wins}/${r.games}), CI [${pct(lo)}, ${pct(hi)}] excludes the fair share ${pct(r.fair)}`, { rate: r.rate, ci: [lo, hi], fair: r.fair, games: r.games, wins: r.wins });
  }
  if (fin >= th.minGames) for (const r of m.byChar) if (r.games === 0) add('char-never-seen', 'info', r.char, `${r.char} was never seated in the ${fin} finished games`, {});

  // unusually short / long games (rounds)
  if (fin >= th.minGames) {
    const o = m.oddGames, list = a => a.slice(0, th.listMax).join(', ') + (a.length > th.listMax ? ', ...' : '');
    if (o.short.length) add('short-games', o.short.length / fin > th.oddGameShare ? 'warn' : 'info', 'games', `${o.short.length} short game(s) (<= ${th.shortRounds} rounds or < ${o.lowFence.toFixed(1)}): index ${list(o.short)}`, { count: o.short.length, games: o.short.slice(0, th.listMax) });
    if (o.long.length) add('long-games', o.long.length / fin > th.oddGameShare ? 'warn' : 'info', 'games', `${o.long.length} long game(s) (> ${o.highFence.toFixed(1)} rounds): index ${list(o.long)}`, { count: o.long.length, games: o.long.slice(0, th.listMax) });
  }
  return out;
}

module.exports = { computeMetrics, findAnomalies, wilson, quantile, summarize, isFinished, hasWinner, isTeam, fairOf, playersOf, THRESHOLDS, CI_Z };
