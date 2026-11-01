# 018 Bandpass for Android, tasks

Three slices, built in order; each closes with its live pass on the Pixel 9 (QUAL-4, read for an app: adb, screenshots, logcat; the Desktop Head Unit for the car). Within a slice the tracks are Engine (the web view, bridge, pacer, adapters), Data, Play and UI. Every task names the test it starts with, which is run and seen failing first (QUAL-3).

- **Unit tests** are JVM tests under `android/app/src/test/`. They read the shared fixtures from `src/host/__fixtures__/` through a test resources source directory.
- **Instrumented tests** under `android/app/src/androidTest/` run on the phone (`./gradlew connectedDebugAndroidTest`).
- **Running.** `pnpm test` does not cover Android. Each task's commit message names the Gradle command that ran green. Android tests join the pre-commit hook in task A0.

## Slice A: listen to the feed

### Setup
- [x] **A0** Replace the spike with the app skeleton in `android/`.
  - The `dev.bandpass` package with the shape in the impl-spec: Compose, Navigation, Material 3, Media3 (exoplayer, session), WorkManager, Room, DataStore, androidx.webkit, kotlinx.serialization and Coil, at pinned versions.
  - Release signing with a local keystore (gitignored).
  - `allowBackup="false"` plus `dataExtractionRules`.
  - `.claude/hooks/` pre-commit runs `./gradlew testDebugUnitTest lintDebug` when `android/` changed.
  - Test first: `ManifestTest` (Robolectric; the merged manifest has `allowBackup=false`, no permission outside the impl-spec's list, a launcher activity reading no extras) and `FixturesTest` (the shared fixtures directory resolves and `feed-updates.json` loads).
  - (AC-4, BP-5)
- [x] **A1** `ui/theme/Tide.kt` from `design/android/tide/tokens.json`, the fonts as `res/font`, the 24 icons as vector drawables, and the background recipe modifier. Test first: `TideTokensTest` (every colour, size and type value in `Tide.kt` equals `tokens.json`). (item 1, BP-9)

### Engine
- [x] **A2** `bandcamp/Engine`. Passed on the Pixel 9 2026-10-31 (round trip from a background thread, a hostile string as data); the iframe and origin drop is `BridgeTest` on the JVM. The timeout test (`aReplyThatNeverComesTimesOut`) is written but not yet run on the phone; the cold-start measurement is still to take, both with A18.
  - The parked web view, the bridge script, and the listener with its origin and main-frame checks.
  - one JSON string literal for every request; the once-per-page guard; `CookieManager.flush()` on every page load and pause.
  - The web view settings and the navigation rules.
  - Debugging only in debug builds.
  - The threading contract: `suspend` API, main-thread dispatch, 15 s timeout.
  - Measure the parked page's cold start (bytes, time, one job's battery) and park lighter if it is heavy (impl-spec, the engine).
  - Test first: instrumented `EngineTest`. A message from an iframe or another origin is dropped. A request round-trips `collection_summary`, logged out, as JSON. A string carrying `"); alert(1); ("` reaches `fetch` as data, not code. A call made from a background thread completes. A reply that never comes times out at 15 s.
  - (AC-2, SEC-1, BP-3)
- [x] **A3** Settled 2026-10-31: CORS blocks the page's read, so the person chose a native cookieless read (`bandcamp/StreamRedirect`, `StreamRedirectTest`); the probe passes. Probe the stream redirect from the engine (impl-spec, Open call 1): can `fetch` follow `stream_redirect` and read `response.url` on the media host? Record the answer in `docs/tech/decisions.md` and **ask the person** if the native player must request `stream_redirect` itself. Test first: an instrumented probe test asserting the resolved host is `*.bcbits.com`. It fails today if CORS blocks the read, which is itself the answer. (AC-2, BP-3)
- [x] **A4** `bandcamp/Pacer`.
  - One request at a time; 2 s background, 1 s press; 2,000 an hour, 5,000 a day.
  - A 429 pauses everything for three hours (or the `Retry-After`, whichever is later); an HTML answer reloads the page once and pauses the run.
  - Counters in Room; Reset.
  - Test first: `PacerTest` with a fake clock and fake engine. The second background call waits 2 s and a press 1 s. Call 2,001 in an hour waits for the next hour. A 429 fails the queue with `Paused` and the next call waits three hours. Reset clears both.
  - (AC-32, background work)
