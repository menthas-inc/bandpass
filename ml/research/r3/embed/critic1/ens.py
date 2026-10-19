"""Critic 1 control: is the RRF gain specific to iALS, or does fusing rp3 with any second ranker (another rp3) give it?
And is rp3's alpha (fixed at 0.5 by the author) under-tuned? Uniform val+train and R0 train cases. 0 calls.
    ml/bin/py research/r3/embed/critic1/ens.py rh|rhc  -> critic1/<mode>_ens.parquet
"""
import pickle, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
O = "/work/research/r3/embed/out/"; C = "/work/research/r3/embed/critic1/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode = sys.argv[1]
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; G.Tm = None; del S
inst = lambda c, s: any(x == s for x, _ in ST.get(c.fan, []))
sel = [c for c in cs if inst(c, "uniform") or (inst(c, "R0") and c.tag == "train")]
log(mode, "cases", len(sel))

def rrf(s):
    o = np.argsort(-s, 1, kind="stable"); r = np.empty_like(o); np.put_along_axis(r, o, np.arange(s.shape[1])[None], 1)
    return (1 / (60 + r)).astype(np.float32)

R = []
for a in range(0, len(sel), 25):
    ck = sel[a:a + 25]; Hk = G.hist([c.history for c in ck]); sv = [c.self_row for c in ck]
    v = {}
    for al, b in ((0.5, 0.25), (0.5, 0.5), (0.5, 0.0), (0.75, 0.25), (1.0, 0.25), (1.0, 0.5)):
        v[f"rp3_a{al}_b{b}"] = np.asarray(bl.rp3beta(G, Hk, sv, al, b), np.float32)
    base = v["rp3_a0.5_b0.25"]; rb = np.where(base > 0, rrf(base), 0)
    for other in ("rp3_a0.5_b0.5", "rp3_a0.5_b0.0", "rp3_a1.0_b0.5"):
        x = v[other]; v[f"rrf_b025+{other}"] = rb + np.where(x > 0, rrf(x), 0)
    for n, s in v.items():
        R.append(ek.evaluate(G, ck, s, n))
    if a % 500 == 0:
        log(a)
pd.concat(R).to_parquet(C + f"{mode}_ens.parquet"); log("saved")
