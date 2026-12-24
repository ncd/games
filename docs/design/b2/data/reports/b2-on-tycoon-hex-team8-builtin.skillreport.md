# Skill and ability report: b2-on-tycoon-hex-team8-builtin

- Board `tycoon-hex`, base seed 24122602, players 8, round limit 25, Team Mode, bots built-in computer (Thường), picks drawn uniformly from every wired skill of the mode
- 4000 games (4000 finished); 48652 games replayed with one skill off (all per game); engine 14c1bf8d6b9a3bdc, balance 01ffd4af7482d91f, skills c3f73ccbce136cc2
- Rates come with a 95% Wilson interval; a flag uses 99%. Fair share = mean of 1 / players (Team Mode: 1 / teams) over the games the seats played. Win rates count finished games only.
- **Read with care.** The win rate of a skill is not its effect: the seat also has a character, another skill and a position. The paired lift is the effect of the skill (same game, only the skill removed from one seat). Note what it measures: the other seats keep their own skills, so for most seats it is "this skill against the same skill of an opponent being absent" at a table of skill holders, not "skill against no skill at all". 82 rows are looked at together: at 99% about 1 in 100 rows is flagged by chance. Pairs and trios are hints only (see their section). This is the bot's play, not a human's: a skill the bot does not use well shows as weak.

## Anomalies

Flags: win rate or paired lift whose 99% interval excludes the fair share / 0 (rows with at least 30 games, 30 pairs), a wired skill or ability that never fires, a skill picked too rarely to read; pair / trio rows (at least 30 games) whose interval, corrected for the number of rows tested, excludes the fair share (severity info).

