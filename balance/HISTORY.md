# Balance history

One entry per candidate the owner decided on, newest first. The reviewer reads this before proposing anything
(`balance/REVIEW.md`). Accepting a candidate means editing `BALANCE` (abilities) or the skill registry
(`tycoon-skills/skills.js`) in a normal commit; the candidate file moves to `balance/config/candidates/applied/` as the record (it equals the default from then on, so it is no longer a valid candidate; `balance:validate` does not scan that folder).

Entry format:

```
### <date> <candidate id> — accepted | rejected | postponed
- Kind: value | effect. Change: <key> <old> -> <new> (or skill id and param / variant).
- Reason: <what the baseline showed, run id and board>.
- Measured: <compare run id, paired difference with interval, games, seeds>.
- Decision: <owner's reason in one line>.
```

## Entries

### 2026-12-25 camp1-wave1-values - accepted (owner approved after campaign camp1 wave 1; includes phoenix-mult-15 and dieukhien-recharge-10)
- Kind: value. Change: `PHOENIX_MULT` 2 -> 1.5; mailo `tollRate` 0.1 -> 0.075; recharge (`rechargeRounds` / `rechargeLate`): thienco 8 / 4 -> 10 / 5, thoikhong 6 / 3 -> 7 / 4, diavong 10 / 5 -> 12 / 6, dieukhien 12 / 6 -> 10 / 5, phongan 10 / 5 -> 8 / 4; phongan `maxRounds` 3 -> 4.
- Reason: wave 1 (regression, 4 boards): phoenix +3.5 to +16.6 pp; mailo +4.8 to +8.5, thienco +5.6 to +8.4, thoikhong +5.1 to +6.7, diavong paired +4.0 / +5.0 (interval contains 0); dieukhien -3.0 (hex Solo), phongan outside the balance band on all four boards.
- Measured: the new values are NOT measured yet; the next campaign wave (new epoch) does that.
- Decision: owner. Half of 7 is not a whole number: thoikhong waits 4 late rounds (rounded up, the change is a nerf). Điều Khiển (approver, on the owner's order): `turns` stays 1, one small step to the control-class cadence; `dieukhien-turns-2` is the next step if it stays weak.

### 2026-12-25 dongsinh-both-ways - accepted (owner request, task ENG-6; numbers provisional)
- Kind: effect. Change: Viện Trợ Đồng Đội (`dongsinh`) also aids in reverse: when the HOLDER is short for a forced payment, the teammate (no skill needed) pays up to capV0 x V0 and the holder receives `passRate` (0.75) of it; one aid per debt, forward first; no new param.
- Reason: owner request (a holder who is poorer than his teammate got nothing from his own skill).
- Measured (hex and square Team 4, 4 computers builtin, 800 pairs, seed 8501, holder + 1 random skill, others 2 from the other 25): hex lift -0.1 [-1.2, +0.9] -> -0.6 [-2.0, +0.8] pp, holder bankrupt 12.6 -> 11.3 % (off 11.5 %); square +0.5 [-0.8, +1.8] -> +0.6 [-1.2, +2.4] pp, bankrupt 26.3 -> 22.9 % (off 25.9 %); the reverse aid fires in 38 % (hex) / 43 % (square) of the games. Details: `docs/design/skills-engine-integration.md` §9.17.
- Decision: pending (no tuning done; the lift stays within noise).

### 2026-12-24 bequan-tang-hinh - accepted (owner-approved redesign, task ENG-3; numbers provisional, the owner knows it will be very strong)
- Kind: effect. Change: Ẩn Thân (`bequan`: skip the roll, stand still, no money lost to foes until the next turn) -> `nameVi` Tàng Hình: the player moves as usual and during that one move turn is immune to everything on the road and at the destination (no trap, ward, toll, rent, tax, Côn Đảo, card fine; foes' marks do not bite) and cannot buy a property another player owns. No longer a replace-the-roll skill. Params unchanged: `uses` 1, `turns` 1 (now the number of own MOVE turns), recharge 8 / 4 / 20.
- Reason: the old skill measured +0.6 .. +1.9 pp (a holder saw it fire in 4 % of its uses): never worth a pick.
- Measured (4 computers builtin, `skillreport --lift all` with the pool bequan, mailo, kimdan, nguctrung, dinhthan, diavong, hoathach, sucdia, tietlo, seed 8101, round limit 40, 3,000 games per cell, about 1,860 paired games): lift new +5.2 [+3.3, +7.0] hex Solo / +6.8 [+4.9, +8.7] square Solo / +6.8 [+4.9, +8.8] hex Team 4, old +1.2 / +0.6 / +1.9; same pool: mailo +9.2 / +9.3 / +7.1, kimdan +5.3 / +4.3 / +4.4, diavong +5.0 / +5.0 / +5.6 (no longer clearly below the top group; below mailo). 3.2 / 2.8 / 3.4 uses per holder per game (old 1.4 / 1.1 / 1.5), about 414 money saved per trigger.
- Decision: pending. Levers, not applied (candidate files): recharge 12 / 6 (`bequan-recharge-12.json`: lift +4.2 / +3.7 / +5.2) and 16 / 8 (`bequan-recharge-16.json`: +3.8 / +4.2 / +4.0); a cap on the waived rent / tolls would be a new param (not implemented). Details: `docs/design/skills-engine-integration.md` §9.15.

### 2026-12-24 nguctrung-double-trigger - accepted (owner-approved redesign, task P5; merged in a9ed79b, approved by Fable 5.2 for the owner after the independent review, verdict approve with fixes, all fixes applied; numbers provisional; plain name `Cướp Đường` chosen by the owner 2026-12-24)
- Kind: effect. Change: Vượt Ngục Bỏ Trốn / Ngục Trung usable on ANY double (not "the first move after leaving Côn Đảo"); `nameVi` -> `Cướp Đường` (chosen by the owner 2026-12-24); `uses` 2 -> 1, `maxExtra` 3 -> 1 (the `jailExit` mark is retired).
- Reason: 55 % of holders never saw it (pacing proposals B.3); with the old numbers the new trigger is too strong.
- Measured (4 computers builtin, `skillreport --lift all` with the pool thienhang, nhatban, nguctrung, kimdan, mailo, hoathach, bequan, sucdia, tietlo, seed 7101, round limit 40; hex Solo / square Solo / hex Team 4): holders that saw it 81 / 77 / 85 % (was 45 / 37 / 44 %); lift old numbers +5.8 / +7.0 / +7.9 pp (1,500 games, G1 fails in Team), chosen numbers +2.9 [+1.0, +4.9] / +4.0 [+2.0, +6.0] / +3.8 [+1.3, +6.2] (3,000 games). Other variants in `docs/design/skills-engine-integration.md` §9.13.
- Decision: the redesign is the owner's; the name is decided (`Cướp Đường`); the numbers stay provisional (owner to confirm whether +3 to +4 pp is acceptable for a double-triggered skill).

### 2026-12-24 nhatban-partial-later - accepted (owner-approved redesign, task P5; merged in a9ed79b, approved by Fable 5.2 for the owner after the independent review, verdict approve with fixes, all fixes applied; rates provisional)
- Kind: effect + value. Change: Sưu Tầm Sinh Lời pays when a colour group reaches level "one city short" (new `partialRate` 0.08, once per group and match, groups of 3+ cities) and on every completion: `rate` 0.2 for the first, new `laterRate` 0.1 for later ones, `uses` 1 -> 3 completions per group; no cooldown (owner: buy / sell abuse is allowed).
- Reason: 75 % of holders never completed a group (pacing proposals B.3).
- Measured (same runs as above, 3,000 games per cell): holders that saw it 80 / 77 / 87 % (was 27 / 66 / 22 %); money moved 4.1 / 6.0 / 4.9 % of V0 per holder (was 1.2 %, hex Solo); lift +0.9 [+0.2, +1.6] / +0.9 [-0.1, +1.9] / +0.6 [-0.4, +1.6] pp.
- Decision: `uses` 3 is the only cap on repeated completions; the owner may raise it (range 9) if it reads as an anti-abuse limit.

### 2026-12-24 thienhang-start-bonus - accepted (owner-approved redesign, task P5; merged in a9ed79b, approved by Fable 5.2 for the owner after the independent review, verdict approve with fixes, all fixes applied; rate provisional)
- Kind: effect + value. Change: Lộc Trời also pays `startRate` 0.1 of the net salary every time its holder passes Start (no use limit; the card bonus 50 %, 1 per lap, is unchanged).
- Reason: 67 % of holders never drew a money card (pacing proposals B.3).
- Measured (same runs, 3,000 games per cell): holders that saw it 100 % in every cell (was 28 / 16 / 28 %); money moved 9.2 / 10.6 / 10.5 % of V0 per holder (was 4.5 %, hex Solo); lift +0.9 [+0.1, +1.6] / +1.4 [+0.3, +2.4] / +1.6 [+0.3, +2.9] pp; guards G1 to G3 hold on the 9-skill pool (G1 -1.4 .. +2.0 for the three skills, G2 none below -3, G3 sd 3.2 / 2.5 / 2.0).
- Decision: owner approved the trigger; `startRate` 0.1 follows the pacing proposal and was not tuned.

### 2026-12-24 dongsinh-pass-75 - accepted (owner feedback FB1-D; not a Lab candidate; merged in 02fb946; 0.75 provisional until the Q4 re-measure)
- Kind: effect + value. Change: Viện Trợ Đồng Đội became a lossy transfer, new param `passRate` 1 (equal) -> 0.75 (the teammate gets 75% of what the helper pays).
- Reason: owner: the helper loses little and the teammate gains a lot, like a gift.
- Measured (hex Team and square Team, 4 computers, seed 5101, 3,000 games, `skillreport --lift all`): holder lift +1.3 -> +0.9 pp (hex), -0.1 -> -0.1 pp (square), both intervals contain 0; 0.8 uses per pick.
- Decision: owner request relayed by the lead; details `docs/design/b2/decisions.md` §6 FB1-D. `cankhon-recharge-10` was measured in the same batch and NOT applied (lift -0.1 to -0.3 pp). Reviewed independently and merged by the approver (Fable, 02fb946); the reviewer's own 1,200-game run gave -2.8 pp [-5.9, +0.2] for hex Team, so the effect is inside the noise: tune only on 3,000 games or more.

### 2026-12-24 skill-recharge-cadence - accepted (engine change P1, merged in 27f2f9d; cooldown numbers provisional until P0)
- Kind: effect (a new limit kind, not a Lab candidate). Change: the 20 skills with `per: 'match'` become `per: 'recharge'` (8 rounds, 4 from round 20; control skills 10 / 5; params `rechargeRounds`, `rechargeLate`, `lateRound`); hoathach `amountV0` 0.05 -> 0.12.
- Reason: `docs/design/pacing/decisions.md` §2a-2c (active uses per seat 1.5, target 4 to 6; late rounds quiet).
- Measured (this unit, hex Solo, 4 computers, `balance/skillreport.js --lift 0 --max-round 40`, seed 31, 1,500 games per side, HEAD 522e54a vs the worktree): active uses per seat 1.55 -> 4.11; median uses per active pick 1.0 -> 2.7; mean game length 29.3 -> 29.8 rounds. Guards G1 to G7 are not measured here (task P0 / the approver's runs).
- Decision: approver (Fable), `docs/design/pacing/decisions.md` §2b-2c. The class split of the cooldowns is PROVISIONAL until P0.

### 2026-12-24 thoikhong-recharge-6-3 - accepted (task P1b, pacing decision §R2.4; merged in 2876fcf; numbers provisional until the §R2.4 acceptance run and P6)
- Kind: effect (limit kind, not a Lab candidate). Change: `thoikhong` (Đổi Vận) `per: 'lap'` -> `per: 'recharge'`, `rechargeRounds` 6, `rechargeLate` 3, `lateRound` 20, 1 charge. Registry `tycoon-skills/skills.js`; text generated in `tycoon-skills/texts.js`.
- Reason: strongest skill (lift +16.9 pp square Solo under the lap kind) and board dependent (a lap is 6 rounds on hex, 4.6 on square); one limit kind for every limited active (`docs/design/pacing/decisions.md` §R2.4, replaces Q2).
- Measured (this unit, 4 computers builtin, `skillreport --lift all` with the pool thoikhong, mailo, kimdan, bequan, tietlo, sucdia, seed 31, 1,500 games per side, round limit 25, 1,208 paired games): hex Solo lift +11.6 pp [+8.8, +14.3] -> +7.0 pp [+4.3, +9.7], uses per holder 2.46 -> 1.95; square Solo +12.5 pp [+9.7, +15.3] -> +9.4 pp [+6.5, +12.2], 3.09 -> 2.04. Acceptance of §R2.4 (5 cells, 2,500 games, fresh seed) is still to run.
- Decision: approver of §R2.4 (GO); this unit is the implementation, reviewed and merged by the approver (2876fcf). PROVISIONAL (re-measured in P6).

### 2026-12-24 banker-rate-25 - accepted (temporary)
- Kind: value. Change: `BANKER_RATE` 0.05 -> 0.025 (`tycoon-hex/engine.js` BALANCE, generated `tycoon2/engine.js`; task Q1).
- Reason: B2 preliminary baseline: banker +18.4 / +12.6 / +16.4 / +6.9 pp over the fair share (hex Solo / square Solo / Team), reproduced on hold-out seeds (`docs/design/b2/decisions.md` §2).
- Measured (precondition of Q1, skills off, strategic bot on every seat, seed 24122810, 4,000 games per side, paired): banker hex Solo 41.6% -> 26.0% (fair 24.9%, B - A -15.7 pp, 99% CI [-20.4, -10.9]); square Solo 37.2% -> 30.1% (fair 33.3%, -7.1 pp [-12.6, -1.5]); repeat on square, seed 24122811, 8,000 games: 43.7% -> 35.7% (fair 33.6%, -8.0 pp [-11.8, -4.2]). After the change the banker is not significantly below fair in any cell (99%); builtin and mixed tables too. Full tables, commands and hashes: `docs/design/b2/q1-report.md`.
- Decision (approver, 2026-12-24, `docs/design/b2/decisions.md` §3 Q1): interim step, re-measured in B3 after V5 with more bot types; banker-rate-15 stays a possible second step only if the banker is still above fair by more than 4 pp in at least 2 cells then. Golden trace unchanged (no golden game has a banker). Approver check on a third seed (24122820, 1,500 games per side, strategic seats): banker hex Solo 44.0% -> 32.4% [24.7, 41.2] (fair 25.4%, B - A -11.6 pp [-18.4, -4.6]); square Solo 48.3% -> 35.6% [26.3, 46.1] (fair 34.0%): not below fair in either cell. Candidate file: `balance/config/candidates/applied/banker-rate-25.json`.

### 2026-12-24 b2-preliminary-batch - proposed
- Kind: value (10 candidates in `balance/config/candidates/`: banker-rate-35 / -25 / -15, phoenix-mult-15, avenger-back-70, wizard-chance-70, police-chance-30, lawyer-fine-450, mailo-toll-6, sucdia-max-6).
- Reason: PRELIMINARY baseline with the base computers only (V5 not done). Clear outliers: characters banker, phoenix, avenger, wizard (high), police (likely low); skills thoikhong and mailo (high paired lift), sucdia (low lift in Team). Runs b2-off-*, b2-on-*, seeds 24122601-24122604, report `docs/design/b2/baseline-report.md`.
- Measured: hold-out seeds 24122690 / 24122691, 4,000 to 6,000 games per cell, paired (balance:compare, balance:skillreport). banker-rate-25: -8 to -13 pp on banker; phoenix-mult-15: -3 to -13 pp; mailo-toll-6: lift -1.5 to -4.2 pp; lawyer-fine-450 and sucdia-max-6 no effect; police-chance-30 inconclusive (all intervals include 0; larger step and >= 10,000 games suggested).
- Decision (approver for the owner, 2026-12-24, `docs/design/b2/decisions.md`): banker-rate-25 accepted as an interim step, to be applied by its own task after a check with the strategic bot (not applied yet); banker-rate-15, phoenix-mult-15, avenger-back-70, wizard-chance-70, mailo-toll-6 postponed until the re-measure after V5; banker-rate-35, lawyer-fine-450, sucdia-max-6 rejected; police-chance-30 inconclusive (larger step, >= 10,000 games). Nothing has been applied to BALANCE or to the skill registry.
