#!/usr/bin/env node
// Skill simulation with the base bots (roadmap B0, harness part of S2-H): all-computer games with the optional skills on, Solo and Team Mode, on every board,
// played by today's computer (builtin = Thường), the strategic bot as it is, and the Lab personalities (random is the fuzz player). Every game is checked against
// invariants while it is played, and over many games the skills are checked for coverage (each wired skill fires, is blocked and is wasted at least once).
//
//   node balance/skillsim.js --games 300 --seed 1 [--boards tycoon-hex,tycoon2:square,tycoon2:hex] [--modes solo,team] [--policies builtin,random,..]
//                            [--max-players 6] [--max-round 25] [--workers N] [--legal-samples K] [--determinism K] [--json file] [--require-coverage]
//   node balance/skillsim.js --seed 1 --game 17 [same options]          plays game 17 again and prints every violation and the plan (replay of one seed)
//   npm run balance:skills -- <options>
//
//   --games n            games to play (indices 0..n-1; the plan of game i is a pure function of seed and i)         default 120
//   --boards / --modes   boards and modes cycled over the games (Team Mode needs 4 / 6 / 8 players: the board's TEAM_SIZES)    default all three boards, solo,team
//   --policies a,b,..    seat policies (balance/policies.js specs); game k plays one policy on every seat or, one game in len + 1, a mix of them
//   --flavors a,b        pick flavors cycled over the games: all, dense, engine, mirror, dice, debt (ENG-5: Hoãn Nợ with a debt-flow skill on every seat), ctrl (ENG-7: Điều Khiển on every seat)   default all,dense,engine,all,mirror,dice
//   --max-players n      largest Solo table                                                                       default 6
//   --workers n          worker threads (0 / 1 = in this thread); the games and their hashes do not depend on it   default 1 (the V9 benchmark shares the CPUs)
//   --legal-samples k    states per game where the engine's accepted actions are compared with legalActions (exact set equality, skills on)   default 1
//   --determinism k      play every k-th game a second time and compare the hash (0 = never)                      default 0 (the library test does it itself)
//   --max-commits n / --max-ms n   per game: more commits or milliseconds than this is a `stuck` violation (a broken limit must not hang the run)   default 40000 / 60000
//   --json file          write the full result (games, violations, coverage) as JSON
//   --require-coverage   exit 1 when a wired skill misses a coverage cell (default: only invariant violations fail the run)
// Exit code: 0 all invariants held, 1 a violation (an engine bug, or a bug of this checker), 2 usage error.
//
// Per game (violation codes): throw (the game threw), refused (a decide action the rules refused), unfinished, cash (negative / not an integer),
// money-class (skill money step of an unknown shape), money-sum (a skill's money does not add up), money-tele (step money differs from the telemetry value),
// money-pure (a commit made only of skill steps changed the cash differently from its money fields), money-10 (skill money not a multiple of 10),
// limit (uses over the limit of the skill: match / lap / group, once per turn for a replace-the-roll skill), picks (picks changed), mark (a mark over its maximum, expired
// but still there, or longer than its parameters), sealed-use (a sealed seat used a skill), locked-buy (a locked seat bought / built / took over), orphan (a trap or ward
// whose owner no longer owns the square or is out), trap-expired, hot-end / hot-kept / hot-lost / hot-new / hot-state (Sốt Đất: a mark leaves only with an end step; a foe's stop uses it up, nothing else does; a new mark has its use step; no `until`, one per owner, never on a mortgaged square), fullsale (the fullSale mark outside its debt step), tele-use (use steps and use telemetry differ),
// money-ledger (an amount a step declares, skill money or a sale, was not written to that player's cash in the commit, to the unit), stuck (more commits / time than allowed),
// window (an active skill used outside its window / step / first-roll rule, Ngục Trung without leaving Côn Đảo), target (a skill aimed at a non-foe, or at a foe in Côn Đảo whose cash is not above the exit fee; Hoán Đổi at any jailed foe, ENG-8), semantic (Súc Địa moved
// another number of squares than asked, Di Hình did not swap the squares, Diệu Thủ did not move exactly its cards, a sale paid another price than 50 % / the fullSale rate).
// invisible (Tàng Hình, ENG-3: a seat that is invisible on its own turn is touched by a rent, tax, toll, trap, ward, lock, salary cut, rent mark, takeover, Côn Đảo or card fine; an invisible step on another seat's turn; a zen mark past its move turns).
// limit is also counted from the step log alone (use / effect steps per seat, skill, match / lap / group), not only from the counters the engine writes.
// defer (Hoãn Nợ, ENG-5: the pending-debt life cycle read from the steps: a deferral without a pay / debt / sale of the same debt, the creditor paid at the grant or twice, a paid / due / expired step without a pending debt,
// a debt that falls due before its turn or is still pending after it (frozen turns excepted), a pending mark that differs from what the steps say, a sealed seat that deferred, a pending debt of a seat that is out),
// ctrl (Điều Khiển, ENG-7: the server threw for a seat that carries no ctrl mark; a seat thrown for in more turns than params.turns (the mark never expires); a ctrl mark with left outside 1..turns or armed outside its holder's own turn; the dice stream drew a power-weighted throw (a `random` draw) in a controlled throw although the decide wrapper sent power 1 on every roll of a controlled seat: the power was honoured),
// legal (legalActions differs from what the rules accept), nondeterministic (same seed, other hash).
'use strict';
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { runGame, botSeats } = require('./runner.js');
const { hash32, makeRng } = require('./rng.js');
const Policies = require('./policies.js');

const ALL_BOARDS = ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
const ALL_POLICIES = ['builtin', 'strategic', 'random', 'aggressive', 'conservative', 'investor', 'tactical', 'team'];
const BASE_OPTS = require('./simulate.js').DEFAULT_OPTS; // the Lab defaults (one definition)
// skills that attack or defend: a share of the games picks only from them, so mirror / shield / wasted-mark cases happen often enough
const DENSE = ['phongtoa', 'dieukhien', 'dinhthan', 'phongan', 'tauhoa', 'tietlo', 'dihinh', 'dieuthu', 'cankhon', 'songlong', 'bequan', 'diavong', 'cuucung'];
// skill money (steps with a `money` field): who may carry it and how it adds up. create = bank money (all entries > 0), transfer = between players (sums to 0),
// lossy = a transfer where the receiver gets less than the payer pays (two entries, [payer, -pay] then [receiver, +recv], 0 < recv <= pay; Đồng Sinh, passRate <= 1),
// redirect = a cut of a bank payment that goes to another player (one positive entry; the salary step shows the net)
const MONEY = { kimdan: 'create', thienhang: 'create', nhatban: 'create', tamlinh: 'create', hoathach: 'create', mailo: 'transfer', dongsinh: 'lossy', tietlo: 'redirect' };
// the passives the engine runs through hooks (they are not in T.SKILLS_WIRED, which lists the skills with an activation)
const HOOKED = ['hoancot', 'kimdan', 'nhatban', 'mailo', 'thienhang', 'tamlinh', 'dongsinh'];
const KINDS = ['use', 'trigger', 'blocked', 'wasted', 'recharge'];
// passives whose effect step is one use of a limited skill by seat `s` (counted from the steps, besides the use counters of the state)
const LIMITED_EFFECT = ['kimdan', 'thienhang', 'nhatban', 'dongsinh'];

const SKSHARE = require('../tycoon-skills/skills.js').share, SKS = require('../tycoon-skills/skills.js');
const loadEngine = board => { const [dir, map] = board.split(':'), mod = require('../' + dir + '/engine.js'); return mod.forMap ? mod.forMap(map) : mod; };
const ENGINES = new Map();
const engineOf = board => { if (!ENGINES.has(board)) ENGINES.set(board, loadEngine(board)); return ENGINES.get(board); };

// ids the coverage is asserted for on this engine: the activations the engine wires plus the hooked passives, and what is neither (listed, never failed)
function wiredOf(T) {
  const wired = [...new Set([...T.SKILLS_WIRED, ...HOOKED])].filter(id => T.SKILLS.byId[id]);
  return { wired, unwired: T.SKILLS.ids.filter(id => !wired.includes(id)) };
}
// which coverage cells exist for a skill: it can be blocked when it is aimed at a foe (a mirror or a shield stops it), it can be wasted when it places a mark on a foe
// (a reflected mark lands on an attacker that carries it already)
// Only a skill the mirror turns back (tag attack.single) and that places a mark can be wasted (the reflected mark lands on an attacker that carries it already); a
// reflected Định Thân / Phong Ấn never is (a seat that carries a freeze or a seal does not get to use a skill), Tẩu Hỏa (debuff.rent) is stopped by a shield only
const WASTEABLE = ['phongtoa', 'tietlo'];
const cellsOf = (T, id) => ({ fire: true, blocked: T.SKILLS.byId[id].target === 'foe', wasted: WASTEABLE.includes(id) });

