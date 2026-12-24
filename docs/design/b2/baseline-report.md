# B2 report: PRELIMINARY baseline and AI review of the Balance Lab

Date: 2026-12-24. Task: roadmap B2 (`docs/design/team-skills.md` row B2, §7 / §8, `balance/REVIEW.md`). Branch `wip/b2`, base commit `d8e09b6`, worktree not committed. Status: **proposal for the approver, nothing is accepted.**

Note added at the merge (2026-12-24): the Lab findings L2 and L3 below were fixed in commit `9b3f1f6` (`balance:compare` counts the team win in Team Mode; `--opts` is merged over the defaults, `--opts-replace` keeps the old rule). The text describes the Lab as it was when the runs were made (base `d8e09b6`); no number of this report changed. The commands in the scripts pass the full options in the same key order and stay valid. The approver's disposition of each candidate is in `decisions.md`.

## 0. Read this first (limits that decide how much the numbers are worth)

1. **PRELIMINARY.** The roadmap says skill balance is only trustworthy with a bot that plays skills well (V5, not done). Everything below was measured with the **base computers**: Thường (the built-in rules, which also play the skills by simple rules) and, in mixed tables, one Lab personality (aggressive / conservative / investor / tactical) or two Team Player seats. The strategic / Hard bot uses **no skill** (`usesSkills: false`), so it was not used as a skills-on player. A skill that looks weak may only be a skill the bot uses badly (sucdia, tamhuu, dihinh, bequan, nguctrung are in that group, see §5); a character that looks strong may only be strong against these bots.
2. **Nothing may be accepted from this report without the approver's decision.** Candidates (§6) are proposals; the table in §7 says what is proven and what needs V5.
3. **tycoon2:hex and tycoon-hex are the same game for the Lab.** All 15 hex run pairs of the baseline (4 skills-off, 11 skills-on; same seed, same table) have a byte-identical `games.jsonl` (and `lift.jsonl`), including the hash of every game. So there are **two independent boards, not three** (hex, square). The tycoon2:hex runs were played (as asked) and are in `balance/runs`, but they add no information and are not counted in any pooled number. This is by construction (`tycoon2/engine.js` is generated from the hex engine by `build.js`), so it halves the independent evidence and says nothing more.
4. Samples are large for the board totals (4,000 to 6,000 games per cell) but a character sits in only about 500 to 800 games per cell and a skill is picked by about 1,900 seats (solo) per run, so 99% intervals are about +/-4 pp for a character and +/-3 pp for a lift. 32 characters and 25 skills are tested at the same time: I call an outlier "clear" only at |z| >= 3.1 (two-sided 0.002, about 0.05 / 25 to 32) **and** in at least 2 independent cells, and I re-measured every candidate on fresh seeds.

## 1. Method

Hardware: Apple M3 Pro, 12 logical CPUs, 36 GB, macOS (Darwin 27.2), Node v26.15.1. At most 6 processes at the same time, all `nice -n 10`; see §1.4 for one deviation.

### 1.1 Seeds and configuration

| Purpose | Base seed | Notes |
|---|---:|---|
| (a) skills OFF, all-builtin, `balance:simulate` + `balance:report` | 24122601 | game `i` uses `gameSeed(seed, i)` |
| (b) skills ON, all-builtin, `balance:skillreport --lift all` | 24122602 | picks drawn by the Lab, uniformly from the wired pool of the mode |
| (b) skills ON, mixed tables (builtin + personality / Team Player) | 24122603 | `plays` is per seat (builtin seats use the built-in skill rules) |
| pairs / trios on a reduced pool | 24122604 | pool = mailo, thoikhong, kimdan, dinhthan, thienco, sucdia |
| hold-out for the candidates, skills OFF | 24122690 | never used by any baseline run |
| hold-out for the candidates, skills ON | 24122691 | never used by any baseline run |

Common settings: round limit 25, cash `luck`, `balance` = defaults (balance hash `01ffd4af7482d91f`), skills hash `c3f73ccbce136cc2`, options `{"mortOn":true,"aucOn":true,"loanOn":true}` (+ `"mode":"team"` in Team Mode, + `"skills":true` for skills on, which `skillreport` adds itself). Solo: `--players 2-6` on hex (cycles the table size with the game index), `2-4` on the square board (it has 4 seats). Team Mode: 4 / 6 / 8 players on hex, 4 on the square board (one table size per run, as the Lab requires).

Config hashes (the full list with engine hash is `data/manifests.csv`):

| Cells | configHash | engineHash |
|---|---|---|
| hex, skills off | `5e7ed362faaeb4bf` | `11565743e41556dc` |
| square, skills off | `aadd57f281d32da2` | `5496c13360071f9f` |
| hex, skills on, all-builtin | `863e6e4bd65debce` | `14c1bf8d6b9a3bdc` |
| square, skills on, all-builtin | `17f47c8ba2315ddf` | `6576dea3c2873600` |
| hex mixed Solo / Team | `bcd14a922593ff7f` / `2ab1426cdf9b6fe9` | `693fe35625c103b3` / `531fdc6629014767` |
| square mixed Solo / Team | `162a1689c725a36d` / `70dde542043549e2` | `be33ed0e61a24436` / `f9b0545ae2109aa2` |

(The four personalities of a mixed Solo table share one config hash because the hash covers the source files, not the name of the alternative; their runs differ in `manifest.cfg.policy`.)

### 1.2 Games played (finished games / games, all games finished)

