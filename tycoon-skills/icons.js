// Skill icons (decision D17, docs/design/team-skills.md): one inline SVG per optional skill (26), a badge + a glyph on a 32x32 canvas.
// The COLOUR of the badge says the skill group (6 colour-blind-safe hues, Okabe-Ito based) and the SILHOUETTE of the badge says it too
// (circle, rounded square, hexagon, diamond, octagon, pentagon), so a group is readable without colour. Pure data + string building:
// no DOM, no fonts, no external assets, no script / style / event attributes, no references. Works in node and as a plain <script>.
//   const I = TycoonSkillIcons            (window.TycoonSkillIcons in the browser)
//   I.svg('sucdia', { size: 24, title: false, state: 'ready' | 'used' | 'blocked' | 'target' })  -> '<svg ...>...</svg>'
//   I.groupOf(id) -> 1..6     I.groupColor(idOrGroup) -> '#rrggbb'     I.has(id)     I.ids() -> the 26 ids     I.GROUPS[1..6]
//   I.info(id) -> { id, num, group, name, nameVi }
// The string has no xmlns (it is meant to be put inline in HTML); add xmlns="http://www.w3.org/2000/svg" yourself for a standalone file / data URI.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonSkillIcons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // color = badge fill, glyph = glyph colour (contrast >= 3:1 on color), dark = badge outline, shape = silhouette name
  const GROUPS = Object.freeze({
    1: Object.freeze({ color: '#0072B2', dark: '#00476E', glyph: '#FFFFFF', shape: 'circle',  name: 'Survival', nameVi: 'Sinh Tồn',  meaning: 'Giữ tiền và giữ mạng khi gặp nạn.' }),
    2: Object.freeze({ color: '#008F68', dark: '#005640', glyph: '#FFFFFF', shape: 'square',  name: 'Finance',  nameVi: 'Tài Chính', meaning: 'Kiếm thêm tiền từ tài sản, thẻ và ngân hàng.' }),
    3: Object.freeze({ color: '#F0E442', dark: '#8A7F00', glyph: '#1B1B1B', shape: 'hexagon', name: 'Movement', nameVi: 'Di Chuyển', meaning: 'Đổi bước đi và xúc xắc của mình.' }),
    4: Object.freeze({ color: '#D55E00', dark: '#8A3C00', glyph: '#FFFFFF', shape: 'diamond', name: 'Attack',   nameVi: 'Tấn Công',  meaning: 'Đánh vào tiền, thẻ và lương của đối thủ.' }),
    5: Object.freeze({ color: '#CC79A7', dark: '#8A4A70', glyph: '#1B1B1B', shape: 'octagon', name: 'Control',  nameVi: 'Khống Chế', meaning: 'Trói chân, khóa kỹ năng, đặt bẫy.' }),
    6: Object.freeze({ color: '#56B4E9', dark: '#1F6E9F', glyph: '#1B1B1B', shape: 'pentagon', name: 'Team',    nameVi: 'Đồng Đội',  meaning: 'Chỉ dùng ở Team Mode, phối hợp với đồng đội.' }),
  });

  // id -> [num, group, Hán-Việt name, plain Vietnamese name]; own table, no dependency on the registry
  const TABLE = [
    ['hoancot', 1, 'Hoán Cốt Đoạt Thai', 'Bán Đúng Giá'], ['bequan', 1, 'Bế Quan Tu Luyện', 'Tàng Hình'],
    ['kimdan', 1, 'Cửu Chuyển Kim Đan', 'Hoàn Tiền'], ['nguctrung', 3, 'Ngục Trung Luyện Công', 'Cướp Đường'],
    ['nhatban', 2, 'Nhất Bản Vạn Lợi', 'Sưu Tầm Sinh Lời'], ['mailo', 2, 'Mãi Lộ Tiền', 'Thu Phí Qua Đường'],
    ['thienhang', 2, 'Thiên Hàng Hoành Tài', 'Lộc Trời'], ['hoathach', 2, 'Hóa Thạch Thành Kim', 'Hóa Vàng'],
    ['sucdia', 3, 'Súc Địa Thành Thốn', 'Đi Đường Tắt'], ['thoikhong', 3, 'Thời Không Nghịch Chuyển', 'Đổi Vận'],
    ['thienco', 3, 'Thiên Cơ Toán Tận', 'Thần Xúc Xắc'], ['dihinh', 3, 'Di Hình Hoán Ảnh', 'Hoán Đổi'],
    ['phongtoa', 4, 'Phong Tỏa Kinh Mạch', 'Phong Tỏa Đầu Tư'], ['dieuthu', 4, 'Diệu Thủ Không Không', 'Trộm Thẻ'],
    ['tauhoa', 4, 'Tẩu Hỏa Nhập Ma', 'Tăng Giá Thuê'], ['tietlo', 4, 'Tiệt Lộ Đoạt Lương', 'Chặn Lương'],
    ['diavong', 5, 'Địa Võng Phược Tiên', 'Thiên La Địa Võng'], ['dinhthan', 5, 'Định Thân Pháp', 'Đóng Băng'],
    ['phongan', 5, 'Phong Ấn Thần Thông', 'Khóa Kỹ Năng'], ['cankhon', 5, 'Càn Khôn Kính', 'Phản Đòn'],
    ['cuucung', 2, 'Cửu Cung Trận', 'Sốt Đất'],
    ['tamlinh', 6, 'Tâm Linh Tương Thông', 'Chia Lộc'], ['songlong', 6, 'Song Long Hợp Bích', 'Khiên Đồng Đội'],
    ['dongsinh', 6, 'Đồng Sinh Cộng Tử', 'Viện Trợ Đồng Đội'], ['tamhuu', 6, 'Tâm Hữu Linh Tê', 'Hội Quân'],
    ['hoanno', 1, 'Hoãn Nợ Chi Thuật', 'Hoãn Nợ'], // 26 (ENG-5): the table follows the registry numbers, so it comes last although it is a group 1 skill
    ['dieukhien', 5, 'Điều Khiển Thân Pháp', 'Điều Khiển'], // 27 (ENG-7)
  ];
  const INFO = {};
  TABLE.forEach((r, i) => { INFO[r[0]] = Object.freeze({ id: r[0], num: i + 1, group: r[1], name: r[2], nameVi: r[3] }); });
  const IDS = Object.freeze(TABLE.map(r => r[0]));
  const has = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(INFO, id);
  const groupOf = id => { if (!has(id)) throw new Error('TycoonSkillIcons: unknown skill id ' + id); return INFO[id].group; };
  function groupColor(x) {
    const g = typeof x === 'number' ? x : has(x) ? INFO[x].group : NaN;
    if (!GROUPS[g]) throw new Error('TycoonSkillIcons: unknown skill id or group ' + x);
    return GROUPS[g].color;
  }

  // ── badge silhouettes (all within radius ~13 of the centre 16,16, so the 'target' ring fits) ──
  const f = n => String(Math.round(n * 100) / 100);
  const poly = (n, r, a0, cy = 16) => 'M' + Array.from({ length: n }, (_, k) => { const a = (a0 + 360 * k / n) * Math.PI / 180; return f(16 + r * Math.cos(a)) + ' ' + f(cy + r * Math.sin(a)); }).join('L') + 'Z';
  const SHAPES = {
    circle: { d: 'M16 3.2A12.8 12.8 0 1 1 16 28.8A12.8 12.8 0 1 1 16 3.2Z', s: 1 },
    square: { d: 'M10 3.5H22A6.5 6.5 0 0 1 28.5 10V22A6.5 6.5 0 0 1 22 28.5H10A6.5 6.5 0 0 1 3.5 22V10A6.5 6.5 0 0 1 10 3.5Z', s: 1 },
    hexagon: { d: poly(6, 13.6, -90), s: 0.95 },
    diamond: { d: poly(4, 14, -90), s: 0.78 },
    octagon: { d: poly(8, 13.6, -22.5), s: 0.98 },
    pentagon: { d: poly(5, 14, -90, 17.4), s: 0.9 },
  };

  // ── glyphs: drawn in a 16x16 box centred on 16,16 (x, y in 8..24), stroke 2, in the glyph colour c ──
  const S = c => `fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
  const P = (c, d) => `<path ${S(c)} d="${d}"/>`;                       // stroked path
  const F = (c, d) => `<path fill="${c}" stroke="${c}" stroke-width="1" stroke-linejoin="round" d="${d}"/>`; // filled path
  const D = (c, x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;   // filled dot
  const C = (c, x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" ${S(c)}/>`;       // ring
  const R = (c, x, y, w, h, rx = 1.5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${S(c)}/>`;
  const star = (() => { const pts = []; for (let k = 0; k < 10; k++) { const a = (-90 + 36 * k) * Math.PI / 180, r = k % 2 ? 3.7 : 8.4; pts.push(f(16 + r * Math.cos(a)) + ' ' + f(16.6 + r * Math.sin(a))); } return 'M' + pts.join('L') + 'Z'; })();
  const GLYPH = {
    // 1 Bán Đúng Giá: a price tag with a hole (sold at the full price)
    hoancot: c => P(c, 'M9 16L16 9H23V16L16 23Z') + D(c, 19.5, 12.5, 1.5),
    // 2 Tàng Hình: a figure whose shoulders fade into a dashed outline (head ring + dashed body) = invisible
    bequan: c => C(c, 16, 11.5, 3.2) + `<path d="M9 23.5C9 18.5 12 16 16 16C20 16 23 18.5 23 23.5" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="2.2 2.6" stroke-linecap="round"/>`,
    // 3 Hoàn Tiền: a circular arrow going back with a coin in the middle (a refund)
    kimdan: c => P(c, 'M22 12.2A7.5 7.5 0 1 0 23.5 16') + P(c, 'M22.5 7.5V12.5H17.5') + D(c, 16, 16, 2.4),
    // 4 Cướp Đường (P5, any double): two dice side by side on a diagonal, the front one with a pair of dots (a double)
    nguctrung: c => R(c, 8, 15, 8, 8) + R(c, 16, 9, 8, 8) + D(c, 10.8, 17.8, 1) + D(c, 13.2, 20.2, 1) + D(c, 18.8, 11.8, 1) + D(c, 21.2, 14.2, 1),
    // 5 Sưu Tầm Sinh Lời: a star (a completed collection pays out)
    nhatban: c => F(c, star),
    // 6 Thu Phí Qua Đường: a toll barrier (post, striped bar) and a coin
    mailo: c => P(c, 'M10 9V23M10 13H23') + P(c, 'M15 13L13 9M19 13L17 9') + C(c, 19.5, 19.5, 2.8),
    // 7 Lộc Trời: a cloud dropping coins
    thienhang: c => P(c, 'M11 15.5A3 3 0 0 1 11 9.5A5 5 0 0 1 20.5 8.5A3.5 3.5 0 0 1 21.5 15.5Z') + D(c, 12.5, 20.5, 1.7) + D(c, 19.5, 20.5, 1.7) + D(c, 16, 23.5, 1.7),
    // 8 Hóa Vàng: a gold bar with sparkles
    hoathach: c => P(c, 'M9 23L11.5 16H20.5L23 23Z') + P(c, 'M16 8.5V12M11.5 10L13 12.5M20.5 10L19 12.5'),
    // 9 Đi Đường Tắt: a curved shortcut ending in an arrow
    sucdia: c => P(c, 'M9 23Q9 10 22 10') + P(c, 'M18.5 6.5L22 10L18.5 13.5') + D(c, 9, 23, 1.8),
    // 10 Đổi Vận: an hourglass (time reversal / reroll)
    thoikhong: c => P(c, 'M10 8.5H22M10 23.5H22M11.5 8.5C11.5 15 20.5 15 20.5 23.5M20.5 8.5C20.5 15 11.5 15 11.5 23.5'),
    // 11 Thần Xúc Xắc: a die with pips
    thienco: c => R(c, 8.5, 8.5, 15, 15, 3) + D(c, 12.7, 12.7, 1.5) + D(c, 19.3, 19.3, 1.5) + D(c, 16, 16, 1.5),
    // 12 Hoán Đổi: two opposite arrows (swap squares)
    dihinh: c => P(c, 'M9 12H23M19 8L23 12L19 16') + P(c, 'M23 20H9M13 16L9 20L13 24'),
    // 13 Phong Tỏa Đầu Tư: a house under a "no" sign (cannot build / buy)
    phongtoa: c => C(c, 16, 16, 8.5) + P(c, 'M12.5 19V16L16 12.8L19.5 16V19Z') + P(c, 'M10 22L22 10'),
    // 14 Trộm Thẻ: one card (outline) being taken, a second card (solid) pulled out in front
    dieuthu: c => R(c, 8.5, 9, 9.5, 12.5, 2) + F(c, 'M14.5 11.5H21A1.5 1.5 0 0 1 22.5 13V22.5A1.5 1.5 0 0 1 21 24H14.5A1.5 1.5 0 0 1 13 22.5V13A1.5 1.5 0 0 1 14.5 11.5Z'),
    // 15 Tăng Giá Thuê: a house and an up arrow (rent goes up)
    tauhoa: c => P(c, 'M8.5 16L13.5 11L18.5 16V23H8.5Z') + P(c, 'M23 23V9M20 12L23 9L26 12'),
    // 16 Chặn Lương: a coin with its lower half taken (half the salary)
    tietlo: c => C(c, 16, 16, 7.5) + F(c, 'M8.5 16H23.5A7.5 7.5 0 0 1 8.5 16Z'),
    // 17 Thiên La Địa Võng: a spider web (trap)
    diavong: c => P(c, 'M16 8V24M8 16H24M10.3 10.3L21.7 21.7M21.7 10.3L10.3 21.7') + C(c, 16, 16, 4.5) + C(c, 16, 16, 8.5),
    // 18 Đóng Băng: a snowflake
    dinhthan: c => P(c, 'M16 8V24M9 12L23 20M9 20L23 12') + P(c, 'M13.5 9.5L16 12L18.5 9.5M13.5 22.5L16 20L18.5 22.5'),
    // 19 Khóa Kỹ Năng: a padlock
    phongan: c => R(c, 9.5, 15, 13, 9, 2) + P(c, 'M12.5 15V12A3.5 3.5 0 0 1 19.5 12V15') + D(c, 16, 19.5, 1.5),
    // 20 Phản Đòn: a hand mirror with a glint (reflects)
    cankhon: c => `<ellipse cx="16" cy="14" rx="6" ry="7" ${S(c)}/>` + P(c, 'M16 21V24.5M13 24.5H19') + P(c, 'M13 11.5L15 9.5'),
    // 21 Sốt Đất: a flame (a hot square: rent goes up)
    cuucung: c => P(c, 'M17.5 6C17.5 10 23 12.5 23 18.5A7 7 0 0 1 9 18.5C9 15.5 10.5 13.5 12.5 11.5C12.7 13.5 13.7 14.5 15 14.8C14.3 11.5 15 8.5 17.5 6Z') + F(c, 'M16 24.5C14 24.5 12.8 23.2 12.8 21.6C12.8 19.9 14.4 19.2 15.2 17.5C17 18.8 19.2 19.8 19.2 21.8C19.2 23.4 18 24.5 16 24.5Z'),
    // 22 Chia Lộc: two heads linked by waves (money shared with the teammate)
    tamlinh: c => C(c, 10.5, 19, 3) + C(c, 21.5, 19, 3) + P(c, 'M11 12Q13.5 8.5 16 12T21 12'),
    // 23 Khiên Đồng Đội: a shield divided in two (one shield for each member)
    songlong: c => P(c, 'M16 8L23 10.5V16.5C23 20.5 19.5 23 16 24.5C12.5 23 9 20.5 9 16.5V10.5Z') + P(c, 'M16 8V24.5'),
    // 24 Viện Trợ Đồng Đội: a heart (help the teammate in debt)
    dongsinh: c => P(c, 'M16 23C8 17 9 10 13.5 10C15 10 16 11 16 12.5C16 11 17 10 18.5 10C23 10 24 17 16 23Z'),
    // 25 Hội Quân: a jump arc from one dot to another (go to the teammate)
    // 26 Hoãn Nợ: a small hourglass (time) next to a coin (the debt waits)
    hoanno: c => P(c, 'M9 8.5H17M9 23.5H17M10 8.5C10 14 16 14 16 23.5M16 8.5C16 14 10 14 10 23.5') + C(c, 21.5, 19.5, 3) + D(c, 21.5, 19.5, 1),
    // 27 Điều Khiển: a die (the throw) with a padlock in front (the thrower's hand is locked)
    dieukhien: c => R(c, 7.5, 7.5, 12, 12, 2.5) + D(c, 11, 11, 1.3) + D(c, 16, 16, 1.3) + R(c, 15.5, 17.5, 9.5, 7, 1.6) + P(c, 'M17.8 17.5V16A2.45 2.45 0 0 1 22.7 16V17.5'),
    tamhuu: c => D(c, 9.5, 21.5, 2.2) + D(c, 22.5, 21.5, 2.2) + P(c, 'M10 18Q16 5 22 17.5M18.5 16.2L22 17.8L22.6 14'),
  };

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const STATES = ['ready', 'used', 'blocked', 'target'];
  const GREY = '#6B7280', GREY_DARK = '#374151', GREY_GLYPH = '#F3F4F6';

  function svg(id, opts) {
    if (!has(id)) throw new Error('TycoonSkillIcons: unknown skill id ' + id);
    const o = opts || {};
    const size = Number.isFinite(o.size) && o.size > 0 ? o.size : 24;
    const state = STATES.includes(o.state) ? o.state : 'ready';
    const g = GROUPS[INFO[id].group], sh = SHAPES[g.shape];
    const blocked = state === 'blocked';
    const fill = blocked ? GREY : g.color, edge = blocked ? GREY_DARK : g.dark, ink = blocked ? GREY_GLYPH : g.glyph;
    let body = `<path d="${sh.d}" fill="${fill}" stroke="${edge}" stroke-width="1.5" stroke-linejoin="round"/>`
      + `<g transform="translate(16 16) scale(${sh.s}) translate(-16 -16)">${GLYPH[id](ink)}</g>`;
    if (blocked) body += '<path d="M6.5 25.5L25.5 6.5" stroke="#1F2937" stroke-width="4.4" stroke-linecap="round"/><path d="M6.5 25.5L25.5 6.5" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>';
    if (state === 'used') body = `<g opacity="0.38">${body}</g>`;
    if (state === 'target') body = '<circle cx="16" cy="16" r="14.3" fill="none" stroke="#FFFFFF" stroke-width="3.2"/><circle cx="16" cy="16" r="14.3" fill="none" stroke="#D6006B" stroke-width="1.8"/>' + body;
    const title = o.title ? `<title>${esc(INFO[id].nameVi + ' (' + INFO[id].name + ')')}</title>` : '';
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" role="img" data-skill="${id}" data-group="${INFO[id].group}" data-state="${state}"${o.title ? '' : ' aria-hidden="true"'}${o.title ? ` aria-label="${esc(INFO[id].nameVi)}"` : ''}>${title}${body}</svg>`;
  }

  return { GROUPS, STATES, groupOf, groupColor, has, svg, ids: () => IDS.slice(), info: id => { if (!has(id)) throw new Error('TycoonSkillIcons: unknown skill id ' + id); return INFO[id]; } };
});
