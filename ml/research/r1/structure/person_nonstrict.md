# The person's pre-ship holdout (out_n_T1)

Configs frozen from the fan task (R0, strict, T1). Each cell: difference in points; first interval origin-level (primary), second evalkit's origin-then-target.

## album

9 origins, 326 targets, ceiling 41.23 (mean over origins).

| family | metric | config | value | pop tuned | vs pop (origin-level) | vs pop (evalkit) |
|---|---|---|---|---|---|---|
| rp3 | recall@20 | `rp3|a=0.5,b=0.0` | 0.69 | `pop2|w=30,g=0.5` 2.04 | -1.35 [-3.26, -0.15] | -1.35 [-4.16, +0.00] |
| rp3 | recall@100 | `rp3|a=0.5,b=0.0` | 3.52 | `pop2|w=30,g=0.5` 4.72 | -1.20 [-3.38, +0.31] | -1.20 [-4.23, +0.62] |
| rp3 | auc | `rp3|a=0.5,b=0.0` | 75.54 | `pop2|w=60,g=2` 78.56 | -3.02 [-8.33, +1.82] | -3.02 [-10.48, +5.08] |
| ease | recall@20 | `ease|l=30000` | 0.69 | `pop2|w=30,g=0.5` 2.04 | -1.35 [-3.26, -0.15] | -1.35 [-4.16, +0.00] |
| ease | recall@100 | `ease|l=10000` | 2.64 | `pop2|w=30,g=0.5` 4.72 | -2.08 [-4.77, +0.10] | -2.08 [-5.94, +0.68] |
| ease | auc | `ease|l=100000` | 70.18 | `pop2|w=60,g=2` 78.56 | -8.37 [-12.21, -5.37] | -8.37 [-13.85, -3.22] |
| blend | recall@20 | `blend|w=30,g=0.5` | 2.04 | `pop2|w=30,g=0.5` 2.04 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| blend | recall@100 | `blend|w=60,g=2` | 4.20 | `pop2|w=30,g=0.5` 4.72 | -0.52 [-1.69, +0.31] | -0.52 [-2.24, +0.62] |
| blend | auc | `blend|w=365,g=1` | 78.95 | `pop2|w=60,g=2` 78.56 | +0.39 [-2.45, +3.50] | +0.39 [-6.21, +7.74] |
| rrp3 | recall@20 | `rrp3|w=120,a=0.5` | 2.70 | `pop2|w=30,g=0.5` 2.04 | +0.65 [-0.75, +2.71] | +0.65 [-1.10, +4.00] |
| rrp3 | recall@100 | `rrp3|w=60,a=0.5` | 4.85 | `pop2|w=30,g=0.5` 4.72 | +0.13 [-2.56, +2.66] | +0.13 [-3.66, +3.35] |
| rrp3 | auc | `rrp3|w=365,a=0.5` | 76.66 | `pop2|w=60,g=2` 78.56 | -1.90 [-4.79, +0.93] | -1.90 [-10.11, +6.21] |
| wrp3 | recall@20 | `wrp3|w=120,a=0.5` | 0.84 | `pop2|w=30,g=0.5` 2.04 | -1.20 [-3.10, +0.00] | -1.20 [-4.11, +0.00] |
| wrp3 | recall@100 | `wrp3|w=365,a=0.5` | 3.24 | `pop2|w=30,g=0.5` 4.72 | -1.48 [-6.48, +3.40] | -1.48 [-7.69, +4.59] |
| wrp3 | auc | `wrp3|w=730,a=0.5` | 78.21 | `pop2|w=60,g=2` 78.56 | -0.35 [-4.24, +5.12] | -0.35 [-6.27, +6.85] |

S8: ego popularity against global popularity and the controls (R@100 and AUC).

