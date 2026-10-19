# Bandpass recommendations: the final report

2026-10-19. For the person, who decides what to build. Rounds 0 to 3 are in `ml/research/r*/SYNTHESIS.md`; this file
adds one thing they could not: **the locked bucket, opened once**. Everything else here is a reading of what the rounds
already showed.

## The short version

- **The deployed Albums list is mis-trained.** `learned.ts` line 244 appends training targets the 400-row cut missed, so
  012 learns that a low walk score marks a purchase. Fix it first. It is one line and needs no data.
- **Co-purchase works for random fans, and it works best for discovery.** On fans the research never looked at, the
  RP3 walk finds more albums by bands new to the fan than the fixed 012 does, under every protocol. Popularity is not a
  ranker on its own: it only helps in a release's first weeks.
- **Which list wins depends on the graph's size.**
  - On the 34,500-fan research graph, the best single list is BLEND: the RP3 walk (popularity penalty 0.2) plus a log
    count of the fan's own purchases from the album's band. Its lead is large when random items are hidden, and small
    when the graph is cut at a date.
  - At the extension's own size (5,000 fans), random buyers mostly sit outside the graph. There the fixed 012 beats the
    bare walk by 1.5 points, BLEND only ties it, and RRF(012f, rp3) (012 fused with the walk it already computes) adds
    +0.41 [+0.15, +0.69].
  - For fans close to the person (R0) at 5,000 fans, EASE, the penalised walk, the fusions and BLEND all beat 012f, by
    about +0.9 to +1.6 (BLEND +1.04 [+0.13, +1.88]).
  - None of them is shown to beat short-window popularity forward in time.
- **The factor-model fusion (iALS beside 012) is killed** by its own pre-registered rule. It hurts out-of-ego fans, and
  it does not clear the best baseline on uniform fans.
- **For the cloud: carry one family.** That is 012 fixed and fused with the walk, with BLEND's features in its search
  space, and tuned at the graph size the extension serves. The locked bucket is now spent, and the data is not meant
  to leave this laptop: both need a decision first.
- **More fans' pages keep helping, and fresher pages help.** No sign of saturation up to 39,000 fans. Buyer lists and
  the current background crawler (ring v0) buy no ranking.
- **None of this is proven on the person.** Their own carts favour popularity, because they buy from Bandcamp's
  feed. That is the exposure the person warned about, so the person's numbers are diagnostic only.

## How the locked bucket was opened

- **Pre-registration.** `final/manifest.md` was written and hashed before any locked row existed (sha256 `dc098ab9…`,
  in `final/manifest.sha256`). It names five comparisons and their kill rules. The best baseline per protocol was
  picked on validation rows before opening (`final/out/valpick.csv`).
- **The run.** `final/run_all.sh` started at 10:02 UTC. It used the pin `crawl-20261018T183556`, the one round 3 used,
  and the extension's own graph construction at research size (34,500 fans: page edges plus the memberships of the
  person's items).
- **Locked fans:**
  - uniform: 1,022 random buyers of the person's items;
  - R0: 184;
  - out-of-ego (ooe): 101.
- **Protocols:**
  - RH: random 20% of a fan's albums hidden;
  - RHC: whole 72-hour carts hidden;
  - TC: carts after a cutoff date, at six cutoffs;
  - forward at the cart's start (break-graph's construction).
- **An incident to declare.** The EASE runs on the full RH and RHC graphs crashed with a BLAS segmentation fault
  before scoring anything. They were rerun with more BLAS threads, and no EASE row existed before the rerun. Everything
  else ran once.
- **Scripts and tables.** `final/locked.py`, `final/fwd_locked.py`, `final/analyse.py` → `final/out/tables.md`.

Numbers are recall@100 in points, and every one is a paired difference against the named baseline with a 95%
interval (fan bootstrap; under TC, fans × cutoffs). Absolute levels are context only: they depend on the graph and
protocol.

### The five registered comparisons, as they came out