- **warn** `skill-lift-high`: kimdan (Hoàn Tiền): paired lift +2.1 pp (503 wins with, 463 without, 1943 paired games), CI [+0.7 pp, +3.4 pp] excludes 0
- **warn** `skill-win-high`: mailo (Thu Phí Qua Đường): seats that picked it win 31.3% (828/2647), CI [29.0%, 33.6%] excludes the fair share 25.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: mailo (Thu Phí Qua Đường): paired lift +10.2 pp (641 wins with, 437 without, 2002 paired games), CI [+7.9 pp, +12.4 pp] excludes 0
- **warn** `skill-win-low`: sucdia (Đi Đường Tắt): seats that picked it win 20.9% (534/2550), CI [18.9%, 23.1%] excludes the fair share 25.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thienhang (Lộc Trời): paired lift +0.6 pp (480 wins with, 469 without, 1943 paired games), CI [+0.0 pp, +1.1 pp] excludes 0
- **warn** `skill-win-high`: thoikhong (Đổi Vận): seats that picked it win 29.5% (747/2530), CI [27.2%, 31.9%] excludes the fair share 25.0% (not a causal effect: see the lift)
- **warn** `skill-lift-high`: thoikhong (Đổi Vận): paired lift +6.5 pp (583 wins with, 458 without, 1931 paired games), CI [+3.6 pp, +9.3 pp] excludes 0
- **warn** `ability-win-high`: banker wins 41.7% (405/971), CI [37.7%, 45.8%] excludes the fair share 25.0%
- **warn** `ability-win-high`: robin wins 31.2% (323/1034), CI [27.7%, 35.1%] excludes the fair share 25.0%
- **warn** `ability-win-high`: robber wins 31.1% (305/982), CI [27.4%, 35.0%] excludes the fair share 25.0%
- **warn** `ability-win-high`: architect wins 31.0% (305/985), CI [27.3%, 34.9%] excludes the fair share 25.0%
- **warn** `ability-win-low`: police wins 21.4% (223/1043), CI [18.3%, 24.8%] excludes the fair share 25.0%
- **warn** `ability-win-low`: boss wins 21.1% (213/1008), CI [18.0%, 24.6%] excludes the fair share 25.0%
- **warn** `ability-win-low`: diva wins 20.9% (211/1010), CI [17.8%, 24.4%] excludes the fair share 25.0%
- **warn** `ability-win-low`: pilot wins 20.4% (197/968), CI [17.2%, 23.9%] excludes the fair share 25.0%
- **info** `combo-char-skill-high`: char-skill banker + tamhuu: 46.4% (45/97), CI [27.8%, 66.0%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + thoikhong: 54.9% (50/91), CI [34.6%, 73.8%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + tamlinh: 58.5% (48/82), CI [36.8%, 77.4%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill robber + mailo: 48.1% (38/79), CI [27.6%, 69.3%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + mailo: 53.2% (41/77), CI [31.6%, 73.7%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + nhatban: 47.1% (32/68), CI [25.5%, 69.8%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at
- **info** `combo-char-skill-high`: char-skill banker + phongtoa: 50.0% (32/64), CI [27.3%, 72.7%] at the corrected z 4.08 excludes the fair share 25.0%; one of 1100 rows tested in all three families, a hint to look at

## Skills: win rate of the seats that picked it

| Skill | In the pool | Picked | Finished | Wins | Win rate | 95% CI | Fair | Diff | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | yes | 2575 | 2575 | 636 | 24.7% | [23.1%, 26.4%] | 25.0% | -0.3 pp |  |
| cankhon (Phản Đòn) | yes | 2559 | 2559 | 638 | 24.9% | [23.3%, 26.6%] | 25.0% | -0.1 pp |  |
| cuucung (Miễn Trả Giá) | yes | 2517 | 2517 | 620 | 24.6% | [23.0%, 26.4%] | 25.0% | -0.4 pp |  |
| diavong (Thiên La Địa Võng) | yes | 2551 | 2551 | 616 | 24.1% | [22.5%, 25.8%] | 25.0% | -0.9 pp |  |
| dieuthu (Trộm Thẻ) | yes | 2583 | 2583 | 625 | 24.2% | [22.6%, 25.9%] | 25.0% | -0.8 pp |  |
| dihinh (Hoán Đổi) | yes | 2580 | 2580 | 630 | 24.4% | [22.8%, 26.1%] | 25.0% | -0.6 pp |  |
| dinhthan (Đóng Băng) | yes | 2571 | 2571 | 677 | 26.3% | [24.7%, 28.1%] | 25.0% | +1.3 pp |  |
| dongsinh (Viện Trợ Đồng Đội) | yes | 2604 | 2604 | 633 | 24.3% | [22.7%, 26.0%] | 25.0% | -0.7 pp |  |
| hoancot (Bán Đúng Giá) | yes | 2549 | 2549 | 619 | 24.3% | [22.7%, 26.0%] | 25.0% | -0.7 pp |  |
| hoathach (Hóa Vàng) | yes | 2591 | 2591 | 617 | 23.8% | [22.2%, 25.5%] | 25.0% | -1.2 pp |  |
| kimdan (Hoàn Tiền) | yes | 2586 | 2586 | 667 | 25.8% | [24.1%, 27.5%] | 25.0% | +0.8 pp |  |
| mailo (Thu Phí Qua Đường) | yes | 2647 | 2647 | 828 | 31.3% | [29.5%, 33.1%] | 25.0% | +6.3 pp | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | yes | 2559 | 2559 | 634 | 24.8% | [23.1%, 26.5%] | 25.0% | -0.2 pp |  |
| nhatban (Sưu Tầm Sinh Lời) | yes | 2463 | 2463 | 606 | 24.6% | [22.9%, 26.3%] | 25.0% | -0.4 pp |  |
| phongan (Khóa Kỹ Năng) | yes | 2558 | 2558 | 615 | 24.0% | [22.4%, 25.7%] | 25.0% | -1.0 pp |  |
| phongtoa (Phong Tỏa Đầu Tư) | yes | 2513 | 2513 | 648 | 25.8% | [24.1%, 27.5%] | 25.0% | +0.8 pp |  |
| songlong (Khiên Đồng Đội) | yes | 2564 | 2564 | 596 | 23.2% | [21.7%, 24.9%] | 25.0% | -1.8 pp |  |
| sucdia (Đi Đường Tắt) | yes | 2550 | 2550 | 534 | 20.9% | [19.4%, 22.6%] | 25.0% | -4.1 pp | LOW |
| tamhuu (Hội Quân) | yes | 2587 | 2587 | 641 | 24.8% | [23.2%, 26.5%] | 25.0% | -0.2 pp |  |
| tamlinh (Chia Lộc) | yes | 2521 | 2521 | 636 | 25.2% | [23.6%, 27.0%] | 25.0% | +0.2 pp |  |
| tauhoa (Tăng Giá Thuê) | yes | 2574 | 2574 | 653 | 25.4% | [23.7%, 27.1%] | 25.0% | +0.4 pp |  |
| thienco (Thần Xúc Xắc) | yes | 2560 | 2560 | 664 | 25.9% | [24.3%, 27.7%] | 25.0% | +0.9 pp |  |
| thienhang (Lộc Trời) | yes | 2521 | 2521 | 606 | 24.0% | [22.4%, 25.7%] | 25.0% | -1.0 pp |  |
| thoikhong (Đổi Vận) | yes | 2530 | 2530 | 747 | 29.5% | [27.8%, 31.3%] | 25.0% | +4.5 pp | HIGH |
| tietlo (Chặn Lương) | yes | 2587 | 2587 | 614 | 23.7% | [22.1%, 25.4%] | 25.0% | -1.3 pp |  |

## Skills: what they did (telemetry of the seats that picked them)

| Skill | Picked | Use | Trigger | Blocked | Wasted | Use / pick | Trigger / pick | Picks that did something | Value / use | Value / trigger |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 2575 | 1177 | 117 | 0 | 0 | 0.46 | 0.05 | 45.7% | 0.0 | 141.0 |
| cankhon (Phản Đòn) | 2559 | 2341 | 558 | 0 | 0 | 0.91 | 0.22 | 91.5% | 0.0 | 0.0 |
| cuucung (Miễn Trả Giá) | 2517 | 2516 | 76 | 0 | 0 | 1.00 | 0.03 | 100.0% | 0.0 | 202.1 |
| diavong (Thiên La Địa Võng) | 2551 | 2550 | 1387 | 0 | 0 | 1.00 | 0.54 | 100.0% | 0.0 | 4.9 |
| dieuthu (Trộm Thẻ) | 2583 | 2583 | 0 | 429 | 0 | 1.00 | 0.00 | 100.0% | 0.8 | - |
| dihinh (Hoán Đổi) | 2580 | 703 | 0 | 95 | 0 | 0.27 | 0.00 | 27.2% | 0.0 | - |
| dinhthan (Đóng Băng) | 2571 | 2557 | 2395 | 248 | 0 | 0.99 | 0.93 | 99.5% | 0.0 | 0.0 |
| dongsinh (Viện Trợ Đồng Đội) | 2604 | 0 | 1064 | 0 | 0 | 0.00 | 0.41 | 40.9% | - | 234.2 |
| hoancot (Bán Đúng Giá) | 2549 | 0 | 1111 | 0 | 0 | 0.00 | 0.44 | 43.6% | - | 34.5 |
| hoathach (Hóa Vàng) | 2591 | 1655 | 0 | 0 | 0 | 0.64 | 0.00 | 63.9% | 150.0 | - |
| kimdan (Hoàn Tiền) | 2586 | 0 | 5171 | 0 | 0 | 0.00 | 2.00 | 100.0% | - | 180.3 |
| mailo (Thu Phí Qua Đường) | 2647 | 0 | 54170 | 0 | 0 | 0.00 | 20.46 | 87.0% | - | 117.6 |
| nguctrung (Vượt Ngục Bỏ Trốn) | 2559 | 1386 | 0 | 0 | 0 | 0.54 | 0.00 | 43.6% | 1.8 | - |
| nhatban (Sưu Tầm Sinh Lời) | 2463 | 0 | 201 | 0 | 0 | 0.00 | 0.08 | 8.0% | - | 132.4 |
| phongan (Khóa Kỹ Năng) | 2558 | 2553 | 0 | 135 | 0 | 1.00 | 0.00 | 99.8% | 0.0 | - |
| phongtoa (Phong Tỏa Đầu Tư) | 2513 | 2513 | 1597 | 226 | 2 | 1.00 | 0.64 | 100.0% | 0.0 | 0.0 |
| songlong (Khiên Đồng Đội) | 2564 | 2359 | 1366 | 0 | 0 | 0.92 | 0.53 | 92.2% | 0.0 | 0.0 |
| sucdia (Đi Đường Tắt) | 2550 | 2550 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 1.4 | - |
| tamhuu (Hội Quân) | 2587 | 137 | 0 | 0 | 0 | 0.05 | 0.00 | 5.3% | 17.4 | - |
| tamlinh (Chia Lộc) | 2521 | 0 | 23371 | 0 | 0 | 0.00 | 9.27 | 99.6% | - | 36.9 |
| tauhoa (Tăng Giá Thuê) | 2574 | 2574 | 2303 | 269 | 0 | 1.00 | 0.89 | 100.0% | 0.0 | 85.7 |
| thienco (Thần Xúc Xắc) | 2560 | 2560 | 0 | 0 | 0 | 1.00 | 0.00 | 100.0% | 0.4 | - |
| thienhang (Lộc Trời) | 2521 | 0 | 777 | 0 | 0 | 0.00 | 0.31 | 27.4% | - | 498.2 |
| thoikhong (Đổi Vận) | 2530 | 5806 | 0 | 0 | 0 | 2.29 | 0.00 | 90.7% | 0.0 | - |
| tietlo (Chặn Lương) | 2587 | 2587 | 2269 | 486 | 5 | 1.00 | 0.88 | 100.0% | 0.0 | 162.1 |

Value = money or squares the user gained (and foes lost) per event, as the engine reports it; 0 means the skill reports no value. A passive that "never triggers" has 0 triggers and 0 uses; Use / pick and Trigger / pick are per seat that picked it.

## Skills: paired lift (skill on - skill off, same game)

| Skill | Paired games | Wins on | Wins off | Only on | Only off | Rate on | Rate off | Lift | 95% CI | p (McNemar) | Same game | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| bequan (Ẩn Thân) | 1972 | 478 | 470 | 74 | 66 | 24.2% | 23.8% | +0.4 pp | [-0.8 pp, +1.6 pp] | 0.554 | 46% |  |
| cankhon (Phản Đòn) | 1914 | 484 | 478 | 68 | 62 | 25.3% | 25.0% | +0.3 pp | [-0.9 pp, +1.5 pp] | 0.661 | 6% |  |
| cuucung (Miễn Trả Giá) | 1896 | 459 | 457 | 23 | 21 | 24.2% | 24.1% | +0.1 pp | [-0.6 pp, +0.8 pp] | 0.880 | 0% |  |
| diavong (Thiên La Địa Võng) | 1964 | 484 | 455 | 191 | 162 | 24.6% | 23.2% | +1.5 pp | [-0.4 pp, +3.4 pp] | 0.136 | 0% |  |
| dieuthu (Trộm Thẻ) | 1965 | 468 | 445 | 163 | 140 | 23.8% | 22.6% | +1.2 pp | [-0.6 pp, +2.9 pp] | 0.206 | 0% |  |
| dihinh (Hoán Đổi) | 1948 | 479 | 472 | 95 | 88 | 24.6% | 24.2% | +0.4 pp | [-1.0 pp, +1.7 pp] | 0.657 | 55% |  |
| dinhthan (Đóng Băng) | 1971 | 515 | 490 | 329 | 304 | 26.1% | 24.9% | +1.3 pp | [-1.2 pp, +3.8 pp] | 0.340 | 1% |  |
| dongsinh (Viện Trợ Đồng Đội) | 1974 | 474 | 477 | 12 | 15 | 24.0% | 24.2% | -0.2 pp | [-0.7 pp, +0.4 pp] | 0.701 | 59% |  |
| hoancot (Bán Đúng Giá) | 1930 | 458 | 460 | 0 | 2 | 23.7% | 23.8% | -0.1 pp | [-0.3 pp, +0.1 pp] | 0.500 | 57% |  |
| hoathach (Hóa Vàng) | 1966 | 466 | 467 | 29 | 30 | 23.7% | 23.8% | -0.1 pp | [-0.8 pp, +0.7 pp] | 1.000 | 31% |  |
| kimdan (Hoàn Tiền) | 1943 | 503 | 463 | 72 | 32 | 25.9% | 23.8% | +2.1 pp | [+1.0 pp, +3.1 pp] | 0.000 | 0% | HIGH |
| mailo (Thu Phí Qua Đường) | 2002 | 641 | 437 | 265 | 61 | 32.0% | 21.8% | +10.2 pp | [+8.5 pp, +11.9 pp] | 0.000 | 12% | HIGH |
| nguctrung (Vượt Ngục Bỏ Trốn) | 1950 | 479 | 465 | 117 | 103 | 24.6% | 23.8% | +0.7 pp | [-0.8 pp, +2.2 pp] | 0.381 | 57% |  |
| nhatban (Sưu Tầm Sinh Lời) | 1894 | 472 | 470 | 3 | 1 | 24.9% | 24.8% | +0.1 pp | [-0.1 pp, +0.3 pp] | 0.625 | 92% |  |
| phongan (Khóa Kỹ Năng) | 1950 | 468 | 481 | 120 | 133 | 24.0% | 24.7% | -0.7 pp | [-2.3 pp, +0.9 pp] | 0.451 | 0% |  |
| phongtoa (Phong Tỏa Đầu Tư) | 1933 | 508 | 509 | 174 | 175 | 26.3% | 26.3% | -0.1 pp | [-1.9 pp, +1.8 pp] | 1.000 | 0% |  |
| songlong (Khiên Đồng Đội) | 1932 | 446 | 447 | 87 | 88 | 23.1% | 23.1% | -0.1 pp | [-1.4 pp, +1.3 pp] | 1.000 | 5% |  |
| sucdia (Đi Đường Tắt) | 1936 | 415 | 461 | 296 | 342 | 21.4% | 23.8% | -2.4 pp | [-4.9 pp, +0.2 pp] | 0.075 | 0% |  |
| tamhuu (Hội Quân) | 1947 | 475 | 469 | 40 | 34 | 24.4% | 24.1% | +0.3 pp | [-0.6 pp, +1.2 pp] | 0.561 | 81% |  |
| tamlinh (Chia Lộc) | 1926 | 496 | 482 | 42 | 28 | 25.8% | 25.0% | +0.7 pp | [-0.1 pp, +1.6 pp] | 0.120 | 1% |  |
| tauhoa (Tăng Giá Thuê) | 1948 | 488 | 472 | 62 | 46 | 25.1% | 24.2% | +0.8 pp | [-0.2 pp, +1.9 pp] | 0.149 | 0% |  |
| thienco (Thần Xúc Xắc) | 1961 | 509 | 468 | 335 | 294 | 26.0% | 23.9% | +2.1 pp | [-0.4 pp, +4.6 pp] | 0.111 | 0% |  |
| thienhang (Lộc Trời) | 1943 | 480 | 469 | 13 | 2 | 24.7% | 24.1% | +0.6 pp | [+0.2 pp, +1.0 pp] | 0.007 | 73% | HIGH |
| thoikhong (Đổi Vận) | 1931 | 583 | 458 | 292 | 167 | 30.2% | 23.7% | +6.5 pp | [+4.3 pp, +8.6 pp] | 0.000 | 8% | HIGH |
| tietlo (Chặn Lương) | 1956 | 464 | 454 | 95 | 85 | 23.7% | 23.2% | +0.5 pp | [-0.8 pp, +1.9 pp] | 0.502 | 0% |  |

Paired games = lift games finished on both sides. Only on / only off = games the focal seat won on one side only (the McNemar counts). Same game = share of pairs whose whole step log came out the same; the log contains the own steps of the skill, so a skill that acted at least once always differs and 0% is normal for active skills (a high share means the skill rarely acted). The focal seat is the lowest seat that holds the skill; another seat holding the same skill keeps it on both sides.

## Character abilities: win rate and events

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Flag | Events | Events / game | Games with an event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 971 | 405 | 41.7% | [38.6%, 44.8%] | 25.0% | +16.7 pp | HIGH | 21687 | 22.33 | 100.0% |
| robin (Hiệp Đạo) | 1034 | 323 | 31.2% | [28.5%, 34.1%] | 25.0% | +6.2 pp | HIGH | 3601 | 3.48 | 98.5% |
| robber (Kẻ Cướp) | 982 | 305 | 31.1% | [28.2%, 34.0%] | 25.0% | +6.1 pp | HIGH | 3584 | 3.65 | 95.2% |
| architect (Kiến Trúc Sư) | 985 | 305 | 31.0% | [28.2%, 33.9%] | 25.0% | +6.0 pp | HIGH | 2337 | 2.37 | 75.0% |
| fairy (Cô Tiên) | 1019 | 277 | 27.2% | [24.5%, 30.0%] | 25.0% | +2.2 pp |  | none (always-on modifier) | - | - |
| wizard (Pháp Sư) | 1008 | 265 | 26.3% | [23.7%, 29.1%] | 25.0% | +1.3 pp |  | 7892 | 7.83 | 100.0% |
| hacker (Hacker) | 1042 | 272 | 26.1% | [23.5%, 28.9%] | 25.0% | +1.1 pp |  | 692 | 0.66 | 48.8% |
| partier (Dân Chơi) | 979 | 254 | 25.9% | [23.3%, 28.8%] | 25.0% | +0.9 pp |  | none (no step of its own) | - | - |
| insurer (Người Bảo Hiểm) | 1028 | 264 | 25.7% | [23.1%, 28.4%] | 25.0% | +0.7 pp |  | 4705 | 4.58 | 100.0% |
| mc (Siêu MC) | 988 | 253 | 25.6% | [23.0%, 28.4%] | 25.0% | +0.6 pp |  | none (always-on modifier) | - | - |
| investor (Nhà Đầu Tư) | 1054 | 267 | 25.3% | [22.8%, 28.0%] | 25.0% | +0.3 pp |  | 70 | 0.07 | 6.3% |
| racer (Tay Đua) | 978 | 247 | 25.3% | [22.6%, 28.1%] | 25.0% | +0.3 pp |  | 6822 | 6.98 | 100.0% |
| collector (Nhà Sưu Tầm) | 998 | 249 | 24.9% | [22.4%, 27.7%] | 25.0% | -0.1 pp |  | 2226 | 2.23 | 81.2% |
| cashier (Thu Ngân) | 973 | 241 | 24.8% | [22.2%, 27.6%] | 25.0% | -0.2 pp |  | 3319 | 3.41 | 97.3% |
| gambler (Thần Bài) | 1019 | 249 | 24.4% | [21.9%, 27.2%] | 25.0% | -0.6 pp |  | 1222 | 1.20 | 66.3% |
| chef (Vua Bếp) | 1016 | 246 | 24.2% | [21.7%, 26.9%] | 25.0% | -0.8 pp |  | none (always-on modifier) | - | - |
| lawyer (Luật Sư) | 969 | 234 | 24.1% | [21.6%, 26.9%] | 25.0% | -0.9 pp |  | 11 | 0.01 | 1.1% |
| journalist (Nhà Báo) | 1052 | 249 | 23.7% | [21.2%, 26.3%] | 25.0% | -1.3 pp |  | 6294 | 5.98 | 99.7% |
| dancer (Vũ Công) | 961 | 227 | 23.6% | [21.0%, 26.4%] | 25.0% | -1.4 pp |  | 961 | 1.00 | 100.0% |
| rich (Phú Bà) | 1009 | 238 | 23.6% | [21.1%, 26.3%] | 25.0% | -1.4 pp |  | none (always-on modifier) | - | - |
| phoenix (Phượng Hoàng) | 952 | 224 | 23.5% | [20.9%, 26.3%] | 25.0% | -1.5 pp |  | 2969 | 3.12 | 78.2% |
| detective (Thám Tử) | 964 | 223 | 23.1% | [20.6%, 25.9%] | 25.0% | -1.9 pp |  | 592 | 0.61 | 46.7% |
| charmer (Lãng Tử) | 996 | 229 | 23.0% | [20.5%, 25.7%] | 25.0% | -2.0 pp |  | 1500 | 1.51 | 77.8% |
| spy (Gián Điệp) | 985 | 225 | 22.8% | [20.3%, 25.6%] | 25.0% | -2.2 pp |  | 3569 | 3.62 | 96.3% |
| landlord (Chủ Đất) | 1009 | 226 | 22.4% | [19.9%, 25.1%] | 25.0% | -2.6 pp |  | 823 | 0.82 | 53.1% |
| avenger (Kẻ Báo Thù) | 1004 | 222 | 22.1% | [19.7%, 24.8%] | 25.0% | -2.9 pp |  | 8704 | 8.67 | 99.2% |
| tourist (Du Khách) | 1020 | 225 | 22.1% | [19.6%, 24.7%] | 25.0% | -2.9 pp |  | none (always-on modifier) | - | - |
| monkey (Ngộ Không) | 976 | 212 | 21.7% | [19.2%, 24.4%] | 25.0% | -3.3 pp |  | 9125 | 9.35 | 99.9% |
| police (Cảnh Sát) | 1043 | 223 | 21.4% | [19.0%, 24.0%] | 25.0% | -3.6 pp | LOW | 5213 | 5.00 | 98.7% |
| boss (Ông Trùm) | 1008 | 213 | 21.1% | [18.7%, 23.8%] | 25.0% | -3.9 pp | LOW | none (always-on modifier) | - | - |
| diva (Nàng Thơ) | 1010 | 211 | 20.9% | [18.5%, 23.5%] | 25.0% | -4.1 pp | LOW | none (always-on modifier) | - | - |
| pilot (Phi Công) | 968 | 197 | 20.4% | [17.9%, 23.0%] | 25.0% | -4.6 pp | LOW | 1920 | 1.98 | 98.7% |

Events are the steps the abilities leave in the game (a robbery, a free level, a pull, ...): see the next table. The always-on modifiers (salary, prices, rent, start cash) leave no step, so their row has win rate only.

## Character abilities: events by kind

| Character | Event | Unit | Count | Per game | Games with it | Value | Value / event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| architect | pull | money | 2337 | 2.37 | 75.0% | 2399010 | 1026.5 |
| avenger | destroy | - | 4356 | 4.34 | 99.2% | 0 | 0.0 |
| avenger | revenge | money | 4348 | 4.33 | 99.2% | 2078940 | 478.1 |
| banker | interest | money | 21687 | 22.33 | 100.0% | 7148080 | 329.6 |
| cashier | tax-cut | money | 3319 | 3.41 | 97.3% | 1351690 | 407.3 |
| charmer | free-rent | money | 1500 | 1.51 | 77.8% | 1253280 | 835.5 |
| collector | collect | money | 2226 | 2.23 | 81.2% | 564125 | 253.4 |
| dancer | reverse | - | 961 | 1.00 | 100.0% | 0 | 0.0 |
| detective | tax-free | - | 592 | 0.61 | 46.7% | 0 | 0.0 |
| gambler | rent-x2 | - | 1222 | 1.20 | 66.3% | 0 | 0.0 |
| hacker | hack | - | 692 | 0.66 | 48.8% | 0 | 0.0 |
| insurer | premium | money | 4528 | 4.40 | 100.0% | 1273155 | 281.2 |
| insurer | rescue | money | 177 | 0.17 | 17.2% | 191220 | 1080.3 |
| investor | free-level | - | 70 | 0.07 | 6.3% | 0 | 0.0 |
| journalist | news | money | 5872 | 5.58 | 99.7% | 587200 | 100.0 |
| journalist | scoop | money | 422 | 0.40 | 34.2% | 126600 | 300.0 |
| landlord | home-pay | money | 823 | 0.82 | 53.1% | 624950 | 759.4 |
| lawyer | fine | money | 11 | 0.01 | 1.1% | 3300 | 300.0 |
| monkey | double-pay | money | 9125 | 9.35 | 99.9% | 456250 | 50.0 |
| phoenix | burning | - | 2969 | 3.12 | 78.2% | 0 | 0.0 |
| pilot | fly-ticket | - | 1920 | 1.98 | 98.7% | 0 | 0.0 |
| police | arrest | - | 5213 | 5.00 | 98.7% | 0 | 0.0 |
| racer | boost | squares | 6822 | 6.98 | 100.0% | 47307 | 6.9 |
| robber | rob | money | 3584 | 3.65 | 95.2% | 2170690 | 605.7 |
| robin | rob | money | 3601 | 3.48 | 98.5% | 2579360 | 716.3 |
| spy | spy-draw | - | 3569 | 3.62 | 96.3% | 0 | 0.0 |
| wizard | plague | - | 7892 | 7.83 | 100.0% | 0 | 0.0 |

## Pairs and trios

A seat holds two skills, so a pair is its two picks, a trio is its character with both. Rows need 30 finished games to be tested; all rows tested are corrected together (Bonferroni, family-wise 5%), so the interval is wide and few rows can be flagged. The correction is one Bonferroni over every row tested in the three tables together (family-wise error 5%; the rows share the same seats, so it is conservative). A flag is a hint to look at with more games, not a finding. Seats of one Team Mode team are not independent, so intervals there are a little too narrow. Pairs / trios have no paired lift.

### Pairs of skills (the two picks of a seat)

300 combinations seen, 300 with at least 5 finished games, 300 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 137, median 106; 0 flagged.

| Skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dinhthan + mailo | 137 | 51 | 37.2% | [29.6%, 45.6%] | 25.0% | +12.2 pp | [22.6%, 54.6%] |  |
| bequan + diavong | 132 | 27 | 20.5% | [14.5%, 28.1%] | 25.0% | -4.5 pp | [9.9%, 37.7%] |  |
| kimdan + tauhoa | 129 | 35 | 27.1% | [20.2%, 35.4%] | 25.0% | +2.1 pp | [14.5%, 45.0%] |  |
| bequan + thienhang | 128 | 39 | 30.5% | [23.2%, 38.9%] | 25.0% | +5.5 pp | [16.9%, 48.5%] |  |
| dieuthu + kimdan | 128 | 26 | 20.3% | [14.3%, 28.1%] | 25.0% | -4.7 pp | [9.7%, 37.8%] |  |
| sucdia + tauhoa | 127 | 29 | 22.8% | [16.4%, 30.9%] | 25.0% | -2.2 pp | [11.4%, 40.6%] |  |
| dieuthu + tauhoa | 126 | 33 | 26.2% | [19.3%, 34.5%] | 25.0% | +1.2 pp | [13.7%, 44.2%] |  |
| cankhon + hoathach | 125 | 29 | 23.2% | [16.7%, 31.3%] | 25.0% | -1.8 pp | [11.5%, 41.1%] |  |
| dieuthu + dihinh | 125 | 22 | 17.6% | [11.9%, 25.2%] | 25.0% | -7.4 pp | [7.8%, 35.0%] |  |
| mailo + tamhuu | 125 | 43 | 34.4% | [26.6%, 43.1%] | 25.0% | +9.4 pp | [19.9%, 52.6%] |  |
| cuucung + dongsinh | 124 | 29 | 23.4% | [16.8%, 31.6%] | 25.0% | -1.6 pp | [11.6%, 41.4%] |  |
| phongan + sucdia | 124 | 20 | 16.1% | [10.7%, 23.6%] | 25.0% | -8.9 pp | [6.9%, 33.4%] |  |

Top 12 by games; the CSV file has every listed row.

### Character with one skill

800 combinations seen, 800 with at least 5 finished games, 800 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 112, median 80; 7 flagged.

| Character + skill | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| fairy + dongsinh | 112 | 30 | 26.8% | [19.5%, 35.7%] | 25.0% | +1.8 pp | [13.6%, 46.0%] |  |
| diva + tamlinh | 106 | 20 | 18.9% | [12.6%, 27.4%] | 25.0% | -6.1 pp | [8.1%, 38.1%] |  |
| collector + thienhang | 104 | 23 | 22.1% | [15.2%, 31.0%] | 25.0% | -2.9 pp | [10.1%, 41.8%] |  |
| investor + hoathach | 104 | 27 | 26.0% | [18.5%, 35.1%] | 25.0% | +1.0 pp | [12.7%, 45.9%] |  |
| journalist + mailo | 104 | 29 | 27.9% | [20.2%, 37.2%] | 25.0% | +2.9 pp | [14.0%, 47.9%] |  |
| insurer + mailo | 102 | 30 | 29.4% | [21.4%, 38.9%] | 25.0% | +4.4 pp | [15.0%, 49.6%] |  |
| journalist + nguctrung | 101 | 32 | 31.7% | [23.4%, 41.3%] | 25.0% | +6.7 pp | [16.6%, 52.0%] |  |
| spy + mailo | 101 | 29 | 28.7% | [20.8%, 38.2%] | 25.0% | +3.7 pp | [14.4%, 49.0%] |  |
| architect + dinhthan | 99 | 40 | 40.4% | [31.3%, 50.3%] | 25.0% | +15.4 pp | [23.1%, 60.4%] |  |
| gambler + dieuthu | 99 | 18 | 18.2% | [11.8%, 26.9%] | 25.0% | -6.8 pp | [7.4%, 38.1%] |  |
| journalist + hoathach | 99 | 20 | 20.2% | [13.5%, 29.2%] | 25.0% | -4.8 pp | [8.7%, 40.3%] |  |
| police + nguctrung | 99 | 20 | 20.2% | [13.5%, 29.2%] | 25.0% | -4.8 pp | [8.7%, 40.3%] |  |

Top 12 by games; the CSV file has every listed row.

### Trios (character with both picks)

9281 combinations seen, 2315 with at least 5 finished games, 0 with at least 30 (tested, corrected z 4.08 over 1100 rows of the three tables); most games for one combination 12, median 3; 0 flagged.

| Character + skills | Games | Wins | Win rate | 95% CI | Fair | Diff | Corrected CI | Flag |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| cashier + cankhon + phongan | 12 | 4 | 33.3% | [13.8%, 60.9%] | 25.0% | +8.3 pp | - |  |
| chef + nhatban + thoikhong | 12 | 4 | 33.3% | [13.8%, 60.9%] | 25.0% | +8.3 pp | - |  |
| pilot + sucdia + tauhoa | 12 | 2 | 16.7% | [4.7%, 44.8%] | 25.0% | -8.3 pp | - |  |
| architect + dongsinh + hoancot | 11 | 3 | 27.3% | [9.7%, 56.6%] | 25.0% | +2.3 pp | - |  |
| chef + cuucung + hoathach | 11 | 4 | 36.4% | [15.2%, 64.6%] | 25.0% | +11.4 pp | - |  |
| journalist + cankhon + songlong | 11 | 4 | 36.4% | [15.2%, 64.6%] | 25.0% | +11.4 pp | - |  |
| monkey + hoancot + thienhang | 11 | 3 | 27.3% | [9.7%, 56.6%] | 25.0% | +2.3 pp | - |  |
| racer + dinhthan + mailo | 11 | 7 | 63.6% | [35.4%, 84.8%] | 25.0% | +38.6 pp | - |  |
| spy + hoancot + nhatban | 11 | 3 | 27.3% | [9.7%, 56.6%] | 25.0% | +2.3 pp | - |  |
| tourist + mailo + thoikhong | 11 | 4 | 36.4% | [15.2%, 64.6%] | 25.0% | +11.4 pp | - |  |
| boss + bequan + nhatban | 10 | 4 | 40.0% | [16.8%, 68.7%] | 25.0% | +15.0 pp | - |  |
| cashier + dinhthan + thienhang | 10 | 2 | 20.0% | [5.7%, 51.0%] | 25.0% | -5.0 pp | - |  |

Top 12 by games; the CSV file has every listed row.
