#!/bin/sh
# Rerun one analysis from stored rows; keep the author's output untouched (backup, run, copy, restore, diff).
# usage: rerun.sh <tag> <outfile relative to ml/> <script> [args...]
cd /Users/behrooz/dev/bandpass_extension/ml
tag=$1; out=$2; shift 2
A=research/r3/synthesis/audit
cp -p "$out" "$A/$tag.orig" 2>/dev/null
bin/py "$@" > "$A/$tag.stdout" 2>&1; echo "exit $?" >> "$A/$tag.stdout"
cp "$out" "$A/$tag.rerun" 2>/dev/null
cp -p "$A/$tag.orig" "$out"
if diff -q "$A/$tag.orig" "$A/$tag.rerun" >/dev/null; then echo "$tag identical"; else echo "$tag DIFFERS"; fi
