# Scenes round (Plan B): a global scene tree, cut per fan

Started 2026-12-05 at the person's word: "let's do plan B first, then plan C for recs v2". Background in `RESEARCH.md`,
the three plans and two rounds of critique in `PLANS.md` (its "Round 2" is the design this round tests). Plan C comes
after this round, inside recs v2, because it must also help the models with their tasks.

**The question this round answers: does the idea have legs?** Can we build, from our data alone, a tree of music
scenes such that the person's ten most relevant nodes are scenes they recognise, can name, and would filter a
stranger's collection by ("show me their ambient purchases"), and that stay the same across a week?

## The idea, in one paragraph

Albums are clustered on a graph (co-purchase, the model's `near`, or both: tested, not chosen) with Leiden at a fine
resolution, giving thousands of leaves; leaves merge upward into a tree, so sizes are uneven by nature. A fan's ten
are a cut of that tree: a node is split only where the fan's purchases inside it spread over its children differently
from everyone's (a likelihood-ratio test with enough purchases), so a little jazz stays "Jazz" and a lot of electronic
becomes micro-scenes. Nodes are named once, globally, from labels, bands and tags, then an LLM's description and tags.
Labels live on album ids and are carried across a retrain by a classifier fitted in the new space. The person's
corrections refine the labels.

## How this round searches (the person's rules, 2026-12-05)

1. **Successive halving, not averaged bands.** A real difference between configurations is usually large; a +1% is
   usually noise. So: one round over the whole space on one sample; keep the top quarter, discard the rest; run the
   winners again with more (a second fan sample, stability, the person's eye); keep the top again. A good
   configuration may be lost; that is accepted. No configuration is run at several seeds to draw an interval until the
   last two are being separated, and only if they are close.
2. **Built for Modal.** Everything slow is built once and reused by every arm: the graphs, the fan samples, the
   splits. An arm is one short function (minutes, not hours) that reads the built data from the
   research Volume, writes its result under its own hash, and is skipped if that result exists. A container taken back
   by Modal costs one arm's minutes, never the sweep. The one long step (the data build) writes each piece when it is
   done and starts from what is there. Each function's preemption class is named in `ml/research/README.md`'s terms
   before launch, and each has a cap on starts.

## Phases and gates

### Phase 0 · Build once (code and data)

- **The data** (one Modal function, `scenes2/data.py`), from one release and two weekly models (the last night before
  the first scheduled Saturday training and the first night after it, 2026-12-05 and 12-06), onto the research Volume
  under `scenes2/data/<release>/` with a manifest of sha256s:
  - `albums`: every album with 5+ buyers: id, band, label, genre, tags where held, buyer count, whether its vector has
    an id of its own;
  - `copurchase`: each album's 50 nearest by cosine over buyer sets, buyers weighted by 1/log2(2 + collection size)
    (v1's weighting), as of the release, and as of 30 days earlier (for stability over purchases);
  - `near-a`, `near-b`: each album's 100 nearest from each of the two models' `vectors.db`;
  - `fans`: 2,000 validation fans and a second, disjoint 2,000, each with purchases before a cutoff and in the 30 days
    after it; the person's whole collection apart.
- **An arm** (`scenes2/arm.py`): graph, Leiden leaves, the tree, the automatic metrics, the person's cut, all from the
  built data, into `runs/<arm>/` (`result.json`, `tree.npz`).
- **The cut** (`scenes2/cut.py`) and **the metrics** (`scenes2/metrics.py`), each with a test first.
- **The halving driver** (`scenes2/halving.py`): reads the results, ranks, keeps the top quarter, launches the next
  round; reads Modal's spend before each round and stops at the round's line.
- **The review page** (below), so the person's judgement takes minutes, not a session.

### Phase 1 · Search the space (automatic, two halvings)

Round A, every arm on the first fan sample. The space (30 arms):
- graph: co-purchase at 25 and at 50 neighbours, `near` at 25 and at 100, both (co-purchase, with `near` edges only
  for albums with under 20 buyers);
- leaves: three Leiden resolutions, aimed at about 1,000, 3,000 and 10,000 leaves;
- tree: v1's recursive Leiden on the aggregated graph, or average linkage over the leaf graph.

What ranks them (computed in the arm, no person):
- **Lift of the cut (the main score).** For each fan, their ten from purchases before the cutoff; for each of their
  next 30 days' purchases, the log of how much likelier the node it lands in is under the fan's cut than under
  everyone's (a purchase outside the ten counts against). High lift means the fan's nodes are specific *and* predict
  where they buy next: a node that holds everything has no lift, a node too fine to catch the next purchase has none
  either.
- **Kill rules** (an arm that breaks one is out whatever its lift): a leaf whose top band holds over half its albums
  in more than 10% of leaves (band blobs); a largest leaf over 5% of albums; fewer than 300 leaves.
- Reported, not ranked: label log-odds coherence, popularity spread per leaf, time and memory (the 0.9 million album
  `near` graph has never been clustered here).

Round B, the top 7 (a quarter) on the second fan sample, with the cut's two settings (the split test's threshold, the
fewest purchases a node needs to split) searched on a small grid inside each, and **stability**: per-leaf best-match
Jaccard and churn of a fan's ten, across one retrain (`near-a` against `near-b`) for arms that use `near`, and across
30 days of purchases for co-purchase arms. Kill: median leaf Jaccard under 0.5 (Hennig: dissolved). Rank by lift, ties
to stability. The top 3 go on.

### Phase 2 · The person's eye: does it have legs? (Round C, the top 3)

On the review page, for each of the three arms, the person's ten:
- **Recognise**: each node with its log-odds names and its 12 most central albums, playable; "yes, a scene I have" /
  "partly" / "no", and a name of their own if they like.
- **Intrusion**: five draws a node, six albums of which one is from another of their nodes; pick the odd one out
  (chance 1 in 6).
- **Pick**: which arm's ten reads most like them.

About 15 minutes. **The gate (legs):** the best arm has at least 7 of the person's 10 recognised (yes or partly) and an
intrusion hit rate of 0.7 or more. If no arm passes, the round is logged dead with what the person said, and nothing
else is built.

### Phase 3 · Names (only after the gate)

For the winning tree: log-odds of labels, bands and tags against siblings; then an LLM description and tags for the
person's ten and their parents (public catalogue data only; the person said LLMs are fine). Two prompt variants at most,
halved on the person's ratings in the review page (good, fine, wrong, or their own name). Gate: 7 of 10 good or fine.

### Phase 4 · Stability machinery

The classifier that carries labels across a retrain: nearest centroid over unit vectors, logistic regression if that
is not enough, label propagation over the new week's graph if neither holds, halved in that order on per-leaf
agreement with last week's labels. Gate: median per-leaf agreement 0.75 or above, and at least 8 of the person's ten the
same nodes after one retrain. For a co-purchase tree, the same measure across 30 days of new purchases.

### Phase 5 · The person's corrections

"Does not belong" on an album, merge and split on nodes, from the review page, kept as constraints on the labels the
next fit trains on, local to the nodes they name, re-checked after each refit (a random constraint set can hurt).

### After the round

A product spec through `/plan-feature`: chips on a stranger's collection from the viewer's ten, scene radio, the night
step that cuts each listed fan's tree, and what replaces the 27-minute `scenes` step and `/scenes`. Then recs v2 with
Plan C: the named tree as a training target for the candidate model, judged on the models' own tasks as well.

## Retraining: freeze, place, and warm-start (2026-12-06)

Round B found no arm stable under a retrain (`LOG.md`); the person's decision, rather than phase 4's classifier, was
to freeze the atlas and place albums into it week by week, rebuilding only every other month. Measured in `LOG.md`
("what freezing the atlas costs, and what a warm start buys"); this supersedes phase 4's carry-the-labels plan above.

**Weekly placement** (`place.py`): the frozen atlas's tree and sub-leaf assignments, placed with that week's own
neighbour graph (model b's `near` rows, folded the way `data.py`'s `both()` already folds them for the night). An
unplaced album joins the sub-leaf most of its neighbours sit in; a placed one moves only when a *different* sub-leaf
holds two-thirds (`margin`) or more of its neighbours. Measured cost, one retrain's worth of neighbour drift: 0.27%
of albums moved, lift down 2.5% on one validation sample and about 0% on the other, against a fresh rebuild.

**The rebuild, every other month, with a warm start** (`warm.py`): Leiden's leaves step starts from the frozen
atlas's own (cold) leaves (`leidenalg`'s `initial_membership`) instead of from scratch; sub-leaves and the linkage
tree are built the same as ever on top. No lift cost (warm 1.367 a / 1.273 b against the cold arm's 1.357 / 1.278).
The fine leaves are no more stable than cold (median Jaccard 0.241 against 0.25), but the person's ten macro nodes
are: 8 of 10 at 0.5 Jaccard or more (cold: 3), one at 0.75 or more (cold: 0). Run it as its own job, separate from
weekly placement: it needs the whole graph and real Leiden time (15 to 40 minutes of CPU, per `LOG.md`'s timings).

**Names carried over by best match**: after a rebuild, match every new sub-leaf to its nearest-Jaccard counterpart
in the atlas it replaces (`metrics.best_match`). At 0.5 or more (Hennig's own "dissolved" line), keep the name; below
it, new or dissolved, goes to the person for renaming on the review page. With a warm start, 8 of the person's ten
clear this bar (cold: 3): the warm start is what makes the two-month cadence survivable without a renaming pass most
months.

**The drift bar**, provisional: this round's two samples are one week's catalogue scored by two models trained days
apart, not two calendar weeks, so the 2.5%/0% lift gap measured above is retrain noise, not drift, and a real bar
needs a few weeks of logged placement to set properly. Until then: track, each week, the share of albums placement
moves and the frozen atlas's own lift on that week's actual next-purchases (`place.measure`, no fresh rebuild
needed). Rebuild early, before the two-month mark, if cumulative moved share passes about 2% of albums or the
atlas's own lift falls more than about 5% relative to its value right after the last rebuild, whichever first;
revisit both numbers after four to six real weeks of logged placement (rounded up from one retrain's 0.27% moved
and 2.5% worst-case lift drop here).

**What the production job keeps between runs**: the frozen atlas's `tree.npz` (`parent`, `leaf`) and `result.json`
(the person's cut, names once phase 3 runs), read every week and rebuilt only every other month; each week's
placement result (the new `leaf`, moved count, that week's lift), logged somewhere the drift bar can read back a
trend, not just one week's numbers; and the atlas's own (cold) per-vertex leaf array for the next warm start, kept
alongside it, not only its sub-leaf summary.

## The review page (built in phase 0)

The person's ask: "a list of items I play and tell you feedback on directly ... optimize for quick human feedback in
the loop." Home, the person's call (2026-12-05): **a local page served from the Mac** (`review/server.mjs`), no deploy
and no extension build between sets; `/ops/review` later. Playback is **Bandcamp's own embedded player** for the
album in focus (one at a time, so the page stays light). The extension's player stays the place for real listening.

- A job writes a **review set** to the work bucket: the arm, the task (recognise, intrusion, pick, names), the nodes
  and album ids. The server takes it as it takes the night's files; nothing about any other fan is in it.
- The page shows one node at a time: its name, description and tags, its albums as a grid of art with title and
  artist; the album in focus plays.
- **Keyboard first**: arrows move the focus, space plays, `y`/`n` mark an album as belonging or not, `1`/`2`/`3`
  answer the node (yes, partly, no), `1` to `6` pick the intruder, `r` renames, Enter goes to the next node. Every
  answer saves as it is given; a page closed halfway keeps what was said.
- Answers go into one table on the server (`review`: set, item, answer, time) and back to the work bucket for the next
  round's jobs.
- A set says how long it takes ("10 nodes, about 8 minutes").

## Budget

- Phase 0's data build and phase 1's two rounds are CPU only: an estimate of $10 to $15 in all, read off Modal's
  billing page before each round, against December's $200 stop line (spend read fresh before launch).
- Phase 2 costs the person about 15 minutes; phase 3 about 10.
- No GPU in this round.
