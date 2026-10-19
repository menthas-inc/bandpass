# r3-embed pre-registration

Written 2026-10-18 before any model in this folder was fitted or scored. The only data looked at so far: the pin's
response counts per endpoint. Hash of this file is recorded in notes.md at the time of the first scored run.

## Setup (binding for every hypothesis below)

- **Pin:** `ml/data/snapshots/crawl-20261018T183556.db`. 0 calls for H1 to H5.
- **Graph:** album unit; every fan with a page is a row (the lead's review: training may use everything); every dated
  page edge and every buyer-list membership of a crawled fan is an edge. `split.py` documents the two departures from
  `r2/synthesis/rescore.py` (all crawled fans as rows; all their list memberships as edges).
- **RH (primary):** rescore's design and seed string: a random 20% (at least 2) of each case fan's page albums hidden, the
  person's never; hidden (fan, album) pairs are removed from every source, including the training matrix of every model.
- **RHC (beside):** whole 72 h carts hidden instead (rescore's rhc).
- **TC (confirms):** only for a model that passes RH; carts in [T, T + 30 d) at rescore's six cutoffs, strict as-of.
- **Populations:** uniform (the 5,000 holdout, pi 0.0345), R0, ooe, reported apart. **val** bucket selects every
  hyperparameter; the **train** bucket's uniform fans confirm the selected configurations (nothing is fitted on their
  targets: their hidden albums are not in any training matrix). Locked never. The person: not scored here.
- **Metric:** R@100 primary, R@20 and nDCG@20 beside; reach ceiling beside every row. Paired fan bootstrap (2,000) of
  the difference against the **best baseline on val**.
- **Baselines with a tuning budget:** EASE lambda in {1000, 3000, 10000} (deg-2 core, case rows out of the Gram, the
  harness's form); RP3 alpha 0.5, beta in {0, 0.25, 0.5}; pop60m. The fixed 012 is not run in the first test (its port
  needs the export world and a full refit); it is named as missing, and r3-fix-012 owns it.
- **Learned models:** trained on the k-core's albums (k = 10 for the prototype, k = 5 after), all fans' edges into
  them, the case fans' visible edges included (transductive; their hidden edges are gone). Albums outside the core are
  unranked by them. The baselines rank their own universes. The like-for-like diagnostic is R@100 on targets inside
  the core.
  - **iALS** (Rendle et al. 2022): nu 1, init 0.1/sqrt(d), 16 epochs (metric logged per epoch, best epoch chosen on
    val), grid alpha0 in {0.3, 0.1, 0.03, 0.01, 0.003} x lambda in {0.03, 0.01, 0.003, 0.001, 0.0003} at d 128, then
    d 256 and 512 around the best cell.
  - **LightGCN** (He et al. 2020): 3 layers, d 64, BPR, Adam; lr and L2 from a small grid on val, epochs chosen on val.
  - **Cheap graph filters**, named now so they are not post hoc: GF-CF (Shen et al. 2021, normalised item-item linear
    filter plus a rank-256 ideal low-pass), and PPR with restart over fan, album, band and label nodes with design
    weights (band and label edge weights and restart from a grid of at most 12 cells on val).

## Hypotheses and kill criteria

**H1 (first test). iALS beats the best baseline under RH.**
- Test: iALS(selected on val) minus best baseline(selected on val), R@100, on train-bucket uniform fans, RH.
- Survives if the interval's lower bound is above 0. **Killed if the upper bound is below +1.0 point** (the effect,
  if any, is too small to be worth a second model in the extension). Between: tie, reported as such.
- My prediction, written now: **tie or loss.** MSD, the music benchmark, is where EASE beat iALS in Rendle's own
  re-tuning, and our d is CPU-limited.

**H2. LightGCN beats the best baseline under RH.** Same test and kill as H1. Prediction: loss (Anelli et al. 2023).

