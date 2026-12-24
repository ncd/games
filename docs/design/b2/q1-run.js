#!/usr/bin/env node
// Q1 precondition helper: plays ONE side (a run dir) of a table with a seat policy, because `balance/compare.js` and `balance/simulate.js` have no
// --policy flag (a policy is an API option). The two sides are then compared with the normal CLI: balance/compare.js --a <dirA> --b <dirB>.
//   node docs/design/b2/q1-run.js --policy <all-builtin|all-strategic|mixed> --board <b> --games <n> --seed <s> --players <a-b> --run-id <id> [--balance <file>] [--workers 1]
// all-builtin = no policy (the plain Thường table); all-strategic = every seat plays the strategic (Khó) bot; mixed = one strategic seat among builtin seats.
const { simulate, parseArgs } = require('../../../balance/simulate.js');
const a = parseArgs(process.argv.slice(2));
const POL = { 'all-builtin': null, 'all-strategic': { base: 'strategic' }, mixed: { base: 'builtin', alt: 'strategic', alts: 1 } };
if (!(a.policy in POL)) { console.error('--policy must be one of ' + Object.keys(POL).join(', ')); process.exit(2); }
const o = { board: a.board, games: a.games, seed: a.seed, players: a.players, runId: a['run-id'], workers: a.workers === undefined ? 1 : a.workers };
if (a.balance) o.balance = a.balance;
if (POL[a.policy]) o.policy = POL[a.policy];
simulate(o, m => { if (/done|finished/i.test(m)) console.log(m); }).then(r => console.log('run dir', r.runDir), e => { console.error(e.message); process.exit(1); });
