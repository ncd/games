# Balance report: b2-off-tycoon-hex-team8

- Board `tycoon-hex`, base seed 24122601, players 8, round limit 25, cash `luck`
- Run complete: 4000 of 4000 games recorded, commit d8e09b6f (dirty), engine 11565743e41556dc, balance 01ffd4af7482d91f
- 4000 games: 4000 finished (1480 decided, 2520 ran to the round limit), 0 never finished
- Rates and means come with a 95% interval (Wilson for rates). Win rates count the finished games only. Fair share = mean of 1/players over the games the seat or character played.

## Anomalies

Flags: win rate whose 99% interval excludes the fair share (rows with at least 30 games), a character with no win although 5+ were expected, unfinished games, more than 50% of the games at the round limit, games of at most 4 rounds or beyond 3 IQR of the round count. Thresholds: `THRESHOLDS` in balance/metrics.js.

- **warn** `round-limit`: 63.0% of the finished games ran to the round limit (more than 50.0%): games are rarely decided
- **warn** `char-win-high`: banker wins 39.7% (395/996), CI [35.7%, 43.7%] excludes the fair share 25.0%
- **warn** `char-win-high`: architect wins 31.5% (323/1027), CI [27.8%, 35.3%] excludes the fair share 25.0%
- **warn** `char-win-high`: robber wins 30.4% (309/1016), CI [26.8%, 34.2%] excludes the fair share 25.0%
- **warn** `char-win-high`: robin wins 29.0% (311/1073), CI [25.6%, 32.7%] excludes the fair share 25.0%
- **warn** `char-win-low`: detective wins 21.1% (211/1001), CI [18.0%, 24.6%] excludes the fair share 25.0%
- **warn** `char-win-low`: police wins 20.8% (196/942), CI [17.6%, 24.4%] excludes the fair share 25.0%
- **warn** `char-win-low`: spy wins 20.8% (212/1019), CI [17.7%, 24.3%] excludes the fair share 25.0%
- **warn** `char-win-low`: landlord wins 20.6% (208/1012), CI [17.5%, 24.0%] excludes the fair share 25.0%
- **warn** `char-win-low`: partier wins 20.4% (200/978), CI [17.3%, 24.0%] excludes the fair share 25.0%
- **warn** `char-win-low`: diva wins 20.4% (199/977), CI [17.3%, 23.9%] excludes the fair share 25.0%
- **info** `short-games`: 20 short game(s) (<= 4 rounds or < 14.0): index 111, 260, 325, 507, 540, 639, 750, 786, 987, 1075, ...

## How games ended

| How | Games | Share | Mean rounds |
| --- | ---: | ---: | ---: |
| rich | 2520 | 63.0% | 26.0 |
| landmark | 1439 | 36.0% | 21.1 |
| groups | 24 | 0.6% | 19.2 |
| row | 9 | 0.2% | 19.9 |
| tour | 6 | 0.1% | 21.7 |
| last | 2 | 0.1% | 25.0 |

`rich` = round limit reached, the richest player wins (round counts as limit + 1). `last` = last player standing; other values are monopoly kinds.

## Game length (finished games)

|  | Games | Mean | 95% CI of mean | Median | p10 | p90 | Min | Max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rounds | 4000 | 24.2 | [24.1, 24.3] | 26.0 | 19.0 | 26.0 | 8 | 26 |
| Turns | 4000 | 200.2 | [199.5, 200.9] | 206.0 | 163.0 | 224.0 | 68 | 247 |

## Win rate by seat position

| Seat | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 4000 | 971 | 24.3% | [23.0%, 25.6%] | 25.0% | -0.7 pp | 21.8% |
| 1 | 4000 | 1040 | 26.0% | [24.7%, 27.4%] | 25.0% | +1.0 pp | 21.6% |
| 2 | 4000 | 1005 | 25.1% | [23.8%, 26.5%] | 25.0% | +0.1 pp | 22.3% |
| 3 | 4000 | 984 | 24.6% | [23.3%, 26.0%] | 25.0% | -0.4 pp | 21.4% |
| 4 | 4000 | 971 | 24.3% | [23.0%, 25.6%] | 25.0% | -0.7 pp | 22.5% |
| 5 | 4000 | 1040 | 26.0% | [24.7%, 27.4%] | 25.0% | +1.0 pp | 20.9% |
| 6 | 4000 | 1005 | 25.1% | [23.8%, 26.5%] | 25.0% | +0.1 pp | 22.5% |
| 7 | 4000 | 984 | 24.6% | [23.3%, 26.0%] | 25.0% | -0.4 pp | 22.4% |

