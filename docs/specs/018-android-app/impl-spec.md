# 018 Bandpass for Android, implementation spec

Status: reviewed draft 2026-10-31 (tech-lead review folded in). The what is in `feature-spec.md`; the slices A, B, C are its.

## Constitution gate

Read fresh against `docs/constitution/principles.md`, on the reviewed feature spec. "The principles, read for an app" in the feature spec gives the app readings used here.

| Principle | Result | Evidence |
| --- | --- | --- |
| DEV-1 (MUST) | compliant | Three slices; the Reuse and skips section below runs every new piece down the ladder. |
| DEV-2 (MUST) | compliant | `tasks.md` updates the specs in the same change as any divergence. |
| DEV-3 (SHOULD) | compliant | Platform libraries only: Compose, Media3, WorkManager, Room, androidx.webkit, kotlinx.serialization, Coil. |
| QUAL-1 (MUST) | compliant | Every AC has a task with its test in `tasks.md` (written with this spec). |
| QUAL-2 (SHOULD) | compliant | Adapters are pure parse functions; the engine, pacer and stores carry the side effects. |
| QUAL-3 (MUST) | compliant | Each task names the failing test it starts with. |
| QUAL-4 (SHOULD) | **flag, justified** | The live pass runs on the Pixel 9 through adb and on the Desktop Head Unit. The `usability-tester` agent drives Chrome only, so the lead runs the scenarios with adb, screenshots and logcat. |
| SEC-1 (MUST) | compliant | Compose renders text only; no Bandcamp value is concatenated into script source (the request crosses as one JSON string literal); bridge messages are parsed against schemas; navigation is confined (Session, below). |
| SEC-2 (MUST) | not applicable | There is no server. |
| DATA-1 (SHOULD) | compliant | Data and sync, below. |
| BP-1 (MUST) | compliant (app reading) | The app never alters bandcamp.com; its one write is a heart the person pressed; failures stay inside their screen (feature spec, the off story). |
| BP-3 (MUST) | compliant | The session lives only in the web view's cookie store, which is excluded from backup; the build is not debuggable; there are no logs of content. The stream redirect is read natively without cookies (Open calls, 1, settled); no session credential leaves the web view. |
| BP-4 (MUST) | compliant | `bandcamp/` package, one adapter per endpoint, fixture tests on `src/host/__fixtures__` and new captures. |
| BP-5 (MUST) | compliant | Permissions, below. Nothing loads code at runtime. |
| BP-6 (MUST) | compliant | No analytics or crash SDK; logs are ids, kinds, counts, latency and outcomes; console text is not logged. |
| BP-7 (SHOULD) | not applicable | No server; everything is local. |
| BP-8 (SHOULD) | compliant | The feed, queue, pacing and settings are stored; background work runs through WorkManager and the media service. |
| BP-9 (SHOULD) | **flag, justified** | The app consumes Tide's `tokens.json`, not `design/bandpass-brand/`'s extension tokens; the departure is the person's and logged in `design/decisions.md` (2026-10-31, two entries). |
| Background work | compliant | Every call the person did not press goes through the one pacer: 2 s apart, 2,000 an hour, 5,000 a day, three hours' pause on a 429 (Pacing, below). |

**GATE: PASS**

## Shape

```
android/app/src/main/java/dev/bandpass/
  bandcamp/   Engine (the hidden web view and its bridge), Pacer, one adapter per endpoint (parse + request)
  data/       Room database, DAOs, the feed store's refresh, Owned/Wishlist reads, slow-order reads
  feed/       orders, filters, range, who bought (ported from src/feed and src/collection)
  play/       PlaybackService (MediaLibraryService), the stream resolver, queue persistence, the Auto tree
  ui/         Compose screens, Tide theme from tokens.json, icons as vector drawables
  work/       FeedRefreshWorker
  MainActivity, LoginActivity
```

One Gradle module. The spike's sources are replaced by the app in the first task; the spike stays in git history (`c3c6981`) and its findings in `docs/tech/decisions.md`.

## The engine

**One parked page.** One application-scoped `WebView`, never attached to a window. It is created on the main thread at first use, by the activity, the media service or the worker, whichever comes first.

**Threading.** The engine's API is `suspend`. Creation and every `evaluateJavascript` are dispatched on `Dispatchers.Main.immediate`, because the worker and the media service run off the main thread. A reply completes a `CompletableDeferred` keyed by request id, and every request times out after 15 s as `network`. The stream resolver runs on ExoPlayer's loader thread: it blocks on the bridge with that timeout through `runBlocking` and holds no lock the main thread needs.

