# Balance report: b2-off-tycoon-hex-team4

- Board `tycoon-hex`, base seed 24122601, players 4, round limit 25, cash `luck`
- Run complete: 4000 of 4000 games recorded, commit d8e09b6f (dirty), engine 11565743e41556dc, balance 01ffd4af7482d91f
- 4000 games: 4000 finished (837 decided, 3163 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `round-limit`: 79.1% of the finished games ran to the round limit (more than 50.0%): games are rarely decided
- **warn** `char-win-high`: banker wins 69.4% (335/483), CI [63.7%, 74.5%] excludes the fair share 50.0%
- **warn** `char-win-high`: phoenix wins 59.5% (291/489), CI [53.7%, 65.1%] excludes the fair share 50.0%
- **warn** `char-win-high`: wizard wins 58.8% (310/527), CI [53.2%, 64.2%] excludes the fair share 50.0%
- **warn** `char-win-high`: avenger wins 57.5% (292/508), CI [51.8%, 63.0%] excludes the fair share 50.0%
- **warn** `char-win-low`: collector wins 44.0% (207/470), CI [38.3%, 50.0%] excludes the fair share 50.0%
- **warn** `char-win-low`: spy wins 42.3% (213/503), CI [36.8%, 48.1%] excludes the fair share 50.0%
- **warn** `short-games`: 837 short game(s) (<= 4 rounds or < 26.0): index 3, 4, 11, 14, 16, 20, 25, 29, 34, 37, ...

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 3163 | 79.1% | 26.0 |
| landmark | 339 | 8.5% | 22.4 |
| last | 247 | 6.2% | 22.2 |
| groups | 178 | 4.5% | 19.8 |
| row | 48 | 1.2% | 20.0 |
| tour | 25 | 0.6% | 17.8 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 4000 | 25.1 | [25.0, 25.1] | 26.0 | 22.0 | 26.0 | 6 | 26 |
| Turns | 4000 | 107.7 | [107.4, 108.1] | 110.0 | 95.0 | 118.0 | 26 | 134 |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 4000 | 2058 | 51.4% | [49.9%, 53.0%] | 50.0% | +1.4 pp | 10.3% |
| 1 | 4000 | 1942 | 48.5% | [47.0%, 50.1%] | 50.0% | -1.5 pp | 12.6% |
| 2 | 4000 | 2058 | 51.4% | [49.9%, 53.0%] | 50.0% | +1.4 pp | 11.2% |
| 3 | 4000 | 1942 | 48.5% | [47.0%, 50.1%] | 50.0% | -1.5 pp | 13.0% |

## Team Mode

4000 finished team games. A seat wins when its team wins, so the seat and character rates above use the fair share 1 / teams. Team 0 plays first (turn order bias). `Team out` = both members bankrupt.

| Players / team | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt | Team out |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 / 0 | 4000 | 2058 | 51.4% | [49.9%, 53.0%] | 50.0% | +1.4 pp | - | 2.6% |
| 4 / 1 | 4000 | 1942 | 48.5% | [47.0%, 50.1%] | 50.0% | -1.5 pp | - | 3.5% |

| Players | Teams | Games | At round limit | Mean margin at the limit |
| --- | ---: | ---: | ---: | ---: |
| 4 | 2 | 4000 | 79.1% | 9951 |

Margin = combined net worth of the winning team minus the best other team, games that ran to the round limit only.

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 483 | 335 | 69.4% | [65.1%, 73.3%] | 50.0% | +19.4 pp | 3.7% |
| phoenix (Phượng Hoàng) | 489 | 291 | 59.5% | [55.1%, 63.8%] | 50.0% | +9.5 pp | 8.6% |
| wizard (Pháp Sư) | 527 | 310 | 58.8% | [54.6%, 62.9%] | 50.0% | +8.8 pp | 8.9% |
| avenger (Kẻ Báo Thù) | 508 | 292 | 57.5% | [53.1%, 61.7%] | 50.0% | +7.5 pp | 9.1% |
| robin (Hiệp Đạo) | 526 | 280 | 53.2% | [49.0%, 57.5%] | 50.0% | +3.2 pp | 8.2% |
| architect (Kiến Trúc Sư) | 492 | 259 | 52.6% | [48.2%, 57.0%] | 50.0% | +2.6 pp | 12.8% |
| dancer (Vũ Công) | 483 | 253 | 52.4% | [47.9%, 56.8%] | 50.0% | +2.4 pp | 13.0% |
| hacker (Hacker) | 510 | 262 | 51.4% | [47.0%, 55.7%] | 50.0% | +1.4 pp | 12.9% |
| mc (Siêu MC) | 530 | 268 | 50.6% | [46.3%, 54.8%] | 50.0% | +0.6 pp | 8.9% |
| monkey (Ngộ Không) | 487 | 246 | 50.5% | [46.1%, 54.9%] | 50.0% | +0.5 pp | 16.8% |
| detective (Thám Tử) | 525 | 262 | 49.9% | [45.6%, 54.2%] | 50.0% | -0.1 pp | 13.0% |
| charmer (Lãng Tử) | 485 | 241 | 49.7% | [45.3%, 54.1%] | 50.0% | -0.3 pp | 13.2% |
| partier (Dân Chơi) | 498 | 247 | 49.6% | [45.2%, 54.0%] | 50.0% | -0.4 pp | 12.0% |
| pilot (Phi Công) | 483 | 239 | 49.5% | [45.0%, 53.9%] | 50.0% | -0.5 pp | 9.9% |
| rich (Phú Bà) | 513 | 252 | 49.1% | [44.8%, 53.4%] | 50.0% | -0.9 pp | 14.0% |
| journalist (Nhà Báo) | 471 | 231 | 49.0% | [44.6%, 53.5%] | 50.0% | -1.0 pp | 12.3% |
| diva (Nàng Thơ) | 470 | 229 | 48.7% | [44.2%, 53.2%] | 50.0% | -1.3 pp | 13.6% |
| boss (Ông Trùm) | 514 | 248 | 48.2% | [44.0%, 52.6%] | 50.0% | -1.8 pp | 8.9% |
| lawyer (Luật Sư) | 516 | 247 | 47.9% | [43.6%, 52.2%] | 50.0% | -2.1 pp | 12.8% |
| landlord (Chủ Đất) | 513 | 245 | 47.8% | [43.5%, 52.1%] | 50.0% | -2.2 pp | 12.5% |
| investor (Nhà Đầu Tư) | 507 | 242 | 47.7% | [43.4%, 52.1%] | 50.0% | -2.3 pp | 16.6% |
| tourist (Du Khách) | 497 | 236 | 47.5% | [43.1%, 51.9%] | 50.0% | -2.5 pp | 14.5% |
| robber (Kẻ Cướp) | 487 | 231 | 47.4% | [43.0%, 51.9%] | 50.0% | -2.6 pp | 13.3% |
| chef (Vua Bếp) | 524 | 248 | 47.3% | [43.1%, 51.6%] | 50.0% | -2.7 pp | 8.2% |
| cashier (Thu Ngân) | 502 | 237 | 47.2% | [42.9%, 51.6%] | 50.0% | -2.8 pp | 14.1% |
| fairy (Cô Tiên) | 483 | 228 | 47.2% | [42.8%, 51.7%] | 50.0% | -2.8 pp | 9.1% |
| police (Cảnh Sát) | 484 | 225 | 46.5% | [42.1%, 50.9%] | 50.0% | -3.5 pp | 14.5% |
| racer (Tay Đua) | 532 | 245 | 46.1% | [41.9%, 50.3%] | 50.0% | -3.9 pp | 13.5% |
| gambler (Thần Bài) | 479 | 220 | 45.9% | [41.5%, 50.4%] | 50.0% | -4.1 pp | 13.6% |
| insurer (Người Bảo Hiểm) | 509 | 231 | 45.4% | [41.1%, 49.7%] | 50.0% | -4.6 pp | 7.9% |
| collector (Nhà Sưu Tầm) | 470 | 207 | 44.0% | [39.6%, 48.6%] | 50.0% | -6.0 pp | 15.1% |
| spy (Gián Điệp) | 503 | 213 | 42.3% | [38.1%, 46.7%] | 50.0% | -7.7 pp | 11.9% |

## Bankruptcies

Mean 0.47 per game; 40.1% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 2396 | 59.9% |
| 1 | 1324 | 33.1% |
| 2 | 280 | 7.0% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 456131 | 114.03 | 1.058 |
| dice | 430939 | 107.73 | 1.000 |
| build | 162206 | 40.55 | 0.376 |
| offer | 123324 | 30.83 | 0.286 |
| pay | 101366 | 25.34 | 0.235 |
| card | 61671 | 15.42 | 0.143 |
| norent | 56113 | 14.03 | 0.130 |
| takeoverOffer | 45001 | 11.25 | 0.104 |
| tourUp | 43153 | 10.79 | 0.100 |
| home | 42599 | 10.65 | 0.099 |
| takeover | 33508 | 8.38 | 0.078 |
| buyTour | 24407 | 6.10 | 0.057 |
| interest | 23612 | 5.90 | 0.055 |
| gift | 17093 | 4.27 | 0.040 |
| skip | 16826 | 4.21 | 0.039 |
| island | 16421 | 4.11 | 0.038 |
| festival | 16407 | 4.10 | 0.038 |
| debt | 16140 | 4.04 | 0.037 |
| sell | 15689 | 3.92 | 0.036 |
| event | 15267 | 3.82 | 0.035 |
| free | 14797 | 3.70 | 0.034 |
| pickCity | 14598 | 3.65 | 0.034 |
| busStop | 14473 | 3.62 | 0.034 |
| busGo | 13950 | 3.49 | 0.032 |
| festOffer | 13642 | 3.41 | 0.032 |
