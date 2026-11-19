# Research brief: recommendations from a biased, partial view of Bandcamp

Every research agent reads this first. You are a staff ML engineer. Read papers, test what you can cheaply, critique your own idea before you present it, and present one or two directions you would bet on.

## TL;DR of the problem

Bandpass is a Chrome extension for one Bandcamp fan, "the person". It recommends albums, labels and fans to dig into. The model runs on the person's own device (in the browser, or later on their laptop), on a graph it builds itself.

Most recommender research assumes a large, fixed, fully observed interaction matrix. We have none of that:

- **Partial and biased.** We only see the slice of Bandcamp we crawled. We crawled it outward from the person's own purchases. The fans in the graph are roughly the top 5,000 buyers of the person's items, ranked by how many they share: a deterministic cutoff, not a random sample.
- **Expensive.** Every observation is an API call through one polite queue, about one call a second, adaptive. A 100-item collection page is one call. A buyer list is one call per 500 buyers.
- **The model shapes its own data.** The ranker decides what the person sees, which decides what they play, which steers the crawl, which shapes the candidates and the next model. That loop is the novel part of the problem.
- **Tiny personal labels.** The person has 1,688 dated purchases over 12 years, 1,478 of them single tracks (a DJ-style buyer), and 33 wishlist items. The listen log covers 5 days: 497 plays, 95% skipped, the source list recorded on 7. Most purchases happen outside the extension, so they are organic labels under Bandcamp's own exposure, not ours.

The question is not "which off-the-shelf recommender scores best". It is: **how should we frame, label, sample and model a recommendation problem we can only observe locally, through a budgeted, self-directed crawl, so that the person finds more music they keep?** Any lens is fair: graphs, random walks, GNNs, embeddings (text, audio, graph), transfer learning, Bayesian small-data methods, causal and exposure models, active learning, bandits, sequence models.

## The data now (2026-10-18, afternoon): read this before the older facts below

`ml/research/r2/LEAD-REVIEW.md` is binding for round 3; its table predates the overnight crawl, these numbers replace it.

- 36,206 fans with a page and 3.22 M fan-album edges over 486,280 albums.
- 49% of albums are held by one fan; 113,967 by 5 or more.
- **Dense core:** a 10-core of 34,962 fans × 60,661 albums with 2.27 M edges; a 5-core of 35,791 × 113,830.
- 19,233 buyer lists; label ids on 18% of albums.
- **The uniform holdout is 5,000 fans** (`data/holdout/holdout-2026-10-18-5000.csv`, pi 0.0345; the first 2,000 are inside it).
- Pages are recency-truncated: 56% of edges are from 2026, and 91% of fans have more than 100 items. Deeper pages before 2026-10-18 13:40 are mostly repeats (the crawler paged from `last_token`, fixed).
- The 20,000 fans added overnight were chosen by the ring crawler (around the person): train on them, compare only on known-pi populations.
- **One snapshot** is kept; earlier pins are prefixes of the live database (`ml/research/PINS.md`).
- **Compute:** Docker has 24 GB. `ml/bin/py` gets 3 GB; `ml/bin/py --heavy` gets 16 GB and one heavy slot at a time.

The older facts below describe the round-0 export and are history.

## Facts measured on the data (export of 2026-10-17)

Know these before you propose anything. Each is a reason a generic method fails here.

**The graph**
- 5,001 fans. 4,970 of them have exactly 20 page items: the 100-item pages started with round 0's crawl.
- 100,009 page edges over 72,067 keys, 75% of them tracks.
- The person is not one of the graph's fans: their collection lives in `storage`.
- Fans share a median of 13 items with the person, through buyer lists. On fans' own pages only 0.4 of 20 items are the person's.

**Degree**
- Among page keys the person does not own, 81.7% are known to one fan. That falls to 79.5% when tracks fold into albums and 54.7% at band level.
- 13,117 keys have degree 2 or more; 1,504 have degree 5 or more.

