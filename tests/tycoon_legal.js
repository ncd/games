// legalActions(G, s) + createController({ decide }): a decide hook plays computer seats through apply();
// legalActions must list exactly the actions the rules accept (checked on copies of real game states), a random
// legal player must never be refused and games must still finish; without decide the built-in computer plays.
// usage: node tests/tycoon_legal.js [tycoon-hex | tycoon2:square | tycoon2:hex]   (default: all three)
const { runGame, botSeats } = require('../balance/runner.js');
const { makeRng } = require('../balance/rng.js');
const games = process.argv[2] ? [process.argv[2]] : ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
let bad = 0;
const fail = m => { bad++; if (bad < 20) console.log('FAIL', m); };
const load = game => { const [dir, map] = game.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };

// every action shape the rules know, for any seat state (superset of what can be legal)
function universe(T, skills) {
  const a = [{ t: 'roll' }, { t: 'roll', par: 'even' }, { t: 'roll', par: 'odd' }, { t: 'jailpay' }, { t: 'jailcard' }, { t: 'buyTour' }, { t: 'takeover' }, { t: 'skip' },
    { t: 'pickSkip' }, { t: 'end' }, { t: 'pay' }, { t: 'bankrupt' }, { t: 'repay' }, { t: 'payDefer' }];
  for (let lv = 1; lv <= 5; lv++) a.push({ t: 'buy', lv });
  for (const choice of ['even', 'odd', 'double']) a.push({ t: 'casino', choice });
  a.push({ t: 'spy', k: 0 }, { t: 'spy', k: 1 });
  for (let i = 0; i < T.N; i++) a.push({ t: 'pick', i }, { t: 'sell', i }, { t: 'mortgage', i }, { t: 'redeem', i }, { t: 'auction', i });
  for (const amt of T.LOAN_PKGS) a.push({ t: 'borrow', amt });
  // optional skills (S2-C): every shape of every skill the engine wires, plus the ones it must not accept yet
  // the dice step (S2-D): { t: 'go' } and the skills with an `opt` (Thiên Cơ +-1, Ngục Trung 0..maxExtra, one past the range too)
  if (skills) a.push({ t: 'go' });
  if (skills) for (const id of [...T.SKILLS_WIRED, 'hoathach', 'kimdan']) { a.push({ t: 'skill', id }); for (let o = -1; o <= 4; o++) a.push({ t: 'skill', id, opt: o }); for (let k = 0; k < T.NS; k++) a.push({ t: 'skill', id, target: k }); for (let i = 0; i < T.N; i++) a.push({ t: 'skill', id, i }); }
  // S7: Diệu Thủ names a foe and the card type to take (opt is a string), plus a type that does not exist
  if (skills) for (let k = 0; k < T.NS; k++) for (const c of ['free', 'half', 'shield', 'jail', 'parity', 'xx']) a.push({ t: 'skill', id: 'dieuthu', target: k, opt: c });
  return a;
}
const key = a => JSON.stringify(a);
// does the rule engine accept action a for seat s in state G? (on a deep copy, timers disabled)
function accepted(T, G, s, a) {
  const g = JSON.parse(JSON.stringify(G)), ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 });
  ctl.setG(g);
  const seq = g.seq;
  try { ctl.apply(s, a); } catch (e) { fail('apply threw ' + key(a) + ': ' + e.message); }
  ctl.stop();
  return g.seq !== seq;
}

for (const game of games) {
  const T = load(game), baseOpts = { mortOn: true, aucOn: true, loanOn: true };
  let checked = 0, decisions = 0, rejected = 0, finished = 0, empty = 0, allyChecked = 0;
  const kinds = new Set();
  // seeds 1-10: skills off (as before); seeds 11-16: skills on, every seat holds two skills the engine wires, so skill actions are listed and played;
  // seeds 17-18 (S9): Team Mode, skills on, every seat holds Tâm Hữu (a Team skill, operand = the teammate) and one other wired skill
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]) {
    const withSkills = seed > 10, team = seed > 16, opts = Object.assign(withSkills ? { skills: true } : {}, team ? { mode: 'team' } : {}, baseOpts), U = universe(T, withSkills);
    const pick = makeRng('legal/' + seed);
    let sampled = 0;
    const decide = (G, s, legal) => {
      decisions++;
      if (!legal.length) { empty++; return null; }
      // compare with the rules on a sample of states (exact set equality)
      // (a Team game also checks every state that lists Tâm Hữu, up to 5: no random draw decides it, so the other streams are untouched)
      const ally = team && allyChecked < 5 * (seed - 16) && legal.some(a => a.id === 'tamhuu');
      if (ally || sampled < (withSkills ? 10 : 60) && pick.random('check') < (withSkills ? 0.2 : 0.35)) {
        if (ally) allyChecked++; else sampled++;
        checked++;
        const want = new Set(legal.map(key)), got = new Set(U.filter(a => accepted(T, G, s, a)).map(key));
        for (const k of want) if (!got.has(k)) fail(`${game} seed ${seed} step ${G.step}: listed but refused ${k}`);
        for (const k of got) if (!want.has(k)) fail(`${game} seed ${seed} step ${G.step}: accepted but not listed ${k}`);
      }
      // random legal player, but finish turns often enough for games to end
      const sk = legal.filter(a => a.t === 'skill');
      if (sk.length && pick.random('skill') < 0.5) { kinds.add('skill'); return sk[Math.floor(pick.random('which') * sk.length)]; }
      const pref = legal.filter(a => ['roll', 'end', 'buy', 'buyTour', 'pick', 'skip', 'pay', 'spy', 'casino', 'jailpay'].includes(a.t));
      const pool = pref.length && pick.random('mix') < 0.9 ? pref : legal;
      const a = pool[Math.floor(pick.random('choice') * pool.length)];
      kinds.add(a.t);
      return a;
    };
    const seats = botSeats(T, team ? 4 : 2 + (seed % Math.min(5, T.NS - 1)));
    if (team) { const wired = T.SKILLS_WIRED.filter(id => !T.SKILLS.byId[id].teamOnly); seats.forEach((x, k) => { if (x) x.skills = ['tamhuu', wired[(seed + k) % wired.length]]; }); }
    else if (withSkills) { const wired = T.SKILLS_WIRED.filter(id => !T.SKILLS.byId[id].teamOnly); seats.forEach((x, k) => { if (x) x.skills = [wired[(seed + k) % wired.length], wired[(seed + k + 3) % wired.length]]; }); }
    const r = runGame(T, { seed, seats, opts, decide, onReject: (s, a) => { rejected++; fail(`${game} seed ${seed}: decide action refused ${key(a)}`); } });
    if (r.phase === 'over') finished++;
  }
  if (finished < 18) fail(`${game}: only ${finished}/18 random-legal games finished`);
  if (!allyChecked) fail(`${game}: Tâm Hữu was never listed in a checked state of the Team games`);
  if (empty) fail(`${game}: ${empty} decisions with no legal action`);
  // without decide: the built-in computer, same game as before for a seed
  const seats = botSeats(T, 4);
  if (runGame(T, { seed: 7, seats, opts: baseOpts }).hash !== runGame(T, { seed: 7, seats, opts: baseOpts, decide: null }).hash) fail(`${game}: decide: null changed the built-in computer's game`);
  console.log(`${game}: ${decisions} decisions, ${checked} states checked against the rules, ${rejected} refused, ${finished}/18 finished (8 with skills on, 2 in Team Mode with ${allyChecked} Tâm Hữu states checked); action kinds used: ${[...kinds].sort().join(' ')}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
