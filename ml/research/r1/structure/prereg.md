# r1-structure pre-registration

Written 2026-10-17, before any ranker was run on the pinned snapshot. The only thing run before this file is `explore.py`
(population counts, closeness quantiles and the in-sample degree of the fan task's targets; no ranker, no metric).

Snapshot: `data/snapshots/crawl-20261017T184704.db`. Protocol: `lib/evalkit.py` unchanged. 0 crawl calls.

## Setup fixed in advance

- Cutoffs: T1 = 2026-07-01, T2 = 2026-04-01, T3 = 2026-01-01; horizon 90 days; validation bucket only.
- Populations of the fan task, all from the same rows (a case's scores do not depend on the other cases, except
  EASE's dropped rows, which now drop every evaluated fan):
  - **R0**: the round0-pages100 fans (the synthesis SQL). The random set; primary for every claim.
  - **FULL**: every validation fan with a 100-item page. Secondary.
  - **NEW**: FULL minus R0 (mostly the 742 top-overlap bg-round0 pages, plus r0-replay's). Never used in round 0, so
    an out-of-sample population for round 0's frozen configs.
- Admissibility: **strict** (`as_of(strict=True)`, min_shared 9) is the judging setting. Non-strict at T1 is run as
  the reproduction of round 0's table and for the population axis below (strict removes every fan under 9 shared).
- Units: track, album, band, label.
- Selection: each family's config is selected on R0, strict, T1, per metric (R@20, R@100, AUC), and frozen for T2,
  T3, the other populations and the person. Popularity is selected the same way per metric (metric-tuned).
- Interval: paired bootstrap, 2,000 resamples, fans resampled (fan-clustered); the person by origin then target.

## Families (12 configurations each, equal budget)

Existing: `pop|w` (12 windows), `rp3|a,b` (12), `ease|l` (12, degree-2 core), controls `ctl|random`, `ctl|own`,
`shuf-rp3|a,b` (12). `012` (12) at album and label, T1, non-strict only (the port verification).

New, the attack:
- `blend|w,g`: log(1 + pop_w) + g * log(1 + rp3/m), rp3 = RP3(a=0.5, b=0), m = the case's median positive rp3 score.
  w in {30, 60, 120, 365}, g in {0.5, 1, 2}. Popularity plus structure: if structure adds anything over popularity,
  this is where it shows.
- `rrp3|w,a`: RP3 (beta 0) whose last step (fans to items) uses only edges dated in [T - w, T). "What the case's
  co-buyers bought recently." w in {30, 60, 120, 365}, a in {0.5, 0.75, 1.0}.
- `wrp3|w,a`: RP3 (beta 0) on the subgraph of edges dated in [T - w, T) only (both steps), the case's own full history
  as the start. w in {60, 120, 365, 730}, a in {0.5, 0.75, 1.0}.
- `core{k}-rp3|a,b` and `core{k}-pop|w` for k in {2, 3, 5}: the same 12 configs with every entity of in-sample degree
  below k unranked (a product cut: only recommend the k-core).
- Person only, the "what replaces it" test: `gpop|acc` (Bandcamp's also_collected_count, max over the entity's keys;
  current totals, so it leaks the future in the global baseline's favour) and `gpop|out` (in-sample count among the
  r0-replay out-of-ego fans before T, who are not in the as-of graph).

## Hypotheses and kill criteria

S0 (reproduction, not a hypothesis). On R0, non-strict, T1, the round 0 album numbers reproduce within their
intervals: pop w=60 R@100 near 2.80, rp3 a=0.5,b=0 R@20 near 0.92, ctl own AUC near 77.5. A gap larger than the
interval is reported as a snapshot effect (more fans in the graph), not hidden.

S1 (blend). At album, `blend` selected on T1 beats metric-tuned popularity on R@100 at T1, T2 and T3, strict, R0.
- Prediction: no. The ego graph's popularity is already a co-purchase signal (every admissible fan is a co-buyer of the
  person), so the walk adds little to it.
- Kill: any of the three intervals includes zero or is below.

S2 (recent co-purchase). At album, `rrp3` or `wrp3` (best of the two families on T1, selected per metric) beats
metric-tuned popularity on R@20 and R@100 at T1, T2, T3, strict, R0.
- Prediction: R@20 is where a recency-weighted neighbourhood could win (the head is recency); 1 in 3 chance.
- Kill: the same rule, per metric. A metric that survives is reported alone; a family winning only one metric is not
  a direction unless that metric is R@100 (the synthesis's primary).

S3 (core). Restricting the universe to the k-core raises co-purchase's margin over popularity: the paired R@100
difference (`core{k}-rp3` best minus `core{k}-pop` best, both tuned on T1) rises with k, and at some k is above zero
at T1, T2, T3, strict, R0. The ceiling at k is reported beside it (it must fall; the question is whether the margin
buys more than the ceiling costs).
- Kill: no k gives an interval above zero at all three cutoffs.

S4 (population). The margin of the selected co-purchase config (`rp3`, R@100-selected) over R@100-tuned popularity is
largest in the most niche tertile of fans (tertiles of the median in-sample log degree of the case's history, cut on
each cutoff's own population) and in the lowest closeness tertile (s, the person's items the fan was listed on before
T), strict, R0 and FULL pooled per cutoff.
- Kill: in the predicted tertile the interval includes zero at any of T1, T2, T3.
- Also reported, as asked, non-strict: s >= 3 against s < 3 (explore.py: 19 of 327 T1 album cases have s < 3, so
  this split is descriptive only).

S5 (unit). Round 0's band configs, frozen (R@20: rp3 a=0.75,b=0; R@100: rp3 a=0.5,b=0.25), against round 0's frozen
band popularity per metric (R@20 pop w=180; R@100 pop w=540; the T3 choices), on NEW at T1, T2, T3 strict. A fresh
population for a frozen config.
- Kill: any interval includes zero (it died at T3 on R0 already; this asks whether the new fans revive it).

S6 (reach against ceiling). For every unit, ranker reach (share of targets scored), R@100 / ceiling, and the oracle
"perfect ordering" recall@100 (per case, min(in-universe targets, 100) / targets), beside the best baseline. Descriptive. If tuned popularity's R@100 is under a tenth of the
ceiling at every unit, the ranker, not the crawl, is the person's binding constraint at the head; that is the fact
reported, with no kill.

S7 (012 port, the verification). On every album validation fan at T1, non-strict (round 0's setting, 40 fans then):
(a) the share of targets in the port's pool before and after the 1,000 cut, (b) the genre-neighbour term's share of
the prior's variance in the pool, (c) the port's ranker reach and RP3's.
- Verified if: after-cut reach is under 10% while RP3 (a=0.5, b=0) ranker reach is above 20%, and nbGenre carries
  more variance than any other prior feature. Refuted otherwise; the numbers are reported either way.

S8 (what replaces it, on the person). If S1 to S5 all die, the round's fact is "co-purchase adds nothing over
popularity here", and the replacement claim tested on the person's pre-ship album holdout (9 origins, strict and
non-strict) is: **the ego graph's in-sample popularity beats global popularity** (`pop|w=60` against `gpop|acc` and
`gpop|out`), R@100, origin-level interval above zero (a lower bound of exactly 0.00 does not count).
- If it holds, the signal is the crawl's selection of fans, not the walk over them.
- Kill: the interval includes zero against either global baseline. Then "nothing is proven on the person" is written.
- Also reported: ego popularity against `ctl|random` (a sanity floor) and against `shuf-rp3` (the walk's own control).

## Multiplicity

Five directional tests (S1 to S5), each needing three cutoffs. No correction beyond the three-cutoff replication; any
survivor is labelled with how many configurations its family tried. Strata and target-degree breakdowns are
diagnostics, not claims.

## Addendum 1, 2026-10-17 15:35, after the first look at T1 (album and band, point estimates) and before T2, T3, any paired interval, or the runs below

What I saw: at strict T1 R0, `blend` leads popularity on R@20, R@100 and AUC at album, and `rrp3` is second on
recall. No interval was computed. Before believing a blend win is *co-purchase*, two controls the prereg lacked:

- **`pop2|w,g`**, a stronger popularity: log(1 + pop_w) + g * log(1 + pop_all / m), m the median positive pop_all,
  the same 12 (w, g) as `blend`. The blend mixes a short window with RP3(b = 0), which is close to all-time
  popularity; a two-window popularity may be all it is. **From here on "popularity tuned for the metric" is the better
  of `pop` and `pop2` on R0 T1 for that metric** (24 popularity configs against each family's 12, which favours
  popularity).
- **`shufblend|w,g`**: the blend with RP3 run on `shuffle_X(G, 0)` (degrees kept, co-purchase gone), the same frozen
  config as the selected blend. And **`shufrrp3`**: `rrp3` with its first step on the shuffled graph, the selected
  config. The family counts as co-purchase only if it beats its shuffled twin with an interval above zero at T1, T2
  and T3 (R0, strict), in addition to S1/S2's rule against the stronger popularity.

Kill rules S1 and S2 otherwise unchanged. Run by `controls.py` on the same cases (rows pair exactly).

## Addendum 2, 2026-10-17 18:05, after the band result and the person's tables, before bridge.py is run

Seen: band RP3 beats the stronger popularity at T1-T3 (fan, strict, R0) and its shuffled twin; album co-purchase
does not. Transfer tau at band (rp3 + EASE configs, R@100) 0.67 [0.25, 0.74]. The product ranks albums, not bands.
Round 0's H6/H6b (band order) and H7 (LR with band RP3 as a feature) carried nothing to albums, on the old snapshot.

S9 (the bridge). An album's score = log(1 + pop_w(album)) + g * log(1 + B(band of album) / m), B = RP3(a=0.75, b=0)
at the band unit from the case's band history (history bands keep their walk score, so new albums of owned bands
can rise), m the case's median positive B. w in {30, 60, 120, 365}, g in {0.5, 1, 2}: 12 configs, selected on R0
strict T1 per metric, frozen. Twin: the same with B from the shuffled band graph.
- Kill: R@100 against the stronger popularity (pop or pop2, tuned) includes zero at any of T1, T2, T3 (R0, strict),
  or the twin comparison does. R@20 and AUC reported, not decisive.
- Person: reported (album, pre-ship, origin-level), not decisive.

## Addendum 3, 2026-10-17 17:50 EDT, after critique-1 and before any of the runs below

Written after reading critique-1.md. Nothing below has been run. Earlier kill criteria are not moved: S5 stays killed,
and the report's band claim stays labelled post hoc (found in the unit grid, not pre-registered). These are new tests
with their own kills. Pinned snapshot unchanged (crawl-20261017T184704), 0 crawl calls. The discography half of
direction 2 needs the owned band_details that the running crawl is still collecting (1 in the pinned snapshot), so it
is not tested this round.

Frozen configs (selected on R0 strict T1 in this round, never re-selected): band `rp3|a=0.75,b=0.0`; band popularity
`pop2|w=30,g=2` and `pop|w=730`; twin `shuf-rp3|a=0.75,b=0.0`. Album `pop2|w=30,g=0.5`; 012 shipped `012|l2=0.01,steps=120`.

P1 (band on the person, powered). The person's carts (`ek.cart_origins`, 72 h gap, since 2024-01-01), pre-ship, strict,
band unit, each cart a case predicted from the graph as of the moment before it. Interval: carts resampled whole
(4,000 resamples); a quarter-clustered interval (carts grouped by calendar quarter, quarters resampled) is reported
beside it as the robustness check.
- Kill the band direction for the person if rp3 minus pop2, or rp3 minus pop w=730, on R@100 has an interval that
  includes zero, or rp3 minus its shuffled twin does. All three must be above zero on the cart-level interval.
- R@20 and AUC reported, not decisive. Also reported: the minimum detectable difference (1.96 x the bootstrap SE x 2).

P2 (a replication that can fail). The train-bucket fans (never cases in this round or round 0) with 100-item pages,
strict, T1, T2, T3, the frozen configs. Primary population R0-train (the random sample's train fans); FULL-train
secondary. And T4 = 2025-10-01 (target window ends before T3, so labels do not overlap T1-T3), val and train pooled.
- Kill: rp3 minus pop2 R@100, or rp3 minus the twin, includes zero at any of T1, T2, T3 on R0-train. T4 reported, its
  kill the same rule on its own (reported beside, not combined).

P3 (012, three cutoffs). Fan task, R0 val, strict, T1 to T3, album: pop2 minus shipped 012 on R@100 (the report's own
kill: includes zero at any cutoff kills "retire 012"). AUC compared on order, not reach: (a) within the port's scored
pool, each target the port scores ranked among the pool by both rankers; (b) pop2 cut to its own top 1,000.
On the person: the same pairing on cart origins at album if the port's run time allows; reported, not decisive.

P4 (transfer on the decision). Point Kendall tau of R@100 at band between fan R0 T1 and the person (quarters and
carts), over configs including popularity. No bootstrap interval for tau (resampling both sides biases it down; the
critic showed it excludes its own point). Decision check reported instead: for each family that holds on fans, the
person's sign and interval of (family best minus pop2).

P5 (closeness). Band rp3 minus pop2 R@100 on the top decile of closeness s per cutoff, T1 to T3 pooled, fan-clustered
interval, val and train fans together. Descriptive: it is the fan-task stratum nearest the person, and a margin there
at or below zero is reported as evidence against transfer.

## Addendum 4, 2026-10-17 about 17:57 EDT, after P1's run finished and before any P1 number was read

P1's run log shows only 15 carts with a new-band target since 2024-01-01 (9 quarters had 193 targets; carts give
about the same targets in 15 cases), so the cart protocol adds less power than the critic hoped. Added, secondary:
the same P1 comparisons on carts since 2021-01-01 (strict). Reported beside P1, never instead of it; P1's kill stays
on the 2024 carts as written.

## Addendum 5, 2026-10-17 18:01 EDT, after P1 to P5 were read, before the run below

Read: P1 kills band for the person (rp3 minus pop2 on 2024 carts +0.82 [-1.36, 3.33]); P2 replicates the fan-task band
win on train fans at T1 to T4; P5 shows no shrinkage in the closest decile (+2.92 [1.97, 4.00]). So the fan task and
the person disagree even for the fans closest to the person. A candidate reason: in the fan task, `pop` counts the
person's neighbourhood, not the case fan's; for the person, every graph fan is a co-buyer, so `pop` already is
co-buyer popularity. The fan-task mirror of the person's popularity is popularity among the case fan's own co-buyers.

S10 (mechanism). `cbpop|k,v`: for each case, count over the graph fans who share at least k history entities with the
case (the case's own row excluded) of each entity they have; v = all (one window) or two (the pop2 form,
log(1 + count in the last 30 days) + 2 log(1 + all-time count / median)). k in {1, 3, 9}, 6 configs. Selected on R0-val
T1 for R@100, frozen; tested on R0-train at T1, T2, T3, band, strict.
- Prediction: the band win is mostly personal popularity, so rp3 minus cbpop is under a third of rp3 minus pop2.
- Reading: if rp3 minus cbpop includes zero at any of T1 to T3, the fan-task band win is explained by fan-centred
  popularity, which the person's `pop2` already has: consistent with P1, and the walk has no residual structure to
  offer the person. If it is above zero at all three, the walk adds structure beyond one hop on fans, and the
  person's null is power or something else. Either way it is a mechanism finding, not a product claim.
- Also run on the person's carts (2024): cbpop minus pop2, reported only.

Note on clocks (added 18:10 EDT): the times written in addenda 1 and 2 and in notes.md before this review came from
the notes' running clock, which critique-1 found about an hour ahead of the file clock; the file times (prereg
16:41:37, bridge.py 16:41:55) are the evidence of order for those two. Addenda 3 to 5 use the system clock (EDT).