// ── the plan of a game: a pure function of the config and the index ──
function normalizeCfg(o = {}) {
  const cfg = {
    seed: o.seed === undefined ? 1 : Number(o.seed), games: o.games === undefined ? 120 : Number(o.games),
    boards: o.boards || ALL_BOARDS, modes: o.modes || ['solo', 'team'], policies: o.policies || ALL_POLICIES,
    maxPlayers: o.maxPlayers === undefined ? 6 : Number(o.maxPlayers), maxRound: o.maxRound === undefined ? 25 : Number(o.maxRound),
    legalSamples: o.legalSamples === undefined ? 1 : Number(o.legalSamples), flavors: o.flavors || ['all', 'dense', 'engine', 'all', 'mirror', 'dice'],
    maxCommits: o.maxCommits === undefined ? 40000 : Number(o.maxCommits), maxMs: o.maxMs === undefined ? 60000 : Number(o.maxMs),
  };
  for (const b of cfg.boards) if (!ALL_BOARDS.includes(b)) throw new Error(`unknown board ${b} (known: ${ALL_BOARDS.join(', ')})`);
  for (const m of cfg.modes) if (m !== 'solo' && m !== 'team') throw new Error(`unknown mode ${m}`);
  for (const p of cfg.policies) Policies.parseSpec(p);
  for (const k of ['seed', 'games', 'maxPlayers', 'maxRound', 'legalSamples', 'maxCommits', 'maxMs']) if (!Number.isInteger(cfg[k]) || cfg[k] < 0) throw new Error(`${k} must be an integer >= 0`);
  for (const f of cfg.flavors) if (!['all', 'dense', 'engine', 'mirror', 'dice', 'debt', 'ctrl'].includes(f)) throw new Error(`unknown pick flavor ${f}`);
  if (cfg.maxPlayers < 2) throw new Error('maxPlayers must be >= 2');
  return cfg;
}
// game index → { index, seed, board, mode, n, specs (policy of each seat), flavor, picks (per seat or null = the engine draws them) }
function planGame(cfg, index) {
  const B = cfg.boards.length, M = cfg.modes.length, P = cfg.policies.length;
  const board = cfg.boards[index % B], mode = cfg.modes[Math.floor(index / B) % M], k = Math.floor(index / (B * M));
  const T = engineOf(board);
  const sizes = mode === 'team' ? T.TEAM_SIZES.filter(n => n <= Math.max(cfg.maxPlayers, 4)) : Array.from({ length: Math.min(T.NS, cfg.maxPlayers) - 1 }, (_, j) => j + 2);
  const j = k % (P + 1), n = sizes[Math.floor(k / (P + 1)) % sizes.length];
  const specs = Array.from({ length: n }, (_, s) => (j < P ? cfg.policies[j] : cfg.policies[(k + s) % P]));
  // all: every skill of the mode in turn; dense: attack and defence; engine: the engine draws the picks; dice: the dice-window skills (Ngục Trung, Thời Không, Thiên Cơ); debt: Hoãn Nợ with a debt-flow skill on every seat; mirror: every seat holds one mark-placing attack and the
  // mirror, so a reflected mark can land on an attacker that carries it already (the "wasted" case, rare by chance)
  const flavor = cfg.flavors[(index + Math.floor(index / 7)) % cfg.flavors.length];
  const seed = hash32(cfg.seed + '/skillsim/' + index);
  let picks = null;
  if (flavor === 'dice') picks = Array.from({ length: n }, (_, s) => (s % 2 ? ['nguctrung', 'thienco'] : ['thoikhong', 'nguctrung'])); // the three dice-window skills in play, for the window checks
  else if (flavor === 'mirror') { // one attack that places a mark on all seats and the mirror; in Team Mode half of these tables hold the team shield instead
    const att = [...WASTEABLE, 'tauhoa', 'dieukhien'], m = att[(index + k) % att.length], def = mode === 'team' && (index + k) % 2 ? 'songlong' : 'cankhon';
    picks = Array.from({ length: n }, () => [m, def]);
  }
  else if (flavor === 'ctrl') { // ENG-7: every seat holds Điều Khiển next to a mirror / a replace-the-roll / a dice skill, so controlled throws, reflected uses and turns without a throw are common
    const mate = mode === 'team' ? ['cankhon', 'sucdia', 'thoikhong', 'songlong'] : ['cankhon', 'sucdia', 'thoikhong', 'tietlo'];
    picks = Array.from({ length: n }, (_, s) => ['dieukhien', mate[(index + s) % mate.length]]);
  }
  else if (flavor === 'debt') { // ENG-5: every seat holds Hoãn Nợ with a skill of the debt flow (Hoán Cốt / Hoàn Tiền, Viện Trợ in Team Mode), so deferrals, due debts and their hooks are common
    const mate = mode === 'team' ? ['dongsinh', 'hoancot'] : ['hoancot', 'kimdan'];
    picks = Array.from({ length: n }, (_, s) => ['hoanno', mate[(index + s) % mate.length]]);
  }
  else if (flavor !== 'engine') {
    const pool = T.SKILLS.ids.filter(id => (mode === 'team' || !T.SKILLS.byId[id].teamOnly) && (flavor === 'all' || DENSE.includes(id) || (mode === 'team' && T.SKILLS.byId[id].teamOnly)));
    const base = index * 5 + k * 3;
    picks = Array.from({ length: n }, (_, s) => { const a = (base + s) % pool.length, b = (a + 1 + ((index + s * 2) % (pool.length - 1))) % pool.length; return [pool[a], pool[b === a ? (a + 1) % pool.length : b]]; });
  }
  return { index, seed, board, mode, n, specs, flavor, picks };
}

// the actions any seat could try, for the legalActions check (a superset of what can be legal; same idea as tests/tycoon_legal.js)
function universe(T) {
  const a = [{ t: 'roll' }, { t: 'roll', par: 'even' }, { t: 'roll', par: 'odd' }, { t: 'jailpay' }, { t: 'jailcard' }, { t: 'buyTour' }, { t: 'takeover' }, { t: 'skip' },
    { t: 'pickSkip' }, { t: 'end' }, { t: 'pay' }, { t: 'bankrupt' }, { t: 'repay' }, { t: 'payDefer' }, { t: 'go' }];
  for (let lv = 1; lv <= 5; lv++) a.push({ t: 'buy', lv });
  for (const choice of ['even', 'odd', 'double']) a.push({ t: 'casino', choice });
  a.push({ t: 'spy', k: 0 }, { t: 'spy', k: 1 });
  for (let i = 0; i < T.N; i++) a.push({ t: 'pick', i }, { t: 'sell', i }, { t: 'mortgage', i }, { t: 'redeem', i }, { t: 'auction', i });
  for (const amt of T.LOAN_PKGS) a.push({ t: 'borrow', amt });
  for (const id of T.SKILLS.ids) {
    a.push({ t: 'skill', id });
    for (let o = -1; o <= 4; o++) a.push({ t: 'skill', id, opt: o });
    for (let k = 0; k < T.NS; k++) a.push({ t: 'skill', id, target: k });
    for (const i of T.PROPS) a.push({ t: 'skill', id, i });
    a.push({ t: 'skill', id, i: -1 }, { t: 'skill', id, i: T.N });
  }
  for (let k = 0; k < T.NS; k++) for (const c of ['free', 'half', 'shield', 'jail', 'parity', 'xx']) a.push({ t: 'skill', id: 'dieuthu', target: k, opt: c });
  return a;
}
const UNIVERSE = new Map();
const key = a => JSON.stringify(a);
// does the rules engine accept action a for seat s in state G? Probed on a deep copy with timers off; the caller swaps in a scratch random source and no telemetry
// around the probes, so the game itself is not touched (its random streams and metric events are the same with or without the check)
function accepted(T, G, s, a) {
  const g = JSON.parse(JSON.stringify(G)), ctl = T.createController({ setTimeout: () => 0, clearTimeout: () => {}, now: () => 0 });
  ctl.setG(g);
  const seq = g.seq;
  try { ctl.apply(s, a); } catch (e) { return 'throw:' + e.message; } finally { ctl.stop(); }
  return g.seq !== seq;
}

