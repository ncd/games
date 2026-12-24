// Mutation test of the skill simulation checker (roadmap B0): REAL engine mutations, applied to a temporary copy of the engine source (tycoon-hex/engine.js or
// tycoon-skills/skills.js), played with `node balance/skillsim.js` in that copy. For each mutation the table says whether the checker reported a violation (CAUGHT),
// found nothing (MISSED) or the mutation anchor no longer exists in the source (ANCHOR). The test fails when a mutation that is expected to be caught is not, or an
// anchor is gone. Mutations expected to be missed are the two lock mutations: a lock is enforced twice (lockedSeat and lockBlocks), and lockBlocks is also guarded by
// the legal actions, so removing one guard changes nothing observable; they stay listed so the table is honest.
// Slow (about a minute): not part of the CI-size test. usage: node tests/balance_skillsim_mut.js [name ...]     SKILLSIM_MUT_GAMES=n (default 200)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const E = 'tycoon-hex/engine.js', K = 'tycoon-skills/skills.js';
// [name, file, from, to, expected, games?]: expected = true: must be caught; false: known to be invisible; games = a bigger sample for the rare events (a later completion of a group is about 1 game in 200)
const M = [
  ['limit-unenforced', K, "case 'recharge': return n - ((P.rc && P.rc[id] && P.rc[id].q.length) || 0);", "case 'recharge': return n;", true],
  ['use-not-counted', K, "P.used[id] = (P.used[id] || 0) + k;", "P.used[id] = (P.used[id] || 0);", true],
  ['lap-not-counted', K, "if (d.limit.per === 'lap') { const r = P.lapUsed[id]; P.lapUsed[id] = { lap: P.laps, n: r && r.lap === P.laps ? r.n + 1 : 1 }; }", "", true, 1500], // two card bonuses in one lap are about 1 game in 200 (P5: a different 200 games hit none)
  ['group-not-counted', K, "if (d.limit.per === 'group') { const g = P.groups[id] || (P.groups[id] = {}), k = String(ctx.group); g[k] = (g[k] || 0) + 1; }", "", true, 1500, [[K, "uses: I(3, 1, 9), rate: F(0.2", "uses: I(1, 1, 9), rate: F(0.2"]]], // uses 1: the second completion of a group must be refused (with the default 3 it takes four completions)
  ['hoathach-always-ready', K, "case 'recharge': return n - ((P.rc && P.rc[id] && P.rc[id].q.length) || 0);", "case 'recharge': return id === 'hoathach' ? 1 : n - ((P.rc && P.rc[id] && P.rc[id].q.length) || 0);", true],
  // recharge cadence (P1): the clock and the steps
  ['recharge-early', K, "e.q = e.q.filter(c => c.due > S.round);", "e.q = e.q.filter(c => c.due > S.round + 1);", true],
  ['recharge-never', K, "e.q = e.q.filter(c => c.due > S.round);", "e.q = e.q.filter(c => true);", true],
  ['recharge-late-rule-ignored', K, "const rechargeWait = (e, round) => (round >= e.from ? e.late : e.every);", "const rechargeWait = (e, round) => e.every;", true],
  ['recharge-clock-restarts', K, "for (let i = 0; i < k; i++) e.q.push({ at: S.round, due: S.round + rechargeWait(e, S.round) });", "for (let i = 0; i < k; i++) e.q.push({ at: S.round, due: S.round + rechargeWait(e, S.round) }); e.q.forEach(c => { c.due = S.round + rechargeWait(e, S.round); });", true],
  ['recharge-chain-from-previous', K, "for (let i = 0; i < k; i++) e.q.push({ at: S.round, due: S.round + rechargeWait(e, S.round) });", "for (let i = 0; i < k; i++) e.q.push({ at: S.round, due: (e.q.length ? e.q[e.q.length - 1].due : S.round) + rechargeWait(e, S.round) });", true],
  ['recharge-chain-from-now', K, "e.q = e.q.filter(c => c.due > S.round);", "e.q = e.q.filter(c => c.due > S.round); if (e.q.length && e.q.length < before) e.q[0].due = S.round + rechargeWait(e, S.round);", true],
  ['recharge-step-for-out-seat', E, "if (!G.pl[r.seat] || G.pl[r.seat].out) continue;", "", true],
  ['recharge-step-missing', E, "steps.push(skillStep(r.id, r.seat, 'effect', { what: 'recharge', n: r.n }));", "", true],
  ['recharge-tele-missing', E, "tele(r.id, r.seat, 'recharge', 0);", "", true],
  ['seal-ignored', K, "if (!ctx.ignoreSeal && isSealed(S, seat)) return 'sealed';", "", true],
  ['lock-noop (lockedSeat)', E, "const lockedSeat = (G, s) => { const S = sk(G); return !!S && SK.isLocked(S, s); };", "const lockedSeat = (G, s) => false;", false],
  ['lockblocks-noop', E, "if (!S || !SK.isLocked(S, s)) return false;\n  const lk", "return false;\n  const lk", true], // caught only as `unfinished` (the games stall), never as locked-buy
  ['kimdan-refund-extra', E, "G.pl[v].cash += back; tele('kimdan'", "G.pl[v].cash += back + 10; tele('kimdan'", true],
  ['mailo-receiver-double', E, "P.cash -= amt; G.pl[c.o].cash += amt;", "P.cash -= amt; G.pl[c.o].cash += amt * 2;", true],
  ['thienhang-extra', E, "G.pl[s].cash += extra; tele('thienhang'", "G.pl[s].cash += extra * 2; tele('thienhang'", true],
  ['dongsinh-extra', E, "G.pl[m].cash -= pay; P.cash += recv;", "G.pl[m].cash -= pay; P.cash += recv + 10;", true],
  ['dongsinh-lossless', E, "G.pl[m].cash -= pay; P.cash += recv;", "G.pl[m].cash -= recv; P.cash += recv;", true],
  ['tamlinh-extra', E, "G.pl[mate].cash += part; tele('tamlinh'", "G.pl[mate].cash += part + 10; tele('tamlinh'", true],
  // ENG-2: the 'roll' window at the ticket pick must leave out the skills that replace the roll / the move (the audit reports a 'window' violation)
  ['ticket-pick-opens-replacers', E, "return !!(d && !changesDice(d)); // before the ticket pick", "return true; // before the ticket pick", true, 600],
  // ENG-4 Sốt Đất: the mark is used up by a foe's stop and by nothing else, moves with a new use, and goes with the mortgage (audits hot-kept / hot-lost / hot-state / hot-end)
  ['hot-not-consumed', E, "SK.removeWard(S, i); tele('cuucung', hot.owner, 'trigger', gain);", "tele('cuucung', hot.owner, 'trigger', gain);", true, 1500],
  ['hot-ally-consumes', E, "steps.push({ k: 'norent', s, i, o: p.owner, ally: true }); cure();", "steps.push({ k: 'norent', s, i, o: p.owner, ally: true }); cure(); if (sk(G)) SK.removeWard(sk(G), i);", true, 1500],
  ['hot-surcharge-missing', E, "(hot ? 1 + REG.byId.cuucung.params.rentUp : 1)); };", "1); };", true, 1500],
  ['hot-reaim-keeps-old', E, "if (id === 'cuucung') movedSq = SK.removeWardsOf(S, s);", "", true, 1500],
  ['hot-mortgage-keeps', E, "if (S && SK.removeWard(S, i)) steps.push(skillStep('cuucung', s, 'end', { what: 'hot', i, why: 'mortgage' }));", "", true, 1500],
  ['hoathach-extra', E, "G.pl[s].cash += amt;\n  tele('hoathach'", "G.pl[s].cash += amt + 10;\n  tele('hoathach'", true],
  ['dihinh-target-not-moved', E, "V.pos = to;\n    steps.push({ k: 'move'", "steps.push({ k: 'move'", true],
  ['dieuthu-card-dup', E, "G.pl[a.target].hold[a.opt] -= n; G.pl[s].hold[a.opt] += n;", "G.pl[s].hold[a.opt] += n;", true],
  ['sucdia-extra-step', E, "moveBy(s, a.opt, steps);", "moveBy(s, a.opt + 1, steps);", true],
  ['teammate-targetable', E, "!G.seats[t] || G.pl[t].out || !isFoe(G, s, t)", "!G.seats[t] || G.pl[t].out || t === s", true],
  ['nguctrung-anywhere', E, "return R.d[0] === R.d[1] ? null : 'double';", "return null;", true],
  // P5: the second triggers of Lộc Trời (salary) and Sưu Tầm Sinh Lời (partial / later completions)
  ['thienhang-start-extra', E, "if (extra > 0) { G.pl[s].cash += extra; tele('thienhang'", "if (extra > 0) { G.pl[s].cash += extra * 2; tele('thienhang'", true],
  ['thienhang-start-gross', E, "const extra = SK.share(salary, REG.byId.thienhang.params.startRate, 10);", "const extra = SK.share(SALARY, REG.byId.thienhang.params.startRate, 10);", true, 1500],
  ['nhatban-partial-repeats', E, "} else if (!SK.groupNote(S, s, 'nhatban', 'p' + g)) {", "} else {", true, 1500],
  ['nhatban-later-at-full-rate', E, "amt = SK.share(total, first ? p.rate : p.laterRate, 10);", "amt = SK.share(total, p.rate, 10);", true, 1500],
  ['lowerlevels-off', E, "if (G.skills) lowerLevels();", "if (false) lowerLevels();", false], // invisible to the checker (a missed re-pay is not an invariant); caught by tests/tycoon_skills_p5.js (sale in a debt, then buy back), verified by hand
  ['nhatban-completion-uncounted', E, "if (!(amt > 0 && SK.spend(S, REG, s, 'nhatban', { group: g }))) amt = 0;", "if (!(amt > 0)) amt = 0;", true, 1500],
  ['mailo-no-cap', E, "const amt = Math.min(Math.max(P.cash, 0), c.toll);", "const amt = c.toll;", true],
  ['trap-never-expires', E, "const e = (kind === 'trap' ? S.traps : S.wards)[i];", "const e = (kind === 'trap' ? S.traps : S.wards)[i]; if (e) e.until = 999;", true],
  ['hoancot-sell-double', E, "invested(G, i) * REG.byId.hoancot.params.sellRate", "invested(G, i) * REG.byId.hoancot.params.sellRate * 2", true],
  ['mirror-reflects-onto-self', E, "placed = SK.placeEffect(S, REG, id, { by: s, on, square: a.i });", "placed = SK.placeEffect(S, REG, id, { by: s, on, square: a.i }); if (id === 'cankhon') SK.addMark(S, s, { id: 'mirror', by: s, turn: 0 });", false], // equivalent mutant: addMark refuses a second mirror, nothing changes
];
const GAMES = process.env.SKILLSIM_MUT_GAMES || '200';
const sel = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsim-mut-'));
for (const d of ['balance', 'tycoon-hex', 'tycoon2', 'tycoon-skills', 'tycoon-bots']) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true, filter: f => !/balance[\\/]runs/.test(f) });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'));
let bad = 0;
const rows = [];
for (const [name, file, from, to, expected, games, also] of M) {
  if (sel.length && !sel.includes(name)) continue;
  const p = path.join(tmp, file), orig = fs.readFileSync(p, 'utf8');
  if (!orig.includes(from)) { rows.push([name, 'ANCHOR', 'the mutation anchor is not in the source any more']); bad++; continue; }
  const alsoOrig = (also || []).map(([f]) => [f, fs.readFileSync(path.join(tmp, f), 'utf8')]);
  fs.writeFileSync(p, orig.replace(from, to));
  for (const [f, a, b] of also || []) { const q = path.join(tmp, f), t = fs.readFileSync(q, 'utf8'); if (!t.includes(a)) { rows.push([name, 'ANCHOR', 'the extra anchor is gone']); bad++; } fs.writeFileSync(q, t.replace(a, b)); }
  let out = '', code = 0;
  try {
    out = cp.execFileSync('node', ['balance/skillsim.js', '--boards', 'tycoon-hex', '--games', String(games || GAMES), '--seed', '1', '--legal-samples', '0', '--max-commits', '6000', '--max-ms', '5000',
      '--policies', 'builtin,random,aggressive,tactical,team'], { cwd: tmp, encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { code = e.status; out = (e.stdout || '') + (e.stderr || ''); }
  fs.writeFileSync(p, orig);
  for (const [f, t] of alsoOrig) fs.writeFileSync(path.join(tmp, f), t);
  const inv = ((/invariants: (.*)/.exec(out) || [])[1] || out.slice(0, 160).replace(/\n/g, ' ')).slice(0, 110);
  const caught = code === 1 && /invariants: /.test(out) && !/all held/.test(out);
  rows.push([name, caught ? 'CAUGHT' : 'MISSED', inv]);
  if (expected && !caught) { bad++; console.log('FAIL mutation not caught: ' + name); }
  if (!expected && caught) console.log('note: ' + name + ' is now caught (update the expectation)');
}
fs.rmSync(tmp, { recursive: true, force: true });
for (const r of rows) console.log(r[0].padEnd(28), r[1].padEnd(7), r[2]);
const n = rows.filter(r => r[1] === 'CAUGHT').length;
console.log(`${n} of ${rows.length} engine mutations caught by the checker (${GAMES} games each, tycoon-hex); the rest are listed as MISSED`);
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
