"""The data card of a release, written from its manifest (Data Cards, Pushkarna et al. 2022; Datasheets, Gebru et al. 2021)."""


def _p(x):
    return f"{100 * x:.1f}%"


def card(man: dict) -> str:
    s = man["stats"]
    rows = "\n".join(f"| `{k}` | {v['rows']:,} | {v['bytes'] / 1e6:.1f} MB |" for k, v in man["files"].items())
    total = sum(v["bytes"] for v in man["files"].values()) / 1e6
    des = "\n".join(f"| {d} | {n:,} | {h:,} |" for d, (n, h) in sorted(s["design_fans_with_page"].items()))
    req = "\n".join(f"| {k} | {v:,} |" for k, v in sorted(s["responses_by_requester"].items(), key=lambda kv: -kv[1]))
    c5, c10 = s["core5"], s["core10"]
    return f"""# Bandpass research dataset {man['version']}: data card

Built {man['built_at'][:16]} UTC from snapshot `{man['source_snapshot']}` (responses up to id {man['max_response_id']:,}{'' if not man.get('patch_response_ids') else ', plus ' + str(len(man['patch_response_ids'])) + ' later responses: ' + str(man['patch_response_ids'][0]) + ' to ' + str(man['patch_response_ids'][-1])}).
Builder sha256 `{man['builder_sha256'][:16]}`. Load it with `bench.py` in this folder (see "Use").

## What it is

Purchases, wishlists, buyer lists, follows and release metadata of Bandcamp fans, as Bandcamp's own fan endpoints
returned them to the Bandpass research fetcher (one browser, about one call a second). It exists to train and compare
recommenders for one fan, "the person", under a crawl budget. It is **not a sample of Bandcamp**: it is a neighbourhood
grown outward from the person's purchases, plus a few designed random samples with known inclusion probabilities.

## Coverage

| | |
| --- | --- |
| Fans with a collection page (the person excluded) | {s['fans_with_page']:,} |
| Fan-album purchase edges (dated, tracks folded to albums) | {s['fan_album_edges']:,} |
| Albums (an album, or a track with no known album) | {s['albums']:,} |
| Albums held by one fan | {_p(s['albums_deg1_share'])} |
| Albums held by 5+ fans | {s['albums_deg5plus']:,} |
| 5-core | {c5['fans']:,} fans x {c5['albums']:,} albums, {c5['edges']:,} edges |
| 10-core | {c10['fans']:,} fans x {c10['albums']:,} albums, {c10['edges']:,} edges |
| Buyer lists (releases) / complete | {s['buyer_lists']:,} / {s['buyer_lists_complete']:,} |
| Buyer memberships / distinct fans in them | {s['memberships']:,} / {s['membership_fans']:,} |
| Fans with a wishlist page | {s['wishlist_fans']:,} |
| Fans with a follow list | {s['follow_sources']:,} |
| Bands with details (discography) / of them labels (roster) | {s['bands_with_details']:,} / {s['labels_with_roster']:,} |

Metadata on page albums (all / albums held by 5+ fans): label id {_p(s['album_label_share'])} / {_p(s['album5_label_share'])};
release date {_p(s['album_release_date_share'])} / {_p(s['album5_release_date_share'])}; tags {_p(s['album_tags_share'])} /
{_p(s['album5_tags_share'])}; genre id {_p(s['album_genre_share'])} (one value dominates; near useless).

## Tables (Parquet, zstd; {total:.0f} MB in all)

| File | Rows | Size |
| --- | --- | --- |
{rows}

Keys: `fan_id`, `band_id`, `label_id` (a label is a band account), `item_type` (`a` album, `t` track) with `item_id`,
`album` (the album an item folds to; null for a track with no known album), `track_id`. Times are ms since epoch, UTC.

- `collection`: one row per (fan, item) ever seen on a fan's collection page: `purchased`, `added`, the item's
  `album_id`/`band_id`/`label_id`/`genre_id` as the page gave them, `also_collected_count` at the last fetch,
  `first_rid`/`last_rid` (the responses it came from), `is_person`.
- `wishlist`: the same for wishlist pages (`added` is when it was wishlisted; `purchased` is null).
- `memberships`: buyer lists: (release, fan) with `mod_date` (when the fan bought or added it) and the row's position
  `pos` in its list page, newest first. `lists`: one row per release with a list: pages fetched, members seen,
  `complete` (the last page said no more).
- `releases`: every (item_type, item_id) seen anywhere, with the best metadata: band, label, genre, `release_date`
  and its source (`details`, `discography`, `discover`), `album`, `page_fans` (in-sample holders), `has_details`,
  `has_list`. `albums`: one row per album entity of the page graph with its in-sample `fans` and `first_purchase`.
- `tracks`: track to album, track number and duration, from album tracklists on pages and from release details.
- `tags`: release tags (Bandcamp's normalised tag names; `is_loc` marks a place tag).
- `bands`, `discography` (each band's releases with dates; `artist_band_id` for a label's artists), `roster`
  (label to artist band ids).
- `follows`: `following_fans`, `followers` (fan ids) and `following_bands` (band ids), with `date_followed`.
- `discover`: Bandcamp's discover answers (tag, slice, rank): the small out-of-ego reference sample.
- `fans`: one row per fan seen anywhere: page counts, `complete`, items, newest and oldest purchase, list memberships,
  wishlist and follow coverage, `bucket` (train / val / locked by a fixed hash), `designs` (comma list), `is_person`,
  `page_requester` (who fetched the page first).
- `designs`: every sampling design with a logged inclusion probability: design, stratum, unit (fan, release, band),
  id, stratum size, `pi`.
- `pages`, `responses`: provenance of every answer (endpoint, fetch time, deep page or not, requester, priority).
- `crawl_log`: the background crawler's pick log (kind, key, reward, rank), for design-based weighting later.

## How the data was collected, and the biases that follow

Responses by requester (one response is one call):

| Requester | Responses |
| --- | --- |
{req}

- **Selection around the person.** Most fans were picked because they bought what the person bought (`bg-round0`:
  ranked by overlap with the person's whole collection, so selected on the person's future purchases) or because they
  recur on buyer lists of releases already held (`bg-ring`, adaptive). These fans have no inclusion probability. Use
  them to train; compare models only on design populations.
- **Design populations** (fans with a logged pi; total in the design / with a page):

| Design | Fans | With a page |
| --- | --- | --- |
{des}

  `uniform-5000` is the primary evaluation population: 5,000 fans drawn uniformly from the buyers of the person's
  items (`uniform-2000` is its first part, at its own pi). `R0` is a hash sample of the round-0 export's 5,001 fans
  (themselves the top overlap fans), `ooe` buyers of discover releases outside the ego graph, `offw` and design-r0's
  `offworld-overlap-*` buyers on the person's lists stratified by overlap, design-r2's `HEAD`/`S59`/`S24`/`S1` a
  census and Bernoulli samples by overlap band. Weight by 1/pi; report strata apart.
- **Recency truncation.** A collection page is a fan's newest 100 purchases. {_p(s['page_fans_over100_share'])} of page
  fans have more than the pages fetched (`complete` false); the median fan has {s['items_per_page_fan_median']:.0f} items
  seen. {_p(s['edges_2026_share'])} of dated edges are from 2026. A fan's history here is their recent history, so a
  model of long-run taste is fitted on recent purchases, and old catalog looks less bought than it was. Deeper history
  comes from buyer lists (`mod_date`) and the few deep pages (`pages.deep`). Deep pages fetched before 2026-10-18 13:40
  were mostly repeats (the crawler paged from `last_token`); dedup removes them, so they add rows only where they were
  real.
- **Popularity.** `also_collected_count` is Bandcamp's own total at fetch time (future included); in-sample counts are
  `releases.page_fans` and `albums.fans`. Never use `also_collected_count` as a feature in a time-cutoff evaluation.
- **Buyer lists** are newest first, 500 a page; most lists are first pages only (`lists.complete`). A list is
  capped by the pages fetched, so old buyers of popular releases are missing.
- **Tracks.** {_p(s['track_items_share'])} of dated page edges are single tracks; {_p(s['track_items_unfolded_share'])}
  are tracks with no known album and stay their own entity.
- **Feed exposure.** Bandcamp's feed and release-day pushes shape every fan's purchases. Recency and follow signals
  look strong for exposure reasons.

## Known gaps

- **The person's own collection**: {s['person_items']:,} distinct items from {s['person_pages']} pages. Pages fetched before
  2026-10-18 13:40 by the old pager were mostly repeats, so a release built from a snapshot before the person's
  re-crawl holds a truncated collection (the round-0 export held 1,688 dated purchases). The loader's ego graph and
  `mine` depend on it.
- No impressions, plays or prices; no names or text of any kind (titles, usernames, reviews and bios are dropped).
- The person's local export (listens, 20-item pages of round 0, seen and heard marks) is not in the dataset.
- Release dates exist only where details, a band's discography or discover were fetched.
- Fans who made their collection private appear with an empty page (`items` 0).
- Follow lists exist for few fans; wishlists for the wishlist designs only.
- **Splits are per release.** RH and RHC hide a seeded draw over each fan's current page, so a later release with grown
  pages draws other targets. Compare releases only on frozen cases (`Split.freeze`, `split(frozen=...)`).
- **TC history** holds the fan's items before the cart's start, including those between the cutoff T and that start,
  which the as-of graph does not hold (the round-3 harness does the same).
- **The reach ceiling** is the share of a split's targets that are entities of its own training graph; count it per
  split, not from page degrees over every fan (that is an upper bound).

## Use

```python
import bench                                    # this folder's bench.py; pandas, numpy, scipy, pyarrow
D = bench.load(".")                             # verifies every file's sha256 against manifest.json
s = D.split("RH", population="uniform", bucket="val")   # also "RHC", "TC" (cutoffs), bucket "train"; "locked" raises
s.train      # fan, ent, t: the training graph (hidden edges removed everywhere, the person apart)
s.cases      # fan, history, targets, origin, pi, stratum
X, fans, ents = s.matrix()                      # scipy CSR of the training graph
```

The locked bucket raises unless `BANDPASS_OPEN_LOCKED=final`. The person's own rows are in `D.person()`, never in a
split's training graph or targets.

## Identity and privacy

Bandcamp's numeric ids are kept (fan, band, release, track). They identify public Bandcamp accounts; the dataset holds
no names, no usernames and no free text. Do not join it to names, do not publish it, and do not copy it off this
laptop (BRIEF: all of it stays here).
"""
