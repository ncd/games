# Đồng bộ với upstream

Repo này là bản rút gọn (7 game + WebSocket relay) của repo gốc. Mỗi lần đồng bộ, cập nhật file này.

## Upstream

- Repo: https://github.com/hoangdieuctu/games
- Branch: `main`
- Remote: `upstream` (`git remote add upstream https://github.com/hoangdieuctu/games.git`)
- Lưu ý: `gh` trên máy này trỏ vào github.tools.sap, nên dùng `git fetch upstream` thay vì `gh`.

## Lần đồng bộ gần nhất

- Ngày: 2026-12-17
- Upstream commit: `7fe2f718faaa7ee22f75f83dda3b854ea8e98755` (Cờ Tỷ Phú & Cờ Tỷ Phú Lục Giác: thống kê nhân vật qua Google Analytics)
- Phạm vi: chỉ 7 game `amongus gomoku ludo poker thirteen tycoon tycoon-hex`. Các game khác của upstream không lấy.
- Kết quả: 11 commit mới chỉ chạm `tycoon` (thống kê GA nhân vật) và `tycoon-hex` (vay ngân hàng, thẻ người chơi dạng cột, chỉnh Cảnh Sát/Phi Công/Nàng Thơ…). Merge sạch, không conflict; 5 game còn lại không đổi.
- Phần chỉ có ở repo này (không có ở upstream, phải giữ khi merge): `server.js`, `ws-adapter.js`, `railway.toml`, modal "ván đang dở" / nút online-offline trong `index.html` từng game, `index.html` trang chủ.

## Mốc base theo từng game (commit upstream gần nhất với bản snapshot ban đầu)

| Game | Base cũ | Đã đồng bộ tới |
|---|---|---|
| amongus | f95fd64 | 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 |
| gomoku, ludo, poker, thirteen | efe3500 | 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 |
| tycoon | 16b94a1 | 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 |
| tycoon-hex | 154d151 | 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 |

## Lần sau đồng bộ tiếp

```sh
git fetch upstream
git log --oneline 7fe2f718faaa7ee22f75f83dda3b854ea8e98755..upstream/main -- amongus gomoku ludo poker thirteen tycoon tycoon-hex
# 3-way merge từng file: base = 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 (lần sync này), ours = HEAD, theirs = upstream/main
git diff --name-status 7fe2f718faaa7ee22f75f83dda3b854ea8e98755 upstream/main -- <game>
git show 7fe2f718faaa7ee22f75f83dda3b854ea8e98755:<file> > /tmp/base; git show upstream/main:<file> > /tmp/theirs
git merge-file <file> /tmp/base /tmp/theirs
```

Hai repo không có lịch sử chung (unrelated histories), nên không dùng được `git merge` trực tiếp.
