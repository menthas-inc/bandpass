# 020 Like this on the server, impl-spec

The how for `feature-spec.md`. Grounded in 006's server (`server/`, one `node:http` process with `node:sqlite` on a Railway volume, a nightly child that rebuilds the dataset) and 019's tab (`src/recommend/`, `src/host/search.ts`, `src/host/supporters.ts`).

## Surfaces and tracks

| Track | Slice | What changes |
| --- | --- | --- |
| **ML (offline)** | A | `ml/research/like/server_check.py`: AC-0. Writes `docs/specs/020-like-this-server/AC-0.md`. |
| **Server, nightly** | A | One new script, `ml/dataset/like_index.py` (that folder is already copied into the image; `ml/service/` is not), run last by `ml/service/nightly-server.sh`. It writes `<DATA>/like/index.db`, taking titles from the words part 021 adds to the dataset's parse (one catalogue for both specs, the person's call 2026-11-19). |
| **Server, request** | A | `server/like.mjs` (the ask) and one route in `server/main.mjs`, `POST /like`. |
| **Background** | A | `likeBody` in `src/sync/client.ts` and the POST beside `ServerLists.get` in `src/sync/lists.ts`; `src/worker/recommend.ts` chooses the server for a connected fan and cuts the answer to the list. |
| **Host page** | A | `src/recommend/wiring.ts` and `src/feed/wiring.ts`: the thin-seed read, the status sentences, the button, the seed line's suffix. No new selector or endpoint. |
| **Android** | B | `sync/Sync.kt` (`Wire`, `Server.like`), `bandcamp/Search.kt` (two fields), `bandcamp/Collectors.kt` (a page cap), the share target, the action on rows; the list screen is 021's. |

## Host page dependencies

Nothing new is read from bandcamp.com. Everything below exists; this spec changes how often it is called.

| Field | |
| --- | --- |
| Pages | The feed page (`/<fan>/feed`), where the Like this tab lives (019). |
| Selectors | None added. |
| Endpoints | **Search** (`src/host/search.ts`, fixture `research/search/`): the person's press, up to three calls (title, title and artist, artist), as 019's `lookupSeed`. **Buyer list** (`fetchCollectors` in `src/host/supporters.ts`, the `initial` call with `thumbs_count: 500`): the person's press on a thin seed, called with `pageCap: 1`; fields used: the fan ids only. **Discography** (`band_details`, `src/host/band.ts`): an artist or label the graph does not know, one call under 010's daily band cap. The per-card release and supporter loads are 019's, unchanged (`enqueueRelease`, `enqueueCollectors`, 120 a page session, background priority). |
| Page data | None. |
| Rate | Per press, connected: at most 3 search + 1 discography + 3 buyer lists = 7, each through the shared scheduler at the press priority (its interval, hourly budget and backoff, `docs/tech/decisions.md`). A release seed the server knows: the lookup only. Phone: 0 from a row, at most 3 + 1 from a shared link, through `Pacer` at `Pace.Press`. No background task is added. |
| When it breaks | Search of another shape: 019's sentence, caught by `src/host/search.test.ts`. A buyer list of another shape: "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."; `src/host/supporters.test.ts` catches it first. A seed the server knows needs neither after the lookup. |

## Data and sync

**The night's index.** `<DATA>/like/index.db`, one SQLite file, written under another name with `journal_mode = delete`, closed, then renamed, so the file a reader opens is whole and needs no side files:

```
ent(id integer primary key, type text, item integer, title text, artist text, band integer, label integer, art integer, released integer, fans integer, unique(type, item))
buys(ent integer, fan integer, at integer, primary key(ent, fan)) without rowid -- who bought it, and when
owns(fan integer, ent integer, at integer, primary key(fan, ent)) without rowid -- what a fan bought, with the purchase day
track(id integer primary key, ent integer)                                      -- a track's album
meta(built_at integer, version text, fans integer)
```

