"""A5.7 (and an early EASE read): fix-012's stored rows (its own graph) paired with this folder's on shared fans whose
targets are identical. 0 calls.   ml/bin/py research/r3/embed/rev/x012.py  -> stdout"""
import sys
sys.path.insert(0, "/work/research/r3/embed/rev")
import pandas as pd
from common import *
X = "/work/research/r3/fix-012/out/"
for mode in ("rh", "rhc"):
    A = stored(mode)
    B = pd.concat([pd.read_parquet(X + f"{mode}.parquet").drop(columns="hist_len"), pd.read_parquet(X + f"{mode}_ease.parquet")])
    B = B[B.ranker.isin(["012f", "rp3b0.25", "ease1000", "pop60m"])]
    ta = A[A.ranker == "rp3_b0.25"].groupby("fan").target.apply(frozenset); tb = B[B.ranker == "rp3b0.25"].groupby("fan").target.apply(frozenset)
    common = ta.index.intersection(tb.index); same = [f for f in common if ta[f] == tb[f]]
    print(f"\n## {mode}: fans here {len(ta)}, in fix-012 {len(tb)}, shared {len(common)}, identical targets {len(same)}")
    CA, CB = cms(A[A.fan.isin(same)]), cms(B[B.fan.isin(same)])
    for st, bk, cl in POPS:
        ff = fans(CA, "rp3_b0.25", st, bk, cl)
        if len(ff) < 20:
            continue
        out = [f"{lab(st, bk, cl)} n={len(ff)}"]
        for m in ("recall@100", "recall@20", "ndcg@20"):
            out.append(f"  {m}: rp3(here) - rp3(012 graph) {fmt(delta(CA, 'rp3_b0.25', CB, 'rp3b0.25', ff, m))}; "
                       f"fusion - 012f {fmt(delta(CA, 'blend_rrf_fold', CB, '012f', ff, m))}; "
                       f"fusion - EASE1000(012 graph) {fmt(delta(CA, 'blend_rrf_fold', CB, 'ease1000', ff, m))}; "
                       f"EASE1000(012 graph) - rp3(012 graph) {fmt(delta(CB, 'ease1000', CB, 'rp3b0.25', ff, m))}")
        print("\n".join(out))
