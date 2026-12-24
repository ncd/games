# Balance report: b2-off-tycoon-hex-team6

- Board `tycoon-hex`, base seed 24122601, players 6, round limit 25, cash `luck`
- Run complete: 4000 of 4000 games recorded, commit d8e09b6f (dirty), engine 11565743e41556dc, balance 01ffd4af7482d91f
- 4000 games: 4000 finished (1246 decided, 2754 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `round-limit`: 68.8% of the finished games ran to the round limit (more than 50.0%): games are rarely decided
- **warn** `char-win-high`: banker wins 50.1% (368/735), CI [45.3%, 54.8%] excludes the fair share 33.3%
- **warn** `char-win-high`: robin wins 42.6% (345/809), CI [38.2%, 47.2%] excludes the fair share 33.3%
- **warn** `char-win-high`: robber wins 38.3% (292/762), CI [33.9%, 42.9%] excludes the fair share 33.3%
- **warn** `char-win-low`: landlord wins 28.8% (226/784), CI [24.9%, 33.2%] excludes the fair share 33.3%
- **warn** `char-win-low`: police wins 28.4% (203/716), CI [24.2%, 32.9%] excludes the fair share 33.3%
- **warn** `short-games`: 123 short game(s) (<= 4 rounds or < 18.0): index 94, 95, 124, 236, 276, 307, 344, 379, 382, 389, ...

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 2754 | 68.8% | 26.0 |
| landmark | 1126 | 28.1% | 21.8 |
| groups | 81 | 2.0% | 18.5 |
| row | 18 | 0.4% | 19.6 |
| tour | 12 | 0.3% | 19.3 |
| last | 9 | 0.2% | 22.1 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 4000 | 24.6 | [24.5, 24.7] | 26.0 | 20.0 | 26.0 | 9 | 26 |
| Turns | 4000 | 155.2 | [154.7, 155.7] | 159.0 | 133.0 | 172.0 | 49 | 190 |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 4000 | 1339 | 33.5% | [32.0%, 35.0%] | 33.3% | +0.1 pp | 17.9% |
| 1 | 4000 | 1373 | 34.3% | [32.9%, 35.8%] | 33.3% | +1.0 pp | 15.9% |
| 2 | 4000 | 1288 | 32.2% | [30.8%, 33.7%] | 33.3% | -1.1 pp | 17.8% |
| 3 | 4000 | 1339 | 33.5% | [32.0%, 35.0%] | 33.3% | +0.1 pp | 19.1% |
| 4 | 4000 | 1373 | 34.3% | [32.9%, 35.8%] | 33.3% | +1.0 pp | 16.8% |
| 5 | 4000 | 1288 | 32.2% | [30.8%, 33.7%] | 33.3% | -1.1 pp | 17.8% |

## Team Mode

4000 finished team games. A seat wins when its team wins, so the seat and character rates above use the fair share 1 / teams. Team 0 plays first (turn order bias). `Team out` = both members bankrupt.

| Players / team | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt | Team out |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 / 0 | 4000 | 1339 | 33.5% | [32.0%, 35.0%] | 33.3% | +0.1 pp | - | 5.7% |
| 6 / 1 | 4000 | 1373 | 34.3% | [32.9%, 35.8%] | 33.3% | +1.0 pp | - | 4.0% |
| 6 / 2 | 4000 | 1288 | 32.2% | [30.8%, 33.7%] | 33.3% | -1.1 pp | - | 5.2% |

| Players | Teams | Games | At round limit | Mean margin at the limit |
| --- | ---: | ---: | ---: | ---: |
| 6 | 3 | 4000 | 68.8% | 10115 |

Margin = combined net worth of the winning team minus the best other team, games that ran to the round limit only.

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 735 | 368 | 50.1% | [46.5%, 53.7%] | 33.3% | +16.7 pp | 8.6% |
| robin (Hiệp Đạo) | 809 | 345 | 42.6% | [39.3%, 46.1%] | 33.3% | +9.3 pp | 9.4% |
| robber (Kẻ Cướp) | 762 | 292 | 38.3% | [34.9%, 41.8%] | 33.3% | +5.0 pp | 13.4% |
| architect (Kiến Trúc Sư) | 754 | 279 | 37.0% | [33.6%, 40.5%] | 33.3% | +3.7 pp | 18.2% |
| dancer (Vũ Công) | 710 | 262 | 36.9% | [33.4%, 40.5%] | 33.3% | +3.6 pp | 19.6% |
| wizard (Pháp Sư) | 776 | 276 | 35.6% | [32.3%, 39.0%] | 33.3% | +2.2 pp | 19.1% |
| hacker (Hacker) | 755 | 265 | 35.1% | [31.8%, 38.6%] | 33.3% | +1.8 pp | 17.9% |
| tourist (Du Khách) | 758 | 266 | 35.1% | [31.8%, 38.6%] | 33.3% | +1.8 pp | 16.0% |
| fairy (Cô Tiên) | 756 | 265 | 35.1% | [31.7%, 38.5%] | 33.3% | +1.7 pp | 10.1% |
| mc (Siêu MC) | 771 | 268 | 34.8% | [31.5%, 38.2%] | 33.3% | +1.4 pp | 14.7% |
| avenger (Kẻ Báo Thù) | 771 | 264 | 34.2% | [31.0%, 37.7%] | 33.3% | +0.9 pp | 12.5% |
| monkey (Ngộ Không) | 737 | 249 | 33.8% | [30.5%, 37.3%] | 33.3% | +0.5 pp | 26.2% |
| journalist (Nhà Báo) | 698 | 228 | 32.7% | [29.3%, 36.2%] | 33.3% | -0.7 pp | 17.0% |
| spy (Gián Điệp) | 751 | 245 | 32.6% | [29.4%, 36.1%] | 33.3% | -0.7 pp | 21.0% |
| diva (Nàng Thơ) | 724 | 235 | 32.5% | [29.1%, 36.0%] | 33.3% | -0.9 pp | 24.6% |
| boss (Ông Trùm) | 762 | 247 | 32.4% | [29.2%, 35.8%] | 33.3% | -0.9 pp | 15.7% |
| racer (Tay Đua) | 734 | 237 | 32.3% | [29.0%, 35.8%] | 33.3% | -1.0 pp | 21.8% |
| insurer (Người Bảo Hiểm) | 755 | 243 | 32.2% | [29.0%, 35.6%] | 33.3% | -1.1 pp | 9.5% |
| collector (Nhà Sưu Tầm) | 706 | 226 | 32.0% | [28.7%, 35.5%] | 33.3% | -1.3 pp | 19.8% |
| phoenix (Phượng Hoàng) | 761 | 240 | 31.5% | [28.3%, 34.9%] | 33.3% | -1.8 pp | 7.8% |
| detective (Thám Tử) | 750 | 235 | 31.3% | [28.1%, 34.7%] | 33.3% | -2.0 pp | 21.3% |
| partier (Dân Chơi) | 718 | 221 | 30.8% | [27.5%, 34.3%] | 33.3% | -2.6 pp | 19.9% |
| pilot (Phi Công) | 767 | 236 | 30.8% | [27.6%, 34.1%] | 33.3% | -2.6 pp | 17.1% |
| chef (Vua Bếp) | 779 | 237 | 30.4% | [27.3%, 33.7%] | 33.3% | -2.9 pp | 15.5% |
| rich (Phú Bà) | 761 | 231 | 30.4% | [27.2%, 33.7%] | 33.3% | -3.0 pp | 19.6% |
| gambler (Thần Bài) | 753 | 226 | 30.0% | [26.8%, 33.4%] | 33.3% | -3.3 pp | 21.9% |
| charmer (Lãng Tử) | 723 | 215 | 29.7% | [26.5%, 33.2%] | 33.3% | -3.6 pp | 17.2% |
| cashier (Thu Ngân) | 747 | 222 | 29.7% | [26.6%, 33.1%] | 33.3% | -3.6 pp | 17.1% |
| investor (Nhà Đầu Tư) | 754 | 224 | 29.7% | [26.6%, 33.1%] | 33.3% | -3.6 pp | 23.1% |
| lawyer (Luật Sư) | 763 | 224 | 29.4% | [26.2%, 32.7%] | 33.3% | -4.0 pp | 21.0% |
| landlord (Chủ Đất) | 784 | 226 | 28.8% | [25.8%, 32.1%] | 33.3% | -4.5 pp | 21.0% |
| police (Cảnh Sát) | 716 | 203 | 28.4% | [25.2%, 31.8%] | 33.3% | -5.0 pp | 26.7% |

## Bankruptcies

Mean 1.05 per game; 71.0% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 1158 | 28.9% |
| 1 | 1710 | 42.8% |
| 2 | 903 | 22.6% |
| 3 | 216 | 5.4% |
| 4 | 13 | 0.3% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 659424 | 164.86 | 1.062 |
| dice | 620798 | 155.20 | 1.000 |
| pay | 220075 | 55.02 | 0.355 |
| build | 214047 | 53.51 | 0.345 |
| offer | 134180 | 33.55 | 0.216 |
| takeoverOffer | 96524 | 24.13 | 0.155 |
| card | 89861 | 22.47 | 0.145 |
| takeover | 76750 | 19.19 | 0.124 |
| tourUp | 71240 | 17.81 | 0.115 |
| norent | 65134 | 16.28 | 0.105 |
| home | 48737 | 12.18 | 0.079 |
| gift | 40875 | 10.22 | 0.066 |
| interest | 34483 | 8.62 | 0.056 |
| buyTour | 25807 | 6.45 | 0.042 |
| debt | 25661 | 6.42 | 0.041 |
| festival | 24230 | 6.06 | 0.039 |
| island | 23615 | 5.90 | 0.038 |
| skip | 23125 | 5.78 | 0.037 |
| free | 22852 | 5.71 | 0.037 |
| busStop | 20882 | 5.22 | 0.034 |
| festOffer | 20205 | 5.05 | 0.033 |
| busGo | 20145 | 5.04 | 0.032 |
| pickCity | 20088 | 5.02 | 0.032 |
| luck | 19237 | 4.81 | 0.031 |
| sell | 17941 | 4.49 | 0.029 |
