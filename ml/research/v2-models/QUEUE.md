# Round 2 queue

What is next, in order, and what waits on the person. Re-ordered at the end of every session; the person can re-order
it at any time. Each line: what, why now, rough cost. Done lines move to `LOG.md` and leave here.

## Waiting on the person

| # | Decision | Recommendation | Blocks |
| --- | --- | --- | --- |
| D3 | Radio v0 early (after the benchmark), or strictly fourth. | Early: it needs no new model and it is the source of listening data. | Phase 4 |
| D4a | Approve the planner change for the depth sample (to be proposed: about 3% of calls, uniform fans by hash). | | The depth sample |
| D7 | Read every locked-bucket fan once more after the test window closes (about 40,000 calls, one time), so the test is not heavy buyers only. A crawl change. | Yes, about 30 days after the window opens. | The test window |
| D8 | A read-only count of the listen log on the Railway server. | Yes. | Phase 3, listening |

## Decided (2026-11-27)

- **Spent so far** (read from `modal billing summary`, 2026-11-28 00:55): $20.27 metered this month, about $18.70 of
  it round 2's: the harness $3.20, E0 $3.90, E1 $2.47, E1b $7.56, E1c $4.01, E2a $5.25, E2a2 $6.72, E2c and the start of E6 about $18: $52.03 metered by 2026-11-30, $18.91 of it billed past the plan's $30 credit. The rest of E6 $13.94: $65.97 metered after it (2026-11-30), $32.85 billed. E6b $4.44: $70.41 metered, $37.29 billed. E2b $4.73: $75.14 metered for November, $42.02 billed. December starts at zero (its scoring ran on 2026-12-01 UTC). The plan's monthly credit is $30.
- **D1** $100 a month on Modal was the choice, GPU allowed; every entry states its cost. The Starter plan allowed
  $42.50 at most, and the limit is set there (2026-11-27, read back from Modal's page: "$1.21 / $42.50"). The page
  also says: "Next payment at $10 in charges, your limit auto-raises after." $30 of it is the plan's monthly credit.
  The person, 2026-11-27 evening: spend up to $100 if Modal allows it. The limit itself is still $42.50; raising it
  needs their Chrome, so it waits for them.
  The person raised the limit to $100 on 2026-11-30.
- **D2** The research key: Modal secret `bandpass-releases-read`, made by the person and proven 2026-11-27
  (`train/app.py::check`: reads the releases, a write and the archive's bucket both refused).
- **D4** A depth sample in the crawl, a few percent of calls, uniform fans; the exact change is approved before it runs.
- **D11** Recall@300 alone comes first when choosing between arms; adds@300 is reported beside it and breaks ties
  (the person, 2026-11-28). By that rule the correction's default is 0.5: it ties the full correction on recall
  (10.33 against 10.31) and adds more (+1.89 against +1.64); none adds most (+2.07) at -0.14 recall. Reference
  from E2b on: `e2a/half`. E2c was launched before this, at no correction, against `e2a/none`: read it as relative.
- **D12** After E2c, in this order (the person, 2026-11-28): E2b (number and share of negatives, on the winning kind);
  the ceiling (which targets the model can reach at all); the ranker check (a first E9); a few capacity and topology
  runs (layers with activations, width, how the towers meet), not a search; then identity for thin and new albums.
- **D10** Arms are compared at 20 epochs, the schedule run to its end, no early stop; the arm that wins, and E9, are
  run again at 40 (the person, 2026-11-28, after first choosing always 40). The 20-epoch floor is E1c's `epochs20`:
  adds@300 +1.64, recall@300 10.31, seed sd 0.09.
- **D9** A standalone single is an album of one track (its id is minus the track's): in the benchmark's targets, the
  baselines and the candidate model. The night's own loader changes only after 022's shadow nights.
- **D5** The plan is signed off: `PLAN.md` phases 2 and 3, experiments E0 to E9.
- **D6** TensorBoard on Modal: logs on the Volume, opened through a Modal web endpoint. No outside service.

## Next

1. **Confirm 16,384 random negatives** (E2b: +0.34 [+0.07, +0.58] on one seed, W15): two more seeds at three
   cutoffs (six runs, about $3.50), and one 65,536 screen beside it, since the gain had not flattened. If it holds
   it is the default and the reference. Waits for the person's word after their review of the direction
   (2026-11-30). **Reference until then: `e6/attn`** (two layers, 4,096 random negatives, correction 0.5, 20 epochs).
2. **The final's candidates, when the inputs and labels are settled:** four layers against two, at three seeds and
   40 epochs, with the layers' learning rate (a tenth of the tables' so far, never tuned) as the one other knob.
3. **The ceiling** (no GPU): of the next 30 days' purchases, how many are albums with an id at the cutoff, how many
   thin (1 to 4 buyers), how many first sold after the cutoff; and of each, how many today's sources already hold.
4. **The ranker check**: the current model as a fourth source and as features in a copy of the night's training
   (a model per ranker cutoff; nothing of the shadow nights touched).
6. **Identity for albums with no id** (E5, after the ceiling). The person's choice (2026-11-28): band and label, and a
   fallback id from the band's scene path, together (band and label alone if the scene path is hard); trained with the
   album's own id sometimes hidden so those parts learn to stand in (DropoutNet). E6 did not keep the `gate` item
   tower (-0.29), so this builds on the plain sum.
7. **The bars still missing from the leaderboard:** the nightly ranker's own row, EASE on more than 20,000 albums,
   a tuned iALS; the baselines' learning curves at nested sizes.
8. Phase 1's jobs diagram; the listen log (D8); the depth sample for the planner (D4a).
9. **Not built in the harness yet:** 300 / K lists per fan vector (E7), the cost of a run in dollars on its card.

## Parked (ideas, not yet ordered)

- The correction's strength again at 16,384 random negatives: 0.5 was chosen at 4,096, and more random negatives
  lean the list popular (E2b), so the best point may have moved.
- The count of random negatives apart from their share: needs a different batch size.
- Width with a regulariser (weight decay on the tables, or dropout on the purchases): E6's `wide` memorised with
  none (N14); the published gains from width come with one. One arm on the transformer, at 128.
- Several fan vectors (E7) on the transformer: needs the 300 / K lists in the harness first.
- Audio embeddings for the cold tail (H4): needs a decision on fetching audio at all.
- Own-band signal as taste or exposure (H7): probably only testable online.
- Read the logs spec 014 already writes (H8): builds and impressions.
- Labels and Fans as server lists: the browser's versions leave the web; server versions are not planned yet.
- A tuned iALS as a second candidate model: dropped with the wide search (2026-11-27); EASE is already a source.