// ── one game with its checks ──
// → { index, seed, board, mode, players, specs, flavor, picks, phase, winner, round, turns, hash, refused, violations: [{ code, msg }], viol: { code: n },
//     stats: { seat: { id: { kind: { n, value } } } }, byId: { id: { kind: { n, value } } }, created, steps, legal: { states, actions } }
function playGame(cfg, index, hooks = {}) {
  const plan = planGame(cfg, index), T = engineOf(plan.board), REG = T.SKILLS, W = wiredOf(T);
  const res = { index, seed: plan.seed, board: plan.board, mode: plan.mode, players: plan.n, specs: plan.specs, flavor: plan.flavor, picks: null };
  const violations = [], viol = {};
  const bad = (code, msg) => { viol[code] = (viol[code] || 0) + 1; if (violations.length < 40 || viol[code] === 1) violations.push({ code, msg: `${plan.board} #${index} seed ${plan.seed}: ${msg}` }); }; // the first of every code is always kept
  const stats = {}, byId = {}, pending = [];
  const add = (tab, e) => { const c = ((tab[e.id] || (tab[e.id] = {}))[e.kind] || (tab[e.id][e.kind] = { n: 0, value: 0 })); c.n++; c.value += e.value; };
  let refused = 0, created = 0, legalStates = 0, legalActions = 0, prev = null, prevSealed = [], prevLocked = [], prevInv = [];
  const useSteps = {}, teleUse = {}, turnUse = {}, effCount = {}, partialPaid = {}, doneGroup = {};
  const dpend = {}; let prevPot = 0; // ENG-5c: the Hoãn Nợ deferral state of each seat as the STEP LOG says it ({ amt, to, why, due, turns0 }), independent of the `deferred` marks; the pot before the commit
  // recharge cadence (P1, §9.12): steps and telemetry events of recharges per 'id|seat', the state of every recharging skill after the previous commit, and the round it ended in
  const rcSteps = {}, teleRc = {}, rcSnap = {}; let rcPrevRound = null, rcPrevOut = [];
  // usage derived from the step log alone (never from the counters the engine writes): { 'id|seat': n } per match, '|laps' per lap, '|group' per group
  const usage = {};
  // every write to a player's cash since the last commit, [seat, delta]: the steps of the next commit must account for the skill money they declare
  const ledger = []; let snap = null, commits = 0; const tStart = Date.now();
  function watch(G) {
    G.pl.forEach((p, s) => {
      if (!p) return;
      const d = Object.getOwnPropertyDescriptor(p, 'cash');
      if (d && d.get && d.get.watched) return;
      let v = p.cash; const get = () => v; get.watched = true;
      Object.defineProperty(p, 'cash', { enumerable: true, configurable: true, get, set: x => { ledger.push([s, x - v]); v = x; } });
    });
  }
  const U = UNIVERSE.get(plan.board) || (UNIVERSE.set(plan.board, universe(T)), UNIVERSE.get(plan.board));
  let budget = cfg.legalSamples;

  const seats = botSeats(T, plan.n);
  if (plan.picks) seats.forEach((x, s) => { if (x) x.skills = plan.picks[s]; });
  const opts = Object.assign({ skills: true }, BASE_OPTS, plan.mode === 'team' ? { mode: 'team' } : {});
  const decide0 = Policies.makeDecide(T, plan.specs);
  // ENG-7: a seat that is controlled (armed ctrl mark) asks for the strongest throw on every roll it decides: the rules must drop the power (checked by the `ctrl` audit through the dice stream)
  const withPower = (G, s, a) => (a && a.t === 'roll' && G.skills && G.skills.pl[s] && G.skills.pl[s].fx.some(f => f.id === 'ctrl' && f.armed === true) ? Object.assign({}, a, { power: 1 }) : a);
  const decide1 = decide0 && ((G, s, legal) => withPower(G, s, decide0(G, s, legal)));
  if (decide1) Object.assign(decide1, decide0); // keep the extra members of the hook (pickSkills, bidMax, ...)
  const decide = hooks.wrapDecide ? hooks.wrapDecide(decide1) : decide1; // wrapDecide: only the checker's own test

  const plays = Policies.makePlays(T, plan.specs); // built-in seats of a mixed table use the built-in skill rules (the same rule as simulate.js)
  const gameRng = makeRng(plan.seed);
  let diceRandom = 0; // ENG-7: draws of random('dice') (the power-weighted pair of rollPair, Ngộ Không's double) since the last commit; a plain pair uses u8 only
  { const rnd = gameRng.random; gameRng.random = t => { if (t === 'dice') diceRandom++; return rnd(t); }; }
  const ctrlTurns = {}; // ENG-7: seat -> the set of its turn counters in which the server threw for it since its last ctrl mark began
  const sink = e => { pending.push(e); add(byId, e); add(stats[e.seat] || (stats[e.seat] = {}), e); if (e.kind === 'use') { const k = e.id + '|' + e.seat; teleUse[k] = (teleUse[k] || 0) + 1; } if (e.kind === 'recharge') { const k = e.id + '|' + e.seat; teleRc[k] = (teleRc[k] || 0) + 1; } };
  const lim = id => REG.byId[id].limit;
  // step-stream fields the UI reads (docs/design/skills-engine-integration.md §3.5, "UI step fields"): checked on every skill step of a commit; code 'semantic'
  function stepFields(st, G, steps) {
    const S = G.skills, isInt = Number.isInteger;
    if (st.outcome === 'blocked') {
      const sealNow = S.pl[st.s] && S.pl[st.s].fx.some(f => f.id === 'seal'), endsHere = steps.some(x => x.k === 'skill' && x.id === 'phongan' && x.outcome === 'end');
      if (st.what !== 'locked' || !isInt(st.by) || !G.pl[st.by] || st.money || (!sealNow && !endsHere)) bad('semantic', `blocked step is not a locked passive of a sealed seat: ${JSON.stringify(st)}, seq ${G.seq}`);
      if (!REG.byId[st.id] || REG.byId[st.id].kind !== 'passive') bad('semantic', `blocked / locked step of a skill that is not passive: ${JSON.stringify(st)}, seq ${G.seq}`);
      // §3.5: a used-up skill says nothing, and one skill tells it once per commit (per colour group for Sưu Tầm; Mãi Lộ also keeps to maxPerMove)
      if (REG.byId[st.id] && SKS.why(S, REG, st.s, st.id, { ignoreSeal: true, group: st.g }) === 'limit') bad('semantic', `locked step of a used-up skill: ${JSON.stringify(st)}, seq ${G.seq}`);
      if (steps.filter(x => x.k === 'skill' && x.outcome === 'blocked' && x.id === st.id && x.s === st.s && x.g === st.g).length > 1) bad('semantic', `more than one locked step of ${st.id} for seat ${st.s} in one commit, seq ${G.seq}`);
      return;
    }
    if (st.outcome !== 'effect') return;
    if (st.id === 'bequan' && st.what === 'invisible') { // Tàng Hình step shape (§3.5): waived + its fields
      const w = st.waived, need = { rent: ['i', 'by', 'amt'], trap: ['i', 'by'], toll: ['i', 'by', 'amt'], tax: ['amt'], island: ['why'], takeover: ['i', 'by'], card: ['why'], take: ['by', 'amt'], lock: ['by'], rentUp: ['by'], salaryCut: ['by'] }[w];
      if (!need || need.some(k => st[k] === undefined) || (st.amt !== undefined && !(st.amt > 0)) || (w === 'island' && !['square', 'triple'].includes(st.why)) || (w === 'card' && st.why !== 'square') || st.money) bad('semantic', `invisible step of an unknown shape: ${JSON.stringify(st)}, seq ${G.seq}`);
    }
    if (st.id === 'dinhthan' && st.what === 'frozen' && !(isInt(st.left) && st.left >= 0)) bad('semantic', `frozen step without left (turns after this one): ${JSON.stringify(st)}, seq ${G.seq}`);
    if (st.id === 'thienhang' && (st.what === 'start' || st.what === 'bonus')) {
      if (st.src !== (st.what === 'start' ? 'start' : 'card') || !isInt(st.base) || !(st.base > 0) || !isInt(st.bonus) || !(st.bonus > 0) || st.bonus !== st.money[0][1] || (st.what === 'bonus' && !['pot', 'bday'].includes(st.from))) bad('semantic', `thienhang step without a consistent base / bonus / src: ${JSON.stringify(st)}, seq ${G.seq}`);
    }
    if (st.id === 'nhatban' && ['group', 'again', 'partial'].includes(st.what)) {
      const gr = T.GROUPS[st.n];
      if (!gr || st.g !== st.n || st.color !== gr.color || st.gname !== gr.name) bad('semantic', `nhatban step without its group (g / color / gname): ${JSON.stringify(st)}, seq ${G.seq}`);
    }
    if (st.id === 'dongsinh' && st.what === 'aid') { // ENG-6 Viện Trợ, both directions: s = the seat that owns the skill and spends its use; money [[payer, -pay], [receiver, +recv]]; dir 'back' = the owner receives, `on` is the payer
      const m = st.money, back = st.dir === 'back', pr = REG.byId.dongsinh.params, pay = m && m[0] ? -m[0][1] : 0, recv = m && m[1] ? m[1][1] : 0, cap = SKSHARE(S.v0, pr.capV0, 10);
      if (st.dir !== undefined && st.dir !== 'back') bad('semantic', `aid step with an unknown dir: ${JSON.stringify(st)}, seq ${G.seq}`);
      else if (!m || m.length !== 2 || (back ? !(m[0][0] === st.on && m[1][0] === st.s) : !(m[0][0] === st.s && m[1][0] === st.on)) || T.isFoe(G, st.s, st.on) || st.s === st.on) bad('semantic', `aid step whose payer / receiver do not fit its direction: ${JSON.stringify(st)}, seq ${G.seq}`);
      else if (pay % 10 || recv % 10 || pay > cap || recv > Math.floor(pay * pr.passRate / 10 + 1e-9) * 10 || recv > pay) bad('money-sum', `aid pays ${pay} and gives ${recv}: not within the cap ${cap} / passRate ${pr.passRate} / multiples of 10, seq ${G.seq}`);
      else if (back && !S.pl[st.s].ids.includes('dongsinh')) bad('semantic', `back aid for seat ${st.s}, who does not hold the skill, seq ${G.seq}`);
    }
    if (st.id === 'cuucung' && st.outcome === 'effect' && st.what !== 'recharge') { // ENG-4 Sốt Đất: the effect step = a foe stopped on the hot square and the mark is used up
      const pp = REG.byId.cuucung.params;
      if (st.what !== 'hot' || Math.abs(st.mult - (1 + pp.rentUp)) > 1e-9 || !Number.isInteger(st.gain) || st.gain < 0 || !Array.isArray(st.eased) || st.eased.some(x => !['free', 'half', 'charm', 'fairy', 'tourist'].includes(x)) || (pp.ticketKeep >= 1 && st.eased.length) || !T.isFoe(G, st.s, st.on)) bad('semantic', `hot effect step is malformed (mult / gain / eased / on must be a foe): ${JSON.stringify(st)}, seq ${G.seq}`);
      if (st.gain === 0 && !steps.some(x => (x.k === 'norent' || x.k === 'useFree' || x.k === 'charmFree') && x.i === st.i)) bad('semantic', `hot effect with gain 0 although the foe paid a rent: ${JSON.stringify(st)}, seq ${G.seq}`);
      if (!steps.some(x => x.k === 'skill' && x.id === 'cuucung' && x.outcome === 'end' && x.what === 'hot' && x.why === 'used' && x.i === st.i)) bad('semantic', `hot effect without its end step (why used): ${JSON.stringify(st)}, seq ${G.seq}`);
    }
  }
  function check(ev, G) {
    if (++commits > cfg.maxCommits || Date.now() - tStart > cfg.maxMs) { const e = new Error(`stuck: ${commits} commits, ${Date.now() - tStart} ms, round ${G.round}, step ${G.step}`); e.stuck = true; throw e; } // a broken limit must not hang the run
    watch(G);
    if (hooks.before) hooks.before(ev, G); // fault injection of the checker's own test: the state the invariants see
    const S = G.skills, steps = ev.steps || [], cash = G.pl.map(p => (p ? p.cash : null));
    // cash: never negative (debt is its own step), whole numbers
    cash.forEach((c, s) => { if (c !== null && (!Number.isInteger(c) || c < 0)) bad('cash', `seq ${G.seq} seat ${s} cash ${c}`); });
    // skill steps and their money
    const evTele = {}; for (const e of pending.splice(0)) { const k = e.id + '|' + e.seat; (evTele[k] = evTele[k] || { use: 0, createVal: 0 }); if (e.kind === 'use') evTele[k].use++; if (MONEY[e.id] === 'create' && (e.kind === 'trigger' || e.kind === 'use')) evTele[k].createVal += e.value; }
    const stepNet = {}, stepVal = {}; let pure = steps.length > 0, usedBy = [];
    for (const st of steps) {
      if (st.k !== 'skill') { pure = false; continue; }
      if (st.outcome === 'use') { const k = st.id + '|' + st.s; useSteps[k] = (useSteps[k] || 0) + 1; usedBy.push(st); }
      stepFields(st, G, steps);
      if (!st.money) continue;
      const cls = MONEY[st.id], ms = st.money, sum = ms.reduce((a, m) => a + m[1], 0);
      for (const [s, d] of ms) { if (!Number.isInteger(s) || !G.pl[s] || !Number.isInteger(d)) bad('money-class', `${st.id} step ${JSON.stringify(st)} bad entry`); else { stepNet[s] = (stepNet[s] || 0) + d; if (d % 10 && cls === 'create') bad('money-10', `${st.id} step ${JSON.stringify(st)}`); } }
      if (!cls) bad('money-class', `skill ${st.id} has a money step but no money class: ${JSON.stringify(st)}`);
      else if (cls === 'create') { if (!ms.every(m => m[1] > 0)) bad('money-sum', `${st.id} create step with a non-positive entry ${JSON.stringify(st)}`); else { created += sum; const k = st.id + '|' + st.s; (evTele[k] = evTele[k] || { use: 0, createVal: 0 }); stepVal[k] = (stepVal[k] || 0) + sum; } }
      else if (cls === 'transfer') { if (sum !== 0 || ms.length !== 2) bad('money-sum', `${st.id} transfer does not sum to 0: ${JSON.stringify(st)}`); }
      else if (cls === 'lossy') { if (ms.length !== 2 || !(ms[0][1] < 0) || !(ms[1][1] > 0) || !(ms[1][1] <= -ms[0][1])) bad('money-sum', `${st.id} lossy transfer shape ${JSON.stringify(st)}`); }
      else if (cls === 'redirect') { if (ms.length !== 1 || !(ms[0][1] > 0) || ms[0][0] === st.s) bad('money-sum', `${st.id} cut shape ${JSON.stringify(st)}`); }
      // a non-create passive money effect is counted for the double-trigger check
      // P5: the second triggers of Thiên Hàng (what 'start': the salary of a move that passed Start, startRate of it, no use limit) and Nhất Bản (what 'partial': once per seat and group, then every
      // completion is 'group' (first) or 'again' (later), both counted against params.uses) are audited here and kept out of the per-lap / per-group counts below
      if (st.outcome === 'effect' && st.id === 'thienhang' && st.what === 'start') {
        const mv = steps.find(x => x.k === 'move' && x.s === st.s && x.passGo), want = mv ? SKSHARE(mv.salary, REG.byId.thienhang.params.startRate, 10) : -1;
        if (!mv) bad('semantic', `thienhang start bonus of seat ${st.s} without a salary move in the commit, seq ${G.seq}`);
        else if (st.money[0][1] !== want || want <= 0) bad('semantic', `thienhang start bonus ${st.money[0][1]} != ${want} (startRate of the net salary ${mv.salary}), seq ${G.seq}`);
      }
      if (st.outcome === 'effect' && st.id === 'nhatban' && st.what === 'partial') {
        const k = st.s + '|' + st.n; partialPaid[k] = (partialPaid[k] || 0) + 1;
        if (partialPaid[k] > 1) bad('limit', `nhatban partial reward of seat ${st.s} group ${st.n} paid ${partialPaid[k]} times, seq ${G.seq}`);
      }
      if (st.outcome === 'effect' && st.id === 'nhatban' && (st.what === 'group' || st.what === 'again')) {
        const p = REG.byId.nhatban.params, k = st.s + '|' + st.n, c = (doneGroup[k] = (doneGroup[k] || 0) + 1);
        if ((st.what === 'group') !== (c === 1)) bad('semantic', `nhatban completion #${c} of seat ${st.s} group ${st.n} is paid as '${st.what}', seq ${G.seq}`);
        const total = T.GROUP_IDX[st.n].reduce((t, i) => t + T.SQ[i].base, 0);
        if (st.money[0][1] !== SKSHARE(total, c === 1 ? p.rate : p.laterRate, 10)) bad('semantic', `nhatban completion pays ${st.money[0][1]}, group total ${total}, seq ${G.seq}`);
      }
      if (st.outcome === 'effect' && LIMITED_EFFECT.includes(st.id) && !(st.id === 'thienhang' && st.what === 'start') && !(st.id === 'nhatban' && st.what === 'partial')) { const k = st.id + '|' + st.s + '|' + (st.id === 'nhatban' ? 'g' + st.n : st.id === 'thienhang' ? 'l' + S.pl[st.s].laps : 'm'); effCount[k] = (effCount[k] || 0) + 1; }
    }
    for (const k of Object.keys(stepVal)) { const t = (evTele[k] || {}).createVal || 0; if (t !== stepVal[k]) bad('money-tele', `${k}: step money ${stepVal[k]} vs telemetry ${t}, seq ${G.seq}`); }
    // ENG-5c Hoãn Nợ (active): the life cycle of the deferral state from the step log (code 'defer'). dpend[s] = { fixed (the pending fixed debt, 0 = none), to, why, due (turn counter), turns0, hold (an interest pause
    // runs), owed (the loan's debt at the activation: it must stay that while paused and be that again when the pause ends), mb ({ square: mortgage redemption price at the activation }) } as the STEPS say it, independent of the marks
    {
      const dsteps = steps.filter(x => x.k === 'skill' && x.id === 'hoanno' && (x.outcome === 'use' || (x.outcome === 'effect' && ['defer', 'interest', 'resume', 'clear', 'due', 'paid', 'expired'].includes(x.what)))), xr = REG.byId.hoanno.params.rounds;
      const fresh = {}; // seats that activated in this commit
      const credited = s => ledger.reduce((t, e) => (e && e[0] === s && e[1] > 0 ? t + e[1] : t), 0); // cash that reached the seat in this commit AFTER its action (a round event such as the stimulus, the next turn start): not available to pay the debt it deferred
      const mine = s => { const o = []; if (G.pl[s].loan) o.push(['loan', G.pl[s].loan]); for (const i of T.CITIES) { const m = G.props[i].mort; if (m && G.props[i].owner === s) o.push([i, m]); } return o; };
      for (const st of dsteps) {
        const s = st.s, P = S.pl[s], pend = dpend[s];
        if (st.outcome === 'use') {
          if (pend) bad('defer', `seat ${s} used Hoãn Nợ while it was still deferring: ${JSON.stringify(pend)}, seq ${G.seq}`);
          if (!['debt', 'turn'].includes(st.window)) bad('defer', `use step with the window ${st.window}, seq ${G.seq}`);
          dpend[s] = { fixed: 0, to: -1, why: '', due: P.turns + xr + 1, turns0: P.turns, hold: false, owed: 0, mb: {}, window: st.window }; fresh[s] = true;
          continue;
        }
        if (['defer', 'interest'].includes(st.what) && !fresh[s]) { bad('defer', `${st.what} step without a use step in the commit: ${JSON.stringify(st)}, seq ${G.seq}`); continue; }
        if (['defer', 'due', 'paid', 'expired'].includes(st.what) && (!Number.isInteger(st.amt) || !(st.amt > 0 || (st.what === 'expired' && st.amt === 0)) || !(st.creditor === -1 || (Number.isInteger(st.creditor) && st.creditor !== s && G.pl[st.creditor])))) bad('defer', `${st.what} step with a bad amount / creditor: ${JSON.stringify(st)}, seq ${G.seq}`);
        const sameDebt = x => x.s === s && x.amt === st.amt && x.to === st.creditor;
        if (st.what === 'defer') {
          if (st.left !== xr || st.due !== pend.due || typeof st.why !== 'string') bad('defer', `defer step with the wrong due / left / why (turns ${P.turns}, rounds ${xr}): ${JSON.stringify(st)}, seq ${G.seq}`);
          if (pend.window !== 'debt') bad('defer', `a fixed debt deferred in the window ${pend.window}, seq ${G.seq}`);
          if (G.pl[s].cash - credited(s) >= st.amt && !G.pl[s].out) bad('defer', `seat ${s} deferred a fixed debt of ${st.amt} while its cash ${G.pl[s].cash} could pay it (the debt window needs cash < debt), seq ${G.seq}`);
          if (steps.some(x => x.k === 'sell' && x.s === s) || steps.some(x => x.k === 'bankrupt' && x.s === s) || steps.some(x => x.k === 'pay' && sameDebt(x) && x.why === st.why)) bad('defer', `a deferred debt of seat ${s} was also sold for / paid / bankrupt in the same commit, seq ${G.seq}`);
          if (st.creditor >= 0 && ledger.some(e => e && e[0] === st.creditor && e[1] === st.amt)) bad('defer', `the creditor ${st.creditor} was paid ${st.amt} when the debt of seat ${s} was only deferred, seq ${G.seq}`);
          if (st.creditor === -1 && st.why === 'tax' && (G.pot || 0) - prevPot >= st.amt) bad('defer', `the tax pot received ${st.amt} when the debt of seat ${s} was only deferred, seq ${G.seq}`);
          Object.assign(pend, { fixed: st.amt, to: st.creditor, why: st.why });
        } else if (st.what === 'interest') {
          const now = mine(s), L = G.pl[s].loan;
          if (st.left !== xr || st.due !== pend.due || st.loan !== !!L || st.mort !== now.filter(x => x[0] !== 'loan').length || (!st.loan && !st.mort) || st.owed !== (L ? T.loanOwed(L, G.round) : 0)) bad('defer', `interest step differs from the state (loan ${!!L}, mortgages ${now.length - (L ? 1 : 0)}): ${JSON.stringify(st)}, seq ${G.seq}`);
          if (now.some(x => !x[1].pause)) bad('defer', `seat ${s} activated but a loan / mortgage is not under the pause, seq ${G.seq}`);
          pend.hold = true; pend.owed = st.owed; pend.round0 = G.round;
          for (const x of now) if (x[0] !== 'loan') pend.mb[x[0]] = T.mortBack(x[1], G.round);
        } else if (st.what === 'resume') {
          if (!pend || !pend.hold) { bad('defer', `resume step without an interest pause: ${JSON.stringify(st)}, seq ${G.seq}`); continue; }
          if (!(P.turns >= pend.due)) bad('defer', `interest of seat ${s} resumed at turn ${P.turns}, before its due turn ${pend.due}, seq ${G.seq}`);
          if (st.loan && G.pl[s].loan && T.loanOwed(G.pl[s].loan, G.round) !== pend.owed) bad('defer', `the loan of seat ${s} owes ${T.loanOwed(G.pl[s].loan, G.round)} at the resume, ${pend.owed} when it was paused, seq ${G.seq}`);
          if (mine(s).some(x => x[1].pause)) bad('defer', `resume step but a loan / mortgage of seat ${s} is still paused, seq ${G.seq}`);
          pend.hold = false;
        } else if (st.what === 'clear') {
          if (!pend || pend.fixed > 0 || mine(s).some(x => x[1].pause) || steps.some(x => x.k === 'skill' && x.id === 'hoanno' && x.s === s && ['paid', 'resume', 'expired', 'due'].includes(x.what))) bad('defer', `clear step although something is still deferred: ${JSON.stringify(pend || null)}, seq ${G.seq}`);
          if (st.why !== 'repaid') bad('defer', `clear step with why ${st.why}, seq ${G.seq}`);
          if (pend) pend.hold = false;
        } else {
          if (!pend || pend.fixed !== st.amt || (st.amt > 0 && pend.to !== st.creditor)) { bad('defer', `${st.what} step without a matching pending debt (${JSON.stringify(pend || null)}): ${JSON.stringify(st)}, seq ${G.seq}`); if (pend) pend.fixed = 0; continue; }
          if (st.what === 'paid') {
            const pays = steps.filter(x => x.k === 'pay' && sameDebt(x) && x.why === pend.why);
            if (pays.length !== 1) bad('defer', `paid step of seat ${s} with ${pays.length} matching pay steps, seq ${G.seq}`);
            if (st.how === 'auto' && !(P.turns > pend.turns0)) bad('defer', `auto payment in the turn of the deferral, seq ${G.seq}`);
            if (pend.to >= 0 && ledger.filter(e => e && e[0] === pend.to && e[1] === pend.fixed).length !== 1) bad('defer', `creditor ${pend.to} was credited ${ledger.filter(e => e && e[0] === pend.to && e[1] === pend.fixed).length} times ${pend.fixed} when the deferred debt was paid, seq ${G.seq}`);
            if (pend.to === -1 && pend.why === 'tax' && (G.pot || 0) - prevPot < pend.fixed - (steps.find(x => x.k === 'taxCut') ? 1e9 : 0)) bad('defer', `the tax pot did not receive the deferred ${pend.fixed}, seq ${G.seq}`);
          } else if (st.what === 'due') {
            if (!(P.turns >= pend.due)) bad('defer', `debt of seat ${s} fell due at turn ${P.turns}, before its due turn ${pend.due}, seq ${G.seq}`);
            if (!steps.some(x => x.k === 'debt' && x.s === s) && !steps.some(x => x.k === 'pay' && sameDebt(x)) && !steps.some(x => x.k === 'bankrupt' && x.s === s) && !steps.some(x => x.k === 'insure' && x.s === s)) bad('defer', `a debt that fell due led to neither a payment, a debt step, a bankruptcy nor a rescue, seq ${G.seq}`);
            if (steps.some(x => x.k === 'skill' && x.id === 'hoanno' && (x.outcome === 'use' || x.what === 'defer') && x.s === s)) bad('defer', `a debt that fell due was deferred again, seq ${G.seq}`);
          } else if (!['bankrupt', 'creditor'].includes(st.why) || steps.some(x => x.k === 'pay' && sameDebt(x) && x.why === pend.why)) bad('defer', `expired step with why ${st.why} or a payment in the commit, seq ${G.seq}`);
          pend.fixed = 0;
          if (st.what === 'due' || st.what === 'expired') { pend.fixedGone = true; if (st.what === 'expired' && st.why === 'bankrupt') pend.hold = false; }
        }
      }
      // repayments under a pause cost exactly what they cost when the pause began (no interest in between, none twice)
      for (const st of steps) {
        const pend = dpend[st.s];
        if (!pend || !pend.hold || fresh[st.s]) continue;
        if (st.k === 'repay' && !st.due && pend.owed && st.amt !== pend.owed) bad('defer', `the loan of seat ${st.s} was repaid for ${st.amt} under the pause, ${pend.owed} when it began, seq ${G.seq}`);
        if (st.k === 'redeem' && pend.mb[st.i] !== undefined && st.amt !== pend.mb[st.i]) bad('defer', `the mortgage ${st.i} of seat ${st.s} was redeemed for ${st.amt} under the pause, ${pend.mb[st.i]} when it began, seq ${G.seq}`);
      }
      const frz = REG.byId.dinhthan.params.turns; // a frozen turn start checks nothing: a debt may stay up to that many turns after its due turn
      S.pl.forEach((P, s) => {
        const m = P.fx.find(f => f.id === 'deferred'), pend = dpend[s], pz = G.pl[s] ? mine(s).filter(x => x[1].pause) : [];
        if (pend && pend.hold && !pz.length) { // every paused loan / mortgage is gone: it must have been repaid, redeemed, foreclosed or the seat is out
          if (!steps.some(x => ['repay', 'redeem', 'loanDue', 'foreclose', 'bankrupt', 'insure'].includes(x.k) && (x.s === s)) && !G.pl[s].out) bad('defer', `seat ${s}: the interest pause vanished without a repayment, seq ${G.seq}`);
          pend.hold = false;
        }
        if (pend && !pend.hold && pz.length) bad('defer', `seat ${s}: a loan / mortgage is paused but the steps say no pause, seq ${G.seq}`);
        const want = !!pend && (pend.fixed > 0 || pend.hold);
        if (!m !== !want) bad('defer', `seat ${s}: the deferred mark ${m ? JSON.stringify(m) : 'is absent'} but the steps say ${pend ? JSON.stringify(pend) : 'nothing is deferred'}, seq ${G.seq}`);
        else if (m && (m.amt !== pend.fixed || (pend.fixed > 0 && m.to !== pend.to) || m.turn !== pend.due)) bad('defer', `seat ${s}: the deferred mark ${JSON.stringify(m)} differs from the steps ${JSON.stringify(pend)}, seq ${G.seq}`);
        if (m && G.pl[s] && G.pl[s].out) bad('defer', `seat ${s} is out but still has a deferral state, seq ${G.seq}`);
        if (m && P.turns >= m.turn + frz) bad('defer', `seat ${s}: the deferral never ended (turns ${P.turns}, due turn ${m.turn}), seq ${G.seq}`);
        if (P.fx.filter(f => f.id === 'deferred').length > 1) bad('defer', `seat ${s} has two deferral states, seq ${G.seq}`);
        // the interest stands still while paused, and a seat that is deferring cannot use the skill again (legalActions never lists it)
        if (pend && pend.hold) for (const [k, x] of pz) { const now = k === 'loan' ? T.loanOwed(x, G.round) : T.mortBack(x, G.round), was = k === 'loan' ? pend.owed : pend.mb[k]; if (was !== undefined && now !== was) bad('defer', `${k === 'loan' ? 'the loan' : 'mortgage ' + k} of seat ${s} grew from ${was} to ${now} under the pause, seq ${G.seq}`); }
        if (!want && pend) delete dpend[s];
      });
      prevPot = G.pot || 0;
    }
    // every money amount the steps declare (skill money, sales) was really written to that player's cash in this commit, to the unit (a passive that pays
    // more than its step says, or twice, leaves a write nobody declared; a declared amount nobody wrote is just as wrong). Rent, salary, cards, purchases ... are not audited: their steps do not map to single cash writes (an insurer pays rent and cover in one write)
    const claim = (s, d, what) => { if (!d) return; const i = ledger.findIndex(e => e && e[0] === s && e[1] === d); if (i < 0) bad('money-ledger', `seq ${G.seq}: ${what} declares ${d} for seat ${s} but the cash writes of the commit are ${JSON.stringify(ledger.filter(Boolean))}`); else ledger[i] = null; };
    for (const st of steps) {
      if (st.k === 'skill' && st.money) for (const [s, d] of st.money) claim(s, d, `${st.id} step`);
      else if (st.k === 'sell' && st.amt) claim(st.s, st.amt, 'sell step');
    }
    // a commit that holds only skill steps changed cash exactly by its money fields
    if (pure && prev) cash.forEach((c, s) => { if (c !== null && prev[s] !== null) { const want = stepNet[s] || 0; if (c - prev[s] !== want) bad('money-pure', `seq ${G.seq} seat ${s}: cash moved ${c - prev[s]}, money fields ${want} (${JSON.stringify(steps)})`); } });
    // use steps against the telemetry: every use step has one use event (checked in total at the end), limits at once
    for (const st of usedBy) {
      const d = REG.byId[st.id], P = S.pl[st.s];
      if (!d || !P || !P.ids.includes(st.id)) { bad('picks', `use of ${st.id} by seat ${st.s} who did not pick it`); continue; }
      if (prevSealed[st.s] && S && REG && require('../tycoon-skills/skills.js').isSealed(S, st.s)) bad('sealed-use', `seat ${st.s} used ${st.id} while sealed (seq ${G.seq})`);
      if (d.tags.includes('replaces-roll')) { const k = st.s + '/' + P.turns; turnUse[k] = (turnUse[k] || 0) + 1; if (turnUse[k] > 1) bad('limit', `seat ${st.s} used two replace-the-roll skills in turn ${P.turns}`); }
    }
    // limits and picks from the state
    G.skills.pl.forEach((P, s) => {
      if (!G.pl[s]) return;
      for (const id of Object.keys(P.used)) {
        const L = lim(id);
        if (!P.ids.includes(id)) bad('picks', `seat ${s} has uses of ${id} but did not pick it`);
        if (L.per === 'match' && P.used[id] > L.n) bad('limit', `seat ${s} ${id} used ${P.used[id]} > ${L.n}`);
        if (L.per === 'none') bad('limit', `seat ${s} ${id} has a use count but no limit`);
      }
      for (const id of Object.keys(P.lapUsed)) if (P.lapUsed[id].lap === P.laps && P.lapUsed[id].n > lim(id).n) bad('limit', `seat ${s} ${id} ${P.lapUsed[id].n} uses in lap ${P.laps} > ${lim(id).n}`);
      for (const id of Object.keys(P.groups)) for (const g of Object.keys(P.groups[id])) if (/^\d+$/.test(g) && P.groups[id][g] > lim(id).n) bad('limit', `seat ${s} ${id} ${P.groups[id][g]} uses in group ${g} > ${lim(id).n}`);
      // marks
      const seen = {};
      for (const f of P.fx) {
        seen[f.id] = (seen[f.id] || 0) + 1;
        const m = require('../tycoon-skills/skills.js').MARKS[f.id], last = f.last === undefined ? f.turn : f.last;
        if (!m) { bad('mark', `seat ${s} carries unknown mark ${f.id}`); continue; }
        if (m.max !== null && seen[f.id] > m.max) bad('mark', `seat ${s} carries ${seen[f.id]} marks ${f.id}`);
        if (f.id === 'freeze') { if (!(P.turns < last)) bad('mark', `seat ${s} freeze past its last turn (turns ${P.turns}, last ${last})`); if (last - f.turn + 1 !== REG.byId.dinhthan.params.turns) bad('mark', `freeze length ${last - f.turn + 1}`); }
        if (f.id === 'lock') { if (!(P.turns <= last)) bad('mark', `seat ${s} lock past its last turn (turns ${P.turns}, last ${last})`); if (last - f.turn + 1 !== REG.byId.phongtoa.params.turns) bad('mark', `lock length ${last - f.turn + 1}`); }
        if (f.id === 'zen') { // Tàng Hình (ENG-3): { turn, last } = the move turns it covers; it ends with the last of them (the turn passes) and never outlives it
          if (f.last === undefined || f.last - f.turn + 1 !== REG.byId.bequan.params.turns) bad('mark', `seat ${s} zen with the wrong length (turn ${f.turn}, last ${f.last}, params.turns ${REG.byId.bequan.params.turns})`);
          else if (P.turns > f.last || (P.turns === f.last && G.turn !== s && G.phase === 'play')) bad('mark', `seat ${s} zen outlived its last move turn (turns ${P.turns}, last ${f.last}, now seat ${G.turn}'s turn, seq ${G.seq})`);
        }
        if (f.id === 'seal') { if (!(S.round < f.untilRound)) bad('mark', `seat ${s} seal expired but still there (round ${S.round}, until ${f.untilRound})`); if (f.untilRound - S.round > REG.byId.phongan.params.maxRounds) bad('mark', `seal longer than maxRounds (round ${S.round}, until ${f.untilRound})`); }
        if (f.id === 'fullSale' && G.phase === 'play' && !(G.step === 'debt' && G.debt && G.turn === s)) bad('fullsale', `seat ${s} carries fullSale outside its debt (step ${G.step}, turn ${G.turn}, seq ${G.seq})`);
      }
    });
    // usage counted from the step log, against the registry limits (independent of S.used / S.lapUsed / S.groups); a recharging skill is audited below
    const ownedNow = {};
    for (const st of steps) {
      if (st.k !== 'skill') continue;
      const d = REG.byId[st.id]; if (!d) continue;
      const owns = st.outcome === 'use' || (st.outcome === 'effect' && ((st.id === 'kimdan' && st.what === 'refund') || (st.id === 'thienhang' && st.what === 'bonus') || (st.id === 'nhatban' && (st.what === 'group' || st.what === 'again')) || (st.id === 'dongsinh' && st.what === 'aid') || (st.id === 'hoancot' && st.what === 'fullSale')));
      if (!owns) continue;
      if (d.limit.per === 'recharge') ownedNow[st.id + '|' + st.s] = (ownedNow[st.id + '|' + st.s] || 0) + 1;
      const L = d.limit, P = S.pl[st.s], lapNow = P ? P.laps - steps.slice(steps.indexOf(st) + 1).filter(x => x.k === 'move' && x.s === st.s && x.passGo).length : '?'; // the lap the use happened in: a move later in the same commit may have passed Start
      const k = L.per === 'lap' ? `${st.id}|${st.s}|lap${lapNow}` : L.per === 'group' ? `${st.id}|${st.s}|g${st.n}` : `${st.id}|${st.s}`;
      usage[k] = (usage[k] || 0) + 1;
      if (L.per !== 'none' && L.per !== 'recharge' && usage[k] > L.n) bad('limit', `step log: ${k} counted ${usage[k]} > ${L.n} (limit per ${L.per}), seq ${G.seq}`);
    }
    // semantic checks of single skills from the steps and the state before the commit (snap = end of the previous commit)
    if (snap) {
      // Tàng Hình (ENG-3): the immunity audit. A seat that was invisible when the commit began (its own turn, the aura up) must not be touched by anything on the road or at the destination
      for (const st of steps) {
        if (st.k === 'skill' && st.id === 'bequan' && st.outcome === 'effect' && st.what === 'invisible' && !(snap.turn === st.s && snap.inv[st.s])) bad('invisible', `an invisible step for seat ${st.s} that was not invisible on its own turn (turn ${snap.turn}): ${JSON.stringify(st)}, seq ${G.seq}`);
        const v = st.k === 'pay' || st.k === 'debt' || st.k === 'island' || st.k === 'triple' || st.k === 'takeover' || st.k === 'takeoverOffer' || st.k === 'hack' ? st.s : st.k === 'gift' && st.quick ? st.s : st.k === 'lawyer' ? st.by : st.k === 'skill' ? (st.id === 'cuucung' || st.id === 'tauhoa' ? st.on : st.s) : -1;
        if (!(v >= 0) || !snap.inv[v]) continue;
        const hit = st.k === 'pay' || st.k === 'debt' ? ['rent', 'tax'].includes(st.why) : st.k === 'lawyer' ? st.amt > 0
          : st.k === 'skill' ? (st.outcome === 'effect' && st.what !== 'recharge' && ((st.id === 'mailo') || (st.id === 'diavong' && st.what === 'trap') || (st.id === 'cuucung' && st.what === 'ward') || (st.id === 'tauhoa' && st.what === 'rentUp') || (st.id === 'tietlo') || (st.id === 'phongtoa' && st.what === 'lock'))) : true;
        if (hit) bad('invisible', `seat ${v} was invisible but ${st.k}${st.id ? '/' + st.id : ''} touched it: ${JSON.stringify(st)}, seq ${G.seq}`);
      }
      const fs = snap.fullSale.slice(); // the fullSale mark can be set and cleared inside one commit (a loan due): follow the steps in order
      for (const st of steps) {
        if (st.k === 'skill' && st.id === 'hoancot') { if (st.outcome === 'effect') fs[st.s] = true; else if (st.outcome === 'end') fs[st.s] = false; }
        if (st.k === 'skill' && st.outcome === 'use' && REG.byId[st.id]) {
          const d = REG.byId[st.id], sn = snap;
          const ticket = sn.step === 'pick' && sn.ticket; // ENG-2: the turn-start bus / flight ticket pick counts as the 'roll' window for the skills that leave the roll and the move alone
          if (ticket && d.tags.includes('replaces-roll')) bad('window', `${st.id} (replaces the roll) used at the ticket pick, seq ${G.seq}`);
          else if (sn.turn !== st.s || !(ticket ? d.window.includes('roll') : d.window.some(w => w === sn.step) || (st.id === 'hoanno' && st.window === 'turn' && ['roll', 'jail', 'end'].includes(sn.step)))) bad('window', `${st.id} used by seat ${st.s} at turn ${sn.turn} step ${sn.step} (windows ${d.window}), seq ${G.seq}`);
          if (d.tags.includes('replaces-roll') && (sn.again || sn.doubles !== 0)) bad('window', `${st.id} (replaces the roll) used with a double pending, seq ${G.seq}`);
          if (st.id === 'nguctrung' && !(sn.roll && sn.roll.d[0] === sn.roll.d[1])) bad('window', `nguctrung used by seat ${st.s} on a roll that is not a double, seq ${G.seq}`); // P5: any double
          if (d.target === 'foe' && st.on !== undefined && !T.isFoe(G, st.s, st.on)) bad('target', `${st.id} by seat ${st.s} aimed at ${st.on}, who is not a foe, seq ${G.seq}`);
          // ENG-8 (2026-12-25): a foe in Côn Đảo is a valid target only while his cash is above the exit fee (read from the state BEFORE the commit); Hoán Đổi never takes a jailed foe
          if (d.target === 'foe' && st.on !== undefined && st.on !== st.s && sn.jailed[st.on] && (st.id === 'dihinh' || ((T.JAIL_GUARDED || []).includes(st.id) && sn.jailed[st.on].cash <= sn.jailed[st.on].fee))) bad('target', `${st.id} by seat ${st.s} aimed at ${st.on}, who is in Côn Đảo with $${sn.jailed[st.on].cash} (fee $${sn.jailed[st.on].fee}), seq ${G.seq}`);
          if (st.id === 'sucdia') {
            const mv = steps.find(x => x.k === 'move' && x.s === st.s), cut = steps.some(x => x.k === 'skill' && x.id === 'diavong');
            if (!(st.n >= REG.byId.sucdia.params.minSteps && st.n <= REG.byId.sucdia.params.maxSteps)) bad('semantic', `sucdia n ${st.n} outside its range`);
            if (!mv || mv.from !== sn.pos[st.s] || mv.n > st.n || (mv.n !== st.n && !cut)) bad('semantic', `sucdia asked ${st.n} squares from ${sn.pos[st.s]}, move step ${JSON.stringify(mv)}, seq ${G.seq}`);
          }
          if (st.id === 'dihinh' && !st.blocked && !st.reflected) {
            const t = st.on;
            if (G.pl[t].pos !== sn.pos[st.s]) bad('semantic', `dihinh: target ${t} stands on ${G.pl[t].pos}, the user stood on ${sn.pos[st.s]} (seq ${G.seq})`);
            const mv = steps.find(x => x.k === 'move' && x.s === st.s);
            if (!mv || mv.to !== sn.pos[t]) bad('semantic', `dihinh: the user did not go to the target's square ${sn.pos[t]}: ${JSON.stringify(mv)} (seq ${G.seq})`);
          }
          if (st.id === 'dieuthu') {
            for (const type of Object.keys(snap.hold[st.s] || {})) {
              const before = snap.hold.reduce((a, h) => a + (h ? h[type] : 0), 0), after = G.pl.reduce((a, p) => a + (p ? p.hold[type] : 0), 0);
              if (before !== after) bad('semantic', `dieuthu: cards of type ${type} ${before} -> ${after} (not conserved), seq ${G.seq}`);
            }
            if (st.card !== undefined && !st.blocked && !st.reflected && (G.pl[st.s].hold[st.card] - sn.hold[st.s][st.card] !== st.n || sn.hold[st.on][st.card] - G.pl[st.on].hold[st.card] !== st.n)) bad('semantic', `dieuthu: ${st.n} ${st.card} not moved from ${st.on} to ${st.s}, seq ${G.seq}`);
          }
        }
        if (st.k === 'sell') { // the bank pays 50 % of the invested capital, params.sellRate while the owner carries the fullSale mark
          const pr = st.was || snap.props[st.i];
          if (pr) { const inv = T.invested({ props: { [st.i]: pr } }, st.i), want = inv * (fs[st.s] ? REG.byId.hoancot.params.sellRate : 0.5); if (Math.abs(st.amt - want) > 1e-6) bad('semantic', `sale of ${st.i} paid ${st.amt}, the rules say ${want} (fullSale ${!!fs[st.s]}), seq ${G.seq}`); }
        }
      }
    }
    // ENG-4 Sốt Đất: the hot marks of the previous commit against this one. A mark may only go with an 'end' step of its square, the foe's stop on a square whose owner is unchanged
    // uses it up (and exactly then: an ally, the owner or a pass-through never does), a new mark comes with a 'use' step of its owner on his own square
    if (snap) {
      const ends = steps.filter(x => x.k === 'skill' && x.id === 'cuucung' && x.outcome === 'end' && x.what === 'hot'), uses = steps.filter(x => x.k === 'skill' && x.id === 'cuucung' && x.outcome === 'use');
      for (const sq of Object.keys(snap.wards)) {
        const e = snap.wards[sq], now = S.wards[sq], still = !!now && now.owner === e.owner, ownerSame = snap.props[sq].owner === e.owner && G.props[sq].owner === e.owner;
        const hit = steps.some(x => ((x.k === 'pay' || x.k === 'debt') && x.why === 'rent' && x.i === Number(sq) && x.to === e.owner) || (x.k === 'norent' && x.i === Number(sq) && !x.ally && !x.invisible && x.o === e.owner) || ((x.k === 'useFree' || x.k === 'charmFree') && x.i === Number(sq) && x.o === e.owner) || (x.k === 'pull' && x.i === Number(sq) && x.s === e.owner));
        const eff = steps.some(x => x.k === 'skill' && x.id === 'cuucung' && x.outcome === 'effect' && x.what === 'hot' && x.i === Number(sq));
        if (!still && !ends.some(x => x.i === Number(sq))) bad('hot-end', `hot mark of seat ${e.owner} on ${sq} vanished without an end step, seq ${G.seq}`);
        if (ownerSame && !G.props[sq].mort && !ends.some(x => x.i === Number(sq) && x.why !== 'used')) {
          if (hit && still) bad('hot-kept', `a foe stopped on the hot square ${sq} and the mark is still there, seq ${G.seq}`);
          if (hit && !eff) bad('hot-kept', `a foe stopped on the hot square ${sq} without the effect step, seq ${G.seq}`);
          if (!hit && !still) bad('hot-lost', `the hot mark on ${sq} went although no foe stopped there (an ally, the owner or a pass-through must not use it), seq ${G.seq}`);
        }
      }
      for (const sq of Object.keys(S.wards)) if (!snap.wards[sq] || snap.wards[sq].owner !== S.wards[sq].owner) {
        if (!uses.some(x => x.i === Number(sq) && x.s === S.wards[sq].owner)) bad('hot-new', `a hot mark on ${sq} appeared without a use step of its owner, seq ${G.seq}`);
      }
    }
    ledger.length = 0;
    snap = { turn: G.turn, step: G.step, ticket: !!(G.step === 'pick' && G.pick && !G.again && G.doubles === 0 && (G.pick.kind === 'bus' || G.pick.kind === 'fly')), again: G.again, doubles: G.doubles, roll: G.roll ? { jail: G.roll.jail, d: G.roll.d.slice() } : null, pos: G.pl.map(p => (p ? p.pos : null)), jailed: G.pl.map((p, k) => (p && p.jail ? { cash: p.cash, fee: T.jailFeeOf(G, k) } : null)), hold: G.pl.map(p => (p ? Object.assign({}, p.hold) : null)),
      props: G.props.map(p => (p ? { lv: p.lv, owner: p.owner, mort: !!p.mort } : null)), fullSale: G.pl.map((p, s) => !!(S.pl[s] && S.pl[s].fx.some(f => f.id === 'fullSale'))), wards: JSON.parse(JSON.stringify(S.wards)),
      inv: G.pl.map((p, s) => !!(p && G.phase === 'play' && G.turn === s && SKS.isInvisible(S, s))) }; // Tàng Hình: invisible right now
    // traps and wards
    for (const [table, kind, id] of [['traps', 'trap', 'diavong'], ['wards', 'ward', 'cuucung']]) {
      for (const sq of Object.keys(S[table])) {
        const e = S[table][sq], o = G.pl[e.owner], p = G.props[sq];
        if (!p || p.owner !== e.owner || !o || o.out) bad('orphan', `${kind} on ${sq} of seat ${e.owner} (square owner ${p ? p.owner : '?'}, out ${o ? o.out : '?'}, seq ${G.seq})`);
        const laps = S.pl[e.owner] ? S.pl[e.owner].laps : 0;
        if (kind === 'trap' && (!(e.until > laps) || e.until - laps > REG.byId[id].params.laps)) bad('trap-expired', `${kind} on ${sq}: until lap ${e.until}, owner at lap ${laps}`);
        if (kind === 'ward' && ('until' in e || p.mort || Object.keys(S.wards).filter(q => S.wards[q].owner === e.owner).length > 1)) bad('hot-state', `hot mark on ${sq} of seat ${e.owner}: until ${e.until}, mortgaged ${!!p.mort}, or more than one mark of the owner`);
      }
    }
    // a locked seat does not buy, build, buy a tour or take over
    const isSealed = require('../tycoon-skills/skills.js').isSealed, isLocked = require('../tycoon-skills/skills.js').isLocked;
    for (const st of steps) if ((st.k === 'buyTour' || st.k === 'takeover' || (st.k === 'build' && !st.free && st.cost > 0)) && prevLocked[st.s] && isLocked(S, st.s) && !prevInv[st.s]) bad('locked-buy', `seat ${st.s} ${st.k} while locked (seq ${G.seq})`);
    // recharge cadence (P1, §9.12), audited per commit from the step log and the change of the state since the previous commit (an independent reading of the rule):
    // every spent charge has its own clock { at: round of the use, due: at + (at >= lateRound ? rechargeLate : rechargeRounds) }; a use adds exactly one; a charge is gone
    // exactly when G.round >= due (never early, never late, EVERY return is checked) and each one has its `recharge` step; never more than `uses` stored.
    // The round of a use is G.round of its commit; only a commit in which the round changed (a use at the end of a turn that closes the round, an interest at the turn start)
    // may hold either the round before or the round after.
    const waitOf = (d, r) => (r >= d.limit.from ? d.limit.late : d.limit.every);
    if (S.round !== G.round) bad('recharge', `S.round ${S.round} != G.round ${G.round}, seq ${G.seq}`);
    const rcHere = {};
    for (const st of steps) if (st.k === 'skill' && st.outcome === 'effect' && st.what === 'recharge') {
      const k = st.id + '|' + st.s; rcHere[k] = (rcHere[k] || 0) + 1; rcSteps[k] = (rcSteps[k] || 0) + 1; const d = REG.byId[st.id];
      if (!d || d.limit.per !== 'recharge' || !(st.n >= 1 && st.n <= d.limit.n)) bad('recharge', `recharge step ${JSON.stringify(st)} is not a stored-use count of a recharging skill, seq ${G.seq}`);
      if (rcPrevOut[st.s] || !G.pl[st.s]) bad('recharge', `recharge step for seat ${st.s}, who was already out of the game, seq ${G.seq}`);
    }
    const r0 = rcPrevRound === null ? G.round : rcPrevRound;
    S.pl.forEach((P, s) => {
      for (const id of P.ids) {
        const d = REG.byId[id]; if (!d || d.limit.per !== 'recharge') continue;
        const k = id + '|' + s, q = (P.rc && P.rc[id] && P.rc[id].q) || [], was = rcSnap[k] || { q: [], used: 0 }, used = P.used[id] || 0, du = used - was.used;
        rcSnap[k] = { q: q.map(c => Object.assign({}, c)), used };
        if (!G.pl[s] || G.pl[s].out) continue;
        const n = d.limit.n, owned = ownedNow[k] || 0, keep = was.q.filter(c => c.due > G.round), regained = was.q.length - keep.length;
        if (q.length > n) bad('limit', `seat ${s} ${id}: ${q.length} charges spent, stored 0..${n}, seq ${G.seq}`);
        if (du !== owned) bad('limit', `seat ${s} ${id}: used counter +${du} but ${owned} use steps, seq ${G.seq}`);
        if (q.length !== keep.length + du) bad('recharge', `seat ${s} ${id}: ${was.q.length} charges spent, ${regained} due by round ${G.round}, ${du} uses, but ${q.length} spent now, seq ${G.seq}`);
        else {
          keep.forEach((c, i) => { if (!q[i] || q[i].at !== c.at || q[i].due !== c.due) bad('recharge', `seat ${s} ${id}: the clock ${JSON.stringify(c)} became ${JSON.stringify(q[i])} (a clock never moves), seq ${G.seq}`); });
          for (const c of q.slice(keep.length)) {
            const okAt = G.round === r0 ? c.at === G.round : (c.at === r0 || c.at === G.round);
            if (!okAt || c.due !== c.at + waitOf(d, c.at)) bad('recharge', `seat ${s} ${id}: a use clock ${JSON.stringify(c)}, the rule says due = round of the use ${G.round === r0 ? G.round : r0 + ' or ' + G.round} + ${waitOf(d, c.at)}, seq ${G.seq}`);
          }
        }
        if ((rcHere[k] || 0) !== regained) bad('recharge', `seat ${s} ${id}: ${regained} charges came due but ${rcHere[k] || 0} recharge steps, seq ${G.seq}`);
      }
    });
    rcPrevRound = G.round; rcPrevOut = G.pl.map(p => !p || !!p.out);
    // ENG-7 Điều Khiển (code 'ctrl'): the server throws for a controlled seat only, in at most params.turns of its turns, the mark is armed only on its holder's own turn and the power of the client is dropped
    if (REG.byId.dieukhien) {
      const cp = REG.byId.dieukhien.params;
      for (const st of steps) {
        if (st.k !== 'skill' || st.id !== 'dieukhien') continue;
        if (st.outcome === 'effect' && st.what === 'server-roll') {
          const P = S.pl[st.s], ends = steps.some(x => x.k === 'skill' && x.id === 'dieukhien' && x.outcome === 'end' && x.s === st.s);
          if (!P || !(P.fx.some(f => f.id === 'ctrl') || ends)) bad('ctrl', `the server threw for seat ${st.s}, who carries no ctrl mark, seq ${G.seq}`);
          if (!Number.isInteger(st.by) || !G.pl[st.by] || T.isFoe(G, st.s, st.by) === false) bad('ctrl', `server-roll step without a foe caster: ${JSON.stringify(st)}, seq ${G.seq}`);
          if (P) { const set = ctrlTurns[st.s] || (ctrlTurns[st.s] = new Set()); set.add(P.turns); if (set.size > cp.turns) bad('ctrl', `the server threw for seat ${st.s} in ${set.size} turns, the mark covers ${cp.turns}, seq ${G.seq}`); }
          if (diceRandom > 0 && !T.hasSkill(G, st.s, 'monkey')) bad('ctrl', `a controlled throw of seat ${st.s} drew a power-weighted pair (the power of the client was honoured), seq ${G.seq}`);
        } else if (st.outcome === 'end') delete ctrlTurns[st.s];
        else if (st.outcome === 'use' && st.what === 'ctrl') {
          const holder = st.reflected ? st.s : st.on;
          if (!st.blocked || st.reflected) { if (!S.pl[holder] || !S.pl[holder].fx.some(f => f.id === 'ctrl') || st.left !== cp.turns) bad('ctrl', `use step without the ctrl mark on seat ${holder} (or a wrong left): ${JSON.stringify(st)}, seq ${G.seq}`); }
        }
      }
      S.pl.forEach((P, s) => {
        for (const f of P.fx) if (f.id === 'ctrl') {
          if (!(Number.isInteger(f.left) && f.left >= 1 && f.left <= cp.turns)) bad('ctrl', `seat ${s}: ctrl mark with left ${f.left} (params.turns ${cp.turns}), seq ${G.seq}`);
          if (f.armed === true && G.phase === 'play' && G.turn !== s) bad('ctrl', `seat ${s}: the ctrl mark is armed on seat ${G.turn}'s turn, seq ${G.seq}`);
          if (G.pl[s] && G.pl[s].out) bad('ctrl', `seat ${s} is out but still carries a ctrl mark, seq ${G.seq}`);
        }
      });
    }
    diceRandom = 0;
    // double triggers of the passives, counted from the steps
    for (const k of Object.keys(effCount)) {
      const [id] = k.split('|'), L = REG.byId[id] ? REG.byId[id].limit : null;
      if (L && L.n !== null && effCount[k] > L.n && L.per !== 'match' && L.per !== 'recharge') bad('limit', `${k}: ${effCount[k]} effect steps > ${L.n}`);
      if (L && L.per === 'match' && effCount[k] > L.n) bad('limit', `${k}: ${effCount[k]} effect steps > ${L.n}`);
    }
    prev = cash; prevSealed = G.pl.map((p, s) => (p ? isSealed(S, s) : false)); prevLocked = G.pl.map((p, s) => (p ? isLocked(S, s) : false)); prevInv = snap ? snap.inv : [];
    // legalActions universe on sampled states with skills in play
    if (budget > 0 && G.phase === 'play' && !G.auc && G.seats[G.turn] && !G.pl[G.turn].out && hash32(`legal/${plan.seed}/${G.seq}`) % 13 === 0) {
      const s = G.turn, lg = T.legalActions(G, s);
      if (lg.some(a => a.t === 'skill' || a.t === 'payDefer') || G.step === 'dice') {
        budget--; legalStates++; legalActions += lg.length;
        const want = new Set(lg.map(key)), got = new Set();
        T.setRng(makeRng('skillsim-probe/' + plan.seed)); T.setTelemetry(null);
        try { for (const a of U) { const r = accepted(T, G, s, a); if (r === true) got.add(key(a)); else if (r !== false) bad('legal', `${r} for ${key(a)}`); } }
        finally { T.setRng(gameRng); T.setTelemetry(sink); }
        for (const k of want) if (!got.has(k)) bad('legal', `listed but refused ${k} (step ${G.step}, seq ${G.seq})`);
        for (const k of got) if (!want.has(k)) bad('legal', `accepted but not listed ${k} (step ${G.step}, seq ${G.seq})`);
      }
    }
    if (hooks.onCommit) hooks.onCommit(ev, G);
  }

  let r = null;
  try {
    r = runGame(T, { seed: gameRng, seats, maxRound: cfg.maxRound, opts, decide, plays, onReject: (s, a) => { refused++; bad('refused', `seat ${s} (${plan.specs[s]}) action ${key(a)} refused`); },
      onMetric: sink, onCommit: check });
  } catch (e) { if (e && e.stuck) bad('stuck', e.message); else bad('throw', e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e)); }
  if (r) {
    res.picks = r.G.skills ? r.G.skills.pl.map((p, s) => (r.G.pl[s] ? p.ids : null)) : null;
    if (r.phase !== 'over') bad('unfinished', `phase ${r.phase} at round ${r.round}`);
    for (const k of new Set([...Object.keys(rcSteps), ...Object.keys(teleRc)])) if ((rcSteps[k] || 0) !== (teleRc[k] || 0)) bad('tele-recharge', `${k}: ${rcSteps[k] || 0} recharge steps vs ${teleRc[k] || 0} recharge events`);
    for (const k of new Set([...Object.keys(useSteps), ...Object.keys(teleUse)])) if ((useSteps[k] || 0) !== (teleUse[k] || 0)) bad('tele-use', `${k}: ${useSteps[k] || 0} use steps vs ${teleUse[k] || 0} use events`);
    if (plan.picks) r.G.skills.pl.forEach((p, s) => { if (r.G.pl[s] && plan.picks[s] && key(p.ids) !== key(plan.picks[s])) bad('picks', `seat ${s} picks ${key(p.ids)} instead of ${key(plan.picks[s])}`); });
    Object.assign(res, { phase: r.phase, winner: r.winner, how: r.how, round: r.round, turns: r.turns, hash: r.hash, steps: r.steps });
  } else Object.assign(res, { phase: 'error', winner: null, round: 0, turns: 0, hash: null, steps: {} });
  Object.assign(res, { refused, created, stats, byId, legal: { states: legalStates, actions: legalActions }, violations, viol });
  return res;
}

