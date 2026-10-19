"""H4-post (not preregistered): do ring lists help when only their memberships of paged fans enter (no list-only rows)?"""
import sys, csv, glob; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, time, dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ringL = R[(R.requester == "bg-ring") & (R.endpoint == "collectors")]
lg = pd.read_csv("/work/data/policies/ring/log.csv"); lg = lg[lg.kind == "list"]
rid = dict(zip(ringL.key, ringL.rid)); order = [rid[k] for k in dict.fromkeys(lg.key) if k in rid]
Bfull = E[E.src != "list"]                       # full pages graph as the base here: lists on top of everything paged
_, U10, _ = dg.kcore(dg.graph(Bfull, cases, len(W["ents"]))["X"], 10)
out = []
for b in (0, 3000, len(order)):
    e = pd.concat([Bfull, E[E.rid.isin(set(order[:b]))]])
    g = dg.graph(e, cases, len(W["ents"]), min_list=10 ** 9)   # list-only fans never become rows
    s = dg.score(g, cases, NOW, mine, rankers=("pop", "RP3*"), sub=U10).assign(lists=b); out.append(s)
    log(b, "edges", g["X"].nnz, s[["pop", "RP3*", "reach"]].mean().round(4).to_dict())
pd.concat(out).to_parquet(dg.OUT + "h4post.parquet")
