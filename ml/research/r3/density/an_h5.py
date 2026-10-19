import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
R = pd.read_parquet(dg.OUT + "h5.parquet"); Dn = pd.read_csv(dg.OUT + "h5_density.csv")
for pages, g in R.groupby("pages"):
    base = g[g.N == 15].set_index("fan")
    for N, x in g.groupby("N"):
        x = x.set_index("fan").loc[base.index]
        bp = "pop" if x["pop"].mean() >= x["pop60"].mean() else "pop60"
        d = x["RP3*"] - x[bp]; d15 = d - (base["RP3*"] - base[bp])
        n = Dn[(Dn.pages == pages) & (Dn.N == N)].iloc[0]
        print(f"{pages:5s} N {N if N < 1e8 else 'all':>4}  selected {n.selected:6d}  coverage {n.coverage:.2f}  paged fans {n.fans:6d}  RP3* {x['RP3*'].mean()*100:5.2f}  delta {dg.fmt(dg.boot_mean(d.values))}  vs N15 {dg.fmt(dg.boot_mean(d15.values))}  reach {x.reach.mean()*100:.1f}")
