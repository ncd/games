// Tycoon 2: one room type for both boards (tycoon2/maps.js); the owner picks the board in the lobby.
const E = require('../tycoon2/engine.js');
const maps = {};
for (const [key, m] of Object.entries(E.maps.MAPS)) maps[key] = { engine: E.forMap(key), joinOrder: m.joinOrder };
module.exports = require('./_tycoon_room.js')({
  prefix: 'tycoon2-', maps, mapKey: E.maps.DEFAULT_MAP,
  cfgKeys: ['charRand', 'noEv', 'mortOn', 'aucOn', 'loanOn', 'teamMode', 'botHard', 'skillsOn'],
  extraIntents: { borrow: (ctl, s, d) => ctl.doBorrow(s, d.amt), repay: (ctl, s) => ctl.doRepay(s) },
});
