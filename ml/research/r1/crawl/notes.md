# r1-crawl notes: what to crawl, as value of information per call for the person's ranking

## 2026-10-17, start

Read: BRIEF.md, r0/SYNTHESIS.md, replay prereg (amendments 1-4), replay notes, both replay critiques, critic 2's testbed
replay_rank.py, designval.py, sim.py, snapworld.py, replay_ek.py, inclusion.py, testbed replay2.py, harness/bg_round0.py,
synthesis/make_plan.py. Pinned snapshot crawl-20261017T184704.

Queue at start (api/state): synthesis-r0 3,716 of 3,983 still queued, bg-round0 9,123 queued, ~50 calls/min. So the
synthesis data (H14 exact picks, the 800 off-world design pages, band_details, tralbum_details) lands in about 75-80 min.
Everything zero-call runs first on the pinned snapshot; the H14/H15 part waits for an exploration snapshot.

### Framing

The decision: which call to make next. Its value is the expected change in the person's R@100 under the ranker we ship
(not reach). Round 0 says the person's paired R@100 has a minimum detectable difference of about 3-4 points (H13
intervals ~ +-3 on 9 origins) and the ceiling converts to recall at ~0.1 (testbed critic 2). So any crawl effect that
works only through reach needs ~30+ ceiling points to be visible on the person: the person cannot judge reach-only
schedules at feasible budgets. The mechanism by which a crawl moves a ranking is different: popularity counted over the
crawled fans is a user-kNN whose neighbourhood is the crawl. Which fans you page is a choice of neighbours; a crawl moves
popularity's top 100 by changing composition, not by adding reach. Test that directly (volume null at equal fan count).

### Papers and why they matter

- Frazier, Powell, Dayanik, A knowledge-gradient policy for sequential information collection, SIAM J. Control Optim.
  2008; correlated KG, INFORMS JoC 2009. Value a measurement by the expected one-step improvement of the final decision.
  Here the decision is the top-100 list and the measurement a page; KG is the right object, but it needs a belief model
  over the person's targets, which ~10 carts cannot fit. Used as the frame, estimated empirically (marginal R@100 per
  call from replays), not as a Bayesian policy.
- Ghorbani and Zou, Data Shapley, ICML 2019; Ghorbani, Kim, Zou, Distributional Shapley, ICML 2020. Marginal
  contribution of a datum to a model's metric, averaged over subset sizes. A page's value to the person's ranking is a
  data valuation problem; distributional Shapley is the version that values a datum drawn from a population (our frontier).
  Used for the composition-vs-volume decomposition (rule vs random fans at equal count).
- Howard, Ramdas, McAuliffe, Sekhon, Time-uniform, nonparametric, nonasymptotic confidence sequences, Ann. Stat. 2021.
  A stopping rule that peeks after every batch needs anytime-valid intervals, not a fixed-n bootstrap. With 9-10 origins
  the honest version is a futility rule on a pre-set grid of budgets with a Bonferroni split (a crude confidence sequence).
- Murai et al., Selective Harvesting over Networks, DMKD 2018 (from r0): a model trained on what the crawl chose gets
  tunnel vision. Relevant to the bg-round0 recency order and to any learned reward.
5f4b2228757be149cbe39fcafafb66350f6475e7c506d1218c04081387a67cc0  prereg.md
899bdef0a9a07ba3dc385cd582818ce30c4455f7897e3d174da9107cf9a7f1e2  prereg.md

## 2026-10-17, H14a (0 calls, out/h14a.md)

Picks reproduce exactly on the pinned snapshot (check_replay.py: pages and fetched lists equal designval's for three
rule/seed/origin cells at all budgets), so the pickle is valid on 184704.
- The thinned graphs are tiny: 15-241 fans, ceilings 0.5-14%, and the whole pre-ship result rests on 0-3 hits per origin
  (shipped 5 hits summed over 9 origins and 2 seeds at 1,000 calls). The test is underpowered by construction.
- Prereg verdict (pop60, 1,000 calls, 97.5% origin-level): lists150 - shipped +0.94 [-0.21, +2.15], pages-first -
  shipped +0.41 [+0.00, +1.23]: no benefit (a 0.00 bound does not count). Harm: none (no interval below zero; 2,000-call
  points -0.23 and -0.42, not <= -1 at both). As predicted.
