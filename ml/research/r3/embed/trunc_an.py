import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("/work/research/r3/embed/out/rh_trunc.parquet")
cm = {(n, k): ek.case_metrics(g).set_index("fan")["recall@100"] for (n, k), g in R.groupby(["ranker", "k"])}
rnd = np.random.default_rng(0)
def ci(v):
    b = [v[rnd.integers(0, len(v), len(v))].mean() for _ in range(2000)]; return f"{100*v.mean():+.2f} [{100*np.quantile(b,.025):+.2f}, {100*np.quantile(b,.975):+.2f}]"
fans = cm[("rp3_b0.25", -1)].index
for k in (-1, 40, 20, 10):
    r = cm[("rp3_b0.25", k)].loc[fans].values
    print(f"k {k:3d}: rp3 {100*r.mean():.2f}  iALS/pop0.1 {100*cm[('ials_pop0.1', k)].loc[fans].mean():.2f}  delta {ci(cm[('ials_pop0.1', k)].loc[fans].values - r)}  blend_z0.25 delta {ci(cm[('blend_z0.25', k)].loc[fans].values - r)}")
d40 = cm[("ials_pop0.1", 40)].loc[fans].values - cm[("rp3_b0.25", 40)].loc[fans].values
d10 = cm[("ials_pop0.1", 10)].loc[fans].values - cm[("rp3_b0.25", 10)].loc[fans].values
print("H7 DiD (40 - 10), paired by fan:", ci(d40 - d10))
b40 = cm[("blend_z0.25", 40)].loc[fans].values - cm[("rp3_b0.25", 40)].loc[fans].values; b10 = cm[("blend_z0.25", 10)].loc[fans].values - cm[("rp3_b0.25", 10)].loc[fans].values
print("blend z0.25 DiD (40 - 10):", ci(b40 - b10))
print("fold-in minus transductive (full history):", ci(cm[("ials_pop0.1", -1)].loc[fans].values - cm[("ials_pop0.1_transductive", -1)].loc[fans].values))
