# Q1 report: apply banker-rate-25 (BANKER_RATE 0.05 -> 0.025), temporary step

Date: 2026-12-24. Base commit 866c13b. Task Q1 of `decisions.md` §3. Verdict: **precondition holds, change applied.**

## 1. Precondition (skills OFF, strategic / Khó bot on every seat, Solo)

Rule (`decisions.md` §2, banker-rate-25 row): apply only if the banker is not significantly BELOW its fair share with the strategic bot (99% interval).
A = defaults (BANKER_RATE 0.05), B = `balance/config/candidates/banker-rate-25.json`. Same per-game seeds on both sides (paired). Fresh seeds, not used in
`docs/design/b2` (those are 24122601-24122603 and 24122690-24122691). Fair share = mean of 1/players over the games that have a banker seat. Interval:
Wilson 99% on the banker's win rate (`q1-fair.js`); the paired difference B - A is `balance:compare` (99% Newcombe, McNemar).

### 1.1 Decisive tables: every seat plays the strategic bot

| cell | games (banker games) | side | banker win rate [99% CI] | fair | excess | vs fair |
|---|---|---|---|---|---|---|
| hex Solo 2-6, seed 24122810 | 4000 (497) | A 0.05 | 41.6% [36.1, 47.4] | 24.9% | +16.7 pp | above (significant) |
| hex Solo 2-6, seed 24122810 | 4000 (497) | **B 0.025** | **26.0% [21.2, 31.3]** | 24.9% | **+1.0 pp** | inside the interval |
| square Solo 2-4, seed 24122810 | 4000 (366) | A 0.05 | 37.2% [30.9, 43.8] | 33.3% | +3.9 pp | inside |
| square Solo 2-4, seed 24122810 | 4000 (366) | **B 0.025** | **30.1% [24.3, 36.5]** | 33.3% | **-3.2 pp** | inside (not significant, low power) |
| square Solo 2-4, seed 24122811 (repeat, more games) | 8000 (764) | A 0.05 | 43.7% [39.2, 48.4] | 33.6% | +10.1 pp | above (significant) |
| square Solo 2-4, seed 24122811 (repeat, more games) | 8000 (764) | **B 0.025** | **35.7% [31.4, 40.3]** | 33.6% | **+2.1 pp** | inside |

The square cell of the first seed had a point estimate of -3.2 pp with only 366 banker games (interval about +-6 pp), so I played 8,000 more games on another seed
to be sure: there it is +2.1 pp. Pooled over both square seeds (12,000 games, 1,130 banker games) B is 33.9% (383 / 1,130) against a fair share of 33.5%: no sign of being below fair.
In no cell is the banker significantly below the fair share. Paired effect of the change with the strategic bot:

| cell | banker B - A [99% CI] | lost / gained | winner changed | rounds | bankruptcies per game |
|---|---|---|---|---|---|
| hex Solo | -15.7 pp [-20.4, -10.9] | 88 / 10 | 3.8% | +0.04 | +0.011 |
| square Solo (24122810) | -7.1 pp [-12.6, -1.5] | 45 / 19 | 2.5% | +0.02 | +0.009 |
| square Solo (24122811) | -8.0 pp [-11.8, -4.2] | 97 / 36 | 2.5% | +0.04 | +0.005 |

The strategic bot overall does not change the picture of `baseline-report.md`: the old default is far above fair with it too (+16.7 / +3.9 / +10.1 pp), and
0.025 brings it to about fair, not below. Nothing else moves (no other character flagged; the only flags are `banker` and tiny global means).

### 1.2 Context tables (same seed 24122810, 4,000 games per side)

| table | cell | A banker | B banker | B - A [99% CI] | B vs fair [99% CI] |
|---|---|---|---|---|---|
| builtin (Thường) on every seat | hex | 47.7% | 32.2% | -15.5 pp [-20.4, -10.4] | +7.3 pp, above (fair 24.9%) |
| builtin on every seat | square | 41.0% | 32.8% | -8.2 pp [-13.3, -3.0] | -0.5 pp, inside (fair 33.3%) |
| mixed: 1 strategic seat among builtin seats (rotates) | hex | 47.3% | 30.6% | -16.7 pp [-21.6, -11.6] | +5.6 pp, above |
| mixed: 1 strategic seat among builtin seats | square | 39.1% | 29.2% | -9.8 pp [-15.5, -4.1] | -4.1 pp, inside (fair 33.3%) |

Consistent with the B2 report (hex Solo +7.5, square Solo +1.5 above fair after the change; there with other seeds). Not below fair in any cell either.

### 1.3 Commands, seeds, hashes

Raw runs are in `balance/runs/` (git-ignored). Scripts: `docs/design/b2/run-q1.sh` (all runs and compares), `docs/design/b2/q1-run.js` (plays one side with a seat policy:
`balance/simulate.js` and `balance/compare.js` take no `--policy` flag, a policy is an API option), `docs/design/b2/q1-fair.js` (banker rate against fair).
Played at most 4 processes at a time, `nice -n 10`, one worker each.

