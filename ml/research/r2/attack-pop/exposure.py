"""Per-target exposure flags at a cart origin T: could Bandcamp's own surfaces have shown the album before the cart?
F90/Fany: a fan the person followed before T has a dated edge (buyer list mod_date or page purchase) to the album in the
90 days before T / at any time before T. Bnew: the album's band or label was followed (dated) or owned before T and the
album was released in [T-90d, T+30d) (pre-orders). Bany: the band or label was followed or owned before T."""
import numpy as np, pandas as pd
from collections import defaultdict
DAY = 86_400_000

class Exposure:
    def __init__(self, W, fb, rel):
        import sys; sys.path.insert(0, "/work")
        from lib import evalkit as ek
        self.W, self.fb = W, fb
        to = ek.unit_of(W, "album")
        self.to = to
        e = W.edges[W.edges.fan.isin(set(W.follows))]
        self.fe = defaultdict(list)          # album -> [(fan, t)]
        for f, k, t in zip(e.fan.values, e.key.values, e.t.values):
            self.fe[to(k)].append((int(f), int(t)))
        self.rel = defaultdict(lambda: None)
        for k, t in rel.items():
            a = to(k); self.rel[a] = t if self.rel[a] is None else min(self.rel[a], t)
        m = W.meta
        self.band = m.groupby("album")["band"].first().to_dict(); self.label = m.groupby("album")["label"].first().to_dict()
        num = lambda s: int(s[1:]) if isinstance(s, str) and s[1:].isdigit() else None
        self.num = num
        self.owned_ba = sorted(((at, num(self.band.get(to(k)))), (at, num(self.label.get(to(k))))) for k, at in W.owned.items())

    def ids(self, a):
        return {x for x in (self.num(self.band.get(a)), self.num(self.label.get(a))) if x}

    def flags(self, T, targets):
        fol = {f for f, at in self.W.follows.items() if at < T}
        known = {b for b, at in self.fb.items() if at < T}
        for (at1, b), (at2, l) in self.owned_ba:
            if at1 >= T: break
            known |= {x for x in (b, l) if x}
        out = []
        for a in targets:
            ed = [t for f, t in self.fe.get(a, []) if f in fol and t < T]
            f90 = any(t >= T - 90 * DAY for t in ed); fany = bool(ed)
            bany = bool(self.ids(a) & known)
            r = self.rel[a]
            bnew = bany and r is not None and T - 90 * DAY <= r < T + 30 * DAY
            out.append(dict(target=a, F90=f90, Fany=fany, Bany=bany, Bnew=bnew, rel_known=r is not None,
                            E=f90 or bnew, U0=not (fany or bany)))
        return pd.DataFrame(out)
