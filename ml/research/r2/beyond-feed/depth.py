"""Mechanism: age at T of the 50th entry of each newest-first list (its share of a 100 slot mix). Pin, 0 calls."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply"); sys.path.insert(0, "/work/research/r2/beyond-feed")
import numpy as np, pandas as pd
from lib import evalkit as ek
import supply as SU
from age import world, followed, PIN
SU.PIN = PIN
W = world(); pb, pl = SU.person_meta(W); fol = followed(W, PIN)
S = SU.Supply(W, SU.discographies(PIN), pb, pl)
out = []
for T in ek.cart_origins(W, "2022-01-01", 72):
    if T >= ek.SHIP: continue
    hist = {S.to_a(k) for k, at in W.owned.items() if at < T}
    fb = {b for b, t in fol.items() if t < T}
    for name, U, keep in (("rec", S.universe(T), None), ("feedF", S.universe(T, fb), fb)):
        d = sorted((v[2] for e, v in U.items() if e not in hist and (keep is None or S.ent_src[e] & keep)), reverse=True)
        out.append((name, (T - d[49]) / ek.DAY if len(d) >= 50 else np.nan))
o = pd.DataFrame(out, columns=["list", "age50_d"])
print(o.groupby("list").age50_d.describe(percentiles=[.1, .5, .9]).round(1).to_string())
