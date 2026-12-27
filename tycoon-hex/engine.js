// Luật & bộ điều khiển ván Cờ Tỷ Phú Lục Giác, dùng chung cho trình duyệt (chơi với máy) và máy chủ (engines/tycoon-hex.js).
// Không đụng tới DOM. Tách ra từ tycoon-hex/index.html (tests/split_tycoon.js); sửa luật thì sửa ở đây.
// createController(o): o = { onCommit(ev, G), setTimeout, clearTimeout, now, canDrive(), decide, onReject }
//   plays(G, s) → boolean (optional, default true): whether the decide / decideAsync hook serves seat s; false = the seat is plain (built-in computer + built-in skill rules)
//   decide(G, s, legal) (optional, Balance Lab): chooses the action of a computer-played seat among legalActions;
//   null / undefined = the built-in computer (botAct). onReject(s, action): decide returned an action the rules refused — giữ G, chạy luật, đánh thay máy / người vắng mặt.
//   decideAsync(G, s, legal) → Promise<action | null> (optional, V9 Web Worker bot): the same decision made off the main thread; preferred over `decide` when both are given.
//   It must not change G. The answer is applied only if the game is still at the same G.seq, turn and controller (a late answer is dropped, the seat is retried once the
//   game moves on); a rejected promise or null = the built-in computer. Timeout / fallback to a synchronous bot belong to the hook (tycoon-bots/async.js).
//   pace() → number (optional, default 1): stretches the wait before a computer's next action, to match a page that plays its animations slower. Timers only, never the rules.
// withBalance(overrides): the same rules with other balance numbers (BALANCE below), for the Balance Lab.
(function (root, factory) {
  const make = ovr => Object.assign(factory(ovr), { withBalance: o => make(o) });
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.TycoonHexEngine = make();
})(typeof self !== 'undefined' ? self : this, function (BAL_OVR) {
'use strict';
const crypto = (typeof globalThis !== 'undefined' && globalThis.crypto) || require('crypto').webcrypto;
// optional skills (docs/design/skills-engine-integration.md, S2-B): the skill engine arrives as the browser global TycoonSkills (a script tag before
// this file) or, in Node / on the server, through require (the path is the same from tycoon-hex/, tycoon2/ and tycoon/). A game without skills
// never touches it, so a page or tool that does not load it keeps working; only a game that asks for skills needs it.
const SK = typeof TycoonSkills !== 'undefined' ? TycoonSkills : (typeof require === 'function' ? (() => {
  try { return require('../tycoon-skills/skills.js'); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND') return null; throw e; }
})() : null);
// random source of the rules. The real game always uses the default (crypto / Math.random); the Balance Lab
// plugs a seeded generator with setRng() so a game can be replayed from its seed. tag = random stream:
// 'setup' (start of a game), 'dice', 'deck' (Cơ Hội deck), 'proc' (chances of abilities and events), 'bot' (computer choices)
const RNG_DEFAULT = {
  random: tag => Math.random(),
  u8: tag => crypto.getRandomValues(new Uint8Array(1))[0],
  u32s: (n, tag) => crypto.getRandomValues(new Uint32Array(n)),
};
let RNG = RNG_DEFAULT;
const setRng = r => { RNG = r || RNG_DEFAULT; };
const PER = 7, N = PER * 6;
const NS = 10, SEATS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const COLORS = [
  { name: 'Đỏ', main: '#e53935', soft: '#fde2e0', mid: '#f4a19c' },
  { name: 'Xanh dương', main: '#1e6fd8', soft: '#dce8fb', mid: '#94b9ee' },
  { name: 'Vàng', main: '#f5b700', soft: '#fff2c6', mid: '#f8d56b' },
  { name: 'Xanh lá', main: '#2e9d4f', soft: '#daf1e1', mid: '#8fd0a2' },
  { name: 'Tím', main: '#8e44ad', soft: '#efe2f6', mid: '#c9a3dc' },
  { name: 'Cam', main: '#f57c00', soft: '#fee8d2', mid: '#f9b77a' },
  { name: 'Hồng', main: '#e0509a', soft: '#fbe2ef', mid: '#efa3c8' },
  { name: 'Xanh ngọc', main: '#00a3a3', soft: '#d6f2f2', mid: '#7fd1d1' },
  { name: 'Nâu', main: '#8d5524', soft: '#f1e3d6', mid: '#c9a27f' },
  { name: 'Xám', main: '#546e7a', soft: '#e3e9ec', mid: '#a7b6bd' },
];
// tên máy: tên người như Ma Sói, xáo một lần mỗi lần mở trang (xem trước và vào ván cùng tên), không trùng tên người chơi
const BOT_NAMES = (a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })(
  ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hoa', 'Khang', 'Lan', 'Linh', 'Long', 'Mai', 'Minh', 'Nam', 'Ngọc', 'Phúc', 'Quân', 'Sơn', 'Thảo', 'Trang', 'Tú', 'Vy', 'Yến']);
function botName(seats, k) {
  const used = new Set(seats.filter((x, j) => x && j !== k && x.name).map(x => x.name.trim().toLowerCase()));
  return BOT_NAMES.find(n => !used.has(n.toLowerCase())) || 'Máy ' + (k + 1);
}
// chia màu đầu ván: người giữ màu đã chọn (không trùng), máy và người chưa chọn lấy màu còn trống
function assignColors(seats) {
  const used = new Set();
  seats.forEach(x => {
    if (x && x.type === 'human' && Number.isInteger(x.color) && COLORS[x.color] && !used.has(x.color)) used.add(x.color);
    else if (x) x.color = null;
  });
  seats.forEach((x, k) => {
    if (!x || x.color !== null) return;
    x.color = [k, ...COLORS.keys()].find(c => !used.has(c));
    used.add(x.color);
  });
  // đặt lại tên máy theo thứ tự ghế (sau tên người để không trùng)
  seats.forEach(x => { if (x && x.type === 'bot') x.name = null; });
  seats.forEach((x, k) => { if (x && x.type === 'bot') x.name = botName(seats, k); });
}
const GROUPS = [
  { name: 'Xanh da trời', color: '#7cc8ea', light: true },
  { name: 'Xanh nước biển', color: '#1e6fd8' },
  { name: 'Xanh lá nhạt', color: '#8fd36b', light: true },
  { name: 'Xanh lá đậm', color: '#27ae60' },
  { name: 'Cam', color: '#f39c12' },
  { name: 'Đỏ', color: '#e74c3c' },
  { name: 'Hồng', color: '#e0509a' },
  { name: 'Tím', color: '#8e44ad' },
];
const C = (name, g, base) => ({ t: 'city', name, g, base });
const T = (name, price, rent) => ({ t: 'tour', name, price, rent });
const CH = { t: 'chance', name: 'Cơ Hội' };
// 42 ô lục giác: 6 ô góc, mỗi cạnh 6 ô thường (4 thành phố, 1 Cơ Hội, 1 điểm du lịch) → 24 thành phố (8 nhóm × 3), 6 điểm du lịch, 6 Cơ Hội
const CORNERS = [{ t: 'start', name: 'Bắt Đầu' }, { t: 'island', name: 'Côn Đảo' }, { t: 'festival', name: 'Đại Nhạc Hội' }, { t: 'bus', name: 'Bến Xe' }, { t: 'tax', name: 'Thuế' }, { t: 'casino', name: 'Sòng Bài' }];
const CITY_LIST = [['Cà Mau', 100], ['Bạc Liêu', 100], ['Đà Lạt', 120], ['Lạng Sơn', 140], ['Thái Bình', 140], ['Ninh Bình', 160], ['Pleiku', 160], ['Ninh Thuận', 160], ['Buôn Ma Thuột', 180],
  ['Tây Ninh', 180], ['Vinh', 200], ['Hải Dương', 200], ['Thanh Hoá', 220], ['Sa Pa', 240], ['Quy Nhơn', 240], ['Hội An', 260], ['Huế', 260], ['Đà Nẵng', 280],
  ['Bình Dương', 300], ['Cần Thơ', 320], ['Biên Hoà', 320], ['Hải Phòng', 360], ['Hà Nội', 380], ['Sài Gòn', 400]];
const TOUR_LIST = [['Vũng Tàu', 150, 80], ['Sầm Sơn', 180, 120], ['Hạ Long', 210, 160], ['Nha Trang', 240, 200], ['Phú Quốc', 270, 260], ['Đồ Sơn', 300, 320]];
const SIDE_PATTERN = ['C', 'C', 'CH', 'C', 'T', 'C'];
const SQ = (() => {
  const out = []; let ci = 0, ti = 0;
  for (let k = 0; k < 6; k++) { out.push(CORNERS[k]); for (const t of SIDE_PATTERN) out.push(t === 'C' ? C(CITY_LIST[ci][0], Math.floor(ci / 3), CITY_LIST[ci++][1]) : t === 'T' ? T(...TOUR_LIST[ti++]) : CH); }
  return out;
})();
// năm cấp nhà: chi phí từng bước và phí tham quan tính theo giá gốc của thành phố
const LEVELS = [null,
  { name: 'Nhà', icon: '🏠', cost: 1, rent: 0.35 },
  { name: 'Biệt thự', icon: '🏡', cost: 0.6, rent: 0.8 },
  { name: 'Chung cư', icon: '🏢', cost: 0.8, rent: 1.5 },
  { name: 'Khách sạn', icon: '🏨', cost: 1.2, rent: 2.6 },
  { name: 'Biểu tượng', icon: '🗼', cost: 2, rent: 4.5 },
];
const START_CASH = 3000, SALARY = 300, JAIL_FEE = 100, BUS_FEE = 40, FEST_FEE = 40, CASINO_BET = 100, TAX_RATE = 0.1, LIFT_MULT = 2;
const START_POS = 0, ISLAND_POS = PER, FEST_POS = 2 * PER, BUS_POS = 3 * PER;
const ALL = SQ.map((q, i) => i);
const CITIES = ALL.filter(i => SQ[i].t === 'city'), TOURS = ALL.filter(i => SQ[i].t === 'tour'), PROPS = ALL.filter(i => SQ[i].t === 'city' || SQ[i].t === 'tour');
// mỗi điểm du lịch một biểu tượng riêng cho dễ phân biệt
const TOUR_ICON = { 'Vũng Tàu': '🌅', 'Sầm Sơn': '🌊', 'Hạ Long': '⛰️', 'Nha Trang': '🏖️', 'Phú Quốc': '🏝️', 'Đồ Sơn': '🎡' };
const tourIcon = i => TOUR_ICON[SQ[i].name] || '🏖️';
const isProp = i => SQ[i].t === 'city' || SQ[i].t === 'tour';
const GROUP_IDX = GROUPS.map((g, k) => CITIES.filter(i => SQ[i].g === k));
// bốn hàng (cạnh bàn), chỉ tính ô đất
const SIDES = Array.from({ length: 6 }, (_, sd) => PROPS.filter(i => i > sd * PER && i < (sd + 1) * PER));
const r10 = v => Math.round(v / 10) * 10;
const fmt = n => '$' + Math.round(Math.abs(n)).toLocaleString('vi-VN');
const LENS = [{ key: 'short', label: 'Ngắn', rounds: 15, time: '35–50 phút' }, { key: 'mid', label: 'Vừa', rounds: 30, time: '1–1,5 giờ' }, { key: 'long', label: 'Dài', rounds: 40, time: 'hơn 1,5 giờ' }];
const lenHint = k => { const L = LENS.find(x => x.key === k) || LENS[1]; return `Thắng ngay khi đối thủ phá sản hết, đủ ${GROUP_WIN} nhóm màu, cả một cạnh bàn, 6 điểm du lịch hoặc ${LANDMARK_WIN} Biểu tượng. Hết ${L.rounds} vòng thì ai giàu nhất thắng. Khoảng ${L.time}.`; };

// ── nhân vật: mỗi người một kỹ năng (nhóm giảm tiền / tăng tiền / di chuyển / phá đối thủ / phòng thủ / may mắn) ──
// ── balance numbers of the character abilities ──
// BALANCE is the single source of the default values (the real game always uses them). The Balance Lab tries other
// values with withBalance({ ROB_RATE: 0.12, ... }) (Tycoon 2: forMap(key, overrides)); unknown keys are rejected.
const BALANCE = Object.freeze({
  // Chủ Ngân Hàng (BANKER_CAP: null = no cap)
  BANKER_RATE: 0.025, BANKER_CAP: null,
  // tỉ lệ / số tiền của các kỹ năng cũ (bàn 6 người: chỉnh riêng cho cân bằng, khác bản 4 người)
  ROB_RATE: 0.15, ROBIN_RATE: 0.1, CHARM_CHANCE: 0.15, GAMBLER_CHANCE: 0.12, AVENGER_CHANCE: 1, PARTIER_CHANCE: 0.5, WIZARD_CHANCE: 1,
  INSURE_PREMIUM: 50, INVESTOR_TOP: 3, NEWS_PAY: 100, WIZARD_HITS: 2, FAIRY_OFF: 0.25, CHEF_BONUS: 0.4, RACER_ROLLS: 7, PHOENIX_RANK: 2,
  // tỉ lệ / số tiền các kỹ năng khác (chỉnh theo mô phỏng máy đấu máy cho cân bằng)
  MC_MULT: 2, BOSS_OFF: 0.25, RICH_BONUS: 0.2, DIVA_MULT: 3, TOURIST_OFF: 0.4, MONKEY_DBL: 0.2, MONKEY_PAY: 50, DANCER_CHANCE: 1, LANDLORD_CHANCE: 0.5, HACK_CHANCE: 0.15, PILOT_LAPS: 2, PHOENIX_MULT: 1.5, AVENGER_BACK: 0.85,
  // Nhà Đầu Tư, Thu Ngân, Nhà Sưu Tầm, Luật Sư, Người Bảo Hiểm, Cảnh Sát, Nhà Báo, Kiến Trúc Sư
  INVESTOR_RATE: 0.8, CASHIER_CUT: 0.6, COLLECTOR_OFF: 0.3, COLLECTOR_BONUS: 125, LAWYER_FINE: 300, INSURE_CASH: 1000, POLICE_CHANCE: 0.2, SCOOP_PAY: 300, MAGNET_RANGE: 3,
});
// the overrides may carry one reserved key, `skills`: { <skill id>: { params, variant } } (the candidate-file format of the optional skills,
// tycoon-skills/skills.js withSkillParams); everything else is a balance number of BALANCE and unknown keys are still rejected
const { skills: SKILL_OVR, ...BAL_ONLY } = BAL_OVR || {};
const BAL = (() => {
  const o = BAL_ONLY, out = Object.assign({}, BALANCE);
  for (const k of Object.keys(o)) {
    if (!(k in BALANCE)) throw new Error('withBalance: unknown balance key ' + k);
    if (o[k] !== null && (typeof o[k] !== 'number' || !Number.isFinite(o[k]))) throw new Error('withBalance: ' + k + ' must be a finite number');
    out[k] = o[k];
  }
  return Object.freeze(out);
})();
// registry of the optional skills in use: the default one, or the default with the params / variants of `skills` overridden (throws on a bad id,
// key, variant or range, like the balance keys above). null when the skill module is not loaded. Exported as SKILLS; G never stores it.
const REG = (() => {
  if (SKILL_OVR === undefined || SKILL_OVR === null) return SK ? SK.REGISTRY : null;
  if (!SK) throw new Error('withBalance: skills overrides need tycoon-skills/skills.js (TycoonSkills is not loaded)');
  return SK.withSkillParams(SKILL_OVR);
})();
// the skill state of a game, or null when skills are off (the default: no G.skills at all). Every skill hook starts with `const S = sk(G); if (!S) …`
const sk = G => (G && G.skillsOn && G.skills) || null;
const BANKER_RATE = BAL.BANKER_RATE, BANKER_CAP = BAL.BANKER_CAP ?? Infinity;
const ROB_RATE = BAL.ROB_RATE, ROBIN_RATE = BAL.ROBIN_RATE, CHARM_CHANCE = BAL.CHARM_CHANCE, GAMBLER_CHANCE = BAL.GAMBLER_CHANCE, AVENGER_CHANCE = BAL.AVENGER_CHANCE, PARTIER_CHANCE = BAL.PARTIER_CHANCE, WIZARD_CHANCE = BAL.WIZARD_CHANCE;
const INSURE_PREMIUM = BAL.INSURE_PREMIUM, INVESTOR_TOP = BAL.INVESTOR_TOP, NEWS_PAY = BAL.NEWS_PAY, WIZARD_HITS = BAL.WIZARD_HITS, FAIRY_OFF = BAL.FAIRY_OFF, CHEF_BONUS = BAL.CHEF_BONUS, RACER_ROLLS = BAL.RACER_ROLLS, PHOENIX_RANK = BAL.PHOENIX_RANK;
const MC_MULT = BAL.MC_MULT, BOSS_OFF = BAL.BOSS_OFF, RICH_BONUS = BAL.RICH_BONUS, DIVA_MULT = BAL.DIVA_MULT, TOURIST_OFF = BAL.TOURIST_OFF, MONKEY_DBL = BAL.MONKEY_DBL, MONKEY_PAY = BAL.MONKEY_PAY, DANCER_CHANCE = BAL.DANCER_CHANCE, LANDLORD_CHANCE = BAL.LANDLORD_CHANCE, HACK_CHANCE = BAL.HACK_CHANCE, PILOT_LAPS = BAL.PILOT_LAPS, PHOENIX_MULT = BAL.PHOENIX_MULT, AVENGER_BACK = BAL.AVENGER_BACK;
const pct = x => Math.round(x * 100), pct1 = x => String(Math.round(x * 1000) / 10).replace('.', ','), xTimes = m => (m === 2 ? 'gấp đôi' : '×' + String(m).replace('.', ','));
const INVESTOR_RATE = BAL.INVESTOR_RATE, CASHIER_CUT = BAL.CASHIER_CUT, COLLECTOR_OFF = BAL.COLLECTOR_OFF, COLLECTOR_BONUS = BAL.COLLECTOR_BONUS, LAWYER_FINE = BAL.LAWYER_FINE, INSURE_CASH = BAL.INSURE_CASH, POLICE_CHANCE = BAL.POLICE_CHANCE, SCOOP_PAY = BAL.SCOOP_PAY, MAGNET_RANGE = BAL.MAGNET_RANGE;
const CHARS = [
  { id: 'mc', name: 'Siêu MC', skill: `Lương qua Bắt Đầu ${xTimes(MC_MULT)}`, group: 'tăng tiền', skin: '#ffd9b3', hair: '#2b2118', style: 'quiff', acc: 'mic', outfit: '#1e6fd8', bg: '#dbeafe' },
  { id: 'boss', name: 'Ông Trùm', skill: `Mua và xây nhà rẻ hơn ${pct(BOSS_OFF)}%`, group: 'giảm tiền', skin: '#f3c9a3', hair: '#6b4a2a', style: 'short', acc: 'glasses', outfit: '#23324a', bg: '#e5e7eb' },
  { id: 'fairy', name: 'Cô Tiên', skill: `Phí tham quan phải trả giảm ${pct(FAIRY_OFF)}%`, group: 'giảm tiền', skin: '#ffe3cc', hair: '#f4a6c8', style: 'long', acc: 'wand', outfit: '#e0509a', bg: '#fce7f3' },
  { id: 'racer', name: 'Tay Đua', skill: `${RACER_ROLLS} lần tung đầu tiên đi gấp đôi số nút`, group: 'di chuyển', skin: '#f6d1b0', hair: '#e8323c', style: 'cap', acc: 'goggles', outfit: '#e8323c', bg: '#fee2e2' },
  { id: 'dancer', name: 'Vũ Công', skill: `Lần tung đầu tiên của ván: ${DANCER_CHANCE >= 1 ? 'luôn' : pct(DANCER_CHANCE) + '%'} đi lùi (lùi qua Bắt Đầu vẫn nhận lương)`, group: 'di chuyển', skin: '#f6d1b0', hair: '#1f1a17', style: 'fringe', acc: 'glove', outfit: '#a21caf', bg: '#fae8ff' },
  { id: 'partier', name: 'Dân Chơi', skill: `Trả phí tham quan rồi mua lại / nâng cấp nhà xong: ${pct(PARTIER_CHANCE)}% bay tới Đại Nhạc Hội`, group: 'di chuyển', skin: '#f3cfae', hair: '#f97316', style: 'party', acc: 'horn', outfit: '#0ea5e9', bg: '#e0f2fe' },
  { id: 'monkey', name: 'Ngộ Không', skill: `Dễ ra đôi hơn (thêm ${pct(MONKEY_DBL)}%), mỗi đôi nhận $${MONKEY_PAY}, ra 3 đôi không bị đi đảo`, group: 'di chuyển', skin: '#f5c89e', hair: '#8b5a2b', style: 'spiky', acc: 'band', outfit: '#f5b700', bg: '#fef3c7' },
  { id: 'diva', name: 'Nàng Thơ', skill: `Lễ hội miễn phí, mỗi lần ×${DIVA_MULT} thay vì ×2`, group: 'tăng tiền', skin: '#ffe0c7', hair: '#4a2c6b', style: 'bun', acc: 'flower', outfit: '#8e44ad', bg: '#ede9fe' },
  { id: 'rich', name: 'Phú Bà', skill: `Thu thêm ${pct(RICH_BONUS)}% phí tham quan`, group: 'tăng tiền', skin: '#f6d6bd', hair: '#d4a017', style: 'wave', acc: 'crown', outfit: '#27ae60', bg: '#d1fae5' },
  { id: 'tourist', name: 'Du Khách', skill: `Bến Xe, ra tù miễn phí; điểm du lịch rẻ hơn ${pct(TOURIST_OFF)}%, phí tham quan ở đó giảm một nửa`, group: 'giảm tiền', skin: '#e9b98a', hair: '#1f1a17', style: 'short', acc: 'hat', outfit: '#f39c12', bg: '#ffedd5' },
  { id: 'detective', name: 'Thám Tử', skill: 'Miễn thuế, có sẵn 2 khiên chống thẻ xấu', group: 'giảm tiền', skin: '#f3cfae', hair: '#3b3b3b', style: 'fedora', acc: 'monocle', outfit: '#6b4a2a', bg: '#f5efe0' },
  { id: 'robber', name: 'Kẻ Cướp', skill: `Dừng đúng ô có người đứng sẵn thì cướp ${pct(ROB_RATE)}% tiền của họ`, group: 'tăng tiền', skin: '#f1c7a0', hair: '#1f1a17', style: 'beanie', acc: 'mask', outfit: '#2f2f2f', bg: '#e2e8f0' },
  { id: 'landlord', name: 'Chủ Đất', skill: `Về ô đất của mình: ${pct(LANDLORD_CHANCE)}% được ngân hàng trả bằng giá vốn của ô`, group: 'tăng tiền', skin: '#eec39a', hair: '#d1d5db', style: 'bald', acc: 'key', outfit: '#8b5a2b', bg: '#f3e8d8' },
  { id: 'gambler', name: 'Thần Bài', skill: `Khách vào đất của mình: ${pct(GAMBLER_CHANCE)}% phải trả phí ×2`, group: 'tăng tiền', skin: '#f6d1b0', hair: '#111827', style: 'slick', acc: 'card', outfit: '#f8fafc', bg: '#e0e7ff' },
  { id: 'charmer', name: 'Lãng Tử', skill: `Vào đất người khác: ${pct(CHARM_CHANCE)}% được miễn phí tham quan`, group: 'giảm tiền', skin: '#f6d1b0', hair: '#3b2a1e', style: 'part', acc: 'rose', outfit: '#0f766e', bg: '#ccfbf1' },
  { id: 'wizard', name: 'Pháp Sư', skill: `Qua Bắt Đầu: ${WIZARD_CHANCE < 1 ? WIZARD_CHANCE * 100 + '% ' : ''}gây dịch bệnh ở ${WIZARD_HITS > 1 ? WIZARD_HITS + ' thành phố' : 'thành phố'} đối thủ đang thu phí cao nhất`, group: 'phá đối thủ', skin: '#f3cfae', hair: '#e5e7eb', style: 'wizard', acc: 'staff', outfit: '#4338ca', bg: '#e0e7ff' },
  { id: 'hacker', name: 'Hacker', skill: `Vào thành phố đối thủ: ${pct(HACK_CHANCE)}% chiếm luôn, không mất đồng nào (trừ Biểu tượng)`, group: 'phá đối thủ', skin: '#f1c7a0', hair: '#1f1a17', style: 'hood', acc: 'laptop', outfit: '#14532d', bg: '#dcfce7' },
  { id: 'avenger', name: 'Kẻ Báo Thù', skill: `Trả phí tham quan xong: ${AVENGER_CHANCE >= 1 ? 'luôn' : pct(AVENGER_CHANCE) + '%'} đập một cấp nhà và đòi lại ${AVENGER_BACK >= 1 ? 'toàn bộ' : AVENGER_BACK === 0.5 ? 'nửa' : pct(AVENGER_BACK) + '%'} phí`, group: 'phá đối thủ', skin: '#eec39a', hair: '#7f1d1d', style: 'bandana', acc: 'hammer', outfit: '#111827', bg: '#fee2e2' },
  { id: 'robin', name: 'Hiệp Đạo', skill: `Qua Bắt Đầu: lấy ${pct(ROBIN_RATE)}% tiền mặt của đối thủ giàu nhất (nếu họ giàu hơn mình)`, group: 'phá đối thủ', skin: '#f6d1b0', hair: '#92400e', style: 'feather', acc: 'bow', outfit: '#15803d', bg: '#ecfccb' },
  { id: 'spy', name: 'Gián Điệp', skill: 'Rút thẻ Cơ Hội được xem 2 thẻ và chọn 1', group: 'may mắn', skin: '#f1c7a0', hair: '#1f1a17', style: 'spy', acc: 'shades', outfit: '#1f2937', bg: '#e2e8f0' },
  { id: 'banker', name: 'Chủ Ngân Hàng', skill: `Đầu mỗi lượt nhận lãi ${pct1(BANKER_RATE)}% tiền mặt đang có${BANKER_CAP === Infinity ? ', không giới hạn' : ` (tối đa $${BANKER_CAP})`}; sự kiện Ngân Hàng Chia Lãi nhận gấp đôi`, group: 'tăng tiền', skin: '#f6d6bd', hair: '#6b7280', style: 'banker', acc: 'coin', outfit: '#1e3a8a', bg: '#dbeafe' },
  { id: 'chef', name: 'Vua Bếp', skill: `Bắt đầu ván với thêm ${pct(CHEF_BONUS)}% tiền khởi đầu`, group: 'tăng tiền', skin: '#ffd9b3', hair: '#4b3621', style: 'toque', acc: 'spoon', outfit: '#ffffff', bg: '#fff1f2' },
  { id: 'investor', name: 'Nhà Đầu Tư', skill: `Mua lại thành phố đối thủ chỉ trả ${pct(INVESTOR_RATE)}% giá, mua xong được lên ngay 1 cấp miễn phí (tối đa ${LEVELS[INVESTOR_TOP].name})`, group: 'giảm tiền', skin: '#f6d1b0', hair: '#2b2118', style: 'investor', acc: 'chart', outfit: '#334155', bg: '#e0f2fe' },
  { id: 'cashier', name: 'Thu Ngân', skill: `Đối thủ nộp thuế: nhận ngay ${pct(CASHIER_CUT)}% số thuế đó (phần còn lại vào Quỹ Thuế)`, group: 'tăng tiền', skin: '#ffe0c7', hair: '#7c2d12', style: 'cashier', acc: 'register', outfit: '#dc2626', bg: '#fee2e2' },
  { id: 'collector', name: 'Nhà Sưu Tầm', skill: `Lên Biểu tượng rẻ hơn ${pct(COLLECTOR_OFF)}%; qua Bắt Đầu nhận thêm $${COLLECTOR_BONUS} cho mỗi Biểu tượng đang có`, group: 'tăng tiền', skin: '#f3cfae', hair: '#9ca3af', style: 'collector', acc: 'vase', outfit: '#7c3aed', bg: '#f3e8ff' },
  { id: 'lawyer', name: 'Luật Sư', skill: `Thành phố miễn nhiễm thẻ xấu (ép bán, đổi, phá nhà, dịch bệnh, cắt điện); ai dùng thẻ nhắm vào thì bị phạt $${LAWYER_FINE} trả cho mình`, group: 'phòng thủ', skin: '#f1c7a0', hair: '#1f1a17', style: 'lawyer', acc: 'scale', outfit: '#111827', bg: '#f1f5f9' },
  { id: 'insurer', name: 'Người Bảo Hiểm', skill: `Qua Bắt Đầu: mỗi đối thủ đóng $${INSURE_PREMIUM} phí bảo hiểm. Phá sản lần đầu được bảo hiểm cứu: trả đủ nợ thay, giữ lại ô đất rẻ nhất và nhận $${INSURE_CASH} làm lại`, group: 'phòng thủ', skin: '#ffd9b3', hair: '#4b3621', style: 'insurer', acc: 'umbrella', outfit: '#0369a1', bg: '#e0f2fe' },
  { id: 'pilot', name: 'Phi Công', skill: `${PILOT_LAPS > 1 ? `Cứ ${PILOT_LAPS} lần` : "Mỗi lần"} qua Bắt Đầu: lượt sau được bay miễn phí tới một điểm du lịch bất kỳ`, group: 'di chuyển', skin: '#f6d1b0', hair: '#3b2a1e', style: 'pilot', acc: 'plane', outfit: '#1e3a8a', bg: '#dbeafe' },
  { id: 'police', name: 'Cảnh Sát', skill: `Đi ngang qua hoặc dừng ở ô có đối thủ đứng: ${pct(POLICE_CHANCE)}% bắt họ ra Côn Đảo (mỗi người xét riêng, không giới hạn số người bị bắt)`, group: 'phá đối thủ', skin: '#eec39a', hair: '#1f1a17', style: 'police', acc: 'whistle', outfit: '#1d4ed8', bg: '#dbeafe' },
  { id: 'journalist', name: 'Nhà Báo', skill: `Đối thủ mở lễ hội: nhận $${NEWS_PAY} đưa tin. Vào đất đối thủ đang mở lễ hội: hủy lễ hội đó trước khi trả phí và nhận $${SCOOP_PAY} nhuận bút`, group: 'phá đối thủ', skin: '#ffe3cc', hair: '#b45309', style: 'journalist', acc: 'camera', outfit: '#65a30d', bg: '#ecfccb' },
  { id: 'phoenix', name: 'Phượng Hoàng', skill: `Khi tổng tài sản ${PHOENIX_RANK > 1 ? `thuộc ${PHOENIX_RANK} người ` : ''}thấp nhất bàn: thu phí tham quan ×${String(PHOENIX_MULT).replace('.', ',')} và qua Bắt Đầu nhận lương ×${String(PHOENIX_MULT).replace('.', ',')}`, group: 'tăng tiền', skin: '#ffe0c7', hair: '#ea580c', style: 'phoenix', acc: 'feather', outfit: '#dc2626', bg: '#ffedd5' },
  { id: 'architect', name: 'Kiến Trúc Sư', skill: `Vừa lên Biểu tượng: khai trương hút mọi đối thủ đứng trong vòng ${MAGNET_RANGE} ô về Biểu tượng đó và thu phí tham quan (thiếu thì lấy hết tiền mặt)`, group: 'phá đối thủ', skin: '#f3cfae', hair: '#1f1a17', style: 'architect', acc: 'blueprint', outfit: '#ea580c', bg: '#ffedd5' },
];
const charOf = id => CHARS.find(c => c.id === id) || CHARS[0];
const hasSkill = (G, s, id) => !!G.seats[s] && G.pl[s].char === id;
// Phượng Hoàng đang "cháy": tổng tài sản thuộc PHOENIX_RANK người thấp nhất bàn (số người có tài sản bằng hoặc thấp hơn mình
// ít hơn PHOENIX_RANK; đầu ván bằng nhau thì chưa tính). Bàn 6 người khó là người nghèo nhất nên tính cả người nghèo nhì
// worth: cách tính tài sản (giao diện đang hoạt hoạ thì truyền shownWorth)
const phoenixOn = (G, s, worth = v => netWorth(G, v)) => {
  if (s < 0 || !hasSkill(G, s, 'phoenix') || G.pl[s].out) return false;
  const rest = active(G).filter(v => v !== s), w = worth(s);
  return rest.length > 0 && rest.filter(v => worth(v) <= w).length < Math.min(PHOENIX_RANK, rest.length);
};

// ── thẻ Cơ Hội ──
const BDAY_GIFT = 100, TREAT_PAY = 100;
const CARDS = [
  { text: 'Vé miễn phí tham quan: lần tới vào đất người khác không phải trả tiền.', a: { hold: 'free' }, icon: '🎫' },
  { text: 'Phiếu giảm giá: lần tới vào đất người khác chỉ trả nửa phí.', a: { hold: 'half' }, icon: '🏷️' },
  { text: 'Khiên bảo vệ: chặn một thẻ xấu nhắm vào thành phố của bạn.', a: { hold: 'shield' }, icon: '🛡️' },
  { text: 'Thẻ ra tù miễn phí. Giữ lại dùng khi vào Côn Đảo.', a: { hold: 'jail' }, icon: '🔓' },
  { text: 'Đổi thành phố: lấy một thành phố của đối thủ, đổi bằng một thành phố của bạn.', a: { pick: 'swapMine' }, icon: '🔁' },
  { text: 'Ép bán: buộc đối thủ bán một thành phố cho ngân hàng.', a: { pick: 'forceSell' }, icon: '📉' },
  { text: 'Phá dỡ: hạ một cấp nhà ở thành phố của đối thủ.', a: { pick: 'destroy' }, icon: '🧨' },
  { text: 'Dịch bệnh: một thành phố của đối thủ không thu được phí trong 5 lượt, hết ngay khi có người ghé vào.', a: { pick: 'plague' }, icon: '☣️' },
  { text: 'Mất điện: một thành phố của đối thủ chỉ thu nửa phí trong 5 lượt, hết ngay khi có người ghé vào.', a: { pick: 'blackout' }, icon: '🔌' },
  { text: 'Đi đến ô Thuế và nộp thuế.', a: { go: 'tax' }, icon: '💸' },
  { text: 'Đi đến Đại Nhạc Hội.', a: { go: 'festival' }, icon: '🎤' },
  { text: 'Đi đến Bến Xe.', a: { go: 'bus' }, icon: '🚌' },
  { text: 'Vào Côn Đảo ngay!', a: { go: 'island' }, icon: '🏝️' },
  { text: 'Về Bắt Đầu, nhận lương.', a: { go: 'start' }, icon: '🏁' },
  { text: 'Tổ chức lễ hội miễn phí ở một thành phố hoặc điểm du lịch của bạn.', a: { pick: 'festivalFree' }, icon: '🎉' },
  { text: 'Đi đến nơi đang có lễ hội.', a: { go: 'festCity' }, icon: '🎪' },
  { text: 'Quỹ Thuế: nhận toàn bộ tiền thuế mọi người đã nộp.', a: { pot: true }, icon: '💰' },
  { text: 'Vé máy bay: bay tới một ô bất kỳ trên bàn (bay thẳng, không qua Bắt Đầu nên không nhận lương).', a: { pick: 'flyAny' }, icon: '✈️' },
  { text: `Sinh nhật: mỗi người chơi tặng bạn ${fmt(BDAY_GIFT)}.`, a: { fn: 'bday' }, icon: '🎂' },
  { text: `Bao cả bàn: bạn mời mỗi người chơi ${fmt(TREAT_PAY)} (không đủ thì chia đều số tiền đang có).`, a: { fn: 'treat' }, icon: '🍜' },
  { text: 'Nâng cấp miễn phí: nâng một thành phố của bạn lên một cấp, không mất tiền.', a: { pick: 'upgradeFree' }, icon: '🆙' },
];
const HOLD_INFO = { free: ['🎫', 'Vé miễn phí tham quan'], half: ['🏷️', 'Phiếu giảm nửa phí'], shield: ['🛡️', 'Khiên bảo vệ thành phố'], jail: ['🔓', 'Thẻ ra tù'], parity: ['🎲', 'Thẻ Chẵn/Lẻ'] };
// ── sự kiện chung cả phòng: đầu các vòng 5, 10, 15... (mỗi EVENT_EVERY vòng) có EVENT_CHANCE xảy ra một sự kiện, kéo dài EV_ROUNDS vòng liền ──
const EVENT_EVERY = 5, EVENT_CHANCE = 0.8, EV_ROUNDS = 3, TET_GIFT = 200, EV_INTEREST = 0.02;
const EVENTS = [
  { id: 'national', icon: '🇻🇳', name: 'Quốc Khánh 2/9', text: 'Cả nước nghỉ lễ, du khách đổ về: phí tham quan mọi nơi ×2.', col: '#da251d' },
  { id: 'tet', icon: '🧧', name: 'Tết Nguyên Đán', text: `Mỗi người nhận lì xì ${fmt(TET_GIFT)}, qua Bắt Đầu nhận lương ×2.`, col: '#b91c1c' },
  { id: 'crisis', icon: '📉', name: 'Khủng Hoảng Kinh Tế', text: 'Ai cũng thắt lưng buộc bụng: phí tham quan mọi nơi chỉ còn một nửa.', col: '#475569' },
  { id: 'stimulus', icon: '🏗️', name: 'Kích Cầu Xây Dựng', text: 'Mua đất, xây nhà và mua điểm du lịch rẻ hơn 30%.', col: '#d97706' },
  { id: 'summer', icon: '🏖️', name: 'Mùa Du Lịch Hè', text: 'Phí tham quan ở các điểm du lịch ×2.', col: '#0284c7' },
  { id: 'storm', icon: '🌀', name: 'Bão Về', text: 'Các điểm du lịch đóng cửa, không thu phí tham quan.', col: '#334155' },
  { id: 'taxfree', icon: '🎁', name: 'Miễn Thuế', text: 'Ô Thuế không thu thuế của ai.', col: '#16a34a' },
  { id: 'audit', icon: '🧾', name: 'Thanh Tra Thuế', text: `Vào ô Thuế phải nộp gấp đôi (${TAX_RATE * 200}% tài sản).`, col: '#7c2d12' },
  { id: 'casino', icon: '🎰', name: 'Đêm Hội Sòng Bài', text: 'Sòng Bài trả thưởng gấp đôi: Chẵn/Lẻ ×4, Đôi ×12.', col: '#7e22ce' },
  { id: 'amnesty', icon: '🕊️', name: 'Đại Xá', text: 'Ai đang ở Côn Đảo được thả ngay; rời đảo không mất phí.', col: '#0f766e' },
  { id: 'midautumn', icon: '🏮', name: 'Tết Trung Thu', text: 'Tổ chức lễ hội ở Đại Nhạc Hội miễn phí.', col: '#ea580c' },
  { id: 'bank', icon: '🏦', name: 'Ngân Hàng Chia Lãi', text: `Đầu mỗi lượt, người chơi nhận lãi ${EV_INTEREST * 100}% tiền mặt đang có.`, col: '#1e3a8a' },
];
const evOf = id => EVENTS.find(e => e.id === id) || null;
const evOn = (G, id) => !!(G && G.ev && G.ev.id === id);
// số vòng còn lại của sự kiện đang diễn ra (tính cả vòng hiện tại)
const evLeft = G => (G && G.ev ? Math.max(1, Math.min(EV_ROUNDS, (G.ev.round || G.round) + EV_ROUNDS - G.round)) : 0);
// hệ số phí tham quan của sự kiện đang diễn ra ở ô i
const evRent = (G, i) => (evOn(G, 'national') ? 2 : evOn(G, 'crisis') ? 0.5 : 1) * (SQ[i].t === 'tour' ? (evOn(G, 'summer') ? 2 : evOn(G, 'storm') ? 0 : 1) : 1);
const PARITY_MAX = 3, LUCK_CHANCE = 0.8, LANDMARK_WIN = 6, GROUP_WIN = 2, GOLD_N = 4, GIFTS = [50, 100, 200, 500];
const AFK_MS = 30000; // người tới lượt mà quá 30 giây không thao tác thì máy đánh thay — từ đó mọi lượt sau máy đánh luôn tới khi họ bấm quay lại
// tiền khởi đầu: mặc định, gấp đôi cho mọi người, hoặc mỗi người 80% được nhân đôi
const CASHES = [{ key: 'base', label: 'Mặc định', hint: `Mọi người bắt đầu với ${fmt(START_CASH)}.` }, { key: 'double', label: 'Gấp đôi', hint: `Mọi người bắt đầu với ${fmt(START_CASH * 2)}.` }, { key: 'luck', label: 'Ngẫu nhiên', hint: `Mọi người bắt đầu với ${fmt(START_CASH)}, mỗi người có ${LUCK_CHANCE * 100}% may mắn được nhân đôi.` }];
const EMOJIS = ['😀', '😂', '😎', '😍', '😭', '😡', '😱', '🤑', '👍', '👏', '🙏', '🔥'];

// ── trạng thái ván ──
const freshHold = () => ({ free: 0, half: 0, shield: 0, jail: 0, parity: 0 });
const freshProps = () => SQ.map((q, i) => (q.t === 'city' ? { owner: -1, lv: 0, plague: 0, blackout: 0, fest: 0 } : q.t === 'tour' ? { owner: -1, fest: 0 } : null));
function shuffled(n, tag = 'setup') {
  const a = Array.from({ length: n }, (_, i) => i), r = RNG.u32s(n, tag);
  for (let i = n - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const active = G => SEATS.filter(s => G.seats[s] && !G.pl[s].out);
// ── Team Mode ── G.mode 'team': G.seats[s].team = team number. Teammates are allies, never foes: every rule that says
// "đối thủ" uses isFoe. Solo (default): everyone else is a foe, exactly as before
const teamOf = (G, s) => (G && G.mode === 'team' && G.seats[s] && Number.isInteger(G.seats[s].team) ? G.seats[s].team : -1);
const isFoe = (G, a, b) => a !== b && a >= 0 && b >= 0 && !(teamOf(G, a) >= 0 && teamOf(G, a) === teamOf(G, b));
// vốn ban đầu (V0) of the game: the board's starting cash for the chosen money setting, without luck / Vua Bếp bonus
const startCapital = G => START_CASH * (G && G.cash === 'double' ? 2 : 1);
// Team Mode: gifts to a teammate are capped at TEAM_GIFT_CAP × V0 per lap of the giver (no cap between foes / in solo)
const TEAM_GIFT_CAP = 0.1;
const giftRoom = (G, s, to) => {
  if (!G || G.mode !== 'team' || isFoe(G, s, to)) return Infinity;
  const g = G.pl[s].gift, used = g && g.lap === G.pl[s].laps ? g.amt : 0;
  return Math.max(0, r10(startCapital(G) * TEAM_GIFT_CAP) - used);
};
// Team Mode ranking: [{ team, worth (sum of members' net worth), best (richest member's worth), members }], best team first
function teamRanking(G) {
  const by = new Map();
  SEATS.forEach(s => { if (!G.seats[s]) return; const t = teamOf(G, s), w = netWorth(G, s); const e = by.get(t) || { team: t, worth: 0, best: -Infinity, members: [] }; e.worth += w; e.best = Math.max(e.best, w); e.members.push(s); by.set(t, e); });
  return [...by.values()].sort((a, b) => b.worth - a.worth || b.best - a.best || a.team - b.team);
}
// Team Mode: teams of 2, so 4 / 6 / 8 players (no more than the board's seats)
const TEAM_SIZES = [4, 6, 8].filter(n => n <= NS);
const TEAM_NAMES = ['Đội A', 'Đội B', 'Đội C', 'Đội D'];
const teamName = t => TEAM_NAMES[t] || 'Đội ' + (t + 1);
// teams for the seats in play: teams already chosen (seat.team, e.g. by the room owner) are kept when they fit (team
// number < players / 2, at most 2 per team), otherwise all are redone; the others are interleaved in seat (turn)
// order so teammates do not play back to back (A B A B, A B C A B C …). Mutates and returns seats
function assignTeams(seats) {
  const act = seats.map((x, k) => (x ? k : -1)).filter(k => k >= 0), nTeams = Math.max(1, Math.floor(act.length / 2));
  const size = Array(nTeams).fill(0);
  const fits = act.every(k => { const t = seats[k].team; if (!Number.isInteger(t)) return true; if (t < 0 || t >= nTeams || size[t] >= 2) return false; size[t]++; return true; });
  if (!fits) { size.fill(0); for (const k of act) delete seats[k].team; }
  act.forEach((k, n) => {
    if (Number.isInteger(seats[k].team)) return;
    let t = n % nTeams;
    for (let j = 0; j < nTeams && size[t] >= 2; j++) t = (t + 1) % nTeams;
    seats[k].team = t; size[t]++;
  });
  return seats;
}

// ── kinh tế ──
// chi phí lên cấp lv (từ lv-1) của thành phố i; s để tính kỹ năng giảm giá
function levelCost(i, lv, G, s) {
  let c = SQ[i].base * LEVELS[lv].cost;
  if (G && s !== undefined && s >= 0 && hasSkill(G, s, 'boss')) c *= 1 - BOSS_OFF;
  if (G && s !== undefined && s >= 0 && lv === 5 && hasSkill(G, s, 'collector')) c *= 1 - COLLECTOR_OFF; // Nhà Sưu Tầm: Biểu tượng rẻ hơn
  if (evOn(G, 'stimulus')) c *= 0.7;
  return r10(c);
}
const cumCost = (i, from, to, G, s) => { let v = 0; for (let k = from + 1; k <= to; k++) v += levelCost(i, k, G, s); return v; };
const invested = (G, i) => (SQ[i].t === 'tour' ? SQ[i].price : cumCost(i, 0, G.props[i].lv));
// mua lại đúng bằng số vốn chủ đã bỏ ra; Nhà Đầu Tư (người mua s) chỉ trả INVESTOR_RATE
const takeoverPrice = (G, i, s) => (s !== undefined && s >= 0 && hasSkill(G, s, 'investor') ? r10(invested(G, i) * INVESTOR_RATE) : invested(G, i));
// H18 (S2-G): what the bank pays for property i: 50 % of the invested capital; while its owner carries the fullSale mark (Hoán Cốt Đoạt Thai; it exists only during that
// owner's own debt: set by debtAid, cleared by clearFullSale) it pays params.sellRate (100 %). Same 2-argument signature as before (the page calls it). Skills off: invested / 2
const SELL_RATE = 0.5;
const sellValue = (G, i) => {
  const S = sk(G);
  return S && SK.hasMark(S, G.props[i].owner, 'fullSale') ? invested(G, i) * REG.byId.hoancot.params.sellRate : invested(G, i) * SELL_RATE;
};
// thế chấp Biểu tượng cho ngân hàng (bật khi tạo ván: G.mortOn). props[i].mort = { amt: tiền vay, from: vòng vay, due: vòng hết hạn }
const MORT_RATE = 0.5, MORT_INT = 0.05, MORT_ROUNDS = 5;
const mortAmt = (G, i) => r10(invested(G, i) * MORT_RATE); // nhận ngay 50% vốn đã đầu tư
// lãi bắt đầu 5%, mỗi vòng trôi qua tăng thêm 5% (vòng cuối 25%) — chuộc sớm thì đỡ tốn
// ENG-5c Hoãn Nợ: `pause` = { at: the round the interest was paused } while the holder's deferral runs (the interest stays at what it was at `at`), `skew` = the rounds already paused (added to `from`), so the rate
// resumes where it stopped. A loan / mortgage never touched by the skill has neither field: the formulas are as they were
const mortRate = (m, round) => MORT_INT * (1 + Math.max(0, Math.min(MORT_ROUNDS - 1, (m.pause ? m.pause.at : round) - (m.from != null ? m.from : m.due - MORT_ROUNDS) - (m.skew || 0))));
const mortBack = (m, round) => r10(m.amt * (1 + mortRate(m, round))); // chuộc lại: gốc + lãi
const mortPct = x => Math.round(x * 100) + '%';
// đấu giá Biểu tượng (bật khi tạo ván: G.aucOn): giá sàn AUC_FLOOR vốn đã xây, không giới hạn giá cao nhất; AUC_MS sau ai trả cao nhất thì được,
// không ai trả thì ngân hàng mua đúng giá sàn. G.auc = { id, s: người bán, i, val: vốn đã xây, floor, bid: giá đang dẫn, by: người dẫn (-1 = chưa ai), left: ms còn lại lúc gửi }
const AUC_FLOOR = 0.8, AUC_MS = 15000, AUC_PCTS = [80, 90, 100, 110, 125, 150];
const aucFloor = (G, i) => r10(invested(G, i) * AUC_FLOOR);
const canAuction = (G, s, i) => !!G.aucOn && SQ[i].t === 'city' && G.props[i].owner === s && G.props[i].lv === 5 && !G.props[i].mort;
const aucMin = A => (A.by >= 0 ? A.bid + 10 : A.floor); // giá thấp nhất được trả lúc này
// vay ngân hàng (bật khi tạo ván: G.loanOn). P.loan = { amt: tiền gốc, from: vòng vay, due: vòng đến hạn }; mỗi lúc chỉ một khoản.
// lãi bắt đầu LOAN_INT, mỗi vòng trôi qua tăng thêm LOAN_INT; đến hạn mà chưa trả thì ngân hàng tự thu (thiếu thì bán đất, rồi phá sản)
const LOAN_PKGS = [500, 1000, 1500, 2000], LOAN_INT = 0.05, LOAN_ROUNDS = 8;
const loanRate = (L, round) => LOAN_INT * (1 + Math.max(0, Math.min(LOAN_ROUNDS - 1, (L.pause ? L.pause.at : round) - L.from - (L.skew || 0))));
const loanOwed = (L, round) => r10(L.amt * (1 + loanRate(L, round)));
const loanNet = (G, s) => (G.pl[s].loan ? loanOwed(G.pl[s].loan, G.round) : 0);
const canBorrow = (G, s) => !!G.loanOn && !G.pl[s].out && !G.pl[s].loan;
const canMortgage = (G, s, i) => !!G.mortOn && SQ[i].t === 'city' && G.props[i].owner === s && G.props[i].lv === 5 && !G.props[i].mort;
// điểm du lịch càng xa ô Bắt Đầu càng đắt, phí tham quan càng cao
const tourPrice = (G, s, i) => r10(SQ[i].price * (hasSkill(G, s, 'tourist') ? 1 - TOURIST_OFF : 1) * (evOn(G, 'stimulus') ? 0.7 : 1));
const ownsGroup = (G, s, g) => GROUP_IDX[g].every(i => G.props[i].owner === s);
const countOwned = (G, s, list) => list.filter(i => G.props[i].owner === s).length;
const groupsOwned = (G, s) => GROUPS.filter((g, k) => ownsGroup(G, s, k)).length;
const landmarks = (G, s) => CITIES.filter(i => G.props[i].owner === s && G.props[i].lv === 5).length; // Biểu tượng (cấp 5), mẫu chung cho mọi thành phố
const effectOn = (G, i, key) => G.props[i][key] > G.turnNo; // dịch bệnh / mất điện còn hiệu lực
// số vòng còn lại của dịch bệnh / mất điện (hạn tính theo lượt: mỗi vòng = mỗi người còn chơi đi một lượt)
const effectLeft = (G, i, key) => Math.max(1, Math.ceil((G.props[i][key] - G.turnNo) / Math.max(1, active(G).length)));
// phí tham quan cơ bản của ô i (chưa tính kỹ năng của người trả)
const TOUR_UP = 0.5;
function rentBase(G, i) {
  const q = SQ[i], p = G.props[i];
  if (p.owner < 0) return 0;
  // điểm du lịch: mỗi lượt khách ghé (kể cả chủ) phí tăng thêm 50% phí gốc
  if (q.t === 'tour') return r10(q.rent * countOwned(G, p.owner, TOURS) * (1 + TOUR_UP * (p.visits || 0)) * (p.fest ? festMult(G, i) : 1) * (G.lift === i ? LIFT_MULT : 1) * evRent(G, i));
  if (!p.lv || effectOn(G, i, 'plague')) return 0;
  let r = q.base * LEVELS[p.lv].rent;
  if (ownsGroup(G, p.owner, q.g)) r *= 2;
  if (p.fest) r *= festMult(G, i);
  if (G.lift === i) r *= LIFT_MULT; // ô được nhắc lên
  if (G.gold.includes(i)) r *= 2;
  if (effectOn(G, i, 'blackout')) r *= 0.5;
  if (hasSkill(G, p.owner, 'rich')) r *= 1 + RICH_BONUS;
  r *= evRent(G, i); // sự kiện chung: Quốc Khánh, Khủng Hoảng...
  return r10(r);
}
// hệ số lễ hội của ô i (thành phố hoặc điểm du lịch): mỗi lần tổ chức nhân đôi (Nàng Thơ sở hữu thì nhân ba), cộng dồn.
// Mỗi lúc chỉ một thành phố có lễ hội: mở ở nơi khác thì nơi cũ bị lấy lại lễ hội, phí về mức thường.
const festMult = (G, i) => { const p = G.props[i]; return Math.pow(p.owner >= 0 && hasSkill(G, p.owner, 'diva') ? DIVA_MULT : 2, p.fest || 0); };
const festCity = G => { let best = -1; for (const i of PROPS) if (G.props[i].fest && (best < 0 || G.props[i].fest > G.props[best].fest)) best = i; return best; };
// Cô Tiên giảm 20% mọi phí; Du Khách giảm một nửa phí ở điểm du lịch
// ENG-4 Sốt Đất (cuucung, redesigned 2026-12-24; the generic ward table of G.skills.wards now holds its 'hot' mark { owner }, read only through squareEffectOf(G, 'ward', i)):
// a live hot mark of the OWNER on the square makes a FOE who stops there pay more. Order of the rent pipeline: rentBase (every owner-side factor) -> the SURCHARGE x (1 + params.rentUp)
// on the rent before any payer discount -> the payer's discounts at only `ticketKeep` of their strength (Cô Tiên 20% -> 20% x keep, Du Khách on a tour 50% -> 50% x keep; one r10 on the
// product) -> in payRent: Thần Bài x2, Phượng Hoàng, Tẩu Hỏa -> the payer's tickets and Lãng Tử at the same reduced strength (free ticket / Lãng Tử: keep x 100% off, half ticket: keep x 50% off;
// the ticket is used up as usual). keep 1 = nothing changes but the surcharge, 0 = discounts and tickets are ignored (the old ward). rentFor (bots, magnet, Tàng Hình's would-be amount)
// includes the surcharge and the reduced discounts; an ally or the owner never pays, so it never counts
const wardFor = (G, i, payer) => { const w = squareEffectOf(G, 'ward', i); return w && isFoe(G, w.owner, payer) ? w : null; };
const hotKeep = () => REG.byId.cuucung.params.ticketKeep;
const rentWith = (G, i, payer, hot) => { const k = hot ? hotKeep() : 1; return r10(rentBase(G, i) * (hasSkill(G, payer, 'fairy') ? 1 - FAIRY_OFF * k : 1) * (SQ[i].t === 'tour' && hasSkill(G, payer, 'tourist') ? 1 - 0.5 * k : 1) * (hot ? 1 + REG.byId.cuucung.params.rentUp : 1)); };
const rentFor = (G, i, payer) => rentWith(G, i, payer, wardFor(G, i, payer));
// cấp cao nhất có thể xây ở thành phố i trong lượt này
function maxLevel(G, s, i) {
  const P = G.pl[s], lv = G.props[i].lv;
  if (P.laps === 0) return 3;
  return lv >= 4 ? 5 : 4;
}
function netWorth(G, s) {
  if (G.pl[s].out) return 0;
  let v = G.pl[s].cash;
  for (const i of PROPS) if (G.props[i].owner === s) v += invested(G, i);
  return v + mortNet(G, s) - loanNet(G, s) - pendingDebt(G, s);
}
// ENG-5 Hoãn Nợ: the amount a seat still owes on its deferred debt (a liability for the net worth: the tax base, the ranking at the time limit)
function pendingDebt(G, s) {
  const S = G.skills, P = S && S.pl && S.pl[s], m = P && P.fx.find(f => f.id === 'deferred');
  return m ? m.amt : 0;
}
// thế chấp: người vay còn nợ ngân hàng khoản vay (gốc + lãi đang tính)
function mortNet(G, s) {
  let v = 0;
  for (const i of CITIES) { const m = G.props[i].mort; if (!m) continue; if (G.props[i].owner === s) v -= mortBack(m, G.round); } // principal + interest due now, like the bank loan (loanNet)
  return v;
}
function liquid(G, s) {
  let v = G.pl[s].cash;
  for (const i of PROPS) if (G.props[i].owner === s && !G.props[i].mort) v += sellValue(G, i);
  return v;
}
// thắng độc quyền: 2 nhóm màu, cả một cạnh bàn, 6 điểm du lịch, hoặc 6 Biểu tượng
function monopolyWin(G, s) {
  if (groupsOwned(G, s) >= GROUP_WIN) return 'groups';
  if (landmarks(G, s) >= LANDMARK_WIN) return 'landmark';
  if (SIDES.some(side => side.every(i => G.props[i].owner === s))) return 'row';
  if (countOwned(G, s, TOURS) === TOURS.length) return 'tour';
  return null;
}
// tiến độ bốn cách thắng độc quyền của s (hiện trên thẻ người chơi và bảng người chơi)
const goalsOf = (G, s) => [
  { ico: '🎨', short: 'Nhóm màu', name: 'Nhóm màu đủ bộ', n: groupsOwned(G, s), max: GROUP_WIN },
  { ico: '🛣️', short: 'Cạnh bàn', name: 'Cả một cạnh bàn', n: Math.max(...SIDES.map(side => countOwned(G, s, side))), max: SIDES[0].length },
  { ico: '🏖️', short: 'Du lịch', name: 'Điểm du lịch', n: countOwned(G, s, TOURS), max: TOURS.length },
  { ico: '🗼', short: 'Biểu tượng', name: 'Biểu tượng', n: landmarks(G, s), max: LANDMARK_WIN },
];
const takeoverOk = (G, s, i) => SQ[i].t === 'city' && G.props[i].owner >= 0 && isFoe(G, s, G.props[i].owner) && G.props[i].lv < 5 && !G.pl[G.props[i].owner].out;
// Tàng Hình (ENG-3): an invisible seat cannot buy a property another player owns (no takeover offer, no Hacker takeover); takeoverOk is the rule without it
const canTakeover = (G, s, i) => takeoverOk(G, s, i) && !invisNow(G, s);

// ── máy chơi ──
const reserve = G => 250 + G.round * 10;
function botBuyLevel(G, s, i, from) {
  const P = G.pl[s], max = maxLevel(G, s, i);
  let best = 0;
  for (let k = from + 1; k <= max; k++) if (cumCost(i, from, k, G, s) <= P.cash - reserve(G)) best = k;
  if (!best && from === 0 && cumCost(i, 0, 1, G, s) <= P.cash - 100) best = 1; // mua đất rẻ thì cứ mua
  return best;
}
function botWantsTakeover(G, s, i) {
  const price = takeoverPrice(G, i, s), P = G.pl[s], q = SQ[i];
  if (P.cash - price < 300) return false;
  const completes = GROUP_IDX[q.g].every(j => j === i || G.props[j].owner === s);
  const breaks = ownsGroup(G, G.props[i].owner, q.g);
  return completes || breaks || price <= P.cash * 0.35;
}
function botPickTarget(G, s, kind, opts) {
  if (!opts.length) return -1;
  const P = G.pl[s];
  const score = i => {
    const q = SQ[i], p = G.props[i];
    switch (kind) {
      case 'festival': case 'festivalFree': return rentBase(G, i);
      case 'lift': return rentBase(G, i) + invested(G, i) * 0.1; // nhắc ô đang thu phí cao nhất
      case 'upgrade': { const lv = p.lv, c = levelCost(i, lv + 1, G, s); return c <= P.cash - reserve(G) ? (SQ[i].base * (LEVELS[lv + 1].rent - LEVELS[lv].rent)) / c : -1; }
      case 'swapMine': return -invested(G, i);
      // thành phố của Luật Sư không ép bán / đổi được, còn bị phạt: chỉ chọn khi không còn chỗ nào khác
      case 'swapTheirs': case 'forceSell': case 'destroy': case 'plague': case 'blackout': if (hasSkill(G, p.owner, 'lawyer')) return 0;
        return rentBase(G, i) + invested(G, i) * 0.2 + netWorth(G, p.owner) * 0.05;
      case 'fly': return p.owner < 0 ? (P.cash >= tourPrice(G, s, i) + 150 ? 50 + 40 * countOwned(G, s, TOURS) : -1) : p.owner === s ? 10 : -1;
      case 'upgradeFree': return q.base * (LEVELS[p.lv + 1].rent - LEVELS[p.lv].rent) + 1;
      case 'flyAny': if (!isProp(i)) return q.t === 'chance' ? 5 : -1; // fallthrough: chấm ô đất như bắt xe
      case 'bus': {
        if (i === P.pos || !isProp(i)) return -1;
        if (q.t === 'tour') return p.owner < 0 && P.cash >= tourPrice(G, s, i) + 200 ? 50 + 40 * countOwned(G, s, TOURS) : -1;
        if (p.owner < 0) return P.cash >= levelCost(i, 1, G, s) + 200 ? 30 + q.base / 10 + (GROUP_IDX[q.g].every(j => j === i || G.props[j].owner === s) ? 80 : 0) : -1;
        if (p.owner === s) return p.lv < maxLevel(G, s, i) && P.cash >= levelCost(i, p.lv + 1, G, s) + 200 ? 20 + q.base / 20 + (ownsGroup(G, s, q.g) ? 30 : 0) : -1;
        return canTakeover(G, s, i) && botWantsTakeover(G, s, i) ? 25 + (GROUP_IDX[q.g].every(j => j === i || G.props[j].owner === s) ? 90 : 0) : -1;
      }
    }
    return 0;
  };
  let best = -1, bv = -Infinity;
  for (const i of opts) { const v = score(i) + RNG.random('bot') * 3; if (v > bv) { bv = v; best = i; } }
  return bv < 0 ? -1 : best;
}
// điểm của một thẻ Cơ Hội với s (Gián Điệp chọn thẻ cao hơn)
function botCardScore(G, s, c) {
  const a = CARDS[c].a, P = G.pl[s];
  if (a.hold) return a.hold === 'parity' && (P.hold.parity || 0) >= PARITY_MAX ? 0 : { free: 6, half: 4, shield: 3, jail: 2, parity: 2 }[a.hold] || 1;
  if (a.pot) return (G.pot || 0) / 50;
  if (a.pick) return pickOptsOf(G, s, a.pick).length ? { forceSell: 8, swapMine: 7, upgradeFree: 7, destroy: 6, plague: 6, blackout: 5, festivalFree: 5, flyAny: 4 }[a.pick] || 3 : 0;
  if (a.fn) return { bday: 5, treat: -3 }[a.fn] || 0;
  return { start: 5, bus: 3, festival: 1, festCity: 1, tax: -4, island: -6 }[a.go] || 0;
}
function botSellPick(G, s) {
  const mine = PROPS.filter(i => G.props[i].owner === s && !G.props[i].mort); // đang thế chấp thì không bán được
  if (!mine.length) return -1;
  mine.sort((a, b) => (rentBase(G, a) / Math.max(1, sellValue(G, a))) - (rentBase(G, b) / Math.max(1, sellValue(G, b))));
  return mine[0];
}
// thẻ Chẵn/Lẻ của máy: so giá trị trung bình ô sẽ tới khi tung thường / ép chẵn / ép lẻ, lợi rõ thì dùng
const SUM_WAYS = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]; // số cách ra tổng 2..12 (trên 36)
// máy xin thế chấp: Biểu tượng rẻ nhất có thể thế chấp
function botMortPick(G, s) {
  const ok = CITIES.filter(i => canMortgage(G, s, i));
  return ok.length ? ok.reduce((a, b) => (invested(G, b) < invested(G, a) ? b : a)) : -1;
}
// máy trả giá: mỗi phiên tự định mức tối đa quanh vốn đã xây (sắp đủ Biểu tượng để thắng thì chịu trả cao hơn), luôn chừa ít tiền mặt
const botAucMax = (G, v, A) => Math.min(G.pl[v].cash - 300, r10(A.val * (0.85 + RNG.random('bot') * 0.4) * (landmarks(G, v) >= LANDMARK_WIN - 1 ? 1.5 : 1)));
// máy chuộc lại: dư tiền, hoặc sắp hết hạn mà đủ tiền
function botRedeemPick(G, s) {
  const P = G.pl[s];
  for (const i of CITIES) { const m = G.props[i].mort; if (!m || G.props[i].owner !== s) continue; const back = mortBack(m, G.round); if (P.cash >= back + 600 || (m.due - G.round <= 1 && P.cash >= back)) return i; }
  return -1;
}
function botParity(G, s) {
  const P = G.pl[s];
  if (!(P.hold.parity > 0) || (P.rolls < RACER_ROLLS && hasSkill(G, s, 'racer')) || (hasSkill(G, s, 'dancer') && !P.danced)) return null;
  const val = sum => {
    const i = (P.pos + sum) % N, q = SQ[i], p = G.props[i];
    if (isProp(i)) {
      if (p.owner >= 0 && isFoe(G, s, p.owner)) return -rentFor(G, i, s) * (P.hold.free ? 0.3 : 1);
      return p.owner < 0 ? (P.cash > 400 ? 60 : 0) : 20;
    }
    return { island: -150, tax: -netWorth(G, s) * TAX_RATE, chance: 15, bus: 30, festival: 20 }[q.t] || 0;
  };
  const avg = par => { let v = 0, w = 0; for (let k = 2; k <= 12; k++) if (!par || (k % 2 === 0) === (par === 'even')) { v += SUM_WAYS[k] * val(k); w += SUM_WAYS[k]; } return v / w; };
  const base = avg(null), ev = avg('even'), od = avg('odd');
  return Math.max(ev, od) - base > (P.hold.parity > 1 ? 90 : 160) ? (ev >= od ? 'even' : 'odd') : null;
}
function pickOptsOf(G, s, kind) {
  const P = G.pl[s], others = i => G.props[i].owner >= 0 && isFoe(G, s, G.props[i].owner) && !G.pl[G.props[i].owner].out;
  switch (kind) {
    case 'festival': case 'festivalFree': return PROPS.filter(i => G.props[i].owner === s && !G.props[i].mort);
    case 'upgrade': return lockedSeat(G, s) ? [] : CITIES.filter(i => G.props[i].owner === s && G.props[i].lv < maxLevel(G, s, i) && P.cash >= levelCost(i, G.props[i].lv + 1, G, s));
    case 'swapMine': return pickOptsOf(G, s, 'swapTheirs').length ? CITIES.filter(i => G.props[i].owner === s && G.props[i].lv < 5) : [];
    case 'swapTheirs': return CITIES.filter(i => others(i) && G.props[i].lv < 5);
    // Biểu tượng không bị ép bán, phá cấp hay đổi
    case 'forceSell': return CITIES.filter(i => others(i) && G.props[i].lv < 5);
    case 'plague': case 'blackout': return CITIES.filter(others);
    case 'destroy': return CITIES.filter(i => others(i) && G.props[i].lv >= 2 && G.props[i].lv < 5);
    case 'lift': return PROPS.filter(i => G.props[i].owner === s && G.lift !== i);
    case 'bus': return ALL.filter(i => i !== P.pos);
    case 'fly': return TOURS.filter(i => i !== P.pos);
    case 'flyAny': return ALL.filter(i => i !== P.pos);
    case 'upgradeFree': return lockedSeat(G, s) ? [] : CITIES.filter(i => G.props[i].owner === s && G.props[i].lv < maxLevel(G, s, i));
  }
  return [];
}

// ── hằng và hàm dùng chung với giao diện ──
// the weights of the 36 ordered pairs of a throw by power (the one copy of the formula: rollPair draws from it, rollTotalDist integrates it); null = plain random (power outside 0..1 or missing)
// POWER_SD: spread (in dice points) of the bell around the aimed total; POWER_MIX: share of a plain 2d6 throw mixed into every aimed throw (0 = pure bell).
// ENG-9 (docs/design/power.md): 1.5 (3.75 in ENG-9; narrowed back after players found max power too loose, same value as the upstream repo) is worth more to a skilled aimer than the +9 pp measured at 3.75, re-measure with balance/powerlift.js; to re-tune change these two numbers and run balance/powerlift.js
const POWER_SD = 1.5, POWER_MIX = 0;
function pairWeights(power) {
  if (typeof power !== 'number' || !(power >= 0 && power <= 1)) return null;
  const T = 2 + 10 * power, pairs = [];
  let dw = 0, nw = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) { const w = Math.exp(-((a + b - T) ** 2) / (2 * POWER_SD * POWER_SD)); pairs.push([a, b, w]); if (a === b) dw += w; else nw += w; }
  // keep the chance of a double at 1/6 like a plain throw: a max / min power throw must not become a doubles machine (extra roll, Côn Đảo on three in a row)
  const k = nw > 0 ? nw / (5 * dw) : 1;
  let tot = 0;
  for (const q of pairs) { if (q[0] === q[1]) q[2] *= k; tot += q[2]; }
  if (POWER_MIX > 0) { const g = tot; tot = 1; for (const q of pairs) q[2] = (1 - POWER_MIX) * q[2] / g + POWER_MIX / 36; }
  return { pairs, tot };
}
// exact distribution of the dice total of one throw by power (pure, draws nothing): { p, dbl } with p[k] = chance of the total k (2..12), dbl[k] = chance of the total k as a double. A plain throw (no / invalid power) = 2d6
function rollTotalDist(power) {
  const p = new Array(13).fill(0), dbl = new Array(13).fill(0), W = pairWeights(power);
  if (!W) { for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) { p[a + b] += 1 / 36; if (a === b) dbl[a + b] += 1 / 36; } return { p, dbl }; }
  for (const [a, b, w] of W.pairs) { p[a + b] += w / W.tot; if (a === b) dbl[a + b] += w / W.tot; }
  return { p, dbl };
}
const rand6 = () => 1 + (RNG.u8('dice') % 6);
const STEP_MS = 160;
// thời lượng hoạt hoạ (máy chủ dùng để biết bao lâu thì người chơi xem xong một nước)
const THROW_MS = 1500;
const LM_RISE_MS = 1400, LM_MS = LM_RISE_MS + 1300;
const FLY_MS = 750;
const BUS_STEP_MS = 280;
const busMs = n => Math.max(BUS_STEP_MS * 2, Math.abs(n) * BUS_STEP_MS);
const PLANE_MS = 1500;
const EV_MS = 5000;
function stepMs(st) {
  switch (st.k) {
    case 'dice': return THROW_MS + 300; // chờ thêm chút để kịp thấy tổng số nút
    case 'move': return st.how === 'bus' ? busMs(st.n) + 350 : st.plane ? PLANE_MS + 250 : st.fly ? FLY_MS + 150 : Math.abs(st.n) * STEP_MS + (st.passGo ? 300 : 100);
    case 'boost': case 'reverse': case 'festJump': return 600; case 'island': return 800; case 'free': return 450; case 'stay': return 350; case 'triple': return 600; case 'released': return 400;
    case 'busStop': return 600; case 'busGo': return 300; case 'busNoCash': return 300;
    case 'home': return st.can ? 0 : 300; case 'homePay': return 1000; case 'interest': return 900; case 'bonus': return 700; case 'rentX2': return 900; case 'phoenix': return st.why === 'rent' ? 900 : 0; case 'norent': return 350; case 'useFree': return 800; case 'charmFree': return 900; case 'useHalf': return 600;
    case 'pay': return 800; case 'rob': return 1100; case 'debt': return 600; case 'card': return 2700; case 'spyDraw': return 700; case 'hold': return 600; case 'nothing': return 400;
    case 'build': return st.to === 5 ? LM_MS : 850; case 'buyTour': return 750; case 'takeover': case 'hack': return 1000; case 'skip': return 250;
    case 'liftOffer': return 500; case 'liftNone': return 300; case 'lift': return 1500; case 'noCash': return 1100; case 'festNone': return 300; case 'festival': return 1000;
    case 'casinoSkip': return 300; case 'casino': return 1900; case 'join': return 1200;
    case 'pickCity': return 400; case 'pickSkip': return 250; case 'swap': return 1000; case 'forceSell': return 900; case 'destroy': return 900;
    case 'plague': case 'blackout': return 850; case 'cure': return 1000; case 'shield': return 850; case 'taxFree': return 700; case 'afk': return 900; case 'back': return 500; case 'sell': return st.auto ? 500 : 650; case 'tourUp': return 700; case 'bankrupt': return 1000;
    case 'won': case 'timeup': return 900;
    case 'event': return EV_MS; case 'evEnd': return 700; case 'evGift': return 350;
    case 'chars': return 2600; case 'luck': return 1100; case 'pot': return 1300; case 'gift': return st.quick ? 550 : 1000;
    case 'aucStart': return 900; case 'bid': return 350; case 'aucWin': return 1300; case 'aucBank': return 1100;
    case 'loan': return 1200; case 'redeem': return 1100; case 'borrow': return 1100; case 'repay': return 1100; case 'loanDue': return 900; case 'foreclose': return 1400;
    case 'bday': case 'treat': return 900;
    case 'skill': return st.d ? THROW_MS + 300 : st.outcome === 'end' ? 500 : st.what === 'frozen' ? 700 : st.money ? 1100 : 900; // optional skills (S2-C); a reroll (S2-D) reuses the dice duration
    case 'collect': return 900; case 'flyTicket': return 700; case 'flyGo': return 400; case 'arrest': return 1100; case 'pull': return 1500; case 'scoop': return 1100;
    case 'lawyer': return 1100; case 'insure': return 1400; case 'taxCut': return 800; case 'news': return 800; case 'premium': return 1000;
    default: return 0;
  }
}
const animMs = ev => (ev && Array.isArray(ev.steps) ? ev.steps.reduce((a, st) => a + stepMs(st), 0) : 0);
const TAX_POS = ALL.find(i => SQ[i].t === 'tax');
// ── optional skills: state only (S2-B), no rule reads it yet ──
// freshGame(…, { skills }): falsy = off (the default: no new key on G, nothing is drawn, no step). true or { picks: 'random' | 'none' } = on:
// G.skills = TycoonSkills.newState(…) and G.skillsOn = true. The picks of a seat are seats[s].skills = [idA, idB] (validated, throws on a bad pick),
// null / [] = this seat has no skills, undefined = follow `picks`: 'random' (default) takes 2 different skills of the mode's pool with one
// shuffle of the dedicated random stream 'skillpick' per seat that needs it (seat order; a seat with skillsDistinct (Hard computer, V5d) redraws up to 5 times to avoid a pair another such seat holds), 'none' gives nobody any. Empty seats get null.
function initSkills(G, seats, spec) {
  if (!SK || !REG) throw new Error('freshGame: skills requested but TycoonSkills (tycoon-skills/skills.js) is not loaded');
  const o = spec === true ? {} : spec;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('freshGame: opts.skills must be true or { picks }');
  for (const k of Object.keys(o)) if (k !== 'picks') throw new Error('freshGame: unknown opts.skills key ' + k);
  const how = o.picks === undefined ? 'random' : o.picks;
  if (how !== 'random' && how !== 'none') throw new Error("freshGame: opts.skills.picks must be 'random' or 'none'");
  const pool = SK.pool(REG, G.mode), drawnHard = new Set();
  const picks = Array.from({ length: NS }, (_, s) => {
    const x = seats[s];
    if (!x) return null;
    if (x.skills !== undefined) {
      if (x.skills === null || (Array.isArray(x.skills) && x.skills.length === 0)) return null;
      const r = SK.validatePicks(REG, x.skills, { mode: G.mode });
      if (!r.ok) throw new Error('freshGame: seat ' + s + ' skills: ' + r.error + (r.id ? ' (' + r.id + ')' : ''));
      return x.skills.slice();
    }
    if (how === 'none') return null;
    let a = shuffled(pool.length, 'skillpick'), pair = [pool[a[0]], pool[a[1]]];
    if (x.skillsDistinct) { // V5d: a Hard seat draws like a normal computer, but never the same pair as another such seat (up to 5 redraws of the same stream)
      const key = p => p.slice().sort().join('+');
      for (let t = 0; t < 5 && drawnHard.has(key(pair)); t++) { a = shuffled(pool.length, 'skillpick'); pair = [pool[a[0]], pool[a[1]]]; }
      drawnHard.add(key(pair));
    }
    return pair;
  });
  G.skills = SK.newState(REG, { mode: G.mode, v0: startCapital(G), picks, round: G.round });
  G.skillsOn = true;
}
function freshGame(seats, maxRound, cash = 'luck', opts = {}) {
  assignColors(seats);
  for (const x of seats) if (x) delete x.afk;
  if (opts.mode === 'team') assignTeams(seats);
  // chia nhân vật: ai chưa chọn (máy) thì lấy ngẫu nhiên nhân vật chưa ai dùng
  const used = new Set(seats.filter(x => x && x.char).map(x => x.char));
  const pool = shuffled(CHARS.length).map(k => CHARS[k].id).filter(id => !used.has(id));
  const chars = seats.map(x => x ? (x.char || pool.shift() || CHARS[0].id) : null);
  const G = { phase: 'play', lift: -1, seats, pl: seats.map((x, s) => ({ pos: 0, cash: START_CASH, jail: 0, bus: false, laps: 0, rolls: 0, hold: freshHold(), out: false, char: chars[s] })),
    props: freshProps(), turn: 0, dice: 0, doubles: 0, again: false, step: 'roll', visit: null, pick: null, debt: null, spy: null,
    gold: shuffled(CITIES.length).slice(0, GOLD_N).map(k => CITIES[k]), deck: shuffled(CARDS.length, 'deck'), deckPos: 0, turnNo: 0, pot: 0,
    round: 1, maxRound: maxRound || 0, winner: null, winTeam: null, winHow: null, seq: 0, noEv: !!opts.noEv, mortOn: !!opts.mortOn, aucOn: !!opts.aucOn, loanOn: !!opts.loanOn, ev: null, evLast: null, mode: opts.mode === 'team' ? 'team' : 'solo', cash };
  for (let s = 0; s < NS; s++) {
    if (!seats[s]) continue;
    const P = G.pl[s];
    P.hold.parity = PARITY_MAX;
    if (cash === 'double') P.cash = START_CASH * 2;
    // may mắn đầu ván: mỗi nhân vật có 80% được nhân đôi tiền khởi đầu
    else if (cash === 'luck' && RNG.random('setup') < LUCK_CHANCE) { P.luck = START_CASH; P.cash += START_CASH; }
    if (chars[s] === 'chef') P.cash += (cash === 'double' ? START_CASH * 2 : START_CASH) * CHEF_BONUS;
    if (chars[s] === 'detective') P.hold.shield = 2;
  }
  G.turn = firstTurn(seats);
  if (opts.skills) initSkills(G, seats, opts.skills);
  return G;
}
// các bước mở màn: ai được nhân đôi tiền khởi đầu
const startSteps = G => [...(G.charRand ? [{ k: 'chars' }] : []), ...SEATS.filter(s => G.seats[s] && G.pl[s].luck).map(s => ({ k: 'luck', s, amt: G.pl[s].luck }))];
function firstTurn(seats) {
  const act = SEATS.filter(s => seats[s]);
  return act.length ? act[Math.floor(RNG.random('setup') * act.length)] : 0;
}
// ghế do máy điều khiển: máy, khách online rớt mạng (quá OFF_GRACE — tải lại trang thì vài giây là nối lại được,
// trong lúc đó lượt của họ vẫn chờ như người vắng mặt), hoặc người vắng mặt (AFK) trong lượt này
const OFF_GRACE = 25000;
const seatAutoOf = (G, s, now = Date.now()) => { const x = G.seats[s]; return !!x && (x.type === 'bot' || (x.remote && !x.online && !(x.lostAt > now - OFF_GRACE)) || !!x.afk); };

const jailFeeOf = (G, s) => (hasSkill(G, s, 'tourist') || evOn(G, 'amnesty') ? 0 : JAIL_FEE);
const busFeeOf = (G, s) => (hasSkill(G, s, 'tourist') ? 0 : BUS_FEE);
const festFeeOf = (G, s) => (hasSkill(G, s, 'diva') || evOn(G, 'midautumn') ? 0 : FEST_FEE);

// ── optional skills: lifecycle and activation (S2-C, docs/design/skills-engine-integration.md §2.1, §2.5, §6) ──
// Everything here is only reached when sk(G) is set. SKILLS_WIRED = the skills whose activation the engine implements so far (the mark-placing
// ones, S2-C, the three dice skills, S2-D, and Súc Địa, S2-E); the others are neither listed by legalActions nor accepted by doSkill until their milestone lands.
const SKILLS_WIRED = ['bequan', 'phongtoa', 'tauhoa', 'tietlo', 'diavong', 'dinhthan', 'phongan', 'cankhon', 'cuucung', 'songlong', 'thoikhong', 'thienco', 'nguctrung', 'sucdia', 'hoathach', 'dihinh', 'dieuthu', 'tamhuu', 'hoanno', 'dieukhien'];
const MARK_SKILL = { zen: 'bequan', lock: 'phongtoa', freeze: 'dinhthan', seal: 'phongan', ctrl: 'dieukhien' }; // the skill that places each mark
// the teammate of s who is still in the game (Team Mode: teams are pairs), or null (Solo, no teammate, teammate out)
function mateOf(G, s) {
  const t = teamOf(G, s);
  if (t < 0) return null;
  for (const o of SEATS) if (o !== s && G.seats[o] && !G.pl[o].out && teamOf(G, o) === t) return o;
  return null;
}
// ENG-6: every teammate of s still in the game, in seat order (teams are pairs today, the helper does not rely on it)
function mates(G, s) {
  const t = teamOf(G, s);
  return t < 0 ? [] : SEATS.filter(o => o !== s && G.seats[o] && !G.pl[o].out && teamOf(G, o) === t);
}
// ENG-5 Hoãn Nợ: the pending (deferred) debt of seat s, the `deferred` mark { to, amt, why, i, turn }, or null. The money is not moved until it is paid: the creditor receives nothing before
function deferOf(G, s) {
  const S = sk(G), P = S && S.pl[s];
  return (P && P.fx.find(f => f.id === 'deferred')) || null;
}
// ENG-5c Hoãn Nợ: the interest-bearing debts of seat s (its bank loan and its mortgages: objects that carry `pause` while the skill holds their interest)
function interestDebts(G, s) {
  const out = [], L = G.pl[s].loan;
  if (L) out.push(L);
  for (const i of CITIES) { const m = G.props[i].mort; if (m && G.props[i].owner === s) out.push(m); }
  return out;
}
// seat s is DEFERRING = it carries a deferral state: a pending fixed debt, or an interest pause on a loan / mortgage it still has. While it does, Hoãn Nợ cannot be used again (even if its charge is back)
function deferring(G, s) {
  const m = deferOf(G, s);
  return !!m && (m.amt > 0 || interestDebts(G, s).some(x => x.pause));
}
// Tàng Hình (2, ENG-3): seat s is invisible NOW = it is s's own turn and the turn is one of the move turns of its zen mark. A foe's turn never sees the aura at work. Skills off: false
const invisNow = (G, s) => { const S = sk(G); return !!S && G.phase === 'play' && G.turn === s && !!G.seats[s] && !G.pl[s].out && SK.isInvisible(S, s); };
// Phong Tỏa (13): s may not buy / build / upgrade / take over during this turn (an invisible seat is not locked: the lock mark does not bite during a Tàng Hình move turn, its turn is still counted)
const lockedSeat = (G, s) => { const S = sk(G); return !!S && !invisNow(G, s) && SK.isLocked(S, s); };
// one `skill` step { k: 'skill', id, s, outcome, ...more } (§3.5): only what the UI and a replay need. outcome: 'use' (a skill was activated: on, i, blocked =
// 'mirror' | 'shield', reflected), 'effect' (a placed mark / ward acted: what = 'frozen' | 'lock' | 'zen', by) or 'end' (a mark, trap or ward ended: what, why,
// i). No metric value or kind: statistics go to the telemetry sink (setTelemetry), never into steps or G. `money: [[seat, delta]]` keeps the page's cash mirror
// right: zero deltas are dropped, an empty list is omitted
function skillStep(id, s, outcome, more) {
  const st = Object.assign({ k: 'skill', id, s, outcome }, more);
  if (st.money) { st.money = st.money.filter(m => m[1] !== 0); if (!st.money.length) delete st.money; }
  return st;
}
// A passive skill of seat s that WOULD have fired but its holder is under Khóa Kỹ Năng (the seal mark of Phong Ấn): one `blocked` step { k: 'skill', id, s, outcome: 'blocked',
// what: 'locked', by (the seat that sealed it), ...more } per would-be trigger (the callers check that the trigger would pay / act first). Returns true when sealed (the caller skips
// the skill). Only the sealed reason counts: a skill the seat did not pick, a used-up limit or a wrong window say nothing. No telemetry, no state, no draw
function lockedNote(G, id, s, steps, more) {
  const w = sealedFires(G, id, s, more);
  if (w === null) return false;
  if (!w || steps.some(x => x.k === 'skill' && x.outcome === 'blocked' && x.what === 'locked' && x.id === id && x.s === s && x.g === (more && more.g))) return true; // used up / not worth a step, or already told in this commit
  const f = sk(G).pl[s].fx.find(x => x.id === 'seal');
  steps.push(skillStep(id, s, 'blocked', Object.assign({ what: 'locked', by: f && Number.isInteger(f.by) ? f.by : s }, more)));
  return true;
}
// null when seat s is not sealed for skill id (or does not hold it); else whether the skill would otherwise really fire (picked, right window, not used up: SK.why with
// ignoreSeal answers null). A used-up skill says nothing (§3.5), but the caller still skips it. `more.g` = the colour group of a group-limited skill (nhatban)
function sealedFires(G, id, s, more) {
  const S = sk(G), ctx = more && more.g !== undefined ? { group: more.g } : {};
  if (!S || SK.why(S, REG, s, id, ctx) !== 'sealed') return null;
  return SK.why(S, REG, s, id, Object.assign({ ignoreSeal: true }, ctx)) === null;
}
// telemetry: an optional sink (the Balance Lab installs one with setTelemetry) called with { id, seat, kind, value } (tycoon-skills metricEvent: kind =
// 'use' | 'trigger' | 'blocked' | 'wasted', value = money or squares gained by the user and lost by foes). Nothing is stored in G (G.skills.events / stats stay
// untouched: S1's record / drainEvents are for tools); without a sink the engine does nothing extra
let TELEMETRY = null;
const setTelemetry = fn => {
  if (fn !== null && fn !== undefined && typeof fn !== 'function') throw new TypeError('setTelemetry: pass a function or null');
  TELEMETRY = fn || null;
};
const tele = (id, seat, kind, value) => { if (TELEMETRY) TELEMETRY(SK.metricEvent(id, seat, kind, value)); };
// Where an active skill may be used (team-skills §4.5; S1 assumption 11, decided 2026-12-23). 'roll' = own turn, step `roll` (before a roll), no auction, not in Côn Đảo.
// A skill that replaces the roll (tag replaces-roll; in S2-C only Bế Quan is wired) is usable only before the FIRST roll of the turn (no pending double: !G.again, G.doubles === 0); every other skill of the 'roll' window may also be used before an
// extra roll after doubles. `id` = the skill asking; without it the strict (first roll) rule applies. 'debt': the debt step. 'dice': the waiting dice step (S2-D),
// open before EVERY valid roll of the turn for Thời Không and Thiên Cơ, also the extra rolls after doubles (decided 2026-12-23, S1 assumption 11; their limits still apply
// across the rolls); Ngục Trung keeps the first-roll rule (OPEN POINT: not decided for the extra roll; its mark is consumed by the first dice move anyway). It is
// open in Côn Đảo too (a jail roll with doubles is a move; the per-skill rules of diceWhy decide).
const changesDice = d => d.tags.includes('replaces-roll'); // (the dice-window skills 10 and 11 are not in this group: they have their own window, 'dice')
// The ticket pick: a turn that starts from a held bus / flight ticket opens in step `pick` (nextTurn) instead of `roll`; the pick replaces the roll and the move, but the turn is still
// "before the roll", so the 'roll' window is also open there (ENG-2) for every skill that does NOT replace the roll or the move. Only the FIRST pick of the turn counts: the ticket is
// still held (doPick spends it), no double is pending (a bus stop after doubles, busStop now, has G.again) and it is not a flyAny card (that one is a mid-turn pick, no ticket).
// No marker is written into G.pick (the state shape stays as it was: golden hashes).
const ticketPick = G => G.step === 'pick' && !!G.pick && !G.again && G.doubles === 0 && ((G.pick.kind === 'bus' && !!G.pl[G.turn].bus) || (G.pick.kind === 'fly' && !!G.pl[G.turn].fly))
function windowOpen(G, s, w, id) {
  if (!G || G.phase !== 'play' || G.turn !== s || G.auc || !G.seats[s] || G.pl[s].out) return false;
  if (w === 'roll') {
    if (G.pl[s].jail) return false;
    const d = id === undefined ? null : REG.byId[id];
    if (ticketPick(G)) return !!(d && !changesDice(d)); // before the ticket pick: only the skills that leave the roll / the move alone (never Súc Địa, Hoán Đổi, Ẩn Thân, Hội Quân)
    if (G.step !== 'roll') return false;
    return !!(d && !changesDice(d)) || (!G.again && G.doubles === 0);
  }
  if (w === 'debt') return G.step === 'debt' && !!G.debt && !(id === 'hoanno' && (G.debt.nd || G.pl[s].cash >= G.debt.amt)); // Hoãn Nợ is never offered on a debt that has just fallen due (no second deferral), and only while the debt is still unpaid (cash < amount: after borrowing / selling enough to pay, the holder pays; the interest pause is the `turn` window)
  if (w === 'turn') return id === 'hoanno' && ['roll', 'jail', 'end'].includes(G.step) && interestDebts(G, s).some(x => !x.pause); // ENG-5c: own turn with an interest-bearing loan / mortgage, e.g. right after borrowing
  if (w === 'dice') return G.step === 'dice' && !!G.roll && (id === 'thoikhong' || id === 'thienco' || id === 'nguctrung' || (!G.again && G.doubles === 0));
  return false;
}
// Q5 (decided 2026-12-23): a trap / ward (rent zone) goes on a city or tour of its owner, not on a mortgaged one (props[i].mort, set by doMortgage, only cities
// have it). Open: what happens to a trap / ward already on a property that is mortgaged later (today: nothing, it stays and works)
const trapSquareOk = (G, s, i) => Number.isInteger(i) && PROPS.includes(i) && G.props[i].owner === s && !G.props[i].mort;
// The only way the rules read a trap or ward (S2-E: path scan, S2-F: rent pipeline MUST use it, never G.skills.traps / wards directly): the entry of kind
// 'trap' | 'ward' on square i while it can still act: the square still belongs to the player who placed it and that player is still in the game. An effect
// left behind by a sale, takeover, swap, auction, foreclosure or bankruptcy is inactive (null) even though it stays in G.skills until S2-F / S2-G dissolve it
function squareEffectOf(G, kind, i) {
  const S = sk(G);
  if (!S || (kind !== 'trap' && kind !== 'ward') || !Number.isInteger(i) || !G.props[i]) return null;
  const e = (kind === 'trap' ? S.traps : S.wards)[i];
  return e && squareEffectLive(G, e, i) ? e : null;
}
// THE criterion (the only copy): an entry { owner, until } on square i can act while the square still belongs to the player who placed it and that player is still
// in the game. squareEffectOf reads through it, and so does the "already marked" check of a new trap / ward (an entry that is not live is not "already there")
const squareEffectLive = (G, e, i) => !!G.props[i] && G.props[i].owner === e.owner && !!G.seats[e.owner] && !G.pl[e.owner].out;
// ENG-8 (owner decision 2026-12-25): a foe standing in Côn Đảo can still be targeted while he can afford the way out (cash > jailFeeOf: the Tourist and the amnesty event pay 0, so
// they are always targetable); a poor jailed foe (cash <= fee) stays protected. THE criterion (the only copy), read by foeOk and the skillsim audit alike
const jailTargetOk = (G, t) => !G.pl[t].jail || G.pl[t].cash > jailFeeOf(G, t);
const JAIL_GUARDED = ['dinhthan', 'dieukhien']; // the foe skills that respect Côn Đảo (exported for the audit)
// operand validity of a foe target: a foe still in the game. Đóng Băng and Điều Khiển (the two skills that used to refuse every jailed foe) refuse only a poor jailed one (jailTargetOk);
// the other foe skills never looked at Côn Đảo and still do not (D20, §9.18: the owner rule relaxes two skills, it adds no protection). Hoán Đổi stays closed to every jailed foe: the swap
// would land the user on the island square (= Côn Đảo for him) and leave the target jailed on a free square (S6, item 16: nor a seat standing on the island square, jailed or released),
// and never on the user's own square
function foeOk(G, s, id, t) {
  if (!Number.isInteger(t) || !G.seats[t] || G.pl[t].out || !isFoe(G, s, t)) return false;
  if (id === 'dihinh') return !G.pl[t].jail && G.pl[t].pos !== ISLAND_POS && G.pl[t].pos !== G.pl[s].pos;
  return !(JAIL_GUARDED.includes(id) && !jailTargetOk(G, t));
}
// ── S9 block (Tâm Hữu Linh Tê, skill 25) ──
// operand validity of the ally target: it is the teammate (mateOf: in the game, same team, Team Mode only), not in Côn Đảo (jail === 0, and item 16: not standing on the island
// square), and not on the user's own square. A teammate that is sealed, locked, frozen, zen or carries a mirror / shield is still valid (an ally is not attacked: no mirror, no shield)
const allyOk = (G, s, t) => Number.isInteger(t) && t === mateOf(G, s) && !G.pl[t].jail && G.pl[t].pos !== ISLAND_POS && G.pl[t].pos !== G.pl[s].pos;
// ── end of S9 block ──
// why the rules refuse the skill intent a = { id, target?, i? } of seat s now, or null when they accept it: the engine's own checks (window, the exact
// operands the skill needs, target validity) and S1's why (picked, team-only, sealed, window, once per turn, limit, target / square already marked)
function skillWhy(G, s, a) {
  const S = sk(G);
  if (!S) return 'off';
  if (!a || typeof a !== 'object' || typeof a.id !== 'string') return 'shape';
  const d = REG.byId[a.id];
  if (!d || !SKILLS_WIRED.includes(a.id)) return 'unsupported';
  const w = d.window.find(x => windowOpen(G, s, x, a.id));
  if (w === undefined) return 'window';
  if (a.id === 'hoanno' && deferring(G, s)) return 'deferring'; // ENG-5c: one deferral state at a time
  const has = k => a[k] !== undefined, ctx = { window: w };
  if (w === 'dice') { const r = diceWhy(G, s, a); if (r) return r; }
  else if (d.target === 'foe') {
    if (has('i') || has('opt') !== (a.id === 'dieuthu') || !foeOk(G, s, a.id, a.target)) return 'target'; // S7: Diệu Thủ is the one foe skill with an operand (opt = the card type)
    if (a.id === 'dieuthu' && !(stealCount(G, s, a.target, a.opt) > 0)) return 'opt';
    ctx.target = a.target;
  }
  else if (d.target === 'ally') { if (has('i') || has('opt') || !allyOk(G, s, a.target)) return 'target'; ctx.target = a.target; } // S9: Tâm Hữu Linh Tê, the operand is the teammate's seat
  else if (d.target === 'square') { if (has('target') || has('opt') || !trapSquareOk(G, s, a.i)) return 'target'; ctx.square = a.i; ctx.live = (e, sq) => squareEffectLive(G, e, sq); }
  else if (a.id === 'sucdia') { if (has('target') || has('i') || !sucdiaOk(a.opt)) return 'opt'; } // Súc Địa: opt = how many squares forward (params.minSteps .. maxSteps)
  else if (has('target') || has('i') || has('opt')) return 'target';
  return SK.why(S, REG, s, a.id, ctx);
}
// S2-D: does a move happen after the dice R = G.roll (d, jail)? A jail roll moves only on doubles; a third doubles in a row (not Ngộ Không) sends the seat to the
// island instead. Thiên Cơ and Ngục Trung are only usable when it does (Thời Không does not need it: a reroll may undo a triple)
function diceMoves(G, s, R) {
  const dbl = R.d[0] === R.d[1];
  if (R.jail) return dbl;
  return !(dbl && G.doubles + 1 >= 3 && !hasSkill(G, s, 'monkey') && !invisNow(G, s));
}
// the dice-step part of skillWhy (design §2.2): operands and stage of a dice skill. R.stage = the first stage still open: 1 Thời Không (reroll), 2 Thiên Cơ (+-delta),
// 3 Ngục Trung (+0..maxExtra, last); the stages only go forward. Reasons are internal codes
function diceWhy(G, s, a) {
  const R = G.roll, S = sk(G), p = REG.byId[a.id].params;
  if (a.target !== undefined || a.i !== undefined) return 'target';
  switch (a.id) {
    case 'thoikhong': // not in Côn Đảo
      if (a.opt !== undefined) return 'opt';
      if (R.jail) return 'jail';
      return R.stage <= 1 ? null : 'stage';
    case 'thienco':
      if (a.opt !== 1 && a.opt !== -1) return 'opt';
      if (R.stage > 2) return 'stage';
      return diceMoves(G, s, R) ? null : 'nomove';
    case 'nguctrung': // a roll that shows a double (the dice the seat sees now), whether or not it is in Côn Đảo
      if (!Number.isInteger(a.opt) || a.opt < 0 || a.opt > p.maxExtra) return 'opt';
      if (!diceMoves(G, s, R)) return 'nomove';
      return R.d[0] === R.d[1] ? null : 'double'; // P5: any double, in Côn Đảo too (that double is also the move that leaves it)
  }
  return 'unsupported';
}
// ── S7 block (Diệu Thủ, skill 14): card theft. PROVISIONAL choices are marked in the comments ──
// the hold types, in the engine's own order (freshHold)
const CARD_TYPES = Object.keys(freshHold());
// how many cards of `type` the user s takes from the foe t now: min(params.takeCount, what t holds), and for an even / odd card only up to the room left under params.parityCap
// (a full stack cannot take another one); 0 for an unknown type
function stealCount(G, s, t, type) {
  if (typeof type !== 'string' || !CARD_TYPES.includes(type)) return 0;
  const p = REG.byId.dieuthu.params, room = type === 'parity' ? p.parityCap - G.pl[s].hold.parity : Infinity;
  return Math.max(0, Math.min(p.takeCount, G.pl[t].hold[type], room));
}
// ── end of S7 block ──
const sucdiaOk = k => { const p = REG.byId.sucdia.params; return Number.isInteger(k) && k >= p.minSteps && k <= p.maxSteps; };
// true when `ids` is a valid pair of picks for the mode ('solo' | 'team'); false also when the skills module is not loaded (the room checks lobby picks with it)
const skillPicksOk = (ids, mode) => !!SK && !!REG && Array.isArray(ids) && SK.validatePicks(REG, ids, { mode: mode === 'team' ? 'team' : 'solo' }).ok;
const okSkill = (G, s, a) => skillWhy(G, s, a) === null;
// the skill actions of seat s that the rules accept now (legalActions appends them)
function legalSkills(G, s) {
  const S = sk(G), out = [];
  if (!S || !S.pl[s]) return out;
  for (const id of S.pl[s].ids) {
    if (!SKILLS_WIRED.includes(id)) continue;
    const cand = [], t = REG.byId[id].target;
    if (id === 'thienco') cand.push({ t: 'skill', id, opt: 1 }, { t: 'skill', id, opt: -1 });
    else if (id === 'nguctrung') for (let k = 0; k <= REG.byId[id].params.maxExtra; k++) cand.push({ t: 'skill', id, opt: k });
    else if (id === 'sucdia') for (let k = REG.byId[id].params.minSteps; k <= REG.byId[id].params.maxSteps; k++) cand.push({ t: 'skill', id, opt: k });
    else if (id === 'dieuthu') for (const v of SEATS) for (const c of CARD_TYPES) cand.push({ t: 'skill', id, target: v, opt: c }); // S7
    else if (t === 'ally') { const m = mateOf(G, s); if (m !== null) cand.push({ t: 'skill', id, target: m }); } // S9
    else if (t === 'foe') for (const v of SEATS) cand.push({ t: 'skill', id, target: v });
    else if (t === 'square') for (const i of PROPS) cand.push({ t: 'skill', id, i });
    else cand.push({ t: 'skill', id });
    for (const a of cand) if (okSkill(G, s, a)) out.push(a);
  }
  return out;
}
// ── computer use of skills (S3, simple rules; smarter use is V5) ──
// botSkillPick(G, s) = the skill action the built-in rules give a computer seat now, or null (play on). Deterministic: it draws no random number, reads only G and
// picks among legalSkills, so every action it returns is accepted by doSkill. It only knows the skills in SKILLS_WIRED (legalSkills lists nothing else). Used by botAct
// (step roll and dice), by autoAct when a decide hook only wants a plain roll, and by openDiceStep to know whether a computer seat needs the dice step at all
const BOT_ATTACKS = ['phongtoa', 'tietlo', 'dinhthan', 'phongan', 'dihinh', 'dieuthu', 'tauhoa'];
// how a landing on square `to` looks to seat s: > 0 a square it can buy (or its own), < 0 a foe's rent as a share of its cash, 0 nothing
function landScore(G, s, to) {
  const p = G.props[to];
  if (!p || !PROPS.includes(to)) return 0;
  const P = G.pl[s];
  if (p.owner < 0) return !lockedSeat(G, s) && P.cash >= (SQ[to].t === 'tour' ? tourPrice(G, s, to) : cumCost(to, 0, 1, G, s)) ? 0.3 : 0;
  if (p.owner === s) return 0.1;
  if (!isFoe(G, s, p.owner) || p.mort) return 0;
  return -Math.min(2, rentFor(G, to, s) / Math.max(1, P.cash));
}
// Tàng Hình (computer rule, ENG-3): the expected share of the seat's cash that the next roll costs it: the foes' rents on the squares a roll can reach (each weighted by its dice chance,
// landScore), plus the traps and the Landmark tolls of the foes on the squares it would pass (weighted by the chance to pass them). Only reads G, draws nothing
const INVIS_DANGER = 0.08;
function roadDanger(G, s) {
  const P = G.pl[s], S = sk(G), tp = REG.byId.diavong.params, ml = REG.byId.mailo.params, w = k => (6 - Math.abs(k - 7)) / 36;
  let d = 0;
  for (let k = 2; k <= 12; k++) { const sc = landScore(G, s, (P.pos + k) % N); if (sc < 0) d -= w(k) * sc; }
  for (let m = 1; m <= 11; m++) {
    let pass = 0; for (let k = m + 1; k <= 12; k++) pass += w(k); // the chance a roll goes beyond square m
    const q = (P.pos + m) % N, e = squareEffectOf(G, 'trap', q);
    if (e && isFoe(G, e.owner, s)) d += pass * tp.chance * 0.3;
    const pr = G.props[q];
    if (pr && pr.lv === 5 && pr.owner >= 0 && isFoe(G, pr.owner, s) && !G.pl[pr.owner].out && S.pl[pr.owner] && S.pl[pr.owner].ids.includes('mailo')) d += pass * Math.min(1, rentBase(G, q) * ml.tollRate / Math.max(1, P.cash));
  }
  return d;
}
// the distance from `pos` forward to square i (a normal roll covers 2 .. 12)
const fwd = (pos, i) => (((i - pos) % N) + N) % N;
const unusedSkills = (G, v) => { const S = sk(G); return S.pl[v] ? S.pl[v].ids.filter(id => REG.byId[id].kind === 'active' && SK.usesLeft(S, REG, v, id) > 0).length : 0; };
function botSkillPick(G, s) {
  const S = sk(G);
  if (!S || G.turn !== s) return null;
  const P = G.pl[s], L = legalSkills(G, s);
  if (!L.length) return null;
  const has = id => L.filter(a => a.id === id);
  const foes = active(G).filter(v => isFoe(G, s, v));
  if (G.step === 'dice') {
    const R = G.roll, base = R.d[0] + R.d[1] + (R.adj || 0), cur = landScore(G, s, (P.pos + base) % N);
    // Thời Không: a roll that lands on a rent worth a fifth of my cash or more
    if (has('thoikhong').length && cur <= -0.2) return has('thoikhong')[0];
    // Thiên Cơ / Ngục Trung: the best landing within reach, only when it beats the roll (keeping what they do to the total in step with doDiceSkill)
    let best = null, bestScore = cur + 0.05;
    for (const a of has('thienco')) {
      const to = a.opt > 0 ? base + REG.byId.thienco.params.delta : Math.min(base, Math.max(REG.byId.thienco.params.minMove, base - REG.byId.thienco.params.delta));
      const sc = landScore(G, s, (P.pos + to) % N);
      if (sc > bestScore) { best = a; bestScore = sc; }
    }
    if (best) return best;
    for (const a of has('nguctrung')) {
      if (a.opt === 0) continue;
      const sc = landScore(G, s, (P.pos + base + a.opt) % N);
      if (sc > bestScore) { best = a; bestScore = sc; }
    }
    return best;
  }
  // Hoãn Nợ (ENG-5c, computer rule) in the debt step: defer when selling every property would not cover the debt (only a loan could), or when selling land would be needed and the salary is
// close (Start within about 7 squares per grace turn) and covers the debt together with the cash
function botWantsDefer(G, s) {
  const P = G.pl[s], D = G.debt, x = REG.byId.hoanno.params.rounds, toGo = N - P.pos;
  return liquid(G, s) < D.amt || (toGo <= 7 * x && P.cash + SALARY >= D.amt);
}
// ── S5 block (Hóa Thạch, skill 8): in a debt, use it before selling anything; PROVISIONAL ──
  if (G.step === 'debt') { const h = has('hoathach'); return h.length ? h[0] : has('hoanno').length && botWantsDefer(G, s) ? has('hoanno')[0] : null; }
  if (G.step !== 'roll' && !ticketPick(G)) return null;
  // Hoãn Nợ (ENG-5c), right after borrowing / mortgaging: the interest of a loan or mortgage taken this very round is paused (the computer never defers an older one)
  if (has('hoanno').length && interestDebts(G, s).some(x => !x.pause && x.from === G.round)) return has('hoanno')[0];
  const richest = list => list.sort((a, b) => G.pl[b.target].cash - G.pl[a.target].cash || a.target - b.target)[0];
  // Càn Khôn Kính / Song Long Hợp Bích: raised in advance, only while a foe still has an attack (or a rent curse) left to use
  const threat = foes.some(v => S.pl[v] && S.pl[v].ids.some(id => BOT_ATTACKS.includes(id) && SK.usesLeft(S, REG, v, id) > 0));
  if (threat) {
    if (has('cankhon').length) return has('cankhon')[0];
    if (has('songlong').length && mateOf(G, s) !== null) return has('songlong')[0];
  }
  // Định Thân: freeze the foe who is at least as rich as I am (the leader)
  const mine = netWorth(G, s);
  const lead = has('dinhthan').filter(a => netWorth(G, a.target) >= mine);
  if (lead.length) return lead.sort((a, b) => netWorth(G, b.target) - netWorth(G, a.target) || a.target - b.target)[0];
  // Phong Tỏa: a foe with cash to invest (a third of the starting capital or more)
  const rich = has('phongtoa').filter(a => G.pl[a.target].cash >= startCapital(G) / 3);
  if (rich.length) return richest(rich);
  // Phong Ấn: the foe with the most skills still to use
  const sealT = has('phongan').filter(a => unusedSkills(G, a.target) > 0);
  if (sealT.length) return sealT.sort((a, b) => unusedSkills(G, b.target) - unusedSkills(G, a.target) || a.target - b.target)[0];
  // Tiệt Lộ: the foe who passes Start within one roll
  const near = has('tietlo').filter(a => !G.pl[a.target].jail && G.pl[a.target].pos > 0 && N - G.pl[a.target].pos <= 12);
  if (near.length) return near.sort((a, b) => G.pl[b.target].pos - G.pl[a.target].pos || a.target - b.target)[0];
  // Tẩu Hỏa Nhập Ma: the foe with the most of my rents ahead of it within one roll
  const ahead = v => PROPS.filter(i => G.props[i].owner === s && !G.props[i].mort && fwd(G.pl[v].pos, i) >= 2 && fwd(G.pl[v].pos, i) <= 12).length;
  const curse = has('tauhoa').filter(a => !G.pl[a.target].jail && ahead(a.target) > 0);
  if (curse.length) return curse.sort((a, b) => ahead(b.target) - ahead(a.target) || a.target - b.target)[0];
  // Địa Võng: my dearest property that a foe can reach with one roll (pass it)
  {
    const worth = i => foes.filter(v => !G.pl[v].jail && fwd(G.pl[v].pos, i) >= 2 && fwd(G.pl[v].pos, i) <= 12).length * rentBase(G, i);
    const sq = has('diavong').filter(a => worth(a.i) > 0);
    if (sq.length) return sq.sort((a, b) => worth(b.i) - worth(a.i) || a.i - b.i)[0];
  }
  // Sốt Đất (ENG-4): the own property with the highest expected extra rent next turn: sum over the foes of P(the roll lands exactly there) x the rent (2d6: (6 - |k - 7|) / 36).
  // A mark that is already placed is only moved to a property worth at least twice as much (using it again spends a charge)
  {
    const lands = (v, i) => { const k = fwd(G.pl[v].pos, i); return k >= 2 && k <= 12 ? (6 - Math.abs(k - 7)) / 36 : 0; };
    const worth = i => foes.filter(v => !G.pl[v].jail).reduce((t, v) => t + lands(v, i) * rentWith(G, i, v, null), 0);
    const mine = Object.keys(sk(G).wards).map(Number).filter(i => sk(G).wards[i].owner === s && squareEffectOf(G, 'ward', i));
    const cur = mine.length ? Math.max(...mine.map(worth)) : 0;
    const sq = has('cuucung').filter(a => worth(a.i) > 0 && worth(a.i) >= 2 * cur);
    if (sq.length) return sq.sort((a, b) => worth(b.i) - worth(a.i) || a.i - b.i)[0];
  }
  // ── S5 block (Hóa Thạch): free money, kept for a debt unless the seat is short of cash (under half the starting capital); PROVISIONAL ──
  if (has('hoathach').length && P.cash < startCapital(G) / 2) return has('hoathach')[0];
  // ── end of S5 block ──
  // ── S7 block (Diệu Thủ, skill 14): take the most valuable card a foe holds (the card ranking of botCardScore: free 6, half 4, shield 3, jail 2, parity 2), the lowest seat first; PROVISIONAL ──
  const worthOf = { free: 6, half: 4, shield: 3, jail: 2, parity: 2 };
  const thief = has('dieuthu').sort((x, y) => worthOf[y.opt] - worthOf[x.opt] || x.target - y.target || CARD_TYPES.indexOf(x.opt) - CARD_TYPES.indexOf(y.opt));
  if (thief.length) return thief[0];
  // ── end of S7 block ──
  // ── S6 block (Di Hình, skill 12): swap onto a square the seat can buy (landScore 0.3), the dearest one by base price; PROVISIONAL ──
  const swap = has('dihinh').filter(a => landScore(G, s, G.pl[a.target].pos) >= 0.3);
  if (swap.length) return swap.sort((x, y) => SQ[G.pl[y.target].pos].base - SQ[G.pl[x.target].pos].base || x.target - y.target)[0];
  // ── end of S6 block ──
  // ── S9 block (Tâm Hữu, skill 25): jump to the teammate when its square is one the seat can buy (landScore 0.3); PROVISIONAL ──
  const mateJump = has('tamhuu').filter(a => landScore(G, s, G.pl[a.target].pos) >= 0.3);
  if (mateJump.length) return mateJump[0];
  // ── end of S9 block ──
  // Điều Khiển (ENG-7): the foe who leads by net worth (the built-in computers never aim the dice by power, so this only matters against a player or a Hard seat that does); once per recharge by its limit
  const ctrlT = has('dieukhien');
  if (ctrlT.length) return ctrlT.sort((a, b) => netWorth(G, b.target) - netWorth(G, a.target) || a.target - b.target)[0];
  // Tàng Hình: hide when the road ahead looks dangerous (roadDanger, ENG-3), or, as the simple fallback of the other computers, when short of cash; Súc Địa: a short hop that lands on a square worth having
  if (has('bequan').length && ((G.step === 'roll' && roadDanger(G, s) >= INVIS_DANGER) || P.cash < startCapital(G) / 4)) return has('bequan')[0];
  let hop = null, hopScore = 0.25;
  for (const a of has('sucdia')) { const sc = landScore(G, s, (P.pos + a.opt) % N); if (sc > hopScore) { hop = a; hopScore = sc; } }
  return hop;
}
// Q4 (the property changed owner / its owner went bankrupt): the trap and the ward of square i, or every trap and ward of seat s, dissolve FOR GOOD (an entry is deleted, so
// a buy-back by the original placer never brings it back). Called by every owner write (resetProp, buy, tour, takeover, Hacker, both squares of a swap, the auction buyer: S2-F) and
// by the bankruptcy (liquidate, before the properties are reset); they write the 'end' steps when `steps` is given
function dropSquareEffects(G, i, steps) {
  const S = sk(G);
  if (!S) return;
  const r = SK.removeSquareEffect(S, i);
  if (steps && r.trap) steps.push(skillStep('diavong', r.trap.owner, 'end', { what: 'trap', i, why: 'owner' }));
  if (steps && r.ward) steps.push(skillStep('cuucung', r.ward.owner, 'end', { what: 'hot', i, why: 'owner' }));
}
function dropSeatEffects(G, s, steps) {
  const S = sk(G);
  if (!S) return;
  const r = SK.clearSeat(S, s);
  if (SK.removeMarks(S, s, 'zen') && steps) steps.push(skillStep('bequan', s, 'end', { what: 'zen', why: 'bankrupt' })); // Tàng Hình ends with the seat
  const ctrl = S.pl[s] && S.pl[s].fx.find(f => f.id === 'ctrl');
  if (ctrl) { SK.removeMarks(S, s, 'ctrl'); if (steps) steps.push(skillStep('dieukhien', s, 'end', { what: 'ctrl', why: 'bankrupt', by: ctrl.by })); } // Điều Khiển ends with the seat
  if (steps) { for (const i of r.traps) steps.push(skillStep('diavong', s, 'end', { what: 'trap', i, why: 'bankrupt' })); for (const i of r.wards) steps.push(skillStep('cuucung', s, 'end', { what: 'hot', i, why: 'bankrupt' })); }
}

// ── legal actions ──
// legalActions(G, s): every action seat s may take right now on its own turn, in the intent format of the online room
// ({ t: 'roll' }, { t: 'buy', lv }, { t: 'pick', i }, …; see apply() in the controller). It mirrors the checks of the
// doX() functions, which stay the authority (an action not listed here is rejected by them too). Actions outside the
// turn (gift, bid, back, away) are not listed. roll: even / odd only with an even/odd card; throw power is free.
function legalActions(G, s) {
  const out = [];
  if (!G || G.phase !== 'play' || G.turn !== s || G.auc || !G.seats[s] || G.pl[s].out) return out;
  const P = G.pl[s], st = G.step, at = (...steps) => steps.includes(st);
  if (at('roll', 'jail')) { out.push({ t: 'roll' }); if (P.hold.parity > 0) out.push({ t: 'roll', par: 'even' }, { t: 'roll', par: 'odd' }); }
  if (st === 'jail') {
    if (P.cash >= jailFeeOf(G, s)) out.push({ t: 'jailpay' });
    if (P.hold.jail >= 1) out.push({ t: 'jailcard' });
  }
  if (st === 'visit' && G.visit) {
    const { i, mode } = G.visit, p = G.props[i];
    if (lockedSeat(G, s)) { /* Phong Tỏa: nothing to buy, build or take over */ }
    else if (mode === 'buy' || mode === 'upgrade') {
      const from = mode === 'buy' ? 0 : p.lv;
      if (mode === 'buy' ? p.owner < 0 : p.owner === s) for (let lv = from + 1; lv <= maxLevel(G, s, i); lv++) if (P.cash >= cumCost(i, from, lv, G, s)) out.push({ t: 'buy', lv });
    } else if (mode === 'tour') { if (p.owner < 0 && P.cash >= tourPrice(G, s, i)) out.push({ t: 'buyTour' }); }
    else if (mode === 'takeover') { if (canTakeover(G, s, i) && P.cash >= takeoverPrice(G, i, s)) out.push({ t: 'takeover' }); }
    out.push({ t: 'skip' });
  }
  if (st === 'pick' && G.pick) {
    const pk = G.pick;
    for (const i of pk.opts) {
      if (pk.kind === 'bus' && P.cash < busFeeOf(G, s)) continue;
      if (pk.kind === 'festival' && P.cash < festFeeOf(G, s)) continue;
      if (pk.kind === 'lift' && G.props[i].owner !== s) continue;
      if (!['bus', 'fly', 'flyAny', 'upgradeFree', 'festival', 'festivalFree', 'upgrade', 'swapMine', 'swapTheirs', 'forceSell', 'destroy', 'plague', 'blackout', 'lift'].includes(pk.kind)) continue;
      out.push({ t: 'pick', i });
    }
    if (pk.optional) out.push({ t: 'pickSkip' });
  }
  if (st === 'casino' && P.cash >= CASINO_BET) out.push({ t: 'casino', choice: 'even' }, { t: 'casino', choice: 'odd' }, { t: 'casino', choice: 'double' });
  if (st === 'spy' && Array.isArray(G.spy)) out.push({ t: 'spy', k: 0 }, { t: 'spy', k: 1 });
  if (st === 'debt' && G.debt) {
    if (P.cash >= G.debt.amt) out.push({ t: 'pay' });
    for (const i of PROPS) if (G.props[i].owner === s && !G.props[i].mort) out.push({ t: 'sell', i });
    out.push({ t: 'bankrupt' });
  }
  if (st === 'end') out.push({ t: 'end' });
  if (st === 'dice' && G.roll) out.push({ t: 'go' }); // the dice step (skills on only): continue with the dice as they are (S2-D)
  // money actions (mortgage / auction / redeem / loans) where the rules allow them
  if (at('roll', 'end', 'debt')) for (const i of PROPS) { if (canMortgage(G, s, i)) out.push({ t: 'mortgage', i }); if (canAuction(G, s, i)) out.push({ t: 'auction', i }); }
  if (at('roll', 'end')) for (const i of PROPS) { const m = G.props[i].mort; if (m && G.props[i].owner === s && P.cash >= mortBack(m, G.round)) out.push({ t: 'redeem', i }); }
  if (at('roll', 'jail', 'end', 'debt') && canBorrow(G, s)) for (const amt of LOAN_PKGS) out.push({ t: 'borrow', amt });
  if (at('roll', 'jail', 'end') && P.loan && P.cash >= loanOwed(P.loan, G.round)) out.push({ t: 'repay' });
  if (sk(G) && at('roll', 'end')) { const m = deferOf(G, s); if (m && m.amt > 0 && P.cash >= m.amt && (m.to < 0 || (G.seats[m.to] && !G.pl[m.to].out))) out.push({ t: 'payDefer' }); } // ENG-5: pay the pending Hoãn Nợ debt early
  if (sk(G)) out.push(...legalSkills(G, s)); // optional skills (S2-C)
  return out;
}

// ═══ bộ điều khiển: giữ G và chạy luật ═══
function createController(o) {
  o = o || {};
  const setTimeout = o.setTimeout || globalThis.setTimeout.bind(globalThis), clearTimeout = o.clearTimeout || globalThis.clearTimeout.bind(globalThis);
  let G = null;
  const now = o.now || (() => Date.now()); // clock of the controller (the Balance Lab runs on a virtual clock)
  const seatAuto = s => seatAutoOf(G, s, now());
  const pace = () => (o.pace ? o.pace() : 1);
const okTurn = (s, steps) => G && G.phase === 'play' && G.turn === s && !G.auc && steps.includes(G.step);
const jailFee = s => jailFeeOf(G, s);
const busFee = s => busFeeOf(G, s);
const casinoX = x => x * (evOn(G, 'casino') ? 2 : 1); // Đêm Hội Sòng Bài: tiền trả thưởng gấp đôi
const festFee = s => festFeeOf(G, s);

// ── optional skills inside the controller (S2-C): every helper starts from sk(G) and does nothing when skills are off ──
// Tàng Hình (2, ENG-3): the money `amt` that a foe `by` would take from the invisible seat v (only the mover is invisible, so in practice the Luật Sư fine of a card used on a foe's land) is not
// taken: one `effect` step { what: 'invisible', waived: 'take', by, amt }. true = nothing taken
function zenBlocks(by, v, amt, steps) {
  if (!(amt > 0) || !isFoe(G, by, v) || !invisNow(G, v)) return false;
  invisNote(v, 'take', steps, { by, amt });
  return true;
}
// one `effect` step of the aura { what: 'invisible', waived, ... }: waived = what was waived: 'rent' (i, by = the owner, amt = the rent that would have been charged, ward: true when a Cửu Cung ward was on the square),
// 'trap' (i, by), 'toll' (i, by, amt), 'tax' (amt), 'island' (why: 'square' | 'triple'), 'takeover' (i, by), 'card' (why: 'square': the Cơ Hội square gave no card), 'take' (by, amt),
// 'lock' | 'rentUp' | 'salaryCut' (a mark of a foe that did not bite: by, and mode / i for the lock). Telemetry: a trigger with the money saved
function invisNote(s, waived, steps, more) {
  tele('bequan', s, 'trigger', (more && more.amt) || 0);
  steps.push(skillStep('bequan', s, 'effect', Object.assign({ what: 'invisible', waived }, more)));
}
// Q9 (decided 2026-12-23): Hiệp Đạo against a protected seat fizzles (Tàng Hình no longer protects off its own turn, so this is dormant)
const robinFizzles = (s, v, amt, steps) => zenBlocks(s, v, amt, steps);
// Phong Tỏa (13): the locked seat s would have been offered `mode` on square i; no offer, one 'effect' step. true = blocked
function lockBlocks(s, i, mode, steps) {
  const S = sk(G);
  if (!S || !SK.isLocked(S, s)) return false;
  const lk = S.pl[s].fx.find(f => f.id === 'lock');
  const by = Number.isInteger(lk.by) ? lk.by : s;
  if (invisNow(G, s)) { invisNote(s, 'lock', steps, { by, i, mode }); return false; } // Tàng Hình: the lock does not bite this turn, the offer is made
  tele('phongtoa', by, 'trigger', 0);
  steps.push(skillStep('phongtoa', s, 'effect', { what: 'lock', by, i, mode }));
  return true;
}
// H2: the table round advanced (seals of 3 rounds end, recharging skills regain a use)
function skillRound(steps) {
  const ended = SK.tickRound(sk(G), G.round);
  for (const v of ended) steps.push(skillStep('phongan', v, 'end', { what: 'seal', why: 'round' }));
  // recharge cadence (P1): a spent use came back. One step per charge so the UI / log can show it; a seat that is out of the game gets nothing
  for (const r of ended.recharged) {
    if (!G.pl[r.seat] || G.pl[r.seat].out) continue;
    tele(r.id, r.seat, 'recharge', 0);
    steps.push(skillStep(r.id, r.seat, 'effect', { what: 'recharge', n: r.n }));
  }
}
// H3: a turn of seat t starts. Lock / zen of the previous turn end, a freeze is consumed. true = the turn is skipped (Định Thân).
// Q7 (decided 2026-12-23): the mandatory obligations of the turn start (mortgage foreclosure, loan due, Chủ Ngân Hàng interest, bank event) are processed by nextTurn
// BEFORE this runs; a frozen turn then skips movement and every action (the turn passes at once), the bus / flight ticket is kept and the jail counter does not
// advance, because this check sits before the bus / flight / Côn Đảo block of nextTurn
function skillTurnStart(t, steps) {
  const S = sk(G), fz = S.pl[t].fx.find(f => f.id === 'freeze'), r = SK.tickTurnStart(S, t);
  for (const id of r.expired) if (id !== 'freeze') steps.push(skillStep(MARK_SKILL[id], t, 'end', { what: id, why: 'turn' }));
  if (!r.frozen) return false;
  const by = fz && Number.isInteger(fz.by) ? fz.by : t;
  tele('dinhthan', by, 'trigger', 0);
  const left = Math.max(0, (fz && (fz.last === undefined ? fz.turn : fz.last) || 0) - S.pl[t].turns); // frozen turns still to come after this one
  steps.push(skillStep('dinhthan', t, 'effect', { what: 'frozen', by, left }));
  return true;
}
// H7: seat s passed Start: SK.tickLap already ran (returns what ended), here the steps
function skillLapSteps(s, r, steps) {
  if (r.seal) steps.push(skillStep('phongan', s, 'end', { what: 'seal', why: 'lap' }));
  for (const i of r.traps) steps.push(skillStep('diavong', s, 'end', { what: 'trap', i, why: 'lap' }));
}
// H6 (S2-E, design §2.2 / team-skills §6.4): the path scan of a step move of seat s (moveBy, not a flight, not a zero move). The squares passed (the stop square
// excluded, in the direction of n) are scanned for a trap of a foe (Địa Võng, seeded 'skill' stream, one draw per eligible trap, the first that fires cuts the move
// there: the trap square is the new stop square and is resolved normally; the trap is used up and the doubles chain ends); then the Landmarks passed BEFORE the cut
// pay Mãi Lộ tolls. Returns the (possibly cut) n. A trap is read only through squareEffectOf (scanTraps gets a view of the live entries); the one write is the removal of the fired trap
function pathScan(s, from, n, steps) {
  const S = sk(G), dir = n < 0 ? -1 : 1, len = Math.abs(n), path = [], live = { traps: {} };
  let any = false, end = len - 1;
  for (let k = 1; k < len; k++) path.push(((from + dir * k) % N + N) % N);
  for (const q of path) { const e = squareEffectOf(G, 'trap', q); if (e) { live.traps[q] = e; any = true; } }
  // Tàng Hình: nothing on the road touches an invisible seat. No trap fires (no random number is drawn, the traps stay), no toll is paid; one `effect` step per foe trap passed
  if (invisNow(G, s)) {
    for (const q of path) { const e = live.traps[q]; if (e && isFoe(G, e.owner, s)) invisNote(s, 'trap', steps, { i: q, by: e.owner }); }
    tollsOf(s, path, steps);
    return n;
  }
  const hit = any ? SK.scanTraps(live, REG, path, s, () => RNG.random('skill'), (a, b) => isFoe(G, a, b)) : null;
  if (hit) {
    delete S.traps[hit.square];
    end = hit.index; n = dir * (hit.index + 1); G.again = false;
    tele('diavong', hit.owner, 'trigger', len - (hit.index + 1));
    steps.push(skillStep('diavong', s, 'effect', { what: 'trap', by: hit.owner, i: hit.square })); // the effect step of a trap means "it fired and is used up"
  }
  tollsOf(s, path.slice(0, end), steps);
  return n;
}
// Mãi Lộ (6): the foes of s that own a Landmark (a city of level 5; mortgaged ones still collect) among the squares passed and have an unsealed Mãi Lộ; the highest
// rentBase first (a tie: the earliest on the path), at most params.maxPerMove tolls per move; the toll is share(rentBase, tollRate, 10) (an amount that rounds to 0 is no
// toll). The mover pays what it has (never debt), the owner is paid; skill money: no Tâm Linh, no other money hook (afterToll is the seam of S2-F)
function tollsOf(s, passed, steps) {
  const S = sk(G), p = REG.byId.mailo.params, P = G.pl[s], cand = [], locked = [];
  for (const q of passed) {
    const pr = G.props[q], o = pr ? pr.owner : -1;
    if (!pr || pr.lv !== 5 || o < 0 || !isFoe(G, o, s) || G.pl[o].out) continue;
    const base = rentBase(G, q), toll = SK.share(base, p.tollRate, 10);
    if (toll > 0 && Math.max(P.cash, 0) > 0) { // a sealed owner would have been paid: it is told once per move (below) and takes no place from the unsealed owners
      const w = sealedFires(G, 'mailo', o);
      if (w !== null) { if (w) locked.push({ q, o, base }); continue; }
    }
    if (!SK.canUse(S, REG, o, 'mailo')) continue;
    if (toll > 0) cand.push({ q, o, base, toll });
  }
  locked.sort((a, b) => b.base - a.base);
  for (const c of locked) lockedNote(G, 'mailo', c.o, steps, { i: c.q, on: s }); // one step per sealed owner (lockedNote keeps the first: its highest rentBase); a seal never changes who else is paid
  cand.sort((a, b) => b.base - a.base);
  const inv = invisNow(G, s); // Tàng Hình: the tolls that would have been paid are only told (the same candidates, no money moves, the owner's Mãi Lộ is not spent)
  for (const c of cand.slice(0, p.maxPerMove)) {
    const amt = Math.min(Math.max(P.cash, 0), c.toll);
    if (amt <= 0) continue;
    if (inv) { invisNote(s, 'toll', steps, { i: c.q, by: c.o, amt }); continue; }
    P.cash -= amt; G.pl[c.o].cash += amt;
    tele('mailo', c.o, 'trigger', amt);
    steps.push(skillStep('mailo', s, 'effect', { by: c.o, i: c.q, money: [[s, -amt], [c.o, amt]] }));
    afterToll(s, c.o, amt, steps);
  }
}
// H13 (S2-F, design §2.3, team-skills §6.6): `v` has just paid `amt` to seat `to` (-1 = bank) as a forced payment of `kind` ('rent' | 'tax' | 'toll' | 'take' | 'card' |
// 'interest'); call it right after the payment's own step. tycoon-skills paymentHooks decides which hooks may fire: Cửu Chuyển (payer v: the bank refunds refundRate of the
// payment, 2 per match, only when amt >= minPaymentV0 x V0) then, for rent only, Tâm Linh (the RECEIVER's skill: the bank pays the receiver's teammate shareRate of it).
// ANTI-LOOP: the refund and the share are bank money and are never passed to afterPay (nor are Nhất Bản / Thiên Hàng bonuses, Tiệt Lộ's cut, Đồng Sinh's transfer, the Tiệt Lộ
// split): no skill money move fires a payment hook. A payment that rounds the refund / share to 0 spends nothing
function afterPay(v, to, amt, kind, steps) {
  const S = sk(G);
  if (!S || !(amt > 0) || !G.seats[v]) return;
  const hooks = SK.paymentHooks(REG, S, { kind, amount: amt });
  if (hooks.kimdan && !G.pl[v].out) {
    const back = SK.share(amt, REG.byId.kimdan.params.refundRate, 10);
    if (back > 0 && lockedNote(G, 'kimdan', v, steps)) { /* sealed: the refund is not paid */ }
    else if (back > 0 && SK.canUse(S, REG, v, 'kimdan') && SK.spend(S, REG, v, 'kimdan')) { G.pl[v].cash += back; tele('kimdan', v, 'trigger', back); steps.push(skillStep('kimdan', v, 'effect', { what: 'refund', money: [[v, back]] })); }
  }
  if (hooks.tamlinh && to >= 0 && G.seats[to] && !G.pl[to].out) {
    const mate = mateOf(G, to), part = mate === null ? 0 : SK.share(amt, REG.byId.tamlinh.params.shareRate, 10);
    if (part > 0 && lockedNote(G, 'tamlinh', to, steps, { on: mate })) { /* sealed: nothing is shared */ }
    else if (part > 0 && SK.canUse(S, REG, to, 'tamlinh')) { G.pl[mate].cash += part; tele('tamlinh', to, 'trigger', part); steps.push(skillStep('tamlinh', to, 'effect', { what: 'share', on: mate, money: [[mate, part]] })); }
  }
}
// a Mãi Lộ toll was paid: it counts for Cửu Chuyển (the payer's forced-payment refund, kind 'toll', on the amount actually paid) and fires no Chia Lộc (not rent), S1 assumption 6
const afterToll = (s, o, amt, steps) => afterPay(s, o, amt, 'toll', steps);
// H15 (S2-F): seat s has just been paid `amt` by a card (Quỹ Thuế pot, Sinh nhật): Thiên Hàng adds bonusRate of it from the bank, once per lap. Not a payment (no hook fires), not for
// event gifts or salary. Call it after the card's own step
function cardGain(s, amt, steps, from) {
  const S = sk(G);
  if (!S || !(amt > 0) || G.pl[s].out) return;
  const extra = SK.share(amt, REG.byId.thienhang.params.bonusRate, 10);
  if (extra > 0 && lockedNote(G, 'thienhang', s, steps)) return;
  if (!SK.canUse(S, REG, s, 'thienhang')) return;
  // base = the card money the bonus is a share of, bonus = the bank's extra (= money), src 'card', from = which card ('pot' Quỹ Thuế | 'bday' Sinh nhật)
  if (extra > 0 && SK.spend(S, REG, s, 'thienhang')) { G.pl[s].cash += extra; tele('thienhang', s, 'trigger', extra); steps.push(skillStep('thienhang', s, 'effect', { what: 'bonus', src: 'card', from, base: amt, bonus: extra, money: [[s, extra]] })); }
}
// P5: seat s was paid `salary` for passing Start (the net amount it keeps: after Siêu MC / Tết / Phượng Hoàng and Tiệt Lộ, the same number as `move.salary`): Thiên Hàng adds
// params.startRate of it from the bank. A second trigger next to cardGain, with NO use limit of its own (passing Start is once per lap by nature, and the lap use of the card
// bonus stays free); only a salary written by moveBy counts (a card / flight / jump / Hội Quân / Di Hình move never pays salary). Not a payment: no payment hook fires on it
function startGain(s, salary, steps) {
  const S = sk(G);
  if (!S || !(salary > 0) || G.pl[s].out) return;
  const extra = SK.share(salary, REG.byId.thienhang.params.startRate, 10);
  if (extra > 0 && lockedNote(G, 'thienhang', s, steps)) return;
  if (!SK.canUse(S, REG, s, 'thienhang')) return;
  if (extra > 0) { G.pl[s].cash += extra; tele('thienhang', s, 'trigger', extra); steps.push(skillStep('thienhang', s, 'effect', { what: 'start', src: 'start', base: salary, bonus: extra, money: [[s, extra]] })); }
}
// H16 (S2-F, reworked by P5): a SCAN, not a hook on every owner write, so every owner write is covered (buy, takeover, Hacker, both sides of a swap, the auction buyer, Nhà Đầu Tư):
// each seat still in the game that picked Nhất Bản is paid by the bank when it REACHES a level of a colour group (groupLevel: 2 = the whole group, 1 = one city short in a group of
// 3 or more), on the total `base` price of every property of the group (a group holds only its cities today), rounded r10. The level reached at the last scan is kept per group
// (SK.groupNote 'l<group>'), so a group that stays owned is paid once and one that is lost and won again is paid again (no cooldown, owner decision 2026-12-24).
// Level 2: the first completion of the group pays params.rate, the later ones params.laterRate, at most params.uses paid completions per group and match (SK.spend with { group }).
// Level 1 (a partial group): params.partialRate, once per group and match (note 'p<group>'; a group that is completed first never pays it). A sealed seat is paid at the first scan after
// the seal ends while it still holds the level. Runs before the monopoly check, in turn order from the player on turn
function groupLevel(G, s, g) {
  const idx = GROUP_IDX[g], own = idx.filter(i => G.props[i].owner === s).length;
  return own === idx.length ? 2 : idx.length >= 3 && own >= idx.length - 1 ? 1 : 0;
}
// the other half of the level book-keeping, run by commit(): a seat that has LOST a level (a sale, a foreclosure, a takeover, a swap, a bankruptcy; anything that is not followed by
// finish()) gets the lower level noted, so winning the group back is a new level and pays again. It writes the notes only, never pays and never spends
function lowerLevels() {
  const S = sk(G);
  if (!S) return;
  for (const s of SEATS) {
    if (!G.seats[s] || !S.pl[s] || !S.pl[s].ids.includes('nhatban')) continue;
    for (let g = 0; g < GROUP_IDX.length; g++) { const lv = groupLevel(G, s, g); if (SK.groupNote(S, s, 'nhatban', 'l' + g) > lv) SK.groupNote(S, s, 'nhatban', 'l' + g, lv); }
  }
}
function ownershipScan(steps) {
  const S = sk(G);
  if (!S) return;
  const order = [G.turn, ...active(G).filter(o => o !== G.turn)], p = REG.byId.nhatban.params;
  for (const s of order) {
    if (!G.seats[s] || G.pl[s].out || !S.pl[s] || !S.pl[s].ids.includes('nhatban')) continue;
    for (let g = 0; g < GROUP_IDX.length; g++) {
      const lv = groupLevel(G, s, g), key = 'l' + g, seen = SK.groupNote(S, s, 'nhatban', key);
      if (lv <= seen) { if (lv < seen) SK.groupNote(S, s, 'nhatban', key, lv); continue; } // nothing new, or a level lost (the group can pay again when it is won back)
      if (SK.why(S, REG, s, 'nhatban', { group: g }) === 'sealed') { // paid at the first scan after the seal ends; announced once per group and seal
        const seal = S.pl[s].fx.find(x => x.id === 'seal'), told = seal.told || (seal.told = {}); // the seal mark remembers which groups were announced: once per group and seal, no state elsewhere
        if (!told[g]) { told[g] = 1; lockedNote(G, 'nhatban', s, steps, { n: g, g, color: GROUPS[g].color }); }
        continue;
      }
      const total = GROUP_IDX[g].reduce((t, i) => t + SQ[i].base, 0);
      let amt = 0, what = 'group';
      if (lv === 2) {
        const first = SK.groupNote(S, s, 'nhatban', String(g)) === 0;
        amt = SK.share(total, first ? p.rate : p.laterRate, 10); what = first ? 'group' : 'again';
        if (!(amt > 0 && SK.spend(S, REG, s, 'nhatban', { group: g }))) amt = 0;
        SK.groupNote(S, s, 'nhatban', 'p' + g, 1); // a completed group never pays its partial reward afterwards
      } else if (!SK.groupNote(S, s, 'nhatban', 'p' + g)) {
        SK.groupNote(S, s, 'nhatban', 'p' + g, 1);
        amt = SK.share(total, p.partialRate, 10); what = 'partial';
      }
      SK.groupNote(S, s, 'nhatban', key, lv);
      if (amt > 0) { G.pl[s].cash += amt; tele('nhatban', s, 'trigger', amt); steps.push(skillStep('nhatban', s, 'effect', { what, n: g, g, color: GROUPS[g].color, gname: GROUPS[g].name, money: [[s, amt]] })); }
    }
  }
}
// H7 (S2-E): seat s passes Start with `salary` (after MC / Tết / Phượng, before Nhà Sưu Tầm's bonus). A salaryCut mark (Tiệt Lộ) on s is used up by this salary: the cut =
// share(salary, mark.rate, 10) goes to the seat that cast it. Returns null (no mark) or { by, amt }; amt 0 = nothing taken (the cut rounds to 0, or the caster is out of
// the game: OPEN POINT, the mark is used up anyway)
function salaryCut(s, salary) {
  if (invisNow(G, s)) return null; // Tàng Hình: the cut does not bite this turn and the mark is kept (moveBy tells it)
  const mark = SK.consumeMark(sk(G), s, 'salaryCut');
  if (!mark) return null;
  const by = mark.by, amt = Number.isInteger(by) && G.seats[by] && !G.pl[by].out ? SK.share(salary, mark.rate, 10) : 0;
  if (amt > 0) { G.pl[by].cash += amt; tele('tietlo', by, 'trigger', amt); }
  return { by, amt };
}
// par: 'even' / 'odd' dùng một thẻ Chẵn/Lẻ, tung lại đến khi tổng đúng chẵn hoặc lẻ
// tung theo lực (0..1, giữ nút ĐỔ): tổng điểm nghiêng về 2 + 10 × lực, vẫn còn may rủi
// (mỗi cặp xúc xắc nặng theo hình chuông quanh tổng mong muốn); không có lực thì tung ngẫu nhiên
function rollPair(power) {
  const W = pairWeights(power);
  if (!W) return [rand6(), rand6()];
  let r = RNG.random('dice') * W.tot;
  for (const [a, b, w] of W.pairs) if ((r -= w) <= 0) return [a, b];
  return [6, 6];
}
// one throw of the two dice of seat s: Ngộ Không's chance of a double on every throw; with an even / odd card it throws again until the total fits
function throwPair(s, par, power) {
  let d;
  for (let k = 0; k < 200; k++) {
    d = rollPair(power);
    if (d[0] !== d[1] && hasSkill(G, s, 'monkey') && RNG.random('dice') < MONKEY_DBL) d[1] = d[0];
    if (!par || ((d[0] + d[1]) % 2 === 0) === (par === 'even')) break;
  }
  return d;
}
// the five ways out of Côn Đảo (doubles, served time, Đại Xá, fee, card) all end here (H22 once placed the jailExit mark of Ngục Trung here; P5 retired it: Ngục Trung now reads the dice)
function leftJail(s) {
  G.pl[s].jail = 0;
}
// a move made with the dice (P5: no longer consumes a mark; kept as the one name of "a dice move")
function diceMove(s, n, steps) {
  moveBy(s, n, steps);
}
function doRoll(s, par, power) {
  if (!okTurn(s, ['roll', 'jail'])) return;
  const P = G.pl[s];
  if (par !== 'even' && par !== 'odd') par = null;
  if (par && !(P.hold.parity > 0)) return;
  // Điều Khiển (27): while the mark is armed the SERVER throws for the seat: a plain random pair, the power of the client is dropped (whatever it sent; an even / odd card still works)
  const ctrl = sk(G) ? SK.noteThrow(sk(G), s) : null;
  if (ctrl) power = undefined;
  const d = throwPair(s, par, power);
  if (par) P.hold.parity--;
  const dbl = d[0] === d[1], steps = [{ k: 'dice', s, d, dbl, par }];
  if (ctrl) { if (Number.isInteger(ctrl.by)) tele('dieukhien', ctrl.by, 'trigger', 0); steps.push(skillStep('dieukhien', s, 'effect', { what: 'server-roll', by: ctrl.by, left: ctrl.left })); }
  G.dice = d; P.rolls++;
  if (sk(G) && openDiceStep(s, power, steps)) return;
  resolveDice(s, steps);
}
// optional skills (S2-D, design §2.2): after the throw, a seat that can still use a dice skill (Thời Không 10, Thiên Cơ 11, Ngục Trung 4: on a double) gets the waiting step
// G.step = 'dice', G.roll = { d, par, power, jail, stage }; the throw is committed (the one { k: 'dice' } animation step of this roll) and the rules wait for
// { t: 'skill', ... } or { t: 'go' }. true = the step is open (the roll is committed). A seat played by the built-in computer alone is only stopped when its rules (botSkillPick) use a dice skill now; otherwise its roll resolves in this very commit, so the game is the one without skills (golden trace). A computer seat with a
// decide hook (Balance Lab personality) is stopped like a human
function openDiceStep(s, power, steps) {
  const P = G.pl[s], was = G.step, plain = seatAuto(s) && !decided(s);
  G.roll = { d: G.dice.slice(), par: steps[0].par, power: typeof power === 'number' && power >= 0 && power <= 1 ? power : null, jail: !!P.jail, stage: 1 };
  G.step = 'dice';
  // the built-in computer is only stopped when its simple rules (botSkillPick) want a dice skill for this very roll, otherwise it plays as without skills
  if (!(plain ? botSkillPick(G, s) : legalSkills(G, s).length)) { G.step = was; delete G.roll; return false; }
  commit({ type: 'turn', s, steps, won: false });
  return true;
}
// everything that follows the FINAL dice, in the order the roll always had: Ngộ Không's $50, then Côn Đảo (doubles leave it) or doubles / triple doubles, Tay Đua x2,
// Vũ Công reverse, the move. `k` = extra squares chosen with Ngục Trung. With the dice step open (G.roll) the squares are the dice total plus Thiên Cơ's change
// (G.roll.adj) plus k, and the step goes back to what it was at the throw
function resolveDice(s, steps, k) {
  const P = G.pl[s], d = G.dice, dbl = d[0] === d[1], R = G.roll;
  let total = d[0] + d[1];
  if (R) { total += (R.adj || 0) + (k || 0); G.step = R.jail ? 'jail' : 'roll'; delete G.roll; }
  // Ngộ Không: mỗi lần ra đôi nhận $50
  if (dbl && hasSkill(G, s, 'monkey')) { P.cash += MONKEY_PAY; steps.push({ k: 'bonus', s, amt: MONKEY_PAY }); }
  if (P.jail) {
    // tung đôi ra đảo vẫn được tung tiếp như tung đôi thường
    if (dbl) { leftJail(s); G.doubles++; G.again = true; steps.push({ k: 'free', s, how: 'dbl' }); diceMove(s, total, steps); }
    else { P.jail++; G.again = false; steps.push({ k: 'stay', s, left: 4 - P.jail }); G.step = 'roll'; }
  } else {
    if (dbl) G.doubles++;
    const triple = dbl && G.doubles >= 3 && !hasSkill(G, s, 'monkey');
    if (triple && !invisNow(G, s)) { steps.push({ k: 'triple', s }); toIsland(s, steps); }
    else {
      if (triple) invisNote(s, 'island', steps, { why: 'triple' }); // Tàng Hình: no Côn Đảo for a third double, the move (and the chain) goes on
      G.again = dbl;
      let n = total;
      if (P.rolls <= RACER_ROLLS && hasSkill(G, s, 'racer')) { n *= 2; steps.push({ k: 'boost', s, n }); }
      // Vũ Công: lần tung đầu tiên của ván 80% đi lùi
      if (hasSkill(G, s, 'dancer') && !P.danced) { P.danced = true; if (RNG.random('proc') < DANCER_CHANCE) { n = -n; steps.push({ k: 'reverse', s, n: -n }); } }
      diceMove(s, n, steps);
    }
  }
  finish(s, steps);
}
// { t: 'go' }: the seat at the dice step goes on with the dice as they are
function doGo(s) {
  if (!okTurn(s, ['dice']) || !G.roll) return;
  resolveDice(s, []);
}
// đi n bước; qua hoặc dừng ở Bắt Đầu thì nhận lương
// how: cách đi để hoạt hoạ (mặc định nhảy từng ô; 'bus' = ngồi xe chạy dọc đường)
// optional skills (S2-E): a step move (anything but how === 'fly', and not a zero move) first goes through the path scan (H6: a foe's Địa Võng trap may cut the move,
// Mãi Lộ tolls of the Landmarks passed before the cut); n, to and passGo below are then the CUT values. Salary: Tiệt Lộ splits it (H7, `move.salary` is the net amount)
function moveBy(s, n, steps, how) {
  const P = G.pl[s], from = P.pos;
  if (n !== 0 && how !== 'fly' && sk(G)) n = pathScan(s, from, n, steps);
  const to = ((from + n) % N + N) % N;
  // qua Bắt Đầu (kể cả Vũ Công đi lùi qua) thì nhận lương
  const passGo = n > 0 ? from + n >= N : n < 0 && from + n < 0;
  P.pos = to;
  let salary = 0, lapEnd = null, cut = null;
  const fire = passGo && phoenixOn(G, s); // xét trước khi cộng lương
  if (passGo) {
    P.laps++; if (sk(G)) lapEnd = SK.tickLap(sk(G), s, P.laps);
    salary = r10(SALARY * (hasSkill(G, s, 'mc') ? MC_MULT : 1) * (evOn(G, 'tet') ? 2 : 1) * (fire ? PHOENIX_MULT : 1));
    if (sk(G)) { cut = salaryCut(s, salary); if (cut) salary -= cut.amt; } // Tiệt Lộ: the mover keeps the net amount
    P.cash += salary;
  }
  const kept = passGo && invisNow(G, s) ? sk(G).pl[s].fx.find(f => f.id === 'salaryCut') : null; // Tàng Hình: a Chặn Lương mark waits (told after the move step)
  steps.push({ k: 'move', s, from, to, n, passGo, salary, fire, how, fly: how === 'fly', plane: how === 'fly' && hasSkill(G, s, 'pilot') });
  if (cut && cut.amt > 0) steps.push(skillStep('tietlo', s, 'effect', { by: cut.by, money: [[cut.by, cut.amt]] })); // the cut is its own step (Q14): the move step shows the net salary
  if (kept) invisNote(s, 'salaryCut', steps, { by: kept.by });
  if (lapEnd) skillLapSteps(s, lapEnd, steps); // optional skills: seal / traps / wards that end with this lap
  if (passGo && sk(G)) startGain(s, salary, steps); // P5: Thiên Hàng on the salary
  if (fire) steps.push({ k: 'phoenix', s, why: 'salary' });
  if (passGo && hasSkill(G, s, 'wizard') && RNG.random('proc') < WIZARD_CHANCE) for (let k = 0; k < WIZARD_HITS; k++) hex(s, steps);
  if (passGo && hasSkill(G, s, 'robin')) robin(s, steps);
  if (passGo && hasSkill(G, s, 'insurer')) premium(s, steps);
  // Nhà Sưu Tầm: qua Bắt Đầu nhận thêm tiền cho mỗi Biểu tượng
  if (passGo && hasSkill(G, s, 'collector')) { const amt = COLLECTOR_BONUS * landmarks(G, s); if (amt > 0) { P.cash += amt; steps.push({ k: 'collect', s, amt, n: amt / COLLECTOR_BONUS }); } }
  // Phi Công: cứ 2 lần qua Bắt Đầu (vòng chẵn) thì lượt sau được bay tới một điểm du lịch — mỗi vòng đều có vé thì quá mạnh
  if (passGo && hasSkill(G, s, 'pilot') && !P.fly && P.laps % PILOT_LAPS === 0) { P.fly = true; steps.push({ k: 'flyTicket', s }); }
  if (hasSkill(G, s, 'police') && n !== 0) police(s, from, n, steps);
  if (hasSkill(G, s, 'robber')) rob(s, steps);
  land(s, steps);
}
// Phi Công bay thẳng tới ô i (không đi qua Bắt Đầu nên không nhận lương)
function flyTo(s, i, steps) {
  const P = G.pl[s], from = P.pos;
  P.pos = i;
  steps.push({ k: 'move', s, from, to: i, n: 0, passGo: false, salary: 0, how: 'fly', fly: true, plane: true });
  land(s, steps);
}
// jump to square i (H8: Di Hình, Tâm Hữu Linh Tê): the token moves like a flight (no salary, moveBy is never called, so no path scan and no pass-Start or
// movement effect), then the square is resolved as a normal landing. The caller finishes the turn
function jumpTo(s, i, steps) {
  const P = G.pl[s], from = P.pos;
  P.pos = i;
  steps.push({ k: 'move', s, from, to: i, n: 0, passGo: false, salary: 0, how: 'fly', fly: true, plane: false });
  land(s, steps);
}
// Cảnh Sát: mỗi đối thủ đứng ở các ô vừa đi qua (kể cả ô dừng) có POLICE_CHANCE bị bắt ra Côn Đảo; không giới hạn số người
function police(s, from, n, steps) {
  const dir = n < 0 ? -1 : 1, passed = new Set();
  for (let k = 1; k <= Math.abs(n); k++) passed.add(((from + dir * k) % N + N) % N);
  const vs = active(G).filter(v => isFoe(G, s, v) && !G.pl[v].jail && passed.has(G.pl[v].pos));
  for (const v of vs) {
    if (RNG.random('proc') >= POLICE_CHANCE) continue;
    const V = G.pl[v];
    V.pos = ISLAND_POS; V.jail = 1; V.bus = false;
    steps.push({ k: 'arrest', s, v });
  }
}
// Kiến Trúc Sư vừa lên Biểu tượng ở ô i: đối thủ đứng trong vòng MAGNET_RANGE ô (hai phía, không tính người ở Côn Đảo)
// bị hút về ô đó và trả phí tham quan; không đủ tiền thì trả hết tiền mặt, không bị phá sản (họ đang không tới lượt)
function magnet(s, i, steps) {
  const near = v => { const d = Math.abs(G.pl[v].pos - i); return Math.min(d, N - d) <= MAGNET_RANGE; };
  const vs = active(G).filter(v => isFoe(G, s, v) && !G.pl[v].jail && near(v)).sort((a, b) => Math.abs(G.pl[a].pos - i) - Math.abs(G.pl[b].pos - i));
  for (const v of vs) {
    const V = G.pl[v], from = V.pos, hot = wardFor(G, i, v), due = rentFor(G, i, v), full = Math.min(V.cash, due), amt = zenBlocks(s, v, full, steps) ? 0 : full; // Bế Quan (O5: money only): the pull still moves the token, no money is taken (Q9, decided 2026-12-23)
    V.pos = i; V.bus = false; V.cash -= amt; G.pl[s].cash += amt;
    steps.push({ k: 'pull', s, v, i, from, amt });
    if (hot) { // ENG-4: the pulled foe stops on the hot square (it paid the raised rent above): the mark is used up, gain = the part of the money taken that the multiplier added
      SK.removeWard(sk(G), i); const g = amt > 0 && due > 0 ? Math.max(0, amt - r10(amt * rentWith(G, i, v, null) / due)) : 0;
      tele('cuucung', hot.owner, 'trigger', g); steps.push(skillStep('cuucung', hot.owner, 'effect', { what: 'hot', on: v, i, mult: 1 + REG.byId.cuucung.params.rentUp, gain: g, eased: [] }), skillStep('cuucung', hot.owner, 'end', { what: 'hot', i, why: 'used' }));
    }
    afterPay(v, s, amt, 'take', steps);
  }
}
// Nhà Báo vào đất đối thủ đang có lễ hội: hủy lễ hội trước khi tính phí, nhận nhuận bút từ ngân hàng
function scoop(s, i, steps) {
  const p = G.props[i];
  if (!hasSkill(G, s, 'journalist') || !p.fest || p.owner < 0 || !isFoe(G, s, p.owner)) return;
  p.fest = 0; G.pl[s].cash += SCOOP_PAY;
  steps.push({ k: 'scoop', s, i, o: p.owner, amt: SCOOP_PAY });
}
// Luật Sư: thẻ ép bán / đổi thành phố nhắm vào đất của o bị chặn, người dùng thẻ s bị phạt (tối đa số tiền đang có)
function lawyerBlock(s, o, i, steps) {
  if (!hasSkill(G, o, 'lawyer')) return false;
  let amt = Math.max(0, Math.min(LAWYER_FINE, G.pl[s].cash));
  if (zenBlocks(o, s, amt, steps)) amt = 0;
  G.pl[s].cash -= amt; G.pl[o].cash += amt;
  steps.push({ k: 'lawyer', s: o, i, by: s, amt });
  afterPay(s, o, amt, 'take', steps);
  return true;
}
// thuế s vừa nộp amt: Thu Ngân (đối thủ) lấy CASHIER_CUT, phần còn lại vào Quỹ Thuế; trả về bước hoạt hoạ (nếu có)
function taxIn(s, amt) {
  const c = active(G).find(o => isFoe(G, o, s) && hasSkill(G, o, 'cashier'));
  const cut = c === undefined ? 0 : r10(amt * CASHIER_CUT);
  if (cut > 0) G.pl[c].cash += cut;
  G.pot = (G.pot || 0) + amt - cut;
  return cut > 0 ? { k: 'taxCut', s: c, from: s, amt: cut } : null;
}
// Pháp Sư: gây dịch bệnh ở thành phố đối thủ đang thu phí cao nhất (ưu tiên ô chưa bị dịch), khiên vẫn chặn được
function hex(s, steps) {
  const all = pickOpts(s, 'plague'), fresh = all.filter(i => !effectOn(G, i, 'plague')), opts = fresh.length ? fresh : all;
  if (!opts.length) return;
  const i = opts.reduce((a, b) => (rentBase(G, b) > rentBase(G, a) ? b : a)), o = G.props[i].owner;
  if (shielded(o, i, steps)) return;
  G.props[i].plague = G.turnNo + 5 * active(G).length;
  steps.push({ k: 'plague', s, i, o, wiz: true });
}
// Kẻ Cướp: lấy 15% tiền mặt của từng đối thủ đang đứng ở ô vừa tới
function rob(s, steps) {
  for (const v of active(G)) {
    if (!isFoe(G, s, v) || G.pl[v].pos !== G.pl[s].pos) continue;
    const amt = r10(G.pl[v].cash * ROB_RATE);
    if (amt <= 0 || zenBlocks(s, v, amt, steps)) continue;
    G.pl[v].cash -= amt; G.pl[s].cash += amt;
    steps.push({ k: 'rob', s, v, amt });
    afterPay(v, s, amt, 'take', steps);
  }
}
// Người Bảo Hiểm qua Bắt Đầu: mỗi đối thủ đóng INSURE_PREMIUM (thiếu thì đóng hết tiền mặt đang có)
function premium(s, steps) {
  const from = [];
  for (const v of active(G)) {
    if (!isFoe(G, s, v)) continue;
    const amt = Math.min(INSURE_PREMIUM, G.pl[v].cash);
    if (amt <= 0 || zenBlocks(s, v, amt, steps)) continue;
    G.pl[v].cash -= amt; G.pl[s].cash += amt; from.push([v, amt]);
  }
  if (from.length) steps.push({ k: 'premium', s, from, amt: from.reduce((t, x) => t + x[1], 0) });
  for (const [v, amt] of from) afterPay(v, s, amt, 'take', steps);
}
// Hiệp Đạo: lấy 8% tiền mặt của đối thủ giàu nhất (theo tổng tài sản), chỉ khi họ giàu hơn mình
function robin(s, steps) {
  const v = active(G).filter(o => isFoe(G, s, o)).sort((a, b) => netWorth(G, b) - netWorth(G, a))[0];
  if (v === undefined || netWorth(G, v) <= netWorth(G, s)) return;
  const amt = r10(G.pl[v].cash * ROBIN_RATE);
  if (amt <= 0 || robinFizzles(s, v, amt, steps)) return;
  G.pl[v].cash -= amt; G.pl[s].cash += amt;
  steps.push({ k: 'rob', s, v, amt, robin: true });
  afterPay(v, s, amt, 'take', steps);
}
const moveTo = (s, to, steps, how) => moveBy(s, (to - G.pl[s].pos + N) % N, steps, how);
function setPick(s, kind, opts, optional, data) { G.step = 'pick'; G.pick = { kind, opts, optional: !!optional, data: data || null }; }
function land(s, steps) {
  const P = G.pl[s], i = P.pos, q = SQ[i], p = G.props[i];
  switch (q.t) {
    case 'city': {
      // dịch bệnh / mất điện: ai ghé vào (kể cả chủ) là hết; khách ghé lần này vẫn được hưởng phí giảm
      const sick = ['plague', 'blackout'].filter(k => effectOn(G, i, k));
      const cure = () => { if (!sick.length) return; p.plague = 0; p.blackout = 0; steps.push({ k: 'cure', s, i, o: p.owner, fx: sick }); };
      // không đủ tiền cho lựa chọn rẻ nhất thì báo rồi chuyển lượt luôn, khỏi hiện bảng toàn nút mờ
      if (p.owner < 0) {
        const need = levelCost(i, 1, G, s);
        if (P.cash < need) steps.push({ k: 'noCash', s, i, need, mode: 'buy' });
        else if (lockBlocks(s, i, 'buy', steps)) { /* Phong Tỏa: no offer */ }
        else { G.step = 'visit'; G.visit = { i, mode: 'buy' }; steps.push({ k: 'offer', s, i }); }
      } else if (p.owner === s) {
        cure();
        const can = p.lv < maxLevel(G, s, i), need = can ? levelCost(i, p.lv + 1, G, s) : 0;
        if (can && P.cash < need) { homePay(s, i, steps); if (P.cash < need) steps.push({ k: 'noCash', s, i, need, mode: 'upgrade' }); else { const up = !lockBlocks(s, i, 'upgrade', steps); if (up) { G.step = 'visit'; G.visit = { i, mode: 'upgrade' }; } steps.push({ k: 'home', s, i, can: up }); } }
        else { homePay(s, i, steps); const up = can && !lockBlocks(s, i, 'upgrade', steps); if (up) { G.step = 'visit'; G.visit = { i, mode: 'upgrade' }; } steps.push({ k: 'home', s, i, can: up }); }
      } else if (!isFoe(G, s, p.owner)) {
        // đất của đồng đội (Team Mode): không trả phí, không mua lại; dịch bệnh / mất điện vẫn hết khi có người ghé
        steps.push({ k: 'norent', s, i, o: p.owner, ally: true }); cure();
      } else if (invisNow(G, s)) {
        // Tàng Hình (ENG-3): a foe's city is a visit, nothing more: no rent (not even a ward's extra), no takeover offer, no Hacker takeover. A plague / blackout still ends with the visit
        scoop(s, i, steps);
        invisRent(s, i, steps);
        cure();
        if (takeoverOk(G, s, i)) invisNote(s, 'takeover', steps, { i, by: p.owner });
      } else {
        scoop(s, i, steps);
        // Hacker: 10% chiếm luôn thành phố, khỏi trả phí; khiên của chủ chặn được
        const o = p.owner;
        if (hasSkill(G, s, 'hacker') && canTakeover(G, s, i) && RNG.random('proc') < HACK_CHANCE && !lockBlocks(s, i, 'hack', steps) && !shielded(o, i, steps)) {
          p.owner = s; steps.push({ k: 'hack', s, i, o }); dropSquareEffects(G, i, steps); cure();
          if (p.lv < maxLevel(G, s, i)) { G.step = 'visit'; G.visit = { i, mode: 'upgrade' }; }
          break;
        }
        payRent(s, i, steps);
        const last = steps.filter(x => x.k !== 'skill').pop(), paid = last.k === 'pay' && last.why === 'rent'; // (skill steps of the payment hooks come after the pay step)
        cure();
        if (P.out) break; // vừa phá sản vì không trả nổi
        // Kẻ Báo Thù: trả phí xong, AVENGER_CHANCE đập một cấp nhà và đòi lại AVENGER_BACK phần phí (Biểu tượng không bị đập, khiên chặn được)
        if (G.step !== 'debt' && paid && hasSkill(G, s, 'avenger') && p.lv >= 2 && p.lv < 5 && RNG.random('proc') < AVENGER_CHANCE && !shielded(o, i, steps)) {
          p.lv--; steps.push({ k: 'destroy', s, i, o, lv: p.lv, rev: true });
          const back = Math.min(G.pl[o].cash, r10(last.amt * AVENGER_BACK));
          if (back > 0 && !zenBlocks(s, o, back, steps)) { G.pl[o].cash -= back; P.cash += back; steps.push({ k: 'pay', s: o, to: s, amt: back, why: 'revenge', i }); afterPay(o, s, back, 'take', steps); }
        }
        if (G.step !== 'debt' && canTakeover(G, s, i)) {
          const need = takeoverPrice(G, i, s);
          if (P.cash < need) steps.push({ k: 'noCash', s, i, need, mode: 'takeover' });
          else if (!lockBlocks(s, i, 'takeover', steps)) { G.step = 'visit'; G.visit = { i, mode: 'takeover' }; steps.push({ k: 'takeoverOffer', s, i }); }
        }
        // Dân Chơi: trả phí tham quan rồi mua lại / nâng cấp thành phố này xong: PARTIER_CHANCE bay tới Đại Nhạc Hội (partyJump)
        if (G.step !== 'debt' && paid && hasSkill(G, s, 'partier') && RNG.random('proc') < PARTIER_CHANCE) G.party = s;
      }
      break;
    }
    case 'tour':
      if (p.owner < 0) {
        const need = tourPrice(G, s, i);
        if (P.cash < need) steps.push({ k: 'noCash', s, i, need, mode: 'tour' });
        else if (lockBlocks(s, i, 'tour', steps)) { /* Phong Tỏa: no offer */ }
        else { G.step = 'visit'; G.visit = { i, mode: 'tour' }; steps.push({ k: 'offer', s, i }); }
      }
      else {
        if (p.owner !== s) { if (isFoe(G, s, p.owner)) { scoop(s, i, steps); if (invisNow(G, s)) invisRent(s, i, steps); else payRent(s, i, steps); } else steps.push({ k: 'norent', s, i, o: p.owner, ally: true }); }
        else { homePay(s, i, steps); steps.push({ k: 'home', s, i, can: false }); }
        // có người ghé (kể cả chủ) thì phí lần sau tăng; người trả phí phá sản thì đất vẫn của chủ nên vẫn tính
        if (p.owner >= 0 && !(p.owner !== s && invisNow(G, s))) { p.visits = (p.visits || 0) + 1; steps.push({ k: 'tourUp', s, i, v: p.visits, amt: rentBase(G, i) }); }
      }
      break;
    case 'chance': if (invisNow(G, s)) invisNote(s, 'card', steps, { why: 'square' }); else drawCard(s, steps); break; // Tàng Hình: no draw at all (no card leaves the deck, no random number, the Gián Điệp does not flip two)
    case 'tax': { const ev = evOn(G, 'taxfree'), amt = hasSkill(G, s, 'detective') || ev ? 0 : r10(netWorth(G, s) * TAX_RATE * (evOn(G, 'audit') ? 2 : 1)); if (amt > 0 && invisNow(G, s)) invisNote(s, 'tax', steps, { amt }); else if (amt > 0) charge(s, -1, amt, 'tax', steps); else steps.push({ k: 'taxFree', s, ev }); break; }
    case 'casino': if (P.cash >= CASINO_BET) { G.step = 'casino'; steps.push({ k: 'casinoOffer', s }); } else steps.push({ k: 'casinoSkip', s }); break;
    case 'island': if (invisNow(G, s)) invisNote(s, 'island', steps, { why: 'square' }); else toIsland(s, steps); break; // Tàng Hình: the island square is only a square
    case 'festival': {
      const opts = pickOpts(s, 'festival');
      if (opts.length && P.cash >= festFee(s)) { setPick(s, 'festival', opts, true); steps.push({ k: 'festOffer', s }); }
      else steps.push({ k: 'festNone', s, why: opts.length ? 'cash' : 'none' });
      break;
    }
    case 'bus': {
      P.bus = true;
      // đổ đôi vào Bến Xe (đang được tung tiếp): đi xe ngay trong lượt này thay cho lần tung thêm;
      // không đi thì bỏ vé và vẫn được tung tiếp. Không đủ tiền vé thì giữ vé cho lượt sau như thường
      if (G.again && P.cash >= busFee(s)) { steps.push({ k: 'busStop', s, now: true }); setPick(s, 'bus', pickOpts(s, 'bus'), true); }
      else { G.again = false; steps.push({ k: 'busStop', s }); }
      break;
    }
    case 'start': {
      if (P.laps < 1) break;
      const opts = CITIES.filter(j => G.props[j].owner === s && G.props[j].lv < maxLevel(G, s, j) && P.cash >= levelCost(j, G.props[j].lv + 1, G, s));
      if (opts.length && !lockBlocks(s, i, 'start', steps)) { setPick(s, 'upgrade', opts, true); steps.push({ k: 'startUp', s }); }
      break;
    }
  }
}
// Tàng Hình: the invisible seat s stands on a foe's property i and pays nothing. `norent` step (the page's "free visit") + the effect step with the rent that would have been charged
// (rentFor: tickets, discounts and a ward counted as they would have been; nothing is used up, no ticket, no Tẩu Hỏa mark, no ward). A zero rent says nothing more
function invisRent(s, i, steps) {
  const o = G.props[i].owner, ward = wardFor(G, i, s), amt = rentFor(G, i, s);
  steps.push({ k: 'norent', s, i, o, invisible: true });
  if (amt > 0) invisNote(s, 'rent', steps, ward ? { i, by: o, amt, ward: true } : { i, by: o, amt });
  const up = sk(G).pl[s].fx.find(f => f.id === 'rentUp');
  if (up && amt > 0) invisNote(s, 'rentUp', steps, { by: up.by });
}
// Chủ Đất về ô của mình: LANDLORD_CHANCE được ngân hàng trả bằng giá vốn của ô đó (số tiền đã đầu tư: giá đất + các cấp nhà đã xây)
function homePay(s, i, steps) {
  if (!hasSkill(G, s, 'landlord') || RNG.random('proc') >= LANDLORD_CHANCE) return;
  const amt = invested(G, i);
  if (amt > 0) { G.pl[s].cash += amt; steps.push({ k: 'homePay', s, i, amt }); }
}
// trả phí tham quan ở ô i; dùng vé miễn phí / phiếu giảm giá nếu có
function payRent(s, i, steps) {
  const S = sk(G), o = G.props[i].owner, H = G.pl[s].hold, hot = wardFor(G, i, s), P = G.pl[s];
  const rent0 = rentFor(G, i, s);
  // Sốt Đất: ANY stop of a foe on the marked square uses the mark up (also when the rent ends up 0 or is saved: gain 0); the effect step comes before the pay step.
  // gain = what the mark made the payer pay more than the same payment without it (full-strength discounts, same draws); eased = what worked at reduced strength
  const hotUse = (gain, eased) => { if (!hot) return; SK.removeWard(S, i); tele('cuucung', hot.owner, 'trigger', gain); steps.push(skillStep('cuucung', hot.owner, 'effect', { what: 'hot', on: s, i, mult: 1 + REG.byId.cuucung.params.rentUp, gain, eased }), skillStep('cuucung', hot.owner, 'end', { what: 'hot', i, why: 'used' })); };
  if (rent0 <= 0) { hotUse(0, []); steps.push({ k: 'norent', s, i, o }); return; }
  const keep = hot ? hotKeep() : 1;
  // Lãng Tử: 25% được miễn phí tham quan (the random number is drawn anyway, same stream order); on a hot square it only cuts the raised rent by `keep` (the rest of the pipeline then runs)
  const charmed = hasSkill(G, s, 'charmer') && RNG.random('proc') < CHARM_CHANCE;
  if (charmed && keep >= 1) { hotUse(0, []); steps.push({ k: 'charmFree', s, i, o, amt: rent0 }); return; }
  // Thần Bài: 25% khách phải trả gấp đôi
  const gam = hasSkill(G, o, 'gambler') && RNG.random('proc') < GAMBLER_CHANCE;
  const phx = phoenixOn(G, o); // Phượng Hoàng đang ở nhóm nghèo nhất bàn: khách trả phí ×PHOENIX_MULT
  // Tẩu Hỏa (S2-F, Q11): the rentUp mark of the payer multiplies the rent after Phượng Hoàng and before the tickets; it is used up only when the rent is charged below
  const up = S && S.pl[s].fx.find(f => f.id === 'rentUp') || null;
  // the whole price from a rent `r0`, with the payer's relief at strength k: Thần Bài, Phượng Hoàng, Tẩu Hỏa, Lãng Tử (hot only), then the ticket (free, else half) on the multiplied amount
  // (vé miễn phí xét trên phí đã nhân: tránh giữ vé rồi vẫn phải trả phí nhân lên tới mức thiếu tiền)
  const price = (r0, k, ch) => {
    let a = r0, was = r0, extra = 0, ticket = null;
    if (gam) a *= 2;
    if (phx) a = r10(a * PHOENIX_MULT);
    if (up && a > 0) { was = a; a = r10(a * up.x); extra = a - was; }
    if (ch) a = r10(a * (1 - k));
    const pre = a;
    if (!ch || k < 1) { // a full Lãng Tử (k 1, not hot) never gets here; without it a ticket may work
      if (H.free > 0 && (a >= 100 || a > P.cash)) { a = r10(a * (1 - k)); ticket = 'free'; }
      else if (H.half > 0 && a >= 100) { a = r10(a * (1 - 0.5 * k)); ticket = 'half'; }
    }
    return { a, pre, extra, ticket };
  };
  const real = price(rent0, keep, charmed);
  // without the mark: no surcharge, full-strength discounts and tickets (a Lãng Tử draw is a free rent)
  const cf = hot ? (charmed ? { a: 0 } : price(rentWith(G, i, s, null), 1, false)) : null;
  const gain = hot ? Math.max(0, real.a - cf.a) : 0;
  const eased = hot && keep < 1 ? [...(hasSkill(G, s, 'fairy') ? ['fairy'] : []), ...(SQ[i].t === 'tour' && hasSkill(G, s, 'tourist') ? ['tourist'] : []), ...(charmed ? ['charm'] : []), ...(real.ticket ? [real.ticket] : [])] : [];
  let amt = real.a;
  if (gam) steps.push({ k: 'rentX2', s: o, i, payer: s });
  if (phx) steps.push({ k: 'phoenix', s: o, i, payer: s, why: 'rent' });
  if (real.ticket === 'free') {
    H.free--; steps.push(Object.assign({ k: 'useFree', s, i, o, amt: real.pre }, amt > 0 ? { paid: amt } : {}));
    if (amt <= 0) { hotUse(gain, eased); return; }
  } else if (real.ticket === 'half') { H.half--; steps.push({ k: 'useHalf', s, i }); }
  hotUse(gain, eased);
  if (up) {
    SK.consumeMark(S, s, 'rentUp');
    if (Number.isInteger(up.by) && G.seats[up.by]) { tele('tauhoa', up.by, 'trigger', real.extra); steps.push(skillStep('tauhoa', up.by, 'effect', { what: 'rentUp', on: s, i })); }
  }
  charge(s, o, amt, 'rent', steps, i);
}
// H17 / H20 (S2-G, design §2.6, team-skills §6.8): seat s cannot pay `amt` (a forced payment in charge(), or a loan due in loanDue()). Fixed order of the `debt` hook
// (SK.hookOrder), each skill at most once per debt: 1 Đồng Sinh Cộng Tử: the teammate (still in the game, unsealed, use left) pays up to capV0 x V0 (r10) and the seat receives passRate of it (lossy, SK.aidAmounts: at most the
// shortfall, the helper pays the least that gives it, within its own cash); a transfer of 0 spends nothing; ENG-6: when no teammate aid happened and s itself holds the skill, the richest teammate pays the same way (step `dir: 'back'`, s spends its own use); if s can pay now the debt is over and nothing else fires. 2 Hoán Cốt Đoạt Thai (s itself, unsealed, use left): the
// use is spent on this debt even if nothing is sold afterwards (O11) and s carries the fullSale mark until clearFullSale. Skill money fires no payment hook (anti-loop)
function debtAid(s, amt, steps) {
  const S = sk(G), P = G.pl[s];
  if (!S || P.out) return;
  for (const id of SK.hookOrder(REG, 'debt')) {
    if (P.cash >= amt) return;
    if (id === 'dongsinh') {
      const m = mateOf(G, s);
      if (m === null) continue;
      const dp = REG.byId.dongsinh.params, cap = SK.share(S.v0, dp.capV0, 10), { pay, recv } = SK.aidAmounts(cap, dp.passRate, amt - P.cash, G.pl[m].cash, 10);
      if (!SK.canUse(S, REG, m, 'dongsinh')) { if (recv > 0) lockedNote(G, 'dongsinh', m, steps, { on: s }); }
      else if (recv > 0 && SK.spend(S, REG, m, 'dongsinh')) {
        G.pl[m].cash -= pay; P.cash += recv; tele('dongsinh', m, 'trigger', recv);
        steps.push(skillStep('dongsinh', m, 'effect', { what: 'aid', on: s, money: [[m, -pay], [s, recv]] }));
        continue;
      }
      // ENG-6, the other way: s holds the skill and is short itself; the richest teammate still in the game (ties: lowest seat; his own skills, a freeze, a seal do not matter) pays the same way
      // and s spends its own use. One aid per debt: only reached when the teammate's aid above did not happen
      if (!S.pl[s].ids.includes('dongsinh')) continue;
      const b = mates(G, s).reduce((a, o) => (a === null || G.pl[o].cash > G.pl[a].cash ? o : a), null), back = SK.aidAmounts(cap, dp.passRate, amt - P.cash, G.pl[b].cash, 10);
      if (!SK.canUse(S, REG, s, 'dongsinh')) { if (back.recv > 0) lockedNote(G, 'dongsinh', s, steps, { on: b }); continue; }
      if (!(back.recv > 0) || !SK.spend(S, REG, s, 'dongsinh')) continue;
      G.pl[b].cash -= back.pay; P.cash += back.recv; tele('dongsinh', s, 'trigger', back.recv);
      steps.push(skillStep('dongsinh', s, 'effect', { what: 'aid', dir: 'back', on: b, money: [[b, -back.pay], [s, back.recv]] }));
    } else if (id === 'hoancot') {
      if (lockedNote(G, 'hoancot', s, steps)) continue;
      if (!SK.canUse(S, REG, s, 'hoancot') || !SK.spend(S, REG, s, 'hoancot')) continue;
      SK.addMark(S, s, { id: 'fullSale', extra: 0 });
      steps.push(skillStep('hoancot', s, 'effect', { what: 'fullSale' }));
    }
  }
}
// the deferral state ended without the debt being paid (the holder went bankrupt, or the creditor of the pending debt left the game): the mark goes, one `expired` step. A loan / mortgage the holder had
// is settled by liquidate itself (its interest pause goes with the object)
function dropDeferred(s, why, steps) {
  const m = deferOf(G, s);
  if (!m) return;
  SK.removeMarks(sk(G), s, 'deferred');
  steps.push(skillStep('hoanno', s, 'effect', { what: 'expired', why, amt: m.amt, creditor: m.to }));
}
// ENG-5c: the interest pause of every loan / mortgage of s ends (the grace is over): the rate goes on from where it stopped (`skew` grows by the rounds that passed). One `resume` step
function endHold(s, why, steps) {
  const dd = interestDebts(G, s).filter(x => x.pause);
  if (!dd.length) return;
  for (const x of dd) { x.skew = (x.skew || 0) + Math.max(0, G.round - x.pause.at); delete x.pause; }
  steps.push(skillStep('hoanno', s, 'effect', { what: 'resume', why, loan: dd.some(x => x === G.pl[s].loan), mort: dd.filter(x => x !== G.pl[s].loan).length }));
}
// ENG-5c: after every commit, a deferral state with nothing left in it (the fixed debt is paid and no loan / mortgage is under an interest pause) disappears at once: no leftover timer, one `clear` step
function tidyDefer(steps) {
  const S = sk(G);
  if (!S || !Array.isArray(steps)) return;
  for (const v of SEATS) {
    const m = G.seats[v] && S.pl[v] && deferOf(G, v);
    if (m && !(m.amt > 0) && !interestDebts(G, v).some(x => x.pause)) { const told = steps.some(x => x.k === 'skill' && x.id === 'hoanno' && x.s === v && ['paid', 'resume', 'expired', 'due'].includes(x.what)); SK.removeMarks(S, v, 'deferred'); if (!told) steps.push(skillStep('hoanno', v, 'effect', { what: 'clear', why: 'repaid' })); }
  }
}
// a property of s was sold to the bank for `v` (manual sale, automatic sale, rescue sale): add the extra Hoán Cốt paid over the 50 % to the mark (metric value)
function noteSale(s, i, v) {
  const S = sk(G), m = S && S.pl[s] && S.pl[s].fx.find(f => f.id === 'fullSale');
  if (m) m.extra += v - invested(G, i) * SELL_RATE;
}
// H19 (S2-G): the debt of s is over (paid, rescued by Người Bảo Hiểm, loan settled, bankrupt): the fullSale mark goes, the metric records the extra money it brought (one
// 'trigger' per debt), and one `end` step is pushed, only when a mark was there
function clearFullSale(s, why, steps) {
  const S = sk(G), m = S && S.pl[s] && S.pl[s].fx.find(f => f.id === 'fullSale');
  if (!m) return;
  SK.removeMarks(S, s, 'fullSale');
  tele('hoancot', s, 'trigger', m.extra);
  if (steps) steps.push(skillStep('hoancot', s, 'end', { what: 'fullSale', why }));
}
// s trả amt cho to (-1 ngân hàng); thiếu thì vào bước nợ
function charge(s, to, amt, why, steps, i, due) {
  const P = G.pl[s];
  if (P.cash < amt && sk(G)) debtAid(s, amt, steps); // H17: Đồng Sinh, then Hoán Cốt (only while still short), both before the debt step
  if (P.cash >= amt) {
    P.cash -= amt;
    const cut = to < 0 && why === 'tax' ? taxIn(s, amt) : null;
    if (to >= 0) G.pl[to].cash += amt;
    steps.push({ k: 'pay', s, to, amt, why, i }); if (cut) steps.push(cut);
    afterPay(s, to, amt, why, steps);
    return;
  }
  steps.push({ k: 'debt', s, to, amt, why, i });
  // bán hết đất (và vay ngân hàng nếu được) cũng không đủ thì phá sản ngay, không bắt bán từng ô
  if (liquid(G, s) + (canBorrow(G, s) ? LOAN_PKGS[LOAN_PKGS.length - 1] : 0) < amt) { liquidate(s, to >= 0 ? to : -1, steps, amt, why, i); return; }
  G.step = 'debt'; G.debt = { to, amt, why, i };
  if (due) G.debt.nd = true; // a deferred debt that fell due: Hoãn Nợ cannot defer it again (ENG-5c)
}
// phá sản: bán từng ô đất cho ngân hàng (nửa vốn, mỗi ô một bước để hoạt hoạ lần lượt),
// tiền thu được cùng tiền mặt trả cho chủ nợ (nợ ngân hàng thì mất), người chơi rời ván
function liquidate(s, to, steps, amt, why, i) {
  const P = G.pl[s];
  if (hasSkill(G, s, 'insurer') && !P.insured && amt > 0) { insure(s, to, steps, amt, why, i); return; }
  dropSeatEffects(G, s, steps); // Q4: a bankrupt seat's traps and wards go before its properties are reset (why 'bankrupt', not 'owner')
  if (sk(G)) dropDeferred(s, 'bankrupt', steps); // ENG-5: its pending Hoãn Nợ debt is gone with it (the creditor of that debt gets nothing)
  mortSettle(s, steps);
  P.loan = null; // phá sản thì ngân hàng mất khoản cho vay
  let sold = 0, n = 0;
  for (const i of PROPS) {
    if (G.props[i].owner !== s) continue;
    const amt = sellValue(G, i);
    steps.push({ k: 'sell', s, i, amt, auto: true, was: { ...G.props[i] } });
    noteSale(s, i, amt);
    P.cash += amt; sold += amt; n++; resetProp(i, steps);
  }
  const cash = P.cash, paid = to >= 0 ? cash : 0;
  if (to >= 0) G.pl[to].cash += paid;
  P.cash = 0; P.hold = freshHold(); P.out = true; G.debt = null; G.visit = null; G.pick = null; G.again = false; G.step = 'roll';
  steps.push({ k: 'bankrupt', s, to, was: [], n, cash, sold, paid });
  clearFullSale(s, 'bankrupt', steps);
  const act = active(G);
  if (G.mode === 'team') {
    // Team Mode: the last team with a member still in the game wins (winner = its richest member still playing)
    const left = new Set(act.map(v => teamOf(G, v)));
    if (left.size <= 1 && act.length) { const w = act.reduce((a, b) => (netWorth(G, b) > netWorth(G, a) ? b : a)); G.phase = 'over'; G.winner = w; G.winTeam = teamOf(G, w); G.winHow = 'last'; G.turn = w; G.step = 'end'; steps.push({ k: 'won', s: w, how: 'last', team: G.winTeam }); }
  } else if (act.length <= 1) { G.phase = 'over'; G.winner = act[0] ?? s; G.winHow = 'last'; G.turn = G.winner; G.step = 'end'; steps.push({ k: 'won', s: G.winner, how: 'last' }); }
}
// Người Bảo Hiểm phá sản lần đầu: ngân hàng mua lại mọi ô đất trừ ô rẻ nhất, tiền mặt trả nợ trước,
// bảo hiểm trả nốt phần còn thiếu cho chủ nợ, rồi tặng INSURE_CASH để chơi tiếp
function insure(s, to, steps, amt, why, at) {
  const P = G.pl[s];
  P.insured = true;
  mortSettle(s, steps);
  const mine = PROPS.filter(i => G.props[i].owner === s);
  const keep = mine.length ? mine.reduce((a, b) => (invested(G, b) < invested(G, a) ? b : a)) : -1;
  for (const i of mine) {
    if (i === keep) continue;
    const v = sellValue(G, i);
    steps.push({ k: 'sell', s, i, amt: v, auto: true, was: { ...G.props[i] } });
    noteSale(s, i, v);
    P.cash += v; resetProp(i, steps);
  }
  const own = Math.min(P.cash, amt), cover = amt - own;
  P.cash -= own;
  if (to >= 0) G.pl[to].cash += amt; else if (why === 'tax') G.pot = (G.pot || 0) + amt;
  if (own > 0) steps.push({ k: 'pay', s, to, amt: own, why, i: at });
  P.cash += INSURE_CASH;
  G.debt = null; G.visit = null; G.pick = null; G.again = false; G.step = 'roll';
  steps.push({ k: 'insure', s, to, cover, gift: INSURE_CASH, keep, tax: to < 0 && why === 'tax' });
  clearFullSale(s, 'rescue', steps);
}
// s rời ván / được bảo hiểm cứu: ngân hàng thu lại các Biểu tượng s đang thế chấp
function mortSettle(s, steps) {
  for (const i of CITIES) if (G.props[i].mort && G.props[i].owner === s) foreclose(i, steps);
}
// siết nợ: ngân hàng thu lại Biểu tượng, thành đất trống
function foreclose(i, steps) {
  const o = G.props[i].owner;
  steps.push({ k: 'foreclose', s: o, i }); resetProp(i, steps);
}
function toIsland(s, steps) { const P = G.pl[s]; P.pos = ISLAND_POS; P.jail = 1; G.again = false; steps.push({ k: 'island', s }); }
const pickOpts = (s, kind) => pickOptsOf(G, s, kind);
function nextCard() {
  if (G.deck.length !== CARDS.length) { G.deck = shuffled(CARDS.length, 'deck'); G.deckPos = 0; } // ván lưu từ bản ít thẻ hơn
  const c = G.deck[G.deckPos];
  G.deckPos = (G.deckPos + 1) % CARDS.length;
  return c;
}
function drawCard(s, steps) {
  // Gián Điệp: lật 2 thẻ, chọn 1 (bước 'spy'), thẻ còn lại bỏ đi
  if (hasSkill(G, s, 'spy')) { G.step = 'spy'; G.spy = [nextCard(), nextCard()]; steps.push({ k: 'spyDraw', s }); return; }
  applyCard(s, nextCard(), steps);
}
function applyCard(s, c, steps) {
  const P = G.pl[s];
  steps.push({ k: 'card', s, c });
  const a = CARDS[c].a;
  if (a.hold) {
    // thẻ Chẵn/Lẻ giữ tối đa 3, đã đủ thì thẻ rút được bỏ đi
    const full = a.hold === 'parity' && (P.hold.parity || 0) >= PARITY_MAX;
    if (!full) P.hold[a.hold] = (P.hold[a.hold] || 0) + 1;
    steps.push({ k: 'hold', s, h: a.hold, full });
  }
  else if (a.go) {
    if (a.go === 'island') { toIsland(s, steps); return; }
    const target = a.go === 'tax' ? TAX_POS : a.go === 'festival' ? FEST_POS : a.go === 'bus' ? BUS_POS : a.go === 'start' ? START_POS : festCity(G);
    if (target < 0) steps.push({ k: 'nothing', s }); else moveTo(s, target, steps);
  }
  else if (a.pot) {
    // thẻ Quỹ Thuế: nhận toàn bộ tiền thuế đã dồn lại
    const pot = G.pot || 0;
    if (pot > 0) { P.cash += pot; G.pot = 0; steps.push({ k: 'pot', s, amt: pot }); cardGain(s, pot, steps, 'pot'); } else steps.push({ k: 'nothing', s });
  }
  else if (a.pick) { const opts = pickOpts(s, a.pick); if (opts.length) setPick(s, a.pick, opts, a.pick === 'swapMine' || a.pick === 'flyAny'); else steps.push({ k: 'nothing', s }); }
  else if (a.fn) cardFn(s, a.fn, steps);
}
// thẻ Sinh nhật / Bao cả bàn
function cardFn(s, fn, steps) {
  const P = G.pl[s], others = active(G).filter(o => o !== s);
  switch (fn) {
    case 'bday': {
      // ai không đủ tiền thì tặng hết số đang có
      steps.push({ k: 'bday', s });
      let got = 0, sum = 0;
      for (const o of others) {
        const amt = Math.min(BDAY_GIFT, Math.max(0, G.pl[o].cash));
        if (amt > 0 && !zenBlocks(s, o, amt, steps)) { G.pl[o].cash -= amt; P.cash += amt; got++; sum += amt; steps.push({ k: 'gift', s: o, to: s, amt, quick: true }); afterPay(o, s, amt, 'card', steps); }
      }
      if (!got) steps.push({ k: 'nothing', s });
      else cardGain(s, sum, steps, 'bday');
      break;
    }
    case 'treat': {
      // không đủ tiền mời mỗi người TREAT_PAY thì chia đều số đang có (làm tròn chục), không rơi vào nợ
      steps.push({ k: 'treat', s });
      const per = others.length ? Math.min(TREAT_PAY, Math.floor(Math.max(0, P.cash) / others.length / 10) * 10) : 0;
      if (per <= 0) { steps.push({ k: 'nothing', s }); break; }
      for (const o of others) { P.cash -= per; G.pl[o].cash += per; steps.push({ k: 'gift', s, to: o, amt: per, quick: true }); }
      afterPay(s, -1, per * others.length, 'card', steps); // one aggregated payment per card (design H14)
      break;
    }
  }
}
// khiên chặn thẻ xấu nhắm vào thành phố của o
function shielded(o, i, steps) {
  if (G.pl[o].hold.shield > 0) { G.pl[o].hold.shield--; steps.push({ k: 'shield', s: o, i }); return true; }
  return false;
}
function resetProp(i, steps) {
  const p = G.props[i];
  p.owner = -1; delete p.mort;
  dropSquareEffects(G, i, steps); // Q4: the trap / ward of the square dissolve with its owner (never revived by a buy-back)
  p.fest = 0; p.visits = 0;
  if (G.lift === i) G.lift = -1;
  if (SQ[i].t === 'city') { p.lv = 0; p.plague = 0; p.blackout = 0; }
}
// sau mỗi thay đổi: ai đạt độc quyền thì thắng ngay, không thì chốt bước tiếp theo
function finish(s, steps) {
  if (G.phase === 'play') ownershipScan(steps); // H16: before every monopoly check of this call
  if (G.phase === 'play' && !checkMonopoly(steps)) { partyJump(steps); if (G.phase === 'play' && !checkMonopoly(steps)) settle(steps); }
  commit({ type: 'turn', s, steps, won: G.phase === 'over' });
}
// Dân Chơi đang chờ bay: đã mua lại / nâng cấp thành phố vừa trả phí (partyGo) và xong việc ở ô thì bay tới Đại Nhạc Hội;
// bỏ qua không mua / không nâng cấp thì thôi
function partyJump(steps) {
  const s = G.party;
  if (s === undefined || s === null) return;
  if (s !== G.turn || G.pl[s].out || G.phase !== 'play') { G.party = null; G.partyGo = false; return; }
  if (G.step !== 'roll') return; // còn đang mua / nâng cấp / trả nợ
  const go = G.partyGo;
  G.party = null; G.partyGo = false;
  if (!go) return;
  steps.push({ k: 'festJump', s });
  moveTo(s, FEST_POS, steps, 'fly');
}
function checkMonopoly(steps) {
  const order = [G.turn, ...active(G).filter(o => o !== G.turn)];
  for (const s of order) {
    if (!G.seats[s] || G.pl[s].out) continue;
    const how = monopolyWin(G, s);
    // Team Mode: monopoly counts per player (teammates' properties are not pooled); the player's team wins
    if (how) { G.phase = 'over'; G.winner = s; G.winHow = how; G.turn = s; G.step = 'end'; if (G.mode === 'team') G.winTeam = teamOf(G, s); steps.push({ k: 'won', s, how, ...(G.mode === 'team' ? { team: G.winTeam } : {}) }); return true; }
  }
  return false;
}
// không còn gì để làm thì tung tiếp (nếu vừa ra đôi) hoặc chuyển lượt luôn
function settle(steps) {
  if (G.phase !== 'play' || ['visit', 'pick', 'casino', 'debt', 'spy', 'dice'].includes(G.step)) return;
  if (G.resume !== undefined) { // ENG-5: the debt of a due Hoãn Nợ debt was settled at the start of the turn: the turn goes on where it was
    const t = G.resume; delete G.resume;
    if (t === G.turn && !G.pl[t].out) { enterTurn(t, steps); return; }
  }
  if (G.again) G.step = 'roll';
  else nextTurn(steps);
}
function doPick(s, i) {
  if (!okTurn(s, ['pick']) || !G.pick || !G.pick.opts.includes(i)) return;
  const pk = G.pick, P = G.pl[s], steps = [];
  switch (pk.kind) {
    case 'bus': {
      const fee = busFee(s);
      if (P.cash < fee) return;
      P.bus = false; P.cash -= fee; G.pick = null; G.step = 'roll'; G.again = false;
      steps.push({ k: 'busGo', s, i, fee });
      moveTo(s, i, steps, 'bus');
      break;
    }
    case 'fly': {
      P.fly = false; G.pick = null; G.step = 'roll'; G.again = false;
      steps.push({ k: 'flyGo', s, i });
      flyTo(s, i, steps);
      break;
    }
    case 'flyAny': {
      G.pick = null; G.step = 'roll';
      steps.push({ k: 'pickCity', s, i });
      flyTo(s, i, steps);
      break;
    }
    case 'upgradeFree': {
      const p = G.props[i];
      G.pick = null; G.step = 'roll';
      p.lv++;
      steps.push({ k: 'build', s, i, from: p.lv - 1, to: p.lv, cost: 0, free: true, card: true });
      if (p.lv === 5 && hasSkill(G, s, 'architect')) magnet(s, i, steps);
      break;
    }
    case 'festival': case 'festivalFree': {
      const fee = pk.kind === 'festival' ? festFee(s) : 0;
      if (P.cash < fee) return;
      // lễ hội chuyển sang thành phố mới: nơi cũ bị lấy lại, phí trở về mức thường
      const prev = PROPS.filter(j => j !== i && G.props[j].fest);
      for (const j of prev) G.props[j].fest = 0;
      P.cash -= fee; G.props[i].fest = (G.props[i].fest || 0) + 1; G.pick = null; G.step = 'roll';
      steps.push({ k: 'festival', s, i, fee, mult: festMult(G, i), prev });
      // Nhà Báo (đối thủ) đưa tin lễ hội, ngân hàng trả nhuận bút
      for (const j of active(G)) if (isFoe(G, j, s) && hasSkill(G, j, 'journalist')) { G.pl[j].cash += NEWS_PAY; steps.push({ k: 'news', s: j, i, by: s, amt: NEWS_PAY }); }
      break;
    }
    case 'upgrade': G.pick = null; G.step = 'visit'; G.visit = { i, mode: 'upgrade' }; steps.push({ k: 'pickCity', s, i }); break;
    case 'swapMine': {
      const opts = pickOpts(s, 'swapTheirs');
      G.pick = null; G.step = 'roll';
      if (!opts.length) { steps.push({ k: 'nothing', s }); break; }
      setPick(s, 'swapTheirs', opts, true, { mine: i });
      steps.push({ k: 'pickCity', s, i });
      break;
    }
    case 'swapTheirs': {
      const mine = pk.data.mine, o = G.props[i].owner;
      G.pick = null; G.step = 'roll';
      if (G.props[mine].owner !== s || lawyerBlock(s, o, i, steps) || shielded(o, i, steps)) break;
      G.props[mine].owner = o; G.props[i].owner = s;
      steps.push({ k: 'swap', s, mine, theirs: i, o });
      dropSquareEffects(G, mine, steps); dropSquareEffects(G, i, steps);
      break;
    }
    case 'forceSell': {
      const o = G.props[i].owner;
      G.pick = null; G.step = 'roll';
      if (lawyerBlock(s, o, i, steps) || shielded(o, i, steps)) break;
      const amt = sellValue(G, i);
      G.pl[o].cash += amt; steps.push({ k: 'forceSell', s, i, o, amt }); resetProp(i, steps);
      break;
    }
    case 'destroy': {
      const o = G.props[i].owner;
      G.pick = null; G.step = 'roll';
      if (lawyerBlock(s, o, i, steps) || shielded(o, i, steps)) break;
      G.props[i].lv--;
      steps.push({ k: 'destroy', s, i, o, lv: G.props[i].lv });
      break;
    }
    case 'plague': case 'blackout': {
      const o = G.props[i].owner;
      G.pick = null; G.step = 'roll';
      if (lawyerBlock(s, o, i, steps) || shielded(o, i, steps)) break;
      G.props[i][pk.kind] = G.turnNo + 5 * active(G).length;
      steps.push({ k: pk.kind, s, i, o });
      break;
    }
    case 'lift': {
      // nhắc ô của mình lên; ô đang được nhắc (nếu có) hạ xuống — cả bàn chỉ một ô
      if (G.props[i].owner !== s) return;
      const low = G.lift >= 0 && G.lift !== i ? G.lift : -1;
      G.lift = i; G.pick = null; G.step = 'roll';
      steps.push({ k: 'lift', s, i, low });
      break;
    }
    default: return;
  }
  finish(s, steps);
}
function doPickSkip(s) {
  if (!okTurn(s, ['pick']) || !G.pick || !G.pick.optional) return;
  const kind = G.pick.kind;
  G.pick = null; G.step = 'roll';
  if (kind === 'bus' || kind === 'fly') { G.pl[s][kind] = false; commit({ type: 'turn', s, steps: [{ k: 'pickSkip', s, kind }] }); return; }
  finish(s, [{ k: 'pickSkip', s, kind }]);
}
// mua / nâng cấp thành phố lên cấp lv
function doBuy(s, lv) {
  if (!okTurn(s, ['visit']) || !G.visit || !['buy', 'upgrade'].includes(G.visit.mode) || lockedSeat(G, s)) return;
  const i = G.visit.i, p = G.props[i], P = G.pl[s], from = G.visit.mode === 'buy' ? 0 : p.lv;
  if (!Number.isInteger(lv) || lv <= from || lv > maxLevel(G, s, i)) return;
  if (G.visit.mode === 'buy' ? p.owner >= 0 : p.owner !== s) return;
  const cost = cumCost(i, from, lv, G, s);
  if (P.cash < cost) return;
  P.cash -= cost; p.owner = s; p.lv = lv;
  if (G.party === s) G.partyGo = true; // Dân Chơi đã nâng cấp
  G.visit = null; G.step = 'roll';
  const steps = [{ k: 'build', s, i, from, to: lv, cost }];
  if (from === 0) dropSquareEffects(G, i, steps); // bought from the bank: nothing of an earlier owner may be left on the square
  if (lv === 5 && hasSkill(G, s, 'architect')) magnet(s, i, steps);
  finish(s, steps);
}
function doBuyTour(s) {
  if (!okTurn(s, ['visit']) || !G.visit || G.visit.mode !== 'tour' || lockedSeat(G, s)) return;
  const i = G.visit.i, P = G.pl[s], cost = tourPrice(G, s, i);
  if (G.props[i].owner >= 0 || P.cash < cost) return;
  P.cash -= cost; G.props[i].owner = s;
  G.visit = null; G.step = 'roll';
  const steps = [{ k: 'buyTour', s, i, cost, n: countOwned(G, s, TOURS) }];
  dropSquareEffects(G, i, steps);
  finish(s, steps);
}
function doTakeover(s) {
  if (!okTurn(s, ['visit']) || !G.visit || G.visit.mode !== 'takeover' || lockedSeat(G, s)) return;
  const i = G.visit.i, p = G.props[i], P = G.pl[s], o = p.owner, price = takeoverPrice(G, i, s);
  if (!canTakeover(G, s, i) || P.cash < price) return;
  P.cash -= price; G.pl[o].cash += price; p.owner = s;
  if (G.party === s) G.partyGo = true; // Dân Chơi đã mua lại
  const steps = [{ k: 'takeover', s, i, o, price }];
  dropSquareEffects(G, i, steps);
  if (hasSkill(G, s, 'investor') && p.lv < Math.min(INVESTOR_TOP, maxLevel(G, s, i))) { p.lv++; steps.push({ k: 'build', s, i, from: p.lv - 1, to: p.lv, cost: 0, free: true }); }
  if (p.lv < maxLevel(G, s, i)) G.visit = { i, mode: 'upgrade' }; else { G.visit = null; G.step = 'roll'; }
  finish(s, steps);
}
function doSkip(s) {
  if (!okTurn(s, ['visit']) || !G.visit) return;
  const { i, mode } = G.visit;
  G.visit = null; G.step = 'roll';
  finish(s, [{ k: 'skip', s, i, mode }]);
}
function doCasino(s, choice) {
  if (!okTurn(s, ['casino']) || !['even', 'odd', 'double'].includes(choice)) return;
  const P = G.pl[s];
  if (P.cash < CASINO_BET) return;
  const d = [rand6(), rand6()], sum = d[0] + d[1];
  const win = choice === 'even' ? sum % 2 === 0 : choice === 'odd' ? sum % 2 === 1 : d[0] === d[1];
  const gain = win ? CASINO_BET * (casinoX(choice === 'double' ? 6 : 2) - 1) : -CASINO_BET;
  P.cash += gain;
  G.step = 'roll';
  finish(s, [{ k: 'casino', s, choice, d, win, gain }]);
}
function doSpy(s, k) {
  if (!okTurn(s, ['spy']) || !Array.isArray(G.spy) || (k !== 0 && k !== 1)) return;
  const c = G.spy[k], steps = [];
  G.spy = null; G.step = 'roll';
  applyCard(s, c, steps);
  finish(s, steps);
}
function doPayDebt(s) {
  if (!okTurn(s, ['debt'])) return;
  const D = G.debt, P = G.pl[s];
  if (P.cash < D.amt) return;
  P.cash -= D.amt;
  const cut = D.to < 0 && D.why === 'tax' ? taxIn(s, D.amt) : null;
  if (D.to >= 0) G.pl[D.to].cash += D.amt;
  G.debt = null; G.step = 'roll';
  const steps = [{ k: 'pay', s, to: D.to, amt: D.amt, why: D.why, i: D.i }];
  if (cut) steps.push(cut);
  afterPay(s, D.to, D.amt, D.why, steps);
  clearFullSale(s, 'paid', steps);
  finish(s, steps);
}
// ENG-5c Hoãn Nợ: the holder pays its pending fixed debt before it falls due (any time in its own roll / end step with the cash for it). The step stays; the normal payment with its hooks, then one `paid` step.
// The state itself stays while a loan / mortgage is still under its interest pause (the amount is 0 now); tidyDefer removes it when nothing is left
function doPayDefer(s) {
  if (!okTurn(s, ['roll', 'end']) || !sk(G)) return;
  const m = deferOf(G, s), P = G.pl[s];
  if (!m || !(m.amt > 0) || P.cash < m.amt || (m.to >= 0 && (!G.seats[m.to] || G.pl[m.to].out))) return;
  const steps = [], amt = m.amt;
  m.amt = 0;
  charge(s, m.to, amt, m.why, steps, m.i, true);
  steps.push(skillStep('hoanno', s, 'effect', { what: 'paid', amt, creditor: m.to, how: 'manual' }));
  commit({ type: 'turn', s, steps });
}
// ENG-5c Hoãn Nợ (active): the holder defers ALL its current debts at once. In the debt step (G.debt) the open mandatory debt becomes the pending debt of the `deferred` state (same creditor, no interest, due at
// the start of the holder's turn number turns + rounds + 1); the step closes as if it were paid, nothing is sold and the creditor receives nothing yet. In the `turn` window there is no fixed debt (amt 0).
// In both, the interest of the loan and of every mortgage of the holder is paused (`pause` on the object) until the same moment; principals stay due on their own schedule. One `use` step, then `defer` (fixed
// debt) and / or `interest` (loan / mortgage) effect steps
function doHoanNo(s) {
  const S = sk(G), D = G.step === 'debt' ? G.debt : null, w = D ? 'debt' : 'turn', x = REG.byId.hoanno.params.rounds, due = S.pl[s].turns + x + 1;
  if (!SK.spend(S, REG, s, 'hoanno', { window: w })) throw new Error('doHoanNo: okSkill and spend disagree');
  const steps = [skillStep('hoanno', s, 'use', { window: w })], dd = interestDebts(G, s).filter(y => !y.pause);
  SK.addMark(S, s, { id: 'deferred', to: D ? D.to : -1, amt: D ? D.amt : 0, why: D ? D.why : '', i: D && D.i !== undefined ? D.i : -1, turn: due });
  tele('hoanno', s, 'use', D ? D.amt : 0);
  if (D) steps.push(skillStep('hoanno', s, 'effect', { what: 'defer', amt: D.amt, due, left: x, creditor: D.to, why: D.why, i: D.i === undefined ? -1 : D.i }));
  if (dd.length) {
    const L = G.pl[s].loan;
    for (const y of dd) y.pause = { at: G.round };
    steps.push(skillStep('hoanno', s, 'effect', { what: 'interest', due, left: x, loan: !!L, owed: L ? loanOwed(L, G.round) : 0, mort: dd.filter(y => y !== L).length }));
  }
  if (!D) { commit({ type: 'turn', s, steps }); return; }
  G.debt = null; G.step = 'roll';
  clearFullSale(s, 'paid', steps);
  finish(s, steps);
}
function doSell(s, i) {
  if (!okTurn(s, ['debt']) || !PROPS.includes(i) || G.props[i].owner !== s || G.props[i].mort) return;
  const amt = sellValue(G, i);
  const steps = [{ k: 'sell', s, i, amt }];
  noteSale(s, i, amt);
  G.pl[s].cash += amt; resetProp(i, steps);
  commit({ type: 'turn', s, steps });
}
// thế chấp Biểu tượng i cho ngân hàng: nhận tiền ngay
function doMortgage(s, i) {
  if (!okTurn(s, ['roll', 'end', 'debt']) || !PROPS.includes(i) || !canMortgage(G, s, i)) return;
  const amt = mortAmt(G, i);
  G.pl[s].cash += amt;
  G.props[i].mort = { amt, from: G.round, due: G.round + MORT_ROUNDS };
  const steps = [{ k: 'loan', s, i, amt }], S = sk(G);
  if (S && SK.removeWard(S, i)) steps.push(skillStep('cuucung', s, 'end', { what: 'hot', i, why: 'mortgage' })); // ENG-4: a mortgaged property cannot stay hot (a trap still stays: Q5 open point)
  commit({ type: 'turn', s, steps });
}
// đem Biểu tượng i ra đấu giá: mọi người (trừ người bán) trả giá trong AUC_MS, không cần tới lượt
function doAuction(s, i) {
  if (!okTurn(s, ['roll', 'end', 'debt']) || !PROPS.includes(i) || !canAuction(G, s, i)) return;
  G.aucN = (G.aucN || 0) + 1;
  const floor = aucFloor(G, i);
  G.auc = { id: G.aucN, s, i, val: invested(G, i), floor, bid: 0, by: -1, left: AUC_MS };
  commit({ type: 'turn', s, steps: [{ k: 'aucStart', s, i, amt: floor }] });
}
// v trả giá amt: ít nhất giá sàn, cao hơn giá đang dẫn, không quá tiền mặt đang có
function doBid(v, id, amt) {
  const A = G && G.phase === 'play' && G.auc;
  if (!A || A.id !== id || v === A.s || !G.seats[v] || G.pl[v].out || !Number.isInteger(amt) || amt < aucMin(A) || amt > G.pl[v].cash) return;
  A.bid = amt; A.by = v; A.left = aucFor === id ? Math.max(0, aucEnd - now()) : AUC_MS;
  commit({ type: 'turn', s: A.s, steps: [{ k: 'bid', s: v, i: A.i, amt }] });
}
// hết giờ: người dẫn giá trả tiền cho người bán và nhận Biểu tượng; không ai trả (hay không còn đủ tiền) thì ngân hàng mua giá sàn
function doAucEnd(id) {
  const A = G && G.phase === 'play' && G.auc;
  if (!A || A.id !== id) return;
  G.auc = null;
  const p = G.props[A.i], steps = [];
  if (p.owner === A.s && p.lv === 5 && !p.mort) {
    if (A.by >= 0 && !G.pl[A.by].out && G.pl[A.by].cash >= A.bid) {
      G.pl[A.by].cash -= A.bid; G.pl[A.s].cash += A.bid; p.owner = A.by;
      steps.push({ k: 'aucWin', s: A.s, to: A.by, i: A.i, amt: A.bid });
      dropSquareEffects(G, A.i, steps);
      ownershipScan(steps); // H16: Nhất Bản of the buyer (and any seat that owns a whole group) before the monopoly check
      checkMonopoly(steps); // người mua có thể vừa đủ Biểu tượng / nhóm màu để thắng
    } else {
      G.pl[A.s].cash += A.floor; steps.push({ k: 'aucBank', s: A.s, i: A.i, amt: A.floor }); resetProp(A.i, steps);
    }
  }
  commit({ type: 'turn', s: A.s, steps, won: G.phase === 'over' });
}
// chủ phòng: hẹn giờ kết thúc phiên đấu giá (ván lưu / chủ phòng tải lại thì tính lại từ đầu), máy và ghế đang được máy đánh thay trả giá
let aucT = 0, aucBotT = [], aucFor = 0, aucEnd = 0, aucKey = '', aucMax = {};
function aucTick() {
  const A = G && G.phase === 'play' ? G.auc : null;
  if (!A) { clearTimeout(aucT); aucBotT.forEach(clearTimeout); aucBotT = []; aucFor = 0; aucKey = ''; return; }
  if (aucFor !== A.id) { clearTimeout(aucT); aucFor = A.id; aucMax = {}; aucEnd = now() + AUC_MS; aucT = setTimeout(() => doAucEnd(A.id), AUC_MS + 300); }
  const key = A.id + ':' + A.by + ':' + A.bid;
  if (aucKey === key) return;
  aucKey = key; aucBotT.forEach(clearTimeout); aucBotT = [];
  const raise = Math.max(10, r10(A.val * 0.05)), amt = A.by >= 0 ? Math.max(aucMin(A), A.bid + raise) : A.floor;
  for (const v of active(G)) {
    if (v === A.s || v === A.by || !seatAuto(v)) continue;
    if (!(v in aucMax)) aucMax[v] = botAucMax(G, v, A);
    if (amt > aucMax[v] || RNG.random('bot') < 0.25) continue;
    aucBotT.push(setTimeout(() => doBid(v, A.id, amt), 1500 + RNG.random('bot') * 4500));
  }
}
// chuộc lại Biểu tượng: trả gốc + lãi cho ngân hàng
function doRedeem(s, i) {
  if (!okTurn(s, ['roll', 'end']) || !PROPS.includes(i)) return;
  const p = G.props[i], m = p.mort;
  if (!m || p.owner !== s) return;
  const amt = mortBack(m, G.round);
  if (G.pl[s].cash < amt) return;
  G.pl[s].cash -= amt;
  delete p.mort;
  commit({ type: 'turn', s, steps: [{ k: 'redeem', s, i, amt }] });
}
// vay ngân hàng amt (một trong LOAN_PKGS), mỗi lúc một khoản
function doBorrow(s, amt) {
  if (!okTurn(s, ['roll', 'jail', 'end', 'debt']) || !LOAN_PKGS.includes(amt) || !canBorrow(G, s)) return;
  G.pl[s].cash += amt;
  G.pl[s].loan = { amt, from: G.round, due: G.round + LOAN_ROUNDS };
  commit({ type: 'turn', s, steps: [{ k: 'borrow', s, amt }] });
}
// trả hết khoản vay: gốc + lãi
function doRepay(s) {
  if (!okTurn(s, ['roll', 'jail', 'end'])) return;
  const P = G.pl[s];
  if (!P.loan) return;
  const amt = loanOwed(P.loan, G.round);
  if (P.cash < amt) return;
  P.cash -= amt; P.loan = null;
  commit({ type: 'turn', s, steps: [{ k: 'repay', s, amt }] });
}
// khoản vay đến hạn: ngân hàng tự thu; thiếu tiền thì bán đất (rẻ nhất trước), bán hết vẫn thiếu thì phá sản
function loanDue(s, steps) {
  const P = G.pl[s], amt = loanOwed(P.loan, G.round), principal = P.loan.amt;
  P.loan = null;
  steps.push({ k: 'loanDue', s, amt });
  if (P.cash < amt && sk(G)) debtAid(s, amt, steps); // H20: the same order as charge()
  while (P.cash < amt) {
    const own = PROPS.filter(i => G.props[i].owner === s && !G.props[i].mort);
    if (!own.length) break;
    const i = own.reduce((a, b) => (invested(G, b) < invested(G, a) ? b : a)), v = sellValue(G, i);
    steps.push({ k: 'sell', s, i, amt: v, auto: true, was: { ...G.props[i] } });
    noteSale(s, i, v);
    P.cash += v; resetProp(i, steps);
  }
  if (P.cash >= amt) { P.cash -= amt; steps.push({ k: 'repay', s, amt, due: true }); afterPay(s, -1, amt - principal, 'interest', steps); clearFullSale(s, 'loan', steps); } // the refund is on the interest part only
  else liquidate(s, -1, steps, amt, 'loan');
}
function doBankrupt(s) {
  // đang nợ thì được chọn phá sản bất cứ lúc nào, kể cả khi bán đất vẫn đủ trả
  if (!okTurn(s, ['debt'])) return;
  const steps = [];
  liquidate(s, G.debt.to >= 0 ? G.debt.to : -1, steps, G.debt.amt, G.debt.why, G.debt.i);
  finish(s, steps);
}
function doEnd(s) {
  if (!okTurn(s, ['end'])) return;
  const steps = [{ k: 'end', s }];
  nextTurn(steps);
  commit({ type: 'turn', s, steps, won: G.phase === 'over' });
}
function nextTurn(steps) {
  G.doubles = 0; G.again = false; G.visit = null; G.pick = null; G.debt = null; G.party = null; G.partyGo = false; G.turnNo++;
  delete G.resume;
  const prev = G.turn;
  if (sk(G) && SK.endTurn(sk(G), prev)) steps.push(skillStep('bequan', prev, 'end', { what: 'zen', why: 'turn' })); // Tàng Hình: its last move turn is over
  if (sk(G)) { const cf = G.pl[prev] && sk(G).pl[prev] && sk(G).pl[prev].fx.find(f => f.id === 'ctrl'), r = SK.endCtrl(sk(G), prev); if (r && r.ended) steps.push(skillStep('dieukhien', prev, 'end', { what: 'ctrl', why: 'turn', by: cf.by })); } // Điều Khiển: the last controlled turn is over
  let t = prev;
  do t = (t + 1) % NS; while (!G.seats[t] || G.pl[t].out);
  if (t <= prev) {
    G.round++;
    if (sk(G)) skillRound(steps); // optional skills: the table round advanced (seals of 3 rounds end)
    if (G.maxRound && G.round > G.maxRound) {
      const act = active(G).sort((a, b) => netWorth(G, b) - netWorth(G, a));
      if (G.mode === 'team') {
        // Team Mode: the team with the highest combined net worth wins; tie → the team with the richest member
        const best = teamRanking(G)[0], w = act.find(v => teamOf(G, v) === best.team);
        G.phase = 'over'; G.winner = w; G.winTeam = best.team; G.winHow = 'rich'; G.turn = w; G.step = 'end';
        steps.push({ k: 'timeup', s: w, v: best.worth, team: best.team });
        return;
      }
      G.phase = 'over'; G.winner = act[0]; G.winHow = 'rich'; G.turn = act[0]; G.step = 'end';
      steps.push({ k: 'timeup', s: act[0], v: netWorth(G, act[0]) });
      return;
    }
    roundEvent(steps);
  }
  G.turn = t;
  const P = G.pl[t];
  // thế chấp quá hạn chưa chuộc: ngân hàng thu lại Biểu tượng
  for (const i of CITIES) { const m = G.props[i].mort; if (m && G.props[i].owner === t && G.round >= m.due) foreclose(i, steps); }
  // khoản vay đến hạn: ngân hàng tự thu; phá sản vì nợ thì chuyển lượt cho người kế
  if (P.loan && G.round >= P.loan.due) {
    loanDue(t, steps);
    if (P.out) { if (G.phase === 'play') nextTurn(steps); return; }
  }
  // Chủ Ngân Hàng: đầu lượt nhận lãi BANKER_RATE tiền mặt (BANKER_CAP = Infinity: không giới hạn)
  if (hasSkill(G, t, 'banker')) { const amt = Math.min(BANKER_CAP, r10(P.cash * BANKER_RATE)); if (amt > 0) { P.cash += amt; steps.push({ k: 'interest', s: t, amt }); } }
  // sự kiện Ngân Hàng Chia Lãi (Chủ Ngân Hàng nhận gấp đôi)
  if (evOn(G, 'bank')) { const amt = r10(P.cash * EV_INTEREST * (hasSkill(G, t, 'banker') ? 2 : 1)); if (amt > 0) { P.cash += amt; steps.push({ k: 'interest', s: t, amt, ev: true }); } }
  // optional skills: marks that end with this turn start, and Định Thân (skip the roll and the move; the turn passes on)
  if (sk(G) && skillTurnStart(t, steps)) { if (G.phase === 'play') nextTurn(steps); return; }
  // ENG-5 Hoãn Nợ: the pending debt of the holder is paid (cash suffices) or falls due (its grace turns are over); a due debt the holder cannot pay at once opens the debt step here
  if (sk(G) && deferredStart(t, steps)) { if (G.phase === 'play' && G.pl[t].out) nextTurn(steps); return; }
  enterTurn(t, steps);
}
// the rest of the start of seat t's turn: Côn Đảo, bus / flight ticket, else the roll (also where a turn resumes after the debt step of a due Hoãn Nợ debt: settle)
function enterTurn(t, steps) {
  const P = G.pl[t];
  if (P.jail) { if (P.jail > 3) { leftJail(t); G.step = 'roll'; steps.push({ k: 'released', s: t }); } else G.step = 'jail'; }
  else if (P.bus) {
    if (P.cash < busFee(t)) { P.bus = false; G.step = 'roll'; steps.push({ k: 'busNoCash', s: t }); }
    else setPick(t, 'bus', pickOpts(t, 'bus'), true);
  }
  else if (P.fly && !G.pl[t].jail) { const opts = pickOpts(t, 'fly'); if (opts.length) setPick(t, 'fly', opts, true); else { P.fly = false; G.step = 'roll'; } }
  else G.step = 'roll';
}
// ENG-5c Hoãn Nợ, turn start of seat t (after the frozen check, so a frozen turn only postpones it). Returns true when the turn does NOT go on now: the pending debt fell due, the holder cannot pay it
// and the debt step is open (G.resume = t, the turn resumes in settle() once the debt is over; no second deferral then: G.debt.nd), or the holder is out / the game is over. The creditor is paid only here (or
// by payDefer). When the grace is over the interest pause of the loan / mortgage ends too (`resume`)
function deferredStart(t, steps) {
  const m = deferOf(G, t), S = sk(G), P = G.pl[t];
  if (!m) return false;
  const over = S.pl[t].turns >= m.turn;
  if (over) endHold(t, 'time', steps);
  if (m.amt > 0) {
    if (m.to >= 0 && (!G.seats[m.to] || G.pl[m.to].out)) { // the creditor left the game: nobody to pay. The pending debt is void; the interest pause of a loan / mortgage (if any) goes on until its own end
      steps.push(skillStep('hoanno', t, 'effect', { what: 'expired', why: 'creditor', amt: m.amt, creditor: m.to }));
      m.amt = 0;
      if (over) SK.removeMarks(S, t, 'deferred');
      return false;
    }
    if (P.cash >= m.amt) { // paid in the grace period (or on the due turn itself): the normal payment, with its hooks
      const amt = m.amt;
      m.amt = 0;
      charge(t, m.to, amt, m.why, steps, m.i, true);
      steps.push(skillStep('hoanno', t, 'effect', { what: 'paid', amt, creditor: m.to, how: 'auto' }));
    } else if (over) {
      SK.removeMarks(S, t, 'deferred');
      tele('hoanno', t, 'wasted', m.amt);
      steps.push(skillStep('hoanno', t, 'effect', { what: 'due', amt: m.amt, creditor: m.to }));
      charge(t, m.to, m.amt, m.why, steps, m.i, true); // the normal flow (Viện Trợ, Hoán Cốt, the debt step, or bankruptcy at once); never deferred again
      if (G.phase !== 'play' || P.out) return true;
      if (G.step === 'debt') { G.resume = t; return true; }
      return false;
    }
  }
  if (over && deferOf(G, t)) SK.removeMarks(S, t, 'deferred'); // the grace is over: the state goes (the fixed debt is paid, or it was dropped above)
  return false;
}
// đầu vòng mới: sự kiện đã đủ EV_ROUNDS vòng thì kết thúc (chưa đủ thì giữ nguyên); vòng 5, 10, 15... thì có thể xảy ra sự kiện mới cho cả phòng
function roundEvent(steps) {
  if (G.ev) {
    if (G.round - (G.ev.round || 0) < EV_ROUNDS) return; // sự kiện còn đang diễn ra
    steps.push({ k: 'evEnd', id: G.ev.id }); G.ev = null;
  }
  if (G.noEv || G.round % EVENT_EVERY !== 0 || RNG.random('proc') >= EVENT_CHANCE) return;
  const pool = EVENTS.filter(e => e.id !== G.evLast), e = pool[Math.floor(RNG.random('proc') * pool.length)];
  G.ev = { id: e.id, round: G.round }; G.evLast = e.id;
  steps.push({ k: 'event', id: e.id });
  // tác dụng ngay lúc mở màn
  if (e.id === 'tet') for (const s of active(G)) { G.pl[s].cash += TET_GIFT; steps.push({ k: 'evGift', s, amt: TET_GIFT }); }
  if (e.id === 'amnesty') for (const s of active(G)) if (G.pl[s].jail) { leftJail(s); steps.push({ k: 'released', s, ev: true }); }
}
// tặng tiền: không cần tới lượt, chỉ cần cả hai còn trong ván
function doGift(s, to, amt) {
  if (!G || G.phase !== 'play' || !Number.isInteger(to) || to === s || !GIFTS.includes(amt)) return;
  if (!G.seats[s] || !G.seats[to] || G.pl[s].out || G.pl[to].out || G.pl[s].cash < amt) return;
  if (amt > giftRoom(G, s, to)) return;
  const P = G.pl[s];
  if (G.mode === 'team' && !isFoe(G, s, to)) { if (!P.gift || P.gift.lap !== P.laps) P.gift = { lap: P.laps, amt: 0 }; P.gift.amt += amt; }
  G.pl[s].cash -= amt; G.pl[to].cash += amt;
  commit({ type: 'turn', s, steps: [{ k: 'gift', s, to, amt }] });
}
function doJailPay(s) {
  if (!okTurn(s, ['jail']) || G.pl[s].cash < jailFee(s)) return;
  G.pl[s].cash -= jailFee(s); leftJail(s); G.step = 'roll';
  commit({ type: 'turn', s, steps: [{ k: 'free', s, how: 'pay', fee: jailFee(s) }] });
}
function doJailCard(s) {
  if (!okTurn(s, ['jail']) || G.pl[s].hold.jail < 1) return;
  G.pl[s].hold.jail--; leftJail(s); G.step = 'roll';
  commit({ type: 'turn', s, steps: [{ k: 'free', s, how: 'card' }] });
}

// Active skill (design §2.1), intent { t: 'skill', id, target?, i? }. The rules' own checks come first (okSkill: window, operands, S1's why), so a refused
// intent changes nothing. Only the mark-placing skills are wired (SKILLS_WIRED); a skill that replaces the roll (Bế Quan) ends the turn, the others
// stay in the roll step.
function doSkill(s, a) {
  if (!okSkill(G, s, a)) return;
  if (G.step === 'dice') return doDiceSkill(s, a);
  if (a.id === 'sucdia') return doSucDia(s, a);
  if (a.id === 'hoathach') return doHoaThach(s);
  if (a.id === 'hoanno') return doHoanNo(s);
  if (a.id === 'tamhuu') return doTamHuu(s, a.target);
  const S = sk(G), id = a.id, d = REG.byId[id], ctx = { window: 'roll' };
  let on = null, more = {}, placed = true, movedSq = [];
  if (d.target === 'foe') {
    // order of resolution (§2.4): user not sealed, target valid, mirror, shield, apply by -> on. okSkill already checked the first two, so nothing is refused here.
    // record: false: S1 must not write statistics into G.skills; the telemetry below tells what it would have recorded
    const out = SK.resolveTargeted(S, REG, { id, user: s, target: a.target, window: 'roll', valid: true, isFoe: (x, y) => isFoe(G, x, y), record: false });
    if (out.blocked === 'invalid' || out.blocked === 'seal') throw new Error('doSkill: okSkill and resolveTargeted disagree (' + out.reason + ')');
    on = a.target; more = { on };
    if (out.blocked) more.blocked = out.blocked;
    if (out.reflected) more.reflected = true;
    if (out.applied && id !== 'dihinh' && id !== 'dieuthu') placed = SK.placeEffect(S, REG, id, { by: out.by, on: out.on });
    if (out.applied && id === 'dieukhien' && placed) Object.assign(more, { what: 'ctrl', left: d.params.turns }); // Điều Khiển: the mark is on `out.on` (the target, or the user when the mirror turned it back)
    if (out.applied && id === 'dieuthu') Object.assign(more, doDieuThu(s, a, out)); // S7: cards move, no mark; metric value = cards the user gained (PROVISIONAL)
    tele(id, s, 'use', id === 'dieuthu' && !out.reflected ? more.n || 0 : 0);
    if (out.reflected) { tele('cankhon', on, 'trigger', 0); tele(id, s, 'blocked', 0); } // the target's mirror turned it back
    if (out.blocked === 'shield') { tele('songlong', out.on, 'trigger', 0); if (!out.reflected) tele(id, s, 'blocked', 0); }
  } else {
    if (d.target === 'square') {
      ctx.square = a.i; ctx.live = (e, sq) => squareEffectLive(G, e, sq); more = { i: a.i };
      // the only cleanup of this milestone: stale entries of this square (placed by an earlier owner, or by a player who is out) go right before the new one is placed;
      // when an entry of the square is live the stale one of the other kind stays (it never counts). Dissolving on ownership change in general is S2-F / S2-G
      if (!squareEffectOf(G, 'trap', a.i) && !squareEffectOf(G, 'ward', a.i)) SK.removeSquareEffect(S, a.i); // (a square with nothing on it: nothing happens)
    }
    if (!SK.spend(S, REG, s, id, ctx)) throw new Error('doSkill: okSkill and spend disagree');
    if (id === 'songlong') { on = mateOf(G, s); if (on !== null) more = { on }; }
    // Sốt Đất used again: the earlier hot mark of the seat moves (is removed, 'end' why 'moved' after the use step); it needs a returned charge like any use
    if (id === 'cuucung') movedSq = SK.removeWardsOf(S, s);
    placed = SK.placeEffect(S, REG, id, { by: s, on, square: a.i });
    tele(id, s, 'use', 0);
  }
  if (!placed) tele(id, s, 'wasted', 0);
  const steps = [skillStep(id, s, 'use', more)];
  for (const i of movedSq) steps.push(skillStep(id, s, 'end', { what: 'hot', i, why: 'moved' }));
  if (id === 'dihinh') return doDiHinh(s, a.target, steps, more.blocked || null);
  if (d.tags.includes('replaces-roll')) { G.again = false; finish(s, steps); }
  else commit({ type: 'turn', s, steps });
}

// Di Hình Hoán Ảnh (12, S6): the user and the target swap squares. Only when resolveTargeted applied it (no mirror, no shield; a mirrored or shielded swap moves nobody, the use and the
// roll are spent and the turn ends: Q6). The user resolves the new square as a normal landing (jumpTo: a flight-like move, no salary, no path scan, no police / robber / pilot
// / passing effects, Ngục Trung is not offered (no dice roll)); the target only moves (a `move` step, nothing resolved, its bus / flight ticket and its place in the
// turn order are untouched). The roll of the turn is replaced: no dice, no P.rolls, the doubles chain ends. PROVISIONAL: the target's move step is written before the user's
function doDiHinh(s, t, steps, blocked) {
  G.again = false;
  if (!blocked) {
    const V = G.pl[t], from = V.pos, to = G.pl[s].pos;
    V.pos = to;
    steps.push({ k: 'move', s: t, from, to, n: 0, passGo: false, salary: 0, how: 'fly', fly: true, plane: false });
    jumpTo(s, from, steps);
  }
  finish(s, steps);
}
// ── S9 block (Tâm Hữu Linh Tê, skill 25) ──
// Hội Quân replaces the roll: the user jumps to the teammate's square (jumpTo: a flight-like move, no salary, no path scan, no police / robber / pilot / passing effects, the jailExit
// mark of Ngục Trung is not consumed) and resolves it as a normal landing; the teammate's own land costs no rent (the existing 'norent ally' rule), a tax / card / foe-owned square is
// resolved as usual. No dice, no P.rolls, the doubles chain ends. An ally effect: no mirror and no shield apply (resolveTargeted, tags have no attack.single / debuff.rent).
// Telemetry: `use` with value = squares moved forward to the teammate (PROVISIONAL, as Súc Địa's squares)
function doTamHuu(s, t) {
  const S = sk(G), P = G.pl[s], to = G.pl[t].pos;
  const out = SK.resolveTargeted(S, REG, { id: 'tamhuu', user: s, target: t, window: 'roll', valid: true, isFoe: (x, y) => isFoe(G, x, y), record: false });
  if (!out.applied) throw new Error('doTamHuu: okSkill and resolveTargeted disagree (' + out.reason + ')');
  tele('tamhuu', s, 'use', fwd(P.pos, to));
  const steps = [skillStep('tamhuu', s, 'use', { on: t })];
  G.again = false;
  jumpTo(s, to, steps);
  finish(s, steps);
}
// ── end of S9 block ──
// ── S7 block (Diệu Thủ, skill 14) ──
// the transfer of one resolved Diệu Thủ (resolveTargeted said `applied`); returns the step fields { card, n }. Not reflected: s takes stealCount cards of the chosen type from
// the target. Reflected (the target's mirror): the target takes params.reflectCount random cards from s, each card equally likely (randomCard on a copy of the hold without the
// types the taker cannot hold, S1 assumption 7 / §4.1 row 7; PROVISIONAL: a reflectCount > 1 mixing types reports the first type in `card` and the total in `n`); nothing when s holds none
function doDieuThu(s, a, out) {
  if (!out.reflected) {
    const n = stealCount(G, s, a.target, a.opt);
    G.pl[a.target].hold[a.opt] -= n; G.pl[s].hold[a.opt] += n;
    return { card: a.opt, n };
  }
  const p = REG.byId.dieuthu.params, from = G.pl[s], to = G.pl[out.by];
  let card, n = 0;
  for (let k = 0; k < p.reflectCount; k++) {
    const pool = Object.assign({}, from.hold);
    if (to.hold.parity >= p.parityCap) pool.parity = 0;
    const c = SK.randomCard(pool, () => RNG.random('skill'));
    if (c === null) break;
    from.hold[c]--; to.hold[c]++; n++;
    if (card === undefined) card = c;
  }
  return n ? { card, n } : { n: 0 };
}
// ── end of S7 block ──
// Súc Địa Thành Thốn (9, S2-E): instead of rolling, move opt (minSteps .. maxSteps) squares forward through moveBy: the path scan (traps, tolls), salary, Tiệt Lộ, the passing
// effects, police, robber and the landing all apply. It is NOT a dice move: no dice step, no P.rolls, no Tay Đua / Vũ Công / Ngộ Không, Ngục Trung is not offered (no dice roll); it counts as a non-double move (the doubles chain ends) and uses the roll of the turn like the other replace-the-roll skills
function doSucDia(s, a) {
  if (!SK.spend(sk(G), REG, s, 'sucdia', { window: 'roll' })) throw new Error('doSucDia: okSkill and spend disagree');
  tele('sucdia', s, 'use', a.opt);
  const steps = [skillStep('sucdia', s, 'use', { n: a.opt })];
  G.again = false;
  moveBy(s, a.opt, steps);
  finish(s, steps);
}
// Hóa Thạch Thành Kim (8, S5): before a roll (any roll of the turn, it does not replace the roll) or in the debt step, the bank pays share(V0, amountV0, 10) (5 % of V0,
// r10, as Q2). Bank money: no payment hook fires (anti-loop), the seat keeps its step (roll or debt). PROVISIONAL: the amount is only cash, it does not change the debt (the seat
// pays it with { t: 'pay' } once cash >= amt), and it cannot undo the instant-bankruptcy test of charge() (no debt step is opened then, so the debt window never exists)
function doHoaThach(s) {
  const S = sk(G), w = G.step === 'debt' ? 'debt' : 'roll', amt = SK.share(S.v0, REG.byId.hoathach.params.amountV0, 10);
  if (!SK.spend(S, REG, s, 'hoathach', { window: w })) throw new Error('doHoaThach: okSkill and spend disagree');
  G.pl[s].cash += amt;
  tele('hoathach', s, 'use', amt);
  commit({ type: 'turn', s, steps: [skillStep('hoathach', s, 'use', { money: [[s, amt]] })] });
}
// A dice skill at the dice step (S2-D, §2.2; okSkill already checked the stage and the operands). Stages only go forward: Thời Không (reroll both dice, same throw
// power, no even / odd card, P.rolls not counted again) -> Thiên Cơ (opt +1 / -1 times params.delta, never below params.minMove) -> Ngục Trung (opt 0..maxExtra extra
// squares, last; 0 uses no charge and writes no step). Doubles come from the dice faces only. When no dice skill is left to use the roll resolves in this same commit
// (resolveDice, which is also where Ngộ Không's $50, doubles / triple, Tay Đua and Vũ Công see the FINAL dice); the continuation never writes a second { k: 'dice' }
function doDiceSkill(s, a) {
  const S = sk(G), id = a.id, R = G.roll, ctx = { window: 'dice' }, p = REG.byId[id].params, steps = [];
  let k = 0;
  if (id === 'nguctrung') {
    k = a.opt;
    if (k > 0) {
      if (!SK.spend(S, REG, s, id, ctx)) throw new Error('doDiceSkill: okSkill and spend disagree');
      tele(id, s, 'use', k);
      steps.push(skillStep(id, s, 'use', { n: k }));
    }
    return resolveDice(s, steps, k);
  }
  if (!SK.spend(S, REG, s, id, ctx)) throw new Error('doDiceSkill: okSkill and spend disagree');
  if (id === 'thoikhong') {
    const d = throwPair(s, null, R.power);
    G.dice = d; R.d = d.slice(); R.stage = 2;
    tele(id, s, 'use', 0);
    steps.push(skillStep(id, s, 'use', { d }));
  } else { // thienco
    const sum = R.d[0] + R.d[1], to = a.opt > 0 ? sum + p.delta : Math.min(sum, Math.max(p.minMove, sum - p.delta)), adj = to - sum;
    R.adj = adj; R.stage = 3;
    tele(id, s, 'use', adj);
    steps.push(skillStep(id, s, 'use', { n: adj }));
  }
  if (legalSkills(G, s).length) commit({ type: 'turn', s, steps });
  else resolveDice(s, steps);
}

function commit(ev) {
  G.seq++;
  if (G.skills) tidyDefer(ev.steps); // ENG-5c
  if (G.skills) lowerLevels(); // P5: Sưu Tầm Sinh Lời notes a lost level
  if (o.onCommit) o.onCommit(ev, G);
  drive(ev);
}
let driveT = 0, afkT = 0;
function drive(ev) {
  clearTimeout(driveT); clearTimeout(afkT);
  aucTick();
  if (!G || G.phase !== 'play' || (o.canDrive && !o.canDrive())) return;
  const s = G.turn;
  if (seatAuto(s)) { driveT = setTimeout(() => autoAct(s), (animMs(ev) + 850) * pace()); return; }
  // người tới lượt: hoạt hoạ xong mà quá AFK_MS không thao tác gì (không có thay đổi mới) thì máy đánh thay hết lượt
  const seq = G.seq;
  afkT = setTimeout(() => {
    if (!G || G.phase !== 'play' || G.seq !== seq || G.turn !== s || !G.seats[s] || seatAuto(s) || G.pl[s].out) return;
    G.seats[s].afk = true;
    commit({ type: 'turn', s, steps: [{ k: 'afk', s }] });
  }, animMs(ev) * pace() + AFK_MS);
}
// người vắng mặt quay lại: ngắt máy đánh thay, tự chơi tiếp
function doBack(s) {
  if (!G || G.phase !== 'play' || !G.seats[s] || !G.seats[s].afk) return;
  G.seats[s].afk = false;
  clearTimeout(driveT);
  commit({ type: 'turn', s, steps: [{ k: 'back', s }] });
}
// người chơi tự bấm 💤 cho máy đánh thay ngay (không chờ AFK_MS), tới khi bấm quay lại
function doAway(s) {
  if (!G || G.phase !== 'play' || !G.seats[s] || G.seats[s].type !== 'human' || G.seats[s].afk || G.pl[s].out) return;
  G.seats[s].afk = true;
  clearTimeout(afkT);
  commit({ type: 'turn', s, steps: [{ k: 'afk', s, self: true }] });
}
// one action of the seat at s: the rules accept it (G.seq moves) or ignore it, as for a message from a player
function apply(s, a) {
  if (!a || typeof a !== 'object') return;
  const i = Number.isInteger(a.i) ? a.i : -1;
  switch (a.t) {
    case 'roll': return doRoll(s, a.par, a.power); case 'buy': return doBuy(s, a.lv); case 'buyTour': return doBuyTour(s); case 'takeover': return doTakeover(s);
    case 'skip': return doSkip(s); case 'pick': return doPick(s, i); case 'pickSkip': return doPickSkip(s); case 'casino': return doCasino(s, a.choice); case 'spy': return doSpy(s, a.k);
    case 'end': return doEnd(s); case 'pay': return doPayDebt(s); case 'payDefer': return doPayDefer(s); case 'sell': return doSell(s, i); case 'bankrupt': return doBankrupt(s);
    case 'jailpay': return doJailPay(s); case 'jailcard': return doJailCard(s);
    case 'mortgage': return doMortgage(s, i); case 'redeem': return doRedeem(s, i); case 'auction': return doAuction(s, i);
    case 'borrow': return doBorrow(s, a.amt); case 'repay': return doRepay(s);
    case 'skill': return doSkill(s, a); case 'go': return doGo(s);
  }
}
// computer-played seat: decide (Balance Lab personality) if given, else the built-in computer. A refused decision
// falls back to the built-in computer so the game never stalls
// o.plays(G, s) (optional, default true): whether the hook serves this seat (the page passes a hook that only serves Hard). A seat the hook does not serve is `plain`: the built-in computer, with the built-in skill rules
const decided = s => !!(o.decide || o.decideAsync) && seatAuto(s) && playsOf(s); // a computer seat played by a decide hook (Balance Lab personality, Hard): it never gets the built-in skill rules, even when the hook answers null at a step
function playsOf(s) { if (typeof o.plays !== 'function') return true; try { return !!o.plays(G, s); } catch (e) { return false; } }
let autoTok = 0; // bumped by stop(): an answer of decideAsync that arrives after it is dropped
function autoAct(s) {
  if (!o.decide && !o.decideAsync) return botAct(s);
  if (!G || G.phase !== 'play' || G.turn !== s || !seatAuto(s) || G.auc) return;
  if (!decided(s)) return botAct(s); // plain seat: the hook does not serve it
  if (o.decideAsync) {
    const g = G, seq = G.seq, tok = autoTok;
    let p; try { p = Promise.resolve(o.decideAsync(G, s, legalActions(G, s))); } catch (e) { p = Promise.reject(e); }
    p.then(a => a, () => null).then(a => {
      if (G !== g || G.seq !== seq || tok !== autoTok || G.phase !== 'play' || G.turn !== s || !seatAuto(s) || G.auc) return; // stale: never act for an old turn
      autoDone(s, a);
    }).catch(() => { // an exception in autoDone must not leave the seat stuck: the built-in computer plays it once (botAct never calls autoAct, so no loop), only if the game has not moved on
      try { if (G === g && G.seq === seq && tok === autoTok) botAct(s); } catch (e) {}
    });
    return;
  }
  autoDone(s, o.decide(G, s, legalActions(G, s)));
}
function autoDone(s, a) {
  if (a === null || a === undefined) return botAct(s);
  const seq = G.seq;
  apply(s, a);
  if (G.seq === seq) { if (o.onReject) o.onReject(s, a); botAct(s); }
}
function botAct(s) {
  if (!G || G.phase !== 'play' || G.turn !== s || !seatAuto(s) || G.auc) return; // đang đấu giá thì chờ
  const P = G.pl[s];
  switch (G.step) {
    case 'jail':
      if (P.hold.jail) return doJailCard(s);
      if (jailFee(s) === 0 || (P.cash >= jailFee(s) + 300 && G.round < 20)) return doJailPay(s);
      return doRoll(s);
    case 'roll': {
      if (sk(G) && !decided(s)) { const a = botSkillPick(G, s); if (a) return doSkill(s, a); } // simple skill rules (S3): not for a seat a decide hook plays (the hook, e.g. Hard, chooses its own skills)
      // trả nợ ngân hàng khi dư tiền, hoặc sắp đến hạn mà đủ tiền
      if (P.loan) { const owe = loanOwed(P.loan, G.round); if (P.cash >= owe + 800 || (P.loan.due - G.round <= 1 && P.cash >= owe)) return doRepay(s); }
      const r = botRedeemPick(G, s); return r >= 0 ? doRedeem(s, r) : doRoll(s, botParity(G, s));
    }
    case 'pick': {
      if (sk(G) && !decided(s) && ticketPick(G)) { const a = botSkillPick(G, s); if (a) return doSkill(s, a); } // ENG-2: the skill rules before the ticket pick, as before a roll
      const pk = G.pick, t = botPickTarget(G, s, pk.kind, pk.opts);
      if (t >= 0) return doPick(s, t);
      if (pk.optional) return doPickSkip(s);
      return doPick(s, pk.opts[0]);
    }
    case 'visit': {
      const { i, mode } = G.visit, p = G.props[i];
      if (mode === 'buy') { const lv = botBuyLevel(G, s, i, 0); return lv ? doBuy(s, lv) : doSkip(s); }
      if (mode === 'upgrade') { const lv = botBuyLevel(G, s, i, p.lv); return lv > p.lv ? doBuy(s, lv) : doSkip(s); }
      if (mode === 'tour') return P.cash >= tourPrice(G, s, G.visit.i) + 150 ? doBuyTour(s) : doSkip(s);
      return botWantsTakeover(G, s, i) ? doTakeover(s) : doSkip(s);
    }
    case 'casino': return doCasino(s, RNG.random('bot') < 0.5 ? 'even' : 'odd');
    case 'spy': return doSpy(s, botCardScore(G, s, G.spy[1]) > botCardScore(G, s, G.spy[0]) ? 1 : 0);
    case 'debt': {
      if (P.cash >= G.debt.amt) return doPayDebt(s);
      if (sk(G) && !decided(s)) { const a = botSkillPick(G, s); if (a) return doSkill(s, a); } // S5: Hóa Thạch in a debt
      // vay ngân hàng trước (gói nhỏ nhất đủ bù phần thiếu), rồi thử thế chấp Biểu tượng một lần cho mỗi khoản nợ, rồi mới bán đất
      if (canBorrow(G, s)) { const short = G.debt.amt - P.cash; return doBorrow(s, LOAN_PKGS.find(a => a >= short) || LOAN_PKGS[LOAN_PKGS.length - 1]); }
      if (!G.debt.asked) { const m = botMortPick(G, s); if (m >= 0) { G.debt.asked = true; return doMortgage(s, m); } }
      const i = botSellPick(G, s);
      if (i >= 0 && canAuction(G, s, i)) return doAuction(s, i); // sắp phải bán Biểu tượng: đấu giá được ít nhất giá sàn, hơn bán cho ngân hàng
      return i >= 0 ? doSell(s, i) : doBankrupt(s);
    }
    case 'dice': { const a = decided(s) ? null : botSkillPick(G, s); return a ? doSkill(s, a) : doGo(s); } // simple skill rules (S3), else on with the dice as they are (also an AFK human)
    case 'end': return doEnd(s);
  }
}

  const stop = () => { autoTok++; clearTimeout(driveT); clearTimeout(afkT); clearTimeout(aucT); aucBotT.forEach(clearTimeout); aucBotT = []; aucFor = 0; aucKey = ''; };
  return { setG: g => { G = g; }, getG: () => G, stop, commit, drive, botAct, apply,
    doRoll, doBuy, doBuyTour, doTakeover, doSkip, doPick, doPickSkip, doCasino, doSpy, doEnd, doPayDebt, doPayDefer, doSell, doBankrupt,
    doJailPay, doJailCard, doMortgage, doAuction, doRedeem, doBid, doGift, doBack, doAway, doBorrow, doRepay, doSkill, doGo, jumpTo };
}

return { BALANCE, BAL, POWER_SD, POWER_MIX, rollTotalDist, createController, freshGame, setRng, legalActions, teamOf, isFoe, assignTeams, TEAM_SIZES, TEAM_NAMES, teamName, startCapital, TEAM_GIFT_CAP, giftRoom, teamRanking, jailFeeOf, jailTargetOk, JAIL_GUARDED, busFeeOf, festFeeOf, PER, N, NS, SEATS, COLORS, BOT_NAMES, botName, assignColors, GROUPS, C, T, CH, CORNERS, CITY_LIST, TOUR_LIST, SIDE_PATTERN, SQ, LEVELS, START_CASH, SALARY, JAIL_FEE, BUS_FEE, FEST_FEE, CASINO_BET, TAX_RATE, LIFT_MULT, START_POS, ISLAND_POS, FEST_POS, BUS_POS, ALL, CITIES, TOURS, PROPS, TOUR_ICON, tourIcon, isProp, GROUP_IDX, SIDES, r10, fmt, LENS, lenHint, BANKER_RATE, BANKER_CAP, ROB_RATE, ROBIN_RATE, CHARM_CHANCE, GAMBLER_CHANCE, AVENGER_CHANCE, PARTIER_CHANCE, WIZARD_CHANCE, INSURE_PREMIUM, INVESTOR_TOP, NEWS_PAY, WIZARD_HITS, FAIRY_OFF, CHEF_BONUS, RACER_ROLLS, PHOENIX_RANK, MC_MULT, BOSS_OFF, RICH_BONUS, DIVA_MULT, TOURIST_OFF, MONKEY_DBL, MONKEY_PAY, DANCER_CHANCE, LANDLORD_CHANCE, HACK_CHANCE, PILOT_LAPS, PHOENIX_MULT, AVENGER_BACK, pct, xTimes, INVESTOR_RATE, CASHIER_CUT, COLLECTOR_OFF, COLLECTOR_BONUS, LAWYER_FINE, INSURE_CASH, POLICE_CHANCE, SCOOP_PAY, MAGNET_RANGE, CHARS, charOf, hasSkill, phoenixOn, BDAY_GIFT, TREAT_PAY, CARDS, HOLD_INFO, EVENT_EVERY, EVENT_CHANCE, EV_ROUNDS, TET_GIFT, EV_INTEREST, EVENTS, evOf, evOn, evLeft, evRent, PARITY_MAX, LUCK_CHANCE, LANDMARK_WIN, GROUP_WIN, GOLD_N, GIFTS, AFK_MS, CASHES, EMOJIS, freshHold, freshProps, shuffled, active, levelCost, cumCost, invested, takeoverPrice, sellValue, MORT_RATE, MORT_INT, MORT_ROUNDS, mortAmt, mortRate, mortBack, mortPct, AUC_FLOOR, AUC_MS, AUC_PCTS, aucFloor, canAuction, aucMin, LOAN_PKGS, LOAN_INT, LOAN_ROUNDS, loanRate, loanOwed, loanNet, canBorrow, canMortgage, tourPrice, ownsGroup, countOwned, groupsOwned, landmarks, effectOn, effectLeft, TOUR_UP, rentBase, festMult, festCity, rentFor, maxLevel, netWorth, mortNet, liquid, monopolyWin, goalsOf, canTakeover, reserve, botBuyLevel, botWantsTakeover, botPickTarget, botCardScore, botSellPick, SUM_WAYS, botMortPick, botAucMax, botRedeemPick, botParity, pickOptsOf, rand6, STEP_MS, THROW_MS, LM_RISE_MS, LM_MS, FLY_MS, BUS_STEP_MS, busMs, PLANE_MS, EV_MS, stepMs, animMs, TAX_POS, startSteps, firstTurn, OFF_GRACE, seatAutoOf, SKILLS: REG, sk, mateOf, windowOpen, okSkill, skillWhy, skillStep, SKILLS_WIRED, botSkillPick, skillPicksOk, dropSquareEffects, dropSeatEffects, lockedSeat, squareEffectOf, setTelemetry, invisNow, takeoverOk, roadDanger };
});
