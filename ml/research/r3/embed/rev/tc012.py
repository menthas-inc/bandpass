"""Addendum 7's TC leg: on this folder's six strict as-of TC graphs (out/tc_G_<T>.pkl), 012f (fix-012's fit012, served,
on the as-of world), EASE lambda 1000 (easec, dense: these graphs hold 7 to 8 k fans), rp3 b0.25, and RRF(012f, fold-in
iALS) at k10 w0.5 (the frozen cell) and k10 w1. 0 calls.
    ml/bin/py research/r3/embed/rev/tc012.py <T> [<T> ...]  -> rev/out/tc012_<T>.parquet"""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd, torch
from lib import evalkit as ek, baselines as bl
import models as M, score
from easec import EASEc
O = "/work/research/r3/embed/out/"
W = pickle.load(open(O + "W.pkl", "rb"))


def ranks(s):
    o = np.argsort(-s, 1, kind="stable").astype(np.int32); r = np.empty_like(o)
    np.put_along_axis(r, o, np.arange(s.shape[1], dtype=np.int32)[None], 1)
    return r


for T in map(int, sys.argv[1:]):
    S = pickle.load(open(O + f"tc_G_{T}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; del S
    ci, _ = M.core_items(G.X, 10)
    U, V = M.ials(G.X[:, ci].tocsr().astype(np.float32), d=256, alpha0=0.01, lam=0.01, epochs=16); del U
    m = score.fit012(W, G, set(ST)); m.train_rows = None
    E = EASEc(G, 1000.0, drop_rows=[c.self_row for c in cs if c.self_row >= 0])
    ex = np.array(sorted(G.excluded), np.int64)
    print(time.strftime("%X"), T, "cases", len(cs), "core", len(ci), "012f w", dict(zip(m.names, m.w.round(2))), flush=True)
    R, pools = [], {}
    for a in range(0, len(cs), 25):
        ck = cs[a:a + 25]; Hk = G.hist([c.history for c in ck]).tocsr(); pools.clear()
        s0 = np.asarray(m.scores(ck, pools), np.float32)
        si = (M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(len(ck), 256), 0.01, 0.01, 1.0, steps=16) @ V.T).numpy()
        mask = Hk.toarray() > 0; mask[:, ex] = True
        r1 = ranks(np.where(mask | (s0 <= 0), -np.inf, s0)); v1 = ~mask & (s0 > 0)
        fi = np.full(s0.shape, -np.inf, np.float32); fi[:, ci] = si; fi[mask] = -np.inf; r2 = ranks(fi); v2 = np.isfinite(fi)
        R += [ek.evaluate(G, ck, s0, "012f"), ek.evaluate(G, ck, E.scores(Hk), "ease1000"),
              ek.evaluate(G, ck, np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.25), np.float32), "rp3_b0.25")]
        for k, w in ((10, 0.5), (10, 1.0)):
            R.append(ek.evaluate(G, ck, (np.where(v1, 1 / (k + r1), 0) + np.where(v2, w / (k + r2), 0)).astype(np.float32), f"rrf012_k{k}_w{w}"))
    pd.concat(R).assign(T=T).to_parquet(f"/work/research/r3/embed/rev/out/tc012_{T}.parquet"); print(time.strftime("%X"), T, "saved", flush=True)
