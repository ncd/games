# B2 decisions (approver, acting for the owner)

Date: 2026-12-24. Approver: Fable 5.2 (owner's proxy, `docs/process/integration-pipeline.md`). Input: `baseline-report.md` (PRELIMINARY, base
computers only, V5 not done), `data/candidates.md`, the independent review (numbers recomputed, three candidates re-run on fresh seeds) and my own
check (the fixed `balance:compare` of commit `9b3f1f6` run over the stored hold-out games gives the report's Team numbers for banker-rate-25:
64.1 -> 56.0, 45.7 -> 35.8, 60.8 -> 50.8, winner changed 2.1 / 4.4 / 1.9% by team; `summarize.js` and `candidates-summary.js` regenerate every data file
byte-identical; `balance:validate` 10 of 10).

**Nothing is applied by this merge.** No `BALANCE` value and no skill registry param changed. An accepted candidate is a queued task of its own
(§3), because it changes the skills-off game (golden trace, tests, texts, Lab baselines).

## 1. Rule I applied

- A candidate is **accepted now** only when (a) the outlier is clear in every independent cell, (b) the effect was reproduced on hold-out seeds and by the
  reviewer on a fresh seed, (c) the step cannot overshoot (the target stays at or above its fair share in every measured cell), and (d) the mechanism does
  not depend on how a bot uses the optional skills. Only banker-rate-25 passes all four.
- **Accept after V5** = the direction is right and the effect is measured, but the size depends on how the players spend, lose money or use skills; the
  candidate is re-measured in B3 (fresh hold-out seeds, more than one bot type) and then applied without a new approval if the precondition written here holds.
- Optional skills are not changed before V5 and before the UI / text units are merged (D17: play first, tune later; a skill change must update the registry,
  `texts.js`, the rules hub and the picker in the same commit).

## 2. Disposition of each candidate

Evidence columns: baseline excess over the fair share in pp (hex Solo / square Solo / hex Team / square Team 4), then the hold-out change of the target
(hex Solo / square Solo / hex Team 4 / hex Team 6 / square Team 4; characters 99% intervals, skill lifts 95%).

