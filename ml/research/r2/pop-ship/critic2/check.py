"""Critic 2: H4 rows re-read. Two-way (fan x cutoff) bootstrap, per-cutoff deltas, R@20 / nDCG@20, fan-equal weights. 0 calls."""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
for tag, strata in (("", ["R0", "ooe", "offw"]), ("_20261018T004154", ["uniform"])):
    V = pd.concat([pd.read_parquet(x) for x in sorted(glob.glob(D + f"h4_val{tag}.parquet") + glob.glob(D + f"h4_val{tag}_ease.parquet"))])
    V = V.drop_duplicates(["ranker", "fan", "origin", "target"])
    S = pd.read_parquet(D + f"h4_strata{tag}.parquet")
    Tof = V.groupby(["fan", "origin"])["T"].first()
    out = {}
    for n, g in V.groupby("ranker"):
        out[n] = ek.case_metrics(g).set_index(["fan", "origin"])
    names = ["pop60m", "rp3", "ease", "012s", "hyb0.75"]
    for s in strata:
        sf = S[S.stratum == s]; w = dict(zip(sf.fan, 1 / sf.pi))
        for metric in ("recall@100", "recall@20", "ndcg@20"):
            M = pd.DataFrame({n: out[n][metric] for n in names}).dropna()
            M = M[M.index.get_level_values(0).isin(w)]
            fan = M.index.get_level_values(0).values; T = Tof.reindex(M.index).values
            fw = np.array([w[f] for f in fan])
            fc, fi = pd.factorize(fan); tc, ti = pd.factorize(T)
            pt = lambda a, b, wt: 100 * ((M[a] - M[b]).values * wt).sum() / wt.sum()
            rng = np.random.default_rng(0)
            pairs = [("pop60m", "012s"), ("pop60m", "ease"), ("pop60m", "rp3"), ("hyb0.75", "pop60m"), ("hyb0.75", "ease")]
            B = {p: [] for p in pairs}
            for _ in range(2000):
                kf = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))
                kt = np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))
                wt = fw * kf[fc] * kt[tc]
                for p in pairs:
                    B[p].append(pt(*p, wt) if wt.sum() else np.nan)
            print(f"## {s} {metric}: {len(fi)} fans, {len(M)} carts, {len(ti)} cutoffs (two-way fan x cutoff bootstrap)")
            for p in pairs:
                b = np.array(B[p]); print(f"  {p[0]} - {p[1]}: {pt(*p, fw):+.2f} [{np.nanquantile(b, .025):+.2f}, {np.nanquantile(b, .975):+.2f}]")
            if metric == "recall@100":
                # fan-equal: each fan weight w / n_carts
                nc = pd.Series(fan).map(pd.Series(fan).value_counts()).values
                for p in pairs[:3]:
                    print(f"  fan-equal {p[0]} - {p[1]}: {pt(*p, fw / nc):+.2f}")
                d = pd.DataFrame({"T": T, "w": fw, "d012": (M["pop60m"] - M["012s"]).values, "dE": (M["pop60m"] - M["ease"]).values})
                pc = d.groupby("T").apply(lambda x: pd.Series({"n": len(x), "pop-012s": 100 * (x.d012 * x.w).sum() / x.w.sum(), "pop-ease": 100 * (x.dE * x.w).sum() / x.w.sum()}), include_groups=False)
                pc.index = pd.to_datetime(pc.index, unit="ms").date
                print(pc.round(2).to_string())
