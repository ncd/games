# Skill and ability report: b2-on-tycoon-hex-team6-builtin

- Board `tycoon-hex`, base seed 24122602, players 6, round limit 25, Team Mode, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 4000 games (4000 finished); 39362 games replayed with one skill off (all per game); engine 14c1bf8d6b9a3bdc, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 82 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-win-high`: mailo (Thu Phí Qua Đường): seats that picked it win 39.6% (793/2003), CI [36.8%, 42.4%] excludes the fair share 33.3% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +7.1 pp (655 wins with, 539 without, 1633 paired games), CI [+4.8 pp, +9.4 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 29.2% (562/1924), CI [26.6%, 31.9%] excludes the fair share 33.3% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thienco (Thần Xúc Xắc): paired lift +5.6 pp (564 wins with, 478 without, 1549 paired games), CI [+1.4 pp, +9.6 pp] excludes 0
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 39.2% (748/1908), CI [36.4%, 42.1%] excludes the fair share 33.3% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +4.0 pp (612 wins with, 549 without, 1576 paired games), CI [+0.7 pp, +7.3 pp] excludes 0
- **warn** `ability-win-high`: banker wins 50.3% (367/730), CI [45.5%, 55.0%] excludes the fair share 33.3%
- **warn** `ability-win-high`: architect wins 38.4% (282/734), CI [33.9%, 43.1%] excludes the fair share 33.3%
- **warn** `ability-win-low`: journalist wins 29.0% (231/796), CI [25.1%, 33.3%] excludes the fair share 33.3%
- **info** `combo-char-skill-high`: char-skill banker + thoikhong: 62.0% (44/71), CI [38.4%, 81.0%] at the corrected z 4.08 excludes the fair share 33.3%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + thienhang: 62.7% (37/59), CI [37.1%, 82.8%] at the corrected z 4.08 excludes the fair share 33.3%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + mailo: 61.4% (35/57), CI [35.5%, 82.1%] at the corrected z 4.08 excludes the fair share 33.3%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + dihinh: 60.8% (31/51), CI [33.8%, 82.5%] at the corrected z 4.08 excludes the fair share 33.3%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + tauhoa: 61.7% (29/47), CI [33.6%, 83.7%] at the corrected z 4.08 excludes the fair share 33.3%; one of 1100 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 1947 | 1947 | 626 | 32.2% | [30.1%, 34.3%] | 33.3% | -1.2 pp |  |
| cankhon (Phản Đòn) | yes | 1936 | 1936 | 633 | 32.7% | [30.6%, 34.8%] | 33.3% | -0.6 pp |  |
| cuucung (Miễn Trả Giá) | yes | 1902 | 1902 | 622 | 32.7% | [30.6%, 34.8%] | 33.3% | -0.6 pp |  |
| diavong (Thiên La Địa Võng) | yes | 1914 | 1914 | 629 | 32.9% | [30.8%, 35.0%] | 33.3% | -0.5 pp |  |
| dieuthu (Trộm Thẻ) | yes | 1935 | 1935 | 668 | 34.5% | [32.4%, 36.7%] | 33.3% | +1.2 pp |  |
| dihinh (Hoán Đổi) | yes | 1933 | 1933 | 602 | 31.1% | [29.1%, 33.2%] | 33.3% | -2.2 pp |  |
| dinhthan (Đóng Băng) | yes | 1954 | 1954 | 632 | 32.3% | [30.3%, 34.5%] | 33.3% | -1.0 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | yes | 1953 | 1953 | 612 | 31.3% | [29.3%, 33.4%] | 33.3% | -2.0 pp |  |
| hoancot (Bán Đúng Giá) | yes | 1893 | 1893 | 608 | 32.1% | [30.1%, 34.3%] | 33.3% | -1.2 pp |  |
| hoathach (Hóa Vàng) | yes | 1931 | 1931 | 674 | 34.9% | [32.8%, 37.1%] | 33.3% | +1.6 pp |  |
| kimdan (Hoàn Tiền) | yes | 1885 | 1885 | 642 | 34.1% | [32.0%, 36.2%] | 33.3% | +0.7 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 2003 | 2003 | 793 | 39.6% | [37.5%, 41.8%] | 33.3% | +6.3 pp | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 1945 | 1945 | 653 | 33.6% | [31.5%, 35.7%] | 33.3% | +0.2 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 1878 | 1878 | 636 | 33.9% | [31.8%, 36.0%] | 33.3% | +0.5 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 1950 | 1950 | 644 | 33.0% | [31.0%, 35.1%] | 33.3% | -0.3 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 1869 | 1869 | 606 | 32.4% | [30.3%, 34.6%] | 33.3% | -0.9 pp |  |
| songlong (Khiên Đồng Đội) | yes | 1911 | 1911 | 616 | 32.2% | [30.2%, 34.4%] | 33.3% | -1.1 pp |  |
| sucdia (Đi Đường Tắt) | yes | 1924 | 1924 | 562 | 29.2% | [27.2%, 31.3%] | 33.3% | -4.1 pp | LOW |
| tamhuu (Hội Quân) | yes | 1942 | 1942 | 634 | 32.6% | [30.6%, 34.8%] | 33.3% | -0.7 pp |  |
| tamlinh (Chia Lộc) | yes | 1856 | 1856 | 606 | 32.7% | [30.6%, 34.8%] | 33.3% | -0.7 pp |  |
| tauhoa (Tăng Giá Thuê) | yes | 1893 | 1893 | 606 | 32.0% | [29.9%, 34.1%] | 33.3% | -1.3 pp |  |
| thienco (Thần Xúc Xắc) | yes | 1889 | 1889 | 675 | 35.7% | [33.6%, 37.9%] | 33.3% | +2.4 pp |  |
| thienhang (Lộc Trời) | yes | 1896 | 1896 | 649 | 34.2% | [32.1%, 36.4%] | 33.3% | +0.9 pp |  |
| thoikhong (Đổi Vận) | yes | 1908 | 1908 | 748 | 39.2% | [37.0%, 41.4%] | 33.3% | +5.9 pp | HIGH |
| tietlo (Chặn Lương) | yes | 1953 | 1953 | 624 | 32.0% | [29.9%, 34.1%] | 33.3% | -1.4 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1947 | 1018 | 55 | 0 | 0 | 0.52 | 0.03 | 52.3% | 0.0 | 158.6 |
| cankhon (Phản Đòn) | 1936 | 1611 | 421 | 0 | 0 | 0.83 | 0.22 | 83.2% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 1902 | 1902 | 36 | 0 | 0 | 1.00 | 0.02 | 100.0% | 0.0 | 193.9 |
| diavong (Thiên La Địa Võng) | 1914 | 1914 | 909 | 0 | 0 | 1.00 | 0.47 | 100.0% | 0.0 | 5.1 |
| dieuthu (Trộm Thẻ) | 1935 | 1933 | 0 | 334 | 0 | 1.00 | 0.00 | 99.9% | 0.8 | - |
| dihinh (Hoán Đổi) | 1933 | 472 | 0 | 67 | 0 | 0.24 | 0.00 | 24.4% | 0.0 | - |
| dinhthan (Đóng Băng) | 1954 | 1940 | 1799 | 200 | 0 | 0.99 | 0.92 | 99.3% | 0.0 | 0.0 |
| dongsinh (Viện Trợ Đồng Đội) | 1953 | 0 | 787 | 0 | 0 | 0.00 | 0.40 | 40.3% | - | 230.8 |
| hoancot (Bán Đúng Giá) | 1893 | 0 | 837 | 0 | 0 | 0.00 | 0.44 | 44.2% | - | 52.7 |
| hoathach (Hóa Vàng) | 1931 | 1306 | 0 | 0 | 0 | 0.68 | 0.00 | 67.6% | 150.0 | - |
| kimdan (Hoàn Tiền) | 1885 | 0 | 3755 | 0 | 0 | 0.00 | 1.99 | 99.9% | - | 186.3 |
| mailo (Thu Phí Qua Đường) | 2003 | 0 | 27669 | 0 | 0 | 0.00 | 13.81 | 88.5% | - | 117.7 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1945 | 1082 | 0 | 0 | 0 | 0.56 | 0.00 | 44.5% | 1.8 | - |
| nhatban (Sưu Tầm Sinh Lời) | 1878 | 0 | 295 | 0 | 0 | 0.00 | 0.16 | 14.9% | - | 134.6 |
| phongan (Khóa Kỹ Năng) | 1950 | 1926 | 0 | 111 | 0 | 0.99 | 0.00 | 98.8% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 1869 | 1869 | 1235 | 182 | 1 | 1.00 | 0.66 | 100.0% | 0.0 | 0.0 |
| songlong (Khiên Đồng Đội) | 1911 | 1594 | 1064 | 0 | 0 | 0.83 | 0.56 | 83.6% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 1924 | 1924 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.3 | - |
| tamhuu (Hội Quân) | 1942 | 153 | 0 | 0 | 0 | 0.08 | 0.00 | 7.9% | 21.6 | - |
| tamlinh (Chia Lộc) | 1856 | 0 | 14774 | 0 | 0 | 0.00 | 7.96 | 99.2% | - | 35.2 |
| tauhoa (Tăng Giá Thuê) | 1893 | 1893 | 1684 | 206 | 0 | 1.00 | 0.89 | 100.0% | 0.0 | 89.1 |
| thienco (Thần Xúc Xắc) | 1889 | 1889 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 0.4 | - |
| thienhang (Lộc Trời) | 1896 | 0 | 600 | 0 | 0 | 0.00 | 0.32 | 29.1% | - | 427.5 |
| thoikhong (Đổi Vận) | 1908 | 4215 | 0 | 0 | 0 | 2.21 | 0.00 | 89.2% | 0.0 | - |
| tietlo (Chặn Lương) | 1953 | 1953 | 1707 | 364 | 3 | 1.00 | 0.87 | 100.0% | 0.0 | 162.6 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1601 | 509 | 496 | 79 | 66 | 31.8% | 31.0% | +0.8 pp | [-0.7 pp, +2.3 pp] | 0.319 | 41% |  |
| cankhon (Phản Đòn) | 1570 | 527 | 512 | 55 | 40 | 33.6% | 32.6% | +1.0 pp | [-0.3 pp, +2.2 pp] | 0.151 | 14% |  |
| cuucung (Miễn Trả Giá) | 1548 | 510 | 502 | 18 | 10 | 32.9% | 32.4% | +0.5 pp | [-0.2 pp, +1.2 pp] | 0.185 | 0% |  |
| diavong (Thiên La Địa Võng) | 1567 | 511 | 504 | 149 | 142 | 32.6% | 32.2% | +0.4 pp | [-1.7 pp, +2.6 pp] | 0.725 | 0% |  |
| dieuthu (Trộm Thẻ) | 1592 | 544 | 513 | 153 | 122 | 34.2% | 32.2% | +1.9 pp | [-0.1 pp, +4.0 pp] | 0.070 | 0% |  |
| dihinh (Hoán Đổi) | 1573 | 503 | 489 | 73 | 59 | 32.0% | 31.1% | +0.9 pp | [-0.5 pp, +2.3 pp] | 0.258 | 56% |  |
| dinhthan (Đóng Băng) | 1600 | 507 | 494 | 299 | 286 | 31.7% | 30.9% | +0.8 pp | [-2.1 pp, +3.8 pp] | 0.620 | 0% |  |
| dongsinh (Viện Trợ Đồng Đội) | 1593 | 497 | 496 | 13 | 12 | 31.2% | 31.1% | +0.1 pp | [-0.6 pp, +0.7 pp] | 1.000 | 61% |  |
| hoancot (Bán Đúng Giá) | 1566 | 506 | 507 | 0 | 1 | 32.3% | 32.4% | -0.1 pp | [-0.2 pp, +0.1 pp] | 1.000 | 57% |  |
| hoathach (Hóa Vàng) | 1580 | 563 | 549 | 43 | 29 | 35.6% | 34.7% | +0.9 pp | [-0.2 pp, +1.9 pp] | 0.125 | 29% |  |
| kimdan (Hoàn Tiền) | 1545 | 524 | 499 | 60 | 35 | 33.9% | 32.3% | +1.6 pp | [+0.4 pp, +2.9 pp] | 0.013 | 0% |  |
| mailo (Thu Phí Qua Đường) | 1633 | 655 | 539 | 165 | 49 | 40.1% | 33.0% | +7.1 pp | [+5.4 pp, +8.8 pp] | 0.000 | 11% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1586 | 534 | 515 | 110 | 91 | 33.7% | 32.5% | +1.2 pp | [-0.6 pp, +2.9 pp] | 0.204 | 55% |  |
| nhatban (Sưu Tầm Sinh Lời) | 1543 | 514 | 513 | 4 | 3 | 33.3% | 33.2% | +0.1 pp | [-0.3 pp, +0.4 pp] | 1.000 | 85% |  |
| phongan (Khóa Kỹ Năng) | 1612 | 534 | 513 | 119 | 98 | 33.1% | 31.8% | +1.3 pp | [-0.5 pp, +3.1 pp] | 0.174 | 0% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1541 | 504 | 491 | 169 | 156 | 32.7% | 31.9% | +0.8 pp | [-1.4 pp, +3.1 pp] | 0.506 | 0% |  |
| songlong (Khiên Đồng Đội) | 1547 | 493 | 501 | 71 | 79 | 31.9% | 32.4% | -0.5 pp | [-2.1 pp, +1.0 pp] | 0.568 | 13% |  |
| sucdia (Đi Đường Tắt) | 1580 | 450 | 510 | 277 | 337 | 28.5% | 32.3% | -3.8 pp | [-6.9 pp, -0.7 pp] | 0.017 | 0% |  |
| tamhuu (Hội Quân) | 1597 | 527 | 531 | 26 | 30 | 33.0% | 33.2% | -0.3 pp | [-1.2 pp, +0.7 pp] | 0.689 | 82% |  |
| tamlinh (Chia Lộc) | 1530 | 496 | 479 | 31 | 14 | 32.4% | 31.3% | +1.1 pp | [+0.3 pp, +2.0 pp] | 0.016 | 1% |  |
| tauhoa (Tăng Giá Thuê) | 1566 | 498 | 494 | 51 | 47 | 31.8% | 31.5% | +0.3 pp | [-1.0 pp, +1.5 pp] | 0.762 | 0% |  |
| thienco (Thần Xúc Xắc) | 1549 | 564 | 478 | 350 | 264 | 36.4% | 30.9% | +5.6 pp | [+2.4 pp, +8.7 pp] | 0.001 | 0% | HIGH |
| thienhang (Lộc Trời) | 1581 | 542 | 535 | 12 | 5 | 34.3% | 33.8% | +0.4 pp | [-0.1 pp, +1.0 pp] | 0.143 | 72% |  |
| thoikhong (Đổi Vận) | 1576 | 612 | 549 | 240 | 177 | 38.8% | 34.8% | +4.0 pp | [+1.5 pp, +6.5 pp] | 0.002 | 10% | HIGH |
| tietlo (Chặn Lương) | 1586 | 505 | 480 | 88 | 63 | 31.8% | 30.3% | +1.6 pp | [+0.1 pp, +3.1 pp] | 0.050 | 0% |  |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 730 | 367 | 50.3% | [46.7%, 53.9%] | 33.3% | +16.9 pp | HIGH | 16559 | 22.68 | 100.0% |
| architect (Kiến Trúc Sư) | 734 | 282 | 38.4% | [35.0%, 42.0%] | 33.3% | +5.1 pp | HIGH | 1176 | 1.60 | 64.3% |
| wizard (Pháp Sư) | 772 | 289 | 37.4% | [34.1%, 40.9%] | 33.3% | +4.1 pp |  | 6470 | 8.38 | 100.0% |
| avenger (Kẻ Báo Thù) | 746 | 279 | 37.4% | [34.0%, 40.9%] | 33.3% | +4.1 pp |  | 6107 | 8.19 | 98.5% |
| robin (Hiệp Đạo) | 769 | 286 | 37.2% | [33.8%, 40.7%] | 33.3% | +3.9 pp |  | 2497 | 3.25 | 96.4% |
| phoenix (Phượng Hoàng) | 715 | 257 | 35.9% | [32.5%, 39.5%] | 33.3% | +2.6 pp |  | 2638 | 3.69 | 84.6% |
| robber (Kẻ Cướp) | 713 | 256 | 35.9% | [32.5%, 39.5%] | 33.3% | +2.6 pp |  | 1785 | 2.50 | 89.9% |
| fairy (Cô Tiên) | 739 | 263 | 35.6% | [32.2%, 39.1%] | 33.3% | +2.3 pp |  | none (always-on modifier) | - | - |
| pilot (Phi Công) | 732 | 255 | 34.8% | [31.5%, 38.4%] | 33.3% | +1.5 pp |  | 1540 | 2.10 | 99.0% |
| hacker (Hacker) | 785 | 272 | 34.6% | [31.4%, 38.0%] | 33.3% | +1.3 pp |  | 560 | 0.71 | 52.0% |
| spy (Gián Điệp) | 756 | 259 | 34.3% | [31.0%, 37.7%] | 33.3% | +0.9 pp |  | 2784 | 3.68 | 97.1% |
| dancer (Vũ Công) | 708 | 241 | 34.0% | [30.6%, 37.6%] | 33.3% | +0.7 pp |  | 708 | 1.00 | 100.0% |
| mc (Siêu MC) | 771 | 262 | 34.0% | [30.7%, 37.4%] | 33.3% | +0.6 pp |  | none (always-on modifier) | - | - |
| gambler (Thần Bài) | 775 | 260 | 33.5% | [30.3%, 36.9%] | 33.3% | +0.2 pp |  | 799 | 1.03 | 61.3% |
| monkey (Ngộ Không) | 727 | 243 | 33.4% | [30.1%, 36.9%] | 33.3% | +0.1 pp |  | 7234 | 9.95 | 100.0% |
| investor (Nhà Đầu Tư) | 797 | 266 | 33.4% | [30.2%, 36.7%] | 33.3% | +0.0 pp |  | 62 | 0.08 | 7.5% |
| partier (Dân Chơi) | 752 | 250 | 33.2% | [30.0%, 36.7%] | 33.3% | -0.1 pp |  | none (no step of its own) | - | - |
| racer (Tay Đua) | 727 | 229 | 31.5% | [28.2%, 35.0%] | 33.3% | -1.8 pp |  | 5066 | 6.97 | 100.0% |
| rich (Phú Bà) | 772 | 243 | 31.5% | [28.3%, 34.8%] | 33.3% | -1.9 pp |  | none (always-on modifier) | - | - |
| boss (Ông Trùm) | 748 | 235 | 31.4% | [28.2%, 34.8%] | 33.3% | -1.9 pp |  | none (always-on modifier) | - | - |
| detective (Thám Tử) | 709 | 222 | 31.3% | [28.0%, 34.8%] | 33.3% | -2.0 pp |  | 412 | 0.58 | 46.3% |
| cashier (Thu Ngân) | 733 | 227 | 31.0% | [27.7%, 34.4%] | 33.3% | -2.4 pp |  | 1697 | 2.32 | 90.0% |
| landlord (Chủ Đất) | 751 | 229 | 30.5% | [27.3%, 33.9%] | 33.3% | -2.8 pp |  | 783 | 1.04 | 63.6% |
| insurer (Người Bảo Hiểm) | 785 | 239 | 30.4% | [27.3%, 33.8%] | 33.3% | -2.9 pp |  | 3693 | 4.70 | 99.9% |
| chef (Vua Bếp) | 795 | 240 | 30.2% | [27.1%, 33.5%] | 33.3% | -3.1 pp |  | none (always-on modifier) | - | - |
| diva (Nàng Thơ) | 738 | 222 | 30.1% | [26.9%, 33.5%] | 33.3% | -3.3 pp |  | none (always-on modifier) | - | - |
| tourist (Du Khách) | 754 | 224 | 29.7% | [26.6%, 33.1%] | 33.3% | -3.6 pp |  | none (always-on modifier) | - | - |
| charmer (Lãng Tử) | 720 | 212 | 29.4% | [26.2%, 32.9%] | 33.3% | -3.9 pp |  | 872 | 1.21 | 69.9% |
| lawyer (Luật Sư) | 732 | 215 | 29.4% | [26.2%, 32.8%] | 33.3% | -4.0 pp |  | 10 | 0.01 | 1.4% |
| collector (Nhà Sưu Tầm) | 733 | 215 | 29.3% | [26.2%, 32.7%] | 33.3% | -4.0 pp |  | 1574 | 2.15 | 81.6% |
| police (Cảnh Sát) | 786 | 230 | 29.3% | [26.2%, 32.5%] | 33.3% | -4.1 pp |  | 2668 | 3.39 | 95.9% |
| journalist (Nhà Báo) | 796 | 231 | 29.0% | [26.0%, 32.3%] | 33.3% | -4.3 pp | LOW | 3360 | 4.22 | 98.7% |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 1176 | 1.60 | 64.3% | 1105405 | 940.0 |
| avenger | destroy | - | 3057 | 4.10 | 98.5% | 0 | 0.0 |
| avenger | revenge | money | 3050 | 4.09 | 98.5% | 1434930 | 470.5 |
| banker | interest | money | 16559 | 22.68 | 100.0% | 4955300 | 299.3 |
| cashier | tax-cut | money | 1697 | 2.32 | 90.0% | 689070 | 406.1 |
| charmer | free-rent | money | 872 | 1.21 | 69.9% | 666490 | 764.3 |
| collector | collect | money | 1574 | 2.15 | 81.6% | 378500 | 240.5 |
| dancer | reverse | - | 708 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 412 | 0.58 | 46.3% | 0 | 0.0 |
| gambler | rent-x2 | - | 799 | 1.03 | 61.3% | 0 | 0.0 |
| hacker | hack | - | 560 | 0.71 | 52.0% | 0 | 0.0 |
| insurer | premium | money | 3556 | 4.53 | 99.9% | 679805 | 191.2 |
| insurer | rescue | money | 137 | 0.17 | 17.5% | 213515 | 1558.5 |
| investor | free-level | - | 62 | 0.08 | 7.5% | 0 | 0.0 |
| journalist | news | money | 3092 | 3.88 | 98.6% | 309200 | 100.0 |
| journalist | scoop | money | 268 | 0.34 | 29.3% | 80400 | 300.0 |
| landlord | home-pay | money | 783 | 1.04 | 63.6% | 533650 | 681.5 |
| lawyer | fine | money | 10 | 0.01 | 1.4% | 3000 | 300.0 |
| monkey | double-pay | money | 7234 | 9.95 | 100.0% | 361700 | 50.0 |
| phoenix | burning | - | 2638 | 3.69 | 84.6% | 0 | 0.0 |
| pilot | fly-ticket | - | 1540 | 2.10 | 99.0% | 0 | 0.0 |
| police | arrest | - | 2668 | 3.39 | 95.9% | 0 | 0.0 |
| racer | boost | squares | 5066 | 6.97 | 100.0% | 35344 | 7.0 |
| robber | rob | money | 1785 | 2.50 | 89.9% | 947010 | 530.5 |
| robin | rob | money | 2497 | 3.25 | 96.4% | 1409790 | 564.6 |
| spy | spy-draw | - | 2784 | 3.68 | 97.1% | 0 | 0.0 |
| wizard | plague | - | 6470 | 8.38 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

300 combinations seen, 300 with at least 5 finished games, 300 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 109, median 80; 0 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dinhthan + mailo | 109 | 43 | 39.4% | [30.8%, 48.8%] | 33.3% | +6.1 pp | [23.0%, 58.7%] |  |
| bequan + diavong | 105 | 37 | 35.2% | [26.8%, 44.7%] | 33.3% | +1.9 pp | [19.5%, 55.0%] |  |
| sucdia + tauhoa | 102 | 26 | 25.5% | [18.0%, 34.7%] | 33.3% | -7.8 pp | [12.3%, 45.6%] |  |
| mailo + phongan | 101 | 40 | 39.6% | [30.6%, 49.4%] | 33.3% | +6.3 pp | [22.6%, 59.5%] |  |
| dieuthu + dihinh | 100 | 29 | 29.0% | [21.0%, 38.5%] | 33.3% | -4.3 pp | [14.6%, 49.4%] |  |
| nguctrung + phongan | 98 | 30 | 30.6% | [22.4%, 40.3%] | 33.3% | -2.7 pp | [15.6%, 51.2%] |  |
| cuucung + mailo | 97 | 38 | 39.2% | [30.1%, 49.1%] | 33.3% | +5.8 pp | [22.0%, 59.5%] |  |
| dieuthu + kimdan | 97 | 32 | 33.0% | [24.4%, 42.8%] | 33.3% | -0.3 pp | [17.3%, 53.6%] |  |
| songlong + tamhuu | 97 | 29 | 29.9% | [21.7%, 39.6%] | 33.3% | -3.4 pp | [15.1%, 50.6%] |  |
| bequan + nhatban | 96 | 34 | 35.4% | [26.6%, 45.4%] | 33.3% | +2.1 pp | [19.1%, 56.1%] |  |
| bequan + thienhang | 96 | 33 | 34.4% | [25.6%, 44.3%] | 33.3% | +1.0 pp | [18.3%, 55.1%] |  |
| cuucung + nguctrung | 96 | 28 | 29.2% | [21.0%, 38.9%] | 33.3% | -4.2 pp | [14.5%, 50.0%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

800 combinations seen, 800 with at least 5 finished games, 800 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 87, median 60; 5 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| collector + thienhang | 87 | 29 | 33.3% | [24.3%, 43.8%] | 33.3% | +0.0 pp | [16.9%, 55.1%] |  |
| journalist + mailo | 84 | 27 | 32.1% | [23.1%, 42.7%] | 33.3% | -1.2 pp | [15.9%, 54.3%] |  |
| robin + dinhthan | 83 | 25 | 30.1% | [21.3%, 40.7%] | 33.3% | -3.2 pp | [14.4%, 52.5%] |  |
| fairy + dongsinh | 80 | 24 | 30.0% | [21.1%, 40.8%] | 33.3% | -3.3 pp | [14.1%, 52.8%] |  |
| spy + mailo | 79 | 26 | 32.9% | [23.6%, 43.9%] | 33.3% | -0.4 pp | [16.1%, 55.7%] |  |
| boss + nhatban | 78 | 24 | 30.8% | [21.6%, 41.7%] | 33.3% | -2.6 pp | [14.5%, 53.8%] |  |
| mc + phongan | 78 | 27 | 34.6% | [25.0%, 45.7%] | 33.3% | +1.3 pp | [17.2%, 57.4%] |  |
| police + dinhthan | 78 | 24 | 30.8% | [21.6%, 41.7%] | 33.3% | -2.6 pp | [14.5%, 53.8%] |  |
| gambler + dieuthu | 77 | 24 | 31.2% | [21.9%, 42.2%] | 33.3% | -2.2 pp | [14.7%, 54.3%] |  |
| hacker + sucdia | 77 | 19 | 24.7% | [16.4%, 35.4%] | 33.3% | -8.7 pp | [10.5%, 47.9%] |  |
| insurer + bequan | 77 | 23 | 29.9% | [20.8%, 40.8%] | 33.3% | -3.5 pp | [13.8%, 53.1%] |  |
| insurer + mailo | 77 | 25 | 32.5% | [23.1%, 43.5%] | 33.3% | -0.9 pp | [15.6%, 55.6%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

8850 combinations seen, 1014 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 10, median 2; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cashier + cankhon + phongan | 10 | 6 | 60.0% | [31.3%, 83.2%] | 33.3% | +26.7 pp | - |  |
| hacker + cuucung + tietlo | 10 | 3 | 30.0% | [10.8%, 60.3%] | 33.3% | -3.3 pp | - |  |
| police + cuucung + diavong | 9 | 2 | 22.2% | [6.3%, 54.7%] | 33.3% | -11.1 pp | - |  |
| spy + hoancot + nhatban | 9 | 4 | 44.4% | [18.9%, 73.3%] | 33.3% | +11.1 pp | - |  |
| tourist + hoathach + thienco | 9 | 4 | 44.4% | [18.9%, 73.3%] | 33.3% | +11.1 pp | - |  |
| tourist + mailo + thoikhong | 9 | 1 | 11.1% | [2.0%, 43.5%] | 33.3% | -22.2 pp | - |  |
| avenger + dieuthu + tamlinh | 8 | 1 | 12.5% | [2.2%, 47.1%] | 33.3% | -20.8 pp | - |  |
| boss + bequan + nhatban | 8 | 2 | 25.0% | [7.1%, 59.1%] | 33.3% | -8.3 pp | - |  |
| charmer + dongsinh + tauhoa | 8 | 1 | 12.5% | [2.2%, 47.1%] | 33.3% | -20.8 pp | - |  |
| charmer + songlong + tamhuu | 8 | 1 | 12.5% | [2.2%, 47.1%] | 33.3% | -20.8 pp | - |  |
| chef + bequan + thienco | 8 | 2 | 25.0% | [7.1%, 59.1%] | 33.3% | -8.3 pp | - |  |
| chef + dinhthan + nguctrung | 8 | 2 | 25.0% | [7.1%, 59.1%] | 33.3% | -8.3 pp | - |  |

Top 12 by games; the CSV file has every listed row.
