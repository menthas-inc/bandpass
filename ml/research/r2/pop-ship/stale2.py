"""Robustness of H2 to refresh staleness (0 calls): every fan's page as read a uniform [0, 7) days before the cart (the
shipped close-fan refresh), applied to the whole world, so pop60m and the served 012 both see the stale pages. Carts since
2021, album, graph universe, served exclusions."""
import dataclasses, os, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012
import pops
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
A = float(sys.argv[1]) if len(sys.argv) > 1 else 7
out = f"/work/research/r2/pop-ship/out/stale_{int(A)}.parquet"
fans = W.edges.fan.unique()
rows = []
for T in ek.cart_origins(W, "2021-01-01"):
    if T >= ek.SHIP:
        continue
    age = pd.Series(np.random.default_rng(T % 2**32).uniform(0, A, len(fans)) * ek.DAY, index=fans)
    e = W.edges
    keep = (e.src == "list") | (e.t < T - e.fan.map(age).values)
    W2 = dataclasses.replace(W, edges=e[keep].reset_index(drop=True))
    for G, c in ek.person_cases(W2, "album", origins=[T], strict=True, post_ship=False):
        H = G.hist([c.history]); to = ek.unit_of(W, "album")
        wi = [G.ent_index[to(k)] for k, at in W.wished.items() if 0 < at < T and to(k) in G.ent_index]
        sc = {"pop60m": np.array(pops.scores("pop60m", W2, G, H, [-1])), "012s": Port012(W2, G, W2.follows, served=True).fit(0.01, 120).scores([c])}
        for n, s in sc.items():
            s = np.array(s); s[:, wi] = 0
            rows.append(ek.evaluate(G, [c], s, n))
    print(pd.Timestamp(T, unit="ms").date(), flush=True)
pd.concat(rows).to_parquet(out)
