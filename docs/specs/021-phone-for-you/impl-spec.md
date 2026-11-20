# 021 For you and Not for me on the phone, implementation spec

Status: reviewed 2026-11-19 (tech lead), findings folded in and listed at the end; written on the reviewed feature spec. Nothing is built. The what is in `feature-spec.md`.

## Constitution gate

Read fresh against `docs/constitution/principles.md`, on the reviewed feature spec, with 018's app readings ("The principles, read for an app").

| Principle | Result | Evidence |
| --- | --- | --- |
| DEV-1 (MUST) | compliant | No new route, no new dependency, no background job. Reuse and skips, below, runs each new piece down the ladder; orders, a range, Purchasable, a hidden-items screen, the car tab and the feed's swipe are named as left out. |
| DEV-2 (MUST) | compliant | The four amendments to 006 and 018 are tasks that land with the code (Specs this amends). |
| DEV-3 (SHOULD) | compliant | Room, DataStore, Material 3's `SwipeToDismissBox`, `HttpURLConnection`, pandas and pyarrow: all already in use. |
| QUAL-1 (MUST) | compliant | Every AC has a task with a named test in `tasks.md`. |
| QUAL-2 (SHOULD) | compliant | The list's view and the set's merge are pure functions; the stores and the sync carry the side effects. |
| QUAL-3 (MUST) | compliant | Each task names the failing test it starts with. |
| QUAL-4 (SHOULD) | **flag, justified** | As 018: the live pass runs on the Pixel 9 through adb, by the lead; `usability-tester` drives Chrome only. Scenarios in `docs/usability/021-phone-for-you.md`. |
| SEC-1 (MUST) | compliant | The list and the set are parsed against a shape at the boundary; words are drawn by Compose as text, cleaned of `\p{C}` and cut; ids are whole numbers; a cover's address is built in the app (AC-5, AC-19). On the server no input reaches a shell or a query: the nightly reads the archive read-only. |
| SEC-2 (MUST) | compliant | Both routes take the fan from the token (`server/main.mjs`, unchanged). The phone also refuses a list whose `fan_id` is not the connected fan, and a set that belongs to another fan (AC-5, AC-15). |
| DATA-1 (SHOULD) | compliant | Data and sync, below. |
| BP-1 (MUST) | compliant (app reading) | The app changes nothing on bandcamp.com; its one write here is a heart the person pressed. Disconnect and Clear are the two switches (feature spec, Switched off). A failure stays in its screen or in the Sync line. |
| BP-3 (MUST) | compliant, **on a reading the person confirmed 2026-11-19** (feature spec, answer 9) | Nothing of the session is sent: the two calls are native, with no cookie store, to our own server (AC-18). What the phone sends is what BP-3 names: the person's own lists and plays by id. The reading: the archive is "never served from one fan to another", and this spec serves an album's own catalogue fields, read from that archive, inside a fan's own list. No fan's purchases, name or page reach anyone; the security review read it as inside the principle with AC-16's guards. BP-3's text is not edited. |
| BP-4 (MUST) | compliant | No new Bandcamp endpoint. One adapter change, `bandcamp/Summary` reading `band_id`, with an assertion on the shared `collection-summary.json` fixture. Feature code builds no Bandcamp URL; covers go through `TrackRef.artUrl`. |
| BP-5 (MUST) | compliant | No permission added (Permissions, below). Nothing loads code at runtime. |
| BP-6 (MUST) | compliant | Phone logs: outcomes and counts. The nightly's new log line is a count per fan; the words never pass through `log()` and the join's errors carry ids (AC-16). The play's origin is a constant matched by the server's own pattern, which a title cannot pass. |
| BP-7 (SHOULD) | compliant | A hide is written locally first and shows at once; the kept list draws offline; a sync failure is the Sync line's pending count (AC-4, AC-9). |
| BP-8 (SHOULD) | compliant | The list, the set, the filters and the fetch limit are stored (Room, DataStore); nothing here needs a timer. |
| BP-9 (SHOULD) | **flag, justified** | No Tide frame exists for this screen, the swipe or the Home card. It is built from frames 01, 05 and 06 with Tide's tokens and no new token or icon; the build logs one entry in `design/decisions.md` with Design system impact (task U6). |
| Background work | compliant | This spec adds no Bandcamp call the person did not press, and none in the background. The list fetch is to our own server: one conditional GET a minute at most, one an hour from background triggers. |

