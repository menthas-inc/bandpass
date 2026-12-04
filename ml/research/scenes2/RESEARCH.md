# Scenes, second iteration: what is out there (2026-12-04)

Prework for the person's ask of 2026-12-04: a few (< 10) named, stable music scenes, for two uses: filtering or
sorting another fan's collection by what is close to *my* scenes, and a radio that stays in one scene. Three web
research passes (clustering methods; stability, naming and evaluation; multi-interest users and radio), with the two
load-bearing papers re-read in full. "Inference" marks a reading of ours, not a source's statement.

## What we have already (from this repo)

- **Scenes v1** (`lead/scenes/RESULT.md`, specs 016, 017): Leiden on a 25-nearest album graph over buyer sets
  (albums with 5+ buyers, 178,001 on dataset v4), three nested levels: 2,534 niche, 322 mid, **96 broad, and it would
  not coarsen further** at any resolution tried. Fans as P(broad) P(mid | broad) P(niche | mid). Forward in time the
  tree beat any one level (recall@100 5.14 against niche 4.56, broad 2.58). In the ranker: no gain (N3). On the person
  the communities were coherent by label (house, minimal, dub techno; UK bass; Warp, Ninja Tune, Gondwana; edits).
  **Never named, never stable**: the night re-runs Leiden from scratch each time (only the resolutions are carried,
  `ml/jobs/night.py` CARRIED), so community 12 tonight is not community 12 tomorrow. The step costs 27 minutes a night.
  The web stopped asking for it on 2026-12-03 (026 replaced Your scenes with Your taste); `/scenes` is still served.
- **The candidate model** (spec 025): 64-dimension album vectors from id + band + label + genre, a transformer over a
  fan's purchases for the fan vector; nightly `vectors.db` holds a unit vector for every album the night can embed: its
  own id where the week's model has one (5+ buyers at training), else band, label and genre alone (`ml/jobs/cg.py`
  184 to 199: every such album of one band gets the same vector), plus the fans' vectors and each id-bearing album's 100
  nearest. The vectors change only when the weekly model does; night over night they are the same weights. The towers already support several fan vectors (`Towers(k > 1)`,
  `ml/cg/model.py`); never trained with k > 1.
- **Your taste** (026) already sorts a stranger's page by *my* taste: AUC inside the list 0.765 against 0.684 for the
  page's own order and 0.447 for popularity (`v2-models/s2-taste-sort`). Its harness is the ready-made yardstick for
  "close to my scenes".
