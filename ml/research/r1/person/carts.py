"""The person's carts: maximal runs of purchases with no gap above GAP. A cart's origin is its first purchase (ms);
evalkit.person_cases(W, unit, origins=cart_origins(W)) then targets exactly that cart (a window runs to the next origin)."""
import numpy as np
import pandas as pd

GAP_H = 72  # pre-registered (prereg.md): a gap over 72 hours starts a new cart; sensitivity 14 days


def carts(owned: dict, gap_h: float = GAP_H) -> pd.DataFrame:
    t = np.sort(np.fromiter(owned.values(), np.int64))
    new = np.r_[True, np.diff(t) > gap_h * 3.6e6]
    cid = np.cumsum(new) - 1
    d = pd.DataFrame({"t": t, "cart": cid})
    g = d.groupby("cart").t.agg(["min", "max", "size"]).rename(columns={"min": "start", "max": "end", "size": "n"})
    g["date"] = pd.to_datetime(g.start, unit="ms", utc=True).dt.date
    return g


def cart_origins(owned: dict, since: str = "2024-01-01", gap_h: float = GAP_H) -> list:
    from lib import evalkit as ek
    g = carts(owned, gap_h)
    return [int(s) for s in g.start if s >= ek.ms(since)]
