# r0-replay notes

## 2026-10-17, start

State of the queue at start: round 0's shared crawl had ~2,500 calls queued (buyers 1,495, pages100 1,000, reference 23 discover at priority 4, last). So the out-of-ego sample cannot start until the discover answers land (~45 min), and the dated buyer lists and 100-item pages are not in any snapshot yet. Plan: build and validate the simulator on the export world now (20-item pages, undated lists), which does not depend on the running collection; rerun on a snapshot world once round 0 drains.

### Papers and why they matter here

- Murai et al., *Selective Harvesting over Networks*, DMKD 2018 (arXiv 1703.05082). Budgeted crawl to find target nodes where the next query must neighbour what was queried; a model trained on what the crawl chose gets "tunnel vision" (ever more biased training data) and they fix it by switching models with a non-stationary bandit (D3TS). Exactly our loop channel crawl -> graph -> model; the replay is the place to measure tunnel vision before any live budget.
- Kurant, Markopoulou, Thiran, *On the bias of BFS*, 2010 (arXiv 1004.1729) and *Towards unbiased BFS sampling*, 2011 (arXiv 1102.4599). Incomplete BFS / snowball over-represents high-degree nodes; the bias depends on the fraction covered, so policy comparisons at one coverage need not hold at another. Motivates the nested 50%/100% world check and the inclusion log (design weights).
- Fetterly, Craswell, Vinay, *The impact of crawl policy on web search effectiveness*, SIGIR 2009. Evaluates crawl policies by the maximum NDCG a crawl makes achievable, from a fixed judged pool. That is our reach ceiling on a frozen reference universe, applied per budget.
- Li, Chu, Langford, Wang, *Unbiased offline evaluation of contextual-bandit-based news article recommendation*, WSDM 2011. The replay estimator is unbiased only when logged actions were uniform; our cached world was gathered by a deterministic overlap-first policy, so the replay is biased toward policies that want what that policy fetched. The world fans are the top-5,000 by overlap: a "uniform" policy here is uniform over that set, not over Bandcamp.
- Krichene and Rendle, *On sampled metrics for item recommendation*, KDD 2020. Metrics on a sampled candidate set can reorder methods; one more reason to rank against a frozen universe U, the same for every policy.

### Design decisions

- Fans outside the cached world do not exist for a policy (the alternative, a spent call with no answer, punishes any policy unlike the one that built the cache). The cost of this choice: the replay cannot evaluate a policy that wants fans the overlap crawl never fetched. The out-of-ego sample is the first answer to that.
- One run to 2,000 calls per (policy, seed, cutoff); budgets are prefixes of it.
- Fold: `bpdata.album_of`; rankings restricted to U = album entities in the full world as of T.

## 2026-10-17, export world (20-item pages, undated lists), results in out/export-results.md

