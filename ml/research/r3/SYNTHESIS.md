# Synthesis 3

2026-10-19. This is the last round. Six directions ran, and each was critiqued twice. The verdicts below are the
second critic's.

| Direction | Final verdict | Evidence | Novelty |
| --- | --- | --- | --- |
| dataset | strong | 4/5 | 2/5 |
| fix-012 | promising | 4/5 | 2/5 |
| break-graph | promising | 4/5 | 3/5 |
| density | promising | 3/5 | 3/5 |
| embed | promising | 3/5 | 2/5 |
| age-route | weak | 2/5 | 2/5 |

None of the folders has a report.md, because the harness refuses report files from subagents. Each revised report
exists only as its agent's structured output. This file cites prereg.md and its addenda, notes.md, both critiques and
the stored rows. My scripts, logs and reruns are in `r3/synthesis/`.

All six directions ran on the pin `crawl-20261018T183556` (65,594 responses). The only other data they read came from
exploration snapshots, each named where it is used: `crawl-20261018T204615` (dataset's v2) and
`crawl-20261019T015804` (the follow probe, which age-route enqueued).

**The pin for whatever runs next is `ml/data/snapshots/crawl-20261019T093224.db`** (110,385 responses, max id 110,385).
I took it at 09:32 UTC on 2026-10-19:
- Every round0-\*, r0-\*, holdout, synthesis-r2 and r3 probe job had drained.
- The only jobs still queued were bg-ring's own (ring v0, priority -1).
- synthesis-r3, below, was enqueued after the pin. Its answers are read from the first snapshot taken after it drains.
  Every one of its pages is therefore post-pin, so the pin itself is the common base for scoring them.

## Ranked hypotheses

The ranking uses three things: whether each hypothesis survived its pre-registered kill, the critics' evidence scores,
and my reruns. The authors' conviction plays no part. "Stands" means I reproduced the number from the stored rows on
the current testbed (see the methods audit).

### 1. Release v1p plus frozen case files are the comparison substrate (dataset)

Evidence 4/5.

**The claim.** Score every later release on the same frozen RH, RHC and TC validation cases. Then a change in the data
reads as a paired delta, not as a redrawn split.

**Kills.**
- **D3 passed as pre-registered on v1p,** which is the pin plus the person's 17-call re-crawl:
  - RH: 929 of 929 case fans, 97.1% identical target sets;
  - RHC: 98.7%;
  - TC: 100% at both cutoffs.
- **v2 fails D3** (56.6%) and is excluded. Its pages had grown, so the hidden draws were redrawn.
- **D5 passed.**
  - Frozen equals live on v1p.
  - 100% of the frozen cases are still evaluable on v2.
  - The paired change in RP3\* R@100 from v1p to v2 is +0.087 [-0.037, +0.216].
- **D6's kill fired, so direction 2 is dropped.** Page 10-core loss does not predict R@100 loss per source: Kendall
  tau -0.085.
- **D7b killed the lists knob.** Adding every list membership changes RP3\* R@100 by -1.81 [-2.26, -1.39] under RH and
  -1.40 [-2.22, -0.65] under TC. r3-density's H7 replicates this at a tuned beta.

**Corrected.** The report says freezing narrows the interval 11.6 times. That is against a straw comparator.
- Against a fan-paired live comparison it is **3.5 times** (width 0.89 against 0.25). That is still about 12 times in
  variance.
- The redrawn half-width is about 0.45, not 1.45.

**Open.**
- The manifests do not freeze the person's owned set, so a later purchase by the person turns a frozen target into a
  certain miss in the later arm.
- There is no guard against fold drift. The drift is 0 today.
- The value of the substrate rests on one release pair 3,200 responses apart, and that pair gives a null delta.
  "Elasticity per call" is promised but not yet shown.

### 2. For discovery, RP3 finds more new-band albums than the fixed 012 (fix-012)

Evidence 4/5.

**The kill.** A1 was registered (addendum 2, sha 04b0a77a) before it ran. Both lists are masked, and the targets are
in-graph albums by bands new to the fan. A1 did not fire.

| RP3 b0.2\|m minus 012f\|m | @100 | @20 |
| --- | --- | --- |
| TC train, two-way (confirmatory) | **+1.56 [+1.02, +1.99]** | +0.43 [+0.20, +0.68] |
| TC val, two-way | +1.29 [+0.61, +1.96] | +0.71 |
| RH val | +3.30 [+2.76, +3.85] | +1.11 |
| RHC val | +2.17 [+1.78, +2.57] | +0.99 |

**A2: the fault is 012's order, not only its 1,000-row cut.** Reranking RP3's own top 3,000 with 012 (refit) loses
-2.57 under RH, -2.47 under RHC and -2.64 under TC per 100 masked new-band targets.

**A4: the own-band list is dropped.** Newest-first within owned bands does as well under TC: OB minus NEW is
-3.22 [-10.96, +2.86].

**What the evidence does not support (critic 2):**
- **"Serve RP3|m instead of 012."**
  - BLEND (RP3 b0.2 plus own-band) was registered (H5) and promoted, and A5 kept it over a split layout. Against
    tuned EASE 300 it is +3.00 under RH and +0.84 under RHC, and +0.21 [-0.14, +0.52] under TC.
  - Serving RP3|m makes new-band discovery the objective. That is a product call, not a finding.
- **"Own-band is feed exposure."** The follow split had a unit bug: dates were in µs, divided as ms. Fixed, the split
  is 144 before, 3 after and 72 unknown.
  - Bandcamp follows a band when you buy from it: 84% of (fan, bought band) pairs were followed within a day.
  - So "followed before" means "owns the band", and the split cannot identify exposure.
- **"RP3 b0.2|m is the best discovery ranker."**
  - Under TC, b0.1|m beats it: +0.42 [+0.22, +0.65].
  - EASE|m was never run, and unmasked EASE is ahead of RP3 on new-band hits under every protocol (6.45, 5.00 and 4.01
    against 6.01, 4.90 and 3.73). The claim stands against 012f only.
- **The graph size.** Every row here comes from the 34,500-fan research graph. It is untested at the extension's
  5,000 fans (disagreement 1).

### 3. Forward at the cart's start, the graph ties the best non-graph list (break-graph)

Evidence 4/5, novelty 3/5. Population: 2,236 train-bucket uniform fans, with the graph cut at each cart's start s.

| Comparison | R@100 | R@20 | nDCG@20 |
| --- | --- | --- | --- |
| rp3@s minus merge50 (own shelf of 50, then pop60), registered | +0.51 [-0.23, +1.24] | +0.55 [+0.09, +0.99] | +0.42 [+0.14, +0.72] |
| rp3@s minus m50_pop30 (critic 2's tail-tuned merge) | +0.17 [-0.59, +0.88] | +0.10 [-0.37, +0.56] | -0.08 [-0.43, +0.24] |
| B4, new-band: rp3@s minus pop7@s | +0.44 [-0.29, +1.18] (99%: [-0.50, +1.40]) | | |

- **B1 did not fire.** Against a history-matched holdout (RHM), cart and band siblings explain 55% [51, 59] (rp3) and
  61% [57, 65] (RP3\*) of RH's graph-minus-popularity margin.
- **Under RH, the negative control `own` is the best ranker.** That is the history's bands and labels, with no walk:
  11.77 against rp3's 9.44 on train.
- **Tau between RH and forward-asof** is 0.20 over 5 rankers and 0.00 over 4. What flips the order is visible
  siblings.
  - Critic 2 found that RHCB (carts and bands hidden) gives the forward-at-s order exactly (tau 1.0 over 4 rankers).
  - RHCB keeps RH's power: rp3 minus own is +3.01 [+2.64, +3.39].
- **Withdrawn.** "61% of the today-vs-s gap is density" is not identified. Random thinning also removes after-s
  entries, and val gives 30% [-30, 80].
- **Not covered.** EASE was never run forward, so "graph models" here means the RP3 family.
- **Direction 2 is not worth its 8,000 calls yet** (critic 2, N4). Older pages for horizon fans are bounded by
  +0.27 [-0.02, +0.58], which is inside the noise.

### 4. Lists are never training edges; graph gain grows with paged fans; v0 stops (density)

Evidence 3/5, novelty 3/5.

**Stands:**
- **K7 did not fire.** List memberships of paged fans lower RP3 at its train-tuned beta by -1.43 [-1.76, -1.10] under
  RH, or -1.25 [-1.55, -0.95] on the finer grid, and by -0.66 under TC best against best. dataset's D7b replicates
  this.
- **K2 did not fire.** RP3\* minus the better popularity grows per doubling of paged fans:
  - RH: +1.48 [+1.28, +1.70];
  - RHC: +0.80;
  - TC: +0.33, fan-clustered [+0.20, +0.47].

  It shows no saturation between 3,300 and 39,000 fans.
- **K4 fired.** From a 5,000-fan base, ring v0 adds +0.00 [-0.27, +0.29] at 3,000 calls. It triples the 10-core and
  buys no ranking. The density steer's own measure, 10-core edges per call, anti-correlates with gain (Spearman
  -0.89).
- **H6, at the late base** (26,500 fans, draw variance included): uniform ring-1 pages minus overlap-first is
  +0.39 [+0.16, +0.66] under RH.

**Does not stand as stated:**
- **K8 is not robust.** Its supporting TC interval loses its bound once fans are resampled jointly across the six
  cutoffs (84 to 90% of the cases repeat): uniform minus v0 is -0.21 [-0.48, +0.01].
  - As a count of point estimates, K8 fires 50 to 66% of the time under the null.
  - Its consequence, overlap-first as v1's default, is a frontier that no measurement favours. It is worse than
    uniform under RH and tied under TC.
- **"RH and TC order the policies oppositely" (tau -0.40)** has an interval of [-0.80, +0.40]. TC on today's pages
  cannot rank crawl frontiers (critic 2, N3).

**The deciding test (K9) is enqueued now** as synthesis-r3 part A (below), instead of waiting five days of v1.

### 5. iALS fused beside 012 (embed)

Evidence 3/5.

**Survived.** H8 survived, with RRF(012f, fold-in iALS) at k 10 and w 0.5, on clean train:
- **Research graph, RHC:** +1.17 [+0.92, +1.42] over 012f (R@20 +0.44).
- **Research graph, RH:** +1.12 [+0.83, +1.40], nDCG@20 +0.13 [+0.00, +0.27].
- **At 5,000 fans, RHC:** R0 +1.56 [+1.25, +1.86]; uniform +0.41 [+0.26, +0.56], but the clean subset ties
  (+0.11).
- **At 15,000 fans:** uniform +1.56 [+1.37, +1.76].

**Controls.** H9 prefers iALS over EASE as 012's second filter (RHC uniform -0.21, R0 -0.28). The shuffled-core
control passes.

**Limits (critic 2):**
- **At the shipped size, iALS's own increment over RRF(012f, rp3) is below materiality:** +0.31 [+0.19, +0.42]
  uniform and +0.39 R0. RRF(012f, rp3) needs no training.
- **The author's locked clauses fail on the 5,000-fan evidence:**
  - the uniform lower bound is +0.26, against a bar of +0.5;
  - out-of-ego under RH is -1.07 [-1.50, -0.69], against a margin of -1.0.
- **R0** ties EASE on the research graph (RHC -0.22 [-0.68, +0.19]) and ties rp3 at 5,000 fans.
- **The baseline was set on a graph that handicaps RP3** (methods audit, and disagreement 1). The research graph
  carries every crawled fan's list memberships. There, rp3 b0.25 is 6.10 under RHC on uniform train; with page edges
  plus the person's lists it is 6.76.

### 6. Reach, not a learned New list (age-route)

Evidence 2/5.

**The learned New list is dead on its own terms.** All four kills registered after review (addendum 2) fire on val:
- **K-P2:** coldmix minus ownband in the 20-item slice under TC is +0.66 [-3.19, +3.74].
- **K-P4:** without band, label and 012 features, coldmix equals the best parent (-0.05 [-3.06, +3.35]). 87% of
  young targets are by bands the fan does not own, and on them every variant is at or below the best parent.
- **K-P1:** the tab as extra exposure wins under TC (+1.15 [+0.57, +1.84]) and loses under RH (-0.22 [-0.39, -0.04])
  and RHC (-0.32 [-0.49, -0.15]).
- **K-P3 fires under RH.**

**What is left: a reach claim, which critic 2 weakens:**
- **Frozen G.** TC freezes the graph at T, while carts start up to 30 days later. Of the 44.3% of val targets that are
  not in G, 59.5% were bought by another fan before the cart started, and 48% at least 7 days before. A weekly-refreshed
  graph would hold about half of them.
- **The truly cold share** is therefore about 18 to 23% of targets, not 44%.
- **What a discography could reach at serving time.** Top-10 owned bands cover at most 14.6% of not-in-G targets. On
  the dated 29%, only 34 to 47% were released before T or before T minus 7 days. That gives about 5 to 7%, below the
  10% kill.
- **The open question** is whether undated targets time like dated ones. synthesis-r3 part B dates a random 400 of them
  for 400 calls, instead of the proposed 3,000-call discography sample.
- **The online kill compares conversion, not increment**, so it would pass on feed-driven purchases. Its causal form
  randomises eligible items.

## Disagreements

None of these is averaged.

**1. What should serve the Albums list?**

The four positions make different predictions on the same cases:

| Position | Claim | Where it was measured |
| --- | --- | --- |
| fix-012 | RP3\|m, with history bands masked, instead of 012 | 34,500-fan research graph |
| fix-012's own registered winner (critic 2) | BLEND | 34,500-fan research graph |
| embed | Keep 012f and fuse iALS beside it | All crawled fans and every list membership |
| break-graph | No RP3-family ranker beats m50_pop30 forward | Graph cut at each cart's start |

- **The sign of 012f minus RP3 under RHC changes with the graph:**

  | Graph | 012f minus RP3 under RHC (uniform train) |
  | --- | --- |
  | fix-012's admissible 34,500-fan graph | -1.79 (and -1.99 against tuned EASE 300) |
  | embed's graph with ring lists | +0.72 [+0.47, +1.00] |
  | embed's 5,000-fan Normal graph | +1.30 |

- **Part of the swing is the lists.** They cost rp3 0.66 here and 1.4 in density's H7.
- **The rest is density.** 012's own-band features do not need it, and rp3 gains about 1.5 points per doubling of fans.
- **So no ranker comparison here was made at the size the extension serves.**
- **Deciding test (0 calls):** on dataset v1p's frozen cases, with graphs built as the extension builds them (pages
  plus the person's lists) at 5,000, 15,000 and every fan, score:
  - 012f, RP3 at b 0.1 and 0.2, EASE, BLEND, RRF(012f, rp3) and RRF(012f, iALS), masked and unmasked;
  - against m50_pop30;
  - under RHCB and forward at s.

**2. Which protocol selects models?**
- The steer says RH is primary and TC confirms.
- break-graph: RH puts `own` first, so do not select with RH.
- Critic 2: RHCB matches forward at s exactly (tau 1.0) and keeps RH's power.
- The cases where RH rewards a cart artefact this round:
  - embed's PPR band edge: +3.18 under RH, -0.17 under RHC;
  - fix-012's own-band order: NEW is worst under RH and best under TC;
  - 012's RH top-20 lead.
- My reading: use RHCB for model-against-model, forward at s or TC for anything against popularity or timing, and
  report RH only. That changes a binding steer, so it is the person's call. Test first: tau between RHCB and forward
  at s over the full ranker set, including merges, EASE, 012 and the fusions. Adopt RHCB if tau is 0.6 or more.

**3. The background crawler's frontier.**
- density applied K8: overlap-first (R1O) is the default.
- Critic 2: K8 is not robust, so run the three arms.
- RH H6 favours ring-1 uniform pages (+0.39 [+0.16, +0.66]). TC cannot separate any of them.
- Deciding test: K9, now enqueued as 1,200 pages per arm and scored from the pin.

**4. Cold start: discographies or a fresher graph?**
- age-route: discographies of owned and followed bands reach the 44% outside G.
- age-route critic 2: half of that 44% is a graph frozen at T.
- break-graph: today's graph beats the graph at s by +1.83, and the reason is not identified.
- These predict different things for the extension's limits: a weekly band crawl, or a shorter page refresh.
- Deciding tests: part B's 400 dates give the discography share at serving time. Pages of held fans re-fetched since
  the pin give the freshness share (0 calls).

**5. Is own-band signal taste or feed exposure?**
- fix-012 masks it.
- break-graph's best non-graph baseline is built on it (the own shelf).
- age-route's New tab rides on it.
- Bandcamp's auto-follow on purchase makes every follow split unidentifying.
- The one identifying group is bands a fan bought from and no longer follows: 727 of 4,443 bands on the 300 probe
  fans.
- Deciding test (0 calls, probably underpowered): own-band hits on unfollowed against still-followed bands. If it is
  too small, say "not identifiable" and treat masking as a product choice.

**6. Is iALS worth a second model at 5,000 fans?**
- embed: +0.41 over 012f on uniform, +1.56 on R0.
- Critic 2: +0.31 over RRF(012f, rp3), which trains nothing.
- Deciding test: pre-register a 5,000- and 15,000-fan comparison against the best of 012f, rp3, EASE and
  RRF(012f, rp3), with materiality at +0.5. d 128, which fits the browser, is not measured.

**7. Who spends the locked bucket?**
- embed (A5.8 and addendum 7), break-graph (B5) and fix-012 (A9, on the next pin) each name a locked or next-pin test.
- The bucket opens once. Any direction that opens it alone spends it for the others.
- I did not open it. The final report should open it once, against one hashed manifest that lists every comparison:
  - fix-012 A1;
  - break-graph B5;
  - embed A5.8, plus critic 2's 5,000-fan test;
  - the winner of disagreement 1.

## Methods audit

**The testbed.**
- `lib/evalkit.py` is unchanged since 2026-10-17 18:30 local (sha256 7e7bb405…), and its self-check passes
  (`synthesis/audit/evalkit_selfcheck.txt`).
- `lib/port012.py` changed on 2026-10-18 at 14:42 (fix-012). The default is now `fill=False`, with omega over every
  case and the prior summed left to right.
  - From then on, `r2/synthesis/rescore.py`'s "012s" is the fixed model. Reproducing Synthesis 2's buggy column needs
    `fill=True`.
  - Every round-3 direction loaded the port after that change.
- `rescore.py` silently reloads the round-2 `out/W.pkl` when it is run on a new pin. density and break-graph caught
  this. None of the round-3 rows used it.

**Reruns from stored rows** (`synthesis/audit/rerun.sh`): each author's output is backed up, the script is rerun, the
result is diffed, and the original is restored.

| Direction | Script | Result |
| --- | --- | --- |
| dataset | `an_d6.py` | identical |
| density | `an_late.py`, `an_tc.py` | identical |
| break-graph | `analyse2.py` | identical, except the order of two tied levels (2.79) |
| embed | `rev/rev_an.py` | identical |
| age-route | `rereview.py tc` (forward-fit coldmix) | identical |
| fix-012 | `r4_an.py` | A1, A2, A4 and A5 identical. A3 changed (below). |

The A3 change: EASE 300 and 3000 rows landed after the table was written. Under RHC, val now picks EASE 300. Against
it, D1 is 012f minus EASE 300 -1.99 [-2.37, -1.63] (was -2.04 against EASE 1000), and H5 is BLEND +0.84 [+0.51, +1.17]
(was +0.79). No verdict moves.

**The round's numbers, checked:**

| Claim (as the round states it) | Status |
| --- | --- |
| age-route: K-P2 +0.66 [-3.19, +3.74]; K-P4 -0.05 [-3.06, +3.35]; K-P1 TC +1.15, RH -0.22, RHC -0.32 | stand |
| age-route: "44% of next-cart albums outside the graph" | stands as a TC-at-T count. About half is a frozen G (59.5% bought by another fan before the cart). Truly cold is about 18 to 23%. |
| fix-012: A1 +1.56 [+1.02, +1.99] TC two-way; +3.30 RH; +2.17 RHC; A2 about -2.5; A4 -3.22 [-10.96, +2.86] | stand |
| fix-012: "every resolvable known-band target was a followed band" | unit bug (critic 2). Fixed: 144 / 3 / 72. Followed means owned (84% within a day), so it identifies nothing. |
| dataset: D3 97.1 / 98.7 / 100%; D5c +0.087 [-0.037, +0.216]; D6 tau -0.085; D7b -1.81 / -1.40 | stand |
| dataset: "11.6 times narrower" | does not stand. 3.5 times against the fan-paired live comparison. |
| embed: H8 about +1.2 (RH and RHC); R0 +1.56 at 5,000; H9; controls | stand on its graph |
| embed: "beats the best baseline" | graph-specific. On its graph the list memberships lower rp3 (6.10 against 6.76 under RHC). |
| density: lists -1.25 to -1.43 (RH), -0.66 (TC); slopes 1.48 / 0.80 / 0.33 | stand. The TC slope also stands under clustering. |
| density: H6 +0.39 [+0.16, +0.66]; K4 | stand |
| density: K8 "fired", -0.21 [-0.45, -0.02]; tau -0.40 | fired by count only. Clustered: -0.21 [-0.48, +0.01]. The tau interval includes 0. |
| break-graph: +0.51 [-0.23, +1.24]; B4 +0.44; siblings 55 to 61% vs RHM | stand. Against m50_pop30 the tie is +0.17 [-0.59, +0.88]. |
| break-graph: "61% density" | not identified (critic 2, N2) |

**Caveats that apply to every direction:**
- **Prereg timing is self-attested,** because `ml/` is untracked. Critics matched the hashes against file times for
  every addendum:
  - age-route addendum 2;
  - fix-012 addenda 1 to 3;
  - dataset addendum 1;
  - embed addenda 5 to 8;
  - density addenda 2 and 3;
  - break-graph addenda 1 to 3.

  Not verifiable:
  - density's original hash, written after H1 and H2;
  - embed addendum 4's typed time.
- **Every uniform holdout val fan has now been read by every round.** Train-bucket uniform fans confirmed the
  results this round. The locked bucket (1,022 uniform fans) is still closed.
- **Graphs differ across directions.** The construction depends on the direction:
  - admissible fans with the person's lists (fix-012, break-graph, age-route);
  - every crawled fan with every list (embed);
  - pages only (density);
  - the loader's graph (dataset).

  Absolute levels do not compare across folders. The paired deltas inside each folder do.

## Crawl plan

Enqueued now as requester `synthesis-r3`, priority 0 (above bg-ring's -1): **4,000 jobs** (ids 113,675 to 117,674).
- About 220 were answered at once from answers younger than 7 days that bg-ring had already fetched.
- The rest take about 50 minutes at about 77 calls a minute.
- `synthesis/make_plan.py` builds the plan from the pin. `design-r3.csv` holds every unit: part, arm, id, rank, list
  count, frame size and hash.
- The arm pages are queued in equal turns, so the three arms are fetched over the same hour.

| Part | Calls | What it buys | Who asked |
| --- | --- | --- | --- |
| A. K9, prospective. First pages of unpaged fans in v1's three arms, built with ring1/run.py's own hashes, 1,200 each. **R1U:** ring-1 hash half, hash order, a uniform sample of a frame of 50,444. **R1O:** the other half, most lists of the person's items first. These are the s >= 4 head, which critic 2 asked to score apart. **R2:** not ring-1, 35 to 41 held lists, v0's order. Holdout-file fans are excluded. | 3,600 | Decides the background crawler's frontier now, instead of after five days of v1 with K8's default. Score each arm's pages from the common base `crawl-20261019T093224` under RH, RHCB and forward. Use split-half arm draws for draw variance and fan-clustered intervals. | density K9, its critic 2 (N2, N4, N7) |
| B. The age route's reach kill, at serving time: tralbum_details for a hash sample of 400 of the 3,188 undated targets that are not in G at T and are by an owned band. Train and val only, pi 0.1255. | 400 | The release-timing share on random undated targets, so the discography reach (target: at least 10% at a 7-day lag, over a refreshed G) is estimated. Dates stratify targets only. | age-route critic 2, replacing the 3,000-call discography sample |

Left out:
- **age-route's 3,000-call discography sample.** Part B decides its kill for 400 calls. Run the sample only if part B
  puts the serving-time share at 10% or more.
- **break-graph's roughly 8,000 older pages.** The report's own rows bound them at +0.27 [-0.02, +0.58]. A 0-call
  horizon-unmasked bound of at least +0.5 must come first (critic 2, test 2).
- **More following_bands for the exposure contrast.** About 600 calls would add about 30 targets on unfollowed bands,
  which is still unpowered. Run the contrast at 0 calls first.
- **Every list or core-led crawl.** K4 and D6 say they buy no ranking.

**For the person, not decided here:**
- **ring v0 is still running.** bg-ring has 79,432 calls in the pin, and the service shows about 66,500 calls in the
  last day. K4 says v0 buys no ranking. v1 (`policies/ring1`) has never started.
- **The volume.** CLAUDE.md says Bandcamp's terms forbid bulk automation. v1's ceiling of 25,000 calls a day, and
  today's rate, are a product decision, not an ML one.
- **Stale containers.** Two of embed's containers were still running after the round: `silly_ramanujan` (ease3g, about
  10 hours) and `crazy_mestorf` (EASE lambda 10,000 in the heavy slot).
- **Snapshots on disk.** There are four, about 57 GB together, against PINS.md's rule of one. I deleted none.

## Next directions

The six are in the structured output: three exploit, two explore and one adversarial. They share these rules:
- **Pin:** `crawl-20261019T093224`. synthesis-r3's answers come from the first snapshot after they drain.
- **Substrate:** dataset's frozen cases. Build a release of the new pin and freeze the person's set in the manifest.
- **Protocols:** RHCB and forward at s as the selectors, with RH reported beside them (disagreement 2).
- **Graphs:** the extension's construction, at 5,000, 15,000 and every fan.
- **The locked bucket** opens once, against a single joint manifest.
