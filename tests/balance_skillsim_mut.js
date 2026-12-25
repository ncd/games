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
  ['lock-noop (lockedSeat)', E, "const lockedSeat = (G, s) => { const S = sk(G); return !!S && !invisNow(G, s) && SK.isLocked(S, s); };", "const lockedSeat = (G, s) => false;", false],
  ['lockblocks-noop', E, "if (!S || !SK.isLocked(S, s)) return false;\n  const lk", "return false;\n  const lk", true], // caught only as `unfinished` (the games stall), never as locked-buy
  ['kimdan-refund-extra', E, "G.pl[v].cash += back; tele('kimdan'", "G.pl[v].cash += back + 10; tele('kimdan'", true],
  ['mailo-receiver-double', E, "P.cash -= amt; G.pl[c.o].cash += amt;", "P.cash -= amt; G.pl[c.o].cash += amt * 2;", true],
  ['thienhang-extra', E, "G.pl[s].cash += extra; tele('thienhang'", "G.pl[s].cash += extra * 2; tele('thienhang'", true],
  ['dongsinh-extra', E, "G.pl[m].cash -= pay; P.cash += recv;", "G.pl[m].cash -= pay; P.cash += recv + 10;", true],
  ['dongsinh-lossless', E, "G.pl[m].cash -= pay; P.cash += recv;", "G.pl[m].cash -= recv; P.cash += recv;", true],
  ['dongsinh-back-extra', E, "G.pl[b].cash -= back.pay; P.cash += back.recv;", "G.pl[b].cash -= back.pay; P.cash += back.recv + 10;", true, 1500], // ENG-6: the reverse aid pays the holder more than passRate allows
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
  ['mailo-no-cap', E, "const amt = Math.min(Math.max(P.cash, 0), c.toll);", "const amt = c.toll;", true, 800], // a toll above the mover's cash is rare (2 hits in 200 games before ENG-3 / ENG-4, none after; the HIDDEN_SKILLS change moved the sample again): a bigger sample
  ['trap-never-expires', E, "const e = (kind === 'trap' ? S.traps : S.wards)[i];", "const e = (kind === 'trap' ? S.traps : S.wards)[i]; if (e) e.until = 999;", true],
  ['hoancot-sell-double', E, "invested(G, i) * REG.byId.hoancot.params.sellRate", "invested(G, i) * REG.byId.hoancot.params.sellRate * 2", true],
  // ENG-3 (Tàng Hình): every immunity of the move turn is a real engine mutation that the 'invisible' audit (or a mark check) must catch
  ['invisible-still-pays-rent', E, "} else if (invisNow(G, s)) {\n        // Tàng Hình (ENG-3): a foe's city is a visit", "} else if (false) {\n        // Tàng Hình (ENG-3): a foe's city is a visit", true, 400],
  ['invisible-tour-still-pays-rent', E, "if (invisNow(G, s)) invisRent(s, i, steps); else payRent(s, i, steps);", "payRent(s, i, steps);", true, 600],
  ['invisible-trap-fires', E, "  if (invisNow(G, s)) {\n    for (const q of path)", "  if (false) {\n    for (const q of path)", true, 3000],
  ['invisible-pays-toll', E, "if (inv) { invisNote(s, 'toll', steps, { i: c.q, by: c.o, amt }); continue; }", "", true, 1500],
  ['invisible-taxed', E, "if (amt > 0 && invisNow(G, s)) invisNote(s, 'tax', steps, { amt }); else if (amt > 0)", "if (amt > 0)", true, 600],
  ['invisible-island-square', E, "case 'island': if (invisNow(G, s)) invisNote(s, 'island', steps, { why: 'square' }); else toIsland(s, steps); break;", "case 'island': toIsland(s, steps); break;", true, 600],
  ['invisible-draws-card', E, "if (invisNow(G, s)) invisNote(s, 'card', steps, { why: 'square' }); else drawCard(s, steps);", "drawCard(s, steps);", true, 600],
  // ENG-8: the jail target rule (cash > exit fee) of the foe skills; the 'target' audit reads the cash from the state before the commit
  ['jail-target-ignores-cash', E, "const jailTargetOk = (G, t) => !G.pl[t].jail || G.pl[t].cash > jailFeeOf(G, t);", "const jailTargetOk = (G, t) => true;", true, 1500],
  ['jail-target-fee-off-by-one', E, "const jailTargetOk = (G, t) => !G.pl[t].jail || G.pl[t].cash > jailFeeOf(G, t);", "const jailTargetOk = (G, t) => !G.pl[t].jail || G.pl[t].cash >= jailFeeOf(G, t);", true, 3000],
  ['swap-takes-jailed-foe', E, "if (id === 'dihinh') return !G.pl[t].jail && G.pl[t].pos", "if (id === 'dihinh') return G.pl[t].pos", true, 1500],
  ['invisible-triple-doubles', E, "if (triple && !invisNow(G, s)) {", "if (triple) {", true, 1500],
  ['invisible-takeover-offered', E, "const canTakeover = (G, s, i) => takeoverOk(G, s, i) && !invisNow(G, s);", "const canTakeover = (G, s, i) => takeoverOk(G, s, i);", false], // defense in depth only: the invisible landing never reaches the takeover offer (mutant invisible-still-pays-rent brings it back and is caught); tests/tycoon_skills_invis.js checks canTakeover and doTakeover directly
  ['invisible-salary-cut-bites', E, "  if (invisNow(G, s)) return null; // Tàng Hình: the cut does not bite this turn and the mark is kept (moveBy tells it)\n", "", true, 3000],
  ['invisible-lock-bites', E, "if (invisNow(G, s)) { invisNote(s, 'lock', steps, { by, i, mode }); return false; }", "", true, 1500],
  ['invisible-lock-bites-buy', E, "return !!S && !invisNow(G, s) && SK.isLocked(S, s); };", "return !!S && SK.isLocked(S, s); };", false], // doBuy's guard only: lockBlocks still lets the offer through, nothing observable changes (like the two lock mutants above)
  ['invisible-aura-never-ends', K, "(f.last === undefined || P.turns >= f.last)", "(f.last === undefined)", true, 400],
  ['invisible-aura-on-foes-turns', E, "G.phase === 'play' && G.turn === s && !!G.seats[s] && !G.pl[s].out && SK.isInvisible(S, s)", "G.phase === 'play' && !!G.seats[s] && !G.pl[s].out && SK.isInvisible(S, s)", false], // equivalent at turns = 1 (the mark never outlives its own turn); tests/tycoon_skills_invis.js kills it with turns = 2
  // ENG-5c Hoãn Nợ (active): the deferral state (grace length, payment, interest pause, no reactivation, vanishing); these play the `debt` pick flavor (every seat holds Hoãn Nợ and a debt-flow skill) so the skill fires often
  ['hoanno-never-expires', E, "const over = S.pl[t].turns >= m.turn;", "const over = false;", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-creditor-paid-twice', E, "steps.push(skillStep('hoanno', t, 'effect', { what: 'paid', amt, creditor: m.to, how: 'auto' }));", "if (m.to >= 0) G.pl[m.to].cash += amt; steps.push(skillStep('hoanno', t, 'effect', { what: 'paid', amt, creditor: m.to, how: 'auto' }));", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-creditor-paid-at-grant', E, "tele('hoanno', s, 'use', D ? D.amt : 0);", "if (D && D.to >= 0) G.pl[D.to].cash += D.amt; tele('hoanno', s, 'use', D ? D.amt : 0);", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-due-before-its-turn', E, "const over = S.pl[t].turns >= m.turn;", "const over = S.pl[t].turns >= m.turn - 1;", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-mark-kept-when-paid', E, "      const amt = m.amt;\n      m.amt = 0;\n      charge(t, m.to, amt, m.why, steps, m.i, true);", "      const amt = m.amt;\n      charge(t, m.to, amt, m.why, steps, m.i, true);", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-paid-without-cash-check', E, "if (P.cash >= m.amt) { // paid in the grace period", "if (P.cash >= m.amt - 10) { // paid in the grace period", true, 300, undefined, ['--flavors', 'debt']], // a payment 10 short is refused by charge() into the debt step: caught as a broken stream
  ['hoanno-reactivation-while-deferring', E, "if (a.id === 'hoanno' && deferring(G, s)) return 'deferring';", "", true, 300, [[K, "{ id: 'hoanno', num: 26", "{ id: 'hoanno', num: 26"], [K, "p: { uses: I(1, 1, 9), rounds: I(2, 1, 4), ...RC } },", "p: { uses: I(3, 1, 9), rounds: I(2, 1, 4), ...RC } },"]], ['--flavors', 'debt']], // three charges, so the recharge does not hide the missing rule
  ['hoanno-interest-keeps-accruing-loan', E, "(L.pause ? L.pause.at : round) - L.from", "round - L.from", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-interest-keeps-accruing-mortgage', E, "(m.pause ? m.pause.at : round) - (m.from", "round - (m.from", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-state-survives-full-repayment', E, "if (m && !(m.amt > 0) && !interestDebts(G, v).some(x => x.pause)) {", "if (false) {", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-resume-jumps', E, "x.skew = (x.skew || 0) + Math.max(0, G.round - x.pause.at);", "x.skew = (x.skew || 0);", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-pause-never-ends', E, "if (over) endHold(t, 'time', steps);", "", true, 300, undefined, ['--flavors', 'debt']],
  ['hoanno-defers-with-cash-in-hand', E, " || G.pl[s].cash >= G.debt.amt))", "))", true, 600, undefined, ['--flavors', 'debt']], // ENG-5c fix: the debt window is open only while cash < debt (borrow, then defer = free float of the rent)
  ['hoanno-deferring-ignores-pause', E, "return !!m && (m.amt > 0 || interestDebts(G, s).some(x => x.pause));", "return !!m && m.amt > 0;", true, 300, undefined, ['--flavors', 'debt']], // reviewer's M6: the pause branch of deferring() (observable only by a new mortgage during a pause); caught by tests/tycoon_skills_hoanno.js too
  ['hoanno-defers-a-due-debt-again', E, "(G.debt.nd || G.pl[s].cash >= G.debt.amt)", "(G.pl[s].cash >= G.debt.amt)", true, 300, undefined, ['--flavors', 'debt']], // rare: needs the charge back at the due debt step and a bot that wants it; also caught by tests/tycoon_skills_hoanno.js (no second deferral)
  // ENG-7 Điều Khiển: the decide wrapper of the checker sends power 1 on every roll of a controlled seat; the `ctrl` audit reads the dice stream and the turns the server threw in (flavor ctrl: every seat holds the skill)
  ['ctrl-power-honoured', E, "if (ctrl) power = undefined;", "", true, 200, undefined, ['--flavors', 'ctrl']],
  ['ctrl-mark-never-expires', K, "if (f.thrown) f.left--;", "", true, 200, undefined, ['--flavors', 'ctrl']],
  ['ctrl-mark-never-disarmed', K, "f.armed = false; f.thrown = false;\n    if (f.left > 0)", "f.thrown = false;\n    if (f.left > 0)", true, 200, undefined, ['--flavors', 'ctrl']],
  ['ctrl-bankrupt-keeps-mark', E, "SK.removeMarks(S, s, 'ctrl'); if (steps)", "if (steps)", true, 400, undefined, ['--flavors', 'ctrl']],
  ['mirror-reflects-onto-self', E, "placed = SK.placeEffect(S, REG, id, { by: s, on, square: a.i });", "placed = SK.placeEffect(S, REG, id, { by: s, on, square: a.i }); if (id === 'cankhon') SK.addMark(S, s, { id: 'mirror', by: s, turn: 0 });", false], // equivalent mutant: addMark refuses a second mirror, nothing changes
];
const GAMES = process.env.SKILLSIM_MUT_GAMES || '200';
const sel = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillsim-mut-'));
for (const d of ['balance', 'tycoon-hex', 'tycoon2', 'tycoon-skills', 'tycoon-bots']) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true, filter: f => !/balance[\\/]runs/.test(f) });
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'));
let bad = 0;
const rows = [];
for (const [name, file, from, to, expected, games, also, extra] of M) {
  if (sel.length && !sel.includes(name)) continue;
  const p = path.join(tmp, file), orig = fs.readFileSync(p, 'utf8');
  if (!orig.includes(from)) { rows.push([name, 'ANCHOR', 'the mutation anchor is not in the source any more']); bad++; continue; }
  const alsoOrig = (also || []).map(([f]) => [f, fs.readFileSync(path.join(tmp, f), 'utf8')]);
  fs.writeFileSync(p, orig.replace(from, to));
  for (const [f, a, b] of also || []) { const q = path.join(tmp, f), t = fs.readFileSync(q, 'utf8'); if (!t.includes(a)) { rows.push([name, 'ANCHOR', 'the extra anchor is gone']); bad++; } fs.writeFileSync(q, t.replace(a, b)); }
  let out = '', code = 0;
  try {
    out = cp.execFileSync('node', ['balance/skillsim.js', '--boards', 'tycoon-hex', '--games', String(games || GAMES), '--seed', '1', '--legal-samples', '0', '--max-commits', '6000', '--max-ms', '5000',
      '--policies', 'builtin,random,aggressive,tactical,team', ...(extra || [])], { cwd: tmp, encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] });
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
