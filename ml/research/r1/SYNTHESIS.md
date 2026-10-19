# Synthesis 1

2026-10-17. Round 1 had six directions, each critiqued twice:

| Direction | Final verdict | Evidence | Novelty |
| --- | --- | --- | --- |
| structure | promising | 3/5 | 2/5 |
| person | promising | 3/5 | 2/5 |
| loop | promising | 3/5 | 2/5 |
| crawl | weak | 2/5 | 2/5 |
| supply | weak | 2/5 | 1/5 |
| content | weak | 2/5 | 1/5 |

No folder has a report.md, because the harness refuses report files from subagents. Each revised report exists only as its agent's structured output. This file cites prereg.md, notes.md, the critiques and the stored rows.

**Round two's snapshot is `ml/data/snapshots/crawl-20261017T222218.db`.** It was pinned after every round0-\*, r0-\*, r1-\* and synthesis-r0 job had drained.

Round two does not wait on any data collection, as the person asked:
- bg-round0 still had 7,436 page jobs queued at the pin.
- synthesis-r1 (below) is still to land.
- Every round-two direction's first test runs on the pin with 0 calls. Later tests may read an exploration snapshot once synthesis-r1's jobs are done, and must say so.

## Contents of the pinned snapshot

| Source | Answers | How chosen |
| --- | --- | --- |
| round0-pages100 | 1,000 pages | Hash sample of the 5,001 graph fans. The only random set of graph fans. |
| r0-replay | 700 pages, 300 lists | 200 off-world buyers (uniform) and 500 out-of-ego buyers of discover releases |
| synthesis-r0 | 1,291 pages | 504 H14 picks plus the 800 off-world design pages (`r0/synthesis/design-r0.csv`, pi logged) |
| synthesis-r0 | 1,005 band_details, 1,664 tralbum_details, 23 discover | Owned bands and labels, the 2-core sample, owned releases |
| bg-round0 | 3,204 pages | **By current overlap with the person, so they are selected on the person's future purchases.** Its "newest mod_date" order compares date strings and actually sorts by day of month (loop's finding, verified by loop critic 1). |
| Agents' probes | 974 | r1-content 267, r1-person 240 and r1-supply 167 band_details; r1-crawl 200 wishlists and 100 follow lists |
| round0-buyers | 1,910 lists with mod_date | |

Distinct fans with a first page: 5,196.

As in round 1, `evalkit.load_world` treats every 100-item page as pages100. **Fan-task comparisons use the round0-pages100 fans (R0).** Any curve or order evaluated on bg-round0's pages is optimistic for overlap-ordered rules. r1-crawl measured +1.24 R@100 of leak at N = 500.

## Ranked hypotheses

Ranked by survival of each hypothesis's pre-registered kill and by the critics' evidence scores, never by the authors' conviction.

### 1. Retire the shipped 012 album ranker for ego-graph popularity

From structure P3 (prereg addendum 3). Evidence 3/5.

The kill was fixed in advance: pop2 minus 012 on fan R@100, strict, R0, T1 to T3; an interval including zero at any cutoff kills. It survived. Re-checked here from the stored rows (`r1/synthesis/audit.md`):

| Population | pop2(w=30, g=0.5) minus 012 port, R@100 | Micro hits |
| --- | --- | --- |
| R0 fans, T1 | +2.20 [+1.40, +3.15] | 124 vs 38 |
| R0 fans, T2 | +1.34 [+0.29, +2.28] | 74 vs 13 |
| R0 fans, T3 | +1.88 [+0.76, +3.21] | 41 vs 9 |
| Person, 16 album carts since 2024 | +4.70, cart-level [+1.92, +7.46], two-stage [+0.95, +8.85] | 23 vs 3 of 326 |

Two other directions corroborate it independently, on other code paths, at the same 16 carts:
- **supply:** 012 minus pop w=60 is -4.73, cart-level [-7.78, -1.81].
- **loop A1:** 012 minus rp3 on the fan task is -2.20 [-2.87, -1.60].

What is not established:
- **The comparison is against a port** that was never parity-tested against `learned.ts`. Structure critic 2 found three differences: wishlist seeds and exclusions, supporter-count popularity, and the training split.
- **The served 012.1 list is not dominated on real plays** (loop `real012.py`). Its top 200 holds:

  | Plays counted | 012.1 | rp3 | pop60m |
  | --- | --- | --- | --- |
  | All plays before 10-14 | 23 | 20 | 21 |
  | With engaged items removed (loop critic 2) | 18 | 16 | 18 |

