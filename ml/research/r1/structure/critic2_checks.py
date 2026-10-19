"""Critic 2 reruns, 0 calls. ml/bin/py research/r1/structure/critic2_checks.py"""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "research/r1/structure/"; O = D + "out_rev/"
rng = np.random.default_rng(7)

def per_case(df, metric="recall@100"):
    m = {n: ek.case_metrics(g).reset_index(drop=False) for n, g in df.groupby("ranker")}
    return m

def boot(a, b, n=4000):
    d = a - b; idx = rng.integers(0, len(d), (n, len(d)))
    s = d[idx].mean(1); return d.mean(), np.percentile(s, [2.5, 97.5])

print("== P3 person album carts: per-cart differences")
p = pd.read_parquet(O + "port_person_cart_album.parquet"); p = p[p.tag == "pre"]
cm = {n: ek.case_metrics(g) for n, g in p.groupby("ranker")}
print(list(cm), cm["012|l2=0.01,steps=120"].columns.tolist())
a, b = cm["pop2|w=30,g=0.5"], cm["012|l2=0.01,steps=120"]
d = (a["recall@100"] - b["recall@100"]).values
print("n carts", len(d), "per-cart diff", np.round(np.sort(d), 1))
print("targets per cart", p[p.ranker == "pop2|w=30,g=0.5"].groupby("origin").size().values)
print("mean, CI", boot(a["recall@100"].values, b["recall@100"].values))
# leave-one-cart-out: max influence
loo = [np.delete(d, i).mean() for i in range(len(d))]
print("LOO min/max", round(min(loo), 2), round(max(loo), 2))
# target-pooled (micro) recall
for n, g in p.groupby("ranker"):
    print(n, "micro R@100", round(100 * (g["rank"].astype(float) < 100).mean(), 2), "n", len(g))
# carts with zero hits in both
print("carts where pop2 hits 0 at 100:", int((a["recall@100"] == 0).sum()), "012 hits 0:", int((b["recall@100"] == 0).sum()))
# 2021 carts for album? not run by them
print("== person band carts: cbpop vs pop2 identity")
cb = pd.read_parquet(O + "cb_person_cart_band.parquet"); pc = pd.read_parquet(O + "person_cart_band.parquet")
x = cb[cb.ranker == "cbpop|k=3,v=two"].sort_values(["origin", "target"]); y = pc[pc.ranker == "pop2|w=30,g=2"].sort_values(["origin", "target"])
print("rows", len(x), len(y), "rank identical:", (x["rank"].astype(float).fillna(-1).values == y["rank"].astype(float).fillna(-1).values).mean())
print("== S10 prediction: (rp3-cbpop)/(rp3-pop2) on R0-train")
for T in ("T1", "T2", "T3"):
    f = pd.read_parquet(O + f"fan_band_{T}.parquet"); c = pd.read_parquet(O + f"cb_band_{T}.parquet")
    print(T, sorted(f.tag.unique()), "rows", len(f), len(c))
