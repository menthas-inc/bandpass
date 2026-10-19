# r3-embed, critique 1

Verdict: **promising**. Evidence 3/5, novelty 2/5.

The fusion's gain under RH and RHC holds up in my reruns, and it is specific to the factor model. What is still missing: EASE, the shipped 012 ranker, and any test at the graph size the extension actually holds. The structured claim also overstates TC.

## What I reran (0 calls; code and logs in `critic1/`)

**1. The headline deltas, from the author's own rows** (`critic1/reanalyse.py`). Both reproduce exactly:
- RH uniform train: +1.74 [+1.47, +2.02].
- RHC uniform train: +1.75 [+1.50, +1.98].

**2. The clean confirmation set.** These are the uniform train fans left after removing the 760 fans H7 used, since H7's result is what prompted the fold-in fix.

| Protocol | Fans | Fusion minus rp3 b0.25, R@100 |
| --- | --- | --- |
| RH | 2,207 | +1.33 [+1.00, +1.64] |
| RHC | 2,154 | +1.57 [+1.27, +1.86] |

The post hoc fold-in switch did not manufacture the result. The report should lead with these numbers, not with the full train bucket.

**3. The fusion against R0's best baseline, paired** (rp3 b0.5, train):
- RH: +1.64 [+1.20, +2.04].
- RHC: +1.51 [+1.09, +1.90].

The "+1.6 over rp3 b0.5" claim was a difference of means. It holds as a paired interval.

**4. A generic-ensembling control and an rp3 alpha sweep** (`critic1/ens.py`). My rp3 a0.5 b0.25 matches the author's rows exactly (max diff 0).
- **Fusing rp3 with another rp3 gives nothing.** RRF(rp3 b0.25, rp3 b0.5) minus rp3 b0.25, R@100:
  - RH: +0.06 [-0.11, +0.24] on uniform train, -0.31 on the clean set.
  - RHC: -0.14 [-0.27, +0.00] on uniform train, -0.38 on the clean set.
- **RRF(rp3 b0.25, rp3 b0) loses about 0.7.** So the gain is not "any second opinion fused by RRF": it comes from the factor model.
- **The fixed alpha of 0.5 is not under-tuned.**
  - Alpha 0.75 is -0.30 (RH) and -0.35 (RHC) on uniform train.
  - Alpha 1.0 is -2.2 (RH) on uniform train.
  - On R0, alpha 0.75 ties.

## Leakage check

- **Hidden pairs.** `split.py` drops the hidden (fan, album) pairs at album unit from every source, including the `L` buyer-list rows.
- **The person.** Their albums are excluded and are never targets.
- **Buckets.** Cases come only from the val and train buckets of `ek.bucket`. The locked bucket is untouched.
- **Self-exclusion.**
  - rp3 zeroes the case's own column.
  - iALS trains only on visible rows, and fold-in uses the visible page history, the same history every ranker sees.
  - `ek.evaluate` ranks the full candidate set (no sampled negatives) and masks the history and the person's albums.
- **TC.** It uses `ek.as_of(..., strict=True)` graphs, with popularity counted before T.
- **Seen fans.** The train bucket was partly seen through H7; the clean set above handles that.

I found no leakage.

## Major issues

1. **The best baseline is not established.**
   - EASE^R was OOM-killed four times; the packed run is unfinished.
   - The shipped 012 ranker was not run.
   - The brief requires both. "Beats the best baseline" is untested against them: the claim is "beats the rp3 family".
   - The round-2 tie between EASE and RP3* is an argument, not a measurement on this pin. The pin is far denser, and EASE gains most when the item-item structure is dense.
2. **The claim sentence overstates TC.**
   - It says the fusion wins "by 1 to 2 points for random buyers and about 2 to 2.5 for the person's nearest fans, under RH, RHC and TC".
   - Under TC it gains +0.37 [+0.10, +0.66] on uniform (rp3 sits at 2.00).
   - On R0 under TC it ties: +0.39 [-0.18, +0.85], and pop60m is only 0.09 below it.
   - The RH-vs-TC Kendall tau was computed from the old transductive RH rows, not the fold-in rows, and is -0.33 on R0.
