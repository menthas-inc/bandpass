# Notes: r2-pop-ship

Pin `data/snapshots/crawl-20261017T222218.db`, world cached in `world.pkl` (866,898 edges, 5,195 exact pages, min_shared 9).
0 crawl calls in this direction.

## Reading

- BRIEF, r0 and r1 SYNTHESIS, structure `r2.py`, `port_person_an.py`, critique-2 (tests 1 to 4), loop `arms.py` (pop60m),
  synthesis `audit.py` (cart-level interval), supply `supply.py` / `rev.py` (discography universe, `extend`).
- `src/recommend/learned.ts`, `model.ts` (`generate`, `variety`), `wiring.ts` defaults (albums, taste 1, seed all), `pass.ts`
  band phase (own bands first, then neighbour bands; newest 20 releases kept per band).

## Papers and why they matter here

- Ji, Sun, Zhang, Li, "A Re-visit of the Popularity Baseline in Recommender Systems", SIGIR 2020 (arXiv 2005.13829):
  popularity measured at the time of the interaction gains 70% or more over all-time MostPop on MovieLens. Our winning
  baselines are exactly this, a short window ending at T; the 60-day window at month granularity is the as-of form the
  extension can compute.
- Ferrari Dacrema, Cremonesi, Jannach, "Are we really making much progress?", RecSys 2019: tuned simple baselines beat most
  learned neural recommenders. The 012 finding is the same pattern at our scale: 9 hand-built features trained on 1,500 fans
  do not beat a count.
- Schuth et al., "Multileaved comparisons for fast online evaluation", CIKM 2014: team-draft multileaving; the online
  instrument loop registered. Its credit needs impressions with positions and team labels, which the extension does not log.
- Li, Chu, Langford, Wang, WSDM 2011 (replay evaluation) and Joachims, Swaminathan, Schnabel, WSDM 2017 (unbiased LTR):
  off-policy estimates need logged propensities; deterministic serving has none, hence a randomised slot in the proposal.

## What I did

