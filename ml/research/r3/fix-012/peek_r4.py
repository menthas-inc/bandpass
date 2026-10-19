import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
R = pd.read_parquet(D + "smoke_r4_rh.parquet"); K = pd.read_parquet(D + "smoke_r4kind_rh.parquet")
O = pd.concat([pd.read_parquet(D + "rh.parquet"), pd.read_parquet(D + "rh_blend.parquet")])
f = set(R.fan)
for n in ("012f", "blend", "rp3b0.2"):
    a = ek.case_metrics(R[R.ranker == n])["recall@100"].mean(); b = ek.case_metrics(O[(O.ranker == n) & O.fan.isin(f)])["recall@100"].mean()
    print(n, round(100 * a, 3), round(100 * b, 3))
M = ek.case_metrics
print({n: round(100 * M(g)["recall@100"].mean(), 2) for n, g in R.groupby("ranker")})
print(K.kind.value_counts().to_dict(), K.head(3).to_dict("records"))
X = R.merge(K, on=["fan", "origin", "target"]); X["h"] = X["rank"].fillna(np.inf) < 20
print((100 * X.groupby(["kind", "ranker"]).h.mean()).unstack(0).round(1).to_string())
G = pd.read_parquet(D + "smoke_r4grid_rh.parquet"); print(G.ranker.nunique(), G.fan.nunique())
