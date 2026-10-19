# r0-testbed pre-registration

Written 2026-10-17, before any experiment below was run. The protocol is `ml/lib/evalkit.py` as rebuilt here; the baselines are `ml/lib/baselines.py`.

## Setup fixed in advance

- Fan task: global cutoff T = 2026-07-01, horizon 90 days (targets purchased in [T, T+90d)). Population: the round0-pages100 fans (100-item pages, exact dates) in the **validation** bucket with at least 3 history entities and at least 1 target at the unit. Train bucket used only for fitting the 012 port; locked bucket never opened.
- Buckets: md5("bandpass-r0-bucket:" + fan_id) mod 100: <60 train, 60-79 validation, 80-99 locked.
- Person: origins on the first of every third month from 2024-01-01 to 2026-07-01, horizon 90 days, truncated at 2026-09-11 (pre-ship); one extra origin 2026-09-11 to 2026-10-17 reported separately (post-ship). Origins with no target at a unit are skipped at that unit.
- Units: track (keys as they are), album (tracks folded), band, label (label_id, else band).
- Metric: recall@20 (primary), recall@100, nDCG@20; universe reach (target in the as-of graph) and ranker reach (target scored above zero).
- Equal budget: 12 configurations each for popularity (recency window x counting), RP3beta (alpha x beta), EASE^R (lambda), the 012 port (L2 x steps x candidate pool). Selection on fan-task validation recall@20, at each unit separately. The person's holdout never selects anything; it only reports the validation-selected config, plus all configs for the Kendall tau.
- Paired differences: bootstrap 2,000 resamples. Fans: resample fans. Person: resample origins, then targets within origins.

## Hypotheses and kill criteria

