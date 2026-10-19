# Critique 1 of r1-loop (the loop and online evidence)

Reviewer: r1-loop-critic1, 2026-10-17. Snapshot crawl-20261017T184704, export 2026-10-17.
My reruns are `critic1_check.py` (listen log, dwell against purchase, fan sources) and `critic1_seq.py` (the pre-registered sequential plan simulated as written), plus a rerun of `e1b.py`.

**Verdict: promising (direction 1), weak (direction 2).** Choosing team-draft interleaving as the instrument is right, and it costs 0 calls. As written, though, the plan has a false-positive rate of about twice its nominal level. Its A/A phase cannot measure what it says it measures. One of its arms is not the one round 0 tuned. Its stated premise about the incumbent is factually wrong. Direction 2's central bound (ranker exposure of 0 to 11 albums) is wrong, and its headline ("stop treating drift as a blocker") goes past what its own pre-registered kill rule allows.

## Leakage and protocol check

- **Pre-registration order.** prereg.md has mtime 14:59:45. The first analysis (e1.py, 15:00:14) came after it. H1, the E2 decision rule, H-D1 and H-D2 were pre-registered.
- **Direction 1's kill criteria were not in the pre-registration.** These are the A/A band, "6 qualifying days in 4 weeks" and the metric switch at 12 days. prereg.md section O called the online design "analysis, not a hypothesis" and named mSPRT. The O'Brien-Fleming plan was chosen after the power simulations. No outcome data exists yet, so this is not leakage. The plan still has to be frozen in prereg.md before the dev build ships.
- **Cutoff and holdout.** E2 uses `evalkit.as_of` and `person_cases`, which apply the global cutoff, admissibility from lists dated before T, and a strict sensitivity. The fan-task ceilings use validation fans. The person is never trained on. The OPE ranks are as of SHIP with owned items masked. I found no leakage.
- **Not applicable here.** No ranker accuracy is claimed, so the requirement for a paired interval against the best baseline does not arise. No sampled negatives and no cherry-picked fans. Reach ceilings are reported.

## Fatal flaws

None that cannot be fixed before launch. Major issues 1 to 3, though, each invalidate the plan as written.

## Major issues

1. **The stopping rule inflates type I error to 10 to 13%.** The plan applies z-scale O'Brien-Fleming boundaries (4.05, 2.86, 2.34, 2.02) to a day-cluster t-statistic with 5, 11, 17 and 23 degrees of freedom. I simulated the plan as written with the author's own day-size model (`critic1_seq.py`, 4,000 reps). The error rate under the null is:
   - 0.104 at full recs share, ICC 0;
   - 0.131 at full share, ICC 0.02;
   - 0.108 to 0.124 at a quarter share.

   Even a single-look test at 6 days rejects 7.9% of the time under the null at a quarter share, because 6 clusters of very unequal size (11 to 238 plays) are too few for a t approximation. The fix is t-quantile or permutation boundaries: randomisation inference on the team coin flips, which is exact here.
2. **The A/A phase cannot measure the ICC.** With identical rankers, team-draft assigns every item to a team by a coin flip. Each day's credit share is therefore Binomial(n, 0.5), with no day effect by construction. An A/A phase only checks the implementation. The rule "above 0.05 the maximum rises to 32 days" can never fire.

   The A/A kill band of 0.45 to 0.55 is also not scaled to the number of plays. Under a correct implementation it kills the trial by chance:

   | Recs share of plays | Chance the A/A kills a correct implementation |
   | --- | --- |
   | Full | 3.3% |
   | Half | 10.7% |
   | Quarter | 18.9% |

   The band should be about ±2 standard errors of the realised count.
3. **Arm B as it would ship is not the pop60 that round 0 tuned.** Round 0's pop w=60 (`baselines.popularity`) counts edges dated to the day: page `purchased` dates and buyer-list `mod_date`. The extension would compute pop60 "from page months". Its pages carry months only, and its buyer lists are undated. A 60-day window on month buckets is a different, coarser ranker that has never been evaluated offline. Before spending 6 to 24 qualifying days, run the month-granular pop60 through `evalkit` on the person's holdout. That takes minutes.
4. **The stated cost premise is wrong.** The report says "round 0 measured B as tying A offline". Round 0 measured popularity tying tuned **RP3**, not 012.1. Its 012 port (40 fans, flagged) reached 4% of targets against RP3's 26%. Either the incumbent is far weaker, in which case a short test or simply replacing it is cheaper, or the port is wrong. In neither case is "near-zero product cost because B ties A" established. If one online test is all the person will tolerate, the decision-relevant pair is RP3 against pop60, the two best offline candidates.
5. **The power rests on one bursty, launch-week sample.**
   - Plays per day were 61, 238, 43, 144 and 11. The 238 is the cart day.
   - "99 a day" and "446 a week" come from a week containing a release and a cart. BRIEF states about 65 plays a week; this disagreement is not reconciled.
   - The recs share of plays is unknown: 7 of 497 rows carry an origin, 6 of them albums@012.1. Yet the headline "6 days" assumes full share.
   - The ICC of 0.010 comes from a one-way ANOVA on 5 days. Its uncertainty spans the whole 0 to 0.05 grid.
   - The effect size, 60/40, has no anchor. Offline, the candidates tie, which points to p near 0.5 to 0.55. At that effect size even the author's own table gives 16 to more than 48 days.
