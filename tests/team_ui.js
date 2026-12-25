// Browser checks for Team Mode setup (roadmap T2) and the computer level Thường / Khó (roadmap V7): "Ván mới" (play with computers on this device) and the online
// lobby, on tycoon-hex, tycoon2 (both boards) and tycoon. Starts the server itself.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/team_ui.js [PORT]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3637', base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PAGES = [['hex', '/tycoon-hex/', 6], ['t2-hex', '/tycoon2/?map=hex', 8], ['t2-square', '/tycoon2/?map=square', 4], ['tycoon', '/tycoon/', 4]];
const teamsOf = "SEATS.filter(k => G.seats[k]).map(k => G.seats[k].team)";
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, url, n] of PAGES) {
    console.log('── ' + tag);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(); p.setDefaultTimeout(10000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    // ── Ván mới: n players, team mode on
    await p.evaluate(`for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < ${n} ? 'bot' : 'off'; setupTeams.fill(null); teamMode = 'off'; renderSetup(); $('setupSheet').hidden = false;`);
    await p.click('#suTeam button:has-text("Theo đội")');
    const chips = await p.$$eval('#setupSeats .team-chip', es => es.map(e => e.textContent));
    ok(chips.length === n && !(await p.$eval('#bStart', e => e.disabled)), `setup: ${chips.length} team chips for ${n} players, start enabled`);
    // tap my team chip: I change team, teams stay 2 by 2
    const before = chips[0];
    await p.click('#setupSeats .team-chip >> nth=0');
    const after = await p.$$eval('#setupSeats .team-chip', es => es.map(e => e.textContent.replace(' ⇄', '')));
    const sizes = after.reduce((m, t) => (m[t] = (m[t] || 0) + 1, m), {});
    ok(after[0] !== before.replace(' ⇄', '') && Object.values(sizes).every(v => v === 2), `setup: team change keeps teams of 2 (${after.join(', ')})`);
    // an odd count cannot start in team mode
    if (n > 4) {
      await p.evaluate(`setup[${n - 1}] = 'off'; renderSetup();`);
      ok(await p.$eval('#bStart', e => e.disabled) && /cần/.test(await p.$eval('#suTeamHint', e => e.textContent)), 'setup: odd player count blocked with a hint');
      await p.evaluate(`setup[${n - 1}] = 'bot'; renderSetup();`);
    }
    // computer level: Khó (Bot v2)
    await p.click('#suBot button:has-text("Khó")');
    await p.click('#bStart');
    await p.waitForTimeout(1200);
    await p.evaluate('ctl.doAway(0)'); // my seat too: only computers play now
    const seq0 = await p.evaluate('G.seq');
    await p.waitForTimeout(5000);
    ok(await p.evaluate('G.botHard === true && !!hardBot') && (await p.evaluate('G.seq')) > seq0, 'local game with Khó computers runs (G.botHard)');
    const g = await p.evaluate(`({ mode: G.mode, teams: ${teamsOf}, chips: document.querySelectorAll('#players .pl .team-chip').length })`);
    const cnt = g.teams.reduce((m, t) => (m[t] = (m[t] || 0) + 1, m), {});
    ok(g.mode === 'team' && g.teams.length === n && Object.values(cnt).every(v => v === 2) && g.chips === n, `local game in team mode: teams ${g.teams.join('')}, ${g.chips} chips on player cards`);
    // ── online lobby: 1 person + computers fill up to the smallest team size
    await p.evaluate("teamMode = 'on'; hostOnline()");
    await p.waitForSelector('#lobbySheet:not([hidden])');
    await p.waitForFunction("G && G.phase === 'lobby' && net.owner");
    // a guest joins and gets ready (online games need at least 2 people)
    const code = await p.evaluate('net.code');
    const gctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), gp = await gctx.newPage(); gp.setDefaultTimeout(10000);
    gp.on('pageerror', e => errs.push('guest: ' + e.message));
    await gp.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await gp.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    await gp.evaluate(`joinOnline('${code}')`);
    await gp.waitForFunction("G && G.phase === 'lobby' && net.seat >= 0");
    await gp.click('#lbReady');
    await p.waitForFunction("G.seats.filter(x => x && x.ready).length >= 1");
    await p.evaluate("$('lbFill').checked = true; syncLobby()");
    await p.waitForFunction("G.teamMode === true");
    const lb = await p.evaluate("({ chips: document.querySelectorAll('#lbSeats .team-chip').length, start: !$('lbStart').disabled, guestSees: 0 })");
    const gChips = await gp.evaluate("document.querySelectorAll('#lbSeats .team-chip').length");
    ok(lb.chips === 4 && lb.start && gChips === 4, `lobby: 2 people + computers previewed as 4 players in teams (${lb.chips} chips, guest sees ${gChips}), start enabled`);
    // the owner moves himself to the other team
    const t0 = await p.evaluate('G.seats[net.seat].team');
    await p.click('#lbSeats button.team-chip >> nth=0');
    await p.waitForFunction(`G.seats[net.seat].team !== ${t0 === undefined ? 'undefined' : t0}`);
    const t1 = await p.evaluate('G.seats[net.seat].team');
    // without computers an incomplete team game cannot start
    await p.evaluate("$('lbFill').checked = false; syncLobby()");
    ok(await p.$eval('#lbStart', e => e.disabled), 'lobby: 2 people without computers cannot start a team game');
    await p.evaluate("$('lbFill').checked = true; syncLobby()");
    await p.click('#lbBot button:has-text("Khó")');
    await p.waitForFunction('G.botHard === true');
    await p.click('#lbStart');
    await p.waitForFunction("G && G.phase === 'play'");
    const og = await p.evaluate(`({ mode: G.mode, teams: ${teamsOf}, me: G.seats[net.seat].team })`);
    ok(await p.evaluate('G.botHard === true'), 'online game keeps Khó computers (server decides with Bot v2)');
    ok(og.mode === 'team' && og.teams.length === 4 && og.me === t1, `online game: team mode, 4 players (teams ${og.teams.join('')}), owner kept the chosen team ${t1}`);
    const gg = await gp.evaluate("({ mode: G.mode, chips: document.querySelectorAll('#players .pl .team-chip').length })").catch(() => ({}));
    ok(gg.mode === 'team' && gg.chips === 4, `guest sees the team game (${gg.chips} chips)`);
    ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await gctx.close(); await ctx.close();
  }
  await b.close(); sv.kill();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
