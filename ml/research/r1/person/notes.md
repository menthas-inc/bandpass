# r1-person notes

## Papers and why they matter here

- **Li, Jullien, Ariannezhad, de Rijke, "A Next Basket Recommendation Reality Check", TOIS 2023 (arXiv 2109.14233).**
  Splits next-basket predictions into *repeat* items (already bought) and *explore* items, and shows most reported NBR
  gains come from repeats; explore accuracy is far lower. This is the person's case exactly: a cart is a basket, and
  round 0's discovery target removed the repeat half at band and label by construction. The "keep" target here is
  their repeat+explore split at our units. Their follow-up (arXiv 2405.01143) finds repeats carry most perceived accuracy.
- **Hu, He, Gao, Zhang, "Modeling Personalized Item Frequency Information for Next-basket Recommendation" (TIFU-KNN),
  SIGIR 2020 (arXiv 2006.00556); reproduced by Garcarz et al. 2024 (arXiv 2402.17925).** A time-decayed personal frequency
  vector blended with the mean of k neighbours' vectors, score = alpha * self + (1 - alpha) * neighbours. The template
  for "the person's own model + a prior from fans": the personal term is the repeat ranker (`own|decay`), the
  neighbour term the behaviourally weighted fans (`bpop`). Personal Top Frequency is the strong simple baseline there.
- **Card et al., "With Little Power Comes Great Responsibility", EMNLP 2020 (arXiv 2010.06595).** Minimum detectable
  effect tables before running comparisons; most small test-set comparisons are underpowered. The power table here.
- **Anderson, Kumar, Tomkins, Vassilvitskii, "The dynamics of repeat consumption", WWW 2014.** Repeat choice is driven by
  recency more than by count; the reason `own|decay` decays by age.
- **Bergmeir, Hyndman, Koo, "A note on the validity of cross-validation for evaluating autoregressive time series
  prediction", CSDA 2018.** K-fold (here leave-one-cart-out) is valid when the folds' errors are uncorrelated; otherwise
  forward chaining. LOCO is used here for influence and a jackknife SE, never to tune for a past cart with a future one.
- Cluster bootstrap (Field and Welsh 2007; Davison and Hinkley 1997 ch. 3.8): resample the top-level units (carts);
  resampling items within a cart as if independent understates the variance. evalkit's person bootstrap is two-stage
  (carts, then targets within each), which is the standard two-stage cluster bootstrap and is slightly conservative.

## Data facts I looked at (before prereg)

- 1,688 purchases, 1,478 tracks, 121 purchase days. 72 h gap: 107 carts in all, 40 since 2022, 17 since 2024, 11 since
  2025. 14-day gap: 74 / 30 / 13 / 9.
- The person's own collection pages in the snapshot carry price, currency, item_type, label_id, genre_id, band_id.
- round0-pages100: 1,000 fans. Currencies on pages: EUR, USD, GBP lead.
- synthesis-r0's tralbum_details and band_details: 1 of each landed by 18:55 UTC (3,738 synthesis jobs queued).

## What I tried (in order)

1. `prereg.md` written and hashed (18:57 UTC, 2c16686d...) before any cart-origin metric.
2. `grid.py`: the baseline grid on cart origins. Since 2024 with EASE^R (`out/grid-2024-g72`, slow: shared CPU) and since
   2022 without EASE (`out/grid-2022-g72`, the 2024+ carts are a subset with identical graphs). Discovery and keep.
3. `prior.py` / `analyse_prior.py` (P3): behavioural weights over round0-pages100. Person price coverage from the
   person's own pages is 52%. ESS at tau=1 is 68 fans at the 2024-02 origin, 430 at post-ship. **Killed** everywhere:
   track tau=1 - uniform -0.99 [-2.76, 0.00]; album -1.65 [-3.86, -0.02]; forward chaining picked tau=inf (uniform) from
   the second cart on; fan task -0.68 [-2.21, 0.23] track, -0.19 [-0.99, 0.89] album. How someone buys says nothing
   about what they buy next, at least through these six features.
4. `analyse.py`, `power2.py`: summaries, paired intervals three ways (two-stage, cart-only, LOCO jackknife), power.
   The two-stage interval is 1.2-1.5x the cart-only one; LOCO flips the sign of a difference only where the point is
   near zero. MDE album discovery R@100 = 4.7 points on 16 carts (P1 inconclusive: between 3 and 5).
5. `segments.py` (P2, P4): repeat share 41% album, 43% track, 34% keep-band. own|decay loses to pop w=60 on repeat
   targets (band keep 27.6 vs 38.8 micro). P2 killed (-0.40 [-5.19, 4.59] band, -1.06 [-7.27, 4.42] label); P4 killed
   (-3.92 [-13.89, 6.91]). Reason: in an ego graph built from the person's own buyer lists, recent popularity already is
   a personal repeat model; the person's own bands are the graph's most popular entities.
6. Addendum 1, H5 (the gate: owned AND recently active first). Confirmation on the unread 2022-23 carts: **killed** on
   the primary (album keep -0.14 [-0.58, 0.00]); band keep +2.14 [-0.27, 5.11], label +1.38 [-1.31, 4.53]; at band the
   gate's R@100 equals pop w=60's (the top 100 of recent popularity already are owned bands).
7. `origins_cmp.py`: quarterly vs cart origins on the same snapshot and targets. Album ceiling 41.2 -> 50.8, pop w=60
   R@100 4.30 -> 5.95; the median day from origin to purchase goes from 47 to 0. A quarterly origin asks for a cart up to
   three months early, with a stale popularity window.