**GATE: PASS**

## Shape

```
android/app/src/main/java/dev/bandpass/
  sync/Sync.kt        Wire: the negatives body and answer, the list; Server: negatives(), recs(); HeardSync: two more parts
  data/Db.kt          Room 6: rec, negative; mine.bandId; listen.origin
  data/Negatives.kt   the set: hide, restore, clear, the merge (new)
  feed/Recs.kt        the list's view: what is drawn, the filters, the counts (new, pure)
  feed/Ranking.kt     Facts.hidden
  MainActivity.kt     the foryou route; Home's unheard count, covers and Play the feed leave hidden items out
  play/               TrackRef.origin through the queue to the listen row
  ui/Recs.kt          RecRow, RecList, the sheet (new)
  ui/Feed.kt          the row and the sheet's pieces made internal; the Hidden line
  ui/Screens.kt       the Home card
ml/dataset/build.py   one more part: words
ml/local/recs.py      predict joins the words into each fan's list
tests/fixtures/phone-wire.json   negatives, a play with an origin, a list
```

No change to `server/*.mjs`: `GET /recs` serves the file as written and `POST /sync/negatives` is slice D's. No change to the extension's code: one test.

## Surfaces and tracks

| Track | What |
| --- | --- |
| **Server** (the nightly) | The `words` part in the dataset's parse; the join in `predict`. S1 to S4. |
| **Android: Data and Sync** | Room 6, the set, the two sync parts, the list's fetch. D1 to D6. |
| **Android: Play** | A play's origin. P1. |
| **Android: UI** | The row and list, the screen and sheet, the swipe, the Home card, the feed's Hidden line. U1 to U6. |
| **Extension** | One schema test on the shared fixture. E1. |

The server's track ships first: until a night has run with it, the list has no words and the phone reads "No list yet."

