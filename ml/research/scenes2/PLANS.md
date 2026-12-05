# Scenes, second iteration: three plans, critiqued and revised (2026-12-04)

The person's ask (2026-12-04): well-formed music clusters to filter by, **named**, **few (< 10)**, **the same from one
day to the next**, for two uses:
1. **A stranger's collection, filtered or sorted by what is relevant to me**: close to *my* scenes.
2. **Radio**: tracks back to back that stay in one theme (a genre, a scene).
The person is the test user: they name each scene and say what does not belong and why.

The background is in `RESEARCH.md`. Scenes v1 is Leiden, 96 broad communities at the coarsest, unnamed, and made
again from scratch every night. Your taste (026) already sorts a stranger's page at AUC 0.765. The candidate model
writes the album and fan vectors every night.

Each plan below was drafted, critiqued by an independent reviewer that saw only that plan, then revised. The critique
and what changed follow each plan. **The ordered list is at the end.**

## What all three critiques agreed on

These are now true of every plan:

- **"Fewer than ten" is per fan, not global.** Eight scenes for everyone are about genre-sized. At that size the person's
  house, dub techno and UK bass are one scene, and v1 could not coarsen below 96 anyway. A fan sees at most 8 scenes,
  their own. Whether a shared finer vocabulary sits underneath is the real difference between A and B.
- **Stability is measured across the weekly retrain, on what the fan sees.** The album vectors are the same weights every
  night until Saturday, so a night-over-night number reads about 1.0 and proves nothing. The measures are per-scene
  best-match Jaccard and the churn of the fan's top 8, between two weekly models. Bars come from Hennig: 0.75 or above
  is stable, 0.5 or below has dissolved. A scene has a **stored id**, and its albums only find it again; a name lives on
  the id.
- **The gate is the person plus a filter measure, not an AUC race with Your taste.** Scene membership as a sort would
  lose to the fan vector's 0.765, and that is not the point: the chip and its name are the value. The gate is two
  things. First, the intrusion test on the person's scenes: 10 draws a scene, five members and one album from another
  of their scenes, chance 1 in 6. Second, the filter: inside a chip, sorted by Your taste, against Your taste alone, on
  the s2 harness's strangers' pages.
- **Names come from labels, bands and tags, locally.** Bandcamp's genre is near useless (one value dominates). An LLM
  would write better names, but it sends album titles and artists to a third party, and BP-6 bars that egress for
  anything a person owns. So naming is local log-odds first. An LLM is used only with the person's word and an off
  switch.
- **Albums with no id of their own** get their vector from band, label and genre, so every such album of one band shares
  one vector. These duplicates are dropped before clustering, so one band's back catalogue cannot pose as a scene. Each
  scene's top-band share is reported.
- **Serving reuses `/taste`.** Each key gets a scene id and its closeness beside the score: no new endpoint, and the
  same 2,000-key cap. Retiring the 27-minute scenes step and `/scenes` is a separate change: `night.py`, `take.mjs`,
  the server, and the phone.
- **Radio is one design, shared by every plan.** A station is a scene's albums, widened through `near`. Picks are kept
  within a closeness to the scene, never chained from the last track. One track an album by the 014 lead-track rule,
  no band twice in ten, heard and Not for me out. It plays through the player's existing per-play fetch, so stream URLs
  are fresh and nothing is cached (BP-3, BP-4). It is a product feature, so it gets its own spec through
  `/plan-feature`. It is judged by H5's measure: seconds listened and skip rate, against a shuffle of the fan's own
  list. It is limited to albums with an id of their own (`near` exists only for those), and the spec says so.

---

## Plan A · Your scenes: each fan's own few, from today's vectors (no training)

**Idea.** PinnerSage on our album vectors. A fan's purchases are clustered with Ward; the tree's merge threshold
decides how many groups there are. The fan sees their top 8 by share. Each scene is an id with a name and a few real
albums (medoids) that find it again. "Close to my scenes" means nearest to any of my medoids.

**How.**
1. **Clustering.** For each listed fan, on unit-normalised album vectors with band-only duplicates dropped: Ward with a
   merge threshold. There is no recency weight in the clustering; recency only orders which scene shows first. A fan
   needs at least 40 albums with vectors; below that they get no scenes and keep Your taste.
2. **Identity.** Scene ids are stored with each scene's medoids, three each, which do the matching. After a weekly
   retrain, the fan's albums go to the nearest of the stored medoids. The clustering runs again only when a scene's
   Jaccard falls under 0.75 or new purchases form a group of their own. Its result is then matched one to one to the old
   scenes by member overlap, and names move with the ids.
