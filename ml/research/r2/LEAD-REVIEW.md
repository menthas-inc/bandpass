# The lead's review between rounds 2 and 3 (2026-10-18)

The person asked for a pause before round 3:
- what the data now supports;
- what to crawl in the background;
- an honest critique of how this research has been run.

Round 3's agents read this file before they start. It binds as the brief does.

## 1. The data now

Pin `ml/data/snapshots/crawl-20261018T041843.db`. The live database is 4.7 GB, 4 GB of it raw collection pages.

| | Round 0 (20-item export) | Now |
| --- | --- | --- |
| Fans with a page | 5,001 | 15,985 (632 with two or more pages) |
| Fan-album edges | 100,009 | 1,398,971 (87.5 per fan) |
| Albums (folded) | about 55,000 | 349,658 |
| Albums held by one fan | 79.5% | 54.3% |
| Albums held by 5+ fans | about 2% | 17.7% (61,871) |
| 10-core of the fan-album graph | none | 14,755 fans × 28,037 albums, 729,070 edges |
| Bands with 3+ fans | small | 33,811 |
| Labels with 3+ fans | 235 labels in all | 4,378 |
| Albums with a label id | 0.7% | 19.7% |
| Buyer lists held | 3,280, undated | 1,875 with `mod_date` (plus the person's) |

What this changes:
- **There is now a genuinely dense core.**
  - Matrix factorisation (iALS), LightGCN, heterogeneous GNNs and EASE (on the 10-core, about 28,000 items) are feasible and should be run.
  - Round 1's "graph methods have nothing to work with" no longer holds.
- **Purchases skew recent.** 60% of page edges are from 2026, because a page is a fan's newest 100.
  - Histories are recency-truncated.
  - Any temporal or sequence claim must say so.
  - Deeper history comes from buyer lists (`mod_date`) and second pages.
- **Labels are now usable** at band and label level for about 4,000 labels. Genre remains near-useless in ego.
- **Selection.** 11,001 of the pages (bg-round0) were chosen by overlap with the person.
  - Comparisons use the known-pi populations: uniform holdout, R0, ooe and the synthesis designs.
  - Training may use everything.

## 2. The background crawl, now running

`ml/policies/ring/run.py` (v0, the lead's) runs at priority -1, below every agent probe and every synthesis crawl. It densifies around the person, ring by ring, with no discover:
- **Buyer lists first.** A release is worth (graph fans holding it) × (the share of its list one call covers). That favours complete, mid-sized lists inside the neighbourhood, which close loops and add purchases older than fans' 100-item pages. It deliberately avoids the popular centre, whose first page is mostly strangers.
- **Pages for recurring new fans.** A new fan is worth the number of held buyer lists they appear on.
- **Scale:** 76,198 lists and 24,606 recurring fans qualify. The queue is fed 300 at a time.
- **Logging:** every pick is logged with its reward and rank in `ml/data/policies/ring/log.csv`. STOP file and daily ceiling per the brief's contract.

v0 is not evaluated. Round 3's density direction replays it against alternatives and owns v1. Next in line, if it earns its place:
- second pages for the 10-core's fans (depth, about 15,000 calls), mainly for the dataset;
- wishlists for holdout fans (Synthesis 2 has begun with 389).

## 3. Critique of how this research has been run

The person was right to push back. In order of damage:

1. **I made the person the primary evaluation.** The plan review recommended it and I adopted it, on about 10 to 16 carts a year from one DJ who buys mostly through Bandcamp's own feed. Every interval included zero. The one signal that stood out (followed bands' new releases) was the feed's exposure, not a ranker's quality. That framing cost round 1.
2. **I let "popularity beats learned models" stand too long.** It rested on the person's carts and on a strict time cutoff that hands recency to popularity. Round 2's re-score shows the opposite under a random holdout:
   - graph rankers beat popularity by 7 to 9 points of R@100 on random fans;
   - under the cutoff they tie;
   - the two protocols disagree mainly through release timing (popularity wins the first 60 days, the graph wins catalog).
3. **The strict point-in-time protocol starved the data.** It ignored that discovery and purchase are decoupled (wishlist, then batch buy). The person had to ask for the relaxation.
4. **I shipped a training bug in my own 012 model** (`learned.ts` `rowsFor` appends training targets the 400-row cut missed, line 244). The model learned that a low walk score marks a target. That bug made "012 loses to popularity" look like a finding about learned models when it was a finding about my code. The fixed 012 ties EASE and RP3.
5. **I chose the background crawl by overlap with the person.** That leaked the person's future purchases into 11,001 pages and biased the sample toward the person. Fans should have been chosen by a design with logged probabilities from the start.
6. **I steered toward discovery around the person's taste before the data could support graph methods,** then read thin results as "graph methods don't work". Density was the missing variable. It is now measurable, and round 3 measures its elasticity.
7. **Process:**
   - critics enforced protocols that I later changed, so some round-1 kills were judged by rules no longer binding;
   - reports exist only as structured output because report files were refused;
   - Synthesis 2's structured result was lost when I paused the run (its file is complete; this review replaces its round-3 briefs).

What we keep:
- the leakage discipline (fan-level separation, the locked bucket, controls);
- pre-registration;
- the two-critique loop, which caught real confounds;
- paired deltas and elasticity as the headline.

## 4. Round 3, as changed by this review

Six directions:

| Kind | Direction | Main change |
| --- | --- | --- |
| exploit | age-route | from Synthesis 2 |
| exploit | fix-012 | from Synthesis 2, measurement only; the extension's code fix is a separate product task |
| exploit | dataset | new, replaces online-log; the dataset is a deliverable in its own right |
| explore | embed | iALS, LightGCN, heterogeneous GNN and PPR on the dense core |
| explore | density | elasticity of graph gain per unit of density; owns the background crawler v1 |
| adversarial | break-graph | from Synthesis 2 |

online-log is dropped for this round. The A/A design from round 2's trial direction stands and goes into the final report as is.

Shared rules:
- Random holdout (RH) primary, RHC beside it, TC to confirm, Kendall tau between them.
- Populations: uniform, R0 and ooe apart, weighted 1/pi. val for selection, train-bucket uniform for confirmation, the locked bucket never. The person diagnostic only.
- Paired deltas against the best of EASE (lambda 1000), RP3 (b 0 and 0.25), the fixed 012 and pop60m.
- Report elasticity: per added call, per unit of density, per extra item in a fan's history.
- Reuse `ml/research/r2/synthesis/rescore.py` (`score_all` and its case builders) as the shared harness.
