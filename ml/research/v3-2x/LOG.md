# Round 3 log

Newest first. The entry format and the rules are in `../README.md`.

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
