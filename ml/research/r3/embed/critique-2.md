# r3-embed, critique 2 (second review)

Verdict: **promising, not strong.** Evidence 3 of 5, novelty 2 of 5.

The revision is honest and careful. EASE and 012f are measured, the claim moved to "iALS beside 012", every control passes, and the prereg hashes and timestamps check out. My reruns change one thing: at the size the extension ships (5,000 fans), most of the gain over 012 is available without a factor model.
- RRF(012f, rp3 b0.25) already captures most of it, and it trains nothing.
- iALS's own increment over that fusion is +0.3 to +0.4 R@100, below the brief's +0.5 bar.

My scripts and tables are in `critic2/` (`keep.py`, `rp3fuse.py`, `an_ingraph.py`, `an_research.py`, `an_keep.py`, `tables_critic2.md`). All of it is 0 calls.

## What I reran

**Headline rows: reproduced exactly.**
- Research graph, frozen cell minus 012f, RHC: clean +1.17 [+0.92, +1.42], R0 +1.77.
- Frozen cell minus EASE, R0 RHC: -0.22 [-0.68, +0.19].
- Frozen cell minus EASE, R0 RH: +0.24 [-0.34, +0.82].
- At 5,000 fans, the 012f and frozen-cell levels of my reruns equal the stored ones: 4.726 and 5.255 under RHC, 10.086 and 10.491 under RH.

**Leakage: none found.**
- `rrf012.py` and `run012.py` pass the *unhidden* `W.pkl` to `fit012`. I checked Port012: W.edges is used only to build the training cases, and `fit012` marks every design fan (uniform, R0, ooe), which covers every case fan, as "val", so none of them train.
- The walk and the features read the hidden-free G.
- TC filters training to `t < G.T`.
- The prereg sha256 is `07e241cc…`, matching notes. Addenda 6, 7 and 8 (04:51, 05:57 and 07:11 UTC) precede the logs they govern (local EDT = UTC-4).

**EASE was handicapped, but it does not matter.** The registered EASE drops every case row from its Gram, which is 756 of the 5,000 rows at Normal, while iALS, rp3 and 012f use them. I refit EASE with the rows kept (RHC, train):
- EASE itself: +0.14 uniform, +0.13 R0.
- H9 survives. RRF(012f, EASE_keep 1000) minus the frozen cell is:
  - RHC: uniform -0.16 [-0.26, -0.06], R0 -0.22 [-0.43, -0.00];
  - RH: uniform -0.20, R0 -0.27 [-0.50, -0.03].

**New control: RRF(012f, rp3 b0.25), k 10, at 5,000 fans, RHC train.** The direction never ran it.

| Population | RRF(012f, rp3) w0.5 minus 012f | Frozen cell minus RRF(012f, rp3) w0.5 | Frozen cell minus RRF(012f, rp3) w1 |
| --- | --- | --- | --- |
| Uniform | +0.10 [-0.03, +0.24] | +0.31 [+0.19, +0.42] | +0.39 |
| R0 | +1.17 [+0.88, +1.49] | +0.39 [+0.11, +0.65] | +0.19 [-0.13, +0.50] |
| ooe | -0.27 | -0.24 [-0.49, -0.01] (the fusion with rp3 is better) | n/a |

Three quarters of the R0 gain over 012 comes from fusing 012 with any collaborative filter, including the walk it already computes.

**Who is in the graph.** At 5,000 fans, only 120 of the 2,908 uniform train fans are rows of the graph. The frozen cell minus 012f, RHC:
- in-graph: +1.83 [+1.26, +2.38];
- out of graph: +0.35 [+0.20, +0.49].

