// Tycoon 2 (hand-written): loaded after the game script of tycoon2/index.html.
// Map picker in "Ván mới" (offline) and in the online lobby, help text numbers for the current board, and the page
// reload when the board changes. Hooks into the game by wrapping its global functions (renderSetup, syncLobby,
// guestMsg) instead of editing tycoon-hex code, so upstream changes merge without conflicts.
'use strict';
(() => {
  const M = T2.maps;
  const need = { renderSetup: typeof renderSetup, syncLobby: typeof syncLobby, guestMsg: typeof guestMsg, netSend: typeof netSend };
  for (const [k, t] of Object.entries(need)) if (t !== 'function') console.error('Tycoon 2: game function ' + k + ' is missing (tycoon-hex changed: update tycoon2/t2-ui.js)');

  // ── help text: <span data-t2="key"> (see build.js) ──
  const vals = {
    ns: NS, ns1: NS - 1, board: `${MAP.shape.toLowerCase()} ${N} ô`, cash: fmt(START_CASH), cash2: fmt(START_CASH * 2),
    gold: GOLD_N, tours: TOURS.length, groups: GROUP_WIN, landmarks: LANDMARK_WIN,
  };
  for (const e of document.querySelectorAll('[data-t2]')) if (e.dataset.t2 in vals) e.textContent = vals[e.dataset.t2];

  // ── map picker ──
  const style = document.createElement('style');
  style.textContent = `
.t2-maps { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 4px; }
.t2-map { position: relative; display: flex; align-items: center; gap: 10px; text-align: left; padding: 8px 10px; border-radius: 14px; border: 2px solid #d6dde6; background: #f6f8fb; color: #23324a; font: inherit; cursor: pointer; }
.t2-map svg { flex: 0 0 auto; width: 40px; height: 40px; }
.t2-map .t2-mt { display: grid; gap: 2px; min-width: 0; }
.t2-map b { font-size: 16px; font-weight: 800; line-height: 1.1; white-space: nowrap; }
.t2-map small { font-size: 11.5px; font-weight: 700; color: #5b6b80; line-height: 1.2; }
.t2-map i { font-size: 11px; font-style: normal; color: #7a8899; line-height: 1.2; }
.t2-map.on { border-color: #2e9d4f; background: #eaf7ee; box-shadow: 0 0 0 3px rgba(46,157,79,.18); }
.t2-map.on::after { content: '✓'; position: absolute; top: 6px; right: 8px; width: 18px; height: 18px; border-radius: 50%; background: #2e9d4f; color: #fff; font-size: 12px; font-weight: 900; line-height: 18px; text-align: center; }
.t2-map:disabled { cursor: default; opacity: .5; }
.t2-map.on:disabled { opacity: 1; }
.t2-map i.warn { color: #c0392b; font-weight: 700; }
`;
  document.head.appendChild(style);
  // little board outline: square ring / hexagon ring with a coloured start square
  const shapeSvg = m => {
    const n = m.SIDES, r = 19, a0 = n === 4 ? 45 : 90, pts = k => Array.from({ length: n }, (_, j) => { const a = (a0 + 360 / n * j) * Math.PI / 180; return [22 + k * Math.cos(a), 22 + k * Math.sin(a)].map(v => v.toFixed(1)).join(','); }).join(' ');
    return `<svg viewBox="0 0 44 44" aria-hidden="true"><polygon points="${pts(r)}" fill="#2e9d4f" stroke="#1d6b35" stroke-width="2"/><polygon points="${pts(r * .58)}" fill="#f6f8fb" stroke="#1d6b35" stroke-width="1.5"/><circle cx="${n === 4 ? 35.4 : 22}" cy="${n === 4 ? 35.4 : 40}" r="3.6" fill="#ffd23f" stroke="#8a5a00" stroke-width="1"/></svg>`;
  };
  function renderMaps(box, online) {
    if (!box) return;
    box.innerHTML = '';
    const humans = online && G ? G.seats.filter(x => x && x.type === 'human').length : 0;
    const canPick = !online || (net.owner && G && G.phase === 'lobby');
    for (const m of Object.values(M.MAPS)) {
      const on = m.key === MAP_KEY, full = online && humans > m.NS;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 't2-map' + (on ? ' on' : ''); b.disabled = on || !canPick || full;
      b.title = on ? 'Đang chọn bàn này' : full ? '' : canPick ? `Đổi sang bàn ${m.name}` : 'Chỉ chủ phòng đổi được bàn';
      const note = full ? `<i class="warn">Phòng đang ${humans} người</i>` : '';
      b.innerHTML = `${shapeSvg(m)}<span class="t2-mt"><b>${m.name}</b><small>${M.mapLine(m)}</small>${note}</span>`;
      b.onclick = () => pick(m.key, online);
      box.appendChild(b);
    }
  }
  function pick(key, online) {
    if (key === MAP_KEY) return;
    try { playTap(); } catch (e) {}
    // online: the server rebuilds the lobby for the new board and everyone reloads onto it (guestMsg below)
    if (online) { netSend({ t: 'cfg', map: key }); return; }
    try { sessionStorage.setItem('typhu2.openSetup', '1'); } catch (e) {}
    T2.go(key);
  }

  // ── hooks ──
  const _renderSetup = renderSetup;
  renderSetup = function () { const r = _renderSetup.apply(this, arguments); renderMaps($('suMap'), false); return r; };
  const _syncLobby = syncLobby;
  syncLobby = function () { const r = _syncLobby.apply(this, arguments); renderMaps($('lbMap'), true); return r; };
  const _guestMsg = guestMsg;
  guestMsg = function (d) {
    // the room is on another board (host changed it, or the link was opened on the wrong board): reload onto it
    if (d && d.t === 'state' && d.G && M.MAPS[d.G.map] && d.G.map !== MAP_KEY && net.code) {
      net.dead = true; // no "connection lost" sheet while the page reloads
      T2.go(d.G.map, '#room=' + net.code);
      return;
    }
    return _guestMsg.apply(this, arguments);
  };

  // boot: the game script may already have opened "Ván mới" (first visit of this board) before the hooks existed
  let reopen = false;
  try { reopen = sessionStorage.getItem('typhu2.openSetup') === '1'; sessionStorage.removeItem('typhu2.openSetup'); } catch (e) {}
  if (reopen && !net.on) { renderSetup(); $('setupSheet').hidden = false; }
  else if (!$('setupSheet').hidden) renderMaps($('suMap'), false);
  // board drawn: fade out the switch cover (online: once the room state arrived, or after 4 s at the latest)
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(T2.uncover));
  if (!net.on) ready();
  else { const t0 = Date.now(), wait = setInterval(() => { if ((G && net.seat >= 0) || Date.now() - t0 > 4000) { clearInterval(wait); ready(); } }, 100); }
})();