## Team Mode

4000 finished team games. A seat wins when its team wins, so the seat and character rates above use the fair share 1 / teams. Team 0 plays first (turn order bias). `Team out` = both members bankrupt.

| Players / team | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt | Team out |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 / 0 | 4000 | 971 | 24.3% | [23.0%, 25.6%] | 25.0% | -0.7 pp | - | 6.8% |
| 8 / 1 | 4000 | 1040 | 26.0% | [24.7%, 27.4%] | 25.0% | +1.0 pp | - | 6.5% |
| 8 / 2 | 4000 | 1005 | 25.1% | [23.8%, 26.5%] | 25.0% | +0.1 pp | - | 7.2% |
| 8 / 3 | 4000 | 984 | 24.6% | [23.3%, 26.0%] | 25.0% | -0.4 pp | - | 7.2% |

| Players | Teams | Games | At round limit | Mean margin at the limit |
| --- | ---: | ---: | ---: | ---: |
| 8 | 4 | 4000 | 63.0% | 10362 |

Margin = combined net worth of the winning team minus the best other team, games that ran to the round limit only.

## Win rate by character

| Character | Games | Wins | Win rate | 95% CI | Fair | Diff | Bankrupt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| banker (Chủ Ngân Hàng) | 996 | 395 | 39.7% | [36.7%, 42.7%] | 25.0% | +14.7 pp | 9.1% |
| architect (Kiến Trúc Sư) | 1027 | 323 | 31.5% | [28.7%, 34.4%] | 25.0% | +6.5 pp | 19.5% |
| robber (Kẻ Cướp) | 1016 | 309 | 30.4% | [27.7%, 33.3%] | 25.0% | +5.4 pp | 12.6% |
| robin (Hiệp Đạo) | 1073 | 311 | 29.0% | [26.3%, 31.8%] | 25.0% | +4.0 pp | 13.7% |
| fairy (Cô Tiên) | 1014 | 286 | 28.2% | [25.5%, 31.1%] | 25.0% | +3.2 pp | 13.2% |
| hacker (Hacker) | 989 | 278 | 28.1% | [25.4%, 31.0%] | 25.0% | +3.1 pp | 20.4% |
| wizard (Pháp Sư) | 1022 | 279 | 27.3% | [24.7%, 30.1%] | 25.0% | +2.3 pp | 25.4% |
| investor (Nhà Đầu Tư) | 992 | 261 | 26.3% | [23.7%, 29.1%] | 25.0% | +1.3 pp | 24.3% |
| insurer (Người Bảo Hiểm) | 1004 | 260 | 25.9% | [23.3%, 28.7%] | 25.0% | +0.9 pp | 11.3% |
| charmer (Lãng Tử) | 975 | 251 | 25.7% | [23.1%, 28.6%] | 25.0% | +0.7 pp | 19.7% |
| phoenix (Phượng Hoàng) | 1020 | 262 | 25.7% | [23.1%, 28.5%] | 25.0% | +0.7 pp | 16.1% |
| racer (Tay Đua) | 979 | 250 | 25.5% | [22.9%, 28.4%] | 25.0% | +0.5 pp | 24.0% |
| monkey (Ngộ Không) | 1009 | 257 | 25.5% | [22.9%, 28.2%] | 25.0% | +0.5 pp | 34.5% |
| dancer (Vũ Công) | 951 | 237 | 24.9% | [22.3%, 27.8%] | 25.0% | -0.1 pp | 23.6% |
| gambler (Thần Bài) | 1004 | 246 | 24.5% | [21.9%, 27.3%] | 25.0% | -0.5 pp | 25.8% |
| chef (Vua Bếp) | 1038 | 252 | 24.3% | [21.8%, 27.0%] | 25.0% | -0.7 pp | 19.4% |
| rich (Phú Bà) | 1015 | 245 | 24.1% | [21.6%, 26.9%] | 25.0% | -0.9 pp | 26.7% |
| journalist (Nhà Báo) | 950 | 229 | 24.1% | [21.5%, 26.9%] | 25.0% | -0.9 pp | 20.7% |
| cashier (Thu Ngân) | 980 | 236 | 24.1% | [21.5%, 26.9%] | 25.0% | -0.9 pp | 20.2% |
| pilot (Phi Công) | 1018 | 238 | 23.4% | [20.9%, 26.1%] | 25.0% | -1.6 pp | 26.3% |
| boss (Ông Trùm) | 1032 | 241 | 23.4% | [20.9%, 26.0%] | 25.0% | -1.6 pp | 22.3% |
| mc (Siêu MC) | 1005 | 234 | 23.3% | [20.8%, 26.0%] | 25.0% | -1.7 pp | 21.6% |
| tourist (Du Khách) | 991 | 230 | 23.2% | [20.7%, 25.9%] | 25.0% | -1.8 pp | 23.3% |
| collector (Nhà Sưu Tầm) | 947 | 214 | 22.6% | [20.0%, 25.4%] | 25.0% | -2.4 pp | 25.4% |
| avenger (Kẻ Báo Thù) | 1027 | 232 | 22.6% | [20.1%, 25.2%] | 25.0% | -2.4 pp | 17.6% |
| lawyer (Luật Sư) | 997 | 218 | 21.9% | [19.4%, 24.5%] | 25.0% | -3.1 pp | 26.6% |
| detective (Thám Tử) | 1001 | 211 | 21.1% | [18.7%, 23.7%] | 25.0% | -3.9 pp | 24.5% |
| police (Cảnh Sát) | 942 | 196 | 20.8% | [18.3%, 23.5%] | 25.0% | -4.2 pp | 27.6% |
| spy (Gián Điệp) | 1019 | 212 | 20.8% | [18.4%, 23.4%] | 25.0% | -4.2 pp | 25.7% |
| landlord (Chủ Đất) | 1012 | 208 | 20.6% | [18.2%, 23.2%] | 25.0% | -4.4 pp | 28.2% |
| partier (Dân Chơi) | 978 | 200 | 20.4% | [18.0%, 23.1%] | 25.0% | -4.6 pp | 25.2% |
| diva (Nàng Thơ) | 977 | 199 | 20.4% | [18.0%, 23.0%] | 25.0% | -4.6 pp | 28.7% |

