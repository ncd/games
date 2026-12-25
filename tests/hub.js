// Hub (root index.html) check: loads with 0 page errors and the category filter chips exist and work. Needs Google Chrome through playwright-core:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/hub.js [PORT]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = +(process.argv[2] || 3741), root = path.join(__dirname, '..');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const sv = spawn('node', ['server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
(async () => {
  await new Promise(r => setTimeout(r, 800));
  const br = await chromium.launch({ channel: 'chrome' });
  try {
    const pg = await br.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(`http://localhost:${PORT}/`); await pg.waitForTimeout(400);
    ok(errs.length === 0, 'hub: 0 page errors' + (errs.length ? ' (' + errs.join(' | ') + ')' : ''));
    ok((await pg.title()) === 'Kho Game' && (await pg.locator('h1').first().textContent()).trim().toLowerCase() === 'kho game', 'hub: title and heading say Kho Game');
    ok(!(await pg.content()).includes('門'), 'hub: no 門 on the page');
    const n = await pg.locator('#filters button').count();
    ok(n >= 2, `hub: filter chips render (${n})`);
    const all = +(await pg.locator('#filters button').first().locator('small').textContent());
    ok((await pg.locator('.card:not(.filtered-out)').count()) === all, 'hub: "all" chip shows every card');
    if (n >= 2) {
      const b = pg.locator('#filters button').nth(1), k = +(await b.locator('small').textContent());
      await b.click();
      ok((await b.getAttribute('class') || '').includes('on'), 'hub: clicked chip is on');
      ok((await pg.locator('.card:not(.filtered-out)').count()) === k, `hub: chip filters the cards to ${k}`);
    }
  } finally { await br.close(); sv.kill(); }
  console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
