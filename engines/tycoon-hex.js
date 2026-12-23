const T = require('../tycoon-hex/engine.js');
module.exports = require('./_tycoon_room.js')({
  prefix: 'typhu6-vibe-', engine: T,
  joinOrder: [0, 5, 2, 7, 3, 8, 1, 6, 4, 9], // người đầu (chủ phòng) ghế 0, khách vào ngồi so le quanh bàn
  cfgKeys: ['charRand', 'noEv', 'mortOn', 'aucOn', 'loanOn', 'teamMode', 'botHard', 'skillsOn'],
  extraIntents: { borrow: (ctl, s, d) => ctl.doBorrow(s, d.amt), repay: (ctl, s) => ctl.doRepay(s) },
});
