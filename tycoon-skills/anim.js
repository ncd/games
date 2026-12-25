// Activation animations of the 25 optional skills (roadmap U2, decision D17), as DATA. The page (tycoon-hex/index.html, section "hoạt hoạ kỹ năng")
// plays what this module describes; nothing here touches the DOM, a clock or a random number, so node tests can check it.
//   const A = TycoonSkillAnim                      (window.TycoonSkillAnim in the browser; icons.js loaded before it, skills.js optional)
//   A.TABLE[id] = { kind, label(step, o) }          one entry per skill (25); `kind` is the family of the skill's own activation
//   A.KINDS                                         the kinds used: attack-card, mark-on-token, steal, swap, move, dice, self-buff, passive-money,
//                                                   square-marker, shield, mirror, debt (and 'generic', the fallback of an unknown id)
//   A.plan(step, o) -> { id, kind, outcome, fx, label, toast, actor, target, square, money, tone, wasted }
//        what to draw for ONE `{ k: 'skill' }` step (every outcome: use, effect (trigger), end; blocked / reflected / wasted variants). `fx` is the drawing
//        primitive the page implements: attack | guard | reflect | steal | swap | move | dice | place | fire | pulse | dissolve | self | money | flow | hit |
//        unmark | ready | note. `quiet: true` (fx 'ready': a recharging skill regained a use, P1) = a log line / small chip only, no banner, no mark, no money.
//        A step the table does not know (unknown id / outcome / what) still gets a plan (fx 'note', kind 'generic'): no skill step is silent.
//   A.label(step, o), A.toast(step, o)              the short label near the target ("Thuê ×1,2") and the sentence of the toast ("Bạn dùng Tăng Giá Thuê")
//   A.viewFromState(S, o) / A.applyStep(view, step, truth)   the PERSISTED indicators (marks on seats, traps and wards on squares) as { marks, traps, wards }:
//        built from G.skills, and advanced step by step while the page plays a turn (so an indicator appears when its step plays, not before)
//   A.MARKS[id] = { skill, glyph, text }            what a mark looks like on a token / card (glyph + text: never colour only)
//   A.markTip(mark, S, seat) -> string              tooltip with the remaining duration where the engine data has it
// o = { who(seat) -> 'Bạn' | name, sq(i) -> square name, name(id) -> nameVi }; every part is optional (neutral defaults). Texts: nameVi only (the Han-Viet names are hidden).
(function (root, factory) {
  const I = typeof module === 'object' && module.exports ? require('./icons.js') : root.TycoonSkillIcons;
  let SK = null;
  try { SK = typeof module === 'object' && module.exports ? require('./skills.js') : root.TycoonSkills || null; } catch (e) { SK = null; }
  if (typeof module === 'object' && module.exports) module.exports = factory(I, SK);
  else root.TycoonSkillAnim = factory(I, SK);
})(typeof self !== 'undefined' ? self : this, function (I, SK) {
  'use strict';
  if (!I) throw new Error('TycoonSkillAnim: load tycoon-skills/icons.js first (window.TycoonSkillIcons)');

  const KINDS = Object.freeze(['attack-card', 'mark-on-token', 'steal', 'swap', 'move', 'dice', 'self-buff', 'passive-money', 'square-marker', 'shield', 'mirror', 'debt', 'generic']);
  const par = (id, key, dflt) => { try { const v = SK.REGISTRY.byId[id].params[key]; return v === undefined ? dflt : v; } catch (e) { return dflt; } };
  const num = n => String(n).replace('.', ',');                       // 1.2 -> "1,2"
  const money = n => '$' + Math.abs(Math.round(n)).toLocaleString('de-DE');   // $1.200 (dot as thousands separator, like the page's fmt)
  const gain = st => { const m = (st.money || []).filter(e => e[1] > 0); return m.length ? m.reduce((a, e) => a + e[1], 0) : 0; };

  // ── per-skill table ──
  // use / effect / end: the short label of that outcome (string or fn(step, o)); a missing one falls back to the skill name. kind: see the header.
  const E = (kind, labels) => Object.freeze(Object.assign({ kind }, labels));
  const RAW = {
    hoanno:    E('debt',          { use: 'Hoãn nợ', effect: st => HOANNO_WHAT(st) }), // ENG-5 / ENG-5c Hoãn Nợ (26): labels per `what`; plan() calls hoannoPlan for the look; deferChip / pauseChip give the card chips (UI-HN)
    hoancot:   E('debt',          { effect: 'Bán đúng giá: 100% vốn', end: 'Hết bán đúng giá' }),
    bequan:    E('self-buff',     { use: 'Tàng Hình', effect: st => (st.what === 'invisible' ? WAIVE_TEXT(st) : 'Không bị mất tiền'), end: 'Hết tàng hình' }), // ENG-3: the holder moves as usual; the `effect` steps (what: 'invisible') say what was waived
    kimdan:    E('passive-money', { effect: st => 'Nhận lại ' + money(gain(st)) }),
    nguctrung: E('dice',          { use: st => '+' + st.n + ' ô' }),
    nhatban:   E('passive-money', { effect: (st, o) => '+' + money(gain(st)) + NHATBAN_WHAT(st, o) }),
    mailo:     E('passive-money', { effect: (st, o) => obj(o, st.s) + ' trả ' + money(gain(st)) + ' phí qua đường' }),
    thienhang: E('passive-money', { effect: st => Number.isFinite(st.base) && Number.isFinite(st.bonus) && st.bonus > 0 ? (st.src === 'card' ? 'Thẻ' : 'Lương') + ': gốc ' + money(st.base) + ' + thưởng ' + money(st.bonus) : 'Ngân hàng thưởng +' + money(gain(st)) + (st.what === 'start' ? ' (thêm ' + Math.round(par('thienhang', 'startRate', 0.1) * 100) + '% lương)' : ' (thêm ' + Math.round(par('thienhang', 'bonusRate', 0.5) * 100) + '%)') }),
    hoathach:  E('debt',          { use: st => 'Ngân hàng trả +' + money(gain(st)) }),
    sucdia:    E('move',          { use: st => 'Đi tắt ' + st.n + ' ô' }),
    thoikhong: E('dice',          { use: st => st.d ? 'Đổ lại: ' + st.d[0] + ' + ' + st.d[1] : 'Đổ lại' }),
    thienco:   E('dice',          { use: st => (st.n > 0 ? '+' : st.n < 0 ? '−' : '±') + Math.abs(st.n || 0) + ' vào tổng' }),
    dihinh:    E('swap',          { use: (st, o) => 'Đổi chỗ với ' + obj(o, st.on) }),
    phongtoa:  E('mark-on-token', { use: 'Khóa đầu tư', effect: (st, o) => LOCK_MODE[st.mode] || 'Bị khóa đầu tư', end: 'Hết khóa đầu tư' }),
    dieuthu:   E('steal',         { use: st => (st.n === 0 ? 'Không có thẻ để lấy' : 'Trộm ' + (st.n || 1) + ' thẻ') }),
    tauhoa:    E('attack-card',   { use: () => 'Thuê ×' + num(par('tauhoa', 'rentMult', 1.2)), effect: (st, o) => 'Trả thuê ×' + num(par('tauhoa', 'rentMult', 1.2)) }),
    tietlo:    E('attack-card',   { use: 'Chặn lương', effect: st => 'Cắt lương: +' + money(gain(st)) }),
    diavong:   E('square-marker', { use: 'Đặt bẫy', effect: 'Dính bẫy!', end: (st, o) => 'Bẫy ' + (END_WHY[st.why] || 'biến mất') }),
    dinhthan:  E('mark-on-token', { use: 'Đóng băng', effect: 'Mất lượt: đóng băng', end: 'Tan băng' }),
    phongan:   E('mark-on-token', { use: 'Khóa kỹ năng', end: st => 'Hết khóa kỹ năng' + (st.why === 'lap' ? ' (qua Xuất phát)' : '') }),
    cankhon:   E('mirror',        { use: 'Dựng gương' }),
    cuucung:   E('square-marker', { use: (st, o) => HOT_SQ(st, o) ? nameOf('cuucung', o) + ': ' + HOT_SQ(st, o) : 'Đặt Sốt Đất', effect: st => (st.what === 'hot' ? '+' + HOT_PCT(st) + '% thuê' + (st.gain > 0 ? ' (+' + money(st.gain) + ')' : '') : 'Trả đủ giá'), end: (st, o) => st.what === 'hot' ? 'Hết nóng (' + (HOT_WHY[st.why] || 'ô nguội') + ')' : 'Sốt Đất ' + (END_WHY[st.why] || 'biến mất') }), // ENG-4: Sốt Đất (was Miễn Trả Giá; the old `ward` steps are still read)
    tamlinh:   E('passive-money', { effect: (st, o) => 'Chia lộc: ' + obj(o, st.on) + ' nhận +' + money(gain(st)) }),
    songlong:  E('shield',        { use: 'Dựng khiên' }),
    dongsinh:  E('debt',          { effect: st => 'Viện trợ ' + money(Math.max(0, ...(st.money || []).map(e => Math.abs(e[1]))) ) }),
    tamhuu:    E('swap',          { use: (st, o) => 'Nhảy tới ' + obj(o, st.on) }),
    dieukhien: E('mark-on-token', { use: 'Điều khiển', effect: (st, o) => 'Server tung thay ' + obj(o, st.s), end: 'Hết điều khiển' }), // ENG-7 / UI-DK Điều Khiển (27): `use` puts the public mark `ctrl`, each `server-roll` effect is one controlled throw, `end` (why: turn | bankrupt) takes the mark off
  };
  // Sưu Tầm Sinh Lời (P5): what 'group' = first full group, 'again' = a full group won back, 'partial' = one city short; n = group index (o.group(n) names it when given)
  const groupName = (st, o) => (typeof st.gname === 'string' && st.gname ? st.gname : Number.isInteger(st.n) && o && o.group ? o.group(st.n) : '');
  const NHATBAN_WHAT = (st, o) => {
    const g = groupName(st, o);
    const grp = g ? ' ' + g : ' màu';
    return st.what === 'partial' ? ' (thiếu một ô của nhóm' + grp + ')' : st.what === 'again' ? ' (lại gom đủ nhóm' + grp + ')' : ' (nhóm' + grp + ' đủ bộ)';
  };
  const LOCK_MODE = { buy: 'Bị khóa: không được mua', upgrade: 'Bị khóa: không được nâng cấp', hack: 'Bị khóa: không được hack', takeover: 'Bị khóa: không được thâu tóm', tour: 'Bị khóa: không được mua điểm du lịch', start: 'Bị khóa đầu tư' };
  // ENG-4 / UI-HOT: why a hot square cooled (one short phrase each, used in the toast and the floating label)
  const HOT_WHY = { used: 'có khách dừng', moved: 'đổi sang ô khác', owner: 'ô đổi chủ', mortgage: 'ô bị thế chấp', bankrupt: 'chủ phá sản' };
  const HOT_SQ = (st, o) => (Number.isInteger(st.i) && o && o.sq ? o.sq(st.i) : '');
  // Tàng Hình (ENG-3 / UI-TH): what the aura waived = the step's `waived` code -> [plain phrase, stamp text, does the phrase take an amount?]
  const WAIVE = Object.freeze({
    rent: ['miễn tiền thuê', 'MIỄN', true], trap: ['bẫy không nổ', 'MIỄN', false], toll: ['không mất phí đường', 'MIỄN', true], tax: ['miễn thuế', 'MIỄN', true],
    island: ['không bị đưa ra Côn Đảo', 'MIỄN', false], card: ['không bốc thẻ', 'MIỄN', false], takeover: ['không được mua lại ô này', 'KHÔNG MUA', false],
    take: ['không bị phạt tiền', 'MIỄN', true], lock: ['không bị khóa đầu tư', 'MIỄN', false], rentUp: ['chưa bị tăng thuê (giữ lại)', 'MIỄN', false], salaryCut: ['lương không bị cắt (giữ lại)', 'MIỄN', false],
  });
  const WAIVE_TEXT = st => { const w = WAIVE[st.waived]; return w ? w[0] + (w[2] && st.amt > 0 ? ' ' + money(st.amt) : '') : 'được miễn'; };
  const isInvis = st => !!st && st.k === 'skill' && st.id === 'bequan' && st.outcome === 'effect' && st.what === 'invisible';
  // one line for SEVERAL waived things of the same move: "Tàng Hình: Bạn miễn tiền thuê $300, bẫy không nổ ×2, không bốc thẻ" (same kind merged, amounts added)
  function waiveLine(steps, o) {
    const list = (steps || []).filter(isInvis), seat = list.length ? list[0].s : null, by = {}, order = [];
    for (const st of list) { const k = WAIVE[st.waived] ? st.waived : '?'; if (!by[k]) { by[k] = { n: 0, amt: 0 }; order.push(k); } by[k].n++; by[k].amt += st.amt > 0 ? st.amt : 0; }
    const parts = order.map(k => { const w = WAIVE[k], e = by[k]; return w ? w[0] + (w[2] && e.amt > 0 ? ' ' + money(e.amt) : '') + (e.n > 1 ? ' ×' + e.n : '') : 'được miễn'; });
    return parts.length ? `${nameOf('bequan', o)}: ${subj(o, seat)} ${parts.join(', ')}` : '';
  }
  const HOT_PCT = st => Math.round(((st.mult > 1 ? st.mult : 1 + par('cuucung', 'rentUp', 0.5)) - 1) * 100);
  const END_WHY = { owner: 'đổi chủ nên tan', bankrupt: 'tan (chủ phá sản)', lap: 'hết hạn', round: 'hết hạn', turn: 'hết hạn' };
  const obj = (o, s) => { const w = (o && o.who ? o.who(s) : s === undefined || s === null ? '' : 'người ' + (s + 1)) || ''; return w === 'Bạn' ? 'bạn' : w; };
  const subj = (o, s) => (o && o.who ? o.who(s) : s === undefined || s === null ? 'Ai đó' : 'Người ' + (s + 1)) || '';
  const nameOf = (id, o) => { try { const t = o && o.name ? o.name(id) : I.has(id) ? I.info(id).nameVi : ''; return t || String(id); } catch (e) { return String(id); } };

  const TABLE = {};
  for (const id of I.ids()) {
    const r = RAW[id];
    if (!r) continue;
    TABLE[id] = Object.freeze({
      kind: r.kind,
      label: (st, o) => labelOf(id, r, st, o),
    });
  }
  function labelOf(id, r, st, o) {
    if (isRecharge(st)) return READY;
    if (st.wasted) return 'Không có tác dụng';
    if (st.outcome === 'use' && st.blocked === 'shield') return 'Bị chặn bởi khiên';
    if (st.outcome === 'use' && (st.reflected || st.blocked === 'mirror')) return 'Bị phản lại!';
    const v = r[st.outcome];
    const t = typeof v === 'function' ? v(st, o) : v;
    return t || nameOf(id, o);
  }

  // P1 recharge cadence: the engine emits { outcome: 'effect', what: 'recharge', n } when a spent use comes back. It is NOT an activation of the skill.
  const READY = 'Dùng lại được';
  const isRecharge = st => !!st && st.what === 'recharge' && (st.outcome === 'effect' || st.outcome === 'trigger');
  const norm = st => (st.outcome === 'trigger' ? Object.assign({}, st, { outcome: 'effect' }) : st); // 'trigger' (passive) = 'effect'
  // ── what each step looks like ──
  // actor = where the icon comes from, target = where it lands (seats; null when none); square = board square; money = [[seat, delta]]
  function plan(st, o) {
    st = norm(st || {});
    const id = st.id, known = !!TABLE[id], kind = known ? TABLE[id].kind : 'generic', out = st.outcome;
    const P = { id, kind, outcome: out, fx: 'note', label: '', toast: '', actor: Number.isInteger(st.s) ? st.s : null, target: Number.isInteger(st.on) ? st.on : null,
      square: Number.isInteger(st.i) ? st.i : null, money: Array.isArray(st.money) ? st.money : [], tone: 'info', wasted: !!st.wasted, quiet: false };
    const what = st.what;
    if (isRecharge(st)) { // quiet note: nothing happens to anyone, the skill is simply usable again
      P.fx = 'ready'; P.quiet = true; P.target = null; P.money = []; P.label = READY;
      P.toast = `${nameOf(id, o)}: ${subj(o, st.s)} dùng lại được`;
      return P;
    }
    if (out === 'blocked' && what === 'locked') { // ENG-1: a passive that did not fire because its holder is under Khóa Kỹ Năng: a short note + a shake of the lock on the holder
      P.fx = 'locked'; P.tone = 'bad'; P.locked = true; P.target = null; P.money = [];
      P.label = 'Bị Khóa Kỹ Năng'; P.toast = `${nameOf(id, o)} không kích hoạt: bị Khóa Kỹ Năng`;
      return P;
    }
    if (out === 'use') {
      if (st.wasted) P.fx = 'note';
      else if (st.blocked === 'shield') { P.fx = 'guard'; P.tone = 'bad'; }
      else if (st.reflected || st.blocked === 'mirror') { P.fx = 'reflect'; P.tone = 'bad'; }
      else {
        P.tone = kind === 'attack-card' || kind === 'mark-on-token' || kind === 'steal' ? 'attack' : 'good';
        switch (kind) {
          case 'attack-card': case 'mark-on-token': P.fx = 'attack'; break;
          case 'steal': P.fx = 'steal'; break;
          case 'swap': P.fx = 'swap'; break;
          case 'move': P.fx = 'move'; break;
          case 'dice': P.fx = 'dice'; break;
          case 'square-marker': P.fx = 'place'; break;
          case 'self-buff': case 'shield': case 'mirror': P.fx = 'self'; break;
          case 'debt': case 'passive-money': P.fx = 'money'; break;
          default: P.fx = 'note';
        }
        if (kind === 'swap' && id === 'tamhuu') { P.tone = 'good'; P.link = true; } // U2-g: a thin line between the two seats while the token flies
      }
      if (kind === 'self-buff' || kind === 'mirror' || kind === 'dice' || kind === 'move' || kind === 'debt') P.target = null; // no other seat involved (shield keeps `on` = the teammate)
    } else if (out === 'effect') {
      switch (id) {
        case 'diavong': P.fx = 'fire'; P.actor = Number.isInteger(st.by) ? st.by : null; P.target = st.s; P.tone = 'bad'; break;
        case 'cuucung': P.fx = 'pulse'; P.tone = 'good'; break;
        case 'tauhoa': P.fx = 'hit'; P.tone = 'attack'; break;
        case 'tietlo': P.fx = 'money'; P.actor = Number.isInteger(st.by) ? st.by : null; P.target = st.s; P.tone = 'attack'; break;
        case 'dinhthan': case 'phongtoa': P.fx = 'hit'; P.actor = Number.isInteger(st.by) ? st.by : null; P.target = st.s; P.tone = 'bad'; break;
        case 'bequan':
          if (st.what === 'invisible') { P.fx = 'waive'; P.target = null; P.tone = 'good'; break; } // the aura waived something: shown at the square (or on the token) with a MIỄN stamp
          P.fx = 'guard'; P.actor = Number.isInteger(st.by) ? st.by : null; P.target = st.s; P.tone = 'good'; break;
        case 'mailo': P.fx = 'flow'; P.actor = Number.isInteger(st.by) ? st.by : null; P.target = st.s; P.tone = 'good'; break;
        case 'dongsinh': P.fx = 'flow'; P.tone = 'good'; break;
        case 'tamlinh': P.fx = 'money'; P.tone = 'good'; break;
        case 'hoancot': P.fx = 'self'; P.tone = 'good'; break;
        case 'nhatban': case 'thienhang': P.fx = 'money'; P.tone = 'good'; break; // bank bonus (start / partial / again / group / bonus): money-in chime
        default: P.fx = P.money.length ? 'money' : 'note'; P.tone = 'good';
      }
      if (id === 'dieukhien' && what === 'server-roll') { P.fx = 'ctrlroll'; P.soft = true; P.tone = 'bad'; P.target = st.s; P.actor = Number.isInteger(st.by) ? st.by : null; P.money = []; P.left = Number.isInteger(st.left) ? st.left : null; } // UI-DK: one controlled throw: a quiet line + a padlock pulse on the dice, no banner
      if (id === 'mailo' || id === 'dongsinh') { const neg = P.money.find(e => e[1] < 0), pos = P.money.find(e => e[1] > 0); if (neg) P.actor = neg[0]; if (pos) P.target = pos[0]; }
      if (id === 'dongsinh' && P.money.length) P.fx = 'flow';
    } else if (out === 'end') {
      if (id === 'dieukhien' && what === 'ctrl') { P.fx = 'unmark'; P.soft = true; P.tone = 'info'; P.target = Number.isInteger(st.s) ? st.s : null; } // the mark is off: a quiet line, the badge goes
      else if (what === 'trap' || what === 'ward' || what === 'hot') P.fx = 'dissolve';
      else if (what === 'seal' || what === 'zen' || what === 'lock' || what === 'freeze') P.fx = 'unmark';
      else P.fx = 'note';
      if (!(id === 'dieukhien' && what === 'ctrl')) P.target = P.actor;
    }
    if (id === 'hoanno') hoannoPlan(P, st);
    P.label = known ? TABLE[id].label(st, o) : generic(st, o);
    if (out === 'effect' && id === 'cuucung' && what === 'hot') { // ENG-4 Sốt Đất: the stopper pays more. Good news for the owner (sound), the payer gets a red "+x% THUÊ" stamp, plus one stamp per ticket / discount that only worked in part (`eased`)
      P.tone = 'good'; P.gain = st.gain > 0 ? st.gain : 0; P.hot = HOT_PCT(st);
      P.stamps = [{ code: 'hot', text: '+' + P.hot + '% THUÊ', what: 'phí thuê Sốt Đất' }];
      if (Array.isArray(st.eased)) for (const k of st.eased) if (VOID_NAME[k]) P.stamps.push({ code: k, text: 'CÒN MỘT NỬA', what: VOID_NAME[k] });
      P.eased = Array.isArray(st.eased) ? st.eased.filter(k => VOID_NAME[k]) : [];
    }
    if (isInvis(st)) { // Tàng Hình: one stamp for the waived thing (MIỄN), `invis` tells the page to play it without a banner (the group toast says it)
      const w = WAIVE[st.waived];
      P.invis = true; P.waived = st.waived; P.stamps = [{ code: st.waived, text: w ? w[1] : 'MIỄN', what: WAIVE_TEXT(st) }];
    }
    if (out === 'end' && id === 'bequan' && what === 'zen') { P.soft = true; P.silent = false; P.tone = 'info'; } // the aura is over: a quiet line, no banner, no sound
    if (out === 'end' && id === 'cuucung' && what === 'hot') { // the mark left the square: a quiet toast (no banner, no sound); silent after a foe's stop (the effect step just said it)
      P.soft = true; P.silent = st.why === 'used'; P.tone = 'info';
    }
    if (out === 'effect' && id === 'cuucung' && what === 'ward' && Array.isArray(st.void) && st.void.length) { // legacy Miễn Trả Giá ward step (before ENG-4) cancelled something: one "VÔ HIỆU" stamp per item, bad news for the payer
      P.stamps = st.void.filter(k => VOID_NAME[k]).map(k => ({ code: k, text: 'VÔ HIỆU', what: VOID_NAME[k] }));
      P.kept = st.void.some(k => k === 'free' || k === 'half'); P.tone = 'bad'; P.gain = st.gain > 0 ? st.gain : 0;
    }
    if (out === 'effect' && id === 'thienhang' && Number.isFinite(st.base) && Number.isFinite(st.bonus) && st.bonus > 0) P.split = { base: st.base, bonus: st.bonus, src: st.src === 'card' ? 'card' : 'start' };
    if (out === 'effect' && id === 'nhatban' && typeof st.color === 'string' && st.color) P.color = st.color; // tint of the toast
    P.toast = toastOf(P, st, o);
    return P;
  }
  // legacy Miễn Trả Giá (now Sốt Đất, ENG-4): what the ward cancelled / eased (the step's `void` / `eased` codes)
  const VOID_NAME = { free: 'vé miễn phí', half: 'vé nửa giá', charm: 'bùa miễn phí của Lãng Tử', fairy: 'giảm giá của Cô Tiên', tourist: 'giảm giá của Du Khách' };
  const CARD_NAME = { pot: 'Quỹ Thuế', bday: 'Sinh nhật' };
  const splitText = P => P.split ? `gốc ${money(P.split.base)} + thưởng ${money(P.split.bonus)}` : '';
  // Hoãn Nợ (ENG-5 / ENG-5c): `interest` (loan / mortgage interest paused), `resume` (it runs again), `clear` (all repaid: the state is gone), `defer` (amt, left = own turns of grace), `paid` (how: 'auto' | 'manual'), `due` (the grace is over: the debt step follows), `expired` (the debt went with the seat)
  function HOANNO_WHAT(st) {
    const a = Number.isFinite(st.amt) ? ' ' + money(st.amt) : '';
    if (st.what === 'defer') return 'Hoãn nợ' + a + (Number.isInteger(st.left) && st.left > 0 ? ' (' + st.left + ' lượt)' : '');
    if (st.what === 'paid') return 'Trả nợ đã hoãn' + a;
    if (st.what === 'due') return 'Nợ hoãn tới hạn' + a;
    if (st.what === 'expired') return 'Nợ hoãn bị hủy';
    if (st.what === 'interest') return 'Tạm ngừng tính lãi' + (Number.isInteger(st.left) && st.left > 0 ? ' (' + st.left + ' lượt)' : '');
    if (st.what === 'resume') return 'Lãi chạy lại';
    if (st.what === 'clear') return 'Hết hoãn nợ';
    return 'Hoãn nợ';
  }
  // UI-HN: the look of each Hoãn Nợ step. use: a toast in the debt window (the `defer` step that follows has the banner), a banner in the turn window (no `defer` follows); defer: banner, good news for the holder;
  // interest / resume / expired / clear: one quiet toast line (no banner, no sound); paid: quiet toast + a coin chime (`coin`); due: banner + a red "TỚI HẠN" stamp, bad news (`tone: 'bad'`)
  function hoannoPlan(P, st) {
    P.target = null; P.tone = 'info';
    if (P.outcome === 'use') { P.fx = 'self'; P.tone = 'good'; P.soft = st.window !== 'turn'; return; }
    if (P.outcome !== 'effect') return;
    switch (st.what) {
      case 'defer': P.fx = 'self'; P.tone = 'good'; break;
      case 'interest': P.tone = 'good'; P.soft = true; break;
      case 'paid': P.tone = 'good'; P.soft = true; P.coin = true; break;
      case 'due': P.fx = 'self'; P.tone = 'bad'; P.stamps = [{ code: 'due', text: 'TỚI HẠN', what: 'nợ hoãn' + (Number.isFinite(st.amt) ? ' ' + money(st.amt) : '') }]; break;
      default: P.soft = true; // expired, resume, clear
    }
  }
  // the public deferral state of a seat (the `deferred` mark of the skill state): { amt (0 = nothing pending), to, why, left, turn }; left = the holder's own turns still to come before the one it falls due on (0 = it falls due at the start of the next one)
  function deferState(S, seat) {
    try {
      const P = S && S.pl && S.pl[seat], f = P && P.fx && P.fx.find(x => x.id === 'deferred');
      if (!f) return null;
      return { amt: f.amt > 0 ? f.amt : 0, to: Number.isInteger(f.to) ? f.to : -1, why: f.why || '', left: Math.max(0, f.turn - P.turns - 1), turn: f.turn };
    } catch (e) { return null; }
  }
  const leftTxt = k => (k > 0 ? 'còn ' + k + ' vòng' : 'tới hạn lượt sau');
  // chip of the player card while a fixed debt is pending: { text, tip } or null
  function deferChip(S, seat, o) {
    const d = deferState(S, seat);
    if (!d || !(d.amt > 0)) return null;
    const to = d.to >= 0 ? obj(o, d.to) || 'chủ nợ' : 'ngân hàng';
    return { text: 'Nợ hoãn ' + money(d.amt) + ' · ' + leftTxt(d.left), left: d.left,
      tip: 'Hoãn Nợ: khoản nợ ' + money(d.amt) + ' với ' + to + ' chưa bị trừ tiền, không tính lãi, không phải bán đất. Tự trả ở đầu lượt của người này khi đủ tiền, trả sớm được bất cứ lúc nào; ' + (d.left > 0 ? 'còn ' + d.left + ' lượt của họ rồi tới hạn.' : 'tới hạn ở đầu lượt kế tiếp của họ.') };
  }
  // chip on the loan / mortgage display while its interest is paused: { text, tip } (left = the grace left, same count as the debt chip)
  function pauseChip(S, seat) {
    const d = deferState(S, seat), left = d ? d.left : null;
    return { text: 'lãi tạm ngừng' + (left === null ? '' : ' · ' + (left > 0 ? 'còn ' + left : 'hết lượt sau')), left,
      tip: 'Hoãn Nợ: lãi khoản vay / thế chấp tạm ngừng' + (left === null ? '' : left > 0 ? ', còn ' + left + ' lượt của người vay' : ', hết ở đầu lượt kế tiếp của họ') + '; tiền gốc vẫn đến hạn như cũ, sau đó lãi chạy lại từ chỗ đã dừng.' };
  }
  const generic = (st, o) => (st && st.id ? nameOf(st.id, o) : 'Kỹ năng') + (st && st.outcome === 'end' ? ': kết thúc' : '');
  function toastOf(P, st, o) {
    const nm = nameOf(P.id, o);
    if (P.outcome === 'use') {
      if (P.id === 'cuucung' && !P.wasted && !st.blocked && !st.reflected && HOT_SQ(st, o)) return `${subj(o, st.s)} dùng ${nm}: ${HOT_SQ(st, o)} (+${Math.round(par('cuucung', 'rentUp', 0.5) * 100)}% phí cho khách đầu tiên)`;
      if (P.wasted) return `${nm} của ${subj(o, st.s)}: không có tác dụng`;
      if (st.blocked === 'shield') return `${nm} của ${subj(o, st.s)} bị khiên của ${obj(o, st.on)} chặn`;
      if (st.reflected || st.blocked === 'mirror') return `${nm} của ${subj(o, st.s)} bị ${obj(o, st.on)} phản lại`;
      if (P.id === 'dieukhien') { const k = Number.isInteger(st.left) && st.left > 0 ? st.left : par('dieukhien', 'turns', 1); return `${subj(o, st.s)} Điều Khiển ${obj(o, st.on)}: ${k > 1 ? k + ' lượt tung kế tiếp' : 'lượt tung kế tiếp'} do server tung`; } // UI-DK: the user's line
      const dur = USE_DUR(P.id); // moment 1 of the life-cycle: say how long the mark lasts
      const act = P.kind === 'mark-on-token' || P.kind === 'attack-card' || P.kind === 'steal' ? ` lên ${obj(o, st.on)}` : P.fx === 'place' && P.square !== null ? ' lên ' + (o && o.sq ? o.sq(P.square) : 'một ô') : '';
      return `${subj(o, st.s)} dùng ${nm}${act}${P.money.some(e => e[1] > 0) ? ': ' + P.label : dur ? ' (' + dur + ')' : ''}`;
    }
    if (P.outcome === 'effect') { // state WHO is affected (the step's `s` is not always the victim)
      const by = Number.isInteger(st.by) ? subj(o, st.by) : '';
      switch (P.id) {
        case 'dinhthan': if (st.what === 'frozen') { // moment 2: every skipped turn says how many are left; the last one says the freeze is over
          const k = Number.isInteger(st.left) && st.left >= 0 ? st.left : o && o.left ? o.left(st) : null; // the engine's `left` wins, the page's own count is the fallback
          return `${nm}: ${subj(o, st.s)} bị đóng băng, bỏ qua lượt` + (k === null || k === undefined ? '' : k > 0 ? ` (còn ${k})` : ' (lượt cuối, hết đóng băng)');
        } break;
        case 'bequan':
          if (st.what === 'invisible') return `${nm}: ${subj(o, st.s)} ${P.label}${st.waived === 'rent' || st.waived === 'toll' || st.waived === 'trap' || st.waived === 'takeover' ? (HOT_SQ(st, o) ? ' ở ' + HOT_SQ(st, o) : '') : ''}`;
          if (st.what === 'zen') return `${nm}: ${subj(o, st.s)} không bị mất tiền vì kỹ năng của ${by || 'đối thủ'}`; break;
        case 'tietlo': return `${nm}: lương của ${obj(o, st.s)} bị cắt, ${by || 'đối thủ'} nhận ${money(gain(st))}`;
        case 'diavong': return `${nm}: ${subj(o, st.s)} dính bẫy của ${by || 'đối thủ'}`;
        case 'tauhoa': return `${nm} của ${subj(o, st.s)}: ${obj(o, st.on)} trả thuê tăng ×${num(par('tauhoa', 'rentMult', 1.2))}`;
        case 'cuucung': {
          if (st.what === 'hot') return `${nm}: ${obj(o, st.on)} trả ${P.label}${HOT_SQ(st, o) ? ' ở ' + HOT_SQ(st, o) : ''}` + (P.eased && P.eased.length ? `; ${P.eased.map(k => VOID_NAME[k]).join(', ')} chỉ còn một nửa tác dụng` : '');
          if (!P.stamps || !P.stamps.length) return `${nm} của ${subj(o, st.s)}: ${obj(o, st.on)} phải trả đủ giá`;
          return `${nm} của ${subj(o, st.s)}: vô hiệu ${P.stamps.map(x => x.what).join(', ')}, ${obj(o, st.on)} phải trả đủ giá` + (P.gain ? ` (thêm ${money(P.gain)})` : '') + (P.kept ? ', vé được giữ lại' : '');
        }
        case 'phongtoa': if (st.what === 'lock') return `${nm}: ${subj(o, st.s)} bị khóa đầu tư (${(LOCK_MODE[st.mode] || '').replace('Bị khóa: ', '') || 'không được mua, xây'})`; break;
        case 'tamlinh': return `${nm} của ${subj(o, st.s)}: ${obj(o, st.on)} nhận ${money(gain(st))}`;
        case 'dongsinh': { // a lossy transfer (FB1): say what the helper pays AND what the teammate gets when they differ
          // ENG-6: `dir: 'back'` is the holder's own aid: s (the holder) RECEIVES and `on` (the teammate) pays; without `dir` s pays and `on` receives
          const give = P.money.filter(e => e[1] < 0).reduce((a, e) => a - e[1], 0), got = gain(st), back = st.dir === 'back', payer = back ? st.on : st.s, taker = back ? st.s : st.on;
          if (give > 0 && got > 0 && give !== got) return `${nm}: ${subj(o, payer)} chi ${money(give)}, ${obj(o, taker)} nhận ${money(got)}`;
          return `${nm}: ${subj(o, payer)} viện trợ ${money(Math.max(0, ...P.money.map(e => Math.abs(e[1]))))} cho ${obj(o, taker)}`;
        }
        case 'nhatban': { // the colour group is named from the step (`gname`), else from the page's lookup, else "một nhóm màu"
          const gn = groupName(st, o), grp = gn ? 'nhóm ' + gn : 'một nhóm màu';
          return `${nm}: ${subj(o, st.s)} ${st.what === 'partial' ? 'thiếu một ô là đủ ' + grp : st.what === 'again' ? 'lại gom đủ ' + grp : 'gom đủ ' + grp}, ngân hàng thưởng ${money(gain(st))}`;
        }
        case 'thienhang':
          if (P.split) return P.split.src === 'card' ? `${nm}: ${subj(o, st.s)} nhận ${CARD_NAME[st.from] ? 'thẻ ' + CARD_NAME[st.from] : 'tiền thẻ'}, ${splitText(P)}` : `${nm}: ${subj(o, st.s)} qua Bắt Đầu, lương ${splitText(P)}`;
          if (st.what === 'start') return `${nm}: ${subj(o, st.s)} qua Bắt Đầu, ngân hàng thưởng thêm ${money(gain(st))} lương`; break;
        case 'hoanno': {
          const a = Number.isFinite(st.amt) ? ' ' + money(st.amt) : '', to = Number.isInteger(st.creditor) && st.creditor >= 0 ? obj(o, st.creditor) : 'ngân hàng';
          if (st.what === 'defer') return `${nm}: ${subj(o, st.s)} được hoãn khoản nợ${a} với ${to}` + (Number.isInteger(st.left) && st.left > 0 ? `, còn ${st.left} lượt để trả` : '');
          if (st.what === 'paid') return `${nm}: ${subj(o, st.s)} trả xong khoản nợ đã hoãn${a} cho ${to}`;
          if (st.what === 'due') return `${nm}: khoản nợ đã hoãn${a} của ${subj(o, st.s)} tới hạn, phải trả ngay`;
          if (st.what === 'expired') return `${nm}: khoản nợ đã hoãn${a} của ${subj(o, st.s)} bị hủy`;
          if (st.what === 'interest') return `${nm}: lãi vay và lãi thế chấp của ${subj(o, st.s)} tạm ngừng` + (Number.isInteger(st.left) && st.left > 0 ? `, ${st.left} lượt` : '');
          if (st.what === 'resume') return `${nm}: lãi của ${subj(o, st.s)} chạy lại`;
          if (st.what === 'clear') return `${nm}: ${subj(o, st.s)} đã trả hết nợ hoãn`;
        } break;
        case 'dieukhien': if (st.what === 'server-roll') return `Server tung thay ${obj(o, st.s)}` + (Number.isInteger(st.left) && st.left > 1 ? ` (còn ${st.left} lượt tung)` : ''); break;
        case 'mailo': return `${nm}: ${subj(o, st.s)} trả ${obj(o, st.by)} ${money(gain(st))} phí qua đường`;
      }
    }
    if (P.outcome === 'end' && P.id === 'cuucung') return `${nm} của ${subj(o, st.s)}${HOT_SQ(st, o) ? ' (' + HOT_SQ(st, o) + ')' : ''}: ${P.label}`;
    if (P.outcome === 'end' && END_LINE[st.what]) return `${nm}: ${subj(o, st.s)} ${END_LINE[st.what]}${st.why === 'lap' ? ' (qua Xuất phát)' : ''}`; // moment 3
    return P.label === nm ? nm : `${nm}: ${P.label}`;
  }
  const END_LINE = { freeze: 'hết bị đóng băng', lock: 'hết bị khóa đầu tư', seal: 'hết bị khóa kỹ năng', ctrl: 'hết bị điều khiển', zen: 'hết tàng hình', shield: 'hết khiên', mirror: 'hết gương', fullSale: 'hết bán đúng giá', rentUp: 'hết tăng thuê', salaryCut: 'hết bị cắt lương' };
  // how long a freshly placed mark lasts (a param of the skill): used in the "applied" line
  function USE_DUR(id) {
    if (id === 'dinhthan' || id === 'phongtoa') { const k = par(id, 'turns', 0); return k ? `${k} lượt` : ''; }
    if (id === 'bequan') return 'lượt đi này không dính bẫy, thuế, tiền thuê, không bốc thẻ';
    if (id === 'phongan') { const k = par(id, 'maxRounds', 0); return k ? `tối đa ${k} vòng, hoặc tới khi qua Xuất phát` : ''; }
    return '';
  }
  // instantaneous effects leave no engine mark: the page shows a transient "recently affected" badge on these seats' cards (lifetime: one round)
  // -> [{ seat, skill, text, hostile }]
  function recent(st, o) {
    const P = plan(st, o), nm = nameOf(P.id, o), out = [];
    if (P.quiet) return out;
    if (P.outcome !== 'use' && !(P.outcome === 'effect' && (P.id === 'tamlinh' || P.id === 'dongsinh'))) return out;
    if (P.outcome === 'use') {
      if (P.fx === 'guard' && P.target !== null) out.push({ seat: P.target, skill: P.id, text: 'đã chặn ' + nm });
      else if (P.fx === 'reflect' && P.target !== null) { out.push({ seat: P.target, skill: P.id, text: 'đã phản ' + nm }); if (P.actor !== null) out.push({ seat: P.actor, skill: P.id, text: 'bị phản ' + nm, hostile: true }); }
      else if (P.fx === 'steal' && P.target !== null) out.push({ seat: P.target, skill: P.id, text: st.n === 0 ? 'không bị mất thẻ' : 'bị lấy ' + (st.n || 1) + ' thẻ', hostile: st.n !== 0 });
      else if (P.fx === 'swap' && P.target !== null) out.push({ seat: P.target, skill: P.id, text: P.id === 'dihinh' ? 'bị đổi chỗ' : 'đồng đội nhảy tới', hostile: P.id === 'dihinh' });
      else if (P.id === 'songlong' && P.target !== null) out.push({ seat: P.target, skill: P.id, text: 'nhận khiên' });
    } else if (P.target !== null) out.push({ seat: P.target, skill: P.id, text: P.id === 'dongsinh' ? 'được viện trợ' : 'nhận chia lộc' });
    return out;
  }
  const label = (st, o) => plan(st, o).label;
  const toast = (st, o) => plan(st, o).toast;

  // ── persisted indicators ──
  // marks drawn on a token / card. glyph = a text symbol (shape cue next to the icon), text = 2-4 letter tag
  const MARKS = Object.freeze({
    freeze:    Object.freeze({ skill: 'dinhthan', glyph: '❄', text: 'BĂNG', tip: 'không được tung xúc xắc', until: 'hết lượt bị băng cuối cùng' }),
    lock:      Object.freeze({ skill: 'phongtoa', glyph: '🔒', text: 'KHÓA', tip: 'không được mua, xây, nâng cấp, mua lại', until: 'hết lượt khóa cuối cùng' }),
    zen:       Object.freeze({ skill: 'bequan', glyph: '◌', text: 'TÀNG HÌNH', tip: 'đi như thường nhưng không dính bẫy, phí đường, thuế, tiền thuê; không bốc thẻ, không mua lại đất người khác', until: 'hết lượt đi này' }),
    seal:      Object.freeze({ skill: 'phongan', glyph: '⛔', text: 'ẤN', tip: 'không dùng được kỹ năng', until: 'qua Xuất phát hoặc hết số vòng bàn' }),
    shield:    Object.freeze({ skill: 'songlong', glyph: '🛡', text: 'KHIÊN', tip: 'chặn đòn tấn công đơn kế tiếp', until: 'khi chặn một đòn' }),
    mirror:    Object.freeze({ skill: 'cankhon', glyph: '◈', text: 'GƯƠNG', tip: 'bật ngược đòn tấn công đơn kế tiếp', until: 'khi phản một đòn' }),
    rentUp:    Object.freeze({ skill: 'tauhoa', glyph: '▲', text: '×' + num(par('tauhoa', 'rentMult', 1.2)), tip: 'Lần trả thuê kế tiếp bị tăng', until: 'sau lần trả thuê kế tiếp' }),
    fullSale:  Object.freeze({ skill: 'hoancot', glyph: '$', text: '100%', tip: 'đất bán trong khoản nợ này được 100% vốn', until: 'hết khoản nợ này' }),
    ctrl:      Object.freeze({ skill: 'dieukhien', glyph: '🔒', text: 'ĐIỀU KHIỂN', tip: 'lực tung bị khóa: máy tung ngẫu nhiên thay trong các lượt tung được ghi', until: 'hết số lượt tung bị điều khiển' }),
    salaryCut: Object.freeze({ skill: 'tietlo', glyph: '✂', text: 'LƯƠNG', tip: 'Lương Xuất phát kế tiếp bị cắt', until: 'sau lần nhận lương kế tiếp' }),
  });
  const SQUARE_KINDS = Object.freeze({ trap: { skill: 'diavong', glyph: '⚠', text: 'BẪY' }, ward: { skill: 'cuucung', glyph: '♨', text: 'NÓNG' } });
  const MARK_OF = Object.freeze({ phongtoa: 'lock', dinhthan: 'freeze', phongan: 'seal', dieukhien: 'ctrl', tauhoa: 'rentUp', tietlo: 'salaryCut' }); // placed on the target (or the attacker when reflected)

  const emptyView = () => ({ marks: [], traps: {}, wards: {} });
  // the live view of a state: marks of every seat, traps and wards that can still act. o.live(kind, i, entry) -> bool decides stale entries (the page passes the engine's squareEffectOf)
  function viewFromState(S, o) {
    const V = emptyView();
    if (!S || !Array.isArray(S.pl)) return V;
    S.pl.forEach((P, s) => {
      const n = {};
      for (const f of P.fx || []) {
        if (!MARKS[f.id]) continue;
        if (f.id === 'seal' && !(S.round < f.untilRound)) continue;
        n[f.id] = (n[f.id] || 0) + 1;
      }
      for (const id of Object.keys(n)) V.marks.push(id === 'shield' ? { s, id, n: n[id] } : { s, id });
    });
    for (const [tbl, key] of [['traps', 'trap'], ['wards', 'ward']]) {
      for (const i of Object.keys(S[tbl] || {})) {
        const e = S[tbl][i];
        if (o && o.live && !o.live(key, +i, e)) continue;
        V[tbl][i] = { owner: e.owner };
      }
    }
    return V;
  }
  const cloneView = V => ({ marks: V.marks.map(m => Object.assign({}, m)), traps: Object.assign({}, V.traps), wards: Object.assign({}, V.wards) });
  const hasMark = (V, s, id) => V.marks.some(m => m.s === s && m.id === id);
  function addMark(V, s, id, n) {
    if (!Number.isInteger(s)) return;
    const m = V.marks.find(x => x.s === s && x.id === id);
    if (id === 'shield') { if (m) m.n += n || 1; else V.marks.push({ s, id, n: n || 1 }); return; }
    if (!m) V.marks.push({ s, id });
  }
  function dropMark(V, s, id) {
    const k = V.marks.findIndex(x => x.s === s && x.id === id);
    if (k < 0) return;
    const m = V.marks[k];
    if (id === 'shield' && m.n > 1) m.n--; else V.marks.splice(k, 1);
  }
  // advance a view by one step (mutates and returns it). truth = the state AFTER the whole turn (optional): it only settles the "does a mark stay?" cases
  function applyStep(V, st, truth) {
    if (!st || st.k !== 'skill' || isRecharge(st)) return V;
    st = norm(st);
    const id = st.id, s = st.s, out = st.outcome;
    const truthHas = (seat, mark) => !!(truth && truth.some(m => m.s === seat && m.id === mark));
    if (out === 'use') {
      const on = st.on;
      if (st.blocked === 'shield' && st.reflected) { dropMark(V, on, 'mirror'); dropMark(V, s, 'shield'); return V; } // mirror turned it back, the user's own shield took it
      if (st.blocked === 'shield') { dropMark(V, on, 'shield'); return V; }
      if (st.reflected || st.blocked === 'mirror') {
        dropMark(V, on, 'mirror');
        if (MARK_OF[id] && !st.wasted) addMark(V, s, MARK_OF[id]);   // the effect is turned back on the user
        return V;
      }
      if (st.wasted) return V;
      if (MARK_OF[id]) addMark(V, on, MARK_OF[id]);
      else if (id === 'bequan') addMark(V, s, 'zen');
      else if (id === 'cankhon') addMark(V, s, 'mirror');
      else if (id === 'songlong') { addMark(V, s, 'shield', par('songlong', 'shields', 1)); if (Number.isInteger(on) && on !== s) addMark(V, on, 'shield', par('songlong', 'shields', 1)); }
      else if (id === 'diavong' && Number.isInteger(st.i)) V.traps[st.i] = { owner: s };
      else if (id === 'cuucung' && Number.isInteger(st.i)) V.wards[st.i] = { owner: s };
    } else if (out === 'effect') {
      if (id === 'hoancot' && st.what === 'fullSale') addMark(V, s, 'fullSale');
      else if (id === 'diavong' && Number.isInteger(st.i)) delete V.traps[st.i];            // the trap fired and is used up
      else if (id === 'tauhoa') dropMark(V, st.on, 'rentUp');
      else if (id === 'tietlo') dropMark(V, s, 'salaryCut');
      else if (id === 'dinhthan' && st.what === 'frozen' && !truthHas(s, 'freeze')) dropMark(V, s, 'freeze');
    } else if (out === 'end') {
      if (st.what === 'trap' && Number.isInteger(st.i)) delete V.traps[st.i];
      else if ((st.what === 'ward' || st.what === 'hot') && Number.isInteger(st.i)) delete V.wards[st.i];
      else if (MARKS[st.what]) dropMark(V, s, st.what);
    }
    return V;
  }
  // the exact inverse of applyStep for ONE step (used by rewind). The page builds the view of the state BEFORE a turn from the state after it, then plays the steps forward
  function unapplyStep(V, st) {
    if (!st || st.k !== 'skill' || isRecharge(st)) return V;
    st = norm(st);
    const id = st.id, s = st.s, out = st.outcome;
    if (out === 'use') {
      const on = st.on;
      if (st.blocked === 'shield' && st.reflected) { addMark(V, on, 'mirror'); addMark(V, s, 'shield'); return V; }
      if (st.blocked === 'shield') { addMark(V, on, 'shield'); return V; }
      if (st.reflected || st.blocked === 'mirror') { addMark(V, on, 'mirror'); if (MARK_OF[id] && !st.wasted) dropMark(V, s, MARK_OF[id]); return V; }
      if (st.wasted) return V;
      if (MARK_OF[id]) dropMark(V, on, MARK_OF[id]);
      else if (id === 'bequan') dropMark(V, s, 'zen');
      else if (id === 'cankhon') dropMark(V, s, 'mirror');
      else if (id === 'songlong') { const k = par('songlong', 'shields', 1); for (let q = 0; q < k; q++) { dropMark(V, s, 'shield'); if (Number.isInteger(on) && on !== s) dropMark(V, on, 'shield'); } }
      else if (id === 'diavong' && Number.isInteger(st.i)) delete V.traps[st.i];
      else if (id === 'cuucung' && Number.isInteger(st.i)) delete V.wards[st.i];
    } else if (out === 'effect') {
      if (id === 'hoancot' && st.what === 'fullSale') dropMark(V, s, 'fullSale');
      else if (id === 'diavong' && Number.isInteger(st.i) && Number.isInteger(st.by)) V.traps[st.i] = { owner: st.by };
      else if (id === 'tauhoa') addMark(V, st.on, 'rentUp');
      else if (id === 'tietlo') addMark(V, s, 'salaryCut');
      else if (id === 'dinhthan' && st.what === 'frozen') addMark(V, s, 'freeze');
    } else if (out === 'end') {
      if (st.what === 'trap' && Number.isInteger(st.i)) V.traps[st.i] = { owner: s };
      else if ((st.what === 'ward' || st.what === 'hot') && Number.isInteger(st.i)) V.wards[st.i] = { owner: s };
      else if (MARKS[st.what]) addMark(V, s, st.what);
    }
    return V;
  }
  // rewind(viewAfter, steps) -> a NEW view: the indicators as they were before `steps` (a turn's steps, in order) happened
  function rewind(V, steps) {
    const W = cloneView(V);
    for (let k = (steps || []).length - 1; k >= 0; k--) unapplyStep(W, steps[k]);
    return W;
  }
  // remaining life of a mark: { n, unit } (n = turns / rounds left, null when it ends by an event, not by time). Engine data: S.pl[seat].fx / S.round
  function markLeft(m, S, seat) {
    try {
      const P = S && S.pl && S.pl[seat], f = P && P.fx.find(x => x.id === m.id);
      if (!f) return { n: null, unit: '' };
      if (m.id === 'freeze' || m.id === 'lock' || m.id === 'zen') { const last = f.last === undefined ? f.turn : f.last; return { n: Math.max(1, last - P.turns + (P.turns >= f.turn ? 1 : 0)), unit: 'lượt' }; }
      if (m.id === 'ctrl') return { n: Math.max(1, Number.isInteger(f.left) ? f.left : 1), unit: 'lượt' };   // Điều Khiển: throwing turns still to cover (the engine's `left`)
      if (m.id === 'seal') return { n: Math.max(1, f.untilRound - S.round), unit: 'vòng' };
    } catch (e) { /* no state: no number */ }
    return { n: null, unit: '' };
  }
  // cooldown(S, seat, id) -> the public recharge state of a recharging skill, or null (no state / not a recharging skill): { cap, held, next, wait, text, tip }
  //   cap = charges the skill holds when full, held = charges ready now, next = table round the next missing charge returns (null when full), wait = rounds until then (>= 1;
  //   the engine already halves the wait from round 20: this only reads S.pl[seat].rc and S.round). text = the badge: '⏳ N' while a charge is missing, 'k/cap' when full of a
  //   multi-use skill, '' when a single-use skill is ready. tip = 'hồi sau N vòng' (+ ', còn k/cap lượt' for a multi-use skill) / '' when there is nothing to say.
  function cooldown(S, seat, id) {
    try {
      const P = S && S.pl && S.pl[seat], d = SK && SK.REGISTRY && SK.REGISTRY.byId[id];
      if (!P || !d || d.limit.per !== 'recharge') return null;
      const cap = d.limit.n, e = P.rc && P.rc[id], miss = e ? e.q.length : 0, held = Math.max(0, cap - miss);
      const next = SK.nextCharge(S, seat, id), wait = next === null ? null : Math.max(1, next - S.round);
      const k = cap > 1 ? `còn ${held}/${cap} lượt` : '';
      const tip = wait === null ? k : `hồi sau ${wait} vòng` + (k ? ', ' + k : '');
      return { cap, held, next, wait, text: wait !== null ? '⏳ ' + wait : cap > 1 ? `${held}/${cap}` : '', tip };
    } catch (e) { return null; }
  }
  // short text shown on the card badge next to the glyph ("2 lượt", "3 vòng"; '' for marks that end by an event)
  function markShort(m, S, seat) { const L = markLeft(m, S, seat); return L.n === null ? '' : L.n + ' ' + L.unit; }
  // tooltip of a mark with the remaining duration and the rule that ends it
  function markTip(m, S, seat) {
    const info = MARKS[m.id];
    if (!info) return '';
    const nm = nameOf(info.skill, null), L = markLeft(m, S, seat);
    const left = L.n === null ? '' : `, còn ${L.n} ${L.unit}`;
    return `${nm}: ${info.tip}${m.id === 'shield' && m.n > 1 ? ` (×${m.n})` : ''}${left}; hết khi: ${info.until}`;
  }
  function squareTip(kind, i, e, S) {
    const q = SQUARE_KINDS[kind];
    if (!q) return '';
    let left = '';
    try { const P = S.pl[e.owner], f = S[kind === 'trap' ? 'traps' : 'wards'][i]; if (f && P && Number.isFinite(f.until)) { const k = Math.max(1, f.until - P.laps); left = `, còn ${k} vòng (tới khi chủ qua Xuất phát)`; } } catch (er) { left = ''; }
    return `${nameOf(q.skill, null)}: ${kind === 'trap' ? 'đối thủ đi ngang có thể bị chặn lại' : `ô nóng: đối thủ đầu tiên dừng ở đây trả thêm ${Math.round(par('cuucung', 'rentUp', 0.5) * 100)}% phí thuê (vé và giảm giá chỉ còn một nửa tác dụng), rồi ô nguội`}${left}`;
  }

  return { KINDS, TABLE: Object.freeze(TABLE), recent, waiveLine, WAIVE_TEXT, MARKS, SQUARE_KINDS, MARK_OF, plan, label, toast, viewFromState, applyStep, unapplyStep, rewind, cloneView, emptyView, markTip, cooldown, markLeft, markShort, squareTip, deferState, deferChip, pauseChip, has: id => !!TABLE[id], ids: () => Object.keys(TABLE) };
});
