"""Critic 1: under TC, do the graph rankers beat popularity at all (two-way)? Train and val uniform, R@100."""
import glob, sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet")
R = pd.concat([pd.read_parquet(p) for p in glob.glob(D + "tc_*.parquet")])
for b in ("train", "val"):
    f = set(S[(S.bucket == b) & (S.stratum == "uniform")].fan)
    X = R[R.fan.isin(f) & R.ranker.isin(["012f", "rp3b0.1", "rp3b0.0", "ease1000", "pop60m", "blend"])]
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] for n, g in X.groupby("ranker")}, axis=1).dropna()
    T = X.groupby(["fan", "origin"]).T.first().reindex(M.index).values
    fc, fi = pd.factorize(M.index.get_level_values(0).values); tc, ti = pd.factorize(T)
    print(b, len(M), "cases", len(fi), "fans", "per-cutoff cases", np.bincount(tc).tolist())
    for a, c in (("rp3b0.1", "pop60m"), ("ease1000", "pop60m"), ("rp3b0.0", "pop60m"), ("blend", "pop60m")):
        if a not in M: continue
        d = 100 * (M[a] - M[c]).values; rng = np.random.default_rng(0); B1, B2 = [], []
        for _ in range(2000):
            k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
            B1.append((d * k).sum() / k.sum())
            k2 = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
            B2.append((d * k2).sum() / max(k2.sum(), 1e-12))
        print(f"  {a} - {c}: {d.mean():+.2f} fan [{np.quantile(B1,.025):+.2f}, {np.quantile(B1,.975):+.2f}] two-way [{np.quantile(B2,.025):+.2f}, {np.quantile(B2,.975):+.2f}]")
    # per cutoff, 012f - rp3b0.1
    for t in ti:
        mk = T == t
        print("   cutoff", pd.Timestamp(t, unit="ms").date(), "n", mk.sum(), "012f-rp3b0.1 %+.2f" % (100 * (M["012f"] - M["rp3b0.1"]).values[mk].mean()), "rp3b0.1-pop %+.2f" % (100 * (M["rp3b0.1"] - M["pop60m"]).values[mk].mean()))
