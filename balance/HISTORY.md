# Balance history

One entry per candidate the owner decided on, newest first. The reviewer reads this before proposing anything
(`balance/REVIEW.md`). Accepting a candidate means editing `BALANCE` (abilities) or the skill registry
(`tycoon-skills/skills.js`) in a normal commit; the candidate file stays in `balance/config/candidates/` as the record.

Entry format:

```
### <date> <candidate id> — accepted | rejected | postponed
- Kind: value | effect. Change: <key> <old> -> <new> (or skill id and param / variant).
- Reason: <what the baseline showed, run id and board>.
- Measured: <compare run id, paired difference with interval, games, seeds>.
- Decision: <owner's reason in one line>.
```

## Entries

### 2026-12-24 b2-preliminary-batch - proposed
- Kind: value (10 candidates in `balance/config/candidates/`: banker-rate-35 / -25 / -15, phoenix-mult-15, avenger-back-70, wizard-chance-70, police-chance-30, lawyer-fine-450, mailo-toll-6, sucdia-max-6).
- Reason: PRELIMINARY baseline with the base computers only (V5 not done). Clear outliers: characters banker, phoenix, avenger, wizard (high), police (likely low); skills thoikhong and mailo (high paired lift), sucdia (low lift in Team). Runs b2-off-*, b2-on-*, seeds 24122601-24122604, report `docs/design/b2/baseline-report.md`.
- Measured: hold-out seeds 24122690 / 24122691, 4,000 to 6,000 games per cell, paired (balance:compare, balance:skillreport). banker-rate-25: -8 to -13 pp on banker; phoenix-mult-15: -3 to -13 pp; mailo-toll-6: lift -1.5 to -4.2 pp; lawyer-fine-450 and sucdia-max-6 no effect; police-chance-30 inconclusive (all intervals include 0; larger step and >= 10,000 games suggested).
- Decision (approver for the owner, 2026-12-24, `docs/design/b2/decisions.md`): banker-rate-25 accepted as an interim step, to be applied by its own task after a check with the strategic bot (not applied yet); banker-rate-15, phoenix-mult-15, avenger-back-70, wizard-chance-70, mailo-toll-6 postponed until the re-measure after V5; banker-rate-35, lawyer-fine-450, sucdia-max-6 rejected; police-chance-30 inconclusive (larger step, >= 10,000 games). Nothing has been applied to BALANCE or to the skill registry.
