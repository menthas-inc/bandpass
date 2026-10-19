"""H3 by bucket (val and train apart), uniform stratum; and the post hoc history router. 0 calls."""
import glob, pickle, sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd
from lib import evalkit as ek
import models as M
O = "/work/research/r3/embed/out/"; mode = sys.argv[1] if len(sys.argv) > 1 else "rh"
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]
ci, _ = M.core_items(G.X, 10); inc = np.zeros(len(G.ents), bool); inc[ci] = True
hl = pd.Series({c.fan: int(sum(inc[G.ent_index[e]] for e in c.history if e in G.ent_index)) for c in cs})
tot = pd.Series({c.fan: len(c.history) for c in cs})
B = pd.read_parquet(O + f"{mode}_base.parquet")
PAT = sys.argv[2] if len(sys.argv) > 2 else "ials_d256*"; NAME = sys.argv[3] if len(sys.argv) > 3 else "ials_d256_a0.01_l0.01_e16_pop0.1"
F = pd.concat([pd.read_parquet(p) for p in glob.glob(O + f"{mode}_k10_final_{PAT}_*.parquet")])
cm = lambda R, n: ek.case_metrics(R[R.ranker == n]).set_index("fan")
rp, il = cm(B, "rp3_b0.25"), cm(F, NAME)
print(NAME, mode)
rnd = np.random.default_rng(0)
def ci_(v):
    b = [v[rnd.integers(0, len(v), len(v))].mean() for _ in range(2000)]
    return f"{100*v.mean():+.2f} [{100*np.quantile(b,.025):+.2f}, {100*np.quantile(b,.975):+.2f}]"
for st in ("uniform", "R0", "ooe"):
    for bk in ("val", "train"):
        fans = [f for f in il.index if il.loc[f, "tag"] == bk and any(s == st for s, _ in ST.get(f, []))]
        d = (il.loc[fans, "recall@100"] - rp.loc[fans, "recall@100"]).values; h = hl[fans].values
        row = [f"{st} {bk} n={len(fans)}"]
        for lo, hi in ((3, 19), (20, 49), (50, 99), (100, 10**9)):
            m = (h >= lo) & (h <= hi)
            row.append(f"{lo}-{hi if hi < 1e8 else '+'}: n {m.sum()} {ci_(d[m]) if m.sum() > 5 else '-'}")
        # post hoc router: iALS when the fan's visible core history is >= 20, else rp3
        rt = np.where(h >= 20, il.loc[fans, "recall@100"].values, rp.loc[fans, "recall@100"].values) - rp.loc[fans, "recall@100"].values
        row.append(f"router(>=20) - rp3: {ci_(rt)}")
        print(" | ".join(row))
print("history quantiles (uniform): core", hl.quantile([.25, .5, .75]).tolist(), "all", tot.quantile([.25, .5, .75]).tolist())
