# Critique 1: the stored rows re-read

Snapshot crawl-20261017T154616. Differences in recall/AUC points, 95% paired bootstrap (2,000). Pooled = both cutoffs, fans resampled whole (clustered). Popularity is tuned for the metric in the row on T1 validation and then frozen; `pop@T2-hindsight` is tuned on T2 itself.

## band

T1 cases 171, targets 3528; real-label share of targets 0.0%. R@20-selected co-purchase: `rp3|a=0.75,b=0.0`; EASE: `ease|l=300`.

| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | strict T1 | strict T2 | person pre | strict person pre |
|---|---|---|---|---|---|---|---|---|---|---|
| recall@20 | `pop|w=180` | `rp3|a=0.75,b=0.0` | +1.65 [+0.93, +2.44] | +1.22 [+0.21, +2.21] | +1.46 [+0.81, +2.09] | +0.92 [-0.06, +1.87] | +1.58 [+0.88, +2.33] | not run | -0.21 [-5.87, +6.35] | not run |
| recall@20 | `pop|w=180` | `ease|l=300` | +1.42 [+0.58, +2.36] | +1.41 [+0.50, +2.41] | +1.41 [+0.77, +2.10] | +1.10 [-0.03, +2.34] | +1.43 [+0.57, +2.32] | not run | -1.74 [-6.48, +1.12] | not run |
| recall@100 | `pop|w=540` | `rp3|a=0.75,b=0.0` | +3.45 [+2.25, +4.72] | +2.52 [+1.36, +3.75] | +3.02 [+2.08, +4.00] | +1.29 [-0.51, +3.03] | +3.58 [+2.42, +4.80] | not run | -1.35 [-8.22, +4.26] | not run |
| recall@100 | `pop|w=540` | `ease|l=300` | +2.11 [+0.55, +3.65] | +0.86 [-0.47, +2.41] | +1.54 [+0.41, +2.71] | -0.37 [-2.27, +1.55] | +2.46 [+0.92, +3.98] | not run | -6.92 [-18.96, +1.52] | not run |
| auc | `pop|w=1095` | `rp3|a=0.75,b=0.0` | +1.20 [-0.07, +2.35] | +2.25 [+0.61, +4.05] | +1.68 [+0.59, +2.80] | +2.25 [+0.61, +4.05] | +1.35 [+0.08, +2.55] | not run | -1.17 [-7.56, +5.08] | not run |
| auc | `pop|w=1095` | `ease|l=300` | -2.09 [-3.14, -1.16] | -3.27 [-4.63, -1.99] | -2.63 [-3.41, -1.85] | -3.27 [-4.63, -1.99] | -1.96 [-2.93, -1.04] | not run | -1.40 [-5.15, +1.50] | not run |

Transfer, Kendall tau over the 24 RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: recall@20 0.40 [-0.42, 0.59]; recall@100 0.71 [0.12, 0.77]; auc 0.55 [0.17, 0.85]


## label

T1 cases 169, targets 3320; real-label share of targets 23.8%. R@20-selected co-purchase: `ease|l=300`; EASE: `ease|l=300`.

| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | strict T1 | strict T2 | person pre | strict person pre |
|---|---|---|---|---|---|---|---|---|---|---|
| recall@20 | `pop|w=365` | `ease|l=300` | +1.52 [+0.58, +2.52] | +2.25 [+1.22, +3.34] | +1.85 [+1.10, +2.68] | +1.51 [+0.07, +2.90] | not run | not run | +0.20 [-2.62, +2.09] | not run |
| recall@100 | `pop|w=540` | `ease|l=300` | +1.93 [+0.54, +3.29] | +0.58 [-0.99, +2.09] | +1.31 [+0.19, +2.44] | -0.17 [-2.02, +1.68] | not run | not run | -1.27 [-9.40, +5.83] | not run |
| auc | `pop|w=1095` | `ease|l=300` | -1.76 [-2.98, -0.63] | -1.78 [-3.04, -0.48] | -1.77 [-2.65, -0.93] | -1.78 [-3.04, -0.48] | not run | not run | +1.29 [-2.06, +4.54] | not run |

Transfer, Kendall tau over the 24 RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: recall@20 0.58 [-0.15, 0.66]; recall@100 0.52 [-0.14, 0.67]; auc 0.53 [0.11, 0.83]


## label (real labels only)

T1 cases 145, targets 790; real-label share of targets 100.0%. R@20-selected co-purchase: `rp3|a=0.5,b=0.0`; EASE: `ease|l=10000`.

| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | strict T1 | strict T2 | person pre | strict person pre |
|---|---|---|---|---|---|---|---|---|---|---|
| recall@20 | `pop|w=365` | `rp3|a=0.5,b=0.0` | +1.65 [-0.10, +3.92] | +3.72 [+2.20, +5.41] | +2.58 [+1.33, +3.92] | +3.47 [+1.85, +5.20] | not run | not run | -1.27 [-7.41, +2.34] | not run |
| recall@20 | `pop|w=365` | `ease|l=10000` | +1.34 [-0.49, +3.49] | +2.90 [+1.53, +4.41] | +2.04 [+0.81, +3.40] | +2.65 [+1.21, +4.19] | not run | not run | -1.27 [-7.41, +2.34] | not run |
| recall@100 | `pop|w=120` | `rp3|a=0.5,b=0.0` | +3.26 [+1.52, +5.06] | +6.41 [+3.23, +9.95] | +4.67 [+2.85, +6.58] | +4.49 [+0.52, +8.66] | not run | not run | +10.67 [-8.33, +36.26] | not run |
| recall@100 | `pop|w=120` | `ease|l=10000` | +2.98 [+1.22, +4.76] | +5.38 [+2.23, +8.96] | +4.06 [+2.23, +5.89] | +3.45 [-0.41, +7.49] | not run | not run | +10.67 [-8.33, +36.26] | not run |
| auc | `pop|w=730` | `rp3|a=0.5,b=0.0` | +4.94 [+3.45, +6.57] | +6.51 [+4.25, +9.01] | +5.64 [+4.24, +7.17] | +5.82 [+3.55, +8.06] | not run | not run | +4.20 [+0.71, +8.89] | not run |
| auc | `pop|w=730` | `ease|l=10000` | +3.70 [+2.43, +4.90] | +3.63 [+1.66, +5.53] | +3.67 [+2.51, +4.86] | +2.93 [+0.86, +4.91] | not run | not run | +3.03 [+0.29, +6.19] | not run |

