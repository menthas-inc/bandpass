"""Critic 2: fixed 012 against the direction's buggy 012s, EASE* and pop60m on the same R0 carts (2026-05, 07, 09)."""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
N = pd.read_parquet(D + "critic2_nofill_h4.parquet")
V = pd.concat([pd.read_parquet(D + "h4_val.parquet"), pd.read_parquet(D + "h4_val_ease.parquet")]).drop_duplicates(["ranker", "fan", "origin", "target"])
V = V[V.ranker.isin(["012s", "ease", "hyb0.75", "rp3"]) & V["T"].isin(N["T"].unique())]
R = pd.concat([N, V])
M = pd.DataFrame({n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] for n, g in R.groupby("ranker")}).dropna()
print(len(M), "carts", {c: round(100 * M[c].mean(), 2) for c in M})
fan = M.index.get_level_values(0).values; fc, fi = pd.factorize(fan); rng = np.random.default_rng(0)
K = [np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc] for _ in range(2000)]
for a, b in (("012s-nofill", "012s"), ("pop60m", "012s-nofill"), ("ease", "012s-nofill"), ("hyb0.75", "012s-nofill"), ("pop60m", "ease")):
    d = (M[a] - M[b]).values; B = [100 * (d * k).sum() / k.sum() for k in K]
    print(f"{a} - {b}: {100*d.mean():+.2f} [{np.quantile(B,.025):+.2f}, {np.quantile(B,.975):+.2f}]")
