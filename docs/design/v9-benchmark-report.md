# V9 report: Hard bot in a Web Worker (implementation + real-Chrome benchmark)

Date: 2026-12-23. Approver: Fable 5.2 (acting for the owner), verdict **APPROVE WITH CONDITIONS** (C1 merge group A + wire `plays`; C2 commit the benchmark tooling and raw data; C3 correct this report and the roadmap line). **2026-12-24: C1, C2 and C3 are met (C1 by the skills-ON check of §7, re-run by the approver: 30 hex4 games, 3,318 decisions, 30/30 identical, 0 errors, 0 fallbacks; control without skills.js 42 errors / 42 fallbacks); V9 is complete.** The only item left is the hex6 contention debt of §6.4.

**Verdict: normal load PASS; CPU contention PARTIAL** (200 games on hex4 and square4, hex6 not measured; the owner waived the rest to save time). **Scope of the evidence: skills OFF (1,000 / 200 games) plus the skills-ON check of §7 (100 games per board, normal load).**

## 1. What V9 is

- `createController` accepts an optional `decideAsync(G, s, legal)` -> `Promise<action | null>` next to the synchronous `decide` (unchanged). `decideAsync` wins when both exist; old bots keep using `decide`.
- The Worker bot (`tycoon-bots/worker.js`, `tycoon-bots/async.js`) receives a snapshot and answers with a legal action; it never touches the page's game state. It has a timeout (400 ms in the page), error handling, and falls back to the synchronous Hard bot (`strategic.js`) on timeout / error / no Worker.
- A stale answer is dropped: it is applied only if `G`, `G.seq`, the turn, the phase, the auction state and the controller token are unchanged; `stop()` invalidates pending answers.
- Implementation commit: `d3cbd6e` (with S2-E/S2-F/S3). Review fixes (Worker loads `tycoon-skills/skills.js`, error contract `{ id, error: true }`, `.catch` in the async chain, `plays(G, s)` option) are a finished patch (group A) that is not merged yet.
- No change to engine rules, `legalActions` or gameplay; Hard's strategy is untouched (nothing was tuned to flatter the numbers).

## 2. Acceptance criteria (proposed by the approver, accepted by the owner, targets given by the owner)

| # | Criterion |
|---|---|
| 1 | Main-thread blocking p95 <= 16 ms |
| 2 | Worker response p95 <= 100 ms (normal), <= 200 ms (CPU contention) |
| 3 | No stale / invalid action committed |
| 4 | Timeout / Worker error must fall back correctly |
| 5 | Every game finishes |
| 6 | >= 1,000 games per main configuration, paired seeds and lineups, real Chrome with a real Worker, contention that affects main thread AND Worker (DevTools throttling alone does not count) |
| rule | A correctness failure makes the Worker opt-in; PARTIAL on latency keeps it default-on only if main-thread p95 is not worse than synchronous; Hard must never be tuned to flatter numbers |

## 3. Method (`tycoon-bots/bench-chrome.js`, page `tycoon-bots/bench.html`)

- Whole games are played through the page controller in real Chrome 159.0.8154.113 with a real Web Worker (`decideAsync`), against the synchronous Hard bot on the same seeds (paired). Games run on a virtual game clock (the 850 ms animation pauses are skipped); Worker round trips, timeouts and CPU are real time.
- Hardware: Apple M3 Pro, 12 logical CPUs, 36 GB RAM, macOS 27.2.1, Node v26.15.1.
- Contention: `--busy 6` CPU-bound `node -e "for(;;){}"` loops while Chrome (browser, renderer, Worker threads) runs under `taskpolicy -c utility`. The loops are stopped by PID. A fixed CPU workload is measured on the main thread and in a Worker at the start of each run (calibration) to show how much the Worker was slowed.
- **Main-thread blocking** = for each decision: the controller's own `legalActions` call + the bot call including `postMessage` + the time until a marker task queued after the engine's microtasks (apply / commit) runs. It does not include rendering or animation (virtual clock). `performance.now()` of a non-isolated page is rounded to 0.1 ms.
- Lineups: hex 4 players (hex4), square 4 players (square4), hex 6 players (hex6); all seats computer, Hard seats; **skills OFF**.

## 4. Results

### 4.1 Normal load, 1,000 games per board (all games finished in both modes)

Calibration of that run: unloaded main 98.5 ms / worker 101.7 ms; normal 99.2 / 98.9 (the machine was not idle: other test work ran at the same time, but the calibration shows no visible effect).

