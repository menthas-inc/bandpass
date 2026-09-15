# 010 Band-level recommendations, impl spec

Status: draft 2026-09-14, from the reviewed feature spec (gate passed). Everything here is local; nothing goes to any server.

## Surfaces and tracks

- **Host page** (the feed tab, from any visible bandcamp.com tab for the pass): the band adapter and its fixtures; the band store; the pass's band phase and its daily cap; the reason forms, the source-dependent story line, the fan line and the status counts in the recommendations tab.
- **Background** (the worker): the snapshot gains the band, label and tag fields; the graph's items record accepts discography rows; the hub relays the model's two scores.
- **Offscreen**: the model worker runs the band model and the walk on one snapshot with one hold-out.
- **Popup**: nothing new.
- **Docs on main** (separate commits): `docs/store/privacy.md` and the gist, `research/fan/FAN_REFERENCE.md`'s boundary line, `research/following/FOLLOWING_REFERENCE.md`'s probe, `design/decisions.md`, `docs/tech/decisions.md`.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | As 009: the tab draws on `https://bandcamp.com/<fan>/feed`; the pass runs from any visible bandcamp.com tab holding the executor. |
| Selectors | None new. |
| Page data | `#pagedata` `following_bands` on the feed page (`pageData.followingBands`, already read by `src/host/pagedata.ts`): the partial set of followed bands used to order the person's own bands (unfollowed first). Nothing else new. |
| Endpoints | **New:** `GET /api/mobile/24/band_details?band_id=<id>` (`research/following/FOLLOWING_REFERENCE.md`, probed 2026-09-09 for an artist; AC-0 probes a label and records the answer). Fields used: `id`, `name`, `discography[].{item_id, item_type, title, artist_name, band_name, art_id, release_date, band_id}`; everything else dropped at parse. Triggered only by the pass's band phase (a named background unit, `kind: "band"`), never by a person's action. **Existing:** `POST /api/tralbumcollectors/2/initial` for a band-sourced release shown on a card, through `enqueueCollectors` in `src/recommend/wiring.ts` (at most 120 per page session, priority 1 behind on-screen work), never for a future-dated release. |
| Rate | The pass as 009 (five seconds, one lease, visible tab, the reserve, the first-429 stop). The band unit is interleaved one call in four during the buyers phase for the person's own bands, and follows the fan pages for neighbouring bands, most-neighbouring first; each unit is one `band_details`. A rolling 24-hour cap of `SCHEDULER.bandDailyCap` (300) band calls, counted in the shared scheduler state across passes and tabs; when spent, the band unit is skipped for the rest of the day and the rail says so. Freshness per band: 008's rule, `bandFreshActiveMs` (1 d) when the band released inside `bandActiveWindowMs` (90 d), `bandFreshQuietMs` (7 d) otherwise. Worst case on this account: 300 band calls a day for about three days (own bands), then about 120 a day (refresh of 800 own bands over seven days plus neighbours); lazy buyer lists under 009's existing cap. |
| When it breaks | A `band_details` shape change: the adapter's fixture test fails first; live, three consecutive band shape failures stop the pass as "changed" with 009's line, counted per call kind (`consecutiveShape` becomes a map by unit kind). A 404 or 410, or Bandcamp's 200 with `{ error: true }` (the envelope a dead or unknown band answers with, the 404 fixture): the band gets a tombstone (`gone: true`, re-asked after `bandFreshQuietMs`), never counted toward "changed". A label answer with no `discography`: an empty band record, counted as asked. A malformed or future `release_date`: the entry is kept without a date and never gets a buyer list. Nothing on the page changes: the tab draws whatever the last result holds. |
| Fixtures | `src/host/__fixtures__/band-details.json` (an artist: mixed `item_type`, `artist_name` null, one future date, one malformed date, one entry with a foreign `band_id`, `art_id` 0) and `band-details-label.json` (a label: `artist_name` set, entries whose `band_id` is the artist's, a truncation case past `bandKeep`), both from AC-0's probe, both scanned by `fixtures.test.ts` for identifiers; `band-details-404.json` (the error body). |

## Data and sync

`chrome.storage.local`, zod-validated on read, local-only forever (the `band:` prefix is in the never-sync registry since 009; 006 skips it):

- `band:<bandId>`: 008's shape widened to `v: 2`: `{ v: 2, checkedAt, newestAt: number | null, name: Short, kind: "artist" | "label" | "unknown", gone?: true, evicted?: true, count, releases: Array<{ itemId, type: "a" | "t", title: Short, artist: Short, artId, releasedAt: number | null, bandId }> }`, the last `bandKeep` (20) by release date, newest first, future dates included. `kind` from the probe's tell (AC-0; `unknown` until it is known). Built by `projectBandDetails` (`src/host/band.ts`), which names every field and spreads nothing; 008's hygiene bans apply (`bio`, `sites`, `custom_domain`, `token`, `https?:`, `image_id` as a raw key). Eviction at `bandCap` (2,000) by `checkedAt`, least recent first, or over `bandBudgetBytes` (10 MB): the record collapses to `{ v: 2, checkedAt, evicted: true }`, which the freshness rule honours, so an evicted band is asked again only when its check ages out. A `v: 1` record from 008 (unbuilt) reads as absent.
- **The graph's items record** (`bandpass-graph`, `items`, through `graphWrite.items` as 009): each kept release is written with `title`, `artist`, `artId`, `bandId`, `type`, `id`, `releasedAt`, `supporters: 0` and a new `source: "band"` flag so a card draws with no call and the tab can say "not yet judged" for buyability.
- **Scheduler state** (`src/scheduler/queue.ts` `SchedulerState`): `bandCalls: number[]`, timestamps within the last 24 hours, pruned on write; `recordBandCall(state, now)` beside `recordRun`. Counts only.
- **The pass cursor** `recommend:pass:<fanId>`: gains `bandsDone: number[]` (asked this pass) and `bandPhase: "own" | "neighbours" | "done"`.
- **The result record** `recommend:result:<fanId>`: `v: 2`; each release gains `reason: { form: "band" | "label" | "walk" | "tags", name?: Short(120), fans?: number, items?: number }` beside 009's `neighbours` and `shared`; `score` stays 009's shape and gains `walk: { heldOut, recovered, k } | null`; each fan gains `labels: number`, `bands: number`, `total: number`. A `v: 1` record reads with 009's reasons until the next Generate.
- **The snapshot** (`SnapshotSchema`, worker → offscreen): gains `bandIds: Record<StoryKey, Id>` for the person's owned and wished keys (from `collection.bandIds`), `labels: Record<StoryKey, Id>` and `tags: Record<StoryKey, string[]>` for every key the release cache holds among the person's items and the candidates (one `storage.local.get` of the keys in the hub), `bands: Record<Id, { name: Short, kind, releases: Array<{ key, releasedAt }> }>` for the cached bands, and `followedBands: Id[]` from the feed page's data when the hub has it. Bounded by the existing caps; the hub trims as it trims buyer lists.
- Memory only: the profile (derived per Generate), the neighbour weights, the hold-out sample.
- Config (`src/scheduler/config.ts`): `bandDailyCap` 300, `bandKeep` 20, `bandCap` 2 000, `bandBudgetBytes` 10 MB, `bandFreshActiveMs` 1 d, `bandFreshQuietMs` 7 d, `bandActiveWindowMs` 90 d, `bandInterleave` 4 (one band call in four during the buyers phase); model constants in `src/recommend/model.ts`: `WISH` 0.5 (existing), `LABEL_WEIGHT` 0.5, `TAG_WEIGHT` 0.2, `TOP_PER_BAND` 3, `TOP_PER_LABEL` 3, `TOP_PER_FAN` 3.

Nothing syncs. The registry test (`src/storage/registry.test.ts`) already enumerates `band:`; the hygiene test gains a band pass over the two fixtures (distinctive band and label names, titles) asserting they appear only under `band:` keys and in `bandpass-graph`'s items.

## Permissions

None added. `https://*.bandcamp.com/*` covers `/api/mobile/24/band_details`; no manifest change; a custom domain in an answer is never fetched.

## Interfaces

- `src/host/band.ts` (new adapter): `fetchBandDetails(bandId): Promise<Result<BandDetails>>` through `bandcampFetch` (GET, no crumb); `projectBandDetails(raw, bandId, now): BandDetails | null` (`{ id, name, kind, releases }`, dates parsed as 008's rule: a formatted string in UTC, `null` when unparseable, future kept); shape failures are `{ kind: "shape" }`, a 404 or 410 `{ kind: "http", status }`.
- `src/recommend/bandStore.ts` (new): `getBand(id, now)`, `putBand(details, now)`, `tombstoneBand(id, now)`, `bandFresh(record, now)`, `allBands(now)` (the snapshot's input), `evictBands()`.
- `src/recommend/profile.ts` (new, pure): `bagOf(items, bandIds, labels, tags, weights): Bag` for the person and per fan; `tagFrequency(snapshot)`; `closeness(personBag, fanBag, fanTotal)`.
- `src/recommend/model.ts`: `generate()` gains the band model: `neighbourBands(s, bags)`, `candidates(s, g, neighbours)` (fan pages, cached discographies), `scoreBands(...)` with the label and tag terms and the walk bonus (`threeStep` on the same acc, only for candidates with item neighbours), `diversify(top, caps)`, `reasonOf(candidate)`; `fansFrom` re-ranked by bag overlap; the hold-out by band and label is inlined in `generate()` (for each held purchase, every item of its band and label leaves the profile and the walk's seeds) for both models' scores. `rankStories` (slice 0) unchanged.
- `src/recommend/pass.ts`: `Unit` gains `{ kind: "band"; bandId: number; own: boolean }`; `plan()` interleaves own bands every `bandInterleave`th unit during the buyers phase and queues neighbours after the fan pages; `PassDeps` gains `fetchBand`, `bands: { all, put, tombstone }` (every record read once per run; a put or a tombstone updates the run's map), `scheduler.bandCallsToday()` and `recordBandCall()`; shape counters keyed by unit kind.
- `src/worker/recommend.ts` (the hub): the snapshot's new fields; `finish()` stores `reason`, the fan counts and `score.walk`.
- `src/recommend/wiring.ts`: `reasonText(reason)` for the four forms (singular, clipped by the kit), `story: "fans" | "taste"` per card, the fan line, the status counts and the "Bands last asked" line; the kit's `RecCard` gains `story` and the `reason` prop keeps carrying text; `FanCard.sharedLine` composed as What 7.
- `src/messages.ts`: `SnapshotSchema` and the result's schemas as above; `graphWrite.items[].source`.

## Failure modes

- Daily cap spent: the band unit is skipped; the rail's status line reads "Bands: daily limit reached · resumes in 6 h"; the pass continues with fan pages.
- The band store over budget: eviction to check records; the model sees fewer cached discographies and says so in the counts.
- A discography with no dates: kept without dates; never a buyer list; still a candidate under "all", excluded under Recent.
- The release cache empty for the person's items (a fresh install): the label and tag terms are empty, the status says "labels and tags known for 0 of your items"; the band term alone runs.
- The model worker out of memory: 009's marker and the "Could not build" line; the band fields are trimmed with the buyer lists.
- Forget: `band:` keys removed with the graph; the tab's result stays until the next Generate.

## Edge cases

- A label's discography lists an artist's release whose `band_id` is the artist's: the release is stored under the label's record and its item row carries the artist's `bandId`; both the band and the label term can then score it.
- A band the person owns and follows: asked last among own bands (its releases reach the feed); still a neighbour at full weight.
- A neighbouring band with one release: capped by `TOP_PER_BAND` like any other.
- A tag present on one cached item: normalised weight 1, times `TAG_WEIGHT`; no single tag can beat a band term because the band term of any neighbour is at least one fan's closeness.
- Two candidates tied: by key, deterministic.
- A `band_details` answer over the parse cap (a label with hundreds of entries): the first `bandKeep` entries by the answer's order after sorting by date; the probe records the order.

## Constitution check

DEV-1: one adapter, one store shared with 008, a model change in place, no new surface. DEV-2: the feature spec's "Decided after the reviews" carries every divergence; this spec's ACs are the feature spec's. QUAL-1, QUAL-3: `tasks.md` names the failing test per task. QUAL-4: `docs/usability/010-band-recommendations.md`. SEC-1: names as text nodes through the kit's prop, bounded at parse (`Short`) and at 120 for the reason. BP-1: nothing new on the page but text in 009's root; the pass's boundary catches a thrown call. BP-3: a same-origin GET, no crumb, nothing authenticating stored. BP-4: `src/host/band.ts` with AC-0's fixtures first. BP-5: no manifest change. BP-6: the egress test's identifiers widened; records carry counts and times. BP-8: the daily cap in the shared scheduler state; the pass in the page under the lease. BP-9: the kit's faces and tokens; the supporters count moved to the UI face.
