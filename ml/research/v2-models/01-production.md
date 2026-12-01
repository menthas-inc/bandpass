# Where production is (phase 1)

The algorithms half was read from the code on 2026-11-27, before specs 022 and 023 changed where things run; the jobs
half (clocks, inputs, outputs) on 2026-12-01, and its first lines say how to read the older half. One traced example
per surface is still to write.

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

## Jobs

Read from the code on 2026-12-01, after spec 022's slice D and spec 023. Since then the server builds nothing: it
asks, Modal builds, the server takes and serves. The browser trains nothing. Where the sections above say "on the
server, nightly" read "on Modal, served by the server", and the browser's Albums, Labels, Fans and New to me rows are
gone (023).

```mermaid
flowchart LR
  subgraph MAC["The Mac, under launchd"]
    planner["Planner, ring1<br/>every 5 min"]
    listed["Listed fans' pages<br/>every 6 h"]
    crawl["Crawl service<br/>always on"]
    upload["Upload<br/>every 5 min"]
    agree["Ledger check<br/>daily"]
    snap["Snapshot<br/>04:00 local"]
    crawldb[("crawl.db")]
    snaps[("snapshots")]
  end
  subgraph DEV["Browser and phone"]
    fetcher["Research fetcher<br/>dev build, research profile"]
    pass["Collection pass<br/>a call every 5 s"]
    extdb[("Extension storage<br/>graph, buyer lists")]
    sync["Device sync<br/>on page load and marks"]
    lists["For you, Your scenes, Like this"]
  end
  subgraph SRV["The server, Railway"]
    archive[("archive.db")]
    seal["Seal<br/>every minute"]
    scrub["Scrub<br/>each file in 30 days"]
    ask["Ask<br/>08:50 UTC"]
    take["Take<br/>every minute"]
    sweep["Sweep<br/>daily"]
    statedb[("state.db")]
    served[("Volume<br/>recs, scenes, like")]
  end
  subgraph R2["Cloudflare R2"]
    r2a[("bandpass-archive")]
    r2w[("bandpass-work")]
    r2r[("bandpass-releases")]
  end
  subgraph MODAL["Modal"]
    night["Night<br/>09:00 UTC"]
    train["Train<br/>Sunday 11:30 UTC"]
    keep[("Volume bandpass-keep")]
  end
  planner -->|jobs| crawl
  listed -->|jobs| crawl
  crawl -->|next job| fetcher
  fetcher -->|answers| crawl
  crawl --> crawldb
  crawldb -->|new answers| planner
  crawldb --> snap --> snaps
  crawldb --> upload --> archive
  archive --> seal --> r2a
  r2a --> scrub
  archive --> scrub --> statedb
  statedb -->|figure| agree
  statedb -->|listed fans| listed
  statedb -->|fans| ask --> r2w
  r2a --> night
  r2w -->|ask, model, state| night
  keep --> night --> keep
  night -->|release| r2r
  night -->|lists, scenes, index| r2w
  keep -->|release| train -->|model| r2w
  r2w --> take --> served
  take --> statedb
  sweep --> r2w
  sweep --> r2r
  served --> lists
  sync --> statedb
  pass --> extdb
```

