## Freezing on R0 fans, T1

| window | two-stage (r*, k=1) R@100 | direct track pop R@100 |
|---|---|---|
| 30 | 1.34 | 0.63 |
| 60 | 1.28 | 0.88 |
| 120 | 1.13 | 0.97 |
| 365 | 1.03 | 0.77 |
| None | 0.95 | 0.74 |

Frozen: album window w=30, direct track window w=120.

# r2-tracks results

## The person, single-track targets, carts since 2024

### pre-ship: 16 cases, 362 single-track targets

| quantity | macro % | micro hits |
|---|---|---|
| ceiling: target key in the track graph | 44.28 | 198.0 |
| ceiling: album in the album graph (release level) | 63.70 | 272.0 |
| album reached in top 100 (w=30) | 7.11 | 33.0 |
| two-stage oracle track (k=1) | 5.43 | 24.0 |
| two-stage r* (k=1) | 3.46 | 14.0 |
| two-stage featured, position (k=1) | 3.57 | 16.0 |
| two-stage position (k=1) | 2.06 | 9.0 |
| two-stage buyers (k=1) | 3.79 | 15.0 |
| two-stage random track (k=1) | 2.07 | 8.3 |
| two-stage r* (k=2) | 3.65 | 15.0 |
| two-stage r* (k=3) | 3.61 | 16.0 |
| two-stage random track (k=3) | 2.77 | 10.9 |
| chance: random album stage, r* | 0.48 | 1.0 |
| direct track pop w=120 | 3.61 | 15.0 |
| direct track pop w=120, tie_seed 0 | 3.79 | 16.0 |
| direct track pop w=30 | 4.67 | 16.0 |
| direct track pop w=60 | 4.42 | 18.0 |
| direct track pop w=365 | 3.23 | 14.0 |
| direct track pop w=None | 0.88 | 4.0 |

### H2 person pre-ship: within-album choice C on 335 targets with n >= 2 (16 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 44.62 | 150 | +24.20 [+13.60, +37.39] | +24.20 [+11.27, +39.28] | [+19.22, +26.66] |
| feat | 39.36 | 125 | +18.94 [+8.49, +32.06] | +18.94 [+6.93, +33.51] | [+13.62, +21.05] |
| pos | 38.74 | 115 | +18.32 [+7.90, +31.07] | +18.32 [+6.00, +33.72] | [+12.95, +20.21] |
| buyers | 35.21 | 143 | +14.78 [+8.60, +21.38] | +14.78 [+6.15, +24.31] | [+12.77, +16.62] |
| random (1/n) | 20.42 | 76.3 | | | |
| oracle | 100 | | | | |

tracklist source: {'tl': 327, 'nst': 4, 'unknown': 4}; median n 4; target is featured 37.0%, has in-sample buyers 54.9%

### H3 person pre-ship: two-stage (w=30, r*, k=1) minus direct track pop (w=120), R@100

- case-level: -0.15 [-1.68, +1.29]
- two-stage bootstrap: -0.15 [-2.31, +1.88]
- LOCO range: [-0.57, +0.36]
- micro hits 14 vs 15, discordant (5, 6)
- k=2: +0.05 [-1.64, +1.78], micro 15
- k=3: -0.00 [-2.14, +2.19], micro 16
- oracle-track two-stage minus direct: +1.82 [-0.52, +4.41]
- random-track two-stage minus direct: -1.54 [-3.36, -0.07]
- against direct with tie_seed 0: -0.33 [-1.79, +1.13]
- sensitivity, against the best direct window in hindsight (w=30): -1.21 [-2.88, +0.20]

### post-ship (one origin): 1 cases, 40 single-track targets

