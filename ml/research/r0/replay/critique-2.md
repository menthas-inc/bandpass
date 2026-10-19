# Critique 2 of r0-replay (after the redo)

Verdict: **promising**. Evidence 3/5, novelty 2/5.

All three fatal flaws from critique 1 are fixed or withdrawn. The design-based estimator (designval.py) values list calls through the fans they find, and on its purely design-based part a page-heavy schedule beats shipped. It still wins when distinct targets are counted instead of incidences. What is still missing is any downstream effect on the person.

The comparison lists150 versus pages-first cannot be identified from these samples. Every rule's off-world picks are valued by band means, never by a sampled fan. The structured report also leaves out lists150's negative downstream results in the replay.

All reruns use snapshot crawl-20261017T161037 and the agent's cached replays (out/designval-album-replays.pkl). The outputs are:
- out/critic2-decomp.csv
- out/critic2-thinned-downstream.csv

## Rulings on critique 1

Fatal flaws:
1. **The ceiling is arithmetic. Resolved.** The frozen ceiling is withdrawn. designval.py runs the rules on all as-of list buyers and values their picks from known-pi samples.
   - Rerun: distinct targets, not incidences, on the 1,000 world-sample pages. This is each rule's world picks thinned at pi = 0.2, summed over the pre-ship origins, with origins bootstrapped.
     - lists150 - shipped: +27.5 [10.9, 48.2] at 1,000 calls.
     - pages-first - shipped: +10.0 [1.0, 24.5].
     - lists150 - pages-first: +17.5 [7.6, 33.1].
   - Redundancy (incidences / distinct) is 1.1 to 1.7, so counting incidences does not create the order.
2. **The dose is confounded by origin. Resolved.** The 7x claim is retired. H12 is now stratified by origin, design-weighted, and excludes s_T = 0.
   - The new figure is weak and honestly reported: 5+/1 = 2.25 [0.46, 10.4] at album and 1.79 at track (killed).
   - The off-world 10+ cell holds one sampled fan per origin.
3. **Policy not run, kill criterion not preregistered, plateau world. Resolved, with a caveat.** lists150 is in sim.py and was run. H11 to H13 are in amendment 3, and the open-population design removes the pre-qualified world.
   - The caveat: amendment 3's "before any run" cannot be verified. prereg.md was last written at 13:40, after the designval outputs (13:19), because amendment 4 was appended, and ml/ has no git history.
   - The amendment also never names a primary interval for H11 (see new issue 3).

Major issues:
- **No downstream effect: not resolved.** H13 is killed at both units with tuned baselines, so the direction now claims reach only. This is honest, but the brief asks for music the person keeps.
- **Untuned baselines: resolved.** Popularity, RP3β and EASE^R are tuned on fan validation with an equal budget, and the chance control was rerun. The 012 ranker is still absent.
- **Album only: mostly resolved.** Track is now included throughout. Band and label are still untested.
- **Optimistic intervals: partly resolved.** An origin-level interval is now reported. But the page-level interval, which holds the roughly 10 carts fixed, is treated as primary, and the lists150 verdict depends on that choice.
- **Different origin sets across analyses: resolved.** Every analysis now uses evalkit.person_cases.
- **H9 overstated: resolved.**
- **73 capped lists: not resolved.** Noted only.
- **Budget breach: resolved.** Nothing was enqueued this pass. The 2,544-call crawl is a proposal to the synthesis, as the brief allows.
- **Direction 2 inherits flaw 1: resolved.** It is rebuilt on the design estimator. Its off-world half is model-based (see new issue 1).

## New problems

