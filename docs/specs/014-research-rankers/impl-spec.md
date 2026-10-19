# 014 What the research recommends, impl-spec

The how for `feature-spec.md`. Every number is from `ml/research/FINAL.md` (main checkout, not in git), hypotheses 1 and 2 and the online-tests table; the r\* rule is `ml/research/r2/tracks/tracks.py` (`within`, ranker `rstar`).

## Surfaces and tracks

- **Background** (the model worker and the hub): the walk lists, the fused order, the coin slots and the track buyers in the model; the result record, the Build log and the impressions log in the hub.
- **Host page** (the feed tab's recommendations): the New to me list, the lead track, the impressions sent to the worker.
- **Options page** (development build only): a Shown column.
- Popup, side panel, server: none.

## Host page dependencies

| Field | What |
| --- | --- |
| Pages | `bandcamp.com/<fan>/feed` with the Recommendations tab, as 009. |
| Selectors | None new. |
| Endpoints | None new. `tralbum_details` (already called by the release enrichment, `src/host/release.ts`) is now also read for `featured_track_id`; fixture `src/host/__fixtures__/tralbum-details.json` (its featured track is track 2), reference `research/feed/FEED_REFERENCE.md`. `src/host/streams.ts` already reads the same field at play; the release projection reads it so the card can choose before play. |
| Page data | None. |
| Rate | Unchanged. The coin slot shows 012's own album at a position, drawn from 012's top two hundred, so it is about as likely to be cached as the album it replaces; the release and buyer-list asks stay under 009's 120 per page session. The release cache's projection version is **not** bumped: entries written before 014 lack the featured id and lead with track 1 (or the fans' buys) until their normal refresh, rather than every entry refetched at once. |
| When it breaks | `featured_track_id` absent, null, on a track, or not one of the album's tracks: the lead falls to the fans' buys, then track 1 (`release.test.ts`, `wiring.test.ts`). |

## Data and sync

| Store | Shape | Writer | Cap |
| --- | --- | --- | --- |
| `recommend:result:<fanId>` (v3, unchanged version) | each release gains optional `trackBuyers: [trackId, fans][]` (5 at most); the record gains optional `newToMe` (the same entry shape, 200 at most) | hub | as before |
| `metrics:builds:<fanId>` | `{ at, version, what: "albums" \| "labels", list: key[], newToMe?: key[], slots: { pos, shown, other, coin }[] }[]` | hub, at every release Build | 30 Builds |
| `metrics:imp:<fanId>` | `[key, pos, at, origin, buildAt][]`, one row per (buildAt, origin, key, pos) across tabs | hub, from the tab's `impressions` message | 5,000 rows, none older than 30 days |
| `release:<key>` | gains optional `featuredTrackId` | enrichment | as before |

- An older result record has no `newToMe` and reads as before (the chip filters). An older release entry has no `featuredTrackId` and is not stale.
- Both logs sit under the `metrics:` prefix, so Forget (`src/worker/recommend.ts`) erases them and `src/storage/registry.ts` keeps them out of any sync (BP-3, BP-7).
- One writer: the content script never writes the logs. It sends `{ type: "impressions", fanId, rows }` (200 rows at most, each `[StoryKey, 0..1000, number, Origin, number]`) on the feed port; the hub validates and appends. This also keeps a Forget in flight from being undone by a tab's late write.
- Never sent anywhere: titles, artists, names, urls. Keys, positions, times, origins only (BP-6). Rows failing the schema are dropped, a Build failing it is not written.

## The model

**One RP3 walk per Build** (`learned.ts`, `learn` serving, Albums only): `walkFrom(g, hist, weights, self, true, scratch, alpha = 0.5)` from the same history 012 serves from (Seed, the wishlist at half). `walkFrom`'s steps divide by the degree to `alpha`; 012's own walk keeps `alpha = 1`, so its feature is unchanged. Each reached album's score is `p3 / (fans in the graph holding it)^beta`, owned, wished, hidden and history albums out, Seed's Recent window applied, top 3,000 kept:

- `walkRanked`: beta 0.25 (the fusion's walk, FINAL hypothesis 2).
- `newToMe`: beta 0.2, and no album of a band the person bought or wished (all their entities' bands, not only Seed's window: "never bought"). FINAL C1.
- Their reason is the walk form (fans like you who bought it), counted like 012's.

**The fused order** (`fuse`, `learned.ts`): 012's order (under Taste, as served) and `walkRanked`, `1/(10 + rank)` and `0.5/(10 + rank)`, summed; an album one list lacks takes the other's term; 012's entry (its reason) wins where both hold it. `generate` then applies `variety` to it as before. The variety fill uses `score - log1p(count)`: on RRF's scale (about 0.1) the count term dominates, so a page the caps close early fills with the least-represented bands first; accepted.

**The coin slots** (`coinSlots`, `model.ts`): `variety(fused)` is served; `variety(012)` is the alternative. Per page of 20, the positions where they differ and 012's album is not already listed; one uniformly, then a fair coin; heads puts 012's album there. Seeded by the Build's seed (`rng`, mulberry32) so a Build is reproducible. The swap can break a page's three-per-band cap by one; accepted. Propensity 1/2 at the slot, known from the record; this is the research's O0 "one randomised slot in 20", aimed where the plays are (the project-lead review), and it compares the two rankers at one position a page without O2's machinery.

**Track buyers** (`trackBuyers`, `model.ts`): for every served album (Albums, New to me, Labels), each track key of fans' pages and buyer lists folding to it (`entityOf`), counted by distinct fan, never the person; the top five by count, ties by id. Coverage at 5,000 fans is unmeasured; with no buyers the rule falls through to the featured track, which the research ranks second.

## The tab (`src/recommend/wiring.ts`)

- `listed()`: the record's `newToMe` when the chip is on, What is Albums and the record has one; else the releases. Every filter, the counts and the total read `listed()`; the chip's own count reads the list it would draw.
- `releaseOrigin()`: `newtome@014` for that list, else `originOf(what)`.
- `leadTrack(rel, trackBuyers, owned)`: the r\* order over playable, unowned tracks: most buyers, then featured, then number; every playable track owned: featured, then number. The card's `featuredTrackId` and every card in the run use it; fan cards keep track 1. A fresh press that starts past track 1 announces "Starting on track N" from the player's reported track.
- A fresh press (not a resume of the card the player holds) says "Starting on track N" once the player reports a track other than the first, from the player's own track, not the cached lead. A press the 120-release cap left unasked says the cap.
- `logShown()` after every render while the tab is active: each drawn release card's `[key, pos, now, origin, generatedAt]`, once per (Build, origin, key, pos) per page session, sent through `impressions` in batches of 200.

## Permissions

None added.

## Failure modes

- The walk reaches nothing (an empty graph): `walkRanked` and `newToMe` are empty, the fused order is 012's, New to me draws the empty-list text, no slots.
- A worker without 014 answering a 014 tab: the result has no `newToMe`; the tab filters as before.
- The impressions message lost (worker asleep, port down): those rows are lost; nothing retries (logging, not state).
- Storage full: `append` swallows the error, the feature works without its logs.

## Constitution check

- **BP-1**: Bandcamp's feed and controls untouched; every piece is inside the Recommendations tab or the dev options page; a missing field falls back.
- **BP-3, BP-6**: ids, positions, counts and times only, local, never synced.
- **BP-4**: the one new field is read in `src/host/release.ts` with a fixture test.
- **BP-5**: no permission.
- **BP-7, BP-8**: the logs live in storage, written by the worker.
- **BP-9**: no new visual element; the card's lead track uses the existing playing-row light. Design log entry below.
- **DEV-1**: no O2, no BLEND, no per-Build coin for New to me or the lead track; one walk for both walk lists.
- **QUAL-1, QUAL-3**: every AC has a test written and seen red first (tasks.md).
- **QUAL-4**: `docs/usability/014-research-rankers.md`; the live pass is open.

## Design log entry (for `design/decisions.md`, to apply on main)

> **2026-10-19 · Recommendation cards start on their lead track; New to me draws its own list under Albums** (spec 014)
> A recommended album now starts on the track most fans in the graph bought on its own, then Bandcamp's featured track, then track 1; the track list stays in album order and the existing playing-row light shows where it started, with "Starting on track N" said aloud. Under Albums, the New to me chip draws a list ordered by the co-purchase walk rather than filtering the Albums list, and counts what it draws. One card in each page of twenty is a coin between two rankers and looks like any other.
> **Design system impact:** none (no token, component or prop contract changes).
