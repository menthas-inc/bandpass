"""Critic 2: tables for keep.py (EASE with case rows kept) and rp3fuse.py (RRF(012f, rp3)) at 5,000 fans. 0 calls."""
import os, sys
sys.path.insert(0, "/work/research/r3/embed/rev")
from common import *
C2 = "/work/research/r3/embed/critic2/"
PP = [("uniform", "val", False), ("uniform", "train", False), ("uniform", "train", True), ("R0", "val", False), ("R0", "train", False), ("ooe", "val", False), ("ooe", "train", False)]
def tab(CM, a, b):
    print(f"\n### {a} - {b}")
    for st, bk, cl in PP:
        ff = fans(CM, "012f", st, bk, cl)
        print(f"| {lab(st, bk, cl)} | {len(ff)} | {100*CM[a].loc[ff,'recall@100'].mean():.2f} | {100*CM[b].loc[ff,'recall@100'].mean():.2f} | " + " | ".join(fmt(delta(CM, a, CM, b, ff, m)) for m in ("recall@100", "recall@20", "ndcg@20")) + " |")
for mode in ("rhc", "rh"):
    f = C2 + f"{mode}_keep.parquet"
    if os.path.exists(f):
        CM = cms(pd.read_parquet(f)); S = cms(pd.read_parquet(RO + f"{mode}_rrf012_5000.parquet"))
        ff = fans(CM, "012f", "all", "all")
        print(f"\n## {mode} keep: self-check vs stored rrf012_5000: 012f {100*CM['012f'].loc[ff,'recall@100'].mean():.3f} vs {100*S['012f'].loc[ff,'recall@100'].mean():.3f}; frozen {100*CM['rrf012_k10_w0.5'].loc[ff,'recall@100'].mean():.3f} vs {100*S['rrf012_k10_w0.5'].loc[ff,'recall@100'].mean():.3f}")
        vf = fans(CM, "012f", "all", "val")
        print("val pooled R@100:", {n: round(100*CM[n].loc[vf, 'recall@100'].mean(), 2) for n in CM})
        for a, b in [(n, "rrf012_k10_w0.5") for n in CM if n.startswith("ease") or n.startswith("rrf012ease")] + [("easekeep1000", "easedrop1000") if "easedrop1000" in CM else ("easekeep300", "easedrop300")]:
            tab(CM, a, b)
    f = C2 + f"{mode}_rp3.parquet"
    if os.path.exists(f):
        CM = cms(pd.read_parquet(f))
        for a, b in (("rrf012rp3_k10_w0.5", "rrf012_k10_w0.5"), ("rrf012rp3_k10_w1.0", "rrf012_k10_w0.5"), ("rrf012rp3_k10_w0.5", "012f"), ("rp3_b0.25", "rrf012_k10_w0.5")):
            print(f"\n## {mode} rp3 run"); tab(CM, a, b)