**Metadata from pages**
- `album_id` is filled on 2.2% of items, `label_id` on 0.7%, `genre_id` on 1.8%. `genre_id` has 15 values and one of them covers 94%.
- Tags exist for 756 releases (about 1%).
- Do not build on label or genre features from the old pages. The 100-item pages carry them; measure their coverage again there.

**Buyer lists**
- 3,280 lists cover 98.5% of the person's items: 437,857 memberships from 145,899 distinct buyers.
- They are capped at 1,000 buyers.
- They are stored undated in the export. Round 0 re-crawls them with every buyer's `mod_date`, the date they bought or added it.

**Time**
- Pages carry months only, and a page spans a median of 2 months. 88% of fan-task targets fall in the same month as the newest history item.
- The fine-grained clocks are the person's own purchase timestamps and the buyers' `mod_date`.

**Baselines on the old fan task** (1,031 test fans, about 4 targets each, album fold)

| Ranker | Recall@20 | Recall@100 |
| --- | --- | --- |
| Popularity | 1.2% [0.7, 1.7] | 3.9% |
| 3-step walk | 1.1% [0.6, 1.8] | 2.5% |

- At band level, popularity reaches 4.4% recall@20 against the walk's 0.8%.
- With 20 items a fan, the co-purchase structure barely exceeds popularity. Whether it exists at 100 items is round 0's first question.

## What runs today (the baseline to beat)

Spec `docs/specs/012-learned-recommendations/`, code in `src/recommend/learned.ts`.

- **Fold.** Tracks fold into albums; popularity is the sum of supporter totals.
- **Model.** A softmax ranker over 9 hand-built features (a 3-step walk, popularity, a co-follow term, own and neighbour mass on band, label and genre), trained at every Build on each fan's newest fifth predicted from their older items.
- **Split.** Fans split by a fixed hash; the person is always in training, so their figure is in-sample.
- **Labels mode** ranks labels the same way. **Fans** uses a hand-set closeness.

This protocol leaks through time, and it measures other fans rather than the person. Round 0 replaces it.

## The data you can use

All of it stays on this laptop. **Never paste dataset contents, ids or names into a web search or any external service.**

### 1. The person's local export

`ml/data/exports/bandpass-export-*.json`, loaded by `ml/lib/bpdata.py`.

- `storage`: every `chrome.storage.local` key.
  - `collection:<fanId>`: the person's owned and wishlisted keys, purchase times, follows, band ids.
  - `collectors:<key>`: buyer lists as fan ids.
  - `release:<key>`: release details with tracks, tags and labels.
  - `band:<id>`: discographies.
  - `heard:` and `seen:`: what was played and seen.
  - `metrics:`: actions.
  - `recommend:result:`: the last model output.
- `graph`: the IndexedDB stores: `fans` (page items `{key, month}`, newest first), `items`, `listen`, `follows`, `fetches`.
- Keys are `a<id>` (album) or `t<id>` (track).

### 2. The crawl database

`ml/data/crawl.db` (SQLite) holds every answer, raw with all its fields, in `responses(endpoint, key, params, fetched_at, status, outcome, body)`. Jobs are in `jobs`.

**Each round works on one pinned snapshot**, named in the round's context, so every agent and critic measures on the same data. Take your own snapshot only for exploration: `curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/snapshot -d '{}'`. Read snapshots with sqlite3, duckdb or pandas, never the live file.

### 3. Shared helpers

- `ml/lib/bpdata.py`: loading.
- `ml/lib/evalkit.py`: the evaluation protocol. Round 0 rebuilds it. Use it, and fix it in place if it is wrong.

## The endpoints, and what they return

One call each; `pages` follows the answer's own cursor.

