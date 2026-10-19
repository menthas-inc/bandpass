#!/bin/sh
# One container at a time (the Docker VM's 7.75 GB is shared with the other round-one agents).
cd "$(dirname "$0")/../../.."
D=research/r1/structure
r() { tag=$1; shift; bin/py $D/run.py "$@" > $D/log_$tag.txt 2>&1; echo "exit $?" >> $D/log_$tag.txt; }
r s_T1_fan T=2026-07-01 STRICT=1 $D/out_s_T1 fan album band track label
r s_T2_fan T=2026-04-01 STRICT=1 $D/out_s_T2 fan album band track label
r s_T3_fan T=2026-01-01 STRICT=1 $D/out_s_T3 fan album band track label
r n_T1_fan T=2026-07-01 PORT=1 $D/out_n_T1 fan album band track label
r s_person STRICT=1 $D/out_s_T1 person album track band label
r n_person $D/out_n_T1 person album track band label
bin/py $D/port_verify.py > $D/port_verify.md 2> $D/log_port.txt; echo "exit $?" >> $D/log_port.txt
