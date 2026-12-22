// Team Mode, ally / foe (roadmap T1): isFoe / teamOf / assignTeams, Cơ Hội targets and every character ability
// that hits "đối thủ" never hit a teammate; solo games are unchanged (isFoe = a !== b).
// Rent / takeover between teammates and team wins are T3 (not checked here).
const { runGame, botSeats } = require('../balance/runner.js');
const H = require('../tycoon-hex/engine.js'), E = require('../tycoon2/engine.js');
let bad = 0;
const fail = m => { bad++; if (bad < 25) console.log('FAIL', m); };
const ok = (c, m) => { if (!c) fail(m); };

// 1. helpers
{
  const seats = botSeats(H, 6);
  H.assignTeams(seats);
  ok(seats.slice(0, 6).map(x => x.team).join('') === '012012', 'interleaved teams for 6 players: ' + seats.map(x => x && x.team).join(''));
  const s4 = botSeats(H, 4); H.assignTeams(s4);
  ok(s4.slice(0, 4).map(x => x.team).join('') === '0101', 'interleaved teams for 4 players');
  const s8 = botSeats(H, 8); s8[1].team = 0; s8[0].team = 1; H.assignTeams(s8);
  ok(s8[0].team === 1 && s8[1].team === 0, 'assignTeams keeps teams already set');
  const G = H.freshGame(botSeats(H, 4), 25, 'base', { mode: 'team' });
  ok(G.mode === 'team', 'G.mode team');
  ok(!H.isFoe(G, 0, 2) && !H.isFoe(G, 1, 3) && H.isFoe(G, 0, 1) && H.isFoe(G, 1, 2) && !H.isFoe(G, 0, 0), 'isFoe matrix (teams 0101)');
  const S = H.freshGame(botSeats(H, 4), 25, 'base', {});
  ok(S.mode === 'solo' && H.isFoe(S, 0, 2) && H.teamOf(S, 0) === -1, 'solo: everyone else is a foe');
  // card targets: a teammate's city is never offered, a foe's is
  const c0 = H.CITIES[0], c1 = H.CITIES[1], c2 = H.CITIES[2];
  G.props[c0].owner = 0; G.props[c0].lv = 2; G.props[c1].owner = 2; G.props[c1].lv = 2; G.props[c2].owner = 1; G.props[c2].lv = 2;
  for (const kind of ['swapTheirs', 'forceSell', 'destroy', 'plague', 'blackout']) {
    const o = H.pickOptsOf(G, 0, kind);
    ok(!o.includes(c1) && o.includes(c2) && !o.includes(c0), `${kind}: options ${o} (teammate city ${c1}, foe city ${c2})`);
  }
}

// 2. full games in Team Mode: no hostile ability ever hits a teammate
const HOSTILE = ['police', 'robber', 'robin', 'insurer', 'cashier', 'wizard', 'journalist', 'architect', 'lawyer', 'hacker'];
const pairsOf = st => {
  switch (st.k) {
    case 'arrest': case 'rob': case 'pull': return [[st.s, st.v]];
    case 'premium': return st.from.map(([v]) => [st.s, v]);
    case 'taxCut': return [[st.s, st.from]];
    case 'news': return [[st.s, st.by]];
    case 'scoop': return [[st.s, st.o]];
    case 'plague': case 'blackout': case 'swap': case 'forceSell': return [[st.s, st.o]];
    case 'destroy': return st.rev ? [] : [[st.s, st.o]]; // Kẻ Báo Thù (rev) follows rent, which is T3
    case 'lawyer': return [[st.s, st.by]];
  }
  return [];
};
const cases = [['tycoon-hex', H, n => H.withBalance(n)], ['tycoon2:hex', E.forMap('hex'), n => E.forMap('hex', n)], ['tycoon2:square', E.forMap('square'), n => E.forMap('square', n)]];
for (const [name, base, mk] of cases) {
  const T = mk({ POLICE_CHANCE: 1, WIZARD_CHANCE: 1 }); // more interactions to check
  const counts = [base.NS >= 8 ? 4 : null, base.NS >= 8 ? 6 : null, base.NS >= 8 ? 8 : null, 4].filter(Boolean);
  let foeHits = 0, games = 0;
  const kinds = {};
  for (let seed = 1; seed <= 12; seed++) {
    const n = counts[seed % counts.length], chars = [];
    for (let k = 0; k < n; k++) chars.push(HOSTILE[(seed + k) % HOSTILE.length]);
    const seats = botSeats(T, n, chars);
    let teamOf = null;
    runGame(T, { seed, seats, opts: { mode: 'team', mortOn: true, aucOn: true }, onCommit: (ev, G) => {
      teamOf = teamOf || (s => G.seats[s].team);
      for (const st of ev.steps || []) for (const [a, b] of pairsOf(st)) {
        if (a === b) continue;
        if (teamOf(a) === teamOf(b)) fail(`${name} seed ${seed}: ${st.k} between teammates ${a} and ${b}`);
        else { foeHits++; kinds[st.k] = (kinds[st.k] || 0) + 1; }
      }
    } });
    games++;
  }
  ok(foeHits > 20, `${name}: only ${foeHits} foe interactions seen, test too weak`);
  console.log(`${name}: ${games} team games, ${foeHits} hostile effects all on foes (${Object.entries(kinds).map(([k, v]) => k + ' ' + v).join(', ')})`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
