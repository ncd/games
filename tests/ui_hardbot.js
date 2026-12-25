// Browser check of the Hard ("Khó") bot with skills (roadmap V5a): a local game of computers only at 1920x1080 (?minscreen=0), skills on, difficulty Khó:
// every computer seat holds the bot's pair (Đổi Vận + Thu Phí Qua Đường), and within a few rounds a Hard seat uses a skill ('skill' step, outcome 'use').
// A second game with difficulty Thường must give its computers random picks (not the Hard pair for all) and still never throw.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_hardbot.js [PORT]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3639', base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const wait = (p, ms) => p.waitForTimeout(ms);
async function game(b, page, mode, team) {
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, screen: { width: 1920, height: 1080 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + page + '?minscreen=0', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
  await p.evaluate(`(() => {
    window.__uses = []; const was = safeShow; safeShow = (ng, ev) => { for (const st of (ev && ev.steps) || []) if (st.k === 'skill' && st.outcome === 'use') window.__uses.push({ s: st.s, id: st.id, hard: !!ng.botHard, bot: ng.seats[st.s] && ng.seats[st.s].type === 'bot' }); return was(ng, ev); };
    skillsMode = 'on'; botMode = '${mode}'; teamMode = ${team ? "'on'" : "'off'"};
    for (let k = 0; k < NS; k++) setup[k] = k < 4 ? 'bot' : 'off';
    $('setupSheet').hidden = true; newLocalGame();
  })()`);
  return { ctx, p, errs };
}
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [name, page] of [['hex', '/tycoon-hex/']]) for (const team of [false, true]) {
      const { ctx, p, errs } = await game(b, page, 'hard', team), W = `[${name} ${team ? 'team' : 'solo'}]`;
      const picks = await p.evaluate(`G.seats.map((x, k) => x ? { type: x.type, ids: G.skills.pl[k].ids } : null).filter(Boolean)`);
      const valid = await p.evaluate(`G.seats.map((x, k) => x ? G.skills.pl[k].ids : null).filter(Boolean).every(ids => ids.length === 2 && ids[0] !== ids[1] && TycoonHexEngine.skillPicksOk(ids, G.mode === 'team' ? 'team' : 'solo') && !ids.some(id => TycoonSkills.isHidden(id)))`);
      ok(picks.length === 4 && picks.every(x => x.type === 'bot') && valid, `${W} Khó (V5d): every computer seat holds 2 distinct valid, non-hidden skills: ${JSON.stringify(picks.map(x => x.ids))}`);
      ok(new Set(picks.map(x => x.ids.slice().sort().join('+'))).size === picks.length, `${W} Khó (V5d): no identical pair on two Hard seats`);
      ok(await p.evaluate('G.botHard === true'), `${W} G.botHard is on`);
      let uses = [], t0 = Date.now();
      // the game runs in real time and the page's picks / dice are not seeded: wait for the first Hard use (or round 12) with a generous budget instead of a fixed 150 s that a loaded machine does not reach
      while (Date.now() - t0 < 420000) { await wait(p, 2000); uses = await p.evaluate('window.__uses'); const rd = await p.evaluate('G.round'); if (uses.some(u => u.hard && u.bot) && rd >= 3 || rd >= 12) break; }
      const round = await p.evaluate('G.round');
      ok(uses.some(u => u.hard && u.bot), `${W} a Hard seat used a skill within ${round} rounds (${uses.length} uses: ${[...new Set(uses.map(u => u.id))].join(', ')})`);
      ok(errs.length === 0, `${W} no page errors${errs.length ? ': ' + errs[0] : ''}`);
      await ctx.close();
    }
    { const { ctx, p, errs } = await game(b, '/tycoon-hex/', 'normal', false);
      const picks = await p.evaluate(`G.seats.map((x, k) => x ? G.skills.pl[k].ids.join('+') : null).filter(Boolean)`);
      ok(picks.length === 4 && picks.every(x => x.split('+').length === 2), `[hex normal] Thường computers hold 2 random picks each: ${JSON.stringify(picks)}`);
      await wait(p, 4000); ok(errs.length === 0, '[hex normal] no page errors'); await ctx.close(); }
  } finally { await b.close(); sv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
