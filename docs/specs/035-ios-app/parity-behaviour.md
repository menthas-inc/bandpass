# 035 iOS app: parity checklist, everything below the screens

Status: draft for the build and the final acceptance test. Read from the Android tree as it is today, with the other session's uncommitted edits in (spec 034 AC-7 misfits, schema v14, `TrackRef.scene`).

How to read: each row is one testable behaviour with a stable id. The last cell is `file:line`. Paths are relative to `android/app/src/main/java/dev/bandpass/` (K) unless they begin with `server/`, `tests/`, `design/`, `src/` or `T/` (= `android/app/src/test/java/dev/bandpass/`), or `main/` (= `android/app/src/main/`). A line is the declaration or the rule's first line. Where a row says "same as Android" the iOS app must give the same value for the same input. Screens are out of scope (a separate file).

Wording of a user-visible string in a row is a contract. Where a row names a string in quotes, iOS shows exactly it.

---

## 1. Engine, bridge, login, session

| id | row | source |
|---|---|---|
| ENG-01 | All Bandcamp calls run inside one hidden web view parked on `https://bandcamp.com/` that holds the person's session cookies. No cookie, crumb or signed URL is stored by the app. | bandcamp/Engine.kt:115 |
| ENG-02 | A call is one `fetch` run by the injected script inside that page, with `credentials: "same-origin"`; the native side never builds a Bandcamp request itself, except the stream redirect (ENG-14). | bandcamp/Bridge.kt:42 |
| ENG-03 | The injected script is installed at document start for the origin `https://bandcamp.com` only, verbatim as in ENG-04. | bandcamp/Engine.kt:90 |
| ENG-04 | Script, verbatim (the name `BPBridge` is the message handler; on iOS the handler may be renamed, the rest is the contract): see the block below this table. | bandcamp/Bridge.kt:42 |
| ENG-05 | The bridge's message handler is registered for the origin `https://bandcamp.com` only. A message is accepted only when it comes from the main frame and its origin string equals `https://bandcamp.com` exactly; anything else is dropped without a reply. | bandcamp/Engine.kt:91, bandcamp/Bridge.kt:34 |
| ENG-06 | A message is accepted only if it parses as a reply `{id, status, type, retryAfter, body}`; it completes the pending call with that id, and an unknown id is ignored. | bandcamp/Engine.kt:93 |
| ENG-07 | A call is `__bp.call(<id>, "<request as one JSON string>")` with `id` taken from a counter that only grows. The request is JSON-encoded twice (the string is a JSON string holding JSON). | bandcamp/Bridge.kt:39 |
| ENG-08 | Request fields: `path` (must start with one `/`, never `//`), `method` (default GET), `form` (urlencoded body), `json` (JSON body), `headers`, `crumbFor` (name of the crumb to add to `form`), `resolve` (stream redirect, ENG-14). Header `accept: application/json` is always set. | bandcamp/Bridge.kt:11 |
| ENG-09 | A reply has `status` 0 for a network failure (fetch threw; body holds the error name), else Bandcamp's status, `type` = content-type or "", `retryAfter` = header or null, `body` = text. | bandcamp/Bridge.kt:25 |
| ENG-10 | Per-call timeout 15 000 ms covers waiting for the page to be ready plus the call. On timeout the call returns status 0 (Network). If the page was not yet ready, it is closed so the next call starts clean. | bandcamp/Engine.kt:116, :48 |
| ENG-11 | The page is created on the first call and closed 120 000 ms after the last call finishes if nothing is pending; a new call re-creates it. | bandcamp/Engine.kt:117, :66 |
| ENG-12 | A call waits until the page has finished loading `https://bandcamp.com/` (host exactly `bandcamp.com`, https, no port); "ready" is set only by a load finish of the current page on that host. Several finish events for one load must complete it once. | bandcamp/Engine.kt:98 |
| ENG-13 | Reload rule: `reload()` loads HOME again and makes a new "ready"; if the page is closed, creating it is the load (never both: a double load once released a call early, 2026-11-03). Used after a challenge (PACE-09), after login (ENG-22), after log out. | bandcamp/Engine.kt:80 |
| ENG-14 | Stream redirect call (`resolve=true`) does not use the page: a plain GET of `https://bandcamp.com` + path, the path must start with `/stream_redirect?`, no cookies, redirects NOT followed, connect and read timeout 15 s. A 3xx with `Location` returns status 200 with the location as body; any other answer passes its status, type and Retry-After through; an I/O error returns status 0. | bandcamp/StreamRedirect.kt:17, :32 |
| ENG-15 | Navigation inside the web view is limited to bandcamp: any request whose URL is not https on host `bandcamp.com` with no port is refused (not opened externally). | bandcamp/Engine.kt:97 |
| ENG-16 | A main-frame load error closes the page. A TLS error cancels the load. Downloads are ignored. | bandcamp/Engine.kt:103, :107 |
| ENG-17 | Web view settings: JavaScript on, DOM storage on, file access off, content access off, no mixed content, no multiple windows, JavaScript cannot open windows, geolocation off, media needs a user gesture, images blocked (parked page), Safe Browsing on where the platform has it, inspection only in debug builds. | bandcamp/Engine.kt:126, :133 |
| ENG-18 | No custom user agent: the platform web view's own. (Bandcamp serves a challenge page to non-browsers: do not script around it.) | bandcamp/Engine.kt:87 |
| ENG-19 | Cookies are flushed to disk when a load finishes and when the app goes to the background. | bandcamp/Engine.kt:98, MainActivity.kt:201 |
| ENG-20 | The page's crumb is read at call time from `meta#js-crumbs-data` attribute `data-crumbs` (JSON object by name); used only when it is a string of 1 to 399 characters. | bandcamp/Bridge.kt:42 |
| ENG-21 | Login screen loads `https://bandcamp.com/login` in its own web view with the same hardening, third-party cookies allowed (captcha), downloads blocked, back goes through history. Each load finish flushes cookies and checks once (ENG-22). | session/LoginActivity.kt:28 |
| ENG-22 | Login check: `engine.reload()` then `GET /api/fan/2/collection_summary` at press pace. Ok means `Session.loggedIn(fanId)`, result OK, screen closes; otherwise it stays on the login page. Only when the URL is https `bandcamp.com` and the path does not start with `/login` is a check attempted. | session/LoginActivity.kt:51, session/LoginRules.kt:20 |
| ENG-23 | Login navigation rule `decide`: not https gives Refuse; host exactly `bandcamp.com` (no port) gives Stay; `www.google.com`, `www.recaptcha.net` and `www.gstatic.com` with path prefix `/recaptcha/` give Stay (captcha); every other https main-frame request goes to the external browser. | session/LoginRules.kt:12 |
| ENG-24 | The login screen opens by itself only when the session is lapsed and no refresh ever succeeded (`refreshedAt` is 0); otherwise the Lapsed screen offers a button. | session/LoginRules.kt:23, MainActivity.kt:864 |
| ENG-25 | Session states: Unknown, In(fanId), Lapsed. `loggedIn` sets In; `lapsed` sets Lapsed; `forget` sets Unknown. A LoggedOut failure anywhere sets Lapsed. | session/Session.kt:7 |
| ENG-26 | Who: In(fan) answers the fan id without a call; Lapsed answers LoggedOut; Unknown makes one summary call, then logs in or marks lapsed on LoggedOut. | session/Session.kt:24 |
| ENG-27 | Log out: removes all cookies, clears web storage, reloads the page, sets Lapsed. Everything else kept (the person, 2026-10-31). | MainActivity.kt:1591 |
| ENG-28 | Connectivity: an `online` flag from the validated default network; `away(line)` returns the line when online, "No connection" when not. | Net.kt:13, :18 |
| ENG-29 | The sync token field and nothing else on the app screens may be autofilled or saved by a password manager: the app's screens opt out of autofill. | MainActivity.kt:193 |
| ENG-30 | Manifest: only network, state-of-network, notifications (13+), foreground media. No backup, no data extraction or transfer, cleartext off. | main/AndroidManifest.xml:1, main/res/xml/data_extraction_rules.xml:1 |

ENG-04 script:

```
(() => {
  if (window.__bp) return;
  const post = (m) => $NAME.postMessage(JSON.stringify(m));
  const crumb = (path) => {
    try { const v = JSON.parse(document.querySelector("meta#js-crumbs-data").getAttribute("data-crumbs"))[path];
          return typeof v === "string" && v.length > 0 && v.length < 400 ? v : null; } catch (e) { return null; }
  };
  window.__bp = {
    call: async (id, raw) => {
      try {
        const r = JSON.parse(raw);
        if (typeof r.path !== "string" || r.path[0] !== "/" || r.path.startsWith("//")) throw new Error("path");
        const init = { method: r.method || "GET", credentials: "same-origin", headers: Object.assign({ accept: "application/json" }, r.headers || {}) };
        let form = r.form;
        if (form && r.crumbFor) { const c = crumb(r.crumbFor); if (c) form = Object.assign({}, form, { crumb: c }); }
        if (form) { init.body = new URLSearchParams(form).toString(); init.headers["content-type"] = "application/x-www-form-urlencoded"; }
        else if (r.json) { init.body = JSON.stringify(r.json); init.headers["content-type"] = "application/json"; }
        const res = await fetch(r.path, init);
        post({ id, status: res.status, type: res.headers.get("content-type") || "", retryAfter: res.headers.get("retry-after"), body: await res.text() });
      } catch (e) { post({ id, status: 0, body: String((e && e.name) || "Error") }); }
    },
  };
})();
```

(`$NAME` is `BPBridge`; source bandcamp/Bridge.kt:42.) Verification: `T/bandcamp/BridgeTest.kt`, `T/bandcamp/EngineSettingsTest.kt`.

---

## 2. Endpoints (every call to bandcamp.com)

Common rules: every row goes through the Pacer (section 3). `LoggedOut` is returned when the body is an error object (EP-01, 05, 07). A decode failure is `Shape`. `.body()` returns the body for 2xx and `Http(status)` otherwise. JSON is lenient: unknown fields ignored, nulls coerced, explicit nulls off. Item keys must match `[at]\d+`. Failure kinds: Network, Http(status, reason), Shape, RateLimited, Challenge, LoggedOut, Spent, Paused(until, Limit|Own|Unanswered).

