// Balance campaign (BAL-SCRIPT): balance/campaign.js + balance/campaign-stats.js on tiny runs (a few games per config, ~1 minute).
// Checks: pilot makes report.md / report.json / skills.csv; Ctrl-C style stop (--stop-after-chunks) then resume skips the finished chunks and gives the same files as an
// uninterrupted run; same seed = same chunks for any job count, another seed differs; the disk guard and --dry-run play nothing; analyze copes with a skill nobody
// used and a skill nobody held (verdict 'không đo được'); the regression recovers a known effect; the campaign adds no dependency.
// usage: node tests/balance_campaign.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const CS = require('../balance/campaign-stats.js');
const ROOT = path.join(__dirname, '..'), CAMP = path.join(ROOT, 'balance', 'campaign.js');
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-test-'));
const run = args => spawnSync('node', [CAMP, ...args, '--out', tmp], { encoding: 'utf8', cwd: ROOT, timeout: 600000 });
const dirOf = id => path.join(tmp, 'campaign-' + id);
const chunks = (id, prefix) => { const d = path.join(dirOf(id), 'chunks'); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.startsWith(prefix) && f.endsWith('.jsonl')).sort() : []; };
const read = (id, f) => fs.readFileSync(path.join(dirOf(id), 'chunks', f), 'utf8');
const SMALL = ['--games', '24', '--boards', 'hex-solo', '--chunk', '12', '--sanity', '6'];

// 1. pilot --games 24 --boards hex-solo --jobs 2
let r = run(['pilot', ...SMALL, '--jobs', '2', '--id', 'a']);
ok(r.status === 0, 'pilot exit ' + r.status + ' ' + r.stderr.slice(-400));
for (const f of ['report.md', 'report.json', 'skills.csv', 'manifest.json', 'campaign.log', 'timing.jsonl']) ok(fs.existsSync(path.join(dirOf('a'), f)), 'missing ' + f);
eq(chunks('a', 's1-').length, 2, 'stage 1 chunks (24 games / 12)');
eq(chunks('a', 'sa-').length, 2, 'sanity chunks (6 games / 3)');
const rep = JSON.parse(fs.readFileSync(path.join(dirOf('a'), 'report.json'), 'utf8')), B = rep.boards['hex-solo'];
ok(rep.header.commit && rep.header.powerSd === require('../tycoon-hex/engine.js').POWER_SD && rep.header.seed === 20261226, 'report header has commit, POWER sd and seed');
ok(rep.header.botWeights && typeof rep.header.botWeights.power === 'boolean', 'header holds the bot weights');
eq(B.games, 24, 'games in the report'); eq(B.finished, 24, 'all games finished'); eq(B.refused, 0, 'refused actions are 0');
ok(B.sanity && B.sanity.refused === 0 && B.sanity.hardSkillsVsBuiltin.n > 0, 'sanity block');
ok(B.skills.length >= 20 && B.skills.every(s => typeof s.verdict === 'string'), 'a verdict for every skill');
ok(!B.skills.some(s => s.id === 'dinhthan') && !B.skills.some(s => ['tamlinh', 'songlong', 'dongsinh', 'tamhuu'].includes(s.id)), 'hidden skill and team skills are out of the Solo pool');
ok(rep.projection && rep.projection.secondsPerGame['hex-solo'] > 0, 'pilot reports seconds per game');
ok(/^board,skill,name/.test(fs.readFileSync(path.join(dirOf('a'), 'skills.csv'), 'utf8')), 'skills.csv header');
// slim lines: summaries only
const s1 = read('a', 's1-hex-solo-00000.jsonl').split('\n').filter(Boolean).map(l => JSON.parse(l));
ok(s1.length === 12 && s1.every(g => g.pk.every(p => p && p.length === 2 && p[0] !== p[1]) && !('steps' in g)), 'slim lines, two different skills per seat, no trace');
ok(read('a', 's1-hex-solo-00000.jsonl').length / 12 < 1500, 'a game line is small');

