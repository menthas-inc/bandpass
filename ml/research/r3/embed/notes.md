# r3-embed notes

Direction: learned embeddings (iALS, LightGCN, heterogeneous propagation, PPR) on the dense core, against EASE and RP3,
under RH primary, RHC beside, TC to confirm. 0 calls for the first test.

## Papers and why they matter here

- **Rendle, Krichene, Zhang, Koren 2022, "Revisiting the performance of iALS on item recommendation benchmarks"**
  (RecSys 2022, arXiv 2110.14037). Loss: observed (y-1)^2 + alpha0 * sum over all pairs y^2 + lambda * frequency-scaled
  L2, (|I(u)| + alpha0 |I|)^nu. Recipe: nu = 1, init std 0.1/sqrt(d), ~16 epochs, d from 128 doubling, joint grid
  alpha0 in {1 .. 0.003}, lambda* in {0.1 .. 0.0003}, smaller alpha0 for sparser data. Results: iALS ties EASE / Mult-VAE
  on ML-20M, but **EASE beats iALS on MSD** (the music dataset, sparse long tail): R@20 0.333 vs 0.309, and only with
  d = 8192. That is the prior here: music purchase data, long tail, CPU-limited d. I expect iALS to trail EASE.
- **He et al. 2020, LightGCN** (SIGIR). Mean of layer embeddings over a symmetric-normalised bipartite graph, BPR loss.
- **Anelli et al. 2023, "Challenging the myth of graph collaborative filtering"** (RecSys 2023, arXiv 2308.00404).
  Re-ran LightGCN, UltraGCN, GFCF against tuned UserkNN, ItemkNN, RP3beta, EASE. R@20: Amazon Book LightGCN 0.042 vs
  EASE 0.071 and RP3b 0.068; Yelp EASE / RP3b ahead; Gowalla tie; BookCrossing classics lead; only Allrecipes (very low
  degrees) favours graph models. So a GNN beating tuned RP3 / EASE is not the default; it depends on degree structure.
- **Dacrema et al. 2019, "Are we really making much progress?"**: tuned RP3beta and item-kNN beat most neural methods.
- **Steck 2019, EASE**: the baseline; closed form, one hyperparameter.
- **Eksombatchai et al. 2018, Pixie**: random walks with restart on a bipartite graph at Pinterest scale, degree-
  normalised visit counts; PPR is RP3's infinite-horizon sibling.

## Data facts that shape the design (checked on the pin before the prereg)

(filled in from world.py / split.py output)

## Log

- prereg.md sha256 a64b1d88078693c9560088b26cacdb1e8326efbfc510205debbc220e2ae9c0c3, written 18:45 UTC before any fit.
- World on the pin (world.py, 12 min heavy): 8.44 M edge rows (p100 3.74 M, list 4.69 M); 38,970 crawled fans, 34,499
  of them on a list of the person's items; 2.95 M list memberships of crawled fans, only 225 k of them on the person's
  items. So the ring crawl's lists are mostly *other* releases: as_of would drop 2.7 M dated purchase edges. I keep them.
- RH split (split.py): 103,687 edges dropped; G 38,970 fans x 518,912 albums, 5.20 M edges; 5,076 cases (val 1,234,
  train 3,842), 84,832 targets. Album degree >= 2: 264,765; >= 5: 120,023; >= 10: 64,048.
- k10 core of G (after hiding): 63,578 albums, 38,795 fans touch it, 4.19 M edges. **Only 54% of val targets in G are
  core albums**: a core-only model's reach ceiling is about half EASE's. This is the first structural cost of "learn on
  the core".
- Compute: 9 to 11 research containers share 10 CPUs; each gets about one core. Wall-clock times below are under that.
  The first iALS cell printed nothing for 30 min because its output went through `tail` (my mistake); rerun with a log.
- **iALS solver.** Exact block solves via torch.bmm on (L x d)'(L x d) took 57 s a call on this CPU (prof.py: 586 s for
  one half-epoch). Replaced by batched conjugate gradient, warm-started, 4 steps (Takacs et al. 2011; implicit's
  solver): 8 s a half-epoch solo. Self-check: 30-step CG equals the exact solve to 1e-3. Under contention a cell of 8
  epochs takes about 10 minutes.
- **Grid at d 128, 8 epochs (k10), val pooled R@100 at epochs 2/4/6/8:** a0 0.03 l 0.001 -> 7.17; a0 0.03 l 0.0003 ->
  7.25; a0 0.01 l 0.03 -> 5.14; a0 0.3 l 0.03 -> collapses (0.03); a0 0.3 l 0.01 -> 0.95. Strong L2 with Rendle's
  frequency scaling (lam * (deg + a0 |U|)) shrinks everything at a0 0.3: the grid's useful region is small lambda.
  I stopped the a0 0.3 / 0.1-high-lambda half and replaced it with the small-lambda corner (log_ials_ga2.txt).
