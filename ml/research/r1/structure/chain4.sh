#!/bin/sh
cd "$(dirname "$0")/../../.."
D=research/r1/structure; O=$D/out_rev
r() { tag=$1; shift; bin/py $D/r2.py "$@" > $D/log_rev_$tag.txt 2>&1; echo "exit $?" >> $D/log_rev_$tag.txt; }
r cart STRICT=1 $O person_cart band
r T1 T=2026-07-01 STRICT=1 BUCKETS=train,val TAG=T1 $O fan band
r T2 T=2026-04-01 STRICT=1 BUCKETS=train,val TAG=T2 $O fan band
r T3 T=2026-01-01 STRICT=1 BUCKETS=train,val TAG=T3 $O fan band
r T4 T=2025-10-01 STRICT=1 BUCKETS=train,val TAG=T4 $O fan band
r pT1 T=2026-07-01 STRICT=1 TAG=T1 $O port album
r pT2 T=2026-04-01 STRICT=1 TAG=T2 $O port album
r pT3 T=2026-01-01 STRICT=1 TAG=T3 $O port album
