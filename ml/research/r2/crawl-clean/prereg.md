# r2-crawl-clean preregistration

Written 2026-10-17 before any of E1-E7 was run. Only sizes were looked at (world.py: cells, sampled counts, origins).
Pin `crawl-20261017T222218` unless named. Album unit. 0 calls for E1-E5.

## Common rules

- **Person origins.** E1 (the asked first test) uses designval's 9 pre-ship quarterly origins, origin-level 95%
  bootstrap of per-origin differences (10,000 draws), as H24 did. Everything evaluated by the person's R@100 (E3-E6)
  uses the 16 pre-ship cart origins since 2024 (`ek.cart_origins`, 72 h) as primary with the cart-level interval
  (bootstrap of per-cart differences), quarterly origins beside; micro hits (pooled targets) beside both.
  Post-ship reported apart. `tie_seed=0` beside the default for the primary cells.
- **Admissibility in the clean universes.** A world fan exists at T only with as-of s_T >= 9 (min_shared: the export
  graph was selected on current overlap, so a world fan below 9 at T is there because of the person's later
  purchases). An off-world design fan exists at T with s_T >= 1 (its cell was sampled by design). Edges dated before T.
- **Clean universe** = the sampled 100-item pages only: world 1,000 + off-world 930 in U. Never bg-round0's,
  H14's or any other selected pages.
- **"Excludes zero"** means the 95% interval. Two co-purchase families (RP3, EASE) are reported beside the named
  ranker, never used to rescue a verdict.

## E1 (H26): run.py's actual rule on designval's open population

Population U (116,288 buyers). At each origin every list of an item the person had before T is held, memberships
before T counted (s_T). Rules (pages only, one call each, no list phase, budgets 500, 1,000, 2,000):
- **runpy**: run.py as deployed. Census s_T >= 5 in bands (>= 20, 10-19, 5-9), md5 hash order inside a band; every
  5th slot from the Bernoulli(p = 0.01) sample of fans with 1 <= s_T <= 4, round 0, in u order.
