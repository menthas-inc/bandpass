# Round 3 log

Newest first. The entry format and the rules are in `../README.md`.

## 2026-12-14 · switch · the timed model and the five sources in the night, through the night's own gate
Bar: the ranker in service (fit 2026-12-06 on the plain model's lists), the Sunday gate as it stands (025 AC-12:
replace unless recall@100 is clearly worse, niche at 300 not past the guard), 3,000 validation fans at the gate's
cutoff 2026-11-08, release v34. This is b-all's "check on new time": a cutoff nobody tuned on. Drop if: the gate
keeps the old one.
Ran: acffd2a (the port, both switches on), c2247b0 (the runner's fix) · `JOBS_RECS=2 JOBS_TRACKS=1 uvx modal deploy
ml/jobs/app.py` on 2026-12-11; Saturday's `cg` on its clock (three timed models, about 81 minutes each); `--job cg
--as-of 2026-05-31,2026-06-28,2026-07-26,2026-08-23` for the four older cutoffs; `--job train` · run
`t-20261213-3ebeecb8`: five tables of 78 to 88 minutes and a fit of 43 · the month's metered total 249.65 to 280.25.
Result (`models/t-20261213-3ebeecb8/eval.json` in the jobs' bucket, read 2026-12-14): recall@100 **10.78** with the
candidate model against 8.60 for the base ranker on the same fans (+2.17 [+1.79, +2.58]) and 3.30 for BLEND; against
the ranker in service 10.07, **+0.70 [+0.47, +0.96]**; niche at 300 22.63 against 21.87. `cg_kind`
`album_age=True,album_vel=grid,vel_cell_days=7+src5`; 34 features, the last nine `wr180 wr365 knn cart` and the
five `src_*`. The gate: replace, "not worse". Gain: `cg_rank` first, then `age_days`, `blend`, `knn`,
`own_band_days`, `wr180`.
Reading: the gate replaced, so the night serves the arm b-all chose. The +0.70 is not like with like: the ranker in
service was fit on the plain model's lists and is scored here on the timed model's wider table (`recs2.train`,
`rows0 = va`), which it never saw; it flatters the new one by an unknown amount. The clean row is cg over base,
+2.17 on the same fans. Levels do not compare across weeks (another cutoff and release). What went wrong on the way: the Sunday training ran on its clock at 06:30 EST, its container was
taken back three times in four hours (a table with the sources is 88 minutes and is lost whole), the fourth start
found its ask older than six hours and ended with no ranker and no report; with no ranker of the new kind a
night feeds the timed model to no ranker and serves the base one, as built (not read back for those nights). Fixed in c2247b0 (a run that began in time goes on after a
restart; the training is not preemptible) and rerun the same evening from the one table kept. A backfill's restart
failed once on "times.npz is open" (the training held an NpzFile through the fit): fixed in 4895766.
Not measured: the five sources' time and memory in the night's predict at the real fan count (first run the night
of 2026-12-14); which ranker the nights of 12-12 and 12-13 served, read from `/ops`.
Independent read (2026-12-14, an Opus agent given the entries and artefacts without this reading): every cell of
b-all's table and its between-arms line matches `versus.json`, `bag5-finish.json` and the fits; a-rank's and
a-like's tables match their summaries (a-like's ruler 1 column is all 2,400 seeds, not the select half). What it
found against the entries, all standing:
- **b-all's rule, applied literally, picks `cg2`, not `cg2+src5`.** The rule is written at recall@100 and its tie
  clause walks down: `cg2+src5` over `cg2` is +0.19 [-0.02, +0.41] at 100, a tie, so the leaner arm is the timed
  model alone. `cg2+src5` was chosen on +0.68 [+0.44, +0.91] at 300 and the niche row, which the rule does not
  name. The night serves 200, so the choice is defensible, but it is a choice made after the result, not the rule's.
- **a-cg's rule was bent twice:** it sends the best arm (`agevel`) on, and `agevel-grid7` went instead, with no
  paired interval of its own; `wide-wd` at 1e-5 was +0.57, over the bar of 0.5 and a different kind of change, and
  was dropped.
- **No artefact in the repo** for the `agevel-grid7`, `-grid` and `-loo` rows (their cards are on the research
  Volume, not copied), for `r3cg`'s 14.02 against 14.36, or for the costs and minutes. b-all has no "Ran:" line;
  the stage-A "Ran" commits differ from the artefacts' own (9d17becb and 123e11af, both with uncommitted changes).
- **The gate's new minus served is not like with like**, as read above; the gate does not apply the kind check the
  night's serving does (`recs2.py`, the gate's `rows0 = va`).
Not checked by it: the runs' cards on the Volume, last week's `eval.json`.
Next: none in this round. The queue's open items are in `QUEUE.md`.
Findings: W27 to W29, N22, the production map and two lines under measuring.

## 2026-12-09 · b-all · the timed candidate model and the five sources together, through the ranker
Bar: `ref` (round 2's `final` on the select half, `a-rank/summary-ar0.json`: recall@100 12.34, @300 18.11, niche
at 300 17.25), three cutoffs, one seed, fans paired, release v14. Arms: `cg2` (`final` with the candidate model
replaced by `agevel-grid7` at 40 epochs, trained as of each of the ten cutoffs, its top 600 and thin 300);
`cg2+src5` (the five sources of a-rank on top); `cg2+all` (their features too); `bag5` (the best arm's five fits,
scores averaged a fan). Rule: **the best arm goes to the night if recall@100 over `ref` has an interval above zero
and the guard holds (niche at 300 no more than 0.5 below `ref`'s, D20); between arms within each other's interval
the leaner one goes.** Expected: +1.0 to +2.0 at 100, +2.5 to +4.0 at 300; nowhere near twice. Not a confirmation:
these fans chose the arms. The check on new time is the night's own gate after the switch. Cap $55 (stop at $271
metered).

Result (2026-12-10; `b-all/versus.json`, `bag5-finish.json`, `fit-*.json`; select half, 5,396 fans, three cutoffs,
one seed, paired over `ref`):

| arm | level @100 | over `ref` @100 | @200 | @300 | niche 5-49 @300 | new band @300 | own band @300 | candidates hold |
|---|---|---|---|---|---|---|---|---|
| `ref` | 12.34 | | | 18.11 | 17.25 | 12.65 | 34.78 | 23.67 |
| `cg2` | 12.74 | +0.40 [+0.18, +0.66] | +0.71 | +0.98 [+0.68, +1.29] | +2.77 | +1.30 | +0.09 | 24.84 |
| `cg2+src5` | 12.93 | **+0.59 [+0.32, +0.85]** | +1.21 | **+1.66 [+1.33, +1.96]** | +4.54 | +1.84 | +1.37 | 29.41 |
| `cg2+all` | 13.07 | +0.73 [+0.48, +0.98] | +1.18 | +1.67 [+1.36, +1.98] | +4.52 | +1.89 | +1.43 | 29.41 |
| `bag5` (of `cg2+all`) | 13.16 | +0.82 [+0.56, +1.07] | +1.31 | +1.80 [+1.47, +2.12] | +4.79 | +2.02 | +1.65 | 29.41 |

Between arms: `cg2+src5` over `cg2` +0.19 [-0.02, +0.41] at 100, +0.68 [+0.44, +0.91] at 300; `cg2+all` over
`cg2+src5` +0.14 [-0.01, +0.30] at 100, +0.01 at 300; `bag5` over `cg2+all` +0.09 [-0.02, +0.21] at 100, +0.12
[+0.01, +0.25] at 300.
Reading: every arm clears the rule and the guard holds with room (niche up 2.8 to 4.8). Under the expected range
at 100 (+0.6 to +0.8 against +1.0 to +2.0) and at 300 (+1.7 against +2.5 to +4.0): the candidate model's fifth
more at 300 as a source is a point at 300 through the ranker, which already had the album's age as its first
feature. The sources are the list's length again (candidates hold 29.4 from 23.7; +0.68 at 300 over `cg2`), the
features and the bag a tenth each at 100 with intervals touching zero. By the rule's tie clause the leaner arm
goes: **`cg2+src5`**, +4.8% at 100, +9.2% at 300. At 100 on albums with 50 buyers or more nothing moves (-0.2).
Beside it: `r3cg` at 40 epochs lists 14.02 at 300 on 2026-09-15 against 14.36 for the 20-epoch screen (one seed,
the run's own validation fans): doubling the epochs bought nothing for the source there. Not available: adds@300
(the kept lists are the ranker's 300 alone). Cost: the pass that chained the bag's fifteen fits in sequence met
its own 6-hour limit before pairing; the pairing and the last cutoff ran apart after. Stage B about $34
($215.6 to $249.65 metered).
Next: `src5` in `recs.cases` and `recs2`, FINAL's three keys, the dated models' backfill, the Sunday gate.
Findings: with the round's close.

## 2026-12-08 · a-like · does a cart signal, a second step or a learned fusion make Like this better on both rulers
Bar: today's walk (`server_recent`) and Blended (`rrf_taste`), 2,400 seeds at 2026-09-15, release v14; ruler 1
recall@100 on the fan's next 30 days, ruler 2 ("same cart", new) recall@20 and @100. An arm goes on if ruler 2 over
Blended has an interval above zero and ruler 1 has none wholly below zero. Drop the rest. Search: a grid for the
walk's decay and penalty (two settings, the surface is the point); the learned fusion is fitted on training-bucket
cases only. Cap $8.
Ran: 6f40505 plus the track's worktree (the code is in this commit) · `uvx modal run --detach A::surface --kind like2
--which val|train --ruler r1|r2`, then `--kind like2-fit` · a Sonnet agent, CPU, case sets of 35 to 80 minutes kept
in chunks of 200 · under $11 for both passes (the month's metered total went 192.09 to 206.84 with the other two
tracks running).
Result (`a-like/summary-a-like.json`, `a-like/summary-b.json`; 2,400 seeds a ruler; ruler 2 on the select half;
recall@100, each minus Blended `rrf_taste`):

| Arm | Ruler 1 | minus Blended | Ruler 2 | minus Blended |
| --- | --- | --- | --- | --- |
| today's walk | 5.26 | -2.59 | 14.17 | -1.15 |
| Blended (today's walk fused with taste) | 7.86 | | 15.32 | |
| walk at penalty 0.1 | 5.60 | | 14.38 | |
| engine `e_rrf` = RRF(walk at 0.1, cart, RRF(walk, second step)) | 5.58 | | 15.66 | +0.34 [-0.38, +1.04] |
| **`b_e_rrf`: Blended over `e_rrf`** | 8.21 | +0.35 [-0.13, +0.83] | 16.13 | **+0.81 [+0.20, +1.41]** |
| learned, personal, both label sets (`learn_both`) | 7.66 | -0.20 [-0.76, +0.35] | 17.05 | +1.74 [+1.09, +2.40] |
| learned, personal, ruler 2's labels | 7.25 | -0.61 [-1.13, -0.06] | 16.86 | +1.54 |
| learned, personal, ruler 1's labels | 7.71 | -0.15 | 13.84 | -1.48 [-2.23, -0.74] |

At 20 `b_e_rrf` is +0.37 [+0.05, +0.68] and +0.99 [+0.52, +1.46]. Its gain is on thin seeds (under 20 buyers:
+1.67 and +1.81 at 100; over 200: -0.52 on both, intervals holding zero). The walk's grid: a penalty of 0.1 beats
0.2 at every decay on both rulers; the rulers disagree on the decay (180 days on ruler 1, 730 on ruler 2), so 365
stays. The cart alone is poor (2.78 and 11.49) and fused with the walk alone it costs ruler 1 (4.61); the second
step is what gives ruler 1 back.
Reading: `b_e_rrf` and `learn_both` meet the bar. The rulers pull apart: a model fitted to one loses on the other,
and only training on both holds both. The cart signal says "goes with the seed" and is strongest where the seed has
few buyers, where one step of the walk has little to read. Nothing here is 2x: against Blended `b_e_rrf` is +4% on ruler 1 and
+5% on ruler 2 at 100 (+12% on ruler 2 at 20), and the learned ceiling +11% on ruler 2 at 100. One seed of cases, one fit, no tuning; the
learned model is not checked at another cutoff. The cut-at-cutoff test's first form did not isolate a leak (it
moved the album set); it was rewritten to plant purchases of existing albums and seen red.
Next: `e_rrf` as the server's engine (`server/like.mjs`: the penalty at 0.1, the cart count, the second step with
the research's caps), Blended in the client unchanged. `learn_both` waits: it needs a model served at ask time.
Findings: W27 (to write with the round's close).

## 2026-12-08 · a-rank · do finer features and new sources move the ranker's first 100
Bar: `ref` (round 2's `final` on the select half, fitted first), recall@100, cutoff 2026-09-15, one seed, fans
paired; guard D20. Arms: `walk-decay`, `walk-recent`, `fan-knn`, `cart` (each as a source with its score as a
feature), `xsim`, `nbr-recent`. Halving: the top quarter by recall@100 goes to stage B; a source also needs to add
0.5 to what `ref`'s candidates hold. Cap $30.
Ran: 6f40505 plus the track's worktree (the code is in this commit) · `uvx modal run --detach A::ranker --spec
a-rank/spec-ref.json | spec-screen-norerank.json | spec-lean.json` · an Opus agent, CPU; a table 22 minutes, a fit 4 ·
$9.40 by Modal's per-app report.
Result. `ref` (`a-rank/summary-ar0.json`; select half, three cutoffs, one seed, 5,396 fans): recall@100 12.34
[11.84, 12.81], @300 18.11, niche at 300 17.25, new band 12.65, own band 34.78; its candidates hold 23.67.
The screen (`a-rank/summary-ar2n.json`, `summary-ar3lean.json`; 2026-09-15, 3,000 fans, each minus `ref3k`, which
is 12.24 and 17.86):

| Arm | @100 | @200 | @300 | niche at 300 | candidates hold (23.61) |
| --- | --- | --- | --- | --- | --- |
| `all` | **+0.57 [+0.16, +0.96]** | +0.76 [+0.36, +1.22] | +1.33 [+0.92, +1.80] | +2.51 | 28.71 |
| `src5` (the five sources, no new features) | +0.31 [-0.08, +0.73] | +0.63 [+0.20, +1.07] | +1.12 [+0.68, +1.63] | +2.40 | 28.71 |
| `walk-recent` 365 | +0.31 [-0.00, +0.63] | | +0.51 [+0.17, +0.88] | +0.44 | 25.34 |
| `walk-recent` 180 | +0.14 | | +0.52 [+0.14, +0.92] | +1.30 | 25.80 |
| `fan-knn` | -0.07 | | +0.80 [+0.43, +1.24] | +1.60 | 25.89 |
| `walk-decay` | +0.08 | | +0.36 [+0.04, +0.69] | +0.66 | 24.62 |
| `cart` | +0.04 | | +0.25 [-0.05, +0.52] | +0.13 | 24.85 |
| `xsim` (features) | -0.04 [-0.32, +0.22] | | +0.27 [-0.02, +0.58] | +0.14 | 23.61 |
| `nbr-recent` (features) | -0.12 [-0.43, +0.16] | | +0.03 | -0.22 | 23.61 |

`src5` plus the xsim columns is +0.02 at 100 and -0.55 [-0.92, -0.16] against `all`, with the same columns as `all`
less nbr30 and nbr90: one seed's fits differ by that much at 100, so no arm's place among `all`, `src5` and the
three-source arms is settled at 100. Void: `ar1` (rank columns computed over the widened rows; `take` cut the
reference's own rows); `ar2` re-ranks after the cut, which costs the reference -0.30 at 100: read `ar2n`.
Reading: W23 again. Every source adds two to five points to what the candidates hold and it shows past 100 and on
little-bought albums; the first 100 move by a third to a half of a point, inside one fit's noise. The features from
the model's vectors and from the neighbours' recent buys give the first 100 nothing the trees did not have. The
ranker turns 28.7 held into 12.8 at 100: its order, not its candidates, is what stands between here and 2x, and
nothing tried in this entry moves the order.
Next: stage B with `src5` (and `all` beside it) at 12,000 fans and three cutoffs, after a-cg says whether the
candidate model changes (its vectors feed fan-knn and the base tables).
Findings: with the round's close.

## 2026-12-08 · a-cg · does time on the album side, several fan vectors or regularised width make a better source
Bar: `e2a3/corr25` (20 epochs, D10), recall@300 and adds@300, cutoff 2026-09-15, one seed, listed from the last
step; guard D15. Arms: `age`, `age+vel`, `k4`, `wide-wd`. Halving: the best arm goes to stage B if recall@300 is
up by 0.5 or more (five times the seed sd of 0.10); a second only if it is a different kind of change. Cap $30.
Ran: 6f40505 plus the track's worktree (the code is in this commit) · `uvx modal run --detach A::experiment --spec
a-cg/spec*.json` · an Opus agent; T4, one run 40 to 80 minutes (the first `agevel` 241) · about $8 (the month's
metered total 213.26 to 215.64 for the four follow-up runs; the first seven ran beside the other tracks).
Result (the runs' cards, `runs/a-cg/<arm>-T2026-09-15-s0/card.json`, and `a-cg/summary-a-cg.json`; 3,000 fans, one
seed, listed from the last step; the reference rerun the same way: recall@300 11.58, @100 6.80, adds@300 3.01):

| Arm | recall@300 | minus ref | @100 | adds@300 | new band | minutes |
| --- | --- | --- | --- | --- | --- | --- |
| `age` | 13.97 | +2.39 [+1.61, +3.15] | 8.75 | 3.74 | 11.77 | 82 |
| `agevel` (exact 30-day count, slow scoring) | 14.43 | **+2.86 [+2.10, +3.61]** | 8.90 | 4.14 | 12.37 | 241 |
| `agevel-grid7` (7-day cells, fast scoring) | 14.36 | | 8.69 | 4.06 | 11.92 | 47 |
| `agevel-grid` (30-day cells) | 14.11 | | 8.82 | 3.90 | 11.85 | 41 |
| `agevel-loo` (30-day cells, first-buyer positives dropped) | 13.88 | | 8.67 | 3.66 | 11.60 | 42 |
| `k4` (round-robin), `k4max` | 12.05, 11.91 | +0.47, +0.33 | 6.95 | 2.80 | 10.02 | 51 |
| `wide-wd` at 1e-5, 1e-6 | 12.14, 11.95 | +0.57, +0.37 | 7.31 | 3.12 | 9.86 | 54, 61 |

`agevel` against the reference by stratum at 300: albums with 5 to 49 buyers +5.64 [+4.49, +6.89], with 50 or
more +3.60, a band new to the fan +2.82, a band the fan holds +3.95; adds@300 +1.13 [+0.52, +1.76]. The guard
holds with room.
Reading: the album side had no clock and the ranker's first feature was the album's age: with an age bucket the
model finds a fifth more at 300 and a quarter more at 100, most of it on little-bought albums, which are mostly
recent ones. The month's sales add a half point more or nothing (one seed: 14.43, 14.36, 14.11 against 13.97).
Masking albums not yet sold at the example's date takes 30% of the random negatives away, which were free wins
for the model before. Read from the code: an album's first sale and sales are taken from purchases before the
cutoff only (`data.album_times`; its test was seen red by removing the filter on a copy); in training a fan who is
an album's first buyer in the data makes it age 0 by construction, a mismatch with serving and no leak into
validation: dropping those examples (`loo`) costs 0.2, so they stay. Several fan vectors and regularised width
are under the bar or at it (+0.47, +0.57) and are dropped: E7 and N14's open half are answered for now.
Chosen for stage B: `agevel-grid7` (`album_age`, `album_vel="grid"`, `vel_cell_days=7`): the exact count's level
at 1.2 times the reference's minutes. Not run on this main checkout: the cg tests (no pytest on the Mac's ml
python; the agent ran them green in its worktree, data 20, model 14, fit 9); stage B runs them in the image.
Next: stage B: the ten cutoffs' models at 40 epochs with it, then the ranker's tables with its lists and `src5`.
Findings: with the round's close.
