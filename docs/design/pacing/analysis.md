# Pacing study: skill activations, skill impact and tempo (measured)

> **STATUS (2026-12-24):** Measured on engine `5501455` (before the P1 cadence, ENG-1..ENG-3 and the V5a bot change; skills with the old per-match limits). The numbers are history: superseded by the P6 re-measurement on the merged engine. Do not quote them as current. See `README.md`.

Date: 2026-12-24. Branch `wip/pacing` (base `5501455`), worktree not committed. Status: **analysis for the approver; nothing in the engine, the skills registry, the texts or the UI was changed and nothing is accepted.**
Owner question (translated): skill uses are too few in a game of up to 40 rounds; some skills (e.g. moving +-1 square) are too weak; how can the game become faster and more exciting towards the end?
Companion: `proposals.md` (options, tests, package). Raw tables: `data/`. Tools: `tools/`.

## 0. Read this first

1. **All numbers come from the base computers** (Thường = the built-in rules, which also play the optional skills by simple rules; mixed tables add one Lab personality or two Team Player seats). The strategic / Hard bot uses no skill. A skill that looks weak may only be a skill the bot uses badly: §3.4 separates the two where the data allows. V5 (a bot that plays skills well) is not done, so every impact number is PRELIMINARY.
2. **The premise "a game can have 40 rounds" is almost never true.** With the long option (40 rounds) hex Solo lasts 27.7 rounds on average (median 27, p10 20, p90 37) and only **6%** of the games reach round 40 (37% reach round 30; on the Team 4 table 62% reach 30 and 18% reach 40). 79% of hex Solo games end by six Landmarks, not by the round limit (§1). All "per 40 rounds" targets below are therefore stated for the median game of about 27 rounds.
3. Samples: 3,000 games per activation / tempo cell (5 cells + 6 control and mixed cells), 3,000 to 4,000 base games per lift cell (1,150 to 1,600 paired games per skill and cell, 95% interval about +-3 pp), 2,500 to 3,000 games per proposal cell. 21 to 25 skills x 5 cells are compared: a single lift interval that excludes 0 is a hint, not a finding (about 1 in 20 is expected by chance). I call a lift real when it has the same sign in at least 3 cells or an interval that excludes 0 by a wide margin.
4. "Excitement" is partly subjective. The proxies I use are defined in §4.1 and are all measurable; they are not a substitute for playtests.
5. Round counter: the engine's `G.round` starts at 1 and ticks when the turn passes seat 0, so round 1 holds one turn only (the first player's); "40 rounds" = 39 full rounds + 1 turn. A game ends when `round > limit`, so the longest games show round 41.

## 1. Setup, seeds, commands

Tooling written for this study (it only observes: `onCommit` / `onMetric` of `balance/runner.js`; `--check` verifies that every observed game has the same hash as the plain run, 10 of 10):

| Tool | What it does |
|---|---|
| `tools/pace.js` | plays games and records per round: turns, money by kind (rent, tax, salary), property transactions, bankruptcies, events, cash, net worth of every seat; per seat and skill: telemetry events with the round, and the **opportunities** (turns where the skill was legal); per dice roll: the counterfactual value of dice skills with a board model; optionally the paired lift (`--lift`), a harness emulation of a skill cadence (`--recharge`, no engine change) and a prototype engine (`--proto`, textual patches on a copy under `balance/runs/_proto`, never on the repo files) |
| `tools/aggregate.js`, `liftsummary.js`, `impact-table.js`, `compare.js`, `make-data.sh` | tables in `data/` |
| `tools/run-measure.sh`, `run-lift.sh`, `run-proposals.sh` | every command of this study |

Game-length options: `LENS` in `tycoon-hex/engine.js` = short 15, mid 30, long 40 rounds, passed as `maxRound` to `freshGame`; the Lab flag is `--max-round` (default 25). Long = `--max-round 40`.

Common settings: skills on with random picks drawn by the engine (`opts.skills: true`; the pool is the wired pool of the mode: 21 skills Solo, 25 Team), `cash luck`, `mortOn aucOn loanOn`, balance and skill params = defaults. tycoon2:hex is byte-identical to tycoon-hex for the Lab (B2 finding L1), so two boards: **hex** (tycoon-hex) and **square** (tycoon2:square, 4 seats).