| | Comparison (locked uniform unless said) | Result | Verdict |
| --- | --- | --- | --- |
| C1 | Discovery: RP3 b0.2 minus fixed 012, both with the fan's own bands masked, hits per 100 new-band targets | TC **+1.66 [+0.88, +2.32]** (99%: [+0.55, +2.50]); RH +2.80 [+2.32, +3.32]; RHC +2.45 [+1.96, +3.03] | **Survives** |
| C2 | RRF(012f, iALS) minus the best baseline | RH +1.83 [+1.48, +2.19] vs 012f; TC +0.22 [-0.43, +0.91] vs rp3; **RHC ooe -3.33 [-6.81, -0.62]** vs rp3 b0.25; RHC uniform +0.04 [-0.39, +0.47] vs EASE 300; RHC R0 -0.38 [-1.16, +0.38] vs EASE 1000 | **Killed** by three of four clauses (RHC uniform lower bound under +0.5, ooe under -1.0, R0 at or under -0.5) |
| C3 | At the extension's 5,000 fans, RHC: RRF(012f, iALS) minus 012f; and minus RRF(012f, rp3) | +0.50 [+0.25, +0.78]; the iALS increment over RRF(012f, rp3) +0.09 [-0.16, +0.33] | Not killed at that size, but iALS adds nothing material: RRF(012f, rp3) carries the gain |
| C4 | Forward at the cart's start, new-band targets: rp3 minus 7-day popularity | -0.36 [-1.49, +0.77]; R@20 -0.32 [-0.99, +0.31] | **Does not survive** |
| C5 | BLEND minus the best baseline | TC +0.58 [+0.00, +1.22] vs rp3 b0 (two-way); RH +3.30 [+2.71, +3.89] vs 012f; RHC **+0.97 [+0.49, +1.50]** vs EASE 300 (99%: [+0.34, +1.66]) | **Holds** on the research graph (RHC lower bound above 0, TC point above 0). At 5,000 fans it ties 012f: -0.01 [-0.59, +0.59] (post hoc) |

### The locked levels (uniform, R@100; the reach ceiling in brackets; research graph unless said)

| Ranker | RH (82) | RHC (82) | TC (44) |
| --- | --- | --- | --- |
| BLEND | 15.03 | 8.19 | 2.78 |
| RRF(012f, iALS) | 13.56 | 7.26 | 2.41 |
| RRF(012f, rp3) | 12.91 | 6.74 | 2.35 |
| rp3 b0.2 | 11.95 | 7.17 | 2.04 |
| rp3 b0.25 | 11.89 | 6.96 | 1.90 |
| rp3 b0 | 10.69 | 6.60 | 2.20 |
| EASE 300 | 12.70 | 7.22 | 2.39 |
| EASE 1000 | 11.98 | 7.30 | 2.27 |
| fixed 012 (012f) | 11.73 | 5.44 | 2.08 |
| pop60m | 0.43 | 0.44 | 1.61 |

At the extension's 5,000 fans (RHC, ceiling 82): RRF(012f, iALS) 5.05, RRF(012f, rp3) 4.96, 012f 4.55, BLEND 4.54,
rp3 b0.2 3.09, EASE 1000 3.00, pop60m 0.43. Only 175 of the 1,234 locked case fans are rows of that graph. On R0 there
(fans near the person): RRF(012f, iALS) 6.99, EASE 6.66, rp3 b0.25 6.59, BLEND 6.43, 012f 5.39.

Under TC every graph ranker is within about half a point of every other, and BLEND's lead over rp3 b0 is
+0.58 [+0.00, +1.22]. Popularity trails rp3 b0 by -0.59 [-1.29, +0.13].

**Transfer.** Validation predicted the locked order closely under RHC and moderately under RH and TC. Kendall tau between the val and locked orders over the nine shared
rankers is:

| Protocol | Tau |
| --- | --- |
| RH | +0.44 |
| RHC | +0.89 |
| TC | +0.56 |

On locked, the protocols agree with each other moderately over eleven rankers: RH against TC +0.64, RHC against TC
+0.56, RH against RHC +0.64. The ordering is not a quirk of the validation fans.

**The person (diagnostic, exposure-confounded).** On the person's 16 pre-ship carts (fix-012, `tables_person.md`), R@100
is:

| Ranker | R@100 |
| --- | --- |
| pop60m | 8.33 |
| rp3 b0.25 | 3.52 |
| rp3 b0.2 | 2.74 |
| EASE | 2.54 |
| BLEND | 0.39 |
| buggy 012 | 0.26 |

Kendall tau against the fan order is -0.49. The person buys what Bandcamp's feed shows them, which is new releases of
followed bands. This is the bias the steer of 2026-10-18 named, and it decides nothing here.

## The top hypotheses (three)

### 1. Use the co-purchase walk for discovery, not 012's order

