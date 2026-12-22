// THROWAWAY SPIKE PROTOTYPE v2 — phone portrait board: tilted 3D view + zoom & pan + buy prices.
// Injected from outside like mobile-proto.js (no edits to index.html / engine.js).
// Changes from v1 (mobile-proto.js):
// - tilted view: where the game would switch to the top-down 'flat' view on a phone, keep the tilted 'iso'
//   view (raised tiles with visible side walls) at PHONE_K; window.__mpPhone tells the other scripts it is on
// - the board box fills all the height left between the rows around it (not the viewBox aspect)
// - camera keeps the active token in the CENTRE of the box; panning may go a bit past the board edge so a
//   token on the edge can still be centred
// - buy price on every square nobody owns yet (owned squares already show the rent pill)
(function mobileProto2() {
  if (window.__mobileProto) return; window.__mobileProto = true;
  const hex = !!document.querySelector('#mobile-block');
  document.documentElement.classList.remove('is-phone'); // hex: bypass the phone block for the spike
  const PHONE_K = hex ? 0.72 : 0.62;                 // tilt (1 = top-down)
  const ZOOM = hex ? 2.3 : 1.7;                       // tiles at ~11 px names on a 390 px wide phone
  const OVER = 0.3;                                    // how far (× box size) the camera may pan past the edge
  const box = document.getElementById('boardBox'), svg = document.getElementById('board'), wrap = box.closest('.board-wrap');

  // ── tilted view instead of 'flat' on phones ──
  const origSetView = setView;
  window.__mpPhone = false;
  setView = function (mode, k) {
    if (mode === 'flat') {
      window.__mpPhone = true;
      if (MODE === 'iso' && Math.abs(K - PHONE_K) < 1e-6) return; // already tilted: no rebuild
      return origSetView('iso', PHONE_K);
    }
    window.__mpPhone = false;
    return origSetView(mode, k);
  };
  // fit() sizes the box from the viewBox aspect; on a phone the box takes all the free height instead
  const origFit = fit;
  fit = function () { const r = origFit.apply(this, arguments); layout(); apply(); return r; };

  const css = document.createElement('style');
  css.textContent = `
    html.mp-on .board-wrap { padding: 0 4px; }
    html.mp-on #boardBox { overflow: hidden; border-radius: 14px; }
    html.mp-on #board { position: absolute; left: 0; top: 0; will-change: transform; }
    html.mp-on #mid { top: auto; bottom: 6px; transform: translateX(-50%) scale(.8); transform-origin: 50% 100%; }
    html.mp-on .mid .actions { top: auto; bottom: 100%; margin: 0 0 4px; }
    #mpZoom { position: absolute; right: 6px; top: 6px; z-index: 7; width: 36px; height: 36px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,.4); background: rgba(0,0,0,.45); color: #fff; font-size: 18px; display: none; }
    html.mp-on #mpZoom { display: block; }
    .mp-price { font: 800 13px 'Baloo 2', system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; pointer-events: none; }`;
  document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'mpZoom'; btn.textContent = '🔍'; box.appendChild(btn);

  let overview = false, tx = 0, ty = 0, manualUntilTurn = null, lastTurnTok = null;
  const active = () => window.__mpPhone;
  const zoomNow = () => (overview ? 1 : ZOOM);
  // board drawn at width W × zoom, keeping the viewBox aspect; the box shows a window onto it
  const size = () => { const W = box.clientWidth, Zn = zoomNow(); return [W * Zn, W * Zn * VH / VW]; };
  function layout() {
    const on = active();
    document.documentElement.classList.toggle('mp-on', on);
    if (!on) { svg.style.width = svg.style.height = svg.style.transform = ''; return; }
    // box = from the top of the board area down to the dock, minus whatever sits below the board in between
    // (player rows / cards; cards side by side share a band)
    const dock = document.querySelector('.dock'), wt = wrap.getBoundingClientRect().top;
    const limit = dock ? dock.getBoundingClientRect().top : window.innerHeight, bands = [];
    for (const c of wrap.parentElement.children) {
      if (c === wrap || c === dock || !c.offsetHeight) continue;
      const cs = getComputedStyle(c); if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      const r = c.getBoundingClientRect(); if (r.top < wt) continue;
      bands.push([r.top - parseFloat(cs.marginTop), Math.min(limit, r.bottom + parseFloat(cs.marginBottom))]);
    }
    bands.sort((x, y) => x[0] - y[0]);
    let used = 0, end = -Infinity;
    for (const [a, b] of bands) { if (a > end) { used += b - a; end = b; } else if (b > end) { used += b - end; end = b; } }
    const h = Math.max(200, Math.floor(limit - wt - used - 10));
    box.style.width = (wrap.clientWidth - 8) + 'px'; box.style.height = h + 'px';
    const [w, hh] = size(); svg.style.width = w + 'px'; svg.style.height = hh + 'px';
  }
  function clamp() {
    const W = box.clientWidth, H = box.clientHeight, [w, h] = size();
    // board smaller than the box (overview): centre it; else allow panning OVER past each edge
    tx = w <= W ? (W - w) / 2 : Math.min(W * OVER, Math.max(W - w - W * OVER, tx));
    ty = h <= H ? (H - h) / 2 : Math.min(H * OVER, Math.max(H - h - H * OVER, ty));
  }
  const apply = () => { if (!active()) return; clamp(); svg.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`; };
  function tick() {
    requestAnimationFrame(tick);
    if (!active() || overview) return;
    const tok = svg.querySelector('.token.turn');
    if (tok !== lastTurnTok) { lastTurnTok = tok; manualUntilTurn = null; }
    if (!tok || manualUntilTurn) return;
    const r = tok.getBoundingClientRect(), b = box.getBoundingClientRect();
    // token in the centre of the box (dice cluster sits at the bottom edge)
    const wantX = b.width / 2 - (r.left + r.width / 2 - b.left), wantY = b.height / 2 - (r.top + r.height / 2 - b.top);
    if (Math.abs(wantX) + Math.abs(wantY) < 1) return;
    tx += wantX * 0.18; ty += wantY * 0.18; apply();
  }
  let drag = null, lastTap = 0;
  svg.addEventListener('pointerdown', e => { if (active()) drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; });
  svg.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    drag.moved = true; manualUntilTurn = lastTurnTok || true; tx = drag.tx + dx; ty = drag.ty + dy; apply();
  });
  svg.addEventListener('pointerup', e => {
    if (drag && drag.moved) svg.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true });
    else { if (e.timeStamp - lastTap < 300) toggle(); lastTap = e.timeStamp; }
    drag = null;
  });
  function toggle() { overview = !overview; layout(); apply(); }
  btn.onclick = e => { e.stopPropagation(); toggle(); };

  // ── buy price on unowned squares: small pill at the outer end of the tile, on the tile surface ──
  let priceKey = '';
  function prices() {
    if (!active() || !G) { const g = document.getElementById('mpPrice'); if (g) g.remove(); priceKey = ''; return; }
    const key = [VW, VH, K, G.props.map(p => p && p.owner).join()].join('|');
    let g = document.getElementById('mpPrice');
    if (key === priceKey && g && g.parentNode === svg) return;
    priceKey = key;
    if (g) g.remove();
    g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.id = 'mpPrice';
    // just above the token layer so tokens still cover it
    const tokLayer = svg.querySelector('#gTokens'); svg.insertBefore(g, tokLayer || null);
    for (const i of PROPS) {
      if (G.props[i].owner >= 0) continue;
      const q = SQ[i], label = fmt(q.t === 'city' ? q.base : q.price);
      const [x, y] = proj(...toB(i, 0, CORNER / 2 - 11));
      const w = label.length * 7.4 + 10;
      const pill = document.createElementNS('http://www.w3.org/2000/svg', 'g'); pill.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      pill.innerHTML = `<rect x="${-w / 2}" y="-9" width="${w}" height="18" rx="9" fill="#fffbe8" stroke="#d4b14a" stroke-width="1.2"/><text class="mp-price" y="1" fill="#6b4a00">${label}</text>`;
      g.appendChild(pill);
    }
  }
  setInterval(prices, 400);

  window.addEventListener('resize', () => setTimeout(() => { layout(); apply(); }, 50));
  new ResizeObserver(() => { layout(); apply(); }).observe(wrap);
  // the page may already be in the flat view (fit() only calls setView when the mode changes)
  if (MODE === 'flat') setView('flat', K);
  fit(); requestAnimationFrame(tick);
})();