Transfer, Kendall tau over the 24 RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: recall@20 0.38 [0.01, 0.71]; recall@100 0.54 [-0.22, 0.76]; auc 0.73 [0.17, 0.86]


## album

T1 cases 174, targets 5356; real-label share of targets 0.0%. R@20-selected co-purchase: `rp3|a=0.5,b=0.0`; EASE: `ease|l=10000`.

| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | strict T1 | strict T2 | person pre | strict person pre |
|---|---|---|---|---|---|---|---|---|---|---|
| recall@20 | `pop|w=120` | `rp3|a=0.5,b=0.0` | +0.01 [-0.32, +0.36] | -0.48 [-0.92, -0.15] | -0.22 [-0.49, +0.02] | -0.62 [-1.08, -0.26] | -0.02 [-0.36, +0.31] | not run | -0.15 [-0.73, +0.00] | -0.15 [-0.73, +0.00] |
| recall@20 | `pop|w=120` | `ease|l=10000` | -0.16 [-0.44, +0.11] | -0.66 [-1.23, -0.23] | -0.39 [-0.69, -0.15] | -0.80 [-1.41, -0.33] | -0.19 [-0.48, +0.10] | not run | -0.29 [-1.17, +0.00] | -0.29 [-1.17, +0.00] |
| recall@100 | `pop|w=60` | `rp3|a=0.5,b=0.0` | -0.29 [-1.11, +0.42] | -0.71 [-1.34, -0.16] | -0.48 [-1.01, -0.02] | -0.71 [-1.34, -0.16] | -0.31 [-1.21, +0.39] | not run | +0.04 [-3.51, +3.22] | +0.28 [-3.09, +3.41] |
| recall@100 | `pop|w=60` | `ease|l=10000` | -0.57 [-1.37, +0.11] | -1.29 [-2.01, -0.67] | -0.90 [-1.43, -0.41] | -1.29 [-2.01, -0.67] | -0.63 [-1.48, +0.08] | not run | -0.99 [-5.50, +2.75] | -0.42 [-5.01, +3.37] |
| auc | `pop|w=365` | `rp3|a=0.5,b=0.0` | -6.02 [-8.27, -3.98] | -4.63 [-6.87, -2.27] | -5.38 [-6.80, -3.95] | -5.38 [-7.61, -2.95] | -5.62 [-8.04, -3.42] | not run | -4.03 [-14.80, +6.95] | -4.38 [-14.74, +6.34] |
| auc | `pop|w=365` | `ease|l=10000` | -5.46 [-7.30, -3.81] | -6.24 [-7.91, -4.41] | -5.82 [-7.11, -4.63] | -6.98 [-8.14, -5.87] | -5.58 [-7.52, -3.83] | not run | -7.21 [-15.96, +1.14] | -7.91 [-16.91, +0.84] |

Transfer, Kendall tau over the 24 RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: recall@20 0.20 [-0.35, 0.56]; recall@100 0.36 [-0.26, 0.65]; auc 0.33 [-0.29, 0.81]


## track

T1 cases 175, targets 6089; real-label share of targets 0.0%. R@20-selected co-purchase: `ease|l=1000`; EASE: `ease|l=1000`.

| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | strict T1 | strict T2 | person pre | strict person pre |
|---|---|---|---|---|---|---|---|---|---|---|
| recall@20 | `pop|w=30` | `ease|l=1000` | -0.02 [-0.26, +0.23] | -0.15 [-0.31, +0.00] | -0.07 [-0.23, +0.08] | -0.15 [-0.31, +0.00] | -0.02 [-0.28, +0.22] | not run | -0.01 [-0.57, +0.54] | -0.01 [-0.57, +0.54] |
| recall@100 | `pop|w=120` | `ease|l=1000` | -0.86 [-2.15, -0.02] | -0.53 [-0.98, -0.16] | -0.71 [-1.47, -0.20] | -0.71 [-1.32, -0.24] | -0.84 [-2.14, +0.01] | not run | -0.60 [-3.61, +1.61] | -0.18 [-1.34, +0.82] |
| auc | `pop|w=365` | `ease|l=1000` | -4.59 [-6.91, -2.35] | -6.11 [-8.44, -3.68] | -5.28 [-6.97, -3.72] | -6.11 [-8.44, -3.68] | -4.67 [-6.98, -2.36] | not run | -7.27 [-16.09, +0.38] | -8.26 [-17.96, +0.80] |

Transfer, Kendall tau over the 24 RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: recall@20 0.58 [0.31, 0.65]; recall@100 0.42 [-0.32, 0.69]; auc 0.10 [-0.53, 0.83]


