# r1-loop notes

Round 1, direction "The loop and online evidence" (contrarian). Snapshot pinned: data/snapshots/crawl-20261017T184704.db.
Export: data/exports/bandpass-export-2026-10-17.json. No crawl calls planned (zero-call first test).

## Read first (2026-10-17)
- BRIEF.md, r0/SYNTHESIS.md, lib/{bpdata,evalkit,baselines,port012}.py, r0/replay/{sim,replay_ek,snapworld}.py.
- Extension: src/recommend/pass.ts (crawl), stores.ts noteEngaged, metrics.ts (per-source table), worker/player.ts (origin, seen/heard marks).

## Facts from reading the code (no data yet)
- The loop channel plays -> crawl is `cursor.engaged`: an item played past the seen mark (or wishlisted/bought) has its buyer
  list fetched first; its buyers join the frontier with up to perItem (15) room each, but `shared` counts only seed lists
  (owned + wished). Past the fan cap (5,000 at Normal) a candidate needs shared > the least-shared kept fan, so an
  engaged-only buyer (shared 0) is never fetched. At cap the play channel is closed; the purchase channel (a bought item is
  a seed) stays open.
- `seen:` is written on a play past the mark and by "Mark all as seen" (bulk, one timestamp). It is not an impression log.
- `heard:` was seeded on 2026-10-14 (heard:seeded) from the listen log: its timestamps before that are the seed time.
- listen rows carry `origin` only since 012 (2026-10-14): 7 of 497 rows. `followed` (purchase/wishlist/none) is filled a
  week after the play.
- `metrics:` actions are empty: no wishlist/cart add was logged through the extension yet.
- Serving is deterministic: learned.ts sorts by score then entity index; 200 releases, 20 a page as the person scrolls.
- harness/bg_round0.py orders new fans by `max(mod_date)` over their memberships, comparing the raw strings
  "dd Mon yyyy HH:MM:SS GMT": lexicographic, so the order is day-of-month first, not recency. (Data check: the snapshot's
  mod_date strings are in that format.) The "recency order" round 0 worried about was never run.

## Literature (why each matters here)
- Chapelle, Joachims, Radlinski, Yue 2012 (TOIS), "Large-scale validation and analysis of interleaved search evaluation":
  team-draft interleaving agrees with judged quality and needs 1-2 orders of magnitude fewer impressions than A/B; the
  per-query preference is a binomial sign test. Basis of the interleaving power calc.
- Radlinski, Kurup, Joachims 2008 (CIKM): team-draft interleaving; credit a click to the team that placed the item.
- Schuth et al. 2014/2015 multileaving: more than two rankers per session; not needed at two arms.
- Li et al. 2011 (WSDM), unbiased offline evaluation by replay: a logged random slot is a valid sample for any policy that
  would have shown the item there; match rate k/|pool| kills it on tiny logs.
- Swaminathan et al. 2017 (NeurIPS) slate OPE (pseudoinverse); Li, Abbasi-Yadkori, Kveton et al. 2018 (KDD) OPE with click
  models (PBM/item-position IPS): the estimators that decompose per position, the only ones with usable variance here.
- Wang et al. 2018 (WSDM) position-bias estimation; Joachims, Swaminathan, Schnabel 2017 unbiased LTR: swap interventions
  (RandPair) estimate the examination curve cheaply.
- Johari, Pekelis, Walsh 2017/2022, always-valid p-values (mSPRT): the stopping rule, since the person will look weekly.
- Chaney, Stewart, Engelhardt 2018 (RecSys), algorithmic confounding: the loop homogenises behaviour and biases held-out
  evaluation. Jiang et al. 2019 degenerate feedback loops; Mansoury et al. 2020 bias amplification.
- Krauth, Dean, Zhao, Guo, Curmei, Recht, Jordan 2020: offline metrics correlate with online performance in simulation with
  diminishing returns, and the ranking of recommenders depends on the amount of offline data. Supports "the proxy cannot
  decide at this data size".
- N-of-1 trials (medicine): randomised within-subject crossover with randomisation inference; one person is the design.

## What I ran (all on the pinned snapshot; zero crawl calls)
- e1.py / e1b.py: E1 and E2. world.pkl caches evalkit.load_world(SNAP).
- d1.py: the purchase channel, bg_round0's order, and an exploratory ceiling trend fit.
- loopsim.py + d2_analyze.py: D2 closed-loop replay (copy of sim.replay with an injection hook and the bg orders).
- o_power.py: listen-log rates, interleaving and A/B power by Monte Carlo, OPE support on the SHIP rankings.

## Results in brief (numbers in report.md)
- E1: 39 of 43 purchases, 33 of 37 albums, were played in Bandpass before the purchase (median 4.3 h before).
  Of the 33, 22 had a Bandcamp-feed route (a followed fan bought it, or a band or label followed before the purchase).
  11 had neither, so ranker exposure covers 0 to 11 albums, and the log cannot tell which.
- E2 by the pre-registered rule: unidentified. The exposure clause fails (exposed 75.8 against unexposed 100, n=4). The
  freshness clause fails on the fan task (+7.3 points, not 15). The person's ceiling rises with the origin date
  (Spearman 0.85; 67.2 at 2026-07-01). An exploratory trend fit predicts 71.1 [54.7, 86.1] at SHIP, against 78.4
  observed. Strict leaves post-ship unchanged.