*Changed by 020, 2026-11-19:* the words part gains rows with `src` `track`, an album named by a track bought on its own (the title from that row's `album_title`, the lead track that track). `words()` in `ml/local/recs.py` takes a release's own answer, then a page's, then a track's, so an album that had no words now has them and one that had them keeps them. A track with no album has its own part, `singles`, which this list does not read.

## Host page dependencies

The app has no page. This is its contract with bandcamp.com for this feature.

| Field | |
| --- | --- |
| Pages | None. |
| Selectors | None. |
| Endpoints | No new one. Used as today, each on a press: `GET /api/mobile/24/tralbum_details` (`bandcamp/Releases`: a play at load time through `play/Resolver`, an open album, Add to queue); the wishlist write (`bandcamp/Wishlist` through `play/Hearts`). Changed: `GET /api/fan/2/collection_summary` (`bandcamp/Summary`) also reads `tralbum_lookup[key].band_id`, optional and nullable, as `src/host/collection.ts:10` does; the call itself is the feed refresh's, unchanged. |
| Page data | None. |
| Images | Covers from `f4.bcbits.com` by art id through `TrackRef.artUrl`, loaded by Coil for rows on screen and three on the Home card; outside the pacer, with no cookie, as the feed's rows. |
| Rate | Opening, scrolling, filtering, hiding: 0 calls. A play: 1 `tralbum_details` for the track that starts, at the press pace, then 1 per track as the player reaches it (and for the one it preloads), as the feed's queue; queuing 200 lead tracks costs nothing because each carries its track id. Add to queue: 1 when the release is not cached. A heart: 1 write. Nothing in the background. The artist page's Play all is capped at 20 because it reads a release per row to find its lead; this list has no such read, so it has no cap. |
| When it breaks | 018's states, unchanged: "Couldn't play this track · Retry", "Couldn't update your wishlist · Retry", "Bandcamp changed something". A summary without `band_id` leaves every band unknown and New to me keeps everything it is given, its count showing so; `AdaptersTest` on `collection-summary.json` catches the field first. |

## Data and sync

### The list file (server)

`<data>/recs/<fanId>.json`, written by `ml/local/recs.py predict`. Fields added to an item, each only when known:

```json
{ "album_id": 100, "band_id": 7, "score": 0.91, "rank": 1, "reasons": ["bought by fans who buy what you buy"], "new": false, "age_days": 412.0,
  "title": "…", "artist": "…", "art_id": 55, "track_id": 5 }
```

`band_id` is filled from the words when the graph had none. `title` and `artist` are cut to 200 characters. The file's other fields (`built_at`, `fan_id`, `served`, `eval`) are unchanged. About 100 bytes more an item: 200 items stay under 60 KB.

### The words part (server, and the Mac's own night)

- **Why a part of its own.** Measured on the Mac's parts, 2026-11-19: the archive holds a release's own answer for 2,332 albums, and 2 of the 200 albums in the person's list are among them. A release answer cannot name the list; the pages that listed the album can.
- **Where.** `parse_chunk` in `ml/dataset/build.py` writes one more table per chunk, `parts/words/cNNNNNN.parquet`: `rid, album_id, band_id, title, artist, art_id, track_id, src`. It is a part, not a release table: `release()` reads its tables by name and never this one, so a release stays free of text and the release checks are untouched. `title` and `artist` join `TEXT`, the columns the numeric coercion skips (`src` is there already). The band and the lead track ride in the same row though `coll` and `details` hold them too: one row, one join, and no change to a release's schema.
- **From.** `tralbum_details` answers of type `a` (`id`, `band.band_id`, `title`, `tralbum_artist`, `art_id`, `featured_track_id`; `src` `details`), and album items of `collection_items` and `wishlist_items` (`tralbum_id`, `band_id`, `item_title`, `band_name`, `item_art_id`, `featured_track`; `src` `page`, the word the `tracks` part uses). An item with `is_private` or `hidden` true is skipped, though the upload already drops them (006 AC-3). The page's `fan_id` is not read into the row. One row per album and source per chunk, the highest `rid`.
- **Sealed chunks.** A chunk is parsed again when it is sealed but its `words` file is missing, so the first night after the change re-parses the archive once and later nights parse the new tail only. `parse_chunk` writes a file for every table even when empty, so this ends. Because a re-parse rewrites every table of a chunk that was already good, `parse_chunk` writes each file to a temporary name and renames it, as `_predict_one` does with a list.
- **The join.** `predict` scores every listed fan first, then reads the words once for the union of their albums: `$BANDPASS_DATA/dataset/parts/words` (the same folder on the server and the Mac), a pyarrow filter on `album_id`, `details` over `page`, then the highest `rid`. Each list is then written through one function with a closed key list: a key outside it raises, with the key's name and no value. A missing or unreadable words folder is logged by class and the lists are written as before.
- **Logs.** One line a fan: `words for 187 of 200`. The words are never passed to `log()`, and the join catches its own errors and logs the album id and the exception's class.
- **Cost, not measured.** `parts/coll` is 1.3 GB over 437 chunks on the Mac; the words part is one row per album per chunk of that, two strings each, so hundreds of megabytes is the guess. S4 measures it, the re-parse and the join on the server (AC-17).

### Room 6 (one auto-migration from 5)

| Table | Shape | |
| --- | --- | --- |
| `rec` (new) | `rank` PK, `albumId`, `bandId`, `title`, `artist`, `artId`, `trackId`, `reason`, `isNew` | The kept list, drawable or not, as parsed and cleaned. Replaced whole in one transaction on a 200. Emptied by Disconnect. |
| `negative` (new) | `kind` (`item` or `fan`), `id`, `mine`, `seen`; PK (`kind`, `id`) | The set and what the server has seen, in one table. |
| `mine` | + `bandId` INTEGER default 0 | The band per owned or wished key, from the summary; 0 until the next refresh replaces the table. |
| `listen` | + `origin` TEXT, nullable | The list a play came from. |

`SchemaTest` keeps its rule: no column that could hold a cookie, crumb or URL. The checked-in schema JSON for version 6 is generated by the build.

### The set, as two flags

`mine`: the entry is in the phone's set. `seen`: the server's set held it at the last answer.

| `mine` | `seen` | Means | Sent as |
| --- | --- | --- | --- |
| 1 | 0 | hidden here, not yet sent | add |
| 1 | 1 | in both | nothing |
| 0 | 1 | restored or cleared here, not yet sent | remove |
| 0 | 0 | restored here before the server was known to hold it | nothing; the next merge deletes it, or makes it a removal when the server's set holds it |

- **Hide:** upsert `mine = 1`. **Undo and Clear:** `mine = 0`, the row kept. So a removal exists only as a row the person restored or cleared (AC-14), and a wiped or rebuilt table holds no removal at all.
- **A request** carries at most 5,000 entries (the server's `MAX_MARKS`): adds first, then removes, repeated in the same sync until none waits, at most 10 rounds.
- **The merge**, on an answer with a `set`, needs no snapshot and runs in one transaction. For each entry in the set: a row with `mine = 0` becomes `seen = 1` (a removal to send: this is the hide that went up and was undone while the request was out); a row with `mine = 1` becomes `seen = 1`; no row, insert `1, 1`. For each row not in the set: one with `seen = 1` is deleted (removed elsewhere, or the removal just sent landed); one with `0, 0` is deleted; one with `1, 0` stays (hidden here while the request was out, or not sent yet). An answer without a set (`{seq}` alone) changes nothing.
- **Shape of the answer:** `seq` a whole number; `set`, when present, at most 20,000 entries, each `["item", key]` with the item-key pattern or `["fan", digits]`. Anything else: the answer is of another shape and nothing is written.
- **Whose set.** `negativesFan` in DataStore is set to the connected fan at the first hide, or at the first sync of a set nobody has claimed. The negatives part runs only when it equals `SyncState.fanId`; otherwise it sends and merges nothing, sets `negOther` on the standing, and the Sync line reads "This phone's Not for me list belongs to another Bandcamp account." A set with no rows at all passes to whoever connects next; one that still holds rows, removals waiting included, stays its fan's (as built: a Clear does not unset it, because its removals are still that fan's to send). This is beside the existing guard on the logged-in Bandcamp fan (006 AC-11).
- **Disconnect** leaves the table alone: both flags stay, so a Clear or restore not yet sent goes up after the next connect as the same fan, and `SyncState` (with `negSeq`) goes as today. A later answer whose set lacks entries the phone had seen there removes them on the phone, as for any removal elsewhere.
- **As reviewed in code.** `hide` answers `Hid.Done`, `Full` or `NotYours`; a set that holds any row belongs to the fan on record and to nobody when none is on record; `clear(connected)` made as another fan deletes the rows instead of turning them into removals.
- **Caps:** 10,000 `item` rows and 10,000 `fan` rows with `mine = 1`, the extension's `NEGATIVES_CAP` of each kind (`src/recommend/stores.ts:44`), which together are the server's 20,000. A hide past it is refused in the store and the screen says so.
- **What reads it:** `Negatives.items(): Flow<Set<String>>` (the `item` ids with `mine = 1`) feeds the list's view and the feed's `Facts.hidden`; `Negatives.count(): Flow<Int>` (every row with `mine = 1`) is the Hidden line; `Negatives.waiting()` adds to the Sync line's "N changes waiting".

### The sync (`sync/Sync.kt`)

- `Server` gains `negatives(token, since, add, remove): Answer<NegPage>` and `recs(token, tag): Answer<RecsAnswer>`, where `RecsAnswer` is `Fresh(tag, list)`, `Same` or `None`. `HttpServer.call` already has no cookie store and follows no redirect; it gains a GET with `If-None-Match`, reads `ETag`, maps 304 and 404, and takes a byte cap per call (1 MB for the list).
- `HeardSync.once` runs, after the heard record and apart from it: **negatives, playlists, plays, the list**. Today the loop over the parts returns at the first one that fails (`Sync.kt:283`), so one fault would hold back everything after it. It changes: every part runs, each saving its own progress; an unreachable part sets the error and the sync's outcome and the next part still runs; only a refused token stops the run, since every part would be refused.
- `SyncState` gains `negSeq` (0 until the first answer; `since` is always sent), `negOther`, `recsTag`, `recsBuiltAt`, `recsTriedAt` and `recsStanding` (`null`, `none` or `unreachable`). They live exactly while a token does.
- **When the list is asked for:** inside a sync, when `recsTriedAt` is over an hour old; and from the screen's open and its Retry, through `HeardSync.list()`, when `recsTriedAt` is over a minute old. `list()` takes the sync's own lock, so a running sync's later save cannot put an older `recsTriedAt` back. `recsTriedAt` is stored before the request, so the limit holds across a restart and a 429 can never be met.
- **Triggers** are the sync's own (app front, the refresh job's end, a play logged), plus one `syncNow` when the notice of a hide closes and after a Clear.
- **The list at the boundary** (`Wire.recs`): an object with `items`, at most 200, and `fan_id` equal to the connected fan; an item needs a positive `album_id`; `band_id`, `art_id` and `track_id` are positive whole numbers or absent; `title`, `artist` strings; `reasons` at most 5 strings, the first kept; `new` a boolean; unknown keys ignored. Words go through one cleaner (`\p{C}` removed, which covers control, direction and zero-width characters; whitespace runs folded to a space; 200 characters, a reason 120). Anything else drops the whole answer.
- **Never sent:** cookies, crumbs, stream addresses, page HTML; a title, artist or reason; the feed, the queue, the filters chosen. The negatives body is `since`, `add`, `remove` and nothing else.

