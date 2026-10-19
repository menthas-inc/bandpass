"""Prereg addendum 2, A6 (diagnostic only, exposure-confounded): the person's carts since 2024-01-01 (72 h), album unit,
strict as-of graph at each cart, and one post-ship window. 012 as served (Port012 served: 3,000 cut, wishlist seeds,
social term, the person in training) against RP3 (alpha 0.5, b grid), BLEND, EASE 1000 and pop60m. 0 calls.
    ml/bin/py research/r3/fix-012/person_diag.py   -> out/person.parquet (resumable through out/person.parquet.part)"""
import os
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(v, "3")
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
import pops
from easec import EASEc
D = "/work/research/r3/fix-012/out/"; OUT = D + "person.parquet"; PART = OUT + ".part"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = pickle.load(open(D + "W.pkl", "rb"))
rows = [pd.read_parquet(PART)] if os.path.exists(PART) else []
done = set(rows[0].origin) if rows else set()
org = [o for o in ek.cart_origins(W, since="2024-01-01") if o < ek.SHIP]
log("carts", len(org), "done", len(done))


def cases():
    for i, o in enumerate(org):  # one as-of graph at a time; each window ends at the next cart
        if o not in done:
            yield from [x for x in ek.person_cases(W, "album", origins=org[i:i + 2], strict=True, post_ship=False) if x[1].origin == o]
    if ek.SHIP not in done:
        yield from ek.person_cases(W, "album", origins=[ek.SHIP], strict=True, post_ship=True)


for G, c in cases():
    H = G.hist([c.history]); S = {}
    pop = np.maximum(G.pop, 1)
    r0 = np.asarray(bl.rp3beta(G, H, [-1], 0.5, 0.0))
    for b in (0.0, 0.1, 0.2, 0.25):
        S[f"rp3b{b}"] = r0 / pop ** b
    rp = S["rp3b0.2"]; r = np.log1p(1e4 * rp / np.maximum(rp.max(1, keepdims=True), 1e-30))
    m = Port012(W, G, W.follows, served=True)
    nb = np.log1p(np.bincount(m.band[H[0].indices], minlength=m.nb)[m.band] * (m.band > 0))[None, :]
    s = r + nb; s[(r <= 0) & (nb <= 0)] = 0; S["blend"] = s
    S["012s"] = m.fit(0.01, 120).scores([c])
    S["pop60m"] = np.asarray(pops.scores("pop60m", W, G, H, [-1]))
    try:
        S["ease1000"] = EASEc(G, 1000.0).scores(H)
    except Exception as ex:  # a graph with more fans than core albums has no dual form
        log("EASE skipped", ex)
    for n_, v in S.items():
        rows.append(ek.evaluate(G, [c], np.asarray(v, np.float32), n_).assign(fans=len(G.fans)))
    pd.concat(rows).to_parquet(PART)
    log(pd.Timestamp(c.origin, unit="ms").date(), c.tag, "targets", len(c.targets), "fans", len(G.fans))
R = pd.concat(rows); R.to_parquet(OUT); os.remove(PART); log("done", len(R))