- `ent.id` is the index's own number; `(type, item)` is Bandcamp's identity, so a track that stands for itself never collides with an album of the same number. An entity is the dataset's folded one (`albums.parquet`'s `ent_type`, `ent_id`; `tracks.parquet` for the fold).
- The rows walked are the rows `albums.parquet` counts: `collection.parquet` with a purchase date, the person's own rows left out, so `ent.fans` in the popularity penalty is the count of the rows in `buys`.
- **Titles come from 021's words part**, not from a catalogue of this spec's own (the person, 2026-11-19: one catalogue, and the words may come from fans' collection rows, kept by album and never beside a fan id). 021 adds `parts/words/cNNNNNN.parquet` to the dataset's parse (`rid, album_id, band_id, title, artist, art_id, track_id, src`); the index step reads `<DATA>/dataset/parts/words` and keeps the row with the highest `rid` for each album, a release's own answer before a fan page's, as 021's join does. So this step parses no archive body, and 021's server tasks (S1 to S3) come before T1.
- An album the archive knows only through purchases of its tracks takes its title from those rows' `album_title`, its artist from `band_name` and its art from the track's. An entity with no title after that is left out of answers: a card with no title is not drawn.
- About 26 M rows twice: an estimated 0.8 to 1 GB, twice that for the moment a new file sits beside the old one, on a 50 GB volume. Minutes and bytes are measured before the step joins the night (AC-7b).
- The step runs **last** in `nightly-server.sh`, after the scenes and the release cleanup: the script stops at the first failure, so a failing index must not cost the night its lists. It then marks the night failed in the job status, which is how anyone hears of it; the old index stays.

**The request keeps nothing.** No table, no file, no cache. In memory, for the life of the process: one in-flight flag per fan, and a per-fan count of buyers-supplied requests for the UTC day. `shortcut:` those counts are lost on a restart; move them to `state.db` if the daily limit is ever seen to matter.

**On the device.** 019's own record, `recommend:like:<fanId>` (`LikeRecordSchema`, never-sync), gains two optional fields on a record: `source: "server" | "browser"` and the server night's date. A release entry's inline `item` (which `ReleaseEntry` already has: type, id, band, art, title, artist, supporters) is filled from the answer, `supporters` from the archive's buyer count as a floor the card's own supporter load raises; its reason gains the form `{ form: "bought", fans: k, of: n }`, or `{ form: "bought" }` with no number for a buyers-supplied list. Both schemas are loose objects, so no version changes and kept 019 records still read. Nothing else is stored. Never sent: the pasted address, titles, the person's collection, wishlist, feed and hidden list, cookies and crumbs. Sent: the seed's ids and, for a thin seed, fan ids from its public buyer list (feature spec AC-10, which amends 019 AC-17 and 006's Never-sent list for this route).

**The registry.** `src/storage/registry.ts` needs no new key. The request's field list joins 006's body test (`{ seeds, buyers }` and nothing else).

## Permissions

None added. The development manifest already names the server's origin (006); the store manifest is unchanged and `scripts/check-manifest.mjs` still guards it. Android holds `INTERNET`. The share target is an `ACTION_SEND` filter for `text/plain` on the main activity: a manifest entry, not a permission, and deliberately not an `ACTION_VIEW` filter for Bandcamp's links.

## Interfaces

**`POST /like`** (fan token, 64 KB; its own 30-a-minute counter per fan, apart from the lists' reads; like every POST it also counts toward the fan's 60 writes a minute):

```
request   { "seeds": [["a", 123], ["t", 456]], "buyers": [11, 22, …] }      seeds 1 to 20; buyers absent or 1 to 200
answer    { "built_at": 1795046400, "version": "like@020.1", "known": 37, "looked": 37, "thin": false,
            "items": [{ "type": "a", "id": 9, "title": "…", "artist": "…", "band": 5, "label": 3, "art": 77, "released": 1790000000, "fans": 412, "score": 0.41, "k": 6 }, …] }
thin      { "built_at": …, "version": …, "known": 4, "looked": 0, "thin": true, "items": [] }
```

