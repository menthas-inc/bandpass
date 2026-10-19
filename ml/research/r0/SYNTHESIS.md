# Synthesis 0

2026-10-17. Round 0 had two directions, the testbed (`r0/testbed/`) and the crawl replay (`r0/replay/`). Each was critiqued twice, and both final verdicts are promising (evidence 3/5). Neither folder has a report.md. Each revised report exists only as its agent's structured output. notes.md, prereg.md and the critiques carry the record, and this file cites them.

**Round one's snapshot: `ml/data/snapshots/crawl-20261017T184704.db`.** It was pinned after every round0-* and r0-* job had drained.

Round one does not wait on the running page crawl (bg-round0), as the person asked.

## Contents of the pinned snapshot

The snapshot holds 2,443 100-item pages:

| Source | Pages | How the fans were chosen |
| --- | --- | --- |
| round0-pages100 | 1,000 | Hash sample of the 5,001 graph fans, pi = 1,000 / 5,001. The only random set. |
| r0-replay | 700 | 200 off-world buyers (uniform) and 500 out-of-ego buyers of discover releases. |
| bg-round0 | about 742 new | The highest-overlap graph fans first. Not random. |

It also holds:
- 2,211 buyer lists with `mod_date`;
- 46 discover answers.

**Warning.** `evalkit.load_world` treats every 100-item page as `pages100`, so the fan-task population on this snapshot is not round 0's. For comparisons with the round 0 tables, restrict the fan task to the round0-pages100 fans:

```
select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id
where j.requester = 'round0-pages100' and r.outcome = 'ok'
```

Report the full population separately.

## Ranked hypotheses

They are ranked by their pre-registered kill criteria and the critics' evidence scores.

### 1. A page-heavy crawl schedule buys more of the person's future purchases per call than the shipped one

From replay, H11 (prereg amendment 3). Evidence 3/5.

Design-based estimator (`replay/designval.py`): the rules run on the open population of as-of list buyers, and their picks are valued from known-pi samples. Album, pre-ship, at 1,000 calls:

| Difference | Page-level interval | Origin-level interval |
| --- | --- | --- |
| lists150 - shipped | +22.8 [18.0, 29.5] hits per 100 calls | [7.2, 46.7] |
| pages-first - shipped | +13.8 [7.5, 19.3] | [1.4, 33.3] |

- The ordering holds under all four estimators and at the track unit.
- Critic 2 recomputed it on distinct targets with world pages thinned to their known pi:
  - lists150 - shipped: +27.5 [10.9, 48.2];
  - pages-first - shipped: +10.0 [1.0, 24.5].
- Hits per page are about equal across rules. The schedule's share of page calls drives the gain.

Kill status:
- H11 against shipped survives.
- lists150 against pages-first is **not identified**:
  - the origin-level interval includes zero;
  - every off-world pick is valued by the band fallback (0 to 0.4 sampled fans per origin).
- **H13 is killed.** The reach gain does not move the person's recall@100 for tuned popularity, RP3beta or EASE^R, at album or track.
- H14 and H15 (amendment 4) wait for data, now enqueued.

### 2. Finishing the 100-item pages raises the person's reach ceiling

From the testbed: H9, and kill C1 (prereg addendum 5). Evidence 3/5.

- Under strict replay, the album ceiling rises 1.31 points per 100 calls, from 16.8 to 29.9 over 1,000 fans. That clears the 0.7 kill.
- The marginal slope is falling: 2.1, then 1.3, then 1.06 per 100 calls.
- Critic 2 replayed this to the ranking. The 13 ceiling points buy about 1 to 1.6 recall@100 points, and AUC does not move.
- The pages are being fetched anyway: bg-round0 queued all 5,000 graph fans, plus up to 6,000 new fans with 5 or more shared items.
- **C1's label clause is replaced.** Critic 2 showed the real-label share of targets is a base rate of about 26.8%. Whether it lands above 23.8% is a coin flip, so it cannot judge the crawl.
- C1 is now judged by its ceiling clause, plus critic 2's person clause: the best baseline's person recall@100 rises, with an origin-level interval above zero, after 3,000 upgraded fans.

Hypotheses 1 and 2 are kept apart. Hypothesis 1 is about the schedule (the list-to-page ratio, and which fans to page). Hypothesis 2 is about depth (100 items rather than 20 on fixed fans). They predict different things.

