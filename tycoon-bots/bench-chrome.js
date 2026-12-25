// V9 browser benchmark in real Chrome: whole games through the page's controller with decideAsync and a real Web Worker, against the
// synchronous Hard bot on the same seeds, with and without CPU contention that hits the main thread AND the Worker.
//   PLAYWRIGHT_CORE=<path>/playwright-core node tycoon-bots/bench-chrome.js [--games 1000] [--chunk 50] [--boards hex4,square4,hex6]
//        [--loads normal,contention] [--busy 12] [--qos utility] [--timeout 400] [--out file.json] [--skills] [--hardpicks] [--from 1] [--worker file.js]
// --skills: skills-ON games (freshGame skills: true = 2 random picks per seat, stream 'skillpick'); the output adds the skill use / coverage numbers.
//   Hard itself uses no skill: the table is mixed through the controller's `plays` (even seats Hard, odd seats the built-in computer, which uses skills by its simple rules), so Hard decides on states with marks / traps / wards.
// --hardpicks: with --skills, the Hard (even) seats follow the page with Khó (V5d: a random draw of the engine like the others but never the same pair on two Hard seats; the old fixed thoikhong+mailo only with weights skillPicks), so Hard decides AND uses skills (V5a / V5b); the odd seats keep the engine's random picks.
// --from <seed>: the games are seeds from .. from + games - 1 (default 1), so a long run can be split into chunks run one after the other (the per-chunk JSONs hold quantiles only, so chunks are reported side by side, not merged).
// --worker <file>: serve this file as the page's Worker script instead of tycoon-bots/worker.js (a control: a deliberately broken copy; see v9-benchmark-report.md).
// Contention = --busy CPU-bound `node` loops (default: one per logical CPU) at normal priority, while Chrome (browser, renderer and Worker threads)
// runs under `taskpolicy -c <qos>` (a wrapper script that execs Chrome; default `utility`), so every Chrome thread competes with the loops for the
// cores and loses. Without it macOS schedules Chrome above plain processes: 24 loops at the same priority did not slow Chrome measurably (calibration
// below), and `nice` had no effect on it either. The loops are stopped by PID when the run ends or is interrupted. Nothing is killed by name. The run measures a fixed CPU workload on the main thread and in a Worker with and without
// the loops (calibration), so "the Worker was really slowed" is a number, not an assumption.
// Games run on a virtual game clock (the controller's 850 ms pauses are skipped); worker round trips, timeouts and the CPU are real time.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), { spawn, execSync } = require('child_process');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const GAMES = +arg('games', 1000), CHUNK = +arg('chunk', 50), TIMEOUT = +arg('timeout', 400), BUSY = +arg('busy', os.cpus().length), QOS = arg('qos', 'utility');
const SKILLS = process.argv.includes('--skills'), HARDPICKS = process.argv.includes('--hardpicks'), FROM = +arg('from', 1), WORKER = arg('worker', null);
const BOARDS = arg('boards', 'hex4,square4,hex6').split(','), LOADS = arg('loads', 'normal,contention').split(',');
const BOARD = { hex4: { board: 'hex', n: 4 }, hex6: { board: 'hex', n: 6 }, square4: { board: 'square', n: 4 } };
const pct = (a, q) => { if (!a.length) return NaN; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const q3 = a => ({ n: a.length, p50: pct(a, .5), p95: pct(a, .95), p99: pct(a, .99), max: a.reduce((m, x) => (x > m ? x : m), -Infinity) });

let busy = [];
const startBusy = k => { for (let i = 0; i < k; i++) busy.push(spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' })); };
const stopBusy = () => { for (const c of busy) { try { c.kill('SIGTERM'); } catch (e) {} } busy = []; };
process.on('exit', stopBusy); for (const sg of ['SIGINT', 'SIGTERM']) process.on(sg, () => { stopBusy(); process.exit(1); });

const wilsonLift = d => { // paired differences of a 0/1 indicator: mean and 95% CI (normal, on the differences)
  const n = d.length, m = d.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n - 1)), h = 1.96 * sd / Math.sqrt(n);
  return { pp: 100 * m, lo: 100 * (m - h), hi: 100 * (m + h) };
};

(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const root = path.join(__dirname, '..');
  const WORKER_URL = 'worker-ctl.js'; // the page asks for this name next to bench.html; the file comes from --worker (a copy outside the repo)
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    const p = WORKER && u === '/tycoon-bots/' + WORKER_URL ? path.resolve(WORKER) : path.join(root, u);
    if ((!WORKER || p !== path.resolve(WORKER)) && !p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(r); // note: performance.now() of a non-isolated page is rounded to 0.1 ms, so sub-0.1 ms values read 0
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/tycoon-bots/bench.html`;
  const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const wrap = path.join(os.tmpdir(), 'v9-chrome-qos-' + process.pid + '.sh');
  const launch = qos => chromium.launch(qos ? (fs.writeFileSync(wrap, `#!/bin/sh\nexec taskpolicy -c ${qos} "${CHROME}" "$@"\n`, { mode: 0o755 }), { executablePath: wrap, headless: true }) : { channel: 'chrome', headless: true });
  let browser = await launch(0);
  const out = { when: new Date().toISOString(), games: GAMES, from: FROM, skills: SKILLS, hardpicks: HARDPICKS, worker: WORKER, timeoutMs: TIMEOUT, busyProcesses: BUSY, chromeQosUnderContention: QOS, chrome: browser.version(), results: [], calibration: {} };
  const sh = c => { try { return execSync(c, { encoding: 'utf8' }).trim(); } catch (e) { return '?'; } };
  out.hardware = { cpu: sh('sysctl -n machdep.cpu.brand_string'), logicalCpus: os.cpus().length, physical: sh('sysctl -n hw.physicalcpu'), ramGB: Math.round(os.totalmem() / 2 ** 30), os: sh('sw_vers -productName') + ' ' + sh('sw_vers -productVersion'), node: process.version };
  console.log(JSON.stringify(out.hardware), 'Chrome', out.chrome);

  { const pg = await browser.newPage(); await pg.goto(url); out.calibration.unloaded = await pg.evaluate(() => calibrate(7)); await pg.close(); console.log('unloaded calibration', JSON.stringify(out.calibration.unloaded)); }
  for (const load of LOADS) {
    if (load === 'contention') { await browser.close(); browser = await launch(QOS); startBusy(BUSY); }
    await new Promise(r => setTimeout(r, 1500));
    const page = await browser.newPage(); page.setDefaultTimeout(0); await page.goto(url);
    out.calibration[load] = await page.evaluate(() => calibrate(7)); console.log(load, 'calibration', JSON.stringify(out.calibration[load]));
    for (const key of BOARDS) {
      const { board, n } = BOARD[key], acc = { sync: [], async: [] }, lat = [], block = [], syncBlock = [], stats = { calls: 0, ok: 0, timeouts: 0, errors: 0, fallbacks: 0, late: 0 };
      let msA = 0, msS = 0, heapMax = 0; const t0 = Date.now();
      for (const mode of ['sync', 'async']) {
        await page.evaluate(a => init(a), { board, timeoutMs: TIMEOUT, skills: SKILLS, hardpicks: HARDPICKS, worker: WORKER ? WORKER_URL : null });
        for (let from = FROM; from < FROM + GAMES; from += CHUNK) {
          const r = await page.evaluate(a => runChunk(a), { from, to: Math.min(FROM + GAMES, from + CHUNK), n, mode });
          acc[mode].push(...r.res); console.log(`  ${load} ${key} ${mode}: ${acc[mode].length}/${GAMES} games, ${((Date.now() - t0) / 1000).toFixed(0)} s, load ${os.loadavg().map(x => x.toFixed(1)).join('/')}`);
          if (mode === 'sync') { syncBlock.push(...r.syncBlock); msS += r.ms; }
          else { lat.push(...r.lat); block.push(...r.block); msA += r.ms; for (const k in stats) stats[k] += r.stats[k]; if (r.heapMB) heapMax = Math.max(heapMax, r.heapMB); }
        }
      }
      const S = acc.sync, A = acc.async;
      const same = S.filter((x, i) => x.hash === A[i].hash).length, sameWinner = S.filter((x, i) => x.winner === A[i].winner).length;
      const me = i => (FROM + i) % n; // the paired seat of game `seed = FROM + i`: seed % n, as in tycoon-bots/test/strategic.js
      const d = S.map((x, i) => (A[i].winner === me(i) ? 1 : 0) - (x.winner === me(i) ? 1 : 0));
      const row = { load, key, board, players: n, games: GAMES, finishedSync: S.filter(x => x.over).length, finishedAsync: A.filter(x => x.over).length,
        decisionsAsync: stats.calls, mainBlockingMs: q3(block), workerResponseMs: q3(lat), syncDecideMs: q3(syncBlock), stats,
        refusedActions: A.reduce((a, x) => a + x.rejected, 0), refusedActionsSync: S.reduce((a, x) => a + x.rejected, 0), staleSeenByHarness: A.reduce((a, x) => a + x.stale, 0),
        identicalGames: same, sameWinner, pairedWinDiffSeatPP: wilsonLift(d), wallSecAsync: msA / 1000, wallSecSync: msS / 1000, heapMaxMB: heapMax };
      if (SKILLS) { // skills-ON evidence: which skills were picked / used in the games, and the identical count with its list of differing seeds
        const cov = {}, gamesWith = a => a.filter(x => Object.keys(x.tel).length).length;
        for (const g of A) { g.picks.forEach(pk => pk.forEach(id => { (cov[id] = cov[id] || { picked: 0, use: 0, trigger: 0, blocked: 0, wasted: 0 }).picked++; })); for (const id in g.tel) for (const k in g.tel[id]) (cov[id] = cov[id] || { picked: 0, use: 0, trigger: 0, blocked: 0, wasted: 0 })[k] += g.tel[id][k]; }
        const tot = k => Object.values(cov).reduce((a, c) => a + c[k], 0);
        row.skills = { gamesWithUse: gamesWith(A), uses: tot('use'), triggers: tot('trigger'), blocked: tot('blocked'), wasted: tot('wasted'), usesSync: S.reduce((a, x) => a + Object.values(x.tel).reduce((b, c) => b + c.use, 0), 0),
          idsPicked: Object.keys(cov).filter(id => cov[id].picked).length, idsUsed: Object.keys(cov).filter(id => cov[id].use).length, coverage: cov,
          differingSeeds: S.map((x, i) => (x.hash === A[i].hash ? 0 : FROM + i)).filter(Boolean) };
      }
      out.results.push(row); if (arg('out', null)) fs.writeFileSync(arg('out', null), JSON.stringify(out, null, 2)); // partial results survive a later failure
      console.log(`${load} ${key}: ${((Date.now() - t0) / 1000).toFixed(0)} s | block p50/95/99 ${row.mainBlockingMs.p50.toFixed(2)}/${row.mainBlockingMs.p95.toFixed(2)}/${row.mainBlockingMs.p99.toFixed(2)} ms | worker ${row.workerResponseMs.p50.toFixed(2)}/${row.workerResponseMs.p95.toFixed(2)}/${row.workerResponseMs.p99.toFixed(2)} ms | timeouts ${stats.timeouts} errors ${stats.errors} fallbacks ${stats.fallbacks} late ${stats.late} | refused ${row.refusedActions} | identical ${same}/${GAMES}` + (SKILLS ? ` | skills: uses ${row.skills.uses} in ${row.skills.gamesWithUse} games, ids used ${row.skills.idsUsed}/${row.skills.idsPicked} picked` : ''));
    }
    await page.close(); stopBusy();
  }
  await browser.close(); srv.close(); try { fs.unlinkSync(wrap); } catch (e) {}
  const o = arg('out', null); if (o) fs.writeFileSync(o, JSON.stringify(out, null, 2));
})().catch(e => { console.error(e); stopBusy(); process.exit(1); });
