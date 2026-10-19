# Review 1 tables (prereg addendum 3)

Snapshot crawl-20261017T184704, 0 calls. Frozen configs: band `rp3|a=0.75,b=0.0` against `pop2|w=30,g=2`, `pop|w=730` and its shuffled twin.

## P1. Band on the person's carts (pre-ship, strict)

15 carts with a new-band target, 193 targets, 9 quarters; ceiling 75.49; mean targets a cart 12.9.

| ranker | R@20 | R@100 | AUC |
|---|---|---|---|
| `rp3|a=0.75,b=0.0` | 2.92 | 14.34 | 77.38 |
| `pop2|w=30,g=2` | 3.74 | 13.52 | 77.90 |
| `pop|w=730` | 2.52 | 13.41 | 79.59 |
| `shuf-rp3|a=0.75,b=0.0` | 2.38 | 11.32 | 82.36 |
| `blend|w=30,g=2` | 3.74 | 13.35 | 79.56 |
| `rrp3|w=365,a=0.75` | 2.46 | 9.94 | 79.07 |
| `rrp3|w=120,a=0.5` | 2.54 | 11.08 | 75.81 |
| `ctl|random` | 0.00 | 0.83 | 56.59 |

| difference | metric | carts resampled | quarters resampled | MDE (carts) |
|---|---|---|---|---|
| rp3|a=0.75,b=0.0 minus pop2|w=30,g=2 | recall@100 | +0.82 [-1.36, +3.33] | +0.82 [-1.45, +3.47] | 3.31 |
| rp3|a=0.75,b=0.0 minus pop2|w=30,g=2 | recall@20 | -0.82 [-3.33, +0.87] | -0.82 [-2.78, +0.93] | 3.14 |
| rp3|a=0.75,b=0.0 minus pop2|w=30,g=2 | auc | -0.52 [-3.56, +2.56] | -0.52 [-2.30, +2.10] | 4.42 |
| rp3|a=0.75,b=0.0 minus pop|w=730 | recall@100 | +0.94 [+0.00, +1.97] | +0.94 [+0.00, +1.92] | 1.39 |
| rp3|a=0.75,b=0.0 minus pop|w=730 | recall@20 | +0.40 [-1.01, +2.36] | +0.40 [-0.95, +2.07] | 2.51 |
| rp3|a=0.75,b=0.0 minus pop|w=730 | auc | -2.21 [-5.40, +1.03] | -2.21 [-4.62, +1.54] | 4.55 |
| rp3|a=0.75,b=0.0 minus shuf-rp3|a=0.75,b=0.0 | recall@100 | +3.03 [+0.00, +7.62] | +3.03 [+0.23, +8.22] | 5.48 |
| rp3|a=0.75,b=0.0 minus shuf-rp3|a=0.75,b=0.0 | recall@20 | +0.54 [-0.87, +2.50] | +0.54 [-0.77, +2.09] | 2.46 |
| rp3|a=0.75,b=0.0 minus shuf-rp3|a=0.75,b=0.0 | auc | -4.98 [-11.88, +0.70] | -4.98 [-11.65, +2.26] | 9.14 |
| blend|w=30,g=2 minus pop2|w=30,g=2 | recall@100 | -0.17 [-2.79, +2.57] | -0.17 [-3.06, +2.85] | |
| rrp3|w=365,a=0.75 minus pop2|w=30,g=2 | recall@100 | -3.58 [-8.20, +0.46] | -3.58 [-8.35, -1.00] | |

Hindsight-best popularity on the carts (R@100): `pop2|w=30,g=1` 13.71; rp3 minus it +0.63 [-2.38, +3.73] (selection on the test set, so optimistic for popularity).

## P4. Transfer at band, R@100, point Kendall tau (no interval, see prereg addendum 3)

| configs | person side | n | tau |
|---|---|---|---|
| rp3 | quarters (9) | 12 | 0.69 |
| rp3 | carts | 12 | 0.75 |
| pop+pop2 | quarters (9) | 24 | 0.39 |
| pop+pop2 | carts | 24 | 0.36 |
| pop+pop2+rp3 | quarters (9) | 36 | 0.53 |
| pop+pop2+rp3 | carts | 36 | 0.47 |
| pop+pop2+rp3+ease | quarters (9) | 48 | 0.50 |
| pop+pop2+rp3+ease | carts | 36 | 0.47 |

The decision itself: the fan task says walk over popularity. On the person, each family that holds on fans, frozen config minus pop2 (R@100):