| Part | hex Solo | hex Team 4 / 6 / 8 | square Solo | square Team 4 |
|---|---:|---:|---:|---:|
| (a) skills off, all-builtin | 6,000 | 4,000 / 4,000 / 4,000 | 6,000 | 4,000 |
| (b) skills on, all-builtin, `--lift all` (+ lift games) | 5,000 (+33,998) | 4,000 / 4,000 / 4,000 (+28,370 / 39,362 / 48,652) | 5,000 (+27,042) | 4,000 (+28,370) |
| (b) skills on, mixed (4 personalities in Solo, Team Player x2 in Team) | 4 x 2,000 | 2,000 / 2,000 / 2,000 | 4 x 2,000 | 2,000 |
| pairs / trios, reduced pool, no lift | 24,000 | 12,000 (Team 4) | 24,000 | 12,000 (Team 4) |
| candidate hold-out, skills off baseline | 6,000 | 4,000 (Team 4), 4,000 (Team 6) | 6,000 | 4,000 |
| candidate hold-out, skills on baseline (+ lift) | 5,000 | 3,333 (Team 4), 3,333 (Team 6) | 5,000 | 3,333 |

Sum of base games on the independent boards: 28,000 (a) + 26,000 (b all-builtin) + 24,000 (b mixed) + 72,000 (pairs) + hold-out. The requirement (>= 2,000 games per board and mode for (a), >= 1,500 for (b)) is met in every cell. Team 6 and 8 exist on the hex board only (the square board has 4 seats).

### 1.3 Commands (reproducible; scripts are in `docs/design/b2/`)

```
zsh docs/design/b2/run-baseline.sh          # part 1: all 39 baseline runs (6 processes at a time)
FILTER='*b2-off-*team*' zsh docs/design/b2/run-baseline.sh    # only the skills-off Team runs (they were played twice, see 1.4)
zsh docs/design/b2/run-candidates.sh 1      # hold-out baselines
zsh docs/design/b2/run-candidates.sh 2      # candidates against them
zsh docs/design/b2/run-combos.sh            # pairs / trios on the reduced pool
node docs/design/b2/summarize.js            # data/summary.md, characters.csv, skill-lift.csv, combos*.md, runs.csv, manifests.csv, reports/
node docs/design/b2/candidates-summary.js   # data/candidates.md, candidates.csv
npm run balance:validate                    # the 10 candidate files
```

The individual commands are, for example (hex Solo, skills off; skills on; mixed; Team; candidate):

```
node balance/simulate.js --board tycoon-hex --games 6000 --seed 24122601 --players 2-6 --workers 1 --run-id b2-off-tycoon-hex-solo
node balance/report.js balance/runs/b2-off-tycoon-hex-solo
node balance/simulate.js --board tycoon-hex --games 4000 --seed 24122601 --players 6 --opts '{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team"}' --workers 1 --run-id b2-off-tycoon-hex-team6
node balance/skillreport.js --board tycoon-hex --games 5000 --seed 24122602 --players 2-6 --lift all --run-id b2-on-tycoon-hex-solo-builtin
node balance/skillreport.js --board tycoon-hex --games 2000 --seed 24122603 --players 2-6 --policy builtin --alt aggressive --alts 1 --lift all --run-id b2-on-tycoon-hex-solo-mix-aggressive
node balance/skillreport.js --board tycoon-hex --games 2000 --seed 24122603 --players 6 --opts '{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team"}' --policy builtin --alt team --alts 2 --lift all --run-id b2-on-tycoon-hex-team6-mix-team
node balance/skillreport.js --board tycoon-hex --games 24000 --seed 24122604 --players 2-6 --skills mailo,thoikhong,kimdan,dinhthan,thienco,sucdia --lift 0 --run-id b2-combo-hex-solo
node balance/compare.js --a balance/runs/b2-ho-off-hexsolo --b-balance balance/config/candidates/banker-rate-25.json --workers 1 --compare-id b2-cmp-banker-rate-25-hexsolo
```

The `tycoon2:hex` and `tycoon2:square` runs use the same lines with `--board tycoon2:hex` / `tycoon2:square`.

### 1.4 Real run times and deviations

- Baseline batch: 39 runs, **14 min 04 s wall**, 6 at a time (4,899 s CPU). One `skillreport` run of 4,000 to 5,000 games with `--lift all` took 8 to 14 min **while 6 were running together** (single thread each); a skills-off `simulate` of 4,000 to 6,000 games takes 22 to 45 s on one thread (about 140 games / s).
- Hold-out baselines: 4 min 11 s; candidates against them (55 jobs): 4 min 50 s; the extra candidate and the Team re-runs: about 2 min; pairs / trios (4 jobs in parallel): 1 min 19 s.
- **Deviation from the 8-worker rule:** the 10 skills-off `simulate` runs of the first baseline batch (and the Team ones played again later were not) were started with the default `--workers` of `simulate.js` (11 threads per process, up to 6 processes at once, nice 10) for about 3 minutes; the load average reached about 77 and the other skills-on runs kept the machine busy for 14 minutes at 6 single-thread processes. Results do not depend on the number of workers. The scripts now pass `--workers 1`; all later runs and the re-runs used it.
- **Discarded and re-played:** the first skills-off Team runs (and their hold-out) were played with `--opts '{"mode":"team"}'`, but `--opts` **replaced** (at that time; merged since `9b3f1f6`) the default options of `simulate.js` (`{"mortOn","aucOn","loanOn"}`), so those games had no mortgage, auction or loan. They were deleted and played again with all options (cause: my command line; the help text does say "default", but a partial object silently drops the rest). Skills-on Team runs were not affected (`skillreport` merges the defaults).

## 2. Lab findings that need a look (with repro)