| quantity | macro % | micro hits |
|---|---|---|
| ceiling: target key in the track graph | 70.00 | 28.0 |
| ceiling: album in the album graph (release level) | 82.50 | 33.0 |
| album reached in top 100 (w=30) | 15.00 | 6.0 |
| two-stage oracle track (k=1) | 15.00 | 6.0 |
| two-stage r* (k=1) | 5.00 | 2.0 |
| two-stage featured, position (k=1) | 5.00 | 2.0 |
| two-stage position (k=1) | 7.50 | 3.0 |
| two-stage buyers (k=1) | 5.00 | 2.0 |
| two-stage random track (k=1) | 5.00 | 2.0 |
| two-stage r* (k=2) | 7.50 | 3.0 |
| two-stage r* (k=3) | 7.50 | 3.0 |
| two-stage random track (k=3) | 6.25 | 2.5 |
| chance: random album stage, r* | 0.00 | 0.0 |
| direct track pop w=120 | 5.00 | 2.0 |
| direct track pop w=120, tie_seed 0 | 5.00 | 2.0 |
| direct track pop w=30 | 5.00 | 2.0 |
| direct track pop w=60 | 2.50 | 1.0 |
| direct track pop w=365 | 7.50 | 3.0 |
| direct track pop w=None | 7.50 | 3.0 |

## The fan task, R0 fans, single-track targets

### fans T1: 155 cases, 4672 single-track targets

| quantity | macro % | micro hits |
|---|---|---|
| ceiling: target key in the track graph | 37.74 | 1663.0 |
| ceiling: album in the album graph (release level) | 54.70 | 2514.0 |
| album reached in top 100 (w=30) | 2.73 | 118.0 |
| two-stage oracle track (k=1) | 2.40 | 95.0 |
| two-stage r* (k=1) | 1.34 | 51.0 |
| two-stage featured, position (k=1) | 1.07 | 40.0 |
| two-stage position (k=1) | 0.67 | 29.0 |
| two-stage buyers (k=1) | 1.40 | 53.0 |
| two-stage random track (k=1) | 0.60 | 25.9 |
| two-stage r* (k=2) | 1.50 | 51.0 |
| two-stage r* (k=3) | 1.33 | 51.0 |
| two-stage random track (k=3) | 1.00 | 41.5 |
| chance: random album stage, r* | 0.00 | 0.0 |
| direct track pop w=120 | 0.97 | 32.0 |
| direct track pop w=120, tie_seed 0 | 1.01 | 35.0 |
| direct track pop w=30 | 0.63 | 25.0 |
| direct track pop w=60 | 0.88 | 33.0 |
| direct track pop w=365 | 0.77 | 29.0 |
| direct track pop w=None | 0.74 | 28.0 |

### H2 fans T1: within-album choice C on 3965 targets with n >= 2 (151 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 31.03 | 1166 | +6.04 [+3.62, +8.61] | - | [+5.45, +6.35] |
| feat | 26.80 | 1011 | +1.80 [-0.69, +4.47] | - | [+1.19, +2.15] |
| pos | 25.56 | 927 | +0.57 [-1.68, +3.08] | - | [-0.06, +0.90] |
| buyers | 32.33 | 1213 | +7.33 [+5.02, +9.91] | - | [+6.99, +7.66] |
| random (1/n) | 25.00 | 960.3 | | | |
| oracle | 100 | | | | |

tracklist source: {'nst': 2113, 'unknown': 1656, 'tl': 196}; median n 4; target is featured 19.8%, has in-sample buyers 37.2%

### H3 fans T1: two-stage (w=30, r*, k=1) minus direct track pop (w=120), R@100

- case-level: +0.37 [-0.17, +0.86]
- micro hits 51 vs 32, discordant (31, 12)
- k=2: +0.53 [+0.19, +0.92], micro 51
- k=3: +0.35 [+0.01, +0.74], micro 51
- oracle-track two-stage minus direct: +1.43 [+0.93, +1.95]
- random-track two-stage minus direct: -0.37 [-0.78, -0.03]
- against direct with tie_seed 0: +0.33 [-0.21, +0.84]
- sensitivity, against the best direct window in hindsight (w=120): +0.37 [-0.17, +0.86]

### fans T2: 137 cases, 2758 single-track targets

