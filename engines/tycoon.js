// Cờ Tỷ Phú (Tycoon 4): square board of Tycoon 2 (rules in tycoon2/engine.js), its own room prefix.
const T = require('../tycoon2/engine.js').forMap('square');
module.exports = require('./_tycoon_room.js')({
  prefix: 'typhu2-vibe-', engine: T,
  joinOrder: [0, 2, 1, 3], // người đầu (chủ phòng) ghế 0, khách vào ngồi so le quanh bàn
  cfgKeys: ['charRand', 'noEv', 'mortOn', 'aucOn', 'loanOn', 'teamMode', 'botHard', 'skillsOn'],
  extraIntents: { borrow: (ctl, s, d) => ctl.doBorrow(s, d.amt), repay: (ctl, s) => ctl.doRepay(s) },
});
