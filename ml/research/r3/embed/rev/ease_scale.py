"""EASE on rev.py's extension-scale graph (top N fans by overlap, page edges + the person's lists), lambda in {300, 1000,
3000} (dense dual: N x N fits 3 GB), rows for every case. Pairs with rev/out/<mode>_rrf012_<N>.parquet. 0 calls.
    ml/bin/py research/r3/embed/rev/ease_scale.py rh|rhc N  -> rev/out/<mode>_ease_scale_<N>.parquet"""
import dataclasses, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
from easec import EASEc
mode, N = sys.argv[1], int(sys.argv[2]); O = "/work/research/r3/embed/out/"
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; G.Tm = None; del S
pg = pd.read_parquet("/work/research/r3/embed/rev/out/pages.parquet")   # the same construction as rev.py scale
pg = pg[pg.fan.isin(G.fan_index) & pg.ent.isin(G.ent_index)]
Xp = sp.csr_matrix((np.ones(len(pg), np.float32), (pg.fan.map(G.fan_index).values, pg.ent.map(G.ent_index).values)), shape=G.X.shape).multiply(G.X > 0).tocsr()
exm = np.zeros(G.X.shape[1], bool); exm[list(G.excluded)] = True
Xpers = (G.X @ sp.diags(exm.astype(np.float32))).tocsr()
X = ((Xp + Xpers) > 0).astype(np.float32).tocsr(); ov = np.asarray(Xpers.sum(1)).ravel()
keep = np.zeros(X.shape[0], bool); keep[np.lexsort((np.array(G.fans), -ov))[:N]] = True
X = (sp.diags(keep.astype(np.float32)) @ X).tocsr(); X.eliminate_zeros()
G = dataclasses.replace(G, X=X, pop=np.asarray(X.sum(0)).ravel())
drop = [c.self_row for c in cs if c.self_row >= 0 and keep[c.self_row]]
R = []
for lam in (300.0, 1000.0, 3000.0):
    E = EASEc(G, lam, drop_rows=drop); H = G.hist([c.history for c in cs])
    R += [ek.evaluate(G, cs[k:k + 50], E.scores(H[k:k + 50]), f"ease{int(lam)}") for k in range(0, len(cs), 50)]
    print("lambda", lam, "done", flush=True)
pd.concat(R).to_parquet(f"/work/research/r3/embed/rev/out/{mode}_ease_scale_{N}.parquet"); print("saved", flush=True)
