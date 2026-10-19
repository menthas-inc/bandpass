"""D1-lag (prereg addendum 3): the same 2024+ pre-ship carts and targets, the person's history at the cart, the graph as of
0, 3, 7, 14, 30 days before it (a Build that stale). Album and track discovery, pop w=60 / w=120 R@100 and the ceiling.

    ml/bin/py research/r1/person/lag.py
"""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins

W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
orig = cart_origins(W.owned, "2024-01-01")
f = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
print("| unit | lag (days) | carts | targets | ceiling | pop w=60 R@100 | pop w=120 R@100 |\n|---|---|---|---|---|---|---|")
for unit in ("album", "track"):
    cases = [(G, c) for G, c in ek.person_cases(W, unit, origins=orig, post_ship=False)]
    for lag in (0, 3, 7, 14, 30):
        rows = {60: [], 120: []}
        for G0, c in cases:
            G = G0 if lag == 0 else ek.as_of(W, c.origin - lag * ek.DAY, unit)
            H = G.hist([c.history])
            for w in rows:
                rows[w].append(ek.evaluate(G, [c], bl.popularity(G, H, [-1], w)))
        a, b = ek.summary(pd.concat(rows[60]), boot=1000), ek.summary(pd.concat(rows[120]), boot=1000)
        print(f"| {unit} | {lag} | {a['cases']} | {a['targets']} | {f(a['ceiling'])} | {f(a['recall@100'])} | {f(b['recall@100'])} |", flush=True)
