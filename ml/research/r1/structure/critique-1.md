# Critique 1 of r1-structure: where the signal is

Critic 1, 2026-10-17. Snapshot crawl-20261017T184704. 0 crawl calls. My reruns are in `critic1_checks.py`, which runs on structure's saved rows (no new ranker runs).

## Verdict

**Weak.** The fan-task band result is real, and it is sturdier than the report says. The direction it backs has no evidence on the person, which the brief makes the primary metric, and its offline kill criterion cannot fail.

The negative findings are useful and I accept them:
- album co-purchase adds nothing over two-window popularity;
- the S7 corrections to 012's cut;
- the port012 harness fix.

## What I checked, and what held

- **Pre-registration integrity.** The prereg body before Addendum 1 hashes to `374de4fc`, the hash logged at 14:58. Its file times are consistent with the addenda being written before the runs they govern: prereg 16:41:37, bridge.py 16:41:55, log_bridge 16:49. The clock times inside notes.md do not match the file times (about an hour ahead, and not monotone). Cosmetic, but the timestamps in notes are not evidence of order.
- **Cutoff and self-exclusion.** `as_of` keeps edges with t < T only, and keeps a buyer list only for items the person had before T. Popularity is `X.sum(0)` on that graph. 20-item page items are dated at month end, which is conservative.
  - `rp3beta` and `rp3_two` use degree minus 1 on the case's own entities and zero the self-row.
  - EASE drops the evaluated rows.
  - Popularity includes the case's own row, but only on history entities, which `evaluate` masks.
  - No leak found.
- **Buckets.** Only the validation bucket is used; the locked bucket raises.
- **Person holdout.** Lists of items bought at or after the origin are removed. Strict admissibility (as-of shared count at least 9) is consistent with the crawl's selection.
- **Sampling.** Full ranking over the universe, no sampled negatives.
- **Fans.** R0 is the random hash sample; no cherry-picking.
- **Baselines.** Popularity gets 24 configs against 12 per family, and a stronger two-window form added before T2 and T3 were seen. That is fair to popularity.
- **New in my rerun (D): this round's frozen band config also holds on NEW.** The report shows only round 0's configs on NEW, where S5 died at T3. With this round's config, rp3(0.75, 0) minus pop2(w=30, g=2), R@100, strict:

  | cutoff | cases | rp3 minus pop2 | rp3 minus shuffled twin |
  |---|---|---|---|
  | T1 | 126 | +3.11 [1.73, 4.69] | +4.43 [3.04, 6.01] |
  | T2 | 103 | +3.96 [2.23, 5.83] | +3.87 [2.39, 5.58] |
  | T3 | 53 | +2.72 [0.49, 5.65] | +1.76 [-3.35, 5.95] |

  NEW was never used for selection, so this is the cleanest out-of-sample fan evidence in the folder. Report it. The twin at T3 includes zero.

## Fatal flaws

1. **Direction 1 has no evidence on the person, the brief's primary metric.** Origin-level, 9 pre-ship origins, strict, band R@100 for rp3(0.75, 0):

   | minus | difference |
   |---|---|
   | pop2 | +1.31 [-3.09, 6.04] |
   | pop w=730 | +0.65 [-2.35, 3.15] |
   | its own shuffled twin | +2.01 [-2.49, 6.76] |

   - The person-side difference is not shown even against the shuffled twin: co-purchase structure at band is undemonstrated for the one user the product serves.
   - Per-origin differences: +14.3, +6.2, 0, 0, -8.3, +2.6, -10.0, +4.3, +2.6. Three of nine origins tie, and one origin carries the mean.
   - With about 21 targets per origin, 9 origins cannot detect the fan task's 3-point effect, so the test is underpowered by design. The direction is a fan-task finding, not a recommendation for the person.

## Major issues

1. **The headline is not the pre-registered band test.**
   - S1 to S4 are album hypotheses. The only band hypothesis, S5, was killed: R@100 +2.06 [-0.22, 4.92] at T3 on NEW.
   - The band claim (rp3(0.75, 0) on R0 against pop2) was found in the unit grid at the 16:45 table and argued after. Its kill criterion exists only in the report.
   - My check D softens this, since the config replicates on NEW. It is still a post-hoc pick among 4 units, about 8 families and 3 metrics, and it should be labelled that way.
2. **The offline kill criterion cannot fail.** "Rerun on the next snapshot, R0, T1 to T3, frozen configs" re-measures the same purchases:
   - the same fans (83 of the 106 T3 cases are also T1 and T2 cases);
   - the same cutoffs;
   - the same targets.

   Only the graph gains bg-round0 pages. A kill that re-scores the same labels is not decisive. The cutoffs are not independent replications either, for the same reason.
3. **Transfer is overstated, and its interval is mis-specified.**
   - **The headline tau leaves out popularity.** tau 0.67 is over rp3 and EASE configs only. With the popularity families included, which is the decision that matters (walk or popularity), my point taus are:

     | configs | tau |
     |---|---|
     | rp3 + EASE + pop + pop2 | 0.50 |
     | pop + pop2 + rp3 | 0.53 |
     | pop + pop2 | 0.39 |
     | all 194 shared configs | 0.52 |

   - **The bootstrap interval does not contain its own point estimate.** In person_strict.md, 0.64 has the interval [0.27, 0.63] and 0.76 has [0.47, 0.76]. Resampling both sides adds noise that pulls tau down, so the "interval" is a biased distribution, not a confidence interval for tau.
   - **Near-identical configs inflate tau.** core2-rp3 and rp3 at the same alpha and beta score almost the same.
   - **A sign flip inside the band unit.**

     | | fan T1 | person |
     |---|---|---|
     | rrp3 R@100 minus pop2 | +3.11 [1.92, 4.40] | -5.52 [-11.65, -0.78] |

     The fan task can point the wrong way on the person.
