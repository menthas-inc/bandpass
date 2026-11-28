# Round 2 queue

What is next, in order, and what waits on the person. Re-ordered at the end of every session; the person can re-order
it at any time. Each line: what, why now, rough cost. Done lines move to `LOG.md` and leave here.

## Waiting on the person

| # | Decision | Recommendation | Blocks |
| --- | --- | --- | --- |
| D3 | Radio v0 early (after the benchmark), or strictly fourth. | Early: it needs no new model and it is the source of listening data. | Phase 4 |
| D4a | Approve the planner change for the depth sample (to be proposed: about 3% of calls, uniform fans by hash). | | The depth sample |
| D7 | Read every locked-bucket fan once more after the test window closes (about 40,000 calls, one time), so the test is not heavy buyers only. A crawl change. | Yes, about 30 days after the window opens. | The test window |
| D8 | A read-only count of the listen log on the Railway server. | Yes. | Phase 3, listening |

## Decided (2026-11-27)

- **Spent so far** (read from `modal billing summary`, 2026-11-28 00:55): $20.27 metered this month, about $18.70 of
  it round 2's: the harness $3.20, E0 $3.90, E1 $2.47, E1b $7.56, E1c $4.01, E2a $5.25, E2a2 $6.72: $32.24 metered by 06:12, $1.32 of it billed past the plan's $30 credit. The limit is $42.50. The plan's monthly credit is $30.
- **D1** $100 a month on Modal was the choice, GPU allowed; every entry states its cost. The Starter plan allowed
  $42.50 at most, and the limit is set there (2026-11-27, read back from Modal's page: "$1.21 / $42.50"). The page
  also says: "Next payment at $10 in charges, your limit auto-raises after." $30 of it is the plan's monthly credit.
  The person, 2026-11-27 evening: spend up to $100 if Modal allows it. The limit itself is still $42.50; raising it
  needs their Chrome, so it waits for them.
- **D2** The research key: Modal secret `bandpass-releases-read`, made by the person and proven 2026-11-27
  (`train/app.py::check`: reads the releases, a write and the archive's bucket both refused).
- **D4** A depth sample in the crawl, a few percent of calls, uniform fans; the exact change is approved before it runs.
- **D10** Arms are compared at 20 epochs, the schedule run to its end, no early stop; the arm that wins, and E9, are
  run again at 40 (the person, 2026-11-28, after first choosing always 40). The 20-epoch floor is E1c's `epochs20`:
  adds@300 +1.64, recall@300 10.31, seed sd 0.09.
- **D9** A standalone single is an album of one track (its id is minus the track's): in the benchmark's targets, the
  baselines and the candidate model. The night's own loader changes only after 022's shadow nights.
- **D5** The plan is signed off: `PLAN.md` phases 2 and 3, experiments E0 to E9.
- **D6** TensorBoard on Modal: logs on the Volume, opened through a Modal web endpoint. No outside service.

## Next

1. **E2c first, then E2b** (the person, 2026-11-28: the number of negatives may only pay under the right kind, so
   the kind is settled first). **E2c**: which negatives. Arms, each added to the batch's own negatives: exposed
   (albums of the fan's bands that they do not hold); neighbourhood (an album drawn two steps out: a fan who shares
   an album with this one, then one of that fan's albums this one lacks); each at a small and a large share of the
   step's negatives. New code and tests. **E2b** after it, on the winning kind: the number and the share. The floor
   at 20 epochs is E2a's `none`: adds@300 +2.07, recall@300 10.17 (`correction: 0`). At 40 epochs it has not been run.
2. **The bars still missing from the leaderboard:** the nightly ranker's own row (LightGBM, trained per cutoff),
   EASE on more than 20,000 albums, a tuned iALS from `implicit`. And the baselines' learning curves at nested sizes.
3. **The inputs' tables** before E4 and E5: subscriptions and bundles folded to one item a band, the scene path as of
   each cutoff, residual k-means codes and their balance.
4. **Phase 1, the rest of `01-production.md`**: the jobs diagram and one traced example per surface.
5. **Read the listen log** (after D8): plays per fan, per origin, outcomes, seconds over length.
6. **Propose the depth sample** to the planner (D4a): the change, its cost in calls a day, a test.
7. **Not built in the harness yet:** 300 / K lists per fan vector (E7), a resume from `last.ckpt` after a container
   is lost, the cost of a run in dollars on its card (minutes and device are there).

## Parked (ideas, not yet ordered)

- Audio embeddings for the cold tail (H4): needs a decision on fetching audio at all.
- Own-band signal as taste or exposure (H7): probably only testable online.
- Read the logs spec 014 already writes (H8): builds and impressions.
- Labels and Fans as server lists: the browser's versions leave the web; server versions are not planned yet.
- A tuned iALS as a second candidate model: dropped with the wide search (2026-11-27); EASE is already a source.
