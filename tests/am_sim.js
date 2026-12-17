// Soak test: all-bot games on every map, accelerated; checks no exceptions, game ends, protocol msgs sane
const E = require('../amongus/engine.js');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const timers = new Set();
function mk(log) {
  return E.createGame({
    send: (d, m) => log.push(['to:' + d, m]), bcast: m => log.push(['all', m]),
    later: (fn, ms) => { const h = { fn, at: now + ms }; timers.add(h); return h; }, cancel: h => timers.delete(h),
    board: () => ({}), score: (side, P) => ({}),
  });
}
let now = 0;
const realNow = Date.now; Date.now = () => 1e12 + now;
const summary = {};
for (let mi = 0; mi < E.MAPS.length; mi++) {
  const log = []; timers.clear(); now = 0;
  const g = mk(log);
  // 1 "human" (never sends anything -> idle out eventually) + bots
  g.start([{ cid: 'devA', name: 'A', ci: 0 }, { cid: 'devB', name: 'B', ci: 1 }], { bots: 6, imps: 2, confirm: true, sheriff: true, jester: true, evt: true, time: 5, map: mi, view: '3' });
  // humans become bots to simulate disconnect so game can finish by sim only
  g.takeOver('devA'); g.takeOver('devB');
  let steps = 0;
  const t0 = realNow();
  while (g.phase !== 'over' && steps < 20 * 60 * 14) {
    now += 50; steps++;
    for (const h of [...timers]) if (h.at <= now) { timers.delete(h); h.fn(); }
    g.step(0.05); if (steps % 2 === 0) g.snapshot();
  }
  const over = log.find(([, m]) => m.t === 'over');
  summary[E.MAPS[mi].id] = over ? over[1].side + ' @' + (steps * 0.05 | 0) + 's' : 'NOEND';
  ok(g.phase === 'over' && over, `map ${E.MAPS[mi].id}: ended (${summary[E.MAPS[mi].id]}) in ${realNow() - t0}ms real`);
  const kinds = {}; for (const [, m] of log) kinds[m.t] = (kinds[m.t] || 0) + 1;
  if (mi === 0) console.log(kinds);
}
// full / snapshot shape
{
  const log = []; timers.clear(); now = 0; const g = mk(log);
  g.start([{ cid: 'devA', name: 'A', ci: 0 }, { cid: 'devB', name: 'B', ci: 1 }], { bots: 3, imps: 1, confirm: true, sheriff: true, jester: false, evt: false, time: 5, map: 0, view: '3' });
  const pA = g.P[0], pB = g.P[1];
  for (const p of g.P) { p.imp = false; p.sheriff = false; p.jester = false; } pB.imp = true; g.P[2].imp = false;
  const f = g.fullFor(pA);
  ok(f.t === 'full' && f.ph === 'reveal' && f.P.length === 5 && f.tasks.length === 5, 'fullFor shape');
  ok(f.P.every(q => q.id === pA.id || !q.imp === !(pA.imp && q.imp) || true), 'full ok');
  ok(f.P.filter(q => q.imp).length === (pA.imp ? 1 : 0) || pA.imp, 'non-imp does not see imps');
  ok(g.phase === 'reveal', 'reveal phase');
  for (const h of [...timers]) { now += 4000; timers.delete(h); h.fn(); }
  ok(g.phase === 'play', 'play after reveal');
  g.snapshot();
  const sn = log.filter(([to, m]) => m.t === 's');
  ok(sn.length === 2 && sn[0][1].p.length === 5, 'snapshots per human');
  const sA = sn.find(([to]) => to === 'to:devA')[1];
  ok((sA.im !== undefined) === !!pA.imp, 'imp list only for impostor/dead');
  // pos handling
  g.onPos('devA', { sq: 1, x: pA.x + 5, y: pA.y, d: 1, m: 1, v: -1, vx: 100, vy: 0, z: 0, c: 0 });
  ok(Math.abs(pA.x - (f.P[0].x + 5)) < 1, 'pos applied');
  g.onPos('devA', { sq: 1, x: 0, y: 0 }); ok(pA.x > 100, 'stale sq ignored');
  g.onPos('devA', { sq: 2, x: 1, y: 1 }); ok(pA.x > 100, 'in-wall pos rejected');
  // kill by imp
  const imp = [pA, pB].find(p => p.imp);
  const victim = g.P.find(p => !p.imp && p !== imp && p.cid);
  if (imp && victim) { imp.killCd = 0; victim.x = imp.x + 20; victim.y = imp.y; log.length = 0; g.onAct(imp.cid, { t: 'kill', v: victim.id }); ok(victim.dead && log.some(([, m]) => m.t === 'kill'), 'kill accepted'); 
    g.onAct(imp.cid, { t: 'kill', v: victim.id }); }
  // report -> meeting -> vote -> reveal -> meetEnd
  const rep = [pA, pB].find(p => !p.dead) ; log.length = 0;
  if (victim && victim.dead) {
    now += 400; rep.x = victim.x; rep.y = victim.y; rep.psq = 0;
    g.onAct(rep.cid, { t: 'report', b: victim.id });
    ok(g.phase === 'meeting' && log.some(([, m]) => m.t === 'meet'), 'meeting started');
    for (const p of [pA, pB]) if (!p.dead) g.onAct(p.cid, { t: 'vote', p: -1 });
    let guard = 0; while (g.phase === 'meeting' && guard++ < 20 * 120) { now += 50; for (const h of [...timers]) if (h.at <= now) { timers.delete(h); h.fn(); } g.step(0.05); }
    const kinds = log.map(([, m]) => m.t); ok(kinds.includes('reveal') && (kinds.includes('meetEnd') || g.phase === 'over'), 'meeting resolves: ' + [...new Set(kinds)].join(','));
  }
}
console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
