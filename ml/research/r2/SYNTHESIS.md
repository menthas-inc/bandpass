# Synthesis 2

2026-10-18. Round 2 had six directions, each critiqued twice:

| Direction | Final verdict | Evidence | Novelty |
| --- | --- | --- | --- |
| tracks | strong | 4/5 | 2/5 |
| pop-ship | promising | 3/5 | 2/5 |
| trial | promising | 3/5 | 2/5 |
| beyond-feed | promising | 3/5 | 2/5 |
| crawl-clean | promising | 2/5 | 2/5 |
| attack-pop | weak | 2/5 | 2/5 |

No folder has a report.md, because the harness refuses report files from subagents. Each revised report exists only as
its agent's structured output. This file cites prereg.md and its addenda, notes.md, the critiques and the stored rows.
My own scripts and rows are in `r2/synthesis/`.

**Round three's snapshot is `ml/data/snapshots/crawl-20261018T041843.db`.** It was pinned with the queue empty: every
round0-\*, r0-\*, r1-\*, synthesis-r0, synthesis-r1, holdout and bg-round0 job had drained (bg-round0: 11,001 pages).

Round three does not wait on any data collection, as the person asked:
- synthesis-r2 (below) was enqueued after the pin and lands about an hour later.
- Every round-three direction's first test runs on the pin with 0 calls.
- synthesis-r2's data is read from an exploration snapshot taken after its jobs drain, named in the report.

## Contents of the pinned snapshot

| Source | Answers | How chosen |
| --- | --- | --- |
| round0-pages100 | 1,000 pages | Hash sample of the 5,001 export graph fans (R0) |
| r0-replay | 700 pages, 300 lists | 200 off-world uniform buyers, 500 out-of-ego buyers (ooe) |
| synthesis-r0 | 1,291 pages, 1,005 band_details, 1,664 tralbum_details, 23 discover | H14 picks and the 800 off-world design pages (pi logged) |
| synthesis-r1 | 2,200 pages, 325 list pages, 1,000 band_details, 1 follow page | World second pages (500), the next 5+ population (1,200), whole lists, out-of-feed discographies |
| holdout | 1,924 pages (2,000 fans with 76 already held) | **Uniform over the 125,843 buyers of the person's items, pi 0.0159** |
| bg-round0 | 11,001 pages | **By current overlap with the person**, so selected on the person's future purchases |
| Agents' probes | 974 | r1 directions; no r2 direction spent calls |

Distinct fans with a first page: 15,986. The holdout's val bucket holds 389 fans with a page, R0's 215 and ooe's 96.

## The re-scoring under both protocols (BRIEF, steers of 2026-10-18)

The steers ask Synthesis 2 to re-score round 1 and 2's front-runners under the random holdout and the time cutoff, and
to report their agreement, before round 3 builds on either. No direction ran the random holdout, so I did:
`r2/synthesis/rescore.py`, tables in `r2/synthesis/out/tables.md`, 0 calls.

**Setup.**
- Population: the val bucket of the uniform holdout, R0 and ooe, each fan with an exact page, weights 1/pi.
- Twelve rankers, frozen from the round-2 reports with no tuning here:
  - pop60m, pop2 and all-time popularity (popall);
  - rp3 (a 0.5, b 0) and RP3\* (a 0.5, b 0.25);
  - EASE at lambda 1000 and 3000;
  - 012s, the served port, which has the appended-target bug;
  - 012s-nofill, critic 2's fix of it;
  - HYB (RRF of pop60m and RP3\*);
  - mixE (pop2 / EASE alternating) and mixR (pop2 / rp3 alternating).
- **RH** (primary): a seeded random 20% of each fan's page albums is hidden (at least 2; the person's albums never). The
  hidden edges are removed from every source. The graph is as of today: 15,485 fans and 326,758 albums. Popularity windows
  end today.
- **RHC** (post hoc control): the same, but whole 72 h carts are hidden. So no cart sibling of a target is ever in its
  history.
