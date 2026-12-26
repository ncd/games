// Skill texts (tycoon-skills/texts.js): the 27 player-facing descriptions must exist, be clean plain text, and follow the registry numbers (a balance change of a param
// must show up in the text; a param the text forgets to mention fails the test).
//   node tycoon-skills/test/texts.js
'use strict';
const path = require('path');
const K = require(path.join(__dirname, '..', 'skills.js'));
const T = require(path.join(__dirname, '..', 'texts.js'));
const R = K.REGISTRY;
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const throws = (f, m) => { let e = null; try { f(); } catch (x) { e = x; } ok(!!e, `${m}: did not throw`); };
const F = T.fmt;

// strings of one rendered skill (not `used`)
const FIELDS = ['summary', 'when', 'effect'];
const strings = t => [...FIELDS.map(f => t[f]), ...t.numbers, ...t.limits, ...(t.targets ? [t.targets] : []), ...t.notes];
const mainStrings = t => [t.summary, t.when, t.effect, ...t.numbers, ...t.limits, ...(t.targets ? [t.targets] : [])]; // where the registry numbers live (notes may carry fixed rule words)
const flat = t => strings(t).join('\n');
const BAD = [/\$\{/, /\bundefined\b/, /\bnull\b/, /\bNaN\b/, /\[object/, /\{\{|\}\}/, /%s|%d/, /<[^>]*>/, /&[a-z#0-9]+;/i, /[<>]/, /\bV0\b/]; // V0 is a developer's term: the player sees "tiền khởi đầu"

// ── 1. coverage and shape ──
eq(T.ids(), R.ids, '27 ids = the registry ids, in order');
eq(T.ids().length, 27, 'id count');
const all = T.ids().map(id => T.get(id));
for (const t of all) {
  const d = R.byId[t.id];
  ok(t.num === d.num && t.name === d.name && t.nameVi === d.nameVi && t.group === d.group && t.kind === d.kind && t.teamOnly === d.teamOnly, `${t.id}: identity fields come from the registry`);
  ok(typeof t.groupName === 'string' && t.groupName.length > 0, `${t.id}: groupName`);
  for (const f of FIELDS) ok(typeof t[f] === 'string' && t[f].trim().length > 0, `${t.id}: ${f} is a non-empty string`);
  ok(t.summary.length <= 90, `${t.id}: summary is ${t.summary.length} chars (max 90)`);
  ok(!/\n/.test(t.summary), `${t.id}: summary is one line`);
  for (const f of ['numbers', 'limits', 'notes']) {
    ok(Array.isArray(t[f]), `${t.id}: ${f} is an array`);
    for (const s of t[f]) ok(typeof s === 'string' && s.trim().length > 0, `${t.id}: ${f} entries are non-empty strings`);
  }
  ok(t.limits.length >= 1, `${t.id}: says its limit`);
  ok(t.notes.length >= 3, `${t.id}: has notes (edge cases)`);
  ok(t.targets === null || (typeof t.targets === 'string' && t.targets.trim().length > 0), `${t.id}: targets is null or a string`);
  ok((d.target === null) === (t.targets === null), `${t.id}: targets present exactly when the registry skill has a target (${d.target})`);
  ok(Array.isArray(t.used), `${t.id}: used list`);
  // clean plain text
  for (const s of strings(t)) {
    for (const re of BAD) ok(!re.test(s), `${t.id}: forbidden pattern ${re} in "${s}"`);
    ok(s === s.trim() && !/ {2}/.test(s), `${t.id}: stray whitespace in "${s}"`);
  }
  // numbers: no sentence of the mechanics is empty while the skill has params of its own
  if (Object.keys(d.params).filter(k => !/^recharge|^lateRound$/.test(k)).length > 1) ok(t.numbers.length >= 1 || t.id === 'thoikhong', `${t.id}: lists its numbers`);
  ok(t.kind === 'active' ? /không dùng được/.test(t.notes.join(' ')) : /không kích hoạt/.test(t.notes.join(' ')), `${t.id}: notes the seal`);
  if (d.teamOnly) ok(/Chơi theo đội/.test(t.notes.join(' ')), `${t.id}: notes that it is Team only`);
  ok(d.target !== 'foe' || /không bao giờ nhắm vào đồng đội/.test(t.notes.join(' ')), `${t.id}: foe skills say they never target a teammate`);
}
ok(new Set(all.map(t => t.summary)).size === 27, 'summaries are unique');

// ── 2. every registry param is used by the text ──
for (const t of all) {
  const d = R.byId[t.id];
  eq([...t.used].sort(), Object.keys(d.params).sort(), `${t.id}: the text uses every param of the registry (and nothing else)`);
}

// ── 3. numbers follow the params: default render, then every param changed ──
const ALT_INT = [7, 5, 3, 2, 4, 6, 8, 9, 1, 10, 11, 12], ALT_F = [0.37, 0.73, 0.17, 0.53, 1.7, 2.3, 0.61];
const ALT_RC = [13, 17, 11, 15]; // recharge params: far from the small numbers other params derive (turns + 1 ...)
const alt = (d, k) => {
  const { min, max, int } = d.ranges[k], def = d.params[k];
  const c = (/^recharge|^lateRound$/.test(k) ? ALT_RC : int ? ALT_INT : ALT_F).filter(v => v >= min && v <= max && v !== def);
  return c.length ? c[0] : (def === max ? min : max);
};
const forms = v => [F.num(v), F.pct(v), F.mult(v)];
const tokenRe = tok => new RegExp('(?<![0-9,.])' + tok.replace(/[.*+?^${}()|[\]\\×]/g, '\\$&') + '(?![0-9]|,[0-9])');
for (const id of T.ids()) {
  const d = R.byId[id], base = T.get(id);
  for (const k of Object.keys(d.params)) {
    const v = alt(d, k);
    ok(v !== d.params[k], `${id}.${k}: test found another value`);
    const t = T.get(id, { params: { [k]: v } });
    ok(flat(t) !== flat(base), `${id}.${k}: text changes when ${k} changes (${d.params[k]} -> ${v})`);
    ok(forms(v).some(f => flat(t).includes(f)), `${id}.${k}: the text shows the new value ${v}`);
  }
  // all params at once: the old default numbers must be gone from where the numbers live (summary / when / effect / numbers / limits / targets)
  const over = {}; for (const k of Object.keys(d.params)) over[k] = alt(d, k);
  const allNew = T.get(id, { params: over }), news = new Set(Object.values(over).concat(over.turns === undefined ? [] : [over.turns + 1], over.rounds === undefined ? [] : [over.rounds + 1]).flatMap(forms)) /* bequan: 'turn N + 1' and hoanno: 'turn x + 1' are derived */, main = mainStrings(allNew).join('\n');
  for (const k of Object.keys(d.params)) {
    const dv = d.params[k];
    for (const f of forms(dv)) {
      if (news.has(f)) continue; // an old value that equals another param's new value
      ok(!tokenRe(f).test(main), `${id}.${k}: the old default "${f}" still stands in the text after every param changed (a number typed into the string?)`);
    }
  }
}

// ── 4. a registry from the Lab (withSkillParams) drives the text, and so does the candidate-file shape ──
{
  const reg2 = K.withSkillParams({ kimdan: { params: { refundRate: 0.4, minPaymentV0: 0.2 } }, sucdia: { params: { maxSteps: 6 } }, tamlinh: { params: { shareRate: 0.08 } }, hoathach: { params: { amountV0: 0.07 } } });
  const a = T.get('kimdan', { registry: reg2 }), b = T.get('kimdan');
  ok(a.effect.includes('40%') && !a.effect.includes('30%'), 'kimdan: registry override 40% shows in the effect');
  ok(b.effect.includes('30%'), 'kimdan: default 30%');
  ok(a.when.includes('20%') && b.when.includes('10%'), 'kimdan: minimum payment follows');
  ok(T.get('sucdia', { registry: reg2 }).effect.includes('1–6'), 'sucdia: range 1–6');
  ok(T.get('tamlinh', { registry: reg2 }).effect.includes('8%'), 'tamlinh: 8%');
  ok(T.get('hoathach', { registry: reg2 }).effect.includes('7%'), 'hoathach: 7%');
  const c = T.get('kimdan', { params: { kimdan: { params: { refundRate: 0.45 } } } });
  ok(c.effect.includes('45%'), 'candidate-file shape of the params option');
  // a text rendered from a registry equals the text rendered with the same params option
  eq(T.get('kimdan', { registry: reg2 }), T.get('kimdan', { params: { refundRate: 0.4, minPaymentV0: 0.2 } }), 'registry option = params option');
  // unchanged skills of a Lab registry render exactly as the default
  eq(T.get('mailo', { registry: reg2 }), T.get('mailo'), 'an untouched skill renders the same');
  // amounts of V0 get the money value when v0 is given
  const v = T.get('hoathach', { v0: 3000 }), w = T.get('hoathach', { v0: 2000 });
  ok(v.effect.includes('$360') && w.effect.includes('$240'), 'v0 turns shares of V0 into money');
  ok(!T.get('hoathach').effect.includes('$'), 'no v0: no money value invented');
}

// ── 4b. wording that depends on a tunable count follows it (no 'only one' next to uses = 2, no 'stacks' next to uses = 1) ──
{
  const h1 = T.get('hoancot'), h2 = T.get('hoancot', { params: { uses: 3 } });
  ok(/mỗi khoản nợ dùng một lượt/.test(h1.when) && /đúng một khoản nợ/.test(h1.limits.join(' ')), 'hoancot: one charge per debt wording');
  ok(!/tối đa/.test(h1.limits.join(' ')) && h2.limits.join(' ').includes('tối đa 3 lượt cùng lúc'), 'hoancot: stored charges follow uses (named only above 1)');
  ok(!/đầu tiên/.test(flat(h1)) && !/đầu tiên/.test(flat(h2)), 'hoancot: no "first debt only" wording left (the charge comes back)');
  const s1 = T.get('songlong'), s2 = T.get('songlong', { params: { uses: 2 } });
  ok(!/cộng dồn/.test(flat(s1)), 'songlong uses=1: says nothing about stacking');
  ok(/cộng dồn/.test(flat(s2)) && flat(s2).includes('tối đa 2 lượt cùng lúc'), 'songlong uses=2: stacking and the limit agree');
}
// recharge cadence: the limit sentence is generated from the params (docs §9.12)
{
  const lim = id => T.get(id).limits.join(' ');
  ok(lim('bequan').includes('Hồi lại sau 8 vòng kể từ vòng dùng; nếu dùng từ vòng 20 trở đi thì sau 4 vòng.') && !/tối đa/.test(lim('bequan')), 'bequan: recharge sentence 8 / 4 / 20, no "at most 1" noise');
  ok(lim('dinhthan').includes('Hồi lại sau 10 vòng kể từ vòng dùng; nếu dùng từ vòng 20 trở đi thì sau 5 vòng.'), 'dinhthan (control class): 10 / 5');
  const c = T.get('kimdan', { params: { rechargeRounds: 6, rechargeLate: 3, lateRound: 25 } }).limits.join(' ');
  ok(c.includes('Hồi lại sau 6 vòng kể từ vòng dùng; nếu dùng từ vòng 25 trở đi thì sau 3 vòng.') && c.includes('giữ được tối đa 2 lượt cùng lúc'), 'kimdan (2 charges): numbers follow the params, each charge has its own clock');
  ok(lim('thoikhong').includes('Hồi lại sau 7 vòng kể từ vòng dùng; nếu dùng từ vòng 20 trở đi thì sau 4 vòng.') && !/mỗi vòng/.test(lim('thoikhong')), 'thoikhong (Đổi Vận): recharge sentence 7 / 4 / 20, no per-lap wording');
  ok(!/một/.test(lim('bequan') + c), 'no word number next to the digits');
  for (const id of ['mailo', 'thienhang', 'nhatban', 'tamlinh']) ok(!/Hồi lại sau/.test(lim(id)), id + ': no recharge sentence (not a recharging skill)');
  for (const id of T.ids()) { const rc = R.byId[id].limit.per === 'recharge'; ok(rc === /Hồi lại sau/.test(lim(id)), id + ': recharge sentence exactly for recharging skills'); }
}
// no "stack" / "only once" claim next to a limit of 1: scan every skill at default and at uses = 2 for contradictions
for (const id of T.ids()) {
  if (!('uses' in R.byId[id].params)) continue;
  const t = T.get(id, { params: { uses: 2 } });
  ok(!/chỉ (được )?(dùng )?một lần|chỉ áp dụng cho một khoản nợ/i.test(flat(t)), `${id}: no hard-coded "only once" when uses = 2`);
}

// ── 5. provisional list, groups, errors ──
ok(Array.isArray(T.PROVISIONAL) && Object.isFrozen(T.PROVISIONAL), 'PROVISIONAL is a frozen array');
ok(T.PROVISIONAL.every(id => R.ids.includes(id)) && new Set(T.PROVISIONAL).size === T.PROVISIONAL.length && T.PROVISIONAL.length > 0, 'PROVISIONAL lists known ids once');
const gs = T.groups();
eq(gs.map(g => g.group), [1, 2, 3, 4, 5, 6], 'six groups');
eq(gs.flatMap(g => g.ids).sort(), R.ids.filter(id => id !== 'dinhthan' && id !== 'nguctrung').sort(), 'groups() lists every id but the hidden ones'); // the rules hub list
eq(T.groups({ hidden: true }).flatMap(g => g.ids).sort(), R.ids.slice().sort(), 'groups({ hidden: true }) covers the 27 ids');
ok(gs.every(g => g.nameVi && g.meaning), 'groups carry name and meaning');
throws(() => T.get('nope'), 'unknown id');
throws(() => T.get('constructor'), 'prototype key as id');
throws(() => T.get('kimdan', { params: { refundRate: 'x' } }), 'a non-number param');
ok(T.get('kimdan', { params: { notAParam: 5 } }).effect === T.get('kimdan').effect, 'an unknown param key is ignored');
ok(T.get('kimdan') !== T.get('kimdan'), 'get returns a fresh object each time');

// ── 6. source guard: texts.js reads the registry, no skill number is typed into a text ──
{
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'texts.js'), 'utf8');
  ok(/p\.refundRate/.test(src) && /p\.sellRate/.test(src), 'texts.js interpolates registry params');
  ok(!/Math\.random|Date\.now|\bdocument\.|\bwindow\.[a-z]/.test(src.replace(/^\s*\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''")), 'texts.js is pure (no clock, no random, no DOM)');
}

console.log(bad ? `${bad} FAILED of ${checks} checks` : `OK: ${checks} checks`);
process.exit(bad ? 1 : 0);
