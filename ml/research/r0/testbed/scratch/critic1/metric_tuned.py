"""Critic 1: every paired difference against the popularity config tuned for that same metric (selected at T1, applied at T2)."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "research/r0/testbed/"
fam = lambda n: n.split("|")[0]
mean = lambda r, m: ek.case_metrics(r)[m].mean()
sel = {"band": "rp3|a=0.75,b=0.0", "label": "ease|l=300", "album": "rp3|a=0.5,b=0.0", "track": "ease|l=1000"}
for u, co in sel.items():
    f1, f2, p = pd.read_parquet(f"{D}out/fan_{u}.parquet"), pd.read_parquet(f"{D}out_T2/fan_{u}.parquet"), pd.read_parquet(f"{D}out/person_{u}.parquet")
    p = p[p.tag == "pre"]
    pops = [n for n in f1.ranker.unique() if fam(n) == "pop"]
    for m in ("recall@100", "auc"):
        bp = max(pops, key=lambda n: mean(f1[f1.ranker == n], m))
        r = [u, m, "pop tuned for it:", bp]
        for name, d in (("T1", f1), ("T2", f2), ("person", p)):
            x = np.array(ek.paired(d[d.ranker == co], d[d.ranker == bp], m, 2000)) * 100
            r.append(f"{name} {x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}]")
        print(" | ".join(map(str, r)))
