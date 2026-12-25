# Skill display names (Vietnamese)

- Status: names approved by the user on 2026-12-23. No game code, test or UI uses skill names yet (the skill
  registry is roadmap S1), so this file is the source of truth until the registry exists.
- Plan: every skill in the registry (`tycoon-skills/skills.js`, S1) gets `name` (Hán-Việt, used in the design
  doc) and `nameVi` (the display name below). The `id` never changes. All player-facing text (skill picker,
  player info, tooltips, game messages, match history) shows `nameVi`; a UI setting for Hán-Việt can come later.
- Scope: the 27 optional skills (the 25 approved on 2026-12-23 plus Hoãn Nợ, number 26, added by the owner request of 2026-12-24, and Điều Khiển, number 27, owner design 2026-12-25). Character abilities already have Vietnamese names (Kẻ Báo Thù, Thần Bài, …)
  and are not part of this table. None of the 27 display names collides with a character or card name in the
  engines (only "Sưu Tầm" appears, inside the character "Nhà Sưu Tầm", which is a different name).

| # | id | Hán-Việt (`name`) | Display name (`nameVi`, approved) | What it does |
|---|---|---|---|---|
| 1 | `hoancot` | Hoán Cốt Đoạt Thai | Bán Đúng Giá | First debt: properties are sold to the bank at 100% instead of 50% |
| 2 | `bequan` | Bế Quan Tu Luyện | Tàng Hình | Name changed by the owner 2026-12-24 (ENG-3; was Ẩn Thân). Move as usual; during that one move turn nothing on the road or at the destination touches you (no trap, toll, rent, tax, Côn Đảo), you cannot buy a property another player owns |
| 3 | `kimdan` | Cửu Chuyển Kim Đan | Hoàn Tiền | The bank refunds 30% of a forced payment (2 times per match) |
| 4 | `nguctrung` | Ngục Trung Luyện Công | Cướp Đường | Group 3 Di Chuyển since 2026-12-24 (was group 1 Sinh Tồn). Name chosen by the owner 2026-12-24 (P5; was Vượt Ngục Bỏ Trốn). On any double, choose +0 to +1 extra squares (1 charge, recharges) |
| 5 | `nhatban` | Nhất Bản Vạn Lợi | Sưu Tầm Sinh Lời | Bonus from the bank on a whole colour group (20% first time, 10% later) and on a group one city short (8%) |
| 6 | `mailo` | Mãi Lộ Tiền | Thu Phí Qua Đường | A foe passing your Landmark pays 10% of its rent |
| 7 | `thienhang` | Thiên Hàng Hoành Tài | Lộc Trời | +50% on money received from Cơ Hội cards (once per lap), +10% of the salary each time you pass Start |
| 8 | `hoathach` | Hóa Thạch Thành Kim | Hóa Vàng | The bank pays 5% of starting cash, once per match |
| 9 | `sucdia` | Súc Địa Thành Thốn | Đi Đường Tắt | Instead of rolling, move 1–4 squares |
| 10 | `thoikhong` | Thời Không Nghịch Chuyển | Đổi Vận | Reroll both dice once per lap |
| 11 | `thienco` | Thiên Cơ Toán Tận | Thần Xúc Xắc | Change the dice total by 1 |
| 12 | `dihinh` | Di Hình Hoán Ảnh | Hoán Đổi | Swap squares with a foe instead of rolling |
| 13 | `phongtoa` | Phong Tỏa Kinh Mạch | Phong Tỏa Đầu Tư | A foe cannot buy, build, upgrade or take over during their next turn |
| 14 | `dieuthu` | Diệu Thủ Không Không | Trộm Thẻ | Take one card from a foe |
| 15 | `tauhoa` | Tẩu Hỏa Nhập Ma | Tăng Giá Thuê | The next rent a foe pays is ×1.2 |
| 16 | `tietlo` | Tiệt Lộ Đoạt Lương | Chặn Lương | A foe's next salary is halved and half goes to you |
| 17 | `diavong` | Địa Võng Phược Tiên | Thiên La Địa Võng | Trap on your property: a passing foe may be stopped there (35%) |
| 18 | `dinhthan` | Định Thân Pháp | Đóng Băng | HIDDEN (2026-12-24, `HIDDEN_SKILLS`): not in the picker / rules hub / random draws. A foe cannot roll or move on their next turn |
| 19 | `phongan` | Phong Ấn Thần Thông | Khóa Kỹ Năng | A foe's skills are sealed until they pass Start (or 4 rounds) |
| 20 | `cankhon` | Càn Khôn Kính | Phản Đòn | The next single-target attack on you is turned back on the attacker |
| 21 | `cuucung` | Cửu Cung Trận | Sốt Đất | Heat up one of your properties: the next foe who stops there pays +50% rent (discounts and tickets work at half strength); ends when a foe stops there or when you use it again |
| 22 | `tamlinh` | Tâm Linh Tương Thông | Chia Lộc | Team: the bank pays your teammate 5% of the rent you receive |
| 23 | `songlong` | Song Long Hợp Bích | Khiên Đồng Đội | Team: both members get one shield |
| 24 | `dongsinh` | Đồng Sinh Cộng Tử | Viện Trợ Đồng Đội | Team: automatically pays part of your teammate's shortfall |
| 25 | `tamhuu` | Tâm Hữu Linh Tê | Hội Quân | Team: jump to your teammate's square instead of rolling |
| 26 | `hoanno` | Hoãn Nợ Chi Thuật | Hoãn Nợ | Active: defers all your debts for 2 of your turns (a rent / tax is paid later, loan and mortgage interest pauses); in the debt step or with a loan / mortgage (1 charge, recharges) |
| 27 | `dieukhien` | Điều Khiển Thân Pháp | Điều Khiển | Active, group 5: the target cannot throw the dice by power (holding the ĐỔ button) on his next throwing turn, the server throws a plain random pair for him (all throws of that turn, doubles included); his skills still work after the throw (1 charge, recharges 10 / 5 rounds) |
