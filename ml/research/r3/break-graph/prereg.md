# r3-break-graph pre-registration

Written 2026-10-18 before any ranker row on the round-3 pin was computed. Seen so far (describe.py, no ranker):
population sizes, graph size, and two rates: 38.3% of a uniform val fan's page albums have a same-band sibling on
the same page; 87.4% of page albums sit in a 72 h cart of two or more.

Pin `crawl-20261018T183556`, world loaded by `world.py` (lib's `load_world`, unchanged), slimmed by `slim.py` (buyer-list
edges of items the person never had dropped: `as_of` and `admissible` never read them). Album unit. 0 crawl calls.

## The claim under attack

Synthesis 2: under the random holdout (RH) graph rankers beat popularity by 7 to 9 points of R@100 on random fans.

## Population, rankers, statistic

- Cases: val-bucket fans with an exact page in the uniform holdout (the 5,000 file, pi 0.0345), R0, ooe, offw. Strata
  reported apart; inside a stratum pi is constant so the weight is a no-op. Uniform val is the deciding stratum.
  Train-bucket uniform fans: the confirmation run named in C below. The locked bucket is never read.
- Rankers, all frozen (no tuning here): pop60m (page months, window ending at the graph's T), pop2, popall; rp3
  (a 0.5, b 0), RP3* (a 0.5, b 0.25); own (`bl.own_items`, the negative control: the history's bands and labels,
  popularity tie-break); 012n (the port with critic 2's no-fill fix, as in rescore.py) and easeK (EASE^R lambda 1000 on
  the 10,000 highest-degree albums, primal: full-core EASE does not fit, see notes) where the protocol lists them.
- **Delta(P)** = graph - best pop on protocol P: for g in {rp3, RP3*}, R@100(g) - R@100(best of pop60m, pop2, popall
  by level on that protocol and stratum), in points, paired fan bootstrap (2,000 resamples, seed 0). R@20 beside.
- **"The win survives P"**: Delta(P) lower bound > 0 for at least one of rp3, RP3* on uniform val.
- **"P kills the win"**: Delta(P) upper bound <= 0 for both rp3 and RP3*, and for easeK and 012n where run (if rp3 and
  RP3* lose but easeK or 012n are not run, the full-core EASE is run on that protocol before the kill is declared).
- **"Undecided"**: neither.
- **Explained share** of artefact A: 1 - Delta(A) / Delta(RH), fan bootstrap over fans in both (cases differ between
  protocols, fans are resampled jointly). Reported, not a kill.

## Tests (each removes one candidate artefact; first test: RHB, 0 calls)

**A. Band repeats: RHB.** As RH, but hiding an album hides every album of the same band on that fan's page (union by
band, drawn in a seeded random order until 20% (at least 2) is hidden). No target's band is in its history.
- Kill: "RHB kills the win". Secondary: own - best pop under RHB (own's band term has nothing to find; it should drop
  to its label term).

**B. Cart siblings: RHC** (synthesis's control, re-run on this pin) and **RHCB** (carts and bands united; the strongest
in-protocol attack). Same kill on each.

**C. Confirmation.** RH and RHCB on train-bucket uniform fans: the verdict from uniform val must hold in sign there.
If the two disagree, the verdict is "undecided".