| Board | Decisions | Main blocking p50 / p95 / p99 (ms) | Worker response p50 / p95 / p99 (ms) | Sync decide p95 (ms) | Timeouts / errors / fallbacks / late | Refused | Stale seen | Identical to sync | Paired win diff |
|---|---|---|---|---|---|---|---|---|---|
| hex4 | 206,693 | 0 / 0.1 / 0.2 | 0.1 / 6.0 / 6.5 | 6.0 | 0 / 0 / 0 / 0 | 0 | 0 | 1000/1000 | 0 pp |
| square4 | 180,914 | 0 / 0.1 / 0.2 | 0.1 / 2.9 / 3.2 | 3.0 | 0 / 0 / 0 / 0 | 0 | 0 | 1000/1000 | 0 pp |
| hex6 | 290,418 | 0 / 0.2 / 0.2 | 0.1 / 10.3 / 10.9 | 10.2 | 0 / 0 / 0 / 0 | 0 | 0 | 1000/1000 | 0 pp |

### 4.2 CPU contention (`--busy 6`), 200 games per board

Calibration of that run: unloaded main 99.0 ms / worker 99.3 ms; under contention 214.9 / 220.2 ms (about 2.2x slower for both main thread and Worker). Calibration is taken once at the start of a run; the load drifts during a run (the logs show load averages of 20-50 with only 6 loops, so something else on the machine added load too).

| Board | Decisions | Main blocking p50 / p95 / p99 / max (ms) | Worker response p50 / p95 / p99 / max (ms) | Sync decide p95 (ms) | Timeouts / errors / fallbacks / late | Refused | Stale seen | Identical to sync | Wall time async vs sync |
|---|---|---|---|---|---|---|---|---|---|
| hex4 | 41,235 | 0.2 / 0.7 / 2.4 / 166.7 | 0.5 / 21.3 / 42.8 / 358.9 | 16.6 | 0 / 0 / 0 / 0 | 0 | 0 | 200/200 | 232 s vs 172 s (+35%) |
| square4 | 36,371 | 0.2 / 1.4 / 5.9 / 248.7 | 0.8 / 19.4 / 57.3 / 542.3 | 12.8 | 2 / 0 / 2 / 2 | 0 | 0 | 200/200 | 199 s vs 109 s (+82%) |

Honest reading of the contention rows: the Worker answer is slower than the synchronous call in p95 (21.3 vs 16.6 ms, 19.4 vs 12.8 ms) and the async games take longer in wall time, but the main thread is blocked far less (p95 0.7 / 1.4 ms vs the 12.8-16.6 ms a synchronous Hard decision blocks it).

### 4.3 Per criterion

| # | Result |
|---|---|
| 1 | PASS: main blocking p95 <= 1.4 ms in every run (limit 16 ms); better than sync (3.0-10.2 ms normal, 12.8-16.6 ms contention) |
| 2 | PASS: Worker p95 <= 10.3 ms normal, <= 21.3 ms contention (limits 100 / 200 ms) |
| 3 | PASS for skills-OFF games: 0 refused, 0 stale seen by the harness, every async game identical to its synchronous twin (1000/1000 and 200/200) |
| 4 | PASS, thin evidence: the only timeouts (2 on square4 under contention) fell back to the synchronous bot and their 2 late answers were dropped; the stale branch and the error branch never occurred in Chrome (stats show 0 errors, 0 stale) and are covered by unit tests only (`tycoon-bots/test/async.js`, `worker.js`); "identical games" is the real proof that nothing wrong was committed |
| 5 | PASS: finished 1000/1000 and 200/200 in every run |
| 6 | Normal: MET (3 x 1,000). Contention: **NOT MET** (200 + 200 + 0 games), waived by the owner |

## 5. Limits and caveats

- **Contention sample**: 200 games on hex4 and square4. **hex6 under contention has no async data**: a 100-game rerun finished its synchronous half (100/100 in 199 s) and was stopped before the async half when the owner declared V9 done (`v9-data/stopped-busy6-hex6-100games.log`).
- **Contention level is not controlled**: the same `--busy 6` gave a 2.2x calibration in the reported run, 1.5x in the hex6 rerun and 24x (worker 36x, 3,633 ms) in a 1,000-game attempt that was stopped because it was far too slow (`v9-data/stopped-busy6-1000games.log`, hex4 sync alone was at 900/1000 after 15 minutes). Other machine load is part of this, so the contention rows describe "about 2x slower" on this machine at that time, not a defined load. Heavier contention was not measured.
- Outliers exist: main blocking max 167 / 249 ms and Worker response max 359 / 542 ms under contention; rare (p99 <= 5.9 ms main, <= 57.3 ms Worker) but a Worker answer above the 400 ms timeout does happen (square4: 2 in 36,371 decisions).
- **Skills OFF in §4.** (The skills-ON evidence is §7; contention was not run with skills ON.) With skills ON the Worker needs `tycoon-skills/skills.js`; without it a Worker whose `G.skills` is set throws, the Worker turns the error into `null`, and the Hard seat silently plays like the normal computer (found by the cross-review). Group A fixes this (error contract + skills.js); §7 now covers skill games.
- Machine: one Apple M3 Pro; phones were not measured. Heap numbers (11-31 MB) are `heapUsed` differences, indicative only.
- Failed / stopped attempts kept for the record in `docs/design/v9-data/`: 9 busy loops (page load `TimeoutError`), two browser launch failures, the stopped 1,000-game contention run, the stopped hex6 rerun.

