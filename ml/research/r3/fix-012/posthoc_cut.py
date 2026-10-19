"""POST HOC (after the prereg): 012f scored with the person's serving cut (3,000 candidates) instead of the fan scoring
cut (1,000), on RH's cases, same fit. Does the cut, not the ranker, limit 012's reach?  0 calls.
    ml/bin/py research/r3/fix-012/posthoc_cut.py      -> out/rh_cut.parquet"""
import dataclasses, pickle, sys
sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd
import score as S
from lib import evalkit as ek
import lib.port012 as P

W = pickle.load(open(S.WPKL, "rb"))
ST, design = S.strata(W)
fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
spec, drop = S.rh_cases(W, fans, "rh", to, mine)
W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True)); NOW = int(W.edges.t.max()) + 1
G = ek.as_of(W2, NOW, "album"); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
m = S.fit012(W2, G, design); S.log("012f w", dict(zip(m.names, np.round(m.w, 3))))
rows = []
for size in (1000, 3000):
    P.SCORE_CANDIDATES = size
    for k in range(0, len(cs), 50):
        rows.append(ek.evaluate(G, cs[k:k + 50], m.scores(cs[k:k + 50]), f"012f-cut{size}"))
    S.log("cut", size, "done")
pd.concat(rows).to_parquet(S.D + "rh_cut.parquet")