- **TC** (confirms): pop-ship H4's cart protocol (72 h carts starting in [T, T + 30 d), strict as-of graph) at six
  cutoffs from 2025-11 to 2026-09. The graphs have 6,061 to 7,244 fans.

**Uniform holdout, R@100 points.** The best-baseline difference uses a fan bootstrap. TC also shows a two-way
(fans x cutoffs) interval.

| Ranker | RH | RHC | TC |
| --- | --- | --- | --- |
| ease1000 | 7.85 | **5.37** (best) | **2.25** (best) |
| RP3\* | **7.91** (best) | 4.82 | 1.66 |
| rp3 | 6.74 | 5.03 | 2.01 |
| 012s-nofill | 8.44 (+0.53 [-0.33, +1.40]) | 4.22 | 2.05 |
| mixE | 5.22 | 3.60 | 2.30 (+0.05 [-0.32, +0.45]; two-way [-0.67, +0.73]) |
| HYB | 0.79 | 0.68 | 2.03 |
| pop2 | 0.47 | 0.37 | 2.02 |
| pop60m | 0.54 | 0.42 | 1.85 (-0.40 [-1.01, +0.23]) |
| popall | 0.86 | 1.09 | 0.90 |
| 012s | 3.80 | 1.83 | 0.48 |

**What moves.**
- **Popularity collapses under the random holdout and ties under the cutoff.**

  | Stratum | ease1000 minus pop60m, RH | RHC | TC |
  | --- | --- | --- | --- |
  | uniform | +7.30 [+6.17, +8.44] | +4.96 [+4.19, +5.82] | +0.40 [-0.23, +1.01] |
  | R0 | +9.33 [+7.70, +11.25] | +7.21 | -0.14 [-1.10, +0.83] |
  | ooe | +9.74 [+4.66, +15.09] | +2.28 | +0.68 [+0.06, +1.47] |

  The pop blends (HYB, mixE, mixR) follow their popularity half down.
- **Graph rankers and the fixed 012 rise.**
- **Agreement is weak where it matters.** Kendall tau between the RH and TC orders of the 12 rankers:
  - uniform: +0.18 [-0.27, +0.50];
  - R0: -0.12 [-0.36, +0.38];
  - ooe: +0.64 [+0.26, +0.76].

  RHC against TC is about the same (+0.24, -0.09, +0.69). RH against RHC agrees (+0.76 to +0.91).

**Why.**
1. **Timing is the main cause.**
   - In TC, 21% of the in-graph targets are releases first seen in the 60 days before T. There popularity wins: micro
     hits@100 are pop2 163, pop60m 145, rp3 57 and ease1000 59 of 1,593.
   - On catalog targets the graph wins: rp3 330, ease1000 328, pop60m 188 of 6,049.
   - A random hidden item is spread over the fan's whole history, so a window ending today cannot reach it.
   - This is the steer's "timing over taste", now measured.
2. **Cart siblings are a second cause, and a smaller one.**
   - Hiding whole carts cuts every graph ranker's level by a third (RP3\* 7.91 to 4.82 on uniform).
   - It removes the fixed 012's top-20 lead: R@20 against RP3\* is +1.51 [+0.83, +2.23] under RH and +0.45 [-0.20, +1.07]
     under RHC. Its ownBand weight of 0.93 feeds on same-band cart siblings.
   - It does not change the order (tau RH vs RHC +0.76 or more).
3. **Density is a third candidate, and it is untested.** The RH graph has 2.1 to 2.6 times the fans of the TC graphs, and
   1.9 to 3.6 times their albums. Whether graph signal grows with density is round 3's density-gain direction.

