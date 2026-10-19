# r2-beyond-feed: pre-registration

Written 2026-10-17 before any code below ran. sha256 of this file is posted to the dashboard at write time
(`prereg.sha256`). All times UTC.

## What is already known (so it cannot be a test)

- r1 supply E1 (16 carts since 2024, pre-ship): feed-mix - pop|w=60 R@100 +9.26 macro, micro 33 vs 23, discordant 15:5.
  On availability-proven targets (E2) +2.95 [-0.02, +6.47], micro 31 vs 23.
- r1 supply critic 2 (`critic2/pool.py`, on rev_c22.parquet from crawl-20261017T184704): all 15 of feed-mix's E1 hits
  that pop|w=60 misses were released 0.1 to 13.2 days before the cart; on E1b all 12 were 0.7 to 13.8 days. That counts
  hits feed-mix has and pop lacks. It does **not** give the paired difference on targets older than 14 days (pop's hits
  there could also be feed-mix misses), and it never ran rec-mix by age or on the round-2 pin. I have read these tables.

## Common to every test

- Graph, export, cases: the pin `crawl-20261017T222218.db`. Album unit. `ek.cart_origins(W, "2022-01-01", 72)`,
  pre-ship only. E1 = carts from 2024-01-01; E1b = carts 2022-01-01 to 2023-12-31; pooled = both.
- Availability-proven targets only (supply E2): a target cold at T counts only if a dated buyer-list membership of it
  exists before T. Every ranker sees the same targets.
- Rankers frozen exactly as supply amendment 3 (`rev.py`), on G' (G plus the discography universe as zero columns):
  pop|w=60, pop|w=120, feed-mix, feedF-mix, rec-mix, and the pure lists feed, feedF, rec. Interleave list first with
  pop|w=60. Discographies: every band_details answer in the pin. Follow list: the pin's (truncated) list, as supply.
- Release age at T of a target: T minus its release date, from the discography entity, else from the target's own
  tralbum_details (`release_date`, seconds), else unknown. **Young**: age <= 14 days (negative ages, pre-orders, count
  as young). **Old**: age > 14 days. Unknown is its own stratum and is reported.
- Statistic: micro first. hits@100 summed over targets; difference in hits / targets; interval: cart-level bootstrap of
  the pooled ratio (10,000 resamples of carts, as critic2/pool.py); exact sign test on discordant targets. Beside it:
  macro over carts with the cart-level interval, leave-one-cart-out range, and `tie_seed=0`.

## Test A (pin, 0 calls): the release-age split