4. **The mechanism in the answer to the objection does not survive a closeness split.**
   - In the fan task, ego popularity is personal to the person, not to the case fan. So the walk should gain most on fans least like the person, and least on fans most like them, the stratum that stands in for the person.
   - The S4 closeness strata go that way: highest-closeness tertile +3.02, +2.72, then +1.22 [-1.02, 4.08] at T3.
   - My closeness quartiles are mixed. The closest quartile (median s 20 to 21) is +4.01 [1.87, 7.04], +2.35 [-0.38, 5.24] and -1.24 [-4.05, 1.36] at T1, T2 and T3. The pooled case means fall from q2 to q4: +3.54, +3.13, +2.09. The person's s is their whole collection, far above any fan's (R0 maximum 50).
   - "The gain is where popularity is least personal" is a reason the fan-task margin may shrink for the person, not a reason it transfers.
5. **The unit does not match the product, and the claim sits at a list length the product will not show.**
   - S9 is killed: band signal does not reach albums.
   - At R@20, rp3 against tuned popularity fails at T3 (+1.16 [-0.36, 2.76]). rrp3 R@20 holds on fans but is +0.90 [-2.54, 5.00] on the person.
   - A 100-band list is not a surface. The online plan needs a new side-panel list, team-draft interleaving and an impression log, none of which exist. "200 credited sessions in 6 to 8 weeks" assumes a play-through rate from band links that has never been measured.
6. **"Retire 012" fails its own kill criterion's evidence requirement.**
   - The fan-task 012 comparison is T1, non-strict only. The kill criterion asks for T1 to T3, which were not run.
   - On the person, pop2 minus 012 R@100 is +3.75 [-0.26, 8.04], which includes zero.
   - The AUC gaps (+9.31 on the person, +22.9 on fans) are largely structural. The port scores only its 1,000-cut pool, so every target outside it ties at the middle of the unscored block. AUC there measures reach, not order.
   - The proposed replacement, pop2(w=30, g=0.5), was selected on the fan task at album, where transfer is not established (tau 0.46 [-0.31, 0.63]).
   - Plausible, cheap, and untested under the standard.
7. **S8 is a straw comparison.**
   - At album, ego pop2 minus gpop|acc is +4.72 [1.71, 8.40], exactly the same as ego pop2 minus ctl|random, because global popularity scores R@100 0.00.
   - "The ego graph beats Bandcamp-wide hits" says the crawl's universe is about the person. It does not say ego popularity is a good ranker: album R@100 is 4.72 against a 39.5 ceiling.
8. **The discography half is ceiling-only.**
   - "+11 to 13 ceiling points for about 240 calls" is an upper bound with release dates unknown.
   - Every discography album has in-sample degree 0, so the proposed ranking ("newest release, bands by pop2") is untested.
   - The kill criterion is correctly on recall. Nothing yet supports the direction.

## Minor

- **The fan task's case set depends on the future.** Pages are a fan's newest 100 items as of October 2026, so the T3 cases and the T3 graph are fans who bought little after T. Paired comparisons are unaffected; the population is skewed toward light buyers.
- **The band label is "new relative to the visible page".** A band a heavy buyer bought from before their page window counts as new. This affects both rankers.
- **Label results:** 76% of label targets are the band fallback. Correctly not claimed as a second unit.

## Tests demanded

1. **Person power, 0 calls.** Rerun band rp3(0.75, 0) against pop2 and against pop w=730 with the person's cart origins (`ek.cart_origins`), pre-ship, strict, origin-level interval; and against the shuffled twin.
   - Kill the band direction for the person if the interval against the better popularity includes zero there too.
2. **A replication that can fail, 0 calls.** The train-bucket fans with 100-item pages, never used for selection here, at T1 to T3, with the frozen configs against pop2 and the twin. Or new cutoffs whose target windows do not overlap T1 to T3. Not the same R0 fans on the next snapshot.
3. **Transfer on the decision, not within one family.**
   - Report tau with the popularity configs in the set, and a percentile interval checked to contain its point estimate, or drop the interval.
   - Report the person's sign of (family best minus pop2) for every family that holds on fans.
4. **012 at T2 and T3, strict.**
   - Report R@100 against pop2 (their own step 1).
   - Report AUC with the port's unscored block excluded, or with pop cut to the same 1,000, so the AUC compares order rather than reach.
5. **Closeness-matched fans.** The band margin on the top decile of s (pooled cutoffs, fan-clustered interval), as the nearest fan-task proxy for the person.

## What would change my mind

Any one of these would move direction 1 to promising:
- On cart origins (or another protocol with materially more person cases than 9 quarters), band rp3(0.75, 0) beats the better of pop and pop2 on R@100 with an origin-level interval above zero, and beats its shuffled twin.
- The train-bucket replication holds at all three cutoffs against pop2 and the twin.

If the person test comes back at zero with adequate power, the band result is a property of the fan task's mismatch between ego popularity and other fans' taste, and should be retired.
