// Skill system core (roadmap S1, design: docs/design/team-skills.md §4-§6, §8): the registry of the 26 optional skills as data,
// the per-player skill state (a plain JSON object the caller keeps in G.skills), limits, marks and durations placed on others,
// the order of resolution of a targeted skill, and the metric events. Pure: it never calls or changes the engine, never reads a
// clock and never uses Math.random (chances take an `rng()` in [0, 1) from the caller: the engine's seeded RNG in S2). The engine
// hooks that apply money / position changes are S2; this module only says what is allowed, what blocks what, and what to apply.
//   const reg = TycoonSkills.REGISTRY                       frozen: { list, byId, ids }
//   const reg2 = TycoonSkills.withSkillParams({ kimdan: { params: { refundRate: 0.4 } } })      (throws on bad overrides)
//   const S = TycoonSkills.newState(reg, { mode, v0, picks: [['kimdan', 'sucdia'], ...] })       // G.skills, JSON-serialisable
//   canUse / spend / usesLeft, tickTurnStart / tickLap / tickRound, addMark / consumeMark / placeEffect, resolveTargeted, ...
// A target that already carries the mark a skill would place (and a square that already has a trap / ward, a seat whose zen / mirror is up) is an
// invalid target: why() answers 'marked' once the target is known, resolveTargeted() blocks it as invalid / 'marked', and nothing is spent (Q3).
// Helpers that take the state change it in place (the engine mutates G the same way); nothing else is touched.
// Only optional skills live here. Character abilities (the Fixed Skill) stay in BALANCE of tycoon-hex/engine.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonSkills = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── raw definitions ──────────────────────────────────────────────────────────────────────────────────────────
  // p: { key: [default, min, max, 1 (integer)] }. Every number of a skill in §5 is a param (shares of V0 are fractions of V0, rates
  // are fractions, `uses` is the count of its limit). Structural single counts (one trap per square, one salary mark per target,
  // one toll per move is `maxPerMove`...) are not tunable unless §5 states a number for them.
  // per: 'recharge' (uses come back, see RC above) | 'lap' | 'group' | 'none' (limit window; 'match' = a fixed number of uses per match is still a valid kind, no skill uses it now); group = §5 group number; window = where an active may be used (§4.5):
  // 'roll' (own turn, before the roll, first roll, not in jail), 'dice' (after the dice, not in jail for 10), 'debt', 'turn' (own turn with an interest-bearing debt, ENG-5c).
  // hooks + prio: where the skill takes part in §6 (HOOKS order); lower prio runs first inside one hook; prio follows the order of §6.
  const I = (v, min, max) => [v, min, max, 1];
  const F = (v, min, max) => [v, min, max];
  // Recharge cadence (pacing decision 2b, P1): a skill of `per: 'recharge'` regains one use `rechargeRounds` table rounds after the use that spent it, or `rechargeLate`
  // rounds when that use happened in round `lateRound` or later (rule: ready at round R = useRound + (useRound >= lateRound ? rechargeLate : rechargeRounds)). Every spent charge
  // has its OWN clock (a second use never moves the clock of the first); never more than `uses` stored charges.
  // Control class (dinhthan, phongtoa, dieukhien) waits 10 / 5 rounds, the others 8 / 4, except thoikhong 7 / 4, thienco 10 / 5 and diavong 12 / 6 (own numbers; camp1 wave 1, 2026-12-25, moved phongan to 8 / 4). All three numbers are params, so a Lab candidate can override them.
  const RC = { rechargeRounds: I(8, 1, 40), rechargeLate: I(4, 1, 40), lateRound: I(20, 1, 99) };
  const RC_CONTROL = { rechargeRounds: I(10, 1, 40), rechargeLate: I(5, 1, 40), lateRound: I(20, 1, 99) };
  const HOOKS = Object.freeze(['turnStart', 'roll', 'dice', 'path', 'rent', 'payment', 'owner', 'debt']);
  const GROUPS = Object.freeze(['Sinh tồn & phòng thủ', 'Tài chính', 'Di chuyển & xúc xắc', 'Tấn công', 'Khống chế & bẫy', 'Team Mode']);
  // Stable analytics names (GA): GROUP_SLUGS[group - 1] and each skill's `slug` (hand-written ASCII snake_case of the nameVi at the time) never change when a display name does; the engine ids stay as they are (saved games, room protocol).
  const GROUP_SLUGS = Object.freeze(['sinh_ton', 'tai_chinh', 'di_chuyen', 'tan_cong', 'khong_che', 'dong_doi']);
  // P5 (owner request): Ngục Trung now triggers on ANY double. Plain name chosen by the owner 2026-12-24: 'Cướp Đường'.
  // This constant is the one place to change it in the registry (texts, tests and the id-keyed tables read the registry; tycoon-skills/icons.js keeps its own copy of the name next to the id).
  const NGUCTRUNG_NAME_VI = 'Cướp Đường';
  const RAW_DEFS = [
    { id: 'hoancot', slug: 'ban_dung_gia', num: 1, name: 'Hoán Cốt Đoạt Thai', nameVi: 'Bán Đúng Giá', group: 1, kind: 'passive', per: 'recharge', tags: ['self'], window: [], target: null, teamOnly: false, hooks: ['debt'], prio: 140,
      p: { uses: I(1, 1, 9), sellRate: F(1, 0.5, 1), ...RC } },
    { id: 'bequan', slug: 'tang_hinh', num: 2, name: 'Bế Quan Tu Luyện', nameVi: 'Tàng Hình', group: 1, kind: 'active', per: 'recharge', tags: ['self'], window: ['roll'], target: null, teamOnly: false, hooks: ['turnStart', 'roll'], prio: 20,
      p: { uses: I(1, 1, 9), turns: I(1, 1, 3), ...RC } },
    { id: 'kimdan', slug: 'hoan_tien', num: 3, name: 'Cửu Chuyển Kim Đan', nameVi: 'Hoàn Tiền', group: 1, kind: 'passive', per: 'recharge', tags: ['self'], window: [], target: null, teamOnly: false, hooks: ['payment'], prio: 100,
      p: { uses: I(2, 1, 9), refundRate: F(0.3, 0, 1), minPaymentV0: F(0.1, 0, 1), ...RC } },
    { id: 'nguctrung', slug: 'cuop_duong', num: 4, name: 'Ngục Trung Luyện Công', nameVi: NGUCTRUNG_NAME_VI, group: 3, kind: 'passive', per: 'recharge', tags: ['self'], window: ['dice'], target: null, teamOnly: false, hooks: ['dice'], prio: 170,
      p: { uses: I(1, 1, 9), maxExtra: I(1, 1, 6), ...RC } },
    { id: 'nhatban', slug: 'suu_tam_sinh_loi', num: 5, name: 'Nhất Bản Vạn Lợi', nameVi: 'Sưu Tầm Sinh Lời', group: 2, kind: 'passive', per: 'group', tags: ['econ'], window: [], target: null, teamOnly: false, hooks: ['owner'], prio: 120,
      p: { uses: I(3, 1, 9), rate: F(0.2, 0, 1), partialRate: F(0.08, 0, 1), laterRate: F(0.1, 0, 1) } },
    { id: 'mailo', slug: 'thu_phi_qua_duong', num: 6, name: 'Mãi Lộ Tiền', nameVi: 'Thu Phí Qua Đường', group: 2, kind: 'passive', per: 'none', tags: ['rent.mod'], window: [], target: null, teamOnly: false, hooks: ['path'], prio: 70,
      p: { tollRate: F(0.075, 0, 1), maxPerMove: I(1, 1, 3) } },
    { id: 'thienhang', slug: 'loc_troi', num: 7, name: 'Thiên Hàng Hoành Tài', nameVi: 'Lộc Trời', group: 2, kind: 'passive', per: 'lap', tags: ['econ'], window: [], target: null, teamOnly: false, hooks: ['payment'], prio: 105,
      p: { uses: I(1, 1, 9), bonusRate: F(0.5, 0, 2), startRate: F(0.1, 0, 2) } },
    { id: 'hoathach', slug: 'hoa_vang', num: 8, name: 'Hóa Thạch Thành Kim', nameVi: 'Hóa Vàng', group: 2, kind: 'active', per: 'recharge', tags: ['econ'], window: ['roll', 'debt'], target: null, teamOnly: false, hooks: ['roll'], prio: 208,
      p: { uses: I(1, 1, 9), amountV0: F(0.12, 0, 1), ...RC } },
    { id: 'sucdia', slug: 'di_duong_tat', num: 9, name: 'Súc Địa Thành Thốn', nameVi: 'Đi Đường Tắt', group: 3, kind: 'active', per: 'recharge', tags: ['replaces-roll'], window: ['roll'], target: null, teamOnly: false, hooks: ['roll'], prio: 209,
      p: { uses: I(1, 1, 9), minSteps: I(1, 1, 12), maxSteps: I(4, 1, 12), ...RC } },
    { id: 'thoikhong', slug: 'doi_van', num: 10, name: 'Thời Không Nghịch Chuyển', nameVi: 'Đổi Vận', group: 3, kind: 'active', per: 'recharge', tags: [], window: ['dice'], target: null, teamOnly: false, hooks: ['dice'], prio: 150,
      p: { uses: I(1, 1, 9), rechargeRounds: I(7, 1, 40), rechargeLate: I(4, 1, 40), lateRound: I(20, 1, 99) } },
    { id: 'thienco', slug: 'than_xuc_xac', num: 11, name: 'Thiên Cơ Toán Tận', nameVi: 'Thần Xúc Xắc', group: 3, kind: 'active', per: 'recharge', tags: [], window: ['dice'], target: null, teamOnly: false, hooks: ['dice'], prio: 160,
      p: { uses: I(1, 1, 9), delta: I(1, 1, 3), minMove: I(1, 1, 12), rechargeRounds: I(10, 1, 40), rechargeLate: I(5, 1, 40), lateRound: I(20, 1, 99) } },
    { id: 'dihinh', slug: 'hoan_doi', num: 12, name: 'Di Hình Hoán Ảnh', nameVi: 'Hoán Đổi', group: 3, kind: 'active', per: 'recharge', tags: ['attack.single', 'replaces-roll', 'symmetric'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['roll'], prio: 212,
      p: { uses: I(1, 1, 9), ...RC } },
    { id: 'phongtoa', slug: 'phong_toa_dau_tu', num: 13, name: 'Phong Tỏa Kinh Mạch', nameVi: 'Phong Tỏa Đầu Tư', group: 4, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['turnStart', 'roll'], prio: 30,
      p: { uses: I(1, 1, 9), turns: I(1, 1, 3), ...RC_CONTROL } },
    { id: 'dieuthu', slug: 'trom_the', num: 14, name: 'Diệu Thủ Không Không', nameVi: 'Trộm Thẻ', group: 4, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['roll'], prio: 214,
      p: { uses: I(1, 1, 9), takeCount: I(1, 1, 3), reflectCount: I(1, 0, 3), parityCap: I(3, 1, 3), ...RC } },
    { id: 'tauhoa', slug: 'tang_gia_thue', num: 15, name: 'Tẩu Hỏa Nhập Ma', nameVi: 'Tăng Giá Thuê', group: 4, kind: 'active', per: 'recharge', tags: ['debuff.rent'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['roll', 'rent'], prio: 90,
      p: { uses: I(1, 1, 9), rentMult: F(1.2, 1, 3), ...RC } },
    { id: 'tietlo', slug: 'chan_luong', num: 16, name: 'Tiệt Lộ Đoạt Lương', nameVi: 'Chặn Lương', group: 4, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['roll', 'path'], prio: 80,
      p: { uses: I(1, 1, 9), cutRate: F(0.5, 0, 1), ...RC } },
    { id: 'diavong', slug: 'thien_la_dia_vong', num: 17, name: 'Địa Võng Phược Tiên', nameVi: 'Thiên La Địa Võng', group: 5, kind: 'active', per: 'recharge', tags: ['trap'], window: ['roll'], target: 'square', teamOnly: false, hooks: ['turnStart', 'roll', 'path'], prio: 50,
      p: { uses: I(1, 1, 9), chance: F(0.35, 0, 1), laps: I(1, 1, 3), rechargeRounds: I(12, 1, 40), rechargeLate: I(6, 1, 40), lateRound: I(20, 1, 99) } },
    { id: 'dinhthan', slug: 'dong_bang', num: 18, name: 'Định Thân Pháp', nameVi: 'Đóng Băng', group: 5, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['turnStart', 'roll'], prio: 10,
      p: { uses: I(1, 1, 9), turns: I(1, 1, 3), ...RC_CONTROL } },
    { id: 'phongan', slug: 'khoa_ky_nang', num: 19, name: 'Phong Ấn Thần Thông', nameVi: 'Khóa Kỹ Năng', group: 5, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['turnStart', 'roll'], prio: 40,
      p: { uses: I(1, 1, 9), maxRounds: I(4, 1, 10), ...RC } },
    { id: 'cankhon', slug: 'phan_don', num: 20, name: 'Càn Khôn Kính', nameVi: 'Phản Đòn', group: 5, kind: 'active', per: 'recharge', tags: ['self'], window: ['roll'], target: null, teamOnly: false, hooks: ['roll'], prio: 220,
      p: { uses: I(1, 1, 9), ...RC } },
    { id: 'cuucung', slug: 'sot_dat', num: 21, name: 'Cửu Cung Trận', nameVi: 'Sốt Đất', group: 2, kind: 'active', per: 'recharge', tags: ['rent.mod'], window: ['roll'], target: 'square', teamOnly: false, hooks: ['turnStart', 'roll', 'rent'], prio: 60,
      p: { uses: I(1, 1, 9), rentUp: F(0.5, 0.05, 2), ticketKeep: F(0.5, 0, 1), ...RC } },
    { id: 'tamlinh', slug: 'chia_loc', num: 22, name: 'Tâm Linh Tương Thông', nameVi: 'Chia Lộc', group: 6, kind: 'passive', per: 'none', tags: ['team'], window: [], target: null, teamOnly: true, hooks: ['payment'], prio: 110,
      p: { shareRate: F(0.05, 0, 1) } },
    { id: 'songlong', slug: 'khien_dong_doi', num: 23, name: 'Song Long Hợp Bích', nameVi: 'Khiên Đồng Đội', group: 6, kind: 'active', per: 'recharge', tags: ['team'], window: ['roll'], target: null, teamOnly: true, hooks: ['roll'], prio: 223,
      p: { uses: I(1, 1, 9), shields: I(1, 1, 3), ...RC } },
    { id: 'dongsinh', slug: 'vien_tro_dong_doi', num: 24, name: 'Đồng Sinh Cộng Tử', nameVi: 'Viện Trợ Đồng Đội', group: 6, kind: 'passive', per: 'recharge', tags: ['team'], window: [], target: null, teamOnly: true, hooks: ['debt'], prio: 130,
      p: { uses: I(1, 1, 9), capV0: F(0.1, 0, 1), passRate: F(0.75, 0.1, 1), ...RC } },
    { id: 'tamhuu', slug: 'hoi_quan', num: 25, name: 'Tâm Hữu Linh Tê', nameVi: 'Hội Quân', group: 6, kind: 'active', per: 'recharge', tags: ['team', 'replaces-roll'], window: ['roll'], target: 'ally', teamOnly: true, hooks: ['roll'], prio: 225,
      p: { uses: I(1, 1, 9), ...RC } },
    // ENG-5 / ENG-5c (owner spec 2026-12-24): Hoãn Nợ, number 26 (the numbers of the 25 older skills stay). Group 1, ACTIVE (the holder chooses), one use per recharge. `rounds` = the holder's own turns of grace (x).
    // Windows: 'debt' (the debt step is open, before anything is sold) and 'turn' (own turn, steps roll / jail / end, while an interest-bearing loan or mortgage exists, e.g. right after borrowing). It defers ALL
    // current debts at once (the engine decides how, by kind); it has no hook: nothing fires by itself (prio is kept at 125 for the order of the older ENG-5 notes)
    { id: 'hoanno', slug: 'hoan_no', num: 26, name: 'Hoãn Nợ Chi Thuật', nameVi: 'Hoãn Nợ', group: 1, kind: 'active', per: 'recharge', tags: ['self'], window: ['debt', 'turn'], target: null, teamOnly: false, hooks: [], prio: 125,
      p: { uses: I(1, 1, 9), rounds: I(2, 1, 4), ...RC } },
    // ENG-7 (owner design 2026-12-25): Điều Khiển, number 27. Group 5 (Khống Chế), ACTIVE, one foe. While the mark is on the target the SERVER throws the dice for him (a plain random pair): the throw
    // power he holds the ĐỔ button for is ignored, whatever the client sends. `turns` = how many of the target's THROWING turns it lasts (all throws of such a turn, the extra roll after doubles too).
    // Recharge 10 / 5 like the control class (12 / 6 until campaign camp1 wave 1, 2026-12-25); `turns` stays 1 (next step if it is still weak: candidate dieukhien-turns-2, balance/dieukhien-lab.js).
    { id: 'dieukhien', slug: 'dieu_khien', num: 27, name: 'Điều Khiển Thân Pháp', nameVi: 'Điều Khiển', group: 5, kind: 'active', per: 'recharge', tags: ['attack.single'], window: ['roll'], target: 'foe', teamOnly: false, hooks: ['turnStart', 'roll'], prio: 45,
      p: { uses: I(1, 1, 9), turns: I(1, 1, 3), ...RC_CONTROL } },
  ];
  freezeDeep(RAW_DEFS);
  // optional per skill: variants: { name: { text } } = named alternative effects for the Lab (none yet); the selected one is def.variant.

  const PER = ['match', 'recharge', 'lap', 'group', 'none'];
  const KINDS = Object.freeze(['trigger', 'use', 'blocked', 'wasted', 'recharge']);
  const MODES = Object.freeze(['solo', 'team']);
  const MAX_EVENTS = 2000; // bounded event log per state; older events are dropped (counted in S.dropped), S.stats keeps exact totals

  // marks / effects placed on a player (P.fx). max = how many of that kind a player can carry (null = unlimited)
  const MARKS = Object.freeze({
    freeze: { max: 1 },     // 18: no roll / move on each of the holder's next params.turns turns; each is consumed at its turn start (tickTurnStart)
    lock: { max: 1 },       // 13: no buy / build / upgrade / takeover during each of the holder's next params.turns turns
    zen: { max: 1 },        // 2 (Tàng Hình, ENG-3): the holder is invisible during params.turns of its own MOVE turns, the one it was placed in and the next turns - { turn: t, last: t + turns - 1 }; the id 'zen' is kept (UI, saved states)
    seal: { max: 1 },       // 19: skills sealed until the holder passes Start or S.round reaches untilRound
    rentUp: { max: 1 },     // 15: the next rent the holder pays is multiplied by x
    salaryCut: { max: 1 },  // 16: the next salary of the holder is cut by rate, the cut goes to `by`
    shield: { max: null },  // 23: blocks the next attack.single / debuff.rent aimed at the holder
    mirror: { max: 1 },     // 20: turns the next attack.single back on the attacker
    ctrl: { max: 1 },       // 27 (Điều Khiển, ENG-7): the server throws the holder's dice for the next params.turns turns in which he throws { id, by, left, armed, thrown }: left = throwing turns still to cover; armed = it is the holder's own turn now (set at his turn start, so a mark placed on a seat in mid-turn, by a reflected use, waits for his NEXT turn); thrown = the server threw for him in the current turn. A turn without a server throw (frozen, replaced roll) does not use a turn up
    deferred: { max: 1 },   // 26: the deferral state of Hoãn Nợ { to, amt, why, i, turn }: amt = the fixed debt still pending (0 = none, or already paid), turn = the holder's turn counter at which the grace ends (a pending debt falls due, a loan / mortgage interest pause ends)
    fullSale: { max: 1 },   // 1: properties sold during the current debt pay 100% (set / cleared by the engine hooks in S2)
    jailExit: { max: 1 },   // 4 (RETIRED by P5: Ngục Trung triggers on any double, the engine no longer places it; kept so older states and the registry tests still load)
  });
  // Turn-count rule of the marks that last a number of the holder's turns (freeze, lock: decided 2026-12-23, S1 assumption 12 / turns part): `t` = the holder's
  // turn counter (P.turns, advanced by tickTurnStart) when the mark is placed. Turn t + k is the k-th turn that STARTS after the placement. The mark covers the turns
  // `turn` = t + 1 ... `last` = t + params.turns, all complete turns of the holder, and nothing else: it is never early, late or cut short (passing Start does not
  // touch it, tickLap only ends seals). zen (Tàng Hình, ENG-3, decided 2026-12-24) is the exception: it covers the turn it is placed IN (`turn` = t, the holder's current turn) and the next params.turns - 1 turns (`last` = t + params.turns - 1), only while
  // that holder is the one moving (the engine asks isInvisible on the holder's own turn), and it ends when such a turn passes (endTurn). A zen without `last` is the retired Bế Quan of older states: inert, dropped at the next turn start.
  // A mark without `last` (written by a test or an older state) covers just the turn `turn`.
  const lastOf = f => (f.last === undefined ? f.turn : f.last);
  const SHIELDED = ['attack.single', 'debuff.rent'];
  const FORCED_PAYMENTS = Object.freeze(['rent', 'tax', 'toll', 'take', 'card', 'interest']); // forced payments (§5.3 trigger list)

  // ── registry ──────────────────────────────────────────────────────────────────────────────────────────────────
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  function freezeDeep(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k of Object.keys(o)) freezeDeep(o[k]); }
    return o;
  }
  function makeDef(raw) {
    const params = {}, ranges = {};
    for (const k of Object.keys(raw.p)) {
      const [v, min, max, int] = raw.p[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error('skill ' + raw.id + ': default of ' + k + ' is outside its range');
      params[k] = v; ranges[k] = { min, max, int: !!int };
    }
    if (!PER.includes(raw.per)) throw new Error('skill ' + raw.id + ': bad limit ' + raw.per);
    if (raw.per === 'recharge' && !('rechargeRounds' in params && 'rechargeLate' in params && 'lateRound' in params)) throw new Error('skill ' + raw.id + ': a recharging skill needs rechargeRounds, rechargeLate and lateRound');
    if (raw.per !== 'none' && !('uses' in params)) throw new Error('skill ' + raw.id + ': a limited skill needs params.uses');
    const def = {
      id: raw.id, slug: raw.slug, groupSlug: GROUP_SLUGS[raw.group - 1], num: raw.num, name: raw.name, nameVi: raw.nameVi, group: raw.group, kind: raw.kind,
      limit: Object.assign({ per: raw.per, n: raw.per === 'none' ? null : params.uses },
        raw.per === 'recharge' ? { every: params.rechargeRounds, late: params.rechargeLate, from: params.lateRound } : {}),
      tags: raw.tags.slice(), window: raw.window.slice(), target: raw.target || null, teamOnly: !!raw.teamOnly,
      hooks: raw.hooks.slice(), prio: raw.prio, params, ranges,
      variants: Object.assign({}, raw.variants || {}), variant: raw.variant || null,
    };
    if (def.variant !== null && !(def.variant in def.variants)) throw new Error('skill ' + raw.id + ': unknown variant ' + def.variant);
    return def;
  }
  // buildRegistry(rawDefs) → frozen { list (by number), byId, ids }
  function buildRegistry(rawDefs) {
    // byId has no prototype: ids come from players (picks, intents), so 'constructor' / '__proto__' / 'toString' must look up as unknown
    const list = rawDefs.map(makeDef).sort((a, b) => a.num - b.num), byId = Object.create(null);
    for (const d of list) {
      if (byId[d.id]) throw new Error('duplicate skill id ' + d.id);
      if (list.filter(x => x.num === d.num).length > 1) throw new Error('duplicate skill number ' + d.num);
      for (const h of d.hooks) if (!HOOKS.includes(h)) throw new Error('skill ' + d.id + ': unknown hook ' + h);
      byId[d.id] = d;
    }
    return freezeDeep({ list, byId, ids: list.map(d => d.id) });
  }
  const REGISTRY = buildRegistry(RAW_DEFS);

  // params that must hold together (checked after the overrides are applied)
  const CROSS = { sucdia: p => p.minSteps <= p.maxSteps };

  // withSkillParams(overrides[, base]) → a new frozen registry. overrides = { <skillId>: { params: { key: value }, variant: name | null } }
  // (the candidate-file format of §8: skills.<id>.params / skills.<id>.variant). Unknown skill ids / params keys / variants, non-numbers,
  // non-integers for counts and values outside the range declared next to the default are rejected with an Error; `base` is not changed.
  function withSkillParams(overrides, base) {
    base = base || REGISTRY;
    if (!isObj(overrides)) throw new Error('withSkillParams: overrides must be an object');
    const raws = base.list.map(d => {
      const p = {}; for (const k of Object.keys(d.params)) p[k] = [d.params[k], d.ranges[k].min, d.ranges[k].max, d.ranges[k].int ? 1 : 0];
      return { id: d.id, slug: d.slug, num: d.num, name: d.name, nameVi: d.nameVi, group: d.group, kind: d.kind, per: d.limit.per, tags: d.tags, window: d.window, target: d.target,
        teamOnly: d.teamOnly, hooks: d.hooks, prio: d.prio, p, variants: d.variants, variant: d.variant };
    });
    for (const id of Object.keys(overrides)) {
      const raw = raws.find(r => r.id === id), o = overrides[id];
      if (!raw) throw new Error('withSkillParams: unknown skill id ' + id);
      if (!isObj(o)) throw new Error('withSkillParams: ' + id + ' must be an object { params, variant }');
      for (const k of Object.keys(o)) if (k !== 'params' && k !== 'variant') throw new Error('withSkillParams: ' + id + ': unknown field ' + k + ' (use params / variant)');
      if (o.params !== undefined) {
        if (!isObj(o.params)) throw new Error('withSkillParams: ' + id + '.params must be an object');
        for (const k of Object.keys(o.params)) {
          const v = o.params[k], spec = raw.p[k];
          if (!spec) throw new Error('withSkillParams: ' + id + ': unknown param ' + k);
          if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('withSkillParams: ' + id + '.' + k + ' must be a finite number');
          if (spec[3] && !Number.isInteger(v)) throw new Error('withSkillParams: ' + id + '.' + k + ' must be an integer');
          if (v < spec[1] || v > spec[2]) throw new Error('withSkillParams: ' + id + '.' + k + ' = ' + v + ' is outside [' + spec[1] + ', ' + spec[2] + ']');
          spec[0] = v;
        }
      }
      if (o.variant !== undefined) {
        if (o.variant !== null && (typeof o.variant !== 'string' || !Object.prototype.hasOwnProperty.call(raw.variants, o.variant))) throw new Error('withSkillParams: ' + id + ': unknown variant ' + JSON.stringify(o.variant));
        raw.variant = o.variant;
      }
    }
    for (const r of raws) {
      const cross = CROSS[r.id];
      if (cross && !cross(Object.fromEntries(Object.keys(r.p).map(k => [k, r.p[k][0]])))) throw new Error('withSkillParams: ' + r.id + ': params contradict each other');
    }
    return buildRegistry(raws);
  }

  // hookOrder(reg, hook[, ids]) → ids of the skills that take part in a hook of §6, in prio order (each skill once)
  function hookOrder(reg, hook, ids) {
    if (!HOOKS.includes(hook)) throw new Error('unknown hook ' + hook);
    return reg.list.filter(d => d.hooks.includes(hook) && (!ids || ids.includes(d.id))).sort((a, b) => a.prio - b.prio).map(d => d.id);
  }
  // HIDDEN_SKILLS (owner decision 2026-12-24): skills kept in the registry / engine / tests / sandbox but not offered to players: the lobby picker, the rules hub and the
  // random draws (engine, computers, Lab pick pools) skip them. To hide or show a skill, edit this list only. Explicit picks (tests, sandbox, Lab `--skills`) still work.
  const HIDDEN_SKILLS = Object.freeze(['dinhthan', 'nguctrung']); // 2026-12-26: Cướp Đường (nguctrung) hidden until it is re-tuned (owner: too weak)
  const isHidden = id => HIDDEN_SKILLS.includes(id);
  // pool(reg, mode[, { hidden: true }]) → ids a player may pick (Solo 22, Team 26; hidden skills only with { hidden: true })
  const pool = (reg, mode, o) => reg.list.filter(d => (mode === 'team' || !d.teamOnly) && ((o && o.hidden) || !isHidden(d.id))).map(d => d.id);
  // validatePicks(reg, picks, { mode }) → { ok: true } | { ok: false, error: 'count' | 'type' | 'unknown' | 'duplicate' | 'team-only', id? }
  function validatePicks(reg, picks, opts) {
    const mode = (opts && opts.mode) || 'solo';
    if (!MODES.includes(mode)) throw new Error('unknown mode ' + mode);
    if (!Array.isArray(picks) || picks.length !== 2) return { ok: false, error: 'count' };
    for (const id of picks) { if (typeof id !== 'string') return { ok: false, error: 'type' }; if (!reg.byId[id]) return { ok: false, error: 'unknown', id }; }
    if (picks[0] === picks[1]) return { ok: false, error: 'duplicate', id: picks[0] };
    for (const id of picks) if (reg.byId[id].teamOnly && mode !== 'team') return { ok: false, error: 'team-only', id };
    return { ok: true };
  }
  // amount helper: a share of a base (V0, a group's base price, a payment), rounded to a multiple of `unit` (default 1 = whole money). The engine's
  // money idiom is r10, so it passes unit 10: share(130, 0.05, 10) = 10, share(40, 0.05, 10) = 0 (an amount that rounds to 0 does nothing).
  // Same rounding as the engine's r10 = Math.round(v / 10) * 10. unit must be a positive finite number.
  function share(base, rate, unit) {
    const u = unit === undefined ? 1 : unit;
    if (typeof u !== 'number' || !Number.isFinite(u) || u <= 0) throw new Error('share: unit must be a positive number');
    return Math.round(base * rate / u) * u;
  }

  // Viện Trợ Đồng Đội (24): a lossy transfer. The helper pays `pay` and the teammate receives `recv` = floor10(pay x passRate) at most (the rest is lost to the bank), so helping
  // is never free. cap = most the helper may PAY (a share of V0), need = the teammate's shortfall, cash = the helper's cash. The teammate never receives more than `need`, and the
  // helper pays the least that gives `recv`. Everything is a multiple of `unit` (10). { pay: 0, recv: 0 } when nothing can be sent.
  function aidAmounts(cap, rate, need, cash, unit) {
    const u = unit === undefined ? 1 : unit, up = x => Math.ceil(x / u - 1e-9) * u, down = x => Math.floor(x / u + 1e-9) * u;
    const pay0 = Math.min(cap, up(need / rate), down(cash));
    const recv = Math.min(need, down(pay0 * rate));
    if (!(recv > 0)) return { pay: 0, recv: 0 };
    return { pay: Math.min(pay0, up(recv / rate)), recv };
  }

  // ── state (G.skills) ─────────────────────────────────────────────────────────────────────────────────────────
  // {
  //   v: 1, mode: 'solo' | 'team', v0, round,                 round = table round (G.round), updated by tickRound / tickTurnStart
  //   pl: [ { ids: [a, b] | [],                               the 2 picks ([] = seat without skills)
  //           laps, turns,                                    P.laps copy (tickLap) and number of turns started by the seat (tickTurnStart)
  //           used: { id: n },                                uses this match (all limits)
  //           rc: { id: { cap, every, late, from, q: [{ at, due }] } }, only once a recharging skill was used: one entry per charge spent and not back yet (use round, round it returns)
  //           lapUsed: { id: { lap, n } },                    uses in the lap `lap` (per-lap limits; stale once P.laps moves on)
  //           groups: { id: { group: n } },                   uses per colour group (once-per-group limits)
  //           rollSkill: bool,                                a replace-the-roll skill was used this turn (at most one per turn)
  //           fx: [ { id: 'shield' | 'mirror' | ..., ...} ]   marks on this seat (MARKS), data in each mark
  //   } ],
  //   traps: { square: { owner, until } }, wards: { square: { owner } }     trap: until = owner's P.laps at which it ends; ward = the 'hot' mark of Sốt Đất (cuucung): no end by laps, one per owner
  //   events: [ { id, seat, kind, value } ], dropped, stats: { seat: { id: { kind: { n, value } } } }
  // }
  // newState(reg, { mode, v0, picks, round }): `picks` has one entry per seat of the game, so the state exists for every seat: the entry of a seat
  // that has no skills (an empty seat, a player who picked none) is null / undefined and gives { ids: [] }. The engine always passes picks of
  // length NS (null for empty seats). A seat index outside `picks` has no state: the readers (hasMark, isLocked, isInvisible, isSealed, why,
  // consumeMark, removeMarks, tickTurnStart, tickLap, clearSeat) treat it as "nothing there" instead of throwing; the writers that need a state
  // (usesLeft, spend, addMark, placeEffect) still throw, which is a bug in the caller.
  function newState(reg, o) {
    o = o || {};
    const mode = o.mode || 'solo';
    if (!MODES.includes(mode)) throw new Error('newState: unknown mode ' + mode);
    if (typeof o.v0 !== 'number' || !Number.isFinite(o.v0) || o.v0 < 0) throw new Error('newState: v0 must be a number >= 0');
    const picks = o.picks || [];
    if (!Array.isArray(picks)) throw new Error('newState: picks must be an array with one entry per seat');
    const pl = Array.from({ length: picks.length }, (_, s) => { // Array.from: a hole in `picks` is a seat without skills, not a missing seat
      const ids = picks[s];
      if (ids !== null && ids !== undefined) { const r = validatePicks(reg, ids, { mode }); if (!r.ok) throw new Error('newState: seat ' + s + ' picks: ' + r.error + (r.id ? ' (' + r.id + ')' : '')); }
      return { ids: ids ? ids.slice() : [], laps: 0, turns: 0, used: {}, lapUsed: {}, groups: {}, rollSkill: false, fx: [] };
    });
    return { v: 1, mode, v0: o.v0, round: o.round || 0, pl, traps: {}, wards: {}, events: [], dropped: 0, stats: {} };
  }
  // seatOf(S, seat) → the state of the seat, or null when it has none (a seat outside the `picks` given to newState, or not a seat at all)
  const seatOf = (S, seat) => (Number.isInteger(seat) && seat >= 0 ? S.pl[seat] || null : null);
  function player(S, seat) {
    const P = seatOf(S, seat);
    if (!P) throw new Error('no skill state for seat ' + seat);
    return P;
  }

  // ── limits ────────────────────────────────────────────────────────────────────────────────────────────────────
  // rounds a charge spent (or regained) in `round` waits for the next one: the late wait when that round is lateRound or later
  const rechargeWait = (e, round) => (round >= e.from ? e.late : e.every);
  // nextCharge(S, seat, id) → the table round in which the next missing charge of a recharging skill returns, or null (nothing missing / not a recharging skill / no such seat)
  function nextCharge(S, seat, id) {
    const P = seatOf(S, seat), e = P && P.rc && P.rc[id];
    return e && e.q.length ? Math.min(...e.q.map(c => c.due)) : null;
  }
  // countUse(S, reg, seat, id[, n]): books n uses (default 1) of the seat in the current round: the total counter and, for a recharging skill, one clock per charge (due = round + wait).
  // spend() calls it; tests that need a spent skill call it instead of writing the state.
  function countUse(S, reg, seat, id, n) {
    const d = reg.byId[id], P = player(S, seat), k = n === undefined ? 1 : n;
    P.used[id] = (P.used[id] || 0) + k;
    if (d.limit.per !== 'recharge') return;
    const rc = P.rc || (P.rc = {}), e = rc[id] || (rc[id] = { cap: d.limit.n, every: d.limit.every, late: d.limit.late, from: d.limit.from, q: [] });
    for (let i = 0; i < k; i++) e.q.push({ at: S.round, due: S.round + rechargeWait(e, S.round) });
  }
  // usesLeft(S, reg, seat, id[, { group }]) → uses left under the skill's limit (Infinity when unlimited). Per group needs ctx.group.
  // A skill limited per colour group (nhatban) THROWS without { group }, and so do canUse / why (after the cheaper checks: a seat that did not pick
  // it, a sealed seat, a team-only skill in Solo or a wrong window answer 'not-picked' / 'sealed' / 'team-only' / 'window' first) and spend. It is a
  // bug of the caller, not a game state: nhatban is passive, so legalActions never lists it and never calls these without a group; the engine passes
  // the colour group of the completed set at its only hook (ownership change).
  function usesLeft(S, reg, seat, id, ctx) {
    const d = reg.byId[id], P = player(S, seat);
    if (!d) throw new Error('unknown skill ' + id);
    const n = d.limit.n;
    switch (d.limit.per) {
      case 'none': return Infinity;
      case 'match': return n - (P.used[id] || 0);
      case 'recharge': return n - ((P.rc && P.rc[id] && P.rc[id].q.length) || 0);
      case 'lap': { const r = P.lapUsed[id]; return n - (r && r.lap === P.laps ? r.n : 0); }
      default: {
        if (!ctx || ctx.group === undefined || ctx.group === null) throw new Error('skill ' + id + ' is limited per group: pass { group }');
        return n - ((P.groups[id] || {})[String(ctx.group)] || 0);
      }
    }
  }
  // Where the durable effect of a skill lands (what placeEffect writes): the mark it adds and on whom ('self' = the user, 'target' = ctx.target),
  // or the table of the square it writes. Q3 (approved 2026-12-23): a target that already carries a mark of that kind, a square that already has a
  // trap / ward and a seat that already has its zen / mirror up is an INVALID target: the action is refused and no use is spent.
  const PLACES = freezeDeep({
    bequan: { mark: 'zen', at: 'self' }, cankhon: { mark: 'mirror', at: 'self' },
    phongtoa: { mark: 'lock', at: 'target' }, dinhthan: { mark: 'freeze', at: 'target' }, phongan: { mark: 'seal', at: 'target' }, dieukhien: { mark: 'ctrl', at: 'target' },
    tauhoa: { mark: 'rentUp', at: 'target' }, tietlo: { mark: 'salaryCut', at: 'target' },
    diavong: { table: 'traps', at: 'square' }, cuucung: { table: 'wards', at: 'square' },
  });
  // carries(S, user, id, ctx) → true when the effect of skill `id` is already there: on the user (self skills), on ctx.target, or on ctx.square.
  // A target / square that ctx does not name is unknown, so nothing is reported (the engine passes it as soon as it knows it). Shields are unlimited.
  // ctx.live (optional, function (entry, square) → bool): for a square, an entry that is not live does not count as "already there" (the engine passes its own criterion,
  // squareEffectOf's: the square still belongs to the placer and the placer is in the game). S1 itself never removes or changes anything because of it.
  function carries(S, user, id, ctx) {
    const pl = Object.prototype.hasOwnProperty.call(PLACES, id) ? PLACES[id] : null;
    if (!pl) return false;
    if (pl.at === 'square') {
      const sq = ctx && ctx.square;
      if (!Number.isInteger(sq)) return false;
      const e = S[pl.table][sq];
      return !!e && !(typeof ctx.live === 'function' && !ctx.live(e, sq)); // ctx.live(entry, square) = false: a stale entry (the engine decides), it does not count
    }
    const P = seatOf(S, pl.at === 'self' ? user : ctx && ctx.target);
    return !!P && P.fx.some(f => f.id === pl.mark);
  }
  // why(S, reg, seat, id[, ctx]) → null when the seat may use / trigger the skill now, else the first reason:
  // 'unknown' | 'not-picked' | 'team-only' | 'sealed' | 'window' | 'turn' | 'limit' | 'marked'.  ctx = { window, group, target, square, ignoreSeal }
  // 'marked' (last, Q3): the effect is already there, on the user (bequan, cankhon), on ctx.target (13, 15, 16, 18, 19) or on ctx.square (17, 21).
  function why(S, reg, seat, id, ctx) {
    ctx = ctx || {};
    const d = reg.byId[id], P = seatOf(S, seat);
    if (!d) return 'unknown';
    if (!P || !P.ids.includes(id)) return 'not-picked';
    if (d.teamOnly && S.mode !== 'team') return 'team-only';
    if (!ctx.ignoreSeal && isSealed(S, seat)) return 'sealed';
    if (ctx.window !== undefined && !d.window.includes(ctx.window)) return 'window';
    if (d.tags.includes('replaces-roll') && P.rollSkill) return 'turn';
    if (usesLeft(S, reg, seat, id, ctx) <= 0) return 'limit';
    return carries(S, seat, id, ctx) ? 'marked' : null;
  }
  const canUse = (S, reg, seat, id, ctx) => why(S, reg, seat, id, ctx) === null;
  // spend(S, reg, seat, id[, ctx]) → true and the use is counted, or false (nothing changes) when canUse is false. A sealed seat spends nothing,
  // and neither does a use on a target / square that already carries the effect (pass ctx.target / ctx.square when they are known: Q3).
  function spend(S, reg, seat, id, ctx) {
    if (why(S, reg, seat, id, ctx) !== null) return false;
    const d = reg.byId[id], P = player(S, seat);
    countUse(S, reg, seat, id);
    if (d.limit.per === 'lap') { const r = P.lapUsed[id]; P.lapUsed[id] = { lap: P.laps, n: r && r.lap === P.laps ? r.n + 1 : 1 }; }
    if (d.limit.per === 'group') { const g = P.groups[id] || (P.groups[id] = {}), k = String(ctx.group); g[k] = (g[k] || 0) + 1; }
    if (d.tags.includes('replaces-roll')) P.rollSkill = true;
    return true;
  }

  // groupNote(S, seat, id, key[, value]) -> the number a per-group skill keeps under `key` in its P.groups[id] table (0 when none); with `value` it is written first.
  // P5 (Sưu Tầm Sinh Lời): `String(group)` holds the paid completions (spend), 'p<group>' = 1 once the partial reward of that group was seen, 'l<group>' = the level (0 / 1 / 2)
  // of the group at the last scan, so a reward is paid when a level is REACHED and a group that is lost and won again is paid again (not while it stays owned).
  function groupNote(S, seat, id, key, value) {
    const g = player(S, seat).groups[id] || (value === undefined ? null : (player(S, seat).groups[id] = {}));
    if (value !== undefined) g[String(key)] = value;
    return g ? g[String(key)] || 0 : 0;
  }

  // ── marks (effects placed on a seat) ─────────────────────────────────────────────────────────────────────────
  // addMark(S, seat, mark) → true, or false when the seat already carries the maximum of that kind. The engine never gets here on a legal path
  // (why / resolveTargeted refuse a target that already carries the mark before anything is spent, Q3): false remains for a reflected effect that
  // lands on an attacker who carries the mark already (the use is then spent and the engine records 'wasted').
  function addMark(S, seat, mark) {
    const P = player(S, seat);
    if (!isObj(mark) || !MARKS[mark.id]) throw new Error('unknown mark ' + (mark && mark.id));
    const max = MARKS[mark.id].max;
    if (max !== null && P.fx.filter(f => f.id === mark.id).length >= max) return false;
    P.fx.push(JSON.parse(JSON.stringify(mark)));
    return true;
  }
  // The readers below never throw for a seat without state (see newState): such a seat has no marks.
  const hasMark = (S, seat, id) => { const P = seatOf(S, seat); return !!P && P.fx.some(f => f.id === id); };
  // consumeMark(S, seat, id) → the mark that was removed (the oldest of that kind), or null. Each mark is consumed exactly once.
  function consumeMark(S, seat, id) {
    const P = seatOf(S, seat), i = P ? P.fx.findIndex(f => f.id === id) : -1;
    return i < 0 ? null : P.fx.splice(i, 1)[0];
  }
  const removeMarks = (S, seat, id) => { const P = seatOf(S, seat); if (!P) return 0; const n = P.fx.length; P.fx = P.fx.filter(f => f.id !== id); return n - P.fx.length; };
  // sealed: skills cannot be used and passives do not trigger (§5.19). Ends at the next Start pass (tickLap) or when S.round reaches untilRound.
  const isSealed = (S, seat) => { const P = seatOf(S, seat); return !!P && P.fx.some(f => f.id === 'seal' && S.round < f.untilRound); };
  // locked: during each of the holder's turns turn ... last the lock from skill 13 is active (see lastOf)
  const isLocked = (S, seat) => { const P = seatOf(S, seat); return !!P && P.fx.some(f => f.id === 'lock' && f.turn <= P.turns && P.turns <= lastOf(f)); };
  // invisible (skill 2, Tàng Hình): the holder's current turn is one of the move turns of its zen mark. The engine also requires that it is the holder's own turn (a foe's turn never sees the aura at work)
  const isInvisible = (S, seat) => { const P = seatOf(S, seat); return !!P && P.fx.some(f => f.id === 'zen' && f.last !== undefined && f.turn <= P.turns && P.turns <= f.last); };
  // controlled (skill 27, Điều Khiển): the holder's dice are thrown by the server NOW = it is a turn of the holder in which the ctrl mark is armed (tickTurnStart arms it). The engine also requires that it is the holder's own turn
  const isControlled = (S, seat) => { const P = seatOf(S, seat); return !!P && P.fx.some(f => f.id === 'ctrl' && f.armed === true); };
  // noteThrow(S, seat) → the ctrl mark when the server threw for the seat (it is remembered: the turn counts as a throwing turn), else null
  function noteThrow(S, seat) {
    const P = seatOf(S, seat), f = P && P.fx.find(x => x.id === 'ctrl' && x.armed === true);
    if (!f) return null;
    f.thrown = true;
    return f;
  }
  // endCtrl(S, seat) → { ended, left } | null (no ctrl mark): the holder's turn passes. An armed mark that saw a throw loses one turn (left - 1) and ends at 0; a turn without a throw (frozen, replaced roll) costs nothing; the mark is disarmed
  // until the holder's next turn starts. A mark that is not armed (placed by a reflected use during the holder's own turn) is untouched.
  function endCtrl(S, seat) {
    const P = seatOf(S, seat), f = P && P.fx.find(x => x.id === 'ctrl');
    if (!f || f.armed !== true) return null;
    if (f.thrown) f.left--;
    f.armed = false; f.thrown = false;
    if (f.left > 0) return { ended: false, left: f.left };
    P.fx = P.fx.filter(x => x !== f);
    return { ended: true, left: 0 };
  }
  // endTurn(S, seat): the holder's turn passes. A zen whose last move turn this was is consumed. true = a mark was consumed (the engine writes the `end` step)
  function endTurn(S, seat) {
    const P = seatOf(S, seat); if (!P) return false;
    const n = P.fx.length; P.fx = P.fx.filter(f => !(f.id === 'zen' && (f.last === undefined || P.turns >= f.last)));
    return P.fx.length < n;
  }

  // placeEffect(S, reg, id, ctx) → true when the effect was placed, false when a mark of that kind was already there. A false result is not a normal
  // outcome any more (Q3): the caller refuses such a target before spending (why / canUse with ctx.target / ctx.square, resolveTargeted), so it only
  // happens for an effect reflected onto an attacker who carries the mark already. Shields are the exception: they are unlimited.
  // Puts the durable effect of a skill on the right seat with the numbers of its params. ctx = { by, on, square }:
  // by = the user; on = the target seat (13, 15, 16, 18, 19) or the teammate (23: missing / null / equal to `by` = the teammate is out, only `by`
  // gets the shields); square for 17 / 21. Applies no money or position change.
  function placeEffect(S, reg, id, ctx) {
    const d = reg.byId[id], p = d && d.params, by = ctx.by, on = ctx.on;
    if (!d) throw new Error('unknown skill ' + id);
    switch (id) {
      case 'bequan': { const t = player(S, by).turns; return addMark(S, by, { id: 'zen', by, turn: t, last: t + p.turns - 1 }); } // the current turn and the next params.turns - 1 (Tàng Hình, ENG-3)
      case 'phongtoa': { const t = player(S, on).turns; return addMark(S, on, { id: 'lock', by, turn: t + 1, last: t + p.turns }); }
      case 'dinhthan': { const t = player(S, on).turns; return addMark(S, on, { id: 'freeze', by, turn: t + 1, last: t + p.turns }); }
      case 'phongan': return addMark(S, on, { id: 'seal', by, untilRound: S.round + p.maxRounds });
      case 'dieukhien': return addMark(S, on, { id: 'ctrl', by, left: p.turns, armed: false, thrown: false });
      case 'tauhoa': return addMark(S, on, { id: 'rentUp', by, x: p.rentMult });
      case 'tietlo': return addMark(S, on, { id: 'salaryCut', by, rate: p.cutRate });
      case 'cankhon': return addMark(S, by, { id: 'mirror', by });
      case 'songlong': { let any = false; for (const s of on === undefined || on === null || on === by ? [by] : [by, on]) for (let k = 0; k < p.shields; k++) any = addMark(S, s, { id: 'shield', by }) || any; return any; }
      case 'diavong': return placeSquare(S, 'traps', by, ctx.square, player(S, by).laps + p.laps);
      case 'cuucung': return placeSquare(S, 'wards', by, ctx.square); // Sốt Đất: no `until`; the engine removes the old mark of `by` first (removeWardsOf) when the skill is used again
      default: throw new Error('skill ' + id + ' places no durable effect');
    }
  }
  function placeSquare(S, table, owner, square, until) {
    if (!Number.isInteger(square) || square < 0) throw new Error('placeEffect: square must be a non-negative integer');
    if (S[table][square]) return false; // one trap / ward per square
    S[table][square] = until === undefined ? { owner } : { owner, until };
    return true;
  }
  // removeSquareEffect(S, square) → { trap, ward }: removes the trap and the ward of a square because its property changed owner (Q4) and returns what
  // was removed ({ owner, until } or null). A square that has neither is not an error. Called by the engine at S2-F, not by anything here.
  function removeSquareEffect(S, square) {
    if (!Number.isInteger(square) || square < 0) throw new Error('removeSquareEffect: square must be a non-negative integer');
    const out = { trap: S.traps[square] || null, ward: S.wards[square] || null };
    delete S.traps[square]; delete S.wards[square];
    return out;
  }
  // clearSeat(S, seat) → { traps: [squares], wards: [squares] }: the seat went bankrupt (Q4): the traps and wards it owns are dropped. Its state (picks,
  // uses, stats) stays, and so do its marks and the marks it placed on others. Never throws, also for a seat without state. Called by the engine at S2-G.
  function clearSeat(S, seat) {
    const out = { traps: [], wards: [] };
    for (const table of ['traps', 'wards']) for (const sq of Object.keys(S[table])) if (S[table][sq].owner === seat) { delete S[table][sq]; out[table].push(Number(sq)); }
    return out;
  }
  // removeWardsOf(S, seat) → [squares]: Sốt Đất used again by `seat`: its earlier hot mark(s) are removed (a seat has at most one) and the squares are returned for the 'end' step
  function removeWardsOf(S, seat) {
    const out = [];
    for (const sq of Object.keys(S.wards)) if (S.wards[sq].owner === seat) { delete S.wards[sq]; out.push(Number(sq)); }
    return out;
  }
  // removeWard(S, square) → the hot mark of the square ({ owner } or null) and deletes it (consumed by a foe's stop, ownership change, mortgage)
  function removeWard(S, square) { const e = S.wards[square] || null; delete S.wards[square]; return e; }
  const trapAt = (S, square) => S.traps[square] || null;
  const wardAt = (S, square) => S.wards[square] || null;
  // scanTraps(S, reg, path, mover, rng[, isFoe]) → { square, index, owner } of the first trap that fires, or null (§6.4). `path` = the squares the
  // mover passes, in order, WITHOUT the square where the move would end (a trap on the stop square does not fire, O9). Only a foe's trap can
  // fire; every eligible trap takes exactly one rng() and the first that fires (rng() < params.chance) is removed. Traps stay while their owner is sealed.
  function scanTraps(S, reg, path, mover, rng, isFoe) {
    if (typeof rng !== 'function') throw new Error('scanTraps: pass an rng() function');
    const chance = reg.byId.diavong.params.chance;
    for (let i = 0; i < path.length; i++) {
      const t = S.traps[path[i]];
      if (!t || t.owner === mover || (isFoe && !isFoe(t.owner, mover))) continue;
      if (rng() < chance) { delete S.traps[path[i]]; return { square: path[i], index: i, owner: t.owner }; }
    }
    return null;
  }
  // randomCard(hold, rng) → the type of one random card taken from a hold { type: count } (each card equally likely), or null when empty
  // (Diệu Thủ reflected: the target takes a random card from the user). Types are read in sorted order so the result only depends on rng.
  function randomCard(hold, rng) {
    if (typeof rng !== 'function') throw new Error('randomCard: pass an rng() function');
    const types = Object.keys(hold).sort().filter(t => hold[t] > 0), total = types.reduce((a, t) => a + hold[t], 0);
    if (!total) return null;
    let r = Math.floor(rng() * total);
    for (const t of types) { if (r < hold[t]) return t; r -= hold[t]; }
    return types[types.length - 1];
  }

  // ── time ──────────────────────────────────────────────────────────────────────────────────────────────────────
  // tickRound(S, round): the table round advanced; seals that ran 3 rounds end and recharging skills get their charges back (a charge whose `next` round is reached).
  // Returns the seats whose seal ended; the array also carries a non-enumerable `recharged`: [{ seat, id, n }] (n = uses the seat has now), in seat / pick order.
  // A skipped round (a jump of several rounds) regains every charge whose round has passed.
  function tickRound(S, round) {
    if (typeof round !== 'number' || round < S.round) throw new Error('tickRound: round must not go back');
    S.round = round;
    const ended = [], recharged = [];
    Object.defineProperty(ended, 'recharged', { value: recharged, enumerable: false });
    S.pl.forEach((P, s) => {
      if (!P.rc) return;
      for (const id of P.ids) {
        const e = P.rc[id];
        if (!e || !e.q.length) continue;
        const before = e.q.length;
        e.q = e.q.filter(c => c.due > S.round);
        for (let k = before; k > e.q.length; k--) recharged.push({ seat: s, id, n: e.cap - k + 1 }); // k = charges spent just before this one came back
      }
    });
    S.pl.forEach((P, s) => { const n = P.fx.length; P.fx = P.fx.filter(f => !(f.id === 'seal' && S.round >= f.untilRound)); if (P.fx.length < n) ended.push(s); });
    return ended;
  }
  // tickLap(S, seat, laps): the seat passed Start (P.laps is now `laps`): per-lap counters reset, the seal on the seat ends, and the seat's traps
  // whose lap is over disappear (a Sốt Đất ward has no lap). Returns { seal: bool, traps: [squares], wards: [] } for the animation steps.
  function tickLap(S, seat, laps) {
    const P = seatOf(S, seat);
    if (!P) return { seal: false, traps: [], wards: [] }; // a seat without state has nothing to tick
    if (!Number.isInteger(laps) || laps < P.laps) throw new Error('tickLap: laps must not go back');
    P.laps = laps;
    for (const id of Object.keys(P.lapUsed)) if (P.lapUsed[id].lap !== laps) delete P.lapUsed[id];
    const n = P.fx.length; P.fx = P.fx.filter(f => f.id !== 'seal');
    const out = { seal: P.fx.length < n, traps: [], wards: [] };
    // only traps end with a lap; the ward table (Sốt Đất marks) never does, `wards` stays in the result (always empty) for the callers' shape
    for (const sq of Object.keys(S.traps)) if (S.traps[sq].owner === seat && S.traps[sq].until <= laps) { delete S.traps[sq]; out.traps.push(Number(sq)); }
    return out;
  }
  // tickTurnStart(S, seat[, { round }]) (§6.1): a turn of the seat starts. Counts the turn, clears the once-per-turn flag of replace-the-roll skills,
  // consumes one turn of a freeze mark (→ frozen: skip the roll and the move), ends a lock whose last turn is over and the zen of skill 2 (see lastOf).
  // Returns { frozen: bool, expired: [mark ids] }.
  function tickTurnStart(S, seat, ctx) {
    const P = seatOf(S, seat), out = { frozen: false, expired: [] };
    if (ctx && ctx.round !== undefined) tickRound(S, ctx.round);
    if (!P) return out; // a seat without state has no turns to count
    P.turns++; P.rollSkill = false;
    P.fx = P.fx.filter(f => {
      let keep = true;
      if (f.id === 'freeze') { if (f.turn <= P.turns && P.turns <= lastOf(f)) out.frozen = true; keep = P.turns < lastOf(f); } // each frozen turn is consumed at its start
      else if (f.id === 'lock') keep = P.turns <= lastOf(f);
      else if (f.id === 'ctrl') { f.armed = true; f.thrown = false; } // Điều Khiển: from this turn start on the server throws for the holder
      else if (f.id === 'zen') keep = f.last !== undefined && P.turns <= f.last; // safety net: endTurn removes it when its last move turn passes
      if (!keep) out.expired.push(f.id);
      return keep;
    });
    return out;
  }

  // ── money hooks (anti-loop, §6.6) ─────────────────────────────────────────────────────────────────────────────
  // paymentHooks(reg, S, move) → { kimdan, tamlinh }: which payment hooks a money move may fire.
  // move = { kind, amount }. Only forced payments (rent, tax, toll, take, card, interest) can fire Cửu Chuyển, and only when amount >= minPaymentV0 × V0;
  // only rent fires Tâm Linh. Everything else fires nothing: skill / bank money (refund, share, bonus, transfer, split), purchases, voluntary fees,
  // bets, gifts, lost income. So a refund or a share never starts another payment hook. (Whether the owner may use the skill is canUse.)
  function paymentHooks(reg, S, move) {
    const out = { kimdan: false, tamlinh: false };
    if (!move || !(move.amount > 0) || !FORCED_PAYMENTS.includes(move.kind)) return out;
    out.kimdan = move.amount >= reg.byId.kimdan.params.minPaymentV0 * S.v0;
    out.tamlinh = move.kind === 'rent';
    return out;
  }

  // ── metric events (§8) ────────────────────────────────────────────────────────────────────────────────────────
  // metricEvent(id, seat, kind, value) → { id, seat, kind, value }; value = money or squares gained by the user and lost by foes (default 0).
  function metricEvent(id, seat, kind, value) {
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(REGISTRY.byId, id)) throw new Error('metricEvent: id must be a skill id');
    if (!Number.isInteger(seat) || seat < 0) throw new Error('metricEvent: seat must be a non-negative integer');
    if (!KINDS.includes(kind)) throw new Error('metricEvent: kind must be one of ' + KINDS.join(', '));
    const v = value === undefined ? 0 : value;
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('metricEvent: value must be a finite number');
    return { id, seat, kind, value: v };
  }
  // record(S, ev): appends to S.events (at most MAX_EVENTS, the oldest are dropped and counted) and adds to the exact totals S.stats[seat][id][kind].
  function record(S, ev) {
    const e = metricEvent(ev.id, ev.seat, ev.kind, ev.value);
    S.events.push(e);
    if (S.events.length > MAX_EVENTS) { S.events.shift(); S.dropped++; }
    const bySeat = S.stats[e.seat] || (S.stats[e.seat] = {}), byId = bySeat[e.id] || (bySeat[e.id] = {});
    const c = byId[e.kind] || (byId[e.kind] = { n: 0, value: 0 });
    c.n++; c.value += e.value;
    return e;
  }
  const drainEvents = S => S.events.splice(0, S.events.length);

  // ── order of resolution of a targeted skill (§6.2) ───────────────────────────────────────────────────────────
  // resolveTargeted(S, reg, ctx) → { blocked, reflected, applied, reason, by, on, steps }. ctx = { id, user, target, window, valid, isFoe, reflected, record }:
  //   1. the user may use it (picked, team rule, not sealed, window, once per turn for replace-the-roll, limit) → else blocked 'seal' / 'invalid' (reason),
  //   2. the target is valid: ctx.valid !== false, a different seat, a foe when ctx.isFoe is given for a 'foe' skill → else blocked 'invalid' (reason 'target'),
  //      and it does not already carry the mark this skill places (freeze, lock, seal, rentUp, salaryCut) → else blocked 'invalid' (reason 'marked'; Q3),
  //      from here on the use is SPENT (also when the effect is turned back or blocked),
  //   3. Càn Khôn Kính of the target, attack.single only: the mirror is consumed, the effect now goes from the target (by) back to the user (on): reflected,
  //   4. a shield of the seat the effect lands on (attack.single and debuff.rent): the shield is consumed → blocked 'shield', nothing applies,
  //   5. otherwise applied: apply the effect `by` → `on` (money / position / marks are S2 and placeEffect).
  // blocked = what stopped the original effect: 'seal' | 'invalid' | 'mirror' (turned back) | 'shield' | null.
  // applied (decided 2026-12-23, S1 assumption 5): true = a real effect is applied, the original one or the reflected one (by -> on); reflected = true only says the effect was
  // turned back on the attacker. A skill tagged 'symmetric' (Di Hình) has no reflected effect: reflected true, applied false, the use is spent, a shield is not consumed.
  // 'invalid' never spends the use; its reason says why: 'unknown' / 'not-targeted' / canUse's reasons / 'target' (bad seat) / 'marked' (already carries it).
  // A reflected effect is never reflected again: a mirror of the attacker stays, and ctx.reflected = true (a re-resolved reflected effect) skips steps 1-3.
  // Nothing here moves money or tokens. Metric events (value 0, S2 adds the amounts): 'blocked' for the user's skill, 'trigger' for the mirror / shield used.
  function resolveTargeted(S, reg, ctx) {
    const d = reg.byId[ctx.id], out = { blocked: null, reflected: !!ctx.reflected, applied: false, reason: null, by: ctx.user, on: ctx.target, steps: [] };
    const step = (k, ok, more) => out.steps.push(Object.assign({ k, ok }, more));
    const rec = ctx.record !== false;
    const stop = (blocked, reason, k) => { out.blocked = blocked; out.reason = reason; step(k, false, { reason }); return out; };
    if (!ctx.reflected) {
      if (!d || (d.target !== 'foe' && d.target !== 'ally')) return stop('invalid', d ? 'not-targeted' : 'unknown', 'user');
      const w = why(S, reg, ctx.user, ctx.id, { window: ctx.window });
      if (w === 'sealed') { if (rec) record(S, metricEvent(ctx.id, ctx.user, 'blocked')); return stop('seal', 'sealed', 'user'); }
      if (w) return stop('invalid', w, 'user');
      step('user', true);
      const t = ctx.target;
      const bad = ctx.valid === false || !Number.isInteger(t) || !S.pl[t] || t === ctx.user || (d.target === 'foe' && ctx.isFoe && !ctx.isFoe(ctx.user, t));
      if (bad) return stop('invalid', 'target', 'target');
      if (carries(S, ctx.user, ctx.id, { target: t })) return stop('invalid', 'marked', 'target'); // Q3: refused, nothing spent
      step('target', true);
      spend(S, reg, ctx.user, ctx.id, { window: ctx.window });
      if (d.tags.includes('attack.single') && consumeMark(S, t, 'mirror')) {
        out.blocked = 'mirror'; out.reflected = true; out.by = t; out.on = ctx.user;
        step('mirror', true, { by: t, on: ctx.user });
        if (rec) { record(S, metricEvent('cankhon', t, 'trigger')); record(S, metricEvent(ctx.id, ctx.user, 'blocked')); }
        // a symmetric effect (Di Hình: the swap) turned back is the same swap: there is nothing left to apply, and nothing for a shield to stop
        if (d.tags.includes('symmetric')) return out;
      } else if (d.tags.includes('attack.single')) step('mirror', false);
    }
    if (d && d.tags.some(t => SHIELDED.includes(t)) && consumeMark(S, out.on, 'shield')) {
      out.blocked = 'shield'; step('shield', true, { on: out.on });
      if (rec) { record(S, metricEvent('songlong', out.on, 'trigger')); if (!out.reflected) record(S, metricEvent(ctx.id, ctx.user, 'blocked')); }
      return out;
    }
    if (d && d.tags.some(t => SHIELDED.includes(t))) step('shield', false);
    out.applied = true; step('apply', true, { by: out.by, on: out.on });
    return out;
  }

  return {
    REGISTRY, RAW_DEFS, HOOKS, GROUPS, GROUP_SLUGS, HIDDEN_SKILLS, isHidden, MARKS, KINDS, MODES, MAX_EVENTS, FORCED_PAYMENTS,
    buildRegistry, withSkillParams, hookOrder, pool, validatePicks, share, aidAmounts,
    newState, usesLeft, why, canUse, spend,
    addMark, hasMark, consumeMark, removeMarks, isSealed, isLocked, isInvisible, isControlled, noteThrow, endCtrl, endTurn, placeEffect, removeSquareEffect, clearSeat, trapAt, wardAt, removeWard, removeWardsOf, scanTraps, randomCard,
    tickRound, nextCharge, countUse, tickLap, tickTurnStart, paymentHooks, groupNote,
    metricEvent, record, drainEvents, resolveTargeted,
  };
});
