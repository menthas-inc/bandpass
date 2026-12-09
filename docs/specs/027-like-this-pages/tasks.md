# 027 tasks (slices 0, A and B)

Slice 0 built 2026-12-03 on `claude/recs-web-883f7a` (the web track). Corrections made while building, each in the
commit that found it: **0.1** names `src/sync/heard.test.ts`, which did not exist (the sync's tests are in
`sync.test.ts`); it was created for this one test, with the raw helpers both it and `graphStore.test.ts` use in
`tests/graphRaw.ts`. **0.3** removed more than the list names, each because nothing read it once the pass and the
person cards were gone: `src/host/fan.ts`' `fetchFanPage`, `fetchFollowingFans` and `setFanFollowed` with their
parsers, tests and three fixtures; `src/recommend/collect.ts` became `seedDeps.ts` (`seedReadDeps`); the scheduler's
pass-only numbers; `leadTrack` lost its buyers argument; `diag:model` joined the keys the cleanup removes. **0.6**:
"connected" for Like this is anything but a plain no, so a token that stopped working keeps the tab and gets its
sentence at a press (For you stays hidden on anything but a plain yes, 023 AC-1); Recommendations off also takes
More like this off every card, which it did not before. Left in place, unread outside their own tests:
`tombstoneBand`, `allBands`, `slugOf`, `fanSlug`, and the reason forms `band`, `label` and `tags`.

Each task starts with the test named, seen red for the right reason first (QUAL-3). **[H]** is the person's, by hand.
Nothing is built. Slice C has no tasks until 025 answers AC-20. Slice B waits on 026's `/taste` (its tasks A1 to
A6) and on 025 serving vectors.

## 0 · The browser's side leaves (AC-1 to AC-5)

- [x] **0.1 · The listen log is fenced first.** `src/recommend/graphStore.test.ts`: after `clearGraph()` the four
  stores are empty and every row of `listen` is still there, in order; a `putListen` during it lands.
  `src/sync/heard.test.ts`: the plays sync reads the same rows before and after. *(AC-2, AC-3)*
- [x] **0.2 · The cleanup runs once.** `src/worker/recommend.test.ts`: at start with no `recommend:graph-cleared` the
  stores are cleared, `recommend:pass:<fanId>`, `recommend:driver`, the `pass` lease and the old `recommend:like:`
  key are removed, and the key is written last; a transaction that fails leaves the key unset and the next start tries again; with the key
  set nothing is touched. *(AC-3)*
- [x] **0.3 · The types go, and the checker names the callers.** Delete the fan, fetch, item and follow rows' types
  and methods, `PassDeps`, `similar` and `SnapshotMessage`; follow `pnpm typecheck` to every caller. Expected, to
  be corrected by the checker: the impl-spec's Background, Offscreen, Host page, Popup and options paragraphs, and
  023's C1. Tests that only exercised what went go with it; `rg` for the storage keys and message types read by
  string (`"model"`, `likeResult`, `graph`, `recommend:pass`) finds none left; `itemRow`, `trackBuyers` and their
  schemas are gone. `src/popup/App.test.tsx`: the Forget line's size is the listen log's, not zero. *(AC-1)*
