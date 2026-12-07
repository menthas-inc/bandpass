# 033 A scene filter on every list, impl spec

Two tracks: **Web** (the extension: worker, rail, rows, band page) and **Phone** (the Android app). No server change:
`POST /scenes/album` and `GET /scenes` are 031's, unchanged (`docs/specs/031-scenes-atlas/api-note.md`).

## Host page dependencies

No new selector, no new endpoint. The filter reads our server only, through the worker; on the page it hides cards
the surfaces already hold, by paths the adapters already own, plus one new adapter function on the band page.

| Field | What |
| --- | --- |
| Pages | `bandcamp.com/feed` (rail: feed, For you, Like this); `bandcamp.com/<fan>` and `/<fan>/wishlist` (013, 026 rows); `<band>.bandcamp.com/` and `/music` (011, 026 row) |
| Selectors | None new. The feed hides through `applyHidden` (`src/host/reorder.ts`, with the synthetic resize Bandcamp's waypoints need), already fixture-tested on `research/feed`. The fan page hides Bandcamp's grid and draws our own through `hideHostCollection` (`src/host/fanpage.ts`). The band page gains **`hideGridCards(grid, lis)`** in `src/host/bandpage.ts`: sets `display: none` and `data-bandpass-hidden` on the given grid `li`s, returns a restore that puts every style back exactly; `hidden()` there ignores a card carrying our marker so `gridCards`/`bandCards` still see it (host-page review: a plain `display: none` would drop the card from the player's queue and promote a featured copy). Fixture: the band fixtures in `src/host/__fixtures__/` (cut from `research/band/capture/`), in `src/host/bandpage.test.ts`. The cards that move up load their art through `loadPendingArt` (same file). |
| Endpoints | None on Bandcamp. Our server: `POST /scenes/album` (body `{keys}`, sorted, at most 2,000) and `GET /scenes` (ETag), by the worker only, with the sync's token |
| Page data | None new: each surface's existing album-of lookup for the key rule (feed `info.albumIdOf`; For you and Like this items carry their own type) |
| Rate | Bandcamp: none added. Our server: one `/scenes/album` per list arrival per page, then one per second of growth at most (coalesced, AC-6), only for keys not held this night; one `GET /scenes` per ten minutes per worker (memory) |
| When it breaks | A missing anchor: the row is not drawn (013, 026 already). The server away: nothing is drawn or everything is kept (BP-1). `bandpage.test.ts` catches a moved grid first |

## Data and sync

- **Nothing stored.** The worker holds, in memory, the night's answers by key (`key → cut node id`, 0 for under none) for
  the connected fan, as 026's relay holds scores, and the fan's own scenes (`GET /scenes`, read through
  `ServerLists.get("scenes")`, which already keeps the body with its ETag in the `bandpass-server` IndexedDB, as For you's
  file) for ten minutes. A new night empties the map; another fan empties both. The page holds the visit's choices.
  Nothing goes to `chrome.storage`, nothing syncs. The phone holds the same in `TasteScores`'s twin and `SceneHold.mine`.
- **What the server learns:** the keys of every list the person loads while connected (BP-3 as amended 2026-12-06),
  sorted, with nothing else of the list. It stores no ask; its log line holds counts (BP-6, unchanged route).
- **Unreachable server:** every album kept; the group as it was (States).

## Permissions

None added.

## Web track

### Interfaces

- `src/sync/lists.ts`
  - `ListKind = "recs" | "scenes"`: `get("scenes")` reads `GET /scenes` with its ETag and kept copy, as `recs`.
  - `ServerLists.scenes(keys): Promise<Tasted>`: `POST /scenes/album`, `tasteBody(keys)` (same body), the same token
    and refusal rules as `taste`. The answer is checked whole (`SceneAnswerSchema`: `built_at`, `keys` at most 2,000 of
    `{ key: MARK_KEY, status: "placed"|"unplaced"|"unknown", leaf?: int > 0, cut?: int > 0 }`, every key one asked); it
    becomes `{ ok, builtAt, scores: [[key, cut ?? 0]] }` for every key answered. 404 is `none`, 401 `not-connected`,
    429 `too-many`, anything else `away`.
  - `MineSchema`: `{ v: 2, built_at, nodes: [{ id: int > 0, name: 1 to 120 characters }] }`, at most 50 nodes; another
    shape is no scenes.
  - `tasteSource(lists, refused, ask = "taste")` takes which ask it relays; `sceneSource` is it with `"scenes"` plus
    `mine(): Promise<SceneName[] | null>`.
- `src/worker/taste.ts`: `TasteRelay` gains `kind: "taste" | "scenes"` (the message type it answers; default taste) and,
  for scenes, `mine()`: each request first says `{ type: "scenes", id, mine }`, then the runs as today. The port check
  (this extension, a bandcamp.com page) and the one chain are unchanged. `PORT_SCENES = "bandpass/scenes"`.
- `entrypoints/background.ts`: a second relay on `PORT_SCENES`.
- `src/taste/client.ts`: `loadTaste`'s body becomes `ask(port, type, valueOk)`; `loadScenes(keys, onCuts, onMine, o)` is
  it on `PORT_SCENES`, a value any whole number from 0, `mine` checked again on the page (ids whole, names cut at 120).
- `src/scenes/filter.ts` (new, pure but for its timer): `sceneFilter({ load, render, debounceMs = 1_000 })`, one a list:
  - `list(keys)`: the list's current keys (after the key rule); asks what is not held, coalesced; a changed list
    (`reset()`) drops the choices and the drawn order.
  - `keeps(key): boolean`: AC-3, AC-5 (none on, or no answer for the key, or a track under none: kept).
  - `props()`: `{ rows, more, waiting, onToggle, onNone, onMore }` for the kit (null when nothing is drawn: not
    connected, no scenes, every album under none), the drawn order stable for the visit (AC-7).
  - `clause(kept, of)`: AC-9's sentence or null.
  - One night a visit: an answer of another night is ignored (AC-10).
- Kit: `FilterRail` and `CollectionControls` gain `scenes?: SceneGroupProps` (`kit/Collection/Collection.d.ts`):
  `{ rows: Array<{ id: string; label: string; count: number; on: boolean }>; more?: number; waiting?: boolean;
  onToggle(id, on, e); onNone(e); onMore(e) }`. Ids are `"s<node>"` and `"none"`. The rail draws it with its `Switch`
  rows (checkbox, ochre edge on, count right, the name cut with an ellipsis and whole in `title`), under a "Your
  scenes" head with None, last in the Filters block. The row draws it as a second `role="group"` named "Your scenes"
  on its own line with its `Filter` toggles. Each toggle's accessible name holds its count. `waiting` keeps the head
  and one line's `min-height`.

### Surfaces

- **Feed tab** (`src/rail/controller.ts`, `src/feed/ranking.ts`): `RankContext.scene?: (key) => boolean`; a card it
  refuses is hidden like any filter's, before `shown`. The controller calls `list()` with the cards' `tasteKey`s on
  every live pass that changes the key set; `props()` into the rail; the clause joins `filtersLabel`.
- **For you and Like this** (`src/recommend/wiring.ts`): the keep predicate at its filter (line ~314) adds `keeps`;
  `list()` on every list drawn; a new list or tab is `reset()`.
- **Collection and wishlist** (`src/collection/wiring.ts`, `src/collection/rank.ts`): `keeps` joins the filters in
  `rankCollection` (its context's `scene`, not a `CollFilter`, so no solo count); a scene on draws Bandpass's grid of what is read, as any filter, but is not part of `CollSelection` (nothing
  stored, no read started: `isDefaultCollSelection` is untouched). Clear filters and Show Bandcamp's grid clear the
  scenes too; "Nothing left under these filters" counts a scene on as a filter.
- **Band page** (`src/band/wiring.ts`): `hideGridCards` over the cards `keeps` refuses, after the order's move;
  `loadPendingArt` on what is shown. The cards a scene hides stay the grid's cards (`gridCards` reads through our mark);
  the play's run is `cards()` filtered by `keeps` at the one place it is built (lead review: the queue's consumer, not
  the card list).
- **Every surface** calls `list()` on each draw. The filter asks only for keys never asked: a failed ask (away, too many)
  is asked again with the next key the list gains, never on a redraw (found building W9: a redraw after an away answer
  re-asked every second).
- **The relay** paces `/scenes/album` at ten asks a minute a browser (`perMinute`), the server's sixty a fan shared
  with the phone.

## Phone track

- `sync/Sync.kt`: `Wire.sceneAlbum(text, asked): TastePage?` (the same checks as the web's, every key answered, `cut`
  or 0); `SyncApi.sceneAlbum(token, keys)` on `POST /scenes/album`, mapped to `Tasted` as `taste` is.
- `Bandpass.sceneCuts(context)`: a second `TasteScores` (`feed/Taste.kt`, unchanged) asking `sceneAlbum`. The fan's own
  scenes are `SceneHold.mine` (032), now loaded on connect as well as on Radio's open.
- `feed/SceneFilter.kt` (new, pure): `rows(mine, cuts, keys, on, drawn, expanded)`, `keeps(key, cuts, on)`,
  `clause(kept, of, on, mine)`, the same rules as the web's.
- `ui/SceneChips.kt`: `rememberScenes(holder, fan, mine, owner, keys)` asks on arrival (`LaunchedEffect(keys, fan)`)
  and holds the choices `remember(owner)`, gone with the list (AC-11); `SceneChips` (the head, None, `ListChip`s, More)
  in `ListControls`' chip slot on Owned, Wishlist, a band's screen and another fan's page; `SceneSection` (Who bought's
  head with None, `SwitchRow`s, More scenes) in `FeedSheet` and `RecSheet`.
- The rankers take the choices as a value, `SceneOn(cuts, on)`, in `Known`, `Facts` and `RecFacts`, so a screen's
  `remember` keys compare it; nothing on is an empty `SceneOn` and costs no map compare.
- `MainActivity.kt`: `scenesFor(keys, owner)`; the feed, For you, Like this, Owned, Wishlist, a band and a fan's page.
  The scene list itself (032) has none: it is a scene already.
- Not on the phone: the waiting state's held line (the group draws once the first answer is in) and the status
  clause in the chip rows (the sheets' counts say it). shortcut: add both if the device pass shows a jump or a
  question.

## Failure modes and edge cases

- **409 from the server's two-at-once cap** (the phone's radio and the browser at the same moment): read as away; the
  next growth or load asks again. shortcut: no retry on 409; add one after a second if the live pass shows empty groups.
- **A worker restart** mid-visit: the map is gone, the next ask fills it (BP-8, as 026).
- **A list of only tracks the list cannot name the album of** (some band pages): all kept, counted nowhere; the group
  shows only what was placed.
- **A night rolls over during a visit:** the relay and `TasteScores` empty their map on another night's answer, so a
  list asked across the change may hold cuts of two nights until it is asked again or the page reloads; AC-10 is held by
  that, not enforced per list (lead review, accepted).
- **A fan with more than 50 scenes in the file:** the file is refused whole (the night cuts about 20).

## Constitution check (gate, read fresh 2026-12-06)

- DEV-1 compliant: the relay, the port check, the night map, the kit's toggles and the hide paths are reused; one new
  pure module a client and one adapter function. DEV-2: tasks keep spec and code together.
- QUAL-1, QUAL-3 compliant by plan: every task names its red test. QUAL-4 (SHOULD) flagged: scenarios are written; the
  live pass needs the atlas in service (031's first night) and the person's Chrome.
- SEC-1 compliant: names are text nodes, length-capped, checked in the worker and again on the page; no `innerHTML`.
  SEC-2 compliant: the fan is the token's (031's route).
- BP-1 compliant: a failure keeps every album; hidden cards are restored exactly; the band adapter's own reading
  ignores our marker. BP-3 compliant as amended 2026-12-06: nothing that authenticates as the person leaves; the keys
  go sorted with nothing else. BP-4 compliant: the one new DOM write is in `src/host/bandpage.ts` with a fixture test.
  BP-5 compliant: no permission. BP-6 compliant: no log line carries a name; the development build's debug lines say
  counts. BP-7 compliant: the lists work whole with the server away. BP-8 compliant: memory-only by design, re-asked
  after a restart. BP-9: kit tokens only, a `design/decisions.md` entry. DATA-1 compliant: above.

GATE: PASS

## Reuse and skips

- Membership ask and night map: **in the codebase**, `TasteRelay` (`src/worker/taste.ts`) with a `kind`; the phone's
  `TasteScores` unchanged.
- Page port and checks: **in the codebase**, `loadTaste` generalised.
- The fan's scenes file: **in the codebase**, `ServerLists.get` with a second `ListKind`; the phone's `SceneHold.mine`.
- Toggles: **in the codebase**, the rail's `Switch`, the row's `Filter`, the phone's `ListChip`.
- Hiding: **in the codebase**, `applyHidden`, `hideHostCollection`, the recommend filter; **new code**, `hideGridCards`
  (the band grid had only a reorder).
- Chip logic: **new code**, one small pure module a client (`src/scenes/filter.ts`, `feed/SceneFilter.kt`).
- Skipped: a server day cap on keys (trigger: `/ops` shows one fan's `/scenes/album` keys past 100,000 a day); a
  retry on 409 (above); storing choices; discover; a scene on the card.
