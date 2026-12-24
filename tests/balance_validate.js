// Balance Lab candidate files (balance/validate.js): a good candidate passes, every rule of §8 rejects what it should,
// the CLI exit codes, and simulate.js plays a candidate file through --balance (same games as the plain overrides).
// usage: node tests/balance_validate.js
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { validateCandidate, overridesOf } = require('../balance/validate.js');
const { simulate } = require('../balance/simulate.js');
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };

const good = { id: 'rob-rate-12', kind: 'value', reason: 'Tên Trộm wins 9% above its share', expected: 'win rate within the fair interval', overrides: { ROB_RATE: 0.12 } };
const with_ = (patch, opts = { name: 'rob-rate-12' }) => validateCandidate(Object.assign({}, good, patch), opts);
const rejects = (r, re, m) => ok(!r.ok && r.errors.some(e => re.test(e)), `${m}: ${JSON.stringify(r.errors)}`);
const skillId = 'kimdan', param = Object.keys(require('../tycoon-skills/skills.js').REGISTRY.byId[skillId].params)[0];
const def = require('../tycoon-skills/skills.js').REGISTRY.byId[skillId].params[param];

// 1. accepted
ok(validateCandidate(good, { name: 'rob-rate-12' }).ok, 'good candidate rejected');
ok(with_({ overrides: { ROB_RATE: 0.12, BANKER_CAP: 400, WIZARD_HITS: 3 } }).ok, 'several ability numbers rejected');
ok(with_({ overrides: { skills: { [skillId]: { params: { [param]: def + 1 } } } } }).ok, 'a changed skill param rejected');
ok(with_({ overrides: { ROB_RATE: 0.15, MC_MULT: 3 } }).ok, 'a no-op value next to a real change rejected');
ok(with_({ overrides: { MC_MULT: 1.5, DIVA_MULT: 4, PHOENIX_MULT: 3, BANKER_CAP: 400 } }).ok, 'valid multipliers / cap rejected');
ok(with_({ overrides: { BANKER_CAP: null, ROB_RATE: 0.12 } }).ok, 'null for a key that defaults to null rejected');

// 2. envelope
rejects(with_({ id: 'other' }), /file name/, 'id differs from the file name');
rejects(with_({ id: 'bad id!' }, {}), /id must be/, 'bad id');
rejects(with_({ kind: 'both' }), /kind must/, 'bad kind');
rejects(with_({ reason: ' ' }), /reason/, 'empty reason');
rejects(with_({ expected: undefined }), /expected/, 'missing expected');
rejects(with_({ overrides: {} }), /non-empty/, 'empty overrides');
rejects(with_({ extra: 1 }), /unknown field extra/, 'unknown field');

// 3. character abilities: numbers only
rejects(with_({ overrides: { NOPE: 1 } }), /unknown balance key NOPE/, 'unknown balance key');
rejects(with_({ overrides: { ROB_RATE: '0.1' } }), /finite number/, 'string value');
rejects(with_({ overrides: { ROB_RATE: -0.1 } }), /negative/, 'negative value');
rejects(with_({ overrides: { ROB_RATE: 1.5 } }), /at most 1/, 'rate above 1');
rejects(with_({ overrides: { WIZARD_HITS: 1.5 } }), /whole number/, 'fractional count');
rejects(with_({ overrides: { ROB_RATE: null } }), /null is only allowed/, 'null for a key with a number default');
rejects(with_({ overrides: { skills: { mc: { variant: 'x' } } } }), /character/, 'variant for a character ability');
rejects(with_({ overrides: { mc: 2 } }), /is a character/, 'character id as a balance key');

// 3b. an ability keeps its effect (D15): neutralising values and no-ops
for (const [k, v] of [['ROB_RATE', 0], ['WIZARD_CHANCE', 0], ['DIVA_MULT', 0], ['AVENGER_BACK', 0], ['MC_MULT', 1], ['PHOENIX_MULT', 1], ['BANKER_CAP', 0]])
  rejects(with_({ overrides: { [k]: v } }), /neutralise|switch the ability off/, `${k}: ${v} accepted`);
rejects(with_({ overrides: { MC_MULT: 0.5 } }), /same side of 1/, 'multiplier reversed');
rejects(with_({ overrides: { ROB_RATE: 0.15 } }), /no-op/, 'default value accepted');
rejects(with_({ overrides: { BANKER_CAP: null } }), /no-op/, 'null for a null default is a no-op');
rejects(with_({ overrides: { skills: {} } }), /non-empty|no-op/, 'empty skills');
rejects(with_({ overrides: { skills: { [skillId]: {} } } }), /no-op/, 'empty skill entry');
rejects(with_({ overrides: { skills: { [skillId]: { params: { [param]: def } } } } }), /no-op/, 'skill param at the default');

