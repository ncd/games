// Browser regression test: player names are shown as text in the status line, never as HTML (the status line was filled with innerHTML).
// A name such as <img src=x onerror=…> must show up literally, create no element and run no script, in every branch of renderStatus that
// prints a player name; the legitimate markup of the line (the animated dots) must stay. Pages: tycoon-hex, tycoon2 (both boards), tycoon.
// Starts the server itself.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/status_xss.js [PORT]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3641', base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const PAGES = [['hex', '/tycoon-hex/'], ['t2-hex', '/tycoon2/?map=hex'], ['t2-square', '/tycoon2/?map=square'], ['tycoon', '/tycoon/']];
// runs inside the page, synchronously (no render can slip in between): every case sets the state, calls renderStatus() and reads #status
const IN_PAGE = `(() => {
  const NAME = '<img src=x onerror="window.__xss = (window.__xss || 0) + 1"><b>bold</b> & "q"';
  const k = G.seats.findIndex(x => x && x.type === 'bot'); // a computer seat: who(k) is its name, never 'Bạn'
  const st = $('status'), res = { k, cases: {} };
  animating = false; pending = false;
  G.seats[k].name = NAME;
  const look = (label, setup) => {
    G.auc = null; G.again = false; G.winTeam = null;
    setup();
    renderStatus();
    res.cases[label] = { text: st.textContent, img: st.querySelectorAll('img').length, bold: st.querySelectorAll('b').length, dots: st.querySelectorAll('.dots').length, title: st.title };
  };
  look('playing', () => { G.phase = 'play'; G.turn = k; G.step = 'roll'; net.on = false; });
  look('watching', () => { G.phase = 'play'; G.turn = k; net.on = true; net.conn = {}; net.seat = -1; });
  look('won', () => { net.on = false; net.seat = -1; G.phase = 'over'; G.winner = k; });
  // the seat with the hostile name is a human who can act: the "your turn" line uses the same name
  G.seats[k].type = 'human'; G.seats[k].afk = false; G.seats[k].me = false; // two humans on this device: the line names the seat instead of saying 'bạn'
  look('yourTurn', () => { net.on = false; G.phase = 'play'; G.turn = k; G.step = 'roll'; });
  res.xss = window.__xss || 0;
  return res;
})()`;
(async () => {
  await (async () => { for (let k = 0; k < 300; k++) { if (await new Promise(x => { const c = require('net').connect(+PORT, 'localhost'); c.on('connect', () => { c.destroy(); x(true); }); c.on('error', () => x(false)); })) return; await new Promise(y => setTimeout(y, 100)); } })(); // wait until the server listens (a fixed sleep flaked under load), at most 30 s
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  // the shared pages block screens under HD (see ui_minscreen.js); this test is about something else, so switch the block off in every context
  { const nc = b.newContext.bind(b); b.newContext = async o => { const c = await nc(o); await c.addInitScript('window.NCD_MINSCREEN_OFF = true'); return c; }; }
  for (const [tag, url] of PAGES) {
    console.log('── ' + tag);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(); p.setDefaultTimeout(10000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(() => document.readyState === 'complete', null, { timeout: 60000 });
    await p.evaluate(`for (let k = 0; k < NS; k++) setup[k] = k === 0 ? 'you' : k < 4 ? 'bot' : 'off'; teamMode = 'off'; renderSetup(); $('setupSheet').hidden = false;`);
    await p.click('#bStart');
    await p.waitForTimeout(800);
    const r = await p.evaluate(IN_PAGE);
    const NAME_TEXT = '<img src=x onerror="window.__xss = (window.__xss || 0) + 1"><b>bold</b> & "q"';
    for (const [label, c] of Object.entries(r.cases)) {
      ok(c.text.includes(NAME_TEXT), `${label}: the hostile name is shown literally ("${c.text.slice(0, 50)}…")`);
      ok(c.img === 0 && c.bold === 0, `${label}: no element was created from the name (img ${c.img}, b ${c.bold})`);
      ok(c.title.includes(NAME_TEXT), `${label}: the tooltip carries the literal name`);
    }
    ok(r.cases.playing.dots === 1 && r.cases.watching.dots === 0, 'the animated dots of the status line are still markup');
    ok(/Đến lượt/.test(r.cases.yourTurn.text), 'the "your turn" branch was reached');
    ok(r.xss === 0, 'no script ran (window.__xss is unset)');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
    await ctx.close();
  }
  await b.close();
  sv.kill();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
