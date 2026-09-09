# 005 The wishlist and collection grids, impl spec

## Surfaces and tracks

- **Host page** (the person's own fan page, wishlist and collection grids): a fan-page adapter, the toolbar, the per-card treatment, the cart flow shared with the feed, the enrichment controller, the player client and bar reused from 004.
- **Popup**: one wording change ("Open the feed or your wishlist to resume").
- **Background**: the worker's run gains an "expand releases" mark and honours it in `advance`; the worker writes a browser-session id at startup for the cart memory. No new port, no new message schema.
- **Server**: none.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | `https://bandcamp.com/<fan>` and `https://bandcamp.com/<fan>/wishlist`, the logged-in fan's own page only (`fan_data.is_own_page`). Bandcamp switches tabs in page: it moves `active` between grid wrappers and rewrites the URL with `pushState`, so the content script mounts once and follows the active grid; nothing mounts on the other tabs' grids. |
| Selectors | Own page and root: `#fan-container.fan-container.mine` (the observer's scope; never `document`). Tabs: `ol#grid-tabs.tabs > li[data-tab][data-grid-id]`, `.active` on the current one; `data-tab` values `collection`, `wishlist`, `playlists`, `followers`, `following`, `hidden` (a decoy `div.missing-purchases-wrapper.tabs` sits in the same block). Grids: `div#collection-grid.grid`, `#wishlist-grid`, `#collection-search-grid`, `#wishlist-search-grid` (`.active` on the shown one) `> .inner > div.collection-items > ol.collection-grid`. Card: `li.collection-item-container[data-tralbumtype][data-tralbumid][data-bandid]` with `data-trackid` (featured track), `data-itemid`, `data-ispurchasable`, `data-token` (paging cursor, never read); **the a/t code is `data-tralbumtype`; `data-itemtype` says `album`/`track` here.** Art: `.collection-item-art-container` (already `position: relative`) `> a.track_play_auxiliary[data-trackid]` with `span.item_link_play`. Title block: `.collection-title-details > a.item-link` (the release page; its origin is the artist link's source). Details: `.item-details-container` (no rule of its own) `> .collection-item-fav-track` (`visibility: hidden` until `.fan-container.mine li:hover`; holds `span.track_play_time[data-trackid]` that Bandcamp's player writes into), `.collection-item-actions[.wishlisted|.purchased] > ul` (`visibility: hidden` until hover; `.purchased` already visible), `.collected-by > .collected-by-header > a.item-link.also-link` (the collectors control; `.deets` loads on its click). Pager: `div.expand-container.show-button > button.show-more`. Taken over (BP-1 as amended): a trusted click on `a.track_play_auxiliary` inside a treated card, capture phase on `#fan-container`; the chip forwards a click to `a.also-link`. Styled, never removed: `.collection-item-fav-track` gets `display: none` inline; `.collection-item-actions` gets `visibility: visible` inline; `.collected-by-header` gets `display: none` inline; all three removed on switch-off. Never a class on the `li` (`active`/`playing` add a border and reflow the grid). |
| Page data | `fan_data {fan_id, is_own_page}`, `identities.fan.id` (the logged-in fan, the key for every store), `active_tab`, `item_cache.wishlist|collection[key] {item_type, tralbum_type, tralbum_id, album_id, band_id, featured_track, also_collected_count, item_art_id, is_purchasable, is_preorder, purchased, package_details, url_hints{subdomain}}`, `tracklists.wishlist|collection[key][0] {id, title, track_number, duration}` (the featured track; `file` dropped at parse). Cards past the first page have no page data: the card's own text and attributes are the source. Everything else in the blob (bio, photo, website, location, recaptcha keys, currency tables) is dropped at parse. |
| Endpoints | `GET /api/mobile/24/tralbum_details` through the existing release task (002) for the track list, prices, currency and purchasability (the release cache's projection gains `price`, `currency`, `purchasable` and per-track `price`); at play time through 004's `fetchStreams`. `POST /cart/cb` through 004's `addToCart`, now with the `x-requested-with: XMLHttpRequest` header Bandcamp's own dialog sends and the session's `sync_num` and cart length carried forward. Bandcamp's own `collection_items` / `search_items` calls run in the page's world when the person pages or searches; Bandpass never calls them. |
| Rate | Enrichment: one release task per treated card after 400 ms in view, dropped from the queue if the card leaves before it runs, priority 1, capped at 120 per page session; worst case 120 calls at the queue's 2 s pace, four minutes, within the hourly budget, whatever the grid's size (the collection tab is 1 646 cards). Play: one release call per release reached, as 004. Cart: one post per press, guarded per item key in flight and across tabs. Collectors: one `tralbumcollectors/2/initial` by Bandcamp's own code per chip press, a person's action. |
| When it breaks | `data-tralbumtype` renamed: zero cards, nothing mounts, nothing thrown; the page is Bandcamp's. `.collection-item-actions` or `.item-details-container` renamed: that card gets no treatment. `a.track_play_auxiliary` renamed: no takeover; Bandcamp's player plays the featured track; the bar never starts here. `#grid-tabs` or the grid wrappers renamed: the toolbar does not mount; cards may still be treated where found. `tralbum_details` shape change: featured track only, "Could not load the tracks", no cart row. `/cart/cb` without an `id`: "Could not add. Try again." A silent success at a different price is not detectable; the row says the price is the band's minimum and Bandcamp's cart is the truth. |
| Fixtures | `src/host/__fixtures__/wishlist.html`, re-cut from `research/wishlist/capture/wishlist-dom.html`: the `fan-container mine` opening tag, the tabs, all four grid wrappers with their `active` class and empty lists, the wishlist grid's ten cards, the pager's button, the other extension's nodes as captured; three cards hand-edited and flagged in the header (one `data-tralbumtype="t"`, one `data-ispurchasable="false"`, one `.collection-item-actions.wishlisted.purchased`), and a `mine`-less copy of the opening tag in a second small fixture for AC-1's negative case. `wishlist-pagedata.json` extended with three `item_cache.collection` and `tracklists.collection` entries and `identities.fan.id`. `cart-add.json` (004). `fixtures.test.ts` lists them all. |

## Data and sync

Storage keys, `chrome.storage.local`, zod-validated on read, never synced:

- `release:<key>` (002): the cap moves from 500 to 2 000 (`SCHEDULER.releaseCap`; `docs/tech/decisions.md` entry). Projection gains `price`, `currency`, `purchasable`, `tracks[].price`.
- `player` (004): `run` gains optional `expand: boolean` (default false; a stored run without it keeps the feed's behaviour, so no version bump). The view's `run` carries it.
- `session`: `{ id: string, startedAt }`, written by the worker on `runtime.onStartup` and when absent at worker start; the cart memory is valid only for the current id.
- `cart:<loggedInFanId>`: `{ version: 1, session: string, items: Record<key, addedAt>, pending: Record<key, startedAt>, syncNum?: number, cartLength?: number }`; `key` is `a<id>` or `t<id>`; at most 500 items, pruned oldest first; `pending` entries older than 30 s are ignored; entries from another session are dropped on read. Never a price, a title, a url or Bandcamp's cart line id.
- Enrichment counter (calls this page session) and the in-flight cart guard: memory only.

Nothing goes to any server. `identities.fan.id` is the key for every per-fan store on this page; `fan_data.fan_id` is never used as a key.

## Permissions

None added. The fan page is under `https://*.bandcamp.com/*`; the artist link is a navigation, never a fetch; `manifest.expected.json` is unchanged and the build gate proves it.

## Interfaces

**Adapter** (`src/host/fanpage.ts`, fixture `wishlist.html`):
- `isFanPageUrl(loc)`: https, `bandcamp.com`, `/<fan>` or `/<fan>/wishlist` (the feed's own url is not a fan page).
- `readFanPageData(doc): FanPageData | null` (the narrow projection above; null when `is_own_page` is false or the blob is missing).
- `findFanContainer(doc)`, `activeGrid(root): { tab, list } | null` (tab from `#grid-tabs li.active[data-tab]`, the list from the active wrapper), `observeGrids(root, cb)` (one `MutationObserver` on `#fan-container`, `childList` + `subtree` for the lists and `attributes: ["class"]` on the wrappers; debounced).
- `gridCards(list): GridCard[]` where `GridCard` is a `StoryCard` (so the player client, the run and the marks accept it unchanged: `storyType: "wl"`, `fanId: 0`, `supportedBy: null`, `collect: actions`, `collectList: null`) plus `details`, `tagline`, `actions`, `collectedBy`, `alsoLink`, `purchasableAttr`, `supportersFromLine: number | null`.
- `artistUrl(card, hints?): string | null`: the item link's origin, or `https://<subdomain>.bandcamp.com` from `url_hints.subdomain` (`^[a-z0-9-]{1,63}$`), gated by `^https://[a-z0-9-]+\.bandcamp\.com/?$`; anything else null.
- `treatCard(card, on)`: the three inline styles on, or removed; `pressCollectors(card)`: dispatches a click on `alsoLink`.

**Scheduler** (`src/scheduler/queue.ts`): `drop(state, key)` removes a queued task by key (never a running one). `src/scheduler/config.ts`: `releaseCap: 2000`.

**Worker** (`src/worker/player.ts`): `advance` steps through `current.tracks` when `record.run.expand` is true (the block removed on 2026-09-08, reinstated under the mark; the memory path plays from held streams); the `play` message carries `expand`; `onStartup` writes `session`. **Messages**: `FeedToWorker.play` gains `expand?: boolean`; `PlayerRecord.run` and `PlayerView.run` gain `expand?`.

**Client** (`src/player/client.ts`): `play(card, source, opts?: { expand?: boolean; startTrackId?: number })`; `buildRun(cards, pressed, cap, { window: true })` windows the run around the pressed card past the cap. **Bar** (`bar.ts`): a press outside the host closes an open drawer.

**Cart flow** (`src/player/cartFlow.ts`, extracted from `feed/wiring.ts` and used by both pages): `CartFlow` with `price(kind, id)`, `inCart(key)`, `add(kind, id)`, `pending(key)`, `onChange`; it reads and writes `cart:<fan>` with the pending marker, carries `syncNum`/`cartLength`, guards per key in memory, sends the header, and logs kinds and outcomes only.

**Wishlist surface** (`src/wishlist/`):
- `wiring.ts`: `startFanPage(doc, settings, data, getURL, hooks)`: mounts the toolbar, starts the grid observer, the near-viewport card treatment, the enrichment controller, the player client (`cards()` = the active grid's cards), the bar, the cart flow; `stop()` undoes all of it.
- `toolbar.ts`: one shadow host inserted before the owner row inside `.fan-container`, the grid's width, `WishlistToolbar` plus the live region; `refresh(props)`.
- `cards.ts`: per-card roots keyed by `li`: one shadow host inside `.item-details-container` where the tagline stands (`WishlistExtras`), one inside `.collection-item-art-container` (`SupportersChip` and, for the playing card, `NowPlayingCover`); mounted for cards within two viewports of the screen, unmounted beyond four; `treatCard(card, true)` on mount, `false` on unmount and switch-off; idempotent across observer bursts.
- `enrichment.ts`: `IntersectionObserver` with a 400 ms dwell per card; enqueues `{kind: "release", priority: 1}` for unknown releases up to 120 per page session; drops the task when the card leaves before the task ran; feeds the cards from the release cache on `onReleasesChanged`.
- `run.ts` (wishlist): `buildGridRun(cards, pressed, startTrackId)` → `client.play(card, cards, { expand: true, startTrackId })`; Play all presses the first card.

**Kit changes** (logged in `design/decisions.md`): `WishlistExtras` rows become buttons named "<n>. <title>, <duration>", the list gets `role="list"` semantics via a labelled region and scrolls the focused row into view; the per-track buy is always in the DOM when it can act, `aria-label "Add <title> to cart for <price>"`, revealed on hover or `:focus-within`, always visible on coarse pointers, pointer-events off for 150 ms after reveal; the cart row is present from the first paint with a disabled "Add to cart" until the price arrives, becomes "In cart · <price>" on the same element with `aria-disabled`, and gains a "view cart" link; owned/preorder/unpurchasable branches removed (the contract already says so); filled controls use ochre light with ink; literal colours replaced by tokens (`BP.rule`, `BP.ochreDark` added to `theme.js`); `WishlistToolbar`: Play all at 44 px, digits only in the mono face, no order chips, an empty state, a `liveRegion` slot; `FeedMarks`: `StoryBadge` gains `onClick` and `label` (renders as a button, not `aria-hidden`, when given); `NowPlayingCover` keeps the chip above it (`zIndex` below the chip).

**Popup**: "Open the feed or your wishlist to resume".

**Content script** (`src/content/run.ts`): a fan-page branch before the off-feed watcher, gated by `isFanPageUrl` and `readFanPageData`, mounting `startFanPage` behind the switch exactly as the feed's branch does.

## Failure modes

- The blob is missing or `is_own_page` is false: nothing mounts; the off-feed watcher runs as today.
- Zero recognisable cards: no toolbar, no treatment, nothing thrown.
- A card without a details block or actions row: skipped.
- The release task is dropped (card scrolled away) or the session cap is reached: the card shows the featured track without a loading line, or "Tracks load when played"; playing it fetches the release as 004 does.
- The release fails after retries: "Could not load the tracks", no cart row.
- The cart post fails or answers without an id: "Could not add. Try again." in the price slot; the pending marker is cleared.
- Two tabs press the same item: the second sees the pending marker and does nothing.
- A run leaves the page: any treated grid page or the feed answers `needItem`; the popup says which pages resume it.
- Bandcamp re-renders a card (tab switch back, search): the observer re-treats it; roots keyed by `li` are unmounted when their `li` is gone.
- The grid is longer than 800 cards: the run is the 800 around the pressed card; the toolbar says "playing from the loaded list".

## Edge cases

- The playing card is unmounted for distance: the cover goes with it and comes back when the card is near again; the bar is unaffected.
- A release with more than 100 tracks: the first 100 play (004's cap), the list shows them all from the cache.
- A track already in the cart when its release is added: both lines exist in Bandcamp's cart; the row says "In cart" for both; not reconciled (out of scope).
- The person removes an item from the wishlist with Bandcamp's control: Bandcamp removes the card; our roots go with it on the next observer pass.
- Search results grid: the toolbar's counts and Play all follow it; clearing the search returns to the full grid's counts.
- A tab switch while a run from the other grid plays: the run continues; the toolbar's Play all reads "Play all" for the new grid and "playing n of k" stays while the current release is from the other grid.

## Constitution check (the gate, 2026-09-09)

- DEV-1 compliant: reuses 004's player, bar, cart adapter and release cache; the one new adapter and three small modules; no new port.
- DEV-2 compliant: this document is what is built; divergences update it in the same change.
- DEV-3 compliant: same stack.
- QUAL-1, QUAL-3 compliant: every AC has a task naming its first failing test in `tasks.md`.
- QUAL-4 compliant: `docs/usability/005-wishlist.md`, six scenarios, one off, two beside Bandcamp's own controls.
- SEC-1 compliant: text nodes only; the artist url gated in the adapter; counts coerced; no `innerHTML`; host nodes styled, never re-serialised.
- SEC-2 not applicable: no server route.
- DATA-1 compliant: the `cart:<fan>` and `session` shapes and the release cap change are above.
- BP-1 compliant: the page works with Bandpass off; every mount is fenced; the takeovers are named (the art anchor, the collectors link forwarded, the tagline and collections line hidden by inline style, the actions row shown), restored exactly on switch-off; Bandcamp's own wishlist, buy now and gift controls stay hittable; trusted events only.
- Background work compliant: every fetch the person did not press goes through the scheduler with a dwell, a drop, a cap of 120 per page session and priority 1; rate and worst case stated.
- BP-3 compliant: no cookie, no crumb, no client id; stream urls as 004; nothing leaves the browser.
- BP-4 compliant: `src/host/fanpage.ts` owns every selector and the artist url; fixtures from the capture.
- BP-5 compliant: manifest unchanged; custom domains never linked or fetched.
- BP-6 compliant: logs and the cart memory carry ids, kinds, counts, times and outcomes only.
- BP-7 compliant: everything local; no server.
- BP-8 compliant: the run mark and the session id live in storage; audio in the offscreen document; observers scoped to `#fan-container`.
- BP-9 compliant with a recorded exception: tokens consumed, ochre on our controls only, sentence case, mono digits only; track rows drawn under 44 px, logged.

`GATE: PASS`
