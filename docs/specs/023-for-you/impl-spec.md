# 023 For you, one list, implementation spec

Mostly a removal. One list path stays (015's, renamed), three leave, and the code only they reached goes with them.

## Constitution gate

- **DEV-1** compliant: no new module, endpoint, store or message; one flag on the rail's tabs and one dep. Deletion is most of the diff.
- **DEV-2** compliant: 009, 010, 012, 014 and 015 carry a status line pointing here in the same change.
- **QUAL-1, QUAL-3** compliant: every AC starts from a test seen red (tasks).
- **QUAL-4** open by design: the live pass is the person's (`docs/usability/023-for-you.md`).
- **SEC-1** compliant: the list is still checked at the boundary (`LocalRecsSchema`), its words drawn as text; the laptop's address leaves the code.
- **BP-1** compliant: the switch, the fall-back to Bandcamp's feed and the restore of the story list are unchanged; a hidden tab never hides Bandcamp's list (`recsActive` is gated on the connection).
- **BP-3, BP-6** compliant: nothing new leaves the browser; the list is asked with Bandpass's own token; the egress guard now reads `src/sync/lists.ts`, `note.ts` and `heard.ts` too.
- **BP-5** compliant: no permission added; the production manifest still names bandcamp.com alone, and the production bundle holds no server or laptop address (built and checked 2026-11-27).
- **BP-7** compliant: the kept copy answers when the server does not.
- **BP-9** compliant: the kit's own controls, fewer of them; one entry in `design/decisions.md`.
- Background work: none added, two polling timers removed from the feed's content script (the pass's status line and the driver's, both for rail lines that are gone). The collection pass is untouched.

`GATE: PASS`

## Surfaces and tracks

**Host page (feed).** `src/recommend/wiring.ts`: `recsOn()` is the switch and the connection, read once in the load chain before the tabs are drawn; `recsActive()` is `recsOn()` and the stored tab, and the stored tab is never rewritten for it. The panel's settings, `dirty`, the graph's counts, the band line, the driver and pass status and their timers go. New to me always filters `record.releases`; the origin is `LOCAL_ORIGIN`; the receipt is the server's; the footer is Refresh list, disabled while a read runs, with no Cancel. A page that opens on the tab with nothing kept asks once; with a list kept it asks nothing until the tab or Refresh list is pressed. `kit/Recommend` `RecsControls`: the built line, the state line, Hidden · Clear, or nothing. `kit/FilterRail`: Feed, then For you with `tabs.recs`, then Like this with `tabs.like`; an active tab that is not drawn reads as Feed, so the tablist keeps its tab stop.

**The quiet check (tweak, 2026-12-03; AC-12).** Page to worker `{ type: "recsCheck", fanId }`, worker to the asking port `{ type: "recsNewer", newer }`, or nothing when it cannot tell. The worker reads the server's list once through the same source as Refresh list (`fetchLocal`, a conditional `GET /recs`: an unchanged list costs no body; a changed one is kept by `ServerLists` for the Refresh that follows, so that press is a 304) and compares its item keys, in order, with the stored record's; it writes nothing, logs no Build and broadcasts nothing. It runs on a queue of its own, beside the hub's chain and the Like this asks: the list's read has no timeout, and one that never answers must hold up neither (security review, 2026-12-03). A minute at least lies between two checks a fan, in the worker's memory: the server meters `GET /recs` at 30 a fan a minute, and Refresh list spends the same meter. `src/recommend/wiring.ts`: `look()` asks on a draw of the tab over a kept list (the load chain, and a tab switch that does not itself read); `newer` fills `recs.newer` and the slice's `dirty`, is announced once, and is cleared by a read's start or end and by the record changing. `kit/Recommend`: `RecsControls` gains `newer`. `shortcut:` "newer" is "another list" (the keys in order), not a comparison of build times: the record does not hold the night's time (tasks, C3); upgrade with C3.

**Background.** `src/worker/recommend.ts`: `generate` is one read of the server's list, in any build: no model, no pending slot, no graph scan (the record's `graph` went, and with it three whole-store reads per press). With no `fetchLocal` it fails as not connected. `src/sync/lists.ts` `recsSource(lists)`: no laptop; no server, another fan or a refused token throws the not-connected line and asks nobody; `from_server` and `from_cache` are set after the server's own fields. `ServerLists.get` returns `refused` without a request once the token stands refused. `entrypoints/background.ts` always hands the hub `recsSource(lists)`, where `lists` is null unless a development build was given a server.

**Offscreen and model.** The `generate` command, `modelProgress` and `modelResult` leave the messages, `src/offscreen/model.ts`, `modelRun.ts` and `model.worker.ts`; `like` stays. `model.ts` loses `generate`, the Fans closeness, the coin and its generator; `learned.ts` loses the cases, the training, the metrics, `fuse` and `learn`; `profile.ts` goes whole. Kept because Like this or the feed reach them: `buildGraph`, `entityOf`, `walkFrom`, `scratchFor`, `RP3_ALPHA`, `similar`, `variety`, `trackBuyers`, `withBandLabels`, and for the feed's Fans like you order `build`, `rankStories`, `seedsFor`, `twoStep`, `threeStep`, `reason`, `popularity`.

