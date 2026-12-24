# Balance report: b2-off-tycoon2-square-team4

- Board `tycoon2:square`, base seed 24122601, players 4, round limit 25, cash `luck`
- Run complete: 4000 of 4000 games recorded, commit d8e09b6f (dirty), engine 5496c13360071f9f, balance 01ffd4af7482d91f
- 4000 games: 4000 finished (1998 decided, 2002 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `round-limit`: 50.0% of the finished games ran to the round limit (more than 50.0%): games are rarely decided
- **warn** `char-win-high`: wizard wins 68.7% (362/527), CI [63.3%, 73.6%] excludes the fair share 50.0%
- **warn** `char-win-high`: phoenix wins 60.7% (297/489), CI [54.9%, 66.2%] excludes the fair share 50.0%
- **warn** `char-win-high`: avenger wins 60.4% (307/508), CI [54.7%, 65.9%] excludes the fair share 50.0%
- **warn** `char-win-high`: banker wins 56.9% (275/483), CI [51.1%, 62.6%] excludes the fair share 50.0%
- **warn** `char-win-low`: investor wins 44.0% (223/507), CI [38.4%, 49.7%] excludes the fair share 50.0%
- **warn** `char-win-low`: partier wins 44.0% (219/498), CI [38.4%, 49.7%] excludes the fair share 50.0%
- **warn** `char-win-low`: diva wins 43.2% (203/470), CI [37.4%, 49.1%] excludes the fair share 50.0%
- **warn** `char-win-low`: chef wins 42.4% (222/524), CI [36.9%, 48.0%] excludes the fair share 50.0%
- **info** `short-games`: 1 short game(s) (<= 4 rounds or < 6.0): index 1370

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 2002 | 50.0% | 26.0 |
| last | 888 | 22.2% | 20.6 |
| landmark | 630 | 15.8% | 21.5 |
| groups | 367 | 9.2% | 19.3 |
| tour | 93 | 2.3% | 16.1 |
| row | 20 | 0.5% | 19.6 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 4000 | 23.2 | [23.1, 23.3] | 26.0 | 18.0 | 26.0 | 4 | 26 |
| Turns | 4000 | 97.1 | [96.6, 97.6] | 101.0 | 74.0 | 113.0 | 18 | 136 |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 4000 | 2049 | 51.2% | [49.7%, 52.8%] | 50.0% | +1.2 pp | 23.5% |
| 1 | 4000 | 1951 | 48.8% | [47.2%, 50.3%] | 50.0% | -1.2 pp | 24.4% |
| 2 | 4000 | 2049 | 51.2% | [49.7%, 52.8%] | 50.0% | +1.2 pp | 24.4% |
| 3 | 4000 | 1951 | 48.8% | [47.2%, 50.3%] | 50.0% | -1.2 pp | 25.2% |

## Team Mode

4000 finished team games. A seat wins when its team wins, so the seat and character rates above use the fair share 1 / teams. Team 0 plays first (turn order bias). `Team out` = both members bankrupt.

| Players / team | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt | Team out |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 / 0 | 4000 | 2049 | 51.2% | [49.7%, 52.8%] | 50.0% | +1.2 pp | - | 10.9% |
| 4 / 1 | 4000 | 1951 | 48.8% | [47.2%, 50.3%] | 50.0% | -1.2 pp | - | 11.3% |

| Players | Teams | Games | At round limit | Mean margin at the limit |
| --- | ---: | ---: | ---: | ---: |
| 4 | 2 | 4000 | 50.0% | 9587 |

Margin = combined net worth of the winning team minus the best other team, games that ran to the round limit only.

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| wizard (Pháp Sư) | 527 | 362 | 68.7% | [64.6%, 72.5%] | 50.0% | +18.7 pp | 14.8% |
| phoenix (Phượng Hoàng) | 489 | 297 | 60.7% | [56.3%, 65.0%] | 50.0% | +10.7 pp | 13.9% |
| avenger (Kẻ Báo Thù) | 508 | 307 | 60.4% | [56.1%, 64.6%] | 50.0% | +10.4 pp | 17.5% |
| banker (Chủ Ngân Hàng) | 483 | 275 | 56.9% | [52.5%, 61.3%] | 50.0% | +6.9 pp | 16.8% |
| hacker (Hacker) | 510 | 279 | 54.7% | [50.4%, 59.0%] | 50.0% | +4.7 pp | 23.7% |
| dancer (Vũ Công) | 483 | 261 | 54.0% | [49.6%, 58.4%] | 50.0% | +4.0 pp | 23.6% |
| fairy (Cô Tiên) | 483 | 261 | 54.0% | [49.6%, 58.4%] | 50.0% | +4.0 pp | 16.4% |
| racer (Tay Đua) | 532 | 279 | 52.4% | [48.2%, 56.7%] | 50.0% | +2.4 pp | 25.0% |
| robin (Hiệp Đạo) | 526 | 270 | 51.3% | [47.1%, 55.6%] | 50.0% | +1.3 pp | 20.9% |
| boss (Ông Trùm) | 514 | 260 | 50.6% | [46.3%, 54.9%] | 50.0% | +0.6 pp | 23.7% |
| pilot (Phi Công) | 483 | 244 | 50.5% | [46.1%, 55.0%] | 50.0% | +0.5 pp | 20.5% |
| robber (Kẻ Cướp) | 487 | 246 | 50.5% | [46.1%, 54.9%] | 50.0% | +0.5 pp | 24.8% |
| landlord (Chủ Đất) | 513 | 258 | 50.3% | [46.0%, 54.6%] | 50.0% | +0.3 pp | 25.0% |
| insurer (Người Bảo Hiểm) | 509 | 252 | 49.5% | [45.2%, 53.8%] | 50.0% | -0.5 pp | 14.7% |
| gambler (Thần Bài) | 479 | 236 | 49.3% | [44.8%, 53.7%] | 50.0% | -0.7 pp | 27.8% |
| monkey (Ngộ Không) | 487 | 237 | 48.7% | [44.3%, 53.1%] | 50.0% | -1.3 pp | 33.5% |
| charmer (Lãng Tử) | 485 | 235 | 48.5% | [44.0%, 52.9%] | 50.0% | -1.5 pp | 23.7% |
| architect (Kiến Trúc Sư) | 492 | 236 | 48.0% | [43.6%, 52.4%] | 50.0% | -2.0 pp | 28.9% |
| spy (Gián Điệp) | 503 | 241 | 47.9% | [43.6%, 52.3%] | 50.0% | -2.1 pp | 28.4% |
| mc (Siêu MC) | 530 | 252 | 47.5% | [43.3%, 51.8%] | 50.0% | -2.5 pp | 19.2% |
| collector (Nhà Sưu Tầm) | 470 | 222 | 47.2% | [42.8%, 51.8%] | 50.0% | -2.8 pp | 27.2% |
| rich (Phú Bà) | 513 | 242 | 47.2% | [42.9%, 51.5%] | 50.0% | -2.8 pp | 25.3% |
| journalist (Nhà Báo) | 471 | 220 | 46.7% | [42.2%, 51.2%] | 50.0% | -3.3 pp | 23.4% |
| cashier (Thu Ngân) | 502 | 233 | 46.4% | [42.1%, 50.8%] | 50.0% | -3.6 pp | 25.3% |
| detective (Thám Tử) | 525 | 243 | 46.3% | [42.1%, 50.6%] | 50.0% | -3.7 pp | 29.3% |
| police (Cảnh Sát) | 484 | 224 | 46.3% | [41.9%, 50.7%] | 50.0% | -3.7 pp | 29.1% |
| lawyer (Luật Sư) | 516 | 237 | 45.9% | [41.7%, 50.2%] | 50.0% | -4.1 pp | 28.5% |
| tourist (Du Khách) | 497 | 224 | 45.1% | [40.8%, 49.5%] | 50.0% | -4.9 pp | 26.4% |
| investor (Nhà Đầu Tư) | 507 | 223 | 44.0% | [39.7%, 48.3%] | 50.0% | -6.0 pp | 31.0% |
| partier (Dân Chơi) | 498 | 219 | 44.0% | [39.7%, 48.4%] | 50.0% | -6.0 pp | 30.5% |
| diva (Nàng Thơ) | 470 | 203 | 43.2% | [38.8%, 47.7%] | 50.0% | -6.8 pp | 34.3% |
| chef (Vua Bếp) | 524 | 222 | 42.4% | [38.2%, 46.6%] | 50.0% | -7.6 pp | 27.5% |

## Bankruptcies

Mean 0.97 per game; 71.2% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 1154 | 28.8% |
| 1 | 1804 | 45.1% |
| 2 | 1032 | 25.8% |
| 3 | 10 | 0.3% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 407894 | 101.97 | 1.050 |
| dice | 388392 | 97.10 | 1.000 |
| build | 132677 | 33.17 | 0.342 |
| offer | 101016 | 25.25 | 0.260 |
| pay | 98709 | 24.68 | 0.254 |
| norent | 53946 | 13.49 | 0.139 |
| home | 43213 | 10.80 | 0.111 |
| tourUp | 42143 | 10.54 | 0.109 |
| takeoverOffer | 37816 | 9.45 | 0.097 |
| card | 36024 | 9.01 | 0.093 |
| takeover | 26319 | 6.58 | 0.068 |
| interest | 21398 | 5.35 | 0.055 |
| sell | 21217 | 5.30 | 0.055 |
| buyTour | 21198 | 5.30 | 0.055 |
| debt | 21140 | 5.29 | 0.054 |
| skip | 19496 | 4.87 | 0.050 |
| festival | 15939 | 3.98 | 0.041 |
| island | 15276 | 3.82 | 0.039 |
| noCash | 14881 | 3.72 | 0.038 |
| busStop | 14673 | 3.67 | 0.038 |
| festOffer | 14285 | 3.57 | 0.037 |
| busGo | 14130 | 3.53 | 0.036 |
| free | 14029 | 3.51 | 0.036 |
| event | 13915 | 3.48 | 0.036 |
| luck | 12842 | 3.21 | 0.033 |
