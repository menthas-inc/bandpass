# 006 The server, tasks

Ordered by slice; each slice ships alone. Every task starts with the test named, run red first (QUAL-3). Server and crawler tests run with `node --test`, extension tests with `pnpm test`, Android with the unit test task. Status: slice A's code built and committed 2026-11-17 (A1, A2, A4, A5, A6; code and security reviews folded in); A3's files written, its deploy and A7 wait for the Railway project. Slice B: the server side (B1, B2) and the extension side (B3 to B9) built 2026-11-18, with code, security and UX reviews folded in; the phone (B10 to B12) built 2026-11-18 with its reviews folded in, not yet installed on the phone; the live pass (B13) is open. Checked without a deployed server: the first 15,700 real answers uploaded to a server on scratch data with equal checksums on both sides (crawl.db read-only, a throwaway ledger), and `tests/sync-server.test.ts` runs the extension's sync code against the server's own code over HTTP. Slice C: the server's list routes and nightly runner, the crawler's listed-fans task and the extension's reads (C4 to C7) built 2026-11-18 with reviews folded in; the ML pipeline's move (C1 to C3), the measured night (C8) and the live pass (C9) are open. Slices D and E not started.

**Before any slice:** the person creates the Railway project (Pro), and says which Railway domain the service gets. Nothing below creates a paid resource without that.

## Slice A · The crawl mirrored (AC-1 to AC-7)

### Server

