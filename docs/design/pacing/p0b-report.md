# P0b report: win target "Chuẩn" against "Cao" on the P1 cadence, new metrics, G10, X73

> **STATUS (2026-12-24):** Measured on engine `5501455` + `--recharge` emulation of the P1 cadence (V1S/V1C/X73 variants; `Cao` = patched engine copy built by `tools/protos.js` from the then engine). Superseded by the P6 re-measurement. The G10 (c) verdicts are restated by `decisions.md` Round 3 (tables regenerated from the same raw runs). See `README.md`.

Date: 2026-12-24. Branch `wip/pacing`, nothing committed or staged. **No engine, registry, text or UI file was edited** (harness and docs only). Base bots only, PRELIMINARY. Inputs: `decisions.md` Round 2 (guards G5 / G6 / G9 rewritten, G10, M1 restated), `p0-report.md`. All tables: `data/p0b-tables.md` (generated). Raw data: `data/p0b-raw/` (per game CSV, per hit CSV, per skill lifts JSON, run manifest of every run; the full `pace.jsonl` stay in `balance/runs/pace-b-*`, git-ignored, and are reproduced bit for bit by the commands below).

## 0. Method, seeds, commands

Cadence of all runs = **P1**: default 8 rounds, 4 from round 20; control class (dinhthan, phongan, phongtoa, diavong) 10 / 5; hoathach 12% (`pace-hoathach-12.json`); skills on, random picks, base bots, 40-round limit, `cash luck`, mortgages / auctions / loans on, `--lift 1` (paired lift of every skill). 2,500 games per run.

| Variant | Meaning | Engine |
|---|---|---|
| **V1S** | P1 cadence, win target "Chuẩn" (hex 6 Landmarks / 2 groups, square 5 / 3) = today | real engine |
| **V1C** | P1 cadence, "Cao" (hex 7 / 3, square 6 / 4) | patched engine copy in `/tmp/pacing-proto/<hash>` (`lever landmarkAdd 1, groupAdd 1`; the same patch as P0 m5; never in the repo) |
| X73S / X73C | reference only: default 7 / 3, control class 10 / 5, Chuẩn / Cao | square cells only |

| Cell | Seed(s) | Runs |
|---|---|---|
| hex Solo (4-6 players) | **24122911** and **24122912** (2 new seeds, 5,000 games pooled) | `pace-b-V1S-hexS-a/-b`, `pace-b-V1C-hexS-a/-b` |
| hex Team 4, hex Team 6, square Team 4, square Solo | 24122913 | `pace-b-V1S-*`, `pace-b-V1C-*` |
| square Solo, square Team 4 (X73) | 24122913 | `pace-b-X73S-*`, `pace-b-X73C-*` |

Every V1C run shares the seed of its V1S baseline (paired at table setup). Baseline of every guard = V1S on the same seed ("the unchanged game on the same seed").

Commands (repo root, in the worktree; 16 runs, about 6 minutes in parallel; the runs are deterministic, so re-running reproduces the numbers):

```
zsh docs/design/pacing/tools/run-p0b.sh                                  # G=2500, PAR=6 (parallel runs), FILTER='*V1C-hexS*' to run a subset
node docs/design/pacing/tools/p0b-tables.js --csv docs/design/pacing/data/p0b-raw > docs/design/pacing/data/p0b-tables.md
```

Harness changes (all in `docs/design/pacing/tools/`): `run-p0b.sh` (new); `p0b-tables.js` (new: new metrics, rewritten guards, G10, pooled G9 (b), CSV export); `pace.js` records for every `tauhoa` / `tietlo` hit the round, victim, marginal money (tauhoa: the extra rent = rent x (rentMult - 1); tietlo: the salary cut) and the victim's net worth just before and just after the hit (`dmg` in each record; observation only, `--check 5` = 5 of 5 games identical to the plain run; the V1S numbers reproduce the P0 V1 numbers); `liftsummary.js` exports `summarizeRecs` (to pool seeds).

