// Google Analytics checks (analytics.js): disabled under automation, allow-list, per-game ids, events of a quick local Hard-bot game, no PII,
// every page loads analytics.js, no trace of the upstream tag, PWA precache, service worker leaves Google hosts alone. The network is stubbed
// (page.route fulfils googletagmanager.com with an empty script); window.NCD_GA_FORCE = true is the test-only switch that turns the module on.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ga.js [PORT]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn, execSync } = require('child_process'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = process.argv[2] || '3641', base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const get = u => new Promise((res, rej) => http.get(u, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => res({ status: r.statusCode, body: Buffer.concat(b).toString() })); }).on('error', rej));
const PAGES = [['/', 'hub', 'analytics.js'], ['/gomoku/', 'gomoku'], ['/ludo/', 'ludo'], ['/poker/', 'poker'], ['/amongus/', 'amongus'], ['/thirteen/', 'thirteen'],
  ['/tycoon/', 'tycoon4'], ['/tycoon-hex/', 'tycoon6'], ['/tycoon2/', 'tycoon2']];
const PARAM_KEYS = new Set(['game', 'board', 'map', 'mode', 'players', 'humans', 'skills_on', 'difficulty', 'win_goal', 'skill', 'group', 'source', 'round', 'outcome', 'rounds', 'win_type', 'bankruptcies', 'result', 'reason', 'w', 'h', 'character', 'char_mode', 'message', 'skill_a', 'skill_b', 'debug_mode', 'content_group']);
const dl = p => p.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)));
const events = async p => (await dl(p)).filter(a => a[0] === 'event').map(a => ({ name: a[1], p: a[2] || {} }));
async function open(b, url, force, extra) {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, screen: { width: 1920, height: 1080 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const reqs = []; p.on('pageerror', e => (p.errs = p.errs || []).push(e.message));
  await p.route(/googletagmanager\.com|google-analytics\.com/, r => { reqs.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }); });
  if (force) await p.addInitScript('window.NCD_GA_FORCE = true;');
  await p.goto(base + url + (extra || ''), { waitUntil: 'networkidle' });
  return { ctx, p, reqs };
}
(async () => {
  await new Promise(r => setTimeout(r, 1500));
  // ── static ──
  const own = execSync(`rg -l "G-CBV0HJRM37" --glob '!tests/ga.js' --glob '!node_modules' --glob '!docs/balance/runs' --glob '!DEVELOPMENT.md' --glob '!docs/**' . || true`, { cwd: root }).toString().trim();
  ok(!own, 'no reference to the upstream tag G-CBV0HJRM37 outside the docs' + (own ? ': ' + own : ''));
  ok(!/googletagmanager/.test(execSync(`rg -l googletagmanager --glob '*.html' . || true`, { cwd: root }).toString()), 'no page carries an inline gtag loader');
  for (const [u, tag] of PAGES) {
    const html = (await get(base + u)).body, m = /<script src="((?:\.\.\/)?analytics\.js)" async><\/script>/.exec(html);
    ok(!!m, `${tag}: page has <script src=analytics.js async>`);
    if (m) ok((await get(new URL(m[1], base + u).href)).status === 200, `${tag}: ${m[1]} loads (200)`);
  }
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  ok(/'\.\/analytics\.js'/.test(sw), 'sw.js precache includes analytics.js');
  ok(/url\.origin !== self\.location\.origin/.test(sw) && !/FONT_HOSTS\s*=\s*\[[^\]]*(google-analytics|googletagmanager)/.test(sw), 'sw.js passes other origins (Google Analytics hosts) through untouched');
  const src = fs.readFileSync(path.join(root, 'analytics.js'), 'utf8');
  ok((src.match(/G-[A-Z0-9]{8,}/g) || []).join() === 'G-98NGELSZYM', 'the Measurement ID appears once, in analytics.js');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    // ── automation: off ──
    { const { ctx, p, reqs } = await open(b, '/tycoon-hex/', false);
      ok(await p.evaluate('window.NcdAnalytics && NcdAnalytics.enabled === false'), 'automation: NcdAnalytics.enabled is false');
      await p.evaluate("NcdAnalytics.track('game_open', { game: 'x' })");
      ok(reqs.length === 0 && !(await p.evaluate('window.dataLayer && window.dataLayer.length')), 'automation: no gtag.js request, no dataLayer, track is a no-op');
      await ctx.close(); }
    { const { ctx, p } = await open(b, '/', true, '?noga=1'); ok(await p.evaluate('NcdAnalytics.enabled === true'), 'NCD_GA_FORCE overrides automation, localhost and ?noga=1 (test-only);'); await ctx.close(); }
    // ── forced, per page: page_view carries the game ──
    for (const [u, tag] of PAGES) {
      const { ctx, p, reqs } = await open(b, u, true, '?minscreen=0');
      const d = await dl(p), set = d.find(a => a[0] === 'set'), cfg = d.find(a => a[0] === 'config');
      ok(await p.evaluate('NcdAnalytics.enabled === true'), `${tag}: forced on`);
      ok(set && set[1].game === tag && set[1].content_group === tag, `${tag}: gtag set game/content_group = ${tag} before config (${JSON.stringify(set && set[1])})`);
      ok(cfg && cfg[1] === 'G-98NGELSZYM' && cfg[2].send_page_view === true && cfg[2].allow_google_signals === false && cfg[2].anonymize_ip === true, `${tag}: config with the owner's ID, signals off`);
      ok(reqs.some(r => /gtag\/js\?id=G-98NGELSZYM/.test(r)), `${tag}: gtag.js requested (stub) with the owner's ID`);
      if (tag.startsWith('tycoon')) { const ev = await events(p); ok(ev.some(e => e.name === 'game_open' && e.p.game === tag), `${tag}: game_open carries game=${tag}`); }
      await ctx.close();
    }
    // ── allow-list ──
    { const { ctx, p } = await open(b, '/', true, '?ga_debug=1');
      await p.evaluate(`NcdAnalytics.track('evil_event', { game: 'hub' });
        NcdAnalytics.track('game_open', { game: 'hub', player_name: 'Bob', room_code: 'ABCD', email: 'a@b.c', mode: 'x'.repeat(41), players: 'three', skills_on: true, round: 3, nested: { a: 1 }, source: 'me@x.com' });`);
      const ev = await events(p), go = ev.filter(e => e.name === 'game_open').pop();
      ok(!ev.some(e => e.name === 'evil_event'), 'allow-list: unknown event dropped');
      ok(go && !('player_name' in go.p) && !('room_code' in go.p) && !('email' in go.p) && !('nested' in go.p), 'allow-list: name / room code / email / object keys dropped');
      ok(go && !('mode' in go.p) && !('players' in go.p) && !('source' in go.p), 'allow-list: string > 40 chars, wrong type and e-mail-like value dropped');
      ok(go && go.p.skills_on === true && go.p.round === 3 && go.p.game === 'hub' && go.p.debug_mode === true, 'allow-list: valid boolean / number kept; ?ga_debug=1 adds debug_mode');
      await p.evaluate("for (let i = 0; i < 400; i++) NcdAnalytics.track('game_open', {})");
      ok((await events(p)).length <= 200, 'rate limit: at most 200 events per page load (' + (await events(p)).length + ')');
      await p.evaluate("for (let i = 0; i < 6; i++) setTimeout(() => { throw new Error('boom ' + i); })"); await p.waitForTimeout(300);
      ok((await events(p)).filter(e => e.name === 'js_error').length <= 3, 'js_error capped at 3 per page');
      await ctx.close(); }
    // ── a quick local Hard-bot game ──
    { const { ctx, p } = await open(b, '/tycoon-hex/', true, '?minscreen=0');
      await p.evaluate(`(() => { skillsMode = 'on'; botMode = 'hard'; teamMode = 'off'; gameLen = 'short';
        setup[0] = 'you'; for (let k = 1; k < NS; k++) setup[k] = k < 4 ? 'bot' : 'off';
        $('setupSheet').hidden = true; newLocalGame(); G.maxRound = 3; G.seats[0].afk = true; ctl.setG(G); drive(null); })()`);
      let t0 = Date.now(); while (Date.now() - t0 < 240000 && !(await p.evaluate("G.phase === 'over'"))) await p.waitForTimeout(2000);
      await p.waitForTimeout(500);
      const ev = await events(p), by = n => ev.filter(e => e.name === n);
      const gs = by('game_start')[0], ge = by('game_end')[0], sg = by('skill_game');
      ok(await p.evaluate("G.phase === 'over'"), 'quick game finished (round ' + await p.evaluate('G.round') + ')');
      ok(gs && gs.p.game === 'tycoon6' && gs.p.board === 'hex' && gs.p.mode === 'solo' && gs.p.players === 4 && gs.p.humans === 1 && gs.p.skills_on === true && gs.p.difficulty === 'hard' && gs.p.win_goal === 15, 'game_start params ' + JSON.stringify(gs && gs.p));
      ok(by('game_start').length === 1 && by('game_end').length === 1, 'game_start / game_end fire once each');
      ok(ge && ge.p.mode === 'solo' && ge.p.rounds >= 1 && typeof ge.p.win_type === 'string' && typeof ge.p.bankruptcies === 'number' && ge.p.skills_on === true && ge.p.humans === 1, 'game_end params ' + JSON.stringify(ge && ge.p));
      const picks = by('skill_pick');
      ok(picks.length === 8 && picks.every(e => e.p.skill && /^[a-z_]+$/.test(e.p.skill) && /^(sinh_ton|tai_chinh|di_chuyen|tan_cong|khong_che|dong_doi)$/.test(e.p.group) && ['lobby', 'random', 'bot'].includes(e.p.source)) && picks.filter(e => e.p.source === 'bot').length === 6, `skill_pick: 8 events, 6 from bots (${picks.map(e => e.p.source).join(',')})`);
      ok(sg.length === 1 && sg[0].p.skill_a && sg[0].p.skill_b && ['win', 'lose'].includes(sg[0].p.result), 'skill_game: one event for the human ' + JSON.stringify(sg[0] && sg[0].p));
      const su = by('skill_use'); ok(su.length <= 80 && su.every(e => ['use', 'blocked', 'reflected'].includes(e.p.outcome) && e.p.round >= 1), `skill_use: ${su.length} events`);
      const bad = ev.flatMap(e => Object.keys(e.p)).filter(k => !PARAM_KEYS.has(k));
      ok(!bad.length, 'no parameter outside the allow-list was ever sent' + (bad.length ? ': ' + bad : ''));
      const dump = JSON.stringify(ev.map(e => e.p)); ok(!/"(name|player_name|room|code|email)"/.test(dump), 'no PII-like key in any event');
      ok(!(p.errs || []).length, 'no page errors' + ((p.errs || [])[0] || ''));
      await ctx.close(); }
  } finally { await b.close(); sv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
