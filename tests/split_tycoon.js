// Splits a pre-split <game>/index.html into engine.js (rules + controller) and a slimmer, server-driven index.html.
// usage: node tests/split_tycoon.js tycoon|tycoon-hex [src.html out-dir]
//   không có src/out: đọc git HEAD:<game>/index.html, ghi đè <game>/ (chỉ dùng lúc tách lần đầu)
//   có src/out: từng dùng khi đồng bộ upstream (repo đã độc lập, xem DEVELOPMENT.md)
const fs = require('fs'), cp = require('child_process'), path = require('path');
const game = process.argv[2];
const HEX = game === 'tycoon-hex';
const KP = HEX ? 'typhu6' : 'typhu';
const GLOBAL = HEX ? 'TycoonHexEngine' : 'TycoonEngine';
const root = path.join(__dirname, '..');
const src = process.argv[3] ? fs.readFileSync(process.argv[3], 'utf8') : cp.execSync(`git show HEAD:${game}/index.html`, { cwd: root, maxBuffer: 1 << 28 }).toString();
const OUT = process.argv[4] || path.join(root, game);
const L = src.split('\n');
const fail = m => { console.error('FAIL: ' + m); process.exit(1); };
const idx = (marker, from = 0) => { for (let i = from; i < L.length; i++) if (L[i].startsWith(marker)) return i; fail('marker not found: ' + marker); };
const slice = (a, b) => L.slice(a, b);
const rep = (s, a, b, all) => { if (!s.includes(a)) fail('replace target missing: ' + a.slice(0, 90)); return all ? s.split(a).join(b) : s.replace(a, () => b); };

// ═══ locate regions ═══
const s1 = idx('// ═══════════════════════════ bàn cờ & luật');
const colorsA = idx('const COLORS = [', s1);
const colIdxC = idx('// màu của ghế s:', colorsA);
const botNamesC = idx('// tên máy: tên người', colIdxC);
const hinhHoc = idx('// ── hình học ô ──', botNamesC);
const trangThai = idx('// ── trạng thái ván ──', hinhHoc);
const s1End = idx('</script>', trangThai);
const A2 = [...slice(colorsA, colIdxC), ...slice(botNamesC, hinhHoc)];
const A3 = slice(trangThai, s1End);

const s2 = idx('// ═══════════════════════════ ván cờ', s1End);
const iRand6 = idx('const rand6', s2), iStep = idx('const STEP_MS', s2);
const iTax = idx('const TAX_POS', s2), iFresh = idx('function freshGame', iTax), iStart = idx('const startSteps', iFresh);
const iFirst = idx('function firstTurn', iStart), iSeatsFromSetup = idx('function seatsFromSetup', iFirst);
const iAI = idx('// ── ai được đi ──', iSeatsFromSetup), iOff = idx('const OFF_GRACE', iAI), iSeatAuto = idx('const seatAuto', iOff);
const iOkTurn = idx('const okTurn', iSeatAuto), iFest = idx('const festFee', iOkTurn);
const iCommit = idx('function commit(ev) {', iFest), iSafeShow = idx('function safeShow', iCommit);
const iDrive = idx('let driveT = 0, afkT = 0;', iSafeShow), iMyAway = idx('// ghế của mình có thể bấm 💤', iDrive);
const iBot = idx('function botAct', iMyAway), iUi = idx('// ── thao tác của người chơi trên máy này ──', iBot);
const iStepMs = idx('function stepMs(st) {'), iAnimMs = idx('const animMs = ev =>', iStepMs);

// ═══ engine ═══
let freshGameText = slice(iFresh, iStart).join('\n');
freshGameText = rep(freshGameText, "function freshGame(seats, maxRound, cash = 'luck') {", "function freshGame(seats, maxRound, cash = 'luck', opts = {}) {");
freshGameText = rep(freshGameText, "noEv: evMode === 'off', mortOn: mortMode === 'on', aucOn: aucMode === 'on'", 'noEv: !!opts.noEv, mortOn: !!opts.mortOn, aucOn: !!opts.aucOn');
if (HEX) freshGameText = rep(freshGameText, "loanOn: loanMode === 'on'", 'loanOn: !!opts.loanOn');
if (/evMode|mortMode|aucMode|loanMode/.test(freshGameText)) fail('freshGame still has client modes');
let firstTurnText = slice(iFirst, iSeatsFromSetup).join('\n');
firstTurnText = rep(firstTurnText, 'return act[Math.floor(Math.random() * act.length)];', 'return act.length ? act[Math.floor(Math.random() * act.length)] : 0;');

