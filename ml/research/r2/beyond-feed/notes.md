# r2-beyond-feed: notes

All clock times UTC. Pin: `crawl-20261017T222218.db`.

## 2026-10-17, start

Read: BRIEF.md, r1/SYNTHESIS.md, lib/evalkit.py, lib/baselines.py, r1/supply (rev.py, rev_an.py, supply.py, follows.py,
prereg amendment 3, rev_c22.txt, critique-2.md, critic2/pool.py, fol.py, rdate.py), r1/content/h5c.py,
r1/structure/band_cover.md, r1/synthesis/make_plan.py part 5 and design-r1.csv, r0/synthesis/design-r0.csv.

Queue at start: synthesis-r1 has 2,370 of 2,774 jobs queued; its 1,000 band_details are all still queued (they are last
in its id order). The person-follows-rest job (pages: 40) is done, after the pin. So the first test runs on the pin and
the second waits for an exploration snapshot. The user asked to launch what does not depend on the collection: Test A
and both registrations do not.

### Papers and why they matter here

- Sharma, Hofman, Watts, "Estimating the causal impact of recommendation systems from observational data" (EC 2015,
  arXiv 1510.05569). At least 75% of recommendation click-throughs on Amazon would have happened without the
  recommender. The framing for this direction: Bandpass's value is the purchases it causes, not the purchases it
  predicts. A list that predicts what Bandcamp's own feed already pushes scores offline recall and causes nothing.
- Sato et al., "Uplift-based evaluation and optimization of recommenders" (RecSys 2019) and "Unbiased learning for the
  causal effect of recommendation" (RecSys 2020, arXiv 2008.04563). Rank by causal effect (uplift), not by purchase
  probability; the uplift of an item already recommended by another channel is near zero. Their estimators need
  propensities of the other channel; we have none for Bandcamp's feed, so the offline proxy here is a stratification:
  credit only targets the other channel did not plausibly deliver (release older than its push window, or a band not
  followed).
- Kaminskas and Bridge, "Diversity, serendipity, novelty and coverage" (ACM TiiS 2016): novelty relative to what the
  user already knows; here "known" is the feed's push, which we can define by rule.

### What the feed and emails deliver (the rule this direction uses)

Bandcamp's feed shows (a) new releases of followed bands and labels, (b) purchases of followed fans; the emails send (a).
None of it is logged by the extension. `seen:` is not an impression log: it is the story keys the person has heard or
marked seen (src/feed/seenStore.ts). So "feed-delivered" is defined by rule offline: release dated 14 days or less
before the cart and its band or label followed before T, or bought by a followed fan within the 14 days before T.
Online, it needs a new log: every feed story key the content script renders, with the first time it rendered.

### A design flaw found before running anything

synthesis-r1's band sample (make_plan.py part 5) takes bands on graph pages that the person **neither owns nor follows
today**. Every historical cart's new-band targets are from bands the person owns today, so on past carts that sample
can hold no target by construction (only via a label listing a release under another band id). The test as briefed
("score it on availability-proven targets") would find about zero hits by design, not by evidence. Fix, registered in
prereg B: the universe at T is the union of three strata with known inclusion: the owned-today census (synthesis-r0
band-owned and label-owned, pi = 1), band-top300 (pi = 1), band-uniform (pi = 700/23,292 = 0.030). Bands owned today
are part of the world at T; including them at pi = 1 is stratification, not a leak, because the ranking never looks at
which stratum a band came from. What is missing: never-owned bands with one page fan today (they could only rank deep,
since the list orders by band popularity) and bands followed after T but never owned.

## 2026-10-17 22:50, Test A ran (age.py, an_A.py; A_idx.txt, A_seed0.txt)

Rerun of supply's frozen rankers on the round-2 pin, discographies and follows from the pin (1,370 discographies,
1,000 follows, oldest 2019-12-31). 38 pre-ship carts 2022+, 699 availability-proven album targets: 617 old, 68 young,
14 unknown age. All-target numbers are close to r1's on the older pin: E1 availability-proven feed-mix 34 vs pop|w=60
27 hits (r1: 31 vs 23); E1b's best baseline is again pop|w=120.

Result: K1 fires, with a structural mechanism.
- On Old targets, feed-mix, feedF-mix and rec-mix have the **same 41 hits**, and every one is a pop hit. The list half
  of each mix has **zero** hits on releases older than 14 days in the top 100. The mix only pushes pop's ranks 51-100
  out: discordant 0:14, micro -2.27 [-3.39, -1.23] against pop|w=60 (seed0: -1.94 [-2.85, -0.95], 0:12).
