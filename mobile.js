// Phone portrait layout for the Cờ Tỷ Phú pages (tycoon/, tycoon-hex/, tycoon2/). Repo-local, not from upstream:
// loaded with one <script src="../mobile.js"> just before </body> (see DEVELOPMENT.md). It never edits the game
// code; it wraps two of the game's global functions (setView, fit) and reads its globals (G, MODE, K, VW, VH, proj,
// toB, SQ, PROPS, ...). If any of them is missing it does nothing and the page works as before.
// Research and measurements: docs/spikes/mobile-board-rendering.md.
//
// Where the game would switch a phone in portrait to the top-down 'flat' view (text ends up 5–7 px), this keeps
// the tilted 3D view and:
//   - zooms the board (×1.7 square, ×2.3 hexagon) inside a box that takes all the free height, and pans it with a
//     CSS translate only (no SVG repaint) so the token whose turn it is stays in the centre; drag to look around
//     (follow resumes next turn), 🔍 toggles the whole board
//   - money on the board: buy price of unowned squares; on hexagon pages also the rent, painted on the wall that
//     faces the viewer like the square page does (pill outside the edge on the left / right columns)
//   - hexagon pages (tycoon-hex, tycoon2): player cards in a row above and a row below the board, in play order;
//     my card (pinned, bottom right) and the card of whoever's turn it is are big, with the four win goals; the
//     others are small chips with a "1 bước nữa" flag when a goal is one step away
//   - phone held sideways: same zoom / camera / prices in the space between the player card columns (cards stay at
//     the sides as on the web). Phones held in portrait are blocked by the page's "xoay ngang" overlay (#mobile-block)
(function tycoonMobile() {
  'use strict';
  // the game's top-level const / let are not window properties: check each name directly
  const have = { setView: typeof setView, fit: typeof fit, proj: typeof proj, toB: typeof toB, fmt: typeof fmt, chibiSvg: typeof chibiSvg,
    openPlayer: typeof openPlayer, isMine: typeof isMine, col: typeof col, colIdx: typeof colIdx, goalsOf: typeof goalsOf, netWorth: typeof netWorth };
  const missing = Object.keys(have).filter(n => have[n] !== 'function');
  if (missing.length || typeof G === 'undefined' || typeof MODE === 'undefined' || !document.getElementById('boardBox')) {
    console.warn('mobile.js: game globals missing (' + missing.join(', ') + '), phone layout off');
    return;
  }
  const HEXPAGE = !!document.getElementById('mobile-block'); // tycoon-hex and tycoon2 (generated from it)
  const HEXBOARD = typeof N !== 'undefined' && N % 6 === 0 && N / 6 === PER;
  const TILT = HEXBOARD ? 0.72 : 0.62; // K of the tilted view on phones (1 = top-down)
  const ZOOM = HEXBOARD ? 2.7 : 2.4;   // bigger square names on a 390 px wide phone (portrait); was 2.3 / 1.7, text still felt small
  const ZOOM_SIDE = HEXBOARD ? 2.6 : 2.1; // same on a phone held sideways (the whole board would only be ~260 px tall)
  const OVER = 0.3;                    // the camera may pan this far (× box size) past the board edge
  const root = document.documentElement;
  const box = document.getElementById('boardBox'), svg = document.getElementById('board'), wrap = box.closest('.board-wrap');
  let phone = false; // the game asked for its phone ('flat') view

  // ── phones: only playable held sideways; a phone held in portrait gets the #mobile-block "xoay ngang" overlay
  // (CSS in the page: html.is-phone + orientation: portrait). The portrait code below still serves narrow
  // non-phone windows (aw < 700), so it stays. ──
  const PHONE = Math.min(screen.width, screen.height) < 600;

  // ── tilted view instead of 'flat' ──
  const origSetView = setView, origFit = fit;
  window.setView = function (mode, k) {
    if (mode !== 'flat') { phone = false; return origSetView(mode, k); }
    phone = true;
    if (MODE === 'iso' && Math.abs(K - TILT) < 1e-6) return; // already tilted: no rebuild
    return origSetView('iso', TILT);
  };
  window.fit = function () { const r = origFit.apply(this, arguments); layout(); return r; };

  const css = document.createElement('style');
  css.textContent = `
html.tm-on:not(.tm-side) .board-wrap { padding: 0 4px; }
html.tm-on #boardBox { overflow: hidden; border-radius: 14px; }
html.tm-on #board { position: absolute; left: 0; top: 0; will-change: transform; touch-action: none; overflow: visible; } /* price pills of the outer columns may sit past the viewBox */
html.tm-on #mid { top: auto; bottom: 6px; transform: translateX(-50%) scale(.85); transform-origin: 50% 100%; }
/* above the ĐỔ button, clear of the throw-power arc and the dice drawn over its top (~30px): loan / repay pills
   used to sit on the dice */
html.tm-on .mid .actions { top: auto; bottom: 100%; margin: 0 0 40px; }
/* sideways the board box is only ~320 px tall: smaller dice / roll buttons so the followed token stays visible */
html.tm-side #mid { transform: translateX(-50%) scale(.62); bottom: 2px; }
#tmZoom { position: absolute; left: 6px; top: 6px; z-index: 7; width: 38px; height: 38px; border-radius: 50%; padding: 0;
  border: 1px solid rgba(255,255,255,.4); background: rgba(0,0,0,.5); color: #fff; font-size: 18px; display: none; }
html.tm-on #tmZoom { display: block; }
#tmZoom.on { background: #ffd23f; color: #000; }
.tm-price { font: 800 15px 'Baloo 2', system-ui, sans-serif; letter-spacing: .2px; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
/* player rows (hexagon pages) */
html.tm-rows #players { display: none !important; }
.tm-row { display: none; flex: 0 0 auto; height: 96px; box-sizing: border-box; gap: 6px; padding: 6px; }
html.tm-rows .tm-row { display: flex; }
#tmTop { margin-top: 8px; }
/* cards spread to both edges (first left, last right) when they fit; a row that overflows scrolls from the left */
.tm-scroll { flex: 1; min-width: 0; display: flex; gap: 6px; align-items: stretch; justify-content: space-between; overflow-x: auto; scrollbar-width: none; }
.tm-scroll::-webkit-scrollbar { display: none; }
.tm-c { position: relative; flex: 0 0 auto; box-sizing: border-box; cursor: pointer; color: #fff; font: 700 12px 'Baloo 2', system-ui, sans-serif;
  background: linear-gradient(160deg, rgba(30,62,82,.94), rgba(8,24,34,.96)); border: 2px solid rgba(255,255,255,.14); border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,.35); }
.tm-c::before { content: ''; position: absolute; left: -2px; top: 8px; bottom: 8px; width: 4px; border-radius: 0 3px 3px 0; background: var(--c); }
.tm-ava { width: 24px; height: 24px; border-radius: 50%; overflow: hidden; background: rgba(255,255,255,.12); flex: 0 0 auto; }
.tm-ava svg { width: 100%; height: 100%; display: block; }
.tm-nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tm-rk { min-width: 17px; height: 17px; border-radius: 9px; background: #3a4a58; color: #cfd9e5; font-size: 10.5px; line-height: 17px; text-align: center; flex: 0 0 auto; }
.tm-rk.r1 { background: #ffd23f; color: #3b2a00; } .tm-rk.r2 { background: #d9dee5; color: #2d3645; } .tm-rk.r3 { background: #d08a4a; color: #3b2210; }
.tm-c .cash { color: #4ade80; font-weight: 800; } .tm-c .worth { color: #ffd23f; }
.tm-s { width: 92px; padding: 6px 6px 6px 9px; display: flex; flex-direction: column; justify-content: center; gap: 2px; }
.tm-s .tm-ava { width: 32px; height: 32px; } .tm-s .tm-nm { font-size: 13px; line-height: 1.15; } .tm-s .cash { font-size: 14px; line-height: 1.15; }
.tm-s .tm-rk { position: absolute; top: 5px; right: 5px; min-width: 20px; height: 20px; line-height: 20px; font-size: 11.5px; }
.tm-near { position: absolute; left: 50%; bottom: -5px; transform: translateX(-50%); white-space: nowrap; font-size: 9.5px; font-weight: 900; line-height: 13px; padding: 0 5px;
  border-radius: 7px; background: #e8323c; color: #fff; animation: tmnear 1.2s ease-in-out 6; }
@keyframes tmnear { 50% { opacity: .55; } }
.tm-b { width: 168px; padding: 5px 7px 6px 9px; display: grid; gap: 3px; align-content: center; }
.tm-b .r1 { display: flex; align-items: center; gap: 5px; } .tm-b .tm-nm { flex: 1; font-size: 12.5px; }
.tm-b .r2 { display: flex; gap: 8px; align-items: baseline; white-space: nowrap; } .tm-b .cash { font-size: 14px; } .tm-b .worth { font-size: 12px; }
.tm-goals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; }
.tm-goals span { display: flex; align-items: center; justify-content: center; gap: 1px; font-size: 10.5px; font-weight: 800; line-height: 16px; border-radius: 6px; background: rgba(0,0,0,.3); color: #cfd9e5; }
.tm-goals span.near { background: #b91c1c; color: #fff; } .tm-goals span.won { background: #2e9d4f; color: #fff; }
.tm-bd { display: flex; gap: 3px; flex-wrap: wrap; } .tm-bd:empty { display: none; }
.tm-bd span { font-size: 10px; font-weight: 800; border-radius: 999px; padding: 0 6px; background: rgba(255,210,63,.2); color: #ffd23f; white-space: nowrap; }
.tm-bd span.loan { background: rgba(248,113,113,.22); color: #fca5a5; }
.tm-c.turn { border-color: color-mix(in srgb, var(--c) 60%, #fff); box-shadow: 0 0 0 2px var(--c), 0 0 12px var(--c); }
.tm-c.turn .tm-nm { color: #ffd23f; }
.tm-c.me .tm-nm::after { content: ' · bạn'; color: rgba(255,255,255,.55); font-weight: 600; }
.tm-c.out { opacity: .38; filter: grayscale(1); }
/* seat played by the computer (player left or away) */
.tm-ava.auto { position: relative; overflow: visible; opacity: .7; }
.tm-ava.auto::after { content: '🤖'; position: absolute; right: -6px; bottom: -4px; font-size: 14px; line-height: 1; filter: drop-shadow(0 1px 1px rgba(0,0,0,.6)); }
.tm-s.auto { border-style: dashed; border-color: rgba(255,255,255,.35); }
.tm-s.auto .tm-nm, .tm-s.auto .cash { opacity: .75; }
.tm-team { position: absolute; left: 3px; top: 3px; font-size: 9px; font-weight: 900; line-height: 13px; min-width: 13px; text-align: center; padding: 0 3px; border-radius: 7px; background: var(--tc, #475569); color: #fff; box-shadow: 0 0 0 1.5px #fff; z-index: 2; }
.tm-auto { position: absolute; left: 50%; bottom: -5px; transform: translateX(-50%); white-space: nowrap; font-size: 9.5px; font-weight: 900; line-height: 13px; padding: 0 5px; border-radius: 7px; background: #475569; color: #fff; }
.tm-bd span.auto { background: #475569; color: #fff; }
#players .pl .badge.tm-off { background: #475569; color: #fff; }`;
  document.head.appendChild(css);
  const zoomBtn = document.createElement('button');
  zoomBtn.id = 'tmZoom'; zoomBtn.type = 'button'; zoomBtn.textContent = '🔍'; zoomBtn.title = 'Xem toàn bàn';
  box.appendChild(zoomBtn);

  // ── board box, zoom and camera ──
  let overview = false, tx = 0, ty = 0, held = null, followTok = null;
  // phone held sideways: the game keeps its own tilted view and side card columns; we only zoom inside the board box
  const sideways = () => !phone && PHONE && innerWidth > innerHeight && MODE === 'iso';
  const zoomNow = () => (overview ? 1 : sideways() ? ZOOM_SIDE : ZOOM);
  // zoom 1 = the whole board fits the box
  const boardSize = () => {
    const W = box.clientWidth, H = box.clientHeight, fitW = sideways() ? Math.min(W, H * VW / VH) : W, z = zoomNow();
    return [fitW * z, fitW * z * VH / VW];
  };
  // sideways: the box takes everything between the card columns, like the game's own fit() but without the aspect
  function sideSize() {
    const w = document.getElementById('wrap') || wrap, cs = getComputedStyle(w);
    const card = document.querySelector('#players .pl'), cardsW = card ? 2 * (card.offsetWidth + 14) : 0;
    return [Math.floor(w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - cardsW), Math.floor(w.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom))];
  }
  // free height for the board: from the top of the board area down to the dock, minus what sits below the board
  // in between (player row / cards; cards side by side share a band)
  function freeHeight() {
    const dock = document.querySelector('.dock'), top = wrap.getBoundingClientRect().top;
    const limit = dock ? dock.getBoundingClientRect().top : innerHeight, bands = [];
    // children of display: contents wrappers (the square page's player cards) are laid out as the stage's own
    const items = [...wrap.parentElement.children].flatMap(c => (getComputedStyle(c).display === 'contents' ? [...c.children] : [c]));
    for (const c of items) {
      if (c === wrap || c === dock || !c.offsetHeight) continue;
      const cs = getComputedStyle(c); if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      const r = c.getBoundingClientRect(); if (r.top < top) continue;
      bands.push([r.top - parseFloat(cs.marginTop), Math.min(limit, r.bottom + parseFloat(cs.marginBottom))]);
    }
    bands.sort((a, b) => a[0] - b[0]);
    let used = 0, end = -Infinity;
    for (const [a, b] of bands) { if (a > end) { used += b - a; end = b; } else if (b > end) { used += b - end; end = b; } }
    return Math.max(200, Math.floor(limit - top - used - 10));
  }
  function layout() {
    const side = sideways(), on = (phone && MODE === 'iso') || side;
    root.classList.toggle('tm-on', on);
    root.classList.toggle('tm-side', side);
    root.classList.toggle('tm-rows', on && !side && HEXPAGE && !!G && G.phase !== 'lobby');
    if (!on) { svg.style.width = svg.style.height = svg.style.transform = ''; return; }
    if (side) { const [w, h] = sideSize(); box.style.width = w + 'px'; box.style.height = h + 'px'; }
    else { box.style.width = (wrap.clientWidth - 8) + 'px'; box.style.height = freeHeight() + 'px'; }
    const [w, h] = boardSize(); svg.style.width = w + 'px'; svg.style.height = h + 'px';
    pan();
  }
  function pan() {
    const W = box.clientWidth, H = box.clientHeight, [w, h] = boardSize();
    tx = w <= W ? (W - w) / 2 : Math.min(W * OVER, Math.max(W - w - W * OVER, tx));
    ty = h <= H ? (H - h) / 2 : Math.min(H * OVER, Math.max(H - h - H * OVER, ty));
    svg.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
  }
  // camera: ease the token whose turn it is towards the centre of the box (one bounding box read per frame)
  // Cơ Hội / sự kiện / Gián Điệp cards are drawn at the board centre (#gCard, #gSpy): while zoomed the centre is
  // often off screen, so move them to the middle of the visible box and shrink them to fit
  const overlays = ['gCard', 'gSpy'].map(id => document.getElementById(id)).filter(Boolean);
  function centerOverlays() {
    const on = root.classList.contains('tm-on');
    for (const g of overlays) {
      if (!on || !g.firstChild || typeof CX !== 'number') { if (g.hasAttribute('transform')) g.removeAttribute('transform'); continue; }
      const m = svg.getScreenCTM(), b = box.getBoundingClientRect();
      if (!m || !m.a) continue;
      // size measured once per new card (its pop-in animation must not make it pump), cards are drawn around CX, CY
      if (g._tmCard !== g.firstChild) { const bb = g.getBBox(); g._tmCard = g.firstChild; g._tmSize = [Math.max(1, bb.width), Math.max(1, bb.height)]; }
      const k = Math.min(1, (b.width * 0.94) / (g._tmSize[0] * m.a), (b.height * 0.9) / (g._tmSize[1] * m.d));
      const c = new DOMPoint(b.left + b.width / 2, b.top + b.height / 2).matrixTransform(m.inverse());
      g.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${k.toFixed(3)}) translate(${-CX} ${-CY})`);
    }
  }
  function follow() {
    requestAnimationFrame(follow);
    centerOverlays();
    if (!root.classList.contains('tm-on') || overview) return;
    const tok = svg.querySelector('.token.turn');
    if (tok !== followTok) { followTok = tok; held = null; }
    if (!tok || held) return;
    const r = tok.getBoundingClientRect(), b = box.getBoundingClientRect();
    const dx = b.width / 2 - (r.left + r.width / 2 - b.left), dy = b.height / 2 - (r.top + r.height / 2 - b.top);
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    tx += dx * 0.18; ty += dy * 0.18; pan();
  }
  // drag to look around; the follow pauses until the turn moves on. A drag must not count as a tap on a square
  let drag = null;
  svg.addEventListener('pointerdown', e => { if (root.classList.contains('tm-on')) drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    drag.moved = true; held = followTok || true; tx = drag.tx + dx; ty = drag.ty + dy; pan();
  });
  // swallow only the click that ends a drag (browsers do not always send one, so never wait for a later click)
  let noClickUntil = 0;
  svg.addEventListener('click', e => { if (performance.now() < noClickUntil) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  const endDrag = () => { if (drag && drag.moved) noClickUntil = performance.now() + 120; drag = null; };
  svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', () => { drag = null; });
  zoomBtn.onclick = e => {
    e.stopPropagation();
    overview = !overview; held = null;
    zoomBtn.classList.toggle('on', overview); zoomBtn.title = overview ? 'Phóng to theo quân' : 'Xem toàn bàn';
    layout();
  };

  // ── money on the board ──
  // Square page: the game paints the rent of owned cities on their walls; add the buy price of unowned squares as a
  // pill just outside the outer edge.
  // Hexagon pages: draw all money ourselves (the game's rent pills are hidden on phones): owned squares show their
  // rent in the owner's colour, unowned ones their buy price. Like the square page, the label is painted on the short
  // wall that faces the viewer (outer wall on near rows, inner wall on far rows); on the left / right columns no wall
  // faces the viewer, so the label is a pill outside the outer edge.
  const NSV = 'http://www.w3.org/2000/svg', mk = (t, a) => { const e = document.createElementNS(NSV, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const FONT = 15, WALL_H = 21; // label size in board units (≈ 10–11 px on screen at the phone zoom)
  if (HEXPAGE) {
    const st = document.createElement('style');
    st.textContent = 'html.tm-on #gOwnB .rent-pill { display: none; }';
    document.head.appendChild(st);
  }
  const rentShown = () => typeof showRent === 'undefined' || showRent;
  function moneyOf(i) {
    const p = G.props[i];
    if (p.owner < 0) { const q = SQ[i]; return { label: fmt(q.t === 'city' ? q.base : q.price), fill: '#fffbe8', ink: '#6b4a00', line: '#d4b14a' }; }
    if (!HEXPAGE || !rentShown() || (SQ[i].t === 'city' && !(p.lv > 0)) || typeof rentBase !== 'function') return null;
    return { label: fmt(rentBase(G, i)), fill: col(p.owner).main, ink: '#fff', line: '#fff' };
  }
  // pill outside the outer edge: pushed out along the outward direction on screen far enough that the whole pill
  // clears the square (left column → to the left, right column → to the right), so tokens never cover it
  function pill(g, i, m, half, dz) {
    const w = m.label.length * FONT * 0.56 + 12;
    const [ex, ey] = proj(...toB(i, 0, half), dz), [fx, fy] = proj(...toB(i, 0, half + 10), dz);
    const d = Math.hypot(fx - ex, fy - ey) || 1, ux = (fx - ex) / d, uy = (fy - ey) / d;
    // side columns (outward ≈ horizontal): far enough to clear the token standing on the square; elsewhere hug the edge
    const off = (Math.abs(ux) > 0.85 ? 24 : 6) + Math.abs(ux) * w / 2 + Math.abs(uy) * WALL_H / 2 + (uy > 0 ? (typeof SLAB === 'number' ? SLAB : 14) : 0);
    // square page (45° diamond): just past the outer edge, as the pushed-out position floats away from the square
    const [x, y] = HEXPAGE ? [ex + ux * off, ey + uy * off] : proj(...toB(i, 0, half + 13), dz);
    const t = mk('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
    t.append(mk('rect', { x: -w / 2, y: -WALL_H / 2, width: w, height: WALL_H, rx: WALL_H / 2, fill: m.fill, stroke: m.line, 'stroke-width': 1.4 }));
    const tx = mk('text', { class: 'tm-price', y: 1, fill: m.ink }); tx.textContent = m.label; t.append(tx);
    g.appendChild(t);
  }
  // wall of the short edge facing the viewer; null when none does (left / right columns)
  function wallOf(i, half, dz) {
    let best = null;
    for (const side of [1, -1]) { // +y = outer edge, -y = inner edge (tile frame)
      const [ax, ay] = proj(...toB(i, -CW / 2 + TI, side * (half - TI)), dz), [bx, by] = proj(...toB(i, CW / 2 - TI, side * (half - TI)), dz);
      const [cx, cy] = proj(...toB(i, 0, side * (half - TI)), dz), [nx, ny] = proj(...toB(i, 0, side * (half + 10)), dz);
      const nl = Math.hypot(nx - cx, ny - cy) || 1, down = (ny - cy) / nl; // how much the wall's outside faces the viewer
      if (down > 0.45 && (!best || down > best.down)) best = ax < bx ? { a: [ax, ay], b: [bx, by], down } : { a: [bx, by], b: [ax, ay], down };
    }
    return best;
  }
  function paintWall(g, wall, m) {
    const { a, b } = wall, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const top = (typeof SLAB === 'number' ? SLAB : 14) / 2 - WALL_H / 2 + 1; // centred on the wall, a bit taller than it
    const pts = [[a[0], a[1] + top], [b[0], b[1] + top], [b[0], b[1] + top + WALL_H], [a[0], a[1] + top + WALL_H]].map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
    g.append(mk('polygon', { points: pts, fill: m.fill, stroke: m.line, 'stroke-width': 1.2, 'stroke-linejoin': 'round' }));
    // text along the edge, verticals kept upright, like paint on the wall
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + top + WALL_H / 2;
    const tg = mk('g', { transform: `matrix(${ux.toFixed(4)} ${uy.toFixed(4)} 0 1 ${mx.toFixed(1)} ${my.toFixed(1)})` });
    const tx = mk('text', { class: 'tm-price', y: 1, fill: m.ink }); tx.textContent = m.label; tg.append(tx);
    g.append(tg);
  }
  let priceKey = '';
  function prices() {
    const on = root.classList.contains('tm-on') && G && G.props;
    let g = document.getElementById('tmPrice');
    if (!on) { if (g) g.remove(); priceKey = ''; return; }
    const ms = PROPS.map(i => (G.props[i] ? moneyOf(i) : null));
    const key = JSON.stringify([VW, VH, K, G.lift, ms.map(m => m && [m.label, m.fill])]);
    if (key === priceKey && g && g.parentNode === svg) return;
    priceKey = key;
    if (g) g.remove();
    g = mk('g', { id: 'tmPrice', 'pointer-events': 'none' });
    svg.insertBefore(g, document.getElementById('gTokens') || null); // under the tokens
    const half = (typeof CORNER === 'number' ? CORNER : 94) / 2, liftH = typeof LIFT_H === 'number' ? LIFT_H : 18;
    PROPS.forEach((i, k) => {
      const m = ms[k]; if (!m) return;
      const dz = G.lift === i ? -liftH : 0, wall = HEXPAGE ? wallOf(i, half, dz) : null;
      if (wall) paintWall(g, wall, m); else pill(g, i, m, half, dz);
    });
  }

  // ── who is playing for a seat ──
  // A person who left (connection lost) or is away (💤) has their seat played by the computer. The game's own cards
  // only add a small 📴 after the name for a lost connection; say it in words, on the phone cards and on the web cards
  const AUTO_TEXT = { off: '📴 mất kết nối · máy đánh thay', afk: '⏳ vắng mặt · máy đánh thay' };
  function autoState(s) {
    const x = G && G.seats && G.seats[s];
    if (!x || x.type !== 'human' || (G.pl[s] && G.pl[s].out)) return '';
    if (x.remote && x.online === false) return 'off';
    if (x.afk) return 'afk';
    return '';
  }
  if (typeof renderPlayers === 'function') {
    const origRender = renderPlayers;
    window.renderPlayers = function () {
      const r = origRender.apply(this, arguments);
      try {
        // web cards: the game already writes "vắng mặt · máy đánh thay" for 💤; add the lost-connection case
        for (const s of SEATS) {
          if (autoState(s) !== 'off') continue;
          const card = document.querySelector('#players .pl.s' + s);
          if (!card || card.querySelector('.tm-off')) continue;
          // the game only adds the badge row when the player has a badge: make one if needed
          let props = card.querySelector('.pl-props');
          if (!props) { props = el('div', 'pl-props'); card.appendChild(props); }
          props.prepend(el('span', 'badge tm-off', AUTO_TEXT.off));
        }
      } catch (e) {}
      return r;
    };
  }

  // ── player rows (hexagon pages) ──
  let top = null, bot = null, botScroll = null, topScroll = null, rowKey = '', rowTurn = -1;
  if (HEXPAGE) {
    const mkRow = id => { const r = document.createElement('div'); r.className = 'tm-row'; r.id = id; const s = document.createElement('div'); s.className = 'tm-scroll'; r.appendChild(s); return [r, s]; };
    [top, topScroll] = mkRow('tmTop'); [bot, botScroll] = mkRow('tmBot');
    wrap.parentNode.insertBefore(top, wrap); wrap.parentNode.insertBefore(bot, wrap.nextSibling);
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const worthOf = s => (typeof shownWorth === 'function' ? shownWorth(s) : netWorth(G, s));
  const ava = (s, auto) => { const a = el('div', 'tm-ava' + (auto ? ' auto' : '')); a.appendChild(chibiSvg(G.pl[s].char, true)); return a; };
  const nameOfSeat = s => (G.seats[s].type === 'bot' ? '🤖 ' : '') + (G.seats[s].name || '?');
  // Team Mode: team badge ("A", "B"… in the card corner, full name as tooltip), colours of the page's team chips
  const teamBadge = (s, long) => {
    const t = G.mode === 'team' && G.seats[s] ? G.seats[s].team : null;
    if (!Number.isInteger(t)) return null;
    const name = typeof teamName === 'function' ? teamName(t) : 'Đội ' + 'ABCD'[t], b = el('span', 'tm-team', long ? name : name.replace(/^Đội /, ''));
    if (typeof TEAM_COLS !== 'undefined' && TEAM_COLS[t]) b.style.setProperty('--tc', TEAM_COLS[t]);
    b.title = name;
    return b;
  };
  function bigCard(s, rank, cls) {
    const P = G.pl[s], c = el('div', 'tm-c tm-b' + cls), st = autoState(s);
    const r1 = el('div', 'r1'); r1.append(ava(s, !!st), el('span', 'tm-nm', nameOfSeat(s))); if (rank) r1.append(el('span', 'tm-rk r' + rank, rank));
    const r2 = el('div', 'r2');
    if (P.out) r2.append(el('span', '', 'phá sản')); else r2.append(el('span', 'cash', fmt(P.cash)), el('span', 'worth', '🏠 ' + fmt(worthOf(s))));
    c.append(r1, r2);
    const tb = teamBadge(s, false); if (tb) c.append(tb);
    const sk = typeof skillMini === 'function' ? skillMini(s, G) : null; if (sk) c.append(sk);
    if (!P.out) {
      const gs = el('div', 'tm-goals');
      for (const g of goalsOf(G, s)) { const x = el('span', g.n >= g.max ? 'won' : g.max - g.n === 1 ? 'near' : '', `${g.ico}${g.n}/${g.max}`); x.title = g.name; gs.appendChild(x); }
      const bd = el('div', 'tm-bd');
      if (st) bd.append(el('span', 'auto', AUTO_TEXT[st]));
      if (P.loan && typeof loanOwed === 'function') bd.append(el('span', 'loan', '🏦 nợ ' + fmt(loanOwed(P.loan, G.round))));
      if (P.jail) bd.append(el('span', '', '🏝️ Côn Đảo'));
      if (P.bus) bd.append(el('span', '', '🚌 đi xe'));
      c.append(gs, bd);
    }
    return c;
  }
  function smallCard(s, rank, cls) {
    const P = G.pl[s], st = !P.out && autoState(s), c = el('div', 'tm-c tm-s' + cls + (st ? ' auto' : ''));
    c.append(ava(s, !!st), el('span', 'tm-nm', nameOfSeat(s)), el('span', 'cash', P.out ? 'phá sản' : fmt(P.cash)));
    if (rank) c.append(el('span', 'tm-rk r' + rank, rank));
    const tb = teamBadge(s, false); if (tb) c.append(tb);
    const sk = typeof skillMini === 'function' ? skillMini(s, G) : null; if (sk) c.append(sk);
    const near = !P.out && goalsOf(G, s).find(g => g.max - g.n === 1);
    if (st) c.append(el('span', 'tm-auto', st === 'off' ? '📴 máy chơi thay' : '⏳ máy chơi thay'));
    else if (near) c.append(el('span', 'tm-near', `${near.ico} 1 bước nữa`));
    return c;
  }
  function rows() {
    if (!HEXPAGE) return;
    const on = root.classList.contains('tm-on') && !root.classList.contains('tm-side') && G && G.seats && G.phase !== 'lobby';
    if (root.classList.contains('tm-rows') !== !!on) { root.classList.toggle('tm-rows', !!on); origFit(); layout(); }
    if (!on) { rowKey = ''; return; }
    const turn = typeof shownTurn === 'function' ? shownTurn() : G.turn;
    const me = SEATS.findIndex(k => G.seats[k] && isMine(k));
    const key = JSON.stringify([turn, me, G.mode, G.props.map(p => p && [p.owner, p.lv]), SEATS.map(s => G.seats[s] && [G.seats[s].name, G.seats[s].team, G.seats[s].type, autoState(s), G.pl[s].cash, G.pl[s].out, G.pl[s].jail, G.pl[s].bus, G.pl[s].char, colIdx(s), G.pl[s].loan && G.pl[s].loan.amt, worthOf(s)])]);
    if (key === rowKey) return; rowKey = key;
    const live = SEATS.filter(s => G.seats[s] && !G.pl[s].out).sort((a, b) => worthOf(b) - worthOf(a));
    // play order starting after me; first half above the board, second half below; my card pinned bottom right
    const seq = SEATS.map(k => (Math.max(me, 0) + 1 + k) % NS).filter(k => G.seats[k] && k !== me), half = Math.ceil((seq.length + (me >= 0 ? 1 : 0)) / 2);
    const card = s => {
      const rank = G.pl[s].out ? 0 : live.indexOf(s) + 1, cls = (s === turn ? ' turn' : '') + (s === me ? ' me' : '') + (G.pl[s].out ? ' out' : '');
      const c = (s === turn || s === me ? bigCard : smallCard)(s, rank, cls);
      c.style.setProperty('--c', col(s).main); c.dataset.s = s; c.onclick = () => openPlayer(s);
      return c;
    };
    let turnEl = null;
    for (const [sc, list] of [[topScroll, seq.slice(0, half)], [botScroll, seq.slice(half)]]) {
      sc.innerHTML = '';
      for (const s of list) { const c = card(s); sc.appendChild(c); if (s === turn) turnEl = [sc, c]; }
    }
    const old = bot.querySelector(':scope > .tm-c'); if (old) old.remove();
    if (me >= 0) bot.appendChild(card(me));
    // keep the turn card in view; the other row goes back to its start
    if (turn !== rowTurn) for (const sc of [topScroll, botScroll]) {
      const t = turnEl && turnEl[0] === sc ? turnEl[1] : null;
      sc.scrollTo({ left: t ? Math.max(0, t.offsetLeft - sc.offsetLeft - 4) : 0, behavior: 'smooth' });
    }
    rowTurn = turn;
  }

  // the game also calls its own fit() directly (event handlers bound before this file loaded), which resets the
  // box to the viewBox aspect: put it back whenever it drifts
  const settle = () => {
    if (!root.classList.contains('tm-on')) return;
    const want = sideways() ? sideSize() : [box.clientWidth, freeHeight()];
    if (Math.abs(box.clientHeight - want[1]) > 4 || Math.abs(box.clientWidth - want[0]) > 4) layout();
  };
  setInterval(() => { try { prices(); rows(); settle(); } catch (e) { console.warn('mobile.js', e); } }, 300);
  addEventListener('resize', () => setTimeout(layout, 50));
  if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(wrap.parentElement);
  // the page may already be in its phone view (fit() only calls setView when the mode changes)
  if (MODE === 'flat') window.setView('flat', K);
  window.fit();
  requestAnimationFrame(follow);
})();
