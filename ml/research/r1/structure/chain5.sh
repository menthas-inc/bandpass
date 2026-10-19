#!/bin/sh
cd "$(dirname "$0")/../../.."
D=research/r1/structure; O=$D/out_rev
r() { tag=$1; shift; bin/py $D/r2.py "$@" > $D/log_rev_$tag.txt 2>&1; echo "exit $?" >> $D/log_rev_$tag.txt; }
r cbT1 T=2026-07-01 STRICT=1 BUCKETS=train,val TAG=T1 $O fan_cb band
r cbT2 T=2026-04-01 STRICT=1 BUCKETS=train,val TAG=T2 $O fan_cb band
r cbT3 T=2026-01-01 STRICT=1 BUCKETS=train,val TAG=T3 $O fan_cb band
r cbP STRICT=1 $O person_cart_cb band
r portP STRICT=1 $O person_cart_port album