| # | Finding | Repro |
|---|---|---|
| L1 | `tycoon2:hex` = `tycoon-hex`: byte-identical games for every seed and table (also with skills on, lift games identical). Not a bug, but the third board gives no extra evidence. | `cmp balance/runs/b2-off-tycoon-hex-solo/games.jsonl balance/runs/b2-off-tycoon2-hex-solo/games.jsonl` |
| L2 | (fixed in `9b3f1f6`; text as found) **`balance:compare` counts the winning seat, not the winning team, in Team Mode** (`win(a) === s`, `balance/compare.js` lines ~136 and ~149; the report and `skillreport` use the team). Fair share is then 1 / players, the rates are about half of the team rates, and the "character flags" in Team Mode are on the wrong quantity. Direction of an effect is still readable; I therefore recomputed Team Mode character effects from the two `games.jsonl` (`docs/design/b2/candidates-summary.js`, team win, paired, normal interval on the discordant pairs, 99%). | run `node balance/report.js balance/runs/b2-ho-off-hext6` (banker 45.7% by team win, 724 seat-games), then read `rateA` of banker in `b2-cmp-banker-rate-25-hext6/compare.json` (0.370 by winning seat) for the same games. The "winner changed" share of the compare tables is affected too: banker-rate-25 hex Team 4 3.4% by seat vs 2.1% by team, hex Team 6 6.1 vs 4.4, square Team 4 3.3 vs 1.9, so the "winner changed" column in the Team cells of §6 and `data/candidates.md` is **inflated** (rounds, turns, bankruptcies and finished rate are not affected). After the fix a compare counts the team, so this caveat applies only to the compares stored before `9b3f1f6` (the ones of this report); the fixed compare run over the same games gives the by-team shares quoted here (2.1 / 4.4 / 1.9%) and the team win rates of §6 |
| L3 | (fixed in `9b3f1f6`: now merged, `--opts-replace` for the old rule; text as found) `simulate.js --opts <json>` replaces, not merges, the default options (see 1.4). `skillreport.js` merges. | `node balance/simulate.js --games 20 --opts '{"mode":"team"}' --players 4` then read `manifest.cfg.opts` |
| L4 | The "short-games" anomaly uses an IQR fence; when 63 to 79% of the games end at the round limit the fence is 26 rounds, so thousands of normal games are listed as short (hex Team 4: 837). Cosmetic, do not read it as a finding. | `b2-off-tycoon-hex-team4/report.md` |
| L5 | The 4 personalities of a mixed Solo table have one config hash (files only). Resume protection still works through `cfg`. | `data/manifests.csv` |
| L6 | The Lab has no "snowball" metric; I can only say how many games are decided by the round limit (richest wins) and how many by a monopoly or the last standing player. | - |

I did not find a statistic that is numerically wrong: the Wilson / Newcombe / McNemar numbers I recomputed for the pooled tables agree with the reports within rounding (my pooled lift uses a normal interval on the discordant counts).

## 3. Baseline: the general game (skills off, all-builtin, seed 24122601)

| Cell | Games | Ended at the round limit (richest wins) | Mean rounds / turns | Bankruptcies / game | Games with a bankruptcy | Seat / team bias |
|---|---:|---:|---:|---:|---:|---|
| hex Solo 2-6 | 6,000 | 63.5% | 24.2 / 101.7 | 0.76 | 54.1% | pooled seats within +/-1.3 pp of fair (seat 5 of 6: -1.3 pp) |
| hex Team 4 | 4,000 | 79.1% | 25.1 / 107.7 | 0.47 | 40.1% | team 0 +1.45 pp (CI of rate 49.9-53.0%, not flagged) |
| hex Team 6 | 4,000 | 68.8% | 24.6 / 155.2 | 1.05 | 71.0% | teams within +/-1.1 pp |
| hex Team 8 | 4,000 | 63.0% | 24.2 / 200.2 | 1.75 | 85.7% | teams within +/-1.0 pp |
| square Solo 2-4 | 6,000 | 41.8% | 22.3 / 69.6 | 0.80 | 60.7% | no flag |
| square Team 4 | 4,000 | 50.0% | 23.2 / 97.1 | 0.97 | 71.2% | team 0 +1.2 pp (not flagged) |

- Every game finished (0 unfinished in all baseline runs). Only flag in the general game: `round-limit` (more than half of the hex games end by wealth at round 26, 41.8% on the square board).
- Bankruptcies grow with the table: 1.75 per game on 8 players (about 2 of 8 seats), 54 to 86% of the games have at least one.
- Skills on, all-builtin: the same shape (hex Solo 65.0% round limit, 24.2 rounds, 0.73 bankruptcies; square Solo 43.1%, 22.4, 0.76). Mixed tables with an aggressive / investor / tactical seat: same length, bankruptcies 0.63 to 0.82 per game; conservative has fewer (0.60 on hex, 0.61 on square). Details: `data/runs.csv`.

## 4. Baseline: character abilities (skills off, and replicated with skills on)

Table: difference to the fair share in pp (z). Columns: the four skills-off cells and, in brackets in the last column, the skills-on all-builtin replication. Full table of all 32: `data/summary.md`, `data/characters.csv`; the reports of each run: `data/reports/`.

