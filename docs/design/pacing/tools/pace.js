#!/usr/bin/env node
// Pacing study tool (docs/design/pacing): plays all-computer games of the real rules (the Balance Lab runner, nothing in the engine is changed) and records, per game,
//   - per ROUND: turns, money moved by kind (rent, tax, salary...), property transactions, bankruptcies, events, cash, the net worth of every seat
//   - per SEAT and SKILL: telemetry events with the round (use / trigger / blocked / wasted, value) and the OPPORTUNITIES (turns where the skill was legal at a decision step)
//   - per DICE ROLL: counterfactual value of dice skills with a board model (what Thần Xúc Xắc +-1..3, Súc Địa 1-4 and a reroll would change at that roll)
// It only observes (onCommit / onMetric); a game played here has the same hash as the same game of balance/simulate.js (checked with --check).
//
//   node docs/design/pacing/tools/pace.js --board tycoon-hex --games 1500 --seed 24122801 --players 4-6 --max-round 40 --run-id pace-hex-solo-L \
//        [--opts '{"mode":"team"}'] [--balance file.json] [--policy builtin:aggressive[:alts]] [--workers 1] [--no-eval] [--lift 1] [--proto '<json>'] [--recharge '<json>'] [--check 20]
'use strict';
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const Sim = require(path.join(ROOT, 'balance/simulate.js'));
const { runGame, botSeats } = require(path.join(ROOT, 'balance/runner.js'));
const Policies = require(path.join(ROOT, 'balance/policies.js'));
const Skills = require(path.join(ROOT, 'tycoon-skills/skills.js'));

// engine of a board: the repo's, or a prototype copy with textual patches (tools/protos.js) when cfg.proto is given
function loadT(cfg) {
  if (!cfg.proto) return Sim.loadEngine(cfg.board, cfg.balance);
  const root = require('./protos.js').protoRoot(cfg.proto), ovr = cfg.balance && Object.keys(cfg.balance).length ? cfg.balance : null;
  const T = cfg.board === 'tycoon-hex' ? (() => { const H = require(path.join(root, 'tycoon-hex/engine.js')); return ovr ? H.withBalance(ovr) : H; })() : require(path.join(root, 'tycoon2/engine.js')).forMap(cfg.board.split(':')[1], ovr);
  if (cfg.proto.skillScale) T.__setScaleRound = require(path.join(root, 'tycoon-skills/skills.js')).setScaleRound;
  return T;
}
// harness emulation of a skill CADENCE (no engine change): at every new round, a spent charge of a match-limited skill comes back when `every` rounds have passed since its
// last use or recharge (`lateEvery` from round `lateFrom`); `refillAt` rounds give every skill one charge back. The cap is the skill's own `uses` param.
function recharge(T, G, cfg, st) {
  const S = G.skills, rc = cfg.recharge; if (!S || !rc) return;
  // class of a skill: rc.classes = [{ ids, every, lateEvery, lateFrom }] override the default rule for their ids
  const rule = id => { for (const c of rc.classes || []) if (c.ids.includes(id)) return c; return rc; };
  const evOf = id => { const c = rule(id); return G.round >= (c.lateFrom || rc.lateFrom || 1e9) ? (c.lateEvery || c.every) : c.every; };
  S.pl.forEach((P, s) => {
    if (!G.seats[s] || G.pl[s].out) return;
    for (const id of P.ids) {
      const d = T.SKILLS.byId[id]; if (d.limit.per !== 'match' || (rc.ids && !rc.ids.includes(id)) || (rc.exclude && rc.exclude.includes(id))) continue;
      const every = evOf(id), u = P.used[id] || 0, key = s + id, seen = st.seen[key] === undefined ? (st.seen[key] = u) : st.seen[key];
      if (u !== seen) { st.last[key] = G.round; st.seen[key] = u; } // a use (or a recharge of ours) restarts the clock
      if (u > 0 && every && G.round - (st.last[key] === undefined ? 0 : st.last[key]) >= every) { P.used[id] = u - 1; st.seen[key] = u - 1; st.last[key] = G.round; st.back = (st.back || 0) + 1; }
      if (rc.refillAt && rc.refillAt.includes(G.round) && st.refilled !== G.round + ':' + key && (P.used[id] || 0) > 0) { P.used[id]--; st.seen[key] = P.used[id]; st.back = (st.back || 0) + 1; st.refilled = G.round + ':' + key; }
    }
  });
}
// a per-LAP skill (Đổi Vận) put on the recharge kind: rc.lap = { ids, every, lateEvery, lateFrom }. Run at every commit: the lap record of the skill is kept at "spent" until the
// cooldown has passed since its last use (the engine's own per-lap limit is then never the one that blocks), and at "free" afterwards
function lapRecharge(T, G, cfg, st) {
  const S = G.skills, rc = cfg.recharge && cfg.recharge.lap; if (!S || !rc) return;
  S.pl.forEach((P, s) => {
    for (const id of P.ids) {
      if (!rc.ids.includes(id)) continue;
      const key = 'L' + s + id, u = P.used[id] || 0, cap = T.SKILLS.byId[id].limit.n;
      if (st.seen[key] === undefined) { st.seen[key] = 0; st.last[key] = -1e9; }
      if (u !== st.seen[key]) { st.seen[key] = u; st.last[key] = G.round; }
      const every = G.round >= (rc.lateFrom || 1e9) ? (rc.lateEvery || rc.every) : rc.every;
      P.lapUsed[id] = { lap: P.laps, n: G.round - st.last[key] >= every ? 0 : cap };
    }
  });
}

