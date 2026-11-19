#!/bin/sh
# The Mac's night, since the server took over the build (spec 006 slice E, retired 2026-11-19 at the person's word;
# launchd com.bandpass.nightly, 04:00; ml/service/install.sh):
#   a fresh snapshot of crawl.db, then only the newest snapshot is kept, each older one checked before it goes.
# The snapshot is the queue's only local backup, which is why this much stays. The dataset, the ranker, the lists and
# the scenes are built on the server (ml/service/nightly-server.sh); research fetches a release by hand:
#   node ml/crawler/release.mjs <folder>
# data/recs, data/scenes and the graph's scenes layer are no longer rewritten here: /api/recs and /api/scenes serve what
# the last local night left (2026-11-19). Nothing in this file reads a body. Run by hand: sh ml/service/nightly.sh
set -eu
ML="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ML"
DATA="$(cd data && pwd -P)"
echo "$(date '+%F %T') nightly start"
# Responses only grow, so a snapshot whose last id is the live file's last id holds everything: no new copy.
# The copy is an APFS clone of the file and its WAL (seconds, no disk); the long timeout dates from `vacuum into`.
LAST="$(ls -t "$DATA"/snapshots/crawl-*.db 2>/dev/null | head -1)"
LIVE_MAX="$(sqlite3 -readonly "$DATA/crawl.db" 'select coalesce(max(id), 0) from responses')"
if [ -n "$LAST" ] && [ "$(sqlite3 -readonly "$LAST" 'select coalesce(max(id), 0) from responses')" = "$LIVE_MAX" ]; then
  echo "crawl.db unchanged since $(basename "$LAST"): no new snapshot"
else
  curl -sf -m 7200 -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:8787/api/snapshot
  echo
fi
# Older snapshots: each is a prefix of the live database (responses only grow), checked before it goes.
NEWEST="$(ls -t "$DATA"/snapshots/crawl-*.db | head -1)"
for s in "$DATA"/snapshots/crawl-*.db; do
  [ "$s" = "$NEWEST" ] && continue
  m="$(sqlite3 -readonly -separator ' ' "$s" 'select count(*), coalesce(max(id), 0) from responses')"
  l="$(sqlite3 -readonly "$DATA/crawl.db" "select count(*) from responses where id <= ${m#* }")"
  if [ "${m% *}" = "$l" ]; then rm -- "$s"; echo "removed $(basename "$s") (a prefix of crawl.db)"; else echo "kept $(basename "$s"): not a prefix"; fi
done
echo "$(date '+%F %T') nightly done"
