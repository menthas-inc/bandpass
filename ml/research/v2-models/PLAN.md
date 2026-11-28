# Round 2: larger models, listening, radio, and the crawl that feeds them

Started 2026-11-27. The person's five aims, in their order, with what each phase produces and what ends it. The
understanding this starts from is `../FINDINGS.md`; what happens is in `LOG.md`.

## The aims

1. See where production is: the jobs and their cadence, the algorithms and what each powers.
2. A research environment, with this log as its memory.
3. New, parameter-heavy models now that the data is six times round 1's, and objectives beyond purchase (listening).
   Narrowed 2026-11-27 to one candidate model for one list, For you: see phase 3.
4. A radio: start a scene, hear a genre-consistent run of tracks.
5. A crawl strategy that maximises the value of what is collected, given all of the above.

## The bar for the whole round

The nightly's two-stage ranker (`ml/local/recs.py`, finding W2) is the model to beat. A new model earns a place in the
night only if it beats that ranker forward in time with a paired lower bound above 0, on validation fans, and again on
a test window nobody tuned on. "Better than the walk" is not a result any more.

## Phase 1 · Where production is

**Produces** `01-production.md`: two diagrams and one table.

- **Jobs:** every scheduled thing (the Mac's crawl service, planner and upload; the server's night and its Sunday
  training; Modal's shadow night; the scrub; the extension's own collection pass and Build), each with its clock, its
  inputs, its outputs and who reads them.
- **Algorithms:** per surface (Albums, New to me, Labels, Fans, For you on the phone, Like this, scene sort, lead
  track), the algorithm in two lines and one real example traced end to end: a real fan's history in, the top of the
  list out, with the features that put the first item there.
- Settles the open line in FINDINGS: which browser model the store build carries.

**Done when** the person has read it and nothing in it surprises them twice.

## Phase 2 · The research environment

**Produces** a benchmark, a training harness on Modal and a leaderboard. No result yet.

### The benchmark (`bench/`)

1. **Fixed for the round:** a pinned release; forward in time at three cutoffs; the same validation fans for every
   model; fan-bootstrap intervals. One function: lists in, a leaderboard row out (`bench/bench.py`, with its own
   self-check; round 1's `ml/lib/evalkit.py` is bound to round 1's export format and was not reused).
2. **Nothing after the cutoff, anywhere** (review R1, I1, I2). A model scored at a cutoff is **trained** on
   purchases dated before it, for all fans: one training per cutoff. Its derived inputs too: the graph, the scene
   tree, the 5+ line, the vocabularies, the popularity counts of the loss. As a ranker feature the candidate model
   is retrained at each of the ranker's cutoffs (six today), or the ranker learns to trust a leaked score.