| Candidate | Evidence | Decision | Reason | Preconditions |
|---|---|---|---|---|
| banker-rate-25 (`BANKER_RATE` 0.05 -> 0.025) | +18.4 / +12.6 / +16.4 / +6.9 (z 11 / 6 / 16 / 3), same with skills on. Hold-out -13.2 / -12.0 / -8.1 / -9.9 / -10.0, every interval excludes 0; reviewer fresh seed -13.9. Banker stays above fair in all 5 cells (+7.5 / +1.5 / +6 / +2.5 / +0.8) | **ACCEPT NOW as an interim step** (status: **applied** 2026-12-24 by task Q1, precondition held, see `q1-report.md`) | The only candidate that passes all four rules: largest and most consistent outlier, reproduced three times, cannot overshoot against these bots, and it is a skills-off ability the owner meets in every playtest game. Waiting for V5 keeps a character at 44 to 47% in Solo tables during the whole play-first phase | Inside Q1, before the value is committed: a skills-off paired run with the strategic (Khó) bot on every seat (hex Solo and square Solo, >= 4,000 games, fresh seed). Apply only if banker is not significantly below its fair share there (99% interval). If it is, stop and report: the decision falls back to "after V5". Re-measured again in B3 |
| banker-rate-15 (-> 0.015) | Hold-out -19.0 / -17.6 / -11.0 / -14.0 / -10.6; banker 27.3% hex Solo (fair 25.6), 29.1% square Solo (fair 33.2, not significant). Chosen after the -35 / -25 results (not blind) | **ACCEPT AFTER V5, only as a second step** | It reaches fair with the base bots, where a better bot (less idle cash) is expected to lower banker further: overshoot risk. Decide in B3 from the banker number measured after Q1 | Q1 applied; V5 done; banker still above fair by more than 4 pp in at least 2 cells in the B3 re-measure |
| banker-rate-35 (-> 0.035) | Hold-out -7.9 / -6.6 / -5.8 / -5.8 / -6.2; banker stays +13 over fair on hex Solo | **REJECT** | Too small, superseded by -25 | - |
| phoenix-mult-15 (`PHOENIX_MULT` 2 -> 1.5) | +8.8 / +14.7 / +1.8 / +10.7. Hold-out -9.1 / -12.8 / -7.1 / -3.0 (n.s.) / -5.8; no side effect | **ACCEPT AFTER V5** | Clear and well measured, but phoenix lives on being among the two poorest: how players lose money decides its strength, and that is what changes with a better bot. Hex Team has no phoenix problem (+1.8), so the step also takes from a cell that is fair today | V5 done; B3 re-measure on fresh seeds with at least two bot types: phoenix still clear high (z >= 3.1) in at least 2 cells and not below fair after the change in any cell |
| avenger-back-70 (`AVENGER_BACK` 0.85 -> 0.7) | +7.7 / +8.9 / +0.9 / +10.4. Hold-out -4.5 / -4.2 / -2.7 / -4.1 / -1.7, interval includes 0 in 2 to 3 of 5 cells | **ACCEPT AFTER V5** | Right direction, small step, about half of the excess; not urgent and the smallest of the high outliers | Same as phoenix; if the excess after the step is still above +5 pp in 2 cells, a second candidate (0.6) is written and measured instead of applying twice blindly |
| wizard-chance-70 (`WIZARD_CHANCE` 1 -> 0.7) | +1.7 / +7.4 / +3.8 / +18.7 (a square-board problem). Hold-out -1.3 (n.s.) / -5.0 / -6.2 / -2.5 (n.s.) / -8.1; square Team 4 still 60.7% vs 50% | **ACCEPT AFTER V5** | Works where the problem is and does not hurt hex Solo, but one value serves two boards and square Team stays +10 over fair: the right lever may be `WIZARD_HITS` (2 -> 1) | V5 done; in B3 measure wizard-chance-70 against a new `WIZARD_HITS: 1` candidate on the same hold-out seeds and apply the one that brings both square cells closer to fair without pushing hex Solo below fair |
| police-chance-30 (`POLICE_CHANCE` 0.2 -> 0.3) | -7.5 / -4.1 / -4.3 / -3.7 (likely low, 8 of 8 cells negative). Hold-out +2.6 / +0.6 / -0.2 / +1.0 / +1.3, every interval includes 0; reviewer fresh seed -0.3 | **INCONCLUSIVE** (not applied, idea not rejected) | The step is below what 4,000 to 6,000 games resolve (about +/-4 pp) | New candidates `police-chance-35` and `police-chance-40`, >= 10,000 games per cell, after V5 (queued Q4). The 0.30 file stays as the record |
| lawyer-fine-450 (`LAWYER_FINE` 300 -> 450) | -4.2 / -5.5 / -3.2 / -4.1 (hint only). Hold-out about 0, winner changed in 0.0 to 0.3% of the games | **REJECT** | The fine almost never happens against these bots: `LAWYER_FINE` is not the lever. Lawyer's weakness stays a hint to re-read after V5 | - |
| mailo-toll-6 (`mailo.tollRate` 0.10 -> 0.06) | Lift +8.2 / +7.3 / +8.2 / +5.1 (z 9 / 8 / 16 / 6), mixed tables same sign. Hold-out lift change -3.4 / -4.2 / -2.0 (n.s.) / -2.7 / -1.5 (n.s.); reviewer fresh seed -4.3; no character moves | **ACCEPT AFTER V5, first in line** | Best-evidenced skill candidate and a passive, so the holder's play matters little. Not now because: a lift is measured against the other 24 skills as these bots use them, and that reference moves with V5; the stronger outlier (Đổi Vận) has no fix yet, so lowering mailo alone only widens the gap between the two; and the registry / texts / picker are being changed by the UI and text units (D17) | UI and text units merged; V5 done; B3 re-measure: mailo lift still >= +4 pp (z >= 3.1) in at least 2 cells. Applied together with the text sync (Q3) |
| sucdia-max-6 (`sucdia.maxSteps` 4 -> 6) | Lift -0.8 / -1.5 / -3.1 / -6.2 (clear in Team only). Hold-out change 0.0 [-4, +4] in every cell | **REJECT** (the value); the skill is re-read after V5 | The range is not the cause: a one-shot skill that replaces a roll, used by the bot's landing-square score. A value change cannot fix bot use | - |