### Settings (DataStore)

`recsSelection` (`unheardOnly`, `newToMe`, `newOnly`, as JSON, like `selection`) and `negativesFan`.

### Conflicts

None beyond 006's: the server's set is the truth after each answer, less what the person did while it was out.

## Permissions

None added. `INTERNET` is held; `POST_NOTIFICATIONS` is already asked for by `startQueue`. The extension's manifests do not change.

## Interfaces

### The pieces 020 reuses

- `data/Db.kt`: `RecRow(rank, albumId, bandId, title, artist, artId, trackId, reason, isNew)`, the Room row and the row every list hands over (as built: one type, with its place in the list), with `key = "a$albumId"` and `drawable`.
- `feed/Recs.kt`: `Recs.view(rows, selection: RecSelection, facts: RecFacts): RecView` (the rows shown, `total`, `drawable`, the three counts, and which empty state applies) and `Recs.standing(state, drawable, now): RecStanding` (the note, whether there is a list to draw, Retry, loading).
- `ui/Recs.kt`: `RecList(RecsState(heading, standing, view, selection, hidden), heart, playing, starting, …callbacks, onHide: (suspend (RecRow) -> Boolean)?, onClearHidden)`. With `onHide` null the rows do not swipe and offer no Not for me action; it answers whether the row was hidden, and a refused hide puts the row back. The For you screen is `RecList` with its heading and standing; a second source passes its own rows, heading and a `RecStanding` of its own.
- The row is `ui/Feed.kt`'s `ListRow` over `RowView` (key, title, artist, art id, the line's text and avatars, heard, album), which `FeedRowView` now maps a feed entry to; no generics. Named actions sit on the row's own clickable node; the feed passes none, so its semantics are as they were. `Chip`, `SheetHead`, `SwitchRow`, `SmallAction` and the new `HiddenLine` are internal to the package.