const ev = (T, G, s, to, from, n, V0) => { // value of landing on `to` after n steps from `from` (a board model, in money)
  const q = T.SQ[to], P = G.pl[s], r = { rent: 0, tax: 0, jail: 0, buy: 0, price: 0, cross: from + n >= T.N ? 1 : 0 };
  if (q.t === 'island') r.jail = 1;
  else if (q.t === 'tax') r.tax = T.r10(T.netWorth(G, s) * T.TAX_RATE);
  else if (T.isProp(to)) {
    const p = G.props[to];
    if (p.owner < 0) { const c = q.t === 'tour' ? T.tourPrice(G, s, to) : T.cumCost(to, 0, 1, G, s); if (P.cash >= c) { r.buy = 1; r.price = q.base || c; } }
    else if (p.owner !== s && T.isFoe(G, s, p.owner) && !p.mort) r.rent = T.rentFor(G, to, s);
  }
  r.v = -r.rent - r.tax - r.jail * T.JAIL_FEE + r.cross * T.SALARY + 0.1 * r.price * r.buy; // +10% of the price for a buy opportunity (stated assumption)
  return r;
};
const EVK = ['t1', 't2', 't3', 's4', 'rr'].flatMap(k => [k, k + '@1', k + '@2', k + '@3']); // @1 rounds 1-10, @2 rounds 11-20, @3 round 21+
const newDv = () => Object.fromEntries(EVK.map(k => [k, { n: 0, imp: 0, gain: 0, rent0: 0, rent1: 0, tax0: 0, tax1: 0, buy0: 0, buy1: 0, jail0: 0, jail1: 0, cross0: 0, cross1: 0 }]));
function evalRoll(T, G, s, from, n, dv, V0) {
  const r0 = ev(T, G, s, (from + n) % T.N, from, n, V0);
  const ph = G.round <= 10 ? '@1' : G.round <= 20 ? '@2' : '@3';
  const add = (k0, best, gain) => { for (const k of [k0, k0 + ph]) {
    const d = dv[k]; d.n++; if (gain > 1e-9) d.imp++; d.gain += gain;
    d.rent0 += r0.rent; d.rent1 += best.rent; d.tax0 += r0.tax; d.tax1 += best.tax; d.buy0 += r0.buy; d.buy1 += best.buy; d.jail0 += r0.jail; d.jail1 += best.jail; d.cross0 += r0.cross; d.cross1 += best.cross;
  } };
  for (const [k, w] of [['t1', 1], ['t2', 2], ['t3', 3]]) { // choose any landing within +-w of the roll (Thần Xúc Xắc generalised; t1 = the real skill, which offers only +1 or -1, not 0)
    let best = r0;
    for (let m = Math.max(1, n - w); m <= n + w; m++) { if (m === n) continue; const r = ev(T, G, s, (from + m) % T.N, from, m, V0); if (r.v > best.v) best = r; }
    add(k, best, best.v - r0.v);
  }
  { let best = r0; for (let m = 1; m <= 4; m++) { const r = ev(T, G, s, (from + m) % T.N, from, m, V0); if (r.v > best.v) best = r; } add('s4', best, best.v - r0.v); } // Súc Địa instead of the roll
  { // reroll: expected value of a fresh 2d6 against the roll in hand (use it when the expectation is better); the "best" fields hold the expected rent etc.
    let e = { v: 0, rent: 0, tax: 0, jail: 0, buy: 0, cross: 0 };
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) { const r = ev(T, G, s, (from + a + b) % T.N, from, a + b, V0); for (const x in e) e[x] += r[x] / 36; }
    if (e.v > r0.v) add('rr', e, e.v - r0.v); else add('rr', r0, 0);
  }
}

