# Skill and ability report: b2-on-tycoon-hex-team4-builtin

- Board `tycoon-hex`, base seed 24122602, players 4, round limit 25, Team Mode, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 4000 games (4000 finished); 28370 games replayed with one skill off (all per game); engine 14c1bf8d6b9a3bdc, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 82 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-lift-high`: dinhthan (Đóng Băng): paired lift +5.2 pp (623 wins with, 561 without, 1191 paired games), CI [+0.8 pp, +9.6 pp] excludes 0
- **warn** `skill-lift-high`: kimdan (Hoàn Tiền): paired lift +2.4 pp (571 wins with, 544 without, 1115 paired games), CI [+0.3 pp, +4.5 pp] excludes 0
- **warn** `skill-win-high`: mailo (Thu Phí Qua Đường): seats that picked it win 55.7% (733/1317), CI [52.1%, 59.1%] excludes the fair share 50.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +6.3 pp (655 wins with, 581 without, 1171 paired games), CI [+4.1 pp, +8.5 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 44.9% (589/1311), CI [41.4%, 48.5%] excludes the fair share 50.0% (not a causal effect: see the lift)
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 58.2% (730/1254), CI [54.6%, 61.7%] excludes the fair share 50.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +8.4 pp (649 wins with, 555 without, 1120 paired games), CI [+4.4 pp, +12.3 pp] excludes 0
- **warn** `ability-win-high`: banker wins 66.9% (322/481), CI [61.2%, 72.2%] excludes the fair share 50.0%
- **warn** `ability-win-high`: phoenix wins 63.3% (300/474), CI [57.4%, 68.8%] excludes the fair share 50.0%
- **warn** `ability-win-high`: avenger wins 58.5% (285/487), CI [52.7%, 64.1%] excludes the fair share 50.0%
- **warn** `ability-win-high`: wizard wins 58.1% (302/520), CI [52.4%, 63.5%] excludes the fair share 50.0%
- **warn** `ability-win-low`: police wins 44.3% (238/537), CI [38.9%, 49.9%] excludes the fair share 50.0%
- **warn** `ability-win-low`: diva wins 42.7% (218/510), CI [37.2%, 48.4%] excludes the fair share 50.0%
- **info** `combo-char-skill-high`: char-skill banker + thoikhong: 81.8% (36/44), CI [51.1%, 95.1%] at the corrected z 4.07 excludes the fair share 50.0%; one of 1069 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 1305 | 1305 | 647 | 49.6% | [46.9%, 52.3%] | 50.0% | -0.4 pp |  |
| cankhon (Phản Đòn) | yes | 1240 | 1240 | 614 | 49.5% | [46.7%, 52.3%] | 50.0% | -0.5 pp |  |
| cuucung (Miễn Trả Giá) | yes | 1293 | 1293 | 602 | 46.6% | [43.9%, 49.3%] | 50.0% | -3.4 pp |  |
| diavong (Thiên La Địa Võng) | yes | 1263 | 1263 | 615 | 48.7% | [45.9%, 51.4%] | 50.0% | -1.3 pp |  |
| dieuthu (Trộm Thẻ) | yes | 1309 | 1309 | 681 | 52.0% | [49.3%, 54.7%] | 50.0% | +2.0 pp |  |
| dihinh (Hoán Đổi) | yes | 1286 | 1286 | 627 | 48.8% | [46.0%, 51.5%] | 50.0% | -1.2 pp |  |
| dinhthan (Đóng Băng) | yes | 1333 | 1333 | 704 | 52.8% | [50.1%, 55.5%] | 50.0% | +2.8 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | yes | 1299 | 1299 | 619 | 47.7% | [44.9%, 50.4%] | 50.0% | -2.3 pp |  |
| hoancot (Bán Đúng Giá) | yes | 1243 | 1243 | 602 | 48.4% | [45.7%, 51.2%] | 50.0% | -1.6 pp |  |
| hoathach (Hóa Vàng) | yes | 1282 | 1282 | 645 | 50.3% | [47.6%, 53.0%] | 50.0% | +0.3 pp |  |
| kimdan (Hoàn Tiền) | yes | 1267 | 1267 | 647 | 51.1% | [48.3%, 53.8%] | 50.0% | +1.1 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 1317 | 1317 | 733 | 55.7% | [53.0%, 58.3%] | 50.0% | +5.7 pp | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 1307 | 1307 | 631 | 48.3% | [45.6%, 51.0%] | 50.0% | -1.7 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 1246 | 1246 | 584 | 46.9% | [44.1%, 49.6%] | 50.0% | -3.1 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 1294 | 1294 | 648 | 50.1% | [47.4%, 52.8%] | 50.0% | +0.1 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 1243 | 1243 | 641 | 51.6% | [48.8%, 54.3%] | 50.0% | +1.6 pp |  |
| songlong (Khiên Đồng Đội) | yes | 1280 | 1280 | 663 | 51.8% | [49.1%, 54.5%] | 50.0% | +1.8 pp |  |
| sucdia (Đi Đường Tắt) | yes | 1311 | 1311 | 589 | 44.9% | [42.3%, 47.6%] | 50.0% | -5.1 pp | LOW |
| tamhuu (Hội Quân) | yes | 1276 | 1276 | 652 | 51.1% | [48.4%, 53.8%] | 50.0% | +1.1 pp |  |
| tamlinh (Chia Lộc) | yes | 1195 | 1195 | 594 | 49.7% | [46.9%, 52.5%] | 50.0% | -0.3 pp |  |
| tauhoa (Tăng Giá Thuê) | yes | 1306 | 1306 | 635 | 48.6% | [45.9%, 51.3%] | 50.0% | -1.4 pp |  |
| thienco (Thần Xúc Xắc) | yes | 1271 | 1271 | 637 | 50.1% | [47.4%, 52.9%] | 50.0% | +0.1 pp |  |
| thienhang (Lộc Trời) | yes | 1280 | 1280 | 628 | 49.1% | [46.3%, 51.8%] | 50.0% | -0.9 pp |  |
| thoikhong (Đổi Vận) | yes | 1254 | 1254 | 730 | 58.2% | [55.5%, 60.9%] | 50.0% | +8.2 pp | HIGH |
| tietlo (Chặn Lương) | yes | 1300 | 1300 | 632 | 48.6% | [45.9%, 51.3%] | 50.0% | -1.4 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1305 | 809 | 32 | 0 | 0 | 0.62 | 0.02 | 62.0% | 0.0 | 134.7 |
| cankhon (Phản Đòn) | 1240 | 764 | 292 | 0 | 0 | 0.62 | 0.24 | 61.6% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 1293 | 1293 | 11 | 0 | 0 | 1.00 | 0.01 | 100.0% | 0.0 | 322.7 |
| diavong (Thiên La Địa Võng) | 1263 | 1263 | 424 | 0 | 0 | 1.00 | 0.34 | 100.0% | 0.0 | 5.0 |
| dieuthu (Trộm Thẻ) | 1309 | 1295 | 0 | 198 | 0 | 0.99 | 0.00 | 98.9% | 0.8 | - |
| dihinh (Hoán Đổi) | 1286 | 313 | 0 | 50 | 0 | 0.24 | 0.00 | 24.3% | 0.0 | - |
| dinhthan (Đóng Băng) | 1333 | 1277 | 1186 | 137 | 0 | 0.96 | 0.89 | 95.8% | 0.0 | 0.0 |
| dongsinh (Viện Trợ Đồng Đội) | 1299 | 0 | 563 | 0 | 0 | 0.00 | 0.43 | 43.3% | - | 229.2 |
| hoancot (Bán Đúng Giá) | 1243 | 0 | 573 | 0 | 0 | 0.00 | 0.46 | 46.1% | - | 38.5 |
| hoathach (Hóa Vàng) | 1282 | 1016 | 0 | 0 | 0 | 0.79 | 0.00 | 79.3% | 150.0 | - |
| kimdan (Hoàn Tiền) | 1267 | 0 | 2456 | 0 | 0 | 0.00 | 1.94 | 98.7% | - | 183.8 |
| mailo (Thu Phí Qua Đường) | 1317 | 0 | 8206 | 0 | 0 | 0.00 | 6.23 | 84.3% | - | 120.9 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1307 | 712 | 0 | 0 | 0 | 0.54 | 0.00 | 44.1% | 1.8 | - |
| nhatban (Sưu Tầm Sinh Lời) | 1246 | 0 | 288 | 0 | 0 | 0.00 | 0.23 | 21.7% | - | 125.6 |
| phongan (Khóa Kỹ Năng) | 1294 | 1214 | 0 | 116 | 0 | 0.94 | 0.00 | 93.8% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 1243 | 1243 | 838 | 131 | 2 | 1.00 | 0.67 | 100.0% | 0.0 | 0.0 |
| songlong (Khiên Đồng Đội) | 1280 | 777 | 748 | 0 | 0 | 0.61 | 0.58 | 61.1% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 1311 | 1311 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.2 | - |
| tamhuu (Hội Quân) | 1276 | 185 | 0 | 0 | 0 | 0.14 | 0.00 | 14.5% | 19.6 | - |
| tamlinh (Chia Lộc) | 1195 | 0 | 6344 | 0 | 0 | 0.00 | 5.31 | 97.5% | - | 33.3 |
| tauhoa (Tăng Giá Thuê) | 1306 | 1306 | 1137 | 156 | 0 | 1.00 | 0.87 | 100.0% | 0.0 | 94.1 |
| thienco (Thần Xúc Xắc) | 1271 | 1271 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 0.5 | - |
| thienhang (Lộc Trời) | 1280 | 0 | 377 | 0 | 0 | 0.00 | 0.29 | 27.6% | - | 275.5 |
| thoikhong (Đổi Vận) | 1254 | 2434 | 0 | 0 | 0 | 1.94 | 0.00 | 84.7% | 0.0 | - |
| tietlo (Chặn Lương) | 1300 | 1300 | 1151 | 242 | 2 | 1.00 | 0.89 | 100.0% | 0.0 | 162.8 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1156 | 576 | 569 | 104 | 97 | 49.8% | 49.2% | +0.6 pp | [-1.8 pp, +3.0 pp] | 0.672 | 35% |  |
| cankhon (Phản Đòn) | 1101 | 542 | 547 | 28 | 33 | 49.2% | 49.7% | -0.5 pp | [-1.8 pp, +0.9 pp] | 0.609 | 35% |  |
| cuucung (Miễn Trả Giá) | 1143 | 529 | 529 | 6 | 6 | 46.3% | 46.3% | +0.0 pp | [-0.6 pp, +0.6 pp] | 1.000 | 0% |  |
| diavong (Thiên La Địa Võng) | 1122 | 541 | 538 | 76 | 73 | 48.2% | 48.0% | +0.3 pp | [-1.9 pp, +2.4 pp] | 0.870 | 0% |  |
| dieuthu (Trộm Thẻ) | 1145 | 603 | 572 | 118 | 87 | 52.7% | 50.0% | +2.7 pp | [+0.3 pp, +5.1 pp] | 0.036 | 1% |  |
| dihinh (Hoán Đổi) | 1134 | 553 | 565 | 40 | 52 | 48.8% | 49.8% | -1.1 pp | [-2.7 pp, +0.6 pp] | 0.251 | 58% |  |
| dinhthan (Đóng Băng) | 1191 | 623 | 561 | 244 | 182 | 52.3% | 47.1% | +5.2 pp | [+1.8 pp, +8.6 pp] | 0.003 | 3% | HIGH |
| dongsinh (Viện Trợ Đồng Đội) | 1163 | 551 | 564 | 9 | 22 | 47.4% | 48.5% | -1.1 pp | [-2.1 pp, -0.2 pp] | 0.029 | 57% |  |
| hoancot (Bán Đúng Giá) | 1114 | 537 | 535 | 2 | 0 | 48.2% | 48.0% | +0.2 pp | [-0.1 pp, +0.4 pp] | 0.500 | 54% |  |
| hoathach (Hóa Vàng) | 1131 | 570 | 562 | 33 | 25 | 50.4% | 49.7% | +0.7 pp | [-0.6 pp, +2.0 pp] | 0.358 | 19% |  |
| kimdan (Hoàn Tiền) | 1115 | 571 | 544 | 56 | 29 | 51.2% | 48.8% | +2.4 pp | [+0.8 pp, +4.0 pp] | 0.005 | 1% | HIGH |
| mailo (Thu Phí Qua Đường) | 1171 | 655 | 581 | 91 | 17 | 55.9% | 49.6% | +6.3 pp | [+4.6 pp, +8.0 pp] | 0.000 | 16% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1145 | 543 | 530 | 89 | 76 | 47.4% | 46.3% | +1.1 pp | [-1.1 pp, +3.3 pp] | 0.350 | 56% |  |
| nhatban (Sưu Tầm Sinh Lời) | 1107 | 527 | 527 | 1 | 1 | 47.6% | 47.6% | +0.0 pp | [-0.3 pp, +0.3 pp] | 1.000 | 78% |  |
| phongan (Khóa Kỹ Năng) | 1163 | 583 | 573 | 61 | 51 | 50.1% | 49.3% | +0.9 pp | [-0.9 pp, +2.6 pp] | 0.395 | 4% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1113 | 571 | 558 | 115 | 102 | 51.3% | 50.1% | +1.2 pp | [-1.4 pp, +3.8 pp] | 0.415 | 0% |  |
| songlong (Khiên Đồng Đội) | 1119 | 578 | 564 | 56 | 42 | 51.7% | 50.4% | +1.3 pp | [-0.5 pp, +3.0 pp] | 0.189 | 37% |  |
| sucdia (Đi Đường Tắt) | 1161 | 520 | 557 | 212 | 249 | 44.8% | 48.0% | -3.2 pp | [-6.8 pp, +0.4 pp] | 0.093 | 0% |  |
| tamhuu (Hội Quân) | 1126 | 572 | 572 | 27 | 27 | 50.8% | 50.8% | +0.0 pp | [-1.3 pp, +1.3 pp] | 1.000 | 79% |  |
| tamlinh (Chia Lộc) | 1074 | 534 | 528 | 18 | 12 | 49.7% | 49.2% | +0.6 pp | [-0.4 pp, +1.6 pp] | 0.362 | 2% |  |
| tauhoa (Tăng Giá Thuê) | 1153 | 557 | 545 | 38 | 26 | 48.3% | 47.3% | +1.0 pp | [-0.3 pp, +2.4 pp] | 0.169 | 0% |  |
| thienco (Thần Xúc Xắc) | 1113 | 559 | 560 | 218 | 219 | 50.2% | 50.3% | -0.1 pp | [-3.8 pp, +3.6 pp] | 1.000 | 0% |  |
| thienhang (Lộc Trời) | 1149 | 566 | 561 | 8 | 3 | 49.3% | 48.8% | +0.4 pp | [-0.1 pp, +1.0 pp] | 0.227 | 72% |  |
| thoikhong (Đổi Vận) | 1120 | 649 | 555 | 201 | 107 | 57.9% | 49.6% | +8.4 pp | [+5.4 pp, +11.4 pp] | 0.000 | 14% | HIGH |
| tietlo (Chặn Lương) | 1141 | 546 | 537 | 58 | 49 | 47.9% | 47.1% | +0.8 pp | [-1.0 pp, +2.6 pp] | 0.439 | 0% |  |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 481 | 322 | 66.9% | [62.6%, 71.0%] | 50.0% | +16.9 pp | HIGH | 11119 | 23.12 | 100.0% |
| phoenix (Phượng Hoàng) | 474 | 300 | 63.3% | [58.9%, 67.5%] | 50.0% | +13.3 pp | HIGH | 2155 | 4.55 | 94.1% |
| avenger (Kẻ Báo Thù) | 487 | 285 | 58.5% | [54.1%, 62.8%] | 50.0% | +8.5 pp | HIGH | 2917 | 5.99 | 94.5% |
| wizard (Pháp Sư) | 520 | 302 | 58.1% | [53.8%, 62.2%] | 50.0% | +8.1 pp | HIGH | 4577 | 8.80 | 100.0% |
| robin (Hiệp Đạo) | 508 | 283 | 55.7% | [51.4%, 60.0%] | 50.0% | +5.7 pp |  | 1333 | 2.62 | 89.0% |
| fairy (Cô Tiên) | 492 | 274 | 55.7% | [51.3%, 60.0%] | 50.0% | +5.7 pp |  | none (always-on modifier) | - | - |
| chef (Vua Bếp) | 550 | 280 | 50.9% | [46.7%, 55.1%] | 50.0% | +0.9 pp |  | none (always-on modifier) | - | - |
| dancer (Vũ Công) | 471 | 239 | 50.7% | [46.2%, 55.2%] | 50.0% | +0.7 pp |  | 471 | 1.00 | 100.0% |
| architect (Kiến Trúc Sư) | 495 | 251 | 50.7% | [46.3%, 55.1%] | 50.0% | +0.7 pp |  | 347 | 0.70 | 45.5% |
| landlord (Chủ Đất) | 511 | 259 | 50.7% | [46.4%, 55.0%] | 50.0% | +0.7 pp |  | 713 | 1.40 | 73.2% |
| robber (Kẻ Cướp) | 467 | 236 | 50.5% | [46.0%, 55.0%] | 50.0% | +0.5 pp |  | 526 | 1.13 | 63.4% |
| racer (Tay Đua) | 481 | 243 | 50.5% | [46.1%, 55.0%] | 50.0% | +0.5 pp |  | 3353 | 6.97 | 100.0% |
| tourist (Du Khách) | 488 | 245 | 50.2% | [45.8%, 54.6%] | 50.0% | +0.2 pp |  | none (always-on modifier) | - | - |
| boss (Ông Trùm) | 497 | 248 | 49.9% | [45.5%, 54.3%] | 50.0% | -0.1 pp |  | none (always-on modifier) | - | - |
| hacker (Hacker) | 522 | 259 | 49.6% | [45.3%, 53.9%] | 50.0% | -0.4 pp |  | 282 | 0.54 | 41.2% |
| charmer (Lãng Tử) | 493 | 241 | 48.9% | [44.5%, 53.3%] | 50.0% | -1.1 pp |  | 450 | 0.91 | 61.1% |
| mc (Siêu MC) | 508 | 248 | 48.8% | [44.5%, 53.2%] | 50.0% | -1.2 pp |  | none (always-on modifier) | - | - |
| lawyer (Luật Sư) | 483 | 232 | 48.0% | [43.6%, 52.5%] | 50.0% | -2.0 pp |  | 43 | 0.09 | 7.9% |
| partier (Dân Chơi) | 508 | 244 | 48.0% | [43.7%, 52.4%] | 50.0% | -2.0 pp |  | none (no step of its own) | - | - |
| rich (Phú Bà) | 520 | 249 | 47.9% | [43.6%, 52.2%] | 50.0% | -2.1 pp |  | none (always-on modifier) | - | - |
| pilot (Phi Công) | 487 | 229 | 47.0% | [42.6%, 51.5%] | 50.0% | -3.0 pp |  | 1061 | 2.18 | 99.8% |
| investor (Nhà Đầu Tư) | 543 | 255 | 47.0% | [42.8%, 51.2%] | 50.0% | -3.0 pp |  | 65 | 0.12 | 11.2% |
| collector (Nhà Sưu Tầm) | 480 | 224 | 46.7% | [42.2%, 51.1%] | 50.0% | -3.3 pp |  | 900 | 1.88 | 75.6% |
| spy (Gián Điệp) | 490 | 227 | 46.3% | [42.0%, 50.8%] | 50.0% | -3.7 pp |  | 1869 | 3.81 | 98.2% |
| monkey (Ngộ Không) | 452 | 209 | 46.2% | [41.7%, 50.8%] | 50.0% | -3.8 pp |  | 4658 | 10.31 | 100.0% |
| insurer (Người Bảo Hiểm) | 547 | 251 | 45.9% | [41.8%, 50.1%] | 50.0% | -4.1 pp |  | 2638 | 4.82 | 100.0% |
| gambler (Thần Bài) | 510 | 234 | 45.9% | [41.6%, 50.2%] | 50.0% | -4.1 pp |  | 314 | 0.62 | 44.3% |
| journalist (Nhà Báo) | 511 | 233 | 45.6% | [41.3%, 49.9%] | 50.0% | -4.4 pp |  | 1124 | 2.20 | 89.2% |
| detective (Thám Tử) | 471 | 214 | 45.4% | [41.0%, 50.0%] | 50.0% | -4.6 pp |  | 292 | 0.62 | 48.8% |
| cashier (Thu Ngân) | 506 | 228 | 45.1% | [40.8%, 49.4%] | 50.0% | -4.9 pp |  | 595 | 1.18 | 70.2% |
| police (Cảnh Sát) | 537 | 238 | 44.3% | [40.2%, 48.5%] | 50.0% | -5.7 pp | LOW | 970 | 1.81 | 84.4% |
| diva (Nàng Thơ) | 510 | 218 | 42.7% | [38.5%, 47.1%] | 50.0% | -7.3 pp | LOW | none (always-on modifier) | - | - |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 347 | 0.70 | 45.5% | 302440 | 871.6 |
| avenger | destroy | - | 1460 | 3.00 | 94.5% | 0 | 0.0 |
| avenger | revenge | money | 1457 | 2.99 | 94.5% | 623400 | 427.9 |
| banker | interest | money | 11119 | 23.12 | 100.0% | 2903290 | 261.1 |
| cashier | tax-cut | money | 595 | 1.18 | 70.2% | 235800 | 396.3 |
| charmer | free-rent | money | 450 | 0.91 | 61.1% | 324090 | 720.2 |
| collector | collect | money | 900 | 1.88 | 75.6% | 196875 | 218.8 |
| dancer | reverse | - | 471 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 292 | 0.62 | 48.8% | 0 | 0.0 |
| gambler | rent-x2 | - | 314 | 0.62 | 44.3% | 0 | 0.0 |
| hacker | hack | - | 282 | 0.54 | 41.2% | 0 | 0.0 |
| insurer | premium | money | 2563 | 4.69 | 100.0% | 250590 | 97.8 |
| insurer | rescue | money | 75 | 0.14 | 13.7% | 155435 | 2072.5 |
| investor | free-level | - | 65 | 0.12 | 11.2% | 0 | 0.0 |
| journalist | news | money | 1009 | 1.97 | 89.0% | 100900 | 100.0 |
| journalist | scoop | money | 115 | 0.23 | 20.2% | 34500 | 300.0 |
| landlord | home-pay | money | 713 | 1.40 | 73.2% | 458420 | 642.9 |
| lawyer | fine | money | 43 | 0.09 | 7.9% | 12900 | 300.0 |
| monkey | double-pay | money | 4658 | 10.31 | 100.0% | 232900 | 50.0 |
| phoenix | burning | - | 2155 | 4.55 | 94.1% | 0 | 0.0 |
| pilot | fly-ticket | - | 1061 | 2.18 | 99.8% | 0 | 0.0 |
| police | arrest | - | 970 | 1.81 | 84.4% | 0 | 0.0 |
| racer | boost | squares | 3353 | 6.97 | 100.0% | 23337 | 7.0 |
| robber | rob | money | 526 | 1.13 | 63.4% | 224850 | 427.5 |
| robin | rob | money | 1333 | 2.62 | 89.0% | 503140 | 377.4 |
| spy | spy-draw | - | 1869 | 3.81 | 98.2% | 0 | 0.0 |
| wizard | plague | - | 4577 | 8.80 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

300 combinations seen, 300 with at least 5 finished games, 300 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 76, median 53; 0 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan + diavong | 76 | 33 | 43.4% | [32.9%, 54.6%] | 50.0% | -6.6 pp | [23.6%, 65.6%] |  |
| dinhthan + mailo | 76 | 45 | 59.2% | [48.0%, 69.6%] | 50.0% | +9.2 pp | [36.7%, 78.4%] |  |
| sucdia + tauhoa | 75 | 36 | 48.0% | [37.1%, 59.1%] | 50.0% | -2.0 pp | [27.1%, 69.6%] |  |
| dongsinh + phongan | 70 | 29 | 41.4% | [30.6%, 53.1%] | 50.0% | -8.6 pp | [21.5%, 64.7%] |  |
| dieuthu + tauhoa | 68 | 33 | 48.5% | [37.1%, 60.2%] | 50.0% | -1.5 pp | [26.7%, 70.9%] |  |
| hoathach + tauhoa | 68 | 42 | 61.8% | [49.9%, 72.4%] | 50.0% | +11.8 pp | [37.8%, 81.1%] |  |
| dieuthu + dihinh | 67 | 31 | 46.3% | [34.9%, 58.1%] | 50.0% | -3.7 pp | [24.8%, 69.2%] |  |
| mailo + phongan | 67 | 34 | 50.7% | [39.1%, 62.3%] | 50.0% | +0.7 pp | [28.3%, 72.9%] |  |
| nguctrung + phongan | 67 | 42 | 62.7% | [50.7%, 73.3%] | 50.0% | +12.7 pp | [38.5%, 81.9%] |  |
| songlong + tamhuu | 67 | 46 | 68.7% | [56.8%, 78.5%] | 50.0% | +18.7 pp | [44.0%, 85.9%] |  |
| bequan + dinhthan | 66 | 36 | 54.5% | [42.6%, 66.0%] | 50.0% | +4.5 pp | [31.3%, 76.0%] |  |
| bequan + thienhang | 66 | 36 | 54.5% | [42.6%, 66.0%] | 50.0% | +4.5 pp | [31.3%, 76.0%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

800 combinations seen, 800 with at least 5 finished games, 769 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 60, median 40; 1 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| police + dinhthan | 60 | 28 | 46.7% | [34.6%, 59.1%] | 50.0% | -3.3 pp | [24.2%, 70.6%] |  |
| boss + nhatban | 58 | 24 | 41.4% | [29.6%, 54.2%] | 50.0% | -8.6 pp | [20.0%, 66.6%] |  |
| fairy + phongan | 58 | 33 | 56.9% | [44.1%, 68.8%] | 50.0% | +6.9 pp | [32.0%, 78.8%] |  |
| insurer + bequan | 57 | 23 | 40.4% | [28.6%, 53.3%] | 50.0% | -9.6 pp | [19.1%, 65.9%] |  |
| gambler + dieuthu | 56 | 23 | 41.1% | [29.2%, 54.1%] | 50.0% | -8.9 pp | [19.5%, 66.7%] |  |
| police + cuucung | 56 | 27 | 48.2% | [35.7%, 61.0%] | 50.0% | -1.8 pp | [24.7%, 72.5%] |  |
| hacker + sucdia | 55 | 29 | 52.7% | [39.8%, 65.3%] | 50.0% | +2.7 pp | [28.1%, 76.1%] |  |
| robin + dinhthan | 55 | 30 | 54.5% | [41.5%, 67.0%] | 50.0% | +4.5 pp | [29.5%, 77.5%] |  |
| charmer + nguctrung | 54 | 27 | 50.0% | [37.1%, 62.9%] | 50.0% | +0.0 pp | [25.8%, 74.2%] |  |
| journalist + nguctrung | 54 | 25 | 46.3% | [33.7%, 59.4%] | 50.0% | -3.7 pp | [23.0%, 71.3%] |  |
| rich + cuucung | 54 | 26 | 48.1% | [35.4%, 61.1%] | 50.0% | -1.9 pp | [24.4%, 72.8%] |  |
| tourist + thoikhong | 54 | 36 | 66.7% | [53.4%, 77.8%] | 50.0% | +16.7 pp | [39.6%, 85.9%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

7798 combinations seen, 257 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 8, median 2; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| chef + hoancot + mailo | 8 | 6 | 75.0% | [40.9%, 92.9%] | 50.0% | +25.0 pp | - |  |
| architect + hoathach + tauhoa | 7 | 6 | 85.7% | [48.7%, 97.4%] | 50.0% | +35.7 pp | - |  |
| chef + cuucung + hoathach | 7 | 4 | 57.1% | [25.0%, 84.2%] | 50.0% | +7.1 pp | - |  |
| chef + dinhthan + nguctrung | 7 | 4 | 57.1% | [25.0%, 84.2%] | 50.0% | +7.1 pp | - |  |
| fairy + cuucung + phongan | 7 | 3 | 42.9% | [15.8%, 75.0%] | 50.0% | -7.1 pp | - |  |
| fairy + diavong + songlong | 7 | 6 | 85.7% | [48.7%, 97.4%] | 50.0% | +35.7 pp | - |  |
| fairy + hoathach + phongan | 7 | 4 | 57.1% | [25.0%, 84.2%] | 50.0% | +7.1 pp | - |  |
| gambler + dieuthu + sucdia | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |
| hacker + cuucung + tietlo | 7 | 1 | 14.3% | [2.6%, 51.3%] | 50.0% | -35.7 pp | - |  |
| investor + songlong + tamhuu | 7 | 5 | 71.4% | [35.9%, 91.8%] | 50.0% | +21.4 pp | - |  |
| mc + mailo + thienco | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |
| pilot + sucdia + tauhoa | 7 | 3 | 42.9% | [15.8%, 75.0%] | 50.0% | -7.1 pp | - |  |

Top 12 by games; the CSV file has every listed row.
