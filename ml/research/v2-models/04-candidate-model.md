# The candidate model, first iteration: closing review (2026-12-01)

The person closed the first iteration on 2026-12-01 ("we're done with the first iteration of this model"). This is
what was built, what each choice rests on, what did not work, what the three reviews asked and got, and what is
still not known. Every number is from a summary file in this folder, on release v14, forward in time, 5,396
validation fans (the select half) at three cutoffs (2026-08-15, 09-15, 10-15), recall in points; a bracket is a
95% interval over fans, paired. Entries are in `LOG.md`, the reasons in `../FINDINGS.md`, how it learns in `NOTES.md`.

## The short answer

**The final is `e6d/l2`.** A fan is up to 256 purchases, each the sum of four learned vectors (the album's own id
when it has five buyers, its band, label and genre) plus the purchase's age, passed through a two-layer
transformer and averaged; an album is the same sum; the score is a cosine. It is trained to pick an album of a
hidden cart from the fan's other carts, against the batch's own albums and 16,384 random ones, with a quarter of
the popularity correction, for 40 epochs (the person, 2026-12-01: "40 epochs for now"). 70 M parameters, nearly
all tables; 74 minutes on a T4.

| | Recall@300 | Adds@300 | New band | 5 to 49 buyers | 50+ buyers |
| --- | --- | --- | --- | --- | --- |
| The walk, today's best single list | 7.94 | | 5.77 | | |
| EASE | 5.05 | | 3.91 | | |
| **The final** (three seeds, sd 0.12) | **11.82** | **+3.10** | 9.97 | 8.65 | 21.23 |

Adds@300 is what its top 300 add to today's candidates over the better cheap control (300 more of the walk).
Today's candidates (walk 300, EASE 300, new releases) hold 15.30% of what a fan buys in the next 30 days; with
300 more of the walk, 17.85; **with the model's 300, 20.95.** On new-band targets it adds +3.6.

It is a candidate source and has only been measured as one. Nothing here says what the ranker's final list gains.

