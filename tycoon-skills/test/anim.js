// Skill animations as data (tycoon-skills/anim.js, roadmap U2): the table covers the 25 skills, every outcome of every skill step has a plan (no silent step),
// texts are plain Vietnamese without the Han-Viet names, and the persisted indicators (view of marks / traps / wards) follow the real engine step by step:
// in all-computer games with skills, rewind(view after a turn, its steps) equals the view before it and playing the steps forward gives the view after it.
//   node tycoon-skills/test/anim.js
'use strict';
const path = require('path');
const A = require(path.join(__dirname, '..', 'anim.js'));
const I = require(path.join(__dirname, '..', 'icons.js'));
const K = require(path.join(__dirname, '..', 'skills.js'));
const { runGame, botSeats } = require(path.join(__dirname, '..', '..', 'balance', 'runner.js'));
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; if (bad <= 40) console.log('FAIL', m); } };
const R = K.REGISTRY, ids = R.ids;

// 1. the table covers the registry exactly
ok(JSON.stringify(Object.keys(A.TABLE).sort()) === JSON.stringify([...ids].sort()), 'TABLE keys equal the registry ids (27)');
ok(Object.keys(A.TABLE).length === 27, '27 entries (ENG-5: Hoãn Nợ, ENG-7: Điều Khiển)');
for (const id of ids) {
  const e = A.TABLE[id];
  ok(e && A.KINDS.includes(e.kind) && e.kind !== 'generic', `${id}: kind ${e && e.kind} is a known kind`);
  ok(e && typeof e.label === 'function', `${id}: label is a function`);
}
const kinds = new Set(Object.values(A.TABLE).map(e => e.kind));
for (const k of ['attack-card', 'mark-on-token', 'steal', 'swap', 'move', 'dice', 'self-buff', 'passive-money', 'square-marker', 'shield', 'mirror', 'debt']) ok(kinds.has(k), 'kind used: ' + k);

// 2. every outcome of every skill has a plan with text
const names = { who: s => (s === 0 ? 'Bạn' : 'Yến'), sq: i => 'Ô ' + i, name: id => I.info(id).nameVi };
const variants = id => [
  { outcome: 'use' }, { outcome: 'use', on: 1 }, { outcome: 'use', on: 1, blocked: 'shield' }, { outcome: 'use', on: 1, blocked: 'mirror', reflected: true }, { outcome: 'use', on: 1, wasted: true },
  { outcome: 'use', on: 1, i: 5, n: 2, d: [3, 4], card: 'free', money: [[0, 300]] }, { outcome: 'use', on: 1, n: 0 },
  { outcome: 'effect', by: 1, i: 5, on: 1, what: 'trap', money: [[0, -100], [1, 100]] }, { outcome: 'effect', what: 'group', n: 2, money: [[0, 600]] }, { outcome: 'effect', what: 'frozen', by: 1 },
  { outcome: 'effect', what: 'lock', by: 1, i: 4, mode: 'buy' }, { outcome: 'effect', what: 'zen', by: 1 }, { outcome: 'effect', what: 'rentUp', on: 1, i: 5 }, { outcome: 'effect', what: 'aid', on: 1, money: [[0, -50], [1, 50]] },
  { outcome: 'end', what: 'trap', i: 5, why: 'lap' }, { outcome: 'end', what: 'trap', i: 5, why: 'owner' }, { outcome: 'end', what: 'ward', i: 5, why: 'bankrupt' }, { outcome: 'end', what: 'seal', why: 'round' },
  { outcome: 'effect', what: 'recharge', n: 1 }, { outcome: 'trigger', what: 'recharge', n: 2, on: 1, by: 1, money: [[0, 300]] },
  { outcome: 'end', what: 'zen', why: 'turn' }, { outcome: 'end', what: 'lock', why: 'turn' }, { outcome: 'end', what: 'fullSale', why: 'paid' }, { outcome: 'weird', what: 'nothing' },
].map(v => Object.assign({ k: 'skill', id, s: 0 }, v));
let plans = 0;
for (const id of ids) for (const st of variants(id)) {
  const P = A.plan(st, names);
  plans++;
  ok(P && typeof P.fx === 'string' && A.TABLE[id].kind === P.kind, `${id} ${st.outcome}: plan has fx and the table kind`);
  ok(typeof P.label === 'string' && P.label.trim().length > 0 && typeof P.toast === 'string' && P.toast.trim().length > 0, `${id} ${st.outcome}/${st.what || st.blocked || ''}: label and toast are not empty`);
  ok(P.label.length <= 60 && P.toast.length <= 110, `${id}: texts are short (${P.label.length}/${P.toast.length})`);
  const hv = I.info(id).name;
  ok(!P.label.includes(hv) && !P.toast.includes(hv), `${id}: no Han-Viet name in the texts`);
  ok(!/[<>]/.test(P.label + P.toast), `${id}: plain text only`);
}
// outcomes: blocked / reflected / wasted / use / effect / end pick the matching fx
const f = (id, v) => A.plan(Object.assign({ k: 'skill', id, s: 0, outcome: 'use', on: 1 }, v), names).fx;
{ const pl = id => A.plan({ k: 'skill', id, s: 0, outcome: 'use', on: 1 }, names); ok(pl('tamhuu').link === true && !pl('dihinh').link, 'U2-g: only Hội Quân asks for the link line between the two seats'); }
ok(f('tauhoa', {}) === 'attack' && f('tauhoa', { blocked: 'shield' }) === 'guard' && f('tauhoa', { blocked: 'mirror', reflected: true }) === 'reflect' && f('tauhoa', { wasted: true }) === 'note', 'attack / guard / reflect / wasted');
ok(f('dieuthu', {}) === 'steal' && f('dihinh', {}) === 'swap' && f('tamhuu', {}) === 'swap' && f('sucdia', { n: 2 }) === 'move' && f('thoikhong', { d: [1, 2] }) === 'dice' && f('diavong', { i: 3 }) === 'place', 'steal / swap / move / dice / place');
ok(f('bequan', {}) === 'self' && f('cankhon', {}) === 'self' && f('songlong', {}) === 'self' && f('hoathach', { money: [[0, 150]] }) === 'money', 'self / money');
ok(f('diavong', { outcome: 'effect' }) === 'fire' && f('diavong', { outcome: 'end', what: 'trap', i: 3 }) === 'dissolve' && f('phongan', { outcome: 'end', what: 'seal' }) === 'unmark', 'fire / dissolve / unmark');
// generic fallback: an unknown id and an unknown outcome still get a plan and a text
{
  const P = A.plan({ k: 'skill', id: 'zzz', s: 2, outcome: 'whatever' }, names), Q = A.plan({}, names), R2 = A.plan(null, null);
  ok(P.kind === 'generic' && P.fx === 'note' && P.label && P.toast, 'unknown id: generic note');
  ok(Q && Q.fx === 'note' && R2 && R2.fx === 'note', 'empty / null step: still a plan');
}
// label of the rent skill follows the registry number (no typed number)
ok(A.label({ k: 'skill', id: 'tauhoa', s: 0, outcome: 'use', on: 1 }, names).includes('1,2'), 'Tăng Giá Thuê label shows the registry multiplier (1,2)');
ok(A.toast({ k: 'skill', id: 'tauhoa', s: 0, outcome: 'use', on: 1 }, names).startsWith('Bạn dùng Tăng Giá Thuê'), 'toast: "Bạn dùng <nameVi>"');

