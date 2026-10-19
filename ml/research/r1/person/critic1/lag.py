"""How much of the cart design's gain is the oracle timing: cart origins moved 1 and 3 days earlier (the gap is over 72 h,
so the targets are the same carts), album and track discovery, pop w=60 / w=120 R@100 and the ceiling."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
base = cart_origins(W.owned, "2024-01-01")
for unit in ("album", "track"):
    for lag in (0, 1, 3):
        rows = {60: [], 120: []}
        for G, c in ek.person_cases(W, unit, origins=[o - lag * ek.DAY for o in base], post_ship=False):
            H = G.hist([c.history])
            for w in rows: rows[w].append(ek.evaluate(G, [c], bl.popularity(G, H, [-1], w)))
        a, b = ek.summary(pd.concat(rows[60]), boot=500), ek.summary(pd.concat(rows[120]), boot=500)
        f = lambda t: f"{100*t[0]:.2f} [{100*t[1]:.2f}, {100*t[2]:.2f}]"
        print(unit, "lag", lag, "cases", a["cases"], "targets", a["targets"], "pop60", f(a["recall@100"]), "pop120", f(b["recall@100"]), "ceiling", f(a["ceiling"]), flush=True)
