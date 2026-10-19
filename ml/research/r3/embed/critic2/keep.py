"""Critic 2: at 5,000 fans, EASE with the case rows KEPT in the Gram (iALS, rp3 and 012f all train/walk with them;
the registered EASE drops them, 756 of 5,000 rows). EASE alone and RRF(012f, EASE_keep) k10 w0.5 against the frozen
012 fusion; plus which case fans are in the graph. Mirrors rev/rrf012.py. 0 calls.
    ml/bin/py research/r3/embed/critic2/keep.py rh|rhc"""
import dataclasses, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd, scipy.sparse as sp, torch
from lib import evalkit as ek
import models as M
from easec import EASEc
mode = sys.argv[1]; N = 5000; O = "/work/research/r3/embed/out/"
D, A0, LAM, EP = 256, 0.01, 0.01, 16
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; del S
pg = pd.read_parquet("/work/research/r3/embed/rev/out/pages.parquet")
pg = pg[pg.fan.isin(G.fan_index) & pg.ent.isin(G.ent_index)]
Xp = sp.csr_matrix((np.ones(len(pg), np.float32), (pg.fan.map(G.fan_index).values, pg.ent.map(G.ent_index).values)), shape=G.X.shape)
Xp = Xp.multiply(G.X > 0).tocsr()
exm = np.zeros(G.X.shape[1], bool); exm[list(G.excluded)] = True
Xpers = (G.X @ sp.diags(exm.astype(np.float32))).tocsr()
X = ((Xp + Xpers) > 0).astype(np.float32).tocsr(); ov = np.asarray(Xpers.sum(1)).ravel()
keep = np.zeros(X.shape[0], bool); keep[np.lexsort((np.array(G.fans), -ov))[:N]] = True
X = (sp.diags(keep.astype(np.float32)) @ X).tocsr(); X.eliminate_zeros()
G = dataclasses.replace(G, X=X, pop=np.asarray(X.sum(0)).ravel())
sel_fans = {G.fans[i] for i in np.flatnonzero(keep)}
cs = [dataclasses.replace(c, self_row=c.self_row if c.self_row >= 0 and keep[c.self_row] else -1) for c in cs]
pd.DataFrame({"fan": [c.fan for c in cs], "in_graph": [c.self_row >= 0 for c in cs]}).to_parquet(f"/work/research/r3/embed/critic2/{mode}_ingraph.parquet")
print("in-graph cases", sum(c.self_row >= 0 for c in cs), "of", len(cs), flush=True)
ci, _ = M.core_items(G.X, 10)
U, V = M.ials(G.X[:, ci].tocsr().astype(np.float32), d=D, alpha0=A0, lam=LAM, epochs=EP); del U
lams = (300.0, 1000.0)
EK = {l: EASEc(G, l, drop_rows=[]) for l in lams}
lsel = {"rhc": 1000.0, "rh": 300.0}[mode]
ED = EASEc(G, lsel, drop_rows=[c.self_row for c in cs if c.self_row >= 0])
import score
W = pickle.load(open(O + "W.pkl", "rb")); W = dataclasses.replace(W, edges=W.edges[W.edges.fan.isin(sel_fans)])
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
    rows.append(ek.evaluate(G, ck, (np.where(v1, 1 / (10 + r1), 0) + np.where(v2, 0.5 / (10 + r2), 0)).astype(np.float32), "rrf012_k10_w0.5"))
    ed = ED.scores(Hk); rows.append(ek.evaluate(G, ck, ed, f"easedrop{int(lsel)}"))
    for l, E in EK.items():
        es = E.scores(Hk); rows.append(ek.evaluate(G, ck, es, f"easekeep{int(l)}"))
        r4 = ranks(np.where(mask | (es <= 0), -np.inf, es)); v4 = ~mask & (es > 0)
        rows.append(ek.evaluate(G, ck, (np.where(v1, 1 / (10 + r1), 0) + np.where(v4, 0.5 / (10 + r4), 0)).astype(np.float32), f"rrf012easekeep{int(l)}_k10_w0.5"))
    if a % 1000 == 0:
        print(time.strftime("%X"), a, flush=True)
pd.concat(rows).to_parquet(f"/work/research/r3/embed/critic2/{mode}_keep.parquet"); print("done", flush=True)