| id | endpoint | rules | fixture (src/host/__fixtures__) | source |
|---|---|---|---|---|
| EP-01 | `GET /api/fan/2/collection_summary` | Reads `fan_id`, `collection_summary.tralbum_lookup` {key: {item_type, item_id, purchased?, band_id?}} (empty `purchased` = wished, else owned; keys must match `[at]\d+`), `follows.following` (keys parsed as Long, into the following set). An error object gives LoggedOut. | collection-summary.json | bandcamp/Summary.kt:21, :36 |
| EP-02 | `POST /fan_dash_feed_updates` form `fan_id`, `older_than` (seconds) | Needs `ok`. Entry type = `item_type` if a or t else `tralbum_type`; id = `tralbum_id` else `item_id`; `currency` kept only if `[A-Z]{3}`; supporters clamped 0..1e9; thumbs from `story_collectors` keyed `[at]\d+` (fan id and photo id only); `fan_info` fans with id > 0, name cut to 200; `end` = no entries; the page has oldest and newest story dates. | feed-updates.json | bandcamp/Feed.kt:42, :57, :71 |
| EP-03 | `GET /api/mobile/24/tralbum_details?band_id=&tralbum_type=&tralbum_id=` | Guard: type a or t, id >= 0, band id > 0. Stored projection holds no URLs. `purchasable` = `has_digital_download` else (`is_purchasable` != false). Streams: `streaming_url["mp3-128"]` only if `is_streamable` != false, length <= 2000 and it matches `^https://<x>.bcbits.com/...` or `^https://bandcamp.com/stream_redirect?...`. Page links (`bandcamp_url`, `track_url`) https and <= 400 chars. | tralbum-details.json | bandcamp/Releases.kt:43, :58, :69, :77, :79 |
| EP-04 | `POST /api/tralbumcollectors/2/initial` json `{tralbum_type, tralbum_id, reviews_count: 0, thumbs_count: 500}` then `POST .../thumbs` json with the page token and count 500 | At most 2 pages (1 for a thin Like seed). Stops when no more, no token, or no new ids. Result `Buyers(fanIds, complete)`. | supporters-initial.json, supporters-thumbs.json | bandcamp/Collectors.kt:13, :25, :29, :32, :43 |
| EP-05 | `POST /api/fancollection/1/collection_items` and `/wishlist_items` json `{fan_id, older_than_token, count: 100}` | First page cursor is `"<nowSec>::a::"`. Error envelope gives LoggedOut. Only tralbum_type a or t kept; subscriber-only dropped; private and hidden kept and flagged. Next cursor = the last raw row's own token if it matches `\d{1,12}:\d{0,16}:[a-z]{1,2}::?`, else `last_token`. `more` with no cursor is Shape. Kind: Subscription, Package, Track, Album. | fan-collection-100.json, wishlist-items.json | bandcamp/Collections.kt:23, :39, :56, :72 |
| EP-06 | `POST /api/fancollection/1/following_bands`, same params | Envelope list key is spelled `followeers` (sic). Cursor must match `[0-9a-z:]{1,64}`. | following-bands.json | bandcamp/Following.kt:14, :20, :30 |
| EP-07 | `GET /api/mobile/24/band_details?band_id=` | `{error:true}` gives Http(404); a different `id` gives Shape. Kind: Label if `artists` is non-empty, Artist if empty, Unknown if no discography. Releases sorted by date, newest first. | band-details.json, band-details-label.json, band-details-404.json | bandcamp/Bands.kt:19, :32, :54 |
| EP-08 | `POST /api/bcsearch_public_api/1/autocomplete_elastic` json `{search_text, search_filter, fan_id, full_page: false}` | Filter wire values: All "", Artists "b", Albums "a", Tracks "t", Labels "b" then keep only `is_label`. At most 50 hits. | search-autocomplete.json | bandcamp/Search.kt:21, :31, :42 |
| EP-09 | Link parsing for Like this: `link(raw)`, `shared(text)` (text cut to 2048 first), `match`, `lookup` | A link must be https on bandcamp and <= 400 chars; `lookup` makes at most 3 search asks and sends no fan id; `match` compares names squashed to `[a-z0-9]`. | search-autocomplete.json | bandcamp/Search.kt:51, :53, :72, :102, :110, :128 |
| EP-10 | `POST /collect_item_cb` or `/uncollect_item_cb`, form `fan_id, item_id, item_type, band_id` + `crumb` (`crumbFor` = the endpoint's name) | Statuses 2xx, 400, 403 are answers. If the answer says `error == "invalid_crumb"` and carries a new crumb of 1 to 399 chars that differs from the one sent, the post is replayed once with it. Otherwise a refusal is Http(403, reason) with reason `[a-z_]{1,32}`. | collect-item.json, cart-add.json | bandcamp/Wishlist.kt:12, :14, :16, :22 |
| EP-11 | `GET https://bandcamp.com/stream_redirect?...` | Native, see ENG-14. A redirect target must be https on `*.bcbits.com` (PLAY-15). | tralbum-details.json (path shape) | bandcamp/StreamRedirect.kt:17 |
| EP-12 | `bandcampSeconds(s)`: pattern `d MMM yyyy HH:mm:ss zzz`, English locale, 0 on failure | Used for release and story dates. | feed-updates.json | bandcamp/Call.kt:28 |
| EP-13 | Item key = type letter + id (`a123`, `t456`); `[at]\d+` | | all | bandcamp/Call.kt:30 |
| EP-14 | Failure mapping to the screen: null or Spent is Ready; Paused is Paused(until, why); RateLimited is Paused for 3 h from now; Network is NoConnection (slow = whether online); Shape is Changed; LoggedOut is Lapsed; anything else Failed. | | | ui/Common.kt:112 |
| EP-15 | Status words: Loading "Refreshing…"; NoConnection "The connection is too slow" (if online) or "No connection"; Paused Limit "Paused by Bandcamp's limit until <time>"; Own "Paused by Bandpass's own limit until <time>"; Unanswered "Bandcamp isn't answering. Trying again at <time>"; Changed "Bandcamp changed something: this can't be read right now". A load still going after 5 s says "Still loading. The connection is slow." | | | ui/Common.kt:129, :143 |
| EP-16 | A press failure reads "<own words>. <status>." when it is NoConnection or Paused, else only the own words. | | | ui/Common.kt:123 |

Verification: `T/bandcamp/AdaptersTest.kt` (28), `T/bandcamp/LikeAdaptersTest.kt` (7), `T/bandcamp/StreamRedirectTest.kt` (5).

---

## 3. Pacer

| id | row | source |
|---|---|---|
| PACE-01 | One mutex: calls run one at a time. | bandcamp/Pacer.kt:25 |
| PACE-02 | Background pace: at least 2 000 ms between starts. Press pace: 1 000 ms. The wait is `lastStart + interval - now`, only after the first call this run. | bandcamp/Pacer.kt:8 |
| PACE-03 | Caps: 2 000 an hour, 5 000 a day. Background work sees 1 800 and 4 500 (reserve 200 and 500 for presses). Presses see the full caps. | bandcamp/Pacer.kt:93, :96 |
| PACE-04 | Windows are fixed, not sliding: hour key = `now / 3 600 000`, day key = `now / 86 400 000` (UTC day). A new key resets that count. | bandcamp/Pacer.kt:45, :100 |
| PACE-05 | Check order before a call: `now < pausedUntil` returns Paused(until, Limit if the pause was Bandcamp's 429 else Unanswered); then the hour cap returns Paused(next hour start, Own); then the day cap returns Paused(next day start, Own). | bandcamp/Pacer.kt:50 |
| PACE-06 | Every call that is sent counts, failures included. | bandcamp/Pacer.kt:45 |
| PACE-07 | HTTP 429: pause until `started + max(3 h, Retry-After seconds)`, flag as limited, return RateLimited. | bandcamp/Pacer.kt:63, :95 |
| PACE-08 | HTTP >= 500: back off (30 s doubling, exponent capped at 5, ceiling 15 min, added to the pause), return Http(status). A good answer clears the failure count. | bandcamp/Pacer.kt:68, :84, :98 |
| PACE-09 | A `text/html` answer (a challenge page): back off; reload the parked page once (`challenged` flag, cleared only by a good answer); return Challenge. | bandcamp/Pacer.kt:69 |
| PACE-10 | Status 0: counted, saved, Network returned; nothing paused. | bandcamp/Pacer.kt:76 |
| PACE-11 | Any other answer: saved, `challenged` cleared, failure count 0, Ok. | bandcamp/Pacer.kt:77 |
| PACE-12 | State persists in one row (`pacing`): hourKey, hourCount, dayKey, dayCount, pausedUntil, limited. `reset()` clears it (a button on the admin screen). A debug-only `pretend429` sets a 3 h pause. | bandcamp/Pacer.kt:90, data/RoomPacingStore.kt:6 |
| PACE-13 | Nothing loops: no retry inside the Pacer; callers decide. | bandcamp/Pacer.kt:25 |

Verification: `T/bandcamp/PacerTest.kt` (13).

---

## 4. Data

DB file `bandpass.db`, version 14 (Room, automatic migrations 1 to 14; two specs force a re-read). Table names and columns are the on-device contract only in so far as behaviour is the same; iOS may use another store. Columns below come from `android/app/schemas/dev.bandpass.data.Db/14.json` (untracked, the other session's).

| id | table (columns, key) | bound / retention | source |
|---|---|---|---|
| DATA-01 | `feed_item` (key, type, albumId, title, artist, artId, bandId, supporters, purchasable, kinds, fans, storyFans, newestStoryDate, enriched state, tries ...), index on newestStoryDate | Keep newest 20 000, delete the surplus oldest. | data/Db.kt:22, data/FeedStore.kt:189, :210 |
| DATA-02 | `feed_story` (storyKey pk, itemKey, date), `feed_run` (id auto, newest, oldest) | `feed_run` records what each walk covered, for the gap rule (FEED-07). | data/Db.kt:99, :103 |
| DATA-03 | `release` (key pk, projection, fetchedAt) | Kept 30 days; 1 day when it holds an unstreamable track. | data/Db.kt:107, data/BandStore.kt:28 |
| DATA-04 | `buyers` (key pk, fanIds, complete, fetchedAt) | Fetched with the release; first 200 ids used by Like. | data/Db.kt:110 |
| DATA-05 | `heard` (key pk, at) | No local bound (server bound 200 000). | data/Db.kt:116 |
| DATA-06 | `plays` (trackId pk, count) | Free-play counts; no bound. | data/Db.kt:137 |
| DATA-07 | `queue` (id pk always 0, state JSON) | One row; PLAY-27. | data/Db.kt:141 |
| DATA-08 | `mine` (key, owned, bandId default 0) | Replaced as a whole by each summary read. | data/Db.kt:145 |
| DATA-09 | `pacing` (id 0, hourKey, hourCount, dayKey, dayCount, pausedUntil, limited) | One row. | data/Db.kt:191 |
| DATA-10 | `fan` (fanId pk, name, imageId) | Other fans' names; swept with their lists (7 days). | data/Db.kt:44 |
| DATA-11 | `collection` (list, key; position, ...), index (list, position); `collection_read` (list pk, readAt, wholeAt, complete, cursor, wholeStart, done) | Own lists kept 30 days; another fan's list 7 days (`sweepFans`). | data/Db.kt:48, :60, data/CollectionStore.kt:105, :106 |
| DATA-12 | `following_band` (bandId pk, name, imageId, followedAt, position) | List re-read after a day. | data/Db.kt:68, data/FollowingStore.kt:21 |
| DATA-13 | `band` (bandId pk, projection, fetchedAt) | Fresh 1 day when its newest release is under 90 days old, else 7 days. | data/Db.kt:72, data/BandStore.kt:33 |
| DATA-14 | `playlist` (id, name, createdAt, lastAddedAt, rank?, deleted), `playlist_track` (playlistId, trackId pk pair; bandId, type, tralbumId, title, artist, album, artId, position, addedAt, removed) | Name cleaned: control chars removed, trimmed, 100 chars. Import limits 8 000 000 chars, 500 playlists, 10 000 tracks. | data/Db.kt:76, :85, data/Playlists.kt:172 |
| DATA-15 | `listen` (key, at pk pair; seconds, outcome, origin?, album?, duration?) | Rows older than 90 days dropped on write; Wire sends them (SYNC-07). | data/Db.kt:120, play/PlaybackService.kt:386 |
| DATA-16 | `rec` (the For you list rows with reasons), `negative` (kind, id pk pair; mine, seen) | `negative` at most 10 000 per kind. | data/Db.kt:157, :174, data/Negatives.kt:92 |
| DATA-17 | `action_queue` (key, kind, at pk triple) | Outbox for wishlist actions; emptied when the server accepts. | data/Db.kt:130 |
| DATA-18 | `misfit_queue` (scene, key, track, at pk quad; name, reason?) | Outbox for "Doesn't belong" (new, v14). | data/Db.kt:134 |
| DATA-19 | `like_link` (id pk, seeds, kind, bandId, title, artist, ...) | Newest 20 kept. | data/Db.kt:184, data/LikeLinks.kt:41 |
| DATA-20 | `scene_play` (sceneId pk, plays, lastAt) | Radio play counts, phone only, never synced. | data/Db.kt:188 |
| DATA-21 | Migrations 3 to 4 and 9 to 10 mark lists incomplete so they are read again. | | data/Db.kt:395, :399 |
| DATA-22 | Preferences (default): `unheardOnly` false, `albumsOnly` false (legacy seed for the selection), `background` true, `refreshedAt` 0, `selection` JSON (DATA-23), `recSelection` JSON, `following` set of fan id strings, `negativesFan` long, `syncToken` (sealed text, SYNC-31), `syncState` JSON (SYNC-30). | data/Settings.kt:27-69 |
| DATA-23 | `Selection` default: order Newest, reversed false, range 7 days (Week), every filter false, `fansOff` empty, `otherOff` false, seed 0. | feed/Ranking.kt:22 |
| DATA-24 | Files kept beside the DB: `fans.json` (FanPicks), `scene-names.txt`, `scene-mine.txt`. A kept answer is its head line (tag, or "<fan> <tag>") then the raw text, written to a temp file then renamed. The own-radios file is kept under the fan's id and never read for another fan; disconnect deletes it. | data/KeptAnswer.kt, data/FanPicks.kt |
| DATA-25 | The device-transfer and cloud backup of all app data are excluded. | main/res/xml/data_extraction_rules.xml:1 |

Verification: `T/data/SchemaTest.kt` (12), `T/data/SettingsTest.kt` (2), `T/data/LikeLinksTest.kt` (6), `T/data/RadioKeptTest.kt` (2), `T/data/FanPicksTest.kt` (2).

---

## 5. Feed, collections, following, slow orders

| id | row | source |
|---|---|---|
| FEED-01 | Refresh (`refreshFeed`): summary read first (replaces `mine`, stores `following`, sets Session In; LoggedOut sets Lapsed and stops), then `FeedStore.refresh`. `refreshedAt` is set when no failure or the failure is Spent. | work/FeedRefresh.kt:39 |
| FEED-02 | Per-run cap 150 calls (`CAP`); a person's own press may go to 1 000 (`PERSON_CAP`). When the cap is reached the result is Spent. | data/FeedStore.kt:207, :209 |
| FEED-03 | First fill: with no stored items, walk back from now to a floor of 30 days (`FIRST_FILL`). | data/FeedStore.kt:41, :214 |
| FEED-04 | A walk pages `older_than` from the page's oldest story date; it stops at the floor, at an end page, at the cap, or when it meets what is held (the last 10 stories of a page are all known, `MEET`). | data/FeedStore.kt:98, :211 |
| FEED-05 | Newer: a walk from now down to the newest held story date. Backfill: if the lowest held run's oldest is newer than now minus 30 days, walk further back from that run's oldest. | data/FeedStore.kt:41, :45 |
| FEED-06 | `reach(until)` walks to a chosen date for a longer range (progress callback, Stop). `rebuild(floor)` forgets the runs and reads again. | data/FeedStore.kt:61, :70 |
| FEED-07 | Gap rule: runs are kept as (newest, oldest); between two runs that do not overlap the feed shows a gap line, and its press walks that gap. | data/Db.kt:103, ui/Feed.kt (gap row) |
| FEED-08 | Enrichment: items still unenriched, 40 at a time, in batches of 10; each reads the release and the buyers; a failure counts a try; after 3 tries (`MOST_TRIES`) the item is left. A stop-class failure ends the batch. | data/FeedStore.kt:173, :180, :212 |
| FEED-09 | One feed run at a time (a global mutex with try-lock); a second request while one runs answers "busy". | data/FeedStore.kt:24 |
| FEED-10 | App open: `FeedSchedule.apply(background)`; if `now - refreshedAt > 5 min` run a quiet refresh at background pace; then `Backfill.start`. | MainActivity.kt:432-437 |
| COLL-01 | Owned and Wishlist read only when opened, 100 items a call. First read is whole, with progress and Stop; at most 250 pages (`MAX_PAGES`), the 250th page failing is Shape. | data/CollectionStore.kt:38, :109 |
| COLL-02 | A complete list read less than 30 days ago is only refreshed from the newest side until a known item, unless the stored count differs from the summary's count AND the last whole read was at least a day ago (then a whole read). | data/CollectionStore.kt:23, :24, :105 |
| COLL-03 | A cut-short whole read (Stop, failure, app closed) resumes from its stored cursor at the next open, then reads the newest side once. | data/CollectionStore.kt:47, data/Db.kt:60 |
| COLL-04 | Newest-side read assigns positions below the lowest stored one minus 1 000 000 (`CATCH_UP`) so new items sort above old. | data/CollectionStore.kt:61, :111 |
| COLL-05 | Another fan's list: kept 7 days; `sweepFans` deletes fan rows and reads older than that; run when a fan page opens. | data/CollectionStore.kt:88, :93, :106 |
| COLL-06 | Following: whole list, at most 100 pages, kept a day; Shape on the last page. | data/FollowingStore.kt:21, :41 |
| COLL-07 | Slow order (Most recent release on Following; any order that needs per-item data): reads missing items at background pace, at most 800 per press (`PER_PRESS`), with "Reading k of n", Stop and "Read the next 800". Known items sort first, unknown after. No call before the person chooses the order. | data/SlowOrder.kt:19, :47 |
| COLL-08 | Band page: `BandStore` fetches `band_details`; kept 1 day if newest release under 90 days old, else 7. | data/BandStore.kt:33 |
| COLL-09 | The Collectors read per item (supporters) is stored with the release in `buyers`. | data/Db.kt:110 |
| COLL-10 | Heard rule: an item reads heard when its key is in `heard`, or when its album (`a<albumId>`) is. Item playing now is never hidden by Unheard only. | feed/Ranking.kt:71 |

Verification: `T/data/FeedRefreshTest.kt` (15), `T/data/CollectionReadTest.kt` (14), `T/data/FollowingTest.kt` (5), `T/data/SlowOrderTest.kt` (7), `T/data/HomeStatsTest.kt` (4), `T/data/ArtistLabelTest.kt` (3).

---

## 6. Orders, filters, ranking, taste, scenes, kinds, recommendations, Like this

| id | row | source |
|---|---|---|
| RANK-01 | Orders: Newest, Following ("Bought by fans you follow"), Supporters, Released, Taste, Random; each runs both ways. Labels: "Newest first"/"Oldest first", "Fans you follow, most first"/"fewest first", "Supporters, most first"/"fewest first", "Release date, newest first"/"oldest first", "Closest to your taste first"/"Furthest from your taste first", "Random". | feed/Ranking.kt:7 |
| RANK-02 | Ranges: 24h = 86 400 s, 7d, 30d, All (no floor). An item is out of range when its newest story date is below `now - range`. | feed/Ranking.kt:18, :115 |
| RANK-03 | Comparator: items with a value come before items without; the direction (`reversed`) applies to the value only; ties keep the feed's own held order (position). | feed/Ranking.kt:87-105 |
| RANK-04 | Newest value = newest story date. Supporters value = max(item's supporters, size of its buyer list). Following value = how many followed fans bought the item or (for a track on an album) its album, over the union of both buyer lists. Released = release date of the item, or its album's for a track. Taste = score by taste key. | feed/Ranking.kt:78-85, :99-103 |
| RANK-05 | Random: each item gets `Random(seed xor key.hashCode().toLong()).nextLong()` from Kotlin's PRNG, orders by it. Not reproducible on iOS: use any stable per-item hash with the same shape (seeded by `Selection.seed`, new seed on a second press of Random, never reversed). | feed/Ranking.kt:97 |
| RANK-06 | Filters: Unheard only (hides heard items except the playing one), Releases only (kinds list contains `nr`), Not owned, Purchasable, Albums only (type a), fans off (an item is hidden only when every fan whose story brought it is off, or off as "everyone else"), scenes. Counts per chip are what each filter would keep alone. | feed/Ranking.kt:117-134 |
| RANK-07 | Who bought: fans of stories counted by items (a fan once per item), ordered by count desc then fan id asc; top 20 shown (`fanCut`), the rest are "everyone else" with their total. | feed/Ranking.kt:108-113 |
| RANK-08 | Not for me teaches the lists but hides nothing from the feed (the person, 2026-12-13). | feed/Ranking.kt:74 |
| RANK-09 | Story fans of an old row fall back to the first fan when its kinds include `fp` or `np`. | feed/Ranking.kt:67 |
| RANK-10 | List ordering for other lists (band, collection, wishlist, Like this): Random uses `SplittableRandom(key.hashCode xor seed).nextInt()`; Java string hash is needed to match Android, otherwise the shuffle differs (acceptable; state it). | feed/ListRanking.kt (Random) |
| TASTE-01 | Taste key: an album key for a track of an album, else the item's own key. Keys match `[at]\d{1,16}`. | feed/Taste.kt:79 |
| TASTE-02 | Order: scored items first (descending; ascending when reversed), unscored after in original order. | feed/Taste.kt:79 |
| TASTE-03 | Scores are asked from the server in runs of 2 000 (`POST /taste`, SYNC-15); held in memory only; forgotten when the answer's `builtAt` changes (restart once, then say AWAY). | feed/Taste.kt:1, sync/Sync.kt:299 |
| TASTE-04 | Strings: "Sorting by your taste…", "Your taste needs the Bandpass server.", "Your taste is built overnight. Nothing to sort by yet.", "Nothing here has a score yet.", "Sorted by your taste, %,d of %,d scored". | feed/Taste.kt:11-15 |
| REC-01 | For you: the server's nightly list (`GET /recs`, SYNC-15) kept in `rec`; view filters: `mine` always out, Unheard, New to me (band not owned), New only, scenes. | feed/Recs.kt:63 |
| REC-02 | Each row carries its reasons text from the server; Not for me per row (swipe past half the row, or the menu) hides an item or fan and syncs (SYNC-09). Second-source lists have no Not for me. | feed/Recs.kt:63, data/Negatives.kt:92 |
| LIKE-01 | Like this asks `POST /like` with up to 20 seeds, and for a thin seed up to 200 buyer ids (excluding the person); the server answers its list; at most 3 asks in flight a fan. | sync/Sync.kt:243, :244, :530 |
| LIKE-02 | Thin seed flow: when the album is new to Bandpass the app reads the buyers (up to 3 lists via EP-04 with 1 page) and sends the first 200 ids excluding the person. | feed/Like.kt:116, :90 |
| LIKE-03 | Row filter: albums only with a band and a track > 0; own band and label out; owned items out; then Taste order if chosen (List order, Blended, Your taste); then `variety`. | feed/Like.kt:154 |
| LIKE-04 | `variety`: pages of 20 (`PAGE`), at most 3 per band and 3 per label (`PER`), keep 200 (`KEEP`); refill by `score - ln(1 + count)`. | feed/Like.kt:106-108, :168 |
| LIKE-05 | Reason: "%,d of %,d fans who bought it also bought this" or "Fans who bought it also bought this" when no counts. | feed/Like.kt:154 |
| LIKE-06 | Strings (exact): "Finding similar…", "This one is new to Bandpass. Reading who bought it…", "Looking it up…", "Paste a link to an album, a track, an artist or a label.", "One shared link every half minute. Share it again in a moment.", "Like this needs the Bandpass server. Connect it under Sync.", "Bandcamp's search did not find that page.", "Bandcamp lists no releases for this artist or label. Paste one of their release links.", "Could not look it up. Try again.", "Bandcamp's search did not find that artist. Paste one of their release links.", "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.", "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", "Log in to Bandcamp, then share the link again.", "Couldn't read who bought this". | feed/Like.kt:89-105 |
| LIKE-07 | A shared link or a VIEW link: a share is answered in order lapsed, not connected, not a link, then at most one link looked up per 30 s (`SHARED_SOON`); the half minute counts only for a link that is looked up. | MainActivity.kt:215, :229 |
| LIKE-08 | A list's address is `#bandpass-like=<id>` naming one of 20 link records; the empty column lists those links; nothing else is stored of the list. | data/LikeLinks.kt:31, :41 |
| LIKE-09 | Plays from Like this say their engine and order: `like@027.1` list order, `.2` blended, `.3` taste (Fans also bought), `.4` to `.6` the same orders for Nearby albums (engine "near"). | play/TrackRef.kt:43, feed/Like.kt:154 |
| KIND-01 | Sixteen kinds in two groups (Dance, Listening) with hues 35, 245, 270, 85, 355, 135, 200, 313, 180, 222, 60, 108, 10, 158, 335, 292, in the order of the table; a radio the sort does not know is in Experimental / Leftfield. | feed/Kinds.kt:23, :24, :31 |
| KIND-02 | Order inside a level: (tier, -size, id). Rows: a group row per kind with the person's own first (`each` = 8). Discover: 3 random radios (`DISCOVER`), none of the person's own, none played, no catch-all. | feed/Kinds.kt:36, :57, :66 |
| KIND-03 | The tree comes from `GET /scenes/names` fields `kind`, `sub`, `mixed` per radio; the sort is `server/scene-kinds.json`. A server without the fields puts every radio in Experimental. | server/scene-kinds.json:1, feed/Kinds.kt:31 |
| SCENE-01 | Radio search: at most 50 (`MAX`), word-prefix matching on lowercase words split by `[^a-z0-9]+`, the person's own first. | feed/Scenes.kt:26-28 |
| SCENE-02 | Play a radio: at most 200 tracks (`PLAY`); owned played after the rest; shuffled with a seed; orders Supporters, Newest, Random (seeded, kept for the visit). | feed/Scenes.kt:27, :93 |
| SCENE-03 | Radio counts: a radio's play count is how many times it was started; Your usual shows the most played first, ties by last played; hidden until a count exists. | design: docs/specs/034-radio-browse/feature-spec.md:25 |
| SCENE-04 | Filter chips from the person's radios: at most 8 drawn; clause text "none" when nothing is on. | feed/SceneFilter.kt:19, :20, :34 |
| SCENE-05 | Strings: "Your own radios couldn't load", "Finding radios…", "Radios are being built. They arrive after the next night.", "Your own radios arrive after the night that reads your purchases.", "Couldn't load radios", "Nothing in this radio to play." | feed/Scenes.kt:66-71 |
| SCENE-06 | Search box: 300 ms after the last keystroke, from 2 characters, one request in flight; a newer keystroke cancels the older. | feed/SearchQuery.kt:34 |
| SCENE-07 | A play from a radio carries `scene` (id) and `sceneName` on the track; the player's menu offers "Doesn't belong" only when `scene >= 0`. | play/TrackRef.kt:9, ui/Player.kt (menu) |

Verification: `T/feed/FeedOrdersTest.kt` (12), `T/feed/ListRankingTest.kt` (8), `T/feed/TasteScoresTest.kt` (6), `T/feed/RecsTest.kt` (6), `T/feed/LikeTest.kt` (19), `T/feed/KindsTest.kt` (8), `T/feed/ScenesTest.kt` (10), `T/feed/SceneFilterTest.kt` (5), `T/feed/SceneListsTest.kt` (2), `T/feed/SearchTest.kt` (4).

---

## 7. Playback

| id | row | source |
|---|---|---|
| PLAY-01 | `TrackRef` fields: bandId, type (a or t), tralbumId, trackId, title, artist, artId, album, lead (the story's lead track), albumId, queued, origin, scene (default -1), sceneName. | play/TrackRef.kt:9 |
| PLAY-02 | A track's URI is `bandpass://track/<bandId>/<a|t>/<tralbumId>/<trackId>`; `parse` needs scheme `bandpass`, host `track`, exactly 4 path segments, type a or t. | play/TrackRef.kt:31 |
| PLAY-03 | Cover URL: `https://f4.bcbits.com/img/a<artId>_10.jpg` when artId > 0 (size parameter default 10). | play/TrackRef.kt:38 |
| PLAY-04 | Media item extras carried: artId, lead, albumId, queued, origin, scene, sceneName. | play/PlaybackService.kt:398, :408 |
| PLAY-05 | Origins, exactly: `local@1` (For you), `feed`, `album`, `search`, `playlist`, `car`, `band`, `collection`, `wishlist`, `fan@030`, `scene@032`, `<list>@026` (a list in taste order), `like@027.1` to `.6`. The server accepts `[a-z]{1,16}(@[0-9]{1,4}(\.[0-9]{1,3})?)?` and nothing else. | play/TrackRef.kt:43-63 |
| PLAY-06 | The stream URL of a track is never in the media item. A resolver turns the item into a URL when the player loads it (PLAY-12). | play/Resolver.kt:32 |
| PLAY-07 | Heard at 3 s: 3 000 ms of SOUND counts (a 1 s ticker adds a second only while playing), not wall time. Reaching it marks heard the keys `t<trackId>` and the release key (`a<id>` or `t<id>`), which syncs. | play/PlayRules.kt:6-9, play/PlaybackService.kt:79, :206-210 |
| PLAY-08 | A listen row is written only for a heard track: seconds clamped 0..86 400, outcome `ended` or `skipped`, album = `a<tralbumId>` if the item is an album, else `a<albumId>` if > 0, else null; duration 0..86 400; origin from the item. | play/PlayRules.kt:11 |
| PLAY-09 | A listen is written on item transition, on pause and on end; rows older than 90 days are dropped on each write; a sync follows each listen and each heard mark. | play/PlaybackService.kt:241, :386 |
| PLAY-10 | Play counts (free plays): counted once, the first time a track sounds (`countedFor`); `plays` upserted. | play/PlaybackService.kt:77, :135-136, data/Db.kt:137 |
| PLAY-11 | Play limit: a track whose release says a free-play limit L may play when `L <= 0 || plays < L`; otherwise "Play limit reached", not playable and skipped by the queue. | play/PlayRules.kt:15, play/Resolver.kt:12 |
| PLAY-12 | Resolver: for a track it reads the release (EP-03, stored), takes the stream URL for the track id, and checks the limit. A per-release answer is held 10 minutes, at most 20 releases. Stream URLs are fetched fresh, never stored; they expire. | play/Resolver.kt:32, :48, :65 |
| PLAY-13 | A stream URL on `*.bcbits.com` is used as it is. | play/Resolver.kt:32 |
| PLAY-14 | A `bandcamp.com/stream_redirect?...` URL is resolved natively (EP-11): path and query only, and the answer's Location is used. | play/Resolver.kt:48, bandcamp/StreamRedirect.kt:17 |
| PLAY-15 | The resolved URL must be https on `*.bcbits.com`, else the load fails. | play/Resolver.kt:48 |
| PLAY-16 | Resolver failures: Paused calls give CallsPaused(until, why); no connection gives Offline; others an I/O error. | play/Resolver.kt:14, :16, :58 |
| PLAY-17 | Error policy (`onError`): CallsPaused is Hold; a network cause (offline, unknown host, timeout, socket, TLS) is Wait; PlayLimitReached is Skip; not yet retried is Retry; 3 failures in a row with none sounding is Stop; otherwise Skip. One automatic retry, then the queue advances. | play/PlayRules.kt:17-31 |
| PLAY-18 | Notes (exact): "Slow connection. Loading…" after 5 s, "No connection. Still trying…", "The connection is too slow. Trying again shortly" (retry after 15 s), "No connection. Plays again when it's back", "Couldn't play these tracks", "Couldn't play this track", "Play limit reached", "Paused by Bandcamp's limit". | play/PlaybackService.kt:388-391 |
| PLAY-19 | Buffer: 10 minutes ahead; the player holds the network awake while playing; pauses when headphones unplug; audio use MUSIC; offline gives no retry delay. | play/PlaybackService.kt:114, :387 |
| PLAY-20 | Release builds log nothing about streams. | play/PlaybackService.kt:90 |
| PLAY-21 | Queue insert for a press inside an album: the album goes after the playing item and after earlier "queued" items; the list it came from carries on after it. Inserted items have `queued = true`; `queueAt(queue, current)` gives the position. | play/Tracks.kt:76, :84, :93 |
| PLAY-22 | `insertAlbum` returns the new queue and the index to start at; the queue's playlist metadata title is the source line. | play/Tracks.kt:84, MainActivity.kt:446-454 |
| PLAY-23 | Album step (|<< and >>|): move to the start of the next release in the queue, or back to the start of the one before (the start of an album = first item of the run of the same album). A track of an album counts as that album. | play/Tracks.kt:99, :93 |
| PLAY-24 | `unplayable`: a playlist track that cannot play (not streamable, play limit used up) is dimmed and cannot be pressed or added; it keeps its heart. | play/Tracks.kt:47 |
| PLAY-25 | `refsOf(release)`: streamable tracks only; `leadOf`: the story's lead track, else the most bought, else track 1. A track on an album opens the album (`wholeOf`). | play/Tracks.kt:107-113 |
| PLAY-26 | Share text: page URL of the track or release (from `tralbum_details` pages), read at press time and not kept; one share at a time; "Getting the link…" while reading; failure line "Couldn't share this" plus the status. | play/Tracks.kt:63, :70, MainActivity.kt:494 |
| PLAY-27 | Queue persistence: `SavedQueue(source, items, index, positionMs)` as JSON in the one `queue` row; saved on item transition and on pause; the next open restores it paused at the position. | play/TrackRef.kt:68, data/Db.kt:141 |
| PLAY-28 | Play press: the row of the current release pauses and resumes it rather than starting again; a press on another starts a new queue (`Scenes.starts`); pressing Play after a failure loads the track again. A press before the player has connected says "The player is starting. Try again in a moment." | MainActivity.kt:445, :456, :464 |
| PLAY-29 | "Nothing here can play" when a press has no streamable track. | MainActivity.kt:448 |
| PLAY-30 | Play all on an artist or label: the newest release now; each next release's lead track appended as its details land at press pace; at most 20 releases (`PLAY_ALL`); stops on Network, Paused or RateLimited. | MainActivity.kt:529-549, :183 |
| HEART-01 | Hearts state per item key: Off, On, Pending(on); On when the key is in `mine` (wished or owned), Pending while a toggle is in flight; the pending flag is always cleared in `finally`. | play/Hearts.kt:22, :31, :35 |
| HEART-02 | Toggle: resolve the fan id; a decide mutex makes two simultaneous surfaces one call; call EP-10 with `on` = not currently On. | play/Hearts.kt:35 |
| HEART-03 | On success of an add: `mine` row (key, owned=false, bandId) and an outbox `action_queue` row (key, "wishlist", now); of a remove: the `mine` row is deleted. On failure the state reverts and the line says "Couldn't update your wishlist" with Retry. | play/Hearts.kt:35, MainActivity.kt:510 |
| HEART-04 | Album heart wishlists the album only; a track heart that track only; the heart on now playing is the playing track's. | docs/specs/018-android-app/feature-spec.md:151 |

Verification: `T/play/PlayRulesTest.kt` (7), `T/play/ResolverTest.kt` (8), `T/play/TracksTest.kt` (12), `T/play/HeartsTest.kt` (8), `T/play/QueueStoreTest.kt` (3), `T/play/MediaItemsTest.kt` (2).

---

## 8. Lock screen, notification, car

| id | row | source |
|---|---|---|
| LOCK-02 | Notification and lock screen: cover, title, artist, previous, play or pause, next, then a heart button. | play/NowPlaying.kt:27 |
| LOCK-03 | After the heart, up to three playlist slots, one per top-three playlist, each named "Add to <name>" or "In <name>" (and a check icon) when the playing track is in that playlist; absent when there is no playlist. A slot toggles membership. | play/NowPlaying.kt:18, :27 |
| LOCK-04 | Custom commands: `dev.bandpass.HEART`, `dev.bandpass.PLAYLIST_0`, `_1`, `_2`. | play/PlaybackService.kt:394, play/NowPlaying.kt:22, :25 |
| LOCK-05 | The top three playlists follow recency (last added) until the person reorders in the Playlists screen; after that they are pinned by rank. The player, the notification and the car always show the same three in the same order. | data/Db.kt:94, data/Playlists.kt:172 |
| LOCK-06 | Controller gate: the app's own package, Android Auto, the Google assistant and Google search are admitted to the session; browsing and acting is allowed for those plus the system UI. Anything else is refused. | play/Library.kt:170-178 |
| CAR-01 | Lapsed session in the car: refused with "Log in on your phone" (AUTH_EXPIRED). | play/PlaybackService.kt:304, :371 |
| CAR-02 | Root has four children in this order: Playlists (`playlists`), Feed (`feed`), Wishlist (`wishlist`), Owned (`owned`). | play/Library.kt:165 |
| CAR-03 | At most 100 items per level (`LEVEL`). | play/Library.kt:158 |
| CAR-04 | Playlists: a folder per playlist, id `playlist:<id>`, title the name, subtitle "N tracks" or "1 track"; empty note "No playlists yet. Make one on your phone."; its children are tracks, origin `car`. | play/Library.kt:47-48 |
| CAR-05 | Feed: "Play all" (`all|feed`), then four folders in this order: "By fans you follow" (Following), "By supporters", "By release date", "Random" (`feed:<Order>`), then the feed's releases (`release:<type>:<id>:<band>|<level>`). The car feed uses the phone's selection with the order overridden and `reversed` false. | play/Library.kt:51, :160, play/Tracks.kt:116 |
| CAR-06 | Random in the car is seeded by `now / 86 400 000` (one shuffle a day). | play/Library.kt:150 |
| CAR-07 | Owned and Wishlist: "Play all" then releases (preorders excluded); empty note "Reading your collection…" or "Reading your wishlist…" while a read runs, else "Nothing here yet.". Read once per car session (`begin`/`read`). | play/Library.kt:54-56, :159, play/LibrarySources.kt:44 |
| CAR-08 | A release opens to an optional "Play from here" (`from:<id>`, only when the id has `|`) then its tracks (ids carry `?in=<parent>`, origin `car`). Play from here: lead tracks down the list from that release, up to 100. | play/Library.kt:60, :67-81, :135 |
| CAR-09 | Source line (queue title): "Playing from your feed", "Playing from your collection", "Playing from your wishlist", "Playing <playlist name>", "Playing a playlist", "Playing in the car". | play/Library.kt:93-95 |
| CAR-10 | Voice search: query of 2 or more characters; the last query's result is cached; at most 100 results; the best match is the first Track or Album (an album expands to its tracks). | play/Library.kt:109 |
| CAR-11 | A search request with a blank query resumes the last queue; with none: "Nothing to resume yet". A query with no result: "No match for that". A request with a title-less single item and an id expands the id. Anything else is played as given. | play/PlaybackService.kt:301-309, play/Library.kt (object CarPlay, see CarPlayTest) |
| CAR-12 | Browse error: "Couldn't open this right now" (I/O error). Lapsed: "Log in on your phone". | play/PlaybackService.kt:348, :371 |
| CAR-13 | The folders announce changes: when the playlists change the car's playlist levels are told. | play/Library.kt:163 |
| CAR-14 | Car metadata: media app only (`automotiveApp` uses media). | main/res/xml/automotive_app_desc.xml:1 |

Verification: `T/play/BrowseTreeTest.kt` (17), `T/play/CarPlayTest.kt` (4), `T/play/ControllerGateTest.kt` (3), `T/play/SessionCommandsTest.kt` (4), `T/play/PlaylistPlayableTest.kt` (1).

---

## 9. Sync (the Bandpass server)

Base URL is the build's `SYNC_SERVER`, https only. Every request: `Authorization: Bearer <token>`, redirects not followed, no cache; POST has `Content-Type: application/json`. Timeouts 20 s (5 s for Like, taste, scene asks). Response caps: 8 000 000 bytes general, 1 000 000 for recs and asks, 2 000 000 for scene names. 401 is Refused; any other failure Unreachable. Token form `bp_[A-Za-z0-9_-]{20,100}`.

| id | row | source |
|---|---|---|
| SYNC-01 | `GET /me` returns `{fanId}`; connecting stores the token only if it is accepted and the fan id matches the phone's own data (else "other-account"). | sync/Sync.kt:495, :720 |
| SYNC-02 | `POST /sync/heard` body `{since, add: [[key, atMs], ...]}` (at most 5 000 marks); answer `{seq, add: [[key, at]], more}`. The server drops from `add` what the sender just sent, refuses a bad pair for the whole body, and a heard record over its ceiling with 413. | sync/Sync.kt:46, :496, server/state.mjs:117 |
| SYNC-03 | Heard loop: rounds up to 50 (`MAX_ROUNDS`); pushes `heard.since(pushedAt - 1000)` in chunks of 5 000; each answer's `seq` is the next cursor; pulled marks are written only after all rounds. | sync/Sync.kt:825, :954 |
| SYNC-04 | `POST /sync/negatives` body `{since, add: [[kind,id]], remove: [[kind,id]]}`, kind `item` (key) or `fan` (digits); answer `{seq, set: [...]}` or only `{seq}` when nothing changed. Up to 10 rounds (`NEG_ROUNDS`). Clear = remove of everything the device last saw. At most 20 000 hidden. | sync/Sync.kt:501, :859, :955, server/state.mjs:145 |
| SYNC-05 | `POST /sync/playlists` body `{since, playlists: [{id,name,createdAt,lastAddedAt,rank,deleted}], tracks: [{playlistId,trackId,bandId,type,tralbumId,title,artist,album,artId,position,addedAt,removed}]}` (at most 500 lists, 2 000 tracks); answer `{seq, more, playlists, tracks}` less what the sender just sent. | sync/Sync.kt:76-77, :497, :897, server/state.mjs:224 |
| SYNC-06 | Playlist pull: cursor `listPushedAt - 1000`; at most 50 000 pulled rows (`MAX_PULLED`) and 50 rounds. A deleted playlist stays deleted. | sync/Sync.kt:897, :953 |
| SYNC-07 | `POST /sync/listens` body `{rows: [[key, atMs, seconds, outcome, origin|null, "phone", album|null, duration|null], ...]}` (at most 5 000); answer `{stored}`. The server stores a play once by (fan, key, at) and fills missing fields on a resend. | sync/Sync.kt:110, :498, server/state.mjs:168 |
| SYNC-08 | Listens are sent with `listensResent` flag: the first full resend sends all rows, afterwards `listenAt - 1 day`. | sync/Sync.kt:807 |
| SYNC-09 | `POST /sync/actions` body `{rows: [[key, "wishlist"|"cart", atMs, "phone"]]}`; answer `{stored}`; rows leave the outbox when accepted. | sync/Sync.kt:115, :499, server/state.mjs:186 |
| SYNC-10 | `POST /sync/misfits` body `{rows: [[sceneId, sceneName, key, trackId, atMs, reason|null]]}` (reason at most 300 chars, name at most 200); answer `{stored}`; rows leave the outbox when accepted; the server keeps one row per radio and track with the last reason. | sync/Sync.kt:88, :500, server/state.mjs:198 |
| SYNC-11 | `GET /recs` with `If-None-Match: <recsTag>`; 304 keeps the list; a 200 holds `{built_at, as_of, release, fan_id, served, items[], ...}` at most 200 items (`MAX_RECS`). | sync/Sync.kt:179, :504 |
| SYNC-12 | `GET /scenes/names` with the kept tag (index of radios with kind, sub, mixed, name, size); `GET /scenes` (the fan's own radios). Both tag-conditional; 404 means none yet. | sync/Sync.kt:556, :557 |
| SYNC-13 | `POST /like` body `{seeds: [[key, id]...], buyers: [ids]}` (at most 20 seeds, 200 buyers); statuses 200, 401, 404 (none), 409, 429 are meaningful. | sync/Sync.kt:243, :244, :530, :596 |
| SYNC-14 | Like answer: items with fields id, item, title, artist, band, label, art, released, track, type, plus a score; page cap 500; strings at most 300. | sync/Sync.kt:245, :246 |
| SYNC-15 | `POST /taste` body `{keys: [...]}` at most 2 000; answer scores 0..1 000 and `builtAt`. | sync/Sync.kt:299, :542 |
| SYNC-16 | `POST /scenes/album` body `{keys: [sorted...]}`: radios holding those albums; `POST /scenes/radio` body `{id}`: that radio's rows. | sync/Sync.kt:544, :558 |
| SYNC-17 | Once-a-minute rule: `run()` makes a real sync at most once a minute (`lastTry`); `syncNow` is called on app start, after a listen and after a heard mark; a Refused token quiets the sync until the process restarts. | sync/Sync.kt:802, :950 |
| SYNC-18 | Order inside one sync: heard loop first, then the parts hidden, playlists, plays, actions, misfits, recs. A part that is unreachable sets error `unreachable` but does not stop the others; Refused stops the run. | sync/Sync.kt:807-860 |
| SYNC-19 | Recs refresh: every hour from the background sync; every 1 minute when the screen asks (`list()`); `list(force=true)` ignores the wait. | sync/Sync.kt:745 |
| SYNC-20 | Sync state `SyncState`: fanId, heardSeq, pushedAt, syncedAt, error, listSeq, listPushedAt, listenAt, listensResent, negSeq, negOther, recsTag, recsBuiltAt, recsTriedAt, recsStanding. Error values `refused`, `other-account`, `unreachable`, `none`. | sync/Sync.kt:650, data/Settings.kt:69 |
| SYNC-21 | Status line (exact): "Not connected"; "Not connected. That token no longer works."; "This token belongs to another Bandcamp account."; "N change(s) waiting. Cannot reach the server."; "This phone's Not for me list belongs to another Bandcamp account."; "First sync running"; "Synced just now" / "Synced N min ago" / "Synced N h ago". List note: "Last built D Mon" after 3 days; ", the server did not answer" when the kept list is shown. | sync/Sync.kt:958, :234 |
| SYNC-22 | Connect messages: refused "That token was not accepted. Check it and paste it again."; unreachable "Cannot reach the server. The token was not saved." | MainActivity.kt:1571-1575 |
| SYNC-23 | Disconnect: forgets the token and sync state, empties the For you rows, and deletes the fan's radios file; first it clears the in-memory radio state so the next fan's are not taken with it. | sync/Sync.kt:738, MainActivity.kt:1577-1581 |
| SYNC-24 | Token storage: the token is sealed with a key in the platform's hardware keystore (alias `bandpass-sync`, AES-256-GCM, 12-byte random IV in front, Base64 without wrap) and kept in the preferences as the sealed text; never logged or sent to any host but the sync server. | sync/TokenBox.kt:25-27, data/Settings.kt:68 |
| SYNC-25 | Validators on every answer (Wire): reject unknown shapes without storing, strings cut to 200 (`TEXT`), `REASON_MAX` 300, name 100, ids 0..max. | sync/Sync.kt:46, :76-88, :215, :337 |
| SYNC-26 | Heard sync key form `[at]\d+`, `[t]\d+` allowed; at must be positive and no more than a day ahead. | server/state.mjs:117 |
| SYNC-27 | Caps on the server (client must stay under): 5 000 rows a request, 1 MiB a body (4 MiB playlists), heard 200 000, hidden 20 000, listens 1 000 000, misfits 20 000, playlist rows 200 000. | server/state.mjs:37-44, server/main.mjs:219-250 |
| SYNC-28 | Device string: every listens and actions row says `"phone"`. The server accepts only `web` and `phone` and refuses the WHOLE body with 400 for anything else. | sync/Sync.kt:94, server/state.mjs:33, :172, :188 |

Two phones for one fan (an Android and an iPhone, both sending device `phone`):

| id | finding | source |
|---|---|---|
| TWO-01 | Auth is by token only; the token has no device. Two phones with the same token are the same fan to the server. | server/state.mjs:106 |
| TWO-02 | Heard: `insert or ignore`; each row gets a server `seq`; each client holds its own cursor `heardSeq`; each pulls what the other pushed. No row is lost or missed. The one thing dropped from an answer is the key the caller itself just sent. | server/state.mjs:123, :132-135 |
| TWO-03 | Hidden (Not for me): union of adds from all devices; a removal reaches the others; the answer is the whole set; the version is per client. No loss. A Clear on one phone removes only what that phone last saw. | server/state.mjs:145-159 |
| TWO-04 | Listens: one row per (fan, key, at). Two phones playing the same track at the same millisecond collide into one row (in practice never); a resend fills missing fields only. The server cannot tell Android from iPhone, since both say `phone`; `device` is first write wins (coalesce). | server/state.mjs:176-177 |
| TWO-05 | Actions: primary key (fan, key, kind, at, device); `insert or ignore`; no loss. | server/state.mjs:191 |
| TWO-06 | Misfits: one row per (fan, radio, name, key, track); the later time's reason wins; no device column; no loss of a report, a later one for the same pair replaces the earlier reason. | server/state.mjs:206-208 |
| TWO-07 | Playlists: the server keeps the last version received of each row (`insert or replace`, new sequence number on every replace), so the other phone gets it on its next pull. Nothing is missed, but a concurrent edit to the SAME playlist or track row (rename, reorder, remove) on both phones between syncs is last-arrival-wins by server arrival, not by clock: one edit is overwritten and both converge on the later arrival. A delete of a playlist is sticky. | server/state.mjs:239-250 |
| TWO-08 | Net: neither client loses or misses a row of heard, listens, actions, misfits or hidden; playlists can lose one of two concurrent edits to the same row. If iOS sends a device other than `web` or `phone`, its listens and actions bodies are refused whole (400), so iOS must send `phone` or the server must add a value to `DEVICES`. | server/state.mjs:33, :172, :188 |

Verification: `T/sync/HeardSyncTest.kt` (14), `T/sync/NegativesSyncTest.kt` (9), `T/sync/PlaylistSyncTest.kt` (14), `T/sync/RecsSyncTest.kt` (16), `T/sync/LikeSyncTest.kt` (9), `T/sync/TasteSyncTest.kt` (9), `T/sync/SceneSyncTest.kt` (8), `T/sync/SceneAlbumWireTest.kt` (3), `T/sync/SyncStoreTest.kt` (3); shared bodies in `tests/fixtures/phone-wire.json`, `tests/fixtures/heard-pairs.json`.

---

## 10. Background work

| id | row | source |
|---|---|---|
| BG-01 | One unique periodic job, name `feed-refresh`, every 15 minutes (the platform's minimum), network required, keep an existing schedule. Cancelled when the background switch is off; (re)applied on every app open following the switch. | work/FeedRefresh.kt:26, :28, MainActivity.kt:434, :1587 |
| BG-02 | The job runs `refreshFeed` at background pace (FEED-01), then a sync (`syncNow`). It asks to be retried only when the failure is Network; any other failure ends the run until the next period. | work/FeedRefresh.kt:39 |
| BG-03 | Backfill (walk further back) runs only when the background switch is on, at background pace, and starts on app open and when connectivity returns. One at a time. | work/FeedRefresh.kt:70, MainActivity.kt:436, :622 |
| BG-04 | The background switch defaults on. | data/Settings.kt:30 |
| BG-05 | Foreground app: sync on each return to the front (at most once a minute, SYNC-17). | MainActivity.kt:440 |
| BG-06 | The web view page is created only when a call needs it and closed after 120 s idle (ENG-11); a background job must be able to make calls with no screen (ENG-01 and PLAT-02). | bandcamp/Engine.kt:66 |
| BG-07 | Audio continues with the screen off and the app in the background, pauses for a call and resumes after. | docs/specs/018-android-app/feature-spec.md:142 |

---

## 11. Theme

Dark only. Sources: `design/android/tide/tokens.json` (matches `ui/theme/Tide.kt`, pinned by `T/ui/TideTokensTest.kt`).

| id | row | source |
|---|---|---|
| THEME-01 | Colours: base gradient `#070912` top, `#05060C` mid, `#040509` bottom, angle 170; map base `#08090C`; map lines `#697387`, `#4B5569`, `#7D8C9B`; text `#ECEAF2`; muted `#9EA3BA`; disabled `#5F6480`; accent `#F2B9A5`; on accent `#2A1714`; accent tint 12% of accent; surface1 6%, surface2 9%, selected 16%, outline 16% of `#ECEAF2`; sheet gradient `#1D2338` to `#121729`, flat `#151A2C`; mini player `#2A2C44`; scrim `rgba(5,8,18,.6)`. | design/android/tide/tokens.json:4-18, ui/theme/Tide.kt:25 |
| THEME-02 | Type: UI face Bricolage Grotesque, numerics IBM Plex Mono, weights 400 and 500 only. Sizes (dp/sp; weight; line height): screenTitle 30/500/1.1, playerTitle 28/500/1.15, playerLinks 20/400, sheetTitle 24/500, rowTitle 17/400, body 16/400, secondary 14/400, caption 13/400, chip 13/400, time 12 mono, count 11 mono. | design/android/tide/tokens.json:19-33 |
| THEME-03 | Radii: chip 18, control 20, pill 28, row 20, card 26, artSmall 14, artRow 18, artGrid 20, artAlbum 24, sheet 32. | design/android/tide/tokens.json:34 |
| THEME-04 | Sizes: minTouch 48, play 84, transportSide 64, heartPlayer 64, playlistButton 56, row 64, trackRow 56, sheetRow 48, chipVisual 36, controlVisual 40, segment 44, search 56, miniPlayer 60, artRow 76, artPlayer 250, artAlbum 140, screenPad 20, playerPad 24. | design/android/tide/tokens.json:35-41 |
| MAP-01 | Unit: `u = width / 150`. Grid step 5u, margin 30u around the screen; grid size `nx = ((w + 2·margin)/step).toInt() + 2`, same for ny. Heights are floats. | ui/theme/TideMap.kt:131-134, :188 |
| MAP-02 | Three three-body systems seeded 11, 29, 47. Each body: angle `a = i·2.094 + r·0.9`, distance `0.7 + r·0.6`, speed `0.35 + r·0.35`, velocity tangential `(-sin a, cos a)·speed + (r - 0.5)·0.3`, mass `0.7 + r·0.6` (r a fresh random in [0,1) in that order: angle, distance, speed, vx noise, vy noise, mass). Then recentre positions and cancel total momentum. Kotlin's PRNG is not reproducible on iOS; any seeded generator is fine (decoration). | ui/theme/TideMap.kt:28-41 |
| MAP-03 | Dynamics: acceleration of body i = `-0.15·pos_i` (pull to the centre) + sum over j of `m_j·d / (r²+0.08)^1.5` with `d = pos_j - pos_i`, `r² = |d|²`. Leapfrog (kick half, drift, accelerate, kick half) with steps of at most 0.004. | ui/theme/TideMap.kt:46-66 |
| MAP-04 | Time: `dt = clamp(now - last, 0, 0.25)` seconds (0 on the first frame); each system advances `dt · 0.1333 · speed` with speeds 1.0, 0.7, 1.3 for systems 1 to 3. `t = seconds / 3` is the slow clock for everything else. | ui/theme/TideMap.kt:126-130, :187 |
| MAP-05 | Layout (centre x as a fraction of width, centre y as a fraction of height, size in u): main `[0.30,0.25,34], [0.68,0.58,46], [0.38,0.85,26]`; player `[0.50,0.32,48], [0.75,0.73,30], [0.25,0.87,22]`. The player layout is used while the player is the screen. | ui/theme/TideMap.kt:193-194 |
| MAP-06 | Height at a grid point (x, y in pixels): `v = 0.22·sin(xu·0.031 + t·0.07)·cos(yu·0.023 - t·0.05) + 0.12·(sin(xu·0.05)·cos(yu·0.05 - t·0.09) + cos(xu·0.05)·sin(yu·0.05 - t·0.09))` with `xu = x/u`, `yu = y/u`; plus for each of the nine peaks `m·s2 / (dx² + dy² + s2)` where the peak is at `(cx + body.x·size, cy + body.y·size)` (cx, cy from the layout in pixels, size in pixels = layout size·u), `m` is the body mass, `s2 = (size·0.8)²`, and dx, dy are in pixels. | ui/theme/TideMap.kt:147-174 |
| MAP-07 | Contours: 16 levels `-0.25 + i·0.16`; every 5th (index 0, 5, 10, 15) is an index line, the rest ordinary. Marching squares on corners a b (top), d c (bottom); `case = (a>L ? 8:0) | (b>L ? 4:0) | (c>L ? 2:0) | (d>L ? 1:0)`; skip 0 and 15; edges 0 top, 1 right, 2 bottom, 3 left, each edge point interpolated linearly from the two corners of that edge (so neighbours share ends exactly). Segments: cases 1,14: (3,2); 2,13: (2,1); 3,12: (3,1); 4,11: (0,1); 6,9: (0,2); 7,8: (0,3); 5: (0,3) and (2,1); 10: (0,1) and (2,3). | ui/theme/TideMap.kt:70-94, :189 |
| MAP-08 | Lens: `z = 1 + 0.035·sin(t·0.06)`; for each segment end, `d = p - centre`, `r2 = |d|²/w²`, `g = lensFactor(r2, 0.27, z)`, `p' = centre + d·g`; `lensFactor`: `s = sqrt(r2)`; if 0 return z; `rho = z·s`; three Newton steps `rho -= (rho + k·rho³ - z·s)/(1 + 3k·rho²)`; return `rho/s`. | ui/theme/TideMap.kt:97-103, :137-138, :176-184, :190 |
| MAP-09 | Channels c = 0, 1, 2: `turn = degrees(sin(t·0.13·(c+1)·0.7 + c·2.1)·0.04)` (negated for c = 1); `scale = (1 + sin(t·0.11 + c·1.7)·0.03)·[0.97, 1, 1.03][c]`; `drift = (sin(t·0.17 + c·2.1)·4u, cos(t·0.15 + c·1.3)·4u)`. | ui/theme/TideMap.kt:139-144, :191 |
| MAP-10 | Drawing (one frame): render the ordinary lines at 1 px hairline white alpha 0.12 and index lines white alpha 0.24 into a half-resolution layer (scale 0.5). Three copies of it, each tinted by one of the three line colours (multiply), each rotated by its `turn` about the layer centre, scaled by its `scale`, translated by its drift (halved for the half layer), added together (plus blend). | ui/theme/TideBackground.kt:73-93 |
| MAP-11 | Tilt-shift: the sum is blurred with radius `3u` (a soft layer); a sharp layer is the unblurred sum masked by a vertical gradient centred at `fy = halfHeight·(0.5 + 0.28·sin(t·0.05))` with `band = halfHeight·0.12`: transparent at `fy - 2·band`, opaque at 30%, opaque at 70%, transparent at `fy + 2·band`. | ui/theme/TideBackground.kt:95-102 |
| MAP-12 | Streak: the sum blurred horizontally only, radius `6u`, alpha 0.7, added (plus) on top. | ui/theme/TideBackground.kt:104-106 |
| MAP-13 | Compositing order: fill with `#08090C`; scale 2 and draw soft, sharp, streak; then grain; then vignette. | ui/theme/TideBackground.kt:107-115 |
| MAP-14 | Grain: a 180 dp square white-noise tile (seed 180, grey bytes 0..255), tiled, overlay blend, alpha 0.16, shifted by a random offset each frame. | ui/theme/TideBackground.kt:110-111, :126-130 |
| MAP-15 | Vignette: radial gradient centred, transparent until 0.316 of the radius, black alpha 0.85 at 1, radius `0.633·width`, vertically stretched 1.9, drawn over an area three screens big. | ui/theme/TideBackground.kt:112-115 |
| MAP-16 | Cadence: a frame, then a 55 ms pause (about 15 fps); paused while the app is stopped or the screen is covered; one still frame when the system's animation scale is 0. | ui/theme/TideBackground.kt:59-65, :122 |
| COV-01 | Cover lines (colours for the map from the playing cover): take the cover as 48x48 pixels; for each pixel convert to OKLab (matrices in the source), skip it if chroma < 0.035 or L < 0.12 or L > 0.95; bin the hue in 24 bins of 15 degrees, counting pixels and summing a and b per bin. | ui/theme/CoverLines.kt:34-43, :70-76 |
| COV-02 | If fewer than 10% of pixels are coloured (or none), keep graphite (the three line colours of THEME-01). | ui/theme/CoverLines.kt:44 |
| COV-03 | Winning bin: highest `count + 0.5·(count of the two neighbours)` among bins with pixels; hue and chroma from the mean a, b of that bin; chroma = `min(mean chroma, 0.20)`. | ui/theme/CoverLines.kt:27, :46-48 |
| COV-04 | The three channel colours: for channel i keep that graphite colour's OKLab lightness and use hue `h + (i - 1)·14 degrees`; chroma is the largest up to the cap that stays in sRGB, found by 16 steps of bisection (chroma gives way, never hue or lightness). | ui/theme/CoverLines.kt:49, :85-91 |
| COV-05 | Applied with a 1 200 ms colour fade; the last cover's colours stay while the next loads. | ui/theme/CoverLines.kt:52-58 |
| RCOV-01 | Random generator `Chance(seed)` is mulberry32 on 32-bit ints: `s += 0x6d2b79f5; t = (s ^ (s >>> 15)) * (1 | s); t = (t + (t ^ (t >>> 7)) * (61 | t)) ^ t; return ((t ^ (t >>> 14)) as unsigned 32-bit) / 4294967296`. All arithmetic wraps at 32 bits. Pinned: seed `11746 * 7919` gives 0.085815, 0.548197, 0.938105 (6 places). | ui/Covers.kt:44-52, T/ui/CoversTest.kt:25 |
| RCOV-02 | Seeds: a radio's is `(id * 7919).toInt()` (wrapping to 32 bits); a kind's is `"cat <name>".fold(7){a, c -> a*31 + c.code}` (32-bit wrapping). | ui/Covers.kt:111-112 |
| RCOV-03 | From the seed, in this order: four hills each `(angle = r·2π; d = 34 + r·34; x = 50 + d·cos a, y = 50 + d·sin a; amplitude = 0.7 + r·0.8; radius = 15 + r·14)`; then `p1 = r·6`, `p2 = r·6`; then `jitter = (r - 0.5)·18`. Hue = `kind.hue + jitter` degrees. Pinned: radio 11746 in "Bass & garage / UK bass" has jitter 4.8461. | ui/Covers.kt:60-64 |
| RCOV-04 | Tones in OKLab at the cover's hue, then to sRGB: ground L 0.20 C 0.04; line L 0.78 C 0.10; ink L 0.93 C 0.05. | ui/Covers.kt:65-68 |
| RCOV-05 | Height field N = 53 per side, step 2, edge offset 2 (grid point = i·2 - 2) in a 100 box. The mark (a polyline set drawn in a 24 box) is scaled by 2.55 and offset by `50 - 12·2.55`; the field is `0.16·sin(x·0.05 + p1)·cos(y·0.045 + p2) + 0.10·sin((x+y)·0.07 + p2)` plus the hills `a·r²/(dx² + dy² + r²)` (r the hill radius); then with `e = max(0, sqrt(nearest squared distance to a mark vertex) - 4.5)`: `value = v·(1 - exp(-(e/17)²)) + 1.75·exp(-e/13)`. | ui/Covers.kt:70-81, :106-107 |
| RCOV-06 | Levels: `[99]` then 13 levels `0.12 + i·0.135`; index every 4th (so the fourth real level is the first index line); the same marching-squares routine as MAP-07. | ui/Covers.kt:109, :86 |
| RCOV-07 | Draw: fill with the ground; scale `px/100`; ordinary lines width 0.8 in the line tone at alpha 0.28 pre-composited over the ground (solid, so overlapping pieces do not show seams), index lines width 1.0 at alpha 0.62; round caps and joins; then the mark with ink, width 1.8, a dot filled when its radius is above 0, a path closed when its first and last points are equal. | ui/Covers.kt:84-101 |
| RCOV-08 | Sizes: row 240 px, tile 480 px; drawn once, off the main thread, kept in an in-memory cache of 32 MB; the ground colour shows until drawn. | ui/Covers.kt:116-118 |
| RCOV-09 | Marks: a table "Kind" or "Kind/Sub" to polylines (82 entries; every kind has one; no mark names a sub that is not in `server/scene-kinds.json`). | ui/Marks.kt, T/ui/CoversTest.kt:44 |

---

## 12. Kotlin tests: what each pins, and whether it ports to Swift

"As is" means the cases and numbers carry over unchanged to XCTest with the same fixtures; "logic" means the cases carry over but the harness (clock, fakes, storage) is rewritten; "no" means it tests an Android mechanism.

| id | file (cases) | pins | port |
|---|---|---|---|
| TEST-01 | FixturesTest (1) | the extension's captures load as shared resources | as is |
| TEST-02 | bandcamp/AdaptersTest (28) | every adapter on the checked-in fixtures | as is |
| TEST-03 | bandcamp/LikeAdaptersTest (7) | collectors, link parsing, search matching | as is |
| TEST-04 | bandcamp/BridgeTest (3), EngineSettingsTest (1) | request encoding and the trust rule; settings values | logic (the settings names differ) |
| TEST-05 | bandcamp/PacerTest (13) | caps, pace, 429, 5xx backoff, challenge, resets | logic (injected clock) |
| TEST-06 | bandcamp/StreamRedirectTest (5) | the redirect rules | logic |
| TEST-07 | data/SchemaTest (12) | table shapes and migrations | no (Room); re-pin the iOS store's own migrations |
| TEST-08 | data/FeedRefreshTest (15), CollectionReadTest (14), FollowingTest (5), SlowOrderTest (7), HomeStatsTest (4), ArtistLabelTest (3) | the walks, resumes, reads, caps | logic |
| TEST-09 | data/FanPicksTest (2), LikeLinksTest (6), NegativesTest (7), PlaylistExportTest (3), PlaylistsTest (11), RadioKeptTest (2), SettingsTest (2) | stores and files | logic |
| TEST-10 | feed/FeedOrdersTest (12), ListRankingTest (8) | the orders, ties, filters (Random cases cannot match numerically) | logic |
| TEST-11 | feed/KindsTest (8), ScenesTest (10), SceneFilterTest (5), SceneListsTest (2), SearchTest (4) | the radio tree, search, discover | as is |
| TEST-12 | feed/LikeTest (19), RecsTest (6), TasteScoresTest (6) | Like rows, variety, views, taste order | as is |
| TEST-13 | play/PlayRulesTest (7), ResolverTest (8), TracksTest (12), HeartsTest (8), QueueStoreTest (3), PlaylistPlayableTest (1), MediaItemsTest (2) | heard, errors, resolver, queue rules, hearts, the item mapping | logic |
| TEST-14 | play/BrowseTreeTest (17), CarPlayTest (4), ControllerGateTest (3), SessionCommandsTest (4) | the car tree, voice decisions, gate, commands | logic |
| TEST-15 | session/LoginRulesTest (6), WhoTest (3) | navigation and session rules | as is |
| TEST-16 | sync/HeardSyncTest (14), NegativesSyncTest (9), PlaylistSyncTest (14), RecsSyncTest (16), LikeSyncTest (9), TasteSyncTest (9), SceneSyncTest (8), SceneAlbumWireTest (3), SyncStoreTest (3) | bodies and answers against `tests/fixtures/phone-wire.json`, loops, cursors, status lines | logic (bodies as is) |
| TEST-17 | work/FeedScheduleTest (2) | the schedule's name, period and policy | no |
| TEST-18 | ui/CoverLinesTest (3) | grey keeps graphite; each line keeps graphite lightness and the cover's hue within 20 degrees, chroma 0.05..0.20; the most common hue beats the most vivid | as is |
| TEST-19 | ui/CoversTest (3) | mulberry numbers, determinism, same ink, all 16 kinds drawn | as is (the bitmap check needs a rendering context) |
| TEST-20 | ui/TideMapTest (4) | contours are closed circles at their level; bodies keep their centre; the lens inverse; a frame under 6 ms | logic (body numbers differ) |
| TEST-21 | ui/TideTokensTest (4) | colours, sizes, type, icons against the tokens | logic |
| TEST-22 | ui/WeeksTest (6), ListPositionTest (2), HeldTest (1), NoticeTest (2), TasteOrderTest (2) | week labels across a clock change and a Sunday-first locale, list place, held release, notice timing, taste line ownership | as is |
| TEST-23 | ui/*ScreenTest, ui/StatesAndAccessTest (25), ui/RadioShotsTest (9) | screens | no (screen file) |

---

## 13. What depends on an Android-only mechanism

For each: what it must achieve, not how.

| id | mechanism | must achieve | source |
|---|---|---|---|
| PLAT-01 | WorkManager periodic job | Refresh the feed and sync about every 15 minutes with the app closed, only on a connection, set once and kept; off when the switch is off. If the OS cannot promise a period, the app must still refresh on open when older than 5 minutes (FEED-10). | work/FeedRefresh.kt:28 |
| PLAT-02 | Web view living with no screen | A Bandcamp call must work from a background run with no visible page (BG-02): a logged-in browsing context with the person's cookies that can run the ENG-04 fetch. | bandcamp/Engine.kt:48 |
| PLAT-03 | Media3 resolving data source | The player asks for a track's stream URL at load time, from the item's `bandpass://` identity, never earlier, with failures mapped to PLAY-17. | play/Resolver.kt:32 |
| PLAT-04 | Controller gate | Only the app, the car system and the voice assistant may control or browse; others are refused. | play/Library.kt:170 |
| PLAT-05 | Hardware keystore | The sync token is stored sealed by a key that never leaves the device and is unreadable by other apps; not backed up. | sync/TokenBox.kt:25 |
| PLAT-06 | Share and VIEW intents | Text shared to the app and a tapped bandcamp.com link open the app; a share is held until read once and never stored, logged or sent to the server; a reopen from history does not replay it; its link is looked up at most every 30 s. | MainActivity.kt:211, :217 |
| PLAT-07 | Media session and notification | Lock screen and notification controls with cover, previous, play, next, heart and up to three playlist toggles (LOCK-02 to LOCK-04); car browsing and voice (CAR-*). | play/NowPlaying.kt:27, play/Library.kt:165 |
| PLAT-08 | Foreground media service | Audio keeps playing in the background and with the screen off. | main/AndroidManifest.xml:1 |
| PLAT-09 | Notification permission | Asked at the first play on the OS versions that need it. | MainActivity.kt:449 |
| PLAT-10 | File pickers | Export and import of playlists by a file the person chooses (`bandpass-playlists.json`; JSON, text or octet-stream). | MainActivity.kt:333, :340 |
| PLAT-11 | Cookie store flush | Session cookies survive process death. | bandcamp/Engine.kt:98 |
| PLAT-12 | Connectivity callback | The `online` flag (ENG-28) feeds the slow-vs-offline words and backfill restart. | Net.kt:13 |
| PLAT-13 | Animator scale setting | One still frame when the person turned animations off (MAP-16). | ui/theme/TideBackground.kt:56 |
| PLAT-14 | Shared-element transitions | A cover travels from a tile to its open radio (034); screen-level. | ui/Covers.kt:121 |
