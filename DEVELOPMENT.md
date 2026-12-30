# Development notes

This repo started as a trimmed copy of https://github.com/hoangdieuctu/games (7 games + a WebSocket
relay). Since 2026-12-22 it is independent: **no more upstream syncs**. The last upstream commit
taken was `c4689568b1d0ea5908974c71b57d61637c48c37a` (2026-12-21); `tycoon-oct` was never taken.

## Online architecture (the server keeps the game)

- **Hosting (since 2026-12-30): Cloudflare Workers**, https://games.nguyencatdinhgl.workers.dev (Railway is retired). `cloudflare/worker.js` serves the static site from `cloudflare/public` (built by `cloudflare/build-assets.js`) and runs every room inside one Durable Object (`RoomHub`), using `hub.js`, the room logic shared with `server.js` (still used locally: `npm start`, and by `tests/tycoon_srv.js`). Deploy by hand: `cd cloudflare && npm run deploy`; automatically: `.github/workflows/deploy.yml` on every push to `main` (checks: generated pages in sync, skills unit tests, room server test) (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). Local preview: `cd cloudflare && npm run dev`. A voice TURN server goes in the `ICE_SERVERS` variable of the Worker. Empty rooms live only as long as the Durable Object stays in memory.
- Every player, including the room creator, is a client of `server.js`. Each game has
  `engines/<game>.js` (room logic on the server; the Tycoon games share `engines/_tycoon_room.js`)
  and `<game>/engine.js` (rules shared by the browser and the server).
- Voice chat (amongus, tycoon games): WebRTC mesh, `ws-adapter.js` provides `peer.call()`; the
  server only relays signalling (`_t:'rtc'`). STUN only by default; set `ICE_SERVERS` (JSON array of
  RTCIceServer) to add TURN, served at `/ice.json`.
- Tycoon hex rooms have 6 / 8 / 10 slots (`G.slots`, default 6; `G.open` = open seats in `joinOrder` order; the owner changes it with `{t:'cfg', slots}`).
  `hello.phone: true` (sent when `PHONE`, screen short side < 600) is stored as `seats[s].phone`; a phone is refused with `{t:'phone6', slots}` in a room with more than 6 slots,
  a slot raise is refused with `{t:'slotsNo', why:'phone', names}` while a phone is seated, a lowering with `{t:'slotsNo', why:'seated', n, have}`; `{t:'full', slots}`.
  The square board has no `G.slots`. Offline on a phone the setup sheet opens at most 6 seats. Tests: `tests/tycoon_skills_room.js` (section `[slots]`).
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
  anchors, help texts, only warn). `npm run build:check` runs the build and then `git diff --exit-code` on the three generated
  files: it fails when they are not what the build produces from tycoon-hex. It compares with the index, so run it on a tree where
  the generated files are committed or staged (a fresh checkout, CI); with unstaged edits it reports those edits as well. It depends
  on the Git index and is **not** an independent check of an unstaged working tree.
- **Rules text** lives in the root `index.html` (hub button "Luật Cờ Tỷ Phú", also `/#luat`), not in the game pages: it loads
  `tycoon2/maps.js` + `tycoon2/engine.js` on first open and fills the numbers / lists for the chosen board. In the game,
  create / online / mic / sound are in the "⚙️ Cài đặt" sheet (`#settingsSheet`), the show-prices toggle is a checkbox in the
  new-game and lobby sheets, and 😊 / 💤 / 🏦 are the `#quick` row above the player cards.
- Hand-written parts of Tycoon 2: `tycoon2/maps.js` (the two boards and their board-shaped
  constants), `tycoon2/t2.js` (board choice `?map=`, square geometry for the hexagon renderer),
  `tycoon2/t2-ui.js` (board picker), `engines/tycoon2.js` (room; the owner switches board in the
  lobby).
- `tycoon/` is the Tycoon 2 page locked to the square board (title "Cờ Tỷ Phú", room prefix
  `typhu2-vibe-`, storage keys `typhu.*` kept from the old game). `tycoon/engine.js` only points to
  the Tycoon 2 square engine.
- `tests/split_tycoon.js` was the one-off tool that cut `engine.js` out of the old single-file pages;
  it is no longer part of any workflow.

## Screen block (landscape, Full HD only; phones in landscape)

- Owner decision 2026-12-24 (D18): landscape on a Full HD (1920x1080 physical) or larger screen, no portrait (tablets included). Changed 2026-12-25 (D21): **phones held in landscape are supported** with their own compact layout (next section).
  One self-contained block (`MINSCREEN-BEGIN/END`, CSS + JS, just before `</body>` of `tycoon-hex/index.html`; tycoon and tycoon2 get it through the build) shows a full-screen
  overlay `#minscreen` (z-index above everything) and makes the page `inert` (plus swallowing keyboard / pointer events) while it is shown:
  1. `screen`: physical resolution `screen.width * devicePixelRatio` x `screen.height * devicePixelRatio` below 1920x1080 (max side >= 1900 and min side >= 1070 passes, either orientation).
  2. `rotate`: viewport not landscape (width <= height): "Vui lòng xoay ngang màn hình ...".
  3. `window`: supported screen but the viewport short side < 640 or long side < 1000 CSS px: "Cửa sổ trình duyệt quá nhỏ ...".
  A **phone** (short side of the real screen < 600 CSS px, `html.is-phone`) skips step 1 and `?fakescreen`; portrait shows `rotate` with a text for phones, and `window` only below 560 x 280 CSS px
  (a 360 px wide Android phone keeps about 280 px of height next to the browser bars; never while a text field has the focus, because the on-screen keyboard shrinks the window).
  It re-checks (debounced 120 ms) on `resize` / `orientationchange` and disappears by itself.
- `?minscreen=0` disables all blocks (sandbox, manual testing). `?fakescreen=WxH` pretends the physical resolution is WxH (tests).
  The browser tests switch the block off for every context with `window.NCD_MINSCREEN_OFF = true` (init script); `tests/ui_minscreen.js` covers the block itself.

## Phone layout (landscape only, D21)

- **Gate.** `PHONE` (`Math.min(screen.width, screen.height) < 600`, decided once in the `<head>` script of `tycoon-hex/index.html`, sets `html.is-phone`) and landscape. JS asks `phoneUi()`, CSS uses
  `html.is-phone` inside `@media (orientation: landscape)`. Nothing else may switch it on, so tablets and small desktop windows keep the normal UI. tycoon and tycoon2 get everything through the build.
- **Card** (`renderPlayers` + `phoneAvaIcons`, `phoneHoldRow`, `phoneMarksRow`): avatar, cash over worth, rank / 4 goals / held cards / marks and debts (only when there are any). Numbers without units; 🏝️ and 🤖 (and the
  team letter) sit on the avatar; 🏦 ⏳ 🚌 ✈️ are `.skd` chips, a tap shows the details in a toast. 7-8 seats drop the held-cards row, 9-10 seats the goal row too (both are in the player sheet).
- **Skills**: `skillPair()` = the two skills beside each card; on my own seat a lit one (`.can`) is used by a tap. `#skillBar` is hidden.
- **Camera**: `mobile.js` (repo root, `<script src="../mobile.js">`, precached by the service worker): zoom, follow the active token, drag, 🔍 whole board, buy prices. It wraps `fit()` only.
- **Notices** (`phoneCentre`): Cơ Hội / event / Gián Điệp cards, skill banners, labels, skill toasts and the page toast appear in the middle of the visible board box, shrunk to stay clear of the cards and skill pairs.
  Rings / icons tied to a square or token the camera does not show use the middle too (`phonePt`). A new notice must do the same.
