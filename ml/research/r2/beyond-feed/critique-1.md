# Critique 1 of r2-beyond-feed

Critic 1, 2026-10-17. Pin `crawl-20261017T222218.db`. My scripts are not in this folder: they import `age.py`'s helpers
and ran with `ml/bin/py -`. Calls used: 0.

## Verdict: weak

The reproducible part is a fact about how the lists are built: an interleave whose list half is newest first cannot
reach releases older than its own depth. The direction's two value claims rest on a 14-day rule that nothing measures,
and they rest on the person alone. Claim 1 is "feed lists add nothing beyond the feed". Claim 2 is "pop w=120 is what
Bandpass adds". The brief's 2026-10-18 steer says a result on the person alone cannot decide a verdict.

## What I reran

- `an_A.py` on `rows_A.parquet` gives output byte-identical to `A_idx.txt`. Every Test A number in the report
  reproduces.
- I rebuilt the per-target flags independently (`c1.py`, `c2.py`, same pin, same cases). Under the 14/14 rule they give
  the same not-feed-delivered set: 585 targets, with pop60 48, pop120 57 and feed-mix 36 hits.

## Leakage check

- `as_of` keeps list edges only for items the person had before T, and `admissible` drops fans whose only path is
  after T.
- Popularity is in-sample before T. The person is not a graph fan.
- Discographies and follows are filtered by `release_date < T` and `date_followed < T`.
- No leak found in Test A.
- Residual bias 1: unfollows and deleted releases are invisible. The report names this.
- Residual bias 2, not named: the follow list has no dates for follows that were later removed.
- Buckets do not apply, since the person is the only population.
- The 2022+ carts were used in round 1 to select these rankers. Test A is therefore a re-measurement, not a
  confirmation. The report says so.
- Pre-registration cannot be verified.
  - `prereg.md` and `prereg.sha256` share one mtime, 22:45:12 UTC. That is after `age.log` and `rows_A.parquet`
    (22:43:35 UTC).
  - The hash matches the file with Addendum 1 included. No hash of the pre-Test-A text survives, and the dashboard
    keeps only the last message.
  - The notes' clock (Test A at 22:50, addendum at 22:55) contradicts the file times.
  - The outcome was also known in advance. r1 supply critic 2 had shown that every list-only hit is at most 13.8 days
    old, and with 50 list slots the mix can then only displace pop's ranks 51 to 100.

## Fatal flaws

1. **The verdict rests on the person alone.**
   - Both product consequences rest only on the person's 38 carts: "drop the feed lists" and "credit only non-feed
     targets; pop w=120 is what Bandpass adds".
   - The binding steer (BRIEF.md, edited 22:55 UTC, during this run) makes the person "secondary and diagnostic" and
     says "a result that holds only on the person is not a result".
   - The claim "no fan-task analogue" is overstated. The release-age split (Old against Young) needs only release
     dates. An owned-band newest-first list needs only each holdout fan's own dated collection. Only the follow part of
     the rule is missing for fans.
2. **The 14-day rule determines the results, and nothing measures it.**
   - A4 is definitional. The feed lists are newest releases of followed owners, and "feed-delivered" means young and
     followed, so 0 of 22 is close to an identity, not a measurement.
   - O' inherits this. Its seen-state credit excludes exactly what the arm ranks, so its kill is close to
     predetermined. It would spend 8 weeks of the person's scarce online budget (about 65 plays a week) to confirm
     arithmetic.
   - The window is a free parameter, and moving it moves the results:

| young window / followed-fan window | not-delivered targets | pop60 | pop120 | feed-mix |
|---|---|---|---|---|
| 14 / 14 (theirs) | 585 | 48 | 57 | 36 |
| 14 / 60 | 504 | 35 | 41 | 27 |
| 30 / 30 | 517 | 35 | 46 | 26 |
| 60 / 60 | 440 | 18 | 26 | 12 |

   - The order of the rankers holds in every row. Pop's "beyond-feed" credit, the positive half, falls by more than
     half.
   - Nearly half of pop's Old hits were bought by a fan the person followed, at some time before T: 26 of pop60's 55
     (21 within 60 days, 8 within 14), and 35 of pop120's 66. Those are plausibly the feed's fan stories.

