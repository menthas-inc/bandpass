# 027 Like this: a list a request, implementation spec (slices 0, A, B and C)

Slice C (the second engine) was written once 025 placed the neighbours in the night's vectors file (AC-7), read by
the lead before it was built (2026-12-03), and is below. The gate is in the feature spec: PASS for 0, A, B and C. Lines cited here were read on 2026-12-02; where a list of files comes
from the reviewers' reading and not mine, it says so and the task starts from the type checker, not from the list.

## Surfaces and tracks

### Slice 0: the browser's side leaves

**The oracle is the type checker, not a grep.** The first task deletes the four store types' writers and readers at
the type level (`GraphWrite`, `FanRow`, `FetchRow`, the item rows; `PassDeps`; the model's `similar`) and lets
`pnpm typecheck` name every caller; the lists below are where it is expected to land.

**Background.** `src/worker/recommend.ts`: `like()` loses its browser branch (`:219-224`: the snapshot, `pending`, the
offscreen `like` command), and with it `finishLike`, `snapshot()`, `graphRead`, `neighbourBands`, the graph's write
path, `cancelLike`'s walk branch and `onOffscreenReset`; `noteEngaged` on a seen play (`:104`) goes, the listen log's
write beside it (`:113`, `putListen`) stays. `catalogue()` (`:291`) loses the graph's item store as its first source
and keeps the release cache, the walk store and a buyer list's band; For you calls it, Like this's server path does
not (`cut()` builds cards from the answer, `:278-289`). `forget()` (`:326-336`) keeps its keys and loses what no
longer exists.

**The store.** `src/recommend/graphStore.ts` keeps the database, its version and the `listen` store with `putListen`,
`listens` and `bytes`; the `fans`, `fetches`, `items` and `follows` stores stay created and `onupgradeneeded` is untouched (a version bump is
a one-way door for an older unpacked build, and an empty store costs nothing) and lose every method that reads or
writes them. `bytes()` measured fans and items (`:109-112`) and would read zero: it measures the listen log, so the
popup's Forget line stays true. **The cleanup** is one method,
`clearGraph()`: the four stores' `clear()` in one transaction (the shape `forget()` has at `:157-159`, without
`listen`), called once by the worker at start behind the key `recommend:graph-cleared`, written only after the
transaction completes; then the keys only strings name, which the type checker cannot find: `recommend:pass:<fanId>`,
`recommend:driver`, the `pass` lease, and the old `recommend:like:<fanId>`. A blocked or failed run leaves the
key unset and tries again at the next start.

