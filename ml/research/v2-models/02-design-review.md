# Design review of the candidate model (2026-11-27)

> Closed 2026-12-01. What each point led to is in `04-candidate-model.md`, "What the reviews asked, and what
> happened". The text below is as written on the day.

The plan in `PLAN.md` phase 3, read against published work and by an independent reviewer who had not seen its
reasoning. What each source says, and what it changed. Sources were read as search summaries, not in full, unless
said; a claim marked (memory) was not confirmed today.

## What the literature says, and what it changes

| # | What the published work says | Source | What it changes here |
| --- | --- | --- | --- |
| R1 | Offline evaluation that ignores the global timeline lets a model train on future interactions, and **the ranking of models shifts with the amount leaked**. | [Ji et al., A Critical Study on Data Leakage](https://arxiv.org/pdf/2010.11060); [Time to Split](https://arxiv.org/pdf/2507.16289) | The score stays forward in time. New rule: a model scored at a cutoff sees nothing dated after it, **derived inputs included**. The scene tree and any semantic id are built as of the cutoff (`scenes.py asof`), never on the full graph. |
| R2 | In basket recommendation, **repeat items are far easier than new ones**, most reported gains come from a bias toward repeats, and frequency baselines beat many neural models. | [A Next Basket Recommendation Reality Check](https://arxiv.org/pdf/2109.14233) | Hidden carts are baskets, so this is our case. Own-band and new-band targets are always reported apart, an own-band frequency baseline is on the leaderboard, and the candidate model is judged first on what it adds, which is new-band. |
| R3 | Tuned simple models (nearest neighbours, EASE, a tuned BPR) match or beat most neural recommenders; **EASE usually beats Mult-VAE**, the neural model closest to "predict the hidden part of a set". | [Are We Really Making Much Progress?](https://ar5iv.labs.arxiv.org/html/1907.06902); [A Troubling Analysis](https://arxiv.org/pdf/1911.07698); [Revisiting BPR](https://arxiv.org/pdf/2409.14217) | The masked-set framing is exactly where EASE is strongest, and EASE is already a source, on the 20,000 most-held albums. The neural model has to win where EASE cannot go: the 600,000 albums beyond those, recency, side features. So recall is reported by popularity stratum (EASE's 20,000, the rest with 5+ buyers, the tail), and the first neural run is the simplest one (a mean over the set, no transformer). |
| R4 | A masked-item model reaches its reported quality only when trained far longer (up to 30 times) than a next-item model; with the same loss, the next-item model wins; the masked objective "is only weakly related" to the serving task. | [Replicability Study of BERT4Rec](https://arxiv.org/pdf/2207.07483); [Turning Dross Into Gold Loss](https://ar5iv.labs.arxiv.org/html/2309.07602) | The two ends of the masking knob are compared each at its own early-stopped best, never at equal steps. It also keeps the newest-carts end in the test: the published warning is about our random end. |
| R5 | For embeddings computed offline in a batch and used for days, predicting **all actions in a future window** beats predicting the next action. | [PinnerFormer](https://arxiv.org/abs/2205.04507) | Supports hiding whole carts and a multi-day horizon, and the newest-carts end of the knob. |
| R6 | Multi-interest models trained with uniformly sampled softmax get **mostly easy negatives**, and their interests **collapse**; the fix is interest-aware hard negatives and a routing regulariser. A 2026 paper reports the same underuse of heads under hard routing. | [Rethinking Multi-Interest Learning (REMI)](https://arxiv.org/abs/2302.14532v2); [BACH](https://arxiv.org/pdf/2607.08107) | K (several fan vectors) moves after the negatives experiment and is tested with them, with a collapse measure logged. Everything before it runs at K = 1. |
| R7 | Making embedding tables larger gives little, because the learned matrices are **nearly low-rank** ("embedding collapse"). | [On the Embedding Collapse When Scaling Up Recommendation Models](https://arxiv.org/pdf/2310.04400) | Width is not assumed to help. Every run logs the singular spectrum of the item table, and the width experiment reads it. |
| R8 | Models with sparse id features often peak **inside the first epoch** and fall at the start of the second; dropout and weight decay often do not fix it. | [One-epoch overfitting](https://arxiv.org/pdf/2209.06053) | Validation runs several times an epoch, early stopping is on the forward metric with short patience, and "how long to train" is read from every run's curve instead of being a grid of its own. |
| R9 | Two-tower practice: cosine similarity with a temperature (which acts as a hard-negative weight), in-batch plus uniform negatives, a popularity (logQ) correction; and the usual logQ derivation is wrong about the positive. | [Correcting the LogQ Correction](https://arxiv.org/pdf/2507.09331); [Pre-training Tasks for Embedding-based Retrieval](https://arxiv.org/pdf/2002.03932) | Temperature, learning rate and batch size are tuned once on the simplest model before any question is asked. The loss is tested against the exact full softmax on a toy catalogue. |
| R10 | Semantic ids are learned from content; ids from collaborative vectors exist (residual k-means over a two-tower's item vectors). Known failures: **codebook collapse**, and long-tail items absorbed by popular codewords. | [Better Generalization with Semantic IDs](https://arxiv.org/html/2306.08121v2); [TIGER](https://arxiv.org/pdf/2305.05065); [OneMall](https://arxiv.org/pdf/2601.21770); [Decoupled Residual Quantization](https://arxiv.org/pdf/2606.01844); [GRID](https://arxiv.org/abs/2507.22224v1) | Two id sources are compared: the scene path, and residual k-means codes over collaborative vectors from a library. Before training, each is checked for balance: items per code, and how the tail spreads. |
| R11 | A single training seed overstates how stable a result is; seed variation is often detectable and can change conclusions. | [Bouthillier et al.](https://arxiv.org/pdf/2103.03098.pdf); a 2026 preprint on training seeds | The first experiment is an A/A: one configuration, five seeds. That spread is the noise floor, and a difference inside it is not a result. Later comparisons run three seeds. |
| R12 | For sequential recommenders, loss falls as a power law in model size when data allows, shape matters less than size, and gains plateau when the data is small for the model. | [Scaling Law of Large Sequential Recommendation Models](https://arxiv.org/abs/2311.11351); [Scaling New Frontiers](https://arxiv.org/pdf/2412.00714) | Size is tested last, on the learning curve at nested data sizes, at the configuration the earlier questions chose. |
| R13 | Subsampling a dataset can reorder algorithms. | [SVP-CF](https://arxiv.org/pdf/2107.04984) | Already in the routine: a small slice finds bugs and never ranks models. |
| R14 | YouTube's 2016 candidate model averaged the watch history and added the example's age as a feature (memory). | [Deep Neural Networks for YouTube Recommendations](https://research.google/pubs/pub45530) | The mean-pooled set with purchase age is a published design, not a strawman: it is the baseline the transformer must beat. |
| R15 | Skips used as negatives improve sequential music models. | [Negative Feedback-informed Contrastive Learning](https://arxiv.org/pdf/2409.07367) | For the ranker and for a listener's input events, not for the candidate model's labels. |

## The independent review

A general-purpose agent given the files and no conclusions. Twelve points; each was checked against the code or
the plan before being accepted. All twelve stand.

| # | The reviewer's point | Checked against | What changed |
| --- | --- | --- | --- |
| I1 | Nothing said the candidate model is trained as of the cutoff. Trained once on a release, it has seen the ranker's labels and the benchmark's targets as hidden carts. | `ml/local/recs.py` `train_cutoffs`: the ranker builds features at six cutoffs. | One training per cutoff; a candidate model per ranker cutoff in E9. Costed as three trainings a benchmark row, six for the end number. |
| I2 | Derived inputs are built on the full release, and the scene tree is rebuilt nightly while a model trains weekly. | `recs.py` `train` docstring ("a mild leak in training only"); `scenes.py` `person` reruns Leiden with a warm start. | Everything as of the cutoff; the tree frozen with the checkpoint. |
| I3 | The scene path covers exactly the albums that already have their own id, so it gives the tail nothing. | `scenes.py` `MIN_BUYERS = 5`. | An album under the line takes its band's path; "band only" is an arm of E5. |
| I4 | The cheap bars were missing: FINDINGS H2 asked for a tuned linear model at today's size first. | `FINDINGS.md` H2; `recs.py` `EASE_ITEMS = 20_000`. | EASE on more albums and a tuned iALS from a library are on the leaderboard before E0. They are bars, not a second architecture to develop. |
| I5 | "What it adds" was not budget-matched: any extra 300 candidates raise union recall. | The plan's scoring section. | The control is the better of the walk's next 300 and EASE's next 300. |
| I6 | The kill rule fired before negatives and capacity were tried; negatives were placed after architecture knobs. | The plan's order. | Negatives are E2. The kill rule waits for E0 to E2 and one larger-capacity run. |
| I7 | "What is hidden" was confounded with time: a random hidden cart leaves context from after it, and purchase age had no reference date. | The plan's E1 and E3. | E1 is a 2 x 2 (which cart; context from all or only before). Age is relative to the hidden cart, from the start. |
| I8 | Training and serving see different histories: 44% of crawled fans held in part, served fans whole, and play tokens no crawled fan has. | `FINDINGS.md` data; the architecture's event type. | Random truncation in training, recall by held length, plays removed from the candidate model. |
| I9 | Seed noise unmeasured, and every experiment tuning on the same validation fans. | The plan. | Five seeds at E0, a floor of twice the seed spread, and half the validation fans held back until the end. |
| I10 | The evaluation fans are selected by the crawl: only fans read after the window count, and the refresh reads heavy buyers first. | `recs.py` `sample_fans` (`seen >= T + HORIZON`); `policies/ring1/run.py` `REFRESH_MIN = 4`. | The locked fans are all read once after the test window (decision D7); recall is reported by the fan's activity. |
| I11 | Strata were missing: forward targets lean to new releases, which have no id as of the cutoff. | W6, N4. The share of targets under 60 days was not counted. | Rows report by target age, by buyers as of the cutoff and by history length; the bar is on older targets. |
| I12 | "Watch for collapse" had no measure, and with a maximum over K one high-norm vector takes all 300. | The plan's E7. | 300 / K per vector, each vector's share and the pairwise cosine logged, K after negatives. |

One point of the reviewer's order was not taken: it put the semantic id after K. Here identity (E5) stays before
depth and K, because the person's priority is inputs before capacity.

## Not checked

- The share of forward targets released in the last 60 days (I11) and the refresh's real ordering of the locked
  fans (I10) are counted when the benchmark is built.
- No paper was read in full. Where summaries disagreed (PinnerFormer's window is given as 14 and as 28 days) the
  plan does not rely on the number.
- No source was found that tests collaborative semantic ids on a catalogue this small, or multi-interest models on
  purchase data with carts.
- Whether GRID's code fits a two-tower (it is built for generative retrieval) was not checked: only its tokenizer
  is of interest.
