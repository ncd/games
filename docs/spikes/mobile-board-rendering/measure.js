// run: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node measure.js
// Spike helper: measure on-screen label sizes of the tycoon boards on phone viewports.
// Usage: node measure.js <baseUrl> <outDir> [variant] [game...]
// variant: "before" (current UI) or "proposed" (injects mobile-proto.js). Env Z=<zoom> overrides the zoom,
// ORIENT=portrait|landscape|both, VPS=375x667,390x844, WAIT=<ms of bot play before measuring>.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const [, , BASE = 'http://localhost:3620', OUT = '.', VARIANT = 'before', ...GAMES] = process.argv;
const games = GAMES.length ? GAMES : ['tycoon', 'tycoon-hex'];
const VPS = (process.env.VPS || '375x667,390x844').split(',').map(v => v.split('x').map(Number));
const ORIENTS = (process.env.ORIENT || 'both') === 'both' ? ['portrait', 'landscape'] : [process.env.ORIENT];
const WAIT = +(process.env.WAIT || 25000);

// runs in the page: effective on-screen font size = CSS font-size × sqrt(|det(screen CTM)|)
const MEASURE = () => {
  const out = {};
  const add = (k, el) => {
    if (!el.getScreenCTM || !el.getClientRects().length) return;
    const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) return;
    let p = el, hidden = false; while (p && p.tagName !== 'svg') { if (getComputedStyle(p).display === 'none' || +getComputedStyle(p).opacity === 0) hidden = true; p = p.parentElement; }
    if (hidden) return;
    const m = el.getScreenCTM(), s = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    let fs = parseFloat(st.fontSize) * s;
    // textLength squeeze (fitSquareNames) shrinks glyphs horizontally; report the squeeze ratio separately
    (out[k] = out[k] || []).push(+fs.toFixed(2));
  };
  document.querySelectorAll('#board .sq-name').forEach(e => add('name', e));
  document.querySelectorAll('#board .sq-price').forEach(e => { if (/\d/.test(e.textContent) && e.textContent.length > 1) add('price', e); });
  document.querySelectorAll('#board .rent-pill text').forEach(e => add('rentPill', e));
  document.querySelectorAll('#mpOverlay .mp-name').forEach(e => add('name', e));
  document.querySelectorAll('#mpOverlay .mp-price').forEach(e => add('price', e));
  const sum = {};
  for (const [k, v] of Object.entries(out)) { v.sort((a, b) => a - b); sum[k] = { n: v.length, min: v[0], med: v[v.length >> 1], max: v[v.length - 1] }; }
  const r = document.getElementById('board').getBoundingClientRect(), vb = document.getElementById('board').viewBox.baseVal;
  sum.board = { w: Math.round(r.width), h: Math.round(r.height), vbW: Math.round(vb.width), scale: +(r.width / vb.width).toFixed(3), mode: window.MODE_DBG || (typeof MODE !== 'undefined' ? MODE : '?') };
  return sum;
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const rows = [];
  for (const game of games) for (const [w, h] of VPS) for (const orient of ORIENTS) {
    const [vw, vh] = orient === 'portrait' ? [w, h] : [h, w];
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, screen: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error(game, 'pageerror', e.message));
    const url = `${BASE}/${game}/` + (process.env.Z ? `?z=${process.env.Z}` : '');
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.classList.remove('is-phone')); // hex: bypass phone block
    await page.evaluate('newLocalGame()');
    await page.evaluate("for (const s of G.seats) s.type = 'bot'; drive(null);");
    if (VARIANT === 'proposed') await page.addScriptTag({ path: __dirname + '/mobile-proto.js' });
    // frame pacing while bots play: count rAF frames and long tasks (>50 ms)
    await page.evaluate(() => { window.__perf = { frames: 0, long: 0, longMs: 0, t0: performance.now() }; const f = () => { __perf.frames++; requestAnimationFrame(f); }; requestAnimationFrame(f);
      try { new PerformanceObserver(l => { for (const e of l.getEntries()) { __perf.long++; __perf.longMs += e.duration; } }).observe({ type: 'longtask', buffered: false }); } catch (e) {} });
    await page.waitForTimeout(WAIT); // let bots buy/build so rent pills and owner marks appear
    await page.evaluate(() => { for (const id of ['setupSheet','resultSheet','rulesSheet']) { const e = document.getElementById(id); if (e) e.hidden = true; } });
    await page.waitForTimeout(400);
    const m = await page.evaluate(MEASURE);
    m.perf = await page.evaluate(() => { const s = (performance.now() - __perf.t0) / 1000; return { fps: +(__perf.frames / s).toFixed(1), longTasks: __perf.long, longMs: Math.round(__perf.longMs) }; });
    m.tile = await page.evaluate(() => { const i = sqEls.findIndex((e, k) => k > 0 && e.querySelector('.sq-name')); const r = sqEls[i].getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const tag = `${VARIANT}-${game === 'tycoon' ? 'square' : 'hex'}-${vw}x${vh}` + (process.env.Z ? `-z${process.env.Z}` : '');
    await page.screenshot({ path: `${OUT}/${tag}.png`, scale: 'css' });
    rows.push({ tag, ...m });
    console.log(JSON.stringify({ tag, ...m }));
    await ctx.close();
  }
  await browser.close();
})();