| Endpoint | Params | Returns (raw, all fields kept) |
| --- | --- | --- |
| `collection_items` | `fan_id`, `older_than_token?` | 100 of a fan's purchases, newest first: `tralbum_type/id`, `album_id`, `band_id`, `band_name`, `item_title`, `item_art_id`, `also_collected_count`, `purchased` (date), `genre_id`, `label_id`/`label`, `featured_track`, `why`, price fields; plus `tracklists` |
| `wishlist_items` | same | the fan's wishlist, with `added` dates |
| `following_fans`, `followers` | `fan_id` | up to 100 fans: `fan_id`, `name`, `username`, `location`, `date_followed` |
| `following_bands` | `fan_id` | bands and labels followed, with `date_followed` |
| `collectors` | `tralbum_type`, `tralbum_id`, `token?` | a release's buyers, newest first, 500 a call: `fan_id`, `username`, `mod_date`, `why`, `fav_track_title`, `featured_track_id`; first page also up to 20 `reviews` (text) |
| `tralbum_details` | `band_id`, `tralbum_type`, `tralbum_id` | the release: title, artist, `album_id`, `release_date`, `label`/`label_id`, price, `tags[]`, `tracks[]`, `about`, `credits`, band `location` and `bio` |
| `band_details` | `band_id` | `name`, `bio`, `location`, `discography[]` (item, type, title, artist, art, `release_date`), `artists[]` for labels |
| `discover` | `tag_norm_names[]`, `slice` (`top`/`new`/`rand`), `category_id?`, `geoname_id?`, `time_facet_id?`, `cursor?` | 60 releases for a genre, tag or location: a sample from outside the ego graph |

**Asking** (returns `{"ids":[…]}`):

```
curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/jobs -d '[{"endpoint":"collectors","params":{"tralbum_type":"a","tralbum_id":123},"pages":2,"priority":5,"requester":"r1-crawl"}]'
```

- **Reading an answer:** `GET localhost:8787/api/jobs/<id>`; your own jobs: `GET /api/jobs?requester=<you>`. Every stored answer after an id, whoever asked: `GET /api/answers?after=<id>&limit=<n>` (200 by default, 500 at most). Once the Mac lets go of bodies the server holds (spec 006 slice E), an old answer's `body` is null and its detail says so; read a downloaded release instead (`node ml/crawler/release.mjs <folder>`).
- **Freshness:** an answer younger than `max_age_s` (default 7 days) is reused without a call.

**Round 0's shared crawl** is enqueued before any agent runs, about 3,000 calls:
- the person's own collection at 100 a page, their wishlist and follows;
- every buyer list of the person's items again, now with `mod_date`;
- 100-item pages for a fixed random 1,000 of the crawled fans;
- discover's random slice for 23 genres, the start of an out-of-ego reference sample.

**The crawl budget is the scarce resource.** About 3,600 calls an hour, shared.

- Each agent may enqueue up to **300 targeted calls per round** for probes.
- Larger crawls are proposals in your report: what, how many calls, the information it buys, and how you evaluated the strategy offline first.
- The synthesis decides and enqueues them. New data serves the *next* round's pinned snapshot.

## Steering from the person (2026-10-18): broaden beyond the person. Binding from now on; it supersedes the evidence standard's item 2.

The person says their own behaviour is introducing too much bias. They are one fan. Most of their purchases come from Bandcamp's feed, which shows recent releases from bands they follow. So recency, follow and owned-band signals look strong on the person for exposure reasons, not because they rank well. With about 10 to 16 carts a year, every interval on the person includes zero. From now on:

1. **The primary metric is a large fan holdout,** never the person.
   - The holdout is fans chosen at random, not by overlap with the person:
     - the `round0-pages100` hash sample (1,000);
     - the off-world design sample (800, inclusion probability logged);
     - the out-of-ego buyers (500);
     - the new `holdout` crawl: 2,000 fans drawn uniformly from the 125,843 buyers of the person's items, ids and inclusion probability in `ml/data/holdout/holdout-2026-10-18.csv`, enqueued 2026-10-18 at priority 1, about 35 minutes; until it lands, use an exploration snapshot and say how many of its fans it held.
   - Evaluate each fan's own dated purchases: cart origins grouped within 72 hours, as-of the cutoff, with the buckets and the reach ceiling as before.
   - Weight by inclusion probability where it is logged, and report the uniform-holdout and out-of-ego strata separately.
   - Use the person's protocol on many fans: thousands of carts instead of 16.
