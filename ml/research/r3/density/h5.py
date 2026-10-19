"""H5 (prereg addendum 1): the extension's per-list fan count N and list pages (first vs all), simulated. 0 calls."""
import sys, glob; sys.path.insert(0, "/work/research/r3/density"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd, time
import dg
from lib.bpdata import load_export
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
cf = {c.fan for c in cases}
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
x = load_export(); own = set(x.owned.key) | set(x.wished)
LR = R[(R.endpoint == "collectors") & R.key.isin(own)]
key_of = dict(zip(LR.rid, LR.key)); deep_of = dict(zip(LR.rid, LR.deep))
L = E[(E.src == "list") & E.rid.isin(key_of)].copy()
L["key"] = L.rid.map(key_of); L["deep"] = L.rid.map(deep_of)
EP = E[E.src != "list"]; paged = set(EP.fan[EP.src == "p1"].unique())
log("person lists", L.key.nunique(), "memberships", len(L), "deep share", round(L.deep.mean(), 3))
_, U10, _ = dg.kcore(dg.graph(EP, cases, len(W["ents"]))["X"], 10)
rows, info, sets = [], [], {}
for pages in ("first", "all"):
    Lp = L if pages == "all" else L[~L.deep]
    m = Lp[["key", "fan"]].drop_duplicates()
    m = m[~m.fan.isin(cf)]
    shared = m.groupby("fan").size()
    m["s"] = m.fan.map(shared).values; m["h"] = [dg.md5(f"r3-density-h5:{f}") for f in m.fan.values]
    m = m.sort_values(["key", "s", "h"], ascending=[True, False, True])
    m["r"] = m.groupby("key").cumcount()
    for N in (5, 15, 30, 60, 10 ** 9):
        S = set(m.fan[m.r < N].unique()); sets[(pages, N)] = S
        cov = len(S & paged) / max(len(S), 1)
        g = dg.graph(EP[EP.fan.isin(S)], cases, len(W["ents"]))
        d = dg.density(g["X"]) | {"pages": pages, "N": N, "selected": len(S), "coverage": cov}
        info.append(d)
        s = dg.score(g, cases, NOW, mine, rankers=("pop", "pop60", "RP3*", "rp3"), sub=U10).assign(pages=pages, N=N)
        rows.append(s); log(pages, N, {k: d[k] for k in ("selected", "coverage", "fans", "edges", "k10_edges")}, s[["pop", "pop60", "RP3*", "rp3", "reach"]].mean().round(4).to_dict())
for N in (5, 15, 30, 60, 10 ** 9):
    a, b = sets[("first", N)], sets[("all", N)]
    log("jaccard first vs all, N", N, round(len(a & b) / max(len(a | b), 1), 3))
pd.concat(rows).to_parquet(dg.OUT + "h5.parquet"); pd.DataFrame(info).to_csv(dg.OUT + "h5_density.csv", index=False)
log("done")