- [x] **A1 · The archive.** Test first, `server/archive.test.mjs`: a batch of three rows stores three and answers their count, `maxId` and batch checksum; the same batch again stores none and answers `known: 3`; a known id with another `sha` answers 409 and stores nothing; a row whose text does not hash to its `sha` refuses the whole batch; `requester` and `priority` are kept. Then `server/archive.mjs` over `node:sqlite`. *(AC-2, AC-4; SEC-1)*
  - *Built 2026-11-17:* `server/archive.mjs`, `server/wire.mjs`, 8 tests. Rows carry `requesters` (every requester, the fetching job's first), not one `requester`; one answer inflates to 64 MB at most and a batch to 256 MB.
- [x] **A2 · The upload route and its key.** Test first, `server/main.test.mjs`: `POST /crawl/responses` without the key is 401, with a fan-shaped token is 401, over 8 MB is 413; no response carries an `Access-Control-Allow-Origin` header; there is no route that deletes or updates an answer (a table-driven test over every registered route and method). Then `server/main.mjs`, `GET /crawl/status`. *(AC-5, AC-7; SEC-2, BP-6)*
  - *Built 2026-11-17:* `server/main.mjs`, 11 tests. Also `GET /health` for Railway; a malformed request target is a 400; a caller without the key is answered and hung up on with its body unread; an upload cut off mid-body is a logged 400. `archive.db` runs with `synchronous = full`.
- [ ] **A3 · The image and the service.** `ml/docker/Dockerfile` plus Node 22; a start command; the volume at `/data` (20 GB); `BANDPASS_UPLOAD_KEY` as a Railway variable; daily, weekly and monthly backup schedules switched on. Check: `GET /crawl/status` answers over HTTPS with the key and 401 without. Logs show route, status and ms only. *(AC-7; BP-6)*
  - *Waits for the person:* the Railway Pro project and its domain. Then: the Dockerfile (the ML image plus Node 22, start `node server/main.mjs`), a 20 GB volume at `/data`, `BANDPASS_UPLOAD_KEY` (32 characters or more) as a variable, the health check on `/health`, the three backup schedules.
  - *Written 2026-11-18:* `server/Dockerfile` (Node 22 alone until slice C adds the nightly's Python) and `.dockerignore`. Railway's config file is deprecated, so these are dashboard settings: Dockerfile path `server/Dockerfile`, watch paths `server/**`, health check path `/health`, restart on failure. The server's entry point was run locally on a scratch folder: health 200, status 200 with the key and 401 without.

### Mac crawler

- [x] **A4 · `forUpload`.** Tests first, `ml/crawler/upload.test.mjs`, on fixtures cut from the snapshot shapes (ids replaced, no names): a `tralbum_details` answer loses every `streaming_url` and nothing else; a `collection_items` answer loses its `is_private` and `hidden` items and keeps the rest in order; an `ok` answer trimmed twice equals itself trimmed once; a `client` answer is left byte for byte; a body still holding `stream_redirect` throws with the id and endpoint, never the body. *(AC-3; BP-3)*
  - *Built 2026-11-17:* `forUpload` and `prepare` in `ml/crawler/upload.mjs`. The strip runs on every JSON answer, error answers included; it also removes six viewer fields found by a census of the stored answers (`is_wishlisted`, `is_owned`, `is_following_band`, `is_following_discover_spec`, `is_following`, `is_subscribed`); the guard also stops on a signed address (`sig=`). Read-only dry run over 16,651 stored answers (all but the two largest endpoints, and one in forty of those): no guard trip.
- [x] **A5 · The uploader and its ledger.** Tests first, against a fake server: batches go in id order from the last acknowledged id; a batch is recorded in `upload.db` only when the server's checksum equals the one computed locally; a mismatch records nothing and stops; a 409 stops and sets the dashboard's line; a network error backs off from 30 s to 15 min and the queue's `next()` keeps answering meanwhile; a restart resumes from the ledger. `crawl.db` is opened read-only by the uploader (a test asserts a write through that handle fails). *(AC-2, AC-4, AC-6)*
  - *Built 2026-11-17:* `Uploader`, `openLedger`, `openReadOnly`, `readConfig`, `startUploader`. A failed read of `crawl.db` is retried like an unreachable server; a batch is 500 answers or 6 MB measured whole. Started by `ml/crawler/server.mjs` only when `~/.config/bandpass/upload.env` names an https server and a key.
- [x] **A6 · The report and the dashboard block.** Test first: `state()` carries `upload: { ackedId, waiting, lastAckAt, stopped }`. Then `node ml/crawler/upload.mjs report`: answers on the Mac, in the ledger, on the server (`/crawl/status`), and whether they agree. *(AC-6)*
  - *Built 2026-11-17:* `report()` and `node ml/crawler/upload.mjs report`; `upload` in the service's `state()` and one line under Dataset on the dashboard. The `state()` line itself has no unit test (`server.mjs` opens the real database when imported); the shape is tested on `Uploader.state()`.
- [ ] **A7 · The first upload.** Run it; paste the report into this file. Nothing is removed. *(AC-6)*
  - *Waits for A3.* Then: put `BANDPASS_SERVER` and `BANDPASS_UPLOAD_KEY` in `~/.config/bandpass/upload.env` (mode 600), restart the crawl service, watch the dashboard's line, run the report. Expect about a quarter of an hour of preparation and about 7 GB sent.

## Slice B · A token, and heard everywhere (AC-8 to AC-19)

### Server

- [x] **B1 · Fans and tokens.** Tests first, `server/auth.test.mjs`: `add-fan` prints a token once and stores only its `sha256`; a request with it resolves that fan id; a body naming another `fan_id` is ignored (the route never reads it); `replace-token` makes the old one 401; `delete-fan` removes the fan's heard rows, lists and token and leaves `archive.db` untouched; ten wrong tokens in a minute from one address answer 429 for ten minutes. Then `server/auth.mjs`, `server/admin.mjs`, `GET /me`. *(AC-8, AC-9, AC-10, AC-12; SEC-2)*
  - *Built 2026-11-18:* `server/state.mjs`, `server/admin.mjs` (`add-fan`, `replace-token`, `delete-fan`, `list`, `check`), `GET /me`; the two credentials open only their own routes. Ten wrong tokens a minute close an address to wrong tokens for ten minutes; a right token always passes, so a fan cannot be locked out by someone else's guessing; the count is keyed on the connection, never on a header a caller sends (security review, 2026-11-18). `delete-fan` removes the heard marks and the token; lists and scene scores join it in slice C.
- [x] **B2 · `POST /sync/heard`.** Tests first: pairs are stored once; the same pair again changes nothing and keeps the first time; `since` returns only rows above it, 5,000 a page with `more`; a key not matching `^[at]\d{1,16}$`, a non-integer time or the 5,001st row refuses the whole body; fan A never reads fan B's rows. *(AC-14, AC-15; SEC-2)*
  - *Built 2026-11-18:* `State.heardSync` and `POST /sync/heard`, 1 MB at most, sixty writes a minute per fan. The answer leaves out what the same call sent. A repeat may use up a sequence number; only the order matters. A fan's record holds 200,000 marks at most. Deferred from the security review: a sequence per fan (the one shared sequence lets a fan infer how much others write).

### Background (extension worker)

- [x] **B3 · The registry.** Test first, `src/storage/registry.test.ts`: `heard:` is in `MIGRATES`, `heard:seeded:` and `sync:` are never-synced, and the scan still fails for an unlisted key. Then `registry.ts`. Same commit as B4 and B5 (DEV-2). *(AC-15; BP-3 as amended, DEV-2)*
  - *Built 2026-11-18:* `heard:` migrates; `heard:seeded:` and `sync:` never sync (`src/storage/registry.ts`).
- [x] **B4 · `src/sync/client.ts`.** Tests first: with no token it makes no request (fetch spy at zero) for every exported call; with one, the request has `Authorization` and a body whose keys are exactly the named list (a property test over random heard records finds no other key, no URL, no cookie-like string); a 401 sets `error: "refused"` and the next call in the same worker life makes no request; `/me` answering another fan id sets `error: "other-account"` and nothing is pushed or pulled. *(AC-10, AC-11, AC-13, AC-14; BP-3, SEC-1)*
  - *Built 2026-11-18:* `src/sync/client.ts`: requests carry no cookie (`credentials: "omit"`), follow no redirect, and a body comes from `heardBody` alone. The token is `sync:token`, read by the worker; the standing is `sync:state`, which is all the options page reads. A refusal is remembered with the browser session's id, so it is quiet across worker restarts and tried once at the next browser start.
- [x] **B5 · `src/sync/heard.ts`.** Tests first, with two in-memory devices and a fake server: marks made on each while apart end as the union on both after one sync each; a second sync sends nothing new and changes nothing; a full record that pulls an older row and evicts it does not pull it again; times cross the wire in ms and land in seconds; a pulled write carries `from: "sync"`; a failed push leaves `pushedAt` where it was. One fixture, `tests/fixtures/heard-pairs.json`, is read here and by the Android test in B9. *(AC-15, AC-16, AC-17)*
  - *Built 2026-11-18:* `src/sync/heard.ts` and `addSynced` in the heard store. What is pulled is written only after every push of the same sync succeeded, so a failure part way cannot push an unsent mark out under the cap. A time from the server more than a day ahead fails the sync. The key-format fixture shared with the phone waits for B11.
- [x] **B6 · Triggers.** Tests first: worker start, a `heard:` change (after five seconds, coalesced) and a content-script hello older than a minute each run one sync; nothing runs on a timer; a sync in flight is not started twice. *(AC-17; BP-8)*
  - *Built 2026-11-18:* Worker start, five seconds after a mark made here, and a page's hello (which also carries the logged-in fan for AC-11) when the last sync is over a minute old. A page for another account that arrives during a sync is still told so, with no second sync; a connect or disconnect during a sync makes that sync save nothing.
- [x] **B7 · A mark from elsewhere moves nothing.** Tests first, one per wiring (`collection`, `discover`, `band`): with Unheard only on and a card drawn, a `from: "sync"` change lights that card's chip and the card count is unchanged; a local play still re-applies as today. Then `fromSync` through `onHeardChanged` and `watchHeard`, and the chip-only refresh. The feed's wiring: the chip lights, the list is not re-ranked. *(AC-18; BP-1)*
  - *Built 2026-11-18:* Smaller than planned: only the collection row re-filters on a heard change (`src/collection/wiring.ts`); discover, a band's grid, the wishlist and the feed only redraw chips, which is already what AC-18 asks. `watchHeard` passes `fromSync`, and the collection row skips its re-filter for it.

### Options page

- [x] **B8 · The Sync section.** Tests first, `src/options/App.test.tsx`: absent when `import.meta.env.DEV` is false; the field is labelled "Paste your token", posts one `sync connect` message and is replaced by the status line on success; each of AC-19's lines renders from its state; Disconnect this device clears `sync:token` and leaves `heard:<fanId>` untouched; the token never appears in the DOM after the paste. Then the section, the `sync` message schema in `src/messages.ts`, and one `design/decisions.md` entry with **Design system impact** (none if 019's field is reused as is). *(AC-9, AC-19; BP-9)*
  - *Built 2026-11-18:* `src/options/Sync.tsx`, `SyncToWorker` in `src/messages.ts`, `src/sync/wire.ts` (only this extension's own pages may hand over or drop the token), and the `design/decisions.md` entry. The local data export (`buildExport`) leaves out every `sync:` key. The field returns when a token was replaced or is for another account.
- [x] **B9 · The manifest.** Test first: the development manifest has the server's origin in `host_permissions` and in `connect-src`; `pnpm build` leaves `manifest.expected.json` matching. *(BP-5)*
  - *Built 2026-11-18:* The origin is not in the repo: `WXT_BANDPASS_SERVER` in `.env.local` (now git-ignored), read by `wxt.config.ts` for the development manifest's `host_permissions` and `connect-src` and by the worker. Unset, the build has no sync at all. `pnpm build` leaves `manifest.expected.json` matching. The development manifest itself was not built and inspected here (a build would write into the folder the running dev server owns); `syncOrigin` is unit-tested.

### Android

- [x] **B10 · First heard wins.** Test first: marking a key heard twice keeps the first time. Then `@Insert(onConflict = IGNORE)` for `heard`, after checking nothing reads `at` as "last played". *(AC-15)*
  - *Built 2026-11-18:* `PlayDao.heard` is insert-or-ignore (nothing in the app read the time as "last played"), and `heardSince` reads what was marked after a push.
- [x] **B11 · `SyncClient` and `HeardSync`.** Tests first: the shared fixture's pairs round-trip; no token, no request; a 401 goes quiet until the next app start; union after two devices sync. Token at rest under an Android Keystore AES-GCM key (a test that the stored preference is not the token). Run from the end of `FeedRefreshWorker` and on the app coming to the front, at most once a minute. *(AC-9, AC-13, AC-15, AC-17)*
  - *Built 2026-11-18:* `sync/Sync.kt` (`Wire`, `HttpServer`, `HeardSync`) and `sync/TokenBox.kt`; the token and the standing in `data/Settings.kt`. The server's address is `bandpass.server=https://…` in `android/local.properties`; without it the app sends nothing. Runs after the refresh job and when the app opens, at most once a minute. One fixture of marks, `tests/fixtures/heard-pairs.json`, is read by the server's, the extension's and the phone's tests. A token the Keystore can no longer open asks for a new one. Not run on a phone: the Keystore sealing has no JVM test, and the first paste on the device is its check.
- [x] **B12 · The admin screen's Sync section.** Test first in `ScreensTest`: a `Section("Sync")` above Data with the field, the status line and Disconnect this device, each 48 dp; the same strings as the extension. *(AC-19)*
  - *Built 2026-11-18:* A Sync section above Data with the extension's words; the token field is masked, cleared on Connect, and the activity is closed to autofill services (a masked field is still offered to one).

### Usability

- [ ] **B13 · Live pass:** S1 to S4 of `docs/usability/006-server.md`. *(QUAL-4)*
  - *2026-11-18:* the dev build was rebuilt against a local test server and its manifest carries the address in both lines. The paste itself is the person's: the tools here can open the options page but cannot read or press an extension page.

## Slice C · The lists on the server (AC-20 to AC-26)

- [x] **C0 · Spike: `caches` in the worker.** A throwaway check in the development build that `caches.open` stores and returns an authorised GET's response across a worker restart. If not, the cache is one IndexedDB store; write the answer here. *(AC-24; BP-8)*
  - *2026-11-18:* Not spiked: an extension page cannot be driven from here, so the kept copy went to the fallback the task named, one IndexedDB database (`bandpass-server`), which the worker already uses elsewhere and the tests can run.

### ML

- [ ] **C1 · `build.py` off the Mac.** Tests first in `ml/dataset/test_dataset.py`: built from a database with `requester` and `priority` on `responses` and no `jobs` table, with `--person`, the tables equal the ones built today from the same answers; the holdout files are read from `DATA/holdout`; a fan with a fresh first page and older deeper pages has each item once. *(AC-20, AC-21)*
- [ ] **C2 · `predict --fan` and `scenes.py person --fan`.** Test first, in `recs.py --self-check`: a graph fan's features through `predict --fan` at time T equal that fan's training-case features at T. If they cannot, drop the fan's own rows at predict time and record the choice in `impl-spec.md`. The person's own list is unchanged from today's (same ids, same order, on one release). *(AC-20)*
- [ ] **C3 · `nightly.sh` without Docker.** Paths from `DATA`; no `bin/py`, `caffeinate` or snapshot call; a loop over the fans named on stdin; one list and one scores file per fan, each written to a temporary name and renamed, so a failed night leaves yesterday's. *(AC-20, AC-25)*

### Server

- [x] **C4 · The clock and the runner.** Tests first, `server/nightly.test.mjs` with a fake clock and a fake spawn: one run a day at the set hour; never two children at once; a non-zero exit is recorded and yesterday's files stay; at start, a run with no outcome becomes `crashed` and that job does not run again that day; Sunday trains. *(AC-20, AC-25)*
  - *2026-11-18:* Built. `server/nightly.mjs`: once a day at its UTC hour, one child at a time, a run with no outcome closed as `crashed` at start, a job past six hours killed and recorded as `timeout`. The job is given the data folder and a path, not the server's keys, and its output goes to `<data>/logs/nightly.log`, not the platform's log. "Sunday trains" is the job script's own rule (C3), not the runner's. Off until `BANDPASS_NIGHTLY` names the command.
- [x] **C5 · `GET /recs`, `GET /scenes`, `GET /crawl/fans`.** Tests first: a fan gets only their own file; no file answers 404 with `{ error: "no list yet" }`; `If-None-Match` answers 304; `/crawl/fans` needs the upload key. *(AC-22, AC-23; SEC-2)*
  - *2026-11-18:* Built. `GET /recs`, `GET /scenes` (the fan's own file, ETag and 304, thirty reads a minute, a link not followed), `GET /crawl/fans`, and the nightly's runs in `/crawl/status`. `delete-fan` removes the two files.

### Mac crawler

- [x] **C6 · The listed-fans task.** Tests first: once a day it asks `/crawl/fans` and enqueues the first page of `collection_items` and `wishlist_items` per fan with `max_age_s` 86,400 and requester `listed`; a continuation is enqueued only when the new first page's oldest item is missing from the previous first page; an empty list enqueues nothing; with the server down it enqueues nothing and tries again the next day. *(AC-21)*
  - *2026-11-18:* Built. `ml/crawler/listed.mjs`, started by the crawl service when a server is set (so not until that service is next restarted). A read of a list still queued is never queued again, so a restart mid-read fetches nothing twice; at most 25 fans are taken from the server's list. `node ml/crawler/upload.mjs run` uploads on its own, without the service.

### Background

- [x] **C7 · Local and Your scenes from the server.** Tests first: connected, both read the server through `src/sync/client.ts` and never `127.0.0.1`; disconnected, they read the laptop's address as today; an answer failing `LocalRecsSchema` or `validScenes` is dropped with a diagnostic holding ids and counts only; with the server down the kept answer is served with its `built_at`; older than three days, and kept-because-down, give AC-24's two lines; a 404 gives "No list yet." *(AC-22, AC-23, AC-24; BP-6, BP-7)*
  - *2026-11-18:* Built. `src/sync/lists.ts`; Local reads through `fetchLocal(fanId)` and Your scenes through the relay's `source`. A connected fan reads the server and never the laptop; anyone else reads the laptop as before. The rail's build line reads "Last built 12 Nov" for a list over three days old, with ", the server did not answer" for a kept copy; "No list yet." when there is none. Disconnect and Forget remove the kept copies.

### Operating

- [ ] **C8 · One measured night.** Run a full night and a training on the server; write peak memory, run time and the projected bill over the Cost table in `impl-spec.md`; set the project's spending limit. *(AC-26)*
- [ ] **C9 · Live pass:** S5 of `docs/usability/006-server.md`. *(QUAL-4)*

## Slice D · Playlists, Not for me, listens (AC-27 to AC-31)

- [ ] **D1 · Server: `/sync/negatives`.** Tests first: adds from two devices are both kept; a remove then a later add of the same id leaves it present; a Clear removes what came before it and not what comes after. *(AC-29)*
- [ ] **D2 · Extension: Not for me.** Tests first: the difference between the record and its shadow is what is sent; an emptied record over a non-empty shadow sends Clear; `recommend:negatives:` is in `MIGRATES` ahead of the `recommend:` rule and the registry test passes. *(AC-29)*
- [ ] **D3 · Server: `/sync/playlists`.** Tests first, each a named case of AC-27: tracks added on two devices are all kept; a removed track stays removed when the other device never touched it, and returns when it was added again later; a deleted playlist stays deleted against an older rename; the last received name and positions win; a body over the limits is refused whole. *(AC-27; SEC-2)*
- [ ] **D4 · Android: Room v5 and the marks.** Tests first: the 4 to 5 migration keeps every playlist and track; `delete` and the remove in `toggle` write marks and every existing query still hides them (the present playlist tests stay green); then `PlaylistSync` with the same named cases as D3 against a fake server. *(AC-27)*
- [ ] **D5 · The extension leaves playlists alone.** Test first: no code path in `src/` requests `/sync/playlists`. *(AC-28)*
- [ ] **D6 · Listens, sent only.** Tests first: the extension sends rows above its watermark with exactly `key, at, seconds, outcome, origin` and never fetches; the server keeps `(fan, key, at)` once; a row with a time more than a day ahead is refused. Android: a `listen` table written where the heard mark is written, and its push. *(AC-30, AC-31; BP-6)*
- [ ] **D7 · No names in logs.** Test first: a request carrying a playlist name produces a server log line without it. *(AC-31; BP-6)*

## Slice E · The Mac lets go (AC-32 to AC-35)

Designed when C is running; the tasks below are the known shape, and E0 decides the rest.

- [ ] **E0 · Design check, with the person.** List every reader of `responses.body` on the Mac that is still in use (`queue.mjs:129`, the job detail in `server.mjs`, `compact.mjs`, `policies/ring1/run.py`, `graph/extract.py`) and say for each: moved to the server, reads the downloaded release, or reads a kept column. Update `impl-spec.md`. **Ask the person before any write to `crawl.db`.** *(AC-32)*
- [ ] **E1 · The restore drill.** Restore the newest backup; `admin.mjs check` over the whole id range equals the Mac's ledger; write the date and the two numbers here. Repeat quarterly. *(AC-32, AC-35)*
- [ ] **E2 · The cursor is kept.** Tests first in `queue.test.mjs`: a fresh answer with no body and a stored cursor continues a paged read; with neither, the job is asked again, never marked done. *(AC-33)*
- [ ] **E3 · `GET /dataset/latest` and the download command.** *(AC-35)*
- [ ] **E4 · The removal command.** Tests first, on a copy: it prints what it will remove and keep and does nothing without `--yes`; it removes only bodies acknowledged more than 30 days ago with a matching checksum; everything else is byte for byte the same; it never runs from a timer until a marker of the first hand run exists. **Run by the person, by hand.** *(AC-33, AC-34)*
