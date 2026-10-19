# Pre-registration: r3-age-route (cold start and catalog, separately)

Written 2026-10-18 before any test below was run. Pin `crawl-20261018T183556.db`. Hashed in `prereg.sha256`.

## Definitions (fixed)

- **Age of an entity at T** = days from its first dated edge in the as-of graph G (pages by `purchased`, the person's items'
  lists by `mod_date`, the held-out edges removed) to T. Every candidate has it. A crawled release date never routes; it
  only stratifies targets (K4).
- **Slices:** young_B = age <= B, catalog_B = age > B, B in {14, 30, 60, 90}. A target not in G is in no slice (it is
  the reach ceiling).
- **Slice metric:** for a slice S, the list is the ranker's scores with every entity outside S set to 0; per case, the
  share of its S-targets in the top K (R@100 primary, R@20 beside). Cases without an S-target do not count for S.
- **Protocols** (as `r2/synthesis/rescore.py`): RH (random 20%, at least 2, hidden edges removed everywhere, T = now),
  RHC (whole 72 h carts hidden), TC (72 h carts starting in [T, T + 30 d), strict as-of graph, cutoffs 2025-11-01,
  2026-01-01, 2026-03-01, 2026-05-01, 2026-07-01, 2026-09-01). Strata: uniform (the 5,000 holdout, pi 0.0345), R0, ooe.
- **Selection** on train-bucket uniform fans only. **Report** on val-bucket uniform fans (R0, ooe beside). Locked never.
- **Parents** (the best of them, not the weakest): pop60m, pop2, rp3 (a 0.5, b 0), RP3* (a 0.5, b 0.25), EASE
  (lambda 1000; on this pin a primal top-degree core if the dual does not fit), the fixed 012 (012s-nofill) if it runs
  on this pin's size; each said if missing.