| ego | other | R@100 origin-level | R@100 evalkit | AUC origin-level |
|---|---|---|---|---|
| `pop2|w=30,g=0.5` | `gpop|acc` | +4.72 [+1.71, +8.40] | +4.72 [+1.17, +9.76] | +1.00 [-2.27, +4.18] |
| `pop2|w=30,g=0.5` | `gpop|out` | +4.72 [+1.71, +8.40] | +4.72 [+1.17, +9.76] | +26.77 [+21.89, +31.75] |
| `pop2|w=30,g=0.5` | `ctl|random` | +4.57 [+1.40, +8.39] | +4.57 [+0.93, +9.72] | +30.31 [+20.59, +39.52] |
| `pop2|w=30,g=0.5` | `ctl|own` | +3.85 [+0.88, +7.59] | +3.85 [-0.26, +9.09] | +2.08 [-1.78, +6.60] |
| `pop2|w=30,g=0.5` | `shuf-rp3|a=0.5,b=0.0` | +3.09 [+0.23, +7.00] | +3.09 [-0.24, +8.26] | +8.78 [+4.06, +13.81] |

| ranker | R@20 | R@100 | AUC | reached |
|---|---|---|---|---|
| `pop2|w=30,g=0.5` | 2.04 | 4.72 | 78.05 | 41.23 |
| `gpop|acc` | 0.00 | 0.00 | 77.05 | 41.23 |
| `gpop|out` | 0.00 | 0.00 | 51.28 | 1.73 |
| `ctl|random` | 0.15 | 0.15 | 47.74 | 41.23 |
| `ctl|own` | 0.00 | 0.87 | 75.97 | 41.23 |

Transfer, Kendall tau over 24 configs of rp3+ease (fan R0 T1 vs person pre-ship): recall@100 0.55 [-0.22, 0.61]; auc 0.68 [0.07, 0.82]

Transfer, Kendall tau over 48 configs of rp3+ease+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.56 [0.03, 0.59]; auc 0.40 [0.00, 0.61]

Transfer, Kendall tau over 60 configs of rp3+ease+blend+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.64 [0.13, 0.65]; auc 0.59 [0.26, 0.69]

## track

9 origins, 381 targets, ceiling 25.01 (mean over origins).

| family | metric | config | value | pop tuned | vs pop (origin-level) | vs pop (evalkit) |
|---|---|---|---|---|---|---|
| rp3 | recall@20 | `rp3|a=0.5,b=0.0` | 0.13 | `pop|w=365` 0.13 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| rp3 | recall@100 | `rp3|a=0.5,b=0.0` | 0.54 | `pop|w=60` 2.07 | -1.53 [-3.42, +0.02] | -1.53 [-4.63, +0.29] |
| rp3 | auc | `rp3|a=0.5,b=0.0` | 75.21 | `pop2|w=120,g=2` 74.09 | +1.13 [-6.84, +9.97] | +1.13 [-9.69, +9.93] |
| ease | recall@20 | `ease|l=3000` | 0.13 | `pop|w=365` 0.13 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| ease | recall@100 | `ease|l=30000` | 0.54 | `pop|w=60` 2.07 | -1.53 [-3.42, +0.02] | -1.53 [-4.63, +0.40] |
| ease | auc | `ease|l=100000` | 62.24 | `pop2|w=120,g=2` 74.09 | -11.85 [-21.34, -4.59] | -11.85 [-20.42, -2.90] |
| blend | recall@20 | `blend|w=120,g=2` | 0.13 | `pop|w=365` 0.13 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| blend | recall@100 | `blend|w=30,g=2` | 1.45 | `pop|w=60` 2.07 | -0.62 [-2.80, +1.18] | -0.62 [-4.07, +1.87] |
| blend | auc | `blend|w=365,g=0.5` | 80.13 | `pop2|w=120,g=2` 74.09 | +6.04 [-1.05, +14.70] | +6.04 [-3.22, +14.42] |
| rrp3 | recall@20 | `rrp3|w=365,a=0.5` | 0.13 | `pop|w=365` 0.13 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| rrp3 | recall@100 | `rrp3|w=120,a=0.5` | 0.42 | `pop|w=60` 2.07 | -1.65 [-3.51, -0.10] | -1.65 [-4.65, +0.17] |
| rrp3 | auc | `rrp3|w=365,a=0.5` | 79.14 | `pop2|w=120,g=2` 74.09 | +5.05 [-2.34, +13.58] | +5.05 [-4.39, +13.44] |
| wrp3 | recall@20 | `wrp3|w=730,a=0.5` | 0.13 | `pop|w=365` 0.13 | +0.00 [+0.00, +0.00] | +0.00 [+0.00, +0.00] |
| wrp3 | recall@100 | `wrp3|w=730,a=0.5` | 0.88 | `pop|w=60` 2.07 | -1.19 [-3.00, +0.12] | -1.19 [-4.41, +1.18] |
| wrp3 | auc | `wrp3|w=730,a=0.5` | 76.90 | `pop2|w=120,g=2` 74.09 | +2.81 [-4.95, +11.73] | +2.81 [-8.03, +12.87] |

