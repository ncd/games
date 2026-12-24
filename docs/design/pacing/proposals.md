# Pacing proposals: cadence, impact, late-game acceleration, package

> **STATUS (2026-12-24):** Measured on engine `5501455` (the proposals were simulated through patched engine copies and `--recharge` emulation, see `tools/protos.js`). Superseded by the decisions in `decisions.md` and, for numbers, by the P6 re-measurement. P1 / P1b are merged since (27f2f9d, 2876fcf). See `README.md`.

> **Update 2026-12-24 (owner answers, see `p0-report.md`):** the rent escalation ("Giờ cao điểm", C1/C2/C11/C12) and "richest pays poorest" (leader tax, C10/C13) are DROPPED by the owner; they are no longer part of any package (PKrec / PKmin / PKbold below are kept as measurements only). The recommended package is now: cadence (class 10/5) + hoathach 12% + the length lever of `p0-report.md` §3 + optional late-game skill scaling of `p0-report.md` §5.

Date: 2026-12-24. Branch `wip/pacing`, nothing committed or applied; **every option is a proposal for the approver**. Measurements: `analysis.md` (baseline), `data/proposal-runs.md` (every table of this file), commands in `tools/run-proposals.sh`.

## 0. How the tests were done, and what an "emulation" is

- Values that the registry supports are tested as candidate files under `balance/config/candidates/` (all 16 files pass `npm run balance:validate`): `pace-uses-2`, `pace-uses-3`, `pace-impact-mod`, `pace-impact-bold`, `pace-pack-min`, `pace-pack-bold`.
- **Cadence** (a charge that comes back) cannot be written as values: the registry has only `per: match | lap | group | none` and `uses`. I measured it with a **harness emulation** in `tools/pace.js --recharge`: at each new round, a spent charge of a match-limited skill returns when `every` rounds have passed since its last use or recharge (`lateEvery` from round `lateFrom`), up to the skill's own `uses` (the cap). It writes `used[id]` of the skill state, the same counter the engine reads, so the emulated games are legal games of the real engine with the proposed rule. The engine change is still needed to ship it (§A.3).
- **Late-game rules** (rent / salary / tax multipliers by round, leader tax, landmark threshold, event frequency) are not `BALANCE` values either. I measured them on **patched copies of the engine** (`tools/protos.js`: exact-anchor text patches written to `balance/runs/_proto/<hash>/`, never to the repo; with the empty patch the games are byte-identical to the real engine, 40 of 40 hashes equal). The patch text is the first draft of the real engine change.
- Predictions: each option below has a prediction derived from the baseline data (mechanism and the numbers of `analysis.md`); they were reasoned before the corresponding runs but not pre-registered in a file, so read "predicted / measured" as an honest comparison, not as a blind test.
- Seeds: proposals 24122803, packages 24122804, both fresh (the baseline used 24122801 / 24122802). Cells: hex Solo 4-6 players (hexS), square Solo 4 (sqS), hex Team 4 (hexT4); 40-round limit; skills on with random picks; base bots. 2,500 games with paired lift (A, B, D) and 3,000 games (C).
- Statistical limits: lift interval +-3 pp per skill (about 1,200-1,600 pairs); 21 skills x 3 cells x 9 variants are compared, so single intervals are hints; read the pattern across cells and variants. Tempo columns of C / D are means over games still running; differences below about 1 pp (rent / cash, lead change) and 0.1 (transactions) are noise.

### Proxies and targets used to judge options

| Axis | Metric | Baseline hex Solo (seed 24122803, `c0` / `base`) | Target |
|---|---|---|---|
| Cadence T1 | median activations of an active skill / share of active skills reaching 3 | 1.1 / 4% | >= 2.5 / >= 50% |
| Cadence T2 | skill activations per round, rounds 21-30 vs 11-20 | 0.51 vs 0.61 | >= 0.9x |
| Stakes | rent / cash rounds 21-30; bankruptcies per round rounds 31-40 | 13%; 0.061-0.075 | >= 15%; not below rounds 21-30 |
| Market | property transactions per round, rounds 21-30 / 31-40 | 1.9 / 1.5 | >= 2.1 / >= 1.8 |
| Openness | P(leader changes) rounds 21-30; P(leader at round 20 wins) | 10-11%; 59% | >= 13%; <= 55% |
| Length | mean rounds | 27.7 | not shorter than 26 (faster = more happens per round, not an earlier end) |
| Balance guard | number of skills with a lift >= 5 pp (hex Solo / square Solo / hex Team 4) | 2 / 2 / 2 (mailo, thoikhong) | <= 5 and none above 10 except mailo / thoikhong |

## A. Skill cadence

### A.1 Mechanisms measured (hex Solo; `data/proposal-runs.md` has the other cells, with the same pattern)