New metrics (definitions):
- **seat-rounds bankrupt** = sum over seats of (last round - round of bankruptcy) / (seats x rounds played), all games.
- **hazard** per round = bankruptcies per game-round (whole game and rounds 31-40).
- **decided-to-end** = rounds after the last time the leader was not the eventual winner; share = its mean / mean length.
- **marginal damage of a hit** = money the skill adds, divided by the victim's own net worth just before the hit commit. "Solvent victim" = net worth above the base payment the skill rides on (tauhoa: rent = extra / 0.2; tietlo: the salary = cut / 0.5); otherwise the payment alone decides and the skill does not.

## 1. Length and end of the game (median / p10 / p90, before round 20, reach 40, bankruptcies)

| Cell | Variant | median | mean | p10 / p90 | ended before r20 | reach r40 | bankr. / game | seat-rounds bankrupt | decided-to-end share |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|
| hex Solo | Chuẩn | 28 | 28.5 | 20 / 39 | 9.3% | 9.0% | 1.38 | 8.3% | 31% |
| hex Solo | **Cao** | **34** | **33.2** | 24 / 41 | **2.3%** | **26.9%** | 1.83 | 11.6% | 36% |
| hex Team 4 | Chuẩn | 32 | 31.7 | 22 / 41 | 4.4% | 20.2% | 0.93 | 4.3% | 58% |
| hex Team 4 | Cao | 36 | 34.8 | 25 / 41 | 1.8% | 38.2% | 1.16 | 5.4% | 61% |
| hex Team 6 | Chuẩn | 30 | 29.8 | 21 / 40 | 6.3% | 11.6% | 1.50 | 7.4% | 37% |
| hex Team 6 | Cao | 36 | 34.7 | 26 / 41 | 1.4% | 35.9% | 1.97 | 10.2% | 44% |
| square Solo | Chuẩn | 25 | 25.3 | 17 / 34 | 19.7% | 2.9% | 1.44 | 10.9% | 41% |
| square Solo | Cao | 30 | 29.8 | 21 / 41 | 7.5% | 13.4% | 1.86 | 14.9% | 45% |
| square Team 4 | Chuẩn | 26 | 26.7 | 18 / 37 | 16.0% | 6.6% | 1.23 | 6.1% | 58% |
| square Team 4 | Cao | 30 | 29.7 | 19 / 41 | 10.1% | 16.3% | 1.54 | 7.8% | 60% |

Reading:
1. **hex Solo "Cao" confirms P0 on two fresh seeds**: median 34, mean 33.2, 2.3% before round 20, 26.9% reach 40 (P0: 34 / 33.1 / 2% / 25%). The two seeds apart agree within noise (median 34 / 34; mean 33.1 / 33.3; reach 40 26.5% / 27.3%; bankruptcies per game 1.80 / 1.86).
2. **Team**: hex Team 4 is already at median 32 under Chuẩn (G6 target 32-35, reach 40 at most 30%: pass, 20.2%); "Cao" gives 36 and 38% reaching round 40, above the band. **Hex Team 6 is at median 30 under Chuẩn** (below 32) and **36 under Cao** (35.9% reach 40): neither fits 32-35; the first measurement of Team 6 for O2 / O3 (Team 6 has no limit in G6).
3. Square "Cao" 6 / 4: median 30 (Solo and Team 4), reach 40 13-16%; the quick board stays quick under Chuẩn (25-26).
4. Bankruptcies per game rise x1.25-1.33 in every cell (more rounds), and the **share of seat-rounds spent bankrupt rises +1.1 to +4.1 pp** (hex Solo 8.3% -> 11.6%, +3.3 pp): a bankrupt player waits longer, as R2 O4 predicted; it stays inside "baseline + 5 pp".

## 2. Guards (rewritten G5 / G6 / G9, G10, M1 restated)

"Cao" against "Chuẩn" on the same seed. Full per-cell tables with the Chuẩn rows and the X73 rows: `data/p0b-tables.md`.

