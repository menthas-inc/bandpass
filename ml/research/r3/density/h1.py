"""H1: graph-ranker delta over popularity across k-cores 1, 2, 3, 5, 10 under RH-d (prereg.md). 0 calls."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, scipy.sparse as sp, time
import dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
log("cases", len(cases), "targets", sum(len(c.tgt) for c in cases), "edges", len(E))
g0 = dg.graph(E[E.src != "list"], cases, len(W["ents"]))
X0 = g0["X"]
f10, e10, _ = dg.kcore(X0, 10)
out, dens = [], []
for k in (1, 2, 3, 5, 10):
    if k == 1:
        g = g0
    else:
        fk, ek, _ = dg.kcore(X0, k)
        fk[g0["case_row"]] = True                       # cases keep their rows, restricted to the core's ents
        X = (sp.diags(fk.astype(np.float32)) @ X0 @ sp.diags(ek.astype(np.float32))).tocsr(); X.eliminate_zeros()
        keepf = set(g0["fans"][fk[:len(g0["fans"])]].tolist())
        e = g0["E"]; e = e[e.fan.isin(keepf) & ek[e.ent.values]]
        g = {"X": X, "fans": g0["fans"], "case_row": g0["case_row"], "E": e}
    d = dg.density(g["X"]); d["k"] = k; dens.append(d); log("k", k, d)
    s = dg.score(g, cases, NOW, mine, sub=e10).assign(k=k)
    out.append(s); log("k", k, s.drop(columns="fan").mean().round(4).to_dict())
pd.concat(out).to_parquet(dg.OUT + "h1.parquet"); pd.DataFrame(dens).to_csv(dg.OUT + "h1_density.csv", index=False)
log("done")