// effect sentences name the victim explicitly (the step's `s` is not always the victim)
{
  const T = st => A.toast(Object.assign({ k: 'skill', outcome: 'effect' }, st), names);
  ok(/Bạn dính bẫy của Yến/.test(T({ id: 'diavong', s: 0, by: 1, what: 'trap', i: 5 })), 'trap effect: the victim (s) and the owner (by) are explicit');
  ok(/Yến bị đóng băng/.test(T({ id: 'dinhthan', s: 1, by: 0, what: 'frozen' })), 'frozen: the frozen seat is named');
  ok(/lương của bạn bị cắt, Yến nhận \$200/.test(T({ id: 'tietlo', s: 0, by: 1, money: [[1, 200]] })), 'salary cut: victim and receiver');
  ok(T({ id: 'dongsinh', s: 1, on: 0, what: 'aid', money: [[1, -300], [0, 220]] }) === 'Viện Trợ Đồng Đội: Yến chi $300, bạn nhận $220', 'Viện Trợ (lossy, FB1): the toast states what is paid and what arrives: ' + T({ id: 'dongsinh', s: 1, on: 0, what: 'aid', money: [[1, -300], [0, 220]] }));
  ok(/Yến viện trợ \$50 cho bạn/.test(T({ id: 'dongsinh', s: 1, on: 0, what: 'aid', money: [[1, -50], [0, 50]] })), 'Viện Trợ without a loss keeps the one-amount sentence');
  // ENG-6 reverse aid (`dir: 'back'`): s is the holder who RECEIVES, `on` is the teammate who pays; the sentence, the flow and the "được viện trợ" line follow the money, not `s`
  { const bk = { id: 'dongsinh', s: 0, on: 1, what: 'aid', dir: 'back', money: [[1, -300], [0, 220]] }, full = Object.assign({ k: 'skill', outcome: 'effect' }, bk), P = A.plan(full, names), rc = A.recent(full, names);
    ok(T(bk) === 'Viện Trợ Đồng Đội: Yến chi $300, bạn nhận $220', 'reverse aid (lossy): the teammate pays, the holder receives: ' + T(bk));
    ok(/Yến viện trợ \$50 cho bạn/.test(T({ id: 'dongsinh', s: 0, on: 1, what: 'aid', dir: 'back', money: [[1, -50], [0, 50]] })), 'reverse aid without a loss: the payer is `on`');
    ok(P.actor === 1 && P.target === 0 && P.fx === 'flow', `reverse aid: the money flows from the payer (on) to the holder (s): actor ${P.actor}, target ${P.target}, fx ${P.fx}`);
    ok(rc.length === 1 && rc[0].seat === 0 && rc[0].text === 'được viện trợ', 'reverse aid: the holder is the one who was helped: ' + JSON.stringify(rc)); }
  ok(/Yến không bị mất tiền/.test(T({ id: 'bequan', s: 1, by: 0, what: 'zen' })), 'zen: the protected seat is named');
  ok(!/phong ấn|Phong ấn|trận|Trận|TRẬN/.test(ids.map(id => A.label({ k: 'skill', id, s: 0, outcome: 'use', on: 1 }, names) + A.label({ k: 'skill', id, s: 0, outcome: 'end', what: 'ward', why: 'lap' }, names)).join(' ') + A.SQUARE_KINDS.ward.text), 'texts use the nameVi vocabulary (Khóa Kỹ Năng, Miễn Trả Giá), no Phong ấn / trận');
}
// P1 recharge steps ({ outcome: 'effect', what: 'recharge', n }): a quiet "usable again" note for every skill, never the skill's activation / trigger
for (const id of ids) {
  const st = { k: 'skill', id, s: 1, outcome: 'effect', what: 'recharge', n: 1 }, P = A.plan(st, names), nm = I.info(id).nameVi;
  ok(P.fx === 'ready' && P.quiet === true && P.kind === A.TABLE[id].kind && P.outcome === 'effect', `${id} recharge: fx ready, quiet`);
  ok(P.actor === 1 && P.target === null && P.money.length === 0 && P.tone === 'info', `${id} recharge: no target, no money, neutral tone`);
  ok(P.label === 'Dùng lại được' && P.toast === `${nm}: Yến dùng lại được` && A.label(st, names) === P.label && A.TABLE[id].label(st, names) === P.label, `${id} recharge: label / toast say "usable again" (${P.toast})`);
  ok(A.recent(st, names).length === 0, `${id} recharge: no "recently affected" badge`);
  const V = A.emptyView(); V.marks.push({ s: 1, id: 'salaryCut' }, { s: 1, id: 'freeze' }, { s: 0, id: 'rentUp' }); V.traps[5] = { owner: 1 }; V.wards[6] = { owner: 1 };
  const before = JSON.stringify(V);
  ok(JSON.stringify(A.applyStep(V, Object.assign({ i: 5, on: 0, by: 0 }, st), [])) === before && JSON.stringify(A.unapplyStep(V, Object.assign({ i: 5, on: 0, by: 0 }, st))) === before && JSON.stringify(A.rewind(V, [st])) === before, `${id} recharge: the view of marks / traps / wards is untouched (forward and rewind)`);
}
ok(A.toast({ k: 'skill', id: 'tietlo', s: 0, outcome: 'effect', what: 'recharge', n: 1 }, names) === 'Chặn Lương: Bạn dùng lại được' && !/cắt|\$/.test(A.toast({ k: 'skill', id: 'tietlo', s: 0, outcome: 'effect', what: 'recharge', n: 1 }, names)), 'Chặn Lương recharge is not announced as a salary cut');
// U2-b: three moments of a timed mark (applied + length, each skipped turn "còn N", end line); U2-a: every mark has a lifetime rule and a short remaining-time text
{
  const fr = o => A.toast({ k: 'skill', id: 'dinhthan', s: 1, outcome: 'effect', what: 'frozen', by: 0 }, Object.assign({}, names, o));
  ok(/\(còn 2\)/.test(fr({ left: () => 2 })) && /lượt cuối, hết đóng băng/.test(fr({ left: () => 0 })) && !/còn/.test(fr({})), 'frozen turn: "còn N", last turn says the freeze is over, no hook: plain text');
  ok(/\(\d+ lượt\)/.test(A.toast({ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1 }, names)), 'Đóng Băng "use" line states how many turns it lasts');
  ok(/hết bị khóa kỹ năng.*qua Xuất phát/.test(A.toast({ k: 'skill', id: 'phongan', s: 1, outcome: 'end', what: 'seal', why: 'lap' }, names)), 'seal end line says why it ended');
  ok(Object.keys(A.MARKS).every(k => A.MARKS[k].until), 'every mark has a lifetime rule (until)');
  const S = { round: 3, pl: [{ turns: 4, fx: [{ id: 'freeze', turn: 5, last: 6 }, { id: 'seal', untilRound: 5 }] }] };
  ok(A.markShort({ id: 'freeze' }, S, 0) === '2 lượt' && A.markShort({ id: 'seal' }, S, 0) === '2 vòng' && A.markShort({ id: 'shield' }, S, 0) === '', 'markShort: turns / rounds left, empty for event-ended marks');
  ok(/còn 2 lượt; hết khi: /.test(A.markTip({ id: 'freeze' }, S, 0)), 'markTip carries the remaining time and the ending rule');
}
ok(A.plan({ k: 'skill', id: 'tietlo', s: 0, by: 1, outcome: 'effect', money: [[1, 200]] }, names).quiet === false && A.plan({ k: 'skill', id: 'tietlo', s: 0, outcome: 'use', on: 1 }, names).quiet === false, 'real triggers / uses are not quiet');
// U2-e: the step fields of ENG-1 (additive: a step without them keeps the old text)
{
  const T = st => A.plan(Object.assign({ k: 'skill', outcome: 'effect' }, st), names);
  // (1) Miễn Trả Giá: a stamp per voided item, bad tone for the payer, ticket kept note
  const w = T({ id: 'cuucung', s: 1, on: 0, i: 5, what: 'ward', void: ['free', 'fairy'], gain: 300 });
  ok(w.stamps.length === 2 && w.stamps.every(x => x.text === 'VÔ HIỆU') && w.stamps[0].code === 'free' && w.kept === true && w.tone === 'bad' && w.gain === 300, 'U2-e ward: two VÔ HIỆU stamps, ticket kept, bad tone');
  ok(/vô hiệu vé miễn phí, giảm giá của Cô Tiên/.test(w.toast) && /thêm \$300/.test(w.toast) && /vé được giữ lại/.test(w.toast), 'U2-e ward toast: ' + w.toast);
  const w2 = T({ id: 'cuucung', s: 1, on: 0, i: 5, what: 'ward', void: ['tourist'], gain: 50 });
  ok(w2.stamps.length === 1 && w2.kept === false && !/giữ lại/.test(w2.toast), 'U2-e ward: a discount is no ticket, no kept note');
  ok(!T({ id: 'cuucung', s: 1, on: 0, i: 5, what: 'ward' }).stamps && /phải trả đủ giá$/.test(T({ id: 'cuucung', s: 1, on: 0, i: 5, what: 'ward' }).toast), 'U2-e ward without void: the old plain text');
  // (1b) UI-HOT: Sốt Đất steps (hot square: use / effect / end)
  {
    const u = T({ id: 'cuucung', s: 0, outcome: 'use', i: 7 });
    ok(u.fx === 'place' && u.square === 7 && u.label === 'Sốt Đất: Ô 7' && /Sốt Đất: Ô 7/.test(u.toast) && /\+50% phí/.test(u.toast), 'UI-HOT use: place fx, label "Sốt Đất: <ô>": ' + u.toast);
    const e = T({ id: 'cuucung', s: 0, on: 1, i: 7, what: 'hot', mult: 1.5, gain: 100, eased: [] });
    ok(e.fx === 'pulse' && e.tone === 'good' && e.hot === 50 && e.gain === 100 && e.actor === 0 && e.target === 1 && e.stamps.length === 1 && e.stamps[0].text === '+50% THUÊ' && e.label === '+50% thuê (+$100)', 'UI-HOT effect: +50% stamp, owner good, label ' + e.label);
    ok(e.toast === 'Sốt Đất: Yến trả +50% thuê (+$100) ở Ô 7' && !/một nửa/.test(e.toast), 'UI-HOT effect toast: ' + e.toast);
    const z = T({ id: 'cuucung', s: 0, on: 1, i: 7, what: 'hot', mult: 1.5, gain: 80, eased: ['free', 'tourist', 'nope'] });
    ok(z.stamps.length === 3 && z.stamps[1].text === 'CÒN MỘT NỬA' && z.stamps[1].code === 'free' && z.stamps[2].code === 'tourist' && !z.kept && /; vé miễn phí, giảm giá của Du Khách chỉ còn một nửa tác dụng$/.test(z.toast), 'UI-HOT eased: stamps per half-ticket, none kept: ' + z.toast);
    ok(T({ id: 'cuucung', s: 0, on: 1, i: 7, what: 'hot' }).hot === 50 && T({ id: 'cuucung', s: 0, on: 1, i: 7, what: 'hot', mult: 1.25 }).hot === 25 && T({ id: 'cuucung', s: 0, on: 1, i: 7, what: 'hot', gain: 0 }).gain === 0, 'UI-HOT effect: percent from mult, default from the skill param, gain 0 ok');
    const WHY = { used: 'có khách dừng', moved: 'đổi sang ô khác', owner: 'ô đổi chủ', mortgage: 'ô bị thế chấp', bankrupt: 'chủ phá sản' };
    for (const why of Object.keys(WHY)) {
      const d = T({ id: 'cuucung', s: 0, outcome: 'end', what: 'hot', i: 7, why });
      ok(d.fx === 'dissolve' && d.soft === true && d.silent === (why === 'used') && d.label === `Hết nóng (${WHY[why]})` && d.toast === `Sốt Đất của Bạn (Ô 7): Hết nóng (${WHY[why]})` && !d.quiet, `UI-HOT end ${why}: soft${why === 'used' ? ' + silent' : ''}: ${d.toast}`);
    }
    // view: use places the marker, a moved / used / owner / mortgage / bankrupt end removes it, rewind restores it
    const V = A.emptyView(), use = { k: 'skill', id: 'cuucung', s: 0, outcome: 'use', i: 7 }, use2 = { k: 'skill', id: 'cuucung', s: 0, outcome: 'use', i: 9 }, mv = { k: 'skill', id: 'cuucung', s: 0, outcome: 'end', what: 'hot', i: 7, why: 'moved' };
    A.applyStep(V, use); ok(V.wards[7] && V.wards[7].owner === 0, 'UI-HOT view: marker placed');
    A.applyStep(V, use2); A.applyStep(V, mv); ok(!V.wards[7] && V.wards[9], 'UI-HOT view: re-activation moves the marker');
    ok(JSON.stringify(A.rewind(V, [use, use2, mv]).wards) === '{}', 'UI-HOT view: rewind of the whole turn');
    for (const why of ['used', 'owner', 'mortgage', 'bankrupt']) { const W = A.emptyView(); A.applyStep(W, use); A.applyStep(W, { k: 'skill', id: 'cuucung', s: 0, outcome: 'end', what: 'hot', i: 7, why }); ok(!W.wards[7], `UI-HOT view: end ${why} removes the marker`); }
    const SQ = A.SQUARE_KINDS.ward; ok(SQ.skill === 'cuucung' && SQ.text === 'NÓNG' && /ô nóng.*50%.*nửa tác dụng/.test(A.squareTip('ward', 7, { owner: 0 }, { pl: [{}], wards: {} })), 'UI-HOT marker tag + tooltip: ' + A.squareTip('ward', 7, { owner: 0 }, { pl: [{}], wards: {} }));
  }
  // (2) locked passive
  for (const id of ['kimdan', 'tamlinh', 'thienhang', 'mailo', 'hoancot', 'dongsinh', 'nhatban']) {
    const P = A.plan({ k: 'skill', id, s: 0, outcome: 'blocked', what: 'locked', by: 1 }, names), nm = I.info(id).nameVi;
    ok(P.locked === true && P.fx === 'locked' && P.tone === 'bad' && P.money.length === 0 && P.toast === `${nm} không kích hoạt: bị Khóa Kỹ Năng` && !P.quiet, `U2-e locked ${id}: ${P.toast}`);
    ok(A.recent({ k: 'skill', id, s: 0, outcome: 'blocked', what: 'locked' }, names).length === 0, `U2-e locked ${id}: no recent badge`);
  }
  { const V = A.emptyView(), st = { k: 'skill', id: 'kimdan', s: 0, outcome: 'blocked', what: 'locked', by: 1 }, b = JSON.stringify(V); A.applyStep(V, st); ok(JSON.stringify(V) === b && JSON.stringify(A.rewind(V, [st])) === b, 'U2-e locked: changes no view'); }
  // (3) frozen: `left` of the step wins, the page's count is the fallback
  const fz = (st, o) => A.toast(Object.assign({ k: 'skill', id: 'dinhthan', s: 1, by: 0, outcome: 'effect', what: 'frozen' }, st), Object.assign({}, names, o));
  ok(/\(còn 2\)/.test(fz({ left: 2 }, { left: () => 9 })) && /lượt cuối/.test(fz({ left: 0 }, { left: () => 9 })), 'U2-e frozen: left from the step');
  ok(/\(còn 9\)/.test(fz({}, { left: () => 9 })) && !/còn|lượt cuối/.test(fz({})), 'U2-e frozen: fallback to the page count, nothing without either');
  // (4) Lộc Trời: base + bonus, card vs Start
  const th = T({ id: 'thienhang', s: 0, what: 'bonus', src: 'card', from: 'pot', base: 400, bonus: 200, money: [[0, 200]] }), ts = T({ id: 'thienhang', s: 0, what: 'start', src: 'start', base: 2000, bonus: 200, money: [[0, 200]] });
  ok(/thẻ Quỹ Thuế, gốc \$400 \+ thưởng \$200/.test(th.toast) && th.label === 'Thẻ: gốc $400 + thưởng $200' && th.split.src === 'card', 'U2-e thienhang card: ' + th.toast + ' | ' + th.label);
  ok(/qua Bắt Đầu, lương gốc \$2.000 \+ thưởng \$200/.test(ts.toast) && ts.label === 'Lương: gốc $2.000 + thưởng $200' && ts.split.src === 'start', 'U2-e thienhang start: ' + ts.toast);
  ok(/thẻ Sinh nhật/.test(T({ id: 'thienhang', s: 0, what: 'bonus', src: 'card', from: 'bday', base: 100, bonus: 50, money: [[0, 50]] }).toast) && /thưởng thêm \$50 lương/.test(T({ id: 'thienhang', s: 0, what: 'start', money: [[0, 50]] }).toast), 'U2-e thienhang: Sinh nhật, and the old text without the fields');
  // (5) Sưu Tầm Sinh Lời: group name + colour
  const nb = T({ id: 'nhatban', s: 0, what: 'group', n: 3, g: 3, color: '#7bd88f', gname: 'Xanh lá nhạt', money: [[0, 600]] });
  ok(/gom đủ nhóm Xanh lá nhạt, ngân hàng thưởng \$600/.test(nb.toast) && nb.color === '#7bd88f' && /Xanh lá nhạt/.test(nb.label), 'U2-e nhatban: ' + nb.toast + ' | ' + nb.label);
  ok(/thiếu một ô là đủ nhóm Cam/.test(T({ id: 'nhatban', s: 0, what: 'partial', n: 1, gname: 'Cam', money: [[0, 100]] }).toast) && /lại gom đủ nhóm Cam/.test(T({ id: 'nhatban', s: 0, what: 'again', n: 1, gname: 'Cam', money: [[0, 100]] }).toast), 'U2-e nhatban: partial / again name the group');
  ok(/một nhóm màu/.test(T({ id: 'nhatban', s: 0, what: 'group', money: [[0, 600]] }).toast) && T({ id: 'nhatban', s: 0, what: 'group', money: [[0, 600]] }).color === undefined, 'U2-e nhatban: no gname, no colour: the old text');
}

