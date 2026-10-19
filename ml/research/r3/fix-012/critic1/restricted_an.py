"""Critic 1: new-band hits@100 per 100 new-band targets, masked (both lists without history bands) and unmasked, with
fan-bootstrap intervals of 012f - RP3; known-band slots in each top 100."""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
mode = sys.argv[1]; D = "/work/research/r3/fix-012/critic1/"
R = pd.read_parquet(D + f"restricted_{mode}.parquet"); R["hit"] = R["rank"].fillna(np.inf) < 100
R["hit20"] = R["rank"].fillna(np.inf) < 20
print(mode, "new-band targets", R[(R.ranker == "012f") & (R.list == "masked")].shape[0])
print((100 * R.groupby(["list", "ranker"])[["hit", "hit20"]].mean()).round(2).to_string())
print("ranked at all:", (100 * R.groupby(["list", "ranker"])["rank"].apply(lambda s: s.notna().mean())).round(1).to_dict())
for lst in ("unmasked", "masked"):
    X = R[R.list == lst].pivot_table(index=["fan", "target"], columns="ranker", values="hit", aggfunc="first").dropna().astype(float)
    for b in ("rp3b0.25", "rp3b0.2"):
        d = (X["012f"] - X[b]).groupby(level=0).agg(["sum", "size"]); rng = np.random.default_rng(0)
        Bs = [100 * d["sum"].values[k].sum() / d["size"].values[k].sum() for k in (rng.integers(0, len(d), len(d)) for _ in range(2000))]
        print(f"  {lst}: 012f - {b}: {100 * d['sum'].sum() / d['size'].sum():+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}]")
# masked vs unmasked within ranker (what masking buys each)
for r in ("012f", "rp3b0.2"):
    X = R[R.ranker == r].pivot_table(index=["fan", "target"], columns="list", values="hit", aggfunc="first").dropna().astype(float)
    print(f"  {r}: masked - unmasked {100 * (X.masked - X.unmasked).mean():+.2f}")
S = pd.read_parquet(D + f"slots_{mode}.parquet")
print("known-band albums in the top 100 (mean per fan):", S.groupby("ranker").known_in_top.mean().round(1).to_dict(), "top_n", S.groupby("ranker").top_n.mean().round(1).to_dict())