// ── a batch, in this thread or in worker threads (results are in index order and do not depend on the worker count) ──
if (!isMainThread && workerData && workerData.skillsimWorker) {
  parentPort.on('message', m => { try { parentPort.postMessage({ results: m.indices.map(i => playGame(workerData.cfg, i)) }); } catch (e) { parentPort.postMessage({ error: e && e.stack ? e.stack : String(e) }); } });
}
function playAll(cfg, indices, workers = 1) {
  const n = Math.min(workers, indices.length);
  if (n <= 1) return Promise.resolve(indices.map(i => playGame(cfg, i)));
  const batches = []; for (let k = 0; k < indices.length; k += 4) batches.push(indices.slice(k, k + 4));
  return new Promise((resolve, reject) => {
    const out = new Map(); let next = 0, pend = batches.length, failed = false; const pool = [];
    const end = err => { failed = true; Promise.all(pool.map(w => w.terminate())).then(() => (err ? reject(err) : resolve(indices.map(i => out.get(i))))); };
    const feed = w => { if (next < batches.length) w.postMessage({ indices: batches[next++] }); };
    for (let k = 0; k < n; k++) {
      const w = new Worker(__filename, { workerData: { skillsimWorker: true, cfg } }); pool.push(w);
      w.on('message', m => { if (failed) return; if (m.error) return end(new Error('worker failed: ' + m.error)); for (const r of m.results) out.set(r.index, r); if (--pend === 0) return end(null); feed(w); });
      w.on('error', e => { if (!failed) end(e); });
      feed(w);
    }
  });
}