3. **What a row reports:** recall@100 and @300, with these apart: new-band and own-band targets (R2); targets
   released in the last 60 days and older ones (new releases have no id as of the cutoff and belong to the
   new-release source, so the candidate model's bar is on the older ones); the album's buyers as of the cutoff
   (0 to 4, 5 to 49, 50+); the fan's held history length.
4. **What a source adds, at equal budget** (I5): the union of today's sources plus the new 300, against the union
   plus the better of the walk's next 300 and EASE's next 300. Any extra 300 raise recall; only the difference counts.
5. **Baselines and cheap bars first:** popularity, own-band frequency, the walk, EASE, BLEND, the nightly ranker;
   then the bars a neural model must clear: EASE on more than 20,000 albums, and a tuned iALS from `implicit`
   (which is also the library cross-check of the harness). They check the harness against numbers we hold (W2).
6. **Two halves of the validation fans** (I9): experiments select on one; the other is read once, before the test
   window. Nine experiments on the same fans would otherwise fit them.
7. **Nested sizes** (about 25,000, 50,000, 100,000 and all 200,000 fans, sampled whole by hash): the benchmark
   reports any model's learning curve. The smallest slice finds bugs in minutes and never ranks models.
8. **A test window:** the locked hash bucket's purchases after 2026-11-27. Today's refresh reads a fan again only
   when four or more purchases are expected, so a window "gathered by the refreshes" would hold heavy buyers only
   (I10): the locked fans are read once more, all of them, after the window closes (D7). Opened once per ship
   decision, never for tuning.

### Training on Modal (`train/`)

Ready libraries for everything that is not our idea, so a bug is in our inputs and labels or nowhere.

| Piece | Library | Why |
| --- | --- | --- |
| Loop, checkpoints, resume, early stopping, gradient clipping, learning-rate schedule | PyTorch Lightning (`Trainer`, `ModelCheckpoint`, `EarlyStopping`, `LearningRateMonitor`) | Modal's own long-training pattern: checkpoints on a Volume, `retries`, resume from `last.ckpt` |
| Fan tower | `torch.nn.TransformerEncoder` | No attention code of our own |
| Exact top-k, residual k-means codes | FAISS (`IndexFlatIP`, `ResidualQuantizer`) | The semantic id's codes and the nightly lookup |
| Learned semantic ids, if the k-means codes earn a follow-up | GRID (Snap's open framework: RQ-VAE, RVQ, residual k-means) | Only its tokenizer; to be read before it is depended on |
| Scene path | `ml/research/lead/scenes/scenes.py asof` | Already runs in the night |
| Library baselines | `implicit` | The cross-check above |
| Today's sources (walk, EASE, new releases) | `ml/local/recs.py` `Graph` | The night's own code, as of each cutoff |
| Sweeps | Modal `.map()` over configurations, one container each | Seeds and arms in parallel |

The only model code we write: the item tower's sum, the pooling into K vectors, the masking of carts, and the loss
(in-batch plus uniform negatives with the popularity correction). Each has a test that fails first: the loss
against the exact full softmax on a toy catalogue, the masking against a hand-built fan, the whole model
overfitting ten fans to zero loss.

**A separate Modal app** (`bandpass-research`), never `bandpass-jobs`: a deploy there kills a running night, and
022's shadow nights are being counted. It reads a pinned release from `bandpass-releases` with a read-only key
(D2) and keeps runs on its own Volume.

### What every run records (so a run can be read, not only scored)

Written as a CSV in the run's Volume folder (Lightning's `CSVLogger`), which the agent reads, and as TensorBoard
logs beside it (`TensorBoardLogger`; histograms of gradients and weights per parameter group), which the person
opens with `uvx modal serve ml/research/v2-models/train/app.py`. Nothing goes to an outside service (D6). The
TensorBoard URL is public while the app is served or a run is in flight: it shows curves and run names, no fan ids.

- **Every N steps:** training loss; learning rate; temperature; gradient norm and update-to-weight ratio per
  parameter group (album ids, semantic ids, side features, each tower layer, the K queries); share of the batch's
  negatives that the fan in fact owns.
- **Several times an epoch** (R8): the forward validation metric in full (the benchmark's row on a fixed sample of
  fans), the masked validation loss, and the gap between them.
- **Health of the representation:** the singular spectrum and effective rank of the item table (R7); the norm of
  item vectors against their popularity; cosine between a fan's K vectors (R6); items per semantic code (R10).
- **Stopping:** early stopping on the forward metric, short patience; the best checkpoint kept.
- **A run card:** commit, release, cutoff, configuration, seed, GPU, minutes, cost. The log entry links it.

After each experiment the agent reads these files and writes the entry's Reading from them: not only which arm won,
but what the curves say about why (who got gradient, what collapsed, where validation turned).

**Decided 2026-11-27:** $100 a month with GPU (D1), the research key now (D2), TensorBoard on Modal (D6).

**Done when** the baselines' rows are on the leaderboard, the nightly ranker's row matches its own gate, and a
ten-fan overfit run shows every recorded signal on the dashboard and in the files.

## Phase 3 · One new candidate model, optimised on its inputs and labels

**Decided by the person, 2026-11-27.**

- **Surfaces.** One list, "For you", on the web and the phone: the server's nightly list (today's Local tab,
  renamed). Albums, Labels and Fans leave the web for everyone; New to me stays as a filter on For you (own bands
  masked); the random slot goes. Like this is the second surface, if the model beats the walk on 019's check. The
  browser's graph and its pass stay.
- **Shape.** Two models: one new candidate generator (CG) and the ranker we have (LightGBM, with its gate). The CG
  enters as a candidate source and as ranker features.
