# 023 tasks

Each task started with the test named, seen red first (QUAL-3). **[H]** is the person's, by hand. Built 2026-11-27 on main, uncommitted: the suite (127 files, 1,309 tests), lint and typecheck green; the production build passes its manifest and bundle checks (feed.js 323.5 KB).

## A · One list

- [x] **A1 · The settings name one list.** `src/messages.test.ts`: `GenerateSettingsSchema` takes `{ what: "local" }` and refuses `albums`, `labels` and `fans`; the model's `generate` command is refused. `src/recommend/stores.test.ts`: a stored Albums, Labels or Fans record reads as absent; a Local record with the old knobs, counts and New to me list reads as the same list. *(AC-3, AC-7)*
- [x] **A2 · The worker reads the server's list in any build.** `src/worker/recommend.test.ts`: a generate with no `fetchLocal` fails with the not-connected line, asks no model and keeps the previous list; with one, the record names the one list, holds no New to me list or score, and its Build has no slots; the cards' catalogue fields as before. `src/sync/lists.test.ts`: `recsSource` with no server, or connected as another fan, throws the line and asks nobody. *(AC-2, AC-5, AC-6)*
- [x] **A3 · The tab follows the connection.** `src/recommend/wiring.test.ts`: `rail().tabs.recs` is true only when `connected()` answered `true`; false and `"refused"` hide it, draw Bandcamp's feed and leave the stored tab alone; with no Like this either there is no tab row. *(AC-1)*
- [x] **A4 · The rail's block.** `src/recommend/wiring.test.ts`: `rail().recs` carries no source, knob or graph line; the footer reads Refresh list, is disabled while a read runs and has no Cancel; the receipt is the server's. `src/recommend/kit.test.tsx`: `RecsControls` draws no radiogroup and nothing when it has nothing to say, a failure in ink; `FilterRail` draws each tab by its own flag and an undrawn active tab falls to Feed. *(AC-3, AC-9)*
- [x] **A5 · New to me filters, one origin.** `src/recommend/wiring.test.ts`: with the row on, the cards are the list's own minus owned, wished and followed bands, the count agrees, a stored list of its own is ignored, and a play carries `local@1`. *(AC-4, AC-6)*
- [x] **A6 · The states' words.** `src/recommend/wiring.test.ts`: nothing kept (the tab asks once and says so), no list yet, everything filtered. *(States, AC-7)*
- [x] **A7 · The popup and the metrics page.** `src/popup/App.test.tsx`: no model line. `src/options/Metrics.test.tsx`: `local@1` reads For you. *(AC-6, AC-8)*
- [x] **A8 · From the security review.** `src/sync/lists.test.ts`: a refused token asks nobody for the list or the scenes; the server's body cannot say the list is a kept copy; a build time past 2100 draws no date. `src/recommend/egress.test.ts` reads the sync files. *(AC-11)*

## B · What nothing reaches

- [x] **B1 · The model's Build.** `src/recommend/modelRun.test.ts`, `src/offscreen/model.test.ts`: a `generate` command is an input of another shape; `like` answers as before. `generate`, `learn`, `fuse`, the cases and metrics, the coin, the Fans closeness and `profile.ts` went with their tests; `similar`, `variety`, `trackBuyers`, `rankStories` and their tests are green. In the hub: the model's result path, `lookForward`, the laptop fallback. In the wiring: the settings panel, the graph and band lines, the driver and pass status with their two timers. *(AC-10)*

## C · Follow-ups, not in this change

- [x] **C1 · The person cards and other leftovers.** *(Swept by 027 slice 0, 2026-12-03; the reason forms `band`, `label` and `tags` stay readable for a stored record.)* No list carries a person card now: the fan card in `wiring.ts` with its `fanPage` and `follow` deps, `fanMore.ts`, the kit's `FanCard`, the record's `fans`, the fan half of Not for me, `FANS_ORIGIN`. Also unreached: `collectProgress` and `onCollectProgress`, `GraphStore.updateListen`, the hub's `graphRead` counts for the rail, the reason forms `band`, `label` and `tags`, and the snapshot fields only the removed model read (`tags`, `follows`, `bandIds`, a `releaseFacets` pass per Like walk).
- [ ] **C2 · A server card's own words.** The story line "Fans like you bought this." over a reason such as "new: first sold 9 days ago", and the end-of-list line "That's all Bandpass can rank for now": after the live pass says what they should read (the phone puts the reason where the story line is).
- [ ] **C3 · Log a night once.** Key the Build and the impressions on the night's `built_at`, so a second read of the same list logs nothing new.
- [ ] **N1 · New to me from the night.** After 022 B13 and C7: `ml/local/recs.py` writes a second list, 200 albums by bands the fan owns nothing from, in the fan's file; the take's checks, the parity digest, the phone's and the extension's parsers follow; an entry in `docs/tech/decisions.md` then. Read `docs/specs/022-jobs-off-the-server/tasks.md` first: a deploy kills a running night.
- [ ] **P1 · [H] The production build.** Whether it may reach the server (BP-5, the manifest check); until then For you is the development build's. Not to be closed without a test that a production build hands the hub a source that asks nobody.

## T · Tweak, 2026-12-03: say a newer list is ready (AC-12)

Built on `claude/recs-web-883f7a` by the `/tweak` workflow; each test seen red first.

- [x] **T1 · The worker's check.** `src/worker/recommend.test.ts`: one read of the list; the same list says not newer and another (or another order) says newer, to the asking port alone; the kept record, the Build log and every other tab untouched; nothing is said when it cannot tell; nobody is asked with nothing kept or no server. From the security review (run on this change; nothing critical or high): a read that never answers holds up no Like this ask (the check has its own queue), and a fan is checked once a minute at most. `src/messages.ts`: `recsCheck`, `recsNewer`.
- [x] **T2 · The tab.** `src/recommend/wiring.test.ts`: a page that opens on the tab asks once and reads nothing; a newer list draws the line, fills Refresh list and is announced once; a read clears it; each new draw of the tab asks once more; a stale switch reads instead; the Feed tab, nothing kept and not connected ask nothing. `src/recommend/client.test.ts`: the message and its answer.
- [x] **T3 · The line.** `src/recommend/kit.test.tsx`: `RecsControls` draws `newer` in ink under the built line, and alone.
- [ ] **T4 · [H]** With a list at least a night old kept: open the feed on For you; the line and the filled button appear without a "Reading the list…"; the network panel shows one `GET /recs` (a 304 when nothing changed); Refresh list then shows a 304 and the new cards. The phone has no such line yet (not built here).

## Usability

- [ ] **U1 · [H] The live pass,** `docs/usability/023-for-you.md`, after the extension and the tab are reloaded (a worker change): the tab with and without the connection, three tabs at 216 px, the short rail block, New to me's count, Refresh list pressed twice, the keyboard through the tab row.
