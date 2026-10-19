# Critique 1: r1-person, "The person as n=1"

Reviewer: r1-person-critic1. Pinned snapshot `crawl-20261017T184704`. Exploration snapshot `crawl-20261017T194515`, the one that holds the author's 240 band_details.
My reruns are in `critic1/`: `checks.py`, `checks.py mix`, `tau.py`, `lag.py` and `selfcheck.py`. None of them makes a call.

## Verdict: promising, for the evaluation protocol only

- **Direction 1 (cart origins with an MDE gate).** It reproduces. It survives its own kill criterion, which I ran because the author did not. It also survives the oracle-timing objection. It is a sound protocol choice, but not yet a finding about recommendations.
- **Direction 2 (H6, owned discographies).** The ceiling claim reproduces. The ranking claim does not: under the author's own model, the list H6 would actually serve ties popularity on the 2024+ carts. As pre-registered, the primary test pools 23 carts from 2022-23. On those carts popularity is crippled by right-censoring in the crawl, so the test can pass for a reason that has nothing to do with the product.

## What I reran

| Check | Result |
| --- | --- |
| Quarterly vs cart ceiling, cart mean (author) | album 41.2 -> 50.8, track 25.0 -> 29.6: **reproduced** |
| The same comparison as a micro mean over the same targets | album 47.2 -> 60.7, track 31.0 -> 41.2. The lift is not an artefact of weighting. |
| Album R@100 for pop w=60, micro | 3.37 -> 7.06 |
| D1's kill: Kendall tau between quarterly and cart orderings, 11 configurations (pop x5, rp3 x4, ctl own and random, no EASE^R) | album R@100 0.74, AUC 0.71; track R@100 0.78, AUC 0.89. All are below 0.9. |
| MDE at cart level, quarterly vs carts | album 4.58 -> 3.91; track 2.29 -> 1.48. **D1 survives** its criterion. |
| Best album configuration, by design | quarterly picks pop w=120 (4.84); carts pick pop w=60 (5.95). The design changes the winner. |
| Cart origins moved 1 and 3 days earlier (the same targets, since the gap is over 72 h) | album pop60 5.95 / 5.67 / 5.90; track 2.67 / 2.94 / 2.71; ceiling 50.8 / 50.5 / 50.2. **Knowing the exact cart moment adds nothing**; being within days of it, instead of months, adds everything. |
| Self-exclusion | The person has 0 edges as a fan and is never a row of G. Correct. |
| H6 ceiling under the pre-registered 120-day window | 2024+: 63.2 (author: 66.5, any release before the origin). 2022-23: 46.4 (author: 49.4). Pooled: 53.3. |
| **The H6 list as served** (H6 top 50 plus pop ranks below 50), not the 150-item union the report gives | 2024+: **6.0, against pop top-100 6.0**, difference +0.09 [-1.70, 1.80]. 2022-23: 7.1 against 3.3. Pooled 39 carts: +2.31 [0.17, 4.78]. These are model-based. |
| The same with the owned-band population release rate (1.14 per 120 days; the 150 sampled bands excluded the 90 outcome-selected ones, which release 2.8-3.3) | Unchanged: 2024+ +0.09; pooled +2.24 [0.10, 4.74]. |

## Leakage check

- **Global cutoff.** `as_of` keeps only edges dated before T. Buyer lists are kept only for items the person had before T. Fans are admissible only through those lists, dated before T. Undated 20-item page items enter at the last millisecond of their month, which errs on the safe side.
- **Self-exclusion.** Verified: the person is not a fan row.
- **Buckets.** Fan buckets were used only in P3-fan, on validation.
- **The person's holdout.** No ranker was tuned on it, except P3b by forward chaining.
- **Crawl selection on future overlap.** The strict sensitivity covers it: album ceiling 50.8 -> 49.4, pop unchanged. Reproduced from `out/strict.md`.
- **The person's holdout is tuned on, in spirit, by H6.** The 120-day candidate window and the 50-slot split were chosen after the author saw the release-age distribution of the *same carts' targets* (36% / 52% / 68% within 30 / 60 / 120 days). Those carts are the H6 test set. The 2022-23 carts were already spent as H5's confirmation set, so no untouched pre-ship carts remain.
- **Timestamps.** Addendum 2 says it was written at 19:45 UTC. prereg.md was last modified at 19:41 UTC, and h6_estimate.md was written at 19:46 UTC. So the addendum predates the estimate's output, but notes.md lists the estimate first. This is a small inconsistency, not a violation.
- **Discographies are fetched today, but release dates are as of the origin.** Deleted releases are missing, which is conservative. A reissue back-dated with an old `release_date` but uploaded after the origin could enter the any-release ceiling. That mostly falls outside the 120-day window.

