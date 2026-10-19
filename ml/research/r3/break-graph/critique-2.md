# break-graph, critique 2 (2026-10-18)

Verdict: **promising**. Evidence 4, novelty 3. No fatal flaws.

The revision fixes what the first review raised. The central measured result now holds: forward at the cart's start s, rp3 ties the best non-graph list. A tail-tuned merge I ran makes the tie stronger and removes the unregistered R@20 and nDCG@20 hints. Two of the report's conclusions go further than its own rows allow:
- "do not select with a random holdout": a sibling-closed random holdout (RHCB) gives the forward order exactly;
- direction 2's expected gain.

## What I checked

**Prereg order.** The prefix hashes reproduce: ff181b9b (line 77), cb8216d8 (87), e0183051 (addendum 2, 140) and 2a4799a4 (addendum 3, 152).
- Addendum 2 was hashed at 19:03 local. The first rhm_train part is 19:07, and fwd2_val starts after 19:03.
- Addendum 3 was hashed at 19:37:52, 69 s after the last fwd2_val part. chain2.sh launched fwd2 train on its own, but its first part was written at 19:42:56, and the thin (C1) runs start at 19:48.
- The order is honest.

**Self-exclusion and the cut.** fwd2.py drops each case fan's edges from its cart on, for every case fan in the bucket.
- The walk at c masks entries by validity: the edge time, or for a list edge the time the person had the key. Rows are masked by admission.
- No negatives are sampled. Ties are seeded.
- Asserts cover m0x and today. The strict cut at s is not asserted. I spot-checked it against an independent `as_of(s)` + `bl.rp3beta` on 6 cases (`critic2/merge7.py`). hit@100 agrees on all 9 targets, and the one reached rank is 2 against 4, consistent with tie order. This check has low power, but nothing contradicts the walk.

**Reruns.** Both are on train uniform fans. Outputs: `out/critic2_merge7_train.parquet`, `critic2/an_merge7.py` and `critic2/tau_rhcb.py`.

## Rulings on critique 1

| # | Issue | Resolved | Why |
| --- | --- | --- | --- |
| 1 | Sibling share confounded with history loss | yes | RHM on train: 55% [51, 59] for rp3 and 61% [57, 65] for RP3*. On val it reproduces my 49% and 59%. RHB and RHC are matched too. |
| 2 | Forward "leak" bundles freshness and horizon | yes | Freshness at s - m0 is +0.47 [+0.27, +0.70] (val +0.08). Later edges, today - s, are +1.83. "62%" and "a seventh" are withdrawn. The new density reading has its own problem (N2). |
| 3 | Deltas against popularity, not the best baseline | yes | Delta is now against merge50, and the tie is stated. The merge's tail was still untuned (N3), but tuning it strengthens the tie. |
| 4 | A1 not shown | yes | Withdrawn. B4 gives +0.44 [-0.29, +1.18]. |
| 5 | Kendall tau RH vs forward missing | yes | Reported: 0.00 over 4 rankers, 0.20 over 5. |
| 6 | Router untested, kill circular | yes | Withdrawn untested. |
| 7 | Omissions (band pop, nDCG, pop tuning, EASE) | no | All are fixed except EASE. ease1000 was Synthesis 2's front-runner and is still not run forward, so "graph models do not beat the baseline" covers the RP3 family only. |
| 8 | Locked kill too lenient | yes | B5: lower bound > 0, a pre-named ranker and cut, a frozen baseline, R@20 beside it. |

## New problems

**N1. RHCB, not forward-only, is what the evidence supports as the selector.**

On 2,131 common train fans, over the four shared rankers:

| Protocol | Order | Tau with forward at s |
| --- | --- | --- |
| RHCB | rp3 > RP3* > own > pop | **1.0** |
| RHM | own > RP3* > rp3 > pop | 0.0 |
| RH | own > RP3* > rp3 > pop | 0.0 |

What flips the order is visible siblings, not the random split itself. RHCB keeps the power the brief chose RH for: rp3 - own is +3.01 [+2.64, +3.39] under RHCB, against +1.32 [+0.63, +2.02] forward.