**Parking cost.** Task A2 measures a cold start of the parked page: bytes, time to ready, and the battery cost of one 15-minute job. If the logged-in feed page is heavy, the engine parks on the cheapest same-origin document that still clears the challenge, and loads a page carrying the crumbs only when a heart is pressed. It is parked on `https://bandcamp.com/`, which for a logged-in person lands on the feed page with `meta#js-crumbs-data`. It is the only place a Bandcamp request is made from.

**The bridge.**
- `WebViewCompat.addDocumentStartJavaScript` installs one small script with the origin rule `https://bandcamp.com` exactly, never `*.bandcamp.com`. It defines `__bp.call(id, request)`: a same-origin `fetch` with `credentials: "same-origin"` that posts `{id, status, contentType, body}` back through `BPBridge.postMessage`, plus `__bp.crumb(path)`, which reads the crumbs meta at call time.
- Native calls `evaluateJavascript("__bp.call(<id>,<the request as one JSON string literal>)")`. Nothing else is ever interpolated.
- The listener (`addWebMessageListener`, same origin rule) accepts a message only when `isMainFrame` is true and `sourceOrigin` is `https://bandcamp.com`, and only for an `id` it is waiting on; everything else is dropped. Bodies are parsed by the adapters with kotlinx.serialization schemas, the zod projections ported field for field.
- No `addJavascriptInterface`.

**Guarding the page.**
- Injected work is guarded once per page: `onPageFinished` fires more than once per load, as the spike saw.
- `CookieManager.flush()` runs after every page load and on every lifecycle pause.
- The parked page is reloaded (a) when a crumb-guarded call answers with a challenge it cannot replay, and (b) when an answer is HTML, which means a challenge page, then the run pauses (AC-32). The reload happens at most once per run: a second HTML answer in the same run ends it.

**Settings on both web views.**
- File and content access off; mixed content never; Safe Browsing on.
- `onReceivedSslError` cancels.
- `setSupportMultipleWindows(false)`, so `onCreateWindow` is denied.
- Downloads blocked; geolocation off.
- `mediaPlaybackRequiresUserGesture` true: the native player owns audio.
- `setWebContentsDebuggingEnabled` only when `BuildConfig.DEBUG`.

**Navigation.**
- The engine follows no navigation away from `https://bandcamp.com/`.
- The login view (`LoginActivity`) allows `bandcamp.com` and the login's captcha origins (taken from the live login page in task A2 and listed in code). Anything else goes to the system browser, and `intent://` is refused. The login view finishes on the first page under `https://bandcamp.com/` that is not a login page and whose `collection_summary` answers with a `fan_id`.

**Logged-out detection.** `collection_summary` answering `error`, or `fan_dash_feed_updates` answering `ok: false` with a login error, sets the session state to lapsed; the UI and the car react (AC-3).

## The stream

`tralbum_details` gives `tracks[].streaming_url["mp3-128"]`, a signed `https://bandcamp.com/stream_redirect?…` URL that answers with a redirect to the media host (`t4.bcbits.com`).

- **Lazy resolution.** Media3 `ResolvingDataSource` (threading as the engine says): a `MediaItem`'s URI is `bandpass://track/<bandId>/<a|t>/<tralbumId>/<trackId>`. At load time the resolver asks the engine for the release (cached per play session in memory, never stored), takes the track's URL, and resolves the redirect as Open call 1 decides. ExoPlayer's playlist preparation of the next item gives AC-18's ready-before-the-end.
- **Failure.** Any resolver failure is a `PlaybackException`; the service retries once, then skips (AC-23).
- **Never stored.** The URL lives in memory: not in Room, the queue, `MediaMetadata` or notification extras (AC-2).

## Pacing (`bandcamp/Pacer`)

**One request at a time.** One `Mutex`. Each request takes a slot after `max(lastStart + interval, pausedUntil)`. The interval is 2 s for background work and 1 s for a person's press; a press jumps the queue but keeps its interval.

**Counters.**
- An hourly and a daily counter, as fixed windows keyed by the hour and the UTC day, live in Room's `pacing` table. A request over a cap is refused as `Paused` until the next window opens, and the screens show the paused state.
- A 429 sets `pausedUntil = now + 3 h` (or the `Retry-After`, whichever is later) and fails every queued request with `Paused`.
- An HTML answer (a challenge) reloads the parked page once and fails that run with `Paused` for the run only.
- Reset in the admin screen clears `pausedUntil` and the counters.