// a game again with one skill taken from one seat in the first commit (the paired lift, like balance/skillreport.js); light: no per-round records
function playLight(T, cfg, index, n, specs, off) {
  const st = { seen: {}, last: {} }; let done = false;
  const r = runGame(T, { seed: Sim.gameSeed(cfg.seed, index), seats: botSeats(T, n, cfg.chars), maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts,
    decide: specs ? Policies.makeDecide(T, specs) : null, plays: specs && cfg.opts.skills ? Policies.makePlays(T, specs) : null,
    onCommit: (evn, G) => {
      if (!done && off) { done = true; const P = G.skills.pl[off.seat]; P.ids = P.ids.filter(x => x !== off.skill); }
      if (cfg.recharge && G.phase === 'play') { if (G.round !== st.round) { st.round = G.round; recharge(T, G, cfg, st); } lapRecharge(T, G, cfg, st); }
    } });
  return { skill: off.skill, seat: off.seat, winner: r.winner, winTeam: r.G.winTeam, round: r.round, hash: r.hash };
}

function playOne(T, cfg, index) {
  const seed = Sim.gameSeed(cfg.seed, index), n = cfg.players[0] + (index % (cfg.players[1] - cfg.players[0] + 1));
  const specs = cfg.policy ? Policies.assign(cfg.policy, n, index, cfg.players[1] - cfg.players[0] + 1) : null;
  const rcState = { seen: {}, last: {} }; const ctl = Array(n).fill(0), hits = [], dmg = [], trigQ = [], nwPre = {}; const R = [], tel = [], opp = {}, oppSeen = new Set(), dv = newDv(), turnsOf = Array(n).fill(0);
  let last = 1, curG = null, V0 = 0, prevLeader = -1;
  const at = r => R[r - 1] || (R[r - 1] = { turns: 0, pay: {}, salary: 0, buy: 0, up: 0, sell: 0, take: 0, auc: 0, bk: 0, ev: null, cash: 0, nw: null, loan: 0 });
  const addPay = (o, why, amt) => { o.pay[why] = (o.pay[why] || 0) + amt; };
  const snap = (G, r) => { const o = at(r); o.nw = G.pl.map((p, s) => (p && G.seats[s] ? T.netWorth(G, s) : null)); o.cash = G.pl.reduce((a, p, s) => a + (p && G.seats[s] && !p.out ? p.cash : 0), 0); o.evOn = G.ev ? G.ev.id : null; };
  const r = runGame(T, { seed, seats: botSeats(T, n, cfg.chars), maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts,
    decide: specs ? Policies.makeDecide(T, specs) : null, plays: specs && cfg.opts.skills ? Policies.makePlays(T, specs) : null,
    onMetric: cfg.opts.skills ? e => { tel.push([curG ? curG.round : 1, e.seat, e.id, e.kind, e.value]); if (e.kind === 'trigger' && e.id === 'tauhoa') trigQ.push(e.value); } : null,
    onCommit: (evn, G) => {
      curG = G; if (!V0) V0 = T.startCapital(G);
      if (T.__setScaleRound) T.__setScaleRound(G.round);
      if (cfg.recharge && G.phase === 'play' && G.round !== rcState.round) { rcState.round = G.round; recharge(T, G, cfg, rcState); }
      if (cfg.recharge && G.phase === 'play') lapRecharge(T, G, cfg, rcState);
      const o = at(last);
      for (const x of evn.steps || []) {
        switch (x.k) {
          case 'dice': if (x.s !== undefined) { o.turns++; turnsOf[x.s]++; } break;
          case 'pay': addPay(o, x.why + (x.to >= 0 ? '' : '>bank'), x.amt); break;
          case 'move': o.salary += x.salary || 0; break;
          case 'build': if (x.free) break; if (x.from === 0) o.buy++; else o.up++; break;
          case 'buyTour': o.buy++; break;
          case 'takeover': o.take++; break;
          case 'aucWin': o.auc++; break;
          case 'sell': case 'forceSell': o.sell++; break;
          case 'bankrupt': o.bk++; break;
          case 'borrow': case 'loan': o.loan++; break;
          case 'event': o.ev = x.id; break;
          case 'skill': if (x.outcome === 'effect' && (x.id === 'tauhoa' || x.id === 'tietlo')) { // P0b: marginal money of one hit (tauhoa: rent x rentMult minus the rent; tietlo: the cut) and the victim's net worth after it
              const vic = x.id === 'tauhoa' ? x.on : x.s, amt = x.id === 'tauhoa' ? (trigQ.shift() || 0) : (x.money && x.money[0] ? x.money[0][1] : 0);
              dmg.push([last, vic, x.id, amt, nwPre[vic] === undefined ? -1 : nwPre[vic], G.pl[vic] ? T.netWorth(G, vic) : 0]); }
            if (x.outcome === 'use' && Number.isInteger(x.on) && x.on !== x.s) hits.push([last, x.on, x.id]); if (['phongan', 'phongtoa', 'dinhthan'].includes(x.id) && x.outcome === 'use' && Number.isInteger(x.on)) ctl[x.on]++; else if (x.id === 'diavong' && x.outcome === 'effect') { ctl[x.s]++; hits.push([last, x.s, 'diavong']); } break;
        }
      }
      // P0b: net worth of a seat that carries a rentUp / salaryCut mark, as of the end of this commit = its net worth just before the commit in which the mark is used up
      if (G.skills) G.skills.pl.forEach((P, s) => { if (P && P.fx && G.pl[s] && P.fx.some(m => m.id === 'rentUp' || m.id === 'salaryCut')) nwPre[s] = T.netWorth(G, s); });
      // counterfactual dice value: a normal roll (dice + move in this commit); ownership read after the commit (a Hacker takeover on landing is the only difference)
      if (cfg.eval && evn.steps) {
        const d = evn.steps.find(x => x.k === 'dice'), m = d && evn.steps.find(x => x.k === 'move' && x.s === d.s && !x.fly && x.n > 0);
        if (m && m.n === d.d[0] + d.d[1] && G.pl[d.s] && (!G.pl[d.s].jail || T.SQ[m.to].t === 'island')) evalRoll(T, G, d.s, m.from, m.n, dv, V0);
      }
      // opportunities: a skill that is legal at a decision step of the seat on turn
      if (G.phase === 'play' && G.skillsOn && (G.step === 'roll' || G.step === 'dice' || G.step === 'debt')) {
        const s = G.turn, key = s + '|' + G.round + '|' + G.step;
        if (!oppSeen.has(key)) {
          oppSeen.add(key);
          const ids = new Set(T.legalActions(G, s).filter(a => a.t === 'skill').map(a => a.id));
          for (const id of ids) { const l = ((opp[s] = opp[s] || {})[id] = opp[s][id] || []); l.push(G.round); }
        }
      }
      // dice-window skills (Đổi Vận, Thần Xúc Xắc) are only legal at the dice step, which a computer seat opens only when it wants to use one: their opportunity is
      // 'a roll of the seat with a use left, not sealed', seen at the roll step
      if (G.phase === 'play' && G.skillsOn && G.step === 'roll' && G.skills.pl[G.turn]) {
        const s = G.turn, key = 'd' + s + '|' + G.round;
        if (!oppSeen.has(key)) {
          oppSeen.add(key);
          for (const id of G.skills.pl[s].ids) if (T.SKILLS.byId[id].window.includes('dice') && id !== 'nguctrung' && Skills.canUse(G.skills, T.SKILLS, s, id, { window: 'dice' })) ((opp[s] = opp[s] || {})[id] = opp[s][id] || []).push(G.round);
        }
      }
      if (G.round !== last || G.phase === 'over') {
        for (let q = last; q < G.round; q++) { snap(G, q); at(q + 1); }
        if (G.phase === 'over') snap(G, G.round);
        const prevR = last; last = G.round;
        if (G.round !== prevR) { /* round advanced */ }
      }
    } });
  const G = r.G, nw = R.map(o => o.nw);
  const rec = { index, seed, n, phase: r.phase, winner: r.winner, how: r.how, round: r.round, turns: r.turns, hash: r.hash, V0,
    chars: G.pl.map(p => (p ? p.char : null)), out: G.pl.map(p => (p ? (p.out ? 1 : 0) : null)), rounds: R.map(o => ({ ...o, nw: undefined })), nw,
    picks: G.skills ? G.skills.pl.map((p, s) => (G.pl[s] && G.seats[s] ? p.ids : null)) : null, tel, opp, dv: cfg.eval ? dv : null, turnsOf, ctl, hits, dmg };
  if (G.mode === 'team') { rec.teams = G.seats.map(x => (x ? x.team : null)); rec.winTeam = G.winTeam; }
  if (specs) rec.policies = G.pl.map((p, s) => (p ? specs[s] : null));
  if (cfg.lift && rec.picks) { // lowest seat holding each skill
    const seen = new Set(); rec.lift = [];
    rec.picks.forEach((ids, s) => { for (const id of ids || []) if (!seen.has(id)) { seen.add(id); rec.lift.push(playLight(T, cfg, index, n, specs, { skill: id, seat: s })); } });
  }
  // alive rounds of each seat: the round of its bankruptcy (the first round whose snapshot has nw 0 after having been > 0), else the last round
  rec.alive = G.pl.map((p, s) => { if (!p || !G.seats[s]) return null; for (let q = 0; q < nw.length; q++) if (nw[q] && nw[q][s] === 0) return q + 1; return r.round; });
  return rec;
}

