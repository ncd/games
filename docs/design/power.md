# Throw power (ENG-9)

Status: decided 2026-12-25 (owner: "co", the aim was too strong). Engine constants `POWER_SD = 1.5` (was 3.75 in D19, 1.75 for a day), `POWER_MIX = 0` in `tycoon-hex/engine.js` (generated into `tycoon2/engine.js` by `node tycoon2/build.js`), exported next to `rollTotalDist`.

## Mechanic

A throw by power (hold the ĐỔ button, 0..1) aims at the total T = 2 + 10 x power. `pairWeights(power)` weights each of the 36 ordered pairs by `exp(-(a+b-T)^2 / (2 POWER_SD^2))`, scales the doubles so a double stays 1/6 (a brief 2026-12-26 attempt to free them was reverted by the owner; `POWER_SD` is 1.75 since that day), then mixes in a plain 2d6 throw: `P = (1 - POWER_MIX) x bell + POWER_MIX x 1/36`. `rollPair` draws from it and `rollTotalDist` (used by the Hard bot, V5c) integrates it, so both follow the constants. Golden and every plain throw are unchanged (no power = plain 2d6).

## Why

V5c measured a Hard seat that aims (sd 1.5) at +28.4 pp (hex Solo), +34.9 pp (square Solo), +19.5 pp (hex Team 4) against one that does not (fair share is 25 / 33 %). The owner wants aiming to stay rewarded but worth about +8..+10 pp.

## Data (balance/powerlift.js, seed 9201, 4 players, 1 Hard seat vs 3 built-in, skills OFF, paired, lift in pp with 95 % CI)

Run as `NCD_POWER_SD` was a temporary lab hook, now removed; to repeat, set the two constants and run `node balance/powerlift.js --board tycoon2:hex --games N --seed 9201 --players 4 --seats-new 1 [--opts '{"mode":"team"}']`.

| setting | games | hex Solo | square Solo | hex Team 4 | mean |
|---|---|---|---|---|---|
| sd 1.5 (old, V5c, seed 9101) | 800 | +28.4 [23.7, 32.9] | +34.9 [30.2, 39.3] | +19.5 [15.0, 23.9] | +27.6 |
| sd 2.0 | 400 | +22.0 [15.6, 28.1] | +32.0 [25.7, 37.9] | +16.3 [9.8, 22.5] | +23.4 |
| sd 3.0 | 400 | +14.0 [7.7, 20.1] | +13.8 [7.0, 20.3] | +14.3 [7.8, 20.5] | +14.0 |
| sd 1.5 + mix 0.5 | 400 | +15.8 [9.1, 22.3] | +19.8 [13.2, 26.1] | +12.8 [6.2, 19.2] | +16.1 |
| sd 4.0 | 400 | +5.5 [-0.8, 11.7] | +12.8 [6.0, 19.3] | +5.5 [-1.0, 12.0] | +7.9 |
| sd 5.0 | 400 | +2.5 [-4.0, 8.9] | +5.0 [-1.6, 11.5] | +5.5 [-1.3, 12.3] | +4.3 |
| **sd 3.75 (chosen)** | **1000** | **+6.2 [2.3, 10.1]** | **+11.6 [7.6, 15.6]** | **+8.5 [4.3, 12.7]** | **+8.8** |

Notes: 400 games give a CI of about +-6.5 pp, so the 400-game rows only bracket the answer; the owner cut the load to half (not run: sd 2.5 / 3.5, mix 0.3 / 0.7, 2000-game confirmation). Mixing 50 % plain throws is worth about the same as sd 3.0 (mean +16 vs +14), so a wider bell is the simpler knob. A first batch with an unconnected hook (the generated `tycoon2` engine was not rebuilt) gave identical numbers for every setting and was discarded.

Expected landing value gain of the aim per roll (`tycoon-bots/bench-power.js`, money of `landValue`, 16 games): hex 69 (was 222 at sd 1.5), square 97 (was 312).

## Feel for the human player (exact, from `rollTotalDist`; plain 2d6 in brackets)

| aimed total | P(exact) | P(within +-1) | mean total |
|---|---|---|---|
| 7 (power 0.5) | 19.4 % (16.7) | 51.9 % (44.4) | 7.00 |
| 5 (power 0.3) | 14.3 % (11.1) | 43.2 % (33.3) | 6.36 |
| 9 (power 0.7) | 14.3 % (11.1) | 43.2 % (33.3) | 7.64 |
| 3 (power 0.1) | 9.8 % (5.6) | 29.0 % (16.7) | 5.76 |
| 11 (power 0.9) | 9.8 % (5.6) | 29.0 % (16.7) | 8.24 |

At sd 1.5 aiming 7 hit 6..8 in 77 % of the throws (exact 30.6 %). The bar still pulls: low power gives small totals, high power gives large ones, the middle gives 7. But it is a lean, not a control: the far aims (3, 11) only reach their total once in ten throws, and the mean cannot reach the ends (aiming 11 averages 8.2).

## How to re-tune

1. Edit `POWER_SD` / `POWER_MIX` in `tycoon-hex/engine.js`, run `node tycoon2/build.js` (regenerates `tycoon2/engine.js`, `sw.js`).
2. Measure with `balance/powerlift.js` on the three boards (command above; 1000+ games, a lift CI is about +-4 pp at 1000 games). Target mean lift +8..+10 pp, never below +5 pp on a board.
3. Run `tycoon-bots/test/power.js` (it follows the constants; it checks the direction of the aim, not an exact power), golden, legal, team.
4. Update the feel table (`rollTotalDist(power).p`) and D19 in `team-skills.md`.
