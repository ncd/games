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

P5 UI sync (merged, commit 6dd590e)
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

## UI-B (merged, commits 901b444 + 5c7923b)
- U2-k DONE: the Chẵn / Lẻ card on the player card is now a bottom-row `.hold` chip ("🎲N", shown only when held, tooltip "Chẵn/Lẻ") like the other Cơ Hội cards; the purple top-row pill and its CSS (`.pl .par`) are removed; `.par-btn` / `.par-cnt` untouched. Where the bottom row is hidden by the existing phone CSS (`.pl-props` display none) the count stays on the dice-side button, as for every other card. Checked at 1280x800, 768x1024, 844x390: no overlap.
- U2-l / U2-j DONE: sandbox.js hints of the recharge skills no longer say "một lần mỗi ván" (now "dùng xong, vài vòng sau mới dùng lại được" and, in scenario titles, "chưa hồi lại"); index.html `SKILL_TXT.thoikhong` fixed and `SKILL_LIMIT` got a `recharge` entry (used by `skTip`). Group / lap / none skills keep their own wording.
- Sandbox speed -> `TycoonAnim.speed`: NOT DONE on purpose. The sandbox speed already scales setTimeout and Element.animate; also setting `TycoonAnim.speed` would scale the skill animations twice (`skT`). Needs a decision: drop the wrappers for skill timers, or leave as is.

## UI-A: UI follow-ups (merged, commit ade8ab8)

- U2-a DONE (UI part): every mark a skill leaves on a player shows on that player's card as icon + glyph + remaining time ("2 lượt" for Đóng Băng / Phong Tỏa / Ẩn Thân, "N vòng" for Khóa Kỹ Năng; none for marks that end by an event); tooltip adds the rule that ends it (`MARKS[x].until`, `SKA.markLeft` / `markShort` / `markTip` in tycoon-skills/anim.js, `skMarkBadges` in index.html). Missing: `jailExit` (Vượt Ngục window) has no engine step, so no badge.
- U2-b DONE (existing steps): "applied" line states the length (Đóng Băng / Phong Tỏa "N lượt", Khóa Kỹ Năng "tối đa N vòng"); each skipped turn says "(còn N)" and the last one "(lượt cuối, hết đóng băng)" (the engine emits no `end` step for a freeze, so the last frozen turn carries the end line); `end` steps of seal / lock / zen / ... get an end line (`END_LINE`). The page supplies `skNames.left`.
- U2-c DONE (icons): a seat's skill icons on its card get a lock overlay while Khóa Kỹ Năng is on it, tooltip "bị khóa kỹ năng: không dùng được / không kích hoạt (còn N vòng)". Missing engine step: a locked-skill step ("không kích hoạt vì bị khóa" at the moment a sealed passive would have fired); only the persistent overlay exists.
- U2-d DONE (existing steps): Phản Đòn is 3 beats: hit ("Trúng đòn: <skill>" on the target card), reflect (Cẩn Khôn banner + "Phản lại!"), result on the attacker ("Dính chính đòn: <mark>" or "Đòn bị vô hiệu"); the mark appears at the result beat. No engine step missing.

## Approval of UI-B / UI-A / UI-C (2026-12-24)

Approved by Fable 5.2 for the owner and merged locally into `feat/balance-lab`. No independent reviewer ran (owner asked for speed): the approver read the three diffs, looked at screenshots and ran the tests below.

- Merge: per-file 3-way merges on top of P5. Conflicts: this file (both sections kept) and the `nguctrung` header line of tycoon-skills/sandbox.js (UI-C's texts.js summary kept; UI-B's rewording of that line described the pre-P5 rule).
- Changed by the approver (5c7923b): every player starts with three Chẵn / Lẻ cards, so the bottom-row chip of UI-B made every card one row taller and `tests/ui_skills.js` failed (hex, 10 players, 1280x800, skills on: 7.2 px card x card overlap). The held-card chips now sit at the right end of the skill row when the bottom row has nothing else; phones in landscape hide them as before.
- Seen in screenshots: the chip at 1280x800 / 768x1024 (hidden at 844x390, count on the dice-side button) with no overlap with dice, Chẵn / Lẻ, action or skill buttons; the Khóa Kỹ Năng badge "⛔ 3 vòng" and the lock on both skill icons of the sealed seat; the three Phản Đòn beats at 0.5x ("Trúng đòn: ...", "Phản lại!", "Dính chính đòn: KHÓA", mark "🔒 1 lượt" at the last beat); the two-dice Cướp Đường glyph at 16 to 64 px next to its group.
- Tests on the merged tree: tycoon-skills/test sandbox 2674, texts 5170, icons 2073, anim 4561, skills 1165; chk_scripts 9 / 10 / 9 scripts, 0 bad; build idempotent; tests/ui_anim.js 156 ok; ui_skills.js 231 ok (230 + 1 FAIL before 5c7923b); ui_overlap.js 75 ok (run twice); ui_sandbox.js 1249 ok on the final tree. An earlier ui_sandbox run, started before 5c7923b and overlapping its edits and other browser work, had 1 FAIL ("Chạy lượt tiếp theo": the computer played its turn); it did not recur.

