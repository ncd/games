#!/usr/bin/env node
// Balance campaign (BAL-SCRIPT): measures which optional skills are too strong or too weak, with the Hard bot (tycoon-bots/strategic.js: aims dice by power, pays
// out of Côn Đảo, rates and uses the skills it knows) at every seat, RANDOM skills (two per seat, hidden skills out, team skills in Team Mode only, never the same
// skill twice in a seat) and RANDOM characters. The owner runs it in a terminal (scripts/balance-campaign.sh); balance/CAMPAIGN.md (Vietnamese) is the guide.
//
//   node balance/campaign.js pilot   [--games 2000] [options]      stage 1 + sanity on a small run; reports seconds per game and projects the full run
//   node balance/campaign.js full    [--games 20000 --pairs 6000]  stage 1 (regression), sanity, then the paired counterfactual stage for the edge skills
//   node balance/campaign.js resume  [--id <id>]                   continues a stopped run (finished chunks are kept); default: the newest campaign. `continue` and `stage2` are aliases
//   node balance/campaign.js tune    --id <id> [--add-skill [board:]skill] [--drop-skill ..] [--candidate file.json,..] [--drop-candidate name] [--clear-candidates]
//                                    [--bot-weights '<json>'] [--pairs N] [--edge-max N] [--stop-half-width 0.02] [--round-pairs N]   changes between waves, nothing finished is lost
//   node balance/campaign.js finalize --id <id>                    report from the data so far (partial stage 2 is fine) and close the campaign (DONE marker; --reopen to run more)
// Stage 2 runs in WAVES (400 pairs per board and skill): it stops after `--pause-after-wave N` waves (default 1; --no-pause = run to the end), writes interim-wave<N>.md/.json
// and exits with code 5; `continue` runs the next wave. `full --stage1-only` stops after stage 1.
//   node balance/campaign.js status  [--id <id>]                   progress of a campaign
//   node balance/campaign.js analyze [--id <id>]                   writes report.md, report.json, skills.csv from the chunks finished so far
//
// Options: --boards hex-solo,square-solo,hex-team4,hex-team6[,square-team4]  --games N (per board, stage 1)  --pairs N (max pairs per edge skill and board, default 2000)  --sanity N (games per board
//   and variant)  --chunk N (games per chunk file, default 200)  --seed N  --jobs N (default cores - 2)  --nice N (default 10, 0 = off)  --edge-max N (edge skills per board,
//   default 3)  --counterfactual swap|remove  --hard-skill-picks random  --characters random  --bot-weights '<json>'  --min-free-gb N (default 3)  --out <dir> (parent of
//   campaign-<id>, default balance/runs)  --id <id>  --dry-run (print the plan and the time estimate from a 20-game probe, play nothing)  --probe-games N  --no-analyze  --stage2-boards hex-solo,square-solo,hex-team4 (default; add hex-team6 / square-team4 only when wanted)  --round-pairs N (pairs per early-stop round, default 400)  --no-early-stop
//   --force (resume although the code changed)  --stop-after-chunks N (test hook: stop as if interrupted after N chunks)
//
// Stages (every one is a list of chunks = one JSONL file each, written atomically, so Ctrl-C loses at most the chunks in flight):
//   s1  stage 1: games with random skills; one slim summary line per game (never a trace). The regression of balance/campaign-stats.js runs on these.
//   sa  sanity: the same table played with 1 seat builtin / Hard with skills / Hard without skills (paired), to check the bot against the built-in computer.
//   s2  stage 2 (full only): for each edge skill (the regression interval still contains a verdict threshold) pairs of games; the focal seat holds the skill in the "on"
//       game and holds another random skill of the pool in the "off" game (swap; `remove` = it just loses the skill), same seed, table, characters and other picks.
//       Played in rounds of 400 pairs; after a round a stream (board, skill) stops when its paired CI is decided: entirely above +4 pp, entirely below +1 pp, or half-width <= 2 pp.
// Seeds: board seed = hash(seed/board); game i of a board uses the engine seed hash(boardSeed/i), its picks hash(boardSeed/skillpicks/i): a chunk is a pure function of
// (settings, indices), any worker count gives the same lines.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fork, execFileSync } = require('child_process');
const SR = require('./skillreport.js');
const { gameSeed } = require('./simulate.js');
const { makeRng, hash32 } = require('./rng.js');
const Policies = require('./policies.js');
const Strategic = require('../tycoon-bots/strategic.js');
const CS = require('./campaign-stats.js');
const St = require('./skillstats.js');
const { pairedRate } = require('./compare.js');

const ROOT = path.join(__dirname, '..');
const SCHEMA = 1;
const BOARDS = {
  'hex-solo': { board: 'tycoon2:hex', players: '2-6', team: false, label: 'hex Solo (2-6 players)' },
  'square-solo': { board: 'tycoon2:square', players: '2-4', team: false, label: 'square Solo (2-4 players)' },
  'hex-team4': { board: 'tycoon2:hex', players: '4', team: true, label: 'hex Team 4 (2 teams of 2)' },
  'hex-team6': { board: 'tycoon2:hex', players: '6', team: true, label: 'hex Team 6 (3 teams of 2)' },
  'square-team4': { board: 'tycoon2:square', players: '4', team: true, label: 'square Team 4 (optional)' },
};
const DEFAULT_BOARDS = ['hex-solo', 'square-solo', 'hex-team4', 'hex-team6'];
// the paired stage skips hex-team6 (the slowest, 1-1.2 s/game) and square-team4 unless --stage2-boards names them
const DEFAULT_STAGE2_BOARDS = ['hex-solo', 'square-solo', 'hex-team4'];
const DEFAULTS = {
  pilot: { games: 2000, pairs: 0, sanity: 120 },
  full: { games: 20000, pairs: 2000, sanity: 600 },
};
// skills the Hard bot has no expected-value rule for (it plays the built-in fallback rules): their numbers measure the bot, not the skill.
// V5e (2026-12-25) gave Hard rules for Tàng Hình (bequan) and Điều Khiển (dieukhien): measured usage share 99-100% / 91-100% of holder games (600 paired games, 4 Hard seats), so they left the list. V5f (2026-12-25): Khóa Kỹ Năng (phongan) and the campaign path of Điều Khiển (Hard foes were not recognised, usage 0% in pilot1) fixed: both ~90-98% now.
// Hoãn Nợ (hoanno) has a rule too, but its measured usage share is 47% Solo and only 32% Team 4 (it is a reaction to debts, they are rarer in Team): kept in the list until it reaches 40% everywhere.
const BOT_LIMITED = {
  hoanno: 'Hoãn Nợ: Hard has a V5e rule but uses it in under 40% of holder games in Team Mode (debts are rare there)',
};
// notes shown for every skill: the bot does not model character synergy
const GENERAL_LIMIT = 'Hard picks nothing for character synergy (skills and characters are random).';
const pad = (n, w = 5) => String(n).padStart(w, '0');
const ts = () => new Date().toISOString();

// ── arguments ──
const BOOL = new Set(['dry-run', 'no-analyze', 'no-early-stop', 'no-pause', 'reopen', 'clear-candidates', 'stage1-only', 'force', 'help', 'worker', 'square-team4']);
function parseArgv(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (!x.startsWith('--')) { a._.push(x); continue; }
    const k = x.slice(2), eq = k.indexOf('=');
    if (eq >= 0) { a[k.slice(0, eq)] = k.slice(eq + 1); continue; }
    if (BOOL.has(k)) { a[k] = true; continue; }
    if (i + 1 >= argv.length) throw new Error(`--${k} needs a value`);
    a[k] = argv[++i];
  }
  return a;
}
const intOpt = (a, k, def, min = 0) => { if (a[k] === undefined) return def; const v = Number(a[k]); if (!Number.isInteger(v) || v < min) throw new Error(`--${k} must be an integer >= ${min} (got ${a[k]})`); return v; };

// ── environment ──
function gitInfo() {
  const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try { return { sha: git(['rev-parse', 'HEAD']), branch: git(['rev-parse', '--abbrev-ref', 'HEAD']), dirty: git(['status', '--porcelain']).split('\n').filter(Boolean) }; } catch (e) { return { sha: null, branch: null, dirty: [] }; }
}
// sd of the power throw (tycoon-hex/engine.js pairWeights: exp(-(a+b-T)^2 / (2 sd^2))); ENG-9 changes it, so the report records what the code had
function powerSd() {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'tycoon-hex/engine.js'), 'utf8');
    const c = /const POWER_SD = ([\d.]+)/.exec(src); // ENG-9: the spread is a named constant of the engine
    if (c) return Number(c[1]);
    const m = /Math\.exp\(-\(\(a \+ b - T\) \*\* 2\) \/ \(2 \* ([\d.]+) \* ([\d.]+)\)\)/.exec(src);
    return m && m[1] === m[2] ? Number(m[1]) : (m ? `${m[1]}*${m[2]}` : 'unknown');
  } catch (e) { return 'unknown'; }
}
const CODE_FILES = ['tycoon-hex/engine.js', 'tycoon2/engine.js', 'tycoon-skills/skills.js', 'tycoon-bots/strategic.js', 'tycoon-bots/board-model.js', 'balance/campaign.js', 'balance/campaign-stats.js', 'balance/skillreport.js', 'balance/policies.js', 'balance/runner.js'];
function codeHash() {
  const h = require('crypto').createHash('sha256');
  for (const f of CODE_FILES) { try { h.update(f).update(fs.readFileSync(path.join(ROOT, f))); } catch (e) { h.update(f + ':missing'); } }
  return h.digest('hex').slice(0, 16);
}
function freeGb(dir) { try { const s = fs.statfsSync(dir); return (Number(s.bavail) * Number(s.bsize)) / 1e9; } catch (e) { return Infinity; } }
const cpus = () => (os.availableParallelism ? os.availableParallelism() : os.cpus().length);