8. 90 band_details (outcome-selected: bands of the repeat-band album targets outside the universe) + 150 uniformly sampled
   owned bands (seed 17). Exploration snapshots 193505 and 194515. Owned discographies lift the album ceiling (cart mean)
   50.8 -> 66.5 (2024+ pre) and 33.3 -> 49.4 (2022-23); 105 of 114 missing repeat targets are listed with a release date
   before the cart; 52% released within 60 days of it. An owned band releases 0.95 items per 120 days.
9. `h6_estimate.py` (exploratory, model-based): H6's top 50 expected to hold 5.9% (2022-23) / 1.2% (2024+) of album
   targets; pop's top 100 holds 3.3 / 6.0; the union 8.6 / 7.0. Pre-registered as H6 for the snapshot with all 1,005
   band_details (addendum 2).
10. `ml/lib/evalkit.py`: added `cart_origins(W, since, gap_h)` (the definition used here, checked equal by
    `check_cart_origins.py`); the self-check passes.

## What failed, and why it matters

- The behavioural prior (P3): dead in the person and in the fan task, where it had power. Do not revisit with these
  features. Content (tags) or co-purchase similarity is a different idea and other directions own it.
- The personal repeat ranker alone (P2, P4) and the gate (H5): the ego graph's popularity already holds the repeat signal
  for everything *in* the graph. What it cannot hold is the owned bands' releases nobody in the graph bought yet.
- The keep target at track and album is mostly a masking check: unmasked, the person's own items take the top slots
  (album keep R@100 3.9 vs discovery 6.0). Keep is meaningful at band and label only.

## Revision after critique 1 (2026-10-17, 20:10-20:45 UTC)

Order correction: addendum 2 (prereg.md written 19:41) predates `out/h6_estimate.md` (19:46). Item 9 above is listed out
of order.

11. Read critique-1. synthesis-r0's 1,005 band_details were already `done` in `crawl-20261017T200735` (landed 19:48-20:07 UTC, from the jobs table).
    So H6 no longer depends on a collection step in progress (the queue now holds synthesis tralbum_details only).
12. **Addendum 3** (20:16 UTC, sha256 in `out/prereg-addendum3.sha256`), written before any H6 ranking on that data:
    - the primary moved to the 16 carts since 2024;
    - two control arms, C-rec and C-rand;
    - the 3-day-lag condition;
    - the MDE computed from H6's own differences;
    - R1, the refresh replay;
    - D1-lag and D1-build.
    The original kill criteria were not moved.
13. `h6.py` and `analyse_h6.py` -> `out/h6.md`. Coverage: 906 of 919 owned bands and 147 of 167 real labels have a
    discography.
    - **H6 killed** on the primary: H6 - pop w=60 -0.50 [-2.43, 1.45].
    - It also loses to both controls: C-rec -7.51 [-21.16, 0.39], C-rand -0.66.
    - At a 3-day lag: -0.74.
    - The pooled 39 carts (secondary) give +0.49 [-1.92, 3.66]. The artefact pass the critic predicted (+2.3) did not
      happen either.
    - The MDE from H6's own per-cart differences is 2.2 points (two-stage 2.8). That is *smaller* than the planning
      MDE of 4.7, because H6 and pop share most slots.
14. Exploratory, after the kill (`crec_explore.py`): C-rec - pop is +7.00 [-1.01, 20.80], but one single-target cart
    (2025-08-02, 100%) carries it. On carts with 2 or more targets: +0.86 [-1.76, 3.70]. Nothing there.
15. **The ceiling is the stronger finding, and it shrinks under realism.** Album, 2024+, cart mean:
    - graph only: 50.8;
    - plus owned releases in 120 days, with discographies known at the cart: 62.8;
    - the same with discographies as a weekly (top 300 by affinity) or monthly (the rest) refresh would hold them:
      55.1 to 55.6 over 4 phases;
    - with origins 3 days earlier: 56.0.
    Much of the reach comes from releases out within days of the purchase. A weekly or monthly band_details refresh
    cannot see them. Only a near-real-time new-release source could, for example the person's own feed, which the
    extension already draws on. That source is not measured here.
16. `lag.py` -> `out/lag.md` (D1-lag), album pop w=60 R@100 by lag:

    | Lag (days) | R@100 |
    | --- | --- |
    | 0 | 5.95 |
    | 3 | 5.90 |
    | 7 | 5.26 |
    | 14 | 4.98 |
    | 30 | 3.83 |

    The quarterly figure is 4.30. Cart origins stay honest for a Build cadence of 14 days or less; at 30 days the
    criterion kills them. The ceiling falls from 50.8 to 42.6 over the same lags. Track pop w=60 goes from 2.67 to 1.70.
17. D1-build: the export holds no Build log, only the last `recommend:result.generatedAt` (2026-10-15).
    - Graph fetches and plays happened on 2026-10-07 and 10-08, the day before and the day of the one post-ship cart.
      That is one cart, so it is not evidence of a cadence.
    - D1 stands as conditional on the cadence. The fix is to log every Build's time in the extension (zero calls).
18. Cost, measured over all owned entities: 1,161 candidates per cart in 120 days. That is 1.34 releases per owned
    entity, against my 0.95 and the critic's 1.14 (labels push it up).
19. Withdrawn: "1.6 ceiling points per 100 calls, the same rate as finishing the pages" (never shown), and "Bandpass
    rebuilds close to the moment before a cart" (unshown).