// 2. stop after the first chunk (one worker so exactly one chunk is done), then resume
r = run(['pilot', ...SMALL, '--jobs', '1', '--id', 'b', '--stop-after-chunks', '1']);
eq(r.status, 3, 'stopped run exit code');
const first = chunks('b', ''), before = first.map(f => read('b', f));
eq(first.length, 1, 'one chunk after the stop');
const mt = fs.statSync(path.join(dirOf('b'), 'chunks', first[0])).mtimeMs;
ok(!fs.readdirSync(path.join(dirOf('b'), 'chunks')).some(f => f.endsWith('.tmp')), 'no half-written chunk left');
r = run(['resume', '--id', 'b', '--jobs', '2']);
ok(r.status === 0, 'resume exit ' + r.status + ' ' + r.stderr.slice(-300));
eq(fs.statSync(path.join(dirOf('b'), 'chunks', first[0])).mtimeMs, mt, 'the finished chunk was not played again');
eq(read('b', first[0]), before[0], 'the finished chunk is unchanged');
eq(chunks('b', 's1-').length + chunks('b', 'sa-').length, 4, 'all chunks after resume');
const ids = fs.readFileSync(path.join(dirOf('b'), 'timing.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).id);
eq(new Set(ids).size, ids.length, 'every chunk was timed once (none replayed)');
// same seed, same result: the interrupted + resumed run (1 then 2 jobs) equals the uninterrupted run (2 jobs)
for (const f of chunks('a', '')) eq(read('b', f), read('a', f), 'determinism ' + f);
r = run(['status', '--id', 'b']); ok(r.status === 0 && /stage 1: 2\/2 chunks, 24\/24 games/.test(r.stdout), 'status output: ' + r.stdout.slice(0, 200));
// another seed gives other games
r = run(['pilot', ...SMALL, '--jobs', '2', '--id', 'c', '--seed', '7', '--no-analyze']);
ok(r.status === 0 && read('c', 's1-hex-solo-00000.jsonl') !== read('a', 's1-hex-solo-00000.jsonl'), 'another seed, other games');
// resume refuses another code hash
{ const mf = path.join(dirOf('c'), 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.codeHash = 'deadbeef'; fs.writeFileSync(mf, JSON.stringify(m)); r = run(['resume', '--id', 'c']); ok(r.status === 2 && /code changed/.test(r.stderr), 'resume refuses changed code'); }

// 3. disk guard and dry-run play nothing
r = run(['pilot', ...SMALL, '--jobs', '1', '--id', 'd', '--min-free-gb', '100000000']);
ok(r.status === 2 || r.status === 4, 'disk guard stops the run (exit ' + r.status + ')');
eq(chunks('d', '').length, 0, 'the disk guard played nothing');
r = run(['pilot', ...SMALL, '--id', 'e', '--dry-run', '--probe-games', '2']);
ok(r.status === 0 && /This plan: stage 1/.test(r.stdout) && !fs.existsSync(dirOf('e')), 'dry-run prints the estimate and writes nothing: ' + r.stdout.slice(0, 200));

// 4. analyze: a skill nobody held and an active skill nobody used (synthetic chunks)
{
  const src = dirOf('a'), id = 'syn', dir = dirOf(id);
  fs.mkdirSync(path.join(dir, 'chunks'), { recursive: true });
  fs.copyFileSync(path.join(src, 'manifest.json'), path.join(dir, 'manifest.json'));
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); m.id = id; fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(m));
  const others = ['kimdan', 'mailo', 'thienhang', 'nhatban', 'hoathach', 'sucdia'], chars = ['monkey', 'rich', 'chef', 'tourist'];
  const lines = [];
  for (let i = 0; i < 120; i++) {
    const a = others[i % 6], x = others[(i + 2) % 6], y = others[(i + 4) % 6];
    lines.push(JSON.stringify({ i, n: 2, ph: 'over', w: i % 3 === 0 ? 0 : 1, wt: null, tm: null, ch: [chars[i % 4], chars[(i + 1) % 4]], pk: [['phongtoa', a], [x, y]], u: [[[0, 0], [0, 1]], [[0, 1], [0, 1]]], bk: [0, 0], r: 20, rf: 0, h: 'x' }));
  }
  fs.writeFileSync(path.join(dir, 'chunks', 's1-hex-solo-00000.jsonl'), lines.join('\n') + '\n');
  r = run(['analyze', '--id', id]);
  ok(r.status === 0, 'analyze on synthetic data exit ' + r.status + ' ' + r.stderr.slice(-300));
  const sr = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).boards['hex-solo'].skills, by = Object.fromEntries(sr.map(s => [s.id, s]));
  eq(by.phongtoa.verdict, CS.VERDICTS.NA, 'an active skill nobody used is not measurable');
  eq(by.phongtoa.usage, 0, 'its usage share is 0');
  eq(by.diavong.verdict, CS.VERDICTS.NA, 'a skill nobody held is not measurable');
  eq(by.diavong.held, 0, 'held 0');
  eq(by.hoanno.verdict, CS.VERDICTS.NA, 'a bot-limited skill is not measurable');
  ok(by.hoanno.botLimited, 'flagged bot-limited');
}