**One caveat on every level in this document, found while writing it.** A run's list is drawn from its best
checkpoint, and "best" is chosen on the same validation fans the list is then scored on. Read from the runs' cards
(each run's own validation, not the paired board): the final is 11.82 at its best checkpoint and **11.63 at its last
step**; the 20-epoch reference 11.60 and 11.50. Comparisons between arms of equal length carry the same optimism on
both sides. The comparison of 40 epochs with 20 does not: a 40-epoch run has twice as many checks to pick from, and
at the last step its lead is about +0.13, not +0.22. The night has no validation fans at the present day, so it can
only serve the last step. The niche row's full point is several times larger than this effect.

**Added 2026-12-02, from the ranker's second step** (`LOG.md`, `r1-cg-into-ranker`): the final trained again as of ten
cutoffs and listed from its last step scores recall@300 11.48, adds@300 +2.96, albums with 5 to 49 buyers 8.78,
with 50+ 20.36 over the ten together (`r1-cg-into-ranker/summary-r1cg.json`); 11.54 on the three benchmark cutoffs.
So the niche row's gain at 40 epochs is there at the last step too. A checkpoint chosen on validation is worth
nothing on other fans (-0.16), the second half's averaged weights are worth +0.15 (W20), and as a source the
model lifts the ranker's recall@100 by 1.62 and its recall@300 by 3.53 (W19): the round's own question, answered.

## What each choice rests on

In the order they were made. Each row is one change against the row above it, at 20 epochs unless said.

| Choice | Experiment | Result | Recall@300 after |
| --- | --- | --- | --- |
| A bag of embeddings, trained to the end of its schedule, not stopped early | E0, E1b (W10, W12) | Stopped early 9.24; to the end 10.36, adds +1.79 over the walk's next 300 | 10.36 (40 epochs) |
| Hide a random cart; every other cart is context, later ones too | E1, E1b (W11) | Context from earlier carts only: +0.16 [-0.04, +0.35], a tie; the newest cart only: -1.33 (N12) | |
| Arms compared at 20 epochs, the winner rerun at 40 | E1c (D10) | Twenty against forty: a tie on recall, -0.15 adds | 10.31 |
| Half the popularity correction | E2a, E2a2 (W13, D11) | None adds most (+0.42) at -0.14 recall; half ties the full one on recall and adds more | 10.33 |
| Random negatives, not ones chosen for the fan | E2c (N13) | Two steps out -0.21 to -0.93; the fan's bands' other albums -0.67 to -1.88 | |
| A two-layer transformer over the purchases | E6, E6b (W14) | +0.90 [+0.67, +1.15]; it is the attention: the same layer with no purchase seeing another is back at the mean | 11.23 |
| 16,384 random negatives a step | E2b, E2b2 (W15) | +0.35 [+0.20, +0.49] over 4,096 at three seeds; 65,536 adds nothing | 11.58 |
| A quarter of the correction | E2a3 (W16) | +0.02 [-0.05, +0.09] on recall; albums with 5 to 49 buyers 7.31 to 7.60 at every seed | 11.60 |
| 40 epochs | E6d (W17) | +0.22 [+0.04, +0.41] at the best checkpoint, about +0.13 at the last step; albums with 5 to 49 buyers 7.60 to 8.65; popular ones flat | **11.82** |

The popularity stance (D15, the person): recall@300 picks; an arm cannot become the reference if recall on albums
with 5 to 49 buyers falls more than 0.5 below the reference's. The last two rows are that rule doing its work.

## What did not work

| Tried | Result | Why, as far as we know |
| --- | --- | --- |
| Four layers (three seeds against two whole seeds) | +0.06 [-0.17, +0.29], 45% more minutes | Moves recall from own-band targets and singles to new bands; adds none. Eight layers was stopped unscored. |
| 256 dimensions; separate held and scored tables; learned weights over an album's parts; a layer on the fan vector (N14) | -0.23; -0.07; -0.29; +0.06 | Width with no penalty memorises. **Width with a regulariser is untested.** |
| Hiding an album's id at random (N15) | +0.05 and -0.06; the niche row falls 0.8 to 1.4 | The model is not overfitting in the way this fixes. |
| Thin albums (1 to 4 buyers) trained in the pool (N16) | -0.83, and 3% of them found | The model ranks every other album worse. They stay out of training. |
| The newest 100 purchases; truncation in training (N17) | -0.01; +0.02 | Age on each purchase already quiets the old ones. 100 purchases is a free 30% of training time. |
| The layers' own learning rate, three times up and down (E6c) | Ties | |

## What sits beside it

- **Thin albums get a list of their own** (D16), from the same weights: 300 places find 6.4% of thin targets,
  +0.33 on today's sources. They are 6.7% of recall's weight and no list finds them today.
- **New releases are the feed's job** (D14). 22.6% of a month's purchases are albums no fan we read had bought at
  the cutoff (the ceiling); the model is judged on the rest.

## What the reviews asked, and what happened

`02-design-review.md` (2026-11-27), `03-topology-review.md` (2026-11-28) and the direction review (`LOG.md`,
2026-12-01). Only the points an experiment answered or that are still open; the rest changed the plan when written.

| Point | Outcome |
| --- | --- |
| R1, I1, I2: nothing after the cutoff, a model trained per cutoff | Held throughout: every run trains as of its cutoff. The ranker needs one per ranker cutoff (R1 of its plan). |
| R2: repeats are easy; report own-band and new-band apart | Done on every row. The model's gain is on new-band targets (+3.6 adds). |
| R3, I4: tuned simple bars first (EASE on more albums, a tuned iALS) | **Not done.** Parked 2026-11-27 and again 2026-12-01. EASE is on the board at 20,000 albums only. |
| R4, R8: masked models need long training; id models peak in an epoch | The first held (W12, W17). The second showed only where a fan gave one fixed example (N12: memorised in two epochs); the final still gains at 40. |
| R5: predict a window, not the next action | A whole hidden cart is the target. The newest cart alone lost (N12). |
| R6, I12: several fan vectors collapse without care | **Not run** (E7 is not built). |
| R7, T1: width | Lost with no regulariser (N14); untested with one. The spectrum is logged every run. |
| R9: temperature, in-batch plus random negatives, the correction | All three tuned; the correction twice (W13, W16). |
| R10, I3: semantic ids, the scene path for the tail | **Not run.** Thin albums were tried by band, label and genre only; a scene fallback would be judged on the thin list (6.4% to beat). |
| R11, I9: seed noise; half the validation fans held back | Seed sd 0.06 to 0.15 measured; winners at three seeds. **The held-back half is unopened.** |
| R12: size last, on a learning curve at nested data sizes | Depth was tested last and ties. **The nested-size curve was never drawn.** |
| I5: adds must be budget-matched | The control is the better of the walk's and EASE's next 300, on every row. |
| I7: which cart is hidden, apart from time | E1's 2 x 2 (W11). |
| I8: training and serving see different histories | Truncation in training: a tie (N17). Recall by history length is on every row. |
| I10: the evaluation fans are selected by the crawl | **Open**: D7 (read every locked fan once after the test window) waits on the person. |
| I11: strata by age, buyers and history | On every row; the niche row became a rule (D15). |
| T2, T4, T8: untied tables, a hidden layer, weighted parts | Tie, tie, lost (N14). |
| T3: attention over the history | The round's largest gain (W14). |
| T9: DropoutNet | N15. |
| T10: a lower rate for layers | Used (a tenth of the tables'); three times either way ties. |
| Direction review: no ceiling | Measured: thin albums 6.7% of recall's weight, unseen albums 22.6%. |
| Direction review: knobs tuned one at a time on different bases | The final combination was run whole at three seeds (E6d). |
| Direction review: depth is the weakest lever | Confirmed: a tie at three seeds. |
| Direction review: no ranker check after ten experiments | The person's call (D13): the ranker is reworked next, so it is checked there (R1). |

## What is not known

- **The final's level at the step the night would serve.** Scored at the last step, not the best checkpoint: about
  11.6 from the cards; the board has not been run that way, nor has the niche row. It cannot be rescored: no run
  kept its last step (the file named `last.ckpt` is the best checkpoint again; `LOG.md`, `e6f-last-step`). The
  harness keeps it from 2026-12-01, and the ranker's R1 trains the final again at the benchmark's cutoffs, which
  gives this number.
- **Whether the ranker's list improves.** The round's own bar (E9) is not met or failed; it is the ranker's R1.
- **Whether it holds on fans it was not chosen on.** Every choice was made on the same half of the validation
  fans. The other half and the test window are each used once, after the ranker.
- **How it compares with a tuned linear model at full size.** The two cheap bars were never built.
- **Which targets should count** (E3) and **several fan vectors** (E7): planned, not built.
- **Why thin albums in training hurt.** A guess (negatives drawn evenly from a pool that is mostly thin), not measured.
- **Like this from the model** (D17): planned for after the ranker.
- Several screens are one seed against three (N13 to N17's arms): a tie there is a tie within about 0.3.

## Cost

23 entries from E0 to the finals, 2026-11-27 to 2026-12-01. Modal's own figures: November $75.14 metered ($42.02
billed past the plan's credit), about $1.60 of it before the round; December $57.48 metered ($26.13 billed) by the
close, which includes the first cents of the ranker's harness. About $131 metered for the iteration.

## To reproduce the final

```
uvx modal run --detach ml/research/v2-models/train/app.py::experiment --spec ml/research/v2-models/e6d-final/spec-l2.json
uvx modal run ml/research/v2-models/train/app.py::experiment_board --spec ml/research/v2-models/e6d-final/spec-l2.json
```

At ff3a1b2. The weights of every run are on the research Volume under `runs/e6d/l2-T<cutoff>-s<seed>/ckpt/`: the best
checkpoint by validation, twice (`last.ckpt` is a copy of it, not the last step).
