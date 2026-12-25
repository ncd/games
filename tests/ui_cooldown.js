// Browser check of the recharge countdown badge (roadmap U2, P2 remainder): after a skill is used, its icon on the player's card (and an opponent's icon) shows '⏳ N'
// (N = rounds until the next charge returns), the tooltip says 'hồi sau N vòng', and the badge disappears when the charge is back. Uses the skill sandbox (?sandbox=1).
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_cooldown.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); landscape viewports only (1920x1080, 1280x800); screenshots go to OUT_DIR.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3640', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const wait = (p, ms) => p.waitForTimeout(ms);
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [w, h] of [[1920, 1080], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(); p.setDefaultTimeout(20000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/tycoon-hex/?sandbox=1&minscreen=0', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    const T = `${w}x${h}`;
    if (await p.evaluate(`$('sbxList').hidden`)) await p.click('#sbxOpenList');
    await p.click('.sbx-it[data-skill="bequan"]');
    await p.click('.sbx-sc[data-skill="bequan"][data-key="use"]');
    await p.waitForFunction(`TycoonSandbox.state.key === 'use' && TycoonSandbox.state.id === 'bequan' && !busy()`); await wait(p, 300);
    const sel = `#players .pl-sk .ski[data-skill="bequan"]`, badge = () => p.evaluate(`(() => { const e = document.querySelector('${sel.replace(/'/g, "\\'")}'); const c = e && e.querySelector('.sk-cd'); return { has: !!c, text: c ? c.textContent : '', title: e ? e.title : '' }; })()`);
    ok(!(await badge()).has, `${T}: ready skill: no badge on the card icon`);
    await p.waitForSelector('#skillBar .sk-btn[data-skill="bequan"]'); ok(await p.evaluate(`!document.querySelector('#skillBar .sk-btn[data-skill="bequan"] .sk-cd')`), `${T}: ready skill: no badge on the button`);
    // spend it for real through the page's own button, then give the counter back to the engine's clock at a known round
    await p.click('#skillBar .sk-btn[data-skill="bequan"]'); await wait(p, 300);
    await p.waitForFunction(`!busy()`, null, { timeout: 30000 }); await wait(p, 300);
    const r0 = await p.evaluate(`({ round: G.round, rc: G.skills.pl[0].rc && G.skills.pl[0].rc.bequan && G.skills.pl[0].rc.bequan.q.map(c => c.due) })`);
    if (!r0.rc || !r0.rc.length) {   // the sandbox may clear the use counter: book the use in the engine state, the same way the engine does
      await p.evaluate(`(() => { G.skills.round = G.round; TycoonSkills.countUse(G.skills, SKREG, 0, 'bequan'); paint(); })()`); await wait(p, 200);
    }
    const st = await p.evaluate(`({ round: G.round, due: G.skills.pl[0].rc.bequan.q[0].due, srnd: G.skills.round })`), left = st.due - st.srnd;
    const bd = await badge();
    ok(bd.has && bd.text === '⏳ ' + left, `${T}: after use the card icon shows '⏳ ${left}' (got '${bd.text}')`);
    ok(new RegExp(`hồi sau ${left} vòng`).test(bd.title), `${T}: tooltip says 'hồi sau ${left} vòng' (${bd.title.slice(-40)})`);
    const geo = await p.evaluate(`(() => { const e = document.querySelector('${sel}'), r = e.getBoundingClientRect(), c = e.querySelector('.sk-cd').getBoundingClientRect(); return { w: r.width, h: r.height, cw: c.width, inView: c.right <= innerWidth && c.bottom <= innerHeight && c.left >= 0 && c.top >= 0 }; })()`);
    ok(geo.w === 20 && geo.h === 20 && geo.inView, `${T}: the icon keeps its 20x20 box (no layout shift) and the badge is inside the viewport (${geo.w}x${geo.h}, badge ${Math.round(geo.cw)} wide)`);
    await p.screenshot({ path: `${out}/cooldown-${w}x${h}.png` });
    // an opponent's icon shows the same public badge
    const foe = await p.evaluate(`(() => { const s = 1; G.skills.round = G.round; const id = G.skills.pl[s].ids.find(i => SKREG.byId[i].limit.per === 'recharge'); if (!id) return null; TycoonSkills.countUse(G.skills, SKREG, s, id); paint(); return id; })()`);
    if (foe) { await wait(p, 200); ok(await p.evaluate(`!!document.querySelector('#players .pl-sk[data-s="1"] .ski[data-skill="${foe}"] .sk-cd')`), `${T}: an opponent's skill icon (${foe}) shows the badge too`); }
    // recharge: the engine's clock reaches the due round
    await p.evaluate(`(() => { TycoonSkills.tickRound(G.skills, ${st.due}); paint(); })()`); await wait(p, 200);
    ok(!(await badge()).has, `${T}: when the charge is back the badge is gone`);
    ok(!errs.length, `${T}: no page errors ${errs.join('; ')}`);
    await ctx.close();
  }
  await b.close(); sv.kill();
  console.log(fails ? `FAILED ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
