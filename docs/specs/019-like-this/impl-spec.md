# 019 Like this, implementation spec

The how for `feature-spec.md`. Grounded in `docs/tech/decisions.md` (the graph in IndexedDB through the worker, the model in the offscreen worker, the recs feed as a named takeover of the story list, calls same-origin from the tab, the never-sync registry) and in the code as of 2026-11-10 on main. No open decision at the bottom of `decisions.md` is touched: nothing here goes to a server (006).

## Surfaces and tracks

| Track | What changes |
| --- | --- |
| Host page (feed page only) | The rail's third tab and its controls; the recs block draws the Like list; the receipt row carries the seed line; the search adapter; the seed read. |
| Background (worker) | One message, `like`: builds the snapshot with the seed's whole buyer list, asks the offscreen model worker, writes the result record, broadcasts its state. |
| Offscreen model worker | One command, `like`: `buildGraph` + `walkFrom` + the penalty + 014's caps. No `learn()`, no training. |
| Popup, side panel, server | None. |
| `ml/` | AC-0's offline check, a script of its own under `ml/research/like/` (not `ml/service`, not `ml/research/lead/scenes`, which another session owns). |

## Host page dependencies

| Field | What |
| --- | --- |
| Pages | `https://bandcamp.com/<fan>/feed` (the rail and the recs block mount there only, `src/feed/wiring.ts`). The search adapter refuses any other origin (`location.hostname !== "bandcamp.com"` → absent), so a future caller on a subdomain cannot POST to the subdomain (`http.ts` builds the origin from the page). |
| Selectors | None new. The block reuses `findStoryList` and `findStoriesHeader` (`src/host/feed.ts`, fixture `feed.html`) and the receipt mount (`src/feed/receiptMount.ts`). |
| Endpoints | **New:** `POST /api/bcsearch_public_api/1/autocomplete_elastic`, JSON `{ search_text, search_filter, fan_id: null, full_page: false }`, same-origin on the apex, no crumb (`research/search/SEARCH_REFERENCE.md`, probed again 2026-11-10 for link resolution). Fields used per row: `type`, `id`, `name`, `band_id`, `band_name`, `album_id`, `art_id`, `item_url_root`, `item_url_path`, `is_label`. `stat_params`, `img`, `tag_names` and everything else are dropped at the projection. Trigger: the person's Find similar, once. **Reused:** `POST /api/tralbumcollectors/2/initial` (`src/host/supporters.ts`, one page of 500, `pageCap: 1` as `collect.ts` does), the fan first page (`fetchFanPage`, `src/host/fan.ts`), `GET /api/mobile/24/band_details` (`src/host/band.ts`, through `bandStore` and its daily cap). Triggers: the same press, only on the cold path (AC-12). **Reused, by the drawn cards:** `GET /api/mobile/24/tralbum_details` and a one-page buyer list per card through the shared queue at person priority, exactly as the Recs cards ask (`wiring.ts`, `askReleases`): only while the tab is active and the card is near the screen, under the same per-page-session caps (shared with the Recs tab, not added to them). |
| Page data | None new. The fan id as the feed wiring has it. |
| Rate | Per press, worst case: 2 searches (the second only after a miss) + 1 band call + 3 buyer lists + 20 fan pages = **25 calls**, one in flight, through `withLease` without preempt (the 2-second interval, the hourly budget of 2,000 and any backoff), as 013's collection read on a press (`src/collection/wiring.ts`). About 100 s measured on the first live pass. A warm seed costs 1 call. The cards add what any Recs page adds, inside its existing caps. No background task, no recurring rate. Repeated presses are bounded by single flight (AC-7) and by skipping fans read in the last thirty days (`SCHEDULER.fanFreshMs`). |
| When it breaks | A search answer of another shape → `shape` → "Bandcamp's search changed…" in the status line, the other tabs work (BP-1); caught first by `src/host/search.test.ts` against `search-autocomplete.json` (`captured`). Buyer lists, fan pages and band details break as they do for the pass, with their own fixture tests (`supporters.test.ts`, `fan.test.ts`, `band.test.ts`); the read stops with the reason and builds from what it has. |

