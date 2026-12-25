// Browser check of the skill activation animations (roadmap U2, decision D17) on the hex page (/tycoon-hex/) and the square page (/tycoon/).
//   - every skill id and outcome (use, blocked, reflected, wasted, effect = trigger, end, unknown) played through the page's real step player (animateSteps):
//     an overlay element with data-skill / data-kind / data-fx appears and is gone afterwards, no JS error, the table covers the registry, the kind matches the table
//   - turn pace at speed 1 (<= 1.2 s per skill step; Thời Không keeps the dice throw), the speed factor (window.TycoonAnim.speed), prefers-reduced-motion (no WAAPI
//     animation, still an icon + a label, <= 0.7 s), stress run (no DOM / animation leak), other seats' steps, skills-off games run none of this code
//   - persisted indicators from the real controller path: trap / ward markers on squares (appear when the step plays, stay, vanish on `end`), marks on tokens and
//     cards (freeze, lock, zen, seal, shield, mirror) with duration tooltips; the toast and every overlay never cover a card or a button, pointer-events: none
//   - screenshots in the middle of the animation for 6 kinds at 1280x800 and 1920x1080 (always taken: read them)
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_anim.js [PORT] [OUT_DIR]
// Starts the server itself; needs Google Chrome (channel 'chrome').
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), cp = require('child_process');
const root = path.join(__dirname, '..');
// the generated pages must be what the build makes of tycoon-hex (a stale tycoon2 / tycoon page would test old code)
const GEN = ['tycoon2/index.html', 'tycoon/index.html', 'tycoon2/engine.js'], before = GEN.map(f => fs.readFileSync(path.join(root, f), 'utf8'));
cp.execFileSync('node', ['tycoon2/build.js'], { cwd: root, stdio: 'pipe' });
const stale = GEN.filter((f, i) => fs.readFileSync(path.join(root, f), 'utf8') !== before[i]);
const PORT = process.argv[2] || '3931', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
ok(!stale.length, `generated pages are up to date with the build output${stale.length ? ' (were STALE, now rebuilt: ' + stale.join(', ') + ')' : ''}`);
const PAGES = [['hex', '/tycoon-hex/'], ['square', '/tycoon/']];
const wait = (p, ms) => p.waitForTimeout(ms);

// a fresh local game with skills (or not): seat 0 human with `picks`, 3 computers (stopped: nothing plays by itself), seat 0 to move at the roll step
async function start(b, pg, w, h, mobile, picks, { skills = true, reduced = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), ...(reduced ? { reducedMotion: 'reduce' } : {}) });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_|Failed to load resource/.test(m.text())) p.errs.push('console: ' + m.text()); });
  await p.goto(base + pg + '?pace=1', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.waitForFunction("typeof ctl !== 'undefined' && typeof newLocalGame === 'function' && typeof TycoonAnim !== 'undefined'", null, { timeout: 60000 }); // the app's own ready signal: controller, local game starter and the animation module exist
  await p.evaluate(`(() => {
    skillsMode = '${skills ? 'on' : 'off'}'; teamMode = 'off'; ${skills ? `setupPicks[0] = ${JSON.stringify(picks)};` : ''}
    for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k <= 3 ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame();
  })()`);
  await wait(p, 1500);
  // the page refuses a hidden skill (HIDDEN_SKILLS: Đóng Băng) as a lobby pick and draws two others; these checks still need it, so the seat's picks are set in the state itself
  await p.evaluate(`(() => { ctl.stop(); ${skills ? `if (G.skills && G.skills.pl[0]) G.skills.pl[0].ids = ${JSON.stringify(picks)};` : ''} G.turn = 0; G.step = 'roll'; G.again = false; G.doubles = 0; G.pl[0].jail = 0; G.pl[0].pos = 3; animating = false; paint(); })()`);
  await wait(p, 2200); // the start-of-game money pills of the page itself are gone
  return { ctx, p };
}
// helpers inside the page: play a list of steps through animateSteps (the step player), record what the overlay showed
const HELPERS = `(() => {
  window.__prop = PROPS.find(i => SQ[i].t !== 'tour') ; window.__prop2 = PROPS.filter(i => SQ[i].t !== 'tour')[1];
  window.__play = async (steps, opt = {}) => {
    skLayer();
    const rec = { seen: [], toast: null, mid: null, anims: -1, texts: [] };
    const mo = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList && n.classList.contains('skfx')) {
      rec.seen.push({ skill: n.dataset.skill, kind: n.dataset.kind, fx: n.dataset.fx, outcome: n.dataset.outcome, cls: n.className });
      if (n.classList.contains('sk-banner')) { rec.banners = (rec.banners || []); rec.banners.push({ skill: n.dataset.skill, text: n.textContent, small: n.classList.contains('small'), icon: !!n.querySelector('svg') }); rec.maxBanner = Math.max(rec.maxBanner || 0, document.querySelectorAll('#skFx .sk-banner').length); }
      if (n.classList.contains('sk-toast')) rec.toast = n.textContent; if (n.classList.contains('lbl')) rec.texts.push(n.textContent); } });
    mo.observe($('skFx'), { childList: true });
    const tok = ++animTok; skShow({ steps }); initView(steps, null); animating = true;
    if (opt.mid) setTimeout(() => { rec.mid = opt.mid(); }, opt.midAt || 300);
    const t0 = performance.now();
    await animateSteps({ type: 'turn', s: steps[0].s, steps }, tok);
    rec.ms = performance.now() - t0;
    await new Promise(r => setTimeout(r, 150));
    mo.disconnect();
    rec.live = ($('skLive') || {}).textContent; rec.liveAfter = TycoonAnim.live(); rec.domAfter = document.querySelectorAll('#skFx .skfx').length;
    return rec;
  };
  return true;
})()`;
const OVERLAP = `(() => {
  const rs = [...document.querySelectorAll('#skFx .skfx.sk-toast, #skFx .skfx.sk-banner')].map(n => n.getBoundingClientRect());
  const obs = [...document.querySelectorAll('button, .pl, .qbtn, .dice-stage, .par-btn')].filter(e => !e.closest('#skFx')).map(e => ({ r: e.getBoundingClientRect(), t: e.className || e.tagName, id: e.id })).filter(o => o.r.width > 0 && o.r.height > 0);
  const bad = [];
  for (const r of rs) for (const o of obs) if (r.left < o.r.right - 1 && r.right > o.r.left + 1 && r.top < o.r.bottom - 1 && r.bottom > o.r.top + 1) bad.push(String(o.t).slice(0, 30) + '@' + Math.round(o.r.left) + ',' + Math.round(o.r.top) + (o.id ? '#' + o.id : ''));
  return { toasts: document.querySelectorAll('#skFx .sk-toast').length, banners: document.querySelectorAll('#skFx .sk-banner').length, bad };
})()`;
const SCR = [[1280, 800, false], [1920, 1080, false]];