- D1: one cart replaces 2.8% of the top 5,000 (H-D1 holds). bg_round0's order has Spearman -0.06 with true recency.
- D2: under shipped, d_share is at most 1% (inject at 500) and at most 8% (inject at 100), and the d_pop intervals include 0.
  - recency: share 4-23%, d_pop +0.02 to +0.09.
  - pages-first: share 12-28%, d_pop under 0.01.
  - Ceiling moves by at most 1 target.
  - bg orders get 0, because free lists put every world fan in the frontier already.
- O: credited play (not an early skip) 74.8%; early-skip ICC by day 0.010.
  - P(album bought in 7 d | play >=30 s) 7.3% (10/137) against 8.2% (5/61) under 30 s: dwell does not predict the
    purchase here.

## Deviations from prereg
- D2: lists150 stalls before 500 calls at 2026-07-01, and at SHIP it injects with under 7 pages left. The bg orders use free
  lists and exhaust the 601-fan world by about 600 calls. I added an injection at 100 calls as a sensitivity (not
  pre-registered).
- The d_ceiling interval is over seeds, not over targets: every |d_ceiling| is at most 1 target of 37 or 64, so the
  difference does not matter.
- O: the stopping rule is group-sequential O'Brien-Fleming on day clusters, not mSPRT. With 6 to 24 clusters, mSPRT's
  plug-in variance is unstable.

## Failed or unusable
- The listen origin exists only from 2026-10-15 (7 rows). The recs and feed share of plays is unknown.
- following_bands answered only 1,000 bands, so the follow list is truncated. "followed band" is a lower bound.
- The replay world cannot show off-world drift: every fetchable fan is a buyer of the person's items.

## Revision after critique-1 (2026-10-17, 15:33 onward)

report.md is refused by the subagent harness again; the revised report is the structured output. This section holds
its record.

Order of work: prereg amendment 1 (15:35) -> arms.py, seq2.py, anchor.py, e1c.py -> amendment 2 -> seq3.py.

- arms.py (A1). First run scored pop60m as all zeros: pandas 3 `Period.start_time` is datetime64[us], so the month bounds
  were in us. Fixed (astype datetime64[ms]) and asserted. Second run:
  - Rule B passes: pop60m - pop60 person pre R@100 +0.15 [-0.46, +0.76]; fan +0.06 [-0.04, +0.16]. Top-200 overlap 176.
  - Rule D fires on the port: 012 - rp3 fan R@100 -2.20 [-2.87, -1.60], person -2.04; 012 - pop60m fan -2.15
    [-3.05, -1.38], person -2.97.
  - rp3 - pop60m: fan R@100 +0.05 [-0.79, +0.71], person pre -0.93 [-5.48, +3.42], post +5.41 [-5.41, +16.22].
  - Port 012 fan R@100 moved 0.74 -> 0.59 between runs: the port is not deterministic. Not chased.
- anchor.py (A5): replayed team-draft on the log's >= 30 s albums at SHIP. rp3 vs pop60m credit to pop60m 0.44
  [0.24, 0.64] (25 clicked albums, top 200), 0.50 [0.17, 0.83] (top 40). The port's top 200 holds 0 played albums.
- real012.py (exploratory): the served 012.1 top 200 (2026-10-15) holds 23 of 186 albums played before 10-14, rp3 20,
  pop60m 21; 10 of the served clicks are engaged items (loop-contaminated). The port does not represent 012.1. The
  extension's learned weights: walk -0.98, nbGenre -2.51.
- seq2.py: per-trial loop, too slow under CPU contention; stopped after 2 cells (0.0508, 0.0470). seq3.py vectorises it.
- seq3.py: OBF levels gave 0.0585 at share 0.5 ICC 0.05 (> 0.05 + 2 SE) -> amendment 1's Bonferroni fallback applies
  (seq3_bonf.log): two-team type I 0.021-0.030; three-team per pair 0.0055-0.0112, family-wise 0.020-0.028. Port-like
  (012.1 gets 10%) decided at 12 qualifying days, power 1.0 at every share; 012.1 at 25%: 0.998/0.92/0.73;
  rp3:pop60m at the anchor 0.56: 0.84/0.46/0.27 (shares 1/0.5/0.25).
- e1c.py: ranker exposure 0 to 25 of 37 albums; log starts 24.3 h before the cart; 12 of 32 first plays in 18-24.3 h;
  the 4 unexposed are in the universe, none bulk-seen, 1 followed-fan route.
- D2 against its kill rule verbatim: 15 of 42 rows at the 500 injection breach (pages-first share to 28%, recency
  d_logpop to +0.09, lists150 at SHIP +0.13 to +0.27, uniform rp3 07-01); shipped none at 500, one at 100 (7.9%).
  Seed intervals are zero-width for deterministic policies. The kill rule did not fire; direction 2 is dropped.
- kendall_arms.py: fan vs person pre-ship ordering of the 4 arms: R@100 tau 0.33 [-0.67, 1.0]; AUC 1.0 [0.0, 1.0].

Directions now: 1 kept as three-team multileaving (012.1, rp3, pop60m), sign-flip over days, Bonferroni looks.
2 dropped. Not fixed: credit -> purchase link; recs share of plays; credit ICC; the port's collapse; BRIEF's 65 plays
a week (the log gives 446 a week while active).