2. **The person is secondary and diagnostic.** Report the person's numbers beside the holdout, labelled "exposure-confounded: the person buys mostly from Bandcamp's feed". Never let them decide a verdict alone. A result that holds only on the person is not a result.
3. **Graph methods are back on the table.** Round 1's kills that rested on the person ("co-purchase does not beat popularity for the person", "every learned ranker is below popularity on the person", "the personal repeat ranker", "band affinity") are reopened on the holdout. Two facts point the other way:
   - Band-level co-purchase already beats popularity on fans, on new fans included (+3.11 to +3.96).
   - Denser data is arriving: whole buyer lists, second pages, and the background crawl's pages.

   Round 2 and 3 directions should:
   - test graph methods on the holdout with denser data: RP3 and EASE at band and label level, personalized PageRank with design weights, LightGCN or a heterogeneous GNN, graph plus popularity hybrids;
   - check whether graph signal grows with density, which links back to the density steer.
4. **Confounds to report.** For any recency or follow signal, check it on fans whose purchases are not feed-driven, and say how you checked. Bandcamp's own feed and release-day pushes shape every fan's purchases, not just the person's.
5. **Synthesis 2 re-ranks round 1 and round 2 under this standard.** Hypotheses ranked first on the person's carts (feed-mix, the popularity retirement of 012) are re-scored on the holdout before round 3 builds on them.

## Steering from the person (2026-10-18): a random holdout is the primary comparison; the time cutoff confirms. Binding from Synthesis 2; it supersedes the evidence standard's item 1 for model comparison.

The global time cutoff makes the data too scarce, and its ordering is weaker than it looks:
- **Discovery is not purchase.** Fans, the person included, wishlist over weeks and buy in batches, so "bought after T" is a noisy proxy for when interest formed.
- **It favours timing over taste.** Under the cutoff, recency and popularity gain from release cycles and Bandcamp's own pushes, and graph methods are judged on timing they do not model.
- **Most of the data goes unused.** Most fans contribute few or no cases.

From now on:

1. **Primary comparison: a random holdout.**
   - On the fan holdout (random fans; see "broaden beyond the person"), hide a random 20% of each fan's items, at least 2 per fan.
   - Remove the fan's held-out edges from everything: graph, popularity, buyer lists. The rest of the graph is as of today.
   - Every fan with enough items counts, and every item they own.
   - Report recall@20 and @100, nDCG@20, the reach ceiling, and paired intervals against the best baseline.
2. **The time cutoff confirms.**
   - Use it for each round's finalists, and for methods whose value is timing (new releases, supply, recency).
   - A finalist that collapses under the cutoff is flagged, not shipped.
3. **Agreement between the two protocols.** For each round's main comparison, run both protocols on a common subset and report Kendall's τ between their model orderings.
   - If they agree, the relaxation is safe for comparison.
   - If they diverge, say which models move, and why.
4. **Discovery time where it can be had.**
   - Where wishlists are crawled (`wishlist_items` gives `added`), the label is "wishlisted or bought", and discovery time is the earliest of wishlist-added and purchase.
   - A targeted wishlist crawl for holdout fans is worth proposing for this, even though wishlists do not pay for density.
5. **Unchanged:**
   - the chance and shuffled-graph controls;
   - fan-level separation: a held-out fan's own edges never reach their own targets;
   - the locked bucket, opened once;
   - the person, secondary.

**Report change, not levels (the person, 2026-10-18).** Optimistic absolute numbers are acceptable. What decides is:
- the **paired difference** against the best baseline;
- the **elasticity**: how the difference moves per added crawl call, per unit of density, per extra item a fan has, and per added data source.

Lead every result with the delta and its interval; give absolute levels as context only.

**Synthesis 2 re-scores** round 1 and 2's front-runners under both protocols and reports their agreement before round 3 builds on either.

## Steering from the person (2026-10-18): branch out around the person, for density. Binding for every crawl plan.

