#!/bin/sh
# The server's night (spec 006 slice C; server/nightly.mjs runs it once a day): the archive -> a dataset release ->
# (Sundays, or with no model yet) the ranker -> one list and one set of scene scores for every listed fan.
# Every file a device reads is written whole and renamed, so a night that fails leaves yesterday's in place.
# The Mac's own night is ml/service/nightly.sh and is not this file. By hand: sh ml/service/nightly-server.sh [--train]
# The job's container runs this same file (spec 022); each of these changes one thing, and unset is the server's night:
#   FANS=1,2    the listed fans, where there is no state to ask     UPTO=<id> VERSION=<n>   the last answer read, the release's number
#   TRAIN=0     no training, whatever the day, argument or model    PUBLISH=<command>       run with build|lists|scenes|like once that is made
#   PARITY=1    a digest of what was made, as the last step         OMP_NUM_THREADS and its two siblings: 8, the same in both places
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
DATA="${DATA_DIR:-/data}"
export BANDPASS_DATA="$DATA" BANDPASS_ML="$ROOT/ml" PYTHONUNBUFFERED=1
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-8}" OPENBLAS_NUM_THREADS="${OPENBLAS_NUM_THREADS:-8}" MKL_NUM_THREADS="${MKL_NUM_THREADS:-8}"
# One baseline whatever the machine (022): numpy's AVX-512 paths sort ties and round floats otherwise than its AVX2 ones, so a
# release gave other lists and scenes on a CPU without them (2026-11-26). numpy as on x86-64-v3, OpenBLAS's kernels as on Haswell.
if [ "$(uname -m)" = x86_64 ]; then
  [ -n "${NPY_DISABLE_CPU_FEATURES+x}" ] || export NPY_DISABLE_CPU_FEATURES="$(python -c 'from numpy._core._multiarray_umath import __cpu_features__ as f, __cpu_dispatch__ as d; print(" ".join(k for k in d if k not in ("X86_V2", "X86_V3") and f.get(k)))')"
  export OPENBLAS_CORETYPE="${OPENBLAS_CORETYPE:-Haswell}"
fi
echo "$(date -u '+%F %T') nightly start"
# The night's own account, for the operator's dashboard: each step's time, peak memory and exit code, then sizes, counts,
# the ranker's recall and a few distributions (ml/dataset/night_report.py). Written however the night ends.
R="python ml/dataset/night_report.py"
$R start
rm -rf "$DATA/night/before"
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
  # AC-13: the job's lists are made with the model of before this training, so the server's are too, once, for the digest.
  if [ "${PARITY:-}" = 1 ] && [ -f "$DATA/recs/model/ranker.txt" ]; then
    step predict-before python ml/local/recs.py predict --fans "$FANS"
    mkdir -p "$DATA/night/before"; for f in "$DATA"/recs/[0-9]*.json; do cp "$f" "$DATA/night/before/"; done
  fi
  step train python ml/local/recs.py train
fi
step predict python ml/local/recs.py predict --fans "$FANS"
after lists
step scenes python ml/research/lead/scenes/scenes.py person --fans "$FANS"
after scenes
# The two newest releases stay (the builder reads the last one as its base).
nums="$(ls -d "$DATA"/dataset/v[0-9]* 2>/dev/null | sed -n 's|.*/v\([0-9][0-9]*\)$|\1|p' | sort -n)"
echo "$nums" | awk -v n="$(echo "$nums" | grep -c .)" 'NR <= n - 2' | while read -r v; do rm -rf -- "$DATA/dataset/v$v"; echo "removed release v$v"; done
# Spec 020: the index POST /like walks. Last on purpose: the night stops at the first failure, and a failing index must
# not cost the lists above; it then marks the night failed and yesterday's index stays.
step like python ml/dataset/like_index.py index
after like
if [ "${PARITY:-}" = 1 ]; then step parity python ml/jobs/parity.py digest "$DATA"; fi
echo "$(date -u '+%F %T') nightly done"