**Offscreen.** `entrypoints/offscreen/main.ts` starts the audio and nothing else; `src/offscreen/model.ts`,
`src/recommend/model.worker.ts`, `modelRun.ts` and `learned.ts` go. `src/recommend/model.ts` keeps `variety` (the
server path's cut uses it) and `rankStories` (Fans like you, until 026 B4) and loses `similar` and what only it
used. `OFFSCREEN_REASONS` loses `WORKERS`, the justification string in `entrypoints/background.ts` loses the model's
sentence, and the extension pages' CSP loses `worker-src` (`wxt.config.ts`).

**Host page.** `src/recommend/pass.ts` goes; `src/recommend/collect.ts` loses `startCollecting` and keeps what the
thin-seed read is built from (`buildPassDeps`' buyer-list, band and scheduler parts, renamed for what they are);
`src/content/run.ts` stops starting the pass. `src/recommend/likeRead.ts` loses its `fans` path and its graph write
(`:79`); `itemRow` has no user left and is deleted, and `LikeReadDeps`, a `Pick` over the deleted `PassDeps`, is
declared on its own; its rate-limit note keeps its `"recommend"`
word (the stored events' schema keeps the member). `src/collection/read.ts` and `wiring.ts` stop writing the fan
row (013's read itself stays). `src/recommend/wiring.ts`: `LIKE_COPY`'s browser lines, the `offer` state and "Use
this browser instead" go; every failure's button is Try again. More like this is built in three places
(`src/recommend/wiring.ts`, `src/feed/storyTracks.ts`, `src/wishlist/cards.ts`), and `connectedAs` is read in one
wiring today (`src/feed/wiring.ts`). Five wirings mount those builders and each reads it at mount and re-renders
when it lands: the feed's, the wishlist and fan page's, the collection's, the band page's and discover's. A card
draws no link while not connected (`likeHref` already draws nothing when it returns null). The walk was the only
source of a card's per-track buyers (`trackBuyers`), so 014's lead-track rule by buyers has no input left: the
field and its schemas go, and a card starts on the server's own lead track or the featured one.

**Popup and options.** The pass's progress and driver lines and their readers in `src/recommend/stores.ts` go; the
Exploration radios and `recommendExplore` go; `RateLimitEvent` moves out of `pass.ts` to where its two importers
find it. `src/options/Research.tsx`'s export shrinks to the listen log. `src/options/Metrics.tsx` folds a track
into its album from the release cache in place of the graph's items (`shortcut:` a track whose release was never
cached counts on its own; upgrade if the report's rows show it).

**023's C1** (the person cards' dead code: the fan card, `fanMore.ts`, the kit's `FanCard`, `FANS_ORIGIN`) is swept
in this slice: the type checker will reach most of it through `fetchFanPage`.

**Not caught by the type checker, each a task:** `bytes()`; `forget()`'s key filter and its `setRecommend` call; the
string keys above; the development build's CSP without `worker-src` (its offscreen page loads scripts from the
watcher: a smoke test of play after the change); an open tab's old content script still sending `graphWrite`, which
the new worker's schema drops (harmless; the live pass reloads its tabs).

**Server, phone.** Nothing.

### Slice A: a list a request, and the links

**Server.** `server/like.mjs`: the answer's head gains `seed: { title, artist }`, read from the index's own row for
the entity that was walked (`q.card` already selects both); absent for a set, whose name the device has from its
own lookup. `server/main.mjs`: `asking` is a `Set` of fans whose size stands in for walks (`:175-176`); it becomes a
`Map` of counts with a running total: 409 at a fan's fourth, 503 at `LIKE_WALKS` in flight in all, so the memory
ceiling 020 stated still holds. `shortcut:` one fan can hold three of the four walks; make it fair between fans
when a second person is listed.

**Background.** `src/worker/recommend.ts`: `keepLike`'s write (`:242`) goes. The list is posted to the asking port
alone (`onFeed` holds it; `read()`'s `port.postMessage` in a try is the house pattern), not broadcast: today every
feed tab hears `likeState` and a tab that did not ask reloads its list from storage (`src/recommend/wiring.ts:791`),
which with no store would blank it. That branch is deleted. `src/messages.ts`: a `likeList` message to the page,
`{ id, releases (200 at most), seed?, builtAt }`; `ReleaseEntry` and the record's schema move from
`src/recommend/stores.ts` into `messages.ts` (they import from it today, so the other way is a cycle).
`src/sync/lists.ts`: `LikeAnswerSchema` gains the optional `seed`, each word `Text` (300). Server asks leave the
hub's one chain for a queue of their own, one at a time: on the chain a five-second ask sits in front of a play's
listen row, which is only in memory until it is written. **The hold** is a cache and nothing more: the last three
answers, keyed by fan, seed and engine; a miss is an ask of `/like` from the record's own ids, with "Finding
similar…", whether it is a Back, a reload or an order press after the worker slept. `src/recommend/stores.ts`: `LIKE` and `readLikes` go (the old key is removed by slice 0's
cleanup); new, `recommend:likes:<fanId>`: twenty records `{ id, seeds, kind, bandId, title, artist, at }`, zod-checked
on read. A record is written twice: at the press, with ids and no words, so the address resolves; and when the
answer lands, by the page that asked, with the answer's words (an artist's or a label's name is the device's own
lookup's). A record with no words is not drawn in the links view. `id` is 16 random hex characters.

**Host page.** `src/host/likeLink.ts`: the fragment is `#bandpass-like=<id>` and nothing else; `likeHref(slug, id)`.
More like this is an anchor drawn with its address (the kit's `likeHref`), and a storage write is not done before
a click navigates: the id is minted when the card is drawn (nothing written), the record is written on
`pointerdown` and on Enter's `keydown`, and a load whose id is unknown waits once, two seconds at most, on the
links key before it falls back to the links view. A crafted id never arrives, so the guard holds. `src/recommend/wiring.ts`: on load, a fragment whose id is not in the store draws
the links view and asks nothing; a known id asks the server, and the page, which knows this ask came from a load, does not call `readThin`
(`:794`) on a thin answer with no fresh buyer list: it shows "This one is new to Bandpass." with **Read who bought
it**. The rule is an ask's, not the page's: that press asks again as a press; a press asks as today, at press priority (`likeLease`'s preempt,
`src/scheduler/lease.ts:34`), which a load never reaches. The list becomes page state: `likeRecord` is set by `likeList` alone, and every caller of `reload()` (the result
key, the startup path, the links key) leaves it as it is; a tab with a list ignores the links key, the links view
re-reads it. This file is read whole before its first test, as the phone's are. Reset drops the fragment and draws
the links view.

**The links view.** `kit/Recommend`: `LikeRecents({ items, now, onClear })`, drawn in the content column's own root
where the empty line stands: rows of title, artist and `ago()` (the kit's), `min-height: 44px`, each an
`<a target="_blank">`; a head "Recent: 12 · Clear", which becomes "Cleared · Undo" in place for the undo's window. The kit loses `LikeControlsProps.action` and `onActed`.

**Phone.** Read first, then corrected: `MainActivity.kt` (one `like` destination, replaced on each open) becomes a
route with the record's id as its argument and state a back-stack entry; `ui/Recs.kt` keys its scroll position and
its focus effect on the entry, not the heading; a Room table `like_link(id, seeds, kind, bandId, title, artist, at)`
of twenty; `ui/Screens.kt`: the row under Following, null with no link or no token. The lead's and UX's readings of
these files were partial; D0 of the tasks reads them whole.

### Slice B: the order

**Background.** `src/worker/recommend.ts`: `cut()` takes an order. List order is today's sort by the engine's score.
Your taste sorts the kept items by 026's score, unscored last. Blended is rank fusion of the two, `1 / (60 + rank)`
summed, the constant the research's check used (`ml/research/v2-models/train/surfaces.py`, `rrf`). All three run
before `variety` and the cut to 200, on the answer the worker holds; an order press re-cuts and posts the list
again, with no ask of `/like` while the hold has the answer (a miss asks, as above) and the taste scores from
026's `TasteRelay`, which exposes its ask to the hub: one map of scores in the worker, one rule for a new night.
The chosen order is remembered a device from this slice on, in the tab's stored `ui` record (`writeUi`). `src/recommend/wiring.ts`: the `RailSlice` orders
026 C1 adds gain Blended, with `reversible: false`; the mark stays on the applied order until the re-cut lands.
`src/recommend/metrics.ts`: `likeOrigin(engine, order)` gives `like@027.1` to `.6`, used where the play's origin is
composed today (`src/recommend/wiring.ts:292`, from the record's `version`, which then has no reader and goes);
`originLabel` (`src/options/Metrics.tsx:14`) gains the six.

**Kit.** `FilterRail`'s `orders[]` gains `reversible?: boolean` (default true: no arrow and no flip when false) and
the group a `blocked` state (aria-disabled, focus kept) and a line under it. Both are 026's to add if its C1 lands
first; whichever lands first adds them, once.

### Slice C: the second engine, Nearby albums

**What the file holds, as read from `ml/jobs/cg.py`.** `near()` writes rows of 101 little-endian int64: the album's
key, then up to 100 neighbours' keys, nearest first, zeros past the last, never itself, no score. `vectors()` copies
them into `vectors.db` as `near(id integer primary key, v blob)` (`v` the 800 bytes after the key); the table is
empty until the first week that makes them. A key is the catalogue's own: an album's id, or minus a track's sold on
its own (`ml/cg/data.py` `purchases`), so a row's id and any neighbour may be negative. The take checks each blob's
shape (bytes, a multiple of 8, at most 800); the reader checks it again.

**Server.** `server/taste.mjs` keeps the one opener of `vectors.db` and gains `near(keys, { deadline, closed })`: one
point read a key, `null` when the file has no `near` table or no row in it, `[]` for a key with no row; a blob of
another shape is no row, reading stops at the first zero, and an id past a safe integer ends the row.
`server/like.mjs`: `likeBody` takes `engine`, `walk` (or none) or `near`, else `400 engine`, and refuses `buyers`
with `near`. `Like.ask(ask, { deadline, closed, near })` dispatches on it. Nearby albums folds each seed as the walk
does, keys it (`a` the album's id, `t` minus the track's), reads one row a seed, fuses several by rank
(`1 / (60 + place)` summed, ties by the smaller key, the seeds left out), and names each neighbour by the index's own
card (`q.ent`, `q.card`); one it does not hold or holds with no title is left out. The answer has the walk's shape,
with `engine: "near"`, `known: 0`, `looked: 0`, `thin: false`, no `score` and no `k`; `built_at` is the vectors
file's, `version` the index's. No fan's row is read. **Work and memory:** twenty reads of 800 bytes and two primary-key
reads a named album, 4,000 at most; nothing resident beyond the two files' page caches; the loop is given back every
250. `server/main.mjs`: the `/like` route hands the reader the `Taste` it already makes; the ask goes through the
walk's counters unchanged (30 a minute a fan, three in flight a fan, four in all, the body's 64 KB, four seconds);
the note is `engine=near list=N`. No file, or no rows: `404 none`. A seed with no row: `200` with no items.

**Background.** `src/messages.ts`: `LikeEngineSchema`; the `like` message and `likeList` carry `engine`; the reason
union gains `{ form: "near" }`. `src/sync/client.ts` `likeBody(seeds, buyers, engine)` writes the word only for
`near`. `src/sync/lists.ts`: `like(..., engine)`; a 404 to a Nearby ask, or an answer with no `engine` word (an older
server that walked instead), is `near-none`; a walk's answer that says `near` is no answer. `src/worker/recommend.ts`:
the hold is keyed by engine; a Nearby answer is never thin (no buyers, no second ask); one with no items is
`near-seed`; the cut, the three orders and the 200 run as over a walk's, each place standing in for a score.

**Host page.** `src/recommend/stores.ts`: `RecsUi.likeEngine`. `src/recommend/wiring.ts`: `LikeControlsProps` gains
`engines`, `engine`, `onEngine`, `engineGroup`. A press with a list drawn asks the same record again of the other
engine in the remembered order; the column reads "Finding similar…" and both groups wait; the answer replaces the
list and is announced. Cannot answer (a code, or the tab's own 20 s clock): the kept list is drawn again, the mark
stays on its engine, the sentence is said once under the switch, and the remembered engine goes back to the one
drawn. A load in a remembered Nearby albums that cannot answer asks the walk once and says the sentence once with
that list; the choice stays remembered. With no list a press moves the choice alone. An order press on a Nearby list
keeps the engine. The origin is `likeOrigin(engine, order)`. A Nearby card's reason reads "Close to <seed> in
Bandpass's model" and its story line "Bought in the same company as <seed>." (never "sounds like": the model is
built from purchases). **Kit:** `LikeControls`' Similar by group (chips in the tab's accent, 44 px, one tab stop with
the arrows moving the focus, blocked with focus kept, one line under it); `RecCard`'s `story: "near"`.

**Words, for the owner at the live pass:** "Close to <seed> in Bandpass's model"; "Bought in the same company as
<seed>."; "Nearby albums are made with each week's model. None yet."; "This one is not in the model yet. It needs
five buyers."

## Host page dependencies

| Field | |
| --- | --- |
| Pages | `bandcamp.com/<fan>/feed` (the tab, the links); every page that draws a card with More like this. |
| Selectors | None added, none dropped. The fan's slug for the address is read as today (`src/host/likeLink.ts`, its fixture). |
| Endpoints | **Dropped with the pass:** `following_fans`, and `collection_items` through `fetchFanPage` (the same endpoint stays through 013's `fetchCollectionPage`). **Kept, a press only:** the search lookup (three at most), `band_details` for an artist or a label (one, under the daily cap), the buyer list's first page (three at most). **Kept, cards:** `tralbum_details` and the buyer lists through the queue, under the page's cap of 120 each. |
| Page data | None new. |
| Rate | **A press:** seven Bandcamp calls at worst, as 020 AC-15. **A load, a reload, a restored tab, an order press:** none for the list. Background: none (the pass is gone). |
| When it breaks | Unchanged from 019 and 020: the search adapter's own sentence; the buyer list's. |

## Data and sync

- **Device, web:** `recommend:likes:<fanId>` (twenty link records, never synced: the `recommend:` prefix is on the
  never-sync list; Forget removes every `recommend:` key). `recommend:graph-cleared`. Removed: `recommend:like:<fanId>`,
  the pass's keys, the four graph stores' rows. Kept: the `listen` store in `bandpass-graph`.
- **Device, phone:** `like_link`.
- **Server:** nothing stored (020 AC-7 stands). The answer gains the seed's title and artist.
- **Sent:** as 020: seed ids; on a press for a thin seed, public buyer ids. Slice B adds 026's keys to `/taste`.
  **Never sent:** the links, a title, an address.
- **Server unreachable:** no list, Try again (BP-7's flag, the feature spec).

## Permissions

None added. Dropped: the offscreen document's `WORKERS` reason and the CSP's `worker-src`. `unlimitedStorage` stays
(the buyer lists, the collection store and the band store are past the default 10 MB without the graph).

## Failure modes and edge cases

- **The cleanup is interrupted:** the key is unset; it runs again. Clearing an empty store is harmless.
- **A play during the cleanup:** `putListen` uses its own transaction on a store the cleanup does not name.
- **A tab from before the update** holds a fragment in the old form: it is not an id in the store; the links view.
- **Twenty-one tabs:** the oldest's record is gone; its reload draws the links view. Said in the usability pass.
- **The worker sleeps mid-ask:** the page's own timer says the server did not answer; Try again.
- **Two tabs, one seed:** one record (the seed moves to the top), one address, two pages each holding its own list.
- **Blended with no taste yet** (026's 404): the list keeps the engine's order, the line says so once.
- **A set seed (artist, label) under Blended:** the set walk has an order and no scores; ranks are all fusion needs.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| The cleanup | in the codebase | `forget()`'s transaction over named stores. |
| The links store | in the codebase | A zod-checked `recommend:` key, as every store in `stores.ts`. |
| The address guard | in the codebase | The store is the allow-list; no signature, no token. |
| The worker's hold | in the codebase | `held`'s pattern (`recommend.ts:245`): memory only. |
| Three in flight | in the codebase | `asking`, a `Set`, becomes a count. |
| Fusion | new code | Six lines; the research's own constant. |
| The links view | new kit piece | Nothing draws a list of links today. |

**What the lead's review changed (2026-12-02):** the list posted to the asking port and the foreign reload deleted;
the message and the schemas' move named; the press's write on `pointerdown` with a bounded wait on load; the hold
as a cache whose miss is an ask; the server's count of walks kept honest; server asks off the hub's chain; the
record's two writes and the set's name; `bytes()`; one taste map; five wirings; the dead `itemRow`, `trackBuyers`
and `version`. Not taken: "there is no content-script size check" (`scripts/measure-bundle.mjs` is one, at 350 KB);
a shorter id.

**Left out:** a `hashchange` listener (a row opens a new tab; add one if the live pass wants in-place); dropping the
four empty stores from the database; resolving a pasted track's album on the device (the server names what it
answered); keeping answers past the worker's sleep; any change to the cards.