H1 (round 0's first question). At 100-item pages, on fan-task validation, the best tuned co-purchase baseline (RP3beta or EASE^R or the 012 port) beats the best tuned popularity at the album unit: paired 95% interval of the recall@20 difference above zero.
- Prediction: yes, by 1 to 4 points (at 20 items it was +0 at album and negative at band).
- Kill: the interval includes zero or is below at album AND at track. Then "co-purchase structure does not beat popularity at 100 items" is the round 0 answer and later rounds must not assume it.

H2. At the band unit, popularity is at least as good as every co-purchase baseline (the 20-item result holds at 100).
- Kill (of H2): a co-purchase baseline beats band popularity with an interval above zero.

H3 (person). On the person's pre-ship holdout at the album unit, the validation-selected co-purchase baseline beats the validation-selected popularity.
- Prediction: the interval includes zero (too few origins and a low reach ceiling). If it does, the report says "no evidence for the person", not "no effect".

H4 (reach). The person's universe reach ceiling at the album unit, pooled over pre-ship origins, is below 30%; at the track unit below 20%.
- Kill: above those numbers means modelling, not crawling, is the bottleneck for the person.

H5 (transfer). Kendall tau between the fan-task ordering and the person's ordering of all configurations at the album unit is above 0.3 with a bootstrap interval above zero.
- Kill: an interval including zero means the fan task cannot select models for the person; later rounds must then select on the person's holdout with a separate validation origin set.

## Controls (must pass, or the testbed is broken)

- C1 chance: a random ranker scores recall@20 within its expected value (20 x reach / candidates) and below 0.5%.
- C2 shuffled graph: with the fan column permuted within each edge source, RP3beta minus popularity has an interval that includes zero or is below it.
- C3 no leakage: the self-check asserts that no edge dated at or after T is in the graph, a held-out item's buyer list is absent at the person's origin, fans admitted only through post-T lists are absent, and the locked bucket raises unless unlocked.
- C4 negative (the person's own items with no walk): own-band and own-label counts with popularity tie-break. Reported next to everything; a graph method that does not beat it on the person adds nothing over "more of the same bands".

## Addendum, 2026-10-17 12:35, before the run that tests it

Written after the first (void, buggy-loader) table showed co-purchase beating popularity at band and label but not at album or track, and before H6 was run on any data.

H6 (band-first). Ranking albums by their band's co-purchase score (RP3beta at the band unit, the band unit's validation-selected config), ties and within-band order by the album's in-sample popularity, beats the best album baseline on the album fan task.
- Population: the same album validation fans, T = 2026-07-01; paired against the validation-selected album popularity and the best album co-purchase baseline.
- Kill: the paired recall@20 interval against the best album baseline includes zero or is below it. Then the band-level signal does not carry to the release a person would buy, and the band result is a unit effect (fewer, bigger entities), not a usable signal.
- Secondary (reported, not decisive): the same on the person's pre-ship album holdout, recall@100 and AUC.
- Budget: one configuration (no tuning: band config fixed by the band task, within-band order fixed to popularity).

## Addendum 2, 2026-10-17 13:55, after H6 and before H6b was run

H6 as registered is killed (fan album R@20 0.03% against popularity 0.91%, paired -0.88 [-1.28, -0.55]). The lexicographic order puts every album of the top one or two bands first, so the top 20 is one band's back catalogue. That tests the ordering scheme more than the band signal.

H6b. One album per band first: each reached band's most popular album (in-sample) in band order, then every band's second album in band order, and so on (round robin). Same band config, same population, same paired comparisons, one configuration.
- Kill: paired recall@20 interval against the best album baseline (popularity, 120 days) includes zero or is below it.

## Addendum 3, 2026-10-17 14:10 EDT, after critique 1 and before any run below

Status of the earlier hypotheses, unchanged: H1 killed (album and track tie popularity). H2 falsified (co-purchase beats band popularity), a prediction that failed; the band direction was formed after it. H6 and H6b killed. The two kill criteria of the first report's directions were only in the structured report; they are copied here verbatim, dated as first written (2026-10-17 ~13:50), and are not moved:

- D1 kill (1), first report: "If no learned release step beats album popularity on fan validation with a paired recall@20 interval above zero at both cutoffs, stop carrying the signal to releases and ship band and label lists as their own surface."
- D1 kill (2), first report: "If band or label RP3beta/EASE no longer beats popularity with an interval above zero on the larger fan task after the 100-item-page crawl, or transfer tau on AUC at band falls to an interval including zero, the direction is dead."
- D2 kill, first report: "The pre-ship album ceiling gains under 0.7 points per 100 calls (half the replayed slope) over the 2,000 new pages, or the best baseline's person AUC or recall@100 does not move."

New criterion added now (the critique showed kill (1) only pivots): if H7 below is killed, direction 1 is dropped as a release recommender. Band lists as their own surface are not carried as a direction: they have no person evidence.

prereg.md is not committed (commits are the person's call); its SHA-256 after this addendum is posted to the dashboard before H7 runs, as the timestamp.

### H7: a learned release step (the third and last attempt at the band-to-album bridge this round)

- Unit and task: album, the fan task, validation fans, T1 = 2026-07-01 and T2 = 2026-04-01, non-strict admissibility, the same cases and targets as the stored album rows (paired with them).
- Training: train-bucket fans only, at T0 = T - 90 days (as-of graphs at T0, targets in [T0, T)): nothing at or after T is used. The person is never in training.
- Model class and budget: one logistic regression, scikit-learn, standardised features, C = 1.0, no tuning, no feature selection, one configuration. Negatives: 300 uniform non-history candidates per training case, plus every in-universe target.
- Features, fixed, per (case, album candidate), all in the as-of graph:
  1. band RP3beta(a=0.75, b=0) score of the album's band, as a within-case percentile among bands;
  2. band EASE(lambda=300) score of the album's band, same percentile;
  3. album RP3beta(a=0.5, b=0) score, within-case percentile;
  4. log1p album in-sample popularity, all time;
  5. log1p album in-sample popularity, last 120 days;
  6. log1p days since the album's first edge in the graph (recency);
  7. log1p history albums of the same band;
  8. log1p history albums of the same label (label unit entity).
- Scoring: every album in the universe gets the model's probability (all ranked).
- Decisive (kill): paired recall@20 of H7 minus `pop|w=120` (the album R@20-selected popularity) must have a 95% interval above zero at T1 AND at T2. Otherwise H7 is killed and, with the new criterion above, direction 1 is dropped as a release recommender.
- Reported, not decisive: recall@100 against `pop|w=60` and AUC against `pop|w=365` (the album popularity tuned for each metric at T1); the person's 2026-07-01 origin only, with the T1 model (trained at 2026-04-01), R@100 and AUC.

### H8: the person with repeat bands included (critique test 5)

- At the album unit the person's targets already include new albums from owned bands (only the band and label units exclude repeats). Control `ctl|own-newest`: score = history albums of the candidate's band + of its label, ties by the album's first edge time in the as-of graph, newest first.
- Reported: its person pre-ship R@20, R@100, AUC paired against `pop|w=120`, the best co-purchase and `ctl|own`; the share of the person's album targets whose band is in history, and recall split by that.
- Prediction: own-newest beats popularity on the person's R@100 with a point estimate above zero (interval will include zero with about 9 carts). No kill: a control, not a direction.

### H9: crawl replay under strict admissibility, reward orders against random (critique test 7)

- Replay as ceiling_gain.py, pre-ship origins only, but strict admissibility, and upgrade orders (which of the 1,000 cached fans get their 100-item page first) by: random (5 seeds); `shared` (memberships in the person's lists before the origin); `recent` (newest membership before the origin); `core` (the fan's 20-item page keys of degree 2 or more before the origin). Every reward is computed as of each origin: no future.
- Measured at 0, 100, 250, 500, 1,000 fans: the person's reach ceiling at album and band, and the album 2-core size (density).
- D2 new kill (added now, does not replace the old one): if the strict random-order album slope (0 to 1,000) is under 0.7 points per 100 calls, direction 2 is dead as stated. A reward order is preferred only if it beats random's mean at 250 fans by more than random's seed range.
- The person-side clause of the old D2 kill ("person AUC or R@100 does not move") cannot be decided with about 9 carts; it stays as written and will be reported as undecidable, not as passed.

## Addendum 4, 2026-10-17 14:31 EDT, after H7 to H8 and the review tables, before H10 runs

Results so far, as registered: H7 killed (T1 +0.17 [-0.06, 0.43], T2 -0.05 [-0.49, 0.30]): with the criterion of addendum 3, direction 1 is dropped as a release recommender. H8's prediction failed (own-newest R@100 below popularity on the person; it is a control, no kill).

The review tables (review.md) showed, after the fact, that on targets that are real labels (label_id known) RP3beta(a=0.5, b=0) beats popularity on the fan task at both cutoffs on R@100 and AUC, and on the person's AUC. That subset was asked for by the critic, but the claim built on it is post hoc. H10 tests it on a cutoff nobody has looked at.

### H10: real labels and bands at a third cutoff

- T3 = 2026-01-01, horizon 90 days, validation fans with 100-item pages, non-strict admissibility, the full grid of run.py (FAN_ONLY), nothing selected at T3: every config is frozen from T1.
- Labels (real label targets only, as in review.py): `rp3|a=0.5,b=0.0` against popularity frozen per metric from T1 on that subset: `pop|w=365` (R@20), `pop|w=120` (R@100), `pop|w=730` (AUC).
- Bands: `rp3|a=0.75,b=0.0` against `pop|w=180` (R@20), `pop|w=540` (R@100), `pop|w=1095` (AUC).
- Kill, labels direction: the paired 95% interval at T3 includes zero or is below on R@100 OR on AUC. R@20 is reported, not decisive (it included zero at T1).
- Kill, band as a fan-task fact: the paired interval at T3 includes zero or is below on R@20 or R@100.
- If T3 has fewer than 60 validation cases with a real-label target, H10 is undecided, not passed.

## Addendum 5, 2026-10-17 14:35 EDT, after H7 to H10, for the next snapshot

Results, as registered: H10 labels passed at T3 (87 cases, 305 real-label targets; R@20 +3.18 [0.64, 6.39], R@100 +7.75 [4.73, 11.07], AUC +3.73 [1.22, 6.43]). H10 band killed at T3 (R@20 +0.37 [-1.12, 1.97], R@100 -0.70 [-2.60, 1.09]): the band result is not a stable fan-task fact. H9: strict random album slope 1.31 points per 100 calls (above the 0.7 kill); a reward order is preferred only at band (`core`), not at album.

New kill criteria for the next round's pinned snapshot (the old ones stand as written):

- L1 (labels, ranked by RP3beta(a=0.5, b=0) over real-label entities, frozen): on the fan task at T1 and T3, real-label targets, the paired interval against `pop|w=120` on R@100 and against `pop|w=730` on AUC includes zero or is below at either cutoff → dead. On the person's pre-ship real-label targets, an AUC point estimate below `pop|w=730` → dead (an interval including zero alone is not a kill: about 14 purchase days).
- L2 (the product cut): ranked over real labels only (band-fallback entities removed from the candidates), the same comparisons. If L2 fails where L1 passes, the gain comes from the mixed universe and the direction is dead as a Labels mode.
- C1 (the page crawl): over the first 2,000 new 100-item pages, the strict person album ceiling gains under 0.7 points per 100 calls, or the real-label share of label-unit targets on the fan task does not rise above 23.8% → stop page upgrades.
