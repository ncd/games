#!/usr/bin/env node
// Balance Lab power lift (roadmap V5c): what is the throw power worth to the Hard bot? The SAME games are played twice, a table where `--seats-new` seats play the Hard bot
// WITHOUT power (strategic:{"power":false}) and the same table where those seats play it WITH power (strategic), the other seats play the built-in computer
// (`--old`, default builtin). Game i of both tables has the same seed, table size, characters and seat of the Hard bot (the seat rotates with the game index).
// lift = win rate with power - win rate without, paired (Newcombe interval, exact McNemar p), as balance/bots.js does for a policy against the built-in computer.
// This is the baseline value of power control: the future skill 'Điều Khiển' (removes a target's power) takes at most this much from a Hard-like player.
//   node balance/powerlift.js --board tycoon2:hex --games 800 --seed 9101 --players 4 [--seats-new 1] [--opts '{"mode":"team"}'] [--workers 2] [--run-id id]
//   --with / --without  policy specs of the two sides (defaults strategic / strategic:{"power":false}); table options as balance/simulate.js (--board --games --seed --players --chars --max-round --cash --opts --workers --out)
'use strict';
const fs = require('fs');
const path = require('path');
const { simulate, parseArgs } = require('./simulate.js');
const Policies = require('./policies.js');
const { pairedRate, pairedMean } = require('./compare.js');
const { isFinished, hasWinner, isTeam, CI_Z } = require('./metrics.js');

const SHARED = ['board', 'games', 'seed', 'players', 'chars', 'max-round', 'cash', 'opts', 'opts-replace', 'balance', 'workers'];
const wonBy = (r, seats) => (isTeam(r) ? +(isFinished(r) && Number.isInteger(r.winTeam) && seats.some(s => r.teams[s] === r.winTeam)) : (hasWinner(r) && seats.includes(r.winner) ? 1 : 0));
const pp = x => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + (100 * x).toFixed(2) + ' pp');

async function run(o, log = () => {}) {
  const old = Policies.parseSpec(o.old || 'builtin').spec, withP = Policies.parseSpec(o.with || 'strategic').spec, without = Policies.parseSpec(o.without || 'strategic:{"power":false}').spec;
  const board = o.board || 'tycoon2:square', id = o['run-id'] || `powerlift-${board.replace(':', '-')}-s${o.seed ?? 1}`;
  const dir = path.resolve(o.out || path.join(__dirname, 'runs'), id), alts = o['seats-new'] ?? 1, shared = {};
  for (const k of SHARED) if (o[k] !== undefined) shared[k] = o[k];
  const recs = {}, mans = {};
  for (const [side, alt] of [['without', without], ['with', withP]]) {
    const r = await simulate(Object.assign({}, shared, { out: dir, runId: side, policy: { base: old, alt, alts: Number(alts) } }), m => log(`[${side}] ${m}`));
    recs[side] = r.records; mans[side] = r.manifest;
  }
  const cfg = mans.with.cfg, cycle = cfg.players[1] - cfg.players[0] + 1, by = new Map(recs.with.map(r => [r.index, r]));
  const rows = [];
  for (const a of recs.without) {
    const b = by.get(a.index); if (!b || !isFinished(a) || !isFinished(b)) continue;
    const seats = Policies.altSeats(cfg.policy, b.players, a.index, cycle);
    rows.push({ a, b, seats, x: wonBy(a, seats), y: wonBy(b, seats) });
  }
  const lift = pairedRate(rows.map(r => r.x), rows.map(r => r.y), CI_Z);
  const bank = pairedMean(rows.map(r => r.seats.filter(s => r.a.out && r.a.out[s]).length / r.seats.length), rows.map(r => r.seats.filter(s => r.b.out && r.b.out[s]).length / r.seats.length), CI_Z);
  const rounds = pairedMean(rows.map(r => r.a.round), rows.map(r => r.b.round), CI_Z);
  // V5e: --skill <id>: how often the toggled seats use that skill (uses per game of the seat, and the share of games with at least one use), with and without the change
  const useStat = (side, id) => { let held = 0, any = 0, n = 0, wins = 0; for (const r of rows) { const rec = side === 'a' ? r.a : r.b; for (const s of r.seats) { const sk = rec.skills && rec.skills.stats && rec.skills.stats[s], u = sk && sk[id] && sk[id].use ? sk[id].use.n : 0; held++; n += u; if (u) any++; } } return { held, share: held ? any / held : null, perGame: held ? n / held : null }; };
  const usage = o.skill ? { without: useStat('a', o.skill), with: useStat('b', o.skill) } : null;
  const refused = { without: recs.without.reduce((n, r) => n + (r.refused || 0), 0), with: recs.with.reduce((n, r) => n + (r.refused || 0), 0) };
  const res = { id, board, games: recs.with.length, paired: rows.length, seatsNew: Number(alts), old, with: withP, without, opts: cfg.opts, seed: cfg.seed, players: cfg.players,
    usage, skill: o.skill || null, winWithout: lift.rateA, winWith: lift.rateB, lift: lift.diff, ci: lift.ci, p: lift.p, onlyWithout: lift.onlyA, onlyWith: lift.onlyB, bankruptcyDiff: bank.diff, bankruptcyCi: bank.ci, roundsDiff: rounds.diff, refused,
    fair: rows.reduce((n, r) => n + (isTeam(r.b) ? new Set(r.seats.map(s => r.b.teams[s])).size / new Set(r.b.teams).size : r.seats.length / r.b.players), 0) / (rows.length || 1) };
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'powerlift.json'), JSON.stringify(res, null, 2) + '\n');
  return res;
}
const summary = r => [`${r.id}: ${r.paired}/${r.games} paired games on ${r.board}, seed ${r.seed}, ${r.players.join('-')} players, ${r.seatsNew} Hard seat(s) vs ${r.old}`,
  `  Hard without (A) wins ${(100 * r.winWithout).toFixed(2)}%, with (B) ${(100 * r.winWith).toFixed(2)}% (fair share ${(100 * r.fair).toFixed(1)}%)`,
  `  lift B - A ${pp(r.lift)}, 95% CI [${pp(r.ci[0])}, ${pp(r.ci[1])}], McNemar p ${r.p.toFixed(3)} (lost ${r.onlyWithout}, gained ${r.onlyWith}); bankrupt seat ${pp(r.bankruptcyDiff)}; rounds ${r.roundsDiff.toFixed(2)}; refused ${r.refused.without}+${r.refused.with}`,
  ...(r.usage ? [`  skill ${r.skill}: uses per game without ${r.usage.without.perGame.toFixed(2)} (share ${(100 * r.usage.without.share).toFixed(0)}%), with ${r.usage.with.perGame.toFixed(2)} (share ${(100 * r.usage.with.share).toFixed(0)}%), ${r.usage.with.held} games`] : [])].join('\n');

if (require.main === module) {
  const a = parseArgs(process.argv.slice(2));
  run(a, m => console.error(m)).then(r => { console.log(summary(r)); process.exit(r.refused.with + r.refused.without ? 1 : 0); }, e => { console.error('error: ' + e.message); process.exit(2); });
}
module.exports = { run, summary };
