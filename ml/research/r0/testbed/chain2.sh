#!/bin/sh
# After the strict grids: H7, H8, H9, one container at a time.
cd "$(dirname "$0")/../../.."
D=research/r0/testbed
S=data/snapshots/crawl-20261017T154616.db
until grep -q '^exit' $D/run_strict_T2.log 2>/dev/null; do sleep 20; done
bin/py $D/release_step.py $S > $D/release_step.md 2> $D/release_step.log; echo "exit $?" >> $D/release_step.log
bin/py $D/repeats.py $S > $D/repeats.md 2> $D/repeats.log; echo "exit $?" >> $D/repeats.log