// ── summary over the games: invariants and coverage ──
// coverage[board][id] = { fire, blocked, wasted: counts, cells: { blocked: bool, wasted: bool } }; coverage over all boards is under `all`
function summarize(results, cfg) {
  const boards = [...new Set(results.map(r => r.board))];
  const viol = {}, first = {}, byPolicy = {}, coverage = { all: {} }, perBoard = {};
  let created = 0, legalStates = 0, legalActions = 0, finished = 0, refused = 0;
  for (const r of results) {
    for (const [c, n] of Object.entries(r.viol)) { viol[c] = (viol[c] || 0) + n; (first[c] = first[c] || []).length < 3 && first[c].push(r.violations.find(v => v.code === c).msg); }
    created += r.created; legalStates += r.legal.states; legalActions += r.legal.actions; refused += r.refused; if (r.phase === 'over') finished++;
    // by seat policy: a table of one policy ('random') or a mixed table ('mixed:random'); uses = activations of the optional skills by those seats
    const mixed = !r.specs.every(x => x === r.specs[0]);
    r.specs.forEach((sp, seat) => {
      const b = byPolicy[(mixed ? 'mixed:' : '') + sp] || (byPolicy[(mixed ? 'mixed:' : '') + sp] = { games: 0, finished: 0, seats: 0, uses: 0 });
      b.seats++; b.games++; if (r.phase === 'over') b.finished++;
      for (const e of Object.values(r.stats[seat] || {})) b.uses += (e.use || {}).n || 0;
    });
    for (const tab of [coverage.all, perBoard[r.board] || (perBoard[r.board] = {})]) {
      for (const [id, kinds] of Object.entries(r.byId)) { const c = tab[id] || (tab[id] = { use: 0, trigger: 0, blocked: 0, wasted: 0, recharge: 0, value: 0 }); for (const k of KINDS) if (kinds[k]) { c[k] += kinds[k].n; c.value += kinds[k].value; } }
    }
  }
  const T = engineOf(boards[0] || ALL_BOARDS[0]), W = wiredOf(T), missing = [];
  const rows = T.SKILLS.ids.map(id => {
    const c = coverage.all[id] || { use: 0, trigger: 0, blocked: 0, wasted: 0, recharge: 0, value: 0 }, cells = cellsOf(T, id), isWired = W.wired.includes(id);
    const fire = c.use + c.trigger;
    if (isWired) { if (!fire) missing.push(`${id}:fire`); if (cells.blocked && !c.blocked) missing.push(`${id}:blocked`); if (cells.wasted && !c.wasted) missing.push(`${id}:wasted`); }
    return { id, num: T.SKILLS.byId[id].num, wired: isWired, use: c.use, trigger: c.trigger, fire, blocked: c.blocked, wasted: c.wasted, recharge: c.recharge, value: c.value, cells };
  });
  return { games: results.length, finished, refused, violations: viol, firstViolations: first, ok: !Object.keys(viol).length, byPolicy, rows, perBoard, missing, unwired: W.unwired, created, legal: { states: legalStates, actions: legalActions },
    hashes: results.map(r => r.hash) };
}
function format(sum) {
  const out = [];
  out.push(`${sum.games} games, ${sum.finished} finished, ${sum.refused} refused actions, skill bank money created ${sum.created}, legalActions compared on ${sum.legal.states} states (${sum.legal.actions} listed actions)`);
  out.push(`invariants: ${sum.ok ? 'all held' : Object.entries(sum.violations).map(([c, n]) => `${c} x${n}`).join(', ')}`);
  for (const [c, l] of Object.entries(sum.firstViolations)) for (const m of l) out.push(`  [${c}] ${m}`);
  out.push('skill activations per seat, by seat policy (mixed: = a mixed table): ' + Object.entries(sum.byPolicy).map(([k, v]) => `${k} ${(v.uses / v.seats).toFixed(2)}`).join(', '));
  out.push('skill                    wired   use trigger blocked wasted');
  for (const r of sum.rows) out.push(`${String(r.num).padStart(2)} ${r.id.padEnd(20)} ${(r.wired ? 'yes' : 'NO').padEnd(5)} ${String(r.use).padStart(5)} ${String(r.trigger).padStart(7)} ${(r.cells.blocked ? String(r.blocked) : '-').padStart(7)} ${(r.cells.wasted ? String(r.wasted) : '-').padStart(6)}`);
  out.push(sum.unwired.length ? `unwired (not asserted): ${sum.unwired.join(', ')}` : 'every skill is wired');
  out.push(sum.missing.length ? `coverage gaps among the wired skills: ${sum.missing.join(', ')}` : 'coverage: every wired skill fires, is blocked and is wasted at least once (where the skill can be)');
  return out.join('\n');
}

