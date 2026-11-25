# Data pipeline and training-data format (state on 2026-11-24)

**Recommended stack (one line):** DuckDB SQL scripts over Parquet release folders in a bucket -> numpy `.npy` memmaps plus offsets for training -> a plain PyTorch `DataLoader` (map-style, seeded permutation) -> cron / the compute platform's scheduler -> a JSON manifest and metrics file per run in the same bucket, Trackio only if a UI is wanted -> SQL asserts.

**The premise needs a correction:** at 150 M rows the training data *does* fit in memory, with a lot of room (all arrays below are 0.3 to 3 GB). What does not scale comfortably is the pandas parse, concat and join step. Solve that step with an engine that spills. Do not buy a streaming-dataset framework for the training step.

Source convention: "own arithmetic" and "own measurement" are not cited facts; they are labelled and kept under Inferences. Version and commit dates come from the PyPI JSON API and the GitHub API, read on 2026-11-24.

## 1. Is "won't fit in memory" realistic? What fits where

### Takeaway
Not for training: 150 M purchases are 3 GB as five int32 columns, 1.2 GB as CSR, and 0.8 GB as a 1 M x 200 int32 tensor. Yes for a naive pandas build (several copies of wide int64/object frames), for uncapped item-item co-occurrence, for dense item-item models, and for scoring every user x 800 candidates in one frame.

