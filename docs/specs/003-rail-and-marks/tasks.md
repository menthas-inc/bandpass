# 003 The rail and the feed marks, tasks

Test first, every task (QUAL-3). Fixtures and the runtime swap come first because everything else builds on them.

## Phase A, runtime, fixtures, config

- [x] **A1** Preact: alias `react`, `react-dom`, `react-dom/client`, `react/jsx-runtime` to `preact/compat` in `kit.vite.ts`; drop React from dependencies. Test first: `tests/toolchain.test.ts` asserts `createRoot` comes from compat and the existing suite passes unchanged. (AC-16)
- [x] **A2** Supporters fixtures `supporters-initial.json`, `supporters-thumbs.json`, `player.html`. Test first: `fixtures.test.ts` asserts the redaction (no `username`, `why`, real `token`, `image_id` other than 0) and the keys the adapter reads. (AC-12, AC-18)
- [x] **A3** `src/scheduler/config.ts`: 2 s, 600, `maxQueue` 1,500, `walkCap`, `fansCap`, `collectorsIdsCap`, `collectorsPageCap`, `collectorsBudgetBytes`, `seenCap`, `renderCap` 800, `loadStallMs` 15 s. Test first: the pinned-numbers test. (AC-13)
- [x] **A4** Manifest: `unlimitedStorage` in `wxt.config.ts` and `manifest.expected.json`. Test first: `tests/manifest.test.ts` expects exactly the two permissions. (AC-18)

## Phase B, adapters

- [x] **B1** `src/host/feed.ts`: story selector by innards; `stories(list)` for both item types; `albumStories` derived. Test first against `feed.html` plus a BES-tagged Bandcamp `li` and a BES-inserted `li` without innards. (AC-8, AC-18)
- [x] **B2** `src/host/supporters.ts`: `fetchCollectors` walks `initial` then `thumbs`, stops at the page cap with `complete: false`, projects to fan ids and total, returned object has no `name`, `username`, `token`, `why`, `image_id`; the request body carries only the four fields and the token. Test first with a stubbed `bandcampFetch`. (AC-12)
- [x] **B3** `src/host/player.ts`: `observePlayback` accumulates ten seconds across `timeupdate` ticks, resets on `loadstart`/`emptied`, re-resolves the playing story each tick, re-binds when the audio element is replaced, listeners passive. Test first with `player.html` and synthetic events. (AC-15)
- [x] **B4** `src/host/reorder.ts`: `snapshot`, `applyOrder`, `restore`, `matches`; node identity preserved (same `Element` references before and after), no `innerHTML`/`cloneNode` anywhere (lint rule already bans the first; the test checks identity), one `resize` event per call, observer suppressed during moves. Test first. (AC-8)

## Phase C, stores and queue

- [x] **C1** `selectionStore`, `walkStore`, `fansStore`, `collectorsStore`, `seenStore`: read/write, windows, caps, LRU where specified, byte budget eviction with a stubbed `getBytesInUse`, corrupt records read as empty. Test first with `fakeBrowser`. (AC-6, AC-12, AC-15)
- [x] **C2** `src/scheduler/queue.ts`: `Task` union, `taskKey` with kind, cap 1,500; existing tests updated for the key. Test first. (AC-13)
- [x] **C3** Lease helpers extracted from `executor.ts` (`claimLease`, `releaseLease`) with the two-tab test moved over; executor behaviour unchanged. (AC-5)
- [x] **C4** `runCollectorsTask`: fetch, union with nothing (the union happens at read), `putCollectors`; a `collection` refresh is not triggered. Test first. (AC-12)

## Phase D, the pipeline

- [x] **D1** `src/feed/walk.ts`: walks from the stored oldest, two seconds apart under the lease, records runs against the budget, stops on covered/end/cancel/failure with the right reason, pauses while hidden, persists every page as it lands. Test first with fake timers and a stubbed `olderStories`. (AC-5, AC-6)
- [x] **D2** `src/feed/loadCards.ts`: scrolls, waits for growth, stops on covered, cap, stall, or cancel, reports progress. Test first with a fake list that grows on scroll. (AC-7)
- [x] **D3** `src/feed/ranking.ts`: the five orders, the four filters, fans off, "Everyone else", unknown lists last, `knownLists`, notes. Pure; test first with hand-built cards and walked stories. (AC-9, AC-10, AC-11)
- [x] **D4** `src/feed/rebuild.ts`: the sequence, cancellation at each step, abort when `matches` fails, scroll to the receipt at the end. Test first with stubbed steps. (AC-5, AC-7, AC-8)

## Phase E, surfaces

- [x] **E1** Kit changes in the mirror: `FilterRail` (buttons with `aria-pressed`/`aria-checked`, Enter/Space, always-visible solo, Mark all as seen row, `undo`, `scanning`, `onCancel`, ink on ochre), `FeedReceipt` (`progress`, `filtersLabel`, `note`, "Filtered"), chips `inline`. Test first: `tests/kit-a11y.test.tsx` tabs through the rail and toggles each control with the keyboard; a hostile fan name renders as text. Log in `design/decisions.md`. (AC-4, AC-11, AC-14)
- [x] **E2** `src/rail/mount.ts` + `Rail.tsx`: geometry from the badge, prepended host, max-height, live region, binds selection, dirty only on order/range, live filters apply through `applyOrder`, Reset, Mark all as seen with undo, Rebuild/Cancel. Test first against `feed.html` with `fakeBrowser`; the badge tests become rail tests; `src/badge/` removed. (AC-1, AC-2, AC-3, AC-4, AC-15)
- [x] **E3** `src/rail/receipt.ts`: one node; progress, receipt, note, Re-rank, Bandcamp order. Test first. (AC-9, AC-11)
- [x] **E4** `src/marks/artMarks.ts`: one host, two chips in a row, badge `supporters` at once, `following` from the collectors store ∪ album list ∩ followed fans; enqueues both task kinds; `trackCount.ts` tests move over and `trackCount.ts` is removed. Test first. (AC-12, AC-14)
- [x] **E5** `src/feed/wiring.ts` + `src/content/run.ts`: seen observer wired to the seen store; collectors runner in the executor; switch-off restores order, cancels Rebuild, unmounts everything. Extend `run.test.ts`. (AC-15, AC-17)
- [x] **E6** Popup pinned strings and numbers. (AC-13)

