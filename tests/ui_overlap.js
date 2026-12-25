// Browser check: floating controls never overlap player cards. For every layout the bounding boxes of .settings-btn, the #quick buttons
// (all three forced visible) and every visible player card (#players .pl) must be pairwise disjoint.
// The gear lives in the header band (never over a card). Also checks the ⚙️ sheet: dialog role, Esc closes, 📖 Luật link opens /#luat in a new tab, the show-prices box follows showRent.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_overlap.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots of failures go to OUT_DIR.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3637', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
// [tag, page, player counts]: hex up to 10 players, square boards up to 4
const PAGES = [['hex', '/tycoon-hex/', [2, 6, 10]], ['square', '/tycoon/', [2, 4]]];
const VIEWPORTS = [[1024, 768, false], [1280, 800, false], [1440, 900, false], [1920, 1080, false]]; // landscape only (owner decision D18)
const MEASURE = `(() => {
  for (const id of ['bEmo', 'bAway', 'bLoan']) $(id).hidden = false;   // force the three quick buttons on
  placeQuick();
  const box = (name, e) => { const r = e.getBoundingClientRect(); return { name, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const items = [box('settings', document.querySelector('.settings-btn'))];
  for (const e of document.querySelectorAll('#quick .qbtn')) items.push(box('quick#' + e.id, e));
  // what the floating controls must also keep clear of: header buttons / round tag, parity buttons, dice
  for (const e of document.querySelectorAll('#roundTag, #bFull, #evTag, #roomTag, .par-btn, #dice')) items.push(box('ctl ' + (e.id || e.className), e));
  for (const e of document.querySelectorAll('#players .pl')) items.push(box('card' + (e.dataset.s !== undefined ? ' s' + e.dataset.s : ''), e));
  return items.filter(i => i.w > 0 && i.h > 0);
})()`;
// Card vs card: must be 0 px everywhere (the phone baselines are gone with the phone layout, D18)
const CARD_BASELINE = {};
const cardDepth = items => {
  const c = items.filter(i => i.name.startsWith('card')); let d = 0;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const a = c[i], b = c[j], ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (ox > 0.5 && oy > 0.5) d = Math.max(d, oy);
  }
  return +d.toFixed(1);
};
const clashes = items => {
  const bad = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (a.name.startsWith('quick') && b.name.startsWith('quick')) continue; // the buttons of one row are laid out by flexbox
    if (a.name.startsWith('card') && b.name.startsWith('card')) continue; // card vs card: see cardDepth
    if ((a.name.startsWith('ctl') || a.name === 'settings') && (b.name.startsWith('ctl') || b.name === 'settings')) continue; // the header buttons are laid out together
    if ((a.name.startsWith('ctl') && b.name.startsWith('card')) || (a.name.startsWith('card') && b.name.startsWith('ctl'))) continue; // dice / header never touch a card (only floating controls are gated)
    if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) bad.push(`${a.name} x ${b.name}`);
  }
  return bad;
};
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, pg, counts] of PAGES) for (const n of counts) for (const [w, h, mobile] of VIEWPORTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    await p.evaluate(`for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < ${n} ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame();`);
    await p.waitForTimeout(1800);
    const items = await p.evaluate(MEASURE);
    const cards = items.filter(i => i.name.startsWith('card')).length, bad = clashes(items).concat(items.filter(i => i.name.startsWith('quick') && (i.l < -.5 || i.t < -.5 || i.r > w + .5 || i.b > h + .5)).map(i => i.name + ' outside the viewport')), depth = cardDepth(items), key = `${tag} ${n} @${w}x${h}`, allow = CARD_BASELINE[key] || 0;
    if (depth > allow + 0.2) bad.push(`card x card depth ${depth}px > ${allow}px`);
    ok(cards === n && !bad.length && !errs.length, `${tag} ${n} players @ ${w}x${h}: ${cards} cards, ${items.length - cards} floating boxes, card depth ${depth}px (allowed ${allow}), overlaps: ${bad.length ? bad.join(', ') : 'none'}${errs.length ? ' ERR ' + errs.join('|') : ''}`);
    if (bad.length) await p.screenshot({ path: `${out}/overlap-${tag}-${n}-${w}x${h}.png` });
    // moving the cards later (a resize) must not leave the controls overlapping: wait for the observers, no polling
    await p.setViewportSize({ width: w, height: h + 1 }); await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500);
    const items2 = await p.evaluate(MEASURE), again = clashes(items2); if (cardDepth(items2) > allow + 0.2) again.push('card x card depth ' + cardDepth(items2));
    ok(!again.length, `${tag} ${n} players @ ${w}x${h}: still clear after a resize${again.length ? ' ' + again.join(', ') : ''}`);
    await ctx.close();
  }
  // ⚙️ sheet: dialog, Esc, rules link, show-prices toggle
  for (const [tag, pg] of PAGES) {
    const ctx = await b.newContext({ viewport: { width: 1024, height: 768 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    await p.evaluate(`setup[0] = 'you'; setup[1] = 'bot'; $('setupSheet').hidden = true; newLocalGame();`); await p.waitForTimeout(800);
    await p.click('#bSettings');
    const s = await p.evaluate(`(() => { const d = $('settingsSheet').querySelector('.panel'), a = $('bRules'); return {
      role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), label: !!document.getElementById(d.getAttribute('aria-labelledby')),
      href: a.getAttribute('href'), target: a.target, rel: a.rel, mute: $('bMute').getAttribute('aria-pressed') + '|' + $('bMute').getAttribute('aria-label'),
      music: $('bMusic').getAttribute('aria-pressed') }; })()`);
    ok(s.role === 'dialog' && s.modal === 'true' && s.label, `${tag}: settings sheet is a labelled modal dialog`);
    const rurl = await p.evaluate("new URL($('bRules').href).pathname + new URL($('bRules').href).hash");
    ok(s.href === '../#luat' && rurl === '/#luat' && s.target === '_blank' && /noopener/.test(s.rel), `${tag}: 📖 Luật is the page-relative link ../#luat (resolves to ${rurl}) in a new tab with noopener`);
    ok(/^(true|false)\|Âm thanh: (bật|tắt)$/.test(s.mute) && /^(true|false)$/.test(s.music), `${tag}: sound / music toggles have aria-pressed and a label that holds the visible text (${s.mute})`);
    // the show-prices box here and the lobby / new-game ones share showRent
    const before = await p.evaluate('showRent');
    await p.click('#stRent');
    const after = await p.evaluate("({ v: showRent, boxes: ['suRent', 'lbRent', 'stRent'].map(id => $(id).checked) })");
    ok(after.v === !before && after.boxes.every(c => c === after.v), `${tag}: show-prices box in settings flips showRent and stays in sync with the other two`);
    await p.click('#bMute'); const pr = await p.evaluate("$('bMute').getAttribute('aria-pressed') + '|' + $('bMute').getAttribute('aria-label')");
    ok(pr !== s.mute, `${tag}: clicking sound updates aria-pressed / label (${s.mute} -> ${pr})`);
    await p.keyboard.press('Escape');
    ok(await p.evaluate("$('settingsSheet').hidden"), `${tag}: Esc closes the settings sheet`);
    ok(!errs.length, `${tag}: no JS errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
  // the rules page opens the rules and the events list when entered with #luat
  {
    const ctx = await b.newContext({ viewport: { width: 1024, height: 768 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
    await p.goto(base + '/#luat', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 }); await p.waitForTimeout(800);
    const r = await p.evaluate("({ ov: !document.getElementById('rulesOv').hidden, ev: document.getElementById('rulesEvents').closest('details').open, n: document.querySelectorAll('#rulesEvents li').length })");
    ok(r.ov && r.ev && r.n >= 12, `/#luat: rules open, events list expanded (${r.n} events)`);
    await ctx.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); sv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERR', e.message); sv.kill(); process.exit(1); });