// 5. statistics
eq(CS.verdictOf({ lift: 0.05, ci: [0.041, 0.06], held: 500, usage: 0.9, kind: 'active' }), 'quá mạnh', 'verdict quá mạnh');
eq(CS.verdictOf({ lift: 0.032, ci: [0.01, 0.054], held: 500, usage: 0.9, kind: 'active' }), 'mạnh', 'verdict mạnh');
eq(CS.verdictOf({ lift: 0.0, ci: [-0.01, 0.01], held: 500, usage: 0.9, kind: 'passive' }), 'yếu', 'verdict yếu (upper <= +1)');
eq(CS.verdictOf({ lift: -0.03, ci: [-0.05, -0.01], held: 500, usage: 0.9, kind: 'passive' }), 'có hại', 'verdict có hại');
eq(CS.verdictOf({ lift: 0.01, ci: [-0.01, 0.03], held: 500, usage: 0.9, kind: 'passive' }), 'ổn', 'verdict ổn');
eq(CS.verdictOf({ lift: 0.05, ci: [0.045, 0.06], held: 500, usage: 0.3, kind: 'active' }), CS.VERDICTS.NA, 'usage < 40% of an active skill');
eq(CS.verdictOf({ lift: 0.05, ci: [0.045, 0.06], held: 500, usage: 0.01, kind: 'passive' }), 'quá mạnh', 'a passive is not judged on usage');
{
  // known effect: skill A adds +10 pp to the seat that holds it (2 players, pool of 5); the effect-coded lift of A is +10 pp minus the pool mean (+2 pp) = +8 pp
  let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pool = ['A', 'B', 'C', 'D', 'E'], recs = [];
  for (let i = 0; i < 6000; i++) {
    const pick = () => { const a = Math.floor(rnd() * 5); let b = Math.floor(rnd() * 4); if (b >= a) b++; return [pool[a], pool[b]]; };
    const pk = [pick(), pick()], h = pk.map(p => p.includes('A') ? 1 : 0), p0 = Math.min(0.95, Math.max(0.05, 0.5 + 0.1 * (h[0] - h[1])));
    recs.push({ i, n: 2, ph: 'over', w: rnd() < p0 ? 0 : 1, wt: null, tm: null, ch: ['x', 'y'], pk, u: [[[1, 0], [1, 0]], [[1, 0], [1, 0]]], bk: [0, 0], r: 10, rf: 0 });
  }
  const reg = CS.regress(recs, { pool }), a = reg.skills.get('A');
  ok(a.lift > 0.05 && a.lift < 0.11 && a.ci[0] > 0.03, `regression recovers the effect of A: ${a.lift} ${JSON.stringify(a.ci)}`);
  ok(Math.abs(reg.skills.get('C').lift + 0.02) < 0.03, 'a skill without effect sits near the pool mean (-2 pp)');
  ok(Math.abs([...reg.skills.values()].reduce((s, x) => s + x.lift, 0)) < 1e-9, 'the skill effects add up to zero');
}

