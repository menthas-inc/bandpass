# Setting up Bandpass

Bandpass has four parts. Only the first is needed to use the extension; the rest power For you, Like this and sync, and are wired into the development build only (the store build talks to bandcamp.com and nothing else).

1. [The extension](#the-extension)
2. [The server](#the-server)
3. [The archive and the night jobs](#the-archive-and-the-night-jobs)
4. [The research crawler](#the-research-crawler)

Plus [the Android app](#the-android-app).

Secrets never go in the repo. Every value below is set in the platform's own settings or in a git-ignored file, and the code reads them by name.

## The extension

Requirements: Node 22 or newer, pnpm 11, Chrome 116 or newer, and a Bandcamp account you are logged in with in the profile you will use.

```bash
pnpm install
pnpm prepare      # generates .wxt/ types (install scripts are off in .npmrc)
pnpm dev          # watch build to dist/chrome-mv3-dev
```

In Chrome: `chrome://extensions`, Developer mode on, **Load unpacked**, pick `dist/chrome-mv3-dev`. Keep `pnpm dev` running: the dev build loads some of its pages from `localhost:3000`. `pnpm build` makes the store bundle in `dist/chrome-mv3` and fails if the manifest drifts from `manifest.expected.json`.

The development loop, reloading rules and fixtures are in [local-dev.md](local-dev.md).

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

### Add a fan

There is no admin route. The operator runs commands inside the container, beside the data:

```bash
node server/admin.mjs add-fan <bandcamp-username> <fanId>     # prints the fan's token once
node server/admin.mjs replace-token <fanId>
node server/admin.mjs list
```

A token is printed once and stored only as a hash. Run these in a shell on the container (`railway ssh` on Railway), never as a start or deploy command, where the platform would keep the output.

### Point the extension at it

Create `.env.local` at the repo root (git-ignored) with `WXT_BANDPASS_SERVER=https://your-server`, restart `pnpm dev`, and reload the extension. In the extension's options page, paste the fan's token under sync. Only the development build ever names a server.

## The archive and the night jobs

The night (For you, scenes, the Like this index) and the weekly training run on [Modal](https://modal.com), reading a copy of the crawl's archive in Cloudflare R2.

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
modal deploy ml/jobs/app.py                                   # both jobs on their clocks
modal run ml/jobs/app.py --job night --memory 65536 --cpu 8   # one by hand
```

They need two Modal secrets, and a recent ask from the server, or they print `no ask` and end. The secrets, the image and what to do when the lock keeps something it should not are in [ml/jobs/README.md](../ml/jobs/README.md).

## The research crawler

> **Do not run the crawler against bandcamp.com without Bandcamp's express consent.** Bandcamp's terms forbid automated access to the site, and calling a website's private endpoints in bulk without the owner's permission is wrong whatever this code makes possible. The code is published so the research can be read and checked, not as a tool to point at anyone's site. Nothing in it works around a bot check, and nothing should be added that does. The author accepts no responsibility for how anyone else uses it; see the [licence](../LICENSE).

With that understood, this is how the pieces fit:

- **The crawl service** (`ml/crawler/server.mjs`) holds the queue and an adaptive rate (one call a second to start, halved and paused on any sign of trouble), keeps every answer raw in `ml/data/crawl.db`, and serves a dashboard at <http://127.0.0.1:8787>. It never calls the site itself.
- **The research fetcher** is part of the extension's development build. In a separate Chrome profile, turned on in the options page, the worker asks the service for the next job and an open tab makes the call, as a browser. Anything that is not a browser gets a challenge page.
- **The uploader** sends the answers to the server in batches when `BANDPASS_SERVER` and `BANDPASS_UPLOAD_KEY` are set in the environment or in `~/.config/bandpass/upload.env` (outside the repo; https only).
- **Compute** for the research runs in a Docker image (`docker build -t bandpass-ml ml/docker`, then `ml/bin/py`).

`ml/data` is a symlink to a folder outside the repo (`ln -s ~/bandpass-research-data ml/data`), so no `git clean` can reach the data. The full routine is in [ml/README.md](../ml/README.md), the research log in `ml/research/`. Tests: `node --test "ml/**/*.test.mjs"`.

## The Android app

`android/` is a personal app for For you, playlists and the heard record, syncing through the same server. Build it with Android Studio's JDK and your own keystore (`keystore.properties`, git-ignored); the commands are in [android/README.md](../android/README.md).
