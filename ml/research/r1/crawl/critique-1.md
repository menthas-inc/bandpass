# r1-crawl, critique 1

Reviewer: critic 1 (2026-10-17). Snapshots: pinned crawl-20261017T184704 and exploration crawl-20261017T194849, as the
author used. My scripts and outputs are in `critic1/`.

## Verdict: weak

Direction 1, "breadth is the lever", does not hold up at the evidence standard. It rests on about three albums at two
origins. The interval crosses zero once the 1,000-fan anchor is estimated properly. The "only breadth, not who"
reading is contradicted by the author's own H18 and by my decomposition of the curve result.

Direction 2, a census plus a random stratum with pi logged, is sound survey design and cheap. But its own
checkpoint test inherits the leak it is meant to end. It has no replay curve, and the density steer is not answered.

## What I reran

1. **breadth.py reproduces exactly.** Strict pop60 R@100 is 0.57 at 1k and 2.65 at 5k, a gain of +2.08 [+0.02, +4.64]
   (`critic1/ties.py`). The result is not an artefact of tie-breaking by entity index. With a random tie-break the gain
   is +2.07 [+0.25, +4.17].
2. **The gain is about three albums.** These are the per-origin 5k minus 1k differences, in R@100 points:

   | Origin | Difference |
   |---|---|
   | 0 | +7.69 |
   | 1 | 0 |
   | 2 | 0 |
   | 3 | -1.23 |
   | 4 | +9.09 |
   | 5 | -0.46 |
   | 6 | 0 |
   | 7 | +2.63 |
   | 8 | +1.04 |

   - Origin 0's gain is one target out of 13. Origin 4's is two out of 22. Each of those three targets has pop60 = 2,
     meaning two fans bought it in the 60 days before T.
   - Drop origin 0 or origin 4 and the mean falls to 1.38 or 1.21. Drop both and it falls to 0.28.
   - In micro terms the hits rise from about 3 to 8 of 327 targets.
   - Averaging over origins gives one hit at a 13-target origin the weight of five hits at a 64-target origin.
3. **The 1k anchor is a noisy draw (decisive).** Breadth averages three random 1,000-fan subsets, and its origin
   bootstrap holds those subsets fixed. Over 20 subsets (`critic1/subsets2.py`):
   - Strict 1k R@100 has a mean of 0.88, SD 0.53, range 0.17 to 1.81. Breadth's three subsets average 0.57, in the
     low tail.
   - The world sample is itself a hash 1,000 of the same fans. It scores 1.32 strict on its 100-item pages and 1.82 on
     its 20-item pages.
   - With 20 subsets the gain is **+1.77 [-0.05, +4.01]**. Resampling a 3-subset study over origins and subsets gives
     +1.77 [-0.13, +4.17].
   - Under H20's own kill, "the interval includes zero", the hypothesis is killed once the anchor is estimated with
     enough draws.
   - The curve is also not monotone in the author's other runs. curve.py's random world-sample arm goes 1.22 to 1.08
     from 250 to 500, and its futility rule says stop.
4. **The shared-held +3.46 is part leak, part composition** (`critic1/leakcurve.py`, pinned, N = 500). The author
   reads it as all leak, using shared-ws, which is -0.08 inside the world sample.
   - shared-held minus random: +3.43 [+1.57, +5.34].
   - Keep only the held fans that are in the population's top 500 by s_T (451 fans) and the result is still
     **+2.20 [+0.49, +4.13]**.
   - The 49 substitutes that bg-round0 held by current overlap add +1.24 [+0.29, +2.42]. That part is the leak.
   - shared-ws at 451 is -0.11 because the top half of a 951-fan pool barely differs from random (mean s_T 19.0 vs
     13.6). Composition is not absent; that contrast just does not test it.
   - H18 on fresh fans points the same way. Direction 1's claim that a call helps "only by adding a fan to the counted
     set" is therefore not supported. Who is counted matters, and the next 5,000 fans (5 to 8 shared) are lower-overlap
     than the graph's (9 or more; `W.min_shared` = 9).
5. **H18 holds under a design-consistent tie-break** (`critic1/h18_clean.py`).
   - Design pages were stratified by current overlap, so a fan with s_T < 5 in the 5+ stratum is there because of the
     person's later purchases. These are 19% of the N = 200 shared arm and 5% of random.
   - Breaking s_T ties by a 1/pi-weighted draw moves the result only from +1.86 to **+1.71 [+0.28, +3.59]**. N = 100,
     the primary, stays at +0.61 [-0.12, +1.93] and includes zero.
   - Ceiling +5.7, so reach could still explain it, as the author concedes.
6. **Breadth's strict admissibility is selection-consistent here.** All 52 fans counted for the 5k hits have as-of
   s_T of 9 or more, at or above min_shared (`critic1/leak.py`). I found no target-list leak in H20 itself.

