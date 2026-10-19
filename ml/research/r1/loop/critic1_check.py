import sys, pickle, collections
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
x = load_export()
L = x.listens
print("listen cols", list(L.columns))
print("listen min", pd.Timestamp(L["at"].min(), unit="ms"), "max", pd.Timestamp(L["at"].max(), unit="ms"))
d = pd.to_datetime(L["at"], unit="ms").dt.date
print("plays per day", d.value_counts().sort_index().to_dict())
post = sorted(t for k,t in W.owned.items() if t >= ek.SHIP)
print("post purchases", len(post), pd.Timestamp(post[0],unit="ms"), pd.Timestamp(post[-1],unit="ms"))
print("plays before cart", int((L["at"] < post[0]).sum()), "hours of log before cart", round((post[0]-L["at"].min())/3.6e6,1))
print("origin", L.origin.value_counts(dropna=False).to_dict())
print("fans source", x.fans["source"].value_counts().to_dict() if "source" in x.fans.columns else list(x.fans.columns))
# dwell thresholds vs purchase (all on pre-cart plays essentially)
alb = ek.unit_of(W, "album")
bought = {}
for k_, t in W.owned.items():
    a = alb(k_); bought[a] = min(bought.get(a, 9e18), t)
old = L[L["at"] < L["at"].max() - 7*ek.DAY].copy()
old["album"] = old.key.map(alb)
old["b7"] = [(bought.get(a,9e18) >= t) and (bought.get(a,9e18)-t <= 7*ek.DAY) for a,t in zip(old.album, old["at"])]
print("old plays", len(old), "dates", pd.to_datetime(old["at"],unit="ms").dt.date.value_counts().to_dict())
for th in (10,30,60,120):
    print(th, "s: >=", round(old[old.seconds>=th].b7.mean(),3), (old.seconds>=th).sum(), " <", round(old[old.seconds<th].b7.mean(),3), (old.seconds<th).sum())
print("seconds quantiles", L.seconds.quantile([.1,.25,.5,.75,.9]).to_dict())
# distinct albums played on cart day and how many bought
print("distinct albums in old plays", old.album.nunique(), "bought within 7d", old.groupby("album").b7.any().sum())