- **Unit.** Albums. Track purchases fold into their album; subscriptions and bundles fold to one item a band. Which
  track was bought stays as a side table (the lead track, later radio). The 11% of track items the manifest calls
  unfolded are standalone singles, tracks Bandcamp lists with no album: each is an album of one track (D9), its id
  minus the track's (`bench.purchases`). The night's loader drops them; the round's data keeps them.
- **Method.** No search over architectures. One architecture is fixed below; the experiments are on inputs, labels
  and negatives, one variable an entry.

### The architecture (signed off 2026-11-27)

Two towers, several fan vectors, a dot product. One item space serves For you, Like this and radio.

- **Item tower:** a sum of embeddings.
  - The album's own id, for albums with 5+ buyers as of the cutoff. Buyers are counted after the fold
    (`ml/dataset/build.py`): every fan who bought the album or any of its tracks; a track with no known album stays
    an item of its own.
  - A **collaborative semantic id**: the album's path in the scene tree (broad, mid, niche), or residual k-means
    codes over collaborative vectors (E5 compares). The scene tree covers the same albums that have an id of their
    own (5+ buyers), so by itself it gives the tail nothing (I3): an album under the line takes its band's path.
    The tree is rebuilt every night with a warm start, so the one a checkpoint trained on is frozen with it (I2).
    Codes learned from content are not available (tags on 0.1% of albums, no audio).
  - Band, label, genre.
- **Fan tower: a set, not a sequence.** Every purchase held for the fan, each token the item vector plus the
  purchase's age **relative to a reference date**: the hidden cart's date in training, now at serving (I7).
  Order-free, not time-blind. Depth 0 is a mean over the tokens (E0); the transformer is E6.
- **Histories as held** (I8): 44% of crawled fans are held in part and a served fan whole, so training cuts
  histories at random lengths, and recall is reported by held length.
- **Purchases only.** No play, skip or wishlist tokens: no crawled fan has them, so the model would meet them
  untrained at serving. They belong to the ranker and a listener's own layer.
- **Several interests** (E7): K learned queries pool the set into K fan vectors; an album's score is its best dot
  product over them. K = 1 until E7.
- **Not here: a mixture of experts.** That is the ranker, the day it learns plays, wishlist adds and purchases
  together.
- **Loss:** sampled softmax over cosine with a temperature, in-batch and uniform negatives, the popularity
  correction.
- **Serving:** vectors computed in the night; every album scored exactly for the few fans served. Like this is the
  same lookup with the seeds as the set. No model in the request path.

### The experiments, in order (final 2026-11-27, after `02-design-review.md`)

Each is one log entry with its bar written first. Three seeds an arm. A difference under twice the seed spread of
E0 is not a result (R11, I9). Arms are compared each at its own early-stopped best, never at equal steps (R4).

| # | Experiment | Arms | Why here |
| --- | --- | --- | --- |
| E0 | **The floor.** The fan tower as a mean over the set, K = 1, own id plus band, label, genre, mixed negatives. Tune temperature, learning rate and batch size once. Then five seeds. Write the round's bar from it. | one | The noise every later result is read against, and the model the rest must beat (R3, R14). |
| E1 | **What is hidden** (the label). | 2 x 2: a random cart or the newest; context from all other carts or only from carts before the hidden one. Examples per epoch equal. | The largest lever, and the person's framing. Crossing the two separates "which cart" from "may the model see the future" (I7). |
| E2 | **Negatives and the popularity correction.** In this order (2026-11-28): the correction's strength (done: none), then which kind, then how many and in what share, so the count is judged under the right kind. | in-batch plus uniform; exposed; neighbourhood; the correction's strength; the count | H9 and the literature agree that negatives decide a contrastive model, so they come before any input or capacity question (I6). |
| E3 | **Which targets count** (the label). | carts alone or with their bands; new-band targets weighted up or alone | Repeats are easy and already served by the new-release source (R2). Round 1: carts with bands ordered models as forward-in-time did. |
| E4 | **History** (the input). | all held or the newest 100; random truncation on or off; age on tokens removed | W5: old purchases lowered the walk. I8: train and serve see different lengths. |
| E5 | **The item's identity** (the input). | band only; + scene path; + residual k-means codes; own id on top or not; the id line at 5+ or 2+ | Whether the tail gets a usable vector (R10). N3 found scenes add nothing to the ranker, so "band only" is a real arm. |
| E6 | **Depth and width.** | fan tower 0 (the mean), 1, 2, 4 layers; width 64, 128, 256 | On the learning curve at nested sizes (R12), reading the spectrum (R7). Does the transformer beat the mean? |
| E7 | **K fan vectors.** | 1, 4, 8; each vector retrieves 300 / K; against a walk seeded from each of the fan's top scenes | W7 says fans are blends; R6 says multi-interest models fail quietly. The per-scene walk is the cheap version of the same idea. |
| E8 | **The schedule, at the chosen configuration.** | learning rate, warm-up, weight decay on tables or not, batch size | Training length is not an arm: every run's curve and early stop already give it (R8). |
| E9 | **Into the ranker.** A fourth source and features, with a candidate model per ranker cutoff. | with, without | The round's bar. Then the second half of the validation fans, then the test window, each once. |

