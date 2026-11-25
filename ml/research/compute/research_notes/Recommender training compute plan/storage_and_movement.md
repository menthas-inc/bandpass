# Storage and data movement (checked 2026-11-24)

Prices are USD. "Verified" = read on the vendor page today. "Secondary" = the vendor page did not render for the fetcher, figure from another source, flagged each time. Derived dollar figures are arithmetic on those prices (assumptions stated), listed under Inferences.

## 1. Which store, and what does it cost?

### Takeaway
Cloudflare R2 is the best primary: zero egress to every compute cloud, 10 GB free then $0.015/GB-month, bucket locks, bucket-scoped keys and prefix-scoped temporary credentials. Backblaze B2 is the best second copy (compliance/governance object lock, $6.95/TB, keys that cannot delete). Railway Buckets exist and cost the same as R2 with free egress, but have no versioning, no object lock, no lifecycle, no backups, and run on Tigris, whose acquisition by Dropbox closed on 2026-11-17: use neither as the sole home of an irreplaceable archive.

### Cited Findings

**Comparison table**

| Store | Storage per GB-month | Egress | Requests (write-class / read-class) | Free tier | Versioning / lock | Key scoping |
|---|---|---|---|---|---|---|
| Cloudflare R2 | $0.015 (IA $0.01 + $0.01/GB retrieval, 30-day min) | $0 | $4.50/M, $0.36/M | 10 GB-mo, 1 M A, 10 M B | no versioning; bucket locks by prefix (admin-removable) | bucket; temp creds by prefix/object |
| Backblaze B2 | $0.00695 ($6.95/TB) | free to 3x avg storage, then $0.01/GB; free to partners (Cloudflare, Fastly, CoreWeave) | A/B/C free | 10 GB | Object Lock governance + compliance | bucket(s), name prefix, capabilities, expiry |
| AWS S3 Standard | $0.023 first 50 TB | ~$0.09/GB after 100 GB/mo free; free in region | $5/M, $0.40/M | egress only | full versioning + Object Lock | IAM, OIDC |
| GCS Standard (us-central1) | ~$0.020 (secondary) | $0.12/GiB first TiB tier | ~$5/M, ~$0.40/M (secondary) | 5 GB, 100 GB egress (secondary) | versioning + retention (not re-checked) | IAM, WIF |
| Tigris | $0.02 | $0 | $5/M, $0.50/M | 5 GB, 10 k A, 100 k B | not checked | not checked |
| Railway Buckets | $0.015, total rounded up to whole GB-mo | $0 out; upload from a Railway service billed $0.05/GB | free, unlimited | Free plan up to 10 GB-mo against credit | neither; no lifecycle, no backups | per-environment isolated credentials; no documented finer scoping |
| Hugging Face private bucket/dataset | 100 GB free; PRO $9/mo incl. 1 TB; then $18/TB | included | included | 100 GB private | buckets: none; dataset repos: full git history | token based |
| Modal Volume | $0.09/GiB above 1 TiB free | reads in Modal free | n/a | 1 TiB | none documented | Modal only, no S3 API documented |
| RunPod network volume | $0.07 (<1 TB) | no ingress/egress fee | n/a | none | not documented | RunPod only |
| Railway volume (today) | $0.15 | $0.05/GB | n/a | none | daily/weekly/monthly snapshots | one service only |

