# 024 The crawl, off the Mac, impl-spec

Status: written 2026-12-02 from the reviewed feature spec; tech-lead review folded in the same day (what it changed is at the end). The what and why are in `feature-spec.md`.

## Shape

```
Railway, one service                         Whatbox slot (rootless podman)
┌──────────────────────────────────┐         ┌───────────────────────────────┐
│ server/main.mjs                  │  https  │ worker.mjs (Node)             │
│  GET  /crawl/next   ◄────────────┼─────────┤  asks, strips, hands in       │
│  POST /crawl/result ◄────────────┼─────────┤  │ pipe (no port)             │
│  Queue + RateController          │         │  ▼                            │
│  archive.db: responses, jobs,    │         │ Chrome, one page on           │
│   calls, kv, answer_job          │         │ https://bandcamp.com/ ────────┼──► Bandcamp
│  ListedFans (in process)         │         └───────────────────────────────┘
│  └─ fork: planner-run.mjs        │
│     reads archive.db read-only,  │         Mac
│     sends picks over IPC         │         ml/crawler/server.mjs: the operator's page,
└──────────────────────────────────┘         asking the server with the operator's key
```

One writer of `archive.db`: the server's main process. The planner reads and asks; the worker never sees a database.

## Surfaces and tracks

| Track | What changes |
| --- | --- |
| Server | The queue, the rate, the listed fans' read and the planner move in. Six routes are added. `Dockerfile` unchanged (Node alone, `server/` only) |
| Worker (new, `ml/crawler/worker/`) | One Node program, one container file, one start script |
| Mac (`ml/crawler/`) | `server.mjs` stops holding a queue and becomes the operator's page; `queue.mjs`, `rate.mjs`, `listed.mjs` move to `server/` |
| Host page | None drawn. `src/host/research.ts` keeps `researchRequest`; `researchFetch` goes |
| Background (extension) | The research relay and the content-script fetcher are removed (development build only) |
| Side panel, Popup | None |

## Host page dependencies

| Field | |
| --- | --- |
| Pages | One page, `https://bandcamp.com/`, opened by the worker's Chrome, never logged in. No person's page |
| Selectors | None. Nothing in the page's DOM is read or changed |
| Endpoints | The nine in `researchRequest` (`src/host/research.ts`), unchanged: `POST /api/fancollection/1/{collection_items,wishlist_items,following_fans,followers,following_bands}`, `POST /api/tralbumcollectors/2/{initial,thumbs}`, `GET /api/mobile/24/{tralbum_details,band_details}`, `POST /api/discover/1/discover_web`. Each is triggered by one job from the queue; the requesters are the planner (`bg-ring1`), the listed fans' read (`listed`) and jobs the operator adds |
| Page data | None |
| Rate | One call in flight (the server hands out no job while one is leased). `RateController` unchanged: 1 s start, ×0.85 after 15 quiet minutes with 10 calls, ramp floor 1 s, on trouble a 30-minute pause (or Retry-After), interval doubled, ceiling at failing/0.8. No daily budget (the person's call, 2026-10-19); the planner keeps at most `queue` (1,000) of its jobs waiting. Trouble is judged by `classify(status, text)` on the server |
| When it breaks | A challenge page or a 429: `rate.trouble`, the page says paused and why; nothing retries. An endpoint whose shape changed: answers store as they come (the archive is raw), `nextPage` returns null and paging stops; the adapter's fixture test (`src/host/research.test.ts`) and the drift test (below) are what fail first in CI. No person sees anything: no page of theirs is involved (BP-1 not in play) |

The research crawl is not under the extension's background scheduler in `docs/tech/decisions.md`; it has had its own rate since 006, and that rate is what moves.

## Data and sync

### On the server, in `archive.db`

`responses` is untouched: same columns, same file format in the bucket (`TABLE`, `COLUMNS` in `server/archive.mjs`). Added beside it, never sealed:

```sql
-- from server/queue.mjs (moved from ml/crawler), as today:
jobs(id, endpoint, params, key, priority, requester, pages_left, max_age_s, parent, state, attempts,
     created_at, started_at, done_at, error, response_id)     -- + lease text
calls(at, outcome, status, ms)
kv(k, v)            -- 'rate', 'policy', 'policy_status', 'crawl_from', 'worker_starts' (a day and a count)
-- new:
answer_job(response_id integer primary key, job_id integer not null, key_no integer not null, at integer not null)
```

- **Why one file:** storing an answer and finishing its job is one transaction. `archive.db` already runs `synchronous = full`.
- **Who owns the schema.** `Archive` owns `responses` and its two indexes and is constructed first. The server's queue creates only `jobs`, `calls`, `kv` and `answer_job`: its `SCHEMA` loses `responses`, both `responses_*` indexes and `agents` (today `create table if not exists responses` in `queue.mjs` would, on an empty volume, make the archive's table without `sha`). A test builds the queue first on an empty file and asserts `pragma table_info(responses)` is empty, then the archive, and finds `sha`. The Mac's read-only service and the queue's own tests get the old table from a `LEGACY_SCHEMA` the tests apply themselves.
- **Fresh-answer reuse** reads `responses` by `key` and `fetched_at` (the index exists). The stored body is the deflated text, which `readBody` already inflates; the next cursor is `nextPage(endpoint, params, text)`. The Mac's `next` column is not brought over (`Queue.cursors` is false here, the code path that exists for databases without the column).
- **`key_no`** is a small number the operator raises when the worker's key is replaced (`BANDPASS_WORKER_KEY_NO`), so "everything taken in under key 3" is one query. The key itself is never stored.
- **Bodies never leave the server's volume** (they are the first copy). Growth is today's: the upload brought the same rows.