- Test: `tests/ui_phone.js`.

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
node tests/balance_compare.js              # balance:compare: paired CI on known data, pairing checks, identical sides, real A/B with another balance
node tests/balance_bots.js                 # balance:bots: policy specs, per-seat policies, paired analysis on known data, mixed table on the real rules (no refused action)
node tests/balance_validate.js             # balance:validate: candidate files (fixed-ability / optional-skill rules), CLI exit codes, simulate plays a candidate
node tests/balance_personalities.js        # Lab personalities (L6): registered, deterministic, never refused, finish, pick skill actions with skills on
node tests/balance_team.js                # Team Player (T4): `team` policy in Team Mode games of 4 / 6 / 8 players (never refused, finish, deterministic), team records, team metrics / anomalies / report tables
node tests/balance_skillsim.js           # B0: skill simulation with the base bots (CI-size, ~5 s): invariants per game, coverage of every wired skill, same seed => same game for any worker count, legalActions universe on sampled states, every check fired on injected state faults (shows the checks can fire, not that engine bugs are found), Lab records / replay / report with skills (SKILLSIM_GAMES=n, SKILLSIM_SEED=s)
node tests/balance_plays.js              # Lab plays(G, s) per seat: builtin seats of a mixed table use skills, unchanged hashes (skills off, all builtin, all decided), worker count, resume / refusal
node tests/balance_skillsim_mut.js       # B0: 38 real engine mutations on a temporary copy of the source, each played by the checker (~2-3 min, not CI): 36 caught (9 of them cover the recharge cadence, 5 the P5 triggers; rare events use 1,500 games); the 2 missed are an equivalent mutant (a second mirror mark is refused anyway) and the lockedSeat guard (a lock is enforced twice)
node tests/balance_skillreport.js        # B1: skill / ability report (CI-size, ~4 s): statistics on known data (Wilson, Bonferroni, McNemar, paired lift), pairs / trios minimum-sample rule, ability events, plan purity, a skill that is off does nothing, resume, CLI (SKILLREPORT_GAMES=n)
node tests/tycoon_team.js                  # Team Mode: hostile abilities and cards never hit a teammate
node tests/tycoon_golden.js                # golden trace: all-computer games must equal the trace recorded before the skill hooks (see below)
node tycoon-skills/test/texts.js           # skill texts (tycoon-skills/texts.js): 26 ids, clean plain text, summary <= 90 chars, every registry param shown in the text and following overrides
node tycoon-skills/test/skills.js          # skill registry, picks, limits, marks, seals, traps, order of resolution, param overrides, metric events
node tests/tycoon_skills_invis.js          # Tàng Hình (ENG-3): every immunity (rent, ward, trap, toll, tax, Côn Đảo, cards, marks) and the no-takeover rule, 3 boards x Solo / Team, computers
node tests/tycoon_skills_hooks.js          # skill hooks of the rules (S2-C): turn start / round / lap, lock gates, zen, jumpTo, mateOf, doSkill, legalActions, fuzz
node tests/tycoon_skills_dice.js           # dice step of the skills (S2-D): reroll / +-1 / +k, final-dice consequences, retired jailExit mark, Ngục Trung on any double, built-in computer / AFK, fuzz
node tests/tycoon_skills_bot.js            # computer use of skills (S3): the simple rules per skill, games with random picks, strategic computer, skills off
node tests/tycoon_skills_room.js           # skills over the room (S3): skillsOn cfg, picks message, skill intent with seq anti-replay, go, forged / stale / replayed messages
node tests/tycoon_skills_move.js           # movement and path of the skills (S2-E): Địa Võng cut, Mãi Lộ tolls, Tiệt Lộ salary split, Súc Địa, fly exemption
node tests/tycoon_skills_rent.js           # rent, payments, cards and ownership of the skills (S2-F): Sốt Đất hot mark / Tẩu Hỏa / tickets, Cửu Chuyển / Tâm Linh after every forced payment, Thiên Hàng, Nhất Bản scan, trap / ward life cycle (no revival), owner-write sites
node tests/tycoon_skills_hot.js            # ENG-4 Sốt Đất: activation, used up by a foe's stop only (not by the owner, an ally, a pass-through), re-aim moves the mark, lock / seal, the Kiến Trúc Sư pull, the computer's pick (3 boards)
node tests/tycoon_skills_debt.js           # debt and bankruptcy of the skills (S2-G): Đồng Sinh -> Hoán Cốt -> debt -> insure -> bankruptcy (2^3 matrix x 3 tiers x rent / loan due), sellValue mark, instant bankruptcy at full value, mark cleared at the four exits
node tests/tycoon_skills_p5.js            # P5 (skills-engine-integration §9.13): Lộc Trời on the salary (net of Siêu MC / Tiệt Lộ, jump = no salary, params), Sưu Tầm Sinh Lời levels (partial, first / later completion, uses cap, lost and won back, foe takeover, seal, Team, groups of two, uses 1 = the old skill), Ngục Trung only on doubles in seeded computer games
node tests/tycoon_skills_recharge.js      # recharge cadence (P1, skills-engine-integration §9.12): a spent use returns 8 rounds later (4 from round 20; control skills 10 / 5), `recharge` step + telemetry, Lab params, skills off / empty picks, computer reads the charges
node tests/tycoon_skills_hoancot_bug.js    # Hoán Cốt debt invariant (owner report 2026-12-24): never bankrupt or stuck while cash + the full-value sales cover a marked debt (sale orders, loan, mortgage, loan due, 400 random debts per board); documents the single-use rule (second debt at 50 %) and the always-accepted bankrupt action
node tests/tycoon_skills_s6.js             # S6: Di Hình (12: listing, swap, landing, mirror / shield, limits, seal, Team / Solo, computer rule), formula table of skills 9 / 10 / 11, 102 seeded computer games with those skills (both boards, Solo and Team)
node tests/tycoon_skills_s7.js             # S7: Diệu Thủ (14: listing target x card type, take, even / odd cap, Thám Tử shields, mirror random card, shield, limits, seal, Team / Solo, computer rule), exact-formula pins of skills 13 / 15 / 16 / 2 / 20, 102 seeded computer games with those skills (both boards, Solo and Team)
node tests/tycoon_skills_s8.js             # S8: formula tables and edge cases of skills 17 / 18 / 19 / 21 (trap draw rule, freeze window, seal window, ward full rent, Team / Solo, interplay), seeded computer games with them (both boards; S8_GAMES=n sets the count, default 24)
node tests/tycoon_skills_s9.js             # S9: Team skills 22-25 (Tâm Hữu 25: listing, jump, no rent / salary, limits, seal, computer rule; formula tables and edge cases of Tâm Linh, Song Long, Đồng Sinh at 4 / 6 / 8 players, Team vs Solo), seeded Team games (S9_GAMES=n, default 18 per board)
node tests/tycoon_skills_aid_back.js     # ENG-6: Viện Trợ Đồng Đội both ways (forward unchanged, reverse pays / caps / rounds to 10, teammate poor / out / frozen / sealed, one aid per debt, order before Hoán Cốt and the debt step; 3 boards, 4 / 6 / 8 players)
node tests/tycoon_skills_hoanno.js         # ENG-5 / ENG-5c: Hoãn Nợ (26, ACTIVE: debt / turn windows, all debts at once, pending debt + payDefer, loan / mortgage interest pause and resume, non-reactivation, vanishing, bankruptcy, seal, freeze, Viện Trợ / Hoán Cốt / Hoàn Tiền / Chia Lộc, resync), 3 boards, Solo + Team, all-computer games
node tests/tycoon_skills_s5.js             # S5: Hóa Thạch (8, roll and debt windows, amount, limits, seal, computer rule), formula table of skills 3 / 5 / 6 / 7 / 8 / 1 / 4, 102 seeded computer games with those skills (both boards, Solo and Team)
node balance/hoanno-lab.js --board tycoon-hex --mode solo --players 2-6 --pairs 800 --seed 8401 --rounds 1,2,3   # ENG-5c: paired lift / trigger rate / bankruptcy rate of Hoãn Nợ for several `rounds` (docs/design/skills-engine-integration.md §9.16)
node balance/dieukhien-lab.js --board tycoon2:hex --mode solo --players 2-6 --pairs 600 --seed 8401 --balance balance/config/candidates/dieukhien-turns-2.json,balance/config/candidates/dieukhien-recharge-8.json --power-aware   # ENG-7: structural result and paired lift of Điều Khiển (27); the lift is ~0 against builtin computers by construction (they never aim by power); --power-aware is skipped until Hard seats send a power (V5c)
node tests/tycoon_skills_ctrl.js            # ENG-7: Điều Khiển (27): the server throws for the target (power dropped in every form, extra roll, jail), turns=2, targets, Khiên / Phản Đòn, Tàng Hình, bankruptcy, resync, room path
node tests/chk_scripts.js tycoon2/index.html   # inline scripts of a page parse
PLAYWRIGHT_CORE=... node tests/pwa.js      # PWA: hub manifest + icons, the 4 pages load pwa.js, service worker, hub link stays in the window, new-version update, offline load, ws / api never cached (browser, own server on 3731 + proxy 3732)
node tycoon-skills/test/sandbox.js         # skill sandbox scenarios (no browser): every scenario of the 27 skills x 3 boards x 3 target foes runs through the real engine and meets its expectation
PLAYWRIGHT_CORE=<path>/playwright-core node tests/ui_sandbox.js   # skill sandbox in Chrome: every scenario of the 27 skills through the real UI path on the hex page (5 pages in parallel), a subset on the other pages, 768x1024 / 834x1194 layout, production page without the sandbox, nothing stored, no WebSocket
PLAYWRIGHT_CORE=<path>/playwright-core node tests/ui_minscreen.js  # the screen / rotate / window block (needs Chrome)
PLAYWRIGHT_CORE=<path>/playwright-core node tests/ui_phone.js  # phone in landscape: cards, skill pairs, camera, centred notices (needs Chrome)
PLAYWRIGHT_CORE=<path>/playwright-core node tests/team_ui.js     # Team Mode setup, lobby and online start (needs Chrome)
PLAYWRIGHT_CORE=<path>/playwright-core node tests/status_xss.js  # player names in the status line are text, never HTML (needs Chrome)
```

Server tests may need `NODE_PATH=<repo>/node_modules`.

## Installable app (PWA)

Only the **hub** (`/`, "Kho Game") is the installable app. The games (`/tycoon/`, `/tycoon-hex/`, `/tycoon2/`) have no manifest of their own: they open inside the hub's app window (the hub links are plain same-scope relative links, no `target`), and they still play in a normal Chrome tab with the same URL and code. Target screens stay Full HD+ landscape (manifest `orientation: landscape`).

- **Files.** One `manifest.webmanifest` in the root (name and short name "Kho Game", `display: standalone`, `scope` = `start_url` = `id` = `./` (relative, resolves to `/`), theme `#0d0818`, background `#05030a`, icons `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`). One service worker `sw.js` at the site root (scope `/`), registered by `pwa.js`. The hub links the manifest; the game pages only load `<script src="../pwa.js">` (one line in `tycoon-hex/index.html`, copied to `tycoon/` and `tycoon2/` by the build) so the worker also runs, and the update chip also shows, when a game is open inside the installed app.
- **Strategy.** HTML, JS, JSON, the manifest: network first, the cache answers only when the network fails. Icons, images, audio, fonts (Google Fonts): cache first. Never touched: non-GET, `/ws` (rooms), `/api`, `/ice.json`, other origins, range requests. The cache key is the path without the query, so `?map=` / `?minscreen=` variants share an entry; pages are precached as `/tycoon-hex/` and `/tycoon-hex/index.html` (the hub links use the second form). Offline: the hub, the pages and a game against the computer work; rooms need the network and fail the way they do without a connection.
- **Version stamp.** `node tycoon2/build.js` (last step, `scripts/pwa-build.js`) rewrites the block between `BEGIN/END GENERATED` in `sw.js`: `BUILD` = first 12 hex of a SHA-1 over path + bytes of every file of the app (the pages, the scripts they load, `tycoon-skills/`, `tycoon-bots/`, `tycoon2/*.js`, the manifest, the hub icons, sounds, voices, sorted by path) and the `PRECACHE` list. Same inputs give the same stamp (build twice: no diff); any changed byte gives a new `sw.js`, so a new cache `ncd-games-<BUILD>`; `activate` deletes every other `ncd-*` cache (only the font cache `ncd-fonts-v1` stays). **Always run the build after editing any file of the app**, otherwise browsers keep the old stamp (network first still serves fresh files while online, but the offline copy and the update chip lag). `npm run build:check` includes `sw.js`.
- **Update chip.** A new worker waits (no `skipWaiting` on its own, a game in progress is never reloaded under the player); `pwa.js` shows the chip "Có bản mới — bấm để tải lại" top right, a click posts `SKIP_WAITING` and the page reloads once the new worker controls it. The browser looks for a new `sw.js` on every navigation and when the tab becomes visible again.
- **Tests and dev never register it.** `pwa.js` does nothing (and unregisters an old worker) with `?nopwa=1`, `?sandbox=1`, `?minscreen=0` and in automated browsers (`navigator.webdriver`, so every Playwright run is unaffected); `?pwa=1` forces it on (only `tests/pwa.js` and manual checks need it; `nopwa=1` still wins). `tycoon2` rewrites its URL to `?map=…`, so open it by hand when testing the worker there.
- **Icons.** `PLAYWRIGHT_CORE=... node scripts/gen-pwa-icons.js` renders the three manifest icons, `icon.png` and the two favicon PNGs from the SVG constant at the top of the script (the single source of the art; it also rewrites the SVG favicon link of `index.html`; headless Chrome, no new dependency). The PNGs are committed; run it only when the art changes, then rebuild.
- **Precache = what the games need.** html pages, runtime scripts (page `<script src>`, `tycoon-bots/worker.js`, lazy `tycoon-skills/sandbox.js`), hub icons, manifest (29 files, 2.72 MB; was 31 files, 2.73 MB). Dev tools (`tycoon-bots/bench*.js`, `bench.html`, `icons-preview.html`, `*.test.*`, balance, docs, tests) are excluded by `DEV` in `scripts/pwa-build.js`. Sounds / voices / art are not precached: cache-first on first use.
- **Final identity values (owner decision 2026-12-25).** The name is "Kho Game" everywhere (hub `<title>`, heading, `apple-mobile-web-app-title`, manifest `name` / `short_name`); `theme_color` `#0d0818` (= hub `<meta theme-color>`), `background_color` `#05030a` (= hub `--void`), both unchanged by the new art (it sits on `#0d0818`). Icons = new art (a gold tile with a dark play triangle over a tilted cyan tile, flat colours, no text) as `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (art at 66 % on `#0d0818`), plus hub `icon.png` (180, apple-touch), `favicon-32.png`, `favicon-16.png` and the inline SVG favicon. The hub has no 門 logo any more. `lang` vi, landscape standalone.
- **Sub-path deploy.** `start_url`, `scope`, `id`, icon paths, the sw registration (`pwa.js`, next to itself) and the precache list (`./…`) are relative, and the worker's `/api|/ws|/ice.json` bypass follows its own base, so the PWA part works under `/sub/`. The game server itself still assumes the site root (`ws-adapter.js` opens `/ws`, fetches `/ice.json`; `server.js` serves `/api`), so a sub-path deploy needs a proxy that also maps those to the root, or it stays at `/` (the supported setup). `tests/pwa.js` checks that the manifest and the precache use no absolute paths.
- **HTTPS.** Service workers and installing need a secure context: HTTPS in production, `http://localhost` is exempt for testing. Over plain `http://<LAN ip>` the pages still play, but there is no worker, no offline and no install icon (`pwa.js` returns quietly). A deploy behind a TLS proxy must pass WebSocket upgrades on `/ws` and serve `/sw.js` without a long `Cache-Control` (the browser re-checks the worker script itself, but a CDN in front should not pin it).
- **Install from Chrome.** Open the hub, `http://localhost:3000/` (or the HTTPS site), click the install icon at the right end of the address bar (or menu, "Cast, save and share", "Install page as app"). It opens in its own window; choosing a game there stays in that window. Uninstall: `chrome://apps`, right click.

