"""Critic 2: within masked RP3, is b 0.2 the right penalty for the discovery list? TC two-way, RH/RHC fan; new-band @100/@20."""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet"); S = S[S.stratum == "uniform"]; BK = dict(zip(S.fan, S.bucket))
KEY = ["fan", "origin", "target"]
def boot(U, d, two, n=2000):
    fc, fi = pd.factorize(U.fan.values); rng = np.random.default_rng(0)
    tc, ti = pd.factorize(U["T"].values) if two else (None, None); B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if two: k = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        B.append((d * k).sum() / k.sum())
    return f"{d.mean():+.2f} [{np.quantile(B, .025):+.2f}, {np.quantile(B, .975):+.2f}]"
for mode, rp, kp in (("tc", "r4_tc_*.parquet", "r4kind_tc_*.parquet"), ("rh", "r4_rh_p*.parquet", "r4kind_rh_p*.parquet"), ("rhc", "r4_rhc_p*.parquet", "r4kind_rhc_p*.parquet")):
    two = mode == "tc"; k2 = KEY + (["T"] if two else [])
    R = pd.concat([pd.read_parquet(p) for p in glob.glob(D + rp)]); K = pd.concat([pd.read_parquet(p) for p in glob.glob(D + kp)])
    R = R[R.ranker.isin(["rp3b0.1|m", "rp3b0.2|m", "rp3b0.25|m"])]
    J = K[K.kind == "new"][k2].merge(R, on=k2)
    for at in (100, 20):
        J["h"] = 100 * (J["rank"] <= at).fillna(False)
        P = J.pivot_table(index=k2, columns="ranker", values="h").reset_index()
        if not two: P["T"] = 0
        for bk in ("train", "val"):
            U = P[P.fan.map(BK) == bk]
            print(mode, bk, f"@{at}", "b0.1|m - b0.2|m", boot(U, (U["rp3b0.1|m"] - U["rp3b0.2|m"]).values, two), "| b0.25|m - b0.2|m", boot(U, (U["rp3b0.25|m"] - U["rp3b0.2|m"]).values, two))
