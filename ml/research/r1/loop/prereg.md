# r1-loop pre-registration

Written 2026-10-17 before any of the analyses below were run. Descriptive counts already seen: 43 post-ship purchases, all
on 2026-10-08 23:xx UTC; listen log 497 rows from 2026-10-07 23:04 UTC to 2026-10-15; seen 1,001 keys from 2026-10-07;
7 listen rows carry an origin; the metrics action log is empty. Nothing was joined against the purchases yet.

Snapshot: data/snapshots/crawl-20261017T184704.db. Export: bandpass-export-2026-10-17.json. Album unit unless said.

## E1. How many post-ship purchases were exposed in Bandpass first

Definitions, per purchase p (key k, album a = fold(k)), purchase time t_p:
- **played**: a listen row with key k, or whose album fold is a, at < t_p.
- **seen-play**: seen[k] or seen[a] < t_p at a timestamp shared by fewer than 20 keys (a play mark).
- **seen-bulk**: seen at a timestamp shared by 20 or more keys (Mark all as seen: the card was on a page the person had).
- **exposed** = played or seen-play. **any** = exposed or seen-bulk.
- **followed-fan**: a fan the person follows has k or a on their 100-item page dated before t_p (Bandcamp's feed exposure).

H1. At least half the post-ship album targets were exposed in Bandpass before purchase.
Kill: under 20% exposed means exposure cannot explain the post-ship ceiling.

## E2. Exposure against freshness for the post-ship ceiling (75.7 against 32.4)

Rows: evalkit person cases at album, non-strict and strict, on the pinned snapshot, popularity ranker (the ceiling does
not depend on the ranker).
- c_exp, c_unexp: the post-ship ceiling over exposed and unexposed targets; the interval is a bootstrap over targets.
- c_o for each pre-ship origin, and Spearman between the origin date and c_o.
- The fan-task ceiling for validation fans with pages at T = 2026-07-01 and at T = SHIP (targets after T, within 90 days
  and before the crawl). Fans are not exposed to Bandpass, so this is freshness without exposure.

Decision rule, fixed now:
- **Exposure** if c_exp - c_unexp >= 20 points with its interval above 0, and c_unexp <= the highest pre-ship c_o + 10.
- **Freshness** if fan ceiling(SHIP) - fan ceiling(2026-07-01) >= 15 points, and c_unexp >= 60.
- **Both** if both hold, and **unidentified** if neither holds.
- Strict admissibility is a sensitivity. If the strict post-ship ceiling falls by 15 points or more, selection (fans
  ranked on overlap that includes the post-ship cart) is named as a third cause.

## D1. The purchase channel: how much one cart moves the crawl's fan selection

The extension ranks fans by shared items with the seeds (owned and wished). Recompute the overlap from the snapshot's
dated lists of the person's items, with and without the 43 post-ship purchases. Report:
- how much of the top 5,000 changes (1 minus the Jaccard);
- how many bg-round0 "new" candidates (5 or more shared) qualify only through post-ship items;
- where the exposed purchases' buyers land.

H-D1. One cart replaces under 5% of the top 5,000.
Threshold: 10% or more means the purchase channel steers the crawl materially per cart, so exposure-caused purchases
would compound.

## D2. The play channel in the replay simulator: drift toward what the ranker shows

World: replay_ek's snapshot world (round0-pages100 fans, the val and locked buckets never fetchable, dated lists of the
person's items), origin SHIP and origin 2026-07-01.
- Open loop: the policy runs B = 1,000 calls with the owned seeds.
- Closed loop: at 500 calls the ranker (popularity w=60, tuned RP3 a=0.5 b=0, or uniform random) scores the as-of graph.
  Its top 20 albums the person does not own become engaged items, put at the head of the list queue as the extension
  does. An engaged item's list is the world fans whose page holds it, newest first; it costs one call.
- Shipped semantics: an engaged list adds candidates with per-item room, never shared. Other policies treat it as one
  more list (shared += 1).
- Policies: shipped, pages-first, lists150, uniform, recency, and bg-lex (the bg_round0 order as implemented: the
  lexicographic max of the mod_date string, among fans with 5+ shared, falling back to every candidate).
- RNG seeds 0 to 7.

Measured, closed minus open, over the pages fetched after 500 calls:
- d_pop: the mean log(1 + in-sample degree at T) of the album entities on the fetched pages;
- d_share: the share of those pages reached through an engaged list;
- d_ceiling: the person's album ceiling at the origin, over targets.

Intervals: bootstrap over seeds for d_pop and d_share; paired over targets for d_ceiling.

H-D2. A popularity ranker in the loop pulls the crawl toward the head: d_pop > 0 with its interval above 0, under
shipped. RP3 shows a smaller d_pop than popularity.
Kill for "drift is a reason to gate online tests": if, for every policy and ranker, d_share < 5% and the d_pop interval
includes 0, the play channel does not move this crawl at this scale.

## O. Online test design (analysis, not a hypothesis)

Measured from the listen log:
- plays per active day and per week;
- the early-skip rate (play under 30 s);
- the day-level intraclass correlation of the early skip;
- the purchase and wishlist rate of checked plays.

Powers are computed for team-draft interleaving (credit per non-early-skip play, clustered by day), an alternating-day
A/B on the early skip, and a stochastic-slot IPS estimator. The plan ships one primary test with a stopping rule chosen
before any data: an always-valid mSPRT on the interleaving credit share, with a maximum horizon, and a futility stop.

## Amendment 1 (2026-10-17, after critique-1, written before arms.py, seq2.py, anchor.py and e1c.py were run)

Nothing here moves a kill criterion already stated above. D2's rule is re-reported verbatim in the report. The items
below are new, dated, and frozen before the analyses that test them.

### A1. Offline arm check (arms.py)

Rankers, album unit, pinned snapshot, round 0's protocol (person rolling origins 2024-01..2026-07 quarterly plus the
post-ship origin; validation fans at T = 2026-07-01):
- pop60: round 0's day-dated `baselines.popularity(w=60)`;
- pop60m: what the extension can compute. Page edges only (buyer lists are undated in the extension), an edge counts
  when its month overlaps [T - 60 d, T) (month granularity; existence still as-of T);
