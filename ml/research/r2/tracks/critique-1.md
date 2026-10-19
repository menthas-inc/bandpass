# r2-tracks, critique 1

Verdict: **promising for direction 1** (lead with r*), **weak for direction 2** (the track buyer is only an album
problem). Evidence 2/5, novelty 2/5. Everything below is on the pin `crawl-20261017T222218`, 0 calls. My scripts are
`critic1_check.py`, `critic1_fans.py` and `critic1_rerun.py` in this folder.

## What I reran

- `tracks.py person` with the code now on disk, into `critic1_rows_person.parquet`. It matches `rows_person.parquet`
  cell for cell (402 x 49). tracks.py was modified at 18:48, after the rows (18:44/18:45) and after prereg.md (18:41,
  sha256 matches `prereg.sha256`). The rerun shows the edit did not change the person rows.
- Per-cart C for every ranker, plain and strict, from the rows. The person's figures reproduce.
- Fans: r* minus featured and r* minus position, per cutoff and on known-size albums, with a fan-clustered bootstrap.

## Leakage

- **Cutoff.** `ek.as_of` keeps edges with t < T. It keeps buyer-list edges only for items the person had before T, so
  the held-out items' lists are gone (evalkit.py:213-236).
- **Self-exclusion.** A case's own tracks are removed from the within-album candidates. Fan targets are dated after T,
  so they do not count toward their own in-sample buyers.
- **Buckets.** Fans come from the validation bucket only (`fan_cases` default). Nothing trains, so the person's holdout
  is not trained on.
- **Crawl selection.** The plain run admits fans that the crawl picked by their overlap with the person's whole
  collection, future purchases included. That inflates the person's buyer counts. Strict admissibility removes part of
  it, and the person's edge shrinks under strict exactly where you would expect (below).
- **Metadata.** Release metadata (positions, featured ids, tracklists) is taken from pages of any date. That is
  legitimate, because a card loads it at serve time.

## Fatal flaws

None. The rows are reproducible, the cutoff holds, and the kill criteria were written before the results.

## Major issues

1. **H2 was registered against the weakest baseline.** Before writing the prereg, the author had seen the person's
   held-out rates (featured 37%, position 1 34%, disclosed in notes.md). They then registered r* against random (1/n).
   The evidence standard asks to beat the best baseline. The best baselines are featured and position 1, which is what
   ships (`src/recommend/wiring.ts:171`, `rel?.tracks[0]?.id`). Against them the comparison is post hoc. On the person
   under strict admissibility it is a tie:
   - r* minus position: +0.5 [-10.5, +11.6];
   - r* minus featured: -0.2;
   - the person's strict order is feat > r* > pos > buyers.

   On the 31 person targets whose album reaches the top 100, featured picks 14 and r* picks 12. Those are the only
   targets that move R@100.
2. **On the person, r*'s edge comes from buyer counts that strict admissibility deflates.** r* minus position per cart
   is +5.9 plain and +0.5 strict. When the target has in-sample buyers (55% plain, 46% strict), r* chooses it 65% of the
   time against 34% for position. When it has none, r* chooses it 19-20% of the time, against 22% for random and 34% for
   position. So the lexicographic rule lets a single buyer on a sibling override the featured track. A rule that keeps
   the featured track unless a sibling has at least m buyers was not tested.
3. **The kill criterion is neither cheap nor decisive.** It needs 8 forward carts. The person made 6.6 carts a year
   from 2024 on, so that is about 15 months. I took the per-cart SD of r* minus position (0.22 plain, 0.24 strict) and
   resampled 8 carts:
   - under a true effect of 0, the direction survives the kill 52% of the time;
   - "the interval lies below zero" cannot happen at that n, since the standard error is about 0.08.

   Forward carts are also contaminated once r* ships as the lead track: the person hears r*'s track first. That is the
   very loop channel the report names, ranker -> exposure -> plays. Only the randomized arm, scored apart, avoids it,
   and the registered kill does not restrict itself to that arm.

   Under BRIEF's 2026-10-18 steer, a kill on the person alone cannot decide a verdict anyway.
4. **C measures prediction under Bandcamp's exposure, not the effect of the lead track.** Bandcamp's own player and
   feed lead with the featured track. Organic purchases therefore inflate featured and position C, and r*'s buyer
   counts carry the same exposure. "The buyer takes it more often" does not show that "leading with it raises cart
   adds". Only the proposed randomized lead test measures that, and it is not the registered kill.
5. **Direction 2 claims more than H3 shows.**
   - H3 is a null against direct popularity only. There is no RP3β, EASE or 012 at track level, and no two-stage list
     with a better album stage than popularity at w=30.
   - "Album decisions carry over at about 0.5-0.6" is untested; its kill lies in the future.
   - The oracle bound (+1.82 [-0.52, +4.41]) is measured against the popularity album stage. Its absolute room grows
     with a better first stage.
   - The decomposition is close to tautological for any album-first list with a within-album factor near 0.5. It is
     useful as a description, but it is not evidence that a track surface adds nothing.
6. **The headline pooled fan figure for H2 mixes in albums of unknown size.** 39% of fan targets sit in albums whose
   size is unknown. There, n is the count of keys seen on pages, which always includes the target, so 1/n is not a
   random pick over the real album. On these albums r* scores 0.198 against 1/n = 0.261.

   The comparison against the shipped rule survives the fix. On known-size albums, fan-clustered:

   | | Pooled | T1 | T2 | T3 |
   |---|---|---|---|---|
   | r* minus position | +6.9 [+4.7, +9.2] | +5.6 | +7.6 | +7.9 |
   | r* minus featured | +3.1 [+1.3, +4.8] | +3.1 [+0.5, +5.9] | +2.2 [-1.4, +5.4] | +4.2 [+1.0, +7.5] |

   All r* minus position intervals are above zero. This post-hoc fan result is the real evidence for direction 1.
7. **Transfer (H4) rests on the random anchor.** The tau runs over 5 variants with no interval, and random is last in
   both orders. Without random, over the 4 informative rankers, tau is 0.33 plain and 0.00 strict.
8. **Prereg items not run.** The album stage under the index tie-break was not run, and neither was the negative
   control (the person's own items with no walk). The fan task uses page items within 90 days, not the per-fan cart
   origins the 2026-10-18 steer now asks for.

## What would change my mind

A pre-registered rerun of C(r*) against C(featured) and against C(tracks[0]) on the 2026-10-18 uniform holdout. It
would use each fan's cart origins, strict admissibility, known-size albums, and inclusion weights. It costs 0 calls
once the holdout lands. If both differences have fan-clustered intervals above zero, direction 1 is strong as a
predictive default. A randomized lead-track arm then decides the causal question.

If r* does not beat featured there, ship "featured, then position", which is Bandcamp's own rule and a one-line change.
