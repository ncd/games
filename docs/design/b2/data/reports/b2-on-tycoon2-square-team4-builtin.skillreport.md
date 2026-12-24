# Skill and ability report: b2-on-tycoon2-square-team4-builtin

- Board `tycoon2:square`, base seed 24122602, players 4, round limit 25, Team Mode, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 4000 games (4000 finished); 28370 games replayed with one skill off (all per game); engine 6576dea3c2873600, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 82 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-lift-high`: diavong (Thiên La Địa Võng): paired lift +2.7 pp (553 wins with, 523 without, 1122 paired games), CI [+0.1 pp, +5.3 pp] excludes 0
- **warn** `skill-lift-high`: dinhthan (Đóng Băng): paired lift +4.6 pp (623 wins with, 568 without, 1191 paired games), CI [+0.1 pp, +9.1 pp] excludes 0
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +5.1 pp (609 wins with, 549 without, 1171 paired games), CI [+2.9 pp, +7.3 pp] excludes 0
- **warn** `skill-lift-high`: nguctrung (Vượt Ngục Bỏ Trốn): paired lift +4.1 pp (573 wins with, 526 without, 1145 paired games), CI [+1.5 pp, +6.7 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 45.5% (597/1311), CI [42.0%, 49.1%] excludes the fair share 50.0% (not a causal effect: see the lift)
- **warn** `skill-lift-low`: sucdia (Đi Đường Tắt): paired lift -6.2 pp (525 wins with, 597 without, 1161 paired games), CI [-11.1 pp, -1.2 pp] excludes 0
- **warn** `skill-lift-high`: tamhuu (Hội Quân): paired lift +2.0 pp (537 wins with, 515 without, 1126 paired games), CI [+0.1 pp, +3.8 pp] excludes 0
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 59.6% (747/1254), CI [56.0%, 63.1%] excludes the fair share 50.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +11.9 pp (668 wins with, 535 without, 1120 paired games), CI [+7.6 pp, +16.0 pp] excludes 0
- **warn** `ability-win-high`: wizard wins 67.3% (350/520), CI [61.8%, 72.4%] excludes the fair share 50.0%
- **warn** `ability-win-high`: phoenix wins 61.0% (289/474), CI [55.1%, 66.6%] excludes the fair share 50.0%
- **warn** `ability-win-high`: avenger wins 59.5% (290/487), CI [53.7%, 65.1%] excludes the fair share 50.0%
- **warn** `ability-win-high`: banker wins 57.0% (274/481), CI [51.1%, 62.6%] excludes the fair share 50.0%
- **warn** `ability-win-low`: police wins 43.6% (234/537), CI [38.2%, 49.1%] excludes the fair share 50.0%
- **warn** `ability-win-low`: cashier wins 43.3% (219/506), CI [37.7%, 49.0%] excludes the fair share 50.0%
- **warn** `ability-win-low`: spy wins 43.1% (211/490), CI [37.4%, 48.9%] excludes the fair share 50.0%
- **info** `combo-char-skill-high`: char-skill wizard + thienco: 81.6% (40/49), CI [52.6%, 94.7%] at the corrected z 4.07 excludes the fair share 50.0%; one of 1069 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill phoenix + phongtoa: 83.7% (36/43), CI [52.7%, 96.0%] at the corrected z 4.07 excludes the fair share 50.0%; one of 1069 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 1305 | 1305 | 626 | 48.0% | [45.3%, 50.7%] | 50.0% | -2.0 pp |  |
| cankhon (Phản Đòn) | yes | 1240 | 1240 | 626 | 50.5% | [47.7%, 53.3%] | 50.0% | +0.5 pp |  |
| cuucung (Miễn Trả Giá) | yes | 1293 | 1293 | 612 | 47.3% | [44.6%, 50.1%] | 50.0% | -2.7 pp |  |
| diavong (Thiên La Địa Võng) | yes | 1263 | 1263 | 622 | 49.2% | [46.5%, 52.0%] | 50.0% | -0.8 pp |  |
| dieuthu (Trộm Thẻ) | yes | 1309 | 1309 | 674 | 51.5% | [48.8%, 54.2%] | 50.0% | +1.5 pp |  |
| dihinh (Hoán Đổi) | yes | 1286 | 1286 | 643 | 50.0% | [47.3%, 52.7%] | 50.0% | +0.0 pp |  |
| dinhthan (Đóng Băng) | yes | 1333 | 1333 | 699 | 52.4% | [49.8%, 55.1%] | 50.0% | +2.4 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | yes | 1299 | 1299 | 637 | 49.0% | [46.3%, 51.8%] | 50.0% | -1.0 pp |  |
| hoancot (Bán Đúng Giá) | yes | 1243 | 1243 | 593 | 47.7% | [44.9%, 50.5%] | 50.0% | -2.3 pp |  |
| hoathach (Hóa Vàng) | yes | 1282 | 1282 | 639 | 49.8% | [47.1%, 52.6%] | 50.0% | -0.2 pp |  |
| kimdan (Hoàn Tiền) | yes | 1267 | 1267 | 648 | 51.1% | [48.4%, 53.9%] | 50.0% | +1.1 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 1317 | 1317 | 685 | 52.0% | [49.3%, 54.7%] | 50.0% | +2.0 pp |  |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 1307 | 1307 | 660 | 50.5% | [47.8%, 53.2%] | 50.0% | +0.5 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 1246 | 1246 | 584 | 46.9% | [44.1%, 49.6%] | 50.0% | -3.1 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 1294 | 1294 | 626 | 48.4% | [45.7%, 51.1%] | 50.0% | -1.6 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 1243 | 1243 | 659 | 53.0% | [50.2%, 55.8%] | 50.0% | +3.0 pp |  |
| songlong (Khiên Đồng Đội) | yes | 1280 | 1280 | 650 | 50.8% | [48.0%, 53.5%] | 50.0% | +0.8 pp |  |
| sucdia (Đi Đường Tắt) | yes | 1311 | 1311 | 597 | 45.5% | [42.9%, 48.2%] | 50.0% | -4.5 pp | LOW |
| tamhuu (Hội Quân) | yes | 1276 | 1276 | 603 | 47.3% | [44.5%, 50.0%] | 50.0% | -2.7 pp |  |
| tamlinh (Chia Lộc) | yes | 1195 | 1195 | 585 | 49.0% | [46.1%, 51.8%] | 50.0% | -1.0 pp |  |
| tauhoa (Tăng Giá Thuê) | yes | 1306 | 1306 | 637 | 48.8% | [46.1%, 51.5%] | 50.0% | -1.2 pp |  |
| thienco (Thần Xúc Xắc) | yes | 1271 | 1271 | 672 | 52.9% | [50.1%, 55.6%] | 50.0% | +2.9 pp |  |
| thienhang (Lộc Trời) | yes | 1280 | 1280 | 616 | 48.1% | [45.4%, 50.9%] | 50.0% | -1.9 pp |  |
| thoikhong (Đổi Vận) | yes | 1254 | 1254 | 747 | 59.6% | [56.8%, 62.3%] | 50.0% | +9.6 pp | HIGH |
| tietlo (Chặn Lương) | yes | 1300 | 1300 | 660 | 50.8% | [48.1%, 53.5%] | 50.0% | +0.8 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1305 | 888 | 26 | 0 | 0 | 0.68 | 0.02 | 68.0% | 0.0 | 122.1 |
| cankhon (Phản Đòn) | 1240 | 754 | 296 | 0 | 0 | 0.61 | 0.24 | 60.8% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 1293 | 1293 | 13 | 0 | 0 | 1.00 | 0.01 | 100.0% | 0.0 | 179.2 |
| diavong (Thiên La Địa Võng) | 1263 | 1263 | 342 | 0 | 0 | 1.00 | 0.27 | 100.0% | 0.0 | 4.8 |
| dieuthu (Trộm Thẻ) | 1309 | 1282 | 0 | 213 | 0 | 0.98 | 0.00 | 97.9% | 0.8 | - |
| dihinh (Hoán Đổi) | 1286 | 336 | 0 | 62 | 0 | 0.26 | 0.00 | 26.1% | 0.0 | - |
| dinhthan (Đóng Băng) | 1333 | 1297 | 1205 | 133 | 0 | 0.97 | 0.90 | 97.3% | 0.0 | 0.0 |
| dongsinh (Viện Trợ Đồng Đội) | 1299 | 0 | 687 | 0 | 0 | 0.00 | 0.53 | 52.9% | - | 163.3 |
| hoancot (Bán Đúng Giá) | 1243 | 0 | 713 | 0 | 0 | 0.00 | 0.57 | 57.4% | - | 55.2 |
| hoathach (Hóa Vàng) | 1282 | 1095 | 0 | 0 | 0 | 0.85 | 0.00 | 85.4% | 100.0 | - |
| kimdan (Hoàn Tiền) | 1267 | 0 | 2476 | 0 | 0 | 0.00 | 1.95 | 98.8% | - | 166.3 |
| mailo (Thu Phí Qua Đường) | 1317 | 0 | 7333 | 0 | 0 | 0.00 | 5.57 | 75.2% | - | 128.1 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1307 | 711 | 0 | 0 | 0 | 0.54 | 0.00 | 44.4% | 1.8 | - |
| nhatban (Sưu Tầm Sinh Lời) | 1246 | 0 | 1075 | 0 | 0 | 0.00 | 0.86 | 60.6% | - | 90.6 |
| phongan (Khóa Kỹ Năng) | 1294 | 1215 | 0 | 92 | 0 | 0.94 | 0.00 | 93.9% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 1243 | 1243 | 930 | 117 | 1 | 1.00 | 0.75 | 100.0% | 0.0 | 0.0 |
| songlong (Khiên Đồng Đội) | 1280 | 771 | 734 | 0 | 0 | 0.60 | 0.57 | 60.5% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 1311 | 1311 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.2 | - |
| tamhuu (Hội Quân) | 1276 | 194 | 0 | 0 | 0 | 0.15 | 0.00 | 15.2% | 17.1 | - |
| tamlinh (Chia Lộc) | 1195 | 0 | 5676 | 0 | 0 | 0.00 | 4.75 | 96.7% | - | 34.2 |
| tauhoa (Tăng Giá Thuê) | 1306 | 1306 | 1124 | 157 | 0 | 1.00 | 0.86 | 100.0% | 0.0 | 98.4 |
| thienco (Thần Xúc Xắc) | 1271 | 1271 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 0.5 | - |
| thienhang (Lộc Trời) | 1280 | 0 | 237 | 0 | 0 | 0.00 | 0.19 | 17.3% | - | 295.9 |
| thoikhong (Đổi Vận) | 1254 | 3275 | 0 | 0 | 0 | 2.61 | 0.00 | 93.1% | 0.0 | - |
| tietlo (Chặn Lương) | 1300 | 1300 | 1143 | 248 | 3 | 1.00 | 0.88 | 100.0% | 0.0 | 162.2 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1156 | 544 | 561 | 100 | 117 | 47.1% | 48.5% | -1.5 pp | [-4.0 pp, +1.0 pp] | 0.277 | 29% |  |
| cankhon (Phản Đòn) | 1101 | 551 | 540 | 40 | 29 | 50.0% | 49.0% | +1.0 pp | [-0.5 pp, +2.5 pp] | 0.228 | 36% |  |
| cuucung (Miễn Trả Giá) | 1143 | 543 | 545 | 4 | 6 | 47.5% | 47.7% | -0.2 pp | [-0.7 pp, +0.4 pp] | 0.754 | 0% |  |
| diavong (Thiên La Địa Võng) | 1122 | 553 | 523 | 80 | 50 | 49.3% | 46.6% | +2.7 pp | [+0.7 pp, +4.7 pp] | 0.011 | 0% | HIGH |
| dieuthu (Trộm Thẻ) | 1145 | 596 | 577 | 113 | 94 | 52.1% | 50.4% | +1.7 pp | [-0.8 pp, +4.1 pp] | 0.211 | 2% |  |
| dihinh (Hoán Đổi) | 1134 | 567 | 545 | 48 | 26 | 50.0% | 48.1% | +1.9 pp | [+0.5 pp, +3.4 pp] | 0.014 | 58% |  |
| dinhthan (Đóng Băng) | 1191 | 623 | 568 | 246 | 191 | 52.3% | 47.7% | +4.6 pp | [+1.2 pp, +8.0 pp] | 0.010 | 2% | HIGH |
| dongsinh (Viện Trợ Đồng Đội) | 1163 | 578 | 574 | 27 | 23 | 49.7% | 49.4% | +0.3 pp | [-0.8 pp, +1.5 pp] | 0.672 | 47% |  |
| hoancot (Bán Đúng Giá) | 1114 | 531 | 533 | 0 | 2 | 47.7% | 47.8% | -0.2 pp | [-0.4 pp, +0.1 pp] | 0.500 | 42% |  |
| hoathach (Hóa Vàng) | 1131 | 560 | 550 | 48 | 38 | 49.5% | 48.6% | +0.9 pp | [-0.7 pp, +2.5 pp] | 0.332 | 14% |  |
| kimdan (Hoàn Tiền) | 1115 | 576 | 551 | 71 | 46 | 51.7% | 49.4% | +2.2 pp | [+0.3 pp, +4.1 pp] | 0.026 | 1% |  |
| mailo (Thu Phí Qua Đường) | 1171 | 609 | 549 | 81 | 21 | 52.0% | 46.9% | +5.1 pp | [+3.5 pp, +6.8 pp] | 0.000 | 26% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1145 | 573 | 526 | 90 | 43 | 50.0% | 45.9% | +4.1 pp | [+2.1 pp, +6.1 pp] | 0.000 | 56% | HIGH |
| nhatban (Sưu Tầm Sinh Lời) | 1107 | 510 | 515 | 13 | 18 | 46.1% | 46.5% | -0.5 pp | [-1.4 pp, +0.5 pp] | 0.473 | 40% |  |
| phongan (Khóa Kỹ Năng) | 1163 | 559 | 568 | 56 | 65 | 48.1% | 48.8% | -0.8 pp | [-2.6 pp, +1.1 pp] | 0.467 | 5% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1113 | 600 | 566 | 140 | 106 | 53.9% | 50.9% | +3.1 pp | [+0.3 pp, +5.8 pp] | 0.035 | 0% |  |
| songlong (Khiên Đồng Đội) | 1119 | 569 | 545 | 72 | 48 | 50.8% | 48.7% | +2.1 pp | [+0.2 pp, +4.1 pp] | 0.035 | 36% |  |
| sucdia (Đi Đường Tắt) | 1161 | 525 | 597 | 215 | 287 | 45.2% | 51.4% | -6.2 pp | [-9.9 pp, -2.4 pp] | 0.002 | 0% | LOW |
| tamhuu (Hội Quân) | 1126 | 537 | 515 | 43 | 21 | 47.7% | 45.7% | +2.0 pp | [+0.6 pp, +3.3 pp] | 0.008 | 78% | HIGH |
| tamlinh (Chia Lộc) | 1074 | 527 | 525 | 25 | 23 | 49.1% | 48.9% | +0.2 pp | [-1.1 pp, +1.4 pp] | 0.885 | 3% |  |
| tauhoa (Tăng Giá Thuê) | 1153 | 564 | 562 | 60 | 58 | 48.9% | 48.7% | +0.2 pp | [-1.7 pp, +2.0 pp] | 0.927 | 0% |  |
| thienco (Thần Xúc Xắc) | 1113 | 586 | 546 | 246 | 206 | 52.7% | 49.1% | +3.6 pp | [-0.1 pp, +7.3 pp] | 0.066 | 0% |  |
| thienhang (Lộc Trời) | 1149 | 547 | 546 | 5 | 4 | 47.6% | 47.5% | +0.1 pp | [-0.4 pp, +0.6 pp] | 1.000 | 83% |  |
| thoikhong (Đổi Vận) | 1120 | 668 | 535 | 242 | 109 | 59.6% | 47.8% | +11.9 pp | [+8.7 pp, +15.1 pp] | 0.000 | 6% | HIGH |
| tietlo (Chặn Lương) | 1141 | 575 | 550 | 100 | 75 | 50.4% | 48.2% | +2.2 pp | [-0.1 pp, +4.5 pp] | 0.069 | 0% |  |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| wizard (Pháp Sư) | 520 | 350 | 67.3% | [63.2%, 71.2%] | 50.0% | +17.3 pp | HIGH | 5547 | 10.67 | 100.0% |
| phoenix (Phượng Hoàng) | 474 | 289 | 61.0% | [56.5%, 65.3%] | 50.0% | +11.0 pp | HIGH | 2336 | 4.93 | 93.5% |
| avenger (Kẻ Báo Thù) | 487 | 290 | 59.5% | [55.1%, 63.8%] | 50.0% | +9.5 pp | HIGH | 2479 | 5.09 | 91.6% |
| banker (Chủ Ngân Hàng) | 481 | 274 | 57.0% | [52.5%, 61.3%] | 50.0% | +7.0 pp | HIGH | 10198 | 21.20 | 100.0% |
| dancer (Vũ Công) | 471 | 257 | 54.6% | [50.0%, 59.0%] | 50.0% | +4.6 pp |  | 471 | 1.00 | 100.0% |
| pilot (Phi Công) | 487 | 259 | 53.2% | [48.7%, 57.6%] | 50.0% | +3.2 pp |  | 1212 | 2.49 | 98.6% |
| partier (Dân Chơi) | 508 | 270 | 53.1% | [48.8%, 57.4%] | 50.0% | +3.1 pp |  | none (no step of its own) | - | - |
| robin (Hiệp Đạo) | 508 | 270 | 53.1% | [48.8%, 57.4%] | 50.0% | +3.1 pp |  | 1486 | 2.93 | 87.8% |
| rich (Phú Bà) | 520 | 273 | 52.5% | [48.2%, 56.8%] | 50.0% | +2.5 pp |  | none (always-on modifier) | - | - |
| fairy (Cô Tiên) | 492 | 250 | 50.8% | [46.4%, 55.2%] | 50.0% | +0.8 pp |  | none (always-on modifier) | - | - |
| racer (Tay Đua) | 481 | 244 | 50.7% | [46.3%, 55.2%] | 50.0% | +0.7 pp |  | 3358 | 6.98 | 100.0% |
| insurer (Người Bảo Hiểm) | 547 | 276 | 50.5% | [46.3%, 54.6%] | 50.0% | +0.5 pp |  | 3131 | 5.72 | 100.0% |
| gambler (Thần Bài) | 510 | 253 | 49.6% | [45.3%, 53.9%] | 50.0% | -0.4 pp |  | 350 | 0.69 | 48.8% |
| tourist (Du Khách) | 488 | 241 | 49.4% | [45.0%, 53.8%] | 50.0% | -0.6 pp |  | none (always-on modifier) | - | - |
| robber (Kẻ Cướp) | 467 | 230 | 49.3% | [44.7%, 53.8%] | 50.0% | -0.7 pp |  | 659 | 1.41 | 73.2% |
| monkey (Ngộ Không) | 452 | 222 | 49.1% | [44.5%, 53.7%] | 50.0% | -0.9 pp |  | 4172 | 9.23 | 100.0% |
| mc (Siêu MC) | 508 | 247 | 48.6% | [44.3%, 53.0%] | 50.0% | -1.4 pp |  | none (always-on modifier) | - | - |
| charmer (Lãng Tử) | 493 | 237 | 48.1% | [43.7%, 52.5%] | 50.0% | -1.9 pp |  | 386 | 0.78 | 54.4% |
| chef (Vua Bếp) | 550 | 264 | 48.0% | [43.9%, 52.2%] | 50.0% | -2.0 pp |  | none (always-on modifier) | - | - |
| landlord (Chủ Đất) | 511 | 243 | 47.6% | [43.3%, 51.9%] | 50.0% | -2.4 pp |  | 745 | 1.46 | 71.0% |
| boss (Ông Trùm) | 497 | 236 | 47.5% | [43.1%, 51.9%] | 50.0% | -2.5 pp |  | none (always-on modifier) | - | - |
| hacker (Hacker) | 522 | 247 | 47.3% | [43.1%, 51.6%] | 50.0% | -2.7 pp |  | 288 | 0.55 | 42.0% |
| architect (Kiến Trúc Sư) | 495 | 234 | 47.3% | [42.9%, 51.7%] | 50.0% | -2.7 pp |  | 306 | 0.62 | 40.0% |
| collector (Nhà Sưu Tầm) | 480 | 226 | 47.1% | [42.7%, 51.6%] | 50.0% | -2.9 pp |  | 975 | 2.03 | 68.1% |
| journalist (Nhà Báo) | 511 | 236 | 46.2% | [41.9%, 50.5%] | 50.0% | -3.8 pp |  | 1093 | 2.14 | 85.7% |
| diva (Nàng Thơ) | 510 | 235 | 46.1% | [41.8%, 50.4%] | 50.0% | -3.9 pp |  | none (always-on modifier) | - | - |
| investor (Nhà Đầu Tư) | 543 | 249 | 45.9% | [41.7%, 50.1%] | 50.0% | -4.1 pp |  | 94 | 0.17 | 15.1% |
| lawyer (Luật Sư) | 483 | 221 | 45.8% | [41.4%, 50.2%] | 50.0% | -4.2 pp |  | 35 | 0.07 | 6.6% |
| detective (Thám Tử) | 471 | 213 | 45.2% | [40.8%, 49.7%] | 50.0% | -4.8 pp |  | 367 | 0.78 | 55.6% |
| police (Cảnh Sát) | 537 | 234 | 43.6% | [39.4%, 47.8%] | 50.0% | -6.4 pp | LOW | 1051 | 1.96 | 85.8% |
| cashier (Thu Ngân) | 506 | 219 | 43.3% | [39.0%, 47.6%] | 50.0% | -6.7 pp | LOW | 695 | 1.37 | 72.3% |
| spy (Gián Điệp) | 490 | 211 | 43.1% | [38.7%, 47.5%] | 50.0% | -6.9 pp | LOW | 1088 | 2.22 | 90.4% |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 306 | 0.62 | 40.0% | 235760 | 770.5 |
| avenger | destroy | - | 1241 | 2.55 | 91.6% | 0 | 0.0 |
| avenger | revenge | money | 1238 | 2.54 | 91.6% | 551980 | 445.9 |
| banker | interest | money | 10198 | 21.20 | 100.0% | 1572670 | 154.2 |
| cashier | tax-cut | money | 695 | 1.37 | 72.3% | 201200 | 289.5 |
| charmer | free-rent | money | 386 | 0.78 | 54.4% | 279710 | 724.6 |
| collector | collect | money | 975 | 2.03 | 68.1% | 205125 | 210.4 |
| dancer | reverse | - | 471 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 367 | 0.78 | 55.6% | 0 | 0.0 |
| gambler | rent-x2 | - | 350 | 0.69 | 48.8% | 0 | 0.0 |
| hacker | hack | - | 288 | 0.55 | 42.0% | 0 | 0.0 |
| insurer | premium | money | 3000 | 5.48 | 100.0% | 284140 | 94.7 |
| insurer | rescue | money | 131 | 0.24 | 23.9% | 230195 | 1757.2 |
| investor | free-level | - | 94 | 0.17 | 15.1% | 0 | 0.0 |
| journalist | news | money | 971 | 1.90 | 85.5% | 97100 | 100.0 |
| journalist | scoop | money | 122 | 0.24 | 20.9% | 36600 | 300.0 |
| landlord | home-pay | money | 745 | 1.46 | 71.0% | 475280 | 638.0 |
| lawyer | fine | money | 35 | 0.07 | 6.6% | 10500 | 300.0 |
| monkey | double-pay | money | 4172 | 9.23 | 100.0% | 208600 | 50.0 |
| phoenix | burning | - | 2336 | 4.93 | 93.5% | 0 | 0.0 |
| pilot | fly-ticket | - | 1212 | 2.49 | 98.6% | 0 | 0.0 |
| police | arrest | - | 1051 | 1.96 | 85.8% | 0 | 0.0 |
| racer | boost | squares | 3358 | 6.98 | 100.0% | 23465 | 7.0 |
| robber | rob | money | 659 | 1.41 | 73.2% | 203250 | 308.4 |
| robin | rob | money | 1486 | 2.93 | 87.8% | 405900 | 273.1 |
| spy | spy-draw | - | 1088 | 2.22 | 90.4% | 0 | 0.0 |
| wizard | plague | - | 5547 | 10.67 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

300 combinations seen, 300 with at least 5 finished games, 300 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 76, median 53; 0 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan + diavong | 76 | 45 | 59.2% | [48.0%, 69.6%] | 50.0% | +9.2 pp | [36.7%, 78.4%] |  |
| dinhthan + mailo | 76 | 44 | 57.9% | [46.7%, 68.4%] | 50.0% | +7.9 pp | [35.5%, 77.4%] |  |
| sucdia + tauhoa | 75 | 32 | 42.7% | [32.1%, 53.9%] | 50.0% | -7.3 pp | [22.9%, 65.1%] |  |
| dongsinh + phongan | 70 | 28 | 40.0% | [29.3%, 51.7%] | 50.0% | -10.0 pp | [20.4%, 63.4%] |  |
| dieuthu + tauhoa | 68 | 33 | 48.5% | [37.1%, 60.2%] | 50.0% | -1.5 pp | [26.7%, 70.9%] |  |
| hoathach + tauhoa | 68 | 31 | 45.6% | [34.3%, 57.3%] | 50.0% | -4.4 pp | [24.4%, 68.5%] |  |
| dieuthu + dihinh | 67 | 36 | 53.7% | [41.9%, 65.1%] | 50.0% | +3.7 pp | [30.8%, 75.2%] |  |
| mailo + phongan | 67 | 35 | 52.2% | [40.5%, 63.7%] | 50.0% | +2.2 pp | [29.5%, 74.0%] |  |
| nguctrung + phongan | 67 | 31 | 46.3% | [34.9%, 58.1%] | 50.0% | -3.7 pp | [24.8%, 69.2%] |  |
| songlong + tamhuu | 67 | 25 | 37.3% | [26.7%, 49.3%] | 50.0% | -12.7 pp | [18.1%, 61.5%] |  |
| bequan + dinhthan | 66 | 33 | 50.0% | [38.3%, 61.7%] | 50.0% | +0.0 pp | [27.6%, 72.4%] |  |
| bequan + thienhang | 66 | 27 | 40.9% | [29.9%, 53.0%] | 50.0% | -9.1 pp | [20.6%, 64.8%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

800 combinations seen, 800 with at least 5 finished games, 769 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 60, median 40; 2 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| police + dinhthan | 60 | 32 | 53.3% | [40.9%, 65.4%] | 50.0% | +3.3 pp | [29.4%, 75.8%] |  |
| boss + nhatban | 58 | 25 | 43.1% | [31.2%, 55.9%] | 50.0% | -6.9 pp | [21.2%, 68.0%] |  |
| fairy + phongan | 58 | 27 | 46.6% | [34.3%, 59.2%] | 50.0% | -3.4 pp | [23.8%, 70.8%] |  |
| insurer + bequan | 57 | 28 | 49.1% | [36.6%, 61.7%] | 50.0% | -0.9 pp | [25.6%, 73.0%] |  |
| gambler + dieuthu | 56 | 34 | 60.7% | [47.6%, 72.4%] | 50.0% | +10.7 pp | [34.8%, 81.7%] |  |
| police + cuucung | 56 | 27 | 48.2% | [35.7%, 61.0%] | 50.0% | -1.8 pp | [24.7%, 72.5%] |  |
| hacker + sucdia | 55 | 18 | 32.7% | [21.8%, 45.9%] | 50.0% | -17.3 pp | [13.8%, 59.7%] |  |
| robin + dinhthan | 55 | 26 | 47.3% | [34.7%, 60.2%] | 50.0% | -2.7 pp | [23.9%, 71.9%] |  |
| charmer + nguctrung | 54 | 25 | 46.3% | [33.7%, 59.4%] | 50.0% | -3.7 pp | [23.0%, 71.3%] |  |
| journalist + nguctrung | 54 | 27 | 50.0% | [37.1%, 62.9%] | 50.0% | +0.0 pp | [25.8%, 74.2%] |  |
| rich + cuucung | 54 | 31 | 57.4% | [44.2%, 69.7%] | 50.0% | +7.4 pp | [31.6%, 79.7%] |  |
| tourist + thoikhong | 54 | 32 | 59.3% | [46.0%, 71.3%] | 50.0% | +9.3 pp | [33.2%, 81.0%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

7798 combinations seen, 257 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.07 over 1069 rows of the three tables); most games for one combination 8, median 2; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| chef + hoancot + mailo | 8 | 4 | 50.0% | [21.5%, 78.5%] | 50.0% | +0.0 pp | - |  |
| architect + hoathach + tauhoa | 7 | 3 | 42.9% | [15.8%, 75.0%] | 50.0% | -7.1 pp | - |  |
| chef + cuucung + hoathach | 7 | 3 | 42.9% | [15.8%, 75.0%] | 50.0% | -7.1 pp | - |  |
| chef + dinhthan + nguctrung | 7 | 3 | 42.9% | [15.8%, 75.0%] | 50.0% | -7.1 pp | - |  |
| fairy + cuucung + phongan | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |
| fairy + diavong + songlong | 7 | 6 | 85.7% | [48.7%, 97.4%] | 50.0% | +35.7 pp | - |  |
| fairy + hoathach + phongan | 7 | 5 | 71.4% | [35.9%, 91.8%] | 50.0% | +21.4 pp | - |  |
| gambler + dieuthu + sucdia | 7 | 4 | 57.1% | [25.0%, 84.2%] | 50.0% | +7.1 pp | - |  |
| hacker + cuucung + tietlo | 7 | 1 | 14.3% | [2.6%, 51.3%] | 50.0% | -35.7 pp | - |  |
| investor + songlong + tamhuu | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |
| mc + mailo + thienco | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |
| pilot + sucdia + tauhoa | 7 | 2 | 28.6% | [8.2%, 64.1%] | 50.0% | -21.4 pp | - |  |

Top 12 by games; the CSV file has every listed row.