- On Young targets the lists win by +28 to +40 points micro (27:0). That is the whole offline edge.
- depth.py: the 50th entry of a newest-first list over owned (rec) or owned+followed (feedF) discographies is a median
  6.9 / 7.9 days old at the cart (90th pct 13.2 / 14.2). A newest-first list of these bands **is** the last week of
  releases: the feed's window by construction. No ordering of that universe by date can reach old releases in 50 slots.
- A4: of feedF-mix's 22 list-side hits (pop misses), 0 are not feed-delivered; feed-mix 0 of 27; rec-mix 3 of 20 (15%,
  young releases of owned bands not followed). Predicted seen-state credit share of the feed arms' list side: about 0.
- Not feed-delivered targets (585): every mix loses to pop|w=60 (feed-mix -2.05 [-3.04, -1.08]; rec-mix -1.54
  [-2.62, -0.34]); pop|w=120 is better still on them (57 vs 48 hits).

## 22:58, before Test B's data land: one design completion in nf.py

synthesis-r1 also excluded bands on the (truncated) follow list. Those followed-today, never-owned bands that r1-supply
probed (followed before SHIP) have band_details in the pin; nf.py adds them to the census stratum at pi = 1. Still
missing: bands followed after SHIP and never owned (no answer). They are absent competitors in NF lists at pre-ship
carts, a small upward bias for NF.

Post hoc, descriptive (not a test): the ranking of the 8 Test A rankers by micro hits@100 on all availability-proven
targets and on not-feed-delivered ones has Kendall tau 0.47 (pooled 2022+; same on E1). The winner flips: feed-mix
(72) on all targets, pop|w=120 (57) on not-feed-delivered ones. Which targets count decides which list ships.

## 23:10, B4 (follow-filter rerun) and the stalled collection

- Exploration snapshot `crawl-20261017T230857.db` (taken 23:08 UTC for the completed follow list only). The person's
  follow list is now complete: 11 pages, the last with `more_available: 0`, 1,061 follows, oldest 2017-03-06 (the pin
  had 1,000 from 2019-12-31).
- age.py rerun with that list (rows_B4.parquet, B4_idx.txt). Prediction held: feed-mix moves toward rec-mix. Pooled
  2022+ all targets: feed-mix 72 -> 68 hits, feedF-mix 67 -> 63; feed-mix - rec-mix +1.14 [+0.17, +2.20] -> +0.57
  [-0.17, +1.41]; feed-mix - pop|w=60 +1.86 -> +1.29 [-0.45, +3.44]. On Old targets nothing changes: 41 vs 55, 0:14.
  A4 with the complete list: feedF-mix 0 of 19 list-side hits not feed-delivered, feed-mix 0 of 23.
- synthesis-r1's 1,000 band_details are all still queued. Since about 22:55 the fetcher runs at 2 to 4 calls a
  minute with network errors, and at 23:10 the rate controller paused until about 23:40 and halved the speed (interval
  2 s, ceiling 1.25 s). With 1,376 synthesis-r1 jobs ahead and band_details last, Test B's data are at least an hour
  away, more if the trouble recurs. As the person asked, nothing waits on the collection: Test B is registered, its code
  (nf.py, an_B.py) is written and its pipeline was smoke-tested on the pin (the pin has no S1/S2 answers, so that run is
  not evidence; its rows were deleted without analysis; only its log lines, eligible-owner counts, were seen).
- My own crawl calls: 0 of 300.

## 2026-10-17 23:28, picking up after critique-1 (verdict weak)

Read critique-1.md, BRIEF.md (the 2026-10-18 steer: the fan holdout is primary, the person diagnostic), my code, and
the r2 neighbours: pop-ship/fans.py (fan-task harness), attack-pop/world.py (release dates: 61,187 keys) and run.py
(rp3 a=0.5 b=0, EASE l=3000, 012 port settings; attack-pop already stratifies the person by exposure).

On the prereg timing: the critic is right that nothing external fixes when the original prereg text was written; the
posted hash covers the file with Addendum 1, and the dashboard keeps only the last message. I cannot repair that after
the fact. Test A is therefore reported as a re-measurement, not a confirmation. From here on: each addendum is hashed
into an append-only `prereg.sha256.log` and copied to a `*.frozen.md` file before its code exists, and the hash goes in
the dashboard message. Still self-attested; the lead committing the folder is the only external clock.

