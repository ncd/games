// Team Mode (roadmap T1 + T3): isFoe / teamOf / assignTeams; Cơ Hội targets and every character ability that hits
// "đối thủ" never hit a teammate; no rent and no takeover between teammates; team wins (last team standing, richest
// team at the round limit, per-player monopoly); gifts to a teammate capped per lap; solo games keep isFoe = a !== b.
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
    case 'destroy': return [[st.s, st.o]];
    case 'pay': return st.why === 'rent' || st.why === 'revenge' ? [[st.s, st.to]] : [];
    case 'takeover': case 'hack': case 'takeoverOffer': return st.o !== undefined ? [[st.s, st.o]] : [];
    case 'rentX2': return [[st.s, st.payer]];
    case 'lawyer': return [[st.s, st.by]];
  }
  return [];
};
const cases = [['tycoon-hex', H, n => H.withBalance(n)], ['tycoon2:hex', E.forMap('hex'), n => E.forMap('hex', n)], ['tycoon2:square', E.forMap('square'), n => E.forMap('square', n)]];
for (const [name, base, mk] of cases) {
  const T = mk({ POLICE_CHANCE: 1, WIZARD_CHANCE: 1 }); // more interactions to check
  const counts = [base.NS >= 8 ? 4 : null, base.NS >= 8 ? 6 : null, base.NS >= 8 ? 8 : null, 4].filter(Boolean);
  let foeHits = 0, games = 0, allyVisits = 0;
  const kinds = {}, wins = {};
  for (let seed = 1; seed <= 12; seed++) {
    const n = counts[seed % counts.length], chars = [];
    for (let k = 0; k < n; k++) chars.push(HOSTILE[(seed + k) % HOSTILE.length]);
    const seats = botSeats(T, n, chars);
    let teamOf = null;
    const r = runGame(T, { seed, seats, opts: { mode: 'team', mortOn: true, aucOn: true }, onCommit: (ev, G) => {
      teamOf = teamOf || (s => G.seats[s].team);
      for (const st of ev.steps || []) {
        if (st.k === 'norent' && st.ally) { allyVisits++; if (teamOf(st.s) !== teamOf(st.o)) fail(`${name} seed ${seed}: ally visit between foes`); }
        if (st.k === 'takeoverOffer' && teamOf(st.s) === teamOf(T.SQ[st.i] && G.props[st.i].owner)) fail(`${name} seed ${seed}: takeover offer on a teammate's city`);
      }
      for (const st of ev.steps || []) for (const [a, b] of pairsOf(st)) {
        if (a === b) continue;
        if (teamOf(a) === teamOf(b)) fail(`${name} seed ${seed}: ${st.k} between teammates ${a} and ${b}`);
        else { foeHits++; kinds[st.k] = (kinds[st.k] || 0) + 1; }
      }
    } });
    games++;
    // team win
    const G = r.G;
    if (r.phase !== 'over') { fail(`${name} seed ${seed}: team game did not finish`); continue; }
    ok(Number.isInteger(G.winTeam) && G.winTeam === G.seats[G.winner].team, `${name} seed ${seed}: winTeam ${G.winTeam} / winner ${G.winner}`);
    wins[G.winHow] = (wins[G.winHow] || 0) + 1;
    if (G.winHow === 'last') ok(T.active(G).every(v => G.seats[v].team === G.winTeam), `${name} seed ${seed}: 'last' win but another team is still in`);
    if (G.winHow === 'rich') { const rk = T.teamRanking(G); ok(rk[0].team === G.winTeam && rk[0].worth >= rk[1].worth, `${name} seed ${seed}: 'rich' win not the richest team`); }
  }
  ok(foeHits > 20, `${name}: only ${foeHits} foe interactions seen, test too weak`);
  ok(allyVisits > 5, `${name}: only ${allyVisits} visits to a teammate's land seen, test too weak`);
  console.log(`${name}: ${games} team games, ${foeHits} hostile effects / rents all on foes, ${allyVisits} free visits to teammates; wins ${JSON.stringify(wins)} (${Object.entries(kinds).map(([k, v]) => k + ' ' + v).join(', ')})`);
}
// 3. gifts: capped between teammates (10% V0 per lap of the giver), free between foes and in solo
for (const [name, T] of [['tycoon-hex', H], ['tycoon2:square', E.forMap('square')]]) {
  const G = T.freshGame(botSeats(T, 4), 25, 'base', { mode: 'team' }), ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 });
  ctl.setG(G);
  const cap = Math.round(T.START_CASH * T.TEAM_GIFT_CAP / 10) * 10, give = (s, to, amt) => { const q = G.seq; ctl.doGift(s, to, amt); return G.seq !== q; };
  const small = T.GIFTS.filter(a => a <= cap);
  let sent = 0;
  for (const a of [...small].reverse()) while (sent + a <= cap && give(0, 2, a)) sent += a;
  ok(sent > 0 && cap - sent < Math.min(...T.GIFTS), `${name}: gave ${sent} of the ${cap} cap`);
  ok(!give(0, 2, Math.min(...T.GIFTS)), `${name}: a gift over the teammate cap was accepted`);
  ok(give(0, 1, 500), `${name}: gift to a foe refused`);
  G.pl[0].laps++;
  ok(give(0, 2, Math.min(...T.GIFTS)), `${name}: cap did not reset on the next lap`);
  const S = T.freshGame(botSeats(T, 4), 25, 'base', {}); ctl.setG(S);
  let n = 0; for (let k = 0; k < 4; k++) { const q = S.seq; ctl.doGift(0, 2, 500); if (S.seq !== q) n++; }
  ok(n === 4, `${name}: solo gifts limited (${n}/4)`);
  ctl.stop();
  console.log(`${name}: teammate gift cap ${cap} per lap OK`);
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
