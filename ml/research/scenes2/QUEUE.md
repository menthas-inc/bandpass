# Scenes round queue

What is next, in order. Done lines move to `LOG.md`. The phases and gates are in `PLAN.md`.

## Waiting on the person

| # | Decision | Recommendation | Blocks |
| --- | --- | --- | --- |
| S1 | Where the review page lives: `/ops/review` with Bandcamp's embedded player, or a tab in the extension's development build with our own player. | `/ops/review`: no extension build or reload between rounds, works on the phone. | Task 6 |

## Next

| # | Task | Starts with (the test first) | Cost |
| --- | --- | --- | --- |
| 1 | `scenes2/cut.py`: a fan's ten as a cut of a tree, by the split test. | A tree with a broad jazz node and a deep electronic subtree: a fan with 4 jazz and 600 electronic purchases gets "Jazz" whole and electronic split; a fan whose purchases inside a node follow everyone's gets no split. | Code |
| 2 | `scenes2/metrics.py`: lift of the cut, the kill rules (band blobs, largest leaf, leaf count), per-leaf best-match Jaccard, churn of a fan's ten. | Hand-made partitions whose lift and Jaccard are known; a planted band blob is caught. | Code |
| 3 | `scenes2/arm.py`: graph, Leiden leaves, the tree (both builders), metrics, the person's cut, into `runs/<arm-hash>/`; skipped when there. | A planted-partition graph of a few thousand nodes: the leaves recover the planted groups; a second call with the same arm does nothing. | Code |
| 4 | `scenes2/data.py` on Modal: albums, co-purchase (now and 30 days earlier), `near-a`, `near-b`, the two fan samples, the person apart, with a manifest; each piece written when done, a restart starts from what is there. | A tiny release built twice gives the same manifest; a piece removed is the only one rebuilt. | Code; then about an hour of CPU once both models exist (after the night of 2026-12-06) |
| 5 | `scenes2/halving.py` and the Modal app: map over arms, read the results, keep the top quarter, read spend before each round and stop at its line. | Fake results: the top quarter is kept, an arm that broke a kill rule is out whatever its lift, a round over its line does not start. | Code |
| 6 | The review page (`/ops/review`, PLAN.md): review sets from the bucket, keyboard answers saved as given, answers back to the bucket. | Server tests: a set is served to the signed-in operator only; an answer is stored and exported; a half-done set resumes where it stopped. Then a live look with the person. | Code; parallel to 1 to 5 |
| 7 | Round A: 30 arms, first fan sample. | The first arm's result read back whole before the rest are launched. | CPU, part of the round's $10 to $15 |
| 8 | Round B: the top 7, second sample, cut grid, stability. | | CPU |
| 9 | Round C: the person's eye on the top 3 (legs gate). | | About 15 minutes of the person's time |
