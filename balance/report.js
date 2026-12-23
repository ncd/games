#!/usr/bin/env node
// Balance Lab report: reads a run of balance/simulate.js (games.jsonl + manifest.json) and writes metrics, confidence
// intervals and anomaly flags as Markdown, JSON and CSV tables.
//
//   node balance/report.js <run dir | games.jsonl> [--format md,json,csv] [--out <dir>]
//   npm run balance:report -- balance/runs/<run-id> --format md
//
// Options:
//   --format <list>   comma separated: md, json, csv                                   default md,json,csv
//   --out <dir>       where the files go                                               default the run directory
// Files: report.md, report.json, report-<table>.csv (win_by_seat, win_by_seat_players, win_by_char, win_how, length,
// by_players, bankruptcies, steps, anomalies). A short summary is printed to stdout. The metrics and the thresholds
// that decide the anomalies are in balance/metrics.js.
'use strict';
const fs = require('fs');
const path = require('path');
const { loadGames, loadEngine } = require('./simulate.js');
const { computeMetrics, THRESHOLDS, CI_Z } = require('./metrics.js');

const FORMATS = ['md', 'json', 'csv'];
const MD_STEPS = 25; // step kinds listed in the Markdown report (json / csv have all of them)

// ── input ──
function loadRun(target) {
  const isFile = fs.existsSync(target) && fs.statSync(target).isFile();
  const dir = isFile ? path.dirname(target) : target, gf = isFile ? target : path.join(dir, 'games.jsonl'), mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(gf)) throw new Error('games.jsonl not found: ' + gf);
  const records = [...loadGames(gf, false).values()];
  if (!records.length) throw new Error('no games in ' + gf);
  const manifest = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : null;
  let names = null; // character id → name, and the roster (a character that never appeared is still listed)
  if (manifest && manifest.cfg) { try { names = Object.fromEntries(loadEngine(manifest.cfg.board, manifest.cfg.balance).CHARS.map(c => [c.id, c.name])); } catch (e) { names = null; } }
  return { dir, records, manifest, names };
}
const info = (manifest, records) => manifest ? {
  runId: manifest.runId, createdAt: manifest.createdAt, status: manifest.status, board: manifest.cfg.board, seed: manifest.cfg.seed, players: manifest.cfg.players,
  chars: manifest.cfg.chars, maxRound: manifest.cfg.maxRound, cash: manifest.cfg.cash, opts: manifest.cfg.opts, balance: manifest.cfg.balance,
  games: manifest.games, recorded: records.length, git: manifest.git, engineHash: manifest.engineHash, balanceHash: manifest.balanceHash,
} : { recorded: records.length };

function buildReport(target, thresholds = THRESHOLDS) {
  const { dir, records, manifest, names } = loadRun(target);
  const metrics = computeMetrics(records, { roster: names ? Object.keys(names) : null, thresholds });
  return { dir, run: info(manifest, records), names: names || {}, metrics, thresholds, ciZ: CI_Z };
}