*shortcut: the hour and day are fixed windows, not rolling; upgrade if Bandcamp's limit turns out to be rolling and the phone meets it at a window edge.*

## Host page dependencies

Every call is same-origin on `https://bandcamp.com` inside the engine, with the session cookie. Fixtures are those in `src/host/__fixtures__/`, added to the Android unit tests' resources as a source directory (`../../src/host/__fixtures__` from `android/app`), so the TypeScript and Kotlin adapters test against the same captures.
- **New captures** land in `src/host/__fixtures__/` and are added to `fixtures.test.ts`'s required list, which is the redaction gate. Search results are stored without `stat_params`.
- **Stream URLs.** `streaming_url` is a banned fixture pattern, so the Kotlin stream tests synthesise URLs the way `src/host/streams.test.ts` does, keeping the https and host checks.

| Field | Contract |
| --- | --- |
| Pages | `https://bandcamp.com/` (the logged-in feed, parked); Bandcamp's login page (the login view only). |
| Selectors | One: `meta#js-crumbs-data[data-crumbs]` (crumbs, `src/host/crumb.ts`), read in the page by `__bp.crumb`. |
| Page data | None. Identity comes from `collection_summary.fan_id`. |

Endpoints:

| Endpoint | Params | Fields used | Trigger | Fixture |
| --- | --- | --- | --- | --- |
| `GET /api/fan/2/collection_summary` | none | `fan_id`, `collection_summary.tralbum_lookup` (owned vs wished by `purchased`), `follows.following` (the fan ids the person follows: no `following_fans` call is needed) | each refresh (background), Home open | `collection-summary.json` |
| `POST /fan_dash_feed_updates` (form) | `fan_id`, `older_than` | `stories.entries`, `stories.oldest_story_date`, `story_collectors`, `fan_info`, `band_info`, `item_lookup` as `src/host/stories.ts` | refresh, first fill, range walk, Rebuild | `feed-updates.json` |
| `GET /api/mobile/24/tralbum_details` | `band_id`, `tralbum_type`, `tralbum_id` | as `src/host/release.ts` and `streams.ts` (tracks, durations, `label`, price, `has_digital_download`) | each new feed item (background), album open, play | `tralbum-details.json` |
| `POST /api/tralbumcollectors/2/initial` (+ `/thumbs`) | as `src/host/supporters.ts` | buyer fan ids, count | each new feed item (background); slow orders (press) | `supporters-initial.json`, `supporters-thumbs.json` |
| `POST /api/fancollection/1/collection_items` | `fan_id`, `older_than_token`, `count: 100` | items, `last_token` per item (013's rule: page from the last item's own token) | Owned open (person) | `fan-collection-100.json` |
| `POST /api/fancollection/1/wishlist_items` | same | items, `added`, price, `last_token` | Wishlist open (person) | **new capture** (A-probe, slice B) |
| `POST /api/fancollection/1/following_bands` | `fan_id`, `older_than_token`, `count` | the followed bands as `FOLLOWING_REFERENCE.md` gives them | Following open (person) | **new capture** (slice B) |
| `GET /api/mobile/24/band_details` | `band_id` | `name`, `location`, `bio_image_id`, `artists`, `discography` | artist/label open (person); Most recent release (slow order) | `band-details.json`, `band-details-label.json` |
| `POST /api/bcsearch_public_api/1/autocomplete_elastic` (JSON) | `search_text`, `search_filter` (`""`, `b`, `a`, `t`), `fan_id`, `full_page: false` | `auto.results[]` per `SEARCH_REFERENCE.md` | typing (person) | **new capture**, logged in (slice B) |
| `POST /collect_item_cb`, `/uncollect_item_cb` (form, crumb) | `fan_id`, `item_id`, `item_type`, `band_id`, `crumb` | `ok`, `crumb` (challenge replay) | heart press | `collect-item.json` |
| `stream_redirect` | signed | the redirect's target | play | none; read natively without cookies (Open call 1) |

