#!/usr/bin/env node
// Balance Lab candidate files: the format of a proposed balance change and its checker.
//
//   node balance/validate.js [<candidate.json | dir> ...]          default dir balance/config/candidates
//   npm run balance:validate -- balance/config/candidates/rob-rate-12.json
//   (a directory is not scanned recursively: candidates/applied/ keeps the files that became the default, they would be no-ops)
//
// A candidate file is what the AI reviewer writes (balance/REVIEW.md) and what balance:simulate / balance:compare play
// (`--balance <candidate.json>` reads its `overrides`; a plain overrides file without the wrapper still works):
//   {
//     "id": "rob-rate-12",                      the file name without .json (letters, digits, _ . -)
//     "kind": "value" | "effect",               value = only numbers change; effect = an optional skill gets another named variant
//     "reason": "…", "expected": "…",           why, and what the Lab should show afterwards (both required, non-empty)
//     "overrides": {
//       "ROB_RATE": 0.12,                       keys of BALANCE (character abilities): numbers only
//       "skills": { "kimdan": { "params": { "refundRate": 0.4 }, "variant": "name" | null } }   optional skills only
//     },
//     "texts": { "<skill id>": { "nameVi": "…", "tooltip": "…" } }   required for every skill whose variant changes
//   }
// Rules (docs/design/team-skills.md §8, decision D15): the effect of a character ability never changes, only its values; an
// optional skill may also change effect, through a variant its registry entry declares. Checked here, before any game is
// played: unknown keys / skills / params / variants, values outside the range declared next to the default (skills) or
// outside the sanity range below (abilities), a variant in a "value" candidate, an "effect" candidate without a variant,
// missing texts. The engines then build with the overrides, so everything their own checks reject is rejected as well.
// A value must keep the ability's effect in the same direction (D15): a *_MULT stays on the same side of 1 as its default, any other
// value stays > 0 (BANKER_CAP, default null = no cap, may be set to a number > 0); a candidate whose overrides all equal the defaults is rejected.
// Exit code 0 = every file valid, 1 = a file is invalid, 2 = usage / unreadable file.
'use strict';
const fs = require('fs');
const path = require('path');
const Hex = require('../tycoon-hex/engine.js');
const T2 = require('../tycoon2/engine.js');
const Skills = require('../tycoon-skills/skills.js');

const DEFAULT_DIR = path.join(__dirname, 'config', 'candidates');
const KINDS = ['value', 'effect'];
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim().length > 0;
// BALANCE numbers that count things (whole numbers >= 1); the other numbers are money or rates
const COUNTS = ['WIZARD_HITS', 'INVESTOR_TOP', 'RACER_ROLLS', 'PHOENIX_RANK', 'PILOT_LAPS', 'MAGNET_RANGE'];
// a share of something that defaults to <= 1 stays within 0..1 (rates, chances, discounts, cuts)
// multipliers: 1 means no effect, the sign of (value - 1) is the direction of the ability
const MULT_KEY = /_MULT$/;
const SHARE_KEY = /(RATE|CHANCE|OFF|CUT|BACK|BONUS)$/;

// overrides of a --balance file: a candidate (has `overrides`) or a plain overrides object
function overridesOf(json) {
  if (!isObj(json)) throw new Error('a balance file must hold a JSON object');
  return 'overrides' in json && isObj(json.overrides) ? json.overrides : json;
}
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