**The verdicts this gives**, under the steer's rule that "a finalist that collapses under the cutoff is flagged, not
shipped":
- **EASE and RP3 do not collapse under TC** (they tie the best there) **and win RH and RHC.** They are the finalists.
- **Popularity collapses under RH.** It is a timing component for new releases, not a standalone ranker.
- **The fixed 012 ties the finalists under TC** (uniform: -0.20 [-1.05, +0.71] against ease1000) and leads RH at the top
  20. Under RHC it trails ease1000 at R@100 (-1.16 [-1.89, -0.38]) and ties it at R@20 (+0.07).
- **The buggy 012s is last or near last in every cell.** Against it, pop60m is:
  - TC uniform: +1.37 [+0.73, +2.09], two-way [+0.53, +2.43];
  - RH: -3.25.

  Its own fix beats it by +4.64 [+3.44, +5.85] under RH and +1.57 [+0.88, +2.35] under TC.

## Ranked hypotheses

Ranked by survival of each pre-registered kill, by the critics' evidence scores, and by the two-protocol re-score above.
Never by the authors' conviction.

### 1. Lead each recommended album card with r\* (tracks, direction 1)

Evidence 4/5. The lead track is: in-sample buyers, then the featured track, then position, instead of `tracks[0]`.

**Kill.** P1 was registered (addendum 1, sha ffb893a3) before the R0 train-bucket fans were touched. It did not fire.

| Population | r\* minus featured | r\* minus tracks[0] |
| --- | --- | --- |
| R0 train (471 fans, 2,457 carts, known-size albums) | +3.89 [+2.71, +5.01] | +6.09 [+4.58, +7.44] |
| Uniform holdout, critic 2's run of the registered test (806 fans, 3,588 carts) | +2.88 [+1.94, +3.81] | +5.46 [+4.19, +6.68] |
| Out of the as-of graph (731 fans) | +2.54 | +4.99 |

Every cutoff is above zero. I reproduced critic 2's table from its rows.

**Limits.**
- The effect scales with graph density. At 20% of the graph's fans (the extension's light level) r\* minus featured is
  +0.71 [+0.02, +1.37]. r\* never falls below featured.
- It is predictive, not causal. Bandcamp's own player leads with the featured track.
- P5 (392 first plays per arm) has about 13% power against a 3-point effect, and its per-day hash puts one album in both
  arms.
- It polishes the card. Track R@100 moves by about 0.1 point.

### 2. The served 012 is broken by a training bug: fix it, then compare (pop-ship, re-scored)

Evidence 3/5.

**The bug.** `learned.ts` `rowsFor` appends every training target its 400-row prior cut missed (line 244). Those
positives look unlike the cut, so the softmax learns that a low walk score marks a target. I read the line and the
export's weights: walk -0.981, nbBand -0.945, nbGenre -2.505. The port refit on this pin shows the same:

| Fit | walk | ownBand |
| --- | --- | --- |
| Buggy | -0.30 | |
| Fixed | +0.89 | +0.93 |

**The kill.** K4a (pop60m minus 012s above zero in R0) passed, and it holds under every protocol.

| Protocol and stratum | pop60m minus 012s |
| --- | --- |
| H4, R0 | +1.95 [+1.35, +2.56] |
| H4, uniform | +1.30 [+0.74, +1.92] |
| TC, uniform, two-way | +1.37 [+0.53, +2.43] |
| TC, R0 | +2.02 |

The fix lifts the model in every cell: +0.98 to +12.05 points, and more than double in most.

**What the evidence does not support:** "retire 012 for pop60m".
- K4b fired.
- Critic 2's fixed 012 ties pop60m on R0 carts: +0.46 [-1.00, +1.81].
- My TC rows tie it on uniform: pop60m minus 012s-nofill -0.20 [-1.21, +0.74].
- Under RH, pop60m loses to the fixed 012 by -7.89 [-9.17, -6.65].

**The claim that stands:** the deployed Albums list is served by a mis-trained model. A fixed 012 is an equal of
EASE and RP3. The bug fix is a one-line change (drop `extra` from training rows) and costs 0 calls.

### 3. Co-purchase beats popularity on catalog releases for random buyers, and popularity wins the first 60 days

