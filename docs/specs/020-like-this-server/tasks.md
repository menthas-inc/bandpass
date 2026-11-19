# 020 Like this on the server, tasks

Ordered; slice A ships alone, slice B waits for 021. Every task starts with the test named, run red first (QUAL-3). Server tests run with `node --test`, the index step's with the dataset's own Python test, extension tests with `pnpm test`, Android with the unit test task. Status: planned 2026-11-19, nothing built.

## Slice A · ML (offline)

- [ ] **T0 · The comparison.** `ml/research/like/server_check.py` with a `--self-check` on a toy graph first (a seed whose co-buyers' other album must rank first under every candidate; the twenty-newest condition must see fewer fans than the all-buyers one). Then the run on the newest dataset: the conditions of AC-0, 2,000 cases in each of the three buckets, paired bootstrap, the resolvable difference beside each bucket. Writes `docs/specs/020-like-this-server/AC-0.md` with the numbers, the ranker chosen by AC-1's rule and the server-against-browser difference. **Stop and show the person before T1.** Never touches `ml/service` or the crawl's data except to read the dataset. *(AC-0, AC-1; QUAL-1)*

## Slice A · Server, nightly

- [ ] **T1 · The catalogue.** Test first (`ml/dataset/test_like_index.py`): from a small archive fixture, an item's newest title, artist and art id are kept; a second run reads only responses above the first run's last id; an album seen only as a track's `album_title` gets that title and the track's art; a body that is not a fan page is skipped. Then `like_index.py catalogue` over `archive.db` into `<DATA>/like/catalogue.db`. *(AC-2)*
- [ ] **T2 · The index.** Test first: from a small release, `buys` and `owns` hold the dated, non-person purchases and nothing private; `ent.fans` equals the count of its `buys` rows; a track folds to its album and an albumless track stands as itself without colliding with an album of the same number; the file is complete with no `-wal` beside it; a failing build leaves the previous file in place. Then `like_index.py index`. *(AC-2, AC-5, AC-6)*
- [ ] **T3 · In the night, measured.** Run both by hand on a full copy first and write minutes and bytes into the impl-spec's Cost; then the last line of `ml/service/nightly-server.sh`, after the scenes and the release cleanup. Check: the image holds `ml/dataset/like_index.py` (the build's own step imports it). *(AC-6, AC-7b)*

## Slice A · Server, request

- [ ] **T4 · The walk.** Tests first (`server/like.test.mjs`, an index built in memory): a known seed returns its co-bought albums in the chosen ranker's order with `k` and `looked`; the seed's own entities are never in the list; a track seed folds; under twenty fans answers `thin` with no items; a seed with more than 2,000 fans gives the same list twice and differs between two nights; an entity with no title is left out; a deadline already passed refuses and returns no partial list. Then `server/like.mjs`. *(AC-2 to AC-5)*
- [ ] **T5 · Supplied buyers answer only as a set.** Tests first: with `buyers`, items carry no `k`; an album fewer than three of the walked fans bought is absent; two asks differing by one supplied fan cannot be told apart by any count; fewer than twenty known supplied fans is `thin`; `buyers` is ignored when the index already knows twenty of the seed's own. *(AC-9; BP-3)*
- [ ] **T6 · The route and its limits.** Tests first (`server/main.test.mjs`): `POST /like` needs the fan token; a body over 64 KB, 21 seeds, 201 buyers, a non-integer id are each refused whole with the field named and no value echoed; a second request while one is in flight gets 409; the 31st in a minute and the 101st supplied request in a day get 429; no index gives 404; other fans' requests and `/health` are answered while a slow walk runs. *(AC-7a, AC-7b)*
- [ ] **T7 · No record.** Test first: after a request with distinctive seed and buyer ids, none of them appears in the captured log, in any file under the data directory, or in the answer outside the list; a thrown error logs a code and nothing of the body. *(AC-7; BP-6)*
- [ ] **T8 · Deployed and measured.** p95 for a seed in each bucket with `/health` polled alongside, and the revised bill, written over 006's cost table. *(AC-7b)*

## Slice A · Background

- [ ] **T9 · The body and the call.** Tests first (`src/sync/sync.test.ts`, `tests/sync-server.test.ts` against the real route): `likeBody` is `{ seeds, buyers }` and nothing else, and refuses more than 20 seeds or 200 buyers; the answer passes its schema or is no answer (501 items, a string id, a version of another shape, a title over 300 characters); 401, 404, 409, 429, 503 and a five-second silence map to their codes; nothing is sent with no token. *(AC-10, AC-13, AC-14)*
- [ ] **T10 · The worker's server path.** Tests first (`src/worker/recommend.test.ts`): a connected fan's `like` asks the server and never the offscreen model; an unconnected one runs 019 untouched; `source: "browser"` runs 019's walk with no read; the record's entries carry `item` from the answer with no store read per entry, `source: "server"` and the night's date; a 401 goes through the sync's own refusal and `sync:state`'s cursors are unchanged. *(AC-12, AC-14, AC-20, AC-21)*
- [ ] **T11 · The cut.** Tests first: a band seed's own band is dropped; owned and hidden are dropped before paging; three per band and three per label per page of twenty, by the helper `model.ts` exports; 200 kept; nothing left gives the "already yours or hidden" code and writes no record. *(AC-8, AC-11)*

## Slice A · Host page

- [ ] **T12 · The thin re-ask.** Tests first (`src/recommend/wiring.test.ts`, `src/recommend/likeRead.test.ts`): on `thin` one buyer-list call for a release (the album's for a folded track), three for a band, none for a seed whose list is cached; the first 200 ids go up in a second `like`; no fan page is requested; a one-page read never replaces a longer list already kept; still thin says the "not enough fans" sentence and keeps the previous list. *(AC-9, AC-15)*
- [ ] **T13 · The sentences, the button and the lines.** Tests first: each code draws its own sentence once in the live region; the button follows the sentence (not for `busy`), runs the browser's walk, replaces the sentence and moves focus to Find similar; the content column shows the status during a press and a seeded tab opens on "Finding similar…"; the reason reads "k of n fans…" or the plain form; the seed line's suffix and "Built here, not on the server." survive a reload; "Last built …" only past three days. *(AC-14, AC-16 to AC-19)*
- [ ] **T14 · Reviews and the live pass.** Code, security, UX and host-page reviews folded in; then S1 to S5 of `docs/usability/020-like-this-server.md` on the live page; one entry in `design/decisions.md` for the new sentences and the button. *(QUAL-4)*

## Slice B · Android (after 021)

- [ ] **T15 · The wire.** Tests first: `Wire.likeBody` and `Wire.likePage` against `tests/fixtures/phone-wire.json`, which the server's test also takes and answers; an answer of another shape is no answer. *(AC-13, AC-22)*
- [ ] **T16 · A shared or pasted link.** Tests first: the search adapter keeps the result's own address (a fixture) and accepts only a host-and-path match; shared text over 2 KB is cut, text that is no release, artist or label says the sentence without repeating it; the manifest takes `ACTION_SEND` text and no view filter for Bandcamp's links. *(AC-23)*
- [ ] **T17 · The action and the thin read.** Tests first: the long-press sheet and the player's sheet offer Like this with a token and not without; a thin seed makes one buyer-list call through the pacer and asks again; the heading reads "Like <title> by <artist>" and takes focus; the server away shows the line with Retry over the last list. *(AC-22, AC-24 to AC-26)*
- [ ] **T18 · Reviews and S6 on the phone.** *(QUAL-4)*
