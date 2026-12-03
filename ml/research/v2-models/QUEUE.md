# Round 2 queue

What is next, in order, and what waits on the person. Re-ordered at the end of every session; the person can re-order
it at any time. Each line: what, why now, rough cost. Done lines move to `LOG.md` and leave here.

## Waiting on the person

| # | Decision | Recommendation | Blocks |
| --- | --- | --- | --- |
| D3 | Radio v0 early (after the benchmark), or strictly fourth. | Early: it needs no new model and it is the source of listening data. | Phase 4 |
| D7 | Read every locked-bucket fan once more after the test window closes (about 40,000 calls, one time), so the test is not heavy buyers only. A crawl change. | Yes, about 30 days after the window opens. | The test window |

## Decided (2026-11-27)

- **D28** The ship gate is read and met (2026-12-03, LOG r7-confirm; W26): the final ranker over today's on the
  held-back half, recall@100 +2.52 [+2.22, +2.82], the niche row +4.24. The person, the same day, before the
  result: "Switch if it passes", after an independent read that finds nothing blocking. The half is spent. What
  goes into the night is 025's to build (its slice 3): the round's models are ready, the production code is not.
- **D27** The settings pass and the week-old check are set aside (the person, 2026-12-03: "let's skip both the
  week-old check and HP tuning for now"), after R5b was stopped unfinished and December's Modal total passed the
  $150 limit ($155.32). The night's settings stay: the search's best was +0.7% on the tuning fans, never scored on
  the benchmark (LOG, r5b). S3's model is trained (`r1cg7`) and its harness is in; the comparison has not run, so
  what a week-old model costs the ranker is unmeasured, and 025 says so where it plans weekly training. Neither is
  run again without the person's word. Still owed before the new night ships: the held-back half, read once (R7,
  its bar is committed), which also needs their word on the budget.
- **D26** Like this ships with engines to compare by feel, not by the label alone (the person, 2026-12-02: "just the
  model, even considering the worst results, to see how it 'feels' in prod. because there might be a divergence
  between what we want this feature to be vs. what the label says", and "the existing walk sorted by the model, or
  just today's walk. so I can compare the best label accuracy vs. feel"). S1's verdict (the walk stays the engine
  by the label) is what the label says; the model alone still ships beside it. The plan has what it asks of 027.
- **D25** The serving plan's four choices (the person, 2026-12-02; `docs/tech/recs-serving-plan.md`): training on
  fixed monthly cutoffs with the new ranker gated against the served one ("Fixed monthly, new gate"); the new
  night ships on the held-back half of the validation fans and an independent read, the test window later
  ("Held-back half only"); the taste sort sends album ids to the server ("Ids to the server"); For you says when
  a newer list is ready instead of fetching by itself ("Say a newer one is ready").
- **D24** How the new models are served (the person, 2026-12-02). Three surfaces: the recs feed (For you), Like this,
  and sort by "your taste". The feed stays 200 a fan a night ("let's keep the size as 200 for now to avoid
  changes"). Like this works on tracks and albums and "generates a feed in real time from the item"; its history
  is links only, the last 20 requests made from that client, each "just the title of the track and time", and
  "we call the API again each time": nothing of a result is stored ("I want the list to regenerate each time
  anyway (on mobile to)"). Sort by taste is the candidate model's score on any list ("sounds good"), replacing
  Fans like you. The store build is the person's to update later ("for now don't worry about it"). Both offline
  checks (S1, S2) run before either surface is built on the model.
- **D23** The ranker's last steps before the night (the person, 2026-12-02): "modal limit is raised. I think do HP
  tuning on 12,000 and let's ship the best of that. also if you haven't, I think more tuning in terms of input
  length and ratio between sources can be beneficial." So: the sources' counts and the input's length (R6), then
  the settings tuned at 12,000 training fans on the shape R6 chooses (R5b), then the ship plan is put to the
  person: what changes in the night, what it costs a night and a week, and the routine's gate (the held-back half
  of the validation fans, the test window, an independent reader of the entry and the code).
- **D22** The ranker leans to little-bought albums and not to new bands (the person, 2026-12-02: "Niche only"): a
  purchase of an album with under 50 buyers counts twice in the ranker's label (R3: +0.59 on that row at 100,
  -0.44 on albums with 50+ buyers, the total unchanged). Counting new-band purchases twice was not taken: +0.41
  for them, -1.35 for the fan's own bands.
- **D21** The ranker's order and the budget (the person, 2026-12-02): "do 1, 3, 4, 2 in that order. the settings pass
  and HP tuning. no need for a personal layer for now. I'll up the budget to $150". So: the averaged weights as
  the source (R1b), labels (R3), features (R4), 12,000 training fans on the new candidates (R2b), then settings
  and tuning (R5). The personal layer (R6) is not planned. December's limit: $150, raised by the person at Modal;
  until it is, runs stop at $100.
- **D20** The ranker has the candidate model's niche guard (the person, 2026-12-01: "Yes, same guard"): an arm does
  not become the ranker's reference if recall@300 on albums with 5 to 49 buyers falls more than 0.5 below the
  reference's (today's ranker: 12.80). The night's `cases` gets an optional argument for extra candidates, off by
  default (the person, the same day: "Optional argument in recs.py"); nothing is redeployed.