- EASE (secondary, same pages as critic 2, not independent): lists150 - shipped positive at all budgets (+1.31 [0.56,
  2.07] at 1,000). Volume null: lists150 - null +0.74 [0.35, 1.15] under EASE; nothing under pop60.
- Chance: pop60 is exactly invariant to the shuffle (as it must be); RP3 on the shuffle is not below real.
- H16 futility: the marginal gain intervals are wide; lists150's 1,000->2,000 step is -0.10 [-0.88, +0.47] per 1,000
  calls, upper bound below the 0.5 futility bound: on the thinned sample lists150 would stop at 1,000. Everything else
  continues (cannot stop on evidence).

## Order test (0 calls, exploratory, out/order.md)

Within the world sample nearly every fan is admissible and s_T >= 5 (it is the top 5,000), so this says nothing about
bg-round0's new fans directly. On reach, recent is below random (point, interval includes zero), core is best (but
partly mechanical: the 20-item page is the head of the 100-item page). Restricting to fans whose whole collection fits on
the page (~39 per origin) flips recent to positive: some of "recent is worse than random" (testbed H9) is page
truncation (critic 2's issue 6): an active fan's newest 100 items crowd out everything before T.
On R@100 (pop60, N = 100 / 200 pages): shared beats random (+1.59 [0.17, 3.42], +1.56 [0.41, 2.77]); recent too at 200;
core does not, despite the best ceiling. Ceiling order and R@100 order disagree. Preregistered as H18/H19 (amendment 1)
for the fresh synthesis-r0 fans.

## Probe (300 calls, out/probe.md)

- Wishlists: 110 of 200 empty or private; 72 at 100 items. 1.61 album targets per 100 calls vs 3.61 for the same fans'
  pages: wishlist - page -2.00 [-4.22, -0.11] per 100 calls. 1.50 of the 1.61 are not on the page (new reach), but per
  call it loses. Not worth a call by itself; worth it only for fans whose page is already fetched and who are close.
- Followed bands: 94 of 100 at the 100 cap. 9.56 band targets per 100 calls vs 7.44 for the pages of the same fans:
  +2.11 [0.78, 3.67]; 5.22 of them not on the page. At the band unit a follow list beats a page per call (reach only).
- fav_track_title, featured_track_id and why are null on all 339,352 buyer-list memberships: the signal does not exist
  in this endpoint. Reviews: 1,129 across 2,211 lists (text only, first page).

## The call curve, pinned snapshot (out/curve-crawl-20261017T184704.md)

- "shared" over all held pages looks strong (pop60 R@100 4.54 at 500 pages vs random 1.08; +3.46 [1.18, 5.90]).
- It is a selection leak. Held pages beyond the world sample were fetched by bg-round0 in descending *current* overlap,
  which counts the person's later purchases. The selection-clean contrast inside the world sample (shared-ws - random,
  same pool) is +0.09 [-1.23, +1.52] at 250 and -0.08 [-1.34, +1.34] at 500 pages. Only N = 125 shows +1.89 [0.18, 3.83].
  Lesson for every later round: any evaluation on bg-round0 pages is optimistic for overlap-ordered policies.
- The order test's +1.59 / +1.56 at N = 100 / 200 used a different tie-break hash; with s_T integer ties the top N
  changes membership, and the effect does not survive the change of hash at 250. Treat composition as noise-level at
  moderate N on the world sample; H18 on fresh fans decides.
- Futility: random pop60 250 -> 500: -0.58 [-1.75, +0.00] per 1,000 calls, upper bound under 0.5: stop. shared-ws
  250 -> 500: -1.28 [-3.03, +0.00]: stop. On the person's pop60 R@100 the page curve is flat past ~250 random graph pages
  (N pages = N calls; no scaling) while the ceiling keeps climbing ~40 points per 1,000.

## Exploration snapshot crawl-20261017T194849 (synthesis-r0's 1,291 pages landed; band_details and tralbum_details not yet)

- **H14 is incomplete and cannot decide yet.** 1,350 distinct exact picks are graph fans sitting in bg-round0's queue
  (priority -1), not in synthesis-r0 (make_plan netted them out as "covered by bg-round0"). Pages held per rule at 1,000
  calls: shipped 472/687, pages-first 1,240/2,208, lists150 1,493/2,504; the missing share differs by rule (27-45%), so
  the partial comparison is biased. Partial reading (pop60, album, 2 pre-ship origins, evalkit interval): lists150 -
  shipped +1.44 [-1.56, +4.69], pages-first - shipped +1.97 [-1.56, +5.92] at 1,000; track pop120 +0.00 and +0.64; no
  harm. Ceiling +20.3 and +9.3. Completes when bg-round0 finishes its graph fans (~3,100 pages ahead of them, about 2-3 h).
