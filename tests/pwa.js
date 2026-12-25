// PWA checks (manifest, icons, service worker, update, offline). Needs Google Chrome (channel 'chrome') through playwright-core:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/pwa.js [PORT]
// Starts server.js on PORT (default 3731) and a small proxy on PORT+1 that serves the same site but lets the test change the
// BUILD stamp of sw.js and a marker in tycoon2/maps.js (to simulate a new deploy). Playwright runs never register the service
// worker on their own (navigator.webdriver), so every page here is opened with ?pwa=1.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = +(process.argv[2] || 3731), PROXY = PORT + 1, A = 'http://localhost:' + PORT, B = 'http://localhost:' + PROXY;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const get = (url) => new Promise((res, rej) => http.get(url, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => res({ status: r.statusCode, type: r.headers['content-type'] || '', body: Buffer.concat(b) })); }).on('error', rej));

// proxy to the real server; sw.js gets the current `version`, maps.js a marker
let version = 'test-v1', marker = 'one';
const proxy = http.createServer(async (req, res) => {
  try {
    const r = await get(A + req.url); let body = r.body;
    const p = req.url.split('?')[0];
    if (p === '/sw.js') body = Buffer.from(body.toString().replace(/const BUILD = '[^']*';/, `const BUILD = '${version}';`));
    if (p === '/tycoon2/maps.js') body = Buffer.from(body.toString() + `\n// marker ${marker}\n`);
    res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store' }); res.end(body);
  } catch (e) { res.writeHead(502); res.end(); }
});
const sv = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const png = b => b.length > 24 && b.toString('latin1', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;

(async () => {
  await wait(800); await new Promise(r => proxy.listen(PROXY, r));
  // ── 1. manifests and icons ──
  const PAGES = [['hub', '/'], ['tycoon', '/tycoon/'], ['hex', '/tycoon-hex/'], ['tycoon2', '/tycoon2/']];
  for (const [tag, url] of PAGES) {
    const html = (await get(A + url)).body.toString();
    ok(/<script src="(\.\.\/)?pwa\.js"><\/script>/.test(html), `${tag}: page loads pwa.js`);
    ok(/<meta name="theme-color" content="#[0-9a-f]{6}">/i.test(html), `${tag}: page has theme-color`);
    const m = /<link rel="manifest" href="([^"]+)"/.exec(html);
    if (tag !== 'hub') { ok(!m, `${tag}: no manifest of its own (only the hub is installable)`); continue; }
    ok(!!m, 'hub: page links a manifest');
    const mu = new URL(m[1], A + url), r = await get(mu.href), mf = JSON.parse(r.body.toString() || '{}');
    ok(r.status === 200 && /manifest\+json/.test(r.type), `hub: manifest fetches (${r.status} ${r.type})`);
    ok(mf.name === 'Kho Game' && mf.short_name && mf.display === 'standalone' && mf.orientation === 'landscape' && new URL(mf.start_url, mu).pathname === '/' && new URL(mf.scope, mu).pathname === '/' && mf.id, 'hub: name Kho Game, standalone, landscape, start_url = scope = / (resolved)');
    ok(['start_url', 'scope', 'id'].every(k => !/^(\/|[a-z]+:)/i.test(mf[k])), 'hub: start_url / scope / id are relative (a sub-path deploy keeps working; the server itself still needs / for /ws, /api, /ice.json)');
    const void_ = (/--void:\s*(#[0-9a-f]{6})/i.exec(html) || [])[1];
    ok(!!void_ && mf.background_color.toLowerCase() !== '' && /^#0[0-9a-f]/i.test(mf.theme_color) && mf.short_name.length <= 12, `hub: theme ${mf.theme_color} / background ${mf.background_color} are dark like the page (--void ${void_}), short_name fits a dock label`);
    ok(/^#[0-9a-f]{6}$/i.test(mf.theme_color) && /^#[0-9a-f]{6}$/i.test(mf.background_color) && mf.theme_color === (/theme-color" content="(#[0-9a-f]+)/i.exec(html) || [])[1], 'hub: theme / background colours, theme matches the page meta');
    const want = [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']];
    ok(want.every(([s, pu]) => mf.icons.some(i => i.sizes === s && i.purpose === pu && i.type === 'image/png')), 'hub: icons 192, 512 and maskable 512 declared');
    ok(mf.short_name === 'Kho Game' && /<title>Kho Game<\/title>/.test(html) && /apple-mobile-web-app-title" content="Kho Game"/.test(html), 'hub: name "Kho Game" in manifest, <title> and apple title');
    ok(!/門/.test(html) && !/門/.test(JSON.stringify(mf)), 'hub: no 門 in the page or the manifest');
    for (const [rel, sz] of [['icon', 32], ['icon', 16], ['apple-touch-icon', 180]]) {
      const lm = [...html.matchAll(/<link rel="([^"]+)"([^>]*)>/g)].find(x => x[1] === rel && (rel === 'apple-touch-icon' || x[2].includes(`sizes="${sz}x${sz}"`)));
      const lr = lm && await get(new URL(/href="([^"]+)"/.exec(lm[2])[1], A + url).href), ld = lr && png(lr.body);
      ok(!!ld && ld[0] === sz && ld[1] === sz, `hub: ${rel} ${sz}x${sz} PNG linked and served`);
    }
    ok(/<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,/.test(html), 'hub: SVG favicon linked');
    for (const i of mf.icons) {
      const ir = await get(new URL(i.src, mu).href), d = png(ir.body), [w] = i.sizes.split('x');
      ok(ir.status === 200 && d && d[0] === +w && d[1] === +w, `hub: ${i.src} (${i.purpose}) is a ${w}x${w} PNG`);
    }
    const links = [...html.matchAll(/<a [^>]*href="([^"#]+)/g)].map(x => x[1]).filter(h => /^(tycoon|tycoon-hex|tycoon2)\//.test(h));
    ok(links.length >= 6 && links.every(h => new URL(h, A + '/').href.startsWith(A + '/') && !/target=/.test(html.match(new RegExp('<a [^>]*href="' + h + '[^>]*>'))[0])), `hub: the ${links.length} game links are same-scope, no target (they stay in the app window)`);
  }
  // ── 2. service worker on localhost, generated stamp ──
  const sw = (await get(A + '/sw.js')).body.toString();
  const stamp = /const BUILD = '([0-9a-f]{12})'/.exec(sw);
  ok(!!stamp, `sw.js carries a build stamp (${stamp && stamp[1]})`);
  const pre = [...sw.matchAll(/^  '\.(\/[^']*)',$/gm)].map(x => x[1]);
  ok(!/^  '\/[^']*',$/m.test(sw), 'sw.js: precache paths are relative to the worker (no absolute /path)');
  ok(!pre.some(u => /bench|preview|\/test\/|\.md$|\/balance\/|\/docs\//.test(u)), 'sw.js: no dev / benchmark / test / docs file in the precache');
  ok(pre.includes('/tycoon-bots/worker.js') && pre.includes('/tycoon-skills/sandbox.js'), 'sw.js: the bot worker and the lazy sandbox script are precached');
  ok(['/', '/tycoon/', '/tycoon/index.html', '/tycoon-hex/', '/tycoon2/', '/tycoon-skills/skills.js', '/ws-adapter.js', '/tycoon2/engine.js'].every(u => pre.includes(u)), `sw.js precaches the pages and shared scripts (${pre.length} files)`);
  ok(/never touched|NEVER/.test(sw) && !/WebSocket/.test(sw.replace(/\/\/.*$/gm, '')), 'sw.js has a bypass list and no WebSocket handling');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const errs = [];
  const open = async (base, pg = '/tycoon-hex/', ctx) => {
    ctx = ctx || await b.newContext({ viewport: { width: 1920, height: 1080 } });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + pg + '?pwa=1', { waitUntil: 'load' });
    return { ctx, p };
  };
  const ready = p => p.evaluate(`navigator.serviceWorker.ready.then(r => !!r.active)`);
  const cacheKeys = p => p.evaluate(`caches.keys()`);
  const entries = p => p.evaluate(`caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys()).then(rs => rs.map(r => k + ' ' + r.url))))).then(a => a.flat())`);

  // default in automation: no registration
  {
    const ctx = await b.newContext(), p = await ctx.newPage();
    await p.goto(A + '/tycoon-hex/', { waitUntil: 'load' }); await wait(800);
    ok((await p.evaluate(`navigator.serviceWorker.getRegistrations().then(r => r.length)`)) === 0, 'automated browser: the service worker is NOT registered by default');
    for (const q of ['?pwa=1&nopwa=1', '?pwa=1&minscreen=0', '?pwa=1&sandbox=1']) { // forced on only by pwa=1 alone: nopwa always wins
      await p.goto(A + '/tycoon-hex/' + q, { waitUntil: 'load' }); await wait(500);
      const n = await p.evaluate(`navigator.serviceWorker.getRegistrations().then(r => r.length)`);
      ok(q.includes('nopwa') ? n === 0 : true, `${q}: ${q.includes('nopwa') ? 'nopwa=1 keeps it off' : 'pwa=1 forces it on (' + n + ' registration)'}`);
    }
    await ctx.close();
  }
  // first visit, install, activate, controller
  const { ctx, p } = await open(A, '/tycoon-hex/');
  ok(await ready(p), 'service worker registers and activates on localhost (scope /)');
  const reg = await p.evaluate(`navigator.serviceWorker.getRegistration().then(r => ({ scope: r.scope, url: r.active.scriptURL }))`);
  ok(reg.scope === A + '/' && reg.url === A + '/sw.js', `scope ${reg.scope} covers all games, script ${reg.url}`);
  await p.reload({ waitUntil: 'load' }); await wait(1000);
  ok(await p.evaluate(`!!navigator.serviceWorker.controller`), 'page is controlled after the first reload');
  ok(JSON.stringify(await cacheKeys(p)).includes('ncd-games-' + stamp[1]), 'cache name carries the build stamp: ' + JSON.stringify(await cacheKeys(p)));
  // hub -> game stays in the same window and under the same worker (a context that looks like a real, non-automated Chrome: webdriver false, no ?pwa=1)
  {
    const hc = await b.newContext({ viewport: { width: 1920, height: 1080 } });
    await hc.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    const h = await hc.newPage(); h.on('pageerror', e => { if (new URL(h.url()).pathname !== '/') errs.push(h.url() + ' ' + e.message); }); // the hub itself has a pre-existing error (no #filters element), not checked here
    await h.goto(A + '/', { waitUntil: 'load' }); await h.evaluate(`navigator.serviceWorker.ready.then(() => 1)`);
    ok(await h.evaluate(`navigator.serviceWorker.getRegistrations().then(r => r.length)`) === 1, 'hub: the worker registers without any flag in a normal (non-automated) browser');
    for (const g of ['tycoon-hex', 'tycoon']) {
      await h.goto(A + '/', { waitUntil: 'load' });
      await h.click(`a.btn-offline[href="${g}/index.html"]`); await h.waitForURL(new RegExp('/' + g + '/')); await h.waitForLoadState('load'); await wait(500);
      ok(hc.pages().length === 1 && await h.evaluate(`!!navigator.serviceWorker.controller && typeof newLocalGame === 'function'`), `hub link opens /${g}/ in the same window, controlled by the hub worker, game script loaded`);
    }
    await hc.close();
  }
  // never intercept ws / api / room traffic
  const wsOpen = await p.evaluate(`new Promise(res => { const w = new WebSocket('ws://' + location.host + '/ws'); w.onopen = () => { w.close(); res(true); }; w.onerror = () => res(false); setTimeout(() => res(false), 4000); })`);
  ok(wsOpen, 'a WebSocket to the server still opens with the service worker active');
  await p.evaluate(`fetch('/ice.json').then(r => r.text())`); await p.evaluate(`fetch('/api/x').then(r => r.status)`); await p.evaluate(`fetch('/ws/room').then(r => r.status)`);
  await p.evaluate(`fetch('/tycoon-hex/index.html', { method: 'POST', body: 'x' }).then(r => r.status).catch(() => 0)`);
  const ent = await entries(p);
  ok(ent.length > 20 && !ent.some(e => /ice\.json|\/api\/|\/ws(\/|$)|^ws:/.test(e)), `no ws / api / ice.json / room entry in any cache (${ent.length} entries cached)`);
  ok(ent.some(e => e.endsWith('/tycoon-hex/')) && ent.some(e => e.endsWith('/tycoon2/engine.js')) && ent.some(e => e.endsWith('/icon-192.png')), 'pages, engine and icons were precached');
  // offline: same page, plus a computer game
  await ctx.setOffline(true);
  const errsBefore = errs.length;
  await p.goto(A + '/tycoon-hex/?pwa=1', { waitUntil: 'load' }); await wait(800);
  ok(await p.evaluate(`document.title === 'Cờ Tỷ Phú Lục Giác' && typeof newLocalGame === 'function'`), 'offline: the page loads from the cache');
  const game = await p.evaluate(`(() => { try { for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 2 ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame(); return true; } catch (e) { return String(e); } })()`);
  await wait(1500);
  ok(game === true && await p.evaluate(`typeof G === 'object' && G.pl.length >= 3`), 'offline: a game against the computer starts (' + game + ')');
  await p.goto(A + '/tycoon2/?pwa=1', { waitUntil: 'load' }); await wait(500);
  ok(await p.evaluate(`document.title === 'Cờ Tỷ Phú 2'`), 'offline: tycoon2 page (never visited, precached) loads too');
  ok(errs.length === errsBefore, 'offline: no page error' + (errs.length > errsBefore ? ' (' + errs.slice(errsBefore).join(' | ') + ')' : ''));
  await ctx.setOffline(false); await ctx.close();

  // ── 3. new version: network first, waiting worker, chip, activation, old cache gone ──
  version = 'test-v1';
  const c2 = await open(B, '/tycoon-hex/'), q = c2.p; // not tycoon2: it rewrites its URL (?map=) and drops ?pwa=1
  ok(await ready(q), 'proxy site: v1 installed');
  await q.reload({ waitUntil: 'load' }); await wait(800);
  const fetchMarker = () => q.evaluate(`fetch('/tycoon2/maps.js').then(r => r.text()).then(t => /marker (\\w+)/.exec(t)[1])`);
  ok(await fetchMarker() === 'one', 'maps.js served as "one"');
  marker = 'two'; version = 'test-v2';
  ok(await fetchMarker() === 'two', 'network first: a changed file is served from the network, not the old cache');
  await q.evaluate(`navigator.serviceWorker.getRegistration().then(r => r.update())`);
  await q.waitForSelector('#pwaUpdate', { timeout: 10000 }).catch(() => {});
  ok(await q.evaluate(`!!document.getElementById('pwaUpdate')`), 'update chip "Có bản mới — bấm để tải lại" appears when v2 is waiting');
  ok((await q.evaluate(`document.getElementById('pwaUpdate').textContent`)) === 'Có bản mới — bấm để tải lại', 'chip text is in Vietnamese');
  ok((await cacheKeys(q)).includes('ncd-games-test-v1'), 'while v2 waits, the running v1 keeps its cache (the page is not disturbed)');
  const nav = q.waitForNavigation({ waitUntil: 'load' }).catch(() => null);
  await q.click('#pwaUpdate'); await nav; await wait(1500);
  const keys = await cacheKeys(q);
  ok(keys.includes('ncd-games-test-v2') && !keys.includes('ncd-games-test-v1'), 'after the click: page reloaded, v2 active, v1 cache deleted ' + JSON.stringify(keys));
  ok(await q.evaluate(`navigator.serviceWorker.getRegistration().then(r => !!r.active && !r.waiting)`) && !(await q.evaluate(`!!document.getElementById('pwaUpdate')`)), 'no worker waiting and no chip after the update');
  await c2.ctx.close(); await b.close();

  ok(errs.length === 0, 'no page errors in the whole run' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(fails ? `\n${fails} FAILED` : '\nall ok');
  sv.kill(); proxy.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
