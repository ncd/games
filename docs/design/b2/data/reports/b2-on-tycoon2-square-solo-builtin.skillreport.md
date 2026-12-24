# Skill and ability report: b2-on-tycoon2-square-solo-builtin

- Board `tycoon2:square`, base seed 24122602, players 2-4, round limit 25, Solo, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 5000 games (5000 finished); 27042 games replayed with one skill off (all per game); engine 6576dea3c2873600, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 74 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-lift-high`: cankhon (Phản Đòn): paired lift +2.4 pp (436 wins with, 405 without, 1267 paired games), CI [+0.5 pp, +4.4 pp] excludes 0
- **warn** `skill-win-low`: dihinh (Hoán Đổi): seats that picked it win 30.2% (437/1449), CI [27.1%, 33.3%] excludes the fair share 33.4% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: dinhthan (Đóng Băng): paired lift +4.5 pp (451 wins with, 394 without, 1260 paired games), CI [+0.1 pp, +8.9 pp] excludes 0
- **warn** `skill-lift-high`: kimdan (Hoàn Tiền): paired lift +3.4 pp (458 wins with, 413 without, 1310 paired games), CI [+1.2 pp, +5.7 pp] excludes 0
- **warn** `skill-win-high`: mailo (Thu Phí Qua Đường): seats that picked it win 37.0% (544/1472), CI [33.8%, 40.2%] excludes the fair share 33.2% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +7.3 pp (495 wins with, 400 without, 1307 paired games), CI [+4.8 pp, +9.7 pp] excludes 0
- **warn** `skill-lift-high`: nguctrung (Vượt Ngục Bỏ Trốn): paired lift +3.2 pp (458 wins with, 418 without, 1250 paired games), CI [+0.9 pp, +5.5 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 29.0% (416/1433), CI [26.0%, 32.2%] excludes the fair share 33.6% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thienco (Thần Xúc Xắc): paired lift +5.2 pp (473 wins with, 405 without, 1313 paired games), CI [+0.9 pp, +9.4 pp] excludes 0
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 45.5% (629/1382), CI [42.1%, 49.0%] excludes the fair share 33.3% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +15.4 pp (582 wins with, 387 without, 1263 paired games), CI [+11.4 pp, +19.4 pp] excludes 0
- **warn** `skill-lift-high`: tietlo (Chặn Lương): paired lift +3.4 pp (461 wins with, 417 without, 1312 paired games), CI [+0.3 pp, +6.4 pp] excludes 0
- **warn** `ability-win-high`: phoenix wins 49.0% (232/473), CI [43.2%, 54.9%] excludes the fair share 34.0%
- **warn** `ability-win-high`: banker wins 47.9% (223/466), CI [42.0%, 53.8%] excludes the fair share 33.4%
- **warn** `ability-win-high`: avenger wins 44.5% (198/445), CI [38.6%, 50.6%] excludes the fair share 32.9%
- **warn** `ability-win-high`: wizard wins 41.1% (194/472), CI [35.4%, 47.0%] excludes the fair share 32.4%
- **warn** `ability-win-high`: mc wins 40.7% (202/496), CI [35.2%, 46.5%] excludes the fair share 33.1%
- **warn** `ability-win-high`: pilot wins 39.1% (174/445), CI [33.3%, 45.2%] excludes the fair share 33.2%
- **warn** `ability-win-low`: police wins 24.8% (119/480), CI [20.1%, 30.2%] excludes the fair share 33.2%
- **warn** `ability-win-low`: investor wins 24.2% (123/508), CI [19.7%, 29.4%] excludes the fair share 32.8%
- **info** `combo-pair-high`: pair thoikhong + tietlo: 56.8% (42/74), CI [34.5%, 76.6%] at the corrected z 4.02 excludes the fair share 33.4%; one of 876 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + thoikhong: 62.7% (32/51), CI [35.7%, 83.6%] at the corrected z 4.02 excludes the fair share 32.2%; one of 876 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 1460 | 1460 | 465 | 31.8% | [29.5%, 34.3%] | 33.7% | -1.9 pp |  |
| cankhon (Phản Đòn) | yes | 1409 | 1409 | 465 | 33.0% | [30.6%, 35.5%] | 33.1% | -0.1 pp |  |
| cuucung (Miễn Trả Giá) | yes | 1447 | 1447 | 454 | 31.4% | [29.0%, 33.8%] | 33.6% | -2.2 pp |  |
| diavong (Thiên La Địa Võng) | yes | 1398 | 1398 | 447 | 32.0% | [29.6%, 34.5%] | 33.3% | -1.3 pp |  |
| dieuthu (Trộm Thẻ) | yes | 1469 | 1469 | 468 | 31.9% | [29.5%, 34.3%] | 33.4% | -1.5 pp |  |
| dihinh (Hoán Đổi) | yes | 1449 | 1449 | 437 | 30.2% | [27.9%, 32.6%] | 33.4% | -3.2 pp | LOW |
| dinhthan (Đóng Băng) | yes | 1395 | 1395 | 493 | 35.3% | [32.9%, 37.9%] | 33.1% | +2.3 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| hoancot (Bán Đúng Giá) | yes | 1439 | 1439 | 467 | 32.5% | [30.1%, 34.9%] | 33.3% | -0.9 pp |  |
| hoathach (Hóa Vàng) | yes | 1406 | 1406 | 462 | 32.9% | [30.5%, 35.4%] | 33.6% | -0.7 pp |  |
| kimdan (Hoàn Tiền) | yes | 1446 | 1446 | 499 | 34.5% | [32.1%, 37.0%] | 33.0% | +1.5 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 1472 | 1472 | 544 | 37.0% | [34.5%, 39.5%] | 33.2% | +3.7 pp | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 1375 | 1375 | 491 | 35.7% | [33.2%, 38.3%] | 33.6% | +2.2 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 1455 | 1455 | 452 | 31.1% | [28.7%, 33.5%] | 33.4% | -2.4 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 1380 | 1380 | 421 | 30.5% | [28.1%, 33.0%] | 33.5% | -2.9 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 1461 | 1461 | 483 | 33.1% | [30.7%, 35.5%] | 33.4% | -0.3 pp |  |
| songlong (Khiên Đồng Đội) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| sucdia (Đi Đường Tắt) | yes | 1433 | 1433 | 416 | 29.0% | [26.7%, 31.4%] | 33.6% | -4.6 pp | LOW |
| tamhuu (Hội Quân) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| tamlinh (Chia Lộc) | no (other mode / --skills) | 0 | 0 | 0 | - | - | - | - |  |
| tauhoa (Tăng Giá Thuê) | yes | 1343 | 1343 | 438 | 32.6% | [30.2%, 35.2%] | 33.2% | -0.5 pp |  |
| thienco (Thần Xúc Xắc) | yes | 1454 | 1454 | 515 | 35.4% | [33.0%, 37.9%] | 33.4% | +2.0 pp |  |
| thienhang (Lộc Trời) | yes | 1464 | 1464 | 454 | 31.0% | [28.7%, 33.4%] | 33.0% | -1.9 pp |  |
| thoikhong (Đổi Vận) | yes | 1382 | 1382 | 629 | 45.5% | [42.9%, 48.1%] | 33.3% | +12.2 pp | HIGH |
| tietlo (Chặn Lương) | yes | 1461 | 1461 | 500 | 34.2% | [31.8%, 36.7%] | 33.2% | +1.1 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1460 | 1137 | 35 | 0 | 0 | 0.78 | 0.02 | 77.9% | 0.0 | 104.3 |
| cankhon (Phản Đòn) | 1409 | 959 | 395 | 0 | 0 | 0.68 | 0.28 | 68.1% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 1447 | 1447 | 13 | 0 | 0 | 1.00 | 0.01 | 100.0% | 0.0 | 115.4 |
| diavong (Thiên La Địa Võng) | 1398 | 1398 | 429 | 0 | 0 | 1.00 | 0.31 | 100.0% | 0.0 | 4.9 |
| dieuthu (Trộm Thẻ) | 1469 | 1423 | 0 | 103 | 0 | 0.97 | 0.00 | 96.9% | 0.9 | - |
| dihinh (Hoán Đổi) | 1449 | 588 | 0 | 38 | 0 | 0.41 | 0.00 | 40.6% | 0.0 | - |
| dinhthan (Đóng Băng) | 1395 | 1346 | 1345 | 55 | 0 | 0.96 | 0.96 | 96.5% | 0.0 | 0.0 |
| hoancot (Bán Đúng Giá) | 1439 | 0 | 948 | 0 | 0 | 0.00 | 0.66 | 65.9% | - | 41.1 |
| hoathach (Hóa Vàng) | 1406 | 1280 | 0 | 0 | 0 | 0.91 | 0.00 | 91.0% | 100.0 | - |
| kimdan (Hoàn Tiền) | 1446 | 0 | 2768 | 0 | 0 | 0.00 | 1.91 | 97.7% | - | 157.0 |
| mailo (Thu Phí Qua Đường) | 1472 | 0 | 8583 | 0 | 0 | 0.00 | 5.83 | 71.7% | - | 128.6 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1375 | 618 | 0 | 0 | 0 | 0.45 | 0.00 | 37.3% | 1.7 | - |
| nhatban (Sưu Tầm Sinh Lời) | 1455 | 0 | 1558 | 0 | 0 | 0.00 | 1.07 | 66.0% | - | 91.0 |
| phongan (Khóa Kỹ Năng) | 1380 | 1276 | 0 | 21 | 0 | 0.92 | 0.00 | 92.5% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 1461 | 1461 | 1248 | 48 | 3 | 1.00 | 0.85 | 100.0% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 1433 | 1433 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.2 | - |
| tauhoa (Tăng Giá Thuê) | 1343 | 1343 | 1313 | 0 | 0 | 1.00 | 0.98 | 100.0% | 0.0 | 94.8 |
| thienco (Thần Xúc Xắc) | 1454 | 1452 | 0 | 0 | 0 | 1.00 | 0.00 | 99.9% | 0.5 | - |
| thienhang (Lộc Trời) | 1464 | 0 | 239 | 0 | 0 | 0.00 | 0.16 | 15.8% | - | 227.1 |
| thoikhong (Đổi Vận) | 1382 | 3924 | 0 | 0 | 0 | 2.84 | 0.00 | 93.1% | 0.0 | - |
| tietlo (Chặn Lương) | 1461 | 1461 | 1458 | 130 | 3 | 1.00 | 1.00 | 100.0% | 0.0 | 162.2 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1320 | 421 | 436 | 111 | 126 | 31.9% | 33.0% | -1.1 pp | [-3.4 pp, +1.1 pp] | 0.363 | 20% |  |
| cankhon (Phản Đòn) | 1267 | 436 | 405 | 64 | 33 | 34.4% | 32.0% | +2.4 pp | [+0.9 pp, +4.0 pp] | 0.002 | 30% | HIGH |
| cuucung (Miễn Trả Giá) | 1316 | 406 | 404 | 9 | 7 | 30.9% | 30.7% | +0.2 pp | [-0.5 pp, +0.8 pp] | 0.804 | 0% |  |
| diavong (Thiên La Địa Võng) | 1246 | 412 | 393 | 79 | 60 | 33.1% | 31.5% | +1.5 pp | [-0.3 pp, +3.4 pp] | 0.127 | 0% |  |
| dieuthu (Trộm Thẻ) | 1305 | 410 | 402 | 110 | 102 | 31.4% | 30.8% | +0.6 pp | [-1.6 pp, +2.8 pp] | 0.631 | 3% |  |
| dihinh (Hoán Đổi) | 1309 | 392 | 385 | 88 | 81 | 29.9% | 29.4% | +0.5 pp | [-1.4 pp, +2.5 pp] | 0.645 | 49% |  |
| dinhthan (Đóng Băng) | 1260 | 451 | 394 | 260 | 203 | 35.8% | 31.3% | +4.5 pp | [+1.2 pp, +7.9 pp] | 0.009 | 3% | HIGH |
| hoancot (Bán Đúng Giá) | 1289 | 422 | 422 | 0 | 0 | 32.7% | 32.7% | +0.0 pp | [-0.1 pp, +0.1 pp] | 1.000 | 34% |  |
| hoathach (Hóa Vàng) | 1279 | 417 | 395 | 60 | 38 | 32.6% | 30.9% | +1.7 pp | [+0.2 pp, +3.2 pp] | 0.033 | 9% |  |
| kimdan (Hoàn Tiền) | 1310 | 458 | 413 | 88 | 43 | 35.0% | 31.5% | +3.4 pp | [+1.7 pp, +5.1 pp] | 0.000 | 2% | HIGH |
| mailo (Thu Phí Qua Đường) | 1307 | 495 | 400 | 128 | 33 | 37.9% | 30.6% | +7.3 pp | [+5.4 pp, +9.1 pp] | 0.000 | 28% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1250 | 458 | 418 | 84 | 44 | 36.6% | 33.4% | +3.2 pp | [+1.4 pp, +5.0 pp] | 0.001 | 62% | HIGH |
| nhatban (Sưu Tầm Sinh Lời) | 1316 | 408 | 393 | 36 | 21 | 31.0% | 29.9% | +1.1 pp | [+0.0 pp, +2.3 pp] | 0.063 | 34% |  |
| phongan (Khóa Kỹ Năng) | 1256 | 393 | 389 | 70 | 66 | 31.3% | 31.0% | +0.3 pp | [-1.5 pp, +2.1 pp] | 0.797 | 6% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1310 | 439 | 431 | 163 | 155 | 33.5% | 32.9% | +0.6 pp | [-2.1 pp, +3.3 pp] | 0.695 | 0% |  |
| sucdia (Đi Đường Tắt) | 1284 | 376 | 395 | 212 | 231 | 29.3% | 30.8% | -1.5 pp | [-4.7 pp, +1.7 pp] | 0.392 | 0% |  |
| tauhoa (Tăng Giá Thuê) | 1221 | 402 | 398 | 65 | 61 | 32.9% | 32.6% | +0.3 pp | [-1.5 pp, +2.1 pp] | 0.789 | 0% |  |
| thienco (Thần Xúc Xắc) | 1313 | 473 | 405 | 272 | 204 | 36.0% | 30.8% | +5.2 pp | [+1.9 pp, +8.4 pp] | 0.002 | 0% | HIGH |
| thienhang (Lộc Trời) | 1309 | 407 | 412 | 2 | 7 | 31.1% | 31.5% | -0.4 pp | [-0.8 pp, +0.1 pp] | 0.180 | 84% |  |
| thoikhong (Đổi Vận) | 1263 | 582 | 387 | 301 | 106 | 46.1% | 30.6% | +15.4 pp | [+12.4 pp, +18.4 pp] | 0.000 | 7% | HIGH |
| tietlo (Chặn Lương) | 1312 | 461 | 417 | 141 | 97 | 35.1% | 31.8% | +3.4 pp | [+1.1 pp, +5.6 pp] | 0.005 | 0% | HIGH |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| phoenix (Phượng Hoàng) | 473 | 232 | 49.0% | [44.6%, 53.5%] | 34.0% | +15.0 pp | HIGH | 2372 | 5.01 | 93.4% |
| banker (Chủ Ngân Hàng) | 466 | 223 | 47.9% | [43.4%, 52.4%] | 33.4% | +14.4 pp | HIGH | 9368 | 20.10 | 100.0% |
| avenger (Kẻ Báo Thù) | 445 | 198 | 44.5% | [39.9%, 49.1%] | 32.9% | +11.6 pp | HIGH | 2480 | 5.57 | 88.1% |
| wizard (Pháp Sư) | 472 | 194 | 41.1% | [36.8%, 45.6%] | 32.4% | +8.7 pp | HIGH | 4798 | 10.17 | 100.0% |
| mc (Siêu MC) | 496 | 202 | 40.7% | [36.5%, 45.1%] | 33.1% | +7.6 pp | HIGH | none (always-on modifier) | - | - |
| pilot (Phi Công) | 445 | 174 | 39.1% | [34.7%, 43.7%] | 33.2% | +5.9 pp | HIGH | 1031 | 2.32 | 98.9% |
| boss (Ông Trùm) | 471 | 168 | 35.7% | [31.5%, 40.1%] | 33.3% | +2.4 pp |  | none (always-on modifier) | - | - |
| charmer (Lãng Tử) | 464 | 163 | 35.1% | [30.9%, 39.6%] | 33.5% | +1.6 pp |  | 412 | 0.89 | 57.5% |
| robin (Hiệp Đạo) | 475 | 164 | 34.5% | [30.4%, 38.9%] | 33.4% | +1.1 pp |  | 1427 | 3.00 | 89.3% |
| fairy (Cô Tiên) | 462 | 157 | 34.0% | [29.8%, 38.4%] | 33.5% | +0.4 pp |  | none (always-on modifier) | - | - |
| chef (Vua Bếp) | 497 | 166 | 33.4% | [29.4%, 37.7%] | 33.4% | -0.0 pp |  | none (always-on modifier) | - | - |
| partier (Dân Chơi) | 493 | 163 | 33.1% | [29.1%, 37.3%] | 33.7% | -0.6 pp |  | none (no step of its own) | - | - |
| rich (Phú Bà) | 480 | 157 | 32.7% | [28.7%, 37.0%] | 33.5% | -0.7 pp |  | none (always-on modifier) | - | - |
| monkey (Ngộ Không) | 417 | 136 | 32.6% | [28.3%, 37.3%] | 33.7% | -1.1 pp |  | 3638 | 8.72 | 100.0% |
| hacker (Hacker) | 474 | 153 | 32.3% | [28.2%, 36.6%] | 33.3% | -1.0 pp |  | 259 | 0.55 | 39.9% |
| gambler (Thần Bài) | 484 | 156 | 32.2% | [28.2%, 36.5%] | 33.1% | -0.9 pp |  | 370 | 0.76 | 49.6% |
| racer (Tay Đua) | 459 | 144 | 31.4% | [27.3%, 35.8%] | 34.5% | -3.1 pp |  | 3194 | 6.96 | 100.0% |
| lawyer (Luật Sư) | 447 | 140 | 31.3% | [27.2%, 35.8%] | 34.3% | -3.0 pp |  | 71 | 0.16 | 13.0% |
| architect (Kiến Trúc Sư) | 486 | 152 | 31.3% | [27.3%, 35.5%] | 34.2% | -2.9 pp |  | 309 | 0.64 | 37.4% |
| dancer (Vũ Công) | 448 | 140 | 31.3% | [27.1%, 35.7%] | 33.0% | -1.7 pp |  | 448 | 1.00 | 100.0% |
| insurer (Người Bảo Hiểm) | 497 | 155 | 31.2% | [27.3%, 35.4%] | 32.9% | -1.7 pp |  | 2682 | 5.40 | 100.0% |
| robber (Kẻ Cướp) | 428 | 133 | 31.1% | [26.9%, 35.6%] | 32.8% | -1.8 pp |  | 642 | 1.50 | 71.0% |
| landlord (Chủ Đất) | 470 | 143 | 30.4% | [26.4%, 34.7%] | 32.7% | -2.3 pp |  | 715 | 1.52 | 72.3% |
| spy (Gián Điệp) | 462 | 139 | 30.1% | [26.1%, 34.4%] | 33.1% | -3.0 pp |  | 968 | 2.10 | 87.7% |
| tourist (Du Khách) | 458 | 136 | 29.7% | [25.7%, 34.0%] | 33.2% | -3.5 pp |  | none (always-on modifier) | - | - |
| detective (Thám Tử) | 455 | 133 | 29.2% | [25.2%, 33.6%] | 33.7% | -4.5 pp |  | 371 | 0.82 | 58.0% |
| diva (Nàng Thơ) | 502 | 144 | 28.7% | [24.9%, 32.8%] | 33.6% | -4.9 pp |  | none (always-on modifier) | - | - |
| journalist (Nhà Báo) | 465 | 133 | 28.6% | [24.7%, 32.9%] | 33.0% | -4.4 pp |  | 988 | 2.12 | 83.0% |
| collector (Nhà Sưu Tầm) | 452 | 129 | 28.5% | [24.6%, 32.9%] | 33.5% | -5.0 pp |  | 830 | 1.84 | 67.5% |
| cashier (Thu Ngân) | 468 | 131 | 28.0% | [24.1%, 32.2%] | 32.6% | -4.6 pp |  | 715 | 1.53 | 77.8% |
| police (Cảnh Sát) | 480 | 119 | 24.8% | [21.1%, 28.8%] | 33.2% | -8.4 pp | LOW | 969 | 2.02 | 80.6% |
| investor (Nhà Đầu Tư) | 508 | 123 | 24.2% | [20.7%, 28.1%] | 32.8% | -8.6 pp | LOW | 107 | 0.21 | 18.3% |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 309 | 0.64 | 37.4% | 217680 | 704.5 |
| avenger | destroy | - | 1241 | 2.79 | 88.1% | 0 | 0.0 |
| avenger | revenge | money | 1239 | 2.78 | 88.1% | 552990 | 446.3 |
| banker | interest | money | 9368 | 20.10 | 100.0% | 1311540 | 140.0 |
| cashier | tax-cut | money | 715 | 1.53 | 77.8% | 211170 | 295.3 |
| charmer | free-rent | money | 412 | 0.89 | 57.5% | 291660 | 707.9 |
| collector | collect | money | 830 | 1.84 | 67.5% | 169125 | 203.8 |
| dancer | reverse | - | 448 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 371 | 0.82 | 58.0% | 0 | 0.0 |
| gambler | rent-x2 | - | 370 | 0.76 | 49.6% | 0 | 0.0 |
| hacker | hack | - | 259 | 0.55 | 39.9% | 0 | 0.0 |
| insurer | premium | money | 2555 | 5.14 | 100.0% | 262560 | 102.8 |
| insurer | rescue | money | 127 | 0.26 | 25.6% | 176735 | 1391.6 |
| investor | free-level | - | 107 | 0.21 | 18.3% | 0 | 0.0 |
| journalist | news | money | 876 | 1.88 | 82.6% | 87600 | 100.0 |
| journalist | scoop | money | 112 | 0.24 | 22.8% | 33600 | 300.0 |
| landlord | home-pay | money | 715 | 1.52 | 72.3% | 430990 | 602.8 |
| lawyer | fine | money | 71 | 0.16 | 13.0% | 20200 | 284.5 |
| monkey | double-pay | money | 3638 | 8.72 | 100.0% | 181900 | 50.0 |
| phoenix | burning | - | 2372 | 5.01 | 93.4% | 0 | 0.0 |
| pilot | fly-ticket | - | 1031 | 2.32 | 98.9% | 0 | 0.0 |
| police | arrest | - | 969 | 2.02 | 80.6% | 0 | 0.0 |
| racer | boost | squares | 3194 | 6.96 | 100.0% | 22324 | 7.0 |
| robber | rob | money | 642 | 1.50 | 71.0% | 173340 | 270.0 |
| robin | rob | money | 1427 | 3.00 | 89.3% | 360710 | 252.8 |
| spy | spy-draw | - | 968 | 2.10 | 87.7% | 0 | 0.0 |
| wizard | plague | - | 4798 | 10.17 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

210 combinations seen, 210 with at least 5 finished games, 210 with at least 30 (tested, corrected z 4.02 over 876 rows of the three tables); most games for one combination 98, median 71; 1 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dieuthu + mailo | 98 | 34 | 34.7% | [26.0%, 44.5%] | 32.7% | +2.0 pp | [18.8%, 54.9%] |  |
| dihinh + phongtoa | 95 | 32 | 33.7% | [25.0%, 43.7%] | 33.2% | +0.5 pp | [17.9%, 54.3%] |  |
| cuucung + hoathach | 93 | 24 | 25.8% | [18.0%, 35.5%] | 32.9% | -7.1 pp | [12.2%, 46.6%] |  |
| hoancot + thienco | 93 | 39 | 41.9% | [32.4%, 52.1%] | 36.7% | +5.2 pp | [24.1%, 62.2%] |  |
| bequan + dieuthu | 90 | 26 | 28.9% | [20.5%, 39.0%] | 34.6% | -5.7 pp | [14.1%, 50.1%] |  |
| bequan + phongtoa | 90 | 32 | 35.6% | [26.4%, 45.9%] | 33.8% | +1.8 pp | [18.9%, 56.6%] |  |
| kimdan + thoikhong | 88 | 41 | 46.6% | [36.5%, 56.9%] | 33.5% | +13.1 pp | [27.4%, 66.8%] |  |
| dinhthan + hoancot | 87 | 30 | 34.5% | [25.3%, 44.9%] | 33.6% | +0.9 pp | [17.9%, 55.9%] |  |
| kimdan + sucdia | 87 | 27 | 31.0% | [22.3%, 41.4%] | 32.6% | -1.5 pp | [15.4%, 52.6%] |  |
| dihinh + kimdan | 85 | 29 | 34.1% | [24.9%, 44.7%] | 32.5% | +1.6 pp | [17.5%, 55.8%] |  |
| nguctrung + tietlo | 85 | 31 | 36.5% | [27.0%, 47.1%] | 33.4% | +3.0 pp | [19.3%, 58.0%] |  |
| dinhthan + nhatban | 84 | 20 | 23.8% | [16.0%, 33.9%] | 33.0% | -9.2 pp | [10.4%, 45.7%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

672 combinations seen, 672 with at least 5 finished games, 666 with at least 30 (tested, corrected z 4.02 over 876 rows of the three tables); most games for one combination 66, median 45; 1 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| pilot + cuucung | 66 | 20 | 30.3% | [20.6%, 42.2%] | 34.3% | -4.0 pp | [13.4%, 55.0%] |  |
| hacker + phongtoa | 62 | 27 | 43.5% | [31.9%, 55.9%] | 34.1% | +9.4 pp | [22.3%, 67.5%] |  |
| police + dihinh | 62 | 12 | 19.4% | [11.4%, 30.9%] | 34.1% | -14.8 pp | [6.6%, 44.8%] |  |
| chef + dinhthan | 61 | 27 | 44.3% | [32.5%, 56.7%] | 33.2% | +11.1 pp | [22.7%, 68.2%] |  |
| fairy + nhatban | 61 | 13 | 21.3% | [12.9%, 33.1%] | 31.8% | -10.5 pp | [7.6%, 47.0%] |  |
| mc + thienhang | 61 | 26 | 42.6% | [31.0%, 55.1%] | 31.1% | +11.5 pp | [21.5%, 66.9%] |  |
| phoenix + thienhang | 61 | 33 | 54.1% | [41.7%, 66.0%] | 34.0% | +20.1 pp | [30.4%, 76.1%] |  |
| rich + thienhang | 61 | 23 | 37.7% | [26.6%, 50.3%] | 35.0% | +2.7 pp | [17.9%, 62.6%] |  |
| insurer + thienco | 60 | 23 | 38.3% | [27.1%, 51.0%] | 30.6% | +7.8 pp | [18.3%, 63.4%] |  |
| investor + sucdia | 60 | 11 | 18.3% | [10.6%, 29.9%] | 33.8% | -15.4 pp | [6.0%, 44.1%] |  |
| wizard + bequan | 60 | 21 | 35.0% | [24.2%, 47.6%] | 32.5% | +2.5 pp | [16.0%, 60.4%] |  |
| boss + nguctrung | 59 | 21 | 35.6% | [24.6%, 48.3%] | 34.0% | +1.6 pp | [16.3%, 61.1%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

6018 combinations seen, 498 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.02 over 876 rows of the three tables); most games for one combination 9, median 2; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| diva + mailo + thienhang | 9 | 2 | 22.2% | [6.3%, 54.7%] | 28.7% | -6.5 pp | - |  |
| landlord + sucdia + tauhoa | 9 | 3 | 33.3% | [12.1%, 64.6%] | 32.4% | +0.9 pp | - |  |
| diva + bequan + dinhthan | 8 | 1 | 12.5% | [2.2%, 47.1%] | 38.5% | -26.0 pp | - |  |
| diva + kimdan + tietlo | 8 | 2 | 25.0% | [7.1%, 59.1%] | 30.2% | -5.2 pp | - |  |
| hacker + diavong + nguctrung | 8 | 2 | 25.0% | [7.1%, 59.1%] | 33.3% | -8.3 pp | - |  |
| landlord + dinhthan + hoathach | 8 | 1 | 12.5% | [2.2%, 47.1%] | 28.1% | -15.6 pp | - |  |
| spy + kimdan + thienco | 8 | 3 | 37.5% | [13.7%, 69.4%] | 34.4% | +3.1 pp | - |  |
| boss + cuucung + hoathach | 7 | 3 | 42.9% | [15.8%, 75.0%] | 33.3% | +9.5 pp | - |  |
| boss + dihinh + thoikhong | 7 | 1 | 14.3% | [2.6%, 51.3%] | 35.7% | -21.4 pp | - |  |
| cashier + cuucung + phongan | 7 | 4 | 57.1% | [25.0%, 84.2%] | 33.3% | +23.8 pp | - |  |
| charmer + dinhthan + thienco | 7 | 3 | 42.9% | [15.8%, 75.0%] | 29.8% | +13.1 pp | - |  |
| charmer + hoancot + thienhang | 7 | 2 | 28.6% | [8.2%, 64.1%] | 36.9% | -8.3 pp | - |  |

Top 12 by games; the CSV file has every listed row.