### 3. Killed hypotheses that now bind every later round

Read these as facts to beat, not as bets.

**Album and track (testbed H1, killed).** Tuned co-purchase equals popularity:
- album T1: +0.01 [-0.32, 0.36];
- track T1: -0.02 [-0.26, 0.23];
- album T2 loses: -0.48 [-0.92, -0.15].

Structure is real (RP3 beats shuffled RP3 at every unit; tuned chance control on fans: -0.96 [-1.51, -0.48]), but it only matches popularity.

**Band (H10, killed).** Band won at T1, at T2 and under strict admissibility, then died at T3: R@20 +0.37 [-1.12, 1.97], R@100 -0.70 [-2.60, 1.09].

**Real labels (L1 passed, L2 dead).**
- L1 passed at T3: R@100 +7.75 [4.73, 11.07].
- L2 is dead: when only labels are ranked, R@100 at T3 is +2.97 [-0.61, 6.64] and AUC +0.18 [-2.43, 2.72], and every person point estimate is negative.
- Most of the margin came from popularity spending its top ranks on band-fallback entities.

**The release step (H7, killed).** One pre-registered logistic regression on 8 features: T1 +0.17 [-0.06, 0.43], T2 -0.05 [-0.49, 0.30].

**Own bands (H8).** 34.3% of the person's pre-ship album targets come from bands they already own, and 37% from labels they already own. No in-graph ranker finds those targets better than new-band targets: popularity R@100 is 2.7% against 3.3%. Own-newest is below popularity. **The universe is the limit:** discographies are not in the graph.

**The person is about 10 carts.** The 1,688 purchases fall on 121 days, and since 2025 there have been eleven carts.
- Every paired interval on the person includes zero.
- The person's tuned RP3 is indistinguishable from the shuffled graph: 2.05 against 1.30, difference -0.75 [-1.99, 0.15].

**AUC and recall disagree.**
- Own items (`ctl|own`) has the best album AUC, 77.5.
- Long-window popularity has the best track AUC, 70.0.
- Short-window popularity wins R@20.
- The head of the ranking is recency, and the tail is affinity.

**Overlap (replay H12).** Overlap is a weak per-page signal:
- band 5+ over band 1 = 2.25 [0.46, 10.4] at album, 1.79 at track (killed);
- band 2-4 over band 5+ = 0.86;
- within the plateau, Spearman 0.01.

The old "7x, flat above 5" claim came from pooling origins and is retired.

**Random list order beats newest-first.** 100 random lists (110 calls) give 1,869 candidates with overlap 2 or more, at 90% precision against the 5+ plateau. This held over 20 seeds.

**Metadata on 100-item pages:**

| Field | In ego | Out of ego |
| --- | --- | --- |
| album_id | 90-94% | 41% of tracks |
| label_id | 23-26% | 23% |
| genre_id | 76-81% coverage, one value covers about 90% | top value covers 25% |

**The 012 port (40 fans, flagged, not acted on).**
- The genre-neighbour term decides the 1,000-candidate cut: 74% of the prior's variance.
- The port's album ranker reaches 4% of targets, against RP3's 26%.
- RP3 beats the port's label ranker by 3.6 to 7.6 R@20 points on real labels.

## Disagreements

These are not averaged.

**1. Is the person's bottleneck the crawl or the ranker?**
- The testbed's direction 2 says more pages pay, and its H4 bar (album ceiling under 30% means the crawl is the bottleneck) came out borderline: 29.9 strict, 32.4 non-strict.
- The replay's H13 is killed, and critic 2 finds that the ceiling converts to recall at about a tenth of its rate.
- Deciding test: H14 on exact picks, and the person clause of C1 on the next snapshot. Both use the origin-level interval.

**2. lists150 against pages-first.**
- For lists150:
  - the page-level interval (+9.0 [4.4, 16.7] at 1,000 calls);
  - critic 2's distinct-target thinning (+17.5 [7.6, 33.1]);
  - critic 2's zero-call thinned EASE^R test (+5.75 [2.25, 9.50] hits@100, exploratory, 12 comparisons).
- Against lists150:
  - the origin-level interval includes zero;
  - off-world value is all band fallback;
  - lists150's frozen-world downstream is negative (post-ship RP3 at 2,000 calls: -9.12 [-16.89, -3.04]; fans -0.40 to -0.55), probably because it stalls at 601 fans.
