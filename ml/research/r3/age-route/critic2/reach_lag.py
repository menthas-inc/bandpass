"""Critic 2: dated owned-band not-in-G val targets released before cart start minus a refresh lag (0 / 7 d). 0 calls.
    ml/bin/py research/r3/age-route/critic2/reach_lag.py"""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/age-route/out/"
X = pd.read_parquet(D + "reach_rows.parquet")
R = pd.concat([pd.read_parquet(p, columns=["ranker", "fan", "origin", "T", "target"]) for p in sorted(glob.glob(D + "tc_*.parquet")) if "_pool" not in p and "_test" not in p])
R = R[R.ranker == "pop60m"].drop(columns="ranker")
X = X[(X.bucket == "val") & ~X.inG].reset_index(drop=True)
X["origin"] = R[R.fan.isin(set(X.fan))].reset_index(drop=True).merge(X[["fan", "T", "target"]].assign(i=np.arange(len(X))), on=["fan", "T", "target"]).drop_duplicates("i").set_index("i").origin.reindex(range(len(X))).values
o = X[X.ownband & X.rel_age_at_T.notna()]
rel = o["T"] - o.rel_age_at_T * ek.DAY
for lag in (0, 7):
    k = (rel < o.origin - lag * ek.DAY)
    print(f"dated owned-band not-in-G {len(o)}: released before cart start - {lag} d: {int(k.sum())} ({100*k.mean():.0f}%)")
print(f"before T: {int((o.rel_age_at_T > 0).sum())} ({100*(o.rel_age_at_T > 0).mean():.0f}%)")