- `400` a body outside the limits, naming the field; `401` the token; `404` no finished night (`{ "error": "none" }`); `409` a request already in flight for the fan; `429` the minute or the day; `503` the server's own deadline of four seconds, a second inside the device's five so the refusal arrives. The device maps them to AC-14's sentences: 401 → not connected; 429 → too many; 404 → no data yet; 409 → already running; everything else and no answer → did not answer.
- An answer is always the whole walk of the sampled fans. The clock never shortens a list; it only refuses.
- The server drops the seed's own entities. Dropping the rest of a band or a label is the device's (AC-8), from `band` and `label` on each item.
- With `buyers`, items carry no `k`, and only albums at least three of the walked fans bought.
- Log line, as every route: `POST /like 200 412ms fan=… known=37 looked=37 items=500`. Never an id from the body.

**The ask, `server/like.mjs`.** `new Like(path)` opens the index read-only and opens it again when the file's inode has changed (a new night). `ask({ seeds, buyers }, { deadline, closed })` takes the handle and its prepared statements once at entry and uses them to the end, so a night landing mid-walk changes nothing for it:

1. Fold track seeds to their album through `track`; a track the index does not know there stays as itself.
2. The seed's own fans: `buys` for each seed entity, unioned; `known` is their number. Twenty or more: `buyers` is ignored. Under twenty with `buyers`: if twenty or more of the supplied ids have rows in `owns`, the walk is from those as a set (step 6's floor, no counts); otherwise they are left aside.
3. Under five fans to walk from: no list. Under twenty of the seed's own: the answer is flagged `thin` whether or not it carries a list.
4. Over 2,000 fans: the 2,000 who bought the seed most recently (`buys.at`). No hash; the same all night.
5. For each fan, their newest 2,000 rows of `owns`; accumulate per entity by AC-1's ranker: each purchase weighs `exp(-age / 365 days)`, a fan's weights are divided by the square root of their sum and by the square root of the number of fans, and an entity's total is divided by `fans(ent) ^ 0.2` (the person kept 019's penalty). **Fifty fans a slice, then `setImmediate`**: the route is awaited, so syncs and the health check are answered between slices. Each slice checks the deadline and whether the response has closed, and stops with `503` or with nothing to send.
6. Drop the seeds; for a supplied walk drop entities fewer than three of the fans bought; take the top 500; join `ent` for the card fields; leave out any with no title.

Both bounds are fixed numbers, so the same seed gives the same list all night. At about 130 purchases a fan the worst walk reads some 260,000 rows and holds one map of at most a few hundred thousand numbers: tens of megabytes for the moment of one request, one request a fan.

`shortcut:` the walk runs on the server's one thread in slices; a worker thread if the measured p95 of the other routes moves while a walk runs.