- [x] **A5** Adapters, ported with their TypeScript cases: `collection_summary` (which also names the followed fans, so `following_fans` is not needed), `fan_dash_feed_updates`, `tralbum_details` (projection and streams, URL kept out of the projection), `tralbumcollectors` initial and thumbs, `collect_item_cb` / `uncollect_item_cb` with the crumb replay. Test first: `AdaptersTest` on the shared fixtures (each parses; a field removed from a fixture fails as `shape`; the projection has no URL field). (BP-4, AC-26)
- [x] **A6** Passed 2026-10-31: the person logged in on the release build; the login survived a force-stop and `adb install -r`. Login. `LoginActivity`: navigation confined to Bandcamp's login and its captcha origins (read from the live login page), the session check on completion, and the lapsed-session state. Test first: `LoginRulesTest`, a Robolectric unit test of the navigation rules (an off-list URL goes to the system browser; `intent://` and plain http are refused), cheaper than the instrumented test first planned. Then manual: log in on the phone, force-stop, reopen still logged in, `adb install -r` still logged in. (AC-1, AC-3)

### Data
- [x] **A7** Room schema v1 for slice A (`feed_item`, `feed_story`, `feed_run`, `release`, `buyers`, `heard`, `plays`, `queue`, `pacing`), plus DataStore settings. `exportSchema` is on, with the schema JSON checked in and auto-migrations from v1. Test first: `SchemaTest` (no table has a column named or typed for a URL, cookie or crumb) and `MigrationTest` (the v1 schema opens under the current version with its rows kept). (AC-2, AC-29, DATA-1)
- [x] **A8** `data/FeedRefresh`.
  - Newest back until the first held item, appending.
  - Release and buyers for the new items only.
  - The 150-call run cap with a saved cursor; the gap marker; the 30-day first fill; the 20,000 bound; one refresh lock.
  - Test first: `FeedRefreshTest` (fake engine). With N held and M new: exactly M release calls and M buyers calls, zero re-reads. A new story about a held release on page 1 does not stop the walk before newer new items, and costs no call. No overlap within the cap leaves a second run; two gaps stay two runs, and Load fills the named one. A 429 mid-run keeps the cursor. The same item in two stories makes one entry.
  - (AC-6)
- [x] **A9** Passed 2026-10-31: the job ran with the app in the background and the screen dozing, 60 paced calls in two minutes, all 200. A forced run is skipped by WorkManager until the period is due. Leaving the app mid-call freezes the process, so the in-flight call times out once and backs off 30 s; the job carries on. `work/FeedRefreshWorker` (15 min, network constraint; it also covers playback time), the refresh on open past five minutes, and the background toggle. Test first: `WorkManagerTestInitHelper` test (enqueued with the network constraint; toggle off cancels). Then manual: `adb shell cmd jobscheduler run -f dev.bandpass <id>` with the app closed and the screen off, and the feed shows the new items on open. (AC-7, AC-8)

