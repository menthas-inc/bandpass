# ml/dataset: the research dataset as versioned Parquet

Built from crawl snapshots, never the live `crawl.db`. Releases live in `ml/data/dataset/v<N>/` (outside the repo, with
the rest of the data); each is self-contained: `tables/*.parquet`, `manifest.json` (row counts, sha256 of
every file, the source snapshot and its max response id, coverage stats), `DATACARD.md` and a copy of `bench.py`.

## Build or extend

```
curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/snapshot -d '{}'   # a fresh snapshot
ml/bin/py dataset/build.py                      # newest snapshot -> the next version (v2, v3, ...)
ml/bin/py dataset/build.py --snapshot /work/data/snapshots/crawl-X.db --version v1
ml/bin/py dataset/build.py --snapshot /work/data/snapshots/crawl-X.db --upto 65594 --patch-requester r3-dataset --version v1p
```

- **Incremental.** Responses are parsed once into `ml/data/dataset/parts/` in chunks of 1,000 ids; a chunk below the
  source's max id is sealed and never re-read. A new snapshot parses only the new tail (the 11 GB pin parses in about
  four minutes in a 3 GB container; 25,000 new responses in under two). The release step re-derives every table from
  the parts in about 90 s; it peaked at 2.3 GB on v2 (69 k responses), so it still fits `ml/bin/py`. When a release
  dies silently (exit 137) the data has outgrown 3 GB: run it as `ml/bin/py --heavy dataset/build.py`.
- **Checks fail loudly** (`DataError`, nothing written): only numeric or vocabulary columns (no names, URLs or free
  text), unique keys, positive ids, dates inside [2008, newest fetch], every collection fan has a page row, the person
  is exactly one fan and in no design, pi in (0, 1], the track-to-album fold agrees with the pages on 99%+, the
  uniform holdout is present, and a newer release never has fewer page fans, edges, lists or memberships than the
  last one.
- `ml/bin/py dataset/test_dataset.py` checks the small parts (date parsing, the k-core, buckets and seeds against evalkit).
- Release folders are written to `<version>.tmp` and renamed, so a failed build never leaves a half release.

## Load it (one line)

```python
import sys; sys.path.insert(0, "ml/data/dataset/v1"); import bench
s = bench.load("ml/data/dataset/v1").split("RH", population="uniform", bucket="val")
```

`split` takes `RH`, `RHC` or `TC` (`T=` a cutoff), a population (`uniform`, `R0`, `ooe`, `offw`, `offworld-r0`,
`design-v3`, `next-5plus`, or any design name), a bucket (`train`, `val`; `locked` raises unless
`BANDPASS_OPEN_LOCKED=final`) and a unit (`album`, `track`, `band`, `label`).

- **Parity with the round-3 harness holds on v1p only** (the pin plus the person's 17-call re-crawl, built with
  `--upto 65594 --patch-requester r3-dataset`): RH 97.1% identical target sets, RHC 98.7%, TC 100%
  (`ml/research/r3/dataset/notes.md`, out/parity-compare-v1p.log). v1 (the person truncated to 880 items) and v2 (a later snapshot) do not
  reproduce it: hidden sets are seeded draws over each fan's *current* page, so they are redrawn whenever a page grows.
- **Comparing across releases needs frozen cases.** `s.freeze(path)` writes the cases; `D.split(frozen=path)` on any
  later release scores those same cases (the case fan's own row is its frozen history, its targets leave every source,
  everyone else's edges are the new release's). The round-3 manifests are in `ml/data/dataset/frozen/r3-v1p-*.parquet`.
  A delta between two releases is only reported paired on frozen cases.

## Where it may go

Nowhere off this laptop (BRIEF: "All of it stays on this laptop"). A release holds the person's fan id and dated
collection and about 347 k other fans' ids with dated purchases. `python bench.py` in a release folder verifies every
sha256 and prints each protocol's size; it needs only pandas, numpy, scipy and pyarrow, so it also runs outside Docker
on this machine.
