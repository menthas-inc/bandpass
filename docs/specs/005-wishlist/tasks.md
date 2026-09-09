# 005 The wishlist and collection grids, tasks

Test first, every task (QUAL-3). Fixtures first, because everything asserts against them.

## Phase A, fixtures and the adapter (Host page)

- [x] **A1** Re-cut `src/host/__fixtures__/wishlist.html` from the capture with the `fan-container mine` tag, `ol#grid-tabs`, the four grid wrappers (`active` on the wishlist's), the ten cards, the pager's button and the other extension's nodes; hand-edit three cards (a `t`, an unpurchasable, an owned) and flag them; add `wishlist-not-mine.html` (the opening tag only) and extend `wishlist-pagedata.json` with `identities.fan.id` and three collection entries. Test first: `fixtures.test.ts` asserts the `mine` class, the tab list, the wrappers, the pager, a `bes-` node, the three variants, no real token, no username. (AC-14)
- [x] **A2** `src/host/fanpage.ts`: `isFanPageUrl`, `readFanPageData` (narrow; null when not own page), `findFanContainer`, `activeGrid`, `gridCards` (keyed on `data-tralbumtype`; `StoryCard`-compatible; `supportersFromLine` parsed from the link text, null when absent), `artistUrl` (gate: `javascript:`, `data:`, `http:`, an off-Bandcamp host and a custom domain all yield null), `treatCard` (three inline styles on and off), `pressCollectors`. Test first: `fanpage.test.ts` against both fixtures. (AC-1, AC-2, AC-4, AC-13, AC-14)
- [x] **A3** `observeGrids`: one observer on `#fan-container`; a class flip on a wrapper and a card appended to the active list each fire once; disconnect works. Test first. (AC-1, item 8)

## Phase B, scheduler, worker, client, cart (Background and shared)

- [x] **B1** `queue.ts` already had `remove(state, key)`, used as the drop; `config.ts` `releaseCap: 2000`; `docs/tech/decisions.md` entry. Test first: `queue.test.ts` drop case; `releaseCache.test.ts` cap. (AC-3)
- [x] **B2** `messages.ts`: `play.expand`, `run.expand` on record and view; `worker/player.ts`: `advance` steps within the release only when `run.expand`; a stored run without the mark keeps 004's behaviour; `onStartup` writes `session`. Test first: `player.test.ts` expanded-run case (queue first, then the release's next track, then the next card, then the end), a v1 record case, a session-id case. (AC-6, AC-7)
- [x] **B3** `run.ts` `buildRun` windows around the pressed card past the cap; `client.play(card, source, { expand, startTrackId })`. Test first: `run.test.ts`, `client.test.ts`. (AC-6)
- [x] **B4** `src/player/cartFlow.ts` extracted from `feed/wiring.ts`: per-key in-flight guard, the `cart:<fan>` store with `pending`, `session`, `syncNum`, `cartLength`, the header on the post, logging policy; `cart.ts` takes `syncNum`/`cartLength`/header. Test first: `cartFlow.test.ts` (two tabs, a stale session, a failure clears pending, no title or price in storage), `cart.test.ts` header and carried sync. The feed's bar keeps working: `bar.test.ts` unchanged. (AC-10, AC-11, AC-14)
- [x] **B5** `bar.ts`: an outside press closes an open drawer. Test first: `bar.test.ts`. Popup wording. Test first: `App.test.tsx`. (AC-5)

## Phase C, kit adaptations (logged in `design/decisions.md`)

