"""H7 (prereg addendum 3): within-fan history truncation. Uniform train fans with >= 50 visible k10-core albums; each
history subsampled (seeded) to 10 / 20 / 40 core albums, non-core albums kept in the same proportion; iALS folded in
from the truncated history; rp3 b0.25 and the z 0.25 blend on the same history. 0 calls.
    ml/bin/py research/r3/embed/trunc.py  -> out/rh_trunc.parquet
"""
import hashlib, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd, torch
from lib import evalkit as ek, baselines as bl
import models as M
O = "/work/research/r3/embed/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
S = pickle.load(open(O + "split_rh.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; G.Tm = None
ci, _ = M.core_items(G.X, 10); inc = np.zeros(len(G.ents), bool); inc[ci] = True
Xk = G.X[:, ci].tocsr().astype(np.float32)
uni = [c for c in cs if c.tag == "train" and any(s == "uniform" for s, _ in ST.get(c.fan, []))]
core_of = lambda h: [e for e in h if e in G.ent_index and inc[G.ent_index[e]]]
sel = [c for c in uni if len(core_of(c.history)) >= 50]
log("fans", len(sel))
U, V = M.ials(Xk, d=256, alpha0=0.01, lam=0.01, epochs=16)
pop = np.maximum(G.pop[ci], 1).astype(np.float32)


def trunc(c, k):
    if k is None:
        return c.history
    rng = np.random.default_rng(int(hashlib.md5(f"r3-embed:trunc:{c.fan}:{k}".encode()).hexdigest()[:8], 16))
    core = core_of(c.history); rest = [e for e in c.history if e not in set(core)]
    keep = rng.choice(core, k, replace=False).tolist()
    nr = int(round(len(rest) * k / len(core)))
    return keep + (rng.choice(rest, nr, replace=False).tolist() if nr else [])


R = []
for k in (None, 40, 20, 10):
    cases = [ek.Case(c.fan, trunc(c, k), c.targets, c.self_row, c.origin, f"k{k}") for c in sel]
    for a in range(0, len(cases), 50):
        ck = cases[a:a + 50]; Hk = G.hist([c.history for c in ck])
        Uf = M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(len(ck), V.shape[1]), 0.01, 0.01, 1.0, steps=8)
        si = (Uf @ V.T).numpy()
        rp = np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.25), np.float32)
        x = np.where(si > 0, si / pop ** 0.1, si); o = np.zeros_like(rp); o[:, ci] = x - x.min(1, keepdims=True) + 1e-6
        var = {"rp3_b0.25": rp, "ials_pop0.1": o}
        if k is None:
            st = (U[[c.self_row for c in ck]] @ V.T).numpy(); xt = np.where(st > 0, st / pop ** 0.1, st)
            ot = np.zeros_like(rp); ot[:, ci] = xt - xt.min(1, keepdims=True) + 1e-6; var["ials_pop0.1_transductive"] = ot
        m = rp > 0; zr = np.zeros_like(rp)
        for i in range(len(ck)):
            v = rp[i, m[i]]; zr[i, m[i]] = (v - v.mean()) / (v.std() + 1e-9)
        zi = np.zeros_like(rp); zi[:, ci] = (si - si.mean(1, keepdims=True)) / (si.std(1, keepdims=True) + 1e-9)
        b = 0.75 * zr + 0.25 * zi; var["blend_z0.25"] = np.where(m | (zi != 0), b - b.min() + 1e-6, 0)
        full = [[G.ent_index[e] for e in sel_c.history if e in G.ent_index] for sel_c in sel[a:a + 50]]
        for n, v in var.items():
            v = np.array(v, copy=True)
            for i, js in enumerate(full):   # the dropped history is still owned: never a candidate
                v[i, js] = 0
            R.append(ek.evaluate(G, ck, v, n).assign(k=-1 if k is None else k))
    log("k", k, "done")
pd.concat(R).to_parquet(O + "rh_trunc.parquet"); log("saved")
