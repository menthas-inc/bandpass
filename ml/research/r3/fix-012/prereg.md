# r3-fix-012 pre-registration

Written 2026-10-18 after the parity test (0 calls, done, see notes.md) and before any ranker is scored on the pin
`ml/data/snapshots/crawl-20261018T183556.db`. Hashed into `prereg.sha256` when written.

## What is compared

Rankers (album unit, history = the fan's page albums left in the graph):
- **012f**: `lib/port012.Port012(served=True, split="bucket")` with the fix (`fill=False`), the shipped
  hyperparameters (l2 0.01, 120 steps, 400 / 1,000 candidates). Trained on train-bucket fans **minus every fan of the
  uniform, R0 and ooe designs** (so nothing is fitted on any evaluated fan). At scoring the person's wishlist seeds and
  the social term are off for query fans, as in rescore.py.
- **012bug**: the same with `fill=True` (continuity with Synthesis 2's 012s).
- **ease1000**: EASE^R, lambda 1000, degree-2 core, evaluated fans' rows dropped (rescore.py's form).
- **rp3** (alpha 0.5, b 0), **RP3\*** (alpha 0.5, b 0.25), and **RP3b\***: alpha 0.5, b chosen on val per protocol from
  {0, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5} by uniform-val R@100.
- **pop60m**: reference only.

Protocols, as `r2/synthesis/rescore.py` (cases built by the same code, re-seeded `r3-fix-012:<mode>:<fan>`):
- **RH** (primary): seeded random 20% (at least 2) of each fan's page albums hidden, removed from every source; graph
  as of today, admissible fans (rescore's graph).
- **RHC**: whole 72 h carts hidden.
- **TC**: carts starting in [T, T + 30 d) at the six rescore cutoffs, strict as-of graph.

Populations: the 5,000-fan uniform holdout (`holdout-2026-10-18-5000.csv`), R0, ooe, fans with an exact page.
**Confirmation = train-bucket uniform fans** (nothing fitted there: 012f excludes them from training, RP3's b is chosen
on val, EASE and rp3 have no fitted parameter here). **Selection and replication = val** (uniform, R0, ooe reported
apart). Locked never. Weights 1/pi (constant within uniform).

Statistics: R@100 primary, R@20 and nDCG@20 beside; paired differences in points; fan bootstrap 2,000 draws, seed 0
(TC also fan x cutoff). The reach ceiling next to every table.

## D1: fixed 012 vs EASE and RP3 (Synthesis 2, disagreement 1)

On train-bucket uniform, per protocol P, best_P = the better of ease1000 and RP3b\*_P by point R@100 on that population
(the baseline gets the benefit of the choice).
- **012f below** if the R@100 interval of 012f minus best_P lies wholly below 0 under RH or under RHC.
- **012f above** if it lies wholly above 0 under RH and RHC, and TC's two-way interval is not wholly below 0.
- **tie** otherwise.
- Val gives the same verdict or the result is "not settled".

Predictions (from Synthesis 2): RH tie at R@100 with 012f ahead at R@20 and nDCG@20; RHC 012f below at R@100 (about
-1); TC tie.

**Kill** for the claim "the fixed 012 is an equal of EASE and RP3 and can stay the served Albums ranker": D1 is
"below" under RH on train-bucket uniform, or "below" under both RHC and TC.

## D2: RP3's popularity penalty (disagreement 2)

b_P selected on val per protocol. On train-bucket uniform, compare RP3 at b_RH and at b_TC under each protocol.
- If b_RH beats b_TC under RH (interval above 0) and loses under TC (interval below 0): the penalty is protocol-dependent;
  b_RH is the catalog setting and new releases belong to the age route.
- Otherwise one b serves both, and it is b_RH (RH is primary).
- If val selects the same b under RH and TC, the disagreement does not reproduce on the new pin.

## D3: what each feature of 012 buys (descriptive, val uniform, RH and RHC)

Each feature removed from the learned score (its column zeroed in training and scoring rows; the prior cut and pool
unchanged), refit; also walk only, and the prior weights untrained (what training adds). Reported as R@100 and R@20
change against 012f with intervals. Predictions: walk carries most; ownBand is second under RH and loses most of its
value under RHC (cart siblings); genre features near 0. Control: 012f trained and scored on the degree-preserving
shuffled graph (`ek.shuffle_X`) must lose most of the walk's value.

## D4: history length and density (descriptive, train-bucket uniform, RH)

- History terciles: cut points from the fans' history lengths before any scoring. 012f minus ease1000 and minus
  RP3b\*_RH per tercile, and the top-minus-bottom contrast with a bootstrap interval. Prediction: 012f's advantage is
  largest for short histories (band features help when the walk is thin).
- Density: the same RH cases on the full graph (every crawled fan, not only the admissible ones), 012f minus RP3b\*_RH
  and (if the heavy slot allows) minus ease1000. Prediction: 012f's margin shrinks on the denser graph.

## Not changed by results

The grids, populations, seeds and rules above. Anything added after the first scored row is labelled post hoc.

## Addendum 1 (2026-10-19, after D1 to D3 were read and after the val-only exploration in `blend_explore.py`; before any blend score on the train bucket or under TC)

Exploration (val uniform, post hoc): RP3 (alpha 0.5, b 0.2) plus w x log1p(history albums by the candidate's band),
on 012's log1p(1e4 x walk) scale, beat RP3 alone at every w in {0.5, 1, 2} under RH and RHC; w = 1 was best or tied
under both (RH +3.37, RHC +1.09 R@100).

**H5.** BLEND = RP3 b 0.2 + 1.0 x own-band, fixed now, on train-bucket uniform fans:
- **promoted** if BLEND minus the best of {RP3 at b_P, ease1000} has an R@100 interval wholly above 0 under RH and
  under RHC, and TC's two-way interval is not wholly below 0;
- **killed** if the RHC interval reaches 0 or below, or TC's two-way interval is wholly below 0;
- BLEND minus 012f reported beside it under all three.
TC uses the same six cutoffs and carts as D1, train and val uniform. Nothing else is tuned.

## Addendum 2 (2026-10-19 UTC, after critique 1; written and hashed before any test below is run)

Already seen, so not confirmatory here: critic 1's masked new-band numbers on train-bucket uniform under RH and RHC
(`critic1/restricted_an.py`), its per-cutoff TC signs and R0 TC popularity (`critic1/tc_pop.py`). Nothing else below has
been run. Registered kills of D1 to D4 and H5 stand as written; nothing here moves them. Shared definitions:
- **in-graph new-band target**: a target in G whose band is not the band of any history album; **known-band**: in G and
  its band is a history band (out-of-graph targets are reported apart, as the critic asked).
- **masked list**: every album of a history band scored 0 (never ranked).
- RP3 is alpha 0.5, b 0.2 unless named. Paired fan bootstrap 2,000 draws, seed 0; TC also fan x cutoff (two-way).
- Populations as before: train-bucket uniform confirms, val uniform replicates, locked untouched.

**A1. Symmetric discovery test (direction 1).** 012f masked against RP3 masked, on in-graph new-band targets, hits@100
and hits@20 per 100 targets. Confirmatory: TC train uniform (two-way). Replication: RH, RHC and TC val uniform.
**Kill** of "RP3 finds more new-band albums than 012f": RP3 minus 012f at @100 has a TC train two-way interval reaching
0 or below, or an RH or RHC val interval reaching 0 or below, or any @20 interval (TC two-way, RH/RHC val) lies wholly
below 0.

**A2. 012 as a reranker over RP3's pool (reach against order).** 012rr: candidates are RP3's top 3,000 (history and the
person's albums excluded, no band cap), rows built with 012's features. Two weight sets: 012rr0 uses 012f's fitted mu,
sd and w as they are; 012rr is refit (same training cases, l2 0.01, 120 steps) on rows from RP3's top 400 for each
training case. Compared with RP3 at R@100 and R@20 on all targets and masked on new-band targets, train uniform under
RH, RHC and TC (two-way), val beside.
- **rerank** replaces the swap if 012rr minus RP3 on all targets at R@100 lies wholly above 0 under RH and RHC and TC's
  two-way interval is not wholly below 0, and 012rr masked minus RP3 masked on new-band targets is not wholly below 0
  under RH or RHC.
- **swap** (direction 1 as written) stands if 012rr masked minus RP3 masked on new-band targets is wholly below 0 under
  RH and RHC.
- otherwise not settled, and the simpler ranker (RP3) is the recommendation.

**A3. Equal tuning budget.** RP3 alpha in {0.25, 0.5, 0.75, 1.0} x b in the D2 grid (28 settings), EASE lambda in
{300, 1000, 3000} (three, as BLEND's w), each chosen on val uniform per protocol by R@100. On train uniform: D1 and H5
are re-judged against the tuned best baseline with their own rules and reported beside the registered verdicts, which
stay as they were. BLEND is not re-tuned.

**A4. The own-band list (direction 2).** Candidates: albums of history bands, not in the history and not the person's.
Four orders: **OB** = log1p(owned albums of the band) + log1p(1e4 x RP3 / max) (BLEND within known bands);
**NEW** = newest first by the album's first edge date in the graph (the feed's order, as far as the graph sees it);
**POP** = in-sample popularity; **CNT** = owned albums of the band alone, ties by seeded random order. Metric: hits@20
per 100 known-band targets (the slot is 20). The best trivial order is chosen on val uniform per protocol.
**Kills** (direction 2 dropped if any fires):
- OB minus the best trivial order on TC train uniform has a two-way interval reaching 0 or below;
- (registered in the first report, now in the prereg verbatim) within known-band targets, OB fails to beat RP3 b 0.2
  (unmasked) under TC: two-way interval reaching 0;
- (also from the first report) on known-band targets whose band the fan did not follow before the cart (TC; the 300
  r3-age-route following_bands answers, 100 train and 200 val uniform fans; a band absent from a truncated follow list
  is unknown and left out), OB's lift over RP3 b 0.2 at hits@20 falls below half its lift on all known-band targets of
  the same fans. With fewer than 30 not-followed known-band targets the check is "not settled (power)".

**A5. Layout at equal slots.** TWO = RP3 masked top 80 + OB top 20 (and 16 + 4 at 20 slots) against BLEND's top 100
(top 20): hits per 100 targets on all targets and on new-band targets, train uniform RH, RHC, TC two-way.
A separate slot is preferred if TWO minus BLEND on all targets is not wholly below 0 under any protocol and on new-band
targets is wholly above 0 under RH and RHC. Otherwise the registered single list (BLEND, H5) stands.

**A6. The person (diagnostic, never a verdict).** The person's carts since 2024-01-01 (72 h), album unit, strict as-of,
pre-ship and post-ship apart: 012 as served (Port012 served, 3,000 cut, wishlist seeds, social term, the person in
training) against RP3 b 0.2, BLEND and pop60m; paired R@100 over carts; Kendall tau between the person's order and the
fan RH order over those rankers. Labelled exposure-confounded.

**A7. RH/TC divergence (descriptive).** Per ranker, rank under RH and under TC; the target mix by protocol (in graph,
known-band, first edge within 60 days of T); per-ranker R@100 by that mix; why pop60m leads val R0 under TC.

## Addendum 3 (2026-10-19 UTC, after addendum 2's results; forward-looking only, nothing above changes)

**A8. Online check of direction 1 (proposed, not run).** On the person's Albums tab, team-draft interleaving of RP3
(alpha 0.5, b 0.2) with history-band albums removed against 012.2 as served, credited by plays that start from the tab
and log the list origin. Stop at 200 sessions with a credited play. **Kill:** 012.2's credited share is 50% or more, or
the early-skip rate of RP3's credited plays exceeds 012.2's by 10 points or more (about 390 plays per arm). Labelled
exposure-confounded; it can stop direction 1 but not confirm it alone.

**A9. Round 4 offline, on the next pin (not run).** The A1 and A2 comparisons rerun unchanged on the next pinned snapshot,
train-bucket uniform. Kill: RP3 masked minus 012f masked on in-graph new-band targets at @100 has a TC two-way interval
reaching 0, or 012rr masked minus RP3 masked lies wholly above 0 under RH or RHC.
