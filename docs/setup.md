# Setting up Bandpass

Bandpass is an app with two clients, a server between them, and an ML pipeline that builds the recommendations every night:

1. [The Chrome extension](#the-chrome-extension): the player, filters and marks work with nothing else running.
2. [The Android app](#the-android-app)
3. [The server](#the-server): sync between the clients, and the lists the pipeline makes.
4. [The ML pipeline](#the-ml-pipeline): the dataset releases, the ranker, scenes and the Like this index, on Modal.
5. [The research crawler](#the-research-crawler) and the research environment.

The extension's store build talks to bandcamp.com and nothing else; the server is wired into the development build and the Android app.

Secrets never go in the repo. Every value below is set in the platform's own settings or in a git-ignored file, and the code reads them by name.

## The Chrome extension

Requirements: Node 22 or newer, pnpm 11, Chrome 116 or newer, and a Bandcamp account you are logged in with in the profile you will use.

```bash
pnpm install
pnpm prepare      # generates .wxt/ types (install scripts are off in .npmrc)
pnpm dev          # watch build to dist/chrome-mv3-dev
```

In Chrome: `chrome://extensions`, Developer mode on, **Load unpacked**, pick `dist/chrome-mv3-dev`. Keep `pnpm dev` running: the dev build loads some of its pages from `localhost:3000`. `pnpm build` makes the store bundle in `dist/chrome-mv3` and fails if the manifest drifts from `manifest.expected.json`.

The development loop, reloading rules and fixtures are in [local-dev.md](local-dev.md).

## The Android app

`android/` plays For you, Like this and playlists on the phone, and shares the heard record with the browser through the server. Bandcamp's session stays in the app's own web view. Build it with Android Studio's JDK and your own keystore (`keystore.properties`, git-ignored); the server it talks to is set at build time as `bandpass.server` in `android/local.properties`. The commands are in [android/README.md](../android/README.md).

## The iPhone app

`ios/` is the same app for the iPhone, in SwiftUI, and has run in the Simulator only so far. Open `ios/Bandpass.xcodeproj` in Xcode 26 or newer. The server it talks to is `SYNC_HOST` in `ios/Config/Local.xcconfig` (git-ignored; the host without `https://`), beside `DEVELOPMENT_TEAM` for a real phone. The package's tests run with `swift test` in `ios/BandpassKit`.

## The server

`server/` is one Node 22 process with no dependencies (`node:http`, `node:sqlite`). It keeps each fan's heard record, playlists, plays and Not for me, receives the crawl's answers, and serves the lists the night jobs build. It never calls Bandcamp.

### Run it

```bash
docker build -f server/Dockerfile -t bandpass-server .     # from the repo root
docker run -p 8080:8080 -v bandpass-data:/data -e BANDPASS_UPLOAD_KEY bandpass-server
```

Or without Docker: `DATA_DIR=./scratch node server/main.mjs`.

It runs on Railway as one service built from `server/Dockerfile`, with a volume mounted at `/data`. Any host that runs a container with a persistent volume will do.

### Settings

| Name | What |
| --- | --- |
| `PORT` | Defaults to 8080 |
| `DATA_DIR` | The volume; defaults to `/data` |
| `BANDPASS_UPLOAD_KEY` | A long random string. The crawler sends it to upload answers; without it, uploads are refused |
| `BANDPASS_R2_ENDPOINT`, `BANDPASS_R2_ID`, `BANDPASS_R2_PASS` | An R2 token with read and write on the three buckets below. All three or none |
| `BANDPASS_R2_ARCHIVE`, `BANDPASS_R2_WORK`, `BANDPASS_R2_RELEASES` | Bucket names, if not `bandpass-archive`, `bandpass-work`, `bandpass-releases` |
| `BANDPASS_JOBS` | `serve` to ask the night jobs for lists and serve what they make; anything else leaves them off |
| `BANDPASS_OPS_PASSWORD`, `BANDPASS_OPS_SECRET` | The operator's page at `/ops`: the hash of its one password (`node server/ops.mjs hash` reads the password from stdin) and the secret that signs its cookie. Without them there is no page |
| `BANDPASS_CRAWL`, `BANDPASS_WORKER_KEY` | `on` and the crawl worker's own key to hold the research crawl's queue on the server (see the research crawler below). Off by default |

### Add a fan

There is no admin route. The operator runs commands inside the container, beside the data:

```bash
node server/admin.mjs add-fan <bandcamp-username> <fanId>     # prints the fan's token once
node server/admin.mjs replace-token <fanId>
node server/admin.mjs list
```

A token is printed once and stored only as a hash. Run these in a shell on the container (`railway ssh` on Railway), never as a start or deploy command, where the platform would keep the output.

### Point the apps at it

- **Extension:** create `.env.local` at the repo root (git-ignored) with `WXT_BANDPASS_SERVER=https://your-server`, restart `pnpm dev`, and reload the extension. In its options page, paste the fan's token under Sync. Only the development build ever names a server.
- **Android and iPhone:** build with the server set (above), then paste the same token in the app. Without a token the phones still have Radio.

## The ML pipeline

The recommendations are rebuilt every night by jobs on [Modal](https://modal.com), reading a copy of the crawl's archive in Cloudflare R2:

1. **A dataset release:** the purchase graph (fans, albums, dated purchases) cut from the archive, versioned, with a data card.
2. **Candidates** for each listed fan from the candidate model (`ml/cg/`, a transformer over the fan's purchases, retrained on Saturdays on a GPU), the co-purchase walk (RP3β), EASE and new releases.
3. **The ranker:** a LightGBM LambdaRank model over the candidates' features (`ml/local/recs2.py`), refit on Sundays on five kept tables and replacing the served one unless it is worse.
4. **The vectors** (`vectors.db`): every fan's and album's vector and each album's hundred nearest. The server answers Your taste (`POST /taste`) and Nearby albums from them.
5. **Fans to follow** (`ml/local/follow.py`): a gradient-boosted scorer picks 200 fans who bought what the fan buys before they did, written beside the fan's list.
6. **Scenes** and **the Like this index**, walked by the server when someone asks for albums like one.

The server asks for a night, takes back only what it asked for, and serves each fan their own lists. The models and how they were chosen are in [`ml/research/FINDINGS.md`](../ml/research/FINDINGS.md).

### Buckets

| Bucket | Holds |
| --- | --- |
| `bandpass-archive` | The crawl's answers, one sealed file per thousand. Give `v1/` an object lock (a 90-day retention rule): nothing under it can be changed or deleted, by anyone, until the rule lets go |
| `bandpass-work` | The server's asks and what the jobs make |
| `bandpass-releases` | Versioned dataset releases the night publishes, each with its data card, never rewritten |

The server seals a new archive file a minute after it is whole, reads every file back once written, and again within 30 days (`server/scrub.mjs`).

### Jobs

```bash
pip install modal && modal setup
JOBS_RECS=2 JOBS_TRACKS=1 modal deploy ml/jobs/app.py         # the jobs on their clocks, on the current ranker's path
                                                              # (JOBS_RANKER=base with it: the ranker without the candidate model)
modal run ml/jobs/app.py --job night --memory 65536 --cpu 8   # one by hand
```

They need two Modal secrets, and a recent ask from the server, or they print `no ask` and end. The secrets, the image and what to do when the lock keeps something it should not are in [ml/jobs/README.md](../ml/jobs/README.md).

## The research crawler

The research rounds train and evaluate new models on the same purchase graph, offline. The data comes from the crawler below.

> **Do not run the crawler against bandcamp.com without Bandcamp's express consent.** Bandcamp's terms forbid automated access to the site, and calling a website's private endpoints in bulk without the owner's permission is wrong whatever this code makes possible. The code is published so the research can be read and checked, not as a tool to point at anyone's site. Nothing in it works around a bot check, and nothing should be added that does. The author accepts no responsibility for how anyone else uses it; see the [licence](../LICENSE).

With that understood, this is how the pieces fit:

- **The queue** is on the server (`server/crawl.mjs`): an adaptive rate (one call a second to start, halved and paused on any sign of trouble), a planner (`server/planner.mjs`) that reads the listed fans' buyer lists and then their co-buyers' pages, and every answer kept raw and sealed into the archive. The operator pauses, resumes and sets the speed on `/ops`. The server never calls the site itself.
- **One worker** (`ml/crawler/worker/`) asks the queue for the next job and makes the call in a real, logged-out Chrome, as a browser does. Chrome runs alone in its own container with no key; the worker, with the key, runs in a second container beside it (`run.sh`, a cron watchdog). Stream URLs and anything the server refuses are stripped on the worker before an answer is sent.
- **Named users** (`node ml/crawler/users.mjs add <username>`) are the fans the planner reads around first.
- **Compute** for the research runs in a Docker image (`docker build -t bandpass-ml ml/docker`, then `ml/bin/py`).

For research on a laptop, `ml/data` is a symlink to a folder outside the repo (`ln -s ~/bandpass-research-data ml/data`), so no `git clean` can reach the data; the dataset releases themselves are read from the jobs' volume or the releases bucket. The full routine is in [ml/README.md](../ml/README.md), the research log in `ml/research/`. Tests: `node --test "ml/**/*.test.mjs"`.