### Wire

| Route | Body | Answer |
| --- | --- | --- |
| `POST /sync/negatives` | `{since?, add: [[kind, id]], remove: [[kind, id]]}` | `{seq, set?}` |
| `GET /recs` | `If-None-Match` | the file with `ETag`, or 304, or 404 |
| `POST /sync/listens` | rows `[key, atMs, seconds, outcome, origin]`, `origin` now `"local@1"` or null | `{stored}` |

`tests/fixtures/phone-wire.json` gains `negatives` (a body and its answer), a second `listens` row with `local@1`, and `recs` (a list with the new fields, one item without them). Read by `server/state.test.mjs`, the phone's `NegativesSyncTest` and `RecsWireTest`, and the extension's schema test.

### A play's origin

`TrackRef.origin: String = ""`, carried in the media item's extras beside `lead` and `queued`, and in the saved queue (a default, so an old queue still decodes). `PlayRules.listen` writes it when it is not empty. The only value is `Origins.FOR_YOU = "local@1"`, the extension's `LOCAL_ORIGIN`.

- **Where it is put on.** `Tracks.refsOf` and `leadOf` build refs without one, and `addToQueue` takes a `FeedItem`. The For you route's three handlers (a row's play, Play For you, Add to queue, the last through an `addToQueue` cut to take the release's ids) copy the origin onto the refs they made, and nothing else does.
- **On the way out.** `Wire.sendable(Listen)` also requires the origin to be null or to match the server's pattern; a row that would be refused is left out, since a refused body fails every later sync (as `src/sync/heard.ts:196`).

