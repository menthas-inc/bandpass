"""Addendum 6, H8: iALS beside the shipped ranker. RRF(012f, fold-in iALS) with rev.py's masked ranks, minus 012f, on
this split. iALS is trained first and only V kept, then the world is loaded for 012 (3 GB). 0 calls.
    ml/bin/py research/r3/embed/rev/rrf012.py rh|rhc [N]  -> rev/out/<mode>_rrf012[_N].parquet
N: rev.py's extension-scale graph (top N fans by overlap, page edges + the person's lists); 012 then trains and walks
on those fans only (the world's edges cut to them)."""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd, torch
from lib import evalkit as ek
import models as M
mode = sys.argv[1]; O = "/work/research/r3/embed/out/"
D, A0, LAM, EP = 256, 0.01, 0.01, 16
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; del S
N = sys.argv[2] if len(sys.argv) > 2 else None
X8 = len(sys.argv) > 3 and sys.argv[3] == "x"   # addendum 8: also RRF(012f, EASE) and RRF(012f, shuffled-core iALS)
if N:   # the same graph as rev.py scale N
    import dataclasses, scipy.sparse as sp
    pg = pd.read_parquet("/work/research/r3/embed/rev/out/pages.parquet")
    pg = pg[pg.fan.isin(G.fan_index) & pg.ent.isin(G.ent_index)]
    Xp = sp.csr_matrix((np.ones(len(pg), np.float32), (pg.fan.map(G.fan_index).values, pg.ent.map(G.ent_index).values)), shape=G.X.shape)
    Xp = Xp.multiply(G.X > 0).tocsr()
    exm = np.zeros(G.X.shape[1], bool); exm[list(G.excluded)] = True
    Xpers = (G.X @ sp.diags(exm.astype(np.float32))).tocsr()
    X = ((Xp + Xpers) > 0).astype(np.float32).tocsr(); ov = np.asarray(Xpers.sum(1)).ravel()
    keep = np.zeros(X.shape[0], bool); keep[np.lexsort((np.array(G.fans), -ov))[:int(N)]] = True
    X = (sp.diags(keep.astype(np.float32)) @ X).tocsr(); X.eliminate_zeros()
    G = dataclasses.replace(G, X=X, pop=np.asarray(X.sum(0)).ravel())
    sel_fans = {G.fans[i] for i in np.flatnonzero(keep)}
    cs = [dataclasses.replace(c, self_row=c.self_row if c.self_row >= 0 and keep[c.self_row] else -1) for c in cs]
    print("scale", N, "fans", int(keep.sum()), "edges", X.nnz, flush=True)
ci, _ = M.core_items(G.X, 10)
U, V = M.ials(G.X[:, ci].tocsr().astype(np.float32), d=D, alpha0=A0, lam=LAM, epochs=EP); del U
if X8:
    Xs = ek.shuffle_X(type("g", (), {"X": G.X[:, ci].tocsr()})(), seed=0).astype(np.float32).tocsr()
    _, Vs = M.ials(Xs, d=D, alpha0=A0, lam=LAM, epochs=EP); del _, Xs
    from easec import EASEc
    EA = EASEc(G, {"rhc": 1000.0, "rh": 300.0}[mode], drop_rows=[c.self_row for c in cs if c.self_row >= 0])
print(time.strftime("%X"), "iALS trained", flush=True)
import score
W = pickle.load(open(O + "W.pkl", "rb"))
if N:
    import dataclasses
    W = dataclasses.replace(W, edges=W.edges[W.edges.fan.isin(sel_fans)])
m = score.fit012(W, G, set(ST)); m.train_rows = None; del W
print(time.strftime("%X"), "012f w", dict(zip(m.names, m.w.round(3))), flush=True)
ex = np.array(sorted(G.excluded), np.int64)


def ranks(s):
    o = np.argsort(-s, 1, kind="stable").astype(np.int32); r = np.empty_like(o)
    np.put_along_axis(r, o, np.arange(s.shape[1], dtype=np.int32)[None], 1)
    return r


rows, pools = [], {}
for a in range(0, len(cs), 25):
    ck = cs[a:a + 25]; Hk = G.hist([c.history for c in ck]).tocsr(); pools.clear()
    s0 = np.asarray(m.scores(ck, pools), np.float32)
    si = (M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(len(ck), D), A0, LAM, 1.0, steps=16) @ V.T).numpy()
    mask = Hk.toarray() > 0; mask[:, ex] = True
    r1 = ranks(np.where(mask | (s0 <= 0), -np.inf, s0)); v1 = ~mask & (s0 > 0)
    fi = np.full(s0.shape, -np.inf, np.float32); fi[:, ci] = si; fi[mask] = -np.inf; r2 = ranks(fi); v2 = np.isfinite(fi)
    rows.append(ek.evaluate(G, ck, s0, "012f"))
    if X8:
        ss = (M._cg_side(Hk[:, ci].tocsr(), Vs, torch.zeros(len(ck), D), A0, LAM, 1.0, steps=16) @ Vs.T).numpy()
        fs = np.full(s0.shape, -np.inf, np.float32); fs[:, ci] = ss; fs[mask] = -np.inf; r3 = ranks(fs); v3 = np.isfinite(fs)
        es = EA.scores(Hk); r4 = ranks(np.where(mask | (es <= 0), -np.inf, es)); v4 = ~mask & (es > 0)
        for nm, rr, vv in (("rrf012shuf_k10_w0.5", r3, v3), ("rrf012ease_k10_w0.5", r4, v4)):
            rows.append(ek.evaluate(G, ck, (np.where(v1, 1 / (10 + r1), 0) + np.where(vv, 0.5 / (10 + rr), 0)).astype(np.float32), nm))
    for k, w in (((10, 0.5),) if X8 else ((10, 0.5), (10, 1.0), (60, 0.5), (60, 1.0), (200, 1.0))):
        rows.append(ek.evaluate(G, ck, (np.where(v1, 1 / (k + r1), 0) + np.where(v2, w / (k + r2), 0)).astype(np.float32), f"rrf012_k{k}_w{w}"))
    if a % 1000 == 0:
        print(time.strftime("%X"), a, flush=True)
pd.concat(rows).to_parquet(f"/work/research/r3/embed/rev/out/{mode}_rrf012" + (f"_{N}" if N else "") + ("x" if X8 else "") + ".parquet"); print("done", flush=True)