// ── campaign settings of a board ──
const botSpecOf = w => (w && Object.keys(w).length ? Policies.parseSpec('strategic:' + JSON.stringify(w)).spec : 'strategic');
const botSpec = m => botSpecOf(m.botWeights);
const { overridesOf, validateCandidate } = require('./validate.js');
// ── epochs ──
// An epoch is everything that changes what a game is: the code (hash of the engine, bot and campaign files), the values-only candidate files, the bot weights and the counterfactual mode.
// Every stage 2 chunk carries the hash of its epoch; analysis reports per epoch and never adds games of different epochs. Thresholds, caps, pair limits and the skill list do not
// change the games, so tuning them stays in the same epoch.
const shaOf = str => require('crypto').createHash('sha256').update(str).digest('hex').slice(0, 8);
const epochConfigOf = m => ({ sha: m.git && m.git.sha, code: m.codeHash, candidates: (m.candidates || []).map(c => ({ name: c.name, json: c.json })), botWeights: m.botWeights || {}, counterfactual: m.counterfactual });
const epochHashOf = m => shaOf(JSON.stringify(epochConfigOf(m)));
function registerEpoch(m) { const c = epochConfigOf(m), h = shaOf(JSON.stringify(c)); m.epochs = m.epochs || {}; if (!m.epochs[h]) m.epochs[h] = { config: c, createdAt: ts() }; m.current = h; if (!m.baseEpoch) m.baseEpoch = h; return h; }
// the balance overrides of several candidate files, merged (skills per id, params per key)
function mergedOverrides(cands) {
  const out = {};
  for (const c of cands || []) for (const [k, v] of Object.entries(overridesOf(c.json))) {
    if (k === 'skills') { out.skills = out.skills || {}; for (const [id, d] of Object.entries(v)) { const t = (out.skills[id] = out.skills[id] || {}); for (const [kk, vv] of Object.entries(d)) t[kk] = kk === 'params' ? Object.assign({}, t.params, vv) : vv; } } else out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}
const ctxCache = new Map();
// → { key, T, cfg, pool, span } for a board key in an epoch (default: the base epoch); cfg.sk.lift = 0 (the campaign plans its own pairs), every seat plays the Hard bot
function boardCtx(m, key, ep) {
  ep = ep || m.baseEpoch;
  const ck = m.id + '/' + key + '/' + ep;
  if (ctxCache.has(ck)) return ctxCache.get(ck);
  const b = BOARDS[key]; if (!b) throw new Error(`unknown board "${key}" (known: ${Object.keys(BOARDS).join(', ')})`);
  const ec = m.epochs && m.epochs[ep] ? m.epochs[ep].config : null; if (!ec) throw new Error(`unknown epoch ${ep}`);
  const n = SR.normalizeSkill({ board: b.board, players: b.players, seed: m.boardSeeds[key], policy: botSpecOf(ec.botWeights), lift: 0, opts: b.team ? '{"mode":"team"}' : undefined, balance: mergedOverrides(ec.candidates), 'run-id': 'campaign', out: os.tmpdir() });
  const pool = SR.pickPool(n.T, n.cfg);
  const ctx = { key, T: n.T, cfg: n.cfg, pool, span: n.cfg.players[1] - n.cfg.players[0] + 1, team: b.team, games: n.games };
  ctxCache.set(ck, ctx);
  return ctx;
}

// ── slim records ──
const slimGame = r => ({
  i: r.index, n: r.players, ph: r.phase, w: r.winner, wt: r.winTeam === undefined ? null : r.winTeam, tm: r.teams ? r.teams.slice(0, r.players) : null,
  ch: r.chars.slice(0, r.players), pk: r.skills.picks.slice(0, r.players),
  u: r.skills.picks.slice(0, r.players).map((ids, s) => (ids ? ids.map(id => { const e = ((r.skills.stats || {})[s] || {})[id] || {}; return [(e.use && e.use.n) || 0, (e.trigger && e.trigger.n) || 0]; }) : null)),
  bk: r.out.slice(0, r.players), r: r.round, rf: r.refused || 0, h: r.hash.slice(0, 8),
  ab: Array.from({ length: r.players }, (_, s) => { const o = {}, x = (r.abil || {})[s]; if (x) for (const k of Object.keys(x)) o[k] = x[k][0]; return o; }), // character ability events per seat: kind -> count
});
const slimSide = r => ({ ph: r.phase, w: r.winner, wt: r.winTeam === undefined ? null : r.winTeam, r: r.round, bk: r.out.slice(0, r.players), rf: r.refused || 0 });
const useOf = (r, s, id) => { const j = r.skills.picks[s] ? r.skills.picks[s].indexOf(id) : -1; if (j < 0) return [0, 0]; const e = ((r.skills.stats || {})[s] || {})[id] || {}; return [(e.use && e.use.n) || 0, (e.trigger && e.trigger.n) || 0]; };

// ── plans ──
function planStage1(ctx, i) { return SR.planGame(ctx.T, ctx.cfg, ctx.pool, i); }
const drawPair = (rng, pool) => { const P = pool.length, a = Math.floor(rng.random('pick') * P); let b = Math.floor(rng.random('pick') * (P - 1)); if (b >= a) b++; return [pool[a], pool[b]]; };
// pair i of skill X: the focal seat (rotating over the seats) holds X; the other seats draw two skills each
function planPair(ctx, X, i) {
  const { cfg, pool, span } = ctx, n = cfg.players[0] + (i % span), f = Math.floor(i / span) % n, rng = makeRng(hash32(`${cfg.seed}/pair/${X}/${i}`));
  const picks = Array.from({ length: n }, () => drawPair(rng, pool));
  let slot = picks[f].indexOf(X);
  if (slot < 0) { slot = Math.floor(rng.random('slot') * 2); picks[f][slot] = X; }
  const rest = pool.filter(id => id !== X && !picks[f].includes(id));
  const swap = rest[Math.floor(rng.random('swap') * rest.length)];
  const base = { index: i, seed: gameSeed(hash32(`${cfg.seed}/pair/${X}`), i), n, picks, specs: Policies.assign(cfg.policy, n, i, span), targets: [] };
  return { on: base, f, slot, swap };
}
function planSanity(ctx, i) {
  const { cfg, pool, span } = ctx, plan = SR.planGame(ctx.T, cfg, pool, i), f = Math.floor(i / span) % plan.n, base = Policies.parseSpec(cfg.policy.base).spec;
  const seed = gameSeed(hash32(cfg.seed + '/sanity'), i), mk = focal => Object.assign({}, plan, { seed, specs: Array.from({ length: plan.n }, (_, s) => (s === f ? focal : 'builtin')) });
  return { f, n: plan.n, A: mk('builtin'), B: mk(base), C: mk(Policies.withWeights(base, { skills: false })) };
}

// ── chunks (workers) ──
function chunkFile(dir, task) { return path.join(dir, 'chunks', task.id + '.jsonl'); }
function playChunk(m, task, tick) {
  const ctx = boardCtx(m, task.board, task.ep), lines = [];
  let units = 0;
  const bump = k => { units += k; if (tick) tick(units); };
  if (task.stage === 's1') {
    for (let i = task.from; i < task.to; i++) { lines.push(JSON.stringify(slimGame(SR.playGame(ctx.T, ctx.cfg, planStage1(ctx, i), null)))); bump(1); }
  } else if (task.stage === 'sa') {
    for (let i = task.from; i < task.to; i++) {
      const p = planSanity(ctx, i), A = SR.playGame(ctx.T, ctx.cfg, p.A, null), B = SR.playGame(ctx.T, ctx.cfg, p.B, null), C = SR.playGame(ctx.T, ctx.cfg, p.C, null);
      const row = { i, f: p.f, n: p.n, tm: A.teams ? A.teams.slice(0, p.n) : null, A: slimSide(A), B: slimSide(B), C: slimSide(C) };
      let uses = 0; for (const id of B.skills.picks[p.f] || []) { const u = useOf(B, p.f, id); uses += u[0] + u[1]; }
      row.B.u = uses; row.ch = A.chars.slice(0, p.n); row.pk = A.skills.picks.slice(0, p.n);
      lines.push(JSON.stringify(row)); bump(3);
    }
  } else if (task.stage === 's2') {
    for (let i = task.from; i < task.to; i++) {
      const pl = planPair(ctx, task.skill, i), on = SR.playGame(ctx.T, ctx.cfg, pl.on, null);
      let off;
      if (m.counterfactual === 'remove') off = SR.playGame(ctx.T, ctx.cfg, pl.on, { skill: task.skill, seat: pl.f });
      else { const picks = pl.on.picks.map(x => x.slice()); picks[pl.f][pl.slot] = pl.swap; off = SR.playGame(ctx.T, ctx.cfg, Object.assign({}, pl.on, { picks }), null); }
      const same = m.counterfactual === 'remove' ? true : JSON.stringify(on.chars) === JSON.stringify(off.chars);
      // a remove-mode "off" record is the lift record of skillreport.js: it has no per-seat bankruptcy flags (bk null), so the victim harm needs the swap mode
      const sideOf = r => ({ ph: r.phase, w: r.winner, wt: r.winTeam === undefined ? null : r.winTeam, r: r.round, bk: r.out ? r.out.slice(0, on.players) : null, rf: r.refused || 0 });
      lines.push(JSON.stringify({ i, ep: task.ep, sk: task.skill, f: pl.f, n: on.players, tm: on.teams ? on.teams.slice(0, on.players) : null, ch: on.chars.slice(0, on.players), on: sideOf(on), off: sideOf(off),
        uOn: useOf(on, pl.f, task.skill), cm: same ? 0 : 1 })); bump(2);
    }
  } else throw new Error('unknown stage ' + task.stage);
  return lines;
}
function runTask(m, dir, task, tick) {
  const lines = playChunk(m, task, tick), f = chunkFile(dir, task);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', lines.length ? lines.join('\n') + '\n' : '');
  fs.renameSync(f + '.tmp', f);
}

// ── task lists ──
function chunksOf(prefix, board, total, size, units, extra = {}, start = 0) {
  const out = [];
  for (let from = start; from < total; from += size) { const k = Math.floor(from / size), to = Math.min(from + size, total); out.push(Object.assign({ id: `${prefix}-${board}${extra.skill ? '-' + extra.skill : ''}${extra.ep ? '-' + extra.ep : ''}-${pad(k)}`, stage: prefix, board, from, to, units: (to - from) * units }, extra)); }
  return out;
}
function tasksStage1(m) { const t = []; for (const b of m.boards) t.push(...chunksOf('s1', b, m.games, m.chunk, 1)); for (const b of m.boards) if (m.sanity) t.push(...chunksOf('sa', b, m.sanity, Math.max(1, Math.ceil(m.chunk / 4)), 3)); return t; }
// stage 2 streams: (board, edge skill); played in WAVES of `roundPairs` pairs (default 400), each wave in chunks of `s2Sub` pairs; after a wave the paired CI decides whether the stream stops.
// The candidate list is plan2.json (ranked, made once from the regression) cut to --edge-max, minus --drop-skill, plus --add-skill.
const s2Sub = m => m.s2Sub || Math.max(1, Math.ceil(m.chunk / 2));
function effectivePlan(m, plan) {
  const out = {}, same = (e, b, sk) => e.skill === sk && (!e.board || e.board === b);
  for (const b of m.stage2Boards || []) {
    const list = ((plan && plan[b]) || []).slice(0, m.edgeMax).filter(e => !(m.dropSkills || []).some(d => same(d, b, e.skill)));
    for (const ad of m.addSkills || []) if ((!ad.board || ad.board === b) && !list.some(e => e.skill === ad.skill)) list.push({ skill: ad.skill, reason: 'added by tune' });
    out[b] = list;
  }
  return out;
}
const stage2Streams = (m, plan) => { const out = [], eff = effectivePlan(m, plan); for (const b of m.stage2Boards || []) for (const e of eff[b] || []) out.push({ board: b, skill: e.skill }); return out; };
const streamKey = st => st.board + '/' + st.skill;
const s2RoundTasks = (m, st, r, ep) => chunksOf('s2', st.board, Math.min((r + 1) * m.roundPairs, m.pairs), s2Sub(m), 2, { skill: st.skill, ep: ep || m.current }, r * m.roundPairs);
// every chunk of every wave of the current epoch (the upper bound of the stage, used by status)
function tasksStage2(m, plan) { const t = [], rounds = Math.ceil(m.pairs / m.roundPairs); for (const st of stage2Streams(m, plan)) for (let r = 0; r < rounds; r++) t.push(...s2RoundTasks(m, st, r)); return t; }
const stopTh = m => Object.assign({}, CS.THRESHOLDS, m.halfWidth !== undefined ? { stopHalfWidth: m.halfWidth } : {});
// does the paired CI of a stream (pairs i < upTo of one epoch) decide its verdict with margin? → { pairs, reason | null }
function streamDecision(m, dir, st, upTo, ep) {
  const pr = CS.pairedOf(readChunks(dir, `s2-${st.board}-${st.skill}-${ep}-`).filter(p => p.i < upTo));
  return { pairs: pr.n, reason: pr.n >= m.roundPairs ? CS.earlyStopReason(pr.ci, stopTh(m)) : null };
}
const isDone = (dir, task) => fs.existsSync(chunkFile(dir, task));

// ── files ──
const campaignDir = (out, id) => path.join(out, 'campaign-' + id);
const manifestPath = dir => path.join(dir, 'manifest.json');
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2) + '\n'); fs.renameSync(f + '.tmp', f); };
function latestId(out) {
  if (!fs.existsSync(out)) return null;
  const ids = fs.readdirSync(out).filter(d => d.startsWith('campaign-') && fs.existsSync(manifestPath(path.join(out, d)))).map(d => ({ id: d.slice(9), at: readJson(manifestPath(path.join(out, d))).createdAt }));
  ids.sort((a, b) => (a.at < b.at ? 1 : -1));
  return ids.length ? ids[0].id : null;
}
function logTo(dir) { const f = path.join(dir, 'campaign.log'); return msg => { try { fs.appendFileSync(f, `${ts()} ${msg}\n`); } catch (e) { /* log only */ } }; }
function readChunks(dir, prefix) {
  const d = path.join(dir, 'chunks'), out = [];
  if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d).sort()) { if (!f.startsWith(prefix) || !f.endsWith('.jsonl')) continue; for (const line of fs.readFileSync(path.join(d, f), 'utf8').split('\n')) if (line) out.push(JSON.parse(line)); }
  return out;
}
function readTiming(dir) { const f = path.join(dir, 'timing.jsonl'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; }
function cleanTmp(dir) { const d = path.join(dir, 'chunks'); if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.tmp')) fs.rmSync(path.join(d, f), { force: true }); }

// ── the run loop (orchestrator) ──
const fmtDur = s => { if (!isFinite(s)) return '?'; s = Math.round(s); const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60); return h ? `${h}h${pad(mi, 2)}m` : mi ? `${mi}m${pad(s % 60, 2)}s` : `${s}s`; };
let current = null; // finish function of the running queue (SIGINT stops it)
process.on('SIGINT', () => { if (current) current({ status: 'interrupted', message: 'interrupted: run `resume` to continue (finished chunks are kept)' }); else process.exit(130); });
// plays the pending tasks with `jobs` worker processes → { status: 'done' | 'stopped' | 'disk' | 'error', message? }
function runQueue(m, dir, tasks, o, label) {
  cleanTmp(dir);
  const queue = tasks.filter(t => !isDone(dir, t)), log = o.log;
  const totalUnits = queue.reduce((s, t) => s + t.units, 0);
  if (!queue.length) return Promise.resolve({ status: 'done', played: 0 });
  const jobs = Math.max(1, Math.min(o.jobs, queue.length)), workers = [], nChunks = queue.length;
  let unitsDone = 0, chunksDone = 0, stopping = null, exited = 0, lastPrint = 0, lastLog = 0, closed = false;
  const t0 = Date.now(), tty = process.stderr.isTTY;
  log(`${label}: ${queue.length} chunks, ${totalUnits} games, ${jobs} jobs`);
  return new Promise(resolve => {
    const finish = res => { if (closed) return; closed = true; current = null; clearInterval(timer); for (const w of workers) { try { w.kill('SIGKILL'); } catch (e) { /* gone */ } } cleanTmp(dir); if (tty) process.stderr.write('\n'); resolve(Object.assign({ played: chunksDone }, res)); };
    const line = () => {
      const part = workers.reduce((s, w) => s + (w.partial || 0), 0), done = unitsDone + part, el = (Date.now() - t0) / 1000, rate = el > 0 ? done / el : 0, eta = rate > 0 ? (totalUnits - done) / rate : Infinity;
      return `${label}: ${done}/${totalUnits} games (${(100 * done / totalUnits).toFixed(1)}%)  ${rate.toFixed(2)} games/s  elapsed ${fmtDur(el)}  ETA ${fmtDur(eta)}  chunks ${chunksDone}/${nChunks}`;
    };
    const timer = setInterval(() => {
      const now = Date.now();
      if (tty) process.stderr.write('\r' + line() + '   '); else if (now - lastPrint > 15000) { process.stderr.write(line() + '\n'); lastPrint = now; }
      if (now - lastLog > 60000) { log(line()); lastLog = now; }
    }, 1000);
    const pump = w => {
      if (stopping) return;
      if (freeGb(dir) < o.minFreeGb) { stopping = 'disk'; log(`disk guard: less than ${o.minFreeGb} GB free`); return settle(); }
      const t = queue.shift();
      if (!t) { w.proc.send({ quit: true }); return; }
      w.task = t; w.partial = 0; w.t0 = Date.now(); w.proc.send({ task: t });
    };
    const settle = () => { if (stopping) { const idle = workers.every(w => !w.task); if (idle || stopping === 'stop') finish(stopping === 'disk' ? { status: 'disk', message: `less than ${o.minFreeGb} GB free: stopped; free space and run resume` } : { status: 'stopped', message: 'stopped (test hook --stop-after-chunks)' }); } };
    for (let k = 0; k < jobs; k++) {
      const proc = fork(__filename, ['--worker', '--dir', dir], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }), w = { proc, task: null, partial: 0 };
      if (o.nice) { try { os.setPriority(proc.pid, o.nice); } catch (e) { /* not allowed: run at normal priority */ } }
      workers.push(w);
      proc.on('message', msg => {
        if (msg.ready) return pump(w);
        if (msg.p !== undefined) { w.partial = msg.p; return; }
        if (msg.error) { log(`worker error on ${w.task && w.task.id}: ${msg.error}`); return finish({ status: 'error', message: `worker error on ${w.task && w.task.id}: ${msg.error}` }); }
        if (msg.done) {
          const t = w.task, wall = Date.now() - w.t0; w.task = null; w.partial = 0; unitsDone += t.units; chunksDone++;
          fs.appendFileSync(path.join(dir, 'timing.jsonl'), JSON.stringify({ id: t.id, stage: t.stage, board: t.board, units: t.units, wallMs: wall, jobs }) + '\n');
          if (o.stopAfter && chunksDone >= o.stopAfter) { stopping = 'stop'; return finish({ status: 'stopped', message: 'stopped (test hook --stop-after-chunks)' }); }
          if (stopping) return settle();
          pump(w);
        }
      });
      proc.on('exit', code => { exited++; if (closed) return; if (w.task && !stopping) { log(`worker died on ${w.task.id} (code ${code})`); finish({ status: 'error', message: `a worker died (code ${code}) on ${w.task.id}` }); } else if (exited === workers.length) finish({ status: stopping ? (stopping === 'disk' ? 'disk' : 'stopped') : 'done' }); });
    }
    current = finish;
  });
}
// worker process: waits for tasks over IPC
function workerMain(dir) {
  const m = readJson(manifestPath(dir)), send = x => { try { process.send(x); } catch (e) { process.exit(0); } };
  process.on('disconnect', () => process.exit(0)); // the orchestrator is gone: stop quietly
  process.on('message', msg => {
    if (msg.quit) { process.exit(0); }
    if (msg.task) {
      try { let last = 0; runTask(m, dir, msg.task, u => { if (u - last >= 2 || u === msg.task.units) { last = u; send({ p: u }); } }); send({ done: msg.task.id }); } catch (e) { send({ error: e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e) }); }
    }
  });
  send({ ready: true });
}

