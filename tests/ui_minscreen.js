// Browser check of the "screen too small" block (owner decision 2026-12-24: physical screen Full HD 1920x1080 or larger; ?fakescreen=WxH simulates it)
// A phone (short side of the real screen < 600 CSS px) in landscape is let through, in portrait it is asked to turn (D21, 2026-12-25).
// Also of the softer "browser window too small" block (viewport short side < 640 or long side < 1000 CSS px).
//   PLAYWRIGHT_CORE=/path/to/playwright-core node tests/ui_minscreen.js [PORT] [OUT_DIR]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3962', base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PAGES = ['/tycoon/', '/tycoon-hex/', '/tycoon2/?map=square', '/tycoon2/?map=hex'];
const Q = `(() => { const e = document.getElementById('minscreen'); if (!e) return { shown: false, mode: '' }; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2), tl = document.elementFromPoint(2, 2);
  return { shown: cs.display !== 'none', mode: e.getAttribute('data-mode'), cover: r.width >= innerWidth && r.height >= innerHeight, txt: e.textContent, onTop: !!top && e.contains(top) && !!tl && e.contains(tl) }; })()`;
const ROT = /Vui lòng xoay ngang màn hình \(chỉ hỗ trợ chế độ ngang, Full HD trở lên\)/, SCR = /Màn hình quá nhỏ\. Trò chơi chỉ hỗ trợ màn hình Full HD \(1920×1080\) trở lên\./, WIN = /Cửa sổ trình duyệt quá nhỏ, hãy phóng to cửa sổ\./;
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const open = async (pg, w, h, q = '', scr = [w, h]) => { const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: scr[0], height: scr[1] } }), p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(base + pg + (q ? (pg.includes('?') ? '&' : '?') + q : ''), { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 }); await p.waitForTimeout(400); return [ctx, p]; };
  const state = p => p.evaluate(Q);
  for (const pg of PAGES) {
    // unsupported physical screens: the screen message with the detected resolution, covering everything
    for (const [fw, fh] of [[1280, 720], [1366, 768], [844, 390], [390, 844], [1024, 768], [1919, 1079 - 20]]) {
      const [ctx, p] = await open(pg, 1920, 1080, `fakescreen=${fw}x${fh}`), s = await state(p);
      ok(s.shown && s.mode === 'screen' && s.cover && s.onTop && SCR.test(s.txt) && s.txt.includes(`${fw} × ${fh}`) && !p.errs.length, `${pg} fakescreen ${fw}x${fh}: screen block covers the page, shows the resolution${p.errs.length ? ' ERR ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // supported physical screens (either orientation, 1px rounding tolerance): no block on a big window
    for (const [fw, fh] of [[1920, 1080], [2560, 1440], [2048, 1536], [1900, 1070]]) {
      const [ctx, p] = await open(pg, 1280, 800, `fakescreen=${fw}x${fh}`), s = await state(p);
      ok(!s.shown && !p.errs.length, `${pg} fakescreen ${fw}x${fh}: not blocked`);
      await ctx.close();
    }
    // real (not faked) small screens that are not phones (short side 600 or more)
    for (const [w, h] of [[960, 600], [1024, 768], [1280, 720], [1366, 768]]) { const [ctx, p] = await open(pg, w, h), s = await state(p); ok(s.shown && s.mode === 'screen' && s.cover, `${pg} real screen ${w}x${h}: screen block`); await ctx.close(); }
    // supported screen, tiny browser window: the soft window message
    for (const [w, h] of [[900, 600], [990, 800], [1100, 630], [800, 700]]) {
      const [ctx, p] = await open(pg, w, h, 'fakescreen=1920x1080'), s = await state(p);
      ok(s.shown && s.mode === 'window' && s.cover && s.onTop && WIN.test(s.txt) && s.txt.includes(`${w} × ${h}`), `${pg} full HD, window ${w}x${h}: window block`);
      await ctx.close();
    }
  }
  // portrait viewports are never supported (landscape only), even on a Full HD or bigger physical screen; rotating lifts the block
  for (const pg of PAGES) {
    for (const [w, h] of [[1080, 1920], [1536, 2048], [768, 1024], [600, 960]]) {
      const [ctx, p] = await open(pg, w, h, 'fakescreen=2560x1440'), s = await state(p);
      ok(s.shown && s.mode === 'rotate' && s.cover && s.onTop && ROT.test(s.txt) && !p.errs.length, `${pg} portrait ${w}x${h}: rotate block`);
      if (w === 1080) { await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); ok(!(await state(p)).shown, `${pg}: rotating to landscape 1920x1080 hides it`); await p.setViewportSize({ width: 1080, height: 1920 }); await p.waitForTimeout(500); ok((await state(p)).mode === 'rotate', `${pg}: rotating back to portrait shows it again`); }
      await ctx.close();
    }
    for (const [w, h] of [[1920, 1080], [2560, 1440]]) { const [ctx, p] = await open(pg, w, h, `fakescreen=${w}x${h}`), s = await state(p); ok(!s.shown && !p.errs.length, `${pg} landscape ${w}x${h}: not blocked`); await ctx.close(); }
  }
  // phones: landscape passes without any resolution check, portrait asks to turn the phone, only an unusably small viewport is blocked
  const TURN = /Hãy xoay ngang màn hình.*Trò chơi chỉ chơi được khi điện thoại nằm ngang/;
  for (const pg of PAGES) {
    for (const [w, h, scr, q] of [[844, 390, [844, 390]], [755, 360, [844, 390]], [667, 331, [375, 667]], [568, 320, [568, 320]], [720, 285, [800, 360]], [844, 390, [844, 390], 'fakescreen=1280x720']]) {
      const [ctx, p] = await open(pg, w, h, q, scr), s = await state(p); ok(!s.shown && !p.errs.length, `${pg} phone ${scr.join('x')} in landscape, window ${w}x${h}${q ? ' ?' + q : ''}: not blocked`);
      if (w === 755) {
        await p.setViewportSize({ width: 390, height: 755 }); await p.waitForTimeout(500); let t = await state(p); ok(t.shown && t.mode === 'rotate' && t.cover && t.onTop && TURN.test(t.txt) && !/Full HD/.test(t.txt), `${pg} phone turned to portrait: rotate block, no Full HD text`);
        await p.setViewportSize({ width: 755, height: 360 }); await p.waitForTimeout(500); ok(!(await state(p)).shown, `${pg} phone turned back: not blocked`);
      }
      await ctx.close();
    }
    for (const [w, h] of [[390, 844], [360, 640]]) { const [ctx, p] = await open(pg, w, h), s = await state(p); ok(s.shown && s.mode === 'rotate' && s.cover && s.onTop && TURN.test(s.txt), `${pg} phone in portrait ${w}x${h}: rotate block`); await ctx.close(); }
    for (const [w, h] of [[540, 300], [844, 240]]) { const [ctx, p] = await open(pg, w, h, '', [844, 390]), s = await state(p); ok(s.shown && s.mode === 'window' && s.cover, `${pg} phone, window ${w}x${h}: window block`); await ctx.close(); }
  }
  // inert while blocked, lifted on resize / rotate, blocked again when shrunk
  for (const pg of PAGES) {
    const [ctx, p] = await open(pg, 800, 600, 'fakescreen=1920x1080');
    const inert = () => p.evaluate(`[...document.body.children].some(c => c.hasAttribute('inert'))`);
    await p.mouse.click(300, 200); await p.keyboard.press('Enter');
    ok(await inert() && !p.errs.length, `${pg}: page content is inert while blocked, no errors`);
    await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(500);
    let s = await state(p); ok(!s.shown && !(await inert()), `${pg}: small window -> 1280x720 hides the overlay and un-inerts the page`);
    await p.setViewportSize({ width: 900, height: 600 }); await p.waitForTimeout(500);
    s = await state(p); ok(s.shown && s.mode === 'window' && s.cover, `${pg}: big -> 900x600 shows the window block again`);
    await p.setViewportSize({ width: 1024, height: 768 }); await p.waitForTimeout(500);
    s = await state(p); ok(!s.shown && !p.errs.length, `${pg}: 1024x768 hides it${p.errs.length ? ' ERR ' + p.errs.join('|') : ''}`);
    await p.setViewportSize({ width: 1080, height: 684 }); await p.waitForTimeout(500);
    s = await state(p); ok(!s.shown && !p.errs.length, `${pg}: iPad browser viewport 1080x684 hides it`);
    await ctx.close();
  }
  // ?minscreen=0 disables both blocks (also with a fake screen)
  for (const pg of PAGES) for (const q of ['minscreen=0', 'minscreen=0&fakescreen=1280x720']) { const [ctx, p] = await open(pg, 844, 390, q), s = await state(p); ok(!s.shown && !p.errs.length, `${pg} @844x390 ?${q}: not blocked`); await ctx.close(); }
  await b.close(); sv.kill(); console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
