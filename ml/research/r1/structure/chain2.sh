#!/bin/sh
cd "$(dirname "$0")/../../.."
D=research/r1/structure
r() { tag=$1; shift; bin/py $D/controls.py "$@" > $D/log_ctl_$tag.txt 2>&1; echo "exit $?" >> $D/log_ctl_$tag.txt; }
r s_T1 T=2026-07-01 STRICT=1 $D/out_s_T1 fan band album
r s_T2 T=2026-04-01 STRICT=1 $D/out_s_T2 fan band album
r s_T3 T=2026-01-01 STRICT=1 $D/out_s_T3 fan band album
r s_person STRICT=1 $D/out_s_T1 person album band
until grep -q '^exit' $D/log_port.txt 2>/dev/null; do sleep 30; done
r s_T1b T=2026-07-01 STRICT=1 $D/out_s_T1 fan track label
r s_T2b T=2026-04-01 STRICT=1 $D/out_s_T2 fan track label
r s_T3b T=2026-01-01 STRICT=1 $D/out_s_T3 fan track label
r s_personb STRICT=1 $D/out_s_T1 person track label
r n_person $D/out_n_T1 person album band track label
bin/py $D/mech.py > $D/mech.md 2> $D/log_mech.txt; echo "exit $?" >> $D/log_mech.txt