3. **Names.** A suggestion from the log-odds of the scene's labels, bands and tags against the fan's whole collection.
   The person renames.
4. **A stranger's page.** One facet control in the existing order row: the viewer's scenes, plus "outside your scenes".
   Inside a scene, Your taste sorts.
5. **Radio** as above, a station per scene.

**Critique, in brief.** The reviewer read Plan A alone.
- "The medoids are albums, so identity survives a retrain" was asserted, not shown. The night-over-night measure could
  not test it.
- Band-only vectors would fake scenes.
- The recency weight miscited W5: the pre-registered decay test failed. It would also have moved the tree every night.
- A fixed cut at 8 is the least stable choice.
- The LLM call is content egress.
- The AUC race was the wrong gate.
- Radio missed coverage and the stream fetch rate.
- It is also the cheapest plan to kill: one afternoon.

**What changed.** Everything in the shared list above. The threshold now decides k, and 8 only limits what is shown.
Recency is out of the clustering. There is a minimum collection size, a stored id per scene, and local names.

**Kill test (one CPU job on Modal, under $1).** Embed the person's collection twice, once with each of the last two
weekly models. Only one exists until the first scheduled Saturday training (2026-12-05); until then two of the dated
cutoff models from 2026-12-03 stand in, which overstates the churn. Cluster each, and print each scene's medoids, top bands and
labels, size and top-band share. Match the two runs and report per-scene Jaccard and top-8 churn. Then the person names
the scenes and takes the intrusion test. **Plan A is done if** the person does not recognise their scenes, the
intrusion hit rate is under 0.7, or most scenes fall under 0.75 Jaccard across the retrain.

**Cost.** No training. Seconds of CPU per fan per week. Building it: a night step and the `/taste` field, then the web
and phone facet.

---

## Plan B · A shared vocabulary of fine scenes, each fan seeing their top few (no training)

**Idea.** The Deezer and Discogs shape, with no top level. A few hundred fine **sub-scenes** are shared by everyone. A
fan's scenes are the sub-scenes holding most of their purchases, at most 8. Because the vocabulary is shared, a
stranger's page can say "this fan shares your Dub techno". The same goes for discover, for radio across fans, and for
a scene page later. None of that is possible with per-fan scenes.

**How.**
1. **The vocabulary.** Once a month on Modal: spherical k-means at about 500, on unit-normalised, mean-removed album
   vectors, with band-only duplicates dropped. Each sub-scene keeps about 50 anchors, chosen by closeness to its own
   centre rather than by vector norm. Norm stands for popularity in Deezer's embeddings, not ours: our item vector is a
   sum of four tables trained with a popularity correction (W16). The norm-against-buyers correlation is checked before
   anything relies on it.
2. **Assignment.** Each week, after the retrain, every album is assigned by a vote of its 20 nearest anchors, and the
   assignment is sticky: an album keeps its sub-scene unless the vote beats it by a margin. Monthly refits are matched
   one to one by anchor overlap. A split, merge or dissolve is held until the person sees it.
3. **Names.** On demand only, never all 500: the sub-scenes in the person's top 8, by local log-odds, renamed by them.
4. Facet, `/taste` field and radio as in Plan A, by sub-scene.

**Critique, in brief.** The reviewer read Plan B alone.
- The 8 global top scenes are dead weight. v1 is direct evidence that this structure will not coarsen into a useful
  eight.
- Stability fails first. Our own weekly health check expects as little as 30% overlap of a fan's top 100 between weeks
  (`OVERLAP_FLOOR = 0.3`, `ml/jobs/cg.py`, an estimate not yet measured). A 20-anchor vote would then flip albums weekly,
  and the plan measured anchor retention instead of what the fan sees.
- Norm-as-popularity was imported from another model family.
- Naming 500 sub-scenes, or even the 100 or more the person's collection touches, does not scale for one reviewer.
- Radio was measured nowhere.

**What changed.**
- The top level is gone.
- Stability is gated on album-assignment churn and top-8 churn, with the sticky rule.
- Anchors are chosen by centrality.
- Naming happens on demand.
- Radio is the shared design, with H5 as its measure.

