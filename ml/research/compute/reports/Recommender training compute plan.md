# Recommender training compute plan

> **Note, 2026-11-25:** Modal's Starter plan includes $30 of compute a month only once a card is on the account; before that it is $1 (read on the workspace's own usage page). The workspace's limit is set at $30.

2026-11-24. Evidence and every source: the four files in `../research_notes/Recommender training compute plan/`. Prices marked ✓ were read again on the vendor's own page for this plan; the rest are the notes'.

## Recommendation

| Piece | Choice | Why |
| --- | --- | --- |
| Compute | **Modal**, all jobs: build, predict, train | CPU, RAM and GPU chosen per job in one Python file, cron built in, billed by the second, $30 free a month ✓ |
| Storage | **Cloudflare R2**, plus a locked copy on Backblaze B2 | No charge to read it from any cloud, 10 GB free then $0.015/GB ✓; B2 ($6.95/TB ✓) can refuse deletes, R2 cannot version |
| Railway | Keeps the API, the upload and the SQLite archive as an ingest buffer | Works today; nothing on the phone or web changes |
| Pipeline | **DuckDB 1.5.6** SQL over Parquet, no orchestrator | Works on disk when memory runs out; 2.0 has open out-of-memory bugs |
| Training data | `.npy` arrays plus offsets, one folder per release and cutoff | PyTorch reads them memory-mapped, so size stops mattering; no new dependency |
| Models | LightGBM and scipy stay; plain **PyTorch**; `rectools` for sequence models | Merlin, LightFM, RecBole-GNN are dormant; Transformers4Rec gets security fixes only |
| Tracking | One JSON per run in the bucket, shown on the nights page | Nothing to operate |

**Fallback:** every job is a normal container run as `python -m jobs.<name>` against an S3 address, so Hugging Face Jobs or Cloud Run can take over in days.

## How it fits together

1. The Mac uploads answers to Railway, as now.
2. Railway seals every 20,000 answers into one immutable Parquet file on R2, with its checksum in a manifest.
3. **Nightly (Modal cron):** `build` reads the new parts and writes `releases/<date>/`; `predict` reads the release and the current model and writes lists, scenes and the Like index to `runs/<id>/`.
4. **Weekly, or by hand (Modal cron):** `train` reads a pinned release, writes a model and its scores. It becomes current only if it passes the gate, so a failed training never touches predictions.
5. Publishing is one pointer file, `current.json`. The Railway API polls it, checks the checksums, swaps. Rolling back is pointing it at the previous run.

| Job | Size | When |
| --- | --- | --- |
| build | 1 core, 16 GB, bursting | nightly |
| predict, scenes, like | 1 core, 8 to 16 GB, one function each | after build |
| train (LightGBM) | 1 to 4 cores, 9 to 16 GB | weekly |
| train (PyTorch) | L4 or A10, 24 GB of video memory | weekly or by hand |

## Cost a month

| | Today | Planned |
| --- | --- | --- |
| Railway | $16.50 (real) | about $7.40 (idle, volume, backups, $0.40 of egress) |
| Modal: nights $9.80, CPU training $1.80, GPU training 2 h a week on an L4 $8.90, a 10 min GPU predict a night $5.20 | | $25.60, inside the $30 credit: **$0** ✓ |
| R2 and B2 | | under $1 |
| **Total** | **$16.50** | **about $8** |

- GPU tuning comes on top: an A10 is $1.32 an hour with its CPU and RAM ✓. One sequence-model run is estimated at 1 to 4 hours today ($1 to $5), 3 to 14 hours at a million fans ($4 to $18).
- Modal bills the larger of what is asked for and what is used. Asking for 4 cores and 32 GB for the nights would cost $24.80 instead of $9.80.
- At a million fans today's pandas build would need about 26 GB and much longer nights, and would outgrow the credit. That is what the DuckDB step is for.

## Does the data fit in memory?

Mostly yes, which makes this simpler than assumed. At 150 M purchases (a million fans): the training arrays are about 0.9 GB, the fan × album matrix 1.2 GB, the newest-200 sequences 0.8 GB (arithmetic; a synthetic run on the Mac peaked at 3.7 GB). What does not fit is the pandas **build**, full album × album tables, and scoring the whole catalogue in one go. So: build on disk with DuckDB, train from memory-mapped files, and neither has a size limit to hit.

## Alternatives, and why not

| Option | Verdict |
| --- | --- |
| Railway CPU + Modal GPU | The smallest change and nearly the same cost. Stops at 24 GB, and a separate Railway service cannot mount the archive's volume |
| Hugging Face Jobs | Cheapest ($8 to $16) ✓ and most portable, but its CPU price is about 15 times under Modal's, so its speed is in doubt, and the next CPU size up is $1.00/h |
| Cloud Run jobs | Most standard, $32 to $57, capped at 32 GB, one modest GPU type |
| RunPod, Vast, Lambda | Rented machines; no scheduler found; stock low on several GPUs |
| AWS (Batch, S3) | Strongest storage controls; about $38 a month just to read S3 from another cloud, the most to operate |
| Fly, Railway GPUs | Fly ended GPUs in summer 2026; none found on Railway |

## Steps

Each is reversible, and nothing is deleted from the Mac or the Railway volume.

1. **Copy the data.** The R2 and B2 buckets; seal the backlog from the Mac's own archive (no egress charge); compare row counts and checksums with the server's.
2. **Seal as it arrives.** A small job on Railway writes new parts; two weeks in shadow.
3. **Run today's code on Modal** from R2, unchanged, beside Railway's night for a week. Same release in, same lists out.
4. **Split the schedules and switch the API** to the pointer; turn Railway's night off. Deploy the new recall test here.
5. **Replace the pandas build with DuckDB**, in 64 fan buckets, checked against the old build table by table.
6. **First GPU job.** Re-derive this plan's time and cost from its real seconds per epoch.
7. **Restore drill** from B2. Only after it passes is pruning the Railway archive even a question.

## What to train first

The research puts cheap things ahead of the GPU: (1) candidates from a fan's bands and labels, with age features in the ranker; (2) a directed graph of what is bought next, weighted by recency; (3) EASE on 40 to 60 thousand albums; then (4) ELSA, $0.50 to $2 a run; (5) a SASRec-type model with many negatives, $2 to $6 a run. Skip LightGCN, BERT4Rec and generative retrieval. These estimates and rankings come from papers, several read only as summaries.

## Risks and what is not checked

- **Modal can stop any job** and restart it (non-interruptible CPU costs 3×, GPU has no such option ✓). Each stage is its own function and training saves checkpoints. Logs last one day on the free plan ✓, so each run writes its own log to R2.
- **Not tested:** Modal's speed on this job, R2's speed into it, DuckDB on our tables, Modal's largest container (not published). Steps 3 and 5 test them before anything depends on them.
- **Privacy:** fans' purchase lists would sit with Cloudflare, Backblaze and Modal as well as Railway. Private buckets, one key per job, and BP-3 needs a decision before step 1.
- Railway had a security incident on 21 October (its blog lists the report and advice to rotate credentials ✓); the notes say environment variables could be decrypted in at most 1.85% of workspaces. The Bandpass service was made on 18 November, after it; older projects there may want their secrets rotated.
