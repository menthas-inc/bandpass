# Critique 2 of r2-crawl-clean (design-v3)

Verdict: **promising**. Evidence 2 of 5, novelty 2 of 5.

The census is withdrawn honestly, and design-v3 is a cheap (3,682 calls) known-pi design. But the evidence that "no band pays" is a null read through intervals that are too narrow. The design's own kill rule is unpowered and nearly preordained to fire.

Reruns: `critic2/draws.py`.

## Earlier findings, ruled

| Earlier finding | Resolved | Why |
|---|---|---|
| Fatal: E1's curve did not cover the crawl | yes | The census claim and the +3.58 headline are withdrawn. E10 replays from today's state (S0 = paged plus bg-round0's queue) to 14,000 calls. E8 measures the 5-9 band directly on fans. |
| H27a passes only under pop60 | yes | D5 adds a co-named set, and H27a is reported as not established. |
| E4 strata labelled by current shared | yes | H27b is withdrawn (D4). `today.arms` labels by `s_T(T)` (as-of memberships of items held before T). |
| Every verdict read on the person | yes | The uniform holdout val is primary. R0 and ooe (1/pi) are beside it, and the person is diagnostic. |
| Kill criteria could not fire; the checkpoint ranker changed silently | yes, for the original issue | D1 is logged, and K-tail was written before E8 and fired. The amendment-1 text hashes to the recorded 4a257d1e... once 1b is stripped. Its replacement has a new problem (N2). |
| E5's B - base matched by A - base | yes | Only B - A is cited. The full H23 rerun is reported as degenerate (base 0 to 187). |
| No random slot, so pi = 0 below 5 | yes | design-v3 samples every band at a frozen, logged pi. |

## New problems

**N1 (major): E8's intervals leave out page-sampling variance.** The fan-cluster bootstrap holds the added pages fixed. Two facts make that matter:
- m = |LOW| at every T, so all five LOW draws are identical. Its interval contains no page variance at all.
- The TAIL and ONE draws (each about 46% of their pool) spread widely from draw to draw. On uniform val, TAIL rates under pop2 were +0.27 / +0.45 / +0.31 / +0.07 / +0.14 (sd 0.15) and under pop120 -0.11 to +0.29 (sd 0.16). RP3's ONE draws were +0.44 / +0.29 / +0.09.

The draws share half their pages, so the true sd for a fresh band sample is larger still. Consequences:
- The positive cells are not established: pop2 TAIL +0.25 [+0.04, +0.51], RP3 ONE +0.27 [+0.11, +0.44], pooled doubling +0.08 [+0.00, +0.16].
- The next round's rule ("a band that passes gets a census") uses the same estimator, so it is anti-conservative for a pass.

**N2 (major): design-v3's own kill is not powered, and its outcome is nearly fixed in advance.**
- There is no power analysis.
- At about three times today's m (min band about 1,450), and with the N1 variance included, a pass needs a true rate of roughly 0.15 to 0.2 per 1,000 calls under all four popularity rankers at once.
- Today's doubling rates are +0.03 to +0.10.
- `setup` rebuilds the base from all paged fans, so next round's base will be about 13,000 after bg-round0, and marginal rates shrink further.
- "Stop" is the expected result whatever the truth. The information the design buys for its registered decision is overstated.
- Case fans (295 uniform) may bind as much as arm pages do. The design's own val-bucket pages could be added as cases at known pi, and that is not planned.

**N3 (major): the deciding ranker family does not match the question.**
- The co-named set was fixed on E3's task (R0 val, 90 days, the 1,930-page clean universe).
- On E8's primary (uniform val, B0), RP3 scores 2.08 against pop60's 2.11 (pop30 2.21). By D5's own one-SE logic it belongs in the deciding set.
- Non-personalized global rankings are the family least able to gain from more pages, while the 2026-10-18 steer reopens graph methods and density.
- Under RP3 the low bands lead: ONE +0.27, LOW +0.30 [-0.08, +0.77], TAIL - LOW -0.41.
- Only the album unit was tested. The steer's strongest graph signal (band-level co-purchase on fans) was never used to value a page.

**N4 (claim):** "one more page adds at most about 0.1 R@100 points per 1,000 calls whatever its band" reads point estimates as bounds. The upper bounds on uniform reach:
- +0.51 (pop2, TAIL);
- +0.64 (pop120, LOW);
- +0.77 (RP3, LOW).

The supported statement is "not measurable at this m".

**N5 (code): the head refresh never runs.** In `policies/design-v3/run.py`:
1. Once every pick is enqueued, every HEAD page is less than 30 days old.
2. The next loop then writes DONE.
3. The loop exits on DONE.

So the "about 700 calls every 30 days" refresh, and the "two head refreshes after 8 weeks", never happen. DONE is also written when the jobs are enqueued, not when they land.

**N6 (minor): the TAIL arm mixes frames.** It pools N5 (pi 0.196) and UNI (0.0159) 5-9 fans unweighted, so it is roughly "a 5-9 fan of the r1 pool". The ooe stratum is uninformative: levels are 0.2 to 0.4%, and many intervals are [0, 0].

**N7 (scheduling):** nothing in design-v3 depends on bg-round0's data.
- Its frame excludes every jobbed fan.
- bg-round0's jobs sit at priority -1, so a priority-1 design-v3 runs ahead of them anyway.

"After bg-round0 drains" is not required. It can be launched now, once synthesis approves.

## Tests demanded

1. Two-stage bootstrap in E8: resample the band's pages (within the pool) and the case fans. Or report the between-draw variance with LOW subsampled below its pool size.
2. A power simulation for next round's K rule: subsample today's arms at m/2 and m, extrapolate the width to about 1,450 on a base of about 13,000, and register the minimum detectable rate.
3. Put RP3 (and band-level co-purchase) in the deciding set, or justify leaving it out on E8's own task.
4. Fix the DONE and refresh logic, or drop the refresh claim.
5. Add the design's val-bucket pages as case fans (weighted by pi) in the next E8.

## What would change my mind

To strong:
- A two-stage interval on at least 1,000 pages a band showing one band's rate above 0 under the deciding set (RP3 included); or
- a registered power analysis showing that design-v3 can detect 0.1 per 1,000 calls.

To weak: if the corrected interval for every band and ranker is wider than plus or minus 0.3 even at design-v3's size, the design cannot decide anything.