1. H0 parity. `parity/build.mjs` copies the real `learned.ts` with two trace hooks (checked to apply), bundles it with the
   repo's esbuild, `parity/harness.ts` runs `learn()` at albums and labels. `parity/check.py` builds the same graph in
   evalkit and runs `Port012(served=True)`.
   - First run: pools differed by 3 items: entities in `s.items` on no page exist in TS but have no edge in evalkit. A
     fixture artifact (in real data every graph key has an edge); fixed in the fixture.
   - Then: PARITY OK at albums (49 train cases incl. the person, 207 served) and labels (14 cases, 8 served): identical split,
     pools, features to 1e-9, mu/sd/w to 1e-6, serving order and scores.
   - The default port fails the same check: split 41 vs 49 cases at albums and 42 vs 14 at labels, w off by 0.21, serving
     order differs from position 4. So the check discriminates, and round 1's port was not the served model.
   - Port differences found while reading (beyond critic 2's three): social term was in the prior cut (TS fills it after),
     training history included buyer-list memberships (TS: page items only), the person was not a graph row for other fans'
     walks, labels mode used band fallbacks (TS: label ids only, unlabelled items dropped), and the served pool includes
     own-band discographies through the band term.
   - Not reproduced by served mode, by design (leaks or not reconstructible as of T): supporter totals in `pop`, other fans'
     undated follow lists in the social term, neighbour-band discographies, Not-for-me negatives, `variety()` after the
     ranking, TS entity creation order (only ties and the 30-a-band slice depend on it), TS's list-only fans in two lists.
2. H1 freeze, R0 T1 strict album (171 cases): pop2 2.39, pop60m 2.70, pop60 2.76, pop2m 2.43 R@100. pop60 highest;
   pop60m minus pop60 -0.06 [-0.23, +0.15] includes zero, so the rule froze **pop60m**. `frozen.json`.

3. Fan task, all cutoffs (`analyse.py fan album|label`): the four popularity forms are pairwise indistinguishable at
   album (every pop60m-minus interval includes zero at T1 to T3); pop60m minus 012s (bucket split) +1.97, +2.35, +1.29, all
   above zero. Ceiling 50.8 / 50.1 / 47.6.
4. H2 (`person.py album`, 55 carts, 1,004 targets): the kill did not fire. pop60m minus 012s+d +7.94 [+3.70, +13.46];
   minus 012s +3.54 [+1.95, +5.30]; minus 012p +3.50 [+2.06, +5.05]. Micro 69 vs 9 / 20 / 19. Wishlist exclusion moves
   nothing (no wished item is ever a target: the export's wishlist is the current one, bought items leave it).
   - The band term's discography candidates hurt 012: 012s+d ranks the 111 band-term-only targets at median 871 and loses
     12 of 012s's 20 graph hits to them.
   - 012s's R@20 collapses to 0.31 (012p 3.90). Not ablated: which served input does it (split, page-only training, the
     person row, the social cut) is open.
5. Labels: H3 passes as registered (pop60m minus 012s at label above zero at T1 to T3 and +7.25 on the person). The
   label-id control (addendum 1) says much of the fan gap is the universe: pop60m-l minus 012s -0.45 [-1.23, +0.48],
   +2.40 [+1.10, +3.73], +1.11 [-0.20, +2.64]; person +3.20 [+1.10, +5.60]. pop2m is the best label form on fans T1/T3
   and the person (13.73 vs 9.40) post hoc: a candidate to freeze at label next round.
6. Transfer: tau over the four pops at album 0.00 [-0.91, +1.00] (the fan task cannot rank them); with 012s 0.40
   [-0.11, +1.00]. Label 0.67 and 0.80.
7. Staleness (addendum 2). Pop-only replay: [0, 7) days of page age cuts pop60m micro 69 to 62, [0, 30) to 56. With the
   whole world stale (`stale2.py`, both rankers), pop60m minus 012s +3.08 [+1.49, +4.79], micro 66 vs 20: the swap survives
   staleness; the margin shrinks with it. Active fans (a page item in the last 60 days): about 2,500 to 3,500 per cart in 2026.

## Bugs I made and fixed

- `cat > file` with no heredoc hung a shell for 20 minutes (stdin). Use printf or a heredoc.
- `pops.page_edges` cached by `id(W)`; the self-check's toy world was freed and the real world reused its id, so the label T2
  rerun scored every month-based form as zero. Cached by object now; every number above is from a run after the fix or
  checked nonzero (album T1 to T3 and the person runs read the real edges: their pop60m levels match pop60's).
- stale2.py's single-origin person_cases ran each window 90 days instead of to the next cart; the table restricts the rows
  to each cart's own window (1,004 targets, the H2 set).

## lib change

`lib/port012.py`: `served=True` and `split=` (off by default). `parity/default_same.py` shows the default path gives the
pre-edit weights and scores on the fixture; `port012.orig.py` is the pre-edit copy. evalkit untouched, self-check passes.

## Surprises

- pop2 (structure's front-runner) is the weakest of the four on R0 T1 at this pin. The window length matters more than the
  all-time blend, and the month granularity costs nothing measurable.
- The served 012 is worse than round 1's port on the person at R@20, and its band term makes it worse again.

## Round 2b: after critique 1 (2026-10-18 UTC)

Read critique-1.md and the 2026-10-18 steer. The relayed user request: launch what does not depend on the current data
collection. The uniform `holdout` crawl is that collection (1,219 of 1,924 jobs done at 00:08 UTC, live); R0, ooe and offw
pages are on the pin. So H4 to H7 run on the pin; the uniform stratum runs with the same script once its jobs drain.

- 00:13 Addendum 3 registered and hashed (H4 holdout carts, H5 recency, H6 012 ablation and supporter totals, H7 staleness).
- lib/port012.py: `served` also takes a subset of SERVED (one input reverted at a time) and `pop=` overrides the popularity
  input; an outside query fan (no graph row) now keeps G.excluded out of its pool too (identical for every earlier run: the
  person's G.excluded is empty, fan rows already had it). parity/check.py: PARITY OK again; default_same.py: identical.
- EASE* (tune_ease.py, R0 T1 val 90 d, 171 cases): lambda 100 2.41, 300 2.64, 1000 2.95, 3000 2.83 -> 1000. EASE* is above
  pop60m (2.70) and RP3* (2.89) on that task.
- H6 fan (R0 T1 val): no served input explains 012s's collapse. nowish, noprow, nosocialcut: identical to 012s (0.73);
  nopageonly 1.19 (list memberships back in training); supporter totals now (sup) 0.76, as-of proxy 0.71. Every variant's
  w has walk near -1.2 and nbBand/nbLabel near -1.2/-1.6.
- The deployed model's own weights (export `recommend:result:9000001.score.weights`, trained 1,501 cases, supporter totals,
  every served input): walk -0.98, nbBand -0.95, nbGenre -2.51, pop -0.03. Same sign pattern as the port. The collapse is
  in learned.ts, not in the backtest's inputs.
- Why (nofill.py, post hoc diagnostic): learned.ts appends the training targets its 400-row prior cut missed
  (rowsFor `extra`, line 244). 92% of training positives are appended (10,662 vs 980 in the cut); their walk feature
  averages 0.24 against 1.08 for negatives, so the softmax learns that a low walk score marks a target. Refit with no
  appended targets: walk +0.55, ownBand +0.72, R@100 0.73 -> 1.63; still below pop60m, +1.07 [+0.26, +2.05].
- 00:41 the `holdout` jobs drained (1,924 done). Exploration snapshot `crawl-20261018T004154` taken for the uniform stratum
  only (same script, `holdout.py val <snap> uniform`); every other stratum stays on the pin.
- The first H4 val and train runs died silently at 2026-04 (OOM under six agents' containers: every dense block of the
  cutoff was held until the end). Now evaluated per 50-case chunk; resumed from the .part files.
- H7 (stale3.py, pop60m). Real ages from the export's fans[].fetchedAt: median 5.9 d, max 7.7 d. All 5,000 extension fans
  are close (shared >= 3: the graph bar is 9), so the shipped steady state is U[0, 7) for all. Active fans (page item in a
  month overlapping the 60 d before T): median 1,844 of 5,001 per 2026 cutoff; calls a day shipped 714, rule3 1,066.
  - Person (55 carts; stale3 ran one-origin person_cases, 90-day windows, so the analysis keeps each cart's own targets,
    1,004 as H2): fresh 8.57, real 4.42, shipped 4.53, rule3 4.82. rule3 - shipped +0.29 [+0.04, +0.60].
  - R0 holdout carts (val, 1,629 carts on which every rule keeps the case): fresh 3.12, real 2.89, shipped 3.05, rule3
    3.03. rule3 - shipped -0.02 [-0.23, +0.17]: Direction 2's kill fires on the primary population. Freshness is worth
    0.07 [-0.17, +0.30] for random fans; the large person cost is single-target release-day carts.
- H6 person (ablate.py person, 55 carts, graph universe, wished never ranked). R@20 / R@100: pop60m 6.48 / 8.57; 012p
  3.90 / 5.08; 012s 0.31 / 5.04; nowish, noprow, nosocialcut identical to 012s at R@20; 012s-bucket 0.19 / 5.08;
  **012s-nopageonly 2.08 / 4.78**; 012s-sup 0.12 / 0.35; 012s-supT 0.12 / 0.49.
  - The R@20 collapse is training starvation: page-only training at historical cutoffs has median 185 cases (min 11)
    against 1,256 with list memberships (012p) and 1,500 at T1. The pin's pages were read in October 2026 and hold few
    items before an old T. That part is a backtest artefact; the deployed model trains on 1,501 cases.
  - Supporter totals make 012 worse on the person, not better (R@100 5.04 -> 0.35; pop60m - 012s-sup +8.22
    [+4.01, +13.79]). The in-sample substitution is not what sinks 012s.
  - pop60m - every variant: lower bound above +1.69 at R@20 and R@100.
- H4 on the pin (`an_h4.py`, tables in `r2b/tables_h4.txt`). HYB weight from train carts (1,671, 526 fans): w 0.75
  (3.32; pop60m 3.16, w 0.5 3.12, RP3* 1.87). R@100, 1/pi-weighted, fan-clustered:
  - R0 (195 fans, 1,635 carts, ceiling 53.9): pop60m 3.11, RP3* 2.13, EASE* 2.45, 012s 1.16, 012s-sup 1.12, HYB 3.32.
    pop60m - RP3* +0.98 [+0.38, +1.57]; - EASE* +0.65 [+0.10, +1.21]; - 012s +1.95 [+1.35, +2.56]; - HYB -0.22
    [-0.45, +0.02].
  - ooe (31 fans, 321 carts, ceiling 12.9): pop60m 0.16, RP3* 1.05, EASE* 0.76. pop60m - RP3* -0.89 [-1.73, -0.14],
    - EASE* -0.59 [-1.09, -0.16].
  - offw (37 fans, 292 carts, ceiling 28.4): pop60m 0.99, RP3* 1.18, EASE* 1.27, HYB 1.32; every interval includes zero.
  - K4a passes (retire 012 holds on the holdout). **K4b fires**: no lower bound above zero in ooe or offw, so "ship
    pop60m over the alternatives" is dropped. K4c no (HYB - pop60m includes zero). K4d no.
- H5, R0: catalog targets pop60m - RP3* +0.91 [+0.01, +1.82], - EASE* -0.20 [-1.06, +0.62], - HYB -0.65 [-1.03,
  -0.25]; new targets pop60m - RP3* +1.53, - EASE* +1.62, - HYB +0.05 [-0.12, +0.26]. Not-feed-driven tercile (release-day
  share <= 0.20, 301 carts, 66 fans, all strata): pop60m - RP3* +2.10 [+0.88, +3.59], - EASE* +1.59 [+0.35, +3.01]. The
  critic's T1 pattern (RP3 dominates catalog) does not hold on holdout carts; HYB is the one that gains on catalog.
- Release-day share covers 863 of 2,248 carts (>= 5 dated purchases): the check covers 38% of carts.
- H4 uniform (`holdout-2026-10-18.csv`, val, on `crawl-20261018T004154`; tables `r2b/tables_h4_uniform.txt`): 292 fans,
  2,217 carts, ceiling 39.8. pop60m 1.91, RP3* 1.46, EASE* 2.01, 012s 0.61, 012s-sup 0.59, HYB 1.99.
  pop60m - 012s +1.30 [+0.74, +1.92]; - RP3* +0.45 [-0.02, +0.95]; - EASE* -0.10 [-0.62, +0.40]; HYB - pop60m +0.08
  [+0.01, +0.15]; HYB - RP3* +0.53 [+0.06, +1.03]. Catalog targets: EASE* - pop60m +1.14 [+0.08, +2.17], HYB - pop60m
  +0.25 [+0.10, +0.41]. Not-feed-driven tercile: pop60m ties RP3*/EASE*, HYB - pop60m +0.20 [+0.00, +0.42].
  - Retirement of 012 holds on the uniform stratum too. K4b fails there as well (EASE ties). K4c is registered on R0, where
    it did not pass; on uniform both of its conditions hold. HYB is never below pop60m in any stratum.
- report.md: the harness refuses report files from subagents again; the revised report is the structured output.
- Revised direction: retire 012; serve pop60m and HYB as online arms (HYB needs only the RP3 walk, which learned.ts already
  computes); Direction 2 dropped (H7 kill fired). Conviction 0.6.
