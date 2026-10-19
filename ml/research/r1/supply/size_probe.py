"""Size a probe: bands of popularity's top-N album candidates per person origin that are not owned bands/labels."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np
from lib import evalkit as ek, baselines as bl
from supply import world, person_meta
W = world(); pband, plabel = person_meta(W)
owned = set(pband.values()) | set(plabel.values())
for N in (100, 200, 300):
    bands = set(); per = []
    for G, c in ek.person_cases(W, "album"):
        H = G.hist([c.history]); s = bl.popularity(G, H, [-1], 60)[0].copy()
        s[H[0].indices] = -1
        top = np.argsort(-s)[:N]
        bs = {G.attrs.band.values[j] for j in top}
        bs = {int(b[1:]) for b in bs if b[1:].isdigit()} - owned
        per.append(len(bs)); bands |= bs
    print(N, "distinct non-owned bands", len(bands), "per origin", per)