// 4. optional skills
rejects(with_({ overrides: { skills: { nope: { params: {} } } } }), /unknown skill id/, 'unknown skill');
rejects(with_({ overrides: { skills: { [skillId]: { params: { nope: 1 } } } } }), /unknown param/, 'unknown skill param');
rejects(with_({ overrides: { skills: { [skillId]: { params: { [param]: 1e9 } } } } }), /outside/, 'param out of range');
rejects(with_({ overrides: { skills: { [skillId]: { variant: 'nope' } } } }), /unknown variant/, 'unknown variant');
// recharge cadence params (P1): a Lab candidate may change them per skill, within their ranges, and only for a skill that recharges
ok(with_({ overrides: { skills: { thienco: { params: { rechargeRounds: 6, rechargeLate: 3 } } } } }).ok, 'recharge params of a recharging skill accepted');
ok(with_({ overrides: { skills: { dinhthan: { params: { lateRound: 25 } } } } }).ok, 'lateRound of a control skill accepted');
rejects(with_({ overrides: { skills: { thienco: { params: { rechargeRounds: 0 } } } } }), /outside/, 'rechargeRounds below its range');
rejects(with_({ overrides: { skills: { thienco: { params: { rechargeLate: 41 } } } } }), /outside/, 'rechargeLate above its range');
rejects(with_({ overrides: { skills: { thienco: { params: { rechargeRounds: 2.5 } } } } }), /integer/, 'rechargeRounds must be a whole number');
rejects(with_({ overrides: { skills: { mailo: { params: { rechargeRounds: 5 } } } } }), /unknown param/, 'mailo does not recharge');
rejects(with_({ overrides: { skills: { thienhang: { params: { lateRound: 5 } } } } }), /unknown param/, 'thienhang (per lap) does not recharge');
ok(with_({ overrides: { skills: { thoikhong: { params: { rechargeRounds: 5, rechargeLate: 2 } } } } }).ok, 'thoikhong (Đổi Vận, P1b) recharges: its params are accepted');
// ENG-5 Hoãn Nợ: `rounds` is a whole number of 1..4, the skill recharges like the others
for (const r of [1, 3, 4]) ok(with_({ overrides: { skills: { hoanno: { params: { rounds: r } } } } }).ok, `hoanno rounds ${r} accepted`); // 2 is the default: a candidate that only says 2 is a no-op
rejects(with_({ overrides: { skills: { hoanno: { params: { rounds: 2 } } } } }), /no-op/, 'hoanno rounds 2 is the default: a no-op candidate');
rejects(with_({ overrides: { skills: { hoanno: { params: { rounds: 0 } } } } }), /outside/, 'hoanno rounds below 1');
rejects(with_({ overrides: { skills: { hoanno: { params: { rounds: 5 } } } } }), /outside/, 'hoanno rounds above 4');
rejects(with_({ overrides: { skills: { hoanno: { params: { rounds: 1.5 } } } } }), /integer/, 'hoanno rounds must be a whole number');
ok(with_({ overrides: { skills: { hoanno: { params: { rechargeRounds: 6, rechargeLate: 3 } } } } }).ok, 'hoanno recharge params accepted');
// no skill declares a variant yet, so an accepted effect candidate cannot be written; the rules around it are checked here
rejects(with_({ kind: 'effect' }), /needs at least one skill whose variant changes/, 'effect candidate without a variant');

// 5. files: CLI exit codes, simulate reads a candidate file
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-validate-'));
const w = (n, o) => { const f = path.join(tmp, n + '.json'); fs.writeFileSync(f, JSON.stringify(o)); return f; };
const fGood = w('rob-rate-12', good), fBad = w('bad', Object.assign({}, good, { id: 'bad', overrides: { NOPE: 1 } }));
const cli = (...a) => spawnSync('node', [path.join(__dirname, '..', 'balance', 'validate.js'), ...a], { encoding: 'utf8' });
ok(cli(fGood).status === 0, 'CLI: good file did not exit 0');
ok(cli(fBad).status === 1 && /NOPE/.test(cli(fBad).stdout), 'CLI: bad file did not exit 1 naming the key');
ok(cli(path.join(tmp, 'missing.json')).status === 2, 'CLI: missing file did not exit 2');
ok(cli(tmp).status === 1, 'CLI: a directory with one bad file did not exit 1');
ok(overridesOf(good).ROB_RATE === 0.12 && overridesOf({ ROB_RATE: 0.12 }).ROB_RATE === 0.12, 'overridesOf');

(async () => {
  const o = { out: tmp, games: 4, seed: 3, workers: 0 };
  const a = await simulate(Object.assign({ runId: 'cand', balance: fGood }, o));
  const b = await simulate(Object.assign({ runId: 'plain', balance: w('plain', { ROB_RATE: 0.12 }) }, o));
  ok(a.records.map(r => r.hash).join() === b.records.map(r => r.hash).join(), 'candidate file plays differently from its plain overrides');
  ok(a.manifest.cfg.balance.ROB_RATE === 0.12 && !('overrides' in a.manifest.cfg.balance), 'manifest does not hold the unwrapped overrides');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `${bad} failed` : 'balance validate: all ok');
  process.exit(bad ? 1 : 0);
})();