S8: ego popularity against global popularity and the controls (R@100 and AUC).

| ego | other | R@100 origin-level | R@100 evalkit | AUC origin-level |
|---|---|---|---|---|
| `pop|w=60` | `gpop|acc` | +2.07 [+0.67, +3.78] | +2.07 [+0.26, +5.08] | -14.78 [-26.44, -5.40] |
| `pop|w=60` | `gpop|out` | +2.07 [+0.67, +3.78] | +2.07 [+0.26, +5.08] | +11.86 [+4.67, +18.33] |
| `pop|w=60` | `ctl|random` | +2.07 [+0.67, +3.78] | +2.07 [+0.26, +5.08] | +14.64 [+2.01, +25.41] |
| `pop|w=60` | `ctl|own` | +2.07 [+0.67, +3.78] | +2.07 [+0.26, +5.08] | -1.62 [-16.46, +9.79] |
| `pop|w=60` | `shuf-rp3|a=0.5,b=0.0` | +1.53 [-0.02, +3.42] | +1.53 [-0.29, +4.63] | -3.87 [-18.65, +11.05] |

| ranker | R@20 | R@100 | AUC | reached |
|---|---|---|---|---|
| `pop|w=60` | 0.14 | 2.07 | 62.71 | 11.75 |
| `gpop|acc` | 0.00 | 0.00 | 77.49 | 25.01 |
| `gpop|out` | 0.00 | 0.00 | 50.85 | 1.04 |
| `ctl|random` | 0.00 | 0.00 | 48.08 | 25.01 |
| `ctl|own` | 0.00 | 0.00 | 64.33 | 25.01 |

Transfer, Kendall tau over 24 configs of rp3+ease (fan R0 T1 vs person pre-ship): recall@100 0.49 [-0.39, 0.66]; auc 0.63 [-0.21, 0.85]

Transfer, Kendall tau over 48 configs of rp3+ease+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.47 [-0.08, 0.50]; auc 0.44 [0.07, 0.64]

Transfer, Kendall tau over 60 configs of rp3+ease+blend+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.59 [0.08, 0.61]; auc 0.59 [0.27, 0.71]

## band

9 origins, 193 targets, ceiling 75.43 (mean over origins).

