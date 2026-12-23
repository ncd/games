# Development notes

This repo started as a trimmed copy of https://github.com/hoangdieuctu/games (7 games + a WebSocket
relay). Since 2026-12-22 it is independent: **no more upstream syncs**. The last upstream commit
taken was `c4689568b1d0ea5908974c71b57d61637c48c37a` (2026-12-21); `tycoon-oct` was never taken.

## Online architecture (the server keeps the game)

- Every player, including the room creator, is a client of `server.js`. Each game has
  `engines/<game>.js` (room logic on the server; the Tycoon games share `engines/_tycoon_room.js`)
  and `<game>/engine.js` (rules shared by the browser and the server).
- Voice chat (amongus, tycoon games): WebRTC mesh, `ws-adapter.js` provides `peer.call()`; the
  server only relays signalling (`_t:'rtc'`). STUN only by default; set `ICE_SERVERS` (JSON array of
  RTCIceServer) to add TURN, served at `/ice.json`.
- Amongus: offline play still runs the old simulation in `index.html`, online play uses
  `amongus/engine.js`, so rules and bots exist twice.

## Tycoon games: one rule source

"Tycoon 4" = the square board (`tycoon/` and Tycoon 2 "Tứ Phương"); "Tycoon 6" = the hexagon board
(`tycoon-hex/` and Tycoon 2 "Lục Hợp"). A change for one board usually applies to both pages.

- **Rules:** `tycoon-hex/engine.js` (no DOM). **UI:** `tycoon-hex/index.html`. Edit these.
- **Generated, never edit by hand:** `tycoon2/engine.js`, `tycoon2/index.html`, `tycoon/index.html`
  (and the assets copied into `tycoon2/`). Run after every change to tycoon-hex:

  ```sh
  node tycoon2/build.js
  ```

  The build patches a few anchors; it stops and names the anchor if one is missing ("soft"
  anchors, help texts, only warn).
- Hand-written parts of Tycoon 2: `tycoon2/maps.js` (the two boards and their board-shaped
  constants), `tycoon2/t2.js` (board choice `?map=`, square geometry for the hexagon renderer),
  `tycoon2/t2-ui.js` (board picker), `engines/tycoon2.js` (room; the owner switches board in the
  lobby).
- `tycoon/` is the Tycoon 2 page locked to the square board (title "Cờ Tỷ Phú", room prefix
  `typhu2-vibe-`, storage keys `typhu.*` kept from the old game). `tycoon/engine.js` only points to
  the Tycoon 2 square engine.
- `tests/split_tycoon.js` was the one-off tool that cut `engine.js` out of the old single-file pages;
  it is no longer part of any workflow.

## Phone layout (`mobile.js`)

- `mobile.js` at the repo root, loaded with one `<script src="../mobile.js"></script>` just before
  `</body>` of `tycoon-hex/index.html` (tycoon and tycoon2 get it through the build).
- Portrait: tilted board, zoom with a camera following the active token, 🔍 overview, prices painted
  on the squares, player rows above and below the board. Landscape: zoom + camera between the two
  card columns. It only wraps global game functions (`setView`, `fit`, `renderPlayers`) and reads
  `G`, `MODE`, `proj`, `toB`…; if one is missing it switches itself off.
- Research notes: `docs/spikes/mobile-board-rendering.md`.

## Tests

```sh
node tests/tycoon_sim.js tycoon2:square    # all-computer games on a virtual clock (also tycoon, tycoon-hex, tycoon2:hex)
node tests/tycoon_srv.js tycoon2:hex       # server room
node tests/tycoon2_map.js                  # lobby board switch
node tests/tycoon_rng.js                   # seeded random: same seed replays the same game
node tests/tycoon_balance.js               # balance numbers as data (BALANCE, withBalance / forMap overrides)
node tests/tycoon_legal.js                 # legalActions = what the rules accept; decide hook plays computer seats
node tests/balance_cli.js                  # balance:simulate: same seeds => same games for any worker count, resume, replay
node tests/balance_metrics.js              # balance:report: Wilson CI, metrics, anomaly flags, report files
node tests/tycoon_team.js                  # Team Mode: hostile abilities and cards never hit a teammate
node tests/chk_scripts.js tycoon2/index.html   # inline scripts of a page parse
PLAYWRIGHT_CORE=<path>/playwright-core node tests/mobile_ui.js   # phone layout (needs Chrome)
PLAYWRIGHT_CORE=<path>/playwright-core node tests/team_ui.js     # Team Mode setup, lobby and online start (needs Chrome)
```

Server tests may need `NODE_PATH=<repo>/node_modules`.

## Balance Lab

- `balance/rng.js`: seeded random streams; plug into the rules with `T.setRng(makeRng(seed))`
  (`T.setRng(null)` restores the default). The real game never calls `setRng`.
- `balance/runner.js`: `runGame(T, { seed, seats, … })` plays one all-computer game of the real rules on
  a virtual clock; `botSeats(T, n, chars)`.
- `balance/simulate.js` (`npm run balance:simulate -- <options>`, `--help` lists them): plays N games with a
  per-game seed (`hash32(baseSeed/index)`, so any game replays alone) on `--board tycoon | tycoon-hex |
  tycoon2:square | tycoon2:hex`, in `--workers N` worker threads (default CPUs - 1; the result files are identical
  for any N). Output in `balance/runs/<run-id>/` (gitignored): `games.jsonl` (one line per game, in index
  order: seed, winner, how, round, turns, hash, characters, bankrupt seats `out`, step counts; not the full `G`) and `manifest.json`
  (settings, engine and balance hashes, git commit, counts, timings of each session). Running again with the
  same `--run-id` skips finished games and appends the rest (other settings or engine: refused).
  `--balance file.json` plays with balance overrides. Replay one game and check its hash:

  ```sh
  npm run balance:simulate -- --board tycoon2:hex --games 200 --seed 7 --players 2-6 --run-id demo
  npm run balance:simulate -- --replay balance/runs/demo --game 17     # MATCH / MISMATCH, exit code 0 / 1
  ```
- `balance/metrics.js` (pure functions) and `balance/report.js` (`npm run balance:report -- <run-dir> [--format md,json,csv]
  [--out dir]`, files go to the run dir by default): metrics from `games.jsonl`, written as `report.md`, `report.json` and
  `report-<table>.csv`, with a short summary on stdout.
  - Win rate per seat position (also per table size) and per character with a Wilson 95% interval and the fair share
    (mean of 1/players over the games played, so mixed table sizes and random characters are handled); games finished,
    decided or at the round limit; win-how distribution; game length (rounds, turns: mean with interval, median, p10, p90);
    bankruptcies per game, seat and character; step kinds per game and per turn. Win rates and length use the finished
    games; a game that ended by the round limit has `round` = limit + 1.
  - Anomalies (thresholds in `THRESHOLDS` at the top of `balance/metrics.js`): seat / character win rate whose 99%
    interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected,
    unfinished games, more than half the games at the round limit, unusually short / long games.
  - Old `games.jsonl` lines (before `out` existed) are still read and replayed; the bankruptcy columns then skip them.
- Balance numbers: `BALANCE` in `tycoon-hex/engine.js` (defaults); `T.withBalance(overrides)` /
  `Tycoon2Engine.forMap(key, overrides)` give an engine with other values.

## Computer players (Bot v2, in progress)

- `tycoon-bots/board-model.js`: landing probabilities of the real board (`TycoonBoardModel.of(T)`), test
  `node tycoon-bots/test/board-model.js`.

## Design docs

- `docs/design/team-skills.md`: Team Mode, Skill System and Balance Lab (decisions and roadmap).
