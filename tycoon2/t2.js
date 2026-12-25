// Tycoon 2 (hand-written): loaded after engine.js and before the game script of tycoon2/index.html.
// Picks the board for this page (?map=square|hex, else the last one used), exposes it to the game script
// (MAP_KEY, MAP, TycoonHexEngine) and provides the square board geometry. One page = one board: changing the
// board reloads the page with another ?map= (online, the server keeps your seat by device id).
'use strict';
const T2 = (() => {
  const M = Tycoon2Maps, LAST = 'typhu2.map';
  // T2_FIXED = { map, kp }: a page locked to one board (tycoon/ = square), no ?map= and its own storage prefix
  const FIXED = typeof T2_FIXED === 'object' && T2_FIXED && M.MAPS[T2_FIXED.map] ? T2_FIXED : null;
  const pageUrl = key => location.href.split(/[?#]/)[0] + (FIXED ? '' : '?map=' + key);
  const q = new URLSearchParams(location.search).get('map');
  let key = FIXED ? FIXED.map : M.MAPS[q] ? q : null;
  if (!FIXED) {
    if (!key) try { key = localStorage.getItem(LAST); } catch (e) {}
    if (!M.MAPS[key]) key = M.DEFAULT_MAP;
    try { localStorage.setItem(LAST, key); } catch (e) {}
    if (q !== key) history.replaceState(null, '', pageUrl(key) + (!FIXED && /[?&]sandbox=1(&|$)/.test(location.search) ? '&sandbox=1' : '') + (/[?&]pace=[\d.]+/.exec(location.search) || [''])[0].replace('?', '&') + location.hash); // the skill sandbox and ?pace= flags survive the ?map= rewrite // reload / bookmark keeps the board
  }
  // board switch = page reload; hide it behind a felt-green cover that fades in before leaving and is already up
  // when the new page starts (t2-ui.js fades it out once the board is drawn), so there is no white flash
  const SWITCH = 'typhu2.switching';
  const cover = document.createElement('style');
  cover.textContent = `
html.t2-cover body::after { content: var(--t2-msg, ''); position: fixed; inset: 0; z-index: 2147483600; display: grid; place-items: center;
  background: radial-gradient(ellipse at 50% 45%, #1f7a52, #0b3d27 75%); color: #fff; font: 800 20px 'Baloo 2', system-ui, sans-serif;
  letter-spacing: .3px; opacity: 1; transition: opacity .28s ease; pointer-events: all; }
html.t2-cover.t2-in body::after { opacity: 0; }
html.t2-cover.t2-out body::after { opacity: 0; pointer-events: none; }
html.t2-cover { background: #0b3d27; }`;
  document.head.appendChild(cover);
  const coverMsg = name => document.documentElement.style.setProperty('--t2-msg', JSON.stringify(`Đang chuyển sang bàn ${name}…`));
  try { const w = sessionStorage.getItem(SWITCH); if (w) { sessionStorage.removeItem(SWITCH); coverMsg(w); document.documentElement.classList.add('t2-cover'); } } catch (e) {}
  const go = (k, hash = '') => {
    try { localStorage.setItem(LAST, k); sessionStorage.setItem(SWITCH, M.mapOf(k).name); } catch (e) {}
    const root = document.documentElement, url = pageUrl(k) + hash;
    coverMsg(M.mapOf(k).name);
    root.classList.add('t2-cover', 't2-in');          // start transparent…
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('t2-in'))); // …and fade in
    setTimeout(() => { location.href = url; }, 300);
  };
  // called by t2-ui.js when the page is ready: fade the cover out
  const uncover = () => {
    const root = document.documentElement;
    if (!root.classList.contains('t2-cover')) return;
    root.classList.add('t2-out');
    setTimeout(() => root.classList.remove('t2-cover', 't2-out'), 350);
  };

  // Square board "Tứ Phương" (9 × 9 squares, 32 around the edge) drawn by the tycoon-hex renderer: same names as the
  // geometry block of tycoon-hex (see build.js) so the rest of the page works unchanged. Hex-only names are mapped
  // onto their square meaning: COS30 = cos(180° / sides), hexPts = the board polygon (4 vertices, apothem r·COS30),
  // RM = radius through the corner centres, PAD_R chosen so hexPts(RM + PAD_R + 6) is the board edge + 5 px.
  function squareGeo(N, PER, rot45) {
    const CORNER = 94, CW = 76, CSCALE = 1, RAD = Math.PI / 180, SIZE = CORNER * 2 + CW * (PER - 1);
    // BW / BH = width / height of the board on screen before tilting: the diagonal when the board is turned 45°
    const BW = rot45 ? Math.round(SIZE * Math.SQRT2) : SIZE, BH = BW;
    const COS30 = Math.SQRT1_2, RM = (SIZE / 2 - CORNER / 2) * Math.SQRT2, PAD_R = (SIZE / 2 + 5) * Math.SQRT2 - 6 - RM;
    const VERT = k => 45 + 90 * k;
    // start bottom-right, then left along the bottom row, up the left column, right along the top, down the right column
    const FRAMES = Array.from({ length: N }, (_, i) => {
      const k = Math.floor(i / PER), j = i % PER, L = SIZE - CORNER / 2, h = CORNER / 2;
      const [vx, vy] = [[L, L], [h, L], [h, h], [L, h]][k], [ux, uy] = [[-1, 0], [0, -1], [1, 0], [0, 1]][k];
      if (j === 0) return { cx: vx, cy: vy, rot: 0 };
      const d = CORNER / 2 + (j - 0.5) * CW;
      return { cx: vx + ux * d, cy: vy + uy * d, rot: 90 * k };
    });
    const frameOf = i => FRAMES[i];
    const TF = i => { const f = FRAMES[i]; return `translate(${f.cx.toFixed(2)} ${f.cy.toFixed(2)}) rotate(${f.rot})`; };
    const toB = (i, x, y) => { const f = FRAMES[i], a = f.rot * RAD, c = Math.cos(a), sn = Math.sin(a); return [f.cx + x * c - y * sn, f.cy + x * sn + y * c]; };
    const fromB = (i, X, Y) => { const f = FRAMES[i], a = -f.rot * RAD, c = Math.cos(a), sn = Math.sin(a), dx = X - f.cx, dy = Y - f.cy; return [dx * c - dy * sn, dx * sn + dy * c]; };
    const PAD_PTS = [[-CORNER / 2, -CORNER / 2], [CORNER / 2, -CORNER / 2], [CORNER / 2, CORNER / 2], [-CORNER / 2, CORNER / 2]];
    const hexPts = r => Array.from({ length: 4 }, (_, k) => [SIZE / 2 + r * Math.cos(VERT(k) * RAD), SIZE / 2 + r * Math.sin(VERT(k) * RAD)]);
    // step numbers sit along the inner edge of the squares; a corner's number goes where the two inner edges meet
    const stepAt = (i, d) => {
      if (i % PER) return toB(i, 0, -d);
      const f = FRAMES[i]; return [f.cx + Math.sign(SIZE / 2 - f.cx) * d, f.cy + Math.sign(SIZE / 2 - f.cy) * d];
    };
    return { CORNER, CW, PAD_R, CSCALE, RAD, COS30, RM, BH, BW, SIZE, VERT, FRAMES, frameOf, TF, toB, fromB, PAD_PTS, hexPts, stepAt };
  }
  // geometry for the page: hexGeo is tycoon-hex's own block; every name it declares must exist for the square board too
  function geo(hexGeo, names) {
    const MAP = M.mapOf(key), E = Tycoon2Engine.forMap(key);
    const g = MAP.key === 'hex' ? hexGeo() : squareGeo(E.N, E.PER, !!MAP.ROT45);
    const miss = names.filter(n => !(n in g));
    if (miss.length) throw new Error('Tycoon 2: square board geometry lacks ' + miss.join(', ') + ' (tycoon-hex changed its geometry block: add them in tycoon2/t2.js)');
    return g;
  }
  return { key, map: M.mapOf(key), maps: M, KP: FIXED ? FIXED.kp : 'typhu2.' + key + '.', fixed: !!FIXED, pageUrl, go, uncover, geo };
})();
const MAP_KEY = T2.key, MAP = T2.map;
const TycoonHexEngine = Tycoon2Engine.forMap(MAP_KEY); // the game script was written for tycoon-hex's engine global
