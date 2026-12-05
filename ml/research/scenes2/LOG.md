# Scenes round log

Append-only. One entry an experiment: its bar first, then what ran and what it showed.

## 2026-12-05 · the round opens

The person chose Plan B (`PLANS.md`, round 2) to run first and Plan C after it, inside recs v2. Two rules for this
round, theirs: search by successive halving (one pass over the space, keep the winners, run them again, drop the
losers), not by averaged intervals over many runs; and build for Modal's limits (data built once and reused, short
arms, nothing that a taken-back container starts again from nothing). The plan is `PLAN.md`, the work is `QUEUE.md`.

## 2026-12-05 · tasks 1 to 3: the cut, the measures, the arm

Bar: each module's test red for the right reason first, green after, one mutation caught. `cut.py` (a fan's ten by
G-test splits of the tree), `metrics.py` (lift, band blobs, largest leaf, best-match Jaccard, kept) and `arm.py` (Leiden
leaves by bisection on the resolution, kept once a graph and a resolution; a Leiden tree and a Paris linkage tree; the
sample's mean lift, the person's cut and the kill rules' inputs; a result on disk answers a rerun without the data).
On a planted catalogue of 3 genres by 2 scenes (900 albums), both builders find the six scenes; the linkage tree joins
them into the three genres, the Leiden tree stops at its `top` of 12 and puts all six under the root; mean lift 1.67 for
both (fans who live in one scene). Leaf count is counted over clusters of 5 or more albums on a large graph. Not yet
run on real data: task 4 builds it after the night of 2026-12-06.