// ── lock ──
function takeLock(dir) {
  const f = path.join(dir, 'run.lock');
  if (fs.existsSync(f)) { const pid = Number(fs.readFileSync(f, 'utf8')); let alive = false; try { process.kill(pid, 0); alive = true; } catch (e) { alive = false; } if (alive && pid !== process.pid) throw new Error(`this campaign is already running (pid ${pid}); stop it first (Ctrl-C in its terminal)`); }
  fs.writeFileSync(f, String(process.pid));
  const drop = () => { try { if (fs.existsSync(f) && Number(fs.readFileSync(f, 'utf8')) === process.pid) fs.rmSync(f); } catch (e) { /* ignore */ } };
  process.on('exit', drop);
  return drop;
}

// ── analysis ──
function skillKind(ctx, id) { const d = ctx.T.SKILLS.byId[id]; return d ? d.kind : 'passive'; }
// per-skill rows of a board from its stage-1 records (regression + usage); pair data is added by buildAnalysis
// constant behind each character ability (BALANCE of the engine; D15: values only, direction kept). up: +1 = a larger value makes the character stronger (assumed; check the
// effect in docs/design/team-skills.md before applying), -1 = smaller is stronger, 0 = direction not obvious. count: whole number, step 1
const CHAR_LEVERS = { banker: ['BANKER_RATE', 1], robber: ['ROB_RATE', 1], robin: ['ROBIN_RATE', 1], charmer: ['CHARM_CHANCE', 1], gambler: ['GAMBLER_CHANCE', 0], avenger: ['AVENGER_BACK', 1], wizard: ['WIZARD_CHANCE', 1],
  fairy: ['FAIRY_OFF', 1], chef: ['CHEF_BONUS', 1], racer: ['RACER_ROLLS', 1, 'count'], phoenix: ['PHOENIX_MULT', 1], mc: ['MC_MULT', 1], boss: ['BOSS_OFF', 1], rich: ['RICH_BONUS', 1], diva: ['DIVA_MULT', 1], tourist: ['TOURIST_OFF', 1],
  monkey: ['MONKEY_PAY', 1], dancer: ['DANCER_CHANCE', 1], landlord: ['LANDLORD_CHANCE', 1], hacker: ['HACK_CHANCE', 1], pilot: ['PILOT_LAPS', 0, 'count'], investor: ['INVESTOR_RATE', 1], cashier: ['CASHIER_CUT', 1],
  collector: ['COLLECTOR_BONUS', 1], lawyer: ['LAWYER_FINE', 0], police: ['POLICE_CHANCE', 1], journalist: ['SCOOP_PAY', 1], insurer: ['INSURE_PREMIUM', 0], partier: ['PARTIER_CHANCE', 1], detective: ['MAGNET_RANGE', 1, 'count'] };
