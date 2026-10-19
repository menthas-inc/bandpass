import sys, time; sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek
t0 = time.time()
W = ek.load_world(sys.argv[1])
print("world", len(W.edges), W.edges.src.value_counts().to_dict(), "pages100 fans", len(W.pages100), round(time.time() - t0), "s")
print("meta coverage: album folded", (W.meta.album != W.meta.index).mean(), "label known", W.meta.label.str.startswith("l").mean(), "genre", (W.meta.genre != "").mean(), "band unknown", W.meta.band.str.startswith("b?").mean())
T = ek.ms("2026-07-01")
for unit in ek.UNITS:
    G = ek.as_of(W, T, unit)
    core = (G.pop >= 2).sum()
    cs = ek.fan_cases(W, G)
    print(unit, "fans", len(G.fans), "ents", len(G.ents), "edges", G.X.nnz, "core>=2", core, "val cases", len(cs), "targets", sum(len(c.targets) for c in cs))
for unit in ("track", "album"):
    for G, c in ek.person_cases(W, unit):
        print(unit, ek.pd.Timestamp(c.origin, unit="ms").date(), c.tag, "fans", len(G.fans), "ents", len(G.ents), "core", (G.pop >= 2).sum(), "hist", len(c.history), "targets", len(c.targets), "in universe", sum(t in G.ent_index for t in c.targets))
