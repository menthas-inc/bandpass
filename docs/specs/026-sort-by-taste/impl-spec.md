# 026 Sort by your taste, implementation spec

One new server route, one worker relay, one score map handed to sorters that already exist. Your scenes' client code
leaves in slice A and Fans like you's in slice B, so the diff shrinks the extension more than it grows it. It waits
on 025 for one file; the route, the relay and the sorts are built and tested against a fixture of it first.
Reviewed by the project lead 2026-12-02; what that changed is at the end.

## Constitution gate (the feature spec, read against `docs/constitution/principles.md` whole, 2026-12-02)

- **DEV-1** compliant: one engine in place of two orders; four slices that ship alone; no order on For you; no
  store on the device.
- **DEV-2** compliant: 009, 013, 016 and 017 carry a status line pointing here in the slice that removes their order.
- **DEV-3** compliant: no new tool. SQLite through Node's own module, as the Like index is read.
- **QUAL-1, QUAL-3** compliant: every AC has a test named in `tasks.md`; AC-12 is a measurement with a number.
- **QUAL-4** open by design: `docs/usability/026-sort-by-taste.md`, a live pass a slice.
- **SEC-1** compliant: the answer is whole numbers checked at the boundary, never drawn; keys match one pattern.
- **SEC-2** compliant: the fan is the token's, on the server; the body names no fan.
- **DATA-1** compliant: below.
- **BP-1** compliant: every surface restores exactly (below, by surface); a failure leaves the list as it was.
- **Background work** none added. Every ask follows the person's press or a batch their own scrolling loaded, and
  goes to our server. The whole-wishlist read is a press, through the scheduler, by 013's rules.
- **BP-3** compliant as amended 2026-12-02: item keys of a list the person asked to sort; nothing that authenticates
  to Bandcamp; requests carry no cookie.
- **BP-4** compliant: the new adapter parts are named below, each with a fixture test: the wishlist's wrapper and
  its paged read, discover's row anchor and `visualOrder`.
- **BP-5** compliant: no permission added (`wxt.config.ts` already names the server, development build only).
- **BP-6** compliant: the route logs the fan, a count asked and a count scored.
- **BP-7 (SHOULD) flagged, justified:** the order does not work with the server away. The model's 2.2 million
  vectors cannot live in the browser.
- **BP-8** compliant: nothing has to outlive the worker; a restarted worker asks again.
- **BP-9** compliant: the kit's own rows; one entry in `design/decisions.md` a slice.

`GATE: PASS`. Open SHOULD flags: BP-7. The focus order on discover is not a flag but a gate on its slice (below).

## What this reads from 025

The album and fan vectors of the candidate model, L2-normalised, as a file the night writes and the take brings in
as a kind of its own (`vectors`: one more entry in `server/take.mjs`' `KINDS` and `server/serve.mjs`' `FOLDER`,
both 025's; two runs kept, so about 1.1 GB of the 50 GB volume at 32-bit floats). **The file's shape is 025's to
fix**, with one constraint from 027 named there: its model-alone engine needs the albums nearest a vector among 2.2
million. This spec's proposal, which `docs/tech/recs-serving-plan.md` now carries in place of its fixed-width file:
a SQLite file, `album(key text primary key, v blob)` and `fan(id integer primary key, v blob)` and a `meta` row
with `built_at`, each `v` 64 little-endian 32-bit floats. **025's impl-spec fixed it on 2026-12-03 with one
difference: `album(id integer primary key, v blob)`, an album's id, or minus a stand-alone track's.** The wire is
unchanged (`a123`, `t456`); `server/taste.mjs` turns a key into that number, and is still the one place that knows. `server/taste.mjs` is the one place here that knows the
shape, and it is built against a fixture.

## Surfaces and tracks

**Server.** `server/taste.mjs`, new, about sixty lines: opens the file read-only with `node:sqlite`, `trusted_schema`
off and a `cache_size`, and follows a swapped link by inode, as `like.mjs`' `Night` does; `tasteBody(body)` checks
the request whole; `ask(fanId, keys, { deadline, closed })` reads the fan's row, then one point read a key, checking
the deadline and the socket every 250, and returns `Math.round((dot + 1) * 500)` clamped to 0..1000. A blob is read
through a `DataView` (a `Uint8Array` from SQLite has no alignment a `Float32Array` view can rely on).
`server/main.mjs`: one route.

```
POST /taste   auth: fan   limit: 64 KB
body  { "keys": ["a123", "t456"] }     1 to 2,000, each /^[at]\d{1,16}$/, repeats dropped
200   { "built_at": 1796202000, "scores": [["a123", 713]] }    only keys that have a vector
400 "keys" · 401 · 404 "none" (no file taken, or no vector for this fan) · 413 · 429 · 503 (past the deadline)
```

Limits: it is a POST by a fan, so it already counts against the 60 writes a fan a minute that every sync shares
(`main.mjs`); it gets no minute cap of its own, and at 2,000 keys an ask a 20,000-item collection is ten asks. A
day's keys a fan are capped at 200,000 in memory (`shortcut:` lost on a restart, as `/like`'s `supplied`; move to
`state.db` when a second person is listed). The deadline is four seconds, a second inside the device's five, as
`/like`. The log note is `asked=N scored=M`. Nothing is stored.