- **Claim.** Among albums by bands the fan has never bought, RP3 (alpha 0.5, popularity penalty 0.1 to 0.2) ranks the
  ones the fan buys higher than the fixed 012.
- **Evidence:**
  - Validation: train TC +1.56 [+1.02, +1.99] and val +1.29 (fix-012 A1).
  - Locked: C1 above, positive under all three protocols at @100, and under RH and RHC at @20.
  - Every locked number here is on the research graph; C1 was not scored at 5,000 fans.
  - A2: 012's own order is at fault, not only its candidate cut. Reranking RP3's top 3,000 with 012 loses about 2.5 per
    100 targets.
- **Limits:**
  - **Forward in time, the walk does not beat 7-day popularity on new-band targets (C4: -0.36 [-1.49, +0.77]).** It
    does beat the own-shelf merge (+1.11 [+0.27, +2.04]). It ties its more penalised version (+0.57 [-0.04, +1.22]). So the claim
    stands against 012, not against "what is selling this week".
  - The walk run on today's graph beats the same walk cut at the cart's start by +1.73 [+0.98, +2.54]. That is
    hypothesis 3.
- **Data.** None new. The re-test on the next pin is fix-012's A9, at 0 calls.
- **Proof of concept.** In `learned.ts`, serve the walk score with history-band albums removed as the "New to me"
  list. That is about 20 lines, and the walk is already computed for 012's features.
- **Kill.** If the A9 rerun on the next pin gives a TC two-way lower bound at or below 0, drop the claim. The online
  test O3 below is the second kill.
- **Where it runs.** The browser, at the cost 012 already pays for its walk.

### 2. Fix 012, then fuse it with the walk it already computes; BLEND is the challenger

- **Claim.** At every graph size measured, RRF(fixed 012, rp3 b0.25) (k 10, weight 0.5) is at least as good as the
  fixed 012 alone. On larger graphs, BLEND (`log1p(1e4 · rp3_b0.2 / max) + log1p(own-band count)`) beats both.
- **Evidence, locked.** These comparisons against 012f are post hoc: they were not in the manifest.

  RRF(012f, rp3) minus 012f:

  | Graph and protocol | Uniform | R0 | ooe |
  | --- | --- | --- | --- |
  | Research graph, RH | +1.18 [+0.84, +1.55] | | |
  | Research graph, RHC | +1.30 [+1.00, +1.63] | +1.14 [+0.71, +1.57] | +1.00 [+0.25, +2.02] |
  | Research graph, TC | +0.28 [-0.10, +0.71] | | |
  | 5,000 fans, RHC | +0.41 [+0.15, +0.69] | +0.88 [+0.45, +1.32] | -0.18 [-0.57, +0.23] |

  BLEND:
  - It holds C5 on the research graph: RHC +0.97 [+0.49, +1.50] over the best baseline (EASE 300), and TC +0.58
    [+0.00, +1.22] over rp3 b0.
  - Against 012f it is +2.75 [+2.21, +3.32] under RHC and +0.71 [-0.04, +1.50] under TC.
  - At 5,000 fans it only ties 012f on uniform (-0.01 [-0.59, +0.59]), and beats it on R0 (+1.04 [+0.13, +1.88]).
  - On R0 under RHC it trails EASE 1000 by -1.24 [-2.19, -0.29].
- **Why size matters.** At 5,000 fans only 175 of 1,234 locked case fans are rows of the graph, and the bare walk falls
  from 7.2 to 3.1 R@100. 012's band and label features do not need the graph to be dense. The served user is the
  person, who sits at the graph's centre, so R0 (fans who overlap the person most) is the closer stand-in. There EASE,
  the penalised walk, the fusions and BLEND all beat 012f at 5,000 fans.
- **The strongest objection to BLEND.**
  - Its own-band term feeds on a fan's other purchases from the same band. RH and RHC leave band siblings in the
    history, and break-graph showed that hiding bands too (RHCB) reproduces the forward order. RHCB was not run on
    locked.
  - Under TC, the deployment-faithful protocol, its lead over rp3 has a lower bound of exactly 0.00, and forward-at-s
    never scored it.
  - So part of its margin is "people buy more from bands they already buy from". That is true, and Bandcamp's own feed
    already shows it to them.
  - The person's own carts rank it near last (0.39 R@100, exposure-confounded).
- **Data.** None new. 15,000 fans (Wide) was not scored on locked. On validation, embed's fusion gained +1.56 over
  012f at 15,000 fans against +0.41 at 5,000, so the graph lists gain with the fan cap (hypothesis 3).
