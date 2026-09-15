# 010 Band-level recommendations, tasks

Ordered. Each task names the failing test it starts with (QUAL-3), the acceptance criteria it serves and the principles it satisfies. Tracks: **Host page** (adapter, store, pass, tab), **Background** (worker hub), **Offscreen** (model), **Docs on main**. Worktree `../bandpass_extension-band-recs`, branch `feat/band-recs`; the lead applies the diff on main and commits there.

## Setup

- [x] **S1** Config. Test: `config.test.ts` expects `bandDailyCap` 300, `bandKeep` 20, `bandCap` 2 000, `bandBudgetBytes` 10 MB, `bandFreshActiveMs` 1 d, `bandFreshQuietMs` 7 d, `bandActiveWindowMs` 90 d, `bandInterleave` 4. AC-4, AC-5. DEV-1.
- [x] **S2** Schemas. Test: `messages.test.ts` round-trips a snapshot with `bandIds`, `labels`, `tags`, `bands`, `followedBands` and rejects a band record with a non-integer id, a bad kind, an unbounded name or a release key off `^[at]\d{1,16}$`; a `graphWrite.items[].source` of `"band"` parses. AC-14. SEC-1.

## Host page: probe, fixtures and adapter (BP-4)

- [x] **H0** The probe (AC-0, blocks H1). Live, read-only, through Claude in Chrome from a Bandcamp tab: `band_details` for one artist and one label; record in `research/following/FOLLOWING_REFERENCE.md` on main: a label's `discography` presence, whose `band_id` an entry carries, `artists[]`, the discography's order, the largest answer's size. Cut `band-details.json`, `band-details-label.json`, `band-details-404.json`. Test: `fixtures.test.ts` fails on the three missing files and passes the identifiers gate once they exist. AC-0, AC-11.
- [x] **H1** Band adapter. Tests: `band.test.ts` projects the artist fixture (twenty newest by date, `artist_name` null → the band's name, an unknown `item_type` dropped and counted, a malformed date → `null`, a future date kept, a foreign `band_id` kept on the entry, `art_id` 0 → 0), the label fixture (`artist_name` set, truncation at `bandKeep`), a 404 → `{ kind: "http", status: 404 }`, a shape change → `{ kind: "shape" }`; the projection carries no `bio`, `sites`, `location`, `merch`, `shows`, `bandcamp_url` or image id but `art_id` (a key sweep). AC-5, AC-11. BP-4, BP-6.
- [x] **H2** Band store. Tests: `bandStore.test.ts` round-trips a record, reads a `v: 1` as absent, applies the two freshness windows, tombstones a 404, evicts at the cap and the byte budget to a check record honoured by freshness, `allBands` skips tombstones and check records. AC-5, AC-10. DATA-1.
- [x] **H3** Registry and hygiene. Tests: `registry.test.ts` still enumerates `band:`; `storage-hygiene.test.ts` gains the band pass over the two fixtures (names and titles appear only under `band:` keys and in the graph's items); `egress.test.ts`'s banned identifiers grow by `band`, `bandName`, `label`, `labelName`, `tag`, `reason`, `name`. AC-10, AC-12. BP-6.

## Host page: the pass

- [x] **P1** The daily cap. Tests: `queue.test.ts` `recordBandCall` prunes to 24 hours and `bandCallsToday` counts; `pass.test.ts` skips the band unit at 300 and reports `bandsCapped`. AC-4. BP-8.
- [x] **P2** The band phase. Tests: `pass.test.ts` interleaves one own-band unit in four during the buyers phase, unfollowed own bands before followed, neighbours after the fan pages most-neighbouring first, a fresh band skipped, a tombstoned band skipped until it ages, `bandsDone` in the cursor across a resumed pass. AC-4, AC-9 (of 009). Background-work defaults.
- [x] **P3** Per-kind shape counters. Tests: `pass.test.ts` three band shape failures stop the pass as "changed" while fan pages keep succeeding; a fan-page failure between them does not reset the band counter; a 404 tombstones and never counts. AC-11. BP-4.
- [x] **P4** Items from discographies. Tests: `pass.test.ts` a stored band writes its releases to `graph.write.items` with `source: "band"`, `supporters: 0`, the artist from `artist_name` else the band's name. AC-5. AC-6 (of 009).

## Background: the hub

- [x] **B1** The snapshot. Tests: `worker/recommend.test.ts` the snapshot carries `bandIds` from the collection summary, `labels` and `tags` from the release cache for owned, wished and candidate keys (one `storage.local.get`), `bands` from the band store, `followedBands` from the page when given; sizes trimmed with the buyer lists. AC-1, AC-14.
- [x] **B2** The result. Tests: `worker/recommend.test.ts` `finish()` stores each release's `reason` and each fan's `labels`, `bands`, `total`, and `score.walk`; a `v: 1` record reads with 009's reasons. AC-7, AC-8. QUAL-1.

## Offscreen: the model (pure, in `src/recommend/`)

- [x] **M1** Profile and bags. Tests: `profile.test.ts` the person's bag (owned 1, wished 0.5, no recency; a label at half; a tag at a fifth normalised over the cached subset; an uncached key contributes its band only); a fan's bag from their page; `closeness` discounted by collection size. AC-1. QUAL-3.
- [x] **M2** Neighbours. Test: `model.test.ts` on the named synthetic graph (three fans, six bands): the asserted order; the size discount; Taste strengthens it. AC-2, AC-9.
- [x] **M3** Candidates and the score. Tests: `model.test.ts` candidates from fan pages and cached discographies; owned, wished and negatives excluded; Recent and Seed applied; the label and tag terms at their weights; the walk bonus only where item neighbours exist; a tie broken by key. AC-4 (sources), AC-9.
- [x] **M4** Variety. Test: `model.test.ts` no band, label or fan page over three in the top twenty; the band cap wins; the fill deterministic. AC-6.
- [x] **M5** Reasons. Test: `model.test.ts` the form chosen in order (band, label, walk, tags), the counts, singular forms, a name bounded at 120. AC-7.
- [x] **M6** Fans by overlap. Test: `model.test.ts` fans ranked by bag overlap discounted by size, with `labels`, `bands`, `total`; a fan with neither excluded. What 7. Supersedes 009's AC-8.
- [x] **M7** The hold-out. Tests: `model.test.ts` `holdOutByBand` removes every item of the held-out purchase's band and label from the profile for the score pass; both models scored on the same sample; the sample never in the result. AC-8.
- [~] **M8** The sparse case (done) and the real snapshot (deferred: the recorded snapshot needs an export from the person's graph; see Open after the build). Tests: `model.test.ts` the ten-item fixture snapshot with one cached discography yields twenty with reasons; the recorded 2026-09-14 snapshot (counts and keys, cut into `src/recommend/__fixtures__/snapshot-2026-09-14.json` with names replaced) draws its top twenty from at least eight bands and five fans. AC-3.

## Host page: the tab

- [x] **T1** Reason text and the story line. Tests: `recommend/kit.test.tsx` the four forms render as text nodes through `reason`, the name clipped with the full name as the accessible name, the count never clipped, the story line "Close to what you buy." on a tag-only card with no supporters note and no thumbs; `wiring.test.ts` composes each form from a result reason. AC-7. SEC-1, BP-9.
- [x] **T2** The fan line. Test: `kit.test.tsx` "6 of your labels and 14 of your bands · 3,918 items", the zero term dropped. What 7.
- [x] **T3** Status. Tests: `wiring.test.ts` the counts row with bands and labels, "Bands last asked 2 h ago", "No band asked yet · reasons improve after the next pass" before the first, the phase line "asking discographies · 12 of 300", "Bands: daily limit reached · resumes in 6 h". AC-13.
- [x] **T4** Buyability unknown. Test: `wiring.test.ts` a band-sourced card with no release call yet is kept by the purchasable filter and reads "not yet judged". AC-5.
- [~] **T5** Kit contracts (done) and the design log (on main, with D1 to D3). `Recommend.d.ts`'s example strings; one entry in `design/decisions.md` (on main) with **Design system impact**. AC-15.

## Docs on main (separate commits)

- [ ] **D1** `docs/store/privacy.md` and the gist: the graph also holds buyers of releases by bands the model reached; `research/fan/FAN_REFERENCE.md`'s boundary line. AC-16.
- [ ] **D2** `docs/tech/decisions.md`: the band model, the daily cap, the shared band store and its freshness, the dual run's expiry.
- [ ] **D3** `docs/specs/README.md` item 10; `CLAUDE.md` Status.

## Reviews and usability

- [x] **R1** The four reviews (2026-09-14): resolved Forget and eviction, the error envelope and the optional discography, the spread max, one band read per run, no buyer list for a future date, the form by the term that scored, fans needing band or label overlap, distinct tag items, the copy (band-form fans "buy from them", the fan line's verb, grouped counts, the leading capital, the cap line from the oldest call, "Tracks and price load when played", no header on a tags-only card, the note's alignment), the fixture cases; deferred as listed under Open after the build.
- [ ] **U1** `docs/usability/010-band-recommendations.md`, five scenarios, run with `/usability-test` before close. QUAL-4.

## Open after the build

- From the build reviews (2026-09-14): the pass's neighbour order comes from the hub's proxy (fans' shared counts over their items' bands), not the model's `neighbourBands` list, which is computed and dropped; the fan-page interleave in `pass.ts` is a literal beside `bandInterleave`; `bandStore.readAll` falls back to `storage.local.get(null)` on Chrome below 130 (as the collectors store does); "on <label>" renders only when the label also sells (its own band id in the store), since labels are never called by `label_id`.
- M8's second half: a recorded snapshot of the person's graph (counts and keys, names replaced) cut into `src/recommend/__fixtures__/`, and the diversity assertion on it (AC-3). Needs an export path from the worker.

- The dual run's expiry: the next spec after the person's call on the walk.
- Discover by tag as a source.
- 008's follow list, which would make "own bands not followed" exact instead of the feed page's partial map.