// validateCandidate(candidate[, { name }]) → { ok, errors: [string] }; name = file name without .json (the id must equal it)
function validateCandidate(c, { name = null } = {}) {
  const errors = [], err = m => errors.push(m);
  if (!isObj(c)) return { ok: false, errors: ['the candidate must be a JSON object'] };
  for (const k of Object.keys(c)) if (!['id', 'kind', 'reason', 'expected', 'overrides', 'texts'].includes(k)) err(`unknown field ${k}`);
  if (typeof c.id !== 'string' || !/^[\w.-]+$/.test(c.id)) err('id must be letters, digits, _ . -');
  else if (name !== null && c.id !== name) err(`id "${c.id}" must equal the file name "${name}"`);
  if (!KINDS.includes(c.kind)) err(`kind must be one of ${KINDS.join(', ')}`);
  if (!isText(c.reason)) err('reason is required');
  if (!isText(c.expected)) err('expected is required');
  if (!isObj(c.overrides) || !Object.keys(c.overrides).length) { err('overrides must be a non-empty object'); return { ok: false, errors }; }

  const base = T2.forMap('square').BAL, chars = new Set(T2.forMap('square').CHARS.map(x => x.id));
  const { skills, ...bal } = c.overrides;
  // character abilities: numbers only
  for (const k of Object.keys(bal)) {
    const v = bal[k];
    if (!(k in base)) { err(chars.has(k) ? `${k} is a character: abilities change only through the BALANCE numbers, never as a skill entry` : `unknown balance key ${k}`); continue; }
    if (v === null) { if (base[k] !== null) err(`${k}: null is only allowed for a key whose default is null`); continue; }
    if (typeof v !== 'number' || !Number.isFinite(v)) { err(`${k} must be a finite number`); continue; }
    if (v < 0) err(`${k} = ${v} must not be negative`);
    if (COUNTS.includes(k) && (!Number.isInteger(v) || v < 1)) err(`${k} = ${v} must be a whole number >= 1`);
    if (SHARE_KEY.test(k) && typeof base[k] === 'number' && base[k] <= 1 && v > 1) err(`${k} = ${v} is a share and must be at most 1`);
    // the ability keeps its effect (D15): a multiplier stays on the same side of 1 as its default, any other value stays > 0
    // (a key that defaults to null, BANKER_CAP, is "no cap": a cap must be > 0, 0 would switch the ability off)
    if (v >= 0) {
      if (MULT_KEY.test(k) && typeof base[k] === 'number') { if (v === 1 || (v - 1) * (base[k] - 1) <= 0) err(`${k} = ${v} would neutralise or reverse the ability: a multiplier must stay on the same side of 1 as its default ${base[k]}`); }
      else if (!MULT_KEY.test(k) && v <= 0) err(`${k} = ${v} would switch the ability off: it must be > 0`);
    }
  }
  // optional skills: ids, params, variants (ranges are the registry's own); a variant is an effect change
  const changed = [];
  if (skills !== undefined) {
    if (!isObj(skills)) err('skills must be an object { <skill id>: { params, variant } }');
    else for (const id of Object.keys(skills)) {
      if (chars.has(id)) { err(`${id} is a character: the effect of a character ability never changes (no variant)`); continue; }
      const def = Skills.REGISTRY.byId[id], o = skills[id];
      if (!def) { err(`unknown skill id ${id}`); continue; }
      if (!isObj(o) || o.variant === undefined || o.variant === def.variant) continue;
      if (o.variant !== null && !Object.prototype.hasOwnProperty.call(def.variants, o.variant)) err(`${id}: unknown variant ${JSON.stringify(o.variant)}`);
      else changed.push(id);
    }
  }
  if (c.kind === 'value' && changed.length) err(`kind "value" cannot change a variant (${changed.join(', ')}): use kind "effect"`);
  if (c.kind === 'effect' && !changed.length) err('kind "effect" needs at least one skill whose variant changes');
  if (c.texts !== undefined && !isObj(c.texts)) err('texts must be an object');
  for (const id of changed) {
    const t = isObj(c.texts) ? c.texts[id] : null;
    if (!isObj(t) || !isText(t.nameVi) || !isText(t.tooltip)) err(`texts.${id} needs nameVi and tooltip: the effect of ${id} changes`);
  }
  if (isObj(c.texts)) for (const id of Object.keys(c.texts)) if (!changed.includes(id)) err(`texts.${id} given but the effect of ${id} does not change`);
  if (errors.length) return { ok: false, errors };
  // a candidate that changes nothing (every value equals its default) is no candidate
  const sameAsDefault = k => bal[k] === base[k];
  let changes = Object.keys(bal).some(k => !sameAsDefault(k)) || changed.length > 0;
  if (!changes && isObj(skills)) {
    for (const id of Object.keys(skills)) {
      const def = Skills.REGISTRY.byId[id], p = isObj(skills[id]) && isObj(skills[id].params) ? skills[id].params : {};
      if (Object.keys(p).some(n => p[n] !== def.params[n])) changes = true;
    }
  }
  if (!changes) { err('no-op: every override equals the default, nothing would change'); return { ok: false, errors }; }

  // the engines have the last word (skill ranges, cross-checks of params, unknown keys); both boards and Tycoon 2 on both maps
  const build = [['tycoon-hex', () => Hex.withBalance(c.overrides)], ['tycoon2:square', () => T2.forMap('square', c.overrides)], ['tycoon2:hex', () => T2.forMap('hex', c.overrides)]];
  for (const [label, f] of build) { try { f(); } catch (e) { err(`${label}: ${e.message}`); } }
  return { ok: !errors.length, errors };
}

function filesOf(targets) {
  const out = [];
  for (const t of targets) {
    if (!fs.existsSync(t)) throw new Error('not found: ' + t);
    if (fs.statSync(t).isDirectory()) out.push(...fs.readdirSync(t).filter(f => f.endsWith('.json')).sort().map(f => path.join(t, f)));
    else out.push(t);
  }
  return out;
}

function main(argv) {
  if (argv.includes('--help')) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  const targets = argv.length ? argv : (fs.existsSync(DEFAULT_DIR) ? [DEFAULT_DIR] : []);
  const files = filesOf(targets);
  if (!files.length) { console.log('no candidate files'); return 0; }
  let bad = 0;
  for (const f of files) {
    let r;
    try { r = validateCandidate(readJson(f), { name: path.basename(f, '.json') }); } catch (e) { r = { ok: false, errors: ['cannot read: ' + e.message] }; }
    console.log(`${r.ok ? 'ok     ' : 'INVALID'} ${path.relative(process.cwd(), f) || f}`);
    for (const m of r.errors) console.log('         - ' + m);
    if (!r.ok) bad++;
  }
  console.log(`${files.length - bad} of ${files.length} valid`);
  return bad ? 1 : 0;
}

if (require.main === module) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error('error: ' + e.message); process.exit(2); }
}

module.exports = { validateCandidate, overridesOf, KINDS, COUNTS };
