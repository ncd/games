# Design: integrating the Skill Engine into the Tycoon rules (roadmap S2, task "S2-A")

- Status: **approved by the owner on 2026-12-23** (decision record in §8 and §9; S2-B to S2-G and S3 are implemented, S2-H onward follow §6). The text of §0–§7 is the original S2-A proposal and keeps its wording; where it differs from §9.1, §9.1 wins.
- Created: 2026-12-23. Base: branch `feat/balance-lab`, S1 = `e192858` + hardening `1c490bb`.
- Inputs read in full: `docs/design/team-skills.md` (§2–§11), `docs/design/skill-names-vi.md`, `DEVELOPMENT.md`, `tycoon-skills/skills.js` + its test,
  `tycoon-hex/engine.js` (1580 lines), `tycoon2/build.js`, `tycoon2/maps.js`, `engines/_tycoon_room.js`, `engines/tycoon*.js`, `balance/runner.js`,
  `balance/simulate.js` (engine hash, `loadEngine`), `balance/rng.js`, `tests/tycoon_{legal,team,rng,sim,srv,balance}.js`, `tycoon-bots/strategic.js`,
  and the relevant parts of `tycoon-hex/index.html` (script tags, `animateStep`, `moneyDelta`, `validState`, `act`).
- Conventions: `E:n` = `tycoon-hex/engine.js` line n (the generated `tycoon2/engine.js` is the same file +1 line); `K.x` = `TycoonSkills.x`
  (`tycoon-skills/skills.js`); "S" = the skill state `G.skills`; "P" = `G.pl[s]`.
- Not verified (said once here): behaviour of the pages in a real browser (only code was read, `tests/mobile_ui.js` / `team_ui.js` need Chrome and were
  not run), `tests/tycoon_srv.js` (spawns a server, not run). The "12 ambiguities of the S1 report" are not in the repo; section 4.1 maps them from the
  list in the task and from the comments in `skills.js`. During the investigation the prototype-key hardening of S1 (`byId` without prototype, `metricEvent` checks `REGISTRY.byId`) was committed by someone else as `1c490bb`; the design assumes S1 = `1c490bb`.
- Tests run at the start (all pass, read-only): `node tycoon-skills/test/skills.js` (797 checks), `tests/tycoon_rng.js`, `tests/tycoon_legal.js` (6.2 s),
  `tests/tycoon_team.js`, `tests/tycoon_balance.js`. Baseline speed: about 1.2 ms per 4-player hex game, 0.9 ms square (warm, `runGame`).

## 0. Summary of the proposal

1. **Shape.** `tycoon-hex/engine.js` stays the only place that mutates the game. Skills are *off by default*: no `G.skills`, no new key on `G` or `G.pl[s]`,
   no new random draw, no new step. Every hook starts with one cheap guard (`const S = G.skills; if (!S) …`).
2. **Rules vs mechanism.** All numbers live in the registry (`K.REGISTRY.byId[id].params`). `skills.js` also owns the pure *formulas and decisions*
   (amount to refund, who may trigger, what blocks what); the engine only (a) calls them at fixed hook sites, (b) moves money / tokens / cards and
   (c) writes steps. Section 3.
3. **Loading.** The engine soft-requires the module (`typeof TycoonSkills !== 'undefined' ? TycoonSkills : require('../tycoon-skills/skills.js')`, the same
   relative path from `tycoon-hex/`, `tycoon2/`, `tycoon/`). One `<script src="../tycoon-skills/skills.js">` line in `tycoon-hex/index.html`; `build.js`
   copies it unchanged. `balance/simulate.js` adds the file to the engine hash. Overrides ride on `withBalance` / `forMap` as one reserved key `skills`.
4. **Protocol.** One new waiting step `G.step = 'dice'` (plus `G.roll`), two new intent shapes (`{t:'skill', …}`, `{t:'go'}`), one new step kind `{k:'skill', …}`
   that carries the money / metric of every skill effect. A game without skills never produces any of them, and the UI cannot switch skills on before U0,
   so cached old pages cannot meet them.
5. **Sequencing.** S2 is split into seven small, individually revertible milestones (S2-B … S2-H, section 6). S2-B changes **zero behaviour** and first
   records a *golden trace* (steps + full `G` + random draws per stream) from the unmodified engine; every later milestone must keep it identical.
