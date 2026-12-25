// Balance Lab policy registry: named computer-player policies for the seats of a simulated game (roadmap V1).
// A policy is what plays a computer seat: `builtin` = the built-in computer (decide = null, today's computer in the real game),
// `strategic` = tycoon-bots/strategic.js, the Lab personalities default / random / aggressive / conservative / investor / tactical
// (balance/personalities.js, L6), `team` (balance/team.js, T4). Later bots (V4 / V5 / V8) register here with register(name, def).
//
// Spec string (what --new / --old of balance/bots.js and `cfg.policy` hold):
//   builtin
//   strategic
//   strategic:{"horizon":6}          weights that differ from the defaults, as JSON ...
//   strategic:path/to/weights.json   ... or as a JSON file (resolved here, so a run keeps the weights, not the path)
// parseSpec rejects an unknown policy, an unknown weight and a weight of the wrong type, and returns the canonical spec (keys sorted).
//
// A table (cfg.policy of balance/simulate.js) = { base, alt?, alts? }: every seat plays `base`; when `alt` is given, `alts` seats
// (1 <= alts < smallest table) play `alt` instead. Which seats rotates with the game index (altSeats), so over a run every seat
// position holds the alternative policy equally often and the seat bias cancels.
'use strict';
const fs = require('fs');
const path = require('path');
const Strategic = require('../tycoon-bots/strategic.js');
const { PERSONALITIES } = require('./personalities.js');
const { TEAM_PLAYER } = require('./team.js');

// name → { defaults: weights object | null (no weights), files: sources the policy depends on (repo-relative, for the run's engine hash),
//          make(T, weights) → decide(G, s, legal) | null (null = the built-in computer),
//          usesSkills: does the policy choose skill actions itself (default true; strategic: true since V5a, its `skills` weight switches that off),
//          picks(weights, mode) → [idA, idB] | null (optional): the skills the policy picks in the lobby for its seat; null / no function = the engine's random picks }
const REGISTRY = new Map();
function register(name, def) {
  if (!/^[a-z][\w-]*$/.test(name)) throw new Error(`policy name "${name}" must be lower case letters, digits, _ or -`);
  if (REGISTRY.has(name)) throw new Error(`policy "${name}" is already registered`);
  if (typeof def.make !== 'function') throw new Error(`policy "${name}" has no make(T, weights)`);
  REGISTRY.set(name, { defaults: def.defaults || null, files: def.files || [], make: def.make, usesSkills: def.usesSkills !== false, picks: def.picks || null });
}
register('builtin', { make: () => null });
register('strategic', { picks: (weights, mode) => Strategic.pickSkills(mode, weights), defaults: Strategic.WEIGHTS, files: ['tycoon-bots/strategic.js', 'tycoon-bots/board-model.js'], make: (T, weights) => Strategic.make(T, { weights }) });

// powerAim (V5c): the built-in computer that aims its throw power by the expected value of the landing square. aim:false (default) = exactly the built-in computer (no decide function); { aim: true } turns it on
register('powerAim', { defaults: { aim: false, powerMin: Strategic.WEIGHTS.powerMin }, files: ['tycoon-bots/strategic.js', 'tycoon-bots/board-model.js'], make: (T, weights) => Strategic.makeAim(T, weights) });

// Lab personalities (L6, balance/personalities.js): default (= builtin), random, aggressive, conservative, investor, tactical
for (const [name, def] of Object.entries(PERSONALITIES)) register(name, { defaults: def.defaults, files: ['balance/personalities.js'], make: def.make, usesSkills: def.usesSkills });

// Team Player (T4, balance/team.js): plays for the team in Team Mode games
register('team', { defaults: TEAM_PLAYER.defaults, files: ['balance/team.js'], make: TEAM_PLAYER.make });

const names = () => [...REGISTRY.keys()];
const stable = o => JSON.stringify(Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]])));

