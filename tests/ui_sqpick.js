// Browser check of the tap-the-square selection of the distance skills (U2): Thần Xúc Xắc (+1 / -1), Đi Đường Tắt (1-4 squares), Vượt Ngục Bỏ Trốn (+0..+3).
//   highlighted squares == the engine's legal options' destinations (from + dice total + option), tap on a lit square performs the right option, a tap on another
//   square does nothing, Esc cancels without using the skill, wrap-around past Start, keyboard (arrows + Enter), fallback buttons (landscape Full HD+ only, D18).
//   PLAYWRIGHT_CORE=/path/to/playwright-core node tests/ui_sqpick.js [PORT] [OUT_DIR]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3961', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let offscreenUsed = 0; let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const wait = (p, ms) => p.waitForTimeout(ms);
async function start(b, pg, w, h, mobile, picks) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.evaluate(`(() => { skillsMode = 'on'; teamMode = 'off'; setupPicks[0] = ${JSON.stringify(picks)}; for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 3 ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame(); })()`);
  await wait(p, 1500);
  // the page refuses a hidden skill (HIDDEN_SKILLS: Đóng Băng) as a lobby pick and draws two others; the target checks below still use it, so the seat's picks are set in the state itself
  await p.evaluate(`(() => { ctl.stop(); if (G.skills && G.skills.pl[0]) G.skills.pl[0].ids = ${JSON.stringify(picks)}; G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[0].jail = 0; animating = false; window.__acts = []; const o = act; window.act = (k, d) => { __acts.push([k, d]); return o(k, d); }; })()`);
  return { ctx, p };
}
const lit = p => p.evaluate(`sqEls.map((e, i) => e.classList.contains('pick') ? i : -1).filter(i => i >= 0).sort((a, b) => a - b)`);
const tapSq = async (p, i) => { const pt = await p.evaluate(`skSquarePt(${i})`); await p.mouse.click(pt[0], pt[1]); await wait(p, 150); };
// a square can be tapped by a user only when it is on screen and not under a card / button
const visibleSq = (p, i) => p.evaluate(`(() => { const [x, y] = skSquarePt(${i}); if (x < 4 || y < 4 || x > innerWidth - 4 || y > innerHeight - 4) return false; const e = document.elementFromPoint(x, y); return !!e && !!e.closest('#board'); })()`);
const pickVisible = async (p, list) => { for (const i of list) if (await visibleSq(p, i)) return i; return null; };
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, pg] of [['hex', '/tycoon-hex/'], ['square', '/tycoon/']]) for (const [w, h, mobile] of [[1280, 800, false], [1920, 1080, false]]) {
    const T = `${tag} ${w}x${h}`;
    // ── Súc Địa: 4 landing squares, wrap past Start ──
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['sucdia', 'thienco']);
      await p.evaluate(`G.pl[0].pos = N - 2; paint()`);
      const want = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'sucdia').map(a => (G.pl[0].pos + a.opt) % N).sort((a, b) => a - b)`);
      await p.evaluate(`skillTap('sucdia')`); await wait(p, 200);
      const got = await lit(p);
      ok(want.length === 4 && JSON.stringify(got) === JSON.stringify(want), `${T}: Súc Địa lights exactly the ${want.length} legal landing squares (${got}), with wrap-around past Start`);
      ok(await p.evaluate(`document.querySelectorAll('.sk-sqopt').length === 4 && [...document.querySelectorAll('.sk-sqopt text')].map(t => t.textContent).join() === '1 ô,2 ô,3 ô,4 ô'`), `${T}: each lit square shows its step count`);
      const other = await p.evaluate(`[...Array(N).keys()].find(i => { const [x, y] = skSquarePt(i); return x > 10 && y > 10 && x < innerWidth - 10 && y < innerHeight - 10 && !!document.elementFromPoint(x, y).closest('#board') && ${JSON.stringify(want)}.every(j => { const [a, c] = skSquarePt(j); return Math.hypot(a - x, c - y) > 60; }); })`);
      if (other !== undefined) await tapSq(p, other);
      ok(await p.evaluate(`!__acts.some(a => a[0] === 'skill') && skSel === null`) , `${T}: tapping a square that is not lit does nothing (selection cancelled, skill not used)`);
      await p.evaluate(`skillTap('sucdia')`); await wait(p, 100);
      await p.keyboard.press('Escape');
      ok(await p.evaluate(`skSel === null && !__acts.some(a => a[0] === 'skill') && !sqEls.some(e => e.classList.contains('pick'))`), `${T}: Esc cancels without using the skill`);
      await p.evaluate(`skillTap('sucdia')`); await wait(p, 100);
      const third = await pickVisible(p, want);
      if (third === null) { console.log(`     ${T}: no lit square is on screen at this size (board clipped by the phone viewport): tap check skipped`); await ctx.close(); continue; }
      const opt = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'sucdia').find(a => (G.pl[0].pos + a.opt) % N === ${third}).opt`);
      await tapSq(p, third);
      ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'sucdia' && a[1].opt === ${opt})`) && await p.evaluate(`G.skills.pl[0].used.sucdia === 1`), `${T}: tapping square ${third} used Súc Địa with opt ${opt}`);
      if (mobile) await p.screenshot({ path: `${out}/sqpick-${tag}-${w}-sucdia.png` });
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── the instruction box may lie over lit squares (square board on a desktop, pawn near Start): a tap on its text still picks the square under it ──
    if (!mobile) {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['sucdia', 'thienco']);
      let hit = null;
      for (const pos of await p.evaluate(`[0, 1, 2, 3, N - 4, N - 3, N - 2, N - 1]`)) {
        await p.evaluate(`G.pl[0].pos = ${pos}; G.turn = 0; G.step = 'roll'; paint(); skillTap('sucdia')`); await wait(p, 900);
        if (pos === 0) ok(await p.evaluate(`!/Esc/.test((document.querySelector('#actions .sk-hint') || {}).textContent || 'Esc')`), `${T}: the hint does not mention a keyboard key (phones have none)`);
        hit = await p.evaluate(`(() => { for (const o of skSel.sqs) { const [x, y] = skSquarePt(o.i), e = document.elementFromPoint(x, y); if (e && e.closest('#actions') && !e.closest('button, #skillBar') && o.act) return { i: o.i, x, y, opt: o.act.opt }; } return null; })()`);
        if (hit) break;
        await p.keyboard.press('Escape');
      }
      if (!hit) console.log(`     ${T}: the hint box covers no lit square at the 8 positions near Start: tap-through check skipped`);
      else {
        await p.mouse.click(hit.x, hit.y); await wait(p, 200);
        ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'sucdia' && a[1].opt === ${hit.opt})`), `${T}: a tap on the hint box over lit square ${hit.i} still chooses it (opt ${hit.opt})`);
      }
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── lit squares the player cannot tap (off screen / covered: phone landscape clips the board) get a button each; visible ones get none ──
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['sucdia', 'thienco']);
      const hidden = `skSel.sqs.filter(o => { const [x, y] = skSquarePt(o.i); if (!(x >= 8 && y >= 8 && x <= innerWidth - 8 && y <= innerHeight - 8)) return true; const e = document.elementFromPoint(x, y); return !(e && (e.closest('#board') || (e.closest('#actions') && !e.closest('button, #skillBar')))); }).map(o => o.i)`;
      let used = false, cases = 0, withFar = 0, first = null;
      for (const pos of await p.evaluate(`[...Array(N).keys()].filter(i => i % 3 === 0)`)) {
        await p.evaluate(`G.pl[0].pos = ${pos}; G.turn = 0; G.step = 'roll'; G.skills.pl[0].used = {}; delete G.skills.pl[0].rc; animating = false; paint(); skillTap('sucdia')`); await wait(p, 2400);
        const st = await p.evaluate(`({ far: [...document.querySelectorAll('#actions .sk-far button')].map(x => +x.dataset.sq), hid: ${hidden}, lbl: [...document.querySelectorAll('#actions .sk-far button')].map(x => x.textContent).join(), n: skSel.sqs.length })`);
        cases++; if (st.far.length) withFar++;
        if (!st.hid.every(i => st.far.includes(i)) || st.far.length > st.n) ok(false, `${T}: pawn at ${pos}: every lit square that cannot be tapped has a button (hidden ${st.hid}, buttons ${st.far})`);
        if (!mobile && st.far.length && !st.hid.length) ok(false, `${T}: pawn at ${pos}: no fallback button when every lit square is tappable (buttons ${st.far})`);
        if (st.far.length && first === null) first = pos;
        await p.keyboard.press('Escape');
      }
      if (first !== null) { // use one of them (last: the game moves on afterwards)
        await p.evaluate(`G.pl[0].pos = ${first}; paint(); skillTap('sucdia')`); await wait(p, 2400);
        const far = await p.evaluate(`[...document.querySelectorAll('#actions .sk-far button')].map(x => [+x.dataset.sq, x.textContent])`), [sq, lbl] = far[far.length - 1];
        const opt = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'sucdia').find(a => (G.pl[0].pos + a.opt) % N === ${sq}).opt`);
        await p.evaluate(`window.__acts.length = 0`);
        if (mobile) await p.screenshot({ path: `${out}/sqpick-${tag}-${w}-far.png` });
        await p.click(`#actions .sk-far button[data-sq="${sq}"]`); await wait(p, 300);
        ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'sucdia' && a[1].opt === ${opt}) && skSel === null`), `${T}: pawn at ${first}: the button "${lbl}" of the hidden square ${sq} uses Súc Địa with opt ${opt} (buttons: ${far.map(x => x[1]).join(', ')})`);
        used = true;
      }
      ok(true, `${T}: fallback buttons checked at ${cases} pawn positions (${withFar} with at least one hidden lit square)`);
      if (mobile && used) offscreenUsed++;
      ok(!p.errs.length, `${T}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── Thần Xúc Xắc at the dice step: 3 squares (total - 1, total, total + 1) ──
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['thienco', 'nguctrung']);
      await p.evaluate(`(() => { G.pl[0].pos = 5; G.step = 'dice'; G.roll = { d: [3, 4], stage: 1, jail: false }; paint(); })()`);
      const legal = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'thienco').map(a => a.opt)`);
      const want = await p.evaluate(`[0, ...${JSON.stringify(legal)}].map(o => (5 + 7 + o * SKREG.byId.thienco.params.delta) % N).sort((a, b) => a - b)`);
      await p.evaluate(`skillTap('thienco')`); await wait(p, 200);
      const got = await lit(p);
      ok(JSON.stringify(got) === JSON.stringify(want) && got.length === 3, `${T}: Thần Xúc Xắc lights total-1, total, total+1 (${got}; engine options ${legal})`);
      const plus = (5 + 7 + 1) % await p.evaluate('N');
      await wait(p, 1600);
      if (!await visibleSq(p, plus)) { // off screen (phone landscape): the square has a fallback button with the same label
        const fb = await p.evaluate(`[...document.querySelectorAll('#actions .sk-far button')].map(x => x.dataset.sq + ':' + x.textContent).join()`);
        ok(await p.evaluate(`!!document.querySelector('#actions .sk-far button[data-sq="${plus}"]')`), `${T}: the off-screen total+1 square ${plus} has a fallback button (${fb})`);
        await p.click(`#actions .sk-far button[data-sq="${plus}"]`); await wait(p, 200);
        if (mobile) offscreenUsed++;
      } else await tapSq(p, plus);
      ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'thienco' && a[1].opt === 1)`), `${T}: choosing total+1 sends thienco opt +1`);
      await ctx.close();
    }
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['thienco', 'nguctrung']);
      await p.evaluate(`(() => { G.pl[0].pos = 5; G.step = 'dice'; G.roll = { d: [3, 4], stage: 1, jail: false }; paint(); })()`);
      await p.evaluate(`skillTap('thienco')`); await wait(p, 100);
      const asRolled = await p.evaluate(`(5 + 7) % N`);
      if (!await visibleSq(p, asRolled)) { console.log(`     ${T}: as-rolled square is off screen: tap check skipped`); await ctx.close(); continue; }
      await tapSq(p, asRolled);
      ok(await p.evaluate(`__acts.some(a => a[0] === 'go') && !__acts.some(a => a[0] === 'skill')`), `${T}: tapping the as-rolled square just goes on (no skill used)`);
      await ctx.close();
    }
    // 'you will land here' marker after the roll, only while a movement skill is usable; and no visible buttons while choosing
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['thienco', 'thoikhong']);
      await p.evaluate(`(() => { G.pl[0].pos = 5; G.step = 'dice'; G.roll = { d: [3, 4], stage: 1, jail: false }; paint(); })()`);
      const want = await p.evaluate(`(5 + 7) % N`);
      ok(await p.evaluate(`[...document.querySelectorAll('#gPick .sk-land')].map(e => +e.dataset.sq).join() === '${want}' && !!document.querySelector('#gPickB .sk-landlbl')`), `${T}: after the roll with Thần Xúc Xắc usable, the as-rolled square ${want} is marked "bạn dừng ở đây"`);
      await p.evaluate(`skillTap('thienco')`); await wait(p, 100);
      ok(await p.evaluate(`!document.querySelector('#gPick .sk-land') && document.querySelectorAll('#gPick .pick-ring.sk-asis').length === 1 && ![...document.querySelectorAll('#actions button')].some(b => ['+', '−', 'Huỷ'].some(p => b.textContent.startsWith(p)))`), `${T}: while choosing, the as-rolled square is the dashed "đi tiếp" one and there are no number / Huỷ buttons`);
      await p.keyboard.press('Escape');
      await p.evaluate(`TycoonSkills.countUse(G.skills, SKREG, 0, 'thienco'); paint()`); // (recharging skill: book the use with its clock, P1)
      ok(await p.evaluate(`!SKE.legalActions(G, 0).some(a => a.t === 'skill' && a.id === 'thienco') && !document.querySelector('#gPick .sk-land')`), `${T}: the marker is gone when no movement skill is usable any more`);
      await p.evaluate(`G.skills.pl[0].fx.push({ id: 'zen', by: 0, turn: 5 }); skResync(); paint()`);
      const z1 = await p.evaluate(`!!tokenEls[0].querySelector('.sk-aura-zen')`);
      await p.evaluate(`G.skills.pl[0].fx = []; skResync(); paint()`);
      ok(z1 && await p.evaluate(`!tokenEls[0].querySelector('.sk-aura-zen') && !tokenEls[0].querySelector('.sk-tm')`), `${T}: the Ẩn Thân ring around the pawn is removed when the mark is gone`);
      await ctx.close();
    }
    // keyboard: arrows + Enter, aria-live
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['sucdia', 'thienco']);
      await p.evaluate(`skillTap('sucdia')`); await wait(p, 100);
      await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
      const say = await p.evaluate(`document.getElementById('skLive').textContent`);
      ok(/^Ô .+: 2 ô$/.test(say), `${T}: arrow keys move the selection and it is announced ("${say}")`);
      await p.keyboard.press('Enter'); await wait(p, 200);
      ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'sucdia' && a[1].opt === 2)`), `${T}: Enter chooses the selected square`);
      await ctx.close();
    }
    // target by tapping the pawn / the tile it stands on / a property it owns (not only the card)
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['dinhthan', 'sucdia']);
      await p.evaluate(`(() => { G.pl[1].pos = 10; G.pl[2].pos = 20 % N; G.pl[3].pos = 25 % N; const q = CITIES.find(i => i !== G.pl[1].pos && i !== G.pl[2].pos && i !== G.pl[3].pos && i !== 0); G.props[q].owner = 3; window.__q = q; paint(); })()`);
      for (const [what, js, seat] of [['pawn', `skTokenPt(1)`, 1], ['tile under the pawn', `skSquarePt(G.pl[2].pos)`, 2], ['a property it owns', `skSquarePt(__q)`, 3]]) {
        await p.evaluate(`skillTap('dinhthan'); window.__acts.length = 0;`); await wait(p, 100);
        const pt = await p.evaluate(js), vis = await p.evaluate(`(() => { const e = document.elementFromPoint(${pt[0]}, ${pt[1]}); return ${pt[0]} > 4 && ${pt[1]} > 4 && ${pt[0]} < innerWidth - 4 && ${pt[1]} < innerHeight - 4 && !!e && !!e.closest('#board'); })()`);
        if (!vis) { console.log(`     ${T}: ${what} is off screen / covered at this size: tap check skipped`); await p.keyboard.press('Escape'); continue; }
        await p.mouse.click(pt[0], pt[1]); await wait(p, 200);
        ok(await p.evaluate(`__acts.some(a => a[0] === 'skill' && a[1].id === 'dinhthan' && a[1].target === ${seat})`), `${T}: tapping ${what} of seat ${seat} selects it as the target`);
        await p.evaluate(`G.skills.pl[0].used = {}; delete G.skills.pl[0].rc; for (const q of G.skills.pl) q.fx = []; G.turn = 0; G.step = 'roll'; animating = false; skView = null; paint();`);
      }
      await ctx.close();
    }
    // Vượt Ngục: +0..+3 after the dice
    {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['nguctrung', 'thienco']);
      await p.evaluate(`(() => { G.pl[0].pos = 2; G.step = 'dice'; G.roll = { d: [2, 5], stage: 3, jail: false }; G.skills.pl[0].fx.push({ id: 'jailExit', by: 0 }); paint(); })()`);
      const acts = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'nguctrung').map(a => a.opt)`);
      if (acts.length) {
        const want = await p.evaluate(`${JSON.stringify(acts)}.map(o => (2 + 7 + o) % N).sort((a, b) => a - b)`);
        await p.evaluate(`skillTap('nguctrung')`); await wait(p, 150);
        const got = await lit(p);
        ok(JSON.stringify(got) === JSON.stringify(want), `${T}: Vượt Ngục lights dice total .. +${Math.max(...acts)} (${got})`);
      } else console.log('     no legal Vượt Ngục option in the hand-built state: check skipped');
      await ctx.close();
    }
  }
  await b.close(); sv.kill();
  console.log(fails ? `\nFAILED: ${fails}` : '\nall ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
