# Analytics plan (GA4)

Implementation, privacy rules and the event table: "Analytics" in DEVELOPMENT.md. This file is the plan: what we want to learn.

## Questions and the data that answers them

| Question | Events and dimensions |
|---|---|
| Which game is used? Which pages are visited? | page_view with `game` / Content group (hub, gomoku, ludo, poker, amongus, thirteen, tycoon4, tycoon6, tycoon2) |
| Funnel: open -> start -> finish | game_open -> game_start -> game_end, per `game`, `mode`, `humans` (a game that starts but never ends = abandoned) |
| Rounds per game, how games end | game_end `rounds`, `win_type`, `bankruptcies` by `skills_on` and `mode` |
| Skill pick rate | skill_pick `skill` by `source` (lobby = deliberate pick; random and bot are not preferences) |
| Win rate per skill pair and per skill | skill_game `skill_a`, `skill_b`, `result` (real players only; solo vs team via `mode`) |
| Which skills are used, and are they blocked or reflected | skill_use `skill`, `outcome`, `round` |
| Win rate per character | char_game `character`, `result` (online, real players) |
| Solo vs team, hard vs normal bots, rooms vs local | game_start `mode`, `difficulty`; room_create / room_join counts |
| How many people hit the screen block | screen_blocked `reason`, w, h |
| Install and stability | pwa_install, js_error |

## Notes

- Real-player balance data supplements the Balance Lab simulations (docs/balance): skill_game compares picked pairs, with the caveat that humans choose pairs non-randomly (selection bias): prefer `source = random` rows for unbiased win rates.
- `skill` / `group` use stable slugs (tycoon-skills/skills.js), never the engine ids.
- No consent banner for now; EU traffic would need Consent Mode.
