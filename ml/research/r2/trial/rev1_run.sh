#!/bin/zsh
# rev1 (amendment 2) runs. Logs rev1_<name>.log.
cd /Users/behrooz/dev/bandpass_extension/ml
P=research/r2/trial
run() { n=$1; shift; OMP_NUM_THREADS=2 bin/py $P/"$@" > $P/rev1_$n.log 2>&1 }
run pow_k10 power.py 2team 2000 final=999 cap=30 kappa=10 qmin=1 &
run pow_k10w power.py 2team 2000 final=999 cap=30 kappa=10 qmin=1 weight=1 &
run pow_k3 power.py 2team 2000 final=999 cap=30 kappa=3 qmin=1 &
run pow_k10_w100 power.py 2team 2000 final=999 cap=50 kappa=10 qmin=1 &
run H4_ext nullsim.py ext 2team 2000 K=100 qmin=1 caps=56 &
run H4_pin nullsim.py pin 2team 2000 K=100 qmin=1 caps=56 &
run H4_ext_eq nullsim.py ext 2team 2000 eqown K=100 qmin=1 caps=56 &
run H4_pin_eq nullsim.py pin 2team 2000 eqown K=100 qmin=1 caps=56 &
run H5_ext60 nullsim.py ext 2team 2000 arm=rp3 K=60 qmin=1 caps=56 &
run H5_ext100 nullsim.py ext 2team 2000 arm=rp3 K=100 qmin=1 caps=56 &
run H5_pin60 nullsim.py pin 2team 2000 arm=rp3 K=60 qmin=1 caps=56 &
run H6_ext nullsim.py ext 2team 2000 K=60 qmin=1 caps=84,112 final=999 &
( run builds builds.py && for d in 0 7 14 28; do run H7_b$d nullsim.py ext 2team 2000 lists=lists_b$d.pkl K=60 qmin=1 caps=56 & done; wait ) &
wait
echo done > $P/rev1_done.flag