**Extension messages** (`src/messages.ts`). No new message type. `like` (feed → worker) gains `buyers?: number[]` (at most 200 positive integers) and `source?: "browser"` for AC-14's button; `likeState`'s `reason` gains the fixed codes `server-away`, `not-connected`, `too-many`, `no-data`, `busy`, `thin` (the page owns the sentences; a code, never the server's words). A second `like` carrying `buyers` follows a `thin`.

**Client.** `likeBody(seeds, buyers)` sits in `src/sync/client.ts` beside `heardBody`, which is what puts it under 006's test that a body is its named fields and nothing else. The POST sits in `src/sync/lists.ts` beside `ServerLists.get`, which already reads the token, omits credentials, refuses redirects and maps statuses; new there are a five-second `AbortSignal`, the answer's zod schema (at most 500 items, ids positive integers, `title` and `artist` at most 300 characters, `version` matching `/^like@[0-9.]{1,12}$/`) and the status-to-code map.

**Worker** (`src/worker/recommend.ts`). `HubDeps` gains `likeServer?(fanId, seeds, buyers?)`, wired in `entrypoints/background.ts` beside `fetchLocal`. `like()`: connected and not `source: "browser"` → the server; otherwise 019's walk as it is. `finishLike` is split in two: turning entries into the kept record, which both paths share, and filling each entry's `item`, which the browser path does through `catalogue()` as today and the server path does straight from the answer, with no store read per entry. Between the answer and the record the worker does AC-11's cut, in this order: drop the seed's band or label for a band or label seed; drop what the person owns (the collection cache) and what they hid (`readNegatives`); page by three per band and three per label with the helper `model.ts` already has for it (`perBand`, `perLabel`, exported, not written twice); keep 200. The page still hides what becomes owned or hidden later, as it does for every list.

A 401 is handed to the sync's own refusal (one method on the `Sync` class, which is the only writer of `sync:state`): quiet for this browser session, as 006 AC-10. The like path reads the standing and never writes it.

**Page** (`src/recommend/wiring.ts`, `src/feed/wiring.ts`). On `thin`, the read is the one 019 already has: `readForSeed`'s resolution of a seed to the releases whose lists to read (the release itself, or a band's or label's three newest, with the discography under the band cap and its sentences) and `PassDeps.collectors.fetch` (`src/recommend/collect.ts`), which is `fetchCollectors` with `pageCap: 1` under the shared lease, kept thirty days. The page takes the first 200 fan ids and sends `like` again with them; it does not go on to read fan pages. One fix rides along: `putCollectors` overwrites whatever is kept, so a one-page read must not replace a longer list already held; the longer one stays. The rest is copy: AC-14's and AC-17's sentences from the codes, the button in the status line, the seed line's suffix and "Built here, not on the server." from the record's `source`, and the column showing the status while a press runs.

**Phone (slice B).** `Wire.likeBody` / `Wire.likePage` and `Server.like` in `sync/Sync.kt`, checked against `tests/fixtures/phone-wire.json` on both sides as playlists are. `Search.kt` keeps `item_url_root` and `item_url_path` (two nullable fields on its raw class) with a fixture, and matches a shared link by host and path through the same normalising the extension's `addressOf` does (absolute paths and artists' own domains are the traps, `research/search/SEARCH_REFERENCE.md`). `Collectors.fetch` is called with one page. The action and the list screen sit on 021's list; this spec adds the entry points and the heading.

## Failure modes

| Failure | What happens |
| --- | --- |
| The server unreachable, 5xx, or five seconds gone | "The server did not answer." with the button; the previous list stays. |
| 401 | "This device is no longer connected. Check Sync on the options page."; the sync goes quiet (006 AC-10). |
| 429 | "Too many requests just now. Try again in a minute." |
| 409 | "A Find similar is already running." |
| 404 | "No data yet. The server builds it overnight." |
| An answer of another shape | Treated as no answer; a debug line with counts. |
| The night fails, or the index step fails | The old `index.db` stays; `built_at` ages and "Last built …" shows after three days. |
| The index is replaced during a walk | The open handle keeps the old file until the walk ends; the next ask opens the new one. |
| Bandcamp slows or changes the buyer list or search | 019's lines; a known seed still answers once resolved. |
| The worker is restarted mid-ask | Nothing was held; the page's own timer lands on "The server did not answer." |

## Edge cases

