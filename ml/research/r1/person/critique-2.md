# Critique 2: r1-person, "The person as n=1"

Second review, after the revision (addenda 3 and 4, notes items 11-19). Reruns in `critic2/`:
`leak.py`, `h6fix.py` (output in `critic2/out/`), `micro.py`, `lagpair.py`.

**Verdict: promising, for D1 as a protocol only.** H6 is honestly killed. The one decisive test left is the Build log,
which costs zero calls. Evidence 3, novelty 2.

## Rulings on critique 1

| Critique 1 issue | Resolved | Why |
|---|---|---|
| Fatal: H6's pooled 39-cart primary would pass on 2022-23 censoring | yes | Addendum 3 moves the primary to the 16 carts since 2024. The sha256 in `out/prereg-addendum3.sha256` (20:16:17 UTC) matches prereg.md up to addendum 4 byte for byte. The H6 parquets are dated 20:19 and later. On the pooled set H6 - pop came out at +0.49 [-1.92, 3.66], so the artefact I predicted did not materialise either. |
| The 150-item union compared with 100 items | yes | Withdrawn. Only the served list is reported. |
| No ablation of band affinity | yes | C-rec and C-rand use the same 50/50 split. H6 beats neither. |
| Window and split fitted on the test carts | yes (disclosed, moot) | It cannot be undone on these carts. It is now disclosed beside every H6 number, and H6-F was withdrawn once H6 died. |
| Headline ceiling counted any release, not the 120-day window | yes | Windowed and any-release ceilings are now reported beside every H6 number. See new issue 2 on how they are averaged. |
| D1's original kill was untestable and never run | yes | The critic's run is recorded and the criterion is unchanged. D1-lag and D1-build were added. |
| The MDE ignored per-comparison variance | yes for H6 | H6 now has its own MDE: 2.2 from the per-cart sd, 2.8 from the two-stage interval. The rule was not applied to D1-lag (new issue 3). |
| Candidate cost understated | yes | Measured on all 906 bands and 147 labels: 1,161 candidates per cart, 1.34 releases per entity per 120 days. |
| Unverified: Bandpass rebuilds near the cart | yes (withdrawn) | D1 is now stated as conditional on the Build cadence. The cadence itself is still unknown. |
| Unverified: 1.6 points per 100 calls | yes (withdrawn) | |
| Unverified: zero calls for H6 | yes | The band_details landed between 19:48 and 20:07 UTC, before addendum 3. |

## Leakage check

- The global cutoff, self-exclusion and buckets are unchanged from critique 1 and pass.
- The pre-registration timing for addendum 3 is verified by hash and file times. One gap: `h6.py` was last modified at 20:17 UTC, after the hash. That is allowed, since code may follow the prereg, but nothing proves that no earlier draft was run. No earlier H6 output exists.
- **New: H6's candidate filter uses future ownership.** `h6.candidates` and `any_release` drop every release in `W.owned`, the person's ownership at *any* time. That includes the cart's own purchases.
  - Fix: `not (k in W.owned and W.owned[k] < T)`.
  - `leak.py` finds 4 of the 326 targets removed only because the person bought them in the cart.
  - The leak works against the discography arms, not for them. It is still a use of the future.

## New problems

1. **The future-ownership filter (above).** I reran it with the filter fixed (`critic2/h6fix.py`):

   | Quantity | Reported | After the fix |
   |---|---|---|
   | H6 - pop w=60 | -0.50 [-2.43, 1.45] | -0.50 [-2.43, 1.45] (unchanged) |
   | H6 - C-rand s0 | -0.66 | +0.11 [-1.22, 1.92] |
   | H6 - C-rec | -7.51 [-21.16, 0.39] | -8.28 [-21.89, -0.11] |
   | Windowed ceiling, cart mean | 62.8 | 63.9 |
   | Windowed ceiling, micro | 66.3 | 67.5 |

   The H6 kill stands.
   - The H6 - C-rec interval now excludes zero, but one single-target cart carries it. On carts with 2 or more targets it is -2.32 [-5.86, 0.77].
   - C-rec - pop is +7.78 [-0.64, 21.59] on all carts and +1.75 [-1.30, 5.27] on carts with 2 or more targets. Nothing there.
   - `out/h6.md` must be reissued.