// 3. view of the persisted indicators: unit cases
{
  const V = A.emptyView();
  A.applyStep(V, { k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 2 }); A.applyStep(V, { k: 'skill', id: 'diavong', s: 1, outcome: 'use', i: 7 });
  A.applyStep(V, { k: 'skill', id: 'songlong', s: 0, outcome: 'use', on: 3 });
  ok(V.marks.some(m => m.s === 2 && m.id === 'freeze') && V.traps[7] && V.traps[7].owner === 1 && V.marks.some(m => m.s === 0 && m.id === 'shield') && V.marks.some(m => m.s === 3 && m.id === 'shield'), 'freeze, trap and shields (user and teammate) are added');
  A.applyStep(V, { k: 'skill', id: 'phongtoa', s: 0, outcome: 'use', on: 2, blocked: 'shield' });
  ok(V.marks.every(m => m.id !== 'lock'), 'a blocked attack places no mark');
  const W = A.rewind(V, [{ k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 2 }, { k: 'skill', id: 'diavong', s: 1, outcome: 'use', i: 7 }]);
  ok(!W.traps[7] && !W.marks.some(m => m.id === 'freeze') && V.traps[7], 'rewind returns a new view without the placed marks');
  { // a reflected attack: the target's mirror is used up and the mark lands on the user; rewind restores both
    const M = A.emptyView(); M.marks.push({ s: 1, id: 'mirror' });
    const st = { k: 'skill', id: 'dinhthan', s: 0, outcome: 'use', on: 1, blocked: 'mirror', reflected: true };
    const before = JSON.stringify(M); A.applyStep(M, st);
    ok(!M.marks.some(m => m.id === 'mirror') && M.marks.some(m => m.s === 0 && m.id === 'freeze'), 'reflected: mirror consumed, freeze lands on the user');
    ok(JSON.stringify(A.rewind(M, [st])) === before, 'reflected: rewind restores the mirror');
  }
  ok(Object.keys(A.markTip({ id: 'freeze' }, null, 0)).length > 0 && /Đóng Băng/.test(A.markTip({ id: 'freeze' }, null, 0)), 'markTip names the skill (nameVi)');
}