Lighthouse-style manual checklist (Chrome DevTools, Application panel; do not add Lighthouse as a dependency):

1. Application, Manifest: no errors or warnings, "Installability" shows no issue; name, short name, start URL, scope, theme / background colours, orientation landscape, the three icons render (the maskable one under "Maskable icon" preview, the art stays inside the circle).
2. Application, Service workers: `sw.js` activated and running, scope `/`; tick "Update on reload" while developing.
3. Application, Cache storage: `ncd-games-<BUILD>` plus `ncd-fonts-v1`; no `/ws`, `/api`, `/ice.json` entries; after a rebuild and reload the old `ncd-games-*` cache is gone.
4. Network, "Offline": reload `/tycoon-hex/` (and the hub `/`), the lobby loads and "Ván mới" with computers starts and plays; room / online buttons may fail but nothing throws in the Console.
5. Rebuild (`node tycoon2/build.js`), keep the tab open, reload once: the chip "Có bản mới — bấm để tải lại" shows; click it, the page reloads on the new build.
6. Installed window: the hub opens standalone (no address bar), landscape, correct title and icon in the dock / taskbar; "Offline" / "Online" on a game card opens the game in the same window; in the lighthouse "PWA" audit (Lighthouse panel, Chrome only, run by hand) "Installable" passes.

## Balance Lab

- **`SKILLS_IN_LOBBY` (index.html, rules script).** The rules hub tells players that skills are switched on in the lobby and that each player picks 2 (and the Team section says Team skills are picked). The flag defaults to `true` because the skill picker (U0) merges together with the rules unit; it must be `true` ONLY when the picker is merged. If the rules land without the picker, set it to `false`: the lobby sentences are hidden and the Kỹ năng section is shown as a preview. Check it in the merge checklist of the picker.
- **Skill recharge (P1).** Every skill that used to be once per match has `per: 'recharge'` (registry `limit` = `{ per, n: uses, every, late, from }`, params `rechargeRounds` / `rechargeLate` / `lateRound`, default 8 / 4 / 20, control skills and thienco 10 / 5 / 20, thoikhong 7 / 4, diavong 12 / 6): a spent use returns `rechargeRounds` table rounds after the round of the use (`rechargeLate` when that round is `lateRound` or later), never more than `uses` stored. `G.skills.pl[s].used` still counts every use; the clocks are in `rc[id].q` = one `{ at, due }` per spent charge, each charge recharges independently (created at the first use). The round change (`skillRound`) emits `{ k: 'skill', id, s, outcome: 'effect', what: 'recharge', n }` per returned charge (UIs that do not know it ignore it) and the telemetry kind `recharge`; `SK.nextCharge(S, seat, id)` tells the badge when. Tests that need a spent skill use `tests/lib_recharge.js` (`exhaust`, `refill`) instead of writing `used`. Rule and table: `docs/design/skills-engine-integration.md` §9.12; the limit wording of the texts is generated from the params.
- **Skill texts must not go stale.** `tycoon-skills/texts.js` (UMD, `TycoonSkillTexts.get(id, { params, registry, v0 })`) holds the player-facing description of the 27 skills; the picker and the rules hub (`index.html`, section Kỹ năng, lazy-loaded with `tycoon-skills/{skills,icons,texts}.js`) read it. Numbers are interpolated from the registry, so a param change flows in; a change of EFFECT needs the wording edited by hand (and `texts.PROVISIONAL` lists entries that rest on provisional engine choices). Checklist when accepting a Lab candidate: edit `skills.js` params / variant, update `texts.js` (an `effect` candidate carries the new wording in `texts.<id>`), update the rules hub if a general rule changed, run `node tycoon-skills/test/texts.js`.
- `balance/rng.js`: seeded random streams; plug into the rules with `T.setRng(makeRng(seed))`
  (`T.setRng(null)` restores the default). The real game never calls `setRng`.
- `balance/runner.js`: `runGame(T, { seed, seats, … })` plays one all-computer game of the real rules on
  a virtual clock; `botSeats(T, n, chars)`. `opts.skills` (`true` or `{ picks: 'random' | 'none' }`, also `--opts` /
  `cfg.opts` of `simulate.js`) switches the optional skills on: `G.skills` / `G.skillsOn` exist, the picks come from the
  random stream `'skillpick'`, and the engine hash then includes `tycoon-skills/skills.js`. Skills off (the default) adds no key to `G`, no draw,
  no step. A skills game plays differently only when a skill is used: since S3 the built-in computer uses its picks by simple rules (`botSkillPick`), so a game
  with random picks is no longer the skills-off game (skills on with empty picks still is, and the golden test only requires the random-picks games to finish).
  `onMetric(event)` (optional) receives the skill metric events `{ id, seat, kind, value }` of the run (engine telemetry sink, see the Skills section).
  With skills on, the config hash of a run (`manifest.configHash`) also covers the effective skill params (`manifest.skillsHash`,
  `skillsEffective`; the registry written canonically, so key order and explicit defaults do not matter); skills off keeps the old hash.
- **Golden trace** (`tests/tycoon_golden.js`, data in `tests/golden/<board>.json`): the guard of every change to the rules. It plays
  58 all-computer games (tycoon-hex, Tycoon 2 square and hex; Solo and Team, 2-6 players, several seeds, option sets and
  characters) through `runGame` and compares them with a trace recorded from the engine before any skill hook existed: result and
  Lab hash, draws per random stream (counted through `T.setRng`), and a hash chain over every commit event and the whole `G`
  after it (every 16th link stored; two short games stored in full). Bot names are stripped (they are shuffled with
  `Math.random` at load). It also plays the same games with skills on and empty picks, which must give the same trace apart
  from `G.skills` / `G.skillsOn`, and checks the S2-B scaffolding (loading, the reserved `skills` key of `withBalance` /
  `forMap`, `freshGame` picks, Lab hash and replay). `node tests/tycoon_golden.js record` rewrites the files: only do that
  when a rule change is meant to change the games, and say so in the commit.
- `balance/simulate.js` (`npm run balance:simulate -- <options>`, `--help` lists them): plays N games with a
  per-game seed (`hash32(baseSeed/index)`, so any game replays alone) on `--board tycoon | tycoon-hex |
  tycoon2:square | tycoon2:hex`, in `--workers N` worker threads (default CPUs - 1; the result files are identical
  for any N). Output in `balance/runs/<run-id>/` (gitignored): `games.jsonl` (one line per game, in index
  order: seed, winner, how, round, turns, hash, characters, bankrupt seats `out`, step counts; not the full `G`) and `manifest.json`
  (settings, engine and balance hashes, git commit, counts, timings of each session). Running again with the
  same `--run-id` skips finished games and appends the rest (other settings or engine: refused).
  `--balance file.json` plays with balance overrides. `--opts <json>` (freshGame options, e.g. `'{"mode":"team"}'`) is MERGED over the Lab
  defaults `{"mortOn":true,"aucOn":true,"loanOn":true}` (since 2026-12-24; before, it replaced them and `'{"mode":"team"}'` silently played without
  mortgage / auction / loan): name a default to switch it off (`'{"mortOn":false}'`), or pass `--opts-replace` to use `--opts` exactly as given. One helper
  (`resolveOpts` in `simulate.js`) serves simulate, compare (`--opts`, `--a-opts`, `--b-opts`, `--opts-replace`, `--a-opts-replace`; a side taken from a run dir keeps
  its options as they are), bots and skillreport (always adds `skills: true`). The manifest keeps `cfg.opts` (effective), `optsDefaults` and `optsRule`
  (`merge` | `replace`). A default switch must be a boolean (`"mortOn":"false"` is an error). The config hash does not contain the options (it covers files, balance and skills); the settings check of a resume does (whatever the order of the keys; the stored order is defaults first, then the keys given), so a run dir made
  with the old replace rule is refused with a message that names `--opts-replace` (continue it with the same `--opts` plus the flag, or use a new `--run-id`).
  Replay one game and check its hash:

  ```sh
  npm run balance:simulate -- --board tycoon2:hex --games 200 --seed 7 --players 2-6 --run-id demo
  npm run balance:simulate -- --replay balance/runs/demo --game 17     # MATCH / MISMATCH, exit code 0 / 1
  ```
- `balance/skillsim.js` (`npm run balance:skills -- --games 500 --seed 1`, `--help`; B0 and the harness part of S2-H): all-computer games with skills on, Solo and
  Team, on tycoon-hex / tycoon2 square / tycoon2 hex, played by the built-in computer, the strategic bot and the Lab personalities (random = fuzz player), pick
  flavors all / dense / engine / mirror. Checks per game (violation codes in the file header): no refused action, finish, skill money against the step `money` fields and
  the telemetry (bank money created by Cửu Chuyển, Thiên Hàng, Nhất Bản, Tâm Linh, Hóa Thạch), cash never negative, limits (recharge cadence: a charge is never early or late, each returned charge has its step and event; lap / group / once per turn),
  marks and seals expire, no orphan trap or ward, fullSale only in its debt, `legalActions` = accepted actions on sampled states, same seed => same hash (`--determinism k`,
  `--workers n`). Coverage: each wired skill fires, is blocked (aimed at a foe) and is wasted (mark skills a mirror turns back); unwired skills are listed only
  (`--require-coverage` fails on gaps). `--game i` replays one game with every violation. Exit 1 on a violation. Lab records of a run with skills on (`simulate.js`)
  carry `skills: { picks, stats }` (seat -> id -> kind -> { n, value }), `computeMetrics` adds `skills` and the report a skills table. Known limits: the
  strategic bot never activates a skill (`usesSkills: false` in `balance/policies.js`; every other policy has `usesSkills: true`). The Lab passes the controller option `plays(G, s)` per seat when the skills are on (`Policies.makePlays`, used by `simulate.js` and `skillsim.js`): a seat of `builtin` / `default` (no decide function) is not decided and uses the built-in skill rules even at a table with bots, every seat with a decide policy stays decided. A mixed table of both kinds adds `|plays` to the config hash and `playsPerSeat: true` to the manifest, so a skills-on run dir of the older behaviour is refused on resume; per-game hashes stay identical for skills-off, all-builtin, no-policy and all-decided tables (only skills-on mixed builtin + bot tables change). Of the run-dir config hash only runs WITHOUT a policy keep it: every run with a policy is refused on resume (`policies.js` / `personalities.js` are hashed); `skillreport.js` runs are refused through their lab hash too (`tests/balance_plays.js`). Money: every amount that a skill step or a
  sale step declares must be written to that player's cash in the same commit (cash writes are logged through accessors on `G.pl[s].cash`), so a passive that pays more than
  it says is caught; rent, salary, cards and purchases are not audited. Usage limits are also counted from the step log alone; per-commit checks cover windows, Súc Địa
  distance, Di Hình swap, Diệu Thủ card conservation and sale prices. A game over `--max-commits` / `--max-ms` is a `stuck` violation. `locked-buy` is guarded twice in
  the engine and never fires in real play; it is only exercised by an injected fault.