| Id | Rule | Predicted | Active uses per seat (base 1.55) | Acts per round r1-10 / 11-20 / 21-30 / 31-40 | Median acts of an active skill / share >= 3 | Mean rounds |
|---|---|---|---:|---|---|---:|
| base | 1 charge per match | - | 1.53 | 0.72 / 0.61 / 0.51 / 0.29 | 1.1 / 4% | 27.8 |
| **A1** | a charge returns 8 rounds after the last use (cap = `uses`, 1 for most) | about 3 uses, flatter curve | **3.41** | 0.82 / 1.15 / 0.92 / 0.65 | 2.3 / 49% | 28.4 |
| A2 | cap 2, a charge every 6 rounds | about 5 uses, front-loaded | 5.10 | 1.38 / 1.31 / 1.07 / 0.73 | 3.5 / 76% | 28.8 |
| A3 | cap 2, a charge every 10 rounds, every 5 from round 20 | about 4-5, late weight | 4.75 | 1.20 / 1.25 / 1.17 / 0.85 | 3.1 / 71% | 28.9 |
| A4 | "second wind": at rounds 15 and 25 every skill regains one spent charge | +2 uses, only in 15-35 | 2.97 | 0.72 / 1.13 / 0.92 / 0.36 | 1.9 / 35% | 28.2 |
| A5 | 3 charges at the start (`uses` 3), no recharge | about 3.7, all spent by round 10 | 3.73 | **1.68 / 0.75 / 0.60 / 0.36** | 2.6 / 79% | 28.0 |

Square Solo and hex Team 4 behave alike (A1: 3.10 / 3.29 active uses against 1.58 / 1.33; A5 again front-loaded 1.42 and 1.13 in rounds 1-10).

Results:
1. **More charges up front (A5, "uses scale with the match") does not fix the rhythm**: the bot spends all of them in the first 10 rounds (1.68 activations per round in 1-10, then 0.36 late). Only a recharge moves activations into the middle and the end (A1: 1.15 in rounds 11-20, 0.65 in 31-40). That answers the question "uses scale with game length": the length option is rarely reached (analysis §1.1), so scaling by the limit does nothing; scale by **rounds elapsed**.
2. A1 reaches T1 (median 2.3 with a cap of 1) only partly; A2 / A3 (cap 2) clearly (3.1-3.5, 70%+). A3 has the flattest curve (0.85 in 31-40 against 0.65 for A1) and the latest weight.
3. Tempo side effects are small (mean rounds +0.6 to +1.1 because attacks and traps delay the end; no other tempo metric moves by more than noise): cadence is about activity, not about pace.
4. **Activity changes impact, not only count**: lift of thienco +2.5 -> +7.4 (`PKcad`, seed 24122804), diavong +0.1 -> +5.3, tauhoa -0.3 -> +3.5, tietlo +0.2 -> +3.5, dinhthan +0.4 -> +3.5* (hex Solo); `A2` thienco +5.8*, dieuthu +3.1*; `A3` thienco +8.4*, dieuthu +4.8*, diavong +4.6*. The weakest skills of the baseline become measurable once they can be used again. The same cadence leaves mailo / thoikhong where they are (mailo +12.6 -> +8-11, thoikhong +9.7 -> +8.5-10.3), so the **relative** dominance of the two strong skills falls.
5. The 10% of seat-skills that never fire are not a cadence matter (base, 3,000-game cells: dihinh 62-65%, bequan 36-37%, hoathach 22-24% are usable but not used, and the recharge leaves them at 58%, 37%, 23%; hoancot, nguctrung, nhatban, thienhang: never usable). V5 / trigger redesign (B).

### A.2 Per-skill proposal (current -> proposed; the measured emulation used one uniform rule, so the differentiation below is a proposal that still needs its own run)

Recommended base rule R: **a charge returns 8 rounds after the last use (4 from round 20), cap = `uses`**. Skills whose effect hits a foe for several turns or places a lasting mark get a longer cooldown so that they cannot be chained: R+2.

