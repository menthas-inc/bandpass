# r1-crawl pre-registration

Written 2026-10-17 before any of the experiments below were run. Later changes are appended as dated amendments, never
edited in place. sha256 of this section is recorded in notes.md when it is frozen.

## Common protocol

- Snapshot: ml/data/snapshots/crawl-20261017T184704.db (round one's pinned snapshot) unless an amendment says otherwise.
- The person's cases: evalkit.person_cases(W, unit), the 9 pre-ship origins (2024-01-01 .. 2026-07-01, quarterly) and
  the post-ship origin, reported apart. Primary population: pre-ship.
- Rule picks: designval's replays (r0/replay/out/designval-album-replays.pkl): shipped (seeds 0-1), pages-first (0-1),
  lists150 (0-7), run on the open population of as-of list buyers, at 500, 1,000, 2,000 calls.
- Primary metric: the person's recall@100, per origin (targets hit / targets), averaged over a rule's seeds, then the
  mean over origins. Primary interval: **origin-level** (cart) bootstrap, 10,000 draws of the 9 pre-ship origins with
  replacement, paired (the same draw for both rules). "Excludes zero" means the lower bound is > 0.00 (or upper < 0.00)
  at two decimals in R@100 points; a bound of exactly 0.00 does not exclude zero. evalkit.paired (origins then targets,
  seed 0) is reported beside it as a sensitivity, never as the decision.
- Reach ceiling (share of targets in the graph) beside every number.

## H14a: the thinned-sample downstream test (zero calls; critic 2 of the replay)

Each rule's picks at origin T and budget B are thinned to the 1,000 round0-pages100 fans (a hash sample of the export's
5,001 graph fans, pi = 0.2; off-world picks drop out). The graph is evalkit.as_of(W, T, "album") on: those fans' 100-item
page edges, plus the memberships of those fans in the lists the rule fetched by B (lists of items the person had
before T, memberships dated before T). Album unit.

- **Named ranker (primary): popularity, window 60 days** (album, the fan-validation-tuned best at R@100 in r0's bar,
  chosen before seeing this outcome). Secondary, reported, no decision: EASE^R lambda 1e4 on the degree-2 core, and
  RP3beta (0.5, 0). Critic 2's exploratory EASE^R result came from these same pages, so a secondary EASE^R confirmation
  here is not independent evidence and is labelled so.
