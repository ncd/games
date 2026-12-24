// Prototype engines for the pacing study: the real engine source with a few TEXTUAL patches applied to a COPY under balance/runs/_proto/<hash>/ (git-ignored).
// Nothing in the repo is edited; every patch is anchored on exact text of the engine and fails loudly when the anchor is not found exactly once.
//   const { protoRoot } = require('./protos.js');   protoRoot(spec) → directory that holds tycoon-hex/, tycoon2/ and a symlink tycoon-skills/ → require engines from there
// spec (JSON; every key optional):
//   rent:    { from, step, cap }      rent / visit fee x min(cap, 1 + step * (round - from)) once round > from            ("giờ cao điểm")
//            { fromEnd, flat }        rent x flat in the last `fromEnd` rounds before the round limit (G.maxRound)       ("last N rounds: double stakes")
//   salary:  { from, step, min }      salary x max(min, 1 - ...) : use step < 0 to let the salary fade (1 + step * (round - from), floored at min)
//   tax:     { from, step, cap } | { fromEnd, flat }   Thuế square x the same multiplier
//   events:  { every, chance, rounds } overrides EVENT_EVERY / EVENT_CHANCE / EV_ROUNDS
//   comeback:{ from, poorMult, below } salary x poorMult for a seat whose net worth is below `below` x the average of the active seats (from round `from`)
//   leaderTax:{ from, rate, gap }     a seat that passes Start while it is the richest and at least `gap` x the second richest pays `rate` x its cash to the poorest foe (catch-up)
//   lever:   { landmarkAdd, groupAdd, cashMult, salaryMult, taxRate }  LENGTH LEVERS: Landmark / colour-group win thresholds (board default + add), START_CASH x, SALARY x, TAX_RATE =
//   skillScale:{ from, step, x, cap } uniform late-game scaling of the numeric params of ALL skills (patched copy of tycoon-skills/skills.js): m = min(cap, 1 + x * ceil((round - from) / step)) once round > from;
//            rates and counts are multiplied (integers rounded, clamped to the declared range), rentMult scales its excess over 1; `uses`, thresholds and structural counts are not scaled; pace.js sets the round
//   landmark:{ from, need }           the landmark win needs `need` Landmarks from round `from` (default 6)
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const ROOT = path.join(__dirname, '..', '..', '..', '..');

const HELPERS = spec => `
const PROTO = ${JSON.stringify(spec)};
const lateM = (G, sp) => { if (!sp || !G) return 1; const n = sp.fromEnd !== undefined ? (G.maxRound ? G.round - (G.maxRound - sp.fromEnd) : 0) : G.round - (sp.from || 0); if (!(n > 0)) return 1; if (sp.flat !== undefined) return sp.flat; return Math.min(sp.cap === undefined ? Infinity : sp.cap, Math.max(sp.min === undefined ? 0 : sp.min, 1 + sp.step * n)); };
const lateSalary = (G, s) => { let m = lateM(G, PROTO.salary); const c = PROTO.comeback; if (c && G.round >= (c.from || 0)) { const act = active(G), avg = act.reduce((a, v) => a + netWorth(G, v), 0) / (act.length || 1); if (netWorth(G, s) < avg * (c.below === undefined ? 0.8 : c.below)) m *= c.poorMult; } return m; };
const leaderTaxStep = (G, s, steps) => { const lt = PROTO.leaderTax; if (!lt || G.round < (lt.from || 0)) return; const act = active(G); if (act.length < 3 || !act.includes(s)) return; const w = v => netWorth(G, v), rank = act.slice().sort((a, b) => w(b) - w(a));
  if (rank[0] !== s || w(s) < lt.gap * w(rank[1])) return; const foes = rank.filter(v => isFoe(G, s, v)); if (!foes.length) return; const to = foes[foes.length - 1], amt = r10(G.pl[s].cash * lt.rate); if (amt <= 0 || to === s) return; G.pl[s].cash -= amt; G.pl[to].cash += amt; steps.push({ k: 'pay', s, to, amt, why: 'leadertax' }); };
const landmarkNeed = G => (PROTO.landmark && G.round >= (PROTO.landmark.from || 0) ? PROTO.landmark.need : 6);
`;

