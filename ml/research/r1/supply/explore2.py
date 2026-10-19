import sys, pickle; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
W = pickle.load(open("/work/research/r1/supply/W.pkl", "rb"))
to_b = ek.unit_of(W, "band")
album_band = W.meta.groupby("album")["band"].first().to_dict()
pcs = ek.person_cases(W, "album", post_ship=False)
a = b = n = 0; diff = []
for G, c in pcs:
    hb = {to_b(k) for k, at in W.owned.items() if at < c.origin}
    for t in c.targets:
        n += 1; x1 = to_b(t) in hb; x2 = album_band.get(t, to_b(t)) in hb
        a += x1; b += x2
        if x1 != x2: diff.append((t, to_b(t), album_band.get(t)))
print(n, a / n, b / n, diff[:10])
print(W.meta.loc[[d[0] for d in diff[:5]]])
m = W.meta
print(m[m.album.isin([d[0] for d in diff[:3]])])