| Purpose | Base seed | Cells (games each) |
|---|---|---|
| activation, tempo, dice model (`run-measure.sh`) | 24122801 | hex Solo 4-6 players, square Solo 4, hex Team 4, hex Team 6, square Team 4, all at 40 rounds (3,000 each); hex Solo at 15 / 25 / 30 and square Solo and hex Team 4 at 30; skills-off controls (hex Solo, square Solo); mixed: hex Solo + 1 aggressive, + 1 tactical, square Solo + 1 aggressive, hex Team 6 and Team 4 + 2 Team Player (3,000 each) |
| paired lift at 40 rounds (`run-lift.sh`, `balance/skillreport.js --lift all`) | 24122802 | hex Solo 4,000, square Solo 4,000, hex Team 4 / Team 6 / square Team 4 3,000 base games each |
| proposals A / B / C (`run-proposals.sh`) | 24122803 | hex Solo, square Solo, hex Team 4; A and B 2,500 games with lift, C 3,000 games |
| packages (`SEED=24122804 PFX=q`) | 24122804 | same three cells, 2,500 games with lift |

```
G=3000 zsh docs/design/pacing/tools/run-measure.sh      # 17 runs
zsh docs/design/pacing/tools/run-lift.sh                # 5 runs
zsh docs/design/pacing/tools/run-proposals.sh           # A / B / C on 24122803
SEED=24122804 PFX=q PART=AB FILTER='--run-id pace-q-(base|PKcad|PKrec|PKmin|PKbold)-' zsh docs/design/pacing/tools/run-proposals.sh
zsh docs/design/pacing/tools/make-data.sh               # every table in data/
# one cell by hand:
node docs/design/pacing/tools/pace.js --board tycoon-hex --players 4-6 --max-round 40 --games 3000 --seed 24122801 --workers 1 --run-id pace-hex-solo-L
```
At most 6 processes, all `nice -n 10`, one thread each (the machine was shared and loaded by other work during the runs; results do not depend on it).

### 1.1 How games end (the length premise)