- [x] **0.4 · What must still work.** Each seen green before 0.3 and after: `src/recommend/model.test.ts` (`variety`,
  `rankStories`); `src/recommend/likeRead.test.ts` (a thin seed reads one buyer list; an artist seed one
  discography call under the cap; a 429 is recorded); `src/collection/read.test.ts` (013's read, no graph write);
  `src/feed/tasks.test.ts` (cards' release and buyer-list calls); `src/worker/player.test.ts` (a play is logged);
  `src/options/Metrics.test.tsx` (a track folds into its album from the release cache). *(AC-2, AC-5)*
- [x] **0.5 · No browser walk is offered.** `src/recommend/wiring.test.ts`: every server failure draws its sentence
  with Try again and no other button; the worker has no `source: "browser"` branch. *(AC-1, States)*
- [x] **0.6 · Not connected.** `src/recommend/wiring.test.ts`, `src/feed/storyTracks.test.ts`,
  `src/wishlist/cards.test.ts`: with `likeOn` false a card draws no More like this and nothing else moves; a
  disconnect mid-visit keeps the tab and the drawn list with the one line; the tab row is drawn from the last known
  connection. *(AC-4)*
- [x] **0.7 · The manifest and the build.** `wxt.config` test or the build's own check: no `worker-src`, the
  offscreen reasons without `WORKERS`; a play starts in the development build afterwards (its offscreen page loads
  from the watcher); `pnpm build` passes `scripts/measure-bundle.mjs`, and the feed script's size goes in this
  file. Status lines on 019 and 020; one entry in `design/decisions.md`. *(BP-5, AC-22, DEV-2)*
  **Done 2026-12-03:** `pnpm build` passes the manifest and size checks; `feed.js` 289.9 KB minified (323.5 KB on
  2026-11-27), `fan.js` 217.2 KB, `discover.js` 184.5 KB, `host.js` 186.7 KB, the limit 350 KB. The play in the
  development build is the live pass's (0.8): no browser was driven from this track. The `design/decisions.md`
  entry is in the track's Stop 1 report for the lead to add on `main` (shared state).
- [ ] **0.8 · [H] Live pass**, S5: plays and heard marks from before the update are all there.

## A · A list a request, and the links (AC-6 to AC-13)

Server and web built 2026-12-03 on `claude/recs-web-883f7a` (A1 to A8); the phone's A10 to A14 are the phone track's.
Corrections and choices made while building, each in the commit that found it:

- **A1:** the answer's `seed` also says what was answered, `type` (`a` or `t`), since AC-12's heading ("Like the album
  …") cannot be told from the words alone; `{ type, title, artist? }`, each word cut at 300 on the server. One seed
  is named whether or not buyers were supplied; several seeds (an artist's or a label's) are not.
- **A5.0, read before the rewrite:** `reload()` was called by the result key, the old kept-list key, a `likeState`
  of `done` (the asker's and any other tab's) and the startup path; `likeRecord` was read by `listed`,
  `releaseOrigin`, a card's reason and story line, the column's empty states, the impressions' `builtAt`, the note
  line, Reset, the tab switch's fragment, the receipt, and the disconnect rule. Now `likeRecord` is set by
  `likeList` alone and `reload()` reads the For you record, the hidden list and the links.
- **A5:** every ask checks the worker's hold first (a press too: the index changes once a night, and an answer is
  cut again each time it is used); an ask carrying `buyers` never reads it. The ask, its states and its list name
  the list's id (the record's), not the seed. `likeList` also carries `nightAt` and, until B4, `version`.
- **A6:** a thin seed on a load first looks at the buyer lists already kept (`cachedBuyers`, no call) and asks
  again with them; only with one missing does it draw the line and the button. An unknown id shows "Finding
  similar…" for the wait (two seconds) and then drops the fragment.
- **A7:** the id for a card's link is the seed's own if it is already among the links, so "keeps its id" and "the
  address already drawn" agree; it is minted otherwise, kept for the page's life, and written on the press
  (`src/recommend/likeOn.ts`, which the five wirings already held). A failure's Try again is drawn in the column
  (`RecommendFeed`'s `empty.action`), since a failed ask leaves no list there; the rail keeps the sentence. Try
  again asks by the record, with no second search. Reset keeps the link (AC-10) where 019's Reset forgot the list.
- **A8:** Undo is offered for ten seconds (`shortcut:` a fixed window; the kit takes `undo` for as long as it is
  given), and puts back what Clear took under any request made since.

**Server**

- [x] **A1 · The seed's words.** `server/like.test.mjs`: an album's answer carries `seed.title` and `seed.artist` from
  the index; a track folded into its album carries the album's; a set carries none. *(AC-10, AC-12)*
- [x] **A2 · Three in flight.** `server/like.test.mjs` (the route's tests live there, not in `main.test.mjs`; corrected while building): a fan's second and third asks run beside the first; the
  fourth is 409; with two fans, the fifth walk in all is 503 (the total counts walks, not fans); the counts fall
  when an ask ends or fails. *(AC-9)*

**Background and host page**

- [x] **A3 · The link records.** `src/recommend/stores.test.ts`: twenty at most, newest first; a seed asked again
  moves up and keeps its id; a record of another shape is dropped on read; words longer than 300 are cut; the key
  is under `recommend:`. *(AC-10)*
- [x] **A4 · The address.** `src/host/likeLink.test.ts`: the fragment is the id alone, sixteen hex; a fragment of any
  other shape reads as none; no title or artist can be put in it. *(AC-7, BP-6)*
- [x] **A5.0 · Read `src/recommend/wiring.ts` whole** and list every caller of `reload()` and every read of
  `likeRecord` in this file before A5 to A7.
- [x] **A5 · Nothing is written, and only the asker hears.** `src/worker/recommend.test.ts`: a served list is posted
  to the asking port and to no other, and `storage.local` holds no list; an ask for a seed the hold has is answered
  with no fetch; a miss asks; a play's listen row is written while an ask is still out. `src/messages.test.ts`:
  `likeList` takes 200 releases and refuses 201. `src/sync/lists.test.ts`: the answer's `seed` is checked, a word
  past 300 refuses it. `src/recommend/wiring.test.ts`: a tab with a list keeps it when another tab's ask ends.
  *(AC-6, AC-9)*
- [x] **A6 · A load.** `src/recommend/wiring.test.ts`: an id not in the store draws the links view and asks nobody;
  a known id asks the server once and Bandcamp never (the fake scheduler sees no lease taken); a thin answer with
  no cached buyer list draws the line and Read who bought it, and only the press takes the lease; the record gets
  the answer's words. *(AC-7, AC-8)*
- [x] **A7 · A press.** Same file: a card's More like this carries an id minted at draw with nothing written; the
  record is written on `pointerdown` and on Enter; a load with an unknown id waits for the links key and asks when
  the record lands inside two seconds, and draws the links view when it does not; the record gains its words when
  the answer lands, and a record without words is not listed; the paste field's Find similar writes it and sets
  the fragment; Reset drops the fragment and draws the links view; a tab
  with a list does not redraw when the links key changes. *(AC-9, AC-10)*
- [x] **A8 · The links view.** `src/recommend/kit.test.tsx`: `LikeRecents` draws title, artist and `ago`, rows of 44
  px that are links to a new tab, the head with its count and Clear; empty, it is not drawn. `wiring.test.ts`:
  Clear empties the store and Undo restores it. *(AC-10, AC-22)*
- [ ] **A9 · [H] Live pass**, S1, S2, S4; one entry in `design/decisions.md`.

**Phone**

- [x] **A10 · Read `MainActivity.kt`'s like route, `ui/Recs.kt`, `ui/Screens.kt` and `feed/Like.kt` whole** and
  correct A11 to A13 before their first test.
  *(Read 2026-12-03. What the code has that the tasks did not: the list, its filters and its press live in one
  process-wide holder, `Liking`, not in the screen; a shared or pasted link opens its screen before Bandcamp's
  search has named the seed; `RecList` keys its place and its focus on the heading; the wire is `Wire.likePage` in
  `sync/Sync.kt`; `App()` has no test, so what the navigation does is A14's.)*
- [x] **A11 · The table and the words.** `SchemaTest`: v7's rows come through into v8 and `like_link` starts empty.
  `LikeLinksTest` (Room in memory): twenty rows at most, newest first; a seed asked again moves up and keeps its
  id, an artist or a label being the same seed by its band id whatever its newest releases are by then; a link
  looked up after its screen opened takes that screen's id; a record is listed only once it has words; it reads
  back as the seed it was asked by. `LikeSyncTest`: the answer's `seed` words are read, cleaned and cut; a `seed`
  of another shape is no answer; an answer with none is an answer. `LikeTest`: the heading is the answer's words
  when it has them, the phone's own when it has none (an artist, a label, a server from before A1).
- [x] **A12 · A screen a list.** The route is `like/{id}`, the record's id. `Liking` holds the one list in memory with
  the id it is for: a screen whose id that is not (Back to a list under another, a screen restored) asks again
  from its record, and one whose record is gone leaves. `LikeScreenTest`: `RecsState.key`, the back-stack entry,
  keys the place and the focus: two keys keep their own place, a new key's heading takes focus, and a heading
  renamed under one key (the answer's words landing) does not take it again. Two lists on the stack and Back
  asking again are not under a unit test (A14).
- [x] **A13 · Home's row.** `ScreensTest`: Recent lists under Following with its count, absent at zero
  (`MainActivity` hands it zero with no token). `RecentScreen`: a row a link with its title, artist and age, 48 dp,
  and a press opens it. No Clear on the phone: AC-11 asks for the links, and Clear with Undo is AC-10's.
- [ ] **A14 · [H] On the device.**

## B · The order (AC-14, AC-15, AC-21)

B1 to B4 built 2026-12-03 on `claude/recs-web-883f7a` with 026 C1. As built, where the tasks' words left room:

- **The wire inside the extension.** The page's `like` message gains `order` (`list`, `blended`, `taste`; absent is
  the engine's own) and `reversed` (Your taste alone); an order press is the same message again for the same record,
  which the worker answers from its hold. The `likeList` back names the order the list is in, `scored` and `of`
  (counts of the items kept, before the variety rule and the 200), and `tasteWhy` when the order could not answer:
  the list is then in the engine's order. Its `version` is gone (B4).
- **B2.** `cut` asks the relay for the keys it kept (nothing owned, hidden or of the seed's own band), once a cut,
  through `TasteRelay.scores(keys)`: the relay's own map answers a repeat with no request. In an order that is not
  the engine's, an item's place stands in for its score in the variety rule's fill, as a set walk's does; an entry
  keeps the engine's score. "Read from the stored `ui`" is the page's half and is in `wiring.test.ts`.
- **B3.** On a failed re-cut the page keeps the list it has and does not take the worker's list in the engine's
  order (AC-15, "leaves the list as it was"); on a load in a remembered order that cannot answer it takes that list
  and says why once, with "Found similar music" (AC-17). The remembered choice stays the choice. The line under the
  group stays after a sort ("Sorted by your taste, 412 of 500 scored"; "Blended, 412 of 500 scored"), so the count
  is on screen and not only announced (026 AC-3). A re-cut the worker never answers ends on "The server did not
  answer." by the tab's own clock (20 s). With no list on screen a press moves the remembered choice and asks
  nothing. The kit's group, where `orderGroup` is given: rows 44 px, one tab stop, and the arrows, Home and End move
  the focus without choosing (a press asks the server and Your taste pressed again reverses, so moving is not
  choosing). The feed's own Order group is as it was.
- **B4.** `likeOrigin(engine, order)`: Fans also bought is `like@027.1` List order, `.2` Blended, `.3` Your taste;
  Nearby albums (slice C) `.4`, `.5`, `.6`. The server's side of the pattern is pinned in `server/state.test.mjs`.
  `originLabel` reads "Like this · Fans also bought · Blended"; a row from before 027 keeps "Like 020.1".

- [x] **B1 · Fusion.** `src/recommend/model.test.ts` (or beside `cut`): two orders fused with the constant 60; an
  album one order lacks gets nothing from it; ties keep the engine's order; a set walk's places stand in for scores.
- [x] **B2 · `cut` takes an order.** `src/worker/recommend.test.ts`: each order is applied before `variety` and the
  200 (a band with five albums at the top of taste still shows three a page); Your taste reverses, Blended does
  not; unscored last; an order change re-cuts the held answer with no `/like` ask and at most one `/taste` ask an
  answer, through `TasteRelay`'s own map; with the hold empty it asks `/like` again first; the order is read from
  the stored `ui` on the next load. *(AC-14)*
- [x] **B3 · The rail.** `src/recommend/wiring.test.ts`: three orders on the Like this tab only; the mark stays on
  the applied order until the list is sent again; the line and the announcement; a failed taste ask leaves the
  list and says so once. Kit: `reversible: false` draws no arrow; a blocked group keeps focus. *(AC-15, AC-22)*
- [x] **B4 · The origin.** `src/recommend/metrics.test.ts`: six codes, each matching the wire's pattern on both
  sides; `originLabel` names all six; a play from a reopened list carries the engine and order in force. *(AC-21)*
- [ ] **B5 · [H] Live pass**, S3.

## C · The second engine, Nearby albums (AC-16 to AC-20, AC-21's .4 to .6)

Planned and read by the lead (2026-12-03), then built on `claude/recs-web-883f7a` against the fixture: no file with
`near` rows exists on the server before the night of 2026-12-04. As built, where the tasks' words left room:

- **AC-20's words changed** (the lead's answer): "an ask reads one row" is "one row a seed", so an artist or a label
  can answer; their rows are fused by rank. Changed in the feature spec with this block.
- **Negative keys are real** (`ml/cg/data.py` `purchases`, the lead's reading): a row's own id and any neighbour may
  be minus a stand-alone track's id; both are tested.
- **C3**: the route's tests are in `server/like.test.mjs`, where `/like`'s live.
- **C6**: the rail's half (`src/feed/wiring.taste.test.ts`) was green on arrival: the like slice reaches the rail as
  it is. The rest was seen red first.
- **C7**: the switch's accessibility is tested in `src/recommend/kit.test.tsx` beside the Order group's;
  `tests/kit-a11y.test.tsx` holds the feed rail's own checks and takes no Like this piece.

- [x] **C0 · Read `src/recommend/wiring.ts` whole again** and list every reader of `likeRecord`, `likeBusy` and
  `ordering`. *(Done: the engine press reuses the order's re-cut path; `ordering` gains an `engine` flag.)*
- [x] **C1 · The rows.** `server/taste.test.mjs` on `vectorsDb` with `near` (`server/fixtures.mjs`, `nearBlob`): a row
  in order, stopped at the first zero; a negative id as a row and as a neighbour; no row; blobs of 7 and 808 bytes, of
  another type, an id past a safe integer; no table and an empty table are `null`; no file is 404; the file replaced
  under the reader. *(AC-20)*
- [x] **C2 · The engine's answer.** `server/like.test.mjs`: `likeBody`'s `engine` and `buyers`; one seed's row named by
  the index's cards, an untitled or unknown id left out, no `score`, no `k`, the same for any asker; a track seed folded
  or standing alone; several seeds fused by rank with ties by key; no index; the deadline and a closed socket.
  *(AC-16, AC-19, AC-20)*
- [x] **C3 · The route.** `server/like.test.mjs`: 404 with no file, the list with one; the minute's count, the three
  in flight and the four in all shared with the walk; the note holds the word and no id. *(AC-19)*
- [x] **C4 · The wire on the device.** `src/sync/sync.test.ts` (`likeBody`), `src/sync/lists.test.ts` (`near-none`,
  the answer's `engine`). *(AC-19)*
- [x] **C5 · The worker.** `src/worker/recommend.test.ts`: the hold keyed by engine; `near-none`, `near-seed`; never
  thin; the cut, the orders and the 200 over a Nearby answer; the `near` reason; `likeList.engine`. *(AC-16, AC-18)*
- [x] **C6 · The switch.** `src/recommend/wiring.test.ts`: the slice's engines on the Like this tab only; a press with
  a list; cannot answer, by code and by the clock; a load in a remembered engine that cannot answer; a press with no
  list; `.4` to `.6`; the card's two sentences. `src/feed/wiring.taste.test.ts`: the rail draws it. *(AC-16 to
  AC-18, AC-21)*
- [x] **C7 · The kit.** `src/recommend/kit.test.tsx`: Similar by, and the Nearby card's story line. *(AC-22)*
- [x] **C8 · Sizes and the gate.** `pnpm build`: the sizes are in the web track's Stop 4 report.
- [ ] **C9 · [H] Deploy the server, then the live pass**, after the first night with `near` rows: a seed with many
  buyers under both engines and all three orders; a seed with under five buyers; an artist seed; the same seed from
  two accounts; the network panel; the four sentences above. One entry in `design/decisions.md`.

## E2 · Engine 2 for the walk (round 3, a-like `e_rrf`)

- [ ] **E2.1 · The walk answers `e_rrf`** = RRF(walk at 0.1, same cart, RRF(walk, second step)) in `server/like.mjs` (`BANDPASS_LIKE_ENGINE=1` the old order); tests and `server/like.parity.json` done, uncommitted; [H] deploy, then time a popular seed on the real index.
