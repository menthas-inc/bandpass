# Prereg: r2-pop-ship (Ship ego popularity)

Written 2026-10-17, before any fan or person row of this round is computed. Pin `data/snapshots/crawl-20261017T222218.db`.
0 crawl calls for every test below. Seen so far on the pin: world size, R0 = 1,000 fans, 56 carts since 2021 (55 pre-ship),
the person's 33 wishlist items (all dated by `added`, 2024-08-09 to 2026-10-14, none owned), 906 of 936 owned seller bands
with a band_details answer. No metric of any ranker.

## H0. Parity (engineering gate, no person data)

`lib/port012.py` gains `served=True`: the served inputs that are legal as of T (wishlist seeds at WISH = 0.5, dated by `added`;
owned and wished excluded from the album pool; the person as a graph row for other fans' walks; training cases from page
items only; the TS hash split `scatter(fanId) % 1000 >= 200`; the social term kept out of the prior cut, as in `rowsFor`;
labels mode on label ids only). Leak fixes stay: in-sample popularity (not supporter totals), the person's dated follows only.

Pass: on a fixture snapshot fed to both, `learned.ts` (the real file, run under node) and the served port give the same train
split, the same pool per case, features within 1e-9, weights within 1e-6 and the same serving order, at albums and at labels.
Any divergence I cannot remove is listed as a known difference with its size. P3 does not run until H0 passes.

## H1. Freeze one popularity on fans

