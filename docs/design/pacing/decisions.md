# Pacing decisions (approver, acting for the owner)

> **STATUS (2026-12-24):** The decisions stand; the numbers they cite were measured on engine `5501455` and are superseded by the P6 re-measurement. Round 3 harness follow-up is done (`tools/p0b-tables.js` G10 (c) by damage class, `data/p0b-tables.md` regenerated). See `README.md`.

Date: 2026-12-24. Approver: Fable 5.2. Inputs: `analysis.md`, `proposals.md`, `data/`, `tools/` (all uncommitted in `wip/pacing`, base `5501455`; repo HEAD `522e54a`).
Status: **decisions only; nothing implemented, nothing committed.** Every number is from the base computers (V5 not done) and is PRELIMINARY.

Owner directive: skills fire too rarely in a game of up to 40 rounds; some are too weak (e.g. +-1 square); make skills matter more; make the game faster and more exciting towards the end.

## 1. Verdict on the analysis

**Accepted as the basis for decisions.** Method is sound (observer-only tooling, patched copies instead of repo edits, fresh seeds per stage, limits stated).

Spot-check, fresh seed `77120931` (raw runs: `balance/runs/fable-chk-*`, git-ignored; observer check 10 of 10 hashes identical):

| Claim | Agent | My re-run |
|---|---|---|
| hex Solo long: mean rounds / median / reach round 40 / end by six Landmarks | 27.7 / 27 / 6% / 79% | 27.8 / 27 / 6.1% / 77% (1,200 games) |
| once-per-match actives that fire exactly once (0.99-1.00), all in rounds 1-10 | 10 of 14 | 10 of 14 (same ten) |
| activations per round, rounds 1-10 / 11-20 / 21-30 / 31-40 | 0.72 / 0.61 / 0.51 / 0.29 | 0.72 / 0.64 / 0.55 / 0.39 |
| holders who never see the passive fire: hoancot / nguctrung / thienhang / nhatban | 40 / 52 / 67 / 75% | 44 / 51 / 72 / 81% |
| dice model +-1: P(better) / gain per roll / rent per roll / late gain when better; +-2, +-3 | 58% / $309 / 314 -> 22 / $850; +12%, +15% | 58.1% / $309 / 314 -> 23 / $845; +12%, +15% |
| PKrec hex Solo: active uses per seat; median activations of an active skill | 1.55 -> 3.99; 1.1 -> 2.6 | 1.51 -> 3.92; 1.1 -> 2.7 |
| PKrec hex Solo: bankruptcies per round r31-40; lead changes r21-30; leader-at-20 wins | 0.061 -> 0.107; 11 -> 14%; 59 -> 55% | 0.067 -> 0.105; 10 -> 14%; 60 -> 57% |
| PKrec hex Team 4: skills with a lift of 5 pp or more | 2 -> 8 | 2 -> 9 (lift sd 2.6 -> 4.7; 1,000 games) |

Trusted: game length and end mix; activation counts and timing; "frequency, not range, makes a skill strong"; more charges up front only front-load (A5); tempo curves (stakes peak at rounds 16-20, market sold out, lead changes fall); rent escalation is the only simple lever on late stakes; events, salary and catch-up salary do nothing.

Shaky, read with care:
1. **Winner-change is not an impact metric: agreed.** A one-square move changes the winner in 72% of games (butterfly effect). Impact = paired lift in pp, money per activation, counterfactual value per decision.
2. **"More open" is not shown.** Leader-at-20 moved 60 -> 57% in my run, inside the noise (+-3 pp); P(leader at round 30 wins) did not move in Solo (67 -> 67%). The rush makes the end tenser (more bankruptcies, more rent), not more open.
3. **The guard "number of skills at 5 pp or more" is a bad guard.** It is inflated by noise (about +-3 pp per skill) and it contradicts the goal: a lift against "no skill" IS impact. Replaced in §2e by a fairness-between-skills guard.
4. The dice model is an upper bound for a perfect user (its rent per roll, $314, is above the roughly $270 actually paid per turn). "Removes about 93% of the rent" is over all rolls with perfect choice. The ranking (+-1 vs +-2 vs +-3 vs reroll) is reliable, the dollar level is not.
5. The recharge is a harness emulation at round boundaries; the class-based cooldown (R + 2) was never run; `nguctrung` in the package flips sign between cells (+2.6* hex Solo, -5.2* hex Team 4 in my run).
6. Everything is bot-only. Bots end 77-79% of long games by six Landmarks at about round 27. Whether humans do is unknown (owner question 3).

## 2. Decisions

### a) Activation target (median game of 27 rounds, not 40)

| Target | Value | Today (hex Solo) |
|---|---|---|
| Active-skill uses per seat (2 picks) | **4 to 6 per game** (floor 3.5, ceiling 6.5): one activation per seat every 5 to 7 rounds | 1.5 |
| Per active skill, per holder | median 2.5 or more; at least half of the active skills reach 3; no skill above 5 on average | 1.1; 4% |
| Shape | activations per round in rounds 21-30 at least 0.9x rounds 11-20; rounds 31-40 at least 0.6x | 0.84x; 0.5x |
| Passives meant to fire (hoancot, nguctrung, thienhang, nhatban) | at least 60% of holders see one trigger | 19 to 56% |
| Control ceiling (new metric) | a seat is frozen / sealed / blockaded at most 2 times per game on average | not measured |

