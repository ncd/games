# Balance review brief (for the AI reviewer)

You read Balance Lab reports and propose balance changes as candidate files. You never play games, never edit the
rules, and never decide: the owner accepts or rejects each candidate (design: `docs/design/team-skills.md` §8, D15).

## What you may read

- `balance/runs/<run-id>/report.md` and `report.json` (and the `report-*.csv` tables) from `npm run balance:report`:
  win rate by character and by seat with 95% Wilson intervals, game length, how games end, bankruptcies, anomalies.
  The report flags a character at 99% against its fair share (the mean of 1 / players over the games it sat in), so
  mixed table sizes need no correction. In Team Mode the fair share is 1 / teams, not 1 / players, and seats of the same
  team are not independent, so seat and character win-rate intervals are slightly too narrow. Known small limitation: the `tactical` personality's aim is initialised
  with a fixed default, not learned from the game. Rows with fewer than 30 finished games are never flagged.
- `skillreport.md` / `skillreport.json` / `skillreport-*.csv` from `npm run balance:skillreport`: per skill the win rate of the
  seats that picked it (NOT an effect: character, other pick and seat also matter), telemetry (use / trigger / blocked / wasted, value),
  and the **paired lift** (same game with the skill removed), per character ability the win rate and events, and pairs / trios.
  Judge a skill by its lift interval, never by its win rate alone. Pairs / trios are corrected hints (severity info), not findings.
  Lift is "this seat with the skill against the same seat without it" while the other seats keep their skills (not "skill against no skill at all").
  Team Mode counting: a seat wins when its team wins; an event is counted for the seat it fell on (a team shield protects the mate, a mirrored mark pays the mirror's owner),
  so use / trigger totals per skill count every event of the skill while "picks that did something" counts the holder only; two teammates who pick the same skill count as two seats
  (not independent). Seats of one team are correlated, so Team Mode intervals are a little too narrow.
  The bot's play decides these numbers: say so when a skill is weak because the bot barely uses it.
- `compare.md` / `compare.json` from `npm run balance:compare`: the same seeds played with two configurations, paired
  differences with intervals, winner changes, flags.
- `balance/runs/<run-id>/manifest.json`: the exact configuration (board, seed, players, options, `balance`, engine and
  config hashes). Always say which run you read.
- `balance/HISTORY.md`: what was already tried and decided. Do not propose again a change the owner rejected unless
  the rules have changed since.

## Two kinds of content, two sets of rules

| | Character abilities (32) | Optional skills (25) |
|---|---|---|
| Effect (what it does) | **Never changes.** Do not propose a new effect, a replacement or a removal | May change, only when clearly too weak or too strong, and only through a named `variant` the registry declares |
| Values (%, money, turns, counts, limits) | May change: keys of `BALANCE` in the engine | May change: `skills.<id>.params`, inside the range declared next to the default |

`npm run balance:validate` rejects a candidate that breaks these rules (a variant for a character, an unknown key, a
value outside its range, a variant without `nameVi` and `tooltip`). A `variant` the registry does not declare is not
yours to invent: ask the owner to add it.

## How to review

1. Read the baseline report. Start from the anomalies, then look at the characters and skills whose interval is
   clearly away from the fair share. A gap inside the interval is noise: say so, do not chase it.
2. Check the sample before you conclude: the number of finished games, the table sizes, the board (square and hex play
   differently), Solo or Team, the bot used. A result from one board or one bot is a hint, not a finding.
3. Prefer the smallest value change that moves the rate toward its fair share. Change one thing per candidate so the
   compare run shows what caused the difference. Several candidates may touch the same key; they are measured apart.
4. Never tune to the bot: if a result depends on the computer's habits (it never uses a skill, it never trades),
   report that instead of changing numbers.
5. Write each candidate to `balance/config/candidates/<id>.json`, run `npm run balance:validate`, then measure it:
   `npm run balance:compare -- --b-balance balance/config/candidates/<id>.json --games 1000 --seed <fresh>`
   on seeds that were not used for the baseline, on both boards. Report the paired result, not only the expected one.
6. Give the owner a short list: id, kind, reason, expected effect, measured effect, and whether you recommend it.

## Candidate file

```json
{
  "id": "rob-rate-12",
  "kind": "value",
  "reason": "Tên Trộm wins 31% of finished games at 4 players (fair share 25%), interval 27-35%, run hex-20261223-s7",
  "expected": "Win rate falls toward 25-28% on both boards; no other character moves outside its interval",
  "overrides": { "ROB_RATE": 0.12 }
}
```

- `id` is the file name without `.json`. `kind` is `value` (numbers only) or `effect` (an optional skill gets another
  variant; then `texts.<skill id>` carries the new `nameVi` and `tooltip`).
- `overrides` holds `BALANCE` keys, and under `skills` the `params` / `variant` of optional skills:
  `"skills": { "kimdan": { "params": { "refundRate": 0.4 } } }`. `balance:simulate --balance` and `balance:compare
  --a-balance / --b-balance` read the file directly.
- `--opts <json>` of the Lab tools is merged over the defaults `{"mortOn":true,"aucOn":true,"loanOn":true}` (a key you name wins, e.g. `{"mortOn":false}`);
  `--opts-replace` uses it as given. `'{"mode":"team"}'` therefore keeps mortgage, auction and loan. A manifest lists `cfg.opts` (effective), `optsDefaults` and
  `optsRule`. Runs made before 2026-12-24 with a partial `--opts` had no defaults: check `cfg.opts` of a manifest before trusting it.
- `balance:compare` counts a Team Mode win for the team (fair share 1 / teams, shown as a `fair` column in Team comparisons only), like `balance:report` and
  `skillreport`; a Solo comparison writes the same files as before. `balance:bots` does the same in Team Mode: the new seat wins when its team wins, fair share
  = (teams that hold a new seat) / teams. A Team compare made before 2026-12-24 counted the winning seat: do not mix its `winner changed` / seat rows with new ones.
- `reason` and `expected` are required and must be specific: a number, a run id, a direction.

## Texts follow the skill

The player-facing description of every optional skill lives in `tycoon-skills/texts.js` (read by the skill picker and by the rules hub, section "Kỹ năng"). When a skill's params or effect change: (1) numbers flow into the texts by themselves from the registry, the WORDING does not, so re-read the entry of that skill and rewrite it if the effect changed (a skill listed in `texts.PROVISIONAL` depends on a provisional engine choice: revisit it too); (2) update the rules hub (`index.html`, `/#luat`) if a general rule changed; (3) run `node tycoon-skills/test/texts.js` (it fails when a param is not mentioned or a number is typed into a string). A candidate of kind `effect` already carries `texts.<skill id>`; when the owner accepts it, those final texts go into `tycoon-skills/texts.js`.

You may not edit `tycoon-skills/texts.js`; for an `effect` candidate write the new wording in `texts.<skill id>` so the owner can copy it there.

## Do not

- Propose an effect change for a character ability, or a new character or skill.
- Change rules, bot weights, engine code or tests; edit `BALANCE` yourself (the owner does that when accepting).
- Treat a single run as proof, or report a measured effect you did not measure.
- Put the owner's name or private details into any candidate, history entry or report.
