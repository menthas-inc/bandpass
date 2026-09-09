# 007 The discover page, tasks

Host page track only. Each task starts with the test named and cites its criteria.

- [x] **A1** Fixtures: `src/host/__fixtures__/discover.html` (six cards, the container, the divider, the focused column, the view-more button; cut 2026-09-09) and `discover-results.json` (the six results); extend `fixtures.test.ts` (present, redacted, six cards, no stream url). (AC-11, BP-4)
- [x] **A2** `src/host/discover.ts`: `isDiscoverUrl`, `readDiscoverContext`, `queryFromUrl` (path and query grammar, unknown slugs to defaults, canonical state key), `discoverCards` (id, type from the href, art id, title, artist, item url, the parts), `withItem`, `extrasMountPoint`. Test first: `discover.test.ts` against the fixture. (AC-3, AC-4)
- [x] **A3** `fetchDiscoverPage`: the body from a query and a cursor, the zod projection (`stream_url` and urls dropped, price in major units via `minorDigits`, `purchasable` from `is_money`/free), shape failure. Test first: `discover.test.ts` with a mocked `bandcampFetch` and `discover-results.json`. (AC-4, AC-5, AC-12)
- [x] **A4** `applyDiscoverLayout` on/off with prior inline values restored, the 1250 px rule and `relayout`; `treatDiscoverCard`. Test first. (AC-1, AC-2, AC-10)
- [x] **A5** `interceptDiscoverPlay` (play button and art click, trusted, within the treated list) and `observeResults` (append, replace, debounce, disconnect). Test first. (AC-3, AC-6)
- [x] **B1** `src/wishlist/cards.ts`: `treat` and `mountPoint` hooks with defaults; `cards.test.ts` cases. (AC-3)
- [x] **B2** `src/discover/results.ts`: the index (state key, cursor paging to the card count, one in flight, no repeats, reset on a new state). Test first: `results.test.ts`. (AC-4, AC-9)
- [x] **B3** `src/discover/wiring.ts`: `startDiscover` (layout, observer and sync, join, cards, enrichment, play from track 1 with the grid run, bar without Album pill centred on the grid, cart, stop). Test first: `wiring.test.ts` with the fixture, a fake port, mocked results and release calls: hosts mount for joined cards only, the play takeover sends a `play` with `expand` and track 1, add to cart posts the results' price, stop leaves no node and no style. (AC-1 to AC-8, AC-10)
- [x] **B4** `src/content/run.ts` branch and `run.test.ts` cases (mounts on `/discover`, follows the switch, nothing on the feed). (AC-1, AC-10)
- [x] **C1** `design/decisions.md` entry (the discover treatment reuses the wishlist's; five columns; the column removed), `docs/specs/README.md`, `CLAUDE.md` status. (BP-9)
- [x] **C2** `pnpm build`: manifest unchanged, content script 220.5 KB (was 206), under the 256 KB line. (BP-5)
- [ ] **C3** Live pass: `docs/usability/007-discover.md`, the person's look; `host-page-reviewer` on the adapter and the results call. (QUAL-4)

Notes 2026-09-09: A1–B4 and C1 landed in one pass (`src/host/discover.ts`, `src/discover/{results,wiring}.ts`, hooks `treat`/`mountPoint` in `cards.ts`, the `json` body type widened in `http.ts`). The results' `price.amount` is in minor units and is divided by the currency's minor digits at the projection; `is_owned` → owned; `is_album_preorder` → preorder (released tracks stay buyable once the release call lands). The cart row shows the results' minimum until the release call lands, then the release call's. Bar without an Album pill; no toolbar; no chip; the bar's wishlist control is off on this page.
- 2026-09-09, after the first look: the palette from the card's title colour (`src/wishlist/palette.ts`, kit `palette` prop), the extras host stacked above Bandcamp's stretch link (the wheel and presses reach the list again), the queue note under the loading line (`src/wishlist/queueNote.ts`, both wirings), the row buy on track cards.
- 2026-09-09, the stalled loading line: not the payloads (all four checked live parse clean) but a tab on an older bundle draining the queue and writing entries the new projection read as misses. Stale entries now load and refresh once (`releaseCache.getRelease` marks `stale`, `enrichment.checkCache` absorbs and re-asks at priority 2); the queue note covers the remaining cases (paused, budget, position).
- 2026-09-09, the second cause of the stalled line: two tabs on the page share the queue but not the dwell/drop bookkeeping; a card whose task another tab dropped re-asks while on screen (`enrichment.queueChanged`).