- rp3: `rp3beta(a=0.5, b=0)`, round 0's selected album RP3;
- 012: `port012` at the shipped hyperparameters (l2 = 0.01, steps = 120).

Rule B (can pop60m stand for pop60): the paired person R@100 difference pop60m - pop60 (pre-ship origins pooled) has an
interval containing 0 and a point estimate >= -1 point, and the fan-task paired R@100 interval contains 0 or is above 0.
If rule B fails, arm B is rp3 and pop60m is not served.

Rule D (is 012.1 dominated): 012 is dominated by ranker X in {rp3, pop60m} if the fan-task paired R@100 interval of
012 - X lies entirely below 0 and the person point estimate (pre-ship pooled R@100) of 012 - X is <= 0. If 012 is
dominated by both, the arms are rp3 against pop60m and 012.1 is not in the trial. Otherwise the arms are 012.1 against
the better of rp3 and pop60m by person pre-ship R@100.

### A2. The online trial, frozen (replaces the plan in the first report)

- Arms: per A1. Each ranker's list is filtered first (owned, the UI's unheard/new-to-me filters), then team-draft
  interleaved (Radlinski et al. 2008), seeded per page view; the seed, the teams and both rankers' versions are logged.
- Unit of credit: an album, at most once per calendar day (UTC), credited to the team that placed it, when a play of it
  started from the interleaved list lasted >= 30 s.
- A qualifying day has >= 10 credited albums.
- Statistic: S = sum over qualifying days of D_d = (B-credited albums - A-credited albums). Inference: sign-flip
  randomisation over days (exact under the sharp null, and valid under day effects symmetric about 0.5). Exact
  enumeration up to 16 days, 200,000 Monte Carlo flips beyond.
- Looks at 6, 12, 18, 24 qualifying days, two-sided nominal per-look levels 0.00005, 0.0042, 0.0194, 0.0430 (O'Brien-
  Fleming on the p scale). seq2.py simulates the type I error at recs shares 1, 0.5, 0.25 and ICC 0, 0.02, 0.05. If any
  cell exceeds 0.05 + 2 Monte Carlo SE, the per-look levels become Bonferroni 0.0125 each; this fallback is fixed now.