| quantity | macro % | micro hits |
|---|---|---|
| ceiling: target key in the track graph | 35.14 | 925.0 |
| ceiling: album in the album graph (release level) | 52.22 | 1480.0 |
| album reached in top 100 (w=30) | 3.50 | 92.0 |
| two-stage oracle track (k=1) | 3.27 | 81.0 |
| two-stage r* (k=1) | 1.20 | 33.0 |
| two-stage featured, position (k=1) | 1.48 | 37.0 |
| two-stage position (k=1) | 1.02 | 26.0 |
| two-stage buyers (k=1) | 1.13 | 31.0 |
| two-stage random track (k=1) | 0.90 | 20.7 |
| two-stage r* (k=2) | 1.14 | 33.0 |
| two-stage r* (k=3) | 1.30 | 29.0 |
| two-stage random track (k=3) | 1.02 | 23.3 |
| chance: random album stage, r* | 0.00 | 0.0 |
| direct track pop w=120 | 0.34 | 17.0 |
| direct track pop w=120, tie_seed 0 | 0.34 | 17.0 |
| direct track pop w=30 | 0.83 | 22.0 |
| direct track pop w=60 | 0.40 | 19.0 |
| direct track pop w=365 | 1.11 | 18.0 |
| direct track pop w=None | 0.61 | 18.0 |

### H2 fans T2: within-album choice C on 2341 targets with n >= 2 (131 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 31.97 | 703 | +8.20 [+4.73, +12.12] | - | [+7.64, +8.53] |
| feat | 27.06 | 644 | +3.29 [+0.32, +6.71] | - | [+2.70, +3.58] |
| pos | 23.72 | 585 | -0.06 [-2.81, +3.03] | - | [-0.63, +0.21] |
| buyers | 29.43 | 692 | +5.66 [+2.63, +8.93] | - | [+5.13, +6.00] |
| random (1/n) | 23.77 | 550.2 | | | |
| oracle | 100 | | | | |

tracklist source: {'nst': 1381, 'unknown': 841, 'tl': 119}; median n 4; target is featured 21.9%, has in-sample buyers 34.2%

### H3 fans T2: two-stage (w=30, r*, k=1) minus direct track pop (w=120), R@100

- case-level: +0.86 [+0.26, +1.61]
- micro hits 33 vs 17, discordant (28, 12)
- k=2: +0.81 [+0.31, +1.47], micro 33
- k=3: +0.96 [+0.31, +1.78], micro 29
- oracle-track two-stage minus direct: +2.94 [+1.70, +4.39]
- random-track two-stage minus direct: +0.56 [+0.06, +1.29]
- against direct with tie_seed 0: +0.86 [+0.25, +1.61]
- sensitivity, against the best direct window in hindsight (w=365): +0.09 [-1.71, +1.43]

### fans T3: 100 cases, 1727 single-track targets

| quantity | macro % | micro hits |
|---|---|---|
| ceiling: target key in the track graph | 35.18 | 597.0 |
| ceiling: album in the album graph (release level) | 51.26 | 904.0 |
| album reached in top 100 (w=30) | 3.41 | 47.0 |
| two-stage oracle track (k=1) | 2.84 | 33.0 |
| two-stage r* (k=1) | 1.67 | 15.0 |
| two-stage featured, position (k=1) | 1.69 | 14.0 |
| two-stage position (k=1) | 0.62 | 11.0 |
| two-stage buyers (k=1) | 1.58 | 13.0 |
| two-stage random track (k=1) | 0.69 | 10.3 |
| two-stage r* (k=2) | 1.28 | 8.0 |
| two-stage r* (k=3) | 0.24 | 5.0 |
| two-stage random track (k=3) | 0.21 | 4.7 |
| chance: random album stage, r* | 0.00 | 0.0 |
| direct track pop w=120 | 0.63 | 11.0 |
| direct track pop w=120, tie_seed 0 | 0.63 | 11.0 |
| direct track pop w=30 | 0.52 | 10.0 |
| direct track pop w=60 | 0.83 | 13.0 |
| direct track pop w=365 | 0.44 | 10.0 |
| direct track pop w=None | 0.31 | 7.0 |

### H2 fans T3: within-album choice C on 1466 targets with n >= 2 (96 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 34.02 | 452 | +9.36 [+4.81, +13.98] | - | [+8.58, +9.99] |
| feat | 28.77 | 392 | +4.11 [+0.10, +8.41] | - | [+3.28, +4.68] |
| pos | 25.79 | 364 | +1.13 [-2.16, +4.71] | - | [+0.30, +1.67] |
| buyers | 33.77 | 455 | +9.10 [+5.01, +13.42] | - | [+8.32, +9.72] |
| random (1/n) | 24.66 | 358.2 | | | |
| oracle | 100 | | | | |

