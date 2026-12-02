# 012 Learned recommendations, tasks

Each task names its failing test first (QUAL-3).

- [x] **A1** Adapter: `fan.test.ts` expects `albumId`, `labelId`, `labelName`, `genreId` from the fixture (absent reads as 0 / empty), and `fetchFollowingFans` accepts a count of 100. AC-1, AC-3.
- [x] **A2** Config: `config.test.ts` expects `fanPageCount` 100, `ownFreshMs` 7 d, `graphBudgetBytes` 100 MB, Exploration's `followed` 0/100/100 and `explore` 0/0.2/0.2. AC-1 to AC-4.
- [x] **G1** Graph store v2: `graphStore.test.ts` round-trips the item fields and a follows row, Forget clears follows, eviction keeps explore fans past lower-shared buyers and drops an evicted fan's follows. AC-3, AC-4.
- [x] **P1** Pass: `pass.test.ts` reads the person's collection in pages before the buyer lists and not again within a week; a close fan's follow list is written as ids and no followed fan's page is asked; one frontier unit in five is an exploration fan while under the share. AC-2 to AC-4.
- [x] **L1** Fold: `learned.test.ts` folds a track by album id, by band and art, keeps a single; unions buyers and sums popularity. AC-5.
- [x] **L2** Split and leakage: deterministic hash split; targets the newest fifth; a fan's own targets unreachable through itself; the person always a training case. AC-7.
- [x] **L3** Features and training: on a planted graph the learned weight of the planted band signal is positive, the loss decreases and the test fans score well above chance; on a world with no structure they score at chance (the leakage guard, seen failing with the self-exclusion removed). AC-6, AC-7.
- [x] **L4** Labels: label entities, the labels list draws three albums per label. AC-8.
- [x] **L5** Score: recall and nDCG computed over the full candidate set, unreached targets missed, the close stratum and the person's figure. AC-11.
- [x] **M1** `generate`: What albums, labels, fans; Taste shifts popularity; reasons by the carrying term. AC-9, AC-10, AC-13, AC-14.
- [x] **B1** Hub: the snapshot carries follows and the item fields, titles only for the person's items; `finish` stores the v3 score. AC-11.
- [x] **U1** Rail: What reads Albums, Labels, Fans; the default is Albums. AC-10.
- [x] **U2** Popup: `App.test.tsx` shows the two score lines from the last result, and "not scored yet". AC-12.
- [x] **D1** `docs/tech/decisions.md`, `design/decisions.md`, `research/fan/FAN_REFERENCE.md`, `CLAUDE.md` status.
- [x] **X1** Origin: `worker/player.test.ts` carries the run's origin on its listen events and none for a track queued from elsewhere; `worker/recommend.test.ts` writes it on the listen row; `client.test.ts` sends it; `wiring.test.ts` gives release cards their source's origin and person cards `fans@010`. AC-15.
- [x] **X1b** (2026-12-01) A queued track carries the list it was queued from: `QueueItem.origin`, set by `client.queue(card, origin)` (the feed), kept across the page's answer; `worker/player.test.ts`, `player/client.test.ts`.
- [x] **X2** Actions: `metrics.test.ts` the action log and the wishlist's silent baseline; `collectionCache.test.ts` a press and a summary feed it; `cartFlow.test.ts` a successful add does; the registry and Forget cover `metrics:`; the storage-hygiene test holds ids, kinds and times only. AC-16.
- [x] **X3** Report: `metrics.test.ts` per origin, the latest play before an outcome, the horizons, early skips; `Metrics.test.tsx` reads the logs and folds a track into its album, draws the table and its empty line; `App.test.tsx` the popup's link in the development build. AC-17, AC-18.

## Open after the build

- [ ] **U3** The live pass with the person: a Build on the real graph, its time, the popup's figures; the scenarios in `docs/usability/012-learned-recommendations.md`. QUAL-4.
- The development build runs the model inline in the offscreen document (2026-09-14: the dev server's module worker took the extension process down), so a Build there holds the audio for its seconds. The release build uses the worker.
- The snapshot is one message to the offscreen document; at a hundred items per fan it grows about fivefold. Watch the size the worker logs ("snapshot: … MB") on the first Builds; chunk it if it nears Chrome's 64 MB message limit.
- The own-collection read goes first in a run that finds it due (about seventeen calls, under two minutes), before the buyer lists.
- Not done here: the personal calibration on the listen log, factorisation with side features.
