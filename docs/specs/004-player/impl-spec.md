# 004 The player, impl spec

## Surfaces and tracks

- **Host page** (feed): the takeover listener, the run builder, the bar with its drawers, the now-playing mark, the Queue control per card, the spacer, the stream and wishlist adapters, the pause-on-host-audio watcher (every bandcamp.com page).
- **Background**: the first service worker. Owns the offscreen document, the player record, the message bus (three ports and two messages), the seen write from playback, media metadata. Makes no Bandcamp request.
- **Offscreen document**: one `<audio>`, Media Session, position ticks. Holds stream URLs in memory only.
- **Popup**: a mini player row (art, title, artist, play/pause) when something is loaded.
- **Server**: none.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | Feed for everything visible and every request. Every `https://*.bandcamp.com/*` page for the pause-on-host-audio watcher only. |
| Selectors | Existing: `ol#story-list`, story cards (`stories()`), `.tralbum-art-container`, `body > audio`, `.story-innards.track_play_hilite.playing`. New: `.story-innards[data-trackid]` (the featured track id for album stories); `.tralbum-wrapper-collect-controls .collect-item` (the card's wishlist block; class `wishlisted` toggled by Bandcamp's own code) and its `ul` (the Queue control is appended as a Bandpass `li`); `#pgBd` (the spacer's parent). Taken over: click on `.tralbum-art-container` inside `ol#story-list`, capture phase on the list, `preventDefault` and `stopImmediatePropagation`, listener removed on switch-off. Bandcamp binds its own handler through `playerview._sleepyhead` → `_setup_aux_controls` (global_foot2 bundle, probe 2026-09-08). Sidebar (AC-20): `#new-releases-vm` and its `li.new-release.collection-item-container[data-itemtype][data-tralbumid][data-item-json]` tiles (`band_id`, `item_art_id`, `item_url`, `is_following` read from the json; `data-trackid` the featured track; `.collection-item-art-container` the art with `.play-button` inside `a.track_play_auxiliary`, a jQuery click; `.preview button` the Preview; `.collect-item` the wishlist block). Taken over: click on `.play-button, a.track_play_auxiliary` and on `.preview button` inside the block, capture phase on the block. Bandcamp shows four tiles and hides the rest by stylesheet until "show more"; `isShown` reads the computed display. |
| Page data | `track_list[]` (`streaming_url["mp3-128"]` for the page's tracks; read at play time only, never stored, and only as a fallback when the release call fails), `fan_info.fan_id`, `item_lookup` (wishlisted state), `feed.following_bands` (the Follow pill's state at load; 002's projection already carries it). |
| Endpoints | `GET /api/mobile/24/tralbum_details` (existing door; a new projection `streamsOf(raw)` → `{tracks[{id, num, title, duration, streamable, url}]}` returned to the caller and never cached: `projectRelease` stays URL-free). `POST /collect_item_cb` and `POST /uncollect_item_cb`, form-encoded `fan_id, item_id, item_type, band_id` (+`ref_username` omitted: it is the collection page's referrer), with Bandcamp's crumb protocol replayed: the crumb for the path is read from `meta#js-crumbs-data[data-crumbs]` at call time and sent as `crumb=<value>`; on `{error: "invalid_crumb", crumb}` (400 or 403) the post is repeated once with the fresh crumb; the value lives in a local for that call. Observed live 2026-09-08: without a crumb the answer is 400 with a `null` body. `POST /fan_follow_band_cb`, form-encoded `fan_id, band_id, action` (`follow` or `unfollow`), same crumb protocol (key `fan_follow_band_cb`), answer `{ok, is_following}` (reference, observed 2026-09-08 in Bandcamp's own bundle; the first live round trip is the person's first press). `POST /cart/cb` form-encoded `req=add, local_id, item_type, item_id, unit_price, quantity=1, band_id, cart_length, is_cardable, sync_num, req_id` (no client id, no crumb, no recaptcha: observed live 2026-09-08 from the wishlist page, `research/wishlist/WISHLIST_REFERENCE.md`), answer `{req, id, …cart summary}`; the price is the release call's `price` (verified equal to the item page's minimum for name-your-price) and the tracks' own `price`. |
| Free-play limit | `tralbum_details` carries `streaming_limit` (3 on the fixture); Bandcamp's own player refuses a track past it. Bandpass counts its own plays per track in the player record (local) and skips a track at the limit with a word, the way Bandcamp's player does; it never sends Bandcamp's play statistics. |
| Rate | Per play: one release call (or none, when the release is already in the 002 cache and only the stream is needed: the stream is always fetched fresh, so one call per item reached, two on a retry). A 15-track album reached by the run is one call, not fifteen. Auto-advance is bounded by the run (at most the loaded cards, at most `renderCap`) and never runs beside the scheduler's request: play-time fetches take the executor's lease like the walk does, so one Bandpass request is in flight, ever. Wishlist: one post per press, two with the crumb retry. Streams: `<audio src>` loads Bandcamp's signed `stream_redirect` on bandcamp.com and follows it to `*.bcbits.com`; no host permission needed for either. |
| When it breaks | Art container renamed: no takeover, Bandcamp's player plays, bar never mounts, popup still answers. Sidebar block or tile attributes renamed: tiles play through Bandcamp again, nothing else changes; `sidebar.test.ts` is what turns red. `tralbum_details` shape change: `shape` failure, item skipped with a word, run continues. Stream 4xx/5xx: retried once (fresh URL), then skipped. `collect_item_cb` shape or crumb protocol change: heart returns to its previous state with a note; card untouched. `fan_follow_band_cb` likewise: the pill keeps its state with a note. Audio elements: every `body > audio` outside a `bes-` container is Bandcamp's (the feed has one, album pages two) and is watched; an element inside another extension's container is not. Offscreen document unavailable (`chrome.offscreen` missing): the bar mounts with a note and no play; nothing thrown. |
| Fixtures | Existing `tralbum-details.json` (already has `tracks[]`; `streaming_url` removed by redaction, so the stream projection test injects a placeholder URL and asserts it never reaches storage). New: `collect-item.json` (the `{ok}` answer and the `invalid_crumb` answer with `crumb: "c"`), hand-written from the live probe with the crumb placeholdered; `follow-band.json` (`{ok, is_following}` both ways, the challenge, a refusal), hand-written from the reference. `feed.html` already carries `.collect-item`, `.tralbum-art-container[data-trackid]` and `#pgBd`. `fixtures.test.ts` lists the folder with `readdirSync`. |

## Data and sync

Storage keys, `chrome.storage.local`, zod-validated on read. **Local-only forever**, like 003's stores.

- `player`: `{ version: 1, run: { items: RunItem[], cursor: number } | null, queue: QueueItem[], current: Current | null, position: number, playing: boolean, drawer: "none"|"queue"|"album", updatedAt }`.
  - `RunItem = { key, type: "a"|"t", id, bandId, featuredTrackId, title, artist, artId, duration? }` (the card's own metadata, read from the walk store and page data at run time; no URL field exists in the type).
  - `QueueItem = { trackId, albumId, bandId, title, artist, artId, duration, num }`.
  - `Current = { trackId, albumId, bandId, storyKey, title, artist, album, artId, duration, num, tracks: QueueItem[] /* the release, for the drawer and continuation */ }`.
  - Caps: run 800 items (the render cap), queue 200, `tracks` 100. Written on pause, end, track change, every ten seconds while playing, and on offscreen teardown.
- `settings`, `seen:<fanId>` and the 003 stores unchanged. Seen is written by the worker when the offscreen document reports ten cumulative seconds.

Never stored: stream URLs, crumbs, art URLs (art ids only; URLs are built at render by the adapter as `https://f4.bcbits.com/img/a<artId>_<size>.jpg`), item URLs (built at click from ids: `https://bandcamp.com/EmbeddedPlayer`? no: the release link is `tralbum_details`' `bandcamp_url`, kept only in `Current` memory, never stored). Nothing synced.

## Permissions

- `offscreen`: the one API that hosts audio outside a page. Justified by the "playback survives navigation" decision.
- A background service worker: required to call `chrome.offscreen`. Does no Bandcamp request.
- `minimum_chrome_version` 116: `chrome.runtime.getContexts` is the race-free existence check for the offscreen document.
- CSP `extension_pages`: `script-src 'self'; object-src 'self'; media-src https://*.bcbits.com https://bandcamp.com; img-src https://*.bcbits.com; connect-src https://bandcamp.com; frame-src 'none'`. Audio only from Bandcamp's own signed `stream_redirect` (what the release call hands out) and the CDN it redirects to (every hop of a media redirect must be allowed); images only from Bandcamp's image host; no frames.
- No `commands`, no host permission for `bcbits.com`, the offscreen page is not web-accessible, `externally_connectable` stays absent. `manifest.expected.json` changes by exactly these lines.

## Interfaces

**Message schemas** (`src/messages.ts`, zod, validated on both ends; the popup keeps `PageStateRequest`):

- Ports, all named and validated by name and `sender.url` (`bandpass/feed` from the apex feed page only; `bandpass/host` from any bandcamp.com page, carrying `hostPlaying` and nothing else, never counted as a feed tab):
  - `bandpass/feed` (content script ↔ worker): content → worker `{type:"play", run, cursor, stream: Stream}`, `{type:"stream", forTrackId, stream}` (answering a `needStream`), `{type:"command", command: "pause"|"resume"|"next"|"prev"|"seek"|"queue"|"dequeue"|"clear"|"shuffle"|"playQueued"|"playTrack", ...}`, `{type:"hostPlaying"}`; worker → content `{type:"state", state: PlayerView}` (4 Hz while playing: position only; full on change), `{type:"needStream", trackId, albumId, bandId, type}` (asked of the feed tab; if none is open the worker marks the item "needs the feed").
  - `bandpass/offscreen` (worker ↔ offscreen): worker → `{type:"load", stream: Stream, startAt, autoplay, metadata}`, `{type:"pause"|"resume"|"seek", ...}`, `{type:"unload"}`; offscreen → `{type:"tick", position, buffered, duration}`, `{type:"ended"}`, `{type:"error", kind}`, `{type:"played10s"}`, `{type:"mediaKey", command}`.
  - `bandpass/popup` (popup ↔ worker): `{type:"subscribe"}` → `{type:"state", state: PopupView}` (no URLs by type), `{type:"command", command:"pause"|"resume"}`.
- `Stream = { trackId, url }` (the url is Bandcamp's signed `stream_redirect` or a `*.bcbits.com` address, by schema) exists only in the `feed` and `offscreen` port schemas and in the worker's memory for the current stretch (a stale url fails at play and is refetched once); `PlayerView` and `PopupView` have no URL field.
- Every handler checks `sender.id === browser.runtime.id`; the offscreen port additionally requires `sender.url` to be the offscreen page; the popup port requires the popup page. Unknown types are dropped.

**Worker** (`entrypoints/background.ts` → `src/worker/player.ts`): holds the player record in memory mirrored to storage on the cadence above; ensures the offscreen document with `getContexts` and a single in-flight `createDocument` promise; closes it on switch-off and stop (a paused document costs little, and an idle close would need the `alarms` permission, which 004 does not add); routes commands; on `ended` advances the run (queue first, then run cursor; album items expand via a `needStream` to the feed tab which answers with the release's tracks and the first stream); writes seen on `played10s`; forwards `mediaKey` to the same command path.

**2026-11-10, album runs on the feed (the person):** the feed's runs (story list, new-release tiles, recommendations) are `expand` runs marked `featured`: each card starts on its featured track (`startOf` in the worker; grid runs still start at track 1), the album's rest is queued after it (`queueRest`), `runStep` drops that rest and moves a card, and `needItem` carries `inAlbum` so the page answers a track card with its album (`PlayerClient.inAlbum`: one more release call; a single stays itself). The `expand` command, the worker's `albumOpen` and `QueueItem.auto` are gone: the album drawer is a view and queues nothing. Digits 1 to 9 send `playTrack` for that track of the current album.

**Offscreen** (`entrypoints/offscreen/index.html` + `src/offscreen/audio.ts`): one `<audio preload="auto">`; `load` sets `src`, seeks, plays if asked; ticks every 250 ms while playing; cumulative ten-second counter per load; `navigator.mediaSession` metadata (art URL built from the art id) and action handlers → `mediaKey`; clears metadata on unload.

**Adapters** (`src/host/`):
- `feed.ts`: `featuredTrackId` on `StoryCard`; `collectBlock(card)`; `pageBody()`.
- `streams.ts`: `fetchStreams(type, id, bandId)` → `{tracks[{id, num, title, duration, streamable, url}], releaseUrl}` from `tralbum_details`, never cached; `projectRelease` untouched.
- `crumb.ts`: `readCrumb(doc, path)` and `crumbPost(path, form, schema, doc)`, Bandcamp's crumb protocol once, shared by every fan callback; the crumb is a local of the call.
- `wishlist.ts`: `setWishlisted(item, on)` over `crumbPost`; `reflectWishlisted(card, on)` toggles the `wishlisted` class on `.collect-item`.
- `follow.ts`: `setFollowing({fanId, bandId}, on)` over `crumbPost`, resolving to Bandcamp's `is_following`.
- `cart.ts` (2026-09-08 evening): `addToCart({itemType, itemId, bandId, unitPrice})` → the cart line's id; `formatMoney`. `streams.ts` carries `price`, `currency`, `purchasable` and each track's `price` into `Current` (`releaseType`, `price`, `currency`, `purchasable`; `QueueItem.price`).
- `takeover.ts`: `interceptPlay(list, onPlay)`: capture-phase click on the list; matches `.tralbum-art-container` within a story card; `preventDefault` + `stopImmediatePropagation`; returns the remover. `interceptSidebarPlay(block, onPlay(tile, "play" | "preview"))`, the same on the sidebar block. `pauseHostAudio(doc)`.
- `feed.ts` (AC-20): `findNewReleases(root)`, `newReleases(root)` → `StoryCard[]` for the tiles (fan fields empty, `collectList` null, `following` from the json), `isShown(el)`.
- `player.ts` (existing): `observePlayback` gains a `onStart` callback (the host audio began playing) for AC-3 and an `enabled()` gate for AC-15.

**Feed** (`src/player/`): `run.ts` (pure: build the run from cards, next/prev with the queue), `bar.ts` (mount: fixed host, spacer in `#pgBd`, `RailView`-style props function, live region, focus management), `PlayerView.ts` (kit `PlayerBar` + drawers with the new props), `queueControl.ts` (per-card `li` host), `nowPlaying.ts` (mark in the art-marks row), `client.ts` (the feed port: sends play/commands, answers `needStream` through `fetchStreams` under the scheduler lease, receives state; `play(card, source)` builds the run from the cards handed over, the story list by default; `lookup(key)` finds a card among stories and tiles). The art marks take a `tiles()` dependency and put the playing cover on a tile without enqueueing anything for it.

**Popup**: `MiniPlayer.tsx` row above the status lines; `describePlayer(view)`.

**Kit changes** (logged in `design/decisions.md`): `PlayerBar` gains `note`, `busy`, `wishlistPending`, `restored`, `onOpenTrack`, 44 px hit boxes, `aria-expanded` on pills; `Scrubber` gains a visible focus ring; `QueueDrawer` rows and `AlbumDrawer` rows become buttons with always-visible remove; new `NowPlaying` chip and `QueueButton` in `FeedMarks`; new `MiniPlayer` for the popup. 2026-09-08 evening, player tweaks: one track per card in the worker (`advance` no longer steps through a release; a queued track whose stream is held plays from memory); the record and view gain `history` (last twenty kept, five shown) and `upcoming` (run cards after the cursor, twenty at most); commands `skipRun` and `playRun`; `clear` truncates the run after the cursor; `QueueDrawer` takes `history`, `current`, `upcoming`, `onPlayUpcoming`, `onSkipUpcoming`; `PlayerBar`'s Queue pill is always there; `AlbumDrawer` hides "Wishlist album" without a handler and takes `currency`, `inCartIds`, `cartPendingId`, `onCartTrack` with a cart button per priced row; `PlayerBar` takes `cartLabel`, `inCart`, `cartPending`, `onCart`, and its follow is an `IconFollow` button; new glyphs `IconCart`, `IconFollow`; `theme.money`. 2026-09-08 evening, geometry: the bar's host is placed by `storyColumn()` (the story list's measured rect, or the design's 975/645 geometry) at 1.2 × the column's width, centred and clamped, re-measured on resize; the kit renders with `fixed: false`, its title block flexes, and `QueueDrawer`/`AlbumDrawer` take `columns: 1, maxHeight: 352`. 2026-09-08, follow: `PlayerBar` gains `following`, `followPending`, `onFollow` (a pressed-state pill after the heart, named "Follow <artist>"); `AlbumDrawer` gains the same three (a button before "Wishlist album").

## Failure modes

- No feed tab when a stream is needed (restart resume from the popup, or the run reaching an album while the person is on another page): the worker pauses at the boundary with `needsFeed`; the popup reads "Open the feed to resume"; the next feed load answers the pending `needStream`.
- Stream fails (`error` from the audio element): worker asks once more (fresh URL), then skips with `note: "Skipped: could not stream <n>"` counted, never the title in a log.
- `tralbum_details` says not streamable: skipped with the announcement.
- Bandcamp's audio starts: the content script sends `hostPlaying`; the worker pauses; the bar shows paused.
- Offscreen document killed (Chrome reclaims it): the worker re-creates it on the next command and reloads from the record at the saved position, paused.
- Worker terminated: the record is in storage; ports reconnect from the content script (`onDisconnect` → reconnect with backoff); the offscreen document keeps playing on its own and re-announces state when the worker returns.
- Two feed tabs: both show state; commands are idempotent; `needStream` goes to the most recent sender.
- Wishlist 403 without a crumb protocol answer, or `{ok:false}`: heart reverts, note "Could not change the wishlist".
- Follow likewise: the pill keeps its state, note "Could not follow this artist" or "Could not unfollow this artist".
- Switch-off mid-play: `unload`, `closeDocument`, listener removal, hosts removed; the record stays with `playing: false`.

## Edge cases

- Play on a card whose item is already current: toggles pause/resume, no new run.
- Album story with a featured track not first: the run item expands to the release from that track; earlier tracks are skipped for this item.
- Queue an item already in the run: it plays next and is not replayed when the run reaches it (skipped as already played in this run; a queued track carries its own story key so the played set matches the run's).
- Previous while a queued track plays returns to the interrupted release before walking back; the rest of the queue stays queued and plays after.
- New only hides the playing card: the now-playing mark hides with it; playback continues; the bar still shows it.
- Rebuild while playing: the run is untouched; the curtain sits under the bar.
- Card removed by Bandcamp's refill: the run keeps the item (it has its metadata); the mark reappears if the card comes back.
- Track shorter than the seen threshold (three seconds since 2026-09-09, ten before): never seen.

## Constitution check

- DEV-1: one worker, one offscreen page, three ports, one store; no abstraction beyond what the ports need.
- DEV-2: this document is what is built.
- QUAL-1, QUAL-3: every AC has a test named first in `tasks.md`.
- QUAL-4: `docs/usability/004-player.md`.
- SEC-1: link and art URLs built from ids by the adapter and asserted against `https://*.bandcamp.com` / `https://*.bcbits.com`; every message validated by schema; nothing from the page reaches an `href` unbuilt.
- SEC-2: not applicable.
- DATA-1: shapes above.
- BP-1 (as amended): one named takeover, listener removed on switch-off, Bandcamp's control works on the first click after; every other control untouched; a spacer instead of a padding change.
- BP-3: cookies never read; the crumb is a local; stream URLs never stored or broadcast; the worker and offscreen page make no Bandcamp request.
- BP-4: five adapter additions with fixture tests own every selector and call.
- BP-5: `offscreen`, the worker, the version floor and one CSP line, each justified.
- BP-6: no title, artist, URL or crumb in a log line; popup shows only what the person is playing.
- BP-7: everything local; the record is declared never-synced.
- BP-8: record in storage on a stated cadence; audio in the offscreen document; no timers in the worker beyond the idle close (an alarm).
- BP-9: kit components from the mirror; every kit change logged.

`GATE: PASS`
