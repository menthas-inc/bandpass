"""A7: pop60m - RP3 b 0.1 on val R0 under TC, fan and two-way intervals (stored rows). 0 calls."""
import glob, sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet"); f = set(S[(S.bucket == "val") & (S.stratum == "R0")].fan)
R = pd.concat([pd.read_parquet(p) for p in glob.glob(D + "tc_*.parquet") if "_ease" not in p and "_blend" not in p]); R = R[R.fan.isin(f) & R.ranker.isin(["pop60m", "rp3b0.1", "ease1000"])]
R = pd.concat([R, pd.concat([pd.read_parquet(p) for p in glob.glob(D + "tc_*_ease.parquet")])]); R = R[R.fan.isin(f)]
M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] for n, g in R.groupby("ranker")}, axis=1).dropna()
T = R.groupby(["fan", "origin"]).T.first().reindex(M.index).values
fc, fi = pd.factorize(M.index.get_level_values(0)); tc, ti = pd.factorize(T)
for b in ("rp3b0.1", "ease1000"):
    d = 100 * (M.pop60m - M[b]).values; rng = np.random.default_rng(0); B1, B2 = [], []
    for _ in range(2000):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float); B1.append((d * k).sum() / k.sum())
        k2 = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]; B2.append((d * k2).sum() / k2.sum())
    print(f"val R0 TC ({len(M)} carts, {len(fi)} fans) pop60m - {b}: {d.mean():+.2f} fan [{np.quantile(B1,.025):+.2f}, {np.quantile(B1,.975):+.2f}] two-way [{np.quantile(B2,.025):+.2f}, {np.quantile(B2,.975):+.2f}]")
