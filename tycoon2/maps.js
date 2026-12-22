// Tycoon 2: the two boards a game can be played on. Hand-written (not generated).
// Shared by the browser (tycoon2/index.html), the rules (tycoon2/engine.js) and the server room (engines/tycoon2.js).
// A map only overrides board-shaped values; everything else (rules, balance, UI) comes from tycoon-hex,
// so a map that overrides nothing (hex) behaves exactly like tycoon-hex.
//   NS, PER, SIDES       seats, squares per side (corner included), number of sides
//   buildSQ({ C, T, CH }) square list (omit: tycoon-hex board)
//   START_CASH, GROUP_WIN, LANDMARK_WIN, GOLD_N, LENS   engine constants to replace (omit: tycoon-hex value)
//   joinOrder            seat order for players joining an online room (first = room creator)
//   K_MAX                page only: limit of the board tilt on big screens (1 = top-down; omit: 0.9 like tycoon-hex)
//   ROT45                page only: square board turned 45° into a diamond before tilting
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Tycoon2Maps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAPS = {
    // classic square board of tycoon/ (32 squares, 4 players)
    square: {
      key: 'square', name: 'Tứ Phương', shape: 'Bàn vuông',
      NS: 4, PER: 8, SIDES: 4,
      buildSQ: ({ C, T, CH }) => [
        { t: 'start', name: 'Bắt Đầu' }, C('Cà Mau', 0, 100), C('Đà Lạt', 0, 100), CH, C('Lạng Sơn', 1, 120), T('Vũng Tàu', 150, 80), C('Thái Bình', 1, 120), C('Ninh Bình', 1, 140),
        { t: 'island', name: 'Côn Đảo' }, C('Pleiku', 2, 160), C('Ninh Thuận', 2, 160), T('Hạ Long', 180, 160), C('Tây Ninh', 3, 180), CH, C('Hải Phòng', 3, 200), T('Nha Trang', 210, 160),
        { t: 'festival', name: 'Đại Nhạc Hội' }, C('Thanh Hoá', 4, 220), C('Sa Pa', 4, 240), { t: 'tax', name: 'Thuế' }, C('Hội An', 5, 260), T('Phú Quốc', 250, 240), C('Huế', 5, 260), C('Đà Nẵng', 5, 280),
        { t: 'bus', name: 'Bến Xe' }, C('Bình Dương', 6, 300), C('Cần Thơ', 6, 320), CH, T('Đồ Sơn', 300, 320), { t: 'casino', name: 'Sòng Bài' }, C('Hà Nội', 7, 380), C('Sài Gòn', 7, 400),
      ],
      START_CASH: 2000, GROUP_WIN: 3, LANDMARK_WIN: 5, GOLD_N: 3,
      ROT45: true, // page only: drawn as a 45° diamond, the 3D look of the original square game
      K_MAX: 0.62, // page only: strongest tilt of the board on big screens (hex formula would give ~0.9, almost top-down)
      LENS: [{ key: 'short', label: 'Ngắn', rounds: 15, time: '20–30 phút' }, { key: 'mid', label: 'Vừa', rounds: 25, time: '40–60 phút' }, { key: 'long', label: 'Dài', rounds: 40, time: 'hơn 1 giờ' }],
      joinOrder: [0, 2, 1, 3],
    },
    // hexagon board of tycoon-hex/ (42 squares, 10 players): no overrides
    hex: {
      key: 'hex', name: 'Lục Hợp', shape: 'Bàn lục giác',
      NS: 10, PER: 7, SIDES: 6,
      joinOrder: [0, 5, 2, 7, 3, 8, 1, 6, 4, 9],
    },
  };
  const DEFAULT_MAP = 'square';
  const mapOf = k => MAPS[k] || MAPS[DEFAULT_MAP];
  // short line under the map name
  const mapLine = m => `2–${m.NS} người`;
  return { MAPS, DEFAULT_MAP, mapOf, mapLine };
});
