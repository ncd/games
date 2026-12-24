# Balance report: b2-off-tycoon2-square-solo

- Board `tycoon2:square`, base seed 24122601, players 2-4, round limit 25, cash `luck`
- Run complete: 6000 of 6000 games recorded, commit d8e09b6f (dirty), engine 5496c13360071f9f, balance 01ffd4af7482d91f
- 6000 games: 6000 finished (3493 decided, 2507 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `char-win-high`: phoenix wins 47.8% (267/559), CI [42.4%, 53.2%] excludes the fair share 33.0%
- **warn** `char-win-high`: banker wins 45.8% (244/533), CI [40.3%, 51.4%] excludes the fair share 33.2%
- **warn** `char-win-high`: avenger wins 41.5% (233/562), CI [36.2%, 46.9%] excludes the fair share 32.6%
- **warn** `char-win-high`: wizard wins 40.8% (236/578), CI [35.7%, 46.2%] excludes the fair share 33.4%
- **warn** `char-win-low`: lawyer wins 28.6% (164/574), CI [24.0%, 33.7%] excludes the fair share 34.1%
- **warn** `char-win-low`: diva wins 27.4% (150/548), CI [22.8%, 32.5%] excludes the fair share 33.4%

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 2507 | 41.8% | 26.0 |
| groups | 1140 | 19.0% | 19.1 |
| last | 1020 | 17.0% | 19.7 |
| landmark | 960 | 16.0% | 20.8 |
| tour | 290 | 4.8% | 17.0 |
| row | 83 | 1.4% | 20.0 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 6000 | 22.3 | [22.2, 22.4] | 24.0 | 16.0 | 26.0 | 6 | 26 |
| Turns | 6000 | 69.6 | [69.0, 70.2] | 70.0 | 40.0 | 101.0 | 11 | 132 |

| Players | Games | Mean rounds | Mean turns | At round limit |
| --- | ---: | ---: | ---: | ---: |
| 2 | 2000 | 21.3 | 46.9 | 36.9% |
| 3 | 2000 | 22.8 | 70.8 | 46.6% |
| 4 | 2000 | 22.7 | 91.1 | 41.9% |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 6000 | 2222 | 37.0% | [35.8%, 38.3%] | 36.1% | +0.9 pp | 24.1% |
| 1 | 6000 | 2151 | 35.9% | [34.6%, 37.1%] | 36.1% | -0.3 pp | 24.9% |
| 2 | 4000 | 1163 | 29.1% | [27.7%, 30.5%] | 29.2% | -0.1 pp | 29.6% |
| 3 | 2000 | 464 | 23.2% | [21.4%, 25.1%] | 25.0% | -1.8 pp | 33.2% |

By table size:

| Players / seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 / 0 | 2000 | 1037 | 51.8% | [49.7%, 54.0%] | 50.0% | +1.8 pp | 15.8% |
| 2 / 1 | 2000 | 963 | 48.1% | [46.0%, 50.3%] | 50.0% | -1.9 pp | 17.0% |
| 3 / 0 | 2000 | 656 | 32.8% | [30.8%, 34.9%] | 33.3% | -0.5 pp | 26.5% |
| 3 / 1 | 2000 | 683 | 34.2% | [32.1%, 36.3%] | 33.3% | +0.8 pp | 25.8% |
| 3 / 2 | 2000 | 661 | 33.1% | [31.0%, 35.1%] | 33.3% | -0.3 pp | 28.4% |
| 4 / 0 | 2000 | 529 | 26.5% | [24.6%, 28.4%] | 25.0% | +1.5 pp | 29.9% |
| 4 / 1 | 2000 | 505 | 25.3% | [23.4%, 27.2%] | 25.0% | +0.3 pp | 31.9% |
| 4 / 2 | 2000 | 502 | 25.1% | [23.2%, 27.0%] | 25.0% | +0.1 pp | 30.9% |
| 4 / 3 | 2000 | 464 | 23.2% | [21.4%, 25.1%] | 25.0% | -1.8 pp | 33.2% |

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| phoenix (Phượng Hoàng) | 559 | 267 | 47.8% | [43.7%, 51.9%] | 33.0% | +14.7 pp | 14.3% |
| banker (Chủ Ngân Hàng) | 533 | 244 | 45.8% | [41.6%, 50.0%] | 33.2% | +12.6 pp | 16.7% |
| avenger (Kẻ Báo Thù) | 562 | 233 | 41.5% | [37.5%, 45.6%] | 32.6% | +8.9 pp | 23.0% |
| wizard (Pháp Sư) | 578 | 236 | 40.8% | [36.9%, 44.9%] | 33.4% | +7.4 pp | 19.4% |
| architect (Kiến Trúc Sư) | 565 | 209 | 37.0% | [33.1%, 41.0%] | 33.8% | +3.2 pp | 27.8% |
| mc (Siêu MC) | 575 | 212 | 36.9% | [33.0%, 40.9%] | 33.1% | +3.8 pp | 21.6% |
| fairy (Cô Tiên) | 559 | 204 | 36.5% | [32.6%, 40.6%] | 32.9% | +3.5 pp | 17.5% |
| boss (Ông Trùm) | 560 | 201 | 35.9% | [32.0%, 39.9%] | 33.9% | +2.0 pp | 25.9% |
| insurer (Người Bảo Hiểm) | 559 | 197 | 35.2% | [31.4%, 39.3%] | 32.6% | +2.6 pp | 15.0% |
| dancer (Vũ Công) | 544 | 191 | 35.1% | [31.2%, 39.2%] | 32.9% | +2.3 pp | 27.9% |
| pilot (Phi Công) | 539 | 178 | 33.0% | [29.2%, 37.1%] | 33.3% | -0.2 pp | 25.4% |
| tourist (Du Khách) | 558 | 184 | 33.0% | [29.2%, 37.0%] | 33.8% | -0.8 pp | 25.6% |
| robber (Kẻ Cướp) | 546 | 177 | 32.4% | [28.6%, 36.5%] | 32.9% | -0.5 pp | 28.8% |
| robin (Hiệp Đạo) | 581 | 187 | 32.2% | [28.5%, 36.1%] | 33.1% | -0.9 pp | 22.9% |
| chef (Vua Bếp) | 596 | 190 | 31.9% | [28.3%, 35.7%] | 33.6% | -1.7 pp | 26.8% |
| hacker (Hacker) | 559 | 178 | 31.8% | [28.1%, 35.8%] | 33.4% | -1.5 pp | 26.3% |
| cashier (Thu Ngân) | 576 | 183 | 31.8% | [28.1%, 35.7%] | 33.7% | -1.9 pp | 27.1% |
| gambler (Thần Bài) | 539 | 169 | 31.4% | [27.6%, 35.4%] | 33.0% | -1.7 pp | 26.7% |
| racer (Tay Đua) | 600 | 188 | 31.3% | [27.8%, 35.2%] | 32.7% | -1.4 pp | 27.2% |
| collector (Nhà Sưu Tầm) | 539 | 167 | 31.0% | [27.2%, 35.0%] | 33.8% | -2.9 pp | 32.8% |
| partier (Dân Chơi) | 572 | 176 | 30.8% | [27.1%, 34.7%] | 34.0% | -3.2 pp | 30.2% |
| landlord (Chủ Đất) | 571 | 175 | 30.6% | [27.0%, 34.5%] | 33.3% | -2.7 pp | 30.5% |
| spy (Gián Điệp) | 590 | 179 | 30.3% | [26.8%, 34.2%] | 33.0% | -2.7 pp | 28.5% |
| investor (Nhà Đầu Tư) | 593 | 179 | 30.2% | [26.6%, 34.0%] | 33.5% | -3.3 pp | 34.1% |
| detective (Thám Tử) | 574 | 173 | 30.1% | [26.5%, 34.0%] | 32.6% | -2.5 pp | 30.5% |
| charmer (Lãng Tử) | 549 | 164 | 29.9% | [26.2%, 33.8%] | 33.7% | -3.9 pp | 23.0% |
| rich (Phú Bà) | 567 | 169 | 29.8% | [26.2%, 33.7%] | 33.9% | -4.1 pp | 29.8% |
| journalist (Nhà Báo) | 563 | 166 | 29.5% | [25.9%, 33.4%] | 33.5% | -4.0 pp | 25.6% |
| monkey (Ngộ Không) | 556 | 161 | 29.0% | [25.3%, 32.9%] | 33.7% | -4.8 pp | 37.9% |
| police (Cảnh Sát) | 516 | 149 | 28.9% | [25.1%, 32.9%] | 33.0% | -4.1 pp | 36.0% |
| lawyer (Luật Sư) | 574 | 164 | 28.6% | [25.0%, 32.4%] | 34.1% | -5.5 pp | 33.3% |
| diva (Nàng Thơ) | 548 | 150 | 27.4% | [23.8%, 31.3%] | 33.4% | -6.0 pp | 32.7% |

## Bankruptcies

Mean 0.80 per game; 60.7% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 2356 | 39.3% |
| 1 | 2603 | 43.4% |
| 2 | 941 | 15.7% |
| 3 | 100 | 1.7% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 438576 | 73.10 | 1.050 |
| dice | 417587 | 69.60 | 1.000 |
| build | 165063 | 27.51 | 0.395 |
| offer | 137783 | 22.96 | 0.330 |
| pay | 122685 | 20.45 | 0.294 |
| home | 50198 | 8.37 | 0.120 |
| takeoverOffer | 44798 | 7.47 | 0.107 |
| card | 39052 | 6.51 | 0.094 |
| tourUp | 38712 | 6.45 | 0.093 |
| sell | 33286 | 5.55 | 0.080 |
| takeover | 30590 | 5.10 | 0.073 |
| debt | 29311 | 4.89 | 0.070 |
| buyTour | 28844 | 4.81 | 0.069 |
| skip | 27504 | 4.58 | 0.066 |
| noCash | 23980 | 4.00 | 0.057 |
| interest | 21899 | 3.65 | 0.052 |
| event | 19835 | 3.31 | 0.047 |
| festival | 16994 | 2.83 | 0.041 |
| island | 16514 | 2.75 | 0.040 |
| evEnd | 16176 | 2.70 | 0.039 |
| busStop | 15771 | 2.63 | 0.038 |
| borrow | 15576 | 2.60 | 0.037 |
| free | 15365 | 2.56 | 0.037 |
| festOffer | 15213 | 2.54 | 0.036 |
| busGo | 15184 | 2.53 | 0.036 |