**Background (the worker).** `src/worker/taste.ts`, new: `TasteRelay`, shaped as `ScenesRelay` was (a port,
`PORT_TASTE = "bandpass/taste"`, accepted only from this extension on `bandcamp.com` or a subdomain).

```
page → worker   { type: "taste", id, keys: string[] }             at most 20,000, each MARK_KEY
worker → page   { type: "taste", id, scores: [string, number][], builtAt, done: boolean }      one a run
              | { type: "taste", id, why: "not-connected" | "none" | "away" | "too-many" }
```

It answers at once with what its map holds, then asks the server for the rest in runs of 2,000, one at a time, and
posts each run's scores as they land; the last carries `done`. A different `built_at` empties the map and starts
the request again, once, so one sort never mixes two nights. The map is the worker's memory, keyed by fan, and is
nowhere else: a restarted worker asks again. `src/sync/lists.ts`: `ServerLists.taste(keys)` beside `like` (the
same token and refused standing, `credentials: "omit"`, five seconds, the answer through a zod schema: `built_at`
a whole number under 2100, at most 2,000 pairs, each a `MARK_KEY` that was asked and a whole number 0..1000;
anything else is no answer). `src/sync/client.ts`: `tasteBody(keys)`, which throws on anything that is not that. A
401 goes to the sync's `refused`, as `likeSource` does. `src/recommend/egress.test.ts`' file list gains
`src/worker/taste.ts` and `src/taste/client.ts`.

**Page side.** `src/taste/client.ts`, new: `tasteKey(item)`, the one function every surface uses for what is asked
and what is looked up (an album `a<id>`; a track of an album its album's key where the surface knows it; a
stand-alone track `t<id>`); `loadTaste(keys, onScores)` over the port, the 20 s wait counted from the last message;
`tasteOrder(cards, scores, reversed)`, the band page's `sceneOrder` keyed by `tasteKey`. `shortcut:` a track whose
album the page does not name has no score and sorts last; upgrade if the scored count on a real list shows it
matters.

**Host page, by slice.** The mark stays on the order the list is in while asking (AC-4). That needs a real applied
order beside the chosen one in each wiring: `controlsProps` today draws "purchase" for an unread collection
whatever was applied, which would move the mark from Supporters to Purchase order on a press of Your taste.