## Fatal

- **H20's support disappears with an adequate number of random orders.** +2.08 [+0.02, +4.64] becomes +1.77
  [-0.05, +4.01] with 20. Its own kill rule then applies, and the headline "0.5 points per 1,000 calls" is not
  established. A lower bound of +0.02 resting on three pop60 = 2 albums was never robust.

## Major

1. The evidence is a non-personalised ranker's sensitivity to how many fans are counted.
   - Popularity with a 60-day window cannot use a fan's older items by construction, so "depth only raises the
     ceiling" is close to tautological for pop60.
   - EASE was dropped from breadth for compute. No co-purchase ranker was run on breadth or depth, even on a
     subsample.
   - The crawl policy is being fitted to the response of the ranker least able to use what the crawl brings.
2. **Depth "null" has no paired interval.** 1.73 vs 1.82 at about 5 hits is absence of evidence. My subsets give
   1.32 vs 1.82 strict for the same 980 fans.
3. **Extrapolation.** The 0.5 per 1,000 figure is a random subsample curve inside the top 5,000 (s of 9 or more). The
   next 5,000 are a different, lower-overlap population. H18 and the decomposition above say value depends on overlap.
4. **The PoC's kill test inherits the leak.** census-random orders census by current shared, so the 5k to 10k check
   at the 10,000 checkpoint runs on an incomplete census picked by current overlap. That is the mechanism measured
   above at +1.24 at N = 500.
   - Order the census by hash within the stratum, or evaluate only completed strata with strict s_T.
5. **Steer 1 (density) is unanswered.** There are no k-core, edges-per-node, degree-1-share or triangle curves, and
   no density reward against shipped at equal budget. The brief makes this a major issue when missing. Arguing that
   reach is a weak proxy (H19, tau 0.33) does not replace the measurement.
6. **Steer 3 (background crawler) is incomplete.** policy/run.py has no replay curve against shipped at equal budget.
   The brief says such a policy does not run, and the author concedes it.
7. **Random-stratum pi.** run.py logs 1/len(pool) at each draw. That is the per-draw probability, not the inclusion
   probability over the run, and the pool drifts as new lists land.
   - Use a Bernoulli or Poisson design with a fixed p per fan per round, or log the cumulative inclusion probability.
   - Otherwise the "design-unbiased" claim does not hold.
8. **Post-hoc rules.**
   - The doubling-lookahead stopping rule was written after seeing the curve it rescues.
   - The preregistered H16 grid (500, 1k, 2k, then doublings) was not the grid breadth used (2k to 3.5k to 5k).
   - Amendment 2's timing cannot be checked: prereg.md's mtime of 15:37:12 is after curve's pinned output at 15:34:03,
     and amendment 3 came later. notes.md records two prereg hashes; neither matches the current file, as expected
     after the appended amendments.
9. **Small-N fragility is reported but not acted on.** Every person number rests on 9 origins with 5 of them at zero
   hits. Per-origin means overweight small origins. No leave-one-origin-out and no micro recall were reported.

## Minor

- The chance control cannot fail: pop60 is invariant to the shuffle by construction.
- At 5k, post-ship pop60 falls from 9.0 to 5.4. That is one cart, but it runs against the claim.
- "0 new calls" counts the roughly 6,000 to 7,500 page calls already in bg-round0's queue as free. They are real
  shared budget, about 2 hours.
- `SNAP=... ml/bin/py` does not pass the variable into Docker; bin/py has no `-e SNAP`. The out/ headers name
  194849, so it was set somehow, but the documented command runs on the pinned snapshot.

## Credit

- Exact reproduction of breadth and H18.
- Honest concessions.
- The selection-leak diagnosis is real, even if only half the effect.
- Raising the 1,350 H14 exact picks to priority 0 is cheap and should be done regardless.
- The probe's wishlist result (-2.00 [-4.22, -0.11] per 100 calls) and the null buyer-list fields are useful
  negatives.

## Tests demanded

1. Breadth with 20 or more subsets per N and a two-level interval, plus leave-one-origin-out and micro recall.
2. Breadth and depth under a co-purchase ranker (EASE^R on the degree-2 core, or RP3beta), at least on 1k vs 5k.
3. Value per page of the population paged next: the 200 offworld-5+ design pages already held, against graph fans at
   equal N.
4. A census ordered by hash within the stratum (or a completed stratum) before the 10,000-fan checkpoint is read.
5. Density curves (k-core 2, 3 and 5, edges per node, degree-1 share, triangles through the person's items) for
   census-random, shipped and uniform at equal calls, with the holdout effect.
6. census-random's replay curve against shipped at equal budget.
7. A fixed-p Bernoulli random stratum with logged p.
8. H14 on complete exact picks.
