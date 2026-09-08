# 002 Feed data, tasks

Test first, every task (QUAL-3). Fixtures come first because everything else asserts against them.

## Phase A, fixtures

- [x] **A1** Capture redacted fixtures from the live feed with `/capture-page`'s clipboard technique: `src/host/__fixtures__/pagedata.json`, `feed-updates.json`, `collection-summary.json`, `tralbum-details.json`. Redaction applied in-page before copy. Test first: `src/host/__fixtures__/fixtures.test.ts` asserts each file parses, contains the keys the adapters read, and contains no `streaming_url`, `stream_redirect`, `email`, `username` or `name` value. (AC-3, AC-14)
- [x] **A2** Scrub stream URLs from `research/feed/*.html` and the feed fixture; add `stream_redirect|streaming_url` to `secret-scan.sh`. Test first: the fixtures test above also greps `feed.html`. (AC-15)

## Phase B, adapters

- [x] **B1** `src/host/http.ts`: `bandcampFetch` maps 429 with `Retry-After`, 5xx, network error and bad JSON to typed failures without URL or body. Test first with a stubbed `fetch`. (AC-5)
- [x] **B2** `src/host/pagedata.ts`: projection schema; parses the fixture; returns null on garbage; never exposes `streaming_url` or `fan_info.username`. (AC-1)
- [x] **B3** `src/host/stories.ts`: `normaliseEntry` on every entry in both fixtures; coercion of ids and counts; fan name from the sidecar; `olderStories` posts `fan_id` and `older_than`, returns the response cursor, empty page is the end, dedupes by key. (AC-2, AC-4)
- [x] **B4** `src/host/collection.ts`: parses the fixture into `${type}${id}` lookups and the following set. (AC-6)
- [x] **B5** `src/host/release.ts`: projects the fixture to `Release`; the returned object has no key or nested value containing `url`; `trackCount` equals `tracks.length`. (AC-8)

## Phase C, caches and queue

- [x] **C1** `src/scheduler/config.ts` with the defaults; a test pins them to `decisions.md`'s numbers. (AC-10)
- [x] **C2** `src/feed/releaseCache.ts` with `fakeBrowser`: put/get, TTL expiry, LRU eviction at the cap, corrupt entry is a miss, storage never contains a URL. (AC-8)
- [x] **C3** `src/feed/collectionCache.ts`: cache hit within six hours makes no fetch; stale fetches once; invalidate works. (AC-6)
- [x] **C4** `src/scheduler/queue.ts` pure functions: enqueue collapses duplicates keeping the higher priority; `raise` works; `next` respects interval, budget window, backoff and priority; cap drops the lowest priority; `status` yields each of the six states. (AC-7, AC-9)
- [x] **C5** `src/scheduler/executor.ts` with fake timers and `fakeBrowser`: takes the lease, runs one task, records the run, releases; refuses to run when hidden, when either switch is off, or when another holder has a live lease; steals an expired lease; stops on `pagehide`. (AC-7, AC-13)

## Phase D, marks and wiring

- [x] **D1** Moved to 003 with its first caller (feature-spec, "What the review changed"). The adapter it wraps, `olderStories`, is built and tested in B3.
- [x] **D2** `src/marks/trackCount.ts` against the fixture: album stories get a host in `.tralbum-art-container` only once the cache has a release with two or more tracks; track stories never; `pointer-events: none` and `aria-hidden` on the host; idempotent across re-scans; hosts removed on unmount. (AC-11, AC-13)
- [x] **D3** Intersection-driven enqueueing with a stubbed `IntersectionObserver`: visible album stories enqueue at priority 1, later-visible ones at 2 then raised. (AC-12)
- [x] **D4** `src/content/run.ts`: wires page data, the executor and the marks behind the switches; off unmounts chips live. Extend `run.test.ts`. (AC-13)
- [x] **D5** Popup: second row disabled when Bandpass is off; `describeBackground` for the six states; nothing ticks. (AC-9)

## Phase E, closing

- [x] **E1** Storage assertion test: a full simulated session leaves no `streaming_url`, `stream_redirect`, `http` or username in `fakeBrowser.storage.local`. (AC-15)
- [x] **E2** `pnpm build`: manifest unchanged; content-script size recorded in `decisions.md`. (AC-14)
- [x] **E3** Reviewers on the diff. Resolved: real lease compare-and-set with a two-tab test; run counted and lease freed in a `finally`; scroll-in respects the cache; roots keyed by story key so rebuilt cards do not leak; quota retry on the release cache; origin guard on the one fetch door; `item_lookup` projected; debug lines carry error names only; least-recently-used touches no longer trigger rescans; no style written to the host element. Deferred: idle storage reads (now event-driven, done); `make-fixture` for the JSON captures (the in-page redaction is documented in the impl-spec and gated by `fixtures.test.ts`). Design log entries written with the spec.
- [x] **E4** Live usability: S1 and S2 (chips arrive one at a time, visible first), S3 (background line and switch) pass; S4 covered by 001 run 2's toggle path plus the shared unmount. Findings fixed: chip wrapped onto two lines (host now spans the art). Noted for 003: Bandcamp's own template shows a buyer's comment twice on album stories.
