#!/bin/sh
# Score TC cutoffs one after another: tc_chain.sh T1 T2 ...
cd "$(dirname "$0")/../../.." || exit 1
for T in "$@"; do bin/py research/r3/embed/tc.py score "$T" > "research/r3/embed/out/log_tc_$T.txt" 2>&1; done
