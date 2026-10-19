"""Population sizes only (no ranker rows): exposure strata of the person's pre-ship album cart targets since 2021 and 2024."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import pandas as pd
from lib import evalkit as ek
from world import load
from exposure import Exposure
W, fb, rel, prov = load()
X = Exposure(W, fb, rel); to = X.to
org = ek.cart_origins(W, since="2021-01-01")
ends = org[1:] + [ek.SHIP]
rows = []
for t, e in zip(org, ends):
    if t >= ek.SHIP: continue
    e = min(e, ek.SHIP)
    hist = {to(k) for k, at in W.owned.items() if at < t}
    tg = sorted({to(k) for k, at in W.owned.items() if t <= at < e} - hist)
    if tg: rows.append(X.flags(t, tg).assign(origin=t))
d = pd.concat(rows).reset_index(drop=True); d["since24"] = d.origin >= ek.ms("2024-01-01")
d.to_parquet("/work/research/r2/attack-pop/flags.parquet")
for s, g in (("2021+", d), ("2024+", d[d.since24])):
    print(s, "carts", g.origin.nunique(), "targets", len(g), g[["F90", "Fany", "Bany", "Bnew", "E", "U0", "rel_known"]].mean().round(3).to_dict())
    print("   carts with an unexposed (not E) target", g[~g.E].origin.nunique(), "targets", int((~g.E).sum()), "| U0 carts", g[g.U0].origin.nunique(), "targets", int(g.U0.sum()))
    print("   2x2 F90 x Bnew", pd.crosstab(g.F90, g.Bnew).values.tolist(), "| 2x2 Fany x Bany", pd.crosstab(g.Fany, g.Bany).values.tolist())
