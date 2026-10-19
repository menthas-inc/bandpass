import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
R = pd.read_parquet(dg.OUT + "h2.parquet"); g = R[(R.cand == "all") & (R.frac <= 0.25)]
fr = sorted(g.frac.unique()); x = np.log2(fr); xc = x - x.mean()
M = (g.pivot(index="fan", columns="frac", values="RP3*") - g.pivot(index="fan", columns="frac", values="pop"))[fr].values
print("RP3* slope over 1/16..1/4", dg.fmt(dg.boot_mean((M * xc).sum(1) / (xc ** 2).sum())))
