# Notes: r3-age-route (cold start and catalog, separately)

Pin `ml/data/snapshots/crawl-20261018T183556.db` (65,594 responses). Requester for probes: `r3-age-route`.

## Reading (2026-10-18)

- BRIEF (all), r2 SYNTHESIS and LEAD-REVIEW (binding), `lib/evalkit.py`, `lib/baselines.py`, `lib/bpdata.py`,
  `lib/port012.py` header, `r2/synthesis/rescore.py` + `analyse.py`, `r2/pop-ship/pops.py`, `r2/pop-ship/r2b/carts.py`,
  `r2/beyond-feed/fan.py` (own-new / own-new-mix), `r2/beyond-feed/critic2/agebins.{py,txt}`.
- Facts carried in:
  - TC age split (synthesis 2, old pin): new targets (first seen in G within 60 d before T) pop2 163, pop60m 145, rp3 57,
    ease1000 59 hits@100 of 1,593; catalog rp3 330, ease1000 328, pop60m 188 of 6,049.
  - beyond-feed critic 2, by *crawled release date* (which may only stratify, never route): 14-60 d rp3 - pop60
    -11.21 [-14.85, -7.66] uniform; >60 d +3.62 [+2.37, +4.98]. own-new-mix - rp3 +15.64 on 14-60 d.
  - The router must use a date every candidate has as of T: first sale (first dated edge) in G.