**H3. The learned-model delta grows with history length and with core density** (the direction's elasticity claim).
- Test: Delta(best learned - best baseline) on val+train uniform fans, R@100, by visible-history bins (3-19, 20-49,
  50-99, 100+ core albums), and the same at k = 10 vs k = 5 (a denser item set vs a wider one).
- Survives if the 100+ bin minus the 3-19 bin difference-in-differences has a lower bound above 0.
- Killed if that interval's upper bound is below 0. This is reported even if H1 and H2 die, because it says whether
  more crawl depth would change the verdict.

**H4. PPR with design weights beats RP3 (its own family) under RH.** Same test; kill if the upper bound is below +0.5.

**H5. RHC and TC agree with RH on the learned-model verdict.** For any model passing H1 or H2: its delta under RHC on
val has a lower bound above -1.0; under TC (two-way interval) the upper bound is above 0. A model that wins RH and loses
TC is flagged, not proposed.

**Controls (must hold or the run is void):**
- iALS trained on the shuffled graph (`ek.shuffle_X`, same hyperparameters) lands within 1 point of pop-level R@100 and
  well below the real iALS.
- A random scorer is at chance AUC (0.5 +- 0.02).

## Elasticity reporting (not a kill)

Per history bin and per core (k 10, k 5): the delta and its interval. Per added call: the extra history a fan's
second page buys is the history-bin slope; I will translate the slope into points per 1,000 second-page calls only if
H3 survives.

## Addendum 1 (2026-10-18 19:40 UTC, before any learned model was scored; only the core sizes had been seen)

The k10 core holds only 54% of the val targets that are in G, so a core-only model starts with half EASE's reach. iALS's
cost scales with edges, not albums, so I add **iALS on every album of degree >= 2** (EASE's own universe) as a third
universe beside k10 and k5. It uses the same grid cell chosen on k10 (no new search), plus its own epoch choice. H1's
test applies to the best of the three universes chosen on val. LightGCN stays on the k10 core (CPU cost).

## Addendum 2 (2026-10-18 21:05 UTC; seen so far: val grid R@100 of iALS cells, about 7.2 to 7.6 at k10 and 7.3 at k2,
## and the baselines' val levels, rp3 b0.25 10.8; nothing on the train bucket of any learned model)

Two variants, both chosen on val, both confirmed on the train bucket exactly as H1:
- **H1b, popularity-adjusted iALS:** score / pop^g for positive scores (g in {0.1, 0.25, 0.5}), the counterpart of RP3's
  beta. Same kill as H1.
- **H6, iALS adds to RP3:** a blend of rp3 b0.25 and the selected iALS, rank-based (RRF, k 60) and z-score
  (w in {0.25, 0.5} on iALS). Test: blend minus rp3 b0.25 on train-bucket uniform fans, R@100. Survives if the lower
  bound is above 0; killed if the upper bound is below +0.5. This is the product-relevant form: a second signal beside
  the shipped walk, not a replacement.

## Addendum 3 (2026-10-18 22:50 UTC; seen: H3's cross-fan bins on val and train, the TC tables; not yet run: anything
## below)

H3's bins compare different fans, so fan type confounds history length (R0 fans have long histories and iALS still loses
there). **H7, within-fan truncation:** on uniform train-bucket fans with >= 50 visible k10-core albums, subsample each
fan's visible history (seeded) to 10, 20 and 40 core albums (non-core visible albums kept in the same proportion), fold
the iALS vector in from the truncated history (d 256 cell, frozen), score rp3 b0.25 on the same truncated history.
Test: Delta(iALS/pop^0.1 - rp3) at 40 minus at 10, fan bootstrap. Survives if the lower bound is above 0; killed if the
upper bound is below 0. Also reported: the blend z 0.25 the same way, and fold-in vs transductive iALS on the full
history (a check that fold-in is the same model).
- Detail fixed before any H7 result (23:00 UTC): the dropped history albums are still owned, so they are never candidates (scored 0) for either ranker.

## Addendum 4 (2026-10-19 00:10 UTC; post hoc, prompted by H7's own check, before any fold-in RH row exists)

H7's check found fold-in iALS (case vector solved from its history, 8 CG steps) above the transductive vector (trained
with 4 warm CG steps per epoch) by +1.92 [+1.56, +2.30] R@100 on the 760 long-history uniform train fans. That is a
solver-convergence gap in my training, not a new model. **H1c:** fold-in (16 CG steps) iALS d256 /pop^0.1 minus rp3
b0.25, R@100, RH. Because 760 of the 2,967 uniform train fans were used by H7, **val (929 uniform fans, never used for
fold-in) is the fresh test here**, and the train bucket is reported beside it, flagged. Survives on val if the lower
bound is above 0; killed if the upper bound is below +1.0 (H1's rule). The blends are re-run with the fold-in vector
and judged as H6.

## Addendum 5 (2026-10-19 02:25 UTC, after critique-1; written before any test below was run)

Seen so far: everything in the first report and critique-1 (its reruns: the clean train subset without H7's 760 fans,
the rp3-with-rp3 fusion control, the rp3 alpha sweep). Not seen: any row of EASE, GF-CF, 012, a shuffled-iALS fusion, an
RRF variant other than k 60 / weight 1, or any graph smaller than the research graph. The prereg hash before this
addendum: fcfedd6487faf04f30a2ed9b1fe3716e88145782cd84d60b5fb0b295fcce7b1a. The locked bucket stays closed.

Shared definitions. **Fusion** = RRF of rp3 (alpha 0.5, beta 0.25) and fold-in iALS (k10 core, d 256, alpha0 0.01,
lambda 0.01, nu 1, 16 epochs of 4-step warm CG, case vector by 16 CG steps from zero on its visible core history),
score = 1/(k + rank_rp3) + w/(k + rank_iALS), ranks taken after the history and the person's albums are masked.
**Clean train** = uniform train fans minus H7's 760. **Served length**: the recommendations feed shows pages of 20
(`src/recommend/wiring.ts`, PAGE = 20), so R@20 and nDCG@20 are the served metrics; R@100 stays the primary for
comparability with every earlier row.

**A5.1 EASE (the missing baseline).** EASE^R as registered (degree-2 core, case rows out of the Gram, dual Cholesky),
lambda in {1000, 3000, 10000} as compute allows, lambda chosen on val (pooled strata, R@100) per protocol. On uniform
train and clean train, RHC first, RH beside:
- fusion minus EASE, R@100: **killed** (the fusion does not beat the best baseline) if the upper bound is below 0; tie if
  the interval covers 0; survives if the lower bound is above 0.
- RRF(rp3 b0.25, EASE) minus fusion, R@100: if its lower bound is above 0, the factor model is not the best second
  ranker and the claim is restated with EASE (the iALS arm dropped).

**A5.2 Extension scale.** G restricted to the fans the shipped pass would hold: the top N by overlap with the person's
albums (their row's count of the person's columns; ties by fan id), page edges only plus the person's albums' buyer-list
memberships (the extension does not hold the ring crawl's other lists), hidden pairs removed as before; N in {5,000,
15,000}, and all 38,970 fans page-only as the reference. The k10 core, iALS (frozen settings) and rp3 are recomputed on
each graph; every val and train case is scored from its visible history (its own row present only if selected).
- **Kill at Normal (5,000), RHC, uniform train:** fusion minus rp3 b0.25 below +0.5 **and** lower bound at or below 0:
  the direction is dropped for the shipped graph size (it may survive at Wide, reported apart).
- Reported: the delta per fans-in-graph for every stratum, the core size, the reach ceiling of each graph.

**A5.3 Chance control for the fusion.** RRF(rp3 b0.25, fold-in iALS trained on `ek.shuffle_X` of the k10 core, seed 0,
same settings) minus rp3 b0.25, RHC, uniform val + train. **The fusion result is void** if this control's point estimate
is above +0.5 or its lower bound is above 0.

**A5.4 Served length.** Grid on val (RHC, uniform + R0 val pooled), objective R@20: k in {10, 30, 60, 200} x w in
{0.5, 1, 2}. The selected cell is confirmed on clean train under RHC and RH. The top-of-list claim ("the fusion improves
the page the person sees") survives only if R@20 on clean train has a lower bound above 0 under RHC **and** nDCG@20 under
RH has a lower bound above -0.5. Otherwise the claim is restricted to depth 100.

**A5.5 Out-of-ego guard.** A router: serve rp3 alone when the share of the case's visible albums inside the k10 core is
below s, the fusion otherwise; s in {0, 0.2, 0.3, 0.4, 0.5, 0.6}, chosen on val (RHC, all three strata) to maximise the
minimum over strata of the mean R@100 delta against rp3 b0.25. Confirmed on train. Non-inferiority on ooe train: lower
bound above -1.0 under RHC.

**A5.6 GF-CF (registered, never run).** The registered grid (ideal rank 64 / 256, alpha in {0, 0.1, 0.3, 1, 3}) on val
under RHC. If its best cell beats fold-in iALS on val R@100, RRF(rp3, GF-CF) replaces the fusion's iALS arm in every test
above and is confirmed on clean train.

**A5.7 012.** fix-012's stored `012f` rows (its graph: admissible fans, its own lists) paired with this folder's rows on
the fans and targets both hold (asserted identical per fan). The graph difference is calibrated by rp3 b0.25 on both
graphs over the same cases. Killed against 012 if 012f minus fusion on uniform train under RHC has a lower bound above 0.

**A5.8 Locked-bucket kill (replaces the lenient one in the first report's output; stricter only).** Opened once, with
the configuration frozen after A5.1 to A5.6 (fusion cell from A5.4, router from A5.5 if selected, the best baseline from
A5.1). The direction is **killed** if any of:
- RHC, locked uniform: fusion minus best baseline has a lower bound below **+0.5** R@100;
- TC two-way, locked uniform: the point estimate of fusion minus best baseline is at or below 0;
- RHC, locked ooe: the lower bound is below **-1.0** (non-inferiority);
- RHC, locked R0: fusion minus R0's best baseline has a lower bound at or below -0.5.

**Not rerun, said now:** LightGCN in its registered grid (lr 0.01, 0.003): about 2 h a cell under the current load. H2 is
restated from "killed" to "untested in its registered grid, dropped for compute". d 512 with a retuned lambda: not run;
"capacity saturates at 256" is withdrawn.

## Addendum 6 (2026-10-19 04:51 UTC; seen since addendum 5: A5.3's control, A5.2 at 5,000 fans, GF-CF's grid, and 012f's
## rows on this split under RH and RHC: 012f beats rp3 b0.25 on uniform, by +2.6 R@100 under RH and +0.7 under RHC, and
## beats the fusion on uniform under RH by about 0.9; the fusion beats 012f under RHC on uniform and under both on R0)

- **The best baseline includes 012f** (the brief's list: RP3, EASE, 012), chosen per protocol on val as before. This
  tightens A5.8: every locked comparison is against the best of rp3, EASE and 012f on val.
- **H8, iALS beside the shipped ranker.** RRF(012f, fold-in iALS), the same masked-rank form, cells k 60 w 1 and the
  A5.4 cell, minus 012f, R@100, on clean train (and uniform train, R0, ooe beside), under RHC and RH. This is the
  product's form (the extension ships 012, not rp3). **Killed** if the RHC clean-train lower bound is at or below 0;
  survives if it is above 0 under RHC **and** the RH clean-train upper bound is above 0 (no clear loss under RH).
  Prediction, written now: survives under RHC with a smaller gain than over rp3; ties under RH.

## Addendum 7 (2026-10-19 05:57 UTC; seen: H8's val AND train rows for five cells, A5.2 at 5,000 / 15,000 / all page
## fans, EASE lambda 1000 under RHC, A5.4's RHC grid; the locked bucket is closed)

- **The frozen configuration for the locked bucket is RRF(012f, fold-in iALS)**, the product's form (H8), not the rp3
  fusion: under RH the rp3 fusion loses to 012f on uniform.
- **Cell:** chosen by A5.5's rule (maximise, on RHC val, the minimum over uniform, R0 and ooe of the mean R@100 delta
  against 012f) over the five H8 cells: k 10, w 0.5 (min +0.11; k10 w1's min is -1.07). The train rows were already
  seen when this rule was applied; the rule is the one registered in A5.5 before any of them, and k10 w0.5 also has the
  smallest ooe loss on train. Stated, not hidden.
- **Locked kill for this configuration (A5.8 as written, baseline = best of rp3 b0.25, EASE and 012f on val per
  stratum), opened once:** killed if RHC locked uniform lower bound < +0.5 R@100; or TC two-way point estimate <= 0
  (TC needs 012f and the iALS on the six strict graphs: not yet run, so the locked TC test waits for it); or RHC locked
  ooe lower bound < -1.0; or RHC locked R0 lower bound <= -0.5.
- **Extension-scale kill (A5.2's form, for this configuration):** at 5,000 fans under RHC, uniform train: killed for the
  shipped size if the delta against 012f on the same graph is below +0.5 and its lower bound is at or below 0.

## Addendum 8 (2026-10-19 07:11 UTC; seen: everything in notes.md to this point; nothing below has been run)

At 5,000 fans (the Normal graph of A5.2), both protocols, the frozen cell's form (RRF k 10, second ranker weight 0.5):
- **H9, is it iALS or any second filter?** RRF(012f, EASE) with EASE's lambda as chosen on val at 5,000 fans (RHC 1,000,
  RH 300), minus the frozen 012 fusion, R@100, uniform train and R0 train. If RRF(012f, EASE) is ahead with a lower
  bound above 0 on R0 under both protocols, the claim is restated as "a second collaborative filter beside 012", iALS
  not preferred.
- **Chance control for the 012 fusion.** RRF(012f, fold-in iALS trained on the shuffled core) minus 012f, uniform and
  R0 train: the 012 fusion's result is void if this is above +0.5 or its lower bound is above 0.
- Also run, no kill: the frozen 012 fusion at 15,000 fans (RHC), for the crawl curve.
