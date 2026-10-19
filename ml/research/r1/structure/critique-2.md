# Critique 2: r1-structure, revised

Verdict: **promising** (evidence 3 of 5, novelty 2 of 5). The fatal flaw from the first review is gone: the band direction was tested on the person and retired. The new direction 1, retire 012 for ego two-window popularity, has the best offline evidence in this folder. Its one real gap is that the decision ships against a ranker the port only approximates. Direction 2 is a sound correction to the evaluation. Its person-side null holds up under my reruns, but the fan-side decomposition depends on the threshold k.

Reruns: `critic2_checks.py`, `critic2_person_cb.py` (rows in `out_critic2/`, log `log_critic2_nb2021.txt`). 0 calls.

## Leakage

- Cart cases (`ek.cart_origins` with `person_cases`): each window runs to the next cart's origin, so targets do not overlap across carts. Graphs are built as of each origin. SHIP is 2026-09-11, Bandpass's first recommendations, so every pre-ship purchase is organic.
- P2's train fans were never cases. T4's target window ends at T3, so its labels are disjoint from T1 to T3.
- cbpop uses as-of edges only (`recent_X` on G.Tm) and drops the case's own row.
- The 012 port's departures from the shipped code all remove leaks:
  - in-sample popularity, not current supporter counts;
  - dated order;
  - the person's dated follows only.
- Prereg: addenda 3 to 5 carry system-clock times that precede their output files:
  - out_rev logs start at 17:51 (addendum 3 at 17:50);
  - the cb runs start at 18:02 (addendum 5 at 18:01).

No leak found.

## Earlier findings, ruled

| Earlier finding | Resolved | Why |
|---|---|---|
| Fatal: band has no evidence on the person | yes | P1 ran on carts as pre-registered and killed the direction. My rerun reproduces the 2021-cart result exactly (rp3 minus pop2 -0.64 [-1.99, 0.70], 52 carts). The direction is retired, not defended. |
| Band claim not pre-registered | yes | Now labelled post hoc. The new tests are in addenda 3 to 5, timed before their runs. |
| Offline kill cannot fail | yes | Replaced by R0-train and FULL-train fans that were never cases, plus T4 with disjoint labels. Moot now that band is retired. |
| Transfer overstated, interval excludes its point | yes | Point tau only, with popularity configs in the set (0.36 to 0.53), and no longer used for any decision. |
| Closeness argues against transfer | yes | P5, pooled and fan-clustered, shows no shrinkage in the closest decile (+2.92 [1.97, 4.00]). The S10 baseline mismatch is a better account. |
| Unit and list length do not match the product | yes | No band surface is proposed. Direction 1 is at album, the product unit, with R@20 reported. |
| "Retire 012" fails its own evidence bar | yes, with a caveat | Done at T1 to T3 strict (all above zero), AUC compared on order (cut to 1,000, and within the pool), and on 16 person carts, +4.70 [1.91, 7.42]. My leave-one-cart-out range is +4.0 to +6.0. 7 of 16 carts have zero pop2 hits; 14 of 16 have zero 012 hits. All 24 pop and pop2 configs on the 9 quarterly origins sit above 012's 0.97 (lowest 1.81). Caveat: see new issue 1 on port faithfulness. |
| S8 is a straw comparison | yes | Withdrawn as evidence. |
| Discography direction is ceiling-only | yes | Not claimed. It is pre-registered for the next round with a recall kill, and crawl spend is conditional on that test. |

## New problems

1. **The decision replaces `learned.ts`, but the comparison is against a port that has never been parity-tested against it.** At default settings (`wiring.ts`: taste 1, seed "all") the served ranker differs from the port in three ways:
   - it seeds the walk with the wishlist at WISH weight and excludes wishlist items and Not-for-me items (the port uses owned items only);
   - its `pop` feature is max(Bandcamp supporters, buyer count), not the in-sample count;
   - the port's training set is the train bucket, not the shipped 80% hash.

   The leak fixes are right for evaluation, but then "the shipped 012" means "a leak-free variant of 012". The gap is large (0.94 against 5.65), so this probably does not flip the decision. It is still unverified. Two checks are missing: a fixture-level check that port and TS give the same order on identical inputs, and a port run with wishlist seeds dated by `added`.