**Rate.**
- **Steady-state background refresh:** 1 to 2 feed pages + 1 summary + 2 calls per new item. On this account that is about 10 to 40 calls, so well under a minute at 2 s.
- **Per-run cap:** 150 calls. A run that hits it saves its cursor and resumes next run (the first fill, a long absence).
- **The first fill** of 30 days is about 600 items, so about 1,200 calls: eight to ten runs. At WorkManager's 15-minute period that is two to three hours, plus whatever the person's open session adds at the same pace.
- **Refreshes read only new items.** A held item's stale `release` or `buyers` row is read again only when its album is opened, or when a slow order is chosen.
- **The backfill** (the person, 2026-11-03: every feed order and filter without a wait): while Bandpass is open or playing, every held story still missing its release or buyers is read, newest first, at the background pace and within the hourly and daily caps, until none is missing; a refusal stops it until the next open or play. It takes no refresh lock: a refresh runs beside it, and a claim keeps the two off the same story. Off when background refresh is off. Catching up is about two calls a story (about 2,600 for 1,300 stories, some 90 minutes of open or playing time); after that only new stories cost calls.
- **A range walk or Rebuild** (a press, at the background pace): at most 1,000 calls, which is 33 minutes and over half an hour's background allowance; typically far fewer, since held stories cost nothing and only new items are enriched. Stop ends it, keeping what landed.
- **Play all on an artist:** at most 20 release-detail reads at the press pace.
- **A press:** a heart is 1 call (2 with a crumb replay). An album open is 1, a share is 1 (the page links are read for that press and never stored: `Release` holds no URL of any kind). A search is 1 per settled query. An Owned or Wishlist first read is n/100 calls. A slow order is at most 800 per press.
- **In the car** (the person's presses, at the press pace): the tree itself is 0 (Playlists, Feed, Owned and Wishlist come from the phone's stores); opening a release is 1, then cached for 30 days, and asks for the same release share one call; a search is 1 per query however many times the head unit asks for its count and pages, none under two characters; voice search adds 1 release read when the best match is an album. A drive that opens n releases and asks m searches costs at most n + 2m. A controller that may not browse never causes a call. The car's levels are not refreshed while it shows them (no `notifyChildrenChanged`).
- **The worst day** is the 5,000 cap.

**When it breaks.**
- A shape change fails the adapter's schema. The screen shows "Bandcamp changed something" and keeps its data; the fixture test in `bandcamp/` is the first to fail.
- A challenge or a 429 pauses as above.
- A missing crumb means the heart fails visibly (AC-26).

## Data and sync

Room database `bandpass.db`. Nothing syncs, and nothing leaves the phone. Never stored: cookies, crumbs, stream URLs, the password, purchase dates from other fans' collections. A feed story's own buyer is kept with the story's date (Who bought), because the feed itself shows the person exactly that; it goes when the story goes (2026-11-01, slice B's security review).

