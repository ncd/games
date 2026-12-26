// Lab runner and the controller option plays(G, s) (follow-up of B0 / B1): with the optional skills on, a seat whose policy has no decide function (builtin / default)
// is not decided, so it uses the built-in skill rules even at a table with bots; every seat with a decide policy stays decided.
// Checks: mixed table builtin vs random has builtin seats that use skills; skills off, all-builtin, plain and all-decided tables keep the hashes they had before the change
// (constants recorded from the commit before it); the result does not depend on the worker count; resume of a mixed skills-on run, refusal of a run of the old behaviour.
// usage: node tests/balance_plays.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { simulate } = require('../balance/simulate.js');
const Policies = require('../balance/policies.js');
const Sim = require('../balance/skillsim.js');
let bad = 0, checks = 0;
const fail = m => { bad++; if (bad <= 40) console.log('FAIL', m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// per-game hashes (tycoon2:hex, 4 players, seed 4, 6 games) recorded with the code before plays(G, s) was set per seat.
// Q1 (BANKER_RATE 0.05 -> 0.025): game 4 of every set has a banker seat, so only its hash (5th entry) was re-recorded; the other five games are unchanged.
// P1 (skill recharge cadence, Hóa Thạch 12%): the two skills-ON sets that really play skills (onAllBuiltin, onAllDecided) were re-recorded; every skills-OFF set and the mixed set stay as recorded.
// P1b (Đổi Vận on the recharge kind 6 / 3): onAllBuiltin games 1 and 6 and onAllDecided games 1, 4 and 6 (the games where thoikhong is used) were re-recorded; the other hashes are unchanged.
// 2026-12-26 (Cướp Đường hidden): the random pick pool lost one skill, so every random pick changed: the skills-ON sets (onAllBuiltin, onAllDecided) were re-recorded; skills-OFF sets and the mixed set are unchanged.
// P5 (Lộc Trời on the salary, Sưu Tầm Sinh Lời partial / later rewards, Ngục Trung on any double): onAllBuiltin games 1, 2, 3 and 6 and onAllDecided games 1, 2 and 6 were re-recorded; every skills-OFF set and the mixed set stay as recorded.
// Step fields (engine step-stream additions: ward `void` / `gain`, frozen `left`, thienhang `base` / `bonus` / `src`, nhatban `g` / `color` / `gname`, blocked / locked steps): the step log is part of the hash, so onAllBuiltin games 1, 3, 4, 5, 6 and onAllDecided games 1, 4, 5, 6 were re-recorded; the final state of every game is identical (checked against the previous engine).
// ENG-2 (the 'roll' window is also open at the bus / flight ticket pick): onAllBuiltin games 3 and 6 and onAllDecided game 6 were re-recorded; every skills-OFF set and the mixed set stay as recorded. Checked at merge: in onAllBuiltin 3 (Tăng Giá Thuê, round 5) and 6 (Tiệt Lộ, round 21) a seat uses a skill at its bus-ticket pick; in onAllDecided 6 no skill is used there, the game diverges at the bus-ticket pick of round 20 because the decided seat now chooses among more legal actions (another bus square is drawn).
// ENG-4 (Sốt Đất replaces Miễn Trả Giá: new rule, new bot choice, new step stream): onAllBuiltin game 3 and onAllDecided game 3 were re-recorded (the games where a seat holds and uses the skill); every skills-OFF set, the mixed set and the other games stay as recorded.
// ENG-3 (Tàng Hình: the player moves as usual and is immune to everything on the road and at the destination): onAllBuiltin game 3 and onAllDecided game 3 were re-recorded (game 3 holds Bế Quan / Tàng Hình and uses it 3 times; re-recorded again the same day: the Cơ Hội square gives no card to an invisible seat); every skills-OFF set and the mixed set stay as recorded.
// ENG-4 + ENG-3 merged (2026-12-24): both units re-recorded game 3 of onAllBuiltin and onAllDecided on their own (it holds Sốt Đất and Tàng Hình), so the merged engine gives a third value for those two games (neither unit's own); they were re-recorded once more at the merge. The other ten skills-ON hashes and every skills-OFF hash are what both units had.
// ENG-5 (Hoãn Nợ, skill 26): the random picks of a skills-ON game are shuffled over a pool of 22 (Solo) / 26 (Team) ids instead of 21 / 25, so EVERY skills-ON game gets other picks: onAllBuiltin and onAllDecided (all six games of each) were re-recorded; every skills-OFF set and the mixed set stay as recorded. Checked: 48 seeded games on the three boards with PINNED picks (no Hoãn Nợ) have identical hashes on the commit before ENG-5 and now, so the engine changed nothing for a seat that does not hold the skill.
// ENG-5 merged after ENG-4 + ENG-3 (2026-12-24): all twelve skills-ON hashes change because of the bigger pick pool (ENG-5's reason above). Nine of them are the values ENG-5 recorded alone; onAllBuiltin 6 and onAllDecided 1 and 6 differ from them: ENG-5 was recorded on an engine without ENG-3 / ENG-4, whose new rules (Tàng Hình, Sốt Đất) play in the merged one (the three games were not opened one by one). Skills-OFF sets unchanged.
// HIDDEN_SKILLS (2026-12-24, Đóng Băng hidden; merged after ENG-5, so the numbers are those of the merged tree, not the unit's own): the random draw takes 2 of a pool of 21 Solo / 25 Team (22 / 26 with Hoãn Nợ, minus the hidden one) with the same shuffle, so every skills-ON set that draws picks (onAllBuiltin, onAllDecided) was re-recorded; skills-OFF sets and the mixed set stay as recorded.
// ENG-5c (Hoãn Nợ becomes active, 2026-12-24): the built-in computer now activates it (debt step, or right after borrowing), so one all-builtin skills-ON game (game 3 of onAllBuiltin and of the no-policy run) plays differently: 539223277ebe8ce6 -> f5b40ddc263e46bb. The other eleven skills-ON hashes and every skills-OFF hash are unchanged.
// UI-TH (2026-12-25, engine one-liner: an invisible stop on another player's tour no longer counts a visit): onAllDecided game 3 was re-recorded at the merge (the game that uses Tàng Hình; checked: with the one line reverted all 33 checks pass with the old hash). The developer had not run this test.
// ENG-7 (Điều Khiển, skill 27): the random picks of a skills-ON game are shuffled over a pool of 22 (Solo) / 26 (Team) ids instead of 21 / 25 (the same mechanism as ENG-5 and HIDDEN_SKILLS), so every skills-ON game that draws its picks gets other picks: onAllBuiltin and onAllDecided (all six games of each) were re-recorded; every skills-OFF set and the mixed set (onMixedBuiltinRandom) stay as recorded (checked: they pass with the old values).
// camp1 wave 1 (2026-12-25, values only): Phượng Hoàng x2 -> x1.5 changes games 3 and 4 of every set (the games with a phoenix seat, skills OFF too); the skill numbers change all six games of onAllBuiltin and onAllDecided
// (mailo 2, 3, 5, 6; thoikhong 6; diavong 2, and 5 in onAllBuiltin; dieukhien 4; phongan 1, 5; thienco none). Checked: with the old values given as overrides every old hash comes back.
const BEFORE = {
  offMixed: '7806643be80b447a,98b0d9c77fea3bbd,594457e6be1542eb,57a3416349efbc8a,775714e9295abef2,d69c850f2245f313',
  offAllBuiltin: '5f6e5ce04045b3c4,1a56c2ec5e167f86,be05bcfb70ee6825,1462c5a632752233,5670f28b1d0f47b5,34efad2c6fb07001',
  onAllBuiltin: '1ecdefd01f1e580e,9efd28d661f082f3,958e2d7acbea8d23,00179bb700c7a16b,e66581a70ebf4b85,174c26ee1ad1225e',
  onMixedBuiltinRandom: '817546601bbbbd19,bc9bf99408ef5b60,2220ee37062d2a9f,0191d4f8abe78133,3bfc2a2da26560e4,f35ac4e9c0716434',
  onAllDecided: '9d6acce8ff4757b5,982e4ed8404966a3,2ab003a3e4d3c21d,038f79084bf8ec4b,0248ebfbd847be41,78019c1f8016b9ee',
};
const ON = { mortOn: true, aucOn: true, loanOn: true, skills: true };
const OLD_COMMIT = '4108799668660a23e6cff08b91e1e1a4fe524ca8'; // the last commit without plays(G, s) per seat (BEFORE was recorded from it)

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plays-'));
  const run = (o, id) => simulate(Object.assign({ out: tmp, runId: id, games: 6, seed: 4, workers: 0, board: 'tycoon2:hex', players: 4 }, o));
  const hashes = r => r.records.map(x => x.hash).join(',');
  try {
    // ═══ 1. policy registry: usesSkills and plays ═══
    ok(Policies.usesSkills('strategic') === true, 'strategic uses skills since V5a');
    for (const n of ['builtin', 'default', 'random', 'aggressive', 'conservative', 'investor', 'tactical', 'team']) ok(Policies.usesSkills(n) === true, `${n} uses skills`);
    const T = Sim.engineOf('tycoon2:hex');
    ok(Policies.makePlays(T, ['builtin', 'builtin']) === null && Policies.makePlays(T, ['random', 'strategic']) === null, 'one kind of table: no plays (controller default)');
    const pl = Policies.makePlays(T, ['builtin', 'random', 'default', 'strategic']);
    eq([0, 1, 2, 3].map(s => pl(null, s)), [false, true, false, true], 'plays: false for builtin / default seats, true for a seat with a decide function');
    ok(Policies.mixesBuiltin(T, { base: 'builtin', alt: 'random', alts: 1 }) && Policies.mixesBuiltin(T, { base: 'strategic', alt: 'default', alts: 1 }) && !Policies.mixesBuiltin(T, { base: 'random', alt: 'strategic', alts: 1 }) && !Policies.mixesBuiltin(T, { base: 'builtin' }), 'mixesBuiltin');
    // one predicate: a policy whose make() returns null is "not decided" for both the hash (mixesBuiltin) and the behaviour (makePlays)
    Policies.register('nulltest', { make: () => null });
    ok(Policies.mixesBuiltin(T, { base: 'nulltest', alt: 'random', alts: 1 }) && !Policies.mixesBuiltin(T, { base: 'nulltest', alt: 'builtin', alts: 1 }), 'a policy whose make() returns null counts as builtin in mixesBuiltin');
    eq([0, 1].map(s => Policies.makePlays(T, ['nulltest', 'random'])(null, s)), [false, true], 'a policy whose make() returns null is not decided in makePlays');
    ok(Policies.makePlays(T, ['nulltest', 'builtin']) === null, 'two undecided policies: no plays');

    // ═══ 2. unchanged behaviour ═══
    eq(hashes(await run({ policy: { base: 'builtin', alt: 'random', alts: 2 } }, 'off-mixed')), BEFORE.offMixed, 'skills off, mixed table: same games as before');
    eq(hashes(await run({ policy: { base: 'builtin' } }, 'off-all')), BEFORE.offAllBuiltin, 'skills off, all builtin: same games as before');
    eq(hashes(await run({}, 'off-plain')), BEFORE.offAllBuiltin, 'no policy: same games as before');
    eq(hashes(await run({ opts: ON, policy: { base: 'builtin' } }, 'on-all')), BEFORE.onAllBuiltin, 'skills on, all builtin: same games as before');
    eq(hashes(await run({ opts: ON }, 'on-plain')), BEFORE.onAllBuiltin, 'skills on, no policy: same games as before');
    eq(hashes(await run({ opts: ON, policy: { base: 'random', alt: 'aggressive', alts: 2 } }, 'on-decided')), BEFORE.onAllDecided, 'skills on, every seat decided: same games as before');
    const m0 = (await run({}, 'off-plain')).manifest, mAll = (await run({ opts: ON, policy: { base: 'builtin' } }, 'on-all')).manifest;
    ok(m0.playsPerSeat === undefined && mAll.playsPerSeat === undefined, 'manifest of runs that did not change has no playsPerSeat');

    // ═══ 3. mixed table builtin vs random, skills on: the builtin seats use skills ═══
    const mixed = await run({ opts: ON, policy: { base: 'builtin', alt: 'random', alts: 2 } }, 'on-mixed');
    ok(hashes(mixed) !== BEFORE.onMixedBuiltinRandom, 'skills on, mixed builtin / random: the games changed (builtin seats play skills now)');
    ok(mixed.manifest.playsPerSeat === true, 'manifest records playsPerSeat for the mixed skills-on run');
    const uses = { builtin: 0, random: 0 }, seats = { builtin: 0, random: 0 };
    for (const r of mixed.records) r.policies.forEach((sp, s) => {
      if (!sp) return;
      seats[sp]++; for (const id of Object.keys((r.skills.stats[s]) || {})) uses[sp] += (r.skills.stats[s][id].use || { n: 0 }).n;
    });
    ok(uses.builtin > 0, `builtin seats of a mixed table use skills (${uses.builtin} uses on ${seats.builtin} seats)`);
    ok(uses.random > 0, 'random seats of the mixed table use skills');
    ok(mixed.records.every(r => r.phase === 'over' && r.refused === 0), 'mixed games finish and nothing is refused');
    // the strategic bot with `skills` off never uses skills (V5a: on by default); a builtin seat next to it does now
    const st = await run({ opts: ON, games: 3, policy: { base: 'builtin', alt: 'strategic:{"skills":false}', alts: 1 } }, 'on-strategic');
    let su = 0, ss = 0; for (const r of st.records) r.policies.forEach((sp, s) => { if (sp === 'strategic') for (const v of Object.values(r.skills.stats[s] || {})) ss += (v.use || { n: 0 }).n; else if (sp) for (const v of Object.values(r.skills.stats[s] || {})) su += (v.use || { n: 0 }).n; });
    ok(ss === 0 && su > 0, `builtin seat beside strategic uses skills (${su}), strategic does not (${ss})`);

    // ═══ 4. the worker count does not change a game ═══
    const w2 = await run({ opts: ON, policy: { base: 'builtin', alt: 'random', alts: 2 }, workers: 2 }, 'on-mixed-w2');
    eq(w2.records.map(r => [r.hash, r.skills]), mixed.records.map(r => [r.hash, r.skills]), '2 workers: same games and skill stats as one thread');
    eq(w2.manifest.configHash, mixed.manifest.configHash, 'same config hash for any worker count');

    // ═══ 5. resume and refusal ═══
    const dir = path.join(tmp, 'on-mixed');
    const more = await run({ opts: ON, policy: { base: 'builtin', alt: 'random', alts: 2 }, games: 8 }, 'on-mixed');
    ok(more.session.played === 2 && more.records.length === 8 && hashes({ records: more.records.slice(0, 6) }) === hashes(mixed), 'resume plays only the missing games and keeps the finished ones');
    // a run dir of the older behaviour: written by the code of the last commit before this change (OLD_COMMIT, a fixed commit: not HEAD, which has the new code
    // once this change is merged), taken from git without touching the worktree, for the same settings
    const { execFileSync } = require('child_process'), root = path.join(__dirname, '..'), oldRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'plays-old-'));
    try {
      const tar = execFileSync('git', ['archive', OLD_COMMIT, 'balance', 'tycoon2', 'tycoon-hex', 'tycoon-skills', 'tycoon-bots'], { cwd: root, maxBuffer: 1 << 28 });
      execFileSync('tar', ['-x', '-C', oldRoot], { input: tar });
      fs.symlinkSync(path.join(root, 'node_modules'), path.join(oldRoot, 'node_modules'));
      const code = `const {simulate}=require(${JSON.stringify(path.join(oldRoot, 'balance/simulate.js'))});simulate({out:${JSON.stringify(tmp)},runId:'old-dir',games:6,seed:4,workers:0,board:'tycoon2:hex',players:4,opts:${JSON.stringify(ON)},policy:{base:'builtin',alt:'random',alts:2}}).then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})`;
      execFileSync(process.execPath, ['-e', code], { stdio: 'pipe' });
      let err = null; try { await run({ opts: ON, policy: { base: 'builtin', alt: 'random', alts: 2 }, games: 8 }, 'old-dir'); } catch (e) { err = e; }
      ok(err && /another engine or balance/.test(err.message) && /use another --run-id/.test(err.message), 'a real run dir of the older code is refused on resume: ' + (err && err.message));
    } finally { fs.rmSync(oldRoot, { recursive: true, force: true }); }
    // a skills-off mixed run keeps its config hash independent of plays: resume is fine
    const off = await run({ policy: { base: 'builtin', alt: 'random', alts: 2 } }, 'off-mixed');
    ok(off.session.played === 0 && off.manifest.playsPerSeat === undefined, 'skills-off mixed run resumes with nothing to play and no playsPerSeat');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(`balance_plays: ${checks} checks, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack || e); process.exit(1); });