Under RH, R0 fans out of the graph get +0.43 [-0.18, +1.06], a tie. The PoC folds the person in without training on their row, so the in-graph rows (whose item factors were fitted with that fan's own row) are the optimistic case.

## Earlier issues, ruled

1. **Best baseline not established: resolved.**
   - EASE was run at lambda 1,000 and 3,000 under RHC and 1,000 under RH, and at 300, 1,000 and 3,000 at 5,000 fans. 012f was scored on this split.
   - The row-drop handicap is checked above and does not change any conclusion.
2. **TC overstated: resolved.**
   - The claim is now "small, positive".
   - Tau was recomputed with the fold-in rows: R0 is -0.14, so the R0 ordering still does not transfer, and this is reported.
3. **Untested at extension scale: resolved as a test.** The answer shrinks the claim:
   - uniform +0.41, clean +0.11 (a tie);
   - the factor-model-specific increment is small (above).
4. **Top of the list under RH: not resolved at the shipped size.**
   - On the research graph the frozen cell's RH clean nDCG@20 is +0.13 [+0.00, +0.27].
   - At 5,000 fans under RH, uniform train nDCG@20 is -0.09 [-0.18, -0.01] and clean is -0.16 [-0.26, -0.07]. The served page of 20 gets slightly worse for random buyers.
5. **Out-of-ego harm: not resolved.**
   - The loss is much smaller (-0.34 to -0.51 under RHC), but at 5,000 fans under RH it is -1.07 [-1.50, -0.69], which fails the author's own -1.0 margin.
   - The router failed.
6. **Locked kill lenient and not in prereg.md: resolved.** A5.8, A6 and A7 are written and hashed, and they are stricter.
7. **Pre-registered arms dropped or under-tuned: resolved.**
   - GF-CF was run and lost (6.15 against 6.85).
   - LightGCN is restated as untested.
   - "d 256 saturates" is withdrawn.

## New major issues

1. **At the shipped size, iALS's own contribution is below materiality.** At 5,000 fans, against the cheapest alternative second ranker, RRF(012f, rp3):
   - uniform +0.31, R0 +0.39 (+0.19 against w1);
   - against RRF(012f, EASE): +0.16 and +0.22.

   Every iALS-specific increment is below +0.5. The cost is a 1 to 11 minute JS training per Build (unported, no parity check), and d 128, the browser-feasible size, is unmeasured. H9 asked the right question but compared only against EASE.
2. **The author's own locked clauses fail on the product graph.** Applied to the 5,000-fan train evidence:
   - the uniform lower bound is +0.26, under +0.5;
   - RH ooe has a lower bound of -1.50, under -1.0.

   The extension-scale kill in A7 ("point < +0.5 **and** lower bound <= 0") is looser than A5.8 ("lower bound < +0.5"), so the configuration passes one and would fail the other. A5.8 itself is defined only on the research graph, where the author expects the R0 clause to kill it.
3. **The proposed next step swaps a confirmatory test for an underpowered one.** The report predicts the locked R0 clause will fail and calls the logged A/A on the person "more informative".
   - The brief makes the person diagnostic only. At 10 to 16 carts a year, every interval on the person includes zero.
   - Open the locked bucket as hashed (0 calls) and report the result.
   - Pre-register a locked test at 5,000 fans that includes RRF(012f, rp3) as a baseline before arguing for a port.
4. **The R0 claim rests on protocols that disagree on R0.**
   - The RH-vs-TC tau on R0 is -0.14.
   - Under TC, R0 ties EASE (+0.08) and rp3 (+0.16).
   - At 5,000 fans under RHC, R0 ties rp3 alone (+0.32 [-0.12, +0.81]).

   "+1.6 on R0" is measured against 012f, the weakest of the three on R0 there (012f minus rp3 is -1.24).

## Minor

- The stale ease3g container (silly_ramanujan, about 9 h) still holds a core and 2.5 GB.
- EASE at lambda 300 and 10,000 was not run on the research graph.
- The JS timing uses random edges.
- The frozen cell was picked after five cells' train rows were seen. This is stated, and the maximin rule picked the cell with the lower train gain.

## Tests that would decide it (all 0 calls)

1. Open the locked bucket once under A5.8 as hashed, and report it whatever the result.
2. Pre-register, then run, a locked test at 5,000 fans: the frozen cell against the best of {012f, rp3, EASE_keep, RRF(012f, rp3)}, with lower bound >= +0.5 on uniform or R0 and ooe lower bound > -1.0 under both RHC and RH.
3. RRF(012f, rp3) at 15,000 fans and on the research graph (`critic2/rp3fuse.py` with N): does iALS's own increment grow with fans the way its gain over 012 does?
4. d 128 iALS at 5,000 fans against d 256.
5. Deltas for out-of-graph cases with each case's row removed from iALS training, which matches the PoC's fold-in-only serving.

## What would change my mind

- **Toward strong, all of:**
  - the locked bucket passes A5.8;
  - at the default graph size, the frozen cell beats RRF(012f, rp3) by at least +0.5 with a lower bound above 0 on uniform or R0;
  - ooe is non-inferior under RH.
- **Toward weak, both of:**
  - the locked R0 clause fails as the author predicts;
  - at 5,000 fans and at 15,000, iALS's increment over RRF(012f, rp3) stays under +0.5 everywhere.

  Then the shippable result is RRF(012f, rp3), with no factor model.
