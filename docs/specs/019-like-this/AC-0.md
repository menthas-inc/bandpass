# 019 AC-0: the offline check (2026-11-10)

`ml/research/like/check.py` on dataset v16 (24.8 M purchases, 188 k fans, 1.32 M albums), cutoff 2026-09-15, horizon 30 days, 2,000 val-bucket fans (the person excluded). Seed: the fan's newest album bought before the cutoff with two or more buyers. Targets: albums bought in the 30 days after, not already owned. Every fan's history cut to its newest 100 purchases (the fan first page). Recall in percent; paired bootstrap, 2,000 draws.

| Recall | @20 | @100 |
| --- | --- | --- |
| Warm (5,000 fans sharing most with the fan): walk β 0.2 | 1.43 | 3.78 |
| Warm: walk β 0.25 | 1.41 | 3.48 |
| Warm: popularity in those 5,000 fans | 1.58 | **4.91** |
| Warm: popularity in the whole crawl | 0.27 | 1.13 |
| Cold (the seed's 20 newest buyers): walk β 0.2 | 1.09 | 3.32 |
| Cold: walk β 0.25 | 1.09 | 3.27 |
| Cold: what those 20 bought, by count | 1.20 | 3.28 |
| Cold: popularity in the whole crawl, over what they bought | 0.52 | 2.24 |

| Paired, walk minus the better popularity | |
| --- | --- |
| Warm β 0.2 @100 | −1.13 [−1.90, −0.37] |
| Warm β 0.2 @20 | −0.15 [−0.64, +0.31] |
| Cold β 0.2 @100 | +0.04 [−0.30, +0.39] |
| Cold β 0.2 @20 | −0.11 [−0.34, +0.08] |

## Verdict

**The gate as written fails:** the walk does not beat popularity with a lower bound above zero at either size.

What the numbers say, read carefully:

- **The warm baseline is not a seed baseline.** Its 5,000 fans are chosen by the case fan's whole history, so popularity among them is a recommender for that fan, built from far more than one seed. It predicts the fan's next purchases better than any one-seed method could; Like this never has that information. This was a flaw in the check's design, not evidence against the walk.
- **Cold is the fair comparison.** Among the seed's own buyers, the walk ties a plain count of what they bought (3.32 against 3.28 at 100). Both are well above global popularity (2.24, unpaired), so the seed's buyers carry real signal, and the walk's degree normalisation adds nothing measurable over counting.
- **β:** 0.2 is at least as good as 0.25 everywhere. Use 0.2 if built.
- **The proxy is weak for "similar."** A fan's next purchases after one album measure "what this fan buys next," not "what sounds like this." The ~3 % recall at 100 is what a one-item seed can predict of a whole person's month.

Not done: a paired test of cold walk against global popularity (the rows were not kept), and a seed-only warm condition (the person's real neighbourhood with an unrelated fan's seed).

## The person's call (2026-11-10)

Continue, with the walk at β 0.2. The cold seed's tie with counting and its lead over global popularity are enough to build on; the live pass is the real test. AC-12's read stays.
