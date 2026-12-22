# Spike: playable board rendering on phones (tycoon, tycoon-hex, tycoon2)

- Type: spike (research only, no production change expected)
- Timebox: 2 days
- Status: open
- Created: 2026-12-21

## Problem

Text on the board is too small to read on a phone.

- `tycoon` (square, 32 squares) runs on phones. In portrait it switches to the `flat` view
  (`setView('flat')`, `VW = 780`). On a ~375 px wide screen the SVG is scaled by about 0.48, so
  `.sq-name` (15 px) shows at about 7 px and `.sq-price` (10 px) at about 5 px.
- `tycoon-hex` (hexagon, 42 squares, up to 10 players) blocks phones completely
  (`#mobile-block`, `html.is-phone` when the short screen edge is under 600 px). Its flat view is
  about 1150 px wide (`VW = BW + 60`), so the scale would be about 0.32: 15 px names at about 5 px,
  prices at about 3 px.
- `tycoon2` (both maps in one game, built from `tycoon-hex`) inherits the phone block for now.

The board is a single SVG scaled to fit the screen, so every label shrinks with the board.
`fitSquareNames()` only shrinks text further (minimum 8–9 px in SVG units, before scaling).

## Questions to answer

1. What minimum on-screen size do square names, prices and rent pills need (target: about 11 px
   for names and 9 px for numbers at 375 × 667 and 390 × 844)?
2. Which approach gets there for each map, with the least phone-only code (both games are synced
   from upstream `hoangdieuctu/games`, so phone code must stay small and isolated)?
3. Can `tycoon-hex` / `tycoon2` drop the phone block, at least in landscape?

## Options to evaluate

- **Zoom and pan**: render the board larger than the screen, follow the active token, pinch or
  double-tap to zoom out. Check SVG performance (the hex board has many nodes; upstream already
  had to stop infinite animations because of repaint cost).
- **Counter-scaled labels**: draw text in a separate overlay layer whose font size is divided by
  the current board scale, so labels keep a fixed on-screen size; shorten labels when they do
  not fit (city abbreviations, hide prices until tapped).
- **Less text on the board**: show only colour band, owner and level icon on each square; full
  name and price in a tap-to-inspect sheet (the square info sheet already exists).
- **Landscape-only on phones**: force or suggest landscape for the hex map and compare the
  usable scale against portrait.
- **Different flat layout for phones**: e.g. unroll the board into a track around the screen
  edge instead of the true square/hexagon shape.

## Deliverables

- Short write-up in this file: measured label sizes per option (screenshots at 375 × 667 and
  390 × 844, portrait and landscape, square and hex maps).
- A throwaway prototype branch for the most promising option.
- Recommendation with an estimate, and a note on how the change would be kept separate from the
  code synced from upstream (`UPSTREAM_SYNC.md`, `tycoon2/build.js`).

## Out of scope

- Shipping the change.
- Redesigning the desktop / iPad layout.

## Findings

Measured 2026-12-21 with headless Chrome (Playwright, `isMobile`, `hasTouch`, `deviceScaleFactor: 2`)
after about 25 s of bot play (4 bots, local game). On-screen size = CSS font size × scale of the
element's screen CTM. Script: `mobile-board-rendering/measure.js`, prototype:
`mobile-board-rendering/mobile-proto.js`. Screenshots live in `mobile-board-rendering/`
(`before-*` = current UI, `proposed-*` = prototype).

### Measured label sizes (on-screen px, median; target: names ≈ 11, numbers ≈ 9)

| Map | Viewport | Variant | View | Board scale | Tile on screen | `.sq-name` | Rent pill |
|---|---|---|---|---|---|---|---|
| square | 375×667 | before | flat | 0.46 | 33×41 | 6.9 | 4.6 |
| square | 390×844 | before | flat | 0.48 | 34×43 | 7.2 | 4.8 |
| square | 667×375 | before | iso | 0.45 | 51×28 | 5.0 | 4.4 |
| square | 844×390 | before | iso | 0.47 | 53×29 | 5.3 | 4.6 |
| hex | 375×667 | before (block bypassed) | flat | 0.31 | 33×35 | 4.7 | 3.1 |
| hex | 390×844 | before (block bypassed) | flat | 0.32 | 34×36 | 4.9 | 3.2 |
| hex | 667×375 | before (block bypassed) | iso | 0.27 | 28×24 | 3.5 | 2.7 |
| hex | 844×390 | before (block bypassed) | iso | 0.38 | 40×24 | 4.2 | 3.8 |
| square | 375×667 | **zoom ×1.65** | flat | 0.76 | 54×68 | **11.4** | 7.6 |
| square | 390×844 | **zoom ×1.65** | flat | 0.79 | 56×70 | **11.9** | 7.9 |
| hex | 375×667 | **zoom ×2.4** | flat | 0.75 | 79×84 | **11.2** | – |
| hex | 390×844 | **zoom ×2.4** | flat | 0.78 | 82×88 | **11.7** | 7.8 |

(`.sq-price` text with digits does not exist on the board today: prices are only in the square
sheet; the only number on squares is the rent pill, 10 px in SVG units.)

Frame pacing during bot play was 60 fps with zero long tasks (>50 ms) in every run, before and
with the prototype (desktop CPU, headless; not a real phone, see "Not verified").

### Options

