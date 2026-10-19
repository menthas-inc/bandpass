# Critique 2: the testbed, after the revision

Snapshot crawl-20261017T154616, the same as theirs. My checks are in `scratch/critic2/`. They made 0 calls.

## Verdict

**Promising, as a cheap data step. It is not a research result.**

The revision did what the first review asked:
- every comparison is now against popularity tuned for the same metric;
- the strict grids were run;
- the release step was pre-registered with one config, and it was killed;
- the band result was tested at a third cutoff, and it died;
- the real-label result was tested on the product cut (L2), and it died.

The researcher killed their own directions on criteria written before the runs. That is the most credible thing in the folder.

What is left is "finish the 100-item pages". Its stated claim is true. Under strict replay, the person's album reach ceiling rises 1.31 points per 100 calls. I reproduced the level-1,000 end exactly: pop120 R@100 2.65, AUC 72.31, ceiling 29.94, matching `out_strict/person_album`.

The claim's value to the person is mostly not there. The ceiling rises about 13 points, but the person's R@100 moves about 1 point and AUC does not move (new finding 1).

## Rulings on review 1

**Fatal 1: label is mostly band. Resolved.**
- Confirmed: 23.8% of targets are real labels.
- Real labels were tested alone. They passed H10 at T3, then died on L2 (only labels ranked): R@100 at T3 is +2.97 [-0.61, 6.64], AUC +0.18 [-2.43, 2.72], and every person point estimate is negative.
- The labels direction is withdrawn.

**Fatal 2: AUC margins against R@20-tuned popularity. Resolved.**
- review.md tunes popularity per metric, at T1, and freezes it.
- The AUC claims are withdrawn. EASE loses AUC everywhere, as they now report.

**Major issues:**
- **Transfer on a switched metric. Resolved.**
  - Recomputed over RP3 and EASE only, with intervals. Band R@20 tau is 0.40 [-0.42, 0.59].
  - The transfer claim is withdrawn.
- **Direction formed after the results; prereg untracked. Partly resolved.**
  - The ranking directions are gone, so the post-hoc direction is moot.
  - prereg.md is still uncommitted.
  - The "SHA posted to the dashboard" is not a record. `crawler/server.mjs` upserts `agents.message`, so every later status post overwrote it. The stored r0-testbed message holds no hash.
  - What I could check: the prereg through addendum 3 hashes to 226d78b6…, the value in notes.md. So addenda 1 to 3 have not changed since notes.md recorded it.
  - File times agree with the order the researcher claims:
    - addendum 4 at 14:31, h10.md at 14:33:56;
    - addendum 5 and l2.py at 14:36:13, l2.md at 14:36:43.
  - The timing is still self-attested.
- **The PoC is the third bridge attempt (forking paths). Resolved.**
  - H7 was pre-registered: one LR, 8 fixed features, one config, trained at T-90d on train fans (checked, no leak).
  - Killed: T1 +0.17 [-0.06, 0.43], T2 -0.05 [-0.49, 0.30].
  - The pivot loophole is closed by the addendum-3 criterion.
- **No strict runs at band and label. Resolved.**
  - out_strict now has band person, label fan and label person; out_strict_T2 has band and label.
  - Band RP3 held under strict at T1 and T2. It then died at T3.
- **Repeat-band baseline untested. Resolved within its limits.**
  - H8 own-newest is below popularity: person R@100 -1.66 [-4.55, 1.26]; fan task -1.07 [-1.82, -0.37].
  - The limit, which they state: new releases from owned bands are outside the as-of universe, so this tests only in-graph albums.
- **RP3 fragile, EASE robust. Moot.** Band is dead at T3.
- **Direction 2: non-strict, random order only, person clause undecidable. Partly resolved.**
  - Strict replay and reward orders were run.
  - The person clause was declared "undecidable" instead of measured. It is measurable at 0 calls in the same replay, and I measured it (new finding 1).
- **The person's holdout is about 9 carts. Not resolvable.** It is acknowledged, and the report claims nothing from it.

## New findings

### 1. The ceiling converts to roughly a tenth as much recall

This is `scratch/critic2/replay_rank.py`, and its output is `replay_rank_album.md`. It does replay2's edge swap: strict admissibility, random seed 0, 0 / 500 / 1,000 fans upgraded. The person's 9 pre-ship album origins are scored with the frozen rankers, paired across levels on the same targets.