**D. Leakage through the as-of-today graph: FWD vs FWD-asof.** Per uniform val fan, one seeded random 72 h cart
starting in [2025-10-01, 2026-10-01); history = the fan's page albums before the cart (>= 3 in the graph); targets = the
cart's albums minus history minus the person's. The case fans' own edges at or after the cart's start are removed from
every source.
- FWD: the graph is today's (other fans keep their later purchases).
- FWD-asof: the same fans, only edges dated before the cart's month start m0 (12 graphs).
- Both rank the same candidates (entities present at m0) with the same popularity vectors (pop60s and popall_s:
  day-precise counts on edges dated before the cart's start). So rp3_FWD - rp3_FWDasof isolates later purchases.
- Leak registered when rp3_FWD - rp3_FWDasof (and the same for RP3*) has lower bound > 0. Leakage "explains the win"
  when also Delta(FWD-asof) upper bound <= 0 while Delta(FWD) lower bound > 0.
- Order reversal and target timing (RH -> FWD) are reported, not killed: the populations of targets differ.

**E. Overlap-selected rows: KP vs RND.** RH's cases, graph rows limited to (KP) known-pi fans (uniform 5,000 holdout
pages, round0-pages100, r0-replay, the off-world design of synthesis-r0, synthesis-r2's design-v3) plus the case
fans; (RND) a seeded random subset of today's graph fans of the same size plus the case fans. Same cases and targets,
so paired.
- Selection inflates the win when Delta(RND) - Delta(KP) lower bound > 0 for both rp3 and RP3*.
- Selection kills the win when Delta(KP) upper bound <= 0 for both.

**F. The popular centre.** Under RH, Delta by target degree in the RH graph: 0 (unreachable), 1-4, 5-9, 10-49, 50+.
- "Centre artefact": Delta on targets of degree 1-9 has upper bound <= 0 for both rp3 and RP3*. Survives the tail when
  the lower bound is > 0 for either.

**G. The holdout's draw.** Delta on ooe and offw (buyers outside the person's lists, and off-world fans), val and
train pooled because val alone holds 96 and 47 fans; and on uniform val split by the fan's overlap with the person
(on 1 of the person's lists vs 2+).
- "Draw artefact": Delta upper bound <= 0 on ooe+offw pooled, or on the 1-overlap uniform fans.

**Controls.** rp3 on a shuffled graph (`shuffle_X`) under RH: rp3_shuffled - best pop must have upper bound < 2
points, else the harness is suspect and every result here is reported as untested.

Multiplicity: 7 tests, each with two graph rankers; no correction, every claim labelled with its count. A "survives"
verdict that rests on one ranker at one protocol is said so.

## Addendum 1 (written after D's val rows and the post hoc band split were read; before any train-bucket FWD row)

The post hoc split (posthoc.py, val) put the whole forward as-of win on targets whose band is already in the history.
It is confirmed or refuted on train-bucket uniform fans, which no row here has touched:
- A1 (discovery): FWD-asof, targets whose band is not in the case's history. "Graph beats popularity for new bands"
  survives if rp3@asof - pop60s or RP3*@asof - pop60s has lower bound > 0; "not shown" if both intervals include zero;
  "popularity wins" if both upper bounds < 0.
- A2 (leak replication): rp3@today - rp3@asof on all targets, lower bound > 0.
- A3 (band repeats): on targets whose band is in the history, own - rp3@asof lower bound > 0.

## Addendum 2 (2026-10-18, after critique-1; before any row of the tests below)

Seen before writing this: critique-1.md and its numbers (RHM on uniform val: share vs RHM 49% rp3 and 59% RP3*;
popularity at m0; the leak by cut period; RH vs FWD-asof tau 0.20). Nothing above this addendum is changed: the
earlier kills stand as written, and the criteria here are added beside them. Population for B2 to B5: the train-bucket
uniform FWD cases already drawn (out/spec_fwd_train.parquet, 2,236 fans scored). The locked bucket is not read.
Ties in the new forward run break by a seeded random order (tie_seed 0), for every ranker alike.

**B1. History-matched holdout (RHM).** Per fan, a seeded random set of albums of the same size as that fan's RHCB
hidden set, hidden album by album (no grouping). Run on uniform val and on train (the RHCB train fans).
- Share vs RHM = 1 - Delta(RHCB) / Delta(RHM), joint fan bootstrap over fans in both. This replaces "share vs RH" in
  every claim about siblings.
- "Siblings explain about half of the RH margin" is withdrawn if the train point estimate of share vs RHM is below
  33% for rp3 or for RP3*.

**B2. Freshness vs later purchases.** The forward cases, scored with the graph cut at m0 (the month start, as before),
at s - 30 d, at s (the cart's start, per case: every edge and every admission dated before s) and today. Plus a
page-horizon control: the graph rows limited to fans with a page edge before m0 (hp), today and at s. Same candidates
(entities present at m0), same histories, same targets. The walk on a cut is computed on today's graph with the
later entries masked; at m0 it must reproduce rp3@asof (asserted).
- Later purchases (leak proper) = rp3@today - rp3@s; registered when its lower bound > 0.
- Legal freshness = rp3@s - rp3@m0; registered when its lower bound > 0.
- "The as-of margin understates the graph" when the freshness point estimate is at least half of rp3@today - rp3@m0.
- Same-fan later purchases = rp3@today_hp - rp3@s_hp, reported.

**B3. The best non-graph baseline.** At each cut c in {m0, s}: popularity over windows 7, 30, 60, 180, 365 days
before c; exponential decay with half-lives 30 and 90 days; band-level popularity (the band's 60-day count, album
60-day count as tie-break); own (as before); own-shelf + popularity merges: the top k own-positive candidates (by own,
ties by pop60@c), then everything else by pop60@c, for k in 10, 20, 50, 100. The best non-graph baseline at c is the
best of these by R@100 level on the scored population itself: tuned on the fans it is scored on, so it favours the
baseline. Every graph delta is reported against it, at R@100, R@20 and nDCG@20, cut matched (graph at c against the
baseline at c).

**B4. Discovery, restated.** On targets whose band is not in the case's history, pre-named ranker rp3 (a 0.5, b 0)
with the graph at s, minus the best non-graph baseline at s chosen on that stratum (B3's rule).
- "The graph beats the best baseline for discovery" survives on train if the R@100 lower bound > 0. It is reported with
  a Bonferroni interval over this addendum's 6 registered comparisons (B1 x2, B2 x2, B4, B5 is not run) and with R@20 and
  nDCG@20 beside it; a claim that holds only uncorrected is said so.

**B5. Locked bucket, direction 1 (new, stricter; the earlier criterion stands beside it).** When the locked bucket is
opened once: same forward construction on locked uniform fans, rp3 (a 0.5, b 0) with the graph at s, against the best
non-graph baseline whose configuration is fixed now as the one B3's rule picks on train band-new targets. The claim
"the graph beats the best non-graph baseline for discovery" survives only if the R@100 lower bound > 0; R@20 is
reported beside it and the claim is labelled "R@100 only" if R@20 includes zero.

**B6. Protocol agreement.** Kendall tau between the RH order and the forward order (at m0 and at s) on common train
fans, over the rankers both share. Reported, not a kill.

**Direction 2 (the segment router)** is withdrawn untested: both visible buckets were read by the analysis that
suggested it, so no fresh fans remain short of the locked bucket, which B5 already spends.
- Correction, appended minutes later and still before any row: B4's Bonferroni count is 5 registered comparisons
  (B1 x2, B2 x2, B4), so the corrected interval is the 99% one (alpha 0.05 / 5).

## Addendum 3 (2026-10-18, after B2 and B3 on val were read; before any train row of B2 to B4 and before this test)

Seen: B2 and B3 on uniform val (fwd2_val): rp3@s - rp3@m0 +0.08 [-0.50, +0.68]; rp3@today - rp3@s +1.83 [+1.05, +2.69].
The graph at s is still thinner than a crawl made at s would be (pages are the newest 100 as of today), so "later
purchases" may be partly density. Test, train uniform FWD cases:
**C1. Density control.** rp3 on today's graph thinned at random to the entry count of the graph at s (per case; each
entry kept with a fixed seeded uniform draw below that fraction; the case fan's own row kept whole).
- Density share = (rp3@today - rp3@thin) / (rp3@today - rp3@s), fan bootstrap.
- "Density explains the later-purchase gap" if the share's point estimate is >= 50%; "future content explains it" if
  rp3@thin - rp3@s has an upper bound <= 0 is NOT what decides it: it is decided by rp3@today - rp3@thin having a lower
  bound > 0 (future content beyond density) together with a share below 50%.
