# The locked bucket: the one joint manifest (written 2026-10-19, before any locked row exists)

Synthesis 3 (disagreement 7) asks for the locked bucket to be opened once, against one hashed manifest that lists every
comparison. This is it. Its sha256 is in `manifest.sha256`, written before `locked.py` first runs with
`BANDPASS_OPEN_LOCKED=final`. Nothing below is changed after that; anything added later is labelled post hoc.

## Data and construction (frozen)

- Pin `crawl-20261018T183556` (round 3's pin, where every validation row was made), through fix-012's world
  (`r3/fix-012/out/W.pkl`) and break-graph's slim world (`r3/break-graph/Ws.pkl`) for the forward test.
- Graph: the harness's ego graph (`evalkit.as_of`): admitted fans' page edges plus their memberships of the person's
  items. This is the extension's own construction, at research size (about 34,500 fans).
- Fans: `evalkit.bucket(f) == "locked"`, with an exact page, in the strata uniform (the 5,000 holdout), R0 and ooe
  (fix-012's `score.strata`), weighted 1/pi, reported apart.
- Protocols: RH and RHC with fix-012's seeds (`r3-fix-012:<mode>:<fan>`); TC: 72 h carts in [T, T + 30 d) at the six
  cutoffs 2025-11-01 to 2026-09-01, strict as-of graph (`carts.cases_at`); FWD: break-graph's forward cases (one cart
  per fan starting 2025-10-01 to 2026-10-01, seed `r3-break-graph:fwd:<fan>`, graph at the cart's start s), locked
  uniform fans.

## Rankers (frozen; no tuning on the locked bucket)

pop60m; rp3 (alpha 0.5) at b 0, 0.1, 0.2, 0.25; EASE lambda 300 and 1000 (`easec.EASEc`, degree-2 core, case rows
dropped); 012f (`score.fit012`: served, fixed, trained on train-bucket fans in no design); BLEND (fix-012 H5:
log-scaled rp3 b0.2 plus log1p own-band count); RRF(012f, rp3 b0.25) k 10 w 0.5; RRF(012f, fold-in iALS) k 10 w 0.5
(d 256, alpha0 0.01, lambda 0.01, 16 epochs, 10-core items; embed addendum 7's frozen cell); masked lists 012f|m,
rp3b0.1|m, rp3b0.2|m (history-band albums scored 0).

**Best baseline per protocol and stratum, picked on val before opening** (`valpick.py`, `out/valpick.csv`; the set is
pop60m, rp3 b0 and b0.25, EASE 300/1000/3000, 012f):

| | uniform | R0 | ooe |
| --- | --- | --- | --- |
| RH | 012f | ease300 | rp3b0.25 |
| RHC | ease300 | ease1000 | rp3b0.25 |
| TC | rp3b0.0 | uniform's pick (11 val cases) | uniform's pick (21 val cases) |

## Registered comparisons (five; each reported with its 95% and its Bonferroni 99% interval)

- **C1, fix-012 A1 (discovery).** rp3b0.2|m minus 012f|m, hits per 100 in-graph new-band targets at 100 (20 beside),
  locked uniform, fan bootstrap (TC: fan x cutoff). **Survives** if the TC two-way lower bound is above 0. RH and RHC
  beside it.
- **C2, embed A5.8 (the factor-model fusion).** RRF(012f, iALS) minus the best baseline, R@100. **Killed** if any of:
  RHC uniform lower bound below +0.5; TC uniform two-way point at or below 0; RHC ooe lower bound below -1.0; RHC R0
  lower bound at or below -0.5.
- **C3, embed's extension-scale kill and critic 2's control.** On the 5,000-fan graph (the top 5,000 rows by
  memberships of the person's items; 012f trained and walked on those fans only), RHC, locked uniform:
  RRF(012f, iALS) minus 012f is **killed for the shipped size** if the point is below +0.5 and the lower bound is at or
  below 0. iALS's own increment, RRF(012f, iALS) minus RRF(012f, rp3 b0.25), is called **material** only if the point
  is at least +0.5 and the lower bound above 0. EASE lambda 1000 and rp3 b0.25 beside.
- **C4, break-graph B5 (the graph forward).** FWD, locked uniform, targets whose band is not in the history:
  rp3@s minus pop7@s, R@100. **Survives** if the lower bound is above 0; labelled "R@100 only" if R@20 includes 0.
- **C5, fix-012 H5 (the product candidate BLEND).** BLEND minus the best baseline, R@100, locked uniform. **Holds** if
  the RHC lower bound is above 0 and the TC two-way point is above 0.

## Descriptive (not kills)

- The full ranker table on locked uniform, R0 and ooe under RH, RHC and TC: levels, deltas against the best baseline,
  the reach ceiling.
- Kendall tau between the val order and the locked order of the shared rankers per protocol (transfer from val), and
  between the RHC and TC orders on locked.

## What is not tested here, said now

- RHCB (critic 2's selector) is not run: adopting it is the person's call.
- EASE under FWD, LightGCN, PPR, a learned New list: not on the locked bucket.
- The person's rolling holdout is not rerun; the report cites the stored diagnostic numbers, labelled
  exposure-confounded.
- Anything run after the first locked row is labelled post hoc.