From beyond-feed, corroborated by three others. Evidence 3/5.

**Beyond-feed, uniform (val, 12 cutoffs, 292 fans, 10,329 targets).**
- rp3 minus pop60 on all targets: +0.96 [+0.44, +1.53].
- K8 fired: an owned-band list adds nothing to rp3 (-0.39 [-0.83, +0.05]).

**Critic 2's age bins.** Post hoc, reproduced byte for byte.

| Release age | Stratum | rp3 minus pop60 | own-new-mix minus rp3 |
| --- | --- | --- | --- |
| 14 to 60 days | uniform | -11.21 [-14.85, -7.66] | +15.64 |
| Over 60 days | uniform | +3.62 [+2.37, +4.98] | |
| Over 60 days | R0 | +2.78 [+1.80, +3.78] | |

**The same split appears independently three more times:**
- pop-ship H5: catalog EASE\* minus pop60m +1.14 [+0.08, +2.17] on uniform; new pop60m minus rp3 +0.69;
- attack-pop: pop2's N interaction +6.38 [+3.87, +9.03];
- my TC age split above.

**K9 is registered (addendum 6) but not decided.** Its dates were never crawled. Critic 2 showed that the adversarial
projection still gives +0.38 [-0.06, +0.81]. synthesis-r2 dates the 65 discordant targets and a hash sample of 350
others (below).

**The product reading** is an age-routed list: popularity or the owned-band newest list for releases younger than about
60 days, graph rankers for the rest. It is untested as a ranker. Round 3's first exploit.

### 4. The logged A/A before any interleave (trial)

Evidence 3/5.

**What is built.** A 4-week A/A: a two-team draft with both teams 012.1, seeded per Build, plus the Build log and the
impression log. Its frozen gates decide go or no-go.

