"""POST HOC: newband.py's split under TC (train uniform carts): a target is "known band" if an album the fan bought before
the cart shares its band (page edges before the cart start, as carts.cases_at builds the history).
    ml/bin/py research/r3/fix-012/newband_tc.py"""
import glob, pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet")
tr = set(S[(S.bucket == "train") & (S.stratum == "uniform")].fan)
W = pickle.load(open(D + "W.pkl", "rb"))
to = ek.unit_of(W, "album"); band = W.meta["band"].to_dict()
bo = lambda e: band.get(e, band.get(e, None))
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(tr)]
hist = {int(f): (g.t.values, np.array([band.get(to(k)) or band.get(k) for k in g.key.values])) for f, g in P.groupby("fan")}
del W, P
R = pd.concat([pd.read_parquet(p) for p in glob.glob(D + "tc_*.parquet")])
R = R[R.fan.isin(tr) & R.ranker.isin(["012f", "rp3b0.1", "ease1000", "blend"])]
tb = {}
for (f, o), g in R.groupby(["fan", "origin"]):
    t, b = hist[int(f)]; tb[(f, o)] = set(b[t < o])
R["kind"] = ["known" if band.get(x) in tb[(f, o)] else "new" for f, o, x in zip(R.fan, R.origin, R.target)]
R["hit"] = R["rank"].fillna(np.inf) < 100
print("TC train uniform: target share", R[R.ranker == "blend"].kind.value_counts(normalize=True).round(3).to_dict())
print((100 * R.groupby(["kind", "ranker"]).hit.mean()).unstack().round(2).to_string())
for a, b in (("blend", "rp3b0.1"), ("012f", "rp3b0.1")):
    for kind in ("new", "known"):
        X = R[R.kind == kind].pivot_table(index=["fan", "origin", "target"], columns="ranker", values="hit", aggfunc="first").dropna()
        d = (X[a].astype(float) - X[b].astype(float)).groupby(level=0).agg(["sum", "size"])
        rng = np.random.default_rng(0); Bs = []
        for _ in range(2000):
            k = rng.integers(0, len(d), len(d)); Bs.append(100 * d["sum"].values[k].sum() / d["size"].values[k].sum())
        print(f"  {a} - {b}, {kind}-band targets: {100 * d['sum'].sum() / d['size'].sum():+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}] (fan bootstrap)")
