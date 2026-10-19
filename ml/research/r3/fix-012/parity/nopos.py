"""How many big-fixture training cases have no target in their 400-row cut (the cases only the fix creates), and the
weights each mode learns there.   ml/bin/py research/r3/fix-012/parity/nopos.py"""
import sys; sys.argv += ["big"]; sys.path.insert(0, "/work/research/r3/fix-012/parity"); sys.path.insert(0, "/work")
import json, numpy as np
import check as C
from lib import evalkit as ek
from lib.port012 import Port012
from supply import extend
fx = json.load(open(C.D + C.FXN)); W, s, disc = C.world(fx)
G = ek.as_of(W, C.NOW, "album"); G, _ = extend(G, {k: (f"b{b}", None, C.NOW - 50 * C.DAY) for k, b in disc.items()})
for fill in (False, True):
    m = Port012(W, G, W.follows, served=True, fill=fill)
    nopos = sum(not np.isin(t, E).any() for (E, R), t, _ in m.train_rows)
    miss = sum(int((~np.isin(t, E)).sum()) for (E, R), t, _ in m.train_rows)
    print(f"fill={fill}: {len(m.train_rows)} cases, {nopos} with no target in the cut, {miss} targets outside it; w",
          dict(zip(m.names, np.round(m.fit().w, 2))))