```
zsh docs/design/b2/run-q1.sh 1     # all-strategic, hex + square, seed 24122810, 4000 games, A and B, then balance:compare --a <A> --b <B>
zsh docs/design/b2/run-q1.sh 2     # mixed and all-builtin tables, same seed
# repeat of the square cell (one side shown; B adds --balance balance/config/candidates/banker-rate-25.json):
node docs/design/b2/q1-run.js --policy all-strategic --board tycoon2:square --games 8000 --seed 24122811 --players 2-4 --run-id q1-all-strategic-sq2-A
node balance/compare.js --a balance/runs/q1-all-strategic-sq2-A --b balance/runs/q1-all-strategic-sq2-B --compare-id q1-cmp-all-strategic-sq2
node docs/design/b2/q1-fair.js balance/runs/q1-all-strategic-hex-A balance/runs/q1-all-strategic-hex-B ...
```

Each side: `node docs/design/b2/q1-run.js --policy <all-strategic|mixed|all-builtin> --board <tycoon-hex|tycoon2:square> --games <n> --seed <s> --players <2-6|2-4> [--balance <candidate>] --run-id q1-<policy>-<hex|sq>-<A|B>`.
Skills off (default options mortOn / aucOn / loanOn). Balance hash A `01ffd4af7482d91f` (defaults 0.05), B `e3a8609c82875abd` (BANKER_RATE 0.025; this is the new default hash).

| run | config hash | engine hash |
|---|---|---|
| all-strategic hex A / B | d8a0db0b95032481 / ab3a4e89140c88b8 | 86d56ce0aca704e5 |
| all-strategic square A / B (both seeds) | 0d3d2c9b8566f107 / e277c6c43a0875fc | ce684a5c23506970 |
| mixed hex A / B | d8a0db0b95032481 / ab3a4e89140c88b8 | 86d56ce0aca704e5 |
| mixed square A / B | 0d3d2c9b8566f107 / e277c6c43a0875fc | ce684a5c23506970 |
| builtin hex A / B | 5e7ed362faaeb4bf / 661be8cb1da2e414 | 11565743e41556dc |
| builtin square A / B | aadd57f281d32da2 / 61446e8cde12c32e | 5496c13360071f9f |

(Engine hashes are those of the engine before this change; the runs were played before it was edited.)

## 2. What was applied

- `tycoon-hex/engine.js`: `BALANCE.BANKER_RATE` 0.05 -> 0.025 (the only source of the default); `node tycoon2/build.js` regenerated `tycoon2/engine.js`
  (`tycoon2/index.html` and `tycoon/index.html` come out byte-identical at this commit).
- Banker character text: it interpolated `pct(BANKER_RATE)` = `Math.round(x * 100)`, which would print "3%" for 0.025. Added `pct1` (one decimal, comma, as `xTimes`
  does) used by the banker card only: it now reads "nhận lãi 2,5% tiền mặt đang có". The picker, skill bar and rules text read the card from the engine, so nothing else is hard-coded
  (`rg "5%|0,05|lãi"` in root `index.html` and `tycoon-hex/index.html` finds no banker number; the "5%" there are loan / mortgage interest).
- Tests: `tests/balance_plays.js` pins per-game hashes of 6 games (tycoon2:hex, 4 players, seed 4). Game index 4 has a banker seat in every set, so its hash changed; the
  other five games of each set are identical. Re-pinned only that one hash in each of the four sets (the other two pins had no banker game and did not fail).
- `balance/config/candidates/banker-rate-25.json`: `status` added. **Side effect:** the override now equals the default, so `balance:validate` (default directory) reports this file as a no-op
  (9 of 10 valid, exit 1). It is kept as the record; the approver may move it or relax the rule.
  **Approver, at the merge:** the file moved to `balance/config/candidates/applied/banker-rate-25.json` (not scanned by `balance:validate`: 9 of 9 valid, exit 0). The commands of §1.3 name the
  old path; to replay them use the tree before the merge commit (default 0.05) and the file from `applied/`.
- `balance/HISTORY.md`, `docs/design/b2/decisions.md`, `DEVELOPMENT.md`: status updates.

## 3. Golden trace

`node tests/tycoon_golden.js` passes **unchanged** on all three boards (22 + 14 + 22 games, skills off, skills on with empty picks): none of the golden games contains
the banker character (the character lists in `tests/golden/*.json` have no `banker`; `grep -c banker tests/golden/*.json` = 0), so the skills-off trace does not move and
**no re-record was made**. `tests/golden/*.json` are not modified.

## 4. Tests run after the change

tycoon_golden, tycoon_balance, tycoon_legal, tycoon_sim, tycoon_team, tycoon_rng, tycoon_srv, tycoon_skills_* (hooks, s5-s9, bot, debt, dice, move, rent, room), balance_* (bots, cli, compare,
metrics, personalities, plays, skillreport, skillsim, team, validate), tycoon-skills/test/{icons,skills,texts}.js: all pass (balance_plays after the re-pin). `tests/ui_skills.js` was not run:
no UI code changed and `playwright-core` is not installed in this worktree. `npm run build:check` compares with the committed files, so it is clean only once the merge commit includes `tycoon2/engine.js`.
Not done (not asked): a new skills-off baseline of the six cells under the new balance hash (`decisions.md` §3 Q1 step 5).
