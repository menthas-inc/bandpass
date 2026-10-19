# Proposal (not code): swap the Albums ranker to pop60m, and log impressions

Status: proposal from r2-pop-ship for the person and the synthesis. Nothing in `src/` is changed by this direction. A
feature spec would go to `docs/specs/013-*/` through `/plan-feature`.

## Why

Revised 2026-10-18 after critique 1: the evidence is now the fan holdout (`report.md`, H4). On R0's random in-ego fans
(195 fans, 1,635 carts) pop60m beats the served 012 by +1.95 [+1.35, +2.56] R@100 and tuned RP3 and EASE too; on out-of-ego
fans it loses to both. The swap retires 012; whether pop60m or the pop60m+RP3 blend replaces it is the online test's job
(section B serves both). The person's numbers below are exposure-confounded and no longer decide.

On the person's 55 album carts since 2021 (pre-ship, strict, served exclusions), pop60m minus the parity-checked served
012 is +7.94 R@100, cart-level [+3.70, +13.46], with the band term's discography candidates included (+3.54 [+1.95, +5.30]
without them). Micro: 69 hits of 1,004 against 9 (20 without the band term). On R0 fans pop60m beats 012s at T1, T2 and T3.
The four popularity forms cannot be told apart on fans (pairwise intervals all include zero, tau 0.00), so the one the
extension can compute from what it stores today wins by the pre-registered rule. Full numbers: `report.md`.

## A. The swap (Albums only; Labels in section C)

1. **Score.** For each album entity e (the existing fold, `entityOf(s, "albums")`): pop60m(e) = the number of graph fans
   with a page item folding to e whose `month` overlaps [now - 60 days, now). One pass over `s.fans[].items`; no training,
   no features. Ties: all-time page-fan count, then entity index. Months only: no schema change.
2. **Candidates.** Every album with pop60m > 0. Excluded as today: owned, wished, Not for me. No band-term candidates
   (offline they cost 012 11 of its 20 hits: `report.md`, H2).
3. **Serving.** Unchanged downstream: `variety()` (3 a band or label per page of 20), `RELEASES = 200`, the cards, the why
   line (`walk` form, fans = the window count). Taste and Seed stop changing the order: Familiar/Adventurous could map to
   windows (Familiar all-time page count, Adventurous 30 days) only after their own offline test; until then the controls
   are hidden for Albums, not faked.
4. **Version.** `MODEL_VERSION` gains a per-list version: `albums@pop60m.1`. 012.1 stays in the code as an arm of the
   interleave (section B), not as the default.
5. **Freshness: no change (revised after review).** The pre-Build refresh proposed in the first report is dropped. Its
   pre-registered replay (`r2b/stale3.py`, H7) on the R0 holdout carts gives the 3-day active-fan rule minus the shipped
   7-day window -0.02 [-0.23, +0.17] R@100: the kill fired. The shipped windows stay; the band calls the swap frees go
   to the crawl directions, not to refresh.
6. **Cost.** One linear pass; the model worker no longer trains for Albums (1,500 cases x 400 rows x 120 Adam steps).
7. **Tests (red first, QUAL-3).** A fixture: three fans, one item bought in this month, one two months ago, one five months
   ago; pop60m orders them 1, 2 (month overlap), absent. Exclusions keep owned, wished and Not-for-me out. A fixture shared
   with `ml/research/r2/pop-ship/pops.py`'s self-check gives the same counts in Python and TS (the parity harness in
   `parity/` runs `learned.ts` under node; the same pattern runs the new scorer).

## B. Impression logging and the online test

What is missing today (BRIEF): impressions with position and ranker version, propensities, randomised slots. Without them
no interleave can be credited and no off-policy estimate is possible later.

1. **Build log** (`build:<fanId>`, never synced, ids and times only, BP-6): per Build, `{buildId, at, list: "albums" |
   "labels", arms: [{name, version}], served: [[key, position, team]]}` for the first 200, and the inputs' summary (fans
   in graph, newest page read, the median page age). Capped at the last 60 Builds.
2. **Impression log** (`impr:<fanId>`): when a card is on screen for at least one second (the IntersectionObserver the cards
   already mount through), `[buildId, position, at]`, once per Build and position. Capped at 20,000 rows.
3. **Credit.** A play started from the list already carries its origin; it gains `buildId` and `position`. Wishlist and cart
   adds after a play inherit both through the existing attribution (latest play of the album before the action).
4. **The arms.** Loop's registered three-team multileave (012.1, RP3 a=0.5 b=0, pop60m) is the instrument; this proposal
   asks that its arms be served through the same Build so the log carries the team per slot. Revised after review: the
   arms are 012.1, pop60m and HYB (reciprocal-rank fusion, k 60, 0.75 pop60m + 0.25 RP3 a=0.5 b=0.25), since the holdout
   cannot separate pop60m from HYB (HYB - pop60m +0.22 [-0.02, +0.45] on R0 carts) and HYB gains on catalog targets
   (+0.65 [+0.25, +1.03]). If only two arms fit, team-draft HYB against pop60m: 012 is retired offline either way.
5. **One randomised slot per page of 20**: a uniform draw from the union's ranks 21 to 200, its probability logged. It
   costs at most 5% of the visible list and makes a later inverse-propensity estimate possible for any new ranker.
6. **Online kill (a guard, the decision is offline):** after 8 calendar weeks or 200 credited days, whichever first, the
   swap is reverted if 012.1's credit share (full listens, then wishlist and cart adds) exceeds pop60m's with a sign-flip
   p < 0.05 over days. Power is loop's problem and is low (loop critic 2: 0.84 at a recs share of 0.5); the guard can only
   catch a large reversal.

## C. Labels

H3 as registered passes: pop60m at label beats 012s at T1 to T3 on fans and on the person (+7.25 [+4.31, +10.57]). But
the served Labels list ranks label ids only, and inside that universe (pop60m-l) the fan task ties at T1 and T3 (-0.45
[-1.23, +0.48], +1.11 [-0.20, +2.64]); only the person (+3.20 [+1.10, +5.60]) and T2 (+2.40) favour it. Proposal: swap
Labels to pop60m on label ids in the same release, as the third arm of the label list's own interleave. Do not count
self-released bands as labels: that changes what the list means, and it is where most of the label-unit gain sits.

## D. A training bug in learned.ts, whatever replaces it

`rowsFor` appends the training targets its 400-row prior cut missed (`extra`, learned.ts line 244, used at line 322).
On R0 T1, 92% of training positives are appended; their walk feature averages 0.24 against 1.08 for negatives, so the
softmax learns that a low walk score marks a target. The deployed weights show it (export `recommend:result`: walk -0.98,
nbBand -0.95, nbGenre -2.51). Training without appended targets flips walk to +0.55 and lifts the port from 0.73 to 1.63
R@100 on that task, still below pop60m (+1.07 [+0.26, +2.05]). If 012.1 stays as an arm, fix it first (score training
positives only where the cut reached them, or sample negatives from the same distribution as the appended positives), or
the online test compares pop60m with a broken model.

## What this does not claim

- That popularity finds music the person keeps. The label is the cart, not keeping.
- That 012.1 loses online. The served list ties on real plays (loop: 23 / 20 / 21 in its top 200) and section B exists to
  find out.
- Anything about post-ship carts, which are excluded (possibly caused by Bandpass).
