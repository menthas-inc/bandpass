"""Revision after critique-1 (prereg addendum 5). 0 calls. Rows for every val and train case of a split.

    ml/bin/py research/r3/embed/rev/rev.py <rh|rhc> fuse        A5.4 grid (k x w) of the fusion on the research graph
    ml/bin/py research/r3/embed/rev/rev.py <rh|rhc> shuf        A5.3 fusion with iALS trained on the shuffled core
    ml/bin/py research/r3/embed/rev/rev.py <rh|rhc> scale <N>   A5.2 the fan-capped, page-only graph (N or 'all')
-> rev/out/<mode>_<what>[_N].parquet

Fusion: 1/(k + rank_rp3) + w/(k + rank_iALS), ranks after the history and the person's albums are masked; iALS ranks
only k10-core albums, rp3 only albums it scores above 0. 'orig' repeats learn.py's unmasked k 60 form (self-check).
"""
import dataclasses, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd, scipy.sparse as sp, torch
from lib import evalkit as ek, baselines as bl
import models as M
O = "/work/research/r3/embed/out/"; RO = "/work/research/r3/embed/rev/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode, what = sys.argv[1], sys.argv[2]
D, A0, LAM, EP = 256, 0.01, 0.01, 16
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; G.Tm = None; del S
import os
SMOKE = bool(os.environ.get("SMOKE"))
if SMOKE:   # 50 cases, one epoch: a crash test, not a result
    cs, EP = cs[:50], 1
selves = np.array([c.self_row for c in cs])
tag = what
GRID = [(k, w) for k in (10, 30, 60, 200) for w in (0.5, 1.0, 2.0)]

if what == "scale":
    N = sys.argv[3]; tag = f"scale_{N}"
    pg = pd.read_parquet(RO + "pages.parquet")
    pg = pg[pg.fan.isin(G.fan_index) & pg.ent.isin(G.ent_index)]
    Xp = sp.csr_matrix((np.ones(len(pg), np.float32), (pg.fan.map(G.fan_index).values, pg.ent.map(G.ent_index).values)), shape=G.X.shape)
    Xp = Xp.multiply(G.X > 0).tocsr()                       # hidden pairs are already gone from G.X
    ex = np.zeros(G.X.shape[1], bool); ex[list(G.excluded)] = True
    Xpers = (G.X @ sp.diags(ex.astype(np.float32))).tocsr()  # the person's albums: pages and their buyer lists
    X = ((Xp + Xpers) > 0).astype(np.float32).tocsr()
    ov = np.asarray(Xpers.sum(1)).ravel()
    keep = np.ones(X.shape[0], bool)
    if N != "all":
        order = np.lexsort((np.array(G.fans), -ov))         # most overlapping first, ties by fan id
        keep[:] = False; keep[order[:int(N)]] = True
    X = (sp.diags(keep.astype(np.float32)) @ X).tocsr(); X.eliminate_zeros()
    G = dataclasses.replace(G, X=X, pop=np.asarray(X.sum(0)).ravel())
    selves = np.where((selves >= 0) & keep[np.maximum(selves, 0)], selves, -1)
    log(tag, "fans", int(keep.sum()), "with edges", int((np.diff(X.indptr) > 0).sum()), "edges", X.nnz,
        "case fans in graph", int((selves >= 0).sum()), "of", len(cs))

ci, _ = M.core_items(G.X, 10)
Xk = G.X[:, ci].tocsr().astype(np.float32)
log(tag, "k10 core albums", len(ci), "edges", Xk.nnz)
if what == "shuf":
    Xk = ek.shuffle_X(type("g", (), {"X": Xk})(), seed=0).astype(np.float32).tocsr()