### Play
- [x] **A10** `play/PlaybackService`.
  - `MediaLibraryService` with ExoPlayer, audio focus and becoming-noisy on.
  - The resolving data source over `bandpass://track/...` URIs.
  - One retry, then skip; the free-play count and skip; heard at three seconds.
  - Test first: `ResolverTest` (a `bandpass://` URI resolves through a fake engine; a failure surfaces as `PlaybackException`) and `PlayRulesTest` (the limit skip, ported from `src/worker/player.ts`'s cases; heard at 3 s, not at 2.9).
  - (AC-18, AC-19, AC-23, AC-24, AC-25)
- [x] **A11** Queue persistence and `onPlaybackResumption`. Test first: `QueueStoreTest` (the queue round-trips with no URL; a resume restores index and position, paused). (AC-22)
- [x] **A12** The notification and lock screen with the heart as a `CommandButton`. Test first: `HeartsTest` (pending at half strength until Bandcamp answers, reverts on failure, a second press removes); the service republishes the heart button from that one state. (AC-30 [A], AC-26)

### UI
- [x] **A13** Home (search field inert until B, the feed card, the counts from `collection_summary`, the gear), the admin screen (pacing, Reset, background toggle, log out, version), and the back stack with predictive back. Test: `ScreensTest` (counts render; the gear opens Settings; Reset and Log out call through). Written after the screen, not before: a QUAL-3 slip, recorded here. (AC-33, AC-20)
- [x] **A14** The feed screen: rows, story line, result line, hearts, play, the age line and refresh, Unheard only and Albums only, and the gap line. Test: `ScreensTest` (the story line puts followed fans first and counts; Unheard only hides an item with one heard track; the gap line's Load loads the run above). Written after the screen: a QUAL-3 slip. (AC-5, AC-9 [A])
- [x] **A15** The album screen: highlighted story track, dimmed unstreamable rows with a muted caption, album and track hearts. Test: `ScreensTest` (a preorder track says why and does not play). Written after the screen: a QUAL-3 slip. (AC-12, AC-26)
- [x] **A16** The mini player, the player with the source line, wavy progress with slider semantics, the progress ring, the queue sheet, and the heart's pending and failed states. Test first: `PlayerScreenTest` (the ring shows only while a press waits; set-progress seeks; a failed track says so with Retry; the mini player expands and the player collapses; the queue removes and moves by TalkBack actions). (AC-18, AC-20, AC-21, AC-22, AC-26)
- [x] **A17** States on the feed, album and player (loading, empty, failed, paused, Bandcamp changed, lapsed) and accessibility (labels with state, 48 dp targets, reduced motion). Test: `StatesAndAccessTest` (each state's line; every clickable on the feed, album and player labelled and at least 48 dp, which caught the filter chips at 42 dp). The state lines existed before their tests: a QUAL-3 slip. (AC-34 [A], AC-35)
- [ ] **A18** Live pass, slice A: `docs/usability/018-android-app.md` S1 to S3 on the Pixel 9; findings in `docs/usability/log.md`; `docs/tech/decisions.md` and `design/decisions.md` updated with what moved. No test (live pass). (QUAL-4)

## Slice B: everything to dig with

- [ ] **B1** Captures, with the person: `wishlist_items`, `following_bands` and `autocomplete_elastic` (logged in, with `fan_id`) from the engine, scrubbed and added to `src/host/__fixtures__/`, and the fixtures scanner's patterns extended. Test first: `fixtures.test.ts` passes on the new files (no person identifiers). (BP-4)
- [x] **B2** Done 2026-11-01 (`Collections`, `Following`, `Bands`, `Search`). `wishlist_items` is tested on the `collection_items` capture (the same item shape, research/wishlist); `following-bands.json` and `search-autocomplete.json` are hand-made from the references until B1's captures replace them. Adapters: `collection_items`, `wishlist_items`, `following_bands`, `band_details`, search. Test first: `AdaptersTest` additions (the 013 `last_token` rule: paging from the last item's own token; search's label chip keeps only `is_label`). (AC-13 to AC-16)
- [x] **B3** Done 2026-11-01: `feed/Ranking` (the desktop's four orders less Fans like you, both ways; range; five filters with solo counts; Who bought by the stories' own fans, named from `fan_info` in a new `fan` table), `FeedStore.reach` and `rebuild` with progress and a Stop that keeps what landed, the selection in DataStore, the feed's controls and sheet. Room v2 holds all of slice B's tables in one auto-migration. QUAL-3 slip: `FeedOrdersTest` was written before `Ranking` but only failed to compile, never run red against a stub. The default range is All, which keeps slice A's view; the desktop defaults to 24h. The feed's full orders (both ways), range with its walk, the five filters with solo counts, Who bought, Rebuild, and remembered choices, ported from `src/feed/ranking.ts`, `rebuild.ts`, `walk.ts` and the rail controller. Test first: `FeedOrdersTest` with the TypeScript cases. (AC-9, AC-10, AC-11)
- [x] **B4** Done 2026-11-01: `CollectionStore` (whole, then newest back; Stop keeps what landed and the next open reads whole, merging by key; a complete read drops what left the list), `ListRanking` from `src/collection/rank.ts`, My collection with Owned and Wishlist tabs (Playlists comes with slice C), Home's tiles open it, a wishlist heart turned off drops the row. QUAL-3 slip: `CollectionReadTest` was not run red before `CollectionStore` was written. Owned and Wishlist reads (on open, a hundred per call, first read whole with Stop, newest back until known, 30 days) and their screens. Test first: `CollectionReadTest` (a second open with two new items makes one call; Stop keeps what landed). (AC-16)
- [x] **B5** Done 2026-11-01: `SlowOrder` (missing items only, 800 a press, each buyer list kept as it lands, a refusal stops the press), red first. On Owned and Wishlist, Supporters needs no call: `collection_items` carries the count (feature spec item 11 updated). Slow orders (800 per press, kept, known first). Test first: `SlowOrderTest` (choosing an order before any press makes zero calls; 801 missing reads 800 and offers the next). (AC-17)
- [x] **B6** Done 2026-11-01, red first: `BandStore` (010's day-or-week freshness, a failed read keeps the held page), `FollowingStore` (whole on open, kept a day; Name, Followed most recently, Most recent release both ways), the artist grid with year and owned mark and the label of its newest release, the label list with its artists, Following from Home, the album's artist opening the artist. A release press plays that release; Play all starts the newest and appends the next nineteen lead tracks as their details land, stopped by any other play. Not built: the album's label link (the release gives a label name, not its band id). Artist, label and Following screens, with the newest release's label on the artist. Test first: `ArtistLabelTest` and `FollowingTest` (Most recent release is a slow order; Name needs no calls). (AC-13, AC-14)
- [x] **B7** Done 2026-11-01, red first: `SearchQuery` (300 ms after the last keystroke, two characters, a newer keystroke or chip cancels the request in flight), the search screen with its chips and sections, Home's field opens it. A track plays alone with its heart; add-to-playlist comes with slice C. Search: debounce of 300 ms, two characters minimum, one in flight with the older cancelled, the chips, the 50 cap. Test first: `SearchTest` (fake clock: typing "four tet" quickly makes one request). (AC-15)
- [x] **B8** Done 2026-11-01: failed, paused, changed, loading and empty on My collection, artist and label, Following and search, and the 48 dp and label check on each; red first, which caught My collection's 44 dp tabs and the search field's missing label. States on every remaining screen. Test first: `StatesTest` additions. (AC-34)
- [ ] **B9** Live pass, slice B: S4. (QUAL-4)

## Slice C: keep and drive

- [ ] **C1** Playlists: tables, create, rename, delete with confirm, reorder, add and remove, Undo in the app, the top three by recency, pinned by drag. Test first: `PlaylistsTest` (recency until a drag, pinned after; adding to a full top three replaces the least recent). (AC-27, AC-28)
- [ ] **C2** Export and import through the system file picker. Test first: `PlaylistExportTest` (round trip; an import adds only names not present). (AC-29)
- [ ] **C3** The playlist sheet, the player's top three buttons, and the notification's playlist 1 with its state. Test first: `SessionCommandsTest` additions (playlist 1 present only with a playlist; the label reads "In <name>" when present). (AC-27, AC-30)
- [ ] **C4** Android Auto: `automotive_app_desc.xml`, the browse tree (four tabs, 100 per level, the Feed tab with the phone's choices), search, the four custom actions with the numbered icons, the controller allow-list, and the lapsed state. Test first: `BrowseTreeTest` (a fake library session: four roots in order, 100-item pages) and `ControllerGateTest` (an unknown package is refused). (AC-31, AC-3 [C])
- [ ] **C5** Live pass, slice C: S5 on the phone and the Desktop Head Unit. (QUAL-4)
