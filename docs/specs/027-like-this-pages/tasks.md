# 027 tasks (slices 0, A and B)

Each task starts with the test named, seen red for the right reason first (QUAL-3). **[H]** is the person's, by hand.
Nothing is built. Slice C has no tasks until 025 answers AC-20. Slice B waits on 026's `/taste` (its tasks A1 to
A6) and on 025 serving vectors.

## 0 · The browser's side leaves (AC-1 to AC-5)

- [ ] **0.1 · The listen log is fenced first.** `src/recommend/graphStore.test.ts`: after `clearGraph()` the four
  stores are empty and every row of `listen` is still there, in order; a `putListen` during it lands.
  `src/sync/heard.test.ts`: the plays sync reads the same rows before and after. *(AC-2, AC-3)*
- [ ] **0.2 · The cleanup runs once.** `src/worker/recommend.test.ts`: at start with no `recommend:graph-cleared` the
  stores are cleared, `recommend:pass:<fanId>`, `recommend:driver`, the `pass` lease and the old `recommend:like:`
  key are removed, and the key is written last; a transaction that fails leaves the key unset and the next start tries again; with the key
  set nothing is touched. *(AC-3)*
- [ ] **0.3 · The types go, and the checker names the callers.** Delete the fan, fetch, item and follow rows' types
  and methods, `PassDeps`, `similar` and `SnapshotMessage`; follow `pnpm typecheck` to every caller. Expected, to
  be corrected by the checker: the impl-spec's Background, Offscreen, Host page, Popup and options paragraphs, and
  023's C1. Tests that only exercised what went go with it; `rg` for the storage keys and message types read by
  string (`"model"`, `likeResult`, `graph`, `recommend:pass`) finds none left; `itemRow`, `trackBuyers` and their
  schemas are gone. `src/popup/App.test.tsx`: the Forget line's size is the listen log's, not zero. *(AC-1)*