## Phase F, closing

- [x] **F1** Storage hygiene test extended: a session with a walk, a collectors task and a seen write against fixtures with distinctive names, comments and tokens leaves none of them in storage; the four new stores exist and carry a `localOnly` marker in their schema comments. (AC-18)
- [x] **F2** `pnpm build`: manifest differs by `unlimitedStorage` and `minimum_chrome_version`; content script 110 KB minified (was 180 KB on React), recorded in `decisions.md`. (AC-16, AC-18)
- [x] **F3** Reviewers on the diff (code, host page, security). Resolved: the queue now pauses for the whole Rebuild, not just the walk (Bandcamp's loader ran beside our collectors calls); the scroll trigger steps back two pixels so the loader's scroll handler fires when the page is already at the bottom; a supporters page whose rows no longer parse is a `shape` failure, not an empty list cached for thirty days; paging stops when a page adds no new ids; every ranking pass, live or from Rebuild, runs through one chain and assigns cards and ranking together; the walk stops with an error when a page fails to move the cursor back; the story observer recognises a batch of pure moves as ours instead of a timing flag; an inline display Bandcamp set is kept and restored; the rail's top is document-relative and re-measured on resize and after the first frame; subscription stories (round-clipped art) get no marks; release reads batched per scan; the fan-name store dropped (nothing read it; names come off the cards); walked `storyType` and `currency` bounded; the buyer-list byte budget measured against its own keys with a JSON estimate when the API is absent; `minimum_chrome_version` 105 for `:has()`; the hygiene test drives the real walk; preact pinned. Deferred: closed shadow roots (the usability tooling and tests read the open roots; only our own derived counts are visible to the host); a seek guard above 30 s.
- [x] **F4** Live usability per `docs/usability/003-rail-and-marks.md`: all six scenarios pass (`docs/usability/log.md`; S5 on the second try, watched without a reload). No 429 at two seconds apart over about 100 requests, recorded in `FEED_REFERENCE.md`. Six findings fixed during the run.
- [x] **F5** (2026-09-08, after shipping) The background row: `src/scheduler/job.ts` (`trackJob`, `jobRow`) and the kit's `FilterRail.background` prop; the wiring subscribes to the scheduler record and refreshes the rail. Test first: `job.test.ts`, `kit-a11y.test.tsx` "background row". (AC-13)
- [x] **F6** (2026-09-08 evening) Release date order: `ORDERS` gains `released`; `rank()` sorts by `releaseDates` with unknown after known and counts them; the controller reads the release cache for that order, asks the queue for missing dates after the apply, listens for releases landing, and offers "Re-rank (N of M dates known)". Test first: `ranking.test.ts` release-date case, `controller.test.ts` release-date case. (AC-9)
- [x] **F7** (2026-09-08 evening) Unheard only (renamed from New only) and New releases only in one switch row: `StoryCard.storyType` off the li's class (fixture `story-nr.html`, derived; see its header), `releasesOnly` in the selection (optional on read), the ranking hides non-releases and counts releases, the controller's `setReleasesOnly` and props, the kit's `Switch` row. Test first: `sidebar.test.ts` story type, `ranking.test.ts`, `kit-a11y.test.tsx` switch row, `controller.test.ts`. (AC-2, AC-10)

## Tweaks after v1.0

- 2026-09-09 · First-run cost: `collectorsPageCap` 10 → 2; no buyer-list task for owned items or their albums (`ArtMarksDeps.owned`, from the collection summary); `userIntervalMs` 1 s for priority-1 tasks, background stays at 2 s. Tests: `queue.test.ts`, `artMarks.test.ts`, `config.test.ts`, `executor.test.ts`. The 600-per-hour budget is unchanged and remains the ceiling on a cold 14-day run.
- 2026-09-09 · "Unheard only" never hides the card that is playing: the ten-second rule marks it seen, and the card used to vanish under the person mid-track. `RankContext.playingKey`, `ControllerDeps.playing`, a recompute when the player moves to another card. Test: `ranking.test.ts`.
- 2026-09-09 · The seen threshold is three seconds of playback, not ten (`SCHEDULER.seenAfterSeconds`; Bandcamp's player observer and the Bandpass player's offscreen tick both read it). Test: `config.test.ts`, `host/player.test.ts`, the offscreen test.

- **Tweak 2026-09-09: one switch block.** The three story filters moved from the "Only show" section into the top block with Unheard only and New releases only, same `Switch` row, each with the count of cards it alone would keep (`rank().counts`). Tests: `ranking.test.ts` counts, `controller.test.ts` filters with counts, `kit-a11y.test.tsx` rows and order. Live check on the feed pending the person's extension reload.

- 2026-09-14 · One card per item (AC-19): `rank()` hides the later-listed stories of an item already standing (`duplicates` in `Ranked`, `duplicatesHidden` on the receipt). The person: "someone announcing an album and someone else buying it should not be two cards. always default to the latest."