- **Metadata** (release v22's own stats): Bandcamp's genre (band-level) on 92% of albums, but "one value dominates;
  near useless" (the dataset card, `ml/dataset/card.py`); a label on 12%; tags on 6.6% of albums and 17.7% of albums
  with 5+ buyers (`album_tags_share`, `album5_tags_share`). Names for scenes have to come from labels, bands and tags. Names of albums, bands and labels are in the crawl's answers.
- **Listening**: only for listed fans (the server's `listen` table). Radio v0 was planned as phase 4 of round 2
  (`v2-models/PLAN.md`) and decision D3 (radio early) still waits on the person.

## Industry practice

- **Nobody serves fewer than ten global clusters.** The documented systems cluster finely and pick a few per user.
  Spotify's genre system (Every Noise at Once): about 6,000 hand-tuned genres, many named by place ("aarhus indie");
  algorithm unpublished. https://artists.spotify.com/blog/how-spotify-discovers-the-genres-of-tomorrow,
  https://en.wikipedia.org/wiki/Every_Noise_at_Once. Discogs: genres, then styles, curated by hand, the style list kept
  short on purpose. https://support.discogs.com/hc/articles/360005055213-Database-Guidelines-9-Genres-Styles
- **Deezer Daily Mix** (re-read in full): a graph of similar artists, a Louvain-inspired community detection,
  "approximately 5,000 existing artist clusters"; five personalised mixes of fifty tracks a day; an LLM writes five
  candidate captions per cluster, titles at most 16 characters, all clusters in under 15 minutes for about $1. The
  +24.9% adoption in their A/B came from descriptive captions with the mixes unchanged; two of five languages failed the
  quality check. https://arxiv.org/abs/2606.22460
- **Spotify Daily Mix**: "clustering technology to identify distinct subgroupings" of a user's listening, up to six
  mixes, ordered by how much listening each represents; no internals.
  https://newsroom.spotify.com/2018-05-18/how-your-daily-mix-just-gets-you/
- **Pinterest PinnerSage** (re-read in full): Ward clustering of each user's last 90 days of actions on fixed
  embeddings, a merge threshold decides how many; each cluster kept as its **medoid** (a real item, cached, 75% cheaper
  than centroids); importance a decayed count, lambda 0.01; three medoids sampled a request; an item scored by its max
  cosine to any medoid. Offline +110% relevance over a last-pin baseline against +28% for a single decayed average.
  https://arxiv.org/abs/2007.03634
- **Twitter SimClusters**: communities found from scratch once; afterwards each update starts from the current
  assignment. https://venusatuluri.github.io/KDD_SimClusters_paper.pdf

## Methods

- **Few clusters from many**: spherical k-means on normalised vectors is the cheap way to any k and warm-starts from
  yesterday's centroids (https://www.cs.utexas.edu/~dml/datamining/spkmeans.html). Ward is O(n^2): run it on a few
  thousand fine clusters, then cut the tree at k < 10 (inference). Leiden at low resolution tends to give one or two
  catch-all blobs (inference; consistent with v1 stopping at 96). Leiden over Louvain for connected communities
  (https://arxiv.org/abs/1810.08473).
- **Popularity bias**: in music embeddings items lie on "spikes" through the origin; a vector's norm is its popularity
  inside its community; cosine treats a community evenly, the dot product favours hits. High-norm items keep over 80%
  of their 500 nearest after a year, low-norm ones churn (Deezer, https://arxiv.org/abs/2307.01212). So: cluster on
  unit vectors, anchor identities on high-norm albums, and check each scene's popularity spread.
- **Multi-interest users**: PinnerSage needs no training. MIND, ComiRec and mixture-of-tastes need training and gain
  10 to 25% offline (ComiRec-SA Recall@50 on Amazon Books 8.47 against 7.31 for a single vector;
  https://arxiv.org/abs/2005.09347). Max over interests is the usual score; a weighted sum lets the main interest drown
  a small real one (inference).
- **Stability**: warm start (SimClusters); Procrustes alignment between retrains, fitted on anchors
  (https://arxiv.org/abs/1605.09096); match runs one to one by member overlap (Hungarian); per-cluster best-match
  Jaccard as the measure, with Hennig's reading: 0.5 or below dissolved, 0.75 or above stable, 0.85 highly stable
  (https://search.r-project.org/CRAN/refmans/fpc/html/clusterboot.html). Whole-partition ARI hides one scene collapsing.
- **Naming**: log-odds with an informative prior ("Fightin' Words") for sparse tags, c-TF-IDF otherwise
  (https://arxiv.org/abs/2203.05794); an LLM given in-cluster and contrastive examples (Clio: 94% recovery of known
  categories, https://arxiv.org/abs/2412.13678). A genre word plus one modifier (place, era, label) is the shape names
  take in practice (Every Noise; inference for what listeners prefer: no study found).
- **One judge**: the intrusion test (five members and one intruder from another cluster; chance 1 in 6; Chang et al.
  2009, https://papers.nips.cc/paper_files/paper/2009/file/f92586a25bb3145facd64ab20fd554ff-Paper.pdf). Better
  likelihood did not bring more interpretable topics there. Automatic coherence (NPMI) correlates only 0.4 to 0.7 with
  people (https://arxiv.org/abs/2305.12152). Must-link and cannot-link feedback helps on average but a random set hurts
  38 to 87% of the time (https://web.cs.ucdavis.edu/~davidson/Publications/ecml06-difficulty.pdf): keep the person's
  answers local to a scene and re-check them after each retrain.
- **Radio from purchases only**: the Million Playlist challenge's winners were candidate kNN or factorisation plus a
  re-rank (best R-precision 0.224); random seed tracks beat the first tracks (0.372 against 0.203) because neighbours
  share artist and album (https://arxiv.org/abs/1810.01520). Order matters little
  (https://arxiv.org/abs/1807.04690). A re-rank that keeps the list's spread close to the seed's raised hit rate 28% on
  artist coherence (https://web-ainf.aau.at/pub/jannach/files/Conference_RecSys2015_2.pdf). Anchor every pick to the
  station, not to the last track, or a chain of nearest neighbours drifts (inference). Pixie's multi-seed walk rewards
  items reached from several seeds (https://arxiv.org/abs/1711.07601).