Not candidates, recorded: kimdan (+1 to +3.4 pp) and dinhthan (positive, never beyond z 3.1) are left alone. Lawyer, diva and investor (same sign in all 8 cells,
hint level) get no candidate before V5. Skills with about zero lift that the bot hardly exercises (nhatban, thienhang, hoancot, dihinh, nguctrung, bequan, tamhuu,
cuucung) are **not** judged balanced: they are unmeasured until V5.

## 3. Queued tasks (each one a separate unit: worktree, review, approval, commit)

**Q1. Apply banker-rate-25** (**done 2026-12-24, status applied**, `q1-report.md`; after the UI unit that carries the uncommitted `index.html` edits is merged, because the build rewrites those files).
1. Precondition run (table above): `balance:compare` skills off, `--policy strategic` on every seat, hex Solo and square Solo, fresh seed, A = defaults,
   B = `balance/config/candidates/banker-rate-25.json`. Record the result in `balance/HISTORY.md`.
2. `tycoon-hex/engine.js`: `BALANCE.BANKER_RATE` 0.05 -> 0.025 (the only source of the default). `node tycoon2/build.js` regenerates `tycoon2/engine.js`,
   `tycoon2/index.html`, `tycoon/index.html`; `npm run build:check` must be clean after committing them.
3. Texts: the character card prints `BANKER_RATE` itself (`pct(BANKER_RATE)` gives 2.5: check the card and the picker show "2.5%" and not "3%" or "2%");
   root `index.html` (rules hub) and any doc that quotes "5%" for Chủ Ngân Hàng are edited by hand (`rg "5%" index.html docs DEVELOPMENT.md`).
4. Tests: `tests/tycoon_golden.js` (banker games change: re-record `tests/golden/<board>.json` with `node tests/tycoon_golden.js record` and say so in the
   commit; games without banker must stay identical, check that the diff of the golden files touches only games with a banker seat),
   `tests/tycoon_balance.js` (exported constants = defaults), `tests/tycoon_team.js` and `tests/balance_validate.js` (both read these keys),
   `tests/tycoon_legal.js`, `tests/tycoon_sim.js`, `tests/balance_cli.js` / `balance_metrics.js` (balance hash in fixtures, if any).
5. Lab: the balance hash changes, so every stored run dir is another configuration: new skills-off baseline of the 6 cells (`run-baseline.sh` with a new
   run-id prefix), old B2 runs stay as the record. **Open (not done in Q1, not blocking):** this baseline under the new balance hash `e3a8609c82875abd`
   is played as the first step of Q4; until then compare runs must take both sides from the current engine, not from stored B2 run dirs. `balance/HISTORY.md`: entry `banker-rate-25 - accepted` with the measured numbers.
6. Not in Q1: any other `BALANCE` key.

**Q2. Đổi Vận variant (design in §4)** — **RESOLVED 2026-12-24 (approver, `docs/design/pacing/decisions.md` §R2.4): the `match` variant is dropped; Đổi Vận moves to the `recharge` limit kind, 6 rounds / 3 from round 20, 1 charge, as the default rule (task P1b: registry, generated text, tests, skillsim; measured lift hex Solo +11.6 -> +7.0 pp, square Solo +12.5 -> +9.4 pp; `docs/design/skills-engine-integration.md` §9.12 P1b note).** Original scope: registry + engine support for a non-default variant, candidate file, measurement.

**Q3. Apply mailo-toll-6** (after its preconditions): `tycoon-skills/skills.js` (`tollRate` default 0.1 -> 0.06, keep the range), `tycoon-skills/texts.js` (arrives with the text unit, not in the repo at this commit),
the rules hub, the skill picker / tooltip (`docs/design/team-skills.md` §8 checklist, skill-text sync), `tycoon-skills/test/skills.js`, `tycoon-skills/test/texts.js` (same unit),
`tests/tycoon_skills_s5.js`, `tests/tycoon_skills_move.js` (both use `tollRate`), `docs/design/skills-engine-integration.md` (quotes the value), `node tycoon2/build.js`,
`tests/tycoon_golden.js` (skills-off trace must stay identical: a skill param is not part of it), `tests/balance_skillsim.js`, new skills-on baseline (skills hash changes),
`balance/HISTORY.md`. A second step (0.04) is a new candidate measured after it.