let C1 = slice(iOkTurn, iCommit).join('\n');
let C2 = slice(iDrive, iMyAway).join('\n');
const C3 = slice(iBot, iUi).join('\n');
C2 = rep(C2, "if (!isController() || !G || G.phase !== 'play') return;", "if (!G || G.phase !== 'play' || (o.canDrive && !o.canDrive())) return;");
C1 = rep(C1, "const A = isController() && G && G.phase === 'play' ? G.auc : null;", "const A = G && G.phase === 'play' ? G.auc : null;");

// pickOpts is used by the (top-level) bot helper botCardScore: make it a pure function of G
const poStart = C1.indexOf('function pickOpts(s, kind) {'), poEnd = C1.indexOf('\n}\n', poStart) + 3;
if (poStart < 0 || poEnd < 3) fail('pickOpts not found');
let pickOptsOf = C1.slice(poStart, poEnd).replace('function pickOpts(s, kind) {', 'function pickOptsOf(G, s, kind) {').replace("pickOpts(s, 'swapTheirs')", "pickOptsOf(G, s, 'swapTheirs')");
C1 = C1.slice(0, poStart) + 'const pickOpts = (s, kind) => pickOptsOf(G, s, kind);\n' + C1.slice(poEnd);
A3.forEach((l, k) => { A3[k] = l.replace('pickOpts(s, a.pick)', 'pickOptsOf(G, s, a.pick)'); });
const animText = slice(iStepMs, iAnimMs + 1).join('\n');
const animConsts = `// thời lượng hoạt hoạ (máy chủ dùng để biết bao lâu thì người chơi xem xong một nước)
const THROW_MS = 1500;
const LM_RISE_MS = 1400, LM_MS = LM_RISE_MS + 1300;
const FLY_MS = 750;
const BUS_STEP_MS = 280;
const busMs = n => Math.max(BUS_STEP_MS * 2, Math.abs(n) * BUS_STEP_MS);
const PLANE_MS = 1500;
const EV_MS = 5000;`;

const nsM = /^const NS = (\d+), SEATS = (\[[^\]]*\]);/m.exec(src) || fail('NS');
const perLineIdx = L.findIndex(l => /^const PER = \d+, /.test(l));
const perM = /^const PER = (\d+), (.*?)N = PER \* (\d+), (.*)$/.exec(L[perLineIdx]) || fail('PER line: ' + L[perLineIdx]);
const engineTop = [
  `const PER = ${perM[1]}, N = PER * ${perM[3]};`,
  `const NS = ${nsM[1]}, SEATS = ${nsM[2]};`,
  A2.join('\n'), A3.join('\n'), pickOptsOf,
  '// ── hằng và hàm dùng chung với giao diện ──',
  L[iRand6], L[iStep], animConsts, animText,
  L[iTax], freshGameText, slice(iStart, iFirst).join('\n'), firstTurnText,
  slice(iOff - 2, iSeatAuto).join('\n'),
  "const seatAutoOf = (G, s) => { const x = G.seats[s]; return !!x && (x.type === 'bot' || (x.remote && !x.online && !(x.lostAt > Date.now() - OFF_GRACE)) || !!x.afk); };",
].join('\n');