- **Proof of concept, in this order:**
  - the one-line fix to 012;
  - RRF(012f, walk) in `learned.ts` (about 20 lines; the walk is 012's own feature);
  - BLEND beside it as the interleave challenger.
- **Kill:**
  - forward-at-s on train fans (0 calls), scoring RRF(012f, rp3) and BLEND against 012f, 7-day popularity and the
    own-shelf merge at 5,000 and 15,000 fans: a lower bound at or below 0 against 012f keeps 012f as the default;
  - online, O2 below.
- **Where it runs.** The browser, in milliseconds per Build. iALS would add about 1 minute (d 128) to 11 minutes
  (d 256) of training per Build in JS, for no material gain: C3 measured +0.09 [-0.16, +0.33].

### 3. Grow and refresh fans' first pages; stop list-led crawling

- **Claim.** Graph rankers improve with the number of fans' first pages and with their freshness. Buyer-list
  memberships do not help as training edges.
- **Evidence (density, dataset, break-graph):**
  - RP3\* minus the better popularity grows per doubling of paged fans, with no saturation from 3,300 to 39,000:
    - RH: +1.48 [+1.28, +1.70];
    - RHC: +0.80;
    - TC: +0.33 [+0.20, +0.47].
  - Lists as edges cost -1.25 to -1.81 under RH and -0.66 to -1.40 under TC.
  - Ring v0, which is list-led, adds +0.00 [-0.27, +0.29] at 3,000 calls.
  - Locked forward: today's graph minus the graph at the cart's start is +1.73 (new-band) and +2.23 (all targets). That
    is newer pages of other fans, at no cost to the fan.
- **Data.** Ring-1 is the buyers of the person's items. 110,298 of them have no page. One call each:
  - about 24 hours at today's rate (about 75 calls a minute);
  - about 31 hours at one call a second.

  That takes today's 39,000 fans to about 150,000, almost two doublings. On the measured slope, if it holds beyond
  39,000 (an extrapolation), it adds about +2.8 under RH and +0.6 under TC.
- **Proof of concept and kill.** K9 is already queued as synthesis-r3 part A: 3,600 pages across the arms R1U, R1O
  and R2. Score each arm's pages from the common base `crawl-20261019T093224` under RHC, RHCB and forward (0 calls
  more). Run v1 with uniform ring-1 pages (R1U) unless K9 shows R1O or R2 ahead with a lower bound above 0. K10 is the
  kill for the TC slope: on the next pin it fails if the upper bound is below +0.1.
- **Where it runs.** The crawl runs on the laptop. The extension's own pass (5,000 fans at Normal) gains the same way
  per doubling: Normal to Wide (15,000) is 1.6 doublings, about +2.3 under RH and +0.5 under TC on the measured slope.

## What the background crawler should do

- **Stop ring v0** (`policies/ring/run.py`, requester bg-ring). It buys no ranking (K4). It has been running at up to
  66,500 calls a day.
- **Start ring v1** (`policies/ring1/run.py`) after K9 is scored, with:
  - the winning arm;
  - DEPTH_SHARE 0;
  - lists only as a frontier source;
  - a monthly refresh of first pages.
- **The daily ceiling is a product decision.** CLAUDE.md records that Bandcamp's terms forbid bulk automation. v1's
  code ceiling is 25,000 a day.

What the data looks like at three ceilings. This is arithmetic, not a measurement. The ring-1 frame is 110,298 fans,
the ring-2 frontier (3 or more lists) about 147,000, and a monthly refresh of 150,000 pages costs about 5,000 calls a
day.

