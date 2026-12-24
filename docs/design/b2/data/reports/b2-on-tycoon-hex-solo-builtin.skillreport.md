# Skill and ability report: b2-on-tycoon-hex-solo-builtin

- Board `tycoon-hex`, base seed 24122602, players 2-6, round limit 25, Solo, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 5000 games (5000 finished); 33998 games replayed with one skill off (all per game); engine 14c1bf8d6b9a3bdc, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 74 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-win-high`: mailo (Thu Phí Qua Đường): seats that picked it win 31.7% (613/1931), CI [29.1%, 34.5%] excludes the fair share 25.4% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +8.2 pp (534 wins with, 399 without, 1638 paired games), CI [+6.0 pp, +10.5 pp] excludes 0
- **warn** `skill-lift-high`: nhatban (Sưu Tầm Sinh Lời): paired lift +1.0 pp (421 wins with, 405 without, 1657 paired games), CI [+0.2 pp, +1.7 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 21.2% (408/1922), CI [18.9%, 23.7%] excludes the fair share 25.1% (not a causal effect: see the lift)
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 35.4% (645/1821), CI [32.6%, 38.4%] excludes the fair share 25.4% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +10.6 pp (571 wins with, 403 without, 1587 paired games), CI [+7.5 pp, +13.7 pp] excludes 0
- **warn** `ability-win-high`: banker wins 44.4% (271/610), CI [39.3%, 49.6%] excludes the fair share 24.5%
- **warn** `ability-win-high`: phoenix wins 31.0% (193/622), CI [26.5%, 36.0%] excludes the fair share 24.6%
- **warn** `ability-win-high`: avenger wins 31.0% (190/613), CI [26.4%, 36.0%] excludes the fair share 24.5%
- **warn** `ability-win-low`: charmer wins 20.5% (125/609), CI [16.6%, 25.0%] excludes the fair share 25.4%
- **warn** `ability-win-low`: investor wins 19.5% (130/667), CI [15.8%, 23.7%] excludes the fair share 25.3%
- **warn** `ability-win-low`: police wins 19.3% (128/662), CI [15.7%, 23.6%] excludes the fair share 24.7%
- **info** `combo-pair-high`: pair hoancot + thoikhong: 41.2% (42/102), CI [24.1%, 60.7%] at the corrected z 4.03 excludes the fair share 23.7%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-pair-high`: pair mailo + thoikhong: 55.4% (51/92), CI [35.4%, 73.9%] at the corrected z 4.03 excludes the fair share 27.4%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-pair-high`: pair cankhon + thoikhong: 45.1% (37/82), CI [25.7%, 66.2%] at the corrected z 4.03 excludes the fair share 24.3%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + cuucung: 46.3% (31/67), CI [25.0%, 69.0%] at the corrected z 4.03 excludes the fair share 23.5%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + dinhthan: 47.0% (31/66), CI [25.4%, 69.7%] at the corrected z 4.03 excludes the fair share 22.7%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill spy + thoikhong: 50.8% (33/65), CI [28.3%, 73.0%] at the corrected z 4.03 excludes the fair share 24.5%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + diavong: 48.4% (30/62), CI [26.0%, 71.5%] at the corrected z 4.03 excludes the fair share 23.3%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + phongtoa: 48.4% (30/62), CI [26.0%, 71.5%] at the corrected z 4.03 excludes the fair share 24.3%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + kimdan: 51.7% (31/60), CI [28.3%, 74.4%] at the corrected z 4.03 excludes the fair share 25.1%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + phongan: 46.7% (28/60), CI [24.4%, 70.4%] at the corrected z 4.03 excludes the fair share 23.0%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + thienhang: 48.3% (29/60), CI [25.6%, 71.7%] at the corrected z 4.03 excludes the fair share 23.2%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + nguctrung: 52.9% (27/51), CI [27.7%, 76.8%] at the corrected z 4.03 excludes the fair share 25.4%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill architect + thoikhong: 54.0% (27/50), CI [28.3%, 77.7%] at the corrected z 4.03 excludes the fair share 26.5%; one of 882 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + dieuthu: 52.1% (25/48), CI [26.5%, 76.7%] at the corrected z 4.03 excludes the fair share 25.5%; one of 882 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 1961 | 1961 | 488 | 24.9% | [23.0%, 26.8%] | 25.1% | -0.3 pp |  |
| cankhon (Phản Đòn) | yes | 1840 | 1840 | 425 | 23.1% | [21.2%, 25.1%] | 25.0% | -1.9 pp |  |
| cuucung (Miễn Trả Giá) | yes | 1912 | 1912 | 436 | 22.8% | [21.0%, 24.7%] | 25.1% | -2.3 pp |  |
| diavong (Thiên La Địa Võng) | yes | 1892 | 1892 | 458 | 24.2% | [22.3%, 26.2%] | 24.9% | -0.7 pp |  |
| dieuthu (Trộm Thẻ) | yes | 1917 | 1917 | 515 | 26.9% | [24.9%, 28.9%] | 25.2% | +1.6 pp |  |
| dihinh (Hoán Đổi) | yes | 1943 | 1943 | 467 | 24.0% | [22.2%, 26.0%] | 24.7% | -0.6 pp |  |
| dinhthan (Đóng Băng) | yes | 1873 | 1873 | 476 | 25.4% | [23.5%, 27.4%] | 25.0% | +0.4 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| hoancot (Bán Đúng Giá) | yes | 1928 | 1928 | 471 | 24.4% | [22.6%, 26.4%] | 25.2% | -0.8 pp |  |
| hoathach (Hóa Vàng) | yes | 1884 | 1884 | 457 | 24.3% | [22.4%, 26.2%] | 24.9% | -0.6 pp |  |
| kimdan (Hoàn Tiền) | yes | 1926 | 1926 | 503 | 26.1% | [24.2%, 28.1%] | 24.6% | +1.6 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 1931 | 1931 | 613 | 31.7% | [29.7%, 33.9%] | 25.4% | +6.4 pp | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 1898 | 1898 | 473 | 24.9% | [23.0%, 26.9%] | 25.2% | -0.3 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 1929 | 1929 | 475 | 24.6% | [22.8%, 26.6%] | 25.2% | -0.6 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 1840 | 1840 | 436 | 23.7% | [21.8%, 25.7%] | 25.0% | -1.3 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 1943 | 1943 | 466 | 24.0% | [22.1%, 25.9%] | 25.0% | -1.0 pp |  |
| songlong (Khiên Đồng Đội) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| sucdia (Đi Đường Tắt) | yes | 1922 | 1922 | 408 | 21.2% | [19.5%, 23.1%] | 25.1% | -3.8 pp | LOW |
| tamhuu (Hội Quân) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| tamlinh (Chia Lộc) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| tauhoa (Tăng Giá Thuê) | yes | 1853 | 1853 | 439 | 23.7% | [21.8%, 25.7%] | 24.7% | -1.0 pp |  |
| thienco (Thần Xúc Xắc) | yes | 1912 | 1912 | 457 | 23.9% | [22.0%, 25.9%] | 25.1% | -1.2 pp |  |
| thienhang (Lộc Trời) | yes | 1923 | 1923 | 454 | 23.6% | [21.8%, 25.6%] | 24.7% | -1.1 pp |  |
| thoikhong (Đổi Vận) | yes | 1821 | 1821 | 645 | 35.4% | [33.3%, 37.6%] | 25.4% | +10.0 pp | HIGH |
| tietlo (Chặn Lương) | yes | 1952 | 1952 | 438 | 22.4% | [20.6%, 24.3%] | 24.8% | -2.3 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1961 | 1275 | 57 | 0 | 0 | 0.65 | 0.03 | 65.0% | 0.0 | 141.7 |
| cankhon (Phản Đòn) | 1840 | 1469 | 496 | 0 | 0 | 0.80 | 0.27 | 79.8% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 1912 | 1912 | 31 | 0 | 0 | 1.00 | 0.02 | 100.0% | 0.0 | 123.2 |
| diavong (Thiên La Địa Võng) | 1892 | 1891 | 868 | 0 | 0 | 1.00 | 0.46 | 99.9% | 0.0 | 5.1 |
| dieuthu (Trộm Thẻ) | 1917 | 1901 | 0 | 134 | 0 | 0.99 | 0.00 | 99.2% | 0.9 | - |
| dihinh (Hoán Đổi) | 1943 | 737 | 0 | 53 | 0 | 0.38 | 0.00 | 37.9% | 0.0 | - |
| dinhthan (Đóng Băng) | 1873 | 1817 | 1817 | 80 | 0 | 0.97 | 0.97 | 97.1% | 0.0 | 0.0 |
| hoancot (Bán Đúng Giá) | 1928 | 0 | 1049 | 0 | 0 | 0.00 | 0.54 | 54.4% | - | 41.5 |
| hoathach (Hóa Vàng) | 1884 | 1477 | 0 | 0 | 0 | 0.78 | 0.00 | 78.4% | 150.0 | - |
| kimdan (Hoàn Tiền) | 1926 | 0 | 3757 | 0 | 0 | 0.00 | 1.95 | 98.8% | - | 179.9 |
| mailo (Thu Phí Qua Đường) | 1931 | 0 | 21445 | 0 | 0 | 0.00 | 11.11 | 82.6% | - | 117.8 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1898 | 1069 | 0 | 0 | 0 | 0.56 | 0.00 | 44.9% | 1.7 | - |
| nhatban (Sưu Tầm Sinh Lời) | 1929 | 0 | 583 | 0 | 0 | 0.00 | 0.30 | 26.8% | - | 134.1 |
| phongan (Khóa Kỹ Năng) | 1840 | 1775 | 0 | 14 | 0 | 0.96 | 0.00 | 96.5% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 1943 | 1943 | 1516 | 62 | 8 | 1.00 | 0.78 | 100.0% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 1922 | 1922 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.3 | - |
| tauhoa (Tăng Giá Thuê) | 1853 | 1853 | 1841 | 0 | 0 | 1.00 | 0.99 | 100.0% | 0.0 | 83.7 |
| thienco (Thần Xúc Xắc) | 1912 | 1911 | 0 | 0 | 0 | 1.00 | 0.00 | 99.9% | 0.5 | - |
| thienhang (Lộc Trời) | 1923 | 0 | 564 | 0 | 0 | 0.00 | 0.29 | 28.0% | - | 323.5 |
| thoikhong (Đổi Vận) | 1821 | 4154 | 0 | 0 | 0 | 2.28 | 0.00 | 90.1% | 0.0 | - |
| tietlo (Chặn Lương) | 1952 | 1952 | 1945 | 153 | 5 | 1.00 | 1.00 | 100.0% | 0.0 | 163.9 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1673 | 416 | 414 | 100 | 98 | 24.9% | 24.7% | +0.1 pp | [-1.5 pp, +1.8 pp] | 0.943 | 30% |  |
| cankhon (Phản Đòn) | 1570 | 366 | 365 | 51 | 50 | 23.3% | 23.2% | +0.1 pp | [-1.2 pp, +1.3 pp] | 1.000 | 17% |  |
| cuucung (Miễn Trả Giá) | 1616 | 373 | 382 | 11 | 20 | 23.1% | 23.6% | -0.6 pp | [-1.2 pp, +0.1 pp] | 0.150 | 0% |  |
| diavong (Thiên La Địa Võng) | 1591 | 389 | 367 | 125 | 103 | 24.5% | 23.1% | +1.4 pp | [-0.5 pp, +3.2 pp] | 0.164 | 0% |  |
| dieuthu (Trộm Thẻ) | 1604 | 427 | 390 | 139 | 102 | 26.6% | 24.3% | +2.3 pp | [+0.4 pp, +4.2 pp] | 0.020 | 1% |  |
| dihinh (Hoán Đổi) | 1648 | 413 | 402 | 93 | 82 | 25.1% | 24.4% | +0.7 pp | [-0.9 pp, +2.2 pp] | 0.450 | 50% |  |
| dinhthan (Đóng Băng) | 1619 | 411 | 399 | 244 | 232 | 25.4% | 24.6% | +0.7 pp | [-1.9 pp, +3.4 pp] | 0.614 | 3% |  |
| hoancot (Bán Đúng Giá) | 1622 | 413 | 413 | 0 | 0 | 25.5% | 25.5% | +0.0 pp | [-0.1 pp, +0.1 pp] | 1.000 | 46% |  |
| hoathach (Hóa Vàng) | 1602 | 408 | 390 | 44 | 26 | 25.5% | 24.3% | +1.1 pp | [+0.1 pp, +2.2 pp] | 0.041 | 19% |  |
| kimdan (Hoàn Tiền) | 1627 | 436 | 417 | 58 | 39 | 26.8% | 25.6% | +1.2 pp | [-0.0 pp, +2.4 pp] | 0.067 | 1% |  |
| mailo (Thu Phí Qua Đường) | 1638 | 534 | 399 | 176 | 41 | 32.6% | 24.4% | +8.2 pp | [+6.5 pp, +10.0 pp] | 0.000 | 17% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1620 | 420 | 395 | 94 | 69 | 25.9% | 24.4% | +1.5 pp | [-0.0 pp, +3.1 pp] | 0.060 | 55% |  |
| nhatban (Sưu Tầm Sinh Lời) | 1657 | 421 | 405 | 19 | 3 | 25.4% | 24.4% | +1.0 pp | [+0.4 pp, +1.5 pp] | 0.001 | 73% | HIGH |
| phongan (Khóa Kỹ Năng) | 1571 | 379 | 378 | 93 | 92 | 24.1% | 24.1% | +0.1 pp | [-1.6 pp, +1.8 pp] | 1.000 | 2% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1653 | 404 | 397 | 141 | 134 | 24.4% | 24.0% | +0.4 pp | [-1.5 pp, +2.4 pp] | 0.718 | 0% |  |
| sucdia (Đi Đường Tắt) | 1629 | 367 | 380 | 242 | 255 | 22.5% | 23.3% | -0.8 pp | [-3.5 pp, +1.9 pp] | 0.590 | 0% |  |
| tauhoa (Tăng Giá Thuê) | 1568 | 380 | 378 | 47 | 45 | 24.2% | 24.1% | +0.1 pp | [-1.1 pp, +1.3 pp] | 0.917 | 0% |  |
| thienco (Thần Xúc Xắc) | 1623 | 387 | 386 | 239 | 238 | 23.8% | 23.8% | +0.1 pp | [-2.6 pp, +2.7 pp] | 1.000 | 0% |  |
| thienhang (Lộc Trời) | 1621 | 393 | 383 | 13 | 3 | 24.2% | 23.6% | +0.6 pp | [+0.1 pp, +1.1 pp] | 0.021 | 72% |  |
| thoikhong (Đổi Vận) | 1587 | 571 | 403 | 276 | 108 | 36.0% | 25.4% | +10.6 pp | [+8.2 pp, +12.9 pp] | 0.000 | 9% | HIGH |
| tietlo (Chặn Lương) | 1659 | 381 | 372 | 87 | 78 | 23.0% | 22.4% | +0.5 pp | [-1.0 pp, +2.1 pp] | 0.534 | 0% |  |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 610 | 271 | 44.4% | [40.5%, 48.4%] | 24.5% | +20.0 pp | HIGH | 13503 | 22.14 | 100.0% |
| phoenix (Phượng Hoàng) | 622 | 193 | 31.0% | [27.5%, 34.8%] | 24.6% | +6.4 pp | HIGH | 2880 | 4.63 | 88.1% |
| avenger (Kẻ Báo Thù) | 613 | 190 | 31.0% | [27.5%, 34.8%] | 24.5% | +6.5 pp | HIGH | 4973 | 8.11 | 96.4% |
| robin (Hiệp Đạo) | 628 | 185 | 29.5% | [26.0%, 33.1%] | 25.0% | +4.4 pp |  | 1893 | 3.01 | 93.5% |
| dancer (Vũ Công) | 587 | 166 | 28.3% | [24.8%, 32.1%] | 25.5% | +2.8 pp |  | 587 | 1.00 | 100.0% |
| fairy (Cô Tiên) | 623 | 176 | 28.3% | [24.9%, 31.9%] | 25.5% | +2.8 pp |  | none (always-on modifier) | - | - |
| architect (Kiến Trúc Sư) | 617 | 170 | 27.6% | [24.2%, 31.2%] | 25.6% | +1.9 pp |  | 756 | 1.23 | 51.5% |
| mc (Siêu MC) | 652 | 174 | 26.7% | [23.4%, 30.2%] | 25.1% | +1.6 pp |  | none (always-on modifier) | - | - |
| boss (Ông Trùm) | 634 | 166 | 26.2% | [22.9%, 29.7%] | 25.3% | +0.9 pp |  | none (always-on modifier) | - | - |
| chef (Vua Bếp) | 687 | 178 | 25.9% | [22.8%, 29.3%] | 25.3% | +0.6 pp |  | none (always-on modifier) | - | - |
| robber (Kẻ Cướp) | 583 | 149 | 25.6% | [22.2%, 29.3%] | 24.8% | +0.8 pp |  | 1190 | 2.04 | 80.8% |
| cashier (Thu Ngân) | 624 | 158 | 25.3% | [22.1%, 28.9%] | 25.3% | +0.0 pp |  | 1217 | 1.95 | 82.7% |
| racer (Tay Đua) | 624 | 155 | 24.8% | [21.6%, 28.4%] | 24.8% | +0.0 pp |  | 4353 | 6.98 | 100.0% |
| hacker (Hacker) | 617 | 151 | 24.5% | [21.2%, 28.0%] | 24.8% | -0.4 pp |  | 404 | 0.65 | 48.3% |
| detective (Thám Tử) | 599 | 143 | 23.9% | [20.6%, 27.4%] | 25.3% | -1.4 pp |  | 369 | 0.62 | 48.7% |
| rich (Phú Bà) | 641 | 153 | 23.9% | [20.7%, 27.3%] | 25.5% | -1.6 pp |  | none (always-on modifier) | - | - |
| spy (Gián Điệp) | 633 | 151 | 23.9% | [20.7%, 27.3%] | 24.7% | -0.8 pp |  | 2197 | 3.47 | 95.9% |
| landlord (Chủ Đất) | 596 | 141 | 23.7% | [20.4%, 27.2%] | 25.1% | -1.5 pp |  | 709 | 1.19 | 65.6% |
| gambler (Thần Bài) | 639 | 151 | 23.6% | [20.5%, 27.1%] | 25.0% | -1.3 pp |  | 646 | 1.01 | 59.5% |
| collector (Nhà Sưu Tầm) | 610 | 144 | 23.6% | [20.4%, 27.1%] | 24.9% | -1.3 pp |  | 1217 | 2.00 | 78.5% |
| insurer (Người Bảo Hiểm) | 639 | 150 | 23.5% | [20.4%, 26.9%] | 25.4% | -1.9 pp |  | 2984 | 4.67 | 100.0% |
| monkey (Ngộ Không) | 604 | 140 | 23.2% | [20.0%, 26.7%] | 24.5% | -1.3 pp |  | 5759 | 9.53 | 99.8% |
| pilot (Phi Công) | 604 | 140 | 23.2% | [20.0%, 26.7%] | 24.9% | -1.8 pp |  | 1212 | 2.01 | 98.8% |
| partier (Dân Chơi) | 642 | 148 | 23.1% | [20.0%, 26.5%] | 24.8% | -1.8 pp |  | none (no step of its own) | - | - |
| diva (Nàng Thơ) | 628 | 144 | 22.9% | [19.8%, 26.4%] | 25.8% | -2.9 pp |  | none (always-on modifier) | - | - |
| tourist (Du Khách) | 640 | 141 | 22.0% | [19.0%, 25.4%] | 24.2% | -2.1 pp |  | none (always-on modifier) | - | - |
| wizard (Pháp Sư) | 632 | 135 | 21.4% | [18.3%, 24.7%] | 24.6% | -3.2 pp |  | 5058 | 8.00 | 100.0% |
| journalist (Nhà Báo) | 643 | 134 | 20.8% | [17.9%, 24.1%] | 24.5% | -3.7 pp |  | 2401 | 3.73 | 92.2% |
| charmer (Lãng Tử) | 609 | 125 | 20.5% | [17.5%, 23.9%] | 25.4% | -4.9 pp | LOW | 795 | 1.31 | 69.5% |
| lawyer (Luật Sư) | 591 | 120 | 20.3% | [17.3%, 23.7%] | 24.9% | -4.6 pp |  | 46 | 0.08 | 6.6% |
| investor (Nhà Đầu Tư) | 667 | 130 | 19.5% | [16.7%, 22.7%] | 25.3% | -5.9 pp | LOW | 75 | 0.11 | 9.9% |
| police (Cảnh Sát) | 662 | 128 | 19.3% | [16.5%, 22.5%] | 24.7% | -5.3 pp | LOW | 2034 | 3.07 | 90.3% |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 756 | 1.23 | 51.5% | 689520 | 912.1 |
| avenger | destroy | - | 2490 | 4.06 | 96.4% | 0 | 0.0 |
| avenger | revenge | money | 2483 | 4.05 | 96.4% | 1161320 | 467.7 |
| banker | interest | money | 13503 | 22.14 | 100.0% | 3549830 | 262.9 |
| cashier | tax-cut | money | 1217 | 1.95 | 82.7% | 489620 | 402.3 |
| charmer | free-rent | money | 795 | 1.31 | 69.5% | 544970 | 685.5 |
| collector | collect | money | 1217 | 2.00 | 78.5% | 305375 | 250.9 |
| dancer | reverse | - | 587 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 369 | 0.62 | 48.7% | 0 | 0.0 |
| gambler | rent-x2 | - | 646 | 1.01 | 59.5% | 0 | 0.0 |
| hacker | hack | - | 404 | 0.65 | 48.3% | 0 | 0.0 |
| insurer | premium | money | 2868 | 4.49 | 100.0% | 457505 | 159.5 |
| insurer | rescue | money | 116 | 0.18 | 18.2% | 148085 | 1276.6 |
| investor | free-level | - | 75 | 0.11 | 9.9% | 0 | 0.0 |
| journalist | news | money | 2180 | 3.39 | 91.8% | 218000 | 100.0 |
| journalist | scoop | money | 221 | 0.34 | 30.3% | 66300 | 300.0 |
| landlord | home-pay | money | 709 | 1.19 | 65.6% | 471400 | 664.9 |
| lawyer | fine | money | 46 | 0.08 | 6.6% | 13465 | 292.7 |
| monkey | double-pay | money | 5759 | 9.53 | 99.8% | 287950 | 50.0 |
| phoenix | burning | - | 2880 | 4.63 | 88.1% | 0 | 0.0 |
| pilot | fly-ticket | - | 1212 | 2.01 | 98.8% | 0 | 0.0 |
| police | arrest | - | 2034 | 3.07 | 90.3% | 0 | 0.0 |
| racer | boost | squares | 4353 | 6.98 | 100.0% | 30220 | 6.9 |
| robber | rob | money | 1190 | 2.04 | 80.8% | 612980 | 515.1 |
| robin | rob | money | 1893 | 3.01 | 93.5% | 913240 | 482.4 |
| spy | spy-draw | - | 2197 | 3.47 | 95.9% | 0 | 0.0 |
| wizard | plague | - | 5058 | 8.00 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

210 combinations seen, 210 with at least 5 finished games, 210 with at least 30 (tested, corrected z 4.03 over 882 rows of the three tables); most games for one combination 123, median 95; 3 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dihinh + kimdan | 123 | 45 | 36.6% | [28.6%, 45.4%] | 24.7% | +11.9 pp | [21.6%, 54.7%] |  |
| cuucung + hoathach | 118 | 27 | 22.9% | [16.2%, 31.2%] | 25.3% | -2.5 pp | [11.2%, 41.1%] |  |
| dihinh + phongtoa | 118 | 25 | 21.2% | [14.8%, 29.4%] | 25.7% | -4.5 pp | [10.0%, 39.3%] |  |
| bequan + thienhang | 116 | 30 | 25.9% | [18.8%, 34.5%] | 25.2% | +0.6 pp | [13.2%, 44.4%] |  |
| nguctrung + tietlo | 114 | 22 | 19.3% | [13.1%, 27.5%] | 24.7% | -5.4 pp | [8.7%, 37.6%] |  |
| bequan + dieuthu | 112 | 28 | 25.0% | [17.9%, 33.8%] | 25.4% | -0.4 pp | [12.4%, 43.9%] |  |
| dinhthan + hoancot | 112 | 24 | 21.4% | [14.8%, 29.9%] | 25.7% | -4.3 pp | [10.0%, 40.1%] |  |
| hoancot + thienco | 112 | 31 | 27.7% | [20.2%, 36.6%] | 27.0% | +0.7 pp | [14.3%, 46.7%] |  |
| dinhthan + nhatban | 111 | 29 | 26.1% | [18.9%, 35.0%] | 23.8% | +2.3 pp | [13.2%, 45.1%] |  |
| dihinh + nguctrung | 110 | 15 | 13.6% | [8.4%, 21.3%] | 25.2% | -11.5 pp | [5.2%, 31.5%] |  |
| diavong + phongtoa | 109 | 26 | 23.9% | [16.8%, 32.7%] | 24.7% | -0.9 pp | [11.5%, 42.9%] |  |
| hoancot + nguctrung | 108 | 27 | 25.0% | [17.8%, 33.9%] | 24.9% | +0.1 pp | [12.3%, 44.2%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

672 combinations seen, 672 with at least 5 finished games, 672 with at least 30 (tested, corrected z 4.03 over 882 rows of the three tables); most games for one combination 85, median 59; 11 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| investor + sucdia | 85 | 9 | 10.6% | [5.7%, 18.9%] | 24.8% | -14.2 pp | [3.1%, 30.7%] |  |
| journalist + kimdan | 81 | 15 | 18.5% | [11.6%, 28.3%] | 25.1% | -6.5 pp | [7.1%, 40.5%] |  |
| gambler + diavong | 80 | 16 | 20.0% | [12.7%, 30.0%] | 23.4% | -3.4 pp | [7.9%, 42.2%] |  |
| architect + mailo | 79 | 29 | 36.7% | [26.9%, 47.7%] | 24.7% | +12.0 pp | [19.0%, 59.0%] |  |
| journalist + mailo | 78 | 18 | 23.1% | [15.1%, 33.6%] | 24.3% | -1.2 pp | [9.6%, 45.8%] |  |
| wizard + bequan | 78 | 16 | 20.5% | [13.0%, 30.8%] | 23.2% | -2.7 pp | [8.1%, 43.1%] |  |
| boss + nguctrung | 77 | 20 | 26.0% | [17.5%, 36.7%] | 25.2% | +0.8 pp | [11.4%, 48.9%] |  |
| chef + tietlo | 77 | 20 | 26.0% | [17.5%, 36.7%] | 26.0% | -0.0 pp | [11.4%, 48.9%] |  |
| police + dihinh | 77 | 18 | 23.4% | [15.3%, 34.0%] | 26.0% | -2.6 pp | [9.8%, 46.3%] |  |
| avenger + dieuthu | 76 | 26 | 34.2% | [24.5%, 45.4%] | 26.1% | +8.1 pp | [16.9%, 57.1%] |  |
| banker + sucdia | 76 | 35 | 46.1% | [35.3%, 57.2%] | 25.9% | +20.2 pp | [25.8%, 67.7%] |  |
| phoenix + dinhthan | 76 | 25 | 32.9% | [23.4%, 44.1%] | 23.0% | +9.9 pp | [16.0%, 55.8%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

6398 combinations seen, 1200 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.03 over 882 rows of the three tables); most games for one combination 11, median 3; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect + mailo + tietlo | 11 | 3 | 27.3% | [9.7%, 56.6%] | 20.9% | +6.4 pp | - |  |
| diva + bequan + dinhthan | 10 | 6 | 60.0% | [31.3%, 83.2%] | 29.2% | +30.8 pp | - |  |
| diva + mailo + thienhang | 10 | 2 | 20.0% | [5.7%, 51.0%] | 23.2% | -3.2 pp | - |  |
| gambler + bequan + diavong | 10 | 1 | 10.0% | [1.8%, 40.4%] | 29.7% | -19.7 pp | - |  |
| insurer + cankhon + hoancot | 10 | 3 | 30.0% | [10.8%, 60.3%] | 34.0% | -4.0 pp | - |  |
| monkey + hoancot + sucdia | 10 | 1 | 10.0% | [1.8%, 40.4%] | 27.0% | -17.0 pp | - |  |
| pilot + nguctrung + thienco | 10 | 3 | 30.0% | [10.8%, 60.3%] | 26.0% | +4.0 pp | - |  |
| robin + nguctrung + sucdia | 10 | 2 | 20.0% | [5.7%, 51.0%] | 23.5% | -3.5 pp | - |  |
| boss + bequan + tietlo | 9 | 3 | 33.3% | [12.1%, 64.6%] | 22.0% | +11.3 pp | - |  |
| chef + diavong + phongan | 9 | 2 | 22.2% | [6.3%, 54.7%] | 26.3% | -4.1 pp | - |  |
| collector + nhatban + thienco | 9 | 5 | 55.6% | [26.7%, 81.1%] | 23.9% | +31.7 pp | - |  |
| dancer + dihinh + phongtoa | 9 | 3 | 33.3% | [12.1%, 64.6%] | 31.9% | +1.5 pp | - |  |

Top 12 by games; the CSV file has every listed row.
