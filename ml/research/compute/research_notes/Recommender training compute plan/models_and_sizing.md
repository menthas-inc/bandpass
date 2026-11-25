# Recommender frameworks, models and the hardware they need (state on 2026-11-24)

Conventions used throughout. **[M]** = measured number from a source. **[E]** = my arithmetic or extrapolation, with the assumption stated. GPU prices are the ones in the brief ($0.6 for a 16-24 GB card, about $1.2 for A10G class, up to $2.5 for A100 class); they were not researched here. GitHub dates were read from the GitHub API on 2026-11-24.

Scale used in the arithmetic: "now" = 280 k users x 98 events = 27 M sequence tokens, 35 M interactions; "later" = 1 M users x 100 = 100 M tokens. Catalogue tiers: 150-250 k items (10-50+ buyers), 710 k items (5+ buyers), 1.9 M items (all).

## 1. Which libraries are alive and fit 700 k items x 1 M users?

### Takeaway
Use **RecTools** as the transformer baseline library, with **RePlay** as the fallback when the batch or catalogue outgrows it (it streams Parquet batches and has bounded-memory two-tower and grouped sampled losses). Everything linear or graph-like is small enough to keep as scipy / plain PyTorch. NVIDIA Merlin, LightFM, Spotlight, RecBole-GNN and the original Elliot are dead or dormant; RecBole is barely maintained.

### Cited Findings

Maintenance table (last release; last commit on the default branch; licence), all [M] from the GitHub API:

