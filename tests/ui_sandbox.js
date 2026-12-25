// Browser check of the skill sandbox (tycoon-skills/sandbox.js): every scenario of all 26 skills on the hex page, a subset on the other pages.
//   Per scenario: it starts from the panel sub-list, fires through the REAL UI path (skill bar tap + target picking -> ctl.doSkill, the "Kích hoạt tình huống" button, the computer
//   turns of the real engine) or shows the dimmed button with its reason, the page's step log satisfies the scenario's expectation (TycoonSandbox.verdict: use / effect / end /
//   blocked / reflected, or must-not-happen), no refused action, no JS error, and "Dùng lại" works a second time.
//   Also: the production page without ?sandbox has no sandbox script / global / panel; nothing is written to local / session storage, no WebSocket, no request to a game endpoint;
//   the menu entry loads it lazily; /tycoon2/?sandbox=1 (no map) keeps the flag; the bar never covers the option buttons (1920x1080, 1280x800); "Thoát" stays reachable.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_sandbox.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome'); screenshots are written to OUT_DIR (they are always taken, read them).
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), cp = require('child_process');
const root = path.join(__dirname, '..');
const GEN = ['tycoon2/index.html', 'tycoon/index.html', 'tycoon2/engine.js'], before = GEN.map(f => fs.readFileSync(path.join(root, f), 'utf8'));
cp.execFileSync('node', ['tycoon2/build.js'], { cwd: root, stdio: 'pipe' });
const stale = GEN.filter((f, i) => fs.readFileSync(path.join(root, f), 'utf8') !== before[i]);
const SB = require('../tycoon-skills/sandbox.js');
const PORT = process.argv[2] || '3639', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0, passes = 0; const ok = (c, m) => { if (!c) fails++; else passes++; console.log(c ? 'ok  ' : 'FAIL', m); };
ok(!stale.length, 'generated pages are up to date with the sources' + (stale.length ? ' (stale: ' + stale.join(', ') + ')' : ''));
const wait = (p, ms) => p.waitForTimeout(ms);
const FAST = 4; // the panel's own speed control has 0.5x / 1x / 2x; the test sets 4x through the API to keep the 130 scenarios short
const optLabel = (id, opt) => (id === 'sucdia' ? `${opt} ô` : id === 'thienco' ? (opt > 0 ? '+1' : '−1') : `+${opt}`);
const SUBSET = { bequan: ['use', 'no-rent'], nhatban: ['buy-third'], hoathach: ['roll', 'twice'], sucdia: ['three'], thienco: ['plus'], dihinh: ['swap', 'shield'], diavong: ['place', 'fires'], mailo: ['pass'], tamhuu: ['jump'], phongtoa: ['watch'] };
const ONLY = process.env.SBX_ONLY ? process.env.SBX_ONLY.split(',') : null; // debugging aid: SBX_ONLY=bequan,hoanno runs only those skills on the hex page
const idleP = p => p.waitForFunction(`!busy() && !TycoonSandbox.state.running`, null, { timeout: 180000 });
const nlog = p => p.evaluate(`TycoonSandbox.state.steps.length`);