| family | config | fan R0 T1 | person quarters (origin-level) | person carts |
|---|---|---|---|---|
| rp3 | `rp3|a=0.75,b=0.0` | +3.39 [+2.20, +4.68] | +1.31 [-3.09, +6.04] | +0.82 [-1.36, +3.33] |
| blend | `blend|w=30,g=2` | +2.63 [+1.72, +3.64] | -0.58 [-3.09, +1.12] | -0.17 [-2.79, +2.57] |
| rrp3 | `rrp3|w=365,a=0.75` | +2.70 [+1.43, +4.07] | -5.52 [-11.65, -0.78] | -3.58 [-8.20, +0.46] |
| core2-rp3 | `core2-rp3|a=0.75,b=0.0` | +3.36 [+2.18, +4.66] | +1.31 [-3.09, +6.04] | not run |
| ease | `ease|l=1000` | +3.11 [+1.75, +4.46] | -1.53 [-6.05, +2.58] | not run |

## P2. Replication on fans never used as cases (strict, frozen configs, R@100)

| cutoff | population | cases | rp3 | pop2 | rp3 minus pop2 | rp3 minus pop w=730 | rp3 minus twin |
|---|---|---|---|---|---|---|---|
| T1 | R0-train | 452 | 12.75 | 9.53 | +3.22 [+2.40, +4.13] | +3.89 [+3.10, +4.82] | +4.89 [+4.01, +5.88] |
| T1 | FULL-train | 798 | 12.34 | 9.37 | +2.97 [+2.43, +3.53] | +3.43 [+2.91, +4.04] | +4.22 [+3.67, +4.89] |
| T1 | R0-val (check: the round's rows) | 168 | 12.82 | 9.44 | +3.39 [+2.20, +4.68] | +3.80 [+2.63, +5.06] | +5.41 [+4.07, +6.82] |
| T1 | NEW-val (this round's config) | 126 | 13.20 | 10.09 | +3.11 [+1.73, +4.69] | +3.66 [+2.27, +5.25] | +4.43 [+3.04, +6.01] |
| T2 | R0-train | 377 | 11.94 | 9.24 | +2.70 [+1.80, +3.63] | +2.82 [+1.95, +3.71] | +4.31 [+3.38, +5.29] |
| T2 | FULL-train | 661 | 11.64 | 9.25 | +2.40 [+1.57, +3.21] | +2.94 [+2.20, +3.77] | +4.19 [+3.43, +5.04] |
| T2 | R0-val (check: the round's rows) | 138 | 10.59 | 7.68 | +2.91 [+1.78, +4.15] | +2.76 [+1.49, +4.05] | +4.25 [+2.88, +5.65] |
| T2 | NEW-val (this round's config) | 103 | 13.03 | 9.07 | +3.96 [+2.23, +5.83] | +3.52 [+1.93, +5.41] | +3.87 [+2.39, +5.58] |
| T3 | R0-train | 257 | 11.56 | 8.30 | +3.26 [+1.18, +5.42] | +2.64 [+0.71, +4.76] | +4.98 [+3.05, +7.14] |
| T3 | FULL-train | 422 | 11.05 | 8.24 | +2.82 [+1.52, +4.28] | +2.34 [+1.07, +3.77] | +4.24 [+2.96, +5.63] |
| T3 | R0-val (check: the round's rows) | 106 | 11.43 | 9.23 | +2.20 [+0.45, +4.02] | +2.78 [+1.09, +4.52] | +4.58 [+2.42, +6.83] |
| T3 | NEW-val (this round's config) | 53 | 9.27 | 6.55 | +2.72 [+0.49, +5.65] | +1.90 [-0.29, +4.68] | +1.76 [-3.35, +5.95] |
| T4 | val+train, all pages | 447 | 9.60 | 8.00 | +1.60 [+0.38, +2.85] | +1.88 [+0.89, +2.96] | +3.50 [+2.28, +4.66] |
| T4 | R0 val+train | 274 | 9.56 | 7.75 | +1.81 [+0.39, +3.35] | +2.04 [+0.72, +3.42] | +4.16 [+2.75, +5.61] |

## P5. Closeness: band rp3 minus pop2 R@100 by decile of s (cut per cutoff), T1 to T3 pooled, fan-clustered

| decile of s | cases | fans | median s | rp3 minus pop2 | rp3 minus twin |
|---|---|---|---|---|---|
| top decile | 259 | 145 | 41 | +2.92 [+1.97, +4.00] | +3.29 [+2.31, +4.40] |
| deciles 8-9 | 516 | 271 | 34 | +2.64 [+1.89, +3.42] | +3.14 [+2.50, +3.85] |
| deciles 0-4 | 1288 | 633 | 14 | +2.95 [+2.37, +3.57] | +4.80 [+4.17, +5.45] |
| all | 2575 | 1241 | 21 | +2.83 [+2.40, +3.30] | +4.26 [+3.84, +4.69] |

## P3. 012 (shipped, fixed port) against two-window popularity, album, R0 val, strict

| cutoff | cases | 012 R@100 | pop2 R@100 | pop2 minus 012 R@100 | AUC: pop2 cut to 1,000 minus 012 | AUC within the port's pool: pop2 minus 012 | targets in pool |
|---|---|---|---|---|---|---|---|
| T1 | 171 | 0.67 | 2.87 | +2.20 [+1.40, +3.15] | +3.31 [+2.04, +4.64] | +18.58 [+12.51, +24.55] | 272 of 5212 |
| T2 | 143 | 0.81 | 2.15 | +1.34 [+0.29, +2.28] | +3.39 [+1.17, +5.64] | +14.27 [+6.24, +21.79] | 185 of 3287 |
| T3 | 108 | 0.45 | 2.33 | +1.88 [+0.76, +3.21] | +5.37 [+2.36, +8.21] | +7.33 [-3.01, +17.71] | 106 of 2010 |

## P1 secondary: carts since 2021 (52 carts, 579 targets)

| difference | R@100, carts resampled | quarters resampled |
|---|---|---|
| rp3|a=0.75,b=0.0 minus pop2|w=30,g=2 | -0.64 [-2.07, +0.71] | -0.64 [-1.96, +0.63] |
| rp3|a=0.75,b=0.0 minus pop|w=730 | -0.67 [-1.96, +0.60] | -0.67 [-2.18, +0.83] |
| rp3|a=0.75,b=0.0 minus shuf-rp3|a=0.75,b=0.0 | +1.07 [-0.17, +2.58] | +1.07 [-0.12, +2.76] |

## S10. Co-buyer popularity (the fan-task mirror of the person's popularity), band, strict, R@100

Selected on R0-val T1: `cbpop|k=3,v=two` 11.09, `cbpop|k=3,v=all` 11.07, `cbpop|k=1,v=two` 9.95, `cbpop|k=1,v=all` 9.49, `cbpop|k=9,v=two` 6.87, `cbpop|k=9,v=all` 6.50. Frozen: `cbpop|k=3,v=two`.

| cutoff | population | cases | cbpop | rp3 minus cbpop | cbpop minus pop2 | rp3 minus pop2 |
|---|---|---|---|---|---|---|
| T1 | R0-train | 452 | 11.71 | +1.04 [+0.06, +2.02] | +2.17 [+1.40, +3.08] | +3.22 [+2.40, +4.13] |
| T1 | FULL-train | 798 | 11.34 | +1.00 [+0.38, +1.61] | +1.97 [+1.45, +2.54] | +2.97 [+2.43, +3.53] |
| T2 | R0-train | 377 | 11.31 | +0.63 [-0.36, +1.57] | +2.07 [+1.21, +2.96] | +2.70 [+1.80, +3.63] |
| T2 | FULL-train | 661 | 10.85 | +0.80 [-0.05, +1.65] | +1.60 [+1.00, +2.24] | +2.40 [+1.57, +3.21] |
| T3 | R0-train | 257 | 10.17 | +1.38 [-0.49, +3.55] | +1.87 [+0.68, +3.25] | +3.26 [+1.18, +5.42] |
| T3 | FULL-train | 422 | 10.07 | +0.98 [-0.34, +2.42] | +1.84 [+0.96, +2.74] | +2.82 [+1.52, +4.28] |

Person carts (2024): `cbpop|k=3,v=two` R@100 13.52; minus pop2 +0.00 [+0.00, +0.00]; rp3 minus it +0.82 [-1.36, +3.33].
- `cbpop|k=1,v=all` R@100 12.12
- `cbpop|k=1,v=two` R@100 13.52
- `cbpop|k=3,v=all` R@100 12.12
- `cbpop|k=3,v=two` R@100 13.52
- `cbpop|k=9,v=all` R@100 11.01
- `cbpop|k=9,v=two` R@100 13.52

## P3 person: 012 on the person's album carts (2024, pre-ship, strict; 16 carts, 326 targets)

- `012|l2=0.01,steps=120` R@20 0.48, R@100 0.94, AUC 65.96, ceiling 49.36
- `pop2|w=30,g=0.5` R@20 2.78, R@100 5.65, AUC 76.65, ceiling 49.36
- `pop2|w=60,g=2` R@20 2.31, R@100 3.93, AUC 76.44, ceiling 49.36
- pop2|w=30,g=0.5 minus 012, recall@100: carts +4.70 [+1.91, +7.42]; quarters +4.70 [+2.01, +7.14]
- pop2|w=30,g=0.5 minus 012, recall@20: carts +2.30 [+0.88, +3.95]; quarters +2.30 [+1.01, +3.73]
- pop2|w=60,g=2 minus 012, auc: carts +10.48 [+3.89, +16.60]; quarters +10.48 [+1.90, +17.76]

## P4 extra: point tau with co-buyer popularity (tau_cb.py)

- carts 2024 rp3+cbpop n=18 tau 0.61
- carts 2024 rp3+pop+pop2 n=36 tau 0.47
- carts 2024 rp3+pop+pop2+cbpop n=42 tau 0.42
- carts 2021 rp3+cbpop n=12 tau 0.85
- carts 2021 rp3+pop+pop2 n=36 tau 0.30
- carts 2021 rp3+pop+pop2+cbpop n=36 tau 0.30
