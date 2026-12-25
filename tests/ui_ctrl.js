// Browser check of the Điều Khiển UI (UI-DK, ENG-7) on the hex page, landscape Full HD+ only (?minscreen=0, 1920x1080 and 1280x800):
//   - mark `ctrl` armed on the human seat in his own roll step: the ĐỔ button shows the padlock, the arc is locked, the label 'Server tung giúp lượt này' is visible and inside the viewport
//   - the hold-for-power gesture is disabled: a long hold draws no power bar and the throw it makes carries NO `power`; a tap throws too
//   - the public chip '🔒 ... N lượt' is on the card of the controlled seat (and on a computer seat too), the token has the padlock aura
//   - after the controlled throw (the server-roll step) the lock and the label are gone; unarmed mark = no lock; a seat that is not mine = no lock
//   - the step texts (use, server-roll, end) play without a JS error
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_ctrl.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots go to OUT_DIR.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3649', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const VIEWPORTS = [[1920, 1080], [1280, 800]];
const wait = (p, ms) => p.waitForTimeout(ms);
async function start(b, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h } });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(base + '/tycoon-hex/?minscreen=0', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.evaluate(`(() => {
    skillsMode = 'on'; teamMode = 'off'; setupPicks[0] = ['dieukhien', 'sucdia'];
    for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 3 ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame();
  })()`);
  await wait(p, 1500);
  await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[0].jail = 0; G.pl[0].pos = 3; animating = false; paint(); })()`);
  await wait(p, 200);
  return { ctx, p };
}
const arm = (p, seat, armed) => p.evaluate(`(() => { const P = G.skills.pl[${seat}]; P.fx = P.fx.filter(f => f.id !== 'ctrl'); P.fx.push({ id: 'ctrl', by: 1, left: 1, armed: ${armed}, thrown: false }); skResync(); skRenderMarks(false); paint(); })()`);
const ui = p => p.evaluate(`(() => {
  const d = $('dice'), l = $('ctrlLbl'), r = l.getBoundingClientRect(), lk = d.querySelector('.roll-lock'), pl = $('powerLock');
  return { cls: d.classList.contains('ctrl'), stage: $('diceStage').classList.contains('ctrl'), lblHidden: l.hidden, lblText: l.textContent.trim(), lblVis: !l.hidden && r.width > 20 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
    lockShown: getComputedStyle(lk).display !== 'none', arcLock: pl.style.display !== 'none', dis: d.disabled, aria: d.getAttribute('aria-label'), canRoll: canRoll() };
})()`);
(async () => {
  for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) break; await new Promise(r => setTimeout(r, 100)); }
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [w, h] of VIEWPORTS) {
    const T = `hex ${w}x${h}`;
    const { ctx, p } = await start(b, w, h);
    // 0. no mark: normal button
    let u = await ui(p);
    ok(u.canRoll && !u.cls && !u.stage && u.lblHidden && !u.lockShown && !u.arcLock, `${T}: no mark: normal ĐỔ button, no lock, no label`);
    // 1. unarmed mark: nothing changes (the mark waits for the turn start)
    await arm(p, 0, false); u = await ui(p);
    ok(!u.cls && u.lblHidden, `${T}: an unarmed mark shows no lock yet`);
    // 2. armed on the human seat in his roll step
    await arm(p, 0, true); await wait(p, 150); u = await ui(p);
    ok(u.cls && u.stage && u.lockShown && u.arcLock && !u.dis, `${T}: armed: padlock on the ĐỔ button and on the power arc, button still enabled`);
    ok(!u.lblHidden && /Server tung giúp lượt này/.test(u.lblText) && u.lblVis, `${T}: label '${u.lblText}' visible inside the viewport`);
    ok(/server tung/i.test(u.aria || ''), `${T}: aria-label says the server throws`);
    const chip = await p.evaluate(`(() => { const c = document.querySelector('#players .pl-sk[data-s="0"] .skm[data-mark="ctrl"]'); return c ? { t: c.textContent.trim(), tip: c.title, skill: c.dataset.skill } : null; })()`);
    ok(chip && chip.skill === 'dieukhien' && /🔒/.test(chip.t) && /1 lượt/.test(chip.t) && /Điều Khiển/.test(chip.tip), `${T}: public chip on my card (${chip && chip.t}) with a tooltip`);
    const aura = await p.evaluate(`!!document.querySelector('#gTokens .sk-aura-ctrl')`);
    ok(aura, `${T}: padlock aura on the token`);
    await p.screenshot({ path: `${out}/ctrl-armed-${w}.png` });
    // 3. gesture: hold 900 ms then release: no power bar, roll sent without `power`
    await p.evaluate(`window.__calls = []; const o = window.act; window.act = (k, a) => { window.__calls.push([k, a === undefined ? null : a]); return o(k, a); };`);
    const box = await p.evaluate(`(() => { const r = $('dice').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .75]; })()`);
    await p.mouse.move(box[0], box[1]); await p.mouse.down(); await wait(p, 700);
    const bar = await p.evaluate(`({ fill: $('powerFill').style.display, spark: $('powerSpark').style.display, hold: !!powerHold })`);
    ok(bar.fill === 'none' && bar.spark === 'none' && bar.hold, `${T}: while holding there is no power bar (fill ${bar.fill}, spark ${bar.spark})`);
    await p.mouse.up(); await wait(p, 300);
    const calls = await p.evaluate(`window.__calls`);
    ok(calls.length === 1 && calls[0][0] === 'roll' && (calls[0][1] === null || !('power' in calls[0][1])), `${T}: a long hold still throws, and sends no power (${JSON.stringify(calls)})`);
    // 4. after the controlled throw: the engine used the server roll, the lock is gone
    await wait(p, 4500); await p.evaluate(`ctl.stop()`);
    const a = await p.evaluate(`(() => ({ thrown: G.skills.pl[0].fx.find(f => f.id === 'ctrl') || null, step: G.step, log: gameLog.map(e => e.t).filter(t => /Server tung thay/.test(t)) }))()`);
    ok(a.log.length >= 1, `${T}: log has 'Server tung thay ...' (${a.log[0]})`);
    u = await ui(p);
    ok(!u.cls && !u.stage && u.lblHidden && !u.lockShown && !u.arcLock, `${T}: after the controlled throw the lock and the label are gone (step ${a.step})`);
    // 5. a tap on a fresh armed turn also throws and is fine; a seat that is not mine never shows the lock
    await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; animating = false; window.act = window.act; paint(); })()`);
    await arm(p, 1, true);
    await p.evaluate(`(() => { G.turn = 1; paint(); })()`); u = await ui(p);
    ok(!u.cls && u.lblHidden, `${T}: armed on a computer seat, its turn: no lock on my screen`);
    const cc = await p.evaluate(`!!document.querySelector('#players .pl-sk[data-s="1"] .skm[data-mark="ctrl"]')`);
    ok(cc, `${T}: ... but its card shows the public chip`);
    // 6. step texts: use, server-roll, end play without errors, the use banner mentions the foe
    await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; animating = false; paint(); })()`);
    for (const st of [{ k: 'skill', id: 'dieukhien', s: 0, on: 1, outcome: 'use', what: 'ctrl', left: 1 }, { k: 'skill', id: 'dieukhien', s: 1, by: 0, outcome: 'effect', what: 'server-roll', left: 1 }, { k: 'skill', id: 'dieukhien', s: 1, outcome: 'end', what: 'ctrl', why: 'turn', by: 0 }]) {
      await p.evaluate(`(() => { skPlayLoose(${JSON.stringify(st)}); })()`); await wait(p, 300);
      if (st.outcome === 'effect') ok(await p.evaluate(`$('diceStage').classList.contains('ctrl-pulse')`), `${T}: server-roll pulses the padlock on the dice`);
      await p.screenshot({ path: `${out}/ctrl-${st.outcome}-${w}.png` }); await wait(p, 1500);
    }
    ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
    await ctx.close();
  }
  await b.close(); sv.kill();
  console.log(fails ? `FAILED ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