The goal of the crawl is a **dense dataset around the person's neighbourhood**, growing outward ring by ring. It is not a sample of Bandcamp. Most activity on Bandcamp is irrelevant to the person. Discover is strongly popularity-biased: keep the existing out-of-ego sample as a small control, and spend no new budget on discover-led crawling.

**Grow outward through co-purchase.**
- From the person's items, to their buyers.
- From those buyers' purchases (the second ring), to *those* releases' buyers.
- Then to the fans who recur across them.

**Prefer calls that close loops among nodes already held.**
- A fan who bought several releases already in the graph.
- A release bought by several fans already in the graph.

New leaves count for less.

**Measure every crawl plan by density gained per call:**
- the size of the k-core;
- edges per node;
- the share of degree-1 items;
- loops through the person's region.

Also measure the holdout's reach. The uniform `holdout` sample of the person's buyers is "around the person" and stays.

## Who owns the person's three steers (binding from round 1)

From round 2, the crawl direction (`r2-crawl-clean`) owns them, and so on for each later round's crawl direction.

Round 1's crawl direction delivered only part of them:
- its crawler lives in `r1/crawl/policy/run.py`, has known bugs, and its replay tested a different rule;
- density went untested for lack of power.

Round 2 must fix the crawler and move it to `ml/policies/<name>/run.py`, and test density on the 100-item universe.

Round 1's **crawl** direction (`r1-crawl`) owned all three steers below. Its report must answer each one. Its critics check that it does, and treat a missing answer as a major issue:

1. **The density reward.** A per-fan reward, learned or hand-set, that steers the crawl toward a denser graph around the person. Its density curves and its effect on the person's holdout are measured in the replay, against today's policy at equal budget.
2. **The limits.** At least one experiment that changes a current limit (whole collections, whole buyer lists, the per-list fan count, the close-fan bar), measured per call.
3. **The background crawler.** A first runnable `ml/policies/<name>/run.py` that follows the contract, even if rough, with its replay curve. Round 2 improves it.

The other directions say in one line whether their findings change what the crawler should fetch. For example, supply's discographies and content's tags.

## Steering from the person (2026-10-17): sample for density, not coverage

The person asks for this to be a research priority, starting with the crawl replay in round 0 and every crawl direction after it.

**Don't fetch everything. Crawl toward a denser graph.** With 80% of items known to one fan, the graph is mostly leaves. Treat sampling as compiling a dense subgraph where co-purchase signal exists, around the person's taste:

