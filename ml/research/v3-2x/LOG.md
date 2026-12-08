# Round 3 log

Newest first. The entry format and the rules are in `../README.md`.

## 2026-12-08 · a-like · does a cart signal, a second step or a learned fusion make Like this better on both rulers
Bar: today's walk (`server_recent`) and Blended (`rrf_taste`), 2,400 seeds at 2026-09-15, release v14; ruler 1
recall@100 on the fan's next 30 days, ruler 2 ("same cart", new) recall@20 and @100. An arm goes on if ruler 2 over
Blended has an interval above zero and ruler 1 has none wholly below zero. Drop the rest. Search: a grid for the
walk's decay and penalty (two settings, the surface is the point); the learned fusion is fitted on training-bucket
cases only. Cap $8.

## 2026-12-08 · a-rank · do finer features and new sources move the ranker's first 100
Bar: `ref` (round 2's `final` on the select half, fitted first), recall@100, cutoff 2026-09-15, one seed, fans
paired; guard D20. Arms: `walk-decay`, `walk-recent`, `fan-knn`, `cart` (each as a source with its score as a
feature), `xsim`, `nbr-recent`. Halving: the top quarter by recall@100 goes to stage B; a source also needs to add
0.5 to what `ref`'s candidates hold. Cap $30.

## 2026-12-08 · a-cg · does time on the album side, several fan vectors or regularised width make a better source
Bar: `e2a3/corr25` (20 epochs, D10), recall@300 and adds@300, cutoff 2026-09-15, one seed, listed from the last
step; guard D15. Arms: `age`, `age+vel`, `k4`, `wide-wd`. Halving: the best arm goes to stage B if recall@300 is
up by 0.5 or more (five times the seed sd of 0.10); a second only if it is a different kind of change. Cap $30.
