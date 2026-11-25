# 022 tasks

Ordered by slice; each slice ships alone. Every task starts with the test named, run red first (QUAL-3). Server and crawler tests run with `node --test`, Python ones with `ml/bin/py`. **[H]** is the person's, by hand. Nothing is deleted from the Mac or the Railway volume before slice D, and the archive never.

## Slice A · The archive in the bucket (AC-1 to AC-7)

- [x] **A1 · One guard, in the image.** `server/guard.test.mjs`: the upload's fixtures pass through `GUARD` and `scrub` as they do now, and a body with a stream address, a viewer field or a private item does not. Move them from `ml/crawler/upload.mjs` (which imports them back); `ml/crawler/upload.test.mjs` unchanged and green. *(AC-5, SEC-1)*
- [x] **A2 · The R2 client.** `server/bucket.test.mjs`, against a local HTTP server: Signature V4 equals the one curl makes for the same requests (AWS's published example key trips the secret scan, so the vectors are another hand's signer over placeholder credentials); a redirect, a plain-http endpoint and a body past `max` are refused; `If-None-Match: *` sends and reads as specified; an error names the key and the status and no header. `server/bucket.mjs`, and its command. *(AC-6, AC-16, SEC-1)*
- [x] **A3 · The seal.** `server/seal.test.mjs`: a chunk goes up only when whole and only after every earlier one; its boundaries and rollup equal `Archive.check`; a guard hit stops and names the id; a chunk already there with another rollup stops; a bucket that answers 500, times out or redirects costs nothing and resumes; a restart mid-chunk leaves no partial. `server/seal.mjs`. *(AC-1, AC-3, AC-5, AC-6)*
- [x] **A4 · The restore.** `server/seal.test.mjs`: chunks to one `archive.db` with the same count and checksum as the source; a missing, short or altered chunk refuses. `node server/seal.mjs restore`. *(AC-2, AC-7)*
- [x] **A5 · The check on both sides.** `server/admin.test.mjs`, `server/seal.test.mjs`: `check-bucket` on the server, `backlog.mjs check` on the Mac, each the bucket beside its own side with the same figure, and the first chunk that differs. *(AC-2)*
- [x] **A6 · The backlog from the Mac.** `ml/crawler/backlog.test.mjs`: an answer whose stripped text does not hash to the ledger's checksum stops it and is named by id; resumable by chunk; a body the Mac no longer holds is named; the done mark is written only when the bucket's rollup equals the ledger's. `ml/crawler/backlog.mjs`. `ml/crawler/let-go.test.mjs`: `let-go` refuses without the done mark. *(AC-4)*
- [ ] **A7 · [H] The buckets.** A Cloudflare account and R2; `bandpass-archive` with the 90-day lock on `v1/`, `bandpass-work` and `bandpass-releases`; the tokens of the impl-spec's table; a billing notification. The first chunk by hand, then: a `put` over it refused, a `del` refused, `If-None-Match` as expected (the Not verified line). Railway variables set from stdin, the names only ever printed.
- [ ] **A8 · The first copy.** `backlog.mjs` run by the operator; its report pasted here; both checks print the same figure. *(AC-2, AC-4)* *Rehearsed 2026-11-24 on the whole crawl, read-only, against a bucket in memory: 592 chunks, 591,999 answers, every one the ledger's and past the guard, 7.61 GB, the largest chunk 16.5 MB, 33 minutes of preparing (at low priority, the Mac in use); the roll-ups agree with the ledger's.*
- [~] **A9 · The seal live, and the page's line.** `server/main.test.mjs`: the nights report carries the last sealed id and its age, and says so past a day. Deploy with `BANDPASS_JOBS=off`; one day watched. *(AC-3, AC-6)* *Code done 2026-11-24; the deploy and the day wait for A7 and A8.*
- [ ] **A10 · The restore drill.** From the bucket into an empty folder with a read-only token; the checksum equals the Mac's ledger; minutes and bytes written here. *(AC-7)*

