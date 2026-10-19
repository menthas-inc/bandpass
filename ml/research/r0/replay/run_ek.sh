#!/bin/sh
# Every evalkit-scored replay on one pinned snapshot: sh ml/research/r0/replay/run_ek.sh /work/data/snapshots/<snap>.db
ML="$(cd "$(dirname "$0")/../../.." && pwd)"
for a in "100 full 8" "20 full 8" "100 shuffled 4" "100 sub1 4" "100 sub2 4" "100 sub3 4" "100 sub4 4"; do
  docker run --rm -i -v "$ML":/work -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e SNAP="$1" bandpass-ml python research/r0/replay/replay_ek.py $a 2>&1 | grep -v -i warn
done
