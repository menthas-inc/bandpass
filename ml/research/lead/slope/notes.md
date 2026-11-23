# The crawl at 200,000 fans: what still pays (lead, 2026-11-20)

The question: now that the background crawl has paged about 217,000 fans (round 3 measured 3,300 to 39,000), is it
still fetching the right things? 0 calls. Inputs: every stored collection page in `crawl.db` (420,874 pages, read once
for yields), the planner's `log.csv`, and dataset release v18 (201,649 paged fans, 29.7 M fan-album edges) for the replay.

## Where the calls went (all stored collection pages)

| Call | Pages | New items a page | Items held by 5+ fans | Bought in the year before the read |
|---|---|---|---|---|
| Depth (older pages of read fans) | 169,257 (40%) | 5.9 | 88% | 8% |
| Ring 2 first pages | 57,508 | 5.5 (3.9 in the week of 11-17) | 86% | 39% |
| Ring 1 first pages (R1U, R1O) | 96,889 | 9.7 | 82% | 28% |
| First pages read again | 10,387 | 0.0 | | |

- Depth was meant to be 25% of each cycle and FINAL.md recommended 0; it took 60 to 90% of the calls from 10-28 to
  11-03, when the share lever was raised.
- Refresh never ran: it came after the frontier, and the frontier never ran dry. The 10,387 repeats were duplicate reads
  minutes apart (median gap 15 minutes), not refreshes. On 2026-11-20, 44% of first pages were over 30 days old.
- Ring 1 is used up (48 fans left). R1U and R1O brought the same yield (9.8 and 9.7 new items a page); K9 was never
  scored and is now moot.
- Ring 2's yield halved since 10-19 (7.7 to 3.9 new items a page; items on 5+ collections 77% to 48%). No buyer list
  has been read since 10-19, so the frontier (about 69,000 fans) only shrinks.
- 22% of paged fans bought nothing in the year before their page was read.

## What a refresh finds

Each fan's first page, as it would have looked 30 days before it was read, against the purchases of those 30 days
(215,629 fans; fans with nothing older than 30 days left out, 863):

- A fan bought 3.9 items a month on average; 35% bought something.
- The rate (purchases on the page in the year before it was read, or over the span a full page covers) predicts the
  next month: the top 20% of fans by rate made 62% of the purchases, the top 40% 83%. Calibration by rate band:
  predicted 0.37 / 1.77 / 5.34 / 20.3 against actual 0.81 / 2.25 / 5.21 / 15.5.
- On the planner's state of 2026-11-20 (with rates seeded from v18): 40,650 first pages are expected to miss 4 or more
  purchases, 433,000 in all, about 10.7 a call (not comparable with the table's 3.9 for ring 2, which counts items new to the
  whole archive: see Live, below). Steady state, refreshing a page once 4 are
  expected: about 3,000 calls a day.

## The replay (run.py, analyse.py)

RP3\* (alpha 0.5, beta 0.25) minus the better popularity, R@100, nested hash fractions of every paged fan (ego=False),
case fans always kept, case-bootstrapped intervals. Two more graphs at full size: each fan's newest 100 purchases only
(a first-page proxy: the graph without what depth adds) and fans with a purchase in the year before the origin only.

### RH (929 uniform val fans; baseline all-time popularity)

| Fans | RP3\* minus pop |
|---|---|
| 3,975 | +7.11 |
| 7,132 | +8.45 |
| 13,340 | +10.19 |
| 25,933 | +11.45 |
| 51,041 | +13.21 |
| 101,405 | +14.14 |
| 201,649 | +14.72 |

- Per doubling over all: +1.40 [+1.21, +1.58], as round 3 found (+1.48).
- It flattens: 26k to 51k +1.80 [+1.31, +2.35], 51k to 101k +0.94 [+0.59, +1.35], 101k to 202k +0.59 [+0.13, +1.03].
  Over the upper three fractions +0.77 [+0.50, +1.05].
