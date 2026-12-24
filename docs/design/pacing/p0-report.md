# P0 report: the decided cadence in the harness, guards, game-length levers, thienco, late-game skill scaling

> **STATUS (2026-12-24):** Measured on engine `5501455` with the cadence emulated by `tools/pace.js --recharge` (not the engine's own `per: 'recharge'` limit that P1 merged later). Superseded by the P6 re-measurement; ENG-3/4/5 skill changes will move every lift and activation number. See `README.md`.

Date: 2026-12-24. Branch `wip/pacing`, nothing committed or staged. **No engine, registry, texts or UI file was edited** (`git status` shows only `docs/design/pacing/` and `balance/config/candidates/pace-*.json`; `node tests/tycoon_golden.js` = ALL OK, so G8 holds by construction). Inputs: `decisions.md` (Fable), the owner's answers (message of the coordinator). Base bots only, PRELIMINARY. Tables: `data/p0-tables.md`, `data/p0-scale-tables.md`, `data/p0-richest.md`, `data/length-levers.md`; tools: `tools/`.

Owner answers applied: game length target (median ends around round 33-35, "good games end after round 20, some reach 40 without skills"); rent escalation and "richest pays poorest" DROPPED (data kept, removed from every recommendation); control class 10/5 and G4 unchanged (2-3 hits per game feel normal); Thần Xúc Xắc judged from the Lab lift; "skills get stronger late" only if uniform, balanced (G1-G3) and a hit never decides regardless of wealth.

## 0. Method, seeds, commands

All cells: 40-round limit unless said, skills on with random picks, `cash luck`, `mortOn aucOn loanOn`, base bots (Thường), `--lift 1` = paired lift of every skill (the same game with the skill removed from the lowest seat that holds it), 2,500 base games per variant and cell (688 to 1,042 pairs per skill; 95% interval of a lift about +-3 to +-5 pp). Every variant of a part shares the seed of its baseline, so games are paired at table setup.

| Part | Seed | Cells | Command |
|---|---|---|---|
| P0 cadence variants | 24122901 | hex Solo 4-6, square Solo 4, hex Team 4, **square Team 4, hex Team 6** | `zsh docs/design/pacing/tools/run-p0.sh` (variants base, HO, U84, V1, W7, TC63, TK63) |
| Length levers | 24122903 | hex Solo, square Solo, hex Team 4 | `zsh docs/design/pacing/tools/run-length.sh` (21 levers, no lift) |
| Guards of the length candidates | 24122902 | same 3 | `zsh docs/design/pacing/tools/run-g.sh` |
| Late-game skill scaling and richest-victim metric | 24122902 | same 3 | `zsh docs/design/pacing/tools/run-scale.sh` |
| Tables | - | - | `node tools/p0-guards.js p0 > data/p0-tables.md`; `node tools/p0-guards.js scale > data/p0-scale-tables.md`; `node tools/length-table.js > data/length-levers.md`; `node tools/p0-richest.js pace-s-base-hexS ...` |

Harness extensions (all in `tools/pace.js`, `tools/protos.js`): per-skill cooldown classes (`--recharge '{"every":8,"lateFrom":20,"lateEvery":4,"classes":[{"ids":[...],"every":10,"lateEvery":5}]}'`, applied to every `per: match` skill: actives and the limited passives; thoikhong, mailo, tamlinh, thienhang, nhatban untouched); Đổi Vận on the recharge kind (`"lap":{"ids":["thoikhong"],"every":6,"lateFrom":20,"lateEvery":3}`, emulated by holding its per-lap record at "spent" until the cooldown has passed); hoathach 12% as candidate file `pace-hoathach-12.json` (validated: `npm run balance:validate` 17 of 17); **control hits received per seat** (freeze, lock, seal, trap, counted from the skill steps with a victim). Patched engine copies are now written to `/tmp/pacing-proto/<hash>` (never in the repo). With the empty patch and with scaling x = 0 the games are byte-identical to the real engine (40 of 40 hashes).

Variants: base (no cadence); HO = hoathach 12% only; U84 = uniform 8 rounds, 4 from round 20 (+ hoathach); **V1 = decided v1** = 8/4 with the control class (dinhthan, phongan, phongtoa, diavong) 10/5 (+ hoathach); W7 = default 7/3, class 9/4 (+ hoathach); TC63 = V1 with thienco 6/3; TK63 = V1 with Đổi Vận on the recharge kind 6/3.

Guards as implemented (`tools/p0-guards.js`). G1: max over skills except mailo and thoikhong of (lift - median lift) <= 6 pp, and mailo / thoikhong lift <= base + 1 pp. G2: no skill with the whole 95% interval below -3 pp. G3: sd of lifts <= 4.5 (Solo) / 5.0 (Team). G4: control hits per seat mean <= 2.0 and p95 <= 4. G5: bankruptcies per game <= 1.25 x base and hazard in rounds 31-40 >= 0.9 x base (tolerance: the hazard is noisy at +-0.005). G6: mean rounds 26-30 (written for hex Solo; informative on the other boards, see below). G7 (noise-aware because the literal limits +1 / +2 pp are below the noise of +-1.4 pp per point): P(leader at 20 / 30 wins) <= base + 2.8 pp, lead changes r21-30 >= base - 1.5 pp. G8 golden: unchanged. G9: no character's win rate moves with z >= 3 (a 2 pp limit cannot be tested with about 100-400 appearances per character: listed, noise-limited) and seat-position activation bias <= 10%. M1: active uses per seat >= 3.5; median activations of an active skill >= 2.5; activations per round r21-30 >= 0.85 x r11-20.

## 1. The decided cadence: guards and M1 per cell

Key numbers (active uses per seat, median acts of an active skill, share of actives with >= 3 acts, acts per round r21-30 / r11-20, mean rounds, control hits mean / p95). Full tables: `data/p0-tables.md`.

| Cell | base | **V1 (decided)** | W7 (7/3, class 9/4) |
|---|---|---|---|
| hex Solo | 1.53, 1.0, 4%, 0.87, 27.8, 0.33 / 1 | **3.89, 3.0, 54%, 0.84, 28.5, 1.06 / 4** | 4.19, 3.0, 57%, 0.93, 28.4, 1.12 / 4 |
| square Solo | 1.59, 1.0, 4%, 0.71, 24.9, 0.32 / 1 | 3.39, 3.0, 41%, 0.75, 25.3, 0.85 / 3 | 3.63, 3.0, 44%, 0.83, 25.3, 0.90 / 4 |
| hex Team 4 | 1.33, 1.0, 3%, 0.94, 31.6, 0.26 / 1 | 3.93, 3.0, 57%, 0.99, 32.0, 0.95 / 4 | 4.29, 3.0, 59%, 1.08, 31.9, 1.02 / 5 |
| square Team 4 | 1.32, 1.0, 3%, 0.75, 26.0, 0.25 / 1 | 3.12, 2.0, 42%, 0.84, 26.4, 0.75 / 3 | 3.38, 3.0, 45%, 0.95, 26.5, 0.80 / 4 |
| hex Team 6 | 1.34, 1.0, 3%, 0.90, 29.3, 0.28 / 1 | 3.65, 3.0, 54%, 0.88, 29.8, 0.96 / 4 | (not run) |

Pass / fail of **V1 (decided v1)** per guard and cell (seed 24122901):

| Cell | M1 uses >= 3.5 | M1 median >= 2.5 | M1 r21-30 >= 0.85x | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G9 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| hex Solo | pass (3.89) | pass (3.0) | **fail (0.84)** | pass | pass | pass | pass | pass | pass | pass | pass |
| square Solo | **fail (3.39)** | pass | **fail (0.75)** | **fail (gap 9.4)** | pass | pass | pass | pass | fail (25.3, base 24.9: board is shorter) | pass | pass |
| hex Team 4 | pass | pass | pass (0.99) | **fail (6.9)** | pass | pass | pass | **fail (hazard 0.065 vs 0.074: 0.88x)** | fail (32.0, > 30) | pass | pass |
| square Team 4 | **fail (3.12)** | **fail (2.0)** | **fail (0.84)** | pass | pass | pass | pass | pass | pass | pass | pass |
| hex Team 6 | pass | pass | pass | pass | pass | pass | pass | pass | pass | pass | pass |

Notes:
1. **M1 on hex boards passes** (hex Solo, Team 4, Team 6: 3.65-3.93 uses, median 3). The square board misses 3.5 (3.39 Solo, 3.12 Team) because its games are 25-26 rounds and the recharge has fewer rounds to work in. **The T2 ratio r21-30 / r11-20 of 0.85 is not reachable by cadence alone on hex Solo or square**: even the base game has 0.87 / 0.71 because fewer games reach the late rounds (it measures the end hazard as much as the skills); W7 reaches 0.93 / 0.83.
2. G4 (control received) passes everywhere under the decided 10/5 class: mean 0.75-1.06 hits per seat and game, p95 3-4 (limit 2.0 / 4). The owner's view that 2-3 hits are normal leaves a wide margin: the class could be shortened without breaching G4 (W7 has mean 0.9-1.1, p95 4-5; hex Team 4 reaches p95 5 with 9/4, so 10/5 stays right for Team).
3. G1 failures: the gap is always one of diavong, thienco, dieuthu, phongtoa, kimdan standing 6-9 pp above the median lift of the 21 skills (square Solo thienco +11.5, hex Team 4 dieuthu +8.4); mailo and thoikhong fall slightly (mailo -0.4 / -1.0 / -2.3 in the cells where the lifts are measured at ~1,000 pairs, so the "+1 pp" condition is passed). The guard tests "one skill far above the others": thienco is the main one, see §4.
4. G5 in hex Team 4 fails by the hazard of rounds 31-40 (0.065 against 0.074), a single noisy number; bankruptcies per game fall (0.92 against 0.96). In hex Solo at the other seed (24122902) V1's hazard is 0.064 against 0.071 (0.90x, marginal).
5. G9: the character moves are 3-7 pp in single characters but none exceeds z = 3 (200 to 400 appearances per character); seat bias 1-6%.
6. G6 is a rule written for hex Solo (26-30); on the square board the baseline itself is 24.9 and in Team 4 32, so I report it as information. With the owner's new length target (§3) G6 must be rewritten anyway.

### 1.1 The variants against each other (which numbers I recommend)

| Variant | hex Solo | square Solo | hex Team 4 | Verdict |
|---|---|---|---|---|
| U84 uniform 8/4 | 4.00 uses, G1 gap 5.6 pass, G4 mean 1.16 | 3.49 uses, G1 fail 8.0 | 4.03, G4 fail (p95 5), G1 fail 7.4 | control skills uncapped: p95 5 in Team 4 |
| **V1 class 10/5** | 3.89, G4 pass (1.06 / 4) | 3.39 | 3.93, G4 pass (0.95 / 4) | **the decided numbers; keep the class** |
| W7 7/3 + class 9/4 | 4.19, T2 0.93 | 3.63 (M1 pass), T2 0.83 | 4.29, G4 fail (p95 5), G1 gap 9.3 | the class 9/4 is too short for Team; the default 7/3 is what rescues the square board |
| TC63 thienco 6/3 | thienco lift +6.6 (V1 +7.2), G1 gap 7.0 fail, 4.28 acts per holder | thienco +16.0 (V1 +11.5), 3.67 | thienco +10.6 (V1 +8.2), 5.03 | **not needed: thienco is already a top-3 skill at 8/4; 6/3 pushes it above G1** |
| TK63 Đổi Vận 6/3 recharge (Q2 re-framed) | thoikhong lift 7.3 (base 7.9) | 8.7 (base 16.9) | 8.4 (base 10.4) | **the useful form of Q2**: with 6/3 it takes the lift of Đổi Vận from +16.9 to +8.7 pp (square Solo) and +10.4 to +8.4 (hex Team 4); hex Solo stays at +7.3; its uses per holder go from 2.7 / 3.3 / 2.7 to 2.5 / 2.4 / 2.5 (hex Solo / square Solo / hex Team 4) |
| HO hoathach 12% only | +0.2 to +2.3, no other effect | | | harmless, as the decision says; effect on lift alone is within noise |

**Recommended class numbers**: keep **control class 10/5** (decided). For the non-control skills use **default 8/4 on the hex board and 7/3 on the square board** (W7's default, which is what lifts the square boards over 3.5 uses; the 9/4 class of W7 is not recommended because it breaks G4 in Team 4). 7/3 for every board would be simpler but was not run with the class kept at 10/5: the "default 7/3 + class 10/5" combination is the one run to repeat before the engine unit freezes the numbers. Đổi Vận: put it on the recharge kind 6/3 (TK63), keep Q2's `match` variant dead.

## 2. Thần Xúc Xắc (thienco) from the Lab (owner Q6)

Paired lift of thienco in pp with 95% interval (pairs; activations per holder), seed 24122901, same base seed per cell:

| Cell | base (1 use) | HO | U84 | **V1 (decided cadence)** | TC63 (6/3) | TK63 |
|---|---|---|---|---|---|---|
| hex Solo (1,009 pairs) | +6.1 [2.8, 9.4] (1.0) | +5.1 [1.6, 8.5] | +4.6 [1.3, 7.9] (3.5) | **+7.2 [3.8, 10.7] (3.5)** | +6.6 [3.2, 10.1] (4.3) | +7.8 [4.4, 11.2] |
| square Solo (864) | +2.5 [-1.2, 6.3] | +2.4 [-1.4, 6.2] | +9.7 [5.8, 13.7] (3.0) | **+11.5 [7.6, 15.3] (3.0)** | +16.0 [12.1, 19.8] (3.7) | +12.0 [8.1, 15.9] |
| hex Team 4 (764) | -0.1 [-4.8, 4.5] | -0.5 [-5.2, 4.1] | +8.5 [4.0, 13.0] (4.2) | **+8.2 [3.6, 12.9] (4.2)** | +10.6 [6.0, 15.3] (5.0) | +6.9 [2.3, 11.5] |
| square Team 4 (764) | +2.5 [-1.9, 6.9] | +0.9 [-3.4, 5.2] | +9.4 [4.9, 13.9] (3.2) | **+7.5 [2.9, 12.1] (3.2)** | +7.9 [3.3, 12.5] (4.0) | +8.9 [4.3, 13.5] |
| hex Team 6 (1,042) | +0.9 [-3.0, 4.8] | +0.3 [-3.6, 4.2] | +4.0 [0.0, 8.0] (3.7) | **+3.0 [-1.0, 6.9] (3.7)** | +5.1 [1.1, 9.0] (4.6) | +2.2 [-1.8, 6.2] |

Reading: the weak skill of the baseline (pooled over my three seeds in hex Solo about +3 pp; +2.5 to -0.1 elsewhere, all intervals include 0 except one cell) becomes **+7 to +12 pp with the decided cadence in four of five cells (interval excludes 0 in all four)**, i.e. stronger than kimdan (+1 to +4) and about as strong as mailo (+6 to +10) in the same runs: it is not "weak" with the cadence, it is on the upper side (it is the skill behind most G1 failures). Hex Team 6 is the exception (+3.0 [-1.0, 6.9]): with 6 players the dice choice matters less. The 6/3 variant adds +0 to +4.5 pp more and was not needed. **Verdict: keep +-1, keep 8/4; do not touch 6/3 unless a playtest says otherwise.** (Frequency is the lever; the owner's "too weak" impression comes from one use per match.)

The other skills that rise under the decided cadence (V1 lift in pp, hex Solo / square Solo / hex Team 4): diavong +6.6 / +5.6 / +4.9; dieuthu +5.6 / +2.2 / +8.4; phongtoa +2.1 / +2.6 / +7.1; kimdan +2.2 / +6.4 / -0.8. `data/p0-tables.md` has all 21 per cell via `tools/compare.js lift`.

## 3. Game-length levers (owner: median game ends around round 33-35)

Today (skills on, long = 40-round limit; seed 24122903): hex Solo median 27, mean 27.8, 10% end before round 20, 7% reach round 40, 77% end by Landmarks; square Solo median 24 (22% before round 20, 2% reach 40); hex Team 4 median 32 (4%, 20%). Skills off: the same (27 / 27.7 / 10% / 6%). Full table with end mix, tempo, lead changes and the "decided-to-end" metric (rounds between the last time the leader was not the eventual winner and the end; it measures the drag of a decided game): `data/length-levers.md`.

Summary (median / mean rounds; before round 20; reach round 40), hex Solo | square Solo | hex Team 4:

| Lever | hex Solo | square Solo | hex Team 4 | Side effects |
|---|---|---|---|---|
| base (skills on) | 27 / 27.8; 10%; 7% | 24 / 24.5; 22%; 2% | 32 / 31.8; 4%; 20% | decided-to-end 8.7 / 10.1 / 18.3 rounds |
| **cadence V1 + hoathach alone** | 28 / 28.5; 9%; 9% | 25 / 25.2; 19%; 3% | 33 / 32.3; 3%; 22% | **+1 round on the median, +0.7 on the mean**: the cadence package barely moves length (attacks and traps delay the end a little) |
| Landmarks to win +1 (hex 7, square 6) | **32 / 31.5; 5%; 19%** | 27 / 27.2; 13%; 6% | 35 / 33.7; 4%; 32% | bankruptcies per game 1.38 -> 1.75 (longer exposure), decided-to-end 10.9 |
| Landmarks +2 (hex 8, square 7) | 36 / 34.1; 3%; 35% | 28 / 28.8; 11%; 12% | 37 / 34.6; 4%; 41% | 2.00 bankr./game; decided-to-end 13.0; 31% end by the limit |
| colour groups to win +1 (hex 3, square 4) | 28 / 28.5 (no change) | 25 / 25.6 | 33 / 32.6 | too small alone; groups end only 11% (hex) / 23% (square) |
| **Landmarks +1 and groups +1** | **33 / 32.6; 3%; 22%** | 28 / 28.9; 8%; 10% | 36 / 34.7; 2%; 37% | bankr. 1.84 (+33%), lead changes unchanged, P(leader at r30 wins) 68 -> 71%, decided-to-end 11.6 (36% of the length against 31%) |
| Landmarks +2, groups +1 | 38 / 35.6; 1%; 42% | **31 / 31.1; 5%; 18%** | 39 / 35.8; 2%; 47% | 2.1 bankr./game; 38% of hex games end by the limit |
| + cadence V1 on Landmarks +1, groups +1 | **34 / 33.1; 2%; 25%** | 30 / 29.9; 6%; 12% | 37 / 35.2; 1%; 40% | the lever of choice for hex Solo (target 33-35) |
| + cadence V1 on Landmarks +2, groups +1 | 38 / 36.0 | **32 / 32.1; 4%; 22%** | 39 / 36.2 | the square board needs this one |
| Landmarks +1 and start cash x0.85, groups +1 | 35 / 33.8; 2%; 29% | 30 / 29.9 | 36 / 34.5 | bankruptcies 2.19 per game (+59%): worse |
| start cash x0.75 | 31 / 30.6; 6%; 15% | 26 / 26.4 | 33 / 32.5 | bankr. 2.06 (+49%), P(leader at 20) 67%: slower build-up but a harder game |
| start cash x1.5 | 24 / 24.3 (shorter) | 21 | 28 | wrong direction |
| salary x0.67 / x1.5 | 28 / 26 | 25 / 23 | 32 / 31 | +-1 round: weak |
| all rents x0.8 / x1.25 | 28 / 27 | 25 / 23 | 33 / 30 | +-1 round; rents x0.8 also cut bankruptcies 1.38 -> 1.07 |
| tax 5% / 20% | 27 / 27 | 24 / 24 | 32 / 32 | no effect |
| loans off / mortgages off | 28 / 26 | 24 / 23 | 31 / 31 | +-1 round |
| round limit 60 (limit is not reached by 93% anyway) | 27 / 28.1 | 24 | 32 | **no effect: the limit is not the length lever** |

What the sweep says:
1. **The win thresholds are the only lever that moves the median by 5-10 rounds without breaking something else**: 78% of long hex games end by Landmarks, so one more Landmark (and one more colour group, which stops the 11% quick colour-group wins) moves the median from 27 to 33 (34 with the cadence). Economy levers (salary, rents, tax, loans, round limit) move it by +-1 round only; start cash moves it but raises bankruptcies by 50-60%.
2. **Smallest change that reaches 33-35**: hex Solo `LANDMARK_WIN` 6 -> 7 and `GROUP_WIN` 2 -> 3 (median 33, mean 32.6; with the cadence 34 / 33.1). One constant alone gives 32 (Landmarks +1) or 28 (groups +1). Square needs `LANDMARK_WIN` 5 -> 7 and `GROUP_WIN` 3 -> 4 (31-32). Team 4 hex is already at 32-33: +1 / +1 gives 36 (a little above the target; Team 6 not run). The thresholds are per-board constants (`tycoon2/maps.js` `LANDMARK_WIN` / `GROUP_WIN`, `tycoon-hex/engine.js`), so the values can differ per board; whether Team Mode may keep the old thresholds is a design choice (the engine uses one constant for Solo and Team).
3. **"A good game ends after round 20" is kept**: ended before round 20 falls from 10% to 3% (hex Solo), 22% to 8% (square, +1/+1). Reaching round 40 rises from 7% to 22-25% (hex), the owner's "some still reach 40".
4. **Does it drag?** The number of rounds after the leader has become the permanent leader rises from 8.7 to 11.6 (hex Solo, +3 rounds, about the same share of the game: 31% -> 36%); lead changes per round, transactions per round and rent / cash are unchanged (13% rent / cash in rounds 21-30, 1.89 / 1.48 transactions), P(leader wins) at round 30 rises 68 -> 71%; bankruptcies per game rise 1.38 -> 1.84 because there are more rounds (hazard per round unchanged, 0.073). So the tail is longer but not emptier; the "no late acceleration" decision of the owner means the extra 5 rounds are played at the same quiet tempo. **That is the real cost**: a longer game is a longer sag unless the decided-to-end part is attacked (bankrupt assets to auction, catch-up) and the owner dropped the two measured levers for that.
5. **Cost of a base-rule change (approver's decision)**: every board's golden trace changes (all games that end by Landmarks or groups differ at their end, i.e. about 90% of them) -> `node tests/tycoon_golden.js record` for every board and a commit note; `tests/tycoon_balance.js`, `tests/tycoon_sim.js`, `tests/tycoon_team.js`, `tests/balance_*.js` fixtures with a balance hash; the Lab baselines (B2 baseline at 25 rounds, banker-rate evidence of Q1, all lifts) are measured against the old win rule and must be re-run; the rules hub, `lenHint` ("đủ 2 nhóm màu ... 6 Biểu tượng"), the win-progress bars (`goalsOf`) and the character / skill texts that quote the thresholds; the strategic bot reads the thresholds (`LANDMARK_WIN` / `GROUP_WIN` in its goals: check `tycoon-bots/strategic.js`). The key `BALANCE` has no entry for these constants: they should become `BALANCE` keys (Lab-tunable). Skills-off games change too (hex Solo skills off, same lever: 33 / 32.6, `data/length-levers.md` m7).
6. G1-G9 of the candidate (cadence V1 + Landmarks/groups lever; `data/p0-scale-tables.md`, variant `LG`; seed 24122902; baseline = the unchanged game on the same seed). **G6 must be re-written for the new target** (hex Solo mean 31-36 instead of 26-30); G5 per game is incompatible with a longer game (bankruptcies per game +27% hex Solo, +42% square, +24% Team 4 only because the exposure is 5 rounds longer): use the hazard per round (0.068 against 0.071, hex Solo: unchanged) instead. Results hex Solo: M1 pass (4.41 uses, median 3.0), G1 fail by thoikhong +1.0 over its base lift (noise: +-3.5), G2 pass, G3 pass (sd 2.9), G4 fail on the p95 (5, mean 1.19; longer game = more hits), G5 per game fail (1.77 vs 1.39), G7 pass, G9 pass. Square Solo (Landmarks +2, groups +1): M1 pass, G1 fail (gap 7.9), G3 fail (sd 4.6), G4 pass, G5 fail (2.02 vs 1.42). Hex Team 4: M1 pass, G1 fail (7.0), G4 fail (p95 5), G5 fail by hazard noise.

**Recommendation (for the approver)**: if the owner wants the median at 33-35, the minimal base-rule change is `LANDMARK_WIN` +1 and `GROUP_WIN` +1 on the hex board (+2 / +1 on the square board), together with the decided cadence. It costs a golden re-record of every board, re-runs of the Lab baselines and a text update; it makes the game about 3 rounds longer in its decided tail and adds about a third more bankruptcies per game at an unchanged per-round hazard. Without the base-rule change the cadence package alone moves the median by +1 round (hex Solo 27 -> 28, square 24 -> 25, hex Team 4 32 -> 33). The cheaper alternative that needs no base-rule change is the optional table rule: "Landmarks to win" as a lobby option (like the length option), default today's value, so the golden traces of the default game stay identical and the owner can try 7.

## 4. Late-game skill scaling (owner Q5), prototype

Prototype (`tools/protos.js` `skillScale`, a patched COPY of `tycoon-skills/skills.js` under `/tmp/pacing-proto`; no registry edit): every numeric param of every skill is multiplied by m(round) = min(cap, 1 + X x ceil((round - 20) / 5)) once round > 20; integers are rounded and clamped to the declared range; `rentMult` scales its excess over 1; `uses`, the activation threshold `minPaymentV0`, and structural counts (`maxPerMove`, `minSteps`, `minMove`, `parityCap`, `reflectCount`) are not scaled. Variants (all on top of V1 + hoathach 12%, seed 24122902, 2,500 games per cell with lift): SC1 X = 10%, cap 1.5; SC2 X = 20%, cap 2.0; SC3 X = 10%, cap 1.3. The scaling works: late money per activation of V1 -> SC1 -> SC2 (rounds >= 26, hex Solo): hoathach $360 -> 449 -> 541, kimdan 312 -> 394 -> 481, tauhoa 129 -> 151 -> 182, tietlo 79 (97, 115), mailo 135 -> 168 -> 201.

Guards G1-G9 and M1 (`data/p0-scale-tables.md`; only SC2 changes a verdict in hex Solo):

| Variant | hex Solo | square Solo | hex Team 4 |
|---|---|---|---|
| V1 | G1 3.7 pass, G5 hazard fail (0.064 vs 0.071) | G1 5.9 fail (thienco +11.5) | G1 5.7 pass, all pass |
| SC1 (10%, cap 1.5) | G1 4.9 pass; mailo -3.5 / thoikhong +0.2 | G1 6.3 fail | G1 6.0 fail, thoikhong +5.1 vs base |
| SC2 (20%, cap 2) | **G1 fail: thoikhong +4.7 above its base lift** (it has no scalable param), sd 3.4 | G1 4.1 pass | G1 7.4 fail, sd 3.3 |
| SC3 (10%, cap 1.3) | all of G1-G3 pass (gap 4.5, sd 2.7) | G1 6.5 fail (noise) | G1 4.2 pass, thoikhong +3.7 |

(G4 pass everywhere, mean 0.83-1.06; G9 pass: no character with z >= 3.) Findings: uniform scaling is **cheap in guard terms** because only the continuous params (rates, amounts, `rentMult`, `chance`, toll, `capV0`) really move with a factor below 1.5: **the integer params (`turns`, `delta`, `laps`, `shields`, `maxExtra`, `maxRounds`) do not change until the multiplier reaches 1.5 (`round(1.5) = 2`), where they double**. So at cap 1.5-2 the scaling is "uniform in the formula, not in the effect" (thienco +-1 becomes +-2, a freeze of 1 turn becomes 2, rate skills +50%), which is a favourite by accident. Two skills have nothing to scale and would fall behind: thoikhong (only `uses`) and nhatban / hoancot passives with one rare trigger (not measured). Therefore the proposed numbers are **X = 10% per 5 rounds after round 20 and cap x1.4** (rounds 21-25 +10%, 26-30 +20%, 31-35 +30%, 36-40 +40%; below the rounding flip at 1.5). Under SC3 (cap 1.3) the money per late activation rises 20-30%, G1-G3 pass in hex Solo, mean rounds and the end mix move by nothing measurable; the benefit for the owner's goal ("skills get stronger") is modest: tempo metrics do not move at all (tempo is not skill-driven).

### 4.1 Victim-fairness metric (a skill hit never makes the victim lose regardless of wealth)

Definition (`tools/p0-richest.js`, data `data/p0-richest.md`): take every round r (10 <= r) in which the richest unit (net worth; team sum in Team) at the end of round r-1 is the victim of a control / attack skill (any skill step with a victim: freeze, lock, seal, trap, rent curse, salary cut, swap, card theft) in round r; **P(loses within 10 rounds)** = it goes bankrupt, or the game ends within 10 rounds and another unit wins; compared with the richest unit of other rounds that was not hit; and the **swing** of a hit = change of the richest unit's net worth over the next 2 rounds, hit minus not hit (difference of differences).

| Run | rounds | hit richest (n) | P(lose in 10 rounds) hit / not hit | difference [95%] | swing |
|---|---|---:|---|---|---:|
| hex Solo V1 | 10-19 / 20-40 | 2,307 / 3,243 | 15.6 vs 16.8% / 27.0 vs 26.7% | -1.1 [1.6] / +0.3 [1.7] pp | +0.7% / +1.3% |
| hex Solo SC2 (20%, cap 2) | 20-40 | 3,259 | 26.4 vs 26.9% | -0.4 [1.6] pp | +1.1% |
| square Solo V1 / SC2 | 20-40 | 1,850 / 1,866 | 19.6 vs 19.4 / 19.1 vs 19.3% | +0.2 / -0.1 pp [1.9] | +2.5% / +2.3% |
| hex Team 4 V1 / SC2 | 20-40 | 3,981 / 4,089 | 10.6 vs 10.4 / 10.3 vs 10.1% | +0.2 / +0.2 pp [1.0] | +0.4% / +0.2% |
| base (no cadence) | any | 1-39 | too few hits to measure | | |

Reading: with the decided cadence a hit on the richest player does **not** change his chance to lose within 10 rounds (difference within +-1.9 pp in every cell, the interval contains 0) and does not move his net worth by more than a couple of percent, and the late scaling does not change that. The hits are small relative to the table: late mean money per activation is 1.0% (tauhoa) to 3.9% (hoathach, a gain) of the median net worth ($9,200) and 1.4-2.6% for the damaging skills; the TAIL is not small (telemetry maximum of a single tauhoa / kimdan event 34% / 24% of the median net worth: it is the multiplied payment of a Landmark rent, or a refund of a huge payment). **Proposed limits for the approver**: (a) P(loses within 10 rounds | richest and hit) - P(... | richest, not hit) <= +3 pp at the 95% upper bound, per cell (measured: +0.2 to +1.9 pp upper bound: pass); (b) mean swing of a hit <= 5% of the victim's net worth (measured 0.2-2.5%: pass); (c) single-hit maximum <= 15% of the victim's net worth, which needs an engine clamp on `tauhoa` (rent x1.2 on a rent that can be a Landmark's) and `tietlo`; today's telemetry maximum is 34% / 6.5% (and 42% / 9% under SC2). With (c) the rule "a hit never decides regardless of wealth" is guaranteed by construction, not by the average.

Proposal summary: **X = 10% per 5 rounds after round 20, cap x1.4, applied by one function to every numeric param except `uses`, thresholds and structural counts; integers scale only through rounding (so below 1.5 they do not move); plus a 15%-of-net-worth clamp on a single hit.** Do not use SC1 / SC2 (cap 1.5 and 2 double the integer params and push G1 / thoikhong). Not measured: hex Team 6 and square Team 4 under scaling, passives with a rare trigger, the effect with a smarter bot.

## 5. What changes in the recommendation (replaces proposals.md §D.2)

1. **Cadence (A)**: yes, as decided. Numbers: control class 10/5; the others 8/4 on hex, 7/3 on square (to be confirmed with the class kept at 10/5, one more run); Đổi Vận on the recharge kind 6/3 instead of the `match` variant; thienco unchanged (+-1, 8/4: lift +7 to +12 pp).
2. **hoathach 12%**: yes (harmless, within noise).
3. **Rent escalation and richest-pays-poorest**: dropped (data kept in `proposals.md` / `data/proposal-runs.md`).
4. **Length**: needs the owner's / approver's decision on the base rule (`LANDMARK_WIN` +1, `GROUP_WIN` +1 hex; +2 / +1 square); the cadence package alone does not reach round 33-35 (+1 round).
5. **Late-game skill scaling**: optional, X = 10% / 5 rounds, cap x1.4, plus the single-hit clamp; effect on the game is small and safe; ship only after the cadence unit and V5.

## 6. Limits

- Base bots; V5 will change every skill number. Lifts of single skills have +-3 to +-5 pp at 700-1,000 pairs per cell, so the guards G1 ("+1 pp above base" for mailo / thoikhong) and G9 (2 pp per character) cannot be decided at this sample size: they are reported with the noise-aware tests stated in §0; for a binding check each cell needs about 8,000 base games.
- The recharge is a harness emulation at round boundaries; the Đổi Vận variant is emulated by holding its lap record; "uses" per holder differ by a few percent from an engine implementation.
- The length levers were run without lifts and with one skills setting (random picks); the guards of the final candidate were run for the `LG` variants only. Team 6 and square Team 4 were not run for the length levers or the scaling.
- "Decided-to-end" is a proxy of drag (rounds after the final leader took the lead for good); in Team Mode the 2-unit lead is trivially stable, so only compare it between variants of the same cell.
- The victim metric uses net worth snapshots at the end of each round; a hit and a bankruptcy within the same round are both attributed to that round.
