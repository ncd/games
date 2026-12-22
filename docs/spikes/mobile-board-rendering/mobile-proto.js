// THROWAWAY SPIKE PROTOTYPE — "zoom & pan, camera follows the active token" for phone portrait.
// Not loaded by the game. Inject it into /tycoon/ or /tycoon-hex/ (e.g. Playwright page.addScriptTag,
// or paste into devtools). It only touches the DOM from outside: no edits to index.html / engine.js,
// which is how a real version would stay isolated from the upstream-synced files (one <script src> line).
//
// How it works:
// - Only active in the phone portrait "flat" view (MODE === 'flat').
// - The <svg id="board"> keeps its viewBox but gets a layout size Z times the box (so it rasterises
//   crisply at the zoomed size once), the box clips it, and the camera pans with a CSS translate only
//   (compositor work, no SVG relayout/repaint per frame).
// - Camera eases toward the active token (.token.turn); one-finger drag pans manually and pauses the
//   follow until the turn changes; double-tap or the 🔍 button toggles overview (Z = 1).
// - The dice / action cluster (#mid) that normally sits in the middle of the board is moved to the
//   bottom of the box so it does not cover the followed token.
(function mobileProto() {
  if (window.__mobileProto) return; window.__mobileProto = true;
  const hex = !!document.querySelector('#mobile-block');
  document.documentElement.classList.remove('is-phone'); // hex: bypass the phone block for the spike
  const ZOOM = { square: 1.65, hex: 2.4 }[hex ? 'hex' : 'square'];
  const Z_OVERRIDE = +new URLSearchParams(location.search).get('z');
  const box = document.getElementById('boardBox'), svg = document.getElementById('board');
  const css = document.createElement('style');
  css.textContent = `
    html.mp-on #boardBox { overflow: hidden; border-radius: 14px; }
    html.mp-on #board { position: absolute; left: 0; top: 0; will-change: transform; }
    html.mp-on #mid { top: auto; bottom: 6px; transform: translateX(-50%) scale(.8); transform-origin: 50% 100%; }
    html.mp-on .mid .actions { top: auto; bottom: 100%; margin: 0 0 4px; }
    #mpZoom { position: absolute; right: 6px; top: 6px; z-index: 7; width: 36px; height: 36px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,.4); background: rgba(0,0,0,.45); color: #fff; font-size: 18px; display: none; }
    html.mp-on #mpZoom { display: block; }`;
  document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'mpZoom'; btn.textContent = '🔍'; box.appendChild(btn);

  let z = Z_OVERRIDE || ZOOM, overview = false, tx = 0, ty = 0, manualUntilTurn = null, lastTurnTok = null;
  const active = () => typeof MODE !== 'undefined' && MODE === 'flat';
  const zoomNow = () => (overview ? 1 : z);
  function layout() {
    const on = active();
    document.documentElement.classList.toggle('mp-on', on);
    if (!on) { svg.style.width = svg.style.height = svg.style.transform = ''; return; }
    const W = box.clientWidth, H = box.clientHeight, Zn = zoomNow();
    svg.style.width = W * Zn + 'px'; svg.style.height = H * Zn + 'px';
  }
  function clamp() {
    const W = box.clientWidth, H = box.clientHeight, Zn = zoomNow();
    tx = Math.min(0, Math.max(W - W * Zn, tx)); ty = Math.min(0, Math.max(H - H * Zn, ty));
  }
  const apply = () => { clamp(); svg.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`; };
  // follow loop: only reads one bounding box per frame and writes one transform
  function tick() {
    requestAnimationFrame(tick);
    if (!active() || overview) return;
    const tok = svg.querySelector('.token.turn');
    if (tok !== lastTurnTok) { lastTurnTok = tok; manualUntilTurn = null; }
    if (!tok || manualUntilTurn) return;
    const r = tok.getBoundingClientRect(), b = box.getBoundingClientRect();
    // keep the token in the upper-middle of the window (the dice cluster sits at the bottom)
    const wantX = b.width / 2 - (r.left + r.width / 2 - b.left), wantY = b.height * 0.4 - (r.top + r.height / 2 - b.top);
    if (Math.abs(wantX) + Math.abs(wantY) < 1) return;
    tx += wantX * 0.18; ty += wantY * 0.18; apply();
  }
  // manual pan + double-tap overview
  let drag = null, lastTap = 0;
  svg.addEventListener('pointerdown', e => { if (active()) drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; });
  svg.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    drag.moved = true; manualUntilTurn = lastTurnTok || true; tx = drag.tx + dx; ty = drag.ty + dy; apply();
  });
  svg.addEventListener('pointerup', () => { if (drag && drag.moved) svg.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }); drag = null; });
  svg.addEventListener('pointerup', e => {
    const now = e.timeStamp; if (now - lastTap < 300) toggle(); lastTap = now;
  });
  function toggle() {
    const b = box.getBoundingClientRect(), Zo = zoomNow();
    overview = !overview; layout();
    // keep the view centre stable when zooming back in
    const k = zoomNow() / Zo; tx = b.width / 2 - (b.width / 2 - tx) * k; ty = b.height / 2 - (b.height / 2 - ty) * k; apply();
  }
  btn.onclick = e => { e.stopPropagation(); toggle(); };
  window.mobileProto = { toggle, setZoom: v => { z = v; layout(); apply(); }, get state() { return { z, overview, tx, ty }; } };
  window.addEventListener('resize', () => setTimeout(() => { layout(); apply(); }, 50));
  new ResizeObserver(() => { layout(); apply(); }).observe(box);
  layout(); apply(); requestAnimationFrame(tick);
})();
