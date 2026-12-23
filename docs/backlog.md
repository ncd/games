# Backlog

Ideas that are decided in principle but not scheduled. Move an item into a design doc and a roadmap when it is
picked up. Listed by priority, highest first; **Nightmare is last on purpose** (decision D16, 2026-12-23). The active
plan and its dependency graph are in [design/team-skills.md §11](design/team-skills.md#11-roadmap).

## PWA app for all games, landscape only on mobile

- Added: 2026-12-23. Status: architecture approved (see [design/pwa.md](design/pwa.md), milestones M0–M6), implementation
  **postponed on purpose**: gameplay work (Team Mode, skills, Balance Lab, Bot v2) comes first. Start with M0 when it is picked up.
- Goal: one installable PWA that opens without the browser address bar and lets the player pick any game of the
  repo (amongus, gomoku, ludo, poker, thirteen, tycoon, tycoon-hex, tycoon2), not only Tycoon.
- Landscape only on mobile (a future product decision, not a bug fix): portrait works today and stays until this
  item is done. The Tycoon pages already have CSS for both orientations and `mobile.js` is the portrait phone
  layout (`tests/mobile_ui.js`). The work would make landscape the only phone layout and then remove the portrait
  code once nothing uses it.
- Starting points found in the repo (2026-12-23):
  - `tycoon-hex/index.html` already has `viewport-fit=cover` and the `apple-mobile-web-app-*` meta tags (iOS
    "Add to Home Screen" is full screen). No web manifest or service worker exists in any game yet.
  - `orientation` / portrait / landscape code appears in `mobile.js`, `ludo`, `tycoon`, `tycoon-hex`, `tycoon2`,
    `thirteen`, `gomoku` pages; the root `index.html` is the natural game launcher.
- Open points to settle before work starts:
  - One shared manifest at the repo root (`start_url` = launcher) or one per game.
  - `display`: `standalone` (keeps the status bar) or `fullscreen` (Android only, hides status and navigation bars).
  - Manifest `orientation: landscape`, plus a "rotate your phone" overlay on iOS (it ignores the manifest field).
  - Safe-area handling (`env(safe-area-inset-*)`) for notch and home bar in landscape.
  - Service worker scope: cache the shell and assets for offline play against the computer; online rooms still need
    the server. Cache versioning on each build (`tycoon2/build.js` and the other generated files).
  - HTTPS hosting is required for install.
  - Landscape layouts for every game, in order of use; the Tycoon boards and player cards come first.
- Not blocked by, and does not block, the Balance Lab / skill work.

## Cleanup / protocol debt: the `mode` field of the Phong Tỏa `effect` step

- Added: 2026-12-23. Status: **protocol debt**, decided to keep for now.
- The `effect` step of Phong Tỏa (lock, S2-C) carries a field `mode` (`buy`, `upgrade`, `hack`, `takeover`, `tour`, `start`) that
  `docs/design/skills-engine-integration.md` §3.5 does not list. Either document it in §3.5 or remove it (the UI does not use it yet).
- Decide at the next milestone that touches the step protocol: S2-F or S2-H, or the UI step U2. Not part of S2-D; no code changed.

## Nightmare: a top difficulty level above Khó (Hard)

- Added: 2026-12-23. Status: **not planned, research only**.
- Nightmare is a **broader initiative**: a computer level clearly stronger than Hard. It is not the same thing as
  Monte Carlo. The old roadmap task V6 (short Monte Carlo rollouts on copies of the rules for big decisions:
  takeover, Landmark, auction, skill target) moved here as **one research candidate**, next to other possible
  directions (deeper lookahead on fewer decisions, opponent modelling, learned weights per character, …). None of
  them is chosen.
- Not on the critical path and not a release dependency. Nothing in the roadmap depends on it. No code, no
  difficulty button, no engine API and no hook is created for it. Bot v2 (Khó) is **not** made more complex to
  prepare for it: no copyable game state API, no search interfaces, no extra decision plumbing.
- Study it again only when both exist: (1) the browser benchmark of Hard (roadmap V9: decision latency p50 / p95 /
  p99 at normal CPU and 4× / 6× slowdown, timeouts, decision quality, Web Worker) and (2) a measured gap that Hard
  cannot close with rules and tuned weights.
- If any search-style technique is ever built, these are mandatory, not optional:
  1. a **compute budget** per decision (iterations / simulated turns, fixed and written down);
  2. a **timeout** (wall clock, checked inside the loop, so a slow phone cannot freeze the page);
  3. **best-so-far**: the search returns the best move found when the budget or timeout ends;
  4. **fallback to Hard**: if the budget is zero, the timeout hits before one full iteration, or anything throws,
     the move comes from Hard, so a Nightmare seat never plays worse than Khó or blocks the game.
  It would also have to run off the main thread (Web Worker) and be judged with the V9 numbers.

## Bugs and small fixes (not scheduled)

- **Hub `filters` element missing** (`/index.html`): the hub script calls `document.getElementById('filters')`, but the
  markup has no such element, so it throws `null.appendChild` at the end and the game-type filter bar does not work.
  Found during the Tycoon UI rework (2026-12-23); predates it. The rules block is in its own `<script>` and is not affected.
- **Follow-up checks of the Tycoon UI rework** (do at a suitable checkpoint): rerun `tests/mobile_ui.js` to the end (it
  stopped twice with `ERR_CONNECTION_REFUSED`; also see the one hang of `tests/tycoon_srv.js tycoon2:hex` seen with S3), and
  click the new 🏦 Vay tiền button (`#bLoan`) in a browser with loans switched on.
