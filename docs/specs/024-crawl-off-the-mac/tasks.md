# 024 The crawl, off the Mac, tasks

Ordered by slice; each slice ships alone. Every task starts with the test named, run red first (QUAL-3). Server, crawler and worker tests run with `node --test`, extension tests with `pnpm test`. Status: planned 2026-12-02; nothing built. Done before the plan: one page load from Chrome in rootless podman on Whatbox, served (status 200, no challenge, `--no-sandbox`); the image `ghcr.io/puppeteer/puppeteer` is on the slot.

**The person's steps** are marked 🧑: a production change or a one-way door is theirs to make or to say yes to.

## Slice 0 · The worker, proven (AC-1 to AC-5)

Track: Worker, Host page.

- [ ] **0.1 · The shared fixture, `answerOf` and the leaf cursor.** `firstCursor` moves to `src/host/cursor.ts` (no behaviour change; the fan adapter's tests stay green). Tests first: `src/host/research.test.ts` asserts `researchRequest` against `src/host/__fixtures__/research-requests.json` for the nine names at a fixed `now`, and `answerOf` for a 200, a 429 with Retry-After, and no answer. Then extract `answerOf` from `researchFetch`. *(AC-3, BP-4)*
- [ ] **0.2 · The worker's loop.** Tests first (`ml/crawler/worker/worker.test.mjs`, Chrome and the queue faked): one page call a job; no call without a job; no call when the queue errors or is unreachable; exit after 30 minutes unreachable (clock injected); the answer handed in exactly once, never after the 45 s give-up; a stream field stripped, a challenge page handed in whole; the job's `now` reaches the mapping; `LAUNCH` deep-equals the frozen list; the source holds no `/api/` and no `bandcamp.com` beyond the one page address. the first ask carries `?start=1`; the bundle is under 20 KB. Then `worker.mjs` and `pnpm build:worker`. *(AC-1, AC-2, AC-3, AC-11)*
- [ ] **0.3 · Chrome's sandbox on Whatbox.** No test: a probe. Launch the image's Chrome there without `--no-sandbox`, with the seccomp profile Puppeteer documents if needed; record what works in `impl-spec.md` and write it into `LAUNCH`. If nothing works, stop and bring the alternative to the person. 🧑 *(AC-5)*
- [ ] **0.4 · The container.** `Containerfile` pinned by digest, `run.sh`, the cron lines. Probe: does `--memory` end the container at the cap (run it with a 64 MB cap and watch it end)? If not, the cron line ends a container over the cap. Check: after `podman kill`, it is back within ten minutes. *(AC-26)*
- [ ] **0.5 · The trial's queue client.** Test first: `ask` over a unix socket against a throwaway `node:http` server on a socket. Then the `unix:` form of `QUEUE`. *(AC-4)*
- [ ] **0.6 · The trial.** 🧑 says go; the Mac's research Chrome is closed first. `ml/crawler/trial-report.mjs` (test first, on a scratch database: outcome shares by endpoint before and after an id) prints the Mac's figures; the tunnel to a socket; 140 hand-added jobs for the seven quiet endpoints; three restarts of the worker; at least six hours and 500 answers on each of the two busy endpoints. The report goes into this file. On a challenge or a 429: stop the worker, reopen the Mac's Chrome, close the spec. *(AC-4, AC-5)*

## Slice A · The server holds the queue (AC-6 to AC-18)

Track: Server. Ships with `BANDPASS_CRAWL` unset.

- [ ] **A.1 · Move the queue, the rate and the listed fans' read to `server/`.** No new test: the moved tests pass from their new place, and the Mac's importers are repointed. The rotation test is deleted with the rotation. New tests first: no job is handed out while one is leased, and a second asker waits; the queue built first on an empty file makes no `responses` table, and the archive built after it has `sha`; `enqueue` of 1,000 jobs is one transaction and 1,001 is refused. *(AC-6, AC-7)*
- [ ] **A.2 · The strip keeps private and hidden items.** Tests first (`server/guard.test.mjs`): a fan page with a private item keeps it and its tracklist; `unclean` no longer names it; a stream address and a viewer field still go. Then the branch comes out of `strip`. The upload's tests that asserted the removal are changed in the same commit, citing change 6. *(change 6, AC-11, BP-3)*
- [ ] **A.3 · `Archive.add`.** Tests first: the next id after the highest; the same columns as `store` gives the same answer (the logged-out fixture, AC-14's comparison); with `crawl_from` set, `store` refuses an id above it and still takes one below. *(AC-13, AC-14)*
- [ ] **A.4 · The queue on the archive.** Tests first (`server/queue.test.mjs`, against an `Archive` on a scratch file): a fresh answer in `responses` (deflated, as uploaded) completes a job and pages on from its cursor; a result stores through `add` in one transaction with `answer_job` and the job's `done`, and a failing `answer_job` insert leaves no answer; the drift test against the fixture's nine names. *(AC-8, AC-12)*
- [ ] **A.5 · The lease, and whose word an answer is.** Tests first: a result with a wrong or missing lease is not stored and uses no id; endpoint, key, params and time come from the job and the clock whatever the body claims; a late result for a finished job still reaches `rate.record` and a late 429 pauses; `now` rides on the handout. *(AC-9, AC-12)*
- [ ] **A.6 · A dirty answer.** Test first: a result with a stream address left is not stored, fails its job as `dirty`, pauses the rate for a day with an event. *(AC-11)*
- [ ] **A.7 · The routes and the worker's key.** Tests first (`server/main.test.mjs`): the worker's key opens `/crawl/next` and `/crawl/result` and nothing else; the operator's key opens the rest and not those two; each `/crawl/*` route in `ROUTES` has an auth (the walk); a wrong key is slowed as the upload's is; field types and clamps on a result; a body over 4 MB is a 413; an ask that hands out nothing writes no log line; `?start=1` counts a start; `/crawl/job?id=` gives one job; with the switch off, next waits, result is a 409, nothing is stored; no note of a full round holds the fixture's fan id. *(AC-10, AC-15, AC-16, AC-17, SEC-2, BP-6)*
- [ ] **A.8 · Limits.** Tests first: taking in a 4 MB fan page stays under 50 ms (if red, lower the limit and say so here); below the free-space setting next waits and `GET /recs` answers. *(AC-15)*
- [ ] **A.9 · The planner in Node.** Tests first: `server/planner.test.mjs`, the Python `selfcheck()`'s cases ported, red against an empty module. Then `planner.mjs`. Then the parity scripts on the self-check's state (in CI) and on a copy of the real state (on the Mac, by hand): the two pick files are identical over three batches. Then the memory figure: the converted real state loaded in the child, RSS after one cycle, written here; the cap named. 🧑 if over 4 GB. *(AC-18)*
- [ ] **A.10 · The planner's process.** Tests first (the child faked by a script): picks sent over IPC are enqueued and answered with their ids, and the child marks nothing when the answer is an error or does not come; at a start its waiting jobs are in `taken`; with no state it imports `planner/import/` and plans nothing that cycle; a child that exits is started again, at most once a minute, and counted; the state is saved by rename and restored from the bucket's newest when missing; the daily copy goes under the weekday's name. *(AC-18, AC-21, AC-22)*
- [ ] **A.11 · The listed fans' read in the server.** Test first: started with `state.fans()`, it enqueues what `listed.test.mjs` already asserts; not started with the switch off. *(AC-25)*
- [ ] **A.12 · Switching on.** Tests first: with the switch on and no `crawl_from`, a `BANDPASS_CRAWL_FROM` that is not the highest id leaves the crawl off and logs why; the right one writes `crawl_from` and loads the rate with a trouble pause set against the server's clock, its events kept and the floor the code's own. *(AC-9, AC-19)*
- [ ] **A.13 · Deploy, off.** 🧑 deploys. Check: `/crawl/next` with the worker's key answers wait; every device route answers as before; the night's next run is green. *(AC-17)*

## Slice B · The handover (AC-19 to AC-26)

Track: Server, Mac, Worker. One sitting, 🧑 present throughout.

- [ ] **B.1 · The state's export and import.** Tests first: `export_state.py` on the self-check's state, `planner-run.mjs import` of it, the counts equal and a `plan` on both sides equal. Then a rehearsal on the real state into a scratch folder. *(AC-21)*
- [ ] **B.2 · The Mac's service after the marker.** Tests first (`ml/crawler/server.test.mjs`, new, on a scratch folder): with `HANDED_OVER` present `crawl.db` is opened read-only, `/api/next` and `/api/result` are 410, no uploader starts; `/api/state`, `/api/rate`, `/api/policy`, `/api/jobs` and `/api/jobs/<id>` pass through with the key and the key is in no answer; `upload.mjs report` and the agreement stop at the marker's id and say frozen. *(AC-20, AC-27, AC-28)*
- [ ] **B.3 · The handover command.** Tests first (`handover.test.mjs`, every side faked): it stops at a report that does not agree; refuses when the marker exists; prints the waiting jobs as counts; reads the rate before its own pause and turns its times into lengths, so its own pause is not carried; writes the marker last. *(AC-19, AC-24)*
- [ ] **B.4 · The operator's page.** The dashboard reads `worker` and `planner` from the state; a line for "no worker since", today's starts, jobs failed for no answer in the hour, the planner's memory and restarts. Checked by opening the page against a server on scratch data. *(AC-26, AC-27)*
- [ ] **B.5 · The handover.** 🧑 runs `node ml/crawler/handover.mjs`; sets the three Railway variables and the worker's key; starts the worker on Whatbox against the server. Watch one job go out, come back and be stored under `lastId + 1`; watch the planner take in and queue one cycle; read `/crawl/state`. *(AC-19 to AC-25)*
- [ ] **B.6 · The day after.** The seal wrote the new answers' thousand; the scrub's figure is right; the night ran green on answers that include the new path's; the Mac's agreement shows its frozen figure. Close the laptop for 48 hours: the page shows calls throughout. *(the why, change 1, change 2, AC-30)*

## Slice C · What is left on the Mac (AC-27 to AC-30)

Track: Mac, Background (extension).

- [ ] **C.1 · The extension's fetcher goes.** Test first: a test that the development build's worker registers no `bandpass/research` port, red while it does. Then remove the fetcher, the relay, the switch and `researchFetch`; the store build's files have the checksums they had. *(AC-29)*
- [ ] **C.2 · The Mac's dead routes and files.** Remove `/api/answers`, `/api/snapshot`, `/api/policy/status`, `/api/agents`, `/api/run` and what only they used, after grepping `ml/` for callers (`ml/dataset/build.py`'s message about `/api/snapshot` among them). `ml/README.md` and `ml/BRIEF.md` say how the crawl runs now. `docs/tech/decisions.md` gets the decision; CLAUDE.md's status paragraph and its line on the research fetcher are brought up to date. *(DEV-2)*
- [ ] **C.3 · The old planner, frozen.** `run.py` gets a first line saying it is the replay reference and is not run; the `bandpass-ring1` container is removed on the Mac. 🧑 *(AC-21)*

## Usability

Nothing is drawn on bandcamp.com, so there is no `docs/usability/024` file. The operator's page is checked in B.4 and B.5.

## Open after the build

- The reader that skips disputed answers (the person's call, 2026-12-02): built when a worker's key is known to have leaked.
- Whatbox's support has not been asked whether a container running a browser is welcome; their published rules allow a customer's own software that does not burden the server.
- Removing uploaded bodies from the Mac: unchanged, the person's command, not before 2026-12-18.
