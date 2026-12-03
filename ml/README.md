# ml/: the research harness

> **Do not run the crawler against bandcamp.com without Bandcamp's express consent.** Bandcamp's terms forbid automated access, and calling a website's private endpoints in bulk without the owner's permission is wrong whatever this code makes possible. It is published so the research can be read and checked. The author accepts no responsibility for anyone else's use of it ([LICENSE](../LICENSE)).

Agents research better recommendation models for Bandpass on data the person owns plus a polite, budgeted crawl. The brief every agent reads is `BRIEF.md`.

## Pieces

- **The crawl runs off the Mac since 2026-12-02** (spec 024, `docs/specs/024-crawl-off-the-mac/`):
  - **the queue, its adaptive rate, the planner and the listed fans' read are on the Bandpass server** (`server/queue.mjs`, `rate.mjs`, `crawl.mjs`, `planner.mjs`); every answer is stored there under the next id, from 838,825 on;
  - **the worker is on the Whatbox slot** (`crawler/worker/`): a small program beside a real, logged-out Chrome in a container, one call for one job. Bandcamp answers anything that is not a browser with a challenge page, so the calls come from Chrome;
  - **the Mac runs nothing**: `crawler/server.mjs`, started by hand, is a local page at <http://127.0.0.1:8787> that passes its asks to the server with the operator's key; the Mac's one-time tools (the backlog copy, the handover, the trial, let-go, compact, cursor-fill, snapshot) were removed on 2026-12-03 and are in git's history; the Mac's own `data/crawl.db` was deleted on 2026-12-02 after the handover at answer 838,824 (`data/HANDED_OVER`): the answers are on the server and in the `bandpass-archive` bucket;
  - nothing here calls Bandcamp but the worker's Chrome.
- **Compute:** `bin/py` runs Python in the `bandpass-ml` Docker image, CPU only. Build it with `docker build -t bandpass-ml ml/docker`.
- **Shared helpers:** `lib/bpdata.py` and `lib/evalkit.py` (`bin/py lib/evalkit.py` runs the self-check).
- **Research output:** `research/` is the research log: `README.md` its rules, `FINDINGS.md` what we know, one folder a round (`v2-models/` now).

## Running it

It runs by itself. To look at it or put a hand on it:

- **The page:** `/ops` on the server, behind its password (spec 028): everything read-only, plus Pause and Resume.
- **The speed and the planner's levers** are on the Mac's own page, <http://127.0.0.1:8787>, which is **off since 2026-12-03** (the person's word; `com.bandpass.crawl` and `com.bandpass.tunnel` are stopped and disabled). To use it: `node ml/crawler/server.mjs`, which passes its asks to the server with the operator's key; the speed goes no faster than a call a second. The graph page and the development extension's local scene scores are served by it too, so they are off with it.
- **The worker** (on the slot, in `~/bandpass-worker`): two containers, Chrome alone in one and the program with the key in the other. `./run.sh start`, `./run.sh stop`; cron runs `./run.sh watch` every five minutes (starts what stopped, restarts both over 1.5 GB). A new bundle: `pnpm build:worker`, then copy `ml/crawler/worker/dist/worker.mjs` there and `./run.sh start`.
- **The worker's key:** `~/.config/bandpass/worker.key` on the Mac, `BANDPASS_WORKER_KEY` on Railway, the podman secret `bandpass-worker-key` on the slot. To replace it: a new value in all three, and raise `BANDPASS_WORKER_KEY_NO`.
- **Off:** unset `BANDPASS_CRAWL` on Railway (the worker is told to wait, nothing is stored), or stop the worker.
- **A fallback worker:** the same program beside any real Chrome, with the key (`ml/crawler/worker/main.mjs`).
- **Whom it works for** (spec 029): `node ml/crawler/users.mjs` prints the users and what the planner holds for each; `add <username or fan id>` and `remove` change them. The planner picks a change up at its next cycle.
- Adding jobs by hand goes through the Mac's service when it is up (`POST /api/jobs`), which passes them on.

## The rate

- It starts at one call a second and gets 15% faster after every 15 quiet minutes with work done.
- On trouble it pauses 30 minutes (or the Retry-After). Trouble is a 429, a challenge page, 5 errors in the last 50 calls, or answers 3 times slower than at the start.
- After trouble it halves the speed and never again goes past 80% of the rate that failed.
- Every trouble event records the calls in the last minute, hour and day, to show which window Bandcamp counts in.
- Tests: `node --test "ml/**/*.test.mjs"`.

## The data

`ml/data` is a symlink to `~/bandpass-research-data`, outside the repo, so no `git clean` or reset can reach it. `bin/py` mounts the real folder at `/work/data`.

Backups are the Mac's own. If the symlink is gone, recreate it with `ln -s ~/bandpass-research-data ml/data`.