- `balance/skillreport.js` + `balance/skillstats.js` (`npm run balance:skillreport -- --board tycoon2:hex --games 1000 --seed 7 --players 2-6 --lift all`, `--help`; B1): per-skill table
  (picked, finished, win rate of the seats that picked it against the fair share with Wilson CI, use / trigger / blocked / wasted, value per use / trigger, share of picks that did
  something), **paired lift** (the same game played again with one skill removed from one seat: same seed, table, characters, picks, bots; Newcombe interval + exact McNemar via
  `balance/compare.js`; `--lift n|all` skills per game), per-character-ability table (win rate vs fair share, events from the steps: 27 rules / 27 event kinds for 24 characters in `ABILITIES` of `skillstats.js`; the 8 characters mc / boss / fairy / tourist / rich / diva / chef (always-on modifiers) and partier (no step of its own) have no event, so win rate only), pairs (two picks), character + skill and trios (character + both picks) with a minimum
  sample (`--min-combo`, default 30) and one Bonferroni correction over all rows tested in the three tables; flags use the anomaly shape of `metrics.js` (combos are `info` only). `--skills a,b,..` limits the pick pool so
  pairs get enough games. Writes `balance/runs/<run-id>/{games.jsonl, lift.jsonl, manifest.json, skillreport.md, skillreport.json, skillreport-<table>.csv}`; resumable; `--report <dir>` rewrites the report. The manifest holds a schema version and a hash of `skillreport.js` + `skillstats.js`; a run made by another version is not resumed.
  Picks are drawn uniformly by the tool (explicit picks), skills off runs and existing records are untouched. Status: B1 is done for the wired skills (`T.SKILLS_WIRED`
  plus the hooked passives, all 26 since ENG-5; a skill that is not wired is listed with 0 picks).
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
- `balance/compare.js` (`npm run balance:compare -- <options>`, `--help` lists them): plays two configurations over the SAME
  per-game seeds and reports the paired differences B - A. A side is a run dir (`--a <dir>`, nothing is played) or settings that
  are simulated into `<compare dir>/a` or `/b`: shared options (`--board --games --seed --players --chars --max-round --cash --opts
  --balance --workers`) plus per-side ones (`--a-balance file.json`, `--b-balance`, `--a-cash`, `--a-opts`, `--a-max-round`, same for b). A side
  played from settings starts from the other side's run dir when that is given. Files go to `balance/runs/<compare-id>/`
  (`--compare-id`, `--out`; an existing compare dir is resumed): `compare.md`, `compare.json`, `compare-<table>.csv` and the sides `a/`, `b/`
  (replayable like any run).

  ```sh
  npm run balance:compare -- --board tycoon2:hex --players 2-6 --games 500 --seed 7 --b-balance candidate.json
  npm run balance:compare -- --a balance/runs/base --b balance/runs/candidate
  ```
  - Before anything is compared the pairing is checked: same game indices, and for each game the same seed, table size and
    characters on the same seats (the board, base seed, players and characters of both sides must also match). Games of A and B drift
    apart once the change matters, so the pairing mostly fixes the table setup and the early dice; the intervals use the paired
    differences either way.
  - Per metric, B - A with a paired interval: win rate by character and by seat (Newcombe's paired interval, exact McNemar p-value,
    lost / gained wins), finished rate, mean rounds and turns, bankruptcies per game (paired differences, normal interval), and the
    number of games where the winner changed. Win rates and length use the games finished on both sides.
  - Flags (`THRESHOLDS` at the top of `balance/compare.js`): the 99% interval of a character / seat row (32 characters at once) or the 95%
    interval of a single metric excludes 0, for rows with at least 30 paired games.
  - `comparePaired(recsA, recsB, { roster, thresholds, pair })` is pure (no I/O): two arrays of game records plus the fields that must match;
    it throws when they are not the same games. `balance/bots.js` feeds it records played with different `decide` policies.
- `balance/policies.js`: registry of computer policies for the seats of a simulated game: `builtin` (decide = null, today's
  computer) and `strategic` (`tycoon-bots/strategic.js`). A spec is `name`, `name:{"weight":value}` or `name:weights.json`
  (unknown policies, weights and wrong types are rejected; a weights file is resolved into the spec, so a run keeps the weights).
  A later bot adds itself with `register(name, { defaults, files, make(T, weights) })`. `simulate()` takes an optional
  `policy: { base, alt, alts }` (not a CLI option): every seat plays `base`, `alts` seats play `alt`, and which seats rotates
  with the game index so every seat position holds `alt` equally often. Records of such runs also carry `policies` (the policy
  of each seat) and `refused` (decide actions the rules refused); the manifest `cfg.policy` and the engine hash (which then
  includes the bot sources) cover them. Runs without `policy` are unchanged, and old runs and replays still work.
- `balance/bots.js` (`npm run balance:bots -- <options>`, `--help` lists them): measures a bot against another on the same
  games. For the same per-game seeds it plays a baseline table (every seat `--old`) and a mixed table (`--seats-new` seats `--new`,
  default 1, the others `--old`), rotating the new seat by game index. Options: `--new strategic --old builtin
  [--new-weights file.json] [--seats-new k]` plus the table options of simulate.js (`--board --games --seed --players --chars
  --max-round --cash --opts --balance --workers --out`, `--run-id`). Files in `balance/runs/<run-id>/`: `bots.md`, `bots.json`, and the
  tables `base/`, `mixed/` (replayable with `simulate.js --replay <dir>/mixed --game i`); a short summary goes to stdout.

  ```sh
  npm run balance:bots -- --board tycoon2:hex --games 1000 --seed 1 --players 4 --new strategic --old builtin
  npm run balance:bots -- --board tycoon2:square --games 500 --new 'strategic:{"horizon":6}' --seats-new 2
  ```
  - Win rate of the new seat(s) against the fair share (Wilson interval must exclude it); lift = the old policy at the same
    seat in the same game (baseline) vs the new policy (mixed), paired (Newcombe interval, exact McNemar p-value); game length
    (rounds, turns) and bankruptcies per game from `comparePaired`; bankruptcy rate of the new seat; winner changes; games
    finished; refused actions (must be 0, the CLI exits 1 otherwise). Win rates and length use the games finished in both tables.
  - The strategic bot is slow (about 100 ms a game, built-in 12 ms): 1000 games per board take about 15 s with the default workers (11 CPUs).
    `--new builtin --old builtin` is an A/A check: both tables are identical and the lift is exactly 0.
- `balance/personalities.js` (L6, registered in `balance/policies.js`): the Lab personalities, selected like any policy
  (`--new aggressive`, `--old random`, `tactical:{"reserve":100}`; weights in the spec, sources in the config hash). `default` = today's
  computer (same as `builtin`), `random` = the fuzz player of B0 (a uniformly random legal action, 90% of the time among the turn-moving
  ones; weights `skillRate`, `mix`), `aggressive` (buys / builds everything it can pay, takes over whenever it can pay), `conservative` (big
  cash reserve, builds to level 2, never takes over, repays loans early), `investor` (builds to landmarks, buys tours, takes over only to
  complete or break a group), `tactical` (buys for colour groups, blocks a foe's group, upgrades a complete group, aims skills at the
  richest foe). Weights of the rule-based ones: `skillRate reserve maxLv tours tourReserve takeover takeoverReserve groupFocus repayKeep`.
  They decide only the visit (buy / build / tour / takeover), repaying and skills; everything else is `null` = the built-in computer.
  With skills on they choose a `{ t: 'skill', ... }` action from `legalActions` (a skill chosen uniformly, then its option / target) with
  chance `skillRate` (capped at 0.9 so the turn goes on), and every personality passes the dice step. No state: chances come from a hash of
  the game state, so the same seed gives the same game for any worker count. They are styles, not strong players: 300 hex 4p games against the
  built-in computer (seed 1, one seat) gave lift aggressive +3.3 pp, investor -11.3, tactical -18.0, conservative -23.0, random -24.7.
- `balance/team.js` (T4, registered in `balance/policies.js` as `team`): the Team Player personality for Team Mode. It leaves a colour group the
  teammate started (`yieldGroup`; monopoly win is per player), buys an open group, its own or one that blocks a foe, takes over only to complete its
  group or break a foe's, aims a skill that can target the teammate at the teammate (`aid`, Team skills) and any other at the richest foe.
  Weights: `skillRate reserve maxLv tourReserve takeoverReserve yieldGroup aid`; everything else is the built-in computer. It cannot gift (outside
  `legalActions`). Team Mode runs: `--opts '{"mode":"team"}'` (merged over mortOn / aucOn / loanOn) with `--players 4|6|8` (one size per run; the square
  board 4). Records then carry `teams`, `winTeam`, `teamWorth`; seat / character win rates count the team win (fair share 1 / teams); the report has
  a "Team Mode" section (`win_by_team`, `team_by_players` CSV): win rate per team number and table size (team 0 plays first), teams with both
  members bankrupt, round-limit share and mean margin; a team number whose 99% interval excludes the fair share is flagged `team-win-high / low`.
  Test limits: `tests/balance_team.js` only counts how often a Team skill is aimed at the teammate; it does not confirm the real effect (the Team skills
  are not wired in the engine yet; B0 verifies that integration after S3). Gifting a teammate money is left to V4 (it needs a contract decision).
- `balance/validate.js` (`npm run balance:validate -- [file|dir ...]`, default `balance/config/candidates/`): checks candidate files
  before any game is played. A candidate is `{ id, kind: "value"|"effect", reason, expected, overrides, texts }`; `overrides` holds
  `BALANCE` keys (character abilities: numbers only, the effect never changes) and `skills.<id>.params|variant` (optional skills:
  values, or another effect through a variant the registry declares, with `nameVi` / `tooltip` in `texts`). It rejects unknown keys,
  out-of-range values, a `kind` that does not match the content and an `id` that differs from the file name, then builds the three
  engines with the overrides. Exit 0 = valid, 1 = invalid, 2 = usage. `--balance` of simulate / compare accepts a candidate file.
  `balance/REVIEW.md` is the brief for the AI reviewer; `balance/HISTORY.md` records the decisions (first applied entry: banker-rate-25, `BANKER_RATE` 0.025 since 2026-12-24; its candidate file moved to `balance/config/candidates/applied/`, which `balance:validate` does not scan: an applied candidate equals the default and would be a no-op).
- Balance numbers: `BALANCE` in `tycoon-hex/engine.js` (defaults); `T.withBalance(overrides)` /
  `Tycoon2Engine.forMap(key, overrides)` give an engine with other values. The overrides may also carry one reserved key `skills`
  (`{ "<skill id>": { "params": {…}, "variant": … } }`, validated by `withSkillParams`; unknown balance keys are still rejected);
  `T.SKILLS` is the skill registry the engine uses.

## Computer players (Bot v2, in progress)

- `tycoon-bots/board-model.js`: landing probabilities of the real board (`TycoonBoardModel.of(T)`), test
  `node tycoon-bots/test/board-model.js`.
- `tycoon-bots/strategic.js`: the strategic policy (`make(T, { weights })` returns `decide(G, s, legal)`). It decides buy / build /
  tour / takeover and the picks (festival, free upgrade, attack cards) from the board model, plus the money decisions: debt (pay;
  else a loan or a mortgage first, the lowest interest per money raised, then sell or auction the square whose income and value I
  miss least) and loans / mortgages (repay and redeem by its own thresholds). Côn Đảo (`jail`: rent and tax expected on a normal turn
  against the salary share and the value of a free turn) is implemented but off: it did not win more (see the measurements at the top of
  the file). Everything else is `null` = the built-in computer plays. Every decision has a weight switch (`picks`, `debt`, `repay`,
  `jail`) so a variant can be measured against the current one. `decide.bidMax(G, v, A)` is the auction bid cap (value of the square to
  me, never above cash - `bidKeep`); auctions are not turns, so the controller has no hook for it and the bots still bid with
  `botAucMax` (see V3 in the design doc).
  Quick checks: `node tycoon-bots/test/strategic.js [games]` (never refused, games finish, the seat decides visit / debt / roll steps),
  `node tycoon-bots/test/liquidity.js` (hand-made states: never pays a fee it cannot afford, borrows the smallest covering package,
  mortgage before sale, repays only with spare cash, bid cap). Measure a change with the Balance Lab (`npm run balance:bots`). To
  compare two variants of the bot directly, run both with the same `--seed --games` and diff the new seat's wins game by game (both
  mixed tables share the table setup): that interval is 3-5 times tighter than the difference of the two lifts.
