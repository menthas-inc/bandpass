import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np
from lib import evalkit as ek, baselines as bl
from world import load
from run_lib import ease32
W = load()[0]; org = ek.cart_origins(W, since="2021-01-01")
G, c = ek.person_cases(W, "album", origins=org[10:12], strict=True, post_ship=False)[0]
H = G.hist([c.history]); a = bl.EASE(G).scores(H, 3000); b = ease32(G, H, 3000)
ra, rb = np.argsort(-a[0])[:200], np.argsort(-b[0])[:200]
print("top-200 overlap", len(set(ra) & set(rb)), "max rel diff", float(np.abs(a - b).max() / np.abs(a).max()))
assert len(set(ra) & set(rb)) >= 195