// spec string → { name, weights (overrides only), spec (canonical) }. Throws on anything it does not know.
function parseSpec(spec) {
  if (typeof spec !== 'string' || !spec) throw new Error('a policy spec must be a non-empty string');
  const i = spec.indexOf(':'), name = i < 0 ? spec : spec.slice(0, i), arg = i < 0 ? '' : spec.slice(i + 1);
  const def = REGISTRY.get(name);
  if (!def) throw new Error(`unknown policy "${name}" (known: ${names().join(', ')})`);
  let weights = {};
  if (i >= 0) {
    if (!def.defaults) throw new Error(`policy "${name}" has no weights (got "${arg}")`);
    if (!arg) throw new Error(`policy spec "${spec}": weights are empty`);
    let text = arg;
    if (!/^[[{]/.test(arg)) { try { text = fs.readFileSync(arg, 'utf8'); } catch (e) { throw new Error(`policy "${name}": cannot read weights file ${arg}`); } }
    try { weights = JSON.parse(text); } catch (e) { throw new Error(`policy "${name}": weights are not valid JSON (${arg.startsWith('{') ? arg : path.basename(arg)})`); }
    if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new Error(`policy "${name}": weights must be a JSON object`);
    for (const k of Object.keys(weights)) {
      if (!(k in def.defaults)) throw new Error(`policy "${name}": unknown weight "${k}" (known: ${Object.keys(def.defaults).join(', ')})`);
      if (typeof weights[k] !== typeof def.defaults[k] || (typeof weights[k] === 'number' && !Number.isFinite(weights[k]))) throw new Error(`policy "${name}": weight "${k}" must be a ${typeof def.defaults[k]} (got ${JSON.stringify(weights[k])})`);
    }
  }
  return { name, weights, spec: Object.keys(weights).length ? `${name}:${stable(weights)}` : name };
}
// the same policy with more weights on top (--new-weights file.json); a weight already in the spec is overridden
function withWeights(spec, weights) {
  const p = parseSpec(spec);
  return parseSpec(`${p.name}:${stable(Object.assign({}, p.weights, weights))}`).spec;
}
// weights of a JSON file ({ "horizon": 6, … }); validated when the spec is parsed
function readWeights(file) {
  let w; try { w = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`cannot read weights file ${file}: ${e.message}`); }
  if (!w || typeof w !== 'object' || Array.isArray(w)) throw new Error(`${file}: weights must be a JSON object`);
  return w;
}

// table description → canonical { base, alt?, alts? } (specs canonical, alts checked against the smallest table)
function normalizePolicy(p, minPlayers) {
  if (!p || typeof p !== 'object') throw new Error('policy must be { base, alt, alts }');
  const out = { base: parseSpec(p.base || 'builtin').spec };
  if (p.alt !== undefined && p.alt !== null) {
    const alts = p.alts === undefined ? 1 : Number(p.alts);
    if (!Number.isInteger(alts) || alts < 1 || alts >= minPlayers) throw new Error(`the number of seats with the new policy must be an integer from 1 to ${minPlayers - 1} (the smallest table has ${minPlayers} players; got ${p.alts})`);
    out.alt = parseSpec(p.alt).spec; out.alts = alts;
  }
  return out;
}
// seats (of n) holding the alternative policy in game `index`; `cycle` = number of different table sizes of the run (players range
// a-b → b-a+1), so that games of one table size still step through every seat position
function altSeats(policy, n, index, cycle = 1) {
  if (!policy.alt) return [];
  const r = Math.floor(index / cycle) % n;
  return Array.from({ length: policy.alts }, (_, j) => (r + j) % n);
}
// spec of each of the n seats of game `index`
function assign(policy, n, index, cycle = 1) {
  const alt = new Set(altSeats(policy, n, index, cycle));
  return Array.from({ length: n }, (_, s) => (alt.has(s) ? policy.alt : policy.base));
}
// repo-relative sources a table depends on (added to the engine hash of a run)
function filesOf(policy) {
  const f = new Set(['balance/policies.js']);
  for (const spec of [policy.base, policy.alt]) if (spec) for (const x of REGISTRY.get(parseSpec(spec).name).files) f.add(x);
  return [...f];
}

// seat specs → decide(G, s, legal) for runGame / createController; null when every seat is the built-in computer.
// A policy instance is made once per engine and spec (policies keep no state between games).
const instances = new WeakMap();
function instance(T, spec) {
  let m = instances.get(T); if (!m) { m = new Map(); instances.set(T, m); }
  if (!m.has(spec)) { const p = parseSpec(spec); m.set(spec, REGISTRY.get(p.name).make(T, p.weights) || null); } // make gets the overrides, the bot adds its defaults
  return m.get(spec);
}
function makeDecide(T, seatSpecs) {
  const per = seatSpecs.map(spec => (spec ? instance(T, spec) : null));
  if (!per.some(Boolean)) return null;
  const hard = seatSpecs.map(spec => !!spec && hasPicks(spec) && !!instance(T, spec)); // V5f: a seat of a policy that owns its picks is a Hard computer: say so on the seat, the bot reads it to know who throws by power (Điều Khiển)
  return (G, s, legal) => { if (G.seats) hard.forEach((h, k) => { if (h && G.seats[k] && !G.seats[k].hard) G.seats[k].hard = true; }); return per[s] ? per[s](G, s, legal) : null; };
}

// Who plays the skills of a seat (optional skills on). A seat whose policy has a decide function is `decided`: only its policy chooses skills
// (strategic never does). A seat of `builtin` / `default` (no decide function) is not decided: the engine gives it the built-in skill rules (botSkillPick).
// plays(G, s) → boolean for runGame / createController; null when it would change nothing (no seat without decide function, or no seat with one):
// then the controller default applies (every seat decided / no hook at all).
const decides = (T, spec) => !!instance(T, spec);
const usesSkills = spec => REGISTRY.get(parseSpec(spec).name).usesSkills;
// lobby picks of each seat (V5a): the policy's own picks (strategic: pickSkills) or undefined = the engine draws them; only for seats whose policy has `picks`
function seatPicks(seatSpecs, mode) {
  return seatSpecs.map(spec => { if (!spec) return undefined; const p = parseSpec(spec), d = REGISTRY.get(p.name); return d.picks ? d.picks(p.weights, mode) || undefined : undefined; });
}
function makePlays(T, seatSpecs) {
  const per = seatSpecs.map(spec => !!spec && decides(T, spec));
  if (per.every(Boolean) || !per.some(Boolean)) return null;
  return (G, s) => per[s] === true;
}
// does the table mix seats with and without a decide function? (then skills-on results depend on plays, see simulate.js configHashOf)
// Same predicate as makePlays (`decides`: does make() return a decide function), so the hash and the behaviour cannot disagree
function mixesBuiltin(T, policy) {
  if (!policy || !policy.alt) return false;
  return decides(T, policy.base) !== decides(T, policy.alt);
}

// V5e: the skill a policy seat is forced to hold (the weight skillForce, strategic only), '' = none; the Lab adds a random second skill (balance/simulate.js)
const forcedSkill = spec => { if (!spec) return ''; const p = parseSpec(spec); return typeof p.weights.skillForce === 'string' ? p.weights.skillForce : ''; };
const hasPicks = spec => !!spec && !!REGISTRY.get(parseSpec(spec).name).picks; // a policy that owns its lobby picks (strategic = Hard): its seats are flagged skillsDistinct when the engine draws them
module.exports = { register, usesSkills, seatPicks, hasPicks, forcedSkill, makePlays, mixesBuiltin, names, parseSpec, withWeights, readWeights, normalizePolicy, altSeats, assign, filesOf, makeDecide };
