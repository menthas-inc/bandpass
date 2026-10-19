#!/bin/sh
# fwd2 val then train, each retried until its rows exist (parts resume after an OOM kill).
cd "$(dirname "$0")/../../.."
while pgrep -f "fwd2.py val" > /dev/null; do sleep 20; done
for b in val train; do
  for try in 1 2 3 4 5; do
    [ -f research/r3/break-graph/out/fwd2_${b}.parquet ] && break
    ./bin/py research/r3/break-graph/fwd2.py $b >> research/r3/break-graph/log_fwd2_${b}.txt 2>&1
    echo "fwd2 $b try $try exit $?"
  done
done
