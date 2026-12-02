# How this model learns: a running notebook

For building intuition about the learning task, not for results (those are in `LOG.md` and `LEADERBOARD.md`). Each
experiment adds what its curves showed: what moved first, what stayed flat, what a signal means and how to read it.
Newest experiment last. A claim here is an observation from one or a few runs unless it says otherwise.

## The task in one paragraph

A fan is shown as the set of albums they bought before some date. One of their carts is hidden, and the model must
rank the hidden album above about 5,000 other albums (the other fans' hidden albums in the same batch, plus 4,096
drawn at random). It is scored on something harder and different: given everything a fan held before a cutoff, do
the 300 albums it ranks highest, out of about 600,000, contain what the fan bought in the next 30 days? Chance on
that is 0.05%. Popularity gets 3.7%, the co-purchase walk 7.9%.

## The model at E0, and what is not in it

- **An album** is a sum of four learned vectors: its own id, its band, its label, its genre (64 numbers each).
- **A fan** is the plain average of their albums' vectors, each with a vector for the purchase's age added.
- **The score** is the cosine between the two, divided by a temperature the model also learns.
- **There is no activation function and no layer anywhere.** E0 is a bag of embeddings: everything it knows is in the
  tables. The only non-linear steps are the normalisation inside the cosine and the softmax in the loss. Whether
  layers (a transformer over the set, E6) or several fan vectors (E7) add anything is still to test: nothing here
  says which activations or depths work, because none has been tried yet.

## How to read each recorded signal

| Signal | What it is | What healthy looks like | What it showed so far |
| --- | --- | --- | --- |
| `train/loss` | Cross-entropy of the hidden album against the step's negatives, after the popularity correction | Falling. Its level means little: the correction adds about 5 to every random negative's score, so it starts near 14.7, not at ln(5,120) = 8.5 | 14.7 to 10.9 in five epochs |
| `train/positive_first` | Share of rows where the hidden album beats all 5,119 negatives | Rising. The honest "accuracy" of the training task | 0.7% to 5.8% in five epochs |
| `val/recall300` | The forward metric on the benchmark's fans, full catalogue | Rising, then flat: the early stop watches this | 0.4 to 5.5, still climbing |
| `val/recall300_own_band`, `_new_band` | The same, split by whether the fan already owns the band | Own-band rises first and higher | 10.4 against 4.1 |
| `val/adds300` | Candidate recall with the model's 300 added to today's sources, minus with the walk's next 300 added | Above zero is the round's bar | -2.5 to -1.1: not yet worth more than more of the walk |
| `train/temperature` | The learned sharpness of the softmax (lower is sharper) | Moves early, settles | 0.070 up to 0.087, then down to 0.082 |
| `update/<group>` | How far one step moved a group's weights, relative to their size | About 0.001: much lower learns nothing, much higher thrashes | 0.0015 to 0.0026 at learning rate 0.001 |
| `grad/<group>` | Gradient norm per group | No group at zero, none exploding | genre and age largest: few parameters, hit by every example |
| `health/item_effective_rank` | How many of the 64 dimensions the album vectors really use | Near 64 at the start (random); a fall toward a few would be collapse | 62.6 to 63.5 |
| `health/item_norm_by_popularity` | Correlation between an album vector's length and its popularity | Near zero: with a cosine, length cannot buy score | 0.00 to 0.04 |

## E0, first run (learning rate 0.001, batch 1,024; read at five epochs, run still going)

- **Nothing happens for the first epoch, then recall climbs about a point an epoch.** The learning rate warms up
  over 500 steps (2.6 epochs), and validation recall is flat until the rate is real. It was still rising in a
  straight line at epoch five: this configuration is under-trained, not converged.
- **Why it is slow: the tables learn sparsely.** A step touches the 5,120 albums that are its positives and
  negatives, out of 587,000 with their own id, plus each fan's context. An album's own vector gets a gradient only
  when it appears, so most rows move rarely however healthy the average update looks. The shared vectors (band,
  genre, age) get gradient from every example and move first.
- **That is why "own band" is learned first.** Two albums of one band share the band vector, so the model can put a
  fan near the bands they own long before it knows individual albums. Own-band recall is 2.5 times new-band recall
  at epoch five. This is the published warning about baskets (review R2) showing up in the first curve: the easy
  gain is repeats, and the number that matters for a candidate model is new-band.
- **The temperature softens, then sharpens.** It rose while the model was mostly wrong (a softer softmax costs less
  when the ranking is poor) and began to fall once the positives started winning.
- **No collapse.** The album vectors still use nearly all 64 dimensions. That is expected this early; the reading
  to watch is whether it drops as the id vectors pick up structure.
- **Open after this run:** does a higher learning rate reach the same place faster or a better one (the tuning
  arms); where does recall flatten; does new-band recall keep growing after own-band has flattened.

## E0, tuning (five runs at one cutoff, one seed each: read as directions, not results)