**Q4. B3 re-measure after V5** (one batch, fresh hold-out seeds, Thường + Khó + one personality): phoenix-mult-15, avenger-back-70, wizard-chance-70 vs a new
`WIZARD_HITS: 1` candidate, banker after Q1 (banker-rate-15 as second step), police-chance-35 / -40 with >= 10,000 games per cell, mailo-toll-6, the
Đổi Vận variant of Q2, sucdia and the low-activity skills. Team compares use the fixed `balance:compare` (team wins).

**Q5. Lab leftovers recorded by the reviews (nits, no blocker):** `comparePaired` decides Team from record A only (reachable only through the API `pair` override);
`--opts-replace` without `--opts` records `optsRule: "replace"` while `cfg.opts` equals the defaults; the "short-games" anomaly lists normal games when most games
end at the round limit (L4); the Lab has no snowball metric (L6).

**Q6. Hoán Cốt: spend the use only on a real full-rate sale** (decision of 2026-12-24, `docs/design/skills-engine-integration.md` §9.11 (a); amends O11; rule change of a skill, not a
balance value). Own unit, after the sandbox and U2 units are merged. Files: `debtAid` / `charge` / `noteSale` / `clearFullSale` in `tycoon-hex/engine.js` (+ `node tycoon2/build.js`),
`tests/tycoon_skills_debt.js`, the "second debt" block of `tests/tycoon_skills_hoancot_bug.js`, `tycoon-skills/texts.js` (uses / limits / notes wording) with `tycoon-skills/test/texts.js`,
the rules hub, the picker tooltip, the sandbox scenarios, `docs/design/team-skills.md` (the Hoán Cốt entry, O11). Acceptance: mark on every shortfall while a use is left (unsealed), use spent at the first
sale paid at the mark's rate (manual, automatic, rescue), use kept when the debt ends without a sale, at most one debt per use, instant-bankruptcy test unchanged for a marked debt,
golden traces unchanged, telemetry `use` at the spending sale. Re-measured with the low-activity skills in Q4.

**Q7. Confirmation on the '☠️ Phá sản' button** (decision of 2026-12-24, §9.11 (b)): UI only, for the **U2 unit** (running; if U2 is already closed, the next UI unit). In the debt step,
when cash + the sale value at the applicable rate (+ loan room when loans are on) covers the debt: warning dialog with both numbers, default = go back; otherwise one plain confirmation.
The engine keeps accepting `{ t: 'bankrupt' }`; no protocol, bot or golden change. Test: `tests/ui_skills.js` (or the page test of U2) clicks the button in a payable debt and checks the dialog.

## 4. Đổi Vận (`thoikhong`): does it need a variant?

**Yes.** It is the strongest optional skill in every cell (paired lift +10.6 / +15.4 / +6.1 / +11.9 pp in all-builtin tables, +4.6 to +10.5 in mixed tables), it has
no value lever (`uses` is 1 per lap, already the minimum; the registry declares no variant), and the direction does not depend on the bot being weak: a simple
bot already gains this much from "reroll when the result is bad", and a bot that chooses by expected value (V5) will gain more, not less.

Proposed minimal variant (design decision, **not implemented here**):

- **Variant `match`: the reroll is limited per match instead of per lap.** Effect text unchanged ("reroll both dice once; the new result must be used; not in
  jail"); only the period changes: `uses` rerolls per **match** (`per: 'match'`), candidate values `uses` 2 and `uses` 1. This keeps the skill recognisable (it is
  still "Đổi Vận", the reroll), makes it consistent with its group-3 siblings (sucdia and thienco are 1 per match), needs no new rule concept, no new money flow
  and one changed phrase in the tooltip (the period: once per lap -> N times per match). The baseline shows 2.3 uses per pick and game, so `uses` 2 is a mild step
  (it mainly removes the long games) and `uses` 1 roughly halves the uses; the first candidate to measure is `uses` 1, with `uses` 2 as the softer alternative.
- **Not chosen now: a cost** (pay a fee per reroll, e.g. one salary). It keeps "once per lap" but adds a new money sink and a new decision for the bot (when is a
  reroll worth its price), which makes the measurement depend on bot quality again. It is the fallback if `match` with `uses` 1 still leaves the lift above
  about +5 pp in 2 cells.
- Rejected: "keep the better of the two results removed / must keep the worse" style changes (the skill already forces the new result) and restricting it to
  non-doubles (changes what the skill is for).