- **Zoom and pan following the active token (prototyped).** The SVG gets a layout size Z times the
  board box and is clipped by the box; the camera only changes a CSS `translate` on the SVG, so
  panning is compositor work and does not rebuild or relayout the SVG (no `setView` / `buildBoard`
  per frame). Z = 1.65 (square) and 2.4 (hex) bring names to 11–12 px. Rent pills reach 7.6–7.9 px;
  to reach 9 px they need +2 px in SVG units on phones (one CSS rule) or a higher Z.
  Cons: you see only about 1/3 (square) or 1/6 (hex) of the board, so you lose the overview of who
  owns what; the camera must follow moves smoothly; dragging competes with tap-to-inspect (solved
  in the prototype with an 8 px drag threshold); pinch zoom is not built. Double-tap / 🔍 toggles the
  full overview (today's view). The dice cluster (`#mid`) sits in the board centre and must be
  moved to the bottom of the box (done for square; on hex the existing `.mid` rules still win, so
  dice stay mid-window: easy CSS fix).
- **Counter-scaled labels.** At overview scale a square tile is 33–34 px wide on screen, so an
  11 px label fits about 4–5 characters ("BUÔN MA THUỘT" does not). It only works with forced
  abbreviations (3–4 letters) and no prices; it adds a second label layer that has to track
  `setView`, lift animation and the rotated flat rows: more code than the camera, worse result.
  Not prototyped; rejected on the size arithmetic.
- **Less text + tap-to-inspect.** Useful as a complement: the overview (Z = 1) keeps colour band,
  owner, houses; tapping opens the existing square sheet (`openProp`). Alone it does not answer
  "where am I / what did I land on" without tapping every time.
- **Landscape-only on phones.** Worse, not better: landscape uses the iso view and the board is
  limited by height (≈320 px), giving 5.0–5.3 px (square) and 3.5–4.2 px (hex), below portrait flat.
  So `tycoon-hex` cannot simply drop the phone block "in landscape"; portrait with zoom is the
  better path.
- **Different flat layout (unrolled track).** Would need a new geometry for `rectOf` / `proj` /
  token paths / `sqAt` in both maps: a fork of the most upstream-churned code. Rejected for the
  isolation constraint.

### Keeping it isolated from upstream

The prototype changes nothing in `index.html` or `engine.js`; it relies only on globals and ids that
already exist (`MODE`, `#boardBox`, `#board`, `#mid`, `.token.turn`). A shipped version would be:

- one shared file (for example `shared/board-camera.js`, about 150 lines incl. pinch) plus a small
  CSS block, loaded by one `<script src>` line at the end of each page (repo-only line, like the
  existing "game in progress" modal block, listed in `UPSTREAM_SYNC.md` as local-only);
- for `tycoon-hex`: change the phone block to hide only when the camera layer is not available
  (or remove `html.is-phone` from the same local script), a 2–3 line local change;
- `tycoon2/build.js` would copy or reference the same file; no change in the shared engine.

Merge risk: if upstream renames `MODE`, `.token.turn`, `#boardBox` or `#mid`, the camera silently
turns off (falls back to today's view), it does not break the game.

## Recommendation

Ship **zoom and pan following the active token** for phone portrait on both maps (Z ≈ 1.65 square,
≈ 2.4 hex), with double-tap / 🔍 to the full overview and tap-to-inspect kept, plus rent pills
+2 px on phones. Keep `tycoon-hex` landscape blocked on phones (or show "rotate to portrait"),
and unblock hex portrait.

Estimate: about 2–3 days: camera layer with pinch + smooth follow during token moves and card
jumps (1 day), dice/action cluster placement and hex CSS (0.5 day), real-device test on iOS
Safari and a low-end Android incl. 10-player hex games (0.5–1 day), sync notes (0.25 day).

### Not verified

- Performance on a real phone (only desktop-CPU headless Chrome; 60 fps / no long tasks there).
  The SVG rasterised at 2.4× on a 3× DPR iPhone is a large layer (~2700×3200 px); check GPU memory
  and the first zoom-in repaint on iOS Safari.
- Feel of the camera during a fast token move, teleport cards and the bus/plane animation.
- Pinch zoom (not built), and hex with 10 players (tested with 4 bots).
- In the hex prototype the dice cluster still sits in the middle of the window (CSS override lost).

## Decision (2026-12-22)

Shipped as `mobile.js` (repo root, one `<script src="../mobile.js">` in `tycoon/`, `tycoon-hex/`, and `tycoon2/` via its build), based on `mobile-proto2.js` + `player-strip.js` after design review:

- tilted 3D view on phones instead of the top-down flat view (K = 0.62 square, 0.72 hexagon), zoom ×1.7 / ×2.3, the camera keeps the active token in the centre of a board box that takes all the free height, 🔍 toggles the whole board
- money on the board: buy price of unowned squares, and on hexagon pages also the rent of owned ones (the game's own rent pills are hidden on phones). Painted on the short wall facing the viewer like the square board does (owner colour / cream for unowned); on the left and right columns no wall faces the viewer, so the label is a pill outside the outer edge. Square `tycoon/` keeps the game's own wall rent and gets buy-price pills outside the edge
- square `tycoon/`: keeps its four player cards
- hexagon pages (`tycoon-hex`, `tycoon2` both maps): players split into a row above and a row below the board in play order; small chips for others (with a "1 bước nữa" flag), big cards for me (pinned bottom right) and for whoever's turn it is, with the four win goals
- hexagon pages play on phones in portrait; landscape on a phone still shows the block, now asking to turn the phone

Not verified on real devices yet (GPU memory of the zoomed SVG layer on iOS Safari); no pinch zoom.
