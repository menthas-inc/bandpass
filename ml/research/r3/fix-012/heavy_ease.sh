#!/bin/sh
# EASE in the heavy slot on dumped graphs (ease_run.py); bin/py --heavy does not forward env vars, so the dumps are
# made first in 3 GB containers with DUMP=1.
ML="$(cd "$(dirname "$0")/../../.." && pwd)"; DATA="$(cd "$ML/data" && pwd -P)"
for m in "$@"; do
  [ -f "$ML/research/r3/fix-012/out/${m}_Gcs.pkl" ] || docker run --rm -i --memory 3g -v "$ML":/work -v "$DATA":/work/data -w /work -e PYTHONUNBUFFERED=1 -e DUMP=1 bandpass-ml python research/r3/fix-012/score.py "$m" < /dev/null > "$ML/research/r3/fix-012/out/log_${m}_dump.txt" 2>&1
  /usr/bin/lockf -k /tmp/bandpass-ml-heavy.lock docker run --rm -i --memory 16g -v "$ML":/work -v "$DATA":/work/data -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 bandpass-ml python research/r3/fix-012/ease_run.py "$m" dense < /dev/null > "$ML/research/r3/fix-012/out/log_${m}_ease.txt" 2>&1
done