// 6. no new dependency: the campaign files only require node built-ins and repository files
for (const f of ['balance/campaign.js', 'balance/campaign-stats.js']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8'), mods = [...src.matchAll(/require\('([^']+)'\)/g)].map(m => m[1]);
  ok(mods.every(x => x.startsWith('.') || x === 'crypto' || require('module').builtinModules.includes(x)), f + ' requires only built-ins and repo files: ' + mods.join(','));
}
{
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), g = spawnSync('git', ['show', 'HEAD:package.json'], { cwd: ROOT, encoding: 'utf8' });
  if (g.status === 0) { const b = JSON.parse(g.stdout); eq([a.dependencies, a.devDependencies], [b.dependencies, b.devDependencies], 'package.json dependencies unchanged'); }
}


// 7. stage 2 in waves: pause / continue, epochs, early stop, finalize on partial data
{
  const W = ['--games', '24', '--boards', 'hex-solo', '--stage2-boards', 'hex-solo', '--pairs', '16', '--round-pairs', '8', '--chunk', '8', '--sanity', '4', '--edge-max', '2', '--jobs', '3'];
  const s2 = id => chunks(id, 's2-'), manifest = id => JSON.parse(fs.readFileSync(path.join(dirOf(id), 'manifest.json'), 'utf8'));
  // --no-early-stop: with 8 pairs a stream can already sit entirely above / below a mark and stop after wave 1, which depends on the game outcomes (it did after ENG-9 changed the dice); the wave counts below must not
  r = run(['full', ...W, '--stop-half-width', '0', '--no-early-stop', '--id', 'w']);
  eq(r.status, 5, 'full pauses after wave 1 (exit 5): ' + r.stderr.slice(-300));
  ok(fs.existsSync(path.join(dirOf('w'), 'interim-wave1.md')) && fs.existsSync(path.join(dirOf('w'), 'interim-wave1.json')), 'interim-wave1.md/json written');
  ok(/nhắn cho trợ lý: đọc .*interim-wave1\.md/.test(r.stdout), 'prints the path for the assistant');
  const iw = JSON.parse(fs.readFileSync(path.join(dirOf('w'), 'interim-wave1.json'), 'utf8'));
  ok(iw.streams.length === 2 && iw.streams.every(x => x.pairs === 8) && Array.isArray(iw.suggestions) && iw.sanity[0].refused === 0, 'interim holds the streams (8 pairs each), suggestions and the sanity block');
  eq(s2('w').length, 4, 'wave 1 = 2 streams x 8 pairs in chunks of 4');
  // finalize on partial stage 2 data, then the campaign is closed
  const base = manifest('w').baseEpoch;
  r = run(['finalize', '--id', 'w']);
  ok(r.status === 0 && fs.existsSync(path.join(dirOf('w'), 'DONE')), 'finalize on partial data: ' + r.stderr.slice(-300));
  const md = fs.readFileSync(path.join(dirOf('w'), 'report.md'), 'utf8');
  ok(md.includes('Độ chắc') && md.includes('campaign closed with finalize') && /^board,.*confidence/m.test(fs.readFileSync(path.join(dirOf('w'), 'skills.csv'), 'utf8')), 'final report has the confidence column and the closed note');
  const fr = JSON.parse(fs.readFileSync(path.join(dirOf('w'), 'report.json'), 'utf8')).boards['hex-solo'];
  ok(fr.skills.every(x => ['đã chắc', 'tạm', 'chưa đủ dữ liệu'].includes(x.confidence)), 'every skill has a confidence label');
  ok(fr.skills.some(x => x.paired && x.paired.n === 8), 'partial pairs (8) are reported');
  r = run(['continue', '--id', 'w']); ok(r.status === 2 && /closed/.test(r.stderr), 'a closed campaign refuses more waves');
  // reopen + continue: wave 2 finishes the cap (16 pairs)
  r = run(['continue', '--id', 'w', '--reopen', '--no-pause', '--stop-half-width', '0']);
  ok(r.status === 0 && !fs.existsSync(path.join(dirOf('w'), 'DONE')), 'reopen + continue finishes: ' + r.stderr.slice(-300));
  eq(s2('w').length, 8, 'both waves played (cap 16 pairs)');
  eq(manifest('w').current, base, 'same epoch after thresholds-only tune flags');
  // tune: a candidate file starts a new epoch; waves restart from pair 0 under the new hash; analysis does not mix the two
  const cdir = path.join(tmp, 'cand'); fs.mkdirSync(cdir); const cf = path.join(cdir, 'cankhon-recharge-10.json');
  fs.copyFileSync(path.join(ROOT, 'balance', 'config', 'candidates', 'cankhon-recharge-10.json'), cf);
  r = run(['tune', '--id', 'w', '--candidate', cf]);
  ok(r.status === 0 && /NEW EPOCH/.test(r.stdout), 'tune with a candidate starts a new epoch: ' + r.stdout + r.stderr.slice(-200));
  const m2 = manifest('w'); ok(m2.current !== base && m2.baseEpoch === base && Object.keys(m2.epochs).length === 2, 'two epochs in the manifest');
  r = run(['tune', '--id', 'w', '--add-skill', 'hex-solo:thoikhong', '--drop-skill', 'hex-solo:dihinh', '--pairs', '16']);
  ok(r.status === 0 && /add skill hex-solo:thoikhong/.test(r.stdout) && !/NEW EPOCH/.test(r.stdout), 'skill list / caps tune stays in the epoch');
  eq(manifest('w').current, m2.current, 'epoch unchanged by skill-list tune');
  r = run(['continue', '--id', 'w', '--no-pause', '--stop-half-width', '0']);
  ok(r.status === 0, 'resume after tune is not refused: ' + r.stderr.slice(-300));
  const eps = new Set(); for (const f of s2('w')) for (const l of read('w', f).split('\n').filter(Boolean)) eps.add(JSON.parse(l).ep);
  eq([...eps].sort(), [base, m2.current].sort(), 'chunks of both epochs, each tagged');
  const A2 = JSON.parse(fs.readFileSync(path.join(dirOf('w'), 'report.json'), 'utf8')).boards['hex-solo'];
  eq(A2.epochs.length, 2, 'the report has one entry per epoch');
  ok(A2.skills.filter(x => x.paired).every(x => x.paired.n <= 16), 'the main table uses the base epoch only (no more than 16 pairs per skill, never 32)');
  ok(A2.epochs.find(e => !e.base).candidates.includes('cankhon-recharge-10'), 'the other epoch names its candidate');
  // code changes need --force
  { const mf = path.join(dirOf('w'), 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.codeHash = 'deadbeef'; fs.writeFileSync(mf, JSON.stringify(m)); r = run(['continue', '--id', 'w', '--no-pause']); ok(r.status === 2 && /code changed/.test(r.stderr), 'code change refused without --force'); }

  // early stop: with a huge half-width tolerance every stream is decided after wave 1 (8 pairs), so wave 2 is never played and no pause is needed
  r = run(['full', ...W, '--stop-half-width', '0.9', '--id', 'es']);
  ok(r.status === 0, 'early stop run finishes without a pause: ' + r.stderr.slice(-300));
  eq(s2('es').length, 4, 'only wave 1 was played');
  const st = JSON.parse(fs.readFileSync(path.join(dirOf('es'), 'stage2-status.json'), 'utf8')), ep = manifest('es').current;
  ok(Object.values(st[ep]).length === 2 && Object.values(st[ep]).every(x => x.stopped && x.pairs === 8), 'both streams stopped early with a reason');
}
{
  // synthetic strong effect: the focal seat wins 70% on and 30% off over 400 pairs → decided above +4 pp; weak/flat is decided below +1; narrow CI by half-width
  const mk = (n, pOn, pOff) => { let seed = 99; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    return Array.from({ length: n }, (_, i) => ({ i, f: 0, n: 2, tm: null, on: { ph: 'over', w: rnd() < pOn ? 0 : 1, bk: [0, 0] }, off: { ph: 'over', w: rnd() < pOff ? 0 : 1, bk: [0, 0] }, uOn: [1, 0] })); };
  const strong = CS.pairedOf(mk(400, 0.7, 0.3)), flat = CS.pairedOf(mk(2000, 0.05, 0.05)), unsure = CS.pairedOf(mk(60, 0.5, 0.45));
  ok(strong.lift > 0.3 && /above/.test(CS.earlyStopReason(strong.ci)), 'strong effect stops early: ' + JSON.stringify(strong.ci));
  ok(CS.earlyStopReason(flat.ci), 'a flat effect with many pairs is decided: ' + JSON.stringify(flat.ci));
  eq(CS.earlyStopReason(unsure.ci), null, 'an undecided CI does not stop');
  eq(CS.confidenceOf(strong.ci, 'quá mạnh'), 'đã chắc', 'confidence: decided');
  eq(CS.confidenceOf(unsure.ci, 'ổn'), 'chưa đủ dữ liệu', 'confidence: not enough data');
  eq(CS.confidenceOf([0.0, 0.07], 'mạnh'), 'tạm', 'confidence: provisional');
}

{
  // characters: verdicts, activation, levers; ability candidate = new epoch with the constant really changed; balance criterion
  const rep = JSON.parse(fs.readFileSync(path.join(dirOf('es'), 'report.json'), 'utf8')).boards['hex-solo'];
  ok(rep.characters.length >= 10 && rep.characters.every(c => typeof c.verdict === 'string' && c.ci && 'confidence' in c), 'every character has a verdict, a CI and a confidence');
  ok(rep.characters.some(c => c.id === 'banker' && c.noEvent === false) && rep.characters.some(c => c.noEvent === true), 'ability activation known for characters with events, none for the always-on ones');
  ok(rep.balance && rep.balance.skills && rep.balance.characters && Array.isArray(rep.balance.skills.offenders), 'balance block per board');
  ok(/## Balanced\?/.test(fs.readFileSync(path.join(dirOf('es'), 'report.md'), 'utf8')) && /cân bằng: (có|chưa)/.test(fs.readFileSync(path.join(dirOf('es'), 'report.md'), 'utf8')), 'report header prints cân bằng: có/chưa');
  ok(fs.existsSync(path.join(dirOf('es'), 'characters.csv')), 'characters.csv');
  const bc = path.join(ROOT, 'balance', 'config', 'candidates', 'banker-rate-15.json'), before = JSON.parse(fs.readFileSync(path.join(dirOf('es'), 'manifest.json'), 'utf8')).current;
  r = run(['tune', '--id', 'es', '--candidate', bc]);
  ok(r.status === 0 && /NEW EPOCH/.test(r.stdout), 'an ability candidate starts a new epoch: ' + r.stdout + r.stderr.slice(-200));
  const me = JSON.parse(fs.readFileSync(path.join(dirOf('es'), 'manifest.json'), 'utf8')), C = require('../balance/campaign.js');
  ok(me.current !== before && me.baseEpoch === before, 'epoch differs, base kept');
  eq(C.boardCtx(me, 'hex-solo', me.current).T.BAL.BANKER_RATE, 0.015, 'the modified ability constant is used in the new epoch');
  eq(C.boardCtx(me, 'hex-solo', me.baseEpoch).T.BAL.BANKER_RATE, 0.025, 'the base epoch keeps the default');
  // balance criterion
  const mk = l => l.map((x, i) => ({ id: 's' + i, lift: x, ci: [x - 0.01, x + 0.01], verdict: 'ổn' }));
  ok(CS.balanceOf(mk([0.0, 0.01, -0.01, 0.005, -0.005])).ok === true, 'a tight spread is balanced');
  const off = CS.balanceOf(mk([0.0, 0.0, 0.0, 0.0, 0.08]));
  ok(off.ok === false && off.offenders.some(o => o.id === 's4'), 'an outlier is listed as an offender');
  eq(CS.balanceOf(mk([0.0, 0.01])).ok, null, 'too few rows: not decided');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED of ${checks} checks` : `balance_campaign: ${checks} checks OK`);
process.exit(bad ? 1 : 0);
