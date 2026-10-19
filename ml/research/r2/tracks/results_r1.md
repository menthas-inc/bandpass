# r2-tracks review 1 results (prereg addendum 1)

Reproduction: review-1 val rows (9157, 53), round-2 rows (9157, 53); round-2 columns equal: True

Populations: R0 train 494 fans / 3022 carts / 23839 targets; R0 val 185 / 1205 / 9157; person strict pre-ship 16 carts / 362 targets.

## P1: C(r*) against featured and position 1 (tracks[0]); known-size albums, n >= 2, cart units

| population | r* - featured | r* - position | featured - position | C r* / feat / pos / 1/n |
|---|---|---|---|---|
| **R0 train (fresh, decisive now)** | +3.89 [+2.71, +5.01] (2457 carts, 471 units) | +6.09 [+4.58, +7.44] (2457 carts, 471 units) | +2.20 [+1.04, +3.37] (2457 carts, 471 units) | 38.4 / 34.5 / 32.3 / 23.3 |
| R0 train T1 | +4.93 [+3.32, +6.51] (1209 carts, 404 units) | +7.54 [+5.61, +9.54] (1209 carts, 404 units) | +2.61 [+1.17, +4.14] (1209 carts, 404 units) | 39.5 / 34.5 / 31.9 / 23.3 |
| R0 train T2 | +2.49 [+0.64, +4.39] (822 carts, 334 units) | +4.55 [+2.13, +7.03] (822 carts, 334 units) | +2.06 [+0.13, +3.97] (822 carts, 334 units) | 37.8 / 35.3 / 33.2 / 23.4 |
| R0 train T3 | +3.62 [+0.69, +6.35] (426 carts, 215 units) | +4.93 [+1.72, +8.02] (426 carts, 215 units) | +1.31 [-1.48, +4.09] (426 carts, 215 units) | 36.4 / 32.8 / 31.4 / 23.0 |
| R0 val (seen) | +2.08 [+0.48, +3.75] (978 carts, 177 units) | +5.53 [+3.46, +7.53] (978 carts, 177 units) | +3.44 [+1.55, +5.32] (978 carts, 177 units) | 38.0 / 35.9 / 32.5 / 23.6 |
| person strict, pre-ship (exposure-confounded) | +0.09 [-8.95, +9.26] (16 carts, 16 units) | +0.79 [-10.49, +11.91] (16 carts, 16 units) | +0.70 [-7.14, +7.21] (16 carts, 16 units) | 39.5 / 39.4 / 38.7 / 20.3 |
- R0 train, target has 0 in-sample buyers (6485 targets): C r* 22.3, feat 29.9, pos 29.1, 1/n 22.6
- R0 train, target has >= 1 (6128 targets): C r* 55.7, feat 39.7, pos 35.6, 1/n 24.1
- R0 val, target has 0 in-sample buyers (2528 targets): C r* 23.2, feat 30.8, pos 28.7, 1/n 22.4
- R0 val, target has >= 1 (2193 targets): C r* 54.5, feat 41.1, pos 36.7, 1/n 25.0
- person strict, target has 0 in-sample buyers (180 targets): C r* 21.6, feat 32.3, pos 37.5, 1/n 19.6
- person strict, target has >= 1 (151 targets): C r* 71.7, feat 52.8, pos 33.9, 1/n 26.0

## P2: the thresholded rule, m frozen on R0 train

| rule | C on R0 train (pooled, cart-level) |
|---|---|
| rstar | 38.37 |
| thr2 | 38.03 |
| thr3 | 37.59 |
| thr5 | 36.37 |
| thr10 | 34.95 |
| feat | 34.48 |

Frozen: rstar.

- R0 val: rstar - r* +0.00 [+0.00, +0.00] (978 carts, 177 units); rstar - featured +2.08 [+0.48, +3.75] (978 carts, 177 units); rstar - position +5.53 [+3.46, +7.53] (978 carts, 177 units)
- person strict: rstar - r* +0.00 [+0.00, +0.00] (16 carts, 16 units); rstar - featured +0.09 [-8.95, +9.26] (16 carts, 16 units); rstar - position +0.79 [-10.49, +11.91] (16 carts, 16 units)

