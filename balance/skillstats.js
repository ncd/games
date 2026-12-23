// Balance Lab, skill and character-ability statistics (roadmap B1). Pure functions: no I/O, the same records always give the same tables.
//
//   abilityEvents(steps, G)            → [{ seat, char, kind, value }]   events of the character abilities found in the steps of one commit
//   buildSkillTables(base, lift, opts) → { skills, lift, abilities, abilityKinds, combos, summary, anomalies, thresholds }
//     base  game records of balance/skillreport.js (the shape of games.jsonl, with `skills: { picks, stats }` and `abil`)
//     lift  records of the same games played again with one skill of one seat switched off ({ index, skill, seat, seed, players, chars, ... })
//     opts  { registry: T.SKILLS, wired: [ids], roster: [char ids], names, thresholds }
//   wilson / invNorm / bonferroniZ, THRESHOLDS
//
// What is measured (definitions the report repeats):
//   win rate of a skill = wins of the seats that picked it over the finished games they played, against the fair share of those seats (mean of 1 / players,
//     or 1 / teams in Team Mode), Wilson interval. It is NOT a causal effect: the seat also has a character, a second skill and a position at the table.
//   lift of a skill = paired win-rate difference (skill on - skill off) of one seat over the SAME games (same seed, table size, characters, picks, bots); the only
//     difference is that the skill is removed from that seat after the game is set up. Newcombe paired interval, exact McNemar p (balance/compare.js).
//   pairs / trios = what one seat holds: its two picks (pair), its character with one pick (pair) and its character with both picks (trio). Rows need
//     `minCombo` finished games; every row tested (the three families together) is corrected with Bonferroni, and a flag is only 'info' (a hint to look at, not a finding).
'use strict';
const { wilson, isFinished, CI_Z } = require('./metrics.js');
const { pairedRate } = require('./compare.js');

// Flag thresholds: the only place to tune what the skill report marks.
const THRESHOLDS = {
  z: 2.576,          // intervals of the per-skill / per-character rows (25 skills, 32 characters at once): 99%, as in metrics.js and compare.js
  minPicks: 30,      // a skill / character row with fewer finished games is never flagged
  minPairs: 30,      // a lift row with fewer paired finished games is never flagged
  minCombo: 30,      // a pair / trio row with fewer finished games is never flagged and not tested
  comboAlpha: 0.05,  // family-wise error rate of the pair / trio rows (Bonferroni over the rows with enough games)
  comboListMin: 5,   // pair / trio rows with fewer finished games are counted, not listed
  topCombos: 12,     // rows of each combination table shown in the Markdown report
  listMax: 10,
};