Open
- A mark badge only shows on a card that has a skill row (`skMarkBadges` fills `.pl-sk`): a sandbox foe without skills shows the mark on its token only (e.g. `dinhthan/use`). Not new.
- Phản Đòn labels are drawn over the card's name / money rows and "Trúng đòn: <long skill name>" reaches past the card edge at 1280x800; at 1x each beat lasts about a quarter of a second. Readable at 0.5x; the owner should judge it at 1x.
- The Cướp Đường dots merge at 16 px (phone landscape icon size); the two-square silhouette still reads.
- `o.group(n)` is not supplied by the page, so Sưu Tầm Sinh Lời lines say "nhóm màu" without the colour name.
- Sandbox speed -> `TycoonAnim.speed`: owner decision pending (see UI-B).
- The "Chạy lượt tiếp theo" sandbox check failed once in two runs: watch it.
- Missing engine steps listed under UI-A (jailExit is gone with P5; locked-passive step) stay open.

## ENG-1: engine steps the UI was missing (2026-12-24, merged in d5a7038)

Additive step fields, shapes in `docs/design/skills-engine-integration.md` §3.5 "UI step fields (U2)". Engine side only; the UI still has to read them.
- Miễn Trả Giá: the `cuucung` `what: 'ward'` effect step carries `void` (what was cancelled: free / half / charm / fairy / tourist) and `gain`.
- Khóa Kỹ Năng: new `outcome: 'blocked', what: 'locked', by` step for a sealed passive that would have fired (kimdan, tamlinh, thienhang, mailo, hoancot, dongsinh, nhatban), once per would-be trigger.
- Đóng Băng: `frozen` step carries `left`.
- Lộc Trời: `src`, `base`, `bonus` (+ `from` for the cards). Sưu Tầm Sinh Lời: `g`, `color`, `gname` next to `n`.
- The six "sealed" sandbox scenarios (hoancot, kimdan, mailo, thienhang, tamlinh, nhatban/sealed-then-free) were changed by the integrator to `expect: { id, outcome: 'blocked', what: 'locked' }` + `expectNot: { id, outcome: 'effect' }`.