- **Baselines, RH val (1,234 cases):** pop60m 0.47, rp3 b0 8.82, **rp3 b0.25 10.82**, rp3 b0.5 10.70 (R@100). Train
  bucket (3,842): 0.54 / 8.82 / 10.79 / 10.36. Up from Synthesis 2's 7.91 for RP3* on the round-2 pin (more fans and
  the ring's list edges): the graph rankers rose ~3 points with density.
- **Where RP3's hits are (corediag.py):** a third of rp3 b0.25's val hits@100 are albums outside the k10 core (738 of
  2,159); a quarter outside the k5 core. Micro R@100 on core targets 13.7, on non-core 7.2. So a k10-only model gives
  up a third of RP3's hits before it starts: the core is a reach tax, not a free densification.
- EASE: first attempt OOM-killed silently (the sparse fan x fan product is near dense, ~1e9 nnz); K now built densely in
  1,024-column blocks. Waiting for the heavy slot.
- **Containers lost (20:39 UTC):** two of my 3 GB runs were OOM-killed (exit 137): the k2 run's val scores (1,234 x
  265 k floats, copied) and CG chunks of 1 M edges. Now 200 cases and 256 k edges at a time; G.Tm dropped in learn.py.
  My heavy EASE job also vanished twice while waiting on the lock (its lockf waiter disappeared; cause unknown). Rerun as
  a managed background job.
- **Grid result (k10, d 128, 8 epochs, val R@100, best epoch = 8 everywhere):** a flat ridge 7.1 to 7.65 over
  a0 0.003 to 0.03 and lambda 0.0003 to 0.01: best a0 0.003 l 0.01 7.65, a0 0.01 l 0.01 7.61, a0 0.03 l 0.0003 7.25;
  a0 0.1 6.3; a0 0.3 collapses. k2 (265 k albums) a0 0.01 l 0.01: 7.33, i.e. the wider universe does not help iALS,
  although a third of RP3's hits are outside k10. The degree-2..9 albums are noise to a factor model and signal to a
  walk. rp3 b0.25 on the same cases: 10.82.
- LightGCN (k10, d 64, 3 layers, BPR, batch 524 k, Adam lr 0.05): 166 s an epoch under contention; val R@100 4.49
  after 5 epochs.
- **EASE OOM, third time (exit 137 in the 16 GB slot).** The Docker VM has 24 GB and the 16 GB slot plus eight 3 GB
  jobs overcommit it; the out-of-place torch Cholesky peaked at two 4.6 GB matrices. Now in-place float32 LAPACK
  (scipy cholesky overwrite_a, solve_triangular overwrite_b), peak about one matrix.
- **First val look at the iALS variants and blends (addendum 2), k10, d 128, a0 0.003, l 0.01, 8 epochs; val 1,234
  cases; delta vs rp3 b0.25, R@100 [fan bootstrap]:**
  - iALS -3.16 [-4.08, -2.36]; /pop^0.1 -2.60; /pop^0.25 -3.99; /pop^0.5 -6.01. R@20 -2.62.
  - blend RRF +0.55 [+0.17, +0.92] (but R@20 -0.57 [-0.95, -0.17]); z-blend w 0.25 +0.22 [+0.06, +0.39] with R@20
    +0.01; z 0.5 +0.28 [-0.04, +0.58].
  - Reading: alone, iALS is three points under the walk. Beside the walk it adds a little at depth 100 and nothing at 20.
- LightGCN val R@100 by epoch (lr 0.05): 5 -> 4.49, 10 -> 6.06, 15 -> 6.53.
- **Capacity is the lever (val, RH, k10, delta vs rp3 b0.25, R@100):**
  | iALS | plain | /pop^0.1 | /pop^0.25 |
  | --- | --- | --- | --- |
  | d 128, a0 0.003, l 0.01, 8 ep | -3.16 [-4.08, -2.36] | -2.60 | -3.99 |
  | d 256, a0 0.01, l 0.01, 16 ep | -2.66 [-3.55, -1.88] | **-1.74 [-2.56, -0.92]** | -1.85 |
  Each doubling of d buys about +0.5 (plain) to +0.9 (pop-adjusted) points; Rendle's MSD needed d 8192 to near EASE.
  The blends do not grow with d: RRF +0.52 [+0.18, +0.88] at d 256 vs +0.55 at d 128; z 0.25 +0.23.
- k2 universe at d 128: best a0 0.03 l 0.0003 / 0.001, 7.83 (vs 7.65 at k10). Small, so the core choice is not what
  separates iALS from the walk; capacity is.
- LightGCN (one cell, lr 0.05, l2 1e-4, d 64): val R@100 by epoch 5/10/15/20/25/30/35/40: 4.49 / 6.06 / 6.53 / 6.85 /
  7.04 / 7.17 / 7.36 / 7.31. Plateau at ~7.3, the level of iALS d 128. The second grid cell (lr 0.02) was stopped for
  CPU: under contention it is 2 hours a cell, and the first cell had plateaued 3.5 points under the walk.
