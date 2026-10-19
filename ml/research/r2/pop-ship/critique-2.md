# Critique 2: r2-pop-ship (after the redo)

Verdict: **promising**. The strongest result is the training bug. It is verified in the code and in the deployed weights,
and it makes the served 012 worse than a count, robustly. "Retire 012" does not follow from that. With the bug fixed, 012
ties pop60m on R0 holdout carts (critic's run, below). Evidence 3, novelty 2.

## What I checked, and how

- **Prereg.** `sed -n '/^## Addendum 3/,$p' prereg.md | shasum -a 256` gives `2aa95e87...`, the "addendum 3" entry in
  `prereg.sha256`, stamped 00:13:22 UTC. The whole file also hashes to the last entry (`86b78388...`), so nothing changed
  after that. Every H4 to H7 row and `ease_tuned.json` has a later mtime: the earliest is 20:22 local, i.e. 00:22 UTC.
  The nofill refit is post hoc, and the report says so.
- **The learned.ts bug.** I read `src/recommend/learned.ts` `rowsFor`. Line 244 appends every training target outside
  the 400-row prior cut, with features computed the same way. Those features are mostly walk 0 and no neighbour mass.
  Training (line 322) therefore sees positives that look systematically unlike the cut, and learns that a low walk score
  marks a target. At serving time only cut rows exist. I pulled the weights from the export myself
  (`bandpass-export-2026-10-17.json`, `recommend:result:9000001.score.weights`): walk -0.981, nbBand -0.945,
  nbGenre -2.505, pop -0.03. These are as reported. The bug is real, and it is in production.
- **Leakage in `r2b/carts.py` and `holdout.py`.** Carts are grouped over the fan's whole timeline before the window
  filter, so a cart that started before T is dropped, not split. Targets are the cart's entities minus history minus the
  person's items. pop60m counts page edges with t < T (`pops.page_count`), and the month overlap cannot reach past T. The
  query fan's own row does count toward pop60m. That is harmless: every page item the fan bought before T is in its
  history, and history is zeroed. EASE drops the val rows, and RP3 passes `selves`. 012s trains on the train bucket. The
  uniform stratum uses a later snapshot with `as_of(strict=True)`. **No leak found.**
- **Selection on the outcome.** Could R0 fans be in the ego only through their post-T purchases? I checked
  (`critic2/egoasof.py`). As of each cart's cutoff, R0 query fans share a median of 16 items with the person, and 0% share
  fewer than 9. So R0 is in the ego as of T. On uniform, 91% of carts come from fans sharing fewer than 9 items. There,
  pop60m R@100 is 1.74 under 9 shared items and 3.64 at 9 or more. That supports the direction's own argument that ego
  popularity works in proportion to closeness to the person.
- **Reproduction.** `an_h4.py`'s tables match the structured report. I re-read the rows with a **two-way (fan x cutoff)
  bootstrap**, which the evidence standard's item 5 asks for ("over fans and over cutoffs"); the direction resampled fans
  only. I also computed R@20, nDCG@20, fan-equal weights, per-cutoff deltas and an early/late split (`critic2/check.py`,
  `critic2/trend.py`).

## Earlier issues, ruled

1. **Best baseline not beaten.** Resolved. They ran tuned RP3* and EASE* (equal 4-config budget) and HYB on four strata.
   The pre-registered K4b fired, and they dropped "ship pop60m over the alternatives".
2. **Recency confound.** Resolved as a test, open as a question. The new/catalog split and the release-day tercile were
   both run. On R0, catalog pop60m minus RP3* is +0.91 [+0.01, +1.82]: the lower bound is at zero. On uniform, catalog
   EASE* beats pop60m by +1.14 [+0.08, +2.17]. The tercile covers 38 to 40% of carts. Where it is measured, pop60m does
   not gain more on feed-driven fans. In the high tercile pop60m ties RP3 (+0.05) and EASE (-0.04). That is the opposite of
   what the feed-artefact story predicts.
3. **The verdict rests on the person.** Resolved. The holdout decides now, and the person is labelled diagnostic.
4. **"Parity-checked" overstated.** Resolved for its purpose. The supporter-total forms move nothing on the holdout
   (012s-sup 1.12 against 012s 1.16 on R0). The deployed weights, trained with supporter totals and every served input,
   show the same anti-walk pattern. The follow lists, neighbour discographies, Not-for-me and `variety()` are still
   missing. They cannot rescue a model whose training inverts its main feature.
5. **012s degenerate, not ablated.** Resolved. One input reverted at a time, two supporter-total forms, a starvation count
   on the person, and a mechanism that I verified in the code.
6. **The headline uses the weakest 012.** Resolved. The headline is now pop60m minus 012s on the holdout.
7. **Far below the reach ceiling.** Resolved as a scoping matter. They no longer pick among near-floor rankers offline.
   The ceiling is still 13 to 54%, against about 2 to 3% achieved.

## New problems

### Major

1. **"pop60m beats tuned RP3 and EASE inside the ego" does not survive clustering by cutoff.** With the two-way bootstrap
   on R0, the R@100 differences are:
   - pop60m minus EASE*: +0.65 [-0.31, +1.87];
   - pop60m minus RP3*: +0.98 [-0.10, +2.32];
   - HYB minus pop60m: +0.22 [-0.19, +0.56].

   At R@20 and nDCG@20 on R0 the comparisons are flat: pop60m minus EASE* -0.05 nDCG, pop60m minus RP3* -0.00. The first
   20 cards are what the person sees. The summary's "pop60m beats tuned RP3 and EASE inside the ego" and proposal-swap's
   "Why" ("and tuned RP3 and EASE too") overstate the evidence. One popular release in a month lifts pop60m for every fan
   at once, and the fan-only bootstrap treats those carts as independent.

   **Retiring 012 is robust under the same test.** R0 +1.95 [+0.95, +3.06], uniform +1.30 [+0.54, +2.22]. At R@20:
   +0.72 [+0.23, +1.27] and +0.50 [+0.15, +0.99]. At nDCG@20: +0.50 [+0.20, +0.84] and +0.28 [+0.12, +0.48]. It is
   positive at all 12 R0 cutoffs and at 11 of 12 on uniform (the twelfth is -0.00).
2. **The margin over EASE shrinks toward the deployment-like cutoffs.** Splitting at 2026-04 (fan bootstrap) gives
   pop60m minus EASE*:
   - R0: +0.83 [-0.09, +1.89] before, +0.57 [-0.13, +1.33] after;
   - uniform: +0.36 before, -0.38 [-1.00, +0.24] after.

   pop60m minus RP3* on uniform goes from +1.02 [+0.30, +1.88] to +0.11 [-0.50, +0.71]. The recent cutoffs have the
   densest as-of graph, because pages read in October 2026 hold more items before a recent T. Serving runs at "T = now",
   the densest point of all. The trend points toward EASE, not pop60m, and the online arms leave EASE out.
3. **The fixed 012 was never put on the holdout.** The claim says the result "holds for every 012 variant". The one
   variant without the bug (nofill) was run only on R0 T1's 90-day task (171 cases, +1.07 [+0.26, +2.05]). The supported
   claim is "retire the buggy 012". Whether a correctly trained 012 loses to pop60m at the holdout standard was not
   measured by the direction. My run below says it does not lose: pop60m minus fixed 012 is +0.46 [-1.00, +1.81]. **This
is the decisive new problem.**
4. **The POC plan's HYB is not the HYB that was measured.** The structured POC says HYB "adds the RP3 walk that learned.ts
   already computes". `walkFrom` is plain P3: alpha 1, no popularity penalty (beta 0). HYB was measured with RP3* (alpha
   0.5, beta 0.25). proposal-swap B4 has the right parameters, so the two documents disagree. The arm that ships must be
   the measured one, or it is an untested ranker.
