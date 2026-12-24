# U2 progress: what the owner can try now

- Sandbox (http://localhost:3702/tycoon-hex/?sandbox=1): any skill scenario now shows the activation animation: icon flies to the target, ring, shake, label, toast under the board, centre banner with the skill icon + who + result sentence.
- Contextual skill buttons: an ACTIVE skill that is usable right now shows as a button (icon + name) in the actions area next to "Đi tiếp" / the pay buttons; unusable skills and passives have no button; the quick row only has the emoticon / away / loan buttons. Tap the small skill icons on MY card to read the skill description.
- Trộm Thẻ: tap the foe, then choose which card type to steal. Hội Quân (and any single-ally skill) is used with one tap.
- Persistent indicators: traps / wards on squares, ice / lock / seal / zen / shield / mirror on tokens and as badges on cards (tooltip = remaining time); transient "recently affected" chips (stolen from, blocked, reflected) for one round; afflicted cards get a tinted border.
- Money of skill steps (Hoàn Tiền, Sưu Tầm Sinh Lời, Lộc Trời, Thu Phí, Chia Lộc, Viện Trợ, Hóa Vàng, Chặn Lương) shows in the cash counter, as a floating amount and in the log; bank-paid bonuses show a "Ngân hàng" source with coins.
- Tap-the-square selection: Thần Xúc Xắc lights total-1 / as-rolled / total+1, Đi Đường Tắt lights its 1-4 landing squares, Vượt Ngục lights total..+3, each with a small step label; tap a lit square to choose (tap within 36 px of a lit square counts), arrows + Enter work, tap elsewhere (or Esc) cancels. On a phone in landscape a destination can be off screen or under a card: exactly those squares get a button with the same label under the hint (`.sk-far`); squares you can tap get none.
- Q7: the ☠️ Phá sản button in a debt now opens a dialog: when cash + land sale value (at the current rate) + loan room covers the debt it shows both numbers with 'Quay lại' as default; otherwise a plain confirmation.
- Distance skills: no number / Huỷ buttons any more, only the lit squares (arrows + Enter, Esc / tap elsewhere to skip); after the roll a dashed 'bạn dừng ở đây' marker shows the as-rolled square while Thần Xúc Xắc / Vượt Ngục is usable. Tap a foe's pawn, its tile or a property it owns to target it. Blocked / reflected attacks show the blocking skill's own banner; good / bad sounds; trap and toll effects wait for the mover to arrive; animations ~1.5x slower (TycoonAnim.pace). Picker hides Team skills in solo. Texts: 12% Hóa Vàng, Viện Trợ 10% / 75%, no 'V0'.

## DONE / NOT DONE (end of this unit)

DONE
- Activation animation for all 25 skills and every outcome (tycoon-skills/anim.js + `/*U2-BEGIN*/` block in tycoon-hex/index.html): fly / ring / shake / label, toast, centre banner, aria-live, markers on squares, marks on tokens and cards with remaining time, transient "recently affected" chips, bank source, money of skill steps in cash mirror + log, Trộm Thẻ 2-step card choice, single-ally skills in one tap.
- Contextual skill buttons beside the action button; no skill buttons in #quick; tap my card's skill icons for the description sheet.
- F1 (useByUi foeopt), F2 (recent badges cleared on new game), F3 (compact chips), F4 (explicit victim in sentences), F5 (banner layout, deterministic test), nits (one aria-live, nameVi vocabulary).
- Tap-the-square for Thần Xúc Xắc / Đi Đường Tắt / Vượt Ngục; no number or Huỷ buttons (arrows + Enter, Esc, tap elsewhere remain); as-rolled landing marker after the roll while a movement skill is usable.
- Target by tapping the pawn, its tile or its property (foe / foe+card skills).
- Blocking skill gets its own banner (Khiên Đồng Đội / Phản Đòn); good / bad sounds (+ normal money chime); trap and toll effects play after the mover has walked; pace constant TycoonAnim.pace = 1.5 (shrinks with a long queue).
- Picker: Team skills hidden in solo. Q7 bankruptcy confirmation dialog.
- Text sync: no "V0" (rules hub), Hóa Vàng 12%, Viện Trợ 10% / 75%, sandbox "nút mờ" wording, Ẩn Thân "used" scenario rewritten, hoathach debt keepUses, sandbox flakes: once-lap fixed (laps check); bots parked in the trap / ward scenarios.
- Hóa Vàng "button comes back": not an engine bug and not reproducible in the page (tests/ui_skills.js debt flow); the sandbox cause is `resetUses` (keepUses set on the debt scenario).
- Ẩn Thân ring: token overlay is removed with the mark (tested). Owner answer 2026-12-24: the ring seen was the page's own turn ring, a misreading: closed, no change.

DONE at the merge (Fable, on main with P1 / P1b / FB1)
- Recharge steps of P1 (`what: 'recharge'`) are a quiet "dùng lại được" line (log for every seat; a short toast + button glow for my own skill), never played as the skill's trigger; `tycoon-skills/test/anim.js` + `tests/ui_anim.js` cases.
- Tests that exhaust a skill book the use with `TycoonSkills.countUse` / clear `rc` (recharge clocks).
- S1: a tap on the instruction box that lies over a lit square (square board, pawn near Start, desktop) chooses that square. S2: the hint no longer mentions Esc.
- S3: fallback buttons for lit squares that cannot be tapped (phone landscape). The `continue` that skipped the rest of the 844x390 checks in `tests/ui_sqpick.js` is gone.
- Viện Trợ toast states both amounts when they differ ("Yến chi $300, bạn nhận $220").
- Team skills that need a living teammate (Chia Lộc, Viện Trợ, Hội Quân) are dimmed on the cards with the reason once the teammate is bankrupt; Khiên Đồng Đội is not (it still shields its user).
- Sandbox flake `cuucung/ward` (also `cuucung/no-ticket`, `diavong/fires`): the seats between me and the aimed foe are skipped (`endToFoe`); 0 failures in 8,100 targeted runs (12 before).
- The one-off "view 2900 engine 3200" of `tests/ui_anim.js` was the test's own snapshot (taken before the salary of a move past Start reaches the mirror when that move is the last step of an event), not a display bug: the probe now also snapshots in `passGoFx`.

P5 UI sync (agent uic, uncommitted, worktree games-wt-uic)
- P5-a: `SKILL_TXT` fallback hints of Cướp Đường / Sưu Tầm Sinh Lời / Lộc Trời in tycoon-hex/index.html now tell the new rules (the tooltip, picker and rules hub already read the summary / when / limits from texts.js; nothing else in the page named the old trigger or "Vượt Ngục").
- P5-b: tycoon-skills/anim.js: nhatban `what` group / again / partial and thienhang `what: 'start'` have their own label, toast and the good money fx (money-in chime); `o.group(n)` (optional) names the colour group, else "nhóm màu".
- P5-c: tycoon-skills/sandbox.js: the three header lines come from texts.js `summary` (fallback text if the module is not loaded); nguctrung: no-double, extra-roll (double on the extra roll), third-double (nothing to add) replace the old second-move / bonus-roll; nhatban: lose-rebuy (group, then again after a takeover), partial, partial-then-full; the old `regain` scenario is gone (it only passed because the silent `own` did not lower the level); thienhang: salary (start bonus only, no card), salary-each-lap.
- P5-d: tycoon-skills/icons.js: Cướp Đường glyph = two dice with dots (group 1 colour).

NOT DONE (pointer = where to do it)
- Status-badge table for every targeted skill + lifetime rules: `SKA.recent` / `MARKS` in tycoon-skills/anim.js, `skMarkBadges` in index.html (jailExit has no step: needs an engine step).
- 3-moment life-cycle texts (each skipped turn "bị Đóng Băng: bỏ qua lượt (còn N)", end line): add steps' sentences in `toastOf` (anim.js); the engine emits `frozen` effect per skipped turn and `end` at expiry.
- Khóa Kỹ Năng lock overlay on skill icons + "không kích hoạt vì bị khóa" line: `skillMini` / `skOtherStatus` in index.html; the engine emits no step for a sealed passive that did not fire (gap).
- Phản Đòn 3-beat sequence: `case 'attack'|'guard'|'reflect'` in `skPlayStep`; today: fly, mirror bubble, fly back, own banner.
- Miễn Trả Giá VÔ HIỆU stamp: `case 'pulse'` in `skPlayStep`; engine step for an ignored ticket is missing (gap).
- Chia Lộc / Khiên / Viện Trợ dedicated scenarios and the debt popup shortfall refresh after Viện Trợ: `renderActionsBase` debt branch + tycoon-skills/sandbox.js scenarios.
- Hội Quân link line between the two tokens: `case 'swap'` in `skPlayStep`.
- Last-20 announcements list: `skHist` already stored in index.html; add a sheet from the log (`renderLog`).
- Lộc Trời base vs bonus split with the source (Quỹ Thuế / thẻ Sinh nhật): step has no source field (engine gap); label in `RAW.thienhang` (anim.js).
- Sandbox speed hookup to `TycoonAnim.speed`: tycoon-skills/sandbox.js (its own speed variable).
- Chẵn / Lẻ cards "move down like the other cards": unclear request (`renderActionsBase`, `.par-btn`, `#parL/#parR`) needs the owner's clarification.
- Sandbox hints of the recharging skills still say "một lần mỗi ván" (P1 made them recharge after 8 rounds; only Đổi Vận was reworded): `skill(...)` hint strings in tycoon-skills/sandbox.js; take the limit sentence from `tycoon-skills/texts.js` instead of typing it.
- The other aimed-foe sandbox scenarios (`phongtoa/watch`, `tauhoa/watch`, `tietlo/watch`, `dinhthan/watch`) still let the seats before the foe play; none failed in the runs of this merge, `endToFoe` is the fix if one does.
- `tests/ui_sqpick.js` "tapping pawn of seat 1" failed in 2 of 7 runs while the machine was busy (the same code passes in a probe and in the other runs): timing of the test, see the roadmap line.

## UI-B (wip/uib, uncommitted)
- U2-k DONE: the Chẵn / Lẻ card on the player card is now a bottom-row `.hold` chip ("🎲N", shown only when held, tooltip "Chẵn/Lẻ") like the other Cơ Hội cards; the purple top-row pill and its CSS (`.pl .par`) are removed; `.par-btn` / `.par-cnt` untouched. Where the bottom row is hidden by the existing phone CSS (`.pl-props` display none) the count stays on the dice-side button, as for every other card. Checked at 1280x800, 768x1024, 844x390: no overlap.
- U2-l / U2-j DONE: sandbox.js hints of the recharge skills no longer say "một lần mỗi ván" (now "dùng xong, vài vòng sau mới dùng lại được" and, in scenario titles, "chưa hồi lại"); index.html `SKILL_TXT.thoikhong` fixed and `SKILL_LIMIT` got a `recharge` entry (used by `skTip`). Group / lap / none skills keep their own wording.
- Sandbox speed -> `TycoonAnim.speed`: NOT DONE on purpose. The sandbox speed already scales setTimeout and Element.animate; also setting `TycoonAnim.speed` would scale the skill animations twice (`skT`). Needs a decision: drop the wrappers for skill timers, or leave as is.

## UI follow-ups (wip/uia, uncommitted)

- U2-a DONE (UI part): every mark a skill leaves on a player shows on that player's card as icon + glyph + remaining time ("2 lượt" for Đóng Băng / Phong Tỏa / Ẩn Thân, "N vòng" for Khóa Kỹ Năng; none for marks that end by an event); tooltip adds the rule that ends it (`MARKS[x].until`, `SKA.markLeft` / `markShort` / `markTip` in tycoon-skills/anim.js, `skMarkBadges` in index.html). Missing: `jailExit` (Vượt Ngục window) has no engine step, so no badge.
- U2-b DONE (existing steps): "applied" line states the length (Đóng Băng / Phong Tỏa "N lượt", Khóa Kỹ Năng "tối đa N vòng"); each skipped turn says "(còn N)" and the last one "(lượt cuối, hết đóng băng)" (the engine emits no `end` step for a freeze, so the last frozen turn carries the end line); `end` steps of seal / lock / zen / ... get an end line (`END_LINE`). The page supplies `skNames.left`.
- U2-c DONE (icons): a seat's skill icons on its card get a lock overlay while Khóa Kỹ Năng is on it, tooltip "bị khóa kỹ năng: không dùng được / không kích hoạt (còn N vòng)". Missing engine step: a locked-skill step ("không kích hoạt vì bị khóa" at the moment a sealed passive would have fired); only the persistent overlay exists.
- U2-d DONE (existing steps): Phản Đòn is 3 beats: hit ("Trúng đòn: <skill>" on the target card), reflect (Cẩn Khôn banner + "Phản lại!"), result on the attacker ("Dính chính đòn: <mark>" or "Đòn bị vô hiệu"); the mark appears at the result beat. No engine step missing.
