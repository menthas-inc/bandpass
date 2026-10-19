"""A5.1: EASE^R (degree-2 core, case rows out of the Gram) on this folder's split, by fix-012's dense dual Cholesky
(easec.py, imported read-only; checked there against lib's EASE to 1.2e-7), plus RRF(rp3 b0.25, EASE) at k 60 with the
same masked ranks as rev.py. Heavy slot. 0 calls.
    ml/bin/py --heavy research/r3/embed/rev/ease_rev.py rh|rhc <lambda>  -> rev/out/<mode>_ease<lambda>.parquet"""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from easec import EASEc
mode, lam = sys.argv[1], float(sys.argv[2]); O = "/work/research/r3/embed/out/"
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; G.Tm = None; del S
E = EASEc(G, lam, drop_rows=[c.self_row for c in cs if c.self_row >= 0])
ex = np.array(sorted(G.excluded), np.int64)


def ranks(s):
    o = np.argsort(-s, 1, kind="stable").astype(np.int32); r = np.empty_like(o)
    np.put_along_axis(r, o, np.arange(s.shape[1], dtype=np.int32)[None], 1)
    return r


rows = []
for k in range(0, len(cs), 25):
    ck = cs[k:k + 25]; H = G.hist([c.history for c in ck]).tocsr()
    es = E.scores(H); rp = np.asarray(bl.rp3beta(G, H, [c.self_row for c in ck], 0.5, 0.25), np.float32)
    mask = H.toarray() > 0; mask[:, ex] = True
    r1 = ranks(np.where(mask | (rp <= 0), -np.inf, rp)); r2 = ranks(np.where(mask | (es <= 0), -np.inf, es))
    fu = np.where(~mask & (rp > 0), 1 / (60 + r1), 0) + np.where(~mask & (es > 0), 1 / (60 + r2), 0)
    rows += [ek.evaluate(G, ck, es, f"ease{int(lam)}"), ek.evaluate(G, ck, fu.astype(np.float32), f"rrf_rp3_ease{int(lam)}")]
    if k % 1000 == 0:
        print(time.strftime("%X"), mode, lam, k, flush=True)
pd.concat(rows).to_parquet(f"/work/research/r3/embed/rev/out/{mode}_ease{int(lam)}.parquet"); print("done", flush=True)
