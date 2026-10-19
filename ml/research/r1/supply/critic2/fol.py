"""Critic 2: is the follow list complete, and how do follow dates relate to first purchase (auto-follow)?"""
import sys, sqlite3, json; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
from supply import world, person_meta, PIN
W = world(); pb, pl = person_meta(W)
conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
n = 0
for p, b, _ in responses(conn, "following_bands"):
    if int(p.get("fan_id", 0)) == W.person:
        n += 1
        fl = b.get("followeers") or []
        print("page params", {k: v for k, v in p.items() if k != "fan_id"}, "n", len(fl), "keys", [k for k in b if k != "followeers"], {k: b[k] for k in b if k in ("more_available", "last_token")})
print("pages", n)
fol = {}
for p, b, _ in responses(conn, "following_bands"):
    if int(p.get("fan_id", 0)) == W.person:
        for f in b.get("followeers") or []:
            fol[int(f["band_id"])] = pd.Timestamp(f["date_followed"])
s = pd.Series(fol)
print("follows", len(s), "min", s.min(), "max", s.max())
print(s.dt.year.value_counts().sort_index().to_string())
# first purchase per band/label
first = {}
for k, at in W.owned.items():
    for x in (pb.get(k), pl.get(k)):
        if x is not None:
            first[x] = min(first.get(x, np.inf), at)
d = []
for b, t in fol.items():
    if b in first:
        d.append((ek.ms(t) - first[b]) / ek.DAY)
d = np.array(d)
print("owned&followed", len(d), "follow - first purchase days: quantiles", np.percentile(d, [5, 25, 50, 75, 95]).round(1))
print("share within +-1 day", np.mean(np.abs(d) <= 1).round(3), "follow before purchase >1d", np.mean(d < -1).round(3), "after >1d", np.mean(d > 1).round(3))
ownb = set(first)
print("owned bands/labels ever", len(ownb), "followed", len(ownb & set(fol)))
# owned bands never followed by purchase year
fy = pd.Series({b: pd.Timestamp(t, unit="ms").year for b, t in first.items()})
print("share of owned entities followed today, by first purchase year")
print(pd.DataFrame({"n": fy.groupby(fy).size(), "fol": fy.index.to_series().isin(set(fol)).groupby(fy.values).mean().round(2)}).to_string())