Candidates (album, R0 validation fans, strict, T1 = 2026-07-01, 90 days, R@100):
- `pop2`: log1p(day-precise 30-day count) + 0.5 log1p(all-time / median) (structure's frozen config);
- `pop60m`: page edges whose month overlaps [T - 60 d, T) (loop's);
- `pop60`: day-precise 60-day count (person and supply);
- `pop2m`: pop2 with the 30-day part on month buckets (page months overlapping [T - 30 d, T)) and the all-time part on page
  edges only: everything the extension stores.

Rule: F = the highest R@100 point. If F is day-precise and the best month-granular candidate minus F has a paired interval
(R0, T1) that includes zero, F becomes that month-granular candidate (the extension computes it without a schema change).
T2 and T3 are reported for all four, not used to choose. F is written to `frozen.json` before the person rows run.

## H2. The kill: F against the parity-checked 012 on the person

Population: the person's album carts since 2021-01-01 (`ek.cart_origins`, 72 h), pre-ship only, strict, as-of graphs.
Served exclusions apply to every ranker (wished-before-T entities never ranked). Metric R@100.

Universe G' = G plus, as zero-fan entities, the newest 20 releases dated before T of every seller band the person owned
before T (band_details on the pin): the candidates the shipped band term offers. Every ranker is evaluated on G'.

- Primary: F minus `012s+d` (served port with the discography candidates), cart-level bootstrap 95% interval (10,000 draws,
  seed 0). **The swap is killed if the lower bound is at or below zero.**
- Secondary, reported beside, not decisive: F minus `012s` (served port, graph candidates only), F minus `012p` (round 1's
  port). The two-stage interval, micro hits with discordant counts, leave-one-cart-out range and `tie_seed=0` beside each.
- Reading fixed now: if the primary kill fires and F minus `012s` does not, 012's edge is its band-term candidates, not its
  learned order; the proposal then becomes popularity plus own-band candidates, which needs its own registered test.
- The pre-ship carts have been looked at by every direction in round 1; this is confirmatory only because F is frozen on fans.

## H3. Labels

012 at label (served port, labels mode) against F's form at label unit (the same window and weight on label entities), on
R0 fans strict T1, T2, T3 (the bucket-train split, since validation fans cannot train) and on the person's carts since 2021.
Label scoring is swapped only if F_label minus 012_label has its lower bound above zero at all three fan cutoffs and a
positive cart-level point on the person. Otherwise the swap proposal keeps 012 for labels.

## What would change the plan

- H0 fails on something structural (the walk itself, the training): P3 runs anyway, labelled "port not parity-checked".
- F at T1 is not F at T2 and T3: reported; the freeze stands (one pre-stated cutoff).

## Addendum 1, 2026-10-17 22:50 UTC, after the fan-task label rows (pop and 012s at T1 to T3), before any person label row

What I saw: at label, pop60m minus 012s is +2.74, +5.11, +5.66 on R0 fans. But 012s (as served) ranks label ids only, while
the popularity candidates rank evalkit's label unit, where an unlabelled release counts under its band. Part of the gap may
be that universe. Added, as a control and not a change to H3's rule: `pop60m-l`, pop60m with every band-fallback entity
unranked, at fan T1 to T3 and on the person's carts. If pop60m-l minus 012s includes zero where pop60m minus 012s does not,
the label gap is the universe, and the proposal says so instead of claiming better label ordering.

## Addendum 2, 2026-10-17 23:47 UTC, after H2's rows and a pop-only staleness replay, before stale2.py's rows

What I saw: H2 survived (pop60m minus 012s+d +7.94 [+3.70, +13.46]). Then a pop-only replay (stale.py) with every fan's page
read a uniform [0, 7) days before the cart cut pop60m from 69 to 62 micro hits (macro 8.57 to 4.51), which puts its macro
level under the fresh 012s (5.04). The offline numbers assume pages fresh to the minute of T, which the extension never has.
Robustness check, post hoc, not a new kill: stale2.py applies the same staleness to the whole world, so both pop60m and 012s
see it. If pop60m minus 012s (cart-level) includes zero under 7-day staleness, the swap ships only with a refresh rule that
keeps the active fans' pages fresh before a Build, and the report says the offline margin is conditional on freshness.

## Addendum 3, 2026-10-18 00:13 UTC, after critique 1, before any row of H4 to H7

Written after reading critique 1 and the 2026-10-18 steer (the fan holdout is primary, the person diagnostic). No row of the
tests below has been computed; the critic's RP3* rows (`out/critic1_*`) and its new/catalog split at T1 are the only new
numbers seen. H0 to H3 and their kills stand as written; H2 did not fire and is now reported as diagnostic only.

Pin `crawl-20261017T222218` for every test, 0 calls. RP3* = rp3beta(alpha 0.5, beta 0.25), the critic's tuning on R0 T1 val.

### H4. The fan holdout with cart origins (primary)

- Strata, val bucket only, fans with an exact 100-item page: R0 (`round0-pages100`, pi 0.2), ooe
  (`r0/replay/out/ego-out-design.csv`, its pi), offw (`r0/replay/out/offworld-design.csv`, designval's 200, its pi).
  uniform (`holdout-2026-10-18.csv`, its pi) is the crawl still landing: it runs with this exact script and rule on the first
  snapshot taken after the `holdout` jobs drain, and is reported as missing until then.
- Cutoffs: T monthly 2025-10-01 to 2026-09-01 (12). Graph `as_of(strict=True)` at T. A case is one cart: a fan's page
  purchases grouped with gaps of at most 72 h, first purchase in [T, T + 30 d). History: the fan's page entities before the
  cart (at least 3). Targets: the cart's album entities not in history and not owned by the person (G.excluded).
- Rankers: pop60m (frozen); RP3*; EASE* (lambda from {100, 300, 1000, 3000}, chosen on R0 T1 val 90-day fan task, the
  budget RP3* got; `tune_ease.py`, run before any H4 row); 012s (served, bucket split; for a query fan the person's
  wishlist seeds and follow term are removed); 012s-sup (012s with supporter totals, see H6); HYB (reciprocal-rank fusion,
  k 60, w pop60m + (1 - w) RP3*, w from {0.25, 0.5, 0.75} by R@100 on train-bucket fans of the same strata at T in
  {2025-10, 2026-01, 2026-04, 2026-07}).
- Metric: per-cart R@100, weighted 1/pi per fan, paired bootstrap over fans (2,000 draws, seed 0), per stratum.
- Rules, fixed now:
  - **K4a (retire 012 on the holdout).** pop60m minus 012s: lower bound above zero in R0. If not, the retirement claim is
    withdrawn for the holdout and rests on the person only, which the steer forbids.
  - **K4b (ship pop60m over the alternatives).** pop60m minus max(RP3*, EASE*) by point: lower bound above zero in R0 and in
    at least one of ooe and offw. If not, "ship pop60m as the replacement" is dropped.
  - **K4c (hybrid).** If HYB minus pop60m and HYB minus RP3* both have lower bounds above zero in R0, the proposal becomes HYB.
  - **K4d (to weak).** If RP3* or EASE* minus pop60m has a lower bound above zero in R0, the direction proposes that ranker.

### H5. Recency confound (steer item 4)

- New target: its first edge anywhere in the world is at or after cart origin minus 60 d; else catalog. Report micro hits@100
  and per-cart R@100 on catalog targets only (carts with a catalog target), pop60m minus RP3* and minus HYB, R0 stratum.
- Non-feed-driven fans: release-day share = the share of a fan's page purchases before T with a known release date
  (tralbum_details, band_details on the pin) bought within 30 days of release; fans with at least 5 dated purchases; the
  lowest tercile (pooled over strata, unweighted) is "not feed-driven". Report pop60m minus RP3* on it.
- Rule: if pop60m minus RP3* has an upper bound below zero on catalog targets or on the low tercile, the report states that
  pop60m's edge is the feed's recency and names the ranker that wins there.

### H6. 012s ablation and the supporter-total gap (diagnostic)

- 012s with one served input reverted at a time (wish seeds, the person as a walk row, page-only training, the hash split,
  social out of the prior cut), and with pop replaced by supporter totals: `sup` = max(also_collected_count, buyer-list size)
  per key summed per entity, as read in October 2026 (leaky: an optimistic bound for 012), and `sup_asof` = sup times the
  entity's share of in-sample edges dated before T. Training cases and w recorded. Person's 55 carts (R@20, R@100) and R0 T1
  val 90-day fan task.
- Rule: if 012s-sup minus pop60m has a lower bound above zero on R0 (H4) or on R0 T1 val, the retirement claim is limited to
  the backtest port and the report says the deployed 012 is not shown worse.

### H7. Staleness on real fetch times (Direction 2)

- Ages: (real) each graph fan's page age as of the export (2026-10-17, `fans[].fetchedAt`); (shipped) steady state of the
  shipped windows, U[0, 7) d for fans sharing 3 or more items, U[0, 30) d otherwise; (rule3) shipped, but fans active at the
  origin (a page item in a month overlapping the 60 days before it) U[0, 3) d. Page edges dated after origin minus age are
  dropped. pop60m only. R0 holdout carts (primary) and the person's 55 carts (Direction 2's registered population).
- Direction 2's kill, unchanged: rule3 minus shipped, cart-level R@100 interval including zero kills it. Calls a day of each
  rule reported.