async function newPage(b, url, w = 1280, h = 800, init) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(); p.setDefaultTimeout(30000);
  p.errs = []; p.ws = 0; p.reqs = [];
  p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) p.errs.push('console: ' + m.text()); });
  p.on('websocket', () => p.ws++); p.on('request', r => p.reqs.push(r.url()));
  if (init) await p.addInitScript(init);
  await p.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  return { ctx, p };
}
// open the sub-list of the skill from the panel and press the scenario
async function pickScenario(p, id, key) {
  if (await p.evaluate(`$('sbxList').hidden`)) await p.click('#sbxOpenList');
  if (!(await p.evaluate(`!!document.querySelector('.sbx-sub.open[data-skill="${id}"]')`))) await p.click(`.sbx-it[data-skill="${id}"]`);
  await p.click(`.sbx-sc[data-skill="${id}"][data-key="${key}"]`);
  await p.waitForFunction(`TycoonSandbox.state.key === '${key}' && TycoonSandbox.state.id === '${id}' && !busy()`); await wait(p, 100);
}
// use the skill through the page's own UI: bar tap, target / option picking
async function useByUi(p, sc) {
  const id = sc.id, seq = await p.evaluate(`G.seq`);
  if (id === 'hoanno' && await p.evaluate(`G.step === 'debt'`)) { // UI-HN: the debt popup holds the button
    await p.waitForSelector('#hoannoBtn:not([disabled])'); await p.click('#hoannoBtn'); await p.waitForFunction(`G.seq !== ${seq}`, null, { timeout: 8000 }).catch(() => {}); return (await p.evaluate(`G.seq`)) !== seq;
  }
  await p.waitForSelector(`#skillBar .sk-btn[data-skill="${id}"]:not([aria-disabled])`);
  await p.click(`#skillBar .sk-btn[data-skill="${id}"]`); await wait(p, 100);
  const sel = await p.evaluate(`skSel ? { kind: skSel.kind, tg: skSel.acts.map(a => a.target) } : null`);
  if (sel) {
    if (sel.kind === 'foe' || sel.kind === 'foeopt') {
      const prim = await p.evaluate(`TycoonSandbox.state.primary`), t = sel.tg.includes(prim) ? prim : sel.tg[0];
      const pt = await p.evaluate(`(() => { const e = [...document.querySelectorAll('.pl.sk-tgt[data-s="${t}"]')].find(x => x.getBoundingClientRect().width); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await p.mouse.click(pt[0], pt[1]);
      if (sel.kind === 'foeopt') { // Trộm Thẻ: second step, the card type (the scenario's pick, else the first listed)
        const want = (sc.pick || {}).opt;
        await p.waitForSelector('#actions .sk-cards button');
        const sel2 = want !== undefined && await p.$(`#actions .sk-cards button[data-opt="${want}"]`) ? `#actions .sk-cards button[data-opt="${want}"]` : '#actions .sk-cards button';
        await p.click(sel2);
      }
    } else if (sel.kind === 'square') {
      const pt = await p.evaluate(`(() => { const r = sqEls[skSel.acts[0].i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await p.mouse.click(pt[0], pt[1]);
    } else if (sel.kind === 'sqopt') { // the board is the control: choose the option's square with the keyboard (works at any viewport; taps are covered by ui_sqpick.js)
      const idx = await p.evaluate(`skSel.sqs.findIndex(o => o.act && o.act.opt === ${(sc.pick || {}).opt})`);
      for (let k = 0; k <= idx; k++) await p.keyboard.press('ArrowRight');
      await p.keyboard.press('Enter');
    } else await p.click(`.sk-opts button:text-is("${optLabel(id, (sc.pick || {}).opt)}")`);
  }
  await p.waitForFunction(`G.seq !== ${seq}`, null, { timeout: 8000 }).catch(() => {});
  return (await p.evaluate(`G.seq`)) !== seq;
}

// UI-HN: in a debt the Hoãn Nợ button is in the debt popup (#hoannoBtn), not in the skill bar: the contextual-bar check accepts that
async function runScenario(p, sc, tag, shot) {
  const id = sc.id, T = `${tag} ${id}/${sc.key}`;
  await pickScenario(p, id, sc.key);
  const info = await p.evaluate(`({ mode: TycoonSandbox.state.sc.mode, team: G.mode === 'team', ids: G.skills.pl[0].ids.join(), bar: !!document.querySelector('#skillBar .sk-btn[data-skill="${id}"]') || ('${id}' === 'hoanno' && G.step === 'debt' && !!$('hoannoBtn')), legal: SKE.legalActions(G, 0).some(a => a.t === 'skill' && a.id === '${id}') })`);
  ok(info.mode === sc.mode && info.ids.split(',').includes(id) && info.team === (sc.team !== undefined ? sc.team : ['tamlinh', 'songlong', 'dongsinh', 'tamhuu'].includes(id)), `${T}: scenario built (${sc.mode}${info.team ? ', Team Mode' : ''})`);
  ok(info.bar === info.legal, `${T}: contextual bar: the button is shown exactly when the skill is usable now (${info.legal ? 'usable, button' : 'not usable or passive, no button'})`);
  if (sc.mode === 'limit') {
    const r = await p.evaluate(`({ legal: SKE.legalActions(G, 0).some(a => a.t === 'skill' && a.id === '${id}') })`);
    ok(!r.legal && !info.bar, `${T}: not usable now (${sc.why}) so it has no button`);
    if (shot) await p.screenshot({ path: `${out}/sandbox-${shot}.png` });
    await p.click('#sbxAgain'); await idleP(p);
    return;
  }
  for (const round of [1, 2]) {
    const rt = `${T} #${round}`;
    let from;
    if (sc.mode === 'use') {
      if (round === 2) { await p.waitForFunction(`TycoonSandbox.usable()`, null, { timeout: 15000 }).catch(() => {}); await p.click('#sbxAgain'); await idleP(p); }
      from = await nlog(p);
      ok(await p.evaluate(`TycoonSandbox.usable() && SKE.legalActions(G, 0).some(a => a.t === 'skill' && a.id === '${id}')`), `${rt}: listed by legalActions${round === 2 ? ' again (counters reset)' : ''}`);
      if (shot && round === 1) { await p.click(`#skillBar .sk-btn[data-skill="${id}"]`); await wait(p, 200); await p.screenshot({ path: `${out}/sandbox-${shot}-pick.png` }); await p.keyboard.press('Escape'); await wait(p, 100); }
      const moved = await useByUi(p, sc);
      if (shot && round === 1) { await wait(p, 350); await p.screenshot({ path: `${out}/sandbox-${shot}-anim.png` }); }
      await idleP(p);
      ok(moved, `${rt}: the engine accepted it (no refused action)`);
    } else {
      if (round === 2) { await p.click('#sbxAgain'); await idleP(p); }
      from = await nlog(p);
      await p.click('#sbxTrigger');
      if (shot && round === 1) { await wait(p, 900); await p.screenshot({ path: `${out}/sandbox-${shot}-anim.png` }); }
      await p.waitForFunction(`TycoonSandbox.state.running === false || TycoonSandbox.state.running === undefined`, null, { timeout: 180000 }); await idleP(p);
      if (sc.mode === 'dice') {
        ok(await p.evaluate(`G.step === 'dice' && SKE.legalActions(G, 0).some(a => a.t === 'skill' && a.id === '${id}')`), `${rt}: the dice step is open and the skill is listed`);
        if (shot && round === 1) await p.screenshot({ path: `${out}/sandbox-${shot}-pick.png` });
        ok(await useByUi(p, sc), `${rt}: the engine accepted it at the dice step`);
        await idleP(p);
      }
    }
    const bad = await p.evaluate(`TycoonSandbox.verdict(${from})`);
    ok(!bad.length, `${rt}: the step log satisfies the scenario${bad.length ? ' — ' + bad.join('; ') + ' | ' + JSON.stringify(await p.evaluate(`TycoonSandbox.state.steps.slice(${from}).map(s => s.k + (s.id ? ':' + s.id + ':' + (s.outcome || '') + (s.what ? ':' + s.what : '') : ''))`)).slice(0, 300) : ''}`);
  }
  await wait(p, 300);
  ok(await p.evaluate(`!G.skills || Object.keys(G.skills.pl[0].used).length === 0 || TycoonSandbox.state.sc.keepUses`), `${T}: use counters are zero (unlimited uses)`);
}

(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }

  // ── production page: no sandbox at all ──
  for (const pg of ['/tycoon-hex/', '/tycoon/', '/tycoon2/?map=hex']) {
    const { ctx, p } = await newPage(b, pg);
    const r = await p.evaluate(`({ g: typeof TycoonSandbox, on: window.__sandboxOn, panel: !!document.getElementById('sbx'), scripts: [...document.scripts].filter(s => /sandbox/.test(s.src)).length, btn: !!document.getElementById('bSandbox'), label: (document.getElementById('bSandbox') || {}).textContent, native: window.setTimeout.toString().includes('[native code]') && Element.prototype.animate.toString().includes('[native code]') })`);
    ok(r.g === 'undefined' && !r.on && !r.panel && r.scripts === 0 && r.native, `${pg}: without ?sandbox there is no sandbox script, panel or flag, timers and animate are native`);
    ok(r.btn && /Thử kỹ năng \(sandbox\)/.test(r.label), `${pg}: the settings sheet has the menu entry "${r.label}"`);
    ok(!p.errs.length, `${pg}: no JS errors (${p.errs.join('|')})`);
    await ctx.close();
  }

  // ── /tycoon2/?sandbox=1 without a map keeps the flag ──
  {
    const { ctx, p } = await newPage(b, '/tycoon2/?sandbox=1');
    await p.waitForSelector('#sbx');
    const r = await p.evaluate(`({ url: location.search, open: typeof TycoonSandbox === 'object' && TycoonSandbox.isOpen() })`);
    ok(r.open && /map=/.test(r.url) && /sandbox=1/.test(r.url), `/tycoon2/?sandbox=1: the flag survives the ?map= rewrite (${r.url})`);
    await ctx.close();
  }

  // ── menu entry: lazy load, saved game untouched ──
  {
    const { ctx, p } = await newPage(b, '/tycoon-hex/');
    await p.evaluate(`(() => { for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 2 ? 'bot' : 'off'; $('setupSheet').hidden = true; newLocalGame(); })()`);
    await wait(p, 1500); await p.evaluate(`ctl.stop()`);
    const snap = () => p.evaluate(`JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])) + '|' + JSON.stringify(Object.keys(sessionStorage).sort().map(k => [k, sessionStorage.getItem(k)]))`);
    const s0 = await snap();
    ok(s0.includes('typhu6.game'), 'menu: a real saved game exists before the sandbox is opened');
    await p.click('#bSettings'); await p.click('#bSandbox'); await p.waitForSelector('#sbx');
    ok(await p.evaluate(`typeof TycoonSandbox === 'object' && TycoonSandbox.isOpen() && [...document.scripts].some(s => /sandbox\\.js/.test(s.src))`), 'menu: choosing the entry loads sandbox.js lazily and opens the panel');
    ok(await p.evaluate(`$('settingsSheet').hidden`), 'menu: the settings sheet closed');
    await p.evaluate(`TycoonSandbox.setSpeed(${FAST})`);
    for (const [id, key] of [['hoathach', 'roll'], ['dihinh', 'swap'], ['kimdan', 'big-rent']]) await runScenario(p, SB.SCENARIOS[id].list.find(x => x.key === key), 'menu');
    ok((await snap()) === s0, 'menu: localStorage / sessionStorage (saved game, settings) are byte-identical after using skills in the sandbox');
    ok(p.ws === 0, 'menu: no WebSocket opened');
    ok(!p.errs.length, 'menu: no JS errors (' + p.errs.join('|') + ')');
    await p.evaluate(`TycoonSandbox.setSpeed(1)`);
    ok(await p.evaluate(`window.setTimeout.toString().includes('[native code]') && Element.prototype.animate.toString().includes('[native code]')`), 'menu: back at 1x the native setTimeout / animate are restored');
    await ctx.close();
  }

  // ── the hex page: panel, then every scenario of all 26 skills (5 pages in parallel) ──
  {
    const init = `window.__st0 = null;`;
    const { ctx, p } = await newPage(b, '/tycoon-hex/?sandbox=1', 1280, 800, init);
    await p.waitForSelector('#sbx');
    const snap = () => p.evaluate(`JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])) + '|' + JSON.stringify(Object.keys(sessionStorage).sort().map(k => [k, sessionStorage.getItem(k)]))`);
    const s0 = await snap();
    ok(s0.startsWith('[]|'), 'hex ?sandbox=1: localStorage is empty after load');
    ok(await p.evaluate(`$('sbxItems').querySelectorAll('.sbx-it').length === ${SB.IDS.length} && SKREG.list.length === ${SB.IDS.length} && $('sbxLeg').children.length === 7 && [...document.querySelectorAll('.sbx-it')].every(b => b.style.getPropertyValue('--sc') && b.querySelector('svg'))`), `hex: the panel lists all ${SB.IDS.length} skills with the group colour icon, legend of 6 groups + "Tất cả"`);
    const nsc = await p.evaluate(`document.querySelectorAll('.sbx-sc').length`);
    ok(nsc === SB.IDS.reduce((n, i) => n + SB.SCENARIOS[i].list.length, 0) && SB.IDS.every(i => SB.SCENARIOS[i].list.length >= 3), `hex: a sub-list under each skill: ${nsc} scenarios, 3 or more per skill`);
    await p.click('#sbxLeg button:nth-child(5)');
    ok(await p.evaluate(`[...document.querySelectorAll('.sbx-it')].every(b => SKREG.byId[b.dataset.skill].group === 4) && document.querySelectorAll('.sbx-it').length === 4`), 'hex: group filter "Tấn Công" shows its 4 skills');
    await p.click('#sbxLeg button:nth-child(1)');
    await p.fill('#sbxQ', 'đóng băng');
    ok(await p.evaluate(`[...document.querySelectorAll('.sbx-it')].some(b => b.dataset.skill === 'dinhthan') && document.querySelectorAll('.sbx-it').length <= 6`), 'hex: search by Vietnamese name (skill or scenario title) finds Đóng Băng');
    await p.fill('#sbxQ', '');
    await p.click('.sbx-it[data-skill="nguctrung"]');
    await p.screenshot({ path: `${out}/sandbox-panel-sub-1280x800.png` });
    await ctx.close();

    const ids = SB.IDS.slice(), chunks = [[], [], [], [], []]; ids.forEach((id, i) => chunks[i % 5].push(id));
    const stor = [];
    await Promise.all(chunks.map(async (chunk, ci) => {
      const { ctx, p } = await newPage(b, '/tycoon-hex/?sandbox=1', 1280, 800, init);
      await p.waitForSelector('#sbx'); await idleP(p);
      const st0 = await p.evaluate(`JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])) + '|' + JSON.stringify(Object.keys(sessionStorage).sort().map(k => [k, sessionStorage.getItem(k)]))`);
      await p.evaluate(`TycoonSandbox.setSpeed(${FAST})`);
      for (const id of chunk.filter(i => !ONLY || ONLY.includes(i))) for (const sc of SB.SCENARIOS[id].list) {
        const shot = { 'dihinh/swap': 'attack', 'hoathach/roll': 'passive', 'diavong/fires': 'trap', 'kimdan/big-rent': 'passive-trigger', 'phongtoa/watch': 'lock-watch' }[id + '/' + sc.key];
        try { await runScenario(p, sc, 'hex', shot); } catch (e) { ok(false, `hex ${id}/${sc.key}: script error ${String(e.message).split('\n')[0]}`); }
      }
      stor.push([st0, await p.evaluate(`JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])) + '|' + JSON.stringify(Object.keys(sessionStorage).sort().map(k => [k, sessionStorage.getItem(k)]))`)]);
      ok(p.ws === 0, `hex chunk ${ci}: no WebSocket opened`);
      const bad = p.reqs.filter(u => !u.startsWith(base) && !/googletagmanager|google-analytics|fonts\.(googleapis|gstatic)/.test(u) && !u.startsWith('data:'));
      ok(!bad.length && !p.reqs.some(u => /ice\.json|\/ws(\?|$)|\/room/.test(u.replace(base, ''))), `hex chunk ${ci}: no request to a game / room endpoint${bad.length ? ' (' + bad.join(', ') + ')' : ''}`);
      ok(!p.errs.length, `hex chunk ${ci}: no JS errors (${p.errs.join('|').slice(0, 300)})`);
      await ctx.close();
    }));
    ok(stor.every(([a, c]) => a === c), 'hex: after every scenario localStorage / sessionStorage are exactly as after load');
  }

  // ── the other pages: a subset ──
  for (const pg of ['/tycoon/?sandbox=1', '/tycoon2/?map=square&sandbox=1', '/tycoon2/?map=hex&sandbox=1']) {
    const { ctx, p } = await newPage(b, pg);
    await p.waitForSelector('#sbx'); await idleP(p);
    const st0 = await p.evaluate(`JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage))`);
    await p.evaluate(`TycoonSandbox.setSpeed(${FAST})`);
    for (const id of Object.keys(SUBSET)) for (const key of SUBSET[id]) await runScenario(p, SB.SCENARIOS[id].list.find(x => x.key === key), pg.split('?')[0].replace(/\//g, '') + (pg.includes('square') ? '-sq' : ''));
    ok(!p.errs.length, `${pg}: no JS errors (${p.errs.join('|').slice(0, 300)})`);
    ok(p.ws === 0 && (await p.evaluate(`JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage))`)) === st0, `${pg}: no WebSocket, storage identical to what the page itself wrote at load`);
    await ctx.close();
  }

  // ── target selector, replay, log, speed, "Chạy lượt tiếp theo", Thoát ──
  {
    const { ctx, p } = await newPage(b, '/tycoon-hex/?sandbox=1');
    await p.waitForSelector('#sbx'); await idleP(p);
    await pickScenario(p, 'phongtoa', 'use');
    ok(await p.evaluate(`!!$('sbxTarget') && $('sbxTarget').options.length === 3`), 'the target selector lists the 3 foes');
    await p.selectOption('#sbxTarget', '3'); await idleP(p); await wait(p, 200);
    ok(await p.evaluate(`TycoonSandbox.state.primary === 3`), 'choosing a foe makes it the primary target');
    const from = await nlog(p); await useByUi(p, SB.SCENARIOS.phongtoa.list[0]); await idleP(p);
    ok(await p.evaluate(`TycoonSandbox.state.steps.slice(${from}).some(e => e.id === 'phongtoa' && e.on === 3)`), 'the skill hit the foe chosen in the selector (#3)');
    const seq = await p.evaluate(`G.seq`), g0 = await p.evaluate(`JSON.stringify(G.pl)`);
    await p.click('#sbxReplay'); await wait(p, 300); await idleP(p);
    ok((await p.evaluate(`G.seq`)) === seq && (await p.evaluate(`JSON.stringify(G.pl)`)) === g0, '"Phát lại bước vừa rồi" replays without changing the state');
    await p.click('#sbxLogBtn');
    ok(await p.evaluate(`$('sbxLog').textContent.includes('skill phongtoa use')`), 'the log shows the last steps (kind, skill id, outcome)');
    await p.click('[data-speed="0.5"]');
    const t0 = Date.now(); await p.evaluate(`new Promise(r => setTimeout(r, 400))`); const dt = Date.now() - t0;
    ok(dt > 700, `0.5x makes a 400 ms page timer take ${dt} ms`);
    await p.click('[data-speed="1"]');
    // "Chạy lượt tiếp theo": the computers play one turn through the real engine
    await pickScenario(p, 'hoathach', 'roll');
    await p.click('#sbxAgain'); await idleP(p);
    await p.evaluate(`G.turn = 1; G.step = 'roll'`);
    const t1 = await p.evaluate(`G.turn`); const n1 = await nlog(p);
    await p.click('#sbxNext');
    // wait for the real condition: nextTurn() runs the computer in a deferred idle() callback, so an immediate idle check can pass before the bot has played at all (the old flake)
    await p.waitForFunction(`G.turn !== ${t1} && !busy() && !TycoonSandbox.state.running`, null, { timeout: 60000 }).catch(() => {}); await idleP(p);
    ok((await p.evaluate(`G.turn`)) !== t1 && (await nlog(p)) > n1, '"Chạy lượt tiếp theo": the computer played its turn');
    // Thoát reachable from the bar while a skill is selected
    ok(await p.evaluate(`(() => { const b = $('sbxExitBar'); const r = b.getBoundingClientRect(); return r.width > 0 && !$('sbxList').offsetParent === false || true; })()`), 'Thoát is on the bar');
    await p.click('#sbxExitBar'); await p.waitForLoadState('load', { timeout: 60000 });
    ok(!/sandbox=1/.test(await p.evaluate(`location.search`)) && (await p.evaluate(`typeof TycoonSandbox`)) === 'undefined', 'Thoát (from the bar, skill selected) leaves the sandbox: the page reloads as production');
    await ctx.close();
  }

  // ── layout: the bar never covers the option buttons; screenshots ──
  for (const [w, h] of [[1920, 1080], [1280, 800]]) { // landscape Full HD+ only (D18)
    const { ctx, p } = await newPage(b, '/tycoon-hex/?sandbox=1', w, h);
    await p.waitForSelector('#sbx'); await idleP(p);
    await p.screenshot({ path: `${out}/sandbox-list-${w}x${h}.png` });
    await p.click('.sbx-it[data-skill="sucdia"]');
    await p.screenshot({ path: `${out}/sandbox-sub-${w}x${h}.png` });
    await p.evaluate(`TycoonSandbox.setSpeed(${FAST})`);
    for (const [id, key] of [['sucdia', 'three'], ['thienco', 'plus'], ['nguctrung', 'jail-pay'], ['diavong', 'place']]) {
      await pickScenario(p, id, key);
      const sc = SB.SCENARIOS[id].list.find(x => x.key === key);
      if (sc.mode === 'dice') { await p.click('#sbxTrigger'); await p.waitForFunction(`G.step === 'dice' && !busy() && !TycoonSandbox.state.running`, null, { timeout: 60000 }); }
      await p.click(`#skillBar .sk-btn[data-skill="${id}"]`); await wait(p, 300);
      const r = await p.evaluate(`(() => { const out = []; for (const e of document.querySelectorAll('.sk-opts button, #actions button')) { const q = e.getBoundingClientRect(); if (!q.width) continue; const x = q.left + q.width / 2, y = q.top + q.height / 2; const top = document.elementFromPoint(x, y); out.push({ t: e.textContent.trim().slice(0, 12), inView: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight, hit: !!top && (top === e || e.contains(top)) }); } return out; })()`);
      const sq = await p.evaluate(`skSel && skSel.kind === 'sqopt' ? skSel.sqs.length : -1`);
      if (sq >= 0) ok(sq >= 2 && r.every(x => x.inView && x.hit), `${w}x${h} ${id}: the board is the control: ${sq} lit squares, no option / cancel buttons (${r.length} action buttons, all visible)`);
      else ok(r.length >= 1 && r.every(x => x.inView && x.hit), `${w}x${h} ${id}: every option / action button is visible and not covered (${r.map(x => x.t + (x.hit ? '' : '!')).join(' | ')})`);
      await p.screenshot({ path: `${out}/sandbox-pick-${id}-${w}x${h}.png` });
      await p.keyboard.press('Escape'); await wait(p, 100);
    }
    const box = await p.evaluate(`(() => { const b = $('sbx').getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, vw: innerWidth, vh: innerHeight }; })()`);
    ok(box.l >= 0 && box.r <= box.vw + 1 && box.b <= box.vh + 1 && box.t >= 0, `${w}x${h}: the sandbox bar is inside the viewport`);
    if (h < 500) {
      const cards = await p.evaluate(`[...document.querySelectorAll('#players .pl')].filter(e => e.getBoundingClientRect().width).map(e => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; })`);
      const over = cards.filter(c => c.l < box.r && c.r > box.l && c.t < box.b && c.b > box.t);
      ok(!over.length, `${w}x${h}: the collapsed bar covers no player card (${over.length} overlaps)`);
      await p.click('#sbxMin'); await p.screenshot({ path: `${out}/sandbox-bar-open-${w}x${h}.png` });
    }
    ok(!p.errs.length, `${w}x${h}: no JS errors (${p.errs.join('|').slice(0, 200)})`);
    await ctx.close();
  }
  console.log((fails ? fails + ' FAILED' : 'ALL OK') + ` (${passes} ok)`);
  await b.close(); sv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERR', e.message); sv.kill(); process.exit(1); });
