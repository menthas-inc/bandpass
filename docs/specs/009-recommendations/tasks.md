# 009 Recommendations, tasks

Ordered. Each task names the failing test it starts with (QUAL-3), the acceptance criteria it serves and the principles it satisfies. Tracks: **Host page**, **Background**, **Offscreen**, **Popup**. Slice 0 (H1 to H7, B1 to B3, P1) is shippable on its own; the pass and the block follow.

## Setup

- [x] **S1** Config and registry. Test: `registry.test.ts` fails because `src/storage/registry.ts` does not exist and because the 003/008 prefixes (`collectors:`, `walk:`, `seen:`, `follows:`, `band:`, `player`) are unregistered. Add `SCHEDULER.recommendIntervalMs` 5 000, `passReserve` 200, `graphBudgetBytes`, `graphFanCap` 5 000, `graphFansPerItem` 15, `graphFollowedPerFan` 10, `graphCloseShared` 3, `fanFreshMs` 30 d, `fanNoDataMs` 90 d, `listenCap` 5 000, `listenMaxAgeMs` 180 d, `recommendEarlyFans` 100. AC-2, AC-4. DEV-1, DATA-1.
- [x] **S2** Settings. Test: `settings.test.ts` expects `recommendCollect` and `recommendShow` to read `false` when absent, `recommendExplore` to read `normal` when absent or malformed, and all three to round-trip; `config.test.ts` expects the Exploration table. AC-1, AC-3a.

## Host page: adapter and fixtures (BP-4)