Sequence: Q2 adds the variant as a **non-default** registry variant (`variants: { match: { text } }`, engine counter per match when the variant is selected, tests in
`tycoon-skills/test/skills.js`, `tests/tycoon_skills_*.js`, `tests/balance_skillsim.js`, golden unchanged) and the candidate files `thoikhong-match-1.json` /
`thoikhong-match-2.json` (`kind: "effect"`, `skills.thoikhong.variant: "match"` plus `params.uses`, with the new `nameVi` / tooltip text as §8 requires), measured with
`balance:skillreport --lift all` on hold-out seeds (base bots, PRELIMINARY). Making it the default is decided after the V5 re-measure (Q4), together with mailo-toll-6,
so that the two strongest skills move in the same step and the texts, rules hub and picker are updated once.

## 5. Status of the milestone

B2 is merged as a **preliminary** record (report, scripts, data, 10 candidate files, history entry, these decisions). The roadmap row B2 stays open: its
dependencies V5 and V9 are not done, and the final B2 / B3 decisions are the re-measure of Q4.

## 6. Owner feedback batch FB1 (2026-12-24): Hóa Vàng, Tăng Giá Thuê, Phản Đòn, Viện Trợ Đồng Đội, "V0"

Lab numbers: `balance:skillreport --lift all --max-round 40`, 4 computers, seed 5101, 3,000 games per cell (hex = tycoon-hex, square = tycoon2:square), the paired lift
of the seat that holds the skill (95% interval). Base bots only, so PRELIMINARY like B2.

**FB1-A. Hóa Vàng (`hoathach`) shows again after use in a debt: not an engine bug.** Reproduced on hex, square and Tycoon 2 hex, Solo and Team: after `doSkill` in the debt
step the cash rises once, `legalActions` no longer lists the skill and a second `{ t: 'skill', id: 'hoathach' }` is refused (no money, no commit). Regression test in
`tests/tycoon_skills_s5.js` (1f). The cause is the sandbox: `resetUses` (tycoon-skills/sandbox.js, "unlimited uses") clears the counters and the recharge clocks after every
commit, so the button comes back by design. For the UI unit: if the owner wants the button to stay gone in the debt scenario `a('debt', ...)`, give that scenario
`keepUses: true` (as `twice` does) and rebuild it when the skill is used up, or document that the sandbox refills charges.

**FB1-B. Tăng Giá Thuê (`tauhoa`): what it does today, and a decision for the owner.** Today the skill marks ONE foe (the target, picked in the UI); the next rent that foe
pays is x1.2 whoever owns the land (the user, or a third player), as long as it is a real rent: a teammate's land has no rent, so the mark is kept, and so it is for a
free ticket, a Lãng Tử pass or a rent of 0. A shield blocks it, the mirror does not reflect it. The owner expects "any opponent who steps on land that is not his / his
team's pays more". The engine already does that for the marked foe; what differs is "any opponent" (one mark per use, not one per foe). Text clarified in `texts.js`
(the mark applies to land of any non-teammate; only one foe is marked) and the teammate case pinned in `tests/tycoon_skills_rent.js`. NOT changed: making it hit every foe
(`target: null`, a mark on each foe, no target picker) is an effect change (about 3x the power in a 4-player game, UI target flow removed, shield / team rules to redefine),
so it needs the owner's explicit yes and a variant (D15). Options: (1) keep as is, recommended; (2) variant `all-foes` with `rentMult` 1.1 to keep the power near today's.