### b) Cadence mechanism: recharge by table rounds

**Chosen: a new limit kind `per: 'recharge'`.** A spent charge returns `every` table rounds after the last use; from round `lateFrom` it returns after `lateEvery`; cap = `uses`.

- Defaults v1: **8 rounds, 4 rounds from round 20, cap 1.** Control class (dinhthan, phongan, phongtoa, diavong): **10 / 5**. The class split is PROVISIONAL until task P0 measures it; all four numbers are registry params with ranges.
- Applies to every `per: 'match'` skill (actives and the limited passives). Unchanged: thoikhong (per lap), mailo, tamlinh (no limit), thienhang (per lap), nhatban (per group).
- Rejected: more charges up front and charges scaling with the length option (bots burn them by round 10; the limit is reached in 5% of games); per lap (needs no engine work, but a lap is 6 rounds on hex and 4.6 on square, so 4.5 to 6 uses including control skills, board-dependent, no late acceleration); refill at fixed rounds (nothing after round 30); "no skill in the first 5 rounds" (a bot problem, belongs to V5).

Impact of the change:

| Area | What changes |
|---|---|
| Registry | `tycoon-skills/skills.js`: limit kind, params, per-seat state, `tickRound` returns recharged skills, cross-checks |
| Engine | `tycoon-hex/engine.js`: `skillRound` emits a `recharge` step; then `node tycoon2/build.js`. No change with skills off |
| Texts | `tycoon-skills/texts.js`: the limit sentence of about 20 skills ("dùng lại sau N vòng; từ vòng 20 sau N/2 vòng"); `tycoon-skills/test/texts.js` |
| UI | `tycoon-hex/index.html`: `SKILL_LIMIT`, `skTip`, a "còn N vòng" badge on the skill bar and on the seat cards; picker card |
| Rules page | section Kỹ năng of the rules hub |
| Animation (U2) | one new step kind `recharge` (small pulse); U2 must ignore unknown step kinds until then |
| Sandbox | show the cooldown counter and allow advancing the round |
| Tests | `tycoon-skills/test/skills.js`, `tests/tycoon_skills_*.js`, `tests/tycoon_skills_room.js`, `tests/balance_skillsim.js`, `tests/balance_skillreport.js`, `tests/ui_skills.js`; `tests/tycoon_golden.js` must stay identical for skills off and for skills on with empty picks |
| Lab | `balance/skillsim.js` limit invariant, `skillreport.js`, new skills-on baseline, `balance/HISTORY.md` |

### c) Skill values

**Change now (same unit as the text sync of the cadence):** `hoathach.amountV0` 0.05 -> **0.12**. Nothing else.

**Not now:**
- thienhang +100%, nhatban 30%, hoancot 2 uses: measured effect is nil because the trigger is rare; a value change would only churn the texts. They go to the trigger-redesign unit (P5). hoancot's single-use rule was pinned in `522e54a` and stays.
- nguctrung 3 uses / +5: sign flips between cells. After V5.
- Control durations, diavong chance, `cutRate`, `rentMult`, kimdan `refundRate`, sucdia: after V5 (large spread between cells).
- dihinh, bequan, hoathach timing, tamhuu: bot rules, V5.

**Thần Xúc Xắc: keep +-1.** It is weak by rhythm, not by value: one use at round 3 is worth about $230; the same use late is worth about $850. With the recharge its lift goes from +2.5 to +7.4 pp (hex Solo) and +9.8 pp in my Team 4 run, i.e. it becomes a top-three skill. Rejected: +-2 / +-3 (12 to 15% more value, no better lift in B1 / B2), free choice among 3 to 5 squares (same ceiling, engine work), redo after seeing the landing (that is Đổi Vận; and the skill is already used after the dice are shown). If it still feels weak after a playtest, the next lever is its cooldown (6 / 3), never the range.

**Q2 (Đổi Vận variant) and Q3 (mailo-toll-6): keep separate, both still after V5.** One amendment to Q2: its `match` variant (1 or 2 uses per match) now goes against the direction; the variant to measure becomes "thoikhong on the recharge kind (6 / 3)". Q3 is unchanged (mailo is still +6 to +8 pp under the cadence).

### d) End-game acceleration

**Skills-off base rules: NO change now.** Reasons: it re-records the golden traces of every board and invalidates the Lab baselines and the banker evidence the day Q1 landed; the evidence is bot-only and shows a tenser end, not a more open one; the owner has not yet played the skills build (D17); and an opt-in rule costs almost the same and is reversible.

What is done instead:
1. **Inside skills:** the faster late recharge (4 rounds from round 20). Late activity goes from 0.3-0.4 to 0.7-0.9 activations per round in rounds 31-40.
2. **Optional table rule "Giờ cao điểm"** (like mortgage / auction / loan): from round 20 rent +10% per round, cap x3. Engine default OFF; the key on `G` exists only when the rule is on, so every existing trace stays byte-identical. Works with or without skills.
3. **UI-only end signals:** "còn N vòng" and "X đã có 5 Biểu tượng". After U2 merges.
4. **Not built:** richest-pays-poorest (weak: +1 pp lead changes; taste; undefined for teams; owner question 2), events, fading salary, catch-up salary, five Landmarks, shorter limit and "last N rounds" rules (tied to a limit that 5% of long games reach).
5. **Backlog, design first:** bankrupt assets to auction (the only idea aimed at the snowball; prototype it in the harness), late "ultimate" skills, auction pressure.