ta = time.time(); U, V = M.ials(Xk, d=D, alpha0=A0, lam=LAM, epochs=EP); log("iALS trained", f"{time.time() - ta:.0f}s for {EP} epochs")
del U
if what == "scale":   # single-thread timing on this graph: one epoch (both sides, 4 CG steps) and one fold-in
    torch.set_num_threads(1); Xt = Xk.T.tocsr()
    U0 = torch.zeros(Xk.shape[0], D); ta = time.time()
    U1 = M._cg_side(Xk, V, U0, A0, LAM, 1.0, 4); M._cg_side(Xt, U1, V, A0, LAM, 1.0, 4); te = time.time() - ta
    h = Xk[np.flatnonzero(np.diff(Xk.indptr) > 0)[:1]]; ta = time.time(); M._cg_side(h, V, torch.zeros(1, D), A0, LAM, 1.0, steps=16)
    log(f"TIMING 1 thread: epoch {te:.1f}s, fold-in of one fan {1000 * (time.time() - ta):.1f} ms; core edges {Xk.nnz}")
    torch.set_num_threads(4); del U1, U0

ex_idx = np.array(sorted(G.excluded), np.int64)
deg = np.asarray(G.X.sum(0)).ravel()


def ranks(s):
    o = np.argsort(-s, 1, kind="stable").astype(np.int32); r = np.empty_like(o)
    np.put_along_axis(r, o, np.arange(s.shape[1], dtype=np.int32)[None], 1)
    return r


# scale runs after the first (5,000, full grid) keep four cells: evaluation is ~0.8 s a case at twelve, under this load
variants = {"fuse": GRID, "shuf": [(60, 1.0)]}.get(what, GRID if (what == "scale" and N == "5000" and mode == "rhc") else [(10, 0.5), (10, 1.0), (60, 0.5), (60, 1.0)])
Rows = []
for a in range(0, len(cs), 25):
    ck = cs[a:a + 25]; Hk = G.hist([c.history for c in ck]).tocsr()
    rp = np.asarray(bl.rp3beta(G, Hk, selves[a:a + 25], 0.5, 0.25), np.float32)
    si = (M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(len(ck), D), A0, LAM, 1.0, steps=16) @ V.T).numpy()
    mask = Hk.toarray() > 0; mask[:, ex_idx] = True
    r1 = ranks(np.where(mask | (rp <= 0), -np.inf, rp)); v1 = ~mask & (rp > 0)
    fi = np.full(rp.shape, -np.inf, np.float32); fi[:, ci] = si; fi[mask] = -np.inf
    r2 = ranks(fi); v2 = np.isfinite(fi)
    out = {"rp3_b0.25": rp}
    full = np.zeros_like(rp); full[:, ci] = si - si.min(1, keepdims=True) + 1e-6; out["ials_fold"] = full
    for k, w in variants:   # evaluated one at a time: twelve float arrays of 25 x 519 k do not fit in 3 GB
        Rows.append(ek.evaluate(G, ck, (np.where(v1, 1 / (k + r1), 0) + np.where(v2, w / (k + r2), 0)).astype(np.float32), f"rrf_k{k}_w{w}"))
    if what == "fuse":   # learn.py's form, unmasked ranks, k 60: must reproduce blend_rrf_fold
        def rrf(s):
            return 1 / (60 + ranks(s))
        ri = np.zeros_like(rp); ri[:, ci] = si
        out["orig"] = np.where(rp > 0, rrf(rp), 0) + np.where(ri != 0, rrf(np.where(ri != 0, ri, -np.inf)), 0)
    for n, s in out.items():
        Rows.append(ek.evaluate(G, ck, s.astype(np.float32), n))
    if a % 500 == 0:
        log(tag, a)
R = pd.concat(Rows)
if what == "scale":   # the reach ceiling of this graph: the target has a buyer in it and is not the person's
    j = R.target.map(G.ent_index).fillna(-1).astype(np.int64).values
    R["in_universe"] = (j >= 0) & (deg[np.maximum(j, 0)] > 0) & ~np.isin(j, ex_idx)
R.to_parquet(RO + ("smoke_" if SMOKE else "") + f"{mode}_{tag}.parquet"); log("saved", len(R))
