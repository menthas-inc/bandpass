"""Prereg addendum 2, A3: EASE at lambda 300 and 3000 under TC (six strict cutoffs, uniform carts), dual form (easec).
    ml/bin/py research/r3/fix-012/tc_ease_grid.py   -> out/tc_<T>_ease<lam>.parquet"""
import os
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(v, "3")
import gc, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import pandas as pd
from lib import evalkit as ek
import score as SC, carts
from easec import EASEc
W = pickle.load(open(SC.WPKL, "rb")); ST, design = SC.strata(W)
fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
uni = {f for f, v in ST.items() if any(s == "uniform" for s, _ in v)}
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
C = carts.fan_carts(W, fans)
for T in SC.TC_T:
    G = ek.as_of(W, T, "album", strict=True); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    cs = [c for c in carts.cases_at(W, G, fans, C, to, mine) if c.fan in uni]
    H = G.hist([c.history for c in cs])
    for lam in (300.0, 3000.0):
        p = SC.D + f"tc_{T}_ease{int(lam)}.parquet"
        if os.path.exists(p):
            continue
        E = EASEc(G, lam, drop_rows=[c.self_row for c in cs if c.self_row >= 0])
        pd.concat([ek.evaluate(G, cs[k:k + 50], E.scores(H[k:k + 50]), f"ease{int(lam)}") for k in range(0, len(cs), 50)]).assign(T=T).to_parquet(p)
        print(T, lam, len(cs), flush=True); del E; gc.collect()
    del G; gc.collect()
print("done", flush=True)