| Guard | hex Solo | hex Team 4 | hex Team 6 | square Solo | square Team 4 |
|---|---|---|---|---|---|
| M1 uses per 10 rounds (Solo 1.3, Team 1.15) | pass 1.34 | pass 1.22 | pass 1.22 | **FAIL 1.299** (3.87 uses / 29.8 rounds; Chuẩn 1.34 passes) | pass 1.17 |
| M1 median acts (hex 2.5, square 2.0) | pass 3.0 | pass 3.0 | pass 3.0 | pass 3.0 | pass 3.0 (Chuẩn 2.0) |
| M1 r21-30 / r11-20 >= baseline - 0.05 | pass 0.87 (0.84) | pass 0.99 (0.99) | pass 0.88 (0.87) | pass 0.73 (0.74) | pass 0.86 (0.85) |
| G1 (gap <= 6; mailo / thoikhong <= base + 1) | **FAIL** gap 8.8 (thienco; Chuẩn 5.9) | **FAIL** gap 6.2 (diavong; Chuẩn 5.1) | **FAIL** mailo +2.2 over its Chuẩn lift (gap 5.1: ok) | **FAIL** gap 10.7 (thienco; Chuẩn 7.8; thoikhong +4.7) | **FAIL** gap 12.0 (thienco; Chuẩn 13.3) |
| G2 (no skill with its whole interval below -3 pp) | pass | pass | pass | pass | pass |
| G3 (lift sd 4.5 Solo / 5.0 Team) | pass 3.6 | pass 3.0 | pass 2.7 | **FAIL 4.8** (Chuẩn 4.0) | pass 3.7 |
| G4 (mean <= 2, p95 <= 4; <= 5 for Cao) | pass 1.19 / 5 | pass 1.06 / 5 | pass 1.12 / 5 | pass 0.96 / 4 | pass 0.86 / 4 |
| G5 (a) hazard per round 0.85-1.15x | pass **1.14** (limit edge) | pass 1.14 | pass 1.13 | pass 1.09 | pass 1.13 |
| G5 (b) hazard r31-40 >= 0.85x (5,000 games only in hex Solo) | pass 1.07 | pass 1.06 | pass 1.07 | pass 1.00 | pass 1.09 |
| G5 (c) <= 2.0 per game in Solo; seat-rounds bankrupt <= base + 5 pp | pass 1.83, +3.3 pp | pass +1.1 pp | pass 1.97/game, +2.8 pp | pass 1.86, +4.1 pp | pass +1.7 pp |
| G6 length | **pass** (median 34, mean 33.2, before r20 2.3%, reach 40 26.9%, decided share 36%) | no limit for Cao (Chuẩn: pass, 32 / 20.2%) | reported only | reported only | reported only |
| G7 (P(leader wins) <= base + 2.8 pp; lead changes) | **FAIL by 0.0-0.2 pp** (r20 +2.8, r30 +3.0) | pass (+1.7 / +2.3) | **FAIL** (+4.9 / +4.7) | **FAIL** (+1.7 / +4.7) | **FAIL by 0.1** (+0.3 / +2.9) |
| G9 (a) no character z >= 3 | pass (max z 2.2, avenger +4.1 pp) | pass (1.1) | pass (1.5) | pass (1.2) | pass (0.9) |
| G9 (d) seat bias <= 10%, win rate per seat position within 3 pp | pass (2%, 0.4 pp) | pass (4%, 0.3 pp) | pass (3%, 1.2 pp) | pass (3%, 0.3 pp) | pass (3%, 0.4 pp) |
| G10 (a) P(lose | richest hit) - P(lose | not hit), upper 95% bound <= +3 pp | pass -0.3 | pass -0.9 | pass 0.0 | pass +0.3 | pass -0.1 |
| G10 (b) swing of a hit <= 5% | pass 1.2% | pass 0.4% | pass 0.7% | pass 1.9% | pass 0.4% |
| **G10 (c) by damage class (c1 tauhoa <= 2% over 15% and max <= 20%; c2 tietlo cutRate <= 0.5; c3 none)** | **pass (restated, Round 3)** | pass (restated, Round 3) | pass (restated, Round 3) | pass (restated, Round 3) | pass (restated, Round 3) |

