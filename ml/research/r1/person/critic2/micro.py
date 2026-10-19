"""Critic 2: cart-mean vs micro (target-weighted) ceilings from h6's info CSVs, and the share of the cart-mean gain from one cart."""
import sys; sys.path.insert(0, "/work")
import glob, pandas as pd
from lib import evalkit as ek
S24 = ek.ms("2024-01-01")
for p in sorted(glob.glob("research/r1/person/out/h6/*-info.csv")):
    I = pd.read_csv(p); I = I[(I.tag == "pre") & (I.origin >= S24)]
    w = I.targets
    cm = {c: 100 * I[c].mean() for c in ("ceil_graph", "ceil_win", "ceil_any")}
    mi = {c: 100 * (I[c] * w).sum() / w.sum() for c in cm}
    gain = 100 * (I.ceil_win - I.ceil_graph) / len(I)
    top = gain.max(); who = pd.to_datetime(I.origin[gain.idxmax()], unit="ms").date()
    print(p.split("/")[-1], len(I), "carts | cart-mean", {k: round(v, 1) for k, v in cm.items()}, "| micro", {k: round(v, 1) for k, v in mi.items()},
          f"| largest single-cart share of the window gain {top:.1f} of {gain.sum():.1f} ({who}, targets {int(I.targets[gain.idxmax()])})")
