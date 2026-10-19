import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np
from lib import evalkit as ek, baselines as bl
from world import load
from run_lib import LowEASE
W = load()[0]; org = ek.cart_origins(W, since="2021-01-01")
G0, c = ek.person_cases(W, "album", origins=org[40:42], strict=True, post_ship=False)[0]
from types import SimpleNamespace
G = SimpleNamespace(X=G0.X[:600].tocsr(), ents=G0.ents, ent_index=G0.ent_index, hist=G0.hist)  # 600 fans: the dual form
H = G.hist([c.history, G.ents[:0] + [G.ents[j] for j in G.X[3].indices]])
a = bl.EASE(G, drop_rows=[3]).scores(H, 3000); b = LowEASE(G, drop_rows=[3], chunk=1000).scores(H, 3000)
for i in range(2):
    ra, rb = np.argsort(-a[i])[:200], np.argsort(-b[i])[:200]
    print("row", i, "top-200 overlap", len(set(ra) & set(rb)), "max rel diff", float(np.abs(a[i] - b[i]).max() / np.abs(a[i]).max()))
    assert len(set(ra) & set(rb)) >= 195