**What it found.**
- H4 (window 100) and H5 (an rp3 arm) were killed by rules frozen before their runs.
- The weighted statistic passes the real-list null: maximum 0.045 over 21 cells (critic 2's run).
- At BRIEF's pace, P(replace | 0.40) is 0.330 / 0.499 / 0.637 at 8 / 12 / 16 weeks (kappa 10, h 0.5). It is a no-go
  at 8 weeks on any measured input.

**Three gates fire for reasons unrelated to validity.** They must be amended before the A/A starts:
- **A.** The binding N2 null equalises at K, while the draft measures each list's top K/2. The K = 60 pass is a
  knife-edge: K 20 gives 0.142 and K 100 gives 0.215. rp3 is fair under eqown (0.026).
- **B.** p_deep = 0.5 comes from 6 plays looked up in a list built after they happened. Per credited album it is 0.25.
- **C.** The ship rule is superiority on the person. That is a veto the steer does not grant.

Under the re-score, the holdout winner the trial would confirm is a graph or age-routed ranker, not pop60m. That is
exactly the arm H5's N2-at-K kill excluded.

### 5. design-v3: a known-pi page design instead of a census (crawl-clean)

Evidence 2/5.

**K-tail fired, so census-v2 is withdrawn.** On uniform val, per 1,000 calls, a 5-9 page adds:
- pop60: -0.08 [-0.28, +0.10];
- pop30: +0.01 [-0.13, +0.14].

**What critic 2 found.**
- E8's intervals leave out page-sampling variance (N1).
- The design's own kill is unpowered (N2).
- RP3, under which the low bands lead (ONE +0.27 [+0.11, +0.44]), is not in the deciding set (N3).
- The head refresh never runs (N5).

The reach finding stands: v2's order holds more fans' future purchases per page, +1.16 [+0.24, +2.28] per 100 calls.
So does the ordering bottleneck: R@100 is 2 to 3% against ceilings of 40 to 60%.

**The re-score adds two things.** Under RH the ceiling is 76% on uniform and the achieved R@100 is 5 to 8%. And the
deciding family should be the graph rankers, which are the ones that gain.

### 6. Popularity is not the replacement for 012 for random fans (attack-pop's surviving finding)

Evidence 2/5 for its blend. The blend itself is dead:
- mixE minus rp3, uniform pooled: -0.01 [-0.24, +0.21];
- K-ooe fires on rows in hand: -0.13 [-0.25, -0.03];
- under RH, mixE minus ease3000 is -1.81 [-2.23, -1.44].

What survives, and what this synthesis confirms on all three protocols: **pop2 alone ties or loses to graph rankers
for random fans.** Its value sits in new releases, and the gradient tracks closeness to the person:

| Population | mixE minus rp3 |
| --- | --- |
| R0 | +0.58 |
| uniform | -0.01 |
| ooe | -0.22 |

### Round 1's front-runners, re-scored

| Round 1 | Status after the re-score |
| --- | --- |
| 1. Retire 012 for ego popularity | Split. "Retire the buggy 012" holds under every protocol. "For ego popularity" is refuted under RH and RHC (popularity is last on every stratum) and not shown under TC on uniform. |
| 2. Cart origins as the person's unit | Kept as TC's case unit. It is no longer the primary comparison. |
| 3. Three-team multileaving | Killed (trial H1: the three-team draft loses its level on these lists). Replaced by the two-team A/A gate. |
| 4. Feed-mix (followed-band releases, newest first) | Person-only. On uniform, own-new-mix beats pop60 on releases older than 14 days (+1.81 [+0.65, +3.06]), ties rp3 and adds nothing to it (K8). Its real value is the 14 to 60 day window (+15.6 over rp3), which becomes the young half of the age route. |
| 5. Breadth through counts; the census crawler | K-tail fired; replaced by design-v3. |
| 6. Content does not help | Not re-tested in round 2. It remains absence of evidence. |

## Disagreements

None of these are averaged.

**1. Is a fixed 012 better than, equal to, or worse than EASE and RP3?**
- pop-ship: retire 012.
- pop-ship critic 2: fix it; it ties pop60m (R0, 3 cutoffs).
- This synthesis: it ties the best under TC and leads RH at the top 20, but only through cart siblings (RHC: R@100
  -1.16 [-1.89, -0.38] against ease1000, R@20 +0.07).
- They predict different things for an online arm: fixed 012 equal to EASE, or below it.
- Deciding test: fixed 012, EASE, rp3 and the age route under TC and RHC on the locked bucket, once. Before that, the
  same on train-bucket uniform fans, which no ranker here was fitted on.

**2. RP3's popularity penalty.**
- RH favours b = 0.25: RP3\* minus rp3 is +1.16 [+0.75, +1.59] on uniform.
- TC favours b = 0: rp3 minus RP3\* is +0.35 [+0.03, +0.70].
- RHC ties: +0.21 [-0.24, +0.71].
- The penalty helps for random long-tail items and hurts for next carts, which lean popular and new.
- pop-ship's HYB uses b = 0.25. The learned.ts walk is plain P3 (alpha 1, b 0), so neither measured arm is what the
  extension computes (pop-ship critic 2, issue 4).
- Deciding test: tune beta on train-bucket fans under TC and RHC, and freeze one per protocol.

**3. Which protocol decides the product?**
- The steer: RH is primary, TC confirms.
- But Bandpass serves at T = now for purchases after now, and TC is the deployment-faithful one.
- They agree that graph rankers are finalists and that the buggy 012 is last. They disagree on popularity, which is a
  timing device.
- Deciding test: the age-routed ranker must not lose to its best parent under either protocol. A ranker that wins RH
  and loses TC is flagged.

**4. The release-age boundary.**
- beyond-feed registered 14 days.
- Critic 2 measured that the push lasts about 60 days.
- My TC split uses "first seen in G within 60 days".
- The router has to use a date every candidate has as of T (first sale in G). A crawled release date may only stratify
  targets (critic 2 issue 3, the K10 leak).
- Deciding test: register the bins (14, 30, 60, 90 days) and choose the boundary on train-bucket fans.

**5. The interleaving estimand.**
- trial: the top 60, checked by N2 at K.
- trial critic 2: the draft measures each list's top K/2, and eqown is the right null. It passes everywhere, rp3
  included.
- One reading excludes every graph arm. The other admits them.
- Deciding test: amend the prereg to name the estimand, then rerun nullsim with the age-routed or EASE arm.

**6. Superiority or harm check online.**
- trial: ship only if the trial rejects with the arm above 012.1.
- trial critic 2: non-inferiority, because the holdout is primary.
- Not decidable by data. It is a decision for the person, and round 3 must state the rule before the A/A.

**7. Does any crawl band pay?**
- crawl-clean: not measurable under popularity rankers, so no band pays.
- crawl-clean critic 2: unpowered. Under RP3 the low bands lead.
- RH now gives graph rankers a 5 to 8 point level instead of 2. Per-call elasticity is measurable there.
- Deciding test: E8 under RH and RHC with the graph rankers as the deciding set, on design-v3's pages (synthesis-r2).

**8. r\* at serve-time density.**
- tracks: +2.88 on the research graph.
- tracks critic 2: +0.71 at the light level.
- Deciding test: r\* minus featured on the person's own Build graph at their Exploration level, 0 calls.

## Methods audit

Every number in the round was checked against the current testbed, in three ways:
- `lib/evalkit.py`'s self-check passes (`ml/bin/py lib/evalkit.py`);
- evalkit has not changed since synthesis 1 (mtime 2026-10-17 22:30 UTC);
- each direction's analysis was rerun from its stored rows, with outputs in `r2/synthesis/audit/`.

### Recomputed and standing

Every one of these reproduces exactly.

| Claim | Script rerun | Result |
| --- | --- | --- |
| pop-ship H4: pop60m - 012s R0 +1.95 [+1.35, +2.56], uniform +1.30 [+0.74, +1.92]; HYB, RP3\*, EASE\* rows; H5 tables | `r2b/an_h4.py`, both tags | identical to `tables_h4*.txt` |
| pop-ship critic 2: 012s-nofill on R0 carts, pop60m - nofill +0.46 [-1.00, +1.81] | `critic2/nofill_cmp.py` | identical |
| tracks critic 2: holdout r\* - featured +2.88 [+1.94, +3.81], - tracks[0] +5.46 | `critic2_analyse.py` | identical (the density lines come from `critic2_density_analyse.py`, not rerun) |
| beyond-feed C2 (own-new-mix - pop60 Old +1.81 [+0.65, +3.06]; rp3 - pop60 +1.40, all +0.96) | `an_C.py C2` | identical to `C2.txt` |
| beyond-feed critic 2: K9 projections, age bins | `critic2/k9.py`, `critic2/agebins.py` | identical |
| attack-pop fan holdout (pop2 - rp3 -0.21; mixE - EASE +0.51 [+0.17, +0.89]; train replication) | `analyse_fan.py` | identical to `out_fan.txt` |
| crawl-clean E8 (r_TAIL per 1,000 calls; ceilings) | `e8_tables.py` | identical to `out/e8.md` (backed up and restored, since the script writes there) |
| trial: weighted kappa-10 power 0.330 / 0.499 / 0.637 (BRIEF, h 0.5); null maxima | `rev1_tab.py`, `rev1_pow_k10w.log` | as quoted |
| learned.ts appended-target bug; deployed weights | `src/recommend/learned.ts` line 244; export `recommend:result:9000001` | verified |

### Numbers that do not stand as stated

| Claim | Status |
| --- | --- |
| "pop60m beats tuned RP3 and EASE inside the ego" (pop-ship) | Gone under the fan x cutoff bootstrap: +0.65 [-0.31, +1.87] and +0.98 [-0.10, +2.32] (critic 2). Under RH it reverses: ease1000 - pop60m +9.33 on R0. |
| "Retire 012" as a ranking claim | Holds for the buggy 012 only. The fixed one ties under TC. |
| "HYB never below pop60m in any stratum" | True, and uninformative. Under RRF at w 0.75, RP3's first item scores like pop60m rank 123, so HYB is pop60m lightly re-ordered. Under RH it sits 7 to 18 points below RP3\*. |
| "pop2+EASE interleave beats both parents" (attack-pop) | Beats EASE only. Ties rp3 pooled, K-ooe fires (-0.13 [-0.25, -0.03]), and the two-way val interval includes zero. Under RH and RHC it loses to EASE. |
| "a 5-9 page adds no R@100 I can measure" (crawl-clean) | Stands as "not measurable at this m". The intervals omit page variance (N1), and the deciding family was popularity. |
| "K9 needs about 4,200 band_details" (beyond-feed) | 75 discordant targets plus a random sample decide it (critic 2). synthesis-r2 spends 415 calls. |
| "The ranker order on the person against the holdout has Kendall tau -0.41" (beyond-feed) | n = 6 and p 0.25: no agreement detected, not a reversal. The same holds for attack-pop's -0.20 over 5 rankers. |
| "Half the recs plays below position 60" (trial) | The positions come from a list built after the plays. Per credited album it is 1/4. |
| r\* "+3.89" as the effect size | Holds on the research graph. At the light level it is +0.71. |

### Caveats that stand

- **Protocols differ across directions, so levels are not comparable.**
  - pop-ship: 72 h carts starting in [T, T + 30 d).
  - attack-pop and beyond-feed: page items in [T, T + 30 d), not carts.
  - tracks: 90 days.
  - Snapshots: 222218, 004154, 010212 and 024118. The graphs grow from 5,000 to 13,500 fans.
  - This synthesis puts all twelve rankers on one pin and one population.
- **Interval conventions.** Directions used a fan bootstrap. Critics added two-way (fan x cutoff) intervals, which the
  evidence standard asks for, and they are 1.5 to 2 times wider. Round 3 reports the two-way interval for TC.
- **bg-round0's 11,001 pages were chosen by current overlap with the person.** That is harmless for the fan holdout,
  whose targets are the fans' own purchases. It is optimistic for anything scored on the person, and for crawl curves.
- **The uniform holdout is "random buyers of the person's items"**, not random Bandcamp fans (beyond-feed critic 2).
- **The holdout val fans have been looked at by every round-2 direction and by this synthesis.** The train bucket of
  the uniform holdout is fresh for any ranker without fitted parameters. The locked bucket (428 uniform fans) stays
  closed until the final report.
- **lib changes this round:** `lib/port012.py` gained `served` subsets and `pop=` (pop-ship). `parity/default_same.py`
  shows the default path is unchanged. Directions wrote memory-lean EASE copies in their own folders, each checked
  against lib (max difference 9e-8 or less). This synthesis uses beyond-feed's.
- **Prereg timing is self-attested** (ml/ is untracked). Critics matched the hashes and file times for:
  - pop-ship addendum 3;
  - trial amendment 2;
  - beyond-feed addenda 2 to 6;
  - tracks addendum 1;
  - attack-pop addendum 2;
  - crawl-clean amendment 1.

  Not verifiable: beyond-feed's original Test A text, and attack-pop addendum 3, written after its data.
- **RHC is my own post hoc control**, labelled so. RH's design (20%, at least 2, seeded per fan) follows the steer's
  text.

## Crawl plan

Enqueued now as requester `synthesis-r2`, priority 0, with the queue otherwise empty: **3,886 jobs, 3,886 calls.** It
takes about 70 minutes at 56 calls a minute.
- `r2/synthesis/make_plan.py` writes `plan-jobs.json`.
- `design-r2.csv` holds every sampled unit: part, id, stratum, stratum size, pi, shared at freeze and rank.

| Part | Calls | What it buys | Who asked |
| --- | --- | --- | --- |
| A. design-v3, run once as a frozen design: HEAD census (shared >= 10, pi 1) and Bernoulli samples of S59 / S24 / S1 at pi 0.110 / 0.0192 / 0.0100, frozen on this pin after bg-round0 drained | 3,082 (699 + 775 + 821 + 787) | Known-pi pages in every overlap band, which density-gain needs, and new known-pi case fans in every band. It replaces a 14,000-page census whose kill fired. | crawl-clean P1; critics 1 and 2 (keep a random slot below 5) |
| B. K9 dating: tralbum_details for the 65 undated uniform-val targets where rp3 and pop60 disagree, plus a hash 350 of the 6,201 other undated targets (pi 0.0645) | 415 | Decides K9 and lets the age route be scored on targets dated at random rather than in the person's neighbourhood. Dates stratify targets only and never enter a ranker. | beyond-feed addendum 6, in critic 2's cheaper form |
| C. Wishlists of the 389 uniform-holdout val fans with a page | 389 | The steer's discovery time: label = wishlisted or bought, time = the earliest. It is the adversarial direction's test of whether the protocols' disagreement is timing. | BRIEF, random-holdout steer item 4 |

Changes against the proposals:
- **design-v3 runs at 800 a band instead of 1,000,** to fit 4,000 with B and C. It is enqueued directly with its pi
  logged here, rather than started as the long-running `bg-design-v3` loop. That loop's DONE logic stops the head
  refresh from ever running (critic 2, N5), and a one-off design needs no refresh.
- 55 of B's 470 sampled targets have no band id on any page and were skipped. The random part's realised pi is in the
  CSV.

Left out:
- **band_details for all 4,167 bands of the undated targets.** B decides K9 for a tenth of the calls, and critic 2
  showed the full crawl would leak into K10.
- **Second pages and whole lists.** H31 failed on fans (second pages, RP3 +0.14 [-0.16, +0.45] per 1,000 calls), and
  whole lists add census entrants that nothing pages yet.
- **Discover.** The density steer says no new discover-led budget.
- **A ring-2 buyer-list crawl** (lists of releases many graph fans hold, to close loops). The density steer asks for it,
  but no direction has replayed it. density-gain may propose it with a curve.
- **A weekly owned and followed discography refresh.** It waits on the age route.

## Round three

The six directions are in the structured output. Each brief names its paths and its first test.

| Kind | Direction | Builds on |
| --- | --- | --- |
| exploit | age-route | beyond-feed, pop-ship H5, the TC age split |
| exploit | fix-012 | pop-ship and the re-score |
| exploit | online-log | trial and tracks |
| explore | density-gain | crawl-clean (2/5) |
| explore | embed | new: iALS, LightGCN, PPR under RH, RHC and TC |
| adversarial | break-graph | attacks the graph front-runner, using attack-pop's methods |

They share these rules:
- **Data:**
  - Use the pin `crawl-20261018T041843`. The first test of every direction runs on it with 0 calls.
  - synthesis-r2's data is read only from an exploration snapshot taken after it drains, named in the report.
  - Up to 300 calls of a direction's own.
- **Protocols:**
  - RH (random 20%, hidden edges removed everywhere) is primary.
  - RHC (whole carts hidden) goes beside it.
  - TC (carts at six or more cutoffs, strict) confirms.
  - Report tau between the orders.
  - Reuse `r2/synthesis/rescore.py`: its `score_all` and case builders are the shared harness.
- **Populations:**
  - uniform, R0 and ooe, reported apart, weighted 1/pi;
  - val for selection, train-bucket uniform fans for a confirmation nothing was fitted on, and the locked bucket never;
  - the person diagnostic only, labelled exposure-confounded.
- **Intervals:** fan bootstrap under RH and RHC; fan x cutoff under TC.
- **Baselines:** EASE (lambda 1000), rp3 with b 0 and with b 0.25, the fixed 012 and pop60m. The best of them, not the
  weakest.
