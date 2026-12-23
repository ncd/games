// Balance Lab personalities (L6, balance/personalities.js): registered in balance/policies.js, deterministic, never refused by the rules,
// games finish, they play differently from the built-in computer, and with skills on they choose skill actions (without S3 code: only what
// legalActions lists). Also: the weights and the personality sources are part of the config hash of a run.
// usage: node tests/balance_personalities.js
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../balance/policies.js');
const { simulate } = require('../balance/simulate.js');
const { runGame, botSeats } = require('../balance/runner.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };
const throws = (f, re, m) => { try { f(); fail(m + ' (no error)'); } catch (e) { ok(re.test(e.message), `${m}: wrong error ${e.message}`); } };
const NAMES = ['default', 'random', 'aggressive', 'conservative', 'investor', 'tactical'];
const BOARDS = [['tycoon-hex', () => require('../tycoon-hex/engine.js')], ['tycoon2:square', () => require('../tycoon2/engine.js').forMap('square')], ['tycoon2:hex', () => require('../tycoon2/engine.js').forMap('hex')]];
const OPTS = { mortOn: true, aucOn: true, loanOn: true };

(async () => {
  // 1. registry and specs
  for (const n of NAMES) ok(P.names().includes(n), `${n} is not registered`);
  ok(P.names().slice(0, 2).join() === 'builtin,strategic', 'builtin and strategic stay first');
  ok(P.parseSpec('tactical:{"reserve":100,"groupFocus":false}').spec === 'tactical:{"groupFocus":false,"reserve":100}', 'canonical spec of a personality');
  throws(() => P.parseSpec('default:{"reserve":1}'), /has no weights/, 'default takes no weights');
  throws(() => P.parseSpec('aggressive:{"reserv":1}'), /unknown weight "reserv"/, 'unknown personality weight');
  throws(() => P.parseSpec('random:{"skillRate":"a lot"}'), /must be a number/, 'weight of the wrong type');
  ok(P.filesOf({ base: 'tactical' }).includes('balance/personalities.js'), 'personality source missing from the engine hash files');
  ok(P.normalizePolicy({ base: 'random', alt: 'aggressive', alts: 1 }, 2).alt === 'aggressive', 'personality as a table policy');

  for (const [board, load] of BOARDS) {
    const T = load();
    for (const skills of [false, true]) {
      const opts = skills ? Object.assign({ skills: true }, OPTS) : OPTS, seats = botSeats(T, 4);
      const base = runGame(T, { seed: 21, seats, opts });
      for (const name of NAMES) {
        let refused = 0, skillActs = 0, finished = 0, differs = 0, decisions = 0;
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const make = () => { const d = P.makeDecide(T, [name, name, name, name]); return d && ((G, s, l) => { const a = d(G, s, l); decisions++; if (a && a.t === 'skill') skillActs++; return a; }); };
          const run = () => runGame(T, { seed, seats, opts, decide: make(), onReject: () => refused++ });
          const r = run(), again = runGame(T, { seed, seats, opts, decide: P.makeDecide(T, [name, name, name, name]) });
          if (r.phase === 'over') finished++;
          ok(r.hash === again.hash, `${board} skills=${skills} ${name} seed ${seed}: same seed gave another game`);
          if (r.hash !== runGame(T, { seed, seats, opts }).hash) differs++;
        }
        ok(refused === 0, `${board} skills=${skills} ${name}: ${refused} refused actions`);
        ok(finished === 6, `${board} skills=${skills} ${name}: only ${finished}/6 games finished`);
        if (name === 'default') ok(differs === 0 && decisions === 0, `${board} default must be the built-in computer`);
        else ok(differs > 0, `${board} skills=${skills} ${name} plays exactly like the built-in computer`);
        if (skills && name !== 'default') ok(skillActs > 0 || !T.SKILLS_WIRED.length, `${board} ${name} never chose a skill action (skills on)`);
        if (!skills) ok(skillActs === 0, `${board} ${name} chose a skill with skills off`);
      }
      ok(base.phase === 'over', `${board} base game did not finish`);
    }
  }

  // 2. a run through simulate(): records carry the personalities, no refused action, weights and sources are in the config hash
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-pers-'));
  const run = (id, policy, opts) => simulate({ out: tmp, runId: id, games: 6, seed: 5, board: 'tycoon2:hex', players: 4, workers: 0, policy, opts });
  const a = await run('a', { base: 'random', alt: 'tactical', alts: 1 }), b = await run('b', { base: 'random', alt: 'tactical:{"reserve":100}', alts: 1 });
  const recs = d => fs.readFileSync(path.join(d, 'games.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const ra = recs(path.join(tmp, 'a'));
  ok(ra.every(r => r.refused === 0 && r.policies.filter(x => x === 'tactical').length === 1 && r.policies.filter(x => x === 'random').length === 3), 'records of a personality table');
  // the weights travel in cfg.policy (the manifest keeps the canonical spec); the personality sources are in the engine / config hash
  ok(b.manifest.cfg.policy.alt === 'tactical:{"reserve":100}' && a.manifest.cfg.policy.alt === 'tactical', 'personality spec not kept in the manifest');
  const plain = await run('plain', undefined);
  ok(a.manifest.configHash && a.manifest.configHash !== plain.manifest.configHash, 'personality sources are not in the config hash');
  await run('s', { base: 'random' }, { skills: true });
  ok(recs(path.join(tmp, 's')).every(r => r.refused === 0 && r.winner !== undefined), 'random skill games: refused actions');
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
