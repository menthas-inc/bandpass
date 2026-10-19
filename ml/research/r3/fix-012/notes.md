# r3-fix-012 notes

Direction: measurement only. Fix the port's training bug, prove parity with `src/recommend/learned.ts` (012.2, commit
9baee32, which already trains on the cut only), then fixed 012 vs EASE (lambda 1000) vs RP3 (b tuned per protocol) on
train-bucket uniform fans, then val, under RH, RHC and TC. Ablate 012's features; split its advantage by history length
and graph density.

## Reading

BRIEF.md (all), r2/SYNTHESIS.md, r2/LEAD-REVIEW.md (binding), lib/{port012,evalkit,baselines,bpdata}.py,
r2/synthesis/{rescore,analyse}.py and tables.md, r2/pop-ship/{critique-2.md, parity/*, r2b/carts.py, pops.py,
critic2/nofill_cmp.py}, src/recommend/learned.ts and the 9baee32 diff.

## Papers and why they matter here

- **Hron, Krauth, Jordan, Kilbertus 2021, "On component interactions in two-stage recommender systems"** (NeurIPS).
  A ranker and its nominators cannot be judged apart. 012 is a two-stage system: a prior cut of 400 (training) / 1,000
  (scoring) / 3,000 (serving) rows, then a softmax over 9 features. The bug was a two-stage training/serving skew: the
  appended missed targets exist only in training, so the ranker learned a feature distribution the serving pool never
  shows. Fixing it makes training match the serving pool; it does not fix the cut's reach (targets outside the cut
  are still misses).
- **Ma et al. 2020, "Off-policy learning in two-stage recommender systems"** (WWW). Training one stage while ignoring the
  other's selection is biased; they weight by the other stage's probabilities. Same lesson in the opposite direction.
- **Steck 2019, EASE^R**; **Christoffel et al. 2015 / Paudel et al. 2017, RP3beta**; **Dacrema et al. 2019**: tuned
  item-neighbourhood baselines are hard to beat. The fixed 012 is a hand-featured LTR on top of a P3 walk (alpha 1,
  beta 0) plus band/label/genre affinity, so the natural question is what the side features add to the walk.
- **Meng, McCreadie, Macdonald, Ounis 2020, "Exploring data splitting strategies"** (RecSys): the split strategy alone
  reorders models (rank correlations 0.52 to 0.76). The RH/TC disagreement of Synthesis 2 is this effect, measured.
- **Anelli et al. 2023** (via r3-embed's notes): GNNs rarely beat tuned RP3/EASE; degree structure decides.

## Log

### Parity (0 calls), done first

- Copied r2 pop-ship's parity harness into `parity/`. `build.mjs` now patches the 5-argument `rowsFor` of 012.2.
- **The old fixture could not see the bug.** With 220 albums every pool fits inside the 400-row cut, so no target is
  ever missed and buggy and fixed training coincide: the unfixed port passed parity against the fixed TS. A parity test
  that never failed is not evidence.
- Added `fixture-big` (`check.py make big`): 1,500 albums in 250 bands, 220 fans, and 60 orphan albums (one holder, a band
  of their own) as fans' newest items, so they are targets no walk or band reaches. 174 album training cases, 229
  targets outside the cut, 3 cases with no target in the cut (`parity/nopos.py`).
- **Red:** the unfixed port failed on fixture-big: 140 pools differ (py-only rows = the appended targets), w differs by
  0.58, serving order entirely different (orphans ranked first).
- Fixes in `lib/port012.py`:
  1. `fill=False` by default: training rows come from the cut only. `fill=True` reproduces the old bug.
  2. `fit`: mu, sd and the case-weight total (omega) run over every case, including cases with no target in the cut,
     as learned.ts `train()` does; only the softmax skips them. Under the bug no such case existed, so this never showed.
     Before the fix the port renormalised weights over cases with a positive, which changes the data-vs-L2 balance.
  3. The prior used to cut the pool was `R.sum(1) - R[:, 1]`: subtracting pop rounded differently from learned.ts's
     left-to-right sum without pop and broke exact ties at the cut (fan 204: a1011 vs a1009, same band and label).
     Now summed left to right.
- **Green:** both fixtures pass at the r2 tolerances (pools and features 1e-9, mu/sd/w 1e-6, serving order and scores).
- Consequence for shared code: `r2/synthesis/rescore.py` builds its "012s" with the default Port012, so from now on its
  "012s" is the fixed model and equals "012s-nofill" except for (2) and (3). To reproduce Synthesis 2's buggy column pass
  `fill=True`.

### Data and runs (after the prereg, sha 69641fe2, 18:47 UTC)

- World: r3-embed's `load_world` pickle of the pin (lib unchanged), copied to `out/W.pkl` (md5 165bed24...). 8.44 M edges
  (4.69 M list, 3.74 M p100), 38,969 fans with an exact page; 34,499 admissible at NOW (on a list of the person's items).
  So the "full graph" density arm of D4 adds only 12% more fans: a weak contrast, said so in advance of its result.
- Populations with a page: uniform train 3,028, val 949 (locked 1,022 untouched); R0 val 215; ooe val 96. 6,471 design
  fans are kept out of 012's training.
- RH: 4,187 cases, 68,986 targets, 83,494 edges dropped. Graph 34,495 fans x 489,043 albums.
- EASE at 34.5k fans needs a 4.8 GB Gram matrix: `easec.py` does the dual by a Cholesky inverse (checked against lib's
  EASE: max |d| 1.2e-7, top-100 identical) and runs alone in the heavy slot (`heavy_ease.sh`; `bin/py` does not
  forward env vars, so the first heavy launch would have run the wrong pass: killed before it started).
- Everything else runs in 3 GB containers (peak 2.7 GB).
- Smoke (120 RH cases, mixed buckets, not a result): 012f 13.2, rp3 b 0.25 14.7, 012bug 3.4, pop60m 0.6 R@100; the
  untrained prior weights score like the trained ones. Refit on the new pin: fixed walk +0.94, ownBand +0.75, nbBand
  -0.92; buggy walk -0.11, nbBand -1.67, nbLabel -1.75 (the export's served pattern).
- The first RH and RHC runs died silently at 1,050 and 1,550 cases (no traceback: the 3 GB limit). `score_all` kept
  every case's candidate rows in the shared `pools` cache; now cleared per 50-case chunk. Rerun from scratch, same seeds.
- Interim TC levels (no EASE yet, not a result): 012f ranks only 10 to 11% of TC targets at all (its 1,000-row cut),
  RP3 26%, pop60m 30%; the graph universe holds 45%.
- The RH/RHC/full EASE passes died silently three times at the Cholesky stage. `lapack.spotrf` worked in place, but the
  Fortran-ordered inverse was then fed to `sparse @ M`, which makes a C-contiguous 4.8 GB copy per call; with the
  docker VM near its 24 GB, the heavy container was the OOM victim. M is symmetric, so `M.T` is the same matrix,
  C-contiguous, no copy; asserts now check that nothing copies. The 3 GB runs also died until `score.py` dropped the
  unfiltered world after the holdout (one copy of the 8.4 M edges, not two) and the fitted training rows of the
  ablation variants (40 MB each).
- TC (all six cutoffs) finished first: 012f trails RP3 (b 0.1) by -0.34 R@100 on train uniform, fan interval
  [-0.59, -0.12], two-way [-0.80, +0.12]; 012f ranks only ~10% of TC targets at all against EASE's 35%.

### First results (RH, RHC, TC done without EASE; `out/tables.md`)

- D2: val picks b 0.25 (RH), 0.2 (RHC), 0.1 (TC). Train uniform, RP3 b 0.25 minus b 0.1: RH +0.38 [+0.21, +0.55],
  RHC +0.10 [-0.05, +0.23], TC -0.28 two-way [-0.48, -0.13]. The prereg's first branch: the penalty is
  protocol-dependent.
- D1 against RP3 alone: RH tie at R@100 (+0.04 [-0.32, +0.42]), 012f ahead at R@20 (+0.38) and nDCG@20 (+0.78);
  RHC 012f below (-1.79 [-2.12, -1.47]; val -1.51); TC fan interval below (-0.34 [-0.59, -0.12]), two-way includes 0.
  So far "012f below" on the prereg's rule (RHC), kill not fired (it needs RH, or RHC and TC both).
- D3: ownBand and walk carry 012f. **Removing ownLabel helps** (+0.84 RH, +0.64 RHC, train uniform) and removing
  nbBand helps under RHC (+0.84). The untrained prior is as good as the trained weights under RH and better under
  RHC (+0.68): training on "each fan's newest fifth" fits a timing task, not the random-holdout one.
- 012f ranks only 15 to 22% of RH/RHC targets at all (its 1,000-row cut), RP3 62 to 65%.
- D4 against my prediction: 012f's RH margin grows with history length (T1 -0.83, T3 +1.23, contrast +2.06
  [+1.13, +2.91]), but the terciles span only 63 to 77+ albums (pages are 100 items, 20% hidden).
- The dense EASE died a fourth time in the heavy slot, after the Cholesky (RSS 4.2 GB): the docker VM had 1.5 GB
  available (24 GB total, a dozen 3 GB research containers), and the OOM killer takes the largest process. The heavy
  lock serialises heavy jobs but does not reserve memory. `easep.py` keeps the Gram matrix packed (lower triangle,
  1.72 GB at 30,382 fans; spptrf / spptri in place; rows of M gathered on the fly), checked against easec.py
  (max |d| 1.6e-7), and runs in a 3 GB container. EASE now builds its graph from a dump (`score.py` with DUMP=1:
  the same deterministic graph and cases) so the world is never loaded beside it.
- Full graph (D4, 38,970 fans, +12%): nothing moves. 012f full - adm +0.03 [-0.10, +0.17]; RP3 +0.06 [-0.06, +0.19];
  012f - RP3 b 0.25 +0.01 [-0.33, +0.36] on full vs +0.04 on admissible. Post hoc: fan subsamples at 50% and 25%
  (`score.py rhsub`), to get a real density contrast.

### Final results (`out/tables.md`; all rows in `out/`)

- RH EASE (dense, heavy slot, 33 min under load 400) landed; RHC EASE too. On this pin EASE trails RP3 b 0.25 under RH
  (-0.52 train, -1.04 val) and leads RP3 b 0.2 under RHC on train (+0.25 [-0.01, +0.52]).
- D1 final, train uniform, R@100: RH 012f - RP3 b 0.25 +0.04 [-0.32, +0.42] (tie), R@20 +0.38, nDCG +0.78;
  RHC 012f - EASE -2.04 [-2.45, -1.66] (below); TC 012f - RP3 b 0.1 -0.34 fan [-0.59, -0.12], two-way [-0.80, +0.12].
  Verdict "012f below" (RHC); the registered kill (RH below, or RHC and TC both below) does not fire.
- Shuffled-graph control: 012f keeps 5.0 of its 11.1 RH points on a degree-preserving shuffle (RP3 falls to 0.96):
  45% of 012f's RH recall is own-band, not co-purchase.
- Post hoc cut: 3,000 candidates instead of 1,000 lowers 012f's R@100 (-0.36 [-0.54, -0.19]); the cut is not its
  bottleneck, the learned order beyond the prior's top 1,000 is.
- Addendum 1 (H5) registered before touching train: BLEND = RP3 b 0.2 + 1 x own-band. Promoted on its rule: RH +3.15
  [+2.82, +3.48] over RP3 b 0.25; RHC +0.79 [+0.46, +1.11] over EASE; TC +0.19 two-way [-0.16, +0.50] over RP3 b 0.1.
- **Post hoc decomposition (the finding that matters for the product):** split targets by whether the fan already
  owns an album by the target's band. New-band targets are 69% (RH), 81% (RHC), 85% (TC) of all. On them RP3 hits
  4.36 / 3.78 / 2.32 per 100 in the top 100, 012f 2.23 / 1.96 / 0.77, BLEND 1.81 / 1.60 / 1.24. Every gain of 012f and
  of BLEND is on known-band targets; on discovery both lose to plain RP3 by 1 to 2.5 points per 100 targets, intervals
  well clear of 0. 012f's "tie" under RH is a trade: +6.7 on known bands, -2.1 on new ones.
- Density (post hoc, fan subsamples): 012f - RP3 b 0.25 is +0.39 [+0.06, +0.72] at 25% of the non-design fans, -0.01
  at 50%, +0.04 at 100%, +0.01 at +12%. RP3 gains +1.06 then +0.67 R@100 per doubling; 012f +0.65 then +0.72.

## Revision after critique 1 (2026-10-19 UTC)

- Read critique-1.md and critic1/. Accepted: the bet went beyond the registered verdict; the round-4 PoC masked only RP3;
  the mechanism is reach (012f's 1,000 cut holds 9% of in-graph new-band targets), not slot allocation; TC does not
  confirm; direction 2 contradicts H5, skips the feed confound, and uses RP3 as its bar; tuning was unequal.
- Prereg addendum 2 (sha 04b0a77a, 02:00 UTC) registers A1 to A7 before any of them ran. Critic 1's RH/RHC train masked
  numbers are marked as already seen. No earlier kill moved.
- No calls needed: r3-age-route's 300 following_bands answers (100 train, 200 val uniform fans, landed after the pin)
  cover the follow split; read from my exploration snapshot crawl-20261019T015804 into out/follows_probe.csv (ids and
  dates only). 166 of 300 are truncated at the newest 100 follows: a band absent from a truncated list is "unknown".
- Code: r4.py (A1, A2, A4, A5, A3's RP3 alpha x b grid; part=/cut= for parallel containers), ease_run.py takes lambda,
  heavy_ease_grid.sh (RH/RHC lambda 300, 3000), tc_ease_grid.py, person_diag.py (A6), a7.py (A7), r4_an.py.
  Self-checks: r4.top / r4.slots asserts; smoke (40 RH cases) reproduces the stored 012f, blend and RP3 R@100 exactly,
  and 012f's refit weights equal the first run's.
- 012rr refit weights on RP3's pool (RH): walk 0.66, pop -0.33, ownBand 0.31, nbBand -0.38: the band terms shrink when
  the pool is not built from bands.
- A7 first look (stored rows): on train uniform, RH -> TC moves RP3 b 0 up 7 places, EASE, pop60m and RP3 b 0.1 up 3,
  012f down 5. TC rewards popularity (b toward 0, pop60m) and RH rewards own-band (012f, blend). On val R0 under TC
  pop60m hits 9.7 per 100 targets first seen within 60 days of T against RP3 b 0.1's 3.7, and 7.7 vs 7.0 at 60-365 d.

### Addendum 2 results (out/tables_r4.md, tables_a7.md, tables_person.md)

- A1 (registered): RP3|m - 012f|m on in-graph new-band targets, @100: TC train two-way +1.56 [+1.02, +1.99]; TC val
  +1.29; RH val +3.30; RHC val +2.17; @20 all above 0. Kill does not fire.
- A2: 012rr|m - RP3|m (012's order over RP3's top 3,000, refit): RH -2.57, RHC -2.47, TC -2.64, all below 0; 012rr0
  the same. "Swap" stands. RP3's top 100 lies inside 012rr's pool, so this is order, not reach.
- A3: val picks RP3 a0.5 b0.25 (RH), a0.25 b0.3 (RHC), a0.25 b0.25 (TC); EASE 300 (RH), 1000 (TC). D1 and H5 unchanged
  when re-judged (H5: RH +3.00, RHC +0.79, TC +0.21 [-0.14, +0.52]). EASE 300/3000 on RHC and 3000 on RH not run: the
  heavy slot was held by r3-embed for hours; queued in heavy_ease_grid.sh.
- A4: TC train known-band hits@20: OB 16.34, NEW 19.56; OB - NEW -3.22 [-10.96, +2.86]: kill fires, direction 2
  dropped. Under RH NEW is worst (2.24) and OB beats CNT +8.02: the protocol decides the order. Follow probe: 147
  followed, 0 not followed, 72 unknown: not settled (power), own-band is followed-band exposure.
- A5: TWO - BLEND all targets RH -2.98, RHC -1.23, TC -0.10: BLEND (single list) stands per rule.
- A6: person, 16 pre-ship carts: 012s 0.26 vs RP3 2.74 R@100 (-2.48 [-4.23, -0.89]); pop60m 8.33; tau with fan RH -0.49.
- A7: TC has 6% known-band targets (RH 31%) and 47% out of graph (RH 19%); 012f's strength is known-band, pop's is young
  targets. R0 TC pop60m - RP3 b0.1 +0.38, two-way [-1.37, +2.35]: noise.
- report.md: the harness refuses report files from subagents again; the revised report is the structured output.
