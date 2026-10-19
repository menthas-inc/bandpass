"""POST HOC: where the blend's and 012f's gains come from. Each target is "known band" (some history album shares its
band) or "new band". Hits@100 per 100 targets of each kind, train uniform, RH and RHC (from the stored rows).
    ml/bin/py research/r3/fix-012/newband.py"""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet")
tr = set(S[(S.bucket == "train") & (S.stratum == "uniform")].fan)
for mode in ("rh", "rhc"):
    G, cs = pickle.load(open(D + f"{mode}_Gcs.pkl", "rb"))
    band = G.attrs["band"].to_dict() if False else dict(zip(G.ents, G.attrs["band"].values))
    hb = {c.fan: {band.get(e) for e in c.history} for c in cs if c.fan in tr}
    R = pd.concat([pd.read_parquet(D + f"{mode}{x}.parquet") for x in ("", "_ease", "_blend")])
    R = R[R.fan.isin(tr) & R.ranker.isin(["012f", "rp3b0.2", "ease1000", "blend"])]
    R["kind"] = [("known" if band.get(t) in hb[f] else "new") for f, t in zip(R.fan, R.target)]
    R["hit"] = R["rank"].fillna(np.inf) < 100
    g = R.groupby(["kind", "ranker"]).hit.agg(["mean", "size"])
    share = R[R.ranker == "blend"].kind.value_counts(normalize=True).round(3).to_dict()
    print(f"\n{mode} train uniform: target share {share}; hits@100 per 100 targets")
    print((100 * g["mean"]).unstack().round(2).to_string())
    # fan bootstrap of blend - rp3b0.2 on new-band targets only (micro hits per fan)
    for a, b in (("blend", "rp3b0.2"), ("012f", "rp3b0.2"), ("blend", "ease1000")):
        for kind in ("new", "known"):
            X = R[R.kind == kind].pivot_table(index=["fan", "target"], columns="ranker", values="hit", aggfunc="first").dropna()
            d = (X[a].astype(float) - X[b].astype(float)).groupby(level=0).agg(["sum", "size"])
            fi = d.index.values; rng = np.random.default_rng(0); Bs = []
            for _ in range(2000):
                k = rng.integers(0, len(fi), len(fi)); Bs.append(100 * d["sum"].values[k].sum() / d["size"].values[k].sum())
            print(f"  {a} - {b}, {kind}-band targets: {100 * d['sum'].sum() / d['size'].sum():+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}]")