- A seed that is itself in the top of its own walk is dropped, with every album in the seed set.
- A track seed whose album the archive does not know walks as itself and is usually thin.
- A band seed whose twenty newest releases have fewer than twenty buyers between them is flagged; the device reads three buyer lists, not twenty.
- A buyers-supplied request where the archive knows the seed after all (the device's record was older than the night): the server ignores `buyers` when `known` is twenty or more, and answers with counts.
- A seed with five to nineteen known buyers answers twice: a list at once, flagged, and after the buyer-list read either a set walk (twenty or more supplied fans known, no counts) or the same list again. The page draws the first while the read runs only if the read fails; otherwise it waits for the second, so the list does not change under the reader.
- The same fan pressing twice quickly: the second gets 409 and its sentence; the first lands.
- A list entirely owned or hidden after the device's filter: 019's sentence; the record is not written.
- Disconnect mid-ask: the answer is dropped (the sync's generation counter, as the lists use).

## Cost

006's table gains one row, to be replaced by the measurement AC-7b asks for: the index step (minutes of a night that already runs, longer on its first), 1 to 2 GB of volume (cents a month), and a press costing tenths of a second of one core. Resident: SQLite's page cache, capped by `pragma cache_size` at 64 MB; per request, the walk's map, tens of megabytes, freed when it answers.

## Reuse and skips

| Piece | Rung | |
| --- | --- | --- |
| The ranker | already here | `ml/lib/baselines.py` and 019's `walkFrom` are the reference; the server's is the same arithmetic over SQL rows. |
| The index | platform | SQLite, which the server already opens; no vector store, no matrix, no second service. |
| The route, auth, limits, log line | already here | `ROUTES`, `Minute`, `Refused` in `server/main.mjs`. |
| The client | already here | `likeBody` in `src/sync/client.ts`; the POST in `src/sync/lists.ts` beside `ServerLists.get`. No new module. |
| The record and the cards | already here | `LikeRecordSchema` and `ReleaseEntry.item`; `finishLike`, split; 019's wiring. |
| The band and label caps | already here | `perBand` / `perLabel` in `src/recommend/model.ts`, exported. |
| The thin read | already here | `readForSeed`'s resolution and `PassDeps.collectors.fetch` under the lease. |
| The titles | already here (021) | `parts/words`, written by the dataset's parse for 021's list; read, not rebuilt. |
| `like_index.py` | new | The one new script: parquet in, one SQLite file out. |

Left out on purpose: a worker thread (the slices; see the shortcut), a cache of answers (AC-7), a precomputed neighbour table, a queue of thin seeds for the crawl, persisted daily counts, any setting for the source.

## Not verified here

- The index's size and build time, and the p95 of a walk for a seed with tens of thousands of buyers.
- That a sliced walk on the main thread leaves `/health` and the syncs unaffected under a real press.
- How many albums end with no title (known only through an id on another row).
- The phone's search answer carrying `item_url_root` and `item_url_path` (the extension's does).

## Build order

1. AC-0 and AC-1 on the Mac: independent of everything, and they settle the ranker.
2. 021's words part (its S1 to S3), then the index step, run by hand on a copy: size and minutes measured before it joins the night.
3. `server/like.mjs` and the route; p95 per bucket measured with `/health` polled alongside.
4. `likeBody`, the POST, then the worker's server path with the `finishLike` split and the cut.
5. The page: codes to sentences, the button, the thin re-ask.
6. The phone, after 021.

## Constitution check

| Principle | | |
| --- | --- | --- |
| BP-1 | applies | No new drawing on the host page; failures end in the tab's status line. |
| Background work | applies | No background task; press-priority calls under the shared scheduler, seven at most. |
| BP-3 | applies | Ids only leave; buyer ids are held for one request; the answer is albums; the supplied path answers as a set with a floor of three and no counts. |
| BP-4 | applies | Existing adapters; the phone's search adapter gains two fields with a fixture. |
| BP-5 | applies | No permission added. |
| BP-6 | applies | The route's log carries counts; a test greps the log, the volume and the answer for request ids. |
| BP-7 | applies | The previous list stays; the browser's own walk is one press away. |
| BP-8 | applies | No state in the worker's memory that has to survive. |
| SEC-1, SEC-2 | apply | The answer through a schema, drawn as text; the route behind the fan token and its limits. |
| QUAL-1, QUAL-3 | apply | AC-0 is measured; every task names its failing test first. |
