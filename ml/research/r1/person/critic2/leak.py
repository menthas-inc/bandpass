"""Critic 2: h6.candidates() drops every release in W.owned, i.e. owned at ANY time, including the cart's own purchases.
Count album targets (2024+ pre) that are in the 120-day owned-band window but were removed only because the person
bought them later (at or after the origin)."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import h6  # loads the world and discographies at import (main guarded)
from lib import evalkit as ek
W, to = h6.W, h6.to
o = [x for x in h6.cart_origins(W.owned, "2024-01-01")]
tot = lost = lost_any = 0
for G0, c in ek.person_cases(W, "album", origins=o, post_ship=False):
    T = c.origin
    aff = h6.affinity(T)
    hist = set(c.history)
    win_all, win_h6 = set(), set(h6.candidates(T, hist, aff))
    for e in aff:
        for k, r in h6.disco[int(e[1:])].items():
            if T - h6.WIN <= r < T and not (k in W.owned and W.owned[k] < T) and to(k) not in hist:
                win_all.add(to(k))
    tg = set(c.targets)
    a = len(tg & win_all - set(G0.ent_index)); b = len(tg & win_h6 - set(G0.ent_index))
    tot += len(tg); lost += a - b
    print(ek.pd.to_datetime(T, unit="ms").date(), len(tg), "reachable only via window: correct", a, "h6", b, flush=True)
print("targets", tot, "dropped from H6's candidates by the future-owned filter", lost)