| Run | Best recall@300 | At epoch | Adds@300 there | New band | Own band | Minutes |
| --- | --- | --- | --- | --- | --- | --- |
| learning rate 0.001, batch 1,024 | 9.19 | 14.8 | +0.74 | 7.17 | 15.88 | 16 |
| 0.003, batch 1,024 | 8.56 | 6.3 | +0.50 | 6.61 | 15.01 | 8 |
| 0.003, batch 512 | 8.95 | 5.8 | +0.74 | 7.02 | 15.57 | 8 |
| 0.003, batch 2,048 | 8.48 | about 8 | +0.25 | 6.48 | 14.3 | 8 |
| 0.01, batch 1,024 | 9.13 | 12.3 | +1.01 | 7.47 | 14.91 | 14 |

Each number carries a fan-bootstrap interval of about 0.7 either side, so no two of these rows are told apart.

- **The learning rate changes the speed, not the destination.** Ten times the rate reaches 8.2 by epoch four where
  the slow run needed eleven, and all five runs end between 8.5 and 9.2. For a bag of embeddings the loss surface
  seems forgiving: there is one place to go and the rate decides how soon.
- **The training task keeps improving long after the forward metric has flattened.** At rate 0.01, between epochs 5
  and 14 the share of rows where the hidden album beats every negative doubles (13% to 28%) and the loss falls from
  10.0 to 8.1, while recall@300 moves from 8.3 to 8.8. The model keeps getting better at telling a fan's hidden
  album from 5,000 others, and almost none of that carries to "what will they buy next month". It is a plateau,
  not a fall: nothing like the sharp second-epoch drop the literature warns of (review R8) showed up.
- **Late training is where new-band recall comes from.** Own-band recall is done by epoch four or five (about 14
  to 15) and then drifts sideways or slightly down. New-band recall keeps creeping (6.5 to 7.5 at rate 0.01), and
  what the model adds over the walk's next 300 rises with it (+0.4 to +1.0). The reading: the shared band vectors
  are learned early; the albums' own vectors, which carry who-buys-with-whom, fill in slowly because each gets
  gradient rarely. Stopping early would keep the easy half and lose the half we want.
- **Smaller batches looked a little better at the same rate** (adds +0.74, +0.50, +0.25 at 512, 1,024, 2,048). A
  smaller batch is more steps an epoch and fewer in-batch negatives a row; these runs cannot say which matters, or
  whether the order is real.
- **The temperature only ever sharpens after the first few hundred steps:** 0.07 at the start, up to about 0.09
  while the model is mostly wrong, then down to 0.044 (rate 0.01) or 0.056 (rate 0.001) by the end.
- **All 64 dimensions stay in use** (effective rank 63.0 to 63.8 in every run). No sign of the embedding collapse
  the literature describes (R7) at this width; whether a wider table would be used as fully is E6's question.
- **Popular albums grow longer vectors** (correlation of length with popularity 0.1 to 0.2 by the end): they get
  more updates. With a cosine score the length buys nothing, so this is a curiosity, not a bias.