**FB1-C. Phản Đòn (`cankhon`) vs Khiên Đồng Đội (`songlong`): the Lab does not show Phản Đòn stronger.** Paired lift of Phản Đòn: hex Solo +0.6 pp [-1.8, +3.0], square Solo
+1.6 [-0.3, +3.6], hex Team +2.4 [+0.4, +4.4], square Team +1.3 [-0.8, +3.4] (the 99% intervals all contain 0). Win rate of its holders 24.1 / 23.3 (fair 25.0) in Solo and
49.1 / 47.1 (fair 50.0) in Team, so below fair. Khiên Đồng Đội (Team only): hex +1.3 [-1.3, +4.0], square +4.9 [+2.2, +7.6] (flagged high). Phản Đòn is used 1.8 / 1.5 times per
pick and reflects 1.1 / 0.8 times per pick in Solo (Khiên blocks 2.1 / 1.6 per pick in Team), so it fires often but converts to little. Candidate
`balance/config/candidates/cankhon-recharge-10.json` (wait 10 / 5 rounds instead of 8 / 4) measured on the same seeds: lift +0.4 / +1.4 / +2.1 / +1.2 pp, i.e. -0.2 / -0.2 / -0.3 / -0.1
pp: no real change. NOT applied (rule: apply only when it clearly improves balance). Recommendation: leave Phản Đòn as is; if the owner still finds it too strong in
play, the feeling is about the visible swing of a reflected attack, not the win rate, and a nerf would not move the Lab. Re-measure in Q4 with the V5 bots.

**FB1-D. Viện Trợ Đồng Đội (`dongsinh`) is now a lossy transfer (applied).** New param `passRate` (default 0.75, range 0.1 to 1, 1 = the old equal transfer). The helper pays
up to `capV0` of V0 (unchanged, r10); the teammate receives floor10(pay x passRate), never more than the shortfall; the helper pays the least that gives that amount, never more
than its cash (`SK.aidAmounts`). Example (V0 3000): the cap case costs the helper $300 and gives the teammate $220; a $100 shortfall costs $140. Step money is now
`[[helper, -pay], [debtor, +recv]]` (sum below 0, `MONEY` class `lossy` in `balance/skillsim.js`); a transfer that rounds to 0 spends nothing. Lab, hex Team / square Team, same seeds:
lift of the holder passRate 1.0 -> 0.75: +1.3 pp [-0.3, +2.8] -> +0.9 pp [-0.5, +2.4] (hex); -0.1 [-1.8, +1.6] -> -0.1 [-1.8, +1.5] (square). It fires 0.8 times per pick, so it was and is
a small skill; the loss only trims the hex effect by about 0.4 pp. Tests: `tests/tycoon_skills_debt.js` matrix (reference model with passRate), `tests/tycoon_skills_s9.js`
section 4, `tycoon-skills/test/skills.js` (`aidAmounts`), mutation `dongsinh-lossless`. The picker / hub / sandbox / `tycoon2/index.html` hint line for dongsinh (UI files) still
say "chuyển giúp tối đa 10% vốn": the UI unit must follow `texts.js` (summary now says the teammate gets 75%).

**FB1-E. "V0" removed from player text.** `texts.js` says "tiền khởi đầu" (it was "vốn ban đầu (V0)" / "V0") in kimdan, hoathach, dongsinh; `tycoon-skills/test/texts.js` now fails on
`\bV0\b` in any player-visible string. Still to fix by the UI unit (not under tycoon-skills/): root `index.html` line ~771 explains "V0" in the rules hub, and
`tycoon-skills/sandbox.js` descriptions still quote the old 5% of Hóa Thạch (now 12%) and "10% vốn" for Viện Trợ.

**FB1 approval (2026-12-24, Fable 5.2 for the owner; merged in 02fb946).** Decisions taken for the owner, each can be overruled by the owner:
- B: Tăng Giá Thuê stays single-target (option 1). Marking every foe is about 3x the power at 4 players and removes the target flow; the clearer text answers the question that was asked.
- C: Phản Đòn is not changed and `cankhon-recharge-10` is not applied. Two independent measurements (the developer's and the reviewer's) show no reproducible lift above Khiên Đồng Đội.
- D: `passRate` 0.75 is accepted, PROVISIONAL. It answers the "free gift" complaint (pay $300, get $220) without making the skill useless; the win-rate effect is inside the noise, so the number is a feel choice to be re-measured in Q4.

Open sync items for the UI unit U2 (skill-text-sync; they block the release, not this merge): picker hint of dongsinh (`tycoon-hex/index.html` ~5675, the generated pages follow), rules hub "V0" (`index.html` ~771), sandbox wording for dongsinh and Hóa Thạch (`tycoon-skills/sandbox.js` ~420-424), the Hóa Vàng `debt` scenario (`keepUses` or a sentence that the sandbox refills charges; FB1-A is not closed for the owner until then), and the unscripted computers in the `cuucung/ward` and `diavong/fires` scenarios (status line FB1 in `docs/design/team-skills.md`).
