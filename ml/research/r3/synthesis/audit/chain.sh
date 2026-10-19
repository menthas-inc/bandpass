#!/bin/sh
R=research/r3/synthesis/audit/rerun.sh
$R fix012_r4 research/r3/fix-012/out/tables_r4.md research/r3/fix-012/r4_an.py
$R dataset_d6 research/r3/dataset/out/d6_summary.json research/r3/dataset/an_d6.py
$R density_late research/r3/density/out/late.md research/r3/density/an_late.py
$R density_tc research/r3/density/out/tc.md research/r3/density/an_tc.py
$R breakgraph_t2 research/r3/break-graph/out/tables2.md research/r3/break-graph/analyse2.py
$R embed_rev research/r3/embed/rev/out/tables_rev.md research/r3/embed/rev/rev_an.py
$R agerute_tc research/r3/age-route/out/rereview_tc.md research/r3/age-route/rereview.py tc
echo chain done
