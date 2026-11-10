#!/bin/sh
# The local recommendations, nightly (launchd com.bandpass.nightly, 04:00; ml/service/install.sh):
#   a fresh snapshot of crawl.db -> the next dataset release -> (Sundays, or with no model yet) retrain -> predict.
# Then only the newest snapshot and the two newest releases are kept, each removed one checked first.
# Writes data/recs/latest.json, which the crawl service serves at /api/recs. Run by hand: sh ml/service/nightly.sh [--train]
set -eu
ML="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ML"
DATA="$(cd data && pwd -P)"
echo "$(date '+%F %T') nightly start"
# Awake until this script ends (on power): asleep, the 4 a.m. runs got CPU only in the ~45 s maintenance wakes every ~17 min,
# so 6 minutes of work took 5 to 11 hours (2026-11-10, pmset log).
caffeinate -i -s -w $$ &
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
# The release, the model, the list and the scenes are functions of the snapshot: when the newest release already holds the
# live file's last id and their outputs exist, a rebuild writes the same 1.3 GB and the same list again (an hour and a half).
REL_MAX="$(python3 -I -c 'import glob, json, os, sys
v = [p for p in glob.glob(sys.argv[1] + "/dataset/v*/manifest.json") if os.path.basename(os.path.dirname(p))[1:].isdigit()]
print(json.load(open(max(v, key=lambda p: int(os.path.basename(os.path.dirname(p))[1:])))).get("max_response_id", "") if v else "")' "$DATA")"
if [ "${1:-}" != "--train" ] && [ "$REL_MAX" = "$LIVE_MAX" ] && [ -f "$DATA/recs/latest.json" ] && [ -f "$DATA/scenes/scores.json" ]; then
  echo "release already holds response $LIVE_MAX: no build, training, prediction or scenes"
else
  bin/py --heavy dataset/build.py
  if [ "${1:-}" = "--train" ] || [ "$(date +%u)" = 7 ] || [ ! -f "$DATA/recs/model/ranker.txt" ]; then
    bin/py --heavy local/recs.py train
  fi
  bin/py --heavy local/recs.py predict
  # The scenes (spec 016): the person's scene scores for Your scenes, names for the reports, and the graph's layer.
  bin/py --heavy research/lead/scenes/scenes.py person
fi
python3 -I research/lead/scenes/names.py
# `a && b || c` ran c when b failed too, so this read "no graph yet" every night from 2026-11-01 while the job died.
if [ -f "$DATA/graph/graph.json" ]; then bin/py --heavy graph/scenes_layer.py || echo "scenes layer failed: exit $?"; else echo "no graph yet: scenes layer skipped"; fi
# Older snapshots: each is a prefix of the live database (responses only grow), checked before it goes.
NEWEST="$(ls -t "$DATA"/snapshots/crawl-*.db | head -1)"
for s in "$DATA"/snapshots/crawl-*.db; do
  [ "$s" = "$NEWEST" ] && continue
  m="$(sqlite3 -readonly -separator ' ' "$s" 'select count(*), coalesce(max(id), 0) from responses')"
  l="$(sqlite3 -readonly "$DATA/crawl.db" "select count(*) from responses where id <= ${m#* }")"
  if [ "${m% *}" = "$l" ]; then rm -- "$s"; echo "removed $(basename "$s") (a prefix of crawl.db)"; else echo "kept $(basename "$s"): not a prefix"; fi
done
# Dataset releases: the two newest stay (the builder reads the last as its base); v1, v1p and frozen are kept by name.
nums="$(ls -d "$DATA"/dataset/v[0-9]* 2>/dev/null | sed -n 's|.*/v\([0-9][0-9]*\)$|\1|p' | sort -n)"
echo "$nums" | awk -v n="$(echo "$nums" | grep -c .)" 'NR <= n - 2 && $1 > 2' | while read -r v; do rm -rf -- "$DATA/dataset/v$v"; echo "removed release v$v"; done
echo "$(date '+%F %T') nightly done"