- **Cold components** (fixed list): pop7/14/30/60/90 (day-precise distinct G fans with an edge in [T - W, T)); ownband
  (history entities sharing the candidate's band, ties by pop30); ownlabel (same, label ids only); coband / colabel
  (RP3 a 0.5 b 0 on the fan x band / fan x label matrix, the candidate gets its band's / label's score, ties by pop30);
  coldmix (logistic regression on train-bucket young-slice candidates over log1p of these components). followed
  (probe fans only, below).
- **Catalog components:** rp3 b in {0, 0.25, 0.5}, EASE lambda in {300, 1000, 3000, 10000}, fixed 012.
- **Routed ranker:** one list of 100, q slots (q in {0, 5, 10, 20, 30, 50}) given to the cold model's top young_B
  entities, the rest to the catalog model's top catalog_B entities, interleaved evenly (young item every 100/q slots).
  (B, q, cold model, catalog model) chosen on train under TC; q = 0 is the catalog model alone.
- **Separate lists:** the cold model's young_B list and the catalog model's catalog_B list, each scored on its own slice.
- Intervals: paired fan bootstrap (2,000) under RH and RHC; fan x cutoff (two-way) under TC.

## H0 (the first test, 0 calls): the parents' paired deltas by age bin

Bins (0,14], (14,30], (30,60], (60,90], (90,365], >365 days of first-sale age; uniform val; RH, RHC, TC; deltas on
targets in the bin (R@100 micro over in-bin targets, cluster bootstrap by fan).

Prediction: under TC, pop60m minus the best graph parent is > 0 in every bin up to 60 days and < 0 above 90; under RH
and RHC the same signs where a bin has 100+ targets.

**K0 (kills the direction):** under TC on uniform val no bin up to 90 days has pop60m (or pop2) minus the best graph
parent above zero with its interval excluding zero. Then the age route has no premise on this pin and the answer is
"one graph ranker".

## H1: a cold model wins its own slice

The cold model chosen on train (best of the cold components and coldmix, per B) beats the best parent restricted to
young_B on val, under TC, at R@100 in the slice.

**K1:** the TC two-way interval of (cold model minus best parent, young_B*, uniform val) includes or is below zero.

## H2: separate tuning buys something on each slice (the "one model is a trade-off" claim)

For each family (pop windows, rp3 b, EASE lambda) the setting chosen on the slice differs from the one chosen on all
targets, and on val the slice-tuned setting beats the all-tuned one on its slice.

**K2:** on both slices the slice-tuned minus all-tuned difference has an interval including zero (TC and RH) → separate
tuning buys nothing; separation is only a slot quota.

## H3: the routed list beats its best parent and loses under neither protocol

**K3:** routed (train-chosen B*, q*) minus the best parent on all targets, uniform val: fires if the TC two-way lower
bound <= 0, or if under RH the point is below -0.5 points with the upper bound below zero (wins TC, loses RH: flagged,
not shipped).

## H4: the cost of a fixed separate list

Separate lists at a fixed split (20 young + 80 catalog = the routed list at q 20) against the routed list at q*: report
the difference on all targets and on each slice. No kill: it is the price of the person's two-list shape, reported.

## H5 (if compute allows): one learned model with age against two

LightGBM lambdarank over the union of the parents' and components' top candidates, features = every component plus age;
one model on all candidates vs one model per slice (B*), fitted on train under TC, scored on val. Prediction: separate
>= single on young, equal on catalog. **K5:** single >= separate on both slices (intervals) → one model is enough.

## H6: elasticity per unit of density (RH, uniform val)

Non-case graph fans subsampled to 25%, 50%, 100% (3 seeds at 25 and 50). Report per slice the cold model minus pop and
the catalog model minus pop, and the routed minus best parent, against edges per album and fans in G. Prediction:
catalog gain rises with density; cold gain flat (pop-driven). No kill: a slope with its interval.

## H7: followed bands (probe, 300 calls)

following_bands for 300 uniform-holdout fans with a page: the first 100 train-bucket and the first 200 val-bucket fans
by md5("r3-age-route:" + fan) order. Followed bands and labels dated by `date_followed` (as of T). followed =
young_B entities of bands or labels the fan follows before T, ties by pop30.

Prediction: on the val probe fans under TC, followed minus ownband on young_B* > 0. **K7:** its interval includes
zero → following lists are not worth a crawl for other fans (the person's own follows stay in the product).

## K4 (stratifier check, not a kill of the route)

Of young_60 targets with a crawled release date, the share released within 365 days of T. Below 50%: "young" here means
"newly bought in the graph", not "new release", and the report says so.

## Kendall tau

Between RH and TC orders of the parents plus the routed and cold models, uniform val.

## Addendum 2 (2026-10-18, after critique 1; written before the tests below were run on val)

Bytes 1 to 6576 of this file are the original prereg (sha256 824b937c... in `prereg.sha256`; check with `head -c 6576`).
Nothing above is changed. What this adds:

**Deviations recorded, not new tests.**
- The registered H1 failed: train picked ownband, and K1 fired at B* 60 (+2.41 [-2.58, +8.24]).
- coldmix as reported in round 3 is *not* the registered model. It is a LightGBM lambdarank (200 trees, lr 0.05, 15
  leaves, no tuning) over every ranker's score plus age, built after K1 was seen. Every coldmix number is exploratory.
- K-D1a (in the first report, never in this file) stays as written and is reported, but it cannot fail and decides
  nothing. The new kills below decide the direction.

**Protocol fixes (fixed before the reruns).**
- TC coldmix is fit forward only: for a val cutoff T, train-bucket carts from cutoffs whose 33-day window closed by T.
  The first cutoff has no model and is left out of every TC coldmix comparison (all rankers on the same cases).
- RH and RHC: the TC train fit (every TC window closed by 2026-10-04, before RH's T, the pin's last edge), and, for
  K-P2, a model fit on RH train-bucket fans (the first 1,500 RH train cases, no EASE features).
- Best parent: the best of pop60m, pop2, rp3, RP3*, rp3b5, every EASE lambda run, and 012, chosen on the same cases.

**New predictions and kills (val now, reported; the locked bucket decides, opened once in the final report).**
- **K-P1 (the New tab as extra exposure, the product shape):** on all targets, per case, the hits of forward-fit
  coldmix's top 20 young_60 items that are not in the best parent's top 100, minus the best parent's hits at ranks 100
  to 119. Fires, and the separate learned list is killed, if the RH interval or the TC two-way interval includes or is
  below zero. Prediction: positive under TC, near zero under RH.
- **K-P2 (learned versus the one-liner):** coldmix minus ownband on young_60, in-slice R@20 (the tab's size), TC
  forward fit (two-way) and RH with the RH-fitted model (fan). If either interval includes zero, the New list ships as
  ownband, not coldmix. Prediction: TC above zero, RH includes zero.
- **K-P3 (the New tab taking slots):** the two-list split at 20 + 80 (coldmix young_60 + the best parent's catalog_60)
  minus the best parent's top 100, all targets. If the RH point is below zero with its upper bound below zero, the New
  tab must never take the graph list's slots. (Known to fire on val before this was written: -0.63 under RH. It is a
  constraint on the shape, recorded so it binds on the locked bucket.)
- **K-P4 (not just what the feed pushes):** coldmix without 012, coband, colabel, ownband and ownlabel, minus the best
  parent on young_60 (TC forward, R@100). And every coldmix variant on young_60 targets by a band the fan does not own
  (and, on probe fans, does not follow). If the no-band model's TC interval includes zero, the claim "most of the gain
  is not owned-band signal" is withdrawn.
- **H6 is withdrawn as support for the slot argument** (one seed, against pop60m). It is reported against RP3* on the
  one seed as description only.