## 6. Conditions of the approval and open items

1. **C1**: merge group A (Worker loads skills.js, error contract, `.catch`, `plays`), wire `plays: g => !!(hardBot && g.botHard)` in the page (group E), tests green, plus evidence for skill games: about 100 hex4 skills-ON games in Chrome with the Worker identical to sync. Done: group A is merged (01c39a8), `plays` is wired (79a268b) and the skills-ON evidence is §7.
2. **C2**: commit the benchmark tooling (`bench.js` without its `--chrome` mode, which overwrote and deleted `bench.html`; `bench-chrome.js`; `bench.html`) and the raw data (`v9-data/`). Done in the commit that adds this report.
3. **C3**: this report corrected as listed by the approver, and the roadmap line for V9 must read: "PASS normal; contention PARTIAL (200 games hex4/square4, hex6 not measured, owner-waived); scope: skills OFF + C1 evidence".
4. Debt: measure hex6 under contention (>= 200 games) at the next Hard change (V3b / V4 / V5), at the latest before V8 is closed.

Raw data: `docs/design/v9-data/normal.json`, `normal.log`, `busy6.json`, `busy6.log` and the failed / stopped logs next to them.

## 7. Skills-ON check (closes C1)

Command: `PLAYWRIGHT_CORE=<path> node tycoon-bots/bench-chrome.js --games 100 --boards hex4 --loads normal --skills` (same for square4, hex6). `--skills` = `freshGame` with `skills: true` (2 random picks per seat, stream `skillpick`; the Worker needs no flag: it always loads `tycoon-skills/skills.js`). The table is mixed through the controller's `plays` as in the page: even seats are Hard (sync `decide` or Worker `decideAsync`), odd seats are the built-in computer, which uses skills by its simple rules. Hard uses no skill itself, but it decides on states that contain the marks / traps / wards the built-in seats placed. Games, seeds and pairing as in §3; skills-OFF output is unchanged.

| board | games | finished (sync / async) | Hard decisions via Worker | identical to sync | worker errors | fallbacks / timeouts / late | refused | stale seen | skill uses (active) / triggers (passive) |
|---|---|---|---|---|---|---|---|---|---|
| hex4 (required) | 100 | 100 / 100 | 10,899 | **100/100** | 0 | 0 / 0 / 0 | 0 | 0 | 322 / 747, in 100 games |
| square4 | 100 | 100 / 100 | 9,725 | **100/100** | 0 | 0 / 0 / 0 | 0 | 0 | 338 / 633, in 100 games |
| hex6 | 100 | 100 / 100 | 15,287 | **100/100** | 0 | 0 / 0 / 0 | 0 | 0 | 479 / 1,261, in 100 games |

Latency (normal load): main blocking p95 0.1-0.2 ms; Worker response p95 6.4 ms (hex4), 2.4 ms (square4), 10.4 ms (hex6), max 26-34 ms; no timeout. Sync and async had the same skill-use count in every board (322 / 338 / 479), as identical games imply.

**Coverage.** All 21 skills of the Solo pool were picked in every board and all 21 acted on every board in the hex4 run: 16 active skills were used (`use` events), the 5 passive ones (hoancot, kimdan, mailo, nhatban, thienhang) triggered. Full per-skill table: `v9-data/skills-on-coverage.md`. In hex4 the rarest picks were nhatban (26) and hoancot (31).

**Control (the test would have caught the old bug).** The same 100 hex4 games with a copy of `worker.js` without the `skills.js` load (kept in `/tmp`, served through `--worker`): **132 worker errors and 132 fallbacks** to the synchronous bot (`stats.errors` 132, `calls` 10,899, `ok` 10,767). The games were still 100/100 identical, because the fallback is the sync bot: the guard is `errors == 0 && fallbacks == 0`, not the identical count alone. Before 01c39a8 these errors would have been silent `null`s and the Hard seat would have played as the normal computer.