function apply(text, file, spec) {
  const rep = (name, a, b) => { const n = text.split(a).length - 1; if (n !== 1) throw new Error(`${file}: proto patch "${name}": anchor found ${n} times`); text = text.replace(a, () => b); };
  rep('helpers', 'const PARITY_MAX = 3,', HELPERS(spec) + 'const PARITY_MAX = 3,');
  if (spec.rent) rep('rent', 'const evRent = (G, i) => (', 'const evRent = (G, i) => lateM(G, PROTO.rent) * (');
  if (spec.salary || spec.comeback) rep('salary', 'salary = r10(SALARY * ', 'salary = r10(SALARY * lateSalary(G, s) * ');
  if (spec.tax) rep('tax', "r10(netWorth(G, s) * TAX_RATE * (evOn(G, 'audit') ? 2 : 1))", "r10(netWorth(G, s) * TAX_RATE * (evOn(G, 'audit') ? 2 : 1) * lateM(G, PROTO.tax))");
  if (spec.events) rep('events', 'const EVENT_EVERY = 5, EVENT_CHANCE = 0.8, EV_ROUNDS = 3,', `const EVENT_EVERY = ${spec.events.every ?? 5}, EVENT_CHANCE = ${spec.events.chance ?? 0.8}, EV_ROUNDS = ${spec.events.rounds ?? 3},`);
  if (spec.leaderTax) rep('leaderTax', "  if (hasSkill(G, s, 'robber')) rob(s, steps);\n  land(s, steps);", "  if (hasSkill(G, s, 'robber')) rob(s, steps);\n  if (passGo) leaderTaxStep(G, s, steps);\n  land(s, steps);");
  if (spec.landmark) rep('landmark', 'if (landmarks(G, s) >= LANDMARK_WIN) return', 'if (landmarks(G, s) >= landmarkNeed(G)) return');
  if (spec.lever) {
    const L = spec.lever, sub = (name, re, f) => { const n = (text.match(new RegExp(re.source, 'g')) || []).length; if (n !== 1) throw new Error(`${file}: lever "${name}": anchor found ${n} times`); text = text.replace(re, f); };
    if (L.landmarkAdd) sub('landmark', /LANDMARK_WIN = (\(MAP\.LANDMARK_WIN \?\? 6\)|6)/, (m, a) => `LANDMARK_WIN = (${a}) + ${L.landmarkAdd}`);
    if (L.groupAdd) sub('group', /GROUP_WIN = (\(MAP\.GROUP_WIN \?\? 2\)|2)(?![0-9])/, (m, a) => `GROUP_WIN = (${a}) + ${L.groupAdd}`);
    if (L.cashMult) sub('cash', /START_CASH = (\(MAP\.START_CASH \?\? 3000\)|3000)/, (m, a) => `START_CASH = Math.round((${a}) * ${L.cashMult} / 10) * 10`);
    if (L.salaryMult) sub('salary', /SALARY = 300/, () => `SALARY = ${Math.round(300 * L.salaryMult / 10) * 10}`);
    if (L.taxRate !== undefined) sub('tax', /TAX_RATE = 0\.1/, () => `TAX_RATE = ${L.taxRate}`);
  }
  return text;
}
const SKILL_SCALE = spec => `
  const SCALE = ${JSON.stringify(spec.skillScale)}; let SCALE_ROUND = 0;
  const NOSCALE = ['uses', 'maxPerMove', 'minSteps', 'minMove', 'parityCap', 'reflectCount', 'minPaymentV0'];
  const scaleMult = () => { const n = SCALE_ROUND > SCALE.from ? Math.ceil((SCALE_ROUND - SCALE.from) / SCALE.step) : 0; return Math.min(SCALE.cap, 1 + SCALE.x * n); };
  function scaledParams(params, ranges) {
    const out = {};
    for (const k of Object.keys(params)) {
      const b = params[k], r = ranges[k];
      if (NOSCALE.includes(k)) { out[k] = b; continue; }
      Object.defineProperty(out, k, { enumerable: true, get() { const m = scaleMult(); if (m === 1) return b; let v = k === 'rentMult' ? 1 + (b - 1) * m : b * m; if (r.int) v = Math.round(v); v = Math.min(r.max, Math.max(r.min, v)); return r.int ? v : Math.round(v * 1e4) / 1e4; } });
    }
    return out;
  }
`;
function applySkills(text, spec) {
  const rep = (a, b) => { const n = text.split(a).length - 1; if (n !== 1) throw new Error(`skills.js: skillScale anchor found ${n} times: ${a.slice(0, 40)}`); text = text.replace(a, () => b); };
  rep('  function makeDef(raw) {', SKILL_SCALE(spec) + '  function makeDef(raw) {');
  rep('hooks: raw.hooks.slice(), prio: raw.prio, params, ranges,', 'hooks: raw.hooks.slice(), prio: raw.prio, params: scaledParams(params, ranges), ranges,');
  rep('tickRound, tickLap, tickTurnStart, paymentHooks,', 'tickRound, tickLap, tickTurnStart, paymentHooks, setScaleRound: r => { SCALE_ROUND = r; },');
  return text;
}

function protoRoot(spec) {
  const id = crypto.createHash('sha256').update(JSON.stringify(spec) + fs.readFileSync(path.join(ROOT, 'tycoon-hex/engine.js')).length).digest('hex').slice(0, 12);
  const dir = path.join(os.tmpdir(), 'pacing-proto', id); // patched copies live in /tmp, never in the repo
  if (!fs.existsSync(path.join(dir, 'ok'))) { // built in a private temp dir and renamed, so parallel processes never read a half-written engine
    const tmp = dir + '.tmp' + process.pid;
    fs.mkdirSync(path.join(tmp, 'tycoon-hex'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'tycoon2'), { recursive: true });
    for (const f of ['tycoon-hex/engine.js', 'tycoon2/engine.js']) fs.writeFileSync(path.join(tmp, f), apply(fs.readFileSync(path.join(ROOT, f), 'utf8'), f, spec));
    fs.copyFileSync(path.join(ROOT, 'tycoon2/maps.js'), path.join(tmp, 'tycoon2/maps.js'));
    if (spec.skillScale) { fs.mkdirSync(path.join(tmp, 'tycoon-skills')); fs.writeFileSync(path.join(tmp, 'tycoon-skills/skills.js'), applySkills(fs.readFileSync(path.join(ROOT, 'tycoon-skills/skills.js'), 'utf8'), spec)); }
    else fs.symlinkSync(path.join(ROOT, 'tycoon-skills'), path.join(tmp, 'tycoon-skills'));
    fs.writeFileSync(path.join(tmp, 'spec.json'), JSON.stringify(spec)); fs.writeFileSync(path.join(tmp, 'ok'), '1');
    fs.rmSync(dir, { recursive: true, force: true });
    try { fs.renameSync(tmp, dir); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  return dir;
}
module.exports = { protoRoot, apply, applySkills };
