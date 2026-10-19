"""Critic 2: paired intervals for D1-lag (album pop w=60 R@100, lag 0 against 7, 14, 30 days), same 16 carts and targets."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
orig = cart_origins(W.owned, "2024-01-01")
cases = ek.person_cases(W, "album", origins=orig, post_ship=False)
f = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
rows = {}
for lag in (0, 7, 14, 30):
    out = []
    for G0, c in cases:
        G = G0 if lag == 0 else ek.as_of(W, c.origin - lag * ek.DAY, "album")
        out.append(ek.evaluate(G, [c], bl.popularity(G, G.hist([c.history]), [-1], 60), f"lag{lag}"))
    rows[lag] = pd.concat(out)
for lag in (7, 14, 30):
    print(f"lag0 - lag{lag}", f(ek.paired(rows[0], rows[lag], "recall@100", boot=2000)), flush=True)