## Slice B · The jobs in shadow (AC-8 to AC-16)

- [x] **B1 · The script's variables.** `server/nightly-sh.test.mjs` runs `ml/service/nightly-server.sh` with stub `python` and `node` first on the path: with nothing set the commands are today's, in today's order, on a Sunday and not; `FANS`, `TRAIN=0` (argument, Sunday and a missing `ranker.txt` each suppressed), `UPTO`, `VERSION`, `PARITY`, `PUBLISH` after each step, a failing publish ending the run, 8 threads. *(AC-8 to AC-10, AC-14)*
- [x] **B2 · The own night on the ask.** `server/nightly.test.mjs`: with an ask, the child gets `UPTO`, `VERSION` and `PARITY` beside today's three and nothing else of the environment; without one, today's exactly. *(AC-13, SEC-1)*
- [x] **B3 · The ask.** `server/ask.test.mjs`: id, count, hash of rollups, fans in order, the next version, a fresh run id; Sundays ask for the training; by hand; a seal that failed still asks with the last sealed id; in shadow the four state files go with it; a fan's username is nowhere in it. `server/ask.mjs`; `run` in `state.mjs`. *(AC-9, AC-10, AC-16, AC-20)*
- [x] **B4 · The night's runner.** `ml/jobs/test_night.py`, with a folder standing in for the buckets and stub steps: no ask, an old ask, an ask already reported each do nothing; the state is brought and returned in the order the spec says; a killed run leaves the volume as it was; a restart ends with the same files; an archive that does not match the ask ends before a step; a kind's `.json` is written last. `ml/jobs/night.py`, `publish`. *(AC-10, AC-14, AC-15, AC-32)*
- [x] **B5 · The training's runner.** `ml/jobs/test_train.py`: the newest whole release, the pair and `models/current.json` last, nothing current after a failure. `ml/jobs/train.py`. *(AC-20, AC-21)*
- [x] **B6 · The log rule.** `ml/jobs/test_night.py`: a step that raises with a title in its message prints the step and the class to Modal's log and the message to neither it nor `progress.json`; the run's own file keeps the step's output. *(AC-32, BP-6)*
- [x] **B7 · The digest and the comparison.** `ml/jobs/test_parity.py`: equal data in another row order is equal; a changed value, a missing row, a swapped pair of albums and a changed word each are not; the ignored fields are ignored. `server/compare.test.mjs`: within and past the tolerance, a missing side, a Sunday. `ml/jobs/parity.py`, `server/compare.mjs`. *(AC-12, AC-13)*
- [x] **B8 · The take, in shadow.** `server/take.test.mjs`: every refusal in the feature spec's AC-17 by itself (another run, an older one, another `upto`, a name with `/`, `..`, an absolute path, a link, a checksum, a size, too little room, an index that does not open, that answers no seed, or that holds nine tenths less, a fan without a list and not named as not scored); nothing written outside its folder; a restart mid-take; the kept two; an unlisted fan's file dropped; the daily sweep. `server/take.mjs`. *(AC-17, AC-22, SEC-1)*
- [x] **B9 · The report.** `server/take.test.mjs`, `ml/jobs/test_night.py` (the pair's time) and `server/main.test.mjs`: each field from its owner; `trained_at` from the pair's own time; the running check sees one night in shadow; the training is its own line. *(AC-24)*
- [ ] **B10 · Modal's file.** `ml/jobs/app.py`; `ml/jobs/test_pins.py`: the image is `server/Dockerfile` and its pinned packages are the ones the test names. A run with `--memory` and `--cpu` overridden, no file edited. *(AC-8, AC-11)*
- [ ] **B11 · [H] Modal.** An account, a workspace budget, the two secrets, `modal deploy`. First run by hand on a stale ask, then on the real one; assembly, copy and step times written here, and `ephemeral_disk` declared from them. *(AC-31)*
- [ ] **B12 · The tolerance.** The server's night twice on one `UPTO` (into an empty folder the second time); `tolerance.json`, and the numbers here. *(AC-12)* *First look 2026-11-25: the real script in the server's image, on the first 12 chunks read from R2 (11,999 answers), twice on the Mac with 8 threads: every line equal with no tolerance at all (17 tables, 200 albums, 19,357 scene scores, an index of 190 thousand entities; no model yet, so the blend).*
- [ ] **B13 · Seven nights.** `BANDPASS_JOBS=shadow`, each morning's comparison pasted here, one of them a Sunday; AC-19's times read off them and corrected in the spec if they miss. *(AC-13, AC-19, AC-28)*

## Slice C · Served from the jobs (AC-17 to AC-27)

- [ ] **C1 · The links.** `server/serve.test.mjs`: the migration moves today's folders to `.own` once and is safe to run twice; the mode picks the target at start; `Like` re-opens after a swap; `fanFile` refuses a file that is a link; a rollback is one rename; a stray link outside the volume is refused. *(AC-17, AC-18, AC-23, AC-27)*
- [ ] **C2 · Serving the take.** `server/take.test.mjs`: each kind is swapped when it is ready, alone; routes, bodies, tags and 304s as today (`server/main.test.mjs` re-run against taken folders); a device's date is the list's own. *(AC-18, AC-19)*
- [ ] **C3 · A fan removed.** `server/admin.test.mjs`: files leave every kept folder and nothing puts them back; the bucket's follow in the sweep; re-adding works. *(AC-22)*
- [ ] **C4 · The operator's commands.** `server/admin.test.mjs`: `ask night|train`, `back <kind>`, `check-bucket`. *(AC-8, AC-23)*
- [ ] **C5 · The releases' bucket.** `ml/jobs/test_night.py`: a release's manifest is written last, a version already there is never written over, and what is kept is the two newest and the Sundays (`server/take.test.mjs`, the sweep). `server/main.test.mjs`: the route answers 410 in `serve`. A read of one release with the research credential, and the same credential refused on the other two buckets, by hand once. *(AC-26)*
- [ ] **C6 · The page in serve.** `server/main.test.mjs` and `ml/dashboard/nights.html`: the run's progress as today's; late after 26 hours; training as its own run; `job_run` rows. *(AC-24, AC-25)*
- [ ] **C7 · [H] The switch.** After seven equal nights: `BANDPASS_JOBS=serve`, then the first morning watched, the lists' hour, the phone and the laptop each read once. Off again and on once, the same day. *(AC-19, AC-28, AC-29)*
- [ ] **C8 · The bill.** A month after C7: the real bills beside the estimate in the impl-spec's Cost. *(AC-31)*

## Slice D · The old night goes (AC-28 to AC-30)

- [ ] **D1 · [H] At the person's word, four weeks after C7.** Read AC-29 and C8 first.
- [ ] **D2 · The server without Python.** `server/Dockerfile` loses the Python and its packages, `ml/jobs/Dockerfile` carries them (`ml/jobs/test_pins.py` follows); `nightly.mjs`, its spawn and the shadow's comparison leave, with `GET /dataset/latest` and `ml/crawler/release.mjs` and their tests. *(AC-26, AC-30)*
- [ ] **D3 · [H] The volume.** The parts and releases the server no longer uses, by the operator's command, listed first; the archive untouched; a restore drill again. *(AC-30, AC-7)*

## Usability

No Bandcamp page and no device screen changes. The operator's nights page is checked by hand at A9, B13 and C6 (a night running, failed, late, in shadow, trained); findings go in `docs/usability/log.md`.

## Deliberately not here

A test of new models, the GPU, a sized container per step, DuckDB, the Mac uploading to the bucket, pruning the archive: the research phase after this spec.
