"""TC (confirms): rescore's cart protocol at its six cutoffs, strict as-of graph (rescore's tc), for the RH finalists:
rp3 b0.25 (best baseline), rp3 b0.5, pop60m, iALS d256 a0 0.01 l 0.01 16 ep (k10 core of the as-of graph) and its
/pop^0.1, the RRF and z 0.25 blends. Val + train fans of uniform, R0, ooe. 0 calls.
    ml/bin/py research/r3/embed/tc.py build         -> out/tc_G_<T>.pkl  (needs the world: run alone)
    ml/bin/py research/r3/embed/tc.py score <T>     -> out/tc_<T>.parquet
"""
import dataclasses, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
O = "/work/research/r3/embed/out/"
TC_T = [ek.ms(t) for t in ("2025-11-01", "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01")]
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)

if sys.argv[1] == "build":
    import carts, pops, split
    W = pickle.load(open(O + "W.pkl", "rb"))
    ST = split.strata(W)
    fans = {f for f in ST if ek.bucket(f) in ("val", "train")}
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    C = carts.fan_carts(W, fans)
    for T in TC_T:
        G = ek.as_of(W, T, "album", strict=True)
        G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = carts.cases_at(W, G, fans, C, to, mine)
        for c in cs:
            c.tag = ek.bucket(c.fan)
        p60 = pops.page_count(W, G, 60)
        G.Tm = None
        pickle.dump({"G": G, "cases": cs, "strata": ST, "pop60m": p60}, open(O + f"tc_G_{T}.pkl", "wb"), protocol=5)
        log(pd.Timestamp(T, unit="ms").date(), "fans", len(G.fans), "albums", len(G.ents), "edges", G.X.nnz, "carts", len(cs))
    sys.exit()

import models as M
T = int(sys.argv[2])
S = pickle.load(open(O + f"tc_G_{T}.pkl", "rb")); G, cs = S["G"], S["cases"]
N = len(G.ents)
ci, _ = M.core_items(G.X, 10)
Xk = G.X[:, ci].tocsr().astype(np.float32)
log(pd.Timestamp(T, unit="ms").date(), "cases", len(cs), "k10 albums", len(ci), "edges", Xk.nnz)
U, V = M.ials(Xk, d=256, alpha0=0.01, lam=0.01, epochs=16)
# Cart cases are fans whose row exists only if they were in G before T; a fan without a row is folded in from its history.
Hc = G.hist([c.history for c in cs])[:, ci].tocsr()
import torch
Uf = M._cg_side(Hc, V, torch.zeros(Hc.shape[0], V.shape[1]), 0.01, 0.01, 1.0, steps=8)
pop = np.maximum(G.pop[ci], 1).astype(np.float32)
P60 = S["pop60m"].astype(np.float32)


def rrf(s):
    o = np.argsort(-s, 1, kind="stable"); r = np.empty_like(o); np.put_along_axis(r, o, np.arange(s.shape[1])[None], 1)
    return 1 / (60 + r)


R = []
for a in range(0, len(cs), 50):
    ck = cs[a:a + 50]; Hk = G.hist([c.history for c in ck]); sv = [c.self_row for c in ck]
    si = (Uf[a:a + len(ck)] @ V.T).numpy()
    rp = np.asarray(bl.rp3beta(G, Hk, sv, 0.5, 0.25), np.float32)
    var = {"pop60m": np.broadcast_to(P60, (len(ck), N)), "rp3_b0.25": rp, "rp3_b0.5": np.asarray(bl.rp3beta(G, Hk, sv, 0.5, 0.5), np.float32)}
    for g, nm in ((0, "ials"), (0.1, "ials_pop0.1")):
        x = np.where(si > 0, si / pop ** g, si); o = np.zeros((len(ck), N), np.float32); o[:, ci] = x - x.min(1, keepdims=True) + 1e-6
        var[nm] = o
    ri = np.zeros_like(rp); ri[:, ci] = si
    var["blend_rrf"] = np.where(rp > 0, rrf(rp), 0) + np.where(ri != 0, rrf(np.where(ri != 0, ri, -np.inf)), 0)
    m = rp > 0; zr = np.zeros_like(rp)
    for i in range(len(ck)):
        v = rp[i, m[i]]; zr[i, m[i]] = (v - v.mean()) / (v.std() + 1e-9)
    zi = np.zeros_like(rp); zi[:, ci] = (si - si.mean(1, keepdims=True)) / (si.std(1, keepdims=True) + 1e-9)
    b = 0.75 * zr + 0.25 * zi
    var["blend_z0.25"] = np.where(m | (zi != 0), b - b.min() + 1e-6, 0)
    for n, v in var.items():
        R.append(ek.evaluate(G, ck, v, n))
pd.concat(R).assign(T=T).to_parquet(O + f"tc_{T}.parquet"); log("saved")
