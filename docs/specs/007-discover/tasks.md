# 007 The discover page, tasks

Host page track only. Each task starts with the test named and cites its criteria.

- [ ] **A1** Fixtures: `src/host/__fixtures__/discover.html` (six cards, the container, the divider, the focused column, the view-more button; cut 2026-09-09) and `discover-results.json` (the six results); extend `fixtures.test.ts` (present, redacted, six cards, no stream url). (AC-11, BP-4)
- [ ] **A2** `src/host/discover.ts`: `isDiscoverUrl`, `readDiscoverContext`, `queryFromUrl` (path and query grammar, unknown slugs to defaults, canonical state key), `discoverCards` (id, type from the href, art id, title, artist, item url, the parts), `withItem`, `extrasMountPoint`. Test first: `discover.test.ts` against the fixture. (AC-3, AC-4)
- [ ] **A3** `fetchDiscoverPage`: the body from a query and a cursor, the zod projection (`stream_url` and urls dropped, price in major units via `minorDigits`, `purchasable` from `is_money`/free), shape failure. Test first: `discover.test.ts` with a mocked `bandcampFetch` and `discover-results.json`. (AC-4, AC-5, AC-12)
- [ ] **A4** `applyDiscoverLayout` on/off with prior inline values restored, the 1250 px rule and `relayout`; `treatDiscoverCard`. Test first. (AC-1, AC-2, AC-10)
- [ ] **A5** `interceptDiscoverPlay` (play button and art click, trusted, within the treated list) and `observeResults` (append, replace, debounce, disconnect). Test first. (AC-3, AC-6)
- [ ] **B1** `src/wishlist/cards.ts`: `treat` and `mountPoint` hooks with defaults; `cards.test.ts` cases. (AC-3)
- [ ] **B2** `src/discover/results.ts`: the index (state key, cursor paging to the card count, one in flight, no repeats, reset on a new state). Test first: `results.test.ts`. (AC-4, AC-9)
- [ ] **B3** `src/discover/wiring.ts`: `startDiscover` (layout, observer and sync, join, cards, enrichment, play from track 1 with the grid run, bar without Album pill centred on the grid, cart, stop). Test first: `wiring.test.ts` with the fixture, a fake port, mocked results and release calls: hosts mount for joined cards only, the play takeover sends a `play` with `expand` and track 1, add to cart posts the results' price, stop leaves no node and no style. (AC-1 to AC-8, AC-10)
- [ ] **B4** `src/content/run.ts` branch and `run.test.ts` cases (mounts on `/discover`, follows the switch, nothing on the feed). (AC-1, AC-10)
- [ ] **C1** `design/decisions.md` entry (the discover treatment reuses the wishlist's; five columns; the column removed), `docs/specs/README.md`, `CLAUDE.md` status. (BP-9)
- [ ] **C2** `pnpm build`: manifest unchanged, size under the line. (BP-5)
- [ ] **C3** Live pass: `docs/usability/007-discover.md`, the person's look; `host-page-reviewer` on the adapter and the results call. (QUAL-4)