| Character | hex Solo | square Solo | hex Team (4+6+8) | square Team 4 | skills ON (hex S / sq S / hex T / sq T) | Reading |
|---|---:|---:|---:|---:|---|---|
| banker | +18.4 (11.2) | +12.6 (6.2) | +16.4 (16.4) | +6.9 (3.0) | +20.0 / +14.4 / +16.8 / +7.0 | **clear high**, every cell |
| phoenix | +8.8 (5.5) | +14.7 (7.4) | +1.8 (1.8) | +10.7 (4.7) | +6.4 / +15.0 / +3.2 / +11.0 | **clear high** on 3 of 4 (hex Team: small) |
| avenger | +7.7 (4.9) | +8.9 (4.5) | +0.9 (0.9) | +10.4 (4.7) | +6.5 / +11.6 / +1.9 / +9.5 | **clear high** on 3 of 4 (hex Team: none) |
| wizard | +1.7 (1.1) | +7.4 (3.8) | +3.8 (3.8) | +18.7 (8.6) | -3.2 / +8.7 / +3.8 / +17.3 | **clear high on the square board** (both modes), hex Team +3.8, hex Solo none |
| police | -7.5 (-4.6) | -4.1 (-2.0) | -4.3 (-4.2) | -3.7 (-1.6) | -5.3 / -8.4 / -4.2 / -6.4 | **likely low**: z beyond 3.1 only on the hex board (Solo, Team), same sign in all 8 cells |
| lawyer | -4.2 (-2.7) | -5.5 (-2.8) | -3.2 (-3.2) | -4.1 (-1.8) | -4.6 / -3.0 / -2.1 / -4.2 | hint: same sign in all 8, no single cell beyond z 3.1 except hex Team |
| diva | -5.0 (-3.1) | -6.0 (-3.0) | -2.7 (-2.6) | -6.8 (-3.0) | -2.9 / -4.9 / -4.5 / -3.9 | hint (same sign in all 8) |
| investor | -2.8 / -3.3 / -1.1 / -6.0 | | | | -5.9 / -8.6 / -0.5 / -4.1 | hint, clear only with skills on (square Solo -8.6, z -4.1) |
| robin, robber, architect | | | +5.6, +3.6, +4.7 (hex Team only) | | hex Team again | hex Team only: hint |
| chef, spy, mc | | | spy -3.8 (3.9) | chef -7.6 (-3.5) | mc +7.6 (3.6) in square Solo with skills on | one cell each: noise-level for 32 comparisons x 8 cells |

The other 20 characters stay inside +/-4 pp or inside their intervals. The square board is more extreme (4 seats, shorter games, fewer foes) than the hex board for phoenix, wizard, avenger. Banker, phoenix, avenger, wizard and police are flagged in the Lab's own anomalies in at least 2 cells; the fair-share intervals of the Lab flag 4 to 10 characters per cell, but with 32 comparisons at 99% about 0.3 false flags per cell are expected, so single-cell flags (robin, fairy, landlord, ...) are not findings.

## 5. Baseline: optional skills (skills on, random picks, paired lift)

Pooled paired lift in pp (z), skills on, all-builtin tables (builtin columns = the all-builtin runs only: hex Solo 5,000 games, hex Team 3 x 4,000, square Solo 5,000, square Team 4 4,000, each skill with 1,100 to 2,000 paired games per cell; mixed columns = the mixed runs only, builtin plus a personality / Team Player, 8,000 Solo or 2,000 to 6,000 Team games; the two groups are not pooled together). `*` = |z| >= 3.1. Full: `data/summary.md`, `data/skill-lift.csv`. A skill's win rate alone is not used (character, seat and the other skills also count).

| Skill | hex Solo | square Solo | hex Team | square Team | hex Solo mixed | square Solo mixed | Reading |
|---|---:|---:|---:|---:|---:|---:|---|
| **thoikhong** (Đổi Vận) | +10.6 (8.8)* | +15.4 (10.0)* | +6.1 (8.3)* | +11.9 (7.3)* | +6.3* | +10.5* | **clear high**, every cell, every table, 2.3 uses per pick |
| **mailo** (Thu Phí Qua Đường) | +8.2 (9.4)* | +7.3 (7.7)* | +8.2 (15.9)* | +5.1 (6.0)* | +7.4* | +5.6* | **clear high**, every cell, passive (does not depend on how the bot plays) |
| **sucdia** (Đi Đường Tắt) | -0.8 (-0.6) | -1.5 (-0.9) | -3.1 (-3.5)* | -6.2 (-3.2)* | -2.4 | -0.4 | **low**, clear only in Team; hold-out lifts -3.6 / -1.6 / -3.9 / -4.8 / -3.2 (hex Solo, square Solo, hex T4, hex T6, square T4), 95% CI excludes 0 in 2 of 5 cells |
| kimdan (Hoàn Tiền) | +1.2 (1.9) | +3.4 (4.0)* | +2.0 (5.5)* | +2.2 (2.3) | +2.4* | +2.3* | small (+1 to +3.4 pp), clear in 2 of 4 builtin cells (hex Solo not significant) |
| dinhthan (Đóng Băng) | +0.7 | +4.5 (2.7) | +2.1 | +4.6 (2.6) | +2.2 | +0.3 | positive in all cells but z < 3.1 in every one: not clear |
| thienco, nguctrung, diavong, dieuthu, phongtoa, tietlo, hoathach, tamlinh, thienhang, nhatban | within -0.5 to +5.2 | | | | | | thienco +5.2 and nguctrung +3.2 / +4.1 are beyond z 3.1 in square cells only (and thienco -1.8 / +0.4 in mixed): square-specific hints, not findings |
| tamhuu (Hội Quân, Team) | | | +0.2 | -1.1 | | | sq Team mixed -6.8 (z -2.7) only: noise; but used in only 8% of picks (see below) |
| the other 11 | | | | | | | about 0 |