Recommendation to the owner in one paragraph: the end of the game is slow because the market is sold out and the leader is known by round 20, not because rent is too low. Escalating rent makes the last rounds bloodier (bankruptcies per round +60 to +75% late) but leaves the leader's win chance where it was, so on its own it is "faster", not "more exciting". The cheap, safe step is to let skills come back faster late and to offer the rent rush as a switch you can try at the table; changing the default game should wait until you have played both and the stronger bot can confirm the numbers. The cost of this caution: the default game without the switch keeps its quiet last third.

### e) Guards for every accepted change

Measured on hex Solo, square Solo and hex Team 4, at least 2,500 paired games per cell, fresh seed, base bots; repeated after V5.

| # | Guard | Limit |
|---|---|---|
| G1 | Fairness between skills: a skill's lift minus the median lift of all skills | at most +6 pp; mailo and thoikhong may not rise above today's lift by more than 1 pp |
| G2 | No harmful skill | no lift with a 95% interval entirely below -3 pp |
| G3 | Spread (sd of lifts) | at most 4.5 Solo, 5.0 Team |
| G4 | Control received per seat and game (freeze, seal, blockade) | mean at most 2.0, 95th percentile at most 4 |
| G5 | Bankruptcies per game | at most +25% against the baseline; hazard in rounds 31-40 not below the baseline |
| G6 | Length | mean rounds 26 to 30 (hex Solo) |
| G7 | Openness (default-on changes) | P(leader at 20 wins) at most baseline + 1 pp; at round 30 at most + 2 pp; lead changes in rounds 21-30 not below the baseline |
| G8 | Skills-off game | golden traces byte-identical on every board; skills on with empty picks identical |
| G9 | Characters and seats | no character's win rate moves by more than 2 pp; no seat-position bias in activations |

## 3. Work plan

| # | Task | Files / tests / docs | Parallel? |
|---|---|---|---|
| P0 | Harness only: per-skill cooldown classes, the control-received metric, runs: uniform 8 / 4 vs classed 10 / 5 vs thienco 6 / 3, hoathach-only values, thoikhong on recharge; add square Team 4 and hex Team 6 | `docs/design/pacing/tools/`, `data/`, candidate files; no engine file | yes, now (pacing worktree) |
| P1 | Cadence, engine part | `tycoon-skills/skills.js`, `tycoon-hex/engine.js`, build, `tycoon-skills/texts.js`, tests and Lab files of §2b; hoathach 12% in the same unit. **No edit of `tycoon-hex/index.html`** | develop now in a new worktree; **merge after U2** (the build rewrites the generated `index.html` files) |
| P2 | Cadence, UI part: limit text, cooldown badge, rules hub, picker, `recharge` animation step, sandbox counter | `tycoon-hex/index.html` (+ build), `tests/ui_skills.js`, `ui_overlap.js`, `mobile_ui.js` | after U2 / U2b / sandbox merge, based on them; one agent on that file at a time |
| P3 | Optional rule "Giờ cao điểm" | engine `opts` + `BALANCE` keys `RUSH_FROM` / `RUSH_STEP` / `RUSH_CAP`, `tests/tycoon_balance.js`, one added golden set with the rule on; lobby switch, banner, rules text | engine part parallel to P1 (different functions, merge after P1); UI part with P2 |
| P4 | End signals (UI only) | `tycoon-hex/index.html` | with P2 |
| P5 | Trigger redesign of the four rare passives: design + harness prototype first | `proposals.md` B.3, `tools/protos.js` | design now; engine after P1 |
| P6 | After V5 (B3): re-measure all, freeze cooldown numbers, Q2, Q3, control durations, sucdia, nguctrung, bot-limited skills, Team guard, whether the rush becomes default | `docs/design/b2/decisions.md` queue | needs V5 |

**First measurable milestone (M1):** P0 done, then P1 merged: on the merged build, 3 cells x 2,500 games on a fresh seed show active uses per seat of 3.5 or more, median activations of an active skill of 2.5 or more, rounds 21-30 at least 0.85x rounds 11-20, guards G1 to G9 pass, golden green. Then the owner plays it on port 3700.

Needs V5 first: the final cooldown numbers, every control-skill value, Q2 / Q3 defaults, sucdia / dihinh / bequan / tamhuu, and any default-on end-game rule.

Roadmap note for the main session: this amends D17 for one package only (cadence + hoathach + the optional rule), at the owner's explicit request; all other tuning stays after the UI and V5.

## 4. Questions for the human owner

