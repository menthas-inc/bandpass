# r3-break-graph: critique 1

Reviewer: critic 1. Pin `crawl-20261018T183556`, 0 calls. Every number below I either re-derived from the
author's parquets with my own code or ran fresh; the scripts were fed to `ml/bin/py` on stdin and their only outputs
in this folder are `out/critic1_pop_m0.parquet` and `out/critic1_rhm_val.parquet` (+ `out/parts/critic1_rhm_val_*`).

## Verdict

**Promising as a measurement direction; its headline decomposition is not identified.**

What holds:
- The RH graph-vs-popularity margin replicates (val, train; shuffle control at chance).
- The forward as-of margin is much smaller (rp3 +1.33 [+0.64, +1.98]).

What does not hold as stated:
- "57 to 67% of the RH margin is explained by carts and bands" is confounded with halving the history. Against a
  history-matched random holdout, which I ran, the share is 49% [38, 58] for rp3 and 59% [49, 67] for RP3* (finding 1).
  The direction survives; the number does not.
- "62% of the forward margin is other fans' later purchases" mislabels legal freshness and page-horizon loss as
  leakage (finding 2).
- The deltas are against the best *popularity* ranker, not the best baseline. Against the no-walk band list `own`,
  the graph loses under RH. Forward as of, it wins by +0.95 [+0.28, +1.66] for rp3 only; RP3* ties (finding 3).
- "The graph beats popularity for discovery" (A1) rests on a +0.03 lower bound, one of two rankers, uncorrected, and
  ties at R@20 (finding 4).

Direction 2 (the three-segment router) has no evidence yet. Its kill, as written, would run on the fans whose post
hoc split invented it (finding 6).

## Pre-registration and leakage checks

- **Prereg timing.** The first 77 lines of today's `prereg.md` hash to the frozen `ff181b9b...` (18:58 UTC, 14:58
  local). The first ranker output (`log_rhcb.txt`) is 15:18 local, so the body came before any ranker row.
  Addendum 1 was appended at 17:00 local (hash `cb8216d8...`), after FWD val and its post hoc split were read, and
  before the first FWD train part (17:13). That order is honest. A1's threshold was set after seeing val's band-new
  tie (+0.85 [-0.26, +1.97]), and the report says so.
- **Buckets.** Cases come from val, then train. `ek.bucket` decides the bucket, and no locked fan is a case. Locked
  fans do sit in the graph as neighbour rows, as in every earlier round; that is not a read of their targets.
- **Self-exclusion.**
  - RH family: `drop_edges` removes each case's hidden (fan, album) pairs from every source, buyer lists included,
    and `rp3beta` zeroes the case's own row.
  - FWD: a case fan's edges at or after its cart's start leave every source.
  - Correct.
- **Negatives.** None are sampled. `evaluate` ranks the full candidate set, minus the history and the person's items.
- **Cherry-picking.** None found. Case draws are md5-seeded per fan, and the populations are the whole strata with
  an exact page.
- **Untuned baselines.**
  - rp3 (a 0.5, b 0) and RP3* (b 0.25) are frozen from earlier rounds; pop60m, pop2 and popall are untuned windows.
  - The brief's band-level popularity is missing, and EASE was dropped. The comparison set is therefore not the
    evidence standard's item 4 set.
- **Popularity time asymmetry in FWD-asof.** pop60s counts edges in [s - 60 d, s). The as-of graph stops at m0, on
  average about 15 days earlier. I recomputed popularity at m0 (pop60@m0, `out/critic1_pop_m0.parquet`; its 11,262
  rows match their targets one for one):
  - all targets: rp3@asof - pop60@m0 +1.46 [+0.76, +2.10] (theirs +1.33). The asymmetry is small overall, +0.13
    [-0.14, +0.39].
  - new releases from new bands: pop60s - pop60@m0 +0.92 [+0.54, +1.39]. That accounts for 0.92 of the reported
    2.43 gap, which becomes 1.52 [0.93, 2.13] once popularity is cut at m0 too.

## Findings

### 1. RHCB halves the history, so "explained share" is not a share of artefact

