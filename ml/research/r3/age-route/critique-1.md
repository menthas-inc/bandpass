# Critique 1: r3-age-route (cold start and catalog, separately)

Reviewer: critic 1, 2026-10-18. Pin `crawl-20261018T183556`. Reruns in `critic1/` (0 calls).

## Verdict: promising, not strong

There is a real cold-slice signal under TC. It survives a fit that respects time, but it is about 3.5 points smaller
than reported. The product claim, "a separate New list adds value beside the graph list", has not been measured on the
metric that decides it. Under RH, the primary protocol, every measured way of adding young items costs recall. The
learned model's gain over the one-line owned-band heuristic is also not significant under RH. The direction's kill
criterion cannot fail.

## What I reran

1. **The coldmix fit used the future (new finding).** `coldmix.py` fits one LightGBM on train-bucket carts from all
   six TC cutoffs and scores val carts at the same cutoffs. So a val cart at T is scored by a model trained on other
   fans' carts after T, on the same items. Age (day-precise) and the pop windows fingerprint an item at a cutoff. That
   is post-T popularity reaching the score, against evidence standard item 1. `critic1/coldmix_time.py`, TC uniform val,
   young_60, R@100 in the slice:
   - as reported: coldmix minus ease1000 **+11.45** [+6.95, +16.35]; minus ownband +9.35 [+4.70, +13.30]
   - leave-one-cutoff-out: minus ease1000 +10.58 [+5.96, +15.23]; minus ownband +8.48 [+3.70, +12.51]
   - **forward only** (fit on train carts from earlier cutoffs, cutoffs 2 to 6 scored): minus ease1000
     **+8.02** [+3.47, +12.27]; minus ease3000 +6.87 [+2.70, +10.89]; minus ownband **+7.02 [+0.05, +11.95]**
   - forward minus as-reported, same cases: -2.55 [-6.26, +0.15]
   - without age and the pop windows (all-cutoff fit): minus ownband +8.75 [+3.71, +13.20]

   The honest TC number is the forward one: about +7 to +8 over the best parent, and about +7 over ownband, with a
   lower bound at zero. The extension fits at Build on past data only, so forward-chaining is also the deployable
   protocol. The RH and RHC coldmix numbers use the same all-cutoff TC fit. Their leak is smaller, because T differs,
   but they were not refit.

2. **The pool filter is clean.** `run.py` adds every young target to its pool. I checked whether the top-200 filter
   in `coldmix.py` still lets targets in through ties at the boundary (`critic1/tieleak.py`). It does not: 42 of the
   3,985 kept targets entered on a tied boundary, and the target rate in those rows (0.030%) is at the base rate
   (0.035%). The +40 leak in the notes is fixed.

3. **Pool coverage.** The filter keeps 3,985 of 7,653 young_90 targets (52%). So the claim "the cold list's in-slice
   ceiling is 100%" is wrong for coldmix: it reranks a pool that holds about half the slice's targets. The denominator
   is right (every young_B target in G).

## Fatal flaws

None that refute the cold-slice signal. Two flaws stop the product claim from following from it (see Major 1 and 2).

## Major issues

1. **The decisive metric is missing.** "Each list wins its own slice" is a nearly guaranteed contest. It compares a
   model built for young items with the young-only tails of graph rankers, which cannot see those items (EASE's core
   leaves them out, and RP3 has no walk mass there). The product question is what the 20 New slots buy against what
   they replace:
   - If the New tab takes slots: under RH the coldmix route at q 20 is **-0.63 [-0.87, -0.39]** against RP3*, and
     -0.41 under RHC. Every q above 0 loses under RH. The two-list shape loses on the primary protocol.
   - If the tab is extra exposure: the fair comparison is coldmix's top 20 young items against the graph list's ranks
     101 to 120 (or another 20 of RP3*). That has not been measured.
   - In-slice R@20 for coldmix is not reported, though the tab holds 20 items.
2. **K-D1a cannot fail, so it decides nothing.** It tests coldmix minus the best parent on young_60, which is +8 to
   +13 on val with lower bounds far above zero. The kill has to be on the product shape: the New tab's 20 against the
   best parent's next 20 (or the 20 they displace), under RH and TC, plus coldmix minus ownband on the slice.
3. **The registered H1 failed, and the headline model is post hoc.**
   - The prereg registered coldmix as a logistic regression over the cold components. Train selection picked ownband,
     and K1 fired at B* = 60 (+2.41 [-2.58, +8.24]).
   - coldmix was then built after K1 was seen on val (log at 17:44, TC done at 17:30). It is a LightGBM lambdarank
     that also takes the graph parents' scores and age as features.
   - No addendum records the change and it is not hashed. Addendum 1 covers only C1.
   - Its hyperparameters were not tuned on val, which helps, but the report should label the coldmix result
     exploratory and the preregistered H1 as failed.
4. **Under RH, the learned model does not beat the heuristic.** coldmix minus ownband on young_60 is +2.53
   [-1.47, +6.55] under RH and +4.94 [+2.43, +7.72] under RHC, against +7.02 [+0.05, +11.95] (forward) under TC. The
   claim "a learned list" rests on TC, the confirming protocol. Under the primary protocol, the evidence supports
   "ownband in its own list", which is a one-liner.