- **Cost and speed:** 192 steps an epoch at batch 1,024, about a minute an epoch on a T4 with four validations in
  it; a run is 8 to 16 minutes and about $0.19 (five runs raised Modal's metered cost by $0.95).

## E0, the fifteen runs (five seeds at three cutoffs, learning rate 0.01)

- **The destination barely depends on the seed.** Over three cutoffs together, recall@300 is 9.24 with a spread of
  0.06 across seeds, and what the model adds over the walk's next 300 is +0.99 with a spread of 0.04. At a single
  cutoff the spread is 0.08 to 0.22: three thousand fans are a noisier ruler than five thousand. For this model the
  random start and the order of batches hardly matter; which fans you measure on matters five times more.
- **Every run looks the same.** Best checkpoint after 10 to 14 epochs (1,900 to 2,400 steps), 10 to 13 minutes,
  temperature settled at 0.05, 21% to 24% of training rows with the hidden album first, all 64 dimensions in use
  (effective rank 63.7). A curve that departs from this shape in a later experiment is the thing to look at.
- **Later cutoffs score higher**: 8.67 at 2026-08-15, 9.10 at 09-15, 9.96 at 10-15. More purchases are in the
  graph at a later cutoff and the fans scored are a little different, so this cannot be read as "more data helps"
  on its own; the learning curve at nested sizes (E6) is the clean version of that question.
- **Size:** 70 to 73 million parameters, nearly all of them the two big tables: 705,000 to 738,000 album ids and
  331,000 to 389,000 bands, 64 numbers each. Labels (13,000) and genres (27) are small change.
- **A model with no layers beat the walk.** The walk is co-purchase with a fixed normalisation; this model has
  co-purchase through learned vectors plus band, label and genre, and can learn how much an old purchase counts.
  Which of those carries the gain is E4's and E5's to say. The lesson so far is about priors, not depth: the first
  thing to try on a new source was the simplest thing, and it was enough to clear the bar.

## E1, what is hidden (two arms against E0, three seeds, three cutoffs)

- **A fixed example a fan is memorised in two epochs.** Hiding always the newest cart gives the model the same
  198,000 (fan, cart) pairs every epoch. Its training curve falls in steps, one an epoch (loss 10.4, 7.5, 5.8), the
  share of rows with the hidden album first shoots to 60%, and validation recall peaks at epoch two (7.8) and
  slides to 6.4 to 7.1. This is the sharp overfit the literature warns of (review R8), and here its cause is plain:
  not the model's size but the number of distinct examples. E0 draws a different cart each time a fan comes round,
  so no epoch repeats the last, and it never shows this shape.
- **How to recognise it:** training "accuracy" racing ahead (above 40%) while validation turns down. In E0 the two
  drift apart slowly and validation only flattens.
- **A harder input learns more slowly, not worse.** With context only from earlier carts the model sees about 42
  purchases a fan instead of 70, and recall climbs about 0.1 a epoch for twenty epochs where E0 is done by epoch
  six. Its one long run ended above E0's level at that cutoff (9.80 against 9.10).
- **The stop rule is part of the experiment.** "No gain in eight validations" (two epochs) is fine for a curve that
  flattens early and wrong for one that creeps: validation wobbles by 0.1 to 0.2 between checks, about as much as
  a slow learner gains in two epochs, so a run of bad luck ends it. Runs of this arm stopped anywhere from epoch 7
  to epoch 24, and the early ones were a point lower. Seed spread went from 0.06 to 0.30 for that reason alone.
  When one arm's seeds disagree far more than another's, look at where each run stopped before believing either.

## E1b, the stop rule (the same model trained to the end): a correction to what is above

**What I wrote under "E0, tuning" was wrong in one place, and it matters.** I read the flat stretch after epoch six
as a plateau ("the learning rate changes the speed, not the destination"; "the training task keeps improving long
after the forward metric has flattened"). It was not flat. It was creeping more slowly than my stop rule could see.

- **The curve of a run allowed to finish** (2026-10-15, one seed; recall@300 / new band / adds / learning rate):

  | Epoch | Recall@300 | New band | Adds@300 | Learning rate |
  | --- | --- | --- | --- | --- |
  | 5 | 8.9 | 7.0 | +0.5 | 0.0098 |
  | 10 | 9.9 | 7.7 | +1.0 | 0.0088 |
  | 16 | 10.4 | 8.3 | +1.4 | 0.0071 |
  | 21 | 10.5 | 8.5 | +1.6 | 0.0051 |
  | 26 | 10.9 | 8.8 | +1.7 | 0.0030 |
  | 31 | 11.2 | 9.2 | +2.0 | 0.0013 |
  | 36 to 40 | 11.3 | 9.45 | +2.0 | 0.0003 to 0 |

- **Three phases.** Fast (epochs 1 to 5: zero to 9, mostly band-level knowledge). Slow (5 to 30: about 0.1 a epoch,
  nearly all of it new-band recall, which grows by a third). Settling (the last few epochs, as the learning rate
  goes to zero).
- **Why the short rule failed.** Between two validations the metric wobbles by 0.1 to 0.2 (3,000 fans, a different
  set of hidden carts in the last batches). The slow phase gains 0.025 a validation. "No gain in eight validations"
  therefore fires on noise, typically between epochs 7 and 16. Waiting 24 validations let most runs reach the cap.
- **What it cost:** 1.1 points of recall@300 and 0.8 of adds, more than anything E1 varied. The lesson for reading
  curves here: a plateau is only a plateau if the smoothed curve is flat for longer than the noise can hide a
  slope. Compare the average of the last ten validations with the ten before, not the best against the last eight.
- **Not separated yet:** the learning rate decays over those same epochs, so the late gain may come from smaller
  steps (the tables settling) as much as from more steps. E1c runs shorter schedules to their end to tell.
- **Still true from before:** own-band is learned first and new-band late; the albums' own vectors are the slow
  part; all 64 dimensions stay in use (effective rank 63.85 at the end); the temperature keeps sharpening (0.034).
  The share of training rows with the hidden album first reaches 36% and is still rising slowly at the end.

## E1c, how long (10 and 20 epochs run to the end of their schedule, against 40)

- **The decay and the steps each buy something.** Ten epochs with the learning rate taken all the way to zero end
  at 9.83. Runs of about the same length that were stopped with the rate still near its peak (E0) ended at 9.24.
  So settling the tables with small steps is worth about 0.6 on its own. Then more epochs add more, less each
  time: 9.83 at ten, 10.31 at twenty, 10.36 at forty.
- **Diminishing returns set in around twenty epochs** for recall; what the model adds over the walk still gains a
  little from twenty to forty (+1.64 to +1.79), and that little is new-band recall, the slow part once more.
- **A fixed length is a steadier ruler than a stop rule.** Three seeds differ by 0.09 at ten and at twenty epochs.
  Under "stop when flat" they differed by 0.15 to 0.25, because where a run stops is itself random.
- **How to train this model, as of now:** learning rate 0.01, warm-up 300 steps, cosine decay to zero over a
  fixed 20 or 40 epochs, no early stop; keep the best checkpoint by the forward metric (in practice the last
  few are the best). About a minute an epoch on a T4.
- **What I would look at in the next curve:** whether a change (negatives, inputs, layers) moves the fast phase
  (band-level, first five epochs) or the slow one (album-level, new-band). So far everything that helped did so
  in the slow phase.

## E2a, the popularity correction (full, half, none; 20 epochs)

- **What the correction is, in one line.** An album bought by many fans turns up as a negative in many batches.
  The correction discounts each negative by how often it is expected to turn up, so a popular album is not
  punished just for being common. Without it, popular albums are pushed down harder.
- **What removing it did to the list.** The model found more of the less-held targets (5 to 49 buyers: 5.7% to
  7.1%) and fewer of the popular ones (50+ buyers: 19.4% to 18.5%). Taken alone the list was no better.
- **Why it still won.** The walk and EASE already put the popular albums among today's candidates. A list that
  leans away from them overlaps less, so its 300 bring more that is new: adds went from +1.64 to +2.07.
  The same model has two different jobs, "be good alone" and "add to what is there", and they pull the popularity
  knob in opposite directions. Round 1 found the same shape in the walk itself (a popularity penalty helps).
- **How the curves differ.** The loss sits near 4 instead of 8 (the correction adds about 4 to every random
  negative's score, so levels are not comparable across this knob; slopes are). Recall alone trails the corrected
  run by about 0.3 all the way; adds leads it from epoch five on. The temperature settles softer (0.054 against
  0.042): with popular negatives counting in full, the model is less sure.
- **A habit to keep:** when a change moves standalone recall and adds in opposite directions, look at the strata
  by buyers. The answer is usually in who the list is for, not in how good it is.

## E2a2, the correction below zero (-0.5 and -1)

- **The knob has a best point, and it is at zero.** Adds@300 across the whole range: +1.64 (full), +1.89 (half),
  +2.07 (none), +2.05 (-0.5), +1.72 (-1). Standalone recall@300: 10.31, 10.33, 10.17, 9.55, 8.47.
- **Why it turns over.** Each step down trades popular targets for less-held ones (targets with 50+ buyers: 19.4,
  19.2, 18.5, 16.8, 14.1; with 5 to 49: 5.7, 6.3, 7.1, 7.9, 8.2). Up to zero, what is given up was mostly already
  among today's candidates, so the trade is free. Past zero the model gives up popular albums the other sources
  had not found either, and the tail it gains is thinner than what it loses.
- **A way to think about any source:** its value is recall on what the others miss, and there is a point where
  leaning away from them starts costing more than the overlap it avoids. A knob like this should be swept until it
  turns over, as here, not stopped at the first gain.
- **On the harness:** Modal interrupts a container now and then and runs the work again on its own. A failure
  marker is therefore not final; the run's card is. (I re-ran one such run by hand before learning this.)

## E2c, negatives chosen for the fan (exposed, two steps out; 16 or 128 a row)

- **A hard negative is only useful if it is truly a negative.** Both kinds are drawn from the neighbourhood a
  fan's next purchases come from. In the first steps of training one of them outranked the hidden album in 95% of
  rows, and still in 75% after five epochs: the model keeps being told that plausible albums are wrong.
- **The dose shows it.** Sixteen a row cost 0.2 (two steps out) or 0.7 (exposed) of recall@300; 128 a row cost 0.9
  or 1.9. A helpful negative would get better with more of it, up to a point; these only get worse.
- **Exposed negatives teach a specific wrong lesson.** "This fan does not want more from the bands they own" is
  false more often than any other statement about a fan, and own-band recall fell by 2.5 and 6 points. The small
  gain on new-band targets (+0.15 at 16 a row) is the same lesson's good side: attention moved off owned bands.
- **What the curves looked like:** `train/hard_above_positive` started near 0.95 and fell slowly; the temperature
  stayed softer than in a plain run (0.08 against 0.06 at the same step), the model less sure of everything.
- **What this does not rule out:** negatives from the middle of a ranking, which skip the top where the false
  ones are, and far fewer than 16 a row.

## E6, the network (five single changes to the bag of embeddings; 20 epochs, nine runs each)

Recall@300 on the runs' own validation, averaged over each arm's nine runs, by epoch:

| Epoch | reference | `attn` | `mlp` | `untied` | `wide` | `gate` |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2.2 | 1.4 | 2.2 | 1.1 | 4.3 | 2.3 |
| 3 | 7.0 | 7.0 | 7.3 | 6.5 | 7.3 | 6.9 |
| 5 | 8.1 | 8.7 | 8.4 | 7.9 | 8.0 | 8.0 |
| 10 | 9.1 | 10.3 | 9.5 | 9.4 | 9.1 | 9.0 |
| 15 | 9.9 | 10.9 | 10.0 | 10.0 | 9.7 | 9.7 |
| 20 | 10.3 | 11.2 | 10.3 | 10.2 | 10.1 | 10.0 |
| Training loss at 20 | 6.07 | 6.19 | 5.86 | 6.48 | 4.57 | 6.08 |
| Hidden album ranked first, training | 31% | 28% | 33% | 28% | 47% | 32% |

- **The transformer wins by generalising, not by fitting.** It starts slower than the mean (two epochs behind), passes
  it at epoch 4 and holds about 0.9 from epoch 8 on. Its training loss is *worse* than the reference's at every epoch
  and it ranks the hidden album first less often, yet it validates higher. A model that fits training less and
  predicts the future better has learned a more transferable way to summarise a fan, which is what two small layers
  (0.1 M parameters) over the purchases can change and 70 M of table rows cannot.
- **Width did the opposite: it fits and does not transfer.** At 256 dimensions the training loss falls to 4.57 and
  the hidden album is first in 47% of rows, but validation ends below the reference. The split tells why: own-band
  recall +1.45, new-band -0.61. With four times the room per album the model memorises which fans hold which albums
  (every dimension in use: effective rank 254 of 256) and leans on the most literal signal, the band. It was ahead
  for the first three epochs (4.3 at epoch 1 against 2.2), so a wide model looks best exactly when it is read too
  early. This is the opposite of the published result for factorisation models (review T1), and the likely reason is
  that those are trained with a tuned penalty on the vectors' size and this run had none (weight decay 0): width
  without a regulariser buys memory. Width is not ruled out with one; it is ruled out as a free gain.
- **Parameters are not the constraint; the summary of the fan is.** Three arms added parameters to the tables
  (`wide` 4x, `untied` 2x, `gate` a weight per album and part) and none helped. The one arm that changed how a fan's
  purchases are combined did. For the next ideas this says: look at the fan side and at what each purchase is
  allowed to say, before the item side.
- **Untied tables halve the lesson per table.** Each album now learns two vectors from the same carts; training loss
  ends higher (6.48), the start is slower, the end a tie. The thing it can express and the tied model cannot ("holds
  A, goes on to buy B") either matters little here or needs more data per album than a 5-buyer album has.
- **The weighted parts (`gate`) moved weight off the album's own id for popular albums**: the link between an
  album's vector length and its popularity turned negative (-0.08 against +0.10), and own-band recall fell 0.7. A
  small loss, so the plain sum stays; the missing-id work will need another base than this.
- **A hidden layer on the finished fan vector barely matters** (recall a tie, adds +0.2). The same kind of layer
  inside the transformer acts on each purchase *before* the average, and that position may be the whole
  difference: after the average, the layer sees one blended vector and can only reshape the blend; before it, it can
  change what each purchase contributes, including by its age. E6b tests exactly that.
- **How to read "still climbing" under this schedule:** every arm flattens over the last epochs because the learning
  rate goes to zero there (update sizes reach 0.000 by epoch 18), so a flat tail shows the schedule ending, not the
  model being done. The honest test of "would more training help" is a longer schedule, which gave the reference
  +0.05 from 20 to 40 epochs (E1c).
- **Layers trained without trouble at a tenth of the tables' rate:** gradient norms of the two layers stayed between
  0.4 and 0.7 all run, no spikes, and the temperature followed the reference's path (0.047 at the end).

## E6b, inside the transformer (no attention; one layer; four; one seed at three cutoffs)

Recall@300 on the runs' own validation (seed 0), by epoch, with the plain mean and E6's two layers beside them:

| Epoch | mean | `purchase` | 1 layer | 2 layers | 4 layers |
| --- | --- | --- | --- | --- | --- |
| 1 | 2.2 | 2.1 | 1.6 | 1.4 | 1.3 |
| 3 | 7.0 | 7.2 | 7.2 | 7.0 | 6.8 |
| 5 | 8.0 | 8.2 | 8.8 | 8.7 | 8.6 |
| 10 | 9.1 | 9.6 | 10.1 | 10.2 | 10.4 |
| 15 | 9.9 | 10.1 | 10.8 | 10.9 | 11.2 |
| 20 | 10.3 | 10.3 | 11.0 | 11.1 | 11.4 |
| Training loss at 20 | 6.11 | 5.89 | 6.01 | 6.22 | 6.47 |
| Hidden album first, training | 30% | 33% | 31% | 28% | 25% |
| Minutes a run | 17 | 19 | 25 | 34 | 51 |

- **What helps is purchases reading each other.** The `purchase` arm gives every purchase the same kind of layer the
  transformer has (256 wide, GELU, with the purchase's age in its input) but no attention, and it ends exactly where
  the plain mean does. So it is not the activation, not the extra layer, and not age acting on a purchase. With
  attention, what an album says about a fan depends on what else that fan holds: one techno record means something
  different in a jazz collection than in a techno one, and the mean cannot express that at any width.
- **Fitting training and predicting the future came apart again.** `purchase` fits best of all (loss 5.89, first in
  33% of rows) and predicts no better than the mean; four layers fit worst (6.47, 25%) and predict best. In this task
  the training loss does not rank models. Read validation, and read training loss only for *whether* a model learns.
- **Depth: most of it in the first layer, the rest slow and steady.** Zero, one, two, four layers: 10.3, 11.0, 11.1,
  11.4 here (officially 10.33, 11.08, 11.23, 11.48). The deeper towers start slower (epoch 1 to 3) and are ahead
  from epoch 10; their gain is on bands the fan has not bought from.
- **The deeper towers look under-trained, not saturated.** Their training loss is the highest, their layers train at
  a tenth of the tables' rate (a guess from the literature, never tuned here), and 20 epochs was sized for the
  plain mean. A longer schedule or a higher layer rate may give them more; that is one run at the final step, not
  a search.
- **Gradients reach every layer:** in the four-layer tower the layers' gradient norms are 0.57, 0.34, 0.26, 0.29
  from the first to the last, steady all run. Nothing vanishes at this depth.
- **The albums' vectors use fewer directions as the fan tower deepens** (effective rank 63.8, 62.3, 61.1, 59.6 of
  64). My guess: the more the tower can do with the vectors, the less the vectors have to spread to do it alone.
  Not a problem at these values; it would be one if it kept falling.

## E2b, how many random negatives (none, 1,024, 4,096, 16,384 a step; one seed at three cutoffs)

Recall@300 forward by epoch, seed 0, mean of three cutoffs:

| Epoch | none | 1,024 | 4,096 (reference) | 16,384 |
| --- | --- | --- | --- | --- |
| 1 | 1.1 | 1.3 | 1.4 | 1.6 |
| 2 | 4.6 | 4.8 | 5.1 | 5.4 |
| 5 | 7.4 | 8.2 | 8.7 | 9.1 |
| 10 | 8.6 | 9.8 | 10.2 | 10.4 |
| 15 | 9.3 | 10.6 | 10.9 | 11.3 |
| 20 | 9.5 | 10.7 | 11.1 | 11.5 |
| Training loss at 20 | 5.57 | 5.93 | 6.22 | 6.65 |
| Hidden album first, training | 35% | 31% | 28% | 24% |
| Albums' effective rank (of 64) | 59.6 | 60.8 | 61.1 | 61.1 |
| Minutes a run | 33 | 34 | 34 | 39 |

- **More negatives learn faster from the first epoch, and stay ahead.** The order of the four arms at epoch 1 is
  their order at epoch 20. Nothing crosses. A step with 16,384 negatives tells the model about four times as many
  albums as a step with 4,096, and it shows at once.
- **The training loss cannot be compared between these arms.** Picking the hidden album out of 17,000 is harder
  than out of 1,000, so the loss is higher and "hidden album first" lower with more negatives, while the model is
  better. Across arms with different negatives, read validation only.
- **Which negatives decide which albums the list leans to.** The batch's own negatives are other fans' purchases,
  so they are popular albums; random ones fall evenly on every album with an id, so on thinner ones on average. No random negatives: thin albums are never
  pushed away and popular ones always are, and the list leans thin (recall on 5-to-49-buyer albums 8.5, on 50+
  15.9). 16,384: the reverse (7.4 and 21.1). I expected the opposite for the first arm and was wrong: an album
  that is never a negative is not lost, it is over-recommended.
- **But the gain is more than that lean.** Leaning popular by weakening the correction (E2a) cost adds; here adds
  go up with recall. The extra is on bands the fan has not bought from. My reading: with few random negatives the
  model never learns where most of the catalogue sits relative to a fan; with many, it does.
- **Random negatives keep the albums' vectors spread out** (effective rank 59.6 with none, 61.1 with 4,096 or
  more): each one is a small push apart for an album nobody in the batch bought.
- **The layers learn the same in every arm:** gradient norms 0.68 and 0.54 at the end in all four. The count of
  negatives changes what is learned, not whether the transformer trains.
- **It flattens between 16,384 and 65,536** (confirmation, 2026-12-01: 16,384 at three seeds 11.58, 65,536 once
  11.55). With 65,536 a step almost a tenth of the albums with an id are a negative in every step; whatever the
  model gains from seeing where the rest of the catalogue sits, it has by 16,384.
- **The lean to popular albums does not flatten.** Recall on 5-to-49-buyer albums goes 7.7, 7.3, 6.8 from 4,096 to
  65,536 and on 50+ 20.3, 21.3, 21.6. A random negative falls on every album with an id alike and a purchase mostly on
  much-bought ones, so every extra random one pushes the less-bought albums down a little more; the correction (0.5) was set at 4,096 and no longer balances
  it. The total hides this: watch the two buyer rows, not only recall@300.
- **Seeds agree closely at 16,384** (11.57, 11.53, 11.65; sd 0.06, as at 4,096), so a one-seed screen against it
  can still be read with the ±0.3 band.
- **Not known:** whether it is the count or the share (they moved together); the per-epoch curves of the 65,536
  runs were not read.
- **The person's reading of the flat 65,536:** the dataset is too small and too biased for more negatives to pay.
  Not tested. If right, the place it flattens should move up as the crawl grows.
- **Which knob leans which way** (worth keeping straight; I got it backwards once): a stronger popularity
  correction leans the list to popular albums, a weaker one to niche ones; more random negatives lean it popular.

## E5a and E5b, hiding ids and letting thin albums in (two doses; then the same weights with every album listed)

- **Hiding ids makes training harder and validation no better.** With 15% and 40% of ids hidden the hidden album is
  first 19% and 14% of the time in training (24% with none) and the id table's norm shrinks (2,933, 2,682, 2,499);
  the validation curves lie on the reference's from the first epoch to the last (at the September cutoff: 4.05,
  4.27, 4.22 after one epoch; 11.62, 11.66, 11.57 at the end). A regulariser helps when the gap between training and
  validation is the problem. Here it is not: the model at this width and 20 epochs is not memorising ids.
- **What an id is for.** Hiding it costs the albums with 5 to 49 buyers and pays the ones with 50 or more. A
  little-bought album has almost nothing but its id to set it apart from its band's other albums; a much-bought
  one is well described by its band and label anyway. So the id matters most exactly where it is trained least.
- **Three knobs now lean the list popular** (more random negatives, a stronger correction, hidden ids) and one row
  shows it every time: recall on albums with 5 to 49 buyers. The total hid all three.
- **Band, label and genre alone find about 4% of thin albums, and that number did not move with training**
  (4.9, 4.2, 3.8 for no hiding, 15%, 40%). The parts carry some signal about a thin album; hiding ids does not
  add any, it only changes how confidently the model ranks an album it knows by its parts.
- **An album the model was never asked to rank ends up too high.** The reference's weights, shown thin albums at
  scoring time only, give them so many of the 300 places that the albums with an id lose half their recall
  (11.58 to 7.49). The same thing as E2b's first arm (no random negatives): what is never a negative is not lost, it
  is over-recommended. With ids hidden in training the model has met such albums as negatives, and the loss
  falls to 1.1 to 1.4. Hence the next arm: thin albums in the pool from the first step.
- **Not known:** how many of the 300 places thin albums took; whether the thin albums found are mostly by bands the
  fan holds (own-band recall fell least in the hidden-id arms, which suggests so).

## E5c and E5d, thin albums trained in the pool (two arms; then the same weights listed without them)

- **A model trained to rank thin albums ranks the others worse, and it is not about places.** With every album sold
  before the cutoff in the pool the total falls 0.7 to 0.8. Listing from albums with an id again gives back 0.03.
  In the list, thin albums take about as much as they find: a wash. The damage is in the weights.
- **The curve says slower, not broken.** Validation runs 0.5 to 1.0 under the reference from step 1,000 and is still
  rising at the last step (best at 3,489 of 3,880; the reference peaks at 2,617 and stays flat). The training loss
  ends at the same value, which means little: the negatives are a different set. Twice the epochs would close
  some of the gap; nothing suggests all of it.
- **The parts are worth 3 to 5% of thin albums, three ways now** (untrained 4.9, hidden ids 4.2 and 3.8, trained in
  the pool 3.1 and 3.0). Training them to rank made them find fewer. That is the ceiling of band, label and genre
  as an identity; more needs a new input, not a new way to train these.
- **Three expectations in a row were wrong here** (hiding ids helps niche albums; thin albums trained in the pool
  come out near the reference; the loss is places). Each rested on an analogy to the count of negatives. The pool is
  a different knob: it changes what the model is asked to rank, not only how many negatives it meets.
- **Given places of their own, the parts find 6 to 9% of thin albums** (E5e). Training to rank thin albums is worth
  three points there (9.5 against 6.4) and costs the main list 0.8: the two jobs want different weights. A model
  that is good at telling a band's obscure albums apart from other bands' obscure albums is not the model that
  is good at ordering albums it knows by id.
- **Not known:** what share of the pool is thin (so how many of the 16,384 negatives still fall on albums with an
  id), and whether more negatives with the wide pool would restore the rest.

## E2a3 and E6c, the correction at 16,384 negatives and the layers' rate (two screens, one seed at three cutoffs)

- **The correction's effect is all there by 0.25.** Going from 0.5 to 0.25 lifts recall on 5-to-49-buyer albums by
  0.4 and lowers 50+ by 0.3; going on to none changes almost nothing more. At 4,096 negatives the same steps moved
  things evenly (full, half, none). Why it saturates here: the correction acts on how often an album is expected
  among a step's negatives, and with 16,384 random ones that count is nearly flat across albums already (the batch's
  own, popular, negatives are 6% of a step, against 20% at 4,096). There is little left to correct.
- **The curves do not show it.** `corr25` and `corr0` lie on the reference's validation curve the whole way
  (September cutoff, epoch 5: 9.64, 9.70, 9.71; end: 11.62, 11.60, 11.51) and train alike (hidden album first 24%
  in all three). The whole difference is which albums the 300 are, so it only shows in the buyer rows.
- **The layers' rate, three times up or down, barely matters at two layers.** Lower: the layers' gradients stay
  larger to the end (0.94 and 0.83 against 0.68 and 0.54), a sign they are still moving when the schedule runs out.
  Higher: their weights grow by a quarter and gradients fall; validation is slower in the first epochs and level by
  the end. No instability at either. Tables at 0.01 and layers at 0.001 was a reasonable first guess.
- **At three seeds the correction's trade is smaller and one-sided.** Seed 0 said +0.40 on the niche row for -0.33
  on 50+; three seeds say +0.29 for -0.08, the total level (+0.02). One seed gets the direction of a buyer row
  right and its size wrong by a third: a row's seed sd is about 0.1, larger than the total's.

## E6d, the finals (two and four layers at 40 epochs, three seeds; four layers' last run stopped)

- **The second half of training goes to the albums with few buyers.** From 20 to 40 epochs the popular row does not
  move (21.20 to 21.23) and the 5-to-49 row gains a full point (7.60 to 8.65). An album with ten buyers is a
  positive ten times an epoch; it needs the epochs. The learning rate's cosine also spends longer at small steps.
- **Fit and transfer part ways after epoch 20, without harm.** The hidden training album is first 33 to 37% of the
  time at 40 epochs against 23 to 26% at 20 (loss 4.9 against 5.85), for +0.22 on validation. Most of the extra
  fit is memory, some is the tail. The best checkpoint is 0.15 to 0.19 above the last step: the end of the
  schedule is slightly past the peak, so 60 epochs is not the obvious next step.
- **Depth past two moves recall, it does not add it.** Four layers fit training less than two (loss 5.2 against
  4.9) and score the same at the best checkpoint; they find more new-band targets (+0.22) and fewer own-band ones
  (-0.26) and singles (-0.31). More mixing between purchases leans the fan vector away from the literal "this
  band again". If the ranker wants a source that leans to new bands, four layers is that source; as one list it
  is a tie.
- **A card is not the board.** The card's `last` is the last step; the board scores the best checkpoint. A peek at
  cards read four layers +0.13 ahead; the board said +0.06 [-0.17, +0.29]. Read `best` on a card, or run the
  board on what is finished.
- **The best checkpoint is picked on the fans it is scored on.** Every row of the round carries that optimism: 0.10
  at 20 epochs (80 checks to choose from), 0.19 at 40 (160). It cancels between arms of one length and inflates a
  longer run against a shorter one. The night can only serve the last step; score there from now on.

## E4, how much history (the newest 100; truncation in training; one seed at three cutoffs)

- **Old purchases are neither needed nor harmful.** Cut to the newest 100, the list is the same (-0.01) and a run
  takes 27 minutes, not 39: attention's cost goes with length. The age on each purchase had already made the old
  ones quiet. Singles lose half a point (one seed), the only row that moves.
- **Training on short histories does not help short histories.** With half the examples cut to a random length,
  fans with under 20 purchases score the same. A short history is hard because it says little, not because the
  model never saw one.
- **The final's weights make the same thin list** (6.4% at 300): more epochs help albums through their own ids, and
  a thin album has none.

## R0 to R2, the ranker (today's row; the candidate model into it; training size)

- **A ranker cannot rank what it is not shown.** Today's ranker keeps 91% of what its candidates hold by 300.
  Given the model's 300 as candidates it gains 3.4 points at 300; given only the model's score on the candidates
  it already had, 0.1. The source is the gain, the feature is how the ranker reads the source.
- **The two models are different kinds of thing.** The ranker alone is an own-band model (31.7 against 7.8 on new
  bands); the candidate model alone finds more new-band targets than the ranker's whole candidate set held.
  Together both rows rise: the model also lists albums of the fan's bands that the walk misses.
- **More rows do not help a small model.** Four times the training fans: +0.14 at 100. 15,700 purchases fit 21
  features. Whether that holds with new candidates and features is one fit away.
- **A new source crowds the quietest rows.** With the model's 300 in, albums with one to four buyers lose 0.7 at
  300; a list of their own gives it back. Any later source should be read on that row.
- **The label is a dial, the first 100 a budget.** Counting one kind of purchase twice moves places to it and takes
  them from somewhere: little-bought albums take from popular ones, new bands take three places from the fan's own
  bands for each one gained. The total does not move until the dose is large.
- **The trees use a feature and gain nothing from it.** The fan's taste took a fifth of the gain and moved no
  row: it replaced what age, popularity and history length already told. Gain share is not usefulness; only an
  ablation says what a feature is worth (the walk's score 0.9, popularity 0.5, the model's score 0.4, EASE 0.15).
- **Too much capacity shows on a tuning split and washes out on the benchmark.** The grid falls with every step
  toward more leaves or trees; the smallest, slowest corner is best by 1.8% and worth +0.09. Four times the data,
  with the settings left alone, is worth +0.32.
- **There is no best checkpoint, only a lucky one.** Chosen on half the fans, it is 0.16 worse than the last step
  on the other half. The average of the second half's weights is 0.15 better than the last step every time.

## The ceiling (which of next month's purchases any list could hold; no training)

- **Recall here has three ceilings, not one.** Of a fan's next 30 days of purchases, by weight: 71% are albums
  with five or more buyers at the cutoff (the model scores these), 7% are thin albums (in the catalogue, never
  scored), 23% had no buyer among the fans we read. The model's 11.2 is 15.8% of the first group and nothing of
  the rest.
- **The unseen ones are the releases of the window itself.** Where we know the release date, 98% came out after
  the cutoff. A fan's month of buying is one fifth albums that did not exist when the list was built, and half
  of those are from bands they already hold. No model fixes that; a list rebuilt daily and a way to hear of
  releases does.
- **Inside the albums it can score, the model is far from done.** 19.6% of the 50+ albums and 9.0% of the
  5-to-49 ones in 300 guesses. Today's candidates and the model together reach 28%; they overlap less than their
  sizes suggest, which is why the model adds.
- **Popular albums are where recall lives.** 46% of the weight is on albums with 50+ buyers and both lists do
  twice as well there. This is why more random negatives (which lean the list popular) raised recall, and why the
  correction (which leans it to the tail) trades recall for adds.
- **Pre-orders exist:** 7% of dated 50+ albums and 40% of dated 5-to-49 ones were released after the cutoff and
  already had buyers. An album can be known before it is out.