**Activity (hex Solo, builtin, `data/reports/b2-on-tycoon-hex-solo-builtin.skillreport.md`):** the skills whose lift is about 0 are partly skills the bot hardly exercises, so "no effect" is not "balanced": nhatban (27% of picks did something, 73% of the paired games identical), thienhang (28%, 72%), hoancot (54%, 46%), dihinh (used by 38% in Solo, 24% in Team, 50% identical games), nguctrung (45%), bequan (65%, used 0.65 per pick), tamhuu (Team: used by 8%). cuucung triggers in 2% of picks. These can only be judged with a better bot (V5).

**Mixed tables (separate runs, not included in the builtin columns, so this is a replication):** mailo +2.8 to +7.4 (square Team mixed: 2,000 games, z 2.2) against +5.1 to +8.2 builtin; thoikhong +4.6 to +10.5 against +6.1 to +15.4 builtin; sucdia -0.4 to -3.3 against -0.8 to -6.2 (negative in all 4 mixed cells, z -2.3 / -0.3 / -2.7 / -0.9). Same sign and the same order of size, somewhat smaller with a personality among the seats, so they are not a quirk of Thường. Two mixed Team cells (sq Team: dihinh -4.6, dinhthan -4.8, tamhuu -6.8, all |z| <= 2.7) are noise-level.

**Pairs and trios (reduced pool of 6, `data/combos.md`, 24,000 Solo and 12,000 Team 4 games per board; each pair has 3,100 to 6,500 seats, each character + pair trio only 100 to 250):** the corrected interval excludes the fair share for 8 to 13 of the 15 pairs per cell (this was also the case in the full-pool runs: pair rows are not independent of the skills the other seats hold). That is mostly the pool: with only 2 strong skills (thoikhong, mailo) among 6, a seat that holds neither plays against seats that hold them. Top pair in every cell: mailo + thoikhong (hex Solo +11.9 pp, square Solo +14.1, hex Team 4 +8.9, square Team 4 +9.3, all clearly above fair). Synergy test inside the pool (additive model: the excess of a pair = effect of skill 1 + effect of skill 2, fitted by weighted least squares on the 15 pairs of the cell, `data/combos.md`): the residual of mailo + thoikhong is +1.1 pp (z 2.0) hex Solo, +0.7 (z 1.1) square Solo, +0.3 (z 0.4) hex Team 4, -0.3 (z -0.3) square Team 4; the largest residual of any pair is at most 1.3 in z. So **no departure from additive was detected** (hex Solo +1.1 pp is not significant); a small synergy below about 2 pp cannot be excluded. Worst pairs all contain sucdia (dinhthan + sucdia -8.2, sucdia + thienco -7.7, kimdan + sucdia -6.5 in hex Solo). Trio and character + skill rows have too small samples to read (8 to 42 trios and 21 to 60 character + skill rows are flagged per cell; I did not check them row by row, the ones I looked at contain mailo, thoikhong, sucdia, banker or police).

## 6. Candidates (proposals) and their hold-out measurement

Files: `balance/config/candidates/<id>.json` (all 10 pass `npm run balance:validate`). Hold-out: the baseline of each cell was played on fresh seeds (24122690 skills off, 24122691 skills on) and every candidate played on the same seeds (`balance:compare`, paired). Effect of a character candidate = change of the win rate of the target character (team win in Team Mode), 99% interval; of a skill candidate = change of the lift of the skill (candidate lift minus baseline lift, 95% interval, the two skillreport runs share seeds but the interval treats them as independent, so it is conservative). Full tables including side effects and the other characters: `data/candidates.md`, `data/candidates.csv`.

Why these and not others: only clear outliers get a candidate. **No candidate is possible for thoikhong** (its only parameter `uses` per lap is already at its minimum 1), nor for dinhthan (`uses` 1, `turns` 1 at their minimums): the registry declares no variant, so a change of effect has to be added by the owner first. kimdan (+2 pp) and the rest are inside what I would leave alone.

Target effect per cell, change in pp [CI] (hold-out, n = games the character sat in; Team Mode cells are team wins). Before = baseline win rate on the hold-out seeds.