Hiding is by component until 20% is reached, so big carts and bands overshoot. Uniform val, per case:

| Protocol | Hidden, mean | History, median | Share hidden |
| --- | --- | --- | --- |
| RH | 16.3 | 73 | 19.5% |
| RHB | 20.1 | 69 | 24% |
| RHC | 25.4 | 62.5 | 30% |
| RHCB | 42.2 | 38 | 46% |

Delta(RHCB) therefore mixes two changes: siblings removed, and half the history gone. Under the
history-length-matched control (RHM), I hid a random set of each fan's albums of the same size as that fan's RHCB
hidden set:

RHM matches RHCB's hidden count on all 864 common uniform val fans: 42.2 hidden per fan, against 16.4 under RH.
Rows are in `out/critic1_rhm_val.parquet`, made by run.py's RH path with k set per fan; there is no 012n row. On
those 864 fans, with a joint fan bootstrap:

| Ranker | Delta RH | Delta RHM | Delta RHCB | RHM - RHCB | Share vs RHM | History loss, share of RH |
| --- | --- | --- | --- | --- | --- | --- |
| rp3 | +8.49 | +7.16 [+6.37, +7.98] | +3.68 | +3.48 [+2.57, +4.40] | 49% [38, 58] | 16% [9, 22] |
| RP3* | +9.91 | +7.92 [+7.10, +8.75] | +3.25 | +4.67 [+3.77, +5.52] | 59% [49, 67] | 20% [14, 25] |
| own | +10.66 | +9.40 | +0.88 | +8.52 | 91% | 12% |

Shrinking the history accounts for 16 to 20% of the RH margin. Against the matched control, siblings account for 49%
(rp3) and 59% (RP3*), not 57% and 67%. The qualitative claim survives, since about half the graph's RH margin is
siblings. The numbers in the report overstate it by about 8 points and should be restated against RHM.

### 2. The forward "leak" is not only later purchases

rp3@today - rp3@asof measures every edge dated at or after m0. That bundles three things:
- (a) the ~15 days of pre-cart edges in [m0, s), legal at serve time;
- (b) truly later purchases;
- (c) the page horizon: pages are the newest 100 items. 33,526 of 38,969 page fans have a full page. At m0 =
  2025-10-01, 43.7% of them have their whole page after m0 (26% at 2026-03, 1.8% at 2026-09). Only 37% of page edges
  predate 2025-10. The as-of graph at early m0 is a heavy-buyer-depleted graph that the extension never had, not the
  graph as of m0.

The leak does not grow with the length of the future window:
- 2025-10 to 2026-03: +2.38 [+1.51, +3.26];
- 2026-04 to 2026-09: +2.07 [+1.40, +2.75].

If later purchases were the mechanism, six to twelve months of future should leak more than one to six. The flat
profile points at (a) as much as (b). The author's own crawl proposal (cut at s, at m0, at s - 30 d) is the test
that decides this. Until it runs, "62% of the forward margin is other fans' later purchases" and "the leak-free margin
is a seventh of RH" are unidentified. The as-of number is a lower bound on the margin the extension would see at s,
not the leak-free margin.

### 3. Deltas are against the best popularity ranker, not the best baseline

The brief (item 5 and the Synthesis 2 steer) asks for paired intervals against the best baseline.
- Under RH the no-walk `own` is the best ranker on every uniform population (val 11.97 vs rp3 9.98). So "graph
  beats the baseline by +9" is false under RH: the graph loses to a band list.
- FWD-asof train: own 2.53 > pop60s 2.15 by level.
  - rp3@asof - own: +0.95 [+0.28, +1.66];
  - RP3*@asof - own: +0.27 [-0.39, +0.86], a tie.
  - Split by cut: 2025-10 to 2026-03 rp3 - own +0.01 [-0.99, +1.05], a tie; 2026-04 to 2026-09 +1.66 [+0.73, +2.56].
- The right non-graph baseline is own's band shelf, then popularity: direction 2's two non-graph segments merged.
  It was never run, and it is what the graph has to beat.

### 4. A1 ("graph beats popularity for discovery") is not shown