## Failure modes

| What | The person sees | The system does |
| --- | --- | --- |
| Server down | The kept list with "Last built 12 Nov, the server did not answer"; hides work; the Sync line counts what waits | Next try at the next trigger, a minute apart at most. No retry loop. |
| No list on the server, or no words yet | "No list yet." | Keeps asking on open. |
| A list of another shape, too large, or for another fan | The kept copy, as if the server were away | Drops the answer; logs `recs dropped bytes=<n>` (as built: the answer's size, since a list that did not parse has no count to give). |
| Token refused | "Not connected. That token no longer works." and the kept copy | Quiet until the next start or paste (006 AC-10). |
| The set belongs to another fan | The Sync line says so; hides still work locally | The negatives part sends and merges nothing. |
| The server's set is full (413) | "N changes waiting. Cannot reach the server." | The hide stays pending, and the other parts still run. The phone's caps equal the server's, so only a race with another device gets here. `shortcut:` a 413 reads as unreachable; give it its own line if it is ever seen. |
| A hide past the phone's cap | "Not for me is full. Clear it in the filter sheet." | Nothing stored. |
| The words part cannot be read on the server | The list without words: "No list yet." on the phone | The night logs the failure by class and writes the list as before; the extension is unaffected. |
| A lead track that no longer streams | "Couldn't play this track · Retry", then the queue moves on; after three in a row, "Couldn't play these tracks" and the queue stays paused | 018 AC-23, plus `PlayRules.SKIPS_MAX`: at most four release calls from one press when every lead is stale. |

## Edge cases

- **A Clear racing a hide on another device:** the other device's hide has a higher sequence than the set the phone saw, so it is not among the removals and stays.
- **Undo after the hide was sent:** a removal goes up at the next sync.
- **A hide while the album plays:** the row leaves and play carries on; the queue is not touched.
- **A track key in the set** (from the extension's track recommendations): the feed hides that track; For you, which holds albums, is unaffected.
- **`mine.bandId` before the first refresh after the update:** 0 for every key, so New to me treats every band as new until the summary is read again (on open when the feed is over five minutes old).
- **The followed list never read:** New to me counts only owned and wished bands until Following is opened once.
- **A hearted or owned album** leaves the list at the next open, from `mine`.
- **The operator removes the fan on the server and lists them again:** the next answer's set is empty, so entries the phone had seen there are removed on the phone; ones never sent go up.
- **The first night:** every sealed chunk is re-parsed for its words.

## Not verified

- ~~The size of the words part on the full archive, and what the re-parse and the join add to a night~~ Measured 2026-11-20: 1.3 GB; the one-time re-parse about 12 minutes of the night of 2026-11-19; predict with the join 6.1 min, peak 9.1 GB (S4).
- ~~The share of a list's albums the pages can name~~ Measured 2026-11-20: 200 of the person's 200 (196 the night before); release answers alone name 2.
- That `featured_track` on a collection item is the album's featured track id for every item kind (the references list the key; no value was checked against a release's own `featured_track_id`).
- `SwipeToDismissBox` beside predictive back on the Pixel 9: the edge strip, a swipe begun on the heart or the play, a swipe against a vertical scroll. S2 runs them.
- Whether Material's dismiss threshold can be set to half the row in the version pinned.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| The list's transport | already here | `GET /recs` and its ETag, `HttpServer.call` |
| The set's transport | already here | `POST /sync/negatives`, the server's merge |
| The row, the sheet's switches and chips | already here | `ui/Feed.kt`, made internal |
| The swipe | platform | Material 3 `SwipeToDismissBox` |
| The notice with Undo | already here | `SnackbarHostState.brief`, as the playlist add |
| The word cleaner | already here | `Playlists`' `\p{C}` rule, as `Wire.words` (as built: not moved; `Playlists` keeps its two one-line cleaners, which cut to other lengths) |
| The note's words | already here | `listNote`'s rules ported to one Kotlin function, tested on the same cases as `src/sync/lists.test.ts` |
| The words on the server | already here | one more table in `parse_chunk`; no new job, script or dependency |
| `rec`, `negative`, two columns | new code | one Room migration |
| `feed/Recs.kt`, `data/Negatives.kt`, `ui/Recs.kt` | new code | |

Left out on purpose: a table for the shadow (two flags do it); a per-row fan id (one stored fan does it); a background fill of release details (the list carries its words); a fallback read for a row without a lead track (it is not drawn); a pause after a 429 (the minute limit keeps under the meter); a state of its own for a full set on the server; a refresh button; a lead-track column in the release's `albums` table (the words row has it); an index over the words (one filtered read a night; S4 says whether that holds).

## What the tech-lead review changed

Changed:
- **A failing part no longer holds back the ones after it.** The parts loop returned at the first failure, so negatives first would have starved playlists, plays and the list.
- **Home is named.** Its unheard count, its covers and Play the feed read the items directly and never pass through `Ranking`; they take the hidden set too.
- **The words are read once a night** for every listed fan's albums together, not once a fan.
- **A re-parse writes each file whole**, to a temporary name first.
- **The parts folder is named**, and a missing one fails soft.
- **`list()` shares the sync's lock**, so the minute limit cannot be lost to a concurrent save.
- **The origin's copy point is named**, and `sendable` checks it.
- The `0, 0` row's fate, `src` as words, and the row cut over a small type instead of generics.

Not changed:
- **The caps stay 10,000 of each kind.** The review read the extension as having none; it has `NEGATIVES_CAP = 10_000` for each (`src/recommend/stores.ts:44`), and the two together are the server's 20,000.
- **The collection-row source stays.** The review asked for release answers alone first. Measured the same day: they name 2 of the person's 200 albums.
- **The band and the lead track stay in the words row.** The review would take them from `details` (which covers 2,332 albums) or add a column to the release's `albums` table; the row that gives the title gives them too, and a release's schema is left alone.
- **A full set on the server gets no state of its own.** With the parts isolated it starves nothing, and equal caps make it a race, not a steady state.