- [ ] **0.4 · What must still work.** Each seen green before 0.3 and after: `src/recommend/model.test.ts` (`variety`,
  `rankStories`); `src/recommend/likeRead.test.ts` (a thin seed reads one buyer list; an artist seed one
  discography call under the cap; a 429 is recorded); `src/collection/read.test.ts` (013's read, no graph write);
  `src/feed/tasks.test.ts` (cards' release and buyer-list calls); `src/worker/player.test.ts` (a play is logged);
  `src/options/Metrics.test.tsx` (a track folds into its album from the release cache). *(AC-2, AC-5)*
- [ ] **0.5 · No browser walk is offered.** `src/recommend/wiring.test.ts`: every server failure draws its sentence
  with Try again and no other button; the worker has no `source: "browser"` branch. *(AC-1, States)*
- [ ] **0.6 · Not connected.** `src/recommend/wiring.test.ts`, `src/feed/storyTracks.test.ts`,
  `src/wishlist/cards.test.ts`: with `likeOn` false a card draws no More like this and nothing else moves; a
  disconnect mid-visit keeps the tab and the drawn list with the one line; the tab row is drawn from the last known
  connection. *(AC-4)*
- [ ] **0.7 · The manifest and the build.** `wxt.config` test or the build's own check: no `worker-src`, the
  offscreen reasons without `WORKERS`; a play starts in the development build afterwards (its offscreen page loads
  from the watcher); `pnpm build` passes `scripts/measure-bundle.mjs`, and the feed script's size goes in this
  file. Status lines on 019 and 020; one entry in `design/decisions.md`. *(BP-5, AC-22, DEV-2)*
- [ ] **0.8 · [H] Live pass**, S5: plays and heard marks from before the update are all there.

## A · A list a request, and the links (AC-6 to AC-13)

**Server**

- [ ] **A1 · The seed's words.** `server/like.test.mjs`: an album's answer carries `seed.title` and `seed.artist` from
  the index; a track folded into its album carries the album's; a set carries none. *(AC-10, AC-12)*
- [ ] **A2 · Three in flight.** `server/main.test.mjs`: a fan's second and third asks run beside the first; the
  fourth is 409; with two fans, the fifth walk in all is 503 (the total counts walks, not fans); the counts fall
  when an ask ends or fails. *(AC-9)*

**Background and host page**

- [ ] **A3 · The link records.** `src/recommend/stores.test.ts`: twenty at most, newest first; a seed asked again
  moves up and keeps its id; a record of another shape is dropped on read; words longer than 300 are cut; the key
  is under `recommend:`. *(AC-10)*
- [ ] **A4 · The address.** `src/host/likeLink.test.ts`: the fragment is the id alone, sixteen hex; a fragment of any
  other shape reads as none; no title or artist can be put in it. *(AC-7, BP-6)*
- [ ] **A5.0 · Read `src/recommend/wiring.ts` whole** and list every caller of `reload()` and every read of
  `likeRecord` in this file before A5 to A7.
- [ ] **A5 · Nothing is written, and only the asker hears.** `src/worker/recommend.test.ts`: a served list is posted
  to the asking port and to no other, and `storage.local` holds no list; an ask for a seed the hold has is answered
  with no fetch; a miss asks; a play's listen row is written while an ask is still out. `src/messages.test.ts`:
  `likeList` takes 200 releases and refuses 201. `src/sync/lists.test.ts`: the answer's `seed` is checked, a word
  past 300 refuses it. `src/recommend/wiring.test.ts`: a tab with a list keeps it when another tab's ask ends.
  *(AC-6, AC-9)*
- [ ] **A6 · A load.** `src/recommend/wiring.test.ts`: an id not in the store draws the links view and asks nobody;
  a known id asks the server once and Bandcamp never (the fake scheduler sees no lease taken); a thin answer with
  no cached buyer list draws the line and Read who bought it, and only the press takes the lease; the record gets
  the answer's words. *(AC-7, AC-8)*
- [ ] **A7 · A press.** Same file: a card's More like this carries an id minted at draw with nothing written; the
  record is written on `pointerdown` and on Enter; a load with an unknown id waits for the links key and asks when
  the record lands inside two seconds, and draws the links view when it does not; the record gains its words when
  the answer lands, and a record without words is not listed; the paste field's Find similar writes it and sets
  the fragment; Reset drops the fragment and draws the links view; a tab
  with a list does not redraw when the links key changes. *(AC-9, AC-10)*
- [ ] **A8 · The links view.** `src/recommend/kit.test.tsx`: `LikeRecents` draws title, artist and `ago`, rows of 44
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

- [ ] **B1 · Fusion.** `src/recommend/model.test.ts` (or beside `cut`): two orders fused with the constant 60; an
  album one order lacks gets nothing from it; ties keep the engine's order; a set walk's places stand in for scores.
- [ ] **B2 · `cut` takes an order.** `src/worker/recommend.test.ts`: each order is applied before `variety` and the
  200 (a band with five albums at the top of taste still shows three a page); Your taste reverses, Blended does
  not; unscored last; an order change re-cuts the held answer with no `/like` ask and at most one `/taste` ask an
  answer, through `TasteRelay`'s own map; with the hold empty it asks `/like` again first; the order is read from
  the stored `ui` on the next load. *(AC-14)*
- [ ] **B3 · The rail.** `src/recommend/wiring.test.ts`: three orders on the Like this tab only; the mark stays on
  the applied order until the list is sent again; the line and the announcement; a failed taste ask leaves the
  list and says so once. Kit: `reversible: false` draws no arrow; a blocked group keeps focus. *(AC-15, AC-22)*
- [ ] **B4 · The origin.** `src/recommend/metrics.test.ts`: six codes, each matching the wire's pattern on both
  sides; `originLabel` names all six; a play from a reopened list carries the engine and order in force. *(AC-21)*
- [ ] **B5 · [H] Live pass**, S3.
