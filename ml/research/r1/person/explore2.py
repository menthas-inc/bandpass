import sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek
from carts import carts
t0 = time.time()
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
print("load", round(time.time() - t0), "s; edges", len(W.edges), W.edges.src.value_counts().to_dict())
for gap in (72, 24 * 14):
    g = carts(W.owned, gap)
    print("gap", gap, "h: carts", len(g), "since 2022", (g.date >= pd.Timestamp("2022-01-01").date()).sum(), "since 2024", (g.date >= pd.Timestamp("2024-01-01").date()).sum(), "since 2025", (g.date >= pd.Timestamp("2025-01-01").date()).sum())
g = carts(W.owned, 72)
print(g[g.date >= pd.Timestamp("2021-01-01").date()][["date", "n"]].to_string())
t1 = time.time()
G = ek.as_of(W, int(g.start.iloc[-5]), "album")
print("as_of", round(time.time() - t1), "s", G.X.shape)