// candidate files already in balance/config/candidates that override a constant
function pendingCandidates(key) {
  const d = path.join(ROOT, 'balance', 'config', 'candidates'), out = [];
  try { for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) { const j = readJson(path.join(d, f)), o = overridesOf(j); if (o && key in o) out.push(`${f.slice(0, -5)}=${o[key]}`); } } catch (e) { /* none */ }
  return out;
}
function charLever(T, char, verdict) {
  const dir = verdict === 'quá mạnh' || verdict === 'mạnh' ? -1 : verdict === 'yếu' || verdict === 'có hại' ? 1 : 0;
  const L = CHAR_LEVERS[char]; if (!dir || !L) return null;
  const [key, up, count] = L, v = T.BAL[key]; if (typeof v !== 'number') return null;
  if (up === 0) return `${key} (hiện ${v}): chưa rõ hướng, cần xem luật nhân vật trước khi đề xuất giá trị`;
  const sign = dir * up; let nv;
  if (count) nv = v + sign; else if (/_MULT$/.test(key)) nv = Math.round((1 + (v - 1) * (1 + 0.2 * sign)) * 100) / 100; else nv = Math.round(v * (1 + 0.2 * sign) * 1000) / 1000;
  if (/(RATE|CHANCE|OFF|CUT|BACK|BONUS)$/.test(key) && v <= 1) nv = Math.min(1, nv);
  if (nv <= 0 || nv === v) return null;
  const pend = pendingCandidates(key);
  return `${dir < 0 ? 'làm yếu' : 'làm mạnh'}: ${key} ${v} → ${nv}${pend.length ? `; ứng viên sẵn: ${pend.join(', ')} (\`--candidate balance/config/candidates/<id>.json\`)` : ''}`;
}
function charRows(ctx, recs, reg, th) {
  const fin = recs.filter(CS.finished), tally = {};
  for (const r of fin) for (let s = 0; s < r.n; s++) { const c = r.ch[s]; if (!c) continue; const t = (tally[c] = tally[c] || { sg: 0, act: 0, ev: 0 }); t.sg++; const kinds = St.ABILITIES.filter(a => a.char === c).map(a => a.kind); const ab = (r.ab && r.ab[s]) || {}; let n = 0; for (const k of kinds) n += ab[k] || 0; if (n > 0) t.act++; t.ev += n; }
  return (reg.chars || []).map(c => {
    const t = tally[c.char] || { sg: 0, act: 0, ev: 0 }, hasEvents = St.ABILITIES.some(a => a.char === c.char), ci = [c.effect - CS.Z95 * c.se, c.effect + CS.Z95 * c.se];
    const row = { id: c.char, name: (ctx.T.CHARS.find(x => x.id === c.char) || {}).name || c.char, held: c.seatGames, lift: c.effect, se: c.se, ci, activation: hasEvents && t.sg ? t.act / t.sg : null, eventsPerGame: hasEvents && t.sg ? t.ev / t.sg : null, noEvent: !hasEvents };
    row.verdict = CS.verdictOf({ lift: row.lift, ci, held: row.held, usage: null, kind: 'passive', botLimited: false }, th);
    row.confidence = CS.confidenceOf(ci, row.verdict, th);
    row.lever = charLever(ctx.T, c.char, row.verdict);
    return row;
  });
}
function regressionRows(ctx, recs) {
  const reg = CS.regress(recs, { pool: ctx.pool, team: ctx.team }), rows = [];
  for (const id of ctx.pool) {
    const r = reg.skills.get(id) || { lift: null, se: null, ci: null, held: 0 }, u = CS.usageOf(recs, id), d = ctx.T.SKILLS.byId[id];
    rows.push({ id, name: d ? d.nameVi : id, kind: skillKind(ctx, id), botLimited: BOT_LIMITED[id] || null, held: u.held, usage: u.share, usePerGame: u.perGame, lift: r.lift, se: r.se, ci: r.ci });
  }
  return { reg, rows };
}
function planEdge(m, dir) {
  const plan = {};
  for (const b of m.stage2Boards || []) {
    const ctx = boardCtx(m, b), recs = readChunks(dir, `s1-${b}-`);
    const { rows } = regressionRows(ctx, recs);
    plan[b] = CS.selectEdge(rows, CS.THRESHOLDS, 12);
  }
  return plan;
}
function sanityOf(lines) {
  const won = (l, side) => (Array.isArray(l.tm) ? Number.isInteger(l[side].wt) && l.tm[l.f] === l[side].wt : l[side].w === l.f);
  const ok = lines.filter(l => l.A.ph === 'over' && l.B.ph === 'over' && l.C.ph === 'over');
  const pr = (a, b) => { const r = pairedRate(ok.map(l => +won(l, a)), ok.map(l => +won(l, b)), CS.Z95); return { n: r.n, rateA: r.rateA, rateB: r.rateB, lift: r.diff, ci: r.ci }; };
  const mean = (f) => (ok.length ? ok.reduce((s, l) => s + f(l), 0) / ok.length : null);
  return { games: lines.length, finished: ok.length, hardSkillsVsBuiltin: pr('A', 'B'), hardNoSkillsVsBuiltin: pr('A', 'C'), hardSkillsVsNoSkills: pr('C', 'B'),
    focalBankruptcy: { builtin: mean(l => (l.A.bk[l.f] ? 1 : 0)), hardSkills: mean(l => (l.B.bk[l.f] ? 1 : 0)), hardNoSkills: mean(l => (l.C.bk[l.f] ? 1 : 0)) },
    refused: lines.reduce((s, l) => s + (l.A.rf || 0) + (l.B.rf || 0) + (l.C.rf || 0), 0), usesPerGameHardSkills: mean(l => l.B.u) };
}
function buildAnalysis(dir) {
  const m = readJson(manifestPath(dir)), boards = {}, base = m.baseEpoch;
  const planFile = path.join(dir, 'plan2.json'), plan2 = fs.existsSync(planFile) ? effectivePlan(m, readJson(planFile)) : {};
  const stf = path.join(dir, 'stage2-status.json'), stAll = fs.existsSync(stf) ? readJson(stf) : {};
  const th = stopTh(m), closed = fs.existsSync(path.join(dir, 'DONE'));
  for (const b of m.boards) {
    const ctx = boardCtx(m, b), recs = readChunks(dir, `s1-${b}-`).sort((x, y) => x.i - y.i);
    if (!recs.length) { boards[b] = { key: b, label: BOARDS[b].label, games: 0, skills: [], epochs: [], note: 'no stage 1 games finished yet' }; continue; }
    const { reg, rows } = regressionRows(ctx, recs), pairs = readChunks(dir, `s2-${b}-`);
    // pair lines grouped by epoch and skill: games of different epochs are never added together
    const byEp = new Map();
    for (const p of pairs) { const e = p.ep || base; if (!byEp.has(e)) byEp.set(e, new Map()); const sm = byEp.get(e); if (!sm.has(p.sk)) sm.set(p.sk, []); sm.get(p.sk).push(p); }
    const bySkill = byEp.get(base) || new Map();
    const fin = recs.filter(CS.finished), seatGames = fin.reduce((s, r) => s + r.n, 0);
    const skills = rows.map(r => {
      const pr = bySkill.has(r.id) ? CS.pairedOf(bySkill.get(r.id)) : null, usePair = pr && pr.n >= 200;
      const final = usePair && pr.lift !== null ? { lift: pr.lift, ci: pr.ci, basis: m.counterfactual === 'remove' ? 'paired (remove)' : 'paired (swap)' } : { lift: r.lift, ci: r.ci, basis: 'regression' };
      const row = Object.assign({}, r, { regression: { lift: r.lift, se: r.se, ci: r.ci }, paired: pr, lift: final.lift, ci: final.ci, basis: final.basis });
      row.verdict = CS.verdictOf({ lift: final.lift, ci: final.ci, held: r.held, usage: r.usage, kind: r.kind, botLimited: !!r.botLimited });
      row.confidence = CS.confidenceOf(final.ci, row.verdict, th);
      row.lever = CS.leverFor(ctx.T.SKILLS, r.id, row.verdict);
      row.interaction = reg.interact ? reg.interact.get(r.id) : null;
      row.mate = reg.mates && reg.mates.get(r.id) ? reg.mates.get(r.id) : null;
      row.edge = (plan2[b] || []).some(e => e.skill === r.id);
      return row;
    });
    const characters = charRows(ctx, recs, reg, th);
    const interactions = [].concat(...[...(reg.interact ? reg.interact.entries() : [])].map(([id, x]) => x.strongest.map(c => Object.assign({ skill: id }, c)))).sort((x, y) => Math.abs(y.z) - Math.abs(x.z)).slice(0, 8);
    const balance = { skills: CS.balanceOf(skills), characters: CS.balanceOf(characters) };
    const epochs = [...byEp.keys()].map(e => ({ ep: e, base: e === base, current: e === m.current, candidates: ((m.epochs[e] || {}).config || {}).candidates ? m.epochs[e].config.candidates.map(c => c.name) : [], botWeights: ((m.epochs[e] || {}).config || {}).botWeights || {},
      skills: [...byEp.get(e).entries()].map(([id, l]) => Object.assign({ id }, CS.pairedOf(l))).sort((x, y) => (x.id < y.id ? -1 : 1)) }));
    const sanity = readChunks(dir, `sa-${b}-`);
    boards[b] = { key: b, label: BOARDS[b].label, board: BOARDS[b].board, games: recs.length, finished: fin.length, unfinished: recs.length - fin.length,
      avgRounds: fin.length ? fin.reduce((s, r) => s + r.r, 0) / fin.length : null, bankruptcyRate: seatGames ? fin.reduce((s, r) => s + r.bk.filter(Boolean).length, 0) / seatGames : null,
      refused: recs.reduce((s, r) => s + (r.rf || 0), 0), obs: reg.obs, clusters: reg.clusters, params: reg.p, skills, characters, interactions, balance, topChars: reg.topChars || [], seats: reg.seats || [],
      sanity: sanity.length ? sanityOf(sanity) : null, pool: ctx.pool, edge: plan2[b] || [], stage2: Object.fromEntries(Object.entries(stAll[base] || {}).filter(([k]) => k.startsWith(b + '/')).map(([k, v]) => [k.slice(b.length + 1), v])), epochs };
  }
  return { manifest: m, boards, closed };
}

// ── time projection ──
// CPU seconds of a plan from seconds per game: stage 1 + sanity on every board, stage 2 (worst case: no early stop) on the stage-2 boards only
function cpuModel(spg, boards, stage2Boards, { games, sanity, pairs, edge }) {
  let s1 = 0, s2 = 0;
  for (const b of boards) if (spg[b]) s1 += (games + 3 * sanity) * spg[b];
  for (const b of stage2Boards) if (spg[b]) s2 += edge * pairs * 2 * spg[b];
  return { s1, s2 };
}
function projection(m, timing, jobsFull) {
  const by = {};
  for (const t of timing) { by[t.board] = by[t.board] || { cpu: 0, units: 0 }; by[t.board].cpu += t.wallMs / 1000; by[t.board].units += t.units; }
  const spg = {}; for (const b of Object.keys(by)) spg[b] = by[b].cpu / by[b].units;
  const cpuTot = Object.values(by).reduce((s, x) => s + x.cpu, 0), unitsTot = Object.values(by).reduce((s, x) => s + x.units, 0);
  const sess = (m.sessions || []).reduce((s, x) => s + (x.wallMs || 0), 0) / 1000;
  // efficiency = CPU seconds used / (jobs x wall); a short run is dominated by its tail (the last chunks), so below 5 minutes of wall time 85% is assumed
  const jobs = m.jobs || 1, measured = sess > 0 ? Math.min(1, cpuTot / (jobs * sess)) : 1, eff = sess >= 300 ? Math.max(0.5, measured) : 0.85;
  const F = DEFAULTS.full, edge = m.edgeMax === undefined ? 3 : m.edgeMax, s2b = (m.stage2Boards || DEFAULT_STAGE2_BOARDS).filter(b => m.boards.includes(b));
  const wall = c => c / (jobsFull * eff), plan = Object.assign({}, F, { edge });
  const full = cpuModel(spg, m.boards, s2b, plan), pilot = cpuModel(spg, m.boards, [], { games: DEFAULTS.pilot.games, sanity: DEFAULTS.pilot.sanity, pairs: 0, edge: 0 });
  return { secondsPerGame: spg, gamesPerSecondWall: sess > 0 ? unitsTot / sess : null, efficiency: eff, measuredEfficiency: measured, jobsMeasured: jobs, jobsAssumed: jobsFull,
    stage1WallSeconds: wall(full.s1), waveWallSeconds: wall(s2b.reduce((c, b) => c + (spg[b] || 0), 0) * edge * m.roundPairs * 2), stage2WallSeconds: wall(full.s2), fullWallSeconds: wall(full.s1 + full.s2), pilotWallSeconds: wall(pilot.s1), stage2Boards: s2b,
    byEdgeMax: Object.fromEntries([0, 1, 2, 3, 4, 6].map(e => [e, wall(cpuModel(spg, m.boards, s2b, Object.assign({}, plan, { edge: e })).s2)])),
    assumption: `stage 1: ${F.games} games + ${F.sanity} sanity (x3) per board; stage 2: ${edge} edge skills x up to ${F.pairs} pairs x 2 games on ${s2b.join(', ') || '(no board)'}, worst case without early stop` };
}

// ── report ──
const pp = x => (x === null || x === undefined ? '-' : (x >= 0 ? '+' : '') + (100 * x).toFixed(1));
const ciPp = c => (c ? `[${pp(c[0])}, ${pp(c[1])}]` : '-');
const pct = (x, d = 0) => (x === null || x === undefined ? '-' : (100 * x).toFixed(d) + '%');
const tbl = (head, rows) => ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + r.map(x => (x === null || x === undefined ? '-' : x)).join(' | ') + ' |')].join('\n');

function header(m, timing) {
  const sess = m.sessions || [], wall = sess.reduce((s, x) => s + (x.wallMs || 0), 0) / 1000;
  return { id: m.id, kind: m.kind, createdAt: m.createdAt, commit: m.git && m.git.sha, branch: m.git && m.git.branch, dirtyFiles: m.git ? m.git.dirty.length : null, seed: m.seed, boardSeeds: m.boardSeeds, boards: m.boards,
    gamesPerBoard: m.games, pairsPerEdgeSkill: m.pairs, sanityGames: m.sanity, chunk: m.chunk, counterfactual: m.counterfactual, hardSkillPicks: m.hardSkillPicks, characters: m.characters,
    botSpec: botSpec(m), botWeights: Object.assign({}, Strategic.WEIGHTS, m.botWeights || {}), powerSd: m.powerSd, codeHash: m.codeHash, node: m.node, cpus: m.cpus, jobs: m.jobs, wallSeconds: wall,
    gamesPlayed: timing.reduce((s, t) => s + t.units, 0), sessions: sess.length, botLimited: BOT_LIMITED };
}
function renderMarkdown(A, timing) {
  const m = A.manifest, H = header(m, timing), o = [];
  o.push(`# Balance campaign ${m.id} (${m.kind})`, '');
  o.push('## Config (reproducible)', '');
  o.push(`- commit \`${H.commit || '?'}\` (${H.branch || '?'})${H.dirtyFiles ? `, **working tree was dirty** (${H.dirtyFiles} changed files at the start)` : ''}; code hash \`${H.codeHash}\`; node ${H.node}; ${H.cpus} cores, ${H.jobs} jobs`);
  o.push(`- seed ${H.seed}; board seeds ${JSON.stringify(H.boardSeeds)}; games per board ${H.gamesPerBoard}, sanity games ${H.sanityGames}, max pairs per edge skill ${H.pairsPerEdgeSkill} on ${(m.stage2Boards || []).join(', ') || '-'} (${H.counterfactual} counterfactual, rounds of ${m.roundPairs || '-'} pairs, early stop ${m.earlyStop ? 'on' : 'off'})`);
  o.push(`- bot: Hard \`${H.botSpec}\` at every seat; skills: ${H.hardSkillPicks} (2 per seat, hidden skills out, team skills in Team Mode only, no duplicate in a seat); characters: ${H.characters}; **POWER sd = ${H.powerSd}**`);
  o.push(`- bot weights: \`${JSON.stringify(H.botWeights)}\``);
  o.push(`- played ${H.gamesPlayed} games in ${fmtDur(H.wallSeconds)} of wall time (${H.sessions} session${H.sessions === 1 ? '' : 's'}); Node sync only (no Worker needed)`);
  if (m.projection) { const p = m.projection; o.push(`- time on this machine (${p.jobsMeasured} jobs, efficiency ${(100 * p.efficiency).toFixed(0)}%): ${(p.gamesPerSecondWall || 0).toFixed(2)} games/s; projected FULL run with ${p.jobsAssumed} jobs: ~${fmtDur(p.fullWallSeconds)} (stage 1 alone ~${fmtDur(p.stage1WallSeconds)}); seconds per game ${Object.entries(p.secondsPerGame).map(([b, s]) => `${b} ${s.toFixed(2)}`).join(', ')}`); }
  const waveNote = m.kind === 'full' ? `stage 2: ${m.stage2Boards.join(', ') || '-'}; ${A.closed ? '**campaign closed with finalize**' : 'campaign still open'}; waves of ${m.roundPairs} pairs, cap ${m.pairs}, early stop half-width ${(100 * (m.halfWidth === undefined ? CS.THRESHOLDS.stopHalfWidth : m.halfWidth)).toFixed(1)} pp. 'Độ chắc': đã chắc = decided with margin, tạm = decided by the point estimate while the CI still crosses a threshold, chưa đủ dữ liệu = too wide or not measurable.` : 'pilot (stage 1 only)';
  o.push(`- ${waveNote}`);
  o.push('', '## Balanced?', '', `Criterion (per board, skills and characters separately, measurable rows only): every point lift within +-${100 * CS.BALANCE.band} pp of the mean, no CI lower bound above mean +${100 * CS.BALANCE.hi} pp, no CI upper bound below mean ${100 * CS.BALANCE.lo} pp, and the standard deviation of the lifts <= ${100 * CS.BALANCE.sd} pp (the sd includes sampling noise, so a short run looks less balanced than it is).`, '');
  const bal = [];
  for (const b of m.boards) for (const g of ['skills', 'characters']) { const x = A.boards[b].balance && A.boards[b].balance[g]; if (x) bal.push([b, g, x.n, x.mean === null ? '-' : pp(x.mean), x.sd === null ? '-' : (100 * x.sd).toFixed(1), x.ok === null ? 'chưa đo đủ' : x.ok ? 'có' : 'chưa', x.offenders.map(f => `${f.id} (${f.why})`).join('; ') || '-']); }
  const known = bal.filter(r => r[5] !== 'chưa đo đủ');
  o.push(`**cân bằng: ${known.length && known.every(r => r[5] === 'có') ? 'có' : 'chưa'}**`, '', tbl(['Board', 'Group', 'n', 'Mean lift pp', 'SD pp', 'Cân bằng', 'Offenders'], bal));
  o.push('', '## How to read', '');
  o.push('- **Regression lift** = linear probability model of "my seat (Team Mode: my team) won" on skill indicators, character fixed effects, seat and table-size controls; standard errors clustered by game. Skill effects are deviations from the average skill of the pool: +3 pp = wins 3 pp more often than a seat with an average skill.');
  o.push(`- **Paired lift** (edge skills only) = same game played twice, the focal seat holds the skill ("on") or ${m.counterfactual === 'remove' ? 'loses it ("off", the skill is removed)' : 'another random skill of the pool ("off", swap)'}; ${m.counterfactual === 'remove' ? 'this is the value against holding one skill, not against an average skill' : 'same scale as the regression'}. 95% Newcombe interval.`);
  o.push(`- **Verdict** from the lift used (paired when there are >= 200 pairs, else regression): quá mạnh = CI lower bound >= +4 pp; mạnh = point >= +3 pp; có hại = CI upper < 0; yếu = CI upper <= +1 pp; else ổn. \`không đo được / bot hạn chế\` = fewer than ${CS.THRESHOLDS.minHeld} holder-games, an ACTIVE skill used by fewer than ${CS.THRESHOLDS.minUsage * 100}% of its holders, or a skill in the bot-limited list. Passive skills are not judged on usage (the bot does not have to use them).`);
  o.push(`- Bot-limited (Hard has no rule, built-in fallback): ${Object.entries(BOT_LIMITED).map(([k, v]) => `${k} (${v})`).join('; ')}. ${GENERAL_LIMIT}`);
  for (const b of m.boards) {
    const B = A.boards[b];
    o.push('', `## ${B.label} (${b})`, '');
    if (!B.games) { o.push('_No games finished yet._'); continue; }
    o.push(`- ${B.games} games (${B.finished} finished, ${B.unfinished} unfinished), average ${B.avgRounds ? B.avgRounds.toFixed(1) : '-'} rounds, bankruptcy rate ${pct(B.bankruptcyRate, 1)} of seat-games, refused actions ${B.refused}, regression on ${B.obs} seat-games / ${B.clusters} games / ${B.params} parameters`);
    if (B.sanity) {
      const s = B.sanity, row = (n, x) => [n, x.n, pct(x.rateA, 1), pct(x.rateB, 1), pp(x.lift) + ' pp', ciPp(x.ci)];
      o.push('', '### Sanity (one focal seat, others built-in, paired)', '', tbl(['Comparison', 'Pairs', 'Rate A', 'Rate B', 'Lift', '95% CI'], [row('Hard with skills vs built-in', s.hardSkillsVsBuiltin), row('Hard without skills vs built-in', s.hardNoSkillsVsBuiltin), row('Hard with skills vs Hard without', s.hardSkillsVsNoSkills)]));
      o.push('', `Refused actions in sanity: ${s.refused}; focal bankruptcy builtin ${pct(s.focalBankruptcy.builtin, 1)}, Hard+skills ${pct(s.focalBankruptcy.hardSkills, 1)}, Hard no skills ${pct(s.focalBankruptcy.hardNoSkills, 1)}; skill uses per Hard game ${s.usesPerGameHardSkills === null ? '-' : s.usesPerGameHardSkills.toFixed(2)}.`);
    }
    const order = { 'quá mạnh': 0, 'mạnh': 1, 'có hại': 2, 'yếu': 3, 'ổn': 4 }, ord = r => (order[r.verdict] === undefined ? 5 : order[r.verdict]);
    const sk = B.skills.slice().sort((a, b2) => ord(a) - ord(b2) || (b2.lift || 0) - (a.lift || 0));
    o.push('', '### Skills', '', tbl(['Skill', 'Verdict', 'Held', 'Used by', 'Uses/holder', 'Regression lift pp [95% CI]', 'Paired lift pp [95% CI] (pairs)', 'Winner changes', 'Victim bankr. Δ pp', 'Edge', 'Độ chắc'],
      sk.map(r => [`${r.id} (${r.name})`, r.verdict, r.held, pct(r.usage), r.usePerGame === null ? '-' : r.usePerGame.toFixed(2), `${pp(r.regression.lift)} ${ciPp(r.regression.ci)}`,
        r.paired ? `${pp(r.paired.lift)} ${ciPp(r.paired.ci)} (${r.paired.n})` : '-', r.paired ? pct(r.paired.winnerChange) : '-', r.paired && r.paired.victimBankruptcyDelta !== null ? pp(r.paired.victimBankruptcyDelta) : '-', r.edge ? 'yes' : '', r.confidence])));
    const flagged = sk.filter(r => r.lever || r.verdict === 'không đo được / bot hạn chế');
    if (flagged.length) { o.push('', '### Flagged skills and suggested levers', ''); for (const r of flagged) o.push(`- **${r.id} (${r.name})**: ${r.verdict}${r.botLimited ? ` [bot-limited: ${r.botLimited}]` : ''}${r.lever ? `; ${r.lever}` : ''}${r.verdict === 'không đo được / bot hạn chế' && !r.botLimited ? `; held ${r.held} times, used by ${pct(r.usage)}` : ''}`); }
    if (B.edge.length) o.push('', `Edge skills sent to the paired stage: ${B.edge.map(e => `${e.skill} (${e.reason}${B.stage2[e.skill] ? `; ${B.stage2[e.skill].pairs} pairs, ${B.stage2[e.skill].stopped ? 'stopped early: ' + B.stage2[e.skill].stopped : 'ran to the pair limit'}` : ''})`).join('; ')}.`);
    o.push('', '### Characters (character fixed effects of the regression, pp vs the average character)', '', tbl(['Character', 'Verdict', 'Seat-games', 'Lift pp [95% CI]', 'Độ chắc', 'Ability fired in', 'Events/game', 'Lever'],
      B.characters.map(c => [`${c.id} (${c.name})`, c.verdict, c.held, `${pp(c.lift)} ${ciPp(c.ci)}`, c.confidence, c.noEvent ? 'no event (always-on)' : pct(c.activation), c.eventsPerGame === null ? '-' : c.eventsPerGame.toFixed(2), c.lever || '-'])));
    o.push('', '### Interactions', '', `Top character x skill interactions (mean residual of the seats holding the skill with that character, |z| largest, n >= 30): ${B.interactions.map(c => `${c.skill}+${c.char} ${pp(c.resid)} pp (n ${c.n}, z ${c.z.toFixed(1)})`).join('; ') || '-'}.`, '',
      tbl(['Skill', ...B.topChars.map(c => `with ${c} (n, resid pp)`), 'Strongest cells (char n resid pp)'], B.skills.map(r => [r.id, ...(r.interaction ? r.interaction.top : []).map(c => (c.n ? `${c.n}, ${pp(c.resid)}` : '-')), r.interaction ? r.interaction.strongest.map(c => `${c.char} ${c.n} ${pp(c.resid)}`).join('; ') || '-' : '-'])));
    o.push('', '### Seat bias', '', tbl(['Seat', 'Seat-games', 'Win rate', 'Fair', 'Diff pp'], B.seats.map(s => [s.seat, s.games, pct(s.rate, 1), pct(s.fair, 1), pp(s.diff)])));
  }
  const other = m.boards.filter(b => (A.boards[b].epochs || []).some(e => !e.base));
  o.push('', '## Epochs', '', `Base epoch ${m.baseEpoch}; current epoch ${m.current}. ${Object.keys(m.epochs || {}).length} epoch(s): ${Object.entries(m.epochs || {}).map(([h, e]) => `${h}${h === m.baseEpoch ? ' (base)' : ''} [candidates: ${e.config.candidates.map(c => c.name).join(', ') || 'none'}; bot weights ${JSON.stringify(e.config.botWeights)}]`).join('; ')}. The tables above use stage 1 and the pairs of the base epoch only; games of different epochs are never added together.`);
  for (const b of other) { o.push('', `### ${A.boards[b].label}: other epochs`, '', tbl(['Epoch', 'Candidates', 'Skill', 'Pairs', 'Paired lift pp [95% CI]', 'Base epoch lift'], A.boards[b].epochs.filter(e => !e.base).flatMap(e => e.skills.map(x => { const bs = (A.boards[b].epochs.find(y => y.base) || { skills: [] }).skills.find(y => y.id === x.id); return [e.ep, e.candidates.join(', ') || 'none', x.id, x.n, `${pp(x.lift)} ${ciPp(x.ci)}`, bs ? `${pp(bs.lift)} ${ciPp(bs.ci)}` : '-']; })))); }
  o.push('', '## Known limits', '', '- The numbers are the Hard bot\'s play, not a human\'s: a skill the bot uses badly looks weak. Bot-limited skills are not judged.', `- ${GENERAL_LIMIT}`, '- 20+ skills per board are tested at once: at 95% about 1 in 20 intervals misses by chance; the edge stage and the sanity block are there to confirm.', '- Team Mode: seats of one team are not independent; standard errors are clustered by game, which covers it.');
  return o.join('\n') + '\n';
}
const csvCell = v => { if (v === null || v === undefined) return ''; const s = typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function renderCsv(A) {
  const head = ['board', 'skill', 'name', 'kind', 'verdict', 'basis', 'held', 'usage_share', 'uses_per_holder', 'lift', 'ci_low', 'ci_high', 'reg_lift', 'reg_se', 'reg_ci_low', 'reg_ci_high', 'pairs', 'pair_lift', 'pair_ci_low', 'pair_ci_high', 'pair_p', 'winner_change', 'victim_bankruptcy_delta', 'victim_win_delta', 'edge', 'bot_limited', 'confidence', 'lever'];
  const rows = [head.join(',')];
  for (const b of Object.keys(A.boards)) for (const r of A.boards[b].skills) { const p = r.paired; rows.push([b, r.id, r.name, r.kind, r.verdict, r.basis, r.held, r.usage, r.usePerGame, r.lift, r.ci && r.ci[0], r.ci && r.ci[1], r.regression.lift, r.regression.se, r.regression.ci && r.regression.ci[0], r.regression.ci && r.regression.ci[1],
    p && p.n, p && p.lift, p && p.ci && p.ci[0], p && p.ci && p.ci[1], p && p.p, p && p.winnerChange, p && p.victimBankruptcyDelta, p && p.victimWinDelta, r.edge ? 1 : 0, r.botLimited ? 1 : 0, r.confidence, r.lever].map(csvCell).join(',')); }
  return rows.join('\n') + '\n';
}
function renderCharCsv(A) {
  const rows = ['board,character,name,verdict,confidence,seat_games,lift,ci_low,ci_high,activation,events_per_game,lever'];
  for (const b of Object.keys(A.boards)) for (const c of A.boards[b].characters || []) rows.push([b, c.id, c.name, c.verdict, c.confidence, c.held, c.lift, c.ci[0], c.ci[1], c.activation, c.eventsPerGame, c.lever].map(csvCell).join(','));
  return rows.join('\n') + '\n';
}
function analyze(dir, log = () => {}) {
  const A = buildAnalysis(dir), timing = readTiming(dir), m = A.manifest;
  if (timing.length) m.projection = projection(m, timing, m.jobs || cpus() - 2 || 1);
  const json = { header: header(m, timing), projection: m.projection || null, thresholds: CS.THRESHOLDS, boards: A.boards };
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(json, (k, v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1e6) / 1e6 : v), 2) + '\n');
  fs.writeFileSync(path.join(dir, 'report.md'), renderMarkdown(A, timing));
  fs.writeFileSync(path.join(dir, 'skills.csv'), renderCsv(A));
  fs.writeFileSync(path.join(dir, 'characters.csv'), renderCharCsv(A));
  writeJson(manifestPath(dir), m); // keeps the projection
  log('analysis written');
  return A;
}

