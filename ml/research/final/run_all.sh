#!/bin/sh
# The one locked run (manifest.md): three 3 GB containers in parallel, then rhc5k; EASE chained on the heavy slot.
cd "$(dirname "$0")/../.."
D="$(cd data && pwd -P)"
r() { docker run --rm -i --memory 3g -v "$PWD":/work -v "$D":/work/data -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e BP_THREADS=3 -e BANDPASS_OPEN_LOCKED=final bandpass-ml python research/final/locked.py "$1"; }
(for m in tc rhc5k rhc rh; do
  /usr/bin/lockf -k /tmp/bandpass-ml-heavy.lock docker run --rm -i --memory 16g -v "$PWD":/work -v "$D":/work/data -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e EASE_ONLY=1 -e BANDPASS_OPEN_LOCKED=final bandpass-ml python research/final/locked.py $m > research/final/out/log_${m}_ease.txt 2>&1
done) &
P=""
for m in rh rhc tc; do r $m > research/final/out/log_$m.txt 2>&1 & P="$P $!"; done
docker run --rm -i --memory 3g -v "$PWD":/work -v "$D":/work/data -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e BANDPASS_OPEN_LOCKED=final bandpass-ml python research/final/fwd_locked.py > research/final/out/log_fwd.txt 2>&1 &
P="$P $!"
wait $P
r rhc5k > research/final/out/log_rhc5k.txt 2>&1
wait
echo all done > research/final/out/ALLDONE
