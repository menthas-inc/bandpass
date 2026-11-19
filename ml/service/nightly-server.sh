#!/bin/sh
# The server's night (spec 006 slice C; server/nightly.mjs runs it once a day): the archive -> a dataset release ->
# (Sundays, or with no model yet) the ranker -> one list and one set of scene scores for every listed fan.
# Every file a device reads is written whole and renamed, so a night that fails leaves yesterday's in place.
# The Mac's own night is ml/service/nightly.sh and is not this file. By hand: sh ml/service/nightly-server.sh [--train]
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
DATA="${DATA_DIR:-/data}"
export BANDPASS_DATA="$DATA" BANDPASS_ML="$ROOT/ml" PYTHONUNBUFFERED=1
echo "$(date -u '+%F %T') nightly start"
# The night's own account, for the operator's dashboard: each step's time, peak memory and exit code, then sizes, counts,
# the ranker's recall and a few distributions (ml/dataset/night_report.py). Written however the night ends.
R="python ml/dataset/night_report.py"
$R start
trap '$R finish' EXIT
step() { name="$1"; shift; $R run "$name" -- "$@"; }
# The listed fans, the first one listed first: the release is built around that one.
FANS="$(node server/admin.mjs fans)"
if [ -z "$FANS" ]; then echo "no fan is listed: nothing to build"; exit 0; fi
PERSON="${FANS%%,*}"
# Answers are only ever added to the archive, so it is read as it stands, up to its last id at the start.
step build python ml/dataset/build.py --snapshot "$DATA/archive.db" --out "$DATA/dataset" --person "$PERSON" --no-designs --workers "${WORKERS:-4}"
if [ "${1:-}" = "--train" ] || [ "$(date -u +%u)" = 7 ] || [ ! -f "$DATA/recs/model/ranker.txt" ]; then
  step train python ml/local/recs.py train
fi
step predict python ml/local/recs.py predict --fans "$FANS"
step scenes python ml/research/lead/scenes/scenes.py person --fans "$FANS"
# The two newest releases stay (the builder reads the last one as its base).
nums="$(ls -d "$DATA"/dataset/v[0-9]* 2>/dev/null | sed -n 's|.*/v\([0-9][0-9]*\)$|\1|p' | sort -n)"
echo "$nums" | awk -v n="$(echo "$nums" | grep -c .)" 'NR <= n - 2' | while read -r v; do rm -rf -- "$DATA/dataset/v$v"; echo "removed release v$v"; done
# Spec 020: the index POST /like walks. Last on purpose: the night stops at the first failure, and a failing index must
# not cost the lists above; it then marks the night failed and yesterday's index stays.
step like python ml/dataset/like_index.py index
echo "$(date -u '+%F %T') nightly done"