- Deciding test: the 800 off-world design pages, now enqueued.

**3. What the reward for a frontier fan should be.**
- Testbed H9 (strict replay over the cached 1,000):
  - `core` (the fan's degree-2 keys) lifts the band ceiling (61.2 against random's 52.9 [49.9, 55.6]) and the album 2-core, but not the album ceiling;
  - `recent` is worse than random;
  - `shared` is best only at 500 fans.
- The replay finds overlap flat above 5.
- **The running bg-round0 orders its new fans by newest `mod_date`, the order H9 found worse than random.** It also leaves 6,649 older 5+ buyers out entirely (pi = 0).
- The off-world design sample includes 200 of them.

**4. Which metric judges.**
- The replay's direction 2 says "judge by reach against a volume null, never by recall".
- Critic 1 showed that claim rested on an untuned walk.
- The testbed judges by R@100 and AUC against popularity tuned for the same metric.

Rule for round one:
- **Primary:** the person's paired recall@100 with the origin-level (cart) interval, a lower bound of exactly 0.00 not counting as "excludes zero", always beside the reach ceiling.
- **Secondary:** the fan task against metric-tuned popularity, with Kendall tau to the person.

## Methods audit

Done against the current `ml/lib/evalkit.py`. The self-check passes. The script is `r0/synthesis/audit.py`.

### Every recomputed number matches the claimed value to two decimals

Recomputed from the stored rows:

| Check | Claimed | Recomputed |
| --- | --- | --- |
| album T1 | +0.01 [-0.32, 0.36] | same |
| track T1 | -0.02 [-0.26, 0.23] | same |
| band T1 | +1.65 [0.93, 2.44] | same |
| band T2 | +1.22 [0.21, 2.21] | same |
| band T3 R@20 | +0.37 [-1.12, 1.97] | same |
| band T3 R@100 | -0.70 [-2.60, 1.09] | same |
| real-label T3 R@100 | +7.75 [4.73, 11.07] | same |
| person album R@100, non-strict | +0.04 [-3.51, 3.22] | same |
| person album R@100, strict | +0.28 [-3.09, 3.41] | same |
| H7 at T1 | +0.17 [-0.06, 0.43] | same |
| H7 at T2 | -0.05 [-0.49, 0.30] | same |

The person's pre-ship ceilings at 1,000 fans also match:

| Unit | Non-strict | Strict |
| --- | --- | --- |
| track | 16.8 | 15.1 |
| album | 32.4 | 29.9 |
| band | 65.6 | 63.9 |
| label | 68.3 | 66.9 |

### Caveats that stand

- **Two snapshots, not one.**
  - The testbed measured on `crawl-20261017T154616`.
  - The replay measured on `160025` (pagevalue) and `161037` (ek100, designval, tuned). These add r0-replay's 700 pages and 300 lists.
  - H13 used configurations the testbed selected on the other snapshot. They were frozen, so this is acceptable, but no number is cross-checked between the two.
  - The person's targets are identical in both: 9 origins, 327 album targets.
- **Rows predate the last evalkit edit** (14:06, the fan-clustered `_boot`). That change only affects pooled cutoffs, and the recomputation shows the single-cutoff values are unchanged.
- **Strict admissibility is real in evalkit.** `load_world` sets `min_shared` from the export's buyer-sourced fans. Critic 1's "strict is a no-op unless set" applies only to worlds built without `load_world` (sim and snapworld). The replay set 9 by hand.
- **The page-level interval in designval holds the carts fixed** and is optimistic. The within-origin target bootstrap treats one cart's items as independent. From now on the origin-level interval is primary.
- **The outcome y is read from October 2026 pages,** truncated to the newest 100 items. This biases old origins against heavy buyers.
- **List cost uses the current list size, not the as-of size.** This slightly favours page-heavy rules.
- **73 lists sit at the 1,000-buyer cap,** so old overlap is undercounted.
- **Replay item metadata comes from all pages,** so gains from folding tracks into albums are not credited.

### Numbers that do not stand as claims

| Claim | Status |
| --- | --- |
| "+8.9 pp" frozen-world ceiling | Withdrawn: it is the list-to-page ratio. |
| "7x, flat above 5" dose | Retired: origin confound. |
| Band AUC +4.36 | Withdrawn: popularity was not tuned for AUC. |
| Transfer taus 0.61 and 0.64 | Withdrawn: the mechanical popularity-window effect. Co-purchase-only tau: band R@20 0.40 [-0.42, 0.59]. |
| Label as a second unit | Not one: 76% of label targets are the band fallback. |
| "Near-linear" ceiling slope | Not supported: the marginal slope falls. |
| "+30 points at album" | An extrapolation; keep it out of decisions. |

