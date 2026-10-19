"""Critic 2: between-draw spread of E8's arm rates (page-sampling variance the fan bootstrap leaves out)."""
import os, numpy as np, pandas as pd
OUT = "/work/research/r2/crawl-clean/out"
d = pd.read_csv(os.path.join(OUT, "e8-fan.csv")); sz = pd.read_csv(os.path.join(OUT, "e8-sizes.csv")).set_index("T")
d = d[d.stratum == "uniform"]
P = d.pivot_table(index=["T", "fan", "ranker"], columns="set", values="r").reset_index()
P["m"] = P["T"].map(sz.m)
for rk, g in P.groupby("ranker"):
    for a in ("TAIL", "LOW", "ONE"):
        cols = [c for c in g.columns if isinstance(c, str) and c.startswith(f"B0+{a}#")]
        rates = [((g[c] - g["B0"]) / g.m * 1e5).mean() for c in cols]
        same = all(np.allclose(g[cols[0]], g[c]) for c in cols)
        print(f"{rk:18s} {a:4s} draws {len(cols)} rates " + " ".join(f"{x:+.2f}" for x in rates) + f"  sd {np.std(rates, ddof=1):.3f}  identical={same}")
# share of TAIL drawn per T
print((sz.m / sz.TAIL).round(2).tolist())