- **D19** The candidate model's first iteration is closed, at 40 epochs (the person, 2026-12-01: "40 epochs for
  now", "we're done with the first iteration of this model"). The closing review is `04-candidate-model.md`.
- **D18** The ranker keeps its shape, and the person's own behaviour enters as inputs and rules, not as something the
  ranker learns (the person, 2026-12-01, asking "do you think this is still a good model architecture?" and "is
  there a way to inject my actual behavior in the ranker and make it personalized per user essentially?", then
  "agree with your takes. note these"). Candidates, then LightGBM LambdaRank: at 11 million rows of hand-made
  features a neural ranker has nothing to pay with, and the candidate model is the learned part, as features. One
  listener's 1,500 plays (106 to the end) teach a shared ranker nothing: a feature blank for every other fan gets
  no weight. The order is under "The ranker".
- **D17** Like this from the candidate model, after the ranker and the candidate model are both final (the person,
  2026-12-01: "I think we should try both suggestions and see which performs better. for that we also need a thumbs
  up/down feedback botton in the app/web players", then "Not now, just write the plan down, we'll do it after the
  ranking and CG are both finalized"). The plan is under "After the ranker and the candidate model are final".
- **D16** Thin albums get a list of their own, as a separate source in the ranker work, from the main model's
  weights (the person, 2026-12-01: "Yes, reference weights"; E5e: 6.4% of thin targets, +0.34 on today's sources).
  No second model for it. The scene fallback, if it is tried, is judged on that list. The final's weights are
  scored on the thin-only list when the finals end.
- **D8** The listen log is counted (2026-12-01, run by the session at the person's word): 1,500 plays of one listener,
  50.4 hours, 7% played to the end, 60% with no origin; the nightly list has 49. Too little to calibrate anything.
- **D4a** The depth sample is approved and built (the person, 2026-12-01: a fixed count once the frontier runs out,
  "cap at 3000 items", uniform over buckets): 3% of read fans by hash, 1,000 picks a day, 30 pages a fan at most
  (`d4a-depth-sample.md`, `docs/tech/decisions.md`). Its first week measures the calls a fan needs.
- **D15** The stance on popularity (the person, 2026-12-01): "slight popularity bias is good and okay. but we
  shouldn't hurt the ratio too much. finding niche and interesting music is good. and the 5...49 includes a bunch of
  promising new albums just getting traction." As a rule, from now on: recall@300 still picks the winner; **the
  niche row is recall@300 on albums with 5 to 49 buyers, and an arm cannot become the reference if its niche row is
  more than 0.5 below the reference's**; between arms that tie on the total, the higher niche row wins. The person
  chose the guard and asked for a tolerance above the 0.3 first offered; 0.5 is my number (16,384 negatives cost
  0.43 and was kept), theirs to change. 16,384 stays the reference, with a screen of the correction on it (`e2a3`).
- **D14** New releases and cold starts are not this model's job (the person, 2026-12-01): "those will mostly surface
  in the feed by the bands and fans I follow and that'll be considered the main mechanic for accessing new releases
  and cold starts". So no count of how fast a release reaches the crawl and no rebuilt list in the benchmark for this
  round; the 22.6% of recall's weight that is unseen at the cutoff is the feed's, and the model is judged on the rest.
  Identity for albums with no id stays in the order ("let's keep it"): it is for the thin albums, which the feed does not surface.
- **D13** The order after the direction review (the person, 2026-12-01): the list under Next. No ranker check now:
  "I want to iterate on the ranker heavily next so the results might not hold."
- **Spent so far** (read from `modal billing summary`, 2026-11-28 00:55): $20.27 metered this month, about $18.70 of
  it round 2's: the harness $3.20, E0 $3.90, E1 $2.47, E1b $7.56, E1c $4.01, E2a $5.25, E2a2 $6.72, E2c and the start of E6 about $18: $52.03 metered by 2026-11-30, $18.91 of it billed past the plan's $30 credit. The rest of E6 $13.94: $65.97 metered after it (2026-11-30), $32.85 billed. E6b $4.44: $70.41 metered, $37.29 billed. E2b $4.73: $75.14 metered for November, $42.02 billed. December starts at zero (its scoring ran on 2026-12-01 UTC). The ceiling, the confirmation of 16,384 and the 65,536 screen: $8.26 metered in December by 2026-12-01, $0 billed. Id hiding, the correction at 16,384, the layers' rate and the thin-pool rescoring: $20.11 metered in December after them (2026-12-01), $0 billed. Thin albums trained in the pool, the correction's two extra seeds and the rescoring from ids: $27.35 metered after them (an earlier reading the same day said $27.55), $0 billed. With twelve of the finals' eighteen runs done: $48.62 metered, $17.27 billed (2026-12-01, 20:50). After the finals (17 runs) and 50 minutes of eight layers: $57.10 metered, $25.75 billed (2026-12-01, 22:00), the history screen still running. After the history screen, the thin list of the final, and the ranker's R0 (about $1.60): $59.05 metered, $27.70 billed (2026-12-01, 22:45). After R2 and R1's ten candidate models and their cutoff files: $73.96 metered, $42.61 billed (2026-12-02, 01:00). After R1's lists, tables and fits: $80.49 metered, $47.40 billed (2026-12-02, 12:10). After R1b and R3: $84.73 metered, $51.64 billed (2026-12-02, 13:00). After R4, R2b and most of R5: $98.53 metered, $65.44 billed (2026-12-02, 14:36). After R5: $98.58 metered, $65.49 billed (2026-12-02, 14:42): at the $100 limit unless it has been raised (D21). After R6: $102.63 metered, $69.54 billed (2026-12-02, 15:31); the limit is $150 (D23). The plan's monthly credit is $30.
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

The person's order, 2026-12-01 (D13).

**Budget: $80.49 of December's limit is metered (2026-12-02, 12:10), $47.40 billed; the limit goes to $150 (D21).**

**The final: `e6d/l2`** (the person, 2026-12-01: "Two layers"): two layers, 16,384 random negatives, correction 0.25,
40 epochs; three seeds: recall@300 11.82 (sd 0.12), adds@300 +3.10, the niche row 8.65, 50+ buyers 21.23, 74 minutes
a run (W17). Four layers tie it (+0.06 [-0.17, +0.29]) at 45% more minutes; eight was stopped unscored. 40 epochs
(D19). Closed: `04-candidate-model.md`. Its levels are at each run's best checkpoint, picked on the scored fans; at
the last step, which is what the night can serve, the final is 11.54 on the benchmark's cutoffs and, over R1's ten
cutoffs, 11.48 with the niche row at 8.78 (2026-12-02).

**Reference for screens (20 epochs, D10): `e2a3/corr25`** (two layers, 16,384 random negatives, correction 0.25, 20 epochs; three seeds: recall@300
11.60, adds@300 +2.84, seed sd 0.10 and 0.09; the niche row, 5 to 49 buyers, 7.60; 50+ buyers 21.20). Confirmed
2026-12-01 against `e2b/u16384` (correction 0.5: 11.58, niche row 7.31), which it replaces (W16). Every new spec
sets `"correction": 0.25`.

0. Done 2026-12-01 (E2a3, E6c): the correction is 0.25 (W16); the layers' rate ties three times up and down, 0.001 stays.
1. Done 2026-12-01 (E5a): hiding ids ties on the total and fails the niche guard at both doses (N15). Not a default.
2. **Identity for albums with no id** (E5), begun 2026-12-01 with a measurement that trains nothing (`e5b-thin-pool/`:
   finished runs' weights scored with thin albums in the pool; the harness has `pool` and `weights_of` for it):
   untrained, thin albums flood the list (-1.1 to -4.1) and about 4% of them are found. Trained in the pool
   from the first step (`e5c-train-all/`) they cost 0.7 to 0.8 and 3% are found: both arms lose and fail the niche
   guard. Listed from albums with an id only (`e5d-apart/`) those weights are still 0.7 to 0.85 down: the loss is
   the model, so **thin albums stay out of training** (N16). A list of thin albums alone (`e5e-thin-list/`) finds
   6.4% of them with the reference's weights, 9.5% with weights trained with them: +0.3 to +0.4 on top of today's
   sources. Decided (D16): a thin list from the main model's weights is a source in the ranker work; the scene fallback is judged on that list. As first
   written: band and label, and a fallback id from the band's scene path, together
   (band and label alone if the scene path is hard); builds on the plain sum (`gate` lost, -0.29) and on 1. Thin
   albums have to be scored at validation for this to show: today a list is drawn from albums with an id only.
   The ceiling sizes it: thin albums are 6.7% of recall's weight (5.5% by bands the fan does not hold, found by no
   list), so about +0.5 of recall@300 if they are found at the 5-to-49 rate. Judged on the thin kinds.
3. Done 2026-12-01 (E6d): the final is two layers at 40 epochs (above). Eight layers (`e6e-depth8/`) was stopped
   unscored at the person's word.
   Done 2026-12-01 (E4): the newest 100 purchases and truncation in training both tie (N17); the final keeps 256.
   The final's thin list is the reference's (6.4%, +0.33 on today's sources). Still never run from the plan:
   which targets count (E3, not built), several fan vectors (E7, not built).
4. Phase 1's jobs diagram is written (`01-production.md`, "Jobs", 2026-12-01: 17 scheduled things, clocks read from the
   code); one traced example per surface is still to write. The listen log is counted (D8); the
   depth sample runs (D4a); read its first week (calls a fan, how many are whole) before using it.
5. **Not built in the harness yet:** 300 / K lists per fan vector (E7), the cost of a run in dollars on its card.

## The ranker (next, after the candidate model's final; D18)

Today's ranker (`ml/local/recs.py`): walk 300 + EASE 300 + new releases, LightGBM LambdaRank on 21 hand-made
features, label a purchase in the next 30 days, five cutoffs of 3,000 fans (11 M rows), settings never tuned, gate
recall@100 against BLEND. Last evaluation read (the Mac's, 2026-11-01, cutoff 2026-09-15): 11.38 against BLEND
4.86; top features by gain: the album's age 16%, BLEND 15%, the decayed walk 10%. The order, mine, the person's to
change; every step gets its bar in `LOG.md` before it runs.

- **R0, done 2026-12-01:** today's ranker on the benchmark: recall@100 10.32, @300 13.93 (seed sd 0.04) of the 15.30
  its candidates hold; new-band 7.8, own-band 31.7, albums with 5 to 49 buyers 12.8 (W18). The tables for ten
  cutoffs are on the Volume (`bench/v14/rank/`); a fit is two minutes. As planned:
- **R0. The ranker's benchmark and today's row.** `recs.py`'s own `cases` and `labels` run on Modal at the
  benchmark's three cutoffs for the same validation fans, and at each one's training cutoffs for training fans;
  the tables (candidates with features and labels) are kept on the Volume, so every later experiment is a fit of
  minutes on a CPU. Then today's ranker as a row: recall@100 and @300, the niche row, new-band and own-band rows,
  and its seed noise (three fits). This is the bar everything else is read against, and the leaderboard's missing
  row. No decision needed to start.
- **R1, done 2026-12-02: the ranker's reference is `r1/cg-thin`** (today's candidates, the model's top 300 and thin
  300, its score and rank as features): recall@100 11.93 (+1.62 [+1.37, +1.87] over today's), recall@300 17.47
  (+3.53), new-band 11.96, albums with 5 to 49 buyers 15.98 (the guard's new reference), with 1 to 4 buyers 7.4
  (W19). Tables and lists for ten cutoffs are on the Volume (`bench/v14/rank/`, `-cgthin`). Next, in my order,
  each a few dollars of CPU: (a) the second half's averaged weights as the source (W20: the weights are kept,
  `ckpt/avg.pt`); (b) R2's 12,000 fans on these candidates; then R3. As planned:
- **R1. The candidate model and the thin list into it** (the plan's E9): as a fourth and fifth source and as
  features (score, rank, listed-by flags). Needs the final trained as of every cutoff the ranker trains or is
  scored at (ten models on R0's grid), with lists for training fans too. **Its ten models are trained with `"list_from": "last"`** (the harness keeps
  and lists from the real last step since 2026-12-01; no earlier run kept one, E6f). The three at the benchmark's
  cutoffs give the final's level and niche row at the last step (the person, 2026-12-01: "Fold into the ranker's
  step 2"). Two readings ride on those three runs, both in the harness since 2026-12-01 (the person,
  asked why not serve the best checkpoint: "sure"): each check scored on two halves of the validation fans, so
  the card says what a checkpoint chosen on one half brings the other (`pick.gain`; `pick.on_itself` is the
  optimism every row so far carries); and the weights of the schedule's second half averaged and listed beside the
  last step's (`"avg_tail": 0.5`). The best checkpoint cannot be chosen at the present day: its yardstick is the
  next 30 days. First check: the candidate model's recall on
  training-bucket fans against validation fans at one cutoff, since the ranker learns from the first and is judged
  on the second. 40 epochs for those models (D19). A decision before it: whether the ranker gets a niche
  guard as the candidate model has (D15).
- **R1b, done 2026-12-02:** the averaged weights as the source tie the last step (+0.02 [-0.10, +0.14]); not adopted.
- **R3, done 2026-12-02: the reference is `r3/niche2`** (D22), confirmed at three seeds: recall@100 11.93, recall@300
  17.39, albums with 5 to 49 buyers 16.31 at 300 (the guard's line is 15.81). A 60-day label is a wash (W21).
- **R4, done 2026-12-02:** the fan's taste as features ties (+0.06 [-0.07, +0.21]) and no hand-made group can go (N19).
  The reference keeps its 25 features.
- **R2b, done 2026-12-02: adopted.** 12,000 training fans a cutoff: recall@100 +0.32 [+0.19, +0.45] over `r3/niche2`,
  every row up (W22). Not yet fitted together with R5's settings.
- **R6, done 2026-12-02:** no shape of the input moves the first 100; past 100 a longer input pays (everything at 600:
  +0.83 at 300; the model's list alone at 600: +0.63) (W23). The shape for the final is the person's (the rule reads
  at 100, the night serves 200).
- **R5, done 2026-12-02: a tie, the night's settings stay** (+0.09 [-0.02, +0.19] for 31 leaves at rate 0.02; N20).
- **The ranker after R1 to R5: `r2b/f12000`**: the candidate model's top 300 and thin 300 as sources, its score and
  rank as features, little-bought albums counted twice (D22), 12,000 training fans a cutoff, the night's settings.
  One seed: recall@100 12.26 (today's ranker: 10.32), recall@300 17.53 (13.93), new-band at 300 11.98 (7.82),
  albums with 5 to 49 buyers at 300 16.49 (12.80). **Owed: two more seeds of it (CPU, about $1.50), then the
  ranker's closing review.** Not planned: the personal layer (D21).
- **R2, done 2026-12-02 on today's candidates:** 12,000 fans a cutoff +0.14 [+0.04, +0.24] at 100, eight cutoffs +0.12,
  nothing at 300 (N18). Nothing adopted; `f12000` is fitted once more on R1's candidates. As planned:
- **R2. How much training data.** More fans a cutoff than 3,000, more cutoffs: a learning curve on the tables R0
  keeps. Before labels and features, because it says how much those can be trusted to show.
- **R3. Labels.** The horizon (30 days against longer); new-band and little-bought purchases weighted up, which is
  the person's stance on niche as a training signal; what to do with purchases the candidates never held.
- **R4. Features.** The fan's own taste as features (appetite for little-bought albums, typical album age, label
  loyalty, buying rhythm: today there are three such), learned from the whole crawl; features from the candidate
  model's vectors; an ablation of the 21 (BLEND and the popularity windows first).
- **R5. Settings, once, at the chosen inputs.** Trees, leaves, rate, the truncation level, LambdaRank against a
  plain classification loss.
- **R6. The personal layer, for the listed fans only, judged by interleaving and the person's read** (no offline
  interval exists for one listener): (a) hearts, wishlist adds and full listens into the fan's context as weak
  purchases, for the candidate model and the walk, no retraining; (b) early skips as a rule that demotes or drops,
  as Not for me hides; (c) later, a few coarse dials from plays with heavy shrinkage (scene weights, appetite for
  new bands, for popularity, for recent releases), where thumbs (D17) would feed in.
- **Then, each once:** the second half of the validation fans, the test window (D7), and into the night at the
  person's word.

## The surfaces (D24, D25; the plan is `docs/tech/recs-serving-plan.md`)

- **S2, done 2026-12-02: the candidate model's score is the taste sort** (AUC 0.77 inside a list; above popularity
  and above newest-first on both kinds of list; W24).
- **S1b, done 2026-12-02: the walk fused with the asking fan's taste is Like this's best order by the label**
  (recall@100 +2.59 [+2.09, +3.13] over the walk's 5.26, every bucket; W25). It is 027's second engine (D26).
- **S1, done 2026-12-02: today's walk stays Like this's engine** (the model alone -2.6 to -2.9 at recall@100, fused a
  tie; N21). D17's question is answered for this model; its thumbs and interleaving are not needed for it.

## After the ranker and the candidate model are final

**Like this ("more like X") from the candidate model (D17).** X is an album; a track bought on its own is an album
of one track (D9); a track inside an album falls back to its album. Today's Like this is the walk from one seed,
which trails its neighbourhood's popularity by 1.13 at 100 (N9).

1. **The harness scores a seed.** Two routes from the final's weights, no training: (a) X as a fan of one purchase,
   through the fan tower, top albums by score; (b) the albums nearest X's own vector by cosine, with X's band left
   out and kept in. Several seeds are a longer context of (a). Not built: `weights_of` scores fans, not seeds.
2. **Offline first, on N9's test** (`like/out/result.json`: what the seed's buyers bought next): both routes against
   the walk from one seed and the neighbourhood's popularity, the bar written before. Also the truncation arm's
   weights if E4 kept them: it trains on short histories, which (a) is. Cents.
3. **Thumbs up and down in the web player and the phone player**, a product spec of its own (`/plan-feature`). Today
   there is the heart (a wishlist add on Bandcamp itself) and Not for me (a hide, on For you cards only, in no
   player); there is no thumb anywhere (read from the code, 2026-12-01). Each verdict is stored with its play's
   origin: which list, the seed, which route made the row, the position. A down inside Like this means "not like
   X": whether it also hides the album everywhere, as Not for me does, is the spec's to decide. A verdict that
   cannot be tied to a list measures nothing, and plays can be: the 60% with no origin (D8) is the log since
   October, nearly all from before 0de009c (2026-11-19), which named the page plays on the web and the phone. By
   this morning's count the phone has logged an origin on every play since its new build (69 of 69 in the week
   of 2026-11-25); the web has had no plays since, so it is unproven there. The one gap found by reading, a
   track queued from the feed, is closed (7287546, 2026-12-01). Not covered: a jump back to a track of an
   earlier page's run.
4. **Online, the two routes interleaved in one list**, not shown on alternate days: with one listener a split takes
   months, and interleaving compares them on the same seeds. Read: thumbs, hearts, plays past a threshold.

Not known: how many verdicts a week one listener gives. The offline test picks the route if that is too few to
separate them.

## Parked (ideas, not yet ordered)

- **The bars still missing from the leaderboard:** the nightly ranker's own row, EASE on more than 20,000 albums, a
  tuned iALS; the baselines' learning curves at nested sizes. Not in the person's order of 2026-12-01.
- The count of random negatives apart from their share: needs a different batch size.
- Width itself (128 or 256) once item 1 has a regulariser that works: the published gains from width come with one.
- Several fan vectors (E7) on the transformer: needs the 300 / K lists in the harness first.
- Audio embeddings for the cold tail (H4): needs a decision on fetching audio at all.
- Own-band signal as taste or exposure (H7): probably only testable online.
- Read the logs spec 014 already writes (H8): builds and impressions.
- Labels and Fans as server lists: the browser's versions leave the web; server versions are not planned yet.
- A tuned iALS as a second candidate model: dropped with the wide search (2026-11-27); EASE is already a source.