- rp3@asof - pop60s on new-band targets: +0.68 [+0.03, +1.29].
- RP3* -0.12 [-0.73, +0.48]; R@20 +0.02 [-0.40, +0.43].
- With popularity cut at m0: rp3 +0.74 [+0.08, +1.36]; R@20 +0.30 [-0.08, +0.69].
- This is one of two rankers, after 7 registered tests x 2 rankers plus 3 addenda, with no correction.
- Any family-wise correction puts both intervals across zero. The brief's rule ("an interval that includes zero is no
  effect") makes this not shown, which is what the prereg's own wording gives when both include zero. Calling it
  "survives" overstates it.
- At R@20, which is what a fan sees, there is no discovery effect on either ranker.

### 5. Protocol agreement, required by the brief, was not reported

Item 3 asks for Kendall's tau between RH and the time cutoff on a common subset. The author reports tau among RH
variants only. On 2,230 common train fans, over the five rankers both protocols share (pop60m/pop60s,
popall/popall_s, rp3, RP3*, own), RH vs FWD-asof gives tau = 0.20:
- RH: own > RP3* > rp3 > popall > pop60m;
- FWD-asof: rp3 > RP3* > own > pop60s > popall.

The protocols diverge, which supports the author's thesis that RH misorders. The report should lead with this
rather than the RH-internal taus. It also means RH's choice of RP3* over rp3 does not transfer.

### 6. Direction 2 is untested, and its kill is circular

- The segments are post hoc on train, the same train fans its kill would be scored on. The age boundary comes "from
  the age-route direction's train-bucket choice". A router built from a split on the same fans will beat its parts
  there almost by construction. Val was also already read (`posthoc_fwd.txt`), so both visible buckets are spent.
  A decisive kill needs fresh fans: the locked bucket (once) or a new holdout draw.
- The segments are disjoint, so reciprocal-rank merging gives each segment about a third of the top 100 whatever its
  share of targets. Band repeats are 12.6% of targets, so the shelf would take roughly 33 of 100 slots. The merge
  weights need to be set (on train) before the kill.
- "First seen" is computed on the whole pin (`firstseen.parquet`), not on the as-of graph the router would see. Its
  minimum is legal at s, but the page horizon makes old releases look young. The serve-time feature must come from
  Gm.
- The "pop wins new releases" gap is about 38% pop freshness (finding, above). It survives at 1.52 but is smaller.

### 7. Omissions against the evidence standard

- nDCG@20 is not reported.
- Band-level popularity is missing (item 4).
- No EASE row is reported.
- Equal tuning budget: the hand-off tunes RP3beta over four factors and leaves popularity's window, decay and the
  own+pop combination untuned. That repeats the asymmetry item 4 forbids.
- Ties break by entity index (`tie_seed` unset). The evaluate docstring calls this non-neutral, and it matters most
  for popularity's integer counts at the R@100 boundary.

### 8. The locked-bucket kill for direction 1 is too lenient

"Withdrawn if the upper bound is <= 0" keeps the claim alive on a tie. For a claim that the graph *beats* popularity
on discovery, survival should need a lower bound > 0 against the best non-graph baseline (own shelf + popularity),
with popularity tuned on the same budget, and R@20 reported beside it. The kill also names rp3 only, chosen after
RP3* failed on train.

## Tests demanded (all 0 calls)

1. History-matched RH: done here for val (finding 1). Repeat it on train, and restate every explained share
   against RHM, not RH.
2. Forward with the graph cut at the cart's start s, per case (and at m0, s - 30 d). It separates legal freshness
   from later purchases. Report leak = rp3@today - rp3@s.
3. Page-horizon control: FWD-asof restricted to graph fans whose page reaches back before m0, against today's graph
   restricted to the same fans.
4. Every delta against own and against an own-shelf + pop60 merged list, plus nDCG@20.
5. Band-level popularity and an equal tuning budget for popularity (window 7 to 365 days, decay) before the cloud
   RP3beta search.
6. Direction 2: fix the merge weights and the age boundary on train, then score once on fresh fans. Use Gm's own
   first-seen date.
7. Tau between RH and FWD-asof (5 shared rankers), in the main table.
