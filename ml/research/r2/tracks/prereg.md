# r2-tracks pre-registration

Written 2026-10-17 before `tracks.py` runs. Snapshot: the pin `crawl-20261017T222218`. 0 calls. Disclosure: `explore.py`
looked at the featured and position rates of the person's held-out targets (notes.md); not at buyer counts or any
ranker's result.

## Objects

- **Person population.** `ek.cart_origins(W, "2024-01-01", 72)`, `ek.person_cases(W, "track", origins)` (non-strict, as
  the r1 grid). The primary targets are the **single-track targets** (`t` keys); album-key targets are reported apart.
  Pre-ship carts are primary, the post-ship origin is reported separately.
- **Fan population.** R0 fans (requester round0-pages100), validation bucket, strict admissibility, cutoffs
  T1 = 2026-07-01, T2 = 2026-04-01, T3 = 2026-01-01, 90-day horizon. Single-track targets only.
- **Album of a track.** `W.meta.album` (album_id from pages, else the art fold); a standalone track is its own album of
  size 1.
- **Album stage.** Popularity on the as-of album graph (`ek.as_of(W, T, "album")`), window w chosen on the fan task at T1
  among {30, 60, 120, 365, all} by two-stage track R@100 (with r*, k = 1), then frozen for T2, T3 and the person. An album
  is excluded when the case owns the album key itself (or the standalone track). A partly owned album stays; its owned
  tracks leave the choice. For fans, the person's album-unit entities are excluded too (evalkit's convention).
  Ties break by a seeded order (seed 0), with the index order reported beside it.
- **Within-album candidates.** The album's tracklist (tralbum_details, else the export release), else the positions
  1..n with n = num_streamable_tracks from album items, keys known for the positions seen on pages. A track the case
  already owns is not a candidate. If neither a tracklist nor n is known, n is the number of known keys and the target is
  flagged `n_unknown`.
- **Within-album rankers**, each choosing one track (k = 1):
  - **r\* (pre-registered):** in-sample track buyers before T (the as-of track graph's popularity, all time), then the
    album's featured track, then position ascending. Unknown keys have 0 buyers.
  - featured, then position; position only; buyers, then random; random (expected value 1 / n); oracle (a target in
    the album is chosen; with m targets in one album each gets 1 / m).
- **Two-stage list.** Albums in album-stage order, each contributing its chosen track; R@100 counts a target hit when its
  album is in the top 100 non-excluded albums and its track is the chosen one. k = 2 and 3 (each album contributes
  min(k, n) tracks in r\* order; sizes from tracklists or num_streamable_tracks, else k) are secondary.
- **Direct baseline.** Popularity on the as-of track graph, window chosen on the fan task at T1 among the same five
  (round 0's fan-validated choice was w = 120), evaluated by `ek.evaluate` with the default tie-break and tie_seed = 0.

## Intervals

Primary: cart-level bootstrap of per-cart means (2,000 resamples). Beside it: the two-stage bootstrap (carts, then targets),
micro hits with discordant counts, leave-one-cart-out range. Fans: fan-level bootstrap.

## H1, the decomposition (descriptive, no kill)

On the pre-ship single-track targets, report: the track ceiling (key in the as-of track graph), the release ceiling
(album in the as-of album graph and not excluded), album reached at 100, and two-stage R@100 under oracle, r\*, the
other rankers and random, beside direct track popularity. "Lost choosing the album" is release ceiling minus the oracle
two-stage R@100; "lost choosing the track" is oracle minus r\* (and oracle minus random). Prediction: most of the loss is
the album (ceiling about 45 to 55, album at 100 about 6 to 8); the within-album factor is about 0.4.

## H2, a within-album ranker beats random (kill)

Metric: C, the share of single-track targets whose track r\* chooses, over the targets whose album has n >= 2,
**whatever the album's rank**. Difference r\* minus random (1 / n), per-cart mean, pre-ship carts since 2024.
- **Kill:** the cart-level 95% interval of the difference includes zero.
- Also run on the fan task (T1 to T3, fan-level interval); it is the fresher population (see the disclosure).
- Prediction: +0.10 on the person.

## H3, the two-stage list beats direct track popularity (kill)

Two-stage (fan-frozen album window, r\*, k = 1) minus direct track popularity (fan-frozen window), track R@100 on the
pre-ship single-track targets.
- **Kill:** the cart-level interval includes zero, or the point is negative.
- The same on the fan task at T1 to T3 (an interval including zero at any cutoff is reported as such).
- Sensitivity, not decisive: against the person's best direct window in hindsight.

## H4, transfer

Kendall tau between the fan task (pooled T1 to T3) and the person over the within-album rankers' C (r\*, featured,
position, buyers, random), with `ek.kendall`-style bootstrap where it can be built. Reported, not a kill.

## Controls

- Chance: a random album stage (uniform scores) with r\*: two-stage R@100 near 0.
- The within-album random value is analytic, so it has no seed variance.

## Stop rules

If H2 is killed, the track is not worth ranking inside the album with these signals: the product question becomes
"lead with the featured track" (what Bandcamp already does) and no within-album model is proposed. If H3 is killed, the
direct track list stays the reference and the two-stage is not proposed as the person's track surface.

---

## Addendum 1, 2026-10-17 23:03 UTC, after critique-1 and before any run below

Nothing above is changed. The registered H2/H3 kills and the 8-forward-cart kill stay as written and are reported as
written. What follows is new, registered before `review1.py` runs.

**Disclosure.** Seen already: the R0 validation fans' C for r\*, featured, position, buyers, random (round 2 run and
critique-1, including r\* minus featured on known-size albums). Not seen for any ranker: the R0 **train**-bucket fans,
the thresholded rule, track-level RP3beta and EASE, an RP3beta album stage, and the uniform holdout (not landed: 319 of
1,924 jobs done at 23:00 UTC; nothing here waits for it).

