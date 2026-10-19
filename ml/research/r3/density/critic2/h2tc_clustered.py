"""Critic 2: TC slope per doubling with fans resampled jointly across cutoffs (h2tc.py resamples each cutoff alone)."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
X = pd.read_parquet(dg.OUT + "h2tc.parquet").sort_values(["cut", "frac", "fan"])
fans = np.unique(X.fan); fi = {f: i for i, f in enumerate(fans)}
per = {}
for c, dc in X.groupby("cut"):
    fr = sorted(dc.frac.unique()); x = np.log2([dc[dc.frac == f].fans.iloc[0] for f in fr])
    D = np.stack([(lambda q: q["RP3*"].values - q[max(("pop", "pop60"), key=lambda k: q[k].mean())].values)(dc[dc.frac == f]) for f in fr])
    per[c] = (x, D, np.array([fi[f] for f in dc[dc.frac == fr[0]].fan]))
rng = np.random.default_rng(2); bs = []
for _ in range(2000):
    w = np.bincount(rng.integers(0, len(fans), len(fans)), minlength=len(fans)).astype(float)
    bs.append(np.mean([np.polyfit(x, (D * w[ix]).sum(1) / w[ix].sum(), 1)[0] for x, D, ix in per.values()]))
pt = np.mean([np.polyfit(x, D.mean(1), 1)[0] for x, D, ix in per.values()])
print(f"TC slope per doubling, fan-clustered: {pt*100:+.2f} [{np.percentile(bs,2.5)*100:+.2f}, {np.percentile(bs,97.5)*100:+.2f}]")
