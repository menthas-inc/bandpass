#!/bin/sh
# Run each (mode bucket) until its rows exist: the 3 GB box OOM-kills, the parts make every retry resume.
cd "$(dirname "$0")/../../.."
for job in "$@"; do
  m=${job%:*}; b=${job#*:}
  for try in 1 2 3 4 5; do
    [ -f research/r3/break-graph/out/${m}_${b}.parquet ] && break
    ./bin/py research/r3/break-graph/run.py $m $b >> research/r3/break-graph/log_${m}_${b}.txt 2>&1
    echo "$m $b try $try exit $?"
  done
done