5. **The feed-confound defence does not hold.** "Without any band or label feature: +7.26" keeps the `012` score as a
   feature, and it is the top-gain feature in that run. The 012 port carries ownBand, nbBand, ownLabel and nbLabel
   (`lib/port012.py` FEATURES), and coband and colabel, kept in the first ablation, route mass through the fan's own
   bands. Owned-band signal is in both ablations, so the "not just what Bandcamp pushes" argument is unsupported. The
   39% followed-band share of hits stands as the only measured confound, and it cannot be controlled (4 of 197 probe
   fans follow fewer than 10 bands).
6. **H6 elasticity is weak and measured against the weakest baseline.**
   - Both slopes are against pop60m, whose R@100 under RH is 0.32 against RP3*'s 11.53.
   - There is one subsample seed per level (the prereg asked for 3), and the interval is a fan bootstrap only. Seed
     variance is not in it.
   - The 100% point has a different design (the train fans' hidden edges are missing).
   - The route_all baseline changes across levels (012 at 25%, RP3* elsewhere).
   - "Cold gain flat" is a null with an interval 4.4 points wide.
   - None of this supports "give each its own slots because they scale differently".
7. **The best parent leaves out ease3000.** `coldmix.py` takes the best parent from {pop60m, pop2, rp3, RP3*,
   ease1000, 012}. On TC young_60, ease3000 (19.03) beats ease1000 (18.05). Against ease3000 the reported gap is
   +10.47, not +11.45, and +6.87 with the forward fit.
8. **The protocols disagree, and the slice is small where it matters.** Kendall tau RH vs TC is +0.38 [-0.13, +0.51].
   young_60 is 3.6% of in-G RH targets against 21% under TC. The brief warns that TC "favours timing over taste":
   this direction's value is timing, which makes TC its legitimate confirming protocol. But the product decision
   cannot ignore RH's negative route.
9. **Small items:**
   - Addendum 1 says it was written before RH existed, but `rh_f0.25_s0` and `rh_f0.5_s0` were written at 16:09 and
     16:30, before the addendum hash (16:31 local).
   - TC case history includes the fan's own purchases in [T, cart start) (`carts.cases_at`). This is legal at serving
     time but helps ownband and coldmix more than the graph rankers. Say so.
   - Under R0 val, ownband on young_60 is -6.05 [-12.35, +2.46] against the best parent. The cold win is not uniform
     across strata.

## Leakage check

- **Cutoff:** the TC graphs are strict as-of, and pop and age come from G before T. But coldmix was fit across all
  cutoffs, so post-T carts of other fans trained the scorer of val carts at T. Fixing this costs about 2.5 to 3.5
  points (above).
- **Buckets:** the md5 bucket matches `evalkit`. Selection used train, reporting used val, and locked was never read
  (`run.py` drops locked fans).
- **Self-exclusion:** the history and the person's items are masked. rp3 and group_rp3 drop the fan's own row. RH
  removes held-out edges from every source.
- **Sampled negatives:** only in training (300 per case). Evaluation ranks the full pool.
- **Pool filter:** clean (ties checked).
- **Cherry-picking:** none. All uniform val cases are used, and R0 and ooe are reported beside them.
- **Person holdout:** not evaluated, which the brief allows, so transfer is untested.

## Tests demanded before the locked bucket

1. Refit coldmix forward-only (by cutoff) and report that as the TC number. For RH and RHC, fit on TC train carts
   whose window closed before RH's T, or on RH train fans.
2. The product comparison:
   - coldmix's top 20 young items against the 20 items they would displace in RP3*'s list, and against RP3*'s ranks
     101 to 120, under RH, RHC and TC on all targets;
   - in-slice R@20 for coldmix against ownband.
3. coldmix minus ownband on young_60 under RH with an RH-fitted model, so that "learned" is tested against the
   one-liner on the primary protocol.
4. A real no-band ablation: drop 012, coband and colabel along with ownband and ownlabel. Separately, report the hit
   share and the gain on items by bands the fan neither owns nor follows (probe fans).
5. Add ease3000 (and any lambda in the family) to the best-parent set everywhere.
6. Redo H6 against RP3*, with 3 seeds per level and seed variance in the interval, or drop the slot-allocation claim
   that rests on it.
7. Rewrite K-D1a on the product shape (test 2) before the locked bucket is opened, and hash it.
8. Direction 2 (discographies) is a cheap, decisive reach measurement, and its kill is well formed. Keep it, but note
   that coldmix needs graph features that discography items lack (popularity 0, no rp3 or 012 score). It will fall
   back to ownband on them, so measure ownband's ranking there, not coldmix's.

## What would change my mind

- Toward strong: the forward-fit coldmix's 20 New items beat the 20 graph items they displace (or ranks 101 to 120)
  under RH with an interval above zero, and under TC, with coldmix also above ownband under RH.
- Toward refuted: the 20 New items are at or below RP3*'s ranks 101 to 120 under RH and RHC, or forward-fit coldmix
  minus ownband includes zero under TC on the locked bucket. Then the direction reduces to "an owned-band New tab",
  and the existing heuristic already covers it.
