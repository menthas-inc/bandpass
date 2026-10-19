# Critique 1 of r0-testbed

Critic 1, 2026-10-17. I read BRIEF.md, prereg.md, notes.md, lib/evalkit.py, lib/baselines.py, run.py, analyse.py, two_cutoffs.py, ceiling_gain.py and the tables. I reran checks on the stored rows (out/, out_T2/, out_strict/) and on the pinned snapshot. My scripts are in `scratch/critic1/` (rows_checks.py, world_checks.py, metric_tuned.py). Nothing was fetched.

## Verdict: promising, but only as a fan-task fact at the band unit

The testbed is sound, and it is the most useful thing in this folder. The band-unit result on the fan task survives every check I could throw at it. Everything built on top of that result does not hold up:

- the label claim;
- the AUC margins;
- transfer to the person;
- the product direction;
- the crawl slope.

## What I checked and what held

- **Cutoff.** `as_of` keeps edges with `t < T`. 20-item edges are dated at their month's last ms, so a June purchase exists at July 1 00:00, which is correct. 100-item edges use `purchased`, and lists use `mod_date`. The undated export lists are never used. The self-check asserts that `Tm.max() < T`.
- **Popularity.** In-sample, windowed on each edge's first time before T. The fan's own row adds only to history entities, which are masked.
- **Self-exclusion.** RP3beta zeroes the case's own row and uses degree minus 1 on history. EASE drops the evaluated rows from the Gram matrix.
- **Buckets.** Fixed md5 hash. The locked bucket raises unless it is explicitly opened.
- **Negatives.** None are sampled: the full as-of universe is ranked.
- **Cherry-picking.** Not found. Band at T1: 48 fans better, 12 worse, 111 tied. The gain is not carried by a few fans.
- **Selection inflation** (the co-purchase side picks from 24-36 configurations against popularity's 12):
  - At T2, popularity picked with hindsight (`pop|w=270`, 2.25%) still loses to the best RP3 (3.52) and the best EASE (3.60).
  - At band, the median EASE configuration (3.65) beats the median popularity configuration (2.70).
  - The median RP3 configuration (2.66) only ties: the RP3 win is one configuration (a=0.75, b=0). EASE is the robust family.
- **Pooled interval clustered by fan** (188 distinct fans, not 314 independent cases): band +1.46 [0.83, 2.08], label +1.85 [1.08, 2.65]. Clustering barely changes them.
- **Band R@100 against popularity tuned for R@100** (`pop|w=540`): T1 +3.45 [2.25, 4.72], T2 +2.52 [1.36, 3.75]. This holds.
- **Strict admissibility** (fan task, band): +1.58 [0.88, 2.33]. This holds.

## Fatal to the claims as written

1. **Label is not a second unit.** In the T=2026-07-01 graph, 13.1% of label-unit entities are real labels, and 76.2% of label targets are the band fallback. The same 169 fans appear in both tasks. Label and band are mostly one measurement, so "band and label both win" and the two transfer taus (0.61 and 0.64) are near-duplicates, not corroboration. In addition, label EASE loses AUC to popularity tuned for AUC (`pop|w=1095`) at both cutoffs: -1.76 [-2.98, -0.63] and -1.78 [-3.04, -0.48]. Its R@100 at T2 includes zero: +0.58 [-0.99, 2.09].

2. **The AUC margins compare against a popularity config that was not tuned for AUC.** Popularity was selected on R@20, which picks short windows. A short window leaves most candidates unscored, and they tie at the middle, so the AUC of popularity rises mechanically with the window on both tasks: band fan task 71.4 at 30 days, 80.0 at 1,095 days; person 62.7 and 83.5. Against `pop|w=1095`:
   - the band AUC gain is +1.20 [-0.07, 2.35] at T1 (interval includes zero) and +2.25 [0.61, 4.05] at T2, not +4.36;
   - on the person, all-time popularity has a *higher* AUC (83.5) than the selected RP3 (82.4), and the paired difference is -1.17 [-7.56, 5.08].

## Major issues

- **Transfer was argued on a switched metric.** Selection is on R@20, but at band the R@20 tau is 0.31 [-0.28, 0.46], which includes zero. The report moved transfer to AUC, where the popularity family's tau of 1.00 is the mechanical window effect above. Without popularity, the RP3+EASE configurations give an AUC tau of 0.55 and an R@100 tau of 0.71. These are point estimates with no interval. That is weak, honest support for a co-purchase family *ordering* its own configurations alike on both tasks. It is not support for "co-purchase beats popularity on the person". On the person, against popularity tuned per metric, every band and label sign is negative or zero: band R@100 -1.35 [-8.22, 4.26], AUC -1.17.
- **The direction was formed after the result.**
  - Prereg H2 predicted that popularity wins at band. It lost, a clean falsified prediction.
  - The label unit and the second cutoff were not pre-registered.
  - The direction's two kill criteria exist only in the structured report, not in prereg.md.
  - prereg.md is untracked in git, so "written before" cannot be checked: its mtime (13:46) is the addendum's.
  - The T2 replication is genuine out-of-selection evidence, because its configurations were fixed by T1.
- **The PoC is the third try at the same bridge.** H6 and H6b (band to album) both failed. The learned release step has 4 or more features and an unbounded configuration space, and it is scored on the same validation fans. Without a pre-registered feature set, budget and model class, a pass at try three is a forking-paths result. Kill (1) also does not kill the direction: it pivots to "ship band lists", which has no person evidence.
- **"A third of the person's purchases are repeat bands" argues for a different baseline, not for this direction.** Those purchases are excluded from the targets. A recommender that surfaces "new releases from bands and labels you own" is not tested, and it may beat everything on the person's undiluted purchases. Report the person's metrics with repeats included, against that control.
- **Strict sensitivity is missing exactly where the bet is.** out_strict has no label task at all and no band person part (exit 137). The crawl ranked fans by overlap with the whole collection, future targets included. That selection leak was measured only at track and album.
- **Direction 2 (finish the 100-item pages):**
  - The ceiling replay uses non-strict admissibility. The upgraded fans were selected partly for sharing the person's future items, so part of the slope may be selection on the outcome. Rerun ceiling_gain.py with `strict=True`.
  - Only random upgrade orders were replayed. The person's steering asks for density-targeted crawling against overlap-first at equal budget. The data to test whether the first 2,000 should be chosen by a reward (shared count, list recency, core overlap) rather than by hash is already cached in the 1,000 fans. It costs 0 calls.
  - The kill criterion "the person's AUC or R@100 does not move" cannot be decided: band person R@100 intervals are about ±7 points with roughly 10 carts. Use the fan task with a stated threshold, plus the ceiling slope.
  - The +30 points at album is an extrapolation of a union-coverage curve, which must saturate. The report says so; keep it out of any decision.
- **The person's holdout is about 9 carts.** The early origins carry almost nothing: track ceiling 0% at 2024-01 and 2024-04. "No evidence either way" is the correct reading. Nothing person-side should be cited as support.

## Minor

- The "pooled" intervals treat a fan at two cutoffs as two independent cases. This is harmless here (see above), but it should be fan-clustered in `two_cutoffs.py`.
- RP3beta at band is fragile: one configuration wins, and the family median ties popularity. EASE is the family to carry forward.
- Truncated 100-item pages turn old repeat bands into "new" targets for heavy buyers. The size of this effect is unknown, and it is probably small.
- The 012 port finding (nbGenre dominates the cut) comes from 40 fans and the port, not the shipped code with its 3,000 pool. Flag it, but do not act on it yet.

## Tests I demand before the next round cites this

1. Merge label into band, or report label only on entities with a real label_id, with its own fan count and interval.
2. Every paired difference against the popularity configuration tuned for *that* metric, at both cutoffs, as in `scratch/critic1/metric_tuned.py`.
3. Transfer: a tau with a bootstrap interval over co-purchase configurations only, and the sign of co-purchase minus tuned popularity on the person, per metric.
4. Strict admissibility for band and label, on both the fan task and the person. Run the grids one at a time.
5. The person's holdout with repeats included, against an "owned bands and labels, newest release first" control.
6. Pre-register the release step (feature set, model class, configuration budget, kill) in prereg.md, and commit it before running.
7. ceiling_gain.py under strict admissibility, and with the upgrade order by a reward against random, both at 0 calls.

## What would change my mind

- Toward strong:
  - band (EASE or RP3) beats popularity tuned per metric on R@20, R@100 and AUC at both cutoffs, under strict admissibility;
  - a co-purchase-only transfer tau has an interval above zero;
  - a pre-registered release step beats album popularity at both cutoffs.
- Toward refuted: the band win vanishes under strict admissibility, or against popularity tuned per metric at T2.