| Candidate (change) | hex Solo 6,000 | square Solo 6,000 | hex Team 4 4,000 | hex Team 6 4,000 | square Team 4 4,000 |
|---|---|---|---|---|---|
| banker-rate-35 (BANKER_RATE 0.05 -> 0.035) | 46.3 -> 38.4: -7.9 [-11.2, -4.6] | 46.7 -> 40.2: -6.6 [-10.5, -2.6] | 64.1 -> 58.3: -5.8 [-9.7, -1.9] | 45.7 -> 39.9: -5.8 [-9.0, -2.6] | 60.8 -> 54.6: -6.2 [-10.2, -2.2] |
| banker-rate-25 (-> 0.025) | 33.1: -13.2 [-17.3, -9.1] | 34.7: -12.0 [-16.5, -7.4] | 56.0: -8.1 [-12.9, -3.3] | 35.8: -9.9 [-13.7, -6.2] | 50.8: -10.0 [-14.5, -5.4] |
| banker-rate-15 (-> 0.015) | 27.3: -19.0 [-23.2, -14.6] | 29.1: -17.6 [-22.6, -12.5] | 53.1: -11.0 [-16.3, -5.7] | 31.8: -14.0 [-18.2, -9.7] | 50.2: -10.6 [-15.4, -5.8] |
| phoenix-mult-15 (PHOENIX_MULT 2 -> 1.5) | 36.9 -> 27.8: -9.1 [-12.9, -5.3] | 53.0 -> 40.2: -12.8 [-18.0, -7.5] | 60.3 -> 53.2: -7.1 [-11.1, -3.1] | 35.0 -> 32.0: -3.0 [-6.3, +0.2] | 58.4 -> 52.6: -5.8 [-10.9, -0.7] |
| avenger-back-70 (AVENGER_BACK 0.85 -> 0.7) | 33.6 -> 29.1: -4.5 [-7.4, -1.7] | 46.5 -> 42.4: -4.2 [-8.3, 0.0] | 60.4 -> 57.7: -2.7 [-5.6, +0.3] | 38.0 -> 34.0: -4.1 [-6.8, -1.3] | 59.0 -> 57.3: -1.7 [-5.3, +1.8] |
| wizard-chance-70 (WIZARD_CHANCE 1 -> 0.7) | 26.1 -> 24.8: -1.3 [-4.7, +2.1] | 39.4 -> 34.4: -5.0 [-9.4, -0.6] | 58.0 -> 51.7: -6.2 [-10.2, -2.2] | 36.6 -> 34.1: -2.5 [-6.4, +1.5] | 68.8 -> 60.7: -8.1 [-12.6, -3.5] |
| police-chance-30 (POLICE_CHANCE 0.2 -> 0.3) | 17.5 -> 20.1: +2.6 [-1.2, +6.4] | 28.7 -> 29.3: +0.6 [-4.0, +5.2] | 50.7 -> 50.5: -0.2 [-5.5, +5.1] | 29.3 -> 30.3: +1.0 [-3.8, +5.7] | 45.2 -> 46.5: +1.3 [-3.5, +6.0] |
| lawyer-fine-450 (LAWYER_FINE 300 -> 450) | 22.3 -> 21.9: -0.4 [-1.3, +0.5] | 28.2 -> 28.4: +0.2 [-0.9, +1.3] | 49.4 -> 49.8: +0.4 [-0.3, +1.1] | 32.2 -> 32.2: 0.0 | 43.4 -> 43.6: +0.2 [-0.3, +0.7] |

Skill candidates (change of the paired lift of the skill, pp [95% CI]; skills on, hold-out seeds 24122691, 3,333 to 5,000 games per cell):

| Candidate | hex Solo | square Solo | hex Team 4 | hex Team 6 | square Team 4 |
|---|---|---|---|---|---|
| mailo-toll-6 (tollRate 0.10 -> 0.06) | +8.8 -> +5.4: -3.4 [-5.8, -1.1] | +7.1 -> +2.9: -4.2 [-6.8, -1.7] | +5.2 -> +3.3: -2.0 [-4.4, +0.5] | +7.6 -> +4.9: -2.7 [-5.2, -0.2] | +4.0 -> +2.5: -1.5 [-4.4, +1.3] |
| sucdia-max-6 (maxSteps 4 -> 6) | -3.6 -> -3.8: -0.1 [-4.0, +3.8] | -1.6 -> -1.6: 0.0 [-4.6, +4.6] | -3.9 -> -3.9: 0.0 [-6.2, +6.2] | -4.8 -> -4.9: -0.1 [-4.8, +4.7] | -3.2 -> -3.2: 0.0 [-6.0, +6.0] |

Side effects (all candidates, all cells; `data/candidates.md`): in 32 of the 40 character-candidate cells no other character leaves its 99% interval; in the other 8 cells 1 to 3 other characters show +1.1 to +1.7 pp (spy, dancer, insurer, avenger, fairy, pilot, hacker, architect, mc; dancer and insurer on hex Solo for both banker-rate-25 and -15, which share the same banker effect): about what 31 characters x 40 cells x 1% false flags would give (12), so I treat them as noise. Game length changes by at most 0.06 round and 0.18 turn in absolute value (banker-rate-15: +0.05 round, +0.17 turn on hex Solo: significant but negligible); bankruptcies per game change by at most +0.022 (banker-rate-25, hex Team 6) and go up only with the banker candidates; phoenix-mult-15 lowers them by 0.005 to 0.007. The winner of a game changes in 1.6 to 9.2% of the paired games (in the Team cells this share counts the winning seat, not the team, see L2: it is inflated, e.g. 3.4% by seat vs 2.1% by team for banker-rate-25 on hex Team 4) (lawyer-fine-450: 0.0 to 0.3%, i.e. almost never triggers). Mailo-toll-6: bankruptcies -0.002 to -0.011 per game, `chef +2.1` in one cell.

Reading of the measurements (and what they do not show):