// same seed, same game: replays the given games (in this thread) and compares the hashes with `results`
function determinismCheck(cfg, results, every) {
  const bad = [];
  for (const r of results) if (r.index % every === 0 && playGame(cfg, r.index).hash !== r.hash) bad.push(r.index);
  return bad;
}

// ── CLI ──
function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) throw new Error('unexpected argument: ' + argv[i]);
    if (m[2] !== undefined) a[m[1]] = m[2];
    else if (m[1] === 'help' || m[1] === 'require-coverage') a[m[1]] = true;
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) a[m[1]] = argv[++i];
    else throw new Error('missing value for --' + m[1]);
  }
  return a;
}
async function main(argv) {
  const a = parseArgs(argv);
  if (a.help) { console.log(require('fs').readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return 0; }
  const list = v => (v === undefined ? undefined : String(v).split(',').filter(Boolean));
  const cfg = normalizeCfg({ seed: a.seed, games: a.games, boards: list(a.boards), modes: list(a.modes), policies: list(a.policies), maxPlayers: a['max-players'], maxRound: a['max-round'], legalSamples: a['legal-samples'], maxCommits: a['max-commits'], maxMs: a['max-ms'], flavors: list(a.flavors) });
  if (a.game !== undefined) { // replay one game and print everything
    const r = playGame(cfg, Number(a.game));
    console.log(JSON.stringify({ plan: planGame(cfg, Number(a.game)), phase: r.phase, winner: r.winner, round: r.round, turns: r.turns, hash: r.hash, picks: r.picks, byId: r.byId }, null, 1));
    for (const v of r.violations) console.log('VIOLATION [' + v.code + '] ' + v.msg);
    console.log(r.violations.length ? `${r.violations.length} violation(s)` : 'no violation');
    return r.violations.length ? 1 : 0;
  }
  const t0 = Date.now(), workers = a.workers === undefined ? 1 : Number(a.workers);
  const results = await playAll(cfg, Array.from({ length: cfg.games }, (_, i) => i), workers);
  const every = Number(a.determinism || 0);
  if (every > 0) for (const i of determinismCheck(cfg, results, every)) { const r = results[i]; r.viol.nondeterministic = 1; r.violations.push({ code: 'nondeterministic', msg: `${r.board} #${i} seed ${r.seed}: replay gave another hash` }); }
  const sum = summarize(results, cfg);
  console.log(format(sum));
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s, ${workers > 1 ? workers + ' workers' : 'one thread'}; run-wide hash ${require('crypto').createHash('sha256').update(sum.hashes.join(',')).digest('hex').slice(0, 16)}`);
  if (a.json) require('fs').writeFileSync(path.resolve(a.json), JSON.stringify({ cfg, summary: sum, games: results }, null, 1));
  return !sum.ok || (a['require-coverage'] && sum.missing.length) ? 1 : 0;
}
if (require.main === module && isMainThread) main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error('error: ' + e.message); process.exit(2); });

module.exports = { KINDS, ALL_BOARDS, ALL_POLICIES, HOOKED, MONEY, DENSE, normalizeCfg, planGame, playGame, playAll, summarize, format, determinismCheck, wiredOf, cellsOf, universe, engineOf };
