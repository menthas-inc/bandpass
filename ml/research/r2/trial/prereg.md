# r2-trial pre-registration

Frozen 2026-10-17 before nullsim.py and power.py were written or run. Inputs already seen are listed in notes.md
("Inputs seen before the prereg"): the lists' overlaps, click counts per list and the session sizes. No trial data exist.
sha256 of this file is recorded in notes.md before the first run.

The popularity arm is **pop60m** (pop-ship had not frozen a popularity when this was written). If pop-ship freezes
another form before the dev build ships, nullsim.py and power.py are rerun unchanged on that list before launch, and the
rules below apply to it as written.

## Common setup

- **Lists** (lists.py, lists.pkl): teams 0 = 012.1 (the served list, 188 unowned albums at T = 2026-10-15 18:19 UTC),
  1 = rp3 (a = 0.5, b = 0), 2 = pop60m. Universe **ext** (the extension's own graph: what the trial would serve) is
  primary; **pin** (evalkit world on the pin as of T) is the sensitivity.
- **Draft:** team-draft multileaving (Schuth et al. 2014) as in loop critic2_real.tdm: each round the teams pick in order
  of fewest picks, ties in random order; a team skips items already placed. The multileaved list is 200 long.
- **Examination depth K** in {20, 60, 200}: the person examines the top K of the multileaved list. Primary K = 60.
- **Click models with equal standalone quality at depth K** (Q_X(K) = sum over X's top K of r):
  - N0 uniform: r = 1 for every item (implementation check: credits must be exactly balanced).
  - N1 noisy-or rank decay, calibrated: r_i = 1 - prod_X (1 - a_X g(rank_X(i))), g(p) = 1 / (1 + p / 20), ranks in X's
    top 200; a_X solved by fixed-point iteration so Q_X(K) are equal to 1e-6, the largest a_X = 0.5.
  - N2 empirical: r = 1 on the click set (albums played >= 30 s before 2026-10-14, engaged items removed), r = 0.02
    elsewhere; per replicate, click-set items are thinned at random so each list's count in its top K equals the
    smallest list's count.
- **Sessions:** each calendar day independently holds a session with probability 5/11 (the log); the cap is 56 calendar
  days (8 weeks). A session's size is drawn uniformly from the logged credited-album counts (128, 72, 31, 97, 6) times
  the pace scale (1 = logged, 0.2 = BRIEF's ~65 plays a week), then thinned Binomial(size, recs share h), h in
  {1, 0.5, 0.25}. Clicks: n = min(that, K / 2) distinct items of the shown top K, drawn without replacement with
  probability proportional to r. One draft per session (primary); a fresh draft per click is the sensitivity.
- **Unit and statistic:** an album is credited at most once per session to the team that placed it. A session
  qualifies with >= q_min credited albums. D_s = C_X - C_Y per qualifying session; two-sided sign-flip p (exact up to 14
  sessions, else 20,000 Monte Carlo flips).
- **Looks (replaces amendment 2's four):** at the 10th and 17th qualifying session, and a final look at the cap or the
  24th qualifying session, whichever comes first (at the cap with fewer than 9 qualifying sessions no rejection is
  possible: the smallest p, 2 / 2^k, exceeds the level). Bonferroni: three teams 0.05 / 9 = 0.00556 per pair per look;
  two teams 0.05 / 3 = 0.0167 per look. Per-pair bound over the trial: 0.0167 (three teams), 0.05 (two teams).

## H1. The three-team draft keeps per-pair type I at its level on the real lists

nullsim.py, 4,000 replicates per cell, q_min in {1, 5, 10}.
Primary cells: ext, N1 and N2, K in {60, 200}, h in {1, 0.5, 0.25}, logged pace, 8-week cap, a draft per session.
**Kill:** any primary cell has a per-pair rejection rate above 0.0167 + 2 MC SE. Then three-team TDM is not eligible.
Reported beside it, for every cell (ext and pin, N0 to N2, K = 20/60/200):
- each team's expected credit per session and its share, with the expected D per pair per credited album (the drift);
- the type I with no cap (24 qualifying sessions guaranteed), where the drift has the most time to show;
- **the depth the decision is about:** per team, the mean deepest own-list rank it placed in the top K, and the share of
  its credits on items shared with another list.

## H1b. The fallbacks under the same null

Same cells. (a) Two-team TDM, 012.1 against pop60m, per-look 0.0167, kill above 0.05 + 2 SE. (b) Pair-per-session:
each session draws one of the three pairs uniformly and runs two-team TDM on it; each pair's test uses only its
sessions; three-team levels. A design is eligible only if it passes its kill in every primary cell.

## H2. Power under the 8-calendar-week cap (a design calculation, no kill)

power.py, 2,000 replicates per cell, the eligible designs only.
- Credit-share alternatives as seq3 (multinomial per session): 012.1 at 0.25 (others 0.375), port-like 0.10, P1 60/40,
  anchor 0.56. Two-team equivalents: 012.1 at 0.40 against pop60m (0.25 / 0.625), 0.18 port-like.
- Real-list alternative: N1 with a_012 scaled down until 012.1's expected multileaved credit share is 0.25 (three
  teams) or 0.40 (two teams).
- Pace logged and 0.2, h in {1, 0.5, 0.25}, horizons 8, 12 and 16 weeks.
- Reported: P(replace 012.1), the chance that the replacement beat 012.1 (must be 1 by construction), P1 power, the
  share of trials reaching each look, the median calendar day of decision.
- **q_min** is chosen here, on simulation only: the value in {1, 5, 10} with the highest P(replace | 012.1 at 0.25,
  h = 0.5, logged pace, 8 weeks) for the first eligible design; ties go to the larger.

## H3. The A/A go/no-go (frozen for the person's dev build)

A/A: all three teams set to 012.1 (the draft runs and is logged; the person sees 012.1). It ends at 10 sessions with at
least one recs credit, or at 4 calendar weeks.
- Implementation kills (amendment 2's A3, kept): chi-square p < 0.01 of credits per team against 1/3, or of first-pick
  team against 1/3, or a Build-log record missing for any credited play.
- Measured: s = sessions per calendar day (6 h gaps over all plays), h = credited albums with a recs origin over all
  credited albums, and the session size distribution (credited albums, all origins). These replace 5/11, h and the
  logged sizes in power.py, run unchanged on the lists of the last A/A Build.
- **Go, three teams**, if three-team TDM passed H1 and P(replace | 012.1 at 0.25) >= 0.8 within 8 weeks.
- **Else go, two teams** (012.1 against pop60m) if it passed H1b and P(replace | 012.1 at 0.40) >= 0.8 within 8 weeks.
- **Else** the shortest horizon in {12, 16} weeks at which the two-team design reaches 0.8, put to the person.
- **Else no-go:** the trial is not run. The 012.1 decision falls to the port parity fixture and the offline evidence.
- Fewer than 6 sessions with a recs credit in the 4 A/A weeks is no-go.

## Stopping and replacement (frozen; replaces amendment 2's decision rule)

- No pair's crossing stops another pair. At each look, R = the arms whose pair with 012.1 has rejected with the arm
  above 012.1.
- The trial stops at the first look where R is non-empty, or at the final look.
- |R| = 1: ship it. |R| = 2: ship P1's winner if P1 has rejected, else pop60m (the simpler). R empty at the final look:
  012.1 stays. A ranker that did not beat 012.1 is never shipped.
- Two teams: ship pop60m if it rejected above 012.1; else 012.1 stays.
- A rejection with 012.1 above is reported and changes nothing.

## Clustering

The unit is the session: a maximal run of plays (any origin) whose consecutive gaps are under 6 h. No time zone is
needed. The person's local day is a reported sensitivity once the A/A shows the person's hours.

## Build log (spec; settles D1)

Spec in report.md. Decision rule for D1 from it, frozen: over the first 5 or more carts (72 h clusters of purchases)
after the log starts, gap = cart start - the latest Build before it.
- Median gap <= 7 days: cart origins (72 h, as of the cart) are the measured deployment protocol.
- Median gap >= 30 days: the quarterly design, or origins as of the logged Build, replace cart origins as primary.
- Between: origins as of the logged Build are primary; cart origins are reported beside them.

## Amendment 1 (2026-10-17 19:20, after nullsim.py and power.py; before any A/A or trial data exist)

Outcomes against the rules above, verbatim:
- **H1 is killed.** ext 3team: 108 of 108 primary cells exceed 0.0207 (0.0167 + 2 SE); the largest is 0.996 (N1,
  K = 200, h = 1, 012.1 against rp3). Three-team TDM is not eligible.
- **H1b(b) fails.** Pair-per-session, ext: 12 of 108 primary cells exceed 0.0207, all on P1 (rp3 against pop60m); the
  largest is 0.104. Not eligible.
- **H1b(a) passes.** Two-team 012.1 against pop60m, ext: 0 of 36 primary cells exceed 0.0569; the largest is 0.054.
  The pin sensitivity fails (N2, K = 200: 0.43 to 0.86; N2, K = 60, h = 0.25: 0.083).
- **q_min = 1** by H2's rule: P(replace | 012.1 at 0.40, h = 0.5, logged, 8 weeks) = 0.989 / 0.988 / 0.988 for
  q_min 1 / 5 / 10.

Changes, each justified by simulation only:
1. **Credit window: the top 60 positions of the multileaved list** (its first three pages). An album played from a
   deeper position earns no credit and is logged. Reason: under nulls equalised at the depth each team fills (K / 2,
   exploratory `eqown`), two teams hold their level at K = 60 on both universes (largest 0.044 ext and 0.044 pin,
   against 0.0597), but not at K = 200 on the pin under N2 (0.29). The decision is therefore stated as: **which
   ranker's top 30 the person plays more from, given both are on the page.** It is not a claim about the top 200.
2. **The final look uses every qualifying session before the cap** (no 24-session limit). With the limit, 12 and 16
   weeks add almost nothing (BRIEF pace, h = 0.5: 0.476, 0.542, 0.538), so H3's longer-horizon fallback could not act.
   Bonferroni over three looks still bounds type I. power_2team_final999 gives the horizons.
3. **The A/A runs the two-team draft with both teams set to 012.1.** Its implementation kills become: exact binomial
   p < 0.01 of credits per team, or of the first-pick team, against 1/2.
Unchanged: the go/no-go thresholds (now on the two-team design), the stopping and replacement rule, the session unit.
4. The go/no-go calculation is `power.py 2team <reps> final=999 cap=30 rate=<s> sizes=<...> h=<h>`: at most 30
   credits a session (the window holds 60 positions, half from each team), every qualifying session at the final look.

## Amendment 2 (2026-10-17 19:41 EDT, after critique-1; before rev1 code is written or run, and before any A/A or trial data)

Every rule above stands unless replaced here. No kill above is moved. New tests (H4 to H7) and new gates are added.

Correction of fact (from the code, src/recommend/learned.ts:10, 176-183): 012.1's split is a **fixed hash**; a Build is
deterministic given the graph and `now`. Served lists differ between Builds because the graph grows, not because of a
fresh sample (notes.md had this wrong; critique-1 repeated it).

1. **Go/no-go under overdispersion.** The go figure is P(replace | 012.1 at 0.40) with each session's 012.1 share drawn
   from Beta(10 * 0.40, 10 * 0.60) (kappa = 10 frozen; ICC about 0.09). `power.py 2team <reps> final=999 cap=30
   kappa=10 qmin=1 rate=<s> sizes=<...> h=<h>`. The 0.8 threshold applies to this figure at 8 weeks, else at 12 or 16
   (put to the person), else no-go. The multinomial figure (kappa = inf) is reported as an upper bound and kappa = 3 as
   a pessimistic sensitivity; neither decides.
2. **Statistic.** Unweighted D_s (as frozen) against D_s * w(n_s), w(n) = 1 / (1 + (n - 1) / 11), the inverse-variance
   weight of a Beta-binomial cluster at kappa 10. w depends only on n_s, which a team swap leaves unchanged, so the
   sign-flip stays exact. Rule, simulation only: the weighted statistic replaces the unweighted one only if its
   P(replace | 0.40, kappa 10, h 0.5, logged pace, 8 weeks) exceeds the unweighted one's by more than 0.03 (about 2 MC
   SE at 2,000 reps); else the unweighted statistic stays.
3. **Seeding and the unit.** The draft is seeded per Build, not per page view: the interleaved list is a pure function
   of (Build id, the two lists), identical across renders and page loads within a Build, so a Build landing mid-session
   keeps the pages already read (wiring.test.ts:139). The sign-flip unit is the session, except that sessions drawing
   credits from a common Build are merged into one unit (connected components). The A/A reports the merged share.
4. **Credit window rule (A/A).** The A/A reports p_deep, the share of recs-origin plays of 30 s or more at multileaved
   positions deeper than 60. If p_deep > 0.3, the credit window becomes the top 100 (cap 50 credits a session) provided
   H4 passed; if p_deep > 0.3 and H4 failed, no-go.
5. **The arm.** Under the 2026-10-18 steer the person never decides a verdict alone, so the arm is the album-level list
   of the ranker synthesis 2 names as the holdout winner against 012.1 (a popularity or a graph ranker). If synthesis 2
   names none, or names 012.1, the trial does not run. Before the A/A, nullsim.py (2team, ext and pin, K 60 and 100,
   N0 to N2) and item 1's go/no-go are rerun unchanged on that arm's list; H1b(a)'s kill applies on ext. Failing it,
   that arm is not trialled. The stopping and replacement rule stands: the arm ships only if the trial rejects with it
   above 012.1 **and** it is the holdout winner.
6. **Builds.** nullsim.py is rerun on the first and the last A/A Build's lists; any primary ext cell above 0.05 + 2 SE
   on either is an implementation kill.

New tests, run now on simulation (rev1.py, nullsim.py and power.py options; 2,000 reps unless stated):
- **H4 (window 100).** Two-team 012.1 against pop60m at K = 100, ext, N1 and N2 as frozen, h in {1, 0.5, 0.25}, q_min
  1, 8 weeks. Kill: any cell above 0.05 + 2 SE (0.0597). Pin and eqown reported beside it.
- **H5 (a graph arm, provisional for item 5).** Two-team 012.1 against rp3 (a 0.5, b 0), ext, K in {60, 100}, N1 and
  N2, same kill. Failing it, an album-level rp3 arm is not eligible for this instrument.
- **H6 (longer horizons).** Two-team 012.1 against pop60m, ext, K 60, N1 and N2, final look uncapped, caps 84 and 112
  days. Kill: any cell above 0.05 + 2 SE; then the 12 and 16-week fallback in H3 is withdrawn.
- **H7 (other Builds).** 012.1 stand-in lists from lib/port012.py (served=True) on the ext graph as of T - 7, T - 14 and
  T - 28 days, against pop60m as of the same time; two-team, ext, K 60, N1 and N2. Readable only if the port's list at T
  shares at least half of the served list's top 60; otherwise H7 is reported as not informative. Kill: any cell above
  0.05 + 2 SE on any stand-in; then the two-team design is not eligible without a fidelity-preserving draft
  (Radlinski and Craswell 2013 optimized interleaving, or Oosterhuis and de Rijke 2017 PPM).