- **The label swap was never compared** with 012 at label.
- **The configuration the extension can actually compute is open** (disagreement 2).

### 2. Cart origins are the person's evaluation unit

From person D1. Evidence 3/5. This is a protocol, not a ranker.

Critic 1 ran D1's own kill, and it survived:
- On the same targets, cart origins against quarterly origins move the album ceiling from 41.2 to 50.8 and pop w=60 R@100 from 4.30 to 5.95. Micro: 47.2 to 60.7 and 3.37 to 7.06.
- The cart-level MDE drops from 4.58 to 3.91.
- The design changes which configuration wins (pop w=120 under quarterly origins, pop w=60 under carts).
- A 3-day lag changes nothing.

D1-lag is below power. Person critic 2 gives the paired differences against lag 0:

| Lag | Difference |
| --- | --- |
| 7 days | 0.69 [-0.71, 2.71] |
| 14 days | 0.98 [-1.36, 3.41] |
| 30 days | 2.12 [-0.60, 5.64] |

So "honest at 14 days or less, killed at 30" is a point reading. The 7-day lag is a convention, not a finding.

What decides it costs 0 calls: a Build log (time, ranker version, the served list with positions) and the median gap from the last Build to a cart.

### 3. Three-team multileaving is the online instrument

From loop, prereg amendments 1 and 2. Evidence 3/5. It needs 0 crawl calls and does not depend on any data collection.

- **Arms:** 012.1, RP3 (a = 0.5, b = 0) and pop60m.
- **Credit:** per album per day.
- **Test:** sign-flip over days, with Bonferroni looks.
- **Type I error, simulated:** 0.021 to 0.030 for two teams; 0.020 to 0.028 family-wise for three.
- **pop60m reproduces pop60:** person +0.15 [-0.46, +0.76], fan +0.06 [-0.04, +0.16].

Not resolved (loop critic 2):
- **The power assumes 56 active days**, but the cap is 8 calendar weeks, about 25 to 31 active days at the logged rate. The chance of replacing a 012.1 that takes a 25% credit share falls to 0.98, 0.84 and 0.32 at recs shares 1, 0.5 and 0.25.
- **The type I simulation is symmetric by construction.** Replayed on the real lists, multileaving reverses the standalone order (expected credits 7.0, 8.8 and 9.2 against standalone hits 23, 20 and 21), because rp3 and pop60m share 101 of their top 200.
- **The first look can never reject:** the smallest p at 6 days is 2/64.
- **Credit has no measured link to kept music.**

### 4. Releases of followed bands, newest first, interleaved with popularity (feed-mix)

From supply, prereg amendment 3. Evidence 2/5.

On the 16 carts since 2024, feed-mix minus pop w=60 (reproduced):
- all carts: +9.26, cart-level [+1.18, +22.68], two-stage [+0.47, +23.46];
- micro 33 vs 23 hits, discordant 15 to 5.

One single-target cart is 6.25 points of that. On the availability-proven targets (E2) the gain is +2.95, cart-level [-0.02, +6.47], two-stage [-0.78, +7.05].

| Check | Result |
| --- | --- |
| 2022-23 carts (E1b), against pop w=120 | +0.80 [-1.31, +2.95] |
| Clean comparator rec-mix (no follow filter) minus pop, E2 | +1.64, cart-level [-0.61, +4.27] |
| S (affinity, recency, cadence) against feed-mix | killed by R1: -8.25 |
| Owned-not-followed against feed lists | killed by R2: -1.66 |

Supply critic 2 found that all 15 of feed-mix's E1 hits that popularity misses were released 0.1 to 13.2 days before the cart. That is Bandcamp's own release-day push. The follow list is truncated (10 pages, `more_available: true`), and today's list hides any unfollow. Neither registered kill (E3, the interleave) judges feed-mix itself.

### 5. Crawl breadth pays through counts; the census-random background crawler

From crawl, prereg amendment 4. Evidence 2/5.

