// Player-facing descriptions of the 27 optional skills (the skill picker and the rules page read them; docs/design/team-skills.md §5, §9 of
// docs/design/skills-engine-integration.md). Plain Vietnamese, plain text (the caller escapes it), no HTML.
// EVERY number in a text is interpolated from the skill registry (tycoon-skills/skills.js REGISTRY, or the `params` / `registry` option), never typed
// into a string, so a balance change of a param flows into the texts by itself. The WORDING does not: when a skill's EFFECT changes, edit its entry
// here (and the rules hub, and run `node tycoon-skills/test/texts.js`). See the maintenance checklist in DEVELOPMENT.md.
//   const T = TycoonSkillTexts            (window.TycoonSkillTexts in the browser; needs window.TycoonSkills loaded before it)
//   T.ids() -> the 27 ids (registry order)        T.groups() -> [{ group, name, nameVi, meaning, ids }]     T.PROVISIONAL -> ids whose wording depends on a PROVISIONAL engine choice
//   T.get(id, { params, registry, v0 }) -> {
//     id, num, name (Han-Viet), nameVi, group (1..6), groupName, kind: 'active' | 'passive', teamOnly,
//     summary (one line, <= 90 chars), when, effect, numbers: [..], limits: [..], targets: string | null, notes: [..],
//     used: [param keys the text interpolated]   (the test checks that every param of the registry is used) }
//   options: params = { key: value } of THIS skill laid over the registry values (or the candidate-file shape { <id>: { params } }),
//            registry = a registry from TycoonSkills.withSkillParams(...) (the Lab candidate), v0 = the starting cash of the table: amounts of V0 get the money value too.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skills.js'));
  else root.TycoonSkillTexts = factory(root.TycoonSkills);
})(typeof self !== 'undefined' ? self : this, function (SK) {
  'use strict';
  if (!SK || !SK.REGISTRY) throw new Error('TycoonSkillTexts: load tycoon-skills/skills.js first (window.TycoonSkills)');

  const GROUPS = {
    1: { name: 'Survival', nameVi: 'Sinh Tồn', meaning: 'Giữ tiền và giữ mạng khi gặp nạn.' },
    2: { name: 'Finance', nameVi: 'Tài Chính', meaning: 'Kiếm thêm tiền từ tài sản, thẻ và ngân hàng.' },
    3: { name: 'Movement', nameVi: 'Di Chuyển', meaning: 'Đổi bước đi và xúc xắc của mình.' },
    4: { name: 'Attack', nameVi: 'Tấn Công', meaning: 'Đánh vào tiền, thẻ và lương của đối thủ.' },
    5: { name: 'Control', nameVi: 'Khống Chế', meaning: 'Trói chân, khóa kỹ năng, đặt bẫy.' },
    6: { name: 'Team', nameVi: 'Đồng Đội', meaning: 'Chỉ dùng ở Chơi theo đội, phối hợp với đồng đội.' },
  };
  // ids whose wording rests on a choice the design docs still call PROVISIONAL (skills-engine-integration §9.1 / §9.5-§9.10). Revisit these first when the owner decides.
  //  nhatban / thienhang / nguctrung (P5, 2026-12-24): the partial / later / start rates and the nguctrung limits are Lab-sized, not owner-decided
  //  kimdan / thienhang / tamlinh: rounding and formula of the refund / bonus / share (formulas still in the engine, 9.1 last paragraph)
  //  hoathach: in a debt it only adds cash, the debt is not paid by itself (9.6)         dihinh: what a swap leaves untouched (9.7)
  //  dieuthu: partial take, a locked / frozen target stays valid, reflected pick (9.8)    diavong / cuucung: a sealed owner's trap / ward keeps acting (9.9)
  //  dongsinh: r10 on the cap and aid from a frozen teammate (9.5, 9.10)                  tamhuu: a sealed / frozen teammate stays a valid target (9.10)
  //  dieukhien (ENG-7, owner design 2026-12-25): the recharge numbers 12 / 6 and `turns` are provisional, to be sized in the Lab (balance/dieukhien-lab.js)
  //  hoanno (ENG-5 / ENG-5c): the number of grace turns x (default 2) is a proposal for the owner, Lab-sized; the rules around it (an active use, all debts at once, one deferral state at a time, due at the start of turn x + 1) are the engine's first cut
  const PROVISIONAL = Object.freeze(['kimdan', 'thienhang', 'nhatban', 'nguctrung', 'hoathach', 'dihinh', 'dieuthu', 'diavong', 'cuucung', 'tamlinh', 'dongsinh', 'tamhuu', 'hoanno', 'dieukhien']);

  // ── number formatting (the test imports these to know what a value looks like in a text) ──
  const num = x => { const r = Math.round(x * 100) / 100; return String(r).replace('.', ','); };
  const pct = x => num(x * 100) + '%';
  const mult = x => '×' + num(x);
  const times = n => n + ' lần';
  const turns = n => n + ' lượt';
  const money = n => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const range = (a, b) => (a === b ? String(a) : a + '–' + b);

  // ── the entries: (p = params with usage tracking, h = helpers) -> { summary, when, effect, numbers, limits?, targets?, notes } ──
  const ENTRIES = {
    hoancot: (p, h) => ({
      summary: `Khi vỡ nợ, bán đất cho ngân hàng được ${pct(p.sellRate)} số tiền đã đầu tư.`,
      when: `Tự động, khi bạn không đủ tiền trả một khoản bắt buộc (phí thuê, thuế, tiền bị lấy, khoản vay đến hạn...), mỗi khoản nợ dùng một lượt.`,
      effect: `Trong khoản nợ đó, mỗi miếng đất bạn bán cho ngân hàng được trả ${pct(p.sellRate)} số tiền đã đầu tư vào nó, thay cho mức thường (một nửa). Việc xét phá sản cũng tính theo giá này: nếu bán hết đất theo giá mới mà đủ trả nợ thì bạn không bị phá sản.`,
      numbers: [`Giá bán đất: ${pct(p.sellRate)} vốn đã đầu tư (mức thường là một nửa)`],
      limits: ['Mỗi lượt dùng chỉ áp dụng cho đúng một khoản nợ mà đồng đội (nếu có) không giúp nổi.'],
      targets: null,
      notes: [
        'Kích hoạt tự động ngay khi vỡ nợ. Dù sau đó bạn chưa bán miếng đất nào thì lượt dùng vẫn mất.',
        'Hết hiệu lực khi nợ được trả xong, khi bạn phá sản, hoặc khi Người Bảo Hiểm cứu bạn.',
        `Chỉ áp dụng khi bán đất trong lúc đang nợ. Không áp dụng cho đấu giá hay thế chấp tự nguyện.`,
        `Nếu đồng đội có ${h.nm('dongsinh')} và giúp đủ thì khoản thiếu được lấp trước, và bạn chưa mất lượt dùng.`,
      ],
    }),

    bequan: (p, h) => ({
      summary: 'Đi như thường nhưng tàng hình: trong lượt đi này không ai làm gì được bạn.',
      when: `Lượt của bạn, trước khi tung xúc xắc (hoặc trước khi chọn vé xe buýt, vé bay). Không dùng được khi đang ở Côn Đảo.`,
      effect: `Bạn vẫn tung xúc xắc và đi như thường. ${p.turns === 1 ? 'Trong lượt đi đó' : `Trong ${turns(p.turns)} đi liền nhau, tính cả lượt dùng`}, bạn tàng hình: không dính bẫy, không trả phí qua đường, không trả tiền thuê ở ô đích, không nộp thuế, không bị đưa ra Côn Đảo. Đi qua Bắt Đầu vẫn nhận lương. Đổi lại, bạn không rút thẻ Cơ Hội (đứng trên ô Cơ Hội không nhận gì) và ở ô đích không mua lại được đất đã có chủ.`,
      numbers: [`Thời gian tàng hình: ${turns(p.turns)} đi`],
      limits: [],
      targets: null,
      notes: [
        'Ô đất trống vẫn mua được, đất của bạn vẫn nâng cấp được. Chỉ không mua lại được đất của người khác.',
        'Đứng trên ô Cơ Hội lúc tàng hình thì không rút thẻ nào: không có thẻ tốt, cũng không có thẻ xấu.',
        `Bẫy và phí qua đường của đối thủ không bị dùng hết khi bạn đi qua; ô nóng của ${h.nm('cuucung')} cũng không nguội khi bạn dừng ở đó.`,
        'Tăng giá thuê và Chặn lương đối thủ đặt lên bạn chưa có tác dụng lần này, được giữ lại cho sau. Khóa đầu tư không chặn bạn mua trong lượt tàng hình.',
        'Hết tàng hình khi lượt đi của bạn kết thúc. Tàng hình không bảo vệ bạn trong lượt của người khác.',
        'Không dùng được khi bạn đang có sẵn hiệu ứng tàng hình.',
      ],
    }),

    kimdan: (p, h) => ({
      summary: `Mỗi khoản bắt buộc từ ${pct(p.minPaymentV0)} tiền khởi đầu trở lên được ngân hàng hoàn ${pct(p.refundRate)}.`,
      when: `Tự động, mỗi khi bạn phải trả một khoản BẮT BUỘC từ ${pct(p.minPaymentV0)} tiền khởi đầu trở lên: phí thuê, thuế, phí qua đường (${h.nm('mailo')}), tiền bị đối thủ lấy bằng nhân vật hay kỹ năng, tiền phải đưa vì thẻ Cơ Hội, lãi khoản vay đến hạn.`,
      effect: `Ngân hàng hoàn lại cho bạn ${pct(p.refundRate)} của khoản vừa trả.`,
      numbers: [`Hoàn lại: ${pct(p.refundRate)} khoản phải trả`, `Chỉ tính từ ${pct(p.minPaymentV0)} tiền khởi đầu trở lên${h.v0of(p.minPaymentV0)}`],
      limits: ['Khoản nhỏ hơn ngưỡng không kích hoạt và không mất lượt dùng.'],
      targets: null,
      notes: [
        'Không tính: mua đất, xây nhà, mua lại đất; phí tự nguyện (ra tù, vé xe, lễ hội); cược sòng bài; quà tặng; thu nhập bị mất (như lương bị Chặn Lương).',
        'Khoản vay đến hạn: chỉ phần lãi được tính, không phải tiền gốc. Thế chấp không có khoản bắt buộc nào để hoàn.',
        'Thẻ Sinh nhật: mỗi người chỉ đưa một khoản nhỏ nên thường không đạt ngưỡng.',
        'Không hoàn khi nợ kết thúc bằng phá sản hay bằng việc Người Bảo Hiểm cứu.',
        'Tiền hoàn làm tròn đến $10. Tiền hoàn không kích hoạt thêm hiệu ứng tiền nào khác.',
      ],
    }),

    nguctrung: (p, h) => ({
      summary: `Mỗi lần xúc xắc ra đôi, nước đi đó được chọn thêm 0 đến ${p.maxExtra} ô.`,
      when: 'Mỗi khi bạn tung ra ĐÔI (hai xúc xắc giống nhau), kể cả đôi ở lần tung thêm, và cả khi bạn đang ở Côn Đảo (đổ đôi thì ra đảo và đi luôn nước đó).',
      effect: `Sau khi xúc xắc rơi, bạn được chọn đi thêm từ 0 đến ${p.maxExtra} ô, cộng vào tổng xúc xắc.`,
      numbers: [`Đi thêm: 0 đến ${p.maxExtra} ô`],
      limits: ['Chọn +0 thì không mất lượt dùng.'],
      targets: null,
      notes: [
        'Chỉ áp dụng khi xúc xắc ra đôi. Tung không ra đôi thì không có gì để chọn.',
        'Đôi thứ ba liên tiếp đưa bạn vào Côn Đảo nên không có nước đi để cộng thêm.',
        `Đi bằng ${h.nm('sucdia')} hay ${h.nm('dihinh')} không dùng xúc xắc nên không kích hoạt kỹ năng này.`,
        'Số ô cộng thêm tính vào tổng trước các hiệu ứng nhân vật: Tay Đua nhân đôi cả phần này.',
        'Dùng sau Đổi Vận (tung lại) và Thần Xúc Xắc (±1): đôi được xét theo xúc xắc cuối cùng.',
      ],
    }),

    nhatban: (p, h) => ({
      summary: `Gom đủ nhóm màu được ${pct(p.rate)} giá gốc nhóm; thiếu một ô cũng được ${pct(p.partialRate)}.`,
      when: 'Tự động, ngay khi bạn nắm trong tay một nhóm màu theo một trong hai mức, bằng bất cứ cách nào: mua, mua lại, đổi đất bằng thẻ, Hacker, đấu giá. Thiếu một ô: nhóm có ít nhất ba thành phố mà bạn đã có hết trừ một thành phố. Đủ nhóm: bạn là chủ của mọi thành phố trong nhóm.',
      effect: `Ngân hàng trả cho bạn một phần tổng giá gốc (giá mua đất, chưa tính tiền xây nhà) của các thành phố trong nhóm màu đó: ${pct(p.partialRate)} khi thiếu một ô, ${pct(p.rate)} ở lần đầu bạn gom đủ nhóm, ${pct(p.laterRate)} ở mỗi lần gom đủ lại sau đó.`,
      numbers: [`Thưởng gom đủ lần đầu: ${pct(p.rate)} tổng giá gốc của nhóm màu`, `Thưởng gom đủ các lần sau: ${pct(p.laterRate)}`, `Thưởng thiếu một ô: ${pct(p.partialRate)}`],
      limits: [`Mỗi nhóm màu thưởng gom đủ tối đa ${times(p.uses)} cho bạn trong cả ván (lần đầu rồi các lần sau, khi bạn mất nhóm rồi lấy lại).`, 'Thưởng thiếu một ô: mỗi nhóm trả đúng một lần trong cả ván. Không có thời gian chờ: mất nhóm rồi lấy lại là được thưởng lại.'],
      targets: null,
      notes: [
        'Điểm du lịch không phải nhóm màu nên không được thưởng. Nhóm chỉ có hai thành phố không có mức thiếu một ô.',
        'Nhóm đã được thưởng gom đủ thì thưởng thiếu một ô không bao giờ trả cho nhóm đó nữa. Gom thẳng đến đủ nhóm thì không được thưởng thiếu một ô.',
        'Chỉ tính khi bạn LẤY THÊM một mức: giữ nguyên nhóm thì không thưởng thêm, bán bớt rồi mua lại thì được thưởng lại (trong giới hạn lần ở trên).',
        'Tiền thưởng làm tròn đến $10 và được trả trước khi xét thắng.',
        'Nếu lúc đạt mức bạn đang bị Khóa Kỹ Năng, bạn được thưởng ở lần kiểm tra sở hữu đầu tiên sau khi hết khóa, nếu lúc đó bạn còn giữ mức đó.',
      ],
    }),

    mailo: (p, h) => ({
      summary: `Đối thủ đi ngang Biểu tượng của bạn phải nộp ${pct(p.tollRate)} phí thuê của nó.`,
      when: 'Khi một đối thủ ĐI QUA (không dừng lại) Biểu tượng của bạn (thành phố đã xây tới cấp cao nhất).',
      effect: `Đối thủ đó nộp cho bạn ${pct(p.tollRate)} phí thuê hiện tại của Biểu tượng. Mỗi nước đi chỉ thu tối đa ${times(p.maxPerMove)} (lấy Biểu tượng có phí cao nhất trong số đã đi qua).`,
      numbers: [`Phí qua đường: ${pct(p.tollRate)} phí thuê của Biểu tượng`, `Tối đa ${times(p.maxPerMove)} mỗi nước đi`],
      limits: ['Không giới hạn số lần trong ván.'],
      targets: null,
      notes: [
        'Dừng đúng ô Biểu tượng thì trả phí thuê bình thường, không phải phí qua đường.',
        'Chỉ tính khi đi từng ô: xúc xắc, Đi Đường Tắt, thẻ "đi tới", Bến Xe, đi lùi. Không tính khi bay (Phi Công, vé máy bay), Hoán Đổi, Hội Quân, bị Kiến Trúc Sư kéo, hay bị bẫy chặn trước Biểu tượng.',
        'Đối thủ không đủ tiền thì trả số đang có, không bị ghi nợ. Biểu tượng đang thế chấp vẫn thu.',
        'Phí tính theo phí thuê phía chủ đất, các giảm giá của người trả không áp dụng. Đồng đội của bạn không phải trả.',
        `Với người trả đây là khoản bắt buộc nên ${h.nm('kimdan')} của họ có thể hoàn tiền; nhưng ${h.nm('tamlinh')} không chia phần (phí qua đường không phải phí thuê).`,
      ],
    }),

    thienhang: (p, h) => ({
      summary: `Thẻ Cơ Hội được cộng thêm ${pct(p.bonusRate)}, lương qua Bắt Đầu được cộng thêm ${pct(p.startRate)}.`,
      when: 'Tự động, ở hai thời điểm: khi bạn nhận tiền từ một thẻ Cơ Hội (thẻ Quỹ Thuế, thẻ Sinh nhật), và mỗi khi bạn đi qua hoặc dừng ở ô Bắt Đầu và nhận lương.',
      effect: `Ngân hàng cộng thêm cho bạn ${pct(p.bonusRate)} số tiền thẻ vừa trả, hoặc ${pct(p.startRate)} số lương bạn vừa nhận.`,
      numbers: [`Thưởng thêm từ thẻ: ${pct(p.bonusRate)} số tiền nhận`, `Thưởng thêm khi qua Bắt Đầu: ${pct(p.startRate)} lương`],
      limits: [`Thẻ: tối đa ${times(p.uses)} mỗi vòng (vòng tính từ lần bạn đi qua ô Bắt Đầu này đến lần kế tiếp).`, 'Lương: mỗi lần nhận lương đều được cộng, không giới hạn thêm và không dùng lượt của thẻ.'],
      targets: null,
      notes: [
        'Phần thưởng lương tính trên số lương bạn thực nhận: sau khi nhân của Siêu MC, Tết, Phượng Hoàng và sau khi trừ phần bị Chặn Lương.',
        'Chỉ tính khi bạn thực sự nhận lương vì đi qua hoặc dừng ở Bắt Đầu bằng nước đi từng ô (xúc xắc, Đi Đường Tắt, thẻ "đi tới"). Bay, Hoán Đổi, Hội Quân không nhận lương nên không có thưởng.',
        'Không áp dụng cho lì xì Tết và các quà của sự kiện, và không áp dụng cho tiền nhận từ kỹ năng khác.',
        'Thẻ Sinh nhật: phần thưởng tính trên tổng số tiền cả thẻ mang lại.',
        'Thẻ Quỹ Thuế hiện chưa có mức trần thưởng.',
        'Tiền thưởng làm tròn đến $10. Tiền thưởng không phải khoản bắt buộc nên không kích hoạt Hoàn Tiền hay Chia Lộc.',
      ],
    }),

    hoathach: (p, h) => ({
      summary: `Bấm để nhận ngay ${pct(p.amountV0)} tiền khởi đầu từ ngân hàng.`,
      when: 'Khi bạn muốn: trong lượt của bạn trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi), hoặc khi đang bị nợ.',
      effect: `Ngân hàng đưa bạn ${pct(p.amountV0)} tiền khởi đầu${h.v0of(p.amountV0)}.`,
      numbers: [`Số tiền nhận: ${pct(p.amountV0)} tiền khởi đầu${h.v0of(p.amountV0)}`],
      limits: [],
      targets: null,
      notes: [
        'Không thay lần tung: dùng xong bạn vẫn tung xúc xắc bình thường.',
        'Khi đang nợ: tiền chỉ được cộng vào ví, khoản nợ không tự động được trả. Bạn phải tự bấm trả nợ.',
        'Nếu bán hết tài sản và vay hết mức vẫn không đủ trả thì bạn bị phá sản ngay, không có cơ hội dùng kỹ năng này.',
        'Số tiền làm tròn đến $10; làm tròn ra 0 thì không có gì xảy ra.',
      ],
    }),

    sucdia: (p, h) => ({
      summary: `Thay lần tung: tự chọn đi tiến ${range(p.minSteps, p.maxSteps)} ô.`,
      when: 'Lượt của bạn, trước lần tung xúc xắc đầu tiên. Không dùng được khi đang ở Côn Đảo.',
      effect: `Thay vì tung xúc xắc, bạn chọn đi tiến ${range(p.minSteps, p.maxSteps)} ô. Đi như bình thường: qua Bắt Đầu nhận lương, gặp phí qua đường, gặp bẫy.`,
      numbers: [`Bước đi: ${range(p.minSteps, p.maxSteps)} ô`],
      limits: [],
      targets: null,
      notes: [
        'Tính như nước đi không phải đôi: bạn không được tung thêm lượt.',
        'Không tính là một lần tung: hiệu ứng xúc xắc của nhân vật (Tay Đua, Vũ Công, Ngộ Không) không áp dụng.',
        'Đi từng ô nên Cảnh Sát, Kẻ Cướp và các hiệu ứng khi đi qua ô vẫn kích hoạt.',
        h.replaceRoll,
      ],
    }),

    thoikhong: (p, h) => ({
      summary: 'Không ưng kết quả xúc xắc thì tung lại cả hai viên, và phải dùng kết quả mới.',
      when: 'Sau khi xúc xắc đã rơi, trước khi đi. Dùng được ở bất kỳ lần tung nào trong lượt, kể cả lần tung thêm sau khi ra đôi. Không dùng được khi đang ở Côn Đảo.',
      effect: 'Tung lại cả hai viên xúc xắc một lần. Kết quả mới là kết quả bắt buộc phải dùng.',
      numbers: [],
      limits: ['Giới hạn tính chung cho mọi lần tung trong lượt.'],
      targets: null,
      notes: [
        'Mọi hệ quả của xúc xắc (ra đôi, ba đôi liền bị vào Côn Đảo, thưởng của Ngộ Không, đếm lượt của Tay Đua) chỉ tính trên kết quả CUỐI CÙNG.',
        'Đổi từ đôi sang không đôi thì bạn mất lượt tung thêm; đổi sang đôi thì có.',
        'Lần tung lại là một lần tung bình thường: thẻ Chẵn/Lẻ không áp dụng cho nó.',
      ],
    }),

    thienco: (p, h) => ({
      summary: `Chỉnh tổng xúc xắc cộng hoặc trừ ${p.delta}.`,
      when: 'Sau khi xúc xắc đã rơi, trước khi đi. Dùng được ở bất kỳ lần tung nào trong lượt, kể cả lần tung thêm sau khi ra đôi, miễn là lần đó có nước đi.',
      effect: `Bạn chọn cộng hoặc trừ ${p.delta} vào tổng hai viên xúc xắc. Luôn đi ít nhất ${p.minMove} ô.`,
      numbers: [`Chỉnh: cộng hoặc trừ ${p.delta}`, `Đi tối thiểu ${p.minMove} ô`],
      limits: [],
      targets: null,
      notes: [
        'Đôi hay không đôi vẫn do hai viên xúc xắc quyết định, không đổi theo phần chỉnh.',
        'Tay Đua và Vũ Công tính trên tổng đã chỉnh.',
        `Có thể dùng cùng ${h.nm('nguctrung')}: hai phần cộng dồn.`,
      ],
    }),

    dihinh: (p, h) => ({
      summary: 'Thay lần tung: đổi chỗ với một đối thủ, bạn xử lý ô mới như vừa đi tới.',
      when: 'Lượt của bạn, trước lần tung xúc xắc đầu tiên. Không dùng được khi đang ở Côn Đảo.',
      effect: 'Bạn và mục tiêu đổi chỗ cho nhau. Bạn xử lý ô mới như vừa đi tới (trả phí thuê, được mua đất...). Mục tiêu chỉ bị chuyển chỗ và không xử lý gì. Không có lương.',
      numbers: [],
      limits: [],
      targets: 'Một đối thủ còn trong ván, không ở Côn Đảo (kể cả người vừa được thả nhưng còn đứng ở ô Côn Đảo), không đứng cùng ô với bạn.',
      notes: [
        'Nếu ô mới của bạn là ô vào Côn Đảo thì bạn vào Côn Đảo.',
        `Nếu bị chặn bởi ${h.nm('songlong')} hoặc bị ${h.nm('cankhon')} phản lại thì không ai di chuyển, nhưng bạn vẫn mất lượt dùng, mất lượt tung và kết thúc lượt.`,
        'Đây là di chuyển nhảy chứ không đi từng ô: Cảnh Sát, Kẻ Cướp và phí qua đường không kích hoạt.',
        'Vé xe, vé bay và các hiệu ứng khác của mục tiêu được giữ nguyên.',
        h.replaceRoll,
      ],
    }),

    phongtoa: (p, h) => ({
      summary: `Mục tiêu không được mua, xây, nâng cấp hay cướp đất trong ${turns(p.turns)} kế tiếp của họ.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Trong ${turns(p.turns)} kế tiếp của mục tiêu, họ không thể mua đất hay điểm du lịch, xây hoặc nâng cấp nhà (kể cả nâng cấp ở ô Bắt Đầu và thẻ nâng cấp miễn phí), hay mua lại (cướp) thành phố của người khác.`,
      numbers: [`Thời gian: ${turns(p.turns)} kế tiếp của mục tiêu`],
      limits: [],
      targets: 'Một đối thủ còn trong ván, chưa bị phong tỏa.',
      notes: [
        'Chặn cả việc cướp đất của nhân vật Hacker trong những lượt đó.',
        'Thẻ Cơ Hội đổi đất vẫn có thể giúp mục tiêu lấy đất, không bị chặn.',
        'Mục tiêu vẫn trả phí thuê, vẫn đi và vẫn dùng kỹ năng bình thường.',
        'Các lượt tính là những lượt đầy đủ bắt đầu SAU khi bạn dùng kỹ năng.',
      ],
    }),

    dieuthu: (p, h) => ({
      summary: `Lấy ${p.takeCount} thẻ do bạn chọn loại từ tay một đối thủ.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi). Không thay lần tung.',
      effect: `Bạn chọn một loại thẻ (vé miễn phí, phiếu giảm nửa phí, khiên bảo vệ thành phố, thẻ ra tù hoặc thẻ Chẵn/Lẻ) và lấy ${p.takeCount} thẻ loại đó từ mục tiêu.`,
      numbers: [`Số thẻ lấy: ${p.takeCount}`, `Thẻ Chẵn/Lẻ: bạn giữ tối đa ${p.parityCap}`],
      limits: [],
      targets: 'Một đối thủ đang giữ ít nhất một thẻ thuộc loại bạn chọn.',
      notes: [
        `Thẻ Chẵn/Lẻ: bạn không giữ quá ${p.parityCap} thẻ. Đã đủ ${p.parityCap} thẻ thì không lấy thêm loại này được.`,
        `Mục tiêu có ít thẻ hơn số bạn lấy thì bạn lấy hết số thẻ họ có.`,
        `Nếu mục tiêu có ${h.nm('cankhon')}: gương quay lại, mục tiêu lấy ${p.reflectCount} thẻ NGẪU NHIÊN của bạn (thẻ nào cũng như nhau; bạn không có thẻ thì không mất gì). Lượt dùng và gương vẫn mất.`,
        `Bị ${h.nm('songlong')} chặn: không thẻ nào bị lấy, lượt dùng vẫn mất.`,
        'Khiên bảo vệ thành phố (thẻ Cơ Hội) khác với khiên của Khiên Đồng Đội. Nó có thể bị trộm, kể cả khiên khởi đầu của nhân vật Thám Tử.',
        'Mục tiêu đang bị khóa hay đang có khiên vẫn bị trộm thẻ bình thường.',
      ],
    }),

    tauhoa: (p, h) => ({
      summary: `Khoản phí thuê kế tiếp mục tiêu phải trả bị nhân ${mult(p.rentMult)}.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Khoản phí thuê kế tiếp mà mục tiêu phải trả bị nhân ${mult(p.rentMult)}, dù đó là đất của bạn hay đất của bất kỳ người chơi nào khác không cùng đội với họ. Chỉ một đối thủ bị đánh dấu, không phải cả bàn.`,
      numbers: [`Phí thuê kế tiếp của mục tiêu: ${mult(p.rentMult)}`],
      limits: [],
      targets: 'Một đối thủ còn trong ván, chưa mang dấu tăng giá.',
      notes: [
        'Hiệu ứng kéo dài đến khi mục tiêu thật sự trả một khoản phí thuê. Phí bằng 0, đi bằng vé miễn phí hoặc được miễn của Lãng Tử thì chưa tính là đã dùng.',
        'Vé giảm nửa phí tính trên mức đã tăng.',
        `Bị ${h.nm('songlong')} chặn. KHÔNG bị ${h.nm('cankhon')} phản lại (đây không phải đòn nhắm một người).`,
        'Không có phí thuê giữa đồng đội nên không tiêu hao hiệu ứng khi mục tiêu đi vào đất đồng đội.',
      ],
    }),

    tietlo: (p, h) => ({
      summary: `Lần nhận lương kế tiếp của mục tiêu bị cắt ${pct(p.cutRate)}, phần cắt chuyển cho bạn.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Lần nhận lương kế tiếp của mục tiêu ở ô Bắt Đầu bị cắt ${pct(p.cutRate)}, và phần bị cắt chuyển cho bạn.`,
      numbers: [`Phần lương bị cắt: ${pct(p.cutRate)}`],
      limits: [],
      targets: 'Một đối thủ còn trong ván, chưa bị cắt lương.',
      notes: [
        'Hiệu ứng kéo dài đến khi mục tiêu thật sự nhận lương. Mỗi người chỉ mang một dấu cắt lương cùng lúc.',
        'Tính trên lương sau khi nhân các hệ số của Siêu MC, Tết và Phượng Hoàng; không cắt phần thưởng của Nhà Sưu Tầm.',
        'Đây là thu nhập bị mất chứ không phải khoản mục tiêu phải trả nên không có tiền hoàn của Hoàn Tiền.',
        'Tiền cắt làm tròn đến $10.',
      ],
    }),

    diavong: (p, h) => ({
      summary: `Đặt bẫy lên đất của bạn: đối thủ đi ngang có ${pct(p.chance)} khả năng bị chặn lại.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Bạn đặt bẫy lên một ô đất của mình trong ${p.laps} vòng của bạn. Đối thủ ĐI QUA ô đó có ${pct(p.chance)} khả năng bị dừng lại ngay tại ô. Nước đi kết thúc ở đó và ô được xử lý bình thường (trả phí thuê, được mua lại...). Không mất thêm phí.`,
      numbers: [`Khả năng chặn: ${pct(p.chance)} mỗi lần có đối thủ đi qua`, `Thời gian: ${p.laps} vòng của bạn`],
      limits: [`Mỗi ô chỉ có một bẫy. Bẫy hết khi bạn đi qua ô Bắt Đầu (tính cả phần vòng dở dang từ lúc đặt).`],
      targets: 'Một thành phố hoặc điểm du lịch của chính bạn, chưa có bẫy và không đang thế chấp.',
      notes: [
        'Đối thủ chỉ dừng ĐÚNG ô có bẫy thì xử lý ô bình thường: bẫy không kích hoạt và vẫn còn.',
        'Bẫy mất khi kích hoạt, khi hết thời gian, khi ô đổi chủ hoặc khi bạn phá sản. Chủ cũ lấy lại ô thì bẫy cũng không sống lại.',
        'Bẫy không bao giờ chặn bạn hay đồng đội. Nó làm kết thúc chuỗi đôi của người bị chặn, và người đó không có lương nếu chưa tới ô Bắt Đầu.',
        'Chỉ có tác dụng khi đối thủ đi từng ô; bay, Hoán Đổi, Hội Quân không bị chặn.',
        'Ô đã đặt bẫy rồi mới thế chấp thì bẫy vẫn hoạt động. Khi bạn bị Khóa Kỹ Năng, bẫy đã đặt vẫn hoạt động.',
      ],
    }),

    dinhthan: (p, h) => ({
      summary: `Mục tiêu không tung xúc xắc và không đi trong ${turns(p.turns)} kế tiếp.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Trong ${turns(p.turns)} kế tiếp của mục tiêu, họ không tung xúc xắc và không di chuyển.`,
      numbers: [`Thời gian: ${turns(p.turns)} kế tiếp của mục tiêu`],
      limits: [],
      targets: `Một đối thủ còn trong ván, chưa bị đóng băng. ${h.jailFoe}`,
      notes: [
        'Các việc bắt buộc đầu lượt vẫn diễn ra (lãi của Chủ Ngân Hàng, sự kiện, khoản vay đến hạn). Vé xe, vé bay đang chờ được giữ cho lượt sau.',
        'Mục tiêu đang ở Côn Đảo bị đóng băng thì bộ đếm tù của họ không tăng trong lượt bị bỏ.',
        'Mục tiêu không đi nên không thể mua hay xây thêm trong lượt đó, nhưng vẫn dùng được kỹ năng không cần đi.',
        'Nếu mục tiêu bị bắt vào Côn Đảo sau khi bạn đóng băng, lượt đóng băng vẫn bị tính và bộ đếm tù không tăng.',
        'Các lượt tính là những lượt đầy đủ bắt đầu SAU khi bạn dùng kỹ năng.',
      ],
    }),

    phongan: (p, h) => ({
      summary: `Khóa kỹ năng của mục tiêu đến khi họ qua Bắt Đầu hoặc sau ${p.maxRounds} vòng bàn.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Hai kỹ năng tùy chọn của mục tiêu bị khóa cho đến khi họ đi qua ô Bắt Đầu, hoặc sau ${p.maxRounds} vòng bàn, cái nào đến trước. Khi bị khóa, kỹ năng chủ động không dùng được, kỹ năng bị động không kích hoạt, và lượt dùng không bị trừ. Kỹ năng Đồng Đội của họ cũng bị khóa.`,
      numbers: [`Thời gian khóa: tối đa ${p.maxRounds} vòng bàn (tính cả vòng bạn dùng)`],
      limits: ['"Vòng bàn" là khi mọi người đã đi một lượt.'],
      targets: 'Một đối thủ còn trong ván, chưa bị khóa kỹ năng.',
      notes: [
        'Hiệu ứng đã đặt từ trước vẫn còn: gương đã dựng, khiên, bẫy, vùng miễn trả giá.',
        'Không ảnh hưởng khả năng của nhân vật (kỹ năng cố định).',
        `Người đang bị khóa khi gặp nợ thì ${h.nm('hoancot')} của họ không kích hoạt.`,
      ],
    }),

    cankhon: (p, h) => ({
      summary: 'Dựng sẵn gương: đòn tấn công một mục tiêu kế tiếp nhắm vào bạn bị quay lại kẻ tấn công.',
      when: 'Lượt của bạn, trước khi tung xúc xắc. Gương dựng sẵn và đứng đó đến khi dùng.',
      effect: `Đòn tấn công đơn mục tiêu kế tiếp nhắm vào bạn bị quay ngược lại kẻ tấn công, với đúng các thông số của nó.`,
      numbers: [],
      limits: ['Gương không hết hạn, chỉ mất khi đã phản một đòn.'],
      targets: null,
      notes: [
        `Phản được: ${h.names(h.reg.list.filter(d => d.tags.includes('attack.single') && d.id !== 'cankhon' && !SK.isHidden(d.id)).map(d => d.id))}.`,
        `KHÔNG phản: ${h.names(h.reg.list.filter(d => d.kind === 'active' && (d.tags.includes('debuff.rent') || d.tags.includes('rent.mod') || d.tags.includes('trap'))).map(d => d.id))}, khả năng của nhân vật và thẻ Cơ Hội.`,
        'Đòn đã bị phản không phản lại lần nữa, nhưng có thể bị khiên của kẻ tấn công chặn.',
        'Hoán Đổi bị phản thì không ai di chuyển (kẻ tấn công vẫn mất lượt).',
        'Không dựng được khi gương đang có sẵn. Khóa Kỹ Năng không gỡ gương đã dựng.',
      ],
    }),

    cuucung: (p, h) => ({
      summary: `Làm nóng một ô của bạn: đối thủ dừng ở đó lần đầu trả thêm ${pct(p.rentUp)} phí.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Bạn chọn một ô đất của mình. Ô đó "nóng": đối thủ đầu tiên dừng lại ở ô phải trả phí thuê tăng thêm ${pct(p.rentUp)}, tính trước khi giảm giá. Sau đó ô nguội đi. Vé và giảm giá của người trả (vé miễn phí, phiếu giảm nửa phí, Cô Tiên, Lãng Tử, Du Khách) vẫn dùng được nhưng chỉ có ${pct(p.ticketKeep)} tác dụng thường; vé vẫn bị trừ.`,
      numbers: [`Phí thuê tăng thêm: ${pct(p.rentUp)}`, `Vé và giảm giá của người trả còn ${pct(p.ticketKeep)} tác dụng`],
      limits: ['Mỗi người chỉ có một ô nóng, không có thời hạn. Dùng lại (khi kỹ năng đã hồi) thì ô cũ nguội đi và ô mới nóng lên.'],
      targets: 'Một thành phố hoặc điểm du lịch của chính bạn, chưa nóng và không đang thế chấp.',
      notes: [
        'Ô nguội khi một đối thủ dừng lại ở đó (kể cả bị Kiến Trúc Sư kéo vào, kể cả khi họ dùng vé để khỏi trả), khi ô đổi chủ, bị thế chấp, hoặc khi bạn phá sản.',
        'Đi ngang qua ô không làm nguội. Bạn hoặc đồng đội dừng ở ô cũng không làm nguội, vì không ai trả phí.',
        'Phí tăng được tính trước, rồi mới tới giảm giá của người trả, rồi các hệ số khác (Thần Bài, Phượng Hoàng, Tăng Giá Thuê).',
        `Không bị ${h.nm('songlong')} chặn hay ${h.nm('cankhon')} phản lại (không nhắm người). Khi bạn bị Khóa Kỹ Năng, ô nóng vẫn hoạt động.`,
      ],
    }),

    tamlinh: (p, h) => ({
      summary: `Mỗi lần bạn nhận phí thuê, ngân hàng trả đồng đội ${pct(p.shareRate)} số đó.`,
      when: 'Tự động, mỗi lần bạn NHẬN phí thuê từ một đối thủ.',
      effect: `Ngân hàng trả cho đồng đội của bạn ${pct(p.shareRate)} số phí thuê đó. Tiền này do ngân hàng chi, bạn không bị trừ gì.`,
      numbers: [`Phần chia cho đồng đội: ${pct(p.shareRate)} phí thuê nhận được`],
      limits: ['Không giới hạn số lần trong ván.'],
      targets: null,
      notes: [
        `Chỉ tính phí thuê. Phí qua đường của ${h.nm('mailo')} không phải phí thuê nên không chia.`,
        'Tính trên số tiền thực nhận (đã nhân ×2, ×1,2, giảm nửa bằng vé...).',
        'Chỉ có tác dụng khi bạn không bị Khóa Kỹ Năng. Đồng đội đang bị khóa vẫn nhận được.',
        'Tiền chia làm tròn đến $10; làm tròn ra 0 thì không có gì xảy ra. Tiền chia không kích hoạt thêm hiệu ứng tiền nào khác.',
      ],
    }),

    songlong: (p, h) => ({
      summary: `Cả hai đồng đội nhận ${p.shields} khiên, mỗi khiên chặn một đòn kỹ năng nhắm vào mình.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi).',
      effect: `Cả bạn và đồng đội mỗi người nhận ${p.shields} khiên. Một khiên chặn đòn kế tiếp nhắm vào chủ khiên thuộc loại tấn công một người hoặc ${h.nm('tauhoa')}, rồi biến mất.`,
      numbers: [`Số khiên mỗi người: ${p.shields}`],
      limits: ['Khiên tồn tại đến khi bị dùng.'].concat(p.uses > 1 ? ['Dùng nhiều lần thì khiên cộng dồn.'] : []),
      targets: null,
      notes: [
        'Chỉ chặn đòn của KỸ NĂNG. Khả năng của nhân vật và thẻ Cơ Hội có cách phòng thủ riêng (Luật Sư, Thám Tử, thẻ khiên).',
        'Đòn bị chặn thì kẻ tấn công vẫn mất lượt dùng.',
        'Nếu đồng đội đã bị loại khỏi ván thì chỉ mình bạn nhận khiên.',
        `Không chặn ${h.nm('cuucung')}, ${h.nm('diavong')} (không nhắm người) và không chặn khi chính đồng đội dùng kỹ năng lên bạn (đồng đội không phải đối thủ).`,
      ],
    }),

    dongsinh: (p, h) => ({
      summary: `Cặp thiếu nợ thì người kia chi tối đa ${pct(p.capV0)} tiền khởi đầu, người thiếu nhận ${pct(p.passRate)}.`,
      when: `Tự động, khi đồng đội của bạn hoặc chính bạn không đủ tiền trả một khoản bắt buộc (cùng điều kiện với ${h.nm('hoancot')}).`,
      effect: `Bạn tự động chi tiền giúp đồng đội, nhưng đồng đội chỉ nhận ${pct(p.passRate)} số bạn chi (phần còn lại mất đi), nên giúp nhau không phải là tặng tiền miễn phí. Số bạn chi là số nhỏ nhất trong: ${pct(p.capV0)} tiền khởi đầu${h.v0of(p.capV0)}, số vừa đủ để đồng đội nhận được phần còn thiếu, và số tiền mặt bạn đang có. Chiều ngược lại cũng vậy: khi chính bạn thiếu tiền trả nợ, đồng đội chi giúp bạn theo đúng quy tắc trên và bạn nhận ${pct(p.passRate)} số họ chi; đồng đội không cần có kỹ năng này.`,
      numbers: [`Người chi tối đa: ${pct(p.capV0)} tiền khởi đầu${h.v0of(p.capV0)}`, `Người thiếu nhận: ${pct(p.passRate)} số người kia chi`],
      limits: [],
      targets: null,
      notes: [
        'Đồng đội không bao giờ nhận nhiều hơn số còn thiếu: bạn chỉ chi vừa đủ.',
        'Chuyển được 0 đồng thì không mất lượt dùng.',
        'Bạn phải còn trong ván và không bị Khóa Kỹ Năng. Đồng đội đang bị mất lượt vẫn được giúp.',
        'Khoản chuyển không tính là quà tặng nên không dính giới hạn tặng quà giữa đồng đội.',
        'Nếu đã giúp mà vẫn thiếu, đồng đội phải bán đất như thường.',
        'Khi bạn là người thiếu: đồng đội còn trong ván chi giúp (đồng đội giàu nhất chi nếu có nhiều người, chỉ một người mỗi khoản nợ); kỹ năng của đồng đội, Đóng Băng hay Khóa Kỹ Năng của họ không ngăn được khoản chi này. Lượt dùng tính cho bạn và bạn không bị Khóa Kỹ Năng.',
        'Nếu đồng đội đã giúp bạn bằng kỹ năng của họ thì khoản nợ đó không được giúp thêm lần nữa. Chơi đơn (Solo) thì không có.',
        'Số tiền làm tròn đến $10.',
      ],
    }),

    dieukhien: (p, h) => ({
      summary: `Mục tiêu mất quyền chọn lực tung: máy tung ngẫu nhiên thay họ trong ${turns(p.turns)} tung.`,
      when: 'Lượt của bạn, trước khi tung xúc xắc (kể cả trước lần tung thêm sau khi ra đôi). Không dùng được khi bạn đang ở Côn Đảo.',
      effect: `Ở ${p.turns === 1 ? 'lượt tung kế tiếp' : `${turns(p.turns)} tung kế tiếp`} của mục tiêu, họ không còn giữ nút ĐỔ để chọn lực nữa: dù họ bấm thế nào thì máy tung hai viên xúc xắc ngẫu nhiên, như tung thường. Mọi lần tung trong lượt đó đều bị khóa, kể cả lần tung thêm sau khi ra đôi.`,
      numbers: [`Thời gian: ${p.turns === 1 ? 'lượt tung kế tiếp' : `${turns(p.turns)} tung kế tiếp`} của mục tiêu`],
      limits: [],
      targets: `Một đối thủ còn trong ván, chưa bị điều khiển. ${h.jailFoe}`,
      notes: [
        'Mục tiêu đang ở Côn Đảo vẫn bị khóa: lần tung để tìm đôi ra đảo cũng do máy tung ngẫu nhiên.',
        'Chỉ khóa cách tung. Sau khi xúc xắc đã tung, kỹ năng của mục tiêu (Thần Xúc Xắc, Đổi Vận, Cướp Đường...) vẫn dùng bình thường.',
        'Lượt không có lần tung nào (bị Đóng Băng, hoặc dùng kỹ năng thay lần tung như Đi Đường Tắt) không bị tính: hiệu ứng đợi đến lượt tung kế tiếp.',
        'Mục tiêu đang Tàng Hình vẫn bị khóa lực tung: Tàng Hình chỉ chặn các thứ xấu trên đường đi, không chặn việc máy tung giúp.',
        'Hiệu ứng hiện cho mọi người thấy trên mục tiêu, và mất khi hết lượt tung của họ hoặc khi họ phá sản.',
        'Máy Thường không bao giờ tung bằng lực nên hiệu ứng này không ảnh hưởng gì tới họ: nó chỉ có ích khi dùng lên người chơi và máy Khó (máy Khó có ngắm lực khi tung).',
      ],
    }),

    hoanno: (p, h) => ({
      summary: `Bấm để hoãn mọi khoản nợ của bạn trong ${turns(p.rounds)}: không trả ngay, không tính lãi.`,
      when: `Bạn tự bấm trong lượt của mình, khi bị nợ mà chưa đủ tiền trả (trước khi bán đất hay phá sản), hoặc khi đang có khoản vay ngân hàng hay đất thế chấp (ví dụ ngay sau khi vừa vay) để tạm ngừng tính lãi.`,
      effect: `Mọi khoản nợ hiện có của bạn được hoãn cùng lúc, trong ${turns(p.rounds)} của bạn. Nợ phải trả (phí thuê, thuế, tiền phạt): chưa bị trừ tiền, không bán đất, không tính lãi, chủ nợ chưa nhận đồng nào; khoản này tự được trả ở đầu lượt của bạn khi đủ tiền, hoặc bạn trả sớm bất cứ lúc nào. Khoản vay ngân hàng và đất thế chấp: tạm ngừng tính lãi, tiền gốc vẫn đến hạn như cũ. Hết ${turns(p.rounds)}, đến đầu lượt thứ ${p.rounds + 1}, khoản nợ phải trả đến hạn (vẫn thiếu tiền thì phải bán đất hay phá sản như thường) và lãi chạy lại từ chỗ đã dừng.`,
      numbers: [`Thời gian hoãn: ${turns(p.rounds)} của bạn (đến hạn ở đầu lượt thứ ${p.rounds + 1})`],
      limits: ['Chỉ dùng được khi không đang được hoãn: trả hết mọi khoản đã hoãn thì mới có thể dùng lại (và kỹ năng phải hồi xong).'],
      targets: null,
      notes: [
        'Khi bị nợ mà bạn đã có đủ tiền trả (kể cả sau khi vừa vay hay bán đất) thì không hoãn khoản nợ đó được nữa: hãy trả nợ, rồi nếu muốn thì bấm để ngừng lãi khoản vay.',
        'Không dùng được khi bán hết đất và vay tối đa vẫn không đủ trả: khi đó bạn phá sản ngay như thường.',
        'Khoản nợ đã hoãn mà đến hạn vẫn thiếu tiền thì không được hoãn lần nữa.',
        'Trả hết mọi khoản đã hoãn thì trạng thái hoãn mất ngay (khoản vay trả hết, đất chuộc lại hết). Trả một phần thì vẫn còn hoãn. Trả sớm không được hoàn lại lượt dùng.',
        'Tiền vẫn dùng được trong lúc hoãn (mua, xây...), không bị giữ lại.',
        `Khi hoãn, ${h.nm('dongsinh')} và ${h.nm('hoancot')} chưa được dùng: chúng chỉ chạy khi khoản nợ đến hạn.`,
        'Các hiệu ứng của khoản thanh toán (hoàn tiền, chia lộc cho đồng đội của chủ nợ) chỉ xảy ra khi khoản nợ thực sự được trả.',
        'Nếu bạn phá sản vì một khoản nợ khác thì khoản nợ chờ trả mất theo, chủ nợ của nó không nhận gì. Nếu chủ nợ bị loại khỏi ván thì khoản nợ được xóa.',
        'Khoản nợ chờ trả được tính trừ vào tài sản ròng của bạn (tính thuế, xếp hạng khi hết giờ).',
        'Lượt bị Đóng Băng không kiểm tra khoản nợ (không tự trả, không đến hạn): việc đó dời sang lượt kế tiếp của bạn.',
      ],
    }),

    tamhuu: (p, h) => ({
      summary: 'Thay lần tung: nhảy tới ô của đồng đội và xử lý ô đó như vừa đi tới.',
      when: 'Lượt của bạn, trước lần tung xúc xắc đầu tiên. Không dùng được khi đang ở Côn Đảo.',
      effect: 'Bạn nhảy thẳng tới ô đồng đội đang đứng và xử lý ô đó như vừa đi tới. Đất của đồng đội không phải trả phí thuê. Không có lương, kể cả khi nhảy qua ô Bắt Đầu.',
      numbers: [],
      limits: [],
      targets: 'Đồng đội còn trong ván, không ở Côn Đảo (kể cả người vừa được thả nhưng còn đứng ở ô Côn Đảo), không đứng cùng ô với bạn.',
      notes: [
        'Ô của đối thủ thì bạn trả phí; ô trống thì bạn được đề nghị mua.',
        'Đây là di chuyển nhảy: Cảnh Sát, Kẻ Cướp và phí qua đường không kích hoạt; Bẫy cũng không chặn được.',
        'Không bị chặn hay phản (đồng đội không phải đối thủ). Đồng đội đang bị khóa hay mang hiệu ứng vẫn là mục tiêu hợp lệ và hiệu ứng của họ giữ nguyên.',
        'Dùng xong thì chuỗi đôi kết thúc.',
        h.replaceRoll,
      ],
    }),
  };

  // ── assembly ──
  function paramsOf(reg, id, opt) {
    const base = reg.byId[id].params, out = Object.assign({}, base);
    let o = opt && opt.params;
    if (o && typeof o === 'object' && o[id] && typeof o[id] === 'object' && o[id].params) o = o[id].params; // candidate-file shape { <id>: { params } }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k in base) { if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) throw new Error('TycoonSkillTexts: param ' + k + ' must be a finite number'); out[k] = o[k]; }
    return out;
  }
  function limitsOf(d, p, used) {
    const lim = d.limit, out = [];
    const u = () => { used.add('uses'); return p.uses; };
    if (lim.per === 'match') out.push(`Dùng tối đa ${times(u())} trong cả ván.`);
    else if (lim.per === 'recharge') {
      // rule (docs/design/skills-engine-integration.md §9.12): each spent use has its own clock, counted from the round of the use; a use from round lateRound on waits rechargeLate rounds
      used.add('rechargeRounds'); used.add('rechargeLate'); used.add('lateRound');
      out.push(`Hồi lại sau ${p.rechargeRounds} vòng kể từ vòng dùng; nếu dùng từ vòng ${p.lateRound} trở đi thì sau ${p.rechargeLate} vòng.`);
      if (u() > 1) out.push(`Mỗi lượt đã dùng hồi riêng; giữ được tối đa ${p.uses} lượt cùng lúc.`);
    }
    else if (lim.per === 'lap') u();
    else if (lim.per === 'group') u();
    else out.push('Không giới hạn số lần.');
    return out;
  }
  function get(id, opt) {
    const reg = (opt && opt.registry) || SK.REGISTRY;
    const d = reg.byId[id];
    if (!d || !ENTRIES[id]) throw new Error('TycoonSkillTexts: unknown skill id ' + id);
    const vals = paramsOf(reg, id, opt), used = new Set(), p = {};
    for (const k of Object.keys(vals)) Object.defineProperty(p, k, { enumerable: true, get() { used.add(k); return vals[k]; } });
    const v0 = opt && typeof opt.v0 === 'number' && opt.v0 > 0 ? opt.v0 : 0;
    const h = {
      reg, nm: x => reg.byId[x].nameVi,
      names: ids => ids.map(x => reg.byId[x].nameVi).join(', '),
      v0of: r => (v0 ? ` (= ${money(SK.share ? SK.share(v0, r, 10) : v0 * r)} ở bàn này)` : ''),
      // ENG-8 (2026-12-25): the one sentence about a foe in Côn Đảo, for every foe-targeted skill that names it (the engine rule is jailTargetOk: cash > jailFeeOf). Hoán Đổi keeps its own, stricter sentence
      jailFoe: 'Người ở Côn Đảo chỉ bị nhắm khi còn tiền đủ trả phí ra đảo (nhiều hơn mức phí đó); người nghèo hơn thì được bảo vệ.',
      replaceRoll: `Là kỹ năng thay lần tung: mỗi lượt chỉ dùng được một kỹ năng loại này (${h_names(reg, 'replaces-roll')}), và dùng xong thì chuỗi đôi kết thúc.`,
    };
    const e = ENTRIES[id](p, h);
    const lim = limitsOf(d, p, used).concat(e.limits || []);
    const notes = (e.notes || []).slice();
    // notes every player must be told, derived from the registry tags so they stay true when a tag moves
    notes.push(d.kind === 'active'
      ? `Khi bạn đang bị ${h.nm('phongan')} thì không dùng được kỹ năng này (lượt dùng không bị mất).`
      : `Khi bạn đang bị ${h.nm('phongan')} thì kỹ năng này không kích hoạt (lượt dùng không bị mất).`);
    if (d.tags.includes('attack.single') && !d.tags.includes('symmetric')) notes.push(`Nếu mục tiêu có ${h.nm('songlong')} thì đòn bị chặn; nếu mục tiêu đã dựng ${h.nm('cankhon')} thì đòn quay lại trúng chính bạn với cùng thông số. Cả hai trường hợp bạn đều mất lượt dùng.`);
    if (d.target === 'foe') notes.push('Chỉ nhắm vào đối thủ, không bao giờ nhắm vào đồng đội (Chơi theo đội).');
    if (d.teamOnly) notes.push('Chỉ có trong Chơi theo đội: ở ván Solo kỹ năng này không có trong danh sách chọn.');
    const out = {
      id, num: d.num, name: d.name, nameVi: d.nameVi, group: d.group, groupName: GROUPS[d.group].nameVi, kind: d.kind, teamOnly: d.teamOnly,
      summary: e.summary, when: e.when, effect: e.effect, numbers: e.numbers || [], limits: lim, targets: e.targets || null, notes,
      used: [...used],
    };
    return out;
  }
  function h_names(reg, tag) { return reg.list.filter(d => d.tags.includes(tag)).map(d => d.nameVi).join(', '); }
  const ids = () => SK.REGISTRY.ids.slice();
  const groups = o => [1, 2, 3, 4, 5, 6].map(g => Object.assign({ group: g, ids: SK.REGISTRY.list.filter(d => d.group === g && ((o && o.hidden) || !SK.isHidden(d.id))).map(d => d.id) }, GROUPS[g])); // hidden skills (HIDDEN_SKILLS) only with { hidden: true }

  return { ids, get, groups, PROVISIONAL, GROUPS, fmt: { num, pct, mult, times, turns, money, range } };
});
