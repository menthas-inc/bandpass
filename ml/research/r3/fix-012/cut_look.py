"""POST HOC: 012f at the 1,000 vs 3,000 candidate cut (same fit), RH, train and val uniform."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd
from lib import evalkit as ek
S = pd.read_parquet("/work/research/r3/fix-012/out/strata.parquet")
R = pd.read_parquet("/work/research/r3/fix-012/out/rh_cut.parquet")
B = pd.read_parquet("/work/research/r3/fix-012/out/rh.parquet"); B = B[B.ranker.isin(["012f", "rp3b0.25"])]
for b in ("train", "val"):
    f = set(S[(S.bucket == b) & (S.stratum == "uniform")].fan)
    X = pd.concat([R[R.fan.isin(f)], B[B.fan.isin(f)]])
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20", "ndcg@20", "reached"]] for n, g in X.groupby("ranker")}, axis=1).dropna()
    print(b, len(M), (100 * M.mean()).unstack().round(2).to_string())
    fans = M.index.get_level_values(0).values; fc, fi = pd.factorize(fans); rng = np.random.default_rng(0)
    for a, c in (("012f-cut3000", "012f-cut1000"), ("012f-cut3000", "rp3b0.25"), ("012f-cut1000", "012f")):
        for m in ("recall@100", "recall@20"):
            d = 100 * (M[(a, m)] - M[(c, m)]).values
            Bs = [d[np.concatenate([np.flatnonzero(fc == k) for k in []])].mean() if False else (d * np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc]).sum() / len(fi) for _ in range(2000)]
            print(f"  {a} - {c} {m}: {d.mean():+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}]")
