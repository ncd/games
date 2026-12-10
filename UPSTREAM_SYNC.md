# Đồng bộ với upstream

Repo này là bản rút gọn (7 game + WebSocket relay) của repo gốc. Mỗi lần đồng bộ, cập nhật file này.

## Upstream

- Repo: https://github.com/hoangdieuctu/games
- Branch: `main`
- Remote: `upstream` (`git remote add upstream https://github.com/hoangdieuctu/games.git`)
- Lưu ý: `gh` trên máy này trỏ vào github.tools.sap, nên dùng `git fetch upstream` thay vì `gh`.

## Lần đồng bộ gần nhất

- Ngày: 2026-12-10
- Upstream commit: `ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e` (Cờ Tỷ Phú & Cờ Tỷ Phú Lục Giác: thêm Đấu giá Biểu tượng (bật khi tạo ván, mặc đị…)
- Phạm vi: chỉ 7 game `amongus gomoku ludo poker thirteen tycoon tycoon-hex`. Các game khác của upstream không lấy.
- Kết quả: `tycoon` và `tycoon-hex` nhận 21 commit mới (thế chấp / đấu giá Biểu tượng, bỏ cho vay giữa người chơi, giọng đọc tycoon-hex…). 5 game còn lại upstream không đổi gì so với bản của mình.
- Phần chỉ có ở repo này (không có ở upstream, phải giữ khi merge): `server.js`, `ws-adapter.js`, `railway.toml`, modal "ván đang dở" / nút online-offline trong `index.html` từng game, `index.html` trang chủ.

## Mốc base theo từng game (commit upstream gần nhất với bản snapshot ban đầu)

| Game | Base cũ | Đã đồng bộ tới |
|---|---|---|
| amongus | f95fd64 | ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e |
| gomoku, ludo, poker, thirteen | efe3500 | ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e |
| tycoon | 16b94a1 | ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e |
| tycoon-hex | 154d151 | ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e |

## Lần sau đồng bộ tiếp

```sh
git fetch upstream
git log --oneline ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e..upstream/main -- amongus gomoku ludo poker thirteen tycoon tycoon-hex
# 3-way merge từng file: base = ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e (lần sync này), ours = HEAD, theirs = upstream/main
git diff --name-status ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e upstream/main -- <game>
git show ee6f07282dc1778aabd4ef2e8a53ec3cc3b9761e:<file> > /tmp/base; git show upstream/main:<file> > /tmp/theirs
git merge-file <file> /tmp/base /tmp/theirs
```

Hai repo không có lịch sử chung (unrelated histories), nên không dùng được `git merge` trực tiếp.
