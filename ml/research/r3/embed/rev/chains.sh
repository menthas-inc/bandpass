#!/bin/sh
# The revision's runs, three 3 GB chains and one heavy chain (the VM has 24 GB and is shared; more at once risks OOM).
ML=/Users/behrooz/dev/bandpass_extension/ml; L=$ML/research/r3/embed/rev/out; cd "$ML"
r() { bin/py research/r3/embed/rev/rev.py "$@" < /dev/null > "$L/log_$(echo "$@" | tr ' ' '_').txt" 2>&1; }
case "$1" in
  A) r rhc fuse; r rh fuse ;;
  B) r rhc scale 5000; r rhc scale 15000; r rhc scale all; r rh scale 5000 ;;
  C) r rhc shuf; bin/py research/r3/embed/learn.py rhc 10 gfcf-grid < /dev/null > "$L/log_gfcf_rhc.txt" 2>&1 ;;
  H) for a in "rhc 1000" "rhc 3000" "rh 1000" "rhc 10000"; do bin/py --heavy research/r3/embed/rev/ease_rev.py $a < /dev/null > "$L/log_ease_$(echo $a | tr ' ' '_').txt" 2>&1; done ;;
esac
case "$1" in
  D) for m in rhc rh; do bin/py research/r3/embed/rev/run012.py $m < /dev/null > "$L/log_012f_$m.txt" 2>&1; done ;;
esac
