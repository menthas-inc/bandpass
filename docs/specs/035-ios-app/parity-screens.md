# 035 iOS parity checklist: everything a person can SEE or PRESS

Source of truth: the Android app as it is in the working tree on 2026-12-15 (including the uncommitted spec 034 AC-7 "Doesn't belong" edits). Where code and spec disagree the code is ported and the disagreement is in the section "Code/spec disagreements" at the end.

File references: `M` = `android/app/src/main/java/dev/bandpass/MainActivity.kt` (1,664 lines; lines from 722 on include the AC-7 edit). Everything else is relative to `android/app/src/main/java/dev/bandpass/`: `Screens.kt`, `Feed.kt`, `Recs.kt`, `Radio.kt`, `Player.kt` (all under `ui/`), `feed/Like.kt`, etc. Line numbers drift while another session edits; the quoted words are the contract.

Notation: "spoken" = the contentDescription (VoiceOver accessibilityLabel). "Persists" = remembered: `settings` (survives launches), `saveable` (survives rotation, back and process death, not a cold start), `memory` (this process only), `held` (list scroll place, process only, `ui/ListPosition.kt:18`), `none`. dp are Android density-independent pixels; "48 dp touch" means a 44 pt minimum hit area on iOS at least.

## 0. Route list (the NavHost, `M:870-1599`)

Start destination `home`. No bottom bar; every other page is a full screen on a back stack (predictive back).

| Route | Args | Screen | Section |
|---|---|---|---|
| `home` | none | Home | HOME |
| `feed` | none | Feed (+ filter sheet, internal state) | FEED, FSHEET |
| `foryou` | none (needs connection, else pops) | For you | FORYOU |
| `like/{id}` | id: String (a link record id; `LIKE_ROUTE`, `M:285`) | Like this list | LIKE |
| `recent` | none (needs connection, else pops) | Recent lists | RECENT |
| `history` | none | History | HIST |
| `collection/{tab}` | tab: `Owned` / `Wishlist` / `Playlists` | My collection (three tabs) | OWNED, WISH, PLS |
| `playlist/{id}` | id: String | One playlist | PL |
| `album/{type}/{id}/{band}?track={track}` | type: String (`a` or `t`), id: Long, band: Long, track: Long default 0 | Album | ALB |
| `band/{id}` | id: Long | Artist or Label (decided by the data) | BAND |
| `following` | none | Following | FOLLOW |
| `search` | none | Search | SRCH |
| `fans` | none | Fans to follow | FANS |
| `fan/{id}` | id: Long (pops if the fan is not in the list) | Fan page | FAN |
| `radio` | none (connected only, else pops) | Radio landing | RADIO |
| `radio/yours` | none (connected only) | Your radios | YOURS |
| `radio/group/{name}` | name: `Dance` / `Listening` | Radio group | GROUP |
| `radio/kind/{i}?sub={sub}` | i: index into the 16 kinds; sub: String nullable (subgroup to open at) | Radio kind | KIND |
| `scene/{id}` | id: Long (connected only) | One radio's list | SCENE |
| `admin` | none | Settings | ADMIN |

Not routes, drawn over or instead of the NavHost:

| Surface | Section |
|---|---|
| Lapsed screen (replaces the whole NavHost while `Session.State.Lapsed`, `M:868`) | LAPSED |
| Login (separate Activity `LoginActivity`, Bandcamp's own page in a web view) | LOGIN |
| Mini player (floating, bottom) | MINI |
| Player (full-screen overlay, `expanded` flag), incl. the turned cover | PLAYER |
| Queue sheet (full-screen overlay, `queueOpen` flag) | QUEUE |
| Add-to-playlist sheet (modal bottom sheet) | ADDSHEET |
| Doesn't belong dialog (AC-7, alert dialog) | MISFIT |
| Snackbar host (all notices) | SNACK |
| Shared primitives used on many screens | G |
| Words supplied by other files (statuses, notes, player errors) | WORDS |
| System surfaces: share target, link opener, media notification, lock screen, Android Auto, system pickers/prompts | SYS |
| Radio cover art (generated) | COVER |

Argument encodings: `album/…?track=` is the highlighted/lead track id; Feed rows of a track with an album open the album (`album/a/{albumId}/{band}?track={itemId}`, `ui/FeedModel.kt:38`). `radio/kind/{i}?sub=` encodes the subgroup with URI encoding.

---

## G. Shared primitives (rows referenced by the screens)

- G-01 Theme: dark only, portrait only, edge-to-edge; light status/nav bar icons whatever the phone's mode. Persists: n/a. `M:188`; spec 018 item 1.
- G-02 Background: a "tide" contour-line background behind every screen, animated while no player/queue overlay is up (`running = !expanded && !queueOpen`), line colours taken from the loaded track's cover (art size 16), graphite with nothing loaded. `M:861,1624,1649`.
- G-03 Room for the mini player: pages leave bottom room (`playerRoom`) only while the mini player is drawn (a track is loaded, player and queue closed, not lapsed). `M:860`, `Screens.kt:91-102`.
- G-04 Back: system back / swipe pops one screen; Back from Home leaves the app. Every screen also has its own Back icon (spoken "Back", 48 dp). Back closes a sheet, the player, the queue or a turned cover first (see each section). `Common.kt:56`.
- G-05 Icon-only control: 48 dp touch whatever the drawn size, with a spoken label. `Common.kt:55-66`.
- G-06 Heart (wishlist): outline = not on wishlist, filled accent = on, filled at half strength while pending. Spoken: "Wishlist <name>, on your wishlist" / "Wishlist <name>, not on your wishlist" / "Wishlist <name>, updating". Press toggles at once (pending), writes to Bandcamp; success on a Wishlist row removes the row (`onOff = collection.remove`). Failure: snackbar "Couldn't update your wishlist" (+ ". <status words>" when no connection/paused) with action "Retry" (retry re-toggles). The same state shows on every surface that draws the item (one subscription per item key). Persists: server (Bandcamp) and local `mine` table. `Common.kt:68-79`, `M:510-522`.
- G-07 Play button on rows/cells/tiles: spoken "Play <title>" / "Pause <title>" (Pause only when that item is the current one AND sound is playing or starting, `LocalSounding`); a thin accent ring spoken "Starting" while the press waits for sound (a still ring when system animations are off); disabled look when disabled. `Common.kt:96-109`.
- G-08 Row play wash: the row of what is playing has a wash and spoken state "Playing"; its title turns accent. `Common.kt:195`.
- G-09 Long press menu on list rows ("Likeable"): long press opens a small menu with "More like this" (icon; spoken "More like this, <title>"; only when connected) and "Share" (icon; spoken "Share <title>") where the row has no share icon; long-click label "see more for <title>". With neither entry the row has no long press. `Common.kt:203-230`.
- G-10 More like this icon (visible control beside Play on pages and the third control on rows): spoken "More like this, <name>"; absent when not connected. `Common.kt:225`.
- G-11 Share icon (WithShare): spoken "Share <name>"; opens the system share sheet with text "<title> by <artist>\n<link>" (album: the album title; a lead track stands for its album). While the link is read: snackbar "Getting the link…"; failure "Couldn't share this" (+ status words); one share at a time. `Common.kt:233`, `M:494-508`, `play/Tracks.kt:63-67`.
- G-12 Filter chip (feed, For you): pill with name and the count it alone keeps in mono; filled light when on, outlined when off; spoken state "On"/"Off", role switch. `Feed.kt:199-213`.
- G-13 List chip (collection, band, fan page; same look as G-12): `Collection.kt:180-192`.
- G-14 Order button: accent-tint pill with sort icon (rotated 180 when reversed) and the order's name; spoken "Order: <label>. Change the order" (lists with a menu) or "Order: <label>. Sort and filter" (feed). `Band.kt:185-194`, `Feed.kt:120-127`.
- G-15 Order menu on lists (ListControls): items in this order: "<position name>", "Supporters", "Bought by fans you follow", "Your taste", "Random". Chosen item in accent with spoken state "Chosen, tap to reverse" ("Chosen, tap to shuffle again" for Random). Choosing the chosen one reverses (Random: reshuffles with a new seed); choosing another sets it forward. Position name: Owned "Purchase order", Wishlist "Date added", Artist/Label/Fan page "Newest first". Chosen order label words: `<position>` / `<position>, reversed`; "Supporters, most first" / "Supporters, fewest first"; "Fans you follow, most first" / "Fans you follow, fewest first"; "Closest to your taste first" / "Furthest from your taste first"; "Random". `Band.kt:164-183`, `Collection.kt:70-76`.
- G-16 Taste line (under the order controls when set): politely-announced muted line; "Try again" button when retry applies. Words: "Sorting by your taste…" while asking; "Sorted by your taste, N of M scored" (counts "%,d"); "Nothing here has a score yet."; "Your taste needs the Bandpass server."; "Your taste is built overnight. Nothing to sort by yet."; "Your taste: the server did not answer" or "Your taste: no connection" with Try again. Choosing Your taste asks for scores first and takes the order only when some landed; any other order is taken at once. Scores are memory only (never stored), one holder for every list; asked in runs of 2,000 keys. `Feed.kt:366-373`, `feed/Taste.kt:10-80`, `ui/TasteOrder.kt`.
- G-17 Your scenes (spec 033) chips in a list's chip row: heading "Your scenes"; "None" (spoken "Show every scene", shown while any is on); one chip per scene with its count; "More (N)" (spoken "More scenes, N") expands; the first 8 are drawn plus any on; a last chip "Not in your scenes" with count. In sheets the same as switch rows under head "Your scenes" with "None" and "More scenes (N)". Nothing drawn when not connected, no atlas, no own scenes, or nothing answered. Scene choices are per list and memory only. `SceneChips.kt`, `feed/SceneFilter.kt`.
- G-18 Slow-order progress: a line "Reading %,d of %,d" with "Stop" (48 dp); after a press reads 800, "Read the next 800" (accent) while more are missing; at most 800 per press. `Collection.kt:194-201`, `data/SlowOrder.kt:19`.
- G-19 Status line (top of a list): see WORDS-01. `Common.kt:146-157`.
- G-20 Placeholder (one muted sentence centred, optional accent action). `Common.kt:160-167`.
- G-21 Name link: plain text that opens the artist/album; 48 dp touch around it. `Common.kt:173`.
- G-22 List position: every list screen remembers its scroll place (and restores it once its rows arrive) while the app runs. Persists: held. `ui/ListPosition.kt`.
- G-23 Heard mark on list-row art corner: heard = headphones-with-check on ochre, spoken "<title>, heard", not pressable; not heard = bare headphones on a dark chip, spoken "Mark <title> as heard", press marks the row heard now (heard record syncs). 48 dp touch centred on a 24 dp chip. `Feed.kt:262-277`.
- G-24 List row anatomy (feed, For you, Like this, scene lists, fan page): art (artRow size, art id size 16), title (1 line, accent while playing), artist (muted, plain text), then avatars (up to 3 overlapping 18 dp) + a 2-line caption; then Heart (G-06), a filled accent Play circle (44 dp visible, G-07, 22 dp glyph), and More like this icon when connected. Share is on the long press. Press on the row opens it. `Feed.kt:224-260`.
- G-25 Offline phrasing: a server line while the phone has no connection is replaced by "No connection" (`Net.away`). `Net.kt:19`.

---

## HOME (`home`)

Data: Room `feed`, `play.heardFlow`, `mine`, `following`, `recs`, playlists count, `collection.heartedSince/boughtSince`, `play.heardAlbumTimes/heardAlbumCount`; `settings.recSelection`, `prefs.refreshedAt`, sync state (`connected`), `FanPicks` list + hidden fans. No network call on draw. `M:877-936`, `Screens.kt:133-189`.

- HOME-01 Mark: ochre brand mark, 28 dp, decorative, left of the search pill. Not pressable. `Screens.kt:143`
- HOME-02 Search pill: text "Search Bandcamp" (muted, search icon). Press: opens `search`. Role button. `Screens.kt:144-148`, `M:933`
- HOME-03 Gear: spoken "Settings". Press: opens `admin`. `Screens.kt:149`, `M:931`
- HOME-04 Week card: heading "This week"; three stats each a number (`%,d`) over a caption: "heard" (this week's albums heard, the last of 14 weekly buckets), "hearted" (accent), "bought"; to the right a 14-week line of "albums heard each week" with the last week dotted, short month names under the weeks that start a month. Spoken line: "Albums heard each week, last 14 weeks: <n, n, …>". Not pressable. Weeks start on the locale's first day, in the phone's zone. hearted/bought = collection rows added since this week's start. `Screens.kt:152,192-236`, `M:903-915`, `ui/Weeks.kt`
- HOME-05 Feed tile: heading "Feed"; line "<n> unheard" (`%,d`, "1 unheard"); three newest feed covers fanned (64 % wide, stepping 28 % right, 9 % down; newest on top); spoken "Feed, <n> unheard, <age>" where age = "Updated just now" / "Updated N min ago" / "Updated N h ago" / "Updated N d ago" / "Not updated yet" / "Refreshing…" (while a refresh runs). Press tile: opens `feed`. Unheard = feed items not heard. `Screens.kt:158,240-262`, `M:911`, `ui/FeedModel.kt:72-82`
- HOME-06 Feed Play: on the front cover's bottom-right corner (48 dp touch, accent circle, glyph play); spoken "Play the feed". Press: plays the unheard feed items' featured tracks in feed order (items with no featured track skipped) as "Playing from your feed", key `feed` (a press while that is current pauses/resumes instead). `Screens.kt:253`, `M:930`
- HOME-07 For you tile (only while connected, i.e. a sync token is held): heading "For you"; lines in order (each muted): count then note. Count: none when there is no list; "Nothing left in this list. It is rebuilt every night." when the list is empty after owned/wished are out; "<shown> of <total> albums" when any For you filter is on; "1 unheard"; "<n> unheard". Note: the standing note or "Loading…" (see WORDS-05). Three first rec covers. Spoken "For you" + ", <line>" for each line. Press: opens `foryou`. `Screens.kt:159-162`, `M:887-902`
- HOME-08 For you Play: spoken "Play For you", present only when a list exists with rows. Press: plays the screen's filtered rows (lead tracks) as "Playing from For you", key = first row key or `foryou`. `M:928`
- HOME-09 Fans to follow tile: heading "Fans to follow"; line: "Not connected" (no token) / "None yet" (list empty) / "All gone through" (all removed) / "<n> to go"; up to three round fan photos (`imageUrl(id, 9)`) of the first remaining fans that have one; no Play; always drawn. Spoken "Fans to follow, <line>". Press: opens `fans`. `Screens.kt:168`, `M:917-922`
- HOME-10 Radio tile: heading "Radio"; second line "Play a radio" (connected) or "Not connected"; a still of the contour map with a radio-tower glyph where covers go; spoken "Radio, play a radio" / "Radio, not connected". Connected: press clears Radio's search, the discover trio and the play counts then opens `radio`; not connected: nothing to press, graphite look. `Screens.kt:266-284`, `M:926`
- HOME-11 Shelf Owned: icon (58 dp, accent), "Owned" + count `%,d` (muted). Press: `collection/Owned`. Count = owned items in `mine`. `Screens.kt:175,303-313`, `M:932`
- HOME-12 Shelf Wishlist: "Wishlist" + count (accent). Press: `collection/Wishlist`. `Screens.kt:176`
- HOME-13 Shelf Playlists: "Playlists" + count of playlists. Press: `collection/Playlists`. `Screens.kt:177`, `M:934`
- HOME-14 History row: "History" + count of albums heard ever (`%,d`). Press: `history`. `Screens.kt:183`
- HOME-15 Following row: "Following" + count of followed bands. Press: `following`. `Screens.kt:184`
- HOME-16 Recent lists row: "Recent lists" + count; drawn only when connected and the count is 1 or more. Press: `recent`. `Screens.kt:185`, `M:914`
- HOME-17 Layout: tiles in two pairs (Feed|For you; Fans to follow|Radio); the pair falls back to a spacer when a tile is absent; the shelf and the log rows follow. No pull-to-refresh, no empty state. Persists: none. `Screens.kt:139-188`
- HOME-18 App-start side effects (not visible controls but visible results): opening refreshes a feed older than five minutes quietly; applies the background switch; syncs when the app comes to the front (at most once a minute); starts the release-details backfill (again when the connection returns). `M:432-440,622`

## FEED (`feed`)

Data: Room `feed` items and runs, `heard`, `mine`, buyers cache, feed fans; settings `selection`; Bandcamp feed endpoints (refresh, reach, rebuild, load); server `POST /taste` (scores) and `POST /scenes/album` (cuts) when connected. `M:1041-1107`, `Feed.kt:75-165`.

- FEED-01 Back: spoken "Back". `Feed.kt:111`
- FEED-02 Age text: right-aligned muted, words as HOME-05 age. `Feed.kt:113`
- FEED-03 Refresh icon: spoken "Refresh the feed". Press: refreshes now with the press pace; while running the age reads "Refreshing…" and the status line "Refreshing…". If another run (background) holds the feed: snackbar "The feed is already being read. Try again in a moment." `Feed.kt:114`, `M:430,402-405`
- FEED-04 Title "Feed" (heading). `Feed.kt:116`
- FEED-05 Order button: accent-tint pill, text = current order's words (forward or backward: see FSHEET-05), sort icon rotated when reversed; spoken "Order: <label>. Sort and filter". Press: opens the filter sheet (FSHEET). `Feed.kt:120-127`
- FEED-06 Filters circle icon: spoken "Filters". Press: opens the filter sheet. `Feed.kt:129-132`
- FEED-07 Range segment (full width, one chosen): "24h", "7d", "30d", "All"; each spoken "Range 24h" / "Range 7d" / "Range 30d" / "Range All"; role radio. Default 7d. Press: sets the range (remembered). A range reaching past what is held and not All starts a read-back walk at the background pace (FEED-14). `Feed.kt:177-197`, `M:1086`
- FEED-08 Taste line (G-16) under the segment. `Feed.kt:136`
- FEED-09 Chip row (horizontal scroll), each with the count it alone keeps: "Unheard only", "New releases", "Not owned", "Purchasable", "Albums only"; press toggles in place, combine freely. Remembered. `Feed.kt:140-146`
- FEED-10 Walk line while a range read-back or Rebuild runs: "Reading back · <done> of <of> days" + "Stop" (48 dp); spoken state "<done> of <of> days read". Stop cancels; what landed stays. Also drawn inside the sheet (FSHEET-03). `Feed.kt:168-175`, `M:406-416`
- FEED-11 Result line: "%,d of %,d stories" (shown of total). `Feed.kt:148`
- FEED-12 Status line (G-19) with Retry: Retry re-runs a failed walk/rebuild if one failed, else refreshes. `Feed.kt:150`, `M:1078`
- FEED-13 Placeholders: "Reading your feed…" (nothing held and loading); "Nothing in your feed yet" + action "Refresh"; "Nothing left under these filters" + action "Clear filters" (clears the five filters, Who bought and Everyone else, keeps order and range). `Feed.kt:151-153`
- FEED-14 Gap row (between held runs, only in Newest first, not reversed): "Older stories not loaded · Load" (accent, 48 dp; press loads that gap at the press pace) or, while the feed is loading, "Loading older stories…" with no press. `Feed.kt:157-160`, `M:1104`
- FEED-15 Story row (G-24): title, artist, then a caption: "Album · " or "Track · " followed by the story line: "New release", or "N supporters" / "1 supporter" and on a second line "K you follow" when K>0; up to three supporter avatars, the fans you follow first. Press: opens the album (a track of an album opens the album with the track highlighted). `Feed.kt:219-222`, `ui/FeedModel.kt:15-48`
- FEED-16 Row Heart (G-06), Play (G-07, plays from this row down the shown rows as "Playing from your feed"; origin tag for Your taste order), More like this icon (G-10; seeds from the item), heard mark (G-23; hand-marking is allowed, Unheard only then hides it), long-press menu More like this + Share (G-09). `M:1075-1103`
- FEED-17 Empty-player note: pressing Play before the player has connected: snackbar "The player is starting. Try again in a moment."; a queue with nothing playable: "Nothing here can play". `M:445-448`
- FEED-18 Persistence: selection (order, reversed, range, five filters, hidden fans, Everyone else, shuffle seed) = settings, across launches. Scroll place held. Reading the feed list off the main thread (a visible lag of the last list while ranking runs).

## FSHEET (the feed's filter sheet; full-screen, internal `sheet` flag, back closes)

- FSHEET-01 Close icon: spoken "Close". `Feed.kt:289`
- FSHEET-02 Title "Sort and filter" (heading) and "Reset" (accent; spoken "Reset the order, range and filters"): sets the default Selection (Newest first, forward, 7d, no filters), fills Rebuild feed, clears scenes. `Feed.kt:290-292`
- FSHEET-03 Walk line (as FEED-10) under the header while a walk runs. `Feed.kt:295`
- FSHEET-04 Head "Order" with hint "tap again to reverse or reshuffle". `Feed.kt:297`
- FSHEET-05 Order rows (each a row; chosen one tinted accent with the sort arrow, rotated when reversed; spoken "<current direction label>, chosen"): "Newest first" (reverse "Oldest first"), "Bought by fans you follow" (shown as "Fans you follow, most first" / "Fans you follow, fewest first"), "Supporters" ("Supporters, most first" / "Supporters, fewest first"), "Release date" ("Release date, newest first" / "Release date, oldest first"), "Your taste" ("Closest to your taste first" / "Furthest from your taste first"), "Random" ("Random"). Press an unchosen row: sets it forward (Random takes a new shuffle seed). Press the chosen row: reverses it (Random: reshuffles). Your taste first asks for scores (G-16) and is taken only when some land; any other order clears the taste ask. Release date reads release dates from the held release cache. Every order press fills Rebuild feed. `Feed.kt:298-303`, `feed/Ranking.kt:7-15`, `M:1081-1090`
- FSHEET-06 Taste line (G-16). `Feed.kt:306`
- FSHEET-07 Head "Range" + the same segment as FEED-07 (full width); a change fills Rebuild feed. `Feed.kt:307-308`
- FSHEET-08 Head "Filters"; five switch rows, each: name, count it alone keeps (mono), switch: "Unheard only", "New releases only", "Not in my collection", "Purchasable", "Albums only". (Row wording differs from the chips: chips say "New releases" and "Not owned".) `Feed.kt:309-314`
- FSHEET-09 Your scenes section (G-17) when scenes exist. `Feed.kt:315`
- FSHEET-10 Who bought (drawn only when the held items have fans): head "Who bought", "All" (spoken "Show every fan"), "·", "None" (spoken "Hide every fan"); per fan a switch row: round photo 28 dp, name (or "A fan" with no name), item count, switch; last row "Everyone else · N fans" with the count and switch (only when N>0). `Feed.kt:316-336`
- FSHEET-11 Rebuild feed button (full width pill): text "Rebuild feed"; outlined until the order or range changed or Reset was pressed, then filled accent. Press: closes the sheet and walks the feed again from the newest page back to the floor (the range, or the oldest held run, or 30 days) with the walk line. Stands clear of the mini player. `Feed.kt:341-345`, `M:1091-1095`
- FSHEET-12 Back: closes the sheet and returns to the list at the same place. `Feed.kt:105-106`

## ALB (`album/{type}/{id}/{band}?track=`)

Data: release cache then Bandcamp release fetch (replaces the cache on open), `play.playsFor` (own free-play counts), heart state per key, sync for Like this. `M:1356-1398`, `Screens.kt:362-428`.

- ALB-01 Back "Back". `Screens.kt:377`
- ALB-02 Status line (G-19) with Retry (Retry reloads). `Screens.kt:378`
- ALB-03 Placeholder with no release: "Opening…" while loading else "This release can't be opened right now" + action "Try again". `Screens.kt:379`
- ALB-04 Cover (album art, size artAlbum), title (sheet-title heading). `Screens.kt:382-384`
- ALB-05 Artist name: accent text, 48 dp; press opens `band/{bandId}`. `Screens.kt:386`
- ALB-06 Label: muted plain text, drawn only when non-empty; NOT pressable. `Screens.kt:387`
- ALB-07 Line: "<year> · <n> tracks · <m> min" ("1 track"; the year part only when the release date is known; minutes = total duration / 60). `Screens.kt:388-390`
- ALB-08 Play pill: accent, text "Play" with play glyph. Press: plays the album's streamable tracks as "Playing <title>" by inserting them after the playing item (a second press in the same album replaces its first insert; the list it came from continues after); with an empty queue it starts. Logged as origin album. `Screens.kt:394-398`, `M:477-489`
- ALB-09 Album heart: spoken "Wishlist <title>, album, <state>" (G-06) and Share icon spoken "Share <title>, album". `Screens.kt:400`, `M:1387`
- ALB-10 "Add album to a playlist" icon: opens ADDSHEET for all streamable tracks (title = album title). `Screens.kt:401`
- ALB-11 More like this icon (G-10) spoken "More like this, <title>", only when connected. `Screens.kt:402`
- ALB-12 Track row: number (mono, 28 dp col), title (accent while playing), caption under it (muted) for a track that cannot play: "Preorder" (release is a preorder) / "Unavailable" / "Play limit reached" (own plays >= the release's streaming limit); duration "m:ss" or "–"; "…" (accent, spoken "Starting") while that track starts; track heart spoken "Wishlist <title>, track, <state>" + Share icon "Share <title>, track"; add icon spoken "Add <title> to a playlist" (disabled for an unstreamable track). Unplayable rows: dimmed title, cannot be pressed, spoken stateDescription = the caption; they keep their heart. Playing row has the wash. Press (playable): plays that track and the rest of the album after the playing item. `Screens.kt:405-425`, `M:1389`
- ALB-13 Highlight: the track named by `?track=` (or the id itself for a track release) has an accent-tint background and is scrolled into view (index + 3). `Screens.kt:375,410`
- ALB-14 Persistence: none (cache keeps the release). Plays count (phone's own) persists.

## BAND (`band/{id}`: Artist = 2-column grid; Label = list)

Data: `BandStore` (Bandcamp band page, cached), release details for the label line, slow-order buyers, taste/scenes servers. `M:1399-1465`, `Band.kt:90-161`.

- BAND-01 Back. `Band.kt:107`
- BAND-02 Unopenable: status line, placeholder "Opening…" or "This page can't be opened right now" + "Try again". `Band.kt:109-112`
- BAND-03 Header: round photo 64 dp when the band has one; name (heading); sub-line: Label "Label · N releases"; Artist "<location> · on <label>" with parts omitted when empty (label = the artist's newest release's label). `Band.kt:114-121`
- BAND-04 Label only: head "Artists" and a horizontal row of roster names (48 dp text chips); press opens that artist's `band/{id}`. `Band.kt:122-130`
- BAND-05 Artist only: "Play all" pill (accent): plays the newest release now (details read), then each next release's lead track appended as its details land (at most 20 releases a press) as "Playing <name>". While the first release reads the ring shows on it. `Band.kt:131-136`, `M:529-553`
- BAND-06 More like this icon (spoken "More like this, <name>") beside Play all / alone on a label with releases; only when connected. Seeds by the page's twenty newest releases. `Band.kt:138`
- BAND-07 Order button + menu + chips (G-14, G-15): position name "Newest first"; chips "Unheard", "Albums only", "Not owned" (counts), Your scenes chips (G-17). Supporters is a slow order on this page (G-18). `Band.kt:140-145`
- BAND-08 Taste line, slow-order progress "Reading %,d of %,d" + Stop, "Read the next 800" (G-16, G-18). `Band.kt:146-149`
- BAND-09 Status line with Retry (reloads). `Band.kt:150`
- BAND-10 Placeholders: "No releases here yet"; "Nothing left under these filters" + "Clear filters" (clears Albums only, Not owned, Unheard). `Band.kt:151-152`
- BAND-11 Artist cell (grid, 2 across): square cover with Play in its bottom-right corner (scrim pill, G-07), title (1 line), line "<year> · owned" (parts omitted; year in UTC). Press: opens `album/{type}/{id}/{band}`. Play: plays that release only ("Playing <title>"). Long press: More like this (when connected). `Band.kt:196-209`
- BAND-12 Label row (list): art, title, artist (name link: opens that artist unless it is this band), "Album · <year>" / "Track · <year>", Heart (G-06, name = title), Play (G-07). Press opens the album. `Band.kt:211-224`
- BAND-13 Persistence: selection saveable (not cross-launch); scroll held. Label line cache: release cache.

## FOLLOW (`following`)

Data: Bandcamp following read (`FollowingStore`), band cache for Most recent release; `M:1509-1555`, `Band.kt:226-264`.

- FOLLOW-01 Back; title "Following" (heading); caption "<n> artists and labels". `Band.kt:235-237`
- FOLLOW-02 Order button (G-14 look) with the order's name, plus ", reversed" when reversed; spoken "Order: <name>. Change the order". Menu items: "Name", "Followed most recently", "Most recent release"; chosen one accent with spoken state "Chosen, tap to reverse". Default "Followed most recently". Choosing the chosen reverses; choosing "Most recent release" reads each band's page at the background pace (at most 800 a press; reads kept). Persists: saveable. `Band.kt:238-247`, `data/FollowingStore.kt:9`, `M:1551`
- FOLLOW-03 Slow progress + "Read the next 800" (G-18) and Status line with Retry. `Band.kt:248-251`
- FOLLOW-04 Placeholders: "Reading who you follow…" (reading or loading), "You don't follow anyone yet" (only after a read that said so; never after a failure). `Band.kt:253-254`
- FOLLOW-05 Row: round photo 48 dp, band name (1 line). Press opens `band/{id}`. No follow/unfollow controls. `Band.kt:256-261`

## SRCH (`search`)

Data: Bandcamp search endpoint (300 ms after the last keystroke, from two characters, up to fifty hits, one in flight); a pasted Bandcamp link is not searched when connected. `M:1466-1487`, `SearchScreen.kt`, `feed/SearchQuery.kt`.

- SRCH-01 Back; field text hint "Search Bandcamp" (focus on arrival); "Clear the search" icon (spoken) when text is non-empty. `SearchScreen.kt:73-86`
- SRCH-02 Chips (single choice, role tab): "All", "Artists", "Albums", "Tracks", "Labels". Press re-asks at once. `SearchScreen.kt:53,88-97`
- SRCH-03 Quiet in-flight text "Searching…" (caption, polite). `SearchScreen.kt:99`
- SRCH-04 Failure status line with Retry (words: "Couldn't search", paused, changed, no connection; WORDS-01). `SearchScreen.kt:100,132-137`
- SRCH-05 Pasted link (when connected and the text parses as a Bandcamp link): accent text "Find music like this link" (48 dp); press starts Like this for it (LIKE-17). Nothing is searched. `SearchScreen.kt:101-102`, `M:1483`
- SRCH-06 No results: "No results for “<text>”" (after an answered ask with no hits). `SearchScreen.kt:103`
- SRCH-07 Section heads (with All only): "Artists", "Labels", "Albums", "Tracks" in that order. `SearchScreen.kt:54,108`
- SRCH-08 Artist/Label hit: round photo 56 dp, name, line "Artist" or "Label". Press: opens `band/{bandId}`. `SearchScreen.kt:111`
- SRCH-09 Album hit: art 56, name, band name. Press: opens `album/a/{id}/{band}`. Long press: More like this. `SearchScreen.kt:112`
- SRCH-10 Track hit row: art 56, name (accent while playing), band name (link to the band), Heart (name = track name, G-06 + Share icon "Share <name>"), add icon spoken "Add <name> to a playlist" (opens ADDSHEET with that track), Play (G-07; plays that single track as "Playing from search", origin search). Long press (when connected): More like this (also a screen-reader action "More like this, <name>"). `SearchScreen.kt:114-125`, `M:1475-1482`
- SRCH-11 Persistence: none (state held by the screen; leaving clears).

## OWNED (`collection/Owned`), WISH (`collection/Wishlist`), shared header

Data: Bandcamp collection/wishlist reads (a hundred a call; the whole list first time, then newest back; kept thirty days; reads when opened only, outlive the screen), `mine`, buyers cache, taste/scenes servers. `M:1266-1355`, `Collection.kt`.

- OWNED-01 Back; title "My collection" (heading). `Collection.kt:122-123`
- OWNED-02 Tabs (role tab, pill track): "Owned", "Wishlist", "Playlists"; chosen tab in a lighter fill. Press switches tab in place (per-tab list selection kept). `Collection.kt:157-168`
- OWNED-03 Order + chips (G-14, G-15): Owned position "Purchase order"; Wishlist position "Date added". Chips: Wishlist only "Purchasable"; both "Albums only"; scene chips (G-17). Default order is the position order. Persists: saveable per tab. `Collection.kt:170-178`
- OWNED-04 Taste line; reading progress "Reading %,d of %,d" + Stop; slow progress + "Read the next 800". Stop cancels the list's read and the slow read. `Collection.kt:126-130`
- OWNED-05 Count line (caption): "%,d of %,d items" when filtered/partial; none while a read runs; "%,d of %,d items read" while the read is partial; else "%,d items". `Collection.kt:132-137`
- OWNED-06 Status line with Retry (Retry re-reads and re-runs a slow order). Not knowing who the person is says so (status words). `Collection.kt:138`
- OWNED-07 Placeholders: "Reading your owned…" / "Reading your wishlist…" (nothing held, reading); "Nothing owned yet" / "Your wishlist is empty" (ready, nothing); "Nothing left under these filters" + "Clear filters" (clears Albums only, Purchasable, Not owned, Unheard). `Collection.kt:139-145`
- OWNED-08 Owned cell (2-column grid, 20 dp gutters, 12 dp between): square cover with Play in the bottom-right corner (scrim pill, G-07), title (1 line), artist (name link to `band/{bandId}`), kind line ("Album", "Track" or the kept kind). Press: opens the album (lead track highlighted). Play: plays this and the following rows (preorders and rows with no featured track skipped) as "Playing from your collection", origin collection (or taste variant). Long press: More like this. No heart on Owned. `Collection.kt:203-215`, `M:1345-1350`
- WISH-01 Wishlist row (list): art, title, artist link, caption wishLine: "Album · 9 tracks · $9" / "Track · $1" / "Album · preorder" ("<kind> · preorder"; price symbol from the currency, whole amounts without decimals, else 2 decimals); Heart (G-06, press removes the row from Wishlist on success); Play (disabled for preorders or with no featured track, spoken state "Preorder" on a preorder). Plays as "Playing from your wishlist". Long press: More like this. `Collection.kt:217-231`, `Collection.kt:87-101`
- WISH-02 Heart row also carries Share (WithShare, spoken "Share <title>") beside the heart. `M:1332`
- WISH-03 Persistence: lists kept in Room thirty days; selection saveable; scroll held.

## PLS (`collection/Playlists`)

Data: local Room playlists (phone only; synced to the server when connected). `M:1266-1272`, `Playlists.kt:73-106`.

- PLS-01 Back; title "My collection"; tabs (OWNED-02 with Playlists chosen). `Playlists.kt:86-88`
- PLS-02 New playlist field: leading plus icon, hint "New playlist" (spoken "New playlist name"), keyboard Done creates; "Create" (accent when a name is present, disabled grey otherwise); names cleaned of control characters, trimmed, at most 100 characters. Creating clears the field. `Playlists.kt:158-180`
- PLS-03 Empty: "No playlists yet. Name one above, or add a track from the player or an album." `Playlists.kt:90`
- PLS-04 Head "On the player and in the car" over the first three playlists; head "All playlists" over the rest. `Playlists.kt:93,99`
- PLS-05 Playlist row: name (1 line) + caption "N tracks" ("1 track"); press opens `playlist/{id}`. Long press opens a menu: "Rename", "Put on the player" (only on rows in All playlists), "Delete". Screen-reader custom actions: "Rename", "Delete", "Put on the player". `Playlists.kt:111-138`
- PLS-06 Drag handle on the top three (spoken "Reorder <name>"; actions "Move up", "Move down"): long-press drag moves by whole rows and pins the three in the person's order. After the first drag the top three stops following recency. `Playlists.kt:94-97,140-156`
- PLS-07 "Put on the player": pins [first two of the top three] + this playlist. `Playlists.kt:101`
- PLS-08 Rename dialog: title "Rename playlist", text field (spoken "Playlist name", prefilled, 100 max), buttons "Rename" (accent, disabled while empty) and "Cancel". `Playlists.kt:182-192`
- PLS-09 Delete dialog: title "Delete <name>?", body "Its tracks stay on Bandcamp; only this list goes.", buttons "Delete" (accent) and "Cancel". `Playlists.kt:194-199`
- PLS-10 Default top three = the three most recently added to (drawn oldest-first); pinned after a drag. Persists: Room.

## PL (`playlist/{id}`)

Data: Room playlist tracks, held release cache for unplayable reasons, own play counts. `M:1488-1508`, `Playlists.kt:203-266`.

- PL-01 Back; ••• icon spoken "Playlist options" (only when the playlist exists) opening a menu "Rename" / "Delete" (dialogs PLS-08, PLS-09; delete also pops back). `Playlists.kt:219-229`, `M:1500`
- PL-02 States: "Opening…" while loading; "This playlist is gone". `Playlists.kt:231-232`
- PL-03 Title (name, heading); "N tracks" caption; Play pill ("Play", plays from the first playable track as "Playing <name>", origin playlist); empty: "Nothing in this playlist yet. Add tracks from the player or an album." `Playlists.kt:234-241`
- PL-04 Track row: drag handle (spoken "Reorder <title>", Move up/down, long-press drag), art 44, title (accent while playing; dimmed when it cannot play), artist link (opens `band/{bandId}`) or the muted caption of why it cannot play ("Unavailable" / "Play limit reached"), "…" (spoken "Starting") while it starts, remove icon spoken "Remove <title> from <name>". Press plays from this row down (unplayable ones skipped). A row with a reason cannot be pressed (stateDescription = reason). Long press: More like this when connected. `Playlists.kt:243-261`, `play/Tracks.kt:47-55`
- PL-05 Persistence: Room; scroll held.

## ADDSHEET (add-to-playlist sheet; modal bottom sheet, half to full, `Playlists.kt:274-308`)

Opens from: Album Add (ALB-10, track add), Search track add, Player ••• playlist button / "Add to playlist".

- ADDSHEET-01 Title "Add to playlist" (heading); line = what is being added (track or album title, 1 line). `Playlists.kt:283-284`
- ADDSHEET-02 New playlist field + "Create" (PLS-02); Create makes the playlist and puts the tracks in; snackbar "Added to <name>" with "Undo" (Undo deletes that playlist). `Playlists.kt:285`, `M:327-331`
- ADDSHEET-03 Playlist rows (most recently added first; a divider after the third): name (accent when it holds all needed tracks), caption "N tracks" or "N tracks · k of n already in it"; trailing check (accent) or plus; spoken state "In this playlist" / "k of n in this playlist" / "Not in this playlist" (role switch). Press toggles: adds the tracks (or the missing ones), or removes them when it already holds all. `Playlists.kt:286-303`, `M:321-326`
- ADDSHEET-04 Add feedback inside the sheet: snackbar "Added to <name>" + "Undo" for about four seconds (a newer add replaces it; Undo removes just what that press added). `M:325`, `Playlists.kt:305`
- ADDSHEET-05 Dismiss: drag down, tap the scrim or back. Stays open between adds so a track can go into several playlists.

## FORYOU (`foryou`; needs a token, else pops back)

Data: Room `rec` (the server's nightly list), `recSelection` (settings), sync `list()` asked on open (at most once a minute, Retry forces), owned/wished snapshot at open, scenes cuts, heart state, negatives. `M:1109-1141`, `Recs.kt:62-157`.

- FORYOU-01 Back; Filters circle icon (spoken "Filters") only when a list is drawn. `Recs.kt:115-121`
- FORYOU-02 Heading "For you". `Recs.kt:124`
- FORYOU-03 Note line over the list: the standing note (WORDS-05); with "Retry" beside it when asking again can help. `Recs.kt:126-131`
- FORYOU-04 In place of the list when there is none: one line + "Retry" action: "Loading…" while the first ask waits and while a Retry runs; "The server did not answer" (or "No connection"); "No list yet."; another account's token: "This token belongs to another Bandcamp account." `Recs.kt:133-137`, `feed/Recs.kt:73-81`, `M:1123`
- FORYOU-05 Chips: "Unheard only", "New to me", "New releases" with counts; result line "<shown> of <total> albums"; Taste line; Your scenes chips? (the chip row has no scene chips on this screen; scenes are in the sheet). Remembered: settings `recSelection` (three booleans). `Recs.kt:139-147`
- FORYOU-06 Empty states: "No list yet." / "Nothing left in this list. It is rebuilt every night." / "Nothing left under these filters" + "Clear filters". Owned and wished albums (as at screen open) never show; a row hearted here stays until reopened. `Recs.kt:149-154`
- FORYOU-07 Row (G-24, caption = the reason text from the server, 2 lines): Heart, Play (plays down the visible rows, lead tracks, as "Playing from For you", origin for-you), More like this icon, heard mark, long press: More like this + Share. Press opens `album/{type}/{id}/{band}?track={trackId}`. `M:1126-1138`
- FORYOU-08 Swipe left on a row (past half): reveals "Not for me" (muted text on surface); on release the row comes back either way (it hides nothing); stores the negative and shows snackbar "Not for me: <title>" + "Undo" (about four seconds; Undo restores). Not offered when the stored set belongs to another account. Edge back-gesture never reaches it. `Recs.kt:176-192`, `M:627-641`
- FORYOU-09 Screen-reader actions on each row, in order: "Add to the queue" (adds the album's tracks next: WORDS-04 notices), "Mark as heard" (when not heard), "Not for me". NOTE: "Add to the queue" has no visible control on any list; it exists only as this action. `Recs.kt:168-172`, `M:1133`
- FORYOU-10 Sheet (RSHEET, internal `sheet`, back closes): header Close ("Close"), title "Filter" (For you) or "Sort and filter" (lists with an order), "Reset" (spoken "Reset the filters"; clears the three filters and scenes); Filters head; switch rows "Unheard only", "New to me", "New releases only" with counts; Your scenes section (G-17). `Recs.kt:196-225`
- FORYOU-11 Persistence: recSelection settings; scroll held per list key; list itself in Room.

## LIKE (`like/{id}`; one screen per link record; list is memory only)

Data: server `POST /like` (seeds, optionally buyers), Bandcamp buyer pages for a thin seed (first page of up to three seeds), Bandcamp search for pasted links, link records `recent` (Room, last 20), taste/scenes servers. `M:1215-1264`, `feed/Like.kt`.

- LIKE-01 Layout is FORYOU's (RecList) with: heading = the seed's wording (WORDS-06), which takes screen-reader focus on arrival; the note line is a polite live region; Back; Filters icon; same chips/result line/rows/swipe/Not for me. No "Retry/Clear" differences. `Recs.kt:104-157`
- LIKE-02 Heading words: "Like this" (nothing named yet); "Like <name>" for an artist or label; "Like the album <title> by <artist>", "Like the track <title> by <artist>" (when the server says which), or "Like <title> by <artist>"; (artist omitted when empty). `feed/Like.kt:28-32`
- LIKE-03 Note/standing lines (one at a time): "Finding similar…" (asking); "This one is new to Bandpass. Reading who bought it…" (thin seed); "Looking it up…" (pasted link); else the list's age (WORDS-05 listNote with a built date); else a no-list line with Retry: "The server did not answer." (or "No connection"), "Not enough fans who bought this are in Bandpass's data yet.", "Everything similar is already yours.", "Too many requests just now. Try again in a minute.", "No data yet. The server builds it overnight.", "A Like this is already running.", the refused-token line (SYNC-02 "Not connected. That token no longer works."). Retry shows for Away, TooMany, NoData, Busy. The seed's last list stays under its line on Retry. `feed/Like.kt:89-206`
- LIKE-04 Link lookup lines: "Bandcamp's search did not find that page.", "Bandcamp's search did not find that artist. Paste one of their release links.", "Bandcamp lists no releases for this artist or label. Paste one of their release links.", "Could not look it up. Try again." (Retry), "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.", "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", "Log in to Bandcamp, then share the link again.", "Couldn't read who bought this" (+ status words). `feed/Like.kt:92-105`, `M:765-829`
- LIKE-05 Sheet adds the "Order" head with hint "tap Your taste again to reverse": rows "List order" and "Your taste" (chosen: spoken the order label: "List order" / "Closest to your taste first" / "Furthest from your taste first"); Your taste: first press asks for scores, a second press reverses; "List order" clears. Memory only (`Liking.order`). `Recs.kt:208-213`, `M:1245-1249`
- LIKE-06 Rows: the engine's list cut as: only albums with a band and lead track, the seed's own band/label out, owned out, three per band and per label per page of twenty, 200 kept; caption "N of M fans who bought it also bought this" (`%,d`) or "Fans who bought it also bought this". Play logs the engine order ("like@027.1" list order, "like@027.3" taste), source "Playing from Like this". `feed/Like.kt:154-181`, `M:1259-1260`
- LIKE-07 Screen entry rules: entering a screen whose list is not the one in memory asks the server again from its record; with the record or token gone the screen pops. One ask at a time (a new one stops the old). A link screen opened before its seed had a record moves to that record's screen. Never stored. `M:1219-1228`, `M:786-794`
- LIKE-08 Starting a list: More like this on any item opens this screen at once on the press's own line. Disabled everywhere when there is no sync token (controls hidden). `M:796`
- LIKE-09 Row-level Not for me swipe: not offered when `state.negOther`. `M:1262`
- LIKE-10 Persistence: list memory only; selection `Liking.selection` memory; link records Room (last 20).

## RECENT (`recent`; connected only)

- RECENT-01 Back; title "Recent lists" (heading). `Recs.kt:235-236`
- RECENT-02 Empty: "No lists yet. Like this on a release makes one." `Recs.kt:237`
- RECENT-03 Row: title (1 line, the seed's name), line "<artist> · <age>" where age is the feed's phrasing without "Updated" ("5 h ago" style: "just now", "N min ago", "N h ago", "N d ago"); artist omitted when empty. Press: asks the server again for that seed and opens its `like/{id}`. `Recs.kt:239-246`, `M:1038`
- RECENT-04 Persistence: Room, last 20 requests, newest first.

## HIST (`history`)

Data: Room heard record. `Screens.kt:325-358`, `M:1030-1034`.

- HIST-01 Back; title "History" (heading). `Screens.kt:334-335`
- HIST-02 Empty: "Nothing heard yet. An album is here once one of its tracks plays past the heard mark." `Screens.kt:336`
- HIST-03 Week head per calendar week, newest first: left "This week" / "Last week" / "Week of <MMM d>" (locale short form); right "%,d heard" (all heard in the week, including ones this phone cannot name). `Screens.kt:339-343`, `ui/Weeks.kt:55-63`
- HIST-04 Row (only albums this phone can name: with title and band): art 52, title, artist, right day label: the weekday name this week ("Monday"), "<Thu> last week" the week before, else "MMM d" (with the year when not this year). Press: opens `album/a/{id}/{band}`. `Screens.kt:345-355`, `ui/Weeks.kt:44-53`
- HIST-05 Persistence: scroll held.

## FANS (`fans`)

Data: server fan picks (sync `list()` on open, at most once a minute), `negatives.fans` (removed here or elsewhere). `M:937-952`, `Fans.kt`.

- FANS-01 Back; title "Fans to follow" (heading). `Fans.kt:32-33`
- FANS-02 Empty/why line (placeholder; with "Retry" when the server did not answer): no token "Connect to the Bandpass server in Settings to see fans to follow."; unreachable "The server did not answer" (or "No connection") + Retry; list empty "No fans to follow yet. The list is made every night."; every fan removed "You have gone through every fan on this list. A new one comes with the next night." `Fans.kt:34`, `M:939-951`
- FANS-03 Row (five at a time; a removed fan lets the next in): round photo 48 (`imageUrl(id, 9)`), name, "@<username>", "Bought <n> of yours first · <k> a year". Press: opens `fan/{id}`. `Fans.kt:37-46`
- FANS-04 Remove icon (spoken "Remove <name>"): takes the fan off for good here and on every device; snackbar "Removed <name>" + "Undo" (about four seconds). Refusals: "Not for me is full." / "This phone's Not for me list belongs to another Bandcamp account." `Fans.kt:47`, `M:648-660`
- FANS-05 Persistence: removals in `negatives` (synced).

## FAN (`fan/{id}`)

Data: Bandcamp fan collection (a hundred a call, as the person; downloaded whole on first open into Room under the fan's own list, newer read back inside a week), buyer/slow reads, taste/scenes servers. `M:954-1029`, `FanPage.kt`.

- FAN-01 Back. Header: photo 72, name (heading, 2 lines), "@<username>". `FanPage.kt:56-62`
- FAN-02 Loading page while the first download runs: "%,d/%,d downloaded" (or "%,d downloaded" when the total is unknown), a progress bar, "Stop" (48 dp). Nothing else is drawn. `FanPage.kt:65-73`
- FAN-03 "Play all" pill (only with rows): plays the shown rows' lead tracks as "Playing from <name>", origin fan. "Follow on Bandcamp" (accent text, 48 dp): opens `https://bandcamp.com/<username>` in the browser (Bandpass never follows). `FanPage.kt:75-81`, `M:1012`
- FAN-04 Order button + menu + chips: position "Newest first"; chips "Unheard", "Albums only", "Not owned", "Private" (only when some are private or it is on; count of private), scene chips. `FanPage.kt:83-89`
- FAN-05 Taste line, slow progress/"Read the next 800". `FanPage.kt:90-93`
- FAN-06 Count line: "%,d of %,d bought, downloaded so far" (or "%,d bought, downloaded so far") while partial; "%,d bought"; "%,d of %,d bought" when filtered. `FanPage.kt:94-98`
- FAN-07 Status line with Retry (= Download the rest). Placeholders: "Nothing they bought is public"; "Nothing left under these filters" + "Clear filters". `FanPage.kt:99-103`
- FAN-08 Row (G-24): caption "Album" or "Track", plus " · Private" when hidden, plus " · Bought N min ago/N h ago/N d ago" ("Updated" replaced by "Bought"); Heart, Play ("Playing from <name>" from this row on), More like this icon, heard mark, Share on long press. Press opens the album with the lead track. `FanPage.kt:105-109`, `M:1008-1026`
- FAN-09 "Download the rest" (accent, 48 dp) at the bottom while more remain and nothing runs; runs the next download. `FanPage.kt:110-113`
- FAN-10 Persistence: rows kept on device under the fan's list (a later open starts from them); selection saveable; scroll held per username.

## RADIO (`radio`; connected only)

Data: server `GET /scenes/names` (the atlas, tag-checked, kept on disk as sent), `GET /scenes` (own radios, kept per fan, deleted on disconnect), Room `scene_play` counts. Draws at once from the kept copy then takes a newer one quietly. `M:1143-1166`, `Radio.kt:94-129`.

- RADIO-01 Back; title "Radio" (heading). `Radio.kt:102-103`
- RADIO-02 Search field: hint "Find a radio" (spoken the same while empty; disabled grey while the atlas is not built), clear icon spoken "Clear the search" with text. Typing replaces the page with hits (words must each start some word of a radio's name, aliases or sentence; own radios first; at most 50). Back clears the text first. `Radio.kt:104,277-294`, `feed/Scenes.kt:37-48`
- RADIO-03 Failure: status line with Retry: "Couldn't load radios" (nothing loaded) or "Your own radios couldn't load" (names here, own not) (+ "No connection" substitution). Refused token: the Sync refused line. `Radio.kt:105`, `M:1156-1158`
- RADIO-04 One state line (muted, polite): "Finding radios…" (atlas not known yet); "Radios are being built. They arrive after the next night." (server has no atlas); "Your own radios arrive after the night that reads your purchases." (no own radios yet). `feed/Scenes.kt:66-81`
- RADIO-05 Typed results: "No radio matches “<text>”" + "Clear the search"; head "Your radios" over own hits, then head "Radios" (or "More radios") with a count ("N", or "N+" at fifty; spoken "N radios" / "N or more"); radio rows (RADIO-12). `Radio.kt:230-242`
- RADIO-06 Your radios card (when the fan has own radios): up to three overlapping covers (56 dp, 26 dp overlap), "Your radios", "<n> from your collection", chevron. Press: opens `radio/yours`. `Radio.kt:313-326`
- RADIO-07 Head "Your usual" and a horizontal rail of up to 12 tiles (136 dp): cover, name (2 lines), "1 play" / "N plays"; Play dot on the cover corner. Drawn only when plays are counted (since the phone started counting). Ties: last played first. Counts are read as Radio opens from Home. `Radio.kt:111-116`, `feed/Scenes.kt:53-57`
- RADIO-08 Head "Discover something new" with an icon spoken "Show others" (re-picks three) and three radio rows. Three picks: none the fan's own, none played, no catch-all or single-label radios, a different kind each; picked once when Radio opens from Home and kept on return. `Radio.kt:117-121`, `feed/Kinds.kt:66-72`
- RADIO-09 Group blocks "Dance" and "Listening": a pressable head with the group's total radio count (`%,d`) and a chevron, spoken "All <n> in <group>"; under it 4 kind tiles a row: kind cover + kind name (caption). Press head: `radio/group/{name}`; press tile: `radio/kind/{index}`. Kind tiles only open (no Play). `Radio.kt:122-127,304-311,366-371`
- RADIO-10 The sixteen kinds, in order — Dance: "House", "Minimal", "Techno & electro", "Disco & funk", "Trance & rave", "Jungle & D&B", "Bass & garage", "Club"; Listening: "Chill", "Ambient", "Jazz & soul", "Hip-hop & beats", "Rock, indie & folk", "Global & reggae", "Synth & vapor", "Experimental". Each has a hue (degrees) for its covers: 35, 245, 270, 85, 355, 135, 200, 313, 180, 222, 60, 108, 10, 158, 335, 292. `feed/Kinds.kt:23-29`
- RADIO-11 Radio tile (Your usual and Yours grid): press the tile: opens `scene/{id}` (spoken "open <name>" as the action label; spoken state "Playing" on the playing one); the Play dot on the cover corner: plays/pauses without opening (G-07, ring "Starting" while its list is asked). `Radio.kt:336-348`
- RADIO-12 Radio row: cover 68 dp, name (2 lines, accent when playing), sentence caption (2 lines, muted), "N of your albums" ("1 of your albums") when it is the fan's own (spoken "<name>, <sentence>, your radio, N of your albums"), Play dot. Press row: opens `scene/{id}`. `Radio.kt:350-364`
- RADIO-13 Play dot press: if that radio is the one playing: pause/resume; else Play it: fetch its list (or use the shown rows), keep rows that can play, shuffled with the fan's owned albums after the rest, at most 200; counts one play unless it only pauses the release already playing; source "Playing from <name>". Failures: snackbar "Nothing in this radio to play."; refused token line; "Couldn't load radios" (or "No connection") with "Retry". A second press on the radio being asked does nothing. `M:717-750`
- RADIO-14 Persistence: Radio's typed query, discover trio, own radios and atlas are memory (`SceneHold`) plus the on-disk kept copies; play counts Room (stay on the phone, never synced).

## YOURS (`radio/yours`)

- YOURS-01 Back (spoken "Back"); title "Your radios" (heading); line "<n> from your collection, most of yours first". `Radio.kt:142-144`
- YOURS-02 Two-column grid of radio tiles (cover large, name 2 lines, "N of your albums"), Play dot on the cover corner (44 dp); press opens the radio. Order: most of the fan's albums first. `Radio.kt:135-148`

## GROUP (`radio/group/{name}`: "Dance" or "Listening")

- GROUP-01 Back; search icon spoken "Find in <group>" (opens an in-page search field with that hint; Back clears it). `Radio.kt:214-227`
- GROUP-02 Title = group name (heading); line "<n> radios of <k> kinds" (`%,d`, "1 radio"). `Radio.kt:195-196`
- GROUP-03 Per kind with radios: pressable head (kind name, count, chevron; spoken "All <n> in <kind>") opening the kind page; a horizontal rail (108 dp tiles: cover, name 2 lines; press opens `scene/{id}`; spoken "open <name>"; state "Playing"). No Play dots here. Radios: the fan's own first (most albums first), then ordinary before single-label, larger first; first 8 per kind. `Radio.kt:198-209`, `feed/Kinds.kt:56-64`

## KIND (`radio/kind/{i}?sub=`)

- KIND-01 Back; search icon "Find in <kind>"; Back with a narrowed page widens it first (to where it was; chips and rails keep place). `Radio.kt:165-166`
- KIND-02 Header: kind cover 88 dp, group name (muted link to `radio/group/{group}`), kind name (heading), "<n> radios". `Radio.kt:167-173`
- KIND-03 Chip rail (the chip on stays on screen): "All" + count; "Yours" + count (only if the fan has radios here); one chip per subgroup with its count, largest first. Chip press narrows the page to it; "All" widens. `Radio.kt:175-179`, `feed/Kinds.kt:38-54`
- KIND-04 Sections: "Yours" (head is pressable with count when truncated at 2 on the All view) then one section per subgroup (pressable head with count when on All; plain head when narrowed): 2 radios each on All, every radio when narrowed. Rows are radio rows (RADIO-12) with Play dots. Opened at a subgroup from a radio's own page via the `?sub=`. `Radio.kt:181-186`
- KIND-05 Subgroups per kind (the `place.sub` names the server sends; the cover mark is keyed on "<Kind>/<Sub>") — see COVER-03 list for the names the app knows.

## SCENE (`scene/{id}`; connected only) — One radio's list, FORYOU's screen under the radio's name

Data: server `GET /scenes/radio/{id}` (asked on open and Retry; an answer for a radio no longer wanted is dropped), local order. `M:1180-1212`, `Radio.kt:244-265`.

- SCENE-01 Head (replaces the heading): cover 116 dp (kind hue + mark); a muted link "<Kind> · <subgroup>" (2 lines max) opening `radio/kind/{i}?sub=<sub>`; name (sheet-title heading, takes focus on arrival); "N of your albums" when the fan's own; the sentence (muted) when there is one. `Radio.kt:245-256`
- SCENE-02 Play pill (full width, 52 dp, accent): text "Play this radio" / "Pause" (when this radio is the one sounding); a ring (spoken state "Starting") while its press waits. Press: pause/resume when playing, else plays the SHOWN rows (as filtered), shuffled by the same rules as RADIO-13. `Radio.kt:257-264`, `M:1205`
- SCENE-03 Standing: "Couldn't load radios" + Retry (failed); nothing while asked; "Nothing in this radio to play." (no drawable rows); else the radio's sentence as the note; refused token: the refused line. `feed/Scenes.kt:84-89`, `M:1191`
- SCENE-04 Chips/result line: "Unheard only", "New to me", "New releases" + "<shown> of <total> albums". Owned albums stay in. `Recs.kt:138-147`
- SCENE-05 Sheet "Sort and filter": head "Order" with rows "Most supporters" (the server's order), "Newest" (by release date; undated last, server order), "Random" (each press of Random is a new shuffle); the chosen one in accent; the choice is remembered for every radio this visit; then Filters (FORYOU-10). Memory only. `Recs.kt:214-217`, `feed/Scenes.kt:23,93-97`
- SCENE-06 Rows: as FORYOU-07; Play on a row starts that radio from that row down ("Playing from <name>", counts a play); queue action "Add to the queue" tags the tracks with the radio; swipe Not for me (unless another account's set). `M:1201-1208`
- SCENE-07 Persistence: sheet selection `SceneHold.selection` and order in memory; scroll held per `scene/<id>`.

## PLAYER (`expanded` overlay; opened by tapping the mini player; Back/chevron/swipe-down closes)

Data: Media3 controller on the playback service (queue, position twice a second), heart state, playlists "holding", release cache for the turned cover, buyers read on a turn. `M:1608-1643`, `Player.kt:106-209`.

- PLAYER-01 Collapse icon spoken "Collapse the player" (also system back, and a swipe down more than 120 dp on the upper half). `Player.kt:132,148-155`
- PLAYER-02 Source line (caption, 1 line): e.g. "Playing from your feed", "Playing from For you", "Playing from your collection", "Playing from your wishlist", "Playing <album>", "Playing <playlist>", "Playing from search", "Playing from <fan>", "Playing <artist>", "Playing from Like this", "Playing from <radio>". `Player.kt:133`, `M:451`
- PLAYER-03 Queue icon spoken "Queue": opens the queue (QUEUE). `Player.kt:134`
- PLAYER-04 ••• icon spoken "More for <title>": drawn only when connected (More like this) or while a radio plays (Doesn't belong). Menu items: "More like this album" (the track has an album or is an album) or "More like this track" (spoken "<label>, <title>"; asks Like this for the item and opens it); "Doesn't belong" (close icon; spoken "Doesn't belong in <radio>, <title>"; only when the playing track came from a radio, i.e. scene id >= 0). `Player.kt:135-146`
- PLAYER-05 Cover (as large as fits, 12 dp from the edges; art size 10): spoken "Cover of <album or title>"; press (label "Show the tracks") turns the cover over (450 ms flip about the vertical axis, none with animations off) and asks for the album behind it. Swipe left across the cover area: Next; right: Previous (80 dp). `Player.kt:158-165`
- PLAYER-06 Kind caption (above the title): "Single track" (a track release with no album), "From the album" (a track of an album, or an album item), "Featured track · from an album" (a lead track chosen for the person). `Player.kt:170`
- PLAYER-07 Title (player-title, 2 lines, heading; pressable): opens the album (collapses the player first) with the track highlighted. `Player.kt:173`
- PLAYER-08 Artist link (opens `band/{bandId}`), " · " and the album link (when the album differs from the title; opens the album). `Player.kt:175-178`
- PLAYER-09 Heart (the playing track's, spoken "Wishlist <title>, ...") and Share icon spoken "Share <title>". `Player.kt:180-181`
- PLAYER-10 Player note line (muted, with "Retry" 48 dp when there is a note): the words in WORDS-07. Retry clears the note and prepares + plays again. `Player.kt:183-186`
- PLAYER-11 Scrubber: wavy progress bar (flat with animations off) in accent on a track; seeks by tap, by drag (commits on release) and by spoken set-progress; spoken "Position", state "<m:ss> of <m:ss>". Times below: left position, right duration ("m:ss"). `Player.kt:188-192,289-303`
- PLAYER-12 Transport: "Previous album" (spoken; muted 28 dp; jumps to the next/previous release in the queue: back = start of the one before), "Previous" (36 dp; previous track), big Play/Pause circle (spoken "Play <title>"/"Pause <title>"; ring "Starting" or "…" glyph when animations off; Pause also stops a wait; Play after a failure prepares again), "Next", "Next album" (spoken). While the player buffers after a resume, seek or skip, the ring shows. `Player.kt:194-205`, `M:456-462,470-474`
- PLAYER-13 Playlist buttons (PlayerPlaylists): up to three equal pills with the three playlists' names (medium weight, centred; role switch; spoken state "In this playlist" / "Not in this playlist"); filled accent with a check when the track is in it; press toggles the track in that playlist with snackbar "Added to <name>" + "Undo" (or removes). With playlists: a round ••• button spoken "More playlists" opens ADDSHEET; with none: one wide button "Add to playlist" (plus-list icon) opens ADDSHEET. `Playlists.kt:310-344`, `M:1633-1635`
- PLAYER-14 Turned cover (back of the cover): card with the album title (muted, 1 line; "Opening…" while read, "Couldn't open this album" on failure) and a line "<year> · <n> buyers" ("1,000+ buyers" when the buyer list was cut; "1 buyer"; whichever half is known); a "Show the cover" switch icon at top right; the track list (number, title, duration m:ss; playing row accent with wash; unstreamable dimmed and not pressable); the playing track is scrolled into view. Press a track: plays it and the rest after the playing item. A tap anywhere not on a track turns the card back (spoken "Show the cover"); Back turns it back; the cover also turns back when the playing track leaves the album. Each turn reads the album (cached) only on a turn; turning a failed back again reads again. `Player.kt:220-247`, `M:1612-1624`
- PLAYER-15 Input: the overlay takes every touch (nothing reaches the screen under it); its own tide background with the cover colours. `M:1624`
- PLAYER-16 Persistence: the queue and position survive kill and resume paused (service); nothing else.

## MINI (floating mini player; shown while a track is loaded and no overlay is open)

- MINI-01 Layout: rounded bar above the system bar, 12 dp side margins; left block press (spoken "Open the player, <title> by <artist>") opens PLAYER. `Player.kt:251-266`, `M:1601-1604`
- MINI-02 Art 44, title (1 line), second line = the player note when there is one (WORDS-07) else the artist. `Player.kt:260-265`
- MINI-03 Heart + Share (WithShare spoken "Share <title>"), "Previous", Play/Pause (G-07, ring when starting), "Next". `Player.kt:267-271`
- MINI-04 Scrub row: elapsed time, a bar with a dot (tap or drag to seek; 48 dp touch; spoken "Position", "<m:ss> of <m:ss>"), duration. `Player.kt:273-286`

## QUEUE (`queueOpen` overlay; Back closes)

- QUEUE-01 Close icon spoken "Close the queue"; title "Queue" (heading); "Clear" (accent): removes everything after the playing item and everything before it, leaving only the playing item. `Player.kt:307-315`, `M:1652`
- QUEUE-02 Source line (caption) under the header. `Player.kt:314`
- QUEUE-03 Row: drag handle (spoken "Reorder <title>"; actions "Move up", "Move down"; long-press then drag by whole rows), title (accent + wash when it is the playing item), artist caption, remove icon spoken "Remove <title>" (not on the playing row). `Player.kt:316-336`
- QUEUE-04 The queue and the current position persist across app kill.

## SNACK (every notice; `Common.kt:183-192`, host at the bottom above the mini player)

All messages are plain snackbars; a tap anywhere on one dismisses it (action label "Dismiss"); a notice with an action stays up to 5 s; Undo notices stay about 4 s (short) and a newer replaces an older one. Each message and its trigger:

- SNACK-01 "Added to <playlist>" + "Undo" — add from player/sheet (`M:325`); Undo removes just what that press added.
- SNACK-02 "Added to <name>" + "Undo" — new playlist made for an add (`M:330`); Undo deletes the playlist.
- SNACK-03 "Playlists exported" / "Couldn't save the file" — export (`M:337`).
- SNACK-04 Import: "Couldn't read that file" / "That file has no playlists" / "Those playlists are already here" / "Imported 1 playlist" / "Imported N playlists" (`M:346`).
- SNACK-05 "The feed is already being read. Try again in a moment." (`M:403`).
- SNACK-06 "The player is starting. Try again in a moment." (`M:445`).
- SNACK-07 "Nothing here can play" (`M:448`).
- SNACK-08 "Getting the link…" (while a share link is read; `M:499`).
- SNACK-09 "Couldn't share this" (+ status words; `M:504`).
- SNACK-10 "Couldn't update your wishlist" (+ status words) + "Retry" (`M:518`).
- SNACK-11 "Couldn't play this" (+ status words) — Play all on an artist found nothing playable (`M:546`).
- SNACK-12 "Adding to the queue…" (while an album's tracks are read; `M:559`).
- SNACK-13 "Couldn't add this to the queue" (+ status words; `M:564`).
- SNACK-14 "Already in the queue" (`M:568`).
- SNACK-15 "Added to the queue" (`M:570`).
- SNACK-16 "Not for me is full." (`M:631,653`).
- SNACK-17 "This phone's Not for me list belongs to another Bandcamp account." (`M:633,654`).
- SNACK-18 "Not for me: <title>" + "Undo" (`M:637`).
- SNACK-19 "Removed <fan name>" + "Undo" (Fans to follow; `M:657`).
- SNACK-20 "Noted: not <radio name>" — after Report in the Doesn't belong dialog (`M:726`).
- SNACK-21 The refused-token line (Radio Play with a refused token; `M:742`), "Nothing in this radio to play." (`M:743`), "Couldn't load radios" / "No connection" + "Retry" (`M:748`).
- SNACK-22 A shared text's answer (`M:837`): "Log in to Bandcamp, then share the link again." (lapsed); "Like this needs the Bandpass server. Connect it under Sync." (no token); "Paste a link to an album, a track, an artist or a label." (not a link); "One shared link every half minute. Share it again in a moment." (a second link inside 30 s).
- SNACK-23 "Couldn't open this link" (+ status words) + "Retry" — a tapped Bandcamp link while offline or paused (`M:849`).
- SNACK-24 "No playlists to export yet" (`M:1588`).
- SNACK-25 Where a snackbar shows inside the add sheet: ADDSHEET-04.

## ADMIN (`admin`: title "Settings")

Data: Room `pacing`, `prefs.background`, sync state (token), `BuildConfig`. `M:1556-1598`, `Screens.kt:432-492`.

- ADMIN-01 Back; title "Settings" (heading). `Screens.kt:443-444`
- ADMIN-02 Section "Pacing": line "Calls this hour" with "<n> of 2,000"; "Calls today" with "<n> of 5,000"; "Paused" with "until <time>" (short time) or "No". Caps: 2,000 an hour, 5,000 a day; background work is held to 1,800 and 4,500. `Screens.kt:445-448`, `bandcamp/Pacer.kt:93-97`
- ADMIN-03 "Reset pacing" (accent, 48 dp): clears pause and counters; clears the feed status line. `Screens.kt:449`, `M:1585`
- ADMIN-04 "Pretend Bandcamp said 429": debug builds only (not for the iOS release). `Screens.kt:450`
- ADMIN-05 Section "Background": toggle row "Refresh the feed in the background" with a switch (role switch). Takes effect at once (schedules or cancels the job). Persists: settings. `Screens.kt:451-455`
- ADMIN-06 Section "Sync" (the server): when the build has no server: line "Server" = "None in this build". Otherwise: while not connected or the token was refused / belongs to another account: label "Paste your token", masked single-line field (spoken "Paste your token"; autocorrect off; no autofill), "Connect" (accent; ignores blank input; trims; clears the field after). `Screens.kt:456-465,477-485`
- ADMIN-07 Sync status line (muted, polite): while connecting "Checking that token"; then (after a connect attempt) "That token was not accepted. Check it and paste it again." or "Cannot reach the server. The token was not saved." (also on any exception); else the standing words: SYNC-01..07 below. `M:1567-1574`, `Screens.kt:462`
- ADMIN-08 "Disconnect this device" (accent; only while connected): drops the token, forgets the fan's own radios (memory and disk), clears the discover trio, clears the note. `Screens.kt:463`, `M:1577-1580`
- ADMIN-09 Section "Data": "Export playlists" (opens the system's create-file picker, default name `bandpass-playlists.json`, JSON; with no playlists snackbar "No playlists to export yet"); "Import playlists" (system open-file picker, JSON/text, up to ~8 MB; adds playlists not already present by name; snackbars SNACK-04). Playlists live nowhere else, so the file is their only other copy. `Screens.kt:466-469`, `M:333-348,1588-1589`
- ADMIN-10 Section "Account": "Log out of Bandcamp" (accent): clears the web view's cookies and storage, reloads the page engine, ends the session (everything kept stays); the app then draws LAPSED. `Screens.kt:470-471`, `M:1591-1596`
- ADMIN-11 Line "Version" with the version name. `Screens.kt:472`
- ADMIN-12 Persistence: pacing Room; background settings; token in its own box (never printed). Whole screen scrolls.
- SYNC-01 Statuses (the Sync line): "Not connected" (no token). `sync/Sync.kt:958-969`
- SYNC-02 "Not connected. That token no longer works." (refused).
- SYNC-03 "This token belongs to another Bandcamp account." (other account).
- SYNC-04 "<n> change(s) waiting. " + "Cannot reach the server." (or "No connection.") when unreachable; with none waiting just that. ("1 change", "N changes".)
- SYNC-05 "This phone's Not for me list belongs to another Bandcamp account."
- SYNC-06 "First sync running".
- SYNC-07 "Synced just now" / "Synced N min ago" / "Synced N h ago".

## LAPSED (replaces the NavHost) and LOGIN

- LAPSED-01 Centered text "Log in to Bandcamp again" (sheet-title) and an accent pill button "Log in" (48 dp): opens LOGIN; on return the feed status clears. The mini player is hidden while lapsed; loaded audio keeps playing but the next track cannot start until login. `Screens.kt:496-505`, `M:868`
- LAPSED-02 Auto-open: on the very first run (lapsed and never refreshed) LOGIN opens at once, once; after a later lapse or a log out the Lapsed screen shows and waits for the button. `session/LoginRules.kt:22-23`, `M:862-867`
- LOGIN-01 Full-screen web view of `https://bandcamp.com/login`; Bandpass never reads the form; the session lives in the web view's cookie store (no backup). `session/LoginActivity.kt:48`
- LOGIN-02 Navigation rules: https only; `bandcamp.com` (default port) stays in the view; google.com/recaptcha, recaptcha.net/recaptcha, gstatic.com/recaptcha stay (the captcha frames); any other address opens in the system browser (main frame only); non-https refused; downloads ignored; TLS errors cancel. `session/LoginRules.kt:12-17`, `LoginActivity.kt:34-45`
- LOGIN-03 Back goes back inside the web view only; it cannot leave to anything but Bandcamp's login. `LoginActivity.kt:46`
- LOGIN-04 Done: after any bandcamp.com page that is not under `/login`, the session is checked (fan summary call); success ends the session lapse, closes the screen and returns to where the person was. `LoginActivity.kt:39-61`, `LoginRules.kt:20`

## WORDS (words other files supply)

- WORDS-01 Status words (every status line; time = locale short time): Loading "Refreshing…" (after 5 s of loading: "Still loading. The connection is slow."); NoConnection "No connection" or, when the phone has a connection that did not answer, "The connection is too slow" (Retry shown); Failed = the screen's own line, default "Couldn't refresh" (Retry shown); Paused by the server's 429 or a lasting limit "Paused by Bandcamp's limit until <time>" (a 429 pauses three hours); Paused by Bandpass's own caps "Paused by Bandpass's own limit until <time>"; Bandcamp not answering "Bandcamp isn't answering. Trying again at <time>"; Changed "Bandcamp changed something: this can't be read right now"; Ready/Lapsed say nothing (Lapsed shows LAPSED). A press's failure notice reads "<its line>. <status words>." when it is the connection or a pause. `Common.kt:111-157`
- WORDS-02 Feed age phrases: "Refreshing…", "Not updated yet", "Updated just now", "Updated N min ago", "Updated N h ago", "Updated N d ago". `ui/FeedModel.kt:72-82`
- WORDS-03 Heart label: "Wishlist <name>, on your wishlist" / "..., not on your wishlist" / "..., updating". `Common.kt:72-76`
- WORDS-04 Queue add (the "Add to the queue" action): with an empty queue it starts playing the album as "<title>"; with items, adds the album's tracks after the playing item and after earlier adds; notices SNACK-12/13/14/15.
- WORDS-05 Server list notes (For you / Like this): "Last built D Mon" (shown only when the list is more than 3 days old, month names Jan..Dec), "Last built D Mon, the server did not answer" (kept list), "The server did not answer" (no build date), "Loading…"; no-list: "No list yet.". `sync/Sync.kt:234-240`, `feed/Recs.kt:73-81`
- WORDS-06 Scene and Like heading words: see LIKE-02, RADIO-04.
- WORDS-07 Player notes (mini player line and PLAYER-10, with Retry): "Slow connection. Loading…" (after 5 s of waiting for sound, online); "No connection. Still trying…" (offline); "The connection is too slow. Trying again shortly" (retries after 15 s); "No connection. Plays again when it's back" (resumes by itself when the network returns); "Couldn't play this track" (skips to the next); "Play limit reached" (skips; the free-play limit); "Couldn't play these tracks" (three failures in a row; paused); a calls pause "Paused by Bandcamp's limit until <time>" or "Paused by Bandcamp's limit" (holds, resumes when the pause ends). While the first two show the ring stays. `play/PlaybackService.kt:163,171,175,178,256,390-393`
- WORDS-08 Scene standings: "Couldn't load radios", "Your own radios couldn't load", "Nothing in this radio to play.", "Finding radios…", "Radios are being built. They arrive after the next night.", "Your own radios arrive after the night that reads your purchases.". `feed/Scenes.kt:66-71`
- WORDS-09 Scene-filter clause (not drawn on Android screens; for reference of the web): none.

## COVER (generated radio and kind covers; spec 034)

- COVER-01 Every radio and kind has a generated square cover: a contour map over a height field with the subgroup's icon as the central hill, in the kind's hue, shifted a little per radio by a seeded jitter (seed = id × 7919 for a radio; hash of "cat <kind>" for a kind). Same radio, same cover, on every phone (mulberry32 numbers). Drawn once off the main thread at 240 px (rows) or 480 px (tiles), cached; the cover's flat ground colour shows until drawn. Decoration only (names are beside them). `Covers.kt:44-145`
- COVER-02 Cover travels (shared-element transition) from a tile or row to the open radio's head, and a kind's to its page; one travelling cover per screen. `Covers.kt:121-142`, `M:873`
- COVER-03 Marks (line/dot drawings in a 24 box, subgroup mark else kind mark): defined for the 16 kinds and these subgroups, keyed "<Kind>/<Sub>": House/{Deep house, Classic & Chicago, Lo-fi & leftfield, Soulful & afro, Melodic & progressive, Funky & tech house}; Minimal/{Rominimal, Minimal deep tech, Microhouse, Minimal techno}; Techno & electro/{Hypnotic & deep, Dub techno, Hardgroove & tribal, Industrial & hard, Detroit, Acid, Electro, Ghettotech, EBM & new beat}; Disco & funk/{Italo & cosmic, Edits, Funk & boogie}; Trance & rave/{Psytrance & psybient, Old-school rave, Hardcore & gabber, Breakcore, Breaks, Hard house & bounce}; Jungle & D&B/{Drum & bass, Halftime}; Bass & garage/{UK bass, UK garage, Dubstep, Future bass, Grime & bassline}; Club/{Footwork & juke, Ballroom & Jersey, Latin & African club, Edits & bootlegs, Deconstructed, Hyperpop}; Chill/{Lo-fi, Trip-hop, New age & fourth world}; Ambient/{Drone, Berlin school, Modern classical}; Jazz & soul/{Soul & R&B, UK & new jazz, Fusion & jazz-funk, Spiritual jazz}; Hip-hop & beats/{Beat tapes}; Rock, indie & folk/{Folk & Americana, Indie & dream pop, Metal & punk}; Synth & vapor/{Games & chiptune, Dark & cold wave, Synth-pop & synthwave}; Global & reggae/{Dub & reggae, World & archives, Middle East & Asia, Latin America, Africa}; Experimental/{Electroacoustic, Noise & dark ambient, IDM & braindance}. A subgroup without a mark takes its kind's. A radio the server's sort does not know sits in Experimental / "Leftfield". `ui/Marks.kt:51-138`, `feed/Kinds.kt:31`

## SYS (system surfaces)

- SYS-01 Notification permission: on the first play on Android 13+ the system's notification prompt appears. `M:449`
- SYS-02 Share target: the app accepts shared plain text; a Bandcamp link in it is found with Bandcamp's search (at most three calls, at the press pace, at most one lookup per 30 s) and opens a Like this screen on "Looking it up…"; anything else gets a one-line answer (SNACK-22). The text is cut to 2 KB, never logged or sent to the server. `M:211-237,829-838`
- SYS-03 Link opener: a tapped `*.bandcamp.com` album/track link or the site root, `/music`, `/releases` opens in the app (found by search, then the album or band screen); what cannot be found opens in the system browser; offline: SNACK-23. `M:839-855`, `AndroidManifest.xml`
- SYS-04 Media controls (lock screen, notification, Bluetooth, headset): cover, title, artist; previous, play/pause, next; custom actions: the heart (display name "Add to wishlist" / "Remove from wishlist"), and one per top-three playlist (icons numbered 1 to 3; display name "Add to <name>" or "In <name>" with a check when it already holds the track; absent with no playlists). `play/NowPlaying.kt:20-42`, `res/values/strings.xml`
- SYS-05 Android Auto: listed as a media source: tabs "Playlists", "Feed", "Wishlist", "Owned"; releases/playlists then tracks, at most 100 per level; Feed tab follows the phone's order choice with the car's orders "By fans you follow", "By supporters", "By release date", "Random"; "Play all" / "Play from here" actions; voice search plays the best match; now-playing shows the heart and the top three playlists; "Log in on your phone" when lapsed. Source lines: "Playing from your feed", "Playing from your collection", "Playing from your wishlist", "Playing <playlist>", "Playing in the car". `play/Library.kt:93-165`, spec 018 item 19
- SYS-06 Audio session: audio continues with the screen off and in the background, follows audio focus (a call pauses it), pauses when headphones unplug; a queue and position survive kill. `play/PlaybackService.kt`
- SYS-07 Background feed refresh job: runs on the phone's schedule while the switch (ADMIN-05) is on; owned/wishlist never read in the background. `work/FeedRefresh.kt`

---

## Code/spec disagreements (the code is what is ported)

1. Spec 018 item 4 (feed rows) says the story line reads "and N others · K you follow" with an "Add to queue" beside play; code: the line is "N supporters" (or "1 supporter") with "K you follow" on its own line, and there is no visible Add to queue on any row (only a screen-reader action, FORYOU-09). `ui/FeedModel.kt:18-22`.
2. Spec 018 item 6 says the label on the album opens the label; code: the label is plain text (ALB-06).
3. Spec 018 item 7 lists orders "Newest first, Supporters, Fans you follow"; code: Newest first / Supporters / "Bought by fans you follow" / "Your taste" / "Random" on band, collection and fan pages (G-15). Spec 018 item 10's Owned/Wishlist orders likewise.
4. Spec 018 out-of-scope note says Not for me adds "Hidden N · Clear" as the last row of the feed's Filters; code has no such row (Not for me hides nothing since 2026-12-13).
5. Spec 018 item 12 says "Moving on to the next track never shows the ring"; code shows the ring whenever the player waits to sound after a resume, seek or skip (`M:378`).
6. Spec 018 item 3 (Home) lists search, feed card, Owned/Wishlist/Playlists, Following, gear; code adds the week card, For you, Fans to follow, Radio, History and Recent lists rows.
7. Spec 018 item 12 says failures read "Couldn't play this track · Retry"; code: note "Couldn't play this track" with a separate "Retry" control (PLAYER-10), and the mini player shows the note in the artist line without Retry.
8. Spec 034 (committed) has AC-1 to AC-6 only; "AC-7 Doesn't belong" (PLAYER-04, MISFIT) is in code and comments but not yet in the spec text.
9. Spec 034 AC-4 says Dance and Listening have small covers that only open; in code those are the group heads (no covers) and the kind tiles (covers, open only).
10. `AndroidManifest.xml` says "there is no view filter" in one comment and declares one (the VIEW filter for bandcamp.com links); the filter is real (SYS-03).
11. Feed chips say "New releases" and "Not owned"; the filter sheet says "New releases only" and "Not in my collection" for the same filters (both ported as is).

## MISFIT (Doesn't belong dialog, uncommitted spec 034 AC-7; alert dialog over everything)

- MISFIT-01 Opens from PLAYER-04 "Doesn't belong"; remembers the track it was opened on (the playing track may change before it is sent). `M:722,1637,1656`
- MISFIT-02 Title "Doesn't belong in <radio name>?"; body line "<track title> · <artist>" (muted); a multi-line text field (4 lines) with placeholder "Why? (optional)" (spoken "Why, optional" while empty), at most 300 characters (control and invisible characters stripped, whitespace collapsed, trimmed; empty = no reason). `ui/Player.kt:87-99`, `sync/Sync.kt:88-90,184`
- MISFIT-03 Buttons: "Report" (accent): queues the report on the phone (scene id, name, release key, track id, time, reason), snackbar "Noted: not <radio name>", then syncs; "Cancel" (and tapping outside or back) sends nothing. `Player.kt:102-103`, `M:724-728`
- MISFIT-04 Persistence: the report is queued in Room until the server took it (for the atlas's next build).

---

## Items with no obvious iOS equivalent (decide in the iOS spec)

- COVER-01/03: the generated contour covers and 100+ line marks (port the algorithm and the mark data, or draw natively).
- G-02: the animated tide background drawn from the cover's colours (needs a Metal/Canvas port).
- PLAYER-11: Material "wavy" progress as the scrubber (no system equivalent).
- SYS-04/05: media notification custom actions (iOS lock-screen controls allow only the standard remote commands, plus like/bookmark); Android Auto has no CarPlay behaviour specified here.
- SYS-02/03: Android SEND/VIEW intent filters (iOS: share extension, universal links; `*.bandcamp.com` cannot be claimed without associated domains).
- LOGIN: Android WebView cookie store shared with the page engine (iOS: WKWebView with a shared WKWebsiteDataStore).
- G-01/G-04/predictive back: iOS back is the swipe-from-edge and nav bar.
- ADMIN-09: system file pickers (UIDocumentPicker); ADMIN-04 debug button.
- SNACK: Material snackbars (iOS needs its own toast; the 4 s / 5 s timings and action buttons are part of the contract).
- Screen-reader custom actions (swipe rows, drag handles): VoiceOver custom actions.
- FORYOU-09: "Add to the queue" only reachable by screen reader on Android; iOS may add a visible control, but it is not in the port.

## Added 2026-12-15, after the Android change landed (b79c3951)

- RADIO-15 The wave (`Wave`, Common.kt:109): three small accent bars beside the name on every level over the radio that plays: Home's Radio tile, Your radios, the Dance or Listening head, the subgroup's chip and section head; on a kind's cover in a 26 circle of the map's base colour with the kind's name in the accent. They move while there is sound and stand still when paused or with animations off. Screen readers hear "Playing" as the row's state. `Radio.kt:311,335,384`, `Feed.kt:211`, `Screens.kt:285`