Note on hex Team 6 G1: the table in `data/p0b-tables.md` marks it FAIL because mailo is +2.2 pp above its Chuẩn lift (limit +1); the gap to the median lift is 5.1 (limit 6). At 982 pairs per skill the interval of one lift is +-3.6 pp, so +2.2 is noise (see section 5).

G9 (b), characters pooled over the cells of one board (Cao against Chuẩn): hex board (Solo + Team 4 + Team 6, 32 characters): `avenger` +3.5 pp, z 2.3 (n 1,585 per side) = **FAIL by the letter**; square board (Solo + Team 4): none (max 2.9 pp, z 1.0) = pass. One character of 32 at z 2.3 is what chance gives (about 1.4 characters at z >= 2 are expected among 32); `avenger` is also the largest mover in hex Solo alone (+4.1 pp, z 2.2), so it is a hint, not a result: re-test in P6 at 8,000 games.

### 2.1 What fails and why it matters

- **G1** fails in all five cells under Cao, but also in the baseline in square Solo and square Team 4 (thienco, +13 to +15 pp). In hex Solo it goes from pass (5.9) to FAIL (8.8): thienco +7.0 -> +9.7, a longer game gives the skill more uses (4.4 against 3.9 active uses per seat). This is the one new guard failure that "Cao" brings to the hex board; it matches the P0 finding that thienco is the main G1 outlier.
- **G7** fails by tenths of a point in hex Solo (+2.8 / +3.0 against +2.8) and square Team 4 (+2.9): P(leader at round 30 wins) is structurally higher in a longer game (67 -> 70% hex Solo), as P0 §3 reported. G7 was written for changes that do not change length; I report it as an expected consequence of "Cao", not as a defect.
- **G3** fails in square Solo Cao (sd 4.8): same as P0's +2 / +1 square lever.
- **M1** per 10 rounds fails in square Solo Cao by 0.001 (1.299 against 1.3): a rounding artefact; the square Solo Chuẩn passes (1.34).
- **G5 (a)** passes in every cell but hex Solo and Team 4 sit at 1.14 against the limit 1.15: the hazard per round rises 9-14% under Cao (late rounds carry a higher hazard and Cao has more of them; not separated further).

## 3. G4 (control hits received per seat), p95

| Cell | Chuẩn mean / p95 | Cao mean / p95 |
|---|---|---|
| hex Solo | 1.05 / 4 | 1.19 / 5 |
| hex Team 4 | 0.98 / 4 | 1.06 / 5 |
| hex Team 6 | 0.98 / 4 | 1.12 / 5 |
| square Solo | 0.85 / 3 | 0.96 / 4 |
| square Team 4 | 0.78 / 4 | 0.86 / 4 |

Mean far below 2.0 everywhere; p95 passes the Chuẩn limit of 4 everywhere and the Cao limit of 5 everywhere (Cao reaches 5 on the three hex cells, as R2.5 expected).

## 4. G10: victim fairness and marginal damage per hit (rounds 20-40; victim = richest unit for (a) and (b))

(a), (b): the richest unit hit by a control / attack skill does not lose more often than the richest unit not hit (difference -2.2 to -0.7 pp; upper 95% bound at most +1.3 pp; limit +3); the net-worth swing of a hit is 0.4-1.9% (limit 5%). Pass in every cell under both targets.

(c) **Marginal damage of one hit** = money the skill adds (tauhoa: 0.2 x rent; tietlo: the cut, 50% of one salary) over the victim's own net worth just before the hit. Pooled `V1C` (Cao); the Chuẩn numbers are within 1-2 points of these (the table with all variants and X73: `data/p0b-tables.md`):

