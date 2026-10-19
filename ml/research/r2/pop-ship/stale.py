"""Refresh staleness (0 calls): pop60m when each fan's page was last read a random age before T (uniform [0, A) days;
A = 7, the shipped close-fan refresh, and 30, the others'), on the 55 album carts since 2021. Served exclusions on."""
import pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek
import pops
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
P0 = pops.page_edges(W)
fans = P0.fan.unique()
rows = []
for G, c in ek.person_cases(W, "album", origins=ek.cart_origins(W, "2021-01-01"), strict=True, post_ship=False):
    H = G.hist([c.history]); to = ek.unit_of(W, "album")
    wi = [G.ent_index[to(k)] for k, at in W.wished.items() if 0 < at < c.origin and to(k) in G.ent_index]
    for A in (0, 7, 30):
        age = dict(zip(fans, np.random.default_rng(c.origin % 2**32).uniform(0, A, len(fans)) * ek.DAY)) if A else None
        P = P0 if A == 0 else P0[P0.t < c.origin - P0.fan.map(age).values]
        pops._page["P"] = P  # the cache keeps W; swap the edges the extension would hold
        s = np.array(pops.scores("pop60m", W, G, H, [-1])); s[:, wi] = 0
        rows.append(ek.evaluate(G, [c], s, f"pop60m|age<{A}d"))
    pops._page["P"] = P0
R = pd.concat(rows)
by = {n: g for n, g in R.groupby("ranker")}
for n in ("pop60m|age<7d", "pop60m|age<30d"):
    d = (ek.case_metrics(by[n])["recall@100"] - ek.case_metrics(by["pop60m|age<0d"])["recall@100"]).values
    B = d[np.random.default_rng(0).integers(0, len(d), (10000, len(d)))].mean(1)
    print(f"{n} minus fresh: {100*d.mean():+.2f} [{100*np.quantile(B, .025):+.2f}, {100*np.quantile(B, .975):+.2f}] (G-universe, cart-level)")
for n, g in by.items():
    s = ek.summary(g, boot=200)
    print(n, f"R@100 {100*s['recall@100'][0]:.2f}, micro hits {int((g['rank'].astype(float) < 100).sum())} of {len(g)}, carts with a hit {int(ek.case_metrics(g)['recall@100'].gt(0).sum())}")
