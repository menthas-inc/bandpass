#!/bin/sh
# The night (spec 006 slice C; since spec 022 slice D only the jobs' container runs it, ml/jobs/night.py): the archive -> a dataset release ->
# (Sundays, or with no model yet) the ranker -> one list and one set of scene scores for every listed fan.
# Every file a device reads is written whole and renamed, so a night that fails leaves yesterday's in place.
# The Mac's own night (ml/service/nightly.sh, a snapshot of its crawl.db) went with that database on 2026-12-03. By hand: sh ml/service/nightly-server.sh [--train]
# Each of these changes one thing (spec 022), and unset is a night as the server ran it:
#   FANS=1,2    the listed fans, where there is no state to ask     UPTO=<id> VERSION=<n>   the last answer read, the release's number
#   TRAIN=0     no training, whatever the day, argument or model    PUBLISH=<command>       run with build|lists|scenes|like|atlas once that is made
#   PLACE=0/1   the scenes atlas's weekly placement, off or on, whatever the day (unset: Sundays, or no atlas kept yet)
#   OMP_NUM_THREADS and its two siblings: 8
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
DATA="${DATA_DIR:-/data}"
export BANDPASS_DATA="$DATA" BANDPASS_ML="$ROOT/ml" PYTHONUNBUFFERED=1
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-8}" OPENBLAS_NUM_THREADS="${OPENBLAS_NUM_THREADS:-8}" MKL_NUM_THREADS="${MKL_NUM_THREADS:-8}"
. "$ROOT/ml/service/numerics.sh"   # one numerics baseline whatever the CPU (022)
echo "$(date -u '+%F %T') nightly start"
# The night's own account, for the operator's dashboard: each step's time, peak memory and exit code, then sizes, counts,
# the ranker's recall and a few distributions (ml/dataset/night_report.py). Written however the night ends.
R="python ml/dataset/night_report.py"
$R start
trap '$R finish' EXIT
step() { name="$1"; shift; $R run "$name" -- "$@"; }
after() { if [ -n "${PUBLISH:-}" ]; then $PUBLISH "$1"; fi; }
# The listed fans, the first one listed first: the release is built around that one.
FANS="${FANS:-$(node server/admin.mjs fans)}"
if [ -z "$FANS" ]; then echo "no fan is listed: nothing to build"; exit 0; fi
PERSON="${FANS%%,*}"
# Answers are only ever added to the archive, so it is read as it stands, up to its last id at the start.
step build python ml/dataset/build.py --snapshot "$DATA/archive.db" --out "$DATA/dataset" --person "$PERSON" --no-designs --workers "${WORKERS:-4}" ${UPTO:+--upto "$UPTO"} ${VERSION:+--version "v$VERSION"}
after build
if [ "${TRAIN:-1}" != 0 ] && { [ "${1:-}" = "--train" ] || [ "$(date -u +%u)" = 7 ] || [ ! -f "$DATA/recs/model/ranker.txt" ]; }; then
  step train python ml/local/recs.py train
fi
step predict python ml/local/recs.py predict --fans "$FANS"
# Spec 030: fans to follow, written into each list file before the lists are published. Soft: a failure leaves the lists as
# predict made them (night_report.py SOFT).
step follow python ml/local/follow.py --fans "$FANS" || echo "the follow step failed: the lists stand"
after lists
# The two newest releases stay (the builder reads the last one as its base).
nums="$(ls -d "$DATA"/dataset/v[0-9]* 2>/dev/null | sed -n 's|.*/v\([0-9][0-9]*\)$|\1|p' | sort -n)"
echo "$nums" | awk -v n="$(echo "$nums" | grep -c .)" 'NR <= n - 2' | while read -r v; do rm -rf -- "$DATA/dataset/v$v"; echo "removed release v$v"; done
# Spec 020: the index POST /like walks. Last on purpose: the night stops at the first failure, and a failing index must
# not cost the lists above; it then marks the night failed and yesterday's index stays.
step like python ml/dataset/like_index.py index
after like
# Spec 025: the candidate model's vectors, which /taste reads. Last of all and soft: when it fails the lists, the scenes and
# the index above are made and published already, and the report says it failed without calling the night failed
# (night_report.py SOFT). Published only when the step made its file: a night with no candidate model makes none.
if step vectors python ml/jobs/cg.py vectors --fans "$FANS"; then
  if [ -f "$DATA/vectors/vectors.db" ]; then after vectors || echo "the vectors were not published"; fi
else
  echo "the vectors step failed: the night stands"
fi
# Spec 031: the scenes atlas. Placement is weekly, and reads this same night's own vectors.db, just written above -
# it must run after it, not where the old scenes step ran. Soft, like vectors: a failed placement leaves the atlas
# as last week's placement left it, and the cuts step still runs from it. The atlas is published only the week
# placement actually changed it; the cuts (every listed fan's own scenes file) are published every night.
# With no atlas kept yet (a first night), it places whatever the day: the cuts read the kept atlas.
if [ "${PLACE:-}" = 1 ] || { [ -z "${PLACE:-}" ] && { [ "$(date -u +%u)" = 7 ] || [ ! -f "${BANDPASS_KEEP:-/keep}/scenes2/atlas.db" ]; }; }; then
  if step scenes2_place python ml/jobs/scenes2.py place; then
    after atlas || echo "the atlas was not published: the server keeps the last one"
  else
    echo "the weekly placement failed: the atlas stands"
  fi
fi
step scenes2_cuts python ml/jobs/scenes2.py cuts --fans "$FANS" || echo "the fans' cuts failed: yesterday's stand"
after scenes
# Spec 036: the week's picks file, brought by the job from its own pointer (night.py _picks), published last of all and only when it is there.
# A night with none, or with a pointer that was refused, makes nothing: the lists stand. Soft: the script runs under set -e.
if [ -f "$DATA/picks/picks.db" ]; then after picks || echo "the picks were not published"; fi
echo "$(date -u '+%F %T') nightly done"