3. **Untested at extension scale.**
   - Every RH and RHC number is on the 38,970-fan research graph (k10 core of 63,578 albums, 4.19 M edges).
   - The extension holds 5,000 fans at Normal and 15,000 at Wide.
   - The gain lives in the dense core (the like-for-like gap; H7's history slope). The only smaller graphs measured, TC's 6,690 to 8,166 fans, give +0.37, though that is confounded with the protocol.
   - The browser cost ("10 to 50 times 16 s an epoch") is a guess.
4. **The gain sits at depth 100, not at the top of the list, under RH.**
   - nDCG@20 against rp3 b0.25:
     - uniform val: -0.32 [-0.82, +0.20];
     - uniform train: -0.14 [-0.41, +0.13];
     - clean set: **-0.50 [-0.82, -0.16]**.
   - R@20 on the clean set: +0.27 [-0.05, +0.61].
   - Under RHC the top of the list improves (R@20 +0.65, nDCG@20 +0.55 on the clean set).
   - RRF with k 60 favours depth. The served list length decides which of these matters, and it is not stated.
5. **The fusion clearly harms out-of-ego fans, and the kill criterion ignores them.**
   - ooe train under RH: R@100 -1.91, R@20 -3.85, nDCG@20 -5.17.
   - ooe train under RHC: -1.69, -1.93, -2.98.
   - The locked kill tests only uniform and R0.
6. **The locked kill criterion is lenient and is not in `prereg.md`.**
   - It exists only in the structured output.
   - "RHC lower bound above 0" will almost surely pass, given +1.57 on the clean set.
   - "TC upper bound not below 0" lets a tie pass.
   - It drops the +1.0 materiality bar that H1 set for "worth a second model in the extension".
   - It needs to be written into prereg.md and hashed before the bucket is opened, with:
     - a materiality bar (RHC lower bound at least +0.5);
     - an ooe non-inferiority margin;
     - a TC point estimate above 0.
7. **Pre-registered arms were dropped or under-tuned.**
   - GF-CF was named in the prereg so it would not be post hoc, and was never run.
   - H2 (LightGCN) was "killed" on one cell, lr 0.05, which is outside its own registered grid (lr 0.01 and 0.003).
   - d 512 was run at the lambda selected for d 256. Rendle says to retune it, so "capacity saturates at 256" is not shown.

## Minor

- **The prereg's addendum timestamps cannot be checked.**
  - Addendum 4 says 2026-10-19 00:10 UTC, but `prereg.md` was last written 2026-10-18 23:43 UTC.
  - Only the original file's hash is recorded, and it no longer matches.
  - The order against the logs is fine: the fold-in rows were written at 00:14 UTC and later.
- **Uniform val is not a "fresh" test of fold-in.** It is the bucket where every hyperparameter was selected.
- **The crawl proposal's estimate is unsound.** It multiplies a core-entry rate by the like-for-like core gap, which assumes newly cored albums behave like today's core targets. They will be near-threshold, low-degree albums.
- **The capacity and core-density numbers (d, k5 against k10)** are single val runs without intervals, made with the under-converged trained vector.

## Unverified (not rerun by me)

- The fusion's per-history-bin gains, and H7's DiD of +1.85.
- The like-for-like 21.6 against 14.0 (RH) and 16.5 against 9.0 (RHC).
- The reach ceilings.
- The TC rows beyond reading `tables_tc.md`.
- The timing per epoch.

## Tests demanded before the locked bucket

1. EASE (packed) on uniform val and train under RHC: the fusion minus EASE, and RRF(rp3, EASE) minus the fusion.
2. Extension scale:
   - Restrict G to the 5,000 and 15,000 fans the shipped pass would hold.
   - Recompute the k10 core, iALS and the fusion under RHC.
   - Report the delta per fans-in-graph.
3. Fusion chance control: RRF(rp3, iALS trained on the shuffled graph) under RHC must be at or below 0.
4. Recompute TC's Kendall tau with fold-in RH rows, and report the fusion minus pop60m on R0 under TC.
5. R@k and nDCG at the served list length under RH and RHC. Tune RRF's k and weight on val for that length if it is short.
6. The 012 ranker's rows, from r3-fix-012.
7. Rewrite the locked kill as in major issue 6, in prereg.md, hashed.
8. Time the CG iALS port on a graph of the extension's size before the A/A.

## What would change my mind

**Toward refuted:**
- EASE alone matches the fusion under RHC on uniform; or
- the fusion's RHC gain at 5,000 fans falls under +0.5 with a lower bound at or below 0; or
- the shuffled-iALS fusion recovers a large part of the gain.

**Toward strong:**
- The fusion beats EASE under RHC, stays above +0.5 at extension scale, and is non-inferior on ooe.
