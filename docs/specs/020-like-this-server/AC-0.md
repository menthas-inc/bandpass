# 020 AC-0: the offline comparison (2026-11-19)

`ml/research/like/server_check.py` on dataset v18 (24.6 M dated purchases, 200,628 fans, 1.30 M albums before the cutoff), cutoff 2026-09-15, horizon 30 days. A case is a val-bucket fan (the person excluded): the seed is their newest album bought before the cutoff that anyone else bought, the targets are the albums they bought in the 30 days after and did not own. The case fan is never in the graph, and every condition starts from the seed alone. 2,000 cases in each bucket of the seed's buyers in the archive. Recall in percent; brackets are paired 95 % intervals. Two runs: the second added the recency variants, the first-page cut and the breakdown of thin seeds. Raw numbers: `ml/research/like/out/server.json` (run 1 in `server-run1.json`).

**This comparison chooses the ranking and measures what the server adds. It does not gate the build** (feature spec AC-0): the wait and the phone are the reasons to build.

## What the server adds

The same ranker (019's walk, penalty 0.2), from the 20 newest buyers with their first pages, which is what a browser has, against all the buyers the archive holds:

| Seed's buyers in the archive | Browser | Server, same walk | Difference @100 |
| --- | --- | --- | --- |
| 20 to 200 (median 70) | 3.77 | 4.92 | +1.15 [+0.61, +1.70] |
| over 200 (median 438) | 4.14 | 6.05 | +1.91 [+1.30, +2.53] |
| under 20 (median 7) | 2.56 | 1.93 | −0.63 [−0.97, −0.32] |

More buyers help, clearly. Under twenty the buyers are the same on both sides, and the server's version is worse for two reasons the second run separates: the whole-crawl popularity penalty (most of it) and reaching back through whole collections instead of a fan's newest hundred purchases (the rest). With the first-page cut and no penalty the server reproduces the browser's number exactly (2.56).

## The rankers, recall@100

| | under 20 | 20 to 200 | over 200 |
| --- | --- | --- | --- |
| Browser: 019 as built | 2.56 | 3.77 | 4.14 |
| Walk, whole collections, penalty 0 | 2.38 | 5.27 | 5.83 |
| Walk, whole collections, penalty 0.2 | 1.93 | 4.92 | 6.05 |
| Walk, whole collections, penalty 0.5 | 1.26 | 1.84 | 3.95 |
| Plain count | 1.72 | 4.63 | 5.08 |
| Cosine | 0.81 | 1.91 | 4.51 |
| Jaccard | 1.02 | 3.68 | 4.87 |
| Walk over each fan's newest 100, penalty 0 | 2.56 | 6.09 | 7.60 |
| Walk over each fan's newest 100, penalty 0.2 | 1.96 | 5.46 | 7.63 |
| Recency-weighted walk (one-year decay), penalty 0.2 | 2.52 | 5.58 | 7.80 |
| **Recency-weighted walk (one-year decay), penalty 0** | **3.06** | **6.46** | **7.80** |
| Recency-weighted, half-year decay, penalty 0.2 | 2.64 | 5.52 | 8.28 |
| Recency-weighted, two-year decay, penalty 0.2 | 2.36 | 5.57 | 7.24 |
| Supplied: 200 newest buyers, floor of 3, penalty 0.2 | 0.80 | 5.21 | 6.50 |
| Popularity in the whole crawl (reference) | 1.13 | 0.65 | 1.25 |

Against the browser, the leader is ahead by +0.50 [+0.16, +0.85], +2.68 [+2.12, +3.27] and +3.66 [+2.99, +4.32]. Against the recency walk with the penalty it is ahead by +0.54 [+0.25, +0.83] and +0.87 [+0.50, +1.27] in the two smaller buckets and level in the largest.

What the numbers say:

- **Recency is the signal.** What a fan bought lately says far more about what fans buy next than their whole collection. 019's "first page only" was a recency filter nobody designed.
- **The popularity penalty costs recall on this measure** below 200 buyers and changes nothing above. This measure rewards predicting purchases, and popular albums are bought more: it cannot say whether a list of less-bought music is the better one to dig through. The person chose 0.2 for 019 by ear.
- **Cosine, Jaccard and a heavy penalty lose** everywhere. A plain count is beaten by every walk.
- **Sampling.** Taking a popular seed's newest 2,000 buyers gives the same result as a hashed sample of them (few seeds are that large), and needs no hash.
- **The supplied path** (200 newest buyers, an album only when three of them bought it) holds up from twenty buyers on; under twenty the floor of three leaves almost nothing, which is the price of the guard.

## How few buyers are worth answering from

Recall@100 by the seed's buyers in the archive, thin bucket only:

| Buyers | Cases | Browser walk | Recency walk (0.2) | Whole-crawl popularity |
| --- | --- | --- | --- | --- |
| 1 to 2 | 378 | 1.52 | 1.78 | 1.34 |
| 3 to 4 | 328 | 2.86 | 2.17 | 1.67 |
| 5 to 9 | 525 | 1.97 | 1.86 | 0.77 |
| 10 to 19 | 769 | 3.34 | 3.49 | 1.06 |

With one or two buyers a list is little better than popularity. From five it is more than twice popularity, and from ten it is close to what seventy buyers give the browser today. The feature spec's rule ("under twenty, no list") would refuse seeds for which 019 gives a useful list.

## The choice (AC-1), and three changes it asks of the spec

By AC-1's rule, the ask-time candidate with the best recall@100 in the middle bucket: **the recency-weighted walk with a one-year decay and no popularity penalty** (6.46; the plain count, the tie-breaker, is 1.83 behind and outside the interval). Each purchase weighs `exp(-age / 365 days)`; a fan's weights are divided by the square root of their sum, as the walk divides by the square root of a fan's purchases.

**The person's call, 2026-11-19: "keep penalty, do the other 2."** The ranking built is the recency-weighted walk with the penalty at 0.2 (5.58 in the middle bucket, 7.80 for popular seeds, 2.52 for thin ones: level with the browser where the browser was ahead, and well ahead elsewhere). Changes 2 and 3 are in the spec. As proposed:

1. **The penalty.** 0 by this measure. Keeping 019's 0.2 costs about 0.9 points for seeds with 20 to 200 buyers and 0.5 for thin ones, nothing for popular seeds, and gives lists that lean less on what everyone bought. A matter of taste the measure cannot settle.
2. **The thin rule.** Answer from five known buyers, not twenty. Under twenty, still ask the device for the buyer list and add the fans the archive has pages for; refuse only when fewer than five are known after that. The guard on supplied buyers is unchanged: they count only as a set of twenty or more, with the floor of three and no counts, so a seed with five to nineteen known buyers and too few supplied ones is answered from the archive's own.
3. **The sample.** A popular seed's newest 2,000 buyers, in place of a hashed sample: the same list all night, no hash, and no worse.

Not done: the half-year decay with no penalty (the half-year decay is ahead by +0.47 [+0.06, +0.90] for popular seeds with the penalty and level elsewhere, so it may be slightly better); the item-to-item EASE reference, which needs its own matrix and by AC-1 could not be chosen; a check that these lists sound right, which only the live pass can give.