- **Banker:** the dose response is clean (rate 0.035 / 0.025 / 0.015 removes about 7 / 12 / 18 pp on Solo). Against the fair shares of the same cell (hex Solo 25.6%, square Solo 33.2%, hex Team 4 / 6 / square Team 4: 50 / 33.3 / 50%): rate-25 leaves banker above fair everywhere (+7.5 hex Solo, +1.5 square Solo, +6 hex Team 4, +2.5 hex Team 6, +0.8 square Team 4); rate-15 gets 27.3 / 29.1 / 53.1 / 31.8 / 50.2: on target for hex Solo and square Team 4 and 4 pp below fair on square Solo (not significant, interval about +/-5 pp). banker-rate-15 was created after the -35 / -25 results were known; the first two were written before any hold-out game was played. The predictions written in the files (made before measuring) held to within about 2 pp on hex Solo: banker-rate-35 predicted +11 pp over fair, measured +12.8 (38.4% vs 25.6%); banker-rate-25 predicted about +8, measured +7.5; banker-rate-15 predicted within 5 pp of fair, measured +1.7 (27.3%). The text "about a third / about half of the excess" in the first two files was loose (observed 43% and 72% of the baseline excess).
- **Phoenix:** the prediction (excess roughly halves) held and was exceeded on hex Solo (36.9% -> 27.8%, fair 25.2%: most of the gap closed) and partly on the square board (53.0% -> 40.2%, fair 33.0%: still +7 above fair). Hex Team 6 has no phoenix problem to fix (-3.0, CI includes 0).
- **Avenger:** -4.5 / -4.2 / -2.7 / -4.1 / -1.7 against an excess of +7.7 / +8.9 / +0.9 (hex Team) / +10.4: halves the excess; square Team 4 needs more (CI includes 0).
- **Wizard:** works on the board where the problem is (square: -5.0 Solo, -8.1 Team 4; excess +7.4 / +18.7), no change on hex Solo (nothing to fix there). Square Team remains high (60.7% against 50% fair).
- **Police (+0.1 chance):** **not proven**: all CIs include 0 (+2.6 [-1.2, +6.4] on hex Solo). My expectation ("rises by 2-4 pp on hex Solo") is inside the interval but not shown. A bigger step would be needed (`POLICE_CHANCE` is the only number of the ability), and the cause may be the bot: police is among the characters that go bankrupt most often on the square board (36.0% of its Solo games, only monkey is higher with 37.9%).
- **Lawyer-fine-450:** **no effect at all** (the winner changes in 0.0 to 0.3% of the games): the fine of the lawyer almost never happens against these bots, so `LAWYER_FINE` is not the lever; lawyer's low win rate is not caused by the size of the fine. My expectation (rises 1-3 pp) was **wrong**.
- **mailo-toll-6:** halves the lift (+8.8 -> +5.4, +7.1 -> +2.9, ...), significant on 3 of 5 cells at 95%; residual lift +2.5 to +5. A passive that depends on level-5 squares (`rentBase`, only fires when a foe passes over a landmark the holder owns), so it does not depend on bot skill use but on how many landmarks the table builds.
- **sucdia-max-6:** **does not change the lift** (-0.1 [-4.0, +3.8]); the skill is used once per match and its use is decided by the bot's landing-square score. The negative lift is therefore not about the size of the range; the cause is bot use (or the lift of a one-shot skill that replaces a roll), and a value change is not the right lever. My expectation (lift toward 0 on hex Team) was **wrong**.

## 7. Decision table for the approver

Rules applied: abilities change values only (BALANCE keys); no skill declares a variant, so skill candidates are value-only. "needs V5" = the effect on the base bots is measured, but the direction depends on how the bot spends money / takes risks, so it should be measured again with a bot that plays well before the owner decides. None of these is accepted by me.

