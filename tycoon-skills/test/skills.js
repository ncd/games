// Skill system core (roadmap S1): registry of the 27 skills (§5), picks, limits, marks, seals, traps, order of resolution of targeted
// skills (§6), param overrides, metric events; JSON round trip and determinism. No engine involved (hooks are S2).
//   node tycoon-skills/test/skills.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = path.join(__dirname, '..', 'skills.js');
// the module must never use Math.random: any call in this process fails the test
const realRandom = Math.random; Math.random = () => { throw new Error('Math.random used'); };
const K = require(SRC);
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const throws = (f, m, re) => { let e = null; try { f(); } catch (x) { e = x; } ok(e && (!re || re.test(e.message)), `${m}: ${e ? e.message : 'did not throw'}`); };
const R = K.REGISTRY;
const seq = list => { let i = 0; return () => { if (i >= list.length) throw new Error('rng exhausted'); return list[i++]; }; };

// ── 1. registry ──
eq(R.ids.length, 27, 'skill count');
eq(R.list.map(d => d.num), Array.from({ length: 27 }, (_, i) => i + 1), 'numbers 1..27');
ok(new Set(R.ids).size === 27, 'unique ids');
ok(Object.isFrozen(R) && Object.isFrozen(R.list) && Object.isFrozen(R.byId.kimdan) && Object.isFrozen(R.byId.kimdan.params) && Object.isFrozen(R.byId.kimdan.limit) && Object.isFrozen(R.byId.kimdan.tags), 'registry is deeply frozen');
throws(() => { R.byId.kimdan.params.refundRate = 1; }, 'frozen params cannot be assigned', /read only|frozen|Cannot assign/i);
// approved display names (docs/design/skill-names-vi.md) and Hán-Việt names
const namesDoc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'design', 'skill-names-vi.md'), 'utf8');
const rows = [...namesDoc.matchAll(/^\|\s*(\d+)\s*\|\s*`(\w+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/gm)];
eq(rows.length, 27, 'rows in skill-names-vi.md');
for (const [, num, id, name, nameVi] of rows) {
  const d = R.byId[id];
  ok(d && d.num === +num && d.name === name && d.nameVi === nameVi, `${id}: number / name / nameVi match skill-names-vi.md`);
}
ok(new Set(R.list.map(d => d.nameVi)).size === 27, 'display names are unique');
ok(R.list.every(d => typeof d.slug === 'string' && /^[a-z][a-z0-9_]*$/.test(d.slug)) && new Set(R.list.map(d => d.slug)).size === R.list.length, 'every skill has a unique ASCII snake_case analytics slug');
ok(R.list.every(d => d.groupSlug && d.groupSlug === K.GROUP_SLUGS[d.group - 1]) && new Set(K.GROUP_SLUGS).size === K.GROUPS.length, 'every group has a unique slug');
// §5 structure: group, kind, limit, teamOnly, tags, windows, target
const G = n => R.list.filter(d => d.group === n).map(d => d.num);
eq([1, 2, 3, 4, 5, 6].map(n => G(n)), [[1, 2, 3, 26], [5, 6, 7, 8, 21], [4, 9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20, 27], [22, 23, 24, 25]], 'groups of §5 (ENG-4: Sốt Đất in 2 Tài Chính; ENG-5: 26 Hoãn Nợ in group 1; ENG-7: 27 Điều Khiển in group 5; skill 4 Cướp Đường in group 3 since 2026-12-24)');
eq(R.list.filter(d => d.kind === 'passive').map(d => d.num), [1, 3, 4, 5, 6, 7, 22, 24], 'passive skills');
eq(R.list.filter(d => d.kind === 'active').map(d => d.num), [2, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 25, 26, 27], 'active skills');
eq(R.list.filter(d => d.teamOnly).map(d => d.num), [22, 23, 24, 25], 'team-only skills');
const LIMITS = { hoancot: ['recharge', 1], bequan: ['recharge', 1], kimdan: ['recharge', 2], nguctrung: ['recharge', 1], nhatban: ['group', 3], mailo: ['none', null], thienhang: ['lap', 1], hoathach: ['recharge', 1],
  sucdia: ['recharge', 1], thoikhong: ['recharge', 1], thienco: ['recharge', 1], dihinh: ['recharge', 1], phongtoa: ['recharge', 1], dieuthu: ['recharge', 1], tauhoa: ['recharge', 1], tietlo: ['recharge', 1],
  diavong: ['recharge', 1], dinhthan: ['recharge', 1], phongan: ['recharge', 1], cankhon: ['recharge', 1], cuucung: ['recharge', 1], tamlinh: ['none', null], songlong: ['recharge', 1], dongsinh: ['recharge', 1], tamhuu: ['recharge', 1], hoanno: ['recharge', 1], dieukhien: ['recharge', 1] };
const CONTROL = ['dinhthan', 'phongtoa', 'dieukhien', 'thienco'], OWN_RC = { thoikhong: [7, 4], diavong: [12, 6] }; // 10 / 5: the control class and thienco; own numbers; every other recharging skill 8 / 4 (camp1 wave 1)
for (const d of R.list) { eq([d.limit.per, d.limit.n], LIMITS[d.id], `${d.id} limit`); ok(d.limit.n === (d.params.uses === undefined ? null : d.params.uses), `${d.id}: limit.n follows params.uses`); }
const TAGS = { hoancot: ['self'], bequan: ['self'], kimdan: ['self'], nguctrung: ['self'], nhatban: ['econ'], mailo: ['rent.mod'], thienhang: ['econ'], hoathach: ['econ'], sucdia: ['replaces-roll'],
  thoikhong: [], thienco: [], dihinh: ['attack.single', 'replaces-roll', 'symmetric'], phongtoa: ['attack.single'], dieuthu: ['attack.single'], tauhoa: ['debuff.rent'], tietlo: ['attack.single'], diavong: ['trap'],
  dinhthan: ['attack.single'], phongan: ['attack.single'], cankhon: ['self'], cuucung: ['rent.mod'], tamlinh: ['team'], songlong: ['team'], dongsinh: ['team'], tamhuu: ['team', 'replaces-roll'], hoanno: ['self'], dieukhien: ['attack.single'] };
for (const d of R.list) eq(d.tags, TAGS[d.id], `${d.id} tags`);
// §4.5 windows
const inWin = w => R.list.filter(d => d.window.includes(w)).map(d => d.num);
eq(inWin('roll'), [2, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 25, 27], 'before-rolling window');
eq(inWin('dice'), [4, 10, 11], 'dice window');
eq(inWin('debt'), [8, 26], 'debt window (Hóa Vàng, Hoãn Nợ)');
eq(inWin('turn'), [26], 'turn window (Hoãn Nợ, ENG-5c)');
eq(R.list.filter(d => d.tags.includes('replaces-roll')).map(d => d.num), [9, 12, 25], 'replace-the-roll skills (Tàng Hình, ENG-3, no longer replaces the roll)');
eq(R.list.filter(d => d.target === 'foe').map(d => d.num), [12, 13, 14, 15, 16, 18, 19, 27], 'foe-targeted skills');
ok(R.list.every(d => d.variant === null && Object.keys(d.variants).length === 0), 'no variants yet');
ok(R.list.every(d => Object.keys(d.params).every(k => d.params[k] >= d.ranges[k].min && d.params[k] <= d.ranges[k].max)), 'every default is inside its declared range');

// ── 2. every §5 number is a param ──
const PARAMS = {
  hoancot: { uses: 1, sellRate: 1 }, bequan: { uses: 1, turns: 1 }, kimdan: { uses: 2, refundRate: 0.3, minPaymentV0: 0.1 }, nguctrung: { uses: 1, maxExtra: 1 },
  nhatban: { uses: 3, rate: 0.2, partialRate: 0.08, laterRate: 0.1 }, mailo: { tollRate: 0.075, maxPerMove: 1 }, thienhang: { uses: 1, bonusRate: 0.5, startRate: 0.1 }, hoathach: { uses: 1, amountV0: 0.12 },
  sucdia: { uses: 1, minSteps: 1, maxSteps: 4 }, thoikhong: { uses: 1 }, thienco: { uses: 1, delta: 1, minMove: 1 }, dihinh: { uses: 1 }, phongtoa: { uses: 1, turns: 1 },
  dieuthu: { uses: 1, takeCount: 1, reflectCount: 1, parityCap: 3 }, tauhoa: { uses: 1, rentMult: 1.2 }, tietlo: { uses: 1, cutRate: 0.5 },
  diavong: { uses: 1, chance: 0.35, laps: 1 }, dinhthan: { uses: 1, turns: 1 }, phongan: { uses: 1, maxRounds: 4 }, cankhon: { uses: 1 }, cuucung: { uses: 1, rentUp: 0.5, ticketKeep: 0.5 },
  tamlinh: { shareRate: 0.05 }, songlong: { uses: 1, shields: 1 }, dongsinh: { uses: 1, capV0: 0.1, passRate: 0.75 }, tamhuu: { uses: 1 }, hoanno: { uses: 1, rounds: 2 }, dieukhien: { uses: 1, turns: 1 },
};
// recharge params (pacing decision 2b): every skill that was once-per-match recharges; control class and thienco 10 / 5, thoikhong 7 / 4, diavong 12 / 6, the rest 8 / 4, late from round 20
for (const id of R.ids) {
  const rc = LIMITS[id][0] === 'recharge' ? (CONTROL.includes(id) ? { rechargeRounds: 10, rechargeLate: 5, lateRound: 20 } : OWN_RC[id] ? { rechargeRounds: OWN_RC[id][0], rechargeLate: OWN_RC[id][1], lateRound: 20 } : { rechargeRounds: 8, rechargeLate: 4, lateRound: 20 }) : {};
  eq(R.byId[id].params, Object.assign({}, PARAMS[id], rc), `${id} params`);
  if (rc.lateRound) eq(R.byId[id].limit, { per: 'recharge', n: PARAMS[id].uses, every: rc.rechargeRounds, late: rc.rechargeLate, from: 20 }, `${id}: limit carries the recharge numbers`);
}
eq([K.share(2000, R.byId.hoathach.params.amountV0), K.share(3000, R.byId.hoathach.params.amountV0)], [240, 360], 'Hóa Thạch = 12% of V0 (240 / 360)');
eq([K.share(2000, R.byId.dongsinh.params.capV0), K.share(3000, R.byId.kimdan.params.minPaymentV0)], [200, 300], 'Đồng Sinh cap / Cửu Chuyển minimum = 10% of V0');

// ── 3. order of the hooks (§6) ──
eq(K.hookOrder(R, 'turnStart'), ['dinhthan', 'bequan', 'phongtoa', 'phongan', 'dieukhien', 'diavong', 'cuucung'], 'turn start: Định Thân, Bế Quan, then durations');
eq(K.hookOrder(R, 'dice'), ['thoikhong', 'thienco', 'nguctrung'], 'dice: Thời Không, Thiên Cơ, Ngục Trung');
eq(K.hookOrder(R, 'path'), ['diavong', 'mailo', 'tietlo'], 'path: trap, Mãi Lộ, Tiệt Lộ');
eq(K.hookOrder(R, 'rent'), ['cuucung', 'tauhoa'], 'rent: Cửu Cung then Tẩu Hỏa');
eq(K.hookOrder(R, 'payment'), ['kimdan', 'thienhang', 'tamlinh'], 'payment: Cửu Chuyển, Thiên Hàng, Tâm Linh');
eq(K.hookOrder(R, 'owner'), ['nhatban'], 'ownership change');
// Đồng Sinh is a lossy transfer: the helper pays, the teammate gets passRate of it, never more than the shortfall, never more than the helper pays
eq([[300, .75, 100, 5000], [300, .75, 500, 5000], [300, .7, 140, 5000], [300, .75, 225, 100], [0, .75, 100, 100], [300, 1, 100, 5000], [300, .75, 5, 5000], [300, .75, 400, 15]].map(a => K.aidAmounts(...a, 10)),
  [{ pay: 140, recv: 100 }, { pay: 300, recv: 220 }, { pay: 200, recv: 140 }, { pay: 100, recv: 70 }, { pay: 0, recv: 0 }, { pay: 100, recv: 100 }, { pay: 0, recv: 0 }, { pay: 0, recv: 0 }], 'aidAmounts: pay > recv, recv <= shortfall, pay <= cap and cash');
for (const [c, r, n, h] of [[300, .75, 100, 5000], [300, .5, 77, 90], [150, .8, 1000, 1000]]) { const a = K.aidAmounts(c, r, n, h, 10); ok(a.recv <= a.pay && a.recv <= n && a.pay <= c && a.pay <= h, 'aidAmounts bounds ' + JSON.stringify([c, r, n, h, a])); }
eq(K.hookOrder(R, 'debt'), ['dongsinh', 'hoancot'], 'cannot pay: Đồng Sinh, then Hoán Cốt (Hoãn Nợ is an active skill since ENG-5c: no hook)');
eq(K.hookOrder(R, 'debt', ['hoancot']), ['hoancot'], 'hookOrder filters by the player\'s picks');
throws(() => K.hookOrder(R, 'nope'), 'unknown hook');

// ── 4. picks ──
eq(K.pool(R, 'solo').length, 21, 'solo pool (without the hidden skills)'); eq(K.pool(R, 'team').length, 25, 'team pool (without the hidden skills)');
eq(K.HIDDEN_SKILLS, ['dinhthan', 'nguctrung'], 'HIDDEN_SKILLS'); ok(K.isHidden('nguctrung'), 'Cướp Đường is hidden too'); ok(K.isHidden('dinhthan') && !K.isHidden('phongan'), 'isHidden');
eq(K.pool(R, 'solo', { hidden: true }).length, 23, 'solo pool with hidden'); eq(K.pool(R, 'team', { hidden: true }).length, 27, 'team pool with hidden');
ok(!K.pool(R, 'team').includes('dinhthan'), 'the default pool leaves the hidden skill out'); ok(K.validatePicks(R, ['dinhthan', 'phongtoa']).ok, 'a hidden skill is still a valid explicit pick (tests, sandbox, Lab)');
ok(K.validatePicks(R, ['kimdan', 'sucdia'], { mode: 'solo' }).ok, 'two solo skills');
ok(K.validatePicks(R, ['kimdan', 'tamlinh'], { mode: 'team' }).ok, 'team skill in team mode');
ok(K.validatePicks(R, ['kimdan', 'sucdia']).ok, 'mode defaults to solo');
for (const [picks, mode, err] of [[['kimdan'], 'solo', 'count'], [[], 'solo', 'count'], [['a', 'b', 'c'], 'solo', 'count'], [null, 'solo', 'count'], ['kimdan', 'solo', 'count'],
  [['kimdan', 'kimdan'], 'solo', 'duplicate'], [['kimdan', 'nope'], 'solo', 'unknown'], [['kimdan', 7], 'solo', 'type'], [['kimdan', 'tamlinh'], 'solo', 'team-only'], [['songlong', 'tamhuu'], 'solo', 'team-only']]) {
  const r = K.validatePicks(R, picks, { mode }); ok(!r.ok && r.error === err, `picks ${JSON.stringify(picks)} (${mode}) -> ${err}, got ${JSON.stringify(r)}`);
}
throws(() => K.validatePicks(R, ['kimdan', 'sucdia'], { mode: 'duo' }), 'unknown mode');
throws(() => K.newState(R, { mode: 'solo', v0: 2000, picks: [['kimdan', 'tamlinh']] }), 'newState rejects a team skill in solo mode', /team-only/);
throws(() => K.newState(R, { mode: 'solo', v0: -1, picks: [] }), 'newState rejects a bad v0');

// helpers: a team-mode state with 4 seats (0 and 2 are teammates), seat 3 without skills
const mk = (picks, o) => K.newState(R, Object.assign({ mode: 'team', v0: 2000, picks }, o));
const clone = x => JSON.parse(JSON.stringify(x));

// ── 5. limits ──
// 5a. recharge cadence (decision 2b): ready at round R = useRound + (useRound >= lateRound ? rechargeLate : rechargeRounds), never more than `uses` charges
{
  const left = (S, id) => K.usesLeft(S, R, 0, id);
  const at = (S, r) => K.tickRound(S, r);
  // used at round 3 -> back at round 11 (8 rounds), not at round 10
  let S = mk([['bequan', 'dinhthan']]); at(S, 3);
  ok(K.spend(S, R, 0, 'bequan', { window: 'roll' }), 'bequan at round 3'); eq([left(S, 'bequan'), K.nextCharge(S, 0, 'bequan'), K.canUse(S, R, 0, 'bequan', { window: 'roll' })], [0, 11, false], 'spent: due at round 11');
  S.pl[0].rollSkill = false;
  for (let r = 4; r <= 10; r++) { const t = at(S, r); ok(t.recharged.length === 0 && left(S, 'bequan') === 0, `round ${r}: not back yet`); }
  let t = at(S, 11); eq(t.recharged, [{ seat: 0, id: 'bequan', n: 1 }], 'round 11: one recharge event');
  eq([left(S, 'bequan'), K.nextCharge(S, 0, 'bequan'), K.canUse(S, R, 0, 'bequan', { window: 'roll' })], [1, null, true], 'round 11: back, nothing pending');
  eq(at(S, 12).recharged, [], 'no second event'); eq(left(S, 'bequan'), 1, 'never above uses (cap 1)');
  eq(t.slice(), [], 'the seal list of tickRound stays a plain array of seats');
  // control class: used at round 3 -> back at round 13 (10 rounds)
  S = mk([['bequan', 'dinhthan']]); at(S, 3); K.spend(S, R, 0, 'dinhthan', { window: 'roll' }); eq(K.nextCharge(S, 0, 'dinhthan'), 13, 'control class: 10 rounds');
  // late rule: used at round 19 (< lateRound) waits the normal 8 -> 27; used at round 20 waits the late 4 -> 24; used at round 30 -> 34
  for (const [use, due] of [[19, 27], [20, 24], [21, 25], [30, 34]]) {
    S = mk([['bequan', 'dinhthan']]); at(S, use); K.spend(S, R, 0, 'bequan', { window: 'roll' }); eq(K.nextCharge(S, 0, 'bequan'), due, `used at round ${use}: due at round ${due}`);
    ok(at(S, due - 1).recharged.length === 0 && at(S, due).recharged.length === 1, `used at round ${use}: not at ${due - 1}, back at ${due}`);
  }
  S = mk([['dinhthan', 'bequan']]); at(S, 20); K.spend(S, R, 0, 'dinhthan', { window: 'roll' }); eq(K.nextCharge(S, 0, 'dinhthan'), 25, 'control class late: 5 rounds');
  // several charges (kimdan uses 2): EVERY spent charge has its own clock, counted from the round of its use; a second use never moves the first clock
  const kd = (r1, r2) => { const S = mk([['kimdan', 'bequan']]); at(S, r1); K.spend(S, R, 0, 'kimdan'); if (r2 !== r1) at(S, r2); K.spend(S, R, 0, 'kimdan'); return S; };
  S = kd(2, 5); eq([left(S, 'kimdan'), K.nextCharge(S, 0, 'kimdan')], [0, 10], 'used in rounds 2 and 5: the first is due at 10');
  eq(S.pl[0].rc.kimdan.q, [{ at: 2, due: 10 }, { at: 5, due: 13 }], 'one clock per charge: 2 -> 10, 5 -> 13');
  for (let r = 6; r <= 9; r++) eq(at(S, r).recharged, [], `round ${r}: nothing back`);
  eq(at(S, 10).recharged, [{ seat: 0, id: 'kimdan', n: 1 }], 'round 10: first charge back (1 stored)'); eq([left(S, 'kimdan'), K.nextCharge(S, 0, 'kimdan')], [1, 13], 'the second one is still due at 13 (not 18)');
  eq(at(S, 12).recharged, [], 'round 12: nothing'); eq(at(S, 13).recharged, [{ seat: 0, id: 'kimdan', n: 2 }], 'round 13: second charge back (2 stored = uses)'); eq(left(S, 'kimdan'), 2, 'capped at uses');
  S = kd(2, 3); eq(S.pl[0].rc.kimdan.q.map(c => c.due), [10, 11], 'used in rounds 2 and 3: due at 10 and 11');
  eq(at(S, 10).recharged.map(e => e.n), [1], 'round 10: one back'); eq(at(S, 11).recharged.map(e => e.n), [2], 'round 11: the other');
  S = kd(2, 2); eq(S.pl[0].rc.kimdan.q.map(c => c.due), [10, 10], 'both used in round 2: both due at 10'); eq(at(S, 10).recharged.map(e => e.n), [1, 2], 'round 10: both back in the same tick (n 1, 2)');
  S = kd(19, 20); eq(S.pl[0].rc.kimdan.q.map(c => c.due), [27, 24], 'used in rounds 19 and 20: due at 27 (8) and 24 (4), in that order of use'); eq(at(S, 24).recharged.length, 1, 'round 24: the later use comes back first'); eq(left(S, 'kimdan'), 1, 'one stored'); eq(at(S, 27).recharged.length, 1, 'round 27: the earlier one');
  // a charge used after another came back is a new clock: spend at 2, back at 10, spend again at 11 -> 19
  S = mk([['kimdan', 'bequan']]); at(S, 2); K.spend(S, R, 0, 'kimdan'); at(S, 10); at(S, 11); K.spend(S, R, 0, 'kimdan'); K.spend(S, R, 0, 'kimdan'); eq(S.pl[0].rc.kimdan.q.map(c => c.due), [19, 19], 'spent again at 11: due at 19');
  // a jump of rounds regains everything that is due
  S = mk([['kimdan', 'bequan']]); at(S, 1); K.spend(S, R, 0, 'kimdan'); K.spend(S, R, 0, 'kimdan'); eq(at(S, 40).recharged.map(e => e.n), [1, 2], 'a jump to round 40 regains both');
  // the numbers are params: a Lab registry changes them
  const R3 = K.withSkillParams({ bequan: { params: { rechargeRounds: 5, rechargeLate: 2, lateRound: 10 } } });
  S = K.newState(R3, { mode: 'solo', v0: 1500, picks: [['bequan', 'dinhthan']] }); at(S, 4); K.spend(S, R3, 0, 'bequan', { window: 'roll' }); eq(K.nextCharge(S, 0, 'bequan'), 9, 'candidate 5 / 2 / 10: used at 4 -> 9');
  S = K.newState(R3, { mode: 'solo', v0: 1500, picks: [['bequan', 'dinhthan']] }); at(S, 10); K.spend(S, R3, 0, 'bequan', { window: 'roll' }); eq(K.nextCharge(S, 0, 'bequan'), 12, 'candidate: used at 10 -> 12');
  for (const [k, v] of [['rechargeRounds', 0], ['rechargeRounds', 41], ['rechargeRounds', 2.5], ['rechargeLate', 0], ['lateRound', 100], ['lateRound', 0]]) throws(() => K.withSkillParams({ bequan: { params: { [k]: v } } }), `${k} = ${v} refused`, /outside|integer/);
  throws(() => K.withSkillParams({ mailo: { params: { rechargeRounds: 5 } } }), 'a skill that does not recharge has no recharge params', /unknown param/);
  throws(() => K.withSkillParams({ thienhang: { params: { lateRound: 5 } } }), 'thienhang (per lap) has no recharge params', /unknown param/);
  ok(K.withSkillParams({ thoikhong: { params: { lateRound: 5 } } }).byId.thoikhong.params.lateRound === 5, 'thoikhong (Đổi Vận, P1b) takes the recharge params');
  // state stays JSON-clean, and untouched until a recharging skill is used
  S = mk([['bequan', 'dinhthan']]); ok(!('rc' in S.pl[0]), 'no rc key before the first use (state of a game without a use is unchanged)');
  K.spend(S, R, 0, 'bequan', { window: 'roll' }); eq(JSON.parse(JSON.stringify(S)), S, 'JSON round trip with rc');
  // the used counter keeps counting total uses (statistics) while charges come back
  S = mk([['bequan', 'dinhthan']]); at(S, 1); K.spend(S, R, 0, 'bequan', { window: 'roll' }); at(S, 9); S.pl[0].rollSkill = false; K.spend(S, R, 0, 'bequan', { window: 'roll' }); eq(S.pl[0].used.bequan, 2, 'two uses counted over the match');
  // a seat without state / a skill without recharge: nextCharge is null
  eq([K.nextCharge(S, 9, 'bequan'), K.nextCharge(S, 0, 'mailo'), K.nextCharge(S, 0, 'thienhang')], [null, null, null], 'nextCharge null when there is nothing to wait for');
}
{
  const S = mk([['kimdan', 'sucdia'], ['thoikhong', 'nhatban'], ['mailo', 'thienhang'], null]);
  ok(S.pl[3].ids.length === 0 && !K.canUse(S, R, 3, 'kimdan'), 'a seat without picks cannot use anything');
  ok(!K.canUse(S, R, 0, 'thoikhong'), 'not picked');
  eq(K.why(S, R, 0, 'thoikhong'), 'not-picked', 'reason not-picked'); eq(K.why(S, R, 0, 'nope'), 'unknown', 'reason unknown');
  // per match, 2 uses
  eq(K.usesLeft(S, R, 0, 'kimdan'), 2, 'kimdan 2 left');
  ok(K.spend(S, R, 0, 'kimdan') && K.spend(S, R, 0, 'kimdan'), 'two uses');
  ok(!K.canUse(S, R, 0, 'kimdan') && !K.spend(S, R, 0, 'kimdan') && S.pl[0].used.kimdan === 2, 'third use refused and not counted');
  eq(K.why(S, R, 0, 'kimdan'), 'limit', 'reason limit');
  // per match 1 + window: sucdia only before rolling
  eq(K.why(S, R, 0, 'sucdia', { window: 'dice' }), 'window', 'sucdia not in the dice window');
  ok(!K.spend(S, R, 0, 'sucdia', { window: 'debt' }) && S.pl[0].used.sucdia === undefined, 'wrong window: nothing spent');
  ok(K.spend(S, R, 0, 'sucdia', { window: 'roll' }), 'sucdia before rolling');
  // replace-the-roll: once per turn, the flag resets at the next turn start; the use itself stays spent
  eq(S.pl[0].rollSkill, true, 'roll replaced this turn');
  K.tickTurnStart(S, 0); eq(S.pl[0].rollSkill, false, 'flag reset at turn start');
  ok(!K.canUse(S, R, 0, 'sucdia', { window: 'roll' }), 'sucdia: the charge is spent until it recharges');
  // recharge: kimdan (2 charges, 8 rounds, round 0 here)
  eq([K.usesLeft(S, R, 0, 'kimdan'), K.nextCharge(S, 0, 'kimdan')], [0, 8], 'kimdan spent at round 0 is due at round 8');
  // per lap
  // (thienhang is the only skill left on the per-lap kind since P1b moved thoikhong to recharge)
  const SL = mk([['thienhang', 'nhatban'], null, null, null]);
  ok(K.canUse(SL, R, 0, 'thienhang'), 'thienhang is usable');
  ok(K.spend(SL, R, 0, 'thienhang') && !K.canUse(SL, R, 0, 'thienhang'), 'once in lap 0');
  K.tickLap(SL, 0, 1); ok(K.canUse(SL, R, 0, 'thienhang'), 'available again in lap 1');
  eq(SL.pl[0].lapUsed, {}, 'stale lap counters are dropped');
  ok(K.spend(SL, R, 0, 'thienhang') && !K.spend(SL, R, 0, 'thienhang'), 'once in lap 1');
  eq(SL.pl[0].used.thienhang, 2, 'total uses are still counted');
  // thoikhong (Đổi Vận) recharges 7 / 4 from round 20 (camp1 wave 1; 6 / 3 before)
  ok(K.spend(S, R, 1, 'thoikhong', { window: 'dice' }) && !K.canUse(S, R, 1, 'thoikhong', { window: 'dice' }), 'thoikhong spent');
  eq(K.nextCharge(S, 1, 'thoikhong'), 7, 'thoikhong used in round 0 is back in round 7');
  throws(() => K.tickLap(SL, 0, 0), 'laps cannot go back');
  // once per colour group
  throws(() => K.canUse(S, R, 1, 'nhatban'), 'group limit needs a group');
  ok(K.spend(S, R, 1, 'nhatban', { group: 3 }), 'group 3 pays');
  ok(K.spend(S, R, 1, 'nhatban', { group: '3' }) && K.spend(S, R, 1, 'nhatban', { group: 3 }) && !K.canUse(S, R, 1, 'nhatban', { group: 3 }) && !K.spend(S, R, 1, 'nhatban', { group: '3' }), 'group 3 pays params.uses (3) completions, never a fourth (even lost and won again)');
  ok(K.spend(S, R, 1, 'nhatban', { group: 4 }) && K.spend(S, R, 1, 'nhatban', { group: 0 }), 'other groups pay on their own');
  eq(K.usesLeft(S, R, 1, 'nhatban', { group: 7 }), 3, 'untouched group');
  K.tickLap(S, 1, 5); ok(!K.canUse(S, R, 1, 'nhatban', { group: 3 }), 'group limit does not reset by lap');
  // no limit
  for (let i = 0; i < 50; i++) ok(K.spend(S, R, 2, 'mailo'), 'mailo has no limit');
  eq(K.usesLeft(S, R, 2, 'mailo'), Infinity, 'unlimited');
  // once per lap passive
  ok(K.spend(S, R, 2, 'thienhang') && !K.spend(S, R, 2, 'thienhang'), 'thienhang once per lap');
  K.tickLap(S, 2, 1); ok(K.spend(S, R, 2, 'thienhang'), 'thienhang again next lap');
  // team skills only in team mode
  const solo = K.newState(R, { mode: 'solo', v0: 2000, picks: [['kimdan', 'sucdia']] });
  solo.pl[0].ids = ['tamlinh', 'songlong']; // forged state
  eq(K.why(solo, R, 0, 'tamlinh'), 'team-only', 'team skills are refused in solo mode');
}

// ── 6. seals ──
{
  const S = mk([['phongan', 'kimdan'], ['kimdan', 'cankhon'], ['sucdia', 'tauhoa'], ['sucdia', 'tauhoa']], { round: 1 });
  K.spend(S, R, 1, 'cankhon', { window: 'roll' }); K.placeEffect(S, R, 'cankhon', { by: 1 });
  ok(K.placeEffect(S, R, 'phongan', { by: 0, on: 1 }), 'seal placed');
  ok(K.isSealed(S, 1), 'sealed');
  eq(S.pl[1].fx.find(f => f.id === 'seal').untilRound, 5, 'sealed at round 1 for 4 rounds -> ends when round 5 starts');
  ok(!K.placeEffect(S, R, 'phongan', { by: 0, on: 1 }), 'a seal does not stack (second cast is wasted)');
  ok(!K.canUse(S, R, 1, 'kimdan') && !K.spend(S, R, 1, 'kimdan') && !S.pl[1].used.kimdan, 'sealed: passive does not trigger, no use spent');
  eq(K.why(S, R, 1, 'kimdan'), 'sealed', 'reason sealed');
  ok(K.hasMark(S, 1, 'mirror'), 'a raised mirror stays while sealed');
  K.tickRound(S, 4); ok(K.isSealed(S, 1), 'still sealed in round 4');
  K.tickRound(S, 5); ok(!K.isSealed(S, 1) && K.canUse(S, R, 1, 'kimdan'), 'seal ends at round 5');
  throws(() => K.tickRound(S, 4), 'round cannot go back');
  // Start pass ends it first
  K.tickRound(S, 5); K.placeEffect(S, R, 'phongan', { by: 2, on: 1 });
  ok(K.isSealed(S, 1), 'sealed again in round 5');
  const t = K.tickLap(S, 1, 1);
  ok(t.seal && !K.isSealed(S, 1), 'passing Start ends the seal before 4 rounds');
  ok(!K.tickLap(S, 1, 2).seal, 'no seal to end');
  // tickTurnStart with a round also ends a seal
  K.placeEffect(S, R, 'phongan', { by: 0, on: 2 }); K.tickTurnStart(S, 2, { round: 9 });
  ok(!K.isSealed(S, 2), 'turn start at round 9 ends a seal placed at round 5');
  // sealed user cannot use an active
  K.placeEffect(S, R, 'phongan', { by: 0, on: 3 });
  eq(K.why(S, R, 3, 'sucdia', { window: 'roll' }), 'sealed', 'sealed seat cannot use an active');
  eq(S.pl[3].used, {}, 'nothing spent while sealed');
  const S2 = mk([['phongan', 'kimdan'], ['kimdan', 'sucdia'], null], { round: 2 });
  K.placeEffect(S2, K.withSkillParams({ phongan: { params: { maxRounds: 10 } } }), 'phongan', { by: 0, on: 1 });
  eq(S2.pl[1].fx[0].untilRound, 12, 'seal duration follows params.maxRounds');
}

// ── 7. marks: placed once, consumed exactly once ──
{
  const S = mk([['tauhoa', 'tietlo'], ['dinhthan', 'phongtoa'], ['bequan', 'diavong'], ['songlong', 'cuucung']]);
  // rent debuff
  ok(K.placeEffect(S, R, 'tauhoa', { by: 0, on: 1 }), 'rent debuff placed');
  ok(!K.placeEffect(S, R, 'tauhoa', { by: 2, on: 1 }), 'one rent debuff at a time');
  const m = K.consumeMark(S, 1, 'rentUp');
  eq([m.x, m.by], [1.2, 0], 'rentUp carries x = params.rentMult and the attacker');
  ok(K.consumeMark(S, 1, 'rentUp') === null && !K.hasMark(S, 1, 'rentUp'), 'a rent debuff is consumed once');
  // salary mark: one per target
  ok(K.placeEffect(S, R, 'tietlo', { by: 0, on: 2 }) && !K.placeEffect(S, R, 'tietlo', { by: 1, on: 2 }), 'one salary mark per target');
  eq(K.consumeMark(S, 2, 'salaryCut').rate, 0.5, 'salary cut rate'); ok(K.consumeMark(S, 2, 'salaryCut') === null, 'salary mark consumed once');
  // freeze: consumed at the target's next turn start, once
  ok(K.placeEffect(S, R, 'dinhthan', { by: 1, on: 0 }), 'freeze placed');
  ok(!K.placeEffect(S, R, 'dinhthan', { by: 2, on: 0 }), 'one freeze at a time');
  eq(K.tickTurnStart(S, 0), { frozen: true, expired: ['freeze'] }, 'next turn is frozen');
  eq(K.tickTurnStart(S, 0), { frozen: false, expired: [] }, 'the turn after is free');
  // lock (Phong Tỏa): active during exactly the next turn
  K.placeEffect(S, R, 'phongtoa', { by: 1, on: 0 });
  ok(!K.isLocked(S, 0), 'not locked during the attacker\'s turn');
  K.tickTurnStart(S, 0); ok(K.isLocked(S, 0), 'locked during the target\'s next turn');
  const t = K.tickTurnStart(S, 0); ok(!K.isLocked(S, 0) && t.expired.includes('lock'), 'lock is over at the following turn');
  // zen (Tàng Hình, ENG-3): invisible during the turn it is placed in, consumed when that turn passes
  K.placeEffect(S, R, 'bequan', { by: 2, on: undefined }); ok(K.isInvisible(S, 2), 'invisible after Tàng Hình');
  ok(K.endTurn(S, 2) && !K.isInvisible(S, 2) && !K.hasMark(S, 2, 'zen'), 'the aura ends when the own turn passes'); ok(!K.endTurn(S, 2), 'nothing left to end');
  // shields: one each for both members, stay until used, consumed once each
  ok(K.placeEffect(S, R, 'songlong', { by: 3, on: 1 }), 'shields placed');
  ok(K.hasMark(S, 3, 'shield') && K.hasMark(S, 1, 'shield'), 'both members got a shield');
  ok(K.consumeMark(S, 3, 'shield') && !K.consumeMark(S, 3, 'shield'), 'shield consumed once');
  K.tickRound(S, 20); for (let i = 0; i < 5; i++) K.tickTurnStart(S, 1); ok(K.hasMark(S, 1, 'shield'), 'shields stay until used');
  eq(K.removeMarks(S, 1, 'shield'), 1, 'removeMarks');
  throws(() => K.addMark(S, 0, { id: 'bogus' }), 'unknown mark');
  throws(() => K.addMark(S, 9, { id: 'shield' }), 'unknown seat');
  throws(() => K.placeEffect(S, R, 'kimdan', { by: 0 }), 'passive places nothing');
  // traps and wards: one per square, lifetime of one lap of the owner
  ok(K.placeEffect(S, R, 'diavong', { by: 2, square: 7 }) && !K.placeEffect(S, R, 'diavong', { by: 0, square: 7 }), 'one trap per square');
  ok(K.placeEffect(S, R, 'cuucung', { by: 3, square: 7 }), 'a ward may share a square with a trap');
  eq([K.trapAt(S, 7).owner, K.wardAt(S, 7).owner, K.trapAt(S, 8), K.wardAt(S, 8)], [2, 3, null, null], 'trap / ward lookup');
  eq(K.tickLap(S, 1, 1), { seal: false, traps: [], wards: [] }, 'another seat\'s lap does not end them');
  eq(K.tickLap(S, 2, 1), { seal: false, traps: [7], wards: [] }, 'the trap ends at the owner\'s next Start pass');
  ok(K.trapAt(S, 7) === null && K.wardAt(S, 7) !== null, 'ward stays until its owner\'s lap ends');
  eq(K.tickLap(S, 3, 1), { seal: false, traps: [], wards: [] }, 'the ward (Sốt Đất mark) has no lap: it stays'); ok(K.wardAt(S, 7) !== null, 'ward still there after its owner\'s laps');
  const S3 = mk([['diavong', 'cuucung'], ['kimdan', 'sucdia']]); K.placeEffect(S3, K.withSkillParams({ diavong: { params: { laps: 2 } } }), 'diavong', { by: 0, square: 3 });
  K.tickLap(S3, 0, 1); ok(K.trapAt(S3, 3) !== null, 'trap lifetime follows params.laps'); K.tickLap(S3, 0, 2); ok(K.trapAt(S3, 3) === null, '... and ends after 2 laps');
  throws(() => K.placeEffect(S3, R, 'diavong', { by: 0, square: -1 }), 'bad square');
}

// ── 8. traps on a path (35%, seeded) ──
{
  const S = mk([['diavong', 'kimdan'], ['sucdia', 'kimdan'], ['kimdan', 'sucdia'], null]);
  K.placeEffect(S, R, 'diavong', { by: 0, square: 5 });
  // rng below 0.35 fires, at or above does not
  eq(K.scanTraps(S, R, [3, 4, 5, 6], 1, seq([0.34999])), { square: 5, index: 2, owner: 0 }, 'trap fires below 35%');
  ok(K.trapAt(S, 5) === null, 'a trap that fired is gone');
  K.placeEffect(S, R, 'diavong', { by: 0, square: 5 });
  eq(K.scanTraps(S, R, [3, 4, 5, 6], 1, seq([0.35])), null, 'a roll of exactly 0.35 does not fire');
  ok(K.trapAt(S, 5) !== null, 'a trap that did not fire stays');
  // squares with no trap use no randomness; the first firing trap cuts the path; later traps are not rolled
  K.placeEffect(S, R, 'diavong', { by: 2, square: 9 });
  const r = seq([0.9, 0.1]); // trap 5 misses, trap 9 fires
  eq(K.scanTraps(S, R, [1, 5, 7, 9, 11], 1, r), { square: 9, index: 3, owner: 2 }, 'second trap fires after the first missed');
  K.placeEffect(S, R, 'diavong', { by: 2, square: 12 });
  eq(K.scanTraps(S, R, [5, 12], 1, seq([0.1])), { square: 5, index: 0, owner: 0 }, 'the first firing trap wins, the rest is never rolled');
  // never against the owner or a non-foe: no rng used
  const noRng = () => { throw new Error('rng used'); };
  eq(K.scanTraps(S, R, [5], 0, noRng), null, 'never against the owner');
  eq(K.scanTraps(S, R, [12], 0, noRng, (a, b) => a !== b && a % 2 !== b % 2), null, 'not against a teammate (isFoe)'); // 0 and 2 are teammates
  eq(K.scanTraps(S, R, [], 1, noRng), null, 'empty path');
  // O9: the stop square is not in `path`, so a trap there never fires
  throws(() => K.scanTraps(S, R, [5], 1), 'rng is required');
  // chance override
  const R2 = K.withSkillParams({ diavong: { params: { chance: 1 } } });
  K.placeEffect(S, R, 'diavong', { by: 0, square: 5 });
  eq(K.scanTraps(S, R2, [5], 1, seq([0.99])), { square: 5, index: 0, owner: 0 }, 'chance override');
  // random card taken back
  eq(K.randomCard({ free: 0, half: 0 }, () => 0.5), null, 'empty hold');
  eq(K.randomCard({ jail: 1, free: 3 }, seq([0])), 'free', 'sorted types, first card');
  eq([0, 0.24, 0.25, 0.99].map(x => K.randomCard({ jail: 1, free: 3 }, () => x)), ['free', 'free', 'free', 'jail'], 'each card equally likely');
  throws(() => K.randomCard({ free: 1 }), 'rng required');
}

// ── 9. order of resolution of targeted skills (§6.2) ──
{
  // exhaustive: attack.single (phongtoa) over user sealed / invalid target / target mirror / target shield / attacker mirror / attacker shield
  let n = 0;
  for (let bits = 0; bits < 64; bits++) {
    const f = { sealed: bits & 1, invalid: bits & 2, tMirror: bits & 4, tShield: bits & 8, uMirror: bits & 16, uShield: bits & 32 };
    const S = mk([['phongtoa', 'tauhoa'], ['cankhon', 'songlong'], ['kimdan', 'sucdia'], null], { round: 1 });
    if (f.sealed) K.placeEffect(S, R, 'phongan', { by: 1, on: 0 });
    if (f.tMirror) K.addMark(S, 1, { id: 'mirror' }); if (f.tShield) K.addMark(S, 1, { id: 'shield' });
    if (f.uMirror) K.addMark(S, 0, { id: 'mirror' }); if (f.uShield) K.addMark(S, 0, { id: 'shield' });
    const o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll', valid: !f.invalid });
    // independent model of §6.2
    let e;
    if (f.sealed) e = { blocked: 'seal', reflected: false, applied: false, spent: 0, tM: f.tMirror, tS: f.tShield, uM: f.uMirror, uS: f.uShield };
    else if (f.invalid) e = { blocked: 'invalid', reflected: false, applied: false, spent: 0, tM: f.tMirror, tS: f.tShield, uM: f.uMirror, uS: f.uShield };
    else if (f.tMirror) e = f.uShield
      ? { blocked: 'shield', reflected: true, applied: false, spent: 1, tM: 0, tS: f.tShield, uM: f.uMirror, uS: 0 }
      : { blocked: 'mirror', reflected: true, applied: true, spent: 1, tM: 0, tS: f.tShield, uM: f.uMirror, uS: 0 };
    else e = f.tShield
      ? { blocked: 'shield', reflected: false, applied: false, spent: 1, tM: 0, tS: 0, uM: f.uMirror, uS: f.uShield }
      : { blocked: null, reflected: false, applied: true, spent: 1, tM: 0, tS: 0, uM: f.uMirror, uS: f.uShield };
    const tag = JSON.stringify(f);
    eq([o.blocked, o.reflected, o.applied], [e.blocked, e.reflected, e.applied], `outcome ${tag}`);
    eq([S.pl[0].used.phongtoa || 0, +K.hasMark(S, 1, 'mirror'), +K.hasMark(S, 1, 'shield'), +K.hasMark(S, 0, 'mirror'), +K.hasMark(S, 0, 'shield')],
      [e.spent, +!!e.tM, +!!e.tS, +!!e.uM, +!!e.uS], `state after ${tag}`);
    if (o.applied) eq([o.by, o.on], e.reflected ? [1, 0] : [0, 1], `who hits whom ${tag}`); else ok(o.blocked !== null, 'a stopped effect has a reason');
    ok(Array.isArray(o.steps) && o.steps.length >= 1 && o.steps.every(s => typeof s.k === 'string' && typeof s.ok === 'boolean'), `steps shape ${tag}`);
    // order of the steps is the order of §6.2 (user, target, mirror, shield, apply), cut at the first stop
    const order = ['user', 'target', 'mirror', 'shield', 'apply'], idx = o.steps.map(s => order.indexOf(s.k));
    ok(idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1])), `steps are in the order of §6.2 ${tag}: ${o.steps.map(s => s.k)}`);
    n++;
  }
  eq(n, 64, 'all combinations tried');

  // named cases
  const base = () => mk([['phongtoa', 'tauhoa'], ['cankhon', 'songlong'], ['kimdan', 'sucdia'], null], { round: 1 });
  { // invalid target kinds
    const S = base();
    for (const [t, ctx, why] of [[0, {}, 'self'], [9, {}, 'no such seat'], [1.5, {}, 'fraction'], [2, { isFoe: (a, b) => a % 2 !== b % 2 }, 'teammate'], [1, { valid: false }, 'caller says invalid']]) {
      const o = K.resolveTargeted(S, R, Object.assign({ id: 'phongtoa', user: 0, target: t, window: 'roll' }, ctx));
      ok(o.blocked === 'invalid' && o.reason === 'target' && !o.applied && S.pl[0].used.phongtoa === undefined, `invalid target (${why}): refused and not spent`);
    }
    // illegal uses are 'invalid' with the reason of canUse
    const w = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'dice' }); ok(w.blocked === 'invalid' && w.reason === 'window', 'wrong window');
    const np = K.resolveTargeted(S, R, { id: 'dihinh', user: 0, target: 1, window: 'roll' }); ok(np.blocked === 'invalid' && np.reason === 'not-picked', 'not picked');
    const nt = K.resolveTargeted(S, R, { id: 'kimdan', user: 0, target: 1 }); ok(nt.blocked === 'invalid' && nt.reason === 'not-targeted', 'not a targeted skill');
    ok(K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' }).applied, 'legal use applies');
    const again = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' }); ok(again.blocked === 'invalid' && again.reason === 'limit', 'the use is spent');
  }
  { // sealed beats an invalid target (user checked first)
    const S = base(); K.placeEffect(S, R, 'phongan', { by: 1, on: 0 });
    const o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 0, window: 'roll', valid: false });
    eq([o.blocked, o.reason], ['seal', 'sealed'], 'sealed user is stopped before the target is looked at');
  }
  { // invalid target beats the mirror: nothing consumed
    const S = base(); K.addMark(S, 1, { id: 'mirror' });
    const o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll', valid: false });
    ok(o.blocked === 'invalid' && K.hasMark(S, 1, 'mirror'), 'an invalid target does not trigger the mirror');
  }
  { // debuff.rent: the mirror is ignored (and kept), the shield blocks
    const S = base(); K.addMark(S, 1, { id: 'mirror' });
    let o = K.resolveTargeted(S, R, { id: 'tauhoa', user: 0, target: 1, window: 'roll' });
    ok(o.blocked === null && o.applied && !o.reflected && o.on === 1 && K.hasMark(S, 1, 'mirror'), 'Tẩu Hỏa is not reflected');
    const S2 = base(); K.addMark(S2, 1, { id: 'shield' }); K.addMark(S2, 1, { id: 'mirror' });
    o = K.resolveTargeted(S2, R, { id: 'tauhoa', user: 0, target: 1, window: 'roll' });
    ok(o.blocked === 'shield' && !o.applied && !K.hasMark(S2, 1, 'shield') && K.hasMark(S2, 1, 'mirror') && S2.pl[0].used.tauhoa === 1, 'Tẩu Hỏa is blocked by the shield, the use is spent, the mirror stays');
  }
  { // ally skill: no mirror, no shield
    const S = mk([['tamhuu', 'kimdan'], ['kimdan', 'sucdia'], ['kimdan', 'sucdia'], null]);
    K.addMark(S, 2, { id: 'mirror' }); K.addMark(S, 2, { id: 'shield' });
    const o = K.resolveTargeted(S, R, { id: 'tamhuu', user: 0, target: 2, window: 'roll' });
    ok(o.blocked === null && o.applied && !o.reflected && K.hasMark(S, 2, 'mirror') && K.hasMark(S, 2, 'shield'), 'Tâm Hữu is not an attack');
    ok(S.pl[0].rollSkill === true, 'replace-the-roll flag set by a resolved skill');
  }
  { // the use of a replace-the-roll skill that gets reflected is spent, and the roll is replaced
    const S = mk([['dihinh', 'sucdia'], ['cankhon', 'kimdan'], null, null]); K.addMark(S, 1, { id: 'mirror' });
    const o = K.resolveTargeted(S, R, { id: 'dihinh', user: 0, target: 1, window: 'roll' });
    ok(o.reflected && !o.applied && o.blocked === 'mirror' && S.pl[0].used.dihinh === 1 && S.pl[0].rollSkill && !K.hasMark(S, 1, 'mirror'), 'Di Hình turned back: reflected, nothing applied, spent, mirror used');
    ok(!K.canUse(S, R, 0, 'sucdia', { window: 'roll' }), '... and only one replace-the-roll skill per turn');
  }
  { // S1 assumption 5 (decided 2026-12-23): applied = a real effect is applied (original or reflected), reflected = it was turned back on the attacker
    const sets = (picks, f) => { const S = mk(picks); f(S); return S; };
    const keys = o => Object.keys(o).sort().join();
    // mirror: reflected, applied true, the effect lands on the attacker
    let S = sets([['phongtoa', 'dinhthan'], ['cankhon', 'kimdan'], null, null], S => K.addMark(S, 1, { id: 'mirror' }));
    let o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied, o.by, o.on], ['mirror', true, true, 1, 0], 'mirror: reflected, applied, on = the attacker');
    // the result object has the same fields as ever (no new field)
    eq(keys(o), 'applied,blocked,by,on,reason,reflected,steps', 'result fields');
    // shield (no mirror): blocked, nothing applied, not reflected
    S = sets([['phongtoa', 'dinhthan'], null, null, null], S => K.addMark(S, 1, { id: 'shield' }));
    o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied, o.on], ['shield', false, false, 1], 'shield: blocked, not reflected, nothing applied');
    // mirror + the attacker's shield: the reflected effect is stopped by the shield
    S = sets([['phongtoa', 'dinhthan'], ['cankhon', 'kimdan'], null, null], S => { K.addMark(S, 1, { id: 'mirror' }); K.addMark(S, 0, { id: 'shield' }); });
    o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied, o.on], ['shield', true, false, 0], 'mirror + attacker shield: blocked by the shield, reflected, nothing applied');
    ok(!K.hasMark(S, 0, 'shield') && !K.hasMark(S, 1, 'mirror') && S.pl[0].used.phongtoa === 1, '... both consumed, the use is spent');
    // reflected Di Hình: reflected, nothing applied, the use and the roll are spent, the attacker's shield is NOT consumed
    S = sets([['dihinh', 'sucdia'], ['cankhon', 'kimdan'], null, null], S => { K.addMark(S, 1, { id: 'mirror' }); K.addMark(S, 0, { id: 'shield' }); });
    o = K.resolveTargeted(S, R, { id: 'dihinh', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied, o.by, o.on], ['mirror', true, false, 1, 0], 'reflected Di Hình: reflected, nothing applied');
    ok(S.pl[0].used.dihinh === 1 && S.pl[0].rollSkill === true && K.hasMark(S, 0, 'shield') && !K.hasMark(S, 1, 'mirror'), '... use and roll spent, the shield is not wasted on a swap');
    eq(keys(o), 'applied,blocked,by,on,reason,reflected,steps', 'reflected Di Hình: same result fields');
    // Di Hình with a shield on the target: blocked as any attack (no mirror involved)
    S = sets([['dihinh', 'sucdia'], null, null, null], S => K.addMark(S, 1, { id: 'shield' }));
    o = K.resolveTargeted(S, R, { id: 'dihinh', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied], ['shield', false, false], 'Di Hình stopped by the target\'s shield');
    // a reflected effect is never reflected again: re-resolving it (ctx.reflected) leaves the mirror of its new target alone
    S = sets([['phongtoa', 'dinhthan'], ['cankhon', 'kimdan'], null, null], S => { K.addMark(S, 0, { id: 'mirror' }); });
    o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 1, target: 0, reflected: true, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied], [null, true, true], 'a reflected effect met a mirror: not reflected twice, applied');
    ok(K.hasMark(S, 0, 'mirror'), '... and the mirror stays');
    // the attacker's own mirror does not turn its attack back at it when the target has none
    S = sets([['phongtoa', 'dinhthan'], null, null, null], S => K.addMark(S, 0, { id: 'mirror' }));
    o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied], [null, false, true], 'my own mirror is not involved in my attack');
  }
  { // metric events of a resolution
    const S = base(); K.addMark(S, 1, { id: 'mirror' });
    K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq(S.events.map(e => [e.id, e.seat, e.kind]), [['cankhon', 1, 'trigger'], ['phongtoa', 0, 'blocked']], 'mirror: trigger for Càn Khôn, blocked for the attack');
    const S2 = base(); K.addMark(S2, 1, { id: 'shield' });
    K.resolveTargeted(S2, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq(S2.events.map(e => [e.id, e.seat, e.kind]), [['songlong', 1, 'trigger'], ['phongtoa', 0, 'blocked']], 'shield: trigger for Song Long, blocked for the attack');
    const S3 = base(); K.resolveTargeted(S3, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' }); eq(S3.events, [], 'a clean hit records nothing here (S2 adds the value)');
    const S4 = base(); K.addMark(S4, 1, { id: 'shield' }); K.resolveTargeted(S4, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll', record: false }); eq(S4.events, [], 'record: false');
  }

  // anti-loop: a reflected effect is never reflected again
  {
    const S = base(); K.addMark(S, 1, { id: 'mirror' }); K.addMark(S, 0, { id: 'mirror' });
    const o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    ok(o.reflected && o.applied && o.by === 1 && o.on === 0, 'reflected onto the attacker');
    ok(K.hasMark(S, 0, 'mirror') && !K.hasMark(S, 1, 'mirror'), 'the attacker\'s own mirror is NOT used on the reflection');
    // the engine re-resolving the reflected effect (reflected: true) skips the mirror even when the victim has one
    const S2 = base(); K.addMark(S2, 0, { id: 'mirror' });
    const o2 = K.resolveTargeted(S2, R, { id: 'phongtoa', user: 1, target: 0, reflected: true });
    ok(o2.reflected && o2.applied && o2.on === 0 && K.hasMark(S2, 0, 'mirror') && S2.pl[1].used.phongtoa === undefined, 'reflected: true never reflects again and spends nothing');
    // ... but the attacker's shield still blocks it
    K.addMark(S2, 0, { id: 'shield' });
    const o3 = K.resolveTargeted(S2, R, { id: 'phongtoa', user: 1, target: 0, reflected: true });
    ok(o3.blocked === 'shield' && !o3.applied && !K.hasMark(S2, 0, 'shield') && K.hasMark(S2, 0, 'mirror'), 'a reflected effect can be blocked by the attacker\'s shield');
  }
}

// ── 10. money hooks never loop (§6.6) ──
{
  const S = mk([['kimdan', 'tamlinh'], null]); // v0 2000: minimum payment 200
  const h = (kind, amount) => K.paymentHooks(R, S, { kind, amount });
  eq(h('rent', 200), { kimdan: true, tamlinh: true }, 'rent of exactly 10% of V0 fires both');
  eq(h('rent', 199), { kimdan: false, tamlinh: true }, 'small rent: no Cửu Chuyển charge (O6), Tâm Linh still');
  eq(h('toll', 300), { kimdan: true, tamlinh: false }, 'a toll is a forced payment but not rent');
  for (const k of ['tax', 'take', 'card', 'interest']) eq(h(k, 500), { kimdan: true, tamlinh: false }, `${k}: forced payment`);
  for (const k of ['refund', 'share', 'bonus', 'transfer', 'split']) eq(h(k, 5000), { kimdan: false, tamlinh: false }, `${k}: skill / bank money fires no hook`);
  for (const k of ['buy', 'build', 'takeover', 'fee', 'bet', 'gift', 'income']) eq(h(k, 5000), { kimdan: false, tamlinh: false }, `${k}: not a forced payment`);
  eq(h('rent', 0), { kimdan: false, tamlinh: false }, 'rent of 0'); eq(K.paymentHooks(R, S, null), { kimdan: false, tamlinh: false }, 'no move');
  const R2 = K.withSkillParams({ kimdan: { params: { minPaymentV0: 0.05 } } });
  eq(K.paymentHooks(R2, S, { kind: 'rent', amount: 100 }).kimdan, true, 'minimum follows the param');
}

// ── 11. param overrides ──
{
  const before = JSON.stringify(R);
  const R2 = K.withSkillParams({ kimdan: { params: { refundRate: 0.4, uses: 3 } }, sucdia: { params: { maxSteps: 6 } } });
  eq([R2.byId.kimdan.params.refundRate, R2.byId.kimdan.params.uses, R2.byId.kimdan.limit.n, R2.byId.sucdia.params.maxSteps], [0.4, 3, 3, 6], 'overrides applied (and limit.n follows uses)');
  eq(R2.byId.kimdan.params.minPaymentV0, 0.1, 'other params keep their defaults');
  ok(Object.isFrozen(R2) && Object.isFrozen(R2.byId.kimdan.params), 'the new registry is frozen');
  eq(JSON.stringify(R), before, 'the default registry is unchanged'); ok(R.byId.kimdan.params.refundRate === 0.3, 'default refund still 0.3');
  eq(K.withSkillParams({}).ids, R.ids, '{} = the default registry'); eq(JSON.stringify(K.withSkillParams({})), before, '{} gives identical data');
  eq(JSON.stringify(K.withSkillParams({ kimdan: {} })), before, 'empty per-skill object');
  const S = mk([['kimdan', 'sucdia']]); K.spend(S, R2, 0, 'kimdan'); K.spend(S, R2, 0, 'kimdan'); ok(K.canUse(S, R2, 0, 'kimdan') && !K.canUse(S, R, 0, 'kimdan'), 'limits follow the registry passed in');
  const bad = [
    [{ nope: { params: {} } }, 'unknown skill id'], [{ kimdan: { params: { nope: 1 } } }, 'unknown param'], [{ kimdan: { nope: 1 } }, 'unknown field'],
    [{ kimdan: { params: { refundRate: '0.4' } } }, 'string'], [{ kimdan: { params: { refundRate: NaN } } }, 'NaN'], [{ kimdan: { params: { refundRate: Infinity } } }, 'Infinity'],
    [{ kimdan: { params: { refundRate: null } } }, 'null'], [{ kimdan: { params: { refundRate: true } } }, 'boolean'], [{ kimdan: { params: { refundRate: 1.01 } } }, 'above range'],
    [{ kimdan: { params: { refundRate: -0.01 } } }, 'below range'], [{ kimdan: { params: { uses: 1.5 } } }, 'non-integer count'], [{ kimdan: { params: { uses: 0 } } }, 'count below range'],
    [{ kimdan: { params: { uses: 10 } } }, 'count above range'], [{ tauhoa: { params: { rentMult: 0.9 } } }, 'multiplier below 1'], [{ hoancot: { params: { sellRate: 0.4 } } }, 'sell rate below the 50% default'],
    [{ diavong: { params: { chance: 1.5 } } }, 'chance above 1'], [{ sucdia: { params: { minSteps: 5 } } }, 'minSteps above maxSteps'], [{ kimdan: 5 }, 'per-skill value not an object'],
    [{ kimdan: { params: [] } }, 'params an array'], [null, 'null overrides'], [[], 'array overrides'], ['kimdan', 'string overrides'],
    [{ kimdan: { variant: 'gentle' } }, 'variant that does not exist'], [{ kimdan: { variant: 3 } }, 'variant not a string'], [{ kimdan: { variant: '__proto__' } }, 'variant __proto__'],
    [{ constructor: { params: {} } }, 'inherited property as id'],
    [{ hoanno: { params: { rounds: 0 } } }, 'Hoãn Nợ rounds below 1'], [{ hoanno: { params: { rounds: 5 } } }, 'Hoãn Nợ rounds above 4'], [{ hoanno: { params: { rounds: 1.5 } } }, 'Hoãn Nợ rounds not an integer'],
  ];
  for (const [o, why] of bad) throws(() => K.withSkillParams(o), 'rejected: ' + why, /withSkillParams/);
  ok(K.withSkillParams({ kimdan: { variant: null } }).byId.kimdan.variant === null, 'variant null is accepted');
  eq([1, 2, 3, 4].map(r => K.withSkillParams({ hoanno: { params: { rounds: r } } }).byId.hoanno.params.rounds), [1, 2, 3, 4], 'Hoãn Nợ rounds 1..4 accepted (ENG-5)');
  eq([K.MARKS.deferred, K.REGISTRY.byId.hoanno.hooks, K.REGISTRY.byId.hoanno.kind, K.REGISTRY.byId.hoanno.window], [{ max: 1 }, [], 'active', ['debt', 'turn']], 'Hoãn Nợ (ENG-5c): one deferral-state mark, no hook, an active skill with the windows debt and turn');
  // variants: only the ones a skill declares (built from a copy of the raw definitions)
  const raw = JSON.parse(JSON.stringify(K.RAW_DEFS));
  raw.find(r => r.id === 'kimdan').variants = { gentle: { text: 'Refund 20% of every payment of 5% V0 or more' } };
  const RV = K.buildRegistry(raw);
  ok(RV.byId.kimdan.variant === null && RV.byId.kimdan.variants.gentle.text.length > 0, 'a skill can declare variants');
  const RV2 = K.withSkillParams({ kimdan: { variant: 'gentle', params: { refundRate: 0.2 } } }, RV);
  eq([RV2.byId.kimdan.variant, RV2.byId.kimdan.params.refundRate], ['gentle', 0.2], 'a declared variant is accepted');
  eq(RV2.byId.kimdan.variants, RV.byId.kimdan.variants, 'variants survive an override');
  throws(() => K.withSkillParams({ kimdan: { variant: 'other' } }, RV), 'undeclared variant', /unknown variant/);
  throws(() => K.withSkillParams({ sucdia: { variant: 'gentle' } }, RV), 'variant of another skill', /unknown variant/);
  eq(K.withSkillParams({ kimdan: { variant: null } }, RV2).byId.kimdan.variant, null, 'variant can be cleared');
  // registry builder checks
  const dup = JSON.parse(JSON.stringify(K.RAW_DEFS)); dup[1].id = dup[0].id; throws(() => K.buildRegistry(dup), 'duplicate id', /duplicate skill id/);
  const dupn = JSON.parse(JSON.stringify(K.RAW_DEFS)); dupn[1].num = 1; throws(() => K.buildRegistry(dupn), 'duplicate number', /duplicate skill number/);
  const outside = JSON.parse(JSON.stringify(K.RAW_DEFS)); outside[0].p.sellRate[0] = 5; throws(() => K.buildRegistry(outside), 'default outside its range', /outside its range/);
  ok(Object.isFrozen(K.RAW_DEFS), 'raw definitions are frozen');
}

// ── 12. metric events ──
{
  const S = mk([['kimdan', 'sucdia'], null]);
  eq(K.metricEvent('kimdan', 0, 'trigger', 60), { id: 'kimdan', seat: 0, kind: 'trigger', value: 60 }, 'event shape of §8');
  eq(K.metricEvent('kimdan', 0, 'use').value, 0, 'value defaults to 0');
  for (const k of ['trigger', 'use', 'blocked', 'wasted']) ok(K.metricEvent('sucdia', 1, k, 1).kind === k, 'kind ' + k);
  for (const a of [['kimdan', 0, 'win', 1], ['kimdan', -1, 'use', 1], ['kimdan', 0.5, 'use', 1], ['', 0, 'use', 1], [7, 0, 'use', 1], ['kimdan', 0, 'use', NaN], ['kimdan', 0, 'use', '5'], ['kimdan', 0, 'use', Infinity]]) throws(() => K.metricEvent(...a), 'bad event ' + JSON.stringify(a), /metricEvent/);
  K.record(S, K.metricEvent('kimdan', 0, 'trigger', 60)); K.record(S, K.metricEvent('kimdan', 0, 'trigger', 40)); K.record(S, K.metricEvent('sucdia', 0, 'use', 3)); K.record(S, K.metricEvent('kimdan', 1, 'wasted'));
  eq(S.stats, { 0: { kimdan: { trigger: { n: 2, value: 100 } }, sucdia: { use: { n: 1, value: 3 } } }, 1: { kimdan: { wasted: { n: 1, value: 0 } } } }, 'exact totals per seat / skill / kind');
  eq(S.events.length, 4, 'events collected');
  eq(K.drainEvents(S).length, 4, 'drain returns them'); eq(S.events, [], '... and empties the log'); ok(S.stats[0].kimdan.trigger.n === 2, 'totals survive a drain');
  // bounded
  const B = mk([['kimdan', 'sucdia']]);
  for (let i = 0; i < K.MAX_EVENTS + 25; i++) K.record(B, K.metricEvent('kimdan', 0, 'trigger', 1));
  eq([B.events.length, B.dropped, B.stats[0].kimdan.trigger.n, B.stats[0].kimdan.trigger.value], [K.MAX_EVENTS, 25, K.MAX_EVENTS + 25, K.MAX_EVENTS + 25], 'event log is bounded, totals stay exact');
  throws(() => K.record(S, { id: 'kimdan', seat: 0, kind: 'nope', value: 1 }), 'record validates the event');
}

// ── 13. JSON round trip and determinism ──
{
  const play = (S, rng) => {
    const out = [];
    K.tickTurnStart(S, 0, { round: 1 });
    out.push(K.spend(S, R, 0, 'sucdia', { window: 'roll' }), K.spend(S, R, 0, 'kimdan'));
    out.push(K.placeEffect(S, R, 'diavong', { by: 0, square: 4 }), K.placeEffect(S, R, 'cuucung', { by: 0, square: 4 }) );
    K.addMark(S, 1, { id: 'mirror' });
    out.push(K.resolveTargeted(S, R, { id: 'dihinh', user: 2, target: 1, window: 'roll' }).blocked);
    out.push(K.resolveTargeted(S, R, { id: 'tauhoa', user: 2, target: 1, window: 'roll' }).blocked);
    out.push(K.scanTraps(S, R, [2, 4, 6], 1, rng), K.randomCard({ free: 2, jail: 1 }, rng));
    K.record(S, K.metricEvent('kimdan', 0, 'trigger', 60));
    out.push(K.tickLap(S, 0, 1), K.tickTurnStart(S, 1, { round: 2 }));
    return out;
  };
  const fresh = () => mk([['sucdia', 'kimdan'], ['kimdan', 'cankhon'], ['dihinh', 'tauhoa'], null]);
  const A = fresh(), B = fresh();
  const outA = play(A, seq([0.1, 0.8])), outB = play(B, seq([0.1, 0.8]));
  eq(outA, outB, 'same rng sequence => same results'); eq(A, B, 'same rng sequence => same state');
  const C = fresh(), outC = play(C, seq([0.9, 0.8]));
  ok(JSON.stringify(outC) !== JSON.stringify(outA), 'a different rng sequence changes the outcome (trap fired or not)');
  // JSON round trip: state is plain data, and the clone behaves the same
  eq(clone(A), A, 'state survives JSON');
  const half = fresh(); K.tickTurnStart(half, 0, { round: 1 }); K.spend(half, R, 0, 'sucdia', { window: 'roll' }); K.placeEffect(half, R, 'diavong', { by: 0, square: 4 }); K.addMark(half, 1, { id: 'mirror' });
  const copy = clone(half);
  for (const S of [half, copy]) { K.spend(S, R, 0, 'kimdan'); K.resolveTargeted(S, R, { id: 'dihinh', user: 2, target: 1, window: 'roll' }); K.scanTraps(S, R, [4], 1, () => 0); K.tickLap(S, 0, 1); }
  eq(copy, half, 'a state restored from JSON continues identically');
  eq(clone(K.newState(R, { mode: 'solo', v0: 3000, picks: [['kimdan', 'sucdia'], null] })), K.newState(R, { mode: 'solo', v0: 3000, picks: [['kimdan', 'sucdia'], null] }), 'fresh state is plain JSON');
  // the registry is data too
  eq(clone(R), R, 'registry survives JSON');
  // same registry results twice
  eq(JSON.stringify(K.withSkillParams({ kimdan: { params: { refundRate: 0.4 } } })), JSON.stringify(K.withSkillParams({ kimdan: { params: { refundRate: 0.4 } } })), 'withSkillParams is deterministic');
}

// ── 13b. ids come from players: Object.prototype names are unknown skills (no prototype-key confusion) ──
{
  const st = K.newState(R, { mode: 'team', v0: 1000, picks: [['kimdan', 'tamlinh'], ['dihinh', 'songlong']] });
  for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    eq(K.validatePicks(R, [id, 'kimdan'], { mode: 'solo' }), { ok: false, error: 'unknown', id }, `validatePicks rejects ${id}`);
    eq(K.why(st, R, 0, id), 'unknown', `why: ${id} is unknown`);
    throws(() => K.usesLeft(st, R, 0, id), `usesLeft rejects ${id}`, /unknown skill/);
    throws(() => K.placeEffect(st, R, id, { by: 0, on: 1 }), `placeEffect rejects ${id}`, /unknown skill/);
    throws(() => K.metricEvent(id, 0, 'use', 1), `metricEvent rejects ${id}`, /skill id/);
    ok(R.byId[id] === undefined, `registry lookup of ${id} is undefined`);
  }
  ok(Object.getPrototypeOf(R.byId) === null && Object.keys(R.byId).length === 27, 'byId has no prototype and 27 own ids');
  ok(({}).polluted === undefined && Object.keys(Object).length === 0, 'no global object was touched');
}

// ── 13c. S2-B: Q3 (a target that already carries the mark is invalid: refused, use kept), Q2 (share unit), follow-ups S1-a..f ──
{
  // Q3, targeted skills that put a mark on the target: second cast on the same target is refused and costs nothing
  const MARK_OF = { phongtoa: 'lock', dinhthan: 'freeze', phongan: 'seal', tauhoa: 'rentUp', tietlo: 'salaryCut' };
  for (const [id, mark] of Object.entries(MARK_OF)) {
    const S = mk([[id, 'kimdan'], [id, 'kimdan'], ['kimdan', 'sucdia'], ['kimdan', 'sucdia']], { round: 1 });
    ok(K.placeEffect(S, R, id, { by: 0, on: 2 }) && K.hasMark(S, 2, mark), `${id}: first cast puts ${mark} on seat 2`);
    K.addMark(S, 2, { id: 'mirror' }); K.addMark(S, 2, { id: 'shield' });
    // why / canUse report it once the target is known; before that it is not known
    eq(K.why(S, R, 1, id, { window: 'roll', target: 2 }), 'marked', `${id}: why says marked for a target that carries ${mark}`);
    ok(!K.canUse(S, R, 1, id, { window: 'roll', target: 2 }) && K.canUse(S, R, 1, id, { window: 'roll' }) && K.canUse(S, R, 1, id, { window: 'roll', target: 3 }), `${id}: canUse false for the marked target only`);
    ok(!K.spend(S, R, 1, id, { window: 'roll', target: 2 }) && S.pl[1].used[id] === undefined, `${id}: spend refuses the marked target and counts nothing`);
    const before = JSON.stringify(S);
    const o = K.resolveTargeted(S, R, { id, user: 1, target: 2, window: 'roll' });
    eq([o.blocked, o.reason, o.applied, o.reflected], ['invalid', 'marked', false, false], `${id}: resolveTargeted blocks the marked target as invalid / marked`);
    eq(o.steps.map(x => [x.k, x.ok]), [['user', true], ['target', false]], `${id}: steps stop at the target`);
    eq(JSON.stringify(S), before, `${id}: refused with no trace at all (use, mirror, shield, events, rollSkill untouched)`);
    ok(K.hasMark(S, 2, 'mirror') && K.hasMark(S, 2, 'shield'), `${id}: the target's mirror and shield are not consumed by a refused cast`);
    // another target is still fine; once the mark is gone the same target is valid again
    ok(K.resolveTargeted(S, R, { id, user: 1, target: 3, window: 'roll' }).blocked !== 'invalid', `${id}: another target is valid`);
    ok(S.pl[1].used[id] === 1, `${id}: and that one cast spent the use`);
    const S2 = mk([[id, 'kimdan'], [id, 'kimdan'], ['kimdan', 'sucdia']], { round: 1 }); K.placeEffect(S2, R, id, { by: 0, on: 2 }); K.consumeMark(S2, 2, mark);
    ok(K.resolveTargeted(S2, R, { id, user: 1, target: 2, window: 'roll' }).applied, `${id}: valid again after the mark was consumed`);
  }
  // sealed user beats a marked target (user checks first); a bad seat beats 'marked' (reason 'target')
  { const S = mk([['phongtoa', 'kimdan'], ['phongtoa', 'kimdan'], ['kimdan', 'sucdia']], { round: 1 }); K.placeEffect(S, R, 'phongtoa', { by: 0, on: 2 }); K.placeEffect(S, R, 'phongan', { by: 2, on: 1 });
    eq(K.resolveTargeted(S, R, { id: 'phongtoa', user: 1, target: 2, window: 'roll' }).reason, 'sealed', 'sealed user is stopped before the target is looked at');
    const S2 = mk([['phongtoa', 'kimdan'], ['kimdan', 'sucdia']], { round: 1 }); K.placeEffect(S2, R, 'phongtoa', { by: 0, on: 1 });
    eq(K.resolveTargeted(S2, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll', valid: false }).reason, 'target', 'a target the engine calls invalid keeps reason target'); }
  // the race that remains: a reflected effect lands on an attacker who carries the mark already -> placeEffect false (the engine records 'wasted'), use spent
  { const S = mk([['phongtoa', 'kimdan'], ['cankhon', 'kimdan'], ['phongtoa', 'kimdan']], { round: 1 });
    K.placeEffect(S, R, 'phongtoa', { by: 2, on: 0 }); K.addMark(S, 1, { id: 'mirror' });
    const o = K.resolveTargeted(S, R, { id: 'phongtoa', user: 0, target: 1, window: 'roll' });
    eq([o.blocked, o.reflected, o.applied, o.on, S.pl[0].used.phongtoa], ['mirror', true, true, 0, 1], 'reflected onto an attacker that is already locked: spent');
    ok(!K.placeEffect(S, R, 'phongtoa', { by: o.by, on: o.on }), 'placeEffect still reports wasted for that race'); }
  // self skills: Bế Quan (zen) and Càn Khôn (mirror)
  { const S = mk([['bequan', 'cankhon'], null]);
    ok(K.canUse(S, R, 0, 'bequan', { window: 'roll' }) && K.canUse(S, R, 0, 'cankhon', { window: 'roll' }), 'self skills usable without their mark');
    K.addMark(S, 0, { id: 'mirror' }); K.addMark(S, 0, { id: 'zen', turn: 5 });
    eq([K.why(S, R, 0, 'cankhon', { window: 'roll' }), K.why(S, R, 0, 'bequan', { window: 'roll' })], ['marked', 'marked'], 'a raised mirror / zen already up: marked');
    ok(!K.spend(S, R, 0, 'cankhon', { window: 'roll' }) && !K.spend(S, R, 0, 'bequan', { window: 'roll' }), 'refused'); eq(S.pl[0].used, {}, 'nothing spent');
    K.consumeMark(S, 0, 'mirror'); ok(K.spend(S, R, 0, 'cankhon', { window: 'roll' }), 'usable again once the mirror was used'); }
  // squares: one trap / ward per square; a trap and a ward may share one
  { const S = mk([['diavong', 'cuucung'], ['kimdan', 'sucdia']]);
    ok(K.canUse(S, R, 0, 'diavong', { window: 'roll', square: 7 }), 'free square');
    K.placeEffect(S, R, 'diavong', { by: 0, square: 7 });
    eq([K.why(S, R, 0, 'diavong', { window: 'roll', square: 7 }), K.why(S, R, 0, 'cuucung', { window: 'roll', square: 7 }), K.why(S, R, 0, 'diavong', { window: 'roll', square: 8 })], ['marked', null, null], 'the trapped square is marked; a ward may share the trap square; another square is free');
    const T2 = mk([['diavong', 'cuucung'], ['diavong', 'cuucung']]); K.placeEffect(T2, R, 'diavong', { by: 0, square: 7 }); K.placeEffect(T2, R, 'cuucung', { by: 0, square: 9 });
    eq([K.why(T2, R, 1, 'diavong', { window: 'roll', square: 7 }), K.why(T2, R, 1, 'cuucung', { window: 'roll', square: 9 }), K.why(T2, R, 1, 'diavong', { window: 'roll', square: 9 }), K.why(T2, R, 1, 'diavong', { window: 'roll' })],
      ['marked', 'marked', null, null], 'a square that has a trap / ward is marked; the other kind or another square is free; without a square nothing is known');
    ok(!K.spend(T2, R, 1, 'diavong', { window: 'roll', square: 7 }) && T2.pl[1].used.diavong === undefined, 'spend refuses a trapped square and counts nothing');
    ok(K.removeSquareEffect(T2, 7).trap.owner === 0 && K.canUse(T2, R, 1, 'diavong', { window: 'roll', square: 7 }), 'free again once the trap was removed'); }
  // shields stay unlimited
  { const S = mk([['songlong', 'kimdan'], ['kimdan', 'sucdia'], ['songlong', 'kimdan'], null]);
    ok(K.placeEffect(S, R, 'songlong', { by: 0, on: 1 }) && K.placeEffect(S, R, 'songlong', { by: 2, on: 1 }), 'two Song Long casts on the same teammate both place shields');
    eq(S.pl[1].fx.filter(f => f.id === 'shield').length, 2, 'shields stack'); }
  // S1-d: Song Long with the teammate out
  { const S = mk([['songlong', 'kimdan'], ['kimdan', 'sucdia']]);
    for (const on of [null, undefined, 0]) { const T = mk([['songlong', 'kimdan'], ['kimdan', 'sucdia']]); ok(K.placeEffect(T, R, 'songlong', { by: 0, on }), `songlong on ${on}: placed`); eq([T.pl[0].fx.length, T.pl[1].fx.length], [1, 0], `songlong on ${on}: only the user gets a shield`); }
    ok(K.placeEffect(S, R, 'songlong', { by: 0 }) && S.pl[0].fx.length === 1, 'songlong without `on`');
    const R2 = K.withSkillParams({ songlong: { params: { shields: 2 } } }), U = mk([['songlong', 'kimdan'], ['kimdan', 'sucdia']]);
    K.placeEffect(U, R2, 'songlong', { by: 0, on: null }); eq(U.pl[0].fx.length, 2, 'params.shields still applies'); }

  // Q2 / S1-a: share(base, rate, unit)
  eq([K.share(130, 0.05), K.share(130, 0.05, 1), K.share(2000, 0.05), K.share(3000, 0.05)], [7, 7, 100, 150], 'unit 1 (default) is the S1 rounding');
  eq([K.share(130, 0.05, 10), K.share(40, 0.05, 10), K.share(60, 0.05, 10), K.share(2000, 0.1, 10), K.share(1850, 0.2, 10)], [10, 0, 0, 200, 370], 'unit 10: a multiple of 10, small amounts round to 0');
  { let diff = 0; for (let b = 0; b <= 4000; b += 7) for (const r of [0.05, 0.1, 0.2, 0.3, 0.5, 0.35]) { const v = b * r; if (K.share(b, r, 10) !== Math.round(v / 10) * 10) diff++; if (K.share(b, r) !== Math.round(v)) diff++; }
    eq(diff, 0, 'same as the engine r10 = Math.round(v / 10) * 10 and as Math.round for the default unit'); }
  ok(K.share(130, 0.05, 5) === 5 && K.share(130, 0.05, 100) === 0, 'any positive unit');
  for (const u of [0, -10, NaN, Infinity, '10', null]) throws(() => K.share(100, 0.1, u), `share rejects unit ${String(u)}`, /unit/);

  // S1-b: mark jailExit (max 1, no behaviour)
  { ok(K.MARKS.jailExit && K.MARKS.jailExit.max === 1, 'MARKS.jailExit max 1');
    const S = mk([['nguctrung', 'kimdan'], null]);
    ok(K.addMark(S, 0, { id: 'jailExit' }) && !K.addMark(S, 0, { id: 'jailExit' }) && K.hasMark(S, 0, 'jailExit'), 'placed once, a second one is refused');
    K.tickTurnStart(S, 0, { round: 3 }); K.tickLap(S, 0, 1); ok(K.hasMark(S, 0, 'jailExit'), 'no tick removes it (the engine consumes it at the first dice move)');
    ok(!K.isLocked(S, 0) && !K.isInvisible(S, 0) && !K.isSealed(S, 0) && K.consumeMark(S, 0, 'jailExit') && !K.hasMark(S, 0, 'jailExit'), 'it changes no other state; consumed once');
    eq(clone(S), S, 'JSON round trip'); }

  // S1-c: removeSquareEffect / clearSeat
  { const S = mk([['diavong', 'cuucung'], ['diavong', 'cuucung'], ['kimdan', 'sucdia']]);
    K.placeEffect(S, R, 'diavong', { by: 0, square: 3 }); K.placeEffect(S, R, 'cuucung', { by: 0, square: 3 }); K.placeEffect(S, R, 'diavong', { by: 1, square: 5 }); K.placeEffect(S, R, 'cuucung', { by: 0, square: 9 });
    eq(K.removeSquareEffect(S, 3), { trap: { owner: 0, until: 1 }, ward: { owner: 0 } }, 'removes the trap and the ward of the square and returns them');
    ok(K.trapAt(S, 3) === null && K.wardAt(S, 3) === null && K.trapAt(S, 5) !== null && K.wardAt(S, 9) !== null, 'other squares untouched');
    eq(K.removeSquareEffect(S, 3), { trap: null, ward: null }, 'a square with neither is fine');
    eq(K.removeSquareEffect(S, 5), { trap: { owner: 1, until: 1 }, ward: null }, 'only a trap');
    for (const bad of [-1, 1.5, '3', NaN, undefined]) throws(() => K.removeSquareEffect(S, bad), 'bad square ' + String(bad), /square/);
    K.addMark(S, 0, { id: 'shield' }); K.spend(S, R, 0, 'diavong', { window: 'roll' }); K.record(S, K.metricEvent('diavong', 0, 'use', 1));
    const st = JSON.stringify([S.pl, S.stats]);
    eq(K.clearSeat(S, 0), { traps: [], wards: [9] }, 'clearSeat drops what the seat owns (here the ward on 9; the trap on 3 is gone already)');
    K.placeEffect(S, R, 'diavong', { by: 0, square: 11 }); K.placeEffect(S, R, 'cuucung', { by: 0, square: 2 }); K.placeEffect(S, R, 'diavong', { by: 1, square: 4 });
    eq(K.clearSeat(S, 0), { traps: [11], wards: [2] }, 'both tables, ascending squares');
    ok(K.trapAt(S, 4) !== null && K.trapAt(S, 4).owner === 1, 'another seat\'s trap stays');
    eq(JSON.stringify([S.pl, S.stats]), st, 'the seat\'s state (picks, uses, marks) and the metric stats stay');
    eq(K.clearSeat(S, 0), { traps: [], wards: [] }, 'nothing left to clear'); eq(K.clearSeat(S, 17), { traps: [], wards: [] }, 'a seat without state: no throw'); }

  // S1-e: newState for every seat of the game (picks of length NS, null entries); helpers do not throw for a seat without state
  { const S = K.newState(R, { mode: 'team', v0: 3000, picks: [['kimdan', 'sucdia'], null, ['tamlinh', 'songlong'], undefined, null, null], round: 1 });
    eq([S.pl.length, S.pl.map(p => p.ids.length)], [6, [2, 0, 2, 0, 0, 0]], 'one state per seat, null / undefined = no skills');
    for (const s of [1, 3, 5]) { ok(!K.canUse(S, R, s, 'kimdan') && K.why(S, R, s, 'kimdan') === 'not-picked' && !K.hasMark(S, s, 'shield') && !K.isLocked(S, s) && !K.isInvisible(S, s) && !K.isSealed(S, s), `seat ${s} without picks: every reader answers`);
      eq(K.tickTurnStart(S, s), { frozen: false, expired: [] }, `seat ${s}: turn start`); eq(K.tickLap(S, s, 1), { seal: false, traps: [], wards: [] }, `seat ${s}: lap`);
      ok(K.addMark(S, s, { id: 'shield' }) && K.consumeMark(S, s, 'shield') && !K.consumeMark(S, s, 'shield'), `seat ${s}: marks can be added and consumed`); }
    const sparse = new Array(4); sparse[0] = ['kimdan', 'sucdia']; const SP = K.newState(R, { mode: 'solo', v0: 2000, picks: sparse });
    eq([SP.pl.length, SP.pl.every(p => p && Array.isArray(p.fx))], [4, true], 'a hole in picks is a seat without skills, not a missing seat');
    throws(() => K.newState(R, { mode: 'solo', v0: 2000, picks: 'kimdan' }), 'picks must be an array', /picks/);
    // a seat outside picks has no state: readers answer "nothing", writers that need a state still throw
    for (const bad of [6, 9, -1, 1.5, NaN, undefined, null, 'length', 'constructor']) {
      const w = String(bad);
      ok(!K.hasMark(S, bad, 'shield') && !K.isLocked(S, bad) && !K.isInvisible(S, bad) && !K.isSealed(S, bad) && K.consumeMark(S, bad, 'shield') === null && K.removeMarks(S, bad, 'shield') === 0, `seat ${w}: readers do not throw`);
      eq(K.tickTurnStart(S, bad, { round: 1 }), { frozen: false, expired: [] }, `seat ${w}: tickTurnStart`); eq(K.tickLap(S, bad, 3), { seal: false, traps: [], wards: [] }, `seat ${w}: tickLap`);
      eq(K.why(S, R, bad, 'kimdan'), 'not-picked', `seat ${w}: why`); ok(!K.canUse(S, R, bad, 'kimdan'), `seat ${w}: canUse`);
      throws(() => K.addMark(S, bad, { id: 'shield' }), `seat ${w}: addMark throws`, /no skill state/); throws(() => K.usesLeft(S, R, bad, 'kimdan'), `seat ${w}: usesLeft throws`, /no skill state/);
      throws(() => K.placeEffect(S, R, 'cankhon', { by: bad }), `seat ${w}: placeEffect throws`, /no skill state/);
    }
    K.tickTurnStart(S, 9, { round: 2 }); eq(S.round, 2, 'a seat without state still advances the table round'); }

  // S1-f: nhatban is limited per colour group: no group = a caller bug (throws), after the cheaper checks
  { const S = mk([['nhatban', 'kimdan'], ['kimdan', 'sucdia']], { round: 1 });
    for (const [f, name] of [[() => K.usesLeft(S, R, 0, 'nhatban'), 'usesLeft'], [() => K.canUse(S, R, 0, 'nhatban'), 'canUse'], [() => K.why(S, R, 0, 'nhatban'), 'why'], [() => K.spend(S, R, 0, 'nhatban'), 'spend']])
      throws(f, `${name} for nhatban without a group throws`, /pass \{ group \}/);
    ok(S.pl[0].used.nhatban === undefined, 'and counts nothing');
    eq(K.why(S, R, 1, 'nhatban'), 'not-picked', 'a seat that did not pick it is answered first');
    eq(K.why(S, R, 0, 'nhatban', { window: 'roll' }), 'window', 'a wrong window is answered first (nhatban has no window)');
    K.addMark(S, 0, { id: 'seal', untilRound: 9 }); eq(K.why(S, R, 0, 'nhatban'), 'sealed', 'a sealed seat is answered first');
    K.removeMarks(S, 0, 'seal');
    ok(K.canUse(S, R, 0, 'nhatban', { group: 0 }) && K.usesLeft(S, R, 0, 'nhatban', { group: 7 }) === 3, 'with a group (0 is a group) it works');
    ok(K.spend(S, R, 0, 'nhatban', { group: 0 }) && K.usesLeft(S, R, 0, 'nhatban', { group: 0 }) === 2 && K.canUse(S, R, 0, 'nhatban', { group: 1 }), 'counted per group');
    // P5 groupNote: the per-group table also keeps the level reached ('l<g>') and the partial flag ('p<g>') beside the paid completions, and none of them count as uses
    eq([K.groupNote(S, 0, 'nhatban', 'l2'), K.groupNote(S, 0, 'nhatban', 'p2')], [0, 0], 'groupNote: nothing noted is 0');
    K.groupNote(S, 0, 'nhatban', 'l2', 2); K.groupNote(S, 0, 'nhatban', 'p2', 1);
    eq([K.groupNote(S, 0, 'nhatban', 'l2'), K.groupNote(S, 0, 'nhatban', 'p2'), K.usesLeft(S, R, 0, 'nhatban', { group: 2 }), K.groupNote(S, 0, 'nhatban', '0')], [2, 1, 3, 1], 'groupNote: written, read back, no use spent'); }
}

// ── 14. loads as a plain browser script (no module) ──
{
  const sb = {}; sb.self = sb;
  vm.runInNewContext(fs.readFileSync(SRC, 'utf8'), sb);
  ok(sb.TycoonSkills && sb.TycoonSkills.REGISTRY.ids.length === 27 && typeof sb.TycoonSkills.resolveTargeted === 'function', 'TycoonSkills global in a browser-like context');
  ok(!/Math\.random|Date\.now|new Date|require\(/.test(fs.readFileSync(SRC, 'utf8').replace(/\/\/.*$/gm, '')), 'no randomness, clock or require in the module code');
}

// ── 14b. ctx.live: an entry the engine calls stale does not count as "already there" (S1 changes and removes nothing because of it) ──
{
  const S = K.newState(R, { mode: 'solo', v0: 3000, picks: [['diavong', 'cuucung'], null] });
  K.placeEffect(S, R, 'diavong', { by: 0, square: 7 });
  const before = JSON.stringify(S);
  eq([K.why(S, R, 0, 'diavong', { window: 'roll', square: 7 }), K.why(S, R, 0, 'diavong', { window: 'roll', square: 7, live: () => true }), K.why(S, R, 0, 'cuucung', { window: 'roll', square: 7, live: () => false })], ['marked', 'marked', null], 'live: an entry counts only when live says so');
  eq(K.why(S, R, 0, 'diavong', { window: 'roll', square: 7, live: () => false }), null, 'live false: not "marked" any more');
  let seen = null; K.why(S, R, 0, 'diavong', { window: 'roll', square: 7, live: (e, sq) => { seen = [e, sq]; return true; } });
  eq(seen, [{ owner: 0, until: 1 }, 7], 'live gets the entry and the square');
  ok(JSON.stringify(S) === before, 'why with live changes nothing');
  ok(!K.placeEffect(S, R, 'diavong', { by: 0, square: 7 }), 'placeEffect itself still refuses a second entry on the square (the engine removes a stale one first)');
}

// ── 15. turn-count rule of freeze / lock / zen (decided 2026-12-23): freeze / lock cover the holder's next params.turns complete turns; zen: turns 1 = until the start of the next turn, N >= 2 = N complete turns, over at the start of turn N + 1 ──
{
  const R3 = K.withSkillParams({ dinhthan: { params: { turns: 3 } }, phongtoa: { params: { turns: 3 } }, bequan: { params: { turns: 3 } } });
  const fresh = (reg, turnsOfHolder) => { const S = K.newState(reg, { mode: 'solo', v0: 3000, picks: [['dinhthan', 'phongtoa'], ['bequan', 'cankhon'], null], round: 1 }); S.pl[1].turns = turnsOfHolder; return S; };
  // the OLD rule for turns = 1, written out: freeze consumed at turn c + 1; lock active exactly during turn c + 1 and gone at c + 2; zen gone at the start of turn c + 1
  for (const c of [0, 1, 4]) {
    const S = fresh(R, c);
    K.placeEffect(S, R, 'dinhthan', { by: 0, on: 1 }); K.placeEffect(S, R, 'phongtoa', { by: 0, on: 1 }); K.placeEffect(S, R, 'bequan', { by: 1 });
    eq(S.pl[1].fx.map(f => [f.id, f.turn]), [['freeze', c + 1], ['lock', c + 1], ['zen', c]], `turns = 1 (holder at turn ${c}): freeze / lock start at the next turn, the aura now`);
    ok(K.isInvisible(S, 1) && !K.isLocked(S, 1), 'turns = 1: zen up, lock not yet');
    const t1 = K.tickTurnStart(S, 1);
    eq([t1.frozen, K.isLocked(S, 1), K.isInvisible(S, 1), t1.expired.slice().sort()], [true, true, false, ['freeze', 'zen']], 'turns = 1: next turn start = frozen, locked, a zen the turn did not consume is dropped');
    const t2 = K.tickTurnStart(S, 1);
    eq([t2.frozen, K.isLocked(S, 1), t2.expired], [false, false, ['lock']], 'turns = 1: the turn after is free, the lock is gone');
  }
  // turns = 3: freeze skips 3 complete turns, lock covers 3 complete turns, zen lasts until the start of the 3rd next turn
  {
    const S = fresh(R3, 2);
    K.placeEffect(S, R3, 'dinhthan', { by: 0, on: 1 }); K.placeEffect(S, R3, 'phongtoa', { by: 0, on: 1 }); K.placeEffect(S, R3, 'bequan', { by: 1 });
    eq(S.pl[1].fx.map(f => [f.id, f.turn, f.last, f.turn === 3 ? 'first' : '']).slice(0, 2), [['freeze', 3, 5, 'first'], ['lock', 3, 5, 'first']], 'turns = 3: first affected turn and last affected turn');
    ok(!K.isLocked(S, 1) && K.isInvisible(S, 1), 'before the first affected turn: not locked, zen up');
    const seen = [];
    for (let k = 1; k <= 5; k++) { const t = K.tickTurnStart(S, 1); seen.push([t.frozen, K.isLocked(S, 1), K.isInvisible(S, 1)]); }
    eq(seen, [[true, true, true], [true, true, true], [true, true, false], [false, false, false], [false, false, false]], 'turns = 3: frozen / locked for exactly 3 turns; a zen placed at turn 2 covers turns 2 .. 4 and the safety net drops it at the start of turn 5');
    ok(S.pl[1].fx.length === 0, 'turns = 3: nothing left over');
    // the counter is spent only by turns that start: a lap in the middle does not shorten or end it
    const L = fresh(R3, 0);
    K.placeEffect(L, R3, 'dinhthan', { by: 0, on: 1 }); K.placeEffect(L, R3, 'phongtoa', { by: 0, on: 1 });
    K.tickTurnStart(L, 1); K.tickLap(L, 1, 1); // passes Start in the middle of the first affected turn
    ok(K.isLocked(L, 1) && L.pl[1].fx.length === 2, 'passing Start does not end a freeze / lock');
    eq([K.tickTurnStart(L, 1).frozen, K.isLocked(L, 1)], [true, true], 'still frozen and locked on turn 2 of 3 after a lap');
    K.tickRound(L, 3);
    eq([K.tickTurnStart(L, 1).frozen, K.isLocked(L, 1)], [true, true], 'a new table round does not end them either');
    eq([K.tickTurnStart(L, 1).frozen, K.isLocked(L, 1)], [false, false], 'turn 4 is free');
  }
  {
    const S = K.newState(R, { mode: 'solo', v0: 3000, picks: [['phongan', 'diavong'], ['cuucung', 'dinhthan'], null], round: 1 });
    K.placeEffect(S, R, 'phongan', { by: 0, on: 1 }); K.placeEffect(S, R, 'dinhthan', { by: 0, on: 1 }); K.placeEffect(S, R, 'diavong', { by: 0, square: 5 }); K.placeEffect(S, R, 'cuucung', { by: 1, square: 6 });
    const l = K.tickLap(S, 1, 1);
    eq([l.seal, K.hasMark(S, 1, 'freeze'), K.hasMark(S, 1, 'seal')], [true, true, false], 'a lap ends the seal but not the freeze');
    eq(l.wards, [], 'the owner\'s ward does not end at its lap'); ok(S.traps[5], 'another seat\'s trap is not ended by my lap');
  }
  // a mark placed on the last turn of a round: counted from the holder's next turn, in the next round
  {
    const S = K.newState(R3, { mode: 'solo', v0: 3000, picks: [['dinhthan', 'phongtoa'], null, null], round: 1 });
    S.pl[0].turns = 1; S.pl[1].turns = 1; S.pl[2].turns = 1; // everybody played round 1; seat 2 is the last of it and freezes seat 0 (the first of round 2)
    S.pl[2].ids = ['dinhthan', 'phongtoa'];
    K.placeEffect(S, R3, 'dinhthan', { by: 2, on: 0 });
    K.tickRound(S, 2);
    const seen = [K.tickTurnStart(S, 0).frozen, K.tickTurnStart(S, 0).frozen, K.tickTurnStart(S, 0).frozen, K.tickTurnStart(S, 0).frozen];
    eq(seen, [true, true, true, false], 'a freeze placed on the last turn of a round covers the next 3 turns of the first seat of the next round');
  }
  // zen (Tàng Hình) in detail: invisible during the turn it is placed in and the next N - 1 turns of the holder; endTurn consumes it after the last of them; a lap or a new round does not end it
  for (const N of [1, 2, 3]) {
    const RN = K.withSkillParams({ bequan: { params: { turns: N } } });
    for (const c of [0, 3]) {
      const S = K.newState(RN, { mode: 'solo', v0: 3000, picks: [null, ['bequan', 'cankhon'], null], round: 1 }); S.pl[1].turns = c;
      K.placeEffect(S, RN, 'bequan', { by: 1 });
      eq(S.pl[1].fx.map(f => [f.turn, f.last]), [[c, c + N - 1]], `zen turns = ${N} (holder at turn ${c}): covers turns ${c} .. ${c + N - 1}`);
      const seen = [];
      for (let k = 0; k < N + 2; k++) { if (k > 0) K.tickTurnStart(S, 1); seen.push(K.isInvisible(S, 1)); const ended = K.endTurn(S, 1); seen.push(ended); }
      eq(seen, [].concat(...Array.from({ length: N + 2 }, (_, k) => [k < N, k === N - 1])), `zen turns = ${N}: invisible in each of the ${N} turns, consumed by the end of the last`);
    }
    const S = K.newState(RN, { mode: 'solo', v0: 3000, picks: [null, null, ['bequan', 'cankhon']], round: 1 });
    S.pl[0].turns = 1; S.pl[1].turns = 1; S.pl[2].turns = 1;
    K.placeEffect(S, RN, 'bequan', { by: 2 });
    K.tickLap(S, 2, 1); K.tickRound(S, 2);
    ok(K.isInvisible(S, 2), `zen turns = ${N}: a lap and a new round do not end it`);
    // a mark of the retired Bế Quan (no `last`) is inert and goes at the next turn start
    const O = K.newState(RN, { mode: 'solo', v0: 3000, picks: [null, ['bequan', 'cankhon'], null], round: 1 }); K.addMark(O, 1, { id: 'zen', by: 1, turn: 1 });
    ok(!K.isInvisible(O, 1) && K.tickTurnStart(O, 1).expired.includes('zen') && !K.hasMark(O, 1, 'zen'), `zen turns = ${N}: an old-format zen does nothing and is dropped`);
  }
  // marks without `last` (written by hand) cover just their `turn`
  {
    const S = fresh(R, 0);
    K.addMark(S, 1, { id: 'lock', by: 0, turn: 2 }); K.addMark(S, 1, { id: 'freeze', by: 0, turn: 2 });
    eq([K.tickTurnStart(S, 1).frozen, K.isLocked(S, 1)], [false, false], 'hand-written marks: turn 1 is before them');
    eq([K.tickTurnStart(S, 1).frozen, K.isLocked(S, 1)], [true, true], 'hand-written marks: turn 2 is their turn');
    eq([K.tickTurnStart(S, 1).frozen, K.isLocked(S, 1)], [false, false], 'hand-written marks: gone after');
  }
}

Math.random = realRandom;
console.log(bad ? `${bad} FAILED of ${checks} checks` : `ALL OK (${checks} checks)`);
process.exit(bad ? 1 : 0);
