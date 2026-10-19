"""Critic 2: how much of direction 1's reach survives serving-time constraints. 0 calls.
(a) not-in-G owned-band val targets: released before T (a discography fetched at T has them) vs after T (needs a refresh
inside the window); dated share. (b) share whose band is among the fan's 10 most-owned bands (the PoC fetches only those).
    ml/bin/py research/r3/age-route/critic2/reach_check.py"""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/age-route/out/"
X = pd.read_parquet(D + "reach_rows.parquet")
for b in ("train", "val"):
    x = X[(X.bucket == b)]; o = x[~x.inG]; ob = o[o.ownband]
    d = ob.rel_age_at_T
    print(f"## {b}: targets {len(x)}, not in G {len(o)}, owned-band not in G {len(ob)} ({100*len(ob)/len(o):.1f}%)")
    print(f"- owned-band not-in-G dated {d.notna().sum()} ({100*d.notna().mean():.0f}%); released before T {int((d > 0).sum())}, after T {int((d <= 0).sum())}")
    print(f"- of all not-in-G: owned band AND dated before T {100*((ob.rel_age_at_T > 0).sum())/len(o):.1f}%; undated {100*d.isna().sum()/len(o):.1f}%")
W = pickle.load(open(D + "W.pkl", "rb"))
to = ek.unit_of(W, "album")
band = W.meta.band.to_dict()
ent_band = {}
for k, a in W.meta.album.items():
    ent_band.setdefault(a, band.get(k))
x = X[(X.bucket == "val") & ~X.inG & X.ownband]
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(x.fan))]
hist = {f: (g.t.values, g.key.map(to).values) for f, g in P.groupby("fan")}
# origin is not in reach_rows; use the cart's T as the latest bound (history before T: conservative for top-10 rank)
top10 = []
for r in x.itertuples():
    ts, es = hist[r.fan]
    h = sorted(set(es[ts < r.T]))
    c = pd.Series([ent_band.get(e) for e in h]).dropna().value_counts()
    tb = ent_band.get(r.target)
    if tb not in c.index:
        top10.append(np.nan); continue
    rk = (c > c[tb]).sum()   # bands strictly more owned: ties favour the target band
    top10.append(rk < 10)
t = pd.Series(top10)
print(f"## val owned-band not-in-G {len(x)}: band owned before T {t.notna().sum()}; in the fan's 10 most-owned (ties favourable) {int(t.sum())} ({100*t.mean():.0f}% of owned before T)")
print(f"- not-in-G found by top-10 discographies, upper bound {100*t.sum()/ (~X[(X.bucket=='val')].inG).sum():.1f}% of not-in-G")