## P3: direction 2 against RP3beta and EASE (track R@100, all single-track targets, cart units)

Tuning on R0 train T1:

| ranker | R@100 |
|---|---|
| direct pop w=120 | 0.89 |
| direct rp3 b=0.0 | 0.32 |
| direct rp3 b=0.25 | 0.11 |
| direct rp3 b=0.5 | 0.08 |
| direct rp3 b=0.75 | 0.08 |
| direct ease l=50 | 0.58 |
| direct ease l=200 | 0.64 |
| direct ease l=1000 | 0.66 |
| direct ease l=5000 | 0.86 |
| direct own items (neg) | 0.45 |
| two-stage RP3 album b=0.0, r* | 0.83 |
| two-stage RP3 album b=0.25, r* | 0.32 |
| two-stage RP3 album b=0.5, r* | 0.05 |
| two-stage RP3 album b=0.75, r* | 0.08 |
| two-stage pop w=30, r* | 1.20 |

Frozen: direct RP3 b=0.0, EASE l=5000, album RP3 b=0.0; best direct = pop w=120; best two-stage = pop.

| population | quantity | value |
|---|---|---|
| R0 val | **best direct (pop w=120) - best two-stage (pop)** | -0.47 [-0.85, -0.13] (1205 carts, 185 units) |
| R0 val | direct rp3 b=0.0 - two-stage pop | -0.70 [-1.11, -0.34] (1205 carts, 185 units) |
| R0 val | direct ease l=5000 - two-stage pop | -0.39 [-0.83, +0.02] (1205 carts, 185 units) |
| R0 val | direct pop w=120 - two-stage pop | -0.47 [-0.85, -0.13] (1205 carts, 185 units) |
| R0 val | direct own items (neg) - two-stage pop | -0.72 [-1.13, -0.35] (1205 carts, 185 units) |
| R0 val | two-stage RP3 album - two-stage pop | -0.22 [-0.63, +0.20] (1205 carts, 185 units) |
| R0 val | album R@100: RP3 - pop | -0.78 [-1.38, -0.14] (1205 carts, 185 units) |
| R0 val | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | 2.61 / 1.84 / 1.01 / 0.79 / 0.54 / 0.31 / 0.62 / 0.29 |
| R0 val | carry-over factor (two-stage gain / album gain) | 0.29 |
| R0 val T1 | **best direct (pop w=120) - best two-stage (pop)** | -0.30 [-0.79, +0.12] (555 carts, 155 units) |
| R0 val T1 | direct rp3 b=0.0 - two-stage pop | -0.59 [-1.11, -0.14] (555 carts, 155 units) |
| R0 val T1 | direct ease l=5000 - two-stage pop | -0.11 [-0.70, +0.48] (555 carts, 155 units) |
| R0 val T1 | direct pop w=120 - two-stage pop | -0.30 [-0.79, +0.12] (555 carts, 155 units) |
| R0 val T1 | direct own items (neg) - two-stage pop | -0.70 [-1.31, -0.19] (555 carts, 155 units) |
| R0 val T1 | two-stage RP3 album - two-stage pop | -0.08 [-0.50, +0.34] (555 carts, 155 units) |
| R0 val T1 | album R@100: RP3 - pop | -0.16 [-0.88, +0.52] (555 carts, 155 units) |
| R0 val T1 | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | 2.16 / 2.00 / 0.99 / 0.91 / 0.69 / 0.40 / 0.88 / 0.29 |
| R0 val T1 | carry-over factor (two-stage gain / album gain) | 0.47 |
| R0 val T2 | **best direct (pop w=120) - best two-stage (pop)** | -0.74 [-1.46, -0.18] (394 carts, 137 units) |
| R0 val T2 | direct rp3 b=0.0 - two-stage pop | -0.92 [-1.59, -0.38] (394 carts, 137 units) |
| R0 val T2 | direct ease l=5000 - two-stage pop | -0.60 [-1.32, +0.01] (394 carts, 137 units) |
| R0 val T2 | direct pop w=120 - two-stage pop | -0.74 [-1.46, -0.18] (394 carts, 137 units) |
| R0 val T2 | direct own items (neg) - two-stage pop | -0.81 [-1.57, -0.15] (394 carts, 137 units) |
| R0 val T2 | two-stage RP3 album - two-stage pop | -0.43 [-1.23, +0.35] (394 carts, 137 units) |
| R0 val T2 | album R@100: RP3 - pop | -1.81 [-3.28, -0.32] (394 carts, 137 units) |
| R0 val T2 | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | 3.66 / 1.85 / 1.10 / 0.67 / 0.37 / 0.18 / 0.51 / 0.30 |
| R0 val T2 | carry-over factor (two-stage gain / album gain) | 0.24 |
| R0 val T3 | **best direct (pop w=120) - best two-stage (pop)** | -0.43 [-1.42, +0.19] (256 carts, 100 units) |
| R0 val T3 | direct rp3 b=0.0 - two-stage pop | -0.59 [-1.73, +0.25] (256 carts, 100 units) |
| R0 val T3 | direct ease l=5000 - two-stage pop | -0.66 [-1.73, +0.02] (256 carts, 100 units) |
| R0 val T3 | direct pop w=120 - two-stage pop | -0.43 [-1.42, +0.19] (256 carts, 100 units) |
| R0 val T3 | direct own items (neg) - two-stage pop | -0.62 [-1.66, +0.07] (256 carts, 100 units) |
| R0 val T3 | two-stage RP3 album - two-stage pop | -0.21 [-1.35, +0.65] (256 carts, 100 units) |
| R0 val T3 | album R@100: RP3 - pop | -0.52 [-1.76, +0.62] (256 carts, 100 units) |
| R0 val T3 | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | 1.98 / 1.46 / 0.91 / 0.69 / 0.48 / 0.32 / 0.25 / 0.29 |
| R0 val T3 | carry-over factor (two-stage gain / album gain) | 0.41 |
| person strict | **best direct (pop w=120) - best two-stage (pop)** | +0.47 [-1.05, +2.15] (16 carts, 16 units) |
| person strict | direct rp3 b=0.0 - two-stage pop | -1.19 [-3.16, +0.52] (16 carts, 16 units) |
| person strict | direct ease l=5000 - two-stage pop | -1.81 [-3.63, -0.38] (16 carts, 16 units) |
| person strict | direct pop w=120 - two-stage pop | +0.47 [-1.05, +2.15] (16 carts, 16 units) |
| person strict | direct own items (neg) - two-stage pop | -2.32 [-4.28, -0.76] (16 carts, 16 units) |
| person strict | two-stage RP3 album - two-stage pop | -2.32 [-4.28, -0.76] (16 carts, 16 units) |
| person strict | album R@100: RP3 - pop | -6.00 [-10.15, -2.61] (16 carts, 16 units) |
| person strict | levels: album pop / album RP3 / two pop / two RP3 / direct pop / RP3 / EASE / neg | 6.00 / 0.00 / 2.32 / 0.00 / 2.79 / 1.13 / 0.52 / 0.00 |
| person strict | carry-over factor (two-stage gain / album gain) | 0.39 |

## P4: controls and leftovers

- R0 val: two-stage pop w=30 r*, seeded ties 1.01, index ties 0.94; difference -0.07 [-0.20, +0.07] (1205 carts, 185 units)
- person strict: two-stage pop w=30 r*, seeded ties 2.32, index ties 2.32; difference +0.00 [+0.00, +0.00] (16 carts, 16 units)
- H4 without the random anchor, R0 val (known size) vs person strict over ('rstar', 'feat', 'pos', 'buyers'): tau 0.67, bootstrap [-0.33, 1.00]
  fan order: rstar > feat > buyers > pos; person order: rstar > feat > pos > buyers

Reproduction, person strict: round-2 (402, 49), review-1 (402, 68), round-2 columns equal: True