- **H20 is killed.** On 20 subsets the anchor gives +1.77 [-0.05, +4.01].
- **H21 met its three preregistered conditions under RP3:** +1.86 [+0.36, +3.42]. This round reproduces the point at +1.83. Crawl critic 2 decomposed it:
  - the 4,021 fans with 20-item export pages add one RP3 hit;
  - on a clean universe of 100-item pages (200 to 980 fans), only all-time popularity gains: +1.55 [+0.37, +2.95]. RP3 gains +1.14 [-0.26, +2.70].
- **H22 (depth) is refuted as a ranking claim.** Against a production-equivalent 20-item page cut at T, EASE's 100 minus 20T is -1.58 [-3.86, +0.46].
- **H23 is undecided** and underpowered (m = 75 to 155 per origin).
- **H24** replays a different rule from `policy/run.py`. Its +1.30 [+0.28, +2.63] over shipped is lists150's list phase, and the random fifth costs -1.23 [-2.18, -0.42].
- **H25 (density) is untested rather than rejected.** It ran on the 20-item export universe, where R@100 is 0.1 to 1.1%.
- **run.py has a bug:** its random stratum stops after about 5,000 pages, and it logs no rank.

### 6. Content: page and release content does not help rank the person's purchases

From content, amendments 5 to 7. Evidence 2/5.

| Test | Result |
| --- | --- |
| H9 (own-band list), reproduced | -1.63 [-5.27, +1.43] |
| H12 (owned-band list by band popularity) | +0.05 [-3.03, +3.12] |
| H5c, own minus band popularity among the real full discographies of 900 owned bands, T1 | -0.95 [-4.50, +2.40] |
| H5c, the same at T2 | +5.75 [+2.05, +10.08] |
| H6 (tags) | Dropped by its power gate: 17 targets, MDE 22 to 59 points |

Content critic 2: "amendment 8" is not in prereg.md, and its kill cannot fire (a rerun of h5c.py on a new pin recomputes the pinned world). H5c's hits come from 4 to 12 bands, so the case bootstrap is too narrow. Under protocol R, own beats band popularity in ego at T2 and T3. **This is absence of evidence, not evidence of absence.** Title and artist text is robustly dead (text minus band popularity is below zero at all three cutoffs).

### 7. Killed in round one: facts that bind round two

**Co-purchase structure for the person at band (structure P1).** On 52 carts since 2021, rp3(0.75, 0) minus pop2 is -0.64, cart-level [-2.07, +0.75]. The fan-task band win is real: it replicates on train fans and at T4, and is +3.11 to +3.96 on NEW fans. Two thirds of it is the case fan's own co-buyer popularity (S10, k = 3), or about 20% at k = 1. For the person, every graph fan is a co-buyer, so ego popularity already is that baseline. No tightening of the neighbourhood beats pop2 for the person (structure critic 2).

**The person's own signals:**
- **H6, owned discographies ranked by band affinity:** -0.50 [-2.43, +1.45], reproduced. It loses to the recency and random-order controls.
- **P2 and P4, the personal repeat ranker:** killed.
- **H5, the gate:** killed.
- **P3, behavioural prior:** killed in both the person and the fan task.
- **S4, buyers who bought first:** killed (lead minus share -0.99).

Repeat-band targets are 34 to 43% of the person's carts, but recent ego popularity already ranks them.

**Every in-graph learned ranker is below popularity on the person** (supply E1, reproduced). On the 2024+ carts:
- EASE (l = 3000) minus pop60: -2.43, cart-level [-5.37, -0.26];
- 012: -4.73.

**Other kills:**
- Title and artist text: H1, H2, H11.
- Band transfer in the merged list: H3, H4.
- Band RP3 for choosing which discographies to crawl: H8.
- Wishlists per call: -2.00 [-4.22, -0.11] per 100 calls.
- The `fav_track_title`, `featured_track_id` and `why` fields on buyer lists are null on all 339,352 memberships.
- Loop's D2, drift through the play channel, is dropped. Under shipped at the cap the channel is closed by construction (pass.ts).

## Disagreements

None of these are averaged.

**1. Is 012 dominated?**
- Port-based offline: yes, three ways (structure, supply, loop).
- Real served list on real plays: no (23 / 20 / 21; engaged-free 18 / 16 / 18).
- They predict different things: the port says 012.1 loses an interleave by a wide margin; the plays say it ties.
- Deciding test: a parity fixture of `port012` against `learned.ts`, then the multileave.

