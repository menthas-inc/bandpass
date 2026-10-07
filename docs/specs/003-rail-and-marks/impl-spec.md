# 003 The rail and the feed marks, impl spec

## Surfaces and tracks

- **Host page**: the content script grows the rail, the receipt, the story badge, the Rebuild pipeline (walk, load cards, reorder), the seen observer, the supporters task, and the four new stores. The presence badge is removed; its mount geometry moves to the rail. Runtime swapped to Preact through `preact/compat`.
- **Popup**: the background line's numbers only.
- **Background**: none. Still no worker; the walk and the queue run in the visible tab under the same lease.
- **Server**: none.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | Feed only. |
| Selectors | Existing: `ol#story-list`, `.story-innards[data-itemtype][data-tralbumid][data-bandid]`, `.tralbum-art-container`, `#dash-container`. Changed: a story is `:scope > li.story` that has a `.story-innards` child (Bandcamp Enhancement Suite's inserted rows have none; a `bes-` class on Bandcamp's own `li` no longer hides it). New: `body > audio` (Bandcamp's one player element); `.story-innards.track_play_hilite.playing` (the story whose track is playing, resolved on every tick, never remembered). All in `src/host/feed.ts` and `src/host/player.ts` with fixture tests. |
| Page data | As 002. |
| Endpoints | Existing `POST /fan_dash_feed_updates` (the walk). New `POST /api/tralbumcollectors/2/initial` JSON `{tralbum_type, tralbum_id, reviews_count: 0, thumbs_count: 500}` → `{thumbs[{fan_id, …}], more_thumbs_available}`; `POST /api/tralbumcollectors/2/thumbs` JSON `{tralbum_type, tralbum_id, token, count: 500}` → `{results[], more_available}`. Projected inside `src/host/supporters.ts` to `{fanIds: number[], total: number, complete: boolean}`; the paging token is held in a local variable for the duration of one task and never stored, logged or returned. |
| Bandcamp's own loader | `fan_dash.js` binds `window.scroll`: when `scrollTop >= document.height - window.height - 1000` and the fan follows someone, `getOlderStories()` posts `older_than = <its oldest date>` unless `loadingStories` or `noOlderStories`. Its success path appends rendered `li.story` and calls `$.waypoints("refresh")`; failure or an empty `ok:false` response calls `location.reload()`. Its 60-second poll and `refreshStories()` empty and refill the list. Bandpass triggers the loader only by real `window.scrollTo`; it never calls into the page. After a reorder it dispatches a `resize` event on `window` so the waypoint offsets refresh. |
| Rate | Walk: one `fan_dash_feed_updates` call per twenty stories, two seconds apart, through the scheduler's lease and hourly budget; a 30-day range on this feed is about 40 calls; cancelled walks keep what they stored. Load cards: Bandcamp's own calls, one per trigger, triggers at least two seconds apart, bounded by the render cap. Supporters: one task per unique item behind a loaded card plus one per parent album, except items the person owns (no buyer list for them or their album; tweak 2026-09-09); one call for items with at most 500 supporters, at most `collectorsPageCap` (2, was 10) calls for larger ones; tasks for cards on screen and other person-driven asks (priority 1) run one second apart, background ones two; worst case at the render cap of 800 stories is about 900 tasks and about 1,000 calls, bounded by 600 per hour, spread over visits and never repeated inside the 30-day window. **Risk, recorded:** 600 per hour is unmeasured against Bandcamp's 429 threshold; the usability pass records the first 429 seen, if any, in `FEED_REFERENCE.md`, and the number comes down if one appears. **Risk, recorded:** Bandcamp reloads the page when its own poll fails; the walk stopping on the first 429 with a cooldown is what keeps our traffic from causing that. |
| When it breaks | Loader never fires (Bandcamp changes the scroll rule): load cards times out after 15 s without a new card, the receipt notes "Bandcamp stopped loading", reorder proceeds on what is loaded. Supporters shape change: `shape` failure, three attempts, dropped; badge shows `supporters` only. Audio element absent or renamed: no seen writes, everything else works. Refresh mid-Rebuild: the reorder's node set no longer matches the list; Rebuild aborts at the reorder step and the receipt says the order was reset. |
| Fixtures | Existing four plus `src/host/__fixtures__/supporters-initial.json` and `supporters-thumbs.json`, captured live with in-page redaction: `name`, `username`, `why`, `fav_track_title` placeholdered, `token` replaced by `"t"`, `image_id` zeroed; `fixtures.test.ts` gates all of it. `feed.html` gains nothing; the player fixture is a hand-written `player.html` with `body > audio` and one `li.story` carrying `track_play_hilite playing`. |

**Direction (2026-10-07).** `rank()` takes `reversed` in its options and negates the order's own term only; the controller holds `reversed` beside the selection (never written to `selection:<fanId>`), compares it in `dirty`, hands the rail `orderReversed` and each row's two names, and the receipt reads `ORDER_DIRECTION_LABELS`.

**Release date order (2026-09-08).** `rank()` takes `releaseDates` (card key → unix seconds) in its context and reports `knownDates`/`unknownDates`; the controller fills the map from the release cache (`release:<key>`, a track falling back to `release:a<albumId>` through `FeedInfo.albumIdOf`) only when the selected or applied order is `released`, subscribes to release landings (`onReleasesChanged`, the same debounce as buyer lists), and after applying that order enqueues `{kind: "release"}` tasks for the cards without a date through the wiring's `enqueue`. Rate: at most one release call per distinct release on the page, once, cached thirty days by 002's cache; a full render cap adds up to about 350 tasks to the queue after a Rebuild in that order, drained at the queue's pace and within its hourly budget with a spill into the next hour (the row in the rail says so).

## Data and sync

Storage keys, all `chrome.storage.local`, zod-validated on read. Every store below is **local-only: spec 005 migrates none of them**. (The code review dropped the fan-name directory the draft named: nothing read it, the rail takes names from the cards.) (BP-3 says never a bulk copy of feed or purchases; these are exactly that).

- `settings`: unchanged.
- `selection:<fanId>`: `{ order: "newest"|"following"|"bought"|"supporters"|"price", range: "24h"|"3d"|"7d"|"14d"|"30d", filters: { notOwned, purchasable, albumsOnly: boolean }, fansOff: number[], otherOff: boolean, newOnly: boolean }`. Default `{ order: "newest", range: "24h", filters all false, fansOff: [], otherOff: false, newOnly: false }` is "Bandcamp's default".
- `walk:<fanId>`: `{ writtenAt, oldest: number, end: boolean, stories: WalkedStory[] }` where `WalkedStory = { key, type, storyDate, fanId, itemType, itemId, albumId, bandId, artId, featuredTrackId, price, currency, purchasable, preorder, supporters }`. Window 30 days by `storyDate` (older entries dropped on write), cap `walkCap` 5,000 stories.
- `collectors:<key>`: `{ fanIds: number[], total, complete, writtenAt, lastUsedAt }`, `key` as `a123`/`t123`. Per item cap `collectorsIdsCap` 5,000 ids (past that `complete: false`). Store byte budget `collectorsBudgetBytes` 20 MB measured by `storage.local.getBytesInUse` on write; over budget, least recently used entries go until under, then the write; TTL 30 days, after which a task may run again.
- `seen:<fanId>`: `{ writtenAt, keys: Record<storyKey, seconds> }`, one record, cap 20,000 keys (oldest out).
- `scheduler`: `Task` becomes a discriminated union on `kind`: `"release"` as before and `"collectors"` with `{ tralbumType, tralbumId, priority, attempts }` (no band id needed). `taskKey` becomes `${kind}:${type}${id}`. `maxQueue` 1,500.
- Removed: nothing. `release:*` and `collection:*` unchanged.

Never stored: usernames, tokens, comments, image ids, item titles, item URLs, band names in the walk, the story list's HTML, any `Node`. The storage hygiene test covers every store with a session that runs a walk, a supporters task and a seen write against fixtures whose names and comments are distinctive strings.

## Permissions

`unlimitedStorage` is added. Justification (BP-5): the person asked for buyer lists kept per item for later features; a 30-day feed's items with their full lists do not fit the 10 MB default, and the alternative, an origin-shared IndexedDB in the page, would expose the data to bandcamp.com's own scripts. `unlimitedStorage` grants no access to anything and prompts nothing. `manifest.expected.json` changes in that one line; the build gate proves nothing else moved.

## Interfaces

**Runtime**: `preact` and `preact/compat` replace `react`/`react-dom` through Vite aliases (`react`, `react-dom`, `react-dom/client`, `react/jsx-runtime` → `preact/compat`) in `kit.vite.ts`; the kit's `.jsx` still receives its `React` global, now `preact/compat`. Tests run through the same alias.

**Adapters** (`src/host/`):
- `feed.ts`: story selector change; `stories(list): StoryCard[]` with `{ li, key, type, tralbumId, bandId, art }` for every story (album and track); `AlbumStory` derived from it.
- `supporters.ts`: `fetchCollectors(type, id): Promise<Result<Collectors>>` walking `initial` then `thumbs` up to the page cap, projection inside.
- `player.ts`: `observePlayback(doc, onPlayed: (storyKey, seconds) => void): () => void`. Listens to `timeupdate`, `emptied`, `loadstart` on `body > audio` (passive, never `preventDefault`); accumulates wall-clock play per story key (delta of `currentTime` while the playing story's key is unchanged, reset on source change); re-resolves the playing story from `.track_play_hilite.playing` on every tick; re-binds when Bandcamp swaps the audio element (a `MutationObserver` on `body`, `childList` only).
- `reorder.ts`: `snapshot(list): Element[]` (Bandcamp's order, live nodes), `applyOrder(list, ordered: Element[], hidden: Set<Element>)` moving with `insertBefore` only and toggling `hidden` through a `data-bandpass-hidden` attribute plus `style.display`, `restore(list, snapshot)`, `matches(list, snapshot): boolean`; every call fires `window.dispatchEvent(new Event("resize"))` once at the end; the suppression token is a module-level flag `observeStories` checks.

**Feed data layer** (`src/feed/`):
- `walkStore.ts`, `collectorsStore.ts`, `seenStore.ts`, `selectionStore.ts`: read, write, window, cap, `onChanged` where the UI needs it.
- `walk.ts`: `startWalk({fanId, untilSeconds, lease, onProgress, signal})`. Uses the executor's lease helpers (`claimLease`, `releaseLease`, extracted from `executor.ts`) and `recordRun` so the walk and the queue share interval and budget; sleeps `minIntervalMs` between calls; yields when the tab hides and resumes on visible; a `Failure` stops it and reports `{ stopped: "rate-limited"|"network"|"cancelled"|"end"|"covered" }`.
- `loadCards.ts`: `loadCards({list, doc, wantedKeys, cap, signal, onProgress})`: scroll to bottom, wait for `observeStories` to report growth or 15 s, repeat at least 2 s apart, stop on covered, cap, timeout, or when the count stops growing twice in a row.
- `ranking.ts`: pure `rank(cards, walked, selection, ctx: { owned, followedFans, collectors, seen })` → `{ ordered: Element[], hidden: Set<Element>, shown, total, knownLists, note }`. Times bought counts loaded cards per key; Fans you follow uses `collectors[key] ∪ collectors[albumKey]` intersected with `followedFans`.
- `rebuild.ts`: the pipeline: walk → load cards → snapshot (if none yet) → rank → apply → scroll to receipt; abort at any step on `signal`; aborts the reorder if `matches` fails.
- `wiring.ts`: grows to start the rail, receipt, badges, seen observer, the collectors task runner (`runCollectorsTask`), and enqueue collectors tasks for every story card on scan (priority 2) and intersection (priority 1), plus the album task for track items.

**Marks** (`src/marks/`):
- `artMarks.ts` replaces `trackCount.ts`: one host per story art (`data-bandpass="art-marks"`), a shadow root with a flex row along the top edge (`display:flex; justify-content:space-between; align-items:flex-start`), `TrackCount` left (albums with two or more tracks), `StoryBadge` right. Both chips rendered with `inline: true` (kit change, below). Same intersection-driven enqueueing, now for both task kinds.

**Rail and receipt** (`src/rail/`):
- `mount.ts`: the badge mount generalised: same geometry, `max-height: calc(100vh - top - 16px)`, host **prepended** to `body`, one live region `[aria-live="polite"]` inside the shadow root.
- `Rail.tsx`: binds `FilterRail` to `selection:<fanId>`, the loaded cards, the fans directory, the seen store and the rebuild state; only `onOrder`/`onRange` set `dirty`.
- `RailView.ts`: one view for the rail host: `FeedReceipt` (`compact`) as the rail's first row when there is something to say, `FilterRail` below. (The separate host before the story list was removed on 2026-09-08: the receipt scrolled away with the list.)

**Kit changes** (logged in `design/decisions.md`, applied to the mirror and to the Claude Design project on the next sync): `FilterRail` gains `onMarkAllSeen`, `undo?: { label, onUndo }`, `scanning?: { label, done, of }`, `onCancel`, and its controls become `<button>` with `aria-pressed` (options) or `role="checkbox"` + `aria-checked` (filters, fans, New only), Enter/Space handled by the element; the solo control is always rendered; the fan list is capped by the caller; Mark all as seen has its own row above the footer; ink text on the ochre fill. `FeedReceipt` gains `progress?: { label, done, of }`, `filtersLabel`, `note`, and reads "Filtered" when `orderLabel` is absent. `StoryBadge` and `TrackCount` gain `inline?: boolean` (static position). `IMPLEMENTATION.md`'s mount target and breakpoint corrections applied.

**Popup**: `describeBackground` strings unchanged; the pinned numbers test updates to 2 s and 600.

**Messages**: none new.

## Failure modes

- Walk hits 429: stop, `recordFailure` sets backoff for the queue too, receipt note "Bandcamp asked us to slow down; scanned N of M days", footer back to "Rebuild feed"; the next Rebuild resumes from the stored oldest.
- Tab hidden mid-walk: the walk sleeps; progress row reads "Paused until this tab is visible".
- Load cards stalls: 15 s without growth twice → proceed with what is loaded, note "Bandcamp stopped loading at N stories".
- Bandcamp refreshes the list after a reorder: `matches` fails on the next scan; receipt "Bandcamp reset the order", Rebuild offered; the snapshot is replaced by the new list.
- Extension context invalidated mid-Rebuild: the loop's `alive()` check stops it; nothing is written after; a reload shows Bandcamp's order (the page always loads that way).
- Storage over budget: collectors eviction as above; walk and fans stores drop oldest; seen drops oldest keys; a second write failure drops the value with one dev line.
- Two tabs: the walk claims the same lease as the executor, so a second tab's queue waits; two Rebuilds at once in two tabs alternate calls under the lease and both finish.

## Edge cases

- Track story whose album is unknown (`albumId` 0): only the track task.
- Bandcamp's other story types (band posts `bp`, new posts `np`, packages `p`): never hidden, never moved by us (a reorder leaves them after the reordered block), counted in shown and total so the receipt adds up.
- The range hides nothing until a Rebuild has applied it; in Bandcamp's order the range is a pending choice, not a filter.
- Same item in several stories: one task, several badges, Times bought counts the cards.
- Stories arriving from Bandcamp's own scroll after a reorder: appended at the end of the list by Bandcamp; left where they land; the receipt's total grows on the next scan.
- New only hiding every card: the receipt reads "0 of N stories · all seen", the list is empty, Bandcamp's own "loading" footer remains.
- Range shorter than the loaded page: no walk call, no load, straight to rank.
- Mark all as seen then navigate away: undo is gone, seen stays (AC-15 says until the next rail action or navigation).

## Constitution check

- DEV-1: no worker; one new permission with a written justification; the walk reuses the executor's lease rather than a second mechanism.
- DEV-2: this document is what is built.
- QUAL-1, QUAL-3: every AC has a test named first in `tasks.md`.
- QUAL-4: `docs/usability/003-rail-and-marks.md`.
- SEC-1: fan names reach the DOM through the kit's JSX only; no selector, attribute or storage key is built from a name; a hostile-name test covers the fan row; ids coerced before use in a body.
- SEC-2: not applicable.
- DATA-1: storage shapes above.
- BP-1: node moves only; observer suppressed during moves; `resize` dispatched so Bandcamp's own scroll keeps working; passive listeners on the audio; nothing of Bandcamp's is altered; a failed step leaves the page in Bandcamp's order.
- BP-3: no cookie read; the paging token never leaves one task; the four new stores are declared never-synced.
- BP-4: every selector and endpoint in `src/host/` with fixtures, including the audio element and the playing class.
- BP-5: `unlimitedStorage` only, justified; no remote code.
- BP-6: storage assertion test extended to the new stores; debug lines carry counts, kinds and error names.
- BP-7: everything local.
- BP-8: no worker; the walk's progress is in the store, so a reload resumes from the stored oldest.
- BP-9: kit components from the mirror; every kit change logged with its design-system impact.

`GATE: PASS`