- [x] **H1** Fixtures (the live probe is still open: the synthetic first cursor and the feed page's crumb keys). Test: `fixtures.test.ts` fails on the four missing files and on the widened identifier patterns. Cut `fan-collection-items.json`, `fan-following-fans.json`, `fan-followers.json`, `fan-follow.json` from `research/fan/` (redacted); extend `NAMES`/`IDENTIFIERS`. Then the one live probe (person present, one call each): a synthetic first cursor on `collection_items`; the feed page's crumb keys for `fan_follow_cb`; record both in `FAN_REFERENCE.md` on main. AC-16.
- [x] **H2** Collection dates. Test: `collection.test.ts` expects `purchasedAt[key]` for owned keys from the fixture and no entry for an unparseable date. AC-3, AC-9.
- [x] **H3** Fan page adapter. Tests: `fan.test.ts` parses the fixture into `FanPageItem`s with the private item dropped and counted, bounds strings, gates ids, reads `private: true` on an error envelope and on an all-private page, and `shape` on a moved envelope. AC-3, AC-4, AC-16. SEC-1.
- [x] **H4** Following fans adapter. Test: `fan.test.ts` parses slugs from `trackpipe_url`, drops names, handles an empty list and `more_available`. AC-3, AC-8.
- [x] **H5** Fan follow. Test: `fan.test.ts` posts `{fan_id, follow_id, action}` through `crumbPost`, replays one challenge, maps `read_only`, never retries. AC-11. BP-3.

## Host page: slice 0

- [x] **H6** Model, pure. Tests: `model.test.ts` on a synthetic graph: the popularity discount is monotone in β (AC-7's mean-supporters property), owned, wished and negatives are excluded, the reason counts match a hand-computed case, personalised SALSA ranks the fan with more shared items first and discounts collection size (AC-8's two-large-vs-two-small case), the held-out run is deterministic for a seed and reports `{heldOut, recovered, k}`, `rankStories` orders story cards by score with ties in Bandcamp's order. AC-7, AC-8, AC-9, AC-20.
- [x] **H7** Fans like you order. Tests: `ranking.test.ts` adds the `similar` order with the reason on the badge note and unknown lists after known ones; `controller.test.ts` lists the order and marks the rail dirty; `receiptMount.test.ts` shows the score note. AC-20. BP-1.

## Background: graph, pass and generate

- [x] **B1** Graph store. Tests: `graphStore.test.ts` (fake-indexeddb) round-trips a fan, keeps `fetches` after eviction, evicts lowest `shared` then oldest down to 80 percent, drops unreferenced items, caps and ages the listen log, and `forget()` leaves no store. AC-4, AC-5. BP-8.
- [x] **B2** Messages and relay. Tests: `messages.test.ts` validates the new schemas and rejects an oversize snapshot; `worker/player.test.ts` admits `graphWrite`/`graphRead`/`generate` only from own-id ports and answers `graphRead` with a snapshot from the store and the `collectors:` records. AC-19.
- [x] **B3** Listen log hook. Test: `worker/player.test.ts` writes a `listen` row on `playedSeen` and on skip/ended, and the look-forward marks `followed` from the collection cache after seven days. AC-4.
- [x] **B4** Pass, phases and pacing. Tests: `pass.test.ts` with fake adapters and clock: `summary` reads dates and the person's following fans; `buyers` asks the collectors task for owned keys most recent first, one page, skipping fresh records; `fans` ranks the frontier by shared, takes at most the level's per-item limit, stops at its cap and replaces only a lower `shared`; a lowered level evicts to its cap at the next tick; `followed` fires only for `shared ≥ close`, count 10, never at Light, never re-expands; `refresh` picks the oldest past 30 days; five seconds between calls; `budget` at 400; `rate-limited` writes `ratelimit` and stops; `changed` after three shape failures; `nodata` for a private fan lasts 90 days; engaged items fold in; `other-tab` when the `pass` record is held; a `following` kind pre-empts. AC-2, AC-3, AC-13. Background defaults.
- [x] **B5** Generate command. Tests: `worker/player.test.ts` sends `model: generate` to the offscreen port with the snapshot and negatives, holds the offscreen document open for the run, writes `recommend:result:<fanId>` on `modelResult`, keeps the old result on `failed`, broadcasts `generateState`, and `cancelGenerate` works. AC-6, AC-10. BP-8.

## Offscreen: the model worker

- [x] **O1** Worker relay. Tests: `offscreen/model.test.ts` spawns the worker on `generate`, validates `modelProgress`/`modelResult` before relaying, cancels on `cancel`, and reports a thrown error as `failed`. AC-19.
- [x] **O2** Reason. Test: `background.test.ts` (or the manifest gate) shows `createDocument` called with `["AUDIO_PLAYBACK", "WORKERS"]` and `manifest.expected.json` unchanged. Permissions section. BP-5.

## Host page: rail row, panel, block

- [x] **H8** Kit pieces. Tests: `RecommendBlock.test.tsx`, `RecCard.test.tsx`, `FanRow.test.tsx`, `RecommendPanel.test.tsx`: no class names, no stylesheet, tokens only, no ochre text under 19 px, 44 px hit boxes with `min-height`, the collapsed block is header plus one strip of six, Show all expands, the skip link is first, the panel traps focus and closes on Escape returning focus, reduced motion disables the entrance. AC-15. BP-9.
- [x] **H9** Rail row and panel wiring. Tests: `rail/controller.test.ts` renders the Recommendations row from settings and `generateState`; `recommend/wiring.test.ts` opens the panel, sends `generate` with the settings, shows "Generating", and hides everything when `recommendShow` is off. AC-1, AC-6, AC-14.
- [x] **H10** Block mount and draw. Tests: `block.test.ts` mounts once, names the Exploration level in the header, before `ol#story-list` in a closed root with only the host attribute, draws cards from `items` without a call, shows "early" under 100 fans, "Tracks could not load" when a release fails, re-validates the result on read, unmounts on switch-off leaving the list untouched, catches a throw at the boundary, tolerates BES's nodes. AC-6, AC-10, AC-14, AC-17, AC-18. BP-1, SEC-1.
- [x] **H11** Card actions. Tests: `wiring.test.ts` plays through the player client with the block as the run, asks the enrichment for track lists on dwell with the 50 cap, posts wishlist and cart through the existing flows, Follow through `setFanFollowed` with the two failure copies and the "Following" end state, "Not for me" with focus, announcement, storage and undo. AC-11, AC-12.
- [x] **H12** Live regions and keyboard. Test: `wiring.test.ts` routes every message through the rail's `announce`; tab order skip → header → cards → rows; roving tabindex in a track list. Item 12.

## Options page

- [x] **X1** Exploration. Test: `options/App.test.tsx` renders the Recommendations section with the stepped control at Normal, each level's cost line, writes the setting on press, and reads a stored level back. AC-3a.

## Popup

- [x] **P1** Switches. Test: `popup/App.test.tsx` renders both switches off by default and writes settings. AC-1.
- [x] **P2** Forget and the event line. Tests: `App.test.tsx` shows the inline confirm with the size, sends `forget`, shows the freed size; shows the last `ratelimit` event with Dismiss. AC-5, AC-13. `graphStore.test.ts` asserts nothing of the feature's namespaces remains after `forget`.

## Hygiene and gates

- [x] **G1** Never-sync registry test (S1) green with every prefix and the `bandpass-graph` database listed. AC-4.
- [x] **G2** BP-6 grep. Test: `egress.test.ts` scans `src/recommend/**` for console lines carrying `key`, `title`, `artist`, `slug`, `fanId` interpolations. AC-18.
- [x] **G3** Bundle gate. Measured 283 KB with the block, the panel, the model and the pass in the one script; the line moved to 300 KB for 009 (decision on main, 2026-09-10) and the per-page split stays the next saving, as an open task below.

## Reworked 2026-09-10 evening (the person's calls after the first live pass)

- [x] **R1** One switch (`recommend`), the popup's single row, the pass driver's gate, the popup's storage line with the pass's progress from the `pass` record.
- [x] **R2** Settings: Seed All / 30d / 90d bounding Recent; no count; the model ranks 200 releases and 100 fans and carries each fan's page items.
- [x] **R3** Kit: the accent mechanism (`RECS`, `accent()`, `setAccent`), the rail's tabs and `recs` body with Build feed in the footer, `RecCard` with the accent edge, `FanCard`, `RecommendFeed` with the paging sentinel; `RecommendBlock`, `RecommendPanel`, `FanRow` and the rail's row retired.
- [x] **R4** Wiring: the tab persisted per fan, Bandcamp's list hidden and restored, twenty a page, releases and people interleaved, the three filters, the person card's run, the rail slice composed by tab in the feed wiring, the receipt in the Feed tab only.
- [x] **R6** Cards in Bandcamp's story shape (the sidebar mark, the 595 px white card, the 300 px art, the host's type), nothing above the list; what the feed was built from and the score in the rail's controls; the tab builds on its own when the feed is absent or older than half an hour; the pass's phase and count in the rail's status and the popup's line (the person, after the second live look: "more recs, in Bandcamp's native cards, and remove that top box").
- [x] **R7** The card as Bandcamp draws it (2026-09-10, later; the person's third look): `RecCard` and `FanCard` in the host's story frame measurement for measurement (`HOST` gains the story's inner measurements and type, mirrored as `--host-*`), the play control at the host's spot, buy now through our cart callback with the price, the track list under the art, the footer's line where the tags sit; the moss edges the only tell. `kit/Recommend/card.html` shows it beside the snapshot's own markup. Tests: `kit.test.tsx`.
- [x] **R8** The play control follows the player (fix 2026-09-10): the recommend wiring subscribes to the view (`onPlayingChange`) and re-renders; a press reads Pause at once until the view confirms, three seconds pass or Pause is pressed; Pause on the playing card pauses (`pause`), Play on a paused one resumes. `playingKey` now names the card only while it plays. Tests: `wiring.test.ts`.
- [x] **R9** Build feed always live (the person, 2026-09-10 night): no gate on changed settings; a press rebuilds on today's graph and resets the feed to the first twenty. The rail's status polls the shared pass record every three seconds while the tab is open, so the counts move in every tab. The refresh glyph added for a separate rebuild control is taken back out. Tests: `wiring.test.ts`.
- [x] **R10** The card's row, supporters and footer as the host's (the person's fourth look, 2026-09-10 night): the actions row in the host's 14 px 700 with the heart and the dot, our note and the first six supporter thumbs under "supported by" (the adapter hands the first six thumbs back for the page session; `src/feed/supportersPreview.ts` holds them in memory; a shown card asks the queue for its buyer list at person priority, same cap as releases), the tags in the footer from the release call (`Release.tags`, `tagUrl`), the 20 px gap under the heading, and the hourly budget at 1000 so the cards' own calls are not starved by a spent hour. Tests: `supporters.test.ts`, `release.test.ts`, `fan.test.ts`, `supportersPreview.test.ts`, `kit.test.tsx`, `wiring.test.ts`, `config.test.ts`.
- [x] **R11** The fifth look (2026-09-10 night): the sidebar shows the band's own photo from the release call (`Release.bandImageId`, `avatarUrl`), never the mark, with the host's Follow / Following link under it through the page's own follow state; a person card's sidebar is a blank box. A receipt line above "Fan Activity" through the Feed tab's own receipt mount, in its toast frame with the moss edge (the rail slice carries `receipt`): "Everything on this page was generated by a model trained only on your activity". The queue's own line in the rail's status (waiting, paused, done for this hour) and each task's outcome in the dev console, since the tracks and thumbs were not arriving and the queue could not be seen; a shape answer or a 4xx no longer pauses the whole queue (only a 429, a 5xx or the network does, as decisions.md names). Tests: `queue.test.ts`, `job.test.ts`, `release.test.ts`, `fan.test.ts`, `kit.test.tsx`, `wiring.test.ts`.
- [x] **R12** (2026-09-10, later) The receipt's whole frame in the accent (ground, hairline, mark), not only its edge; the queue line names the last task's outcome ("· last release:a1 failed: shape 200"), kept in the scheduler record by the executor, and reads even when idle; the graph's counts are read when the page opens in the tab. Tests: `executor.test.ts`, `job.test.ts`, `kit.test.tsx`, `wiring.test.ts`.
- [x] **R13** The cause of the empty cards (2026-09-10 night, found with the queue line: idle, one task ok): the scheduler's `updateState` was read-transform-write with no serialisation, so the tab's burst of forty asks each read the same record and the last write won; one task per burst survived. Now the updates queue one after another within a context (`src/scheduler/store.ts`). Test: `store.test.ts`.
- [x] **R14** (2026-09-10 night) A recommendation's run keeps every shown release, loaded or not: `buildRun`'s `anyTrack` leaves a card whose track is unknown in the run with 0, and the player starts it at its first streamable track when it gets there, so play moves down the feed rec to rec. The track list is as tall as its tracks under the 130 px cap. A wishlist press on a card reaches the bar's heart when that release plays, and the bar's own press reaches the card (`noteWishlisted` both ways). Tests: `run.test.ts`, `client.test.ts`, `kit.test.tsx`, `wiring.test.ts`.
- [x] **R15** (2026-09-10 night) A track recommendation draws no track list; its row carries our "Add track $2" beside Bandcamp's buy now, which is now Bandcamp's own link to the item (the release call's page url is the one url the projection keeps, https only) and takes over nothing; an album's track list adds a track through its own control (`onBuyTrack`, `trackStates`). Tests: `release.test.ts`, `kit.test.tsx`, `wiring.test.ts`.
- [x] **R16** (2026-09-10 night) The card's artist line links to the band's page, the item page's origin (`bandUrl`); the title already links to the item. Tests: `release.test.ts`, `kit.test.tsx`, `wiring.test.ts`.
- [x] **R17** (2026-09-10 night) The item title at the host's story size: `.collection-item-title` is 1.1667em bold on the 12 px base, so `HOST.item` and `--host-item` are 700 14px/16px (the 12 px came from the sidebar's h3). The artist line links to the band's page.
- [x] **R18** (2026-09-10 night) Next in the bar moves down the recommendations: every card the run is built from has its own element identity (one shared placeholder put the run's cursor on the last card). Test: `wiring.test.ts`.
- [x] **R20** The per-page split (2026-09-10 night, the feed's script at 300.3 KB against the 300 KB line): one content script per page, each bundling its page module alone (`src/content/{feedPage,fanPage,discoverPage}.ts`, `entrypoints/{feed,fan,discover,host}.content.ts`), the dispatcher in `run.ts` keeping the handover, the popup's channel, the pass driver and the watcher; `manifest.expected.json` names the four with their match and exclude patterns. Feed 261 KB, fan pages 172 KB, discover 169 KB, artists' pages 60 KB. Test: `pages.test.ts`, `run.test.ts`.
- [x] **R19** Review round (2026-09-10 night, four reviewers on the branch), first batch: the pass's photo ids for the person cards; every card's own identity in a run and the fan's run kept whole; the stored feed asks Bandcamp for nothing under the Feed tab or with the switch off; a 401/403 pauses the queue like a 429; a run does not wipe the backoff attempt; three refused fan pages (or error envelopes) stop the pass as changed with no no-data records; a lost pass record stops the walk; a last page without `more_available` is a last page; the pass runs only on the pages Bandpass draws on. Tests in `pass.test.ts`, `queue.test.ts`, `executor.test.ts`, `wiring.test.ts`, `fan.test.ts`, `worker/recommend.test.ts`.
- [x] **R5** Live pass 2 (the person, 2026-09-10 evening and night; `docs/usability/log.md` run 2): the tabs and the recolour on the real rail, the feed replacing Bandcamp's list and back, paging, a person card's play, the popup's single row and progress line.

## Open after the build

- [ ] **G4** The per-page split of the content script (`import()` of the feed bundle from the entry, `web_accessible_resources` for the chunk), which brings the line back under 256 KB.
- [ ] **H1b** The live probe: the synthetic first cursor on `collection_items`, the feed page's crumb keys for `fan_follow_cb`; recorded in `research/fan/FAN_REFERENCE.md` on main.

## Usability

- [~] **U1** `docs/usability/009-recommendations.md`, five scenarios, run with `/usability-test` before close. QUAL-4. Run 1 on 2026-09-10: S1, S2 pass with two frictions fixed in the run; S4 partial; S3 waits for fan pages; S5 is the person's (the popup).

## On main (shared state, separate commits)

- **M1** `docs/tech/decisions.md`: the local-only stores, the never-sync registry, IndexedDB as the graph store, the model worker in the offscreen document, the five-second pass and the 400 ceiling, the `pass` record shared with 008, the measured distribution of 2026-09-10.
- **M2** `design/decisions.md`: our own cards on the feed page (superseding 2026-09-08), the four kit pieces as the design system impact, the rail row, the header's two lines, the options page's Recommendations section (logged 2026-09-10).
- **M3** `research/fan/FAN_REFERENCE.md`: the aggregation line amended with the person's call; the probe results from H1.