6. **Findings the owner should know** (details in section 4 and 8): the design leaves open what happens to a trap / ward when the property changes hands or its
   owner goes bankrupt; whether a blocked Di Hình still costs the roll; whether a target that already carries a mark is a valid target; the base of the Cửu Chuyển
   refund on a loan; rounding (S1's `share` rounds to 1, the engine rounds money to 10); `partyJump` (Dân Chơi) uses `moveBy` with `how: 'fly'`, so the path
   scan must key on `how`, not on the function; Định Thân must be checked **before** the bus / flight / jail block of `nextTurn` to keep the ticket (the §6.1 text
   lists it after); bots would **stall** on an unknown `G.step` (`botAct` has no default), so the new step needs a bot case in the very first milestone that
   introduces it.

## 1. Hook inventory

### 1.1 What the engine looks like today (verified)

| Fact | Where |
|---|---|
| One roll = one commit: `doRoll` builds `steps = [dice, bonus?, free/stay/triple/boost/reverse…, move, …]`, then `finish()` | E:662–695 |
| Step kind `dice` (`{k:'dice', s, d, dbl, par}`) is emitted once per roll; the Lab counts it as a turn (`balance/runner.js` `turns++`) | E:674, runner.js:27 |
| `P.laps++` and salary only in `moveBy`; no other writer | E:705 |
| `G.round++` only in `nextTurn` | E:1402 |
| `P.out = true` only in `liquidate` | E:954 |
| `P.jail = 0` in 5 places (doubles in jail, served time, Đại Xá event, fee, card) | E:680, 1431, 1451, 1465, 1470 |
| Owner of a square is written in: `hack` 838, `swapTheirs` 1158–1159, `doBuy` 1214, `doBuyTour` 1226, `doTakeover` 1233, `doAucEnd` 1313, `resetProp` 1062 (called from `liquidate` 950, `insure` 975, `forceSell` 1167, `doSell` 1279, `loanDue` 1378, `foreclose` 992, `doAucEnd` 1317) | see column |
| `moveBy` callers: `doRoll` 680 / 691, `moveTo` 811 (← `applyCard` 1020, `partyJump` 1083 with `how:'fly'`, bus pick 1110). `flyTo` (jump, no `moveBy`) callers: 1116, 1122 | |
| Cash is mutated directly (without `charge`) in: `magnet` 745, `scoop` 753, `lawyerBlock` 760, `taxIn` 768, `rob` 787, `premium` 798, `robin` 808, avenger refund 850, `homePay` 905, bday 1040, treat 1050, `loanDue` 1380 | |
| `charge()` only handles rent (via `payRent`) and tax; `doPayDebt` repeats the same three payment lines | E:924–937, 1264–1275 |
| `botAct` has a `switch (G.step)` with **no default**: an unknown step returns `undefined` and the seat never acts again | E:1535–1570 |
| `stepMs` returns 0 for unknown step kinds; the page's `animateStep` default sleeps `stepMs`, `stepText` default is `null`, `moneyDelta` ignores unknown kinds | E:539; index.html:3714, 3827, 2842 |
| The page mirrors cash from steps (`moneyDelta`) and takes the full `G` on every `state` message; `validState` only checks known fields | index.html:2842, 4878 |
| The server broadcasts the whole `G` (minus `deck`, `cid`) after each commit; `extraIntents` is an existing extension point | `_tycoon_room.js` 53–60, 235 |
| `runGame`'s `hash` covers the commit steps and `JSON.stringify(G.pl)` only. **No frozen golden hash exists anywhere**: the tests compare the engine with itself | runner.js:43, grep of tests |
| Bot names come from `BOT_NAMES`, shuffled with `Math.random` at module load, so `G.seats[].name` differs between processes (a cross-process golden must strip it; verified: same seed, two processes, digest differs only through the names) | E:39 |

### 1.2 Hook sites in `tycoon-hex/engine.js`

"Slot" = position in the §6 order of resolution (1 turn start, 2 roll window, 3 dice, 4 path, 5 landing / rent, 6 after a payment, 7 ownership, 8 cannot pay, 9 end of turn).
"S1 helper" = what the hook calls. "New" = what has to be added. IDs (H1 …) are used in the matrix of 1.3 and in section 6.

| ID | Site (current code) | Exists today | To add (only when `G.skills`) | Slot | S1 helpers |
|---|---|---|---|---|---|
| H1 | `freshGame` E:544–568 | builds `G`, `G.mode`, chars, cash | `opts.skills` → `G.skills = K.newState(REG, { mode, v0: startCapital(G), picks (length NS, null for empty seats), round: 1 })`, `G.skillsOn = true`; picks from `seats[s].skills` (validated) else random from a new RNG stream `'skillpick'` (bots / missing) | setup | `validatePicks`, `pool`, `newState` |
| H2 | `nextTurn` E:1402 (`G.round++`) | round counter, `roundEvent` | `K.tickRound(S, G.round)` right after the increment (before the `maxRound` check); steps for seals that ended | 1 | `tickRound` |
| H3 | `nextTurn` after E:1430, **before** the jail / bus / fly block E:1431–1437 | mortgage foreclosure 1421, loan due 1423, banker 1428, bank event 1430 | `K.tickTurnStart(S, t, { round })`; if `frozen`: push skill step and `nextTurn(steps)` again (recursion exists already at 1425), leaving `P.bus` / `P.fly` / jail counter untouched | 1 | `tickTurnStart` |
| H4 | `legalActions` E:589; new `okSkill`, `doSkill`, `apply` case, `autoAct`/`botAct` | roll / jail / visit / pick / casino / spy / debt / end | `roll` window = `G.step==='roll' && !P.jail`, own turn, no auction, and for a skill that replaces the roll (replaces-roll tag) also `!G.again && G.doubles===0` (first roll only; decided 2026-12-23, see §9.2 row 11; the dice window follows the same row: 10 and 11 every roll, 4 first roll); also open at the **ticket pick** (ENG-2, 2026-12-24: step `pick`, kind `bus` / `fly`, the ticket still held, `!G.again && G.doubles===0`) for every skill that does not replace the roll; `debt` window = `G.step==='debt'`; skill entries `{t:'skill', id, target?, i?, opt?}` listed only when `K.why()==null` and the engine's operand validity holds; at `dice`: `{t:'go'}` + dice skills | 2 | `why`, `canUse`, `spend`, `resolveTargeted`, `placeEffect` |
| H5 | `doRoll` E:662–695 | dice (+Monkey, parity), `P.rolls++`, Monkey bonus, jail branch / triple / Racer / Dancer, `moveBy`, `finish` | split into `throwDice` → (open `dice` step if any dice skill usable: `G.step='dice'`, `G.roll`, commit `[dice]`) → `resolveDice` (everything after the dice, in the same statement order as today). `doGo` / dice skills re-enter `resolveDice`. See 2.2 | 3 | `canUse(window 'dice')`, `spend`, `hookOrder('dice')` |
| H6 | `moveBy` E:698–718, before `P.pos = to` | `to`, `passGo`, salary, passing effects, `police`, `rob`, `land` | if `how !== 'fly'`: build the path (squares passed, stop square excluded); `K.scanTraps` (rng tag `'skill'`) may cut `n` / `to` / `passGo`; toll of Landmarks passed before the cut; `G.again = false` when a trap fired | 4 | `scanTraps`, `trapAt`, `hookOrder('path')` |
| H7 | `moveBy` E:705 (`P.laps++`, salary) | MC / Tết / Phượng multipliers, `r10` | `K.tickLap(S, s, P.laps)` right after `laps++`; if a `salaryCut` mark: `cut = share(salary, cutRate, 10)`, mover keeps `salary − cut`, `by` gets `cut`; the `move` step's `salary` is the net amount the mover received | 4 | `tickLap`, `consumeMark('salaryCut')` |
| H8 | new `jumpTo(s, i, steps)` next to `flyTo` E:720 | `flyTo` (Phi Công, `flyAny`) | Di Hình swap and Tâm Hữu: set `pos`, push `move` with `how:'fly', fly:true, plane:false`, then `land()`; never calls `moveBy`, so `police` / `rob` / passing effects / path scan do not run | 2 | – |
| H9 | `land` E:813–900 | offers, hack, rent, takeover offer, tours, tax, start upgrade | **lock** (Phong Tỏa): no `visit` offer for buy 821–824, upgrade 828–829, tour 865, takeover offer 852, start upgrade pick 895, hack 837; `hack` also stops on lock **before** `shielded()` so the owner's card shield is not wasted | 5 | `isLocked` |
| H10 | `pickOptsOf` E:487 (`upgrade` 491, `upgradeFree` 502) | options of picks | return `[]` for the locked seat (the card then says `nothing`) | 5 | `isLocked` |
| H11 | `doBuy` 1207, `doBuyTour` 1221, `doTakeover` 1229 | validation | defence in depth: refuse when locked (never reachable if H9 is correct; `legalActions` must agree) | 5 | `isLocked` |
| H12 | `rentFor` E:355 and `payRent` E:908–922 | discounts (Cô Tiên, Du Khách), Lãng Tử, Thần Bài, Phượng, tickets | ward on the square (`K.wardAt` with `owner === props[i].owner`): `rentFor` skips payer discounts; `payRent` ignores Lãng Tử (still draws its random number) and does not use / spend tickets; Tẩu Hỏa ×`x` with `r10` after Phượng and before the ticket test, mark consumed only when rent is actually charged (not for a free ticket, a Lãng Tử free pass, or 0 rent) | 5 | `wardAt`, `hasMark` / `consumeMark('rentUp')` |
| H13 | `charge()` E:926–932 (success branch) and `doPayDebt` E:1268–1274 | pay, `taxIn` cut, `pay` step | one shared `afterPay(v, to, amt, kind, steps, i)`: after the `pay` step → Cửu Chuyển refund (payer), Tâm Linh share (receiver's teammate, rent only) | 6 | `paymentHooks`, `canUse`, `spend`, `share`, `record` |
| H14 | direct takes: `rob` 782, `robin` 803, `premium` 792, `magnet` 740, `lawyerBlock` 757, avenger refund 850, bday 1038, treat 1048, `loanDue` 1380 | move cash, one step each | (a) **zen** check: `K.isProtected(S, v)` and `isFoe` → amount 0, step skipped; (b) `afterPay(v, …, kind 'take' / 'card' / 'interest')` for the payer; `treat` is one aggregated payment per card, `loanDue` uses the interest part only | 6 | `isProtected`, `paymentHooks` |
| H15 | `applyCard` pot E:1022–1026 and `cardFn` bday E:1034–1044 | cash gains | `cardGain(s, amt, steps)`: Thiên Hàng +50 % once per lap (after the card's own step) | 6 | `canUse`, `spend`, `share` |
| H16 | before `checkMonopoly` in `finish` E:1068–1071 and in `doAucEnd` E:1315 | monopoly check | `ownershipScan(steps)`: for each seat with Nhất Bản, each colour group fully owned and not yet paid → bank pays, then the existing monopoly check. A **scan** (not per-write hooks) so every owner write of 1.1 is covered, including the other party of a swap and the auction buyer | 7 | `canUse(…, { group })`, `spend`, `share` |
| H17 | `charge()` E:933–936 (shortfall) | `debt` step, instant `liquidate` test | before the `debt` step: Đồng Sinh (teammate transfers), then Hoán Cốt (mark `fullSale`, use spent, `record`), then recompute `P.cash >= amt`; the instant-bankruptcy test uses the full-sale value | 8 | `hookOrder('debt')`, `canUse`, `spend`, `addMark('fullSale')` |
| H18 | `sellValue` E:301 / `liquid` E:374 | `invested / 2`, owner = `G.props[i].owner` | `sellValue(G, i)` keeps its signature (the page calls it with 2 arguments, index.html:4406) and reads the owner's `fullSale` mark → `invested × sellRate`; covers `doSell` 1278, `liquidate` 948, `insure` 973, `loanDue` 1376, `liquid` 374. The mark exists only during the owner's own debt, so `forceSell` 1166 is unaffected | 8 | `hasMark('fullSale')`, `params.sellRate` |
| H19 | `doPayDebt` 1264, `liquidate` end 954, `insure` end 982, `loanDue` end 1380–1381 | | clear `fullSale` (`removeMarks`) | 8 | `removeMarks` |
| H20 | `loanDue` E:1369–1382 | loop selling the cheapest property | Đồng Sinh + Hoán Cốt before the loop when `P.cash < amt`; refund on the interest part (`amt − principal`) | 8 | as H17 |
| H21 | `liquidate` E:954 (`P.out = true`) | bankruptcy | drop traps / wards owned by `s` (properties were reset), keep the metric stats; `S.pl[s]` stays | 8 | new `clearSeat` (S1 follow-up) |
| H22 | the 5 `P.jail = 0` sites (H-list 1.1) | | `leftJail(s)` helper: places a `jailExit` mark (max 1) consumed by the first dice move (Ngục Trung) | 3 | new mark (S1 follow-up) |
| H23 | `resetProp` E:1060, `hack` 838, `swapTheirs` 1158, `doTakeover` 1233, `doAucEnd` 1313 | owner writes | `dropSquareEffects(i)`: delete the trap / ward on `i` when its owner is no longer the property's owner (needs the owner's decision, Q4) | 7 | new helper (S1 follow-up) |
| H24 | `settle` E:1097, `drive` 1480, `botAct` 1532, `autoAct` 1523 | | `'dice'` in the "still waiting" list of `settle`; **`botAct` case `'dice'` → continue without a skill (`go`)**; a default branch that logs / ends the turn instead of stalling | 9 | – |
| H25 | `stepMs` E:518, `apply` E:1509, exports E:1579, controller exports 1574 | | `skill` / `frozen` durations; `case 'skill'`, `case 'go'`; export `SKILLS` (registry in use), `skillsOn`, new helpers; append to the export list (build anchor `return { BALANCE, ` stays) | – | – |

### 1.3 Matrix: the 25 skills × hooks

"S2" = what the S2 milestones deliver (mechanism, exercised with S1 helpers and test-injected marks); "S5–S9" = what the skill's own roadmap task still adds
(its activation applier, its formula in `skills.js`, its unit tests, metric `value`). Activation = intent `{t:'skill', id, …}` through H4 unless "passive".

| # | id | Kind / window | Hook sites (this document) | §6 slot | S1 helpers used | S2 delivers | Left for S5–S9 |
|---|---|---|---|---|---|---|---|
| 1 | `hoancot` | passive, debt | H17, H18, H19, H20 | 8.2 | `canUse`, `spend`, `addMark/removeMarks('fullSale')`, `params.sellRate` | order Đồng Sinh → Hoán Cốt → `debt`; `sellValue` reads the mark; clearing sites | trigger text, metric value (extra money from the sales), tests |
| 2 | `bequan` | active, roll, self (since ENG-3: moves as usual, not a replace-the-roll skill; see §9.15) | H4 (`doSkill`), H3 (expiry), H14 (zen checks), `nextTurn` | 1, 2 | `spend`, `placeEffect('bequan')`, `isProtected`, `tickTurnStart` | zen consumption at the 6 loss sites; turn ends with no move | applier, tests |
| 3 | `kimdan` | passive, payments | H13, H14, H20 | 6 | `paymentHooks`, `canUse`, `spend`, `share`, `record` | `afterPay` plumbing and every payment kind routed through it | refund formula, 2 uses, minimum, tests |
| 4 | `nguctrung` | passive + choice, dice | H22 (jailExit), H5 (dice step), H4 | 3.4 | `canUse`, `spend` (only for `opt > 0`), new `jailExit` mark | dice step with `{t:'skill', id:'nguctrung', opt:0..3}` as the last stage | text, metric, tests |
| 5 | `nhatban` | passive, owner | H16, H23 | 7 | `canUse(…, { group })`, `spend`, `share` | `ownershipScan` at every monopoly check | group payout, tests |
| 6 | `mailo` | passive, path | H6 | 4.3 | `canUse`, `params.tollRate/maxPerMove`, `paymentHooks('toll')` for the payer | path with Landmarks passed before a cut; never for `how:'fly'`; toll = `rentBase` × rate, pays what the mover has | selection of "highest", tests |
| 7 | `thienhang` | passive, card gains | H15 | 6 | `canUse` (lap), `spend`, `share` | `cardGain` at the two card sites | tests, O7 measurement |
| 8 | `hoathach` | active, roll or debt | H4 | 2 | `spend`, `share(v0)` | windows `roll` and `debt` | applier |
| 9 | `sucdia` | active, roll, replaces roll | H4, H6 (normal `moveBy`) | 2 | `spend`, params `minSteps/maxSteps` | `moveBy(s, n)` without dice effects, `P.rolls` not incremented | applier |
| 10 | `thoikhong` | active, dice | H5 | 3.2 | `canUse(window 'dice')`, `spend` | reroll stage of the dice step, 'dice' stream | applier, tests |
| 11 | `thienco` | active, dice | H5 | 3.3 | same, params `delta/minMove` | ±1 stage | applier |
| 12 | `dihinh` | active, roll, replaces roll, `attack.single` | H4, H8 (`jumpTo`), `resolveTargeted` | 2 | `resolveTargeted`, `placeEffect` n/a | `jumpTo`, validity (target active, not jailed, `pos !== ISLAND_POS`, different square), blocked → roll still replaced | applier |
| 13 | `phongtoa` | active, roll, `attack.single` | H4, H3 (expiry), H9, H10, H11 | 1, 5 | `placeEffect('phongtoa')`, `isLocked`, `tickTurnStart` | every purchase / upgrade / takeover / hack gate | applier |
| 14 | `dieuthu` | active, roll, `attack.single` | H4, hold writes | 2 | `resolveTargeted`, `randomCard`, `params.parityCap/takeCount/reflectCount` | none beyond the generic path | whole applier incl. reflection |
| 15 | `tauhoa` | active, roll, `debuff.rent` | H4, H12 | 5.6 | `placeEffect('tauhoa')`, `consumeMark('rentUp')` | rent pipeline position and consumption rule | applier |
| 16 | `tietlo` | active, roll, `attack.single` | H4, H7 | 4.4 | `placeEffect('tietlo')`, `consumeMark('salaryCut')` | split at the salary site | applier |
| 17 | `diavong` | active, roll, square, `trap` | H4, H6, H7 (expiry), H21, H23 | 4.1–4.2 | `placeEffect('diavong')`, `scanTraps`, `tickLap` | scan with seeded `'skill'` stream, cut, doubles chain ends, cleanup | applier (square validity) |
| 18 | `dinhthan` | active, roll, `attack.single` | H4, H3 | 1 | `placeEffect('dinhthan')`, `tickTurnStart` | frozen turn skipped, ticket kept | applier |
| 19 | `phongan` | active, roll, `attack.single` | H4, H2, H7 | 1 | `placeEffect('phongan')`, `isSealed` (inside `why`), `tickRound`, `tickLap` | seal sync with `G.round`, expiry steps | applier |
| 20 | `cankhon` | active, roll, self | H4 | 2.3 | `placeEffect('cankhon')`, `resolveTargeted` | mirror consumption in the generic path | applier |
| 21 | `cuucung` | active, roll, square, `rent.mod` | H4, H12, H7 (expiry), H23 | 5 | `placeEffect('cuucung')`, `wardAt`, `tickLap` | ward in `rentFor` / `payRent` | applier |
| 22 | `tamlinh` | passive team | H13 (rent only) | 6 | `paymentHooks`, `canUse`, `share` | new `mateOf(G, s)` helper | share formula |
| 23 | `songlong` | active, roll, team | H4 | 2.4 | `placeEffect('songlong')`, `resolveTargeted` shield step | shield consumption in the generic path | applier (teammate out → user only) |
| 24 | `dongsinh` | passive team | H17, H20 | 8.1 | `canUse`, `spend`, `params.capV0`, `params.passRate` | order before Hoán Cốt | transfer formula |
| 25 | `tamhuu` | active, roll, replaces roll, ally | H4, H8 | 2 | `resolveTargeted` (ally: no mirror / shield) | `jumpTo` mate's square | applier |

### 1.4 Follow-ups needed in `tycoon-skills/skills.js` (small, no rule change)

Status (S2-B step 2): S1-a to S1-f are **implemented** in `tycoon-skills/skills.js` with tests (S1-c as `removeSquareEffect` / `clearSeat`, which the engine calls from S2-F / S2-G, not before; S1-e: readers and ticks no longer throw for a seat without state, writers still do; S1-f: documented, `usesLeft` still throws without `{ group }`). S1-g (`K.calc`) is not done.

| # | Gap found while reading the engine | Proposal |
|---|---|---|
| S1-a | `share(base, rate)` rounds to 1; the engine rounds money to 10 (`r10`, E:105) and a 5 % share of 130 would be `$7` | `share(base, rate, unit = 1)`; the engine always passes `10` (Q2). Backward compatible |
| S1-b | No mark for "left Côn Đảo, first move pending" (Ngục Trung) | add mark `jailExit` (`max: 1`) to `MARKS` |
| S1-c | No way to remove a trap / ward (ownership change, bankruptcy) | `removeSquareEffect(S, square)` and `clearSeat(S, seat)` |
| S1-d | `placeEffect('songlong', { by, on })` with `on` missing / equal to `by` (teammate out) throws or gives two shields to `by` | accept `on: null` → only `by` gets a shield |
| S1-e | `isLocked`, `isProtected`, `hasMark`, `tickTurnStart`, `tickLap`, `addMark` throw for a seat without state (`newState` only creates `pl` for `picks.length` seats) | engine always passes `picks` of length `NS` (null for empty seats); document in `newState` |
| S1-f | `usesLeft` / `canUse` for `nhatban` throws without `{ group }` | document: `legalActions` must never call it without a group (it is passive, so it is never listed) |
| S1-g | Pure calculators for formulas are missing (refund, share, toll, group bonus, transfer, salary split, rent ×) | add `K.calc` (one pure function per formula, params + rounding unit) as each skill is implemented in S5–S9; S2 only needs `share` |

## 2. Execution flows

### 2.1 Skill activation (intent → validation → resolution → steps)

```mermaid
flowchart TD
  A["intent {t:'skill', id, target?, i?, opt?, seq} (human: room) or action from decide / botAct (computer)"] --> B{"room: play, own turn, no auction, seq == G.seq?"}
  B -- "no" --> X["ignored: no commit, G.seq unchanged, no state touched"]
  B -- "yes" --> C["ctl.doSkill(s, intent)  (same code offline and online)"]
  C --> D{"engine gate: G.skills present, id is a registry id, window open, K.why(...) == null"}
  D -- "no (sealed, limit, not picked, wrong window, once-per-turn)" --> X
  D -- "yes" --> E{"definition.target"}
  E -- "foe / ally" --> F["engine validity of the operands: seat active, K.isFoe or teammate, skill conditions (not jailed, pos != ISLAND_POS, different square, holds a card, mark not already on target, ...)"]
  E -- "square" --> G["square is the user's property, no trap / ward there yet"]
  E -- "none (self, dice, sucdia range)" --> H["opt in range, mark not already on the user"]
  F -- "bad" --> X
  G -- "bad" --> X
  H -- "bad" --> X
  F -- "ok" --> I["K.resolveTargeted: user not sealed -> target valid -> spend -> mirror -> shield -> apply (by -> on)"]
  G -- "ok" --> J["K.spend + K.placeEffect (trap / ward)"]
  H -- "ok" --> J
  I --> K1["engine applies by -> on: placeEffect / jumpTo / card transfer / lock ...; placeEffect false => record 'wasted'"]
  J --> L["steps: {k:'skill', id, s, kind, value, ...payload}; K.record then K.drainEvents so G.skills.events stays empty"]
  K1 --> L
  L --> M{"replaces the roll (2, 9, 12, 25)?"}
  M -- "yes" --> N["Bế Quan: nextTurn. Súc Địa: moveBy. Di Hình / Tâm Hữu: jumpTo + land. Blocked / reflected Di Hình: nothing moves, the roll is still spent and G.again = false"]
  M -- "no" --> O["commit {type:'turn'} and stay in the same G.step (roll / dice / debt)"]
  N --> P["finish: ownershipScan, partyJump, checkMonopoly, settle / nextTurn"]
```

Rules of this flow: (1) a refused intent must leave **no trace** (no state change, no `seq` change): the existing tests detect acceptance by `g.seq !== seq`
(`tests/tycoon_legal.js` `accepted()`), and `legalActions` must list exactly what passes the gate. Therefore the engine pre-checks with `K.why` and its own
operand checks and only then calls `resolveTargeted`; the "blocked: seal" and "blocked: invalid" branches of S1 are defence in depth and never fire on a legal path.
(2) the room checks `seq` (anti-replay of a skill the player already used); the controller does not, so computer decisions through `apply` need no `seq`.

### 2.2 Dice step, movement and path scan

```mermaid
flowchart TD
  R0["doRoll(s, par, power)  (step roll or jail)"] --> R1["throwDice: rollPair + Monkey chance + parity loop (as today), parity card spent, G.dice = d, P.rolls++"]
  R1 --> R2{"skills on and a dice skill usable? (Thời Không not in jail, Thiên Cơ and Ngục Trung only if a move happens)"}
  R2 -- "no (always when skills are off)" --> R5
  R2 -- "yes" --> R3["G.step = 'dice', G.roll = {d, par, power, jail, stage}; commit [dice]"]
  R3 --> R4["client / computer: {t:'skill', id:'thoikhong'} -> reroll with the same power, no parity card (stage 1);  {t:'skill', id:'thienco', opt:+1|-1} (stage 2, min move 1);  {t:'skill', id:'nguctrung', opt:0..3} (stage 3, last);  {t:'go'} -> continue.  Stages only go forward (10 -> 11 -> 4). When nothing usable is left the step resolves by itself"]
  R4 --> R5["resolveDice (same order as today): Monkey bonus on the FINAL dice, jail branch or doubles++ / triple -> island, Racer x2, Dancer reverse (decided now)"]
  R5 --> M0["moveBy(s, n, steps, how)"]
  M0 --> M1{"how == 'fly' (Dân Chơi) or n == 0?"}
  M1 -- "yes" --> M5
  M1 -- "no: path = squares passed, stop square excluded, in the direction of n" --> M2["K.scanTraps(S, REG, path, s, () => RNG.random('skill'), isFoe): first trap that fires cuts the move there (n, to, passGo recomputed), trap removed, G.again = false"]
  M2 --> M3["Mãi Lộ: Landmarks passed BEFORE the cut (trap square excluded), foes of the mover with an unsealed Mãi Lộ, highest rentBase first, one toll per move; mover pays min(cash, toll), never debt; afterPay(kind 'toll')"]
  M3 --> M5["if passGo: P.laps++, K.tickLap, salary (MC / Tết / Phượng), Tiệt Lộ split, then the existing passing effects (Pháp Sư, Hiệp Đạo, Người Bảo Hiểm, Nhà Sưu Tầm, Phi Công ticket), police(from, n_cut), robber, land()"]
  M5 --> L0["land(): lock gates, ward in rent, existing switch; ownership scan and monopoly in finish()"]
```

Order facts: the `dice` step is a *waiting state*, the existing step kind `{k:'dice'}` is the animation record; the continuation never emits a second `{k:'dice'}`
(otherwise the Lab's `turns` metric and `gameLog` "Vòng … lượt của" would double count). A reroll is announced as `{k:'skill', id:'thoikhong', d:[a,b], dbl}`.
`G.doubles++`, the triple-doubles test, the Monkey `$50` and `P.danced` all move *into* `resolveDice`, which is where they already sit relative to each other.

### 2.3 Rent pipeline and payment hooks

```mermaid
flowchart TD
  P0["land() on a foe's city / tour: scoop (Nhà Báo), hack (Hacker: not when locked, before the owner's shield), then payRent"] --> P1["1 rentBase (property, events, Phú Bà)"]
  P1 --> P2["2 payer discounts Cô Tiên / Du Khách  -- skipped when a ward of the OWNER is on the square (rentFor)"]
  P2 --> P3["3 Lãng Tử free pass (random drawn anyway)  -- ignored under a ward"]
  P3 --> P4["4 Thần Bài x2"]
  P4 --> P5["5 Phượng Hoàng x2 (r10)"]
  P5 --> P6["6 Tẩu Hỏa: if rentUp mark and amt > 0: amt = r10(amt * x)"]
  P6 --> P7{"7 free ticket (amt >= 100 or > cash) / half ticket -- both skipped and NOT spent under a ward"}
  P7 -- "free ticket used or Lãng Tử free" --> Z["no payment, rentUp mark kept, no payment hooks"]
  P7 -- "rent charged" --> P8["consume rentUp mark (metric value = extra rent), charge(s, owner, amt, 'rent')"]
  P8 --> Q{"cash >= amt?"}
  Q -- "yes" --> Q1["pay step -> afterPay: 6a Cửu Chuyển refund of the payer (forced, >= 10 % V0, 2 per match) -> 6b Tâm Linh share to the OWNER's teammate (rent only) -> nothing else fires on skill money"]
  Q -- "no" --> D0["debt flow (2.6); the final payment in doPayDebt runs the same afterPay"]
  Q1 --> OW["finish(): ownership scan (Nhất Bản) before checkMonopoly"]
```

Direct takes (`rob`, `robin`, `premium`, `magnet`, avenger refund, `lawyerBlock`, bday, treat, loan interest) do not go through `charge`; they call `afterPay` for the
payer after their own step and check **zen** before moving money (a protected foe loses 0: the step is skipped). Anti-loop (§6): `afterPay` of a refund, share, bonus or transfer is never called.

### 2.4 Attack and defence (mirror, shield, seal, invalid target)

```mermaid
flowchart TD
  U["user picks a targeted skill"] --> V1{"1 user sealed?"}
  V1 -- "yes" --> B1["not offered; if forced: blocked 'seal', nothing spent"]
  V1 -- "no" --> V2{"2 target valid? (engine operands + isFoe / mate, in game, not already marked)"}
  V2 -- "no" --> B2["refused, nothing spent"]
  V2 -- "yes" --> SP["USE SPENT from here on"]
  SP --> V3{"3 attack.single and target has a mirror?"}
  V3 -- "yes" --> R1["mirror consumed; effect now goes target -> user (by/on swapped), never reflected again"]
  V3 -- "no" --> V4
  R1 --> V4{"4 (attack.single or debuff.rent) and the seat the effect lands on has a shield?"}
  V4 -- "yes" --> B3["shield consumed, nothing applies; metric: Song Long trigger + skill blocked"]
  V4 -- "no" --> AP["5 apply by -> on: placeEffect (mark wasted if already there: cannot happen when 2 refuses it), or money / card / position"]
  AP --> RL{"replaces the roll?"}
  B3 --> RL
  RL -- "yes" --> T["roll is spent anyway; Di Hình blocked / reflected: nothing moves, turn ends"]
  RL -- "no" --> E["back to the roll window"]
```

Reflected effects per skill (engine, using `out.by` / `out.on`, never `ctx.user` / `ctx.target`): 13 lock, 18 freeze, 19 seal, 16 salaryCut land on the attacker;
14 Diệu Thủ takes `K.randomCard` from the attacker's hold for the target (only among cards the taker can hold); 12 Di Hình does nothing (symmetric swap).
Character defences (Luật Sư fine, city shield card, Thám Tử) are separate systems and stay as they are (§4.6, decision D3).

### 2.5 Effect expiry

| Effect | Placed by | Ends when | Engine hook | S1 helper |
|---|---|---|---|---|
| zen (2, Tàng Hình, ENG-3) | self | the end of the holder's last move turn (`turns` own turns from the use) | `nextTurn` | `SK.endTurn` (safety net: `tickTurnStart`) |
| lock (13) | foe | after the target's next turn (active during it) | H3 | `tickTurnStart`, `isLocked` |
| freeze (18) | foe | consumed at the target's next turn start (turn skipped) | H3 | `tickTurnStart` → `frozen` |
| seal (19) | foe | target passes Start **or** table round reaches `untilRound` (4 rounds), whichever comes first (**decided 2026-12-23**, §9.1) | H7 and H2 | `tickLap`, `tickRound`, `isSealed` |
| rentUp (15) | foe | when that rent is charged | H12 | `consumeMark` |
| salaryCut (16) | foe | when that salary is paid | H7 | `consumeMark` |
| mirror (20), shield (23) | self / team | when used | `resolveTargeted` | `consumeMark` |
| fullSale (1) | automatic | debt paid, bankruptcy, rescue, loan settled | H19 | `removeMarks` |
| jailExit | automatic | first dice move after leaving Côn Đảo | H5 | `consumeMark` |
| trap (17), ward (21) | owner | owner passes Start (`until = laps + params.laps`; **decided 2026-12-23**, §9.1), trap also when it fires; also when the property changes owner or the owner goes bankrupt (Q4); an old entry is never revived when the original placer gets the square back (**decided 2026-12-23**) | H7, H23, H21 | `tickLap`, new removal helpers |
| per-lap use counters | – | `P.laps` changes | H7 | `tickLap` |

```mermaid
flowchart LR
  T0["nextTurn: G.round++ ?"] -->|"new round"| T1["K.tickRound(S, G.round): seals with untilRound reached end"]
  T0 --> T2["existing turn-start effects (mortgage, loan, banker, bank event)"]
  T2 --> T3["K.tickTurnStart(S, t, {round}): turns++, rollSkill=false, freeze -> frozen, lock / zen expiry"]
  T3 -->|"frozen"| T4["skip: nextTurn again (ticket, jail counter untouched)"]
  T3 -->|"not frozen"| T5["existing jail / bus / fly / roll step"]
  M["moveBy passes Start"] --> L1["P.laps++ then K.tickLap: lap counters, seal, this seat's traps / wards"]
```

### 2.6 Debt and bankruptcy

ENG-5c (Hoãn Nợ, skill 26, §9.16): Hoãn Nợ is an ACTIVE skill with no hook: a holder in the `debt` step may activate it (after Viện Trợ / Hoán Cốt have acted) and the debt is deferred (nothing sold or paid); the flowchart below runs later, at the start of the holder's turn where it falls due.

```mermaid
flowchart TD
  C0["charge(s, to, amt) with cash < amt  (also loanDue with cash < loan owed)"] --> C1{"1 Đồng Sinh: s has a teammate with an unsealed Đồng Sinh, use left, cash > 0?"}
  C1 -- "yes" --> C2["teammate pays min(capV0, shortfall, own cash) (r10), step, use spent"]
  C1 -- "no" --> C3
  C2 --> C3{"cash >= amt now?"}
  C3 -- "yes" --> PAY["pay normally (afterPay)"]
  C3 -- "no" --> C4{"2 Hoán Cốt: unsealed, use left (first debt)?"}
  C4 -- "yes" --> C5["use spent, mark fullSale on s: sellValue = invested x sellRate until this debt ends"]
  C4 -- "no" --> C6
  C5 --> C6["3 step 'debt'"]
  C6 --> C7{"liquid(G,s) (full value if marked) + max loan < amt?"}
  C7 -- "yes" --> LQ["liquidate: 4 Người Bảo Hiểm first (insure: rescue sales also at full value) else 5 bankruptcy: properties sold (full value if marked), creditor paid, P.out, traps / wards dropped, marks cleared"]
  C7 -- "no" --> DS["G.step = 'debt', G.debt = {to, amt, why, i}: sell (sellValue), mortgage, borrow, auction, Hóa Thạch (window debt), pay, bankrupt"]
  DS --> PD["doPayDebt: pay -> afterPay -> clear fullSale"]
  DS --> BK["doBankrupt: liquidate -> clear fullSale"]
```

## 3. Single source of truth

### 3.1 Who owns what

| Concern | Owner (only source) | Others may |
|---|---|---|
| Rule numbers (rates, counts, chances, ranges, limits, windows, tags, hooks, prio) | `K.REGISTRY` / `params` (`withSkillParams` for the Lab) | engine and tests read `REG.byId[id].params.x`; **no literal of a skill number in `tycoon-hex/engine.js`** |
| Skill formulas and decisions (amounts, eligibility, what blocks what, order inside one hook) | `skills.js`, pure functions | engine calls them |
| Skill state (uses, marks, seals, traps, wards, stats) | `G.skills` (S1 layout, plain JSON) | engine reads / writes only through S1 helpers |
| Game state (cash, positions, owners, holds, laps, round, mode, teams) | `G` as today | `G.skills` keeps *derived caches* (`round`, `pl[s].laps`, `turns`) updated **only** by `tickRound` / `tickLap` / `tickTurnStart`; an invariant test checks `S.round === G.round` and `S.pl[s].laps === G.pl[s].laps` after every commit |
| V0 | `startCapital(G)` (E:253) at game start, copied once into `S.v0` | – |
| Character abilities | `BALANCE` in the engine (unchanged, D15) | skills never read or write them |
| Money moves, token moves, card moves, steps | engine | S1 never does |
| Duplicated engine constants | `PARITY_MAX` (3) vs `dieuthu.parityCap` (3): the effective cap is `Math.min(PARITY_MAX, parityCap)` so the registry can only lower it; `SELL` factor 0.5 in `sellValue` vs `hoancot.sellRate`: the engine factor is a named constant `SELL_RATE = 0.5` and the registry range minimum stays 0.5 | one place each, documented |

Guard against a hidden second copy: a **parameter-sensitivity test** (section 7): for every registry param a scenario is run with the default and with an
override via `withBalance({ skills: … })`; the observable result must change as computed from the param. A constant hard-coded in the engine fails it.

### 3.2 Loading in browser / Node / server / generated pages

| Context | How `TycoonSkills` arrives |
|---|---|
| `tycoon-hex/index.html` | `<script src="../tycoon-skills/skills.js"></script>` placed with the bot scripts (`tycoon-hex/index.html` lines 723–724), **before** `engine.js` |
| `tycoon2/index.html`, `tycoon/index.html` (generated) | `build.js` replaces only the `engine.js` script tag (`P.rep('engine script', …)`); the bot tags are copied verbatim and `../tycoon-skills/skills.js` resolves identically from `tycoon/`, `tycoon2/`, `tycoon-hex/`. **No `build.js` change.** |
| Node / server (`engines/*.js`, `balance/*`, tests) | engine factory: `const SK = typeof TycoonSkills !== 'undefined' ? TycoonSkills : (typeof require === 'function' ? require('../tycoon-skills/skills.js') : null)` (same pattern as the `crypto` line E:13). The path is valid inside the generated `tycoon2/engine.js` too |
| Web Worker for Hard (V9, later) | the worker script `importScripts` the same file before the engine |
| Missing module | skills-off games never touch `SK`; `freshGame(…, { skills: … })` throws "TycoonSkills not loaded" |
| Server static files | `server.js` serves the whole repo (`STATIC_DIR = __dirname`, no whitelist): the file is reachable; `railway.toml` has no build step, so the regenerated files must be committed (as today) |

Why not dependency injection (`withSkills(K)`): it needs plumbing in the 3 page loaders, 3 rooms, the runner and every test, for no gain; the soft `require` is
what `balance/` and `tycoon-bots/` already do. Why not a second effects module: the appliers need the closure (`G`, `RNG`, `steps`, `charge`, `land`); keep them in
**one contiguous block** of `tycoon-hex/engine.js` (about 500–700 lines when all 25 skills are done) so the diff stays reviewable; `build.js` anchors are not touched.

### 3.3 How the three kinds of override combine

`T = forMap(key, ovr)` / `H.withBalance(ovr)` already call the factory with one object. Proposal: `ovr` may contain **one reserved key `skills`**, shaped exactly
like the candidate-file format of §8 (`{ "<id>": { "params": { … }, "variant": … } }`):

```js
// inside the factory (E:125 today)
const { skills: SKILL_OVR, ...BAL_ONLY } = BAL_OVR || {};
const BAL = …existing validation of BAL_ONLY…            // unknown keys still rejected
const REG = SKILL_OVR ? SK.withSkillParams(SKILL_OVR) : SK.REGISTRY;   // throws on a bad id / key / range, like withBalance
```

- The UMD wrapper (and therefore the `build.js` anchor `umd wrapper`) does not change: it passes `ovr` through unchanged.
- `T.BAL` / `balanceHash` (simulate.js:63) are unchanged for runs without `skills`; the manifest gets `skillsEffective` (registry params) **only** when the run uses skills (same rule as `cfg.policy`: old manifests stay valid).
- `withSkillParams` already validates ranges and `variant`; D15's "no `variant` for a character ability" lives in `balance:validate` (L8) and is untouched.
- The three levels never overlap: `BALANCE` = character abilities; `skills.<id>.params` = optional skills; board shape = `tycoon2/maps.js`.
- The effective registry is exported as `T.SKILLS`; `G` never stores it (not JSON, and the Lab replays from `cfg`).

### 3.4 Default game bit-for-bit identical (skills off, Solo)

Mechanisms: (1) one guard per hook, no work and no allocation when `G.skills` is absent; (2) no new RNG draw: the new streams `'skill'` / `'skillpick'` are only
read inside guarded code; (3) `doRoll` refactor keeps the statement order and one commit per roll when no dice skill is usable; (4) `G` and `G.pl[s]` get no new key
(the Lab hash is `JSON.stringify(G.pl)`); (5) `legalActions`, `apply` and `stepMs` only *add* cases; (6) exports only grow; (7) `botAct` only gains a case.

Proof, not trust: S2-B step 0 records a **golden trace** from the unmodified engine (unchanged since `e192858`) for 3 boards × {solo, team} × several seeds × option sets: for every commit
`sha256([ev.type, ev.steps, G with G.seats[].name removed])`, plus the number of draws per RNG tag (wrap `makeRng`; verified feasible, e.g. hex 4p seed 1: 201 commits,
draws `{setup:7, deck:1, dice:256, proc:19, bot:180}`). The test replays the same seeds and compares the whole trace. The existing `tests/tycoon_rng.js`, `tests/tycoon_balance.js` and
`tests/balance_cli.js` only compare the engine with itself and cannot catch a drift on their own. A second test runs the **same seeds with skills ON and every seat's picks empty**:
the trace must be identical except for the presence of `G.skills` (all hooks inert).

### 3.5 Step / event protocol extension

| Element | Today | Extension | Old clients / tools |
|---|---|---|---|
| `G.step` | `roll, jail, visit, pick, debt, casino, spy, end` | `dice` (only with `G.skills`) plus `G.roll = { d, par, power, jail, stage, adj? }` (`adj` = signed integer, the change of Thiên Cơ; present only after Thiên Cơ was used at this step; accepted 2026-12-23; the whole of `G.roll` is deleted when the roll resolves) | never produced when skills are off; `settle` and `botAct` know it; the page's `validState` (index.html:4878) ignores unknown steps (UI work U1 draws buttons) |
| Intents | 18 in `INTENTS` + `extraIntents` | `{t:'skill', id, target?, i?, opt?, seq}`, `{t:'go'}` through `extraIntents` (S3) or two `case`s in the room | unknown intents are already ignored by the room |
| `apply(s, a)` / `decide` actions | same shapes as the intents | same two shapes, no `seq` | strategic bot returns `null` for steps it does not know → `botAct` plays |
| Step kinds | 100+ kinds | one new kind `{ k:'skill', id, s, outcome: 'use' \| 'effect' \| 'end', … }` (decided 2026-12-23: no metric `kind` / `value` in steps); payload fields: `on`, `i`, `blocked`, `reflected`, `what`, `why`, `by`, `d`, `n`, `card`, and **`money: [[seat, delta], …]`** (so the page's `moneyDelta` needs one line, `case 'skill': return st.money \|\| []`, and the Lab can assert that steps explain every cash change); `holds: [[seat, type, delta]]` for card moves. The metric events of §8 go to the telemetry sink, never into steps or `G` | unknown kinds are harmless in `animateStep` (sleeps `stepMs`), `stepText` (null), `moneyDelta` (nothing), voice / charStats (try / catch or ignore); until U2 the page shows no text and the cash display of the mirror would drift — acceptable because the page cannot start a skills game |
| `{k:'move'}` | `salary`, `how`, `fly`, `plane` | `salary` = net amount received; a cut move has the real `n` / `to`; jumps use `how:'fly', plane:false` | existing animation path |
| Metric events | – | **Decided 2026-12-23 (supersedes Q19 and the earlier "drained into steps" design)**: telemetry is not part of the steps and is not stored in `G`. The engine calls an optional sink installed with `setTelemetry(fn \| null)` (like `setRng`; default none) with `{ id, seat, kind, value }` (S1 `metricEvent`); `G.skills.events` / `stats` are never written by the engine (S1's `record` / `drainEvents` stay for tools). `balance/runner.js` `runGame({ onMetric })` installs the sink for one run. The `skill` step carries only what the UI and a replay need: `{ k: 'skill', id, s, outcome: 'use' \| 'effect' \| 'end', on?, i?, blocked?, reflected?, what?, why?, by?, money? }` | `balance/runner.js` forwards `onMetric`; reports aggregate it (B1) |
| Durations | `stepMs` | `skill` ≈ 900 ms (money / jump variants longer), `frozen` 700, reroll reuses the dice duration | bots wait `animMs(ev) + 850` before acting (E:1485), so a missing entry only makes them faster |
| Online resync | full `G` on every state message, client drops older `seq` | unchanged; `G.skills` and `G.roll` are inside `G` | picks / marks are **public** (the room has one view for everybody; Q12) |
| `seq` | bumped by `commit` | skill messages carry the `seq` the player saw; the room ignores a mismatch (anti-replay, S3) | other intents stay idempotent by step |

#### UI step fields (U2, 2026-12-24; additive, skills off never produces a `skill` step)

Every field below is optional for a consumer: a client that does not know it ignores it (`tycoon-skills/test/anim.js` keeps that true). The skills-off golden trace is untouched. `outcome: 'blocked'` is new: a `skill` step that is neither a use, an effect nor an end.

| Step | New fields | Meaning |
|---|---|---|
| Tàng Hình aura `{ id: 'bequan', outcome: 'effect', what: 'invisible', waived, ... }` (ENG-3; `s` = the invisible seat; no `money`, the saved money goes to telemetry only) | `waived` = what was waived, with its fields: `'rent'` (`i`, `by` = the owner, `amt` = the rent that would have been charged, `ward: true` when a Cửu Cung ward was on the square), `'trap'` (`i`, `by`), `'toll'` (`i`, `by`, `amt`), `'tax'` (`amt`), `'island'` (`why`: `'square'` / `'triple'`), `'takeover'` (`i`, `by`: a takeover that would have been offered), `'card'` (`why: 'square'`: the Cơ Hội square gave no card), `'take'` (`by`, `amt`: the Luật Sư fine), `'lock'` (`by`, `i`, `mode`), `'rentUp'` / `'salaryCut'` (`by`: a mark that did not bite and is kept); the end of the aura is `{ outcome: 'end', what: 'zen', why: 'turn' \| 'bankrupt' }` | UI stamp "VÔ HIỆU" on the token / square for each; the page's `norent` step is also sent with `invisible: true` when the rent was waived. One step per waived thing, in the order it happened; nothing is emitted when nothing was waived. `balance/skillsim.js` audits the shapes (`semantic`) and the immunity (`invisible`). |
| Sốt Đất `{ outcome: 'effect', what: 'hot', on, i }` (Cửu Cung / Sốt Đất, ENG-4; replaces the old `what: 'ward'` step) | `mult` (= 1 + `rentUp`), `gain` (the extra the payer was billed because of the mark, >= 0), `eased: ['free' \| 'half' \| 'charm' \| 'fairy' \| 'tourist', ...]` | a foe stopped on the hot square: `on` = the foe, `s` = the owner, `i` = the square; `eased` = what worked only at `ticketKeep` strength (empty when `ticketKeep` is 1); `gain` is a number (the field `money` stays reserved for the `[[seat, delta]]` cash mirror). Always followed by `{ outcome: 'end', what: 'hot', i, why: 'used' }` |
| Passive that did not fire because its holder is sealed (Khóa Kỹ Năng) `{ k: 'skill', id, s, outcome: 'blocked', what: 'locked', by }` | `s` = the sealed holder, `by` = the seat that sealed it; `on` / `i` / `n` + `g` + `color` where noted | emitted once per would-be trigger, only when the skill would otherwise really fire (picked, right window, **not used up**, amount > 0; the engine asks `SK.why` with `ignoreSeal`, so a seat that is sealed AND used up for the lap says nothing), and **at most once per skill, seat and commit** (per colour group for `nhatban`):  `kimdan` (the refund of a forced payment, `s` = payer), `tamlinh` (`s` = receiver, `on` = the teammate who would be paid), `thienhang` (a card bonus or a salary bonus), `mailo` (`s` = the landmark owner, `i` = the square, `on` = the mover; one step per sealed owner and move, for its Biểu tượng with the highest rentBase; a sealed owner takes none of the `maxPerMove` places, so the seal never changes which unsealed owner is paid), `hoancot` (a debt), `dongsinh` (`s` = the teammate, `on` = the debtor, only when the aid would have been more than 0), `nhatban` (a level reached under the seal: `n`, `g`, `color` = the group; once per group and seal, remembered on the seal mark as `told`, so later scans stay silent). A skill that is not picked, used up or in a wrong window says nothing. No money, no telemetry, no state change, no random draw. |
| Điều Khiển (ENG-7, skill 27; the server throws the target's dice) | `use`: `{ id: 'dieukhien', s: caster, outcome: 'use', on: target, what: 'ctrl', left: params.turns }` (`what` / `left` only when the mark was placed: on `on`, or on the caster when `reflected: true`; absent with `blocked: 'shield'`). `effect`: `{ s: controlled seat, outcome: 'effect', what: 'server-roll', by: caster, left }`, one per throw the server made for him (every throw of a controlled turn, the extra roll after doubles and a jail roll included), written right after the `{ k: 'dice' }` step of that throw; `left` = controlled turns still to cover INCLUDING this one. `end`: `{ s: holder, outcome: 'end', what: 'ctrl', why: 'turn' \| 'bankrupt', by }` when the last controlled turn is over / the holder is out | `left`, `by`, `what` | the mark is public: `fx` entry `{ id: 'ctrl', by, left, armed, thrown }` (`left` = controlled throwing turns still to come, `armed` = it is the holder's own turn and the server throws for him, `thrown` = the server already threw in this turn). A turn without a throw (frozen, Đi Đường Tắt / Hoán Đổi / Hội Quân replace the roll) is not counted. The `power` of a `{ t: 'roll' }` is dropped by the ENGINE (`doRoll`) whatever the client sends, so the room needs no check and no message is refused. Tàng Hình does not stop it (the aura only waives bad things on the road). Telemetry: `use` (caster), `trigger` (caster, per controlled throw), `blocked` (caster, Khiên / Phản Đòn) |
| Đóng Băng `{ outcome: 'effect', what: 'frozen', by }` (Định Thân) | `left` | frozen turns still to come after this one (0 on the last one; a 3-turn freeze reads 2, 1, 0) |
| Lộc Trời `{ outcome: 'effect', what: 'bonus' \| 'start', money }` (Thiên Hàng) | `src: 'card' \| 'start'`, `base`, `bonus`, `from: 'pot' \| 'bday'` (card only) | `base` = the amount the bonus is a share of (the card money, or the net salary), `bonus` = the bank's extra (always equal to `money[0][1]`); `src: 'start'` goes with `what: 'start'`, `src: 'card'` with `what: 'bonus'`; `from` says which card (Quỹ Thuế pot or Sinh nhật). The `money` field still holds the bonus only, so cash mirrors are unchanged. |
| Viện Trợ Đồng Đội `{ outcome: 'effect', what: 'aid', on, money }` (Đồng Sinh, ENG-6) | `dir: 'back'` (additive, only on the reverse aid): `s` is always the skill holder; forward (no `dir`) `s` pays and `on` receives, money `[[s, -pay], [on, +recv]]`; reverse (`dir: 'back'`) the holder `s` RECEIVES and the teammate `on` pays, money `[[on, -pay], [s, +recv]]`. `recv <= floor10(pay x passRate)` in both | clients that ignore `dir` read the money entries correctly; a text that says "`s` pays" is wrong for `dir: 'back'` (UI follow-up) |
| Sưu Tầm Sinh Lời `{ outcome: 'effect', what: 'group' \| 'again' \| 'partial', n, money }` (Nhất Bản) | `g` (= `n`, the index into `GROUPS`), `color` (hex of the group), `gname` (its name on this board) | the colour group of the reward, usable for a name ("nhóm Xanh lá nhạt"); `n` stays as before |

`tests/tycoon_skills_{rent,move,debt,s9,hooks,p5}.js` pin each field; `balance/skillsim.js` (`stepFields`, code `semantic`) audits them in every simulated game and `tests/balance_skillsim.js` injects each fault.

## 4. Interaction analysis

### 4.1 The 12 ambiguities from S1 (mapped from the task list and `skills.js` comments) and the ones found here

Decision state: see [§9](#9-decision-record-and-s1-assumptions); only ambiguity 4 (via Q3) and 8 (via Q2) have an approved decision, the others stay as S1 implemented them until the owner decides.

| # | Topic | Reading in S1 | Problem seen at engine level | Recommendation (no gameplay change) |
|---|---|---|---|---|
| 1 | `prio` | order of skills inside one hook, lower first | for `rent` and `roll` it does not equal the pipeline order of §6.5 / the player's choice; between seats the order is undefined | `prio` only orders *passive reactions to the same event of the same seat* (turn start, payment, debt, dice stages); the rent pipeline is a fixed code order (2.3); activation order is the player's; several seats reacting to one event run in ascending seat order, as `active(G)` loops do today |
| 2 | Thiên Hàng hook point | bucket `payment`, prio 105 | it reacts to money *received* from a card, not to a payment; there is no `charge` involved | engine helper `cardGain` at E:1022 and E:1034 (H15); keep the registry label (renaming breaks S1's `hookOrder` test for no value) and document it as "money moved" |
| 3 | Expiry readings | `zen`: until `turns+1` start; `lock`: active during `turns+1`; `freeze`: consumed at `turns+1` start; seal: `untilRound = round + 3` or lap; trap / ward: `until = laps + 1` (partial lap from placement to the next Start pass) | the first player never gets a `tickTurnStart` for its first turn (the game starts without `nextTurn`, E:566) so its counter is 1 behind; harmless because every mark is relative | **Decided 2026-12-23 (§9.1): keep S1's lap / round expiry**; add the bankruptcy and ownership-change expiry of traps / wards (Q4); call `tickTurnStart` only from `nextTurn`; the seal is also ended by `tickLap`; document that "one lap" is *until the owner's next pass of Start* |
| 4 | Stacking caps | `MARKS[...].max`; second cast returns `false` (wasted) | the use is already spent by `resolveTargeted` before `placeEffect` fails; a legal-looking action that wastes a charge | treat "target already carries this mark" (and "square already has a trap / ward", "mirror already raised") as **invalid target** in the engine's operand check: refused, nothing spent, never listed in `legalActions` (Q3). `wasted` stays for the mirror/shield race and for the Lab |
| 5 | `applied` on reflection | `applied: true` with `blocked:'mirror'`, effect now `by` = target, `on` = user | a caller that reads `applied` as "the original effect landed" would apply it to the wrong seat | **Decided 2026-12-23**: engine reads `(out.by, out.on, out.reflected, out.applied)`; `applied` = a real effect is applied (original or reflected), `reflected` = turned back on the attacker; a reflected Di Hình (tag `symmetric`) has `reflected: true, applied: false` |
| 6 | Mãi Lộ vs Cửu Chuyển | `FORCED_PAYMENTS` has `toll` | §6.6 says skill money moves do not fire hooks, but §5.3 lists the Mãi Lộ toll as a Cửu Chuyển trigger | toll is a forced payment for the **payer** (Cửu Chuyển yes, ≥ 10 % V0 so rare), never rent (no Tâm Linh), and the toll itself does not fire Mãi Lộ again |
| 7 | Random card | `randomCard(hold, rng)` over all cards equally | reflected Diệu Thủ may pick `parity` for a taker who already holds 3 | pass a copy of the hold without types the taker cannot hold (parity at the cap); `rng = () => RNG.random('skill')` |
| 8 | Rounding | `Math.round(base × rate)` | engine money is rounded to 10; 5 % of 130 = 7 breaks the ledger idiom | `share(base, rate, unit)` with `unit = 10`; amounts that round to 0 produce no step (Q2) |
| 9 | `lapUsed` | `{lap, n}` compared with S's own `laps` | only valid if every `P.laps++` calls `tickLap` | single site E:705, plus the invariant test |
| 10 | Structural counts | one trap / ward per square, one mark per target, `maxPerMove` is a param | `maxPerMove > 1` needs a rule for "the highest" | highest `rentBase` first, ties → earliest on the path |
| 11 | Windows | `window` lists only name the step; S1 `why` checks the name | "first roll of the turn", "not in jail", "move exists" are not in S1 | **Decided 2026-12-23** (engine `windowOpen`, not S1): roll window = own turn, step `roll`, not in jail, no auction; a skill that replaces the roll (tag replaces-roll) only before the first roll (`!G.again && G.doubles===0`), every other roll-window skill before any roll of the turn, also the extra roll after doubles; **ticket pick (ENG-2, decided 2026-12-24, owner bug report: no active skill on a Bến Xe / flight-ticket turn): the roll window is also open at the first pick of a turn that starts from a held bus / flight ticket (step `pick`, kind `bus` / `fly`, ticket still held, no double pending, not in Côn Đảo, no auction), for the skills that do NOT replace the roll or the move (never Ẩn Thân, Đi Đường Tắt, Hoán Đổi, Hội Quân); using one leaves step `pick` and the pick pending; a bus stop after doubles and a `flyAny` card are mid-turn picks and stay closed; bots use their skill rules before the pick**; **dice window (changed 2026-12-23, §9.1): Thời Không and Thiên Cơ before EVERY valid roll of the turn, the extra rolls after doubles included; Ngục Trung keeps the first-roll rule (open point)**; dice skills only when a move will happen (not on a non-double jail roll; Thời Không does not need a move); Thời Không never in jail |
| 12 | `lock` / `zen` turn counters | counters count turn *starts* of the seat, frozen and auto turns included | – | fine; invariant test `turns` equals the number of `tickTurnStart` calls |

Found while reading the engine (not in the S1 list; each needs a decision or a clarification, none changes an approved rule):

| # | Topic | Problem | Recommendation |
|---|---|---|---|
| 13 | Trap / ward when the property changes hands or the owner goes bankrupt | the design says "on one of the player's properties" but never what happens afterwards; `until` only ends on the owner's lap | remove it when the property's owner is no longer the one who placed it (Q4); ward and trap also checked against `props[i].owner` when read |
| 14 | Which squares | "properties" | cities and tours (`PROPS`), mortgaged ones allowed (Q5) |
| 15 | Di Hình blocked or reflected | S1: use spent, roll replaced | the turn ends without a move (consistent with `rollSkill`); Tâm Hữu cannot be blocked |
| 16 | Di Hình / Tâm Hữu target "not in Côn Đảo" | after Đại Xá a player is released but still **stands on the island square** (E:1451): a jump there would send the user to jail (`land` → `toIsland`) | validity: `jail === 0 && pos !== ISLAND_POS` (the design's intent) |
| 17 | Định Thân on a jailed / bus / flight target | §6.1 lists "jail / bus / flight" before Định Thân | check the freeze before the bus / fly / jail block; a frozen jailed player does not serve a turn (jail counter unchanged); ticket kept (§7 row) |
| 18 | Cửu Chuyển base on loans | "loan / mortgage interest taken when due" | loan: only the interest part `amt − principal` counts (and the 10 % V0 test applies to it); a mortgage has **no** forced payment (the bank forecloses, E:1421; interest is paid only when the player redeems voluntarily) so there is nothing to hook |
| 19 | Cửu Chuyển on cards | bday: each payer pays 100 (< 10 % V0 of 200 / 300) so never triggers; treat: n payments of `per` | treat is one aggregated payment per card; bday per payer (dead trigger by the O6 minimum, fine) |
| 20 | Cửu Chuyển on rescue / bankruptcy | `insure` pays `own`, bank covers the rest | no refund when the debt ends in `liquidate` / `insure` (the seat is not "paying") |
| 21 | Bế Quan vs Hiệp Đạo / Kiến Trúc Sư | Hiệp Đạo picks the richest foe; the pull moves the token | Hiệp Đạo against a protected target fizzles (no re-target); the pull still moves the token but takes 0 and writes no `pull` money; both keep the §5.3 "money only" rule (O5) |
| 22 | Ngục Trung first move | "first move after leaving" | the `jailExit` mark is consumed by the first **dice** move; a Súc Địa / Di Hình move in between does not consume it (no dice step there); jail exit by doubles: the doubles move is that first move |
| 23 | Tẩu Hỏa vs Lãng Tử | "0 rent or free ticket does not use it up" | a Lãng Tử free pass is the same case: not used up |
| 24 | Tiệt Lộ and `move.salary` | the page shows `st.salary` on Start and in the cash mirror | `salary` = net received; the cut is a `skill` step with `money` (+cut to the caster) |
| 25 | Súc Địa and Tay Đua / Vũ Công counters | "character dice effects do not apply" | `P.rolls` and `P.danced` are not touched by Súc Địa (not a roll); a later real first roll still reverses for Vũ Công |
| 26 | Hacker vs Phong Tỏa | O8 | check the lock after the `HACK_CHANCE` draw and before `shielded()`: same draws, the owner's shield card is not wasted |
| 27 | Missing seat state | `player(S, seat)` throws for a seat that has no `pl` | state created for all `NS` seats |
| 28 | Information | `G.skills` is inside the broadcast `G`; mirrors / shields / picks of all seats are visible | accept (public), see Q12 |

### 4.2 Skills × character abilities (32)

Grouped by the engine site where they touch. "No contact" = the ability never reads or writes anything a skill changes.

| Touch point | Characters | Skills | Interaction and decision |
|---|---|---|---|
| Dice generation / use | Ngộ Không (`monkey`), Tay Đua (`racer`), Vũ Công (`dancer`), Dân Chơi (`partier`) | 4, 9, 10, 11 | Monkey's double chance applies to every `throwDice` incl. the reroll; his `$50` and the triple-doubles exemption use the **final** dice; Racer ×2 and Dancer reverse apply to the adjusted total (Thiên Cơ ±1 and Ngục Trung +k first): (sum ±1 + k) × 2 up to 30 squares — a strong, intended combination (flag for the Lab); Súc Địa gets none of them and does not count as a roll |
| Movement hooks | Cảnh Sát (`police`), Kẻ Cướp (`robber`), Pháp Sư / Hiệp Đạo / Người Bảo Hiểm / Nhà Sưu Tầm (pass Start), Phi Công (`pilot`) | 6, 9, 12, 16, 17, 25 | Súc Địa uses `moveBy`, so all of them fire; Di Hình / Tâm Hữu use `jumpTo` and none fires (as flights); after a trap cut `police` uses the cut `n`, `rob` the stop square, pass-Start effects only if Start was passed before the cut; the pilot's `P.fly` ticket logic is untouched |
| Rent payer side | Cô Tiên, Du Khách, Lãng Tử | 15, 21 | ward ignores them (approved exception 2); Lãng Tử's random number is still drawn so seeded games stay aligned; Tẩu Hỏa ×1.2 applies after them, not consumed when the pass is free |
| Rent owner side | Phú Bà (in `rentBase`), Thần Bài, Phượng Hoàng, Nàng Thơ (festival ×3) | 6, 15, 21, 22 | Mãi Lộ uses `rentBase` (includes Phú Bà, excludes Thần Bài / Phượng); Tâm Linh shares 5 % of the rent actually paid (includes ×2, ×1.2, half ticket); ward keeps owner multipliers |
| Money takers | Kẻ Cướp, Hiệp Đạo, Người Bảo Hiểm (premium), Kiến Trúc Sư (pull), Kẻ Báo Thù (refund), Luật Sư (fine), Thu Ngân | 2, 3 | zen blocks `rob`, `robin`, `premium`, the `magnet` money, the avenger refund and the foe's bday payment (item 21 of 4.1); Thu Ngân's cut only changes who gets the tax, no loss for the payer; Cửu Chuyển refunds the payer of each of them (≥ 10 % V0, 2 per match) |
| Defence | Luật Sư, Thám Tử | 14, 20, 23 | separate systems (D3): Song Long / Càn Khôn never stop a character or a card; Diệu Thủ may take Thám Tử's starting shield cards (approved exception 3) |
| Debt | Người Bảo Hiểm | 1, 24 | order Đồng Sinh → Hoán Cốt → `debt` → insure (rescue sales at 100 % while the mark lasts) → bankruptcy; insurer rescue ends the mark; `insure` gives `INSURE_CASH` after |
| Economy | Siêu MC, Chủ Ngân Hàng, Vua Bếp, Chủ Đất, Ông Trùm, Nhà Đầu Tư, Hacker, Nhà Sưu Tầm | 5, 7, 8, 13, 16 | Tiệt Lộ halves the salary after MC / Tết / Phượng, not Nhà Sưu Tầm's bonus (E:712 stays after the cut); Nhất Bản pays on any ownership change including Nhà Đầu Tư takeovers and Hacker; Chủ Đất / Ông Trùm / Chủ Ngân Hàng: no contact; Phong Tỏa stops Hacker and the Nhà Đầu Tư free level (via the takeover) |
| Cards | Gián Điệp (spy) | 7 | the chosen card goes through `applyCard`, so Thiên Hàng sees it once |
| Journalist | Nhà Báo | – | `news` / `scoop` are bank money to him; no contact |

No contradiction with decision D3 was found: every contact above is either an approved exception or a read of a value (Phú Bà, Thần Bài) the skill's rule says to use.

### 4.3 Skills × Cơ Hội cards

| Card (E:187) | Skills touching it | Note |
|---|---|---|
| free / half ticket | 21 (ignored under a ward, not spent), 14 (stolen), 15 | ticket test uses the ×1.2 amount (design order) |
| shield (card) | 14 (stolen), 13 (Hacker path) | card shield is separate from Song Long |
| jail card | 4 (Ngục Trung via the exit), 14 | `doJailCard` is a jail-exit site |
| Đổi / Ép bán / Phá dỡ / Dịch bệnh / Mất điện | 2 (property damage still applies), 13 (swap acquires, not blocked), 17 / 21 (ownership change dissolves them), 5 (swap may complete a group for either side) | Luật Sư fine path pays `afterPay('take')` |
| `go` cards (tax, festival, bus, start, festCity) | 6, 16, 17 (they use `moveTo` → `moveBy`: tolls, traps, salary split apply), 13 | the tax square charge has `why 'tax'` → Cửu Chuyển |
| `go: island` | – | `toIsland`, no move |
| Vé máy bay (flyAny) | – | `flyTo`, jump |
| Quỹ Thuế, Sinh nhật | 7, 3, 2 | Thiên Hàng on the amount actually received; zen blocks the payers' side |
| Bao cả bàn | 3 | one aggregated payment per card |
| Nâng cấp miễn phí | 13 | no options under a lock → `nothing` |
| Lễ hội miễn phí / festival | – | no contact |

### 4.4 Existing rules × skills

| Rule | Interaction |
|---|---|
| Doubles chain, triple doubles → island | decided in `resolveDice` on the final dice; a trap, Súc Địa, Di Hình, Tâm Hữu, Bế Quan end the chain (`G.again = false`) |
| Jail (rolling for doubles, fee, card, Du Khách, Đại Xá) | no roll-window skill while jailed; five exit sites feed Ngục Trung; Định Thân on a jailed target is invalid (design) but a target jailed *after* the cast keeps the freeze (turn skipped, jail counter unchanged) |
| Bus / flight tickets | the roll window is open at the ticket pick for the skills that do not replace the roll or the move (ENG-2; before: closed on a ticket turn, which made every active skill unusable there); the replacers stay closed; after the pick the turn goes on as usual (the roll window is not reopened on the same turn unless a double gives an extra roll); frozen turn keeps the ticket; `partyJump` is `how:'fly'` and bypasses the path scan |
| Events (Tết ×2, Phượng, crisis …) | Tiệt Lộ after multipliers; `rentBase` already includes event factors for tolls and wards; Đại Xá empties the island but players stay on its square (item 16) |
| Gold square, lift (nhắc ô), festival ×2 / ×3 | all inside `rentBase`; toll and Tâm Linh follow them |
| Mortgage / loan / auction | Mãi Lộ still collects on mortgaged Landmarks; Hoán Cốt applies to sales inside a debt, **not** to auctions (they have their own floor) or to a voluntary mortgage; auction results may complete a group → `ownershipScan` in `doAucEnd`; a loan due is a debt trigger (H20) |
| Gift (`doGift`, Team cap 10 % V0 per lap) | Đồng Sinh and the other skill transfers are **not** gifts: they bypass `giftRoom` and do not count toward the cap (§3.5 "only through skills") |
| `maxLevel` (3 before the first lap) | Phong Tỏa and upgrades unaffected |
| Casino, tax, taxfree event | no contact besides Cửu Chuyển on tax |
| AFK / disconnected seat | a human at `G.step==='dice'` times out like any step (`afk` commit) and the computer continues with `go` |

### 4.5 Solo and Team mode

- All "foe" checks use `isFoe(G, a, b)` (E:251). Targets: `foe` skills never hit a teammate; ally skills (25) need `teamOf` equal and `a !== b`; S1's `resolveTargeted` only checks foe-ness, so the engine passes `valid` for the ally case.
- Team-only skills exist only when `G.mode === 'team'` (S1 `why` → `team-only`). The pool is chosen at game start; a Solo game with forged team picks is rejected by `newState`.
- `mateOf(G, s)`: the other active seat with the same team (teams are pairs); `null` when out. Tâm Linh / Đồng Sinh / Song Long / Tâm Hữu use it; Song Long with a missing teammate shields only the user (S1-d).
- Rent between teammates does not exist (`norent ally`), so Tâm Linh, Cửu Chuyển, Tẩu Hỏa and wards never fire there; a trap never fires against a teammate (`scanTraps(…, isFoe)`).
- Wins: `finish` / `checkMonopoly` / `liquidate` already handle `winTeam`; skills add nothing but Nhất Bản's payment before the check. `teamRanking` uses `netWorth`, not changed by skills.
- V0 uses `startCapital(G)` (money setting ×2 supported, O4).

### 4.6 Computer players

| Component | Behaviour with skills | Needed in S2 |
|---|---|---|
| `botAct` (E:1532) | never uses a skill; **must** answer `G.step === 'dice'` or the seat stalls forever | `case 'dice': return doGo(s)` and a `default` that does the safe action (end turn / pick the first option) instead of returning |
| `autoAct` (E:1523) | `o.decide(G, s, legalActions(G, s))`, `null` → `botAct`, a refused action → `botAct` | none; `legalActions` just gets longer |
| Strategic bot (`tycoon-bots/strategic.js`) | returns `{t:'roll'}` for `roll` (never a skill); `null` for unknown steps (dice) → `botAct`; uses `T.sellValue`, `T.rentFor`, `T.liquid` is **not** used | none required; with Hoán Cốt / ward its money estimates are slightly off (only in skill games), the V5 task adapts |
| Random personality (L6, not built) | picks uniformly among `legalActions` | `tests/tycoon_legal.js`'s inline random-legal player is the fuzz player until L6; the skill actions must all be accepted by `apply` |
| `legalActions` | exactness against `apply` is a tested invariant | skill entries + `go` + window rules (H4) + universe extension in the test |
| Skill use by computers | – | S3 (simple rules: pick 2 at random, use an active when its condition holds), V5 (by expected value) |

### 4.7 Review of §7 of the design document

All 19 rows of §7 are **confirmed** by this design with these refinements: Di Hình / Tâm Hữu "not in Côn Đảo" gets `pos !== ISLAND_POS` (item 16); "Mãi Lộ + jumps"
must key on `how === 'fly'` because Dân Chơi's flight goes through `moveBy` (E:1083); "Hoán Cốt vs instant bankruptcy" is implemented through `sellValue` / `liquid`
(H18); "Định Thân + bus / flight ticket" requires the freeze check before the ticket block (item 17); "Tẩu Hỏa + free ticket / 0 rent" also covers the Lãng Tử pass (item 23);
"Diệu Thủ + full even/odd stack" must also hold in the reflected direction (item 7). Design text to update after approval (doc edits only): §4.3 says `G.pl[s].sk`, S1 and
this design use `G.skills.pl[s]` and `G.skills.traps / wards`; §6.1 order sentence (item 17); §5.3 mortgage interest (item 18).

## 5. Risk and regression register

L = likelihood, I = impact (H / M / L).

| # | Risk | L | I | Mitigation |
|---|---|---|---|---|
| R1 | `doRoll` split changes the default step order, commit count or statement order | M | H | `resolveDice` keeps the exact order of E:674–694; golden trace (3.4) per commit; "skills on, empty picks" trace |
| R2 | A hook draws a random number (or draws in another order) in a skills-off game, shifting `proc` / `dice` streams | L | H | golden trace includes draws per tag; new streams `'skill'`, `'skillpick'` only inside guarded code; ward ignores Lãng Tử but still draws |
| R3 | A new key on `G` / `G.pl[s]` changes the Lab hash or the client's validation | L | M | keys only under `G.skills`, `G.skillsOn`, `G.roll`, all created only with skills; golden compares the whole `G` |
| R4 | Bots stall on `G.step === 'dice'` (no default in `botAct`; strategic returns null) | M | H | `botAct` case + default in S2-D, test "every reachable step has an action for a computer seat" (random-legal and built-in games finish) |
| R5 | Old cached page meets a skills game (unknown step, no buttons, cash mirror drifts) | L now | M | UI cannot switch skills on until U0; add the check to the PWA / cache note; protocol only additive |
| R6 | Cash changes without a step (money invariant broken) → page mirror drifts, Lab bank balance wrong | M | M | every skill money move carries `money: [[seat, delta]]`; fuzz test recomputes cash from steps for each commit |
| R7 | Generated files out of sync (`tycoon2/engine.js`, two index.html) | M | M | run `node tycoon2/build.js` in every milestone; test or CI step `node tycoon2/build.js && git diff --exit-code tycoon2 tycoon` (touches CI → ask, Q20) |
| R8 | Build anchors broken by an edit near them (`header`, `umd wrapper`, `PER / N`, `NS / SEATS`, `SQ`, `SIDES`, `LENS`, `START_CASH`/`GROUP_WIN`/`LANDMARK_WIN`/`GOLD_N` lines, `return { BALANCE, `, `lenHint`) | M | M | do not reformat those lines; the build fails loudly naming the anchor; milestone checklist |
| R9 | Hot-path cost in the Lab (about 1 ms per game) and in the browser | L | L | single property guard; benchmark acceptance ≤ +5 % on 2000 games, skills off |
| R10 | Broadcast / localStorage size grows (event log) | L | L | metric events never enter `G` or the steps (telemetry sink, decided 2026-12-23); `G.skills` stays small |
| R11 | Engine duplicates a skill number (second source of truth) | M | M | review rule + parameter-sensitivity test (3.1) |
| R12 | `S.round` / `laps` / `turns` caches drift from `G` | M | M | single call sites + per-commit invariant test |
| R13 | Trap / ward orphaned after ownership change or bankruptcy | M | M | H21 / H23 + test on every owner-write site |
| R14 | Re-entrancy in `nextTurn` (freeze recursion + `loanDue` bankruptcy recursion + `timeup` return) | L | H | freeze consumes its mark before recursing (cannot loop: ≤ NS), test with all seats frozen, test with a loan due on a frozen seat |
| R15 | Two commits per roll (dice step) confuse timers: `drive` clears and re-arms `driveT` / `afkT` per commit; the AFK commit during a `dice` step | M | M | `botAct` dice case; test AFK at `dice`; `stepMs` for the dice commit stays `THROW_MS + 300` |
| R16 | Forged / repeated skill intents on the server | M | M | window + `K.why` + operand validation in the controller, `seq` in the room, test in `tycoon_srv.js` variant (S3) |
| R17 | `legalActions` vs `apply` mismatch (a listed skill refused, or an accepted one not listed) | M | M | universe extended with every skill shape, exactness check on sampled states (existing mechanism) |
| R18 | Lab: engine hash changes for every run (new source file) so old run dirs cannot be resumed / compared | H | L | by design (like any engine edit); add `tycoon-skills/skills.js` to `engineFiles()` in S2-H so skills edits are visible; document |
| R19 | Strategic bot assumptions (`sellValue`, `rentFor`) differ in skill games | M | L | only skill games; revisit in V5 |
| R20 | Hidden information (mirror, shield, picks visible to all) | M | L | accepted (public) unless the owner decides otherwise (Q12) |
| R21 | S1 module edited while S2 is built (it changed once already during this investigation, `1c490bb`) | M | M | S1 follow-ups (1.4) as one small commit before S2-B; record the golden trace after it |
| R22 | Test run time (`tycoon_legal.js` 6 s) grows with the skill universe | L | L | sample sizes bounded; fuzz in CI size (a few seconds) |
| R23 | Nhất Bản double payment or missed payment through a new owner-write site added later | L | M | scan design + test that enumerates owner-write sites by grepping `.owner =` in the engine (list pinned in the test) |
| R24 | Rounding: amounts that round to 0 produce a step with `value 0` or a negative cash | L | L | skip zero amounts; invariant `cash >= 0` after each commit except `debt` |

## 6. Proposed S2 work breakdown

Rule for all milestones: one commit each (Conventional Commits, English), `node tycoon2/build.js` run, golden trace + the existing tests green, nothing else touched.
S2-A (this document) → owner approval → S2-B …

| Milestone | Content | Files | Testable | Acceptance |
|---|---|---|---|---|
| **S2-B** scaffolding, zero behaviour change (size S–M) | step 0: record the golden trace (before any engine edit) and S1 follow-ups 1.4 (a–f) as a separate small commit; module loading (soft require, `SK`, `REG`, `T.SKILLS`, `withBalance({skills})`); `freshGame(…, { skills })` creating `G.skills` / `G.skillsOn` with random picks from `'skillpick'`; `opts.skills` accepted by the Lab runner through `cfg.opts`; `stepMs` entries; exports; guard helper `sk()`; `<script>` tag in `tycoon-hex/index.html`; `engineFiles` adds `skills.js` | `tycoon-hex/engine.js`, generated `tycoon2/engine.js`, `tycoon2/index.html`, `tycoon/index.html`, `tycoon-hex/index.html` (1 line), `tycoon-skills/skills.js` (+ test), `balance/simulate.js` (engine hash), new `tests/tycoon_golden.js` + `tests/golden/*.json` | golden trace equal; skills-on with empty picks equal; `withBalance({ skills })` validation; `G` JSON round trip; `node tests/chk_scripts.js` | all existing tests + golden identical; no new step, intent, RNG draw; benchmark ≤ +5 % |
| **S2-C** ✅ done 2026-12-23 (not committed yet): lifecycle and activation skeleton (M) | H2, H3, H7 (`tickLap`), H21 / H23 helpers, H9–H11 (lock gates), H14a (zen), `jumpTo` (H8), `mateOf`, `doSkill` / `okSkill` / `windowOpen` / `apply` cases, `legalActions` skill entries, `resolveTargeted` wiring with engine operand validity, `skill` step with `money`, metric drain; appliers only for mark-placing skills (2, 13, 15, 16, 17, 18, 19, 20, 21, 23) so hooks can be tested end to end | `tycoon-hex/engine.js` (+ generated), `tests` (new `tests/tycoon_skills_hooks.js`) | per hook: freeze, lock gates, zen, seal expiry by round and by lap, trap / ward expiry, bankrupt cleanup, refused intent leaves no trace, `legalActions` exactness | marks live exactly as §5.2 says; no state change on refusal |
| **S2-D** ✅ done 2026-12-23 (not committed yet): dice step (M, riskiest hot path) | H5, H22, `throwDice` / `resolveDice` split, `G.step = 'dice'`, `G.roll`, `{t:'go'}`, dice appliers 10 / 11 / 4 (they are the content of the step), `settle` / `botAct` / `drive` cases (H24) | engine (+ generated), tests | reroll / ±1 / +k order, final-dice consequences (Monkey, triple, Racer, Dancer), jail doubles, once-per-lap, sealed seat, bots and AFK pass the step, golden still equal for no-skill rolls | Section 2.2 holds; Lab turns metric unchanged |
| **S2-E** ✅ done 2026-12-23 (commit d3cbd6e): movement and path (M) | H6, H7 (salary split), traps cut, Mãi Lộ path part, `how:'fly'` exemption, Súc Địa through `moveBy`, `G.again` chain end | engine (+ generated), tests | cut distance and recomputed passGo, salary only if Start passed before the cut, `police` with the cut, 35 % over many seeded passes, no trap on the stop square, `partyJump` ignores traps and tolls | Section 2.2 |
| **S3** ✅ done 2026-12-23 (commit d3cbd6e): transport and computer use (M) | `skillsOn` cfg key, lobby `picks` message, `skill` (with `seq`) and `go` intents in `engines/_tycoon_room.js`; `botSkillPick` + `botAct` / `autoAct` / `openDiceStep` | engine (+ generated), room, tests | forged / repeated / stale / wrong-seat / used-up messages leave no trace, computers play skill games to the end with every proposal a legal action, skills off and empty picks equal the golden trace | Section 3.5, 4.6 |
| **S2-F** ✅ done 2026-12-23 (commit d3cbd6e): rent, payments, cards, ownership (M–L) | H12, H13, H14b, H15, H16 (`ownershipScan`), anti-loop | engine (+ generated), tests | pipeline order with every mix of tickets / multipliers / wards, rent charged once, refund / share / bonus never re-trigger, group payout once per group even when lost and won again, every owner-write site | Section 2.3 |
| **S2-G** ✅ done 2026-12-23 (commit 7b0b173): debt and bankruptcy (M) | H17–H21: Đồng Sinh → Hoán Cốt → `debt` → insure → bankruptcy, `sellValue` mark, `loanDue`, clearing sites | engine (+ generated), tests | order matrix (all 2³ combinations of teammate aid / Hoán Cốt / Người Bảo Hiểm), instant bankruptcy test uses full value, mark cleared in all four exits | Section 2.6 |
| **S2-H** integration (M; harness part ✅ 2026-12-23 with B0: `legalActions` universe on sampled states, replay with `opts.skills`, Lab records carry `skills: { picks, stats }`, metrics / report skills table; docs, room smoke and `engineFiles()` remain) | fuzz + invariants, `legalActions` universe, replay with `opts.skills`, runner returns `G.skills.stats`, server room smoke (cfg only, no UI), docs (`DEVELOPMENT.md` test list, team-skills §4.3 / §6.1 text, decision D17), bot defaults | `tests/tycoon_legal.js`, new `tests/tycoon_skills_fuzz.js`, `balance/runner.js`, `DEVELOPMENT.md`, `docs/design/team-skills.md`, optionally `tests/tycoon_srv.js` | section 7 | S2 acceptance below |

Files that will change across S2 and what each needs:

| File | Change | Needs the owner's approval |
|---|---|---|
| `tycoon-hex/engine.js` | all hooks, dice step, new intents / step kinds, exports | **yes** (rules file, public step protocol: new `G.step`, intents, step kind) |
| `tycoon2/engine.js`, `tycoon2/index.html`, `tycoon/index.html` | generated by `node tycoon2/build.js`, never hand-edited | follows the approval above; commit them with the engine |
| `tycoon-hex/index.html` | one `<script>` line; **no UI change** (UI is U0–U3) | yes (page file) |
| `tycoon2/build.js` | none expected (the soft `require` and the reserved `skills` key avoid every anchor) | – |
| `tycoon-skills/skills.js` + test | S1 follow-ups 1.4 | yes (public module API grows: `share` unit, new helpers, new mark) |
| `balance/simulate.js` (engine hash, manifest), `balance/runner.js` (stats) | Lab tooling | yes (Lab compatibility; old runs not resumable, R18) |
| `engines/_tycoon_room.js`, `engines/tycoon*.js` | `skill` / `go` transport, `seq` check, `skillsOn` cfg key | **S3**, not S2 (S2 gives the controller API only) |
| tests, `tests/golden/` | new | no |
| `docs/design/team-skills.md`, `DEVELOPMENT.md` | text updates listed in 4.7 | yes (design document) |
| CI / `railway.toml` / package scripts | build-sync check (Q20) | yes, optional |

## 7. Tests to add and acceptance criteria for S2

### 7.1 Tests

| Test (file) | Content |
|---|---|
| Golden trace (`tests/tycoon_golden.js`, data in `tests/golden/`) | skills off: for 3 boards × {solo, team} × ≥ 6 seeds × option sets (`mortOn/aucOn/loanOn`, events on/off, `cash` modes, 2–6 players, chars including racer / dancer / monkey / insurer / hacker): per commit `sha256([type, steps, G without seat names])` and draws per RNG tag; recorded from the unmodified engine, compared after every milestone. Second run with skills on and empty picks: same trace except `G.skills` |
| Hook unit tests (`tests/tycoon_skills_hooks.js`) | one section per hook ID of 1.2, hand-built `G` via `createController().setG`, marks placed with S1 helpers; covers each row of §6 and each exact edge in 4.1 (items 13–28) |
| Dice step | reroll → ±1 → +k stages and illegal orders, triple-doubles escape by reroll, Monkey `$50` on final dice only, Racer / Dancer on the adjusted total, jail doubles, non-double jail roll opens nothing, `P.rolls` counted once, parity card only on the raw roll, once per lap, sealed seat, AFK at `dice` |
| Path | trap cut / no trap on the stop square / first firing trap / backward move / salary only before the cut / tolls before the cut, one toll per move, mover without cash pays what it has, `how:'fly'` bypass, `police` and `rob` with the cut, Tiệt Lộ split net in `move.salary` |
| Rent / payment | pipeline order with all combinations (ward on/off × Lãng Tử × Thần Bài × Phượng × Tẩu Hỏa × free / half ticket), rent charged exactly once per landing, mark consumption rules, refund and share never re-trigger, minimum 10 % V0, loan interest part only, treat aggregated |
| Ownership | Nhất Bản once per group and match for every owner-write site (buy, takeover, swap for both parties, Hacker, auction, Nhà Đầu Tư), trap / ward dissolved on owner change and bankruptcy |
| Debt | all combinations of {teammate aid, Hoán Cốt, Người Bảo Hiểm, loan due}, instant bankruptcy with full value, mark cleared in `doPayDebt` / `liquidate` / `insure` / `loanDue` |
| Legal actions | `tests/tycoon_legal.js` universe extended with every skill shape; skills-on games with the random-legal player; exact set equality on sampled states; refused intent leaves `JSON.stringify(G)` unchanged |
| Property / fuzz (`tests/tycoon_skills_fuzz.js`) | random-legal seats (mix of seats that always take skills when legal), Solo and Team (4 / 6 / 8 on hex, 4 on square), 3 boards, ≥ 200 seeds in CI size, invariants after **every** commit: no refused action, game finishes, cash recomputed from `money` fields equals real cash, bank money balanced (skill money only from the bank / teammates as specified), `used ≤ limit`, per-lap counters reset, marks within `MARKS.max`, `S.round === G.round`, `S.pl[s].laps === P.laps`, traps / wards only on squares owned by their owner, `G.skills.events` empty, JSON round trip equals, same seed ⇒ same trace |
| Seeded chance | trap 35 % over 4000 seeded passes within ±3 %, random card uniform |
| Parameter sensitivity | each param changed through `withBalance({ skills })` changes the scenario result as computed; unknown skill / key / range rejected through `withBalance` |
| Replay | `simulate --replay` of a run with `opts.skills` matches; same seed different worker count identical |
| Server / online | S3: forged, repeated, wrong-window, wrong-seat, used-up `skill` messages; `seq` mismatch ignored; reconnect gets `G.skills`; offline controller and room produce the same trace for the same seed |
| Build sync | after `node tycoon2/build.js`, generated files unchanged in git (optional CI, Q20); `tests/chk_scripts.js` on the 3 pages |
| Performance | `runGame` hex / square 4p over 2000 games, skills off: ≤ +5 % time vs baseline; skills on: report |

### 7.2 Acceptance criteria for S2 as a whole

1. Golden trace (skills off) identical at every milestone; skills-on-with-empty-picks identical except `G.skills`; all existing tests green (`skills`, `rng`, `legal`, `team`, `balance`, `balance_cli`, `balance_metrics`, `balance_compare`, `balance_bots`, `sim`, `chk_scripts`).
2. Every hook of 1.2 has a unit test; every §6 slot is reachable in a test with the exact order of §6; every edge of 4.1 has a test or an explicit "decided" entry.
3. Skills-on fuzz (Solo + Team, 3 boards, random-legal seats) finishes with every invariant of 7.1 over ≥ 200 seeds per configuration; no stalled seat (built-in and strategic bots included).
4. `legalActions` ⇔ `apply` exactness holds with skills on; a refused intent never changes `G`.
5. No skill number literal in `tycoon-hex/engine.js` (parameter-sensitivity test green); `withBalance({ skills })` works through `balance/simulate.js --balance`.
6. `G` / `G.pl[s]` unchanged in shape when skills are off; no new RNG draw; benchmark within +5 %.
7. Generated files rebuilt and committed; `tycoon-hex/index.html` differs by the one script line; no UI behaviour change; the owner can still not enable skills from any page.
8. Documents updated (4.7) and the S1 follow-ups committed.

## 8. Open questions for the owner (each with a recommendation)

Decision state (2026-12-23, after the S2-C review and the owner answers that followed): **Q1–Q18 and Q20 are all approved** (Q5 with the refinement below; Q17 is DONE), Q19 is superseded by the telemetry decision (§9.1). Nothing in §8 is open any more. Other recommendations of this document that are not listed in §9.1 stay proposals until the owner confirms them separately.

| # | Question | Recommendation | Status |
|---|---|---|---|
| Q1 | Boundary S2 / S3 / S5–S9: should S2 already contain the controller-level `doSkill` and the dice-window appliers (10, 11, 4), leaving to S3 only transport (`seq`, room intents, cfg) and computer use, and to S5–S9 each skill's formula + tests? | Yes. Hooks cannot be tested without activation; the dice step is meaningless without its three skills | **Approved 2026-12-23** |
| Q2 | Rounding of skill money: engine idiom `r10` (via `share(base, rate, 10)`) or S1's round-to-1? | `r10`; amounts that round to 0 do nothing (no step). Small shares (Tâm Linh on a rent of 60 = 3) vanish; accepted | **Approved 2026-12-23** |
| Q3 | A target that already carries the mark (or a square that already has a trap / ward, a raised mirror): invalid target (refused, charge kept) or wasted charge? | Invalid. Never offer an action that burns a once-per-match charge for nothing; the Lab still records `wasted` for races | **Approved 2026-12-23** (changes the S1 contract, see §9) |
| Q4 | Trap / ward when the property changes owner or the owner goes bankrupt: keep or dissolve? | Dissolve when `props[i].owner` is no longer the placer (swap, takeover, forced sale, foreclosure, auction, Hacker, bankruptcy); the skill says "on one of the player's properties" | **Approved 2026-12-23** |
| Q5 | Which squares can carry a trap / ward? | Cities and tours (`PROPS`), mortgaged ones excluded | **Approved 2026-12-23** (mortgaged ones are NOT allowed; what happens to a trap / ward when its property is mortgaged later is open) |
| Q6 | Blocked / reflected Di Hình: does the user still lose the roll? | Yes (turn ends, nothing moves), as S1 already assumes ("the roll is replaced") | **Approved 2026-12-23** |
| Q7 | Định Thân on a target that is in Côn Đảo or holds a bus / flight ticket by the time its turn comes | The mandatory obligations of the turn start (mortgage / loan due, Chủ Ngân Hàng interest, bank event) first, then the freeze; the frozen turn skips movement and all actions; ticket kept; jail counter does not advance | **Approved 2026-12-23** |
| Q8 | Cửu Chuyển base on a loan due: whole payment or interest part? mortgage: no payment exists | Interest part only (`amt − principal`, with the 10 % V0 minimum applied to it); treat = one aggregated payment per card | **Approved 2026-12-23** |
| Q9 | Hiệp Đạo against a Bế Quan holder | Fizzles (no re-target); Kiến Trúc Sư still pulls the token but takes nothing (O5: money only) | **Approved 2026-12-23** |
| Q10 | Ngục Trung when the first move after leaving is Súc Địa / Di Hình | The mark waits for the first move made with the dice after leaving; Súc Địa / Di Hình do not consume it | **Approved 2026-12-23** |
| Q11 | Tẩu Hỏa vs a Lãng Tử free pass | Tẩu Hỏa does not use up the Lãng Tử free pass (same as a free ticket) | **Approved 2026-12-23** |
| Q12 | Are picks, mirrors and shields public in `G` (broadcast to every client)? | Public: one view for everybody, bots and the Lab can use it; revisit only if the UI wants a hidden mirror (needs a per-seat view in the room) | **Approved 2026-12-23** |
| Q13 | Keep the registry hook label `payment` for Thiên Hàng? | Keep the registry hook `payment` (renaming only churns S1's test); the engine hook is `cardGain` | **Approved 2026-12-23** |
| Q14 | `move.salary` = net amount after a Tiệt Lộ cut, cut shown as a `skill` step with `money` | `move.salary` is the net amount after the Tiệt Lộ cut; the amount cut is recorded in its own `skill` step with `money` (keeps the page's cash mirror right) | **Approved 2026-12-23** |
| Q15 | Name of the continue intent at the dice step: `{t:'go'}` | Keep the intent `{t:'go'}`; the waiting `G.step` stays `'dice'` as in §4.5 and the step kind `{k:'dice'}` is a different namespace (two namespaces, no clash) | **Approved 2026-12-23** |
| Q16 | Engine organisation: all appliers in one block of `tycoon-hex/engine.js`, formulas as pure functions in `skills.js` | Appliers centralised in `tycoon-hex/engine.js`, pure formulas in `skills.js` | **Approved 2026-12-23** |
| Q17 | Where is the golden trace recorded? | At the commit that contains the S1 follow-ups of 1.4 and **before** any engine edit (the engine file is not affected by S1 edits; the trace includes the skills hash only when skills are on) | **DONE 2026-12-23**: the golden trace exists, commit `b8a40a7` (`tests/tycoon_golden.js`, `tests/golden/*.json`) |
| Q18 | Add the `skillsOn` room cfg key and picks messages now? | No: kept outside S2-C / S2-D; transport is S3 and the lobby is U0; until then skills are only reachable from tests and the Lab | **Approved 2026-12-23** |
| Q19 | `G.skills.events` stays empty (drained into `skill` steps)? | **Superseded 2026-12-23**: metric events are not in steps and not in `G` at all; they go to an optional telemetry sink (`setTelemetry`) | Superseded (§9.1) |
| Q20 | Add a CI / script check that generated files are in sync (`node tycoon2/build.js && git diff --exit-code …`)? | Yes, as an npm script first (no CI change); CI only if you want it | **Approved 2026-12-23** |

## 9. Decision record and S1 assumptions

### 9.1 Decisions of 2026-12-23

| Q | Decision | Consequence |
|---|---|---|
| Q1 | S2 contains `doSkill` and the dice-window appliers (skills 10, 11, 4); S3 keeps transport (`seq`, room intents, cfg) and computer use | S2-C / S2-D scope |
| Q2 | Skill money is rounded with the engine idiom `r10`, through `share(base, rate, 10)`; an amount that rounds to 0 does nothing (no step) | S1 `share` gets a `unit` argument (S1-a); ambiguity 8 is decided |
| Q3 | A target that already carries a mark of the same kind (a square that already has a trap / ward, a raised mirror) is an **invalid target**: the action is refused and **the use is not spent** | **Changes the S1 contract**: S1 used to spend the use and report a wasted charge (ambiguity 4). `resolveTargeted` / `why` / `canUse` must report the target as invalid before anything is spent; tests and docs of S1 follow |
| Q4 | A trap / ward is dissolved when its property changes owner or the owner goes bankrupt | S1-c helpers (`removeSquareEffect`, `clearSeat`) are needed by S2-F / S2-G |
| Q6 | A blocked or reflected Di Hình still costs the roll and ends the turn | as S1 assumed |
| Q8 | Cửu Chuyển on a due loan refunds the interest part only; a mortgage has no forced payment to hook | S2-G / S5 |
| Q12 | Picks, mirrors and shields are public in `G` | no per-seat view for now |
| Q20 | An npm script checks that generated files are in sync (`node tycoon2/build.js` then `git diff --exit-code …`); no CI change | S2-B or S2-H |

Decided after the S2-C review (2026-12-23):

| # | Decision | Consequence |
|---|---|---|
| Q5 | A trap / ward (rent zone) goes on a city or tour property of its owner and **not** on a mortgaged one | `trapSquareOk` (engine); open: an existing trap / ward when its property is mortgaged later stays and works |
| Q7 | Mandatory obligations of the turn start are processed before the freeze; a frozen turn skips movement and all actions; a ticket is kept; the jail counter does not advance | `nextTurn` order + `skillTurnStart`; pinned by tests |
| Q9 | Hiệp Đạo against a Bế Quan holder fizzles (no re-target); Kiến Trúc Sư's pull still moves the token and takes 0 | `robinFizzles`, `magnet` |
| – | Định Thân target: `jail === 0` | `foeOk` |
| S1 assumption 12 (turn count) | `turns: N` of freeze / lock covers the holder's next N complete turns, counted from the first turn that starts after the placement; never early, late or cut short; passing Start does not touch it; `turns: 1` unchanged | `tycoon-skills/skills.js` (`placeEffect`, `isLocked`, `tickTurnStart`): marks carry `turn` (first) and `last` |
| Zen (Bế Quan) and `turns` | `turns: 1` = §5.2 unchanged (protection ends at the START of the holder's next turn); `turns: N` with N >= 2 = N complete following turns (the first turn that starts after the placement is turn 1), the protection ends at the START of turn N + 1; passing Start and new rounds do not cut it | `placeEffect('bequan')`: mark `turn` = turns + 1 (N = 1) or turns + N + 1 (N >= 2) |
| Orphan trap / ward markers | An entry whose placer no longer owns the square, or whose placer is out, is not an existing effect and does not block the NEW owner from placing one of the same kind on that square. One criterion (`squareEffectLive`, shared by `squareEffectOf`); S1's `why` takes it as optional `ctx.live`; right before the new placement the engine removes the stale entries of that square (`removeSquareEffect`, only when none of them is live). Nothing else is dissolved: the ownership sites stay S2-F, bankruptcy S2-G | engine `doSkill`, `skillWhy`, `squareEffectLive`; S1 `carries` / `why` (ctx.live) |
| Telemetry | Metric events are not gameplay: not in steps, not in `G` | optional sink `setTelemetry(fn \| null)` on the engine, `runGame({ onMetric })`; the engine never calls S1 `record` / `drainEvents`; supersedes Q19; step shape `{ k:'skill', id, s, outcome }` + `on, i, blocked, reflected, what, why, by, money` |
| S1 assumption 5 | `applied` = a real effect is applied (original or reflected); `reflected` only says it was turned back; a reflected Di Hình: `reflected: true, applied: false` | `resolveTargeted`; the registry tag `symmetric` (Di Hình) says its reflection is a no-op (a tag, no new attribute, no new result field) |
| S1 assumption 11 | Windows are checked in the engine: skills that replace the roll (registry tag `replaces-roll`) only before the first roll; every other roll-window skill before any roll of the turn, also the extra roll after doubles; all closed in Côn Đảo / outside the roll step / not own turn / auction. **Changed 2026-12-23 (owner, S2-D): the dice-window skills are no longer one group with the replace-the-roll skills: Thời Không (10) and Thiên Cơ (11) are usable before EVERY valid roll of the turn, the extra roll after doubles (the third roll too) included; Thời Không stays closed in Côn Đảo; their limits (once per lap, per match) still apply across the rolls of one turn. Ngục Trung (4) is not changed: it keeps its first-roll window and its jail conditions (decided 2026-12-23, §9.4)** | engine `windowOpen(G, s, w, id)`: group = registry tag `replaces-roll` for the roll window; `diceWhy` / `windowOpen(…, 'dice', id)` for the dice window |
| Trap / ward revival (owner decision 2026-12-23) | A trap / ward does **not** come back to life when the original placer gets the square back (buy-back, swap back, auction win, …). A trap / ward is dissolved for good when its property changes owner or its placer goes bankrupt (Q4) | **Conforms since S2-F (2026-12-23)**: every owner write (`resetProp` = sale / forced sale / foreclosure / loan sale / insurer sale / auction to the bank / bankruptcy sale, `doBuy`, `doBuyTour`, `doTakeover`, Hacker, both squares of a swap, the auction buyer) calls `dropSquareEffects`, the bankruptcy calls `dropSeatEffects` (why `bankrupt`) before the properties are reset; the entry is deleted, so nothing can revive. `tests/tycoon_skills_rent.js` pins the owner-write sites (R23) and the no-revival cases |
| Trap / ward on a mortgaged property (owner decision 2026-12-23) | A trap / ward already on a property keeps working when that property is mortgaged later (Q5 only forbids placing one on a mortgaged property). Ownership change or bankruptcy still dissolves it for good (previous row) | Conforms: the engine does nothing on a mortgage |
| Trap / ward expiry (owner decision 2026-12-23) | A trap / ward ends when the seat that placed it passes Start (`until = laps + params.laps`; a partial lap from the placement to the next Start pass counts as the lap) | Resolves the trap / ward part of S1 assumption 3; matches what `tickLap` does now, so no code change |
| Phong Ấn expiry (owner decision 2026-12-23) | The seal ends when the sealed seat passes Start or after 3 table rounds, whichever comes first | Resolves the seal part of S1 assumption 3; matches `untilRound = round + 3` plus `tickLap`, which checks the sealed seat. No code change |
| Q10 | Ngục Trung: the mark waits for the first move made with the dice after leaving jail; Súc Địa / Di Hình do not consume it | S2-D (jail exit mark with the dice step) |
| Q11 | Tẩu Hỏa does not use up the Lãng Tử free pass | S2-F / S5 (rent pipeline) |
| Q13 | The registry hook label of Thiên Hàng stays `payment`; the engine hook is `cardGain` | no change in `skills.js`; S2-G / S5 |
| Q14 | `move.salary` = net amount after a Tiệt Lộ cut; the amount cut is a separate `skill` step with `money` | S2-E |
| Q15 | The continue intent at the dice step is `{t:'go'}`; `G.step = 'dice'` and the step kind `{k:'dice'}` are two namespaces | S2-D |
| Q16 | All appliers in one block of `tycoon-hex/engine.js`; pure formulas in `skills.js` | S2-D onward |
| Q17 | DONE: the golden trace exists (commit `b8a40a7`) | nothing left |
| Q18 | `skillsOn` room cfg key and picks messages are outside S2-C / S2-D (transport S3, lobby U0) | nothing in S2 |
| Lock trigger | Each offer that a Phong Tỏa really suppresses emits one `effect` step and one telemetry `trigger` (metric seat = the caster); a seat that could not afford the offer emits nothing | Conforms (`lockBlocks`, S2-C); pinned by tests |
| Step vocabulary | `outcome`: `use` = a skill was activated and its use spent; `effect` = a placed effect took place; `end` = an effect ended. `what` / `why` are stable codes (e.g. `what`: `frozen`, `lock`, `zen`, `seal`, `trap`, `ward`; `why`: `owner`, `bankrupt`, `round`, `lap`, `turn`), never free text | Matches `skillStep`; S2-D / S2-E / S2-F add codes and may not add outcomes or free text. Not re-audited code by code in this step |

| S1 assumption 1 | Roll-window actives have no priority order by skill number | `skills.js` registry data only; no rules code reads `prio` |
| S1 assumption 2 | Thiên Hàng: registry hook `payment`, engine hook `cardGain` (Q13) | S2-F / S2-G |
| S1 assumption 6 | Mãi Lộ tolls count for Cửu Chuyển; they do not fire Chia Lộc (Tâm Linh). Refund, share, bonus, transfer and the Tiệt Lộ split fire no other money hook | S2-E / S2-F (`paymentHooks` already does this) |
| S1 assumption 7 | Reflected Diệu Thủ uses `randomCard`: every card equally likely | S5 / S2-F |
| S1 assumption 9 | `lapUsed` stays `{ lap, n }` | no change |
| S1 assumption 10 | Structural counts are not params: one trap / ward per square, one salary mark per target; Phong Ấn follows the expiry decision | no change |

Nothing in §8 or §9.2 is open any more. The trap / ward revival gap is closed by S2-F (§9.1 revival row). S2-F choices: owner decisions of 2026-12-23: Nhất Bản pays `share(sum of the `base` price of every property of the colour group, rate, 10)` (20 %, rounded r10; a group holds only its cities today, the test pins it); a seat that owns the group while sealed is paid at the first ownership scan after the seal ends; a Người Bảo Hiểm rescue payment and a bankruptcy payment fire no payment hook (`afterPay`). Still provisional (formulas live in the engine until S6 / S7 move them into `skills.js`): Cửu Chuyển `share(amount, refundRate, 10)`, Tâm Linh `share(rent, shareRate, 10)`, Thiên Hàng `share(received, bonusRate, 10)` (Sinh nhật: the total of the card); Bao cả bàn is one aggregated `card` payment; the Cửu Cung metric value is the extra money the ward made the payer pay (discounts, free pass, tickets it cancelled).

### 9.2 The 12 assumptions S1 made (report of the S1 work, recorded here because they were not written anywhere in the repo)

Each reading is what `tycoon-skills/skills.js` implements. A skill's reading is **not** an approved rule unless the status says so.

| # | Topic | What S1 assumed | Alternative reading | Status |
|---|---|---|---|---|
| 1 | `prio` | not defined in §5; derived from the order of §6; roll-window actives ordered by skill number (meaningless for them) | give those actives no order | **Approved 2026-12-23**: roll-window actives have no order by skill number (none at all); the registry still carries `prio` on them (S1 data, nothing outside `skills.js` reads it), cleanup is an S1 follow-up, not done |
| 2 | Hook point of Thiên Hàng (7) | not in §6; put under `payment`, right after Cửu Chuyển | a separate card-gain hook | **Approved 2026-12-23**: the registry hook stays `payment`, the engine hook is `cardGain` (Q13); the hook point (right after Cửu Chuyển) is as S1 put it |
| 3 | Seal, trap and ward expiry | literal §5.19 / §5.17: ends when the owner passes Start (`tickLap`); a seal cast in round r lasts until `G.round` reaches r + 3 (`untilRound`, set in `placeEffect`) | §6.1: ends at the next turn start | **Decided 2026-12-23** (§9.1): trap / ward end when their placer passes Start; the seal ends when the sealed seat passes Start or after 3 table rounds, whichever first. The §6.1 turn-start reading is rejected. The turns-count part for freeze / lock / zen is also decided (§9.1) |
| 4 | Stacking of same-kind placed effects | at most one for freeze, lock, seal, rentUp, salaryCut, mirror and zen; a second cast was "wasted" and the use still spent; shields are unlimited (two teammates casting Song Long give two shields); caps in the `MARKS` table | some effects stack | **Decided by Q3 and implemented (S2-B step 2)**: the second cast is an invalid target (`why` / `canUse` answer `'marked'`, `resolveTargeted` returns `blocked: 'invalid', reason: 'marked'`) and the use is not spent; `placeEffect` keeps returning `false` only for the reflected-onto-a-marked-attacker race. Shield stacking unchanged (open) |
| 5 | `applied` when Càn Khôn reflects | `blocked:'mirror'`, `reflected:true`, `applied:true`, `on` = the attacker; `applied` means "some effect, original or reflected, is to be applied"; with the attacker's shield the result is `blocked:'shield'`, `applied:false`; a reflected Di Hình has `reflected: true, applied: false` | `applied` = original effect landed | **Decided 2026-12-23** (option a, no new result field; tag `symmetric` on Di Hình) |
| 6 | Mãi Lộ toll vs the anti-loop rule | tolls count for Cửu Chuyển (§5.3 is explicit) and do not fire Tâm Linh (not rent); refunds, shares, bonuses, transfers and the Tiệt Lộ split fire nothing | skill money moves never fire any hook, tolls would not count for Cửu Chuyển | **Approved 2026-12-23**: a Mãi Lộ toll counts for Cửu Chuyển and does not fire Chia Lộc (Tâm Linh); refunds, shares, bonuses, transfers and the Tiệt Lộ split fire no other money hook |
| 7 | Reflected Diệu Thủ "one random card" | every card equally likely (`randomCard`) | random type, then a card of it | **Approved 2026-12-23**: `randomCard`, every card equally likely |
| 8 | Rounding of V0 shares and refunds | `Math.round` to 1 (`share()`) | engine idiom `r10` | **Decided by Q2**: `r10`; `share(base, rate, unit = 1)` implemented (S2-B step 2), the engine passes 10 from S2-F |
| 9 | `lapUsed` | `{ lap, n }` so an override with `uses > 1` per lap still works | store the last lap only | **Approved 2026-12-23**: keep `{ lap, n }` |
| 10 | Structural counts | not params: one trap / ward per square, one salary mark per target, Phong Ấn "or next Start pass" | make them params | **Approved 2026-12-23**: not params. One trap / ward per square, one salary mark per target; the Phong Ấn end ("or next Start pass") follows the expiry decision (§9.1) |
| 11 | Windows | "not in jail" and "first roll of the turn" are game-state conditions left to S2; skill 4 is passive with window `dice` (§4.5) | check them in S1 | **Decided 2026-12-23** (option c, engine `windowOpen`): replace-the-roll skills before the first roll only, the other roll-window skills before any roll of the turn; **dice window changed 2026-12-23: Thời Không and Thiên Cơ before every valid roll (§9.1), Ngục Trung unchanged (first roll, open point)** |
| 12 | Lock and zen turns | use the target's or the user's own turn counter (`turns`) advanced by `tickTurnStart`; Phong Tỏa "next turn" = turn + 1 from the cast | table-round based | Turns-count part **decided 2026-12-23** (§9.1: freeze / lock `turns: N` = the next N complete turns; zen: `turns: 1` = until the start of the next turn, N >= 2 = N complete turns); counting in turn starts of the holder (not table rounds) stays as implemented |

Statuses: every row is approved (2026-12-23); the readings above are the approved rules.

### 9.3 What S2-C implemented, checked against the decisions (status 2026-12-23)

Every item below is now decided (§9.1). One item still differs from the decision (trap / ward revival); the others conform. Each is isolated in one named place of `tycoon-hex/engine.js` and pinned by a test whose name says PROVISIONAL or OPEN POINT (`tests/tycoon_skills_hooks.js`); those test names are not renamed yet.

| Item | Where | What the engine does now | Status |
|---|---|---|---|
| Trap / ward on a square that changed hands (Q4 call sites) | `dropSquareEffects` / `dropSeatEffects` are called by every owner write and by the bankruptcy (S2-F); `squareEffectOf` / `squareEffectLive` stay the only reading criterion | an entry is deleted when its property changes owner or its placer goes bankrupt, so a buy-back revives nothing; a hand-made owner write that bypasses the rules still leaves an inactive stale entry, handled as before (inactive, replaced by the new owner's placement, expired by its placer's lap) | Conforms to the 2026-12-23 decision (S2-F). Tests: `tests/tycoon_skills_rent.js`, `tests/tycoon_skills_hooks.js` |
| Trap / ward on a property mortgaged later | nothing | stays and stays active | Decided 2026-12-23: it keeps working. Conforms |
| S1 readings 3 (lap vs turn expiry of seal / trap / ward) | S1 `tickLap`, `tickRound` | **Decided 2026-12-23** (§9.1), implementation already conforms: seal ends at the next Start pass or after `maxRounds` table rounds; trap / ward end at the placer's next Start pass. The sealed seat is the one whose Start pass ends it, as decided | Decided; conforms (§6.1 turn-start reading rejected) |
| Lock trigger | `lockBlocks` | one `effect` step (and one telemetry `trigger`, metric seat = the caster) each time an offer that would have been made is suppressed; a seat that could not afford it records nothing | Decided 2026-12-23. Conforms |
| Step vocabulary | `skillStep` | `outcome` `use` / `effect` / `end`; `what` / `why` fields | Decided 2026-12-23: `use` = activation (the use is spent), `effect` = the effect happens, `end` = the effect ends; `what` / `why` are stable codes, not free text. Conforms. Audit of 2026-12-23 (every `skillStep` call): `what` is one of `trap`, `ward`, `seal`, `zen`, `lock`, `frozen`; `why` is one of `owner`, `bankrupt`, `round`, `lap`, `turn`; both are constants, never built from text. One gap in the protocol text: the lock `effect` step also carries `mode` (`buy`, `upgrade`, `hack`, `takeover`, `tour`, `start`), which §3.5 does not list; reported to the owner, no code change. **Decided 2026-12-23: protocol debt, recorded in `docs/backlog.md` (document `mode` in §3.5 or remove it when the step protocol is touched next: S2-F / S2-H or UI step U2)** |

### 9.4 What S2-D implemented, and what it left open (status 2026-12-23)

Implemented as §2.2 / §3.5 / §9.1 say: `throwPair` + `resolveDice` (the old statement order, on the FINAL dice), `G.step = 'dice'` with `G.roll`, `{ t: 'go' }`, the dice skills 10 / 11 / 4,
`leftJail` at the five `P.jail = 0` sites (Q10: only a move made with the dice consumes the `jailExit` mark), `settle` / `botAct` know the step. The owner approved S2-D on 2026-12-23
with the decisions marked "decided" below. Every row is decided; the test labelled `OPEN POINT: Ngục Trung is not offered on the extra roll` now pins a decided rule and keeps its old label until a test-label cleanup.

| Point | What the engine does now | Status |
|---|---|---|
| `G.roll.adj` | `G.roll = { d, par, power, jail, stage, adj? }`: `adj` is a signed integer, present only after Thiên Cơ was used at the step (so Thiên Cơ followed by Ngục Trung can add up); absent at the throw, after a reroll and for a seat without Thiên Cơ; `G.roll` is deleted when the roll resolves (go, Ngục Trung, last skill used) | **decided 2026-12-23: accepted** (§3.5 updated) |
| Dice window and the extra roll | Thời Không and Thiên Cơ are usable before every valid roll of the turn, the extra rolls after doubles (the third roll too) included; Thời Không stays closed in Côn Đảo; limits (Thời Không once per lap, Thiên Cơ 1 per match) apply across the rolls. A third-roll double can be rerolled away; a rerolled double on the third roll is still the island; `G.doubles` counts the final dice only | **decided 2026-12-23** (replaces the first-roll-only reading; §9.1, §9.2 row 11) |
| Ngục Trung and the extra roll | unchanged: first roll of the turn only (`!G.again && G.doubles === 0`), the jail conditions as implemented (a mark, or a jail roll that is a double). It cannot matter in practice: the `jailExit` mark is consumed by the first dice move, so on an extra roll there is no mark; only a hand-built state shows the difference | **decided 2026-12-23**: Ngục Trung is NOT offered on the extra roll; its mark applies only to the first move made with the dice after leaving Côn Đảo (the test is still labelled `OPEN POINT: Ngục Trung is not offered on the extra roll`; the label is not renamed yet) |
| Seats the built-in computer plays alone | the step does not open for them (no `decide` hook): the roll resolves in the same commit with `go`, no skill is used, and the game stays the skills-off game (golden trace, "same trace except `skillpick` draws"); a human, or a seat with a `decide` hook (Lab personality), stops at the step; an AFK human is passed by the computer with `go` | **decided 2026-12-23** |
| Lock `effect` step field `mode` (S2-C) | the lock `effect` step carries `mode` (`buy`, `upgrade`, `hack`, `takeover`, `tour`, `start`), which §3.5 does not list; not changed by S2-D | **decided 2026-12-23: protocol debt, `docs/backlog.md`** |
| Thiên Cơ operand | `opt` is the direction (`1` / `-1`), the amount is `opt * params.delta`; the floor is `min(total, max(params.minMove, total - delta))` | **decided 2026-12-23**: accepted |
| Ngục Trung `opt: 0` | accepted exactly when the skill is usable (a charge is left); no charge, no step; the mark is consumed | **decided 2026-12-23**: accepted |
| Jail roll with doubles | the window is open in Côn Đảo for Thiên Cơ and Ngục Trung (that roll is a move and the move leaves Côn Đảo); Thời Không is not | **decided 2026-12-23**: accepted. A dice skill window is open only if the seat is really allowed to roll: the dice step exists only after an accepted roll (step `roll` or `jail`), Thiên Cơ and Ngục Trung also need a move to happen (`nomove` otherwise), Thời Không never in Côn Đảo |
| `jailExit` mark | placed only for a seat that picked Ngục Trung; never stacks; stays while the seat is re-jailed | **decided 2026-12-23**: accepted |
| Steps | Thời Không `{ k: 'skill', outcome: 'use', d }`, Thiên Cơ / Ngục Trung `n` = the squares changed / added; payload fields of §3.5 only, no new `what` / `why` code | none |

### 9.5 What S2-G implemented, and the provisional choices (status 2026-12-23)

Implemented as §1.2 H17–H21 and §2.6 say. `debtAid(s, amt, steps)` runs the `debt` hook in `SK.hookOrder` order (Đồng Sinh, then Hoán Cốt, each at most once per debt, stop as soon as `P.cash >= amt`); `charge()` calls it on a shortfall before the `debt` step (so a covered debt is paid normally with `afterPay`), `loanDue()` calls it before the selling loop. `sellValue(G, i)` keeps its signature and pays `invested × sellRate` while the owner carries the `fullSale` mark (`SELL_RATE = 0.5` otherwise, bit-for-bit the old `/ 2`); `liquid` follows, so the instant-bankruptcy test uses the full value. `clearFullSale(s, why, steps)` runs at the four exits: `doPayDebt` (`why: 'paid'`), `liquidate` (`'bankrupt'`, also from `doBankrupt`), `insure` (`'rescue'`), `loanDue` settled (`'loan'`). H21: `dropSeatEffects` was already called by `liquidate` (S2-F); nothing else changed there. Skills off: no code path differs (golden trace identical).

| Point | What the engine does now | Status |
|---|---|---|
| Đồng Sinh amount | lossy since 2026-12-24 (`SK.aidAmounts`): the helper pays up to `share(V0, capV0, 10)` and the debtor gets `floor10(pay x passRate)` (0.75), at most the shortfall; a transfer of 0 spends nothing; the teammate must be in the game and unsealed; the debtor's own seal does not matter | provisional: r10 on the cap (V0 = 3000 gives 300) |
| Hoán Cốt spent | on the first shortfall that Đồng Sinh did not cover, even if nothing is sold (O11); not spent while the debtor is sealed | as the design |
| Loan due | `debtAid` before the loop; the loop sells the cheapest property while short, so a loan that cannot be covered sells every property before `liquidate` (insure then has nothing left to sell; this is the old behaviour) | as the old loop |
| Steps | Đồng Sinh `{ k: 'skill', id: 'dongsinh', s: teammate, outcome: 'effect', what: 'aid', on: debtor, money: [[mate, -x], [debtor, +x]] }`; Hoán Cốt `outcome: 'effect', what: 'fullSale'` and, when the mark goes, `outcome: 'end', what: 'fullSale', why: 'paid' | 'bankrupt' | 'rescue' | 'loan'`; payload fields of §3.5 only | provisional |
| Metrics | Đồng Sinh: one `trigger` with the amount; Hoán Cốt: one `trigger` per debt, emitted when the mark ends, value = the extra money the sales paid over 50 % (0 when nothing was sold) | provisional |
| Anti-loop | Đồng Sinh's transfer, the rescue and bankruptcy payments fire no `afterPay` hook; the rent / tax paid after a covering aid does | as S2-F |
| Test fallout | `tests/tycoon_skills_dice.js` and `tests/tycoon_skills_move.js` used `hoancot` as a pick that acts nowhere; it acts now, so they use `dihinh` (not wired yet) | test change only |


### 9.6 What S5 implemented, and the provisional choices (status 2026-12-23)

Skills 3, 5, 6, 7, 1 and 4 were already complete after S2-D .. S2-G (formulas in the engine, tests in `tests/tycoon_skills_{dice,move,rent,debt}.js`). S5 adds Hóa Thạch Thành Kim (8): `doHoaThach` in the engine, `hoathach` in `SKILLS_WIRED`, windows `roll` (any roll of the turn: it does not replace the roll) and `debt`; the bank pays `share(V0, amountV0, 10)`; one `{ k: 'skill', id: 'hoathach', s, outcome: 'use', money }` step; telemetry `use` with the money; no payment hook fires. Computer rules (`botSkillPick`, block marked S5): in a debt always, at the roll step only under half the starting capital. Tests: `tests/tycoon_skills_s5.js`.

| Point | What the engine does now | Status |
|---|---|---|
| Hóa Thạch in a debt | adds cash only; the debt is unchanged and the seat pays with `{ t: 'pay' }`; no automatic payment | provisional |
| Hóa Thạch and instant liquidation | `charge()` opens no debt step when `liquid + max loan < amt`, so the debt window never exists there and the amount is not counted in `liquid` | provisional |
| Hóa Thạch step shape | one `use` step with `money` (no separate `effect` step, no new `what` code) | provisional |
| Computer rule | see above | provisional (V5 replaces it) |

### 9.7 What S6 implemented, and the provisional choices (status 2026-12-23)

Skills 9, 10 and 11 were already complete after S2-D / S2-E (formulas in the engine, tests in `tests/tycoon_skills_{dice,move}.js`; `tests/tycoon_skills_s6.js` adds a formula table and a regression pin). S6 adds Di Hình Hoán Ảnh (12): `dihinh` in `SKILLS_WIRED`, target validity in `foeOk` (a foe in the game, `jail === 0`, `pos !== ISLAND_POS`, not on the user's square), `doDiHinh` (swap through `jumpTo`, finishes the turn), a computer rule in `botSkillPick` (block marked S6). Blocked (mirror or shield) swaps move nobody and still spend the use and the roll (Q6); the user's shield is not spent on a mirrored swap. Tests: `node tests/tycoon_skills_s6.js`.

| Point | What the engine does now | Status |
|---|---|---|
| Steps of a swap | `skill` use step (`on` = target), then a `move` step of the target, then the user's `move` (both `how: 'fly'`, no salary), then the landing steps | provisional (order of the two moves) |
| Target on the island square | refused also when released (`jail === 0` but `pos === ISLAND_POS`), as item 16 | decided |
| Target flags | bus / flight ticket and marks of the target are untouched; the target resolves nothing | provisional |
| User lands on a go-to-island square / owned city | normal landing (jail, rent, offers) | by the rules |
| Computer rule | swap onto a square the seat can buy (landScore 0.3), the dearest base price first, ties by lowest seat | provisional (V5 replaces it) |

### 9.8 What S7 implemented, and the provisional choices (status 2026-12-23)

Skills 13, 15, 16, 2 and 20 were already complete after S2-C .. S2-F (activation, formulas in the engine, `SKILLS_WIRED`, listing, telemetry, tests in `tests/tycoon_skills_{hooks,rent,move,debt}.js`); nothing was redone. `tests/tycoon_skills_s7.js` adds an exact-formula pin of each (registry numbers, Phong Tỏa lifetime and no-offer step, Tẩu Hỏa `r10(rent x 1.2)` and the not-used-up cases, Tiệt Lộ `share(salary, cutRate, 10)` after MC, Bế Quan length with `turns`, Càn Khôn Kính reflection rules). S7 adds Diệu Thủ Không Không (14): `dieuthu` in `SKILLS_WIRED`; the action is `{ t: 'skill', id: 'dieuthu', target, opt }` with `opt` = the card type (`free`, `half`, `shield`, `jail`, `parity`); `legalActions` lists one action per foe and card type that the rules accept (`stealCount > 0`); `doDieuThu` moves the cards. The skill does not replace the roll (the seat keeps its roll step, also usable before the extra roll after doubles). Mirror, shield, seal, limit: the generic path (`resolveTargeted`). Tests: `node tests/tycoon_skills_s7.js`; `tests/tycoon_legal.js` has the new action shape in its universe.

| Point | What the engine does now | Status |
|---|---|---|
| Amount | `min(params.takeCount, cards of that type the target holds, room under params.parityCap for parity)`; a full even / odd stack cannot take another one, and the action is then not listed | `takeCount` / `parityCap` as the registry; the partial take when `takeCount` exceeds the room is provisional |
| Valid target | a foe in the game that holds at least one card of the chosen type; a target that is sealed, locked, frozen, zen or carries a mirror / shield is still valid (no "already marked" rule) | provisional |
| Reflected (target's Càn Khôn Kính) | the target takes `params.reflectCount` random cards from the user (`randomCard`, every card equally likely; a copy of the hold without `parity` when the taker is at the cap, §4.1 row 7), nothing if the user holds none; the use and the mirror are spent | as team-skills §5.2 / §4.1 row 7; the exclusion of `parity` is the design's own |
| Skill shield | blocks the theft (shield and use spent, no card moves); the city shield CARD is a separate system and can itself be stolen | as the design |
| Step | `{ k: 'skill', id: 'dieuthu', s, outcome: 'use', on, card, n }` + `blocked` / `reflected`; `card` = the type moved (the first one when `reflectCount` > 1 mixes types), `n` = cards moved (0, no `card`, when the mirror found nothing); payload fields of §3.5 only | provisional (reflectCount > 1 is a variant, not the default) |
| Telemetry | `use` with value = cards the user gained (0 when blocked or reflected); `cankhon` `trigger` and `blocked` as for the other attacks | provisional (metric values are money or squares for the others) |
| Rng | the reflected pick draws `RNG.random('skill')` only when the user holds a card; a normal theft draws nothing | by design |
| Computer rule | block marked S7 in `botSkillPick`: the most valuable card a foe holds (free 6, half 4, shield 3, jail 2, parity 2, the `botCardScore` ranking), the lowest seat first, then the card order; used after the S5 block and before Di Hình | provisional (V5 replaces it) |
| Test fallout | the Lab tests used `dieuthu` as a pick that acts nowhere (`noDihinh` in `tycoon_skills_{dice,move}.js`); it acts now, so the helper un-wires both | test change only |
### 9.9 What S8 implemented, and the provisional choices (status 2026-12-23)

Skills 17, 18, 19 and 21 were already complete after S2-C / S2-E / S2-F: `diavong`, `dinhthan`, `phongan`, `cuucung` are in `SKILLS_WIRED`, `legalSkills` lists them (squares of the user's own properties for 17 / 21, foes for 18 / 19), activation goes through `doSkill`, the trap is scanned by `pathScan`, the freeze is consumed by `skillTurnStart`, the seal ends by `skillRound` / `skillLapSteps`, the ward is read by `wardFor` / `rentWith` / `payRent`, and every owner write dissolves the markers (S2-F). S8 changes no engine code: it audited each rule against team-skills §5 and added `tests/tycoon_skills_s8.js` (`node tests/tycoon_skills_s8.js`), the exact-formula and edge-case table of the four skills plus seeded all-computer games (`S8_GAMES=n`, default 24 per board).

| Point | What the engine does now | Status |
|---|---|---|
| Trap draw | one `'skill'` draw per eligible foe trap on the squares passed (stop square excluded), the first with `rng() < 0.35` cuts the move; a draw of exactly 0.35 does not fire | as the design |
| Trap and ward length | `until = owner laps + params.laps` (1); gone at the owner's next Start pass | as S1 / decided |
| Freeze window | target's own turns `t + 1 .. t + params.turns`; a frozen turn keeps every turn-start obligation and nothing else | decided (Q7) |
| Seal window | placed in round R it holds in rounds R .. R + maxRounds - 1 (`untilRound = R + 3`), or until the sealed seat passes Start | decided |
| Freeze / seal metrics | freeze: one `trigger` of the caster with value 0 per frozen turn; seal: only the `use`; trap: `trigger` value = squares lost; ward: `trigger` value = extra rent | provisional (no money value for a lost turn; the seal has no moment of its own that costs the target money) |
| A sealed owner's trap and ward | keep acting ("effects already placed stay") | provisional, kept as the S2-E reading |
| Computer rules | unchanged (S3 rules in `botSkillPick`); a ward is placed when a foe can stop on the square, even if no foe has a discount to cancel, so it rarely changes a rent (V5 refines) | provisional |

### 9.10 What S9 implemented, and the provisional choices (status 2026-12-23)

Skills 22, 23 and 24 were already complete: Tâm Linh (S2-F, `afterPay`, rent only, 5 % r10 to `mateOf(receiver)`), Song Long (S2-C / S2-E, one shield per member, only the user when the teammate is out, S1-d) and Đồng Sinh (S2-G, `debtAid`, `min(capV0 x V0 r10, shortfall, teammate cash)`); nothing was redone. S9 adds Tâm Hữu Linh Tê (25): `tamhuu` in `SKILLS_WIRED`, the operand check `allyOk` (the target is `mateOf(user)`), `legalSkills` lists at most one action `{ t: 'skill', id: 'tamhuu', target: mate }`, `doTamHuu` (jump through `jumpTo`, then `finish`), a computer rule in `botSkillPick` (block marked S9). `tests/tycoon_skills_s9.js` pins the formulas and edge cases of all four (4 / 6 / 8 players where the board has them, Team vs Solo: the picks are refused in Solo) and runs seeded Team games. Tests: `node tests/tycoon_skills_s9.js`.

| Point | What the engine does now | Status |
|---|---|---|
| Activation of 25 | roll window, first roll of the turn only (replaces the roll), not in Côn Đảo, not sealed, 1 use per match; the roll is spent: no dice, no `P.rolls`, the doubles chain ends | as the design |
| Valid target | the teammate in the game, `jail === 0`, `pos !== ISLAND_POS` (item 16), not on the user's square; a teammate that is sealed, frozen, zen, locked or carries a mirror / shield is still valid and its marks are untouched (ally: no mirror, no shield) | as the design; the marks-do-not-matter reading is provisional |
| The jump | `jumpTo`: a `move` step (`how: 'fly'`, salary 0, no path scan, no police / robber / passing effects, `jailExit` mark kept), then the normal landing; the teammate's own property costs no rent (the existing `norent` ally step), a foe's property is paid, an unowned square gives the usual offer; no salary also when the jump wraps past Start | as the design / item 16 |
| Step | `{ k: 'skill', id: 'tamhuu', s, outcome: 'use', on: mate }` followed by the move and landing steps | provisional (payload as Di Hình) |
| Telemetry | `use` with value = squares moved forward to the teammate | provisional |
| Computer rule | jump when the teammate's square is one the seat can buy (`landScore` 0.3); placed after the S6 block, before Bế Quan / Súc Địa | provisional (V5 replaces it) |
| 22 / 23 / 24 with a teammate that is sealed / frozen / in Côn Đảo | 22 still pays the share (it is money; only a sealed HOLDER stops it); 23 still shields it; 24 aids from a frozen teammate, not from a sealed or out one | pinned as the existing behaviour; frozen aid is provisional |
| Team Mode sizes | 4 / 6 / 8 players on the hex board, 4 on the square board (3 players cannot be a Team game); Solo refuses a team pick at `freshGame` | as T1 / T3 |

### 9.11 Hoán Cốt: when the use is spent and the bankruptcy button (decisions of 2026-12-24)

Owner report 2026-12-24 ("Bán Đúng Giá: sold everything, enough money to pay the debt, still bankrupt"). An independent investigation could not reproduce an engine
fault: 4,373 checks of `tests/tycoon_skills_hoancot_bug.js` on the three boards, more than 1,500 random human-click games, about 800 computer games and a Chrome run on the
sandbox all keep the invariant "no bankruptcy and no stall while cash + the sales at the applicable rate cover the debt, when the `fullSale` mark is present". The test pins
that invariant and documents the two behaviours below as they are today. Both explain the report at design level; the approver (Fable 5.2, owner's proxy) decided on both.
**Nothing is implemented by this section**; the tasks are queued in `docs/design/b2/decisions.md` §3 (Q6, Q7).

| Point | Behaviour today | Decision | Reason |
|---|---|---|---|
| (a) When the use is spent (O11) | `debtAid` spends the use and sets the mark at the FIRST shortfall, even if nothing is sold afterwards. Measured: 97 % of the uses end without a sale at the full value. A second debt has no mark: sales at 50 %, and the instant-bankruptcy test at 50 % too | **CHANGE (amends O11): the use is spent only when a property is actually sold at the full rate.** The skill stays automatic (no prompt, no choice: the part of O11 that was decided for simplicity is kept). On every shortfall with a use left and the debtor unsealed the `fullSale` mark is set without spending; `sellValue`, `liquid` and the instant-bankruptcy test read the mark as today; the use is spent at the first sale of that debt that is paid at the mark's rate (manual sale, automatic sale in `liquidate` / `loanDue`, Người Bảo Hiểm rescue sale); a debt that ends without any sale (paid from a loan, a mortgage, an auction, teammate aid) clears the mark and keeps the use. Still one debt per use: once a sale spent it, the mark lasts until that debt ends and later debts are at 50 % | A skill that is wasted in 97 % of its uses is close to having no effect and it produces exactly the owner's impression ("I had the skill, I sold everything, still bankrupt" on the later debt). The new rule needs no new concept and no new UI choice, and the text becomes simpler ("used the first time you sell land in a debt"). It makes the skill stronger, which is acceptable: Hoán Cốt is one of the unmeasured low-activity skills (b2 decisions §2), and it is re-measured in B3 (Q4) |
| (b) The '☠️ Phá sản' button | `{ t: 'bankrupt' }` is listed and accepted in every debt step, also when selling (or cash after a sale) would still pay the debt | **Engine unchanged; the page asks for a confirmation.** Giving up stays a legal action at any time (computers, the server and the rules do not change). When the seat could still pay (`cash + T.liquid`-style sale value at the applicable rate, plus the loan room if loans are on, >= the debt) the page shows a warning dialog that names both numbers ("Bạn vẫn có thể bán đất để trả đủ khoản nợ này ... Vẫn tuyên bố phá sản?"), default answer = go back. When the seat cannot pay anyway, one plain confirmation (the action is irreversible) | A mis-click on an irreversible button next to the sell buttons is the most likely second cause of the report, and a page-only confirmation costs nothing in the engine, the golden traces or the room protocol |

Consequences of (a) to carry in its task (Q6): `debtAid` / `charge` / `noteSale` / `clearFullSale` in `tycoon-hex/engine.js` (+ generated engine), the `use` telemetry moves to the first full-rate
sale and the `trigger` stays one per debt that had a sale, `tests/tycoon_skills_debt.js` and the "second debt" block of `tests/tycoon_skills_hoancot_bug.js` (it becomes: a second debt after an
unsold first debt still has the mark; after a sold one it has none), `tycoon-skills/texts.js` (`when`, `limits`, the first note), the rules hub, the picker tooltip, the sandbox scenarios,
`docs/design/team-skills.md` (the Hoán Cốt entry and O11), §2.6 / §9.5 of this document. Golden traces are not affected (the skills-on golden games carry empty picks). Until Q6 is merged the row
"Hoán Cốt spent" of §9.5 stays the truth of the code.

### 9.12 Recharge cadence: the `per: 'recharge'` limit (decision of 2026-12-24, task P1)

Decided by the approver (`docs/design/pacing/decisions.md` §2b-2c): the 20 skills that were limited per match now regain their use over the match, so a skill is
used about 4 times per seat and match instead of 1.5. Engine, registry, texts and Lab are done by P1; the UI (limit text in the page, cooldown badge, rules hub,
picker, animation of the new step, sandbox counter) is task P2.

**The rule (one sentence for the players).** *A spent use comes back `rechargeRounds` table rounds after the round in which it was spent; when it was spent in round
`lateRound` or later, it comes back after `rechargeLate` rounds. Every spent use has its own clock. You never hold more than `uses` charges.* In symbols: a use in round `r` is ready again in round
`r + (r >= lateRound ? rechargeLate : rechargeRounds)`; the use is possible from the first action of that round (the charge returns at the round change, before the
first turn of the round). The wait is measured in rounds of the table (`G.round`, the counter that already ends a seal), so a frozen or skipped turn does not stop it.

| | Normal skills (17 actives and the limited passives) | Control class (`dinhthan`, `phongan`, `phongtoa`, `diavong`) |
|---|---|---|
| `rechargeRounds` / `rechargeLate` / `lateRound` | 8 / 4 / 20 | 10 / 5 / 20 |
| used in round 3 | back in round 11 | back in round 13 |
| used in round 19 | back in round 27 (the wait is the normal one: it is decided by the round of the use) | back in round 29 |
| used in round 20 | back in round 24 | back in round 25 |
| used in round 30 | back in round 34 | back in round 35 |

Since 2026-12-25 (campaign camp1 wave 1): `phongan` is 8 / 4 like the normal skills, `dieukhien` and `thienco` 10 / 5, `thoikhong` 7 / 4, `diavong` 12 / 6.

Why the round of the use decides (and not a mix of the two waits): one number to read, and a test can state it in one line; the price is a jump at round 20 (a use in round 19
waits 8, one in round 20 waits 4), which the numbers accept: a late wait of 4 is what makes rounds 31 to 40 as active as rounds 11 to 20.

* **Registry** (`tycoon-skills/skills.js`): limit kind `recharge` next to `match` / `lap` / `group` / `none` (`match` stays a valid kind, no skill uses it now). The 20 skills that
  had `per: 'match'` have `per: 'recharge'`; `limit` = `{ per, n: uses, every, late, from }`. Three params per such skill, with ranges, validated by `withSkillParams` and the
  Lab's `balance/validate.js` like every other param (`skills.<id>.params`): `rechargeRounds` (integer 1..40), `rechargeLate` (1..40), `lateRound` (1..99). A skill that does not
  recharge (mailo, tamlinh, thienhang, nhatban) has none of them, so a candidate that names them is refused (`unknown param`). Unchanged: those four. thoikhong joined the kind in P1b (see the note at the end of this section).
* **State.** `G.skills.pl[s].used[id]` keeps counting every use of the match (statistics). New, written only when a recharging skill is used for the first time (a game that never
  uses one has the same state as before): `rc[id] = { cap, every, late, from, q: [{ at, due }] }`: one entry per charge spent and not back yet (`at` = round of the use,
  `due` = `at + wait(at)`), the rest is the rule copied at the first use so `tickRound` needs no registry. `usesLeft` = `uses - q.length`. `SK.countUse(S, reg, seat, id[, n])` books uses
  and clocks (`spend` calls it; tests use it through `tests/lib_recharge.js`).
* **Several charges** (`uses` 2 or 3, kimdan / nguctrung, or a candidate): each charge recharges INDEPENDENTLY, `due = at + wait(at)`; a second use never moves another clock and
  nothing is chained. `uses` 2 used in rounds 2 and 3: back in rounds 10 and 11; both in round 2: both in round 10; rounds 2 and 5: 10 and 13; rounds 19 and 20: 27 and 24 (the later use
  comes back first). A charge used after another came back starts a fresh clock. A jump of several rounds in one tick returns every charge that is due. The event's `n` is the number
  of stored charges right after that return.
* **`tickRound(S, round)`** returns what it always returned (the seats whose seal ended); the array carries a non-enumerable `recharged`: `[{ seat, id, n }]`, `n` = charges now.
  New helper `nextCharge(S, seat, id)` = the round the next charge returns, or `null` (for the badge "còn N vòng" of P2).
* **Engine** (`tycoon-hex/engine.js` `skillRound`, regenerated into `tycoon2/engine.js`): at every round change, after the seal ends, one step per returned charge:
  `{ k: 'skill', id, s, outcome: 'effect', what: 'recharge', n }` and one telemetry event `kind: 'recharge'` (value 0; `KINDS` of `tycoon-skills/skills.js` and `balance/skillsim.js`).
  A seat that is out of the game gets neither. The step is additive: room, transport and replay carry it unchanged; a UI that does not know it must ignore it. Nothing changes with
  skills off or with empty picks (golden traces identical).
* **Computer.** `botSkillPick` / `legalActions` read `canUse` / `usesLeft`, so a spent skill is not proposed and a returned one is again; no bot rule changed.
* **Texts** (`tycoon-skills/texts.js`): the limit sentence of the 20 skills is generated: `Hồi lại sau N vòng kể từ vòng dùng; nếu dùng từ vòng L trở đi thì sau M vòng.` and, only when `uses` > 1,
  `Mỗi lượt đã dùng hồi riêng; giữ được tối đa K lượt cùng lúc.` Hoán Cốt's "first debt only" wording is gone (a charge covers one debt; it comes back like any other).
* **Hóa Thạch** `amountV0` 0.05 -> 0.12 in the same unit (the only value change; 240 / 360 at V0 2000 / 3000).
* **Checks.** `tycoon-skills/test/skills.js` (the rule table above, state, params, ranges), `tycoon-skills/test/texts.js`, `tests/tycoon_skills_recharge.js` (engine: timing in rounds
  3 / 19 / 20 / 33, control class, Lab params, step and telemetry, skills off, computer), `balance/skillsim.js` (per commit, EVERY return is checked to the exact round: each spent charge has its clock `{ at, due }`, a clock never moves, a charge is gone exactly when `G.round >= due`, each
  has its step and its event, no step for a seat that was already out, the used counter equals the use steps, never more than `uses` stored; the use round is G.round of the commit, only a commit that changes
  the round accepts the round before as well) and `tests/balance_skillsim_mut.js` (nine new mutants: early, never, late rule ignored, clock restarts, chain from the previous clock, chain from now, step missing, telemetry missing, step for an out seat).
  The re-recorded hashes of `tests/balance_plays.js` are the two skills-on sets; every skills-off set is as before.
* **Measured** (hex Solo, 4 computers, 1,500 games, seed 31, `balance/skillreport.js --lift 0`): active uses per seat 1.55 -> 4.11; median uses of an active skill 1.0 -> 2.7;
  mean game length 29.3 -> 29.8 rounds. Record: `balance/HISTORY.md`.
* **PROVISIONAL**: the class split (10 / 5 for the control skills, 8 / 4 for the rest) until task P0 has measured it; the "round of the use decides" rule; (the chained clock was dropped in review: independent clocks);
  passives (hoancot, kimdan, nguctrung, dongsinh) recharge like actives; a seat that is sealed keeps its clocks running (a sealed skill is not usable, the charge still returns).

**P1b note (2026-12-24): Đổi Vận (`thoikhong`) on the recharge kind** (decision `docs/design/pacing/decisions.md` §R2.4, amends Q2 of `docs/design/b2/decisions.md`; the `match` variant of Q2 is dead).
`per: 'lap'` -> `per: 'recharge'`, `uses` 1, `rechargeRounds` 6, `rechargeLate` 3, `lateRound` 20 (normal class, ranges as the others); the rule of this section applies unchanged (used in round 3: back in round 9; in round 19: back in 25; in round 20: back in 23).
Only thienhang is left on `per: 'lap'` (and `lapUsed` / `tickLap` only serve it), so it is the one limit text that is not generated from the recharge params. Text: the sentence is the generated recharge one + "Giới hạn tính chung cho mọi lần tung trong lượt." (the old per-lap sentence is gone); the sandbox scenario 'once-lap' is now "Chưa hồi lại". The tooltip of the page (`SKILL_TXT.thoikhong`, `SKILL_LIMIT`) and the rules hub / picker are P2 like those of the other 19 skills (not touched here).
Checks: `tycoon-skills/test/{skills,texts}.js`, `tests/tycoon_skills_{dice,hooks,s6,recharge}.js` (the per-lap cases of thoikhong now test the recharge, the per-lap kind is tested on thienhang; the recharge fuzz check uses the skill's own `late`), `tests/balance_validate.js`, `tests/balance_plays.js` (hashes of the games that use thoikhong re-recorded: `onAllBuiltin` games 1 and 6, `onAllDecided` games 1, 4 and 6), skillsim 600 games seed 4242: 0 refused, 0 violations; golden identical.
Measured (hex Solo and square Solo, 4 computers, builtin, `balance/skillreport.js --lift all --skills thoikhong,mailo,kimdan,bequan,tietlo,sucdia`, seed 31, 1,500 games, round limit 25 (the default), 1,208 paired games per row, before = HEAD ae472fd, after = P1b): paired lift hex +11.6 pp [+8.8, +14.3] -> +7.0 pp [+4.3, +9.7]; square +12.5 pp [+9.7, +15.3] -> +9.4 pp [+6.5, +12.2]; uses per holder hex 2.46 -> 1.95, square 3.09 -> 2.04. The lift does not rise in either cell. The acceptance run of §R2.4 (5 cells, 2,500 paired games, fresh seed, same-seed lap-kind lift + 2 pp, pooled) is the approver's, not this unit's; PROVISIONAL like every cadence number (P6).

### 9.13 Trigger redesign of three rare passives (owner approved 2026-12-24, task P5)

Why: in the pacing study (`docs/design/pacing/proposals.md` B.3) 67 % of Lộc Trời holders, 75 % of Sưu Tầm Sinh Lời holders and 55 % of Vượt Ngục holders never saw their skill fire (it needed a money card, a whole colour group, or a stay in Côn Đảo). Each skill gets a new trigger; every number is a param (`skills.<id>.params`, Lab candidates can override them), the player texts are generated (`tycoon-skills/texts.js`).

**1. Lộc Trời (`thienhang`): a second trigger, the salary.** New param `startRate` (default 0.1, range 0..2). Every time the holder is paid a salary for passing or stopping on Start by a step move (`moveBy`: dice, Đi Đường Tắt, "đi tới" cards, backwards pass of Vũ Công), the bank adds `share(salary, startRate, 10)` (`startGain`, step `{ k: 'skill', id: 'thienhang', outcome: 'effect', what: 'start', money: [[s, extra]] }` right after the `move` step, telemetry `trigger`).
* The base is the NET salary the seat keeps (`move.salary`): after Siêu MC, Tết, Phượng Hoàng and after Tiệt Lộ took its cut. Interaction: Siêu MC (salary x MC_MULT) -> bonus on the multiplied salary; Tiệt Lộ at 50 % -> bonus on the net 150 = 20 (r10 of 15), not on 300; Phượng Hoàng and Tết multiply the salary, so the bonus follows (the first two are pinned by tests).
* NO use limit of its own: passing Start is once per lap by nature, and the lap use of the card bonus (`what: 'bonus'`, unchanged: 1 per lap, `bonusRate` 0.5) stays free. The registry limit stays `per: 'lap', n: uses` for the card bonus only.
* Not a payment: `paymentHooks` is not called, so Cửu Chuyển (`kimdan`, prio 100) and Tâm Linh never fire on it (both only fire on forced payments, `FORCED_PAYMENTS`); the registry hook stays `payment` (the registry has no hook for salary, the hook name is only used for ordering). A jump (Di Hình, Hội Quân, a flight, any `jumpTo`) pays no salary, so no bonus.
* A sealed seat: the seal of a lap-bound seal ends WITH this pass (`tickLap` runs first), so that pass is paid (OPEN POINT, pinned by a test); a seal that outlives the pass pays nothing (`canUse`).

**2. Sưu Tầm Sinh Lời (`nhatban`): levels of a colour group.** Params: `rate` 0.2 (first completion), `laterRate` 0.1 (later completions), `partialRate` 0.08 (one city short), `uses` 3 (paid completions per group and match, was 1). The base is still the total `base` price of the group.
* Levels (`groupLevel`): 2 = the seat owns every city of the group, 1 = one city short in a group of 3 or more (hex: every group; square: only the 3-city group; a group of 2 has no level 1), 0 otherwise. Per seat (never per team: a teammate's cities do not count). Mortgaged cities count (the owner is unchanged).
* A reward is paid when a level is REACHED, never while it is held. The level of the last scan is kept per group in `G.skills.pl[s].groups.nhatban` (`l<g>`, via the new `SK.groupNote`); `ownershipScan` (every `finish`) raises it and pays, `lowerLevels` (every `commit`) only lowers it, so a sale, takeover, swap, auction, Hacker or bankruptcy that loses a level re-arms it without any other hook. No cooldown (owner: "dice are random, abuse is allowed for good players"): lose the group and win it back and it pays again.
* Level 2: the first completion pays `rate` (`what: 'group'`), later ones `laterRate` (`what: 'again'`), at most `uses` per group and match (`SK.spend` with `{ group }`, the counter is the old per-group one). Level 1: `partialRate` once per group and match (`what: 'partial'`, note `p<g>`); a group that is completed first (0 -> 2 in one scan, or any completion) never pays its partial reward afterwards. A sealed seat is paid at the first scan after the seal ends if it still holds the level.
* `uses: 1, partialRate: 0, laterRate: 0` reproduces the pre-P5 skill exactly (test). `uses` is the only cap; if the owner reads it as an anti-abuse limit it can be raised to 9 (the registry range) or the cap removed with a registry change.

**3. Vượt Ngục Bỏ Trốn (`nguctrung`) -> "Cướp Đường" (name chosen by the owner 2026-12-24): any double.** Trigger: any roll whose final dice (after Thời Không) are a double, also on the extra roll of a turn and in Côn Đảo (a jail double leaves the island and is the move). The dice step offers `+0..maxExtra` squares as before (`diceWhy` returns `'double'` otherwise; `windowOpen` no longer restricts it to the first roll). The third double in a row is the island, not a move (`'nomove'`), so nothing is offered. The `jailExit` mark is RETIRED (registry entry kept so older states load; `leftJail` / `diceMove` no longer place / consume it). Params `uses` 2 -> 1 and `maxExtra` 3 -> 1 (Lab-sized: see below), `rechargeRounds` etc. unchanged (8 / 4 / 20). Name: `NGUCTRUNG_NAME_VI` in `tycoon-skills/skills.js` is the one registry place; `tycoon-skills/icons.js` keeps its own copy of the plain name next to the id (a test compares them), `docs/design/skill-names-vi.md` the third. Everything else reads the id. The owner chose the name on 2026-12-24.

**Lab sizing** (`node balance/skillreport.js --seed 7101 --max-round 40 --lift all --skills thienhang,nhatban,nguctrung,kimdan,mailo,hoathach,bequan,sucdia,tietlo`, 3,000 games per cell: hex Solo 4-6 players, square Solo 4, hex Team 4; the nine-skill pool gives every skill a reference; 1,900-2,150 paired games per row). Final defaults:

| cell | skill | holders that saw it fire | per holder and game | money moved, % of V0 | paired lift pp [95 %] | lift - median of the pool |
|---|---|---:|---|---:|---|---:|
| hex Solo | thienhang | 100 % (was 28 %) | 5.2 triggers, 54 each | 9.2 % (was 4.5 %) | +0.9 [+0.1, +1.6] | -0.9 |
| hex Solo | nhatban | 80 % (was 27 %) | 1.8 triggers, 68 each | 4.1 % (was 1.2 %) | +0.9 [+0.2, +1.6] | -0.9 |
| hex Solo | nguctrung | 81 % (was 45 %) | 1.25 uses | 0 (squares) | +2.9 [+1.0, +4.9] | +1.2 |
| square Solo | thienhang | 100 % (was 16 %) | 5.5 triggers, 39 each | 10.6 % | +1.4 [+0.3, +2.4] | -1.0 |
| square Solo | nhatban | 77 % (was 66 %) | 1.6 triggers, 75 each | 6.0 % | +0.9 [-0.1, +1.9] | -1.4 |
| square Solo | nguctrung | 77 % (was 37 %) | 1.1 uses | 0 | +4.0 [+2.0, +6.0] | +1.6 |
| hex Team 4 | thienhang | 100 % (was 28 %) | 6.3 triggers, 50 each | 10.5 % | +1.6 [+0.3, +2.9] | -0.2 |
| hex Team 4 | nhatban | 87 % (was 22 %) | 2.2 triggers, 67 each | 4.9 % | +0.6 [-0.4, +1.6] | -1.2 |
| hex Team 4 | nguctrung | 85 % (was 44 %) | 1.5 uses | 0 | +3.8 [+1.3, +6.2] | +2.0 |

Guards (rough: the pool has 9 skills, not 25): G1 (lift minus median, limit +6 pp) passes for the three skills (-1.4 .. +2.0); G2 (no interval entirely below -3 pp) passes for the three (the only interval below 0 in the pool is `sucdia` hex Solo -2.6 [-4.8, -0.5], not touched); G3 (sd of lifts, limit 4.5 Solo / 5.0 Team) 3.2 / 2.5 / 2.0; G4 is not touched (none of the three controls anyone). None of the three is a top skill (`mailo` +9.5 / +8.3 / +6.2, `kimdan` +5.6 / +6.0 / +3.1 in the same runs). Money of thienhang doubled (card bonus + start bonus, about 30 per lap at 10 % of 300); the lift stays within +-2 pp.
Tuning of `nguctrung` (1,500 and 3,000 games, same seed, lift hex Solo / square Solo / hex Team 4): the old numbers (`uses` 2, `maxExtra` 3) give +5.8 / +7.0 / +7.9 (G1 +3.7 / +3.9 / +6.8, the team cell fails the +6 limit); `uses` 1 / `maxExtra` 3 +6.1 / +4.5 / +6.4; `maxExtra` 1 (`uses` 2) +3.9 / +5.4 / +5.3; `uses` 1 / `maxExtra` 2: +4.7 / +3.7 / +4.3; `uses` 1 / `maxExtra` 2 with the wait 12 / 6: +3.2 / +4.1 / +3.5; chosen `uses` 1 / `maxExtra` 1: +2.9 / +4.0 / +3.8. The differences between the last four are inside the noise (interval about +-2 pp); the skill stays at +3 to +4 whatever the range, so the lever is `uses`, and a double-triggered skill that is still above +3 in two cells is flagged for the owner (limit "about +-3 pp"). `thienhang` `startRate` 0.1 and `nhatban` 0.08 / 0.1 were not tuned: both are inside +-2 pp at the first try.
**Checks.** `tests/tycoon_skills_p5.js` (new: salary trigger with Siêu MC, Tiệt Lộ, jump, seal, params; partial / first / later completions, uses cap, lost and won back, foe takeover, sealed, Team, groups of two, `uses 1` = the old skill; computer games), `tests/tycoon_skills_dice.js` section 4 and 5 (any double, jail double, third double, reroll into / out of a double, order of the stages), `tests/tycoon_skills_{rent,s5}.js` (numbers and the new state keys), `tycoon-skills/test/{skills,texts}.js`, `balance/skillsim.js` (new audits: start bonus = startRate of the move's net salary and needs a salary move; partial once per seat and group; completion 1 is `group`, later `again`, amounts; Ngục Trung only on a double) with injected faults, and 5 new engine mutants in `tests/balance_skillsim_mut.js` (38 mutants, 36 caught; the 2 missed are the old equivalent / double-guarded ones). Re-recorded: the skills-ON hashes of `tests/balance_plays.js`. Golden (skills off) unchanged.
**UI follow-ups (not done here, UI files are owned by the U2 work):** the hint texts of the three skills in `tycoon-hex/index.html` (`SKILL_HINT`-style strings, lines about 5655-5658), the rules hub and the picker (both read `texts.js`, only check that they show the new limits / numbers lines and the longer `when`), the sandbox scenarios in `tycoon-skills/sandbox.js` (nguctrung: jail-pay, between, plus-zero, jail-doubles; thienhang/new-lap now sees 3 effects; new scenarios needed: start bonus, partial group, later completion, double on the extra roll) and `tests/ui_sandbox.js`, the icon glyph of `nguctrung` (the "cell bars + exit arrow" no longer says what the skill does; `icons.js` text comment lists it), and the animation of the new step kinds (`what: 'start' | 'partial' | 'again'` are `outcome: 'effect'` steps with `money`, `n` = group for nhatban).

## Hard ("Khó") bot and skills (V5a, 2026-12-24)

- A seat played by a `decide` / `decideAsync` hook (and served by `plays`) is `decided`: `botAct` never gives it the built-in skill rules. Since V5a the Hard bot (`tycoon-bots/strategic.js`) chooses its own skills; no engine change (it reads `legalActions`, `T.SKILLS`, `T.botSkillPick`, `G.skills`).
- Decision points: step `dice` (Đổi Vận `thoikhong`, Thần Xúc Xắc `thienco`, Cướp Đường `nguctrung`, or `{ t: 'go' }`), step `debt` (Hóa Vàng `hoathach` first), step `roll` (attack skills, trap, Hóa Vàng when cash < 40% of the start or in the last round). One skill per call: the controller calls the bot again after a skill that does not replace the roll.
- Value model (money, no game copy): a landing is worth the salary when it passes Start, minus the rent or tax, minus the Côn Đảo turn, or plus the horizon income of the square it can buy or build on (a group it completes is inside `income()`), plus `skNear` when it brings a monopoly win one step closer. Dice skills use the 2d6 distribution (reroll = the average over 36 outcomes) against a charge cost (`skReroll`, `skShift`, `skExtra`). Attack skills need an expected gain of `skAtk`; a target with a `mirror` or `shield` mark, in Côn Đảo or out is never chosen. Skills without a rule fall back to `T.botSkillPick` (V5a: Phản Đòn, Khiên Đồng Đội, Sốt Đất, Ẩn Thân, Đi Đường Tắt, Hội Quân; since V5b only Ẩn Thân and Hoãn Nợ, see below). A seat on a ticket turn (`P.bus`) never uses a roll-replacing skill.
- Recharge: only actions in `legalActions` are returned, so a charge that is not back is never planned on; the charge cost in the weights stands for the wait until it returns.
- Lobby picks: `TycoonStrategicBot.pickSkills(mode)` (weight `skillPicks`, default `thoikhong,mailo`, `''` = random) must be put into `seats[s].skills` of every computer seat of a `botHard` game. The Lab does it (`balance/policies.js` `seatPicks`, `balance/simulate.js`), the page does it in `newLocalGame` (difficulty Khó, skills on) and the room in `engines/_tycoon_room.js` (`botPicks`). Every Khó computer of a table therefore holds the same pair.
- Weights `skills: false` and `skillPicks: ''` restore the old Hard (no skills, random picks). Skills off in the game: the code path is never entered (`G.skills` is absent), so the golden trace is unchanged.

### V5b: the remaining stable active skills (2026-12-25, `tycoon-bots/strategic.js`, tests `tycoon-bots/test/skills_v5b.js`)

No engine change. Weight `v5b: false` is exactly the V5a bot (the Lab's A/B baseline). Public information only: the skills of the foes, their recharge state (`SKM.usesLeft`, `SKM.nextCharge`: a charge back within 2 rounds counts half) and the marks in `G.skills`. Cost: one pass over the foes' skills per decision, no game copy, no search.
- **Order in the roll window.** Skills that do not replace the roll (attacks, trap, Phản Đòn, Khiên Đồng Đội, Sốt Đất, Hóa Vàng) are used first, the best expected gain above its threshold wins; Đi Đường Tắt, Hoán Đổi and Hội Quân (they spend the turn) are used only when none of those is worth its charge.
- **Phản Đòn** (`cankhon`): the mark stays until it is hit, the charge clock runs from the use, so it is raised as soon as the expected loss it prevents reaches `skMirror` (40): the sum over the foes' ready `attack.single` skills of (chance the foe aims at me, 1 / its targets, more for a leader) x `skFoeUse` (0.7) x my cost of that attack, plus `skReflect` (0.5) of it for the attacker. Never when no foe holds an attack.
- **Khiên Đồng Đội** (`songlong`, Team Mode): the same sum over me and my teammate for `attack.single` and `debuff.rent` (Tăng Giá Thuê), a side that already carries a shield is not counted; threshold `skShield` (40).
- **Sốt Đất** (`cuucung`, §9.14): the own city / tour with the highest `rentUp x rentBase x P(a foe stops there within the horizon)` (`1 - exp(-expected foe landings)`, the board model), threshold `skHot` (40). An existing mark moves only when the new square is worth `skHotMove` (1.6) times more and `skHot` more. Replaces the built-in rule (`botSkillPick`).
- **Đi Đường Tắt** (`sucdia`): the best of the 1..4 hops (landing value incl. rent to avoid, salary, a square that completes a group) against a normal roll plus its double chance; needs `skHop` (60) more. **Hội Quân** (`tamhuu`): the teammate's square against a normal roll, `skMuster` (120); never onto a foe's rent (landing value). **Hoán Đổi** (`dihinh`): as V5a plus the rent the swapped foe will pay my side from my square instead of from its own (`skSwapRel`); it now counts as a roll-replacing skill (used last).
- **Thiên La Địa Võng** (trap): foes that only PASS the square count (the engine cuts any move whose path crosses it); foes that would stop there pay anyway and are subtracted; the trap lives until the owner passes Start, so the horizon is the owner's turns to Start.
- **Ticket pick** (bus ticket, flight ticket, flight card; step `pick`): the roll-window skills that leave the move alone are used first (ENG-2 window, `ticketWindow`), then the destination is chosen by landing value: own completion square, rent to avoid, tax / Côn Đảo, the salary of Start (a bus ride that wraps pays it, a flight never), the bus fee is subtracted, and `pickSkip` (the ticket is lost) is chosen when a normal roll is worth more than every square. Only in games with skills (`G.skills`): with skills off the built-in pick plays, golden unchanged.
- **Left to the built-in fallback** (`FALLBACK`; until V5e, which empties it): Ẩn Thân / Tàng Hình (`bequan`, being redesigned) and Hoãn Nợ (`hoanno`). Đóng Băng (`dinhthan`) keeps its V5a rule. Passive team skills (Chia Lộc `tamlinh`, Viện Trợ `dongsinh`) act inside the engine hooks (payment / debt): the bot needs no rule; the Hard debt rules run after the aid, tests with Hard teams show 0 refused actions.
- **Picks.** `pickSkills(mode)` returns null (= engine draw) when the pair is invalid for the mode or holds a skill of the registry's hidden list (`HIDDEN_SKILLS` or a `hidden` flag, whichever the registry has), so a changed registry never makes the lobby refuse the Hard picks. Solo: `thoikhong,mailo` (weight `skillPicks`). Team (weight `skillPicksTeam`, same default): Lab 2026-12-25, hex Team 4, 1500 paired games, one Hard seat vs the built-in computer, built-in teammate: Đổi Vận + Thu Phí Qua Đường +16.3 pp [+13.0, +19.6], Đổi Vận + Khiên Đồng Đội +10.7 [+7.3, +14.0], + Hội Quân +9.7 [+6.3, +13.0], + Viện Trợ Đồng Đội +8.2 [+4.8, +11.6], + Chia Lộc +8.0 [+4.6, +11.4], Thu Phí Qua Đường + Viện Trợ +5.3 [+2.1, +8.5]. The two personal skills are complementary (a dice engine that steers the token, plus toll income on the squares it passes) and beat every pair with a team skill, so the Team pick is the same pair. Caveat: the teammate here is the built-in computer, a human teammate may value the team skills more.

### 9.14 Sốt Đất (`cuucung`, redesigned from Miễn Trả Giá; owner decision 2026-12-24, task ENG-4)

Owner text: "Sốt Đất: tăng giá khi đi vào ô thêm x%, hết hiệu lực khi có người đi vào ô hoặc khi người chơi kích hoạt chức năng Sốt Đất lại" and, later the same day, "a payer's tickets and discounts on a hot square work at half strength".

**Rule.** Active, window `roll` (own turn before a roll, also before the extra roll after doubles), target one of the holder's own cities or tours (not mortgaged, as for traps). The square becomes **hot**. The first **foe who stops** on it pays more; the mark then ends. There is no duration in laps. Params: `uses` 1, `rentUp` 0.5 (+50%), `ticketKeep` 0.5 and the usual recharge params; the old `laps` is removed. Group moved from 5 Khống Chế to 2 Tài Chính (it no longer controls anything; it is a rent skill like Thu Phí Qua Đường).

**Where it sits in the rent pipeline (one place, `rentWith` / `payRent`).** (1) `rentBase` (every owner-side factor: level, group, festival, events, Nhà Giàu ...); (2) the surcharge x (1 + `rentUp`) on that rent, **before** any payer discount; (3) the payer's discounts at `ticketKeep` of their strength (Cô Tiên 20% -> 20% x keep, Du Khách 50% -> 50% x keep), one `r10` on the product; (4) Thần Bài x2, Phượng Hoàng, Tẩu Hỏa (unchanged order); (5) the payer's relief at `ticketKeep` strength: Lãng Tử (free -> keep x 100% off the raised rent), a free ticket (keep x 100% off), a half ticket (keep x 50% off); the ticket is **used up as usual** (it did work), also at keep 0 (then it gives no relief). `ticketKeep` 1 changes nothing but the surcharge; 0 ignores every relief (the old ward). `rentFor` (bots, the Kiến Trúc Sư pull, Tàng Hình's would-be amount) includes (2) and (3).

**What ends the mark** (an `end` step `what: 'hot'` with `why`): `used` (a foe stopped: ALWAYS follows the `effect` step), `moved` (the holder used Sốt Đất again: the old square is cleared after the `use` step; at most one mark per holder), `owner` (the square changed owner: sale, takeover, Hacker, swap, auction, foreclosure), `bankrupt`, `mortgage` (new: a trap on a mortgaged square still stays, Q5 open point). A holder who is Khóa Kỹ Năng sealed or Phong Tỏa locked keeps his mark working. Nothing else ends it: **no lap, no time**.

**What counts as "a person enters the square" (decided).** Only a **foe who stops** and resolves the square consumes it: a normal landing, a jump (flight, swap, Hội Quân), and the Kiến Trúc Sư pull. It is consumed even if the foe pays nothing (rent 0, a free ticket with `ticketKeep` 1, Lãng Tử at keep 1): the `effect` step then has `gain` 0. **Not consumed:** passing through (no stop), the owner or an ally stopping (no rent is due), a foe who is Tàng Hình (ENG-3; see the merge note: it must not call the consumption). Re-activation needs a returned charge like every use (with `uses` 1: the next use after the recharge); there is no free re-aim.

**Storage.** The generic table `G.skills.wards[square] = { owner }` is kept (no `until`); it is read only through `squareEffectOf(G, 'ward', i)`; `SK.removeWard`, `SK.removeWardsOf`. `tickLap` no longer returns ward squares (`wards` is always `[]`).

**Steps (additive, §3.5).** `{ k: 'skill', id: 'cuucung', s: owner, outcome: 'use', i }` (+ `{ outcome: 'end', what: 'hot', i: old, why: 'moved' }` when it moved), `{ outcome: 'effect', what: 'hot', on, i, mult, gain, eased }` + `{ outcome: 'end', what: 'hot', i, why: 'used' }`, other `end` steps as above. Telemetry: `use` (0), `trigger` = `gain`.

**Computer.** The built-in computer picks the own property with the highest expected extra rent next turn (sum over the foes of P(2d6 lands exactly there) x the rent without the mark); it moves an existing mark only to a square worth at least twice as much. Hard (strategic) V5b has its own EV rule (see the V5b notes of the Hard section).

**Audit (`balance/skillsim.js`).** `hot-end` (a mark vanished without an end step), `hot-kept` (a foe stopped and the mark stayed / no effect step), `hot-lost` (the mark went without a foe's stop), `hot-new` (a mark without a use step), `hot-state` (an `until`, a second mark of the owner, a mortgaged square), plus the semantic check of the effect step. Mutants: `hot-not-consumed`, `hot-ally-consumes`, `hot-surcharge-missing`, `hot-reaim-keeps-old`, `hot-mortgage-keeps`.

**UI follow-ups (not done here: UI files are out of scope).** `tycoon-skills/anim.js` (handle `what: 'hot'`: `use` places the marker, `end` of any `why` removes it, `effect` shows "+x%" and the `eased` stamps, new labels, `END_WHY` for `used` / `moved` / `mortgage`, the old `void` stamp code is dead; today `tycoon-skills/test/anim.js` reports 39 view mismatches because the `end` step is `what: 'hot'`), the square marker text 'MIỄN' in `SQUARE_KINDS`, `tycoon-hex/index.html` (the comment and handling of the old `void` stamp, the group of the skill in the picker: Tài Chính now has 5 skills and Khống Chế 4), `tycoon-skills/sandbox.js` scenarios (rewritten minimally here: place / ticket / no ticket / "ô nguội"; to add: re-aim moves the mark, ally / owner stop keeps it, mortgage clears it).

**Lab sizing (seed 8201, 5,000 games per cell, `--lift all`, all-computer table, 25 skills; paired lift in pp with the 95% interval).** Default (`rentUp` 0.5, `ticketKeep` 0.5): hex Solo +2.7 [+0.9, +4.6] (n 1,614, rank 8 of 25, median +2.1), hex Team 4 +2.0 [-0.0, +4.0] (n 1,450, rank 13, median +2.0), square Solo +4.1 [+1.8, +6.5] (n 1,303, rank 7, median +3.0); Thần Xúc Xắc +5.2 / +7.9 / +7.6, Đổi Vận +6.6 / +6.1 / +10.8, Thu Phí Qua Đường +10.9 / +6.7 / +6.2. Share of holders whose mark is ever used up: 77% / 65% / 68%; the average extra rent billed per use about 400 / 390 / 480. `rentUp` 0.25: +2.2 / +0.8 / +2.1; 0.75: +4.3 / +3.9 / +5.3; 1.0: +6.3 / +5.2 / +5.7. `ticketKeep` 0.25: +2.9 / +2.4 / +4.4; 1.0: +2.6 / +2.1 / +3.7 (no visible effect: the computers rarely hold a ticket on the stop). Candidates: `balance/config/candidates/cuucung-*.json`; none applied.

### 9.15 Tàng Hình (skill 2, `bequan`): the move turn with full immunity (owner decisions 2026-12-24, task ENG-3)

Why: the old Ẩn Thân (skip the roll, stay put, no money lost to foes until the next turn) measured +0.6 .. +1.9 pp and was never worth a pick (§9.1, B2 baseline). The owner redesigned it: the player MOVES as usual and, during that one move turn, nothing on the road or at the destination touches him. Display name `Tàng Hình` (single place: `nameVi` in the registry; Hán-Việt `Bế Quan Tu Luyện` unchanged); the mark id stays `zen` (UI and saved states), the step vocabulary below is additive.

**Mechanics.** `tags: ['self']` (no longer `replaces-roll`: `windowOpen` reads the tag through `changesDice`, so the 'roll' window is the plain one: before any roll of the turn, also the extra roll after doubles, and also at the bus / flight ticket pick (ENG-2); `P.rollSkill` is never set, so it combines with Súc Địa / Di Hình / Tâm Hữu in the same turn). `params`: `uses` 1, `turns` 1..3 (default 1 = the number of the holder's OWN move turns it covers: the one it is used in and the next `turns - 1`), recharge 8 / 4 / 20 like the other recharge skills. Mark `{ id: 'zen', by, turn: t, last: t + turns - 1 }` (`t` = the holder's turn counter when used). `invisNow(G, s)` = skills on, play phase, `G.turn === s`, the mark covers the current turn: so the aura never protects on another player's turn (the old "until the next turn" protection is gone, `zenBlocks` only serves the Luật Sư fine today). It ends when the holder's last move turn passes (`SK.endTurn`, called by `nextTurn`; `tickTurnStart` drops a stale one), on bankruptcy (`dropSeatEffects`), and it does not exist in a new game or after a resync (it is plain JSON in `G.skills`, public like every mark, Q12). Sealed / jailed / frozen holders: the skill cannot be used (seal, Côn Đảo) or the turn is skipped (a frozen turn takes the aura with it, test).

| What happens during the invisible move turn | Rule | Step |
|---|---|---|
| Rent of a foe's city / tour at the destination (also with a Cửu Cung ward; free / half tickets are kept) | waived, nothing is used up (ticket, ward, Tăng Giá Thuê mark), the plague / blackout still ends with the visit (a visit is a visit) | `norent` `invisible: true` + `waived: 'rent'` |
| Tour visit counter of a tour another player owns (`props[i].visits`, the counter behind the rising tour rent) | NOT incremented and no `tourUp` step: an invisible stop leaves no trace on the square (rule added with the UI pass UI-TH, 2026-12-25). The holder's own tour still counts its visit | – (the `norent` step with `invisible: true` and the `waived: 'rent'` step are all that is told) |
| Takeover (forced purchase) of a property another player owns, Hacker takeover | NOT possible: no offer, `canTakeover` is false, `doTakeover` is refused, no Hacker draw | `waived: 'takeover'` (once, when the offer would have been made) |
| Unowned city / tour at the destination | normal offer and buy | – |
| Own city | normal upgrade offer | – |
| Foe's trap (Địa Võng) on the road | does not fire, no random draw, the trap stays | `waived: 'trap'` per foe trap passed |
| Mãi Lộ toll (foe's Landmark passed) | not paid, the owner's Mãi Lộ is not used up; one step for each toll that would have been paid (at most `maxPerMove`) | `waived: 'toll'` |
| Tax square, audit event | waived (the Quỹ Thuế pot does not grow) | `waived: 'tax'` |
| Côn Đảo: the island square, a third double | waived: the seat stays where it is, a third double goes on moving (and the chain goes on) | `waived: 'island'` |
| Chance (Cơ Hội) square (owner decision 2026-12-24, replaces "draw but waive harmful") | NO draw at all: no card, good or bad (Gián Điệp does not flip two either). Nothing leaves the deck (`G.deckPos` untouched) and no random number is drawn, so the deck order and the dice / skill streams of the other players are exactly as if the square had not been visited. The deck is not consumed, so the next player gets the card the invisible one would have drawn | `waived: 'card'`, `why: 'square'` |
| Passing Start | the salary is paid in full (a benefit); nothing else changes | – |
| Tăng Giá Thuê (`rentUp`) mark of a foe | does not bite, is NOT consumed (bites on the next visible turn) | `waived: 'rentUp'` |
| Chặn Lương (`salaryCut`) | the salary is full, the mark stays | `waived: 'salaryCut'` |
| Phong Tỏa (`lock`) | does not block the offers; the lock's turn is still counted (it is not extended) | `waived: 'lock'` |
| Định Thân (`freeze`) | NOT waived: the turn is skipped before the holder can act (a `turns: 2` aura loses that turn) | – |
| Khóa Kỹ Năng (`seal`) | NOT waived: a sealed seat cannot use Tàng Hình; a seal put on it later does not remove an aura already up | – |
| Cảnh Sát, Kẻ Cướp, Hiệp Đạo, Người Bảo Hiểm, Kiến Trúc Sư, Di Hình (all happen on a FOE's turn) | not covered any more: the aura is for the holder's own move turn (the old Ẩn Thân covered them). `zenBlocks` keeps its call sites, dormant | – |
| Loan interest, mortgage foreclosure, bank event at the turn start | not waived (they happen before the player can use the skill) | – |

Computer rule (`botSkillPick`): use it at the roll step when `roadDanger(G, s)` >= 0.08 (the dice-weighted share of my cash lost to the foes' rents on the squares one roll can reach, plus a share for each foe trap and each Landmark toll on the road); the old rule (cash below a quarter of V0) stays as the simple fallback, also used at the ticket pick. The strategic ("Khó") computer chooses it by expected value since V5e (`cloakGain`, see `v5-progress.md`).

**Lab** (`node balance/skillreport.js --seed 8101 --max-round 40 --lift all --skills bequan,mailo,kimdan,nguctrung,dinhthan,diavong,hoathach,sucdia,tietlo`, 3,000 games per cell, 4 computers, paired lift pp [95 %], about 1,860 paired games for each skill): 

| cell | Tàng Hình (new) | Ẩn Thân (old) | mailo | kimdan | diavong | uses / holder / game | money saved per trigger |
|---|---|---|---|---|---|---|---|
| hex Solo | +5.2 [+3.3, +7.0] | +1.2 [-0.4, +2.7] | +9.2 [+7.4, +11.0] | +5.3 [+3.8, +6.8] | +5.0 [+2.8, +7.2] | 3.2 (old 1.4) | 414 |
| square Solo | +6.8 [+4.9, +8.7] | +0.6 [-0.7, +2.0] | +9.3 [+7.7, +11.0] | +4.3 [+2.8, +5.9] | +5.0 [+3.1, +6.9] | 2.8 (old 1.1) | 414 |
| hex Team 4 | +6.8 [+4.9, +8.8] | +1.9 [-0.3, +4.0] | +7.1 [+5.3, +8.8] | +4.4 [+2.6, +6.2] | +5.6 [+3.3, +7.8] | 3.4 (old 1.5) | 426 |

So with the computer's rule it sits with the top group (kimdan, diavong), below Thu Phí Qua Đường; a human who saves it for the dangerous roll will do better than the computer. Levers (not applied; candidate files in `balance/config/candidates/`): recharge 12 / 6 (`bequan-recharge-12.json`): lift +4.2 / +3.7 / +5.2, 2.3 / 1.9 / 2.4 uses; recharge 16 / 8 (`bequan-recharge-16.json`): +3.8 / +4.2 / +4.0, 1.8 / 1.6 / 1.9 uses. Other levers: `uses` stays 1; a cap on the waived rent / tolls (a share of V0 per move turn) is NOT implemented, it would be a new param; `turns` > 1 is much stronger and should stay 1.

**Tests.** `tests/tycoon_skills_invis.js` (new: every row of the table on the three boards, Solo and Team, control vs invisible, extra rolls, Súc Địa after Tàng Hình, bus and flight ticket picks, `turns` 2, frozen turn, bankruptcy, resync, whole computer games), `tests/tycoon_skills_hooks.js` (§5 / §5b lifecycle), `_s7` / `_rent` / `_bot` (updated: the aura does not end the turn and protects nothing on foes' turns; the computer rule), `tycoon-skills/test/skills.js` / `texts.js` / `sandbox.js`. `balance/skillsim.js` audits the immunity in every simulated game (code `invisible`: nothing of the table touched an invisible seat; an aura step on another seat's turn; a zen mark past its turns) and `tests/balance_skillsim.js` injects each fault; `tests/balance_skillsim_mut.js` has 15 engine mutants of it (still-pays-rent, trap-fires, pays-toll, taxed, island x2, draws-card, salary-cut-bites, lock-bites, aura-never-ends, ...: 12 caught (re-count in the 2026-12-24 card change: 14 mutants, 11 caught); `invisible-takeover-offered`, `invisible-aura-on-foes-turns` and `invisible-lock-bites-buy` are equivalent at the default params, listed as expected MISSED and killed by tests/tycoon_skills_invis.js). `tests/balance_plays.js`: the hashes of onAllBuiltin game 3 and onAllDecided game 3 were re-recorded (game 3 holds Tàng Hình and uses it); every skills-off hash and the golden trace are unchanged.

**UI follow-ups (not done here, UI files are owned by the UI work):** (1) aura on the token for the move turn (the existing `zen` mark ring still draws; its tip text "không mất tiền vì kỹ năng đối thủ, tới đầu lượt sau" and `anim.js` `bequan` labels `Ẩn thân` / `Không bị mất tiền` / `Hết ẩn thân` are stale); (2) a "VÔ HIỆU" stamp for each `waived` step (rent on the square, trap, toll, tax, island, takeover) and the toast line; `anim.js` `toastOf` has no case for `what: 'invisible'` (it falls back to the generic line); (3) `SKILL_HINT` of `bequan` in `tycoon-hex/index.html` (and the generated `tycoon2/index.html`, line `bequan: 'Không tung xúc xắc, đứng yên...'`), the rules hub and the skill picker texts (`tycoon-skills/texts.js` is updated); (4) the icon (`icons.js` dashed figure still reads "hidden", name copy updated; `icons-preview.html` still says Ẩn Thân); (5) the button must stay in the roll step (the skill no longer ends the turn): `ui_cooldown.js` / `ui_anim.js` / `ui_sqpick.js` scenarios that assumed "use = the turn passes" need a look; (6) `norent` with `invisible: true` could show "tàng hình" instead of "miễn phí"; (7) the page's `moneyDelta` is unchanged (no `money` in these steps).

### 9.16 Hoãn Nợ (skill 26, `hoanno`, owner spec 2026-12-24, tasks ENG-5 and ENG-5c: reworked from a passive into an ACTIVE skill)

Owner decisions (2026-12-24, final): the holder CHOOSES to activate it; activation defers ALL current debts at once, by kind; it is usable only while the holder is not deferring; when everything deferred is repaid the state vanishes at once; the recharge starts at the activation.
Registry: number 26, group 1 Sinh Tồn, `nameVi` Hoãn Nợ, `kind: 'active'`, `per: 'recharge'` (`uses` 1, 8 rounds, 4 from round 20), `window: ['debt', 'turn']`, no hook (`hooks: []`), tags `['self']`, params `{ uses, rounds (default 2, range 1..4), rechargeRounds, rechargeLate, lateRound }`. Intent: `{ t: 'skill', id: 'hoanno' }` (no operand); the room accepts it like any skill intent.

**Windows.** `debt`: the debt step is open (`G.step === 'debt'`), before anything is sold; not on a debt that has just fallen due (`G.debt.nd`: no second deferral). `turn` (new, only for this skill): the holder's own turn, step `roll` / `jail` / `end`, while it has a bank loan or a mortgage whose interest is not paused yet (typically right after borrowing / mortgaging); no auction. `debt` wins when both are open. `skillWhy` answers `'deferring'` while the holder has a deferral state, so `legalActions` lists the skill only when it is usable (picked, not sealed, a charge left, a window open, not deferring).

**Rule.**
1. *Activation* (`doHoanNo`): one `use` step `{ window: 'debt' | 'turn' }`. In the debt window the open mandatory debt (rent, tax, card fine) becomes the pending debt of the state: the step closes as if it were paid (nothing sold, mortgaged or paid, the creditor receives nothing yet, no interest; a Hoán Cốt fullSale mark of this debt ends). The automatic aids that run BEFORE the debt step (Viện Trợ, Hoán Cốt) have already fired: the player chooses after them. Every loan / mortgage of the holder gets its interest paused (`pause: { at: round }` on the loan object / `props[i].mort`).
2. *State.* The `deferred` mark (`MARKS.deferred`, max 1): `{ to, amt, why, i, turn }`: the pending fixed debt (`amt` 0 = none, or already paid), `turn` = the holder's turn counter at the activation + `rounds` + 1. The state exists while `amt > 0` or any loan / mortgage of the holder is paused. `deferring(G, s)` = that.
3. *Fixed debt* (rent, tax, card fine): paid automatically at the start of each of the holder's turns when the cash suffices (the normal `charge()` payment: Hoàn Tiền, Chia Lộc fire NOW; step `paid`, `how: 'auto'`), or earlier with `{ t: 'payDefer' }` (own turn, step `roll` / `end`, cash enough; `how: 'manual'`). At the start of turn `rounds` + 1, still short: `due`, then the normal debt flow (Đồng Sinh, Hoán Cốt, the debt step with `G.debt.nd`, bankruptcy), the turn resumes afterwards (`G.resume`). Never deferred a second time.
4. *Loan and mortgage interest.* The interest is paused for `rounds` of the holder's own turns: `loanRate` / `mortRate` read the round `pause.at` instead of the current one, so the amount owed stays what it was at the activation (`loanOwed`, `mortBack` unchanged functions of `(object, round)`). At the start of the holder's turn `rounds` + 1 (`deferredStart`, after a Đóng Băng skip: a frozen turn postpones it) the pause ends (`resume`): `skew += round - pause.at`, so the rate goes on from where it stopped and nothing is charged for the paused rounds. The principal and the due round (`loan.due`, `mort.due`) are untouched: a loan that falls due while paused is collected on schedule for the paused amount; redeeming a mortgage or repaying the loan inside the window costs the paused amount (no interest).
5. *Vanishing.* After every commit `tidyDefer` removes a state with nothing left (`amt` 0 and no paused loan / mortgage): a loan repaid / collected / lost with the seat, a mortgage redeemed / foreclosed. Step `clear { why: 'repaid' }`, only when no `paid` / `resume` / `expired` step of the same commit says it already. A partial repayment keeps the state. An early repayment does not refund the charge. After the state is gone the skill can be used again as soon as its charge is back.
6. *Ends without payment.* Holder bankrupt: `expired { why: 'bankrupt' }` (`amt` may be 0), the loan and mortgages go with the seat. Creditor out: `expired { why: 'creditor' }` at the holder's next turn start, the pending debt is void; an interest pause continues to its own end.
7. *Seal:* a sealed holder cannot activate (not listed, refused); a seal placed later does not undo the state. *Auction in progress:* refused by `okTurn`. *Net worth:* `pendingDebt` is subtracted (tax base, ranking). No unpayable debt can be deferred: it has no debt step (instant bankruptcy as before).

**Steps** (`skill`, `id: 'hoanno'`, no `money` field: the cash moves in the ordinary `pay` / `repay` / `redeem` steps).

| outcome / `what` | fields | when |
|---|---|---|
| `use` | `window: 'debt' \| 'turn'` | the activation |
| `defer` | `amt`, `due` (the turn counter), `left` (= `rounds`), `creditor` (seat or -1), `why` (`rent` / `tax` / ...), `i` (square or -1) | debt window: the open debt is deferred (after the `use` step) |
| `interest` | `due`, `left`, `loan` (bool), `owed` (the loan's amount owed, frozen; 0 without a loan), `mort` (number of mortgages) | the interest of the loan / mortgages is paused (after `defer` when both) |
| `resume` | `why: 'time'`, `loan`, `mort` | the pause ended at the start of turn `rounds` + 1 |
| `paid` | `amt`, `creditor`, `how: 'auto' \| 'manual'` | after the ordinary `pay` step of the pending debt |
| `due` | `amt`, `creditor` | the grace is over and the cash does not cover it; the ordinary debt flow follows in the same commit |
| `expired` | `amt`, `creditor`, `why: 'bankrupt' \| 'creditor'` | the pending debt / the state ended without a payment |
| `clear` | `why: 'repaid'` | everything deferred was repaid before the end of the grace |

Telemetry: `use` (value = the deferred fixed amount, 0 in the turn window), `wasted` (value = the amount) when a debt falls due. Skills off: no step, no state, no `pause` / `skew` field, `loanRate` / `mortRate` as before. Golden traces unchanged.

**Computer.** Built-in (`botSkillPick`, `botWantsDefer`): in the debt step after Hóa Vàng, activate when selling everything would not cover the debt (only a loan could), or when the salary is close (Start within 7 squares per grace turn) and cash + salary covers it; in the roll step, right after it borrowed or mortgaged this very round (`from === G.round`). Hard (`tycoon-bots/strategic.js`): V5d and before: in the debt step after Hóa Vàng it activated whenever the skill was listed; since V5e (`deferDebt`, `deferInterest`, early `payDefer`): by expected value, see `v5-progress.md`. Auto payment keeps a deferred debt from being left unpaid.

**Lab sizing** (`node balance/hoanno-lab.js --board <b> --mode solo|team --players <n> --pairs 800 --seed 8401 --rounds 1,2,3`; the focal seat holds Hoãn Nợ + one other skill, the same table is replayed without it; built-in computer; paired win-rate difference of the focal seat, Newcombe 95 %; 800 pairs per cell (halved by the owner's testing order); "debt / turn" = activations per holder-game in each window):

| cell | `rounds` | lift pp [95 %] | games where it fires | debt / turn per game | paid in grace | fell due | holder bankrupt on vs off |
|---|---:|---|---:|---|---:|---:|---|
| hex Solo 2-6 | 1 | +0.1 [-0.9, +1.2] | 26 % | 0.15 / 0.13 | 42 % | 42 % | 18.0 % vs 19.8 % |
| hex Solo 2-6 | 2 | +0.3 [-0.8, +1.3] | 33 % | 0.26 / 0.10 | 54 % | 24 % | 16.9 % vs 19.8 % |
| hex Solo 2-6 | 3 | +0.4 [-0.7, +1.5] | 38 % | 0.33 / 0.09 | 59 % | 16 % | 15.8 % vs 19.8 % |
| hex Team 4 | 1 | -0.3 [-1.1, +0.6] | 20 % | 0.13 / 0.09 | 38 % | 52 % | 11.0 % vs 11.9 % |
| hex Team 4 | 2 | +0.1 [-0.9, +1.1] | 26 % | 0.21 / 0.07 | 58 % | 27 % | 10.8 % vs 11.9 % |
| hex Team 4 | 3 | +0.1 [-1.0, +1.2] | 29 % | 0.26 / 0.07 | 59 % | 21 % | 10.5 % vs 11.9 % |
| square Solo 2-4 | 1 | -0.5 [-1.7, +0.7] | 35 % | 0.22 / 0.16 | 40 % | 50 % | 27.1 % vs 26.8 % |
| square Solo 2-4 | 2 | -0.1 [-1.6, +1.3] | 47 % | 0.40 / 0.13 | 52 % | 31 % | 26.1 % vs 26.8 % |
| square Solo 2-4 | 3 | +0.5 [-1.0, +2.0] | 53 % | 0.51 / 0.10 | 57 % | 22 % | 25.3 % vs 26.8 % |

Reading: no interval excludes 0 in any cell: the active skill is neutral for the win rate in the hands of the computer (the passive of ENG-5 gave +1.7 .. +2.4 pp on the square board with x = 2, 3, because it fired by itself on every debt). It still lowers the holder's bankruptcy rate on hex (1 to 4 pp, more with larger x); on the square board it is within noise. The computer rule fires in 20-53 % of holder games, mostly in the debt window.

**Checks.** `tests/tycoon_skills_hoanno.js` (all three boards, Solo and Team: debt-window activation and every field, not automatic, windows and refusals, grace / due / `rounds` 1, 2, 3, no second deferral at the due debt, `payDefer`, loan interest pause and resume with exact amounts, mortgage pause and redemption, mixed debts with partial repayments, vanishing, loan due while paused, bankruptcy, creditor out, Đóng Băng, Khóa Kỹ Năng, Viện Trợ / Hoán Cốt / Hoàn Tiền / Chia Lộc, resync copy, 48 all-computer games per board); `balance/skillsim.js` code `defer` (life cycle and frozen interest audited from the step log, flavor `debt`) and the mutants of `tests/balance_skillsim_mut.js` (`hoanno-*`); registry / texts tests; `tycoon-skills/test/sandbox.js` scenarios `hoanno/*`.

**Decisions the owner may refine.** (1) x = 2. (2) The choice comes after the automatic aids (Viện Trợ, Hoán Cốt fire before the debt step and are spent). (3) A debt that falls due is never deferred again, even with the charge back. (4) The `turn` window needs a loan / mortgage that is not paused yet; there is no way to activate with nothing to defer. (5) Interest resumes from where it stopped (the paused rounds are skipped, not forgiven afterwards). (6) The computer's trigger rule (salary within 7 squares per grace turn). (7) A pending debt stays a liability of the net worth.

**UI follow-ups (not done).** A button for `{ t: 'skill', id: 'hoanno' }` in the debt popup and the skill bar (`legalActions` lists it only when usable; also `{ t: 'payDefer' }` and the local `apply` case `payDefer` in `tycoon-hex/index.html`); pending-debt chip with a countdown and an interest-paused chip on the loan / mortgage (marks `deferred`, `loan.pause`, `mort.pause`); banner / toast texts for `use`, `defer`, `interest`, `resume`, `paid`, `due`, `expired`, `clear` (`tycoon-skills/anim.js` has minimal entries); the skill text and the picker use `tycoon-skills/texts.js` (regenerated from the params).

### 9.17 Viện Trợ Đồng Đội works both ways (skill 24, `dongsinh`, owner request 2026-12-25, task ENG-6)

Rule. Forward (unchanged): a teammate holding the skill pays up to `capV0` x V0 (r10, capped by his cash and by the shortfall) and the short seat receives `floor10(pay x passRate)`. NEW, reverse: when the HOLDER is the one who cannot pay a forced amount (rent, tax, card fine, loan due: the `debt` hook, `debtAid`), the teammate pays by the same `SK.aidAmounts` rule (cap `capV0` x V0, his own cash, the holder's shortfall, multiples of 10) and the holder receives `floor10(pay x passRate)`; the SAME `passRate` param, no new param. The teammate needs no skill and his skills, a freeze or a seal do not matter (a payment, not a skill use); he must be in the game (`!out`). Solo: no teammate, no aid.

Order and limits. One `dongsinh` slot per debt (the hook runs once). The forward aid is tried first (the teammate holds the skill, can use it and sends at least $10 of effect); only when it did not happen, the reverse aid is tried: it needs the HOLDER to hold the skill, to have a charge (a recharging skill: the holder's own use is spent, never the teammate's) and not to be sealed (a sealed holder gets the usual `locked` note, the teammate does not pay). A transfer of 0 spends nothing. Still before the `debt` step, before Hoán Cốt (prio 140: the aid first, then a holder who is still short spends Hoán Cốt) and before Hoãn Nợ (an ACTIVE skill: after the aid, a holder who still has a debt can press it). Skill money fires no payment hook (anti-loop). Teams are pairs today (4 / 6 / 8 players on hex, 4 on square), so the payer is the one teammate; the code is general anyway: with several teammates the richest pays, ties by seat order, only one payer per debt. Money: the payer loses `pay`, the holder gains `recv`, the difference is lost to the bank (as forward); no other seat is touched.

Step: `{ k: 'skill', id: 'dongsinh', s: holder, outcome: 'effect', what: 'aid', dir: 'back', on: payer, money: [[payer, -pay], [holder, +recv]] }` (see §3.5). Telemetry: `trigger` for the holder with value `recv`. Texts (`tycoon-skills/texts.js`) say both directions from the params. Audit (`balance/skillsim.js`, `stepFields`): payer / receiver fit the direction, `pay` within the cap, multiples of 10, `recv <= floor10(pay x passRate)`, the back aid only for a holder of the skill; mutant `dongsinh-back-extra` (the holder receives 10 more than passRate allows) is caught (money-ledger, money-sum). Tests: `tests/tycoon_skills_aid_back.js` (hex, tycoon2 square and hex; 4 / 6 / 8 players).

Open points for the owner. (a) The UI toast of the aid reads `s` as the payer: for `dir: 'back'` it says the holder pays (UI task needed). (b) The computer rule needs nothing (the aid is automatic) but the skill is now worth more to a holder who is the poorer of the pair; Lab numbers below, no re-tuning done. (c) With both teammates holding the skill, the forward aid wins and the holder keeps his own use.

Lab (paired lift of the holder, 4 computers Team 4, focal holds Viện Trợ + 1 random skill, the other seats 2 random skills from the other 25, 800 pairs, seed 8501, same tables before and after):

| board | | lift pp [95 %] | holder bankrupt on / off | games with forward aid | games with reverse aid |
|---|---|---|---|---|---|
| hex Team 4 | before | -0.1 [-1.2, +0.9] | 12.6 % / 11.5 % | 38 % | 0 |
| hex Team 4 | after | -0.6 [-2.0, +0.8] | 11.3 % / 11.5 % | 33 % | 38 % (0.46 per game, $186 received) |
| square Team 4 | before | +0.5 [-0.8, +1.8] | 26.3 % / 25.9 % | 50 % | 0 |
| square Team 4 | after | +0.6 [-1.2, +2.4] | 22.9 % / 25.9 % | 41 % | 43 % (0.54 per game, $134 received) |

Reading: the reverse aid fires as often as the forward one and cuts the holder's bankruptcy rate (square -3.4 pp vs off, hex -0.2 pp) but the win-rate lift stays inside noise on both boards (all intervals contain 0).

### 9.18 Foes in Côn Đảo as targets (owner decision 2026-12-25, task ENG-8, team-skills D20)

Rule. `jailTargetOk(G, t) = !G.pl[t].jail || G.pl[t].cash > jailFeeOf(G, t)` is the only copy of the criterion (engine, `foeOk`; `legalSkills` and `skillWhy` read it through `foeOk`; the skillsim audit reads the cash and the fee from the state before the commit). `jailFeeOf` already knows the Tourist and the amnesty event (fee 0, so a jailed Tourist is protected only at cash <= 0). The check is on cash only (loans, mortgages and property do not count).

| skill | foe target before | foe target now | why |
|---|---|---|---|
| Phong Tỏa Đầu Tư (`phongtoa`), Trộm Thẻ (`dieuthu`), Tăng Giá Thuê (`tauhoa`), Chặn Lương (`tietlo`), Khóa Kỹ Năng (`phongan`) | any foe in the game, jailed or not | UNCHANGED: any foe in the game (these never excluded a jailed foe, so a poor jailed foe was and stays targetable; the owner rule only relaxes the two skills below, it does not add protection) | DECIDED by the owner 2026-12-25: these five keep targeting jailed players as today, poor ones included (no new protection). The engine list `JAIL_GUARDED` = Đóng Băng, Điều Khiển names the only skills `foeOk` checks with `jailTargetOk`; `tests/tycoon_skills_hooks.js` pins Phong Tỏa on a poor jailed seat |
| Đóng Băng (`dinhthan`, hidden) | jailed foe refused | jailed foe valid iff cash > fee | the frozen turn skips the jail turn BEFORE the jail block of `nextTurn`: the jail counter does not advance (text note added), the freeze is consumed |
| Điều Khiển (`dieukhien`) | jailed foe refused | jailed foe valid iff cash > fee | the jail roll is a roll: the server throws, power dropped; a double still leaves the island (text note added) |
| Hoán Đổi (`dihinh`) | jailed foe refused; also a seat standing on the island square | UNCHANGED, refused for every jailed foe (rich too) | the swap puts the user on the island square (landing there = Côn Đảo for him; only Tàng Hình would keep him out) and leaves the target on a free square with `jail` still set: both outcomes are wrong, and a defined 'swap the jail state' would free one foe and jail the user for a skill that replaces the roll |
| Phản Đòn (`cankhon`) / Khiên | not targeted skills | unaffected | they only react to an attack that is already valid; a mirrored attack lands on the user, who is never jailed in the 'roll' window |
| Hội Quân (`tamhuu`, ally) | teammate in jail refused | UNCHANGED | an ally target, not a foe |

Bots. The built-in computer picks from `legalSkills`, so it follows the rule by itself. The Hard bot (`tycoon-bots/strategic.js`) now also sees a jailed foe for Đóng Băng (it asks the engine); its other attack rules keep their own `!jail` filter (a bot choice, not a rule: a jailed foe is off the road and pays no rent). Texts: the shared sentence `jailFoe` in `tycoon-skills/texts.js`. Tests: `tests/tycoon_skills_ctrl.js`, `tests/tycoon_skills_hooks.js` (poor refused / rich accepted, 3 boards), `tests/tycoon_skills_s6.js` (swap refused for rich jailed too), sandbox scenarios `jailed-foe-poor` / `jailed-foe-rich`, skillsim `target` audit and three mutants (`jail-target-ignores-cash`, `jail-target-fee-off-by-one`, `swap-takes-jailed-foe`).