- Newest 100 a fan minus the full graph: **+0.87 [+0.42, +1.35]**. Half the edges, and better: what depth adds lowers
  the walk.
- Active fans only minus the full graph: -0.56 [-0.96, -0.12]. Dormant fans' pages still help as they are; they only do
  not need reading again.

### TC (uniform train and val fans, carts in the 30 days after the cutoff; baseline 60-day popularity)

Cutoff 2026-05-01 (2,591 cases), R@100: 60-day popularity about 1.98% at every size.

| Fans | RP3\* |
|---|---|
| 4,364 | 1.76% |
| 7,421 | 1.74% |
| 13,432 | 1.89% |
| 25,639 | 2.03% |
| 49,960 | 2.37% |
| 98,776 | 2.47% |
| 195,927 | 2.72% |
| newest 100 a fan | **3.50%** |
| active fans only | 2.82% |

All three cutoffs (2026-05-01, 07-01, 09-01; 7,309 cases), RP3\* minus 60-day popularity, pooled (fan counts are the
May graph's; the other two are within 3%):

| Fans | RP3\* minus pop60 |
|---|---|
| 4,364 | +0.03 |
| 7,421 | +0.09 |
| 13,432 | +0.17 |
| 25,639 | +0.28 |
| 49,960 | +0.51 |
| 98,776 | +0.61 |
| 195,927 | +0.67 |

- Per doubling over all: +0.13 [+0.08, +0.17] (round 3: +0.33 between 3,300 and 39,000). Over the upper three
  fractions +0.08 [-0.01, +0.17]; the last doubling +0.06 [-0.09, +0.21]. K10 (the TC slope fails if its upper bound is
  below +0.1) does not fire, but forward in time new fans now buy little.
- Newest 100 a fan minus the full graph: **+0.69 [+0.51, +0.88]**, the same direction as RH.
- Active fans only minus the full graph: +0.07 [+0.01, +0.13], against -0.56 under RH. The protocols disagree; no
  crawl choice turns on it.

## What follows for the crawl (applied 2026-11-20, docs/tech/decisions.md)

- Depth to 0: older purchases lower the walk under both protocols, and they cost 40% of the calls.
- Refresh first, by expected new purchases (`REFRESH_MIN` 4), not after the frontier.
- One ring-1 arm: ring 1 is used up.
- New fans keep a place behind refresh, a small one: RH flattens above 100,000 fans and TC adds +0.06 [-0.09, +0.21]
  for the last doubling. A new frontier source (buyer lists) is not worth building for ranking alone.
- For the rankers, not the crawl: a training graph cut to each fan's newest 100 purchases scored better under both
  protocols. Worth a test in the nightly before trusting it.

## Live, three days on (2026-11-23, live_check.py, snapshot crawl-20261123T090902)

- 45,139 refreshes answered of 46,008 picked, no fan twice, the youngest page 30.0 days old: 534,769 items the fan's last
  page did not show (11.85 a call, median 5, 28% brought none), 530,413 of them dated after that page was read. The backlog
  is done: 2 pages were due and not yet asked on 2026-11-23.
- By predicted yield: 4 -> 4.3, 5.5 -> 5.4, 8.6 -> 12.6, 14.7 -> 13.2, 27.7 -> 24.5, 56 -> 43.8, 100 -> 77.2.
- 389 refreshes (0.9%) were 100 new items out of 100: purchases older than those may be missing. Nothing reads them, with depth at 0.
- **The comparison of 11-20 was in two units.** Ring 2's 3.9 "new items" are items no page had shown before; the refresh's
  10.7 are purchases new to the fan. In purchases new to the fan: a refresh 11.85, a ring-2 page 55.1 (1,106 sampled), of which
  2.35 from the last 35 days and 18.8 from the last year. Refresh first is right for recency only; whether recent purchases
  of known fans help the ranker more than new fans has not been replayed.
