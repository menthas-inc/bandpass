#!/bin/sh
# Addendum 2 A3: EASE at lambda 300 and 3000 on the dumped RH and RHC graphs, one heavy run at a time.
ML="$(cd "$(dirname "$0")/../../.." && pwd)"; DATA="$(cd "$ML/data" && pwd -P)"
for ml in rhc:300 rhc:3000 rh:3000; do m=${ml%:*}; lam=${ml#*:}; {
  [ -f "$ML/research/r3/fix-012/out/${m}_ease${lam}.parquet" ] && continue
  /usr/bin/lockf -k /tmp/bandpass-ml-heavy.lock docker run --rm -i --memory 16g -v "$ML":/work -v "$DATA":/work/data -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 bandpass-ml python research/r3/fix-012/ease_run.py "$m" dense "$lam" < /dev/null > "$ML/research/r3/fix-012/out/log_${m}_ease${lam}.txt" 2>&1
}; done
