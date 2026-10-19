# Mechanism: the walk against popularity in the ego graph

| case set | cutoff | n | co-buyers / graph fans | walk support / entities | Spearman(rp3, pop) | top-100 overlap with pop w=60 |
|---|---|---|---|---|---|---|
| fans (album, strict) | 2026-07-01 | 300 | 0.40 (IQR 0.31-0.51) | 0.56 (IQR 0.47-0.65) | 0.49 (IQR 0.44-0.53) | 0.04 (IQR 0.03-0.04) |
| fans (album, strict) | 2026-04-01 | 247 | 0.39 (IQR 0.31-0.47) | 0.53 (IQR 0.46-0.62) | 0.47 (IQR 0.43-0.51) | 0.09 (IQR 0.06-0.11) |
| fans (album, strict) | 2026-01-01 | 165 | 0.38 (IQR 0.31-0.47) | 0.53 (IQR 0.44-0.60) | 0.47 (IQR 0.43-0.50) | 0.10 (IQR 0.09-0.12) |

| person origin | tag | co-buyers / graph fans | walk support | Spearman(rp3, pop) | top-100 overlap |
|---|---|---|---|---|---|
| 2024-01-01 | pre | 1.00 | 0.89 | 0.52 | 0.14 |
| 2024-04-01 | pre | 1.00 | 0.90 | 0.54 | 0.14 |
| 2024-07-01 | pre | 1.00 | 0.91 | 0.56 | 0.19 |
| 2024-10-01 | pre | 1.00 | 0.93 | 0.57 | 0.19 |
| 2025-01-01 | pre | 1.00 | 0.94 | 0.60 | 0.14 |
| 2025-04-01 | pre | 1.00 | 0.95 | 0.61 | 0.18 |
| 2025-07-01 | pre | 1.00 | 0.95 | 0.63 | 0.15 |
| 2025-10-01 | pre | 1.00 | 0.96 | 0.64 | 0.15 |
| 2026-07-01 | pre | 1.00 | 0.98 | 0.73 | 0.49 |
| 2026-09-11 | post | 1.00 | 0.98 | 0.76 | 0.51 |