2. **The PoC plan replaces label scoring too, which was never compared.** P3 is album only. At label, the fan task has rrp3 and blend beating popularity at T1 to T3 (tables.md). Direction 2 may explain that, but it is untested. Swapping labels is outside the evidence.

3. **"cbpop equals pop2 exactly on the person" is true only at k=1.** My checks:
   - `cbpop|k=1,v=two` gives the same ranks as pop2 in every row; the frozen `cbpop|k=3,v=two` gives the same rank in only 30% of rows (the median shift is 9 places).
   - The two still have identical R@20 and R@100 on the 2024 carts (AUC 78.2 against 77.9), and on the 2021 carts k=3 minus pop2 is +0.53 [-0.51, 1.70].

   On fans the decomposition depends on k. Against k=1, the exact mirror of the person's popularity, the walk keeps most of its win on R0-train: +2.60 [1.85, 3.43], +2.17 [1.29, 3.12], +2.03 [0.06, 4.06]. That is about 20% explained, not two thirds. The two-thirds figure needs the tuned k=3. That is a legitimate baseline (selected on val, tested on train), but it is a thresholded user-kNN, not the person's popularity.

   The pre-registered prediction, residual under a third of the win, also failed at T3 (1.38 / 3.26 = 0.42).

4. **The person-side null is robust; my rerun supports it.** On 52 carts since 2021 at band, I scaled the neighbourhood to the person's overlap (median 12 to 16 bands):
   - k = 9: -0.03 [-2.47, 2.07] against pop2;
   - top 50% of fans by overlap: +0.06; top 25%: -0.24; top 10%: -2.29 [-5.23, 0.27];
   - k = 20: -4.10; k = 40: -6.01; k = 80: -10.84.

   No neighbourhood tightening beats pop2 for the person. Direction 2's reading holds there: the person's ego graph is already their neighbourhood.

5. **P3 on the person was pre-registered as "reported, not decisive", and the revised report calls it primary.** The decisive fan-task kill passed, so the conclusion stands. The labelling is post hoc.

6. **Mixed configs.** The person "AUC +10.48" is for `pop2|w=60,g=2`; the recall figures are for `pop2|w=30,g=0.5`. Each config was chosen on fans for its metric, but the swap ships one config. State which one, and report its AUC (w=30,g=0.5: 76.65 against 012's 65.96).

7. **The online kill is a guard only.** "Early-skip up 10 points over about 390 plays" cannot show the swap helps, and the time to 390 album-list plays is unmeasured. With impression logging in place, a pop2-versus-012 team-draft interleave on the album list is the decisive test, and it is cheap.

8. **Direction 2's kill is deferred and weak.** The second clause, sign agreement with the person over about 5 families, rests on person intervals whose MDE is about 3.3 points: mostly noise. The first clause (cbpop beats pop2 at album) is good and cheap.

9. **The person album test used the 2024 carts only.** The 2021 carts (3x the band cases) were run for band but not for P3. That is a free power gain.

## Tests demanded (all 0 calls)

1. A port012 parity test against `learned.ts` on a fixture snapshot (same pool, features and ranks). Then P3 on the person's carts with wishlist seeds (dated by `added`, as-of) at WISH weight, and the served exclusions.
2. P3 on album carts since 2021.
3. 012 against pop2 at label (fans T1 to T3 and the person's carts) before label scoring is swapped.
4. Direction 2: report k=1 beside k=3 in every fan-task comparison, and pre-register k before the next round's album test.
5. Online: ship impression logging with the swap, and run a pop2-versus-012 interleave on the album list with credited plays, wishlist adds and cart adds.

## What would change my mind

- **Toward strong:** a parity-checked port, with wishlist seeds, keeps pop2 above 012 on the person's 2021+ album carts (interval above zero), and an interleave favours pop2.
- **Toward weak:** the faithful served ranker closes the gap on the person, meaning the interval includes zero.
- **Direction 2 is retired** if cbpop (k fixed in advance) does not beat pop2 at album on fans.
