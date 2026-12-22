const T = require('../tycoon/engine.js');
module.exports = require('./_tycoon_room.js')({
  prefix: 'typhu2-vibe-', engine: T,
  joinOrder: [0, 2, 1, 3], // người đầu (chủ phòng) ghế 0, khách vào ngồi so le quanh bàn
  cfgKeys: ['charRand', 'noEv', 'mortOn', 'aucOn', 'loanOn'],
  extraIntents: { borrow: (ctl, s, d) => ctl.doBorrow(s, d.amt), repay: (ctl, s) => ctl.doRepay(s) },
});