- Walk recall@100 for the person is ~0 at every policy and budget (0.0-0.8%), the same on the shuffled world: chance. Nothing to compare on recall in the 20-item world.
- `shipped` == `overlap` to the last digit. The exploration arm never fires: with 4,000 world fans and a per-item cap of 15, the "chosen" set swallows every frontier fan in the world after a few hundred lists, and the fans exploration is meant for (outside the overlap cutoff) are not in the frozen world at all. **The frozen world cannot evaluate exploration.** That is the censoring the Li et al. replay argument predicts.
- Reach separates policies, mostly by the list/page split: `pages-first` (1 list : 3 pages) +13.9 pp person-post reach at 2,000 calls, +7.9 pp on fans.
- **But the shuffled control (keys permuted across page slots, degree kept) gives the same or higher reach** (person-post pages-first 47.6% shuffled vs 37.5% real; shipped 24.7% vs 23.7%). By my H0 kill rule, reach as built is killed as a policy judge: it measures how many distinct items the fetched pages cover, not whether the crawl found the person's taste. Real overlap-selected pages cover fewer distinct items than random pages (they repeat each other and the person's own items). The fix: report **structure-attributable reach** = reach(real) - reach(shuffled), same policy and budget. In the export world it is <= 0 for every policy: the 20-item pages carry no targeting signal beyond volume.
- Order stability (50% vs 100% world, 4 subsamples): reach tau 0.64-0.93 (passes H4 at 0.6 only on means; one subsample at 0.46). walk_r100 tau ~0 (noise). Transfer fans->person on reach 0.77-1.0, on walk_r100 0.14-0.31.
- Shipped selection detail: the export world is not a clean overlap cutoff. 3,644 buyers the crawl never fetched share >= 10 items with the person, and 277 share >= 20 (lists grew after the crawl ranked them, and the per-item cap of 15 is path dependent). The inclusion log records this as deterministic-but-path-dependent: pi is 1 or 0, never a probability, so no design weight can undo it.
- Enqueued 200 off-world pages (uniform over the 140,897 buyers on the person's lists that the crawl never fetched; 108 share 1 item, 44 share 2) to measure what the frozen world hides (H9).

## 2026-10-17 16:00, page value by how a fan was found (snapshot crawl-20261017T160025, out/pagevalue*.csv)

- Out-of-ego: 300 random releases from the 2,717 in the discover random slices of 23 genres; only 158 had any buyer (47% of random releases have none). 3,364 distinct buyers; 500 drawn uniformly over buyers (so weighted toward releases with more buyers; pi recorded in out/ego-out-design.csv as the two-stage approximation, ignoring buyers on two lists).
- Per 100 pages (100 items each), the person's targets on the page before the origin: world fans (overlap crawl) 22.6 pre-ship, 18.8 post-ship; off-world buyers sharing 1 item 4.6 / 0.0, sharing 2: 18.2 / 2.3, 3+: 16.7 / 6.2.
- That comparison leaks (both the crawl's selection and the strata count lists of items bought after the origin). The leak-free version counts the fan's overlap only from lists of items bought before T with memberships before T (s_T), pooled over world and off-world pages: hits per 1,000 page items before T are 0.31 (s_T = 0), 0.34 (1), 0.69 (2), 0.47 (3-4), 2.21 (5-9), 2.04 (10+). **Overlap predicts page value about 6x per item between s <= 1 and s >= 5, and is flat above 5.** Within the world (all s high) Spearman(overlap, hits) = 0.01.
- So H9 holds: what the frozen world hides (low-overlap buyers) is worth less per call, and the replay is optimistic, not pessimistic, about uniform or exploratory policies. Overlap is a good filter at the bottom and a useless ranker at the top.

## 2026-10-17 16:30, a bug in the shared loader, fixed in ml/lib/evalkit.py

Buyer-list pages after the first answer with `results`, not `thumbs` (see crawler/queue.mjs nextPage). `evalkit.load_world` and my `snapworld.lists_from` read only `thumbs`, dropping 57,738 of 339,352 dated memberships (17%), all of them the oldest buyers of the person's 189 most-bought items: exactly the memberships the early origins need. One-line fix in both (`b.get("thumbs") or b.get("results")`), evalkit self-check passes, posted on the dashboard for the testbed. Every snapshot-world number below is after the fix (the policy order did not change; overlap >= 5 grew from 14,453 to 17,512 fans).

## 2026-10-17 16:45, the evalkit-scored replay (snapshot crawl-20261017T161037, out/ek100-results.md)

World: the round0-pages100 fans at 100 items; 601 fetchable after the validation (fan task) and locked buckets are taken out. Person: evalkit's 9 pre-ship origins (327 album targets) and the post-ship origin (37). Rankers: evalkit/baselines popularity and rp3beta (1.0, 0.5). Seed-averaged hit matrices resampled with evalkit's own bootstrap.

Verdicts against prereg.md:
- H0: recall cannot judge (for the person rp3 on the shuffled graph scores >= the real graph; for fans real > shuffled but rp3 < popularity). Reach on the export world was >= under a degree-kept shuffle. Killed as written: neither metric shows the crawl finding the person's taste beyond volume. Instrument rule adopted: compare reach with the `null-pages` volume null.
- H1 killed: no policy differs from shipped on person rp3 recall@100 at 1,000 calls.
- H2 not killed, no gain: recency - shipped ceiling +2.25 [-0.24, 5.34] at 500, +0.09 [-3.22, 3.40] at 1,000.
- H3 killed for shipped: person-pre ceiling gain per 100 calls 0.59 (250-500), 1.43 (500-1000), 0.89 (1000-2000): not diminishing under the lists-first schedule.
- H4 between: ceiling tau 0.44 / 0.59 / 0.52 (500/1000/2000) for the person, recall tau 0.09-0.51 (killed for recall at >= 1,000).
- H5 exploratory: fans vs person-pre on ceiling 0.19-0.41; ego-out vs person-post 0.19-0.77 (the prediction that out-of-ego disagrees is not borne out).
- H6: in-ego 100-item pages album_id on 90% of tracks, label_id 26%, genre_id 81% but one value covers 90%; out-of-ego album_id on 41% of tracks (tracks are 11% of their items), label_id 23%, genre_id 95% with the top value at 25%. Nothing under 10%; genre is near-constant inside the ego graph.
- H7 first half holds: pages-first - shipped at 1,000: person-pre +8.88 [3.37, 15.06], post +13.18 [3.38, 23.66], fans +9.29 [8.05, 10.58]. Second half killed: lists100 stalls at 259 fetchable fans in the 601-fan world.
- H8 holds: 100 vs 20 items, same fans: person-pre ceiling x3.9 to x8.1.
- H9 holds: off-world and low-overlap pages are worth less per call.
- H10 killed: shipped - null-pages person-pre -10.21 [-16.59, -4.43] at 1,000.

What failed or is weak: the 100-item world saturates at 601 pages, so 1,000 and 2,000 calls compare policies that have both fetched everything; the person's holdout is ~10 carts, so person intervals are wide; walk recall is at chance in every crawled subgraph.

## List curve (uncensored: the person's lists are fully cached), out/listcurve.md

Reading lists in random order beats newest-first at equal calls for finding the s >= 5 plateau. 100 random lists (110 calls) give 1,869 buyers with partial overlap >= 2, 90% of whom are in the plateau (as of 2025-07-01: 2,625 at 90%); 200 lists (216 calls) give 4,966 at 85%. The shipped pass reads all 1,688 lists (1,875 calls) newest-first, interleaving one page per three lists.

## 2026-10-17 evening, after critique-1 (verdict weak)

Queue empty when I picked this up (nothing being collected), so everything below runs offline on the pinned snapshot crawl-20261017T161037. No new calls enqueued this pass; the first pass's 1,000 calls (700 pages, 300 lists) broke the 300-call cap, conceded.

Conceded without a rerun:
- Flaw 1 is right. In ek100-results the person-pre ceiling is a function of pages fetched whatever the policy: 57 pages 2.1-2.4%, 115 3.6-5.6, 227 10.7, 250 12.0, 336 12.1, 488 19.1-19.6, 535 19.6, 592-601 20.9. "+8.9 pp" was the 3:1 vs 1:3 schedule; H10's "lists buy nothing" was the instrument. The frozen-world replay cannot judge list calls.
- The "7x, flat above 5" dose came from pooling origins. Retired.
- The proposed policy and both its kill criteria were never preregistered. Amendment 3 voids them and preregisters H11-H13 before any of their runs.

New instrument (designval.py): the rules run on the open population (every as-of buyer on the dated lists, 116k), and what they fetch is valued from the two known-pi samples (1,000 world pages at pi 0.2, 200 off-world at pi 1/704). This credits list calls with the fans they find instead of pre-qualifying them, and the design weights undo the crawl's selection on current overlap. Same 10 evalkit origins as the replay (327 pre-ship album targets, 37 post).
- Off-world fans are a large share of what any rule fetches as of T (pre-ship, at 500 / 1,000 / 2,000 calls: shipped 32 / 20 / 14% of its pages, pages-first 42 / 31 / 21%, lists150 14 / 20 / 35%), because the export world was selected by current overlap and a path-dependent per-item cap. The off-world sample is 200 pages, so those fans are valued mostly by the band fallback (prereg fallback share: shipped 26-67%, lists150 12-21%). Hence four estimators (prereg, band, world-band, world-only); the conclusions are the same under all four.
- Hits per page are about equal across rules (0.04-0.05 at 1,000 calls; lists150/shipped 0.85-1.22 by estimator). Value per call is set by the share of calls that are pages. lists150 - shipped +16 to +25 hits per 100 calls, every interval above zero; lists150 - pages-first +5 to +13 at 1,000 and 2,000 on the page-level interval, but [-0.3, +24.9] and [-1.2, +23.4] once origins (carts) are resampled. Most of the value sits in the 2026-07 and 2025-10 origins.
- H12 origin-stratified, design-weighted (album): band 1 1.6 [0.3, 3.4], 2-4 3.1 [1.2, 5.3], 5+ 3.6 [0.9, 5.9] per 100 pages; 5+/1 = 2.25 [0.46, 10.4] (point passes the 2x bar, the interval does not); 2-4/5+ = 0.86 [0.29, 3.6]. World fans at low as-of overlap hit less than off-world fans in the same band (band 2-4: 0.6 vs 3.1).
- H13 (tuned baselines, strict world min_shared 9, testbed's fan-validation configs): person pre-ship pages-first - shipped recall@100 includes zero for popularity, RP3beta and EASE^R at 500 / 1,000 / 2,000, album and track, on both the evalkit and the origin-only interval. Killed: the replay's reach gain does not reach the person's ranking at round 0's sizes. Fans (secondary): popularity moves, album +0.82 [0.42, 1.25] at 500 and +0.67 [0.33, 1.06] at 1,000.
- Tuned chance control (album, shipped 2,000): person pre-ship tuned RP3beta real 2.05 vs shuffled 1.30, shuffled - real -0.75 [-1.99, 0.15]; fans -0.96 [-1.51, -0.48]. So co-purchase structure is real for fans with a tuned walk, and the person's holdout still cannot tell it from chance.
- Track (secondary): H11 lists150 - pages-first includes zero at 1,000 and 2,000 (+3.8 [-0.3, 8.0], +2.0 [-0.5, 5.5]); H12 5+/1 = 1.79 (< 2, the threshold claim is killed at track).
- crawlsize.py: fetching exactly what shipped, pages-first and lists150 (seed 0) pick by 1,000 calls at 2025-10, 2026-07 and post-ship is 2,544 new pages. That is the H14 crawl (amendment 4): an exact-picks world, no weights, where downstream recall can be read directly.
- Bug of my own on the way: zsh does not split an unquoted "$v", so the first tuned run got variant "full 4" (8 seeds, file renamed) and the shuffled control had to be rerun.

### Verdicts after review (prereg amendments 3 and 4)

- H11: direction 1 vs shipped survives (both page-heavy rules beat shipped per call, every estimator, both units). The 0.8 hits-per-page bar passes (0.85-1.40). lists150 vs pages-first: not killed on the preregistered page-level interval at album, but fails on the cart-level interval and at track; treated as unestablished, pages-first is the safe proposal.
- H12: album 5+/1 = 2.25 (passes on point, interval 0.46-10.4); track 1.79 (killed). Threshold 2 is not worse than 5 (2-4/5+ 0.86 album, 0.63 track). Overlap is a weak signal per page, not a 7x one.
- H13: killed at both units.
- Not fixed: the person's downstream for open-world picks (needs the H14 crawl); distinct-target coverage (hits per call counts a target once per page holding it); the label and band units; the off-world sample is 200 pages, so off-world fans are valued mostly by band means (four estimators agree, but that is a model assumption); 73 lists at the 1,000-buyer cap still undercount old overlap.
- The harness forbids subagents writing report files, so report.md is not overwritten; the revised report is the structured output.
- Files this pass: designval.py, analyze_tuned.py, crawlsize.py, sim.py (lists150), replay_ek.py (UNIT, STRICT, TUNED); out/designval-{album,track}*.{md,csv,npy,pkl}, out/tuned-results.md, out/ek100-*-tuned-*-strict.csv.gz. No ml/lib change.