## Major issues

1. **"No ordering of that universe by date can reach old releases" is false.**
   - I built bcnew-mix: the same owned and followed discographies, newest first, but only releases older than 14 days,
     interleaved with pop60.
   - On Old targets it ties pop60: 55 vs 55, discordant 14:14, micro +0.00 [-1.82, +2.05].
   - Its 14 list-only hits are 14.4 to 22.9 days old, all by followed owners.
   - So the lists' value moves to just past whatever window the rule chooses. The negative says more about the rule
     than about Bandpass.
   - Post hoc and exploratory, but 0 calls.
2. **The reach ceiling that matters is missing.**
   - 376 of 617 Old availability-proven targets (61%) are in the owned and followed discographies at T. 102 of them
     are not in G, so pop cannot rank them at all.
   - The report cites supply's 77.1% for E1 and never splits the ceiling by age.
   - The crawl advice "do not refresh owned or followed discographies for ranking" may still be right, since a back
     catalogue needs one fetch, not weekly refreshes. But "the lists' hits on Old targets are 0" does not mean "the
     discographies hold nothing beyond the feed".
3. **The positive half has no evidence under the standard.**
   - "pop w=120 is what Bandpass adds" is supported only by a point count: 57 vs 48 on not-feed-delivered targets. It
     has no paired interval against pop60.
   - Tuned RP3β, EASE^R and the 012 ranker are absent, so "best baseline" is unestablished.
   - An affinity-ordered back catalogue (bc-mix) loses to pop60, -1.78 [-3.06, -0.52], 3:14. That supports pop over
     one alternative, not over the standard baselines.
4. **The uplift framing assumes uplift exactly 0 on feed-delivered targets and full credit elsewhere.**
   - Sharma et al. estimate how much of the observed traffic is causal. They do not show that exposure on another
     channel makes a recommendation's effect zero.
   - Bandpass reflows the feed itself. A chronological feed of hundreds of stories, re-ranked, can cause purchases of
     items it "delivered".
   - The rule should be an estimand with a sensitivity band, not a credit filter.
5. **Test B (NF list) has an outcome-dependent frame.**
   - S0 is "owned today", fully enumerated. That puts in the universe at a past T every band the person would later
     buy from, including bands off graph pages that an equivalent never-owned band could not reach.
   - Horvitz-Thompson weights on S2 correct competitors' ranks inside the frame. They do not correct a frame chosen on
     the outcome.
   - Popularity at 2 or more blunts this, but report how many of B's hits come from S0 owners that are off-page in G.

## Unverified claims

- O' predicted credit share about 0. This is definitional, not predictive.
- "Each omission in the rule flatters the feed lists". True for the lists. False for the positive half, which the
  window sensitivity table shrinks.
- The Kendall tau of 0.47 "decides which list ships". It compares all targets with not-feed-delivered targets, which
  are mostly Old targets, so it restates A1.
- Test B and K3 have not been run.

## Tests demanded (all 0 calls)

1. Window sensitivity: the young window and the followed-fan window at 14, 30 and 60 days, with paired intervals,
   reported for every claim, the positive half included.
2. The release-age split (Old against Young, by release date) of rec-mix against pop60 on the uniform holdout fans,
   with cart origins as-of T. Without it, transfer to fans is untested.
3. Paired intervals for pop120 against pop60 and against tuned RP3β, EASE^R and 012 on not-feed-delivered targets.
4. The Old-target reach ceiling of the owned and followed discographies (376 of 617; 102 cold to pop) beside every
   result. Also bcnew-mix and an affinity-plus-age order registered before they are run on forward carts.
5. Drop O', or redefine its credit so the outcome is not fixed by construction: for example, credit plays of items
   older than the arm's own window.

## What would change my mind

- On the uniform fan holdout, newest-first owned-band lists lose to tuned popularity on Old targets, with an interval
  below zero.
- The beyond-feed lead of pop w=120 over pop60 and over tuned graph baselines survives the 30- and 60-day windows
  with an interval above zero.
