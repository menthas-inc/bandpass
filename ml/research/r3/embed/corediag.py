"""Where the baselines' hits fall: inside or outside the k10 core (val). 0 calls."""
import pickle, sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd
import models as M
S = pickle.load(open("/work/research/r3/embed/out/split_rh.pkl", "rb")); G = S["G"]
deg = np.asarray(G.X.sum(0)).ravel()
for k in (10, 5):
    ci, _ = M.core_items(G.X, k); core = {G.ents[j] for j in ci}
    R = pd.read_parquet("/work/research/r3/embed/out/rh_base.parquet"); R = R[R.tag == "val"]
    R["core"] = R.target.isin(core)
    for n, g in R.groupby("ranker"):
        hit = g["rank"].fillna(1e9) < 100
        print(f"k{k} {n}: targets in core {g.core.mean():.3f}; hits@100 {hit.sum()}, of them in core {hit[g.core].sum()} ({hit[g.core].sum() / max(hit.sum(), 1):.2f}); micro R@100 core-only {hit[g.core].mean():.4f}, non-core {hit[~g.core].mean():.4f}")