| Candidate | Evidence (baseline -> hold-out; characters 99% intervals, skill lifts 95%) | Measured effect (same intervals) | Recommendation | Risk |
|---|---|---|---|---|
| banker-rate-25 | banker +18.4 / +12.6 / +16.4 / +6.9 pp (z 11 / 6 / 16 / 3), skills-on replication same; hold-out 46% / 47% / 64% / 46% / 61% | -13.2 / -12.0 / -8.1 / -9.9 / -10.0 pp, all CI exclude 0, banker never falls below fair; no other character outside its interval | **the one I would pick as interim step**; accept after a V5 re-measure (banker earns interest on idle cash, a bot that invests earns less) | low; the rule text and the character card in the UI show the % (`BANKER_RATE` is printed in `skill:` text, no extra file) |
| banker-rate-15 | same | -19.0 / -17.6 / -11.0 / -14.0 / -10.6 pp | needs V5; reaches fair on hex Solo and square Team 4; square Solo ends 4 pp below fair, which is **not significant** (99% interval about +/-5 pp), so an overshoot is possible but not shown. Chosen after seeing the -35 / -25 results (not blind; the dose is monotone) | medium |
| banker-rate-35 | same | -7.9 / -6.6 / -5.8 / -5.8 / -6.2 pp | reject as too small (banker stays at +13 on hex Solo); superseded by -25 | low |
| phoenix-mult-15 | phoenix +8.8 / +14.7 / +1.8 / +10.7 pp; hold-out 37% / 53% / 60% / 35% / 58% | -9.1 / -12.8 / -7.1 / -3.0 / -5.8 pp; no side effect; bankruptcies -0.005 | needs V5 (phoenix lives on being among the poorest: how bots lose money decides it); otherwise good | medium: it changes both the rent and the salary multiplier (one key); text shows `PHOENIX_MULT` |
| avenger-back-70 | avenger +7.7 / +8.9 / +0.9 / +10.4 pp | -4.5 / -4.2 / -2.7 / -4.1 / -1.7 pp, 99% CI includes 0 in 2 cells | needs V5 (small step; may need a second step) | low |
| wizard-chance-70 | wizard clear high on the square board (+7.4 solo, +18.7 Team), hex Solo none | square -5.0 / -8.1; hex Team 4 -6.2, hex Solo -1.3 (n.s.) | needs V5; square Team still +10 above fair, so probably `WIZARD_HITS` or a second step is needed | medium: the effect is board dependent (hex has 6+ seats) |
| police-chance-30 | police -7.5 / -4.1 / -4.3 / -3.7 pp (likely low: z beyond 3.1 on the hex board only; 8 of 8 cells negative) | +2.6 / +0.6 / -0.2 / +1.0 / +1.3, **all CI include 0** | **inconclusive** (not a rejection of the idea): +0.1 chance is below what 4,000 to 6,000 games can resolve (+/-4 pp). Suggested: a larger step (0.35 to 0.4) with at least 10,000 games per cell, after V5 | low |
| lawyer-fine-450 | lawyer -4.2 / -5.5 / -3.2 / -4.1 pp (hint only) | ~0 (winner changed in 0 to 0.3% of the games) | reject: `LAWYER_FINE` is not the lever against these bots | none |
| mailo-toll-6 | mailo lift +8.2 / +7.3 / +8.2 / +5.1 pp (z 9 / 8 / 16 / 6), mixed tables the same sign (+2.8 to +7.4); hold-out +8.8 / +7.1 / +5.2 / +7.6 / +4.0 | lift -3.4 / -4.2 / -2.0 / -2.7 / -1.5 pp (3 of 5 CI exclude 0); no character moves | **accept-candidate, strongest evidence of the batch** (a passive: the bot's play matters little); a second step (0.04) would be measured afterwards | low game risk; **an accepted skill change needs `tycoon-skills/skills.js` (registry), `texts.js`, the rules hub and the skill picker updated (docs checklist; skill-text sync)**: the tooltip shows `tollRate` |
| sucdia-max-6 | sucdia lift -0.8 / -1.5 / -3.1 / -6.2 pp (clear only in Team) | lift change 0.0 [-4, +4] | reject (no effect) / needs V5: the weakness is how the bot uses a one-shot roll replacement, not its range | low |
| (no file) thoikhong | lift +10.6 / +15.4 / +6.1 / +11.9 pp, the largest skill outlier, same sign in mixed tables (+4.6 to +10.5) | - | **the owner should add a registry variant**: `uses` is already at its minimum 1 per lap, there is no value to lower. Needs a named variant with `nameVi` and tooltip | high: strongest skill, no value lever |

Accepted skill changes also require the same text sync as for tuning (`texts.js`, rules hub, picker) as D17 / `skill-text-sync` say; the character cards print the BALANCE values automatically.

## 8. Limits (summary)

- Base bots only. Thường plays skills by simple rules; the strategic bot plays none; personalities were measured only as one seat among Thường seats. Skills and characters that depend on good play (money management, timing, targets) are mis-measured in a known direction: weak skills may be weak only because of the bot (sucdia, dihinh, tamhuu, bequan, nguctrung), and characters that benefit from idle cash (banker) or from being poor (phoenix) are tied to how these bots spend and lose.
- Samples: 4,000 to 6,000 games per cell, about 500 to 800 appearances per character per cell, 1,500 to 2,000 paired games per skill per cell; interval half-width about 4 pp (characters, 99%) and 2.5 to 3.5 pp (lift, 95%) per cell. Team cells are slightly too narrow (seats of one team correlate). Trios: 100 to 250 seats each, not readable.
- Multiple comparisons: 32 characters and 25 skills in 8 cells each; "clear" means |z| >= 3.1 in at least 2 cells and the same sign. Pair / trio rows are corrected by the Lab (Bonferroni over all rows of a run); the single-skill lifts in my pooled tables are not corrected beyond the z threshold.
- The pooled tables use a normal interval on the discordant pairs; the Lab's own tables use McNemar / Newcombe. They agree within rounding.
- Hold-out for the candidates is on fresh seeds, but the baseline cells that motivated the candidate and the hold-out cells use the same bots and the same rules; this tests the reproducibility of the effect, not its dependence on the bot.
- Team Mode character effects in the stored `compare.json` files of this report are seat wins (L2, made before the fix `9b3f1f6`); the team-win numbers above were recomputed from the games.
- Not measured: Khó / strategic as player, V5, skills-on games with the Hard bot, effect of any candidate under mixed tables, the interaction of two candidates (each was measured alone), `tycoon2:hex` separately (identical to `tycoon-hex`).

## 9. Files

- `docs/design/b2/run-baseline.sh`, `run-candidates.sh`, `run-combos.sh`, `summarize.js`, `candidates-summary.js`: scripts (reproduce everything; raw runs are in `balance/runs`, git-ignored).
- `docs/design/b2/data/`: `summary.md` (characters and skills, all cells), `characters.csv`, `skill-lift.csv`, `runs.csv`, `manifests.csv` (seed / options / hashes of every run), `combos.md`, `combos-pairs.csv`, `candidates.md`, `candidates.csv`, `reports/*.md` (Lab reports of the baseline runs).
- `balance/config/candidates/*.json`: the 10 candidates.
- `balance/HISTORY.md`: one entry with status `proposed`.

## 10. History entry (template, also added to `balance/HISTORY.md`)

```
### 2026-12-24 b2-preliminary-batch - proposed
- Kind: value (10 candidates: banker-rate-35 / -25 / -15, phoenix-mult-15, avenger-back-70, wizard-chance-70, police-chance-30, lawyer-fine-450, mailo-toll-6, sucdia-max-6).
- Reason: PRELIMINARY baseline with the base computers only (V5 not done). Clear outliers: characters banker, phoenix, avenger, wizard (high), police (likely low); skills thoikhong, mailo (high lift), sucdia (low lift in Team). Runs b2-off-*, b2-on-*, seeds 24122601-24122604, docs/design/b2/baseline-report.md.
- Measured: hold-out seeds 24122690 / 24122691, 4,000 to 6,000 games per cell, paired (balance:compare, balance:skillreport). banker-rate-25: -8 to -13 pp on banker; phoenix-mult-15: -3 to -13 pp; mailo-toll-6: lift -1.5 to -4.2 pp; lawyer-fine-450 and sucdia-max-6 no effect; police-chance-30 not proven.
- Decision: none yet (approver / owner). No candidate has been applied to BALANCE or to the skill registry.
```