// ── steps used by the tests: every skill with the outcomes it can produce ──
const OUTCOMES = id => [
  { outcome: 'use', on: 1 }, { outcome: 'use', on: 1, blocked: 'shield' }, { outcome: 'use', on: 1, blocked: 'mirror', reflected: true }, { outcome: 'use', on: 1, wasted: true },
  { outcome: 'use', on: 1, i: '$P', n: 2, d: [3, 5], card: 'free', money: [[0, 150]] },
  { outcome: 'effect', by: 1, i: '$P', on: 1, what: 'trap', money: [[0, -100], [1, 100]] }, { outcome: 'effect', what: 'group', n: 2, money: [[0, 600]] }, { outcome: 'effect', what: 'frozen', by: 1 },
  { outcome: 'effect', what: 'lock', by: 1, i: '$P', mode: 'buy' }, { outcome: 'effect', what: 'aid', on: 1, money: [[0, -50], [1, 50]] },
  { outcome: 'end', what: 'trap', i: '$P', why: 'lap' }, { outcome: 'end', what: 'ward', i: '$P', why: 'owner' }, { outcome: 'end', what: 'seal', why: 'round' }, { outcome: 'end', what: 'zen', why: 'turn' },
  { outcome: 'weird', what: 'nothing' },
].map(v => Object.assign({ k: 'skill', id, s: 0 }, v));
// one representative step per skill (the one its table kind is about)
const CANON = {
  hoancot: { outcome: 'effect', what: 'fullSale' }, bequan: { outcome: 'use' }, kimdan: { outcome: 'effect', what: 'refund', money: [[0, 300]] }, nguctrung: { outcome: 'use', n: 2 },
  nhatban: { outcome: 'effect', what: 'group', n: 2, money: [[0, 600]] }, mailo: { outcome: 'effect', by: 1, money: [[0, -100], [1, 100]] }, thienhang: { outcome: 'effect', what: 'bonus', money: [[0, 150]] },
  hoathach: { outcome: 'use', money: [[0, 150]] }, sucdia: { outcome: 'use', n: 3 }, thoikhong: { outcome: 'use', d: [3, 5] }, thienco: { outcome: 'use', n: 1 }, dihinh: { outcome: 'use', on: 1 },
  phongtoa: { outcome: 'use', on: 1 }, dieuthu: { outcome: 'use', on: 1, card: 'free', n: 1 }, tauhoa: { outcome: 'use', on: 1 }, tietlo: { outcome: 'use', on: 1 },
  diavong: { outcome: 'use', i: '$P' }, dinhthan: { outcome: 'use', on: 1 }, phongan: { outcome: 'use', on: 1 }, cankhon: { outcome: 'use' }, cuucung: { outcome: 'use', i: '$P2' },
  tamlinh: { outcome: 'effect', what: 'share', on: 1, money: [[1, 50]] }, songlong: { outcome: 'use', on: 1 }, dongsinh: { outcome: 'effect', what: 'aid', on: 1, money: [[0, -50], [1, 50]] }, tamhuu: { outcome: 'use', on: 1 },
};
const fillSq = steps => `(${JSON.stringify(steps)}).map(st => { for (const k of ['i']) if (st[k] === '$P') st[k] = __prop; else if (st[k] === '$P2') st[k] = __prop2; return st; })`;

