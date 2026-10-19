# r2-beyond-feed: critique 2

Verdict: **promising** (evidence 3, novelty 2). Every fatal flaw and major issue from critique 1 is resolved or
conceded. The surviving claim, that rp3 beats popularity for co-buyers on older releases, is real. It survives a
shuffled-graph control and all-time popularity. But the registered 14-day "Old" cut is the wrong cut on fans. K9 is
mostly decided by rows that already exist. The proposed date crawl costs 4,200 calls, and it would leak into K10.

All reruns used 0 calls, on rows_C2.parquet and fanW.pkl. Scripts and outputs are in `critic2/`: `k9.py`,
`ctl.py`/`an_ctl.py`, `agebins.py` and `k10leak.py`.

## Rulings on critique 1

| Issue | Ruled | Why |
|---|---|---|
| Fatal 1: person-only basis | resolved | C2 runs on the 2,000-fan uniform holdout. The person is labelled diagnostic, and both product claims are withdrawn. |
| Fatal 2: the 14-day delivered rule decides results | resolved for its scope | Window sensitivity was run. K4 fired, A4 was withdrawn and O' was dropped. The same 14 days returns as the fans' "Old" cut; see new issue 1. |
| Major: bcnew-mix ties pop60 | resolved | Conceded and reported. |
| Major: no age-split reach ceiling | resolved | C3 reports it: 376 of 617, 102 of them cold. |
| Major: positive half has no interval or baselines | resolved | K4 fired (+1.54 [-0.43, +3.28]) and the claim is withdrawn. |
| Major: the uplift credit is a filter, not an estimand | resolved | The c band is reported, and the verdict flips at c = 0.5. |
| Major: O' outcome fixed by construction | resolved | Dropped. |
| Major: Test B frame selected on the outcome | resolved | It ran and K3 fired. All 3 list-side hits come from S0, and the direction is dropped. |
| Major: not confirmatory; prereg timing | partly resolved | Test A is now called a re-measurement. Each frozen addendum's hash matches `prereg.sha256.log`, and its mtime matches the logged time. The log is still self-attested, and the folder is still untracked in git. |

## Checks that passed

- rp3 reproduces C2 exactly: 23,693 of 23,693 ranks are equal.
- Edges are as-of T, and admissible fans are reached through buyer lists dated before T.
- pop60 counts in-sample edges inside its window.
- rp3 never steps through the case's own row, and EASE drops the case rows.
- History is masked, the person's items are not targets, and only the val hash bucket is used.
- Ranking is over all of G, with no sampled negatives.

## New issues

### 1. The 14-day "Old" cut mixes two regimes on fans

Results by release age at purchase (post hoc):

| Age | Stratum | rp3 - pop60 | own-new-mix - rp3 |
|---|---|---|---|
| 14 to 60 d | uniform | -11.21 [-14.85, -7.66] | +15.64 [+11.47, +20.12] |
| 14 to 60 d | R0 | -17.31 [-20.87, -13.97] | +15.37 |
| over 60 d | uniform | +3.62 [+2.37, +4.98] | -2.28 [-3.67, -0.92] |
| over 60 d | R0 | +2.78 [+1.80, +3.78] | -2.53 [-3.67, -1.40] |

- The release push lasts about 60 days, not 14. pop|w=60 also beats all-time pop on Old targets (197 vs 99 hits).
- Splitting at 60 days makes the rp3 claim stronger and lets it hold on both random holdouts. At 14 days R0 ties
  (-0.32), and the report dismisses it as "in-ego", but the brief lists the hash sample as a random holdout.
- K8 pooled all targets, which hides a strong interaction with age. Owned-band lists beat rp3 by about 15 points on
  14 to 60 day releases. "Drop owned-band lists" is not supported. An age-routed hybrid is the untested idea.

### 2. K9 is mostly decided by rows that already exist

- K9's point cannot be 0 or less. Even in an adversarial split, where every rp3-only undated hit becomes Young, rp3 -
  pop60 is +0.38 [-0.06, +0.81].
- If every undated target is Old, rp3 - pop60 is +1.08 [+0.53, +1.69].
- Only 75 undated targets are discordant (68:7). One tralbum_details call for each of them, plus a random sample of
  about 400 for the denominator, decides K9. 4,200 band_details calls are not needed.

### 3. The crawl would leak into K10

- band_details dates whole discographies of the target albums' bands only. own-new can rank dated entities only.
- 274 undated uniform targets sit in a history band in G. The crawl would make them rankable while other history
  bands stay undated. Today 422 targets are rankable.
- That is the outcome-selected frame that sank Test B.
- Fix: order own-new by an as-of-T date that exists for all of G, such as first sale in G. Use crawled dates only to
  stratify targets.

### 4. Direction 2's kill is close to a tautology

Once the targets are dated, Old is most of all targets. Projected now, Kendall tau(Old order, all order) = 1.00 on
both uniform and R0, so the kill fires whatever the confound is.

### 5. Smaller issues

- The transfer tau of -0.41 (p 0.25, n = 6) does not mean the order "nearly reverses". It means no agreement was
  detected.
- "Random buyers" should read "random buyers of the person's items".
- The dated 36% is the person's neighbourhood: 213 of pop60's 221 hits fall in it.
- rp3 is frozen at a=0.5. b=0.5 loses -2.07, so b=0 is the better setting, but alpha was never tuned.
- The protocol-agreement run (random 20% holdout against the cutoff) is missing.

## Tests demanded

1. Register age bins (14 to 60, 60 to 365, over 365 days) before any new date data, with K9 restated on the
   over-60-day targets, for uniform and R0 separately.
2. Replace the 4,200-call crawl with the 75 discordant targets plus a random sample of about 400.
3. Make K10 use a date frame that the targets did not select.
4. Register an age-routed hybrid: own-new for releases under 60 days, rp3 above. Compare it against rp3 and pop60 on
   both holdouts.
5. Replace direction 2's kill with a test of the age-by-ranker interaction.

What would change my mind: the over-60-day rp3 lead collapsing on dated-at-random targets, or under a tuned
popularity of equal budget (window chosen on train).