- Maximum: 24 qualifying days or 8 calendar weeks of A/B, whichever comes first. No futility stop. At the maximum without
  a boundary crossing, no preference is declared and the shipped ranker stays.
- The ICC-from-A/A rule is dropped: an A/A cannot carry a day effect.

### A3. A/A phase, frozen

- 6 qualifying days with both arms set to the same ranker.
- Kill (implementation wrong) if the exact two-sided binomial test of B-credited albums against 0.5 gives p < 0.01, or
  if the first-pick team is B on a share of page views with binomial p < 0.01. A correct implementation is killed at
  most 2% of the time.
- Kill (interleaving cannot run at the person's pace) if fewer than 6 qualifying days arrive within 4 calendar weeks of
  the dev build shipping.

### A4. Secondary, descriptive only

Wishlist, cart and purchase within 7 and 30 days per credited album, by team. Not a decision metric, no switch of the
primary metric during the trial. A trial on cart or purchase is a separate pre-registration after at least 3 carts are
logged with origin.

### A5. Effect anchor (anchor.py, exploratory input to power, not a test)

Replay team-draft interleaving of the A1 arms as of SHIP on the listen log: clicks are albums with a >= 30 s play in the
log (2026-10-07..10-15), and separately the 37 post-ship purchased albums; owned-before-SHIP masked; 2,000 seeds; credit
share of each arm with a bootstrap over albums. The log was served mostly by 2.3.0 (neither arm), so it is roughly
neutral between them. The power table uses this anchor's point estimate and 0.55 and 0.60.

### A6. Direction 2 corrections (e1c.py)

- The ranker-exposure bound is the count of exposed albums in the as-of SHIP universe.
- The first-play timing is reported with the log's left boundary; no median is claimed.

## Amendment 2 (2026-10-17, after arms.py, anchor.py and real012.py; before seq3.py)

Outcomes of amendment 1, verbatim against its rules:
- Rule B passes: pop60m - pop60, person pre-ship R@100 +0.15 [-0.46, +0.76]; fan R@100 +0.06 [-0.04, +0.16].
  Arm B is pop60m.
- Rule D fires on the port: 012 - rp3 fan R@100 -2.20 [-2.87, -1.60], person -2.04; 012 - pop60m fan R@100 -2.15
  [-3.05, -1.38], person -2.97. By rule D the primary pair is rp3 against pop60m.

New evidence after rule D (real012.py, exploratory): on albums played >= 30 s before 012.1 shipped, the real served
012.1 top 200 holds 23 of 186, against rp3's 20 and pop60m's 21 as of the same time, while the port holds 0. Ten of the
served list's clicked albums are engaged items (their lists were fetched because they were played), so the check is
contaminated by the loop. 012.1's standing is not identified offline: the port does not represent it.

Added, not replacing rule D: 012.1 joins as a third team (team-draft multileaving, Schuth et al. 2014: in each round
the three teams pick in a random order, the team with the fewest picks first).
- Three pairwise comparisons, each by the A2 sign-flip test on D_d = C_X - C_Y per qualifying day (valid: under the
  null, swapping two teams' labels is a symmetry of the design). Each at alpha / 3: per-look levels 0.0000167, 0.0014,
  0.00647, 0.01433. Family-wise type I <= 5%.
- P1, rule D's pair: rp3 against pop60m. P2: 012.1 against rp3. P3: 012.1 against pop60m.
- Decision at a crossing or at the maximum: 012.1 is replaced if P2 or P3 rejects with 012.1 below. The replacement is
  P1's winner, or pop60m (the simpler) if P1 has not rejected. Otherwise 012.1 stays.
- A3's A/A, three teams: kill if the credit counts per team give a chi-square p < 0.01 against 1/3 each, or the
  first-pick team's counts do.
- The two-team design of A2 (rp3 against pop60m only) remains the fallback if the person declines three teams.
- seq3.py simulates both designs. If a type I cell exceeds its level + 2 MC SE, Bonferroni per look applies (A2's rule).
