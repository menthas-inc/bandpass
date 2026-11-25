# 022 The night's jobs, off the server, impl spec

Status: written 2026-11-24 after the gate passed; tech-lead review folded in the same night (what it changed is at the end). The what is in `feature-spec.md`. Providers, the person's choice from `ml/research/compute/reports/Recommender training compute plan.md`: **Modal** runs the jobs, **Cloudflare R2** holds the data, **Railway** keeps the API, the upload and `archive.db`. Nothing is built.

## Shape

```
Mac ──upload──> Railway: archive.db ──seal (daily)──> R2 bandpass-archive (locked 90 days)
                   │  asks/night.json, asks/train.json          │ read
                   └──────────> R2 bandpass-work <── read/write ─┴─ Modal: night, train
                   <── kinds it asked for: lists, scenes, index, report
```

- **The server is the only one that names a run.** It seals, then writes an ask (`{run, kind, version, upto, count, sha, fans, at}`; `version` is the release's number, so it never goes back when a volume is lost). A job reads the ask for its kind; the server takes only files under `runs/<that run>/`. Nothing pushes to it.
- **The job is today's script.** `ml/service/nightly-server.sh` runs in both places. It gains these variables, each defaulting to today's behaviour: `FANS="${FANS:-$(node server/admin.mjs fans)}"` (the container has no `state.db`); `TRAIN`, default 1, where 0 suppresses **all three** of its triggers (the argument, Sunday, no model); `UPTO` and `VERSION`, passed to the build as `--upto` and `--version`; `PUBLISH`, a command run after a step with the kind's name; `PARITY=1`, the digest as the last step; and `OMP_NUM_THREADS` and its two siblings, default 8 in both places.
- **The training is `python ml/local/recs.py train`**, unchanged, in its own container.
- **The modes** are one setting on the server, `BANDPASS_JOBS`: `off` (default, today; with a bucket configured it still seals), `shadow` (seal, ask, take and compare; its own night runs on the ask's `upto` and is served), `serve` (seal, ask, take and serve; no own night). `BANDPASS_NIGHTLY` stays configured in every mode; `serve` does not start its clock, so AC-29 is `BANDPASS_JOBS=off` and a restart.

## Surfaces and tracks

| Track | Slice | What is built |
| --- | --- | --- |
| **Server** | A | `server/bucket.mjs` (R2 over `fetch`: get, put, head, list, delete), `server/seal.mjs`; `admin.mjs check-bucket` |
| **Mac** | A | `ml/crawler/backlog.mjs`, the resumable backlog copy; the restore drill |
| **Jobs** | B | `ml/jobs/app.py` (Modal only: image, sizes, schedules, volume, secrets), `ml/jobs/night.py`, `ml/jobs/train.py` (no Modal import), `ml/jobs/parity.py`; the variables in `nightly-server.sh` |
| **Server** | B | `server/ask.mjs`, `server/take.mjs` (shadow: take and compare, serve nothing) |
| **Server** | C | `take.mjs` into service; `main.mjs` reads through it; `admin.mjs ask`, `back`; the report's two halves |
| **Dashboard** | B, C | `ml/dashboard/nights.html`: the copy's line, the comparison, training as its own run, late |
| **Server** | D | the image without Python; the volume's clean-up, by hand |

No host-page, extension, popup or Android track.

## Host page dependencies

None. No selector, page or Bandcamp endpoint is read or called by anything here (the jobs read stored answers only). Rate: zero calls.

## Data and sync

### The buckets

`bandpass-archive`, bucket lock by age, 90 days, prefix `v1/` (R2 bucket locks refuse overwrite and delete; read 2026-11-24). One object pair per **chunk** of the build (`CHUNK = 1000`, `ml/dataset/build.py`): chunk `c` is the ids from `1000c` to `1000c + 999`.

- `v1/c000580.db`: a SQLite file with today's `responses` table and the chunk's rows, no index, vacuumed. SQLite because the build reads SQLite (AC-1). About 13 MB; about 580 of them today.
- `v1/c000580.json`: `{from, to, count, size, sha256, rollup, sealed_at}`. `rollup` is `Archive.check(from, to).sha` (over `id:sha`), so the same whoever wrote the file. Written after its `.db`; a chunk without its `.json` does not exist.

A chunk is sealed once the archive holds an id past its end (the Mac uploads in id order, so nothing lands behind), and only when every earlier chunk is. The boundaries depend on the id alone, so the Mac's backlog and the server never overlap, and the server seals nothing until the Mac's backlog is marked done (`v1/backlog.json`: `{through, chunks, rollups, at}`, written once, under the lock like the rest); from there it adds (`v1/` listed once at start). Two writers' files are not byte-equal (`requesters` and deflate can differ); every check compares `rollup`, never file hashes. The whole copy's checksum in an ask is the hash of the chunks' rollups in order. A chunk file is one table and nothing that runs (no view, trigger or second table), checked before it is believed.

Before the Mac writes anything it proves the lock on a key of its own (`v1/lock-probe.json`): writing over it and deleting it must both be refused by the bucket. Nothing else under the prefix is ever written over or deleted by this code. `ml/crawler/let-go.mjs` removes only what the copy's mark covers, and nothing without it.

`bandpass-work`:

- `asks/night.json`, `asks/train.json`: the newest ask of each kind, overwritten by the server.
- `asks/<run>/state/{gammas.json, levels.npz, ranker.txt, eval.json}`, in the shadow only: the server's carried state, so both nights start from it (AC-13).
- `runs/<run>/<kind>.json` with kind `lists | scenes | like`: `{run, kind, built_at, upto, model, files: [{name, size, sha256}], not_scored: [fanId]}`, written last for its kind. Files at `runs/<run>/<kind>/<name>`.
- `runs/<run>/start.json` and `runs/<run>/state/{gammas.json, levels.npz}`, outside the shadow: the model pair and the scenes' state this run starts from, written down the first time. Without them a run killed after it had put the new state back would, started again, start from its own result (found by its test, 2026-11-25).
- `models/current.json` = `{run, trained_at, files: [{name, size, sha256}]}`.
- `runs/<run>/progress.json` (replaced as it goes), `report.json` (last), `parity.json` (shadow), `log.txt`.
- `models/<run>/ranker.txt`, `models/<run>/eval.json`, and `models/current.json`, written last.
- `state/{gammas.json, levels.npz}`, the scenes' carried state, copied after the scenes step and read at a run's start. It is the one carried thing that cannot be rebuilt from the archive, so it lives here and not only on the volume. `predict` reads `levels.npz` when the served variant has scene features (`recs.py`, none today); it runs before `scenes`, so it is the previous run's.

`bandpass-releases`: `v<N>/…`, the release's files as the manifest names them, `manifest.json` last (AC-26); a release whose manifest is there is never written again, and one cut off before it is written over whole (a `put` once would leave a run started again with files of the first and a manifest of the second). The two newest and every Sunday's are kept. A bucket of its own because R2's keys scope to buckets: a research container's key opens releases and nothing else.

A run id is `n-` or `t-`, the date, and 8 random hex characters; nothing else is in it. Fan ids appear as file names inside `lists` and `scenes`, usernames nowhere.

Kept: `runs/` and `models/` 60 days and never the two newest of a kind, `log.txt` 30 days, by the server's daily sweep, which also deletes list and scene files whose fan is no longer listed (AC-22).

### On the runner

- **The volume** `bandpass-keep` (Modal Volume v2) is a cache: `archive/` (the chunk files, verified once), `dataset/parts`, `dataset/v*` (the two newest, pruned after each copy-back as the script does locally). Losing it costs one long night (every part parsed again) and no result: the model and the scenes' state are in the bucket, the version comes from the ask.
- **Work happens on the container's own disk** at `/data`, laid out as the server's `/data`, which is the disk that comes with a container: asking for more is billed as memory at 20 to 1 (Modal docs, read 2026-11-25), and a night needs about 35 GB. A step's results are copied to the volume only when its step has ended; parts first, `state.json` last. A killed run leaves the volume as it was (AC-15). Every chunk the night reads is whole, so no open tail chunk is ever copied between runs.
- `archive.db` is assembled on `/data` from the chunk files (`node server/seal.mjs restore <dir> <out.db>`, the same command as the drill's, one implementation), counted and rolled up against the ask; a mismatch ends the run before any step. The first three chunks (36 MB) restored in 0.17 s on the Mac (2026-11-24), so the whole is expected under a minute there; measured on the runner in slice B; past ten minutes, `archive.db` itself is kept on the volume and only new chunks are added.

### On the server

`<data>/taken/<kind>/<run>/…`. In `serve`, `<data>/recs`, `<data>/scenes` and `<data>/like` are symlinks to a taken folder, and a swap is one `rename` of a new link over the old. `statSync` in `like.mjs` follows the link, so a new run changes the inode and re-opens it, as today; `fanFile`'s `O_NOFOLLOW` guards only the last component. Nothing that reads those paths changes, `admin.mjs back` is one rename, and the slice's one migration moves today's real folders to `recs.own`, `scenes.own`, `like.own`. At start the links follow the mode: `off` and `shadow` point at the `.own` folders, which the server's own night writes and nothing else.

`state.db` gains `run(id text primary key, kind text, version integer, asked_at integer not null, upto integer not null, fans text, outcome text)`; `fans` is what the run was given, so a list missing for one of them is seen. In slice C (C6) `job_run`'s schema and reader move out of `nightly.mjs` into `state.mjs`, so the take can write a row for a run it took (`name` `nightly` or `train`), and `GET /crawl/status` reads as today in every mode.

### Never in a bucket, on a runner or in a run

`state.db`, tokens, the upload key, heard, playlists, Not for me, listens, actions, usernames, anything of a session.

### Who holds which credential (AC-16)

| Credential | Opens | Lives | Replaced by |
| --- | --- | --- | --- |
| Server | object read and write, `bandpass-archive`, `bandpass-work` and `bandpass-releases` (the sweep) | Railway variables `BANDPASS_R2_ENDPOINT`, `BANDPASS_R2_ID`, `BANDPASS_R2_PASS` (the archive's bucket name is `BANDPASS_R2_ARCHIVE`, default `bandpass-archive`) | new token, set, redeploy, revoke |
| Job, archive | object read, `bandpass-archive` | Modal secret `bandpass-archive-read` | new token, replace secret |
| Job, work | object read and write, `bandpass-work` and `bandpass-releases` | Modal secret `bandpass-work` | same |
| Research | object read, `bandpass-releases` | Modal secret `bandpass-releases-read`, made when the first experiment needs it | same |
| Mac, backlog | object read and write, `bandpass-archive`, expires in 7 days | the repo's `.env` (git-ignored, the person's own), mapped to the copy's names by the command that ran it | revoked when AC-4 is done |
| Mac, drill | object read, `bandpass-archive` | same file | made for each drill |
| Modal deploy | the Modal workspace | the Mac, `modal token` | Modal's page |

R2's object tokens scope to buckets and cannot change a lock or delete a bucket (R2 docs, 2026-11-24). Nothing holds an admin token but the account owner.

## Permissions

None: no manifest line, no host permission, no Android permission.

## The parts

### `server/bucket.mjs`

AWS Signature V4 over `fetch`, about 80 lines, no dependency: `get(key, {to, max})` streams to a file or a buffer and stops past `max`; `put(key, body|file, {sha256, ifNoneMatch})`; `head`, `list(prefix)`, `del`. Every header that changes what a request does is signed, `if-none-match` among them; a listing that repeats its page or never ends is given up. One configured endpoint, https, `redirect: "error"`, 60 s idle timeout (the first copy met stalls of 42 s that then went through, 2026-11-25), errors that name the key and the status and never a header. A `put` of a chunk uses `If-None-Match: *`: a key that exists must have the same `rollup` in its `.json`, and is never written over. Under the lock R2 answers 409, not 412, to a `put` over a key that is there, condition or not (seen 2026-11-25, when an upload cut off by the clock had landed): `put` with `once` asks with a `head` and says the key is there. It is also a command (`node server/bucket.mjs get|put|list …`), which the jobs use, so there is one client and no new Python package.

### `server/seal.mjs`

`tick(now)`, called each minute: one chunk a tick while any is whole and unsealed (20 to 80 a day), and before an ask:

1. For each row: inflate, then `scrub` must remove nothing and `GUARD` must not match; one hit stops and names the id (AC-5). the text is the one its checksum names; `unclean` then says whether the upload of today would take anything out (`strip`) or the guard would stop it. `GUARD`, `strip`, their lists and the two fan-page endpoint names move to `server/guard.mjs`, which `ml/crawler/upload.mjs` imports, so there is one copy and it is in the server's image; a private or hidden item, like a stream address, must not be there to remove. (`trim` stays in the crawler: it is a keep list for fan pages, applied before the upload.) 25 rows a slice, then the event loop is given back.
2. Write the chunk to a temporary SQLite file on the volume, checksum it, `put` `.db` then `.json` (`If-None-Match: *`; a key already there must have the same `rollup`).
3. Remove the temporary file.

A failure logs the step and the error's class, retries at the next tick with 1 to 30 minutes of back-off, and never throws into the server. `shortcut: one process, so a seal and a device's request share it; move it to a child process if a request is ever slower while it seals.`

### What checks what (AC-33)

| Data | As it moves | At rest |
| --- | --- | --- |
| Answer, Mac to server | its text's checksum, on arrival (`archive.mjs`) | `scrub`: each within 30 days. The Mac's ledger against the server's figure, daily |
| Answer, server or Mac to bucket | checksum and guard before, R2 checks the signed hash of the body | `scrub`: read back once written, then each within 30 days |
| Archive, bucket to a job | every file, count and roll-up (`seal.mjs restore`) | the same, each night |
| Lists, scenes, index, bucket to server | every file's checksum, then that it is usable (`take.mjs`) | replaced nightly |
| Model and carried state | checksum named beside each | the same, each run |
| Release | the manifest's checksums, by whoever reads it (`bench.py`) | by its readers |

### `server/scrub.mjs`

`tick(now)`, each minute, one file when one is due: never read, then one found wrong a day ago, then the longest unread once `30 days / files` has passed since the last. State in `state.db` (`scrub`: chunk, when, the server's own roll-up, what was wrong), so a restart goes on. 644 files, 8 GB, are first read over about eleven hours; then about 22 a day. R2 charges nothing to read out; a file is about a second of work, given back every 25 answers. `GET /crawl/status` carries `check`: one figure over the chunks from the first to the first not read or not right.

### `server/ask.mjs`

At 08:50 UTC in `shadow` and `serve` (and on `admin.mjs ask night|train`): the last sealed id, the count and the hash of the rollups up to it, the listed fans as `admin.mjs fans` orders them, the next release number (one past the greatest in `run` and in the server's `dataset/`), a fresh run id; in `shadow` the four state files; then `put` the ask, and last the `run` row. The training's ask is written on Sundays at the same minute. If the seal failed, the ask still goes out, with the last sealed id (AC-3). The count and the roll-ups come from the bucket's own lists, read eight at a time, not from the archive (its checksums lie behind the bodies, so reading them means reading all of it). A copy that is not whole up to the backlog's mark is not asked of. A bucket that does not answer is tried again each minute until 09:00; there is no run until its ask is in the bucket, so a server killed while asking asks again. The carried files travel with their size and checksum in the ask. The training's ask has no fan, number or state.

In `shadow` the server's own night is given the ask: `Nightly` passes `UPTO`, `VERSION` and `PARITY=1` (the threads are the script's own default) to its child beside the three it passes today (`childOptions`, an allow-list; the server's keys still never reach it). At 09:00 both nights start from the same id, state and model.

### `ml/jobs/night.py` and `train.py`

Plain Python and `sh`, no package beyond the standard library in the runner, run as `python ml/jobs/night.py run`. Its tests (`python3 ml/jobs/test_night.py`, on the host: they need Node) run the real script, the real report and the server's own chunk files, with stub steps and folders as buckets. It empties its data folder only when its own mark is in it, so pointed at the server's `/data` by mistake it refuses.

1. Read the ask for the kind; older than two hours (six for the training, which is asked at 08:50 and begins at 11:30), or its `report.json` exists: print the step `no ask`, exit 0.
2. Bring the volume's tree and the chunk files to `/data`; assemble; check.
3. Resolve `models/current.json` once (in the shadow, the ask's state); copy the pair to `/data/recs/model`, keeping the file times, since the report reads `trained_at` from them; write its run to the report.
4. `FANS=… TRAIN=0 UPTO=… VERSION=… PUBLISH="…" sh ml/service/nightly-server.sh` under `BANDPASS_DATA=/data`. `PUBLISH build` uploads the release to `bandpass-releases`; `PUBLISH lists`, `scenes`, `like` write that kind's files, then its `.json`. A publish that fails ends the run. The steps hold no credential: `PUBLISH` is `python ml/jobs/night.py publish`, which asks the runner through a file and waits for its answer, and the script's environment is an allow-list. A release whose manifest is in the bucket is not written again.
5. Copy what a night carries to the volume; `progress`, `report` and the log to the work bucket. The run's log holds the steps' own output; Modal's log gets the step's name, time, exit code and, for a failure, the class of the error.

The training (`ml/jobs/train.py`, the same runner with one step): the newest release on the volume whose manifest is written, `recs.py train`, then `models/<run>/` and `models/current.json`, only when it ended and wrote both files. Its report names the release it read.

### `ml/jobs/app.py`

- `image = modal.Image.from_dockerfile("server/Dockerfile", context_dir=".")`: the pins are the server's own file (AC-11). At slice D the Python half moves to `ml/jobs/Dockerfile` and the test of the pins goes with it.
- `night`: `cpu=(2, 16)`, `memory=(16_384, 32_768)`, `timeout=6*3600`, `retries=1`, `max_containers=1`, `schedule=modal.Cron("0 9 * * *")`, volume, two secrets.
- `train`: `cpu=(4, 16)`, `memory=(16_384, 32_768)`, `timeout=6*3600`, `schedule=modal.Cron("30 11 * * 0")`.
- Threads come from `nightly-server.sh` (8 in both places), since Modal would otherwise set them to the CPU request, which is 2 (Modal docs, read 2026-11-24).
- One-off size (AC-8): `modal run ml/jobs/app.py --job night --memory 65536 --cpu 8`, which calls the same function with `with_options`.
- A schedule cannot be paused; turning one off is `JOBS_NIGHT=0` read by `app.py` at deploy, and a deploy.

### `server/take.mjs`

`tick(now)`, each minute, while a run is asked and younger than 8 hours, then every hour for a day:

1. `get runs/<run>/progress.json` and `report.json` into the report (below).
2. For each kind not yet taken from this run: `get runs/<run>/<kind>.json` (64 KB at most). Refuse, with a reason the page shows, unless: `run`, `kind` and `upto` are the ones asked; the run is newer than the one in service; every name matches the kind's pattern (`^\d{1,15}\.json$` for lists and scenes, `^index\.db$`); every size is under twice today's (a list 4 MB, a fan's scenes 16 MB, the index 3 GB) and the volume keeps 5 GB free after it. Volume budget: archive 7.6 GB, the index twice 2.8 GB, the old night's 8.5 GB until slice D; 31 GB are free today.
   A refusal holds until the kind's list changes (a run started again may put it right); one for want of room is tried again each minute.
3. Download to `<data>/taken/<kind>/.<run>/`, no more of a file than its list says, each checked as it streams; the index must hold its own tables and nothing that runs; then the usable check (feature spec AC-17); drop the files of any fan not listed now; rename the folder; in `serve`, swap the link.
4. Keep the one in service and the one before; remove the others.

In `serve` the server's own night does not start (`BANDPASS_NIGHTLY` is ignored): the folders it writes are not the ones served. Without a bucket the mode is `off` whatever the variable says. `server/serve.mjs` (`Links`) moves today's folders behind the links at every start (once), points them at the newest run taken of each kind in `serve` and at `.own` otherwise, and puts back a link that leads anywhere else. In `serve` a run's end is a `job_run` row (`nightly` or `train`), so `GET /crawl/status` reads as it did; the page's night is the run's report and progress, the history one list, and `late` is the server's (no night ended well in 26 hours; a training does not count).

`main.mjs` changes in one place: `latestRelease` answers 410 in `serve` (AC-26). In slice D the route and `ml/crawler/release.mjs` are removed; `ml/graph/extract.py` then names the last local release only.

**A fan removed** (`admin.mjs delete-fan`): its files leave every kept folder (`taken/*/*`, the `.own` folders), so `back` has nothing to put back; the next sweep deletes the bucket's list and scene files whose fan is not listed. No table: the list of fans is the rule.

### The report (AC-24, AC-25)

`ml/dataset/night_report.py` runs in the container as today and its file travels as `report.json`. The server owns every field that is about the server and merges one line a night:

| Field | Owner |
| --- | --- |
| steps, times, peak memory, `failed_step`, `release`, `lists`, `accuracy` (`trained_at` included) | the run |
| `sizes`: `dataset_mb`, `parts_mb`, `words_mb`, `recs_mb`, `scenes_mb`, `like_mb` | the run (what it made) |
| `sizes`: `archive_mb`, `state_mb`, `logs_mb`, `free_mb`; `archive` (count, last id, per day) | the server, from its own volume |
| `outcome`, `late`, `where` (`server` or `modal`), `run` | the server |

The run's `progress.json` feeds `steps.jsonl` and `current.json`, the files the page already reads, in `serve`. In the shadow the job's report, progress, history and comparisons are the server's files under `<data>/night/modal/`, and `GET /night` carries them as `modal`, apart: `nightReport`'s running check sees one night, `history.jsonl` is the script's alone (it rewrites the file as it ends, so a line added from the server could be lost), and the page's charts plot one series. The page draws them as a block of their own.

### The comparison (slice B)

`ml/jobs/parity.py digest <data>`: per release table the row count and an order-free hash of its values (`pandas.util.hash_pandas_object`, summed, one table at a time); per fan the album ids in order, scores and words' hash; per fan the scenes' ids and values; the index's counts and order-free hashes of `ent`, `buys`, `owns`, `track`; for a training, the window, the fans' hash and the recall (`eval.json` gained `fans_sha`). On a Sunday in the shadow the script predicts once more before it trains and keeps those lists (`night/before/`) for the digest, so both sides' lists are of the model of before the training. Scenes: the whole ids' and values' hash, and two thousand of the values to measure how far apart two are. The release alone took 12 s and 1.8 GB on 32.6 M purchases (the Mac, 2026-11-25). Ignored: `built_at`, `builder_sha256`, `source_snapshot`, `meta.built_at`, file sizes.

Both nights write `parity.json` as their last step (`PARITY=1`), the server's to `<data>/night/parity.json`, the run's to the work bucket. `server/compare.mjs` reads both and gives one result per line of AC-12, with the tolerance from `<data>/night/tolerance.json`; the take keeps them (`night/modal/compared.jsonl`). A digest carries its ask's last id and release number, so another night's is never compared; the server's is waited for, eight hours at most, and a missing side then counts as a difference. A training is compared as its own run.

The tolerance: `parity.py digest` of the server's night run twice on one `UPTO` (the second into an empty folder with the archive linked in), and the largest difference of each kind rounded up: the code's own noise. The threads are the same on both sides (above), so what is left over is the machine's floating point; a line outside the tolerance is read by the person before it counts as a difference or widens it.

## Failure modes

| What | What a device sees | What the system does |
| --- | --- | --- |
| R2 or Modal down at 09:00 | The last lists, with their date | No ask, or no run: the next day asks again. Past 26 h the page says so |
| A run killed for memory, or past six hours | The last lists | Modal ends it; no `report.json`; the server records `crashed` after 8 h without one |
| An interrupted run | Nothing | `retries=1` starts it again with the same ask and run id; a kind already taken from it is not taken again. Whether Modal's own restart also counts is measured in slice B (Not verified) |
| A run the server did not name, a bad name, size or checksum, an unusable index | The last lists | Refused whole, one line on the page with the reason |
| The volume lost | Nothing for that night | Parts parsed again from the chunks; slower once. The scenes' state and the model are in the bucket |
| The archive assembly does not match the ask | Nothing | The run ends before a step; the page shows the two counts |
| A guard hit while sealing | Nothing | The seal stops at that id and the page names it; uploads and the API carry on; the lists keep coming from the last sealed id |
| The bucket's lock keeps something that should not be there | Nothing | The account owner lifts the rule, deletes the object, puts the rule back; the procedure is the runbook in `ml/jobs/README.md` |
| The server restarts mid-take | Nothing | The temporary folder is removed at start; the kind is taken again |

## Edge cases

- **Two asks in a day** (by hand): the newer run wins; the older one's kinds are refused as not newer.
- **A model pair that did not copy**: no `ranker.txt`, so `TRAIN=0` keeps the night from training and the blend is served (`recs.py`, as today); the report says which.
- **The seal runs while the Mac uploads.** It takes whole chunks only; a chunk the Mac is still filling waits.
- **A night with no ask** (the bucket did not answer at 08:50): in the shadow the server's own night runs as today, on its whole archive, and that night is not compared and does not count toward the seven.
- **A fan added at 08:55.** Counted from tomorrow, as the ask was written at 08:50 (today the list is read at 09:00; ten minutes is the difference, accepted).
- **A Sunday without a release** (the night failed): the training uses the newest release on the volume and says which.
- **The Mac lets go of bodies before the backlog is done:** `ml/crawler/let-go.mjs` refuses until `backlog.mjs` has written its done mark (`~/bandpass-research-data/backlog.json`: chunks, rollup, date).
- **The archive's `outcome` column** holds only `ok` and `client` (`archive.mjs`), so the guard runs over `client` bodies too, as the upload's does.
- **Modal restarts after the last kind was published:** the same files again; the server has taken them.

## Cost

Per month, at today's size, from the plan (Modal and R2 prices read 2026-11-24): Modal nights about $9.80 and training $1.80, inside the Starter plan's $30 of compute a month, which it gives once a card is on the account ($1 before; read on Modal's usage page, 2026-11-25); the workspace's usage limit is $30, so nothing is charged past it; R2 under $0.25; Railway about $7.40 after slice C (from $16.50). To be replaced by the first month's bills (AC-31). Limits set before the first run: Modal's workspace budget, Railway's as it is ($35 alert, $60 hard), Cloudflare's billing notification.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| The night itself | already here | `ml/service/nightly-server.sh`, the variables in Shape |
| Training, scoring, scenes, index | already here | unchanged files |
| R2 client | platform | `fetch` and `node:crypto`; not the AWS SDK |
| Sealed chunks | platform | `node:sqlite`; `Archive.check` is the checksum |
| Image | already here | `server/Dockerfile` |
| Schedules, retries, volume | Modal | the one dependency; no Airflow, Dagster, Prefect |
| Report | already here | `night_report.py`, `nights.html`, `history.jsonl` |
| Comparison | new code | about 150 lines, removed with the shadow in slice D |

Left out: a job queue, a Modal web endpoint, an SDK on Railway, a second bucket provider, per-step containers, GPU, a model registry beyond the pair and its report, alerting beyond the page (the person may add a notification later).

Leaving Modal: `ml/jobs/app.py` is the only file that names it. Upgrade trigger: a price change past $30 a month, a capacity failure that costs two nights, or a job Modal cannot size.

## Constitution check

DEV-1: the table above, and the cuts in the feature spec. QUAL-3: tasks name tests. SEC-1 and SEC-2: credentials table; no route; names checked before any write. DATA-1: this section. BP-3: amended; the guard before the lock. BP-6: the run's log against Modal's log, tested. The two SHOULD flags are in the gate.

## Not verified

- Security review of slice B (2026-11-25), accepted and left: fan ids in `compared.jsonl`'s notes outlive a removed fan (ids only, 200 lines); `publish` waits without a deadline of its own (Modal's six hours end it). Checked: Modal's own matcher leaves `.env`, `.git` and the dataset out of the context (40 files go up).
- Modal's and R2's throughput on this data; how long the archive takes to assemble and the volume's 6,000 parts to copy; whether an interrupted run and `retries=1` add up. AC-19's times are read off the shadow nights and corrected there, not asserted.
- Modal's workspace budget and whether it stops a run or only warns; its largest container.
- That equal thread counts make equal lists on two machines; the tolerance decides.
- Railway's egress for the daily seal is billed at $0.05/GB (about $0.40 a month).
- Deferred from slice A's security review: one R2 credential for the server's three buckets. A key per bucket is a setting away (`fromEnv`) and is decided at B11, when the second bucket is first used.

## What the tech-lead review changed, and what it did not

Changed: chunks of a thousand ids instead of ranges of twenty thousand (two writers cannot disagree, and the build's own chunk is never open); the guard moved to a module in the server's image and its re-run stated for what it is; the own night takes `UPTO` through an allow-list instead of reading past the sealed id, threads are the same on both sides, and in the shadow both start from the same state (without these the seven nights would compare noise); the swap is a directory link, so `like.mjs` and every reader stay as they are; every report field has an owner; `TRAIN=0` covers all three triggers and `FANS` has a default; the release number comes from the server; the volume is pruned; the release is not copied to Railway each night; one switch, not two; no `removed_fan` table; the take checks `upto`; `let-go` refuses until the backlog is done; the caps are twice today's files, with a volume budget.

Not changed: the archive is assembled each night until measured (the review wants it kept on the volume at once; a copy of a 7.6 GB SQLite file there and back each night is not obviously cheaper, so slice B measures first); `levels.npz` is carried for the scene variants though nothing served reads it today (the review read `predict` as failing without it, which the code does only when the served variant has scene features).