- **A reward for each frontier fan**, estimated before fetching them from signals we already hold:
  - buyer-list memberships (how many of the person's items they bought);
  - `mod_date` recency;
  - `also_collected_count` of what they bought;
  - follow edges into the graph;
  - overlap with the current dense core.

  The reward predicts how much the fan's page would densify the graph: new edges among nodes we already have, rather than new leaves. Crawl greedily or as a bandit on that reward, and learn the reward from each answer as the crawl goes.
- **Measure density directly**, in the replay simulator, as curves against calls:
  - the size of the k-core (degree 2, 3 and 5);
  - edges per node;
  - the share of degree-1 items;
  - triangles or 4-cycles through the person's items.

  Also measure its downstream effect on the person's holdout. Density that does not move the person's ranking is not the goal.
- **Compare against today's policy** (overlap-first breadth), uniform frontier, and exploration-share mixes, at equal call budgets.
- **Literature to start from:**
  - focused and adaptive crawling;
  - densest-subgraph and k-core discovery under a query budget;
  - respondent-driven and adaptive sampling;
  - active learning of graph structure;
  - link-prediction-guided crawling.
- **Ask, too:** is the dense region we can afford the right one for the person, or does density pull the crawl toward the popular centre?

## Steering from the person (2026-10-17): the extension's limits are up for experiment

The limits the shipped crawl uses are choices, not facts. Experiment with changing them. That includes fetching **a fan's whole collection** or **a release's whole buyer list**: the `pages` parameter follows the cursor as far as you ask. Measure what each change buys per call (density, reach, the person's holdout), and propose new values with that evidence. The current limits (`src/scheduler/config.ts`, `src/recommend/pass.ts`, `src/recommend/learned.ts`):

| What | Today |
| --- | --- |
| A fan's collection | the first page only: 100 items (was 20 until 2026-10-14); the person's own collection is read in full weekly |
| A release's buyer list | 1 page (500 buyers) in the extension's pass; 2 pages (1,000) in round 0's seed crawl; lists are newest first |
| Fans fetched per buyer list of the person's items | 15 at Normal (5 at Light, 30 at Wide), ranked by how many of the person's items they bought |
| Fans in the graph | 5,000 at Normal (1,000 Light, 15,000 Wide); over the cap, the least overlapping go first |
| Close fan | 3 or more shared items (2 at Wide); only close fans have their follow lists read (up to 100 ids) |
| Exploration fans | a fifth of the cap, one page call in five, from buyers the per-item limit left out |
| Refresh | a close fan's page after 7 days, others after 30, a private or failed one after 90 |
| Band discographies | 300 calls a day, the newest 20 releases kept per band |
| The learned model | a fan qualifies with 8 or more page albums (4 labels); targets are the newest fifth (at most 10); 400, 1,000 or 3,000 candidates when training, scoring or serving; at most 30 albums a band from the band term; the person's targets are the last 90 days |

Full lists are cheap to sample: 2,000 buyers is 4 calls, and a fan with 1,500 items is 15. Use your 300 targeted calls to measure on a sample. Propose a full-scale change as a crawl proposal, with the curve that justifies it.

## Steering from the person (2026-10-17): a background crawler as a deliverable

The research should leave behind a crawler the person can run in the background for weeks before the next research cycle. It should grow the dataset where the rounds showed it pays, instead of a fixed seed list.

**Who builds it.** Crawl directions build it, and synthesis tracks it:

- Round 1 and 2 crawl agents ship their best policy as a runnable module.
- Round 3 hardens the winner.
- The final report names the policy to run, its expected calls per day, and what the data should look like after two, four and eight weeks.

**The contract,** so any policy plugs in the same way:

- `ml/policies/<name>/run.py` runs in Docker (`ml/bin/py policies/<name>/run.py`) as a long-running loop. It:
  - reads the newest snapshot, or its own state;
  - scores the frontier with its reward;
  - keeps the queue fed: at most a few hundred of its jobs waiting at a time, priority 1, requester `bg-<name>`, so research and person jobs always go first.
- It persists its state under `ml/data/policies/<name>/`, so a restart resumes rather than starting over.
- It logs every fetch's inclusion reason: the parent fan or item, the reward, and the rank. That makes design-based weighting possible later.
- It has a daily call ceiling, and it stops cleanly when `ml/data/policies/<name>/STOP` exists.
- It refreshes what goes stale by the windows it chooses and says why.
- It ships with a replay curve from the simulator: its metric per 100 calls against today's overlap-first policy at equal budget. A policy without that curve does not run.

## Compute

`ml/bin/py <script.py>` runs Python 3.12 in the `bandpass-ml` Docker image, CPU only. It has:

- torch, numpy, pandas, pyarrow, duckdb, scipy, scikit-learn, networkx, implicit, lightgbm, sentence-transformers, torch_geometric and matplotlib.

Where things live inside the container:

- `ml/` is mounted at `/work`.
- Downloaded models persist in a cache volume.
- The crawl service is `http://host.docker.internal:8787`.

Prototype small first. Heavy training that needs a GPU is out of scope for now; size it instead.

## The evidence standard

From round 0 on, every number obeys all of this, or it is reported as "untested".

1. **As-of graph at a global cutoff T.**
   - Only edges dated before T exist: page items by `purchased`, buyer memberships by `mod_date`, wishlist entries by `added`.
   - Popularity is counted in-sample before T, never from current totals.
   - Remove the fans whose only path into the graph is an item dated after T.
   - A fan never reaches its own targets through itself.
2. **The person first.** The primary metric is the person's own **rolling-origin holdout**: at least 6 cutoffs over their dated purchases, predicting the next 90 days from what came before.
   - Remove the held-out items' buyer lists, and the fans selected only through them.
   - Report it at the track, album, band and label unit separately, since the person buys tracks.
   - Purchases after Bandpass's recommendations shipped (2026-09-11) may have been caused by it; report them separately.
   - The fan task (other fans' purchases after T) is secondary.
3. **Three buckets.** Fans split by a fixed hash into train, validation and a **locked** bucket.
   - The rounds use validation only. The locked bucket is opened once, in the final report.
   - The person's holdout is never trained on.
4. **Strong baselines with an equal tuning budget.**
   - Popularity at album and at band level.
   - Tuned RP3β; EASE^R (on the degree-2 or higher core); the shipped 012 ranker.
   - Beat the best of them, not the weakest.
5. **Paired differences.** Report the paired bootstrap interval of the *difference* against the best baseline, over fans and over cutoffs. An interval that includes zero is no effect.
6. **The reach ceiling.** Next to every result, report the share of targets in the candidate set: the recall a perfect ordering would get. It tells whether crawling or modelling is the bottleneck.
7. **Controls.**
   - Chance: shuffled data scores at chance.
   - Negative: the person's own items with no walk.
   - A frozen reference candidate universe when comparing crawl policies.
8. **Transfer.** When a direction is tuned on the fan task, report whether its ranking of variants agrees with the person's holdout (Kendall's τ). If it does not, the fan task is not evidence.

## The loop, and what is not logged yet

- **Name the channel.** Every direction says which loop channel it touches and how it is evaluated without data that loop produced:
  - ranker → exposure → plays → crawl seeds;
  - crawl → graph → candidates → metric.
- **Not logged today:** impressions with their position and the ranker's version, display propensities (serving is deterministic), and randomised slots. Without them no off-policy estimate is possible later.
- **What is logged:** plays with the list they started from, and wishlist and cart adds after a play (the per-source metrics). That table is confounded by the person's choice of tab and position: use it for monitoring, not comparison.
- **Online tests are slow on one person.** At about 65 plays a week:
  - team-draft interleaving needs about 200 sessions with a credited play to detect a 60/40 preference;
  - early-skip rate (base rate near 50%) needs about 390 plays per arm for a 10-point change;
  - wishlist after play (near 3%) needs about 2,500.
  - So the research ends in a short, pre-registered list of online tests, not in an offline winner.

## How to work

- **Your folder.** Write everything to `ml/research/r<round>/<your-slug>/`:
  - `notes.md`: running notes, papers read, what you tried.
  - `prereg.md`: your hypotheses and kill criteria, written **before** you run the experiment that tests them.
  - code.
  - `report.md`.
  - Touch nothing outside it except `ml/lib/` fixes, which you must mention.
- **Status on the dashboard.** At start, at milestones and at the end:

  ```
  curl -s -X POST -H 'Content-Type: application/json' localhost:8787/api/agents -d '{"id":"<your id>","name":"<short name>","round":<n>,"direction":"<one line>","state":"running|finished|failed","message":"<one or two sentences>"}'
  ```

- **Literature.** Use web search to read papers and reference implementations, and cite what you rely on. Prefer methods with evidence on sparse, partially observed or sampled graphs and on small data.

## The report you hand back

1. **One or two directions you would bet on.** For each:
   - **Claim:** the hypothesis in one sentence.
   - **Lens:** label, objective and mathematical view.
   - **Unit:** track, album, band or label.
   - **Loop channel:** which one it touches.
   - **Why it should work here:** given partial, biased, budgeted observation.
   - **Evidence:** the evaluation population and every number, with the evidence standard's items, the reach ceiling and transfer to the person.
2. **The pre-registered kill criterion and the cheapest proof of concept:** steps, data, calls, compute.
3. **What to crawl and why:** a strategy evaluated offline by replay first, with expected calls and the information it buys.
4. **The strongest objection to your own idea,** and your answer.
