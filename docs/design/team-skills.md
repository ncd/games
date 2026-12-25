# Design: Team Mode, Skill System and Balance Lab (all Tycoon games)

- Status: design approved (all open points resolved 2026-12-22, see [§9](#9-resolved-points)); Balance Lab core, Team Mode rules and Bot v2 base are built; execution order changed 2026-12-23 (see [§11](#11-roadmap), decision D16)
- Created: 2026-12-22 · Last update: 2026-12-23
- Scope: Tycoon 4 (`tycoon/`, Tycoon 2 square board) and Tycoon 6 (`tycoon-hex/`, Tycoon 2 hex board),
  i.e. all three pages, online (server) and offline (browser vs computer)

Skill and character names are game content and stay in Vietnamese. Each skill has its Hán-Việt name (`name`, used in this document) and the approved display name (`nameVi`, shown to players, see [skill-names-vi.md](skill-names-vi.md)).

## 1. Context: what exists today

- **One rule source.** `tycoon-hex/engine.js` (UMD, no DOM) holds rules, turn controller and computer
  players. `node tycoon2/build.js` generates `tycoon2/engine.js`, `tycoon2/index.html` and
  `tycoon/index.html` from it; `tycoon/engine.js` is `forMap('square')`. Board-shaped values come
  from `tycoon2/maps.js` (square: 4 seats, `START_CASH` 2000; hex: 10 seats, `START_CASH` 3000).
- **Server-authoritative.** `engines/_tycoon_room.js` keeps `G`, validates intents (`okTurn`: right
  seat, right `G.step`, no auction running) and broadcasts the whole `G` after each change. Dice and
  every chance are rolled on the server.
- **Turn flow.** `doRoll` → `moveBy` (salary when passing Start) → `land` (buy / rent / Cơ Hội /
  tax / jail / …) → `finish` (monopoly check) → `settle` / `nextTurn`. Waiting steps: `roll`,
  `jail`, `visit`, `pick`, `debt`, `casino`, `spy`, `end`.
- **Money.** `charge()` → `debt` step (sell / mortgage / loan) → `liquidate()` (Người Bảo Hiểm
  may rescue once). Win: last player standing, monopoly (`monopolyWin`: colour groups, a whole side,
  all tours, Landmarks), or richest when the round limit is reached.
- **Animation.** Every effect is a step `{k: ...}` with a duration in `stepMs`.
- **Existing per-player effects:** 32 characters, one passive ability each (`hasSkill(G, s, id)`);
  held cards `P.hold` (free ticket, half ticket, city shield, jail card, even/odd); free money gifts
  between players (`doGift`, 50–500, any time, no limit).

## 2. Decisions

The decision log is in [§10](#10-decision-log). Summary:

1. Repo is independent (no upstream sync). `tycoon-hex/engine.js` is the rule source; run
   `node tycoon2/build.js` to build the three games.
2. Each player has **1 Fixed Skill = the character ability** (unchanged, 32 characters) and
   **2 Selected Skills** from the skill list below (25 skills: 13 kept, 12 new).
3. Character abilities and skills run in parallel and independently (exceptions in §5.3).
4. Team Mode: teammates pay no rent on each other's land and cannot take over each other's cities.
5. Monopoly win in Team Mode is per player (no pooling of the two members' properties).
6. Skills can be switched on/off in Solo Mode.
7. Càn Khôn Kính is armed in advance; Đồng Sinh Cộng Tử triggers automatically.
8. Cửu Chuyển Kim Đan only refunds forced payments, never purchases.
9. Single-target attacks and rent modifiers are different tags; Càn Khôn Kính only reflects
   single-target attacks.
10. The Balance Lab core is built first, then the Team/Skill engine.

## 3. Team Mode

### 3.1 Setup

| Board | Seats | Team configurations |
|---|---|---|
| Tycoon 4 (square) | 4 | 2 teams × 2 (4 players) |
| Tycoon 6 (hex) | 10 | 2, 3 or 4 teams × 2 (4 / 6 / 8 players) |

- Lobby toggle "Chơi theo đội". The player count must be 4, 6 or 8 (square: 4); "fill with
  computers" completes it.
- Teams are interleaved in turn order (A B A B, A B C A B C, …), so teammates never play back to
  back. The room owner can swap players between teams in the lobby.
- Each team has a team colour/badge shown on cards, tokens and the ranking.

### 3.2 Ally / foe

- New helper `isFoe(G, a, b)`: in Solo Mode it is `a !== b` (current behaviour); in Team Mode it
  also excludes teammates. Every rule that today says "đối thủ" uses it, including:
  - **Cơ Hội cards** with a target (`pickOptsOf`: `swapTheirs`, `forceSell`, `destroy`, `plague`,
    `blackout`) never offer a teammate's city.
  - **Characters** whose text says "đối thủ": Kẻ Cướp, Cảnh Sát, Hiệp Đạo, Người Bảo Hiểm
    (premium), Thu Ngân, Pháp Sư, Hacker, Kiến Trúc Sư (magnet), Nhà Báo, Thần Bài, Kẻ Báo Thù.
  - **Computer target choice** (`botPickTarget`).
- Neutral effects that hit "mỗi người chơi" stay as they are (Sinh nhật / Bao cả bàn cards, events).
- Phượng Hoàng ranks against all active players, teammates included (it measures wealth, not
  hostility).

### 3.3 Rent and takeover between teammates

- Landing on a teammate's city/tour: no rent, no takeover offer (`canTakeover` false), no rent-based
  triggers (Thần Bài, Kẻ Báo Thù, Dân Chơi, Tẩu Hỏa, Tâm Linh Tương Thông, Cửu Cung Trận).
- A plague / blackout on that city is still cured by the visit (it is a property effect).
- A teammate's visit to a tour counts for its visit counter (`visits`), like the owner's own visit (O1).

### 3.4 Bankruptcy, winning, ranking

- A bankrupt member leaves as today (properties to the bank / creditor); the teammate plays on.
  A team is out when both members are out.
- **Last team standing wins.**
- **Monopoly** (`monopolyWin`) is per player; when a member achieves it, their team wins.
- **Round limit reached:** the team with the highest combined net worth wins; ties go to the team
  with the richest single member.
- Ranking shows team totals, then each member's net worth.

### 3.5 Money transfer between teammates

`doGift` today allows unlimited transfers, which would let a team move all cash to one member to
dodge bankruptcy. In Team Mode gifts between teammates are capped at 10% of V0 per lap of the giver (O2). Money
support between teammates otherwise only happens through skills (Đồng Sinh Cộng Tử, Tâm Linh
Tương Thông).

## 4. Skill System

### 4.1 Loadout and lobby

- Fixed Skill: the character ability (character picker unchanged; random character mode unchanged).
- Selected Skills: 2 different skills from the pool. Team skills (22–25) are only offered in Team
  Mode, so the Solo pool has 21 skills and the Team pool 25. Since 2026-12-24 `HIDDEN_SKILLS` (skills.js; now `dinhthan` / Đóng Băng) are kept in the registry, engine, tests and sandbox but are not offered in the picker or rules hub and are never drawn at random: the offered pools are Solo 20 and Team 24. Group sizes: 3, 4, 4, 4, 5, 4 (skill 4 Cướp Đường moved from group 1 to group 3, number unchanged).
- Lobby setting "Kỹ năng" on/off, independent of the mode (Solo and Team, O3). Off = today's game.
- Computers (and seats taken over by the computer) pick 2 skills at random from the pool.

### 4.2 Terms

- **Vốn ban đầu (V0):** the board's starting cash for the chosen money setting (square 2000 /
  hex 3000; ×2 with "Gấp đôi"), without the luck bonus or the Vua Bếp bonus (O4).
- **Lap ("vòng") of a player:** from one passing of Start (`P.laps` increments) to the next.
  "Once per lap" = once per value of `P.laps`.
- **Table round:** `G.round` (everyone played once).
- **Turn:** one player's turn including extra rolls after doubles.

### 4.3 Data model (all in `G`, synced automatically)

```js
G.skillsOn = true
G.mode = 'solo' | 'team'
G.seats[s].team = 0..3                           // Team Mode only
G.pl[s].sk = {
  ids: ['kimdan', 'sucdia'],                     // the 2 selected skills
  used: { sucdia: 1 },                           // uses this match
  lapUsed: { thienhang: 3 },                     // lap (P.laps) of the last use, for "once per lap" (thienhang only since P1b)
  fx: [ /* active effects on this player */ ]    // e.g. { id: 'mirror' }, { id: 'shield' }, { id: 'rentUp', x: 1.2 },
                                                 // { id: 'freeze', until }, { id: 'seal', until }, { id: 'zen', until }, ...
}
G.traps = { [i]: { owner, until } }               // Địa Võng Phược Tiên, one per square
G.wards = { [i]: { owner, until } }               // Cửu Cung Trận, one per square
```

### 4.4 Engine shape

- `tycoon-skills/skills.js` (UMD, no DOM, loaded by the three pages and the server): skill
  definitions as data (`id`, `group`, `kind: passive|active`, `team`, `limit`, `when`, `target`,
  `tags`, `prio`, handlers) plus the runner (limits, validation, event bus, order of resolution).
- The engine calls the bus at fixed hook points (§6). New skills only add definitions and, when
  needed, a hook.
- New intent `{t: 'skill', id, target?, i?, seq}`. The server checks seat, timing window, uses left,
  target validity and `seq === G.seq` (stale or repeated messages are ignored).
- Every skill effect produces a step `{k: 'skill', id, s, ...}` for animation and metrics.
- Chances use the engine RNG on the server only. The client never decides dice, chances or amounts.

### 4.5 Activation windows (active skills)

| Window | `G.step` | Skills |
|---|---|---|
| **Before rolling** (own turn, not in jail) | `roll` | first roll of the turn only (they replace the roll): 2, 9, 12, 25. Before any roll of the turn, also the extra roll after doubles (own limits apply): 8, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23 |
| **After dice, before moving** (new step, only opened when such a skill is usable) | `dice` | 10 and 11 before every valid roll of the turn, the extra rolls after doubles included (decided 2026-12-23; 10 never in jail; limits still apply across the rolls); the passive choice of 4 keeps the first-roll window |
| **In debt** | `debt` | 8 |

- **Replace-the-roll skills** (~~2 Bế Quan~~ since ENG-3 Tàng Hình moves as usual and is not one, 9 Súc Địa, 12 Di Hình, 25 Tâm Hữu Linh Tê): at most one
  per turn. Using one ends the doubles chain.
- **Other actives:** any number per turn within their own limits, before the first roll or before an extra roll after doubles (decided 2026-12-23; the dice skills 4, 10, 11 act in the `dice` window: 10 and 11 on every valid roll, 4 on the first roll). Windows are checked by the engine (`windowOpen`), not by the skill module.

### 4.6 Tags

| Tag | Meaning | Blocked by shields (2*, 23) | Reflected by Càn Khôn Kính (20) |
|---|---|---|---|
| `attack.single` | Active skill aimed at one foe | yes | **yes** |
| `debuff.rent` | Active skill that changes how much one foe pays in rent | yes | **no** |
| `rent.mod` | Property-based change of rent / tolls, no person targeted | no | no |
| `trap` | Positional effect on a square | no | no |
| `self` / `team` / `econ` | Own or ally benefit | — | — |
| `symmetric` | Effect that is the same seen from both sides (Di Hình: the swap); with `attack.single` | yes | reflected, but there is nothing left to apply (`reflected: true, applied: false`; a shield is not used) |

\*2 is no longer a shield skill (replaced by Bế Quan Tu Luyện); Song Long Hợp Bích (23) is the only
skill shield. Skill shields and the mirror only interact with skills: character abilities and Cơ Hội
cards keep their own defences (city shield card, Luật Sư, Thám Tử).

## 5. Skill catalogue (27)

Format: **number · name** (`id`, kind, limit, tags) — effect. The numbers keep the original list
order; ★ = new skill (replaces an overlapping one).

**Limit wording since P1 (2026-12-24):** every limit written `N/match` below is now `N` stored charges that RECHARGE: a spent charge returns `rechargeRounds` table rounds after
the round of the use (8; control skills 10; since 2026-12-25 thienco 10, thoikhong 7, diavong 12, phongan 8), or after `rechargeLate` rounds (4; control 5; thienco 5, thoikhong 4, diavong 6, phongan 4) when the use was in round `lateRound` (20) or later (decision of the approver, `docs/design/pacing/decisions.md`
§2b; rule, table and files in `docs/design/skills-engine-integration.md` §9.12). Hoán Cốt "the first debt" reads "one charge per debt". Đổi Vận (`thoikhong`) moved to the same kind in P1b (2026-12-24; 6 rounds, 3 from round 20; 7 / 4 since 2026-12-25), one charge (`docs/design/skills-engine-integration.md` §9.12, pacing decisions §R2.4). Not changed: thienhang (per lap),
nhatban (per colour group), mailo and tamlinh (no limit).

### Group 1 – Sinh tồn & phòng thủ

**1 ★ Hoán Cốt Đoạt Thai** (`hoancot`, passive, 1/match, `self`)
- Trigger: the first time the player cannot pay a forced amount (enters `debt`, or immediate
  liquidation in `charge()`, or a loan coming due in `loanDue`).
- Effect: for that one debt, every property the player sells to the bank (manual sell, automatic
  sale in `liquidate` / `loanDue`, Người Bảo Hiểm rescue sale) is paid at 100% of invested value
  instead of `sellValue` (50%).
- The bankruptcy check in `charge()` uses the 100% value, so the player is not liquidated when the
  full value would cover the debt.
- Ends when that debt is paid or the player goes bankrupt. Automatic: it is spent on the first debt
  even if the player then sells nothing (O11).

**2 ★ Tàng Hình** (Hán-Việt Bế Quan Tu Luyện; `bequan`, active, recharge, `self`) — REDESIGNED 2026-12-24 (ENG-3, owner decisions; old text: skip the roll, stand still, no money lost to foes until the next turn)
- Window: before rolling (also before an extra roll after doubles, and at the bus / flight ticket pick), own turn, not in jail. It does not replace the roll.
- Effect: the player moves as usual. During that move turn (parameter `turns`, default 1 = the move turn it was used in; N >= 2 adds the player's next N - 1 own turns) nothing on the road or at the
  destination touches them: no trap, no ward, no Mãi Lộ toll, no rent (also at the destination), no tax, no Côn Đảo (island square, card, third double), no Cơ Hội card at all (the square gives nothing), and the marks foes put on them
  do not bite (Tăng Giá Thuê, Chặn Lương, Phong Tỏa; a Định Thân freeze still skips the turn). Passing Start still pays. 
  At the destination the player cannot buy a property another player owns (no takeover); an unowned property can be bought and an own one upgraded. The full table is in `skills-engine-integration.md` §9.15.
- The aura is public, ends when the move turn passes, and is cleared on bankruptcy. It protects nothing on other players' turns.

**3 Cửu Chuyển Kim Đan** (`kimdan`, passive, 2/match, `self`)
- Trigger: the player makes a forced payment: rent, tax, Mãi Lộ toll, money taken by a foe (Kẻ
  Cướp, Hiệp Đạo, Người Bảo Hiểm premium, Luật Sư fine, Kiến Trúc Sư pull, Kẻ Báo Thù refund),
  money given because of a card (Sinh nhật of a foe, Bao cả bàn of their own), loan / mortgage
  interest taken by the bank when due.
- Not counted: buying, building, takeover, voluntary fees (jail fee, bus ticket, festival fee),
  casino bets, gifts, lost income (Tiệt Lộ Đoạt Lương).
- Effect: the bank refunds 30% of that payment.
- Only payments of at least 10% of V0 trigger it (O6); smaller ones do not spend a charge.

**26 ★ Hoãn Nợ Chi Thuật** (`hoanno`, ACTIVE, 1 recharging charge, `self`; added 2026-12-24, ENG-5, made active by ENG-5c, number 26 so the other numbers stay)
- Trigger: the holder activates it, in the debt step (before selling) or on its own turn while it has a bank loan or a mortgage. Not usable while it is already deferring, nor on a debt that just fell due, nor when sealed.
- Effect: ALL current debts are deferred at once for `rounds` (default 2) of the holder's own turns: the mandatory debt (rent, tax, card fine) becomes a pending debt (same creditor, no interest, paid by itself when the cash suffices, early with `payDefer`, due at the start of turn `rounds` + 1 and then the normal debt flow); the interest of the loan and of every mortgage is paused (principal on its schedule). Everything repaid: the state vanishes at once; the recharge starts at the activation.
- No hook: Viện Trợ (130) and Hoán Cốt (140) still act before the debt step. Details, steps, Lab numbers: `docs/design/skills-engine-integration.md` §9.16.

### Group 2 – Tài chính

**5 ★ Nhất Bản Vạn Lợi** (`nhatban`, passive, once per colour group per match, `econ`)
- Trigger: the player becomes owner of a whole colour group, by any means (buy, takeover, swap
  card, Hacker, auction).
- Effect: the bank pays 20% of the group's total base price.
- Each group pays at most once to a player, even if it is lost and won again. Tours are not a group.

**6 ★ Mãi Lộ Tiền** (`mailo`, passive, no limit, `rent.mod`)
- Trigger: a foe moves past (not stopping on) one of the player's Landmarks (level 5).
- Effect: the foe pays 7.5% of that Landmark's current rent (`rentBase`, owner side, no payer
  discounts). At most one toll per move (the highest one passed).
- Only for step moves through `moveBy` (dice, Súc Địa, "go to" cards, bus, backward moves). Not for
  jumps: Phi Công / Vé máy bay flights, Di Hình, Tâm Hữu Linh Tê, Kiến Trúc Sư pull, trap stop
  before the Landmark.
- Not enough cash: pays what they have, never goes into debt. Mortgaged Landmarks still collect.

**7 Thiên Hàng Hoành Tài** (`thienhang`, passive, once per lap, `econ`)
- Trigger: the player receives money from a Cơ Hội card (Quỹ Thuế, Sinh nhật).
- Effect: the bank adds 50% of the amount received.
- Not for event gifts (Tết lì xì) or salary. No cap on Quỹ Thuế for now; the Balance Lab measures
  it (O7).

**8 Hóa Thạch Thành Kim** (`hoathach`, active, 1/match, `econ`)
- Window: before rolling, or in `debt`.
- Effect: the bank pays 5% of V0.

### Group 3 – Di chuyển & xúc xắc

**9 Súc Địa Thành Thốn** (`sucdia`, active, 1/match, replaces the roll)
- Effect: instead of rolling, move 1–4 squares forward (normal move: salary, tolls, traps).
- Counts as a non-double move. Character dice effects (Tay Đua, Vũ Công, Ngộ Không) do not apply.

**10 Thời Không Nghịch Chuyển** (`thoikhong`, active, 1 charge that recharges after 6 rounds, 3 from round 20 (P1b; was once per lap), window `dice`)
- Effect: reroll both dice once. The new result must be used.
- Not in jail.
- Every dice-based consequence (doubles, triple doubles to Côn Đảo, Ngộ Không bonus, Tay Đua
  count) is decided on the final result only.
- The reroll is a normal roll (no even/odd card, same throw power).

**11 Thiên Cơ Toán Tận** (`thienco`, active, 1/match, window `dice`)
- Effect: the total ±1.
- Doubles status comes from the dice themselves and does not change. Minimum move is 1 square.

**12 ★ Di Hình Hoán Ảnh** (`dihinh`, active, 1/match, replaces the roll, `attack.single`)
- Target: a foe still in the game, not in Côn Đảo, not on the same square.
- Effect: the two players swap squares. The user resolves the new square as a normal landing.
  The target only moves and resolves nothing. No salary.
- Movement-based character abilities do not trigger (no Kẻ Cướp, Cảnh Sát), as for flights.
- Reflected by Càn Khôn Kính or blocked by a shield: nothing happens (the swap is symmetric) and the
  use is spent.

**4 ★ Ngục Trung Luyện Công** (`nguctrung`, passive with a choice, recharging (P5: 1 charge), `self`)  <!-- moved from group 1 to group 3 (owner 2026-12-24); the number stays 4 -->
- Trigger (P5, owner 2026-12-24): any roll that shows a double, the extra roll and a jail double included.
- Effect: in the `dice` step the player chooses +0 to +1 extra squares (`maxExtra`).
- Choosing +0 does not use a charge.

### Group 4 – Tấn công

**13 ★ Phong Tỏa Kinh Mạch** (`phongtoa`, active, 1/match, `attack.single`)
- Effect: during the target's next turn they cannot buy land or tours, build, upgrade (including
  the Start-square upgrade and the free-upgrade card), or take over cities.
- Also blocks Hacker's takeover during that turn (O8, a fourth exception to independence, §5.3).

**14 ★ Diệu Thủ Không Không** (`dieuthu`, active, 1/match, `attack.single`)
- Target: a foe holding at least one card (`free`, `half`, `shield`, `jail`, `parity`); Thám Tử's
  starting shields are normal held cards.
- Effect: the user takes one card of the type they choose. A full even/odd stack (3) cannot take
  another one.
- Reflected: the target takes one random card from the user (nothing if the user holds none).

**15 Tẩu Hỏa Nhập Ma** (`tauhoa`, active, 1/match, `debuff.rent`)
- Effect: the next rent the target pays (to any foe of theirs) is ×1.2.
- Lasts until that rent is paid. A rent of 0 or paid with a free ticket does not use it up.
- Blocked by a shield, not reflectable.

**16 ★ Tiệt Lộ Đoạt Lương** (`tietlo`, active, 1/match, `attack.single`)
- Effect: the next salary the target gets at Start (after MC / Tết / Phượng Hoàng multipliers, not
  Nhà Sưu Tầm's bonus) is halved and the other half goes to the user.
- Lasts until it triggers. One mark per target at a time.
- Lost income, not a payment: no Cửu Chuyển refund.

### Group 5 – Khống chế & bẫy

**17 Địa Võng Phược Tiên** (`diavong`, active, 1/match, `trap`)
- Effect: put a trap on one of the player's properties for one lap of the owner.
- A foe passing that square has a 35% chance to be stopped there. The move ends on that square and
  it is resolved normally (rent, takeover offer, …). No extra fee. No salary if Start was not
  reached yet. The doubles chain ends.
- A foe who simply stops on the trapped square resolves it normally; the trap does not fire and
  stays (O9).
- The trap disappears when it fires or at the end of the lap. One trap per square. Never against
  the owner or teammates.

**18 ★ Định Thân Pháp** (`dinhthan`, active, 1/match, `attack.single`; HIDDEN since 2026-12-24: not offered to players or bots, still in the sandbox, Lab `--skills dinhthan` and tests)
- Target: a foe; one in Côn Đảo only while he has more cash than his exit fee (ENG-8, D20).
- Effect: the target's next turn has no roll and no move.
- Start-of-turn effects still happen (Chủ Ngân Hàng interest, events, loans, mortgages). A pending
  bus / flight ticket is kept for the following turn.

**19 ★ Phong Ấn Thần Thông** (`phongan`, active, 1/match, `attack.single`)
- Effect: the target's selected skills are sealed until they next pass Start or for 4 table rounds,
  whichever comes first (O10).
  While sealed, actives cannot be used and passives do not trigger. Uses are not spent. Team
  passives of the target are sealed too.
- Effects already placed (a raised mirror, a shield, a trap, a ward) stay.
- Character abilities are not affected.

**20 Càn Khôn Kính** (`cankhon`, active, 1/match, `self`)
- Raised in advance (before rolling). It stays until it is used.
- Effect: the next `attack.single` aimed at the player is turned back on the attacker, with the
  same parameters.
- A reflected effect cannot be reflected again but can be blocked by the attacker's shield.
- Never reflects `debuff.rent`, `rent.mod`, traps, character abilities or cards.

> **Superseded 2026-12-24 (ENG-4):** this skill is now Sốt Đất (raises the rent of a foe's first stop on a hot own square, no lap lifetime); see docs/design/skills-engine-integration.md §9.14. The text below is the old Miễn Trả Giá design.

**21 ★ Cửu Cung Trận** (`cuucung`, active, 1/match, `rent.mod`)
- Effect: choose one of the player's properties. For one lap of the owner, foes landing there pay
  the full rent:
  - held free / half tickets cannot be used (and are not spent);
  - payer discounts are ignored (Cô Tiên, Lãng Tử, Du Khách).
- Property effects still apply (plague, blackout). Owner-side multipliers still apply.
- One ward per square; may share a square with a trap.

**27 ★ Điều Khiển Thân Pháp** (`dieukhien`, display name Điều Khiển, active, 1 recharging charge: 10 rounds, 5 from round 20, `attack.single`; added 2026-12-25, ENG-7, number 27 so the other numbers stay)
- Used before rolling on one foe. While the mark (`ctrl`) is on the target, the throw power he holds the button for is ignored: the server throws his dice as a plain random pair, for `turns` (default 1) of his throws.
- Khiên blocks it; Phản Đòn turns it back on the user (the mark then bites from the user's next turn); a Tàng Hình target is still controlled.
- It only takes something from a seat that aims its dice: a human who uses the throw power, or the Hard computer since V5c. Against seats that never aim it does nothing.
- Steps, mark fields, the computer rule and the first Lab numbers: `docs/design/skills-engine-integration.md` §3.5 (row Điều Khiển) and `docs/design/u2-progress.md` ("Approval of ENG-7").

### Group 6 – Team Mode only

**22 Tâm Linh Tương Thông** (`tamlinh`, passive, no limit, `team`)
- Effect: when the player receives rent, the bank pays their teammate 5% of it. Tolls are not rent.

**23 Song Long Hợp Bích** (`songlong`, active, 1/match, `team`)
- Effect: both members get one shield. A shield blocks the next `attack.single` or `debuff.rent`
  aimed at its holder and is then gone. Shields stay until used.

**24 Đồng Sinh Cộng Tử** (`dongsinh`, passive, 1/match, `team`)
- Trigger: the teammate cannot pay a forced amount (same trigger as 1).
- Effect: the player automatically pays for the teammate, but the teammate receives only `passRate` (75%) of what the helper pays (lossy, decided 2026-12-24, owner feedback FB1-D). The helper pays at most 10% of V0 and never more than their cash; the teammate never receives more than the shortfall. ENG-6 (2026-12-25): also in reverse: when the holder cannot pay, the teammate (no skill needed, still in the game) pays by the same rule and the holder receives `passRate` of it (`skills-engine-integration.md` §9.17).

**25 Tâm Hữu Linh Tê** (`tamhuu`, active, 1/match, replaces the roll, `team`)
- Target: the teammate, if not in Côn Đảo and not on the same square.
- Effect: jump to their square and resolve it normally (no rent on the teammate's land). No salary.

### 5.1 Replaced skills (for the record)

| Old | Overlapped with | New |
|---|---|---|
| 1 Cải Lão Hoàn Đồng | Người Bảo Hiểm | Hoán Cốt Đoạt Thai |
| 2 Kim Cang Bất Hoại | Thám Tử, skills 19/23 | Bế Quan Tu Luyện |
| 4 Kim Thiền Thoát Xác | Du Khách, jail card | Ngục Trung Luyện Công |
| 5 Tụ Bảo Bồn | Siêu MC | Nhất Bản Vạn Lợi |
| 6 Phú Khả Địch Quốc | Phú Bà | Mãi Lộ Tiền |
| 12 Ngự Kiếm Phi Hành | skill 9, flight card | Di Hình Hoán Ảnh |
| 13 Hấp Tinh Đại Pháp | Kẻ Cướp, Hiệp Đạo | Phong Tỏa Kinh Mạch |
| 14 Ngũ Lôi Oanh Đỉnh | skill 13, Kẻ Cướp | Diệu Thủ Không Không |
| 16 Nhất Kiếm Đoạt Mệnh | Thần Bài | Tiệt Lộ Đoạt Lương |
| 18 Thiên Tử Đặc Quyền | Thám Tử | Định Thân Pháp |
| 19 Vạn Pháp Bất Xâm | skill 2, Luật Sư | Phong Ấn Thần Thông |
| 21 Long Môn Trận | skill 17, Kiến Trúc Sư | Cửu Cung Trận |

### 5.2 Durations at a glance

| Duration | Skills |
|---|---|
| Instant | 5, 7, 8, 9, 10, 11, 12, 14, 22, 24, 25 |
| Until it fires | 15 (next rent), 16 (next salary), 20 (next attack), 23 (next attack per member) |
| One debt | 1 |
| Until own next turn | 2 (`turns` = 1; N >= 2: N complete turns) |
| Target's next turn | 13, 18 |
| One lap | 17, 21 (owner's lap), 19 (target's lap, capped) |

### 5.3 Where skills deliberately touch characters / cards

Independence (decision 3) has four approved exceptions; everything else is separate:

- **Bế Quan Tu Luyện** blocks money loss from foes' character abilities and cards.
- **Cửu Cung Trận** ignores payer discounts from characters (Cô Tiên, Lãng Tử, Du Khách) and held
  tickets.
- **Diệu Thủ Không Không** can take held cards, including Thám Tử's starting shields.
- **Phong Tỏa Kinh Mạch** also blocks Hacker's takeover during the frozen turn.

## 6. Order of resolution

Hook points in the engine, in the order they fire inside a turn. Within one hook, skills run by `prio`
and each skill fires at most once per hook call.

1. **Turn start** (`nextTurn`)
   - Existing order is kept: mortgages, loans, Chủ Ngân Hàng, bank event, jail / bus / flight.
   - Then Định Thân (skip turn), Bế Quan expiry, end of Phong Tỏa / seal / trap / ward durations.
2. **Before rolling** (`roll` window)
   - Actives. A targeted skill is resolved like this:
     1. the user is not sealed;
     2. the target is valid (a foe, in the game, meets the skill's conditions, and does not already carry a mark of the kind the skill
        places: a target, square or user that already has it is an invalid target, the action is refused and the use is not spent, decision Q3);
     3. Càn Khôn Kính of the target (`attack.single` only);
     4. Song Long shield (`attack.single`, `debuff.rent`);
     5. the effect applies.
3. **Dice**
   1. raw dice (even/odd card, throw power);
   2. Thời Không (reroll);
   3. Thiên Cơ (±1);
   4. Ngục Trung (+0..3);
   5. doubles / triple doubles decided on the final dice;
   6. character dice effects (Ngộ Không bonus, Tay Đua ×2, Vũ Công reverse).
4. **Path** (`moveBy`, before the token moves)
   1. scan squares passed;
   2. the first trap that fires cuts the move there;
   3. Mãi Lộ toll for Landmarks passed before that point;
   4. salary if Start is passed, then Tiệt Lộ split;
   5. existing passing effects (Pháp Sư, Hiệp Đạo, Người Bảo Hiểm, Nhà Sưu Tầm, Phi Công, Cảnh Sát,
      Kẻ Cướp).
5. **Landing** (`land`), rent pipeline (`payRent`), each step at most once:
   1. `rentBase` (property, events, owner character Phú Bà);
   2. payer discounts (Cô Tiên, Du Khách) unless Cửu Cung;
   3. Lãng Tử free unless Cửu Cung;
   4. Thần Bài ×2;
   5. Phượng Hoàng ×1.5;
   6. Tẩu Hỏa ×1.2;
   7. free / half ticket unless Cửu Cung;
   8. `charge()`.
   Rent is charged exactly once per landing.
6. **After a payment**: Cửu Chuyển refund (payer), Tâm Linh share (receiver's teammate).
7. **Ownership change**: Nhất Bản Vạn Lợi, then the existing monopoly check (`finish`).
8. **Cannot pay**:
   1. Đồng Sinh Cộng Tử (teammate);
   2. Hoán Cốt Đoạt Thai;
   3. `debt` step;
   4. Người Bảo Hiểm (character, inside `liquidate`);
   5. bankruptcy.
9. **Doubles / end of turn**: unchanged.

Anti-loop rules:
- A reflected effect is never reflected again.
- A refund (Cửu Chuyển) or share (Tâm Linh) is bank money and never triggers another payment hook.
- Skill money moves do not fire Tâm Linh or Mãi Lộ.

## 7. Consistency review (skills × characters × cards × rules)

Resolved by the rules above (no decision needed):

| Interaction | Resolution |
|---|---|
| Thời Không + triple doubles / Ngộ Không / Tay Đua | Consequences of the dice are applied after the final dice only (§6.3) |
| Thiên Cơ on doubles | Doubles come from the dice faces; the ±1 only changes the distance |
| Di Hình / Tâm Hữu into Côn Đảo | The target may not be in Côn Đảo (Di Hình: rich or poor, ENG-8 / D20; Tâm Hữu: the teammate) |
| Di Hình + Kẻ Cướp / Cảnh Sát | A jump, not a walk: no movement abilities |
| Mãi Lộ + jumps | Only step moves pay tolls |
| Trap and Mãi Lộ on the same path | The trap cuts the path first; only Landmarks passed before it pay |
| Hoán Cốt vs instant bankruptcy in `charge()` | The bankruptcy test uses the 100% value |
| Hoán Cốt + Người Bảo Hiểm | Rescue sales are also paid at 100% during that debt |
| Đồng Sinh + Hoán Cốt + Người Bảo Hiểm | Fixed order (§6.8), each at most once per debt |
| Cửu Cung + Thần Bài / Phượng Hoàng | Owner multipliers still apply; only payer discounts are ignored |
| Tẩu Hỏa + free ticket / 0 rent | Not used up |
| Song Long vs Luật Sư / city shield card | Separate systems: skill shields only meet skills |
| Phong Ấn on a raised mirror | Placed effects stay; the mirror can reflect the Phong Ấn itself |
| Diệu Thủ + full even/odd stack | Cannot take a 4th even/odd card |
| Định Thân + bus / flight ticket | The ticket waits for the following turn |
| Teammate land + rent triggers | No rent means no rent-based triggers |
| Kẻ Báo Thù on a teammate's land | No rent paid, so no trigger |
| Square board and 6/8 players | Team Mode on the square board is 2v2 only |

Balance notes (for the Balance Lab, no change proposed yet):

- Amounts based on V0 are small next to late-game rents (a Landmark rent reaches 1,800–7,200):
  Hóa Thạch (100/150) and Đồng Sinh are weak; Nhất Bản and Thiên Hàng (Quỹ Thuế) can be large.
- Mãi Lộ Tiền needs Landmarks, which only appear mid-game (`maxLevel`).
- Movement control (9, 10, 11, 12) lets a player avoid Landmarks; likely strong in human hands,
  weaker for computers.
- Định Thân Pháp + Phong Tỏa Kinh Mạch on the same target is a full lost turn plus no building.

## 8. Balance Lab (summary; detailed design in a separate doc)

Headless simulation of thousands of games, no AI in the loop; AI only reads the reports afterwards.

- **Same rules as the real game.** It `require`s the real `engine.js`. `tests/tycoon_sim.js`
  already finishes all-computer games on a virtual clock in about 10–20 ms each.
- **Infrastructure changes to the engine.** They are needed for reproducibility and for comparing
  configurations. The real game's behaviour stays the same:
  1. **Pluggable random source.** Today the engine uses `Math.random` in 21 places and
     `crypto.getRandomValues` for dice and shuffles. These go through one `RNG` object: default =
     the same sources as today, simulation = a seeded generator with separate streams (dice, cards,
     chances, computer choices).
  2. **Balance numbers as data.** The ability numbers (`ROB_RATE`, `HACK_CHANCE`, …) are one
     `BALANCE` object in `tycoon-hex/engine.js`, the single source of the defaults (kept in the
     engine rather than a JSON file so the browser needs no extra file). `withBalance(overrides)`
     (Tycoon 2: `forMap(key, overrides)`) builds an engine with other values; unknown keys are
     rejected. Candidates are JSON files of overrides (`balance/config/candidates/*.json`);
     accepting one means editing `BALANCE`.
  3. **Pluggable computer policy.** `createController({ decide })`: if given, it is called instead
     of `botAct` for computer seats. The real game passes nothing, so the computer plays exactly as
     today.
  4. **`legalActions(G, s)`.** Lists the moves the player can make now. It is used by the Random
     personality, by tests and later by the skill buttons; the existing `doX` validations are
     unchanged.
- **Two kinds of content, two sets of rules** (D15). The Lab measures both, the AI reviewer may propose
  changes to both, and the user decides:

  | | Character abilities (Fixed Skill, 32) | Optional skills (25) |
  |---|---|---|
  | Effect (what it does) | Never changes | May change when the skill is clearly too weak or too strong |
  | Values (%, money, turns, counts, limits) | May change | May change |
  | Candidate file | `balance` overrides only (keys of `BALANCE`) | `balance` overrides, `skills.<id>.params` and `skills.<id>.variant` |

  Each optional skill keeps its numbers in `params` and may offer named effect `variants` in the registry
  (`tycoon-skills/skills.js`). `balance:validate` rejects a candidate that sets `variant` for a character
  ability, a key that does not exist, or a value outside the range declared next to the default. A changed
  effect of an optional skill also needs a new `nameVi` / tooltip text in the candidate.
- **Texts must follow the skill.** The player-facing description of every optional skill lives in `tycoon-skills/texts.js` (read by the skill picker and by the rules hub, section "Kỹ năng"). When a skill's params or effect change: (1) numbers flow into the texts by themselves from the registry, the WORDING does not, so re-read the entry of that skill and rewrite it if the effect changed (a skill listed in `texts.PROVISIONAL` depends on a provisional engine choice: revisit it too); (2) update the rules hub (`index.html`, `/#luat`) if a general rule changed; (3) run `node tycoon-skills/test/texts.js` (it fails when a param is not mentioned or a number is typed into a string). A candidate of kind `effect` already carries `texts.<skill id>`; when the owner accepts it, those final texts go into `tycoon-skills/texts.js`.
- **Skill and ability statistics.** Every skill effect and every character ability emits a metric event
  `{ id, seat, kind: 'trigger' | 'use' | 'blocked' | 'wasted', value }`, delivered to a separate telemetry sink (`setTelemetry`, `runGame({ onMetric })`), not through the gameplay steps and not stored in `G` (decided 2026-12-23), where `value` is the money or
  squares gained by the user and lost by foes. Reports (extending L5) show, per skill and per ability:
  pick rate, uses and triggers per game, passives that never trigger, value per use, win rate of players who
  own it against their fair share (Wilson interval), and, with `balance:compare`, the paired win-rate lift of
  the same games with the skill disabled or replaced. Pairs and trios of skills come with B1.
- **AI review.** After a baseline run the AI reads `report.md` / `report.json` (never plays), flags skills
  that are too weak or too strong (win-rate lift, value per use, trigger rate), and writes candidates with a
  reason, the expected effect and the kind (`value` or `effect`). `REVIEW.md` contains the two rule sets
  above, so the reviewer cannot propose an effect change for a character ability. Candidates are re-measured
  with `balance:compare` before the user sees them; the user accepts or rejects each one.
- **Layout:** `balance/` (CLI, runner, seeded RNG, lineups, personalities, metrics, reports, configs,
  `REVIEW.md`, `HISTORY.md`). Results go to `balance/runs/` (gitignored). No new dependencies.

## 9. Resolved points

All accepted as proposed on 2026-12-22 (decision D12); the rules above already include them.

- **O1** Tour visit counter on a teammate's tour: count the visit (rent rises next time, as for the
  owner) or not? Decided: count it.
- **O2** Gifts between teammates in Team Mode: (a) disabled, (b) at most one gift per lap, or
  (c) a total cap of 10% V0 per lap. Decided: (c).
- **O3** Team Mode without skills: allowed (skills toggle independent of mode) or are skills forced
  on in Team Mode? Decided: independent toggle.
- **O4** V0 with the "Gấp đôi" money setting: ×2 or the board's base cash? Decided: ×2 (the
  setting's starting cash).
- **O5** Bế Quan Tu Luyện only blocks money loss. Do arrests (Cảnh Sát), Kiến Trúc Sư pulls, Di Hình,
  Định Thân and damage to cities (swap / sell / destroy cards) still hit the player? Decided:
  money only, as approved (the rest still applies).
- **O6** Cửu Chuyển Kim Đan fires on the first forced payment, even a small one (e.g. a 20 toll).
  Add a minimum (e.g. ≥ 10% V0) so a charge is not wasted? Decided: minimum 10% V0.
- **O7** Thiên Hàng Hoành Tài on Quỹ Thuế: the pot can reach several thousand, so +50% is huge. Cap
  the bonus (e.g. 20% V0)? Decided: leave as approved and let the Balance Lab measure it.
- **O8** Phong Tỏa Kinh Mạch vs Hacker (character) and Nhà Đầu Tư's free level on takeover: block
  them during the frozen turn? Decided: block Hacker's takeover too (it is an acquisition); this
  would be a fourth exception to independence.
- **O9** Địa Võng trap when a foe simply stops on the trapped square: nothing extra happens; is the
  trap kept (proposal) or used up?
- **O10** Phong Ấn Thần Thông lasts "one lap of the target": a target stuck in Côn Đảo would stay
  sealed for long. Cap at 3 table rounds? Decided: until next Start or 3 table rounds, whichever
  comes first.
- **O11** Hoán Cốt Đoạt Thai is spent on the first debt even if a cheap sale would have been enough.
  Let the player keep it for a bigger debt? Decided: automatic as approved (simpler).
- **O12** Only one replace-the-roll skill per turn and no extra roll after it (ends doubles). OK?

## 10. Decision log

| # | Date | Decision | Why |
|---|---|---|---|
| D1 | 2026-12-22 | No upstream sync; `tycoon-hex/engine.js` is the rule source; `node tycoon2/build.js` builds the three games. M0 (vendor split) dropped. | The games now get their own features; merge-friendliness no longer matters |
| D2 | 2026-12-22 | Keep 13 skills (3, 7, 8, 9, 10, 11, 15, 17, 20, 22, 23, 24, 25); replace 12 overlapping skills with the new ones in §5 | Every skill must be unique vs characters, cards and other skills |
| D3 | 2026-12-22 | Character abilities and skills run in parallel and independently | Keeps both systems simple; exceptions are listed in §5.3 |
| D4 | 2026-12-22 | Teammates pay no rent on each other's land and cannot take it over | Allies are not foes |
| D5 | 2026-12-22 | Monopoly win in Team Mode is per player | Pooling would make monopoly wins too easy |
| D6 | 2026-12-22 | Skills on/off in Solo Mode | Keep the classic game available |
| D7 | 2026-12-22 | Càn Khôn Kính is raised in advance; Đồng Sinh Cộng Tử is automatic | No prompts to players outside their turn |
| D8 | 2026-12-22 | Cửu Chuyển Kim Đan refunds forced payments only, never purchases | Purchases are choices, not losses |
| D9 | 2026-12-22 | Tags `attack.single` vs `debuff.rent` / `rent.mod` / `trap`; the mirror only reflects `attack.single` | Reflecting every harmful effect would be too strong and ambiguous |
| D10 | 2026-12-22 | Fixed Skill = the character ability; players pick 2 skills (not 3) | Character abilities are fixed per character |
| D11 | 2026-12-22 | Build the Balance Lab core first, then the Team/Skill engine | The Lab becomes the test harness for the skill work |
| D12 | 2026-12-22 | Open points O1–O12 accepted as proposed (§9) | Simplest consistent rules; numbers are checked later by the Balance Lab |
| D13 | 2026-12-22 | Engine infrastructure for the Lab: pluggable RNG, balance numbers as data (`BALANCE` + overrides), `decide` option, `legalActions` | Needed for reproducible runs and baseline/candidate comparison; default game behaviour unchanged |
| D14 | 2026-12-23 | Add Bot v2 (phase V): a stronger rule-based computer for the real game, measured and tuned with the Balance Lab, offered as a difficulty level (Thường = today's computer, Khó = Bot v2; no easier level, Thường is already easy) | Today's computer is one fixed-threshold policy for every character; Lab results are only as realistic as the computer players |
| D15 | 2026-12-23 | Character abilities keep their effect and only get new values; optional skills may also change effect; the Lab measures both and the AI reviewer proposes candidates the user decides on; skills get a plain-Vietnamese `nameVi` next to the Hán-Việt `name` (UI can show either later) | Abilities define the characters; optional skills are the tuning surface |
| D16 | 2026-12-23 | New execution order: (1) finish the Skill Engine (logic + tests, no UI), (2) simulate and test the skills with the existing base bots, (3) Bot v2 "Khó" (Hard) with a browser performance budget, (4) Balance Lab tunes bot and skills together, then (5) UI. "Nightmare" (search-based level above Khó; was V6) goes to the end of the backlog: not on the critical path, no dependency, no hooks in Bot v2 | Skills change the economy, so bot tuning only pays off on the game with skills; Hard must run well in the browser (Web Worker, benchmarked); Nightmare is only worth studying once there is a browser benchmark |
| D17 | 2026-12-23 | Owner: play first, tune later. The UI phase (U0–U3) moves BEFORE the tuning work (B1–B3, V8): after the Skill Engine and the base-bot simulation (S5–S9, B0) the owner can play the game with skills; balance tuning of bot and skills follows the UI. Every optional skill gets its own icon (compact, to save space in the game) and the icon colour encodes the skill group (6 groups) | The owner wants to play the game before the numbers are tuned; the UI only needs S3 and the wired skills, so it can start in parallel |
| D18 | 2026-12-24 | (Partly reversed by D21: phones in landscape are supported.) Screen support: ONLY landscape on a Full HD (1920x1080 physical) or larger screen. No phones, no portrait at all (tablets included). Smaller screens, portrait viewports and windows under 1024x720 get a blocking overlay (`#minscreen`, UI-G, commit 3c54443); `?minscreen=0` is the only switch for manual work (the sandbox URL is blocked like any page) | The owner plays on a desktop; one supported layout instead of three keeps the skill UI (U2) and its tests small. Supersedes the phone layout work (U3) |
| D19 | 2026-12-25 | Throw power rebalanced (ENG-9, owner 'co'): the bell around the aimed total is wider, `POWER_SD` 1.5 -> 3.75 (`POWER_MIX` 0, exported). A skilled aimer (Hard bot) gains +6.2 / +11.6 / +8.5 pp (hex Solo / square Solo / hex Team 4, mean +8.8; 1000 paired games) instead of +28 / +35 / +20; aiming 7 still lands in 6..8 52 % of the time (plain 44 %). Full table and how to re-tune: `docs/design/power.md`. The skill 'Dieu Khien' now removes about +9 pp, not +28 | The aim was worth a double fair share; it should be a lean the player feels, not a win button |
| D20 | 2026-12-25 | A foe in Côn Đảo can still be targeted by the foe-targeted skills while he can afford the way out: valid iff `!jail || cash > jailFeeOf(G, seat)` (ENG-8, owner; engine `jailTargetOk`, read by `foeOk`). A poor jailed foe (cash <= fee) stays protected; the Tourist (fee 0) and the amnesty event (fee 0) are protected only at cash 0 or less. Affects Đóng Băng and Điều Khiển (the only two that excluded a jailed foe). Hoán Đổi stays closed to every jailed foe, rich or poor (the swap would send the user to the island square = Côn Đảo and leave the target jailed on a free square). Table in `skills-engine-integration.md` 9.18 | A rich jailed seat could not be frozen or controlled while it sat out its jail turns, which made the island a safe place from two control skills; a seat that is able to pay and chooses to sit there is not 'poor' |
| D21 | 2026-12-25 | Phones held in LANDSCAPE are supported again (Tycoon pages only), with a compact UI the owner approved in a preview. Phone = short side of the screen under 600 CSS px (`html.is-phone`, `phoneUi()`); compact player cards, skill pairs beside the cards instead of the skill bar, quick buttons at the bottom centre, zoomed camera following the active token (`mobile.js`), every notice in the middle of the camera view. Reverses D18 for phones in landscape only: phones in portrait get the "xoay ngang" overlay, tablets and computers keep the rules and the UI of D18. Foldables need nothing special (the inner screen counts as a tablet). The main session updates the "screen support" memory file | The owner wants to play on a phone; the desktop layout does not fit 360-430px of height |

## 11. Roadmap

Sizes: S ≤ 1 day, M 1–3 days, L 3–5 days.

### Execution order and dependency graph (decided 2026-12-23, D16)

| Stage | Goal | Tasks | Done when |
|---|---|---|---|
| 1. Skill Engine | All 25 skills work in the rules, logic and tests only, no UI | S1 → S2 → S3 → S5–S9 | Every skill passes its unit tests; a computer-only game with skills finishes |
| 2. Simulate and test skills with the base bots | Today's computer (Thường), the strategic bot as it is, and the Lab personalities play skill games; the Lab checks invariants and that every skill fires | L6, T4, B0 | B0 invariants hold over thousands of seeded games (Solo and Team, both boards) |
| 3. Bot v2 "Khó" (Hard) | Stronger rule-based bot that uses skills and characters, **stable in the browser** | V3b, V4, V5, V9, V8 | Hard beats the base bots with a paired CI, runs in a Web Worker in the browser, and meets the browser acceptance criteria proposed from the V9 numbers |
| 4. Balance Lab, bot and skills together | Statistics and AI review of abilities and skills, tuned together with the bot weights | L8, B1, B2, B3 | Baseline reviewed, candidates decided by the owner, regression runs green |
| 5. UI | Lobby picker, skill bar with one icon per skill (colour = skill group), animations, phone layout | U0–U3 | Owner decision D17: starts as soon as S3 / the wired skills allow (in parallel with the Skill Engine) and comes BEFORE stage 4 (tuning) |

Not in these stages: **Nightmare** (end of [backlog](../backlog.md), no dependency on it anywhere); the PWA work
([pwa.md](pwa.md), also backlog).

```mermaid
graph LR
  subgraph Done
    L1[L1-L5, L7 Lab core] --> V1[V1 bot harness]
    T3[T1-T3 Team rules] --> S1
    V2[V2 board model] --> V3[V3 strategic bot, base]
    L3[L3 decide] --> V3
  end
  subgraph Stage1[1 Skill Engine]
    S1 --> S2[S2 engine hooks] --> S3[S3 intent + computer picks] --> S59[S5-S9 skills]
  end
  subgraph Stage2[2 Simulate with base bots]
    L6[L6 personalities]
    T4[T4 Team Player + team reports]
    B0[B0 skill simulation + invariants]
  end
  subgraph Stage3[3 Bot v2 Hard]
    V3b[V3b monopoly race + end game]
    V4[V4 characters + team play]
    V9[V9 browser benchmark + Web Worker]
    V5[V5 skill use by EV]
    V8[V8 weight tuning]
  end
  subgraph Stage4[4 Balance Lab, bot + skills]
    L8[L8 REVIEW + candidates]
    B1[B1 skill metrics]
    B2[B2 baseline + AI review]
    B3[B3 joint tuning]
  end
  subgraph Stage5[5 UI]
    U0[U0 lobby picker] --> U1[U1 skill bar] --> U3[U3 phone]
    U2[U2 animations]
  end
  S3 --> B0
  S59 --> B0
  L6 --> B0
  T4 --> B0
  T3 --> T4
  L6 --> T4
  L3 --> L6
  B0 --> V3b & V4 & V5
  V3 --> V9
  V3 --> V3b
  V3 --> V4
  S59 --> V5
  V9 --> V8
  V1 --> V8
  V3b --> V8
  V4 --> V8
  V5 --> V8
  L5[L5] --> L8
  L5 --> B1
  L7[L7] --> B1
  S59 --> B1
  B1 --> B2
  L8 --> B2
  V5 --> B2
  V9 --> B2
  B2 --> B3
  V8 --> B3
  B3 --> U0
  S1 --> U0
  S59 --> U2
  B3 --> U2
```

Critical path (D17, play first): S1 → S2 → S3 → S5–S9 → B0 → UI (U0–U3), then V5 → B2 → B3. V3b, V4, V9 and L8 run beside it.
Browser stability is a gate, not a task at the end: every Hard change (V3b, V4, V5, V8) reports its V9 numbers, and the acceptance criteria are fixed by the owner once the first measurements exist.

Dependencies changed on 2026-12-23:

| Change | Before | After |
|---|---|---|
| S4 lobby skill picker | S4, depends S1 | **moved to phase U as U0** (UI), depends S1, before B1–B3 (D17) |
| U1, U2, U3 | start after S3 / S5–S9 | before B1–B3 (D17; technical dependencies unchanged) |
| V6 Monte Carlo rollouts | V6, depends V3 | **removed from the roadmap, becomes "Nightmare" at the end of the backlog**; nothing depended on it |
| V3 | 🟡, item 4 open | ✅ base; item 4 becomes **V3b**, auction bid cap stays unwired (no measured gain), jail stays off until re-measured with skills |
| V4 | V3, T3 | V3, T3, **B0** |
| V5 | V3, S5–S9 | V3, S5–S9, **B0** |
| V8 | V1, V3 | V1, V3b, V4, V5, **V9** (tuning happens on the game with skills) |
| V9 (new) | — | browser benchmark + Web Worker for Hard, depends V3 |
| B0 (new) | — | skill simulation and invariants, depends S3, S5–S9, L6, T4 |
| B1 | L5, L7, S5–S9 | unchanged |
| B2 | B1, L8 | B1, L8, **V5, V9** (skill balance is only trustworthy with a bot that plays skills well and runs acceptably in the browser) |
| B3 (new) | — | joint tuning of bot weights and skill candidates, depends B2, V8 |
| T4 | T3, L6 | unchanged, now explicitly part of stage 2 |
| L6 | L3 | unchanged, now explicitly part of stage 2 (the Random personality is the fuzz player of B0) |

### Phase L – Balance Lab core (first, works with the 32 characters)

| # | Task | Size | Depends on |
|---|---|---|---|
| L0 ✅ | Replace `UPSTREAM_SYNC.md` with a short "how to change rules and build" note (`DEVELOPMENT.md`) | S | — |
| L1 ✅ | Pluggable `RNG` in the engine (default = today's sources) + test: same seed ⇒ same game (`balance/rng.js`, `tests/tycoon_rng.js`) | S | — |
| L2 ✅ | Balance numbers as data: `BALANCE` in the engine, `withBalance(overrides)` / `forMap(key, overrides)`; test that the default game is unchanged (`tests/tycoon_balance.js`) | M | — |
| L3 ✅ | `decide` option + `legalActions(G, s)` (`tests/tycoon_legal.js`) | M | — |
| L4 ✅ | Runner, per-game seeds, CLI (`npm run balance:simulate`), workers, resume, manifest, replay (`balance/simulate.js`, `tests/balance_cli.js`; the runner's `runGame` is the single-game core, results are identical for any worker count) | M | L1 |
| L5 ✅ | Metrics from steps, confidence intervals, reports (md / json / csv), anomalies (`balance/metrics.js`, `balance/report.js`, `npm run balance:report`, `tests/balance_metrics.js`; Wilson intervals, fair share handles mixed table sizes, `games.jsonl` gained `out` = bankrupt seats, older lines still read and replay) | M | L4 |
| L6 ✅ | Personalities: Default (= today's computer), Random, Aggressive, Conservative, Investor, Tactical (`balance/personalities.js`, registered in `balance/policies.js`, `tests/balance_personalities.js`; Random is the fuzz player of B0, all can choose skill actions from `legalActions`) | M | L3 |
| L7 ✅ | `balance:compare` (paired, same seeds): sides from run dirs or settings (`--a-balance` / `--b-balance`), pairing check, paired Newcombe / McNemar intervals for win rates, paired means for length and bankruptcies, winner-change counts, flags (`balance/compare.js`, `npm run balance:compare`, `tests/balance_compare.js`; `comparePaired` is pure so V1 can reuse it) | M | L2, L5 |
| L8 ✅ | `REVIEW.md` (AI reviewer brief with the fixed-ability / optional-skill rules of §8), candidate format (`balance`, `skills.<id>.params`, `skills.<id>.variant`) and `balance:validate`, `HISTORY.md` (`balance/validate.js`, `tests/balance_validate.js`) | S | L5 |

### Phase T – Team Mode

| # | Task | Size | Depends on |
|---|---|---|---|
| T1 ✅ | `isFoe`, team data (`G.mode`, `seats[s].team`, `assignTeams`), replace foe checks (cards, characters, computer targets via card options) (`tests/tycoon_team.js`); rent / takeover-related checks (`canTakeover`, Thần Bài, Kẻ Báo Thù, …) are part of T3 | M | — |
| T2 ✅ | Lobby and "Ván mới": mode toggle, team preview and assignment, owner / player team change, start rules (4 / 6 / 8, fill computers only up to the next size), team chips on cards (web and phone), team result (`tests/team_ui.js`) | M | T1 |
| T3 ✅ | Rent / takeover between teammates, team win (`G.winTeam`), round-limit win, ranking (`teamRanking`), gift limit (`giftRoom`, `TEAM_GIFT_CAP`); ranking UI comes with T2 | M | T1 |
| T4 ✅ | Team Player personality + Lab team reports; tests 4 / 6 / 8 players | M | T3, L6 |

### Phase S – Skill engine and skills

| # | Task | Size | Depends on |
|---|---|---|---|
| S1 ✅ | `tycoon-skills/skills.js`: registry (id, `name`, `nameVi`, `params`, optional `variants`), state, limits, tags, resolution order (pure module, no engine calls; `withSkillParams`, `newState` / `canUse` / `spend` / marks / seals / traps, `resolveTargeted`, metric events; `tycoon-skills/test/skills.js`; hooks are S2) | L | L1, L2 |
| S2 | Engine hooks (§6), `dice` step, path scan | L | S1 |
| S3 ✅ | `skill` intent + `seq` anti-replay; computer skill picks and use (simple rules: the base bots pick 2 skills and use an active when its conditions hold; smarter use is V5). Done 2026-12-23 (commit d3cbd6e): `skillsOn` cfg, `picks` lobby message, `skill` / `go` intents with `seq` in the shared room, `botSkillPick` for computers (`tests/tycoon_skills_bot.js`, `tests/tycoon_skills_room.js`) | M | S1 |
| S5 ✅ | Skills 3, 5, 6, 7, 8, 1, 4. Done 2026-12-23 (commit 485b918): skills 3, 5, 6, 7, 1, 4 were wired in S2-D / S2-E / S2-F / S2-G; S5 wired Hóa Thạch (8: roll and debt windows) and added `tests/tycoon_skills_s5.js` | M | S2 |
| S6 ✅ | Skills 9, 12, 10, 11. Done 2026-12-23 (commit 439aa6c): skills 9, 10, 11 were wired in S2-D / S2-E; S6 wired Di Hình Hoán Ảnh (12: `doDiHinh`, target validity, swap through `jumpTo`) and added `tests/tycoon_skills_s6.js` | M | S2 |
| S7 ✅ | Skills 13, 14, 15, 16, 2, 20. Done 2026-12-23 (commit 36bac2e): skills 13, 15, 16, 2, 20 were wired in S2-C .. S2-F (formulas in the engine, detailed tests in `tests/tycoon_skills_{hooks,rent,move,debt}.js`); S7 wired Diệu Thủ Không Không (14: `doDieuThu`, `stealCount`, listing target x card type) and added `tests/tycoon_skills_s7.js` (Diệu Thủ in full, exact-formula pins of the other five, 102 seeded games) | M | S2 |
| S8 ✅ | Skills 17, 18, 19, 21. Done 2026-12-23 (commit abd5325): all four were already wired and complete after S2-C / S2-E / S2-F (activation, formulas, `SKILLS_WIRED`, listing, steps, metrics, tests in `tests/tycoon_skills_{hooks,move,rent,debt}.js`); S8 audited them against §5 and added `tests/tycoon_skills_s8.js` (formula tables, edge cases, seeded games); no engine change | M | S2 |
| S9 ✅ | Skills 22–25. Done 2026-12-23 (commit ee6c38b): 22, 23, 24 were already complete after S2-C / S2-F / S2-G (pinned again in `tests/tycoon_skills_s9.js`); S9 adds Tâm Hữu Linh Tê (25): `tamhuu` in `SKILLS_WIRED`, ally operand, `doTamHuu`, computer rule, tests. Notes: skills-engine-integration §9.10 | M | S2, T3 |

S4 (lobby skill picker) is a UI task and moved to phase U as U0 (D16); the number S4 is not reused. Phase S is logic and tests only.

### Phase U – UI (web + phone) — last, only after stage 4

| # | Task | Size | Depends on |
|---|---|---|---|
| U0 ✅ | **Status 2026-12-24: done (commits 79a268b + 8e1f006, texts and rules 6f200b4; approved by Fable 5.2 for the owner): on/off switch and picker in Ván mới and in the online lobby, all 25 skills selectable (activations in `SKILLS_WIRED` + the hooked passives), Team skills only in Team Mode, detail panel from `tycoon-skills/texts.js`. Verified in Chrome: `tests/ui_skills.js` 201 checks, `ui_overlap.js` 75, `mobile_ui.js` QUICK 69, `team_ui.js` 42, `status_xss.js` 64, plus a real two-page room (picks reach the server, a skill intent is applied). Queued follow-ups (not blocking): `.tm-c` phone-portrait skill icons and the team badge at 10 players are untested; a used-up limited passive still shows as ready on the cards.** Lobby skill picker (2 of the pool, Team skills only in Team Mode), on/off (was S4); skill icons (D17) | M | S1; before B1–B3 (D17) |
| U1 ✅ | **Status 2026-12-24: done (commit 79a268b): icon-only skill bar in the quick row, state from `legalActions`, target picking, `{t:'skill', seq}` / `{t:'go', seq}`, every seat's 2 skills on its card; `plays: g => !!(hardBot && g.botHard)` wired (closes the open condition of 01c39a8 and the page part of V9 C1). Floating controls clear of cards / dice / parity buttons at 667x375, 844x390, 1024x768, 1280x800, 1440x900, 768x1024 and 834x1194; card-vs-card overlap equals the old baseline (hex 10 players on a phone in landscape: 6.6 / 3.6 px, 0 elsewhere). Limits: Khó never uses skills until V5 (owner-accepted); other seats' skill use is not animated (U2); phone layout of the bar is U3.** Skill bar (ready / used / waiting for a target), target picking on the board; one icon per skill, colour = skill group (D17) | M | S3; before B1–B3 (D17) |
| U2 ✅ (follow-ups U2-a…U2-n open) | **Status 2026-12-24: done (commits ff04148 + 2031ff3; approved by Fable 5.2 for the owner after the independent review `/tmp/reviews/u2b.md`, verdict approve with fixes; the fixes M1 / M2 and the owner's follow-ups were made by the approver at the merge).** Merged: data-driven activation animations for all 25 skills and every step outcome (`tycoon-skills/anim.js`), toast + centre banner + aria-live, trap / ward markers, marks on tokens and cards with remaining time, transient recently-affected badges, bank source, skill money in the cash mirror and the log, Trộm Thẻ card chooser; contextual skill buttons beside the action button (none in the quick row); tap-the-square selection for Thần Xúc Xắc / Đi Đường Tắt / Vượt Ngục without number buttons; foe targeting by card / pawn / tile / property; own banner for Khiên Đồng Đội / Phản Đòn; good / bad sounds; `TycoonAnim.pace` 1.5; Q7 bankruptcy confirmation; Team skills hidden in the solo picker; FB1 text sync (closes the open part of FB1: picker hint, rules hub without "V0", sandbox 12% / 10% / 75%, `keepUses` on the Hóa Vàng debt scenario). At the merge onto P1 / P1b / FB1 (unit base caf635e, 3-way per file, generated pages from `node tycoon2/build.js`, idempotent): M1 a recharge step (`what: 'recharge'`) is a quiet "dùng lại được" line (`fx: 'ready'`, `quiet`), never the skill's trigger; M2 tests book uses with `countUse` / clear `rc`; sandbox conflicts resolved with main's recharge handling ("Chưa hồi lại") and the unit's wording. Owner follow-ups done in the same commits: S1 a tap on the hint box over a lit square chooses it; S2 no "Esc" in the hint; S3 a lit square that cannot be tapped (phone landscape) gets a button with the same label (`#actions .sk-far`); Viện Trợ toast states both amounts; teammate-dependent Team skills (Chia Lộc, Viện Trợ, Hội Quân) dimmed on the cards once the teammate is bankrupt; M3 the one-off cash mismatch of 300 in `tests/ui_anim.js` was the test's snapshot taken before the salary of a move past Start reaches the mirror, fixed in the probe (no display bug); sandbox `cuucung/ward` / `cuucung/no-ticket` / `diavong/fires` made deterministic (`endToFoe`, 2031ff3: 12 failures in 8,100 targeted runs before, 0 after; 30 consecutive runs of the cuucung and of the diavong scenarios, 0 failures). Ẩn Thân "ring that remains": owner answer, it was the page's own turn ring, a misreading; closed without a change. Tests on the merged tree: `tycoon-skills/test/{anim,texts,skills,icons,sandbox}.js` 4420 / 5035 / 1163 / 2085 / 2579; `tests/ui_anim.js` 156 ok x 3 runs; `ui_sqpick.js` 71 ok x 3 runs; `ui_skills.js` 231; `ui_sandbox.js` 1224; `ui_overlap.js` 75, `team_ui.js` 42, `status_xss.js` 64, `mobile_ui.js` QUICK 69; `chk_scripts` 0 bad on the 4 pages; the 14 `tycoon_skills_*` suites, golden, legal, team, sim x 4, srv x 4, tycoon2_map, rng, balance and the 10 quick `balance_*` suites all ok. Flakes seen while the fixes were being written: `tests/tycoon_srv.js tycoon-hex` once `EADDRINUSE :3462` (port taken by another process, ok on the re-run); `ui_sqpick` "tapping pawn of seat 1" failed in 2 intermediate runs and in none of the 4 runs of the final code. **Open follow-ups (each a small task, none blocks the merge):** U2-a status-badge table for every targeted skill with lifetime rules (`SKA.recent` / `MARKS`, `skMarkBadges`; `jailExit` needs an engine step). U2-b 3-moment life-cycle texts (each skipped turn "bị Đóng Băng: bỏ qua lượt (còn N)", end line) in `toastOf`. U2-c Khóa Kỹ Năng lock overlay on skill icons + "không kích hoạt vì bị khóa" (`skillMini` / `skOtherStatus`; the engine emits no step for a sealed passive that did not fire). U2-d Phản Đòn 3-beat sequence (`skPlayStep`). U2-e Miễn Trả Giá "VÔ HIỆU" stamp (engine step for an ignored ticket is missing). U2-f dedicated sandbox scenarios for Chia Lộc / Khiên / Viện Trợ and the debt popup shortfall refresh after Viện Trợ. U2-g Hội Quân link line between the two tokens. U2-h last-20 announcements sheet (`skHist` is already stored). U2-i Lộc Trời base vs bonus split with the source (step has no source field: engine gap). U2-j sandbox speed hooked to `TycoonAnim.speed`. U2-k Chẵn / Lẻ pill "like the other cards": needs the owner's choice (the pill sits in the top row next to the rank, always shown; the other held cards are chips in the bottom row, only when held). U2-l sandbox hint strings of the recharging skills still say "một lần mỗi ván" (only Đổi Vận was reworded by P1b): take the limit sentence from `texts.js`. U2-m the other aimed-foe sandbox scenarios (`phongtoa/watch`, `tauhoa/watch`, `tietlo/watch`, `dinhthan/watch`) still let the seats before the foe play; no failure seen, `endToFoe` is the fix if one appears. U2-n S3 fallback buttons: the owner's rule was "no number buttons"; they now appear only for squares that cannot be tapped, to be confirmed on a real phone (alternative: pan / zoom the camera to the lit squares); the button row can overlap the roll button at 844x390. Online with a real two-page room was not re-run for this unit. Details and code pointers: `docs/design/u2-progress.md`. Animations for new steps, trap / ward markers on squares, shield / mirror / seal on tokens and cards, team colours | L | S5–S9; before B1–B3 (D17) |
| U3 ❌ | ~~Phone layout (`mobile.js`) for the skill bar and team rows~~ **Dropped 2026-12-24 by D18** (phones and portrait are not supported; UI-G blocks them) | M | U1; before B1–B3 (D17) |
| U4 ✅ | **Dead-code cleanup after D18 (DONE and merged 2026-12-25 in 62b6ea7, approved by Fable 5.2 for the owner; details and the list of what stayed in `docs/design/u2-progress.md`, "U4").** Original scope: Remove what only served phones / portrait: `mobile.js` and its `<script>` line, `#mobile-block` (the old "xoay ngang" overlay), `html.is-phone` and every rule under it, the portrait / phone `@media` rules, the `.sk-far` buttons, the 36 px touch zone of the skill icons, the compact chips; then delete the cases marked `dropped: portrait not supported` / `dropped: phone not supported` in `tests/mobile_ui.js`, `ui_sandbox.js`, `ui_skills.js`, `ui_overlap.js` (the `for (... of [])` loop in `mobile_ui.js` included) and the "Phone layout" section of DEVELOPMENT.md. Acceptance: pages render the same at 1920x1080 and 1280x800 (`?minscreen=0`), `ui_minscreen` / `ui_skills` / `ui_anim` / `ui_overlap` / `ui_sandbox` / `team_ui` green, build idempotent | S | UI-G |

**Merged 2026-12-24 (evening), approved by Fable 5.2 for the owner; details and open items in `docs/design/u2-progress.md` ("Approval of ENG-1b / UI-E / UI-G / ENG-2 / UI-H / PWA / V5a"):** ENG-1b 098fcbd (locked step only when the skill would fire, once per commit; closes both ENG-1 conditions), UI-E 3e0b2fe (U2-i…U2-m: the ENG-1 fields on screen), UI-G 3c54443 (screen block, D18), ENG-2 060e85b (the roll window at the bus / flight ticket pick), UI-H 88538f8 (recharge countdown chips), PWA 96a5225 (the hub is the one installable app), V5a 7caba4e (Hard picks and uses skills). Next small task proposed: U4.

**Merged 2026-12-24 / 25 (night), approved by Fable 5.2 for the owner; details in `docs/design/u2-progress.md` ("Approval of ENG-4 / ENG-3 / ENG-5 / SMALL-1 / PACE-DOC"):** ENG-4 9210b24 (Miễn Trả Giá becomes Sốt Đất, group 2), ENG-3 9bb746c (Ẩn Thân becomes Tàng Hình), ENG-5 05e6934 (skill 26 Hoãn Nợ: the registry has 26 skills), SMALL-1 a831091 (Đóng Băng hidden, Cướp Đường in group 3; pools 21 Solo / 25 Team), PACE-DOC e2b1483. Open UI work after them: the full UI pass of Sốt Đất, Tàng Hình (`waived` steps) and Hoãn Nợ (pending-debt chip, `payDefer` button), which today only have the minimal animation entries.

**Merged 2026-12-25, approved by Fable 5.2 for the owner (details in `docs/design/u2-progress.md`, "Approval of ENG-5c / V5b / UI-HOT"):** ENG-5c f168f5b (Hoãn Nợ is now an ACTIVE skill that defers every current debt), V5b ea5db43 (Hard rules for the remaining active skills and the ticket pick; the V9 hex6 contention debt was closed afterwards, report section 8), UI-HOT 7137cde (the UI pass of Sốt Đất). Still without a UI pass: Tàng Hình (`waived` steps) and Hoãn Nợ (pending-debt chip, interest / resume / clear steps).

**Merged 2026-12-25 (later), approved by Fable 5.2 for the owner (details in `docs/design/u2-progress.md`, "Approval of ENG-6 / UI-TH / UI-HN"):** ENG-6 b4c3764 (Viện Trợ Đồng Đội also brings aid to its own holder, step `aid` with `dir: 'back'`, §9.17), UI-TH f7ed485 (the UI pass of Tàng Hình; an invisible stop counts no tour visit, §9.15), UI-HN 43b2a9c (the UI pass of Hoãn Nợ). The three redesigned skills now have their UI; the reverse aid has only the corrected toast. FIX-1 (same day, after the independent review `/tmp/reviews/final.md`): Hoãn Nợ is offered in a debt only while the cash does not cover it; ui_sandbox repaired.

**U2 prep: skill sandbox (2026-12-24, owner request: "a simulator part so I can use ALL skills to test the animation").** **Status 2026-12-24: done (commit f1ae498; approved by Fable 5.2 for the owner after its own review of the 134-scenario version: `tycoon-skills/test/sandbox.js` 2582/2582, `tests/ui_sandbox.js` ALL OK 1224, 17 scenarios sampled in Chrome, storage / WebSocket isolation re-checked). Follow-ups, none blocking: the analytics and font requests of the page head still go out in a sandbox session; the hint of `dongsinh/capped` says "the rest becomes debt" while a teammate without property goes bankrupt at once; "Dùng lại" and "Đặt lại" do the same rebuild.** `?sandbox=1` on any of the three pages, or ⚙️ -> "🧪 Thử kỹ năng (sandbox)", opens an
offline bench (`tycoon-skills/sandbox.js`, how it works and how to add a scenario: DEVELOPMENT.md, "Skill sandbox") with one prepared scenario per skill, the real skill bar / target picking / `controller.doSkill`
path, "Kích hoạt tình huống" for passives and marks, speed 0.5x / 1x / 2x, replay of the last steps and a step log. It is the harness U2 is built and reviewed with. Input for U2 (state on 2026-12-24): `animateStep`
has no `case 'skill'` and `stepText` has none either, so a `{ k: 'skill' }` step shows nothing by itself and the `money` it carries is not floated. All 25 skills therefore need an activation animation; the ones whose
use is today only visible through other steps (a token walking / flying) are Đi Đường Tắt (`move`), Hoán Đổi (two flying `move` steps) and Hội Quân (flying `move`); every other skill, and every trigger / effect step
(`effect` and `end` outcomes: hoancot, bequan zen, kimdan, nhatban, mailo, thienhang, phongtoa lock, tauhoa, tietlo, diavong trap, dinhthan frozen, phongan seal end, cuucung ward, tamlinh, dongsinh), has no visible
feedback at all. The three attack / passive / trap models of the owner's mockup (icon flies to the target card + ring + shake + label; icon pops on my card + money floats; icon flies to the square and leaves a
pulsing marker) are the target of U2. Since 2026-12-24 the sandbox has 3 to 8 scenarios per skill (use, blocked / reflected, edge cases, dimmed button with its reason, interactions, and for the durable effects the full "apply, then watch the following turns until it ends" sequence with a "Chạy lượt tiếp theo" button); they are the manual test bed for the status badges of U2.

### Phase B – Skill simulation and balance (stages 2 and 4)

| # | Task | Size | Depends on |
|---|---|---|---|
| B0 ✅ (wired skills only) | **Status 2026-12-24: done (commit 9b5405d) for the wired skills; at that commit all 25 are wired (S5–S9 merged), a skill that is not wired is listed, not failed: `balance/skillsim.js`, `npm run balance:skills`, `tests/balance_skillsim.js` (CI-size), `tests/balance_skillsim_mut.js` (23 engine mutations, 21 caught, 2 explained; not CI). Queued follow-ups: the Lab runner passes `plays(G, s)` per seat (built-in seats of a mixed table use no skill today); ordinary rule money (rent, salary, cards) is not audited; `locked-buy` is only exercised by injection.** Skill simulation with the base bots (Thường, strategic as it is, Lab personalities incl. Random as fuzz player): all-computer games with skills on, Solo and Team, both boards; invariants per game (no refused action, game finishes, bank money balances, limits / durations respected, no double trigger, same seed ⇒ same game) and coverage (each of the 25 skills fires, is blocked and is wasted at least once over N games); regression test that runs in CI-size (a few seconds) | M | S3, S5–S9, L6, T4 |
| B1 ✅ (wired skills only) | **Status 2026-12-24: done (commit d9d0885) for the wired skills (all 25 at that commit; a skill that is not wired is listed, not measured): `balance/skillreport.js`, `balance/skillstats.js`, `npm run balance:skillreport`, `tests/balance_skillreport.js`. It measures only: no tuning conclusion is drawn from its sample numbers (B2 does baselines and candidates). Follow-up 2026-12-24: mixed tables use `plays(G, s)` per seat, so a `builtin` / `default` seat beside a bot uses the built-in skill rules (`Policies.makePlays`, `tests/balance_plays.js`).** Skill and character-ability metrics (metric events, per-skill report, paired lift with the skill disabled), pairs, trios, regression in the Lab | M | L5, L7, S5–S9 |
| P0 / P0b ✅ (documents) | **Status 2026-12-25: the pacing analysis is in the repo (docs-only unit PACE-DOC, approved by Fable 5.2 for the owner; plain copy of new files, no engine or test change):** `docs/design/pacing/` (README, analysis, proposals, decisions Rounds 1-3, `p0-report.md` / `p0b-report.md` with STATUS headers, `tools/` 19 scripts incl. the Round 3 harness fix G10 (c) by damage class, `data/` 7.3 MB incl. the P0b raw hits) and 7 Lab candidates `balance/config/candidates/pace-*.json`. Owner answer to O5 recorded in decisions.md Round 3 (confirmed 2026-12-24): Chặn Lương (`tietlo`) gets NO 15% clamp. Checked at the merge: every `docs/design/pacing/...` path cited from HISTORY.md, this file and skills-engine-integration.md resolves; `node --check` on the 10 `.js` tools and `bash -n` on the 9 `.sh` tools pass; the tools were not re-run | S | L, B1 |
| P1 ✅ | **Status 2026-12-24: done (commit 27f2f9d, with the sandbox reset of 06ca168; approved by Fable 5.2 for the owner after the independent review, verdict approve with fixes, all six findings re-checked as fixed: independent clock per charge instead of the chained one, every return audited by `balance/skillsim.js`, two-charge and out-seat cases pinned by the engine test, limit wording, `tests/lib_recharge.js` on `countUse`. Re-run on the merged tree: `tests/tycoon_skills_recharge.js` 628, the 13 other `tycoon_skills_*` suites, golden, legal (3 boards), team, sim, srv (3 games), `tycoon-skills/test/{skills,texts,sandbox}.js` 1155 / 4677 / 2582, the `balance_*` suites, `tests/balance_skillsim_mut.js` 30 of 32 caught (the 2 missed are the older lockedSeat and mirror mutants), skillsim 600 games seed 4242 with 0 refused and 0 violations, `tests/ui_skills.js` ALL OK; build idempotent. Integration fixes by the approver: the sandbox reset also clears `rc` (the sandbox was merged after this unit branched), `tests/ui_skills.js` spends a use through `countUse`. PROVISIONAL until P0 (pacing): 8 / 4 and control 10 / 5, the class split, passives recharging like actives; the owner's target is a median game of 33 to 35 rounds and P0 decides the final numbers (the review measured mean rounds +0.6 to +1.1 and the square board below the use target: uses per seat 3.43, median 2.07 per active pick). Open, none blocking: `docs/design/pacing/decisions.md` is cited here and in §9.12 but only exists in the P0 worktree until P0 merges; until P2 the tooltip limit is empty (`SKILL_LIMIT` has no `recharge` key) and the sandbox scenario texts still say "một lần mỗi ván" and Hóa Thạch "5%"; `tests/ui_sandbox.js` has 1 failing check of 1224 ("Chạy lượt tiếp theo": the computer played its turn) that fails the same way on caf635e, before this unit.) Skill recharge cadence in the engine and registry** (`per: 'recharge'`, 8 / 4 rounds from round 20, control skills 10 / 5, Hóa Thạch 12%): rule and files in `docs/design/skills-engine-integration.md` §9.12; hex Solo active uses per seat 1.55 -> 4.11. UI half (limit text, cooldown badge, rules hub, picker, `recharge` animation, sandbox counter) is P2. | M | pacing decisions §2b-2c |
| P1b ✅ | **Status 2026-12-24: done (commit 2876fcf; approved by Fable 5.2 for the owner, reviewed by the approver on the diff, no separate review agent for this small unit): Đổi Vận (`thoikhong`) on the recharge kind, 1 charge, 6 rounds / 3 from round 20** (was once per lap; decision pacing §R2.4, replaces the `match` variant of B2 Q2; note at the end of `docs/design/skills-engine-integration.md` §9.12). Checked by the approver: the five re-recorded `tests/balance_plays.js` hashes are exactly the games in which Đổi Vận is used and a charge returns (before / after per game: every game without the skill, and the one game with a single use and no return, keeps its hash); the limit text is the generated recharge sentence, no per-lap wording left in `tycoon-skills/texts.js` or the sandbox; the page tooltip takes its summary from `texts.js`, so no wrong text is shown. Re-run on the merged tree: `tycoon-skills/test/{skills,texts,sandbox}.js` 1159 / 4707 / 2582, `tests/tycoon_skills_recharge.js` 642, `tests/tycoon_skills_{dice,hooks,s5,s6,s7,s8,s9,move,rent,debt,bot,room}.js`, golden, legal, `tests/balance_{validate,plays,skillsim,skillsim_mut,skillreport}.js` (mutants 30 of 32 as before), skillsim 600 games seed 4242 with 0 refused and 0 violations, `tests/ui_skills.js` ALL OK, `tests/ui_sandbox.js` 1224 ok in one run and 1223 + 1 FAIL in the other (the known intermittent check "Chạy lượt tiếp theo: the computer played its turn", a hoathach scenario, also failing on caf635e and ae472fd: flaky, not caused by this unit, cause not found yet); build idempotent. Measured by the developer (4 builtin computers, 1,500 games, seed 31): paired lift hex Solo +11.6 -> +7.0 pp, square Solo +12.5 -> +9.4 pp; not re-measured by the approver. PROVISIONAL until the §R2.4 acceptance run (5 cells, 2,500 paired games, fresh seed) and P6. Open, none blocking: `SKILL_TXT.thoikhong` in `tycoon-hex/index.html` still says "mỗi vòng bàn một lần" (shown only if `texts.js` fails to load) and `SKILL_LIMIT` has no `recharge` label, so the tooltip bracket ends empty as for the other 20 recharging skills (both P2); the sandbox scenario id is still `once-lap` and one test title in `tests/tycoon_skills_dice.js` still says "same lap"; the sandbox sentence carries the numbers 6 / 20 / 3 as plain text (not from the params); the flaky `ui_sandbox` check needs its own fix; `docs/design/pacing/decisions.md` §R2.4 is cited but not in this branch yet (it arrives with the pacing unit). | S | pacing decisions §R2.4 |
| FB1 ✅ (UI text sync closed by U2, ff04148; sandbox flake fixed in 2031ff3) | **Status 2026-12-24: done (commit 02fb946; approved by Fable 5.2 for the owner after the independent review, verdict approve with fixes, where every fix is in a UI file of the U2 unit): owner feedback batch FB1** (`docs/design/b2/decisions.md` §6). Viện Trợ Đồng Đội (`dongsinh`) is a lossy transfer (`passRate` 0.75, `SK.aidAmounts`, skillsim money class `lossy`, mutants `dongsinh-extra` / `dongsinh-lossless`); Tăng Giá Thuê text and test only; "V0" out of `texts.js` with a guard in the texts test; Hóa Vàng in a debt confirmed right in the engine (regression test `tests/tycoon_skills_s5.js` 1f); Phản Đòn unchanged (`cankhon-recharge-10` kept as a candidate, not applied). Approver decisions for the owner: B keep Tăng Giá Thuê single-target, C no Phản Đòn change, D `passRate` 0.75 accepted as PROVISIONAL (re-measure in Q4 with at least 3,000 games per cell). Re-run on the merged tree: the 14 `tycoon_skills_*` suites (debt 2241, rent 741, s5 369, s9 702), golden, legal, team, sim, srv, the 10 `balance_*` suites (skillsim 447), `tests/balance_skillsim_mut.js` 31 of 33 caught (the 2 missed are the older lockedSeat and mirror mutants), `tycoon-skills/test/{skills,texts,icons,sandbox}.js` 1163 / 5035 / 2085 / 2582; build idempotent. **Open, blocking the release, not this merge (skill-text-sync, owned by U2):** the picker hint (`tycoon-hex/index.html` ~5675 and the two generated pages) and the sandbox descriptions (`tycoon-skills/sandbox.js` ~420-424) still say "tối đa 10% vốn" with no loss; the rules hub (`index.html` ~771) still explains "V0"; the sandbox still quotes 5% for Hóa Thạch; the sandbox `debt` scenario of Hóa Vàng refills the charge (needs `keepUses` or a sentence saying so), so the owner's Hóa Vàng report is not closed until U2 merges; a future `case 'skill'` in `moneyDelta` must not assume a transfer sums to 0. **Sandbox test flake (not from this unit, not an engine bug):** `tycoon-skills/test/sandbox.js` failed 1 or 2 checks in 3 of 60 runs on the merged tree, always `cuucung/ward` or `diavong/fires` with primary foe 2 or 3: the computers that play before the aimed foe roll unscripted dice and cards, and one of them takes over or force-sells the square that carries the ward / trap, which ends the effect as the rules say. The fix belongs in the scenario (script or park the other computers, or re-own the square before the aimed walk), i.e. `tycoon-skills/sandbox.js` of U2. `thoikhong/once-lap` did not fail in 150 runs on the merged tree (it failed on base ae472fd, before P1b moved Đổi Vận off the per-lap limit; cause on the base not traced) | S | S9, P1 |
| P5 ✅ (UI sync open: P5-a…P5-d) | **Status 2026-12-24: done (commit a9ed79b; approved by Fable 5.2 for the owner after the independent review `/tmp/reviews/p5.md`, verdict approve with fixes; the fixes M1 / L1 / L2 / L3 were made by the developer before the merge and spot-checked by the approver): trigger redesign of three rare passives** (`docs/design/skills-engine-integration.md` §9.13, `balance/HISTORY.md` 2026-12-24). Lộc Trời (`thienhang`) also pays `startRate` 0.1 of the net salary on every pass of Start (no use spent); Sưu Tầm Sinh Lời (`nhatban`) pays a partial group once (`partialRate` 0.08), the first completion (`rate` 0.2) and later ones (`laterRate` 0.1), `uses` 3 per group, no cooldown; `nguctrung` is named **Cướp Đường** (owner 2026-12-24) and is offered on any double, `uses` 1, `maxExtra` 1, the `jailExit` mark is retired. All rates are PROVISIONAL (Lab-sized, re-measure in Q4; the reviewer's fresh-seed run, 3,000 games, falls inside the stated intervals; hex Team 4 was not re-run independently). At the merge the approver moved the five sandbox scenarios whose old trigger no longer exists (nguctrung `jail-doubles`, `jail-pay`, `between`, `plus-zero`; thienhang `new-lap`) to the new rules, nothing else in the UI files. Tests re-run on the merged tree: `tycoon_skills_*` (p5 149 checks, dice 1221, rent 741, s5 369, all 15 files ok), golden, legal, team, `tycoon-skills/test/*` (sandbox 2579/2579, skills 1165, texts 5170, icons, anim), `balance_skillsim` 451, `balance_validate`, `balance_plays` 33, `tycoon_srv` (tycoon, tycoon-hex), `chk_scripts` on the four pages, `ui_sandbox` 1224 ok; `tycoon2/build.js` idempotent. `balance_skillsim_mut` (36 of 38 caught at the review) was not re-run at the merge. **P5-a to P5-d done 2026-12-24 in 6dd590e (approved by Fable 5.2 for the owner, no independent review; see `docs/design/u2-progress.md`).** They were opened as separate UI tasks (D17, skill-text-sync): **P5-a** player hints of the three skills in `tycoon-hex/index.html` (still the old trigger and numbers) plus rules hub / picker check; **P5-b** `tycoon-skills/anim.js` has no wording of its own for the new `what` values `start`, `partial`, `again` (its test and `ui_sandbox` pass; what the player reads for them was not reviewed); **P5-c** sandbox: the three skill header lines and the nguctrung `second-move` / `bonus-roll` descriptions still tell the old rule (they pass), and richer scenarios are missing (double on the extra roll, third double, Lộc Trời salary alone, Sưu Tầm partial / again / sell and buy back); **P5-d** a new glyph for Cướp Đường in `tycoon-skills/icons.js` (the cell bars no longer say it). | M | P1, FB1; before B2 |
| B2 | Baseline runs (Solo / Team), AI review of abilities (values only) and optional skills (values or effect), candidates, user decisions | M | B1, L8, V5, V9 |
| B3 | Joint tuning: alternate bot weights (V8) and accepted skill / ability candidates, always re-measured on fresh held-out seeds and against more than one bot type (Thường, Khó, personalities) so a skill is not tuned to one bot's habits | M | B2, V8 |

### Phase V – Bot v2 "Khó" / Hard (stronger computer players, no AI at play time; stage 3)

Today's computer (`botAct`) is hand-written rules with fixed thresholds and greedy scoring plus random noise
(reserve `250 + round × 10`, takeover if it completes / breaks a group or costs ≤ 35% of cash, one-step expected
value only for the even/odd card), the same for every character. Bot v2 stays rule-based and cheap enough for the
browser and the server, plugs in through `decide`, and every change must beat the previous bot in Lab runs **and
report the browser numbers of V9** (acceptance criteria follow from the measured data). Bot v2 is not designed around any search-based level: no state-copy API, no
search hooks (see Nightmare in the backlog).

| # | Task | Size | Depends on |
|---|---|---|---|
| V1 ✅ | Lab harness for bots: mixed tables (new vs current), paired seeds, win-rate lift with CI, game length, bankruptcies (`balance/policies.js` registry of named policies with weights specs, per-seat policies in `simulate.js`, `balance/bots.js` / `npm run balance:bots`, `tests/balance_bots.js`; strategic vs built-in over 1000 paired games, 4 players: hex +3.3 pp [+0.7, +5.9], square +6.2 pp [+3.2, +9.1]) | S | L4, L5, L7 |
| V2 ✅ | Board model (`tycoon-bots/board-model.js`): Markov chain of dice, doubles, Côn Đảo, Bến Xe and go-to cards → long-run landing shares and `fromPos(pos, turns)` expected landings over the next turns (`tycoon-bots/test/board-model.js`: agrees with Monte Carlo; real games correlation 0.86 hex / 0.72 square) | M | — |
| V3 ✅ | Strategic policy (`tycoon-bots/strategic.js`, tests `tycoon-bots/test/strategic.js` and `liquidity.js`). Done and measured with `balance:bots` (one strategic seat vs the built-in computer, 8000 paired games per board, seed 1, lift of that seat): income-based buy / build / tour / takeover and picks with the board model, plus debt (loan or mortgage first, then sell / auction the square whose income I miss least) and repaying loans / redeeming mortgages: **hex 4p +3.8 pp [+2.8, +4.8], square 4p +4.7 pp [+3.7, +5.7], hex 6p +4.2 pp [+3.3, +5.1]**; before the money decisions +3.7 [+2.7, +4.7], +4.5 [+3.5, +5.5], +4.1 [+3.1, +5.0], so the money decisions add +0.1 to +0.2 pp (not significant, paired difference of the seat's wins [-0.1, +0.5]; debts happen about 1.7 times per seat and game and the built-in rules are already close). Measured and kept **off**: Côn Đảo (`jail`: pay / card / wait by expected rent, tax and the value of a free turn) lowers the seat's bankruptcies by 1.5-3 pp but not its wins (hex 6p -0.5 pp [-1.1, +0.2]; always paying, like the built-in computer, is as good as anything); the cash reserve (see the weights). **Auctions:** the bid cap `decide.bidMax` (value of the square to me = cost + income + group completion, never above cash minus a reserve) exists and is tested, but an auction is not a turn, so `decide` never sees it and the controller bids for every computer seat with `botAucMax`; wiring it needs a one-line hook in `createController` (`aucMax[v] = o.bidMax(G, v, A) ?? botAucMax(...)`), i.e. a change to `tycoon-hex/engine.js` + `node tycoon2/build.js`, which was out of scope. Measured on a scratch copy of the engines with that hook (6600 games per board): +0.06 pp [-0.13, +0.25] hex, -0.02 pp [-0.23, +0.20] square: bots only auction a landmark in debt (about 0.2 auctions per game), so there is nothing to gain; adopt the hook only together with human-started auctions. Not done: monopoly race (block a foe one step from a win, push own near-wins), end-of-game mode. The cash reserve turned out to hurt and is off by default Base version finished 2026-12-23; the open item (monopoly race, end-of-game mode) is V3b, the auction cap is not wired and jail is off until re-measured with skills (V8). | L | V2, L3 |
| V3b | Monopoly race (block a foe one step from a win, push own near-wins) and end-of-game mode when few rounds are left; measured with `balance:bots` on the game with skills (was item 4 of V3) | M | V3, B0 |
| V4 | Character-aware play (Hacker, Kiến Trúc Sư, Thần Bài, Phú Bà, Phi Công, …) and Team Mode cooperation (support a teammate in danger, no group competition with the teammate) | M | V3, T3, B0 |
| V5 🟡 | Skill use by expected value with one-step lookahead (cheap: no copies of the game, no search). **Status 2026-12-24: V5a done and merged**: Hard picks `Đổi Vận` + `Thu Phí Qua Đường` (`pickSkills`), EV rules for Đổi Vận, Thần Xúc Xắc, Cướp Đường, Hóa Vàng, Đóng Băng, Phong Tỏa, Chặn Lương, Tăng Giá Thuê, Khóa Kỹ Năng, Trộm Thẻ, Hoán Đổi and the trap, the built-in rules for the rest; tests `tycoon-bots/test/skills.js`; numbers in `docs/design/v5-progress.md`; bot notes in `skills-engine-integration.md`. **V5b done 2026-12-25 and merged**: EV rules for Phản Đòn, Khiên Đồng Đội, Sốt Đất (new semantics, §9.14), Đi Đường Tắt, Hội Quân, Hoán Đổi (refined), the trap (passing foes) and the bus / flight ticket pick (destination by value, roll-window skills first), the Team pick documented (`skillPicksTeam`; the personal pair beat 5 pairs with a team skill) and `pickSkills` guarded against hidden skills; weight `v5b: false` = the V5a bot; tests `tycoon-bots/test/skills_v5b.js`; numbers in `docs/design/v5-progress.md`. **Remaining**: Ẩn Thân / Tàng Hình and Hoãn Nợ stay on the built-in fallback until their redesigns are merged (then their EV rules), Đóng Băng keeps its V5a rule (hidden), weight tuning of the new thresholds is V8, Hard Team lift of V5b is not visible yet at the default picks (+0.3 pp [-2.0, +2.5] against V5a), **V9 debt closed 2026-12-25**: hex6 under contention with skills on, Hard V5a + V5b (before V5c), 200 games: Worker identical to sync 200/200, main-thread blocking p95 1.0 ms, 21 timeouts of 34,132 decisions (fallbacks), 0 refused (`v9-benchmark-report.md` section 8) **V5c 2026-12-25 (merged 2026-12-25): Hard throws by power** (`{ t: 'roll', power }`, the best of the 11 aims by expected landing value; weight `power`, Lab policy `powerAim` off by default, `balance/powerlift.js`): power is worth +28.4 pp [+23.7, +32.9] hex Solo, +34.9 [+30.2, +39.3] square Solo, +19.5 [+15.0, +23.9] hex Team 4 to a Hard seat vs 3 built-in (800 paired games each; baseline for 'Điều Khiển'); roll decision p50 4.0 ms / p95 5.0 ms hex; numbers in `docs/design/v5-progress.md`. | M | V3, S5–S9, B0 | **V5f (merged 2026-12-25, approved by Opus standing in for Fable)**: a policy table marks its Hard seats, so Điều Khiển is used in the campaign (0% -> 90-97% of holders), and Khóa Kỹ Năng gets a reachable value (`sealGain`, 0% -> 92-98%); the higher weights are neutral on hex and possibly negative on square (-2.25 pp, p 0.056): V8. **V5e (2026-12-25, owner order; merged 2026-12-25, approved by Opus standing in for Fable)**: EV rules for Tàng Hình (aimed landing with / without the cloak, takeover loss and bust counted), Hoãn Nợ (debt step: liquidation cost saved x chance the cash comes in time; turn window: interest saved; `payDefer` early) and Điều Khiển (the foe that gains most by aiming, only foes that aim: Hard / human, legal list only); weight `v5e: false` = V5d; Lab: neutral for the win rate (all CIs include 0, 600 paired games per cell), details and use rates in `v5-progress.md`; `bequan` and `dieukhien` leave the campaign's bot-limited list. **V5d (2026-12-25, owner order)**: Hard no longer holds the fixed pair; it draws 2 skills at random like a normal computer (seeded engine stream, no hidden skill, team skills only in Team Mode, no identical pair on two Hard seats via the seat flag `skillsDistinct`); the Lab can still force a pair with the weight `skillPicks` (see `v5-progress.md`).
| V7 ✅ | Difficulty setting in "Ván mới" and the lobby: Thường (today's computer) / Khó (Bot v2, `G.botHard`); no easier level; server and offline; Khó also plays seats taken over for absent players | M | V3 |
| V8 | Weight tuning by batch simulation on the game with skills (local search over the bot's weights, results reviewed like balance candidates; re-checks the jail weight, which is off today) | M | V1, V3b, V4, V5, V9 |
| V9 ✅ | **Status 2026-12-24: done (V9 complete, approved by Fable 5.2 for the owner): PASS normal; contention PARTIAL (200 games hex4/square4, hex6 not measured, owner-waived); skills-ON check: PASS (100 games each on hex4, square4 and hex6 in Chrome, normal load: Worker identical to sync 100/100 on all three, 0 worker errors, 0 fallbacks / timeouts, 0 refused, all 21 Solo skills seen; a control with a Worker without skills.js shows 132 errors). C1 (group A 01c39a8, `plays` 79a268b, skills-ON run), C2 (tooling committed) and C3 (report corrected) are met. Debt (hex6 contention, >= 200 games): measured 2026-12-25 with Hard V5a + V5b, see `v9-benchmark-report.md` section 8; repeat at the next Hard change (V8). Report: `docs/design/v9-benchmark-report.md` §7.** Browser benchmark and Web Worker for Hard. (1) Hard runs in a **Web Worker** by default in the browser (the server runs it in Node as today). Today `decide(G, s, legal)` is synchronous, so the worker needs an async decision path in the controller; design it here, small, before more Hard features land (an engine change that needs approval). (2) Benchmark, in Node as a proxy and in Chrome via Playwright, at normal CPU and with CPU slowdown 4× and 6×: **decision latency p50 / p95 / p99** (worker round trip included), CPU time per game, memory, **timeouts** and **decision quality** (paired win-rate lift of the throttled / timed-out Hard against unthrottled Hard, and the share of decisions that fell back to the built-in computer). (3) **p95 ≤ 16 ms is a target for blocking the main thread** (what the page itself spends on a decision: message passing and applying the move), not a hard limit on total decision latency, which is allowed to be longer inside the worker. (4) **No acceptance criteria are fixed now**: they are proposed to the owner only after the real numbers exist; until then every Hard change (V3b, V4, V5, V8) reports its V9 numbers next to its win-rate lift | S–M | V3 |

Order (D16): stage 3, after skills are finished and simulated with the base bots (B0). Estimate: V3b + V4 + V5 + V9 ≈ 10–15 h, V8 ≈ 4–6 h. V1, V2, V3, V7 and V9 are done.

Order of work (D16): Skill Engine (S1–S3, S5–S9) → simulate with base bots (L6, T4, B0) → UI (U0–U3, D17: play first, in parallel with the Skill Engine once S3 allows) → Bot v2 Hard (V3b, V4, V5, V9, V8) → Balance Lab on bot and skills together (L8, B1, B2, B3). Nightmare is last in the backlog.

## 12. Tests

- Team Mode with 4 / 6 / 8 players; ally / foe on every card and character; rent / takeover between
  teammates; team elimination and wins.
- Skill picking: exactly 2, no duplicates, Team skills only in Team Mode, toggle off = classic game.
- For each skill:
  - trigger conditions;
  - limits (per match, per lap);
  - durations;
  - targets (never a teammate);
  - order of resolution (§6).
- Rent charged exactly once per landing with any mix of tickets, multipliers, traps and wards.
- Money check per action: cash changes match the declared steps.
- Seeded chances (traps 35%) checked over many runs.
- Server: forged or repeated `skill` messages, wrong window, wrong seat, used-up skill.
- Lab: same seed ⇒ same game; default config ⇒ same behaviour as today.
