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

- **D1** $100 a month on Modal was the choice, GPU allowed; every entry states its cost. The Starter plan allowed
  $42.50 at most, and the limit is set there (2026-11-27, read back from Modal's page: "$1.21 / $42.50"). The page
  also says: "Next payment at $10 in charges, your limit auto-raises after." $30 of it is the plan's monthly credit.
- **D2** The research key: Modal secret `bandpass-releases-read`, made by the person and proven 2026-11-27
  (`train/app.py::check`: reads the releases, a write and the archive's bucket both refused).
- **D4** A depth sample in the crawl, a few percent of calls, uniform fans; the exact change is approved before it runs.
- **D5** The plan is signed off: `PLAN.md` phases 2 and 3, experiments E0 to E9.
- **D6** TensorBoard on Modal: logs on the Volume, opened through a Modal web endpoint. No outside service.

## Next

1. **Phase 1, the rest of `01-production.md`**: the jobs diagram (clocks, inputs, outputs) and one traced example
   per surface. The algorithms map is done (2026-11-27).
2. **Read the listen log** (after D8): plays per fan, per origin, outcomes, seconds over length.
2b. **Propose the depth sample** to the planner (D4a): the change, its cost in calls a day, a test.
3. **Phase 2: the benchmark** (`bench/`). First the pin: the releases' bucket keeps only the two newest and the
   Sundays, so the round's release is copied to the research Volume before anything is measured on it. Then the forward protocol with nothing after the cutoff, the strata, the
   baselines' rows, one library model as a cross-check. CPU.
4. **Phase 2: the training harness** (`train/`) on Modal: Lightning, the recorded signals, the
   three failing-first tests, a ten-fan overfit run.
5. **The baselines' learning curves** at the nested sizes.
6. **The inputs' tables**: the fold (tracks, subscriptions, bundles; the unfolded tracks), carts, purchase ages,
   the scene path as of each cutoff, residual k-means codes and their balance.
7. **E0**: the simplest model and the noise floor. Then E1 to E9 in `PLAN.md`'s order.

## Parked (ideas, not yet ordered)

- Audio embeddings for the cold tail (H4): needs a decision on fetching audio at all.
- Own-band signal as taste or exposure (H7): probably only testable online.
- Read the logs spec 014 already writes (H8): builds and impressions.
- Labels and Fans as server lists: the browser's versions leave the web; server versions are not planned yet.
- A tuned iALS as a second candidate model: dropped with the wide search (2026-11-27); EASE is already a source.