const names = new Set();
for (const line of engineTop.split('\n')) {
  const m = /^(?:const|let) (.*)$/.exec(line);
  if (m) {
    let depth = 0, cur = '', parts = [], inStr = null;
    for (const ch of m[1]) {
      if (inStr) { if (ch === inStr) inStr = null; cur += ch; continue; }
      if ("'\"`".includes(ch)) { inStr = ch; cur += ch; continue; }
      if ('([{'.includes(ch)) depth++; if (')]}'.includes(ch)) depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    parts.push(cur);
    for (const p of parts) { const mm = /^\s*([A-Za-z_$][\w$]*)\s*=/.exec(p); if (mm) names.add(mm[1]); }
    continue;
  }
  const f = /^function ([A-Za-z_$][\w$]*)\(/.exec(line); if (f) names.add(f[1]);
}
names.delete('freshGame');
const exportNames = [...names];

const engine = `// Luật & bộ điều khiển ván ${HEX ? 'Cờ Tỷ Phú Lục Giác' : 'Cờ Tỷ Phú'}, dùng chung cho trình duyệt (chơi với máy) và máy chủ (engines/${game}.js).
// Không đụng tới DOM. Tách ra từ ${game}/index.html (tests/split_tycoon.js); sửa luật thì sửa ở đây.
// createController(o): o = { onCommit(ev, G), setTimeout, clearTimeout, canDrive() } — giữ G, chạy luật, đánh thay máy / người vắng mặt.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.${GLOBAL} = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const crypto = (typeof globalThis !== 'undefined' && globalThis.crypto) || require('crypto').webcrypto;
${engineTop}

// ═══ bộ điều khiển: giữ G và chạy luật ═══
function createController(o) {
  o = o || {};
  const setTimeout = o.setTimeout || globalThis.setTimeout.bind(globalThis), clearTimeout = o.clearTimeout || globalThis.clearTimeout.bind(globalThis);
  let G = null;
  const seatAuto = s => seatAutoOf(G, s);
${C1}
function commit(ev) {
  G.seq++;
  if (o.onCommit) o.onCommit(ev, G);
  drive(ev);
}
${C2}
${C3}
  const stop = () => { clearTimeout(driveT); clearTimeout(afkT); clearTimeout(aucT); aucBotT.forEach(clearTimeout); aucBotT = []; aucFor = 0; aucKey = ''; };
  return { setG: g => { G = g; }, getG: () => G, stop, commit, drive, botAct,
    doRoll, doBuy, doBuyTour, doTakeover, doSkip, doPick, doPickSkip, doCasino, doSpy, doEnd, doPayDebt, doSell, doBankrupt,
    doJailPay, doJailCard, doMortgage, doAuction, doRedeem, doBid, doGift, doBack, doAway${HEX ? ', doBorrow, doRepay' : ''} };
}

return { createController, freshGame, ${exportNames.join(', ')} };
});
`;
if (HEX && !/function doBorrow/.test(engine)) console.warn('note: hex controller has no doBorrow; adjust export list');
fs.writeFileSync(path.join(OUT, 'engine.js'), engine);

// ═══ page ═══
// ops are applied bottom-up on the original line array
const ops = []; // [a, b, newLines]
const op = (a, b, lines) => ops.push([a, b, lines]);
const exportDestructure = exportNames.filter(n => n !== 'createController');
op(trangThai, s1End, []);
op(botNamesC, hinhHoc, []);
op(colorsA, colIdxC, []);
const nsLine = idx('const NS = ');
op(nsLine, nsLine + 1, ['const { ' + exportDestructure.join(', ') + ' } = ' + GLOBAL + ';']);
op(perLineIdx, perLineIdx + 1, ['const ' + perM[2] + perM[4]]);
const wsLine = idx('<script src="../ws-adapter.js">');
op(wsLine, wsLine + 1, [L[wsLine], '<script src="engine.js"></script>']);
op(iRand6, iRand6 + 1, []); op(iStep, iStep + 1, []); op(iTax, iTax + 1, []);
op(iFresh, iStart, ["const freshGame = (seats, maxRound, cash = 'luck') => " + GLOBAL + ".freshGame(seats, maxRound, cash, { noEv: evMode === 'off', mortOn: mortMode === 'on', aucOn: aucMode === 'on'" + (HEX ? ", loanOn: loanMode === 'on'" : '') + ' });']);
op(iStart, iFirst, []); op(iFirst, iSeatsFromSetup, []);
op(iOff - 2, iSeatAuto + 1, ['// ghế do máy điều khiển (máy, người rớt mạng quá OFF_GRACE, người vắng mặt)', 'const seatAuto = s => seatAutoOf(G, s);']);
op(iFest + 1, iCommit, []);
const doNames = ['doRoll', 'doBuy', 'doBuyTour', 'doTakeover', 'doSkip', 'doPick', 'doPickSkip', 'doCasino', 'doSpy', 'doEnd', 'doPayDebt', 'doSell', 'doBankrupt', 'doJailPay', 'doJailCard', 'doMortgage', 'doAuction', 'doRedeem', 'doBid', 'doGift', 'doBack', 'doAway'].concat(HEX ? ['doBorrow', 'doRepay'] : []);
op(iCommit, iSafeShow, [
  '// luật chạy trong engine.js; chơi với máy thì bộ điều khiển chạy ngay trên máy này, online thì máy chủ giữ ván (engines/' + game + '.js)',
  'const ctl = ' + GLOBAL + '.createController({ onCommit(ev) { if (!net.on) store.set(\'' + KP + '.game\', G.phase === \'play\' ? G : null); safeShow(G, ev); } });',
  'const { commit, drive, ' + doNames.join(', ') + ' } = ctl;']);
op(iDrive, iMyAway, []);
op(iBot, iUi, []);
// animation constants / stepMs now come from the engine
const lineEq = (marker) => idx(marker);
for (const m of ['const THROW_MS = 1500;', 'const LM_RISE_MS = 1400', 'const FLY_MS = 750;', 'const BUS_STEP_MS = 280;', 'const busMs = n =>', 'const PLANE_MS = 1500;']) { const i = lineEq(m); op(i, i + 1, []); }
op(iStepMs, iAnimMs + 1, []);
const busC = L.findIndex(l => l.startsWith('// xe buýt chạy dọc đường')); if (busC >= 0) op(busC, busC + 1, []);

// ── online section ──
const o0 = idx('// ═══════════════════════════ chơi online (PeerJS)');
const oHeadEnd = idx('const PEERJS_URL', o0);
const iJoinOrder = idx('const JOIN_ORDER', oHeadEnd);
const iFreshNet = idx('const freshNet', iJoinOrder), iNetLet = idx('let net = freshNet();', iFreshNet);
const iNetBc = idx('function netBroadcast', iNetLet);
const iSaveHost = idx('// chủ phòng lưu ván vào sessionStorage', iNetBc);
const iHostSec = idx('// ── chủ phòng ──', iSaveHost);
const iGuestSec = idx('// ── khách ──', iHostSec);
const iFence = idx('// ván lưu từ bản có Hàng Rào', iGuestSec), iValid = idx('function validState', iFence), iGuestMsg = idx('function guestMsg', iValid);
const iLobbySec = idx('// ── phòng chờ ──', iGuestMsg);
const roomPrefixLine = L.find(l => l.startsWith('const ROOM_PREFIX')) || fail('ROOM_PREFIX');

op(o0, oHeadEnd, [
  '// ═══════════════════════════ chơi online (máy chủ giữ ván) ═══════════════════════════',
  '// Ai cũng chỉ là khách nối vào phòng trên máy chủ (WebSocket); máy chủ giữ G, chạy luật, tung xúc xắc, đánh thay',
  '// người vắng mặt và gửi {t:\'state\', G, ev, seat, owner} cho từng người sau mỗi thay đổi. Người tạo phòng chỉ là',
  '// người tạo: thoát ra thì phòng và ván vẫn còn, quyền chủ phòng (bắt đầu, mời ra, cài đặt) chuyển sang người khác.',
  '// Khách gửi hello {cid, name, char, color} khi vào, các ý định (roll, buy {lv}, pick {i}...) khi tới lượt,',
  '// name / char / color / ready khi ở phòng chờ; chủ phòng gửi cfg / start / restart / kick. cid lưu trong',
  '// sessionStorage nên tải lại trang vẫn giành lại được ghế; rớt mạng giữa ván thì máy đánh thay.']);
op(iJoinOrder, iJoinOrder + 1, []);
op(iFreshNet, iNetLet + 1, [
  'const freshNet = () => ({ on: false, created: false, owner: false, code: null, peer: null, conn: null, seat: -1, timer: 0, dup: false, dead: false, again: 0 });',
  'let net = freshNet();']);
op(iNetBc, iNetBc + 1, []);
op(iSaveHost, iHostSec, [
  'function closeNet() {',
  '  clearTimeout(net.timer);',
  '  net.dead = true;',
  '  VC.wantMic = VC.joined && VC.mic; // nối lại xong thì tự mở mic lại',
  '  voiceLeave();',
  '  if (net.conn) netSend({ t: \'bye\' });',
  '  if (net.peer) try { net.peer.destroy(); } catch (e) {}',
  '}',
  'function startNet(created, code) {',
  '  ctl.stop();',
  '  closeNet();',
  '  net = freshNet(); net.on = true; net.created = created; net.owner = created; net.code = code;',
  "  $('resultSheet').hidden = true; $('setupSheet').hidden = true;",
  '  return net;',
  '}',
  'function leaveOnline() {',
  '  closeNet();',
  '  net = freshNet();',
  '  if (location.hash) history.replaceState(null, \'\', location.pathname + location.search);',
  "  hideNetSheet(); $('lobbySheet').hidden = true;",
  '  resumeLocal();',
  '}',
  '']);
const lobbyCfgLine = "const lobbyCfg = () => ({ charRand: charMode === 'rand', noEv: evMode === 'off', mortOn: mortMode === 'on', aucOn: aucMode === 'on'" + (HEX ? ", loanOn: loanMode === 'on'" : '') + ' });';
op(iHostSec, iGuestSec, [
  '// ── chủ phòng: chỉ gửi lệnh, máy chủ kiểm tra quyền và làm ──',
  'const cleanName = v => String(v || \'\').replace(/\\s+/g, \' \').trim().slice(0, 16);',
  lobbyCfgLine,
  'const hostKick = s => { if (net.on && net.owner) netSend({ t: \'kick\', s }); };',
  "function hostStart() { if (net.on && net.owner) netSend({ t: 'start', fill: $('lbFill').checked, len: gameLen, cash: cashMode }); }",
  "function hostRestart() { if (net.on && net.owner) netSend({ t: 'restart', len: gameLen, cash: cashMode }); }",
  '']);
const joinCode = `// ── vào / tạo phòng ──
// again > 0: đang tự nối lại sau khi mất kết nối (giữ bàn cờ đang hiện); thử REJOIN_MAX lần, mỗi lần cách REJOIN_MS
const REJOIN_MAX = 20, REJOIN_MS = 3000;
function hostOnline(tries = 0) { return joinOnline(randCode(), 0, true, tries); }
async function joinOnline(code, again = 0, create = false, tries = 0) {
  const n = startNet(create, code);
  n.again = again;
  if (!again) G = null;
  netSheet('🌐', again ? 'Mất kết nối' : create ? 'Tạo phòng' : 'Vào phòng', again ? \`Đang nối lại với phòng (lần \${again})\${DOTS}\` : create ? \`Đang tạo phòng\${DOTS}\` : \`Đang kết nối với phòng\${DOTS}\`, [[{ label: 'Huỷ', fn: () => leaveOnline() }]]);
  const retry = () => (create ? hostOnline() : joinOnline(code));
  // mất kết nối giữa chừng (mạng chập chờn, máy chủ khởi động lại): tự thử lại, hết lượt mới hỏi người chơi
  const rejoin = () => {
    if (net !== n || n.dead || again >= REJOIN_MAX) return false;
    netSheet('🌐', 'Mất kết nối', \`Đang nối lại với phòng (lần \${again + 1})\${DOTS}\`, [[{ label: 'Huỷ', fn: () => leaveOnline() }]]);
    clearTimeout(n.timer);
    n.timer = setTimeout(() => { if (net === n) joinOnline(code, again + 1); }, again ? REJOIN_MS : 800); // vừa rớt: thử lại ngay
    return true;
  };
  try { await loadPeerJs(); } catch (e) {
    if (net === n && !rejoin()) netFail('Không tải được', 'Không tải được phần chơi online. Kiểm tra mạng rồi thử lại nhé.', retry);
    return;
  }
  if (net !== n) return;
  const peer = n.peer = new Peer({ debug: 0 });
  n.timer = setTimeout(() => {
    if (net === n && !n.conn && !rejoin()) netFail('Không nối được', 'Không nối được với máy chủ. Kiểm tra mạng rồi thử lại nhé.', retry);
  }, 20000);
  peer.on('open', () => {
    if (net !== n) return;
    const c = peer.connect(ROOM_PREFIX + code, { reliable: true, create });
    c.on('open', () => {
      if (net !== n) return;
      clearTimeout(n.timer);
      n.conn = c;
      if (create) history.replaceState(null, '', location.pathname + location.search + '#room=' + code);
      c.send({ t: 'hello', cid: myCid, name: myName(), char: myChar(), color: myColor(), cfg: create ? lobbyCfg() : undefined });
    });
    c.on('data', d => { if (net === n && n.conn === c) guestMsg(d); });
    const lost = () => {
      if (net !== n || n.dead || n.conn !== c) return;
      n.conn = null;
      if (G) paint();
      if (n.dup) { netFail('Đã vào từ nơi khác', 'Bạn vừa vào phòng này từ một tab hoặc cửa sổ khác, nên tab này dừng lại.', retry); return; }
      again = 0; // vừa nối được rồi mới rớt: đếm lại từ đầu
      if (!rejoin()) netFail('Mất kết nối', 'Mất kết nối với phòng. Có thể mạng bị ngắt hoặc phòng đã đóng.', () => joinOnline(code));
    };
    c.on('close', lost); c.on('error', lost);
  });
  peer.on('error', err => {
    if (net !== n || n.conn) return;
    clearTimeout(n.timer);
    if (create && err.type === 'unavailable-id' && tries < 3) return hostOnline(tries + 1);
    if (again && rejoin()) return; // máy chủ đang bận / vừa khởi động lại: chờ thêm
    if (err.type === 'peer-unavailable') netSheet('😕', 'Không tìm thấy phòng', \`Không có phòng nào mang mã <b>\${showCode(code)}</b>. Kiểm tra lại mã, hoặc phòng đã đóng.\`,
      [[{ label: 'Chơi với máy', fn: () => leaveOnline() }, { label: 'Nhập lại mã', go: true, fn: () => { leaveOnline(); onlineMenu(showCode(code)); } }]]);
    else netFail(create ? 'Không tạo được phòng' : 'Không vào được phòng', 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại nhé.', retry);
  });
}
`;
const guestMsgCode = `function guestMsg(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'state') {
    // vừa nối lại: chỉ bỏ trạng thái cũ hơn hẳn
    if (!validState(d.G) || (G && d.G.seq < G.seq)) return;
    net.seat = Number.isInteger(d.seat) ? d.seat : -1;
    const wasOwner = net.owner; net.owner = !!d.owner;
    const fresh = !G || net.again > 0, rejoined = net.again > 0;
    const ev = d.ev && typeof d.ev === 'object' ? d.ev : null;
    if (fresh) { statusEv = ''; hideNetSheet(); if (rejoined) { net.again = 0; toast('✅ Đã nối lại với phòng'); } }
    if (net.owner) charStats(ev);
    safeShow(d.G, fresh ? null : ev);
    if (fresh && G.phase === 'lobby') openLobby();
    if (fresh && G.phase === 'over') showResult();
    if (!fresh && wasOwner !== net.owner) { renderButtons(); syncLobby(); }
    if (rejoined && VC.wantMic) { VC.wantMic = false; voiceJoin(true); } // trước khi rớt đang mở mic → mở lại
    else if (fresh) voiceFlag();
  }
  else if (d.t === 'full') { const c = net.code; net.dead = true; net.conn = null; netFail('Phòng đã đủ người', 'Phòng này đã có ${HEX ? 6 : 4} người chơi rồi.', () => joinOnline(c)); }
  else if (d.t === 'kicked') {
    net.dead = true; net.conn = null; VC.wantMic = false; voiceLeave();
    netSheet('🚪', 'Bạn đã bị mời ra', 'Chủ phòng đã mời bạn ra khỏi phòng.', [[{ label: 'Chơi với máy', go: true, fn: () => leaveOnline() }]]);
  }
  else if (d.t === 'dup') net.dup = true;
  else if (d.t === 'emo') { if (Number.isInteger(d.s) && d.s !== net.seat) showEmote(d.s, d.e); }
  else if (d.t === 'ping') { if (Number.isInteger(d.s) && d.s !== net.seat) showPing(d.s, d.i); }
}

`;
op(iGuestSec, iFence, joinCode.split('\n'));
op(iGuestMsg, iLobbySec, guestMsgCode.split('\n'));

// ── apply ops ──
ops.sort((x, y) => y[0] - x[0]);
for (let k = 1; k < ops.length; k++) if (ops[k][1] > ops[k - 1][0]) fail('overlapping ops: ' + JSON.stringify([ops[k].slice(0, 2), ops[k - 1].slice(0, 2)]));
const out = L.slice();
for (const [a, b, lines] of ops) out.splice(a, b - a, ...lines);
let page = out.join('\n');

// ── string-level edits ──
const R = (a, b, all) => { page = rep(page, a, b, all); };
R("const isController = () => !net.on || net.host;", "const isController = () => !net.on;");
R("if (net.on && !net.host) { netSend({ t: 'away' }); return; }", "if (net.on) { netSend({ t: 'away' }); return; }");
R("if (net.on && !net.host) { netSend({ t: 'back' }); return; }", "if (net.on) { netSend({ t: 'back' }); return; }");
R("if (net.on && !net.host) { sendIntent(Object.assign({ t: kind }, data || {})); return; }", "if (net.on) { sendIntent(Object.assign({ t: kind }, data || {})); return; }");
R("if (net.on && !net.host) { sendIntent({ t: 'bid', id: A.id, amt }); return; }", "if (net.on) { sendIntent({ t: 'bid', id: A.id, amt }); return; }");
R("if (net.on && !net.host) { sendIntent({ t: 'gift', to, amt }); return; }", "if (net.on) { sendIntent({ t: 'gift', to, amt }); return; }");
R("if (net.on) { if (net.host) netBroadcast({ t: 'ping', s: me, i }); else netSend({ t: 'ping', i }); }", "if (net.on) netSend({ t: 'ping', i });");
R("if (net.on) { if (net.host) netBroadcast({ t: 'emo', s: me, e }); else netSend({ t: 'emo', e }); }", "if (net.on) netSend({ t: 'emo', e });");
page = page.replace(/\n[^\n]*Bạn là chủ phòng — giữ màn hình mở[^\n]*/, '');
R("!(net.on && !net.host && !net.conn)", "!(net.on && !net.conn)");
R("net.on && !net.host && !net.conn) main = 'Mất kết nối với chủ phòng.'", "net.on && !net.conn) main = 'Mất kết nối với phòng.'");
R("const host = net.on && net.host;", "const host = net.on && net.owner;");
R("$('bNew').hidden = net.on && !net.host;", "$('bNew').hidden = net.on && !net.owner;");
R("(net.on && !net.host ? ' Chờ chủ phòng mở ván mới.' : '')", "(net.on && !net.owner ? ' Chờ chủ phòng mở ván mới.' : '')");
R("$('bAgain').hidden = net.on && !net.host;", "$('bAgain').hidden = net.on && !net.owner;");
R("if (isController() && G && G.phase === 'play' && !busy() && seatAuto(G.turn)) drive(null);", "if (!net.on && G && G.phase === 'play' && !busy() && seatAuto(G.turn)) drive(null);");
R("G = ng; pending = false;", "G = ng; ctl.setG(ng); pending = false;");
// charStats runs on the owner's client (once per game)
R("if (!net.on || !net.host || !G) return;\n  const humans", "if (!net.on || !net.owner || !G) return;\n  const humans");
R('chỉ chủ phòng gửi để mỗi ván tính một lần', 'chỉ chủ phòng (người đang giữ quyền chủ phòng) gửi để mỗi ván tính một lần');
// lobby UI: host actions become messages
const cfgKeys = [['G.charRand = M.key === \'rand\'', "{ t: 'cfg', charRand: M.key === 'rand' }"], ['G.noEv = M.key === \'off\'', "{ t: 'cfg', noEv: M.key === 'off' }"], ['G.mortOn = M.key === \'on\'', "{ t: 'cfg', mortOn: M.key === 'on' }"], ['G.aucOn = M.key === \'on\'', "{ t: 'cfg', aucOn: M.key === 'on' }"]];
if (HEX) cfgKeys.push(['G.loanOn = M.key === \'on\'', "{ t: 'cfg', loanOn: M.key === 'on' }"]);
for (const [a, b] of cfgKeys) R(`if (net.on && net.host && G && G.phase === 'lobby') { ${a}; commit({ type: 'lobby' }); }`, `if (net.on && net.owner && G && G.phase === 'lobby') netSend(${b});`);
R("if (net.host) { G.seats[0].color = c; commit({ type: 'lobby' }); } else netSend({ t: 'color', c });", "netSend({ t: 'color', c });");
R("if (net.host) { G.seats[0].char = id; G.pl[0].char = id; commit({ type: 'lobby' }); } else netSend({ t: 'char', c: id });", "netSend({ t: 'char', c: id });");
R("if (net.host) { G.seats[0].name = nm; commit({ type: 'lobby' }); } else netSend({ t: 'name', name: nm });", "netSend({ t: 'name', name: nm });");
R("if (!net.on || net.host || !G || G.phase !== 'lobby' || net.seat < 0 || !G.seats[net.seat]) return;", "if (!net.on || net.owner || !G || G.phase !== 'lobby' || net.seat < 0 || !G.seats[net.seat]) return;");
R("const guests = G.seats.filter(x => x && x.remote)", "const guests = G.seats.filter((x, k) => x && x.remote && k !== net.seat)");
R("if (!net.host || !G || G.phase === 'lobby') return;", "if (!net.owner || !G || G.phase === 'lobby') return;");
R("if (net.on) { if (net.host) hostRestart(); } else newLocalGame();", "if (net.on) hostRestart(); else newLocalGame();");
R("if (net.host) { Object.assign(G.seats[0], f); netBroadcast({ t: 'vc', s: 0, vc: f.vc, mic: f.mic, pid: f.pid }); renderPlayers(); }\n  else netSend({ t: 'vc', on: f.vc, mic: f.mic });", "netSend({ t: 'vc', on: f.vc, mic: f.mic }); // máy chủ chuyển tiếp qua WebSocket nên chưa có cuộc gọi thoại");
// lobby layout flags
page = page.replace(/\bnet\.host\b/g, (m, off) => { return 'net.owner'; });
// local game helpers
R("  G = freshGame(seats, roundsOf(gameLen), cashMode);\n  statusEv = '';", "  G = freshGame(seats, roundsOf(gameLen), cashMode);\n  ctl.setG(G);\n  statusEv = '';");
R("clearTimeout(driveT);", "ctl.stop();", true);
// boot
page = page.replace(/const hostSaved = [^\n]*\n/, '');
R("if (roomInHash()) { const c = roomInHash(); if (hostSaved && hostSaved.code === c) hostOnline(0, hostSaved); else joinOnline(c); }", "if (roomInHash()) joinOnline(roomInHash());");
page = page.replace(/\/\/ chủ phòng tải lại trang: link còn #room=mã và ván còn trong sessionStorage[^\n]*\n/, '');
// voice needs WebRTC calls (not available through the relay): hide the button
R("b.hidden = !(net.on && net.seat >= 0 && net.peer && !net.peer.destroyed);", "b.hidden = !(net.on && net.seat >= 0 && net.peer && !net.peer.destroyed && typeof net.peer.call === 'function');");
R("const EV_SCALE = 1.6, EV_MS = 5000, EV_PEEK_MS = 8000;", "const EV_SCALE = 1.6, EV_PEEK_MS = 8000;");
fs.writeFileSync(path.join(OUT, 'index.html'), page);
console.log(game, 'engine', engine.split('\n').length, 'lines, exports', exportNames.length, '; page', L.length, '->', page.split('\n').length);
