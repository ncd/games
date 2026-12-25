// Browser check of the Hoãn Nợ UI (UI-HN, ENG-5 / ENG-5c) on the hex page (/tycoon-hex/) and the square page (/tycoon/), landscape Full HD+ only (?minscreen=0, 1920x1080 and 1280x800):
//   - the debt popup shows a 'Hoãn Nợ' button (legalActions lists the skill) with a plain-Vietnamese tooltip, next to the pay / bankruptcy buttons; the skill bar does not repeat it there
//   - pressing it removes the forced sale: the debt step closes, nothing is sold, the creditor is not paid, the card shows 'Nợ hoãn $X · còn 2 vòng'
//   - 'Trả nợ hoãn' (payDefer) shows in the own action area while a debt is pending: disabled with the reason when cash is short, pays through act('payDefer'), the chip goes
//   - turn window: after taking a loan the skill bar has the button, the card of every seat (a computer's too) shows 'lãi tạm ngừng · còn N', the loan / player sheet / mortgage sheet say it
//   - banner / toast / log text for every step shape plays without a JS error; the icon at 20 px on the card
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_hoanno.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots go to OUT_DIR.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3639', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PAGES = [['hex', '/tycoon-hex/'], ['square', '/tycoon/']];
const VIEWPORTS = [[1920, 1080], [1280, 800]];
const wait = (p, ms) => p.waitForTimeout(ms);
async function start(b, pg, w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h } });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(base + pg + '?minscreen=0', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.evaluate(`(() => {
    skillsMode = 'on'; teamMode = 'off'; setupPicks[0] = ['hoanno', 'sucdia'];
    for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 3 ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame();
  })()`);
  await wait(p, 1500);
  await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[0].jail = 0; G.pl[0].pos = 3; animating = false; paint(); })()`);
  await wait(p, 200);
  return { ctx, p };
}
const bar = p => p.evaluate(`[...document.querySelectorAll('#skillBar .sk-btn')].map(b => b.dataset.skill)`);
const chips = (p, s) => p.evaluate(`[...document.querySelectorAll('#players .pl')].map(c => c)[${s}] ? [...document.querySelectorAll('#players .pl')][${s}].querySelectorAll('.badge[data-skill="hoanno"]') && [...[...document.querySelectorAll('#players .pl')][${s}].querySelectorAll('.badge[data-skill="hoanno"]')].map(x => x.textContent.trim()) : null`);
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [tag, pg] of PAGES) for (const [w, h] of VIEWPORTS) {
    const T = `${tag} ${w}x${h}`;
    // ── 1. debt popup: the button, the tooltip, the press ──
    {
      const { ctx, p } = await start(b, pg, w, h);
      await p.evaluate(`(() => { ctl.stop(); const i = CITIES[0]; G.props[i].owner = 0; G.props[i].lv = 2; G.pl[0].cash = 100; G.step = 'debt'; G.debt = { amt: 900, to: -1, why: 'tax' }; window.__own = G.props[i].owner; paint(); })()`);
      await wait(p, 150);
      const d = await p.evaluate(`(() => { const hb = $('hoannoBtn'), r = hb && hb.getBoundingClientRect(), kids = [...$('actions').children].map(x => x.id || x.textContent.trim().slice(0, 12)); const bk = [...$('actions').querySelectorAll('button.danger')][0];
        const top = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { has: !!hb, text: hb && hb.textContent, title: hb && hb.title, inBox: hb && hb.parentNode === $('actions'), before: hb && bk && (hb.compareDocumentPosition(bk) & 4) !== 0,
        vis: r && r.width > 20 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, hit: !!top && (top === hb || hb.contains(top)), barIds: [...document.querySelectorAll('#skillBar .sk-btn')].map(x => x.dataset.skill), dis: hb && hb.disabled }; })()`);
      ok(d.has && /Hoãn Nợ/.test(d.text) && d.inBox && d.before, `${T}: debt popup: 'Hoãn Nợ' button in the actions box, before the bankruptcy button (${d.text})`);
      ok(d.vis && d.hit && !d.dis, `${T}: the button is inside the viewport, reachable and enabled`);
      ok(/\$900/.test(d.title) && /2 lượt/.test(d.title) && /bán đất/.test(d.title) && /lãi/.test(d.title) && !/undefined|NaN/.test(d.title), `${T}: tooltip says what is deferred and for how long (${d.title.slice(0, 90)}...)`);
      ok(!d.barIds.includes('hoanno'), `${T}: the skill bar does not repeat it in the debt step`);
      await p.screenshot({ path: `${out}/hoanno-debt-${tag}-${w}.png` });
      await p.click('#hoannoBtn'); await wait(p, 2800);
      await p.evaluate(`ctl.stop()`);
      const a = await p.evaluate(`(() => ({ step: G.step, debt: G.debt, owner: G.props[CITIES[0]].owner, cash: G.pl[0].cash, mark: G.skills.pl[0].fx.find(f => f.id === 'deferred') || null, hb: !!$('hoannoBtn') }))()`);
      ok(a.step !== 'debt' && !a.debt && a.owner === 0 && a.cash === 100 && a.mark && a.mark.amt === 900 && !a.hb, `${T}: pressing it removes the forced sale (step ${a.step}, city kept: ${a.owner === 0}, cash ${a.cash}, pending ${a.mark && a.mark.amt}, button gone)`);
      // the chip on my card (public: also read from another seat's view below), then payDefer in my own turn
      await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; animating = false; paint(); })()`); await wait(p, 150);
      const c1 = await chips(p, 0);
      ok(c1 && c1.some(t => /^⏳ Nợ hoãn \$900 · (còn \d+ vòng|tới hạn lượt sau)$/.test(t)), `${T}: card chip 'Nợ hoãn $900 · còn N vòng' (${JSON.stringify(c1)})`);
      const pd = await p.evaluate(`(() => { const x = $('payDeferBtn'); return x ? { dis: x.disabled, text: x.textContent.trim(), title: x.title, inBox: x.parentNode === $('actions') } : null; })()`);
      ok(pd && pd.dis && /Trả nợ hoãn/.test(pd.text) && /thiếu \$800/.test(pd.text) && /thiếu \$800/.test(pd.title) && pd.inBox, `${T}: 'Trả nợ hoãn' is disabled with the reason when cash is short (${pd && pd.text})`);
      await p.screenshot({ path: `${out}/hoanno-chip-${tag}-${w}.png` });
      await p.evaluate(`(() => { G.pl[0].cash = 2000; paint(); })()`); await wait(p, 150);
      ok(await p.evaluate(`!!$('payDeferBtn') && !$('payDeferBtn').disabled`), `${T}: enabled once the cash is there`);
      await p.click('#payDeferBtn'); await wait(p, 2500); await p.evaluate(`ctl.stop()`);
      const z = await p.evaluate(`(() => ({ cash: G.pl[0].cash, mark: G.skills.pl[0].fx.some(f => f.id === 'deferred'), btn: !!$('payDeferBtn') }))()`);
      ok(z.cash === 1100 && !z.mark && !z.btn, `${T}: payDefer paid $900 (cash ${z.cash}), the state and the button are gone`);
      ok(!(await chips(p, 0)).length, `${T}: and so is the chip`);
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── 2. turn window: a loan, the skill bar button, the pause chip on every seat ──
    {
      const { ctx, p } = await start(b, pg, w, h);
      await p.evaluate(`(() => { ctl.stop(); G.loanOn = true; G.pl[0].loan = { amt: 500, from: G.round, due: G.round + 8 }; G.pl[0].cash += 500; paint(); })()`); await wait(p, 200);
      const sb = await p.evaluate(`(() => { const x = document.querySelector('#skillBar .sk-btn[data-skill="hoanno"]'); return x ? { title: x.title, label: x.textContent.trim() } : null; })()`);
      ok(sb && /Hoãn Nợ/.test(sb.label) && /ngừng tính lãi/.test(sb.title) && /2 lượt/.test(sb.title), `${T}: turn window: contextual skill button with the explanation (${sb && sb.title.slice(0, 80)}...)`);
      await p.click('#skillBar .sk-btn[data-skill="hoanno"]'); await wait(p, 2500); await p.evaluate(`ctl.stop(); G.turn = 0; G.step = 'roll'; animating = false; paint();`); await wait(p, 150);
      const L = await p.evaluate(`({ pause: !!G.pl[0].loan.pause, mark: G.skills.pl[0].fx.find(f => f.id === 'deferred') || null, bar: [...document.querySelectorAll('#skillBar .sk-btn')].map(x => x.dataset.skill) })`);
      ok(L.pause && L.mark && L.mark.amt === 0 && !L.bar.includes('hoanno'), `${T}: loan interest paused, no pending amount, the button is gone`);
      const c0 = await chips(p, 0);
      ok(c0.length === 1 && /^⏳ lãi tạm ngừng · (còn \d+|hết lượt sau)$/.test(c0[0]), `${T}: 'lãi tạm ngừng · còn N' chip on my card (${JSON.stringify(c0)})`);
      // another seat (a computer): same public chips, from the shared state
      await p.evaluate(`(() => { const S = G.skills; TycoonSkills.addMark(S, 1, { id: 'deferred', to: 2, amt: 450, why: 'rent', i: -1, turn: S.pl[1].turns + 3 }); G.pl[1].loan = { amt: 1000, from: G.round, due: G.round + 8, pause: { at: G.round } }; paint(); })()`); await wait(p, 150);
      const c1 = await chips(p, 1);
      ok(c1.length === 2 && /Nợ hoãn \$450 · còn 2 vòng/.test(c1[0]) && /lãi tạm ngừng/.test(c1[1]), `${T}: the chips are public: seat 1 shows both (${JSON.stringify(c1)})`);
      ok(await p.evaluate(`[...document.querySelectorAll('#players .pl')][1].querySelector('.badge.defer').title.includes('$450')`), `${T}: chip tooltip names the amount`);
      // the player sheet and the mortgage sheet
      await p.evaluate(`openPlayer(0)`); await wait(p, 150);
      ok(await p.evaluate(`/lãi tạm ngừng/.test($('plSheet').textContent)`), `${T}: player sheet says the interest is paused`);
      await p.evaluate(`$('plSheet').hidden = true`);
      await p.evaluate(`(() => { const i = CITIES[1]; G.props[i].owner = 0; G.props[i].lv = 1; G.props[i].mort = { amt: 200, from: G.round, due: G.round + 8, pause: { at: G.round } }; paint(); openProp(i); })()`); await wait(p, 150);
      ok(await p.evaluate(`/lãi tạm ngừng/.test($('propSheet').textContent)`), `${T}: mortgage sheet says the interest is paused`);
      await p.evaluate(`$('propSheet').hidden = true`);
      // the icon at 20 px on the card
      const ic = await p.evaluate(`(() => { const s = [...document.querySelectorAll('#players .pl')][0].querySelector('.ski[data-skill="hoanno"] svg'); const r = s && s.getBoundingClientRect(); return s ? { w: Math.round(r.width), h: Math.round(r.height), shapes: s.querySelectorAll('path,circle').length } : null; })()`);
      ok(ic && ic.w === 20 && ic.h === 20 && ic.shapes >= 2, `${T}: the icon at 20 px on the card (${JSON.stringify(ic)})`);
      await p.screenshot({ path: `${out}/hoanno-pause-${tag}-${w}.png` });
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── 3. every step shape plays (banner / toast / sound / log), nothing throws, nothing leaks ──
    {
      const { ctx, p } = await start(b, pg, w, h);
      const shapes = [{ outcome: 'use', window: 'debt' }, { outcome: 'use', window: 'turn' }, { outcome: 'effect', what: 'defer', amt: 300, due: 6, left: 2, creditor: 1 }, { outcome: 'effect', what: 'interest', due: 6, left: 2, loan: true, owed: 520, mort: 0 },
        { outcome: 'effect', what: 'paid', amt: 300, creditor: 1, how: 'auto' }, { outcome: 'effect', what: 'paid', amt: 300, creditor: 1, how: 'manual' }, { outcome: 'effect', what: 'due', amt: 300, creditor: 1 },
        { outcome: 'effect', what: 'expired', why: 'creditor', amt: 300, creditor: 1 }, { outcome: 'effect', what: 'resume', why: 'time', loan: true, mort: 0 }, { outcome: 'effect', what: 'clear', why: 'repaid' }];
      for (const sh of shapes) {
        const r = await p.evaluate(`(async () => { const st = Object.assign({ k: 'skill', id: 'hoanno', s: 0 }, ${JSON.stringify(sh)}); const P = TycoonAnim.plan(st); const n0 = TycoonAnim.plays; let err = null;
          try { await skPlayStep(st, animTok, 400); } catch (e) { err = String(e); } return { err, banner: P.soft ? 'soft' : 'banner', toast: P.toast, log: stepText(st), coin: !!P.coin, tone: P.tone, plays: TycoonAnim.plays - n0, live: TycoonAnim.live() }; })()`);
        ok(!r.err && r.toast && r.log === r.toast && !/undefined|NaN/.test(r.toast), `${T}: ${sh.outcome}/${sh.what || sh.window}: ${r.banner}, ${r.tone}${r.coin ? ', coin chime' : ''} - "${r.toast}"`);
        await wait(p, 450);
      }
      await wait(p, 600);
      ok(await p.evaluate(`TycoonAnim.live() === 0`), `${T}: no overlay element left behind`);
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); sv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERR', e.message); sv.kill(); process.exit(1); });