**Kill test (the same Modal job as A's, minutes more).** Run k-means at 500 under each of the last two weekly models
and print:
- the sub-scene size spread and each sub-scene's top-band share (looking for band blobs);
- the norm-against-buyers correlation;
- how many sub-scenes the person's collection touches, and how much of it the top 8 cover;
- per-album and top-8 churn between the two models;
- ten sub-scenes' artist lists for the person to look at.

**Plan B is dead if** sub-scenes are band blobs, top-8 churn is high across one retrain, or the top 8 cover too little of
the person's collection to read as their taste.

**Cost.** A monthly clustering and a weekly assignment, minutes of CPU each. Building it is A's work plus the monthly job
and the review of splits and merges.

---

## Plan C · Scenes in the model: several fan vectors and learned prototypes (training; research only)

**Idea.** Teach the candidate model that a fan has several interests: k fan vectors (k = 4 to 8; the towers support
k > 1, never run here), optionally around a set of learned prototypes. If the single fan vector misses a fan's smaller
tastes, this fixes it at the source, and every surface gains: For you, Your taste, Like this.

**Revised as research only.**
1. **Not on the serving path.** Production stays at k = 1. The night writes one vector per fan, interest 0
   (`ml/jobs/cg.py`), and `/taste`, Your taste and Nearby albums read it. k > 1 in production would need its own spec for
   `vectors.db`, `server/taste.mjs`, the relay and the phone.
2. **Gate.** s2's AUC with the max over interests, the intrusion test on the person, and per-interest stability across
   two retrains. The ranker gets only a no-regression check at the end: N3 says scenes do not help it, so it is the wrong
   gate to win.
3. **Identity comes from real albums even if the prototypes are learned.** A prototype has no members, only a
   direction, so a scene is named and kept by the albums nearest it, as in B.
4. Each Modal function is classed for preemption before launch (`ml/research/README.md`).

**Critique, in brief.** The reviewer read Plan C alone.
- It was a model research round dressed as a product plan, and the slowest to reach the person: weeks.
- The cost was understated. The final configuration trains in 74 minutes, arms need three seeds, a ranker-grade
  comparison means a training at each of ten cutoffs, and R5b ran at nearly twice its budget.
- It is blocked on D27: no further passes without the person's word. December's Modal total stood at $169 against the
  $200 stop line on 2026-12-03.
- It would have broken `/taste` silently, because interest 0 is an arbitrary query when k > 1.
- Its stability rests on the most fragile thing, a learned vector.
- That prototypes come out nameable was assumed, not argued.
- k > 1 is untested here: 04-candidate-model.md lists R6/I12 ("several fan vectors collapse") as not run.

**What changed.** Research only, production untouched. Two cheap kills come before any budget is asked for. The D27
dependency is stated up front.

**Kill tests.**
1. **Free.** k-means at 64 on tonight's vectors, ten clusters named by log-odds, shown to the person. If 64 clusters of
   this space are not music-coherent, 64 prototypes learned on the same objective will not be either. This is B's job at
   another k, so it runs with it.
2. **One training, 74 minutes, about $1.50.** One k = 8 arm at one cutoff, reading the collapse diagnostic already in
   `ml/cg/run.py`: the pairwise cosine of the k vectors, and whether one vector wins the top 300. Collapse kills it.

**Cost if it lives.** A round of perhaps $30 to $80: three seeds, several arms, one cutoff first and ten only for a
ranker check. Two to three weeks.

---

## The ordered list

1. **Plan A, Your scenes. Build first.**
   - It answers the ask as the person wrote it: "close to *my* scenes", few, named by them.
   - It needs no training and no shared vocabulary.
   - Its stability is the easiest to win: a scene is held by the person's own albums, re-clustered only when it stops
     fitting.
   - Its kill test puts the person's own scenes in front of them in one afternoon, for under a dollar.
   - What it cannot do is say two fans share a scene, or offer a scene page; B adds that later without undoing A.
2. **Plan B, the shared vocabulary. Run its kill test in the same job now; build it only when a surface needs shared
   scenes.** Those surfaces are scene radio across fans, "this fan shares your Dub techno", and discover by scene. Its
   risk is weekly churn. The kill test measures exactly that, on two real models, before anything is built. A's scenes
   can later be expressed as sets of B's sub-scenes.
3. **Plan C, scenes in the model. Research, last.** It is the only plan that could make every surface better. It is
   also the slowest, it is blocked on the budget decision, and it is untested here. Its free kill test rides on B's job.
   Its one-training test is worth $1.50 once December's spend allows.

**The next step, if the person agrees.** One CPU job on Modal, for well under a dollar. It runs A's, B's and C's kill
tests against the last two weekly models. Its output is a page for the person: their scenes with suggested names, the
intrusion draws, and the churn numbers. Nothing ships from it.

**Decisions for the person.**
- (a) Are "fewer than ten" per fan, as proposed, or a global eight?
- (b) May names be written by an LLM, which sends album titles and artists to a third party? The proposal is no:
  names come from local log-odds plus the person's own renames.
- (c) Radio early, as its own spec (D3 in the round-2 queue)?

---

# Round 2: the person's feedback (2026-12-05)

**What they said, in short.**
- "Fewer than ten" means the ten most relevant *to this user*, out of thousands that exist.
- Plan A may be noisy, or make super clusters from too little data. It is easy to test, so test it, and let a measure
  of fit choose how many.
- Not every dimension of the vectors is relevant, and geometric clustering in many dimensions gets noisy. The algorithm
  must cope with irrelevant dimensions and with the whole catalogue. It must also be hierarchical with uneven sizes:
  jazz as one broad scene for someone who buys little of it, electronic broken into micro-scenes for someone who lives
  there. The owner's signal can refine the clusters.
- Names matter more than the sort: "show me their ambient purchases", not a black-box sort.
- Plan B has the most potential. Keep it stable by re-finding last week's clusters in the new space, for instance with
  a classifier learned from the defined clusters. Freezing or warm starts work, but are not recommended.
- LLMs are fine; the descriptions and tags may be more use than the names.

## The revised lead design: one global scene tree, cut per fan (B, with A's per-fan view)

1. **Cluster a graph, not raw geometry; which graph is tested, not chosen** (the person, 2026-12-05, in a side chat:
   is `near` better than v1's co-purchase graph? Not proven).
   - **Co-purchase** (v1's: each album's 25 nearest by buyer overlap, buyers weighted by collection size). It has the
     stronger stability case: it moves only as purchases arrive, not with the weekly retrain, and v1's communities were
     coherent by label on the person.
   - **`near`** (each album's 100 nearest from the model, about 0.9 million albums, about 87 million edges). It smooths
     thin albums and ignores dimensions that carry nothing for taste, since only local closeness counts. But it moves
     every Saturday, and albums known only by band, label and genre can make band-blob "scenes".
   - **Both**: co-purchase edges, with `near` edges added only for thin albums.
   - The test job builds the tree on all three and shows them side by side: the person's recognition, the intrusion
     test, and churn across one retrain. If co-purchase wins, the weekly classifier (5) matters less, because the graph
     itself does not move with the model.
   - Leiden handles graphs of this size: v1 ran it on 178,000 albums with 25 neighbours each. At 0.9 million × 100 it is
     untested here, and the test job times it.
   - Albums without an id of their own join through their band's albums.
2. **Hierarchical by construction, with uneven sizes.**
   - Leiden at a fine resolution gives the leaves, perhaps a few thousand micro-scenes.
   - Merging communities upward (as v1 did, or a Paris-style dendrogram) gives the tree: a big electronic subtree with
     many leaves, a small jazz subtree with few.
   - The tree is global and built once. A refit is a deliberate event, not a nightly one.
3. **A fan's ten: the tree cut where *they* are specific.**
   - Start at the top-level nodes that hold the fan's purchases. Split a node only where the fan's purchases inside it
     spread over its children differently from everyone's, by a likelihood-ratio (or minimum description length) test
     with enough purchases to pass it. Stop at ten.
   - Someone with four jazz albums keeps "Jazz": nothing passes the test. Someone with 600 electronic albums gets
     "Dub techno", "UK bass", "Minimal".
   - This is the measure of fit choosing the number, per fan and per branch. A fan's own few points choose only *how
     deep* to cut. They never define the clusters, which is what made Plan A noisy for small collections.
4. **Names, descriptions and tags per node, once, globally.**
   - Each node gets local log-odds of labels, bands and tags against its siblings, then an LLM description and a few
     tags from its central albums and contrastive albums from its siblings.
   - These are public catalogue names, made once for the tree and not per person; the person said LLMs are fine.
   - The person renames and corrects the nodes they meet, and each correction is kept on the node (see 6).
5. **Stability: labels carried by a classifier, as the person proposed.**
   - The tree's labels live on album ids.
   - When the weekly model changes the vectors, a classifier is fitted *in the new space* on last week's labels: the
     albums that keep their place are its training data. It labels every album, new ones included.
   - A leaf the new space can no longer separate shows up as low accuracy for that leaf, and is shown to the person
     instead of being silently remapped.
   - It is measured as per-leaf agreement with last week and churn of each fan's ten. Hennig's 0.75 is the bar.
   - The classifier is the simplest that holds: a nearest-centroid or logistic layer over the unit vectors; label
     propagation over `near` if that is not enough.
6. **The person's signal refines the tree.**
   - "This does not belong" becomes a cannot-link between the album and the node. "These two are one scene" becomes a
     merge of two nodes.
   - Both are applied to the tree's labels, and therefore to the classifier's training data the next week.
   - They are kept local to the nodes they name and re-checked after each refit, since a random set of constraints can
     hurt.
7. **Use.**
   - A stranger's page gets chips for my ten nodes: "show me their ambient purchases". The stranger's purchases map into
     my cut by their leaves, and Your taste sorts inside a chip.
   - Radio takes one node: its albums, by the shared radio design.
   - Shared nodes make "this fan shares your Dub techno" possible later.

**Plan A stays as the baseline** in the same test: each fan's own Ward clusters, against their cut of the global tree,
judged by the same intrusion test and by the person's recognition.

## Plan C, explained: what training the scenes into the model means

Today the candidate model has two parts.
- **The album side**: an album's vector is the sum of four learned tables (its id, band, label and genre).
- **The fan side**: a transformer reads the fan's purchases (up to 256, each tagged with its age) and pools them into
  one vector.

Training hides a fan's latest cart and teaches the fan vector to score one of its albums above 16,384 random albums.
Plan C changes that in up to three steps, each tested on its own.

1. **Several fan vectors (multi-interest).**
   - Instead of one pooled vector, k learned queries (k = 8, say) each attend over the fan's purchases and produce k
     vectors. The towers already have this (`k > 1`, `ml/cg/model.py`).
   - Training scores the hidden album by the best of the k (ComiRec, MIND). One vector learns your dub techno, another
     your jazz, and a small taste is no longer averaged away.
   - The known risk is collapse: all k learn the same thing. `ml/cg/run.py` already prints the diagnostic, the k
     vectors' pairwise cosine and how often one wins everything.
   - Test: one training, 74 minutes on a T4, about $1.50.
2. **A codebook of scenes inside the model (prototypes).**
   - Add K learned scene vectors, a few thousand of them. Each album gets a soft membership over them (a softmax of its
     vector against the K), and an extra loss makes the membership sharp and the scenes evenly used.
   - That loss is a balanced-assignment term of the SwAV kind, which stops every album choosing the same few scenes.
   - Scenes become something the model is trained to keep separable, rather than something found afterwards in a space
     trained for another job. A new album gets its scene from the model directly.
   - A coarser level can tie each fine scene to one of a few dozen parents, which gives the tree.
3. **Teaching it the named tree (supervised).**
   - Once the design above has a tree the person has named and corrected, its leaf labels become a training target: an
     extra head predicts an album's leaf.
   - The model then holds the person's taxonomy, and their corrections become training signal. This is the strongest
     form of the person's "learn a model that maps the vectors to clusters", built into the retrain itself rather than
     fitted after it.

What it would cost and risk:
- A research round of the routine's kind: several arms at three seeds, scored on s2, the intrusion test and stability,
  with the ranker only as a no-regression check. Perhaps $30 to $80 and two to three weeks. It needs the person's word
  under D27.
- It touches serving: one fan vector becomes k. `vectors.db`, `/taste` and the phone each need a "max over k".
- Its scenes are only as nameable as what step 3 teaches it. Without a named tree to learn from, prototypes are
  directions with no members, and their stability across retrains is the hardest of the three plans.

**So Plan C is best read as the third stage of the lead design, not a rival.** Build the tree and its names (above),
then teach the model the tree (C3), then several fan vectors (C1) if a single vector still blurs a fan's small tastes.

## The order now

1. **The global tree, cut per fan, carried by a classifier.**
2. **Plan A, as its baseline**, in the same test.
3. **Plan C**, as the model's later stage.

**The test job.** One CPU job on Modal. It reads two `vectors.db`: the last night's before Saturday's training (2026-12-05) and the
first night's after it (2026-12-06), so the two differ by exactly one retrain. It does five things:
- builds the three graphs (co-purchase, `near`, both) and runs Leiden on each at three resolutions, timed;
- builds the tree;
- cuts it for the person;
- prints the person's ten, with log-odds names and central albums;
- fits the label classifier on the second week and reports per-leaf agreement and churn of the ten.

Plan A's Ward clusters come out beside it. The LLM descriptions run only for the person's ten nodes in this first pass.