| Slice | Surface | Code | How the cards move, and back |
| --- | --- | --- | --- |
| A | Fan's collection | `src/collection/rank.ts` (`scenes` → `taste`, `ctx.taste: Map<string, number>`), `controls.ts` (`RowState.applied`), `wiring.ts`, `selection.ts` | Bandpass's own grid standing in (013), unchanged. |
| A | Band, label | `src/band/wiring.ts` (the row's third order) | `reorderGrid` and `loadPendingArt` (017), unchanged, where they are. |
| B | Feed | `src/feed/selectionStore.ts`, `src/feed/ranking.ts` (one sorter), `src/rail/controller.ts` | `src/host/reorder.ts` on Rebuild feed, unchanged. |
| C | Like this | `src/recommend/wiring.ts` (`RailSlice` gains `orders`, `order`, `onOrder`), `src/feed/wiring.ts` (passes them to the rail, which it does not today), `src/worker/recommend.ts` (`cut`) | Our own cards. The order is applied in the worker, on the whole answer, before `variety` and the cut to 200: both depend on order, so a sort on the page afterwards would keep the engine's top 200 and its band caps (027 AC-14). |
| C | Fan's wishlist | `src/collection/wiring.ts` started a second time with the wishlist's parts | Bandpass's own grid standing in, as the collection's. |
| C | Discover | `src/discover/wiring.ts`: a row above the results | `visualOrder`, below. |

**The feed.** `compute()` renders only when it returns, so the asking line needs its own flag and a render before the
ask. The ask happens on Rebuild feed alone; `compute()` on a live filter change reads the scores already held and
asks nothing. `selectionStore.ts`' one `ORDERS` list feeds both the schema and the type, and a failed parse returns
the default selection whole: the list splits in two, what is offered and what is read, so a stored `similar` (after
B4) parses and is mapped to newest first with range and filters kept. The three `Record<Order, …>` tables in
`src/rail/controller.ts` change in the same commit. `src/collection/selection.ts` gets the same mapping for `scenes`.

**What leaves.** Slice A: `src/research/scenes.ts`, `ScenesRelay`, `validScenes`, `PORT_SCENES`, `scenesSource`,
`src/band/scenes.ts`, the `scenes` order and its words, their tests. The server's `/scenes` and the night's file
stay (decision 6). Slice B, after AC-12: the `similar` order, `src/recommend/slice0.ts`, `defaultSimilar`, the
reason on the supporters note, their tests; what only they reached is listed in the task before it is deleted. The
browser's graph and collection pass are 027's to remove.

**Plays.** A play from a list in taste order carries the list's own origin with this spec's number, three digits as
its siblings: `feed@026`, `band@026`, `discover@026`, `collection@026`, `wishlist@026`, `fan@026` (the fan page's
three are `fanPageOrigin`'s). The pattern on both sides of the wire admits one number, and Like this spends it on
its engine: 027 gives each engine and order a number of its own. `originLabel` on the options page gains the words.

**Phone (slice D).** `sync/Sync.kt`: `tasteBody`, `tastePage`, `Api.taste`, as `like`'s. `feed/Ranking.kt`:
`Order.Taste`; `feed/ListRanking.kt`: `ListOrder.Taste` and `Known.taste: Map<String, Int>`, held in memory by the
model that asks. `ui/Recs.kt`: the Order head on a Like this source only. Not read against the code by the lead;
its tasks start by reading those three files.

**Popup, side panel.** Nothing.

## Host page dependencies

| Field | |
| --- | --- |
| Pages | `bandcamp.com/<fan>` (collection and wishlist tabs), `bandcamp.com/<fan>/feed`, `*.bandcamp.com` music grids, `bandcamp.com/discover`. |
| Selectors | **None new on the feed, the collection tab or a band's grid.** **Wishlist:** `wishlistWrapper(container)` in `src/host/fanpage.ts`, beside `collectionWrapper`: `#wishlist-grid`, and its own child that holds `ol.collection-grid` (found by that shape: the block's id and depth differ between `src/host/__fixtures__/wishlist.html`, where it is `#wishlist-items-container` with the list directly in it, `wishlist-not-mine.html`, `div.inner > #wishlist-items`, and `research/wishlist/capture/wishlist-dom.html`, `#wishlist-items-container > #wishlist-items`; corrected while building C3), and the pager `button.show-more` anywhere in the grid. The row and our grid mount inside `#grids`, before the wishlist's `div.grid`, never inside `#grid-tabs-sticky` (it goes `position: fixed` on scroll: 005's bug) and clear of `#wishlist-controls`. **Discover:** `ul.card-grid` and its cards through `findCardGrid` and `discoverCards`; new: `visualOrder(grid, lis)` and the row's anchor, chosen on `research/discover/capture` in its task so that it cannot be read as Bandcamp's own sort menu, and resolved again whenever `applyDiscoverLayout` re-resolves the grid. |
| Endpoints | **One, on a press:** `POST /api/fancollection/1/wishlist_items`, the collection read's shape (`research/wishlist/WISHLIST_REFERENCE.md`), added to `src/host/fan.ts` beside the collection's with a fixture; paged from the last item's own token (013's rule). |
| Page data | The wishlist's count and first items from the fan page's blob, as the collection's are read. |
| Rate | The wishlist read: 013's rule and budget unchanged (a hundred a call through the scheduler; on its own under 500 items, on a press above). No other Bandcamp call. Our own server: one ask a 2,000 keys. |
| When it breaks | A wrapper, grid or anchor not found: no row, the page is Bandcamp's, the development build names the missing shape. Caught first by `src/host/fanpage.test.ts`, `src/host/fan.test.ts` and `src/host/discover.test.ts` on the captures. |

