# Critique 1: r2-pop-ship (ship ego popularity)

Verdict: **promising**. "Retire 012 for Albums" holds offline. "Ship pop60m as the replacement" does not: tuned RP3beta ties
it on fans at the freeze cutoff, and the person's margin is the exposure-confounded kind the 2026-10-18 steer rules out as a
decider.

## What I checked and reran (0 calls, pin crawl-20261017T222218)

- **Prereg timing.** `prereg.md` cut before "## Addendum 1" (trailing blank line dropped) hashes to `c0e66edf...`, the first
  line of `prereg.sha256` (22:43:33 UTC). `out/fan_album_T1.parquet` is from 22:47 UTC and `frozen.json` from 22:48. H0 to H3
  and the kill were written before any row. Addenda 1 and 2 are labelled post hoc, honestly.
- **Cutoff.** `evalkit.as_of(strict=True)` keeps edges with `t < T`. Exact pages are dated by `purchased`, 20-item pages at the
  last ms of their month, so a month bucket cannot leak post-T purchases from T's own month. `pops.page_count` filters
  `t < G.T` before the window. Strict admissibility re-applies the overlap threshold as of T, and held-out items' lists are
  dropped. No leak found.
- **Self-exclusion.** The person is not a graph row for pop. For fan cases, targets are bought at or after T, so a fan's own
  row never adds to a target's count.
- **Tables reproduce.** I reran `analyse.py fan album`. The person tables match `tables_person_album.md`.
- **New: tuned RP3beta** (`critic1_rp3.py`, `critic1_person.py`; rows in `out/critic1_*.parquet`). It got the same
  four-config budget pop got and was tuned on R0 T1 val, where pop was frozen. Best was alpha 0.5, beta 0.25.

| Population | pop60m R@100 | RP3* R@100 | pop60m minus RP3* |
|---|---|---|---|
| R0 fans T1 (171 cases) | 2.70 | 2.89 | **-0.19 [-0.93, +0.67]** |
| R0 fans T2 (143) | 2.77 | 1.94 | +0.84 [+0.09, +1.66] |
| R0 fans T3 (108) | 2.19 | 1.29 | +0.90 [-0.19, +2.27] |
| Person, 55 carts (cart-level) | 8.57 | 6.99 | +1.58 [+0.38, +2.92] (exposure-confounded) |

Micro hits@100 split by target age. "New" means the target's first edge anywhere is within 60 days before T.

| T1 | new | catalog |
|---|---|---|
| pop60m | 48 / 2869 | 74 / 2342 |
| RP3* | 22 / 2869 | **114** / 2342 |
| 012s | 11 / 2869 | 36 / 2342 |

pop60m wins on new releases and RP3 wins on catalog. The swap claims pop60m is the right replacement, and that is a recency
effect, which is exactly what steer item 4 asks to be checked on fans whose buying is not feed-driven.

## Fatal flaws

None. The kill was pre-registered, the cutoff is clean, and pop60m minus 012s on fans has lower bounds above zero at all
three cutoffs.

## Major issues

1. **Not the best baseline (standard 4).** Tuned RP3beta and EASE were never run. RP3* ties pop60m at T1, the freeze cutoff
   and the most deployment-like one. The direction proves "012 is worse than popularity", not "pop60m is the thing to ship".
   The complementary new-vs-catalog pattern points to a hybrid, which was never tested.
2. **The verdict rests on the person, against the 2026-10-18 steer.**
   - The primary kill (H2) is on the person's carts. Those are feed- and release-day-driven, which favours any recency count.
   - The fan evidence is R0 validation only: 171, 143 and 108 cases on a 90-day horizon, not cart origins per fan. It has
     no inclusion weights and no uniform-holdout or out-of-ego strata.
   - The steer postdates the prereg (BRIEF mtime 22:55 UTC), so this is not misconduct. It is still binding.
3. **"Parity-checked served 012" overstates what was checked.**
   - The parity fixture passes in-sample `pop` to learned.ts (`parity/harness.ts`). The deployed 012 uses Bandcamp supporter
     totals in its pop feature and its prior cut. Those are real-time and not leaky at serving time.
   - It also uses the social term's follow lists, neighbour-band discographies, Not-for-me negatives and variety().
   - Offline 012s is therefore a 012 with a weaker popularity input and a different candidate cut. Code parity holds; input
     parity does not.
   - The 0/326 hits for 012s since 2024, with an 18.9% reach where pop60m reaches 38.4%, look more like a candidate-cut
     artefact of that substitution than the deployed model's behaviour.
4. **012s is degenerate and nobody asked why.** On fans at T1 its R@100 is 0.73, below every popularity form, and popularity
   is one of its own features. Its R@20 on the person is 0.31 against 012p's 3.90. Neither was ablated. Two explanations are
   live:
   - historical as-of graphs starve its training, since pages read in October 2026 hold few pre-T items for active fans;
   - a served-mode input is wrong.

   In both cases the margin measures the backtest, not the extension.
5. **The headline uses the weakest 012.** +7.94 is against 012s+d. The comparable figure is +3.54 (012s), and +1.58 against
   the best baseline I could run. The structured report leads with +7.94.
6. **Absolute levels.** Fan R@100 is about 2.7% against a 50% ceiling, and the person's micro hits are 69 of 1,004 (6.9%).
   Ordering, not reach, is the bottleneck, and every ranker here is far from the ceiling.

## Minor

- The staleness age model is invented (uniform); labelled so. The refresh proposal (about 1,000 calls a day) has no replay.
- The wishlist is the current one: historical wishes that were later bought are missing, so 012s's seeds are slightly
  under-built.
- Transfer: tau over the pops is 0.00 [-0.91, +1.00]. The freeze among popularity forms is arbitrary, which is acceptable
  only because they tie.

## Tests demanded

1. pop60m against tuned RP3beta and EASE (equal budget) on the steer's holdout strata. Use cart origins per fan, inclusion
   weights, and the uniform and out-of-ego strata reported separately. Include a pop60m + RP3 hybrid (rank blend, one weight
   tuned on train fans).
2. The new-vs-catalog split, and the steer's non-feed-driven fan check, for pop60m's margin.
3. A 012s ablation: training cases and weights per cart; R@20 with each served input toggled; and 012 with an as-of
   supporter-total proxy (in-sample count scaled per entity) to bound the supporter-totals gap.
4. The staleness replay on the real fetch times instead of a uniform age.

## What would change my mind

To strong: on the uniform holdout with cart origins, pop60m (or a pop + RP3 hybrid) beats tuned RP3, EASE and 012s with
paired lower bounds above zero, including on catalog targets or non-feed-driven fans. To weak: RP3 or EASE beats pop60m on
the holdout, or 012 given a supporter-total proxy closes the gap.
