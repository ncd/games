// Browser checks for mobile.js (phone portrait layout of tycoon, tycoon-hex, tycoon2 both boards; desktop, iPad and
// phone landscape must stay unchanged). Starts the server itself; screenshots go to OUT_DIR.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/mobile_ui.js [PORT] [OUT_DIR]
// QUICK=1 skips playing a turn with real taps. Needs Google Chrome (channel 'chrome').
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3636', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PAGES = [['tycoon', '/tycoon/', 4], ['hex', '/tycoon-hex/', 10], ['t2-square', '/tycoon2/?map=square', 4], ['t2-hex', '/tycoon2/?map=hex', 10]];
(async () => {
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // Real phones in portrait are blocked ("xoay ngang", checked below). The portrait layout of mobile.js still serves narrow non-phone windows
  // (aw < 700), so it is exercised with a 390 x 844 viewport on a screen that is not a phone (screen short side >= 600).
  const phone = { viewport: { width: 390, height: 844 }, screen: { width: 1024, height: 1366 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  for (const [tag, path, n] of PAGES) {
    console.log('── ' + tag);
    const ctx = await b.newContext(phone), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /mobile\.js/.test(m.text()))) errs.push(m.text()); });
    await p.goto(base + path, { waitUntil: 'networkidle' });
    await p.evaluate(`for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < ${n} ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame();`); await p.waitForTimeout(2500);
    await p.waitForTimeout(800);
    const st = await p.evaluate("({ on: document.documentElement.classList.contains('tm-on'), rows: document.documentElement.classList.contains('tm-rows'), blocked: getComputedStyle($('mobile-block')).display !== 'none', MODE, K, box: [$('boardBox').clientWidth, $('boardBox').clientHeight], svgW: $('board').getBoundingClientRect().width, prices: document.querySelectorAll('#tmPrice > g').length })");
    console.log(JSON.stringify(st));
    ok(st.on && st.MODE === 'iso' && st.K < 1, 'tilted phone view on');
    ok(!st.blocked, 'not blocked in portrait');
    ok(st.box[1] > 380, 'board box fills free height (' + st.box[1] + 'px)');
    ok(st.svgW > st.box[0] * 1.5, 'board zoomed');
    ok(st.prices > 10, 'buy prices drawn (' + st.prices + ')');
    // every page (tycoon/ is generated from tycoon-hex too): player rows above / below the board
    const r = await p.evaluate("({ cards: document.querySelectorAll('.tm-c').length, me: !!document.querySelector('#tmBot > .tm-c.me.tm-b'), goals: document.querySelectorAll('#tmBot > .tm-c.me .tm-goals span').length, old: getComputedStyle($('players')).display })");
    ok(st.rows && r.cards === n && r.me && r.goals === 4 && r.old === 'none', `player rows: ${r.cards} cards, my big card pinned with 4 goals`);
    // drag pans and does not open a square
    const bb = await p.evaluate("(() => { const r = $('boardBox').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
    const t0 = await p.evaluate("$('board').style.transform");
    // drag one way, then the other (the camera may already sit at the pan limit on one side)
    let moved = false;
    for (const d of [[-60, -40], [60, 40]]) {
      await p.mouse.move(bb[0], bb[1]); await p.mouse.down(); await p.mouse.move(bb[0] + d[0], bb[1] + d[1], { steps: 6 }); await p.mouse.up();
      await p.waitForTimeout(300);
      if (await p.evaluate("$('board').style.transform") !== t0) moved = true;
    }
    ok(moved && await p.evaluate("$('propSheet').hidden"), 'drag pans the board, no square opened');
    // tap a square opens its sheet
    const sq = await p.evaluate("(() => { const b = $('boardBox').getBoundingClientRect(); for (const e of sqEls) { const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; if (x > b.x + 20 && x < b.right - 20 && y > b.y + 20 && y < b.bottom - 60) { const h = document.elementFromPoint(x, y); if (h && h.closest('#board') && !h.closest('.token') && h.closest('.sq')) return [x, y, +e.dataset.i]; } } return null; })()");
    if (sq) { await p.touchscreen.tap(sq[0], sq[1]); await p.waitForTimeout(400); }
    ok(sq && !(await p.evaluate("$('propSheet').hidden")), 'tap on a square opens its info sheet');
    await p.evaluate("$('propSheet').hidden = true");
    // a Cơ Hội card (drawn at the board centre) is moved into the visible box while zoomed
    await p.evaluate("showCard(CARDS[4])"); await p.waitForTimeout(500);
    const cardIn = await p.evaluate("(() => { const c = $('gCard').getBoundingClientRect(), b = $('boardBox').getBoundingClientRect(); return c.width > 50 && c.left >= b.left - 1 && c.right <= b.right + 1 && c.top >= b.top - 1 && c.bottom <= b.bottom + 1; })()");
    ok(cardIn, 'Cơ Hội card shown inside the visible box');
    await p.evaluate("$('gCard').innerHTML = ''");
    // loan / repay pills (action buttons above ĐỔ) stay clear of the throw-power arc and the dice
    await p.evaluate("G.pl[0].loan = null; const b = document.createElement('button'); b.className = 'lv'; b.textContent = 'test'; $('actions').appendChild(b);");
    const clear = await p.evaluate("(() => { const a = $('actions').getBoundingClientRect(), arc = $('diceStage').querySelector('.powerArc, #powerArc') || $('diceStage'); const r = arc.getBoundingClientRect(); return a.height === 0 || a.bottom <= r.top + 1; })()");
    ok(clear, 'action buttons clear of the dice / throw-power arc');
    await p.evaluate("$('actions').lastChild && $('actions').lastChild.textContent === 'test' && $('actions').lastChild.remove()");
    // zoom button
    await p.tap('#tmZoom'); await p.waitForTimeout(300);
    const ov = await p.evaluate("[$('board').getBoundingClientRect().width, $('boardBox').clientWidth]");
    ok(Math.abs(ov[0] - ov[1]) < 2, '🔍 shows the whole board');
    await p.tap('#tmZoom'); await p.waitForTimeout(300);
    // play my own turn with real taps: roll when it is my turn
    let rolled = false;
    for (let k = 0; k < (process.env.QUICK ? 0 : 300) && !rolled; k++) {
      const s = await p.evaluate("G.phase === 'play' && G.turn === 0 && G.step === 'roll' && !busy() && !pending");
      if (s) { const before = await p.evaluate('G.seq'); await p.tap('#dice'); await p.waitForTimeout(1500); rolled = await p.evaluate('G.seq') > before; }
      else {
        // answer any other prompt of mine with the first action button
        if (await p.evaluate("G.turn === 0 && !busy() && !pending && G.step !== 'roll' && !!document.querySelector('#actions button:not(:disabled)')")) await p.tap('#actions button:not(:disabled)').catch(() => {});
        await p.waitForTimeout(500);
      }
    }
    if (!process.env.QUICK) ok(rolled, 'tap on the dice rolls on my turn');
    await p.evaluate("G.seats[0].type = 'bot'; drive(null);");
    await p.waitForTimeout(process.env.QUICK ? 25000 : 15000);
    const cam = await p.evaluate("(() => { const t = document.querySelector('#board .token.turn'), b = $('boardBox').getBoundingClientRect(); if (!t) return null; const r = t.getBoundingClientRect(); return [Math.round(r.x + r.width / 2 - b.x - b.width / 2), Math.round(r.y + r.height / 2 - b.y - b.height / 2)]; })()");
    console.log('token offset from box centre', JSON.stringify(cam));
    const fin = await p.evaluate("[$('boardBox').clientHeight, $('boardBox').getBoundingClientRect().bottom, (document.querySelector('#tmBot') && document.querySelector('#tmBot').offsetHeight ? document.querySelector('#tmBot').getBoundingClientRect().top : Math.min(...[...document.querySelectorAll('#players .pl')].map(e => e.getBoundingClientRect().top).filter(t => t > $('boardBox').getBoundingClientRect().top)))]");
    ok(fin[0] > 380 && fin[2] - fin[1] < 40, 'after play: box ' + fin[0] + 'px tall, gap to next row ' + Math.round(fin[2] - fin[1]) + 'px');
    await p.screenshot({ path: `${out}/${tag}-390x844.png` });
    ok(!errs.length, 'no JS errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  // phone held in portrait: blocking "xoay ngang" overlay on every page; rotating to landscape lifts it
  for (const path of ['/tycoon/', '/tycoon-hex/', '/tycoon2/?map=square', '/tycoon2/?map=hex']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
    const q = "(() => { const e = $('mobile-block'), r = e.getBoundingClientRect(); return { shown: getComputedStyle(e).display !== 'none', cover: r.width >= innerWidth && r.height >= innerHeight, txt: /Xoay ngang/i.test(e.textContent) }; })()";
    const a = await p.evaluate(q);
    await p.screenshot({ path: `${out}/portrait-block-${path.replace(/[^a-z0-9]+/g, '-')}.png` });
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(500);
    const c = await p.evaluate(q);
    ok(a.shown && a.cover && a.txt && !c.shown && !errs.length, `phone ${path}: portrait blocked with the rotate message, landscape not${errs.length ? ' ERR ' + errs.join('|') : ''}`);
    await ctx.close();
  }
  // tycoon/ keeps the storage keys of the old square page: a game saved before resumes, settings carry over
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/tycoon/', { waitUntil: 'networkidle' });
    await p.evaluate("setup = ['you', 'bot', 'bot', 'off']; $('setupSheet').hidden = true; newLocalGame(); G.pl[0].cash = 4321; store.set('typhu.game', G); store.set('typhu.setup', setup); store.set('typhu.len', 'short');");
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    const k = await p.evaluate("({ cash: G && G.pl[0].cash, seats: G && G.seats.filter(Boolean).length, len: gameLen, prefix: ROOM_PREFIX, map: MAP_KEY, N })");
    ok(k.cash === 4321 && k.seats === 3 && k.len === 'short' && k.prefix === 'typhu2-vibe-' && k.map === 'square' && k.N === 32 && !errs.length, 'tycoon/: square board, saved game and settings (typhu.*) carry over, same room prefix' + (errs.length ? ' ERR ' + errs.join('|') : ''));
    await ctx.close();
  }
  // other screens: the phone layout must stay off
  for (const [tag, vp, extra] of [['desktop', { width: 1440, height: 900 }, {}], ['ipad-portrait', { width: 820, height: 1180 }, { isMobile: true, hasTouch: true }], ['phone-landscape', { width: 844, height: 390 }, { isMobile: true, hasTouch: true, screen: { width: 844, height: 390 } }]]) {
    for (const path of ['/tycoon/', '/tycoon-hex/', '/tycoon2/?map=square', '/tycoon2/?map=hex']) {
      const ctx = await b.newContext(Object.assign({ viewport: vp }, extra)), p = await ctx.newPage();
      const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.goto(base + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
      const s = await p.evaluate("({ on: document.documentElement.classList.contains('tm-on'), side: document.documentElement.classList.contains('tm-side'), rows: document.documentElement.classList.contains('tm-rows'), blocked: getComputedStyle($('mobile-block')).display !== 'none' })");
      if (tag === 'phone-landscape') {
        // phone held sideways: zoomed board between the card columns, never blocked, no portrait player rows
        await p.evaluate(`for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < 4 ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame(); G.seats[0].type = 'bot'; drive(null);`);
        await p.waitForTimeout(8000);
        const m = await p.evaluate(`(() => { const names = [...$('board').querySelectorAll('.sq-name')].filter(e => { const r = e.getBoundingClientRect(), b = $('boardBox').getBoundingClientRect(); return r.left > b.left && r.right < b.right && r.top > b.top && r.bottom < b.bottom; })
          .map(e => { const c = e.getScreenCTM(); return parseFloat(getComputedStyle(e).fontSize) * Math.sqrt(Math.abs(c.a * c.d - c.b * c.c)); }).sort((a, b) => a - b);
          const b = $('boardBox').getBoundingClientRect(), cards = [...document.querySelectorAll('#players .pl')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect());
          return { name: names.length ? +names[names.length >> 1].toFixed(1) : 0, box: [Math.round(b.width), Math.round(b.height)], overlap: cards.some(r => r.right > b.left + 2 && r.left < b.right - 2 && r.bottom > b.top + 2 && r.top < b.bottom - 2), prices: document.querySelectorAll('#tmPrice > g, #tmPrice > polygon').length, on: document.documentElement.classList.contains('tm-on') }; })()`);
        ok(s.side && !s.rows && !s.blocked && m.on && m.name >= 9 && !m.overlap && m.prices > 0 && !errs.length,
          `${tag} ${path}: zoomed sideways (names ${m.name}px, box ${m.box}, cards clear of the board: ${!m.overlap})${errs.length ? ' ERR ' + errs.join('|') : ''}`);
        await p.screenshot({ path: `${out}/landscape-${path.replace(/[^a-z0-9]+/g, '-')}.png` });
      } else ok(!s.on && !s.blocked && !errs.length, `${tag} ${path}: phone layout off${errs.length ? ' ERR ' + errs.join('|') : ''}`);
      await ctx.close();
    }
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); sv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERR', e.message); sv.kill(); process.exit(1); });
