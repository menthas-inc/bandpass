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
