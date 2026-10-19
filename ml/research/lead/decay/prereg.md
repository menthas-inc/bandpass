# Time decay of a fan's history (the lead, 2026-10-18; the person's call)

Written before decay.py runs.

**Question.** Does weighting each history album by its purchase age (half-life h) in the walk's starting vector beat a flat history?
Taste drifts with time, not with item count, so the weight is 0.5^(age / h). Age counts from the case's origin: NOW under RH, the cart's start under TC. Only relative ages matter, because the walk row-normalises the history.

**Data.** Dataset release v2 (`ml/data/dataset/v2`, snapshot crawl-20261018T204615, 39,959 paged fans, including the depth-probe and ring depth pages). Uniform holdout, album unit, ego graph as the harness builds it.

**Rankers.**
- RP3* is lib.baselines.rp3beta with alpha 0.5 and beta 0.25.
- rp3 is the same with beta 0.
- Each runs with h in {90, 180, 365, 730} days and with no decay (flat).

**Protocols.**
- RH: random 20% of a fan's page items hidden. Fans with 2+ pages have older items among the targets, so the RH confound in density's H3b is partly gone.
- TC: carts in the 30 days after each of the six harness cutoffs, with history before the cart.

**Selection.** h is chosen on train-bucket uniform fans under RH, by RP3* R@100 (one h for both rankers). It is reported on val.

**Predictions and kill criteria (paired on cases, bootstrap 95%).**
- **P1.** On val under RH, RP3* at the chosen h minus flat has an interval above 0.
- **P2.** Under TC (cases pooled over the six cutoffs), RP3* at the chosen h minus flat has an interval whose upper bound is above 0, meaning it is not worse.
- **K.** If P1's interval includes 0, there is no evidence for decay at this scale. If TC's interval is below 0, decay is rejected even when RH favours it.
- **Subgroup, reported with or without significance:** val fans with 2+ pages (longer, older histories), where decay should matter most.

0 calls.

## Addendum (after the --quick run of 200 cases a split, before the full run)

RH cannot credit decay. It hides a random 20% of a fan's items whatever their age, so old purchases are targets as often as new ones. Down-weighting them can only lose; the quick run shows −1.2 to −3.7 points. P1 tested the wrong protocol.

TC asks the product's question, the next purchase given the past. So:
- TC decides.
- h is chosen on train-bucket uniform fans under TC (cases pooled over the six cutoffs, RP3* R@100).
- The prediction is that TC val at the chosen h minus flat has an interval above 0.
- K: the interval includes 0.

RH is reported as a sanity check, expected negative.
