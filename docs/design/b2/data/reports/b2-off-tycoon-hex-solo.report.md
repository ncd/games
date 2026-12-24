# Balance report: b2-off-tycoon-hex-solo

- Board `tycoon-hex`, base seed 24122601, players 2-6, round limit 25, cash `luck`
- Run complete: 6000 of 6000 games recorded, commit d8e09b6f (dirty), engine 11565743e41556dc, balance 01ffd4af7482d91f
- 6000 games: 6000 finished (2191 decided, 3809 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `round-limit`: 63.5% of the finished games ran to the round limit (more than 50.0%): games are rarely decided
- **warn** `char-win-high`: banker wins 44.0% (315/716), CI [39.3%, 48.8%] excludes the fair share 25.6%
- **warn** `char-win-high`: phoenix wins 34.0% (251/739), CI [29.6%, 38.6%] excludes the fair share 25.2%
- **warn** `char-win-high`: avenger wins 32.2% (238/738), CI [28.0%, 36.8%] excludes the fair share 24.5%
- **warn** `char-win-high`: robin wins 30.2% (228/755), CI [26.1%, 34.7%] excludes the fair share 25.7%
- **warn** `char-win-high`: fairy wins 29.7% (224/755), CI [25.6%, 34.1%] excludes the fair share 24.4%
- **warn** `char-win-low`: lawyer wins 21.1% (163/771), CI [17.6%, 25.2%] excludes the fair share 25.3%
- **warn** `char-win-low`: pilot wins 20.4% (154/756), CI [16.9%, 24.4%] excludes the fair share 24.5%
- **warn** `char-win-low`: diva wins 19.6% (142/726), CI [16.0%, 23.6%] excludes the fair share 24.6%
- **warn** `char-win-low`: police wins 17.6% (122/694), CI [14.2%, 21.6%] excludes the fair share 25.1%
- **info** `short-games`: 74 short game(s) (<= 4 rounds or < 14.0): index 130, 132, 275, 308, 397, 425, 458, 561, 615, 757, ...

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 3809 | 63.5% | 26.0 |
| landmark | 1242 | 20.7% | 21.7 |
| groups | 494 | 8.2% | 19.8 |
| last | 244 | 4.1% | 21.2 |
| row | 119 | 2.0% | 19.8 |
| tour | 92 | 1.5% | 19.3 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 6000 | 24.2 | [24.1, 24.3] | 26.0 | 19.0 | 26.0 | 7 | 26 |
| Turns | 6000 | 101.7 | [100.7, 102.6] | 103.0 | 54.0 | 151.0 | 19 | 185 |

| Players | Games | Mean rounds | Mean turns | At round limit |
| --- | ---: | ---: | ---: | ---: |
| 2 | 1200 | 23.9 | 52.7 | 63.4% |
| 3 | 1200 | 24.6 | 79.0 | 73.0% |
| 4 | 1200 | 24.5 | 102.7 | 68.8% |
| 5 | 1200 | 24.2 | 126.4 | 60.8% |
| 6 | 1200 | 23.7 | 147.4 | 51.4% |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 6000 | 1754 | 29.2% | [28.1%, 30.4%] | 29.0% | +0.2 pp | 16.5% |
| 1 | 6000 | 1753 | 29.2% | [28.1%, 30.4%] | 29.0% | +0.2 pp | 16.8% |
| 2 | 4800 | 1168 | 24.3% | [23.1%, 25.6%] | 23.8% | +0.6 pp | 19.3% |
| 3 | 3600 | 729 | 20.3% | [19.0%, 21.6%] | 20.6% | -0.3 pp | 22.0% |
| 4 | 2400 | 412 | 17.2% | [15.7%, 18.7%] | 18.3% | -1.2 pp | 22.3% |
| 5 | 1200 | 184 | 15.3% | [13.4%, 17.5%] | 16.7% | -1.3 pp | 23.4% |

By table size:

| Players / seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 / 0 | 1200 | 611 | 50.9% | [48.1%, 53.7%] | 50.0% | +0.9 pp | 8.6% |
| 2 / 1 | 1200 | 589 | 49.1% | [46.3%, 51.9%] | 50.0% | -0.9 pp | 7.5% |
| 3 / 0 | 1200 | 383 | 31.9% | [29.3%, 34.6%] | 33.3% | -1.4 pp | 15.7% |
| 3 / 1 | 1200 | 428 | 35.7% | [33.0%, 38.4%] | 33.3% | +2.3 pp | 14.5% |
| 3 / 2 | 1200 | 389 | 32.4% | [29.8%, 35.1%] | 33.3% | -0.9 pp | 15.8% |
| 4 / 0 | 1200 | 285 | 23.8% | [21.4%, 26.2%] | 25.0% | -1.3 pp | 17.1% |
| 4 / 1 | 1200 | 291 | 24.3% | [21.9%, 26.8%] | 25.0% | -0.8 pp | 18.3% |
| 4 / 2 | 1200 | 332 | 27.7% | [25.2%, 30.3%] | 25.0% | +2.7 pp | 17.7% |
| 4 / 3 | 1200 | 292 | 24.3% | [22.0%, 26.8%] | 25.0% | -0.7 pp | 19.9% |
| 5 / 0 | 1200 | 271 | 22.6% | [20.3%, 25.0%] | 20.0% | +2.6 pp | 20.3% |
| 5 / 1 | 1200 | 242 | 20.2% | [18.0%, 22.5%] | 20.0% | +0.2 pp | 21.1% |
| 5 / 2 | 1200 | 235 | 19.6% | [17.4%, 21.9%] | 20.0% | -0.4 pp | 21.0% |
| 5 / 3 | 1200 | 229 | 19.1% | [17.0%, 21.4%] | 20.0% | -0.9 pp | 23.2% |
| 5 / 4 | 1200 | 223 | 18.6% | [16.5%, 20.9%] | 20.0% | -1.4 pp | 23.1% |
| 6 / 0 | 1200 | 204 | 17.0% | [15.0%, 19.2%] | 16.7% | +0.3 pp | 21.0% |
| 6 / 1 | 1200 | 203 | 16.9% | [14.9%, 19.1%] | 16.7% | +0.3 pp | 22.7% |
| 6 / 2 | 1200 | 212 | 17.7% | [15.6%, 19.9%] | 16.7% | +1.0 pp | 22.7% |
| 6 / 3 | 1200 | 208 | 17.3% | [15.3%, 19.6%] | 16.7% | +0.7 pp | 23.0% |
| 6 / 4 | 1200 | 189 | 15.8% | [13.8%, 17.9%] | 16.7% | -0.9 pp | 21.4% |
| 6 / 5 | 1200 | 184 | 15.3% | [13.4%, 17.5%] | 16.7% | -1.3 pp | 23.4% |

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 716 | 315 | 44.0% | [40.4%, 47.7%] | 25.6% | +18.4 pp | 8.2% |
| phoenix (Phượng Hoàng) | 739 | 251 | 34.0% | [30.6%, 37.5%] | 25.2% | +8.8 pp | 9.7% |
| avenger (Kẻ Báo Thù) | 738 | 238 | 32.2% | [29.0%, 35.7%] | 24.5% | +7.7 pp | 14.0% |
| robin (Hiệp Đạo) | 755 | 228 | 30.2% | [27.0%, 33.6%] | 25.7% | +4.5 pp | 11.8% |
| fairy (Cô Tiên) | 755 | 224 | 29.7% | [26.5%, 33.0%] | 24.4% | +5.3 pp | 11.0% |
| boss (Ông Trùm) | 761 | 221 | 29.0% | [25.9%, 32.4%] | 25.1% | +4.0 pp | 15.8% |
| racer (Tay Đua) | 778 | 210 | 27.0% | [24.0%, 30.2%] | 25.8% | +1.2 pp | 19.8% |
| monkey (Ngộ Không) | 738 | 199 | 27.0% | [23.9%, 30.3%] | 25.3% | +1.6 pp | 27.2% |
| robber (Kẻ Cướp) | 755 | 201 | 26.6% | [23.6%, 29.9%] | 24.8% | +1.8 pp | 16.6% |
| wizard (Pháp Sư) | 768 | 204 | 26.6% | [23.6%, 29.8%] | 24.9% | +1.7 pp | 18.1% |
| chef (Vua Bếp) | 753 | 198 | 26.3% | [23.3%, 29.6%] | 25.8% | +0.5 pp | 15.9% |
| hacker (Hacker) | 751 | 192 | 25.6% | [22.6%, 28.8%] | 25.3% | +0.2 pp | 18.2% |
| dancer (Vũ Công) | 708 | 171 | 24.2% | [21.1%, 27.4%] | 24.5% | -0.4 pp | 20.6% |
| architect (Kiến Trúc Sư) | 769 | 184 | 23.9% | [21.0%, 27.1%] | 25.2% | -1.3 pp | 18.1% |
| charmer (Lãng Tử) | 716 | 170 | 23.7% | [20.8%, 27.0%] | 25.0% | -1.2 pp | 19.4% |
| partier (Dân Chơi) | 762 | 180 | 23.6% | [20.7%, 26.8%] | 24.9% | -1.3 pp | 23.5% |
| mc (Siêu MC) | 755 | 176 | 23.3% | [20.4%, 26.5%] | 24.7% | -1.4 pp | 18.9% |
| cashier (Thu Ngân) | 770 | 178 | 23.1% | [20.3%, 26.2%] | 25.4% | -2.3 pp | 19.7% |
| tourist (Du Khách) | 745 | 171 | 23.0% | [20.1%, 26.1%] | 24.6% | -1.6 pp | 19.6% |
| journalist (Nhà Báo) | 751 | 171 | 22.8% | [19.9%, 25.9%] | 25.7% | -2.9 pp | 18.6% |
| investor (Nhà Đầu Tư) | 775 | 175 | 22.6% | [19.8%, 25.7%] | 25.3% | -2.8 pp | 21.7% |
| gambler (Thần Bài) | 736 | 166 | 22.6% | [19.7%, 25.7%] | 25.1% | -2.6 pp | 19.4% |
| collector (Nhà Sưu Tầm) | 725 | 162 | 22.3% | [19.5%, 25.5%] | 24.8% | -2.5 pp | 22.1% |
| detective (Thám Tử) | 739 | 165 | 22.3% | [19.5%, 25.5%] | 24.3% | -1.9 pp | 21.8% |
| insurer (Người Bảo Hiểm) | 779 | 173 | 22.2% | [19.4%, 25.3%] | 24.4% | -2.2 pp | 11.2% |
| landlord (Chủ Đất) | 764 | 169 | 22.1% | [19.3%, 25.2%] | 24.6% | -2.5 pp | 22.8% |
| spy (Gián Điệp) | 782 | 168 | 21.5% | [18.7%, 24.5%] | 24.8% | -3.3 pp | 22.8% |
| lawyer (Luật Sư) | 771 | 163 | 21.1% | [18.4%, 24.2%] | 25.3% | -4.2 pp | 25.2% |
| rich (Phú Bà) | 770 | 159 | 20.6% | [17.9%, 23.7%] | 24.6% | -4.0 pp | 21.6% |
| pilot (Phi Công) | 756 | 154 | 20.4% | [17.7%, 23.4%] | 24.5% | -4.1 pp | 20.9% |
| diva (Nàng Thơ) | 726 | 142 | 19.6% | [16.8%, 22.6%] | 24.6% | -5.0 pp | 24.2% |
| police (Cảnh Sát) | 694 | 122 | 17.6% | [14.9%, 20.6%] | 25.1% | -7.5 pp | 26.4% |

## Bankruptcies

Mean 0.76 per game; 54.1% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 2755 | 45.9% |
| 1 | 2184 | 36.4% |
| 2 | 856 | 14.3% |
| 3 | 184 | 3.1% |
| 4 | 19 | 0.3% |
| 5 | 2 | 0.0% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 647837 | 107.97 | 1.062 |
| dice | 609947 | 101.66 | 1.000 |
| build | 244592 | 40.77 | 0.401 |
| pay | 213904 | 35.65 | 0.351 |
| offer | 179153 | 29.86 | 0.294 |
| takeoverOffer | 91144 | 15.19 | 0.149 |
| card | 88681 | 14.78 | 0.145 |
| takeover | 70012 | 11.67 | 0.115 |
| tourUp | 60731 | 10.12 | 0.100 |
| home | 56129 | 9.35 | 0.092 |
| buyTour | 35707 | 5.95 | 0.059 |
| interest | 33609 | 5.60 | 0.055 |
| debt | 32402 | 5.40 | 0.053 |
| sell | 29253 | 4.88 | 0.048 |
| skip | 29206 | 4.87 | 0.048 |
| gift | 27913 | 4.65 | 0.046 |
| festival | 23927 | 3.99 | 0.039 |
| island | 23110 | 3.85 | 0.038 |
| noCash | 22128 | 3.69 | 0.036 |
| free | 22106 | 3.68 | 0.036 |
| event | 22001 | 3.67 | 0.036 |
| busStop | 20634 | 3.44 | 0.034 |
| pickCity | 20245 | 3.37 | 0.033 |
| festOffer | 20069 | 3.34 | 0.033 |
| busGo | 19879 | 3.31 | 0.033 |