| Skill | Hits (hex Solo Cao) | Mean | p99 | p99.9 | **Max** | Hits over 15% | Bankrupt right after |
|---|---:|---:|---:|---:|---:|---:|---:|
| tauhoa, solvent victim | 8,812 | 3.8% | 14.4% | 18.9% | **19.9%** | 68 (0.8%) | 162 (all victims) |
| tietlo, solvent victim | 8,311 | 3.9% | 18.5% | 41.1% | **46.9%** | 126 (1.5%) | 22 |

Across all five cells the solvent maximum is 19.3-19.9% (tauhoa) and 46-49% (tietlo); Cao changes neither (Chuẩn: 19.9 / 46.9 in hex Solo). Reading:
1. **tauhoa**: the maximum is bounded by construction: the extra is 20% of the rent, so it passes 15% of the victim's net worth only when the base rent alone is above 75% of it (0.7-1.7% of the hits; max 19.3-19.9% = a rent just below the net worth). This is exactly the case Fable's R2.3 argued ("the rent decides, not the skill"). The marginal numbers agree: mean 3-6%, p99 14-17%.
2. **tietlo**: **1.4-2.9% of the hits exceed 15%, up to 46-49%**: always a near-broke victim. In hex Solo the over-15% hits are victims with a net worth of about $670 on average (a cut of $150 = 22%), at round 23 on average, 1 of 76 before round 10. most of them (about 85%) are the standard $150 cut. This is the case R2.3 said would put "the clamp for that skill into P1b": **a clamp at 15% of the victim's net worth for tietlo (cut = min(50% salary, 15% of the victim's net worth)) is demanded by the literal guard.** Without the clamp, G10 (c) as written fails in every cell, in Chuẩn as well (it is not caused by Cao).
3. The "all hits" maxima in `data/p0b-tables.md` (up to 1,500-6,000%) are victims that are already at a net worth of $5-50 and are bankrupt in the same commit; they are in the "bankrupt right after" counts, not in the guard.

**Resolved (decisions.md Round 3): no clamp; G10 (c) restated by damage class, the row in section 2 is now "pass (restated, Round 3)".** Original question, kept for the record: either (i) add the tietlo clamp to P1b, or (ii) restate G10 (c) as "p99.9 of solvent hits <= 20% for tauhoa and tietlo carries a clamp", because the maximum of 7-9 thousand hits is a tail statistic (tauhoa 19.9% is the algebraic bound 20%).

## 5. X73 (default 7 / 3, control class 10 / 5), reference only (square cells)

R2.2 test: X73 "may win only if both square cells reach 1.3 / 1.15 uses per 10 rounds with G1 not worse than V1 by more than 1 pp, G4 passing, and thienco's lift not above V1 + 2 pp".

| Cell (Chuẩn) | uses / 10 rounds (V1 -> X73) | G1 gap (V1 -> X73) | thienco lift (V1 -> X73) | G4 | other |
|---|---|---|---|---|---|
| square Solo | 1.34 -> 1.42 | 7.8 -> **11.6** (+3.8) | +9.7 -> **+13.2** (+3.5) | pass (0.85 / 3) | median 25 / 25; hazard unchanged; G5, G6, M1 pass; G3 pass |
| square Team 4 | 1.19 -> 1.26 | 13.3 -> **15.4** (+2.1) | +14.7 -> +16.6 (+1.9) | pass (0.78 / 4) | median 26 / 26; M1 median acts 2.0 -> 3.0; M1 ratio 0.85 -> 0.93 |
| (Cao) square Solo | 1.30 -> 1.38 | 10.7 -> 12.2 | +12.8 -> +13.8 | pass | G3 fails in both (4.8 / 4.6) |
| (Cao) square Team 4 | 1.17 -> 1.25 | 12.0 -> 14.6 | +13.3 -> +15.5 | pass | |

**X73 does not meet the R2.2 conditions**: the G1 gap grows by more than 1 pp in both square cells and thienco rises above V1 + 2 pp in square Solo. It buys +0.07 uses per 10 rounds and +0.2 more uses per seat, and the square Team 4 median acts 2.0 -> 3.0, but pushes the G1 outlier (thienco) further out, as predicted. Caveat: thienco's lift differs by +-3.9 pp (850 pairs) / +-4.3 pp (700 pairs), so the +3.5 / +1.9 differences are at the noise level; the direction (thienco up) is the same as the P0 TC63 result and the same on all four square rows. **The decision "8 / 4 on both boards" stands.**

