# Đồng bộ với upstream

Repo này là bản rút gọn (7 game + WebSocket relay) của repo gốc. Mỗi lần đồng bộ, cập nhật file này.

## Upstream

- Repo: https://github.com/hoangdieuctu/games
- Branch: `main`
- Remote: `upstream` (`git remote add upstream https://github.com/hoangdieuctu/games.git`)
- Lưu ý: `gh` trên máy này trỏ vào github.tools.sap, nên dùng `git fetch upstream` thay vì `gh`.

## Lần đồng bộ gần nhất

- Ngày: 2026-12-20
- Upstream commit: `3832ac6c17af5d77d59f044ea263adfd6b761639` (Thêm game Cờ Tỷ Phú Bát Giác (tycoon-oct))
- Phạm vi: chỉ 7 game `amongus gomoku ludo poker thirteen tycoon tycoon-hex`. Các game khác của upstream không lấy (lần này upstream thêm `tycoon-oct` — bàn bát giác 8 người — cũng chưa lấy).
- Kết quả: 21 commit chạm `tycoon` (chỉnh số liệu kỹ năng nhân vật, Chủ Đất nhận giá vốn, phí tham quan trên thành ô, gọn nút thế chấp/đấu giá khi thiếu tiền, sửa lỗi khói xe buýt/máy bay) và `tycoon-hex` (chỉnh số liệu kỹ năng, đổ đôi vào Bến Xe đi xe ngay, thẻ người chơi hiện nợ ngân hàng, nút 💲 ẩn/hiện phí, số vòng còn lại của dịch bệnh/mất điện, giảm lag hiệu ứng SVG). Merge 3 chiều theo cách tách (mục dưới), không conflict, cả `engine.js` lẫn `index.html`; test `tycoon_sim` và `tycoon_srv` đều qua.
- Phần chỉ có ở repo này (không có ở upstream, phải giữ khi merge): `server.js`, `ws-adapter.js`, `engines/*.js` (logic game chạy trên server), `<game>/engine.js` (luật dùng chung trình duyệt + server; được tách ra từ `index.html` của upstream nên khi merge thay đổi luật của upstream phải áp tay vào `engine.js`, không merge được vào `index.html`), phần chơi online trong `index.html` từng game (mọi người là client của server, không còn host PeerJS), `railway.toml`, modal "ván đang dở" / nút online-offline trong `index.html` từng game, `index.html` trang chủ.

## Mốc base theo từng game (commit upstream gần nhất với bản snapshot ban đầu)

| Game | Base cũ | Đã đồng bộ tới |
|---|---|---|
| amongus | f95fd64 | 3832ac6c17af5d77d59f044ea263adfd6b761639 |
| gomoku, ludo, poker, thirteen | efe3500 | 3832ac6c17af5d77d59f044ea263adfd6b761639 |
| tycoon | 16b94a1 | 3832ac6c17af5d77d59f044ea263adfd6b761639 |
| tycoon-hex | 154d151 | 3832ac6c17af5d77d59f044ea263adfd6b761639 |

## Lần sau đồng bộ tiếp

```sh
git fetch upstream
B=3832ac6c17af5d77d59f044ea263adfd6b761639   # upstream đã đồng bộ tới
git log --oneline $B..upstream/main -- amongus gomoku ludo poker thirteen tycoon tycoon-hex
git diff --name-status $B upstream/main -- <game>
```

Game chưa tách engine (gomoku, ludo, poker, thirteen, amongus): 3-way merge thẳng từng file (thay đổi luật thì phải xem tay xem đã chuyển sang `engine.js`/`engines/` chưa):

```sh
git show $B:<file> > /tmp/base; git show upstream/main:<file> > /tmp/theirs
git merge-file <file> /tmp/base /tmp/theirs
```

`tycoon`, `tycoon-hex`: dựng lại bản "trước khi tách" rồi cho qua `tests/split_tycoon.js`, merge 3 chiều cả `engine.js` lẫn `index.html`:

```sh
g=tycoon-hex; d=/tmp/sync/$g; mkdir -p $d/base $d/theirs
git show c07efcb:$g/index.html > $d/base/src.html                 # bản local ngay trước lúc tách (đã sync tới 7fe2f71)
git show 7fe2f718faaa7ee22f75f83dda3b854ea8e98755:$g/index.html > $d/up_base.html
git show upstream/main:$g/index.html > $d/up_new.html
git merge-file -p $d/base/src.html $d/up_base.html $d/up_new.html > $d/theirs/src.html
node tests/split_tycoon.js $g $d/base/src.html $d/base           # = engine.js/index.html lúc tách (58b16c4)
node tests/split_tycoon.js $g $d/theirs/src.html $d/theirs
git merge-file $g/engine.js $d/base/engine.js $d/theirs/engine.js
git merge-file $g/index.html $d/base/index.html $d/theirs/index.html
```

(Bước dựng `up_base` luôn dùng mốc 7fe2f71 vì `c07efcb` là bản local ứng với mốc đó; nếu `split_tycoon.js` báo thiếu marker thì upstream đã đổi chỗ mốc cắt — sửa script hoặc áp tay.)

Hai repo không có lịch sử chung (unrelated histories), nên không dùng được `git merge` trực tiếp.

## Kiến trúc online (server giữ ván)

- Mọi người chơi, kể cả người tạo phòng, chỉ là client của `server.js`. Mỗi game có `engines/<game>.js` (tycoon và tycoon-hex dùng chung `engines/_tycoon_room.js`) và `<game>/engine.js` (luật dùng chung trình duyệt + server).
- `tycoon/engine.js` và `tycoon-hex/engine.js` được cắt tự động từ `index.html` bằng `tests/split_tycoon.js` (đọc `git show HEAD:<game>/index.html`, nên chỉ chạy được trên bản trước khi tách). Từ nay sync upstream cho hai game này phải áp tay phần thay đổi luật vào `engine.js`.
- Voice chat (amongus, tycoon, tycoon-hex): WebRTC mesh, `ws-adapter.js` cài `peer.call()`; server chỉ chuyển tín hiệu (`_t:'rtc'`). Mặc định chỉ dùng STUN của Google; muốn có TURN cho mạng chặn NAT thì đặt biến môi trường `ICE_SERVERS` (JSON mảng RTCIceServer, ví dụ `[{"urls":"turn:host:3478","username":"u","credential":"p"}]`), server trả qua `/ice.json`.
- Amongus: chế độ chơi với máy (offline) vẫn chạy bản sim cũ trong `index.html`, còn online dùng `amongus/engine.js`, nên luật/bot có hai bản.
- Test server: `tests/*.js` (cần `NODE_PATH=<repo gốc>/node_modules`).