1. **Base game:** do you accept that the default game (skills off too) gets escalating rent from round 20? My answer for now is no: it ships as a switch, off by default. You decide after playing with it.
2. **Richest pays poorest:** do you want a "tax the leader" rule at all? Measured effect is small; it is a matter of taste.
3. **Real game length:** how do your games with people end, and at which round? Bots finish 77% of long games by six Landmarks at about round 27; if people reach round 40, the targets shift.
4. **Control skills:** is being frozen or sealed 2 to 3 times in a game fun or annoying? This sets the cooldown of that class.
5. **Late "ultimate" forms of skills** (stronger version from round 20): worth a design unit of about 21 variants? Parked for now.
6. **Thần Xúc Xắc** after you play it with the recharge: still too weak?

Decided without the owner: targets, the recharge mechanism and its provisional numbers, hoathach 12%, postponing every other value, keeping +-1, the guards, the order of work.

---

# Round 2 (2026-12-24, after P0 and the owner's answers)

Approver: Fable 5.2. Inputs: `p0-report.md`, `data/p0-tables.md`, `data/p0-scale-tables.md`, `data/length-levers.md`, `data/p0-richest.md`, the owner's answers below. Status: **decisions only; nothing implemented, nothing committed.** P1 (recharge 8 / 4, control class 10 / 5, hoathach 12%) is being merged by a separate approver run and is not changed by anything here. Base bots only, PRELIMINARY.

Owner answers applied:

| Round-1 question | Owner | Consequence |
|---|---|---|
| Q1 rent escalation in the base game | **No rent escalation** | The optional rule "Giờ cao điểm" (old P3) is dropped completely, also as a switch |
| Q2 richest pays poorest | **No** (fair play) | Dropped; stays out of every package |
| Q3 real game length | Median 33-35 rounds; a good game ends after round 20, some reach 40 | New length target, §R2.1; G6 rewritten |
| Q4 control skills | Frozen / sealed 2-3 times a game feels normal | Control class 10 / 5 stays; G4 mean limit 2.0 stays, the 95th percentile limit becomes 5 when the long win target is on |
| Q5 skills stronger late | Only if uniform for ALL skills, balanced, and a hit never means a loss regardless of wealth | §R2.3 |
| Q6 Thần Xúc Xắc | Keep; judge later by win rate | Unchanged: +-1, 8 / 4. Watch item: it is the main cause of G1 failures on the square board (+11.5 pp) |
| General | No base-rule change without need | Every base-rule item below is marked **NEEDS OWNER** |

## R2.1 Game length: how to reach a median of 33-35 rounds — NEEDS OWNER

Facts (P0 §3): the win thresholds are the only lever that moves the median by more than 1 round without raising the bankruptcy hazard. Economy levers move it by +-1; less start cash reaches it only with 50-60% more bankruptcies; the round limit does nothing. The P1 cadence adds +1 round.

| Cell | Today (with P1) | Lever | Result (median / mean; before round 20; reach 40) |
|---|---|---|---|
| hex Solo | 28 / 28.5; 9%; 9% | `LANDMARK_WIN` 6 -> 7, `GROUP_WIN` 2 -> 3 | **34 / 33.1; 2%; 25%** |
| hex Team 4 | **33 / 32.3; 3%; 22%** (already on target) | same lever | 37 / 35.2; 1%; 40% (overshoots) |
| hex Team 6 | mean 29.8 | not run | unknown |
| square Solo | 25 / 25.2; 19%; 3% | 5 -> 6, 3 -> 4 | 30 / 29.9; 6%; 12% |
| square Solo | | 5 -> 7, 3 -> 4 | 32 / 32.1; 4%; 22%; bankruptcies per game 2.02, G3 fails (sd 4.6) |

**Recommendation (one):** ship the higher win target as a **table option "Mục tiêu thắng"** (Chuẩn / Cao), built so that the engine default is today's rule, and make "Cao" the lobby default for **hex Solo only**, after the owner has played it once.

| Board / mode | "Chuẩn" (today) | "Cao" | Recommended lobby default |
|---|---|---|---|
| hex Solo | 6 Landmarks, 2 colour groups | **7, 3** | **Cao** (NEEDS OWNER) |
| hex Team (4 and 6) | 6, 2 | 7, 3 | Chuẩn: Team 4 is already at median 33; Team 6 to be measured |
| square Solo and Team | 5, 3 | **6, 4** | Chuẩn: the square board stays the quick board (median 25; 30 with "Cao") |

Why an option and not a changed constant:
1. With the option off no trace changes: golden stays byte-identical on every board, the Lab baselines and the banker-rate evidence of Q1 stay valid. A changed constant re-records about 90% of all traces and re-runs every baseline.
2. One mechanism covers the Solo / Team / board differences. A single new constant would overshoot Team 4 (37) and undershoot square (28).
3. It is reversible, and the owner can compare both at the table before the default moves.
4. It settles the open point below without a rule being changed first.

Why not `LANDMARK_WIN` 5 -> 7 on square: a 40% higher target, 2.0 bankruptcies per game, the lift spread fails G3 and the leader at round 30 wins 80%. Not worth it to move a board that is short by design.

Known cost of "Cao" on hex Solo (bots): about 3 more rounds in the already decided tail (decided-to-end 8.7 -> 11.6 rounds, 31% -> 36% of the game), bankruptcies per game 1.38 -> 1.84 at an unchanged hazard per round (0.073), so bankrupt players wait longer; P(leader at round 30 wins) 68 -> 71%. No measured lever against the tail remains after the owner's answers (rent escalation and leader tax are dropped).