### Planner state, on the volume

`/data/planner/state.bin` (`v8.serialize` of the state object, written to a temporary name and renamed), `state.prev.bin` (yesterday's, at the day's rollover), `log.csv` (the Mac's ten columns, appended). Once a day both go to the work bucket as `planner/state-<weekday 0..6>.bin` and `planner/log.csv` through `server/bucket.mjs` `put`; a start with no `state.bin` takes the newest from the bucket.

The state's fields are the Python's (`empty()` in `ml/policies/ring1/run.py`): `snapshot`, `since`, `paged`, `appear`, `ring1`, `own`, `mine`, `listed`, `holders`, `supporters`, `taken`, `ingested`, `members`, `bands`, `detailed`, `last_id`, `day`, `today`, `sampled`, `person`. Sets and dicts become `Set` and `Map`; `members`' arrays stay plain arrays (they are appended to); `person` becomes the set of listed fan ids; `snapshot` is kept because it is a column of the log.

### On the worker

The key file, and one Chrome profile folder (cookies of a logged-out visitor). Nothing else. No answer is written to disk.

### On the Mac

`crawl.db` and `upload.db` are opened read-only by everything after the handover. `~/.config/bandpass/upload.env` keeps the operator's key.

### Never sent, never stored

- A stream address in any answer (stripped on the worker; refused by the server).
- What an answer says about a viewer (`VIEWER` in `server/guard.mjs`).
- Any Bandcamp cookie, crumb or login: the worker has none.
- The person's export file: it stays on the Mac and nothing reads it after the handover.

Kept, by the person's call (feature spec, change 6): items flagged `is_private` or `hidden`, with the flag.

### Who holds which credential

| Credential | Where | Opens |
| --- | --- | --- |
| `BANDPASS_WORKER_KEY` (new, 32+ chars) | Railway variable; on Whatbox a podman secret, mounted as a file, mode 0400 | `GET /crawl/next`, `POST /crawl/result` |
| `BANDPASS_UPLOAD_KEY` (the operator's, as today) | Railway variable; the Mac's `upload.env` | Every `/crawl/*` route but those two, `/night` |
| R2 work bucket key | Railway, as today | The planner's daily copy |

## Permissions

None added. The development manifest keeps `http://127.0.0.1:8787/*` (the scenes relay and the development log still use it). The store manifest is unchanged, and `scripts/check-manifest.mjs` still passes.

## The parts

### `server/queue.mjs`, `server/rate.mjs`, `server/listed.mjs` (moved)

`git mv` from `ml/crawler/` with their tests; `ml/crawler/upload.mjs`, `let-go.mjs`, `compact.mjs`, `cursor-fill.mjs` import from the new path. `rate.mjs` and `listed.mjs` do not change. `queue.mjs` changes:

- **Rotation removed** (`seen`, `fetchers`, `ACTIVE_MS`, `TURN_WAIT_MS`, and its test). `next()` answers `{ waitMs }` while any job is `running` and its lease has not ended.
- **Lease.** `next()` writes `lease = randomBytes(16).hex` on the job and returns `{ job: { id, lease, endpoint, params, now } }`; `now` is the server's clock, which the worker passes to `researchRequest` so its own clock chooses no cursor.
- **`result(r, { keyNo })`:**
  1. `outcome = classify(r.status, r.body)`; always `calls` insert and `rate.record` (a late answer too: AC-9).
  2. The job must be `running` with `lease === r.lease` (compared with `timingSafeEqual`); else stop here, nothing stored.
  3. For `ok`/`client`: `text = outcome === "ok" ? toStore(endpoint, r.body) : r.body`. If `unclean(endpoint, text)` is not null: the job fails with error `dirty`, `rate.pause(now, 24 h)` with an event `dirty`, nothing stored (AC-11).
  4. Store through a `store` function the constructor is given. On the server it is `archive.add({ endpoint, key, params, fetched_at: now, status, ms, outcome, requesters: [job.requester], priority: job.priority, text })`, which deflates, checksums (`sha(text)`), inserts under `max(id) + 1` and returns the id. `add` opens no transaction of its own (`store` does, and they do not nest): `queue.result` owns one `begin immediate` around `add`, the `answer_job` row and the job's `done`. A test makes the `answer_job` insert fail and finds no new row in `responses`. In the queue's own tests the store is the old insert.
- **`enqueue` is one transaction a call** (today each job is its own, which under `synchronous = full` is a disk sync a job), and at most 1,000 jobs a call. Reuse inflates a stored body only when a fresh answer exists for the job's key, which for the planner's picks is the exception; the planner's batch is enqueued in slices of 100 with a turn of the event loop between them.
- **`toStore` and `trim`** stay as they are. `strip` (in `guard.mjs`) loses its private-and-hidden branch (change 6); `unclean` follows from it.
- **Free space.** `next()` answers `{ waitMs: 60_000 }` while `fs.statfsSync(DATA)` shows less than `BANDPASS_CRAWL_MIN_FREE_GB` free (default 5; the planner's own `MIN_FREE_GB` becomes the same setting).

### `server/archive.mjs`

- `add(row)`: one answer under the next id, for the queue. `store(rows)` (the upload) is unchanged, except: when `kv.crawl_from` is set, a row with `id > crawl_from` is a 409 (AC-13).
- A test stores one logged-out fixture answer by `store` (prepared as `upload.mjs` `prepare` does) and by `add`, and compares every column but `id` and `requesters` (AC-14).

### `server/main.mjs`

New `auth: "worker"` beside `"upload"` and `"fan"`, checked like the upload key against `BANDPASS_WORKER_KEY` (same wrong-key slowing). `/crawl/next` is marked `quiet`: an ask that hands out nothing writes no log line (a line a second would bury the fan routes'). Routes:

| Route | Auth | Body limit | Does |
| --- | --- | --- | --- |
| `GET /crawl/next` | worker | | `queue.next()`; notes the ask for "worker connected". The worker's first ask after it starts carries `?start=1`, which adds one to today's `worker_starts` |
| `POST /crawl/result` | worker | 4 MB | `queue.result(body, { keyNo })`; the body is `{ id, lease, status, ms, body, retryAfterMs? }`, each field type-checked, `ms` clamped to 0..120,000, `retryAfterMs` to 0..3,600,000 |
| `GET /crawl/state` | upload | | The Mac's `state()` object (moved with the queue), plus `worker: { lastAskAt, startsToday, noAnswerHour }` and `planner: { up, rssMb, restartsToday }` |
| `GET /crawl/jobs`, `POST /crawl/jobs` | upload | 1 MB | List by `requester`, `state`, `endpoint`, `limit`; enqueue, at most 1,000 a call |
| `GET /crawl/job?id=` | upload | | `queue.detail(id)`: one job with its answer |
| `GET /crawl/policy`, `POST /crawl/policy` | upload | 64 KB | The levers, range-checked as `setLevers` does today |
| `POST /crawl/rate` | upload | 1 KB | `reset`, `faster`, `slower`, `set`, `pause`, `resume`, `reset_ceiling` |

- **The 4 MB limit:** the largest recent stored answers deflate to 29 KB; raw pages of a hundred items are a few hundred KB. The trial records the largest raw text seen (task 0.6) and the limit is checked against it before slice A ships. `readJson` already stops keeping bytes at the limit.
- **50 ms** (AC-15): a test takes in a 4 MB fan page (parse, trim, `unclean`, deflate, insert) and asserts the time; if it fails, the limit comes down, not the test.
- **The switch.** The queue exists only when `BANDPASS_CRAWL=on` and `BANDPASS_WORKER_KEY` is set. Off: `/crawl/next` answers `{ waitMs: 60_000 }`, `/crawl/result` answers 409 and stores nothing, the planner is not started.
- **Switching on (AC-19).** At start with the switch on and no `kv.crawl_from`: `BANDPASS_CRAWL_FROM` must be an integer equal to `archive.status().maxId`, or the process logs why and runs with the crawl off. When equal, `crawl_from` is written and the rate state is loaded from `BANDPASS_CRAWL_RATE` (JSON, see the handover): the interval, the ceiling, the baseline and the last 50 events as they were; the floor is the code's default, as the Mac's service sets it at every start.
- **Logs.** `/crawl/result` notes `outcome=<o> stored=<0|1>`; `/crawl/next` notes nothing. No params, no id of a fan (AC-16). A test greps the notes of a full round for the fixture's fan id.
- **`ListedFans`** is started with `fetchFans: async () => state.fans().map((f) => f.fanId)`.

### `server/planner.mjs` and `server/planner-run.mjs`

`planner.mjs` is `run.py`'s `empty`, `ring1_of`, `ingest_page`, `rate_of`, `unask`, `ingest`, `plan`, `job_of` and the constants and levers, function for function, pure, with `hv(...parts)` as `parseInt(md5(["ring1", ...parts].join(":")).slice(0, 12), 16) / 16 ** 12` (the policy's name is the first part, as in `run.py`). Tuples become arrays compared element by element by one comparator; `round(x, n)` is one helper matched to Python's on the parity fixture. `bootstrap`, `seed_rates`, `seed_details`, `export` and `own_keys` are not ported: the state comes converted, and `own` grows only from listed fans' pages (`ingest`'s `person` test becomes membership in the listed set).

`planner-run.mjs` is `main()`'s loop as a forked child (`child_process.fork`, `execArgv: ["--max-old-space-size=<cap>"]`):

0. At start: with no `state.bin`, take `planner/import/` from the work bucket if it is there (the handover's converted state), else the newest daily copy. Then add every `bg-ring1` job that is `queued` or `running` to `taken`, so a pick made after the last save is not made again.
1. Open `archive.db` read-only. Read levers from `kv.policy`.
2. Take in every answer after `last_id`: `select id, endpoint, params, fetched_at, outcome, body from responses where id > ? order by id limit 200`, inflated and parsed, until short.
3. Count its waiting jobs (`requester = 'bg-ring1'`, `queued` or `running`). At the UTC day's rollover: copy state to `state.prev.bin`, `unask`, reset the day's counts, refresh the listed set from `state.db` (read-only).
4. `plan(...)` when room is over 50; `process.send({ enqueue: jobs, status })`. The parent calls `queue.enqueue`, writes `kv.policy_status` and answers `{ ids }` or `{ error }`. Only on `{ ids }` does the child mark the picks `taken`, count them into `today` and `sampled` and append `log.csv`, as `run.py` does after its POST returns; on an error or no answer in a minute the cycle's picks are dropped and planned again.
5. Save the state every sixth cycle, at the day's rollover and on `SIGTERM` (the Python saves 226 MB every five minutes; step 0 makes a later save safe). Wait five minutes.

The parent restarts the child when it exits (at most once a minute), counts restarts for the page, and stops it with the server. It reads the child's RSS from `process.resourceUsage` reports the child sends each cycle.

- **The day** rolls over at 00:00 UTC, not the Mac's local midnight. `unask` and the daily counts move by the Mac's offset once; nothing depends on which midnight.
- **Memory (AC-18).** Task A.9 loads the converted real state in the child on the Mac and records RSS after one cycle; the cap is 1.5 times that, and the Railway service's memory is raised by the cap. At $10 a GB-month (006 impl-spec, read 2026-11-17) the Python's 1.46 GiB would be about $15 a month; the port's figure is unknown until measured. If RSS is over 4 GB the port stops and the person chooses again (a second service running the Python as it is needs no port).

### The state's conversion (once, at the handover)

`ml/policies/ring1/export_state.py` (in the research image): loads `state.pkl`, writes one JSON-lines file per field to a folder (`paged.jsonl`, `members.jsonl`, ...), streamed. The folder goes to the work bucket as `planner/import/`. On the server the planner's child imports it at its first start (step 0), writes `state.bin`, and reports each field's count in its status; the Python printed the same counts, and the handover compares them on the page before any pick is enqueued (the first cycle after an import plans nothing). On the Mac the same import runs by hand for the parity check and the memory figure.

### The parity check (AC-18)

`ml/policies/ring1/parity.py` and `server/planner.parity.mjs`: each loads the same state, takes in the same 600 answers from a fixture file in three batches, and after each batch writes `plan(st, 1000, now, LEVERS)` as JSON lines. `diff` of the two files is empty. Run on the Mac against a copy of the real state (not in CI: the state is 226 MB), and in CI against the small state the Python's `selfcheck()` builds, which is ported as `server/planner.test.mjs`.

### `ml/crawler/worker/`

- **`worker.mjs`** (about a hundred lines):
  - Settings from the environment: `QUEUE` (an https origin, or `unix:<path>` for the trial), `KEY_FILE`, `PROFILE_DIR`.
  - `puppeteer.launch(LAUNCH)` where `LAUNCH` is exported and frozen: `{ pipe: true, userDataDir: PROFILE_DIR, args: [] }` plus whatever the sandbox needs (decided by task 0.3, then written here). `pipe: true` means no debugging port exists.
  - `page.goto("https://bandcamp.com/")`; reloaded every six hours between jobs.
  - Loop: `ask("GET", "/crawl/next")` (in the trial `/api/next`). No answer, a non-200 or `{ waitMs }`: sleep (at most 5 s; 10 s when unreachable) and ask again. After 30 minutes unreachable: exit 1 (the start script brings it back).
  - The first ask after a start carries `?start=1`.
  - A job: `req = researchRequest(endpoint, params, job.now)`; `page.evaluate` runs one `fetch(req.path, { method, credentials: "same-origin", headers, body })` with an `AbortSignal.timeout(45_000)` and returns `{ status, ms, body, retryAfter }`; `answerOf` (exported from `src/host/research.ts`, the part of `researchFetch` that reads Retry-After and status 0) shapes it.
  - `body` that parses as JSON is stripped with `strip(endpoint, b)` from `server/guard.mjs` and re-serialised; anything else goes as it is (a challenge page must arrive whole for `classify`).
  - `ask("POST", "/crawl/result", { id, lease, status, ms, body })`, once. A failure to hand in is not retried: the lease ends and the job is asked again.
  - `ask` uses `node:https` with `Authorization: Bearer`, the origin fixed, no redirect followed; `node:http` with `socketPath` in the trial.
- **Built** with the repo's esbuild into one file: `pnpm build:worker` → `ml/crawler/worker/dist/worker.mjs` (`puppeteer` left external; the image has it). The TypeScript import of `src/host/research.ts` is why it is bundled. `firstCursor` moves from `src/host/fan.ts` to a leaf module, `src/host/cursor.ts`, which both import: through `./fan` the bundle would take in zod and the fan adapter's whole graph. A test asserts the bundle is under 20 KB.
- **`Containerfile`**: `FROM ghcr.io/puppeteer/puppeteer@sha256:<the digest pulled 2026-12-02>`, `COPY dist/worker.mjs`, `ENV PUPPETEER_CACHE_DIR=/home/pptruser/.cache/puppeteer`, `CMD ["node", "worker.mjs"]`.
- **`run.sh`** on Whatbox: `podman run -d --name bandpass-worker --replace --secret bandpass-worker-key --memory <cap> --cpus <cap> -v <profile>:/profile ...`. `crontab`: `@reboot` and every five minutes, `podman start bandpass-worker` (a no-op while it runs). The script never puts the key on a command line.
- **Tests** (`worker.test.mjs`, `node --test`, Chrome faked by an object with `evaluate`): one call a job; no call without a job; no call when the queue errors; the answer handed in once; a stripped stream field; `LAUNCH` deep-equals the frozen list; the source holds no `/api/` and no `bandcamp.com` but the one page address.
- **The shared fixture**: `src/host/__fixtures__/research-requests.json`, the nine names with params and the request each becomes at a fixed `now`. Asserted by `src/host/research.test.ts` and by `worker.test.mjs` through the bundle. **The drift test** (`server/queue.test.mjs`): `Object.keys(ENDPOINTS)` equals the fixture's names.

### `ml/crawler/server.mjs` on the Mac

- The marker of the handover is a file, `ml/data/HANDED_OVER`, holding the last id (not a row in `crawl.db`: nothing writes that file again). With it present the service opens `crawl.db` read-only, starts no queue and no uploader, and `/api/next` and `/api/result` answer 410 with "the queue is on the Bandpass server since the handover".
- `/api/state`, `/api/rate`, `/api/policy`, `/api/jobs` (GET and POST) and `/api/jobs/<id>` pass through to the server's `/crawl/*` with `call(serverCfg, ...)`, as `/api/nights` does.
- `upload.mjs`: `report` and `Agreement` are bounded at the id in `HANDED_OVER`. Today `report` compares the Mac's highest id with the server's and `Agreement` waits for the ledger to reach the server's figure, so both would be wrong for ever once the server passes that id; bounded, the report compares up to it and both say "frozen at <id>" (AC-30). The dashboard's HTML changes only where a field moved (`fetcher` becomes `worker`).
- `/api/answers`, `/api/snapshot`, `/api/policy/status`, `/api/agents`, `/api/run` are removed; the graph, nights, fonts, recs, scenes and development-log routes stay.

### `ml/crawler/handover.mjs` (the one command, AC-19)

Run on the Mac, each step printed, stopping at the first that fails:

1. Refuse if `HANDED_OVER` exists.
2. Read the rate state and keep it. Then `POST /api/rate {action:"pause"}` for 24 hours on the Mac's service; wait until no job is `running`.
3. `node ml/crawler/upload.mjs run`, then `report`: the Mac, the ledger and the server agree. Take `lastId`.
4. Print the Mac's waiting jobs as counts by requester and kind (AC-24). Print the rate state read in step 2, before this command's own pause, with `pausedUntil` and `lastCallAt` turned into lengths: a trouble pause still running is carried, the handover's own pause is not.
5. Record `shasum -a 256 crawl.db` after a WAL checkpoint by the service's own shutdown (the person stops the service; the command waits for the port to close) (AC-28).
6. Write `HANDED_OVER` with `lastId`.
7. Print the three Railway variables to set: `BANDPASS_CRAWL=on`, `BANDPASS_CRAWL_FROM=<lastId>`, `BANDPASS_CRAWL_RATE=<json>`. Setting them is the person's step (a production change).
8. After the person confirms: `GET /crawl/state` shows the queue on from that id.

The planner's state is exported and imported before step 2 as a rehearsal, and again between steps 3 and 7 for real (answers taken in since are caught up by `last_id`).

### The extension (AC-29)

Removed: `src/research/fetcher.ts` and its test, `ResearchRelay`, `PORT_RESEARCH` and `RESEARCH_SERVICE`'s use by it in `src/worker/research.ts` (the scenes relay stays), the switch on the development options page, `researchFetch` in `src/host/research.ts` (its Retry-After reading stays as `answerOf`). `pnpm build` then `scripts/measure-bundle.mjs`: the store build's files are compared by checksum with the build before the change.

## The trial (slice 0), concretely

- The Mac's research Chrome profile is closed. `ssh -N -R /home/examplefan/bp-trial.sock:127.0.0.1:8787 you@your-proxy-host` (a socket only this user can open; a TCP port on a shared host would be open to its other customers).
- The worker runs with `QUEUE=unix:/run/bp-trial.sock`, the socket mounted in. The Mac's service stores what it is handed exactly as from the extension.
- **Correction to feature AC-4:** the live queue asks almost only `collection_items` and `tralbum_details` (17,111 and 15,035 of the last 32,147 answers). Those two reach 500 answers each from real jobs; for each of the other seven, 20 jobs are added by hand (`requester: "trial"`) with ids taken from stored answers. The feature spec is amended to say so.
- The report (`ml/crawler/trial-report.mjs`, read-only on `crawl.db`): per endpoint, outcome shares before and during, median time, the largest raw text the worker saw (it logs sizes, not text), the container's peak memory and CPU from `podman stats`, the count of restarts.

## Failure modes

| What | What happens |
| --- | --- |
| Whatbox down, the worker dead, the key wrong | No ask; the page says "no worker since"; jobs wait; nothing is lost |
| The worker dies mid-call | The lease ends after a minute; the job is handed out again (third time fails it; the planner's `unask` asks again the next day) |
| The server restarts mid-lease | The job is `running` in the file; its lease ends; a result with the old lease still matches and is stored |
| A result arrives twice | The second finds the job `done`: counted for the rate, not stored |
| Bandcamp challenges | `classify` says `challenge`; 30-minute pause, interval doubled, ceiling set; the worker makes no further call because it is handed none |
| A dirty answer (a stream address left) | Refused, the crawl paused a day, the page names the job |
| The volume fills | No job is handed out below the free-space setting; `/recs` and the rest answer |
| The planner crashes or outgrows its cap | Restarted alone; the queue keeps what it holds; the page counts restarts |
| The planner's state is lost | Restored from yesterday's copy in the bucket; answers since are taken in again by id |
| The bucket is away | The daily copy is skipped and tried the next day |
| Two workers started by mistake | The second is told to wait whenever a job is out; they alternate; one rate, one call in flight |
| The worker's key leaks | Replace the key and raise `BANDPASS_WORKER_KEY_NO`; `answer_job` names what came in under the old number. The answers stay (flagged in the feature spec) |

## Edge cases

- **First page cursors.** `researchRequest` makes `older_than_token` from `now`; the job's `now` is the server's, so a slow clock on Whatbox hides nothing.
- **A paused rate carried over.** `pausedUntil` and `lastCallAt` are turned into remaining lengths by the handover and set against the server's clock when loaded.
- **Jobs referring to Mac job ids** (`parent`): the server's `jobs` table starts empty; ids start at 1; nothing reads a Mac job id after the handover.
- **Answers the upload stripped of private items** stay as they are; the same page fetched again after slice A holds them. The dataset build already tolerates the flag (the column is in `ITEM_KEEP`); whether the models should weigh a flagged item differently is the research's question, not this spec's.
- **The listed fans' deeper pages** compare the two newest first pages in `responses`; both exist on the server from the upload.
- **`max_age_s` for details** is ten years: reuse reads `responses` by key, which the index serves.
- **The Mac asleep during the trial:** the tunnel drops, the worker finds the queue unreachable, makes no call, and exits after 30 minutes.

## Cost

- Whatbox: nothing new.
- Railway: the planner's memory at $10 a GB-month, from task A.9's figure; the queue's CPU is one small transaction a second.
- R2: the planner's state is about 230 MB a copy. The daily copy is written under the weekday's name (`planner/state-<0..6>.bin`), so seven copies exist and nothing has to be deleted.

## Reuse and skips

| Piece | Rung | Where from |
| --- | --- | --- |
| Queue, rate, listed fans | already in this codebase | `ml/crawler/{queue,rate,listed}.mjs`, moved |
| Strip, guard, checksum | already in this codebase | `server/guard.mjs`, `server/wire.mjs` |
| Request mapping | already in this codebase | `src/host/research.ts` |
| Auth, wrong-key slowing, body limits, route table | already in this codebase | `server/main.mjs` |
| Operator's page | already in this codebase | `ml/dashboard/index.html`, fed by a pass-through |
| Passing through with the key | already in this codebase | `call()` in `ml/crawler/upload.mjs` |
| Planner child process | platform | `child_process.fork`, `v8.serialize` |
| Lease | platform | `crypto.randomBytes` |
| Driving Chrome | new dependency, in the container only | `puppeteer`, from the image; nothing added to `package.json` but the build script |
| Bundling the worker | an installed dependency | `esbuild` |
| Planner in Node | new code | a port of about 250 lines of rules |
| Worker | new code | about 100 lines |
| Handover command, state export and import, parity scripts | new code, run once | |

Left out on purpose:

- **No second process for the queue.** Taking in an answer is bounded by the size limit and the 50 ms test. `shortcut:` if a fan's route is ever seen waiting on an answer, the queue moves into the planner's child.
- **No rotation between workers.** One worker; a second is told to wait.
- **No skip list for disputed answers** (the person's call). `shortcut:` only `answer_job` is kept; build the reader when a key is known to have leaked.
- **No new dashboard.** The Mac's page stays the one page.
- **No `next` column on the server.** Bodies never leave it.
- **No `/api/snapshot` on the Mac.** `ml/dataset/build.py`'s message that tells the reader to POST it is changed with the route's removal.
- **No state in SQLite for the planner.** In memory as the Python has it. `shortcut:` if the measured RSS is over the cap, the big maps (`holders`, `supporters`, `members`) move to tables before anything else is tried.
- **No systemd unit on Whatbox** (there is no `systemctl` for the user): cron starts the container.

## Constitution check

| Principle | How it is met |
| --- | --- |
| DEV-1 | The table above: four new files of code, the rest moved or reused |
| DEV-3 | Node, SQLite, podman, cron, Puppeteer |
| QUAL-1, QUAL-3 | Every task in `tasks.md` names its failing test first |
| SEC-1 | Keys in Railway variables and a mounted secret; Bandcamp's text is capped, parsed with `JSON.parse`, never in a query string (all SQL is prepared), a shell or a page |
| SEC-2 | `auth: "worker"` opens two routes; the operator's key the rest; a test walks `ROUTES` and asserts each `/crawl/*` route's auth |
| DATA-1 | The Data and sync section |
| BP-3 (as amended 2026-12-02) | Stream addresses stripped on the worker, `unclean` refuses on the server; the worker is never logged in and holds no archive |
| BP-4 | One mapping, one fixture, the drift test, the no-literal test |
| BP-5 | No permission added; the worker's image is pinned by digest and is not the extension |
| BP-6 | The log rule and its test |

## Not verified

- Whether Chrome's sandbox works under rootless podman on Whatbox (the 2026-12-02 page load used `--no-sandbox`). Task 0.3.
- Whether `--memory` and `--cpus` are enforced there without a user systemd session. Task 0.4; the fallback is a check in the cron line that ends a container over the cap.
- The planner's memory in Node. Task A.9.
- The largest raw answer. Task 0.6.
- The server volume's free space today (the default of 5 GB free is a guess until read from Railway's own page).
- Whatbox's rules say customers may run their own software if it does not burden the server; nothing on their pages names containers or crawlers. Not asked of their support.

## What the tech-lead review changed, and what it did not

Changed: the queue no longer creates `responses` (it would have made the archive's table without `sha` on an empty volume); `add` joins the queue's transaction instead of opening one; the handover carries the rate as it was before its own pause; the planner marks picks only after the parent's answer, and rebuilds `taken` from its waiting jobs at a start, which is what lets it save every half hour; `hv` carries the policy's name; the state's field list; plain arrays for `members`; `enqueue` in one transaction and at most 1,000 a call; a quiet `/crawl/next`; the import run by the child from the bucket; `/crawl/job`; the upload's report and agreement bounded at the handover id; `?start=1`; `firstCursor` in a leaf module.

Not changed:
- **A `next` column on the server** (to save inflating a body on reuse): reuse inflates only when a fresh answer exists for the key, which the planner's picks rarely have. `shortcut:` add the column to a side table if `enqueue` is seen holding the server.
- **`mine` stays in the state**: the review read it as a local of the loop; `run.py` `ingest` and `new_own` keep it in the state as well.
- **Whether the production build may reach the server (023's P1)** is not this spec's: the worker's key opens two routes and no fan's.
