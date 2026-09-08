# 002 Feed data, impl spec

## Surfaces and tracks

- **Host page**: the content script grows a feed-data layer, the scheduler executor, and the track-count mounts. Entry point unchanged; `src/content/run.ts` wires the new pieces behind the existing settings switch.
- **Popup**: second row and status line.
- **Background**: none. The queue is storage state plus a lease; the visible tab executes. No `background` key, no `alarms`.
- **Server**: none.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | Feed only for mounts and enqueueing. The executor runs in whichever `https://*.bandcamp.com/*` tab holds the lease and is visible, because the endpoints are same-origin to bandcamp.com only; a lease is only taken by a tab on the apex host. |
| Selectors | Existing: `ol#story-list`, `:scope > li.story`. New: `li.story[data-story-tralbum-key]` (story key), `.story-innards[data-itemtype][data-tralbumid][data-bandid]` (item identity), `.story-innards .tralbum-art-container` (chip mount). Never `.collection-item-art` on stories: on the capture that class is the sidebar's `<img>`. Never a `bes-` class. |
| Page data | `#pagedata[data-blob]`, keys read: `fan_info.fan_id`, `feed.following_bands`, `feed.story_collectors` (thumb counts only), `item_lookup` (owned and wishlisted keys), `track_list[] {track_id, title, duration, album_id, band_id, art_id, track_num}`, `feed.oldest_story_date`, `feed.newest_story_date`. The blob holds no story entries. Everything else dropped at parse. |
| Endpoints | `POST /fan_dash_feed_updates` form-encoded `fan_id`, `older_than` (seconds); response `{ok, stories{entries[], oldest_story_date, newest_story_date}, fan_info{}, band_info{}, item_lookup{}}`; no crumb (Bandcamp's own call is a plain `$.ajax`). `GET /api/fan/2/collection_summary`; response `{fan_id, collection_summary{tralbum_lookup{"a123"|"t123" -> {item_type, item_id, band_id, purchased}}, follows{following{fan_id -> true}}}}`. `GET /api/mobile/24/tralbum_details?band_id&tralbum_type&tralbum_id`; response projected to `Release`. All three run from the content script with the page's session; nothing reads a cookie. |
| Rate | Feed page load: 0 requests unless a feature asks. `collection()`: at most 1 per six hours per fan. Release tasks: 1 per album story on the page (about 1 in 10 stories), enqueued on intersection; worst case after 003's Rebuild walk of 20 pages, about 60 albums, drained at 5 s spacing in 5 minutes, within the 120-per-hour budget; the queue cap of 200 bounds anything larger. |
| When it breaks | Blob missing or renamed: page data absent, marks off, popup still answers. `fan_dash_feed_updates` shape change: the normaliser's schema fails at the boundary, typed failure to the caller, one dev line. `tralbum_details` failure: task retried with backoff, then dropped after three attempts; chip stays absent. Art container renamed: no chips, fixture test red. |
| Fixtures | `src/host/__fixtures__/pagedata.json` (redacted blob), `feed-updates.json`, `collection-summary.json`, `tralbum-details.json` (redacted real responses captured 2026-09-08, redaction applied in the page before copy). Removed: `streaming_url`, `email`, `paypal_emails`, `crumbs`, `identities`. Placeholdered: every `name` and `username` (people and bands), `bio`, `location`, `about`, `credits`, every URL. Kept: ids, titles of releases and tracks (public catalogue text), prices, dates. `fixtures.test.ts` is the gate. |

## Data and sync

Storage keys, all `chrome.storage.local`, zod-validated on read:

- `settings`: `{ enabled, background: boolean }` (002 adds `background`, default true).
- `scheduler`: `{ queue: Task[], lease: {tabId?: never, holder: string, until: number} | null, nextRunAt: number, runs: number[] /* unix ms of the last hour's runs */, backoff: {until: number, attempt: number} | null }`. `holder` is a random per-content-script id, never a tab id or URL.
- `collection:<fanId>`: `{ writtenAt, owned: string[], wishlisted: string[], following: number[] }`.
- `release:<type><id>`: `{ writtenAt, lastUsedAt, release: Release }`, at most 500 keys; eviction removes the oldest `lastUsedAt` on write.

`Release = { key, type: "a"|"t", id, albumId, bandId, title, artist, trackCount, tracks: {id, title, duration, num}[], artId, label, releaseDate }`. No URL of any kind.

Never stored: stream URLs, the blob, entries, names, the fan's username, task results beyond `Release`. Nothing synced. Nothing sent anywhere but bandcamp.com.

## Permissions

None added. `storage` and the existing host permission cover everything; `manifest.expected.json` is unchanged and the build gate proves it.

## Interfaces

**Adapter additions** (`src/host/`):
- `pagedata.ts`: `readPageData(doc): PageData | null` with the projection schema.
- `stories.ts`: `normaliseEntry(entry, fanInfo, bandInfo): Story | null`, `olderStories(fanId, before): Promise<Result<{stories, oldest}>>`.
- `collection.ts`: `fetchCollection(): Promise<Result<CollectionRaw>>`.
- `release.ts`: `fetchRelease(type, id, bandId): Promise<Result<Release>>` (projection applied here, stream URLs never leave this function).
- `http.ts`: one `bandcampFetch(path, init)` that every call goes through; it maps status and errors to `Failure {kind: "rate-limited"|"http"|"network"|"shape", status?, retryAfterMs?}`.

**Feed data layer** (`src/feed/`):
- `feedData.ts` (003): holds the page's stories, `stories()`, `loadOlder()` with dedupe by key, `onChange`. Not built in 002; its adapter, `olderStories`, is.
- `wiring.ts`: starts the executor and the marks behind the switches; the release task runner.
- `collectionCache.ts`: `collection()` with the six-hour cache.
- `releaseCache.ts`: `getRelease(key)`, `putRelease(release)`, eviction, `has(key)`.

**Scheduler** (`src/scheduler/`):
- `config.ts`: `{ minIntervalMs: 5000, hourlyBudget: 120, leaseMs: 15000, maxQueue: 200, maxAttempts: 3, backoffBaseMs: 30000, backoffMaxMs: 900000, releaseTtlMs: 30d, releaseCap: 500, collectionTtlMs: 6h }`.
- `queue.ts`: pure functions over the `scheduler` storage record: `enqueue(state, task)`, `raise(state, key, priority)`, `next(state, now)`, `recordRun`, `recordFailure`, `status(state, now): SchedulerStatus`.
- `executor.ts`: runs in the content script. Loop: while enabled and background on and `document.visibilityState === "visible"` and the extension context is alive: read state; claim the lease only if none is live, then re-read to confirm the holder; pick `next`; run the task; in a `finally`, record the run and free the lease (so a throwing runner still counts against interval and budget); write success or failure; sleep until `nextRunAt`. An empty queue idles until the storage record changes. Stops on `visibilitychange`, on either switch turning off, on `pagehide`, and when the context is gone. A lease older than `leaseMs` is stealable. Two tabs racing lose at most one duplicate claim per collision, and the confirm step catches it.
- `tasks/release.ts`: the first task kind: fetch, project, `putRelease`, notify.

**Marks** (`src/marks/`):
- `trackCount.ts`: on each scan, every album story (adapter `albumStories`) is checked against the cache; uncached ones are enqueued at priority 2 once, and an `IntersectionObserver` enqueues an uncached one at priority 1 when it scrolls in. A cached release with `trackCount >= 2` mounts `TrackCount` into a shadow host appended to `.tralbum-art-container` (absolute top-left, `pointer-events: none`, `aria-hidden`), one root per story key; hosts Bandcamp detached with a rebuilt card are unmounted on the next scan. The list observer and a release landing in the cache (not a least-recently-used touch) trigger the scan. Bandcamp's own stylesheet positions the art container; nothing is written to the host element.

**Popup**: reads `settings` and `scheduler`, renders the second row and `describeBackground(state, now)`.

**Messages**: none new. The popup reads storage; content scripts coordinate through storage.

## Failure modes

- Two tabs race for the lease: read-modify-write with the holder id; the loser sees a foreign holder and waits. Worst case one duplicate request per race, bounded by the budget.
- The executing tab closes mid-task: the lease expires after 15 s; another visible tab, or the same tab after reload, continues. The task's attempt count grows by one.
- Budget spent: `nextRunAt` moves to the oldest run plus one hour; popup says "done for this hour".
- 429 with `Retry-After`: backoff `until` honours it; popup says "paused, retrying in N minutes".
- Storage quota error on write: the oldest tenth of the release cache is evicted and the write retried; a second failure drops the result and logs one dev line.
- Bandcamp changes `tralbum_details`: the projection schema fails, task fails as `shape`, three attempts then dropped; chips stay absent; fixture test is what turns red.
- Page data absent: no enqueueing (no item identities), popup still works, badge from 001 still works.

## Edge cases

- Album story whose release has one track: no chip (kit rule, `< 2`).
- The same album twice on the page: one task, two chips.
- Story list emptied by Bandcamp's refresh: chip hosts go with the cards; the re-scan remounts from cache without new requests.
- Extension reload: the old executor's lease expires; the new content script cleans stale chip hosts by attribute on mount.

## Constitution check

- DEV-1: no worker, no alarms, no new permission; one storage record for the queue.
- DEV-2: this document is what is built.
- QUAL-1, QUAL-3: every AC has a test named first in `tasks.md`.
- QUAL-4: `docs/usability/002-feed-data.md`.
- SEC-1: every fetched string reaches the DOM as text; ids coerced to bounded integers before use in a URL; the adapter builds every URL.
- SEC-2: not applicable.
- DATA-1: storage shapes above.
- BP-1: chips are `pointer-events: none`; every mount and executor step is fenced; nothing of Bandcamp's is altered.
- BP-3: no cookie read; stream URLs never stored or messaged.
- BP-4: five adapter files with fixture tests own every selector and endpoint.
- BP-5: manifest unchanged.
- BP-6: storage assertion test; debug never receives content.
- BP-7: caches are local; there is no server.
- BP-8: no worker; queue state in storage; the executor is a page-lifetime loop that stops on hide.
- BP-9: `TrackCount` from the kit, mounted as the marker convention says; the `< 2` guard and `pointer-events` are logged for the designer.

`GATE: PASS`
