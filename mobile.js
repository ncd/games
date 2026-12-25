// Camera for the Tycoon pages on a PHONE HELD IN LANDSCAPE (tycoon-hex/, and tycoon/ + tycoon2/ through the build).
// Loaded with one <script src="../mobile.js"> after the game scripts. On every other screen it returns at once.
// The whole board would be only ~260px tall on a phone, so this file
//   - zooms the board inside the box between the two card columns and keeps the token whose turn it is in the middle
//     (CSS translate only, no SVG repaint); drag to look around (follow resumes with the next turn), 🔍 = whole board
//   - paints the buy price next to every unowned square
//   - keeps the Cơ Hội / event / Gián Điệp cards (drawn at the board centre) in the middle of the visible box
// It wraps the page's global fit() and reads its globals (G, VW, VH, CX, CY, proj, toB, SQ, PROPS, phoneUi, phoneClear).
// The card layout itself is CSS in the page (html.is-phone). History: docs/spikes/mobile-board-rendering.md.
(function tycoonPhoneCamera() {
  'use strict';
  if (typeof PHONE === 'undefined' || !PHONE) return;
  const HEX = N / PER === 6, ZOOM = HEX ? 2.6 : 2.1;
  const OVER = 0.3; // the camera may pan this far (x box size) past the board edge
  const root = document.documentElement, box = $('boardBox'), svg = $('board'), wrap = $('wrap');
  const on = () => root.classList.contains('tm-on');

  const css = document.createElement('style');
  css.textContent = `
html.tm-on #boardBox { overflow: hidden; border-radius: 14px; }
html.tm-on #board { position: absolute; left: 0; top: 0; will-change: transform; touch-action: none; overflow: visible; } /* price pills may sit past the viewBox */
html.tm-on #mid { top: auto; bottom: 2px; transform: translateX(-50%) scale(.62); transform-origin: 50% 100%; } /* small dice so the followed token stays visible */
#tmZoom { position: absolute; left: 30px; top: 6px; z-index: 7; width: 38px; height: 38px; border-radius: 50%; padding: 0; border: 1px solid rgba(255,255,255,.4); background: rgba(0,0,0,.5); color: #fff; font-size: 18px; display: none; }
html.tm-on #tmZoom { display: block; }
#tmZoom.on { background: #ffd23f; color: #000; }
.tm-price { font: 800 15px 'Baloo 2', system-ui, sans-serif; letter-spacing: .2px; text-anchor: middle; dominant-baseline: central; }`;
  document.head.appendChild(css);
  const zoomBtn = document.createElement('button');
  zoomBtn.id = 'tmZoom'; zoomBtn.type = 'button'; zoomBtn.textContent = '🔍'; zoomBtn.title = 'Xem toàn bàn'; zoomBtn.setAttribute('aria-label', zoomBtn.title);
  box.appendChild(zoomBtn);

  // ── box and camera ──
  let overview = false, tx = 0, ty = 0, held = null, followed = null;
  // the box takes everything between the two card columns (centred: the wider side counts twice)
  function boxSize() {
    const cs = getComputedStyle(wrap), r = wrap.getBoundingClientRect();
    let side = 0;
    for (const c of document.querySelectorAll('#players .pl')) { const q = c.getBoundingClientRect(); side = Math.max(side, c.classList.contains('L') ? q.right - r.left : r.right - q.left); }
    return [Math.max(160, Math.floor(r.width - 2 * (side ? side + 4 : parseFloat(cs.paddingLeft)))), Math.floor(r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom))];
  }
  // size of the board drawing; zoom 1 = the whole board fits the box
  function boardSize() {
    const w = Math.min(box.clientWidth, box.clientHeight * VW / VH) * (overview ? 1 : ZOOM);
    return [w, w * VH / VW];
  }
  function layout() {
    const act = phoneUi();
    root.classList.toggle('tm-on', act);
    if (!act) { svg.style.width = svg.style.height = svg.style.transform = ''; return; }
    const [bw, bh] = boxSize(); box.style.width = bw + 'px'; box.style.height = bh + 'px';
    const [w, h] = boardSize(); svg.style.width = w + 'px'; svg.style.height = h + 'px';
    pan();
  }
  function pan() {
    const W = box.clientWidth, H = box.clientHeight, [w, h] = boardSize();
    tx = w <= W ? (W - w) / 2 : Math.min(W * OVER, Math.max(W - w - W * OVER, tx));
    ty = h <= H ? (H - h) / 2 : Math.min(H * OVER, Math.max(H - h - H * OVER, ty));
    svg.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
  }
  // the cards of #gCard / #gSpy are drawn around the board centre (CX, CY), often off screen while zoomed
  const overlays = [$('gCard'), $('gSpy')];
  // middle and size of what is drawn in g at its final size: .cardpop is still popping in, so its own (animated) transform is left out
  function cardBox(g) {
    const inv = g.getCTM().inverse(), pts = [];
    for (const e of g.querySelectorAll('.cardpop, :not(.cardpop) > text')) {
      const q = e.getBBox(), m = inv.multiply(e.parentNode.getCTM());
      for (const [x, y] of [[q.x, q.y], [q.x + q.width, q.y + q.height]]) pts.push(new DOMPoint(x, y).matrixTransform(m));
    }
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    return [[(l + r) / 2, (t + b) / 2], [r - l, b - t]];
  }
  function centreCards() {
    for (const g of overlays) {
      if (!on() || !g.firstChild) { if (g.hasAttribute('transform')) g.removeAttribute('transform'); continue; }
      const m = svg.getScreenCTM(), b = box.getBoundingClientRect(), cx = b.left + b.width / 2;
      if (!m || !m.a) continue;
      if (g._card !== g.firstChild) { g._card = g.firstChild; [g._mid, g._size] = cardBox(g); }
      const k = Math.min(1, (2 * phoneClear(cx) - 8) / (g._size[0] * m.a), (b.height * 0.94) / (g._size[1] * m.d));
      const c = new DOMPoint(cx, b.top + b.height / 2).matrixTransform(m.inverse());
      g.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) scale(${k.toFixed(3)}) translate(${(-g._mid[0]).toFixed(1)} ${(-g._mid[1]).toFixed(1)})`);
    }
  }
  // each frame: ease the token whose turn it is towards the middle of the box
  function follow() {
    requestAnimationFrame(follow);
    centreCards();
    if (!on() || overview) return;
    const tok = svg.querySelector('.token.turn');
    if (tok !== followed) { followed = tok; held = null; }
    if (!tok || held) return;
    const r = tok.getBoundingClientRect(), b = box.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (r.left + r.width / 2), dy = b.top + b.height / 2 - (r.top + r.height / 2);
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    tx += dx * 0.18; ty += dy * 0.18; pan();
  }
  // drag to look around; following pauses until the turn moves on
  let drag = null, noClickUntil = 0;
  svg.addEventListener('pointerdown', e => { if (on()) drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    drag.moved = true; held = true; tx = drag.tx + dx; ty = drag.ty + dy; pan();
  });
  svg.addEventListener('pointerup', () => { if (drag && drag.moved) noClickUntil = performance.now() + 120; drag = null; });
  svg.addEventListener('pointercancel', () => { drag = null; });
  // the click that ends a drag is not a tap on a square
  svg.addEventListener('click', e => { if (performance.now() < noClickUntil) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  zoomBtn.onclick = e => {
    e.stopPropagation();
    overview = !overview; held = null;
    zoomBtn.classList.toggle('on', overview); zoomBtn.title = overview ? 'Phóng to theo quân' : 'Xem toàn bàn'; zoomBtn.setAttribute('aria-label', zoomBtn.title);
    layout();
  };

  // ── buy price of unowned squares: a pill just outside the outer edge, under the tokens (the page draws the rents itself) ──
  let priceKey = '';
  function prices() {
    let g = $('tmPrice');
    if (!on() || !G || !G.props) { if (g) g.remove(); priceKey = ''; return; }
    const free = PROPS.filter(i => G.props[i] && G.props[i].owner < 0), key = [VW, VH, K, G.lift, free].join();
    if (key === priceKey && g) return;
    priceKey = key;
    if (g) g.remove();
    g = el('g', { id: 'tmPrice', 'pointer-events': 'none' }, null);
    svg.insertBefore(g, $('gTokens'));
    for (const i of free) {
      const label = fmt(SQ[i].t === 'city' ? SQ[i].base : SQ[i].price), w = label.length * 8.4 + 12;
      const [x, y] = proj(...toB(i, 0, CORNER / 2 + 13), G.lift === i ? -LIFT_H : 0), t = el('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` }, g);
      el('rect', { x: -w / 2, y: -10.5, width: w, height: 21, rx: 10.5, fill: '#fffbe8', stroke: '#d4b14a', 'stroke-width': 1.4 }, t);
      el('text', { class: 'tm-price', y: 1, fill: '#6b4a00' }, t).textContent = label;
    }
  }

  const pageFit = fit;
  window.fit = function () { const r = pageFit.apply(this, arguments); layout(); return r; };
  // listeners bound before this file loaded call the page's own fit(), which resets the box: put it back when it drifts
  setInterval(() => {
    prices();
    if (!on()) return;
    const [w, h] = boxSize();
    if (Math.abs(box.clientWidth - w) > 4 || Math.abs(box.clientHeight - h) > 4) layout();
  }, 300);
  addEventListener('resize', () => setTimeout(layout, 50));
  new ResizeObserver(layout).observe(wrap.parentElement);
  window.fit();
  requestAnimationFrame(follow);
})();