| family | metric | config | value | pop tuned | vs pop (origin-level) | vs pop (evalkit) |
|---|---|---|---|---|---|---|
| rp3 | recall@20 | `rp3|a=0.5,b=0.25` | 3.19 | `pop|w=120` 4.74 | -1.55 [-6.28, +3.76] | -1.55 [-8.49, +5.97] |
| rp3 | recall@100 | `rp3|a=0.75,b=0.0` | 18.10 | `pop2|w=30,g=2` 15.43 | +2.67 [-1.54, +7.23] | +2.67 [-2.75, +9.45] |
| rp3 | auc | `rp3|a=0.5,b=0.0` | 83.24 | `pop2|w=120,g=2` 83.94 | -0.69 [-2.32, +1.10] | -0.69 [-3.81, +1.96] |
| ease | recall@20 | `ease|l=300` | 2.24 | `pop|w=120` 4.74 | -2.50 [-5.83, +0.00] | -2.50 [-8.33, +1.85] |
| ease | recall@100 | `ease|l=1000` | 13.56 | `pop2|w=30,g=2` 15.43 | -1.88 [-7.18, +2.59] | -1.88 [-9.11, +3.36] |
| ease | auc | `ease|l=10000` | 82.13 | `pop2|w=120,g=2` 83.94 | -1.81 [-3.64, -0.16] | -1.81 [-4.87, +0.71] |
| blend | recall@20 | `blend|w=365,g=2` | 4.06 | `pop|w=120` 4.74 | -0.68 [-5.28, +4.04] | -0.68 [-6.91, +6.45] |
| blend | recall@100 | `blend|w=30,g=2` | 15.78 | `pop2|w=30,g=2` 15.43 | +0.34 [-0.48, +1.22] | +0.34 [-0.92, +1.75] |
| blend | auc | `blend|w=30,g=2` | 83.81 | `pop2|w=120,g=2` 83.94 | -0.13 [-2.01, +1.74] | -0.13 [-2.88, +2.29] |
| rrp3 | recall@20 | `rrp3|w=120,a=0.5` | 5.40 | `pop|w=120` 4.74 | +0.66 [-2.78, +4.76] | +0.66 [-3.70, +7.08] |
| rrp3 | recall@100 | `rrp3|w=365,a=0.75` | 10.25 | `pop2|w=30,g=2` 15.43 | -5.18 [-11.11, -0.72] | -5.18 [-14.26, +2.11] |
| rrp3 | auc | `rrp3|w=365,a=0.5` | 82.48 | `pop2|w=120,g=2` 83.94 | -1.45 [-7.18, +2.67] | -1.45 [-8.16, +3.56] |
| wrp3 | recall@20 | `wrp3|w=730,a=0.75` | 2.95 | `pop|w=120` 4.74 | -1.79 [-6.47, +3.52] | -1.79 [-8.69, +5.87] |
| wrp3 | recall@100 | `wrp3|w=730,a=0.75` | 17.30 | `pop2|w=30,g=2` 15.43 | +1.87 [-4.12, +7.23] | +1.87 [-6.48, +9.64] |
| wrp3 | auc | `wrp3|w=730,a=0.5` | 83.84 | `pop2|w=120,g=2` 83.94 | -0.10 [-1.82, +1.40] | -0.10 [-3.26, +2.83] |

S8: ego popularity against global popularity and the controls (R@100 and AUC).

| ego | other | R@100 origin-level | R@100 evalkit | AUC origin-level |
|---|---|---|---|---|
| `pop2|w=30,g=2` | `gpop|acc` | +13.52 [+6.06, +21.54] | +13.52 [+4.45, +24.66] | +6.90 [+2.19, +10.82] |
| `pop2|w=30,g=2` | `gpop|out` | +14.74 [+6.55, +23.93] | +14.74 [+5.36, +26.50] | +29.36 [+21.32, +36.55] |
| `pop2|w=30,g=2` | `ctl|random` | +14.51 [+7.95, +21.83] | +14.51 [+6.24, +25.63] | +33.20 [+22.51, +41.97] |
| `pop2|w=30,g=2` | `ctl|own` | +7.71 [-0.71, +18.19] | +7.71 [-3.01, +19.84] | +1.35 [+0.06, +2.69] |
| `pop2|w=30,g=2` | `shuf-rp3|a=0.5,b=0.0` | +0.46 [-4.17, +5.56] | +0.46 [-6.74, +7.54] | +2.46 [-0.63, +6.79] |

| ranker | R@20 | R@100 | AUC | reached |
|---|---|---|---|---|
| `pop2|w=30,g=2` | 2.90 | 15.43 | 82.40 | 75.43 |
| `gpop|acc` | 0.00 | 1.91 | 75.51 | 75.43 |
| `gpop|out` | 0.69 | 0.69 | 53.05 | 11.47 |
| `ctl|random` | 0.00 | 0.93 | 49.21 | 75.43 |
| `ctl|own` | 1.59 | 7.72 | 81.06 | 75.43 |

Transfer, Kendall tau over 24 configs of rp3+ease (fan R0 T1 vs person pre-ship): recall@100 0.72 [0.34, 0.73]; auc 0.67 [0.31, 0.88]

Transfer, Kendall tau over 48 configs of rp3+ease+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.66 [0.30, 0.65]; auc 0.67 [0.39, 0.76]

Transfer, Kendall tau over 60 configs of rp3+ease+blend+rrp3+wrp3 (fan R0 T1 vs person pre-ship): recall@100 0.52 [0.22, 0.59]; auc 0.73 [0.47, 0.79]

