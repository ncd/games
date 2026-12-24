// Skill sandbox scenarios (tycoon-skills/sandbox.js, pure half), no browser. For every scenario of every skill on every board (and every foe as the primary target):
// the scenario builds from real preconditions, runs through the real engine (use / dice / run phases, computer turns through botAct) and
// its expectation holds (steps with outcome use / effect / end / blocked / reflected, or "must not happen", or "the skill is dimmed"); the use counters reset so it can be used again.
//   node tycoon-skills/test/sandbox.js [tycoon-hex | tycoon2:square | tycoon2:hex] [skill id]
'use strict';
const path = require('path');
const K = require('../skills.js');
const SB = require('../sandbox.js');
const BOARDS = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
const ONLY = process.argv[3] || null;
let bad = 0, checks = 0, scen = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const load = board => { const [dir, map] = board.split(':'), mod = require(path.join('..', '..', dir, 'engine.js')); return dir === 'tycoon-hex' ? mod : mod.forMap(map); };

ok(SB.IDS.length === 25 && K.REGISTRY.ids.every(id => SB.SCENARIOS[id]), 'a scenario list for each of the 25 skills');
for (const id of SB.IDS) {
  const L = SB.SCENARIOS[id].list;
  ok(L.length >= 3 && L.length <= 12, `${id}: ${L.length} scenarios (3..12)`);
  ok(new Set(L.map(s => s.key)).size === L.length, `${id}: scenario keys are unique`);
  for (const s of L) ok(s.title && s.see && ['use', 'dice', 'run', 'limit'].includes(s.mode) && (s.mode === 'limit' ? s.why : (s.expect || s.expectNot || s.check)), `${id}/${s.key}: title, one-line "what you should see", a mode and an expectation (or a reason for a dimmed button)`);
}

for (const board of BOARDS) {
  const T = load(board), W = `[${board}] `;
  const mkEnv = () => { const log = []; const ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0, onCommit: ev => log.push(ev) }); return { T, K, ctl, log }; };
  for (const id of SB.IDS) {
    if (ONLY && id !== ONLY) continue;
    for (const sc of SB.SCENARIOS[id].list) {
      const tag = `${W}${id}/${sc.key}: `;
      // the Team scenarios of the square board: 4 players only, fine; primary foe 1, 2, 3 (a foe seat only)
      for (const p of [1, 2, 3]) {
        scen++;
        try {
          const env = mkEnv(), b = SB.build(env, id, { key: sc.key, primary: p });
          if (p === 1) {
            ok(b.G.skillsOn && b.G.skills.pl[0].ids.includes(id), tag + 'the skill is granted to me');
            ok(b.G.mode === ((sc.team !== undefined ? sc.team : K.REGISTRY.byId[id].teamOnly) ? 'team' : 'solo'), tag + 'mode');
          }
          const r = SB.execute(env, b);
          ok(!r.bad.length, `${tag}(primary ${p}) ${r.bad.join('; ')} | steps: ${r.steps.map(s => s.k + (s.id ? ':' + s.id + ':' + (s.outcome || '') + (s.what ? ':' + s.what : '') + (s.reflected ? ':refl' : '') + (s.blocked ? ':' + s.blocked : '') : '')).join(' ').slice(0, 260)}`);
          // unlimited uses: after the scenario the counters can be reset
          if (p === 1 && !sc.keepUses) { SB.resetUses(b.G); ok(Object.keys(b.G.skills.pl[0].used).length === 0, tag + 'counters reset'); }
        } catch (e) { ok(false, `${tag}(primary ${p}) threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
      }
    }
  }
}
console.log(`${scen} scenario runs, ${checks - bad}/${checks} checks passed${bad ? ', ' + bad + ' FAILED' : ''}`);
process.exit(bad ? 1 : 0);
