# Pre-registration: r1-person, "The person as n=1"

Written 2026-10-17 before any ranking was evaluated on cart origins. What I had seen before writing it: the cart list
(`explore2.py`: 107 carts at a 72-hour gap, 17 since 2024, 11 since 2025, 40 since 2022) and that `as_of` takes about 1 s.
No rows, no metric, no prior.

Snapshot: `data/snapshots/crawl-20261017T184704.db` (pinned). Export: `bandpass-export-2026-10-17.json`.

## The evaluation design (measurement, no kill)

- **Cart.** A maximal run of the person's purchases with no gap above 72 hours. Sensitivity: 14 days.
- **Origins.** Each cart's first purchase, from 2024-01-01 (17 carts: 16 pre-ship, the 2026-10-08 cart post-ship).
  `evalkit.person_cases(W, unit, origins=cart_origins)` unchanged: a window runs to the next origin, so its targets are
  exactly one cart; the post-ship case is evalkit's own (origin at SHIP, no purchase between SHIP and 2026-10-08).
  Extended set: carts from 2022-01-01 (40), reported as a sensitivity because the as-of graph thins with age.
- **Primary interval.** `evalkit.paired` / `summary` on the person: carts resampled, then targets within a cart.
  Secondary: a cart-level percentile bootstrap of per-cart means (no target resampling) and the leave-one-cart-out
  jackknife (influence of each cart, and its jackknife standard error).
- **Targets.** *Discovery*: evalkit's default (an entity at the unit not in the history). *Keep*: every entity at the
  unit the cart bought, owned before or not; nothing in the history is masked, so owned entities are candidates.
  At album unit keep adds more tracks of an album already touched; at band and label it adds repeat bands and labels.
