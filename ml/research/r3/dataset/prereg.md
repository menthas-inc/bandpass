# r3-dataset pre-registration

Written 2026-10-18 before any of the tests below was run. Pin: `ml/data/snapshots/crawl-20261018T183556.db` (max
response id 65,594). 0 crawl calls for D1 to D4.

## D1. v1 reproduces the round's published counts

v1 built from the pin, with evalkit's definitions (page edges = collection items with a `purchased` date, the person
excluded; tracks folded to albums by `album_id`, else the track itself):

| Count (BRIEF, 2026-10-18 afternoon) | Value |
| --- | --- |
| fans with a page | 36,206 |
| fan-album edges | 3.22 M |
| albums | 486,280 |
| albums held by 5+ fans | 113,967 |
| 10-core | 34,962 fans x 60,661 albums, 2.27 M edges |
| buyer lists | 19,233 |

**Kill:** any count off by more than 1% that I cannot trace to a stated definitional difference. If it fires, either
the builder or the published number is wrong, and the report says which.

## D2. Incremental equals one-shot

Building to response id 40,000, then extending to 65,594, gives the same tables as one build to 65,594 (every column,
rows sorted). **Kill:** any differing row.

## D3. The loader is a drop-in for the shared harness

On the same pin, the loader's RH cases (uniform holdout, val bucket, album unit) against `rescore.py`'s RH case
construction on `evalkit.load_world` (copied verbatim, nothing else changed):
- at least 98% of the harness's case fans are loader case fans, and the reverse;
- on common fans, at least 95% have an identical target set, and the median history Jaccard is at least 0.98.

Expected sources of difference: the export's 20-item edges (not in the dataset), evalkit's art fold for tracks with no
`album_id` (needs the export), the person's owned set from the crawled collection instead of the export.
**Kill:** either threshold missed. Then the loader is not a drop-in, and the report gives the difference by source.

## D4. Data value per 1,000 calls, by crawl source

Each response is attributed to the requester of the first job that holds it. For each source with at least 1,000
calls, remove a random 1,000 of its calls (20 seeded draws) from v1 and measure the loss in:
- (a) usable evaluation cases: RH cases over all known-pi design fans (uniform, R0, ooe, offw, design-v3);
- (b) reachable RH targets: hidden targets held by at least one other fan in the RH graph (the reach ceiling's
  numerator);
- (c) the 10-core of the page graph (fans, albums, edges);
- (d) the 10-core of pages plus buyer memberships.

Predictions, written before measuring:
- P4.1: holdout pages buy the most usable cases per 1,000 calls (above 500); bg-ring and bg-round0 pages buy under 50.
- P4.2: per 1,000 calls, bg-ring pages add at least as many page-graph 10-core edges as bg-round0 pages.
- P4.3: bg-ring buyer lists add nothing to (c) by construction, and add more to (d) per 1,000 calls than bg-ring pages.
- P4.4: reachable targets per 1,000 calls (b): bg-ring pages above bg-round0 pages.

**Kill (for the planning claim):** if the 20-draw intervals of two sources overlap on every one of (a) to (d), the
sources are not distinguished and the report says "not identified" rather than ranking them.

## Not tested here

- Whether any ranker's ordering changes on the dataset loader against the harness (D3 tests the cases; the rankers are
  the other directions' job).
- The locked bucket: the loader raises on it unless `BANDPASS_OPEN_LOCKED=final`.

## Addendum 1 (2026-10-18, 21:10 UTC, after critique 1, before any test below was run)

D1 to D4 and their kill criteria above are unchanged. Nothing below was run before this addendum was hashed.

### D3 again, as written

D3 is rerun exactly as pre-registered (same harness cases `out/harness_cases.pkl`, same thresholds, no substitution of
the export's owned set) on **v1p**: the pin's parts up to response 65,594 plus the 17 responses of the person's
re-crawl (requester `r3-dataset`, responses 68,757 to 68,789), and nothing else. v2 is also run through D3 as written.
**Kill:** a release that misses a D3 threshold is not offered as the round's comparison substrate, whatever the cause.

### D5. A frozen case manifest gives paired across-release deltas

From v1p, freeze the RH and RHC val cases and the TC val cases at 2026-03-01 and 2026-07-01 (fan, history, targets)
to a file. `split(frozen=...)` on a release keeps those cases fixed: the case fan's own page edges are restricted to
its frozen history, its targets leave every source, everyone else's edges are the release's.
- (a) On v1p itself, the frozen split equals the live split: identical training edges and identical cases.
  **Kill:** any difference (then freezing changes the protocol and is not a substitute).
- (b) On v2, at least 98% of frozen RH cases stay evaluable (3+ history entities in the graph). **Kill:** below 98%.
- (c) The paired RP3* R@100 delta v2 minus v1p (alpha 0.5, beta 0.25: r3-density's train-tuned RP3beta) over the
  frozen RH val cases is reported with a 2,000-resample case bootstrap. No prediction of sign; prediction: |delta| below
  0.3 points (3,200 responses on 65,600), and its interval narrower than the unpaired difference of the two releases'
  live (redrawn) splits.

### D6. Downstream value per 1,000 calls, by source (the critic's test 3)

On v1p, frozen RH val cases (D5), the ego graph exactly as `bench` builds it (lists="person"): for each source
(requester x endpoint) with at least 1,000 calls, remove 1,000 random calls (5 seeded draws; an edge dies only when every
response carrying it is removed; a removed list of the person's items can also drop a fan's admission) and measure the
paired loss in RP3* R@100 against the full graph. Interval: two-level bootstrap (cases, then draws). Also the page
10-core edge loss on the same draws, so proxy and outcome are paired.
- Prediction (from r3-density H4/H6, which measured additions from a smaller base): design and holdout pages lose more
  R@100 per 1,000 calls than ring and round0 pages; ring lists lose about 0 (they are lists of other releases, which
  the ego graph does not read).
- **Kill for direction 2 (crawl planning by proxy value per call):** direction 2 survives only if the Kendall tau
  between the sources' page-10-core loss and their R@100 loss is at least +0.6 **and** at least two sources' R@100 loss
  intervals do not overlap. Otherwise the proxies are not evidence for planning and direction 2 is dropped as stated.

### D7. The lists knob, before anyone proposes it

- (a) Sibling leak under lists="all": count, on v1p RH val, hidden album targets for which the fan keeps a buyer-list
  membership of a track whose album is that target in the tracks table but which does not fold in `releases`.
  **Kill for the knob as built:** more than 1% of hidden targets.
- (b) RP3* R@100, lists="all" minus lists="person", paired over the same RH val cases (frozen from the lists="person"
  split), and at TC 2026-07-01. **Kill:** if the RH val interval lies below zero, the knob is not proposed for any run.
  Prediction: it lies below zero (r3-density H7: -1.43 [-1.76, -1.10] on its own harness).

### The band_details proposal

Not run. It is gated on the age route showing a paired gain from crawled release dates on RH or TC; without that it is
withdrawn, not tested for yield.