// ── tables (the CSV files; the Markdown report shows the same rows) ──
const r6 = x => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
function tables(rep) {
  const m = rep.metrics, nm = c => rep.names[c] || '';
  const rate = r => ({ games: r.games, wins: r.wins, rate: r.rate, ci_low: r.ci && r.ci[0], ci_high: r.ci && r.ci[1], fair: r.fair, diff: r.diff, bankrupt: r.bankrupt, bankrupt_rate: r.bankruptRate });
  const stat = (name, s) => ({ metric: name, n: s.n, mean: s.mean, sd: s.sd, ci_low: s.ci && s.ci[0], ci_high: s.ci && s.ci[1], min: s.min, p10: s.p10, median: s.median, p90: s.p90, max: s.max });
  return {
    win_by_seat: m.bySeat.map(r => Object.assign({ seat: r.seat }, rate(r))),
    win_by_seat_players: m.seatByPlayers.map(r => Object.assign({ players: r.players, seat: r.seat }, rate(r))),
    ...(m.team ? {
      win_by_team: m.team.byTeam.map(r => Object.assign({ players: r.players, team: r.team }, rate(r), { team_out: r.teamOut, team_out_rate: r.teamOutRate })),
      team_by_players: m.team.byPlayers.map(r => ({ players: r.players, teams: r.teams, games: r.games, round_limit_share: r.roundLimitShare, margin_mean: r.marginMean })),
    } : {}),
    win_by_char: m.byChar.map(r => Object.assign({ char: r.char, name: nm(r.char) }, rate(r))),
    win_how: m.winHow.map(r => ({ how: r.how, games: r.games, share: r.share, rounds_mean: r.roundsMean })),
    length: [stat('rounds', m.length.rounds), stat('turns', m.length.turns)],
    by_players: m.byPlayers.map(r => ({ players: r.players, games: r.games, rounds_mean: r.roundsMean, turns_mean: r.turnsMean, round_limit_share: r.roundLimitShare })),
    bankruptcies: m.bankruptcy.distribution.map(r => ({ bankruptcies_in_game: r.bankruptcies, games: r.games, share: r.share })),
    steps: m.steps.map(r => ({ kind: r.kind, total: r.total, per_game: r.perGame, per_turn: r.perTurn })),
    ...(m.skills ? { skills: m.skills.rows.map(r => ({ skill: r.id, picked: r.picked, finished_games: r.games, wins: r.wins, win_rate: r.games ? r.wins / r.games : null, use: r.use, trigger: r.trigger, blocked: r.blocked, wasted: r.wasted, value: r.value })) } : {}),
    anomalies: m.anomalies.map(a => ({ severity: a.severity, kind: a.kind, subject: a.subject, message: a.message })),
  };
}
const csvCell = v => { if (v === null || v === undefined) return ''; const s = String(r6(v)); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = rows => {
  const cols = rows.length ? Object.keys(rows[0]) : [];
  return cols.length ? [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n') + '\n' : '';
};

// ── Markdown ──
const pct = (x, d = 1) => (x === null || x === undefined ? '-' : (100 * x).toFixed(d) + '%');
const num = (x, d = 1) => (x === null || x === undefined ? '-' : x.toFixed(d));
const level = z => ({ 1.96: '95%', 2.576: '99%', 3.291: '99.9%' }[z] || `z = ${z}`); // confidence level of a z
const ci = c => (c ? `[${pct(c[0])}, ${pct(c[1])}]` : '-');
const table = (head, rows) => rows.length ? [`| ${head.join(' | ')} |`, `|${head.map((h, i) => (i === 0 ? ' --- ' : ' ---: ')).join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n') : '_none_';

function renderMarkdown(rep) {
  const m = rep.metrics, r = rep.run, th = rep.thresholds, nm = c => (rep.names[c] ? `${c} (${rep.names[c]})` : c);
  const o = [`# Balance report${r.runId ? ': ' + r.runId : ''}`, ''];
  if (r.board) {
    o.push(`- Board \`${r.board}\`, base seed ${r.seed}, players ${r.players[0] === r.players[1] ? r.players[0] : r.players.join('-')}, round limit ${r.maxRound}, cash \`${r.cash}\``
      + (r.chars.length ? `, fixed characters ${r.chars.join(', ')}` : '') + (Object.keys(r.balance).length ? `, balance overrides ${JSON.stringify(r.balance)}` : ''));
    o.push(`- Run ${r.status}: ${r.recorded} of ${r.games} games recorded${r.git ? `, commit ${r.git.commit.slice(0, 8)}${r.git.dirty ? ' (dirty)' : ''}` : ''}, engine ${r.engineHash}, balance ${r.balanceHash}`);
  } else o.push(`- No manifest: ${r.recorded} games recorded`);
  o.push(`- ${m.games} games: ${m.finished} finished (${m.decided} decided, ${m.roundLimit} ran to the round limit), ${m.unfinished} never finished`);
  o.push(`- Rates and means come with a ${level(CI_Z)} interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.`);
  if (r && r.chars && r.chars.length) o.push(`- Characters ${r.chars.join(', ')} are fixed on the first seats, so seat and character rates are not at the fair share by construction.`);

  o.push('', '## Anomalies', '');
  o.push(`Flags: win rate whose ${level(th.z)} interval excludes the fair share (rows with at least ${th.minGames} games), a character with no win although ${th.neverWinExpected}+ were expected, unfinished games, more than ${pct(th.roundLimitShare, 0)} of the games at the round limit, games of at most ${th.shortRounds} rounds or beyond ${th.fenceK} IQR of the round count. Thresholds: \`THRESHOLDS\` in balance/metrics.js.`, '');
  o.push(m.anomalies.length ? m.anomalies.map(a => `- **${a.severity}** \`${a.kind}\`: ${a.message}`).join('\n') : '_No anomalies._');

  o.push('', '## How games ended', '', table(['How', 'Games', 'Share', 'Mean rounds'], m.winHow.map(x => [x.how, x.games, pct(x.share), num(x.roundsMean)])));
  o.push('', '`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.');

  o.push('', '## Game length (finished games)', '');
  const lenRow = (name, s) => [name, s.n, num(s.mean), s.ci ? `[${num(s.ci[0])}, ${num(s.ci[1])}]` : '-', num(s.median), num(s.p10), num(s.p90), s.min ?? '-', s.max ?? '-'];
  o.push(table(['', 'Games', 'Mean', '95% CI of mean', 'Median', 'p10', 'p90', 'Min', 'Max'], [lenRow('Rounds', m.length.rounds), lenRow('Turns', m.length.turns)]));
  if (m.byPlayers.length > 1) o.push('', table(['Players', 'Games', 'Mean rounds', 'Mean turns', 'At round limit'], m.byPlayers.map(x => [x.players, x.games, num(x.roundsMean), num(x.turnsMean), pct(x.roundLimitShare)])));

  const rateRow = (label, x) => [label, x.games, x.wins, pct(x.rate), ci(x.ci), pct(x.fair), x.diff === null ? '-' : (x.diff >= 0 ? '+' : '') + (100 * x.diff).toFixed(1) + ' pp', pct(x.bankruptRate)];
  const rateHead = first => [first, 'Games', 'Wins', 'Win rate', '95% CI', 'Fair', 'Diff', 'Bankrupt'];
  o.push('', '## Win rate by seat position', '', table(rateHead('Seat'), m.bySeat.map(x => rateRow(x.seat, x))));
  if (m.byPlayers.length > 1) o.push('', 'By table size:', '', table(rateHead('Players / seat'), m.seatByPlayers.map(x => rateRow(`${x.players} / ${x.seat}`, x))));
  if (m.team) {
    const t = m.team;
    o.push('', '## Team Mode', '', `${t.games} finished team games. A seat wins when its team wins, so the seat and character rates above use the fair share 1 / teams. Team 0 plays first (turn order bias). \`Team out\` = both members bankrupt.`, '');
    o.push(table(rateHead('Players / team').concat('Team out'), t.byTeam.map(x => rateRow(`${x.players} / ${x.team}`, x).concat(pct(x.teamOutRate)))));
    o.push('', table(['Players', 'Teams', 'Games', 'At round limit', 'Mean margin at the limit'], t.byPlayers.map(x => [x.players, x.teams, x.games, pct(x.roundLimitShare), num(x.marginMean, 0)])));
    o.push('', 'Margin = combined net worth of the winning team minus the best other team, games that ran to the round limit only.');
  }
  o.push('', '## Win rate by character', '', table(rateHead('Character'), m.byChar.map(x => rateRow(nm(x.char), x))));

  if (m.skills) {
    o.push('', '## Optional skills', '', `${m.skills.games} games with skills on. Picked = seats that picked the skill; win rate = those seats' wins in finished games (compare with the fair share of the table); use / trigger / blocked / wasted = telemetry events (\`balance/skillsim.js\` explains them), value = money or squares they moved.`, '');
    o.push(table(['Skill', 'Picked', 'Finished', 'Win rate', 'Use', 'Trigger', 'Blocked', 'Wasted', 'Value'], m.skills.rows.map(x => [x.id, x.picked, x.games, x.games ? pct(x.wins / x.games) : '-', x.use, x.trigger, x.blocked, x.wasted, x.value])));
  }

  o.push('', '## Bankruptcies', '', `Mean ${num(m.bankruptcy.perGame, 2)} per game; ${pct(m.bankruptcy.share)} of the games had at least one. Per seat and character rates are in the \`Bankrupt\` column above (share of the games the seat or character went bankrupt in).`, '');
  o.push(table(['Bankruptcies in a game', 'Games', 'Share'], m.bankruptcy.distribution.map(x => [x.bankruptcies, x.games, pct(x.share)])));

  o.push('', `## Step frequency (top ${Math.min(MD_STEPS, m.steps.length)} of ${m.steps.length} kinds)`, '', table(['Step', 'Total', 'Per game', 'Per turn'], m.steps.slice(0, MD_STEPS).map(x => [x.kind, x.total, num(x.perGame, 2), num(x.perTurn, 3)])));
  return o.join('\n') + '\n';
}
// ── output ──
function writeReport(rep, formats, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const files = [], put = (name, text) => { const f = path.join(outDir, name); fs.writeFileSync(f, text); files.push(f); };
  if (formats.includes('md')) put('report.md', renderMarkdown(rep));
  if (formats.includes('json')) put('report.json', JSON.stringify({ run: rep.run, thresholds: rep.thresholds, ciZ: rep.ciZ, names: rep.names, metrics: rep.metrics }, (k, v) => r6(v), 2) + '\n');
  if (formats.includes('csv')) for (const [name, rows] of Object.entries(tables(rep))) put(`report-${name}.csv`, toCsv(rows));
  return files;
}

function summary(rep) {
  const m = rep.metrics, top = m.byChar.filter(x => x.games), best = top[0], worst = top[top.length - 1];
  const o = [`${rep.run.runId || 'run'}: ${m.games} games (${m.finished} finished: ${m.decided} decided, ${m.roundLimit} at the round limit; ${m.unfinished} unfinished)`,
    `  rounds mean ${num(m.length.rounds.mean)} (median ${num(m.length.rounds.median)}, p10 ${num(m.length.rounds.p10)}, p90 ${num(m.length.rounds.p90)}); bankruptcies ${num(m.bankruptcy.perGame, 2)} per game`,
    `  ended by: ${m.winHow.map(x => `${x.how} ${x.games}`).join(', ')}`];
  if (best) o.push(`  characters: best ${best.char} ${pct(best.rate)} (${best.wins}/${best.games}), worst ${worst.char} ${pct(worst.rate)} (${worst.wins}/${worst.games})`);
  o.push(`  anomalies: ${m.anomalies.length ? m.anomalies.length + ' (' + m.anomalies.filter(a => a.severity === 'warn').length + ' warn)' : 'none'}`);
  for (const a of m.anomalies.filter(a => a.severity === 'warn').slice(0, 5)) o.push('    - ' + a.message);
  return o.join('\n');
}

function main(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) a._.push(argv[i]);
    else if (m[1] === 'help') a.help = true;
    else if (m[2] !== undefined) a[m[1]] = m[2];
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) a[m[1]] = argv[++i];
    else throw new Error('missing value for --' + m[1]);
  }
  if (a.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  for (const k of Object.keys(a)) if (!['_', 'help', 'format', 'out'].includes(k)) throw new Error('unknown option --' + k);
  if (a._.length !== 1) throw new Error('usage: balance/report.js <run dir | games.jsonl> [--format md,json,csv] [--out dir]');
  const formats = (a.format || FORMATS.join(',')).split(',').map(s => s.trim()).filter(Boolean);
  for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`--format: unknown format "${f}" (md, json, csv)`);
  if (!formats.length) throw new Error('--format is empty');
  const rep = buildReport(path.resolve(a._[0])), outDir = path.resolve(a.out || rep.dir);
  const files = writeReport(rep, formats, outDir);
  console.log(summary(rep));
  console.log(`  wrote ${path.relative(process.cwd(), outDir) || '.'}/{${files.map(f => path.basename(f)).join(', ')}}`);
  return 0;
}

if (require.main === module) { try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error('error: ' + e.message); process.exit(2); } }

module.exports = { buildReport, renderMarkdown, tables, toCsv, writeReport, summary, pct, num, level, table };