- [x] **C1** `WishlistExtras`: rows as named buttons, focus scrolls into view, labelled list; per-track buy always in the DOM when it can act, hover or focus reveal, coarse-pointer always, 150 ms dwell; cart row from first paint, disabled until priced, same element to "In cart · price" with `aria-disabled` and a "view cart" link, failure word in the price slot; owned/preorder/unpurchasable branches removed; tokens for literals (`BP.rule`; `BP.ochreDark` not needed — hover uses `BP.ochre`); ochre light with ink on filled controls; sentence case. Test first: `tests/kit-wishlist.test.tsx`. (AC-2, AC-9, AC-10, AC-11, AC-16)
- [x] **C2** `WishlistToolbar`: Play all 44 px, "Pause all", counts with mono digits only, empty state, no chips, `liveRegion` slot. Test first: `kit-wishlist.test.tsx`. (AC-12, AC-16)
- [x] **C3** `FeedMarks`: `StoryBadge` with `onClick` and `label` renders a button and is not `aria-hidden`; `NowPlayingCover` stays under the chip. Test first: `kit-a11y.test.tsx`. (AC-4, AC-8)

## Phase D, the wishlist surface (Host page)

- [x] **D1** `src/wishlist/toolbar.ts`: one host before the owner row, the grid's width, props from a provider, the live region. Test first: `toolbar.test.ts` against `wishlist.html`. (AC-12)
- [x] **D2** `src/wishlist/cards.ts`: per-card roots (extras in the details block where the tagline stands, chip and cover on the art), near-viewport mounting with a stubbed `IntersectionObserver`, unmount beyond four viewports and when the `li` is gone, `treatCard` on and off, idempotent across bursts, zero cards mounts nothing. Test first: `cards.test.ts`. (AC-2, AC-4, AC-8, AC-13, AC-15)
- [x] **D3** `src/wishlist/enrichment.ts`: dwell, drop on leave, the per-session cap and its "Tracks load when played", cache-driven props, the loading and failure lines. Test first: `enrichment.test.ts` with fake timers and `fakeBrowser`. (AC-3)
- [x] **D4** The player on the grid: `interceptGridPlay(root, onPlay)` in `fanpage.ts` (trusted clicks on the art anchor and, from the extras, row presses through the component's handler), the run built from the active grid's cards with `expand` and the start track, Play all / Pause all, "playing n of k", the cover and the marked row, "End of the loaded list", the 800 window note. Test first: `fanpage.test.ts` takeover case, `wishlist/run.test.ts`, `wiring.test.ts` with a fake port. (AC-5, AC-6, AC-7, AC-8)
- [x] **D5** The cart on the grid: `CartFlow` wired to the release row and the track buys, the states per item data (owned, preorder, unpurchasable, package), "view cart", the live-region announcements. Test first: `wiring.test.ts` cart cases. (AC-9, AC-10, AC-11, AC-12)
- [x] **D6** `src/wishlist/wiring.ts` `startFanPage` and `stop`; `content/run.ts` branch; tab switch re-points the toolbar and treats the new grid; switch-off restores everything. Test first: `content/run.test.ts` fan-page cases (mounts on own page, not on a `mine`-less page, not on the feed; off removes every `[data-bandpass]` and every inline style). (AC-1, AC-13)
  - Done 2026-09-09 in `wiring.ts` + `wiring.test.ts` (four cases with a fake port and the mocked release call) and four `content/run.test.ts` cases. Two defects found while wiring and fixed with red tests first: the release cache's read schema dropped `price`, `currency`, `purchasable` and the tracks' prices (`releaseCache.test.ts`), and the card mounts' default proximity tracker never asked for a rescan when a card came near (`cards.test.ts`). The end-of-run note and the 800-window note reuse the worker's 004 wording; reworded on the live pass if they read wrong on this page. The follow control is off in the bar here (the fan page hands over no followed-bands list).

## Phase E, closing

- [x] **E1** Storage hygiene: a session that treats cards, plays, adds a release and a track, and restarts leaves no `http`, title, price or cart line id in storage beyond the release cache's own shape. (AC-14)
- [x] **E2** `pnpm build`: manifest matches `manifest.expected.json` (no new permission); content script 200.2 KB minified (was 146 KB after 004); the line raised to 256 KB in `decisions.md`. (AC-14, AC-15)
- [ ] **E3** Reviewers on the diff (code, host page, security, UX); resolve or defer each finding here.
- [ ] **E4** Live: one add with a non-empty cart (the person's second press) closes the `sync_num` question; `/usability-test 005-wishlist`; CRITICAL and HIGH friction fixed before closing.