tracklist source: {'nst': 841, 'unknown': 554, 'tl': 71}; median n 4; target is featured 20.8%, has in-sample buyers 36.0%

### H3 fans T3: two-stage (w=30, r*, k=1) minus direct track pop (w=120), R@100

- case-level: +1.05 [-0.23, +3.27]
- micro hits 15 vs 11, discordant (10, 6)
- k=2: +0.66 [-0.75, +2.90], micro 8
- k=3: -0.39 [-0.97, +0.09], micro 5
- oracle-track two-stage minus direct: +2.21 [+0.64, +4.62]
- random-track two-stage minus direct: +0.07 [-0.53, +0.66]
- against direct with tie_seed 0: +1.05 [-0.23, +3.27]
- sensitivity, against the best direct window in hindsight (w=60): +0.85 [-0.47, +3.09]

### H2 fans pooled T1-T3 (cases fan x cutoff, clustered by fan): within-album choice C on 7772 targets with n >= 2 (378 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 32.12 | 2321 | +7.63 [+5.61, +9.61] | - | - |
| feat | 27.39 | 2047 | +2.90 [+1.06, +4.73] | - | - |
| pos | 24.98 | 1876 | +0.49 [-1.15, +2.21] | - | - |
| buyers | 31.69 | 2360 | +7.20 [+5.27, +9.23] | - | - |
| random (1/n) | 24.49 | 1868.7 | | | |
| oracle | 100 | | | | |

tracklist source: {'nst': 4335, 'unknown': 3051, 'tl': 386}; median n 4; target is featured 20.6%, has in-sample buyers 36.0%

### H2 fans pooled, albums of known size only (sensitivity): within-album choice C on 4721 targets with n >= 2 (360 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 37.98 | 1717 | +15.09 [+12.79, +17.20] | - | - |
| feat | 34.90 | 1609 | +12.01 [+9.77, +14.20] | - | - |
| pos | 31.10 | 1438 | +8.22 [+6.22, +10.15] | - | - |
| buyers | 32.90 | 1496 | +10.01 [+7.69, +12.21] | - | - |
| random (1/n) | 22.89 | 1072.0 | | | |
| oracle | 100 | | | | |

tracklist source: {'nst': 4335, 'tl': 386}; median n 4; target is featured 33.9%, has in-sample buyers 46.5%

### H2 person pre-ship, full tracklist only (sensitivity): within-album choice C on 327 targets with n >= 2 (16 cases)

| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |
|---|---|---|---|---|---|
| rstar | 44.49 | 146 | +24.14 [+13.58, +37.38] | - | [+19.16, +26.59] |
| feat | 39.75 | 124 | +19.40 [+8.98, +32.79] | - | [+14.11, +21.54] |
| pos | 38.94 | 114 | +18.58 [+8.30, +31.18] | - | [+13.24, +20.49] |
| buyers | 35.53 | 141 | +15.18 [+8.96, +21.91] | - | [+13.19, +17.04] |
| random (1/n) | 20.35 | 74.4 | | | |
| oracle | 100 | | | | |

tracklist source: {'tl': 327}; median n 4; target is featured 37.9%, has in-sample buyers 53.8%

## H4 transfer

Kendall tau over within-album rankers ['rstar', 'feat', 'pos', 'buyers', 'random'], fans pooled vs person pre-ship C: 0.60
fan order: rstar > buyers > feat > pos > random
person order: rstar > feat > pos > buyers > random

## Post hoc, not registered: r* against the shipped card's track (position 1) and the featured track

- person pre-ship: C(r*) minus C(pos) +5.88 [-4.51, +15.80], two-stage +5.88 [-7.43, +17.98]; discordant (70, 35)
- person pre-ship: C(r*) minus C(feat) +5.26 [-2.01, +12.82], two-stage +5.26 [-3.90, +15.67]; discordant (52, 27)
- person pre-ship, targets whose album is in the top 100: 31; C r* 12, pos 7, feat 14, random 6.3
- fans pooled: C(r*) minus C(pos) +7.14 [+5.26, +8.98]; discordant (1046, 601)
- fans pooled: C(r*) minus C(feat) +4.73 [+3.23, +6.28]; discordant (749, 475)
- fans pooled, targets whose album is in the top 100: 253; C r* 95, pos 62, feat 87, random 52.9