- Comparisons (two): lists150 - shipped, pages-first - shipped. Decision budget 1,000 calls; 500 and 2,000 reported.
- **Benefit:** a rule beats shipped if its 97.5% origin-level interval (Bonferroni over the two comparisons) excludes
  zero above, at 1,000 calls. Prediction: both include zero for popularity (H13's kill stands on the thinned sample).
- **Harm:** a rule harms the person if its 95% origin-level interval lies below zero at 1,000 or at 2,000 calls, or its
  point estimate is <= -1.00 R@100 points at both. A harmful rule is not proposed as the background policy, whatever its
  reach.
- **Volume null (composition test):** for each rule, origin, budget and seed, the same number of world-sample fans
  drawn uniformly from the world-sample fans admissible at T (on a list of an item the person had before T), with the
  rule's lists. rule - volume-null, origin-level 95%. If it includes zero for every rule, the choice of fans adds
  nothing beyond their count on the person's ranking, and a crawl's value per call is (pages per call) x (value per
  page), which is what the stopping rule then uses.
- **Chance control:** popularity on the graph of shipped's thinned picks at 2,000 with page items shuffled across fans
  (evalkit.shuffle_X): popularity is invariant to the shuffle (column sums kept), so it must equal the real run exactly;
  EASE^R on the shuffle is reported.
- Caveat fixed in advance: a thinned graph is 20% of the rule's world graph; ranking is not linear in graph size, so a
  thinned difference is not a scaled real difference. H14 on exact picks (below) is the real test.

## H16: value of a call on the person's ranking, the curve and the stopping rule

The curve: the person's pre-ship R@100 (popularity w=60, album) against calls for each rule, on the thinned sample
(500, 1,000, 2,000) and, once the exact picks land, on the exact-pick world (H14). Marginal value per 100 calls between
budgets with the origin-level interval.

Stopping rule, fixed now: a crawl schedule continues spending page calls past a checkpoint only while the person's
paired R@100 gain from the previous checkpoint to this one (same rule, same targets, origin-level 95%) has an upper
bound >= 0.5 R@100 points per 1,000 calls (futility bound). Checkpoints at 500, 1,000, 2,000 calls and then every
doubling. If the upper bound falls below 0.5 per 1,000 calls, page crawling for reach stops and the budget moves to the
alternative whose per-call value on the same scale is highest (H17). Prediction: the futility bound is not reached
before 2,000 calls, because the intervals are wide (the rule then says: "cannot stop on evidence, continue at the
cheapest schedule"), which is itself the finding that the person cannot steer the crawl at these sizes.

## H17: equal-budget alternatives and cheap signals (zero calls on the pinned snapshot; exploration snapshot later)

Per call, on the person's pre-ship album targets, design-weighted where a sample exists:
- (a) a 100-item page of a world-sample fan (value: targets on it before T);
- (b) a wishlist page of the same fans (targets wishlisted before T), from my probe (below);
- (c) band_details of an owned band (targets that are releases in its discography released before T), once the
  synthesis-r0 answers land;
- (d) fav_track_title / featured track on buyer lists already held (zero calls): does a buyer's favourite track predict
  the person's track targets better than the album's popularity order? Reported only.
Prediction: (c) beats (a) per call by >= 3x on album targets (r0 H8: 34% of album targets are owned bands' releases).
Kill: (c) per call <= (a) per call.

## Probe (my 300 calls, requester r1-crawl)

- 200 wishlist_items first pages for a hash-random 200 of the round0-pages100 fans (md5 "r1-crawl-wish:<fan>"), pi =
  200/1,000 within the world sample.
- 100 following_bands for the first 100 of those 200: followed bands dated before T that are the band of a target.
Measured: hits per call against the same fans' collection pages, per origin, origin-level interval.

## H14 and H15 (replay prereg amendment 4), as run here

Adopted as written in r0/replay/prereg.md amendment 4, with critic 2's demanded fixes, fixed now before the exact
picks land: the named ranker is popularity w=60 (album) and w=120 (track); EASE^R 1e4/1e5 and RP3beta are secondary.
Primary interval origin-level; strict "excludes zero". Origins: the three exact-pick origins (2025-10-01, 2026-07-01
pre-ship; 2026-09-11 post-ship), so the pre-ship interval rests on 2 origins and is reported but cannot decide; the
decision reads the target-level evalkit interval as amendment 4 specified, labelled as optimistic. Harm as in H14a.
lists150 - pages-first with off-world picks valued by the 800 sampled off-world fans (design-r0.csv pi) by stratum
(current overlap 1 / 2-4 / 5+), fallback only when a stratum has no sampled fan; the fallback share is reported.
Kill lists150 against pages-first if the origin-level interval includes zero or lies below at 1,000 and 2,000.

## bg-round0 order (zero calls)

bg-round0 pages new 5+ buyers newest mod_date first and drops 6,649 older 5+ buyers (pi = 0). Evaluated on designval's
open population: the rule "page 5+ buyers by newest mod_date as of T" against "5+ buyers in random order" and
testbed H9's `core` reward (where computable), valued by the same design estimator (hits per 100 calls, origin-level).
Prediction (from testbed H9): recency <= random. Kill the recency order for the background crawler if its interval
against random lies below zero; if it includes zero, recency is kept only if nothing else is better.

## Amendment 1 (2026-10-17, after H14a and the exploratory order test on the world sample; before any synthesis-r0 data is read)

Seen (exploratory, 12 comparisons, world sample, out/order.md): at equal fan counts (100, 200 world-sample pages), the
person's pop60 R@100 is higher for the top fans by as-of shared count than for random fans (+1.59 [0.17, 3.42] at 100;
+1.56 [0.41, 2.77] at 200), while the order by reach (ceiling) is different (core best on ceiling, not on R@100).
Hypothesis: the crawl moves a popularity ranking through who is counted (a user-kNN neighbourhood), not through reach.

- **H18 (composition, confirmatory on fresh fans).** Population: the 800 synthesis-r0 off-world design pages
  (design-r0.csv, strata offworld-overlap-1 / 2-4 / 5+, pi logged), none of them in the world sample. Per pre-ship
  origin, among those admissible at T (a membership before T on a list of an item the person had before T):
  `shared` = the top N by s_T (ties by md5 hash), against `random` = N drawn without replacement with probability
  proportional to 1/pi (uniform over the off-world population), 20 draws averaged. N = 100 and 200 (capped at half of
  the admissible). Graph: those pages plus their as-of memberships in every list of an item had before T. Ranker
  pop60, album. Primary: shared - random at N = 100, origin-level 95%, strict. *Kill "who is counted moves the
  person's ranking":* the interval includes zero or lies below at both N. Secondary, reported: `recent` (newest as-of
  membership) - random; the ceiling difference beside each.
- **H19 (reach is the wrong crawl objective).** Across the four orders (random, recent, shared, core where computable)
  and the three rules of H14 (shipped, pages-first, lists150) at each budget, Kendall tau between the order by ceiling
  and the order by pop60 R@100, on the H14 exact-pick world. Prediction: tau < 0.33. Reported; it decides only whether
  the background policy's reward is fitted to reach (tau >= 0.6) or to rank-level value (tau < 0.33).

## Amendment 2 (2026-10-17, before curve.py was run on any snapshot)

H16's curve is implemented as curve.py: pages in descending as-of shared count among held pages ("shared", with the
coverage of the population's top N reported) and uniform over the world sample ("random"), N = 125 .. 3,000, all as-of
lists included as a fixed cost; pop60 primary, EASE secondary; the futility rule exactly as in H16 per step. Run first on
the pinned snapshot, then on the exploration snapshot with the synthesis-r0 pages; the exploration-snapshot curve decides.
Added before the exploration-snapshot run (after the pinned preview): a selection-clean order "shared-ws", shared-first
inside the world sample only, because the held pages beyond it were fetched by current overlap, which counts the
person's future purchases. The shared - random contrast that decides is shared-ws - random (same pool), pop60, at N = 250
and 500, origin-level 95%, strict.

## Amendment 3 (2026-10-17, before breadth.py was run)

fullref.py (run): on the same 980 world-sample fans, 100-item pages and 20-item pages give the same pop60 R@100 (1.73 vs
1.82) at ceilings 29.7 vs 8.1. So depth does not move the person's ranking; breadth may. **H20 (breadth):** random graph
fans paged in hash order (3 orders averaged), N = 250 .. 5,000, strict admissibility primary. Decision: the pop60 total
gain from 1,000 to 5,000 fans, origin-level 95%, strict. *Kill "more fans pay for the person past 1,000":* the interval
includes zero or lies below. The futility rule of H16 is applied per step and reported.

## Amendment 4 (2026-10-17, after critique-1; written before breadth2.py, depth2.py, nextpop.py and replay_cr.py were run)

**H20 stands as killed.** As preregistered (3 hash orders) it passed at a lower bound of +0.02. Critic 1 showed the
1,000-fan anchor needs more draws: over 20 subsets the gain is +1.77 [-0.05, +4.01], which meets H20's own kill
("interval includes zero"). I accept the stricter estimate; H20 is not supported. The hypotheses below are new; none of
them re-tests H20 under a looser rule.

Common to H21-H25: pinned snapshot 184704 unless named; pre-ship origins; album; strict "excludes zero" as before.
Rankers: pop60 (as before), RP3beta (alpha 0.5, beta 0, as H14a) and EASE^R (lambda 1e4, degree-2 core). Two
co-purchase rankers, so their decisions use 97.5% intervals (Bonferroni over two).

- **H21 (breadth under co-purchase rankers).** Strict admissibility. 20 hash subsets (md5 "r1-breadth{s}:fan",
  s = 0..19) at N = 1,000, 2,000, 3,500, against all 5,001 graph fans; pages as breadth.py. Gain 1k -> 5k per ranker,
  two-level bootstrap (origins and subsets resampled, 10,000 draws). Beside it: leave-one-origin-out means and micro
  recall (targets pooled, origin-cluster bootstrap). *Breadth pays:* RP3 or EASE has a 97.5% two-level interval above
  zero, every leave-one-origin-out mean > 0, and the micro gain's interval above zero. *Kill:* both co-purchase rankers'
  97.5% intervals include zero or lie below. Then Direction 1 is dropped.
- **H22 (depth, paired).** The world sample's fans with 100-item pages against the same fans' 20-item pages, strict and
  non-strict, the three rankers, paired origin-level 95% interval of 100 - 20. *Depth pays:* RP3 or EASE above zero at
  97.5% (strict). Otherwise no second page or whole collection is proposed for ranking.
- **H23 (value of the population paged next).** The 200 offworld-overlap-5+ design pages (current overlap 5+, not in
  the graph; pi 0.030 of 6,649) on the exploration snapshot 194849. Admissibility for every fan in this test: as-of
  s_T >= 5 (the census threshold), non-strict otherwise. Per origin, m = the offworld-5+ fans admissible at T.
  base = all graph fans minus m random admissible world-sample fans (20 draws); A = base + those m back; B = base + the
  m offworld-5+ fans. Primary: B - A (a next-population page against a graph page at the margin, equal N), paired
  origin-level, per ranker. Beside it: B - base (the next population's marginal value) and targets per page by design.
  Prediction: B - A <= 0. *Kill "the next 5+ stratum is worth paging for ranking":* B - base includes zero or lies below
  for all three rankers AND B - A lies below zero for at least one. Reported regardless: m is small, so B - base is
  underpowered by construction.
- **H24 (census-random replay against shipped, equal budget).** designval's open population and estimator (prereg
  mode, hits per 100 calls, pre-ship), pinned snapshot. census-random in the replay: lists150's list phase (the same 150
  random seed lists), then pages, slots 1-4 of every 5 from the census (as-of s_T >= 5, s_T descending, hash ties),
  slot 5 a Bernoulli(p) draw below 5 in hash order, p = 0.2 of the pool. Seeds 0..7. Budgets 500, 1,000, 2,000.
  Comparisons: census-random - shipped, census-random - lists150. Harm: 95% interval below zero at 1,000 or 2,000 for
  census-random - shipped. Then census-random does not run. Secondary: thinned pop60 R@100 on world-sample picks, as H14a.
