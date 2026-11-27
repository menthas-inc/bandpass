# Where production is (phase 1)

Read from the code on 2026-11-27. The algorithms half is below; the jobs half (clocks, inputs, outputs) and one traced
example per surface are still to write.

## The short answer

- **Two places run models.** The browser, on a graph of about 5,000 fans it reads itself, at each Build. The server,
  on the crawl of about 200,000 fans: two things nightly, one on request.
- **Both main lists are two-stage.** Candidates first, a learned ranker second. The browser's second stage is nine
  weights; the server's is LightGBM over 21 features and three candidate sources.
- **The store's 2.4.0 has none of this.** The tag carries spec 010's model (the walk plus band, label and tag
  profiles; no `learned.ts`). Everything below is the unreleased development build and the sideloaded phone.

## Model to feature

```mermaid
flowchart LR
  subgraph B["In the browser, at each Build (graph of ~5,000 fans)"]
    b1["Learned ranker fused with walk<br/>candidates, 9 features, linear, RRF"] --> f1["Albums tab"]
    b2["Co-purchase walk (RP3)<br/>own bands removed, penalty 0.2"] --> f2["New to me"]
    b3["Learned ranker for labels<br/>6 features, linear"] --> f3["Labels tab"]
    b4["Profile closeness<br/>shared bands, labels, tags"] --> f4["Fans tab"]
    b5["Walk over buyer lists<br/>no fan pages, no training"] --> f5["Feed order: Fans like you"]
    b6["One-seed walk, small graph<br/>reads up to 20 of the seed's buyers"] --> f6["Like this, not connected"]
  end
  subgraph S["On the server (crawl of ~200,000 fans)"]
    s1["Two-stage ranker, nightly<br/>walk + EASE + new, then LightGBM"] --> g1["Local tab (web dev build)<br/>For you (phone)"]
    s2["Scene tree, nightly<br/>Leiden communities, three levels"] --> g2["Your scenes sort<br/>fan, band and label pages"]
    s3["One-seed walk, on request<br/>whole archive, nightly index"] --> g3["Like this, connected<br/>web and phone"]
  end
```

## Each model in two lines

| Model | Runs | Stage 1: candidates | Stage 2: order | Code |
| --- | --- | --- | --- | --- |
| **Albums** (012 fixed + 014) | Browser, each Build | Everything the walk reaches, plus albums of the fan's own bands and of the bands with most walk mass; the top 3,000 by a fixed prior | A linear ranker (softmax loss, shrunk to a prior) on 9 features: walk, popularity, social, own and neighbour band, label, genre. Then RRF with the walk (k 10, walk at half weight, penalty 0.25) | `src/recommend/learned.ts` |
| **New to me** (014) | Browser | The walk (alpha 0.5, penalty 0.2) | Its own score, the fan's bands removed. No learning | `learned.ts` (`newToMe`) |
| **Labels** (012) | Browser | The same walk at label level | Linear ranker, 6 features | `learned.ts` |
| **Fans** (010) | Browser | Fans in the graph | Dot product of two bags of bands, labels and tags, over the root of the fan's collection size | `src/recommend/profile.ts` |
| **Fans like you** (009 slice 0) | Browser, in the feed tab | The feed's stories | The 009 walk over the person's items and their buyer lists | `src/recommend/slice0.ts` |
| **Nightly ranker** (015, 006, 021) | Server, nightly; trained Sundays | Walk top 300, EASE top 300 (on the 20,000 most-held albums), new releases (200 most bought in 14 days, plus every new one from an owned band) | LightGBM LambdaRank on 21 features, labels are purchases in the next 30 days. Served only if it beats BLEND on validation fans, else BLEND | `ml/local/recs.py` |
| **Scene tree** (016, 017) | Server, nightly | Albums with 5+ buyers, clustered by Leiden at three nested levels | P(broad) P(mid given broad) P(niche given mid) P(album given niche), the fan's counts smoothed to the population's. Used as a sort order, not a list | `ml/research/lead/scenes/scenes.py` |
| **Like this, server** (020) | Server, at ask time | The seed's buyers (the newest 2,000 at most) | What else they bought: each purchase weighted exp(-age / 365 days), normalised per fan, divided by the album's buyers to the power 0.2 | `server/like.mjs`, index by `ml/dataset/like_index.py` |
| **Like this, browser** (019) | Browser | The seed's buyers in the small graph, after reading up to 20 of them | The same one-seed walk | `learned.ts` (`walkFrom`), `src/recommend/likeRead.ts` |

Not a model: **the lead track** (014). A recommended album starts on the track most bought on its own, then the
featured track, then track 1 (`src/recommend/wiring.ts` `leadTrack`).

## What this means for round 2

- The model to beat is the nightly ranker, and a new model has two places to enter it: as a fourth candidate source,
  or as features of the second stage.
- A larger model can only live on the server. The browser's lists stay as they are unless a round 2 result is small
  enough to ship there.
- Radio has no model yet. The scene tree is the only thing that knows scenes, and it scores albums, not tracks.
