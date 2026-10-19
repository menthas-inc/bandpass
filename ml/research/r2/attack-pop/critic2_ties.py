"""Critic 2: how big is pop2's tie block at the rank-100 boundary (evaluate breaks ties by entity index, tie_seed None)?"""
import pickle, sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from lib import evalkit as ek
from run_lib import pop2
W, rel, req = pickle.load(open("/work/research/r2/attack-pop/fanW.pkl", "rb"))
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
for d in ("2025-10-01", "2026-03-01", "2026-09-01"):
    T = ek.ms(pd.Timestamp(d, tz="UTC")); G = ek.as_of(W, T, "album")
    ex = {G.ent_index[e] for e in mine if e in G.ent_index}
    s = pop2(G)[0].astype(np.float64); s[list(ex)] = -np.inf
    o = np.sort(s[np.isfinite(s) & (s > 0)])[::-1]
    v = o[99]; above = (o > v).sum(); block = (o == v).sum()
    print(d, "score@100", round(v, 4), "strictly above", above, "tie block at the boundary", block, "distinct values in top 100", len(np.unique(o[:100])))