**R2**
- Storage $0.015, IA $0.01, Class A $4.50/M, Class B $0.36/M, egress free via S3 API, Workers API and r2.dev; free tier 10 GB-month, 1 M A, 10 M B (Standard only); deletes free. — [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- R2 Data Catalog is now GA under the name Basin Catalog (a managed Iceberg REST catalog inside an R2 bucket; old APIs still work but "will be deprecated"). — [Basin Catalog docs](https://developers.cloudflare.com/basin-catalog/)
- Basin Catalog: 1 M catalog operations/month included, then $9/M; compaction (only if switched on) 10 GB and 1 M objects included, then $0.005/GB and $2/M objects; snapshot expiration free; needs a linked card. — [Basin Catalog pricing](https://developers.cloudflare.com/basin-catalog/platform/pricing/). Pricing was announced 2026-05-11 and billing began 2026-08 — [announcement](https://developers.cloudflare.com/changelog/post/2026-05-11-r2-data-catalog-pricing-announced/), [billing enabled](https://developers.cloudflare.com/changelog/post/2026-08-03-r2-data-catalog-billing-enabled/). The 2025 beta post's higher compaction prices ($0.05/GB, $4/M) are superseded.
- S3 API: versioning and object lock are unimplemented; If-Match / If-None-Match on PutObject and CompleteMultipartUpload are implemented and atomic; SSE-C supported, SSE-KMS not; region `auto`. — [R2 S3 API](https://developers.cloudflare.com/r2/api/s3/api/)
- Strongly consistent reads after write, list and delete; permission changes take up to a minute; custom-domain caching relaxes consistency, the S3 API does not. A lost PutObject response can be checked by retrying with If-None-Match:* (412 = it had committed). — [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/)
- Encrypted at rest automatically, AES-256-GCM, Cloudflare-managed keys; TLS in transit. — [R2 data security](https://developers.cloudflare.com/r2/reference/data-security/)
- Eleven nines design durability, 99.9% availability SLA; the page warns durability does not protect against deletion and recommends bucket locks and bucket-scoped tokens. — [R2 durability](https://developers.cloudflare.com/r2/reference/durability/)
- Event notifications go to Cloudflare Queues, filterable by prefix/suffix; a pull consumer can read them over HTTP from outside Workers. — [R2 event notifications](https://developers.cloudflare.com/r2/buckets/event-notifications/)

**B2**
- $6.95/TB-month; first 10 GB free; egress free to 3x average stored, then $0.01/GB; partner egress (Cloudflare, Fastly, CoreWeave named) free regardless of volume; class A/B/C calls free, class D (event notifications) $0.004/10 k after 2,500/day. — [B2 pricing](https://www.backblaze.com/cloud-storage/pricing)
- The rise from $6 to $6.95/TB and free API calls took effect 2026-05-01. — [Backblaze update, reposted](https://noise.getoto.net/2026/03/17/backblaze-pricing-and-product-updates/). Conflict: Backblaze's own [transaction page](https://www.backblaze.com/cloud-storage/transaction-pricing) still shows a stale $0.005/GB storage figure; the pricing page is taken as current.
- App keys: restrict to one or several buckets, to a name prefix, to capabilities (writeFiles without deleteFiles is possible), and to an expiry under 1,000 days. — [B2 application keys](https://www.backblaze.com/docs/cloud-storage-application-keys)

**Railway**
- Buckets: $0.015/GB-month across all environments, fractional total rounded up; API operations and bucket egress free; Standard tier only; Hobby cap 1 TB combined, Pro unlimited; a hit hard usage limit blocks reads and writes. Uploads from a Railway service are service egress because buckets are public-network only. — [Railway bucket billing](https://docs.railway.com/storage-buckets/billing)
- Unsupported: SSE options, versioning, object locks, lifecycle configuration. No automatic backups or snapshots. Encrypted at rest. Private networking unavailable. Not public. Backed by Tigris. Deleted buckets restorable for 52 hours. — [Railway Storage Buckets](https://docs.railway.com/storage-buckets)
- Service egress $0.05/GB; volume $0.15/GB-month; Pro volumes up to 1 TB; no ingress price is listed. — [Railway plans](https://docs.railway.com/reference/pricing/plans)
- One volume per service, no replicas with a volume, short downtime on each redeploy, 3,000 read / 3,000 write IOPS. — [Railway volumes](https://docs.railway.com/reference/volumes)

**Tigris risk**
- Dropbox completed the Tigris acquisition on 2026-11-17. — [Dropbox blog](https://blog.dropbox.com/topics/company/dropbox-completes-acquisition-of-tigris-data); about $350 M, agreement 2026-11-03 — [8-K](https://www.sec.gov/Archives/edgar/data/0001467623/000146762326000056/dbx-20261103.htm)
- Tigris (not Dropbox) told customers product, API, pricing and zero egress stay the same while the deal was pending — [StorageReview](https://www.storagereview.com/news/dropbox-tigris-data-acquisition-350m-dbx-agent-cloud) (search summary only). The Dropbox completion post says nothing about pricing, egress, Railway or Fly. No Railway statement found.
- Prices: $0.02/GB-month, A $0.005/1 k, B $0.0005/1 k, egress $0. — [Tigris vs R2 docs](https://www.tigrisdata.com/docs/ai-agents/tigris-vs-cloudflare-r2/), [Tigris pricing](https://www.tigrisdata.com/pricing/) (latter seen through search only)

**AWS / GCS**
- S3 Standard $0.023/GB first 50 TB, PUT $0.000005, GET $0.0000004 each, Glacier Instant Retrieval $0.004/GB: AWS's price feed, US West (Oregon) section (the us-east-1 section was not reached; secondary sources give the same figures for us-east-1). — [AWS price feed](https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/s3/USD/current/s3.json), [secondary](https://www.opslyft.com/blog/amazon-s3-pricing-per-gb)
- First 100 GB/month internet egress free; same-region S3 transfer free; $0.09/GB appears on the page in an Ireland example (the us-east-1 table did not render). — [S3 pricing](https://aws.amazon.com/s3/pricing/)
- GCS us-central1 ~$0.020/GB, A $0.005/1 k, B $0.0004/1 k, 100 GB/month free egress: secondary, the official table did not render. — [nOps](https://www.nops.io/blog/google-cloud-storage-pricing/). GCP Premium-tier internet egress $0.12/GiB in the first tier. — [GCP network pricing](https://cloud.google.com/vpc/network-pricing) (search excerpt)

**Hugging Face**
- Private storage: free account 100 GB, PRO 1 TB included, then $18/TB-month. — [HF storage limits](https://huggingface.co/docs/hub/storage-limits). Egress and CDN included; PRO $9/month. — [HF pricing](https://huggingface.co/pricing)
- Storage Buckets: mutable, non-versioned, deletes immediate and permanent, S3-compatible API, `hf sync`, webhooks and a change stream. Dataset repos: full git history. — [HF Storage Buckets](https://huggingface.co/docs/hub/storage-buckets)

**Modal / RunPod**
- Modal Volumes $0.09/GiB-month, 1 TiB free; egress $0.04/GiB after 1 TiB/month on Starter. — [Modal pricing](https://modal.com/pricing)
- Modal egress billing started 2026-10-01; uploads through Cloud Bucket Mounts count as egress; downloads are ingress and not metered; Volume reads and writes do not count. — [Modal egress](https://modal.com/docs/guide/network-egress-billing)
- Modal Volumes: last-write-wins, no locking, `.commit()`/`.reload()`, SDK/CLI access from outside; no backup or versioning statement. — [Modal Volumes](https://modal.com/docs/guide/volumes)
- RunPod: network volume $0.07/GB-month under 1 TB, $0.05 above; no data ingress or egress fees. — [RunPod pricing](https://docs.runpod.io/pods/pricing)

### Inferences
- A job on a compute-cloud-local volume (Modal, RunPod) should be a cache only; the durable copy lives in R2. Modal's 1 TiB free Volume tier makes it a free cache for the current release.
- Hugging Face is financially free at this size (under 100 GB private) but is a poor fit for other people's purchase histories: personal-namespace tokens, a social platform, one visibility toggle (a documented CLI flag) away from public.
- Railway Buckets win only for convenience (one bill). If used at all, use for regenerable outputs, never raw.

### Gaps
- S3 and GCS versioning/lock/identity features in the table are general knowledge, not re-checked today.
- us-east-1 S3 and us-central1 GCS prices not read on the vendor's rendered table.
- Full B2 free-egress partner list (whether Modal or RunPod count) not confirmed; assume not.
- Tigris versioning, lock and key scoping not checked. No Railway statement on the Dropbox deal found.
- Whether Railway private-network traffic is billed: not stated on the [private networking page](https://docs.railway.com/private-networking).

## 2. What does the movement cost?

### Takeaway
Leaving Railway is cheap ($0.50 to $3.00 once, $1.50/month for 1 GB/day). Reading repeatedly is what separates the stores: R2, Railway Buckets, Tigris and HF cost $0, AWS about $38/month, GCS about $50 to $62/month, straight off the Railway volume $26/month.

### Cited Findings
- Railway service egress is $0.05/GB. — [Railway plans](https://docs.railway.com/reference/pricing/plans)
- R2 egress is free. — [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- B2 overage is $0.01/GB past 3x stored. — [B2 pricing](https://www.backblaze.com/cloud-storage/pricing)
- Modal does not meter downloads as egress. — [Modal egress](https://modal.com/docs/guide/network-egress-billing); RunPod has no ingress or egress fees. — [RunPod pricing](https://docs.runpod.io/pods/pricing)

### Inferences
All derived. Assumes 4 jobs/week (17.33/month), 30 GB read per job = 520 GB/month.

**Out of Railway**

| Move | Cost |
|---|---|
| 10 GB once | $0.50 |
| 16 GB once (all of today's archive + parts + release + index) | $0.80 |
| 60 GB once | $3.00 |
| 1 GB/day (30 GB/month) | $1.50/month |

(The same from the uploading laptop, if it still holds the originals, is $0 of Railway egress.)

**Reading 520 GB/month (egress only)**

| Store | Into Modal, RunPod, GCP or AWS | Per 30 GB job |
|---|---|---|
| R2 / Railway Bucket / Tigris / HF | $0 | $0 |
| B2, 40 GB stored | $4.00 | $0.30 past the allowance |
| B2, 100 GB stored | $2.20 | $0.30 past the allowance |
| S3 to another cloud (100 GB free) | $37.80 | $2.70 |
| S3 to EC2 same region | $0 | $0 |
| GCS to another cloud | $50.40 with 100 GB free, else $62.40 | $3.60 |
| Served from the Railway volume over HTTPS | $26.00 | $1.50 |

Ingress into the compute side is not charged by Modal or RunPod (cited); free ingress to AWS and GCP is standard but neither vendor table rendered today.

**Storage per month**

| | 40 GB | 100 GB |
|---|---|---|
| R2 | $0.45 | $1.35 |
| B2 | $0.21 | $0.63 |
| Railway Bucket | $0.60 | $1.50 |
| Tigris | $0.70 | $1.90 |
| GCS | $0.80 | $2.00 |
| S3 | $0.92 | $2.30 |
| RunPod network volume | $2.80 | $7.00 |
| Railway volume | $6.00 | $15.00 |
| Modal Volume | $0 | $0 |

- Requests are noise: 30 GB in 8 MiB ranges is about 3,600 GETs per job, about 62 k/month, inside R2's 10 M free (and $0.02 if not free). Polling a pointer once a minute is 43,200 Class B/month, also free.
- **Total for R2 + B2 copy + Railway egress at 40 GB: about $2.16/month ($0.45 + $0.21 + $1.50) for the primary upload; a second $1.50 if the B2 copy is also uploaded from Railway. Copy R2 to B2 from a job or the laptop instead: R2 egress is free.** At 100 GB: $3.48/month on the same basis.

### Gaps
- Actual throughput (MB/s) from R2 to Modal, RunPod and GCP was not measured or sourced; time one 3 GB release pull before choosing.

## 3. How do we get an append-only SQLite archive into a bucket?

### Takeaway
Export new rows to immutable Parquet parts keyed by id range, verify each by reading it back, register it in a manifest, and keep SQLite as the ingest buffer. Do not use Litestream on the archive: it is opaque to DuckDB and its default daily full snapshot costs more than everything else here. Litestream (or a nightly backup copy) suits only the small live database of user state.

### Cited Findings
- Litestream v0.5 ships LTX files to one replica per database; checksums and contiguous transaction ids are checked; asynchronous, so recent writes can be lost; a full snapshot every 24 h by default; default retention 24 h. — [how it works](https://litestream.io/how-it-works/), [config](https://litestream.io/reference/config/)
- One `replica` per database since v0.5.0; the docs suggest provider replication or several instances for extra destinations. `retention.enabled: false` (v0.5.8+) keeps remote files so the key needs no delete permission. — [config](https://litestream.io/reference/config/)
- Litestream docs warn R2 DeleteObjects may return 200 "Deleted" while files remain; workaround is a lifecycle rule on the prefix. — [troubleshooting](https://litestream.io/docs/troubleshooting/)
- Community report on 0.5.17 (third party): two processes during a deploy overlap, a corrupt L0 file silently stalling compaction, a connection leak fixed upstream but unreleased. — [litestream-ruby issue 84](https://github.com/fractaledmind/litestream-ruby/issues/84)
- Early v0.5.0 reliability complaints. — [mtlynch](https://mtlynch.io/notes/hold-off-on-litestream-0.5.0/)
- `sqlite3_rsync` makes a consistent point-in-time copy of a live database, about 20 KB for a near-identical 500 MB database; needs the binary on both ends and one side local (over SSH); WAL and page-size requirements lifted in 3.50.0. Plain rsync of a live database can produce a corrupt mix. — [sqlite.org](https://www.sqlite.org/rsync.html)
- R2 multipart: all parts except the last must be the same size; multipart ETag is not an MD5 of the object. — [R2 multipart](https://developers.cloudflare.com/r2/objects/multipart-objects/). This breaks some writers. — [arrow issue 41506](https://github.com/apache/arrow/issues/41506), [polars docs on cloud storage](https://docs.pola.rs/user-guide/io/cloud-storage)
- R2 conditional PutObject is atomic, so If-None-Match:* gives create-once. — [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/)
- Bucket locks block overwrite and delete, by prefix, for a duration, to a date or indefinitely; an administrator can remove the rule. — [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/)

### Inferences

| Pattern | Integrity | Queryable by jobs | Railway egress | Verdict |
|---|---|---|---|---|
| Litestream on the 7.6 GB archive | LTX checksums | no (restore first, or VFS) | daily snapshot $11.40/month now, $45 at 30 GB, $90 at 60 GB, unless the interval is raised | no |
| `VACUUM INTO` / backup + full upload | integrity_check on a copy | no | same order as above | weekly at most, as a belt |
| sqlite3_rsync | good | no | tiny | bucket is not a SQLite host; useful only laptop to VPS |
| **Immutable Parquet parts by id range** | row count, id range, per-row and file sha256 | yes, directly | only new bytes (0.26 to 1.05 GB/day at 20 to 80 k rows) | **use** |
| Dual-write from the API per upload batch | batch checksum exists already | poor (many tiny objects) | only new bytes | good extra durability for the un-sealed tail; add only if a day's loss window is too long |

- Rows average about 13.1 KB (7.6 GB / 580 k), so one part per 20 k rows is about 260 MB: big enough for DuckDB, below any multipart need. Single PutObject avoids both R2's equal-parts rule and the non-MD5 ETag.
- **Part format**: columns `id, endpoint, key, fetched_at, sha256, body_deflated` (bodies kept as the exact deflated BLOB, page compression off or zstd level 1 since deflate is already dense). Per-row sha256 makes it possible to prove that a row in Parquet equals the row in SQLite.
- **Sealing a part** (idempotent, resumable): (1) pick the closed id range `[last_sealed+1, last_sealed+20000]`; require that no id below the maximum can still be inserted (single writer, autoincrement) or that all pending upload batches are complete; (2) write to a local temp file; (3) re-read it with DuckDB, compare count, min and max id, and the sha256 of every row against SQLite; (4) PUT `raw/v1/ids=000580001-000600000.parquet` with If-None-Match:* and a SHA-256 header; a 412 means it exists: HEAD it and compare, never overwrite; (5) GET it back once and hash; (6) append to the manifest (next section). Only then does SQLite get the "sealed" mark.
- The last sealed id is in the manifest, not only in SQLite, so losing the volume loses at most the un-sealed tail plus what the laptop can re-send.
- The existing parsed Parquet parts are already immutable chunks: they upload the same way under `parsed/v1/`.

### Gaps
- No vendor-recommended recipe for sealing rows from SQLite into Parquet was found; the steps above are this note's design.
- Litestream's dedicated R2 guide page returned 404; R2 is not listed in its provider table on the config page. Treat R2 support as usable but second class.
- Arrow/Polars current behaviour against R2's equal-parts rule not confirmed; single PUT of a local file avoids the question.

## 4. What table layout and versioning?

### Takeaway
Plain Parquet plus a small JSON manifest per release. One writer and a few readers do not need a catalog; DuckLake 1.1 is the natural step if multi-table snapshots or row deletes become frequent, and Basin Catalog/Iceberg only if non-DuckDB engines need to write.

### Cited Findings
- DuckLake format is at 1.1 stable (1.0 catalogs migrate automatically on request). — [DuckLake spec](https://ducklake.select/docs/stable/specification/introduction)
- A DuckDB-file catalog allows one process at a time unless all attach READ_ONLY; SQLite catalogs are single-writer with retries; Postgres is recommended for multiple remote clients. — [catalog databases](https://ducklake.select/docs/stable/duckdb/usage/choosing_a_catalog_database)
- DuckLake snapshots carry author, message and extra info. — [snapshots](https://ducklake.select/docs/stable/duckdb/usage/snapshots). The documented recipe for hosting a read-only DuckLake with a DuckDB catalog file uses a **public** bucket over HTTPS. — [guide](https://ducklake.select/docs/stable/duckdb/guides/public_ducklake_on_object_storage)
- DuckDB 2.0 docs: Iceberg direct reads are read-only, writes need an attached REST catalog; time travel by snapshot id or timestamp. — [DuckDB Iceberg](https://duckdb.org/docs/2.0/core_extensions/iceberg/overview.html). It documents attaching the R2 catalog with a token. — [catalogs](https://duckdb.org/docs/2.0/core_extensions/iceberg/catalogs.html)
- DuckDB reads R2 with `CREATE SECRET (TYPE r2, KEY_ID, SECRET, ACCOUNT_ID)` and `read_parquet('r2://bucket/...')`. — [DuckDB R2](https://duckdb.org/docs/2.0/guides/network_cloud_storage/cloudflare_r2_import.html)
- Lance/LanceDB: row-level random access and table versions (checkout, restore). — [LanceDB](https://docs.lancedb.com/lance)

### Inferences

| Layout | For this case | When to move to it |
|---|---|---|
| **Parquet + manifest** | No service, no lock-in, readable by DuckDB, Polars, PyArrow; release = a file list | now |
| DuckLake 1.1 | Small catalog, real snapshots; catalog file becomes another thing to back up and to publish atomically; hosted read-only recipe assumes a public bucket | row-level deletes (erasure requests) or many tables changing together |
| Iceberg on Basin Catalog | Free at this scale, but adds metadata and compaction, a card, a token with Admin permission (the only R2 token type listed with catalog access, [R2 tokens](https://developers.cloudflare.com/r2/api/tokens/)), and product-rename churn | several engines writing |
| Lance | Fast row lookup, vectors | training loaders needing shuffled random access beyond memory, or vector search; keep Parquet as source |

- Reproducible training needs only: `releases/<date>-<git sha>/manifest.json` listing every file's key, size, sha256, row count and the raw id watermark, with files either written under the release prefix or referenced from `parsed/`. A training run records the manifest's own sha256 in its output. Reference unchanged files rather than copying to keep a nightly 3 GB release from costing 3 GB each time (full copies: 30 x 3 GB = 90 GB/month retained).
- Larger than memory: keep partitions by id range or month and row groups around 100 k rows; DuckDB and Polars stream and prune on Parquet statistics. Download the release once per job to local SSD and read it there, instead of range-reading over the network.

### Gaps
- Whether a private R2 bucket works for a read-only DuckLake DuckDB catalog was not verified.
- Lance object-store commit behaviour on R2 not verified.

## 5. How do jobs authenticate and return outputs?

### Takeaway
Jobs get a bucket-scoped read-only R2 key for data and a write key for an outputs bucket only. They write to a run prefix, then flip one small pointer object with a conditional PUT; the API polls the pointer's ETag, verifies hashes, swaps atomically. No webhook needed.

### Cited Findings
- R2 tokens: Object Read only or Object Read & Write limited to named buckets, with expiry for account tokens. — [R2 tokens](https://developers.cloudflare.com/r2/api/tokens/)
- R2 temporary credentials: one bucket, optional prefix or exact-object limits, presets or specific actions (actions only with local signing), never above the parent token; made by the API or signed locally (HS256). — [temporary credentials](https://developers.cloudflare.com/r2/api/s3/temporary-credentials/)
- Modal CloudBucketMount supports S3, R2 and GCS, read_only and key_prefix; R2 needs a static token with read, write, list; temporary credentials work but are not renewed; no append, no seek-writes. — [Modal](https://modal.com/docs/guide/cloud-bucket-mounts)
- Modal OIDC is documented for AWS (and mentioned for GCP, Vault, Azure); R2 is not mentioned. — [Modal OIDC](https://modal.com/docs/guide/oidc-integration)
- If-Match on PutObject rejects a write if the object changed (412); If-None-Match:* rejects if it exists. — [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html); same on R2 — [R2 S3 API](https://developers.cloudflare.com/r2/api/s3/api/)

### Inferences
- **Keys** (one per actor, none with admin rights): `ingest-writer` (API, read/write on `raw` and `parsed`, made append-only in practice by the bucket lock), `trainer-read` (Modal/RunPod, read-only on `parsed` and `releases`, not `raw` unless a job needs it), `outputs-write` (trainer, `outputs` bucket only), `api-read` (API, read-only on `outputs`), `backup-reader` (read-only on all, held by the backup job). Put trainer keys in the platform's secret store with an expiry.
- For RunPod and other clouds, the API can mint prefix-scoped temporary credentials per job so no static key sits on third-party disks.
- Presigned URLs suit the laptop: the API signs a PUT for each new upload batch file. Not needed while the laptop already posts to the API.
- Download to local disk rather than mounting: simpler, faster for repeated scans, and no renewal trap.
- **Publish**: job writes `outputs/runs/<run_id>/{index.bin,lists/*.json,model.*,manifest.json}`, HEADs everything, then PUTs `outputs/current.json` `{run_id, manifest_sha256, created_at, raw_watermark}` with If-Match on the previous ETag (two jobs cannot both win). Pointer objects are the only mutable keys and must live outside any locked prefix.
- **API side**: poll `current.json` with If-None-Match every 1 to 5 minutes; on change download to `/data/next-<run_id>`, verify the manifest hashes and a smoke check (index loads, a known id returns results), fsync, rename, reload, keep the previous two on disk. Pull into Railway has no listed ingress charge; the 1.4 GB index nightly costs nothing in R2 egress.
- **Rollback**: write the previous run_id into `current.json`. Keep the last N runs by lifecycle rule on `outputs/runs/` (no lock there, they are regenerable).
- Optional: a webhook to the API as a "check now" hint. R2 event notifications plus a Queue pull consumer would also work but add a component to avoid a poll that costs nothing.

### Gaps
- R2 temporary-credential TTL bounds not on the page read.
- No evidence found that R2 accepts OIDC federation from Modal, RunPod or GCP; assume static scoped keys or locally signed temporary credentials.

## 6. Backups and disaster recovery

### Takeaway
Three copies of raw: Railway volume (ingest buffer), R2 locked bucket (source of truth), B2 with Object Lock (other vendor, other account). Restore tests matter more than another copy. Railway volume backups are not sufficient as growth approaches half the volume.

### Cited Findings
- Railway volume backups: daily kept 6 days, weekly 27, monthly 89; incremental, billed at volume rates; restore only in the same project and environment; wiping a volume deletes its backups; a manual backup is capped at 50% of the volume's size. — [Railway backups](https://docs.railway.com/reference/backups)
- R2 bucket locks take precedence over lifecycle; blocked calls return 409 `ObjectLockedByBucketPolicy`; admins can remove a rule. — [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/)
- B2 Object Lock: compliance mode cannot be removed by any user, only extended; governance mode can be overridden with the right capability; usable through the S3 API; no extra charge. — [B2 Object Lock](https://www.backblaze.com/docs/cloud-storage-object-lock)
- B2 keys can write without deleting. — [B2 keys](https://www.backblaze.com/docs/cloud-storage-application-keys)
- Railway Buckets: no versioning, lock or backups. — [Railway Buckets](https://docs.railway.com/storage-buckets)

### Inferences
- **Near-term limit**: on a 50 GB volume a manual backup stops at 25 GB of data. The volume is at about 16 GB in the four listed items, so 3-4x growth breaks it. Moving raw and parsed off the volume removes the pressure.
- Use **governance** mode on B2 rather than compliance: the data is about other people, and compliance mode would make an erasure request impossible to honour before expiry. Same reason to prefer a bucket-lock duration (e.g. 90 days, rolling by new uploads) over "indefinite" on R2, with a documented break-glass procedure. The trade-off: governance and bucket locks stop accidents and leaked job keys, not a compromised admin account, so use separate logins with 2FA for the two vendors.
- The B2 copy is a job that lists R2, copies keys missing in B2, and compares sha256 from the manifest. R2 egress is free, so run it from anywhere; schedule daily after sealing. Run it from a place that does not hold delete rights on both.
- Encryption: R2 and B2 encrypt at rest with vendor keys (B2 SSE not re-checked). If the owner wants the vendor unable to read it, encrypt parts client-side with `age` before upload to B2 (backup only); doing that on the primary would stop DuckDB reading in place. Keep the key outside both clouds.
- **Restore drill** (monthly, scripted): fresh machine, fetch manifest from B2, rebuild SQLite from Parquet parts, compare row count, id range and a full per-row sha256 roll-up to the manifest. If the laptop still holds its own copy of the collected bodies, it is another independent origin: keep it until this drill has passed.

### Gaps
- B2 SSE-B2 default and region choice not re-checked.

## 7. Recommendation and migration path

### Takeaway
R2 primary + B2 locked copy, immutable Parquet parts with a manifest, SQLite kept as the ingest buffer on Railway, outputs returned through a pointer object. About $2 to $4 a month plus one-off egress under $1.

### Cited Findings
- R2: zero egress, 10 GB free, strong consistency, atomic conditional writes. — [pricing](https://developers.cloudflare.com/r2/pricing/), [consistency](https://developers.cloudflare.com/r2/reference/consistency/)
- B2: 10 GB free, Object Lock, $6.95/TB. — [pricing](https://www.backblaze.com/cloud-storage/pricing), [lock](https://www.backblaze.com/docs/cloud-storage-object-lock)

### Inferences

**Layout**

```
R2 account (private buckets, no public access)
  raw-archive/           lock 90 d on prefix v1/ ; writer: API only
    v1/ids=<a>-<b>.parquet        # immutable, ~20k rows, ~260 MB
    manifest/<n>.json             # append-only list: key,size,sha256,rows,min,max
  parsed/                writer: API or the parser job
    v1/part=<n>.parquet           # today's 4 GB of chunks
  releases/              writer: build job; training reads here
    <date>-<sha>/manifest.json + files (or references into parsed/)
    current.json                  # pointer (If-Match)
  outputs/               writer: trainer; reader: API
    runs/<run_id>/{index.bin,lists/,model,manifest.json}
    current.json                  # pointer (If-Match)
B2 (second vendor): raw-archive + parsed + release manifests, Object Lock governance 90 d
Modal Volume / RunPod disk: cache of the current release only
Railway volume: SQLite ingest buffer + live user DB + last 2 outputs
```

(With an indefinitely locked prefix, a re-encode of raw means a new `v2/` prefix, never an overwrite.)

**Migration, each step reversible; nothing is deleted until step 7**
1. Create R2 buckets (pick location hint near Railway's region), the five keys, and the lock on `raw-archive/v1/` (apply after a dry run, since a lock blocks correcting mistakes). Create B2 bucket with Object Lock enabled at creation and a key without `deleteFiles`.
2. Take a consistent copy: `VACUUM INTO` (or `.backup`) of the archive, `PRAGMA integrity_check`, and record row count, max id and per-row sha256 roll-up. This is the baseline.
3. Seal the backlog offline from that copy: about 580 k rows in 29 parts of 20 k, verified as in section 3. Run it from the laptop if it still holds the originals ($0 of Railway egress), else from Railway ($0.38 at $0.05/GB for 7.6 GB; $0.80 for the 16 GB total).
4. Upload parsed parts and the current release; point DuckDB at `r2://` and compare row counts and a few aggregates against the volume.
5. Add the sealing job to the nightly (or every 20 k rows) and a daily R2 to B2 copy. Run in shadow for two weeks with the volume still authoritative.
6. Switch readers one at a time: training/prediction jobs first (read release from R2), then the API's outputs (pointer + hash check), keeping the old in-place path as fallback for one release.
7. Restore drill from B2 to a clean machine. Only after that, prune sealed rows from the SQLite buffer (keep a 30-day tail) and then shrink or drop the volume backups' reliance. Pruning is destructive and belongs to the owner's own command. Do not remove any existing laptop or Railway copy before this step.
8. Later, only if needed: DuckLake 1.1 over the same Parquet (register existing files, no rewrite needed in principle, not verified), or Basin Catalog.

**Why not the alternatives**
- Railway Bucket as primary: equal price, but no lock, versioning or backup, and a provider that changed owner a week ago.
- S3: best governance (versioning, Object Lock, OIDC with Modal) but about $38/month to read from another cloud. Right only if all compute moves to AWS in one region.
- GCS: same shape, about $50 to $62/month.
- Litestream replica as the archive: not queryable, snapshot egress above.
- Hugging Face: free, wrong privacy posture.

### Gaps
- Not tested here: any upload, any lock, any key, R2 throughput from the chosen compute, DuckDB 2.0 against R2 with the project's own file shapes.
- Legal assessment of holding others' purchase histories (retention limits, erasure) is out of scope and not researched.
