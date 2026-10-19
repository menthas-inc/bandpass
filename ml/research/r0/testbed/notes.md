# r0-testbed notes

## Papers and why they matter here

- Ji, Sun, Zhang, Li, "A Critical Study on Data Leakage in Recommender System Offline Evaluation" (arXiv 2010.11060, TOIS 2023). Splits that ignore the global timeline leak future interactions and make model orderings unpredictable. Here: the old evalkit's per-fan newest-fifth split leaks (fan A's target is in fan B's history). The as-of graph at one global T is the fix.
- Ferrari Dacrema, Cremonesi, Jannach, "Are we really making much progress?" (RecSys 2019, arXiv 1907.06902). Tuned simple baselines (ItemKNN, RP3beta, SLIM) beat most neural models; tuning budget must be equal. Here: every baseline gets the same 12-config budget on the validation bucket.
- Christoffel, Paudel, Newell, Bernstein, "Blockbusters and Wallflowers" (RecSys 2015, DOI 10.1145/2792838.2800180); Paudel et al. TiiS 2017 (DOI 10.1145/2955101). RP3beta: 3-step walk, transition probabilities raised to alpha, divided by popularity^beta. Shipped 012 uses alpha=1 and beta folded into a learned pop weight.
- Steck, "Embarrassingly Shallow Autoencoders for Sparse Data" (WWW 2019, arXiv 1905.03375). B = I - P diag(1/diag P), P = (X'X + lambda I)^-1. One eigendecomposition per graph gives every lambda.
- Tashman, "Out-of-sample tests of forecasting accuracy" (IJF 2000): rolling-origin evaluation, several origins, fixed horizon. The person's holdout is this.
- Krichene and Rendle, "On sampled metrics for item recommendation" (KDD 2020): never sample negatives. All metrics here rank the full as-of candidate universe.

## Data facts I checked myself (crawl.db live, 2026-10-17 ~11:00, before the drain)

- Person: 1,688 dated purchases; none in 2026 Q1 and Q2. 2023Q3 29, 2023Q4 44, 2024Q1 13, Q2 23, Q3 14, Q4 29, 2025Q1 23, Q2 95, Q3 23, Q4 83, 2026Q3 78, 2026Q4 43. 43 since 2026-09-11.
- 20-item pages: half the edges are from 2026-09/10; edges before 2025 are a few hundred a month. An as-of graph at a 2024 cutoff has almost no page edges. Expect the person's reach ceiling to fall to near zero at early origins.
- Dated buyer lists so far: 1.3% of lists are truncated at the person's purchase (oldest kept buyer newer than the purchase). 66% of memberships predate the person's purchase. The person is in 396 of their own lists: must be removed.
- Collection pages at 100: album_id filled 94%, label_id 26%, genre_id 76% (the person's own pages only so far).

## Decisions

- Month-dated edges (20-item pages) exist from the first day of the NEXT month (conservative). Exact-dated edges from their `purchased` or `mod_date`.
- Undated export buyer lists are never used. Only the round-0 dated lists.
- Buyer-list-only fans (never crawled) are not rows: they have no out-edges besides the person's items, so they cannot produce candidates.
- Fan task: the person's items are removed from targets and candidates (their popularity is inflated by the buyer lists and they are never candidates for the person).
- Targets at every unit: entities first bought in the window, not already in history (discovery). Repeats are counted and reported.
- Label unit: label_id when known, else the band (the page that released it). Flagged.
- 012 port: popularity from in-sample counts (the shipped one uses current supporter totals, a leak); the social term from the person's dated follows only.

## Log
- 11:00 Rebuilt evalkit (as-of graph, admissibility, buckets with a locked guard, person origins, array bootstrap, paired, tau, shuffle control), baselines.py (popularity with window, RP3beta with self-exclusion, EASE via one eigh, own-items control), port012.py. Self-check passes (toy: no structure walk 0.12 vs pop 0.14; planted walk 0.35 vs pop 0.23, paired CI above 0).
- First version admitted 56k fans (buyer-list-only). Fixed: rows are crawled fans only; list-only fans have no out-edges.
- **The person buys in carts.** 1,688 purchases on 121 days; since 2025 eleven carts (23, 34, 43, 18, 20, 1, 2, 83, 44, 34 pre-ship; 43 on 2026-10-08 post-ship). A fixed 90-day window from 2025-10-01 ended at 2025-12-30 00:00 and missed the 83-item cart that day by hours. Deviation from the prereg: windows run to the next quarterly origin (90-92 days). The effective sample size of the person's holdout is the number of carts (about 10), not the number of items.
- Exploration snapshot 15:08 (before pages100): at the person's origins before 2026 the as-of universe holds 0-5 of 13-95 track targets. At 2026-07-01, 21/78 (track), 27/64 (album). The 20-item pages hold almost nothing before 2026.
- 11:46 Snapshot `data/snapshots/crawl-20261017T154616.db` after round0-buyers and round0-pages100 drained (1,911 collectors answers, 1,040 collection pages). World: 276k dated list memberships, 99k p100 edges (1,000 fans), 80k p20 edges. Meta coverage on all keys: album fold 48%, label_id 17%, genre 53% (from 2% / 1% / 1%).
- EASE: numpy eigh is slow in the image (13 s at n=2,000; aarch64 OpenBLAS); torch eigh 3x faster. Cores are 12.6k-19k entities but only ~5k fans, so EASE decomposes X X' (Woodbury) instead: exact (scratch/ease_check.py compares it with Steck's closed form on random data, both branches).
- First full run died silently at 559 s (container gone, no traceback; probably the Docker VM's OOM with r0-replay's container alongside). run.py is now resumable per part.
- First fan-task look, track unit: every ranker at 0.2-0.3% recall@20, ceiling 25%; shuffled RP3 0.01% (structure exists, but popularity matches it). Album: pop@120d 0.91%, EASE 0.94%, RP3 0.92%.
- 012 port: ranker reach 4% against RP3's 26% on the album fan task. Its candidate pool keeps the top 1,000 by the prior sum (all features but pop); nbGenre is log1p(1e3 x walk mass on the genre), the same for nearly every entity since one genre covers most items, so the cut is close to arbitrary. port_check.py: the port's walk equals RP3beta(1, 0) exactly; on the toy world training raises the walk weight and beats popularity.
- recall@20 cannot rank configurations on the person: 300 pre-ship targets, 0-2 hits per config, tau dominated by ties. Added AUC over in-universe targets (the ordering quality, separate from reach; unscored candidates tie at the middle). It uses every in-universe target, not only the top 20. Rerun with it.
- Added `strict` admissibility: the crawl selected fans by overlap with the whole collection, future purchases included. Strict keeps fans whose overlap as of t reaches the crawl's threshold (the 5,000th fan's shared count). A sensitivity, not the default: it removes the future-selected fans but cannot add the fans a crawl at t would have taken.
- 12:40 port_pool.py (40 album validation fans): the sources offer a pool of ~20k albums holding 18.9% of the targets; the cut to the top 1,000 by the prior keeps 3.6%. nbGenre carries 74% of the prior's variance in the pool (walk 1.2%, nbBand 1.4%). **Product finding:** with genre_id filled on 100-item pages (53% of keys now, 1.8% on the old pages), the shipped 012 cut is decided by the genre-neighbour term, not the walk. The shipped person pool is 3,000, so the effect is smaller there, but the direction is the same.
- ceiling_gain.py: upgrading 0 -> 250 -> 500 -> 1,000 fans to 100-item pages raises the person's pre-ship reach ceiling at track 8.7 -> 11.0 -> 13.1 -> 16.8% (0.8 points per 100 calls), album 18.1 -> 32.4 (1.4 / 100 calls), band 48.6 -> 65.6, label 49.8 -> 68.3. Near linear, no saturation yet at 1,000 of 5,000 fans.
- 12:30 **Loader bug, found and fixed by r0-replay in lib/evalkit.py:** a buyer list's later pages carry buyers under "results", not "thumbs"; 189 of 1,911 collectors answers, 17% of memberships, were dropped. The first full table (scratch/out_buggy_loader/tables.md) is void. Rerun on the same snapshot.
- First (void) table, for the record: fan task R@20 pop / best co-purchase: track 0.30 / 0.30, album 0.91 / 0.94, band 2.91 / 4.42, label 3.85 / 5.22. Person: every paired interval includes zero.
- 13:45 Final grid (out/, tables.md) on crawl-20261017T154616 with the fixed loader. Numbers moved by less than 0.2 points from the void table. Main answer: co-purchase beats popularity at band (+1.65 R@20 [0.93, 2.44]) and label (+1.52 [0.58, 2.52]), not at track (-0.02 [-0.26, 0.23]) or album (+0.01 [-0.32, 0.36]). Structure exists at every unit (RP3 minus shuffled RP3 above zero everywhere) but at track and album it only matches popularity.
- Strict admissibility (out_strict, tables_strict.md; band person part OOM-killed, exit 137, while the main grid ran alongside): track/album unchanged within 0.1 points; person album ceiling 29.9% vs 32.4%. The future-selection leak is small.
- The two silent deaths (exit 137) were the Docker VM's OOM with three Python containers at once. Run one grid at a time.
- H6 (band order, then album popularity): killed, R@20 0.03% vs 0.91%; the order hands the top 20 to one band's catalogue. H6b (round robin, one album per band): killed, -0.28 [-0.70, 0.08] vs popularity, AUC -11 points. The band-level win does not carry to albums by re-ordering alone.
- AUC tells a different story from recall@20: the own-items control (history's bands and labels, all-time popularity as tie-break) has the best album AUC (77.5) and long-window popularity the best track AUC (70.0), while 30-120-day popularity wins recall@20. The head is recency; the tail is affinity.
- Transfer (Kendall tau of all configurations, fan validation vs person pre-ship, AUC): band 0.61 [0.30, 0.77], label 0.64 [0.40, 0.74]; track 0.14 [-0.22, 0.65], album 0.15 [-0.27, 0.68]. recall@20 taus are tie-dominated and not interpretable at track and album.
- The person's targets: 33% of pre-ship purchases are from bands already owned, 37% from labels already owned; the discovery target excludes them by construction.

## Revision after critique 1 (2026-10-17 afternoon)

User instruction relayed: launch the research only where it does not depend on the current data collection step. Everything below runs on the pinned snapshot crawl-20261017T154616; 0 calls enqueued.

- 14:00 lib/evalkit.py: `_boot` resamples a fan whole when it has several cases (pooled cutoffs). Single-cutoff numbers are unchanged (the old path is taken when every fan has one case). Self-check extended: duplicating every case must not narrow the interval. Self-check ok.
- review.py on the stored rows (tests 1, 2, 3, 8). Findings:
  - Label: 23.8% of the label fan task's targets are real labels; the rest is the band fallback. The critic is right: label as run is mostly band again. Restricted to real-label targets (145 fans, 790 targets) co-purchase still beats popularity tuned per metric on R@100 and AUC at both cutoffs, R@20 only pooled and at T2 (T1 +1.65 [-0.10, 3.92]).
  - Band against popularity tuned per metric: R@20 and R@100 hold at T1, T2, pooled and strict T1 (RP3). AUC does not: RP3 +1.20 [-0.07, 2.35] at T1, EASE loses AUC (-2.63 pooled). The AUC margin of the first report is withdrawn.
  - Band at T2 with popularity picked in hindsight on T2 and co-purchase frozen from T1: R@20 +0.92 [-0.06, 1.87], R@100 +1.29 [-0.51, 3.03]. Includes zero: that is the critic's "toward refuted" clause on R@100.
  - Transfer over RP3+EASE configs only: band R@100 0.71 [0.12, 0.77], AUC 0.55 [0.17, 0.85], R@20 0.40 [-0.42, 0.59]. Person signs against metric-tuned popularity at band: all negative, every interval includes zero.
- 14:10 prereg addendum 3 (H7 release step, H8 own-newest control, H9 strict reward replay; old kill criteria copied verbatim; a new D1 kill). Not committed (the person decides commits); sha256 226d78b6... posted to the dashboard as the timestamp.
- Strict grids for band person, label fan and person (out_strict), and band, label fan at T2 (out_strict_T2) started 14:00, one container at a time.
- 14:20 Strict grids done (out_strict band person, label fan and person; out_strict_T2 band and label fan). review.md regenerated with every column. Band RP3(0.75, 0) beats metric-tuned popularity on R@20, R@100 and AUC at both cutoffs under strict; EASE(300) loses AUC everywhere and R@100 at T2 includes zero. Label as run: strict holds on R@20, not AUC.
- H7 (release step, LR on 8 features, trained at T-90d on train fans): T1 +0.17 [-0.06, 0.43], T2 -0.05 [-0.49, 0.30] against pop|w=120. Killed. Band RP3 carries the largest weight, but the model ties popularity. Direction 1 dropped as a release recommender (addendum 3 criterion).
- H8 (own-newest control, album): worse than popularity on the person (R@100 -1.66 [-4.55, 1.26]) and on fans. 34.3% of the person's pre-ship album targets are from owned bands, and no ranker in the graph universe finds them better than new-band targets (pop 2.7% vs 3.3% R@100). The in-graph universe is the limit; band discographies are not in it. Prediction failed.
- 14:31 addendum 4 (H10). H10 at T3 = 2026-01-01: real labels pass (R@20 +3.18 [0.64, 6.39], R@100 +7.75 [4.73, 11.07], AUC +3.73 [1.22, 6.43], 87 cases); band killed (R@20 +0.37 [-1.12, 1.97], R@100 -0.70 [-2.60, 1.09]). The band result is not stable across cutoffs.
- labels_ctl.md: on real-label targets RP3(0.5, 0) beats the 012 port's label ranker by 3.6-7.6 R@20 points at every cutoff (person AUC +7.55 [1.01, 13.96]); against ctl|own only AUC is robust.
- The person's 53 real-label targets come from 14 purchase days (19 of them in the 2025-04 window).
- replay2 first run was slow: unit_of() rebuilds a dict per call and I called it per key. Fixed by building it once. Non-strict random reproduces ceiling_gain.md exactly (album 18.1 / 23.5 / 26.8 / 32.4), so the replay is the same machine.
- H9: strict random album slope 1.31 points per 100 calls (non-strict 1.43), band 1.67. Reward orders at 250 fans: `core` lifts band 52.9 -> 61.2 (random range 49.9-55.6) and the album 2-core 2,458 -> 2,929; album ceiling 21.3 -> 22.9, within random's range. `recent` is worse than random. `shared` is best at 500 only.
- 14:35 addendum 5 (L1, L2, C1 for the next snapshot). Then L2 run now as a 0-call PoC: ranking only real-label entities, RP3 still wins R@20 at T1-T3 (+2.05, +3.48, +3.29, all above zero) but R@100 at T3 (+2.97 [-0.61, 6.64]) and AUC at T3 (+0.18 [-2.43, 2.72]) include zero, and every person point estimate is negative. By L2's own rule the labels direction is dead as a Labels mode: most of L1's margin came from the mixed universe (popularity spends its top ranks on band-fallback entities). Not carried.
- Net after review: no ranking direction survives. The testbed and the crawl direction remain.
