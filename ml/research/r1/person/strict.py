"""Strict admissibility sensitivity on the cart origins since 2024: the fixed best R@100 baseline and the ceiling."""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek, baselines as bl
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
O = ek.cart_origins(W)
s_ = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
for unit, w in (("track", 120), ("album", 60), ("band", None), ("label", None)):
    for strict in (False, True):
        rows = []
        for G, c in ek.person_cases(W, unit, origins=O, strict=strict, post_ship=False):
            H = G.hist([c.history])
            S = bl.popularity(G, H, [-1], w) if w else bl.rp3beta(G, H, [-1], 0.5, 0.25)
            rows.append(ek.evaluate(G, [c], S))
        s = ek.summary(pd.concat(rows))
        print(f"| {unit} | {'strict' if strict else 'non-strict'} | {'pop w=%d' % w if w else 'rp3 a=0.5 b=0.25'} | {s_(s['recall@100'])} | {s_(s['ceiling'])} |")
