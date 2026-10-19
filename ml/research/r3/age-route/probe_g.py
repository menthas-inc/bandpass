import pickle, sys, time
sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek
W = pickle.load(open("/work/research/r3/age-route/out/W.pkl", "rb"))
NOW = int(W.edges.t.max()) + 1
print("now", NOW, len(W.edges))
for strict in (False, True):
    G = ek.as_of(W, NOW, "album", strict=strict)
    d = np.asarray(G.X.sum(0)).ravel()
    print("strict", strict, "fans", len(G.fans), "ents", len(G.ents), "nnz", G.X.nnz, "deg>=2", (d >= 2).sum(), "deg>=5", (d >= 5).sum(), "deg>=10", (d >= 10).sum(), "deg>=20", (d >= 20).sum())
for T in ("2025-11-01", "2026-09-01"):
    G = ek.as_of(W, ek.ms(T), "album", strict=True); d = np.asarray(G.X.sum(0)).ravel()
    print(T, "fans", len(G.fans), "ents", len(G.ents), "nnz", G.X.nnz, "deg>=2", (d >= 2).sum())
