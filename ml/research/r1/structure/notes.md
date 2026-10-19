# r1-structure notes

## Papers and why they matter here

- Cañamares and Castells, "Should I follow the crowd? A probabilistic analysis of the effectiveness of popularity in
  recommender systems" (SIGIR 2018, DOI 10.1145/3209978.3210014). Whether popularity is a good ranker depends on how
  discovery (what gets observed) relates to relevance; under missing-not-at-random observation, observed popularity can
  be near-optimal offline. Here the observation is the crawl: every admissible fan is a co-buyer of the person, so the
  in-sample count is popularity *within the person's taste neighbourhood*, already a one-hop co-purchase score.
- Ji, Sun, Zhang, Li, "A re-visit of the popularity baseline in recommender systems" (SIGIR 2020, arXiv 2005.13829).
  Popularity measured at the time of the interaction beats all-time MostPop by 70%+ on MovieLens. Round 0's
  "short-window popularity wins R@20" is this effect; any co-purchase win must beat the time-aware version.
- Steck, "Item popularity and recommendation accuracy" (RecSys 2011, DOI 10.1145/2043932.2043957). Accuracy measured
  on popular items flatters popularity; a measure tuned toward the tail tells a different story. Motivates the
  target-degree breakdown (diagnostic only: stratifying on the target is not a product the ranker can choose).
- Dacrema, Cremonesi, Jannach (RecSys 2019) and Rendle et al. "On the difficulty of evaluating baselines" (2019):
  equal tuning budgets. Every new family here gets 12 configs, as popularity does.
- Christoffel et al. 2015 / Paudel et al. 2017 (RP3beta), Steck 2019 (EASE): the round 0 baselines.
- TIFU-KNN (Hu et al., SIGIR 2020): time-decayed neighbourhoods for repeat baskets; the rrp3/wrp3 families are the
  graph version (neighbours' recent purchases).

## Log
- 14:50 explore.py: pinned snapshot has 2,442 100-item pages (round0 1,000, r0-replay 700, bg-round0 742 new);
  min_shared 9. Album val cases T1 327 (R0 174, as round 0), T2 273, T3 184. Median s of cases 19; only 19 of 327 have
  s < 3, so "close vs rest" in the fan task is mostly close. 54% of album targets at T1 are not in the universe, 13%
  degree 1, 33% degree 2+.
- 14:58 prereg.md written (sha256 374de4fc...). run.py with the attack families; rp3_two self-check passes
  (equals rp3beta at beta 0, fan and person).
- 15:05 bin/py does not pass the host environment: `T=... STRICT=1 bin/py` ran non-strict at T1 (killed after 1 min,
  nothing read). run.py now takes KEY=VAL arguments. Round 0's run.py has the same pattern; its chain scripts must have
  passed them some other way (not checked). Memory: five other agents' containers share the 7.75 GB VM, so run.py keeps
  one RP3 score matrix at a time and chain.sh runs one container at a time.
- 15:20 First look, strict T1 album (peek.py, point estimates only, not yet paired): blend (pop + RP3) leads every
  metric on R0: R@20 1.35 vs pop 0.95, R@100 3.64 vs 2.71, AUC 78.3 vs pop 76.3 (ctl own 76.9). rrp3 (co-buyers'
  last 60-120 days) second on recall. Core cuts change nothing at k=2..5 for recall (pop's and RP3's top 100 are in
  the 5-core already) and cost AUC. Ceiling 43.1 (R0), 45.6 (FULL). Waiting for T2 and T3 before believing anything.
- 15:50 S7 (port_verify.md, all 327 album val fans, non-strict T1). Pool before the cut 37.5% of targets, after the
  1,000 cut 3.8% (per-case 4.1 [3.4, 4.7]); nbGenre 75% of the prior's variance. Reproduced. But two corrections:
  (1) 28% of the port's 1,000 cut is the person's own albums, which evalkit then drops (G.excluded): a harness artefact.
  Dropping them before the cut: 4.9%. (2) "4% against RP3's 26%" compares a 1,000 cut with RP3's unbounded reach.
  At an equal 1,000 cut the walk alone keeps 7.3% (pooled; RP3(0.5,0) top-1,000 per-case 10.3% on strict T1). So the
  shipped prior sum costs about a third of the walk's reach at 1,000, not five sixths. Leaving nbGenre out alone does
  not recover reach (3.8%): the loss is the unweighted sum of eight priors, of which genre is the loudest.
  **lib/port012.py fixed**: fan cases now drop G.excluded from the pool before the cut. port_check.py still passes.
  Round 0's 012 rows used the unfixed port (biased against it); r1's n_T1 grid uses the fix.
- 15:40 T2 album peek (hindsight-best, so not evidence): rp3 0.39 R@20 vs pop 1.01; rrp3 below pop; blend 1.24.
  Album co-purchase alone looks dead at T2 again; the blend is the only candidate.
- 16:45 tables.md (strict, R0 primary). Album and track: nothing beats metric-tuned popularity on recall at all three
  cutoffs (album blend R@20 +0.40, +0.80, then +0.28 [-0.10, 0.67] at T3; R@100 only T1). Track blend AUC holds
  (+2.77, +2.36, +2.78). **Band revives**: RP3(0.75, 0) R@100 +3.80 [2.63, 5.06], +2.76 [1.49, 4.05], +2.78 [1.09,
  4.52]; EASE and blend R@100 hold too; round 0's frozen band config on NEW fans: R@100 +3.41, +4.58, +2.06 [-0.22,
  4.92]. Round 0 had band dying at T3 (-0.70) on the 1,000-page snapshot; with 2,442 pages it holds. S4 for band: the
  most niche tertile gains most and holds at all three cutoffs (+4.97, +3.53, +2.93). Album S4: nothing anywhere.
  Target-degree diagnostic: every hit at every unit is a target of in-sample degree 10+ (album: 0 hits for pop below
  degree 10). The walk's band win is a better ordering of the head, not tail discovery.
  Core cuts: no help at album/track, cost AUC; at band/label they keep R@100 and lose AUC at k 3+.
  Still to come: pop2 and the shuffled twins (addendum 1), the person.