**Limits.** Normal load only (no contention with skills ON). Hard has no skill logic yet (V5), so the Worker is not tested on skill decisions of Hard, only on states that contain skill effects; the built-in computer's skill use is the same in both modes by construction (it runs on the main thread). 100 games per board, one machine (Apple M3 Pro, Chrome 159). The hex4 run and its control ran at the same time, as did square4 and hex6 (load average 8-10 in the logs), so the latency figures are "normal Chrome priority on a busy machine", not an idle one. The tool prints the numbers and does not fail on its own: whoever reads a run checks `errors == 0 && fallbacks == 0`. Raw data: `v9-data/skills-on-hex4.json|log`, `skills-on-square4.*`, `skills-on-hex6.*`, `skills-on-control-no-skills-js.*`, `skills-on-coverage.md`.

## 8. V9 follow-up (skills ON, hex6 contention)

Closes the V9 debt of section 7 / `team-skills.md` (V5) / `v5-progress.md`: the Hard bot with V5a + V5b, skills ON, hex 6 players, under CPU contention, 200 games, sync then Worker-async (one run, not chunked: it took 684 s).

Command: `PLAYWRIGHT_CORE=<path> node tycoon-bots/bench-chrome.js --games 200 --boards hex6 --loads contention --busy 6 --skills --hardpicks --out v9-data/skills-on-hex6-contention.json` (log next to it). Tooling changes for this run: `--hardpicks` (the Hard seats, even seats, hold `TycoonStrategicBot.pickSkills('solo')` = thoikhong + mailo as the page does for Khó, so Hard decides and uses skills; the odd seats are the built-in computer with random picks) and `--from <seed>` (seed range, for chunked runs; unused here). Before `--hardpicks`, section 7 measured Hard seats with random picks and no Hard skill rules.

Conditions: same machine and `--busy 6` as section 4.2 (Apple M3 Pro, Chrome 159, `taskpolicy -c utility`). Calibration: unloaded main 103.6 ms / Worker 103.3 ms, under contention 158.0 / 161.7 ms (1.5x slower, both). The machine was shared and busier than at section 4.2: the load average in the log rose from 15 to 37 (24-28 during the async half), so the real slowdown during the games was larger than the calibration taken at the start. Timeout 400 ms.

| Metric (hex6, 200 games, 34,132 Worker decisions) | Result |
|---|---|
| Worker response (decision latency incl. round trip) p50 / p95 / p99 / max | 2.3 / 34.9 / 101.5 / 1,183 ms |
| Sync decide (same decisions, on the main thread) p50 / p95 / p99 / max | 0.1 / 27.8 / 58.7 / 688.9 ms |
| Main-thread blocking, async, p50 / p95 / p99 / max | 0.2 / **1.0** / 4.3 / 306.1 ms (target p95 <= 16 ms: met; the sync decision alone is 27.8 ms at p95) |
| Timeouts / errors / fallbacks / late | 21 / 0 / 21 / 21 (0.06 % of decisions) |
| Refused actions (async / sync) | 0 / 0; stale answers seen by the harness 0 |
| Games finished (sync / async) | 200 / 200 |
| Worker equals sync | **200/200 identical games**, 200/200 same winner, no differing seed |
| Skill uses (async / sync), games with a use | 3,552 / 3,552, in 200 games; 16 of 21 picked ids acted (the 5 that never show a `use` are passives and ones that only trigger: mailo 9,696 triggers; hoancot, kimdan, nhatban, thienhang trigger too) |
| Wall time async vs sync | 393 s vs 289 s (+36 %) |
| Heap max | 10 MB |

Reading. (1) The Worker keeps the main thread free: p95 1.0 ms against 27.8 ms for a synchronous Hard decision on the same states. (2) The Worker answer itself is slower than a sync call under this load (p95 34.9 vs 27.8 ms), as in section 4.2; there is no criterion on that. (3) The 21 timeouts all fell back to the synchronous bot, so the games stayed identical to sync; they are a cost of contention (max Worker response 1.2 s while the load average was 25-37), not a skills error: 0 Worker errors. The guard "errors == 0" holds; "timeouts == 0" does not hold under this load (section 4.2 had 2 on square4 with a lighter load). (4) 0 refused actions with Hard using its skill rules.

Limits: one run, one machine, shared and heavily loaded during the async half; hex4 and square4 are not repeated with Hard skill rules under contention; no normal-load run with `--hardpicks` (section 7 is the normal-load reference with random picks).