// ── statistics ──
// inverse of the standard normal CDF (Acklam's rational approximation, relative error < 1.2e-9)
function invNorm(p) {
  if (!(p > 0 && p < 1)) throw new Error('invNorm: p must be in (0, 1)');
  const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// z of a two-sided interval when m intervals are looked at together and the family-wise error rate is alpha (Bonferroni: each interval at alpha / m)
const bonferroniZ = (alpha, m) => invNorm(1 - alpha / (2 * Math.max(1, m)));

// ── records ──
const isTeam = r => Array.isArray(r.teams);
const teamsOf = r => new Set(r.teams.filter(t => Number.isInteger(t))).size;
const playersOf = r => r.players || (r.chars ? r.chars.filter(Boolean).length : 0);
const fairOf = r => (isTeam(r) ? 1 / teamsOf(r) : 1 / playersOf(r));
// did seat s win game r (a finished game; Team Mode: its team won)
const seatWon = (r, s) => (isTeam(r) ? Number.isInteger(r.winTeam) && r.teams[s] === r.winTeam : r.winner === s);
const none = () => ({ games: 0, wins: 0, fair: 0 });
// rate row of a tally: win rate with the 95% Wilson interval, the fair share, and whether the interval at th.z excludes the fair share
function rateOf(t, th) {
  const rate = t.games ? t.wins / t.games : null, fair = t.games ? t.fair / t.games : null;
  const ci = t.games ? wilson(t.wins, t.games) : null, wide = t.games ? wilson(t.wins, t.games, th.z) : null;
  const side = wide && t.games >= th.minPicks ? (wide[0] > fair ? 'high' : wide[1] < fair ? 'low' : null) : null;
  return { games: t.games, wins: t.wins, rate, ci, fair, diff: rate === null ? null : rate - fair, expectedWins: t.fair, ciWide: wide, side };
}

// ── character abilities: the steps that show one (every step names the seat that used the ability) ──
// rule = { char, kind (name of the event), k (step kind), when (step filter), seat (seat of the user), value (what the user gained: money, or squares), unit }
// The 8 characters in NO_EVENT have no event, so their row has a win rate only. 27 rules, 27 event kinds, 24 characters.
// unit '-': the event is counted, the engine gives no value for it
const R = (char, kind, k, extra) => Object.assign({ char, kind, k, seat: st => st.s, value: () => 0, unit: extra && extra.value ? 'money' : '-' }, extra);
const ABILITIES = [
  R('racer', 'boost', 'boost', { value: st => st.n / 2, unit: 'squares' }),
  R('dancer', 'reverse', 'reverse'),
  R('monkey', 'double-pay', 'bonus', { value: st => st.amt }),
  R('robber', 'rob', 'rob', { when: st => !st.robin, value: st => st.amt }),
  R('robin', 'rob', 'rob', { when: st => !!st.robin, value: st => st.amt }),
  R('landlord', 'home-pay', 'homePay', { value: st => st.amt }),
  R('gambler', 'rent-x2', 'rentX2'),
  R('charmer', 'free-rent', 'charmFree', { value: st => st.amt }),
  R('wizard', 'plague', 'plague', { when: st => !!st.wiz }),
  R('hacker', 'hack', 'hack'),
  R('avenger', 'destroy', 'destroy', { when: st => !!st.rev }),
  R('avenger', 'revenge', 'pay', { when: st => st.why === 'revenge', seat: st => st.to, value: st => st.amt }),
  R('insurer', 'premium', 'premium', { value: st => st.amt }),
  R('insurer', 'rescue', 'insure', { value: st => st.cover }),
  R('collector', 'collect', 'collect', { value: st => st.amt }),
  R('police', 'arrest', 'arrest'),
  R('journalist', 'news', 'news', { value: st => st.amt }),
  R('journalist', 'scoop', 'scoop', { value: st => st.amt }),
  R('cashier', 'tax-cut', 'taxCut', { value: st => st.amt }),
  R('lawyer', 'fine', 'lawyer', { value: st => st.amt }),
  R('architect', 'pull', 'pull', { value: st => st.amt }),
  R('pilot', 'fly-ticket', 'flyTicket'),
  R('spy', 'spy-draw', 'spyDraw'),
  R('investor', 'free-level', 'build', { when: st => !!st.free && !st.card }),
  R('phoenix', 'burning', 'phoenix'),
  R('banker', 'interest', 'interest', { when: st => !st.ev, value: st => st.amt }),
  R('detective', 'tax-free', 'taxFree', { when: st => !st.ev }),
];
// characters with no event: salary / price / rent / start-cash modifiers leave no step; partier only sets G.party, and the step it causes (festJump) is shared with other sources
const NO_EVENT = { mc: 'always-on modifier', boss: 'always-on modifier', fairy: 'always-on modifier', tourist: 'always-on modifier', rich: 'always-on modifier', diva: 'always-on modifier', chef: 'always-on modifier', partier: 'no step of its own' };
const PASSIVE_ABILITIES = Object.keys(NO_EVENT);
const BY_STEP = {};
for (const a of ABILITIES) (BY_STEP[a.k] = BY_STEP[a.k] || []).push(a);

// the events of the character abilities in the steps of one commit; G tells which character each seat plays (an event counts only for the character it belongs to)
function abilityEvents(steps, G) {
  const out = [];
  for (const st of steps || []) {
    const rules = BY_STEP[st.k];
    if (!rules) continue;
    for (const a of rules) {
      if (a.when && !a.when(st)) continue;
      const seat = a.seat(st);
      if (!Number.isInteger(seat) || !G.pl[seat] || G.pl[seat].char !== a.char) continue;
      const value = a.value(st);
      out.push({ seat, char: a.char, kind: a.kind, value: Number.isFinite(value) ? value : 0 });
    }
  }
  return out;
}

// ── optional skills ──
// per skill of the registry: pick count, finished games and wins of the seats that picked it, telemetry, and how often it did anything
function skillRows(recs, { registry, wired, pool, th }) {
  const rows = new Map(), W = new Set(wired || []), P = pool ? new Set(pool) : null;
  const row = id => {
    if (!rows.has(id)) rows.set(id, { id, tally: none(), picked: 0, active: 0, use: 0, trigger: 0, blocked: 0, wasted: 0, useValue: 0, triggerValue: 0, pickedFin: 0 });
    return rows.get(id);
  };
  for (const id of registry.ids) row(id);
  for (const r of recs) {
    if (!r.skills || !r.skills.picks) continue;
    const fin = isFinished(r);
    // telemetry counts every event of the skill, wherever it landed (a mirrored mark pays its cut to the mirror's owner, a team shield protects the mate)
    for (const per of Object.values(r.skills.stats || {})) for (const [id, kinds] of Object.entries(per)) {
      const e = row(id);
      for (const k of ['use', 'trigger', 'blocked', 'wasted']) if (kinds[k]) e[k] += kinds[k].n;
      if (kinds.use) e.useValue += kinds.use.value;
      if (kinds.trigger) e.triggerValue += kinds.trigger.value;
    }
    r.skills.picks.forEach((ids, s) => {
      for (const id of ids || []) {
        const e = row(id), st = ((r.skills.stats || {})[s] || {})[id] || {};
        e.picked++;
        if (fin) { e.tally.games++; e.tally.fair += fairOf(r); if (seatWon(r, s)) e.tally.wins++; }
        if ((st.use && st.use.n) || (st.trigger && st.trigger.n)) e.active++;
      }
    });
  }
  return [...rows.values()].map(e => {
    const d = registry.byId[e.id];
    return Object.assign({ id: e.id, name: d ? d.nameVi : e.id, kind: d ? d.kind : null, wired: W.has(e.id), inPool: P ? P.has(e.id) : W.has(e.id), picked: e.picked, active: e.active,
      activeShare: e.picked ? e.active / e.picked : null, use: e.use, trigger: e.trigger, blocked: e.blocked, wasted: e.wasted,
      usePerPick: e.picked ? e.use / e.picked : null, triggerPerPick: e.picked ? e.trigger / e.picked : null,
      useValue: e.useValue, triggerValue: e.triggerValue, valuePerUse: e.use ? e.useValue / e.use : null, valuePerTrigger: e.trigger ? e.triggerValue / e.trigger : null },
    rateOf(e.tally, th));
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
}

// paired lift of each skill: lift = [{ index, skill, seat, ... }] against the base records of the same games. A game that did not finish on both sides is left out.
// Throws when a pair is not the same game (seed, table size, characters), so a wrong pairing never gives a number.
function liftRows(base, lift, { th, ids }) {
  const byIndex = new Map(base.map(r => [r.index, r])), by = new Map();
  for (const l of lift) { if (!by.has(l.skill)) by.set(l.skill, []); by.get(l.skill).push(l); }
  const rows = [];
  for (const id of ids) {
    const ls = (by.get(id) || []).slice().sort((a, b) => a.index - b.index);
    const bad = [];
    for (const l of ls) {
      const b = byIndex.get(l.index);
      if (!b) { bad.push(`game ${l.index} is not in the base run`); continue; }
      for (const f of ['seed', 'players', 'chars']) if (JSON.stringify(b[f]) !== JSON.stringify(l[f])) bad.push(`game ${l.index} differs in ${f}`);
      if (!b.skills || !b.skills.picks[l.seat] || !b.skills.picks[l.seat].includes(id)) bad.push(`game ${l.index}: seat ${l.seat} did not pick ${id}`);
      if (JSON.stringify(l.ids) !== JSON.stringify(b.skills && b.skills.picks[l.seat] ? b.skills.picks[l.seat].filter(x => x !== id) : null)) bad.push(`game ${l.index}: the seat should keep exactly its other pick`);
    }
    if (bad.length) throw new Error(`the lift games of ${id} are not paired: ${bad.slice(0, 3).join('; ')}`);
    const both = ls.filter(l => isFinished(l) && isFinished(byIndex.get(l.index)));
    const off = both.map(l => +seatWon(l, l.seat)), on = both.map(l => +seatWon(byIndex.get(l.index), l.seat));
    const p = pairedRate(off, on, CI_Z), w = pairedRate(off, on, th.z);
    const same = both.filter(l => l.hash === byIndex.get(l.index).hash).length;
    const flag = both.length >= th.minPairs && w.ci && (w.ci[0] > 0 ? 'high' : w.ci[1] < 0 ? 'low' : null);
    rows.push({ id, played: ls.length, n: both.length, winsOn: p.winsB, winsOff: p.winsA, onlyOn: p.onlyB, onlyOff: p.onlyA, both: p.both, neither: p.neither,
      rateOn: p.rateB, rateOff: p.rateA, diff: p.diff, ci: p.ci, ciWide: w.ci, p: p.p, identical: same, identicalShare: both.length ? same / both.length : null, leaks: ls.reduce((t, l) => t + (l.leak || 0), 0), side: flag || null });
  }
  return rows;
}

// ── character abilities ──
function abilityRows(recs, { roster, names, th }) {
  const ids = new Set(roster || []), rows = new Map();
  for (const r of recs) for (const c of r.chars || []) if (c) ids.add(c);
  const row = c => {
    if (!rows.has(c)) rows.set(c, { char: c, tally: none(), seatGames: 0, anyGames: 0, kinds: {} });
    return rows.get(c);
  };
  for (const c of ids) row(c);
  for (const r of recs) {
    const fin = isFinished(r);
    (r.chars || []).forEach((c, s) => {
      if (!c) return;
      const e = row(c), ab = (r.abil || {})[s] || {};
      e.seatGames++;
      if (fin) { e.tally.games++; e.tally.fair += fairOf(r); if (seatWon(r, s)) e.tally.wins++; }
      let any = false;
      for (const [k, v] of Object.entries(ab)) { const q = e.kinds[k] || (e.kinds[k] = { n: 0, value: 0, games: 0 }); q.n += v[0]; q.value += v[1]; if (v[0] > 0) { q.games++; any = true; } }
      if (any) e.anyGames++;
    });
  }
  const rules = {}; for (const a of ABILITIES) (rules[a.char] = rules[a.char] || []).push(a);
  const ab = [], kinds = [];
  for (const e of rows.values()) {
    const rs = rules[e.char] || [], events = rs.reduce((t, a) => t + ((e.kinds[a.kind] || {}).n || 0), 0);
    ab.push(Object.assign({ char: e.char, name: (names && names[e.char]) || '', events: rs.length ? 'steps' : NO_EVENT[e.char] ? `none (${NO_EVENT[e.char]})` : 'none', seatGames: e.seatGames,
      eventCount: events, eventsPerGame: e.seatGames ? events / e.seatGames : null, anyShare: e.seatGames ? e.anyGames / e.seatGames : null },
    rateOf(e.tally, th)));
    for (const a of rs) {
      const q = e.kinds[a.kind] || { n: 0, value: 0, games: 0 };
      kinds.push({ char: e.char, kind: a.kind, unit: a.unit, seatGames: e.seatGames, n: q.n, perGame: e.seatGames ? q.n / e.seatGames : null,
        gamesWith: q.games, share: e.seatGames ? q.games / e.seatGames : null, value: q.value, meanValue: q.n ? q.value / q.n : null });
    }
  }
  const order = (a, b) => (b.rate ?? -1) - (a.rate ?? -1) || (a.char < b.char ? -1 : 1);
  return { abilities: ab.sort(order), kinds: kinds.sort((a, b) => (a.char < b.char ? -1 : a.char > b.char ? 1 : a.kind < b.kind ? -1 : 1)) };
}

// ── pairs and trios (what one seat holds) ──
function comboRows(recs, { th }) {
  const tal = { pair: new Map(), 'char-skill': new Map(), trio: new Map() };
  const add = (family, key, members, r, s, fin) => {
    const m = tal[family];
    if (!m.has(key)) m.set(key, { key, members, tally: none(), picked: 0 });
    const e = m.get(key); e.picked++;
    if (fin) { e.tally.games++; e.tally.fair += fairOf(r); if (seatWon(r, s)) e.tally.wins++; }
  };
  for (const r of recs) {
    if (!r.skills || !r.skills.picks) continue;
    const fin = isFinished(r);
    r.skills.picks.forEach((ids, s) => {
      if (!ids || ids.length < 2) return;
      const [a, b] = ids.slice().sort(), c = (r.chars || [])[s];
      add('pair', a + ' + ' + b, [a, b], r, s, fin);
      if (c) { add('char-skill', c + ' + ' + a, [c, a], r, s, fin); add('char-skill', c + ' + ' + b, [c, b], r, s, fin); add('trio', c + ' + ' + a + ' + ' + b, [c, a, b], r, s, fin); }
    });
  }
  // one family-wise error rate for the whole section: Bonferroni over every row tested in the three families together (a seat is in a pair, a character + skill and a trio row at once)
  const eligibleOf = map => [...map.values()].filter(e => e.tally.games >= th.minCombo);
  const totalTested = Object.values(tal).reduce((n, m) => n + eligibleOf(m).length, 0), zAdj = bonferroniZ(th.comboAlpha, totalTested);
  const out = {}, summary = {};
  for (const [family, map] of Object.entries(tal)) {
    const all = [...map.values()], eligible = eligibleOf(map);
    const rows = all.map(e => {
      const t = rateOf(e.tally, Object.assign({}, th, { minPicks: Infinity }));
      const ok = e.tally.games >= th.minCombo, adj = ok ? wilson(e.tally.wins, e.tally.games, zAdj) : null;
      return Object.assign({}, t, { family, key: e.key, members: e.members, picked: e.picked, tested: ok, ciAdj: adj, side: adj ? (adj[0] > t.fair ? 'high' : adj[1] < t.fair ? 'low' : null) : null });
    }).sort((x, y) => y.games - x.games || (x.key < y.key ? -1 : 1));
    out[family] = rows;
    const gs = all.map(e => e.tally.games).sort((a, b) => a - b);
    summary[family] = { observed: all.length, listed: rows.filter(r => r.games >= th.comboListMin).length, tested: eligible.length, totalTested, zAdj: totalTested ? zAdj : null, maxGames: gs.length ? gs[gs.length - 1] : 0,
      medianGames: gs.length ? gs[Math.floor(gs.length / 2)] : 0, flagged: rows.filter(r => r.side).length };
  }
  return { combos: out, comboSummary: summary };
}

// ── anomalies (the shape of balance/metrics.js findAnomalies: { kind, severity, subject, message, ... }) ──
function findSkillAnomalies(t, th) {
  const out = [], pct = x => (100 * x).toFixed(1) + '%', sgn = x => (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' pp';
  const add = (kind, severity, subject, message, extra) => out.push(Object.assign({ kind, severity, subject, message }, extra));
  const lift = new Map(t.lift.map(l => [l.id, l]));
  for (const r of t.skills) {
    if (!r.wired || !r.inPool) continue;
    if (r.side) add(`skill-win-${r.side}`, 'warn', r.id, `${r.id} (${r.name}): seats that picked it win ${pct(r.rate)} (${r.wins}/${r.games}), CI [${pct(r.ciWide[0])}, ${pct(r.ciWide[1])}] excludes the fair share ${pct(r.fair)} (not a causal effect: see the lift)`, { rate: r.rate, ci: r.ciWide, fair: r.fair, games: r.games, wins: r.wins });
    if (r.picked >= th.minPicks && r.use + r.trigger === 0) add('skill-never-fires', 'warn', r.id, `${r.id} (${r.name}) was picked ${r.picked} times and never used or triggered`, { picked: r.picked });
    else if (r.picked >= th.minPicks && r.active / r.picked < 0.05) add('skill-rarely-fires', 'info', r.id, `${r.id} (${r.name}) did something in only ${pct(r.active / r.picked)} of ${r.picked} picks`, { picked: r.picked, share: r.active / r.picked });
    else if (r.picked < th.minPicks) add('skill-few-picks', 'info', r.id, `${r.id} (${r.name}) was picked only ${r.picked} time(s): too few for any conclusion`, { picked: r.picked });
    const l = lift.get(r.id);
    if (l && l.leaks) add('skill-off-leak', 'warn', r.id, `${r.id}: ${l.leaks} event(s) of the skill at a seat where it was switched off (the lift of this skill is not trustworthy; a bug of the tool or of the engine)`, { leaks: l.leaks });
    if (l && l.side) add(`skill-lift-${l.side}`, 'warn', r.id, `${r.id} (${r.name}): paired lift ${sgn(l.diff)} (${l.winsOn} wins with, ${l.winsOff} without, ${l.n} paired games), CI [${sgn(l.ciWide[0])}, ${sgn(l.ciWide[1])}] excludes 0`, { diff: l.diff, ci: l.ciWide, n: l.n, p: l.p });
  }
  for (const r of t.abilities) {
    if (r.games >= th.minPicks && r.side) add(`ability-win-${r.side}`, 'warn', r.char, `${r.char} wins ${pct(r.rate)} (${r.wins}/${r.games}), CI [${pct(r.ciWide[0])}, ${pct(r.ciWide[1])}] excludes the fair share ${pct(r.fair)}`, { rate: r.rate, ci: r.ciWide, fair: r.fair, games: r.games, wins: r.wins });
    if (r.events === 'steps' && r.seatGames >= th.minPicks && r.eventCount === 0) add('ability-never-fires', 'warn', r.char, `${r.char}: the ability never showed in ${r.seatGames} games`, { seatGames: r.seatGames });
  }
  for (const [family, rows] of Object.entries(t.combos)) {
    for (const r of rows) if (r.side) add(`combo-${family}-${r.side}`, 'info', r.key, `${family} ${r.key}: ${pct(r.rate)} (${r.wins}/${r.games}), CI [${pct(r.ciAdj[0])}, ${pct(r.ciAdj[1])}] at the corrected z ${t.comboSummary[family].zAdj.toFixed(2)} excludes the fair share ${pct(r.fair)}; one of ${t.comboSummary[family].totalTested} rows tested in all three families, a hint to look at`, { rate: r.rate, ci: r.ciAdj, fair: r.fair, games: r.games, wins: r.wins, tested: t.comboSummary[family].tested });
  }
  return out;
}

function buildSkillTables(base, lift, { registry, wired, pool, roster, names, thresholds } = {}) {
  const th = Object.assign({}, THRESHOLDS, thresholds || {});
  const recs = base.slice().sort((a, b) => a.index - b.index), withSkills = recs.filter(r => r.skills && r.skills.picks);
  const t = { thresholds: th, games: recs.length, finished: recs.filter(isFinished).length, gamesWithSkills: withSkills.length };
  t.skills = skillRows(recs, { registry, wired, pool, th });
  t.lift = liftRows(recs, lift || [], { th, ids: registry.ids.slice().sort() }).filter(r => r.played > 0);
  Object.assign(t, (() => { const a = abilityRows(recs, { roster, names, th }); return { abilities: a.abilities, abilityKinds: a.kinds }; })());
  const c = comboRows(recs, { th });
  t.combos = c.combos; t.comboSummary = c.comboSummary;
  t.summary = { skillRows: t.skills.length, wired: t.skills.filter(r => r.wired).length, inPool: t.skills.filter(r => r.inPool).length, liftSkills: t.lift.length, liftGames: t.lift.reduce((s, r) => s + r.played, 0) };
  t.anomalies = findSkillAnomalies(t, th);
  return t;
}

const SCHEMA = 1; // bump when a game of balance/skillreport.js or the ability events would come out differently: a run of another schema is not resumed
module.exports = { SCHEMA, buildSkillTables, abilityEvents, skillRows, liftRows, abilityRows, comboRows, findSkillAnomalies, invNorm, bonferroniZ, wilson, seatWon, fairOf,
  ABILITIES, PASSIVE_ABILITIES, NO_EVENT, THRESHOLDS };
