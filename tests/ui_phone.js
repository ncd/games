// Browser check of the phone-in-landscape layout (decision D21): compact cards, skill pairs beside the cards, quick buttons at the bottom centre,
// zoomed camera (../mobile.js), pop-ups in the middle of the camera view; and that bigger screens do not get any of it.
//   PLAYWRIGHT_CORE=/path/to/playwright-core node tests/ui_phone.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots go to OUT_DIR (always taken, read them).
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3967', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PHONE = { screen: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const wait = (p, ms) => p.waitForTimeout(ms);
// a fresh local game: seat 0 human, the other seats computers that are stopped; seat 0 to move at the roll step
async function start(b, pg, w, h, opts, n) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, ...opts }), p = await ctx.newPage(); p.setDefaultTimeout(15000);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction("document.readyState === 'complete' && typeof newLocalGame === 'function'", null, { timeout: 60000 });
  await p.evaluate(`(() => { skillsMode = 'on'; teamMode = 'off'; setupPicks[0] = ['sucdia', 'bequan'];
    for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < ${n} ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame(); })()`);
  await wait(p, 1200);
  await p.evaluate(`(() => { ctl.stop(); G.skills.pl[0].ids = ['sucdia', 'bequan']; G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; animating = false; paint(); })()`);
  await wait(p, 2200); // the money pills of the start are gone, the camera has settled
  return { ctx, p };
}
// boxes of the cards, their rows and the skill pairs
const LAYOUT = `(() => {
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, vis = r => r.w > 0 && r.h > 0;
  const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, bad = [];
  const cards = [...document.querySelectorAll('#players .pl')], boxes = cards.map(R), pairs = cards.map(c => c.querySelector('.pl-skcol')).map(e => e && R(e)), inside = r => r.l > -1 && r.t > -1 && r.r < innerWidth + 1 && r.b < innerHeight + 1;
  cards.forEach((c, i) => {
    const rows = ['.ava', '.pl-row.money', '.rank', '.pl-goals', '.pl-hold-row', '.pl-sk'].map(q => [q, c.querySelector(q)]).filter(x => x[1]).map(x => [x[0], R(x[1])]).filter(x => vis(x[1]));
    for (let a = 0; a < rows.length; a++) { for (let b = a + 1; b < rows.length; b++) if (hit(rows[a][1], rows[b][1])) bad.push(i + ': ' + rows[a][0] + ' x ' + rows[b][0]); if (rows[a][1].r > boxes[i].r + 1 || rows[a][1].b > boxes[i].b + 1) bad.push(i + ': ' + rows[a][0] + ' leaves the card'); }
    if (!inside(boxes[i])) bad.push(i + ': card off screen');
    for (let j = 0; j < cards.length; j++) { if (j > i && hit(boxes[i], boxes[j])) bad.push('card ' + i + ' x card ' + j); if (pairs[i] && hit(pairs[i], boxes[j])) bad.push('pair ' + i + ' x card ' + j); if (j > i && pairs[i] && pairs[j] && hit(pairs[i], pairs[j])) bad.push('pair ' + i + ' x pair ' + j); }
  });
  const beside = cards.every((c, i) => { const p = pairs[i], b = boxes[i]; if (!p || c.querySelectorAll('.pl-skcol .ski').length !== 2) return false; const gap = c.classList.contains('L') ? p.l - b.r : b.l - p.r; return gap >= 0 && gap < 10 && Math.abs((p.t + p.b) / 2 - (b.t + b.b) / 2) < 3; });
  const q = R(document.getElementById('quick')), box = R(document.getElementById('boardBox'));
  return { bad, beside, n: cards.length, names: cards.some(c => vis(R(c.querySelector('.pl-id')))), quick: q, box, vw: innerWidth, vh: innerHeight, cls: document.documentElement.className };
})()`;
(async () => {
  for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) break; await new Promise(y => setTimeout(y, 100)); }
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [w, h] of [[844, 390], [755, 360]]) for (const [tag, pg, n] of [['hex', '/tycoon-hex/', 6], ['square', '/tycoon/', 4]]) { // a phone seats at most 6 (hex 10 players is desktop / tablet only)
    const T = `${tag} ${n} players @${w}x${h}`, { ctx, p } = await start(b, pg, w, h, PHONE, n);
    ok(await p.evaluate(`!document.getElementById('minscreen').classList.contains('on')`), `${T}: no block overlay`);
    let L = await p.evaluate(LAYOUT);
    ok(L.n === n && !L.bad.length && !L.names, `${T}: ${L.n} cards without a name, nothing overlaps${L.bad.length ? ': ' + L.bad.join(', ') : ''}`);
    ok(L.beside, `${T}: two skills beside every card on the board side`);
    ok(Math.abs((L.quick.l + L.quick.r) / 2 - L.vw / 2) < 2 && L.quick.w > 0 && L.quick.b <= L.vh && L.quick.b > L.vh - 12, `${T}: quick buttons at the bottom centre`);
    const cam = await p.evaluate(`(() => { const t = document.querySelector('.token.turn').getBoundingClientRect(), b = $('boardBox').getBoundingClientRect(); return { dx: t.left + t.width / 2 - b.left - b.width / 2, dy: t.top + t.height / 2 - b.top - b.height / 2, zoom: $('board').getBoundingClientRect().width / b.width, price: document.querySelectorAll('#tmPrice text').length, btn: getComputedStyle($('tmZoom')).display }; })()`);
    ok(/\btm-on\b/.test(L.cls) && cam.zoom > 1.2 && Math.abs(cam.dx) < 40 && Math.abs(cam.dy) < 60 && cam.price > 10 && cam.btn !== 'none', `${T}: camera on the active token, zoomed, ${cam.price} prices on the board`);
    ok(await p.evaluate(`['bRules', 'skillBar'].every(id => !$(id) || !$(id).getClientRects().length) && (!document.fullscreenEnabled || $('bFull').getClientRects().length > 0)`), `${T}: rules link and skill bar are hidden, full-screen button is shown`);
    await p.screenshot({ path: `${out}/phone-${tag}-${n}-${w}x${h}.png` });

    // states: jail and auto-play icons on the avatar, debts and marks in the last row, numbers only
    ok(await p.evaluate(`[...document.querySelectorAll('#players .pl-sk')].every(e => e.querySelector('.skm, .skd') || !e.getClientRects().length)`), `${T}: no marks row while there is nothing to show`);
    await p.evaluate(`(() => { const S = G.skills; G.pl[1].jail = 2; G.seats[2].afk = true; G.pl[1].hold.free = 1; G.pl[1].hold.shield = 2; G.pl[1].loan = { amt: 1000, from: G.round, due: G.round + 1 };
      TycoonSkills.addMark(S, 1, { id: 'seal', by: 0, untilRound: S.round + 3 }); TycoonSkills.addMark(S, 2, { id: 'deferred', to: 0, amt: 450, why: 'rent', i: -1, turn: S.pl[2].turns + 3 }); skResync(); paint(); renderPlayers(); })()`);
    await wait(p, 300);
    L = await p.evaluate(LAYOUT);
    const st = await p.evaluate(`(() => { const c = s => document.querySelector('#players .pl[data-s="' + s + '"]'), t = (s, q) => { const e = c(s).querySelector(q); return e ? e.textContent : null; };
      return { jail: t(1, '.st-jail'), afk: t(2, '.st-afk'), loan: t(1, '.skd.loan.due'), defer: t(2, '.skd.defer'), seal: t(1, '.skm[data-mark="seal"] u'), badges: document.querySelectorAll('#players .badge').length, hold: t(1, '.pl-hold-row') }; })()`);
    ok(!L.bad.length && L.beside, `${T}: nothing overlaps with marks and debts either${L.bad.length ? ': ' + L.bad.join(', ') : ''}`);
    ok(st.jail === '🏝️2' && st.afk === '🤖' && st.loan === '🏦1' && st.defer === '⏳2' && st.seal === '3' && !st.badges && /🛡️ 2/.test(st.hold), `${T}: icons with numbers only ${JSON.stringify(st)}`);
    await p.screenshot({ path: `${out}/phone-${tag}-${n}-${w}x${h}-marks.png` });

    // everything that pops up is in the middle of the camera view, whole, and clear of the cards and the skill pairs
    const mid = sel => p.evaluate(`(() => { const e = document.querySelector('${sel}'); if (!e) return null; const r = e.getBoundingClientRect(), b = $('boardBox').getBoundingClientRect();
      const hit = [...document.querySelectorAll('#players .pl, #players .pl-skcol')].some(x => { const q = x.getBoundingClientRect(); return Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1; });
      return { dx: Math.round(r.left + r.width / 2 - b.left - b.width / 2), dy: Math.round(r.top + r.height / 2 - b.top - b.height / 2), in: r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.left >= b.left - 1 && r.right <= b.right + 1, hit, w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    const centred = (m, what, onlyX) => ok(m && Math.abs(m.dx) <= 5 && (onlyX || Math.abs(m.dy) <= 5) && m.in && !m.hit && m.w > 40, `${T}: ${what} in the middle of the view ${JSON.stringify(m)}`);
    await p.tap('#players .pl[data-s="1"] .skd.loan'); await wait(p, 300);
    ok(/^Nợ ngân hàng \$[\d.]+ \(gốc \$1\.000, lãi \d+%\)$/.test(await p.evaluate(`$('toast').textContent`)), `${T}: tapping the loan icon tells the amount (${await p.evaluate(`$('toast').textContent`)})`);
    centred(await mid('#toast'), 'toast'); await p.evaluate(`$('toast').hidden = true`);
    await p.evaluate(`showCard(Object.values(CARDS)[0])`); await wait(p, 900); centred(await mid('#gCard'), 'Cơ Hội card'); await p.screenshot({ path: `${out}/phone-${tag}-${n}-${w}x${h}-card.png` });
    await p.evaluate(`evCard({ name: 'Ngày Hội Du Lịch', text: 'mọi điểm du lịch thu phí gấp đôi trong 3 vòng tới', icon: '🎪', col: '#8e44ad' })`); await wait(p, 900); centred(await mid('#gCard'), 'event card'); await p.evaluate(`$('gCard').innerHTML = ''`);
    await p.evaluate(`(() => { const k = Object.keys(CARDS); G.step = 'spy'; G.spy = [k[0], k[1]].map(x => isNaN(x) ? x : +x); renderSpy(); })()`); await wait(p, 900); centred(await mid('#gSpy'), 'Gián Điệp cards'); await p.evaluate(`G.step = 'roll'; delete G.spy; renderSpy()`);
    await p.evaluate(`void skPlayLoose({ k: 'skill', id: 'phongan', s: 0, on: ${n - 1}, outcome: 'use' })`); await wait(p, 500);
    centred(await mid('#skFx .sk-banner'), 'skill banner'); await p.screenshot({ path: `${out}/phone-${tag}-${n}-${w}x${h}-banner.png` });
    await wait(p, 600); const lbl = await mid('#skFx .lbl'); if (lbl) centred(lbl, 'skill label', true); else ok(false, `${T}: skill label shown`);
    const off = await p.evaluate(`(() => { const b = $('boardBox').getBoundingClientRect(); return [...document.querySelectorAll('#skFx .ring, #skFx .pop, #skFx .bubble')].filter(e => { const x = parseFloat(e.style.left), y = parseFloat(e.style.top); return x < 0 || y < 0 || x > innerWidth || y > innerHeight; }).length; })()`);
    ok(!off, `${T}: no ring / icon off screen`);
    await wait(p, 2500);

    // my pair replaces the skill bar: the usable skill is lit, a tap uses it (here: starts picking a square), a second tap cancels
    await p.evaluate(`(() => { G.turn = 0; G.step = 'roll'; pending = false; animating = false; paint(); skRefresh(); })()`); await wait(p, 300);
    const lit = await p.evaluate(`[...document.querySelectorAll('#players .pl-skcol .ski.can')].map(e => e.dataset.skill)`), legal = await p.evaluate(`[...new Set(skLegal(0).map(a => a.id))]`);
    ok(legal.includes('sucdia') && lit.sort().join() === legal.sort().join(), `${T}: exactly the usable skills are lit (${lit})`);
    await p.tap('#players .pl.me .ski[data-skill="sucdia"]'); await wait(p, 300);
    const sel = await p.evaluate(`({ id: skSel && skSel.id, cls: document.querySelector('#players .pl.me .ski[data-skill="sucdia"]').className })`);
    ok(sel.id === 'sucdia' && /\bsel\b/.test(sel.cls), `${T}: tapping the lit skill starts it`);
    await p.screenshot({ path: `${out}/phone-${tag}-${n}-${w}x${h}-pick.png` });
    await p.tap('#players .pl.me .ski[data-skill="sucdia"]'); await wait(p, 200); ok(await p.evaluate(`skSel === null`), `${T}: a second tap cancels`);
    await p.evaluate(`G.turn = 1; paint(); renderPlayers()`); await p.tap('#players .pl.me .ski[data-skill="sucdia"]'); await wait(p, 200);
    ok(await p.evaluate(`!!$('skDesc') && !$('skDesc').hidden && skSel === null`), `${T}: when it is not usable a tap opens the description`); await p.evaluate(`$('skDesc').hidden = true`);

    // option buttons: whole, tappable, clear of cards / pairs / quick buttons; in Côn Đảo clear of the ĐỔ button too
    for (const [what, set] of [['buy', "G.pl[0].jail = 0; G.pl[0].pos = 1; G.step = 'visit'; G.visit = { i: 1, mode: 'buy' }"], ['jail', "G.pl[0].pos = PER; G.pl[0].jail = 1; G.pl[0].hold.jail = 1; G.step = 'jail'"]]) {
      await p.evaluate(`(() => { G.turn = 0; ${set}; paint(); renderPlayers(); })()`); await wait(p, 500);
      const a = await p.evaluate(`(() => { const hid = [], bs = [...document.querySelectorAll('#actions button')]; for (const e of [...bs, ...('${what}' === 'jail' ? [$('dice').querySelector('.roll-lbl')] : [])]) { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!t || !(e.contains(t) || t.contains(e))) hid.push(e.textContent); for (const x of document.querySelectorAll('#players .pl, .pl-skcol, #quick')) { const q = x.getBoundingClientRect(); if (Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1) hid.push(e.textContent + ' x ' + x.className); } } return { n: bs.length, hid }; })()`);
      ok(a.n >= 2 && !a.hid.length, `${T}: ${what} step: ${a.n} option buttons, all reachable ${a.hid.join(', ')}`);
    }
    // 🔍: whole board and back
    await p.tap('#tmZoom'); await wait(p, 200);
    ok(await p.evaluate(`(() => { const s = $('board').getBoundingClientRect(), b = $('boardBox').getBoundingClientRect(); return s.width <= b.width + 1 && s.height <= b.height + 1; })()`), `${T}: 🔍 shows the whole board`);
    await p.tap('#tmZoom');
    if (n === 6) { // portrait: the rotate overlay; back to landscape: the compact cards again
      await p.setViewportSize({ width: h, height: w }); await wait(p, 500); ok(await p.evaluate(`document.getElementById('minscreen').getAttribute('data-mode') === 'rotate'`), `${T}: portrait asks to turn the phone`);
      await p.setViewportSize({ width: w, height: h }); await wait(p, 700); L = await p.evaluate(LAYOUT); ok(!L.bad.length && L.beside && /\btm-on\b/.test(L.cls), `${T}: turning back restores the phone layout`);
    }
    ok(!p.errs.length, `${T}: no page errors ${p.errs.join(' | ')}`);
    await ctx.close();
  }
  // bigger screens: nothing of the phone layout, the skill bar works as before (1280x800 is a supported screen here through the fake resolution)
  for (const [w, h] of [[1920, 1080], [1280, 800]]) for (const [tag, pg] of [['hex', '/tycoon-hex/'], ['square', '/tycoon/']]) {
    const { ctx, p } = await start(b, pg + '?fakescreen=1920x1080', w, h, {}, 4);
    const r = await p.evaluate(`(() => { const v = e => !!e && e.getClientRects().length > 0; return { cls: document.documentElement.className, extra: document.querySelectorAll('.pl-skcol, .pl-hold-row, .st-ic, .skd, #tmZoom, #tmPrice').length, names: [...document.querySelectorAll('#players .pl-id')].every(v), icons: [...document.querySelectorAll('#players .pl')].every(c => c.querySelectorAll('.pl-sk > .ski').length === 2), bar: [...document.querySelectorAll('#skillBar .sk-btn')].filter(v).map(e => e.dataset.skill), full: v($('bFull')), block: $('minscreen').classList.contains('on') }; })()`);
    ok(!/is-phone|tm-on/.test(r.cls) && !r.extra && r.names && r.icons && r.full && !r.block, `${tag} @${w}x${h}: cards unchanged, no phone element`);
    ok(r.bar.includes('sucdia'), `${tag} @${w}x${h}: the skill bar shows the usable skill (${r.bar})`);
    await p.click('#skillBar .sk-btn[data-skill="sucdia"]'); await wait(p, 200); ok(await p.evaluate(`!!skSel && skSel.id === 'sucdia'`) && !p.errs.length, `${tag} @${w}x${h}: the skill bar works ${p.errs.join(' | ')}`);
    await ctx.close();
  }
  // safe area (notch, system bars): ?fakeinset=T,R,B,L simulates env(safe-area-inset-*); nothing may reach into the inset bands
  const BANDS = (sels, [t, r, bt, l]) => `(() => ${JSON.stringify(sels)}.flatMap(q => { const v = [...document.querySelectorAll(q)].filter(e => e.getClientRects().length); return v.length ? v.map(e => [q, e.getBoundingClientRect()]).filter(([, x]) => x.left < ${l} - .5 || x.top < ${t} - .5 || x.right > innerWidth - ${r} + .5 || x.bottom > innerHeight - ${bt} + .5).map(([n, x]) => n + ' ' + [x.left, x.top, x.right, x.bottom].map(Math.round)) : [q + ' missing']; }))()`;
  const FIXED = ['#players .pl', '#quick .qbtn', '.top > :not([hidden])', '#boardBox', '#toast', '#skHist', '#emoPop', '#skFx .sk-banner', '#skFx .sk-toast'];
  for (const ins of [[0, 44, 0, 44], [24, 0, 16, 0], [0, 44, 21, 0]]) for (const [w, h, tag, pg, n] of [[844, 390, 'hex', '/tycoon-hex/', 6], [844, 390, 'square', '/tycoon/', 4], [755, 360, 'hex', '/tycoon-hex/', 6], [755, 360, 'square', '/tycoon/', 4], [1920, 1080, 'hex', '/tycoon-hex/', 10], [1920, 1080, 'square', '/tycoon/', 4]]) {
    const ph = w < 1000, T = `insets ${ins} ${tag} ${n} players @${w}x${h}`, { ctx, p } = await start(b, `${pg}?fakeinset=${ins}`, w, h, ph ? PHONE : {}, n);
    await p.evaluate(`(() => { toast('Thông báo thử vùng an toàn'); skHistToggle(true); $('emoPop').hidden = true; $('bEmo').click(); skToast({ id: 'phongan', toast: 'Thông báo kỹ năng', kind: 'skill', fx: '' }, '#fff', 4000); void skPlayLoose({ k: 'skill', id: 'phongan', s: 0, on: ${n - 1}, outcome: 'use' }); })()`); await wait(p, 500);
    let bad = await p.evaluate(BANDS([...FIXED, ...(ph ? ['.pl-skcol .ski', '#tmZoom'] : [])], ins)); const L = await p.evaluate(LAYOUT);
    const q = await p.evaluate(`[...document.querySelectorAll('#quick .qbtn, #tmZoom, .top > *')].filter(e => e.getClientRects().length).filter(e => { const a = e.getBoundingClientRect(); return [...document.querySelectorAll('#players .pl, .pl-skcol')].some(x => { const c = x.getBoundingClientRect(); return Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1; }); }).map(e => e.id)`);
    ok(!bad.length && !L.bad.length && !q.length, `${T}: all inside the safe area, nothing overlaps ${[...bad, ...L.bad, ...q].join(' | ')}`);
    await p.screenshot({ path: `${out}/phone-inset-${ins.join('_')}-${tag}-${n}-${w}x${h}.png` });
    // option buttons, dock, sheets and the auction box (shown empty)
    await p.evaluate(`(() => { skHistToggle(false); $('emoPop').hidden = true; G.turn = 0; G.pl[0].pos = 1; G.step = 'visit'; G.visit = { i: 1, mode: 'buy' }; paint(); $('setupSheet').hidden = false; $('aucBox').hidden = false; $('aucBox').innerHTML = '<p>Đấu giá</p>'; })()`); await wait(p, 400);
    bad = await p.evaluate(`($('aucBox').hidden = false, ${BANDS(['#actions button', '.dock', '#setupSheet .panel', '#aucBox'], ins)})`); // a repaint hides the empty auction box
    ok(!bad.length && !p.errs.length, `${T}: option buttons, dock, sheet and auction box are inside too ${[...bad, ...p.errs].join(' | ')}`);
    await ctx.close();
  }
  // full screen: asked once by the tap that starts a game, on phones only, and not again after the player left it
  for (const [w, h, opts, want] of [[844, 390, PHONE, 1], [1920, 1080, {}, 0]]) {
    const { ctx, p } = await start(b, '/tycoon-hex/', w, h, opts, 4);
    const go = () => p.evaluate(`renderSetup(); $('setupSheet').hidden = false`).then(() => p.click('#bStart'));
    await p.evaluate(`(() => { window.fsAsked = 0; Object.defineProperty(document, 'fullscreenEnabled', { get: () => true, configurable: true }); document.documentElement.requestFullscreen = () => { window.fsAsked++; return Promise.reject(new Error('no')); }; })()`);
    await go(); await wait(p, 300); const one = await p.evaluate('fsAsked');
    await p.evaluate(`document.dispatchEvent(new Event('fullscreenchange'))`); await p.mouse.click(w / 2, h / 2); await wait(p, 600); await p.evaluate(`$('propSheet').hidden = true`); const still = await p.evaluate('fsAsked');
    await go(); await wait(p, 300); const two = await p.evaluate('fsAsked');
    ok(one === want && still === want && two === 2 * want && !p.errs.length, `full screen @${w}x${h}: ${one} request at the start, ${still} after leaving it, ${two} after the next start ${p.errs.join(' | ')}`);
    await ctx.close();
  }
  await b.close(); sv.kill(); console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