if (!isMainThread && workerData && workerData.paceWorker) {
  const T = loadT(workerData.cfg);
  parentPort.on('message', m => { try { parentPort.postMessage({ results: m.indices.map(i => playOne(T, workerData.cfg, i)) }); } catch (e) { parentPort.postMessage({ error: String(e && e.stack || e) }); } });
}

const rcOut = a => (a.recharge ? 'recharge ' + a.recharge : '') + (a.proto ? ' proto ' + a.proto : '');
async function main() {
  const a = Sim.parseArgs(process.argv.slice(2));
  const board = a.board || 'tycoon-hex';
  let balance = {};
  if (a.balance) { const { overridesOf } = require(path.join(ROOT, 'balance/validate.js')); balance = overridesOf(JSON.parse(fs.readFileSync(a.balance, 'utf8'))); }
  const proto = a.proto ? JSON.parse(a.proto) : null, recharge_ = a.recharge ? JSON.parse(a.recharge) : null;
  const T = loadT({ board, balance, proto });
  const pm = /^(\d+)(?:-(\d+))?$/.exec(String(a.players || 4));
  const players = [Number(pm[1]), Number(pm[2] || pm[1])];
  const opts = Sim.resolveOpts(a.opts, false).opts; if (a['no-skills'] === undefined) opts.skills = true;
  const cfg = { board, seed: Number(a.seed || 1), players, chars: [], maxRound: Number(a['max-round'] || 40), cash: 'luck', opts, balance, eval: a['no-eval'] === undefined && !proto, proto, recharge: recharge_, lift: a.lift !== undefined };
  if (a.policy) { const [b, alt, k] = a.policy.split(':'); cfg.policy = Policies.normalizePolicy({ base: b, alt, alts: Number(k || 1) }, players[0]); }
  const games = Number(a.games || 100), workers = Number(a.workers || 1), runDir = path.join(ROOT, 'balance/runs', a['run-id'] || ('pace-' + Date.now()));
  fs.mkdirSync(runDir, { recursive: true });
  const gf = path.join(runDir, 'pace.jsonl');
  if (rcOut(a)) cfg.note = rcOut(a);
  const done = new Set(); if (fs.existsSync(gf)) for (const l of fs.readFileSync(gf, 'utf8').split('\n')) { if (l) try { done.add(JSON.parse(l).index); } catch (e) { /* cut line */ } }
  const pending = []; for (let i = 0; i < games; i++) if (!done.has(i)) pending.push(i);
  fs.writeFileSync(path.join(runDir, 'pace-manifest.json'), JSON.stringify({ cfg, games, engineHash: Sim.engineHash(board, cfg), balanceHash: Sim.balanceHash(T), skillsHash: Sim.skillsHash(T.SKILLS), started: new Date().toISOString(), argv: process.argv.slice(2) }, null, 1));
  if (a.check) { // the observer must not change a game: same hash as balance/simulate.js playOne-equivalent run without the hooks
    const k = Number(a.check); let bad = 0;
    for (let i = 0; i < k; i++) {
      const specs = cfg.policy ? Policies.assign(cfg.policy, players[0] + (i % (players[1] - players[0] + 1)), i, players[1] - players[0] + 1) : null, n = players[0] + (i % (players[1] - players[0] + 1));
      const plain = runGame(T, { seed: Sim.gameSeed(cfg.seed, i), seats: botSeats(T, n, []), maxRound: cfg.maxRound, cash: cfg.cash, opts: cfg.opts, decide: specs ? Policies.makeDecide(T, specs) : null, plays: specs && cfg.opts.skills ? Policies.makePlays(T, specs) : null });
      if (plain.hash !== playOne(T, cfg, i).hash) bad++;
    }
    console.log(`observer check: ${k - bad}/${k} games identical to the plain run`); if (bad) process.exit(1);
  }
  const out = fs.createWriteStream(gf, { flags: 'a' });
  const t0 = Date.now();
  if (workers <= 1) { for (const i of pending) out.write(JSON.stringify(playOne(T, cfg, i)) + '\n'); }
  else {
    const batches = []; for (let k = 0; k < pending.length; k += 8) batches.push(pending.slice(k, k + 8));
    let next = 0, fin = 0;
    await new Promise((res, rej) => {
      for (let w = 0; w < workers; w++) {
        const W = new Worker(__filename, { workerData: { paceWorker: true, cfg } });
        const feed = () => { if (next < batches.length) W.postMessage({ indices: batches[next++] }); else { W.terminate(); if (++fin === workers) res(); } };
        W.on('message', m => { if (m.error) return rej(new Error(m.error)); for (const r of m.results) out.write(JSON.stringify(r) + '\n'); feed(); });
        W.on('error', rej); feed();
      }
    });
  }
  await new Promise(r => out.end(r));
  console.log(`${path.basename(runDir)}: ${pending.length} games in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
if (require.main === module && isMainThread) main().then(() => process.exit(0), e => { console.error(e); process.exit(2); });
module.exports = { playOne };