Open point that decides whether anything must change at all: the bots end 77% of long games by six Landmarks at about round 27. **If 33-35 is what the owner already sees with people under today's rules**, the game needs no change and "Cao" would push human games to 40+; then the option stays off by default and the Lab calibrates its bots instead. If 33-35 is where the owner wants the default game to land and today's human games are shorter, "Cao" becomes the hex Solo default.

Decided without the owner: build the option (default off, no base-rule change), after the confirming run P0b. **NEEDS OWNER:** the lobby default per board and mode (questions O1-O3 in §R2.7).

## R2.2 Square-board cadence: 8 / 4 stays (no per-board cadence)

**Decision: one cadence for both boards: default 8 / 4, control class 10 / 5** (what P1 merges). The recommendation of P0 (7 / 3 on square) is **not accepted now**.

Reasons:
1. The square board misses the floor of 3.5 uses only because its games are shorter. Per 10 rounds played it is equal to hex: 1.34 (square Solo) against 1.36 (hex Solo). The floor was written for a 27-round game; M1 is restated as a rate in §R2.5.
2. 7 / 3 does not fix what is actually low: square Team 4 stays at 3.38 under W7 (still below 3.5), and thienco, already the G1 outlier on square at 8 / 4 (+11.5 pp), reaches +16.0 pp when it recharges faster (TC63).
3. The registry and the limit sentence in `texts.js` are shared by both boards; a per-board cadence adds a per-board param set, two wordings of 20 texts and a second rules-hub paragraph for +0.24 uses per seat.
4. The combination "default 7 / 3 + class 10 / 5" was never run (W7 had class 9 / 4, which breaks G4 in Team 4).

Confirming run: not needed for this decision. The variant X73 (default 7 / 3, class 10 / 5; square Solo and square Team 4) is added to P0b as information only and is decided in P6 with the other cadence numbers. It may win only if both square cells reach 1.3 / 1.15 uses per 10 rounds with G1 not worse than V1 by more than 1 pp, G4 passing, and thienco's lift not above V1 + 2 pp.

## R2.3 Late-game uniform scaling: NO-GO now; single-hit rule: guard yes, engine clamp not now

**Scaling (10% per 5 rounds after round 20, cap x1.4): NO-GO, parked until P6.**

1. It does not meet the owner's first condition. Below x1.5 the integer params (`turns`, `delta`, `laps`, `shields`, `maxExtra`, `maxRounds`) do not move at all, so the control and movement skills gain nothing while the money skills gain 20-40%; thoikhong, nhatban and hoancot have nothing to scale. That is uniform in the formula and not in the effect. At x1.5 and above the integers double at once (a freeze of 2 turns, dice +-2), which is a favourite by accident and breaks G1 (SC2).
2. The benefit is small: money per late activation +20-30%, no tempo metric moves, length and end mix unchanged.
3. The cost is not small: every skill text and tooltip shows a number that changes with the round; picker, rules hub and sandbox must explain it.
4. **The uniform late boost already exists: the halved recharge from round 20** (8 -> 4, 10 -> 5). It doubles the late frequency of every recharge skill by the same factor, whatever its param type. With §R2.4 Đổi Vận gets the same boost. Still without a late boost: mailo, tamlinh (no limit), thienhang (per lap), nhatban (per group); mailo is the strongest skill, the other two belong to the trigger redesign (P5).

Reopen in P6 only with a design that is uniform in effect (for example a late cap of 2 charges for every recharge skill), measured with V5 bots, after the owner has played the cadence.

**"A hit must not decide regardless of wealth": accepted as a hard guard (G10), no engine clamp now.**

| Limit (per cell, rounds 20-40, victim = richest unit) | Limit | Measured under P1 cadence |
|---|---|---|
| P(loses within 10 rounds if hit) minus P(if not hit), 95% upper bound | at most +3 pp | +1.2 to +2.1 pp: pass |
| Mean net-worth swing of a hit over 2 rounds | at most 5% | 0.4-2.5%: pass |
| **Marginal** damage of one hit (what the skill adds, not the payment it rides on), share of the victim's own net worth at that moment | at most 15% | not measured in this form (P0b) |

Why no clamp in the engine now: the 34% maximum in P0 is the whole multiplied Landmark rent measured against the table's median net worth. The part tauhoa adds is `rentMult - 1` = 0.2 of the base rent, i.e. one sixth of that payment (about 6% of the median net worth); it can pass 15% of the victim's own net worth only when the base rent alone is above 75% of it, and then the rent decides, not the skill. tietlo cuts 50% of one salary, which is far below the limit. A runtime clamp would add engine code, a telemetry branch and a text clause ("tối đa 15% tài sản") for a case the current values cannot reach.

Binding rule instead: **a clamp at 15% of the victim's net worth becomes mandatory in the same unit as any change that raises `tauhoa.rentMult` above 1.3 or `tietlo.cutRate` above 0.5, any new skill that takes money as a share of a payment, or any late scaling.** P0b measures the marginal-damage maximum per skill; if it is above 15% for any skill at today's values, the clamp for that skill goes into P1b.

## R2.4 Đổi Vận (thoikhong) on the recharge kind 6 / 3: GO (amends Q2)