**Popup.** `describeModel`, `readLatestResult` and their lines go.

**Options.** `originLabel("local@1")` reads "For you 1"; the table is otherwise as it is.

**Server, phone.** Nothing.

## Host page dependencies

Unchanged from 009 and 015: the story list and its heading (`findStoryList`, `findStoriesHeader`), the release call for a card's details under the scheduler's budget. No selector, endpoint or page-data key is added or dropped.

## Data and sync

- `GenerateSettings` becomes `{ what: "local" }`. It stays on the record as the list's name so that a record written by a removed source fails `ResultSchema` and reads as absent (AC-7); both readers of the record go through that schema. zod drops the old `taste` and `seed` of a Local record, which still reads.
- `recommend:result:<fan>` keeps v3; `graph`, `newToMe` and `score` leave the schema (dropped on read). `fans` stays, always empty, until the person cards go (tasks, C1). A record a removed source wrote is overwritten by the first read of the server's list and otherwise stays in storage until Forget.
- `metrics:builds:<fan>`: `what: "local"`, `slots: []`. The schema keeps the old sources so rows already stored still parse. The Build and the impressions are keyed on the time of the read, as 015 did, so a second read of the same night logs again (tasks, C3).
- `recommend:ui:<fan>`: unchanged. A stored `tab: "recs"` is honoured only while connected.
- The server's `GET /recs` and the kept copy in IndexedDB (`bandpass-server`): unchanged. Never sent: anything; this is a read. The quiet check (AC-12) is the same request with the same token and `If-None-Match`; a changed list replaces the kept copy in IndexedDB, and the drawn record (`recommend:result:<fan>`) only at Refresh list.

## Permissions

None added, none removed.

## Failure modes

| What | The person sees |
| --- | --- |
| Not connected at load | No For you tab. |
| Token refused | No For you tab; nothing asked; Options' Sync says why. |
| Server away, a copy kept | The kept list, "Last built …, the server did not answer". |
| Server away, nothing kept | "The server did not answer", Refresh list. |
| No list for the fan yet | "No list yet. The server builds one each night." |
| A list of another shape | The previous list stays; "The list could not be read". |
| Disconnected after load | Refresh list fails with the not-connected line. |
| A build time no night could have | No date is drawn. |

## Edge cases

- The stored tab is For you and the browser is not connected: the Feed tab is shown and the stored choice is left alone, so it returns on reconnect.
- Connecting in Options while a feed tab is open: the tab appears at the next page load (every navigation is one).
- With neither For you nor Like this to offer, the tab row is not drawn.

## Reuse and skips

- The list, its check, its kept copy, its note: 015 and 006's code as it is (`LocalRecsSchema`, `ServerLists.get`, `listNote`, `catalogue`).
- The connection: `connectedAs` (`src/sync/client.ts`), already handed to the wiring for Like this; the same function as its own dep.
- New to me: the predicate the row already used on a record with no list of its own.
- Skipped, each a deliberate no: a live subscription to the sync's state (a page load answers it); a migration of stored records (the schema refuses them); a new origin code; any change to the night; codes in place of the list's fixed sentences (every one is ours, thrown by `recsSource`); removing the reason forms `band`, `label` and `tags` from the schemas; trimming the Like walk's snapshot of the fields only the removed model read (`tags`, `follows`, `bandIds`: tasks, C1).
- Accepted limit: New to me draws what the 200 leave, about 40. Upgrade: the night's second list (tasks, N1).

## What the reviews changed

- **Project lead:** the tab's gate is `recsOn()`, parallel to Like this's, and the stored tab is not rewritten; the record's `graph` and the three store scans behind it went; the rail's dead status lines took their two timers, deps and helpers with them; `lookForward`, which only the removed Build ran and nothing read, went; the private helpers the feed's Fans like you order needs are named above.
- **Security:** the laptop fallback is deleted outright, not left behind the removed gate; a refused token is no longer sent by `get`; the server's body cannot set `from_cache`; a build time past 2100 draws no date; the egress guard covers the sync files.
- **UX:** each tab is drawn by its own flag and an undrawn active tab falls to Feed; the block draws nothing when it has nothing to say and a failure is in ink; the footer reads Refresh list and never "Cancel scan".
- **Not taken, and why:** the collection pass's band phase and the meaning of the Recommendations switch (the person kept both); a `story` line of its own for a server card and the end-of-list copy (015's, left for the live pass: C2); keying the logs on the night (C3); checking the fan id on `impressions` (as before, local only).

## Not verified

- The live page: the tab's appearing and hiding with the connection, the rail's shorter block, three tabs at 216 px, New to me's count on the server's current list.
- The production build on a real profile: built here with its manifest and size checks, not loaded.
