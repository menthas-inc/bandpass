# ml/: the research harness

> **Do not run the crawler against bandcamp.com without Bandcamp's express consent.** Bandcamp's terms forbid automated access, and calling a website's private endpoints in bulk without the owner's permission is wrong whatever this code makes possible. It is published so the research can be read and checked. The author accepts no responsibility for anyone else's use of it ([LICENSE](../LICENSE)).

Agents research better recommendation models for Bandpass on data the person owns plus a polite, budgeted crawl. The brief every agent reads is `BRIEF.md`.

## Pieces

- **Crawl service** (`crawler/server.mjs`):
  - holds the queue and its adaptive rate, and keeps every answer raw in `data/crawl.db`;
  - serves the agents' API and the dashboard at <http://127.0.0.1:8787>;
  - never calls Bandcamp itself.
- **The research fetcher** is in the development build of the extension:
  - it runs in a separate Chrome profile that goes through the SOCKS tunnel;
  - its worker asks the service for the next job, and an open bandcamp.com tab makes the call.
  - Bandcamp answers anything that is not a browser with a challenge page, so the calls have to come from Chrome.
- **Compute:** `bin/py` runs Python in the `bandpass-ml` Docker image, CPU only. Build it with `docker build -t bandpass-ml ml/docker`.
- **Shared helpers:** `lib/bpdata.py` and `lib/evalkit.py` (`bin/py lib/evalkit.py` runs the self-check).
- **Research output:** `research/` is the research log: `README.md` its rules, `FINDINGS.md` what we know, one folder a round (`v2-models/` now).

## Running it

1. Start the tunnel: `ssh -N -D 127.0.0.1:1080 you@your-proxy-host`.
2. Start the service: `node ml/crawler/server.mjs`.
3. Open the research Chrome profile through the tunnel:
   ```
   open -na "Google Chrome" --args --user-data-dir="$HOME/.bandpass-research-chrome" --proxy-server="socks5://127.0.0.1:1080" --proxy-bypass-list="127.0.0.1;localhost"
   ```
   - The first time, load `dist/chrome-mv3-dev` unpacked there (`pnpm dev` keeps it built).
   - In the extension's options page, turn on **Research fetcher in this profile**.
   - Keep a bandcamp.com tab open in that window. No login is needed.
   - Leave **Developer mode** on at `chrome://extensions` there: with it off, a Chrome relaunch disables the unpacked extension and no fetcher asks for work (2026-11-24).
4. Export the person's local data. In the everyday profile's options page (development build), **Export local data**, then move the file to `ml/data/exports/`.
5. Watch the dashboard. Change the speed by hand there if needed.

## The rate

- It starts at one call a second and gets 15% faster after every 15 quiet minutes with work done.
- On trouble it pauses 30 minutes (or the Retry-After). Trouble is a 429, a challenge page, 5 errors in the last 50 calls, or answers 3 times slower than at the start.
- After trouble it halves the speed and never again goes past 80% of the rate that failed.
- Every trouble event records the calls in the last minute, hour and day, to show which window Bandcamp counts in.
- Tests: `node --test "ml/**/*.test.mjs"`.

## The data

`ml/data` is a symlink to `~/bandpass-research-data`, outside the repo, so no `git clean` or reset can reach it. `bin/py` mounts the real folder at `/work/data`.

Backups are the Mac's own. If the symlink is gone, recreate it with `ln -s ~/bandpass-research-data ml/data`.