**Why the tab, not the worker, and not the page.** The pasted page is never requested: the content script cannot fetch a subdomain cross-origin, a worker fetch would meet the Client Challenge of 2026-10-17, and a custom domain is outside `host_permissions` (BP-5). The search answer carries the release's own address (custom domains as themselves, probed 2026-11-10), so an exact host-and-path match is enough.

**`fan_id: null`.** The menubar sends the person's id; Like this sends null so its lookups do not join their search profile (security review). The cookie still rides, as on every same-origin call; logged-out answers are the same catalogue.

## Data and sync

| Key or store | Shape | Bound | Sync |
| --- | --- | --- | --- |
| `recommend:like:<fanId>` (`chrome.storage.local`) | (2026-11-17) an array of up to 10 lists, newest first, one per seed (its key, else kind and band id), so each feed tab keeps its own; a tab names its list in its `#bandpass-like=` fragment (a reload or Back reopens it, no new search), else takes the newest when it first reads; Reset drops only that tab's list; a single record from before reads as one list. Each list: `{ v: 1, builtAt, seed: { key: "a…"\|"t…"\|"b<bandId>", bandId, title, artist, kind: "release"\|"band"\|"label" }, graph: { fans, items }, releases: ReleaseEntry[] }`, `ReleaseEntry` as `ResultSchema`'s (catalogue fields from the graph so cards draw without a call) plus `fans` (reached fans who bought it, for the reason) | 200 releases; title and artist `Short` (400) | never: under the `recommend:` prefix, so the never-sync registry and Forget (`src/worker/recommend.ts`, the prefix list) cover it with no new entry |
| `recommend:ui:<fanId>` | `tab` widens to `"feed" \| "recs" \| "like"`; the field's draft is not stored | | never (existing) |
| Graph `fans` store (IndexedDB, through the worker) | `FanRow.source` gains `"like"`; the row's `shared` is the true count against the person's collection (often 0). Eviction needs no change: shared-0 ties break by `fetchedAt`, so a freshly read fan is the last of them out, and `neighbourBands` and the fan cards keep reading a true count | the graph's existing caps | never (existing) |
| Collectors store | the seed's buyer list, as any list | existing | never (existing) |
| Band store | an unknown artist's discography | existing, 010's daily cap | never (existing) |