2. **The ceiling story is mostly one cart.** All H6 ceilings are cart means. The 2025-08-02 cart has one target, which only the window reaches, so it alone adds 6.2 of the reported 12.0-point gain. Weighted by target (micro), on 2024+ (`micro.py`):

   | Ceiling | Cart mean | Micro |
   |---|---|---|
   | Graph only | 50.8 | 60.7 |
   | Plus owned releases in 120 days | 62.8 | 66.3 (+5.6) |
   | Refresh replay, 4 phases | 55.1 to 55.6 | 64.4 to 65.0 (+3.7 to +4.3, 66 to 77% of the gain) |
   | Origins 3 days earlier, gain over the graph | 56.0 over 50.2 | 65.0 over 59.8 (+5.2, 93% of the gain) |

   The claims "shrinks from 12.0 to about 4.6", "staleness matters more than coverage" and "much of the reach comes from releases out within days of the purchase" are artefacts of that one target. Under micro weighting, a weekly or monthly refresh keeps most of the reach, and so does a 3-day-stale origin.
   - The decision to withdraw the refresh proposal still holds, for the right reason: no ordering of the candidates beats popularity.
   - The case for a "same-day detection" source has no support left.
   - Report micro ceilings and a leave-one-cart-out gain beside every cart-mean ceiling.

3. **D1-lag is read on points, against the author's own MDE rule.** I computed paired album pop w=60 R@100 differences on the same 16 carts and targets (`lagpair.py`):

   | Comparison | Difference |
   |---|---|
   | Lag 0 - lag 7 | 0.69 [-0.71, 2.71] |
   | Lag 0 - lag 14 | 0.98 [-1.36, 3.41] |
   | Lag 0 - lag 30 | 2.12 [-0.60, 5.64] |

   No lag is distinguishable from lag 0 in R@100. "Survives at 14 days, killed at 30" compares 4.98 and 3.83 with 4.30 as points, inside overlapping intervals. Under the direction's own rule this is "below power".
   - The firm part of the curve is the ceiling, which falls from 50.8 to 42.6 by construction as the graph ages.
   - The default 7-day lag is a sensible conservative convention. It is not a finding.

4. **The lag design is slightly optimistic at long lags.** Each case keeps the history at the cart while the graph is as of T - lag. Purchases made in the gap are therefore excluded from ranking, using knowledge a stale Build would not have. Three cart pairs since 2024 are within 30 days of each other. The pessimistic bound should also be run: history as of T - lag.

5. **Minor points.**
   - D1 departs from the brief's 90-day rolling origin. Until the brief changes, keep reporting the quarterly design beside it.
   - report.md was again not written. The revision lives in notes.md and the structured output.
   - "Graph fetches and plays on 10-07 and 10-08" around one post-ship cart is n=1 and says nothing about cadence. The author says so.

## What stands

- **D1.** Cart origins against quarterly: album ceiling 41.2 -> 50.8 and pop w=60 4.30 -> 5.95, on the same targets. This reproduces.
  - The 3-day lag changes nothing.
  - The protocol is sound and standard (next-basket evaluation). Novelty is low.
  - Whether it matches deployment depends entirely on the Build cadence, which the proposed zero-call Build log would settle.
- **H6.** Killed under a criterion fixed in advance with controls and power (MDE about 2.2 to 2.8; the interval excludes gains above 1.45). It is an informative null, and it survives my fix.
- **P2, P3, P4, H5.** Killed in round 1, unchanged.

## Tests demanded

1. Fix the candidate filter in `h6.py` (`candidates`, `any_release`) to "owned before T" and reissue `out/h6.md`.
2. Report micro and leave-one-cart-out ceilings beside every cart-mean ceiling, and restate the R1 and staleness conclusions.
3. Give D1-lag paired intervals against lag 0 and against the quarterly design on the same targets. Label each cadence claim "below power" where the interval includes zero.
4. Run D1-lag with history as of T - lag as the pessimistic bound.
5. Ship the Build log: timestamp, ranker version, served list with positions. Then report the median gap from the last Build to a cart.

## What would change my mind

**Toward strong:** Build logs over the next carts showing that the median gap from the last Build to a cart is 7 days or less. D1 then becomes the measured deployment protocol rather than a conditional one.

**Toward weak:** logs showing a median gap of 30 days or more. Then the quarterly design, or the logged-Build origin, is the honest one, and the cart-origin numbers are optimistic.
