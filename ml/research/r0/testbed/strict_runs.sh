#!/bin/sh
# Critique 1, test 4: strict admissibility at band and label, fan task and person, both cutoffs. One grid at a time (OOM).
cd "$(dirname "$0")/../../.."
S=data/snapshots/crawl-20261017T154616.db
D=research/r0/testbed
docker run --rm -i -v "$PWD":/work -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e STRICT=1 bandpass-ml python $D/run.py $S $D/out_strict band label > $D/run_strict2.log 2>&1; echo "exit $?" >> $D/run_strict2.log
docker run --rm -i -v "$PWD":/work -v bandpass-ml-cache:/root/.cache -w /work -e PYTHONUNBUFFERED=1 -e STRICT=1 -e FAN_ONLY=1 -e T=2026-04-01 bandpass-ml python $D/run.py $S $D/out_strict_T2 band label > $D/run_strict_T2.log 2>&1; echo "exit $?" >> $D/run_strict_T2.log
