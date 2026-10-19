# Critique 1 of r2-attack-pop

Verdict: **weak**. The arithmetic reproduces, and the prereg was respected. But the mechanism the report claims is not identified. Of its three supporting pieces, one is refuted, one is misreported and one is post hoc.

Checks I ran (0 calls, pin `crawl-20261017T222218`): `critic1_checks.py`, `critic1_analyse.py`, output in `critic1_out.txt` and `critic1_log.txt`. I also reran `analyse.py full`, and it is byte-identical to `out_full.txt`.

## What holds

- **The arithmetic.** `rows_full` → `analyse.py` reproduces every headline number for A, B and C.
- **The cutoff.** The as-of graph is strict and uses `ek.person_cases`, which drops the targets' own buyer lists.
- **Exposure flags.** They use only data dated before T. They are a stratifier and never enter a ranker.
- **The locked bucket and fan buckets.** Untouched; this is a person-only study.
- **Follow dates.** All 91 followed fans have a follow date, so `at < T` in `exposure.py` has no date-0 leak.
- **The prereg.** `prereg.sha256` holds the pre-addendum hash plus the current one, and the timestamps are consistent with addendum 1 being written after D and E and before A, B, C and F.
- **The baselines.** Frozen from round 1 configs, no per-stratum tuning of any arm.

## Fatal

### 1. The feed replica (F) is mostly pop2

`ctl|feed = log1p(followed-fan count) + 0.01 · pop2/max`.

- On 14 of the 55 carts (256 targets), no album has a followed-fan count. There, ctl|feed is pop2 up to scale, and the difference is exactly 0 by construction.
- Across all carts, ctl|feed has 54 hits. Only 23 of them come from the followed-fan count; the other 31 come from the pop2 tie-break.
- With the tie-break removed (feed-only), the list hits 19, and pop2 minus feed-only is **+6.81 [+2.68, +12.36]**.
- Only 7 of pop2's 59 hits carry any followed-fan count in G.

So "a replica of Bandcamp's followed-fan feed matches pop2" is refuted. As built, the replica matches pop2 because it is pop2. On the carts where it is not, the difference is +0.78 [-0.26, +1.87], which is absence of evidence and not equivalence.

### 2. The E/U split is a proxy for pop2's own input, not for Bandcamp exposure

**R30 explains everything.** R30 means some fan in the as-of graph bought the target in the 30 days before T, which is pop2's window term.

- **All 59** of pop2's hits are R30 targets.
- Outside R30, pop2 has **0 hits** on 821 targets, in E and U alike.
- Stratified by R30, pop2 minus rp3 is +16.81 [+7.75, +27.22] inside and **-0.95 [-1.71, -0.32]** outside. The interaction is **+19.08**, about four times E's +5.04.
- Once R30 targets are removed, E's interaction collapses: +0.97 [0.00, +2.15] against rp3, +1.58 [+0.22, +3.27] against EASE.

**Following is not needed either.** N means released in [T-90d, T+30d), regardless of follows. It gives a larger interaction than E: +6.80 [+2.43, +11.88] against rp3, +7.15 against EASE.

**Conclusion.** "pop2's margin sits on targets Bandcamp pushed" cannot be told apart from "pop2 is a recent-purchase-count ranker, and it hits recently active items". Recent activity can come from Bandcamp's feed, from release-day traffic or from a real trend. Offline data on the person cannot separate these, as the report itself concedes for exposure against preference. The follow-specific mechanism the headline names is not what drives the split.

## Major

### 3. The proxy's specificity is misreported

`log_served.txt`'s crosstab has E as the rows: E=0 gives [5, 5] and E=1 gives [7, 20].

- Sensitivity is 20/25 = 0.80, as reported.
- Specificity is 5/12 = **0.42**, not 0.58. 0.58 is the false-positive rate.
- U's purity on the one validation cart is 5/10 = 0.50: half of the "unexposed" targets had a followed-fan feed story.

The direction's central population is therefore not shown to be unexposed.

### 4. "rp3 leads on order" is post hoc

The AUC claim rests on U 2024+ (-9.79). The prereg's C tests name only "all" and "U", and both include zero (-0.35 and -3.67). The 2024+ cell is one of about 30 unadjusted cells, on spent targets, so it cannot carry a headline.

### 5. "This is power, not a selection artefact" is unsupported

Δfull minus ΔK2 is +0.43 [-1.54, +2.42]. That interval cannot tell power from artefact.

The E-only figure, +2.43 [0.00, +5.53], leans toward selection inflating pop2's E margin. Under the prereg the result is "B undecided", nothing more.

### 6. The evaluation is on the person only, against the binding 2026-10-18 steer

The steer makes the random fan holdout primary and the person "exposure-confounded" and diagnostic. Both directions are person-only, and transfer is "untested".

Yet the cheap version of direction 1 needs no proxy on fans: stratify fan-holdout targets by R30, or by release date. Steer item 4 asks for exactly this check on recency and follow signals. It was not run.

### 7. Direction 1's kill criterion is neither cheap nor decisive

**Not cheap.** It needs 20 forward carts with an unexposed target. At about 10 to 16 carts a year, that is 1.5 to 2 years.

**Not decisive.**
- Both branches ship something: a tie ships pop2.
- The power gate (half-width ±1.5 at 20 carts) is near-certain to fire: today's half-width is about 0.95 at 51 carts, which scales to about 1.5 at 20.
- Forward carts are also exposed to whatever Bandpass itself serves. Logging only `walk:` stories leaves Bandpass's own exposure in the "unexposed" stratum and favours the served arm.

### 8. Direction 2 transfers offline-replay evidence to interleaving, where it does not apply

D is a replay of unattributed plays against lists. There, every list containing a feed item gets a hit, so they tie.

In team-draft or multileave, credit goes to the arm that placed the clicked item in the served slot. A feed-exposed item clicked from the interleaved list is legitimate, attributed credit, and shared items are already handled by the draft.

Dropping feed-story items is unbiased, since it is a pre-treatment filter, but it costs power. The report has no evidence that it is needed. The "every arm ties on feed items" argument is an artefact of D's missing attribution.

## Tests demanded

1. **A placebo stratifier for every exposure claim.** Rerun A with R30 and N beside E, and show that E adds anything once R30 is conditioned on. My run says it does not: +0.97 [0, +2.15].
2. **Rebuild ctl|feed without pop2 tie-breaks.** Use feed-only, or random ties, and restrict to carts with at least one followed-fan album. Restate F; feed-only loses to pop2 by +6.81 [+2.68, +12.36].
3. **Correct the specificity and U's purity** on the 2026-10-08 cart, and report U's purity as the headline caveat.
4. **The fan holdout (2026-10-18 steer).** pop2 against rp3 and EASE, stratified by R30 and by release date in [T-90, T+30), with inclusion weights.
5. **A forward design that also logs Bandpass's own impressions.** Without them, "unexposed" means only "not in Bandcamp's feed".
6. **A Holm-adjusted table** of the roughly 30 cells, or drop the post hoc AUC cell from the claim.

## What would change my mind

Two results would:
- on the fan holdout, or on the person, E keeps a positive interaction against rp3 and EASE within the R30 stratum (lower bound above 0, at a pre-registered n);
- a feed-only replica, with no pop2 tie-break, ties pop2 on E.

Then "pop2 is Bandcamp's feed recorded as labels" would be a measured mechanism and not a relabelling of recency.
