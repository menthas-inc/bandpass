"""Baselines with their tuning grid on a split: pop60m, RP3 (alpha 0.5, beta 0 / 0.25 / 0.5), EASE (lambda 1000 / 3000 /
10000, deg-2 core, case rows out of the Gram). Rows for every val and train case. 0 calls.
    ml/bin/py --heavy research/r3/embed/base.py rh|rhc [lams]
"""
import os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
import models as M
O = "/work/research/r3/embed/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode = sys.argv[1]
lams = ([] if sys.argv[2] == "none" else [float(x) for x in sys.argv[2].split(",")]) if len(sys.argv) > 2 else [1000.0, 3000.0, 10000.0]
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]
N = len(G.ents); selves = [c.self_row for c in cs]
H = G.hist([c.history for c in cs])
out = O + f"{mode}_base.parquet"
rows = [pd.read_parquet(out)] if os.path.exists(out) else []
done = set(rows[0].ranker.unique()) if rows else set()


def run(name, f):
    if name in done:
        return
    R = []
    for k in range(0, len(cs), 50):
        R.append(ek.evaluate(G, cs[k:k + 50], f(H[k:k + 50], selves[k:k + 50]), name))
    rows.append(pd.concat(R)); pd.concat(rows).to_parquet(out); log(name, "done")


P60 = S["pop60m"].astype(np.float32)
run("pop60m", lambda h, s: np.broadcast_to(P60, (h.shape[0], N)))
for b in (0.0, 0.25, 0.5):
    run(f"rp3_b{b}", lambda h, s, b=b: np.asarray(bl.rp3beta(G, h, s, 0.5, b)))
E = None
for lam in lams:
    if f"ease{int(lam)}" in done:
        continue
    E = E or M.EASEChol(G.X, drop_rows=[s for s in selves if s >= 0])
    E.set_lam(lam)
    run(f"ease{int(lam)}", lambda h, s: E.scores(h))
log("done")
