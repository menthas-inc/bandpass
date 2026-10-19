# Critique 1: r0 crawl replay

Snapshot crawl-20261017T161037. Reruns with ml/bin/py: stdin scripts, outputs in out/critic1-strict.csv.gz and out/critic1-strict9.csv.gz.

**Verdict: weak.** Evidence 2/5, novelty 2/5.

The list curve is solid and holds across 20 seeds. The rest falls into two groups. The headline replay result follows from how the instrument is built. The dose response that is meant to carry the result into the open world is confounded by origin. The proposed policy has never been run. Its kill criterion is not in prereg.md, and as written it cannot fire.

## Fatal flaws

1. **The ceiling result is arithmetic, not evidence.**
   - In `evalkit.as_of`, list edges are kept only for items the person had before T, so a target can enter the graph only through a page. A list call adds no ceiling by construction. Its only job is to choose fans.
   - Every fan in the 601-fan world is already pre-qualified: it is in the top 5,000 by overlap, and its minimum recorded shared count is 9.
   - So in this world the ceiling is a function of pages fetched. Shipped at 2,000 calls (488 pages) scores 19.58. Pages-first at 1,000 calls (535 pages) scores 19.57. Null-pages at 601 pages scores 20.90.
   - "+8.9 pp at 1,000 calls" therefore means "about 2.4x more page calls (535 vs 227)", and "twice the ceiling per call" is the 3:1 versus 1:3 schedule restated.
   - H10's "the list phase buys nothing" measures the instrument, not lists.
   - The authors name this objection themselves. Their answer rests on #2 and on the list curve, which is outside the replay.
2. **The dose response ("about 7x, flat above 5") is confounded by origin and by population.** From out/pagevalue-dose.csv.gz:
   - The last two origins (2026-07 and post-ship 2026-09) have hits per page of 13.5% and 16%. The five earlier origins have 0.5% to 3.3%. The same two origins hold 93% to 97% of fans at s_T of 10 or more, so pooling across origins builds in the gradient. The pages are the newest 100 items fetched in October 2026, so recent origins have more items before T.
   - Origin-stratified hits per 100 pages per 100 targets, in the five earliest origins:

     | Origin | s 0-4 | s 5-9 | s 10+ |
     | --- | --- | --- | --- |
     | 2024-07 | 4.9 | 0.0 | 4.3 |
     | 2024-10 | 2.7 | 1.6 | 3.2 |
     | 2025-01 | 5.3 | 2.0 | 7.0 |
     | 2025-04 | 1.7 | 3.3 | 5.8 |
     | 2025-07 | 2.8 | 3.5 | 11.0 |

     Low overlap is no worse than 5-9 in these origins. The low-to-plateau gap comes from the two most recent origins.
   - World fans at s_T 0 to 4 (366 fan-origins) have exactly zero hits. All the low-bin hits come from off-world pages, which were sampled from the person's current lists, target lists included (selection on the outcome).
   - So the low and high bins are different populations under different selection.
   - Within the world, 10+ minus 5-9 (origin-stratified, bootstrap over fans) is +1.8 [-5.8, 7.2]. Flatness above 5 survives. The size of the step from low to plateau does not.
3. **The proposed policy is untested, and its kill criterion is neither preregistered nor decisive.**
   - prereg.md has no `lists150-random-then-s>=2` and no 2x dose criterion. H7 and H10 test pages-first and null-pages, not this policy.
   - H7's second half, `lists100` (the closest list-light analog), was killed. It falls to -2.45 [-7.10, 1.35] against shipped at 1,000 calls and -11.3 at 2,000, because 100 lists expose only 259 fans.
   - The planned enlarged world is again sampled from the s≥5 plateau, so the page-heavy policy wins by construction (flaw 1), and "kill if the ceiling difference includes zero" cannot fire.
   - The dose re-measure, pooled as now, passes because of the origin confound.

## Major issues

