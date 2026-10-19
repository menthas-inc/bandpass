# r2-tracks, critique 2

Verdict: **strong**, for the predictive claim only (r* picks the bought track more often than featured and tracks[0]). Evidence 4, novelty 2. The causal claim (leading with r* raises plays or carts) is still unverified and P5 as registered cannot settle it well.

## What I reran (0 calls)

- **The registered confirmatory P1 on the uniform holdout.** The holdout crawl finished in `crawl-20261018T004154` (all 1,924 jobs done; the author's pass ended as it landed). `critic2_holdout.py` rebuilds W from that snapshot and takes the 1,572 train/val holdout fans. A fan's history is its own page items before T, its targets are single-track page items in [T, T+90 d), with the person's items excluded. Buyers come from the strict as-of track graph. `within()` is copied from tracks.py. Known-size albums, n >= 2, 72 h carts, fan-clustered bootstrap with 2,000 resamples. Weights are 1/pi, which is constant in the csv (0.015893), so equal. Rows are in `critic2_rows_holdout.parquet`, results in `critic2_holdout_results.txt`.

| stratum | r* - featured | r* - tracks[0] | featured - tracks[0] | C r*/feat/pos/1/n |
|---|---|---|---|---|
| holdout, known size (806 fans, 3,588 carts) | **+2.88 [+1.94, +3.81]** | **+5.46 [+4.19, +6.68]** | +2.58 [+1.46, +3.59] | 38.7/35.9/33.3/22.7 |
| out-of-ego (731 fans not in the as-of graph) | +2.54 [+1.58, +3.54] | +4.99 [+3.67, +6.28] | +2.45 [+1.32, +3.61] | |
| T1 / T2 / T3 r* - featured | +2.61 [+1.17, +4.15] / +2.58 [+1.11, +4.01] / +3.77 [+1.74, +5.76] | all above zero | | |
| min_hist >= 3; not R0 fans | +3.08 [+2.05, +4.12]; +2.89 [+1.93, +3.84] | | | |

The registered kill does not fire. Out-of-ego fans cannot add to any in-sample buyer count, so that stratum is clean of self-contribution.

- **Density sensitivity (new).** `critic2_density.py` uses buyers from a hash subsample of the graph's fans. At 20% of fans (about the extension's `light` fanCap of 1,000), r* - featured is **+0.71 [+0.02, +1.37]** and only 18.5% of targets have any buyer. At 50% it is +2.14 [+1.28, +2.98]. r* - tracks[0] holds at both: +3.29 and +4.72.
- **The R0 train rows, independently.** `critic2_check.py` reproduces +3.89 and +6.09. An album-clustered bootstrap gives target-level r* - featured +3.41 [+2.61, +4.19]. The effect is not concentrated: dropping the top 10 albums leaves +3.42. On n = 2 albums, position beats r* (65.9 vs 63.6).

## Earlier issues, ruled

1. H2 registered against random: **resolved.** P1 was registered against featured and tracks[0] (addendum 1, sha ffb893a3, 23:03 UTC; the train build started about 23:28 UTC). It passed on fresh R0 train fans and now on the uniform holdout.
2. Zero-buyer half / thresholded rule: **resolved.** thr_m was frozen on train, and m = 1 won. On the holdout the same split appears (r* 23.7 vs featured 30.1 on zero-buyer targets, 55.3 vs 40.7 otherwise), and r* still wins overall.
3. The 8-cart kill: **resolved for the offline claim** (P1 is decisive, costs 0 calls, and has now run). For the causal claim it is only **partly resolved**: P5 replaced the 8-cart kill, but it has the new problems below.
4. C is not causal: **resolved as framing.** The author no longer claims a causal effect. The causal question stays open.
5. Direction 2: **resolved.** It was tested against RP3beta, EASE and an RP3 album stage, then dropped.
6. Unknown-size targets mixed in: **resolved.** Every P1 number uses known sizes only.
7. H4 tau and the random anchor: **resolved as reporting.** It was rerun as 0.67 [-0.33, 1.00], and transfer is honestly called not shown. Under the 2026-10-18 steer this is secondary.
8. Prereg items not run: **resolved.** The index tie-break and the negative control were run, and fans are scored in 72 h carts. Fixed cutoffs instead of per-fan cart origins are conservative for C, because buyers are counted as of T, not as of the cart.

## New problems

- **The gain depends on graph density (major).** The research graph has about 4,945 fans, close to the `normal` fanCap of 5,000. At the `light` level the edge over featured almost disappears (+0.7). The extension's budget prune also drops the fans with the fewest shared items first, which is a different selection from a hash. The report states one effect size, as if it held at every level. It should say the effect scales with the serve-time graph and measure it on the person's actual Build. r* never falls below featured, so shipping it is safe either way.
- **P5 is not decisive in the direction that matters (major).** n = 392 per arm detects a 10-point skip difference. Against a true 3-point effect its power is about 13%, so the kill fires on a real but small effect 87% of the time. A 10-point skip effect is implausible for a top-1 swap that changes C by 3 to 5 points. Arms assigned by hash(album, UTC day) put one album in both arms on different days, so a second exposure is contaminated by the first. The interval must cluster by album. The time needed to collect 784 first plays on cards where the arms differ was not estimated.
- **The train rows came from a different version of tracks.py (minor).** tracks.py was modified at 23:43 UTC during the train build (about 23:28 to 00:02 UTC). Only the val and person rows were checked against the code on disk. The holdout rerun, which uses the same `within()`, makes this moot for the conclusion.
- **Reach on the holdout was not reported (minor).** With album top-100 reach at 2.7-3.5% on fans, the change moves track R@100 by about 0.1 point. It is a polish of the card, not a recall lever, and should be described that way.
- **The notes contain a wrong timestamp (minor).** notes.md dates the review-1 results "~01:30 UTC", but results_r1.md was written at 00:44 UTC.

## Tests demanded

1. The author reproduces the holdout P1 with their own pipeline (tracks.py with holdout cases) and reports the reach ceiling beside it.
2. Measure r* - featured with buyers from the person's real serve-time graph (the extension's Build at its current Exploration level), not the research pin.
3. Re-power P5: set the MDE from the offline C gap, or switch to a paired within-person design. Randomize per album (fixed), cluster by album, and estimate how long the play count takes.
4. Optional: on n = 2 albums, test position against r*.