- Hard skill picks (V5d): with skills on, a Hard ('Khó') computer draws its 2 skills at random like a Thường one (engine stream `skillpick`, seeded; hidden skills
  excluded, team skills only in Team Mode). Seats flagged `seats[s].skillsDistinct` (set by `newLocalGame`, `engines/_tycoon_room.js`, `balance/simulate.js` for policies
  with `picks`) never get the same pair as another flagged seat (up to 5 redraws). The old fixed pair is a Lab option: weight `skillPicks` / `skillPicksTeam`
  of the strategic policy (`''` = random, the default; `'thoikhong,mailo'` = the V5a pair); `TycoonStrategicBot.pickSkills` returns null when random.
- Hard and three more skills (V5e): `tycoon-bots/strategic.js` has expected-value rules for Tàng Hình, Hoãn Nợ and Điều Khiển (weight `v5e`, `false` = the V5d built-in fallback). Điều Khiển is only used on foes that aim (Hard seats are recognised by the seat flag `skillsDistinct` / `hard` or `G.botHard`, humans count 0.6, built-in computers never). Lab: the strategic weight `skillForce` (a skill id) gives that seat the skill + a random second one in `balance/simulate.js`; `node balance/powerlift.js --skill <id> --with 'strategic:{"skillForce":"bequan"}' --without 'strategic:{"skillForce":"bequan","v5e":false}'` measures V5e vs V5d with usage. Test: `node tycoon-bots/test/skills_v5e.js [games]`.
- Hard in a Web Worker (V9): `createController` takes an optional `decideAsync(G, s, legal)` -> Promise<action | null> next to the unchanged
  synchronous `decide`; it wins when both are given. The controller applies the answer only if the game is still at the same `G.seq`, turn and
  controller (a late answer is dropped, `stop()` drops pending ones); a rejection or null = the built-in computer. `tycoon-bots/worker.js` runs
  `strategic.js` on a snapshot (never touches the page's game); `tycoon-bots/async.js` (`TycoonAsyncBot.make({ worker, sync, timeoutMs, map })`)
  adds the timeout (400 ms in the page), worker error handling (the worker is dropped for good) and the fallback to the synchronous bot. The page
  (`hardDecide` in `tycoon-hex/index.html`, so also tycoon2/ and tycoon/) creates the worker lazily on the first Hard decision; without Worker
  support (or on a blocked `file://`) Hard just runs synchronously as before. Tests: `node tycoon-bots/test/async.js` (success, timeout, error,
  stale, fallback), `node tycoon-bots/test/worker.js`.
- `plays(G, s)` (optional controller option, default true when a `decide` / `decideAsync` hook is given): whether the hook serves seat `s`.
  `decided(s) = seatAuto(s) && hook && plays(G, s)`. A decided seat never gets the built-in skill rules (`botSkillPick`), even when the hook
  answers null at a step; any other computer seat is plain: `autoAct` does not ask the hook, it plays with `botAct` and `botSkillPick`, and
  `openDiceStep` stops it at the dice step only when `botSkillPick` wants a dice skill. The page will pass `plays: g => !!(hardBot && g.botHard)`.
  The Balance Lab (`runGame`) passes `plays` through; omitted = every seat is decided (unchanged). Worker contract: `worker.js` loads
  `tycoon-skills/skills.js` before the engine (Web Worker and worker_thread); an exception inside it answers `{ id, error: true }`, which
  `async.js` counts in `stats.errors` and answers with the synchronous bot for that turn; `{ id, action: null }` still means "the bot declines,
  the built-in computer plays". After a failed `init { map }` the worker answers error to every decision and never loads another map's engine.
  If the async chain throws inside `autoDone`, the seat is played once by `botAct` (no loop) instead of staying stuck.
- `node tycoon-bots/bench.js [--games 40] [--timeout 100] [--slow 1,4,6]` (V9, Node proxy): decision latency p50 / p95 / p99 (worker_thread round trip),
  main-thread cost, CPU and heap per game, timeouts, fallback share and the paired lift against unthrottled Hard. Quick reference data only; the
  slowdown k is a model (latency x k). The real measurement is `PLAYWRIGHT_CORE=<path>/playwright-core node tycoon-bots/bench-chrome.js [--games 1000]
  [--boards hex4,square4,hex6] [--loads normal,contention] [--busy 6] [--skills] [--worker file.js]`: whole games through the page controller with `decideAsync` and a real Web
  Worker in Chrome, paired with the synchronous Hard bot on the same seeds; contention = N CPU-bound node loops while Chrome runs under
  `taskpolicy -c utility` (so main thread AND Worker are slowed), with a calibration of a fixed workload in both. Results and method:
  `docs/design/v9-benchmark-report.md`, raw data `docs/design/v9-data/`. `--skills` plays skills-ON games (random picks, even seats Hard, odd seats the
  built-in computer through the controller's `plays`) and adds uses / triggers / per-skill coverage and the differing seeds to each result row; a healthy
  run has identical = games and `stats.errors` = `fallbacks` = 0. `--worker <file>` serves another file as the page's Worker (a control, e.g. a copy without
  the skills.js load kept outside the repo: it must show errors / fallbacks).

## Skills (S1: logic and tests only, no UI)

- `tycoon-skills/skills.js` (UMD like `tycoon-bots/*.js`: browser global `TycoonSkills`, Node, server; pure, no `Math.random`, no
  clock; it does not call or change the engine, the hooks are S2). Only the 27 optional skills live here; character abilities
  stay in `BALANCE` of `tycoon-hex/engine.js`.
- **Registry** (`REGISTRY`, deeply frozen): per skill `id`, `num`, `name` (Hán-Việt), `nameVi` (approved, `docs/design/skill-names-vi.md`),
  `group`, `kind`, `limit` (`per` match / lap / group / none, `n`), `tags`, `window`, `target`, `teamOnly`, `hooks` + `prio` (order of
  §6), `params` (every number of §5 as data, with its declared `ranges`) and `variants` / `variant` (none yet).
  `withSkillParams({ <id>: { params, variant } }[, base])` returns a new registry and rejects unknown ids / keys / variants, non-numbers,
  non-integer counts and values outside the range (same idea as `withBalance`); `variant` can only name a variant the skill declares.
- **State** (`newState(reg, { mode, v0, picks })`, kept by the caller as `G.skills`, plain JSON): per seat the 2 picks, uses per
  limit (`used`, per-lap `lapUsed`, per-group `groups`), `laps` / `turns` counters, the once-per-turn flag of replace-the-roll skills and
  `fx` marks (freeze, lock, zen, seal, rentUp, salaryCut, shield, mirror, fullSale; freeze / lock carry `turn` and `last`); table-wide `traps` / `wards` per square, the
  bounded metric event log `events` with exact totals `stats`. Helpers change the state they are given in place:
  `validatePicks`, `canUse` / `why` / `spend` / `usesLeft`, `addMark` / `consumeMark` / `placeEffect`, `isSealed` / `isLocked` /
  `isProtected`, `tickTurnStart` / `tickLap` / `tickRound`, `scanTraps(…, rng)`, `randomCard(hold, rng)`, `paymentHooks`,
  `resolveTargeted` (user not sealed, target valid, mirror, shield, apply; never moves money or tokens), `metricEvent` / `record` /
  `drainEvents`. Chances take an `rng()` from the caller (the engine's seeded RNG in S2).
- **Same-kind marks (decision Q3, 2026-12-23).** A target that already carries the mark a skill would place (freeze, lock, seal,
  rentUp, salaryCut; a seat whose zen / mirror is already up; a square that already has a trap / ward) is an **invalid target**: the
  action is refused and **the use is not spent**. `why` / `canUse` / `spend` answer `'marked'` once `ctx.target` / `ctx.square` is given
  (the target is not known before that), and `resolveTargeted` returns `blocked: 'invalid', reason: 'marked'` before anything is spent
  (no trace in `S`). `placeEffect` still returns `false` for a second mark (defence in depth, and the one race that remains: an effect
  reflected by Càn Khôn onto an attacker who already carries the mark, where the use is spent and the engine records `wasted`).
  Shields stay unlimited.
- **Helpers for S2** (no engine hook calls them yet): `share(base, rate, unit = 1)` (the engine passes unit 10 = its `r10`; an amount that
  rounds to 0 does nothing), mark `jailExit` (max 1; retired by P5, the engine no longer places it), `groupNote` (P5, the per-group notes of Sưu Tầm Sinh Lời),
  `removeSquareEffect(S, square)` (property changed owner, Q4), `clearSeat(S, seat)` (bankrupt seat: drops its traps / wards, keeps its
  state, marks and stats), `placeEffect('songlong', { by, on: null })` (teammate out: only `by` gets the shields). `newState` takes `picks`
  with one entry per seat of the game (`null` = no skills; the engine passes length NS); readers and ticks (`hasMark`, `isLocked`,
  `isProtected`, `isSealed`, `why`, `consumeMark`, `removeMarks`, `tickTurnStart`, `tickLap`, `clearSeat`) treat a seat without state as
  "nothing there", writers that need a state (`usesLeft`, `spend`, `addMark`, `placeEffect`) throw. `usesLeft` / `canUse` / `why` / `spend`
  for `nhatban` (limited per colour group) throw without `{ group }` once the cheaper checks (not picked, sealed, window) pass: it is a
  passive skill, so `legalActions` never calls them without the group.
- **Engine side (S2-B, scaffolding only).** `tycoon-hex/engine.js` loads the module softly (the `TycoonSkills` global when the page has
  its `<script src="../tycoon-skills/skills.js">` line, else `require('../tycoon-skills/skills.js')`, the same path from `tycoon-hex/`,
  `tycoon2/` and `tycoon/`; a game without skills never touches it), exports `SKILLS` (registry in use) and `sk(G)` (the skill state or
  null), and `freshGame(…, { skills })` creates `G.skills` / `G.skillsOn` only when skills are asked for (see the Balance Lab notes
  above; a seat may carry `skills: [idA, idB]`, `null` = none). No page can switch it on.
- **Engine side (S2-C, lifecycle and activation skeleton; the dice step is S2-D, below; the other appliers come later).** Hooks, all behind `sk(G)`:
  `nextTurn` calls `tickRound` (H2) and, after the turn-start obligations (mortgage foreclosure, loan due, Chủ Ngân Hàng interest, bank event) and before the
  bus / flight / Côn Đảo block, `tickTurnStart` (H3: lock / zen end, a freeze skips the turn: no roll, no move, no action, the ticket is kept, the jail counter
  does not advance); `moveBy` calls `tickLap` when Start is passed (H7: seal, trap, ward, per-lap counters; passing Start never touches a freeze / lock / zen; the
  salary split and the path scan are S2-E); a locked seat (Phong Tỏa) gets no offer to buy / build / upgrade / take over (`land`, `pickOptsOf`, `doBuy` /
  `doBuyTour` / `doTakeover`, `legalActions`: H9-H11); a seat under Tàng Hình (ENG-3, ex Bế Quan / Ẩn Thân) is immune to everything on the road and at the destination during its move turn
  (`invisNow`: trap, toll, rent, ward, tax, Côn Đảo, takeover, card fines; table in `docs/design/skills-engine-integration.md` §9.15; the old "no money lost to foes until the next turn" is gone, `zenBlocks` is now the Luật Sư fine only). Helpers: `mateOf(G, s)`, `windowOpen(G, s, w, id)`, `okSkill` /
  `skillWhy(G, s, a)`, `jumpTo(s, i, steps)` (controller; a flight that never calls `moveBy`), `squareEffectOf(G, 'trap' | 'ward', i)`, `dropSquareEffects` /
  `dropSeatEffects` (Q4; called by the ownership-change sites since S2-F and by bankruptcy). **S2-E / S2-F must read traps and wards only
  through `squareEffectOf`**: it returns the entry only while the square still belongs to the player who placed it and that player is still in the game (a test
  pins that nothing else in the engine reads `G.skills.traps / wards`). The same criterion (`squareEffectLive`) decides whether an entry counts as "already there" when a
  seat places a trap / ward: an entry whose placer no longer owns the square or is out does not block the new owner, and the stale entries of that square are removed right
  before the new placement (the only cleanup S2-C does; S2-F / S2-G still dissolve on ownership change / bankruptcy). Decided 2026-12-23: an old entry must not come back to life if the original placer gets the square back, but the engine still revives it (no ownership-change stamp until S2-F; to fix there). `SKILLS_WIRED` lists the skills the engine can activate: 2, 13, 15, 16, 17, 18, 19, 20, 21, 23
  (they only place their mark / trap / ward / mirror / shield; consuming a trap, ward, rentUp or salaryCut is S2-E / S2-F). The others are neither listed nor accepted.
  - Intent `{ t: 'skill', id, target? | i? }` (`target` = a foe seat for 13, 15, 16, 18, 19; `i` = a non-mortgaged city or tour of the user for 17, 21; none for 2, 20, 23),
    through `apply` / `doSkill`. It is accepted exactly when `legalActions` lists it (window, exact operands, S1 `why`, Q3 invalid targets); a refused intent leaves no
    trace in `G`. Windows (engine `windowOpen`): own turn, step `roll`, not in Côn Đảo, no auction; a skill that replaces the roll (tag `replaces-roll`: 9, 12, 25; Tàng Hình (2) no longer carries it, ENG-3)
    only before the first roll, every other one before any roll, also the extra roll after doubles and the bus / flight ticket pick. Súc Địa, Di Hình and Tâm Hữu end
    the roll; the others (Tàng Hình among them) stay in the roll step.
  - Step `{ k: 'skill', id, s, outcome, … }`, `outcome` = `use` (a skill was activated: `on`, `i`, `blocked` = `mirror` / `shield`, `reflected`), `effect` (a placed mark acted:
    `what` = `frozen` / `lock` / `zen` / `invisible` (+ `waived`, ENG-3), `by`) or `end` (a mark, trap or ward ended: `what`, `why`, `i`); `money: [[seat, delta]]` when money moves (none of the S2-C skills
    moves money; the page's `moneyDelta` needs `case 'skill': return st.money || []` before a skills game can be shown, UI work). No metric value or kind is in a step.
  - **Telemetry** (decided 2026-12-23): the metric events `{ id, seat, kind, value }` (S1 `metricEvent`) go to an optional sink, `T.setTelemetry(fn | null)` (like `setRng`;
    `runGame({ onMetric })` installs it for one run and removes it afterwards, also on error). Nothing is written to `G.skills.events` / `stats` and nothing changes
    without a sink. The sink is global to the engine: code that plays copies of `G` (probes) should remove it meanwhile.
  - **Turn counts** (decided 2026-12-23): `params.turns = N` of Định Thân / Phong Tỏa covers the holder's next N complete turns, counted from the first turn that starts
    after the placement (marks carry `turn` = first and `last`). Tàng Hình (zen mark `{ turn: t, last: t + turns - 1 }`, ENG-3): `turns` = the number of the holder's own MOVE turns it covers, the one it is used in and the next turns - 1; it is consumed when the last of them
    passes (`SK.endTurn`, called by `nextTurn`). Passing Start and new rounds never cut these marks.
  - Q3, Q4, Q5, Q6, Q7, Q8, Q9, Q12, Q2 and S1 assumptions 5, 11 are followed as decided; Q10, Q11, Q13-Q18, the lock trigger, the step vocabulary, the expiry rules and traps on mortgaged properties are decided too (design document §8, §9.1). One gap is left: a trap / ward comes back to life on a buy-back, against the decision (§9.3; fix at S2-F / S2-G; tests named `PROVISIONAL` / `OPEN POINT`).
- **Engine side (S2-G, debt).** `debtAid` (H17 / H20: Đồng Sinh, then Hoán Cốt, before the `debt` step in `charge()` and before the selling loop in `loanDue()`), `sellValue` reads the owner's `fullSale` mark (`SELL_RATE` otherwise), `clearFullSale` at `doPayDebt` / `liquidate` / `insure` / `loanDue`; details and provisional choices in `docs/design/skills-engine-integration.md` §9.5.
- **Engine side (S2-D, dice step).** `doRoll` is split into `throwPair` (one throw: Ngộ Không's chance of a double, the even / odd loop), the commit of the throw and
  `resolveDice` (everything that follows the FINAL dice, in the old order: Ngộ Không's $50, Côn Đảo / doubles / triple doubles, Tay Đua x2, Vũ Công reverse, the move).
  Throw power (hold ĐỔ): `rollPair(power)` aims at 2 + 10 x power with a bell of spread `POWER_SD` (1.5 since 2026-12-27, was 3.75 in D19) mixed with `POWER_MIX` (0) of a plain 2d6; `rollTotalDist` gives the exact totals. Numbers, data and how to re-tune: `docs/design/power.md` (D19).
  With skills on, a seat that can still use a dice skill after the throw gets the waiting step `G.step = 'dice'` and `G.roll = { d, par, power, jail, stage, adj? }` (`stage` =
  the first stage still open: 1 reroll, 2 Thiên Cơ, 3 Ngục Trung; `adj` = the signed integer change of Thiên Cơ, present only after it was used at this step; the whole `G.roll` is
  deleted when the roll resolves): the throw is committed alone
  (the one `{ k: 'dice' }` step of the roll; the continuation never writes another one, so the Lab's `turns` metric is unchanged) and the rules wait for
  `{ t: 'skill', ... }` or `{ t: 'go' }` (`G.step = 'dice'` and the step kind `{ k: 'dice' }` are two namespaces, Q15). When no dice skill is left to use the roll resolves
  in that same commit. Skills (`SKILLS_WIRED` now also 10, 11, 4, `windowOpen(…, 'dice')`, `diceWhy`): Thời Không `{ id: 'thoikhong' }` rerolls both dice with the same
  throw power, no even / odd card, `P.rolls` counted once, never in Côn Đảo, step `{ k: 'skill', id, s, outcome: 'use', d }`; Thiên Cơ `{ id: 'thienco', opt: 1 | -1 }` changes
  the total by `opt * params.delta` (never below `params.minMove`; doubles stay doubles), step field `n` = the change; Ngục Trung `{ id: 'nguctrung', opt: 0..params.maxExtra }`
  adds `opt` squares, last stage, only for the first dice move after leaving Côn Đảo or on the jail roll that is a double; `opt` 0 uses no charge and writes no step. The
  adjusted total is what Tay Đua doubles and Vũ Công reverses. Thiên Cơ and Ngục Trung are only offered when a move happens (not on a jail roll that is not a double, not on a
  third double); Thời Không may be used even then (a reroll can undo a third double; a rerolled double on the third roll is still the island; `G.doubles` counts the final dice
  only). Stages only go forward (10 → 11 → 4). **Windows (decided 2026-12-23):** Thời Không and Thiên Cơ before EVERY valid roll of the turn, the extra rolls after doubles
  included (Thời Không never in Côn Đảo; once per lap / 1 per match still apply across the rolls); Ngục Trung (P5) is offered on any roll that is a double, the extra roll included (the first-roll window and the `jailExit` mark are gone). `windowOpen(…, 'dice', id)` and `diceWhy` hold the rules.
  `leftJail(s)` is the only place that clears `P.jail` (the five ways out: doubles, served time, Đại Xá, fee, card); until P5 it placed the `jailExit` mark of Ngục Trung, now it
  only clears the jail (Ngục Trung reads the dice: a double). `settle` and
  `botAct` know the step: the built-in computer and an AFK human continue with `go` (never a skill). A seat that only the built-in computer plays (no `decide` hook) is not
  stopped at all (its roll resolves in the same commit), so a skills game with the built-in computer is still the skills-off game (golden trace); a seat with a `decide`
  hook (Lab personality) or a human stops like any other. `stepMs`: a reroll lasts as long as a throw.
- **Skills over the room and the computer (S3).** Room (`engines/_tycoon_room.js`, shared by the three Tycoon games): cfg key `skillsOn` (owner, lobby; applied only when the
  engine has the skills module), lobby message `{ t: 'picks', ids: [idA, idB] }` (a seat's two picks, public in `G.seats[s].skills`; `ids: null` or `[]` clears them; invalid
  picks for the current mode are ignored, and picks that stopped being valid at the start, e.g. a team skill after Team Mode was switched off, are dropped so the seat gets random
  ones), the `skill` intent `{ t: 'skill', id, target?, i?, opt?, seq }` (accepted only when `seq === G.seq`; a stale, repeated or forged message changes nothing and sends nothing;
  only `id`, `target`, `i`, `opt` are passed on, the engine validates them) and `{ t: 'go', seq }` (same rule: missing or stale `seq` is ignored). A game started without `skillsOn` has no `G.skills` /
  `G.roll` (also after a restart). Computers: picks come from `freshGame` (random, stream `'skillpick'`); use is `T.botSkillPick(G, s)` (exported, deterministic, no random draw,
  returns an action of `legalSkills` or null): `botAct` asks it at the `roll`, `dice` and `debt` steps for a seat with no `decide` hook (computer, AFK human); a seat played by a `decide` hook (Hard, Lab personalities) never gets these rules and chooses its own skills (owner decision), and a
  built-in computer seat is stopped at the dice step only when it wants a dice skill (otherwise its roll resolves in one commit as before). Rules, in this order, each only
  for skills in `SKILLS_WIRED`: Càn Khôn Kính / Song Long (while a foe still has an attack or Tẩu Hỏa), Định Thân (a foe at least as rich as me, the richest), Phong Tỏa (a foe with
  a third of the starting capital), Phong Ấn (the foe with the most unused actives), Tiệt Lộ (a foe within one roll of Start), Tẩu Hỏa (the foe with most of my squares one roll
  ahead), Địa Võng / Cửu Cung (my dearest square a foe can reach), Hóa Thạch (cash below half the starting capital), Diệu Thủ (the most valuable card a foe holds: free 6, half 4,
  shield 3, jail 2, parity 2, the lowest seat first), Di Hình (swap with the foe on the dearest square I can buy), Tâm Hữu (Team Mode: jump to the teammate when its square is one
  I can buy), Tàng Hình (a heavy foe rent / trap / toll a roll away, `roadDanger` >= 8 % of my cash; the old rule, cash below a quarter of V0, stays as the fallback), Súc Địa (a hop onto a square I can buy); at the dice step Thời Không (a
  landing whose rent is a fifth of my cash or more), then Thiên Cơ / Ngục Trung (only when a landing is clearly better); at the debt step Hóa Thạch, always, before borrowing or selling. The
  rules of Hóa Thạch, Diệu Thủ, Di Hình and Tâm Hữu are provisional (S5 / S7 / S6 / S9 blocks of `botSkillPick`). Smarter use is V5. Tests: `tests/tycoon_skills_bot.js`,
  `tests/tycoon_skills_room.js`.
- **Skill UI (U0 + U1, decision D17; source `tycoon-hex/index.html`, generated pages by `tycoon2/build.js`, nothing to patch there: `../tycoon-skills/icons.js` resolves like `../tycoon-bots/async.js`).**
  Icons come from `window.TycoonSkillIcons` (colour + silhouette = skill group); the page adapter `SKI` falls back to a round numbered badge when the module is missing.
  *U0:* "Kỹ năng" on/off switch in Ván mới (`skillsMode`, store `typhu6.skills`) and in the online lobby (`{t:'cfg', skillsOn}`, also in `lobbyCfg()`); a picker sheet (`#skillSheet`: 6-group legend,
  25 icon buttons, name + effect in the info line and in the tooltip) opened from a chip on each human seat in Ván mới (`setupPicks`, store `typhu6.picks`) or on "Kỹ năng của bạn" in the lobby
  (`{t:'picks', ids}`; the other seats' picks show as small icons on their lobby row). Only implemented skills can be selected (page `SK_WIRED` = the engine's `SKILLS_WIRED`, the skills with an activation, plus the passives without a window that the rules run through hooks: all 26 today); the rest ("sắp có") and the Team skills outside Team Mode are shown disabled.
  Empty = random: offline the page picks 2 random selectable (wired, valid for the mode) skills for each human; computers get the engine's random picks; online the server's random pick (whole pool) applies.
  *U1:* `#skillBar` sits inside `#quick`, so `placeQuick()` keeps it clear of the cards; one icon-only `.sk-btn` per pick (title + aria-label = name, effect, status), classes `ready` / `idle` (not usable now) /
  `used` / `blocked` (sealed, "sắp có") / `target` (waiting for a target) / `passive`. What is usable comes from `legalActions(G, me)` (`t: 'skill'`), never from the page's own rules. A tap uses a targetless skill
  (`act('skill', a)`: `controller.doSkill` offline, `{t:'skill', ...a, seq: G.seq}` online); a targeted one sets `skSel` and shows the picker: foe cards (`.sk-tgt`, `data-s` on the cards),
  the squares through `paintPicks`, or option buttons in `#actions` (Súc Địa steps, Thiên Cơ +1 / -1, Ngục Trung +0..+3). Esc, the Huỷ button or a tap elsewhere cancels; `skSel` is dropped when `G.seq` moves.
  At `G.step === 'dice'` `#actions` shows a hint and "Đi tiếp" (`act('go')`, `{t:'go', seq}` online). Other seats' skill use is not animated yet (U2). Test: `node tests/ui_skills.js` (browser, see the header).
  Later in the same unit: the picker shows the full description from `tycoon-skills/texts.js` (`TycoonSkillTexts`, optional: without it the registry effect line is shown) and only the plain name `nameVi`; every seat card shows its 2 skills with their state (`skillMini`, also on the phone cards);
  board marks: gold land = tile tint (`GOLD_FILL`, no ⭐), owner = border colour with a thin dark rim (`.own-rim` / `.own-edge`), Team Mode = team letter badge (`.team-mark`) plus a dashed inner border on my team's land (`.team-edge`); one away toggle (`#bAway`) replaces the "Tôi quay lại rồi" button;
  the controller gets `plays: g => !!(hardBot && g.botHard)` so a Thường computer keeps the built-in skill rules and only Khó is a decided seat. `tests/ui_skills.js` also fails when the generated pages are stale and sweeps the four pages for Hán-Việt names.
- Tests: `node tycoon-skills/test/skills.js`, `node tests/tycoon_skills_hooks.js`, `node tests/tycoon_skills_dice.js`, `node tests/tycoon_skills_move.js`, `node tests/tycoon_skills_rent.js`, `node tests/tycoon_skills_debt.js`, `node tests/tycoon_skills_s5.js`, `node tests/tycoon_skills_s6.js`, `node tests/tycoon_skills_s7.js`, `node tests/tycoon_skills_s8.js`, `node tests/tycoon_skills_s9.js`, `node tests/tycoon_skills_bot.js`, `node tests/tycoon_skills_room.js`.

## Skill sandbox (U2 prep)

An offline test bench to watch the activation animation of any of the 25 skills without playing a match (owner request 2026-12-24). Code: `tycoon-skills/sandbox.js`
(UMD: pure scenarios + a browser part), loaded **lazily**: the pages only carry a settings button (`#bSandbox`), the functions `sandboxOpen()` / `let sandboxLoading` (a dynamic
`<script>` injection) and one regex test of `location.search` at boot. Without `?sandbox=1` and without the menu entry the script is never loaded, there is no `TycoonSandbox`
global, no panel and the timers / `Element.prototype.animate` are the native ones (tested). The three pages share it (`tycoon-hex/`, `tycoon2/`, `tycoon/`).

- **Open:** `/tycoon-hex/?sandbox=1` (also `/tycoon/?sandbox=1`, `/tycoon2/?sandbox=1`, `/tycoon2/?map=hex&sandbox=1`, `/tycoon2/?map=square&sandbox=1`; `tycoon2/t2.js` keeps the flag when it rewrites the
  URL to `?map=`), or ⚙️ Cài đặt -> "🧪 Thử kỹ năng (sandbox)" (refused with a toast while an online room is open). With `?sandbox=1` the page does not look at the saved game, the setup sheet or `#room=`.
  "Thoát" (in the list and on the bar) reloads the page without the flag; there is no way to close the sandbox without a reload.
- **Isolation (`isolate()`):** `store.set` is a no-op (no saved game, settings, names), `WebSocket`, `gtag`, `onlineMenu` / `joinOnline` / `openLobby` / `hostRestart`, `resumeLocal` and the AFK takeover are disabled, the
  online buttons are hidden, `newLocalGame` rebuilds the scenario. The game is a private offline `G` (me + 3 computers; `mode: 'team'` for the Team scenarios); the page's saved game stays as it was (tested byte for
  byte). Not covered: the analytics `<script>` and the web fonts in the page head load as always (a sandbox session is a page view), and the two keys the pages write themselves at load (`typhu6.cid` in sessionStorage, `typhu2.map`).
- **Panel:** the list of the 25 skills (icon colour = group, Vietnamese name, kind, number of scenarios), legend of the 6 groups (click = filter), a search box (skill name or scenario title). **Under each skill a sub-list of
  3 to 8 scenarios** (short title + one line "what you should see", a tag: dùng / xúc xắc / tình huống / nút mờ / Team); choosing a skill keeps the list open, choosing a scenario rebuilds it and closes the list. The bar
  (bottom of the page; collapsed by default on phones / portrait, and hidden while it would sit on the option buttons of `#actions`) has: **Kích hoạt tình huống** (mode `run` / `dice`: the phases of the scenario),
  **Dùng lại** / **Đặt lại** (rebuild), **Chạy lượt tiếp theo** (the computer whose turn it is plays its whole turn through the real `ctl.botAct`), **Phát lại bước vừa rồi** (the last step list through the page's own
  `show()` again, state unchanged), speed **Chậm 0.5x / 1x / Nhanh 2x**, **Mục tiêu** (which foe the scenario aims at), **Tự dựng lại** (after a use that leaves the skill unusable the scenario is rebuilt after 1.2 s),
  **Nhật ký** (last 14 steps: kind, skill id, outcome / what, seat, `on`, blocked / reflected, money) and **Thoát**. Unlimited uses: after every commit the use counters (`used`, `lapUsed`, `groups`, `rollSkill`) of all
  seats are reset, except in a scenario with `keepUses` (the "hết lượt dùng" cases).
- **The real path:** skill bar tap -> `skSel` target picking (foe card / square / option buttons) -> `act('skill', a)` -> `ctl.doSkill` -> steps -> `show()` -> `animateSteps`. The sandbox calls `ctl.doSkill` itself only to let a
  computer attack in a scenario (`h.foeUse`). Computer turns are `ctl.botAct`, one commit at a time, each one awaited (animation) before the next.
- **Speed:** the page animates with `sleep()` timers and Web Animations; while the speed is not 1x, `window.setTimeout` (delays >= 20 ms, so toasts and the controller's own timers too) and `Element.prototype.animate`
  (duration, delay) are wrapped by `1 / v`; back at 1x the originals are put back. Loops with fixed constants in `requestAnimationFrame` (plane, bus) and CSS transitions are not scaled. `TycoonSandbox.setSpeed(4)` exists for tests.
- **Scenarios** (`SCENARIOS[id] = { hint, list: [ { key, title, see, mode, team?, setup(h), run, pick, expect, expectNot, check, why, keepUses, fragile } ] }`, `build(env, id, { key, primary })`):
  `mode` = `use` (the owner taps the skill; `pick = { opt | target | i }` for the Node test, the UI test picks the first target / square), `dice` (`run` rolls until the dice step is open, then the owner taps the skill),
  `run` (the button runs the phases `run`), `limit` (nothing fires: the skill must be dimmed with the reason `why`, a text of the skill bar: "phong ấn", "đã dùng hết", "chưa dùng được", "tới lượt").
  `setup(h)` only builds **preconditions** (positions, cash, owners / levels, hold cards, the top card of the deck, marks and effects through `TycoonSkills`, skill ids of a computer, the sealed / mirrored state of a seat);
  no scenario writes an outcome into `G`: what happens is the engine's. `run` = a function or a list of phases: a function of `h` (silent, or ONE real commit through `h.use / h.throw / h.roll / h.rollTo / h.go / h.foeUse /
  h.sell / h.pay / h.endTurn(seat, k)` or `ctl.doX`) or a loop object `{ passed: 'P' | 'me', before(h) }` (computers play until the turn of that seat is over; `before` aims the foe: position + scripted dice for ITS turn only,
  `aim(square, a, b, more)`). `expect` / `expectNot` = step patterns `{ k?, id?, outcome?, what?, on?, blocked?, reflected?, s?, times? }` (`s: 'P'` = the aimed foe, `times` = exactly that many); `check(h, steps, phaseSteps)`
  is a free-form condition (Node only). Durable effects follow the pattern "apply, then watch the consequence over the following turns until it ends": the scenario uses the skill, ends my turn (`endMe`), lets the aimed
  foe play through the real engine and the log shows the `effect` and then the `end` step (Phong Tỏa, Đóng Băng, Khóa Kỹ Năng, Ẩn Thân, Chặn Lương, Tăng Giá Thuê, Địa Võng, Sốt Đất).
- **Helpers worth knowing** (`makeHelpers`): `h.mg / fg / ug / og / hg / pool` are groups / squares valid on all three boards (never a fixed square number), `h.fitDebt(kind, cash, minR)` finds levels so a rent is
  between 50 % and 100 % of what I can raise by selling (`between`), below 50 % (`under`) or beyond (`beyond`), `h.setRent(i, owner, payer, limit, above)` finds the rent just above / below a limit (Hoàn Tiền threshold),
  `h.land(s, i)` is a silent landing (`ctl.jumpTo`), computers have their even / odd cards removed (they would re-throw and eat the scripted faces).
- **Add a scenario:** (1) `a('<key>', 'title', 'one line: what you should see', mode, { ... })` inside the block of the skill in `tycoon-skills/sandbox.js`; a new skill gets `skill('<id>', hint)` and its own block;
  (2) run `node tycoon-skills/test/sandbox.js` (every scenario x 3 boards x the 3 foes as target, no browser; it fails when the expectation does not hold, when a list has fewer than 3 or more than 12 scenarios, or when a
  scenario has no expectation / reason), then `tests/ui_sandbox.js` (it iterates `SCENARIOS`, nothing to register); (3) a case that cannot be built without an engine change gets `needsEngine: 'what is missing'` and is
  skipped by the UI test (none today).
- **Fragile scenarios:** every scenario that rolls scripts the engine's dice stream (`rng.queue.dice`, faces = value % 6 + 1 for `u8('dice')`), the ones with a trap (`diavong/fires`, `stop-on`, `own`, `mailo/trap-cut`,
  `sucdia/trap-cut`) also script the `skill` stream (`queue('skill', [0])`: the 35 % chance). If the engine adds or reorders draws in those streams the scenario breaks, loudly: its `expect` fails in the Node test.
  The computers in the watch scenarios (`phongtoa/watch`, `tauhoa/watch`, `tietlo/watch`, `dinhthan/watch`, `cuucung/ward`, `diavong/fires`) play other seats with the real random choices: the aimed foe's position,
  dice and the squares involved are restored before its turn, everything else is whatever the computers do.
- **Today no skill step has an animation of its own:** `animateStep` has no `case 'skill'` (the default only sleeps `stepMs`), `stepText` returns null for it (no status line, no log line), `moneyDelta` has no
  `skill` case (a `money` change is not floated, the cards just show the new number). What the owner sees is the surrounding steps (dice, move, pay, debt, card) and the skill bar / card icon states. The U2 list of
  skills with nothing at all to see is in `docs/design/team-skills.md` (item "U2 prep: sandbox").
### Skill animations (U2)

- `tycoon-skills/anim.js` (UMD, `TycoonSkillAnim`, loaded by `<script>` after `texts.js`; `tycoon2/build.js` needs no change because it copies the tag from `tycoon-hex/index.html`) is the DATA: `TABLE[id] = { kind, label(step, o) }` for all 25 skills, `plan(step, o)` (kind, drawing primitive `fx`, label, toast sentence, actor / target seats, square, money) for EVERY outcome (`use`, `effect` = trigger, `end`, blocked, reflected, wasted, unknown => generic note: no skill step is silent), `viewFromState / applyStep / rewind` (persisted indicators: marks on seats, traps and wards on squares), `recent` (transient "recently affected" badges), `MARKS`, `markTip` (remaining duration).
- The page (`/*U2-BEGIN*/ ... /*U2-END*/` in `tycoon-hex/index.html`, plus one-line hooks in `moneyDelta`, `stepText`, `animateStep`, `animateSteps`, `show`, `paint`, `skillMini`) only DRAWS: overlay `#skFx` (fixed, pointer-events none, nodes removed at the end of the step, `TycoonAnim.live()` counts them), toast under the board (`.sk-toast`, placed where no card / button is covered), centre banner (`.sk-banner`, one at a time, small for another seat's passive trigger, `#skLive` aria-live), SVG markers `#gSkMark`, token overlays `.sk-tm`, card badges `.skm`.
- `window.TycoonAnim = { speed, reduced, maxMs, plays, live(), clear(), play(step), plan(step) }`: `speed` scales all time (sandbox), `reduced` null = follow `prefers-reduced-motion`, a step lasts at most `maxMs` (900 ms; Thời Không keeps the dice throw).
- Persisted indicators come from `G.skills` (`viewFromState`); while a turn plays, the view is `rewind(truth, steps)` advanced step by step, so a marker appears when its step plays. `node tycoon-skills/test/anim.js` proves rewind / forward equal the engine on thousands of real turns.
- Adding an animation for a new skill: add it to the registry and `icons.js`, add its row in `RAW` of `anim.js` (kind + label per outcome), if it places a mark add it to `MARK_OF` / `MARKS`; run `node tycoon-skills/test/anim.js` (fails until the table covers the registry) and `tests/ui_anim.js`.
- Money carried by a skill step (`money: [[seat, delta]]`) feeds the page's cash mirror through `moneyDelta`; `tests/ui_anim.js` checks displayed cash == engine cash.
- Recharge steps (P1: `{ k: 'skill', outcome: 'effect', what: 'recharge', n }`, one per regained use) are NOT activations: `plan()` returns `fx: 'ready'`, `quiet: true`, label "Dùng lại được", toast "<skill>: <who> dùng lại được", no target / money; `applyStep` / `unapplyStep` / `recent` ignore them. The page writes the log line for every seat and, for the local player's own skill only, a short toast and a glow on its button; no banner, no sound, no mark.
- Distance skills (Thần Xúc Xắc, Đi Đường Tắt, Vượt Ngục) are chosen by tapping a lit square. A lit square the player cannot tap (centre outside the viewport, or under a card / button) gets a button with the same label in `#actions .sk-far` (`skFarSquares`, re-checked while the camera settles); tappable squares get none. The text part of `#actions` lets taps through to the lit square under it (`overHint` in the document click handler).
- A Team skill that needs a living teammate (passive, or `target: 'ally'`) is dimmed on the cards once the teammate is bankrupt (`skNoMate`); Khiên Đồng Đội is not (it still shields its user).
- Tests: `node tycoon-skills/test/anim.js`, `PLAYWRIGHT_CORE=... node tests/ui_anim.js [PORT] [OUT_DIR]`, `PLAYWRIGHT_CORE=... node tests/ui_sqpick.js [PORT] [OUT_DIR]` (tap-the-square selection, fallback buttons, hint tap-through).

## Analytics (Google Analytics 4)

- **Measurement ID:** `G-98NGELSZYM`, the constant `GA_ID` at the top of `analytics.js` (repo root). It is the only place. Pages carry just `<script src="analytics.js" async></script>` (`../analytics.js` in a game folder; relative, so a sub-path deploy works). The old inline gtag snippets (upstream project's ID) are gone; `tests/ga.js` fails if the old ID comes back.
- **One module:** `window.NcdAnalytics = { track(name, params), enabled, game, debug }`. Pages never call `gtag` themselves. Events raised before the async script ran are queued in `window.ncdGaQ` and replayed.
- **Per-game filter:** `analytics.js` derives `game` from the first folder under the site root (hub = `hub`, `404.html` = `not_found`, `tycoon` = `tycoon4`, `tycoon-hex` = `tycoon6`, `tycoon2` = `tycoon2`, any other folder keeps its name; the map is `GAME_IDS` in the file). `gtag('set', { game, content_group })` runs before `config`, so the page_view, scrolls and every custom event carry both.
- **Off switches** (no script load, `track` is a no-op): automation (`navigator.webdriver`), localhost / 127.0.0.1 / `*.local`, `?sandbox=1`, `?minscreen=0`, `?nopwa=1`, `?noga=1`, `window.NCD_MINSCREEN_OFF`, Do Not Track. Tests only: `window.NCD_GA_FORCE = true` (addInitScript) turns it back on; `tests/ga.js` stubs `googletagmanager.com` with `page.route`.
- **Privacy:** event names and parameter keys are allow-listed in `analytics.js` (`EVENTS`, `PARAMS`, each key with a type); strings <= 40 chars with no `@`, finite numbers, booleans; everything else is dropped (`console.debug` only). Never sent: player names, room codes, chat, e-mail, free text. Max 200 events per page load, `js_error` max 3 (message cut to 80 chars, URLs removed). Everything runs in try/catch. `anonymize_ip`, Google signals and ad personalization are off. No consent banner (owner decision, mostly Vietnamese users); **EU traffic would need Consent Mode** (default `analytics_storage: 'denied'` until a banner grants it).
- **Service worker:** `sw.js` never touches other origins except Google Fonts, so gtag.js and the collect requests always go to the network. `analytics.js` is in the precache list (`scripts/pwa-build.js`).
- **Skill and character names:** the engine skill ids (`bequan`, `cuucung`...) are NOT sent. Every skill has a hand-written `slug` in `tycoon-skills/skills.js` (ASCII snake_case of the display name when it was added, e.g. `tang_hinh`, `sot_dat`, `doi_van`; never changes when a name changes; unique, checked by `tycoon-skills/test/skills.js`) and each group a slug (`GROUP_SLUGS`: sinh_ton, tai_chinh, di_chuyen, tan_cong, khong_che, dong_doi). Characters already have readable ids (`mc`, `boss`, `fairy`...), sent as `character`.

### Events

| Event | Params | When |
|---|---|---|
| `page_view` (automatic) | game, content_group | every page load |
| `game_open` | game, board | a Tycoon page opens |
| `game_start` | game, board, mode (solo/team), players, humans, skills_on, difficulty (normal/hard), win_goal (round limit) | new local game; online: the room owner when the game starts |
| `room_create` / `room_join` | game, board, players | first state of a new room / a joined room (no room code) |
| `skill_pick` | skill, group, source (lobby/random/bot) | once per seat and skill at game start (skills on) |
| `skill_use` | skill, group, round, outcome (use/blocked/reflected) | each use, max 80 per game. A step with outcome `wasted` is not visible in the step stream, so it is not reported |
| `game_end` | mode, rounds, win_type (rich/last/...), bankruptcies, skills_on, humans | once per game, by the local game or the room owner |
| `skill_game` | skill_a, skill_b, result (win/lose), mode | game end, one per human who stayed to the end (skills on) |
| `char_pick` / `char_game` | character, char_mode, players, humans (+ result, win_type, rounds) | online only, real players only, room owner only, once per game (old `tycoon_hex_char_*`) |
| `screen_blocked` | reason (small/portrait/window), w, h | the screen block appears |
| `pwa_install` | game | browser `appinstalled` |
| `js_error` | message | window `error`, max 3 per page |

All Tycoon events also carry `game` (tycoon4 / tycoon6 / tycoon2) and `board` (square / hex). The hooks are in `tycoon-hex/index.html` (`gaFlow`, called from the controller's `onCommit` for local games and from `charStats` for the online owner; `tycoon2/build.js` rewrites `GA_GAME` / `GA_BOARD` for the generated pages).

### Testing and DebugView

- `node tests/ga.js [PORT]` (needs `PLAYWRIGHT_CORE`): off under automation, per-page `game` / `content_group`, allow-list, rate limit, a quick local Hard-bot game (game_start / game_end / skill_pick / skill_game), no parameter outside the allow-list, every page loads `analytics.js`, precache, no old ID.
- Live check: open the deployed page with `?ga_debug=1` (adds `debug_mode`) in a normal browser (not automation, not localhost), then GA -> Admin -> DebugView.

### GA admin: custom dimensions (Admin -> Custom definitions -> Create custom dimension, scope **Event**, dimension name = event parameter)

`game`, `board`, `mode`, `skill`, `group`, `skill_a`, `skill_b`, `character`, `result`, `win_type`, `source`, `reason`, `difficulty`, `outcome`. Optional numeric ones become custom metrics only if wanted (`rounds`, `players`, `humans`, `bankruptcies`). `content_group` is built in (no registration). A dimension fills only for events sent after it is registered (up to 24 h to show).

### Reading per-game numbers

Reports -> Engagement -> Pages and screens: add the secondary dimension **Content group** (or the `game` custom dimension). Explore -> Free form: rows = `game`, values = Event count / Active users, filter on the event name. Add a Comparison (Report customization -> Add comparison) per `game` for side-by-side. Skill pick and win rates: Explore with rows `skill`, filters event name `skill_pick` / `skill_game` (`result`). See `docs/design/analytics.md` for the questions.

## Development plan (decided 2026-12-23)

1. **Skill Engine** (logic and tests, no UI): S1 → S2 → S3 → S5–S9.
2. **Simulate and test the skills with the base bots** (Thường, the strategic bot as it is, Lab personalities): L6, T4, B0.
3. **Bot v2 Khó (Hard)**, stable in the browser (Web Worker and benchmark V9; acceptance criteria only after real numbers): V3b, V4, V5, V9, V8.
4. **Balance Lab tunes bot and skills together**: L8, B1, B2, B3.
5. **UI**: U0–U3, only after step 4.

Not in the plan: Nightmare (end of `docs/backlog.md`, no dependency on it) and the PWA work (`docs/design/pwa.md`, backlog).
The dependency graph and the task list are in `docs/design/team-skills.md` §11.

## Design docs

- `docs/design/team-skills.md`: Team Mode, Skill System and Balance Lab (decisions and roadmap).
- `docs/backlog.md`: ideas not scheduled (PWA, Nightmare); `docs/design/pwa.md`: approved PWA architecture.