| ranker | ceiling 0 → 1,000 | R@100 0 → 1,000 | paired R@100 | paired AUC |
|---|---|---|---|---|
| pop w=120 | 16.8 → 29.9 | 1.48 → 2.65 | +1.17 [-0.15, 4.21] | -4.58 [-17.0, 11.1] |
| pop w=365 | same | 1.33 → 2.12 | +0.79 [0.00, 2.24] | -1.94 [-15.0, 9.4] |
| rp3 a=0.5,b=0 | same | 1.48 → 3.11 | +1.63 [0.01, 4.60] | +5.32 [-8.0, 20.7] |
| rp3 a=0.75,b=0 | same | 2.33 → 3.13 | +0.80 [-0.13, 2.06] | +1.70 [-11.9, 17.2] |

- R@20 does not move for any ranker.
- At 1,000 upgrades, co-purchase minus popularity is still +0.45 [-0.35, 1.58] on R@100. It was +0.00 at level 0.
- So 13 ceiling points buy about 1 to 1.6 R@100 points, which is about 0.1 to 0.16 per 100 calls, roughly a tenth of the headline 1.31.
- The old D2 person clause ("the best baseline's R@100 does not move") is not undecidable. It is borderline: positive point estimates, with lower bounds at about zero.
- The brief's own test is "density that does not move the person's ranking is not the goal", and on that test the evidence is thin.
- This does not refute the crawl, which costs about 1.1 hours. It means the crawl should be justified as cheap data, not by its ceiling slope.

### 2. C1's label clause is decided by noise

- label_id comes on each target's own 100-item page item. The real-label share of targets is therefore a base rate of what fans buy, not something more pages raise.
- In the snapshot, 26.8% of page items purchased in [T1, T1+90d) carry a label_id. Over 200 random halves of those 801 fans the share stays in [25.7, 27.9] (`label_share.py`).
- After 2,000 more fans, the label-unit target share will sit around its base rate, near the 23.8% threshold. Whether it is "above 23.8%" is a coin flip on sampling noise and on the population change. It does not measure the crawl.
- The labels direction is dead, so the clause guards something no plan needs.
- "The only source of label_id" is also wrong: `tralbum_details` returns `label_id`, at one call per release.

### 3. The marginal slope is already falling

- Strict random album ceiling: 16.8 / 18.1 / 21.3 / 24.6 / 29.9.
- Per 100 calls: 1.3 (0 to 100), 2.1 (100 to 250), 1.3 (250 to 500), 1.06 (500 to 1,000).
- "Near-linear" in the earlier notes is not what the table shows. The 0.7 threshold over the next 2,000 is a real test, which is good. But a 1.31 average should not be used to promise the remaining 4,000.

### 4. No equal-budget comparison against other uses of the calls

- The brief asks for crawl orders to be compared with today's overlap-first policy, uniform and exploration mixes, at equal calls.
- replay2 compares only orders within the cached 1,000, and their end points are identical by construction.
- No other use of the same 4,000 calls was replayed: new fans beyond 5,000, `tralbum_details` for label coverage, or the core-first order on the frontier.
- "Core first" improves the band ceiling (61.2 against 52.9 [49.9, 55.6] at 250 fans) and the album 2-core, but not the album ceiling or recall.

### 5. Minor

- The replay's item metadata (album fold, label) comes from every page in the snapshot at every level. Level 0 therefore already gets the fold the 1,000 pages supply, and the replay cannot credit fold gains from new pages. The direction of the bias is unknown, and it is small next to finding 1.
- report.md does not exist. The structured output stands in for it, and notes.md carries the log.

## Leakage check

Done on the code and the rows:
- **H7:** trains on train-bucket fans at T0 = T-90d with targets in [T0, T). Clean.
- **H10:** every config is frozen from T1 (`h10.py`, hard-coded). Clean.
- **Clustered bootstrap:** `_boot` resamples a fan whole when it has several cases. Correct.
- **replay2:** rewards are computed as of each origin from the level-0 graph. The strict threshold is the crawl's. Targets match evalkit's.
- **My level-1,000 replay:** equals the stored strict rows exactly.
- No sampled negatives. The locked bucket is never opened.

## What would change my mind

**Toward strong**, on the next snapshot after the first 2,000 pages, with the strict replay:
- the person's best-baseline R@100 rises with a paired interval above zero against the current snapshot;
- the album ceiling slope stays at or above 0.7 per 100 calls;
- and C1's label clause is replaced by a person-ranking clause.

**Toward weak or refuted:**
- the person's R@100 does not rise (interval centred on zero) across 3,000 upgraded fans;
- or an equal-budget alternative (for example `tralbum_details` for labels, or new fans) buys more R@100 per call.
