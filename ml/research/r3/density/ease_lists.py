"""H7's EASE part (prereg addendum 2): 1/4 of the fans (H2's hash), pages vs pages + every bg-ring list's memberships of
those paged fans, EASE lambda in {250, 1000, 4000} (degree-2 core, case rows dropped from the Gram). Heavy slot.
    ml/bin/py --heavy research/r3/density/ease_lists.py"""
import sys, gc; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, time, torch
import dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
EP = E[E.src != "list"]; cf = {c.fan for c in cases}
h = {f: dg.md5(f"r3-density-h2:{f}") for f in EP.fan.unique()}
import glob
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ring_lists = set(R.rid[(R.requester == "bg-ring") & (R.endpoint == "collectors")])
keep = {f for f, v in h.items() if v < 1 / 4 or f in cf}
out = []
for frac, e in (("pages", EP), ("pages+lists", E[(E.src != "list") | E.rid.isin(ring_lists)])):
    g = dg.graph(e[e.fan.isin(keep)], cases, len(W["ents"]), min_list=10 ** 9)
    X = g["X"]; nf = len(g["fans"])
    Xk = X[:nf]
    core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= 2)
    Xc = Xk[:, core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
    K = torch.from_numpy((Xc @ Xc.T).toarray()); lam_, Q = torch.linalg.eigh(K); del K; gc.collect()
    s_, Q = lam_.numpy().clip(min=0), Q.numpy()
    XT = Xc.T.tocsr()
    log(frac, "fans", Xc.shape[0], "core", len(core), "edges", Xc.nnz)
    for lam in (250.0, 1000.0, 4000.0):
        d = (1 / (lam + s_)).astype(np.float32)
        den = 1 - np.concatenate([((XT[i:i + 2048] @ Q) ** 2) @ d for i in range(0, XT.shape[0], 2048)])
        res = np.zeros(len(cases))
        for k in range(0, len(cases), 32):
            idx = np.arange(k, min(len(cases), k + 32))
            x = X[g["case_row"][idx]][:, core].toarray().astype(np.float32)
            xV = (Xc @ x.T).T @ Q
            num = x - np.asarray(Xc.T @ ((xV * d) @ Q.T).T).T
            s = x - num / den; s = s - s.min(1, keepdims=True) + 1e-6
            S = np.zeros((len(idx), X.shape[1]), np.float32); S[:, core] = s
            res[idx] = dg.recall100(g, cases, S, idx, mine)[0]
        out.append(pd.DataFrame({"fan": [c.fan for c in cases], "r100": res, "graph": frac, "lam": lam}))
        log(frac, "lambda", lam, "EASE R@100", round(res.mean(), 4))
        pd.concat(out).to_parquet(dg.OUT + "ease_lists.parquet")
    del Q, Xc, XT; gc.collect()
log("done")