| # | Skill | Now | Proposed cadence | Cap (`uses`) | Activations per holder in a 27-round game: base -> measured under the uniform R (`PKcad`, hex Solo) |
|---|---|---|---|---:|---|
| 1 | hoancot Bán Đúng Giá | 1 / match, rare trigger | R + 4 (12 / 8 late) | 2 (B.2) | 0.6 -> 1.3 (trigger-limited) |
| 2 | bequan Ẩn Thân | 1 / match | R | 1 | 0.65 -> 1.1 (bot-limited) |
| 3 | kimdan Hoàn Tiền | 2 / match | one charge back every 8 rounds | 2 | 2.0 -> 3.7 |
| 4 | nguctrung Vượt Ngục | 2 / match, rare trigger | R | 3 (B.2) | 0.6 -> 0.7 (trigger-limited) |
| 5 | nhatban Sưu Tầm Sinh Lời | 1 / colour group | unchanged (not limit-bound) | - | value change only (B) |
| 6 | mailo Thu Phí Qua Đường | no limit | unchanged | - | 17 (strong: see B.3) |
| 7 | thienhang Lộc Trời | 1 / lap | unchanged (not limit-bound) | - | value change only (B) |
| 8 | hoathach Hóa Vàng | 1 / match | R | 1 | 0.8 -> 1.6 (bot keeps it for a low-cash turn) |
| 9 | sucdia Đi Đường Tắt | 1 / match | R + 2 (10 / 5 late) | 1 | 1.0 -> 2.7 (R) |
| 10 | thoikhong Đổi Vận | 1 / lap | **unchanged** (already 2.8 uses, the strongest skill; the B2 variant `match` decides) | - | 2.8 |
| 11 | thienco Thần Xúc Xắc | 1 / match | R | 1 | 1.0 -> 3.6 |
| 12 | dihinh Hoán Đổi | 1 / match | R + 2 | 1 | 0.35 -> 0.5 (bot-limited, V5) |
| 13 | phongtoa Phong Tỏa | 1 / match | R + 2 | 1 | 1.0 -> 3.7 (R) |
| 14 | dieuthu Trộm Thẻ | 1 / match | R + 2 | 1 | 1.0 -> 2.7 (limited by the foes' cards) |
| 15 | tauhoa Tăng Giá Thuê | 1 / match | R | 1 | 1.0 -> 3.6 |
| 16 | tietlo Chặn Lương | 1 / match | R + 2 | 1 | 1.0 -> 3.3 (R) |
| 17 | diavong Thiên La Địa Võng | 1 / match | R + 2 (strongest skill per charge under cadence: +5.3 pp at R) | 1 | 1.0 -> 3.6 (R) |
| 18 | dinhthan Đóng Băng | 1 / match | R + 2 | 1 | 1.0 -> 3.3 (R) |
| 19 | phongan Khóa Kỹ Năng | 1 / match | R + 2 (the seal lasts up to 3 rounds) | 1 | 1.0 -> 3.5 (R) |
| 20 | cankhon Phản Đòn | 1 / match | R | 1 | 0.9 -> 1.9 |
| 21 | cuucung Miễn Trả Giá | 1 / match | R + 2 | 1 | 1.0 -> 3.6 (R) |
| 22-25 | tamlinh, songlong, dongsinh, tamhuu (Team, hex Team 4) | none / 1 / 1 / 1 | R for songlong, dongsinh, tamhuu | 1 | tamlinh 6.6 (unchanged); songlong 0.6 -> 2.4; dongsinh 0.5 -> 0.9; tamhuu 0.2 -> 0.2 (bot-limited) |

The counts in the last column are measured under the **uniform** rule R (8 rounds, 4 from round 20); the rows marked R + 2 would give about 20% fewer activations, and that differentiated version was not run.

Rule for the cheap bot-timing problem (needs a decision, not measured): "a skill cannot be used in the first 5 table rounds" (or the first lap) keeps the charge for the part of the game where an activation is worth 2-4x more (analysis §3.2: +-1 is worth $137 per roll in rounds 1-10 and $477 from round 21). With a recharge the cost of a wasted early use is smaller, so this rule is optional.

### A.3 Engine and files (recommended mechanism; size M)

Mechanism: a new limit kind `per: 'recharge'` with params `uses` (cap), `every`, `lateFrom`, `lateEvery` (declared with ranges like the others); state per seat `rc: { id: lastRound }`; `tickRound(S, round)` (already called by the engine each round, `skillRound`) returns one charge per skill when `round - last >= every`; `usesLeft`, `canUse`, `spend` keep working because a charge is just a decrement of `used[id]`.

| Area | Files / tests |
|---|---|
| Registry and engine | `tycoon-skills/skills.js` (limit kind, params, `tickRound`, `newState`, cross-checks), `tycoon-hex/engine.js` (nothing but a skill step 'recharged' for the log and the animation; `skillRound` already calls `tickRound`) then `node tycoon2/build.js` (`tycoon2/engine.js`, `tycoon2/index.html`, `tycoon/index.html`) |
| Lab | `balance/validate.js` (new param ranges are read from the registry), `balance/skillsim.js` (the `limit` invariant counts uses per match from the step log and the counters: it must learn the recharge), `balance/skillreport.js` / `skillstats.js` (uses per pick), `balance/HISTORY.md`, new Lab baselines (skills hash changes) |
| Tests | `tycoon-skills/test/skills.js` (limits), `tests/tycoon_skills_*.js` (every skill test that spends the single charge twice in a match), `tests/balance_skillsim.js`, `tests/balance_skillreport.js`, `tests/ui_skills.js`; `tests/tycoon_golden.js`: skills-off traces must stay identical, the skills-on empty-pick traces too; random-picks games only have to finish |
| Texts and rules | `tycoon-skills/texts.js` (every `limits:` line says "một lần mỗi ván" and `when` mentions the single use; the recharge sentence is the same for 20 skills: "dùng lại được sau N vòng kể từ lần dùng trước, từ vòng 20 sau N/2 vòng"), `node tycoon-skills/test/texts.js`; rules hub section Kỹ năng of `tycoon-hex/index.html` (and the generated copies); skill-text-sync checklist (picker, skill bar, rules, texts.js) |
| UI | `tycoon-hex/index.html`: `SKILL_LIMIT` map and `skTip` (limit sentence), `skOtherStatus` (new state "đang hồi: còn N vòng" next to `used`), the own skill bar and the picker card (a recharge badge); no new screen |
| Sandbox | `node balance/skillsim.js --games 300 --seed 1` with `--require-coverage` (the harness the roadmap calls B0) must stay green; the interactive skill sandbox is the page launched with skills on in the lobby: no separate file found in this repo |

Risk: attack and control skills become a stream of harassment (4 freezes in a game); mitigations are the longer cooldown (R + 2), `phongan` / `dinhthan` effects not stacking on a marked target (Q3 rule already refuses), and the lift guard above. Measured under the uniform R: no skill above +8.7 pp except mailo / thoikhong in hex Solo (A1 alone: 4 skills at >= 5 pp in square Solo, 6 in hex Team 4; `PKrec`: 4 / 3 / 8 in hex Solo / square Solo / hex Team 4), so the Team cooldown needs a check after V5.

## B. Skill impact

### B.1 What the values can and cannot do (runs `B1` = `pace-impact-mod`, `B2` = `pace-impact-bold`, `AB` = A1 + B1; hex Solo)

Money moved by the telemetry per holder and game, in % of V0 (hex Solo; base / B1 / B2): kimdan 12.0 / 25.8 / 36.5; hoathach 3.8 / 9.2 / 19.6; thienhang 4.5 / 7.9 / 13.8; hoancot 0.9 / 5.4 / 8.9; nhatban 1.2 / 1.6 / 3.1; tietlo 5.1 / 7.1 / 10.1; tauhoa 2.9 / 7.3 / 14.6; mailo 66.7 (untouched).

Paired lift, hex Solo (pp; base -> B1 -> B2, * = interval excludes 0): kimdan +1.8* -> +5.1* -> +5.4*; hoathach 0.0 -> +1.4 -> +2.7*; thienhang +0.7 -> +1.0* -> +1.0*; tietlo +1.1 -> +2.8* -> +0.2; dinhthan +0.5 -> +0.4 -> +4.8*; thienco -0.6 -> +2.6 -> -0.2 (range 2 and 3); sucdia +1.2 -> -2.0 -> -2.6 (range 6 and 8); diavong -0.5 -> +0.5 -> +1.6; the rest within +-2.

Findings:
1. **Value changes multiply the money of the economic skills 2-5x but their lifts rise by only 1-3 pp** (kimdan is the exception: it fires twice per game, +5 pp). A skill fired once cannot move a 25-round game by more than a few percent of V0, whatever its value: impact needs frequency (A) and value together.
2. **Range does not help the movement skills**: thienco delta 2 or 3 and sucdia 6 or 8 give lifts that are not better than the base (+2.6 / -0.2; -2.0 / -2.6). The board model (analysis §3.2) says why: +-2 and +-3 add 12-15% value, and `delta` only offers `roll +- delta`, not a free choice. A free choice among 3-5 squares needs an engine change (B.3), and its ceiling is +15% of an already large value; **the recharge (A) is worth 3x more than any range** (thienco +7.4 with the recharge alone).
3. Control skills with longer durations (turns 2 and 3, `B2`) reach +4.8 for dinhthan and nothing for phongtoa / phongan in hex Solo; `B2` has 3 / 4 / 4 skills at |lift| >= 5 pp in hex Solo / square Solo / hex Team 4 (against 2 / 2 / 2 at baseline; `data/proposal-runs.md`) and the sign of single skills changes between cells: a duration change is a balance lever with a large spread, **not recommended before V5**.
4. `AB` (A1 + B1) has the same activation counts as A1 and a lift spread of sd 4.3 pp (3 skills >= 5 pp) in hex Solo: the combination is safe in hex Solo, `diavong` +8.7* is the outlier (chance 0.5 x repeated).

### B.2 Value proposals (registry params only; candidate file `pace-pack-min`, validated)

Recommended minimal values (only skills that are weak because the effect is small or the trigger is rare; texts interpolate from the registry, so the numbers flow, `texts.js` wording of limits checked by hand):

| Skill | Param | Now | Proposed | Measured (hex Solo, with the cadence of PKcad; base / PKcad) |
|---|---|---:|---:|---|
| hoathach Hóa Vàng | `amountV0` | 0.05 | **0.12** | lift -0.4 / +2.3*; money 3.8% -> about 10% of V0 per seat-game |
| thienhang Lộc Trời | `bonusRate` | 0.5 | **1.0** | rarely triggers (67% never): +0.1 / +0.1: needs a trigger change (B.3), the value alone is not enough |
| nhatban Sưu Tầm | `rate` | 0.2 | **0.3** | +0.1 / +0.4: same, 75% never trigger |
| hoancot Bán Đúng Giá | `uses` | 1 | **2** | 0.0 / -0.2 / +0.5 (trigger-limited) |
| nguctrung Vượt Ngục | `uses`, `maxExtra` | 2, 3 | **3, 5** | +0.5 / +2.6* |
| kimdan Hoàn Tiền | (unchanged in the minimal pack) | 0.3 x2 | with the recharge it already gives 3.7 triggers: +1.2 / +1.4 | optional `refundRate` 0.4 (B1: +5.1*) |

Not recommended (measured, B1 / B2): longer durations of control skills, `diavong chance 0.5-0.7`, `cutRate 1`, `rentMult 1.5-2`: they move the lifts by +-5 pp with a large cell-to-cell spread (diavong +24 pp in the bold package).

### B.3 Mechanism changes (engine required; NOT simulated; sizes are my estimate)

| Skill | Problem (measured) | Proposal | Size | Notes |
|---|---|---|---|---|
| thienco Thần Xúc Xắc | +-1 is worth $850 late, $137 early; used at round 3 | keep +-1; cadence (A); optional: "see the dice, choose any of the 3 squares total-1, total, total+1 **or** total+-2" (window +-2 = +12% value) | S (legalSkills offers more `opt`s, `doDiceSkill`, bot rule `botSkillPick`, text) | tests `tests/tycoon_skills_dice.js`, `tests/tycoon_legal.js`; ceiling +12-15% |
| sucdia Đi Đường Tắt | replaces the roll; negative lift (-2 to -4); used at round 1 | change the window: use it **after** seeing the roll (replace the move by 1-4 squares) so it becomes a second Thần Xúc Xắc; or `minSteps 2` | M | the roll-replace tag and the once-per-turn rule change; more tests |
| hoathach Hóa Vàng | 3.9% of V0, used at round 13 | amount grows with the round: `amountV0 x (1 + round / 20)` (5% at round 1, 12% at round 27) | S | a new param `scaleRound`; text |
| thienhang Lộc Trời | 67% never trigger (needs a money card) | add a second trigger: **passing Start** gives +10% of the salary (or the same 50% on the salary) | S-M | `hook payment` already exists for salary; check Phượng Hoàng / Siêu MC interaction |
| nhatban Sưu Tầm | 75% never trigger (a whole colour group) | pay when the player **owns 2 of a group of 3 or 3 of 4** (half the rate) and the rest on completion | S-M | changes the owner hook; text; Lab baseline |
| hoancot Bán Đúng Giá | 40% never trigger (needs a debt) | alternative trigger: the first rent of at least 15% of V0 is refunded by 50% | M | collides with kimdan (same payment hook): needs a priority decision |
| nguctrung Vượt Ngục | 52% never trigger (needs Côn Đảo) | trigger on any double instead of the exit from Côn Đảo | S | changes what the skill is |
| tamhuu Hội Quân | 83-91% never fires even in Team Mode | bot / V5 first (the rule needs a teammate on a buyable square) | - | do not change before V5 |
| dihinh Hoán Đổi | legal on 17.6 turns, unused 65% | V5 (bot rule), not a value | - | |
| mailo / thoikhong | too strong in every cell (+8 to +11, +4 to +16) | B2 queue: mailo-toll-6 and the `match` variant of thoikhong; after cadence the gap to the others narrows (PKrec: mailo +8.2, thoikhong +8.5) | - | keep the B2 order: V5 then B3 |

## C. Late-game acceleration

### C.1 Options simulated on patched engine copies (hex Solo; 3,000 games each, seed 24122803, limit 40 except `c6`; columns = means over games still running)

| Id | Rule (parameters) | Mean rounds | Bankr. / game | Rent / cash r21-30 | Txn / round r21-30 | P(leader changes) r21-30 | Bankr. / round r21-30 / r31-40 | P(leader at r20 / r30 wins) | Gini r30 |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|
| c0 | baseline | 27.8 | 1.38 | 13% | 1.89 | 10% | 0.102 / 0.075 | 60 / 67% | 0.50 |
| c1 | **rush 20**: rent x(1 + 0.10 x (round - 20)), cap x3 | 27.4 | 1.64 | 15% | 2.10 | 13% | 0.146 / 0.095 | 59 / 72% | 0.55 |
| c2 | rush 15, fast: step 0.15, cap x4 | 27.3 | 2.14 | 15% | 2.33 | 13% | 0.178 / 0.111 | 58 / 75% | 0.62 |
| c3 | salary fades: x max(0.3, 1 - 0.05 x (round - 15)) | 28.0 | 1.45 | 13% | 1.88 | 10% | 0.110 / 0.075 | 60 / 70% | 0.51 |
| c4 | events every 3 rounds, chance 1 | 27.2 | 1.29 | 12% | 1.93 | 11% | 0.100 / 0.067 | 59 / 66% | 0.49 |
| c5 | comeback: seats below 80% of the average net worth get salary x1.5 from round 10 | 27.8 | 1.28 | 13% | 1.88 | 11% | 0.097 / 0.067 | 58 / 64% | 0.49 |
| c6 | limit 30, last 8 rounds rent and tax x2 | 26.2 | 1.59 | 15% | 2.19 | 14% | 0.159 / - | 60 / 96%* | 0.57 |
| c7 | c1 + c5 + c4 | 26.8 | 1.44 | 15% | 2.12 | 13% | 0.134 / 0.100 | 58 / 68% | 0.54 |
| c8 | six Landmarks -> five from round 25 | 25.3 | 1.14 | 12% | 1.82 | 9% | 0.097 / 0.073 | 58 / 69% | 0.50 |
| c9 | c1 + salary fade from round 20 | 27.5 | 1.67 | 15% | 2.09 | 13% | 0.146 / 0.110 | 59 / 72% | 0.55 |
| c10 | **leader tax**: a leader with >= 1.25x the second richest pays 10% of its cash to the poorest foe when passing Start, from round 15 | 27.9 | 1.25 | 14% | 1.87 | 12% | 0.091 / 0.068 | 58 / 65% | 0.47 |
| c13 | stronger leader tax: 20%, gap 1.2, from round 10 | 28.2 | 1.12 | 15% | 1.86 | 14% | 0.083 / 0.067 | 56 / 64% | 0.43 |
| **c11** | **c1 + c10** (rush 20 + leader tax) | 27.6 | 1.55 | 16% | 2.10 | 14% | 0.135 / 0.104 | 57 / 70% | 0.53 |
| c12 | rush 15 fast + leader tax + comeback | 27.5 | 2.02 | 16% | 2.38 | 15% | 0.172 / 0.112 | 58 / 72% | 0.60 |

(* round 30 of a limit-30 game is the last round: the leader wins by definition.) Square Solo and hex Team 4 give the same pattern (c1: square bankruptcies per round r31-40 0.069 -> 0.126, Team 4 0.073 -> 0.135; `data/proposal-runs.md`).

Reading:
1. **Rent escalation (c1, c2) is the only simple lever that raises stakes late**: bankruptcy hazard +43% (c1) to +75% (c2) in rounds 21-30, +27% to +48% in 31-40, rent / cash +2 pp (c1), transactions +11% to +23%, lead changes +3 pp. It also makes the game **more decided** (p at round 30: 67 -> 72-75%) and the Gini higher: the leader owns the properties that collect the escalated rent. Faster and tenser, not more open.
2. **Catch-up rules (c5, c10, c13) are weak**: the leader at round 20 goes from 60% to 56-58% at best (c13), p at round 30 from 67% to 64-65%, with no extra stakes; lead changes +1 to +4 pp. They are cheap and safe, they cannot fix the snowball alone.
3. The combination **c11 (rush 20 + leader tax)** keeps most of the stakes (bankruptcies per round 0.135 / 0.104 against 0.102 / 0.075, rent / cash 16%, transactions +11%) with the decided-ness of the baseline (70% at round 30 against 72% for c1) and lead changes 14%: it is the best balance of the simple options. `c12` (bolder) pushes bankruptcies to 2.0 per game (+46%) and transactions to 2.38 per round but Gini to 0.60 and p(r30) to 72%.
4. Events (c4) and salary (c3) do nothing measurable (salary is 2-4x smaller than rent after round 10; the existing events are background noise): not worth a change, **unless** events are redesigned to carry stakes (e.g. an event only from round 20 that multiplies all rent, = c1 delivered as the rush event).
5. Shorter limit (the Lab data in analysis §1.1, `c6`): a 30-round limit with a "last 8 rounds" double stake ends 15% (square), 32% (hex Solo) and 47% (hex Team 4) of the games by the limit, with leader certainty 96% in the last round: the final phase is exciting only if the leader is not yet decided (p(r) at the start of the stake window is 60% in hex Solo, 80% in Team: low openness). Because 95% of long games end earlier, a rule tied to the limit helps mid and short games only; **tie the escalation to the round number** (c1), which works for every length option.
6. Landmark threshold (c8) shortens the game by 2.5 rounds (37% -> 15% of games reach round 30) and changes nothing else: it is a "faster" lever, not an "exciting" one, and the end of a Landmark game is already sudden.

### C.2 Options not simulated

| Option | Mechanism | Predicted effect on tempo | Size / files |
|---|---|---|---|
| Skill ultimates | at round 20 each skill gets a stronger form (e.g. phongtoa on all foes, thienco free choice, thoikhong twice per lap) | raises late activity and stakes (A4 "second wind" emulated: +1.4 active uses per seat, 1.13 / 0.92 acts per round in 11-30) | M-L (design of 21 variants, texts, UI) |
| Bankrupt assets to auction instead of the creditor | a bankrupt player's properties go to auction (aucOn) | reduces the snowball (p(r) down), keeps the market busy late (transactions up) | M (`liquidate`, `bankrupt` step, auction flow, tests) |
| Auction pressure | from round 20 an unowned property is auctioned at the start of each round | transactions up late; ends the "sold out market" sag | M |
| Sudden death | after the limit one more round pays rent x3, then richest wins | only touches the 5% (long) to 33% (mid) limit games | S, little value |
| Announce the end | banner "last 8 rounds" / "a player has 5 Landmarks" | no rule change; makes the end legible | S (UI only) |

## D. Recommended package

### D.1 Measured packages (hex Solo / square Solo / hex Team 4; seed 24122804, 2,500 games with lift, base bots)

| Package | Content | Active uses per seat | Acts per round r11-20 / 21-30 / 31-40 (hex Solo) | Median acts of an active skill / share >= 3 | Mean rounds | Bankr. per round r21-30 / r31-40 | Txn / round r21-30 / 31-40 | P(leader changes) r21-30 | P(leader at r20 wins) | Skills with lift >= 5 pp |
|---|---|---|---|---|---|---|---|---|---|---|
| base | - | 1.55 / 1.59 / 1.33 | 0.61 / 0.52 / 0.34 | 1.1 / 4% | 27.7 / 24.8 / 31.6 | 0.102 / 0.061 | 1.86 / 1.48 | 11% | 59% | 2 / 2 / 2 |
| `PKcad` (cadence only: R = 8 rounds, 4 from round 20, + `pace-pack-min` values) | A + B.2 | 4.03 / 3.49 / 3.98 | 1.32 / 1.19 / 0.91 | 2.7 / 56% | 28.6 / 25.1 / 31.9 | 0.097 / 0.062 | 1.89 / 1.46 | 10% | 57% | 4 / 3 / 7 |
| **`PKrec` (minimal, recommended)**: `PKcad` + c11 (rush 20, leader tax) | A + B.2 + C | **3.99 / 3.50 / 3.87** | 1.32 / 1.16 / 0.69 | **2.6 / 56%** | 28.4 / 25.0 / 31.2 | **0.130 / 0.107** | **2.12 / 1.85** | **14%** | **55%** | 4 / 3 / 8 |
| `PKmin` (cadence + the whole `pace-impact-mod` + c11) | bolder values | 4.06 / 3.56 / 3.90 | 1.33 / 1.19 / 0.75 | 2.7 / 57% | 29.0 / 25.6 / 31.4 | 0.131 / 0.102 | 2.07 / 1.78 | 13% | 54% | 5 / 8 / 11 |
| `PKbold` (cap 2, recharge 6 / 3 from 18, `pace-pack-bold`, rush 15 fast + leader tax + comeback) | bold | 5.82 / 5.18 / 5.18 | 1.49 / 1.23 / 0.73 | 3.8 / 75% | 29.7 / 25.9 / 29.8 | 0.175 / 0.109 | 2.34 / 1.82 | 14% | 51% | 8 / 10 / 11 |

`PKrec` against the targets: T1 median 2.6 (target 2.5) and 56% (50%): met; T2 (21-30 vs 11-20) 1.16 / 1.32 = 0.88 (target 0.9): nearly; stakes: rent / cash r21-30 16% (>= 15%) met; the bankruptcy hazard is still lower in 31-40 than in 21-30 (0.107 against 0.130, fewer players remain) so the "not below" target is missed, but it is +75% against the baseline 0.061 in 31-40; transactions 2.12 / 1.85 (>= 2.1 / 1.8) met; lead changes 14% (>= 13%) met; p(r20) 55% (<= 55%) met; mean rounds 28.4 (>= 26) met; guard: 4 / 3 / 8 skills with a lift >= 5 pp (hex Solo / square Solo / hex Team 4): the Team 4 count is above the limit of 5 (cadence on the control skills in Team Mode, two attackers against one team): check after V5, or give Team the longer cooldown (R + 2 for every skill).
`PKbold` doubles the harassment: 8 to 11 skills with a lift above 5 pp, diavong +24 pp: **do not recommend** except as a stress test.

### D.2 Recommendation and decision table for the approver

Minimal package (PKrec): **A (recharge 8 rounds, 4 from round 20, cap = `uses`)** + **the small values of `pace-pack-min` (hoathach 12%, thienhang +100%, nhatban 30%, hoancot 2 uses, nguctrung 3 uses / +5)** + **C11 (rent rush from round 20: +10% of rent per round, cap x3; leader tax 10% of cash to the poorest foe when the richest seat, at 1.25x the second, passes Start, from round 15)**.
Bolder variant: the minimal package with the cap raised to 2 and the cadence at 6 / 3 for the movement and economic skills only (not the attacks), rush from round 15 (step +15%, cap x4), plus the comeback rule (c5) and the engine-only items of B.3 / C.2 (bankrupt assets to auction, thienhang / nhatban / hoancot trigger changes); not measured as such.

| # | Change | Kind | Accept now? | Needs | Wait for V5? |
|---|---|---|---|---|---|
| 1 | `pace-pack-min` values (5 skills) | registry params + texts (numbers interpolate; recheck the `limits` / `when` sentences of hoancot and nguctrung where "uses" is spelled out) | **yes, if the approver lifts D17 (play first, tune later) now that U0 / U1 and the texts are merged**; effect on lifts is small (+1 to +3 pp) and safe | `tycoon-skills/skills.js` defaults, `texts.js`, rules hub, picker check, `node tycoon-skills/test/texts.js`, `tests/tycoon_skills_s5.js` (hoathach amount), `tests/balance_skillsim.js`, new skills-on Lab baseline, `balance/HISTORY.md` | no (values), but re-measure in B3 |
| 2 | Recharge cadence (A) | **engine + registry** (limit kind) | **yes as a decision; implement as one unit of size M** | §A.3 list: skills.js, engine.js (+ build), validate / skillsim / skillreport, texts.js (20 limit sentences), UI (limit text, status "recharging"), rules hub, 10 test files | the **value** of `every` and the cooldown classes: re-measure after V5 (bot timing changes the lifts) |
| 3 | Rent rush + leader tax (C11) | **engine** (new `BALANCE` keys `RUSH_FROM`, `RUSH_STEP`, `RUSH_CAP`, `LEADER_TAX_RATE`, `LEADER_TAX_GAP`, `LEADER_TAX_FROM`; patch drafted in `tools/protos.js`) | **decision for the owner**: it changes the skills-off game | `tycoon-hex/engine.js` (`evRent`, the Start branch of `moveBy`), build, **golden trace re-record for every board** (all games longer than 20 rounds change; say so in the commit), `tests/tycoon_balance.js`, `tests/tycoon_sim.js`, `tests/tycoon_team.js`, `tests/balance_*.js` fixtures with a balance hash, rules hub text, a banner in the UI ("Giờ cao điểm ×1,3"), bot `landScore` already reads `rentBase` | re-measure with Hard; escalation with a bot that buys better may differ |
| 4 | Comeback (c5), landmark threshold (c8), events (c4), salary fade (c3) | engine | **no** (weak / not exciting) | - | - |
| 5 | Control-skill durations, `diavong` chance, `cutRate`, `rentMult` | values | **no** (large spread, B1 / B2 / PKbold) | - | after V5 |
| 6 | Mechanism changes of B.3 (thienhang / nhatban / hoancot triggers, hoathach scaling, sucdia window, thienco window) | engine | **not yet**: first measure after 1-3; thienhang / nhatban / hoancot / nguctrung are "never usable" for 40-75% of the holders, so one of them is worth a unit of its own | per skill: skills.js, engine hook, texts, tests, sandbox | partly (bot) |
| 7 | mailo-toll-6, thoikhong variant | values / variant | queued by B2 (Q2, Q3) | see `docs/design/b2/decisions.md` | yes |
| 8 | dihinh, bequan, hoathach timing, tamhuu | bot rules | no (not a value) | V5 | **yes** |
| 9 | "Last 8 rounds" / "Landmark 5" banner | UI only | yes, cheap | `tycoon-hex/index.html` + build | no |
| 10 | Skill ultimates at round 20, auction pressure, bankrupt assets to auction | engine, new design | no (not measured) | design unit | - |

Order of work if accepted: 2 (cadence, because it also decides the texts and UI shape), then 1, then 3 (it needs the golden re-record, so do it after the other two have landed), re-measure all with `tools/run-measure.sh` and `run-proposals.sh` on fresh seeds, then B3.

## E. What I could not measure and the risks of this study

- Bot dependence: every skill number rests on the simple rules of `botSkillPick`; a smarter bot (V5) will both use the new charges better and may break the Team guard (§D.1).
- The recharge is emulated at round boundaries (a charge appears at the first commit of a new round); the engine version would do the same through `tickRound`, but the per-turn timing at the boundary is not identical, so counts may differ by a few percent.
- The harness measures skill activity and the paired lift, but not a human's perception of "more skills": 4 uses per match may feel like noise rather than excitement, and a stream of freezes can feel unfair. A playtest of the minimal package with humans is the real test.
- Late rules were measured on patched copies, with no UI: whether players accept a "rush hour" rent, and whether the escalation hurts the human who is behind more than the bot, is not measured. The leader-tax draft has no Team-specific rule (it taxes the richest seat, not the richest team).
- Hard bot: not measured with skills (it plays none); the strategic bot has its own debt and buy logic that may change how rent escalation works.
- Real time: turns per round is the only speed proxy.
