#!/bin/sh
cd "$(dirname "$0")/../../.."
D=research/r1/structure
until grep -q '^exit' $D/log_mech.txt 2>/dev/null; do sleep 20; done
bin/py $D/run.py $D/out_n_T1 person band > $D/log_n_person_band.txt 2>&1; echo "exit $?" >> $D/log_n_person_band.txt