- **No downstream effect on the person.** The ceiling gain does not reach the best baseline's ranking. Popularity recall@100, pages-first minus shipped, person pre-ship: +0.13 [-0.68, 1.11] at 500 calls, +1.09 [0.00, 3.47] at 1,000 and +0.28 [0.00, 0.86] at 2,000. Post-ship at 1,000: +4.73 [0.00, 12.18]. Every interval touches zero. The brief says density that does not move the person's ranking is not the goal.
- **Baselines are untuned.** RP3β is fixed at 1.0/0.5, with no EASE^R and no 012 ranker. The person's rp3 recall@100 goes to exactly 0.00 [0, 0] as the crawl grows, while popularity holds at about 1 to 2%. "Walk recall at chance in every crawled subgraph" is a claim about an untuned walk, yet direction 2's "never judge by recall" rests on it.
- **Album only.** The track, band and label units are untested, though the person buys tracks (1,478 of 1,688).
- **Post-ship is 1 origin and 37 targets, and pre-ship is about 10 carts.** The bootstrap over targets within an origin treats items from one cart as independent, so the intervals are optimistic.
- **The origin sets differ between analyses.** pagevalue and listcurve use `run.origins()` (7 origins, 215 pre-ship targets). The replay uses evalkit's 9 origins plus the post-ship one (327 targets).
- **The lists are not fully "uncensored".** 73 of 1,716 lists sit at the 1,000-buyer cap (999 or more members), so overlap is undercounted for old buyers of popular items. This is minor for the list curve.
- **Off-world H9.** Only the s=1 stratum is clearly below the world: 4.6 [0.9, 9.3]. The s=2 stratum (18.2 [4.5, 34.1]) and s3+ (16.7 [6.2, 27.1]) overlap the world's 22.6 [19.6, 25.6].
- **Budget breach.** The requester `r0-replay` enqueued 1,000 calls (700 pages, 300 lists) against the 300-call cap per agent.

## What holds (checked)

- **Selection-consistent world.** With `W.min_shared = 9`, the crawl's real cutoff, applied via `as_of(strict=True)`, pages-first minus shipped is +8.76 [3.22, 14.87] at 1,000 calls (person pre-ship). The world-selection leak does not drive the difference. Note that evalkit's `min_shared` defaults to 1, so `strict=True` is a no-op unless it is set.
- **The difference is not one origin.** It is at least 0 in every origin at 1,000 calls.
- **The list curve is robust.** Over 20 random orders, 100 lists give 1,570 to 3,974 candidates with partial overlap of 2 or more (median 2,316) at 0.86 to 0.91 precision against s≥5. As of 2025-07-01: 1,272 to 3,449 at 0.85 to 0.91.
- **The fixes are correct.** The `thumbs`/`results` fix in evalkit is right, and the as-of handling of memberships (mod_date < T) in `sim.replay` is right.

## Tests demanded before this direction can be bet on

1. **A design-based per-call estimate in place of the frozen-world ceiling.** For each origin T, select fans by the list-light rule as of T (150 random lists, partial overlap of 2 or more) and by the shipped rule as of T. Sample pages from each selection with logged inclusion probability π, and estimate hits per page per selection, origin-stratified. Value per call is hits per page times page calls, plus list calls in the denominator. Compare it against shipped and against `pages-first`, which changes only the ratio and is the real competitor.
2. **The dose response stratified by origin**, with world and off-world pages reported apart. Write the kill criterion on the stratified estimate.
3. **A world built from fans the policy can get wrong.** Strata pages at overlap 1, 2 to 4 and 5 or more, in proportion to their natural frequency among list buyers, or Horvitz-Thompson weighted. Otherwise the replay cannot penalise a bad threshold.
4. **The paired downstream difference on the best tuned baseline** (popularity, tuned RP3β, EASE^R) at track and album units. If the ceiling gain never moves it, the direction does not serve the person.
5. **The kill criterion added to prereg.md before the crawl lands,** with a test that can fail (1 to 3).

## Direction 2 (judge by reach against a volume null)

As an evaluation rule it is sensible, and the order-stability numbers support it. It inherits flaw 1: on a pre-qualified world, "reach minus null-pages" punishes every list call. It is only meaningful on the design-sampled world of test 3. Its claim that recall cannot judge rests on an untuned walk.