Approval (Fable 5.2, 2026-12-24): APPROVE WITH CONDITIONS (follow-ups, not blocking). No independent reviewer ran; the integrator reviewed the diff.
- Checked: skills off never reaches the new code (golden, legal, sim, team, balance_validate pass; the skills-off `balance_plays` hashes are unchanged); no new random draw (the ward reads `hasSkill` only, Lãng Tử's draw keeps its place); the new steps change no cash, use counter or telemetry. 18 bot games (3 boards x Solo / Team x seeds 4, 11, 23, skills on) played with the previous and the new engine: the final `G` is identical (bot names aside, they are not seeded) and the step stream is identical once the new fields and the `blocked` steps are removed.
- `told` on the seal mark is the one new piece of state: it lives in `G.skills`, so it is serialised, resynced and replayed with `G`, and it goes away with the mark. Nothing validates the keys of a mark.
- Condition 1 (queued, ENG-1b): a sealed seat whose skill is ALSO used up still gets a `locked` step (`SK.why` answers 'sealed' before 'limit'; reproduced with Lộc Trời on a second Quỹ Thuế card in the same lap). §3.5 says a used-up skill says nothing: `lockedNote` must check the uses left.
- Condition 2 (queued, ENG-1b): Mãi Lộ emits one `locked` step per Landmark passed (3 in one move in tycoon-hex Solo seed 4) while `maxPerMove` is 1: cap it like the toll itself. Both fixes change the step stream, so the `balance_plays` hashes are re-recorded again with them.
- Nit: the comment of `sk` / `lk` in `tests/tycoon_skills_{rent,debt}.js` names `tests/tycoon_skills_steps.js`, which does not exist.
- Tests on the merged tree: tycoon_skills_* (15 files), golden, legal, team, sim, balance_skillsim (457) / plays (33) / validate / team, tycoon-skills/test/* (sandbox 2674/2674), tycoon_srv, chk_scripts (3 pages), ui_sandbox (1249 ok), ui_anim: all pass.

## UI-D: sandbox scenarios, Hội Quân link, last-20 list (2026-12-24, merged)
- U2-f DONE: sandbox scenarios (tycoon-skills/sandbox.js): Chia Lộc `bank-pays` (the 5% comes from the bank: the payer loses exactly the rent), `mate-pays` (the teammate collects: no share); Khiên Đồng Đội `both` (both seats get a shield, button used up), `foe-shield` (the shield stops a Hoán Đổi aimed at the teammate); Viện Trợ `debtor-me` (the teammate holds the skill, I am short), `cap-10` (rich helper still pays at most 10% of the starting money). Debt popup: the `debt` step line now says "(còn thiếu X)" with the shortfall left after the aid when the debt is still open, and the action popup already reads `G.debt.amt - cash` after the animation. NOT reproduced: the sandbox lets the computer loop play my debt (it sells / goes bankrupt), so a human debtor popup after Viện Trợ could not be watched in the sandbox; only the code path was checked.
- U2-g DONE: Hội Quân draws a thin dashed line between the two seats while the token flies (`P.link` in anim.js plan, `skLink` in the `swap` case of `skPlayStep`); it fades and is removed with the other effects (`skKill`), reduced motion shows it still, then removes it.
- U2-h DONE: an info button (ℹ️) in the header, hidden (visibility) until the first skill line, opens a panel with the last 20 lines (the toast text, newest first, round tag, skill colour). `position: fixed`, so nothing shifts when closed; closes with the X button or Esc. Phone landscape (max-height 500): bottom sheet. Checked at 1280x800, 768x1024, 844x390. Lines come from `skHistAdd` (also from the quiet "recharged" lines).

Approval of UI-D (Fable 5.2, 2026-12-24): APPROVE, merged in d392765, with one integrator fix on top. No independent reviewer ran; the integrator reviewed the diff and looked at the page.
- Fix: the Hội Quân line used the class `link`, which is also the lobby link input (`.link, .name`: padding, dashed border, margin). The line was drawn as a 24 px dashed band 14 px off its seats instead of a 2 px line (screenshots at 1280x800, 768x1024, 844x390). The effect class is now `sk-link`; the computed height is 2 px at the three sizes and no node is left after the animation.
- Notifications panel: hidden button until the first skill line, opens with the newest line first, closes with X and Esc, stays inside the viewport at 1280x800 and 768x1024 (top right) and as a bottom sheet at 844x390; no horizontal scroll, no JS error. While open at 844x390 it covers the sandbox bar and part of the two lower cards (it is a sheet, closing it restores them).
- The history line is now the toast text only (the " — label" suffix of the banner is no longer stored).
- The sandbox edits merged cleanly with the ENG-1 sealed scenarios (different lines).
- Tests on the merged tree: tycoon-skills/test/* (sandbox 2788/2788, anim 4574, texts 5170), golden, chk_scripts (3 pages), build idempotent, ui_sandbox (1279 ok), ui_anim (156 ok), ui_skills (231 ok), ui_overlap (75 ok).
- Open: at 844x390 the board is zoomed on the mover, so the line starts outside the screen when the teammate is far away (same as the flying token); the human debtor popup after Viện Trợ was not watched in the sandbox (the dev's note above).

## UI-E: consuming the ENG-1 step fields (2026-12-24, merged)
Shapes: `docs/design/skills-engine-integration.md` §3.5 "UI step fields (U2)". Plan side in `tycoon-skills/anim.js` (`P.stamps`, `P.kept`, `P.locked`, `P.split`, `P.color`), drawing in `tycoon-hex/index.html` (`skStamps`, `skShakeLock`, the `locked` branch of `skPlayStep`), tests in `tycoon-skills/test/anim.js` (block "U2-e"). Every field is optional: a step without it keeps the old text.
- U2-i DONE: Miễn Trả Giá `void` / `gain`: a red "VÔ HIỆU" stamp per cancelled item (ticket, charm, discount) next to the payer's card, the toast lists them (+ extra rent, "vé được giữ lại" for a kept ticket), tone `bad` so the payer hears the bad-effect sound.
- U2-j DONE: `outcome: 'blocked', what: 'locked'`: one toast + log line "<skill> không kích hoạt: bị Khóa Kỹ Năng", no banner, bad sound for the holder, a short shake of the seal overlay on the token and the seal badge on the card. Changes no view (apply / rewind ignore it).
- U2-k DONE: Đóng Băng `left`: the toast uses the engine's `left` (0 = last turn); the count computed from the game state stays as fallback.
- U2-l DONE: Lộc Trời `src` / `base` / `bonus` / `from`: toast and floating label "gốc X + thưởng Y", worded by source (card Quỹ Thuế / Sinh nhật vs Start salary).
- U2-m DONE: Sưu Tầm Sinh Lời `gname` / `color`: the toast and label name the group ("nhóm <gname>") and the toast is tinted by `color`.
- Not done / not verified: no browser run of the stamp / shake placement on small screens (only the scripted tests); the lock shake is skipped when the holder has no seal mark on view.

## Screen block: landscape, Full HD only (owner decision 2026-12-24, UI-G)

DONE
- Overlay `#minscreen` in the shared page (block `MINSCREEN-BEGIN/END` in tycoon-hex/index.html, tycoon and tycoon2 via the build), above the lobby / settings / everything, the page underneath is `inert` and swallows input. Three modes: unsupported physical screen (< 1920x1080 incl. 1280x720, 1366x768, all phones; shows the detected resolution), portrait viewport ("Vui lòng xoay ngang màn hình (chỉ hỗ trợ chế độ ngang, Full HD trở lên)"), tiny browser window on a supported screen ("Cửa sổ trình duyệt quá nhỏ, hãy phóng to cửa sổ."). Auto-hides on resize / rotate (debounced). `?minscreen=0` disables, `?fakescreen=WxH` simulates the physical screen.
- Tests: new `tests/ui_minscreen.js`; every other browser test switches the block off through `window.NCD_MINSCREEN_OFF`. Portrait and phone-portrait cases are DROPPED (marked "dropped: portrait not supported"): 768x1024 / 834x1194 in ui_overlap, ui_skills, ui_sandbox; the phone-portrait loop, the "xoay ngang" overlay check, ipad-portrait and phone-landscape cases in mobile_ui. Landscape phone sizes (844x390, 667x375) still run under the override.

FOLLOW-UP cleanup (dead code now, deliberately NOT removed in this task)
- `mobile.js` (whole file, its `<script>` tag, `tm-*` classes, `docs/spikes/mobile-board-rendering.md`, `tests/mobile_ui.js`).
- `#mobile-block` "xoay ngang" overlay and `html.is-phone` handling (CSS at the top of body in tycoon-hex/index.html).
- Phone / portrait layout rules: `@media (orientation: portrait)` blocks, narrow `max-width` / `max-height` phone rules, safe-area tweaks.
- Phone-only skill UI: the `.sk-far` fallback buttons for lit squares off screen, the 36 px tap hit area, compact chips for small screens, and their cases in tests/ui_sqpick.js, ui_skills.js, ui_overlap.js (844x390, 667x375).
- Replace the init-script override in the tests with real sizes once the dropped cases are deleted.

## UI-H: recharge countdown on the skill buttons and icons (2026-12-24, merged)
- `TycoonSkillAnim.cooldown(S, seat, id)` (tycoon-skills/anim.js, pure): reads the engine's recharge state (`P.rc[id].q`, `SK.nextCharge`, `S.round`) and returns `{ cap, held, next, wait, text, tip }`. `text` = `⏳ N` while a charge is missing (N = rounds until the NEXT one returns), `k/cap` when a multi-use skill is full, empty for a ready single-use skill. `tip` = `hồi sau N vòng` (+ `, còn k/cap lượt` for multi-use). The late rule (wait halves from round 20) is the engine's: nothing is recomputed here.
- Page (tycoon-hex/index.html, mirrored by build): a small pill `.sk-cd` on the skill icon of every player card (own and opponents: public data) and on the contextual button when the skill is usable but a charge is missing (multi-use). Absolutely positioned, so no layout shift (the icon stays 20x20, the button keeps its size); the status text / tooltip / aria-label gain the `hồi sau N vòng` part. The button bar key includes the badge text so it redraws when N changes.
- Note: a single-use skill on cooldown is not usable, so it has no contextual button (unchanged: the bar lists only usable skills); its countdown is on the card icon.
- Tests: tycoon-skills/test/anim.js section 5 (used at r3 -> back at 11: 8 at round 3, 1 at round 10, gone at 11; late rule 20 -> 24 / control 25; kimdan 2 charges: 2/2, both used, one back, all back; null cases) and tests/ui_cooldown.js (1920x1080 and 1280x800: no badge when ready, `⏳ 8` after use, tooltip, 20x20 icon box kept, badge gone when recharged).