// ── subcommands ──
function newManifest(kind, a) {
  const out = path.resolve(a.out || path.join(ROOT, 'balance', 'runs')), d = DEFAULTS[kind];
  let boards = a.boards ? String(a.boards).split(',').filter(Boolean) : DEFAULT_BOARDS.slice();
  if (a['square-team4'] && !boards.includes('square-team4')) boards.push('square-team4');
  for (const b of boards) if (!BOARDS[b]) throw new Error(`--boards: unknown board "${b}" (known: ${Object.keys(BOARDS).join(', ')})`);
  if ((a['hard-skill-picks'] || 'random') !== 'random') throw new Error('--hard-skill-picks: only "random" is implemented');
  if ((a.characters || 'random') !== 'random') throw new Error('--characters: only "random" is implemented');
  const cf = a.counterfactual || 'swap'; if (!['swap', 'remove'].includes(cf)) throw new Error('--counterfactual must be swap or remove');
  let botWeights = {}; if (a['bot-weights']) { botWeights = JSON.parse(a['bot-weights']); Policies.parseSpec('strategic:' + JSON.stringify(botWeights)); }
  const stage2Boards = (a['stage2-boards'] ? String(a['stage2-boards']).split(',').filter(Boolean) : DEFAULT_STAGE2_BOARDS.filter(b => boards.includes(b)));
  for (const b of stage2Boards) if (!boards.includes(b)) throw new Error(`--stage2-boards: "${b}" is not in --boards`);
  const chunkN = intOpt(a, 'chunk', 200, 1), sub = Math.max(1, Math.ceil(chunkN / 2)), roundPairs = Math.ceil(intOpt(a, 'round-pairs', 400, 1) / sub) * sub;
  const seed = intOpt(a, 'seed', 20261226), id = a.id || `${kind}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-').slice(0, 13)}`;
  if (!/^[\w.-]+$/.test(id)) throw new Error('--id may only contain letters, digits, _ . -');
  const boardSeeds = Object.fromEntries(boards.map(b => [b, hash32(`${seed}/${b}`)]));
  const git = gitInfo(), candidates = candidatesFrom(a.candidate);
  const m = { schema: SCHEMA, kind, id, out, createdAt: ts(), seed, boards, boardSeeds, games: intOpt(a, 'games', d.games, 1), pairs: intOpt(a, 'pairs', d.pairs, 0), sanity: intOpt(a, 'sanity', d.sanity, 0), chunk: chunkN,
    edgeMax: intOpt(a, 'edge-max', 3, 0), stage2Boards, roundPairs, s2Sub: sub, earlyStop: !a['no-early-stop'], counterfactual: cf, hardSkillPicks: 'random', characters: 'random', botWeights, git, powerSd: powerSd(), codeHash: codeHash(), node: process.version, cpus: cpus(), sessions: [], candidates, addSkills: [], dropSkills: [] };
  registerEpoch(m);
  return m;
}
// ── tune: what may change between waves without losing finished work ──
function candidatesFrom(list) {
  if (!list) return [];
  return String(list).split(',').filter(Boolean).map(f => {
    const name = path.basename(f, '.json'), json = readJson(path.resolve(f)), r = validateCandidate(json, { name });
    if (!r.ok) throw new Error(`${f} is not a valid candidate (balance/validate.js): ${r.errors.join('; ')}`);
    return { name, json };
  });
}
const skillRefs = v => String(v).split(',').filter(Boolean).map(x => { const i = x.indexOf(':'); return i < 0 ? { skill: x } : { board: x.slice(0, i), skill: x.slice(i + 1) }; });
const refStr = e => (e.board ? e.board + ':' : '') + e.skill;
const sameRef = (x, y) => x.skill === y.skill && (x.board || '') === (y.board || '');
const stage1Complete = (m, dir) => tasksStage1(m).every(t => isDone(dir, t));
// applies the tune flags (also accepted by resume / continue) to the manifest in memory → [what changed]; a change of the games starts a new epoch (only after stage 1 is complete)
function applyTune(m, a, dir) {
  const ch = [];
  for (const e of skillRefs(a['add-skill'] || '')) {
    for (const b of e.board ? [e.board] : m.stage2Boards) if (!boardCtx(m, b).pool.includes(e.skill)) throw new Error(`--add-skill: ${e.skill} is not in the pick pool of ${b}`);
    m.dropSkills = (m.dropSkills || []).filter(x => !sameRef(x, e));
    if (!(m.addSkills || []).some(x => sameRef(x, e))) { m.addSkills = (m.addSkills || []).concat(e); ch.push(`add skill ${refStr(e)}`); }
  }
  for (const e of skillRefs(a['drop-skill'] || '')) {
    m.addSkills = (m.addSkills || []).filter(x => !sameRef(x, e));
    if (!(m.dropSkills || []).some(x => sameRef(x, e))) { m.dropSkills = (m.dropSkills || []).concat(e); ch.push(`drop skill ${refStr(e)}`); }
  }
  const num = (k, key, min, f) => { if (a[k] === undefined) return; const v = f ? Number(a[k]) : intOpt(a, k, 0, min); if (v !== m[key]) { ch.push(`${k} ${m[key] === undefined ? 'default' : m[key]} -> ${v}`); m[key] = v; } };
  num('pairs', 'pairs', 0); num('edge-max', 'edgeMax', 0);
  if (a['stop-half-width'] !== undefined) { const v = Number(a['stop-half-width']); if (!(v >= 0)) throw new Error('--stop-half-width must be >= 0 (a fraction: 0.02 = 2 pp)'); if (v !== m.halfWidth) { ch.push(`stop-half-width ${m.halfWidth === undefined ? CS.THRESHOLDS.stopHalfWidth : m.halfWidth} -> ${v}`); m.halfWidth = v; } }
  if (a['round-pairs'] !== undefined) {
    const sub = s2Sub(m), v = Math.ceil(intOpt(a, 'round-pairs', 400, 1) / sub) * sub;
    if (v !== m.roundPairs) { if (fs.existsSync(path.join(dir, 'chunks')) && fs.readdirSync(path.join(dir, 'chunks')).some(f => f.startsWith('s2-' ) && f.includes('-' + m.current + '-'))) throw new Error('--round-pairs cannot change once the current epoch has stage 2 chunks (the chunk numbers would shift); use a new epoch (tune a candidate) or keep the wave size'); ch.push(`round-pairs ${m.roundPairs} -> ${v}`); m.roundPairs = v; }
  }
  if (a['clear-candidates']) { if ((m.candidates || []).length) ch.push('clear candidates ' + m.candidates.map(c => c.name).join(', ')); m.candidates = []; }
  for (const n of String(a['drop-candidate'] || '').split(',').filter(Boolean)) { if ((m.candidates || []).some(c => c.name === n)) { m.candidates = m.candidates.filter(c => c.name !== n); ch.push('drop candidate ' + n); } }
  for (const c of candidatesFrom(a.candidate)) { const old = (m.candidates || []).find(x => x.name === c.name); if (old && JSON.stringify(old.json) === JSON.stringify(c.json)) continue; m.candidates = (m.candidates || []).filter(x => x.name !== c.name).concat(c); ch.push(`candidate ${c.name} ${old ? '(content changed)' : '(new)'}`); }
  if (a['bot-weights'] !== undefined) { const w = JSON.parse(a['bot-weights']); botSpecOf(w); if (JSON.stringify(w) !== JSON.stringify(m.botWeights || {})) { ch.push(`bot weights ${JSON.stringify(m.botWeights || {})} -> ${JSON.stringify(w)}`); m.botWeights = w; } }
  const now = codeHash();
  if (now !== m.codeHash) {
    if (!a.force) throw new Error(`the code changed since this campaign started (hash ${m.codeHash} -> ${now}); the chunks would not match. Use --force to continue anyway (a new epoch starts, nothing is mixed), or start a new campaign.`);
    m.codeHash = now; ch.push(`!!! CODE CHANGED (engine / bot / campaign files), --force: continuing in a NEW epoch; stage 1 and old waves stay in the old one`);
  }
  if (epochHashOf(m) !== m.current) {
    if (!stage1Complete(m, dir)) throw new Error('a change of candidates / bot weights / code starts a new epoch, which is only allowed after stage 1 is complete (finish stage 1 first)');
    const before = m.current, h = registerEpoch(m); ch.push(`NEW EPOCH ${h} (was ${before}): stage 2 pairs of this epoch start from pair 0 and are reported separately`);
  }
  return ch;
}
const runOpts = (a, m, log) => ({ jobs: intOpt(a, 'jobs', Math.max(1, cpus() - 2), 1), nice: a.nice === undefined ? 10 : intOpt(a, 'nice', 10, 0), minFreeGb: a['min-free-gb'] === undefined ? 3 : Number(a['min-free-gb']), stopAfter: intOpt(a, 'stop-after-chunks', 0, 0), log });

