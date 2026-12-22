# Đồng bộ với upstream

Repo này là bản rút gọn (7 game + WebSocket relay) của repo gốc, thêm game `tycoon2` sinh từ `tycoon-hex`. Mỗi lần đồng bộ, cập nhật file này.

## Upstream

- Repo: https://github.com/hoangdieuctu/games
- Branch: `main`
- Remote: `upstream` (`git remote add upstream https://github.com/hoangdieuctu/games.git`)
- Lưu ý: `gh` trên máy này trỏ vào github.tools.sap, nên dùng `git fetch upstream` thay vì `gh`.

## Lần đồng bộ gần nhất

- Ngày: 2026-12-21
- Upstream commit: `c4689568b1d0ea5908974c71b57d61637c48c37a` (Cờ Tỷ Phú Lục Giác: chơi tối đa 10 người)
- Phạm vi: chỉ 7 game `amongus gomoku ludo poker thirteen tycoon tycoon-hex`. `tycoon-oct` (bàn bát giác) vẫn chưa lấy.
- Kết quả: 1 commit chạm `tycoon-hex` — tối đa 10 người (thêm màu Nâu, Xám), thẻ người chơi chia hai cột trái / phải, cấu hình và ván lưu bản 6 ghế tự nới thêm ghế trống. Merge 3 chiều qua `split_tycoon.js`, không conflict. Phải sửa tay phần chỉ có ở repo này: `engines/tycoon-hex.js` (`joinOrder` 10 ghế theo `JOIN_ORDER` mới của upstream), câu "Phòng này đã có 10 người" trong `guestMsg`, thẻ trang chủ, `tests/tycoon_srv.js` (đếm ghế theo `NS`).
- Phần chỉ có ở repo này (không có ở upstream, phải giữ khi merge): `server.js`, `ws-adapter.js`, `engines/*.js` (logic game chạy trên server), `<game>/engine.js` (luật dùng chung trình duyệt + server; được tách ra từ `index.html` của upstream nên khi merge thay đổi luật của upstream phải áp tay vào `engine.js`, không merge được vào `index.html`), phần chơi online trong `index.html` từng game (mọi người là client của server, không còn host PeerJS), `railway.toml`, modal "ván đang dở" / nút online-offline trong `index.html` từng game, `index.html` trang chủ.

## Mốc base theo từng game (commit upstream gần nhất với bản snapshot ban đầu)

| Game | Base cũ | Đã đồng bộ tới |
|---|---|---|
| amongus | f95fd64 | c4689568b1d0ea5908974c71b57d61637c48c37a |
| gomoku, ludo, poker, thirteen | efe3500 | c4689568b1d0ea5908974c71b57d61637c48c37a |
| tycoon | 16b94a1 | c4689568b1d0ea5908974c71b57d61637c48c37a |
| tycoon-hex | 154d151 | c4689568b1d0ea5908974c71b57d61637c48c37a |

## Lần sau đồng bộ tiếp

```sh
git fetch upstream
B=c4689568b1d0ea5908974c71b57d61637c48c37a   # upstream đã đồng bộ tới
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

## Cờ Tỷ Phú vuông (`tycoon/`) — sinh từ `tycoon-hex`, khoá bàn Tứ Phương

- Từ 2026-12-22 `tycoon/index.html` là file SINH RA bởi `node tycoon2/build.js` (cùng trang với Tycoon 2, khoá bàn vuông "Tứ Phương", không có mục chọn bàn): bàn vẽ bằng bộ vẽ của bản Lục Giác (nghiêng thẳng, không còn hình thoi 45° của upstream). Giữ tiêu đề "Cờ Tỷ Phú", mã phòng `typhu2-vibe-` và khoá lưu `typhu.*` của bản cũ (ván đang lưu và cài đặt vẫn dùng được).
- Luật: `tycoon2/engine.js` bàn vuông. `tycoon/engine.js` chỉ còn trỏ sang đó (cho `engines/tycoon.js` cũ và test); `engines/tycoon.js` dùng thẳng engine bàn vuông của Tycoon 2.
- **Upstream `tycoon/` không còn sync được**: thay đổi luật / giao diện của upstream cho bàn vuông bỏ qua (hoặc áp tay vào `tycoon-hex` nếu muốn có ở cả hai). Chỉ `icon.png`, `sounds/`, `voice/`, `art/` của `tycoon/` còn là file gốc.

## Cờ Tỷ Phú 2 (`tycoon2/`) — sinh từ `tycoon-hex`

- `tycoon2/engine.js`, `tycoon2/index.html` (và `tycoon/index.html`, mục trên) là file SINH RA, không sửa tay: `node tycoon2/build.js` đọc `tycoon-hex/engine.js` + `tycoon-hex/index.html`, vá vài điểm neo, chép `icon.png`, `sounds/`, `voice/` vào `tycoon2/`.
- Phần viết tay: `tycoon2/maps.js` (hai bàn: Tứ Phương vuông 32 ô 2–4 người, Lục Hợp lục giác 42 ô 2–10 người), `tycoon2/t2.js` (chọn bàn theo `?map=`, hình học bàn vuông cho bộ vẽ lục giác), `tycoon2/t2-ui.js` (chọn bàn ở Ván mới / phòng chờ), `engines/tycoon2.js` (phòng online, chủ phòng đổi bàn trong phòng chờ).
- **Sau mỗi lần sync `tycoon-hex`: chạy `node tycoon2/build.js` rồi chạy test** (`tests/tycoon2_map.js`, `tests/tycoon_srv.js tycoon2:square|tycoon2:hex`, `tests/tycoon_sim.js tycoon2:square|tycoon2:hex`). Build dừng và ghi tên điểm neo nếu upstream đổi đúng chỗ đó; neo "soft" (chữ hướng dẫn) chỉ cảnh báo.

## Giao diện điện thoại dọc (`mobile.js`, chỉ có ở repo này)

- `mobile.js` ở gốc repo, nạp bằng một dòng `<script src="../mobile.js"></script>` ngay trước `</body>` của `tycoon-hex/index.html` (`tycoon2` và `tycoon` lấy theo qua build). Khi merge upstream phải giữ dòng này.
- Điện thoại dọc: bàn nhìn nghiêng (thay vì nhìn thẳng), phóng to và camera bám quân đang tới lượt, nút 🔍 xem toàn bàn, tiền (giá mua / phí) sơn lên thành ô, hai hàng thẻ người chơi trên và dưới bàn (thẻ to cho mình và người đang tới lượt, có tiến độ 4 cách thắng). Điện thoại ngang: phóng to + camera trong vùng giữa hai cột thẻ. Không còn chặn điện thoại.
- `mobile.js` chỉ gói các hàm toàn cục của game (`setView`, `fit`) và đọc `G`, `MODE`, `proj`, `toB`… Thiếu hàm nào thì tự tắt, game chạy như cũ. Nghiên cứu: `docs/spikes/mobile-board-rendering.md`.
