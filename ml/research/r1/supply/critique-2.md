# Critique 2 of r1-supply (after the revision)

Verdict: **weak**. Evidence 2/5, novelty 1/5.

The revision is honest. S is killed by its own pre-registered R1, the owned-not-followed claim is killed by R2, and EASE^R and 012 now run. What survives is "releases of followed bands, newest first, mixed with popularity". That is Bandcamp's own feed. My reruns show its whole offline edge is releases dated within 14 days of the cart. No interval excludes zero on availability-proven targets. Neither pre-registered kill (E3, the interleave) judges the list that is carried forward.

Reruns are in `critic2/` (`fol.py`, `pool.py`, `rdate.py`). They use the pinned graph crawl-20261017T184704, discographies from crawl-20261017T200735, and the author's own `rev_c22.parquet`.

## Earlier findings, ruled

| Earlier finding | Ruling | Why |
|---|---|---|
| Fatal 1: S dominated by feed-mix and plain recency | resolved | Feed-mix was pre-registered in amendment 3 and run on unseen cart origins. R1 fired and S is dropped. |
| Fatal 2: the kill cannot kill | **not resolved** | E3 is a genuinely forward test, which is good. But its kill is on U-mix, and the interleave is U-mix against feedF-mix. The bet carried forward is feed-mix and feedF-mix, and no registered criterion can kill it. If U-mix loses the interleave (R2 says it will), that kills U-mix, and the feed list looks better. |
| Two-origin fragility | resolved (conceded) | The analysis was redone at cart level. The same fragility reappears (one 1-target cart is 6.25 points), and the report says so. |
| Macro inflates small origins | not resolved | It got worse with carts. Two 1-target carts weigh as much as the 76-target cart, and the headline (15.21, +9.26) is still macro. Micro on E1 is 10.1% against 7.1%. Micro is reported beside, but it is not the lead. |
| Strict interval as corroboration | resolved | Dropped. |
| Missing EASE^R and 012 | resolved | Both run, untuned at three lambdas. Both are below popularity pre-ship. Tuned RP3β is still absent (minor). |
| Transfer (fan tau) | resolved | Withdrawn. The metric is on the person directly. |
| Online test against the wrong arm | **not resolved** | It now runs U-mix against feedF-mix. That tests R2's claim, already dead offline. It does not test the bet against popularity, the shipped list or Bandcamp's feed. |
| Prereg order unverifiable | resolved for amendment 3 | The sha256 matches. prereg.md was last written at 20:26 UTC, before rev_q_light.parquet (20:27 UTC). The dashboard keeps only the latest message, so the posted hash cannot be checked externally. |
| Crawl arithmetic (+1.8) | resolved | Withdrawn. |

## New problems

1. **The offline gain is the feed's own release-day push (`pool.py`).**
   - On E1, all 15 feed-mix hits that popularity misses were released 0.1 to 13.2 days before the cart.
   - On E1b, all 12 were released 0.7 to 13.8 days before.
   - Median release age of feed-mix's hits: 29 days (E1) and 12 days (E1b). Popularity's: 53 and 29.
   - The 2025-08-02 cart was published 3 hours before the purchase (15:16 to 18:34 UTC). The report calls it "not available at T", but it was available. It was bought within hours of Bandcamp's release notification.
   - So offline recall measures exactly what the feed and the emails already deliver. Under the report's own online credit rule (only releases not yet seen in the feed), these hits would almost all earn zero.
2. **Pooled 2022+, availability-proven (38 carts, 697 targets; exploratory).**
   - Feed-mix minus pop|w=60: micro +1.72 [-0.52, +4.34], discordant 25:13 (p 0.07). Macro +1.86 [+0.00, +3.78].
   - Rec-mix (owned, no follow filter) minus pop: micro +1.00 [-0.90, +3.27].
   - The ordering of the pure and mixed lists flips between periods. Pure feedF loses to feedF-mix on E1 (micro -2.51) and beats it on E1b (+2.38). The choice of list is not stable.
3. **The follow list is truncated, and the follow filter's gain is not as-of (`fol.py`).**
   - following_bands was fetched for 10 pages, and the last page says `more_available: true`. The oldest follow seen is 2019-12-31. Owned bands first bought from 2014 to 2019 are 0 to 16% "followed", against 78 to 93% from 2020 on.
   - 71% of follows fall within a day of the first purchase (auto-follow on purchase). "Followed" is mostly "owned and not unfollowed by today".
   - The filter's whole gain over rec-mix is the 5:1 (E2) or 1:6 (E1) discordance. It uses today's list, so bands unfollowed between T and today are silently excluded. That is survivorship from the future, and it cannot be bounded without unfollow history.
   - The clean comparator is rec-mix. Rec-mix's edge over popularity has no interval above zero anywhere.
4. **E3 is slow, and its power is weak.**
   - Carts arrive at about 6 a year since 2024, so 6 carts is about a year, not "months".
   - About 30 targets gives 2 to 4 hits a list, so a point-estimate kill turns on a single hit.
   - E3 is post-ship by construction. The one post-ship origin already has the feed lists last (1 hit, against 3 for pop|w=120 and 5 for EASE l=300).
5. **Minor.**
   - "Quarterly loses 2 to 4 hits" understates U-mix on E1b (22 against 17).
   - "No publish dates exist" is mostly right: 9.4% of release_date values carry a time of day.

## Tests demanded

- An amendment, before any E3 label exists, that registers E3 and the online kill on **feedF-mix** (and feed-mix) against the best baseline.
- An online arm that can answer the objection: feedF-mix against the shipped Albums list or popularity, with seen-state, crediting only releases the feed had not shown. Predict and register the share of feed-list plays that will be credited.
- Report the headline micro first. Keep 1-target carts out of the macro mean, or weight carts by their targets.
- Use rec-mix as the as-of stand-in for the feed. If kept, the follow filter must be argued from a follow list captured before T (none exists), or dropped.
- Fetch the rest of the follow list (more_available is true), then rerun the feed lists.
- Split hits by release age (14 days or less, against more). Only hits on releases older than the feed's window can count as Bandpass's value offline.

## What would change my mind

Any one of these would:
- On availability-proven targets, a feed-like list beats popularity with an interval above zero on releases older than 14 days at T. That is the part the feed no longer surfaces.
- E3 or the online test, registered on feedF-mix, prefers it on releases the person had not already seen in Bandcamp's feed.