| Library | Last release | Last commit | Licence | Verdict |
|---|---|---|---|---|
| [RecTools](https://github.com/MTSWebServices/RecTools) (moved from MobileTeleSystems to MTSWebServices) | v0.19.0, 2026-06-12 | 2026-06-13 | Apache-2.0 | Alive. Best SASRec / eSASRec / HSTU in pip form |
| [RePlay](https://github.com/sb-ai-lab/RePlay) (Sber) | v0.23.0, 2026-11-12 | 2026-11-12 | Apache-2.0 | Alive, most active. Scale-oriented SASRec and TwoTower |
| [Cornac](https://github.com/PreferredAI/cornac) | v3.2.0, 2026-11-13 | 2026-11-24 | Apache-2.0 | Alive, research breadth, not scale |
| [LensKit](https://github.com/lenskit/lkpy) | v2026.5.0, 2026-11-19 | 2026-11-24 | not detected by GitHub | Alive, evaluation oriented |
| [implicit](https://github.com/benfred/implicit) | v0.7.3, 2026-05-08 | 2026-05-08 | MIT | Alive, low traffic. iALS, BPR, KNN |
| [RecBole](https://github.com/RUCAIBox/RecBole) | v1.2.1, 2025-02-23 | 2026-11-23 | MIT | Near dormant: one bug-fix PR merged since Feb 2025 ([commits](https://github.com/RUCAIBox/RecBole/commits)) |
| [RecBole-GNN](https://github.com/RUCAIBox/RecBole-GNN) | v0.1.0, 2022-04-07 | 2023-10-30 | MIT | Dead |
| [ReChorus](https://github.com/THUwangcy/ReChorus) | none | 2026-02-11 | MIT | Research code |
| [Elliot](https://github.com/sisinflab/elliot) | v0.3.1, 2021-07-08 | 2025-12-14 | Apache-2.0 | Dormant; same lab now ships [WarpRec](https://github.com/sisinflab/warprec) (pushed 2026-11-16) |
| [LightFM](https://github.com/lyst/lightfm) | 1.17, 2023-03-20 | 2023-04-30 | Apache-2.0 | Dead. RePlay states it is "discontinued" and needs a patched fork for Python 3.12 ([README](https://github.com/sb-ai-lab/RePlay)); RecTools ships its own fork `rectools-lightfm` ([pyproject](https://github.com/MTSWebServices/RecTools/blob/main/pyproject.toml)) |
| [Spotlight](https://github.com/maciejkula/spotlight) | v0.1.6, 2019-09-08 | 2020-02-09 | MIT | Dead |
| [Transformers4Rec](https://github.com/NVIDIA-Merlin/Transformers4Rec) | v23.12, 2024-01-11 | 2026-08-23 (security fixes only, [commits](https://github.com/NVIDIA-Merlin/Transformers4Rec/commits)) | Apache-2.0 | Security-only |
| [Merlin Models](https://github.com/NVIDIA-Merlin/models) | v23.12, 2024-01-09 | 2024-04-25 | Apache-2.0 | Dead |
| [NVIDIA recsys-examples](https://github.com/NVIDIA/recsys-examples) | v26.10, 2026-11-17 | 2026-11-23 | not detected by GitHub | Alive, NVIDIA's actual successor: HSTU, semantic-ID GR, DynamicEmb on TorchRec + Megatron; benchmarks on H100/B200. Data-centre oriented |
| [TorchRec](https://github.com/meta-pytorch/torchrec) | v1.9.2-rc3, 2026-09-30 | 2026-11-24 | BSD-3 | Alive. For sharded embedding tables |
| [PyG](https://github.com/pyg-team/pytorch_geometric) | 2.8.1, 2026-10-06 | 2026-11-06 | MIT | Alive. General GNN |
| [Recommenders (ex Microsoft)](https://github.com/recommenders-team/recommenders) | 1.2.1, 2024-12-24 | 2026-11-05 | MIT | Notebooks and utilities |
| [LibRecommender](https://github.com/massquantity/LibRecommender) | v1.5.2, 2025-07-17 | 2025-07-17 | MIT | Slow |
| [Gorse](https://github.com/gorse-io/gorse) | v0.6.0-alpha.1, 2026-10-28 | 2026-11-25 | Apache-2.0 | Alive, but a serving engine in Go, not a research library |
| [elsarec / ELSA](https://github.com/recombee/ELSA) | v0.1.4, 2023-07-30 | 2024-08-15 | MIT | Frozen but tiny (one PyTorch module) |
| [sansa](https://github.com/glami/sansa) | v1.1.0, 2024-04-15 | 2025-11-21 (README) | Apache-2.0 | Frozen; needs SuiteSparse / scikit-sparse |
| [gSASRec-pytorch](https://github.com/asash/gSASRec-pytorch) | none | 2024-02-23 | Apache-2.0 | Frozen reference code |
| [SASRec.pytorch](https://github.com/pmixer/SASRec.pytorch) | none | 2026-10-23 | Apache-2.0 | Reference code |
| [generative-recommenders (HSTU)](https://github.com/meta-recsys/generative-recommenders) | none | 2026-11-25 | Apache-2.0 | Alive, research / industrial |
| [GRID (semantic IDs)](https://github.com/snap-research/GRID) | none | 2025-10-15 | not detected by GitHub | One-year-old research code |

- RecTools 0.19 (2026-06-12) added `rectools.fast_transformers`, which works on torch tensors and bypasses pandas, "GPU-native sequence building ... ~30x preprocessing speedup ... on ML-20M"; 0.18 (2026-02-21) added a two-stage pipeline (`CandidateRankingModel` with a CatBoost reranker); 0.16 (2025-07) added HSTU — [RecTools releases](https://github.com/MTSWebServices/RecTools/releases)
- RecTools has wrappers or models for implicit ALS/BPR/KNN, LightFM, EASE (explicit dense), PureSVD, DSSM (two-tower), SASRec, BERT4Rec, HSTU; user/item features are supported in SASRec, BERT4Rec, HSTU, ALS, LightFM, DSSM; item-to-item through `recommend_to_items`. It claims its SASRec/BERT4Rec reach the highest scores on several public datasets versus other published results — [RecTools README](https://github.com/MTSWebServices/RecTools) (self-reported)
- **RecTools scale limit, read in source:** the default `CatalogUniformSampler` draws `batch x session_len x n_negatives` random ids **per position, on the CPU** — [negative_sampler.py](https://github.com/MTSWebServices/RecTools/blob/main/rectools/models/nn/transformers/negative_sampler.py). `FlatSASRecNet` in `fast_transformers` offers only softmax and BCE; sampled softmax and gBCE are listed for `UniSRecModel` — [0.19 release notes](https://github.com/MTSWebServices/RecTools/releases)
- RecTools pins pandas < 3, numpy < 2 on Python <= 3.11, pytorch-lightning <= 2.5.2, Python < 3.14 — [pyproject.toml](https://github.com/MTSWebServices/RecTools/blob/main/pyproject.toml)
- RePlay 0.22 (2026-08-31): length-bucketed encoder, target-aware trimming, `GroupedCESampled` (independent negative pools within a large batch, because sharing one pool over too many rows degrades quality), bounded-memory TwoTower item cache. 0.23 (2026-11-12): PR-Entmax loss against popularity bias, sampled variant — [RePlay releases](https://github.com/sb-ai-lab/RePlay/releases)
- RePlay's SASRec and TwoTower examples use `ParquetModule` batch-wise reading; losses in `replay/nn/loss`: bce, ce, entmax, grouped_ce, login_ce, logout_ce, grouped_login_ce — [RePlay README](https://github.com/sb-ai-lab/RePlay), [loss folder](https://github.com/sb-ai-lab/RePlay/tree/main/replay/nn/loss)
- `elsarec.fit` feeds **dense** `batch x n_items` tensors, NAdam lr 0.1, loss over all items; README example: 256 factors, 5 epochs, batch 128; `similar_items` gives item-to-item directly — [elsa.py](https://github.com/recombee/ELSA/blob/main/src/elsa/elsa.py), [README](https://github.com/recombee/ELSA)
- `sansa` memory is proportional to the nonzeros of X^T X; it accepts a precomputed Gramian (`compute_gramian=False`); CHOLMOD = exact factor, memory-hungry; ICF = incomplete, approximate, for very large sparse sets — [sansa README](https://github.com/glami/sansa)

### Inferences
- **Recommended set (small):** scipy + numba (RP3beta, transition graph, EASE/MRF), `lightgbm`, PyTorch with ~100 lines of ELSA, `rectools[torch]` for eSASRec/HSTU, a plain chunked torch matmul for scoring. Add `replay-rec[torch]` only when RecTools' per-position negatives or pandas layer become the bottleneck. Do not add RecBole, PyG, TorchRec or Merlin: 2-8 GB of embeddings do not need sharding (section 2).
- RecTools per-position negatives at batch 512, length 100, 256 negatives, d = 256 cost 512 x 100 x 256 x 256 x 4 B = 13.4 GB of activations alone [E]; at its usual batch 128 it is 3.4 GB [E]. Fine on 24 GB, tight on 16 GB. A shared-negatives or grouped loss removes this.
- The whole useful part of SASRec with features is ~300 lines of PyTorch. If RecTools' item-feature path proves awkward for tags (multi-hot), writing the item tower is cheaper than adopting a framework.

### Gaps
- No public benchmark found of RecTools or RePlay at ~700 k items x 1 M users; the per-library fit is from source reading and release notes.
- Hugging Face: no maintained HF-native recommender training library surfaced. rectorch was not found in the checks (not verified further).
- RePlay's Python / torch pins were not read (the file path differed).

## 2. Published hardware and time numbers, and the memory arithmetic

### Takeaway
One source matches this scale almost exactly: "Faster and Memory-Efficient Training of Sequential Recommendation Models for Large Catalogs" (Zvuk, 893 k items, 243 M interactions; Megamarket, 1.66 M items, 115 M interactions): SASRec d=256 on **one A100**, about 30-550 s per epoch at 7-78 GB with a memory-efficient loss (2248 s for the largest non-sampled setting). Embedding tables are small (710 k x 256 with Adam = 2.2 GB); **the softmax logits are what kills memory, not the table**. Nothing here needs more than one GPU.

### Cited Findings

**SASRec on large catalogues [M]**, single A100, 2 blocks, 2 heads, d=256, Adam, fp16; global temporal split at the 90% quantile ([arXiv 2509.09682, v4; 2025-09](https://arxiv.org/html/2509.09682v4)):

| Dataset | Items | Users | Interactions | Config (batch / length / negatives) | Memory GB | s/epoch | NDCG@10 |
|---|---|---|---|---|---|---|---|
| Zvuk | 893 k | 371 k | 243 M | full CE 64/96 | 65.2 | 1766 | 0.0797 |
| Zvuk | | | | CCE 1024/128/2047 | 10.6 | 550 | 0.0940 |
| Zvuk | | | | CCE- 1024/128/2047 | 32.3 | 308 | 0.0852 |
| Zvuk | | | | CE- 1024/32/255 | 56.0 | 58 | 0.0593 |
| Zvuk | | | | CCE- 1024/32/255 | 6.9 | 35 | 0.0566 |
| Megamarket | 1.66 M | 350 k | 115 M | full CE 16/128 | 64.7 | 4054 | 0.0052 |
| Megamarket | | | | CCE 5120/320/1023 | 55.0 | 2248 | 0.0181 |
| Megamarket | | | | CCE- 5120/320/1023 | 78.0 | 262 | 0.0168 |
| Megamarket | | | | CCE- 1024/32/255 | 8.9 | 30 | 0.0117 |
| 30Music | 909 k | 44 k | 25.6 M | CCE- 256/128/511 | 3.6 | 19 | 0.1132 |
| 30Music | | | | CCE- 256/720/4095 | 58.4 | 277 | 0.1436 |

- BCE with one negative was far worse everywhere: Zvuk 0.0046 vs 0.0940; Megamarket 0.0017 vs 0.0181. CCE saves 75-97% memory and 23-71% time vs PyTorch CE; on big catalogues accuracy rises when batch, length and negatives grow **together**. ~170 configurations per dataset, 997 runs — [arXiv 2509.09682v4](https://arxiv.org/html/2509.09682v4). The kernels are Triton (CUDA) per the paper's discussion.
- gSASRec, Gowalla with 1.27 M items, 86 k users, 6.4 M interactions: 191 min total vs SASRec-BCE 145 min; NDCG@10 0.1616 vs 0.1097; BERT4Rec "infeasible, >>100 GB". Scoring all items for batch 64 x length 200 x 1 M items takes ~51 GB before gradients. Recommended 128-256 negatives with t = 0.75-0.9; GPU model not stated — [gSASRec, RecSys 2023](https://ar5iv.labs.arxiv.org/html/2308.07192)
- Full-CE activations: 2.86 GB at 10 k items, 28.6 GB at 100 k, 286 GB at 1 M; all other components 1.19 GB at 1 M — cited in [arXiv 2608.11061, 2026-08](https://arxiv.org/html/2608.11061). Same paper: under a memory budget batch x negatives, favour larger batch with fewer negatives (practical choice: equal).
- SCE: 7.8-100x less memory than competitors at equal quality on four of five datasets, V100 16 GB — [arXiv 2409.18721, RecSys 2024](https://arxiv.org/html/2409.18721v2)
- eSASRec settings: d=256, 2-4 blocks, length 50-200, 256 negatives, batch 128, up to 100 epochs, Adam 1e-3 (training time not reported; catalogues only 10-27 k) — [arXiv 2508.06450, RecSys 2025](https://arxiv.org/html/2508.06450v1)
- Music streaming at industrial scale uses sampled softmax with 8,192 uniform + 8,192 in-batch negatives and logQ correction; logQ raised Recall@1000 from 0.313 to 0.431 (standard) and 0.462 (improved) — [arXiv 2507.09331, RecSys 2025](https://arxiv.org/html/2507.09331v2)

**EASE, SANSA, MRF [M]** (authors' result files; CPU type not stated; 2023-05):

| Dataset | Model | Build time s | Recall@100 | Note | Source |
|---|---|---|---|---|---|
| MSD, 41 k items | EASE | 312 | 0.5100 | | [EASE json](https://github.com/glami/sansa/tree/reproduce_our_results/experiments/accuracy/msd/results) |
| MSD | SANSA, CHOLMOD, density 1e-2 | 502 | 0.5098 | exact factor had 846 M nonzeros = 10.2 GB | same folder |
| MSD | SANSA, ICF, density 1e-2 | 528 | 0.4915 | 0.2 GB model | same folder |
| MSD | MRF (thresholded EASE), density 2e-2 | 1031 | 0.5102 | | same folder |
| Netflix, ~17.8 k items | EASE / MRF / SANSA | 39 / 193 / 95 | 0.5523 / 0.5505 / 0.5454 | | [netflix](https://github.com/glami/sansa/tree/reproduce_our_results/experiments/accuracy/netflix/results) |
| Amazon Book, 91.6 k items, 2.4 M interactions | SANSA ICF, density 5e-5 | 49 | Recall@20 0.0768 | 5.4 MB per factor; MRF 173 s, 0.0712 | [memory/amazonbook](https://github.com/glami/sansa/tree/reproduce_our_results/experiments/memory/amazonbook/results) |

- EASE on 38-41 k items: 10-11 min end to end on 16 vCPU / 128 GB (incl. Gram, inversion, evaluation) — [arXiv 2611.06610, 2026-11](https://arxiv.org/pdf/2611.06610)
- Negative evidence for SANSA: on Yambda-50M (934 k items, 10 k users) Listen+ it scored Recall@100 0.0137 vs ItemKNN 0.1297; on 500M Listen+ and on 5B it was not computable in practical time — [Yambda, arXiv 2505.22238v2, 2025-06](https://arxiv.org/html/2505.22238v2)
- ELSA is on par with EASE on small sets (nDCG@100: Goodbooks 0.489 vs 0.482; ML-20M 0.429 vs 0.425; Netflix 0.395 vs 0.394) — [arXiv 2602.09935, 2026-02](https://arxiv.org/html/2602.09935v1). Recombee recommends it above ~20 k items, cost linear in items, and says online it beats EASE and MF (vendor claim) — [Recombee blog, 2022-08](https://www.recombee.com/blog/making-linear-autoencoders-work-for-large-scale-recommendation-systems)

**Graph models [M]**
- Gowalla on an RTX 3090: LightGCN 6.43 s x 600 epochs = 3858 s; UltraGCN 2.55 s x 90 = 230 s. LightGCN needs > 700 epochs on Amazon-Books (2.4 M interactions); UltraGCN > 10x faster — third-party numbers surfaced in search, and the [UltraGCN paper, arXiv 2110.15114](https://arxiv.org/html/2110.15114v2). Per-epoch LightGCN times on Amazon-Book differ across papers (8-13 s). I read these through search summaries, not the tables.

**Memory arithmetic [E]** (float32; "train" = weights + Adam m, v + dense gradient):

| Table | d=64 | d=128 | d=256 | d=512 |
|---|---|---|---|---|
| 250 k items, weights / train | 0.06 / 0.26 GB | 0.13 / 0.51 | 0.26 / 1.0 | 0.51 / 2.1 |
| 710 k items | 0.18 / 0.73 | 0.36 / 1.45 | 0.73 / 2.9 | 1.45 / 5.8 |
| 1.9 M items | 0.49 / 1.95 | 0.97 / 3.9 | 1.95 / 7.8 | 3.9 / 15.6 |
| 1 M users + 710 k items (graph / two-tower) | - / 1.75 | - / 3.5 | - / 7.0 | |

| EASE dense | float32 / float64 | inversion at 100 GFLOP/s (laptop, n^3) | 1 TFLOP/s server |
|---|---|---|---|
| 20 k | 1.6 / 3.2 GB | 1.3 min | seconds |
| 40 k | 6.4 / 12.8 | 11 min | 1 min |
| 60 k | 14.4 / 28.8 | 36 min | 4 min |
| 100 k | 40 / 80 | 2.8 h | 17 min |
| 150 k | 90 / 180 | 9.4 h | 56 min |
| 250 k | 250 / 500 | 43 h | 4.3 h |
| 710 k | 2016 / 4032 | no | no |

(Matrix only. A naive inverse needs 2-3x; in-place Cholesky, potrf + potri, stays near 1x. Check: 41 k items measured at 312 s.)

- Full softmax logits at batch 128 x length 100: 12.8 GB at 250 k items, 36 GB at 710 k (fp32, before gradients) [E]. Shared negatives, batch 512, 4096 of them: 0.84 GB [E].
- SANSA / any X^T X method: pair count = users x 98^2 = 2.7 billion now, about 10 billion at 1 M users, before merging duplicates; at 12 B each 32 GB now and 120 GB later [E, upper bound]. Prune co-counts of 1 first.
- LightGCN full graph, 1.71 M nodes, d=64, 3 layers: parameters + Adam 1.75 GB, layer activations 1.75 GB plus the same for gradients, edges 1.6 GB (CSR) to 4 GB (COO) at 100 M interactions; about 8-10 GB, about 16 GB at d=128 [E].
- LightGBM bins: 11 M x 40 = 0.44 GB, 50 M x 40 = 2 GB; raw float32 1.8 / 8 GB [E].

### Inferences
- SASRec throughput implied by the A100 table, assuming one window per user per epoch (not confirmed in the paper): Zvuk 371 k x 128 = 47 M tokens / 308-550 s = 86-154 k tokens/s with 2047 negatives; 371 k x 32 in 35-58 s = 205-340 k tokens/s; Megamarket up to 430 k tokens/s. **Bracket: 90-400 k tokens/s on an A100** [E]. So 27 M tokens = 70-310 s/epoch now; 100 M tokens = 250-1100 s/epoch later.
- Dead ends from the numbers: full softmax above ~100 k items, BERT4Rec with full softmax, BCE with one negative, dense EASE above ~100 k items, SANSA with CHOLMOD above ~50 k.

### Gaps
- ELSA: **no published wall time or VRAM at >= 100 k items found**; estimates in section 3 are from flop counts.
- MTS, Zvuk and Megamarket: only the numbers above. Yambda publishes no hardware or wall clock.
- The SANSA paper's own million-item timing (likely in the PDF) could not be opened; the result files above are the authors' but stop at 91.6 k items. Their CPU is unknown.

## 3. Per model: CPU, T4/L4, A10G, A100, M1 Max? Hours and dollars

### Takeaway
**Only the sequence model (and large-d ELSA) really needs a GPU, and a 24 GB card (A10G or L4) is enough for everything in this plan**; A100 only shortens SASRec and allows bigger batch x negatives. Budget: about $1 per ELSA run, $2-6 per SASRec run now, $8-20 at 1 M users. CPU covers EASE <= 60-100 k, MRF, RP3beta, transition graph, LightGBM, iALS, feature joins.

### Cited Findings
- M1 Max 32-core GPU vs T4 vs V100, BERT-base training, 100 steps, fp32, length 128, batch 16: 63 s / 31 s / 12 s; batch 64: 177 s / 120 s / 41 s; M1 Max CPU 8.5 min. Dated June 2022 nightly PyTorch — [lucadiliello benchmarks](https://github.com/lucadiliello/pytorch-apple-silicon-benchmarks)
- PyTorch now has an MPS sparse backend in tree (`SparseMPSTensor.mm`, `SparseMPSTensorMath.mm`) — [pytorch source, read 2026-11-24](https://github.com/pytorch/pytorch/tree/main/aten/src/ATen/native/sparse/mps); sparse CSR and coverage of `sparse.mm` on MPS not verified. PyTorch 2.13 brought FlexAttention to MPS — [release blog](https://pytorch.org/blog/pytorch-2-13-release-blog/)
- LightGBM CUDA is a separate build (`--config-settings=cmake.define.USE_CUDA=ON`); the pip wheel has CPU and OpenCL "gpu"; GPU builds are not supported on macOS — [python-package README](https://github.com/lightgbm-org/LightGBM/blob/main/python-package/README.rst). 4.7.0 (2026-07-18) pip wheels exist for macOS arm64 and Linux x86/arm (CPU) — [PyPI](https://pypi.org/project/lightgbm/)

### Inferences — the sizing table [E unless stated]

Assumptions: A10G = A100 / 2.3, L4 = A100 / 3.5, T4 = A100 / 8 for fp16 transformer work; M1 Max = 0.5-0.7 x T4 in fp32 (measured above); 20 epochs for SASRec, 10 for ELSA; ELSA flop count = 8 x users x items x d per epoch at an assumed 5 TFLOP/s effective on A10G class and 12 on A100, times 2-3x overhead; $0.6 L4/T4, $1.2 A10G, $2.5 A100.

| Model (scale) | Needs GPU? | RAM / VRAM | Runs on | Hours per run | Cost per run |
|---|---|---|---|---|---|
| RP3beta, ItemKNN, transition graph (100 M interactions) | No | 16-64 GB RAM with pruning (X^T X bound 32-120 GB unpruned) | Any CPU box, M1 Max today | 0.1-1 | ~$0 |
| EASE 40 k | No | 7-26 GB | M1 Max | 0.1-0.3 | $0 |
| EASE 60 k | No | 15-60 GB | M1 Max 64 GB, or 64-128 GB server | 0.1-0.7 | $0-0.3 |
| EASE 100 k | No | 40-120 GB | 128 GB CPU server or A100 80 GB in fp32 | 0.3-3 | $0.5-3 |
| MRF / SANSA 150-700 k | No | pruned Gram 10-60 GB | 64-128 GB CPU | 0.5-4 | $0.5-4 |
| ELSA 250 k, d=512, 280 k users | Helpful | ~8-10 GB (weights + Adam 2.1, batch 512 dense 0.5 GB x ~6, normalised copy) | T4 16 GB, L4, A10G, M1 Max 32+ GB | flop floor 1-2 min/epoch on A10G class, 0.2-0.6 h per run | $0.2-0.7 |
| ELSA 250 k, d=1024, 1 M users | Helpful | ~12-14 GB | L4 / A10G | 2-3.5 | $1.5-4 |
| ELSA 710 k, d=512, 280 k-1 M users | Yes | ~14-18 GB | L4 / A10G (batch 256) | 1-1.5 at 280 k users, 3-5 at 1 M | $1-6 |
| ELSA 710 k, d=1024, 1 M users | Yes | ~20-28 GB | A100 40 GB | 2.5-4 | $6-10 |
| SASRec/eSASRec d=256, 2 blocks, length 100, 250 k items, 27 M tokens | Yes | 8-14 GB with 256-1024 shared negatives | L4 / A10G; T4 tight and slow | A100 0.4-1.7; A10G 1-4; L4 1.4-6; T4 3-14 | A10G $1.2-5 |
| same, 710 k items | Yes | 10-16 GB | A10G / L4 | 10-30% slower than above | $1.5-6 |
| same, 100 M tokens, 710 k items | Yes | 12-24 GB | A10G, A100 better | A100 1.4-6; A10G 3-14 | $4-17 |
| HSTU (RecTools), same scale | Yes | 1.5-2x SASRec | A10G / A100 | 1.5-2x SASRec | $2-10 now |
| Two-tower + categorical features, shared negatives + logQ | Helpful | 4-10 GB (710 k x 256 + features) | L4 / A10G; M1 Max for dev | 0.5-3 | $0.5-4 |
| LightGCN 100 M edges | Yes | 8-16 GB | 24 GB | 20-60+ (full-graph propagation per step, hundreds of epochs) | $25-75, poor value |
| UltraGCN | Helpful | 4-8 GB | L4 | 2-8 | $1.5-8 |
| iALS d=128, 100 M | No | 10-20 GB | CPU (implicit), GPU optional | 0.5-2 | ~$0-2 |
| TIGER / semantic IDs | Yes | 24-80 GB | A100 | tens of hours incl. quantiser and beam-search eval | $50+ |
| LightGBM LambdaRank 11-50 M x 40 | No | 4-20 GB RAM | 16-32 vCPU CPU | 3-30 min | < $1 |

- **M1 Max MPS as dev box:** fine for ELSA (dense matmul, plain torch, `device="mps"`), LightGBM CPU and the CPU linear family. For SASRec it is about 1/10-1/20 of an A100 (27 M-token epoch 13-83 min), so use it for correctness on a 5-10% sample and rent the GPU for training. Triton CCE is CUDA-only; sampled softmax is portable. Memory (32 or 64 GB) decides EASE > 40 k.
- **Instance choice:** one 24 GB A10G (or L4 if cheaper) with 8-16 vCPU and 64 GB RAM for SASRec / ELSA; one 16-32 vCPU, 64-128 GB CPU box for EASE > 60 k, MRF and LightGBM. A100 only if a 20-epoch SASRec on A10G exceeds ~8 h. No multi-GPU.
- A tuning budget of 15-20 SASRec runs at 250 k items / 27 M tokens on A10G at mid-range speed is about 30-60 GPU h = $40-75 [E] (full bracket 15-80 h); the published papers used hundreds of configurations, so plan few, coarse, sequential runs on a 25% user sample first.

### Gaps
- Every time without [M] is extrapolated from one A100 paper and flop counts. First real run should log s/epoch and VRAM and re-derive this table.
- T4/L4/A10G relative speeds are engineering assumptions, not sourced here (the GPU-provider notes may have them).
- No source found that trains SASRec on CPU or MPS at this scale.

## 4. LightGBM vs XGBoost / CatBoost on CPU and GPU for ranking

### Takeaway
Stay with LightGBM on CPU: at 11-50 M rows x 20-40 features training is minutes and under a dollar, and no current public GPU LambdaRank benchmark shows a reason to move. GPU is worth it only for a large hyper-parameter search, where XGBoost's native GPU ranker or LightGBM's CUDA build both work.

### Cited Findings
- LightGBM official experiment (2 x E5-2690 v4, 16 threads, 500 trees, 255 leaves): Higgs 10.5 M x 28 130 s, 0.9-1.4 GB; MS LTR 2.27 M x 137 70 s, 0.9-1.3 GB; Yahoo LTR 473 k x 700 76 s; Expo 11 M x 700 63 s. XGBoost hist: Higgs 166 s, MS LTR 98 s, 2-7 GB — [LightGBM docs, hardware of about 2017](https://lightgbm.readthedocs.io/en/latest/Experiments.html)
- LightGBM source has native CUDA LambdaRank and rank_xendcg (`CUDALambdarankNDCG`, `CUDARankXENDCG`) — [objective_function.cpp](https://github.com/lightgbm-org/LightGBM/blob/main/src/objective/objective_function.cpp). 4.7.0 (2026-07-18): "significantly improved GPU support", multi-GPU CUDA, first ROCm builds — [release notes](https://github.com/lightgbm-org/LightGBM/releases/tag/v4.7.0)
- XGBoost 3.4.2 (2026-09-15); `rank:ndcg` has "deterministic GPU computation" and two pair strategies (`mean`, `topk`) — [learning-to-rank tutorial](https://github.com/dmlc/xgboost/blob/master/doc/tutorials/learning_to_rank.rst). Its 3.4.0 notes fix LTR pair sampling when continuing training — [releases](https://github.com/dmlc/xgboost/releases)
- GPU 63-bin NDCG is close to CPU (MS LTR NDCG@10 0.52706 vs 0.52730); 28-core CPU was the reference — [LightGBM GPU docs, old GPUs, CUDA 8](https://lightgbm.readthedocs.io/en/latest/GPU-Performance.html)
- Older independent benchmark (2018): no overall winner; XGBoost gains most from a GPU and LightGBM sometimes generalises better; XGBoost ran out of memory with many features — [arXiv 1809.04559](https://arxiv.org/pdf/1809.04559)
- CatBoost active (commits 2026-11-25; PyPI/Node releases) — [GitHub](https://github.com/catboost/catboost). RecTools' two-stage pipeline uses CatBoost — [RecTools releases](https://github.com/MTSWebServices/RecTools/releases)

### Inferences
- Scaling Higgs linearly in rows x features: 11 M x 40 ~ 195 s; 50 M x 40 ~ 880 s for 500 trees on 16 threads [E] (a modern 16-32 vCPU should be faster). Lambda gradients add a sort per query group; MS LTR per cell is not slower than Higgs.
- Cost: 15-30 min of a $0.5-1/h CPU box. Not worth GPU engineering; LightGBM CUDA needs a custom build.
- If groups are ~800 candidates and only a few positives, sub-sample negatives (keep positives + 100-200 hardest) before adding rows. 50 M full rows is mostly wasted compute [E, standard practice].
- Better ranker, in value order: more generators' scores and ranks as features (band / label / tag affinity with time decay, item age at the cut, buyer growth in 7/30/90 days, sequence-model score, ELSA score); `lambdarank_truncation_level` tuned for recall@100 (XGBoost exposes `topk`); a second seed ensemble. A neural ranker is a lower priority.

### Gaps
- **No 2024-2026 GPU-versus-CPU LambdaRank timing found.** Treat GPU speedups as unknown.

## 5. Offline evaluation at scale and what actually wins

### Takeaway
The protocol in use (forward in time, held-out users, full catalogue) is the one the 2025 literature says is right. Recent evidence: well-tuned simple models are very hard to beat; deep sequence models pull ahead **when the catalogue is large, users are many, and the loss uses many negatives**. Expect sequence models to add recall as a *candidate source and ranker feature*, not to replace the walk.

### Cited Findings
- Of 75 sequential-recsys papers (RecSys, SIGIR, CIKM 2022-2024), 77.3% used leave-one-out; only 6.7% a global temporal split with next-item. Global split with Last, Random or Successive targets preferred; leave-one-out rankings correlate tau ~0.71 vs 0.83 (Last) and 0.91 (Random) with the Successive reference; "All" targets mismatch next-item (0.43). Use global temporal validation and **retrain on train + validation** (Beauty NDCG@10 0.022 to 0.040) — [Time to Split, RecSys 2025, arXiv 2507.16289](https://arxiv.org/html/2507.16289v1)
- Data leakage from ignoring the global timeline makes model rankings non-comparable — [arXiv 2010.11060](https://arxiv.org/pdf/2010.11060)
- Yambda, 300-day train / 30-min gap / 1-day test [M] — [arXiv 2505.22238v2, 2025-06](https://arxiv.org/html/2505.22238v2). Recall@100:

| Model | Listen+ 50M (10 k users) | 500M (100 k) | 5B (1 M) | Likes 50M | Likes 500M | Likes 5B |
|---|---|---|---|---|---|---|
| ItemKNN | **0.1297** | 0.1049 | - | 0.0648 | 0.0701 | - |
| SASRec | 0.1026 | **0.1240** | **0.1214** | 0.0603 | **0.0890** | **0.1026** |
| iALS | 0.0808 | 0.0811 | 0.0816 | 0.0568 | 0.0596 | 0.0626 |
| BPR | 0.0836 | 0.0861 | 0.0870 | 0.0526 | 0.0655 | 0.0726 |
| DecayPop | 0.0479 | 0.0505 | 0.0509 | **0.0651** | 0.0736 | 0.0733 |
| SANSA | 0.0137 | - | - | 0.0616 | 0.0681 | - |

  (Extracted through an automated reader of the HTML; one search summary printed different column assignments for the 500M/5B cells, so re-check against the PDF before quoting.)
- eSASRec on time-split ML-20M / Kion / BeerAdvocate: NDCG@10 0.156 / 0.166 / **0.065**, vanilla SASRec-BCE 0.119 / 0.139 / 0.022, HSTU 0.187 / 0.169 / 0.047; **popular-7-days is 0.167 / 0.142 / 0.058**, i.e. beats vanilla SASRec on all three. Sampled softmax alone gives most of the gain on ML-20M (0.153); on Kion (0.150) and BeerAdvocate (0.038) the LiGR blocks add as much or more, and raise coverage — [arXiv 2508.06450](https://arxiv.org/html/2508.06450v1)
- SASRec with full CE beats BERT4Rec in quality and speed; with many negatives too — [Klenitskiy & Vasilev, RecSys 2023, arXiv 2309.07602](https://arxiv.org/pdf/2309.07602); autoregressive generally beats masked-autoencoding — [arXiv 2406.02048](https://arxiv.org/html/2406.02048v1) (read via search summary)
- NeurIPS 2026 datasets-track audit: a transition graph (last 1-2 items, few hops, rank by item-feature similarity; no training) is best or second best on 6 of 10 datasets outside Amazon and competitive on 10 of 14. H&M (1.08 M users, 104 k items, fashion **purchases**, closest shape): NDCG@10 in %: TGH 8.06-8.70, LETTER 6.17, TIGER 4.10, SASRec 3.68, LightGCN 2.93. On a global temporal split TGH beats SASRec, HSTU and TIGER on five of six sets (e.g. CDs Recall@10 2.37 vs 0.71 / 1.03 / 0.61) — [arXiv 2605.07125 v2, 2026-11](https://arxiv.org/pdf/2605.07125). Loses on ML-1M, Yelp, MIND. Its features come from a text encoder.
- Graph CF reproducibility (RecSys 2023): RP3beta Recall@20 0.1829 (Gowalla), 0.0671 (Yelp), 0.0683 (Amazon Book) vs LightGCN 0.1826 / 0.0629 / 0.0419, UltraGCN 0.1863 / 0.0672 / 0.0688, EASE 0.1661 / 0.0655 / 0.0710 (last from BARS), GF-CF 0.1849 / 0.0697 / 0.0710. LightGCN loses most on sparse Amazon Book — [arXiv 2308.00404](https://ar5iv.labs.arxiv.org/html/2308.00404)
- User-user variants of EASE gain 6% nDCG@100 on ML-1M and 2.5-3.7% on Yelp, and lose on Gowalla (they suit users > items) — [arXiv 2611.06610, 2026-11](https://arxiv.org/pdf/2611.06610); ELSA = EASE on three benchmarks (section 2).
- Semantic-ID reproducibility (2026-09): best identifier changes per dataset; bigger backbone or longer IDs do not reliably help; SASRec beats several generative methods on two datasets — [arXiv 2609.24430](https://arxiv.org/pdf/2609.24430) (via search summary)

### Inferences
- Full-catalogue scoring of 3,000 users x 710 k items x d=256 = 1.1 TFLOP: ~1 s on a GPU, under a minute on CPU; the score matrix is 8.5 GB fp32 so chunk by 256 users with top-k on device. All 1 M users x 710 k items is 3.6e14 FLOP, about 1-5 min on A10G plus top-k [E]. No ANN needed for evaluation.
- The "All purchases in the window" recall@100 target in use is not the same as next-item, but it matches the product (a list of releases to buy); the Time-to-Split warning concerns next-item claims. Keep it; add a Last-style slice so results are comparable with papers.
- Pitfalls specific to this setup:
  1. Candidate-generator and ranker features must be fit at the cut used to label (two nested cuts: generator cut < ranker label window < test), otherwise ranker sees leaked co-purchases.
  2. Refit generators before test (retrain finding).
  3. **Newest-100 truncation is a future-dependent filter:** a heavy buyer whose newest 100 purchases all lie after the cut has no known history before it, so such users vanish from train or look cold, and item pre-cut counts are biased toward light buyers. Report recall by "history reaches the cut" vs not, and prefer held-out users whose window is covered.
  4. Release-date features: use age at the cut; never total buyer count from after it. Same for tags or counts scraped today.
  5. Report a popular-recent baseline (DecayPop-like); popular-7-days beats vanilla BCE SASRec on all three eSASRec time-split sets, and DecayPop is the best model at Recall@10 and NDCG@10 on Yambda Likes at every scale.
  6. Variance: 3,000 users with recall@100 around 10% gives a bootstrap CI of roughly +-0.5 pp on recall [E, assuming per-user sd ~0.15]; paired differences on the same users are tighter, so use a paired bootstrap rather than this band when comparing models.
- "Newest 100 beat the full history" and "recency helps" agree with the shortcut-audit (limited dependence on long history, last 1-2 items strong) and with DecayPop on likes: expect directed, recency-weighted transition features to help.

### Gaps
- No single 2024-2026 study compares EASE / RP3beta / iALS / SASRec head to head on a time split at this catalogue size. LFM-2b head-to-head with these models not found.
- Yambda is repeat listening, not purchases; H&M repeats less but is fashion. Neither equals album buying.

## 6. Cold-start / new releases with tags, date, band, label

### Takeaway
New releases in this domain are **semi-cold** (the band or label is already known). The best evidence says a band-mean (or label-mean) of existing item embeddings beats content-only models by 2-3x; that is a CPU-only change. Semantic IDs do not solve item cold start.

### Cited Findings
- Semi-cold music tracks: 85-93% of cold interactions involve artists with training history. On Yambda-50m cold test (22 k new tracks), ArtistMean NDCG@20 0.0491, ArtistMean + content-similarity 0.0876, DeepMusic + ArtistMean 0.1581, ACARec 0.1745; on M4A-Onion plain ArtistMean 0.3074 vs the best 0.3273. Artist context raises content-only baselines "two or three times"; using artist's top-20 items suffices; the target new artists (Discovery) remain hardest — [ACARec, arXiv 2604.07090, 2026](https://arxiv.org/html/2604.07090). The winners use audio embeddings; ArtistMean does not.
- Item cold start with generative models, Recall@10 warm / cold: on MicroLens SASRec 0.0841 / 0.0007, TIGER 0.0816 / 0.0043, OneRec 0.0844 / 0.0078; only the textual-ID methods TID and GenRec do better cold across the three sets (0.010-0.031) and they lose about half the warm accuracy; a larger T5 does not close the gap; run on 8 x A800 — [arXiv 2603.29845, 2026-03](https://arxiv.org/html/2603.29845v1)
- Cold-start sequential with content-based initialisation and metadata alignment exist: [MARec, arXiv 2404.13298](https://arxiv.org/html/2404.13298v3) (aligns item-item from clicks with item-item from metadata, categorical included, as a regulariser); [Let It Go? Not Quite, arXiv 2507.19473](https://arxiv.org/html/2507.19473v1). Both seen in search results only.
- RecTools reports "50% boost to metrics" for iALS with user and item features (its own example) — [RecTools README](https://github.com/MTSWebServices/RecTools)

### Inferences
- Practical recipe for categorical-only metadata, in order of cost:
  1. **Band/label back-off:** score a new release as the recency-weighted mean of the user's scores for that band's and label's other releases; rows of RP3beta / EASE rolled up to band level and label level (dense EASE on a few tens of thousands of active bands/labels is feasible, section 2). CPU, hours.
  2. **Candidate source:** recent releases (age < N days) from bands/labels the user's walk neighbourhood touches; feed all to the ranker with band-affinity, label-affinity, tag-overlap (idf), age, and buyers-so-far features. This is the direct fix for the known weak spot.
  3. Item features inside the sequence model: sum of id embedding + band + label + pooled tag + release-month/age embeddings, with **id-embedding dropout** (random replace id by "unknown" 10-20%) so new items are scored from features. Same GPU cost as SASRec plus small tables (tags and labels are << 2 M rows).
  4. Two-tower with an item tower that has no id at all (band, label, tags, age) as a cold-only generator. Low-cost; expect it to lose to (1)-(2) on known bands.
- Evaluate separately on three slices: items with >= 10 buyers before the cut, released in the last 90 days before/after it with a known band, truly unknown band. A model can win overall and lose the slice that matters.

### Gaps
- No study found that uses only tags + label + band + date with no audio or text, on a time split. The ACARec evidence uses audio for the stronger variants.

## 7. What to try first (value per compute dollar)

### Takeaway
Exhaust cheap CPU ideas (band/label back-off, directed transition graph, more ranker features, larger EASE), then one ELSA run, then one well-configured SASRec with features and sampled softmax. Skip BERT4Rec, LightGCN, TIGER, SANSA until those are done.

### Cited Findings
- The evidence behind the order is in sections 2 (time, memory), 5 (what wins) and 6 (cold start); each bullet above carries its source.

### Inferences

| # | Experiment | Evidence | Hardware | Cost [E] |
|---|---|---|---|---|
| 1 | Band/label back-off candidates + age and affinity features in the existing LightGBM ranker | ACARec ArtistMean; weak spot is new releases | M1 Max | $0 |
| 2 | Directed, recency-weighted transition graph from the last 1-3 purchases, as generator and feature | NeurIPS 2026 audit: wins on H&M and five of six time-split sets | M1 Max | $0 |
| 3 | More ranker data/features; DecayPop feature; negative sub-sampling; time-decay in all features | Ranker already gave 4.6 -> 10.8%; DecayPop strong on Likes | M1 Max / small CPU | < $1 |
| 4 | EASE 40-60 k items; then MRF (thresholded) for 100 k+ | 41 k measured 312 s; MRF = EASE at 41 k | M1 Max, 64 GB for 60 k | $0-2 |
| 5 | ELSA d=512 on 250 k items | = EASE accuracy on three sets, linear memory | L4 / A10G or MPS | $0.5-2 |
| 6 | eSASRec (SASRec + LiGR + sampled softmax, 256-1024 negatives, length 100, d=256) + band/label/tag embeddings + logQ correction, on 250 k items, compared as candidate source and ranker feature | only model family that overtakes ItemKNN as users grow (Yambda 10 k -> 1 M users); BCE fails at large catalogues | A10G 24 GB | $2-6 per run, $40-75 tuning |
| 7 | 710 k items and 100 M tokens with RePlay or CCE-style loss | Zvuk / Megamarket table | A10G or A100 | $4-17 per run |
| 8 | HSTU (RecTools) for time-aware attention | wins ML-20M and Kion NDCG@10 in eSASRec paper, loses BeerAdvocate | A10G | $2-10 |
| 9 | UltraGCN as a graph check | reaches RP3beta / EASE level on public sets, 10x faster than LightGCN | L4 | $2-8 |
| Skip | LightGCN, BERT4Rec, TIGER/semantic IDs, Merlin, SANSA with ICF (as a first choice) | sections 2, 5, 6 | | |

- Stop rule: a new generator stays only if it raises recall@800 of the union (ranker input) and recall@100 after re-ranking by more than the paired-bootstrap noise. Report both; a generator can lift candidate recall and not survive the ranker.
- Fusion lesson for iALS ("fusion failed"): on Yambda iALS has 0.62x of ItemKNN's Recall@100 on Listen+ 50M and half of its NDCG@10, and 0.61x of SASRec's Recall@100 on Likes 5B, so weak MF is expected rather than a bug; more MF variants are poor value.

### Gaps
- Expected values are judgement; no published head-to-head exists on album purchases with a time split.
- The choice of ~250 k vs 710 k items for the first SASRec run depends on how much recall sits in items with 5-10 buyers; measure the share of test purchases per tier before training.

### Source dates
arXiv 2509.09682v4 (2025-09 onward); 2409.18721 (2024-09); 2308.07192 (2023-08); 2508.06450 (2025-08); 2507.16289 (2025-07); 2505.22238v2 (2025-06); 2605.07125v2 (2026-11); 2611.06610 (2026-11); 2602.09935 (2026-02); 2604.07090 (2026-04); 2603.29845 (2026-03); 2608.11061 (2026-08); 2609.24430 (2026-09); 2308.00404 (2023-08); 2309.07602 (2023-09); 2507.09331 (2025-07); GitHub API reads on 2026-11-24; LightGBM docs (benchmark hardware ~2017); lucadiliello M1 Max benchmark (2022-06).
