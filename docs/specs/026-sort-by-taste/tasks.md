# 026 tasks

Each task starts with the test named, seen red for the right reason first (QUAL-3). **[H]** is the person's, by hand.
Nothing here is built. Slices ship alone, in order; A can be built before 025 lands (against the fixture file) and
is switched on by 025's `vectors` kind being served.

## A · The ask, and the rows that exist (AC-1 to AC-4, AC-6, AC-10, AC-11, AC-13, AC-14)

Built 2026-12-03 on `claude/recs-web-883f7a` (the web track). Corrections made while building, each in the commit
that found it:

- **A1:** the fixture is in 025's fixed shape (`album(id integer primary key, v blob)`, the id an album's or minus a
  stand-alone track's; `fan`, `near`, `meta` with `built_at`, `cg_run`, `dim`), written beside the file and renamed,
  as the take puts one in service. `vectorsDb(file, { albums, fans, builtAt })` takes [id, blob] pairs; `unit()`
  makes the blobs.
- **A5:** `ServerLists.taste` answers `{ ok, builtAt, scores }` or a code (`not-connected`, `none`, `away`,
  `too-many`); an answer that scores a key that was not asked is refused whole, as the task says (AC-10's "dropped"
  is stricter here).
- **A6:** the relay always exists: with no server, or not connected, it answers `not-connected` and asks nobody. A
  key the server had no vector for is remembered too, so it is not asked again that night. Its `request(keys, say)`
  is the way in for 027 B2. A night that changes a second time inside one request ends it as `away`.
- **A7:** `tasteOrder(items, keyOf, scores, reversed)` takes the key function, so each surface passes `tasteKey`
  over its own item shape. `loadTaste` also splits a list past 20,000 keys into requests and takes an
  `AbortSignal`. The order's words are one table, `TASTE`, in `src/taste/client.ts`.
- **A8, A9:** the order is offered in a build that has a server while Recommendations is on (the switch-off
  story); with the switch off the collection row loses it and the band row keeps Bandcamp's order and Random. A
  stored choice of Your taste asks once the collection is read, as any stored order sorts on arrival; **on another
  fan's collection it asks only on that visit's press** (the owner, 2026-12-03, built in the web track's Stop 6: the
  grid opens in the list's own order, Your taste offered; `pressedTaste` in `src/collection/wiring.ts`; a selection
  from another tab and the switch coming back on are not the press). Your taste
  pressed again before it ever applied (it was asking, or could not answer) asks again; it reverses only what is on
  screen. The band page's row, which only the development build drew (it came with Your scenes), is drawn wherever
  the build has a server. Plays say `band@026`, `collection@026`, `fan@026` while the list is in taste order.