Prereg timing is self-attested, because ml/ is untracked in git:
- the testbed's addenda 1 to 3 hash to the recorded 226d78b6…;
- the replay's amendment 3 "before any run" cannot be verified.

## Crawl plan

Enqueued now as requester `synthesis-r0`: **3,983 calls**, at priority 0, ahead of bg-round0 (-1) and behind agent probes. It takes about 1.4 hours at the current rate. This data serves round two's snapshot, or round one's exploration snapshots. Round one does not wait for it.

The plan is generated by `r0/synthesis/make_plan.py`, which writes `plan-jobs.json`. The inclusion probabilities are in `r0/synthesis/design-r0.csv`.

| Part | Calls | What it buys |
| --- | --- | --- |
| H14 exact picks | 504 pages | The pages that shipped, pages-first and lists150 (seed 0, 1,000 calls) pick at 2025-10, 2026-07 and post-ship, net of the snapshot and bg-round0. 2,925 picks in all; 1,428 are already covered by bg-round0. H14 and H15 can then be read directly. |
| Off-world design sample | 800 pages | Buyers on the person's dated lists outside the snapshot and bg-round0, by current overlap: 200 of 64,068 at overlap 1; 400 of 35,639 at 2-4; 200 of the 6,649 5+ buyers that bg-round0's recency cut drops. pi is logged. This values off-world picks by sampled fans, and identifies lists150 against pages-first. |
| Owned discographies | 1,005 `band_details` | The full discography with release dates for all 901 owned bands (the export has 300, truncated to the newest 20), plus 105 labels from the person's own pages, with label rosters. This is the universe H8 showed missing. |
| Album 2-core sample | 500 `tralbum_details` | A uniform sample of the 29,424 albums with 2 or more fans on 100-item pages: tags, label_id, release_date, about. Content features, plus the equal-budget label alternative critic 2 asked for. |
| Owned releases | 1,163 `tralbum_details` | The person's owned releases with no release entry in the export, newest purchases first (1,367 in all; the oldest 187 are left out). Tags and labels for the person's history and holdout. |
| Discover new slice | 23 | One page per reference genre, for cold supply. |
| Probe | 1 | A `tralbum_details` probe, which confirmed the endpoint returns tags, label_id and release_date. |

Left out:
- **The testbed's staged 2,000 pages in hash order.** bg-round0 already fetches all 5,000 graph fans, and the strict ceiling slope can be read from random orders in the replay once they land, so staging adds nothing.
- **Wishlists, follows and review text.** Round one's crawl direction can size them from its 300 probes.

## Round one

The six directions are in the structured output. Every brief names its paths and its first test. They share these rules:
- Use the pinned snapshot.
- Restrict the fan task to the round0-pages100 fans for comparisons with round 0.
- The person's origin-level interval is primary.
- Report strict admissibility as a sensitivity.
- Tune popularity for each metric.
- Report the reach ceiling beside every result.
- Each direction may make up to 300 calls of its own.
- Nothing may wait on bg-round0.

### The baseline table to beat

Fan validation T1 is on `154616`; person is pre-ship. From `r0/testbed/bar.md`.

| Unit | R@20 | R@100 | AUC | Person pre-ship R@100 | Person pre-ship ceiling (non-strict / strict) |
| --- | --- | --- | --- | --- | --- |
| track | 0.30, pop w=30 | 1.46, pop w=120 | 69.97, pop w=365 | 1.48 | 16.8 / 15.1 |
| album | 0.92, rp3 a=0.5 (ties pop w=120, 0.91) | 2.80, pop w=60 | 77.53, ctl own | 3.06 | 32.4 / 29.9 |
| band | 4.57, rp3 a=0.75 | 12.52, rp3 a=0.5 b=0.25 | 81.43 | 16.57 | 65.6 / 63.9 |
| label | 5.37, ease 300 | 14.80, rp3 | 83.63 | 10.59 | 68.3 / 66.9 |

Fan-task ceilings: track 25, album 38, band 77, label 81. The person's post-ship album ceiling is 75.7.