- **census0**: the same census, no random stratum.
- **runpy20**: one slot in 20 random (the same Bernoulli sample).
- **l150order**: all lists held, s_T >= 2, s_T descending, hash ties (lists150's page order).
- **shipped**: sim.replay "shipped" on the pin's lists (pays for its lists: 1 call in 4, newest seed first).
- **lists150**: sim.replay "lists150" (150 random seed lists, then its page order), 4 seeds.
- **shipped-held**: shipped's frontier with every list held: per list the top 15 non-fetched members by s_T, union in
  s_T order, one exploration fan (fixed scatter order) after every 4. No list calls.
Hash salts: 4 per deterministic rule (the salt only breaks ties).

Value: hits per 100 calls = target-page incidences (the person's targets of origin T on fetched pages before T) per
call. Estimator: post-stratified by (design cell x as-of band {1, 2-4, 5-9, 10-19, 20+}); in each cell-band the
fetched count times the mean y of the sampled fans inside the fetched set; if none is fetched, the cell-band's sampled
mean; if the cell-band has no sample, the pooled off-world band mean (design-weighted). The share of the estimate
from each fallback level is reported. Sensitivities: "cell" (cell-band mean always), "zero-none" (P:none counts zero:
a lower bound for census-like rules).

**Primary comparisons, 1,000 and 2,000 calls:** runpy - shipped, runpy - census0, runpy - l150order, census0 - l150order.
- *Harm (runpy does not run):* runpy - shipped 95% interval below zero at 1,000 or 2,000.
- *The random fifth costs:* runpy - census0 below zero at 2,000.
- *Page order:* census0 - l150order below zero at 1,000 means the coarse bands lose to s_T order.

## E2: the v2 policy (decision rules fixed now)

- Random share: 1 in 20 (identification only: a known-pi sample below the census for later evaluation) unless
  runpy20 - census0 is below zero at 2,000, then none. 1 in 5 is not kept if runpy - census0 is below zero.
- Census order: integer bands of s (s descending, hash inside an integer) if census0 - l150order is below zero at
  1,000 calls; otherwise the coarse bands stay. Integer bands keep the checkpoint property (a completed band is a
  census, a partial one a hash-uniform sample).
- The round bug fixed (a round advances when its Bernoulli sample is used up, not when the census is), the rank
  logged (position in the plan at pick time, band, hash), refresh of census pages honoured.
- v2 ships with its own E1-style replay curve against shipped at 500, 1,000, 2,000 calls.

## E3: the named ranker, tuned on fan validation

Clean universe at full size; fan task on R0 validation fans (round0 world sample, val bucket) at T1 2026-07-01,
T2 2026-04-01, T3 2026-01-01; 90-day horizon; R@100, macro over fans, mean over T1-T3. Grid: popall; pop w in
{30, 60, 120, 365}; pop2 (w 30, g in {0.5, 2}); RP3 alpha in {0.5, 0.75, 1}, beta in {0, 0.25, 0.5}; EASE lambda in
{300, 1,000, 3,000, 10,000}. **The named ranker is the argmax.** The person never chooses it. Transfer: Kendall tau
between the fan-task and person (carts) orderings of the grid, reported.

## E4 (H27): the clean breadth curve

Universe growth on the clean universe, in census order of strata: world hash subsets N = 200, 400, 700, all
(20 subsets each), then world + off 5+ (217), + off 2-4 (449), + off 1 (264). Named ranker primary; popall, pop60,
best RP3 and best EASE of E3 beside it.
- *H27a (world breadth replicates on the pin):* world all - world 200, named ranker, cart-level two-level interval
  (carts and subsets) above zero.
- *H27b (off-world pages pay at the margin):* each off stratum's addition, per 100 pages, against the world's last
  step per 100 pages (700 -> all), paired. Reported, no kill (power is low by design).
- *Kill for "breadth moves the person's ranking" on this pin:* H27a's interval includes zero or lies below under the
  named ranker. Then the background crawler's justification rests on identification and the fan task only.

## E5 (H23-clean): the next population at equal N, clean universe

As r1's H23 but every fan with a 100-item page from a known-pi sample: graph fans = world sample only (not the export's
20-item pages). Admissibility s_T >= 5 for every fan. Per origin m = off 5+ sampled fans admissible; base = admissible
world fans minus m random ones (20 draws); A = base + those m; B = base + the m off 5+ fans. Named ranker.
*Kill "the next 5+ stratum is worth paging for ranking":* B - base includes zero or lies below AND B - A lies below
zero. Run now with the 217 pages; **rerun registered with the 1,200 next-5+ pages** (synthesis-r1, pi 0.196, 1,417
in all) on an exploration snapshot once they land, same script, same rule. The rerun is the reading of H23.

## E6 (H25-clean): the density reward on 100-item pages

Frozen universe: the clean universe at each origin (admissibility above). Rules: census0, l150order, uniform (hash),
shipped-held, runpy, density-greedy. density-greedy: s_T order for the first 50 pages, then a ridge regression
(lambda 1) of each fetched fan's densifying edges (its page albums dated before T already in the graph when fetched)
on pre-fetch features (log1p s_T, log1p best list position, log1p days since newest membership, log1p mean length of
its lists, followed by the person), refit every 50 pages. Budgets 250, 500, 1,000. Density: albums with 2+/5+ fans,
album k-core sizes (k = 2, 3, 5, non-owned albums), edges per node, degree-1 share, 4-cycles through the person;
mean pin-wide degree of the 2-core albums (the popular-centre check).
**Primary: density-greedy - census0 at 500 calls.** *Adopted* if its 2-core is larger (interval above zero) AND the
named ranker's R@100 difference is above zero. *Rejected as a crawl objective* if the 2-core is larger and the R@100
upper bound is below +1.0 point. Otherwise undecided.

## E7: the two limits (registered; needs synthesis-r1)

- *Whole collections:* the 500 world-sample second pages (pi 0.509 of 982). Person R@100 (named ranker, carts) with
  pages 1+2 against page 1 only for those fans, per extra call, against the world breadth step per call from E4
  (700 -> all world fans, per page). Depth pays per call only if its per-call gain's interval excludes zero and its
  point is at least the breadth point.
- *Whole lists:* the 73 capped lists read to the end. New buyers per call, and new buyers with s >= 5 per call
  (fans that would enter the census), against the census's next-band yield per page call.
Run only on an exploration snapshot taken after synthesis-r1 drains; otherwise reported as registered and not run.

## Amendment 1 (2026-10-18 UTC), after critique 1, before E8-E10 or the H23 rerun was read

Written after reading critique-1.md and before any of E8, E9, E10 or the full H23 rerun produced a number. Only sizes
were looked at. Snapshot **crawl-20261018T010212** (my exploration snapshot, taken 01:02 UTC after `synthesis-r1` and
`holdout` drained; `bg-round0` still running, 4,152 of 11,001 done). The registered rules above are not changed; where a
reading was wrong it is logged as a deviation and a new, dated rule is added.

### Deviations logged

- **D1. The checkpoint rule's ranker.** r1 amendment 4 says "under the best co-purchase ranker"; my report used pop w=60
  without saying so. That rule is retired, not reinterpreted, and replaced by K-check below.
- **D2. E2's random share was decided on the person's reach proxy.** Under the 2026-10-18 steer the person cannot
  decide a verdict. E2's reading stands as what it was (a person-only reading); the policy decision is re-taken under P2.
- **D3. E6's registered "adopted" was overridden in prose.** density-greedy passed the letter of the rule at 500 calls
  and was not shipped. Logged as a deviation; it stays out, and its confirmatory test (registered in the report) stays.
- **D4. E4's H27b strata were labelled by current shared** (critic 1, section 2: 37% of off 5+ admissions had s_T < 5).
  H27b's reading is withdrawn; E9 replaces it with strata labelled by as-of s_T.
- **D5. The named ranker was a near-tie** (pop60 2.5928, pop30 2.5874 on fan validation). From now on a verdict about
  the popularity family holds only if it holds under every member of the **co-named set**: the E3 configurations within
  one SE of the argmax (SE over T1-T3 of pop60's mean, 0.26): {pop|w=30, pop|w=60, pop|w=120, pop2|w=30,g=0.5}.
  RP3 (a=0.5, b=0) and popall are reported beside, never used to rescue a verdict. H27a and H23 are also read this way,
  beside their registered (pop60) reading.

### Populations

- **Samples with known pi in the unpaged set.** UNI: the 2026-10-18 holdout's fans with `already_fetched = 0`
  (uniform over the person's buyers, pi 0.0159). N5: synthesis-r1's next-5+ fans (uniform in the r1 pool, pi 0.196).
- **Case fans (the primary metric).** Val-bucket fans of UNI (stratum "uniform", primary), of round0-pages100 ("R0")
  and of the out-of-ego design ("ooe", weighted 1/pi); reported per stratum. Monthly T 2025-10-01 to 2026-09-01,
  30-day horizon, album unit, at least 3 history albums, targets without the person's items. Case fans are never graph
  rows. Bootstrap: case fans resampled whole (all their T), 4,000 draws, paired across arms.
- **The base B0 at T.** Every fan with a page that is not a case fan and not in UNI or N5, admissible as of T
  (evalkit's rule). bg-round0's still-queued fans are absent (their pages do not exist).
- **Arms by as-of s_T** (never by current shared): ONE = UNI non-case with s_T = 1; LOW = UNI non-case, 2 <= s_T <= 4;
  TAIL = N5 and UNI non-case with 5 <= s_T <= 9 (N5's label, current 5+, agrees with the as-of band: the critic's
  allowed cells). N5 fans with s_T < 5 are in no arm.
- **The person (diagnostic only),** 16 pre-ship carts, labelled exposure-confounded; base fans admitted at as-of
  s_T >= 9, arms as above.

### E8: the census tail on the fan holdout, from today's paged set

At each T: R@100 on B0, on B0h (a fixed hash half of B0), on B0 + X_m for X in {TAIL, LOW, ONE} with m_T = the smallest
arm at T (5 hash draws of size m when an arm is larger). Rates per 1,000 calls: r_X = (R(B0 + X_m) - R(B0)) / m * 1000,
and the doubling rate r_D = (R(B0) - R(B0h)) / (|B0| - |B0h|) * 1000.
- **H28 (the 5-9 tail pays on fans):** r_TAIL's 95% lower bound > 0, uniform stratum, under every co-named ranker.
- **H29 (stop at 5):** r_TAIL - r_LOW lower bound > 0 under every co-named ranker. If instead r_LOW's lower bound > 0
  under every co-named ranker, the census extends below 5.
- **K-tail (kill):** H28 fails. Then the 14,000-page census is withdrawn: the policy runs no census of the 5-9 band and
  becomes the design crawl of P1.

### E9: the strata steps with as-of labels, thin base

E8's arms on B0q, a fixed hash quarter of B0 (for power), equal m. Pass ("below 5 at zero, 5-9 positive"): r_TAIL's lower
bound > 0 and the intervals of r_LOW and r_ONE include zero, uniform stratum, every co-named ranker. The person beside.

### E10: the additive replay from today's state (critic test 1)

Start state S0 = every non-sample paged fan plus bg-round0's queued fans. Rules over the rest of U at as-of s_T:
v2 (bands >= 20 / 10-19 / 5-9, hash), v2r20 (one slot in 20 from a hash order over s_T 1-4), shipped-held-today
(per list, newest seed first, the top 15 not in S0 by s_T; one scatter-order fan after every 4), uni2 (hash over
s_T >= 2), uni1 (hash over s_T >= 1). Budgets 2,000, 4,000, 8,000, 14,000. Value: target incidences per 100 calls of
the uniform val case fans at the monthly T (primary), the person's hits per 100 calls at the carts (diagnostic).
Estimator: post-stratified on (in the r1 pool or not) x as-of band, cell-band means from UNI non-case and N5; the
fallback share reported. Bootstrap over sampled units within cells and over T. Reported comparisons: v2 - shipped-held,
v2 - uni2, v2r20 - v2 at each budget. A reach proxy: it orders rules, it does not decide H28.

### Policy rules fixed now

- **P1 (if K-tail fires):** the policy becomes a design crawl, not a census: a Bernoulli sample of unpaged list buyers
  by current band with pi logged per fetch, sized for the next round's power (TAIL, LOW and ONE about 1,000 pages
  each), plus the s >= 10 head that E10 values. If H28 passes, census-v2 keeps the 5-9 band.
- **P2 (the random slot):** reinstated at one in 20 below overlap 5, pi logged, whatever E10 says: it is what keeps
  pi > 0 below the census, and neither metric here values identification. E10 reports its cost.
- **K-check (replaces r1 amendment 4's lookahead, D1):** at each doubling of this policy's own fetches (2,000, 4,000,
  8,000), continue only if the fan-holdout (uniform, val) R@100 gain per 1,000 calls over the last doubling, read on
  completed bands with as-of s_T, has a 95% lower bound above 0 under every co-named ranker.
- **H23 rerun (registered above, unchanged):** read on the full 1,200 next-5+ pages with pop60 as registered; the
  co-named-set reading beside it (D5).

### Amendment 1b (2026-10-18 UTC), written after E8-E10 were read, before E11 ran

E8-E10 are read (K-tail fired; see notes). E11 moves round 2's depth limit (E7) to the fan holdout; nothing of it was
looked at. In B0 the 500 world-page2 fans carry pages 1 and 2 merged. E11: B0 against B0 with those fans (non-case)
cut to their 100 newest items (page 1), same cases, rankers and bootstrap as E8; rate per 1,000 extra calls (one extra
call per fan with a second page). **H31 (depth pays on fans):** the rate's 95% lower bound > 0 under RP3 (a=0.5, b=0),
the ranker E7 said depth serves; reported under the co-named set beside. Kill: H31 fails, then second pages are not
proposed even if a walk ranker wins the multileave.