- **A1, the primary.** Pooled 2022+ carts, Old targets: feed-mix - pop|w=60 micro hits@100.
- **A2.** The same for rec-mix - pop|w=60 (rec-mix is the as-of clean comparator: no follow filter).
- Reported beside, not decisions: E1 and E1b separately; Young and Unknown strata; feedF-mix; pop|w=120 as the
  comparator (E1b's best baseline was pop|w=120).
- **Prediction:** A1 and A2 points are <= 0 on Old targets: the feed lists' whole edge is young releases.
- **Kill K1 (the direction's offline premise):** if the A1 and A2 points are both <= 0, a list of owned or followed
  bands' releases adds nothing offline beyond the feed's own window, and no feed-like list is carried forward as a
  Bandpass value claim (it may stay as a convenience). A **win** for either needs its cart-level interval above zero.
- **A3, descriptive (no kill):** a target is **feed-delivered** if it is Young and its band or label was followed before
  T, or a fan the person followed before T bought it (buyer-list `mod_date`) in [T - 14 days, T). For each ranker, hits
  on targets that are not feed-delivered ("beyond-feed hits"), micro, pooled and per period. It answers: how much of
  what each list finds would Bandcamp's own feed not have pushed? This uses the truncated follow list, so the feed-
  delivered share is a lower bound.
- **A4, a prediction for the online test, frozen from A's rows:** the share of feedF-mix's list-side hits (hits that
  pop|w=60 misses) on targets that are not feed-delivered. This is the predicted share of feedF-arm credits that
  survive the seen-state rule below.

## Registration E3' (forward carts, supersedes supply's E3 kill on U-mix)

Registered before any forward label exists (the newest purchase in the export is before the pin).

- **Labels:** album targets of the person's carts whose first purchase is after 2026-10-17T22:22Z (the pin), cart
  origins as `ek.cart_origins` (72 h), availability-proven. Post-ship, so Bandpass may have caused them: labelled so.
- **Graph and universe as of each cart:** pages and lists from the newest snapshot taken before the cart, discographies
  and follows only from answers with `fetched_at` < T.
- **Arms, frozen now:** feedF-mix, rec-mix (and feed-mix), each against the best of pop|w=60 and pop|w=120 by point on
  E3' itself (conservative for the arms).
- **When:** once, at >= 6 carts and >= 30 Old availability-proven album targets, or on 2027-10-17, whichever is first.
  At about 6 carts a year this is about a year (critic 2's arithmetic).
- **Kill (each arm separately):** on **Old** targets (release > 14 days before the cart), the arm's micro hits@100 does
  not exceed the best baseline's. Also reported on all targets and on not-feed-delivered targets. With about 30 targets
  and 2 to 4 hits a list a single hit can decide it; the kill is a point reading and says so.

## Registration O' (online, supersedes supply's interleave of U-mix against feedF-mix)

- **Instrument:** loop's exact three-team multileave rules (credit per album per day, sign-flip over days, Bonferroni
  looks), with the teams **feedF-mix, rec-mix and pop60m** (the popularity the extension can compute).
- **Logging needed first (0 calls, extension change):** every story key the content script renders on the person's
  Bandcamp feed, with its first render time (a feed-shown log); per impression slot its arm and position.
- **Seen-state credit:** a credited play earns credit only if, at its impression, the release (album fold) was not in
  the feed-shown log, and it was not released 14 days or less before by a band or label the person followed then.
- **Kill:** at the cap (8 calendar weeks of the arms being served, or 200 credited sessions if sooner), if feedF-mix's
  share of seen-state credits against pop60m (pairwise from the multileave) is <= 0.5, feedF-mix is killed as a beyond-
  feed list. The same rule for rec-mix. Power is weak (loop critic 2: P(replace) 0.32 to 0.98 depending on the recs
  share); a survival is not a win unless the sign-flip test rejects.
- **Predicted credit share:** A4's number, written into this file's addendum before the arms are served.

## Test B (exploration snapshot, after synthesis-r1's 1,000 band_details are answered): the non-feed list

Uses the pin for the graph, cases, popularity and the comparators; only band_details and the person's follow list come
from the exploration snapshot, which the report names.

- **Universe NF_T (the design, see notes.md for why):** releases (album fold) of owners (bands and labels) from three
  strata with known inclusion: S0 owned-today census (every owned band and label with a band_details answer, pi = 1),
  S1 band-top300 (pi = 1), S2 band-uniform (pi from design-r1.csv). An owner enters at T only if it was neither owned
  (a purchase before T) nor followed (completed follow list, follow date < T) before T and its band popularity at T is
  >= 2. A release enters if its release date is more than 14 days before T and it is not in the history.
- **Owner popularity at T:** distinct as-of fans in G with any entity whose band (or label) is the owner.
- **NF list (primary, NF-rr):** round robin over owners by popularity at T, descending (ties by a fixed hash): each
  owner's newest eligible release, then each owner's second newest, and so on. **NF-lex** (the brief's literal reading:
  owner popularity, then newest, lexicographic) is reported beside. Each is interleaved list first with pop|w=60
  (NF-rr-mix, NF-lex-mix).
- **Design weighting:** an S2 release counts 1/pi positions in its list; a target's rank in the merged list is the
  weighted count of entries above it (the interleave alternates by cumulative weight). The HT-estimated number of S2
  releases above rank 100 is reported; if it is above 5 at any cart the estimate is flagged as variance-dominated.
- **B1, the primary:** pooled 2022+, Old availability-proven targets: NF-rr-mix - pop|w=60 micro hits@100.
- **B2:** NF-rr-mix - feed-mix, the same targets (feed-mix rerun with the completed follow list).
- **Prediction:** B1 point <= 0.
- **Kill K3:** B1 point <= 0 kills "discographies of ego-popular bands the person does not own or follow add releases
  the feed does not show" for the person offline. A win needs B1's cart-level interval above zero.
- **B3, ceiling:** the share of Old availability-proven targets in NF_T and not in G (design-weighted where a target's
  owner is in S2), per period. Says whether the crawl or the order is the bottleneck.
- **B4, the follow-filter rerun:** feed-mix - rec-mix and feedF-mix - rec-mix with the completed follow list, all and
  Old targets. Report-only. Prediction: the completed list moves feed-mix toward rec-mix (the older follows were mostly
  owned bands).

## Addendum 1 (2026-10-17 22:55 UTC, after Test A, before Test B's data exist and before any arm is served)

- K1 fired (notes.md). Prediction for O', frozen from Test A's rows (A4): the share of feedF-mix's list-side credits
  that survive the seen-state rule is 0 of 22 offline hits (rec-mix 3 of 20). O' is expected to kill both feed arms;
  it is kept registered because it is the only test of the feed lists on plays rather than purchases.
- Test B is unchanged.

## Addendum 2 (2026-10-17 23:35 UTC, after critique-1, before any code below exists or runs)

Nothing in K1, K3, E3' or their thresholds moves. This addendum adds tests, drops O', and fixes Test B's frame.

### Already known, so not tests (critique-1's reruns on the pin)

Under 14/14, 30/30 and 60/60 windows the not-feed-delivered counts are pop60 48/35/18, pop120 57/46/26, feed-mix
36/26/12. bcnew-mix (owned+followed discographies, releases > 14 days old, newest first, interleaved with pop60) ties
pop60 on Old targets 55 vs 55, 14:14. bc-mix (affinity order) loses -1.78 [-3.06, -0.52]. 26 of pop60's 55 Old hits were
bought by a followed fan before T. 376 of 617 Old targets are in the owned+followed discographies at T, 102 cold in G.
The intervals below are not known.

### C1, person, window sensitivity (0 calls; pin; rows from age2.py)

- Windows (young, followed-fan) in {14/14, 14/60, 30/30, 60/60}. Not-feed-delivered targets under each.
- Pairs with cart-level ratio bootstrap (10k, as an_A.py): pop120 - pop60, pop120 - rp3 (a=0.5, b=0), pop120 - EASE
  (l=3000), pop120 - 012 (served port, l2=0.01, 120 steps), feed-mix - pop60, bcnew-mix - pop60. rp3, EASE and 012 are
  frozen at the settings round 1 and attack-pop registered; no tuning on these carts.
- **K4 (the positive half, "pop w=120 is what Bandpass adds beyond the feed").** Survives only if pop120's interval is
  above zero against each of pop60, rp3, EASE and 012 at 14/14, 30/30 and 60/60. Otherwise the claim is withdrawn.
  Prediction: K4 fires (withdrawn).
- Uplift band, descriptive: feed-delivered targets (14/14) credited at c in {0, 0.25, 0.5, 0.75, 1}; feed-mix - pop60 and
  pop120 - pop60 micro at each c.
- C3, descriptive: the Old-target ceiling of the owned+followed discographies at T, and the share cold in G, per period.

### C2, fan holdout, the primary under the 2026-10-18 steer (0 calls; exploration snapshot crawl-20261017T233053)

- Strata, reported separately, never pooled: **uniform** (holdout-2026-10-18.csv fans with a page in the snapshot, pi
  0.015893 constant), **R0** (round0-pages100 hash sample, in-ego), **ooe** (r0-replay out-of-ego buyers,
  ego-out-design.csv). Validation bucket only.
- Cutoffs T monthly 2025-10-01 to 2026-09-01; targets: album-fold page purchases in [T, T + 30 d), not in history, not the
  person's; history: page purchases before T, at least 3. As-of graph non-strict (the holdout is not crawl-selected);
  fans outside G rank with self_row -1.
- Target age = purchase time minus release date (tralbum_details or band_details in the snapshot). Young <= 14 d, Old
  > 14 d, unknown reported.
- Rankers: pop60, pop120, rp3 (a=0.5, b=0), EASE (l=3000, case rows dropped), own-new (G entities whose band is in the
  fan's history bands, release date < T, newest first), own-new-mix (interleaved list-first with pop60), ownold-mix
  (own-new restricted to releases > 14 d before T, interleaved with pop60).
- Interval: fan-cluster bootstrap of the pooled micro hits@100 ratio (10k), sign test on discordant targets.
- **K5.** On the uniform stratum, Old targets: if own-new-mix - best-pop (better of pop60 and pop120 by point on that
  stratum) has its interval below zero, the premise "newest-first owned-band lists add nothing on old releases" holds on
  fans. If the point is >= 0, the product consequence "drop the feed lists" is withdrawn as a general claim. In between
  (point < 0, interval includes zero): not established. Prediction: interval below zero.
- **K6.** On the uniform stratum, Young targets: own-new-mix - pop60 interval above zero means the release-push effect is
  general, not the person's. Prediction: holds.
- **K7.** ownold-mix - best-pop on Old targets, uniform stratum: a win needs the interval above zero. Prediction: no win.
- Transfer: Kendall tau between the order of {pop60, pop120, rp3, EASE, own-new-mix, ownold-mix} on Old targets, person
  (C1 rows) against the uniform stratum.

### O' is dropped

Its seen-state credit removes exactly what a newest-first list ranks, so its outcome is fixed by construction
(critique-1). It would cost 8 weeks of the person's online budget. The feed-shown log stays proposed as instrumentation.

### E3' gains two arms, frozen now

bcnew-mix (above) and bcaff-mix (the same universe ordered by supply's affinity A_b + lam A_l with lam 0.5, ties newest
first, interleaved list-first with pop60). Same kill as E3': on Old targets, micro hits@100 must exceed the best baseline.
E3' also reports under the 30/30 and 60/60 windows.

### Test B frame

The frame is owners with popularity >= 2 at T in G (already the rule), so S0 owners off graph pages at T cannot enter.
The report gives B's hits by stratum. K3 unchanged.

## Addendum 3 (2026-10-18 01:35 UTC, while C2 runs, before any C2 ranker row has been read)

Seen so far from C2: only its log lines. Release dates cover 28% and 26% of the targets at the first two cutoffs (137
of 492, 169 of 641); the dated ones are biased toward the person's neighbourhood (the dates come from the person's
bands' discographies and tralbum_details). Item ids carry no date (checked on 53,106 dated albums: the release-date
median is flat across id deciles), so they cannot fill the gap.

- **Secondary stratum "old by first sale"** (descriptive, decides nothing): a fan target whose earliest dated purchase
  by another fan in the snapshot (page `purchased` or buyer-list `mod_date`) is more than 14 days before this fan's
  purchase, and whose release date, when known, is also more than 14 days before it. Residual error: a pre-order sold
  early and released within 14 days of the purchase is misclassed old. The same pairs as C2, per stratum.
- K5, K6, K7 stay on release-dated targets as registered.

## Addendum 4 (2026-10-18 02:43 UTC, before any C2 ranker row has been read)

The holdout crawl finished (1,924 jobs done; with the 76 already fetched, all 2,000 fans) and synthesis-r1's 1,000
band_details are answered. Snapshot crawl-20261018T024118 holds both.

- **C2's primary population becomes the full uniform holdout** in crawl-20261018T024118, as the brief defines it (the
  partial snapshot was the stopgap the brief allows "until it lands"). Strata, cutoffs, rankers, intervals, K5 to K7 and
  addendum 3's secondary stratum are unchanged. The partial run on crawl-20261017T233053 (6 of 12 cutoffs done) is
  stopped unread and not reported, so there is one C2 result, not two to choose from.
- **Test B runs** as registered (prereg Test B and addendum 2's frame note) with band_details and the follow list from
  crawl-20261018T024118, the graph, cases and comparators from the pin. K3 unchanged.

## Addendum 5 (2026-10-18 04:20 UTC, after C2's results, before the code below exists)

C2 is read (report). On the uniform holdout own-new-mix and rp3 tie on Old targets (+0.41 [-0.92, +1.77]) with many
disjoint hits (173:160), so the two signals may add. One new test, 0 calls, same population, cutoffs and snapshot as C2:

- **own-rp3-mix**: the own-new list (C2's definition) interleaved list-first with rp3 (a=0.5, b=0) instead of pop60.
- **K8**, uniform stratum, **all targets** (all targets, because own-new can only rank release-dated entities and the
  Old stratum is defined on dated targets, which favours it): own-rp3-mix - rp3 micro hits@100, fan-cluster bootstrap.
  A win needs the interval above zero; a point <= 0 kills "owned-band releases add to the graph baseline for random
  buyers". Reported beside, not decisions: Old, Young, old-by-first-sale; R0 and ooe strata. Prediction: point > 0,
  interval includes zero.

## Addendum 6 (2026-10-18 04:45 UTC, after K8, for round 3; nothing below has run)

K8 fired: own-rp3-mix - rp3 on uniform all targets -0.39 [-0.83, +0.05]. Registered for round 3, on the uniform
holdout val bucket, C2's cutoffs and target rule, after release dates exist for every target (band_details for the
4,167 bands of the 6,271 undated uniform target albums):

- **K9.** Old targets (release > 14 d before the purchase): rp3 (a=0.5, b=0, frozen) - best of pop60 and pop120. Kept
  only if the fan-cluster interval is above zero; a point <= 0 kills "on random buyers the co-purchase graph adds to
  popularity on releases the feed no longer pushes".
- **K10.** own-new-mix - rp3 on the same targets: a win needs the interval above zero; otherwise owned-band lists stay
  dropped as a ranking claim.
- Reported beside, not decisions: Young, all targets, R0 and ooe; the person's E3' as before, labelled exposure-
  confounded.

## Clock note (2026-10-18 04:06 UTC)

The times in the headers of addenda 3, 5 and 6 were written by hand and are wrong (01:35, 04:20, 04:45). The
authoritative times are those in prereg.sha256.log (02:30:06, 03:59:09, 04:04:16), taken by `date -u` when each hash
was made. The order of events is unchanged: each hash precedes the code or the rows it guards.
