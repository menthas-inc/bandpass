# r3-break-graph notes

Direction: attack "graph rankers (EASE, RP3, fixed 012) beat popularity for random fans" (Synthesis 2, uniform RH:
ease1000 - pop60m +7.30 [+6.17, +8.44]; RHC +4.96; TC +0.40 [-0.23, +1.01]).

## Reading (2026-10-18)
- BRIEF.md (all), r2/LEAD-REVIEW.md, r2/SYNTHESIS.md, lib/evalkit.py, baselines.py, bpdata.py, port012.py (head),
  r2/synthesis/rescore.py and analyse.py, r2/attack-pop notes and prereg, pop-ship r2b/carts.py and pops.py.
- Things that matter for the attack, read in the code:
  - `as_of` keeps list edges only for the person's own items, and `admissible` admits only crawled fans who sit on a
    buyer list of the person's items. So the ring crawler's buyer lists never enter the graph, and its fans enter only
    if they also bought one of the person's items. "Buyer lists leak the target" is therefore not a live artefact.
  - RH hides album entities. A fan's other albums by the same band stay in the history, so a hidden album's band
    siblings are visible. `bl.own_items` (history's bands and labels, popularity tie-break) is the brief's negative
    control and is not in the synthesis's twelve rankers.
  - `carts.strata` reads the 2,000-fan holdout file; the 5,000-fan file (pi 0.0345) is the current uniform holdout.
    Within a stratum pi is constant, so 1/pi weighting is a no-op inside it.
  - rescore.py caches `out/W.pkl` from the round-2 pin (00:25). Importing or running it on the new pin would silently
    reuse the old world. I load the new pin into my own W.pkl.

## Literature, and why it matters here
- Ji, Sun, Zhang, Li, "A Critical Study on Data Leakage in Recommender System Offline Evaluation" (TOIS 2023,
  arXiv 2010.11060): ignoring the global timeline lets a model use interactions from after the test point, and the
  leakage changes the relative order of models (BPR, NeuMF, SASRec, LightGCN), in either direction. Our RH is the
  random split they warn about: today's graph holds other fans' purchases made after a hidden item was bought. This is
  the artefact "other fans' later purchases leaking through the as-of-today graph".
- Sun, "Take a Fresh Look at Recommender Systems from an Evaluation Standpoint" (SIGIR 2023, arXiv 2210.04149): the
  same point, plus that popularity is time-dependent; a random split is unfair to popularity because "popular" must be
  measured at decision time. Under RH our pop60m counts the 60 days before *today* while targets are spread over years:
  popularity is evaluated at the wrong time by construction.
- Meng, McCreadie, Macdonald, Ounis, "Exploring Data Splitting Strategies for the Evaluation of Recommendation Models"
  (RecSys 2020): the split changes the model order; random splits favour CF methods.
- Cañamares & Castells, "Should I follow the crowd?" (SIGIR 2018): whether popularity wins offline depends on how
  observation relates to relevance. Under a random split the held-out set's popularity profile is the history's, not
  the next purchase's.
- Dacrema, Cremonesi, Jannach (RecSys 2019): RP3beta and EASE are the strong simple baselines; I keep them as the
  front-runner under attack and add no new model.
- Repeat consumption (Anderson et al. WWW 2014, "The dynamics of repeat consumption"; music studies of artist
  re-listening): in music the same artist recurs in one user's history. A random split puts a band's other releases
  on both sides, and an item-item model gets the band link for free. There is no paper I found that measures this as an
  evaluation artefact for album purchases; I measure it here (RHB).

## Plan (before any ranker row)
Ladder of protocols, each removing one candidate artefact, same rankers, same population:
- RH: the synthesis's protocol on the new pin and the 5,000 holdout.
- RHB: RH, but a hidden album hides every album of the same band the fan holds (band siblings out of history).
- RHC: whole 72 h carts hidden (synthesis's control).
- RHCB: carts and bands together.
- FWD: forward with today's graph: per fan, the targets are one random cart, the history is the fan's items before it,
  the fan's own later edges are removed; other fans keep today's edges. Isolates order reversal from leakage.
- FWD-asof: same cases, graph as of the cart's month start (strict like TC is not needed: non-strict as-of).
  FWD minus FWD-asof = other fans' later purchases leaking.
- Graph composition: RH with the graph limited to known-pi fans (no bg-round0, no ring fans) = overlap selection.
- Target and fan strata: by target degree (k-core centre vs tail), by fan's overlap with the person, ooe/offw strata.

## Run log
- 14:53 world.py on the pin: 8.44 M edges (3.74 M p100, 4.69 M list), 38,969 fans with a 100-item page; slim.py keeps
  4.15 M (lists of the person's items only). describe.py: today's graph 34,499 fans x 501,078 albums, 3.24 M edges,
  257k albums of degree 2+, 115k of 5+. Graph fans by requester: bg-ring 13,546, bg-round0 11,000, holdout 4,310,
  synthesis-r2 3,082, synthesis-r1 1,700, synthesis-r0 1,291, round0-pages100 1,000, depth-probe 500, r0-replay 201;
  4,470 page fans are not admissible (no list of the person's items holds them; ooe among them).
- Val fans with a page: uniform 949, R0 215, ooe 96, offw 47. Train: 3,028 / 601 / 303 / 110.
- Rates seen before the prereg: 38.3% of a uniform val fan's page albums have a same-band sibling on the page; 87.4% of
  page albums sit in a 72 h cart of 2+. Overlap with the person (lists of their items holding the fan): uniform median
  1, R0 median 16, ooe 0, offw 1.
- 18:58 UTC prereg.md frozen (sha256 ff181b9b..., prereg.sha256).
- Full-core EASE does not fit: the dual Gram is 34.5k x 34.5k (4.8 GB float32), eigh needs about three copies, and the
  one 16 GB slot is shared. easeK = EASE lambda 1000 on the 10,000 highest-degree albums, primal inverse (400 MB).
- First runs exit 137 at 0.9 to 2.5 GB: the Docker VM (23.4 GB) is full with other agents' jobs, so the VM kills, not my
  3 GB cap. Made scoring resumable (200-case parts), vectorised own (asserted equal to bl.own_items), freed the full
  edge table after the holdout is drawn, released 012's training rows after the fit. One chain at a time.
- 012n fitted weights on the RH graph: walk +0.92, pop +0.22, ownBand +0.83, nbBand -0.91 (the fixed port).
- 16:50 local: FWD/FWD-asof (D) and KP/RND (E) done; out/tables.md. D: leak registered (rp3 today - asof +1.77
  [+0.83, +2.74]); Delta(FWD-asof) rp3 +1.59 [+0.53, +2.72] still above zero, RP3* +0.78 [-0.34, +1.89]. E: selection
  does not inflate (Delta(RND) - Delta(KP) rp3 -1.28 [-1.92, -0.65]: the known-pi graph helps the graph more).
  Under RH on both graphs the negative control own (bands and labels, no walk) is the best ranker: 11.28 vs rp3 9.57.
- Post hoc (posthoc.py fwd, labelled so): 11.4% of FWD targets have their band in the history. On them graph >> pop
  (+7.2 as of) but own >> graph (16.25 vs 8.91). On the 88.6% band-new targets, as of: rp3 - pop60s +0.85 [-0.26,
  +1.97], RP3* +0.12 [-1.13, +1.31]: a tie. The forward win is band repeats plus leakage.
- RH val (uniform, 928 fans): rp3 - popall +9.04 [+8.07, +10.09], RP3* +10.37, 012n +10.40, and the negative control
  own +11.03 [+9.93, +12.17]: under RH a list of the history's bands and labels with no walk is the best ranker.
  Shuffle control: rp3-shuf - popall +0.07 [-0.06, +0.25] (harness fine). Popularity gets 0 R@100 on targets of
  degree < 50 in the RH graph; the graph wins every degree bin (F does not fire). G does not fire (ooe, offw, overlap 1).
- Post hoc (posthoc.py rh): 40.5% of RH targets have their band in the history; on the rest rp3 - popall is +3.23
  [+2.45, +4.10] and own +0.09.
- RHB (registered first test): the win survives, rp3 +5.09 [+4.32, +5.96], RP3* +5.46 [+4.64, +6.34]; own falls to
  +0.87; the fixed 012 falls to +1.46 [+1.03, +1.94] (its ownBand weight). Band repeats explain 42% [34, 51] (rp3) and
  46% [39, 54] (RP3*) of the RH Delta.
- RHC: rp3 +5.02 [+4.27, +5.85]; own +4.43 still (cart hiding leaves band siblings from other carts).
- FWD train first tries OOM: seven n x N score arrays per month. Chunked by 40 cases.
- RHCB val: rp3 +3.68 [+3.01, +4.47], RP3* +3.25, 012n +1.26, own +0.88. Carts and bands together explain 57% [48, 64]
  (rp3) and 67% [60, 73] (RP3*) of the RH Delta, 87% of the fixed 012's, 92% of own's.
- FWD train (2,236 uniform train fans): Delta FWD rp3 +3.53 [+2.82, +4.22]; FWD-asof +1.33 [+0.64, +1.98]; leak +2.20
  [+1.70, +2.76] (A2 replicates). Addendum 1 on train: A1 band-new, rp3@asof - pop60s +0.68 [+0.03, +1.29] (survives,
  by 0.03), RP3* -0.12 [-0.73, +0.48]; A3 own - rp3@asof on band repeats +8.95 [+6.51, +11.62]. Post hoc age split
  of band-new: release new (first seen within 60 d) pop60s beats rp3@asof by 2.43 [1.72, 3.20]; catalog rp3@asof
  +2.39 [+1.53, +3.25].
- RH train (C): rp3 +9.44 [+8.88, +10.00]; own +11.77 again the best. G pooled ooe + offw: rp3 +15.16.
- Kendall tau of the seven rankers' R@100 orders on uniform val: RH vs RHB 0.52, RH vs RHC 0.62, RH vs RHCB 0.43,
  RHB vs RHCB 0.90. RH's order is the odd one out: it puts own and the fixed 012 first, which band hiding drops to
  fourth and third.
- What failed: the capped EASE (easeK) was dropped mid-run for memory and is never reported; full-core EASE was not
  run (no kill fired, so the prereg does not require it). The first three hours were OOM retries.
- RHCB train (C, 2,782 fans): rp3 +3.50 [+3.15, +3.86], RP3* +3.42, 012n +1.39, own +0.75. C holds.
- The harness refused report.md (as in round 2); the report is the structured output only.

## After critique-1 (2026-10-18, evening)
- Read critique-1.md. Accepted as stated: RHCB halves the history (shares overstated), the "leak" bundles legal
  freshness and page-horizon depletion, deltas were against the best popularity ranker instead of the best baseline,
  A1 is not shown once corrected, tau RH vs FWD missing, direction 2's kill circular.
- Reproduced the critic's tau: RH vs FWD-asof on 2,230 common train fans over 5 shared rankers = 0.20 (RH own >
  RP3* > rp3 > popall > pop60m; FWD-asof rp3 > RP3* > own > pop60s > popall_s).
- Prereg addendum 2 written before any new row (sha e0183051 after a one-line count correction): B1 RHM, B2 cut at
  s / s-30 d / m0 / today plus page-horizon rows, B3 tuned non-graph baselines (pop windows 7-365, decays, band pop,
  own+pop60 merges k 10-100), B4 discovery against the best of them, B5 a stricter locked kill, B6 tau. Direction 2
  withdrawn untested (no unread fans short of the locked bucket).
- Found while writing fwd2.py: run.py's FWD-asof graph is `as_of(W2, NOW, edges=t < m0)`: edges are cut at m0, but
  fans are admitted, and the person's list edges kept, by what the person owns *today*. The masked walk therefore has
  two modes: strict (admission and list edges as of c, as B2 registers) and `m0x` (run.py's rule), and `m0x` is
  asserted equal to bl.rp3beta on run.py's Gm, today's to rp3beta on Gt. The first strict attempt failed that assert
  (0.027 of 0.168), which is how this showed up.
- fwd2.py walks on today's graph with later entries masked (1.4 s a case for 6 cuts x 2 rankers, plus 25 baselines);
  ties by tie_seed 0 for every ranker. run.py gained rhm (matched to rhcb), rhmb, rhmc.
- 19:37 fwd2 val (711 fans; B2-B4's registered population is train, val is the first look):
  - freshness rp3@s - rp3@m0 +0.08 [-0.50, +0.68]; later purchases rp3@today - rp3@s +1.83 [+1.05, +2.69]. The
    critic's freshness reading does not hold on val: the graph at the cart's start is no better than at the month start.
  - Of the later-purchase gap, same-fan later purchases (hp rows) +1.07 [+0.40, +1.88]; fans whose page starts after m0
    +0.62 today and -0.14 at s.
  - run.py's admission-by-today adds +0.13 [-0.06, +0.46] (rp3@m0x - rp3@m0): small, not zero in sign.
  - The best non-graph baseline is merge50 (own shelf of 50, then pop60): 3.65 at s vs rp3@s 3.69, +0.05 [-1.27,
    +1.35]. pop7 is the best popularity window (2.60 at s), pop60 2.14.
  - band-new: rp3@s - pop7@s +0.58 [-0.66, +1.89]; band repeats: own beats rp3@s by 8.5.
  - bandpop60 as registered (band's 60-day count) ranks whole catalogues of a few big bands: 0.19. Dominated, not a bug
    (median target rank 51,798; 67% of targets scored).
- Addendum 3 (C1, density control: today's graph thinned to the entry count at s) registered after reading val's B2,
  before any train row of it. fwd2.py gained a `thin` mode.
- 19:50 B1 train (2,782 uniform fans): Delta RHM rp3 +7.81 [+7.33, +8.26], RP3* +8.76; siblings vs RHM 55% [51, 59]
  (rp3), 61% [57, 65] (RP3*), 93% (own); history loss 13% and 14% of the RH Delta. The B1 kill (below 33%) does not fire.
- 20:40 train rows (the registered population), out/tables2.md:
  - B2: today - m0 +2.31 [+1.79, +2.86] = freshness s - m0 +0.47 [+0.27, +0.70] (registered) + later purchases today -
    s +1.83 [+1.37, +2.36] (registered). "Understates" (freshness >= half the total) not met. Same-fan later purchases
    (hp) +1.53; horizon fans +0.27 today, -0.03 at s; run.py's admission-by-today +0.10 [-0.03, +0.27].
  - C1: thinning today's graph to the entry count at s (kept 0.66) costs rp3 +1.11 [+0.63, +1.62]; at equal density
    today still beats s by +0.72 [+0.16, +1.25]. Density share 61% [36, 90] (rp3), 69% [49, 91] (RP3*): the
    registered "density explains" branch fires. Val is wide (30% and 90%). C1's second branch as written names the wrong
    difference (today - thin is the density part, not future content); I report thin - s as the future content.
  - B3: best non-graph merge50 (shelf 50 + pop60) 3.34 at s; rp3@s 3.85: +0.51 [-0.23, +1.24] R@100, R@20 +0.55 [+0.09,
    +0.99], nDCG@20 +0.42 [+0.14, +0.72]. RP3*@s -0.13 [-0.83, +0.53]. Val and train both pick merge50 (all targets)
    and pop7 (band-new), so picking the baseline on the scored fans did not move it.
  - B4: band-new rp3@s - pop7@s +0.44 [-0.29, +1.18] (99% [-0.50, +1.40]): not shown. B5 frozen: pop7@s.
  - Band repeats: merge100@s 17.62, own 15.47, rp3@s 7.24.
  - B6: tau 0.00 [-0.33, +0.33] on 4 shared rankers at m0 and at s; 0.20 on the critic's 5 (reproduced).
  - B1 extras (val): RHB vs RHMB 39% [30, 48] (rp3), 43% (RP3*); RHC vs RHMC 38% [30, 46], 42%.
- Price for direction 2: 14,657 of 33,526 full-page fans have their whole page after 2025-10-01, 7,387 after
  2026-04-01. One older page each restores the earliest cut's density for most of them.
- Not done: full-core EASE (does not fit 3 GB; the heavy slot was not tried), a router run (withdrawn), the person.
- 20:50 The harness refused report.md again; the revised report is the structured output. Supporting tables: out/tables2.md.