## 6. What is noise

- **One lift**: about +-2.6 pp at 1,889 pairs (hex Solo pooled), +-3.6 pp at 982 (hex Team 6), +-3.9 pp at 850 (square Solo), +-4.3 pp at 700 (Team 4, square Team 4). G1 "gap" and "mailo / thoikhong <= base + 1 pp" are therefore noise-level in every cell except where the gap is several pp above the limit (hex Solo Cao 8.8, square Solo 10.7); the sd of lifts (G3) moves by 0.3-0.8 pp between identical runs.
- **Seeds apart** (hex Solo, 2,500 games each): median identical; mean +-0.2 rounds; reach 40 +-0.4 pp; bankruptcies per game +-0.03; hazard r31-40 +-0.002. Differences between Chuẩn and Cao in these are 20-60 times larger.
- **G5 hazard ratios** have roughly +-0.05 at 2,500 games (an estimate from the seed pairs, not a computed interval); hex Solo (5,000) about +-0.03. The 1.14 ratios sit near the limit of 1.15 but their direction is the same in all five cells.
- **G7** (+2.8 pp limit): the noise of one P(leader wins) point is +-1.4 pp at 2,500 games (+-1.0 at 5,000); the four fails at +2.8 to +4.9 pp include real, structural shifts (hex Team 6 +4.9, +4.7) and borderline ones (hex Solo +2.8 / +3.0, square Team 4 +2.9).
- **G9**: per character 100-1,600 appearances, one pooled character at z 2.3 out of 32 is chance; the binding 2 pp test needs 8,000 games per cell (P6).
- **G10 (c)** is a maximum over about 8,000 hits: it is a tail statistic that grows with the number of hits; compare p99 / p99.9 (stable: 14.4% / 18.9% tauhoa, 18.5% / 41.1% tietlo, same in every cell).

## 7. What is surprising or needs attention

1. **G5 (a) is at its limit** (1.14 against 1.15 in hex Solo and Team 4): "Cao" is not only more bankruptcies per game (x1.25-1.33, more rounds) but a **higher hazard per round** (x1.09-1.14), where P0 (another seed, 2,500 games) reported the hazard per round as unchanged. A possible reason (not tested): in a longer game more seats are already bankrupt and the survivors carry the late-game rents. Check at 8,000 games before freezing "Cao" as the hex Solo default.
2. **Hex Team 6 Chuẩn is at median 30** and Cao at 36: neither of the two Team options fits 32-35 (Team 4 Chuẩn does: 32). Whether Team 6 needs its own target is an owner decision (O3-like).
3. **tietlo breaks the literal G10 (c)** (1.5% of the hits over 15%, up to 47%), tauhoa only touches its algebraic bound (19.9% of 20%). Neither depends on the win target.
4. **thienco** is the single driver of the G1 failures in hex Solo Cao (+7.0 -> +9.7), square Solo (+9.7 .. +13.8) and square Team 4 (+13.3 .. +16.6); the cadence reaches it more often than any other skill. R2 Q6 keeps it; this is the watch item with the new target.
5. The two hex Solo seeds agree with each other and with P0 (seed 24122902): the length effect of "Cao" is the most stable number in this report.

## 8. Limits

- Base bots only; V5 changes every skill number. Cao runs use a patched engine copy; the real engine has no such option yet (P3).
- The mixed-bot-profile sensitivity cell mentioned in R2.6 (P0b item (a)) was not part of this assignment and is not run.
- Seat-rounds bankrupt counts a seat from the round of its bankruptcy snapshot; in Team Mode a bankrupt seat's team may still play on.
- The marginal damage uses the net worth at the end of the commit before the hit; the hit and the payment are in the same commit, so a bankruptcy by the base rent alone is in "bankrupt right after", not separated from the skill.
