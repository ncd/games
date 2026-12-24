// Test helper for the skill recharge cadence (P1, docs/design/skills-engine-integration.md §9.12): put a skill of a seat into the "all charges spent" state
// the way a real use would, or give the charges back, without playing the uses. The clock rule is the engine's own (TycoonSkills.countUse), not a copy.
'use strict';
const K = require('../tycoon-skills/skills.js');
// exhaust(S, seat, id[, n]): books n uses (default: all the charges) in the state's current round
function exhaust(S, seat, id, n) { K.countUse(S, K.REGISTRY, seat, id, n === undefined ? K.REGISTRY.byId[id].limit.n : n); }
// refill(S, seat, id): every charge back (the counter of total uses is left as it is, except for a skill that does not recharge)
function refill(S, seat, id) { const P = S.pl[seat]; if (P.rc && P.rc[id]) P.rc[id].q = []; else P.used[id] = 0; }
module.exports = { exhaust, refill };
