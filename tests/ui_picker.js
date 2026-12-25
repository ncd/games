// Browser check of the lobby skill picker order (owner request: arrange the skills BY COLOUR): sections by group 1..6, ascending num inside,
// hidden skill absent, the Team group only in team mode. Also writes screenshots at 1920x1080 and 1280x800.
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/ui_picker.js [PORT] [OUT_DIR]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { spawn } = require('child_process'), path = require('path');
const PORT = process.argv[2] || '3641', out = process.argv[3] || require('os').tmpdir(), base = 'http://localhost:' + PORT;
const sv = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT }, stdio: 'ignore' });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
(async () => {
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [w, h] of [[1920, 1080], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(); p.setDefaultTimeout(10000);
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/tycoon-hex/?minscreen=0', { waitUntil: 'networkidle' });
    const sizes = {};
    for (const mode of ['solo', 'team']) {
      const tag = `${w}x${h} ${mode}`;
      await p.evaluate(`openSkillSheet([], '${mode}', 'Kỹ năng của bạn', () => {})`); await p.waitForTimeout(300);
      const r = await p.evaluate(`(() => {
        const secs = [...$('skGrid').children], gs = secs.map(s => +s.dataset.g);
        const ids = secs.flatMap(s => [...s.querySelectorAll('button')].map(x => x.dataset.skill));
        const nums = secs.map(s => [...s.querySelectorAll('button')].map(x => SKREG.byId[x.dataset.skill].num));
        const mixed = secs.some(s => [...s.querySelectorAll('button')].some(x => SKI.group(x.dataset.skill) !== +s.dataset.g));
        const rows = secs.map((s, i) => i === 0 || s.getBoundingClientRect().top >= secs[i - 1].getBoundingClientRect().bottom - 1);
        const heads = secs.map(s => s.firstChild.textContent), cols = secs.map(s => s.style.getPropertyValue('--gc'));
        const all = [...$('skGrid').querySelectorAll('button')].map(x => x.dataset.skill);
        const bb = $('skGrid').getBoundingClientRect(), pb = $('skillSheet').querySelector('.panel').getBoundingClientRect();
        return { gs, nums, mixed, rows, heads, cols, all, ids, hidden: TycoonSkills.HIDDEN_SKILLS, exp: SKI.groups().map(g => [g.g, g.name, g.color]), h: Math.round(bb.height), ph: Math.round(pb.height), vh: innerHeight, pb: Math.round(pb.bottom) };
      })()`);
      ok(r.gs.every((g, i) => i === 0 || g > r.gs[i - 1]), `${tag}: groups ascending ${r.gs.join(',')}`);
      ok(r.gs.length === (mode === 'team' ? 6 : 5) && (mode === 'team') === r.gs.includes(6), `${tag}: ${r.gs.length} group sections, Team group only in team mode`);
      ok(r.nums.every(a => a.every((n, i) => i === 0 || n > a[i - 1])), `${tag}: ascending num inside each group`);
      ok(!r.mixed && r.ids.length === new Set(r.ids).size, `${tag}: no mixed colours, no duplicate skill`);
      ok(r.hidden.length > 0 && r.hidden.every(id => !r.all.includes(id)), `${tag}: hidden skill(s) ${r.hidden.join(',')} absent`);
      ok(r.heads.every((t, i) => t === r.exp.find(e => e[0] === r.gs[i])[1]) && r.cols.every((c, i) => c.trim().toLowerCase() === r.exp.find(e => e[0] === r.gs[i])[2].toLowerCase()), `${tag}: headings and colours come from SKI.groups(): ${r.heads.join(' / ')}`);
      ok(r.rows.every(Boolean), `${tag}: each group is its own band (sections stack, no shared row)`);
      ok(r.pb <= r.vh, `${tag}: panel fits the viewport (bottom ${r.pb} <= ${r.vh}, grid height ${r.h})`);
      sizes[mode] = r.ph;
      await p.screenshot({ path: path.join(out, `picker_${w}x${h}_${mode}.png`) });
    }
    ok(!errs.length, `${w}x${h}: no JS errors${errs.length ? ' ' + errs.join('|') : ''}`);
    await ctx.close();
  }
  await b.close(); sv.kill();
  console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); sv.kill(); process.exit(1); });