- **H25 (the density steer).** Frozen universe: the export's 5,001 graph fans with their 20-item pages, lists dated,
  replayed as of each origin (sim.World, as_of_ms). Rules: shipped, uniform, lists150, census-random, density-greedy.
  density-greedy: lists150's list phase, then 4 of 5 pages by a learned reward, 1 of 5 uniform; the reward is a ridge
  regression of a fetched fan's densifying edges (its page albums already in the graph) on pre-fetch features
  (log1p s_T, newest membership's list position, log1p of the lists it is on), refit every 50 pages, starting from s_T
  order. Budgets 250, 500, 1,000, 2,000. Density curves: albums with 2+, 3+, 5+ fans; the bipartite k-core (k = 2, 3,
  5) album count; edges per node; degree-1 share of non-owned albums; 4-cycles through the person (sum over fans of
  C(s_f, 2)). Effect: the person's R@100 (pop60, RP3) on each graph. Primary: density-greedy - shipped at 1,000 calls,
  origin-level 95%. *Density reward adopted* only if density-greedy beats shipped on the 2-core AND its RP3 or pop60
  R@100 difference lies above zero. If density rises and R@100 does not, the reward is rejected as a crawl objective.
  Also reported: mean full-graph degree of the 2-core albums (does density pull toward the popular centre?).
- **The stopping rule, for the record.** The doubling-lookahead rule was written after seeing the curve it rescues. It
  is preregistered from here on, for future checkpoints only: at each doubling of distinct fans, continue while the
  gain over that doubling (strict, two-level interval, at least 20 subsets) has an upper bound >= 0.5 R@100 points per
  1,000 calls under the best co-purchase ranker.
- **Policy changes fixed now (from critic 1's issues 4 and 7):** the census is paged in bands of current shared
  (>= 20, 10-19, 5-9), hash order within a band, and a checkpoint is read only on completed bands with s_T. The random
  stratum is a Bernoulli design: fan f is in round r's sample iff md5(salt_r:f) / 2^128 < p_r, p_r logged per fan.