5. **The random-holdout steer (BRIEF, 2026-10-18, binding from Synthesis 2) bears directly on this result.** It was
   written after Addendum 3 (BRIEF mtime 01:56 UTC), so this is no fault of the direction. It names popularity and
   recency as the methods the time cutoff favours, and pop60m is a timing method by construction. Synthesis 2 must
   re-score "retire 012" under the random 20% holdout, with all-time or as-of-today popularity standing in for pop60m,
   and report tau between the two protocols. Until then, "retire 012" is a time-cutoff result only.

### Minor

- HYB's weight is the edge of a 3-point grid (0.75 is the top). On train, pop60m alone scores 3.16 against HYB 3.32, so
  the optimum may sit between 0.75 and 1. Under RRF with k 60 and w 0.75, an item ranked first by RP3 and absent from
  pop60m scores like pop60m rank 123, so it can never reach the first 100. HYB is pop60m with a light RP3 re-order, which
  explains "never below pop60m" (identical in ooe).
- proposal-swap.md still leads its "Why" with the person's +7.94, and its title is "swap ... to pop60m".
- The per-cart mean weights heavy buyers up. Fan-equal R0 R@100: pop60m minus 012s +1.13, minus EASE* +0.55, minus RP3*
  +1.10. The sign is the same, and the 012 margin is smaller.
- Transfer: the tau of 1.0 is over 3 rankers, so it carries no information. EASE and HYB were not run on the person.

## Fixed 012 on the holdout (critic's run)

`critic2/nofill_h4.py`: 012s with the appended targets removed. It is trained and served as the direction's 012s is (wish
seeds and follows removed for a query fan), on R0 val holdout carts at three cutoffs, 2026-05, 2026-07 and 2026-09.
Rows are in `out/critic2_nofill_h4.parquet`.

R0 has 167 fans and 590 carts at those three cutoffs. R@100: pop60m 3.51, HYB 3.79, 012s-nofill 3.05, RP3* 2.76,
EASE* 2.63, and the direction's 012s 1.47. All differences use a fan bootstrap (`critic2/nofill_cmp.py`):
- 012s-nofill minus 012s: +1.58 [+0.69, +2.60]. The fix doubles the model.
- pop60m minus 012s-nofill: **+0.46 [-1.00, +1.81]**.
- HYB minus 012s-nofill: +0.75 [-0.65, +2.01].
- EASE* minus 012s-nofill: -0.41 [-1.64, +0.67].

Once the bug is fixed, 012 cannot be told apart from pop60m, HYB or EASE on the ego holdout. The weights come out sensible:
walk +0.46 to +0.71, ownBand +0.72 to +0.89. This is an exploratory check: three cutoffs, R0 only, no uniform stratum.
It is still enough to change the headline. The evidence supports "**served 012 is broken by a training bug; fix it**", not
"**retire 012 for a count**". The 012 retirement and the pop60m margin are both measurements of the bug.

This leaves the direction's practical proposal close to right, and it is the right next step: put a fixed 012 into the
online arms, and fix it before the test, as proposal-swap D says. What has to change is the claim. 012 should not be
removed on this evidence. With the fix it is an equal arm, not a control expected to lose.

## Would change my mind

- **To strong:** retiring 012 survives Synthesis 2's random 20% holdout against a fixed 012 with paired lower bounds
  above zero, and an online arm comparison (pop60m, HYB with RP3*, EASE*) lands.
- **To weak:** under the random holdout the fixed 012 ties or beats as-of-today popularity, or the two protocols order
  {pop, EASE, fixed 012} differently.