An experiment that moves the forward metric by less than twice the seed spread keeps the simpler arm.

### How it is scored

- **What it adds at equal budget:** phase 2, benchmark item 4. This is the number each experiment selects on.
- **Recall@300 alone**, forward in time, with the strata of benchmark item 3. The bar is on targets older than 60
  days; new-band targets are the ones that matter most.
- **The end number (E9):** the ranker's recall@100 with the candidate model against the ranker today.
- Whatever is hidden in training, the score is forward in time: the list is for tomorrow.

### Listening (H3)

Count the plays, calibrate X on what the listener then bought, report seconds listened for every served list. Plays
stay out of the candidate model (I8). They enter the ranker as exposed negatives and graded positives for that
listener.

**Kill rule.** After E0 to E2 and one run at the larger capacity of E6: if the candidate model adds less at equal
budget than the bar E0's entry wrote, and its learning curve is no steeper than the walk's, it is logged dead and
the round moves to radio and the crawl with the ranker as it is.

**Done when** the CG is a source in the night behind the ranker's gate, or is logged dead with reasons.

## Phase 4 · Scene radio

A product feature: it gets a spec through `/plan-feature` before any surface is built. The research part:

1. **What "consistent" means, measured.** Offline proxies for a run of tracks: neighbouring tracks' co-purchase lift,
   share of the run inside one niche, label and genre agreement, tag overlap where tags exist. Scenes are co-purchase
   communities, not genres, so this has to be checked, not assumed.
2. **Radio v0 from what exists:** a scene at the niche or mid level, albums by their weight in the scene mixed with
   recency, the lead-track rule of spec 014 for the track, the heard record and Not for me removed, no band twice in
   ten. No new model.
3. **Radio v1:** order by the sequence model's item vectors, so each track follows from the last.
4. **The measure is listening:** seconds per session and skip rate, v0 against a shuffle of the fan's own list.

Radio is also where H3 gets its data: a radio session is many plays from a list we chose, with outcomes.

**Done when** v0 plays on the development build and its sessions are in the listen log with their origin.

## Phase 5 · The crawl, for the models we now have

1. **Replay with the winner.** `lead/slope`'s replay asked what the walk wants. Ask the round's best model the same:
   more fans, deeper histories, fresher pages, or release details, in gain per thousand calls.
2. **Depth, again.** Depth went to 0 because old purchases dilute the walk (N6). A sequence model reads order and may
   want them. This is the question most likely to reverse.
3. **Details coverage:** what share of the albums that matter have tags, dates and tracks, and what the content
   features gained in phase 3.
4. **A written policy** with shares per call type, replacing the planner's defaults, and a decision entry in
   `docs/tech/decisions.md`.

**Done when** the planner runs the new shares and the log says what they are expected to buy.

## What I would change in the order

The five aims stand. Three things have a calendar lag that no compute removes, so they should start early and run
beside the phases, not after them:

- **Listening data accumulates by the week.** Read the listen log in phase 1, and bring radio v0 (phase 4, step 2)
  forward to just after the benchmark: it needs no new model and it is the best source of plays we will have.
- **The crawl decides today what data exists in a month.** A small hedge now, before phase 5: keep depth for a
  uniform sample of fans (a few percent of calls), so the sequence model has full histories to be tested on.
- **The test window is time.** It starts filling the day phase 2 fixes it.

## Open, for the person

What waits on the person, and what was decided, is in `QUEUE.md`.