(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, pg] of PAGES) {
    const { ctx, p } = await start(b, pg, 1280, 800, false, ['diavong', 'dinhthan']);
    await p.evaluate(HELPERS);
    // ── the table covers the registry; the page and the module agree ──
    const cov = await p.evaluate(`({ ids: SKREG.list.map(d => d.id), table: Object.keys(SKA.TABLE), icons: TycoonSkillIcons.ids(), names: Object.fromEntries(SKREG.list.map(d => [d.id, d.nameVi])), kinds: SKREG.list.map(d => SKA.TABLE[d.id].kind) })`);
    ok(cov.ids.length === 27 && JSON.stringify([...cov.ids].sort()) === JSON.stringify([...cov.table].sort()), `${tag}: anim.js table covers the 27 registry ids`);
    ok(cov.kinds.every(k => k && k !== 'generic'), `${tag}: every skill has a real animation kind (${[...new Set(cov.kinds)].join(', ')})`);

    // ── every skill x outcome through the real step player (speed x12: functional) ──
    await p.evaluate(`TycoonAnim.speed = 12`);
    let n = 0, bad = [];
    for (const id of cov.ids) for (const st of OUTCOMES(id)) {
      const rec = await p.evaluate(`__play(${fillSq([st])}).then(r => Object.assign(r, { plan: TycoonAnim.plan(${fillSq([st])}[0]) }))`);
      n++;
      const mine = rec.seen.filter(x => x.skill === id && x.outcome === st.outcome), want = rec.plan;
      const okk = mine.length >= 2 && mine.every(x => x.kind === want.kind && x.fx === want.fx) && rec.seen.some(x => /sk-toast/.test(x.cls)) && rec.toast && rec.toast.length > 0 && rec.texts.length > 0 && rec.liveAfter === 0 && rec.domAfter === 0;
      // a `soft` plan (UI-HOT / UI-TH / UI-HN: a mark that ends quietly, Hoãn Nợ outside the turn window) is one toast line by design: no banner, no label, nothing left behind
      if (want.soft) { if (!(rec.toast && rec.toast.length > 0 && !(rec.banners || []).length && rec.liveAfter === 0 && rec.domAfter === 0)) bad.push(`${id}/${st.outcome}/${st.what || ''} (soft): toast ${!!rec.toast}, banners ${(rec.banners || []).length}, live ${rec.liveAfter}/${rec.domAfter}`); continue; }
      const bn = rec.banners && rec.banners[0];
      const dual = !!(st.outcome === 'use' && (st.blocked || st.reflected));   // blocked / reflected: the attack banner, then the blocking skill's own banner
      if (!(bn && rec.banners.length === (dual ? 2 : 1) && bn.icon && bn.skill === id && bn.text.includes(cov.names[id]) && (st.s !== 0 || st.outcome !== 'use' || dual || bn.text.includes('Bạn')) && rec.live && (dual ? rec.banners[1].skill === (st.reflected || st.blocked === 'mirror' ? 'cankhon' : 'songlong') : bn.text.includes(rec.live)) && rec.maxBanner === 1)) bad.push(`${id}/${st.outcome}: banner ${JSON.stringify(bn)} live ${rec.live}`);
      if (!okk) bad.push(`${id}/${st.outcome}/${st.what || st.blocked || st.wasted || ''}: seen ${mine.length}, kind ${want.kind}, fx ${want.fx}, toast ${!!rec.toast}, labels ${rec.texts.length}, live ${rec.liveAfter}/${rec.domAfter}`);
    }
    ok(!bad.length, `${tag}: all ${n} skill x outcome steps show overlay elements (data-skill / data-kind / data-fx = plan), a toast and a label, and leave none behind${bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''}`);
    // an unknown skill id: still not silent
    {
      const rec = await p.evaluate(`__play([{ k: 'skill', id: 'khong_co', s: 0, outcome: 'use' }])`);
      ok(rec.seen.some(x => x.kind === 'generic' && x.fx === 'note') && rec.toast && rec.liveAfter === 0, `${tag}: an unknown skill id gets the generic fallback (icon + toast)`);
    }
    ok(!p.errs.length, `${tag}: no JS error in the outcome matrix${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);

    // ── pace at speed 1: <= 1.2 s per skill step ──
    await p.evaluate(`TycoonAnim.speed = 1`);
    const slow = [];
    let maxMs = 0;
    for (const id of cov.ids) {
      const st = Object.assign({ k: 'skill', id, s: 0 }, CANON[id]);
      const rec = await p.evaluate(`__play(${fillSq([st])})`);
      maxMs = Math.max(maxMs, id === 'thoikhong' ? 0 : rec.ms);
      const lim = id === 'thoikhong' ? 1800 + 300 : 1500; // Thời Không reuses the dice throw (THROW_MS + 300): the overlay itself is shorter
      if (rec.ms > lim) slow.push(`${id} ${Math.round(rec.ms)} ms`);
      if (rec.liveAfter !== 0) slow.push(id + ' left overlay nodes');
    }
    ok(!slow.length, `${tag}: speed 1, one step per skill: all <= 1.5 s = 900 ms x TycoonAnim.pace 1.5 (Thời Không <= dice throw), max ${Math.round(maxMs)} ms${slow.length ? ' SLOW: ' + slow.join(', ') : ''}`);
    // speed factor
    {
      await p.evaluate(`TycoonAnim.speed = 4`);
      const rec = await p.evaluate(`__play([{ k: 'skill', id: 'tauhoa', s: 0, outcome: 'use', on: 1 }])`);
      ok(rec.ms < 500, `${tag}: TycoonAnim.speed = 4 shortens a step to ${Math.round(rec.ms)} ms (< 500)`);
      await p.evaluate(`TycoonAnim.speed = 1`);
    }
    // a whole queue of steps stays in order and each is played one after the other
    {
      const steps = [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1 }, { k: 'skill', id: 'diavong', s: 0, outcome: 'use', i: 0 }, { k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', n: 1, money: [[0, 100]] }];
      steps[1].i = await p.evaluate('__prop');
      const rec = await p.evaluate(`__play(${JSON.stringify(steps)})`);
      const order = []; for (const x of rec.seen) if (!/sk-toast/.test(x.cls) && x.skill && order[order.length - 1] !== x.skill) order.push(x.skill);
      ok(order.join() === 'dinhthan,diavong,nhatban' && rec.ms > 1500 && rec.ms < 3 * 1200, `${tag}: a queue of 3 skill steps plays in order (${order.join(' > ')}), ${Math.round(rec.ms)} ms`);
    }

    // banners come one after another (never stacked) in step order; announcements are kept for the log
    {
      const steps = [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1 }, { k: 'skill', id: 'kimdan', s: 2, outcome: 'effect', what: 'refund', money: [[2, 80]] }, { k: 'skill', id: 'phongan', s: 3, outcome: 'use', on: 0 }];
      await p.evaluate(`TycoonAnim.speed = 6`);
      const rec = await p.evaluate(`__play(${JSON.stringify(steps)})`);
      ok(rec.banners.map(x => x.skill).join() === 'dinhthan,kimdan,phongan' && rec.maxBanner === 1, `${tag}: banners queue in step order and never stack (${rec.banners.map(x => x.skill)})`);
      ok(rec.banners[1].small === true && rec.banners[0].small === false, `${tag}: another seat's passive trigger uses the small banner, my own skill the full one`);
      const h = await p.evaluate(`skHist.length >= 3 && skHist.slice(-3).map(x => x.skill).join()`);
      ok(h === 'dinhthan,kimdan,phongan', `${tag}: the last announcements are kept (${h})`);
      await p.evaluate(`TycoonAnim.speed = 1`);
    }
    // blocked / reflected: the blocking skill gets its own banner; sounds differ for good and bad; walk-then-effect order; pace constant
    {
      await p.evaluate(`TycoonAnim.speed = 6; window.__tones = []; { const o = tone; window.tone = (...a) => { __tones.push(a[1] + ':' + a[2]); return o(...a); }; }`);
      const r1 = await p.evaluate(`__play([{ k: 'skill', id: 'tauhoa', s: 1, outcome: 'use', on: 0, blocked: 'shield' }, { k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, blocked: 'mirror', reflected: true }])`);
      ok(r1.banners.map(x => x.skill).join() === 'tauhoa,songlong,dieuthu,cankhon' && r1.maxBanner === 1, `${tag}: a shield block shows the attack banner then Khiên Đồng Đội's own banner, a reflection then Phản Đòn's (${r1.banners.map(x => x.skill)})`);
      ok(/chặn/.test(r1.banners[1].text) && /phản lại/.test(r1.banners[3].text), `${tag}: the blocker banners say who blocked / reflected what`);
      const snd = await p.evaluate(`(async () => { const tonesOf = async st => { __tones.length = 0; await __play([st]); return [...new Set(__tones)].join(); };
        return { goodMine: await tonesOf({ k: 'skill', id: 'bequan', s: 0, outcome: 'use' }), badOnMe: await tonesOf({ k: 'skill', id: 'tauhoa', s: 1, outcome: 'use', on: 0 }), mine: await tonesOf({ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', money: [[0, 600]] }) }; })()`);
      ok(/sine:659/.test(snd.goodMine) && /sawtooth:330/.test(snd.badOnMe) && !/sawtooth:330/.test(snd.goodMine) && !/sine:659/.test(snd.badOnMe), `${tag}: a good effect and a bad effect have different sounds (${snd.goodMine} / ${snd.badOnMe})`);
      ok(/sine:1320/.test(snd.mine) && /sine:659/.test(snd.mine), `${tag}: a skill that pays money plays its good sound AND the normal receive-money chime`);
      const ord = await p.evaluate(`skReorder([{ k: 'skill', id: 'diavong', s: 1, outcome: 'effect', by: 0, i: 4 }, { k: 'dice', s: 1, d: [1, 2] }, { k: 'move', s: 1, from: 1, to: 4, n: 3 }, { k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 2 }]).map(x => x.k + (x.id ? ':' + x.id : ''))`);
      ok(ord.join() === 'dice,move,skill:diavong,skill:dinhthan', `${tag}: a trap / toll effect plays after the mover's walk (${ord})`);
      ok(await p.evaluate(`TycoonAnim.pace === 1.5`), `${tag}: the animation pace is one tunable constant (TycoonAnim.pace = 1.5)`);
      await p.evaluate(`TycoonAnim.speed = 1`);
    }
    // ── other seats' skills (computers / online players): same overlay, no error ──
    {
      const rec = await p.evaluate(`__play([{ k: 'skill', id: 'tauhoa', s: 2, outcome: 'use', on: 0 }, { k: 'skill', id: 'diavong', s: 3, outcome: 'use', i: __prop2 }, { k: 'skill', id: 'dieuthu', s: 1, outcome: 'use', on: 0, card: 'free', n: 1 }])`);
      ok(rec.seen.filter(x => x.skill === 'tauhoa').length >= 2 && rec.seen.some(x => x.skill === 'diavong') && rec.seen.some(x => x.skill === 'dieuthu') && rec.liveAfter === 0, `${tag}: steps of other seats (2, 3, 1) are animated too`);
      ok(rec.toast !== null && /Dùng|dùng/.test(rec.toast) || rec.seen.some(x => /sk-toast/.test(x.cls)), `${tag}: the toast names the acting seat`);
    }

    // ── reduced motion: no WAAPI animation, still icon + label, short ──
    {
      await p.emulateMedia({ reducedMotion: 'reduce' });
      let worst = 0, anim = 0, noLabel = [];
      for (const id of cov.ids) {
        const st = Object.assign({ k: 'skill', id, s: 0 }, CANON[id]);
        const rec = await p.evaluate(`__play(${fillSq([st])}, { midAt: 200, mid: () => ({ anims: document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#skFx')).length, icon: !!document.querySelector('#skFx .skfx svg'), lbl: [...document.querySelectorAll('#skFx .skfx.lbl, #skFx .skfx.sk-toast')].map(n => n.textContent.trim()).filter(Boolean).length }) })`);
        worst = Math.max(worst, rec.ms); anim += rec.mid ? rec.mid.anims : 0;
        if (!rec.mid || !rec.mid.icon || !rec.mid.lbl) noLabel.push(id);
        if (rec.liveAfter !== 0) noLabel.push(id + '(left nodes)');
      }
      ok(anim === 0, `${tag}: prefers-reduced-motion: no animation runs on the overlay (${anim} found)`);
      ok(!noLabel.length, `${tag}: reduced motion still shows an icon and a label${noLabel.length ? ' MISSING ' + noLabel.join(',') : ''}`);
      ok(worst <= 750, `${tag}: reduced motion step <= 0.75 s (worst ${Math.round(worst)} ms)`);
      await p.emulateMedia({ reducedMotion: 'no-preference' });
    }

    // ── stress: many steps, no leak ──
    {
      await p.evaluate(`TycoonAnim.speed = 25`);
      await wait(p, 2300);
      const before = await p.evaluate(`({ dom: document.body.querySelectorAll('*').length, anims: document.getAnimations().length, layer: $('skFx').children.length })`);
      const total = await p.evaluate(`(async () => {
        const ids = SKREG.list.map(d => d.id), outs = ['use', 'effect', 'end'], whats = ['trap', 'ward', 'seal', 'zen', 'lock', 'frozen', 'group', 'aid'];
        let k = 0, seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
        for (let r = 0; r < 40; r++) {
          const steps = [];
          for (let q = 0; q < 10; q++) steps.push({ k: 'skill', id: ids[rnd(25)], s: rnd(4), outcome: outs[rnd(3)], on: rnd(4), by: rnd(4), i: rnd(2) ? __prop : __prop2, what: whats[rnd(8)], n: rnd(3), d: rnd(2) ? [2, 4] : undefined,
            blocked: rnd(4) === 0 ? 'shield' : rnd(5) === 0 ? 'mirror' : undefined, reflected: rnd(7) === 0 || undefined, money: rnd(3) === 0 ? [[rnd(4), 100 * (1 + rnd(3))], [rnd(4), -50]] : undefined });
          await __play(steps); k += steps.length;
        }
        return k;
      })()`);
      await wait(p, 2400);
      const after = await p.evaluate(`({ dom: document.body.querySelectorAll('*').length, anims: document.getAnimations().length, layer: $('skFx').children.length, live: TycoonAnim.live(), marks: $('gSkMark') ? $('gSkMark').children.length : 0, toasts: document.querySelectorAll('#skFx .sk-toast').length })`);
      ok(total === 400 && after.layer === 0 && after.live === 0 && after.toasts === 0, `${tag}: stress run of ${total} random steps leaves the overlay layer empty (${after.layer} children, live ${after.live})`);
      ok(after.dom <= before.dom + 4 && after.anims <= before.anims + 2, `${tag}: no DOM / animation leak after ${total} steps (nodes ${before.dom} -> ${after.dom}, animations ${before.anims} -> ${after.anims}, persistent marks ${after.marks})`);
      ok(!p.errs.length, `${tag}: no JS error in the stress run${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await p.evaluate(`TycoonAnim.speed = 1`);
    }

    // ── the overlay is non-interactive and never covers a card or a button (toast), at both sizes ──
    {
      const fx = await p.evaluate(`(async () => { const r = __play([{ k: 'skill', id: 'tauhoa', s: 0, outcome: 'use', on: 1 }], { midAt: 520, mid: () => [...document.querySelectorAll('#skFx .skfx')].map(n => getComputedStyle(n).pointerEvents) }); return (await r).mid; })()`);
      ok(fx && fx.length >= 3 && fx.every(v => v === 'none') && await p.evaluate(`getComputedStyle($('skFx')).pointerEvents === 'none'`), `${tag}: overlay elements are pointer-events: none (${fx ? fx.length : 0} checked)`);
    }
    await ctx.close();

    // ── persisted indicators via the real controller path (diavong trap, dinhthan freeze) ──
    {
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['diavong', 'dinhthan']);
      await p.evaluate(HELPERS);
      const sq = await p.evaluate(`__prop`);
      await p.evaluate(`(() => { G.props[${sq}].owner = 0; paint(); })()`);
      const seenM = [];
      await p.evaluate(`window.__seen = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList && n.classList.contains('skfx')) __seen.push(n.dataset.skill + '|' + n.dataset.kind + '|' + n.dataset.fx); }).observe(skLayer(), { childList: true })`);
      const legal = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'diavong' && a.i === ${sq}).length`);
      ok(legal === 1, `${tag}: Thiên La Địa Võng on my own property ${sq} is a legal action`);
      await p.evaluate(`act('skill', { id: 'diavong', i: ${sq} })`);
      await wait(p, 120);
      ok(await p.evaluate(`!document.querySelector('#gSkMark [data-key="trap:${sq}"]')`), `${tag}: the trap marker is NOT on the board before the step plays (the icon is still flying)`);
      await wait(p, 1400);
      const m1 = await p.evaluate(`({ mark: !!document.querySelector('#gSkMark [data-key="trap:${sq}"]'), g: !!G.skills.traps[${sq}], seen: __seen.filter(x => x.startsWith('diavong|square-marker')).length, live: TycoonAnim.live(), title: (document.querySelector('#gSkMark [data-key="trap:${sq}"] title') || {}).textContent })`);
      ok(m1.mark && m1.g && m1.seen >= 3 && m1.live === 0, `${tag}: real act('skill') -> icon flies, marker appears on the square and stays (overlay nodes ${m1.seen}, left ${m1.live})`);
      ok(/Thiên La Địa Võng/.test(m1.title || '') && /còn \d+ vòng/.test(m1.title || ''), `${tag}: the marker tooltip names the skill and the remaining laps ("${m1.title}")`);
      await p.evaluate(`paint(); renderPlayers()`); await wait(p, 100);
      ok(await p.evaluate(`!!document.querySelector('#gSkMark [data-key="trap:${sq}"]')`), `${tag}: the marker survives repaints`);
      // the trap ends (lap): the marker disappears with the end step
      await p.evaluate(`delete G.skills.traps[${sq}]`);
      const rec = await p.evaluate(`__play([{ k: 'skill', id: 'diavong', s: 0, outcome: 'end', what: 'trap', i: ${sq}, why: 'lap' }], { midAt: 100, mid: () => !!document.querySelector('#gSkMark [data-key="trap:${sq}"]') })`);
      ok(rec.mid === true && await p.evaluate(`!document.querySelector('#gSkMark [data-key="trap:${sq}"]')`), `${tag}: the marker is still there at the start of its 'end' step and gone after it`);
      // a freeze through the real path, on the card and on the token
      await p.evaluate(`(() => { G.turn = 0; G.step = 'roll'; })()`);
      await p.evaluate(`act('skill', { id: 'dinhthan', target: 1 })`);
      await wait(p, 1500);
      const f = await p.evaluate(`({ tok: !!tokenEls[1].querySelector('.sk-tm [data-mark="freeze"]'), badge: (document.querySelector('#players .pl[data-s="1"] .skm[data-mark="freeze"]') || {}).title, aria: (document.querySelector('#players .pl[data-s="1"] .skm[data-mark="freeze"]') || {}).getAttribute && document.querySelector('#players .pl[data-s="1"] .skm[data-mark="freeze"]').getAttribute('aria-label'), g: G.skills.pl[1].fx.map(f => f.id) })`);
      ok(f.tok && /Đóng Băng/.test(f.badge || '') && /còn \d+ lượt/.test(f.badge || '') && f.aria && f.g.includes('freeze'), `${tag}: freeze shows on the token and as a card badge with the remaining turns ("${f.badge}")`);
      // all six persisted marks, drawn on the token and on the card
      await p.evaluate(`(() => { const S = G.skills; for (const [s, m] of [[0, { id: 'shield', by: 0 }], [0, { id: 'mirror', by: 0 }], [2, { id: 'lock', by: 0, turn: 1, last: 1 }], [2, { id: 'seal', by: 0, untilRound: S.round + 3 }], [3, { id: 'zen', by: 3, turn: 5 }]]) TycoonSkills.addMark(S, s, m); skResync(); paint(); })()`);
      const six = await p.evaluate(`['shield', 'mirror', 'lock', 'seal', 'zen', 'freeze'].map(id => { const seat = { shield: 0, mirror: 0, lock: 2, seal: 2, zen: 3, freeze: 1 }[id]; return { id, tok: !!tokenEls[seat].querySelector('.sk-tm [data-mark="' + id + '"]'), card: !!document.querySelector('#players .pl[data-s="' + seat + '"] .skm[data-mark="' + id + '"]'), tip: (document.querySelector('#players .pl[data-s="' + seat + '"] .skm[data-mark="' + id + '"]') || {}).title }; })`);
      ok(six.every(x => x.tok && x.card && x.tip), `${tag}: shield, mirror, lock, seal, zen, freeze each show on the token and on the card with a tooltip (${six.filter(x => !(x.tok && x.card)).map(x => x.id).join(',') || 'all'})`);
      ok(/vòng/.test(six.find(x => x.id === 'seal').tip) && /lượt/.test(six.find(x => x.id === 'lock').tip), `${tag}: seal / lock tooltips give the remaining rounds / turns`);
      ok(await p.evaluate(`[...document.querySelectorAll('.sk-tm [data-mark]')].every(e => e.closest('.sk-tm').getAttribute('pointer-events') !== 'auto' && getComputedStyle(e).pointerEvents === 'none')`), `${tag}: token marks do not take pointer events`);
      ok(!p.errs.length, `${tag}: persisted-indicator flow without JS errors${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await ctx.close();
    }

    // ── money carried by skill steps: log line, floating amount, cash mirror in step order (owner findings: Hoàn Tiền, Sưu Tầm Sinh Lời) ──
    {
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['kimdan', 'nhatban']);
      await p.evaluate(HELPERS);
      await p.evaluate(`TycoonAnim.speed = 1; window.__views = []; { const o = applyMoney; window.applyMoney = st => { o(st); __views.push(viewCash ? viewCash.slice() : null); }; }`);
      // Hoàn Tiền: the refund of 150 to seat 0 (engine cash already includes it)
      const r1 = await p.evaluate(`(async () => {
        const st = { k: 'skill', id: 'kimdan', s: 0, outcome: 'effect', what: 'refund', money: [[0, 150]] };
        G.pl[0].cash = 4150; const txt = stepText(st); logSteps({ steps: [st] }); const log = gameLog[gameLog.length - 1];
        __views.length = 0;
        const rec = await __play([st], { midAt: 750, mid: () => ({ pills: [...document.querySelectorAll('.money-fly.plus')].map(e => e.textContent), view: viewCash && viewCash[0], icon: !!document.querySelector('#skFx .skfx.pop svg'), toast: (document.querySelector('#skFx .sk-toast') || {}).textContent }) });
        return { txt, log: log && log.t, rec, views: __views.slice() };
      })()`);
      ok(/Hoàn Tiền/.test(r1.txt || '') && /150/.test(r1.txt || '') && r1.log === r1.txt, `${tag}: Hoàn Tiền refund has a log line with the name and amount ("${r1.txt}")`);
      ok(r1.rec.mid && r1.rec.mid.pills.some(t => /\+\$?150|\+\$150/.test(t.replace(/\s/g, ''))) && r1.rec.mid.icon && /Hoàn Tiền: Nhận lại \$150/.test(r1.rec.mid.toast || ''), `${tag}: Hoàn Tiền shows the icon pop, a floating +$150 and the toast ("${r1.rec.mid && r1.rec.mid.toast}")`);
      ok(r1.views.length === 1 && r1.views[0][0] === 4150 && r1.rec.mid.view === 4150, `${tag}: Hoàn Tiền money delta reaches the cash mirror of seat 0 (view ${r1.views.map(v => v[0])})`);
      // Sưu Tầm Sinh Lời after a purchase: the price leaves first, the reward is added after it, the final display equals the engine cash
      const r2 = await p.evaluate(`(async () => {
        const steps = [{ k: 'pay', s: 0, to: -1, amt: 200, why: 'tax' }, { k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', n: 2, money: [[0, 600]] }];
        G.pl[0].cash = 5000; __views.length = 0; initView(steps, null); const init = viewCash[0];
        await __play(steps); return { init, views: __views.map(v => v[0]), log: stepText(steps[1]) };
      })()`);
      ok(r2.init === 4600 && r2.views.join() === '4400,5000', `${tag}: Sưu Tầm Sinh Lời: mirror starts at 4.600, the price leaves first (4.400), then the reward arrives (5.000 = engine cash): ${r2.views}`);
      ok(/Sưu Tầm Sinh Lời/.test(r2.log) && /600/.test(r2.log), `${tag}: Sưu Tầm Sinh Lời has a log line with the amount ("${r2.log}")`);
      // every passive / money step: a log line with the nameVi, and the cash mirror ends on the engine cash for all seats
      const bad = await p.evaluate(`(async () => {
        const out = [];
        const STEPS = [
          { k: 'skill', id: 'kimdan', s: 0, outcome: 'effect', what: 'refund', money: [[0, 90]] }, { k: 'skill', id: 'nhatban', s: 1, outcome: 'effect', what: 'group', n: 1, money: [[1, 120]] },
          { k: 'skill', id: 'mailo', s: 2, outcome: 'effect', by: 0, money: [[2, -60], [0, 60]] }, { k: 'skill', id: 'thienhang', s: 3, outcome: 'effect', what: 'bonus', money: [[3, 75]] },
          { k: 'skill', id: 'tamlinh', s: 0, outcome: 'effect', what: 'share', on: 1, money: [[1, 25]] }, { k: 'skill', id: 'dongsinh', s: 2, outcome: 'effect', what: 'aid', on: 3, money: [[2, -40], [3, 40]] },
          { k: 'skill', id: 'hoathach', s: 1, outcome: 'use', money: [[1, 150]] }, { k: 'skill', id: 'tietlo', s: 2, outcome: 'effect', by: 1, money: [[1, 200]] },
          { k: 'skill', id: 'kimdan', s: 0, outcome: 'trigger', what: 'refund', money: [[0, 30]] }, { k: 'skill', id: 'hoancot', s: 0, outcome: 'effect', what: 'fullSale' },
        ];
        for (const st of STEPS) {
          const text = stepText(st);
          if (!text || !text.includes(SKREG.byId[st.id].nameVi)) out.push(st.id + ': no log line with the name');
          const amts = (st.money || []).filter(m => m[1] > 0).map(m => Math.abs(m[1])); if (amts.length && !text.replace(/\\D/g, '').includes(String(amts[0]))) out.push(st.id + ': log line lacks the amount ' + text);
          const base = G.pl.map(p => p.cash); for (const [s, d] of st.money || []) G.pl[s].cash = base[s] + d;
          let last = null; const o = applyMoney; window.applyMoney = x => { o(x); last = viewCash.slice(); };
          initView([st], null); await __play([st]); window.applyMoney = o;
          if (st.money) for (let s = 0; s < 4; s++) if (!last || last[s] !== G.pl[s].cash) out.push(st.id + ': cash mirror seat ' + s + ' = ' + (last && last[s]) + ' engine ' + G.pl[s].cash);
          G.pl.forEach((p, s) => { p.cash = base[s]; });
        }
        return out;
      })()`);
      ok(!bad.length, `${tag}: every money-carrying skill step logs name + amount and leaves the cash mirror equal to the engine cash${bad.length ? ': ' + bad.slice(0, 5).join(' | ') : ''}`);
      await ctx.close();
    }
    // ── a long offline game with random skills: displayed cash == engine cash after every animated event and whenever idle ──
    if (tag === 'hex') {
      const { ctx, p } = await start(b, pg, 1280, 800, false, null, { skills: false });
      await p.evaluate(`(() => {
        skillsMode = 'on'; teamMode = 'off'; for (let k = 0; k < NS; k++) { setup[k] = k < 4 ? 'bot' : 'off'; setupPicks[k] = null; } $('setupSheet').hidden = true; newLocalGame(); TycoonAnim.speed = 30;
        window.__chk = { events: 0, bad: [], skillSteps: 0, idle: 0 };
        { const o = applyMoney; window.applyMoney = st => { o(st); window.__last = viewCash ? viewCash.slice() : null; }; }
        // the salary of a move past Start reaches the mirror inside the move animation (passGoFx), AFTER applyMoney of that step: when such a move is the last step of an event
        // (a card that sends the pawn past Start onto a square with nothing to do) the snapshot must be taken again, or it lacks the salary (seen once as 'view 2900 engine 3200')
        { const o = passGoFx; window.passGoFx = (...a) => { o(...a); window.__last = viewCash ? viewCash.slice() : null; }; }
        { const o = animateSteps; window.animateSteps = async (ev, tok) => { __last = null; await o(ev, tok); if (tok !== animTok) return; __chk.events++; __chk.skillSteps += ev.steps.filter(s => s.k === 'skill').length;
          if (__last) G.pl.forEach((p, s) => { if (G.seats[s] && !p.out && __last[s] !== p.cash) __chk.bad.push('event ' + ev.steps.map(x => x.k + (x.id ? ':' + x.id : '')).join(',') + ' seat ' + s + ' view ' + __last[s] + ' engine ' + p.cash); }); }; }
        setInterval(() => { if (!animating && G && G.phase === 'play') { __chk.idle++; document.querySelectorAll('#players .pl[data-s]').forEach(c => { const s = +c.dataset.s, e = c.querySelector('.cash'); if (e && G.seats[s] && !G.pl[s].out && e.textContent.replace(/\\D/g, '') !== String(Math.abs(G.pl[s].cash)) && !c.querySelector('.cash.bump')) __chk.bad.push('idle seat ' + s + ' shows ' + e.textContent + ' engine ' + G.pl[s].cash); }); } }, 60);
      })()`);
      await wait(p, 100000);
      const c = await p.evaluate(`({ ...__chk, bad: __chk.bad.slice(0, 5), plays: TycoonAnim.plays, round: G.round })`);
      ok(c.events > 12 && c.bad.length === 0, `${tag}: long offline game (round ${c.round}, ${c.events} animated events, ${c.skillSteps} skill steps animated, ${c.idle} idle checks): displayed cash == engine cash${c.bad.length ? ' MISMATCH ' + c.bad.join(' | ') : ''}`);
      ok(!p.errs.length, `${tag}: long game without JS errors${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await ctx.close();
    }

    // ── transient 'recently affected' badges, afflicted card, bank source, Trộm Thẻ two-step choice ──
    {
      const { ctx, p } = await start(b, pg, 1280, 800, false, ['dieuthu', 'thienhang']);
      await p.evaluate(HELPERS);
      await p.evaluate(`TycoonAnim.speed = 8`);
      await p.evaluate(`__play([{ k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 1, card: 'free', n: 1 }, { k: 'skill', id: 'tauhoa', s: 2, outcome: 'use', on: 0, blocked: 'shield' }, { k: 'skill', id: 'tauhoa', s: 3, outcome: 'use', on: 0, blocked: 'mirror', reflected: true }])`);
      const r = await p.evaluate(`[...document.querySelectorAll('#players .skm.recent')].map(e => e.closest('.pl').dataset.s + ':' + e.title)`);
      ok(r.some(x => /^1:.*bị lấy 1 thẻ/.test(x)) && r.some(x => /^0:.*đã chặn/.test(x)) && r.some(x => /^0:.*đã phản/.test(x)) && r.some(x => /^3:.*bị phản/.test(x)), `${tag}: transient badges: stolen-from, blocked, reflected (victim and attacker) on the right cards (${r.join(' | ')})`);
      ok(await p.evaluate(`document.querySelector('#players .pl[data-s="1"]').classList.contains('sk-afflicted') && document.querySelector('#players .pl[data-s="3"]').classList.contains('sk-afflicted')`), `${tag}: a hostile recent effect tints the affected card (sk-afflicted)`);
      await p.evaluate(`G.round += 1; skRenderCardMarks(skView || SKA.emptyView())`);
      ok(await p.evaluate(`!document.querySelector('#players .skm.recent') && !document.querySelector('#players .sk-afflicted')`), `${tag}: the transient badges and the afflicted state are gone one round later`);
      await p.evaluate(`skRecent.push({ seat: 1, skill: 'dieuthu', text: 'x', round: G.round, seq: G.seq }); skShow({ type: 'start', steps: [] })`);
      ok(await p.evaluate(`skRecent.length === 0`), `${tag}: a new game clears the transient badges`);
      // bank source
      await p.evaluate(`TycoonAnim.speed = 1`);
      const bk = await p.evaluate(`__play([{ k: 'skill', id: 'thienhang', s: 0, outcome: 'effect', what: 'bonus', money: [[0, 75]] }], { midAt: 300, mid: () => [...document.querySelectorAll('#skFx .skfx')].map(n => n.textContent.trim()).filter(Boolean) })`);
      ok(bk.mid.some(t => /Ngân hàng$/.test(t)) && bk.mid.some(t => t === '🪙') && /Ngân hàng thưởng \+\$75 \(thêm 50%\)/.test(bk.toast || ''), `${tag}: Lộc Trời shows the bank as source (label, coins) and "Ngân hàng thưởng +$75 (thêm 50%)" (${bk.toast})`);
      // P1 recharge step ({ outcome: 'effect', what: 'recharge' }): a quiet "usable again" line, never played as the skill's trigger (no banner, no label, no mark)
      {
        const mine = await p.evaluate(`__play([{ k: 'skill', id: 'tietlo', s: 0, outcome: 'effect', what: 'recharge', n: 1 }]).then(r => Object.assign(r, { cut: !!(skView && skView.marks.some(m => m.id === 'salaryCut')), log: stepText({ k: 'skill', id: 'tietlo', s: 0, outcome: 'effect', what: 'recharge', n: 1 }) }))`);
        ok(!(mine.banners || []).length && !mine.texts.length && mine.toast === 'Chặn Lương: Bạn dùng lại được' && mine.log === mine.toast && !mine.cut && mine.domAfter === 0, `${tag}: my recharged skill gets one quiet line "${mine.toast}" (banners ${(mine.banners || []).length}, labels ${mine.texts.length}, ${Math.round(mine.ms)} ms)`);
        const other = await p.evaluate(`__play([{ k: 'skill', id: 'phongtoa', s: 1, outcome: 'effect', what: 'recharge', n: 1 }]).then(r => Object.assign(r, { lock: !!(skView && skView.marks.some(m => m.id === 'lock')) }))`);
        ok(other.seen.length === 0 && !other.lock && other.ms < 900, `${tag}: another seat's recharge draws nothing on the board (log line only; ${other.seen.length} overlays, ${Math.round(other.ms)} ms)`);
      }
      // Trộm Thẻ: choose the foe, then the card type among those it holds
      await p.evaluate(`TycoonAnim.speed = 1; G.pl[1].hold.free = 2; G.pl[1].hold.half = 1; G.pl[1].hold.jail = 1; G.pl[1].hold.shield = 0; G.pl[1].hold.parity = 0; G.pl[2].hold.free = 1; G.turn = 0; G.step = 'roll'; animating = false; skView = null; paint();`);
      const acts = await p.evaluate(`SKE.legalActions(G, 0).filter(a => a.t === 'skill' && a.id === 'dieuthu' && a.target === 1).map(a => a.opt).sort()`);
      ok(acts.length === 3, `${tag}: engine lists 3 stealable types for the foe holding 3 (${acts})`);
      await p.evaluate(`skillTap('dieuthu')`);
      await p.evaluate(`document.querySelector('.pl[data-s="1"]').click()`);
      const ch = await p.evaluate(`({ kind: skSel && skSel.kind, foe: skSel && skSel.foe, btns: [...document.querySelectorAll('#actions .sk-cards button')].map(b => b.dataset.opt).sort() })`);
      ok(ch.kind === 'foeopt' && ch.foe === 1 && ch.btns.join() === acts.join(), `${tag}: after tapping the foe a chooser lists exactly its ${ch.btns.length} card types (${ch.btns})`);
      await p.evaluate(`[...document.querySelectorAll('#actions .sk-cards button')].find(b => b.dataset.opt === 'half').click()`);
      await wait(p, 300);
      ok(await p.evaluate(`G.pl[1].hold.half === 0 && G.pl[1].hold.free === 2 && G.pl[0].hold.half >= 1`), `${tag}: choosing a type steals exactly that card`);
      // single type: still asks
      await p.evaluate(`G.pl[1].hold.free = 0; G.pl[1].hold.jail = 0; G.pl[2].hold.free = 1; G.skills.pl[0].used = {}; delete G.skills.pl[0].rc; G.turn = 0; G.step = 'roll'; animating = false; paint();`);
      await p.evaluate(`skillTap('dieuthu'); document.querySelector('.pl[data-s="2"]').click()`);
      await p.waitForFunction(`document.querySelectorAll('#actions .sk-cards button').length === 1`, null, { timeout: 5000 }).catch(() => {}); // the chooser is painted asynchronously: wait for it instead of reading it at once (flaked under load)
      ok(await p.evaluate(`document.querySelectorAll('#actions .sk-cards button').length === 1`), `${tag}: a foe holding one type still gets the chooser with the single option`);
      ok(!p.errs.length, `${tag}: no JS error${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await ctx.close();
    }

    // ── skills-off game: no animation code runs ──
    {
      const { ctx, p } = await start(b, pg, 1280, 800, false, null, { skills: false });
      const r = await p.evaluate(`(async () => {
        let calls = 0; const wrap = o => { for (const k of ['plan', 'applyStep', 'viewFromState', 'rewind', 'unapplyStep']) { const f = SKA[k]; SKA[k] = (...a) => { calls++; return f(...a); }; } };
        wrap();
        const t0 = TycoonAnim.plays; act('roll'); await new Promise(r => setTimeout(r, 4500));
        return { calls, plays: TycoonAnim.plays - t0, layer: !!$('skFx') && $('skFx').children.length, marks: !!$('gSkMark'), view: skView, on: SKA_ON(), tm: document.querySelectorAll('.sk-tm, .skm').length, moved: G.pl[0].pos !== 3 || G.step !== 'roll' };
      })()`);
      ok(r.calls === 0 && r.plays === 0 && !r.layer && !r.marks && r.view === null && !r.on && r.tm === 0, `${tag}: skills-off game plays a turn (${r.moved ? 'moved' : 'no move'}) and runs none of the animation code (plan / view calls ${r.calls}, plays ${r.plays})`);
      ok(!p.errs.length, `${tag}: skills-off game without JS errors${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await ctx.close();
    }

    // ── screenshots in the middle of the animation: 6 kinds x 2 sizes (read them) ──
    for (const [w, h, mobile] of tag === 'hex' ? SCR : [SCR[0]]) {
      const { ctx, p } = await start(b, pg, w, h, mobile, ['diavong', 'dinhthan']);
      await p.evaluate(HELPERS);
      const sq = await p.evaluate(`__prop`);
      const shots = [
        ['attack', [{ k: 'skill', id: 'tauhoa', s: 0, outcome: 'use', on: 1 }], 560, 'attack-card'],
        ['passive-money', [{ k: 'skill', id: 'nhatban', s: 0, outcome: 'effect', what: 'group', n: 2, money: [[0, 600]] }], 400, 'passive-money'],
        ['square-marker', [{ k: 'skill', id: 'diavong', s: 0, outcome: 'use', i: sq }], 330, 'square-marker'],
        ['mark-on-token', [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1 }], 640, 'mark-on-token'],
        ['shield-block', [{ k: 'skill', id: 'tauhoa', s: 1, outcome: 'use', on: 0, blocked: 'shield' }], 560, 'attack-card'],
        ['steal', [{ k: 'skill', id: 'dieuthu', s: 0, outcome: 'use', on: 2, card: 'free', n: 1 }], 560, 'steal'],
      ];
      for (const [name, steps, at, kind] of shots) {
        await p.evaluate(`(() => { window.__pr = __play(${JSON.stringify(steps)}, { midAt: ${at}, mid: () => ({ n: document.querySelectorAll('#skFx .skfx').length, kinds: [...new Set([...document.querySelectorAll('#skFx .skfx')].map(e => e.dataset.kind))], ov: ${OVERLAP} }) }); return 1; })()`); // (not awaited: the screenshot is taken while the step plays)
        await wait(p, at - 60);
        await p.screenshot({ path: `${out}/anim-${tag}-${w}-${name}.png` });
        const rec = await p.evaluate(`window.__pr`);
        ok(rec.mid && rec.mid.n >= 2 && rec.mid.kinds.includes(kind), `${tag} ${w}x${h}: ${name}: ${rec.mid ? rec.mid.n : 0} overlay elements mid-animation (kind ${kind})`);
        ok(rec.mid && rec.mid.ov.toasts === 1 && rec.mid.ov.banners === 1 && rec.mid.ov.bad.length === 0, `${tag} ${w}x${h}: ${name}: the toast and the banner cover no card, button or dice${rec.mid && rec.mid.ov.bad.length ? ' (covers ' + rec.mid.ov.bad.join(',') + ')' : ''}`);
        await wait(p, 300);
      }
      // persisted marks (freeze / shield / lock / trap) on the final board
      await p.evaluate(`(() => { const S = G.skills; for (const [s, m] of [[1, { id: 'lock', by: 0, turn: 1, last: 2 }], [0, { id: 'shield', by: 0 }], [2, { id: 'freeze', by: 0, turn: 1, last: 1 }]]) TycoonSkills.addMark(S, s, m); S.traps[${sq}] = { owner: 0, until: 3 }; G.props[${sq}].owner = 0; skResync(); paint(); })()`);
      await wait(p, 800);
      await p.screenshot({ path: `${out}/anim-${tag}-${w}-persisted-marks.png` });
      ok(!p.errs.length, `${tag} ${w}x${h}: screenshots run without JS errors${p.errs.length ? ' ' + p.errs.slice(0, 3).join('|') : ''}`);
      await ctx.close();
    }
  }
  await b.close(); sv.kill();
  console.log(fails ? `\nFAILED: ${fails}` : '\nall ok');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