- **H15 partial:** exact lists150 - shipped +9.8 hits per 100 calls vs the design estimate +16.2 [11.9, 21.4]: outside
  (but the exact side is missing 40% of lists150's picks, so it is a lower bound); pages-first +4.9 inside [4.7, 14.8].
- **lists150 vs pages-first (offval.py):** off-world picks valued by sampled fans, as asked; but only 1-17% of picks
  fall in the off-world frame. 39-45% are graph fans still in bg-round0's queue, valued by the world sample's as-of band
  mean (a design-based mean over a random 1/5 of graph fans, not r0's off-world band fallback). lists150 - pages-first
  +6.3 [2.7, 11.7] at 1,000 and +5.8 [2.5, 10.2] at 2,000 per 100 calls, origin-level: identified on reach. Not killed.
- **H18 (fresh off-world fans):** shared - random pop60 R@100 +0.67 [-0.22, +2.30] at N = 100 (primary, includes zero),
  +1.92 [0.39, 3.91] at N = 200. Not killed (the kill needed both). But arm s_T is 5-6 vs 1.8 for random, and the
  ceiling also rises: this is high- against low-overlap fans, which reach alone could explain; R@100 levels are 0.3-2.2%.
- **H19:** stratified tau between ceiling order and R@100 order over 33 equal-budget pairs = 0.33. Not < 0.33 as
  predicted, not >= 0.6. Reach is a weak, positive proxy for the person's ranking.
- breadth.py: EASE dropped after the first run took over 30 min on a shared CPU (pop60 is the named ranker); not a result change, no result had been read.

## Breadth (H20, out/breadth.md) and the exploration curve

- H20 not killed: strict pop60 R@100 rises from 0.57 (1,000 random graph fans) to 2.65 (all 5,000): +2.08 [+0.02, +4.64]
  total, about 0.52 R@100 points per 1,000 page calls, at the futility bound. Non-strict +2.44 [0.46, 4.82].
- The curve is not concave: 0.32 / 0.55 / 0.57 / 0.87 / 1.20 / 2.65 at 250 / 500 / 1,000 / 2,000 / 3,500 / 5,000.
  The preregistered myopic futility rule says stop at 2,000 -> 3,500 (+0.22 [0.03, 0.48] per 1,000) and would have
  missed the largest step (3,500 -> 5,000, +0.97 [-0.04, 2.26] per 1,000). This is the knowledge-gradient myopia
  problem (Frazier, Powell and Dayanik: KG undervalues measurements whose value only shows in batches; KG(*) fixes it
  by valuing the best batch size). A popularity top-100 has threshold effects: a target enters only when its count
  passes the 100th count. The stopping rule must look ahead (judge the next doubling), not the next step.
- Exploration curve (194849): "shared" over held pages stalls at 4.5-4.8 from 500 to 3,000 pages (leaky; see above).

## band_details (synthesis-r0's 1,005 answers, snapshot 200715; out/bandvoi2.md)

At equal calls (mean 743 per origin, one per owned band), owned-band discographies reach 29% of album targets (37% if
refreshed before the purchase) against 27% for the same number of random world-sample pages: +2.80 [-7.76, +14.13]
reach. H17(c)'s 3x prediction fails; its kill (<= pages) is not met on the point. A naive own-band ranker (band
affinity, then newest) scores R@100 0 at every origin: 21k-36k candidates, the ranking is the whole problem (r1-supply).

## PPS (exploratory, out/pps.md)

Sampling pages with probability proportional to shared (or shared squared) on the fresh off-world frame keeps only
19-28% of the deterministic shared order's R@100 gain over uniform (the frame is 64% overlap-1 buyers). So the design
for the background crawler is a census above the threshold plus uniform random slots below it, not PPS.

## The policy module (policy/run.py, not started)

Dry run on 200735: 117,536 list buyers, 3,870 paged; the next 300 = 240 census + 60 random; the first census fans share
87-112 items with the person, are not in the export graph, and sit in bg-round0's queue behind ~3,100 lower-overlap
graph fans and behind its newest-first order. 15,230 of 17,638 buyers with 5+ shared items are unpaged.
Bug fixed on the way: shared counts must dedupe (fan, item) across repeated list answers.

## End
report.md could not be written (the harness refuses report files from subagents); the report is the structured output.

## 2026-10-17 16:53, round 1 revision after critique-1

Prereg amendment 4 appended before any new run: sha256 358f69eb...6743 (prereg.md at 16:53).
Accepted: H20 is killed on an adequate anchor (critic 1, 20 subsets: +1.77 [-0.05, +4.01]).
Queue at revision start: bg-round0 still 9,123 queued (none run since the first pass), synthesis-r0 1,295 tralbum_details.
So the H14 exact picks still wait on data collection; everything below is 0 calls on held data. Load average ~290 on 10
CPUs (shared machine): compute is the constraint, not calls.
Runs use docker directly with -e SNAP (ml/bin/py does not pass SNAP; critic's minor point is right).

### H24 (r2/replay_cr.py h24, out/replay_cr.md, pinned 184704)
census-random replayed on designval's open population (lists150's 150-list phase, then 4 census : 1 Bernoulli-0.2
random below 5), designval estimator, origin-level 95%, pre-ship. Against shipped: +1.63 [+0.53, +2.96], +1.30
[+0.28, +2.63], +1.42 [+0.24, +2.80] hits per 100 calls at 500 / 1,000 / 2,000. Not harmful; beats shipped on reach.
Against lists150: -0.14 [-0.69, +0.44], -1.23 [-2.18, -0.42], -1.37 [-3.76, +0.68]: the random fifth (and the 5 vs 2
threshold) costs about a third of lists150's reach gain over shipped at 1,000. Thinned pop60 R@100: every comparison
includes zero (as H14a). Bugs on the way: designval reads its unit from argv (set dv.UNIT); pandas groupby-apply drops
the group columns (report rewritten from the rows csv; the page-level interval is not reported).
### H25 first run discarded
Two bugs: (1) my two policies' prefixes were sliced from an already-sliced list (closure over L, P), so they stopped at
82 pages; (2) the k-core and 2+ album counts included the person's own albums, which list memberships make dense, so a
list-heavy rule (shipped: 3 lists per page) looked densest. Rerun with non-owned measures (n_*) beside the raw ones.

### H25 (rerun; out/replay_cr.md), frozen export universe, 20-item pages, pre-ship, origin-level 95%
- density-greedy - shipped at 1,000 calls: non-owned 2-core +49.3 [+21.3, +97.9] albums, 3-core +8.1, 5-core +6.6,
  edges per node +0.39; person's R@100 pop60 +0.27 [-0.80, +1.30], RP3 +0.05 [-0.17, +0.31]. Prereg: density up, R@100
  not above zero -> the density reward is **rejected as a crawl objective**.
- Raw (owned-inclusive) k-cores and the 4-cycles through the person measure list reading, not page choice: shipped reads
  3 lists per page and wins them by far (cyc4 44k vs 4-6k). Not a density signal for recommendations.
- Popular centre: mean full-graph degree of the non-owned... (2-core of all albums) shipped 3.8, uniform 4.3, lists150
  8.4, density-greedy 12.8, census-random 14.3 at 1,000. Overlap and density orders both pull toward better-known albums.
- Exploratory (not the preregistered primary): density-greedy - census-random at 1,000: 2-core +21.0 [+10.0, +38.2],
  pop60 +0.73 [+0.11, +1.42], RP3 +0.26 [+0.00, +0.55].
- Levels are tiny (R@100 0.1-1.1%, ceilings 1-10%): 20-item pages as of 2024-2026 origins mostly postdate T. Weak power.
- census-random stops at ~890 pages on this universe (150 lists, graph fans only, Bernoulli 0.2 below 5): candidates
  run out, not budget.

### H21 + H22 (r2/breadth2.py, out/breadth2.md), pinned 184704, strict, pre-ship, 20 subsets per N
- pop60 reproduces critic 1: 1k anchor 0.88 (SD 0.53); 1k -> 5k +1.77 [-0.07, +4.02]. Still killed.
- **RP3: 1k -> 5k +1.86 [+0.36, +3.42] two-level, 97.5% [+0.16, +3.67]; LOO min +1.37; micro +2.30 [+0.64, +3.60]
  (12 vs 4.5 hits of 326).** All three preregistered conditions met: breadth pays under RP3. Gains spread over 5
  origins (o0, o5-o8), not pop60's two. Per 1,000 calls about 0.47 points, flattening: 2k->5k +1.08 [+0.17, +2.18],
  3.5k->5k +0.67 [+0.02, +1.75].
- EASE: +0.78 [-0.37, +2.08]; flat past 2k (1.69 -> 2.08). Does not confirm.
- **H22 depth reverses my round-1 claim.** Strict, same 980 fans, 100-item - 20-item: EASE +1.47 [+0.31, +2.98]
  (97.5% [+0.17, +3.24]), RP3 +1.38 [-0.45, +3.18], pop60 -0.51 [-1.52, +0.00]. Non-strict RP3 +1.79 [+0.44, +3.27].
  "Depth only raises the ceiling" was a pop60 artefact (critic 1's major issue 1 was right). Note the comparison is
  page size at one call per fan (free since 2026-10-14), not a second page or a whole collection (untested).

### Chance control under RP3 for H21 (r2/chance.py, out/chance-rp3.md; added after H21, a control, not a decision)
Edges dealt to random fans (degrees kept). 5,001 fans: real 3.11, shuffled 2.11, real - shuffled +1.00 [+0.00, +2.71].
1k (5 subsets) real 1.30, shuffled 0.70. Gain 1k->5k: real +1.81 [+0.46, +3.19], **shuffled +1.41 [+0.24, +2.63]**.
So most of RP3's breadth gain survives the shuffle: it comes from better counts (degrees) as more fans are counted,
not from co-purchase structure. RP3 here has beta 0 (no popularity penalty), so it is popularity-heavy. The structure
adds about +1.0 at 5k, not distinguishable from zero. Breadth is still "more fans counted", now under a ranker that
counts all pre-T purchases (not 60 days).

### Chance control for H22 (r2/chance_depth.py, out/chance-depth.md)
100 - 20 under shuffled edges: EASE +1.32 [+0.17, +2.74] (real +1.47), RP3 +1.61 [+0.31, +3.25] (real +1.38).
Real - shuffled at 100-item: EASE -0.03 [-0.52, +0.44], RP3 +0.15 [+0.00, +0.46]. The depth gain is a count effect too.
Reading: both levers work by giving an all-time counting ranker more purchases dated before T. Co-purchase structure
is not detectable at the person level at these sizes. Confound: as of a 2024 origin, a fan's newest 20 items mostly
postdate T and vanish, while the 100-item page reaches back past T; in production (T = now) the newest 20 are all
current. So part of H22 is the as-of evaluation's page truncation, not a production effect. Untested: a second page.

### H23 (r2/nextpop.py, out/nextpop.md), snapshot 194849, admissibility s_T >= 5, 10 draws
m = 75-155 offworld-5+ fans admissible per origin (mean s_T 6.2 vs the graph's world-sample fans 14.2).
B - A (swap m graph pages for m next-population pages at ~5k fans): pop60 +0.87 [-0.31, +2.47], RP3 -0.18 [-0.46, +0.00],
EASE -0.16 [-0.78, +0.26]. B - base (marginal value of the next pages): pop60 +1.04 [-0.03, +2.61], RP3 -0.09
[-0.33, +0.06], EASE +0.00 [-0.21, +0.24]. A - base (graph pages): +0.17 / +0.09 / +0.16, all at or near zero.
Reach per 100 pages: next 3.40 vs graph 3.87, -0.46 [-2.38, +1.38].
Prereg verdict: B - base includes zero for all three, but no B - A interval lies below zero (RP3's upper bound is
exactly 0.00, which does not count). Neither killed nor supported: undecided, underpowered as stated in advance.
What it does say: at ~5k fans, ~100 more pages of either population do not move the person's R@100 measurably, so the
"0.5 per 1,000" breadth rate from 1k->5k cannot be carried to the next 5,000 (critic 1's major issue 3 stands).
Worker OOM on the 7.75 GB Docker VM killed the first run; nextpop now appends per job and resumes.

## End of revision
report.md was blocked again by the harness (subagents may not write report files); the revised report is the
structured output. Tables: out/breadth2.md, out/chance-rp3.md, out/chance-depth.md, out/nextpop.md, out/replay_cr.md.
Not run (depends on data still queued): H14 on complete exact picks; the 10k breadth checkpoint.
