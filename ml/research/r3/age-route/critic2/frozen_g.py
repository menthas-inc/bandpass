"""Critic 2: the TC 'not in G' share uses G frozen at T while carts start up to 30 d later. How many not-in-G targets
had an in-pin sale by another fan before the cart started (a weekly-refreshed graph would hold them)? 0 calls.
    ml/bin/py research/r3/age-route/critic2/frozen_g.py"""
import glob, pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/age-route/out/"
W = pickle.load(open(D + "W.pkl", "rb"))
to = ek.unit_of(W, "album")
R = pd.concat([pd.read_parquet(p, columns=["ranker", "fan", "origin", "T", "target", "age"]) for p in sorted(glob.glob(D + "tc_*.parquet")) if "_pool" not in p and "_test" not in p])
R = R[R.ranker == "pop60m"]
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
R = R[R.fan.isin(uni) & (R.fan.map(ek.bucket) == "val") & ~np.isfinite(R.age)]
E = W.edges[W.edges.t.notna()][["fan", "key", "t"]].copy()
E["ent"] = E.key.map(to)
E = E[E.ent.isin(set(R.target))]
first = {}
for e, g in E.groupby("ent"):
    first[e] = (g.t.values, g.fan.values)
lag7 = ok = 0
for r in R.itertuples():
    if r.target not in first:
        continue
    ts, fs = first[r.target]
    m = fs != r.fan
    if (m & (ts < r.origin)).any(): ok += 1
    if (m & (ts < r.origin - 7 * ek.DAY)).any(): lag7 += 1
print(f"val not-in-G targets {len(R)}; an other fan's dated in-pin purchase before the cart: {ok} ({100*ok/len(R):.1f}%); before cart - 7 d: {lag7} ({100*lag7/len(R):.1f}%)")
print(f"cart start - T: median {np.median((R.origin - R['T']) / ek.DAY):.1f} d")
print(W.edges.groupby("src").t.apply(lambda s: (len(s), int(s.notna().sum()))))
