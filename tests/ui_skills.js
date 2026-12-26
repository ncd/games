// Browser check of the skill UI (roadmap U0 + U1, decision D17) on the hex page (/tycoon-hex/) and the square page (/tycoon/).
//   U0: Ván mới picker (on/off, 2 picks per human seat, legend of 6 groups, team / unwired skills disabled), picks reach freshGame.
//   U1: skill bar = icon-only buttons inside #quick (no text, name + effect in title / aria-label), states, tap to use, target picking
//       (foe cards, squares, option buttons, Esc / tap elsewhere cancels), dice step with "Đi tiếp", online intents carry `seq`,
//       bar never overlaps player cards / settings button.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_skills.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots are written to OUT_DIR (they are always taken, read them).
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
// guard: the generated pages / engine must be what `node tycoon2/build.js` makes of the sources (a stale page once shipped old skill names)
const fs = require('fs'), cp = require('child_process'), root = path.join(__dirname, '..');
const GEN = ['tycoon2/index.html', 'tycoon/index.html', 'tycoon2/engine.js'], before = GEN.map(f => fs.readFileSync(path.join(root, f), 'utf8'));
cp.execFileSync('node', ['tycoon2/build.js'], { cwd: root, stdio: 'pipe' });
const stale = GEN.filter((f, i) => fs.readFileSync(path.join(root, f), 'utf8') !== before[i]);
const PORT = process.argv[2] || '3638', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
ok(!stale.length, `generated pages are up to date with the build output${stale.length ? ' (were STALE, now rebuilt: ' + stale.join(', ') + ')' : ''}`);
const PAGES = [['hex', '/tycoon-hex/'], ['square', '/tycoon/']];
const VIEWPORTS = [[1920, 1080, false], [1280, 800, false], [1024, 768, false]]; // landscape only (owner decision D18): Full HD, laptop, small window
const wait = (p, ms) => p.waitForTimeout(ms);
// a fresh local game with skills on: seat 0 human with `picks`, `bots` computers; seat 0 to move at the roll step
async function start(b, pg, w, h, mobile, picks, bots = 3, team = false) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.evaluate(`(() => {
    skillsMode = 'on'; teamMode = ${team ? "'on'" : "'off'"}; setupPicks[0] = ${JSON.stringify(picks)};
    for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= ${bots} ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame();
  })()`);
  await wait(p, 1500);
  await p.evaluate(`(() => { ctl.stop(); G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[0].jail = 0; G.pl[0].pos = 3; animating = false; paint(); })()`);
  await wait(p, 200);
  return { ctx, p };
}
const bar = p => p.evaluate(`[...document.querySelectorAll('#skillBar .sk-btn')].map(b => ({ id: b.dataset.skill, cls: b.className, text: b.textContent.trim(), svg: !!b.querySelector('svg'), title: b.title, label: b.getAttribute('aria-label'), aria: b.getAttribute('aria-disabled') }))`);
const box = e => ({ l: e.left, t: e.top, r: e.right, b: e.bottom });
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, pg] of PAGES) {
    // ── U0: the picker ──
    {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
      const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
      await p.evaluate(`skillsMode = 'off'; teamMode = 'off'; setupPicks = setupPicks.map(() => null); setup[0] = 'you'; setup[1] = 'bot'; renderSetup(); $('setupSheet').hidden = false;`);
      ok(await p.evaluate(`!$('suSkills').hidden && $('suSkills').children.length === 2`), `${tag}: Ván mới has the Kỹ năng on/off switch`);
      ok(await p.evaluate(`!document.querySelector('#setupSeats .sk-chip')`), `${tag}: skills off: no pick chip`);
      await p.click('#suSkills button:last-child');
      ok(await p.evaluate(`skillsMode === 'on' && !!document.querySelector('#setupSeats .sk-chip')`), `${tag}: switching on shows the pick chip of the human seat`);
      await p.click('#setupSeats .sk-chip');
      const g = await p.evaluate(`(() => { const bs = [...$('skGrid').querySelectorAll('button')]; return { n: bs.length, legend: $('skGrid').children.length, off: bs.filter(x => x.classList.contains('off')).length,
        team: SKREG.list.filter(d => d.teamOnly).every(d => skPick && !skSelectable(d.id, 'solo')), wired: SK_WIRED.length, unwiredOff: SKREG.list.filter(d => !SK_WIRED.includes(d.id)).every(d => !skSelectable(d.id, 'team')),
        labels: bs.every(x => x.getAttribute('aria-label') && x.title), noText: bs.every(x => !x.textContent.replace(/\\d/g, '').trim()) }; })()`);
      const nTeam = await p.evaluate(`SKREG.list.filter(d => d.teamOnly).length`);
      const nHid = await p.evaluate(`TycoonSkills.HIDDEN_SKILLS.length`); // HIDDEN_SKILLS (Đóng Băng): never listed in the picker
      ok(g.n === 27 - nTeam - nHid && g.legend === 5, `${tag}: solo picker lists ${g.n} skills (the ${nTeam} Team skills and the ${nHid} hidden are not shown at all) and 5 group sections (headings)`);
      const gt = await p.evaluate(`(() => { skPick.mode = 'team'; renderSkillSheet(); const r = { n: $('skGrid').querySelectorAll('button').length, legend: $('skGrid').children.length }; skPick.mode = 'solo'; renderSkillSheet(); return r; })()`);
      ok(gt.n === 27 - nHid && gt.legend === 6, `${tag}: team-mode picker lists all ${27 - nHid} offered skills and the 6 group sections`);
      ok(g.team && g.unwiredOff, `${tag}: team and not-yet-wired skills are disabled (${g.off} disabled, ${g.wired} wired)`);
      ok(g.labels && g.noText, `${tag}: picker buttons are icons with title + aria-label`);
      // the passives the rules run through hooks are not in the engine's SKILLS_WIRED (no activation) but are implemented: they must be selectable, not "sắp có"
      const hk = await p.evaluate(`(() => { const hooked = SKREG.list.filter(d => d.kind === 'passive' && !d.window.length).map(d => d.id); return { n: hooked.length, sel: hooked.filter(id => skSelectable(id, 'team') && skWhyNot(id, 'team') === '').length, engine: SKE.SKILLS_WIRED.every(id => TycoonSkills.isHidden(id) || skSelectable(id, 'team')), total: SKREG.list.filter(d => skSelectable(d.id, 'team')).length }; })()`);
      ok(hk.n > 0 && hk.sel === hk.n && hk.engine, `${tag}: the ${hk.n} hooked passives and every skill with an activation are selectable (${hk.total} of 26 in Team Mode)`);
      const sel = await p.evaluate(`SK_WIRED.filter(id => skSelectable(id, 'solo')).slice(0, 3)`);
      ok(await p.evaluate(`document.querySelector('#setupSeats .sk-st').dataset.st === 'wait' && !!document.querySelector('#setupSeats .sk-st[data-st="bot"]')`), `${tag}: Ván mới shows "đang chọn" for the human and "máy chọn ngẫu nhiên" for the computer`);
      for (const id of sel) {
        await p.click(`#skGrid button[aria-label^="${await p.evaluate(`SKREG.byId['${id}'].nameVi`)}"]`);
        ok(await p.evaluate(`!!$('skInfo').querySelector('.sd-name') && $('skInfo').querySelector('.sd-name').textContent === SKREG.byId['${id}'].nameVi && !!$('skInfo').querySelector('.sd-pick')`), `${tag}: tapping ${id} opens its detail panel with a Chọn button`);
        await p.click('#skInfo .sd-pick');
      }
      ok(await p.evaluate(`skPick.ids.length === 2 && $('skGrid').querySelectorAll('.on').length === 2`), `${tag}: a third pick replaces the oldest, 2 stay selected`);
      // a skill that cannot be picked shows a disabled button with the reason: "Sắp có" when the engine does not implement it yet (none today), "Chỉ khi chơi theo đội" for a Team skill outside Team Mode
      const un = await p.evaluate(`(SKREG.list.find(d => !SK_WIRED.includes(d.id)) || {}).id || null`), tm = await p.evaluate(`SKREG.list.find(d => d.teamOnly && SK_WIRED.includes(d.id)).id`);
      for (const [id, re, what] of [[un, /Sắp có/, "unwired"]]) {
        if (!id) { console.log(`     ${tag}: no ${what} skill on this engine, check skipped`); continue; }
        await p.click(`#skGrid button[aria-label^="${await p.evaluate(`SKREG.byId['${id}'].nameVi`)}"]`);
        ok(await p.evaluate(`$('skInfo').querySelector('.sd-pick').disabled && ${re}.test($('skInfo').querySelector('.sd-pick').textContent)`), `${tag}: ${what} skill ${id} shows a disabled button with the reason`);
      }
      await p.click(`#skGrid button[aria-label^="${await p.evaluate(`SKREG.byId['${sel[2]}'].nameVi`)}"]`);
      ok(await p.evaluate(`$('skRules').getAttribute('href') === '../#luat-kynang' && new URL($('skRules').href).pathname === '/' && new URL($('skRules').href).hash === '#luat-kynang' && $('skRules').target === '_blank' && /noopener/.test($('skRules').rel)`), `${tag}: picker links to the detailed rules in a new tab`);
      ok(await p.evaluate(`window.TycoonSkillTexts ? $('skInfo').querySelectorAll('h4').length >= 3 : true`), `${tag}: detail panel has its sections when texts.js is loaded (texts.js ${await p.evaluate('!!window.TycoonSkillTexts')})`);
      ok(await p.evaluate(`(() => { const r = $('skillSheet').querySelector('.panel').getBoundingClientRect(), o = $('skInfo').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && o.width > 100; })()`), `${tag}: picker panel fits the viewport`);
      await p.screenshot({ path: `${out}/skills-picker-${tag}.png` });
      await p.click('#skOk');
      const picked = await p.evaluate(`setupPicks[0]`);
      ok(Array.isArray(picked) && picked.length === 2 && picked[0] === sel[1] && picked[1] === sel[2], `${tag}: picks stored for the seat (${picked})`);
      await p.evaluate(`$('bStart').click()`); await wait(p, 800);
      ok(await p.evaluate(`G.skillsOn && JSON.stringify(G.skills.pl[0].ids) === JSON.stringify(setupPicks[0]) && G.seats.every((x, k) => !x || G.skills.pl[k].ids.length === 2)`), `${tag}: new game has the human's picks and random picks for computers`);
      {
        const L = await start(b, pg, 1280, 800, false, ['sucdia', 'thienco'], 3), lp = L.p;
        const st = await lp.evaluate(`(() => { ctl.stop(); G.phase = 'lobby'; G.skillsOn = true; net.on = true; net.seat = 0; net.owner = false; G.seats[0].skills = null; G.seats[1].type = 'human'; G.seats[1].ready = false; G.seats[1].skills = [SK_WIRED[0], SK_WIRED[1]];
          G.seats[2].type = 'human'; G.seats[2].ready = true; G.seats[2].skills = null; G.seats[3].type = 'bot'; syncLobby(true);
          return [...document.querySelectorAll('#lbSeats .sk-st')].map(x => x.dataset.st); })()`);
        ok(st.join() === 'wait,done,rand,bot', `${tag}: lobby tags per seat: ${st.join()} (want wait,done,rand,bot)`);
        await lp.waitForTimeout(700);
        await lp.screenshot({ path: `${out}/skills-lobby-${tag}.png` });
        // the picker opened from the lobby must be ON TOP of the lobby sheet (it once opened behind it: nothing could be tapped)
        await lp.click("#lbSkillPick .sk-chip"); await lp.waitForTimeout(500);
        const top = await lp.evaluate(`(() => { const e = $("skGrid").querySelector("button"), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !$("lobbySheet").hidden && !$("skillSheet").hidden && !!hit && $("skillSheet").contains(hit); })()`);
        ok(top, `${tag}: the picker opened from the online lobby is on top of the lobby sheet`);
        if (top) { await lp.click("#skGrid button >> nth=0", { timeout: 3000 }); ok(await lp.evaluate(`skPick.info === $('skGrid').querySelector('button').dataset.skill`), `${tag}: a real tap on a picker icon works in the lobby`); await lp.evaluate(`closeSkillSheet()`); }
        ok(!lp.errs.length, `${tag}: lobby tags without JS errors${lp.errs.length ? ' ' + lp.errs.join('|') : ''}`);
        await L.ctx.close();
      }
      ok(!errs.length, `${tag}: picker flow without JS errors${errs.length ? ' ' + errs.join('|') : ''}`);
      await ctx.close();
    }
    // ── U1: behaviour (1024x768) ──
    {
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco']);
      const a = await bar(p);
      ok(a.length === 1 && a[0].svg && a[0].text === 'Đi Đường Tắt' && a[0].title && a[0].label, `${tag}: skill bar = only the skill usable now (Súc Địa; Thiên Cơ waits for the dice step), icon + nameVi label, title + aria-label (${a.map(x => x.id)})`);
      ok(a[0].id === 'sucdia' && /ready/.test(a[0].cls) && !a[0].aria, `${tag}: Súc Địa is ready (${a.map(x => x.cls)})`);
      ok(await p.evaluate(`!!document.querySelector('#actions #skillBar') && !document.querySelector('#quick #skillBar') && !document.querySelector('#quick .sk-btn') && !skBarEl.hidden`), `${tag}: the usable skills sit in the actions area, not in the quick row`);
      await p.click('#skillBar .sk-btn[data-skill="sucdia"]');
      const opt = await p.evaluate(`({ kind: skSel && skSel.kind, n: document.querySelectorAll('#actions .sk-opts button, #actions button:not(.sk-btn)').length, sq: skSel ? skSel.sqs.length : 0, want: skSel ? skSel.acts.length : -1 })`);
      ok(opt.kind === 'sqopt' && opt.sq === opt.want && opt.sq >= 2 && opt.n === 0, `${tag}: Súc Địa lights ${opt.sq} squares and shows no number / cancel buttons (${opt.n} buttons)`);
      await p.keyboard.press('Escape');
      ok(await p.evaluate(`skSel === null && !document.querySelector('#actions .sk-opts')`), `${tag}: Esc cancels the picker`);
      await p.click('#skillBar .sk-btn[data-skill="sucdia"]'); await p.mouse.click(6, 300);
      ok(await p.evaluate(`skSel === null`), `${tag}: tapping elsewhere cancels`);
      await p.click('#skillBar .sk-btn[data-skill="sucdia"]');
      await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');   // the board is the control (a tap on a lit square is covered by tests/ui_sqpick.js)
      await wait(p, 300);
      ok(await p.evaluate(`G.skills.pl[0].used.sucdia === 1`), `${tag}: choosing a step count used the skill (controller.doSkill)`);
      await wait(p, 4000);
      ok((await bar(p)).length === 0 && await p.evaluate(`skBarEl.hidden && !document.querySelector('#skillBar')`), `${tag}: the Súc Địa button is gone after it was used`);
      ok(!p.errs.length, `${tag}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    {
      // foe target
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['phongtoa', 'cankhon']);
      await p.click('#skillBar .sk-btn[data-skill="phongtoa"]');
      const t = await p.evaluate(`({ cards: document.querySelectorAll('.pl.sk-tgt').length, want: skSel.acts.length, hint: $('actions').textContent })`);
      ok(t.cards === t.want && t.want >= 2, `${tag}: Phong Tỏa highlights ${t.cards} foe cards; hint "${t.hint.trim()}"`);
      await p.screenshot({ path: `${out}/skills-target-${tag}.png` });
      const foe = await p.evaluate(`skSel.acts[0].target`);
      const fb = await p.evaluate(`(() => { const r = document.querySelector('.pl.sk-tgt[data-s="${foe}"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); await p.mouse.click(fb[0], fb[1]);
      await wait(p, 300);
      ok(await p.evaluate(`TycoonSkills.hasMark(G.skills, ${foe}, 'lock') && G.skills.pl[0].used.phongtoa === 1`), `${tag}: tapping the foe card placed the Phong Tỏa mark on seat ${foe}`);
      await p.click('#skillBar .sk-btn[data-skill="cankhon"]'); await wait(p, 300);
      ok(await p.evaluate(`G.skills.pl[0].used.cankhon === 1 && skSel === null`), `${tag}: targetless Càn Khôn Kính is used by one tap`);
      await ctx.close();
    }
    {
      // square target
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['diavong', 'cuucung']);
      await p.evaluate(`(() => { const mine = PROPS.slice(0, 2); for (const i of mine) G.props[i].owner = 0; paint(); })()`);
      await p.click('#skillBar .sk-btn[data-skill="diavong"]');
      const sq = await p.evaluate(`({ n: skSel.acts.length, lit: sqEls.filter(e => e.classList.contains('pick')).length })`);
      ok(sq.n >= 2 && sq.lit === sq.n, `${tag}: Địa Võng lights ${sq.lit} own squares`);
      await p.mouse.click(6, 300);
      ok(await p.evaluate(`skSel === null && !sqEls.some(e => e.classList.contains('pick'))`), `${tag}: tap elsewhere removes the square highlight`);
      await p.click('#skillBar .sk-btn[data-skill="diavong"]');
      const i = await p.evaluate(`skSel.acts[0].i`), pt = await p.evaluate(`(() => { const r = sqEls[${i}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await p.mouse.click(pt[0], pt[1]); await wait(p, 300);
      ok(await p.evaluate(`!!TycoonSkills.trapAt(G.skills, ${i})`), `${tag}: tapping square ${i} put the trap there`);
      await ctx.close();
    }
    {
      // gold land: gold fill, owner colour only on the border; no star; team marks only in Team Mode
      for (const team of [false, true]) {
        const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco'], 3, team);
        await p.evaluate(`(() => { ctl.stop(); const [a, c, d, e] = CITIES, mate = G.mode === 'team' ? G.seats.findIndex((x, k) => k && x && x.team === G.seats[0].team) : 1, foe = G.seats.findIndex((x, k) => k && k !== mate && x); window.__o = mate; G.gold = [a, c]; G.props[a].owner = mate; G.props[c].owner = -1; G.props[d].owner = 0; G.props[e].owner = G.mode === 'team' ? foe : -1; ownKey = ''; paint(); })()`);
        const r = await p.evaluate(`(() => { const [a, c, d] = CITIES, bg = i => sqEls[i].querySelector('.bg').style.fill, edge = i => [...document.querySelectorAll('#gOwn [data-i="' + i + '"] rect')].map(x => x.getAttribute('stroke') + '|' + x.getAttribute('fill'));
          return { goldOwned: bg(a), goldFree: bg(c), plainOwned: bg(d), edgeA: edge(a), colA: col(window.__o).main, edgeD: edge(d), star: !!document.querySelector('.gold-ico'), marks: document.querySelectorAll('.team-mark').length, allies: document.querySelectorAll('.team-mark.ally').length, edges: document.querySelectorAll('.team-edge').length,
            letters: [...document.querySelectorAll('.team-ltr')].map(x => x.textContent), mineTeam: G.mode === 'team' ? G.seats[0].team : -1, teamA: G.mode === 'team' ? G.seats[window.__o].team : -1 }; })()`);
        ok(r.goldOwned !== '' && r.goldOwned === r.goldFree && r.plainOwned === '', `${tag} ${team ? 'team' : 'solo'}: gold tiles are tinted (${r.goldOwned}), an owned plain tile keeps its white fill ('${r.plainOwned}')`);
        ok(r.edgeA.some(e => e.startsWith(r.colA + '|none')) && !r.star, `${tag} ${team ? 'team' : 'solo'}: owner shown by the border colour (${r.colA}), no ⭐ icon`);
        if (team) {
          ok(r.marks === 3 && r.letters.every(l => /^[A-D]$/.test(l)) && r.allies === 2 && r.edges === 2 && r.mineTeam === r.teamA, `${tag} team: ${r.marks} owned tiles carry a team letter, ${r.allies} allied tiles (mine + teammate's) also have the dashed border (${r.edges}); foe tile has none`);
        } else ok(r.marks === 0 && r.edges === 0, `${tag} solo: no team marks`);
        await p.screenshot({ path: `${out}/skills-tiles-${tag}-${team ? 'team' : 'solo'}.png` });
        await ctx.close();
      }
    }
    {
      // Team Mode: skills that need a living teammate (passive share / aid, ally target) are dimmed on the card once the teammate is bankrupt; Khiên Đồng Đội still works for oneself
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['dongsinh', 'songlong'], 3, true);
      const r = await p.evaluate(`(() => { ctl.stop(); const mate = G.pl.findIndex((q, k) => k !== 0 && q && G.seats[k] && G.seats[k].team === G.seats[0].team);
        const cls = id => { const e = document.querySelector('.pl.s0 .ski[data-skill="' + id + '"]'); return e ? e.className + '|' + e.title : 'none'; };
        paint(); const before = [cls('dongsinh'), cls('songlong')];
        G.pl[mate].out = true; paint(); const after = [cls('dongsinh'), cls('songlong')];
        const foe = G.pl.findIndex((q, k) => k !== 0 && k !== mate && q), fid = G.skills.pl[foe].ids;
        return { mode: G.mode, mate, before, after, noMate: [skNoMate(G, 0, 'dongsinh'), skNoMate(G, 0, 'tamlinh'), skNoMate(G, 0, 'tamhuu'), skNoMate(G, 0, 'songlong'), skNoMate(G, 0, 'sucdia'), skNoMate(G, foe, 'dongsinh')] }; })()`);
      ok(r.mode === 'team' && r.mate > 0 && !/used/.test(r.before[0]) && !/used/.test(r.before[1]), `${tag}: Team game, teammate alive: Viện Trợ and Khiên are not dimmed`);
      ok(/ski used/.test(r.after[0]) && /đồng đội đã phá sản/.test(r.after[0]) && !/used/.test(r.after[1]), `${tag}: teammate bankrupt: Viện Trợ Đồng Đội is dimmed with the reason in its tooltip, Khiên Đồng Đội stays ready`);
      ok(r.noMate.join() === 'true,true,true,false,false,false', `${tag}: only the teammate-dependent skills of the orphaned seat are affected (${r.noMate})`);
      ok(!p.errs.length, `${tag}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    {
      // everybody's skills on the cards; computers too; state from G.skills; one away toggle
      for (const [w, h, mob] of [[1024, 768, false], [1920, 1080, false]]) {
        const { ctx, p } = await start(b, pg, w, h, mob, ['sucdia', 'thienco'], 3);
        await p.evaluate(`(() => { ctl.stop(); TycoonSkills.countUse(G.skills, SKREG, 1, 'bequan'); G.skills.pl[1].ids = ['bequan', 'phongan']; G.seats[1].skills = ['bequan', 'phongan']; paint(); })()`);
        const k = await p.evaluate(`(() => { const cards = [...document.querySelectorAll('#players .pl')]; return { cards: cards.length, withIcons: cards.filter(c => c.querySelectorAll('.pl-sk .ski').length === 2).length,
          tips: cards.every(c => [...c.querySelectorAll('.ski')].every(i => i.title.length > 20 && i.getAttribute('aria-label'))), used: !!document.querySelector('.pl.s1 .ski.used[data-skill="bequan"]'), ready: !!document.querySelector('.pl.s1 .ski:not(.used):not(.blocked)[data-skill="phongan"]'),
          vis: cards.every(c => { const r = c.querySelector('.pl-sk').getBoundingClientRect(), q = c.getBoundingClientRect(); return r.width > 0 && r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1; }) }; })()`);
        ok(k.cards === 4 && k.withIcons === 4 && k.tips && k.vis, `${tag} @${w}x${h}: all ${k.cards} cards (computers too) show 2 skill icons with tooltips, inside the card`);
        ok(k.used && k.ready, `${tag} @${w}x${h}: a computer's spent skill is dimmed (used), the other stays ready`);
        await p.screenshot({ path: `${out}/skills-cards-${tag}-${w}x${h}.png` });
        await ctx.close();
      }
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco'], 3);
      ok(await p.evaluate(`!document.getElementById('bBack') && !$('bAway').hidden && $('bAway').getAttribute('aria-pressed') === 'false'`), `${tag}: one 💤 toggle (no separate come-back button), off at start`);
      await p.click('#bAway'); await wait(p, 300);
      ok(await p.evaluate(`G.seats[0].afk === true && $('bAway').getAttribute('aria-pressed') === 'true' && $('bAway').classList.contains('on') && /bật/.test($('bAway').getAttribute('aria-label'))`), `${tag}: toggle on = autopilot (afk seat), highlighted, aria-pressed true`);
      await p.evaluate(`(() => { ctl.stop(); G.turn = 1; paint(); })()`);
      await p.click('#bAway'); await wait(p, 300);
      ok(await p.evaluate(`!G.seats[0].afk && $('bAway').getAttribute('aria-pressed') === 'false' && !$('bAway').classList.contains('on')`), `${tag}: toggling again (not my turn) comes back`);
      await ctx.close();
    }
    {
      // plays(G, s): a Thường computer uses its skill by the built-in rules, a Khó computer (a decided seat) plays by the bot, which uses Tàng Hình by expected value (V5e): it needs heavy rents ahead
      for (const hard of [false, true]) {
        const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco'], 2);
        const used = await p.evaluate(`(async () => { ctl.stop(); G.botHard = ${hard}; G.skills.pl[1].ids = ['bequan', 'thienco']; G.seats[1].skills = ['bequan', 'thienco'];
          G.turn = 1; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[1].cash = ${hard ? 5000 : 100}; G.pl[1].jail = 0;
          if (${hard}) { G.pl[1].pos = 0; for (let k = 2; k <= 12; k++) if (G.props[k]) { G.props[k].owner = 0; G.props[k].lv = SQ[k].t === 'city' ? 5 : 0; } }
          animating = false; paint(); drive(null);
          for (let i = 0; i < 40 && !(G.skills.pl[1].used.bequan > 0) && G.turn === 1; i++) await new Promise(r => setTimeout(r, 250));
          return G.skills.pl[1].used.bequan || 0; })()`);
        ok(used === 1, `${tag}: ${hard ? 'Khó computer uses Tàng Hình before a stretch of heavy rents' : 'Thường computer uses Tàng Hình by the built-in fallback rule (the page passes plays)'}: used ${used}x`);
        await ctx.close();
      }
    }
    {
      // contextual buttons: only the usable active skill, at its own step, beside the action button; passives never; gone after use
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['thienco', 'kimdan']);
      ok((await bar(p)).length === 0, `${tag}: roll step: Thiên Cơ (dice step only) and the passive Hoàn Tiền have no button`);
      await p.evaluate(`(() => { ctl.stop(); G.step = 'dice'; G.roll = { d: [3, 4], stage: 1, jail: false }; G.again = false; G.doubles = 0; paint(); })()`);
      const d = await p.evaluate(`({ ids: [...document.querySelectorAll('#actions #skillBar .sk-btn')].map(x => x.dataset.skill), go: [...document.querySelectorAll('#actions > button')].map(x => x.textContent), sameBox: !!document.querySelector('#actions #skillBar') })`);
      ok(d.ids.join() === 'thienco' && d.go.some(t => /Đi tiếp/.test(t)) && d.sameBox, `${tag}: dice step: Thiên Cơ appears in the actions area next to "Đi tiếp" (${d.ids})`);
      await p.click('#skillBar .sk-btn[data-skill="thienco"]'); await p.keyboard.press('Escape');
      await p.evaluate(`TycoonSkills.countUse(G.skills, SKREG, 0, 'thienco'); paint()`); await wait(p, 100); // (recharging skill: the use must be booked with its clock, P1)
      ok((await bar(p)).length === 0, `${tag}: once Thiên Cơ is used up its button is gone`);
      ok(!p.errs.length, `${tag}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    {
      // Hóa Vàng in a debt: one press, then the button is gone (engine: legalActions empty after the use; checked here through the page)
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['hoathach', 'sucdia']);
      await p.evaluate(`(() => { ctl.stop(); G.pl[0].cash = 100; G.step = 'debt'; G.debt = { amt: 900, to: -1, why: 'tax' }; paint(); })()`);
      ok((await bar(p)).map(x => x.id).join() === 'hoathach', `${tag}: debt step: Hóa Vàng has a button next to the pay controls (${(await bar(p)).map(x => x.id)})`);
      await p.click('#skillBar .sk-btn[data-skill="hoathach"]'); await wait(p, 2500);
      const after = await p.evaluate(`({ legal: SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'hoathach').length, used: G.skills.pl[0].used.hoathach, cash: G.pl[0].cash, step: G.step })`);
      ok(after.legal === 0 && after.used === 1 && after.step === 'debt' && (await bar(p)).length === 0, `${tag}: after one use the button is gone (engine used ${after.used}, legal ${after.legal}, cash ${after.cash}, button ${(await bar(p)).length})`);
      await ctx.close();
    }
    {
      // Q7: the bankruptcy button asks first (dialog with both numbers when the debt is payable, default = go back)
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['sucdia', 'thienco']);
      await p.evaluate(`(() => { ctl.stop(); const i = CITIES[0]; G.props[i].owner = 0; G.props[i].lv = 2; G.pl[0].cash = 100; G.step = 'debt'; G.debt = { amt: 300, to: -1, why: 'tax' }; window.__acts = []; const o = act; window.act = (k, d) => { __acts.push(k); return o(k, d); }; paint(); })()`);
      await p.click('#actions button.danger');
      const d1 = await p.evaluate(`({ open: !$('bkConfirm').hidden, can: $('bkConfirm').dataset.can, msg: $('bkConfirm').textContent, focus: document.activeElement.id, acts: __acts.slice() })`);
      ok(d1.open && d1.can === '1' && /đủ khả năng/.test(d1.msg) && /tiền mặt/i.test(d1.msg) && d1.focus === 'bkBack' && !d1.acts.includes('bankrupt'), `${tag}: payable debt: warning dialog with both numbers, default focus = go back, nothing sent yet`);
      await p.keyboard.press('Escape');
      ok(await p.evaluate(`$('bkConfirm').hidden && !__acts.includes('bankrupt')`), `${tag}: Esc closes the dialog without bankrupting`);
      await p.evaluate(`G.props[CITIES[0]].owner = -1; G.pl[0].cash = 10; G.loanOn = false; paint()`);
      await p.click('#actions button.danger');
      ok(await p.evaluate(`!$('bkConfirm').hidden && $('bkConfirm').dataset.can === '0' && /Không đủ tiền/.test($('bkConfirm').textContent)`), `${tag}: unpayable debt: plain confirmation`);
      await p.click('#bkYes'); await wait(p, 200);
      ok(await p.evaluate(`__acts.includes('bankrupt')`), `${tag}: "Phá sản" in the dialog sends the bankrupt intent`);
      ok(!p.errs.length, `${tag}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
    {
      // dice step + online intents
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['thoikhong', 'thienco']);
      await p.evaluate(`(() => { ctl.stop(); G.step = 'dice'; G.roll = { d: [3, 4], stage: 1, jail: false }; G.again = false; G.doubles = 0; paint(); })()`);
      const d = await p.evaluate(`({ go: [...document.querySelectorAll('#actions button')].map(x => x.textContent), ready: [...document.querySelectorAll('#skillBar .sk-btn')].map(x => x.classList.contains('ready')) })`);
      ok(d.go.some(t => /Đi tiếp/.test(t)) && d.ready.every(Boolean), `${tag}: dice step shows Đi tiếp and both dice skills ready`);
      await p.click('#skillBar .sk-btn[data-skill="thienco"]');
      ok(await p.evaluate(`skSel.kind === 'sqopt' && ['+1', '−1', 'đi tiếp'].every(l => skSel.sqs.some(o => o.label === l)) && !document.querySelector('#actions .sk-opts button') && ![...document.querySelectorAll('#actions button')].some(b => b.textContent === 'Huỷ')`), `${tag}: Thiên Cơ offers +1 / −1 / as-rolled as squares, no number or cancel buttons`);
      await p.keyboard.press('Escape');
      // online: intents carry seq
      const sent = await p.evaluate(`(() => { const out = []; const old = window.netSend; window.netSend = m => out.push(m); net.on = true; net.seat = 0; net.owner = true; pending = false;
        const seq = G.seq; document.querySelector('#skillBar .sk-btn[data-skill="thoikhong"]').click(); pending = false;
        act('go'); window.netSend = old; net.on = false; net.seat = -1; net.owner = false; pending = false; return { out, seq }; })()`);
      ok(sent.out.length === 2 && sent.out[0].t === 'skill' && sent.out[0].id === 'thoikhong' && sent.out[0].seq === sent.seq && sent.out[1].t === 'go' && sent.out[1].seq === sent.seq, `${tag}: online intents are {t:'skill',id,seq} and {t:'go',seq} (${JSON.stringify(sent.out)})`);
      await ctx.close();
    }
    {
      // owner border readable on gold and on white for every seat colour (thin dark rim on both sides of the coloured border)
      const NSP = await (async () => { const c = await b.newContext({ viewport: { width: 1024, height: 768 } }), q = await c.newPage(); await q.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await q.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 }); const v = await q.evaluate('NS'); await c.close(); return v; })();
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco'], NSP - 1);
      const c = await p.evaluate(`(() => { ctl.stop(); const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
        const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
        G.gold = CITIES.slice(0, NS); for (let k = 0; k < NS; k++) { G.props[CITIES[k]].owner = k; G.props[CITIES[NS + k]].owner = k; } ownKey = ''; paint();
        const rows = []; for (let k = 0; k < NS; k++) for (const i of [CITIES[k], CITIES[NS + k]]) { const g = document.querySelector('#gOwn [data-i="' + i + '"]'), rim = g && g.querySelector('.own-rim'), edge = g && g.querySelector('.own-edge'), bg = sqEls[i].querySelector('.bg').style.fill;
          rows.push({ k, rim: rim && rim.getAttribute('stroke'), edge: edge && edge.getAttribute('stroke'), want: col(k).main, gold: bg !== '', cGold: rim ? cr(rim.getAttribute('stroke'), GOLD_FILL) : 0, cWhite: rim ? cr(rim.getAttribute('stroke'), '#ffffff') : 0, band: cr(col(k).main, GOLD_FILL) }); }
        return rows; })()`);
      ok(c.length === NSP * 2 && c.every(r => r.rim && r.edge === r.want), `${tag}: every owned tile (${c.length}, ${NSP} seat colours, gold and plain) has the coloured border with a rim`);
      ok(c.every(r => r.cGold >= 3 && r.cWhite >= 3), `${tag}: border rim contrast >= 3:1 on the gold area (min ${Math.min(...c.map(r => r.cGold)).toFixed(1)}) and on white (min ${Math.min(...c.map(r => r.cWhite)).toFixed(1)}); coloured band vs gold alone would be as low as ${Math.min(...c.map(r => r.band)).toFixed(1)}`);
      await p.screenshot({ path: `${out}/skills-gold-${tag}.png` });
      await ctx.close();
    }
    {
      // shared device: the 💤 toggle only touches the local seat, never another human's; online: one message per click
      const { ctx, p } = await start(b, pg, 1024, 768, false, ['sucdia', 'thienco'], 1);
      await p.evaluate(`(() => { ctl.stop(); setup[1] = 'human'; G.seats[1].type = 'human'; G.seats[1].name = 'Hai'; G.seats[0].afk = true; G.turn = 1; G.step = 'roll'; animating = false; paint(); })()`);
      ok(await p.evaluate(`$('bAway').getAttribute('aria-pressed') === 'false' && !$('bAway').hidden`), `${tag}: shared device, 2nd human's turn: toggle shows ITS state (off) although seat 0 is away`);
      await p.click('#bAway'); await wait(p, 200);
      ok(await p.evaluate(`G.seats[1].afk === true && G.seats[0].afk === true`), `${tag}: shared device: the toggle put seat 1 away and did not bring seat 0 back`);
      const online = await p.evaluate(`(() => { const out = []; const old = window.netSend; window.netSend = m => out.push(m.t); G.seats[1].afk = false; net.on = true; net.seat = 1; net.owner = true; G.turn = 1; paint();
        $('bAway').click(); $('bAway').click(); window.netSend = old; net.on = false; net.seat = -1; net.owner = false; return out; })()`);
      ok(online.join() === 'away', `${tag}: online double click sends one 'away' (${online.join()})`);
      await ctx.close();
      // the picker returns the focus to the chip that opened it
      const c2 = await b.newContext({ viewport: { width: 1024, height: 768 } }), q = await c2.newPage(); q.setDefaultTimeout(8000);
      await q.goto(base + pg, { waitUntil: 'domcontentloaded', timeout: 60000 }); await q.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
      await q.evaluate(`skillsMode = 'on'; setup[0] = 'you'; setup[1] = 'bot'; renderSetup(); $('setupSheet').hidden = false;`);
      await q.focus('#setupSeats .sk-chip'); await q.click('#setupSeats .sk-chip'); await q.click('#skCancel'); await wait(q, 100);
      ok(await q.evaluate(`document.activeElement && document.activeElement.classList.contains('sk-chip')`), `${tag}: closing the picker returns the focus to its chip`);
      await c2.close();
    }
    // ── layout at three sizes: screenshots + overlap ──
    for (const [w, h, mobile] of VIEWPORTS) for (const n of [4, 8, 10]) {
      if (tag === 'square' && n > 4) continue;
      const { ctx, p } = await start(b, pg, w, h, mobile, ['phongtoa', 'songlong'], n - 1, true);
      await p.evaluate(`(() => { for (const id of ['bEmo', 'bAway', 'bLoan']) $(id).hidden = false; placeQuick(); })()`); await wait(p, 300);
      const MEAS = `(() => { const bx = (name, e) => { const r = e.getBoundingClientRect(); return { name, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
        const it = []; for (const [nm, sel] of [['ctl', '.settings-btn, #roundTag, #bFull, #evTag, #roomTag, .par-btn, #dice'], ['quick', '#quick .qbtn, #skillBar .sk-btn'], ['card', '#players .pl']]) for (const e of document.querySelectorAll(sel)) it.push(bx(nm, e));
        return it.filter(i => i.w > 0 && i.h > 0); })()`;
      const items = await p.evaluate(MEAS);
      // floating controls (gear, quick row, skill bar) vs cards must be disjoint; card x card is checked relative to the skills-off layout below (tests/ui_overlap.js has the HEAD baseline)
      const bad = [];
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const A = items[i], B = items[j]; if ((A.name === 'quick' && B.name === 'quick') || (A.name === 'card' && B.name === 'card') || (A.name === 'ctl' && B.name !== 'quick' && B.name !== 'card')) continue; if (A.l < B.r - .5 && B.l < A.r - .5 && A.t < B.b - .5 && B.t < A.b - .5) bad.push(A.name + 'x' + B.name); }
      const off = items.filter(i => i.name === 'quick' && (i.l < 0 || i.t < 0 || i.r > w + .5 || i.b > h + .5)).length;
      if (off) bad.push(off + ' floating button(s) outside the viewport');
      const nb = items.filter(i => i.name === 'quick').length;
      const depthOf = its => { const c = its.filter(i => i.name === 'card'); let d = 0; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) { const A = c[i], B = c[j], ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t); if (ox > .5 && oy > .5) d = Math.max(d, oy); } return +d.toFixed(1); };
      const dOn = depthOf(items);
      await p.evaluate(`G.skillsOn = false; paint();`); await wait(p, 300);
      const dOff = depthOf(await p.evaluate(MEAS)); await p.evaluate(`G.skillsOn = true; paint();`);
      ok(dOn <= dOff + 0.2, `${tag} ${n} @ ${w}x${h}: skill icons on the cards do not worsen card x card overlap (${dOn}px vs ${dOff}px without)`);
      ok(!bad.length && nb >= 4 && items.filter(i => i.name === 'card').length === n, `${tag} ${n} players @ ${w}x${h}: skill bar + quick row (${nb} buttons) clear of ${items.filter(i => i.name === 'card').length} cards${bad.length ? ': ' + bad.join(',') : ''}`);
      await p.screenshot({ path: `${out}/skills-bar-${tag}-${n}-${w}x${h}.png` });
      ok(!p.errs.length, `${tag} ${n} @ ${w}x${h}: no JS errors${p.errs.length ? ' ' + p.errs.join('|') : ''}`);
      await ctx.close();
    }
  }
  // no Han-Viet skill name anywhere in the skill UI of the four pages (tooltips, aria-labels, picker details, texts)
  for (const pg of ['/tycoon-hex/', '/tycoon/', '/tycoon2/?map=hex', '/tycoon2/?map=square']) {
    const { ctx, p } = await start(b, pg, 1280, 800, false, ['phongtoa', 'cankhon'], 3);
    const hv = await p.evaluate(`(() => { const names = SKREG.list.map(d => d.name).filter(n => n !== SKREG.byId[SKREG.list.find(x => x.name === n).id].nameVi);
      const seen = []; const scan = () => { for (const e of document.querySelectorAll('*')) { for (const a of ['title', 'aria-label']) { const v = e.getAttribute && e.getAttribute(a); if (v) seen.push(v); } } seen.push(document.body.innerText); };
      scan(); openSkillSheet([], 'team', 't', () => {}); for (const d of SKREG.list) { skPick.info = d.id; renderSkillSheet(); scan(); }
      const leaks = []; for (const n of names) if (seen.some(t => t.includes(n))) leaks.push(n); return { leaks, n: names.length, seen: seen.length }; })()`);
    ok(!hv.leaks.length && hv.n === 27, `${pg}: no Han-Viet skill name in any tooltip / aria-label / text (${hv.n} names, ${hv.seen} strings scanned${hv.leaks.length ? ', LEAK: ' + hv.leaks.join(', ') : ''})`);
    await ctx.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); sv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERR', e.message); sv.kill(); process.exit(1); });