## Bankruptcies

Mean 1.75 per game; 85.7% of the games had at least one. Per seat and character rates are in the `Bankrupt` column above (share of the games the seat or character went bankrupt in).

| Bankruptcies in a game | Games | Share |
| --- | ---: | ---: |
| 0 | 574 | 14.3% |
| 1 | 1160 | 29.0% |
| 2 | 1239 | 31.0% |
| 3 | 771 | 19.3% |
| 4 | 217 | 5.4% |
| 5 | 37 | 0.9% |
| 6 | 2 | 0.1% |

## Step frequency (top 25 of 88 kinds)

| Step | Total | Per game | Per turn |
| --- | ---: | ---: | ---: |
| move | 851910 | 212.98 | 1.064 |
| dice | 800822 | 200.21 | 1.000 |
| pay | 339621 | 84.91 | 0.424 |
| build | 248629 | 62.16 | 0.310 |
| offer | 138931 | 34.73 | 0.173 |
| takeoverOffer | 138610 | 34.65 | 0.173 |
| card | 116760 | 29.19 | 0.146 |
| takeover | 115017 | 28.75 | 0.144 |
| tourUp | 99014 | 24.75 | 0.124 |
| gift | 73481 | 18.37 | 0.092 |
| norent | 71393 | 17.85 | 0.089 |
| home | 52422 | 13.11 | 0.065 |
| interest | 45578 | 11.39 | 0.057 |
| debt | 33651 | 8.41 | 0.042 |
| festival | 31305 | 7.83 | 0.039 |
| free | 31060 | 7.76 | 0.039 |
| island | 30391 | 7.60 | 0.038 |
| busStop | 27413 | 6.85 | 0.034 |
| buyTour | 26393 | 6.60 | 0.033 |
| busGo | 26378 | 6.59 | 0.033 |
| festOffer | 26202 | 6.55 | 0.033 |
| skip | 25811 | 6.45 | 0.032 |
| luck | 25648 | 6.41 | 0.032 |
| pickCity | 23574 | 5.89 | 0.029 |
| hold | 22145 | 5.54 | 0.028 |