- **Train-bucket confirmation (RH, d 256 iALS; analyse.py -> out/tables_rh.md).** Uniform train (2,967 fans), delta vs
  rp3 b0.25 R@100: iALS /pop^0.1 -0.58 [-1.05, -0.07] (H1 killed: upper bound below +1.0, below 0); blend RRF
  +1.26 [+1.00, +1.53] with R@20 +0.13 [-0.13, +0.40]; z 0.25 +0.57 [+0.44, +0.72], R@20 +0.27 [+0.15, +0.40].
  R0 train (599): iALS -1.64, RRF -0.12 [-0.42, +0.19], z 0.25 +0.00, and rp3 b0.5 is the best baseline there (+0.87).
  ooe train (296): iALS -13.2, RRF -2.65, z 0.25 -1.76.
- **Shuffle control passes:** iALS on the shuffled graph 0.39 / 0.40 R@100 (val / train uniform) vs pop60m 0.31 / 0.43.
- **Like-for-like (targets in the k10 core, uniform val+train):** iALS d256 /pop^0.1 20.5 vs rp3 b0.25 14.0. On the dense
  core the factor model is far ahead; it loses overall by not reaching the half of targets outside the core.
- **H3 (history elasticity) survives and replicates in each bucket (h3.py), uniform:** iALS - rp3 by core history
  3-19 / 20-49 / 50-99 / 100+: val -3.70 / +1.37 / +0.72 / +1.68; train -2.14 / +0.81 / +1.44 / +1.70. DiD pooled
  +5.55 [+3.69, +7.46]. **But not on R0** (50-99: -1.38 [-2.12, -0.69] train) **nor ooe.** A post hoc router (iALS at
  >= 20 core albums): uniform +0.69 [+0.37, +0.98] train, R0 -1.53, ooe -3.16. History is not the whole story: R0 fans
  (closest to the person) prefer a stronger popularity penalty (rp3 b0.5), ooe fans live off the core.
- **TC (tc.py, tc_analyse.py -> out/tables_tc.md), six cutoffs, strict as-of graphs of 6,690 to 8,166 fans (k10 cores of
  only 4,251 to ~20 k albums), iALS with RH's frozen settings, cart fans folded in from their history. Two-way (fan x
  cutoff) intervals, delta vs rp3 b0.25, R@100:**
  - uniform (11,138 carts, 2,554 fans): RRF +0.37 [+0.10, +0.66]; z 0.25 +0.20 [+0.11, +0.32]; iALS +0.09 [-0.26,
    +0.48]; iALS/pop0.1 -0.01; pop60m -0.54; rp3 b0.5 -1.12 [-1.41, -0.86].
  - R0 (3,266 carts): RRF +0.39 [-0.18, +0.85]; z 0.25 +0.20 [-0.03, +0.46]; iALS +0.03; pop60m +0.30 [-0.63, +1.62].
  - ooe (817 carts): all tie (ceiling 13.7%).
  - Kendall tau RH vs TC over the 7 common rankers: uniform +0.62, R0 -0.33, ooe +0.43. The blends lead TC in every
    stratum; what moves is rp3 b0.5 (best RH on R0, worst TC everywhere: the popularity-penalty disagreement again) and
    pop60m (last RH, mid TC).
  - So the blend does not collapse under the cutoff: H5's TC clause holds for both blends on uniform.
- **LightGCN train confirmation (lgcn_peek.py):** uniform train -2.47 [-2.97, -1.95] vs rp3 b0.25 (val -2.60); R0
  -2.17; ooe -15.0. H2 killed.
- **RHC (whole carts hidden; split built in 3 GB after all; iALS settings frozen from RH), val pooled, vs rp3 b0.25
  R@100:** rp3 b0.25 falls 10.82 -> 6.61 (cart siblings were a third of its RH level, as in Synthesis 2). iALS/pop0.1
  -0.03 [-0.71, +0.61] (it was -1.74 under RH): the walk's RH lead over the factor model is mostly cart siblings.
  RRF blend +0.65 [+0.30, +0.95]; z 0.25 +0.06 [-0.21, +0.29].
- **PPR grid (val, first cells):** no band/label edges, beta 0.25: 9.04 (below rp3's 10.82: 4 hops with restart 0.5
  dilute the 3-step walk); **band edge 0.1, beta 0.25: 13.29**, +2.5 over rp3. Suspect: same-band cart siblings, the
  exact feature (ownBand) that gave the fixed 012 its RH top-20 lead and vanished under RHC. RHC decides.
- EASE: the dual-Cholesky in the 16 GB slot was OOM-killed a fourth time (the VM, not the container). Switched to
  fix-012's packed EASEp (lower triangle, spptrf/spptri in place, 3 GB), imported read-only from their folder.
- **H7 (within-fan truncation, 760 uniform train fans with >= 50 core albums; trunc.py, trunc_an.py):** iALS/pop0.1 -
  rp3 at full / 40 / 20 / 10 core albums: +3.39 / +3.34 / +2.64 / +1.49; DiD (40 - 10) **+1.85 [+1.31, +2.38]**: the
  history effect is causal within fan, not only fan type. The z 0.25 blend's edge is flat in history (DiD +0.13).
  Note iALS *beats* rp3 for these fans even at 10 albums: they are core fans.
