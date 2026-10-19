# r3-dataset notes

Direction: the dataset as a deliverable. ml/dataset/ builds versioned Parquet from crawl.db snapshots, with a data card,
loud quality checks and a one-line benchmark loader (RH, RHC, TC; train / val / locked; the person apart).

## Reading (2026-10-18)

- BRIEF.md, r0/SYNTHESIS.md, r2/SYNTHESIS.md, r2/LEAD-REVIEW.md (binding), lib/*.py, r2/synthesis/rescore.py and
  r2/pop-ship/r2b/carts.py (the shared harness the loader must reproduce).
- Every round-3 agent so far re-parses the 11 GB pin with `evalkit.load_world` (break-graph, embed, density each wrote
  their own loader; embed waits on the heavy slot for it). That cost is what the dataset removes.

## Literature, and why it matters here

- Ji, Sun, Zhang, Li, "A Critical Study on Data Leakage in Recommender System Offline Evaluation" (arXiv 2010.11060,
  TOIS): splits that ignore the global timeline let models see the future and make model orderings unstable. This is
  why the loader ships TC beside RH, and why RH is documented as a relaxation (it leaks the fan's own later purchases
  of other albums into history, by design of the steer).
- Sun, "Take a Fresh Look at Recommender Systems from an Evaluation Standpoint" (arXiv 2210.04149): same point, plus
  that the data split is part of the benchmark definition. The loader fixes seeds and hashes so every round's split is
  identical, not re-drawn per agent.
- "Time to Split" (arXiv 2507.16289, RecSys 2025): global temporal splits vs leave-last-out for sequential models;
  supports TC with fixed cutoffs as the confirming protocol.
- Data Cards (Pushkarna, Zaldivar, Kjartansson, FAccT 2022; the Data Cards Playbook) and Datasheets for Datasets
  (Gebru et al., CACM 2021): the card's sections (motivation, collection and sampling, known gaps, intended use,
  versioning) follow them, cut down to what a cloud tuning run needs.
- Horvitz and Thompson (1952): the designs table carries pi so any estimate over a design population can be weighted
  1/pi; fans chosen adaptively (ring, bg-round0) carry no pi and are marked as such.
- k-core filtering in benchmarks (e.g. 10-core preprocessing in the leakage paper's Yelp and Amazon setups): cores
  concentrate evaluation on the most active users and popular items. The card reports the core but the loader
  evaluates on every design fan, core or not.

## Decisions

- Incremental by response id: the crawl only appends to `responses` (PINS.md). Chunks of 2,000 ids are parsed once to
  parts; a chunk is sealed when the source's max id passes its end; the open tail is re-parsed. A release re-derives
  every table from the parts (cheap), so dedup rules live in one place.
- No names, no text: usernames, display names, titles, bios, reviews, `why`, gift fields, URLs and fan locations are
  dropped at parse time. Tags (norm names) and genre ids are kept: they are a vocabulary, not identities.
- The person is a fan row with `is_person`; the loader keeps them out of training edges and targets by default, as
  evalkit does.
- The person's local export is not a source: the dataset is crawl.db only, so it is portable. The export's 20-item
  pages are history (r0); their loss is measured in the parity test.

## Results log

- 2026-10-18 ~19:20 UTC. **D2 passed.** Parts parsed to id 40,000 then extended to 65,594 equal a one-shot parse chunk by
  chunk: 10,001,844 rows compared, 0 differences (`compare_parts.py`). The release is a deterministic function of the
  parts, the snapshot's jobs table and the design files, so equal parts give equal tables.
- Parse cost: the whole pin (65,594 responses, 11.4 GB) in 4 min 10 s one-shot with 4 workers in a 3 GB container;
  the 25,594-response extension in 1 min 45 s.
- The release step OOMs in 3 GB (silent exit); it runs in the heavy slot. Recorded in the README.
- First prefix build caught a real unit bug at once: pandas parsed Bandcamp dates to microseconds, so `// 10**6`
  gave seconds. Fixed to a unit-proof timedelta division; the date-range check would have failed loudly.
- 10 collection rows of 100,000 in the first 3,000 responses are `s` items (fan-club subscriptions). Dropped and
  counted in the manifest; evalkit keeps them as entities (a parity difference, tiny).
- **v1 built** from the pin (`ml/data/dataset/v1`, 203 MB, release peak 3.0 GB RSS, so it fits the small container
  after trimming column copies; it OOMed before). 38,969 fans with a dated page, 3,454,459 fan-album edges, 533,297
  albums, 10-core 37,205 x 64,727 (2.41 M edges), 19,585 listed releases, 4.70 M memberships of 338,805 fans.
- **D1, as written, fired**: every count is 7 to 10% above the brief. Traced (`vintage.py`): the brief's numbers are of
  the data at response 61,954 (17:11 UTC), 3,640 responses before the pin. At that prefix the builder gives edges
  3,218,997 (brief 3.22 M), albums 486,119 (486,280), 5+ albums 113,940 (113,967), degree-1 share 48.7% (49%), 10-core
  34,962 x 60,641 with 2,272,482 edges (34,962 x 60,661, 2.27 M): five counts independent of the matched one, all
  within 0.04%. So the builder reproduces the published definitions; the brief's table is stale for the pin.
- **D3 first run (heavy slot)**: case fans agree (98.9% / 99.7% RH) but only 56% of RH target sets are identical and the
  graphs differ (34,498 vs 30,356 fans; TC strict graphs 7,492 vs 2,474). Cause found: the pin's crawl of the person
  has 880 distinct owned items, the export 1,688. The 40 round0-person pages were fetched by the old crawler that paged
  from `last_token` (mostly repeats). Fewer owned items -> fewer of the person's lists -> fewer admitted fans (the ego
  rule) and a different `mine`, which changes every affected fan's seeded draw. Fix: re-crawl the person's collection
  with the fixed pager (job 71542, requester r3-dataset, about 17 calls); diagnostic: rerun the loader with the export's
  owned set (`parity.py ... export-owned`).
- **D4** (`growth.py`, 20 draws, loss per 1,000 calls removed at the current state): design pages buy cases
  (synthesis-r2 806, holdout 677) and reachable targets (11,956; 8,114); ring and round0 pages buy the page core (83 k
  and 77 k 10-core edges) but under 20 cases; ring lists buy only the union core (168 k edges, 2,736 fans). The run
  died (memory) after six sources; the remaining page sources (synthesis-r1/r0, round0-pages100) are designs like the
  two measured, and the metadata endpoints cannot move these metrics.
- Metadata per call (`metadata_value.py`): band_details dates 14,016 albums held by 5+ fans per 1,000 calls (42.8
  discography rows a call); tralbum_details 848. 83,896 albums held by 5+ fans are undated, over 21,411 bands; the top
  5,000 bands cover 50,145 of them.
- **D3 resolved.** With the export's owned set substituted (`parity.py ... export-owned`, which also feeds the ego
  graph's lists), v1 matches the harness: RH 929/929 case fans, graph fans 34,498 identical, edges 3,221,127 vs
  3,221,513, identical target sets 97.3%, history Jaccard median 1.0 (mean 0.995); RHC 909/909, 98.7%; TC at
  2026-03-01 and 2026-07-01 426/426 and 470/470, 100% identical targets. The residual 2.7% under RH: a fan whose page
  has one entity folded differently (evalkit's art fold, its `s` subscription items, the export's 20-item edges)
  gets a different seeded draw for all its targets.
- **v2** from exploration snapshot `crawl-20261018T204615.db` (68,812 responses, the person's re-crawl in it): built
  incrementally (4 chunks parsed), growth check passed, the person's collection 1,657 items (all in the export's 1,688;
  31 gone from the page). RH: 35,072 graph fans, 929 cases (the harness's 929 on the pin). Release peak 2.3 GB after
  freeing intermediates. A standalone run of `bench.py` from the release folder alone (read-only mount, `python -I`)
  verifies every sha256 and builds RH, RHC and TC.
- Snapshot left on disk: `ml/data/snapshots/crawl-20261018T204615.db` (11.9 GB). Not deleted: ml/data is the
  person's to clean.

## After critique 1 (2026-10-18, evening)

- Read critique-1.md and critic1/*.py. Accepted without rerunning: v2 fails parity (the critic's 56.6%), comparability
  holds only within a release, the round-level "880 items for every agent" sentence was wrong (evalkit.load_world takes
  `owned` from the export; only my v1 was truncated), D4(a)/(b) are bookkeeping, D4(d) counted list-only fans that no
  protocol loads (page fans only: bg-ring lists 88.4 k, round0-buyers lists 78.1 k, bg-ring pages 48.7 k per 1,000
  calls; critic1/ucore_pagefans.py), and the cloud upload contradicts BRIEF.md line 85 ("All of it stays on this
  laptop"). I had no source for "the person wants cloud tuning": it is withdrawn.
- r3-density already measured downstream value per call (H4: RP3* gain per source from a 5k-fan base; 10-core edges
  per call anti-correlated with gain, Spearman -0.89; H7: ring lists on paged fans cost RP3* 1.43 R@100 points at tuned
  beta). r3-age-route routes on first sale in G and says crawled release dates "may only stratify, never route". So
  the band_details proposal had no consumer: withdrawn without a yield test.
- prereg Addendum 1 hashed 21:10 UTC (prereg.addendum1.sha256) before any test below: D3 rerun as written on v1p,
  D5 frozen cases, D6 downstream value per source, D7 lists knob.
- build.py `--patch-requester R`: a pin plus one requester's later responses. **v1p** = pin (65,594) + the 17
  re-crawl responses (68,757-68,789): person 1,657 items; every other count equal to v1. 87 s in 3 GB.
- **D3 as written, v1p: passes.** RH 929/929, 97.1% identical targets, history Jaccard median 1.0; RHC 909/909,
  98.7%; TC 2026-03-01 426/426 and 2026-07-01 470/470, 100%. Graph fans 34,480 vs the harness's 34,498 (31 of the
  export's items are gone from the person's page, so their lists do not admit). out/parity-compare-v1p.log.
- **D3 as written, v2: fails** (RH 56.6% identical; TC loader cases not in the harness 14% and 7%, history Jaccard
  median 0.65 because pages grew deeper). v2 is not a comparison substrate. out/parity-compare-v2.log.
- bench: `Split.freeze(path)`, `split(frozen=path)`. Frozen manifests in ml/data/dataset/frozen/r3-v1p-{RH,RHC,TC-*}.
- **D5 passes.** (a) on v1p frozen == live, identical edges and cases for RH, RHC, TC x2. (b) on v2 every frozen case
  is evaluable (100%). (c) RP3* R@100 v1p 11.29%, v2 on frozen cases 11.38%: paired +0.087 [-0.037, +0.216] points,
  width 0.25; the unpaired difference of the live splits -0.288 [-1.749, +1.153], width 2.90 (11.6x wider, and of
  the other sign). out/d5.log, d5.json.
- Reach ceiling on the loader's own graphs (reach.py, v1p): RH val 0.824, RHC 0.819, TC 2026-07-01 0.618; train
  0.814 / 0.819 / 0.565. The 0.86 in the first report was the all-fan upper bound.
- vintage.py no longer hardcodes the person's id. README and the card: no cloud, parity on v1p only, frozen cases,
  TC history note, reach per split.
- D6 died silently in 3 GB (OOM) at its first real removal; rerun in the heavy slot, D7 chained after it. bench
  `edges(lists="all")` now keeps only page fans' memberships (graph() drops the rest anyway): same graph, less memory.
- **D7a: no sibling leak.** v1p RH val, lists="all": 15,161 hidden targets; 0 hidden albums with a surviving membership
  of a track the tracks table puts on that album, 0 hidden unfolded tracks whose album is a surviving membership. Every
  track the tracks table can place folds in `releases`, so a sibling the data knows is the same entity and leaves with
  the target. Siblings the data cannot place (tracks with no known album) cannot be counted by construction.
- **D7b: the lists knob is killed.** RP3* R@100, lists="all" minus "person", paired on the frozen cases: RH val
  -1.81 [-2.26, -1.39] (11.29 -> 9.48), TC 2026-07-01 -1.40 [-2.22, -0.65] (2.96 -> 1.56). Replicates r3-density H7
  on the loader. It is not proposed for any run.
- rank.py bug found on the way: under TC only 6.6% of cases have a row in the strict ego graph, and the first scorer
  gave row-less cases 0 (TC R@100 0.19%). `query="history"` scores a case from its history entities, as the harness's
  carts.cases_at does (TC R@100 2.96%, in line with r3-density's 2.3-3.6%). RH is unaffected (99.7% have rows; the 3
  row-less RH cases score 0 in every arm, so RH deltas are paired anyway). out/d7b-rowquery.log keeps the buggy TC run.
- **D6 (an_d6.py, out/d6_summary.txt): the kill for direction 2 fires.** RP3* R@100 points lost per 1,000 calls removed
  from v1p, frozen RH val cases, 5 draws, two-level bootstrap: round0-buyers lists (lists of the person's items)
  0.463 [0.224, 0.723]; holdout pages 0.202 [0.074, 0.366]; synthesis-r0 pages 0.201 [0.052, 0.378]; synthesis-r2
  pages 0.155 [0.005, 0.318]; bg-round0 pages 0.044 [-0.056, 0.145]; bg-ring pages 0.043 [-0.073, 0.162];
  synthesis-r1 pages 0.037 [-0.076, 0.142]; bg-ring lists 0.000 (exactly: lists of other releases are not in the ego
  graph); round0-pages100 (all 1,000 calls, one draw) -0.014 [-0.164, 0.178]. Page 10-core edge loss on the same draws:
  bg-ring pages 89.9 k, bg-round0 84.9 k, synthesis-r0 73.0 k, synthesis-r2 69.3 k, synthesis-r1 66.1 k, round0-pages100
  53.7 k, holdout 37.7 k, both list sources 0. Kendall tau(core loss, R@100 loss) -0.085. Two sources do separate
  (round0-buyers lists above ring pages), but the proxy order does not predict the outcome: proxies are not evidence.
- Reading: the round0-buyers lists are worth the most because they are the ego graph's door (3,568 graph fans lost per
  1,000 calls); with ego=False those fans' pages would stay, so part of that value is the protocol's admission rule,
  not information (ego=False not run). Among pages, the design and holdout pages (fans drawn from the buyers of the
  person's items) are worth 3-5x the ring and round0 pages per call by point estimate, with overlapping intervals: the
  same order as r3-density H6 (additions from a 26.5 k base), measured here as removals at the current state.
- Refreshed DATACARD.md and bench.py in v1, v1p, v2 (tables and their sha256 unchanged). `python -I bench.py v1p`
  standalone: every sha256 matches; RH 929 cases, RHC 909, TC (2026-09-01) 536.
- report.md refused again by the harness (subagents may not write report files); the revised report is the structured output.