Never stored or sent: the pasted address (the field's draft lives in the component only), anything from the search answer but the projected fields, `stat_params`. Nothing goes to a server. The development build's research export dumps `storage.local` whole (`src/options/Research.tsx`); the Like record holds ids, catalogue titles and counts only, the same kind the recs result already exports.

BP-7: not applicable (no server). BP-8: the result is in storage before the state broadcast; the read runs in the tab and a navigation ends it (AC-12), so no worker memory has to survive.

## Permissions

None added. `host_permissions: ["https://*.bandcamp.com/*"]` and `connect-src https://bandcamp.com` already cover the same-origin search call from the feed page (`wxt.config.ts`). Custom domains get no permission and no request; a later fallback that wants one argues for it in its own spec.

## Design

**Seed parsing, `src/host/search.ts` (BP-4).** `parseSeedLink(text): SeedLink | null` — trims, caps at 400 characters, `new URL()`, `https:` or `http:`, no username or password, hostname `^[a-z0-9.-]+$`; drops query and fragment, lowercases the host, strips a trailing slash. Then by path: `/album/<slug>` → `{ kind: "a", host, path, text }`, `/track/<slug>` → `"t"`, `""`, `/music`, `/releases` → `{ kind: "b", host, text }`, anything else (and `bandcamp.com` itself, the apex's fan pages, `/merch`) → null. `text` is the slug with hyphens as spaces for a release; for an artist, the first host label on `*.bandcamp.com`, the longest label that is not `www`, `music` or `shop` otherwise.

**Lookup, same file.** `lookupSeed(link): Promise<Result<SeedHit | null>>` — refuses off the apex; one `bandcampFetch` POST with `search_filter` `"a"`, `"t"` or `"b"`; projects rows by allowlist (zod, bounded, the `f` and unknown-type rows dropped); returns the first row whose `new URL(item_url_path ?? "", item_url_root)` (releases) or `new URL(item_url_root)` (bands) has the link's host and path, compared after the same normalisation. A band row with `is_label` becomes `kind: "label"`. An artist link that misses is not retried: it says AC-7's artist line (the probe resolved 3 of 3 subdomains; the live pass decides whether a retry under `"a"` is worth a second call). The `t` projection keeps `album_name`, so a folded track's seed line names the album. A track row's key folds to its album when `album_id` is set (AC-9), and stays a track otherwise. Never a `startsWith` or `includes` on strings. *Amended 2026-11-10 (a live bug):* an artist with their own domain is answered by that domain even for a link on their bandcamp subdomain, so after the exact host a custom-domain row matches a subdomain link when one of its host labels is the subdomain without hyphens, the path still exact. *And:* a release lookup that misses asks once more with the artist's words added ("meadow" → "meadow pi pi pi"), then (2026-11-17) with the artist's words alone ("saltqueen" for saltqueen's are-u-ok-2, which neither title search returned), each call under the lease; worst case 3 search calls a press, so 27 calls in all.

**The tab, the field, the seed line (kit, then `src/recommend/wiring.ts`).**
- `kit/theme.js` gains `LIKE`, the same keys as `RECS` (`accent()` spreads over `BP`, so a new key name would fall back to ochre): `ochre #2B3566`, `ochreLight #C5CDE8`, `ground #F7F8FC`, `passband rgba(43,53,102,0.22)`, `passbandSoft …0.09`, `hairline …0.38`, `ruleOchre …0.16`; mirrored as `--bp-like-*` in `styles.css`. Hue 230, L 28: off the host link `#0687f5` (208, L 49) and Bandcamp's cyans (193 to 196); 10.97:1 on its ground, ink on `ochreLight` 8.84:1 (UX review).
- `kit/FilterRail`: `tabs.active` and `onSwitch` widen to `'feed' | 'recs' | 'like'`, an optional `like?: boolean` draws the third tab, labels **Feed**, **Recs**, **Like this**, holding on one row at 274 and 216 px.
- `kit/Recommend`: `LikeControls({ draft, onDraft, onSubmit, status, busy })`: a labelled field (visible label "Paste a Bandcamp link"), `min-height: 44`, ink on the accent ground with the accent hairline, `maxLength 400`; Enter submits, Escape clears the draft and stops. It stops `keydown`, `keyup`, `beforeinput`, `input` and `paste` from leaving the field. It carries the hidden row (Hidden · Clear) for AC-13, since `RecsControlsProps` is absent on this tab. The rail's `recs` prop is joined by `like?: LikeControlsProps`. The kit stays pure render; the shortcut rule below covers the field.
- The seed line is the receipt row's message (`FeedReceipt` with the LIKE accent), as the Recs tab's receipt is.
- The footer: `applyLabel` gains `'Find similar'`; `applyDisabled` is true while the field is empty or AC-8 holds; Cancel while reading; Reset clears. The tab never builds on open (the Recs tab's `stale()` rule does not apply). The composer in `src/feed/wiring.ts` that branches on `recsActive` learns the third value.
- **One block.** `wiring.ts` keeps one recs block, one host (`BLOCK_HOST_SELECTOR`), one hide/restore of the story list and one scroll takeover, and draws whichever list the tab asks for: the Recs result or the Like record, with `RECS` or `LIKE`. Tab switches never hide or restore twice (host-page review). The cards, their extras, cart, heart, follow, Not for me, the album run and `play(card, source, origin)` are unchanged; the origin is `like@${MODEL_VERSION}`.

**Shortcuts (`src/player/shortcuts.ts`).** A document listener sees a closed root's host, never the field inside (UX and host-page reviews). Built: `ownShadow(host, shadow)` registers each closed root we mount (rail, recs block, bar, story tracks, art marks, wishlist cards, collection grid and controls), and `typing()` and `ownedByControl()` read the focused element through the registered root's own `activeElement`, which a closed root exposes to whoever holds it. That covers the Like field, every price field, and Space or Enter on our own buttons, with one line per mount and no focus listeners. *(Changed in the build from a `data-bandpass-typing` marker set by the mounts: the same effect, fewer moving parts.)*

**The seed read, `src/recommend/likeRead.ts`.** `readForSeed(seed, d): Promise<{ stopped, calls }>` with `d` as a slice of `PassDeps` (collectors, `fetchFanPage`, `fetchBand`, bands, graph, an `underLease` that is `withLease(holder, fn)`, and the scheduler's `bandCallsToday` and `recordBandCall`, so 010's daily cap counts these calls), an `AbortSignal` for Cancel and the page's unload, and a `report(done, of)`. The cold gate: fewer than twenty fans with a fresh page in the graph on the seed's buyer lists (the tab cannot read pages from the graph, so a fan holding the seed on their page alone is not counted). Steps: the seed's buyer list if not stored fresh (for an unknown band or label: its discography through the band store under `bandDailyCap`, then the buyer lists of its three newest releases); the buyers the graph has not read in thirty days, in the list's order, up to twenty; each first page written as `source: "like"`. Before each call it reads the scheduler state: a backoff or an exhausted budget stops it with `rate-limited` and the wait for the status line. It does not take the shared `pass` record (no deadlock with the collection pass; the lease keeps one call in flight across both). Every graph write goes through the worker's `graphWrite`, as the pass's do.

**The build (worker and offscreen).**
- `FeedToWorker` gains `{ type: "like", fanId, like: { key: StoryKey | null, bandId: Id, labelId?: Id, kind } }` and `{ type: "cancelLike" }` (zod, no free text; named `like`, never `seed`, which `GenerateSettings` already uses for the window). `WorkerToFeed` gains `likeState` (`building`, `done`, `failed` with a code, `cancelled`, `refused: "build-running"`), so the Recs tab never announces a Like press; `generateState` gains `refused: "like-running"`.
- `RecommendHub`: `pending` is tagged `{ kind: "generate" | "like", … }`, one at a time (AC-8); `onOffscreen` routes `likeResult` and `modelResult` by tag, and `onOffscreenReset` fails whichever is pending on its own channel. A Like result can never reach `finish()` or `recommend:result:`. `snapshot()` is unchanged: the seed's stored list is filtered to paged buyers like any non-seed list (a list-only buyer has only the seed, so the walk's second step would return its mass to the seed and `exclude` zeroes it; the whole list would add nothing and bring back the 2026-09-14 out-of-memory risk for a label seed). The catalogue resolution inside `finish()` (graph item, else release cache) is extracted to one function both results use, not copied.
- `readResult` and `onResultChanged` take the key, so `readLike`/`onLikeChanged` are the same two functions; `ReleaseEntry` is exported and reused (it already carries `trackBuyers` and `item`).
- `runModel` gains `command: "like"`: `withBandLabels` (so a label seed has label ids), `buildGraph(s, "albums")`; the seed's entities (one, or every entity whose `band` or `label` is the seed's, at most the twenty newest by release date); `walkFrom(g, ents, null, g.self, true, scratch, RP3_ALPHA)`; score `p3 / fans^β` with AC-0's β; drop the seed's band or label (AC-10), owned, negatives (wishlisted stay); `variety()` for the per-page caps; top 200; the reason's count is the reached fans who bought it (as 014's `asWalk`); `buyersOn` attaches `trackBuyers`, so a card starts on its lead track (AC-15) through the existing `leadTrack`. It answers `likeResult`, which the hub writes to `recommend:like:<fanId>` and broadcasts.
- No Build record and no coin (014's evidence is not pushed out); impressions are logged by origin as 014 AC-3 already does for any drawn card, with the Like record's `builtAt` in the Build-time slot, which is all `report()` dedupes on.

**AC-0, `ml/research/like/check.py`.** On the crawl's snapshot, reusing `ml/lib/rp3beta` and the r3 harness's buckets: val fans with two or more dated album buys; seed = one album bought before the cutoff, target = albums bought after; the walk from the seed alone over a 5,000-fan subgraph (the fans sharing the seed first) and over the seed's twenty buyers' pages alone; popularity as the baseline; β 0.2 and 0.25; paired bootstrap. The gate and its numbers go in `docs/specs/019-like-this/AC-0.md`.

## Bundle

The feed content script was 261 KB after the per-page split (2.0), under the 300 KB line that `scripts/measure-bundle.mjs` enforces. Expected delta: the adapter, `LikeControls`, `likeRead` and the tab, about 6 to 9 KB minified. Checked in T17; over the line, `likeRead` moves behind a dynamic import first.

## Amended in the code reviews (2026-11-10)

- **A lease holder of its own.** The read and the search call run under `withLease(likeHolder, …)`, a holder minted for Like this: the page's holder is the executor's and the player's, and a lease never blocks its own holder (host-page review). The search call is under the lease too, so it waits out a backoff like the rest.
- **The stored collection only.** The read's shared count comes from `readCollection`, never a live fetch.
- **A renamed field is a moved shape.** An answer whose band, album and track rows all fail the projection is `shape` ("Bandcamp's search changed…"), with a count-only diagnostic, not a miss.
- **Only from the apex.** `lookupSeed` refuses anywhere but `bandcamp.com`.
- **The receipt's root is closed**, as every other mount: the seed line is the person's intent (security review). `like`, `cancelLike` and `impressions` are refused with Bandpass off, as the other recommendations messages are.
- **The footer hears an aria-disabled press** and the caller says why (UX review); Build feed while Like this runs says "Finding similar in Like this."
- **The state machine.** Each press is a run: Reset ends the read or the worker's build and any older continuation stops. Cancel is in the footer while the worker builds. A lost answer frees the tab after five minutes. The seed line names the seed being found. A failure's status is drawn in ink. Leaving the tab ends a read, which builds from what it read. Only Bandcamp's 429 is a rate-limit event; a network answer may be our own lease not coming in time.
- **Deferred:** validating the Like record before its write (the list's entries are bounded upstream, so the record cannot fail `readLike` today); the footer's own 44 px hit area (pre-existing on every tab); a search fragment from a pasted non-Bandcamp address (custom domains are supported by design; one person-pressed call, `fan_id` null); a captured custom-domain row in the fixture (at the next search capture); a visible tab during the read (a press, not a background task: it runs hidden, at most 25 calls).

## Amended after the live pass (2026-11-10)

- The Like slice passes no `onNewOnly`, so the rail draws no Unheard only on this tab (`RailSlice.onNewOnly` is optional).
- With no list yet, the page's empty state is the status line with Cancel while a search runs; the receipt reads "Finding music like <title> · n of m" until the list lands; the read's report re-renders the page, not only the rail.
- `WishlistExtras` takes `listHeight: 'none'`: the whole list, no inner scroll, and the playing row is never scrolled into view (that would move the page). `RecCard` (Recs and Like) and the feed's story tracks pass it; the grids keep their cap.

## Bundle measured (2026-11-10)

`feed.js` is 316.5 KB minified against the 300 KB line; HEAD before 019 was already 304.3 KB (the 2026-11-10 story tracks). 019 adds 12.2 KB; the other scripts gain under 1 KB each (`ownShadow`). `pnpm build` fails on main with or without 019 until the feed script is split further: an open decision for the person, not part of this spec.

## Failure modes

| What | The person sees | The page |
| --- | --- | --- |
| Not a seed link | AC-6's line, no call | unchanged |
| Search finds no match | AC-7's line, previous list | unchanged |
| Search shape moved | "Bandcamp's search changed…" | unchanged |
| 429 or network on any call | "Bandcamp asked Bandpass to slow down · resumes in 4 min" (the pass's copy); what was read is kept | unchanged |
| Find similar during a Recs Build | "A Recs build is running.", the footer aria-disabled | unchanged |
| Offscreen worker dies | "Finding similar failed", previous list | unchanged |
| A throw in the tab's code | the tab's error boundary; the story list restored on the next switch or teardown | unchanged (BP-1) |
| Recommendations switched off mid-read | the read aborts, the block tears down, the story list returns | unchanged |

## Edge cases

- A track on a single (`album_id` null) seeds as itself.
- A release the person owns as the seed: allowed; it is the seed, so it is left out anyway.
- A label link whose rows come back as `is_label: false` bands: taken as an artist (AC-10 differs only in the filter: band id instead of label id).
- An artist with no release in the graph and its discography cap reached for the day: the read stops at the band step with "Band limit reached for today", nothing else is called.
- The same seed twice: the buyer list is stored fresh, the fans are fresh, so the second press costs the search call alone.
- Two feed tabs: the lease keeps one call in flight; `pending` in the hub keeps one build.
- A paste while a read runs: the field takes it; Find similar is inert until the read ends or is cancelled.

## Reuse and skips

| Piece | Rung | Where |
| --- | --- | --- |
| The walk | in the codebase | `walkFrom`, `RP3_ALPHA`, `variety`, `asWalk`'s reason in `src/recommend/learned.ts`, `model.ts` |
| Cards, extras, album run, lead track | in the codebase | `RecCard`, `WishlistExtras`, `wiring.ts`, `src/player/run.ts` |
| The takeover of the story list | in the codebase | the recs block in `wiring.ts`, one host |
| Buyer lists, fan pages, discographies, graph writes | in the codebase | `supporters.ts`, `fan.ts`, `band.ts`, `bandStore.ts`, the worker's `graphWrite` |
| Pacing, budget, backoff | in the codebase | `withLease` as 013's press read uses it |
| Storage, Forget, never-sync | in the codebase | the `recommend:` prefix; `readResult`/`onResultChanged` by key; `ReleaseEntry` |
| Lead track, labels, catalogue fields | in the codebase | `buyersOn`, `withBandLabels` (`model.ts`), `leadTrack` (`wiring.ts`), `finish()`'s resolution extracted |
| The seed line | in the codebase | `FeedReceipt` via `receiptMount.ts` |
| URL parsing | platform | `URL` |
| Search adapter | new code, small | `src/host/search.ts` over an existing fixture |
| The field | new code, small | `LikeControls` in the kit |
| Accent | new tokens | `LIKE` beside `RECS` |
| The seed read | new code, small | `likeRead.ts`, a twenty-fan cut of the pass's phases |

Skipped: a snapshot change (whole lists, the two-list bypass); a search retry for artist links; the Recs chips on the Like tab; a switch of its own; a Build record; a coin slot; a search-as-you-type; fetching the pasted page; the laptop source; scenes; keeping several seeds; a new IndexedDB store; a focus marker per field (the root registry covers them).

Shortcut accepted: the seed's twenty buyers are taken in the list's order, not chosen by overlap; `shortcut: first twenty of Bandcamp's order, upgrade if AC-0's cold-seed number is close to popularity`.

## Constitution check

| Principle | Status | Evidence |
| --- | --- | --- |
| DEV-1 | compliant | One block, one switch, the walk and cards reused; the new code is the adapter, the field, the read and one model command. |
| DEV-2 | compliant | Spec first; `tasks.md` keeps them in step. |
| DEV-3 | compliant | No new dependency. |
| QUAL-1, QUAL-3 | compliant | Every task in `tasks.md` names its failing test first; AC-0 is a measured gate. |
| QUAL-2 | compliant | Parse, lookup, read and walk are separate functions with injected effects. |
| QUAL-4 | compliant | `docs/usability/019-like-this.md`. |
| SEC-1 | compliant | Search rows projected by allowlist; titles drawn as text; links only through `pageUrlOf`'s rule; art from `art_id`; the field's text parsed by `URL`, never markup. |
| SEC-2 | n/a | No server. |
| DATA-1 | compliant | Data and sync above. |
| BP-1 | compliant | The existing named takeover of the story list, one host, restored on switch and teardown; the tab is inside the Recommendations switch; failures stay in the tab. |
| Background work | compliant | No background task. The press's reads go one at a time under the shared lease, interval, budget and backoff, at most 25. |
| BP-3 | compliant | Same-origin calls from the tab; nothing leaves the browser. |
| BP-4 | compliant | The search call and the link rules in `src/host/search.ts` with fixture tests; no new selector. |
| BP-5 | compliant | No permission; the pasted host is never requested. |
| BP-6 | compliant | No address stored or logged; egress test extended to the new files and identifiers. |
| BP-7 | n/a | No server. |
| BP-8 | compliant | The result in storage; nothing that must survive lives in the worker. |
| BP-9 | **flag (SHOULD)** | A blue accent on cards beside Bandcamp's own blue links. Justified: the person's call; the token is far in hue and value from `#0687f5` and the cyans; the live pass checks it reads as Bandpass's. One `design/decisions.md` entry with its Design system impact. |
