import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
R = pd.read_parquet(dg.OUT + "h1.parquet")
base = R[R.k == 1].set_index("fan")
for suf in ("", "_sub"):
    print("targets:", "all" if not suf else "inside the 10-core")
    for k, g in R.groupby("k"):
        g = g.set_index("fan").loc[base.index]
        bp = "pop" if g["pop" + suf].mean() >= g["pop60" + suf].mean() else "pop60"
        m = g["RP3*" + suf].notna()
        d = (g["RP3*" + suf] - g[bp + suf])[m].values
        d1 = ((g["RP3*" + suf] - g[bp + suf]) - (base["RP3*" + suf] - base[bp + suf]))[m].dropna().values
        print(f"  k {k:2d}  RP3* {g['RP3*'+suf][m].mean()*100:5.2f}  best pop ({bp}) {g[bp+suf][m].mean()*100:4.2f}  delta {dg.fmt(dg.boot_mean(d))}  vs k1 {dg.fmt(dg.boot_mean(d1))}  rp3-bestpop {dg.fmt(dg.boot_mean((g['rp3'+suf]-g[bp+suf])[m].values))}  reach {g.reach.mean()*100:4.1f}  n {m.sum()}")