- 23:32 exploration snapshot crawl-20261017T233053 (holdout: 528 done + 76 already in the pin = 604 of 2,000 fans with
  pages; synthesis-r1's band_details still queued, 1,376 jobs ahead of them, so Test B still waits).
- 23:35 Addendum 2 registered (C1 person window sensitivity and baselines, C2 fan-holdout age split, O' dropped, E3'
  arms bcnew-mix and bcaff-mix, Test B frame). sha256 cd5244d7...cbd52, in prereg.sha256.log and on the dashboard.
- 23:37 age2.py (C1) and fan.py (C2) started. Val-bucket fans with pages: uniform 118, R0 215, ooe 96.

## 2026-10-18 ~01:20, C1 done (age2.py -> C1parts/, an_C.py C1 -> C1.txt)

Ran slowly: the shared Docker VM (7.75 GB, 10 to 13 containers from other agents) OOM-killed age2.py three times and the
first fan.py twice. Fixes: per-cart parts (resumable), one as-of graph at a time (person_cases built all 38 at once),
and for the largest cart (2026-09-05, 6,416 fans, 145,693 entities) an EASE subclass that sums diag(P) in row chunks
(same math as lib's, which keeps a second dense copy of V). pop60 ranks match rows_A exactly on all 691 shared rows.
Counts reproduce critique-1 exactly (585 not-delivered; 48 / 57 / 36; 376 of 617 Old in discographies, 102 cold).

- K4 fires: pop120 - pop60 on not-feed-delivered targets +1.54 [-0.43, +3.28] at 14/14, +2.13 [+0.00, +3.97] at
  30/30, +1.82 [+0.00, +3.57] at 60/60; against rp3 and EASE at 60/60 the intervals include zero. The positive half is
  withdrawn. What stands on the person: pop60/pop120 beat frozen rp3, EASE and 012 on Old targets (pop120 - rp3 +4.86
  [+2.13, +7.62]; - EASE +5.51 [+2.76, +8.16]; 012 has 5 Old hits of 617).
- bcnew-mix (critic's construction) ties pop60 at 14/14 and loses at 30/30 and 60/60 by exactly feed-mix's margin: its
  list-side hits are all 14 to 23 days old, so they move into "delivered" as the window widens. The lists' hits sit
  just past whatever window the rule picks, as the critic said.
- Uplift band: feed-mix - pop60 crosses zero at c = 0.5 (-2.05 at c 0, +0.08 at 0.5, +1.86 at 1). The "drop the feed
  lists" consequence holds only if a feed-delivered purchase is less than half as causable by Bandpass as any other.
  Nothing measures c. pop120 - pop60 is +1.4 to +1.5 at every c.

## 2026-10-18 02:41 to 03:05, the collection landed; Test B ran (nf.py, an_B.py -> B_idx.txt)

- 02:41: holdout 1,924 of 1,924 jobs done (2,000 fans with the 76 already fetched); synthesis-r1's 1,000 band_details
  done. Snapshot crawl-20261018T024118. Addendum 4 (02:43, before reading any C2 row): C2's primary becomes the full
  holdout; the partial C2 run (6 of 12 cutoffs on 233053) was stopped unread and moved to C2partial/, not reported.
- nf.py patched before running: one as-of graph at a time (memory), and each NF row carries its owner's stratum
  (critic's demand). Its "design bands without an answer 1000" log line is a dtype bug in that diagnostic only
  (design-r1.csv ids are strings); 297 S1 and 700 S2 owners did get their pi.
- **K3 fires.** Pooled Old targets: NF-rr-mix - pop60 -1.94 [-3.11, -0.90] (43 vs 55, 2:14); NF-lex-mix -2.27
  [-3.20, -1.35]. Not feed-delivered: -1.88 [-2.88, -0.91]. Both periods negative. NF-rr-mix - feed-mix@full +0.32
  [+0.00, +0.79] on Old.
- The NF lists' Old list-side hits: 2 (rr) and 1 (lex), **all from S0**, the owned-today census.
- B3 ceiling: 39.2% of Old targets are in NF_T, 10.9% in NF_T and not in G. But **0 of 617 Old targets** are in the
  discography of an S1 or S2 owner (not owned or followed at T): the whole ceiling is the S0/S3 census, the stratum
  chosen on the outcome (critique-1, major 5). On the frame not selected on the outcome the observed reach is 0 (HT
  estimate 0; with pi 0.03 for S2 that is a weak bound, not a precise zero).
- lean EASE (fan.py) checked against lib on the pin at 2024-06-01 (5,837 x 36,606, dual): max abs diff 9e-8, top-100 identical.

## 2026-10-18 03:15 to 04:15, C2 on the full holdout (fan.py -> C2parts/, rows_C2.parquet; an_C.py C2 -> C2.txt)

- The first C2 launch on 024118 would not fit: 13,536 graph fans, and lib's EASE keeps V = Xc'Q dense (core x fans).
  fan.py's EASE now never forms V (x V = (Xc x')' Q; diag(P) in 2,048-row chunks), eigh in float32. Checked equal to
  lib (above). 12 cutoffs, 63 minutes.
- Val-bucket fans with pages: uniform 389 (292 with a case), R0 215 (195), ooe 96 (65). Uniform: 1,367 cases, 10,329
  targets; release-dated 36% (3,153 Old, 610 Young). Old-by-first-sale 6,538.
- Uniform, Old targets (K5, K6, K7):
  - own-new-mix - pop60 **+1.81 [+0.65, +3.06]** (254 vs 197, 129:72). K5: point >= 0, so "drop the feed lists" is
    withdrawn as a general claim. The person's negative is the exposure confound the steer warned about, or the
    person's list construction (full discographies, newest first) rather than G entities of owned bands.
  - K6 not established: Young own-new-mix - pop60 +1.15 [-0.34, +2.77] (23 vs 16 of 610).
  - K7 wins against pop: ownold-mix - pop60 +1.33 [+0.18, +2.58]. My prediction (no win) was wrong.
  - Against the best baseline it is a tie (post hoc, the evidence standard's item 4): own-new-mix - rp3 +0.41 [-0.92,
    +1.77] Old, -0.42 [-0.99, +0.10] all targets; ownold-mix - rp3 -0.06 Old, -0.69 [-1.25, -0.17] all. rp3 - pop60
    +1.40 [+0.13, +2.76] Old, +0.96 [+0.44, +1.53] all: graph signal exists for random buyers.
  - The dated-target coupling: own-new ranks only release-dated entities, and Old/Young exist only on dated targets.
    On all targets own-new-mix still beats pop60 (+0.54 [+0.14, +0.94]) but trails rp3.
- R0 (in-ego): everything ties pop60 on Old (own-new-mix -0.09 [-1.00, +0.91]; rp3 -0.32); pop120 is below pop60
  (-1.31 [-1.93, -0.71]).
- ooe (out-of-ego, 65 fans): pop barely reaches them (1 Old hit); own-new-mix 20, rp3 7, EASE 11. Small.
- Transfer: Kendall tau of the six-ranker order on Old targets, person against uniform: -0.41 (p 0.25). The person's
  order (pop120 > pop60 = bcnew > rec > rp3 > EASE) is nearly reversed on random buyers (own-new-mix > rp3 > ownold >
  EASE > pop60 > pop120). Person numbers are not evidence for ranker choice here.
- 04:20 Addendum 5 (K8: own-new list interleaved with rp3 vs rp3, uniform, all targets), sha256 6f9e3450...; fan2.py
  running (rp3 and the mixes only).

## 04:00 to 04:10, K8 and the round-3 registration

- K8 fired: own-rp3-mix - rp3, uniform, all targets -0.39 [-0.83, +0.05] (280 vs 320, 147:187); Old +0.00 [-1.25,
  +1.35]. rp3's ranks in fan2.py equal C2's. Owned-band releases add nothing to the graph baseline for random buyers.
  (ooe, 30 to 65 fans: own-rp3-mix - rp3 Old +4.92 [+1.77, +11.95], 23 vs 7: noted, too small to carry.)
- Release dates for the rest of the uniform targets: 6,271 undated target albums from 4,167 bands, one band_details
  each. That is the crawl that makes C2's age split unbiased (today's dated 36% come from the person's neighbourhood).
- Addendum 6: K9 (rp3 - best pop on Old targets, uniform, after that crawl) and K10 (own-new-mix - rp3). Clock note
  added: the hand-written header times of addenda 3, 5, 6 were wrong; prereg.sha256.log has the `date -u` times.

## Changes after review (summary; report.md is refused by the harness, the structured output carries the report)

- Fatal 1 (person only): C2 on the 2,000-fan uniform holdout. The person's negative does not transfer: own-new-mix
  beats pop60 on Old targets (+1.81 [+0.65, +3.06]); ranker order person vs uniform tau -0.41. "Drop the feed lists"
  withdrawn as a general claim; it ties rp3 and adds nothing to it (K8).
- Fatal 2 (the 14-day rule): window sensitivity and an uplift band. The person's feed-list negative holds at all four
  windows; pop120's positive half dies (K4). feed-mix - pop60 crosses zero at c = 0.5. A4 withdrawn as evidence; O'
  dropped.
- Major 1: conceded; bcnew-mix ties pop60 at 14/14 and loses at 30/30 and 60/60 by feed-mix's margin.
- Major 2: C3 ceiling: 376 of 617 Old targets in owned+followed discographies, 102 cold in G.
- Major 3: K4 fires; on the person pop beats frozen rp3, EASE, 012 (diagnostic); on random buyers rp3 beats pop.
- Major 4: uplift band reported; c is unmeasured.
- Major 5: Test B ran, K3 fires; its only list-side hits and its whole ceiling come from the outcome-selected S0 census
  (0 of 617 Old targets reachable through S1/S2 owners). Direction 2 dropped.
- Prereg: conceded for Test A; addenda 2 to 6 hashed into prereg.sha256.log and frozen copies before their code ran.
