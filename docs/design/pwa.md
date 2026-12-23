# Design proposal: one installable PWA for all games (landscape first on phones)

- Status: **architecture approved 2026-12-23** (decisions in [§6](#6-approved-decisions-and-added-requirements)); implementation milestone by milestone, each reported before and after. Nothing is committed, pushed, merged or deployed without approval.
- Decisions already taken by the owner: one PWA for the whole repo; root `index.html` is the launcher; one manifest
  at the root (`scope` `/`, `start_url` `/`); `display: standalone`; landscape preferred on phones with a rotate
  overlay on iOS; full safe-area support; one root service worker with versioned caches, an update prompt that never
  reloads a running match, no caching of match data / API; HTTPS in production.

## 1. What the repository looks like today

| Fact | Where | Consequence |
|---|---|---|
| Static files are served by `server.js` straight from the repo directory; `/tycoon` → `/tycoon/` redirect; `/ice.json` is dynamic; WebSocket on `/ws` | `server.js` | SW scope `/` works as is. `.webmanifest`, `.woff2`, `.ogg` have no MIME entry. No `Cache-Control` on static files. The server serves **every** file of the repo (`server.js`, `engines/`, `.git`, …). |
| WebSocket URL is built from `location` (`wss:` on https) | `ws-adapter.js` | Works under https with no change. A reverse proxy must forward `Upgrade`. |
| 8 games, each `<game>/index.html` (+ `engine.js`, assets). Shared files: `../ws-adapter.js`, `../mobile.js`, `../tycoon-bots/*.js`, `../tycoon2/{maps,engine,t2,t2-ui}.js` | pages | Precache list must follow `../` dependencies; it cannot be "one folder per game". |
| `tycoon/index.html` and `tycoon2/index.html` are **generated** from `tycoon-hex/index.html` by `tycoon2/build.js` | `tycoon2/build.js` | Any change to the three Tycoon pages goes into `tycoon-hex/index.html` (or `build.js` patches), then `node tycoon2/build.js`. |
| Room state lives in the URL hash (`#room=CODE`, `#online`); `tycoon2` also uses `?map=` and reloads on map change | all online pages, `t2-ui.js` | SW must ignore the query string when matching cached pages; invite links are normal URLs (see risk R3). |
| **No game has a way back to the launcher** (no link to `../` or `/` in any game page) | all 8 pages | In standalone there is no address bar and no back button on iOS. Required: a shared "home" control. |
| `viewport-fit=cover` and `apple-mobile-web-app-*` are present in all 8 games; the **root `index.html` has neither** (no `viewport-fit`, no `black-translucent`, no `capable`) | pages | Launcher needs the same meta set. |
| `env(safe-area-inset-*)` is used 9× in amongus, 5× in tycoon-hex, 1× in gomoku / ludo / poker / thirteen, 0× in the launcher and in `mobile.js` | pages | Safe-area support is partial; needs a shared system, checked on the left and right edges too. |
| Landscape CSS today: tycoon ×3 (full, plus portrait rules), gomoku 2 rules, ludo 2, thirteen 1, **poker 0, amongus 0, launcher 0** | `@media (orientation: …)` | Poker and Among Us have no landscape work at all. |
| `mobile.js` is the Tycoon **portrait** phone layout (and `tests/mobile_ui.js` tests it) | root | Stays until landscape is done (portrait is playable today). |
| External requests: Google Fonts (Baloo 2, plus Cinzel / Nunito / Share Tech Mono on the launcher), Google Analytics `gtag` | all pages | Fonts do not work offline unless cached or self-hosted; `gtag` must never be cached. |
| Asset weight: code about 3 MB in total; audio `thirteen/voice` 1.1 MB, `tycoon*/voice` 3 × 276 KB, `ludo/sounds` 48 KB; one `icon.png` (28 KB) per game and at the root | repo | Precache code, cache audio on first use. Only one icon size exists: 192/512 / maskable icons must be created. |
| No deployment config in the repo (no Dockerfile / platform file) | repo | Production host is unknown to me (needs your answer, Q1). |
| Existing browser tests: `tests/mobile_ui.js`, `tests/team_ui.js` (Playwright + Chrome, `PLAYWRIGHT_CORE`) | tests | Reuse their harness for the landscape and PWA checks. |

## 2. Architecture

### 2.1 Files (new unless marked)

```
/manifest.webmanifest          id "/", scope "/", start_url "/", display standalone, orientation landscape,
                               name "Kho Trò Chơi", theme/background colours, icons 192 / 512 / maskable 512
/sw.js                         the only service worker (scope "/"); build id and precache list are generated into it
/pwa.js                        shared client module loaded by the launcher and every game (see 2.3)
/pwa.css                       shared CSS: safe-area variables, rotate overlay, update toast, home button
/icons/…                       192, 512, maskable-512, apple-touch 180 (generated from icon.png)
/scripts/build-pwa.js          (new) computes the precache list + hashes, writes sw.js constants and version.json
/version.json                  { "build": "<hash>" }  served with no-store; also the update probe
server.js (changed)            MIME for .webmanifest / .woff2 / .ogg; Cache-Control: no-cache for sw.js, html,
                               manifest, version.json; long-cache is NOT used for unversioned files
index.html (root, changed)     manifest link, meta set of the games, pwa.css / pwa.js, safe-area, landscape layout
<game>/index.html (changed)    one <link rel="manifest">, pwa.css, pwa.js, home button, landscape fixes
tycoon-hex/index.html + tycoon2/build.js   the same changes for the 3 Tycoon pages (then regenerate)
```

`build-pwa.js` does not become a bundler: it only lists files, hashes them and writes constants. No new
dependency (Node `crypto`, `fs`).

### 2.2 Service worker

- **Install:** precache the shell = launcher, `pwa.js`, `pwa.css`, `manifest`, icons, `ws-adapter.js`, `mobile.js` and
  for each game its `index.html` plus every `.js` it loads (resolved from the `<script src>` tags, so `../` shared
  files are covered). Cache name `ncd-shell-<build>`. All 8 games are precached so any game works offline against
  the computer after the first visit (about 3 MB).
- **No `skipWaiting()` on its own.** A new SW stays "waiting" until the player agrees (2.4).
- **Activate:** delete every cache named `ncd-shell-*` except the current one (and old runtime caches whose version
  tag differs); `clients.claim()` is not used, so open pages keep the SW they started with.
- **Fetch rules (GET, same origin only):**

  | Request | Strategy |
  |---|---|
  | Navigation (`/`, `/tycoon2/`, `/tycoon2/?map=hex#online`) | network first (short timeout), fallback to the cached page matched with `ignoreSearch`; `/tycoon` is redirected to `/tycoon/` like the server does |
  | Precached code and icons | cache first (version is in the cache name) |
  | Audio (`sounds/`, `voice/`, `art/`) | cache on first use, cache first afterwards (cache `ncd-media-v<n>`, cleaned when `build-pwa.js` sees a changed file) |
  | Google Fonts | stale-while-revalidate in `ncd-fonts` (decision Q4: or self-host) |
  | `/ws`, `/ice.json`, `/version.json`, `gtag`, anything not GET, anything cross-origin except fonts | never intercepted / never cached |

  The SW never stores match data, room codes, API or WebSocket traffic.

### 2.3 Shared client module `pwa.js` (loaded by 9 pages, tiny, no dependency)

- Registers `/sw.js` (`updateViaCache: 'none'`), shows the install hint on Android (`beforeinstallprompt`) and a
  one-line "Add to Home Screen" hint on iOS Safari (only when not standalone).
- **Update flow (2.4)** and the **rotate overlay (2.5)**.
- **Home control:** a small button (safe-area aware, top-left) that goes to `/` — hidden on the launcher, with a
  confirm dialog when a match is running (each page registers `NCD_PWA.inMatch = () => boolean`; default `false`,
  so a page that does not register never blocks). Without this, standalone users cannot leave a game.
- Reads `display-mode: standalone` / `navigator.standalone` and sets `html.standalone` for CSS.

### 2.4 Versioning and updates without breaking a running match

1. Each deploy changes the build hash → new `sw.js` bytes → the browser installs it as "waiting".
2. `pwa.js` sees `registration.waiting` (also on `visibilitychange`, on startup, and every 30 min) and shows a
   **non-blocking toast** "Có bản mới – Cập nhật" with the button; it also polls `/version.json` (no-store) so a
   page opened from the cache still learns about a new build.
3. Nothing reloads by itself. On tap: `postMessage('SKIP_WAITING')` → `controllerchange` → one `location.reload()`.
   If `NCD_PWA.inMatch()` is true the toast text says the match will reconnect, and the button needs a second tap.
4. Reload keeps the match: all online pages already rejoin from `#room=CODE` in the URL. This must be re-verified per
   game in test M3 (does the server hold the seat; offline games have no resume and so get the stronger warning).
5. Client/server compatibility: a client from an older build may talk to a newer server. `pwa.js` compares the
   server's `build` from `/version.json` with its own and keeps the toast visible (does not block play) until the
   player updates. Engine protocol changes that break old clients need a note in the release (R6).

### 2.5 Orientation, rotate overlay and layout

- Manifest `"orientation": "landscape"` (Android / desktop installs honour it; iOS ignores it).
- Overlay "Xoay ngang điện thoại" when `(orientation: portrait)` and `(pointer: coarse)` and the short screen side
  is below 600 px (phones only; tablets and desktop never see it). Dismissal is not offered once the landscape
  layouts are done; before that it is behind a flag (`NCD_PWA.forceLandscape`), off by default so today's portrait
  play is not broken.
- Layouts are redesigned game by game for phone landscape (reference viewports in the tests: 667×375, 844×390,
  932×430 and Android 740×360, plus tablet 1024×768 and desktop 1366×768 as no-regression checks). Short height
  (≤ 430 px) is the hard constraint: side panels instead of top/bottom bars, board uses `100dvh`.
- `mobile.js` (portrait Tycoon layout) and the portrait rules are removed only in the last milestone.

### 2.6 Safe area

- `pwa.css` defines `--sat --sar --sab --sal` from `env(safe-area-inset-*)` once; all pages use these variables for
  paddings of fixed bars, side panels, floating buttons, toasts and the home button. Every page gets `viewport-fit=cover`.
- Check every edge in landscape: left / right insets (notch, Dynamic Island, rounded corners) and the home indicator
  at the bottom. Test hook: `?safe=44,0,21,59` or `html[data-safe]` overrides the variables so Playwright can verify
  that no control or card is inside an inset; final acceptance on a real iPhone (notch + Dynamic Island) and a
  Pixel-class phone.

### 2.7 Hosting

- Production needs HTTPS (a TLS-terminating proxy or platform in front of `server.js`; it must pass WebSocket
  upgrades on `/ws`). `ws-adapter.js` already switches to `wss:`. Nothing in the PWA hard-codes `localhost`.
- Staging check on a real https URL (not only `localhost`, which browsers treat as secure) is part of M5.

## 3. Risks and conflicts

| # | Risk | Mitigation |
|---|---|---|
| R1 | No way back to the launcher from a game in standalone | Home control in `pwa.js` (2.3), M1 |
| R2 | Poker and Among Us have no landscape layout; Among Us uses a full-window canvas and touch zones | Treat as full redesign work, audited first (M4), Among Us last |
| R3 | **Invite links** (`/…/#room=CODE`) shared in chat apps open in the browser, not in the installed app (iOS never; Android only with link capturing). Players in the browser keep the address bar | Accept for now; offer "copy code" as the primary share (already a code); Android `handle_links: preferred` in the manifest as a best effort. Needs your confirmation (Q3) |
| R4 | `tycoon2` reloads on map change and uses `?map=`; SW must not treat each query as a different page | `ignoreSearch` on navigation fallback; M2 test |
| R5 | Three Tycoon pages are generated from `tycoon-hex` | All edits go to `tycoon-hex` / `build.js`; the PWA tests also run `node tycoon2/build.js` and check no diff |
| R6 | Old cached client vs newer server protocol | Version probe + toast (2.4); server changes that break the wire protocol are listed in the release note |
| R7 | Stale cache after a deploy (users stuck on an old build) | `sw.js` and HTML are `no-cache`; `updateViaCache: 'none'`; 30-min check; M2 tests the cleanup |
| R8 | `server.js` serves the whole repository (`.git`, `server.js`, `engines/`, `balance/`) | Out of scope of the PWA but it matters for a public https deploy: propose a static allowlist in M0 (separate approval) |
| R9 | Google Fonts / gtag offline or blocked | Fonts cached or self-hosted; `gtag` is `async` and its failure must not throw (check in M2) |
| R10 | iOS PWA quirks: storage can be purged after weeks of no use; no `beforeinstallprompt`; audio needs a gesture; wake lock is already used by Tycoon | Documented; no data is stored that cannot be recreated (no accounts today) |
| R11 | `100vh` on mobile and dynamic bars | Replace by `100dvh` in landscape layouts |
| R12 | `viewport` has `user-scalable=no` in the games; the launcher allows zoom | Keep as is; the launcher gets the same meta set but keeps scrolling |

## 4. Milestones (each has tests and acceptance criteria; each is mergeable on its own)

| M | Content | Tests / acceptance |
|---|---|---|
| **M0** Audit and groundwork | Inventory of every `../` dependency per page (generated by `build-pwa.js --list`); server: MIME, cache headers, optional static allowlist; icon set generated; `docs` updated | `tests/pwa_files.js`: every page's script dependencies exist and are in the list; manifest valid (id, scope, start_url, icons present); server returns the right MIME / headers. All 8 games still pass their existing tests. |
| **M1** Installable shell | `manifest.webmanifest`, `pwa.js` / `pwa.css` (register, install hint, home control), meta set + `viewport-fit` on the launcher, links from every page; no SW caching yet | Playwright: manifest is detected; every game page loads and shows the home control; Home returns to `/`; in-match confirm works; Lighthouse-style installability check passes (Chrome). Games behave exactly as before otherwise. |
| **M2** Service worker and cache | `sw.js` generation, precache, runtime media cache, cleanup, no-cache rules | Tests: offline load of the launcher and each game (offline vs computer plays a turn); `?map=hex` works offline; `/ws`, `/ice.json`, `/version.json`, `gtag` never cached; old cache removed after a new build; direct URL to each game works with and without an installed SW; no console errors. |
| **M3** Updates | Toast, waiting-worker flow, `/version.json` probe, in-match warning | Tests: deploy build B while a client runs build A → toast appears, nothing reloads by itself, a running match survives (offline game state is untouched until the player taps); after tap the page reloads on B and an online room is rejoined from `#room=`; simulated server-version mismatch shows the toast. |
| **M4** Landscape redesign | Per-game audit and layouts: Tycoon ×3 (reuse the existing landscape CSS, then phones at ≤ 430 px high), Ludo, Gomoku, Thirteen, Poker, Among Us (order by effort; each game is its own PR) | `tests/landscape_ui.js` (extends the `mobile_ui.js` harness): for each game and each reference viewport, no horizontal / vertical page overflow, no overlapping controls, primary controls inside the viewport, board fully visible; desktop and tablet screenshots unchanged within tolerance. |
| **M5** Safe area and rotate overlay | Shared `--sa*` variables used by every page, left / right edges checked, rotate overlay enabled for phones in portrait, orientation lock in the manifest, `forceLandscape` turned on | Playwright with the `?safe=` hook: nothing important inside any inset in landscape; overlay shows only on phones in portrait and never on tablet / desktop; manual device checklist (iPhone notch + Dynamic Island, Android) signed off by you. |
| **M6** Release and clean-up | HTTPS staging check, release note about versions, remove `mobile.js` portrait code and portrait CSS no longer used, update `DEVELOPMENT.md` and the backlog entry | Staging on https: install on iOS and Android, offline, update flow; all repo tests green; portrait code removed with no remaining reference. |

Order: M0 → M1 → M2 → M3 can ship without any layout change (portrait keeps working). M4 is the big one
(estimate: Tycoon 2–3 days, Ludo / Gomoku / Thirteen about 1 day each, Poker 2 days, Among Us 3–4 days);
M5 and M6 follow. M0–M3 about 4–6 days together.

## 5. Questions (answered)

All six were answered on 2026-12-23, see §6.

## 6. Approved decisions and added requirements

Decisions:

1. One manifest and one service worker at the root.
2. `display: standalone`, landscape preferred.
3. `icon.png` is the source for the generated 192, 512 and maskable icons.
4. Invite links keep opening in the browser (no Universal Links / App Links for now).
5. Google Fonts are **self-hosted** (offline support).
6. The rotate overlay is enabled only after every game has finished and passed landscape acceptance.
7. A static allowlist is added to `server.js` in M0.
8. Production hosting is not chosen: the design stays portable (HTTPS and WebSocket without provider-specific parts).

Added requirements:

- **Server security.** Block `.git`, `engines/`, source / config / tests / docs / balance / bot sources that are not loaded by a page, `node_modules`, `package*.json`, dotfiles and dot-directories (`.claude`, `.playwright-mcp`, …) and every other file that is not meant for the client. Defend against path traversal (`..`, encoded `%2e%2e`, `%2f`, double encoding, backslashes, NUL bytes, symlinks leaving the root). Only needed static assets are exposed. `/ws`, `/ice.json` and the `/<game>` → `/<game>/` redirect keep working.
- **Offline.** Every game that can be played against the computer works offline once precaching has finished.
  Multiplayer shows a clear "mất kết nối" state when the server cannot be reached. Room, match and API data are
  never cached.
- **Version update.** Never reload by itself while playing. Never mix assets of two versions: all code of a page
  is loaded statically at page start (a test forbids lazily loaded code, so a running old page needs nothing new
  from the network). The shell cache of the **previous** version is kept next to the current one and is used as
  the lookup fallback, so a still-open old page keeps getting its own files; it is deleted only when the next
  update activates and no client of that version remains (clients report their build id to the SW). **Rollback:**
  redeploying an older build changes the build id, so clients treat it as an update; in addition `version.json`
  can carry `{ "kill": true }`, which makes the SW unregister itself and delete its caches on the next check
  (emergency switch). The rollback procedure is written in `DEVELOPMENT.md` (M6).

Changes to the milestones above:

- **M0** also contains the security audit report (`docs/design/pwa-security-audit.md`), the allowlist and its tests (see
  the scope in the M0 report); the self-hosted fonts are done in M1 (files in `fonts/`, `@font-face` in the pages).
- **M2** adds: the lazy-code test, two-version cache retention and the `kill` switch.
- **M4** designs each game's landscape layout on its own (side panels, short-height rules); scaling the portrait UI is not accepted.
- **M5** turns the rotate overlay on only when all games are accepted.
