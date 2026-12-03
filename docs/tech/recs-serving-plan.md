# Serving the new recommendation models: the plan (2026-12-02)

A plan, not a spec. It says what the research's two models need from the night, the server and the clients, and how
that splits into feature specs. Each spec goes through `/plan-feature` before anything is built. The models and
every number are in `ml/research/v2-models/` (`04-candidate-model.md`, `QUEUE.md`, `LOG.md`); the person's choices
are D24 there. Nothing here is built.

## The three surfaces (the person, 2026-12-02)

| Surface | What it is | What changes |
| --- | --- | --- |
| **The recs feed** (For you) | One list a fan a night, 200 items, web and phone. | The same surface; the night that makes it is new. |
| **Like this** | A list made at ask time from one album or track, on its own page. Its history is links only: the last 20 requests made on that client, a title and a time; opening one asks the server again. | Many can be open at once; nothing of a result is stored. The engine is today's walk unless the offline check picks the model (research S1). |
| **Sort by your taste** | Any list of albums (the feed, a fan's page, discover, a band's or a label's page) sorted by the fan's own score. Replaces Fans like you. | New. The score is the candidate model's, not the ranker's (research S2 checks it). |

Not in the plan: the store build reaching the server (the person updates that build later), a personal layer, a
longer feed.

## Two things the night makes, and everything is read from them

1. **For each listed fan:** the ranked list (200) and the fan's vector from the candidate model (64 numbers).
2. **For everyone:** one vector an album (2.2 million of them, 64 numbers each).

Like this and the taste sort are then arithmetic on those two at request time. The server is Node alone
(022 slice D) and stays so: no model and no Python runs when a client asks.

## The night and the weekly training today

- **Night** (Modal `bandpass-jobs`, 09:00 UTC, `ml/service/nightly-server.sh`): build the release, `recs.py predict`
  (walk 300, EASE 300, new releases, the ranker, 200 items a listed fan), scenes, the Like index. The server takes
  lists, scenes and the Like index from the work bucket (`server/take.mjs`) and serves `/recs`, `/scenes`, `/like`.
- **Training** (Sundays 11:30 UTC): `recs.py train` on the newest release: five cutoffs sliding back from the
  newest one whose 30 days are known, 3,000 fans each; the model is served only if it beats BLEND at its gate.

## What changes

### Training (weekly), which is not quite as before

- **A candidate model for serving, trained as of now.** One GPU job, about 70 minutes on a T4 (about $1.20 at the
  round's rate), listing from its last step. New to the jobs: a GPU function and torch in the jobs' image.
- **The ranker's training needs the candidate model's lists at each of its training cutoffs, from a model trained
  as of that cutoff.** With today's sliding cutoffs that is five GPU trainings a week. **So the cutoffs become
  fixed calendar dates** (one a month): a cutoff's candidate model and its ranker table are made once and kept;
  each month adds one of each (one GPU job, one table of 12,000 fans: about 25 minutes of 8 cores).
- **The ranker** as the research leaves it: the walk 300, EASE 300, the new releases, the model's first 600 and its
  thin list's first 300 as candidates; the model's score and rank as features; a purchase of an album with under
  50 buyers counted twice; 12,000 training fans a cutoff; settings from R5b. A fit is about ten minutes a cutoff
  on CPU.
- **The gate.** Today: the ranker against BLEND. Proposed: the new ranker against the one being served, at the
  newest cutoff whose 30 days are known, recall@100 with fans paired, and the niche guard (D20). A training that
  fails it leaves the served pair where it is, as today.
- **One thing to measure before it ships:** the ranker is trained on lists from a model trained exactly at the
  cutoff; at serving the model is up to seven days old. A seven-day-old model as the source at one benchmark
  cutoff says what that costs (one GPU run).

### The night

- After the build: the candidate model scores the listed fans (their vectors, the model's 600 and the thin 300):
  about a minute on CPU.
- `recs.py predict` takes those as extra candidates through `cases`' optional argument (added 2026-12-01, off by
  default) and adds the two features. Still 200 items.
- A new kind beside lists, scenes and like: **vectors**: every album's vector and each listed fan's. About 560 MB
  as 32-bit floats, and the take keeps two runs. **The file's shape is 025's to fix.** This plan first said one
  fixed-width file with an index; 026's impl-spec proposes a SQLite file instead (`album(key, v)`, `fan(id, v)`,
  `meta`), read as the Like index is, since `/taste` is point reads. The constraint 025 must weigh against that:
  027's model-alone engine needs the nearest albums to a vector among 2.2 million, which a fixed-width file scans
  cheaply and plain SQLite does not.
- An album first sold after the weekly training has no id of its own in the model and is scored from its band,
  label and genre, as thin albums are. New releases stay the feed's job (D14).

### The server

- `/recs`: unchanged.
- `/taste` (new, the fan's token): album ids in, scores out. For each id, the album's row is read from the file
  (see the vectors kind above for where) and multiplied with the fan's vector: no matrix in memory. What the server learns is the ids on
  a list the fan asked to sort. **Corrected 2026-12-02:** this plan first said BP-3 allows that. It does not, for
  the person's own lists: BP-3 says "Their collection, feed and purchases never reach it from their session", and
  sorting their own feed, collection or wishlist sends those. The claim was mine, from a truncated read of the
  principle; 026's reviewers caught it. It needs the person's amendment of BP-3, or those three lists sorted
  another way: 026's to settle before its gate.
- `/like`: the same route and limits. A track is asked as its album (the index already maps one to the other).
  If S1 picks the model or a fusion, the engine needs the album closest to a query vector among 2.2 million: a
  scan of the vectors' file at ask time (a few hundred milliseconds in Node, and the file in memory), or a list
  of neighbours made in the night for albums with five or more buyers. Decided after S1.

### The clients (web and phone)

- **For you:** as today. One thing seen on 2026-12-02: with a kept list the tab does not ask for a newer one until
  Refresh list is pressed, so a five-day-old list showed with nothing saying so (023 AC-7 as written).
- **Like this:** a page a request; the tab (web) and a screen under home (phone) list the last 20 requests made
  there, title and time, each a link that asks again. Kept on the device only.
- **Sort by your taste:** a sort on every list of albums, asking `/taste` for the ids shown. Fans like you goes.
  A track inside an album has no score of its own: an album's track list is not sortable this way.

## How it splits into specs

Numbered from 025: 024 is another session's (the crawl off the Mac).

| Spec | What | Waits on |
| --- | --- | --- |
| **025 The new night** | The candidate model in training and in the night, fixed cutoffs, the new ranker, the gate, the vectors kind. Clients unchanged. | R5b (the settings), then the ship gate below. |
| **026 Sort by your taste** | `/taste`, the sort on web and phone, Fans like you removed. | 025's vectors; S2. |
| **027 Like this, pages and links** | A page a request, the last-20 links, tracks asked as albums; the engine if S1 changes it. | S1 for the engine; the pages do not wait. |

## The ship gate for 025 (`ml/research/README.md`)

- The held-back half of the validation fans, read once: every choice so far was made on the other half.
- The test window, opened once. It needs the locked fans read after the window closes (the queue's D7, not yet
  decided), so either 025 waits for it or it ships on the held-back half alone, with that said.
- An independent reader of the entry and the code, without the conclusion.
- The person decides.

## Decided (the person, 2026-12-02)

1. **Training:** fixed monthly cutoffs, and the new gate: a newly trained ranker replaces the served one only if it
   beats it at recall@100 with the niche guard holding ("Fixed monthly, new gate").
2. **The ship gate for 025:** the held-back half of the validation fans and an independent read of the code; the
   test window is opened later, on what is live ("Held-back half only").
3. **Sort by your taste:** album ids to the server, scores back ("Ids to the server"). Chosen on my statement that
   this was within BP-3, which was wrong for the person's own feed, collection and wishlist (see "The server"):
   reopened in 026.
4. **For you:** the kept list stays until asked, and the tab checks quietly and says when a newer one is ready,
   beside Refresh list ("Say a newer one is ready"). A tweak to 023.

5. **Like this ships with more than one engine, to be compared by feel** (the person, 2026-12-02: "I'm leaning on
   shipping two versions: 1. just the model, even considering the worst results, to see how it 'feels' in prod.
   because there might be a divergence between what we want this feature to be vs. what the label says 2. the
   existing walk sorted by the model, or just today's walk. so I can compare the best label accuracy vs. feel").
   Research S1 says what the label says: the model alone finds half of what the walk finds from one seed; S1b
   (running) says what the walk sorted by the asking fan's taste finds. The label is what the fan bought next,
   which is not the same thing as "like this".

   What that asks of 027:
   - `/like` takes which engine: today's walk; **the walk fused with the asking fan's taste** (research S1b: half as
     much again as the walk alone by the label, recall@100 7.86 against 5.26: the walk's own first 500 and one score
     an album from the vectors' file, the two orders fused by rank); the model alone (the albums nearest the seed's
     own vector: the route that needs only the album vectors, no model in Node).
   - **The model alone needs the albums nearest a vector, among 2.2 million**, which the walk never did. As a vector
     index the night builds and the server opens read-only, the way it opens the Like index today (the person,
     2026-12-02: "why wouldn't the model alone engine be vector search in a DB?"), not a scan held in the server's
     memory. Which index is 027's impl-spec to choose, after checking, not from memory: a vector table inside the
     Like index's own SQLite file (if Node's built-in SQLite on the server can load the extension), or an
     approximate-neighbour file with a Node binding. Not a separate database service: it is 140 to 560 MB that
     changes once a night.
   - The Like this page offers the engines side by side for the same seed. A link in the history is a seed and a
     time; the engine is chosen on the page.
   - A play from a Like this list says which engine listed it (its origin), so the listen log can be read by
     engine. The origin's form today takes a number after the name (`like@020.1`): one number an engine.

6. **Like this: two switches, and the browser's side goes** (the person, 2026-12-02, on 027's draft): "can it be two
   separate toggles? (today vs. model), (default vs. model sort)": the engine (today's walk, or the model alone) and
   the order (the engine's, the fan's taste through 026's `/taste`, or the two blended by rank: "Offer both"), on
   the device. So the server gets one new
   engine, not two, and no fused engine of its own. And "Remove all three": the browser's own walk, its graph and
   its collection pass leave in 027, in every build ("we're not going to support the existing store build anymore. the
   next store build is probably server enabled"). The model's engine is named Nearby albums. Thumbs are a spec of
   their own, after.

7. **The ranker is weekly too, and each week's model is its own cutoff** (the person, 2026-12-03, on 025's draft:
   "why not do the ranker weekly like CG? otherwise replace unless worse sounds good"). This replaces decision 1's
   monthly cutoffs: they were there to avoid five GPU trainings a week, and keeping the weekly serving model as
   that week's cutoff model needs none. The gate replaces unless the new ranker is clearly worse. It goes live by a
   switch with a way back ("Switch, with a way back"), not shadow nights. The tuning pass and the week-old check
   are set aside (research D27).

## What it costs to run (projected from the round's rates, not measured in the night)

About $1.20 a week for the serving model, $1.20 and a table a month for a new cutoff, minutes of CPU for the
ranker's fit and for the night's extra steps: about $10 a month on top of today's jobs.