- following_bands exists for 111 fans only (the person and r1-crawl's 100): "followed" cannot be tested on holdout fans
  without a probe.

## Papers and why they matter here

- Wang et al., "Fresh Content Needs More Attention: Multi-funnel Fresh Content Recommendation", KDD 2023 (arXiv
  2306.01720, YouTube). A dedicated fresh-content funnel beside the main system, because the main system under-serves
  items without interactions. It is the "separate model, separate slots" shape (a), at a scale where a slot quota is
  bought, not learned. Here: a cold list for releases first seen in G within B days.
- Covington, Adams, Sargin, "Deep Neural Networks for YouTube Recommendations", RecSys 2016. The opposite shape: one
  model with "example age" as a feature, set to zero at serving, so the model can learn the freshness bump. Our (b),
  a single model with age in it.
- Volkovs, Yu, Poutanen, "DropoutNet", NeurIPS 2017; Zhu et al., "Heater: Recommendation for New Users and New Items via
  Randomized Training and Mixture-of-Experts Transformation", SIGIR 2020. One model for cold and warm items by dropping
  preference input in training, or a mixture of experts gated per item. Both report that warm-only models fail cold items
  and that joint training costs warm accuracy a little: the trade-off the person names.
- Ji, Sun, Zhang, Li, "A Re-visit of the Popularity Baseline", SIGIR 2020: popularity counted at the time of interaction
  (a short window ending at T) is a strong baseline; our pop windows are this.
- arXiv 2603.29845 (2026): a warm vs item cold-start trade-off again (textual ids help cold, cost warm).
What none of them have: no content features, no item cold start in the "zero interactions" sense. Our "young" items have
1 to a few in-graph buyers, so the cold signal here is band/label level graph structure and recency counts, not content.

## Log
- 18:44 prereg hashed; enqueued 300 following_bands (100 train, 200 val uniform fans, priority 5): probe_jobs.json
- 15:00 world.py: evalkit World from the pin via SQLite json1 (load_world needs too much memory); parity with load_world
  on 1,500- and 6,000-answer prefixes: edges identical (lists filtered to the person's items, as as_of uses no other),
  meta identical up to keys only on other lists. Full pin: 4,146,424 edges (3.74 M p100), 38,969 paged fans.
- G at now (non-strict, the harness's RH graph): 34,499 fans x 501,078 albums, 3.24 M edges; deg>=20: 29,872. Strict:
  8,737 fans. TC graphs 6,690 (2025-11) to 8,166 (2026-09) fans. EASE dual on 34,499 fans does not fit or finish:
  RH uses a primal EASE on the top 30,000 albums by degree (one eigh, every lambda). TC keeps r2's dual deg-2 form.
- H0 on the stored r2 synthesis rows (OLD pin 041843, 384 uniform val fans), out/h0_oldpin.md, by first-sale age:
  - RH: popularity loses in every bin, the young bins (<= 30 d) hold 75 targets of 4,541 in G.
  - TC: pop60m - ease1000 by bin: (0,14] +0.4 [-2.8, +4.7] (3:2 hits of 226!), (14,30] +3.1 [-1.6, +10.0],
    (30,60] +6.5 [+1.2, +14.7], (60,90] +2.4, (90,365] -2.3, >365 -2.6 [-4.4, -1.2]. pop2 - rp3 (14,30] +7.2 [+1.3, +15.6].
  - TC: 2,487 of 5,623 targets (44%) are not in G at all: items with no in-graph sale before T. Nothing that ranks G can
    reach them. That is the true cold start and is bigger than the young slice.
  - Levels in the first 14 days are near zero for every ranker (<= 4 hits of 226).
- probe: 300 following_bands answers (all ok), 22,204 follows; 166 of 300 truncated at the newest 100 (more_available).
  As of T, older follows beyond the newest 100 are missing: followed under-recalls, worst for heavy followers.
- Machine load average ~190 (other agents' containers): the first harness test ran 10 s per case. Profiling.
- 15:40 Speed: OMP/BLAS threads to 4 per container made TC 5x faster (the VM is oversubscribed). TC split over two
  containers; TC EASE keeps r2's two lambdas (1000, 3000), RH the four (300 to 10,000).
- RH full (EASE primal top 30k) needs the heavy slot; 4 jobs queue on it (dataset, fix-012, density, mine). Elasticity
  runs (RH, val cases only, 25% and 50% of the non-case fans) go without EASE in 3 GB: the catalog side of H6 is the RP3
  family, a deviation from the prereg (EASE at full density only). Their 100% point is the full RH run, whose graph also
  lacks the train fans' hidden edges (about 2% of edges): a small mismatch, said in the report.
- coldmix caveat: run.py adds each case's young targets to its pool, so a pool always holds its targets; a target no
  ranker put in its top 200 can still only rank high under a non-monotone model. Pool levels are above true levels for
  every ranker alike.
- 16:45 tc_b (2026-09) and the first RH/RHC were OOM-killed at output assembly / the sparse Gram; pools now flushed to part files, Gram built dense in column blocks; TC cutoffs 2026-01/05/07/09 relaunched
- 17:15 RH/RHC (EASE top 30k) OOM-killed again: the VM (24 GB) holds ~10 agents' 3 GB containers plus a 16 GB heavy slot, so the biggest process dies. RH/RHC now val cases only (selection is on TC train anyway; the 25/50/100% runs then share one design) and EASE on the top 15,000 albums.
- 17:30 TC done (6 cutoffs; uniform train 8,487 carts, val 2,651). out/tables_tc.md, reach.md, k4.md.
  - H0 (new pin): pop beats the graph 14-60 d (pop30d - rp3 (14,30] +10.4 [+6.1, +15.1]; pop60m - ease1000 (30,60]
    +6.0 [+1.5, +12.2]); the graph wins over 90 d (-3.2 both bins). (0,14]: only 012 (+4.0 [+1.2, +7.2] over ease) and
    pop30d (+3.8) lift it. K0 does not fire.
  - Selection on train: the cold model is ownband at every B; catalog rp3 (b 0); the route (B 60, ownband, rp3, q 50).
  - H1 val: ownband - best parent on young_14 +7.75 [+3.22, +12.91], young_30 +5.90 [-0.12, +13.15], young_60 (B*)
    +2.41 [-2.58, +8.24] (R@20 +4.05 [+0.06, +9.05]). K1 fires at B* = 60 at R@100.
  - H2: slice-tuned = all-tuned in every family (K2 fires): no hyperparameter gain from separating.
  - H3: route - rp3 +1.04 [+0.29, +1.86] TC. C1 (no age split, q 50): route - C1 +0.43 [-0.22, +1.08].
  - H4: a fixed 20 + 80 split - q* 50: -0.06 [-0.51, +0.37]. Dropping young items (q 0): -1.30.
  - H7: followed - ownband +1.89 [-9.50, +14.00] (B 14): K7 fires, and it is underpowered (width 23.5 > 20).
  - Feed confound: only 4 of 197 probe fans follow < 10 bands, so "fans not fed by follows" cannot be isolated that way.
    Of ownband's young_60 top-100 hits on probe fans, 39% are by a followed band.
  - Reach: 44.3% of val targets are not in G at T. Of those with a crawled release date, 54% are released after T (the
    30 d window's new releases). 19.4% are by an owned band, 22.3% by an owned band or label; on probe fans 33.4% by an
    owned or followed band or label. A discography of owned and followed bands lifts the ceiling by up to ~10-15 points.
  - K4 passes: 90% of dated young_60 targets were released within 60 d of T (median 15 d). young = new release here.
- coldmix leak found and fixed: the first coldmix run gave +40 points; the pool always held its targets, and a row in no
  ranker's top 200 was a target by construction. With rows restricted to some ranker's top 200 (targets kept 1,832 of
  3,554 in the smoke run), coldmix - ownband young_60 +9.35 [+4.70, +13.30], young_90 +9.95 [+5.56, +13.30],
  young_14 +1.76 [-1.78, +5.40] (vs coband). Pool levels of single rankers equal run.py's exact levels (ownband 20.15).
- coldmix route (B 60, q 50 as chosen for ownband on train): R@100 4.09 vs rp3 2.12: +1.97 [+1.01, +2.93]; vs the
  ownband route +0.93 [+0.41, +1.48]. q 20: +1.54 [+0.86, +2.30].
- 17:40 RH (val only, EASE top 15k) running in the heavy slot at 1.8 s a case.
- 19:00 RHC with EASE OOM-killed (137) again; rerun without EASE (heavy slot, lower peak). H6 ran 1 seed per level, not 3 (time).
- 19:55 RH (val, EASE top 15k): parents RP3* 11.53, 012 11.19, rp3 10.04, ease1000 6.69. TC-chosen route (q 50) -3.15
  [-3.66, -2.67] vs RP3* (K3 fires). C1 (ownband 50 + rp3 50) +1.50 [+0.89, +2.12]; ownband alone +0.91 [+0.03, +1.81].
  Cold slice: ownband young_60 +11.42 [+5.21, +17.83]; coldmix (TC-fitted) +13.30 [+8.13, +18.42].
  RH follows leak (as of today): followed - ownband +22.5 under RH is not evidence.
- RHC (val, no EASE): ownband's RH lead was cart siblings (ownband - RP3* -0.50 [-1.20, +0.20]); route q 50 -1.64;
  coldmix young_60 vs best parent +7.39 [+2.25, +12.51]; coldmix route q 5 -0.19, q 50 -1.43 vs RP3*.
- coldmix without owned band/label features: young_60 +10.02 [+5.28, +15.03] vs best parent (TC); without any band or
  label feature +7.26 [+3.40, +11.24]: the gain is not only the feed's own signal.
- Elasticity (RH, 1 seed): catalog rp3 - pop60m +0.38 [+0.08, +0.72] per 10k fans; cold flat; route -0.40.
- tau RH vs TC (10 lists) +0.38 [-0.13, +0.51].
- report.md: the harness refuses report files from subagents; the report is the structured output.

## After critique 1 (2026-10-18, evening)
- Read critique-1.md and critic1/ (coldmix_time, tieleak). Agreed on every major issue before rerunning; the fixes:
  forward-only coldmix for TC, the product comparisons, a real no-band ablation, the EASE family in the best parent.
- prereg.md: appended Addendum 2 (dated, hashed in prereg.sha256 before the reruns): records H1 failed and coldmix as
  post hoc; new kills K-P1 (the New tab as extra exposure vs the graph list's ranks 100-119), K-P2 (coldmix vs ownband
  at R@20, TC forward and RH-fitted), K-P3 (the tab taking slots), K-P4 (no-band ablation). H6 withdrawn as support.
- Addendum 1's "before RH existed" was wrong: rh_f0.25/0.5 had been written (16:09, 16:30) before its hash. C1 used
  only TC to choose q; said so in the report.
- run.py: argv 6 "train" runs RH on uniform train-bucket fans (pool out/rh_train_pool.*), for an RH-fitted coldmix.
  Launched with LIM 1500, noease, in a 3 GB container (the heavy slot was held by fix-012's dense EASE).
  Its graph hides the train fans' held-out edges but keeps the val fans' (the val run hid only the val fans').
- rereview.py (TC, forward fit, cutoffs 2-6, 2,317 val cases, 715 with a young_60 target):
  - in-slice R@100: coldmix - ease3000 +6.83 [+2.62, +11.01]; - ownband +6.97 [-0.20, +11.44].
  - in-slice R@20 (the tab's size): coldmix - ownband +0.66 [-3.19, +3.74] -> K-P2 fires under TC.
  - no-band coldmix (no 012, coband, colabel, ownband, ownlabel) - ease3000 -0.05 [-3.06, +3.35] -> K-P4 fires.
  - 87% of young_60 targets are by a band the fan does not own; on them coldmix - ease3000 -1.60 [-5.08, +1.90],
    ownband -11.36. The whole cold-slice gain is on the 13% by owned bands.
  - the first attach() failed: the pool stores age as float32; matched on float32 age now.
- rereview TC, all targets (in G or not), forward fit: the New tab as extra exposure (its top 20 young_60 outside the
  parent's top 100) minus the parent's ranks 100-119: coldmix +1.09 [+0.46, +1.79] vs RP3*, ownband +1.15 [+0.57,
  +1.84]; vs rp3 (best on all targets) +1.12 / +1.18. RP3* 100-119 hits 0.21 points, the tab 1.30-1.37. K-P3 (20 + 80
  catalog vs the top 100): coldmix +0.92 [+0.30, +1.60] vs RP3*. Under TC the tab pays whichever way it is served.
- rereview RHC (TC-train fit): in-slice R@100 coldmix - RP3* +6.07 [+1.93, +10.60], - ownband +3.62 [-0.46, +7.84];
  R@20 - ownband +1.72 [-1.36, +4.82]; no-band coldmix - RP3* -3.12. On not-owned-band targets (67%) coldmix - rp3
  -4.71. K-P1: the tab's extra hits 0.25 vs RP3* 100-119 0.565: -0.32 [-0.49, -0.15]; K-P3 -0.37 [-0.54, -0.21].
- H6 against RP3* (1 seed, descriptive): ownband - RP3* on young_60 +15.14 / +13.41 / +11.42 at 9.5k / 17.8k / 34.5k
  fans, slope -1.44 [-3.99, +0.99] per 10k fans: the graph closes on young items with density, if anything. The
  "cold flat, graph rises" reading against pop60m is withdrawn (out/elastic_RP3s.md).
- RH train run done (1,500 uniform train cases, no EASE, 3 GB, 1,579 s): 270 cases with a young_60 positive.
- rereview RH: in-slice R@100 coldmix (TC fit) - RP3* +13.20, - ownband +2.42 [-1.57, +6.47]; RH-fitted coldmix -
  ownband +8.55 [+4.76, +12.67], R@20 +6.46 [+1.94, +11.19] (an RH fit can learn RH's cart-sibling structure: RHC
  showed ownband's RH lead was cart siblings). no-band (RH fit) - RP3* -0.33. Not-owned-band targets (55%): every
  variant at or below RP3*. K-P1: ownband tab 0.368 vs RP3* 100-119 0.593: -0.22 [-0.39, -0.04]; RH-fit coldmix
  -0.22 [-0.37, -0.07]. K-P3: -0.54 to -0.64.
- Verdict on the kills (val): K-P1 fires (RH and RHC below zero, TC above), K-P2 fires (TC R@20 includes zero), K-P3
  fires (RH), K-P4 fires (no-band = best parent). K-D1a, as written, does not fire (TC fwd +6.83 [+2.62, +11.01]) and
  decides nothing. The learned separate list is dropped. The locked bucket stays closed: nothing left to confirm.
- young_60 share of all targets (in G or not): TC 12.1% (1,324 / 10,921), RH 3.0% (449 / 15,168), RHC 3.6%.
- report.md: refused again by the harness (subagents may not write report files); the revised report, with its "Changes after review" section, is the structured output.
