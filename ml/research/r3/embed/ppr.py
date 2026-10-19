"""Personalised PageRank over fan, album, band and label nodes with design weights (album -> fan / band / label, each
back to albums), restart to the history, scores divided by popularity^beta. Grid of 12 cells on val, then rows for every
case at the selected cell. 0 calls.
    ml/bin/py research/r3/embed/ppr.py <mode> grid | <mode> run wb wl beta
"""
import os, pickle, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode, what = sys.argv[1], sys.argv[2]
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]
X = G.X.tocsr().astype(np.float32); N = X.shape[1]


def rownorm(M):
    s = np.asarray(M.sum(1)).ravel()
    return (sp.diags(np.where(s > 0, 1 / np.maximum(s, 1e-12), 0).astype(np.float32)) @ M).tocsr()


def onehot(vals, real):
    """album x group incidence; albums whose value is not real (band fallback for labels, '?' bands) get no edge."""
    codes, uniq = pd.factorize(pd.Series(vals))
    ok = np.array([real(v) for v in uniq])[codes] if len(uniq) else np.zeros(0, bool)
    r = np.flatnonzero(ok)
    return sp.csr_matrix((np.ones(len(r), np.float32), (r, codes[r])), shape=(len(vals), len(uniq)))


AF = rownorm(X.T.tocsr()); FA = rownorm(X)                       # album -> fan, fan -> album
Bm = onehot(G.attrs["band"].values, lambda v: isinstance(v, str) and v.startswith("b") and not v.startswith("b?"))
Lm = onehot(G.attrs["label"].values, lambda v: isinstance(v, str) and v.startswith("l"))
AB, BA = rownorm(Bm), rownorm(Bm.T.tocsr()); AL, LA = rownorm(Lm), rownorm(Lm.T.tocsr())
hasB = np.asarray(Bm.sum(1)).ravel() > 0; hasL = np.asarray(Lm.sum(1)).ravel() > 0
log("albums", N, "with band", hasB.mean().round(3), "with label", hasL.mean().round(3))


def scores(H, wb, wl, beta, restart=0.5, hops=4):
    """Album-to-album walk: from each album, fan with weight 1 - wb - wl (renormalised over the edges the album has)."""
    wf_ = np.full(N, 1 - wb - wl, np.float32); wb_ = np.where(hasB, wb, 0).astype(np.float32); wl_ = np.where(hasL, wl, 0).astype(np.float32)
    tot = wf_ + wb_ + wl_; wf_, wb_, wl_ = wf_ / tot, wb_ / tot, wl_ / tot
    p0 = np.asarray(rownorm(H.tocsr().astype(np.float32)).todense())
    p, acc = p0, np.zeros_like(p0)
    for _ in range(hops):
        q = ((p * wf_) @ AF) @ FA
        if wb:
            q = q + ((p * wb_) @ AB) @ BA
        if wl:
            q = q + ((p * wl_) @ AL) @ LA
        p = (1 - restart) * np.asarray(q) + restart * p0
        acc += np.asarray(q)
    return acc / np.maximum(G.pop, 1).astype(np.float32) ** beta


def rows_for(cases, wb, wl, beta, name):
    R = []
    for a in range(0, len(cases), 50):
        ck = cases[a:a + 50]
        R.append(ek.evaluate(G, ck, scores(G.hist([c.history for c in ck]), wb, wl, beta), name))
    return pd.concat(R)


CELLS = [(wb, wl, b) for wb, wl in ((0, 0), (0.1, 0), (0, 0.1), (0.1, 0.1), (0.3, 0.1), (0.1, 0.3)) for b in (0.25, 0.5)]
if what == "grid":
    val = [c for c in cs if c.tag == "val"]
    recs = []
    for wb, wl, b in CELLS:
        s = ek.summary(rows_for(val, wb, wl, b, "ppr"), boot=10)
        recs.append(dict(wb=wb, wl=wl, beta=b, r100=s["recall@100"][0], r20=s["recall@20"][0])); log(recs[-1])
        pd.DataFrame(recs).to_csv(O + f"{mode}_ppr_grid.csv", index=False)
else:
    wb, wl, b = map(float, sys.argv[3:6])
    name = f"ppr_b{wb}_l{wl}_beta{b}"
    rows_for(cs, wb, wl, b, name).to_parquet(O + f"{mode}_{name}.parquet")
log("done")