- **Units.** track, album, band, label. Reach ceiling beside every number.
- **Best baseline, fixed in advance** (round 0's fan-validation selection, `r0/testbed/bar.md`), so the person is never
  used to pick it: R@100 track pop w=120, album pop w=60, band and label rp3 a=0.5 b=0.25; AUC track pop w=365, album
  ctl|own, band and label rp3 a=0.5 b=0. The grid (pop windows, rp3, EASE^R, ctl|own, random, shuffled rp3) is reported
  in full beside it.
- **Power.** For each unit and metric (R@100, AUC): the per-cart paired difference between the best baseline and each of
  a fixed set of real competitors (the other pop windows 30/365/all, rp3 a=0.5 b=0, ctl|own). Its standard deviation
  sd_u (the median over pairs) gives n(delta) = ((1.96 + 0.84) sd_u / delta)^2 carts for 80% power at two-sided 0.05,
  and the minimum detectable effect at the carts we have. Cross-checked by simulation: resample carts with a shift.

## Hypotheses and kill criteria

**P1 (power, a measurement with a stated expectation).** With 17 cart origins the minimum detectable album R@100
difference exceeds 5 points. Wrong if it is below 3 points; then the person can judge round-1 rankers on their own.

**P2 (keep, band and label).** On the keep target at band and label, the personal repeat ranker beats the fixed best
baseline on R@100. The ranker: sum over history items of the entity of exp(-age / 365 days), plus 1e-3 x the best
baseline's score scaled to [0, 1] as a tie-break. Kill: the paired cart interval includes zero, or the point is <= 0.

**P3 (behavioural prior, discovery, track and album).** Popularity over the round0-pages100 fans admissible at the
origin, each fan weighted by behavioural similarity to the person, beats the same popularity with uniform weights over
the same fans, on R@100.
- Features as of the origin, from page items dated before it (the person: their own purchases and collection pages):
  track share; log median price in EUR (fixed approximate rates; other currencies dropped); distinct bands per item;
  share of items with a label_id; log days since the last purchase; log purchases in the 365 days before.
- z-scored over the fans; weight exp(-d^2 / (2 tau^2)), tau = 1. Window: track w=120, album w=60.
- **P3a** (fixed tau = 1). Kill: the paired cart interval of R@100 includes zero or the point is <= 0, at both units.
- **P3b** (adapted on the person): tau chosen from {0.5, 1, 2, inf} by forward chaining, on the person's earlier carts
  only (the first cart uses tau = 1). Kill: as P3a, against uniform.
- **P3-fan** (the population test of the same mechanism, with power): on round0-pages100 validation fans at
  T = 2026-07-01, popularity over the other round0-pages100 fans weighted by behavioural similarity to the case fan,
  against uniform. Kill: the fan-clustered interval includes zero. If P3-fan lives and P3a dies, the honest reading is
  "the mechanism exists, the person cannot see it", and the power table says how many carts it would take.
- Both arms are also reported against the full-graph best baseline (expected to lose: 1,000 fans against 5,000).

**P4 (what the person knows that fans do not).** Album discovery targets split by whether the cart's album is from a band
the person owned at the origin. The personal repeat ranker (P2's, at album: summed over the history albums of the
candidate's band and label) beats the best baseline on owned-band targets. Kill: the cart interval on that subset
includes zero. The reverse (fans beat the person on new-band targets) is reported, not tested: the personal ranker
scores new bands zero by construction.

Nothing here is tuned on the person except P3b's tau, by forward chaining. The fan-task bucket is validation only.

## Addendum 1 (2026-10-17, written after P2, P3 and P4 were read on the 2024+ carts; before any number on the 2022-2023 carts was read)

What I saw on the 16 pre-ship carts since 2024 (`out/segments-2024.md`): 34-43% of the person's targets come from a band or
label they already owned, and on those repeat targets *recent popularity* (pop w=60) finds more than the personal
recency ranker (keep band: 38.8% against 27.6% at R@100; keep label 45.5 against 31.8; album 10.4 against 3.0). The
person returns to a band when the band is active, and only the fans' clock sees that. The 2022-2023 carts (24) were run
by `grid.py` (`out/grid-2022-g72`), and `out/tables-2022-pre.md` was written but **not read**. They are the confirmation set.

**H5 (the gate: the person says which, the fans say when).** score(e) = pop_w(e) + M * 1[pop_w(e) > 0 and e's band, or e's
real label (not the band fallback), was owned at the origin], M above every pop_w: owned-band and owned-label candidates
with recent activity first, ordered by recent popularity, then all others by recent popularity. w = 120 at track, 60 at
album, band and label (the fixed best windows; band and label take album's).
- Primary: album, keep target, the 2022-2023 pre-ship carts. Kill: the paired cart interval (evalkit, cart then target)
  of R@100 against the fixed best baseline (pop w=60) includes zero, or the point is <= 0.
- Secondary (reported, same rule): band and label keep against rp3 a=0.5 b=0.25; track keep against pop w=120; album
  discovery against pop w=60; all on 2022-2023, then on 2024+ (where it was found: exploratory) and post-ship.
- Also against pop w=60 itself at band and label (so the gate's gain is not only the window's).
- The reach ceiling beside each; the 14-day cart definition as a sensitivity on the primary.

## Addendum 2 (2026-10-17 19:45 UTC): for round 2, on the snapshot that holds synthesis-r0's 1,005 band_details

Seen before writing: the H5 result (killed), and the repeat-band album ceiling from my 90 band_details
(`out/disco_ceiling.md`): owned discographies would reach 105 of the 114 repeat-band album targets outside the universe;
52% of them were released within 60 days of the cart, 68% within 120. No ranking on discography candidates was run.

**H6 (new from owned bands).** Candidates: every release in the discography of a band (or a real label) the person owned
at the origin, released in [origin - 120 days, origin), not owned. Score: the band's own|decay affinity (sum of
exp(-age/365 days) over the person's purchases from that band before the origin); ties by the newer release. The served
list: the top 50 of this list, then pop w=60's list to 100, duplicates skipped.
- Primary: album discovery, every pre-ship cart since 2022 (39), universe = the as-of graph plus the discography
  candidates. Against pop w=60 on the same extended universe (it cannot rank what is not in the graph). Kill: the paired
  cart interval of R@100 includes zero or the point is <= 0.
- Secondary: 2024+ and post-ship; track discovery with a track's album as the unit of the discography match; the
  14-day carts. The reach ceiling with and without the discographies beside each.
- Cost reported beside it: band_details calls per new release reached, and the weekly refresh the product would need.

## Addendum 3 (2026-10-17 20:16 UTC): after critique 1, before any H6 ranking on the full discographies

What I had seen when writing this:
- critique 1, including its model-based recomputation of H6 as served (2024+: +0.09 [-1.70, 1.80]; 2022-23: +3.9; pooled
  +2.3 [0.2, 4.8]) and its windowed ceilings (63.2 on 2024+, 53.3 pooled);
- that synthesis-r0's 1,005 band_details are all `done` in `crawl-20261017T200735` (they landed between 20:02 and 20:21 UTC,
  before this addendum). No H6 ranking, served list or control has been computed on them. Their only use so far is the
  job count.

Disclosure, kept with every H6 number: the 120-day window and the 50/50 split were chosen from the release ages of the
targets of these same carts (`out/disco_ceiling.md`). No pre-ship cart is untouched, so no H6 result on them is
confirmatory. The confirmatory test is the frozen H6 on carts after 2026-10-17 (H6-F below).

**H6 amended.** Same candidates, affinity and served list as addendum 2. Details fixed now:
- The candidates are the discography releases of every band and every real label (`l<id>`, label id = its band_details
  band_id) that the person owned before the origin, released in [origin - 120 d, origin) and not owned. Each is mapped to the
  album unit with `evalkit.unit_of`.
- A candidate reached through both its band and a label takes the larger affinity. A label's affinity is the summed
  exp(-age/365 d) over the person's purchases with that label.
- Universe: the as-of graph plus the candidates. pop w=60 gives the added candidates score 0.
- Discographies come from `crawl-20261017T200735` (newest answer per band). The graph comes from the pinned
  `crawl-20261017T184704`.

**H6 (primary) kill criteria.** Album discovery on the 16 pre-ship carts since 2024 (72 h gap), two-stage paired R@100
interval, 2,000 resamples. H6 is killed unless **all three** hold:
1. H6 - pop w=60: the point is > 0 and the interval excludes zero.
2. H6 - each control: the point is > 0 and the interval excludes zero. The controls use the same candidates and the same
   50/50 split. **C-rec** orders candidates by release date (newest first). **C-rand** orders them at random (seed 0;
   seeds 1 to 4 are reported). If (1) holds and (2) fails, the claim that is killed is "ranked by the person's band
   affinity". The report then says "the candidate source, not the affinity", and that weaker claim is not taken as
   supported either, because its window was fitted on these carts.
3. Origins moved 3 days earlier (the same carts): H6 - pop w=60 point > 0.

Secondary, which cannot rescue the primary: the 23 carts from 2022-23 and the pooled 39. Those carts are right-censored by
today's crawl, which holds the newest 100 or 20 items per page and the newest 1,000 buyers per list. Also secondary: the
post-ship cart, the 14-day carts, and track discovery through the track's album. Every H6 number is reported beside both
ceilings: the windowed one (the candidates as registered) and the any-release one.

**Power for H6.** MDE = 2.8 x sd(per-cart H6 - pop w=60 R@100) / sqrt(n), computed from H6's own differences, with
the two-stage interval's MDE beside it. If the H6 - pop interval includes zero and the MDE exceeds 5 points, the
result is "below power" and the direction is still dropped from the bet list (the critique asks for a pass, not a
non-result).

**Cost (measured, no kill).** Candidates per origin, counted over every band and label that has a discography. The
release rate per owned band and per label, weighted over all of them.

**R1 (refresh replay; measured, with a kill on the cadence proposal).** Each band's discography is truncated to what it
held at its last fetch before the origin. Fetches run on a fixed grid with phase p: weekly for the 300 owned entities with
the highest affinity at the origin, monthly for the rest. The result is averaged over 4 phases. The cadence proposal is
killed if the replayed H6 R@100 on the 2024+ carts falls below 75% of the full-discography H6 R@100. It is moot if H6 is
killed.

**H6-F (forward, the only confirmatory test).** H6 is frozen as above. The served list is scored on every cart after
2026-10-17, against pop w=60, until 16 carts are reached. The kill is the same as (1). That takes about 2.5 years at the
person's rate, and nothing in this round can shorten it.

**D1 additions (new criteria, the original one is unchanged and survived critique 1's run).**
- **D1-lag (dose-response).** Album and track discovery, pop w=60 and w=120 R@100 and the ceiling, with origins moved 0, 3,
  7, 14 and 30 days before each 2024+ cart. Same carts, so a purchase between the moved origin and the cart's first
  purchase counts as history. D1's claim that "cart origins are not optimistic for a Build cadence of c days" is killed
  for c if the album pop w=60 R@100 at lag c falls below the quarterly design's 4.30. Then the quarterly design is
  the honest one at that cadence.
- **D1-build.** Any record in the export of when Builds ran relative to purchases. If none exists, D1 is stated as
  conditional on the cadence, with the lag curve as the bound.

## Addendum 4 (2026-10-17 20:45 UTC): outcomes recorded, no criterion moved

H6 is killed by criterion (1) of addendum 3 (`out/h6.md`). The forward test H6-F is withdrawn, and so is the R1 cadence
proposal, which is moot. D1-lag (`out/lag.md`) kills "cart origins are honest" for a 30-day Build cadence and keeps it
for 14 days or less. No new hypothesis is tested on the spent carts.
Erratum to addendum 3: synthesis-r0's band_details landed 19:48-20:07 UTC (jobs.done_at), not 20:02-20:21. Both are before
addendum 3, which already said so; nothing else changes.
