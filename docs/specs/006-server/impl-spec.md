# 006 The server, impl spec

Status: written 2026-11-17 after the gate passed; tech-lead review folded in the same day (what it changed is at the end). The what is in `feature-spec.md`. This closes open item 2 in `docs/tech/decisions.md` (server stack and auth). Nothing is built.

## Shape

One Railway service, one volume, one image.

- **Why one service.** A Railway service has one volume and a volume belongs to one service (checked in Railway's docs, 2026-11-17). The nightly jobs read the archive, so they run in the service that holds it. A separate cron service or a Postgres service would each need the data copied to them.
- **The process** is `node server/main.mjs`: `node:http` and `node:sqlite`, the way `ml/crawler/server.mjs` is written. No framework, no ORM.
- **The image** is `server/Dockerfile`: Python 3.12 with Node 22 copied in, and seven pinned packages (numpy, pandas, pyarrow, scipy, lightgbm, igraph, leidenalg; no torch). The build context is `server/` and four `ml/` folders (`lib`, `dataset`, `local`, `research/lead/scenes`) plus the nightly script, never `ml/data` (`.dockerignore`, `.railwayignore`). The nightly jobs are the same Python files the Mac runs, spawned by the process as children, one at a time. Railway's config file is deprecated (it stops working for new services), so the Dockerfile path, the watch paths (`server/**`) and the health check (`/health`) are dashboard settings.
- **The volume**, 20 GB at `/data` (about 10 GB used; a manual backup must fit in half the volume; grown when needed):
  - `archive.db`: the crawl's answers;
  - `state.db`: fans, tokens, heard, playlists, Not for me, listens, job runs;
  - `dataset/`, `recs/<fanId>.json`, `scenes/<fanId>.json`: what the nightly writes;
  - `holdout/`: the two design files `dataset/build.py` reads (`ml/data/holdout/*.csv`, not in git), copied there once by the operator.
- **Backups** are Railway's schedules on that volume: daily (kept 6 days), weekly (27 days), monthly (89 days). A restore mounts a new volume from the backup in place of the old one, which stays in the project unmounted. Wiping a volume deletes its backups.
- **Operator commands** run inside the container through `railway ssh`: `node server/admin.mjs add-fan <username> <fanId>`, `replace-token <fanId>`, `delete-fan <fanId>`, `list`, and `check [from to]`, which prints the archive's count and checksum over an id range for the restore drill. There is no admin route.

## Surfaces and tracks

| Track | Slice | What is built |
| --- | --- | --- |
| **Server** | A | `server/main.mjs`, `server/archive.mjs`; the Dockerfile; the Railway project, volume and backup schedules |
| **Mac crawler** | A | `ml/crawler/upload.mjs` (strip, batch, checksum, ledger), a status block on the dashboard |
| **Server** | B | `server/auth.mjs`, `server/state.mjs`, `server/admin.mjs` |
| **Background** (extension worker) | B | `src/sync/client.ts`, `src/sync/heard.ts`; the registry change |
| **Options page** | B | the Sync section in `src/options/App.tsx`, development build only |
| **Android** | B | `sync/SyncClient.kt`, `sync/HeardSync.kt`, a Sync section on the admin screen |
| **Server** | C | `server/nightly.mjs` (the clock and the job runner), `ml/service/nightly.sh` made host-neutral |
| **Mac crawler** | C | the daily listed-fans task |
| **Background** | C | Local and Your scenes read through `src/sync/client.ts` |
| **Server, Background, Android** | D | playlists, Not for me, listens |
| **Mac crawler** | E | body removal, the planner's and graph build's new inputs |

No host-page track: nothing new is drawn on bandcamp.com. No popup track.

## Host page dependencies

| Field | |
| --- | --- |
| Pages | None new. The extension's sync runs in the worker; it is woken by a bandcamp.com page load it already receives. |
| Selectors | None. |
| Endpoints | No new one. Slice C asks, through the existing research fetcher (`src/host/research.ts`, logged-out profile), for `collection_items` and `wishlist_items` with `fan_id` for each listed fan: the newest page (count 100) once a day, `max_age_s` 86,400, requester `listed`. A continuation is asked only when the oldest item on the new first page is missing from the previous first page for that key. Triggered by the Mac service's daily task, never by a person's press. |
| Page data | The logged-in fan id, as every per-fan store already reads it. |
| Rate | Two calls per listed fan per day in the usual case; a full re-read is ⌈items/100⌉ per list, on the crawl's shared queue under its own rate rules (`ml/README.md`). With five listed fans: 10 calls a day against a queue that makes one a second. Off switch: an empty list on the server. |
| When it breaks | A shape change in `collection_items` is caught where it is today, by the crawl's `trim` and the dataset build's checks. The person sees an older "Last built" date on their list (AC-24). A private, empty or unread collection reads "No list yet." (AC-22); the private envelope is still unobserved (`research/fan/FAN_REFERENCE.md`). |

## Data and sync

### Server schema

`archive.db`

```sql
create table responses(id integer primary key, endpoint text not null, key text not null, params text not null,
  fetched_at integer not null, status integer not null, ms integer not null, outcome text not null,
  requesters text not null, priority integer, -- every requester that asked for it, the fetching job's first (a JSON list), and that job's priority
  body blob not null, sha text not null);    -- body deflated; sha is of the stripped text, not of these bytes
create index responses_key on responses(key, fetched_at);
create index responses_endpoint on responses(endpoint, fetched_at);
```

`state.db`

```sql
create table fan(fan_id integer primary key, username text not null, token_sha text not null unique, created_at integer not null);
create table heard(seq integer primary key autoincrement, fan_id integer not null, key text not null, at integer not null, unique(fan_id, key));
create table job_run(name text not null, started_at integer not null, ms integer, outcome text, primary key(name, started_at));
-- at process start every row with a null outcome becomes 'crashed', and that job is not run again that day
-- slice D
create table negative(seq integer primary key autoincrement, fan_id integer not null, kind text not null, id text not null, removed integer not null default 0, unique(fan_id, kind, id));
create table listen(fan_id integer not null, key text not null, at integer not null, seconds integer not null, outcome text not null, origin text, primary key(fan_id, key, at)) without rowid;
create table playlist_row(seq integer primary key autoincrement, fan_id integer not null, playlist_id text not null, track_id integer not null, body text not null, gone integer not null default 0, unique(fan_id, playlist_id, track_id));
```

`seq` is the server's receive order. Every merge rule that says "later" means a higher `seq`; no device clock decides anything.

### The crawl upload (slice A)

- `ml/crawler/upload.mjs` reads `responses` in id order from the last acknowledged id, 500 rows or 8 MB a batch, each with its `requesters` and `priority`: the dataset build reads the fetching job's requester and priority for provenance, and looks for any job of a given requester for the person and the R0 stratum (`ml/dataset/build.py:215,243-247`), so the list carries every requester whose job points at the answer, the fetching job's first. A job that reuses an answer after it was uploaded is not added; the two lookups the build makes are of early rounds. The `jobs` table itself stays on the Mac.
- **Strip, per row** (`forUpload(endpoint, outcome, text)`): for an `ok` answer only, `trim` again (stable on a trimmed answer, and it covers rows stored before 2026-10-19; on an error answer it would turn the body into an empty list, `queue.mjs:67-70`, so those are left as they are); in any answer, at any depth, delete `streaming_url`, a key named for an encoding (`mp3-128`), a value that is a stream address, and the six fields that describe the viewer (`is_wishlisted`, `is_owned`, `is_following_band`, `is_following_discover_spec` in `discover`; `is_following`, `is_subscribed` in the follow lists; from a census of `is_*` keys over the stored answers, 2026-11-17); in `collection_items` and `wishlist_items`, drop items with `is_private` or `hidden` set and their track lists. This applies to every answer that is JSON, an error answer included; only `trim` is for `ok` answers alone. Then a guard over the result: `/stream_redirect|mp3-128|bcbits\.com\/stream|[?&]sig=/` stops the upload at that id. The removal is narrow and the guard broad on purpose: a biography that mentions a stream address is not deleted, it stops the upload for a person to look.
- **Dry run, 2026-11-17**, read-only over every `tralbum_details` and `discover` answer and one in forty of the rest (13,079 answers): no guard trip; all 2,479 release answers and all 69 discover answers changed; 46 of 9,657 collection pages lost an item. Run again after the reviews' changes over 16,651 answers (every endpoint but the two largest whole): no guard trip. Thirty seconds, so the whole archive is about a quarter of an hour of preparation and about 7 GB on the wire.
- **It is a removal list, not a keep list**, against the security review's suggestion: a keep list on an archive that the Mac will later let go of loses every field nobody thought to name, for good. `trim` already is the keep list for fan pages and buyer lists.
- **Checksum.** `sha256` of the stripped UTF-8 text per row; deflate is only how it travels and rests, because its output can differ between zlib versions. The batch checksum is `sha256` of the lines `id:sha`. The server inflates, recomputes both, and answers `{stored, known, maxId, sha}`.
- **Idempotent.** `insert or ignore` on `id`. A known id with a different `sha` answers 409 and the Mac stops uploading and says so on the dashboard: the Mac's ids are the archive's ids, and a mismatch means two different crawl databases.
- **Durable before it counts.** The server's `archive.db` runs with `synchronous = full`: a batch it acknowledged is on disk. The Mac records an answer only on a checksum match, so no answer of the server's alone moves the ledger.
- **Batches** are 500 answers or 6 MB of base64, whichever comes first, under the server's 8 MB body limit; preparation yields to the crawl service's event loop every 25 answers. **Cadence:** batch after batch only while a full batch waits (catching up); otherwise one request every five minutes with whatever the crawl added, about 280 answers at the crawl's usual pace, never a request an answer (the live pass, 2026-11-18: the loop as first written sent each answer as it landed).
- **The ledger** is its own file, `~/bandpass-research-data/upload.db` (`uploaded(id integer primary key, sha text not null, acked_at integer not null)`). Slice A writes nothing new into `crawl.db`.
- **Unreachable server, or a failed read of `crawl.db`:** the upload loop backs off from 30 s to 15 min and the crawl carries on. Only what a person has to look at stops it: a guard trip, a checksum or count that does not match, a 409, a refused key.
- **The server's own guards:** a caller without the key is answered and hung up on with its body unread; a body is 8 MB at most, an answer inflates to 64 MB at most and a batch to 256 MB.

### The heard record (slice B)

- **Local shape, extension:** unchanged, `heard:<fanId>` = `{ writtenAt, keys: { [key]: seconds } }`, plus an optional `from: "sync"` on a write that came from the server. **Android:** unchanged, `heard(key, at ms)`.
- **Wire shape:** `[key, atMs]` pairs, key `^[at]\d{1,16}$`. The extension converts its seconds at the client boundary. One fixture of pairs is read by both clients' tests, so a key format drift between them fails a test.
- **Push:** every local key stamped later than the start of the device's last successful push, less one second. Every writer stamps a mark with the second it is written in (checked at each `markHeard` call site), so this is "what I marked since I last pushed" on that device's own clock; the second covers the rounding, and re-sending is harmless: the server does `insert or ignore`. No pending list. `shortcut:` a clock set backwards between two pushes can leave a mark unsent until the item is marked again.
- **Pull:** rows with `seq` above the device's stored `heardSeq`, 5,000 a page, less what the same call sent. They are written through the heard store's `addSynced`, with their first-heard time, and only once every push of that sync has succeeded: a pull can push old marks out under the cap, and written earlier it could push out one not yet sent. A mark's time may be at most a day ahead, on the server and again on the device.
- **Conflict:** none. The record only grows; the result is the union.
- **Caps:** the device keeps its newest `seenCap` as today. The server keeps everything. A row pulled into a full record and evicted is not pulled again, because the cursor moved.
- **AC-18:** only the collection row re-filters on a heard change (`collection/wiring.ts`, Unheard only); discover, a band's grid, the wishlist and the feed redraw chips and filter nothing by the heard record. `onHeardChanged` and `watchHeard` pass `fromSync`, and the collection row skips its re-filter for it; the fan page's own cards light the chip.
- **The feed's Unheard only.** The feed's filter reads the `seen:` record, which the sync does not carry. The rail controller therefore also reads the heard record once at page load and hides those keys with the seen ones (`src/rail/controller.ts`, `heardAtLoad`), so a release played on the phone is out of Unheard only on the laptop from the next page load, and a mark arriving mid-page moves nothing (AC-18). Found in the live pass, 2026-11-19; the fan pages and the recommendations already read the heard record.
- **First heard, on both clients.** The extension keeps the first time (`heardStore.ts:50`); the phone's `@Upsert` kept the latest. The phone's write is insert-or-ignore since slice B, so the wire field means one thing.
- **The phone** (`android/.../sync/Sync.kt`) is the same sync in Kotlin: marks stamped after the last push's start less a second, pulls written once every push succeeded, a refused token quiet until the app next starts, at most one sync a minute. Its token is sealed with an AES-GCM key in the Android Keystore; a token that can no longer be opened (a restore, cleared credentials) reads as refused, so the field comes back.
- **When:** at worker start, five seconds after a `heard:` storage change, and on a content script's hello when the last sync is older than a minute. No `alarms` permission. On the phone: at the end of `FeedRefreshWorker` (every 15 minutes with the background switch on), each time the app comes to the front (`ON_START`, not only its first drawing: the live pass found a playlist made on the phone waiting for the next cold start), and from the playback service when a track is marked heard or a play is logged, so a track heard with the screen off is hidden on the other device within the minute. At most one sync a minute.
- **Sync state, extension:** `sync:token` (read by the worker alone) and `sync:state` = `{ fanId, heardSeq, pushedAt, syncedAt, error, refusedIn }` for the token's fan. The status line is derived from that record and a count of local keys newer than `pushedAt`. Both join `NEVER_SYNC` as operational keys, and the local data export leaves them out.
- **The token at rest** is in `chrome.storage.local`, which this extension's content scripts can read as well as the worker (page scripts on bandcamp.com cannot). `chrome.storage.session` would keep it from the content scripts at the price of a paste after every browser restart, against AC-9's one paste. Accepted for the development build; decided again before any store build syncs.
- **Unreachable server:** marks are written locally as today; the status line counts what waits (BP-7).

### The registry change (slice B, one commit with the code)

`heard:` leaves `NEVER_SYNC` for `MIGRATES`; `heard:seeded:` (a per-device flag) is listed in `NEVER_SYNC` ahead of that prefix. `sync:` joins `NEVER_SYNC`. In slice D, `recommend:negatives:` is listed in `MIGRATES` ahead of the `recommend:` prefix rule, and the listen log's upload is named in the comment on `idb:bandpass-graph` (the store stays never-sync; only its listen rows are sent). `MIGRATES` keeps `settings`, `shortcuts`, `volume` and `selection:` as the list of what may sync, though this spec syncs none of them.

### The lists (slice C)

- `recs/<fanId>.json` is `ml/local/recs.py predict`'s output as today (it already carries `built_at`); `scenes/<fanId>.json` is `scores.json` plus `built_at`.
- **One release, one person.** A release has exactly one `is_person` fan: `build.py` asserts it and leaves that fan out of the co-purchase pairs and the fan population. That stays; the person is `--person`, the first fan listed on the server (`admin.mjs fans`), in place of the lookup through `jobs`. `build.py` reads `archive.db` directly, up to its last id at the start (answers are only ever added), and takes each answer's requester and priority from the answer's own row (`provenance`).
- **No designs on the server.** The research's seven sampling-design files, five of them outputs that are not in git, stay on the Mac; `--no-designs` writes an empty designs table and skips the one check that needs the uniform holdout. A release downloaded from the server is for serving, not for the research bench.
- **Other listed fans** are ordinary graph fans. `predict --fans` and `scenes.py person --fans` score each through the same call the person's list uses and training cases use, from the fan's own purchases in the release; one `<fan>.json` each. EASE and the graph are built once a night and shared.
- **No Docker on the server.** `ml/service/nightly-server.sh` is the server's night; the Mac's `nightly.sh` (snapshots, `bin/py`, `caffeinate`, the dashboard's graph layer) is unchanged. The scripts take their data folder from `BANDPASS_DATA`.
- **Client cache.** The worker keeps the last answer of each in one IndexedDB database, `bandpass-server` (never-sync), and revalidates with `If-None-Match`. Not `chrome.storage`: the scene scores are megabytes, and a storage write is handed to every listener in every tab. Not the Cache API: it could not be tried in the extension's worker from here, and IndexedDB is already used there. A copy is read only when a page asks, survives a worker restart (BP-8), and is served when the server does not answer (BP-7). Disconnect and Forget remove it.
- **What the person reads** (`listNote`): the rail's build line says "Built on the server, 19 Nov" for the server's list while it is fresh (added after the first live night, 2026-11-19: "Built just now" was the time of the fetch and named no source), "Last built 12 Nov" for a list over three days old and "Last built 12 Nov, the server did not answer" for a kept copy; a fan with no list reads "No list yet." The browser model's "Early" note is not drawn under Local. The date comes from the list's own `built_at`; no words of the server's reach the page.
- **No scores yet** travels to the page as `none` on the scenes answer (`ScenesRelay`, `loadScenes`), so the band page's row and the collection heading say "No scenes yet. The server builds them overnight." and keep "did not load: the service did not answer" for a server that did not answer. Either line shows only while Your scenes is the chosen order.
- **Validation** is the existing `LocalRecsSchema` and `validScenes`, unchanged.

### Slice D

- **Not for me** is a set, not a log. A device sends what it added and removed since the set it last saw (`sync:negatives`, the shadow) and reads the whole set back, or just the version when nothing changed. Entries from every device are kept; a removal reaches the others; a Clear is the removal of everything a device last saw, so what another device hid meanwhile stays. What the person hides or un-hides while a request is out stays local and goes up next time.
  - **One cap on both sides.** The device keeps 10,000 items and 10,000 fans, the server 20,000 entries a fan. A smaller cap on the device would drop entries the server holds, and a dropped entry reads as a removal for every device.
  - **Unreadable is not empty.** A local record that is there and cannot be read is left alone, on the device and on the server; read as empty it would be a Clear.
  - The hidden fans are other people's Bandcamp ids, in the person's own list. They are on the server as that list and nothing else (BP-3 as amended: the person's own lists by id).
  - On the phone since spec 021 (2026-11-19): `data/Negatives.kt` and the `hidden` part of the phone's sync; `docs/specs/021-phone-for-you/impl-spec.md`, The set, as two flags.
- **Playlists.** Playlists and their tracks are rows of one table (`playlist_row`, `track_id` 0 for the playlist's own row), so one sequence and one cursor order both. A changed row replaces the old one and takes a new sequence number; the last version received wins, name and position included. A deleted playlist is sticky, and a track sent for it afterwards is not taken. An answer leaves out what the same call sent. A body takes 500 playlists and 2,000 tracks. An answer leaves out only what the call sent *and the server took*: a row sent for a deleted playlist is not taken, so the delete goes back to its sender in the same answer.
  - **The phone** (`data/Playlists.kt`, `sync/Sync.kt`): Room 5 with `deleted` on `playlist` and `removed` plus `changedAt` on `playlist_track`; `delete` and every removal write those marks and no query the app draws from reads a marked row; a deleted playlist's own track rows go, since nothing is taken for it. The sync runs after the heard record with its own cursor and push time (`listSeq`, `listPushedAt`), so a failure in one costs the other nothing. It pushes the rows stamped since its last push, at most 500 playlists and 2,000 tracks a call, reads the answer to its end, then merges: a delete always lands; any other row is left when the phone sent that row in this sync or changed it since the sync began (it goes up next time and is then the last received); a row written from the server keeps the stamp it had, so what was pulled is never sent back. A row the server would refuse (a type that is not `a` or `t`, say) is left out of the body rather than failing every sync; words are cut to the server's 200 characters on the way out. What comes back is untrusted like any answer: one over 8 MB is not read, names and words lose their control characters before they are kept, and a pull of more than 50,000 rows is given up on with nothing written (`shortcut:` they are held in memory until the merge). `Playlists.import()` (which merges by name) is not used by sync, and never reuses a deleted playlist's id.
- **Listens.** Sent, never fetched; the server's key is `(fan_id, key, at)`. The extension sends every play of the last day whenever there is one newer than the last it sent: a play is written when it ends, so it can be older than the newest sent, and the server keeps a play once. A play's list travels as a short lowercase code (`feed`, `albums@014`) checked by one pattern on both sides, or not at all; a play dated ahead of now is left out. The phone keeps a `listen` table (Room 5): one row when a track that crossed the heard mark ends or is passed over, with the seconds it sounded; it knows no list a play came from, so that field is null. Pushed after the playlists, the same last-day rule. Ninety days of it are kept on the phone. `shortcut:` a play still going when the playback service is destroyed is not logged.
- **Ceilings** count what is kept: a removed entry or track makes room again. `shortcut:` the removed rows stay, one per id ever seen.

### Never sent

Cookies, crumbs, stream URLs, page HTML. The walked feed, buyer lists, other fans' collections, the graph, the follow and band stores, the player record, the seen record, impressions and Build logs, the cart. Titles and names outside a playlist's own body.

## Permissions

Development manifest only, both lines in `wxt.config.ts` that carry `http://127.0.0.1:8787` today:

- `host_permissions`: `<origin>/*`, so the worker can call our own API (BP-5 names it). The origin is not in the repo: it is `WXT_BANDPASS_SERVER` in `.env.local`, an https origin with no wildcard, or plain http for `127.0.0.1` and `localhost` alone, for a server run locally while developing (`src/sync/origin.ts`); unset, neither line is added and the build has no sync. On the phone it is `bandpass.server` in `android/local.properties`, https only.
- CSP `connect-src`: the same origin.

The store manifest is unchanged; `scripts/check-manifest.mjs` already fails the build if `dist/chrome-mv3` differs from `manifest.expected.json`. Android: `INTERNET` is already held. No other permission.

## Interfaces

All JSON over HTTPS. The server sends no CORS headers at all: the extension's worker does not need them with a host permission, and no web page can read an answer. The token is the only authorisation; Origin is not checked.

| Route | Credential | Slice | |
| --- | --- | --- | --- |
| `POST /crawl/responses` | upload key | A | `{rows:[{id, endpoint, key, params, fetched_at, status, ms, outcome, requesters, priority, body, sha}]}` → `{stored, known, maxId, sha}` |
| `GET /health` | none | A | `{ok: true}`, for Railway's health check |
| `GET /crawl/status` | upload key | A | `{maxId, count}`; slice C adds `jobs:[{name, startedAt, ms, outcome}]` |
| `GET /crawl/fans` | upload key | C | `[fanId]`, for the Mac's daily task |
| `GET /dataset/latest` | upload key | E | the newest release as a tar stream |
| `GET /me` | fan token | B | `{fanId}`: validates a paste and feeds AC-11 |
| `POST /sync/heard` | fan token | B | `{since, add:[[key, atMs]]}` → `{seq, add:[[key, atMs]], more}` |
| `GET /recs`, `GET /scenes` | fan token | C | the fan's file, with `ETag`; 304 to a matching `If-None-Match`; 30 reads a minute |
| `POST /sync/negatives` | fan token | D | `{since?, add:[[kind, id]], remove:[[kind, id]]}` → `{seq, set?}` |
| `POST /sync/listens` | fan token | D | `{rows:[[key, atMs, seconds, outcome, origin]]}` → `{stored}` |
| `POST /sync/playlists` | fan token | D | `{since, playlists:[…], tracks:[…]}` → `{seq, playlists, tracks, more}`; 4 MB |

- **Tokens.** `bp_` and 32 random bytes, base64url. The server stores `sha256(token)` and looks the fan up by it. Sent as `Authorization: Bearer`.
- **The upload key** is a Railway variable and a line in `~/.config/bandpass/upload.env` (mode 600) on the Mac, read by the crawl service at start. It opens `/crawl/*` and `/dataset/*` only.
- **Limits.** Body 1 MB on fan routes (8 MB on upload), 5,000 rows, ids positive integers, times within a day of the server's clock for new listens, strings 200 characters, a batch applied in one transaction or refused. Ten wrong tokens a minute close a connection's address to wrong tokens for ten minutes. The count is keyed on the connection and on no header, so behind Railway's edge it is one count for every caller; that harms nobody, because a right token always passes. 60 writes a minute per fan, and a fan's heard record holds 200,000 marks at most (a 413 past it), so one token cannot fill the volume the archive shares.
- **Extension messages.** One one-shot message from the options page to the worker, `{ type: "sync/connect", token } | { type: "sync/disconnect" }` (`SyncToWorker` in `src/messages.ts`), accepted only from this extension's own pages; the page reads the standing from storage. The fan logged in on bandcamp.com comes from the `hello` every page already sends.

## Failure modes

| What | The person sees | The system does |
| --- | --- | --- |
| Server down or slow | Status line: "3 changes waiting. Cannot reach the server." Lists read "Last built …, the server did not answer." | Local writes as today; next sync at the next trigger. No retry loop. |
| Token refused | "Not connected. That token no longer works." | Quiet until the next browser start or a new paste. |
| Token for another fan | "This token belongs to another Bandcamp account." | No read, no write. |
| A deploy or an out-of-memory kill during a nightly job | Yesterday's list; the API is down until the container restarts | At start the unfinished run is closed as `crashed` and not run again that day. |
| Volume full | Uploads refused with 507; the dashboard says so | Sync writes keep working until the last megabytes; the operator grows the volume. |
| A batch fails the stream guard | Nothing | The upload stops at that id and the dashboard names the endpoint and id (never the body). |
| An id arrives with a different checksum | Nothing | 409; the upload stops for the operator. |

## Edge cases

- **Two laptops on the dev build, different extension ids.** Nothing depends on the id; each pastes the token.
- **A device that was off for months.** Its push sends everything since its last push; its pull pages from its old `seq`.
- **The first sync of a full heard record** sends up to `seenCap` pairs in pages of 5,000.
- **Logged out of Bandcamp.** No fan id, so nothing syncs and the status line says "Not connected".
- **The heard record written by two processes at once** can still lose a mark locally (a known limit of the store); the next play marks it again and the push then carries it.
- **A listed fan the crawl has never read.** No list; AC-22's line.
- **Railway restarts the container.** State is in SQLite files on the volume in WAL mode; nothing is held in memory but the rate counters.

## Cost

Railway Pro is $20 a month and includes $20 of usage (RAM $10 per GB-month, CPU $20 per vCPU-month, volume $0.15 per GB-month, egress $0.05 per GB; read 2026-11-17).

**Measured, 2026-11-20** (AC-26): a whole night started by hand at 00:06 UTC over 453,625 answers (release v5: 27.0 M purchases, 211,554 fans, 1.39 M albums), no training, finished in **49 minutes**. Each step's time and its largest process, from the night's own report (`GET /night`):

| Step | Time | Peak memory |
| --- | --- | --- |
| build (the release) | 18.9 min | 13.6 GB |
| predict (one list, words for all 200 albums) | 6.1 min | 9.1 GB |
| scenes | 19.8 min | 6.5 GB |
| like (the Like this index, 1.78 M releases) | 4.0 min | 7.2 GB |

On the volume after it: archive 6.2 GB, dataset 6.0 GB (parts 3.2 GB, of which words 1.3 GB), Like index 1.3 GB, 34 GB free of 50.

**The real bill** (read on Railway's usage page on 2026-11-24, 20:58 EST, with its per-minute CPU and memory from `railway metrics`, which agree with the bill: 2,251 vCPU-minutes in both, 11,594 GB-minutes against 11,427). Bandpass since the deploy on 2026-11-18: **$4.44** (memory $2.65, CPU $1.04, volume $0.48, backups $0.26, egress $0.01), two failed trainings included.

| | A month, estimate of 2026-11-20 (upper bound) | A month, from the real usage at 2026-11-24's size |
| --- | --- | --- |
| The process idle (0.15 GB assumed; 0.30 GB real) | $1.50 | $2.80 |
| Volume | $9.00 (50 GB) | $2.90 (billed by the gigabytes used, 19.2) |
| Backups | in the line above | $1.30 (8.7 GB on average, growing) |
| The nights without training | $8.70 (49 min, 8 vCPU) | $7.30 (110 min, 1.4 vCPU on average, 751 GB-minutes: $0.24 each) |
| Weekly training | $3.50 (1 h 49 min, 16 GB, 8 vCPU) | $2.20 (3 h 30 min, 2.0 vCPU on average, 8.5 GB peak: $0.50 each) |
| **Usage** | **about $23** | **about $16.50** |

- A night costs about 60 % more than on 2026-11-20 ($0.15 to $0.24) with a third more fans. The estimate was high because it took eight busy cores and each step at its peak throughout.
- The file cache a night leaves is not billed afterwards: memory is under 0.5 GB five minutes after.
- The workspace (three projects) stood at $15.63 of usage for 2026-10-30 to 11-30, $22.19 estimated for the period with the plan's $20 fee covering the first $20; at $16.50 here a full month of all three is near $30. The spending limit stands (alert $35, hard limit $60, compute).

**The memory limit is 24 GB, not 16** (`MEMORY_LIMIT_GB` 24 and 24 vCPU on every sample since the deploy; "up to 24 GB of RAM" is also what the plan allows). Earlier versions of this section said 16, which was the Mac's Docker cap and never read from Railway; the container itself passed 16.5 GB on 2026-11-20 without trouble.

**The first training on the server, 2026-11-22** (218,071 fans, 27.9 M purchases): the train step took 12,582 s (3 h 30 min) of a 4 h 58 min night; the night's largest process was 13.8 GB (the build's), the container during the train step at most 8.5 GB. The model serves (recall@100 10.82, blend 4.59).

**The night of 2026-11-24** (280,486 fans, 579,378 answers): 110 min (build 33.9, predict 22.0, scenes 43.6, like 10.3), peak 14.7 GB in the build. Over the six nights from 211,554 to 280,486 fans the build's peak grew about 15.8 MB per 1,000 fans: on that line it reaches 24 GB at about 865,000 to 900,000 fans and needs about 26 GB at a million. Six nights over a narrow range, extended three times over: a rough line.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| HTTP server | already here | `node:http` as in `ml/crawler/server.mjs` |
| Datastore | already here | `node:sqlite`, two files on the volume. *Not Postgres:* a second service with a second volume and its own backups, for one writer. |
| ML jobs | already here | `ml/dataset/build.py`, `ml/local/recs.py`, `ml/research/lead/scenes/`, `ml/service/nightly.sh`, with paths and the person made arguments |
| Image | already here | `ml/docker/Dockerfile` plus Node |
| Scheduler | platform | a one-minute `setInterval` against the clock and `job_run` (`server/nightly.mjs`), the command from `BANDPASS_NIGHTLY`; the child gets `PATH`, `DATA_DIR` and `HOME` only and writes to a log on the volume. *Not Railway cron:* a cron service cannot mount this volume. |
| Checksums, tokens, deflate | stdlib | `node:crypto`, `node:zlib` |
| Backups | platform | Railway's volume schedules |
| Admin | platform | `railway ssh` and a script. *Not an admin route.* |
| Client cache for lists | platform | the Cache API with `ETag` |
| Extension storage | already here | `chrome.storage.local`, the heard store's own `add` |
| Android HTTP | stdlib | `HttpURLConnection`, as `bandcamp/StreamRedirect` |
| Android token at rest | platform | an AES-GCM key in the Android Keystore over the DataStore value. *Not `androidx.security:security-crypto`:* deprecated, and a dependency for thirty lines. |
| Rate limits | new code | two in-memory maps. `shortcut:` they reset on a deploy; move to `state.db` when a second person is listed. |

Left out on purpose: a version field on every route (one operator, two clients shipped together), a checksum route (it is an operator command), per-device keys, an admin page, push, websockets, Postgres, a queue, a second backup, settings sync, a delete-my-data control, a local shared secret on the Mac's own service (it stays bound to `127.0.0.1`, and no route of it returns the upload key), CORS, an ORM, a framework.

## Slice E, the design check (E0, 2026-11-19)

Asked for by the person on 2026-11-19, the day the first server night finished. Nothing is built and nothing on the Mac has been written; three things have to be settled first, and one date bounds the rest.

**The date.** AC-33 removes a body only when the server acknowledged it more than 30 days ago. The first upload was acknowledged on 2026-11-18 and 19, so **nothing can be removed before 2026-12-18**, whatever is built now.

**Every reader of `responses.body` on the Mac that is still in use, and what becomes of it:**

| Reader | In use | After E |
| --- | --- | --- |
| `ml/crawler/queue.mjs` `nextPage`, when a fresh answer is reused | Every reused page | A `next` column on `responses` holds the next page's cursor, written as an answer lands and backfilled once from the bodies while they are still there. An answer with no body and no cursor is asked again, never marked done. **A schema change and one backfill pass on `crawl.db`: the person is asked before either.** |
| `ml/policies/ring1/run.py`, the crawl's planner (`com.bandpass.ring1`) | Running; on every new snapshot it rebuilds its frontier by scanning every fan page and buyer list, about 30 minutes of SQL over the bodies | The largest piece. It must bootstrap from something that survives: the downloaded dataset release (its `pages`, `collection`, `lists` and `memberships` tables hold who was paged how far and who appears on whose lists), or a small state file it keeps itself from the answers it already ingests through the service. Open: which, and it needs a rehearsal against the real frontier before any body goes. |
| `ml/dataset/build.py` in the Mac's own night (`com.bandpass.nightly`) | Nightly; reads new chunks only, but a change to the parse (like 021's words) re-reads every body | The Mac stops building. It downloads the server's newest release for research (AC-35, E3); its own night shrinks to that download, or is retired. |
| `ml/graph/extract.py` | Research, by hand | Reads the downloaded release. |
| `ml/crawler/server.mjs`, a job's detail on the dashboard | By hand | Says the body is on the server when it is gone here. |
| `ml/crawler/compact.mjs` | Run once in October | Not run again; it refuses a database with removed bodies. |
| `POST /api/snapshot`, the nightly copy of `crawl.db` | Nightly, about 6 GB a copy | Unchanged; the copies shrink with the bodies. |

**Preconditions of AC-32, as they stand:** the planner and the Mac's build still read bodies (above); no backup has been restored into an empty server (E1 is a dashboard job on Railway: restore the newest backup into a second volume, run `admin.mjs check` over the whole id range against the Mac's ledger); the person has read AC-6's report (yes, 2026-11-18).

**Still true from the sketch:** removing bodies does not shrink the file until it is compacted (30 to 75 minutes); the removal is a command the person runs by hand, which prints what goes and what stays and does nothing without `--yes` (AC-34).

**Decided by the person, 2026-11-19:**

- **The cursor column and its fill: yes, on a copy first.** Rehearsed on a snapshot copy and compared against the bodies, then run on the live `crawl.db` during one of the crawl's own pauses; the crawl service restarts once to use it.
- **The planner keeps its own state file.** It already takes in new answers through the crawl service; what it learns goes into a small file of its own, seeded by one last full scan while the bodies exist, and it never reads a body again. The Mac's crawl does not come to depend on the server.
- **The Mac's own night is retired entirely** once the server's night is trusted: no build, ranker or scenes on the Mac. Research fetches a release from the server by hand (E3). To settle when it is built: the night also takes the daily snapshot of `crawl.db`, which is the queue's only local backup; that step should outlive the rest unless the person says otherwise.
- **The restore drill is driven in the browser** by the lead session, on Railway's dashboard, stopping for anything that needs the person's sign-in or confirmation. It must restore into an empty volume, never over the live one: a restore over the live volume would drop the marks, playlists and plays synced since the backup and leave the Mac's ledger ahead of the server.

**Order when it is built:** E2 the cursor column with its backfill, rehearsed on a copy; the planner's state file, rehearsed against the old bootstrap's frontier; E3 the release download; E1 the restore drill; the Mac's night retired; then E4 the removal command, tested on a copy and first run by the person on or after 2026-12-18.

### Slice E, as built (2026-11-19)

What the code settled, beyond the design check above.

- **Three states of a cursor, and what "gone" is.** `responses.next` is the next page's token alone (`older_than_token`, `token` or `cursor`, by endpoint), `''` when the read ends there, and null when nobody has computed it. A removed body is the empty text `''` (`body` is `not null`, and a deflated body is never empty), so "gone" is `length(body) = 0` everywhere, with no extra column. An answer is reusable when it has a cursor or a body; with neither it is asked again.
- **The queue does not change an existing file.** It uses the column when it is there and behaves as before when it is not. The crawl service is kept alive by launchd and loads whatever is on disk after a crash, so a migration in its constructor would have been a write to `crawl.db` nobody ran. `ml/crawler/cursor-fill.mjs` adds the column and fills it, on the file named on its command line.
- **The fill rewrites most rows.** A cursor makes a row longer, so SQLite rewrites it with its body: four minutes for 436,657 answers on the copy, and the file 15 MB larger. Run it with the crawl service stopped; two writers on one file take turns badly, and the service's own writes do not wait.
- **The removal checks more than the ledger.** `ml/crawler/let-go.mjs` recomputes each body's checksum as it would be uploaded today (`forUpload`) and compares it with the ledger's; keeps any body whose cursor is null; and asks the server's `/crawl/status` first, stopping when the server holds fewer answers than the ledger records (the restore-over-the-live-volume case above). "By hand" is a terminal on both ends plus `--yes`; the first such run leaves `let-go.first-hand-run` beside the ledger, and a run without a terminal is refused until it exists. That gate keeps a timer and an agent's shell out; it is not a lock against a person who means to get around it.
- **The planner's state is exact where it steers.** Kept per buyer list: the fans it names, each once however often the list was read (8.3 million names, 67 MB), so appearances and ring 1 are what a scan would count, and ring 1 can be recomputed when the person's export changes. Paged depth uses the scan's own function in id order. Holders are counted once a page that was new, which over-counts where a fan's pages overlap (0.05% in the rehearsal); they only rank the lists that refill a thin frontier. The seed refuses a snapshot whose bodies are gone, and once they are gone nothing can rebuild the state: it is written whole and renamed, kept a day back as `state.prev.pkl`, and saved every 10,000 answers of a long catch-up. A planner that meets a crawl service without `/api/answers` plans from what it knows and says so, rather than stopping the crawl.
- **The file does not shrink.** Freed pages are reused by later answers, so `crawl.db` stops growing for a long while instead; `compact.mjs` refuses a file with removed bodies, because it would deflate `''` into something that looks like an answer.
- **A downloaded release is data only.** `GET /dataset/latest` is `tar` of the release folder as the night wrote it, one caller at a time. The manifest travels inside the same archive, so the Mac's check proves a whole download, not an honest server: `ml/crawler/release.mjs` keeps the manifest, the data card and the files the manifest names, and drops the rest. That includes the release's `bench.py`, which research scripts import from a release folder; on a downloaded release they use `ml/dataset/bench.py`. The manifest names the person's fan id: a downloaded release stays on this Mac.
- **A release holds no names**, so `ml/graph/extract.py` writes `owned.tsv` from the release's `collection` table and leaves `urls.tsv` (fan to page path) as the last extract from the bodies wrote it. Fans met after that have no link on the graph page.
- **Readers the design check did not list.** `ml/crawler/listed.mjs` (slice C, inside the crawl service) reads a listed fan's two newest first pages; both are a day old, far inside the 30 days, and when the older one's body is gone it asks for the deep read rather than skip it, so it is left as it is. `ml/lib/bpdata.py` `answers()` and `ml/harness/holdout.py` read bodies from a snapshot or the live file for research by hand; on a removed body they stop with a JSON error, which is the right outcome until that research is pointed at a release.
- **Deferred, for the lead:** the crawl service checks `Origin` but not `Host`, so a page that rebinds a name to `127.0.0.1` can read its GET routes, `/api/answers` among them (job ids were already countable). The fix is a `Host` allow-list in `ml/crawler/server.mjs` that must include `host.docker.internal:8787`, which the planner uses.

## Not verified

- That `railway ssh` reaches a running service's volume as assumed, and that backups can be scheduled on the Pro plan from the dashboard without an API.
- Whether a restore can be rehearsed without replacing the live volume. If not, the drill is: restore, compare `/crawl/check` with the Mac's ledger, keep the restored volume.
- That the phone's item keys equal the extension's (`a123`, `t456`); the shared fixture is the check.
- That `dataset/build.py` merges a fresh first page with older deeper pages of the same fan without duplicates.
- That a listed fan who is not the person is scored the way a training case is (the `--fan` task's first test).
- That `caches` works in the extension's worker for an authorised request.
- `ml/crawler/server.mjs` opens the real database when imported, so the one line that puts `upload` into `state()` has no unit test; the shape is tested on the uploader's own `state()`.

## Constitution check

| Principle | |
| --- | --- |
| DEV-1 | Five slices; the list under Reuse and skips is what was left out. |
| DEV-3 | Node's own HTTP and SQLite, the Python that already runs. |
| QUAL-1, QUAL-3 | Every task in `tasks.md` names its failing test first. AC-26 and AC-32's restore are operator checks with a written result, not unit tests. |
| QUAL-4 | `docs/usability/006-server.md`, for the options page's Sync section and the chip lighting in place. |
| SEC-1 | Tokens and the upload key are variables, never in the repo. Every list answer is validated before use; stored answers are data, never evaluated. SQL is parameterised. |
| SEC-2 | The fan comes from the token's hash on every fan route; no route reads a fan id from a body. |
| DATA-1 | This section. |
| BP-1 | Nothing new on the page; a synced mark never moves a card; Disconnect restores today's behaviour. |
| BP-3 (as amended) | No session material in any body (a test on each client's request builder); the archive is stripped before it leaves and is operator-only. |
| BP-4 | No new selector or endpoint; the listed-fan reads use the research adapter that exists. |
| BP-5 | One origin, development manifest only, both lines. |
| BP-6 | Server logs: route, status, ms, fan id, counts. Client diagnostics: ids and counts. |
| BP-7 | Local first; pending is a status line. |
| BP-8 | Sync state in `chrome.storage`, lists in the Cache API, nothing in worker memory. |
| BP-9 | The Sync section reuses the options page's card rows and 019's field; one `design/decisions.md` entry when it is built. |

## What the tech-lead review changed

- The upload carries each answer's `requester` and `priority`: the dataset build needs them, and adding them after slice A shipped would have changed the wire format.
- The checksum is over the stripped text, not the deflated bytes.
- `trim` is re-run on `ok` answers only.
- A release keeps exactly one person; other listed fans are scored as graph fans, with a test that says whether that matches training.
- AC-18 needs a chip-only refresh in three wirings; the phone's heard write keeps the first time.
- Room's next version is 5; playlist order is `position` per track row.
- The holdout files go on the volume; a crashed job is closed at start.
- `heard:seeded:` stays never-sync.
- Cut: the checksum route, the version field, a third sync key, 30 GB of volume.