function printWarnings(m) {
  if (m.git && m.git.dirty.length) console.error(`WARNING: the working tree is dirty (${m.git.dirty.length} changed files, e.g. ${m.git.dirty.slice(0, 3).join(', ')}). The report records the commit sha only; commit or stash first for a reproducible run.`);
  console.error(`note: run this AFTER ENG-9 (power rebalance), V5d and V5e are merged. Recorded: commit ${m.git && m.git.sha ? m.git.sha.slice(0, 9) : '?'}, POWER sd ${m.powerSd}.`);
}
async function probe(m, n) {
  const res = {};
  for (const b of m.boards) { const ctx = boardCtx(m, b), t0 = Date.now(); for (let i = 0; i < n; i++) SR.playGame(ctx.T, ctx.cfg, planStage1(ctx, i), null); res[b] = (Date.now() - t0) / 1000 / n; }
  return res;
}
function dryRun(m, o, spg) {
  const F = DEFAULTS.full, edge = m.kind === 'full' ? m.edgeMax : 0, s2b = m.kind === 'full' ? m.stage2Boards : [];
  console.log(`Plan (${m.kind}): boards ${m.boards.join(', ')}; ${m.games} games per board in chunks of ${m.chunk}; sanity ${m.sanity} x3 games per board; ${m.kind === 'full' ? `paired stage on ${s2b.join(', ') || '(none)'}: up to ${m.edgeMax} edge skills per board x ${m.pairs} pairs x 2 games, rounds of ${m.roundPairs} pairs, ${m.earlyStop ? 'early stop when the verdict is decided' : 'no early stop'}` : 'no paired stage'}; jobs ${o.jobs}, nice ${o.nice}; seed ${m.seed}`);
  for (const b of m.boards) console.log(`  ${b}: ${spg[b].toFixed(3)} s/game (probe)`);
  const wall = c => fmtDur(c / (o.jobs * 0.85)), cur = cpuModel(spg, m.boards, s2b, { games: m.games, sanity: m.sanity, pairs: m.pairs, edge });
  console.log(`This plan: stage 1 + sanity ~${wall(cur.s1)}${m.kind === 'full' ? `, stage 2 <= ~${wall(cur.s2)} (worst case, no early stop), total <= ~${wall(cur.s1 + cur.s2)}` : ''} with ${o.jobs} jobs (85% parallel efficiency assumed; the pilot measures the real figure).`);
  if (m.kind !== 'full') { const f = cpuModel(spg, m.boards, m.stage2Boards, Object.assign({}, F, { edge: m.edgeMax })); console.log(`Full run with the defaults (${F.games} games, ${m.edgeMax} edge skills x ${F.pairs} pairs on ${m.stage2Boards.join(', ')}): stage 1 ~${wall(f.s1)}, stage 2 <= ~${wall(f.s2)}, total <= ~${wall(f.s1 + f.s2)}.`); }
  if (m.kind === 'full' || m.stage2Boards.length) { const w = m.stage2Boards.reduce((c, b) => c + (spg[b] || 0), 0) * m.edgeMax * m.roundPairs * 2; console.log(`One stage 2 wave (${m.edgeMax} skills x ${m.roundPairs} pairs x 2 games on ${m.stage2Boards.join(', ')}): ~${wall(w)}.`); }
  console.log(`Disk: ~${(m.boards.length * (m.games * 0.45 + edge * m.pairs * 0.45) / 1000).toFixed(0)} MB.`);
}
async function cmdStart(kind, a) {
  const m = newManifest(kind, a), o = runOpts(a, m, () => {});
  const dir = campaignDir(m.out, m.id);
  if (a['dry-run']) { printWarnings(m); const spg = await probe(m, intOpt(a, 'probe-games', 20, 1)); return dryRun(m, o, spg), 0; }
  if (fs.existsSync(manifestPath(dir))) throw new Error(`${dir} exists: use \`resume --id ${m.id}\` or another --id`);
  if (freeGb(m.out) < o.minFreeGb) throw new Error(`less than ${o.minFreeGb} GB free on the disk of ${m.out}`);
  fs.mkdirSync(path.join(dir, 'chunks'), { recursive: true });
  m.jobs = o.jobs; m.nice = o.nice;
  writeJson(manifestPath(dir), m);
  printWarnings(m);
  return execute(dir, a);
}
const outOf = a => path.resolve(a.out || path.join(ROOT, 'balance', 'runs'));
function dirOfArgs(a) {
  const out = outOf(a), id = a.id || latestId(out);
  if (!id) throw new Error('no campaign found in ' + out);
  const dir = campaignDir(out, id);
  if (!fs.existsSync(manifestPath(dir))) throw new Error('no campaign ' + id + ' in ' + out);
  return { dir, id };
}
async function cmdResume(a) {
  const { dir } = dirOfArgs(a), m = readJson(manifestPath(dir));
  if (a._[0] === 'stage2' && m.kind !== 'full') throw new Error('stage2 is only for full campaigns');
  printWarnings(m);
  return execute(dir, a);
}
// writes the compact interim report of wave `wave` (md + json) → md path
function writeInterim(dir, m, wave, ep, note) {
  const A = buildAnalysis(dir), timing = readTiming(dir), th = stopTh(m), rows = [], sug = [];
  const eff = fs.existsSync(path.join(dir, 'plan2.json')) ? effectivePlan(m, readJson(path.join(dir, 'plan2.json'))) : {};
  const stAll = fs.existsSync(path.join(dir, 'stage2-status.json')) ? readJson(path.join(dir, 'stage2-status.json')) : {};
  for (const b of m.stage2Boards) {
    const B = A.boards[b]; if (!B || !B.skills) continue;
    for (const e of eff[b] || []) {
      const r = B.skills.find(x => x.id === e.skill); if (!r) continue;
      const pairs = readChunks(dir, `s2-${b}-${e.skill}-${ep}-`), pr = pairs.length ? CS.pairedOf(pairs) : null;
      const verdict = pr && pr.n ? CS.verdictOf({ lift: pr.lift, ci: pr.ci, held: r.held, usage: r.usage, kind: r.kind, botLimited: !!r.botLimited }) : r.verdict;
      const stop = pr && pr.n >= m.roundPairs ? CS.earlyStopReason(pr.ci, th) : null;
      rows.push({ board: b, skill: e.skill, name: r.name, pairs: pr ? pr.n : 0, lift: pr && pr.lift, ci: pr && pr.ci, verdict, wouldStop: stop, usage: r.usage, victimBankruptcyDelta: pr && pr.victimBankruptcyDelta, winnerChange: pr && pr.winnerChange, regression: r.regression, botLimited: r.botLimited || null, reason: e.reason || null });
      if (r.kind === 'active' && r.usage !== null && r.usage < CS.THRESHOLDS.minUsage) sug.push(`${e.skill} (${b}): chỉ ${pct(r.usage)} người giữ có dùng (< 40%), khó đánh giá → cân nhắc \`tune --drop-skill ${b}:${e.skill}\``);
      if (r.botLimited) sug.push(`${e.skill} (${b}): bot hạn chế (${r.botLimited}) → nên \`tune --drop-skill ${b}:${e.skill}\``);
    }
    const inPlan = new Set((eff[b] || []).map(e => e.skill));
    const adds = B.skills.filter(r => !inPlan.has(r.id) && !r.botLimited && r.regression.ci && r.held >= CS.THRESHOLDS.minHeld && (r.regression.ci[0] > 0.02 || r.regression.ci[1] < -0.02)).sort((x, y) => Math.abs(y.regression.lift) - Math.abs(x.regression.lift)).slice(0, 4);
    for (const r of adds) sug.push(`${r.id} (${b}): hồi quy ${pp(r.regression.lift)} pp ${ciPp(r.regression.ci)} nhưng chưa nằm trong giai đoạn cặp → cân nhắc \`tune --add-skill ${b}:${r.id}\``);
  }
  for (const b of m.boards) { const B = A.boards[b]; if (!B || !B.characters) continue;
    for (const c of B.characters.filter(x => x.lever)) sug.push(`nhân vật ${c.id} (${b}): ${c.verdict} ${pp(c.lift)} pp ${ciPp(c.ci)} → ${c.lever}`);
    for (const g of ['skills', 'characters']) { const x = B.balance[g]; if (x && x.ok !== null) sug.push(`cân bằng ${g} ${b}: ${x.ok ? 'có' : 'chưa'} (sd ${(100 * x.sd).toFixed(1)} pp${x.offenders.length ? '; lệch: ' + x.offenders.map(f => f.id).join(', ') : ''})`); } }
  const s2t = {}; for (const t of timing) if (t.stage === 's2') s2t[t.board] = (s2t[t.board] || 0) + t.wallMs; const tot = Object.values(s2t).reduce((x, y) => x + y, 0);
  for (const [b, v] of Object.entries(s2t)) if (tot && v / tot > 0.5 && Object.keys(s2t).length > 1) sug.push(`bàn ${b} chiếm ${(100 * v / tot).toFixed(0)}% thời gian giai đoạn 2 → cân nhắc \`tune --drop-skill\` bớt skill ở bàn này`);
  const undecided = rows.filter(r => !r.wouldStop);
  if (rows.length && !undecided.length) sug.push('mọi luồng đã chắc → có thể `finalize`');
  else if (undecided.length) sug.push(`${undecided.length}/${rows.length} luồng chưa chắc: ${undecided.map(r => `${r.board}:${r.skill}`).join(', ')}; wave tiếp theo chỉ chạy các luồng này`);
  const san = m.boards.map(b => A.boards[b]).filter(x => x && x.games);
  const sanity = san.map(B => ({ board: B.key, refused: B.refused + (B.sanity ? B.sanity.refused : 0), avgRounds: B.avgRounds, bankruptcyRate: B.bankruptcyRate, hardVsBuiltin: B.sanity ? B.sanity.hardSkillsVsBuiltin.lift : null }));
  const json = { campaign: m.id, wave, epoch: ep, baseEpoch: m.baseEpoch, note: note || null, streams: rows, sanity, botLimited: BOT_LIMITED, suggestions: sug };
  const base = `interim-wave${wave}${ep === m.baseEpoch ? '' : '-' + ep}`;
  writeJson(path.join(dir, base + '.json'), json);
  const o = [`# Interim: wave ${wave} of campaign ${m.id} (epoch ${ep}${ep === m.baseEpoch ? ', base' : ''})`, '', `Wave = ${m.roundPairs} pairs per (board, skill); cap ${m.pairs} pairs; early stop: CI above +4 pp, below +1 pp or half-width <= ${(100 * th.stopHalfWidth).toFixed(1)} pp. Lift in pp (same-game pairs, ${m.counterfactual}).`, '',
    rows.length ? tbl(['Board', 'Skill', 'Pairs', 'Paired lift [95% CI]', 'Verdict so far', 'Early stop?', 'Used by', 'Winner changes', 'Victim bankr. Δ', 'Regression (stage 1)'],
      rows.map(r => [r.board, `${r.skill} (${r.name})`, r.pairs, r.ci ? `${pp(r.lift)} ${ciPp(r.ci)}` : '-', r.verdict, r.wouldStop ? 'yes: ' + r.wouldStop : 'no', pct(r.usage), pct(r.winnerChange), r.victimBankruptcyDelta === null || r.victimBankruptcyDelta === undefined ? '-' : pp(r.victimBankruptcyDelta), `${pp(r.regression.lift)} ${ciPp(r.regression.ci)}`])) : '_No stage 2 streams yet._',
    '', '## Sanity', '', tbl(['Board', 'Refused actions', 'Avg rounds', 'Bankruptcy rate', 'Hard+skills vs built-in (pp)'], sanity.map(x => [x.board, x.refused, x.avgRounds === null ? '-' : x.avgRounds.toFixed(1), pct(x.bankruptcyRate, 1), x.hardVsBuiltin === null ? '-' : pp(x.hardVsBuiltin)])),
    '', `Bot-limited (no Hard rule, not judged): ${Object.keys(BOT_LIMITED).join(', ')}.`, '', '## đề xuất điều chỉnh', '', sug.length ? sug.map(x => '- ' + x).join('\n') : '- (không có)', '',
    '## Lệnh', '', `- tiếp: \`scripts/balance-campaign.sh continue --id ${m.id} --pause-after-wave 1\` (hoặc \`--no-pause\` để chạy hết)`, `- chỉnh: \`scripts/balance-campaign.sh tune --id ${m.id} --add-skill hex-solo:thoikhong --drop-skill hex-team4:tauhoa --candidate balance/config/candidates/<file>.json --pairs 2500\``, `- đủ rồi: \`scripts/balance-campaign.sh finalize --id ${m.id}\``];
  fs.writeFileSync(path.join(dir, base + '.md'), o.join('\n') + '\n');
  return path.join(dir, base + '.md');
}
// stage 2 in waves → { status: 'done' | 'paused' | ..., path? }
async function runStage2(m, dir, o, log, a, save) {
  const planFile = path.join(dir, 'plan2.json');
  if (!fs.existsSync(planFile)) { const plan = planEdge(m, dir); writeJson(planFile, plan); log('edge plan: ' + JSON.stringify(Object.fromEntries(Object.entries(plan).map(([b, l]) => [b, l.map(e => e.skill)])))); }
  const plan = readJson(planFile), ep = m.current, streams = stage2Streams(m, plan), stopped = {}, rounds = Math.ceil(m.pairs / m.roundPairs);
  const pauseAfter = a['no-pause'] ? Infinity : intOpt(a, 'pause-after-wave', 1, 1), th = stopTh(m);
  for (const b of m.stage2Boards) console.error(`edge skills ${b}: ${streams.filter(x => x.board === b).map(x => x.skill).join(', ') || '(none)'}`);
  const decide = r => { if (m.earlyStop) for (const st of streams) if (!stopped[streamKey(st)]) { const d = streamDecision(m, dir, st, r * m.roundPairs, ep); if (d.reason) { stopped[streamKey(st)] = d.reason; log(`early stop ${streamKey(st)} after ${r * m.roundPairs} pairs: ${d.reason}`); console.error(`early stop ${streamKey(st)} after ${r * m.roundPairs} pairs: ${d.reason}`); } } };
  const status = () => { const all = fs.existsSync(path.join(dir, 'stage2-status.json')) ? readJson(path.join(dir, 'stage2-status.json')) : {}; all[ep] = {}; for (const st of streams) all[ep][streamKey(st)] = { pairs: readChunks(dir, `s2-${st.board}-${st.skill}-${ep}-`).length, stopped: stopped[streamKey(st)] || null }; writeJson(path.join(dir, 'stage2-status.json'), all); };
  let played = 0;
  for (let r = 0; r < rounds; r++) {
    if (r > 0) decide(r);
    const tasks = streams.filter(st => !stopped[streamKey(st)]).flatMap(st => s2RoundTasks(m, st, r, ep));
    if (!tasks.length) break;
    if (tasks.some(t => !isDone(dir, t))) {
      const res = await runQueue(m, dir, tasks, o, `stage 2 wave ${r + 1}/${rounds} (${new Set(tasks.map(t => t.board + '/' + t.skill)).size} streams)`);
      if (res.status !== 'done') return res;
      played++;
    }
    if (played >= pauseAfter && r + 1 < rounds) {
      decide(r + 1);
      if (streams.some(st => !stopped[streamKey(st)])) { status(); save(); const f = writeInterim(dir, m, r + 1, ep); return { status: 'paused', wave: r + 1, path: f, message: `Wave ${r + 1} xong. Báo cáo tạm: ${f}\nnhắn cho trợ lý: đọc ${f}\ntiếp tục: scripts/balance-campaign.sh continue --id ${m.id}  (hoặc tune / finalize)` }; }
    }
  }
  status();
  return { status: 'done' };
}
async function execute(dir, a) {
  const doneFile = path.join(dir, 'DONE');
  if (fs.existsSync(doneFile)) { if (!a.reopen) throw new Error('this campaign was closed with finalize; add --reopen to run more waves'); fs.rmSync(doneFile); }
  const m = readJson(manifestPath(dir)), log = logTo(dir), o = runOpts(a, m, log);
  const drop = takeLock(dir);
  let changes;
  try { changes = applyTune(m, a, dir); } catch (e) { drop(); throw e; }
  if (changes.length) { for (const c of changes) console.error('tune: ' + c); log('tune: ' + changes.join(' | ')); }
  const session = { startedAt: ts(), jobs: o.jobs, nice: o.nice, wallMs: 0 }, t0 = Date.now();
  m.jobs = o.jobs; m.nice = o.nice; m.sessions = (m.sessions || []).concat(session);
  const save = () => { session.wallMs = Date.now() - t0; writeJson(manifestPath(dir), m); };
  save();
  log(`session start: kind ${m.kind}, jobs ${o.jobs}, nice ${o.nice}, epoch ${m.current}`);
  let result = await runQueue(m, dir, tasksStage1(m), o, 'stage 1 + sanity');
  if (result.status === 'done' && m.kind === 'full' && m.pairs > 0 && !a['stage1-only']) result = await runStage2(m, dir, o, log, a, save);
  save();
  if (result.status === 'paused') { log(`session end: paused after wave ${result.wave}`); drop(); console.log(result.message); return 5; }
  if (result.status !== 'done') { log(`session end: ${result.status} ${result.message || ''}`); drop(); console.error(result.message || result.status); return result.status === 'stopped' ? 3 : result.status === 'disk' ? 4 : result.status === 'interrupted' ? 130 : 1; }
  if (!a['no-analyze']) { analyze(dir, log); console.log(`report: ${path.join(dir, 'report.md')}`); }
  log('session end: done'); drop();
  const m2 = readJson(manifestPath(dir)); if (m2.projection && m.kind === 'pilot') printProjection(m2.projection);
  return 0;
}
// tune: change the candidate skills / caps / candidates / bot options between waves; nothing finished is lost
async function cmdTune(a) {
  const { dir } = dirOfArgs(a), drop = takeLock(dir), m = readJson(manifestPath(dir));
  try {
    const ch = applyTune(m, a, dir);
    if (ch.length) writeJson(manifestPath(dir), m);
    logTo(dir)('tune: ' + (ch.join(' | ') || 'nothing changed'));
    console.log(ch.length ? ch.map(c => 'tune: ' + c).join('\n') : 'nothing changed');
    console.log(`current epoch ${m.current}${m.current === m.baseEpoch ? ' (base)' : ''}; skills now: ${Object.entries(effectivePlan(m, fs.existsSync(path.join(dir, 'plan2.json')) ? readJson(path.join(dir, 'plan2.json')) : {})).map(([b, l]) => `${b}: ${l.map(e => e.skill).join(', ') || '-'}`).join(' | ')}`);
  } finally { drop(); }
  return 0;
}
// finalize: report from whatever data exists (partial stage 2 is fine) and close the campaign
async function cmdFinalize(a) {
  const { dir, id } = dirOfArgs(a), drop = takeLock(dir);
  try {
    const A = analyze(dir, logTo(dir)), m = A.manifest;
    fs.writeFileSync(path.join(dir, 'DONE'), JSON.stringify({ closedAt: ts(), epoch: m.current, baseEpoch: m.baseEpoch }) + '\n');
    A.closed = true; fs.writeFileSync(path.join(dir, 'report.md'), renderMarkdown(A, readTiming(dir)));
    console.log(`campaign ${id} closed. Report: ${path.join(dir, 'report.md')}\n  nhắn trợ lý: đọc ${path.join(dir, 'report.md')}`);
    for (const b of Object.keys(A.boards)) { const x = A.boards[b]; console.log(`  ${b}: ${x.games} games; độ chắc ${JSON.stringify(x.skills.reduce((c, r) => { c[r.confidence] = (c[r.confidence] || 0) + 1; return c; }, {}))}`); }
  } finally { drop(); }
  return 0;
}
function printProjection(p) {
  console.log(`\nPilot measured: ${(p.gamesPerSecondWall || 0).toFixed(2)} games/s with ${p.jobsMeasured} jobs. Seconds per game: ${Object.entries(p.secondsPerGame).map(([b, s]) => `${b} ${s.toFixed(2)}`).join(', ')}.`);
  console.log(`Projected FULL run with ${p.jobsAssumed} jobs (${p.assumption}): stage 1 ~${fmtDur(p.stage1WallSeconds)}, one stage 2 wave ~${fmtDur(p.waveWallSeconds)}, stage 2 <= ~${fmtDur(p.stage2WallSeconds)} (early stopping usually cuts it), total <= ~${fmtDur(p.fullWallSeconds)}. Stage 2 by --edge-max: ${Object.entries(p.byEdgeMax).map(([e, s]) => `${e}: ${fmtDur(s)}`).join(', ')}.`);
}
function cmdStatus(a) {
  const out = path.resolve(a.out || path.join(ROOT, 'balance', 'runs')), id = a.id || latestId(out);
  if (!id) throw new Error('no campaign found in ' + out);
  const dir = campaignDir(out, id), m = readJson(manifestPath(dir)), timing = readTiming(dir);
  let running = null; const lf = path.join(dir, 'run.lock');
  if (fs.existsSync(lf)) { const pid = Number(fs.readFileSync(lf, 'utf8')); try { process.kill(pid, 0); running = pid; } catch (e) { running = null; } }
  console.log(`campaign ${id} (${m.kind}), commit ${m.git && m.git.sha ? m.git.sha.slice(0, 9) : '?'}, ${running ? `RUNNING (pid ${running})` : 'not running'}`);
  console.log(`  epoch ${m.current}${m.current === m.baseEpoch ? ' (base)' : ' (tuned; base ' + m.baseEpoch + ')'}${fs.existsSync(path.join(dir, 'DONE')) ? '; CLOSED (finalize)' : ''}`);
  const planFile = path.join(dir, 'plan2.json'), plan = fs.existsSync(planFile) ? readJson(planFile) : null;
  const groups = [['stage 1', tasksStage1(m).filter(t => t.stage === 's1')], ['sanity', tasksStage1(m).filter(t => t.stage === 'sa')], ['stage 2 (paired)', plan ? tasksStage2(m, plan) : []]];
  let doneU = 0, totU = 0;
  for (const [name, ts2] of groups) {
    const d = ts2.filter(t => isDone(dir, t)), du = d.reduce((s, t) => s + t.units, 0), tu = ts2.reduce((s, t) => s + t.units, 0);
    console.log(`  ${name}: ${d.length}/${ts2.length} chunks, ${du}/${tu} games${name.startsWith('stage 2') && !plan ? (m.kind === 'full' ? ' (plan made when stage 1 is complete)' : ' (not part of a pilot)') : name.startsWith('stage 2') ? ' (upper bound: early stopping skips the rest)' : ''}`);
    doneU += du; totU += tu;
  }
  const wall = timing.reduce((s, t) => s + t.wallMs, 0) / 1000, units = timing.reduce((s, t) => s + t.units, 0), last = timing.slice(-40), lw = last.reduce((s, t) => s + t.wallMs, 0) / 1000, lu = last.reduce((s, t) => s + t.units, 0);
  if (units) { const per = m.jobs || 1, rate = lu && lw ? (lu / lw) * per : 0; console.log(`  played ${units} games (${fmtDur(wall)} of CPU time); recent speed ~${rate.toFixed(2)} games/s with ${per} jobs; remaining in the known plan ${totU - doneU} games, ETA ~${fmtDur(rate ? (totU - doneU) / rate : Infinity)}`); }
  console.log(`  disk free: ${freeGb(dir).toFixed(1)} GB; folder ${dir}`);
  return 0;
}
function cmdAnalyze(a) {
  const out = path.resolve(a.out || path.join(ROOT, 'balance', 'runs')), id = a.id || latestId(out);
  if (!id) throw new Error('no campaign found in ' + out);
  const dir = campaignDir(out, id), A = analyze(dir, logTo(dir));
  console.log(`report: ${path.join(dir, 'report.md')}\n        ${path.join(dir, 'report.json')}\n        ${path.join(dir, 'skills.csv')}`);
  for (const b of Object.keys(A.boards)) { const x = A.boards[b]; console.log(`  ${b}: ${x.games} games; verdicts ${JSON.stringify(x.skills.reduce((c, r) => { c[r.verdict] = (c[r.verdict] || 0) + 1; return c; }, {}))}`); }
  return 0;
}

async function main(argv) {
  const a = parseArgv(argv);
  if (a.worker) return workerMain(a.dir), 'worker';
  const cmd = a._[0];
  if (a.help || !cmd) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  switch (cmd) {
    case 'pilot': case 'full': return cmdStart(cmd, a);
    case 'resume': case 'continue': case 'stage2': return cmdResume(a);
    case 'tune': return cmdTune(a);
    case 'finalize': return cmdFinalize(a);
    case 'status': return cmdStatus(a);
    case 'analyze': return cmdAnalyze(a);
    default: throw new Error(`unknown command "${cmd}" (pilot, full, resume|continue|stage2, tune, finalize, status, analyze)`);
  }
}
if (require.main === module) main(process.argv.slice(2)).then(code => { if (code !== 'worker') process.exit(code); }, e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { BOARDS, DEFAULTS, BOT_LIMITED, boardCtx, planStage1, planPair, planSanity, playChunk, tasksStage1, tasksStage2, slimGame, buildAnalysis, analyze, projection, newManifest, parseArgv, main };
