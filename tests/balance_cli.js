// Balance Lab CLI (balance/simulate.js): same seed => same games whatever the worker count, a half-finished run is
// completed by resuming it, a game replays alone from its seed and its hash matches the stored one.
// usage: node tests/balance_cli.js
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { simulate, replay, gameSeed } = require('../balance/simulate.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-cli-'));
const run = (o, id) => simulate(Object.assign({ out: tmp, runId: id, games: 6, seed: 5, workers: 0 }, o));
const lines = id => fs.readFileSync(path.join(tmp, id, 'games.jsonl'), 'utf8');
const hashes = r => r.records.map(x => x.hash).join();
const throws = async (f, m) => { try { await f(); fail(m); } catch (e) { /* expected */ } };

(async () => {
  // 1. per-game seeds: pure function of (base seed, index); same seed => same games, other seed => other games
  ok(gameSeed(5, 3) === gameSeed(5, 3) && gameSeed(5, 3) !== gameSeed(5, 4) && gameSeed(5, 3) !== gameSeed(6, 3), 'gameSeed is not a pure, distinct function of (seed, index)');
  const a = await run({}, 'a'), b = await run({}, 'b'), c = await run({ seed: 6 }, 'c');
  ok(a.records.length === 6 && a.records.every(r => r.phase === 'over'), 'games did not all finish');
  ok(new Set(a.records.map(r => r.hash)).size === 6, 'games of one run are not distinct');
  ok(hashes(a) === hashes(b) && lines('a') === lines('b'), 'same seed gave different games');
  ok(hashes(a) !== hashes(c), 'other base seed gave the same games');
  ok(a.records.every((r, i) => r.index === i && r.seed === gameSeed(5, i)), 'records do not carry index / per-game seed');
  ok(a.manifest.status === 'complete' && a.manifest.counts.games === 6 && /^[0-9a-f]{16}$/.test(a.manifest.configHash) && a.manifest.sessions.length === 1, 'manifest incomplete');

  // 2. worker count does not change anything (file content, order and manifest config)
  const w1 = await run({ workers: 1 }, 'w1'), w2 = await run({ workers: 2 }, 'w2'), w3 = await run({ workers: 3, games: 10 }, 'w3');
  ok(lines('w1') === lines('a') && lines('w2') === lines('a'), '1 worker and 2 workers wrote different games.jsonl');
  ok(w2.session.workers === 2 && w2.manifest.configHash === a.manifest.configHash, 'second run did not use 2 workers / config hash differs');
  ok(lines('w3').startsWith(lines('a')) && w3.records.length === 10, '3 workers: first 6 games differ from the 6-game run');

  // 3. resume: a partly written run (plus a torn last line from a killed process) is completed, nothing replayed
  fs.mkdirSync(path.join(tmp, 'r')); fs.copyFileSync(path.join(tmp, 'a', 'manifest.json'), path.join(tmp, 'r', 'manifest.json'));
  fs.writeFileSync(path.join(tmp, 'r', 'games.jsonl'), a.records.slice(0, 2).map(r => JSON.stringify(r) + '\n').join('') + '{"index":2,"seed":');
  const r = await run({ workers: 2 }, 'r');
  ok(r.session.played === 4, `resume played ${r.session.played} games, expected 4`);
  ok(lines('r') === lines('a'), 'resumed run differs from a straight run');
  ok(r.manifest.sessions.length === 2 && r.manifest.status === 'complete', 'resume did not record a second session');
  const again = await run({}, 'r');
  ok(again.session.played === 0 && lines('r') === lines('a'), 'finishing a finished run played games again');
  const more = await run({ games: 8, workers: 2 }, 'r');
  ok(more.session.played === 2 && more.records.length === 8, 'more games on a finished run did not append 2');
  await throws(() => run({ seed: 99 }, 'r'), 'resume accepted a run dir with another seed');
  await throws(() => run({ players: 3 }, 'r'), 'resume accepted a run dir with another player count');

  // 4. replay: one game alone from its seed matches the stored hash; a tampered record does not
  for (const i of [0, 3, 5]) { const p = replay(path.join(tmp, 'a'), i); ok(p.match && p.got.hash === a.records[i].hash && p.seed === gameSeed(5, i), `replay of game ${i} did not match`); }
  ok(replay(path.join(tmp, 'a', 'manifest.json'), 1).match, 'replay by manifest path did not match');
  const gf = path.join(tmp, 'a', 'games.jsonl');
  fs.writeFileSync(gf, lines('a').replace(a.records[2].hash, '0000000000000000'));
  ok(!replay(path.join(tmp, 'a'), 2).match && replay(path.join(tmp, 'a'), 3).match, 'tampered hash was not reported as a mismatch');
  fs.writeFileSync(gf, lines('b'));
  const cli = ['balance/simulate.js', '--replay', path.join(tmp, 'a'), '--game', '4'];
  const out = execFileSync('node', cli, { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  ok(/MATCH/.test(out) && !/MISMATCH/.test(out), 'CLI replay did not report MATCH: ' + out);
  let code = 0; try { execFileSync('node', ['balance/simulate.js', '--board', 'nope'], { cwd: path.join(__dirname, '..'), stdio: 'pipe' }); } catch (e) { code = e.status; }
  ok(code === 2, 'bad CLI arguments should exit with 2, got ' + code);

  // 4b. a run written before the `out` field existed: its lines still replay (MATCH), and resuming it appends new-format lines
  fs.mkdirSync(path.join(tmp, 'old')); fs.copyFileSync(path.join(tmp, 'a', 'manifest.json'), path.join(tmp, 'old', 'manifest.json'));
  fs.writeFileSync(path.join(tmp, 'old', 'games.jsonl'), a.records.map(q => { const o = Object.assign({}, q); delete o.out; return JSON.stringify(o) + '\n'; }).join(''));
  ok(a.records.every(q => Array.isArray(q.out) && q.out.length === q.chars.length), 'records carry no per-seat bankruptcy flags (out)');
  ok(replay(path.join(tmp, 'old'), 4).match, 'replay of a record without `out` did not match');
  const oldMore = await run({ games: 8 }, 'old');
  ok(oldMore.session.played === 2 && oldMore.records.length === 8 && !('out' in oldMore.records[0]) && Array.isArray(oldMore.records[7].out), 'resume of an old-format run did not append 2 new-format games');

  // 5. every board, player range and characters, balance overrides
  for (const board of ['tycoon', 'tycoon-hex', 'tycoon2:hex']) {
    const id = 'board-' + board.replace(':', '-'), x = await run({ board, games: 3, workers: 2, players: '2-3' }, id), y = await run({ board, games: 3, workers: 0, players: '2-3' }, id + '-y');
    ok(x.records.every(q => q.phase === 'over') && hashes(x) === hashes(y), `${board}: games did not finish / differ between worker counts`);
    ok(x.records.map(q => q.players).join() === '2,3,2', `${board}: player range did not cycle by game index: ${x.records.map(q => q.players)}`);
  }
  const ch = await run({ chars: 'mc,boss', games: 2 }, 'chars');
  ok(ch.records.every(q => q.chars[0] === 'mc' && q.chars[1] === 'boss'), 'characters were not seated');
  fs.writeFileSync(path.join(tmp, 'bal.json'), JSON.stringify({ MC_MULT: 3 }));
  const bal = await run({ balance: path.join(tmp, 'bal.json'), chars: 'mc', games: 2 }, 'bal'), base = await run({ chars: 'mc', games: 2 }, 'bal-base');
  ok(bal.manifest.cfg.balance.MC_MULT === 3 && bal.manifest.balanceEffective.MC_MULT === 3 && bal.manifest.configHash !== base.manifest.configHash, 'balance overrides not applied / not in the manifest hash');
  ok(replay(path.join(tmp, 'bal'), 1).match, 'replay of a run with balance overrides did not match');
  fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify({ NOPE: 1 }));
  await throws(() => run({ balance: path.join(tmp, 'bad.json') }, 'bad'), 'unknown balance key accepted');
  // a candidate file (has id / kind) must pass validateCandidate before any game is played
  const cand = (n, o) => { const f = path.join(tmp, n + '.json'); fs.writeFileSync(f, JSON.stringify(Object.assign({ id: n, kind: 'value', reason: 'r', expected: 'e' }, o))); return f; };
  await throws(() => run({ balance: cand('cand-bad', { overrides: { MC_MULT: 1 } }), games: 2 }, 'cand-bad'), 'an invalid candidate was accepted by simulate');
  ok(!fs.existsSync(path.join(tmp, 'cand-bad', 'games.jsonl')), 'an invalid candidate played games before stopping');
  const cs = require('child_process').spawnSync('node', ['balance/simulate.js', '--balance', cand('cand-bad2', { overrides: { ROB_RATE: 0 } }), '--games', '1', '--out', tmp, '--run-id', 'cand-cli'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  ok(cs.status !== 0 && /not a valid candidate/.test(cs.stderr) && !fs.existsSync(path.join(tmp, 'cand-cli')), 'CLI: an invalid candidate did not stop before playing');
  ok((await run({ balance: cand('cand-ok', { overrides: { MC_MULT: 3 } }), chars: 'mc', games: 1 }, 'cand-ok')).manifest.cfg.balance.MC_MULT === 3, 'a valid candidate file was not played');
  await throws(() => run({ chars: 'nobody' }, 'bad2'), 'unknown character accepted');
  await throws(() => run({ players: '1' }, 'bad3'), 'players below 2 accepted');

  // 6. the effective skill params are part of the config hash (S2-C): only for runs with skills on, independent of how the overrides are written
  {
    const B = require('../balance/simulate.js'), K = require('../tycoon-skills/skills.js'), crypto = require('crypto');
    const sha16 = x => crypto.createHash('sha256').update(x).digest('hex').slice(0, 16);
    const base = K.REGISTRY, h0 = B.skillsHash(base), withP = o => K.withSkillParams(o);
    // stable: same value again, and from another process
    ok(/^[0-9a-f]{16}$/.test(h0) && B.skillsHash(K.REGISTRY) === h0 && B.skillsHash(withP({})) === h0, 'skills hash is not a stable 16-hex value for the default registry');
    ok(execFileSync('node', ['-e', "console.log(require('./balance/simulate.js').skillsHash(require('./tycoon-skills/skills.js').REGISTRY))"], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }).trim() === h0, 'skills hash differs between process runs');
    // key order and spelling do not matter: the explicit default is the default
    const o1 = { sucdia: { params: { maxSteps: 6, minSteps: 2 } }, kimdan: { params: { uses: 3, refundRate: 0.4 } } }, o2 = { kimdan: { params: { refundRate: 0.4, uses: 3 } }, sucdia: { params: { minSteps: 2, maxSteps: 6 } } };
    ok(B.skillsHash(withP(o1)) === B.skillsHash(withP(o2)) && B.skillsHash(withP(o1)) !== h0, 'skills hash depends on the key order of the overrides / ignores them');
    ok(B.skillsHash(withP({ kimdan: { params: { refundRate: 0.3 } }, tamlinh: { params: {}, variant: null } })) === h0, 'an explicit default changed the skills hash');
    // every param of every skill changes it, and every change gives its own hash
    const seen = new Map([[h0, 'default']]); let n = 0;
    for (const d of base.list) for (const k of Object.keys(d.params)) {
      const r = d.ranges[k], cand = [r.min, r.max, r.int ? Math.round((r.min + r.max) / 2) : (r.min + r.max) / 2, d.params[k] + 1, d.params[k] - 1].filter(v => v !== d.params[k] && v >= r.min && v <= r.max);
      let reg = null; for (const v of cand) { try { reg = withP({ [d.id]: { params: { [k]: v } } }); break; } catch (e) { /* params that must hold together */ } }
      if (!reg) { fail(`no valid other value for ${d.id}.${k}`); continue; }
      const h = B.skillsHash(reg); n++;
      ok(!seen.has(h), `${d.id}.${k}: hash equals ${seen.get(h)}`); seen.set(h, d.id + '.' + k);
    }
    ok(n >= 50, `only ${n} params checked`);
    // a variant: the selected one counts (none is declared by the registry yet, so build one)
    const raw = K.RAW_DEFS.map(r => (r.id === 'kimdan' ? Object.assign({}, r, { variants: { alt: { text: 'x' } }, variant: 'alt' }) : r)), rawNo = K.RAW_DEFS.map(r => (r.id === 'kimdan' ? Object.assign({}, r, { variants: { alt: { text: 'x' } } }) : r));
    ok(B.skillsHash(K.buildRegistry(raw)) !== B.skillsHash(K.buildRegistry(rawNo)) && B.skillsHash(K.buildRegistry(rawNo)) === h0, 'the selected variant must change the skills hash (a declared, unselected one must not)');
    // config hash: skills off = the old formula whatever the skill params; skills on adds them
    const ob = { mortOn: true, aucOn: true, loanOn: true }, run2 = (o, id) => B.simulate(Object.assign({ out: tmp, runId: id, games: 2, seed: 3, workers: 0, board: 'tycoon-hex', players: '2' }, o));
    const offA = await run2({ opts: ob }, 'sk-offA'), offB = await run2({ opts: ob, balance: { skills: { kimdan: { params: { refundRate: 0.4 } } } } }, 'sk-offB');
    const T = B.loadEngine('tycoon-hex', {});
    ok(offA.manifest.configHash === sha16(offA.manifest.engineHash + B.balanceHash(T)) && offB.manifest.configHash === offA.manifest.configHash && !('skillsHash' in offA.manifest), 'skills off: the config hash changed or carries skill params');
    const onA = await run2({ opts: Object.assign({ skills: true }, ob) }, 'sk-onA'), onB = await run2({ opts: Object.assign({ skills: true }, ob), balance: { skills: { kimdan: { params: { refundRate: 0.4 } } } } }, 'sk-onB');
    const onC = await run2({ opts: Object.assign({ skills: true }, ob), balance: { skills: { kimdan: { params: { refundRate: 0.3 } } } } }, 'sk-onC'); // explicit default
    ok(onA.manifest.skillsHash === B.skillsHash(T.SKILLS) && onB.manifest.skillsHash !== onA.manifest.skillsHash && onB.manifest.configHash !== onA.manifest.configHash && onA.manifest.configHash !== offA.manifest.configHash, 'skills on: the skill params are not in the config hash');
    ok(onC.manifest.skillsHash === onA.manifest.skillsHash && onC.manifest.configHash === onA.manifest.configHash && onB.manifest.skillsEffective.find(x => x[0] === 'kimdan')[2].find(x => x[0] === 'refundRate')[1] === 0.4, 'same effective params must give the same hash / manifest records the effective params');
    // resume: other skill params are another run (cfg differs); even with the cfg tampered to look equal the config hash refuses it
    await throws(() => run2({ opts: Object.assign({ skills: true }, ob), balance: { skills: { kimdan: { params: { refundRate: 0.5 } } } } }, 'sk-onB'), 'resume accepted a run dir with other skill params');
    const mf = path.join(tmp, 'sk-onB', 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    m.cfg.balance = { skills: { kimdan: { params: { refundRate: 0.5 } } } }; fs.writeFileSync(mf, JSON.stringify(m));
    let err = null; try { await run2({ opts: Object.assign({ skills: true }, ob), balance: { skills: { kimdan: { params: { refundRate: 0.5 } } } } }, 'sk-onB'); } catch (e) { err = e; }
    ok(err && /another engine or balance/.test(err.message), 'the config hash did not refuse a run dir played with other skill params: ' + (err && err.message));
    ok(B.replay(path.join(tmp, 'sk-onC'), 1).match && !B.replay(path.join(tmp, 'sk-onC'), 1).engineChanged, 'replay of a skills run');
    // replay of a run whose skill params were changed afterwards reports it
    const mf2 = path.join(tmp, 'sk-onA', 'manifest.json'), m2 = JSON.parse(fs.readFileSync(mf2, 'utf8'));
    m2.cfg.balance = { skills: { kimdan: { params: { refundRate: 0.5 } } } }; fs.writeFileSync(mf2, JSON.stringify(m2));
    ok(B.replay(path.join(tmp, 'sk-onA'), 0).engineChanged, 'replay does not notice other skill params');
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
