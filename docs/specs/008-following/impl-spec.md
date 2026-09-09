# 008 New releases from the artists and labels you follow, impl spec

## Surfaces and tracks

- **Host page** (the person's own fan page, following tab, artists and labels sub-tab): a following adapter, two stores, a walk-shaped pass, a row builder, one shadow root holding the controls block and the artist rows (drawn by us end to end), the enrichment controller, the cart flow, the player client and bar reused from 005 and 007.
- **Popup**: none. **Background**: none (the worker, the player messages and the scheduler record are unchanged). **Server**: none.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | `https://bandcamp.com/<fan>/following` and `/<fan>/following/artists_and_labels`, own page only (`fan_data.is_own_page`). The grid tabs and the sub-tabs switch in page (`pushState`), so the mount follows the active classes, not the URL: the following tab (`#grid-tabs li.active[data-tab=following]`) and the sub-tab (`ol#following-tabs li.active[data-tab=following-bands]`). `isFanPageUrl` gains the `/following(/artists_and_labels)?` suffix so `run.ts` starts the fan-page branch here too; the two wirings share the container and the branch chooses by the active tab. |
| Selectors | Root and scope: `#fan-container.fan-container.mine` (the observer's scope). Tab strip: `ol#grid-tabs > li[data-tab=following]`. Sub-tabs: `div.following-tabs-wrapper > ol#following-tabs > li[data-tab]` with `.active`. Block: `div.following-bands > div#following-bands-container.grid.active > div.inner` (holds `ol` of `li.followeer.followeer-item-container.following[id^=follow-grid-item-band_]` and the "view all" `button`). Our root is inserted as the first child of `div.following-bands`, before the container. Taken over (BP-1 as amended): while results are shown, `#following-bands-container > div.inner` gets `display: none` inline (one element; its `ol`, cards, follow buttons and "view all" untouched inside it); the **Show the artists and labels grid** control removes it; switch-off removes it. Nothing is drawn into the follow cards; `button.follow-unfollow` is never touched. |
| Page data | `#pagedata`: `fan_data {fan_id, is_own_page}`, `identities.fan.id` (the store key), `following_bands_data {item_count, last_token}` (the count and the first paging cursor, a local), `item_cache.following_bands[*] {band_id, name, url_hints.subdomain, image_id, location, date_followed}` (the first 45, seeding the follows list). Everything else dropped at parse (`custom_domain`, `token`, `is_subscribed`, `art_id`, the crumbs blob except `collect_item_cb` read by `readCrumb` at press time). |
| Endpoints | `POST /api/fancollection/1/following_bands` `{fan_id, older_than_token, count: 20}` → `followeers[] {band_id, name, url_hints{subdomain}, image_id, location, date_followed}`, `more_available`, `last_token`; a person's Look up, at most `ceil(count/20)+5` calls per session. `GET /api/mobile/24/band_details?band_id=<int>` → `discography[] {item_id, item_type, title, artist_name, art_id, release_date, is_purchasable, band_id}`; a person's Look up, one per band due. `GET /api/mobile/24/tralbum_details` (002's release task, priority 1, dwell) for track lists, prices, buyability, owned and preorder. `POST /api/tralbumcollectors/2/initial` (+1 page) (003's collectors task, priority 2) for the count, on dwell and, under the Supporters order, for every release in range not owned. `POST /cart/cb` through `CartFlow`; `POST /api/fancollection/1/collect_item_cb` through `setWishlisted` with the page's crumb. |
| Rate | Pass: walk-shaped (`src/feed/walk.ts`'s loop: `nextRunAt` → visible → `claimLease` → fetch → `recordRun` → persist → sleep `minIntervalMs`), never a queue task; 2 s between requests; stops for the hour when the rolling count reaches `hourlyBudget - passReserve` (600 - 200); this tab's executor paused for the pass (003's Rebuild rule); one pass across tabs (the `followpass` record, holder + heartbeat 15 s). Worst case, cold: 52 + 1 035 = 1 087 calls, about 2 h 10 min of visible tab across three budget hours; warm (all fresh): 0 to 52. Track lists: 120 per page session at priority 1. Supporters: dwell-driven as 005; under the Supporters order, one task per release in range (a 14-day range on this account is tens to low hundreds; each task is up to 2 HTTP requests counted as one run, the known under-count noted in 003). Cart and wishlist: one post per press. Nothing on load, on a range change, or on a timer. |
| When it breaks | No `#pagedata`, no `#following-tabs`, no `#following-bands-container`: nothing mounts, one DEV line. `following_bands` shape moved: the paging fails, the list is the page's 45 with the "partial" line. `band_details` envelope moved: three consecutive failures stop the pass with the "Bandcamp changed" line. A single entry moved: skipped and counted. `release_date` unparseable: the entry skipped and counted. Fixture tests `following.test.ts` (the DOM), `following.test.ts` band-details cases (envelope, entry, date, null artist, unknown type) catch each first. |
| Fixtures | `src/host/__fixtures__/following.html` (the tab strip, the sub-tab strip, the bands container with six cards including BES's nodes, the "view all" button; cut from a clipboard hand-off capture in `research/following/capture/`), `following-pagedata.json` (derived from the blob: the two data keys and six `item_cache` entries), `following-bands.json` (one paging answer, three followeers, `more_available`, `last_token` as a placeholder), `band-details-artist.json` and `band-details-label.json` (the label one hand-edited: a `null` `artist_name`, an unparseable date, a future date, an unknown `item_type`, a duplicate `item_id` with a different `band_id`). The identifiers gate extends to `research/following/`. |

## Data and sync

`chrome.storage.local`, zod-validated on read, **local-only forever, never migrated by 006** (`docs/tech/decisions.md` entry):

- `follows:<loggedInFanId>`: `{ version: 1, writtenAt, count, bands: Array<{ id, name, sub?, imageId?, location?, followedAt }> }`; `name`/`location` bounded (`Short`, 400), `sub` matched by `^[a-z0-9-]{1,63}$` at write; replaced on a complete paging; dropped when older than `followsTtlMs` (30 d). Never `custom_domain`, `token`, `is_subscribed`.
- `band:<bandId>`: `{ v: 1, checkedAt, newestAt: number | null, count, releases: Array<{ itemId, type: "a" | "t", title, artist, artId, releasedAt, bandId, purchasable }> }` for entries with `releasedAt >= checkedAt - bandKeepWindowMs` (60 d) plus future dates; built by `projectBandDetails`, which names every field and spreads nothing; `bandCap` 3 000 entries, `bandBudgetBytes` 10 MB, LRU by `lastUsedAt` (the collectors store's pattern), the 30-day sweep with the follows.
- `followpass`: `{ holder, heartbeatAt, startedAt, fanId, checked, found, unchecked, due }`, the cross-tab guard and the progress a second tab shows; cleared at the pass's end; a heartbeat older than 45 s is a dead pass. Counts and ids only.
- Memory only: the tokens of the paging loop, the enrichment counter, the run.
- Config (`src/scheduler/config.ts`): `bandFreshActiveMs` 1 d, `bandFreshQuietMs` 7 d, `bandActiveWindowMs` 90 d, `bandKeepWindowMs` 60 d, `bandCap` 3 000, `bandBudgetBytes` 10 MB, `followsTtlMs` 30 d, `passReserve` 200, `passHeartbeatMs` 15 s.

Nothing goes to any server. The hygiene test adds a following pass over the fixtures (distinctive band names and titles) and asserts they appear only under `follows:` and `band:` keys, the key list gains `follows:1`, `band:<id>`, `followpass`, and the global bans (`token`, `https?:`, `image_id` as a raw key, `custom_domain`, `bio`, `sites`) hold.

## Permissions

None added. Both endpoints are on the apex under `https://*.bandcamp.com/*`; avatars and art load from `*.bcbits.com`, already in the CSP; the artist link is a navigation. `manifest.expected.json` is unchanged and the build gate proves it.

## Interfaces

**Adapter** (`src/host/following.ts`):
- `isFollowingPath(pathname)`; `fanpage.ts`'s `FAN_PATH` widened to `/<fan>(/wishlist|/following(/artists_and_labels)?)?`.
- `readFollowingContext(doc): { fanId, own, count, seed: Follow[], firstToken: string | null } | null`.
- `findFollowingBlock(container): { host: HTMLElement (div.following-bands), container, inner } | null`; `activeSubTab(container): string | null`; `observeFollowing(container, cb)`: one `MutationObserver` on `#fan-container`, `attributes: ["class"]` on the tab and sub-tab items plus `childList` on the block, debounced 150 ms.
- `collapseHostGrid(block, on)`: the one inline style, prior value restored.
- `fetchFollowPage(fanId, olderThan: string | null, count): Result<{ bands: Follow[], more: boolean, token: string | null }>` (`validIds(fanId)`).
- `fetchBandDetails(bandId): Result<BandDetails>` with `projectBandDetails(raw, now): Result<{ entry: BandEntry, dropped: number }>`: `discography` must be an array (else `shape`); each item needs integer `item_id` and `band_id`, `item_type` in `album|track`, a `Date.parse`-able `release_date` (UTC; `NaN` drops it), bounded strings; `artist_name` null → `band_name`; `art_id` integer or absent.
- `bandImageUrl(imageId: number): string | null` (`https://f4.bcbits.com/img/<id>_<size>.jpg` as the page builds it; integer-gated), `artUrl` from `messages.ts`, `artistUrl(sub)` from `fanpage.ts`.

**Stores** (`src/following/followsStore.ts`, `bandStore.ts`): `getFollows(fanId)`, `putFollows(fanId, list)`, `getBand(id)`, `putBand(entry)`, `getBands(ids)`, `dueBands(follows, now) → id[]` (freshness tiers, least recently checked first, never-checked first, ties by `followedAt` desc), `sweep(now)`.

**Pass** (`src/following/pass.ts`): `runPass(o: { fanId, holder, signal, isVisible, ctx, fetchFollows, fetchBand, report(progress), now? }) → { stopped: "done" | "cancelled" | "budget" | "changed" | "other-tab", checked, found, unchecked }`: claims `followpass`; phase 1 pages the follow list when no store or the count differs (page-data seed + calls; the three stops); phase 2 loops `dueBands` with the walk's pacing, `recordRun` per call, `recordFailure` on a failure (the backoff applies to the next call), three attempts per band, three consecutive envelope failures → `changed`; persists each band as it lands; yields `budget` when `runs in the hour >= hourlyBudget - passReserve`; heartbeats every call. The executor of this tab is paused by the wiring for the pass's duration (`setPaused(true)`, as Rebuild).

**Rows** (`src/following/rows.ts`): `buildRows({ follows, bands, days, now, order, unheardOnly, seen, playingKey, counts, evicted }) → { rows: ArtistRow[], hidden: number, needRecheck: number }`: filter by range (future included), dedup by `itemId` to the entry's own band when followed else first lister, count, order, Unheard only with the playing exemption; pure, tested on fixtures.

**Kit** (new, ported like 005's): `FollowingControls` (mark, range chips, Look up with its size, Unheard only switch with count, order chips, Sort now, Cancel, the state line, the progressbar, the live region), `ArtistRow` (avatar, name link, location, "N new", the card strip with the fit count and "+N more", the skip link, roving tabindex), `ReleaseCard` (art with `SupportersChip` and `NowPlayingCover` props, title, artist, relative date, `WishlistExtras` with a `stateLine` prop for owned/preorder/unpurchasable, a wishlist control). One shadow root for the whole block; cards carry `data-key` for the enrichment's IntersectionObserver (the controller gains an `observeIn(root)` option) and for the player's highlight.

**Wiring** (`src/following/wiring.ts`): `startFollowing(doc, settings, ctx, getURL, hooks)`: the observer and mount, the stores, the pass with Cancel and the cross-tab record, the rows, the enrichment (release on dwell; collectors on dwell and under Supporters), the cart flow, the player client (`cards()` = the rendered release cards in display order, frozen per run), the bar (`albumDrawer: false`, `column()` on the block), the wishlist control (`setWishlisted`, owned by the collection cache → absent), the seen store subscription, `setBackground`, `stop()`. `src/content/run.ts`: the fan-page branch dispatches to `startFollowing` when the following tab is active and to `startFanPage` otherwise (both may be alive; each mounts only for its tab).

## Failure modes and edge cases

- The pass ends in every branch with `followpass` cleared or handed over; a dead heartbeat lets another tab start.
- Range change mid-pass: re-filters what landed; the pass continues (freshness does not depend on the range).
- Order change to Supporters mid-pass: enqueues collectors tasks for what is in range so far; more as bands land.
- "+N more" expansion re-materialises nothing that is playing (the run is frozen; the highlight follows keys).
- A band followed after the store was written: the count differs, the list is re-paged on the next Look up.
- Unfollowed band: gone from the next complete paging; its `band:` entry ages out.
- Two tabs: the second shows "A lookup is running in another tab" with the record's counts.
- Hidden tab: the pass waits (`waitVisible`) and the line says so; a navigation aborts the signal.
- Off mid-pass: `stop()` aborts, restores the inline style, unmounts.

## Constitution check

| Principle | State | Evidence |
| --- | --- | --- |
| DEV-1 | compliant | reuses the walk loop, the stores' patterns, `WishlistExtras`, the cart flow, the client and the bar; three new kit pieces because none exists for a block we draw whole. |
| DEV-2 | compliant | the spec is revised in the same change as any divergence; the takeover is named. |
| QUAL-1, QUAL-3 | compliant | every AC has a named test in `tasks.md`, written and run red first. |
| QUAL-4 | compliant | `docs/usability/008-following.md`, six scenarios. |
| SEC-1 | compliant | every Bandcamp string a text node through Preact; ids integer-gated before any path; the subdomain gated before any href. |
| SEC-2 | n/a | no server. |
| DATA-1 | compliant | the shapes above. |
| BP-1 | compliant | the grid is hidden per element behind a Show control and restored on switch-off; follow buttons untouched; failures caught at the wiring's boundary; the takeover named. |
| BP-3 | compliant | nothing leaves the browser; both stores local-only forever. |
| BP-4 | compliant | one adapter, fixtures first (AC-17). |
| BP-5 | compliant | no manifest change; custom domains never fetched or linked. |
| BP-6 | compliant | failures carry kind, status, id; the pass record holds counts. |
| BP-7 | compliant | local only. |
| BP-8 | compliant | the pass's state is the stores plus a storage record; nothing lives in the worker. |
| BP-9 | compliant | tokens, the ochre tiers, the type rule; the `design/decisions.md` entry names the three new pieces. |
| Background defaults | compliant | person-pressed; 2 s; the shared lease, budget and backoff; visible tab only; the popup switch disables Look up; the Rate row states the worst case. |

GATE: PASS