1. **Off-world value is all band fallback, and one cell rests on one fan** (out/critic2-decomp.csv).
   - Across all rules and origins, the number of sampled off-world fans inside a rule's off-world picks is 0 to 0.4 per origin. So every off-world pick is valued by the off-world band mean.
   - At 2025-07-01 that mean comes from one sampled 10+ fan with one hit. All of shipped's value at that origin (Vw 0, Vo 43.6) and all of pages-first's (Vw 0, Vo 64.1) is that one hit extrapolated.
   - Of the four estimators, only world-only is purely design-based, and it is not neutral. The world stratum is the top 5,000 by current overlap, and lists150 has the most world picks (5,957 against 4,491 for pages-first, summed over pre-ship origins at 1,000 calls).
   - So lists150 - pages-first is not identified. lists150 - shipped and pages-first - shipped hold on world-only and on distinct targets.
2. **lists150's replay downstream is negative and missing from the structured report** (out/tuned-results.md).
   - lists150 - shipped:
     - Post-ship RP3β at 2,000 calls: -9.12 [-16.89, -3.04].
     - Post-ship EASE^R: -7.43 [-14.87, -2.02].
     - Fans at 2,000 calls: -0.40 to -0.55, excluding zero for all three rankers.
   - This is probably an artifact: lists150's recall is constant across budgets, so it stalls in the 601-fan world. It still has to be reported and explained, since the crawl proposal is built around lists150's picks.
3. **The H11 primary interval was chosen after the fact.** Amendment 3 names two intervals and does not say which one decides.
   - On the origin-level interval, lists150 - pages-first includes zero at both 1,000 and 2,000 calls: [-0.3, 24.9] and [-1.2, 23.4]. That is the list-light kill as written. At track it includes zero on both intervals.
   - The report calls lists150 "unestablished", yet the summary leads with lists150 and 1,600 of the 2,544 proposed pages are its picks.
4. **H14 is underpowered and loosely specified.**
   - It covers two pre-ship origins (about 2 carts) plus one post-ship origin. H13 could not separate anything on 9 origins.
   - "At least one interval excludes zero" across 2 differences x 3 rankers has no correction for multiple comparisons.
   - Several H13 intervals have a lower bound of exactly 0.00, and the criterion does not say whether that counts as excluding zero.
   - There is no harm criterion for lists150 coming out below shipped.
5. **A zero-call pre-test exists and partly contradicts H13's reading.** I ran the tuned baselines on each rule's picks thinned to the 1,000 world-sample pages (album, person pre-ship, 327 targets; seeds 0-3 for lists150; origins bootstrapped). Hits@100:
   - EASE^R, lists150 - shipped: +5.75 [2.25, 9.50] at 1,000 calls and +2.75 [0.75, 5.25] at 2,000.
   - Popularity and RP3β: every interval includes zero.
   - pages-first - shipped: touches zero.
   - This is exploratory, with 12 comparisons and no preregistration. Still, it suggests that H13's kill is partly a frozen-world artifact (lists150 stalls), and that H14 can be informative. It should be preregistered and run first (H14a), before 2,544 calls are spent.
6. **The outcome y is measured on October 2026 pages.** A heavy buyer's 100 newest items may hold nothing from before an old origin, so y understates high-activity, high-overlap fans at 2024 origins. That biases H12's 5+/1 ratio downward and the old-origin comparisons toward lighter buyers. Most of the value sits in the 2025-10 and 2026-07 origins, so the main result is little affected.
7. **List cost uses the current list size, not the as-of size** (sim.World.list_cost). A list at an early origin can be overcharged by one call, which slightly favours the page-heavy rules. This is minor.

## Tests demanded

- Preregister and run the thinned-sample downstream test (zero calls) before the H14 crawl. Report it for pages-first and lists150 against shipped, with origin-level intervals and a harm criterion.
- Name the primary interval for H11 and H14 as the origin-level (cart) interval.
- Make "excludes zero" strict, so that a bound at 0.00 does not count.
- Correct H14 for multiple comparisons, or name one ranker (EASE^R or popularity) in advance.
- Report and explain lists150's negative downstream in the strict replay, including the pages it fetched in the 601-fan world.
- Before judging lists150 against pages-first, run the optional stratified off-world sample (600 calls, pi logged), so that off-world picks are valued by sampled fans, not band means.
- Recompute y with the page truncated to what a fetch at T would return, or restrict H12 to origins where the truncation is small.