**The wishlist is not sorted in place.** Its `ol` is `inline-block` cards at `font-size: 0` (CSS `order` does
nothing there), each card carries the paging cursor in `data-token`, and twenty of 143 loaded cannot answer the
question the order is for. So it works as the collection does: read whole, drawn in `CollectionFrame`, Bandcamp's
grid and pager hidden by one inline style and given back exactly by "Show Bandcamp's grid" (BP-1's takeover, the
same one 013 names, on the wishlist's wrapper).

**A stored Your taste on another fan's collection (the owner, 2026-12-03).** `src/collection/wiring.ts` holds
`pressedTaste`, true from the start on the person's own page and on the wishlist row, and otherwise set by this
visit's press of Your taste. Until then `settle()` treats a stored Your taste as it treats one that is not offered
(the list's own order, the choice left stored), and `askTaste()` sends nothing, whatever calls it: the read's end,
another tab's selection, the Recommendations switch.

**What the host-page review of the built wishlist and discover rows wrote down (2026-12-03), not changed.** Stop on a
read lets one more Bandcamp request out: the abort is read at the loop's top, as 013's read has always done. One
press on a 10,000-item wishlist is about a hundred calls at a hundred a call, at the scheduler's two seconds apart
(three to four minutes); if `wishlist_items` answers twenty a call (the only size observed on it,
`research/wishlist/WISHLIST_REFERENCE.md`), it is five hundred calls, about seventeen minutes. The read now bounds
itself in pages of what the first page held, so either size reads whole. **Unobserved until the live pass:**
`wishlist_items` at a count of 100 (what comes back, `last_token`'s behaviour, the synthetic first cursor accepted or
not), and `wishlist_data.hidden` as `true` (read as a wishlist that cannot be read; the captures hold `[]`).
`visualOrder` sets nothing when the results are not laid out as a grid or a flex row, and the row stays on
Bandcamp's order.

**Discover's cards are not moved.** The results are a Vue list (`research/discover/DISCOVER_REFERENCE.md`: Vue draws
`ul.card-grid`, and a filter change replaces the node). `ul.card-grid` is `display: grid`, so `visualOrder` sets an
inline `order` on each `li` and its restore removes it: no child moves, and a filter change takes our styles away
with the node it replaces (the wiring sees a new grid node and resets the row). The player's queue follows the
drawn order. **A gate on this part, not a flag:** keyboard focus follows Bandcamp's order while the eye follows
ours, which is a meaningful-sequence failure if it reads as one. The live pass tabs through a sorted grid; if the
order reads as broken, discover gets a grid of our own (013's pattern) or does not ship.

## Data and sync

- **Device:** nothing stored. The scores are in the worker's memory. The selections (`selection:collection:<fan>`,
  the feed's) gain `taste`; no migration (AC-14 is the read). A wishlist read is held for the visit.
- **Server:** nothing stored. Reads the vectors file.
- **Sent to the server:** item keys of the list being sorted, and the Bandpass token. **Never sent:** a fan id in
  the body, a title, a URL, which page the list was on, anything of the Bandcamp session (BP-3, BP-6).
- **Server unreachable:** the list keeps its order, the row says so with Try again.

## Permissions

None added. `host_permissions` and `connect-src` already name the server in the development build, and only there.

## Failure modes and edge cases

- **The fan has no vector** (listed today, or 025 not serving): 404 → "Your taste is built overnight. Nothing to
  sort by yet."; the list keeps its order.
- **The server stops mid-list:** what was scored is sorted and counted (AC-3), the row says the server did not
  answer, Try again asks for the rest.
- **Two tabs ask at once:** the relay serialises asks; the second is answered from the map.
- **The person presses another order while asking:** later messages for that `id` are dropped.
- **The night changes mid-visit:** the next ask's `built_at` empties the map; a list already drawn stays as drawn
  until the next sort.
- **Another extension's node in a grid** (`bes-`): `reorderGrid` moves only the cards handed to it; `visualOrder`
  styles only them.
- **Reversed with unscored:** unscored stay last (AC-2), by `tasteOrder`'s one comparator on every surface.
- **Scores bunch.** Normalised 64-number vectors keep a fan's cosines in a narrow band, so a list may use a few
  hundred of the 1,001 steps; ties fall back to the list's own order, the house rule.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| `/taste` | new code | No route answers "score these for me"; `/like` walks, `/scenes` is a whole file. |
| Reading vectors | platform | `node:sqlite`, as `server/like.mjs`. No vector library: a dot product of 64 numbers. |
| The minute's cap | in the codebase | The POST cap every fan route already has. |
| `TasteRelay` | in the codebase | `ScenesRelay`'s shape, which it replaces. |
| Sorters | in the codebase | `rank.ts`' and `ranking.ts`' "unknown last, ties by position"; `sceneOrder`. |
| Rows | in the codebase | `CollectionControls`, `FilterRail`'s `orders`. No kit prop added. |
| The wishlist | in the codebase | 013's reader, row, frame and card; one endpoint and one wrapper added. |
| Discover's order | platform | CSS `order`. |

**Left out:** a store for the scores on the device (they are a cache of a press; add one if the live pass shows
re-asking is felt); a percentile in place of the cosine's linear map (`shortcut:` if ties are seen to decide a
list's order, the night writes each fan's cut points and the server maps through them); a disabled chip (a press
while not connected answers with the line); keeping a wishlist between visits; scores on cards; any change to For
you.

## Open decisions this leans on

None of the open items at the bottom of `docs/tech/decisions.md`. It leans on two of 2026-12-02: the server's stores
stay SQLite and files, and BP-3 as amended.

## What the lead's review changed (2026-12-02)

Taken, each checked against the code first: answers a run, not one answer at the end (the page's 20 s wait could
not cover four runs of five seconds); 2,000 keys an ask and the shared POST cap in place of a cap of its own
(`main.mjs` counts every fan POST); `/like`'s deadline, socket check and `cache_size`; origins in the house's three
digits and the fan page's real names, with Like this's number left to 027; the file's shape handed to 025 and the
plan corrected; no store on the device; a real applied order in the collection's row; one `tasteKey`; the feed's
asking flag and the split of `ORDERS`; `RailSlice` and `src/feed/wiring.ts` named for the Like this group; the
wishlist read whole and stood in for, on the trusted fixture; discover's focus order as a gate; "nothing is sorted
when the server stops" deleted for AC-3's one rule; the claim that the number is not the model's own, dropped.

Not taken: cutting the Like this order group (the person has since made it the second of 027's two switches).