- **A10:** `src/worker/research.ts` went whole (it held only the scenes relay and the laptop service's address) and
  `ServerLists`' list kinds are `recs` alone; `rg -i scenes src` finds the stored selection's read side and its tests.
- **A11:** `originLabel` reads any `<list>@026` as "<List>, by your taste" (`wishlist`, `discover` and `feed` too,
  for slices B and C). The `design/decisions.md` entry and the status lines on 016 and 017 are in the web track's
  Stop 2 report for the lead (shared state; 016 and 017's own status lines were written here).
- **A4:** the route's tests are in `server/taste.test.mjs` beside the reader's (as `/like`'s are in
  `like.test.mjs`), not in `main.test.mjs`, whose walk of the route list covers `/taste` on its own. No file and no
  vector for the fan are both `404 none`. A day's keys are counted only for an ask that was answered.

**Server**

- [x] **A1 · A fixture of the night's file.** `server/fixtures.mjs`: `vectorsDb(dir, { albums, fans })` writes a
  `vectors.db` of the shape in the impl-spec with hand-made unit vectors. Test first, `server/taste.test.mjs`: opened
  read-only, a fan's row and an album's row come back `dim * 4` bytes. *(DATA-1)*
- [x] **A2 · `tasteBody`.** `server/taste.test.mjs`: refuses no keys, 2,001 keys, a key of another shape, a body that is
  not an object, each naming `keys` and no value; drops repeats. *(AC-11, SEC-1)*
- [x] **A3 · `Taste.ask`.** Same file: a fan against three albums at cosine 1, 0 and -1 gives 1000, 500 and 0; a key
  with no row is left out; a fan with no row is `null`; a blob of the wrong length is no score, and one at an odd byte offset reads the same numbers; a deadline already
  past or a closed socket stops the reads; a file swapped under an open one is read from the new one on the next
  ask. *(AC-2, AC-10)*
- [x] **A4 · The route.** `server/main.test.mjs`: `POST /taste` with another fan's token scores that fan and never
  the one a body names (SEC-2); 404 with no file and with no vector for the fan; it counts against the fan's 60
  POSTs a minute with the syncs; the day's key count refuses past its cap; 503 past the deadline; the log line holds `asked=` and `scored=` and no key (BP-6); the route list's
  walk still passes. *(AC-11)*

**Background**

- [x] **A5 · `tasteBody` on the device and `ServerLists.taste`.** `src/sync/lists.test.ts`: no token or a refused one
  asks nobody; the request has no cookie and only `keys`; an answer with a key not asked, a number out of 0..1000, a
  fraction, 2,001 pairs or a `built_at` past 2100 is no answer; 401, 404, 429 and a timeout map to their codes.
  `src/recommend/egress.test.ts`' file list gains the two new files. *(AC-10, BP-3)*
- [x] **A6 · `TasteRelay`.** `src/worker/taste.test.ts`: a port from another extension or another site is closed;
  5,000 keys are asked in three runs and answered a run, the last with `done`; keys held are answered at once and
  not asked again; a changed `built_at` empties the map and starts the request again once; a 401 calls the sync's
  `refused`; nothing is written to storage (the test's storage and IndexedDB stay empty). *(AC-11)*

**Host page**

- [x] **A7 · `tasteKey`, `loadTaste` and `tasteOrder`.** `src/taste/client.test.ts`: an album, a track of a named
  album and a stand-alone track give `a<id>`, the album's key and `t<id>`; twenty seconds with no message is
  `away`, and each message restarts the wait; scored first, then unscored in the list's order, both ways. *(AC-2)*
- [x] **A8 · The collection tab.** `src/collection/rank.test.ts`: `taste` in place of `scenes`. `controls.test.ts`:
  the label and both names; with the grid in Supporters order and Your taste pressed, the mark stays on
  Supporters until scores land (`RowState.applied`); the status line holds "N of M
  scored"; the not-connected, nothing-yet and did-not-answer lines, the last with Try again. `selection.test.ts`: a
  stored `scenes` reads as purchase order with its filters kept. `wiring.test.ts`: a press asks once, a second press
  reverses without asking, another order pressed while asking drops the answer. *(AC-1, AC-3, AC-4, AC-14, States)*
- [x] **A9 · The band and label page.** `src/band/wiring.test.ts`: the row offers Bandcamp's order, Random and Your
  taste; cards the grid gains are asked for and sorted in; Bandcamp's order puts every node back; a play in taste
  order carries `band@026`. *(AC-6, AC-15, BP-1)*
- [x] **A10 · Your scenes leaves the client.** The files and names in the impl-spec's "What leaves", with their tests;
  `rg -i scenes src` afterwards finds only the read side of the stored selection. The server's `/scenes` test stays
  green. *(AC-13, DEV-1)*
- [x] **A11 · The words and the log.** `src/options/Metrics.test.tsx`: `band@026`, `collection@026` and `fan@026` read as their lists
  "by your taste". One entry in `design/decisions.md` (Your scenes replaced, the unlatched mark, the lines);
  status lines on 016 and 017. *(AC-15, BP-9, DEV-2)*
- [ ] **A12 · [H] Live pass**, `docs/usability/026-sort-by-taste.md` S1 and S5, once 025 serves vectors. *(QUAL-4)*

## B · The feed (AC-7, AC-12)

B1 and B2 built 2026-12-03 on `claude/recs-web-883f7a`. As built, where the task's words left room:

- **B1:** the asking line is Rebuild's own: the curtain, the receipt (in place of its progress text, Cancel kept)
  and the rail's live region all read "Sorting by your taste…" before the ask goes out. A failed ask applies
  nothing of that Rebuild: the list keeps its order, the receipt's note says why in the failure's own words, and the
  rail stays dirty, so Rebuild feed is the way to try again. Every Rebuild in taste order asks (the worker answers
  a repeat from its memory); a live pass reads the scores the last Rebuild held. The order is offered where the
  build has a server and Recommendations is on (`ControllerDeps.taste.offered()`); where it is not, a stored
  choice reads as Bandcamp's order with range and filters kept and nothing written, and a list in taste order goes
  back to Bandcamp's order when the switch goes off. `ORDERS` stays one list until B4 (nothing stored fails to
  parse yet); the split the impl-spec names belongs to the removal of `similar`. The wiring's half (the offer, the
  switch, `feed@026` on a play and on a queued card; the sidebar's new releases keep `feed`) is in a new file,
  `src/feed/wiring.taste.test.ts`.
- **B2:** the count is the receipt's note, "48 of 60 scored", of the cards shown, live with the filters ("Nothing
  here has a score yet." when none); a note of the scan's own follows it after " · ". The development build's line
  is `[bandpass] rail: taste: 48 of 60 shown scored`, at the Rebuild that applied it.

- [x] **B1 · The order.** `src/feed/ranking.test.ts`: a `taste` sorter, unscored last both ways, ties by position.
  `src/rail/controller.test.ts`: choosing it sets the pending state and asks nothing; Rebuild feed renders the
  asking line before the ask, asks for the cards' keys (`tasteKey`) and applies; a live filter change afterwards
  asks nothing; the receipt says "by your taste"; a failed ask leaves the applied order and says so. *(AC-4, AC-7)*
- [x] **B2 · The count.** Same file: the receipt carries scored of shown, and the development build logs the two
  numbers by count only. *(AC-3, AC-12)*
- [ ] **B3 · [H] The bar.** S2 on the person's own feed at 7 days: the share scored goes in
  `docs/usability/log.md`. Under half: stop here, both orders stay, the slice reopens with the number. *(AC-12)*
- [ ] **B4 · Fans like you leaves** (only after B3 at half or more). First a list, in this file, of what only it
  reaches (`rg` from `similar`, `slice0`, `defaultSimilar`, the note's `reason`); then the removal with its tests
  and the three `Record<Order, …>` tables in `src/rail/controller.ts`; `selectionStore.test.ts`: the offered orders
  and the read ones are two lists, and a stored `similar` reads as newest first with range and filters kept. One entry in
  `design/decisions.md` naming the lost card-level reason; a status line on 009. *(AC-12, AC-14)*
- [ ] **B5 · The collection pass and the graph** leave in 027 (the person, 2026-12-02); nothing is built for them here.

## C · The rows that are new (AC-8)

- [x] **C1 · Like this.** `src/recommend/wiring.test.ts`: the slice carries `orders` (List order, Your taste) only
  while the Like this tab is active; a press re-orders the whole answer before the cut and keeps the page; For you
  gets none. `src/feed/wiring.test.ts`: the rail receives them. The play's origin and the third order, Blended,
  are 027's. *(AC-5, AC-8)* Built 2026-12-03 in one change with 027 B1 to B4 (its tasks file has the notes), so
  the slice carries three orders from the start; the rail's half is in `src/feed/wiring.taste.test.ts` (there is
  no `src/feed/wiring.test.ts`).
C2 to C4 built 2026-12-03 on `claude/recs-web-883f7a`. As built, where the tasks' words left room:

- **C2:** the fixture is 018's capture of a live `wishlist_items` answer (`src/host/__fixtures__/wishlist-items.json`,
  already scrubbed and scanned); `fetchWishlistPage` goes through the collection read's parser.
- **C3:** the captures disagree on the nesting inside `#wishlist-grid` (the list directly in
  `#wishlist-items-container`, one div deeper in `research/wishlist/capture`, and `div.inner > #wishlist-items` in
  the derived not-mine fixture), so the block is found by its shape: the grid's own child that holds the list. That
  whole block is what the takeover hides, so the row and our grid go beside the wishlist's grid: `inner` is its
  parent (`#grids` on the page) and `before` the grid itself; a grid inside `#grid-tabs-sticky` is no wrapper. The
  impl-spec's Selectors row is corrected to say so (2026-12-03, Stop 4).
- **C4:** the wishlist's row is the collection's wiring with `surface: "wishlist"`, started by `startWishlist`, which
  waits for the wrapper (another fan's `#wishlist-grid` is empty until its tab is opened). Nothing is read on
  arrival: the press of Your taste reads, on its own under 500 (it counts in 013's hour of unpressed reads) and
  behind "Read all N to sort" at 500 or more. No copy and no selection are stored. Date added is Bandcamp's own
  order and does not reverse. Because the row and grid sit outside the tab's own grid, the wiring shows them only
  on the wishlist tab and out of its search, and gives Bandcamp's block back when they hide; with Your taste not
  offered there is no row. The row and grid are held to the width of Bandcamp's block and centred (measured; not
  seen live). `CollectionFrame` gains `label` ("Bandpass's wishlist grid"). **Found on the way, and fixed with a
  test:** the collection's stand-in kept the fan page's cards while another tab was shown (the wishlist's own
  cards then got no treatment); it hands them back when its tab is left and takes them again on return. The
  origin's test, missing since A8, is in `src/wishlist/wiring.test.ts` (`wishlist@026`, `collection@026`).

- [x] **C2 · The wishlist's read.** `src/host/fan.test.ts` on a fixture cut from the wishlist capture:
  `wishlist_items` pages from the last item's own token, stops on an error envelope, and gives the collection
  read's items. *(BP-4)*
- [x] **C3 · The wishlist's wrapper.** `src/host/fanpage.test.ts` on `wishlist.html` and `wishlist-not-mine.html`:
  `wishlistWrapper` finds the grid, the inner block and the pager; the row's host is inside `#grids`, before the
  wishlist's grid, outside `#grid-tabs-sticky`; hiding and giving back restores every inline style. *(BP-1, BP-4)*
- [x] **C4 · The wishlist row.** `src/collection/wiring.test.ts`: started on the wishlist's parts, the row offers
  Date added and Your taste and no filter; a wishlist longer than loaded offers "Read all N to sort"; sorted, our
  grid stands in and the heading says the count scored; Show Bandcamp's grid puts it back; Bandcamp's search grid
  hides the row; a play carries `wishlist@026`. *(AC-8, AC-15)*
C5 and C6 built 2026-12-03 on `claude/recs-web-883f7a`. As built, where the tasks' words left room:

- **C5:** `visualOrder(grid, lis)` gives the handed cards `order` below zero (the first of n is `-n`), so a card
  not handed over (zero, the default) draws after them in Bandcamp's own order; it styles only cards that are the
  grid's own children and returns its restore. The capture has sixty results, fifty-eight of them release cards.
  The row's anchor is `discoverRowAnchor`: the results container, before `div.results-grid`. Both are in the
  server's HTML, so they are the same two nodes after Vue replaces `ul.card-grid`; Bandcamp's own sort menu is in
  the filter banner above, outside the container.
- **C6:** the row is the collection's (`mountRow`, `CollectionControls`) with two orders, Bandcamp's order and Your
  taste, drawn where the build has a server and shown while Recommendations is on; its host takes a whole row of
  the container's CSS grid. Keys are the cards' own (`a<id>`, `t<id>`): the results call names no album for a
  track, so a track of an album has no score here (the impl-spec's `shortcut:`). Only cards the results call has
  joined are sorted; an unjoined card is untouched and draws after. The run the player gets is the drawn order. A
  replaced grid node resets the row and drops the scores held. Not seen live: the gate in C7 (keyboard focus
  follows Bandcamp's order) stands as written.

**The host-page review of C2 to C6 (2026-12-03), each fix seen red first but 4 and 7:** (1) one owner for the fan
page's stand-in slot, and the collection hands its cards over only while its tab is shown
(`src/collection/wiring.slot.test.ts`, both rows on the real fan page); (2) a read bounded in pages of what its first
page held; (3) `visualOrder` refuses a container that is not a grid or flex row and the row stays on Bandcamp's
order; (4) a swap through no grid: the test was **green on arrival**: the pass with no grid already counts as a
swap (`null !== lastGrid`) and resets the row; kept as a guard; (5) the wishlist's width measured before the block
is hidden; (6) the wishlist's own words in two announcements; (7) a handle that did not mount is not kept: no test,
since the caller and `startCollection` read the same wrapper in the same task and no path to red was found;
(8) `wishlist_data.hidden` true read as a wishlist that cannot be read.

- [x] **C5 · `visualOrder` and the anchor.** `src/host/discover.test.ts` on `research/discover/capture`: sets `order`
  on the given `li`s and nothing else, restore removes exactly what it set, a card not handed to it is untouched;
  the row's anchor resolves on the capture and again after the grid node is replaced. *(BP-1, BP-4)*
- [x] **C6 · The discover row.** `src/discover/wiring.test.ts`: Bandcamp's order and Your taste; a batch from "View
  more results" is asked for and ordered in; a replaced grid node resets the row to Bandcamp's order; the player's
  queue follows the drawn order; a play carries `discover@026`. *(AC-8, AC-15)*
- [ ] **C7 · [H] Live pass**, S3 and S4. **The gate on discover:** tabbing through a sorted grid; if the focus
  order reads as broken, C5 and C6 come back as a grid of our own or discover does not ship. One entry in
  `design/decisions.md`.

## D · The phone (AC-9)

- [x] **D0 · Read `sync/Sync.kt`, `feed/Ranking.kt`, `feed/ListRanking.kt` and `ui/Recs.kt` whole** and correct this
  slice's tasks against them before the first test (the lead's review did not reach the phone).
  *(Read 2026-12-03. What the code has that the tasks did not: there is no `SyncTest` or `RankingTest` (the wire's
  tests are a file a spec, the feed's orders are `FeedOrdersTest`); the phone's feed applies an order on the press,
  and Rebuild feed is a walk of Bandcamp, so Your taste applies on the press there as everywhere; a Like this list
  kept only its cut 200 rows, so the answer is now held in memory to sort the whole of it; the list screen's sheet
  had no Order head; a play's origin is a constant a list, so the taste codes are a suffix.)*
- [x] **D1 · The wire.** `TasteSyncTest`: `Wire.tasteBody` gives `keys` and nothing else for 1 to 2,000 keys of the
  wire's shape, repeats dropped, and no body for anything else; `Wire.tastePage` takes a `built_at` and pairs, and
  an answer with a key not asked, a number out of 0..1000, a fraction, 2,001 pairs or a `built_at` past 2100 is no
  answer. `HttpServer.taste` against a local server: a POST to `/taste` with the token, no cookie and only `keys`;
  401, 404, 429 and 503 each their own answer. `HeardSync.taste`: no token, a refused one or another account's
  asks nobody, and a 401 is the sync's own refusal.
- [x] **D2 · The scores are held in memory** by the one holder every list reads (`TasteScores`); no table.
  `TasteScoresTest`: 5,000 keys are asked in three runs, one at a time; a key held, or asked and unscored, is not
  asked again; a new `built_at` empties the map and starts the request again, once, so no list mixes two nights;
  another fan's token starts empty; the server stopping mid-list keeps what landed and says so with Try again; each
  of the States has its sentence, and the count is "N of M scored".
- [x] **D3 · The orders.** `FeedOrdersTest`, `ListRankingTest`: Taste both ways, unscored last in the list's own
  order, ties by position, a track by its album. `LikeTest`: `Like.rows` sorts the whole answer by taste before the
  caps and the cut to 200, and the list's own order when not asked to.
- [x] **D4 · The screens.** `TasteScreenTest`: the feed's sheet offers Your taste with its two names, and draws the
  line with Try again in the sheet and over the list; the order menu
  offers it on Owned, Wishlist and a band's list, with the line under the controls; the Like this
  screen's sheet has an Order head (List order, Your taste, the second reversing) and For you has none. The mark
  stays on the order the list is in while the scores are asked for, because the choice is taken only when they
  land (`MainActivity`, not under a unit test). `TasteSyncTest`: a play from a list in taste order
  carries the list's code with `@026` (feed, band, collection, wishlist); a Like this list keeps its own code until
  027 slice B numbers its orders.
- [ ] **D5 · [H] On the device**, with the installed build confirmed first.