**Decision: thoikhong moves from `per: 'lap'` to `per: 'recharge'`, 6 rounds, 3 from round 20, cap 1.** Not waiting for V5. Own small unit (P1b) after P1 is merged. The `match` variant of Q2 is dead.

1. It only lowers or keeps the strongest skill: lift +16.9 -> +8.7 pp (square Solo), +10.4 -> +8.4 (hex Team 4), +7.9 -> +7.3 (hex Solo). G1 allows no rise for thoikhong, and none is measured.
2. The feel hardly changes: uses per holder 2.7 / 3.3 / 2.7 -> 2.5 / 2.4 / 2.5 (hex Solo / square Solo / hex Team 4).
3. It removes a board dependence: a lap is 6 rounds on hex and 4.6 on square, which is why the skill is twice as strong on square today.
4. It puts every limited active skill on one limit kind, one sentence and one badge, and gives Đổi Vận the same late boost as the others (the owner's uniformity condition).

Conditions: the number is PRELIMINARY like all cadence numbers (re-measured in P6). Acceptance of P1b on the real engine implementation (not the emulation), 5 cells, 2,500 paired games, fresh seed: thoikhong lift not above its lap-kind lift on the same seed + 2 pp in any cell and not above it pooled over the cells; uses per holder 2.0-3.5; golden identical with skills off and with empty picks. If it fails, thoikhong stays on `lap`. Text sync (texts.js, rules hub, picker, skill bar) in the same unit. Note for the main session: update the Q2 line of `docs/design/b2/decisions.md`; Q3 (mailo-toll-6) is unchanged, after V5.

## R2.5 Guards rewritten

Replaces G5, G6 and G9 of §2e; G1-G3, G8 unchanged. Baseline = the unchanged game on the same seed.

| # | Guard | Limit |
|---|---|---|
| G5 | Bankruptcies | (a) hazard per round over the whole game within 0.85x-1.15x of the baseline; (b) hazard in rounds 31-40 at least 0.85x of the baseline, judged on at least 5,000 games (two seeds pooled; at 2,500 games a ratio of 0.88-0.90 is noise); (c) per game: at most +25% for a change not meant to change length; with the win target "Cao" at most 2.0 per game in Solo, and the share of seat-rounds spent bankrupt at most baseline + 5 pp (new metric, P0b) |
| G6 | Length (median is the gated number, per cell) | Change not meant to change length: median within +-1 round of the baseline. Win target "Cao", hex Solo: **median 33-35**, mean 31.5-35, ended before round 20 at most 5%, reaching round 40 between 10% and 30%, decided-to-end share at most 38% of the length. Hex Team 4 at "Chuẩn": median 32-35, reaching round 40 at most 30%. Square and hex Team 6: reported, no limit until the owner sets a target (O3) |
| G9 | Characters and seats | (a) no character's win rate moves with z at or above 3 in any cell; (b) pooled over the cells of one board, no character moves by more than 3 pp with z at or above 2; (c) the binding 2 pp check runs once, before the cadence numbers are frozen (P6): 8,000 base games per cell; (d) activations per seat position within +-10% of the mean, win rate per seat position within +-3 pp of the baseline |
| G10 (new) | Victim fairness | the three limits of §R2.3 |

Amendments from P0, accepted:
- **G4:** mean at most 2.0 unchanged; 95th percentile at most 4, and at most 5 when the win target "Cao" is on (longer game; the owner calls 2-3 hits normal).
- **G1 / G7:** the noise-aware tests of P0 §0 are accepted as the implementation (the "+1 pp" and "+1 / +2 pp" limits are below the noise at 2,500 games); the literal limits are tested with G9 (c) in P6.
- **M1 restated:** active uses per seat per 10 rounds played at least **1.3 in Solo and 1.15 in Team** (replaces the absolute 3.5, which was written for 27 rounds; P1 values: 1.36 hex Solo, 1.34 square Solo, 1.23 hex Team 4, 1.18 square Team 4, 1.22 hex Team 6: all pass); median activations of an active skill at least 2.5 on hex and at least 2.0 on square; activations per round in rounds 21-30 against 11-20 **not below the baseline's own ratio minus 0.05** (replaces 0.85x: the ratio measures how many games are still running; baseline 0.87 hex Solo, 0.71 square Solo).
- G1 still fails in square Solo (thienco) and hex Team 4 (dieuthu) under P1. Accepted for the P1 merge as a known, noise-level item with base bots (gap 6.9-9.4 against a limit of 6, interval +-4); it is a blocking item for P6, not for P1.

## R2.6 Revised plan (replaces P2-P6 of §3; P0 done, P1 in merge)

Roles: dev = one developer agent in its own worktree; review = independent read-only cross-review; Fable = approval and local merge; owner = the human. At most 4 agents at once; one agent at a time on `tycoon-hex/index.html` and on anything followed by `node tycoon2/build.js`.

| Order | # | Task | Files / tests | Owner | Starts when |
|---|---|---|---|---|---|
| 1 | P0b | Confirming runs, harness only. (a) win target: hex Solo 7 / 3 on two fresh seeds (5,000 games pooled), hex Team 4, hex Team 6 and square Team 4 at "Chuẩn" and "Cao", square Solo 6 / 4, all on the P1 cadence, with the new G5 / G6 and the seat-rounds-bankrupt metric; one cell with the mixed bot profiles as a sensitivity check; (b) G10 marginal damage per skill against the victim's own net worth; (c) X73 on the two square cells (information) | `docs/design/pacing/tools/`, `data/`, a `p0b-report.md`; no engine, registry, text or UI file | dev (pacing worktree) -> Fable | now |
| 2 | P1b | Đổi Vận on the recharge kind 6 / 3 (+ a clamp only if P0b (b) demands it) | `tycoon-skills/skills.js`, `tycoon-skills/texts.js`, `tycoon-skills/test/*`, `tests/tycoon_skills_*.js`, `tests/balance_skillsim.js`, Lab baseline, `balance/HISTORY.md`; no `index.html` edit | dev (new worktree on the post-P1 HEAD) -> review -> Fable | P1 merged |
| 3 | P3 (new content) | Table option "Mục tiêu thắng", engine part: the thresholds are read from `G` when the option is on (`opts` key; absent = today's constants, so existing traces stay identical); `winCheck`, `goalsOf`, `lenHint`, `botAucMax`, the strategic bot's goals; values per board and mode from the table in §R2.1 | `tycoon-hex/engine.js`, `tycoon2/maps.js`, `tycoon2/build.js`, `tycoon-bots/`, `tests/tycoon_golden.js` (unchanged traces + one added set with the option on), `tests/tycoon_balance.js`, `tests/tycoon_team.js`, Lab `--opts` | dev -> review -> Fable | P0b accepted and P1b merged |
| 4 | P2 | Cadence UI: limit text, cooldown badge (also for Đổi Vận), rules hub, picker, `recharge` animation step, sandbox counter | `tycoon-hex/index.html` (+ build), `tests/ui_skills.js`, `ui_overlap.js`, `mobile_ui.js` | dev -> review -> Fable | U2 / U2b merged, P1b merged |
| 5 | P3-UI + P4 | Lobby switch "Mục tiêu thắng" (default "Chuẩn" everywhere), win-progress bars and rules text from the live thresholds; end signals "còn N vòng", "X còn 1 Biểu tượng nữa" | `tycoon-hex/index.html` (+ build), UI tests | the P2 agent's successor, same file queue -> review -> Fable | P2 and P3 merged |
| 6 | Playtest | The owner plays cadence + Đổi Vận + "Cao" on port 3700 and answers O1-O3 | - | owner | step 5 merged |
| 7 | P3-default | Lobby default "Cao" for hex Solo (and whatever O2 / O3 say) | lobby default only; engine default untouched | Fable applies **after the owner's yes** | O1 answered |
| 8 | P5 | Trigger redesign of the four rare passives: design + harness prototype | `proposals.md` B.3, `tools/protos.js` | dev (design may start now if an agent slot is free) | engine part after P3 |
| 9 | P6 | After V5: re-measure everything; freeze cadence numbers (incl. X73 and Đổi Vận 6 / 3); binding G1 / G9 at 8,000 games; Q3; control durations, sucdia, nguctrung, bot-limited skills; reopen late scaling only with a uniform-in-effect design; thienco win rate (Q6) | `docs/design/b2/decisions.md` queue | dev -> Fable; owner for defaults | V5 done |

Dropped: "Giờ cao điểm" (old P3), richest-pays-poorest, late scaling as measured, per-board cadence, the engine clamp at today's values. Backlog, design only, not started: bankrupt assets to auction (the only remaining idea against the decided tail; it is a base-rule change, so it needs the owner before any prototype leaves the harness).

Milestone M1 (unchanged in spirit): on the merged P1 build, 3 cells x 2,500 games on a fresh seed, with M1 and the guards as restated in §R2.5.

## R2.7 Questions for the owner (each with the approver's recommendation)

| # | Question | Recommendation |
|---|---|---|
| O1 | Is 33-35 rounds what your games with people reach today, or where you want the default game to land? If the second: may hex Solo default to 7 Landmarks / 3 colour groups (as the lobby option "Mục tiêu thắng: Cao", after you have played it)? | If people already reach 33-35: change nothing, keep the option off. Otherwise **yes**, hex Solo defaults to "Cao"; the engine default and all traces stay as they are |
| O2 | Team Mode: keep 6 / 2 as the default? | **Yes.** Team 4 is already at median 33; 7 / 3 would give 37 with 40% of games reaching round 40 |
| O3 | Square board: should it also aim at 33-35, or stay the quick board? | **Stay quick** (median 25; "Cao" = 6 / 4 gives about 30 for those who want it). 7 / 4 is not recommended |
| O4 | With "Cao" a bankrupt player waits about 3 rounds longer and bankruptcies per game rise by a third (same risk per round). Acceptable? | Acceptable for now; judge it in the playtest. The only fix on the list (bankrupt assets to auction) is a base-rule change and stays in the backlog |

Decided without the owner in this round: one cadence for both boards (8 / 4), no late scaling now, G10 without an engine clamp, Đổi Vận 6 / 3, the rewritten guards and M1, building the win-target option with default off, the plan order.

---

# Round 3 — tietlo (2026-12-24, after P0b §4)

**Decision: no engine clamp for tietlo (Chặn Lương). G10 (c) is restated by damage type. Amends the last sentence of the binding rule in §R2.3 ("the clamp for that skill goes into P1b").**

Facts (P0b §4 and `data/p0b-raw/*-hits.csv`, 12 runs, recomputed by the approver):

| | tietlo | tauhoa |
|---|---|---|
| Solvent hits above 15% of the victim's own net worth | 1.2-2.9% per run | 0.7-1.7% |
| Maximum | 46-49% | 19.3-19.9% (algebraic bound 20%) |
| Who | net worth about $670, cut $150, round 23 on average | base rent above 75% of the net worth |
| Hit sizes | $150 in 91-92%, $300 (doubled salary) 8%, $600 0.2% | 0.2 x rent |

Why no clamp:

1. **tietlo withholds income, it takes nothing the victim owns.** `salaryCut` (`tycoon-hex/engine.js`) runs inside the salary payment: the victim still receives at least 50% of that salary, so the salary event alone always raises his net worth (first row of the hits file: 6,700 -> 6,850). The cut cannot bankrupt anyone and cannot lower a net worth. The ratio passes 15% only because the denominator is small, not because the hit is large; the hit is the same $150 for the richest and the poorest player. That is the owner's rule kept, not broken: the effect does not depend on wealth and never means a loss.
2. A clamp at 15% of the victim's net worth would make the skill weaker against poor players only. That is a wealth-dependent rule (a small rubber band) and a text clause ("tối đa 15% tài sản của mục tiêu") the caster cannot evaluate at the table, for 1.2-2.9% of the hits.
3. Measured effect of the clamp `cut = min(cut, 15% of net worth, rounded down to $10)` replayed on the recorded hits: 2.0-2.5% less tietlo money on hex, 3.8-4.4% on square. tietlo's lift is +1.4 to +4.2 pp with an interval of +-2.3 to +-3.3 pp, so the clamp would change no measured lift and no guard other than (c) itself. Cost: engine + `tycoon2` build + a new set of skills-on traces + texts, rules hub, picker, sandbox, tests.
4. G10 (a) and (b) pass in every cell (P0b §2): hits on the richest unit do not raise his chance to lose.
5. tauhoa would still fail the literal maximum (19.9%), so (c) has to be restated in any case; a percentile (p99.9) or "exclude near-bankrupt victims" would hide the tail instead of explaining it.

**G10 (c) restated (replaces row 3 of the table in §R2.3):**

| Damage type | Skills today | Limit |
|---|---|---|
| (c1) Add-on to a payment the victim owes anyway | tauhoa | by construction: add-on at most 20% of the base payment (`rentMult` at most 1.2). Measured, solvent victims, per cell: at most 2% of the hits above 15% of the victim's net worth and maximum at most 20%. P0b: 0.7-1.7%, 19.3-19.9%: **pass** |
| (c2) Share of an income withheld | tietlo | by construction: the victim keeps at least 50% of that income (`cutRate` at most 0.5), so the event never lowers his net worth. The 15% ratio is reported, not gated. P0b: **pass** |
| (c3) Money taken out of what the victim already owns | none | at most 15% of the victim's net worth per hit, enforced by an engine clamp in the same unit that adds such a skill |

Binding rule (replaces the one in §R2.3): an engine clamp at 15% of the victim's net worth is mandatory in the same unit as any change that raises `tauhoa.rentMult` above **1.2** (was 1.3) or `tietlo.cutRate` above 0.5, any late scaling of either, or any new skill of type (c3). The two params keep their registry ranges; the Lab candidate check must refuse values above these without the clamp (add to P6).

Harness follow-up (DONE 2026-12-24; no new run; small): `tools/p0b-tables.js` prints G10 (c) per type as above (c1: share over 15% and maximum against 2% / 20%; c2: `cutRate` at most 0.5, ratio as information); regenerate `data/p0b-tables.md`; `p0b-report.md` §2 row G10 (c) becomes "pass (restated, Round 3)". No engine, registry, text or UI file.

Plan: nothing is added to P1b (already merged) and no new unit is opened. P3 may start as planned.

**Owner question O5 (not blocking; default applies until answered):** Chặn Lương takes half of the next salary also from a player who is nearly broke (he still receives the other half; it never bankrupts him). Keep it that way, or cap the cut at 15% of his total assets? Recommendation: **keep**. If the owner wants the cap: one unit `cut = min(share(salary, cutRate), 15% of netWorth(victim) before the salary, rounded down to $10)` in `salaryCut` (`tycoon-hex/engine.js`, then `node tycoon2/build.js`), text sync in `tycoon-skills/texts.js` (`tietlo` effect / numbers / notes), rules hub, picker, `tycoon-skills/sandbox.js`; tests `tests/tycoon_skills_move.js` / `tycoon_skills_hooks.js` / `tycoon_skills_s7.js` and `tycoon-skills/test/skills.js`; golden identical with skills off; expected -2 to -4% tietlo money, lift unchanged within noise.

**O5 answered — owner confirmed 2026-12-24: keep it. Chặn Lương (tietlo) gets NO 15% clamp: it only reduces an income, it takes nothing the victim owns.** The decision above stands as final; the binding rule (a clamp becomes mandatory when `tietlo.cutRate` goes above 0.5) is unchanged.