6. **Direction 2's bound on ranker exposure is wrong.** The bound "between 0 and 11 albums had the ranker's exposure" treats a feed route as excluding the recs list. It does not: an album a followed fan bought could still have been played from the recs list. Rerunning e1b gives 25 of the 33 exposed albums in the SHIP universe (18 with a feed route, 7 without), so the bound is 0 to 25. Also, "played in Bandpass" includes the player on the feed and the wishlist surfaces. A pre-purchase preview of an already chosen item counts as "exposed", so "89% exposure-conditioned" is a statement about the player, not the ranker.
7. **E1's timing is left-truncated.** The listen log starts 24.3 h before the 10-08 cart, and 16 of 37 first plays fall in the 12 to 25 h bin, against that boundary. The median of 4.3 h is an artefact of the window. The 4 "unexposed" albums may simply have been played before the log began.
8. **D2's pre-registered kill rule did not fire, yet the report concludes it did.**
   - The rule required d_share < 5% for **every** policy, with every d_pop interval including 0.
   - Recency reached a 23% share with d_pop up to +0.09, and pages-first reached 28%.
   - Under shipped, the non-pre-registered injection at 100 calls reaches 7.9%.
   - Honest wording: "under the shipped policy, at the cap, the play channel is closed by construction". In D2 the shipped rows are mechanically a budget effect. d_logpop and d_ceiling are identical for pop60, rp3 and random, so the replay restates the code reading in pass.ts lines 132 to 147 rather than adding evidence.
9. **The answer to the strongest objection does not hold.** "Phase 0 plus 12 days yield 50 to 80 purchase-linked plays" assumes the 7% purchase-per-play rate continues.
   - All 43 post-ship purchases were one cart.
   - The 198 plays on later days (10-10, 10-14, 10-15) had 0 purchases.
   - The person makes about 11 carts since 2025, roughly 0.6 to 1 a month.
   - The 18 days may contain zero carts.
   - The dwell-to-purchase null rests on one session: 198 plays, 179 albums, 12 bought. My rerun is flat at every dwell threshold: 7.1 against 8.8% at 10 s, 7.6 against 7.5% at 60 s, 6.9 against 8.1% at 120 s.
   - The credit metric has no measured link to "music they keep", and the plan cannot obtain one inside its horizon.

## Minor

- **Filters applied after the interleave break team-draft's fairness.** If one ranker's items are hidden more often (for example already heard), the visible top positions skew toward the other team. Filter each ranker's list, then interleave.
- **Credit per play double counts albums.** Several tracks played from one album credit the same team. Credit per album per day instead. The effect is small here: 198 plays covered 179 albums.
- **The metric switch is a forking path.** Switching the primary metric at 12 days to one needing 4 times the horizon should be a separate pre-registered trial, not a branch.
- **bg_round0's order bug is real and the most immediately useful finding.** I verified that `newest[fid] = max(..., t.get("mod_date"))` compares "21 May 2026 ..." strings. Mention it in the synthesis.
- **"0 exploration fans" is weak evidence the channel is shut.** The source "explore" shipped 2026-10-14, and the export's sources are buyers 5,000 and opened 1. The zero may just mean no pass has run since. The code argument holds independently: at the cap, exploration is only interleaved between surviving units, at pass.ts line 147.

## What would change my mind

- I would rate direction 1 strong if four things hold:
  - the boundaries are fixed (t-quantile or randomisation inference) and the plan's type I error is re-simulated to at most 5%;
  - the month-granular pop60 is evaluated offline on the person's holdout and its reach and recall are within the interval of round 0's pop60;
  - the A/A band is scaled to the realised count;
  - the arms are RP3 against pop60, or 012.1 is shown offline not to be dominated.
- Direction 2 would hold if two things are shown:
  - the share of exposed purchases played from a recs origin, once origins are logged, exceeds the 0-to-25 bound's lower half;
  - a first cart after logging is labelled exposed or organic by origin.
