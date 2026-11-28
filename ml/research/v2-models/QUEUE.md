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
| D10 | How long later experiments train: 40 epochs (the bar as written: about 35 min and $0.50 a run) or 20 (recall ties, adds 0.15 lower, half the cost). | 20 epochs to compare arms, 40 for the arm that wins and for E9. | E2 onward |

## Decided (2026-11-27)

- **Spent so far** (read from `modal billing summary`, 2026-11-28 00:55): $20.27 metered this month, about $18.70 of
  it round 2's: the harness $3.20, E0 $3.90, E1 $2.47, E1b $7.56, E1c $4.01. The plan's monthly credit is $30.
- **D1** $100 a month on Modal was the choice, GPU allowed; every entry states its cost. The Starter plan allowed
  $42.50 at most, and the limit is set there (2026-11-27, read back from Modal's page: "$1.21 / $42.50"). The page
  also says: "Next payment at $10 in charges, your limit auto-raises after." $30 of it is the plan's monthly credit.
  The person, 2026-11-27 evening: spend up to $100 if Modal allows it. The limit itself is still $42.50; raising it
  needs their Chrome, so it waits for them.
- **D2** The research key: Modal secret `bandpass-releases-read`, made by the person and proven 2026-11-27
  (`train/app.py::check`: reads the releases, a write and the archive's bucket both refused).
- **D4** A depth sample in the crawl, a few percent of calls, uniform fans; the exact change is approved before it runs.
- **D9** A standalone single is an album of one track (its id is minus the track's): in the benchmark's targets, the
  baselines and the candidate model. The night's own loader changes only after 022's shadow nights.
- **D5** The plan is signed off: `PLAN.md` phases 2 and 3, experiments E0 to E9.
- **D6** TensorBoard on Modal: logs on the Volume, opened through a Modal web endpoint. No outside service.

## Next

1. **E2: negatives**, after D10. The correction's strength (`correction`: 0, 0.5, 1) and the number of uniform
   negatives need no new code; exposed and neighbourhood negatives do. The floor: E1b's `random-all`, adds@300 +1.79,
   recall@300 10.36. Every run from here trains a fixed length to the end of its schedule (`patience` 100000).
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
