import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg, os
R = pd.read_parquet(dg.OUT + "h4train.parquet")
b = R[R.policy == "base"].sort_values("fan"); db = (b["RP3*"] - b["pop"]).values
G = {p: (g.sort_values("fan")["RP3*"] - g.sort_values("fan")["pop"]).values - db for p, g in R[R.policy != "base"].groupby("policy")}
print(f"train-bucket uniform cases {len(b)}, base RP3* {b['RP3*'].mean()*100:.2f} pop {b['pop'].mean()*100:.2f} reach {b.reach.mean()*100:.1f}")
for p, d in G.items():
    print(f"  {p:13s} gain at 1,500 calls {dg.fmt(dg.boot_mean(d))}")
for a, c in (("v1", "overlap-first"), ("v1", "v0"), ("uniform", "v0"), ("design-v3", "v0"), ("ring-pages", "v0"), ("v1", "uniform")):
    print(f"  {a} minus {c}: {dg.fmt(dg.boot_mean(G[a] - G[c]))}")
if os.path.exists(dg.OUT + "h2_train.parquet"):
    H = pd.read_parquet(dg.OUT + "h2_train.parquet"); fr = sorted(H.frac.unique()); x = np.log2(fr); xc = x - x.mean()
    M = (H.pivot(index="fan", columns="frac", values="RP3*") - H.pivot(index="fan", columns="frac", values="pop"))[fr].values
    print("H2 train: RP3* minus pop per frac", [round(v * 100, 2) for v in M.mean(0)], "slope per doubling", dg.fmt(dg.boot_mean((M * xc).sum(1) / (xc ** 2).sum())))