- 17:05 S0 (s0.py, non-strict T1, R0 174 album cases, as round 0): pop w=60 R@100 2.69 [1.90, 3.62] (r0 2.80), rp3
  R@20 1.05 (0.92), pop w=120 R@20 0.91 (0.91), ctl own AUC 77.53 (77.53). Reproduces; the album ceiling is 44.9 now
  (round 0's bar: 38), the extra pages put more targets in the universe. The fixed 012 port: reach 5.0%, R@100 at most
  1.03 (l2 = 1, nearest the prior), AUC 54.5; tuned popularity is 2.6x its R@100. At equal 1,000 cuts RP3 keeps 9.0%
  of targets (per case), the port 5.0.
- 17:30 Addendum 1 controls (album, band). Album: against the stronger popularity (two-window pop2) nothing holds; the
  blend's T1 recall win was two-window popularity (blend R@20 +0.16 [-0.03, 0.41], +0.15, +0.18 [-0.05, 0.44]). The
  structure is real (RP3 beats its shuffled twin at all cutoffs, R@20 and R@100) but popularity already carries it.
  Band: RP3(0.75, 0) R@100 against the stronger popularity +3.39 [2.20, 4.68], +2.91 [1.78, 4.15], +2.20 [0.45, 4.02]
  and against its shuffled twin +5.41, +4.25, +4.58 (all above zero). blend R@100 and core2-rp3 R@100 hold too.
  rrp3 (co-buyers' last 120 days) holds R@20: +0.96 [0.54, 1.44], +1.42 [0.59, 2.44], +0.99 [0.34, 1.75], and beats
  its twin. So the signal is at band, not album.
- 18:00 Person, strict, pre-ship (person_strict.md). Album: every co-purchase family at or below the stronger
  popularity (rp3 R@20 -1.35 [-3.26, -0.15] origin-level). Band: RP3(0.75, 0) R@100 17.08 vs pop2 15.77, +1.31
  [-3.09, 6.04]; wrp3 +3.68 [-0.83, 8.09]; nothing excludes zero (9 origins). Transfer at band, rp3+EASE configs:
  R@100 tau 0.67 [0.25, 0.74], AUC 0.73 [0.32, 0.86]; album 0.46 [-0.31, 0.63]; track 0.35 [-0.47, 0.66].
  S8: ego popularity against Bandcamp's global count (gpop|acc, leaky in its favour) R@100 album +4.72 [1.71, 8.40],
  track +2.07 [0.67, 3.78], band +13.86 [6.38, 21.84]; gpop|acc R@100 is 0.00 at album and track (its top 100 are
  Bandcamp-wide hits the person never buys) but its AUC is the best at album (78.0 vs 74.8). The ego selection is what
  puts the person's purchases in the head; global popularity orders the whole universe about as well.
- 18:20 S9 bridge (prereg addendum 2): killed. Band RP3 carried to albums: R@100 -0.49, +0.42, -0.82 vs pop2; beats
  its shuffled twin only at T1. Person album AUC +3.75 [0.01, 7.66] (not decisive). The band signal does not survive
  the trip to albums, as round 0's H6/H7 found on the old snapshot.
- 18:35 s_close.md (non-strict T1 album, FULL): s >= 3, 308 fans, rp3 - pop R@100 -0.14 [-0.69, 0.32]; s < 3, 19 fans,
  -0.39 [-1.44, 0.28], ceiling 17.6. Nothing either side.
- 18:45 band_cover.md (crawl sizing). Pre-ship, the top 300 bands (by pop2, rp3 or simply owned bands; all three within
  a point of each other) cover 21-25% of the person's album targets' bands; their discographies would add up to 11-13
  points to the album ceiling (39.5), at about 240 band_details calls (5 points per 100 calls, against pages' 1.3).
  Upper bound: a target released after the origin is not in an as-of discography; release_date settles it. Owned
  discographies are already enqueued by synthesis-r0, so next round can measure the `own` row exactly.
- 19:00 mech.md: fans' co-buyers are 40% of graph fans, the walk covers 56% of entities, Spearman(rp3, pop) 0.49, and
  RP3 and pop w=60 share only 4% of their top 100 at T1: different lists, equal (low) recall. For the person every
  graph fan is a co-buyer (share 1.00 at every origin, by construction of the crawl), so the person's walk is
  popularity reweighted by overlap (Spearman 0.52-0.76).
- 19:10 port_person.md: the shipped 012 (l2 0.01, 120 steps, lib fix in) on the person's 9 album origins, strict:
  R@100 0.97, AUC 66.0. pop2 minus 012: R@100 +3.75 [-0.26, 8.04], AUC +9.31 [1.61, 16.14] (origin-level). Fan task
  (non-strict T1, R0): pop w=60 minus 012 R@100 +2.09 [1.30, 2.97], AUC +22.9. The shipped album ranker is below
  plain popularity. Only T1 run for the port.
- 19:50 Full tables with every control (tables.md, levels.md). Track: the blend's AUC win dies against pop2; nothing
  at track. Label: rrp3 and blend R@100 hold at T1-T3 against the stronger popularity, but 76% of label targets are the
  band fallback, so that is the band result again. Band levels (R0 strict): RP3 R@100 12.82 / 10.59 / 11.43 against
  pop2 9.44 / 7.68 / 9.23; R@100 / ceiling 0.16 against 0.12. Album: 0.06 of the ceiling for every ranker.
- 20:05 Non-strict person (person_nonstrict.md; the band part re-run after an OOM): band RP3 R@100 18.10 vs pop2
  15.43, +2.67 [-1.54, 7.23]; album the same as strict (pop2 4.72; ego vs global +4.72 [1.71, 8.40]).
- report.md could not be written (the harness blocks report files from subagents); the report is the structured
  output returned to the orchestrator.

## Review 1 (after critique-1.md), system clock EDT

- 17:50 prereg addendum 3 (P1 to P5) before any run. Discography test not run: it needs the owned band_details the
  running crawl is still collecting (1 in the pinned snapshot, 1,648 in the newest live snapshot), and this round's
  snapshot is pinned. r2.py + chain4.sh.
- 17:57 addendum 4 after seeing P1's log (15 carts since 2024 with a new band, the same 193 targets as the quarters, so
  little extra power): carts since 2021 added as secondary.
- 18:00 review1.md read. P1 (2024 carts, strict, band): rp3 minus pop2 R@100 +0.82 [-1.36, 3.33], minus pop w=730
  +0.94 [0.00, 1.97], minus twin +3.03 [0.00, 7.62]: **band killed for the person** by addendum 3. 2021 carts (52, 579
  targets): -0.64 [-2.07, 0.71], -0.67 [-1.96, 0.60], twin +1.07 [-0.17, 2.58]: the fan-sized +3 is excluded.
  P2: the fan-task win replicates on train fans (R0-train +3.22, +2.70, +3.26, all above zero, twin too) and at T4
  (labels outside T1-T3) +1.81 [0.39, 3.35]. P5: the closest decile (median s 41) +2.92 [1.97, 4.00], no shrinkage,
  so the critic's closeness mechanism is not it. P3: pop2 minus 012 R@100 +2.20, +1.34, +1.88 at T1-T3, all above
  zero; AUC with pop2 cut to 1,000 +3.3, +3.4, +5.4; within the port's own pool +18.6, +14.3, +7.3 [-3.0, 17.7].
  P4: band tau with popularity in the set 0.47 to 0.53; the person's sign is negative for blend, rrp3 and EASE.
- 18:01 addendum 5 (S10, co-buyer popularity) before running it.
- 18:08 S10: fan-centred popularity (cbpop k=3, two-window) takes two thirds of the band win: rp3 minus cbpop on
  R0-train +1.04 [0.06, 2.02], +0.63 [-0.36, 1.57], +1.38 [-0.49, 3.55]; cbpop minus pop2 +2.17, +2.07, +1.87. On the
  person cbpop equals pop2 exactly (every strict graph fan is a co-buyer). So the fan task's `pop` is the person's
  neighbourhood popularity, not the case fan's, and that gap is most of what the walk wins there.
- 18:08 P3 on the person's album carts (16 carts, 326 targets): pop2 minus 012 R@100 +4.70 [1.91, 7.42], R@20 +2.30
  [0.88, 3.95], AUC +10.48 [3.89, 16.60]. Retire-012 survives on fans (three cutoffs) and the person.
- tau_cb.py: tau with cbpop in the set does not improve (0.42 carts 2024); the gain is in the decision's sign, not tau.