### Units and population (all P-tests)

- Fans: requester `round0-pages100`, strict admissibility, cutoffs T1 2026-07-01, T2 2026-04-01, T3 2026-01-01,
  single-track targets dated in [T, T + 90 d), grouped into **carts**: a run of the fan's target purchase times with no
  gap over 72 h. Unit of averaging: the cart (per-cart mean over its targets). Interval: bootstrap of fans (each fan
  carries all its carts at all cutoffs), 2,000 resamples. Inclusion probability is not logged for the R0 hash sample:
  equal weights, said so.
- Within-album C counts only targets whose album has a **known size** (a tracklist or `num_streamable_tracks`) and n >= 2.
- The person: cart origins since 2024, strict, the same filter; diagnostic only, labelled exposure-confounded.

### P1, r\* against what ships and against featured (direction 1's decisive test)

- **Fresh stratum now: R0 train bucket** (r\* has no fitted parameter, so a train-bucket fan is an untouched test fan
  for it). Kill: direction 1 as stated ("lead with r\*") is killed if C(r\*) minus C(featured) has a point <= 0 or a 95%
  interval that includes zero. Reported beside it: C(r\*) minus C(position 1 = tracks[0]), C(featured) minus C(position).
- If killed and featured minus position has an interval above zero, the direction becomes "lead with featured, then
  position". If neither beats position, keep tracks[0].
- **Confirmatory, when the uniform holdout lands** (`holdout-2026-10-18.csv`, train and val buckets, never locked;
  nothing is fitted on them; W rebuilt from the first snapshot after the holdout jobs finish; a holdout fan need not be
  admissible, its history and targets are its own page items around T; weights 1 / pi): the same kill on the same
  quantity. Not run in this pass.
- R0 validation: reported, labelled "seen".

### P2, the thresholded rule

- thr_m: candidates with at least m in-sample buyers first, by buyers descending; then featured; then position.
  m = 1 is r\*. m in {1, 2, 3, 5, 10}, plus "featured" as m = infinity; chosen by pooled cart-level C on **R0 train**,
  ties to the smaller m; frozen.
- Kill for the threshold: thr_m\* minus r\* on R0 validation has an interval that includes zero (then r\*, or whichever of
  the two P1 favours, stays). Validation fans were seen for r\* and featured but never for thr_m.

### P3, direction 2 against stronger rankers

- Direct track rankers on the as-of track graph: RP3beta (alpha 1, beta in {0, 0.25, 0.5, 0.75}) and EASE on the
  degree >= 2 core (lambda in {50, 200, 1000, 5000}, the evaluated fans' rows dropped). Album stage: popularity w = 30
  (frozen in round 2) or RP3beta at album level (same beta grid), then r\*, k = 1. Every grid is tuned on **R0 train at
  T1** by macro track R@100, then frozen. Four configurations each, equal budgets.
- Kill for direction 2 ("add no track-level surface"): the best frozen direct track ranker minus the best frozen
  two-stage list, track R@100 on R0 validation pooled T1-T3, fan-clustered, has an interval above zero.
- Carry-over factor: for the RP3beta album stage against the popularity stage, (gain in two-stage track R@100) /
  (gain in album R@100). The round-2 kill (a significant album gain with a track gain under a quarter of it) is applied
  as written.

### P4, controls and leftovers from the first prereg

- The album stage under the index tie-break beside the seeded one (w = 30).
- Negative control: `baselines.own_items` at track level (the history's bands and labels, no walk), direct R@100.
- H4 again over the four informative rankers (r\*, featured, position, buyers), random left out: Kendall tau between
  R0 validation pooled and the person, with a bootstrap (fans and the person's carts resampled), 1,000 resamples.

### P5, the online test that decides the causal question

- Arms: the lead track of a recommended album card is r\* (or P1's winner) or tracks[0], assigned by
  hash(album id, UTC day) mod 2. Impressions are logged with the arm, the album, both candidate tracks and the position
  on the list; only cards where the two arms name different tracks count.
- Primary outcome: early skip of the first play started from the card (the extension's own skip flag). Secondary:
  cart or wishlist of any of the album's tracks within 7 days of the impression.
- Fixed n: 392 first plays per arm on differing cards (p0 = 0.5, a 10-point difference, alpha 0.05 two-sided, power 0.8).
  One analysis at n, no peeking. Kill for the causal claim: the 95% interval of skip(r\*) minus skip(tracks[0]) does not
  lie below zero. Forward carts outside the randomized arm are never used for this decision.
- The 8-forward-cart kill registered in round 2 stays, reported as written, and is labelled non-decisive (critique-1:
  a true null passes it 52% of the time).
