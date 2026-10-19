"""H3: depth (second pages) vs fan-out (new uniform fans' first pages), per call, pages only (prereg.md). 0 calls.
    ml/bin/py h3.py [full|eighth]"""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, time
import dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
which = sys.argv[1] if len(sys.argv) > 1 else "full"
cf = {c.fan for c in cases}
EP = E[E.src != "list"]
D = EP[(EP.req == "depth-probe") & ~EP.fan.isin(cf)]
Dfans = set(D.fan.unique()); nD = int(D.rid.nunique())
paged = set(EP.fan[EP.src == "p1"].unique())
Fpop = sorted(f for f in W["uni"] if dg.bucket(f) != "val" and f not in Dfans and f in paged)
base = EP[~EP.fan.isin(Fpop) & ~EP.rid.isin(D.rid.unique())]
if which == "eighth":
    keep = {f for f in base.fan.unique() if dg.md5(f"r3-density-h2:{f}") < 1 / 8} | cf | Dfans
    base = base[base.fan.isin(keep)]
log(which, "D pages", nD, "D fans", len(Dfans), "F population", len(Fpop), "base fans", base.fan.nunique())
F1 = EP[EP.fan.isin(Fpop) & (EP.src == "p1")]
newest = F1.groupby("fan").rid.max(); F1 = F1[F1.rid.isin(set(newest.values))]
_, U10, _ = dg.kcore(dg.graph(EP, cases, len(W["ents"]))["X"], 10)
rows, dens = [], []
def run(name, e, r=0):
    g = dg.graph(e, cases, len(W["ents"]))
    d = dg.density(g["X"]) | {"cond": name, "draw": r}; dens.append(d)
    s = dg.score(g, cases, NOW, mine, rankers=("pop", "RP3*"), sub=U10).assign(cond=name, draw=r)
    rows.append(s); log(name, r, {k: d[k] for k in ("fans", "ents", "edges", "k10_edges")}, s[["pop", "RP3*", "reach"]].mean().round(4).to_dict())
run("base", base)
run("depth", pd.concat([base, D]))
rng = np.random.default_rng(3)
for r in range(20):
    pick = rng.choice(Fpop, nD, replace=False)
    run("fanout", pd.concat([base, F1[F1.fan.isin(pick)]]), r)
pd.concat(rows).to_parquet(dg.OUT + f"h3_{which}.parquet"); pd.DataFrame(dens).to_csv(dg.OUT + f"h3_{which}_density.csv", index=False)
log("done")