## Fatal flaws

1. **H6's primary population cannot support the product claim.**
   - The pooled test covers 39 carts, 23 of them from 2022-23. On those carts the as-of graph is thin (ceiling 33) because the crawl is right-censored: each fan page holds that fan's newest 100 (or 20) items, and each buyer list its newest 1,000 buyers. This is not a "cold graph" the product would meet. It is an artefact of looking back in time through a crawl made today.
   - The author's own model, recomputed for the list H6 actually serves, gives:
     - +3.9 on 2022-23;
     - +0.09 [-1.70, 1.80] on 2024+, where the graph resembles deployment;
     - a pooled pass of about +2.3 [0.2, 4.8].
   - So the pre-registered primary is likely to "pass" on the artefact alone.
   - Amend the prereg **before** the band_details land:
     - primary: the 16 pre-ship 2024+ carts, with the post-ship cart reported separately;
     - pooled 2022+ demoted to secondary;
     - or require the same sign in both periods.

## Major issues

1. **The report's H6 "union" figures compare 150 items with 100.** The report gives 8.6 / 7.0 against pop 3.3 / 6.0, but the served list keeps only pop ranks below 50. On the 2024+ carts the honest model-based figure is 6.0 against 6.0.
2. **H6 has no ablation for its own mechanism.** The claim is "ranked by the person's band affinity", but the kill criterion compares only against pop w=60. Any 50 releases from owned bands in a 120-day window would test the candidate source, not the affinity ordering. It needs two control arms with the same 50/50 split:
   - owned-band releases ordered by release recency only;
   - the same releases in random order.
3. **The H6 hyperparameters were set on the test carts.** The 120-day window and the 50-slot split came from the release ages of these carts' targets. The prereg should say so, and the result should be read as confirmatory only on carts that were not used. Today that means future carts, or carts before 2022, which are too thin.
4. **The headline H6 ceiling is the wrong one.** 66.5 counts any release before the origin. The candidate set as pre-registered reaches 63.2 on 2024+ and 53.3 pooled. Report the windowed ceiling beside H6.
5. **D1's kill criterion is weak by construction, and the author did not run it.**
   - With 9 against 16 cases and 11 noisy configurations, tau below 0.9 is almost guaranteed. More cases mechanically shrink the MDE.
   - Survival shows only that the designs differ, not which is closer to deployment. They do differ: the best album configuration changes from pop w=120 to pop w=60.
   - My lag test is the better evidence that cart origins are not optimistic. A 3-day lag changes nothing. That still needs one fact about the product: Bandpass must rebuild within a few days before a purchase.
6. **The MDE comes from correlated competitors.** The per-cart standard deviation is the median over pop-window pairs. For a structurally different list such as H6, which replaces half the slots, the standard deviation will be larger: at band, ctl|own has sd 0.30 against a median of 0.09. Recompute the MDE from the per-cart H6 - pop differences once H6 runs.
7. **Candidate cost is understated.**
   - The 0.95 releases per band in 120 days comes from a sample that excluded the 90 most active owned bands.
   - It ignores the 105 real labels, which release far more.
   - The figure of about 870 candidates is therefore low. Weighting the rate over the population gives 1.14, and labels push it up further.
   - This matters for the cost estimate, but the ranking estimate barely moves.

## Unverified claims

- "Bandpass rebuilds when the person opens it, which is close to the moment before a cart." Nothing shows this. The brief says most purchases happen outside the extension.
- The product refresh at "300 calls a week plus 620 a month" was never replayed.
- "1.6 ceiling points per 100 calls, the same rate as finishing the 100-item pages": the comparison rate is not shown.
- "Zero calls" for H6 holds only once synthesis-r0's band_details land. At the latest snapshot `crawl-20261017T194849`, 651 band_details keys are in. **H6 depends on the current data-collection step**; D1 does not, and its test is done (above).
- Post-ship figures (ceiling 69.8, R@100 6.98 at track; album 78.4) rest on one cart.

## Credit where due

- P3, P2, P4 and H5 were pre-registered and killed honestly, and P3-fan gave the population test real power.
- Running the interval three ways (two-stage, cart-only, leave-one-cart-out) is good practice.
- Moving from quarterly to cart origins is the most useful protocol finding of the round for the person. It raises the album ceiling by about 13 points at micro level and shrinks the MDE, and a 3-day lag does not erode it.

## What would change my mind on H6

The test must use the full owned discographies, with the H6 blend served exactly as specified, and show three things:

1. On the 16 pre-ship 2024+ carts, the paired interval against pop w=60 excludes zero.
2. It beats the recency-only and random-order controls under the same 50/50 split.
3. The sign holds with origins 3 days earlier.

A pass on the pooled 39 carts alone would not change my mind.
