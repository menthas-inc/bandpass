"""Critic 2: does pop60m's margin over EASE*/RP3* shrink toward the recent (denser, deployment-like) cutoffs? 0 calls."""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
for tag, s in (("", "R0"), ("_20261018T004154", "uniform")):
    V = pd.concat([pd.read_parquet(x) for x in sorted(glob.glob(D + f"h4_val{tag}.parquet") + glob.glob(D + f"h4_val{tag}_ease.parquet"))]).drop_duplicates(["ranker", "fan", "origin", "target"])
    S = pd.read_parquet(D + f"h4_strata{tag}.parquet"); sf = S[S.stratum == s]; w = dict(zip(sf.fan, 1 / sf.pi))
    Tof = V.groupby(["fan", "origin"])["T"].first()
    M = pd.DataFrame({n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] for n, g in V.groupby("ranker")}).dropna()
    M = M[M.index.get_level_values(0).isin(w)]
    T = Tof.reindex(M.index).values; late = T >= ek.ms("2026-04-01")
    for nm, sel in (("2025-10..2026-03", ~late), ("2026-04..2026-09", late)):
        m = M[sel]; fan = m.index.get_level_values(0).values; fc, fi = pd.factorize(fan); fw = np.array([w[f] for f in fan])
        rng = np.random.default_rng(0); res = []
        for a, b in (("pop60m", "ease"), ("pop60m", "rp3"), ("pop60m", "012s"), ("hyb0.75", "ease")):
            d = (m[a] - m[b]).values; p = 100 * (d * fw).sum() / fw.sum(); B = []
            for _ in range(2000):
                k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc] * fw; B.append(100 * (d * k).sum() / k.sum())
            res.append(f"{a}-{b} {p:+.2f} [{np.quantile(B, .025):+.2f}, {np.quantile(B, .975):+.2f}]")
        print(f"{s} {nm}: {len(fi)} fans {len(m)} carts; levels pop60m {100*np.average(m.pop60m, weights=fw):.2f} ease {100*np.average(m.ease, weights=fw):.2f}; " + "; ".join(res))
