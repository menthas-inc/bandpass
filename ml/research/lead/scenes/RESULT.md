# Scenes: co-purchase communities at three altitudes (2026-10-19)

The person's question: a fan is a blend of a few taste scenes, and sharing one scene with someone says nothing about their others. Code: `scenes.py`, `names.py`, `report.py`. Named results stay in `data/scenes/report.md` on the laptop.

**Method.**
- Albums with 5 or more buyers (178,001 on dataset v4). Subscription deliveries and bundle items (sale_item_type s and i, 296,472 rows) fold into one item per band.
- Each album keeps its 25 nearest by cosine over buyer sets, a buyer weighted by 1/log2(2 + collection size).
- Leiden (RBConfiguration) finds the niche level; the community graph is clustered again for mid, then again for broad, so the levels nest.
- The levels came out at 2,534 niche communities (median 59 albums), 322 mid (median 292) and 96 broad (median 545). Broad stops at 96: the aggregated graph does not coarsen further at any resolution tried.

**A fan's taste.** P(broad) × P(mid | broad) × P(niche | mid) × P(album | niche). Each conditional is the fan's own counts smoothed toward the population's (alpha 2, 5, 5). The last factor is popularity within the niche. Where a fan buys a lot, their niche shares dominate; where they buy little, it falls back toward the broad mix.

**Forward-in-time test.** History before 2026-09-15; targets are albums bought in the 30 days after; 2,000 val-bucket fans; the person excluded; all graph albums ranked.

| Recall@100 | |
| --- | --- |
| Tree (three levels mixed) | 5.14 |
| Niche only | 4.56 |
| Mid only | 3.35 |
| Broad only | 2.58 |
| Popularity | 1.31 |

- Tree minus niche: +0.57 [+0.28, +0.86].
- Tree minus broad: +2.55 [+1.98, +3.17].
- Long histories (72 or more albums): tree minus niche +0.68 [+0.32, +1.07]. Short histories: +0.45 [−0.04, +0.90].
- Mixing altitudes beats any single one, and the gain grows with how much a fan buys.

**On the person (1,218 albums in the graph).** The clusters are coherent by label: house, minimal and dub-techno scenes; UK bass (Livity, Timedance, Ninja Tune); a Warp, Ninja Tune and Gondwana scene; edits. Several niches show 2.6 to 6.2 times the population's share. A fan's collection sorted by the person's tree score puts albums from the person's niches first (`report.md`).

**In the LightGBM ranker (2026-10-19, `local/recs.py`): no gain.** Scenes as of 2026-09-15 (`scenes.py asof`), five features (tree score, its rank, P(broad), P(mid | broad), P(niche | mid)) and the top 200 by tree score as a fourth candidate source; 3,000 val fans at the gate, dataset v4.

| Recall@100 | |
| --- | --- |
| Ranker, no scenes | 11.55 |
| Same, scene candidates added | 11.53 |
| With scene features | 11.29 |
| BLEND | 5.44 |

- Scenes minus no scenes: −0.26 [−0.57, +0.05]. Scene candidates alone: −0.02 [−0.27, +0.25].
- The walk and EASE already carry the co-purchase signal the communities summarise. The ranker stays without them; scenes stay a sort order.

**Not done.**
- Alpha was not tuned, and there is no soft membership (LDA or Poisson factorization, item 3).