**2. Which popularity ships?**
- structure: pop2 (w = 30, g = 0.5; day-precise; selected on fan R0 T1).
- loop: pop60m (a 60-day window on month buckets, the only form the extension can compute from its pages).
- person and supply: the fixed pop w = 60.
- On the 2024+ carts pop w = 60 is 5.95. pop2 and pop60m have not been compared on the same carts.
- Deciding test: a month-granular pop2 ("pop2m") beside pop2, pop60m and pop60 on the carts since 2021 and the R0 fan task, frozen on fans. 0 calls.

**3. Does the crawl move the person's ranking at all?**
- crawl: yes, through counts (H21).
- crawl critic 2: the gain lives in the 980 deep pages, and on a clean universe only all-time popularity gains.
- Round 0: H13 is killed (reach does not move R@100).
- Deciding test: the clean 100-item-page curve on known-pi samples, with all-time popularity in the named set and tuned on fan validation, never on the person. It reads the world sample, the 800 off-world pages, synthesis-r1's 1,200 next-population pages and the 500 second pages.

**4. Does Bandpass add anything beyond Bandcamp's own feed?**
- supply: feed-mix beats popularity on E1.
- supply critic 2: every extra hit is a release from the last 14 days, which the feed and the emails already deliver, and E1b does not replicate it.
- Deciding tests:
  - a release-age split, offline;
  - E3 and the interleave, registered on feedF-mix and rec-mix (not U-mix), with seen-state;
  - releases from ego-popular bands the person neither owns nor follows (synthesis-r1's 1,000 band_details).

**5. Does band identity order cold releases?**
- content: killed at T1, -0.95.
- content critic 2: T2 gives +5.75, and protocol R favours own band in ego at T2 and T3; 4 to 12 bands decide each cell.
- person: H6, H9 and H12 are all null.
- These are fan-task against person, and different units. Deciding test: a band-clustered bootstrap, and fresh cutoffs (T0 = 2026-08-01).

**6. Depth (a 100-item page against a 20-item page).**
- crawl: EASE +1.47.
- crawl critic 2: against the 20 newest items before T, -1.58.
- No decision depends on it, because 100 is shipped and costs one call. The open question is a second page, which synthesis-r1 now samples.

**7. Lag and Build cadence.**
- person: 14 days or less is honest, 30 days is not.
- person critic 2: below power at every lag.
- Deciding test: the Build log.

## Methods audit

Checked against the current `ml/lib/evalkit.py`; the self-check passes. The script is `r1/synthesis/audit.py`, its output `r1/synthesis/audit.md`.

### Recomputed and standing

| Claim | Claimed | Recomputed |
| --- | --- | --- |
| Structure P3, person carts | +4.70 [1.91, 7.42] | Cart-level [+1.92, +7.46]; two-stage evalkit [+0.95, +8.85] |
| Structure P3, R0 T1 / T2 / T3 | +2.20 / +1.34 / +1.88 | Exact (on all fans: +2.62 / +1.39 / +2.28) |
| Structure P1, 2021+ carts | -0.64 [-2.07, 0.71] | -0.64, cart-level [-2.07, +0.75]; two-stage [-2.60, +1.34] |
| Structure P1, 2024+ carts | +0.82 | +0.82 |
| Person H6, 2024+ | -0.50 [-2.43, 1.45] | Exact |
| Person H6, 2022+ | +0.49 | +0.49 |
| Person C-rec | +7.00 | +7.00 |
| Supply E1 | +9.26 | Cart-level exact |
| Supply E2 | +2.95 | Cart-level exact |
| Supply E1b | +0.80 | +0.80 |
| Supply R1 | -8.25 | -8.25 |
| Supply R2 | -1.66 | -1.66 |
| pop w=60 level on the 2024+ album carts | 5.95 | 5.95 in both the person and the supply rows |
| Crawl H21 point, 1k to 5k | RP3 +1.86, pop60 +1.77, EASE +0.78 | +1.83 / +1.71 / +0.77 |

The H21 points are macro over origins from `breadth2-rows.csv`. The small gap is the anchor's averaging. Not re-run, and taken from the critics' reproductions: loop A1, content H9 and H5c, person D1 and lag.

### Caveats that stand

- **Two interval conventions are in use for the person.**
  - Structure and supply use a cart-level bootstrap of per-cart means.
  - Person, crawl and content use evalkit's two-stage bootstrap (carts, then targets) or an origin-level one.
  - The two-stage interval is 1.2 to 1.5 times wider. Every decision above is the same under both. Supply E1's lower bound falls from +1.18 to +0.47; E2 includes zero under both.
  - **Rule for round 2:** the primary is the cart-level interval. The two-stage interval, micro hits with the discordant counts, and leave-one-cart-out go beside it.
  - Macro weighting gives a 1-target cart the weight of a 76-target cart. Report micro first wherever 1-target carts exist.
- **evalkit's tie-break is not neutral.**
  - Ties break by entity index, so albums sort before standalone tracks.
  - That is worth about 1.9 cold R@100 points in ego and 7.4 out of ego (content `tiebreak.py`).
  - It moves the person's quarterly pop w=60 from 4.30 to 5.08 (content critic 2).
  - **Fixed in lib this round:** `evaluate(..., tie_seed=None)`. The default is unchanged, so every stored number still reproduces. `tie_seed=0` breaks ties by a seeded random order, and the self-check covers both.
  - Round 2 reports the person's numbers with `tie_seed=0` beside the default.
- **The same ranker appears at three levels:** person pop w=60 is 3.06 (r0 bar, older snapshot, quarterly), 4.30 (pinned 184704, quarterly) and 5.95 (carts since 2024). Ceilings differ by universe:

  | Universe, 2024+ carts | Album ceiling |
  | --- | --- |
  | Graph only | 50.8 |
  | Plus owned releases within 120 days | 62.8 |
  | Supply's G' | 78.5 |

  Always name the universe and the origin design.
- **`ml/bin/py` passes no environment variables into Docker.**
  - It bit crawl's documented `SNAP=` command, and structure's and supply's first strict runs. Each fixed it with argv or `docker -e`.
  - Round 0's testbed strict runs used `docker -e STRICT=1` directly (`strict_runs.sh`), so its strict numbers stand.
  - Pass settings as argv.
- **lib changes this round:**
  - `evalkit.cart_origins` (person, checked by `check_cart_origins.py`);
  - the `port012` fix that drops G.excluded before the 1,000 cut (structure). Round 0's 012 rows used the unfixed port, which is biased against 012;
  - `tie_seed` (this synthesis).
  - The 012 port is not deterministic: loop saw fan R@100 move from 0.74 to 0.59 between runs.
- **The held-out targets have been looked at by every direction.** The 16 carts since 2024 and the 23 carts from 2022-23 have both been spent: person H5 used the 2022-23 carts as confirmation, and supply E1b ran on them. No pre-ship album cart is fresh. A round-2 test on them is confirmatory only if its configuration was frozen on fans. Forward carts (after 2026-10-17) are the only fresh labels.
- **Prereg timing is self-attested,** because ml/ is untracked. Where critics checked hashes and file times, they matched:
  - structure addenda 3 to 5;
  - person addendum 3;
  - supply amendment 3;
  - content amendments 5 to 7;
  - crawl amendment 4 before breadth2.

  Not verifiable:
  - crawl amendment 2, whose mtime is after the output;
  - loop amendment 1;
  - supply's original prereg;
  - content's versions before amendment 4.
- **H14 on complete exact picks never ran.** 808 of the 809 missing picks are graph fans in bg-round0's queue (median position 2,160 of 7,796 at the pin). The queue has no API to change a job's priority, and it does not deduplicate at dispatch, so re-enqueueing would pay for 808 pages twice. They arrive with bg-round0.

### Numbers that do not stand as claims

| Claim | Status |
| --- | --- |
| "Full first pages help: EASE +1.47" (crawl H22) | Refuted: the comparison cut was wrong. Against 20T it is -1.58. |
| "From 1k to 5k fans R@100 rises +1.86" as a per-call breadth rate | Gain sits in the 980 deep pages. The rate is wrong by about 4x. |
| "census-random beats shipped by +1.30 per 100 calls" as run.py's curve | A different rule; the gain is lists150's list phase. |
| "Density reward rejected" | Untested: the universe had no power. |
| "Ceiling shrinks from 12.0 to about 4.6 under refresh" (person) | One 1-target cart. Micro: +5.6, and the refresh keeps 66 to 77% of it. |
| "Same-day new-release source needed" | No support left (person critic 2). |
| "Cart origins honest at 14 days or less, killed at 30" | Below power. |
| "Band popularity is the only cold-release order that holds" (content) | Contradicted by its own protocol R tables. |
| "cbpop takes two thirds of the band win" | Holds at k = 3. At k = 1 it is about 20%. |
| Transfer taus (structure 0.67, supply 0.50) | Withdrawn by their authors. |
| BRIEF's "about 65 plays a week" | The log gives 446 in its one active week (5 active days in 11). Unreconciled. |

## Crawl plan

Enqueued now as requester `synthesis-r1`, priority 0, ahead of bg-round0 (-1): **2,774 jobs, at most 3,324 calls.**
- It takes about an hour at the current rate (55 to 60 calls a minute).
- It delays bg-round0's tail by the same hour.
- It serves round two's exploration snapshots and round three's pin. Round two does not wait for it.

`r1/synthesis/make_plan.py` writes `plan-jobs.json` and `design-r1.csv` (every sampled unit, its stratum size and pi).

| Part | Calls | What it buys | Who asked |
| --- | --- | --- | --- |
| The rest of the person's follow list | up to 40 (one job, `pages: 40`, from the last token, 2019-12-31) | An untruncated follow list for the feed lists and for the as-of followed filter | supply critic 2; loop notes |
| Second collection pages for a hash 500 of the 982 world-sample fans with more items (pi = 0.509) | 500 (page 1 is cached) | The whole-collection limit (steer 2) on a random sample: does a fan's older history move the person's ranking or the fan task, under all-time counters? | crawl ("a second page is untested"); BRIEF steer 2 |
| Whole buyer lists for the 73 lists of the person's items held at the 1,000 cap | up to 584 (`pages: 10`; pages 1 and 2 cached) | The whole-list limit (steer 2): the overlap that old buyers lose to the cap, measured per call | BRIEF steer 2; r0 caveat |
| The next population: a hash 1,200 of the 6,122 buyers with current shared 5 or more that no job ever covered (pi = 0.196) | 1,200 | Powers H23 (does paging past 5k fans pay?), the question that decides whether the background crawler continues. Adds to synthesis-r0's 200 off-world 5+ pages. | crawl H23; crawl critic 1, issue 3 |
| Discographies outside the feed: band_details for bands on graph pages the person neither owns nor follows | 1,000 | The universe for "does Bandpass add releases the feed does not show". The 300 bands most fans hold form a census (pi = 1); 700 come from the 23,292 others with 2 or more fans (pi = 0.030). | supply critic 2; structure band_cover (+11 to 13 ceiling points from the top 300 bands) |

Left out:
- **Raising the H14 picks' priority.** There is no API for it, and a re-enqueue costs 808 duplicate calls. bg-round0 delivers them.
- **tralbum_details for content.** No content signal survived, and H6 would need thousands of calls for power.
- **Wishlists,** which lose to pages per call.
- **Fans' follow lists for a fan-side feed test.** It would also need their bands' discographies, about 100 calls a fan.
- **A weekly refresh of owned and followed discographies for E3.** Today's answers serve the next carts. The refresh belongs in the background policy, at about 1,050 calls a week, once E3 is registered.
- **Starting `policy/run.py`.** Its replay is of a different rule, and its random stratum stops after about 5,000 pages.

## Round two

The six directions are in the structured output. Each brief names its paths and its first test. They share these rules:
- **Data:**
  - Use the pin `crawl-20261017T222218`. The first test of every direction runs on it with 0 calls.
  - synthesis-r1's data is read from an exploration snapshot, taken only after its jobs are done and named in the report.
  - Nothing may wait on bg-round0. Up to 300 calls of a direction's own.
- **Person evaluation:**
  - Cart origins (`ek.cart_origins`, 72 h) are primary; quarterly origins are reported beside them.
  - Interval: cart-level primary, with the two-stage interval, micro discordance and leave-one-cart-out beside it.
  - `tie_seed=0` beside the default.
  - A configuration is frozen on R0 fans before the person sees it.
- **Fan task:** restricted to R0 for comparisons with earlier rounds.
- **Baselines:** popularity tuned per metric includes pop2 and all-time popularity.
- **Always:** the reach ceiling, with its universe named.