// 4. the view follows real games (computers use the skills): rewind / forward agree with the engine on every turn
const norm = V => JSON.stringify({ m: V.marks.map(m => [m.s, m.id, m.n || 0]).sort(), t: Object.keys(V.traps).sort().map(i => [i, V.traps[i].owner]), w: Object.keys(V.wards).sort().map(i => [i, V.wards[i].owner]) });
const BOARDS = ['tycoon-hex', 'tycoon2:square', 'tycoon2:hex'];
const load = b => { const [dir, map] = b.split(':'), m = require(path.join(__dirname, '..', '..', dir, 'engine.js')); return m.forMap ? m.forMap(map) : m; };
const seen = {}; let events = 0, skillSteps = 0, mism = 0;
for (const b of BOARDS) {
  const T = load(b);
  for (const mode of ['solo', 'team']) for (let seed = 1; seed <= 14; seed++) {
    let prev = null; const truthOf = G => A.viewFromState(G.skills, { live: (k, i) => !!T.squareEffectOf(G, k, i) });
    try {
      runGame(T, { seed: 'anim/' + seed, seats: botSeats(T, mode === 'team' ? 4 : 3), maxRound: 14, opts: { skills: { picks: 'random' }, mode, noEv: true },
        onCommit: (ev, G) => {
          if (!G.skills) return;
          const after = truthOf(G), steps = (ev.steps || []).filter(s => s.k === 'skill');
          events++;
          if (prev && steps.length) {
            skillSteps += steps.length;
            for (const s of steps) { const key = s.id + '/' + s.outcome + (s.what ? '/' + s.what : '') + (s.blocked ? '/blocked-' + s.blocked : '') + (s.reflected ? '/reflected' : ''); seen[key] = (seen[key] || 0) + 1; ok(A.plan(s, names).label.length > 0, 'real step has a label: ' + key); }
            const back = A.rewind(after, steps);
            let fwd = A.cloneView(prev); for (const s of steps) A.applyStep(fwd, s, after.marks);
            if (norm(back) !== norm(prev) || norm(fwd) !== norm(after)) { mism++; if (mism <= 6) console.log(`MISMATCH ${b} ${mode} seed ${seed}: before ${norm(prev)} / rewound ${norm(back)}\n  after ${norm(after)} / forward ${norm(fwd)}\n  steps ${JSON.stringify(steps)}`); }
          }
          prev = after;
        } });
    } catch (e) { ok(false, `${b} ${mode} seed ${seed}: ${e.message}`); }
  }
}
ok(mism === 0, `the view agrees with the engine on every turn with skill steps (${mism} mismatches in ${skillSteps} skill steps / ${events} events)`);
ok(Object.keys(seen).some(k => k.endsWith('/effect/recharge')), 'the games produced recharge steps');
ok(skillSteps > 0, 'the games produced skill steps (' + skillSteps + ')');
console.log('real step kinds seen: ' + Object.keys(seen).sort().join(', '));
// 5. cooldown(): the countdown shown on the skill icon / button (P2)
{
  const mk = (picks) => K.newState(R, { mode: 'solo', v0: 1500, picks });
  const use = (S, id, round, seat = 0) => { S.round = round; K.countUse(S, R, seat, id); };
  const at = (S, r) => { K.tickRound(S, r); return S; };
  let S = mk([['bequan', 'dinhthan']]);
  ok(A.cooldown(S, 0, 'bequan').text === '' && A.cooldown(S, 0, 'bequan').tip === '' && A.cooldown(S, 0, 'bequan').held === 1, 'cooldown: a ready single-use skill shows nothing');
  use(S, 'bequan', 3);
  let c = A.cooldown(S, 0, 'bequan');
  ok(c.next === 11 && c.wait === 8 && c.text === '⏳ 8' && c.tip === 'hồi sau 8 vòng', 'cooldown: used at round 3 -> back at 11, shows 8 at round 3 (' + JSON.stringify(c) + ')');
  at(S, 10); c = A.cooldown(S, 0, 'bequan');
  ok(c.wait === 1 && c.text === '⏳ 1', 'cooldown: 1 at round 10');
  at(S, 11); c = A.cooldown(S, 0, 'bequan');
  ok(c.text === '' && c.next === null && c.held === 1, 'cooldown: nothing at round 11 (recharged)');
  use(S, 'bequan', 20); // late rule: wait 4
  ok(A.cooldown(S, 0, 'bequan').next === 24 && A.cooldown(S, 0, 'bequan').text === '⏳ 4', 'cooldown: late rule (used at 20 -> 24)');
  S = mk([['bequan', 'dinhthan']]); use(S, 'dinhthan', 20);
  ok(A.cooldown(S, 0, 'dinhthan').text === '⏳ 5', 'cooldown: control class late: 5');
  // two charges (kimdan: used in rounds 2 and 5 is due 10 and 13)
  const two = R.byId.kimdan.limit.n;
  if (two === 2) {
    S = mk([['kimdan', 'bequan']]);
    ok(A.cooldown(S, 0, 'kimdan').text === '2/2' && A.cooldown(S, 0, 'kimdan').tip === 'còn 2/2 lượt', 'cooldown: multi-use skill, full: 2/2');
    use(S, 'kimdan', 2); use(S, 'kimdan', 5); S.round = 5;
    c = A.cooldown(S, 0, 'kimdan');
    ok(c.held === 0 && c.next === 10 && c.text === '⏳ 5' && c.tip === 'hồi sau 5 vòng, còn 0/2 lượt', 'cooldown: both used: next return is the first (' + JSON.stringify(c) + ')');
    at(S, 10); c = A.cooldown(S, 0, 'kimdan');
    ok(c.held === 1 && c.next === 13 && c.text === '⏳ 3' && c.tip === 'hồi sau 3 vòng, còn 1/2 lượt', 'cooldown: one back, the other due 13');
    at(S, 13); ok(A.cooldown(S, 0, 'kimdan').text === '2/2', 'cooldown: all back: 2/2');
  } else ok(false, 'cooldown: kimdan expected to hold 2 charges, has ' + two);
  ok(A.cooldown(S, 9, 'bequan') === null && A.cooldown(null, 0, 'bequan') === null && A.cooldown(mk([['mailo', 'bequan']]), 0, 'mailo') === null, 'cooldown: null without state / for a skill that does not recharge');
}
// Tàng Hình (ENG-3 / UI-TH): the aura's steps
{
  const inv = (waived, more) => Object.assign({ k: 'skill', id: 'bequan', s: 0, outcome: 'effect', what: 'invisible', waived }, more);
  const stampOf = st => { const P = A.plan(st, names); return P.stamps && P.stamps[0]; };
  const WANT = { rent: 'miễn tiền thuê', trap: 'bẫy không nổ', toll: 'không mất phí đường', tax: 'miễn thuế', island: 'không bị đưa ra Côn Đảo', card: 'không bốc thẻ', takeover: 'không được mua lại ô này',
    take: 'không bị phạt tiền', lock: 'không bị khóa đầu tư', rentUp: 'chưa bị tăng thuê', salaryCut: 'lương không bị cắt' };
  for (const w of Object.keys(WANT)) {
    const st = inv(w, { i: 5, by: 1, amt: 300 }), P = A.plan(st, names), sp = stampOf(st);
    ok(P.invis === true && P.fx === 'waive' && P.tone === 'good' && P.actor === 0 && P.target === null && P.outcome === 'effect' && !P.quiet && !P.soft, `invisible/${w}: plan shape`);
    ok(sp && sp.code === w && /^(MIỄN|KHÔNG MUA)$/.test(sp.text) && sp.what.startsWith(WANT[w]) && P.label.startsWith(WANT[w]), `invisible/${w}: stamp + label (${P.label})`);
    ok(P.toast.startsWith('Tàng Hình: Bạn ') && P.toast.includes(WANT[w]) && !/Ẩn|Miễn Trả/.test(P.toast), `invisible/${w}: toast names the skill and the holder (${P.toast})`);
  }
  ok(stampOf(inv('rent', { i: 5, by: 1, amt: 300 })).what === 'miễn tiền thuê $300' && A.plan(inv('rent', { i: 5, by: 1, amt: 300 }), names).toast.endsWith('ở Ô 5'), 'invisible/rent: the amount and the square are told');
  ok(stampOf(inv('card', { why: 'square' })).what === 'không bốc thẻ' && A.plan(inv('card', { why: 'square' }), names).square === null, 'invisible/card: no square, no amount');
  ok(A.plan(inv('rent', { i: 5, by: 1, amt: 300, ward: true }), names).label.startsWith('miễn tiền thuê'), 'invisible/rent with a ward: same text');
  ok(A.plan(inv('???'), names).stamps[0].text === 'MIỄN' && A.plan(inv('???'), names).label === 'được miễn', 'invisible: an unknown waived code still plays (additive)');
  // one grouped line for several waivers of one move
  const grp = [inv('rent', { i: 5, by: 1, amt: 300 }), inv('trap', { i: 3, by: 1 }), inv('trap', { i: 4, by: 2 }), inv('card', { why: 'square' }), inv('rent', { i: 5, by: 1, amt: 100 })], line = A.waiveLine(grp, names);
  ok(line === 'Tàng Hình: Bạn miễn tiền thuê $400 ×2, bẫy không nổ ×2, không bốc thẻ' && !line.includes('\n'), 'waiveLine: kinds merged, amounts added, one line (' + line + ')');
  ok(A.waiveLine([], names) === '' && A.waiveLine([{ k: 'skill', id: 'kimdan', outcome: 'effect' }], names) === '', 'waiveLine: nothing waived says nothing');
  // activation, end, marks
  const use = A.plan({ k: 'skill', id: 'bequan', s: 0, outcome: 'use' }, names);
  ok(use.label === 'Tàng Hình' && use.fx === 'self' && /^Bạn dùng Tàng Hình/.test(use.toast) && /lượt đi này/.test(use.toast), 'invisible: activation banner says Tàng Hình (' + use.toast + ')');
  for (const why of ['turn', 'bankrupt']) {
    const e = A.plan({ k: 'skill', id: 'bequan', s: 0, outcome: 'end', what: 'zen', why }, names);
    ok(e.soft === true && e.fx === 'unmark' && e.label === 'Hết tàng hình' && /hết tàng hình/.test(e.toast), `zen end (${why}): quiet line, aura removed`);
  }
  ok(A.MARKS.zen.text === 'TÀNG HÌNH' && !/ẩn|ẨN/.test(JSON.stringify(A.MARKS.zen)), 'zen mark: new name, no old text');
  let V = A.emptyView(); V = A.applyStep(V, { k: 'skill', id: 'bequan', s: 0, outcome: 'use' });
  ok(V.marks.length === 1 && V.marks[0].id === 'zen' && V.marks[0].s === 0, 'aura: appears on use');
  for (const g of grp) V = A.applyStep(V, g);
  ok(V.marks.length === 1, 'aura: waived steps neither add nor drop it');
  const before = JSON.stringify(V); V = A.applyStep(V, { k: 'skill', id: 'bequan', s: 0, outcome: 'end', what: 'zen', why: 'turn' });
  ok(V.marks.length === 0, 'aura: removed on end');
  V = A.unapplyStep(V, { k: 'skill', id: 'bequan', s: 0, outcome: 'end', what: 'zen', why: 'turn' }); ok(JSON.stringify(V) === before, 'aura: rewind of the end step');
  const S1 = { round: 3, pl: [{ fx: [{ id: 'zen', by: 0, turn: 2, last: 2 }], turns: 2 }, { fx: [], turns: 1 }], traps: {}, wards: {} };
  ok(A.viewFromState(S1).marks.some(m => m.id === 'zen' && m.s === 0) && A.markShort({ id: 'zen' }, S1, 0) === '1 lượt', 'aura: resync from the state shows it, 1 turn left');
  ok(A.viewFromState({ round: 3, pl: [{ fx: [], turns: 3 }, { fx: [] }], traps: {}, wards: {} }).marks.length === 0, 'aura: a state without the mark has none (new game / bankruptcy)');
}
// UI-HN: Hoãn Nợ, one plan per step shape (use in both windows, defer, interest, paid auto / manual, due, expired, resume, clear), the card chips, no Han-Viet name
{
  const H = (o) => Object.assign({ k: 'skill', id: 'hoanno', s: 0 }, o), nm = { who: s => (s === 0 ? 'Bạn' : 'Yến'), sq: i => 'Ô ' + i, name: id => I.info(id).nameVi };
  const pl = o => A.plan(H(o), nm);
  let P = pl({ outcome: 'use', window: 'debt' });
  ok(P.soft === true && P.fx === 'self' && P.tone === 'good' && /Hoãn Nợ/.test(P.toast), 'hoanno use (debt window): a toast only, the defer step has the banner (' + JSON.stringify([P.soft, P.fx, P.toast]) + ')');
  P = pl({ outcome: 'use', window: 'turn' });
  ok(!P.soft && P.fx === 'self' && P.tone === 'good', 'hoanno use (turn window): banner, good');
  P = pl({ outcome: 'effect', what: 'defer', amt: 300, due: 6, left: 2, creditor: 1 });
  ok(!P.soft && P.fx === 'self' && P.tone === 'good' && P.label === 'Hoãn nợ $300 (2 lượt)' && /hoãn khoản nợ \$300 với Yến, còn 2 lượt/.test(P.toast), 'hoanno defer: banner, good, label + toast (' + P.label + ' | ' + P.toast + ')');
  P = pl({ outcome: 'effect', what: 'defer', amt: 300, left: 2, creditor: -1 });
  ok(/với ngân hàng/.test(P.toast), 'hoanno defer: the bank as creditor');
  P = pl({ outcome: 'effect', what: 'interest', due: 6, left: 2, loan: true, owed: 520, mort: 1 });
  ok(P.soft === true && !P.coin && /tạm ngừng/.test(P.toast) && /2 lượt/.test(P.label), 'hoanno interest: a quiet toast (' + P.toast + ')');
  for (const how of ['auto', 'manual']) {
    P = pl({ outcome: 'effect', what: 'paid', amt: 300, creditor: 1, how });
    ok(P.soft === true && P.coin === true && P.money.length === 0 && /trả xong khoản nợ đã hoãn \$300 cho Yến/.test(P.toast), 'hoanno paid ' + how + ': quiet line + coin chime, no double money (' + P.toast + ')');
  }
  P = pl({ outcome: 'effect', what: 'due', amt: 300, creditor: 1 });
  ok(!P.soft && P.fx === 'self' && P.tone === 'bad' && P.stamps && P.stamps[0].text === 'TỚI HẠN' && /tới hạn, phải trả ngay/.test(P.toast), 'hoanno due: banner, bad, red stamp (' + P.toast + ')');
  for (const what of ['expired', 'resume', 'clear']) {
    P = pl({ outcome: 'effect', what, amt: 300, creditor: 1, why: 'repaid' });
    ok(P.soft === true && !P.coin && P.tone === 'info' && P.toast && !/undefined|NaN/.test(P.toast + P.label), 'hoanno ' + what + ': quiet info line (' + P.toast + ')');
  }
  for (const what of ['defer', 'interest', 'paid', 'due', 'expired', 'resume', 'clear', 'weird']) {
    const t = pl({ outcome: 'effect', what, amt: 120, left: 1, creditor: 0 });
    ok(t.toast && t.label && !/Chi Thuật|undefined|NaN|\[object/.test(t.toast + t.label), 'hoanno ' + what + ': text is plain Vietnamese');
  }
  // the chips: from the engine's own `deferred` mark. left = own turns still to come before the due turn
  const fake = (turns, mark) => ({ pl: [{ turns, fx: mark ? [mark] : [] }, { turns: 0, fx: [] }], round: 3 });
  const m = { id: 'deferred', to: 1, amt: 300, why: 'rent', i: 5, turn: 6 };
  let c = A.deferChip(fake(3, m), 0, nm);
  ok(c && c.text === 'Nợ hoãn $300 · còn 2 vòng' && c.left === 2 && /Yến/.test(c.tip), 'deferChip: just deferred (turns 3, due 6): còn 2 vòng (' + (c && c.text) + ')');
  ok(A.deferChip(fake(4, m), 0, nm).text === 'Nợ hoãn $300 · còn 1 vòng', 'deferChip: next turn còn 1 vòng');
  ok(A.deferChip(fake(5, m), 0, nm).text === 'Nợ hoãn $300 · tới hạn lượt sau', 'deferChip: last grace turn says it falls due next turn');
  ok(A.deferChip(fake(3, Object.assign({}, m, { amt: 0 })), 0, nm) === null && A.deferChip(fake(3, null), 0, nm) === null && A.deferChip(null, 0, nm) === null, 'deferChip: nothing pending / no mark / no state: no chip');
  ok(A.deferChip(fake(3, Object.assign({}, m, { to: -1 })), 0, nm).tip.includes('ngân hàng'), 'deferChip: bank creditor in the tooltip');
  ok(A.pauseChip(fake(3, Object.assign({}, m, { amt: 0 })), 0).text === 'lãi tạm ngừng · còn 2' && A.pauseChip(fake(5, Object.assign({}, m, { amt: 0 })), 0).text === 'lãi tạm ngừng · hết lượt sau' && A.pauseChip(fake(3, null), 0).text === 'lãi tạm ngừng', 'pauseChip: "lãi tạm ngừng · còn N", then "hết lượt sau", no mark: no number');
  ok(A.deferState(fake(3, m), 0).left === 2 && A.deferState(fake(9, m), 0).left === 0, 'deferState: left never negative');
}
// UI-DK Điều Khiển (27): one case per step shape: use / blocked / reflected, server-roll, end (turn | bankrupt), the public mark `ctrl` and its remaining turns
{
  const nm = { who: s => (s === 0 ? 'Bạn' : 'Yến'), sq: i => 'Ô ' + i, name: id => I.info(id).nameVi };
  const use = { k: 'skill', id: 'dieukhien', s: 0, on: 1, outcome: 'use', what: 'ctrl', left: 1 };
  let P = A.plan(use, nm);
  ok(P.fx === 'attack' && P.tone === 'attack' && P.target === 1 && P.actor === 0 && !P.soft, 'dieukhien use: attack banner on the foe');
  ok(P.toast === 'Bạn Điều Khiển Yến: lượt tung kế tiếp do server tung', 'dieukhien use toast (' + P.toast + ')');
  ok(/2 lượt tung kế tiếp do server tung/.test(A.plan(Object.assign({}, use, { left: 2 }), nm).toast), 'dieukhien use toast: 2 turns');
  ok(/Yến Điều Khiển bạn/.test(A.plan(Object.assign({}, use, { s: 1, on: 0 }), nm).toast), 'dieukhien use toast: seen from the target');
  P = A.plan(Object.assign({}, use, { blocked: 'shield' }), nm); ok(P.fx === 'guard' && /khiên/.test(P.toast), 'dieukhien blocked by the shield');
  P = A.plan(Object.assign({}, use, { blocked: 'mirror', reflected: true }), nm); ok(P.fx === 'reflect' && /phản lại/.test(P.toast), 'dieukhien reflected');
  const rl = { k: 'skill', id: 'dieukhien', s: 1, by: 0, outcome: 'effect', what: 'server-roll', left: 1 };
  P = A.plan(rl, nm);
  ok(P.fx === 'ctrlroll' && P.soft === true && P.target === 1 && P.actor === 0 && P.toast === 'Server tung thay Yến' && P.label === 'Server tung thay Yến' && !P.money.length, 'dieukhien server-roll: quiet line + dice padlock pulse (' + P.toast + ')');
  ok(A.plan(Object.assign({}, rl, { s: 0 }), nm).toast === 'Server tung thay bạn', 'dieukhien server-roll: "bạn" for my own seat');
  for (const why of ['turn', 'bankrupt']) {
    P = A.plan({ k: 'skill', id: 'dieukhien', s: 1, by: 0, outcome: 'end', what: 'ctrl', why }, nm);
    ok(P.soft === true && P.fx === 'unmark' && P.target === 1 && /hết bị điều khiển/.test(P.toast), `dieukhien end (${why}): quiet line (${P.toast})`);
  }
  // the public mark: from `use` until `end`; reflected: on the user; blocked: nowhere; the view follows the steps and rewinds
  const view = (...steps) => steps.reduce((V, st) => A.applyStep(V, st), A.emptyView());
  const has = (V, s) => V.marks.some(m => m.s === s && m.id === 'ctrl');
  ok(has(view(use), 1) && !has(view(use), 0), 'ctrl mark: on the target after use');
  ok(has(view(use, rl), 1), 'ctrl mark: a server-roll does not remove it (the turn end does)');
  ok(!has(view(use, rl, { k: 'skill', id: 'dieukhien', s: 1, outcome: 'end', what: 'ctrl', why: 'turn' }), 1), 'ctrl mark: gone after end');
  ok(has(view(Object.assign({}, use, { blocked: 'mirror', reflected: true })), 0) && !has(view(Object.assign({}, use, { blocked: 'mirror', reflected: true })), 1), 'ctrl mark: reflected falls on the user');
  ok(!view(Object.assign({}, use, { blocked: 'shield' })).marks.some(m => m.id === 'ctrl'), 'ctrl mark: a shield-blocked use places none');
  ok(A.rewind(view(use), [use]).marks.length === 0, 'ctrl mark: rewind of the use');
  const S = { round: 3, pl: [{ turns: 4, fx: [] }, { turns: 2, fx: [{ id: 'ctrl', by: 0, left: 2, armed: false, thrown: false }] }] };
  const V = A.viewFromState(S);
  ok(has(V, 1) && A.markShort({ id: 'ctrl' }, S, 1) === '2 lượt' && /Điều Khiển/.test(A.markTip({ id: 'ctrl' }, S, 1)) && /còn 2 lượt/.test(A.markTip({ id: 'ctrl' }, S, 1)), 'ctrl mark: card chip "2 lượt" + tooltip from the engine left');
  ok(A.MARKS.ctrl.skill === 'dieukhien' && /🔒/.test(A.MARKS.ctrl.glyph) && A.MARK_OF.dieukhien === 'ctrl', 'ctrl mark: padlock glyph, skill, MARK_OF');
}
console.log(bad ? `FAILED ${bad} of ${checks} checks` : `OK ${checks} checks (${plans} plans, ${skillSteps} real skill steps in ${events} events)`);
process.exit(bad ? 1 : 0);