- **Solver finding:** fold-in iALS (8 CG steps from zero) beats the transductive training vector by +1.92 [+1.56,
  +2.30] on the same fans. My 4-step warm CG left the user side under-converged; every RH iALS row so far understates
  iALS. Re-running the finals with 16-step fold-in (addendum 4). TC already used fold-in (8 steps).
- d 512 (same cell, 16 ep): 8.02 val, vs d 256 8.15: no gain at this lambda (Rendle: retune lambda as d grows).
  k5 core at d 256: 8.35 vs k10 8.15 (val); k2 at d 256 died (OOM in the VM).
- PPR grid (val, R@100): band and label edges at 0.1 / 0.1, beta 0.25: **13.55** (R@20 6.63); band only 13.29; label
  only 9.64; none 9.04; beta 0.5 always worse. Selected (0.1, 0.1, 0.25); rows for every case on RH and RHC running.
- **RHC per stratum (analyse.py rhc), frozen RH settings, transductive iALS (under-converged):** uniform val iALS/pop0.1
  **+0.76 [+0.05, +1.42]**, train **+1.18 [+0.79, +1.57]** over rp3 b0.25; RRF +1.25 / +1.42 (R@20 +0.17 / +0.50); z 0.25
  +0.40 / +0.49. R0: iALS -0.95 / -1.22, RRF -0.23 / -0.26, z 0.25 +0.03 / +0.08. ooe: everything below rp3.
  History bins under RHC: +1.05 / +1.61 / +1.73 / +2.29 (DiD +2.14 [+0.37, +3.95]); iALS is ahead even at 3-19 albums.
  Like-for-like core targets: iALS 15.6 vs rp3 9.0.
  Reading: under RH the walk's lead came from cart siblings; once whole carts are hidden the factor model wins on
  random buyers. It still loses on R0 (the person's nearest fans) and ooe (off-core fans).
- **PPR (band 0.1, label 0.1, beta 0.25), frozen from val, all cases:** RH uniform val **+3.94 [+3.14, +4.75]**, train
  **+3.18 [+2.72, +3.63]** over rp3 b0.25 (R@20 +0.73 / +1.12); R0 -0.11 / -0.13; ooe -2.60 / +2.03. **RHC: uniform val
  -0.06 [-0.60, +0.54], train -0.17 [-0.53, +0.18]; R0 -4.01 / -3.32.** The whole RH gain of the band edge is same-band
  cart siblings (a hidden album bought in the same 72 h as a visible album of the same band). H4 passes RH as
  registered and dies under RHC: flagged, not proposed. This is the clearest case yet of RH rewarding a cart artefact.
- **Fold-in (addendum 4), RH val, vs rp3 b0.25 R@100:** iALS/pop0.1 uniform -0.33 [-1.28, +0.51] (transductive -1.07),
  **R0 +3.66 [+2.33, +4.82]** (transductive -0.69), ooe -8.09. RRF blend uniform **+1.70 [+1.32, +2.09]**, R0 **+2.81
  [+2.14, +3.47]**, ooe -2.81; z 0.25 +0.63 / +0.70 / -0.95. H1c on uniform val: upper bound +0.51 < +1.0, killed as
  registered; on R0 the factor model alone is now the best ranker measured.
  Why fold-in differs this much: a case fan's training row holds its page albums *and* its buyer-list memberships
  (R0 fans sit on many lists of the person's items, which are never targets); the case history is its visible page
  albums only. Fold-in scores from the same history every other ranker sees; the trained vector is also pulled toward
  the person's own (excluded) albums and was under-converged (4 warm CG steps). Fold-in is also how the person is served.
- **RHC with fold-in (16 steps), vs rp3 b0.25, R@100 [R@20]:** uniform train iALS/pop0.1 **+1.72 [+1.33, +2.14]**
  [+0.40], RRF **+1.75 [+1.51, +2.00]** [+0.67 [+0.52, +0.83]], z 0.25 +0.53; uniform val iALS +1.16 [+0.48, +1.81], RRF
  +1.57 [+1.23, +1.94]. R0 train iALS +2.28 [+1.74, +2.84], RRF +1.97 [+1.62, +2.32]; R0 val +2.57 / +1.89. ooe train
  RRF -1.69, iALS -5.05. Like-for-like core targets: iALS 16.5 vs rp3 9.0.
  So: without cart siblings, a converged factor model alone beats the walk for random buyers and the person's nearest
  fans; with them (RH) it ties on uniform. The fusion wins under RH, RHC and TC on uniform, and under RH and RHC on R0.
- The report could not be written as report.md (the harness refuses report files from subagents, as in round 2); its
  content is in the structured output.
- EASE (packed, 3 GB) was still in spptrf when the run closed; its rows will land in out/rh_ease1000.parquet if the
  container finishes. Not in any verdict.

## Revision after critique-1 (2026-10-19 UTC)

- Read critique-1.md and critic1/. Accepted all seven major issues. Prereg addendum 5 written 02:25 UTC before any new
  run (hash before: fcfedd64...; after: 6d4313eb...): EASE, extension scale, the shuffled-iALS fusion control, the served
  length (PAGE = 20 in src/recommend/wiring.ts, so R@20 / nDCG@20 are the served metrics), an ooe router, GF-CF, 012, and
  a stricter locked kill (RHC lower bound >= +0.5, TC point > 0, ooe lower bound > -1.0, R0 as before). LightGCN's
  registered grid and a retuned d 512 are declared not rerun; H2 restated from "killed" to "untested in its grid".
- On the minor point about timestamps: addendum 4's "2026-10-19 00:10 UTC" was typed, not stamped, and the file's mtime
  (23:43 UTC on the 18th) contradicts it; I cannot reconstruct which is right. The order against the result logs is what
  the critic checked and found consistent. Addendum 5 takes its time from `date -u` and records the hash before it.
- Code in rev/: pages.py (page edges at album unit, 3,454,899 for 38,969 fans), rev.py (fuse grid, shuf, scale N),
  ease_rev.py (fix-012's dense EASEc imported read-only, heavy slot), run012.py (fix-012's fit012 on THIS split),
  x012.py, tc_tau.py, rev_an.py, chains.sh. Smoke (50 cases, 1 epoch) ran clean.
- My packed EASE container (ease3g.py, started 23:11 UTC, 3 h in spptrf) could not be stopped: the permission system
  refused `docker kill`. It still holds one core and 2.5 GB. Dense EASEc replaces it in the heavy queue.
- VM memory: 13 containers at ~21.5 GB of 24. I stopped my own 012 job within a minute of starting it (W.pkl + split
  would have pushed the VM over) and queued it behind chain C.
- **fix-012's rows cannot be paired with mine:** its RH/RHC seed string is "r3-fix-012:{mode}:{f}", mine is rescore's
  "synthesis-r2:{mode}:{f}"; 12 of 4,187 RH fans (108 of 4,074 RHC) have identical targets. A5.7 as registered (fix-012's
  stored rows) is not testable; run012.py scores 012f on this split instead.
- **TC tau with the fold-in RH rows (tc_tau.py):** uniform +0.71 (was +0.62), R0 -0.14 (was -0.33), ooe +0.43. On R0,
  RH puts fold-in iALS/pop0.1 first and TC puts pop60m second: the R0 order still does not transfer. TC fusion minus
  pop60m: uniform +0.91 [+0.39, +1.38] R@100; R0 +0.09 [-1.05, +0.87] (tie); ooe +0.41 [-0.29, +1.42].
- Extension scale, first facts: the top 5,000 fans by overlap hold 555 k page edges; their k10 core is 9,057 albums and
  303 k edges (the research graph's: 63,098 and 4.17 M). Only 756 of 4,961 RHC case fans are among them. iALS, 16
  epochs, 4 threads under load: 270 s.
- **A5.3 chance control passes (rhc, uniform val + train, 3,817 fans):** RRF(rp3 b0.25, fold-in iALS trained on the
  shuffled k10 core) minus rp3 b0.25: R@100 -1.81 [-1.96, -1.65], R@20 -0.77, nDCG@20 -1.46; the shuffled iALS alone
  0.61 R@100. Fusing with a factor model that knows nothing costs about 1.8 points, so the real fusion's +1.75 is about
  3.5 points above what RRF with noise does: the gain is the factor model's information, not the fusion's mechanics.
- JS timing (rev/cg_bench.mjs, node 22, one thread, host loaded by ~13 containers; random edges at the Normal graph's
  k10-core counts, 5,000 x 9,057, 303 k edges): d 256 43 s an epoch (16 epochs 11.5 min), fold-in 1.4 s with the Gram
  recomputed; d 128 4.2 s an epoch (1.1 min for 16), fold-in 0.26 s. d 256's 256 KB Gram row block falls out of cache.
- **A5.2 at Normal (5,000 fans by overlap, page edges + the person's lists), RHC.** k10 core 9,057 albums, 303 k edges;
  reach ceiling uniform 52.5% (82.5% on the research graph), R0 80.1%, ooe 11.8%. rp3 b0.25 R@100 falls to 2.90 on
  uniform train (6.10 on the research graph), 6.80 on R0 train. Fusion (k 60, w 1) minus rp3:
  uniform train **+0.39 [+0.24, +0.53]** (R@20 +0.18 [+0.10, +0.27]); clean train +0.31 [+0.15, +0.46]; uniform val
  +0.17 [-0.12, +0.43]; R0 train **+0.70 [+0.36, +1.02]**, R0 val +0.85 [+0.45, +1.26]; ooe train -0.05 [-0.19, +0.07]
  (the ooe harm is gone: their targets are mostly outside this graph). iALS alone: +0.13 uniform train, +0.36 R0 train.
  A5.2's kill needs both "below +0.5" and "lower bound <= 0": the first holds, the second does not, so **not killed, but
  the gain at the shipped size is a quarter of the research graph's** in points (13% of rp3's level against 29%). The
  critic's "toward strong" bar (above +0.5 at extension scale) is not met on uniform; R0 meets it.
  Single-thread torch on this graph: 11.9 s an epoch under load, fold-in 0.2 s.
- GF-CF (A5.6), first cells, rhc val pooled R@100 over core albums: ideal rank 64, alpha 0: 6.15; alpha 0.1 to 3 lower
  (5.78 to 4.22). Fold-in iALS on the same cases 6.85, rp3 6.61. Rank 256 still running.
- **A5.6 GF-CF dies as a replacement:** best cell (rank 256, alpha 0.1) 6.15 val pooled R@100 under RHC; alpha 0 = 6.15
  at both ranks; fold-in iALS 6.85, rp3 6.61. GF-CF alone does not beat rp3, so RRF(rp3, GF-CF) was not run.
- **A5.7, 012f on this split (run012.py; weights walk 1.00, pop -0.06, social 0.30, ownBand 0.72, nbBand -0.42,
  ownLabel 0.32, nbLabel -0.15, genre 0.16 / 0.02; 1,501 training cases), RHC, R@100 [R@20]:**
  - 012f minus rp3 b0.25: uniform train **+0.72 [+0.47, +1.00]** [+0.39], clean +0.94, val +0.50 [+0.03, +0.98];
    R0 train -0.57 [-1.12, -0.01]; ooe train -2.21. So on this split **012f is the best baseline on uniform under RHC**
    (it was not in fix-012's graph, where EASE led): the fusion's bar on uniform is 012f, not rp3.
  - fusion (stored blend_rrf_fold) minus 012f: uniform train **+1.03 [+0.70, +1.35]**, clean **+0.63 [+0.26, +1.00]**,
    val +1.08 [+0.55, +1.57]; R@20 clean +0.10 [-0.15, +0.37] (tie), val -0.05 (tie); R0 train **+2.54 [+1.94, +3.12]**,
    R@20 +1.04 [+0.74, +1.36]; ooe train +0.51 [-0.92, +2.07]. A5.7's kill (012f minus fusion lower bound above 0) is
    not met: the fusion survives 012, by less than against rp3, and only at depth on uniform.
- **rhc fuse landed (rev/out/tables_rev.md).** Self-check: this run's unmasked k 60 row reproduces the stored
  blend_rrf_fold exactly (8.051 vs 8.051 R@100 over 4,961 cases; rp3 6.576 both).
- **A5.4 (served length), RHC val uniform + R0 (1,121 fans), objective R@20:** k 10 w 1 selected (R@20 +0.56, R@100
  +1.58 over rp3); k 60 w 1 was 4th on R@20 (+0.40). Small k sharpens the top as expected; w 2 helps R@100 and hurts R@20.
  Selected cell minus rp3, RHC: clean train R@100 +1.51 [+1.22, +1.82], **R@20 +0.70 [+0.54, +0.88]**, nDCG@20 +0.56
  [+0.37, +0.76]; R0 train +1.85 / +0.69 / +0.95; ooe train -1.70 / -1.55 / -2.90. RHC half of A5.4 passes; the RH
  half (nDCG@20 lower bound > -0.5 on clean train) waits for rh fuse.
- **A5.5 router fails its non-inferiority test.** s = 0.2 chosen on val (min over strata -1.75 against -2.53 unrouted);
  it routes 73% of ooe val fans and 18% of uniform val fans to rp3. ooe train -0.86 [-1.52, -0.23]: lower bound below
  -1.0. The ooe fans whose history is >= 20% core lose about 6 points each: the harm is not "off-core history".
- **A5.1 EASE lambda 1000 (dense, 33,890 fans, 236 k albums), RHC:** EASE minus rp3 uniform train +0.70 [+0.42, +0.99],
  clean +0.27 [-0.08, +0.61], R0 train +1.41 [+0.95, +1.90], ooe -2.61. **Fusion (k10 w1) minus EASE: clean train +1.24
  [+0.93, +1.56] (R@20 +0.49 [+0.30, +0.70]), uniform train +1.00 [+0.75, +1.26], R0 train +0.44 [+0.02, +0.81]
  (R@20 +0.02, tie), ooe +0.91 [-1.40, +3.24].** RRF(rp3, EASE) minus the fusion: uniform train -0.67 [-0.88, -0.45],
  R0 -0.68: iALS is the better second ranker for rp3 on both; but on ooe RRF(rp3, EASE) is +3.03 [+1.58, +4.73] better.
  So A5.1 survives at lambda 1000 (3,000 and 10,000 still in the heavy queue).
- **A5.2 at Wide (15,000 fans), RHC:** k10 core 28,614 albums, 1.0 M edges, ceiling uniform 69.1%. Fusion k 60 minus
  rp3: uniform train **+1.10 [+0.88, +1.31]**, clean +1.13, R0 train +0.95 [+0.63, +1.27], ooe -0.19 [-0.43, +0.02].
  The curve per fans in the graph (uniform train, R@100): 5,000 +0.39, 15,000 +1.10, 38,970 with ring lists +1.67.
  Single-thread torch at 15,000: 18.7 s an epoch, fold-in 0.44 s.
- **rhc scale all (38,970 fans, page edges only + the person's lists):** fusion k 60 minus rp3 uniform train +1.65
  [+1.41, +1.91] (rp3 6.76), R0 train +1.23, ooe -1.05. Against the research graph with ring lists (+1.67, rp3 6.10), the
  ring's other lists add nothing to the fusion's gain (and lower rp3); the fan count is what moves it.
- **H8 (addendum 6), RRF(012f, fold-in iALS) minus 012f, survives.** RHC clean train: k10 w1 +1.45 [+1.15, +1.76]
  (R@20 +0.52 [+0.34, +0.72]); k10 w0.5 +1.17 [+0.92, +1.42] (R@20 +0.44). RH clean train: k10 w1 +1.01 [+0.65, +1.35]
  but nDCG@20 -1.00 [-1.32, -0.68]; k10 w0.5 +1.12 [+0.83, +1.40], R@20 +0.33 [+0.14, +0.54], nDCG@20 +0.13
  [+0.00, +0.27]. R0 train: RHC +2.42 (w1) / +1.77 (w0.5); RH +2.32 / +1.73. ooe train: RHC -0.91 [-1.78, -0.15] (w1),
  -0.34 [-0.97, +0.24] (w0.5); RH -0.74 [-1.16, -0.34] (w1), -0.35 [-0.67, -0.07] (w0.5). My prediction ("smaller gain
  than over rp3; ties under RH") was wrong on RH: iALS adds about as much to 012 as to rp3, under both protocols.
  Under RH the plain fusion with rp3 loses to 012f on uniform (-0.87 R@100, -1.31 R@20: 012's ownBand term and cart
  siblings), so **the direction's product form is iALS beside 012, not beside rp3.**
- Val numbers of the 012 fusion cells (RHC, minus 012f, R@100): uniform / R0 / ooe: k10 w1 +1.60 / +2.26 / -1.07;
  k10 w0.5 +1.30 / +1.73 / +0.11; k60 w1 +1.49 / +2.28 / -1.16; k60 w0.5 +0.67 / +0.83 / +0.03; k200 w1 +0.83 / +1.23 /
  -1.82.
- Started rrf012.py at 5,000 fans (rhc, rh): 012 trained and walking on the Normal graph, W's edges cut to its fans.
- Prereg hashes: before addendum 6 6d4313eb..., after 6 2d94f76a..., after 7 (05:57 UTC) 3c4e622a9df066d7...
- **A5.2 under RH at 5,000 fans:** fusion k 60 minus rp3 uniform train +0.47 [+0.29, +0.67], R@20 -0.11, nDCG@20 -0.43
  [-0.64, -0.23]; k10 w1 +0.47, R@20 +0.06, nDCG@20 -0.19 [-0.34, -0.06]; R0 train +0.64 / +0.71; ooe -0.25. iALS alone
  -1.03. At the Normal size, under RH, the fusion adds depth and slightly hurts the top of the page.
- Started tc012.py (two containers, three cutoffs each): 012f, EASE 1000, rp3 and RRF(012f, iALS) on the six strict TC
  graphs. 012f's as-of weights vary by cutoff (walk 0.61 to 0.98, ownBand 0.45 to 0.66).
- **012 + iALS at 5,000 fans (rrf012.py rhc|rh 5000; 012 trained and walking on the Normal graph).** Frozen cell
  k10 w0.5 minus 012f on the same graph, RHC: uniform train **+0.41 [+0.26, +0.56]**, clean +0.11 [-0.06, +0.29] (tie),
  val +0.41 [+0.21, +0.63]; **R0 train +1.56 [+1.25, +1.86]** (R@20 +0.45), R0 val +1.59; ooe train -0.51 [-0.78,
  -0.25]. RH: uniform train +0.33 [+0.14, +0.51], clean +0.09 (tie), R0 train +1.28 [+0.94, +1.63], ooe -1.07 [-1.50,
  -0.69]. Addendum 7's extension-scale kill (uniform train below +0.5 and lower bound <= 0) is **not met** (lower bound
  +0.26), but the clean-train tie says the uniform gain at the shipped size rests on the long-history fans. At 5,000
  fans 012f leads rp3 by +1.30 on uniform (RHC) and +4.72 (RH), and trails it on R0 (-1.24 RHC).
- **TC for 012 + iALS (tc012.py, six strict graphs of 6.7 to 8.2 k fans; tables rev/out/tables_tc012.md), frozen cell,
  two-way:** uniform minus 012f +0.38 [+0.20, +0.56], minus EASE +0.17 [-0.19, +0.53], minus rp3 (best on val carts)
  +0.30 [-0.09, +0.75]; R0 minus 012f (best on val carts) +0.69 [+0.20, +1.09], minus EASE +0.08 [-0.53, +0.76]; ooe
  ties everything. TC point estimates are above 0 against every baseline: addendum 7's TC clause holds on val + train.
- **The frozen cell against EASE under RHC (research graph):** uniform clean train +1.84 [+1.47, +2.22], uniform train
  +1.36; **R0 train -0.22 [-0.68, +0.19], R@20 -0.52 [-0.77, -0.23], nDCG@20 -1.16**; R0 val -0.47 [-1.24, +0.36]. EASE
  is R0's best baseline under RHC, and the 012 fusion does not beat it there. On train evidence, A5.8's R0 clause
  (lower bound > -0.5 against R0's best) fails: I expect the locked R0 test to kill the frozen configuration. (The rp3
  fusion k10 w1 does beat EASE on R0 RHC train, +0.44 [+0.02, +0.81], but it loses to 012f under RH on uniform.)
- Started ease_scale.py (lambda 300 / 1,000 / 3,000) on the 5,000-fan graph, both modes.
- **EASE at 5,000 fans (ease_scale.py; lambda on val: 1,000 under RHC, 300 under RH):** EASE is no better than rp3 on
  the Normal graph (RHC uniform train -0.11 [-0.28, +0.06], R0 -0.02; RH -0.45, R0 -0.75). The frozen 012 fusion minus
  EASE at 5,000: RHC uniform train +1.81 [+1.55, +2.10], **R0 train +0.34 [-0.14, +0.85] (tie)**, ooe +7.79; RH
  uniform +5.49, R0 +3.29 [+2.67, +3.93]. At the shipped size the R0 problem against EASE is gone (a tie under RHC, a
  clear win under RH); rp3 is R0's best baseline there under RHC, and the frozen cell minus rp3 on R0 train is
  +0.32 [-0.12, +0.81] (RHC; rrf012 vs rp3 table). Tables: rev/out/tables_ease_scale_5000.md.
- **A5.4, RH half (rh fuse):** self-check exact (12.364 both). RH val's own pick would be k10 w0.5 (R@20 +0.54); the
  frozen RHC cell k10 w1 on RH clean train: R@100 +1.34 [+1.02, +1.66], R@20 +0.42 [+0.14, +0.69], **nDCG@20 -0.24
  [-0.52, +0.06]**: the lower bound misses A5.4's -0.5 bar by 0.02, so **the rp3 fusion's top-of-list claim fails as
  registered and is restricted to depth 100.** (The 012 fusion's frozen cell k10 w0.5 has RH clean nDCG@20 +0.13
  [+0.00, +0.27].) Router under RH: ooe train -0.64 [-1.05, -0.28], also just outside -1.0.
- rev_an.py bug found and fixed: its EASE file filter also matched rev/out/*_ease_scale_5000.parquet once that file
  existed, mixing graphs. The numbers logged above were computed before that file existed and are unchanged on rerun.
- EASE lambda 3,000 under RHC: val pooled 6.76 against lambda 1,000's 7.01, so 1,000 stays. Lambda 300 was not run on
  the research graph (it was best at 5,000 fans under RH). EASE under RH (lambda 1,000) is next in the heavy queue.
- report.md could not be overwritten: the harness refuses report files from subagents (as in round 2). The revised
  report, with its "Changes after review" section, is the structured output of this run.
- Addendum 8 (07:11 UTC, hash after 07e241cc): H9 (RRF(012f, EASE) against the frozen 012 fusion at 5,000 fans) and a
  chance control for the 012 fusion; plus the 012 fusion at 15,000 fans. Started rrf012.py "rhc 5000 x", "rh 5000 x",
  "rhc 15000".
- **Addendum 8 results (rev/out/tables_a8.md), 5,000 fans:**
  - **H9: iALS is preferred over EASE as 012's second filter.** RRF(012f, EASE) minus the frozen 012 fusion: RHC uniform
    train -0.21 [-0.31, -0.11], R0 train -0.28 [-0.50, -0.05]; RH uniform -0.20 [-0.35, -0.06], R0 -0.36 [-0.60,
    -0.11]. Not restated.
  - **The 012 fusion's chance control passes:** RRF(012f, shuffled-core iALS) minus 012f, RHC uniform train -0.58
    [-0.70, -0.46], R0 -0.30 [-0.51, -0.08]; RH -0.93 / -0.74.
  - **At 15,000 fans (Wide), RHC, frozen cell minus 012f:** uniform train **+1.56 [+1.37, +1.76]**, clean +1.39
    [+1.15, +1.65], R@20 +0.32; R0 train **+1.85 [+1.54, +2.17]**; ooe -0.42 [-0.73, -0.14]. The factor model's value
    for random buyers appears between 5,000 and 15,000 fans (+0.41 to +1.56; clean +0.11 to +1.39).
- **EASE under RH on the research graph (lambda 1,000; it got the heavy lock at about 07:45 UTC):** val pooled 10.94
  against rp3 10.82. EASE minus rp3: uniform train +0.29 [-0.05, +0.64], clean -0.72; **R0 train +2.61 [+2.12, +3.09]**
  (EASE is R0's best baseline under RH too). The frozen 012 fusion minus EASE under RH: uniform clean +4.54 [+4.03,
  +5.03]; **R0 train +0.24 [-0.34, +0.82] (tie), nDCG@20 -0.53**; ooe +3.75. So on the research graph the frozen cell
  ties EASE on R0 under both protocols (RHC -0.22 [-0.68, +0.19]); at 5,000 fans it ties (RHC) or beats (RH) EASE there.