Forward at s cannot separate rp3 from the merge (±0.7 on 2,236 fans). A cloud tuning run scored only forward will tune on noise.

RHCB still mistimes popularity (pop60m is 0.57), so it cannot judge graph against popularity. The defensible protocol, consistent with the brief's binding steer, is:
- RHCB to pick among graph and content models;
- forward at s to judge them against popularity and the merge.

**N2. "61% density, not future purchases" is not identified.**

The entries missing at s are by definition dated after s. Random thinning to 66% removes a third of all entries, and about a third of those are after-s entries. So the "density" part also holds future content.

What the rows show:
- a random third of the graph is worth +1.11;
- the newest third is worth +1.83;
- after-s entries are worth about 1.6x a random entry.

Whether the s graph is short of pre-s purchases that a contemporaneous crawl would hold is a separate quantity, and it is not measured. Val disagrees: 30% [-30, 80] for rp3.

**N3. The merge's tail window was untuned.** B3 fixed the tail at pop60, while pop7 and pop30 are better. My rerun:

| Comparison | R@100 | R@20 | nDCG@20 |
| --- | --- | --- | --- |
| m50_pop30 (shelf 50, then 30-day pop): level | 3.69 | | |
| m50_pop30 - merge50 | +0.35 [+0.04, +0.65] | | |
| rp3@s - m50_pop30 | +0.17 [-0.59, +0.88] | +0.10 [-0.37, +0.56] | -0.08 [-0.43, +0.24] |
| RP3*@s - m50_pop30 | -0.47 [-1.20, +0.19] | | |

The tie holds, and the unregistered R@20 and nDCG@20 "wins" disappear. I picked the best of 12 on the scored fans, so there is a small winner's-curse bias toward the baseline.

**N4. Direction 2's expected gain is overstated about four-fold, by the report's own rows.**

The crawl does not restore uniform density. It adds the rows of horizon fans, whose page starts after the cut. With their whole today page, which is mostly after-s content and the more valuable kind per C1, those fans add only:
- +0.27 [-0.02, +0.58] to rp3@today;
- +0.25 [-0.07, +0.63] on late cuts.

A gain of about 0.3 sits inside the CI half-width of about ±0.6 that 1,100 late-cut cases give. So the "dead" kill will likely fire whatever the truth is. Even +0.3 would not break the tie with m50_pop30.

Two more problems:
- The stage-1 fan set misses the fans a contemporaneous crawl would actually deepen: heavy buyers whose page partly covers s.
- Its kill is not in prereg.md, although the report says it is "registered with the crawl".

**N5. Popularity at s counts more than the graph at s may.**

pops() reads today's Gt entry times. That includes fans not admitted at s, and list edges by their edge time, not their validity. This favours the baseline only slightly, but the tie is measured against a baseline with more information than the graph.

## Tests demanded

1. RHCB vs forward at s on the full shared set, including the merges, EASE and the 012 port. Adopt RHCB for graph-vs-graph selection if tau stays high.
2. A 0-call upper bound for direction 2: the walk at s with horizon fans' rows unmasked, on late cuts. Crawl only if it gives at least +0.5 with a lower bound > 0.
3. Price the page-horizon depletion directly: for full-page fans, the pre-s entries a crawl at s would hold, against what the graph at s holds.
4. Register direction 2's kill in prereg.md before any call, with its power, or drop it.
5. Tune the merge's tail window jointly with k in the hand-off. The baseline to beat is m50_pop30, not merge50.
6. Run capped EASE on the heavy slot, forward at s, or scope every claim to the RP3 family.
7. Popularity at s restricted to fans admitted at s.

## Would change my mind

- **Strong:** a 0-call horizon-unmasked bound of at least +1 with a lower bound > 0 would make direction 2 worth 8,000 calls.
- **Forward-only:** RHCB disagreeing with forward at s on a larger ranker set (merges, EASE, 012) would make the forward-only selector the right call.