| Table | Shape | Bound |
| --- | --- | --- |
| `feed_item` | key (`a123`/`t456`, the desktop's one-per-item rule), type, ids, band id, title, artist, art id, newest story date, story kinds, supporter fan ids (union of its stories'), position | 20,000, oldest out |
| `feed_story` | story key (item key + story date + kind), item key | follows `feed_item` |
| `feed_run` | one row per contiguous run held: newest and oldest story date | merged when runs meet |
| `release` | key, projection (tracks without URLs, durations, streaming limit, label, price, purchasable), fetched at | 30 days, the desktop's sooner rule for new releases |
| `buyers` | item key, fan ids, count, fetched at | 30 days |
| `collection` | list (owned/wishlist), item key, catalogue fields, added, position, fetched at, kind (Album, Track, Subscription, Package; v4, which marks both lists to read whole on their next open) | 30 days |
| `following` | band id, name, image id, is label, position (follow order), newest release date and label (when read) | per account |
| `band` | band id, location, artists, discography summary | 1 day if released inside 90 days, else 7 (010's rule) |
| `fan` | fan id, name, photo id: the buyers named by held feed stories (Who bought) | dropped with the last story that names them |
| `collection_read` | list (owned, wishlist, following), complete, read at | one row a list |
| `heard` | key, at | 20,000 |
| `plays` | track id, count | 5,000 |
| `playlist` | id (a UUID, for a later sync with the extension), name, created, updated and last added at, rank (set on the pinned top three, null otherwise) | none |
| `playlist_track` | playlist id and track id (each track once), position, band id, tralbum type and id, title, artist, album, art id, added at | none |
| `queue` | source, ordered track refs, index, position ms | one row |
| `mine` | item key, owned (else wished), from the collection summary, replaced whole on each read | per account |
| `pacing` | hour key, hour count, day key, day count, paused until | one row |

The database has `exportSchema = true`, with the schema JSON checked in under `android/app/schemas/`. Every version step from v1 is a Room auto-migration, with one migration test, and `fallbackToDestructiveMigration` is never used: each slice is installed with `adb install -r` over real data.

Settings (order, range, filters, background on/off) in Jetpack DataStore.

**Backup.** `android:allowBackup="false"` and `dataExtractionRules` excluding everything from cloud backup and device transfer (AC-4). Playlists' only copy outside the database is the person's export file (AC-29).

## Permissions

Manifest:
- `INTERNET`: Bandcamp and its media host.
- `POST_NOTIFICATIONS`: the media notification (asked once, on first play).
- `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`: playback with the screen off.
- `ACCESS_NETWORK_STATE`: WorkManager's network constraint.
- `WAKE_LOCK` and `RECEIVE_BOOT_COMPLETED`, merged from WorkManager: it holds the job's wake lock, and it reschedules the periodic job after a reboot.
- Whatever Media3's session service merges is listed by the manifest test in task A0, which fails on any permission not named here.
- The Android Auto declaration: `com.google.android.gms.car.application` metadata pointing to `automotive_app_desc.xml` (`<uses name="media"/>`).

The media service is exported for Auto with the `MediaLibraryService` and `MediaBrowserService` intent filters. `ControllerGate` (`play/Library.kt`): `onConnect` accepts its own package, `com.google.android.projection.gearhead`, `com.google.android.carassistant`, `com.google.android.googlequicksearchbox` (the Google app, which carries Assistant's "play … on Bandpass"; seen refused on the head unit 2026-11-02), and controllers Media3 trusts, refusing all others (AC-31). Only its own package, those three Google packages and `com.android.systemui` get the library commands and the custom actions: a trusted controller can be any notification listener, so it may play and pause but neither read the person's lists nor write to the wishlist or a playlist. `MainActivity` is exported as the launcher and reads no extras; it also declares `MEDIA_PLAY_FROM_SEARCH`, which Android Auto's voice search requires (the search itself arrives through the media session). Nothing else.

## Surfaces and their pieces

- **UI.**
  - Compose with Material 3 (the wavy progress from Material 3's expressive set) and Navigation Compose with predictive back.
  - The Tide theme reads `tokens.json` values transcribed into `ui/theme/Tide.kt` once, with a test that the two agree. The background recipe is one `Modifier.drawBehind` as the design README says.
  - Icons are imported as vector drawables, which drops the SVGs' metadata. Images load through Coil from `f4.bcbits.com` by art id.
- **Playback.** `PlaybackService : MediaLibraryService`.
  - ExoPlayer with the resolving data source; audio focus and becoming-noisy on.
  - Custom commands (heart, playlist 1 to 3) as `CommandButton`s through `setMediaButtonPreferences` (`play/NowPlaying.kt`), one list for every controller: the phone's media controls show the first two custom actions beside previous and next (the heart and playlist 1), the car as many as fit, dropping from the end.
  - `onPlaybackResumption` restores the stored queue (AC-22, Auto's resume).
  - The browse tree (`play/Library.kt`): root → Playlists, Feed, Wishlist, Owned, each level at most 100 and paged within them. A release opens to "Play from here" (its lead track, then the next releases' lead tracks down its list) and its tracks; Feed, Wishlist and Owned start with "Play all" (Android Auto lets a row either open or play, not both). The Feed tab then has three order folders (fans you follow, supporters, release date), the feed in that order with the phone's range and filters, not saved. Opening Owned or Wishlist in the car reads it, once a car session (AC-16: a car open is the person's press). A track's media id names its level, so a press in the car queues the level from that track with its words. `onSearch` and `onGetSearchResult` use the search adapter; voice search plays the best track or album match, and an empty ask resumes the stored queue. While the session has lapsed, a new play is refused with "Log in on your phone" (AC-3).
- **The parked page** loads no images (`blockNetworkImage`): it only makes JSON calls, and images were over half of a cold load (A2). The login view keeps them for Bandcamp's captcha.
- **Background.** `FeedRefreshWorker`, a `PeriodicWorkRequest` at 15 minutes with `NetworkType.CONNECTED`. It also runs while playing, since the media service keeps the process alive. On open, a refresh runs if the feed is older than five minutes. Both take one refresh lock.
- **The refresh's stop rule.** Each page of `fan_dash_feed_updates` is read newest first. A story whose key is held changes nothing. A new story about a held item updates that item's newest story date and unions its supporters, with no endpoint call. A new item is appended and gets its release and buyers calls. The walk stops when the page's `oldest_story_date` is at or before the newest held run's newest date and the page's last ten stories are all held, or at the run cap. Reaching the cap without meeting a held run leaves a separate `feed_run`, and the gap between two runs is what Load fills.
- **Heard.** Recorded at three seconds of play by a player listener.
- **Play counts.** Counted at a track's start from position zero, as `src/worker/player.ts` does.

## Ported from TypeScript

Ported in behaviour, with the TypeScript tests' cases carried over as Kotlin tests where they apply:

| From | To |
| --- | --- |
| `src/host/stories.ts`, `release.ts`, `streams.ts`, `collection.ts`, `supporters.ts`, `band.ts`, `crumb.ts`, `wishlist.ts`, `http.ts` failure kinds | `bandcamp/` |
| `src/feed/ranking.ts`, `rebuild.ts`, `walk.ts`, the rail's filters (`src/rail/controller.ts`) | `feed/` |
| `src/collection/rank.ts`, `read.ts` (013's reading and orders) | `data/` and `feed/` |
| `src/worker/player.ts`'s limit and skip rules | `play/` |
| `src/scheduler/config.ts`'s numbers | `Pacer` |

## Failure modes and edge cases

- **Session lapsed** mid-background-run: the run stops; the state shows on next open.
- **Engine page fails to load** (offline): every request fails `network`; the screens show offline; the worker returns `retry`.
- **A 429** during the first fill: the cursor is kept; three hours later the next run resumes.
- **Feed gap after a long absence**: the gap line; Load walks it.
- **The same item in two stories**: one entry, the newer story date, the union of story supporters.
- **A heart on an item not in any list**, e.g. from search: stored in `collection` as wished on success, so Wishlist reflects it before its next read.
- **Owned read stopped midway**: the copy is incomplete and says so; a later open continues from the start, merging by key (013).
- **Play limit**: Bandcamp's alone; the app counts and refuses nothing (feature spec item 16, 2026-12-16).
- **A track removed by Bandcamp**: `tralbum_details` lacks it or answers 404, the row dims with "Unavailable", and playlists keep it.
- **Process death mid-play**: the stored queue resumes, paused.
- **Two refreshes at once** (worker and open): the refresh lock makes the second return at once.
- **App update (`adb install -r`)**: auto-migrations carry the data (Data and sync).

## Open calls

1. **The stream redirect** (BP-3 wording, AC-2). **Settled 2026-10-31 (A3, the person's call): read natively, without cookies.** The web view cannot: the redirect lands cross-origin on `t4.bcbits.com` without a CORS header, so `fetch` fails. `bandcamp/StreamRedirect` requests the signed `stream_redirect` URL with `HttpURLConnection`, no cookie and redirects not followed, and hands the `Location` back through the pacer like any reply. No session leaves the web view; this is the one bandcamp.com request made outside it (`docs/tech/decisions.md`, Android app).
2. **Doze over a night** (AC-8): not measurable before the live pass; the feed's age line covers whatever the phone allows.

## Reuse and skips

| New piece | Rung | Where |
| --- | --- | --- |
| Hidden web view as the only Bandcamp client | already in this codebase | the spike, `docs/tech/decisions.md` |
| Adapters and their schemas | already in this codebase, ported | `src/host/*`, fixtures reused in place |
| Feed orders, filters, walk; collection reads and orders | already in this codebase, ported | `src/feed`, `src/rail`, `src/collection` |
| Pacer | already in this codebase, reduced | `src/scheduler/config.ts` numbers; one mutex instead of a lease, since one process holds it |
| Playback, notification, lock screen, car | platform | Media3 `MediaLibraryService`, `CommandButton` |
| Background refresh | platform | WorkManager |
| Storage | platform | Room, DataStore |
| JSON parsing | installed with Kotlin's toolchain plugin | kotlinx.serialization |
| Image loading and cache | new dependency | Coil: a hand-written loader would be more code than the dependency. |
| Scrubber | platform | Material 3 wavy progress, with slider semantics added |
| Playlists, top three, export/import | new code | No platform equivalent; export is one JSON file through the system's file picker (`ActivityResultContracts.CreateDocument`). |

Left out on purpose:
- A Kotlin port of the scheduler's queue, lease and per-kind priorities: one process and one mutex do the job.
- A stream-URL cache: the URLs expire.
- Any server.
- Recommendations.
- A crash reporter.
- Light theme.