| Ceiling | 2 weeks | 4 weeks | 8 weeks |
| --- | --- | --- | --- |
| 5,000 a day | 70 k pages: ring 1 at 60% (about 109 k paged fans) | ring 1 complete (about 150 k) | refresh only; ring 2 barely starts |
| 10,000 a day | ring 1 complete, plus about 30 k of ring 2 (about 180 k) | about 250 k, refresh starting | ring 2 complete (about 300 k), refreshed monthly |
| 25,000 a day (v1's ceiling) | rings 1 and 2 complete in about 11 days (about 300 k) | refresh, plus a new frontier that does not exist yet | refresh-bound |

Disk: a raw page is about 236 KB, so 100,000 pages are about 24 GB. The trim on save in `AFTER-R3.md` (about 18 times
smaller) should land before any of this.

## Online tests the extension could ship (pre-registered here)

At about 65 plays a week, a one-person online test is slow. Each test is written as a harm check with a fixed horizon,
not as a race. Logging comes first, because without it no later off-policy estimate is possible.

| # | Test | Arms | Metric | Sessions needed | Stopping rule |
| --- | --- | --- | --- | --- | --- |
| O0 | Logging (not a test) | none | Build log (time, ranker version, list with positions), impressions with position, one randomised slot in 20 | none | Ships with the 012 fix |
| O1 | A/A (r2 trial, with gates A to C amended as Synthesis 2 lists) | two-team draft, both fixed 012 | credit share per album per day; the draft's level | at least 6 sessions with a recs credit in 4 weeks, or no-go | 4 weeks; go only if the exact binomial and nullsim gates pass on the A/A Build lists |
| O2 | RRF(012f, walk) against fixed 012; then BLEND against the winner | two-team draft interleave | credit per album per day; sign-flip over days | about 200 credited sessions for a 60/40 preference; P(detect 0.40) about 0.33 at 8 weeks and 0.64 at 16 | Looks at weeks 4, 8, 12 and 16 (Bonferroni). Stop for harm if the challenger's share is below 0.5 with p < 0.0125. At 16 weeks ship the challenger if it is not inferior (share lower bound above 0.40) and the offline kill in hypothesis 2 did not fire. |
| O3 | "New to me" tab: masked RP3 against masked 012, randomised per Build | per-Build coin | early-skip rate (under 30 s) of first plays from the tab | about 390 first plays per arm for a 10-point change (about 12 to 24 weeks) | One look at 390 per arm. Two-sided at 0.05. Harm: skip rate up 10 points or more. |
| O4 | Lead track r\* against the featured track (r2 tracks) | per-album hash (one album, one arm) | early-skip rate of the first play of an album | 392 first plays per arm; about 13% power for a 3-point effect, so only a 10-point harm is detectable | Ship r\* unless the skip rate rises by 10 points with p < 0.05 at 392 per arm |

The rule between superiority and non-inferiority is the person's call (Synthesis 2, disagreement 6). The table assumes
non-inferiority, because the holdout is primary.

## Ruled out, and why

| Idea | Why it is out | Source |
| --- | --- | --- |
| Popularity as the list | Last under RH and RHC on every stratum. Only ties under TC. Its value is the first 60 days of a release. | Synthesis 2 re-score; locked: -11.30 under RH |
| The shipped 012 as trained | The appended-target bug. Its own fix beats it by +4.64 (RH) and +1.57 (TC). | pop-ship, Synthesis 2 |
| The iALS fusion, RRF(012f, iALS) | Locked C2 kill: ooe -3.33 [-6.81, -0.62] under RHC, -3.00 under RH. At 5,000 fans its own increment over RRF(012f, rp3) is +0.09 [-0.16, +0.33] on locked (C3), below materiality. | embed A5.8, critic 2 |
| A learned "New" list (coldmix) | All four age-route kills fired on val. 87% of young targets are by bands the fan does not own, and there every variant is at or below the best parent. | age-route |
| Ring v0 and list-led crawling; lists as training edges | +0.00 ranking at 3,000 calls; memberships cost -1.25 to -1.81 | density K4, H7; dataset D7b |
| Overlap-first as the crawl default | K8 "fired" only by count; under clustering it ties, and RH favours uniform pages by +0.39 | density, Synthesis 3 |
| Second pages, depth | +0.05 [-0.18, +0.29]; H31 +0.14 per 1,000 calls on fans | density, crawl-clean |
| Wishlists per call | -2.00 per 100 calls | r1 crawl |
| Discover-led crawling | The person's steer, and popularity-biased | BRIEF |
| Title and artist text | Below band popularity at all three cutoffs | r1 content |
| Tags, genre | Untested for power (17 targets), and genre is near-constant in ego. Absence of evidence, not evidence of absence. | r1 content |
| Three-team multileaving | Loses its level on these lists | r2 trial H1 |
| Own-band newest-first list, owned discographies by affinity, the personal repeat ranker | Every interval on the person includes 0, and on fans they add nothing over the walk (K8, A4) | r1 person, r2 beyond-feed, r3 fix-012 |
| PPR with band edges | +3.18 under RH, -0.17 under RHC: a cart artefact | embed |
| LightGCN | One cell lost to rp3 by -2.47 on train. The registered grid was not run for compute, so it is untested. | embed |

## Open questions

1. **K9: which ring-1 frontier.** The pages are fetched (synthesis-r3 part A) and not yet scored.
2. **The age route's reach.** synthesis-r3 part B dates 400 random undated targets, which tells whether owned-band
   discographies reach at least 10% of truly cold purchases at serving time. Unscored.
3. **RHCB as the model selector.** Critic 2 found it matches forward-at-s exactly (tau 1.0 over 4 rankers). Adopting
   it would change a binding steer, so it is the person's call. BLEND's margin is the result it would test hardest.
4. **BLEND forward in time.** Never scored at s. It is the next 0-call test.
5. **Is own-band signal taste or feed exposure?** Bandcamp follows a band on purchase (84% within a day), so follow
   splits identify nothing. The only identifying group is unfollowed bought bands (727 on 300 probe fans), and it is
   probably underpowered.
6. **Graph size.** Every locked number except C3 is on the 34,500-fan research graph. The extension serves 5,000 fans
   at Normal.
7. **The crawl's volume against Bandcamp's terms.** This is a product and ethics decision, not an ML one.

## For the cloud run (from 2026-10-19 on)

**Carry one algorithm: a learned ranker over the walk and band features, fused with the walk.** It is 012, fixed,
with RRF to the RP3 walk. It is for the catalog list. No separate cold-start model earned its place. New releases are
served by a rule (popularity within 60 days, or the newest from owned bands), not a learned model.

Why this one:
- It is the only family that holds at every graph size measured:
  - RRF(012f, rp3) is above 012f under RH and RHC at both sizes, and ties it under TC and on ooe at 5,000 fans;
  - BLEND, a hand-set member of the same family (walk plus own-band), wins on the research graph but only ties at
    5,000 fans.
- It already runs in the browser.
- iALS lost its kill and added nothing material at the extension's size.
- EASE never separated from rp3 under TC, and needs about 6 GB at research size.

The cloud's job is to learn what BLEND hand-sets, at the graph size the extension serves.

**Search space** (the graph knobs interact with the rest, so search them jointly):

| Group | Parameters |
| --- | --- |
| Walk | alpha 0.25 to 1.25; beta 0 to 0.5 |
| Features | 012's nine, plus BLEND's log-scaled walk and log own-band count, own-label count, history-band masking (on, off) |
| Learner | candidate cut 400 to 3,000 (the bug lived here: keep `fill=False`); L2 1e-4 to 1e-1; training targets newest fifth, or random 20% with carts kept whole |
| Fusion | RRF k 10 or 60; walk weight 0 to 1 (0 is plain 012) |
| Graph | fan cap 5,000, 15,000 or all; pages only, or plus the person's lists; minimum album degree 1 to 3 |

**Budget.** About 500 cells × 4 protocols (RHC, RHCB, TC two-way, forward-at-s). 012's fit is minutes per graph, and a
cell scores 4,000 cases in about 10 to 20 CPU-minutes. That is roughly 500 to 1,000 CPU-hours. No GPU is needed.
**Optional challenger:** EASE at the same graph knobs, lambda 100 to 3,000, about 6 GB per fit at 36,000 fans.
**Selection:** train-bucket uniform and R0 fans, reported apart, under RHCB or forward-at-s (the person's call),
confirmed under TC two-way and at the served graph size.

**The dataset package:**

- `ml/data/dataset/v1p/` (194 MB of Parquet, `bench.py`, `manifest.json` with sha256s, `DATACARD.md`).
- `ml/data/dataset/frozen/` (2 MB of frozen RH, RHC and TC cases).
- `lib/port012.py` with `fill=False`, as the reference implementation.
- A v3 release built from the pin `crawl-20261019T093224` plus synthesis-r3's answers. It must pass D3 against the
  frozen cases, and it must freeze the person's owned set in its manifest (dataset's open item).

**Two blockers to settle before anything leaves the laptop:**

- **The locked bucket is spent.** Any cloud selection must not use it. A fresh confirmation set:
  - 2,000 new uniform buyers of the person's items not yet paged (about 2,000 calls, about 30 minutes);
  - plus everyone's forward carts after 2026-10-19.
- **The BRIEF and the data card say the data never leaves this laptop.** A cloud run breaks that. Two ways:
  - keep tuning local (the grid fits the laptop over a few nights);
  - or ship a re-indexed package: integer ids with a secret salt kept here, no Bandcamp ids, no dates finer than a day.

  The person decides.
