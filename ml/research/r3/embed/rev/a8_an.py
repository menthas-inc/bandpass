"""Addendum 8 tables: at 5,000 fans, RRF(012f, EASE) and RRF(012f, shuffled iALS) against the frozen 012 fusion and 012f;
the 012 fusion at 15,000 fans. 0 calls.   ml/bin/py research/r3/embed/rev/a8_an.py  -> rev/out/tables_a8.md"""
import os, sys
sys.path.insert(0, "/work/research/r3/embed/rev")
from common import *
L = []
p = lambda s: (L.append(s), print(s, flush=True))
for mode in ("rhc", "rh"):
    f = RO + f"{mode}_rrf012_5000x.parquet"
    if not os.path.exists(f):
        continue
    CM = cms(pd.read_parquet(f))
    for a, b in (("rrf012ease_k10_w0.5", "rrf012_k10_w0.5"), ("rrf012ease_k10_w0.5", "012f"), ("rrf012shuf_k10_w0.5", "012f"), ("rrf012_k10_w0.5", "012f")):
        p(f"\n### {mode}, 5,000 fans: {a} - {b}\n\n| Population | n | {b} R@100 | R@100 | R@20 | nDCG@20 |\n| --- | --- | --- | --- | --- | --- |")
        for st, bk, cl in POPS:
            ff = fans(CM, "012f", st, bk, cl)
            p(f"| {lab(st, bk, cl)} | {len(ff)} | {100 * CM[b].loc[ff, 'recall@100'].mean():.2f} | " + " | ".join(fmt(delta(CM, a, CM, b, ff, m)) for m in ("recall@100", "recall@20", "ndcg@20")) + " |")
f = RO + "rhc_rrf012_15000.parquet"
if os.path.exists(f):
    CM = cms(pd.read_parquet(f))
    p("\n### rhc, 15,000 fans: rrf012_k10_w0.5 - 012f\n\n| Population | n | 012f R@100 | R@100 | R@20 | nDCG@20 |\n| --- | --- | --- | --- | --- | --- |")
    for st, bk, cl in POPS:
        ff = fans(CM, "012f", st, bk, cl)
        p(f"| {lab(st, bk, cl)} | {len(ff)} | {100 * CM['012f'].loc[ff, 'recall@100'].mean():.2f} | " + " | ".join(fmt(delta(CM, "rrf012_k10_w0.5", CM, "012f", ff, m)) for m in ("recall@100", "recall@20", "ndcg@20")) + " |")
open(RO + "tables_a8.md", "w").write("# Addendum 8\n" + "\n".join(L) + "\n")