| Cell (limit) | mean rounds | p90 | reach round 30 | ended by the round limit (richest wins) | six Landmarks | 2 colour groups | last standing | bankruptcies / game |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| hex Solo, short (15) | 16.0 | 16 | 0% | **98%** | 1% | 1% | 0% | 0.17 |
| hex Solo, 25 (today's Lab default) | 24.1 | 26 | 0% | 60% | 33% | 5% | 0% | 1.00 |
| hex Solo, mid (30) | 26.3 | 31 | 37% | 33% | 56% | 8% | 1% | 1.24 |
| hex Solo, **long (40)** | 27.7 | 37 | 37% | **5%** | 79% | 10% | 2% | 1.36 |
| hex Solo, long, skills off | 27.7 | 37 | 38% | 5% | 77% | 11% | 3% | 1.44 |
| square Solo, mid / long | 24.1 / 24.8 | 31 / 34 | 23% / 23% | 19% / 2% | 47% / 58% | 21% / 24% | 6% / 9% | 1.33 / 1.39 |
| hex Team 4, mid / long | 28.4 / 31.5 | - / 41 | - / 62% | 56% / 15% | 20% / 45% | 8% / 12% | 13% / 24% | - / 0.95 |
| hex Team 6, long | 29.3 | 39 | 47% | 8% | 84% | 3% | 3% | 1.50 |
| square Team 4, long | 26.4 | 36 | 31% | 4% | 42% | 15% | 36% | 1.25 |

- The long option does what it says only for the tail: a 40-round limit moves only 5% of hex Solo games to the limit, so "long" and "unlimited" are the same game. Mid (30) has a real mix (1/3 of games by the limit); short (15) is a pure limit game with almost no bankruptcy and no tempo (rent / cash 1-5% in the first 10 rounds).
- Skills barely change length or end mix (hex Solo long: 27.7 rounds on and off).
- The end of a Landmark game is **sudden** (a player completes the sixth Landmark), the end of a limit game is **known** (round 41). Only the second can be announced to the players ("last 8 rounds"); the first needs a different kind of warning (e.g. a player with 5 Landmarks).

## 2. (a) Activation rates

Definitions. An **activation** is a `use` event of an active skill, a `use` of Ngục Trung, or a `trigger` of a passive, on the seat that holds the skill (effects that land on the victim are not counted for the victim). **Opportunity** = a decision step (roll, dice, debt) of that seat where the skill was legal; for the dice skills (Đổi Vận, Thần Xúc Xắc), which a computer opens only when it wants one, a roll of the seat with a charge left and not sealed. **Never usable** = no opportunity in the whole game (active) or never triggered (passive); **usable, not used** = at least one opportunity and no activation. Full table of every cell: `data/activation-by-cell.md`; per skill, per round block: `data/pace-<cell>.md`.

### 2.1 Per seat

hex Solo (long): a seat holds 2 skills and activates them **3.5 times per game on average (median 2.0)**; 3.4% of seats never activate anything; counting only active skills the mean is **1.5 uses (median 1.0)** and 10% of seats have no active use. Same shape in the other cells (square Solo 2.85 / 1.57; hex Team 4 2.93 / 1.32; hex Team 6 3.83 / 1.34; square Team 4 2.68 / 1.33). By seat position: no bias (hex Solo 3.3 to 3.8). Mixed tables: the aggressive seat uses 1.9 actives (builtin 1.5), tactical 1.85, Team Player 1.67 (builtin 1.4): **the cap, not the bot, limits the count**.

### 2.2 Per skill, hex Solo long (mean activations per holder / share of holders with none; other cells in `data/activation-by-cell.md`)

| Skill | Kind, limit | Mean | Median | None | Why none | By round block 1-10 / 11-20 / 21-30 / 31-40 (per 10 rounds alive) | Median round of the first use |
|---|---|---:|---:|---:|---|---|---:|
| sucdia Đi Đường Tắt | A, 1 / match | 1.00 | 1 | 0% | - | 1.00 / 0 / 0 / 0 | 1 |
| thienco Thần Xúc Xắc | A, 1 / match | 1.00 | 1 | 0% | - | 1.00 / 0 / 0 / 0 | 3 |
| phongtoa, dinhthan, phongan | A, 1 / match | 0.99-1.00 | 1 | 0-1% | - | 0.99-1.00 / 0 / 0 / 0 | 1 |
| dieuthu, tauhoa, tietlo, diavong, cuucung | A, 1 / match | 1.00 | 1 | 0% | - | 1.00 / 0 / 0 / 0 | 4-5 |
| cankhon Phản Đòn | A, 1 / match | 0.89 | 1 | 11% | usable, not used (needs a foe with an attack left) | 0.89 / 0 / 0 / 0 | 1 |
| hoathach Hóa Vàng | A, 1 / match | 0.78 | 1 | 22% | usable, not used (bot keeps it for a debt or low cash) | 0.27 / 0.45 / 0.16 / 0.13 | 13 |
| bequan Ẩn Thân | A, 1 / match | 0.65 | 1 | 36% | usable, not used (only when cash < 1/4 of V0) | 0.12 / 0.40 / 0.26 / 0.09 | 15 |
| dihinh Hoán Đổi | A, 1 / match | 0.35 | 0 | **65%** | usable on 17.6 turns, not used (needs a buyable square of a foe within the swap rule) | 0.16 / 0.14 / 0.12 / 0.08 | 12 |
| thoikhong Đổi Vận | A, 1 / lap | 2.78 | 3 | 8% | usable, not used | 0.45 / 1.56 / 1.31 / 1.25 | - |
| kimdan Hoàn Tiền | P, 2 / match | 2.00 | 2 | 0% | - | 1.54 / 0.49 / 0.01 / 0 (both charges gone by about round 12) | - |
| mailo Thu Phí Qua Đường | P, no limit | 16.97 | 15 | 13% | never triggered | 1.1 / 9.4 / 11.2 / 9.9 | - |
| hoancot Bán Đúng Giá | P, 1 / match | 0.60 | 1 | 40% | never usable (no debt) | 0.04 / 0.42 / 0.30 / 0.19 | - |
| nguctrung Vượt Ngục | P, 2 / match | 0.62 | 0 | 52% | never usable (never left Côn Đảo) | 0.25 / 0.26 / 0.22 / 0.18 | - |
| thienhang Lộc Trời | P, 1 / lap | 0.36 | 0 | **67%** | never usable (needs a money card) | 0.12 / 0.16 / 0.15 / 0.19 | - |
| nhatban Sưu Tầm Sinh Lời | P, 1 / colour group | 0.27 | 0 | **75%** (square 32%) | never usable (no complete colour group) | 0.04 / 0.15 / 0.15 / 0.15 | - |

Team-only skills (hex Team 4, Team 6, square Team 4): tamlinh 6.6 / 8.8 / 5.3 per holder (passive, 1-3% none); songlong 0.64 / 0.85 / 0.60 (15-40% none); dongsinh 0.5 (48-51% none); tamhuu **0.17 / 0.09 / 0.16 (83-91% none)**.

Findings:

1. **Ten of the 14 active skills with a once-per-match limit fire exactly once per holder (0.99-1.00), and 90% of all activations of the 14 fall in rounds 1-10** (median first use: round 1 for sucdia, phongtoa, dinhthan, phongan, cankhon; round 3-5 for the rest; the three skills the bot saves, bequan / hoathach / dihinh, fire at round 12-15). Then they are silent for the remaining ~18 rounds of a median game. That is exactly the owner's complaint: **at round 15 a typical seat has no active skill left; the activation rate per round falls from 0.72 (rounds 1-10) to 0.51 (21-30) and 0.29 (31-40) in hex Solo** (0.63 to 0.17 on the square board; run `base` of seed 24122803, all skills, per round of the table). The curve goes the wrong way for a game that should heat up.
2. The base bot spends a charge at the first legal chance: the first 5 rounds, when a rent is $50-$170 per turn and every effect is worth the least (§3.3). So part of the "weakness" is timing (bot), part is the limit (design). Cadence (proposals A) tackles the second and softens the first (an early use costs a recharge, not the match).
3. Passives are not better: 40-75% of holders of hoancot, nguctrung, thienhang and nhatban (hex) never see their skill trigger, because the trigger is rare (a debt, leaving Côn Đảo, a money card, a complete colour group). That is "never usable", not a bot habit: no bot can fix it. mailo is the opposite extreme (17 tolls per game, **68% of V0 moved per holder**, §3.1).
4. "Usable but not used by the bot" is a real second effect for exactly 4 skills: dihinh (65% never used although legal on 17.6 turns), bequan (36%), hoathach (22%), cankhon (11%). These are V5 / bot-rule questions, not value questions; do not tune them before V5 (REVIEW.md rule 4).

### 2.3 Proposed targets (for the median game of about 27 rounds, hex and square, Solo and Team)

| # | Target | Today (hex Solo) |
|---|---|---|
| T1 | Every active skill is available again at least every ~9 rounds, so a holder who wants it can fire **at least 3 times** in a 27-round game; measured: median activations of an active skill >= 3 and >= 50% of the skills reach 3 | median 1.1; 4% of the active skills reach 3 |
| T2 | No cliff: activations per round in rounds 21-30 >= 0.9 x rounds 11-20 (the late third is not quieter than the middle) | 0.51 / 0.61 = 0.84 and 0.29 in 31-40 |
| T3 | A passive that is meant to fire (hoancot, nguctrung, nhatban, thienhang) triggers for at least 50% of the holders (or is redesigned to a trigger that exists in most games) | 25-60% |
| T4 | Impact per activation: an activation of an active skill is worth at least 5% of V0 in money-equivalent or changes the winner of >= 3% of the games on its own (§3) | 1-4% of V0 for the attack skills |

## 3. (b) Impact

### 3.1 Money per activation and per seat-game (telemetry, hex Solo, V0 = $3,000; square in `data/impact-table.md`)

| Skill | $ per activation | Activations per seat-game | Money per seat-game (% of V0) | Paired lift hex Solo / square Solo / hex T4 / hex T6 / square T4 (pp, * = 95% interval excludes 0) |
|---|---:|---:|---:|---|
| **mailo** | 120 | 17.0 | **68%** | **+10.3* / +8.8* / +7.2* / +10.7* / +8.0*** |
| kimdan | 181 | 2.0 | 12% | +2.3* / +4.1* / +1.3 / +2.1* / +1.0 |
| tietlo (cut of one salary) | 79 | 1.0 | 5.0% | -0.3 / +1.7 / +1.1 / +2.4* / -1.0 |
| thienhang | 391 | 0.36 | 4.3% | +0.7* / -0.1 / -0.2 / +0.4 / +0.2 |
| hoathach (5% of V0) | 150 | 0.78 | 3.9% | +0.2 / +0.2 / -1.1 / -0.6 / 0.0 |
| tauhoa (rent x1.2 on one rent) | 43 | 1.0 | 2.8% | -0.1 / +1.8* / -0.4 / +0.2 / 0.0 |
| nhatban | 133 | 0.27 | 1.3% | +0.2 / +1.6* / +0.2 / 0.0 / +0.3 |
| hoancot | 44 | 0.6 | 0.8% | 0.0 / 0.0 / 0.0 / +0.1 / +0.3 |
| bequan, diavong, cuucung (money protected or collected) | about $10 or less | 0.6-1.0 | 0.1-0.3% | -0.8 / +2.9* / -0.5 (hex Solo) |
| **thoikhong** | - | 2.8 | - | **+7.1* / +15.7* / +10.3* / +4.2* / +14.0*** |
| thienco +-1, sucdia 1-4, nguctrung (movement) | - | 1.0 / 1.0 / 0.6 | see §3.2 | +1.3 / +2.4 / +1.6 / +1.4 / -1.2; sucdia -2.0 / **-4.2*** / -2.3 / 0 / -3.1; nguctrung +1.2 / +0.7 / -0.6 / +1.3 / +1.8 |
| dihinh, phongtoa, dieuthu, dinhthan, phongan, cankhon | 0 (marks) | 0.3-1.0 | - | all within +-4 except phongan square Solo -2.6*, dieuthu hex T4 +3.9* |

Reading:
- **Two skills dominate (mailo, thoikhong) and ~15 skills are indistinguishable from "no skill"**: of 21 Solo skills, 19 have a lift inside +-3 pp in hex Solo. mailo alone moves 68% of V0 per game, every other money skill at most 12%. A once-per-match attack skill moves **$40-$160 (1-5% of V0)**, against a rent of $300-$400 per turn after round 15; one activation cannot decide anything, whatever the target.
- The paired lift is small partly because the bot spends charges in the first 5 rounds (§2.2) and partly because the effects are small; the cadence runs (package `PKcad` of proposals D: a recharge every 8 rounds, every 4 from round 20, plus the small value changes of `pace-pack-min`) show the first factor: thienco goes from +2.5 to **+7.4 pp**, diavong from +0.1 to +5.3, tauhoa from -0.3 to +3.5, tietlo from +0.2 to +3.5 (hex Solo, same bot).
- P(the game changes at all when the skill is removed) is 100% for every skill that fires (a different event sequence), but P(the winner changes) is **not an impact measure**: moving one token one square changes the winner in 72% of the hex Solo games (thienco) and a ward (cuucung, no movement) in 5%. A single decision cascades through dice-dependent play; the figure measures sensitivity of the game to a perturbation, not size of effect. I report it in `data/pace-lift-*.md` and rely on the lift in pp and on the money.

### 3.2 The single decision: Thần Xúc Xắc, Súc Địa, Đổi Vận with a board model

For every normal roll of every seat of the 3,000 hex Solo games (397,229 rolls; square: 274,884) I evaluated the landing square after the roll and every option the skill offers, with the real board state (owner, level, rent with all modifiers, cash for a buy opportunity, Côn Đảo, Thuế, Start). Value of a landing = - rent - tax - $100 for Côn Đảo + $300 for passing Start + 10% of the price when the seat could buy the square (stated assumption). Table: hex Solo (`data/pace-hex-solo-L.md`, buckets by round; square similar).

| Option set | P(a better square exists) | $-equivalent gain per roll | Gain when better | Rent at the rolled square -> at the best option (per roll) | P(buy opportunity) rolled -> best |
|---|---:|---:|---:|---|---|
| Thần Xúc Xắc as it is (+-1) | 58% | $309 | $531 | $314 -> $22 | 21% -> 43% |
| same, rounds 1-10 / 11-20 / 21+ | 60 / 57 / 56% | $137 / $382 / $477 | $227 / $665 / $850 | $125 -> $8 / $398 -> $32 / $487 -> $31 | 40 -> 73 / 10 -> 24 / 9 -> 24% |
| choose any square within +-2 | 69% | $345 (+12%) | $498 | -> $1 | -> 54% |
| choose any square within +-3 | 76% | $355 (+15%) | $466 | -> $0.1 | -> 60% |
| Súc Địa (1 to 4 instead of the roll) | 58% | $325 | $560 | $314 -> $4 | 21% -> 52% |
| Đổi Vận (reroll, use when the expectation is better) | 36% | $174 | $479 | $314 -> $150 | 21% -> 27% |

Reading (this is the answer to "is +-1 too weak"):
- **Numerically +-1 is not weak: at a rent roll it removes the rent in about 93% of the cases** (rent per roll 314 -> 22) and doubles the chance to land on a square the seat can buy. A +-2 or +-3 window adds only 12-15% more value; the extra range mostly helps the early game (buy opportunities), not the rent. Making the skill "bigger" by range is the wrong lever.
- **The value of the skill depends on when it is used: $137 per roll in rounds 1-10, $382 in 11-20, $477 from round 21, and $850 when a better square exists late.** A single use at the right roll is worth ~28% of V0 in the late game; the bot uses it at round 3 (median) where the same activation is worth ~7%. So a once-per-match +-1 is weak **as played by the bot and as a rhythm** (one decision per match), not as a value; the lift +1.3 to +2.4 pp and the jump to +7.4 pp with a recharge are consistent with this.
- Súc Địa (1-4 instead of the roll) has the same value per roll as +-1 (it is a choice among 4 squares) but replaces the roll, so it loses the average 7 squares of a roll: the bot uses it at round 1 (median) with an average hop of 1.3 squares, where it never improves much; the lift is negative in 3 of 5 cells (-4.2* square Solo). Cadence plus "not at the first turn" are the levers; a longer hop (4 -> 6) was already measured by B2 (no change) and by the B1 / B2 runs below.
- Đổi Vận is the strongest single-roll tool per use only because it is recharged every lap (2.8 uses); its value per use ($174 per roll, expected, $479 when it improves) is lower than +-1's, which is the numeric proof that **frequency, not range, makes Đổi Vận the strongest skill (lift +4 to +16 pp)**.

### 3.3 Where the weak ones are (summary, quantitative)

Weak = |lift| inside the noise in every cell **and** at most ~5% of V0 per seat-game: hoancot, bequan, nhatban, thienhang, hoathach, nguctrung, cuucung, dihinh, phongtoa, tauhoa, tietlo, phongan, cankhon, dinhthan, diavong (small positive hex Solo +2.9*), tamlinh, dongsinh, tamhuu, songlong. Negative: sucdia (-2 to -4). Medium: kimdan (+1 to +4), thienco (+1 to +2.4, up to +7 with cadence), dieuthu (+1.4 to +3.9). Strong: **mailo (+7 to +11 in every cell), thoikhong (+4 to +16)**, which B2 already flagged (decisions §2-§4: mailo-toll-6 and the thoikhong variant wait for V5).

### 3.4 What the bot does and what it cannot do

- Cannot (design, not bot): hoancot / nguctrung / thienhang / nhatban rarely trigger (§2.2 finding 3).
- Does badly (V5): spends dice and attack skills in the first 5 rounds; never uses dihinh in 65% of the games where it is legal; keeps bequan / hoathach for a low-cash situation that comes in 22-36% of the games only.
- Unknown until V5: the value of a perfectly timed use (the board model gives the upper bound: +-1 is worth $850 late); whether a smart player would find a better use for tamhuu (0.17 uses) or dihinh.

## 4. (c) Tempo over the game

### 4.1 Proxies (all measured per round, over the games still running at that round; end of round `r`)

| Proxy | Definition |
|---|---|
| Money stakes | rent paid in the round / total cash of the table; rent per turn ($); tax and salary per round |
| Property market | transactions per round = new buys + upgrades + takeovers + auction wins + sales |
| Bankruptcy hazard | bankruptcies per round per game |
| Lead changes | P(the richest unit at round r differs from the richest at r-1); net worth, individual in Solo, team sum in Team |
| Wealth gap | Gini of net worth; leader share of the total; (1st - 2nd) / total |
| **Decided-ness** | P(the unit that leads at round r wins the game) = p(r); 1 - p(r) is the room left for a comeback |
| Skill activity | activations per round; event share of rounds with an event running |
| End hazard | P(the game ends in the round) |

Excitement is **rising stakes with an open outcome**: I read it as high rent / cash and bankruptcy hazard, frequent lead changes and a low p(r) late in the game. A game can be fast (everyone busts at once) and boring (the winner was known at round 15): both axes are reported.

### 4.2 hex Solo long (`data/pace-hex-solo-L.md`, `data/tempo-*.csv` has every round; units alive 5)

| Metric (bins of 5 rounds) | 1-5 | 6-10 | 11-15 | 16-20 | 21-25 | 26-30 | 31-35 | 36-40 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| games at risk (first round of the bin) | 3000 | 3000 | 2994 | 2943 | 2601 | 1808 | 980 | 408 |
| P(game ends in the round) | 0% | 0% | 0.3% | 2.4% | 7.0% | 11.5% | 16.1% | 18.2% |
| turns per round | 5.1 | 5.7 | 5.6 | 5.3 | 4.5 | 3.9 | 3.4 | 3.0 |
| rent paid / total cash | 1.2% | 5.9% | 13.1% | **16.3%** | 13.6% | 11.6% | 9.7% | 8.1% |
| rent per turn ($) | 49 | 173 | 317 | 397 | 386 | 383 | 367 | 324 |
| property transactions per round | 4.0 | 4.5 | 3.3 | 2.6 | 2.0 | 1.8 | 1.6 | 1.4 |
| bankruptcies per round per game | 0 | 0.002 | 0.032 | 0.090 | **0.107** | 0.094 | 0.084 | 0.054 |
| P(leader changes) | 30% | 26% | 22% | 16.5% | 11% | 8.6% | 7.8% | 6.7% |
| Gini of net worth | 0.10 | 0.13 | 0.20 | 0.30 | 0.40 | 0.47 | 0.52 | 0.54 |
| leader share of wealth | 25% | 27% | 31% | 38% | 45% | 50% | 56% | 59% |
| **P(leader at round r wins)** | 29% | 36% | 47% | 57% | 62% | 67% | 69% | 83% |
| skill activations per round | 1.02 | 0.40 | 0.58 | 0.68 | 0.60 | 0.49 | 0.42 | 0.34 |
| event running | 32% | 48% | 48% | 47% | 48% | 48% | 47% | 49% |

(Fair share with 5 players is 20%; p(r) near 30% at round 5 means the early leader is a weak predictor.)

square Solo long: rent / cash peaks at 20% (rounds 11-15), bankruptcies 0.117 per round (16-20), leader changes 31% -> 5%, **p(r) 35% -> 71% at round 20 and 78% at round 30**, Gini 0.57 at the end. hex Team 4 (2 units): rent / cash 11%, p(r) 59% -> 80% (round 25) -> 93%. hex Team 6 (3 units): p(r) 39% -> 64% -> 85%. Full tables for all cells: `data/pace-*.md`.

What the curves say:

1. **The game does not accelerate towards the end; it sags after round 20.** Rent stakes peak at rounds 16-20 (16% of the table's cash, $400 per turn) and fall by half; property transactions fall from 4.5 to 1.4 per round (the market is sold out by round 15); lead changes fall from 30% to 7% per round; wealth concentrates (Gini 0.1 -> 0.54, leader share 25% -> 59%).
2. **The outcome is mostly known by round 20.** The leader at round 20 wins 57-62% of the hex Solo games (4-6 players), 71-74% on the square board, 77-79% on Team 4 (59% on Team 6); at round 30 67%, 78-82% and 83%. The bankruptcy hazard peaks at rounds 21-25 (0.107 bankruptcies per round per game, about one every nine rounds) and then declines because there are fewer players left: turns per round fall from 5.7 to 3.0, so the rounds get **shorter and emptier**, not more tense.
3. Skill activity is front-loaded (§2.2): 1.02 activations per round in rounds 1-5 against 0.34 in rounds 36-40.
4. Events are a constant background (a running event 48% of the rounds from round 6, one chance of 80% every 5 rounds, 3 rounds long) and do not escalate; they change rent by x2 or x0.5 on part of the board, not the pace (proposal C4 measured: no effect on any tempo metric).
5. **End-aligned view** (games that lasted 20+ rounds, k = rounds before the last round; `data/pace-hex-solo-L.md`): for games ending by Landmarks the market is busy until the end (transactions 3.3 -> 1.8 per round, rent / cash stays at 12-14% until the last 2 rounds, bankruptcy hazard 0.1 per round), the leader changes in 6-20% of the rounds and the leader holds 33% -> 51% of the wealth at the end. For the 5% of games that go to the limit the picture is a stalemate: leader share 48% -> 61%, lead changes 4-11%, 1.2-1.7 transactions per round, rent / cash 8-13%: the closing rounds of a limit game are the quietest of the game.
6. Skills on or off changes none of this (hex Solo long: bankruptcies 1.36 vs 1.44, p(r) at round 20 61% vs 62%).

### 4.3 Money turnover

Rent is the only large flow (111 M in 3,000 games, i.e. about $37,000 per game on tables that start with $12,000 to $36,000; revenge 1 M, tax to the bank 7 M, i.e. 6% of the rent), salary $230 to $380 per round table-wide, i.e. salary is **not** a late-game lever (it is 2-4x smaller than rent after round 10).

## 5. What the data support (summary)

1. Activations: once-per-match skills fire once, 90% of them before round 10; the median game is 27 rounds, so the second two thirds of the game has almost no skill activity. The limit, not the bot, is the cap (aggressive / tactical / Team Player seats use 1.7-1.9 active skills against 1.5 for the base bot).
2. Impact: only mailo and thoikhong matter (and kimdan a little); an attack skill moves 1-5% of V0 per use. +-1 is valuable as a decision ($850 late, rent removed 93%) but is used when it is worth a quarter of that; range changes (+-2, +-3) add only 12-15%.
3. Tempo: stakes peak at rounds 16-20 and then decline; the game is 57-62% decided at round 20 (hex Solo) and 70-80% in the other cells; lead changes and transactions halve between rounds 15 and 30; the closing of a limit game is the quietest phase.
4. A 40-round limit is almost never reached: acceleration rules attached to the limit ("last 8 rounds") affect 5% of the games at long and 33% at mid; rules attached to the **round number** (from round 15 or 20) affect all games.

## 6. Limits and what I could not measure

- Base bots only; Hard has no skill logic; V5 will change timing and targeting of every number in §2-§3.
- Preliminary numbers: single-cell lift intervals are +-3 pp, per-seat position tables have 1,100-1,500 seats per cell; multiple comparisons as in §0.3.
- The board model of §3.2 is an upper bound for a perfect user and a value model with one stated assumption (10% of price for a buy opportunity); it ignores the effect of the position change on later turns. Rolls that go to Côn Đảo by three doubles and flights are not evaluated. Ownership is read after the commit (a Hacker takeover on landing is the only difference).
- Round counter semantics (§0.5); "decided-ness" is conditional on games still running; it rises mechanically at the end of a limit game (the leader at the last round wins by definition), so compare it between variants, not with 100%.
- I did not measure real-time duration (animation, human thinking); turns per round is the only proxy of speed.
- I did not measure any engine-only mechanism (cooldown inside the registry, scaling by round, mechanism changes of a skill, redistribution at bankruptcy, auction pressure): they are listed in `proposals.md` with an estimated size, and the ones that could be emulated (a harness recharge, patched copies of the engine) are marked as emulations.