| Job | Runs on | Clock | Reads | Writes | Who reads the output | Source |
| --- | --- | --- | --- | --- | --- | --- |
| **Crawl service** | Mac, launchd `com.bandpass.crawl`, kept alive | Always on. One call at a time, a call a second at the start, 15% faster after 15 quiet minutes, a 30 minute pause on trouble | Jobs from the planner, the listed-fans task and agents; answers from the research fetcher (the dev extension in the research Chrome profile, which asks `/api/next`) | `ml/data/crawl.db`: `responses`, `jobs`, `calls` | Planner, upload, snapshot, the dashboard at `127.0.0.1:8787` | `ml/service/install.sh:43`, `ml/crawler/server.mjs:142`, `ml/crawler/rate.mjs:17` |
| **Planner (ring1)** | Mac, launchd `com.bandpass.ring1`, in the research Docker image | A cycle every 300 s. On the first cycle of a new date (the container's clock) it reads the person's newest export and copies its state | `GET /api/answers` after its last id, `/api/policy`, its own waiting jobs | Jobs as `bg-ring1` (1,000 waiting at most, priority -1); `ml/data/policies/ring1/state.pkl`, `state.prev.pkl`, `log.csv` | The crawl service's queue; the dashboard | `ml/service/install.sh:45`, `ml/policies/ring1/run.py:416` |
| **Listed fans' pages** | Mac, inside the crawl service | 60 s after start, then every 6 hours. Each ask is good for a day, so a fan costs two calls a day | `GET /crawl/fans` on the server (25 fans at most) | Jobs as `listed`, priority 50: the first page of each fan's collection and wishlist | The night, through the archive: a listed fan's history | `ml/crawler/listed.mjs:42`, `ml/crawler/server.mjs:37` |
| **Upload** | Mac, inside the crawl service | Batch after batch while 500 answers wait, else every 5 minutes. Retries from 30 s to 15 minutes | `crawl.db`, read-only | `POST /crawl/responses` into the server's `archive.db`; the ledger `ml/data/upload.db` | Seal, scrub, ledger check | `ml/crawler/upload.mjs:129`, `ml/crawler/server.mjs:32` |
| **Ledger check** | Mac, inside the crawl service | Looks every minute; asks hourly until the figures agree, then every 24 hours | `GET /crawl/status` (the scrub's figure), `upload.db` | Nothing on disk: one line of state for the dashboard | The dashboard's upload panel | `ml/crawler/upload.mjs:194`, `ml/crawler/server.mjs:34` |
| **Mac night (snapshot only)** | Mac, launchd `com.bandpass.nightly` | 04:00 every day, the Mac's local time | `crawl.db` | `ml/data/snapshots/crawl-*.db`, the newest kept, older ones removed once checked as prefixes | The planner's one-time seed, research on the Mac, the queue's only local backup | `ml/service/install.sh:57`, `ml/service/nightly.sh:20` |
| **Seal** | Server | Every 60 s, one file of 1,000 answers once it is whole | `archive.db` | `bandpass-archive`: `v1/cNNNNNN.db` and its `.json` list | Modal's night, scrub, a restore | `server/main.mjs:244`, `server/seal.mjs:146` |
| **Scrub** | Server | Every 60 s, one file when one is due: never read first, then one found wrong a day ago, then the longest unread, so each is read again within 30 days. 30 minutes off after a failure | A file and its list from `bandpass-archive`; the same ids in `archive.db` | Table `scrub` in `state.db` | `GET /night` (the nights page), `GET /crawl/status` (the Mac's ledger check) | `server/main.mjs:243`, `server/scrub.mjs:50` |
| **Ask** | Server, only with `BANDPASS_JOBS=serve` and both buckets set | Looks every 60 s; writes between 08:50 and 09:00 UTC, once a day for the night, and on Sundays (UTC) for the training too | The archive bucket's lists up to the last whole file; the listed fans in `state.db`; release numbers used | `bandpass-work`: `asks/night.json`, `asks/train.json`; a row in `run` | Modal's night and training, and the take | `server/ask.mjs:9`, `server/ask.mjs:20`, `server/main.mjs:253` |
| **Take** | Server, same condition | Every 60 s for a run asked under 8 hours ago, hourly up to 24 hours | `bandpass-work`: `runs/<id>/lists`, `scenes`, `like`, `progress.json`, `report.json` | `/data/taken/<kind>/<run>/`, and the links `recs`, `scenes`, `like` swapped to it; `/data/night/modal/` (`latest.json`, `history.jsonl`, `progress.json`); `run.outcome` and `job_run` in `state.db` | `GET /recs`: For you on the web (dev build) and the phone. `GET /scenes`: Your scenes on the web (dev build). `POST /like`: Like this on both. `GET /night`: the nights page on the Mac | `server/take.mjs:59`, `server/main.mjs:104`, `server/main.mjs:143` |
| **Sweep** | Server, inside the take | At the first take after a start, then 24 hours after the last. No wall clock | Listings of `bandpass-work` and `bandpass-releases` | Deletes runs and models past 60 days (never the newest two of a kind), logs past 30 days, files of unlisted fans; releases other than the two newest and the Sunday ones | Nobody | `server/take.mjs:70`, `server/take.mjs:204` |
| **Volume backups** | Railway | Not in the repo (Railway's dashboard; `docs/specs/006-server/impl-spec.md:17` says daily, weekly and monthly) | The server's volume | Railway's own backups | A restore, by hand | not in the repo |
| **Night** | Modal, app `bandpass-jobs`, 2 to 16 cores, 16 to 32 GB, 6 hour limit, one retry | Cron `0 9 * * *`. No time zone is passed, so Modal's default, UTC. Does nothing without an ask under 2 hours old | `asks/night.json`; `bandpass-archive` `v1/`, synced to the volume; the volume's dataset parts and last releases; `models/current.json` with its pair, and `state/` (the scenes' carried files) from `bandpass-work` | Steps build, predict, scenes, like. `bandpass-releases`: `v<N>/`. `bandpass-work`: `runs/<id>/` (lists and scenes a fan, `like/index.db`, progress, log, report), `state/`. The volume: parts and the two newest releases | The take (lists, scenes, index, report); the training (the release on the volume); research (`bandpass-releases` with the key `bandpass-releases-read`, `ml/research/v2-models/train/app.py:36`) | `ml/jobs/app.py:41`, `ml/jobs/night.py:189`, `ml/service/nightly-server.sh:29` |
| **Training** | Modal, same app, 4 to 16 cores | Cron `30 11 * * 0`: Sundays 11:30 UTC. Does nothing without an ask under 6 hours old | `asks/train.json`; the newest whole release on the volume | `bandpass-work`: `models/<run>/ranker.txt` and `eval.json`, then `models/current.json`; its report and log | The next night, so Monday's lists (`ml/jobs/night.py:167`); the nights page | `ml/jobs/app.py:45`, `ml/jobs/train.py:13` |
| **Collection pass** | Browser, in a visible bandcamp.com tab where Bandpass draws, any build | No wall clock. Runs while Recommendations and background work are on: a call every 5 s, stops at 1,800 of the hour's 2,000 calls, 300 band calls a day. After a full pass it waits 30 minutes, after the budget or a rate limit an hour | Bandcamp's fan endpoints as the person: buyer lists, fans' first pages, follow lists, discographies, the person's own collection weekly | The graph, the band store and the buyer lists in extension storage (IndexedDB), the cursor | Like this when not connected, the feed order Fans like you | `src/recommend/collect.ts:25`, `src/recommend/pass.ts:212`, `src/scheduler/config.ts:48`, `src/content/run.ts:94` |
| **Device sync, web** | Browser worker, dev build with a server set | No wall clock: at the worker's start, on a page load (once a minute at most), 5 s after a heard mark | Extension storage: heard marks, Not for me, the listen log, wishlist and cart adds, playlists | `state.db` through `/sync/heard`, `/sync/negatives`, `/sync/listens`, `/sync/actions`, `/sync/playlists` | The other device (heard, Not for me, playlists). `listen` and `action` are stored and read by nothing yet | `src/sync/heard.ts:18`, `src/sync/heard.ts:84`, `entrypoints/background.ts:66` |
| **Feed refresh and sync, phone** | Android, WorkManager `feed-refresh` | Every 15 minutes with a network, and at the app's open. The sync after it runs once a minute at most and asks `GET /recs` once an hour at most | Bandcamp's feed as the person; the server | The phone's database; the same `/sync/*` routes with device `phone` | For you and the feed on the phone | `android/app/src/main/java/dev/bandpass/work/FeedRefresh.kt:31`, `android/app/src/main/java/dev/bandpass/sync/Sync.kt:578` |

- **No longer runs, though the plan lists it:** the server's own night and its Sunday training (022 slice D:
  `server/main.mjs:246`; both are Modal's rows above), Modal's shadow night (it is the night now; the code has no
  shadow mode, only `serve` or off, `server/main.mjs:248`), and the extension's Build (023: `src/recommend/model.ts:1`;
  the browser's graph now feeds only Like this and Fans like you). The Mac's night builds nothing either: it is the
  snapshot row.
- **Scheduled, and not in the plan's list:** seal, ask, take and sweep on the server; the listed fans' pages and the
  ledger check on the Mac; Railway's volume backups; the two devices' sync; the phone's feed refresh. A fourth launchd
  agent, `com.bandpass.tunnel`, keeps the SOCKS tunnel up and moves no data (`ml/service/install.sh:42`).
- **Not in the repo:** whether `BANDPASS_JOBS=serve` is set (a Railway variable; `docs/specs/022-jobs-off-the-server/tasks.md`
  C7 records it set on 2026-12-01 at 16:15 UTC, after that day's 09:00 run) and whether both Modal clocks were declared
  at the last deploy (`JOBS_NIGHT=0` or `JOBS_TRAIN=0` leaves one out, `ml/jobs/app.py:24`). The Mac serves two stale
  files nothing rebuilds since 2026-11-19: `/api/recs` (no reader left) and `/api/scenes` (read only when the browser
  is not connected, `src/worker/research.ts:91`).

## What this means for round 2

- The model to beat is the nightly ranker, and a new model has two places to enter it: as a fourth candidate source,
  or as features of the second stage.
- A larger model can only live on the server. The browser's lists stay as they are unless a round 2 result is small
  enough to ship there.
- Radio has no model yet. The scene tree is the only thing that knows scenes, and it scores albums, not tracks.