### Cited Findings
- DuckDB's own sort post ran on an M1 Max with 64 GB (the same class as this laptop): 1,000 M random integers sorted in 6.49 s (v1.4 new sort, median of 5) against 17.55 s before; TPC-H `lineitem` SF100 (~600 M rows, wide) ordered by ship date in 80.9 s with a 30 GB memory limit "the data no longer fits", against 274 s before. Published 2025-09-24 — [DuckDB: Redesigning DuckDB's Sort, Again](https://duckdb.org/2025/09/24/sorting-again)
- A 1 B-row, 50 GB CSV H2O group-by completed all 10 queries on a 16 GB 2020 MacBook Pro with DuckDB 0.10.1 (Mar 2024, stale but a lower bound): 10 M groups in 125 to 157 s; ~1 B groups in 264 s — [DuckDB: external aggregation](https://duckdb.org/2024/03/29/external-aggregation)
- pandas 3.0.6 ran out of memory just *loading* a 50 M-row, 9-column Parquet under a 5.84 GiB cap (Oct 2026); in memory the loaded frame was 4.5 GB in Polars and 4.9 GB in DuckDB — [Uvik benchmark, run 2026-10-07](https://uvik.net/blog/polars-vs-pandas/)

### Inferences
**Own arithmetic**, decimal GB, N = 150 M purchases, 1 M users, 1.9 M albums, 3 M items (assumed). Multiply by 3.3 for 500 M rows.

| Object | Size | Fits on |
|---|---|---|
| 5 columns int32 (user, item, album, band, day) | 3.0 GB | 8 GB box |
| same, int64 | 6.0 GB | 16 GB box |
| same, int64 in pandas with 2 to 3 live copies (concat, sort, merge) | 12 to 18 GB | 24 to 32 GB box, marginal |
| item int32 + day uint16 + offsets int64 (the only training columns needed; album and band are item lookups) | 0.6 + 0.3 + 0.008 = 0.9 GB | anything |
| CSR user x album, int32 indices, float32 data | 1.2 GB (0.75 GB with int8/bool data) | anything; CSR + CSC = 2.4 GB |
| Padded 1 M x 200 int32 | 0.8 GB, + 0.4 GB uint16 day | anything, and a GPU |
| Ragged newest-200 | <= 0.33 GB under the lognormal below | anything |
| Candidate table 11 M x 21 float32 | 0.92 GB; 1.85 GB float64; 0.23 GB as LightGBM uint8 bins | anything |
| Item embeddings 3 M x 128 float32, with Adam state | 1.5 GB, 4.6 GB | 8 GB GPU, or MPS |
| Autoencoder logits over 1.9 M albums, batch 512 | 3.9 GB *per batch* | sampled softmax or an item cap needed |
| Dense item-item (EASE style) over 1.9 M albums | 14.4 TB | impossible; 50 k items = 10 GB |
| Uncapped co-occurrence X^T X | ~1.6 x 10^11 multiply-adds under a lognormal (sigma 1.4) user-length model; capped at newest 200: <= 1.7 x 10^10 | this is the true memory/time bomb: cap history length or block it |
| Score 1 M users x 800 candidates x 21 float32 | 67 GB | chunk by user, never one frame |

**Own measurement** (this session, M1 Max 64 GB, numpy 2.5.4 + scipy 1.18.1, machine under load average ~8; 149.5 M synthetic purchases, 1 M users, lognormal lengths, median 56, max 42,325; uniform random items; files freshly written so served from page cache, not cold disk):
- Files: item.i32 0.598 GB, day.u16 0.299 GB, off.i64 0.008 GB.
- Random-user padded batches (1024 users x newest 200, item + day) straight from memmap: **355 k users/s with a naive Python loop, 1.83 M users/s vectorised (item only)**, single process. A full epoch over 1 M users is ~3 s of loading. The GPU will be the bottleneck, not the loader.
- scipy CSR of all 150 M: 1.2 GB, int32 indices and indptr; `tocsc()` 2.4 s; 50 random 512-row slices (5 densified to 3 M columns) 0.62 s; peak RSS of the whole script **3.7 GB**.

**Projection of today's build** (own arithmetic from the given facts): 15 GB at 280 k users + 16 MB per 1,000 users = ~17.2 GB at 420 k, ~26.5 GB at 1 M. The implied fixed part is ~10.5 GB and the marginal cost ~132 bytes per purchase row (121 rows/user), about 6 times the 20 bytes that five int32 columns need. A 24 GB container is crossed near 840 k users; the 64 GB laptop never is at this scale.

**Two separate problems:**
1. *Parse, dedupe, join, release*: the memory peak is here, it is relational, and it is solved by an engine that spills, or by hash-partitioning on user and doing one bucket at a time.
2. *Training*: a static, small set of integer arrays, read by random user. Solved by memmap. Nothing streams, nothing needs shards.

### Gaps
- Real user-length distribution, distinct item count and real Parquet size were not measured (project data deliberately untouched). Compute `sum(len^2)` on the real data before any item-item job.
- No cold-disk or network-volume read was measured. On a network volume, copy the ~1 GB to local disk or RAM at container start.

## 2. Engines for larger-than-memory joins, group-by, windows, sort

### Takeaway
DuckDB: the only single-binary engine here with several years of spilling on all four blocking operators (sort, join, group-by, window). Polars gained spilling only in Oct to Nov 2026 (2.0 to 2.2) and has an open deadlock on exactly our shape (a per-user window over ~1 B rows). Everything distributed (Spark, Dask, Ray) is slower and heavier at this size. Pin DuckDB **1.5.6** (2026-09-28) for now: 2.0.0/2.0.1 have fresh out-of-memory regressions.

### Cited Findings
**DuckDB**
- 2.0.0 LTS released 2026-10-21, supported until at least October 2027; 1.5 support extended to March 2027; 1.4 ended 2026-11-17. Adds async I/O for Parquet and object storage; files written in 2.0's storage format are unreadable by older versions — [DuckDB 2.0.0 announcement](https://duckdb.org/2026/10/21/announcing-duckdb-200). 2.0.1 on PyPI 2026-11-20 — [PyPI](https://pypi.org/project/duckdb/)
- Larger-than-memory processing is supported for GROUP BY, JOIN, ORDER BY and windows. Limits: several blocking operators in one query may still OOM; aggregates that cannot spill (`string_agg()` named on the 2.0 page); sort-based/holistic aggregates need all input. Advice: `SET preserve_insertion_order = false`, set `temp_directory` — [DuckDB 2.0 tuning guide](https://duckdb.org/docs/2.0/guides/performance/how_to_tune_workloads.html). The 1.5 page also named `list()` (and therefore PIVOT) as not offloading — [DuckDB 1.5 tuning guide](https://duckdb.org/docs/1.5/guides/performance/how_to_tune_workloads) (read via search extract only)
- Scale ceiling: TPC-H SF100,000 completed all 22 queries, ~7 TB spilled for some, on a 192-core 1.5 TB server (Oct 2025, vendor) — [DuckDB 1.4 LTS benchmark](https://duckdb.org/2025/10/09/benchmark-results-14-lts)
- Under a 5.84 GiB cap with 2 threads, 50 M rows: DuckDB 1.5.6 completed 10/10 group-bys (the 50 M-group one in 16.3 s), Polars 2.0.0 9/10 (OOM on that one), pandas 3.0.6 0/10. At 10 M rows peak RSS was about equal (1.75 to 1.9 GB group-by, 3.7 to 4.3 GB joins) and Polars joins were 3x faster (3.2 s against 10.5 s) — [Uvik, run 2026-10-07](https://uvik.net/blog/polars-vs-pandas/) (consultancy blog, method disclosed)
- Reads and writes R2 natively (`TYPE r2` secret, `r2://` URLs); `COPY ... (FORMAT parquet, PARTITION_BY (...))` to object storage; multipart upload required; partitioned writes are per-thread files — [DuckDB S3 API docs](https://duckdb.org/docs/2.0/core_extensions/httpfs/s3api.html)
- Failure modes, all read on GitHub 2026-11-24:
  - 2.0.1 OOM without spilling on a low-cardinality integer GROUP BY with `list()` under a limit that 2.0.0 handled; closed, fix merged to `main` 2026-11-23 (after 2.0.1) — [#29163](https://github.com/duckdb/duckdb/issues/29163), [PR #29175](https://github.com/duckdb/duckdb/pull/29175)
  - 2.0 regression, open: a self-join on a `row_number()` rank joins on the rank alone and OOMs, <0.1 s on v1.5.6 — [#29121](https://github.com/duckdb/duckdb/issues/29121)
  - 2.0.0: a Parquet COPY that runs out of memory sometimes hangs instead of failing; closed 2026-11-02 — [#28212](https://github.com/duckdb/duckdb/issues/28212)
  - Open: sort after a join OOMs at some `memory_limit` values but not at lower or higher ones (so retry with a clearly higher limit or split the query) — [#26712](https://github.com/duckdb/duckdb/issues/26712)
  - `ORDER BY` inside `LIST()` OOM-crashed at a 15 GB limit, worked at 16 GB or `threads=1` — [#19391](https://github.com/duckdb/duckdb/issues/19391); the hash aggregate with ordered list states aborted the process on 1.5.1 — [#26441](https://github.com/duckdb/duckdb/issues/26441)

**Polars**
- 2.0 (2026-10-06): streaming engine is the default for `LazyFrame.collect`; spilling on by default at ~80 % of RAM, 64 GB disk budget; sort, windows and many expressions spill, joins and group-bys did not; row order no longer guaranteed for join/group_by/unpivot without `maintain_order=True` — [Polars 2.0 release](https://pola.rs/posts/release-polars-2/)
- 2.1 (post 2026-10-27): out-of-core group-by with shuffles, and a streaming `over` that can run out of core — [Polars 2.1](https://pola.rs/posts/polars-2-1-changelog/)
- 2.2.0 (released **2026-11-24, today**) adds out-of-core joins: equi-joins without `maintain_order` only; semi/anti joins still build the whole table in memory; a partition dominated by one very common key is not split — [PR #30679](https://github.com/pola-rs/polars/pull/30679), [release](https://github.com/pola-rs/polars/releases/tag/py-2.2.0)
- Open: streaming window `over("u")` **deadlocks** when partitions spill (1 B rows, 8 GB budget, 2.1.0; 300 M rows with a 2 GB budget completed in ~110 s); the reporter's production query is 1.09 B rows of exactly a per-user rank — [#30811](https://github.com/pola-rs/polars/issues/30811). Also open: multiplexer spills one copy per consumer — [#30981](https://github.com/pola-rs/polars/issues/30981)
- Field report: on a 24 GB Mac, 2.0 defaults spilled ~35 GB to `$TMPDIR` within a minute, filled the disk and did not exit; fixed by setting `POLARS_OOC_SPILL_DIR` and `POLARS_OOC_DISK_BUDGET_MB` — [opentargets/pipeline PR #132, Oct 2026](https://github.com/opentargets/pipeline/pull/132)
- GPU engine (cudf-polars): streams in chunks, spills GPU to host at 80 % device memory; chunk size is "a target, not a hard ceiling"; sort, high-cardinality group_by and join can spike — [NVIDIA cudf 26.10 docs](https://docs.nvidia.com/cudf/26.10/cudf_polars/memory_errors/). No use on the M1 Max (CUDA stack).

**Speed on one machine (vendor, May 2025, stale versions, fits-in-RAM box: 96 vCPU / 192 GB)**: PDS-H SF100 (600 M-row fact): DuckDB 1.3 19.7 s, Polars streaming 23.9 s, Polars in-memory 152 s, PySpark 4.0 312 s, Dask 549 s, pandas not run at SF100 — [Polars PDS-H benchmark](https://pola.rs/posts/benchmarks/). In the Polars 2.0 post (Oct 2026, c7a.4xlarge, 32 GB) DataFusion OOMed on TPC-H q18 — [Polars 2.0](https://pola.rs/posts/release-polars-2/).

**Others**
- PyArrow Acero: not a join engine to rely on: the hash join silently dropped matches above ~400 M distinct build keys (reported 2026-09-26, closed 2026-09-28, milestone 26.0.0) — [arrow #51496](https://github.com/apache/arrow/issues/51496); earlier crashes past 2^32 bytes of key data — [#44513](https://github.com/apache/arrow/issues/44513). Keep PyArrow as the Parquet reader and writer.
- Ray Data: global `random_shuffle` materialises the whole dataset; local shuffle buffer measured at only ~9 to 13 % of baseline iteration throughput at 1 to 3 GB buffers — [Ray 2.60 docs](https://docs.ray.io/en/latest/data/shuffling-data.html)
- Ibis: 12.0.0 is dated 2026-02-07 on [PyPI](https://pypi.org/project/ibis-framework/) though the repo is active; it compiles to an engine rather than being one. Active releases: Dask 2026.11.0, PySpark 4.3.0 (2026-10-30), Ray 2.60.1, pandas 3.1.1 (2026-11-04), DataFusion 55.0.0, Daft 0.7.26 — PyPI.

| Engine | Join spills | Group-by spills | Window spills | Sort spills | Parts to run | Verdict here |
|---|---|---|---|---|---|---|
| DuckDB 1.5.6 / 2.0.x | yes | yes (not all aggregates) | yes | yes, strong | 1 wheel | **use; pin 1.5.6** |
| Polars 2.2 | equi only, since today | since 2.1 | yes, open deadlock | since 2.0 | 1 wheel | good in memory; revisit mid-2027 for spill |
| PyArrow | no evidence of spill | no evidence | none | no evidence | 1 wheel | I/O only |
| pandas 3 | no | no | no | no | 1 wheel | final small frames only |
| Dask / Spark | yes | yes | yes | yes | cluster or JVM | 16 to 28x slower at SF100 on one box |
| Ray Data | object store spill | same | none | same | Ray runtime | no |
| Ibis | as backend | as backend | as backend | as backend | + backend | no second backend, so no value |

(Cells without a citation above, i.e. the pandas row and the Dask/Spark/Ray operator cells, are general knowledge, not checked for this note.)

### Inferences
- 100 to 500 M narrow rows sits well inside what the sources show DuckDB sorting and grouping on 16 to 64 GB; a 150 M-row sort by (user, day) should take seconds in memory and under a couple of minutes with an 8 GB limit (extrapolated, not run).
- Write the SQL to avoid the known traps: **no** `list(... ORDER BY ...)`, **no** PIVOT, **no** window to take "newest 200". Instead `COPY (SELECT ... ORDER BY user_idx, day, item_idx) TO ...`, and take the newest 200 at read time through offsets. One blocking operator per statement; materialise to Parquet between steps.
- Engine-independent insurance: write purchase chunks hash-partitioned into e.g. 64 user buckets. Dedupe and sort run per bucket, so peak memory is ~1/64 of the table in any engine (150 M rows x 20 B / 64 = 47 MB raw), a failure is rerun per bucket, and a spill bug in any engine stops mattering. Sequential buckets concatenate into the global user order if `user_idx` is assigned bucket by bucket.
- Settings: `memory_limit` ~60 % of the container, `temp_directory` on a disk with at least 3x the table, `preserve_insertion_order=false`, threads = physical cores (fewer threads means less memory).
- DuckDB *database files* should not be the storage format (version coupling). Parquet is.

### Gaps
- I did not run DuckDB or Polars on this workload (neither is installed here, and installing needs the user's go-ahead). A one-hour trial, 150 M synthetic rows at `memory_limit='8GB'` with sort, join, dedupe, is the decisive check.
- The current db-benchmark report (generated 2026-08-17) has the 32 GB "small" machine at 1e8 and 1e9 rows, but results are only in images, so no figures extracted — [db-benchmark](https://duckdblabs.github.io/db-benchmark/).
- A frequently surfaced blog (16 GB Mac, 300 M rows, DuckDB 1.5.5 at 0.44 to 0.7 GB peak, Polars streaming killed) returned 403; seen only in search extracts, whose figures disagreed with each other, so treat as unverified — [Plain English](https://python.plainenglish.io/i-gave-a-16-gb-mac-a-26-gb-dataset-duckdb-answered-in-440-mb-of-ram-58db5f5acd4b).

## 3. Training-data formats and loaders

### Takeaway
For 100 to 500 M short-integer interactions: flat `.npy` columns sorted by (user, day) + an offsets array, opened with `np.load(mmap_mode="r")` or simply loaded into RAM, under a plain PyTorch map-style `Dataset` with a seeded permutation. Perfect shuffle, O(1) random access, trivial resume, zero new dependencies. Streaming formats solve a problem (hundreds of GB, image/text payloads, multi-node) this project does not have, and several are barely maintained.

### Cited Findings
- **Hugging Face `datasets`** (5.2.0, 2026-11-09): Arrow memory-mapped random access, but a shuffled map-style dataset can become "10x slower" because of the indices mapping, until `flatten_indices()` rewrites it. Iterable mode has only approximate shuffle (shard order + buffer, up to 10 input shards at a time) and resumes by skipping inside the current shard — [HF docs](https://huggingface.co/docs/datasets/en/about_mapstyle_vs_iterable)
- **MosaicML StreamingDataset**: last release v0.13.0 on 2025-07-15; repo not archived; six commits listed since 2026-01-22, all dependency bumps but one — [releases](https://github.com/mosaicml/streaming/releases). Maintenance mode in practice; no official statement found.
- **LitData**: active (0.2.76, 2026-09-30; commits Nov 2026); own chunked format via `optimize()`, can also read Parquet; `StreamingDataLoader.state_dict()`; permutation fixed by seed, epoch and chunk metadata; `spawn`/`forkserver` needed for Parquet with workers on Linux; mid-2026 README benchmarks are vendor-run on text and images — [README](https://github.com/Lightning-AI/litData)
- **WebDataset**: last release 1.0.2 on 2025-06-19, last commits Feb 2026 (types, CI) — [repo](https://github.com/webdataset/webdataset). Tar shards, sequential only.
- **Lance** (pylance 14.0.3, 2026-11-15): very active, 1,168 open issues and PRs; random access is its point, and LanceDB's `StreamingDataset` offers row-level or clumped deterministic shuffles seeded by seed + epoch; docs advise `num_workers=0` first, then forkserver/spawn — [LanceDB data loading](https://docs.lancedb.com/training/data-loading). Fork + workers deadlocks reported — [#3640](https://github.com/lance-format/lance/issues/3640)
- **TorchData**: last release **0.11.0 (2025-02-20/21)**, README matrix stops at torch 2.6 while torch is 2.15.0 (2026-10-28); commits continue (Nov 2026, mostly CI). `StatefulDataLoader` is a drop-in with `state_dict` — [repo](https://github.com/meta-pytorch/data). DataPipes and DataLoader2 were dropped — [2024 notice](https://pytorch.org/data/beta/what_is_torchdata_nodes.html). Core torch `DataLoader` on `main` still shows no `state_dict` (grep of [dataloader.py](https://github.com/pytorch/pytorch/blob/main/torch/utils/data/dataloader.py))
- **Ray Data**: see section 2; local buffer shuffle cut throughput to ~9 to 13 % of baseline — [Ray docs](https://docs.ray.io/en/latest/data/shuffling-data.html)
- **NVIDIA Merlin/NVTabular**: effectively dead: last NVTabular release 23.08 (2023-08-29), merlin-models 23.12, Merlin 24.06; since then only a few security/load fixes (2025-09 to 2026-05) — [NVTabular](https://github.com/NVIDIA-Merlin/NVTabular/releases), [Merlin](https://github.com/NVIDIA-Merlin/Merlin/releases)
- **DALI**: active (2.4.0, 2026-10-26) — [repo](https://github.com/NVIDIA/DALI)

| Format / loader | Shuffle | Random access | Resume | Status Nov 2026 | Fit here |
|---|---|---|---|---|---|
| **npy + offsets, torch DataLoader** | exact, seeded | O(1) | (epoch, step) + seed | numpy/torch core | **best** |
| **scipy CSR saved as 3 npy files** | exact by row | row slices | same | scipy core | **best for autoencoder/graph** |
| Parquet + PyArrow row groups | row-group + buffer | row group only | hand-written | active | source of truth, not the loader |
| HF datasets / Arrow | exact but up to 10x slower, or approximate | yes | yes (skips) | active | fine, adds nothing |
| LitData | chunk/seeded | yes via chunks | yes | active, 0.x | only at >100 GB |
| MosaicML Streaming | good (designed for it) | via shards | yes | low activity | no |
| WebDataset | buffer | no | weak | quiet | no (media) |
| Lance | row or clump, seeded | strong | yes | active, fast-moving | good, unneeded dependency |
| StatefulDataLoader | as sampler | as dataset | yes | no release for 21 months | skip |
| Ray Data/Train | approximate unless global | no | yes | active | no |
| NVTabular/Merlin | n/a | n/a | n/a | abandoned in practice | no |
| DALI | n/a | n/a | n/a | active | media; no |

(DALI/WebDataset/MosaicML shuffle and fit cells are general knowledge.)

### Inferences
Layout per dataset folder, built from one release and one cutoff:

```
datasets/<release>/<cutoff>/
  manifest.json       release id, cutoff, git sha, engine versions, seed, row counts, sha256 per file
  users.npy items.npy day.npy    rows sorted by (user_idx, day, item_idx), purchases strictly < cutoff
  off.npy             int64, len users+1
  item_album.npy item_band.npy item_label.npy item_release_day.npy      int32 lookups by item_idx
  item_tags.npy item_tag_off.npy     ragged tags (EmbeddingBag input)
  target_off.npy target_items.npy    purchases in [cutoff, cutoff+horizon), same users
  vocab.parquet       idx <-> raw id, built from pre-cutoff rows only
```

- **Sequence model**: `s = max(off[u], off[u+1]-L)`; left-pad in the collate. Use a `BatchSampler`-style dataset that takes a whole index array per `__getitem__` (`batch_size=None`), vectorised as measured (1.8 M users/s), `num_workers=0` or 2. Even simpler: build the 0.8 GB padded tensor once and index it on the GPU.
- **Two-tower**: index rows 0..N-1 for positives; all categorical features are `item_*` lookups moved to the device once.
- **Autoencoder / graph**: `items.npy` + `off.npy` *is* a CSR (indices + indptr); no second format. `torch.sparse_csr_tensor` or densify per batch. MPS sparse support was not checked; densify on CPU if needed.
- **LightGBM**: 11 M x 21 float32 fits trivially. Above that, write features per user bucket and use LightGBM's `Sequence`/binary Dataset file rather than another framework.
- **Resume** = (seed, epoch, step) and `torch.Generator().manual_seed(seed+epoch).permutation`. No stateful loader needed.
- **Leakage rules**: apply `day < cutoff` in the one first SQL step, before any vocabulary, popularity, tag count, graph or normaliser; same-day ties are excluded from train when day granularity is all there is; undated tables (memberships, tags as crawled today) cannot be cut by date, so they are a known leak: flag them in the manifest and ablate. Users first crawled after the cutoff still have past rows: decide by crawl date if simulating what was knowable.
- **When to reconsider**: > ~50 GB of training arrays, text/audio embeddings per event, or multi-node training. Lance (random access) or LitData would then be the candidates.

### Gaps
- No independent benchmark found comparing these loaders on short integer sequences; published ones use images/text. The measurement in section 1 fills this only for memmap, warm cache.

## 4. Orchestration

### Takeaway
One `build.py <step> --release --cutoff` with file-existence checks, run by cron locally or by the compute platform's own scheduler. Dagster, Prefect and Airflow add a server or a subscription to run two schedules.

### Cited Findings
- Modal Starter: $0 base, $30/month credits, **5 deployed crons**, CPU $0.0000131/core/s (~$0.047/core-h), memory $0.00000222/GiB/s (~$0.008/GiB-h), volumes $0.09/GiB-month with 1 TiB free; Team $250/month — [Modal pricing](https://modal.com/pricing). Billed on the higher of request and use; ephemeral disk up to 3 TiB, billed through memory at 20:1 — [Modal resources](https://modal.com/docs/guide/resources)
- Dagster+: since 2026-05-01 Solo and Starter are pay-as-you-go — [Dagster support](https://support.dagster.io/articles/3171123463-dagster-solo-and-starter-pricing-updates-may-2026); $10/month + $0.040/credit (aggregator-reported for Solo; credit rate also on [dagster.io/pricing](https://dagster.io/pricing)). OSS 1.13.31 (2026-11-19) is active.
- Prefect Cloud Hobby: free, 2 users, 1 workspace, reportedly 5 deployments and 500 serverless minutes, 7-day run retention — [Prefect pricing](https://www.prefect.io/pricing), [rate limits](https://docs.prefect.io/v3/concepts/rate-limits) (read through search extracts; sources differ on units)
- dbt: Fivetran and dbt Labs are now one company — [dbt](https://getdbt.com/blog/fivetran-and-dbt-are-one-company-now-here-s-what-that-means); SQLMesh was donated to the Linux Foundation — [LF](https://www.linuxfoundation.org/press/linux-foundation-welcomes-sqlmesh-project). dbt-core 1.12.7 (2026-11-12), dbt-duckdb 1.11.1 (2026-10-26), sqlmesh 0.236.4 (2026-10-22): all active on PyPI.
- Active on PyPI: Airflow 3.4.0, Kedro 1.8.0, Metaflow 2.19.41, Flyte 2.15.0 (Nov 2026). **Hamilton** (now Apache): last PyPI release 1.90.0 of 2026-04-25 under `sf-hamilton`, repo active.

| Option | New moving parts | Cost | Value for ~6 steps, 2 schedules, 1 person |
|---|---|---|---|
| cron/launchd + script | 0 | 0 | enough |
| Platform scheduler (Modal cron, Railway cron) | 0 beyond the platform | compute only | **best in cloud** |
| Make/just | 1 file | 0 | nice for file-based reruns |
| Hamilton / Kedro | library | 0 | code structure only; no need |
| dbt/SQLMesh + DuckDB | CLI + project | 0 | pays off at ~20+ SQL models; the array and LightGBM steps stay outside |
| Metaflow / Flyte | backend service for cloud | infra | no |
| Prefect / Dagster | server or SaaS | 0 to $10+/month | retries and a UI; revisit at >10 jobs |
| Airflow | scheduler + DB + webserver | infra | no |

(Value column and the non-priced rows: judgement.)

### Inferences
- Own arithmetic: a 4-core, 16 GiB, 1-hour nightly build on Modal is 4 x 0.047 + 16 x 0.008 = ~$0.32, ~$9.5/month, inside the $30 credit; 8 cores/32 GiB ~$0.63/h.
- Make every step idempotent and atomic: write to `<out>.tmp/`, validate, write `manifest.json` **last**; a folder without a manifest does not exist. That replaces most of an orchestrator.
- Failure alerting is one HTTP ping at the end of the job (dead-man's switch), not an orchestrator feature.

### Gaps
- Modal's docs page states no numeric max memory per Function. Airflow minimum resources not researched (ruled out).

## 5. Experiment tracking, model registry, data versioning

### Takeaway
Files in a bucket: one folder per run with `params.json`, `metrics.json`, the model, and the dataset manifest's hash; an index built by one DuckDB query over the JSON. If live curves are wanted, Trackio (local SQLite, W&B-compatible API). Immutable release folders are the data versioning; DVC/lakeFS are unnecessary.

### Cited Findings
- **MLflow** 3.18.0 (2026-11-03): since 3.7 the default tracking store is SQLite (`sqlite:///mlflow.db`); the `./mlruns` file store is in maintenance mode and deprecated — [backend store docs](https://mlflow.org/docs/latest/self-hosting/architecture/backend-store/), [#18534](https://github.com/mlflow/mlflow/issues/18534). One downstream PR reports 3.18 refusing the file store outright — [georgehadji/ocr #38](https://github.com/georgehadji/ocr/pull/38) (single report). So "MLflow as plain files" is no longer a durable plan; it means a database and, to share laptop and cloud, a server.
- **W&B**: pricing now redirects to CoreWeave (`coreweave.com/forge-pricing`). Free: up to 5 seats, 5 GB/month storage, "Designed for personal development of AI applications and models"; Pro from $60/month; no tracked-hours limit listed and no explicit commercial ban on the page — [CoreWeave Forge pricing](https://www.coreweave.com/forge-pricing). 5 GB is too small for models and arrays, fine for metrics. Older guides quoting 100 GB or $25 to $50 are stale.
- **Aim**: last release 3.29.1 (2025-05-08), last commit on default branch 2025-12-31 — [repo](https://github.com/aimhubio/aim). Avoid.
- **Trackio** (Hugging Face): 0.45.1 (2026-11-12), very active, 9 open issues and PRs; local-first SQLite, `wandb.init/log/finish`-compatible; optional self-hosted server or HF Space; still 0.x — [docs](https://huggingface.co/docs/trackio/index), [repo](https://github.com/gradio-app/trackio)
- **DVC**: joined lakeFS (Nov 2025), repo now `treeverse/dvc`, promised maintained and backward compatible — [FAQ](https://dvc.org/blog/dvc-joins-lakefs-your-questions-answered/); last PyPI release 3.67.1 (2026-03-31), repo active. lakeFS itself is a server.

### Inferences
- Registry = `models/<name>/<run-id>/` + a small `models/<name>/CURRENT.json` pointer, swapped atomically and only after the gate passes; rollback = rewrite the pointer. Nothing else is needed for one consumer.
- A release already is a version. Make it immutable and content-hash it; a dataset is (release id, cutoff, code sha, seed), so it can be deleted and rebuilt.
- Runs table: `SELECT * FROM read_json('runs/*/metrics.json', union_by_name=true)`. (Check on the pinned DuckDB: [#27806](https://github.com/duckdb/duckdb/issues/27806) was an OOM in `read_json` with `union_by_name` on 2.0.0, now closed.)

### Gaps
- Trackio with concurrent writers from several cloud containers was not verified.

## 6. Testing and validation

### Takeaway
A dozen SQL asserts run before the manifest is written, plus one leakage assert, beat any framework here.

### Cited Findings
- **pandera** 0.36.0 (2026-11-10), active: supports pandas, Polars, Ibis, PyArrow, DataFusion, PySpark; opt-in Narwhals backend since 0.32 — [supported libraries](https://pandera.readthedocs.io/en/stable/supported_libraries.html). DuckDB is not named directly; DuckDB-backed Ibis tables are not confirmed on that page.
- **Great Expectations** 1.25.0 (2026-11-12), active — [PyPI](https://pypi.org/project/great-expectations/). dbt tests need dbt (section 4).

### Inferences
Minimum set, all as `SELECT count(*)` that must be 0, or bounds against the previous release:
- duplicates on (user, item); null or negative ids; every foreign key resolves (item -> album -> band)
- dates within [site launch, crawl date]; share of rows with null date
- row/user/album counts >= previous release x 0.99 and <= x 1.2 (append-only must not shrink)
- `max(day) < cutoff` in every train array; `min(target day) >= cutoff`; train/target pair overlap = 0
- `off[0]==0`, `off[-1]==len(items)`, `np.all(np.diff(off)>=0)`, days non-decreasing within user
- **canary leak test**: corrupt all post-cutoff rows, rebuild; train-array sha256 must not change. One test, catches every leak path in the code.
- reproducibility: same release + cutoff built twice gives the same sha256 (so always ORDER BY a total key, e.g. (user, day, item); both DuckDB with `preserve_insertion_order=false` and Polars 2.x streaming give no order otherwise)

### Gaps
- Great Expectations not evaluated beyond its release status (heavier than needed).

## 7. Recommended stack and migration order

### Takeaway
Six parts, two new dependencies at most (DuckDB; optionally Trackio). Runs unchanged on the 64 GB laptop and in a 16 GB container.

### Cited Findings
- All component facts are cited in sections 2 to 6.

### Inferences
| Layer | Choice | Runner-up, and when |
|---|---|---|
| Raw | append-only Parquet chunks (as today), zstd, hash-bucketed by user | same |
| Engine | **DuckDB 1.5.6 pinned**, SQL files, 60 % memory limit; move to 2.0.x once >= 2.0.2 carries the OOM fixes (1.5 ends March 2027) | Polars 2.x for in-memory feature code when a dataframe API reads better; trust its spill only after #30811 closes |
| Release | immutable Parquet folder in a bucket + manifest | same |
| Training set | `.npy` + offsets per (release, cutoff) | Lance / LitData at > 50 GB |
| Loader | torch `DataLoader`, map-style, seeded permutation | padded tensor wholly on device |
| Schedule | platform cron / launchd | Dagster or Prefect at > 10 jobs |
| Tracking | JSON per run in bucket | Trackio for curves; W&B free if hosted UI wanted (metrics only) |
| Validation | SQL + numpy asserts | pandera at ~10+ dataframe functions |

Order of work, each independently useful:
1. Replace the pandas concat/join release step with DuckDB `COPY (... ) TO` (removes the 15 GB peak). Keep output schema, so downstream scripts do not change. Verify by row counts and an order-independent hash against the pandas release.
2. int32 ids + uint16 day everywhere (5x smaller than int64/object frames).
3. `.npy` + offsets writer with the cutoff and the canary leak test.
4. Candidate features per user bucket.
5. Manifests and run JSON.

Optional shortcut: do nothing but steps 2 and dtype hygiene. By the projection in section 1 the present pandas build reaches ~26.5 GB at 1 M users, which still fits a 32 GB container or the laptop. The case for DuckDB is cheaper containers, speed and headroom to 500 M rows, not impossibility.

### Gaps
- The projection assumes linear growth as given; not re-measured.
- DuckDB timings for this exact workload are extrapolated, not measured (see section 2 gaps).
