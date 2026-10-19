"""Exploratory (post-hoc): the person's purchases from bands they already own, release-to-purchase lag, from the probed discographies.

usage: feed.py <exploration snapshot>
"""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
rel, disc = {}, {}
for p, b in conn.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='r1-content' and r.endpoint='band_details' and r.outcome='ok'"):
    p, b = json.loads(p), json.loads(b)
    ds = [(to(("a" if d["item_type"] == "album" else "t") + str(d["item_id"])), ek.ms(d["release_date"])) for d in b.get("discography", []) if d.get("release_date")]
    disc[f"b{p['band_id']}"] = ds
    for e, t in ds: rel[e] = t
first = {}
for k, at in sorted(W.owned.items(), key=lambda x: x[1]):
    first.setdefault(to(k), at)
band_first = {}
for a, at in sorted(first.items(), key=lambda x: x[1]):
    band_first.setdefault(BAND.get(a, "?"), at)
rows = []
for a, at in first.items():
    b = BAND.get(a, "?")
    if b not in disc or a not in rel or at >= ek.SHIP: continue
    rows.append((a, b, at, rel[a], band_first[b] < at - ek.DAY))
D = pd.DataFrame(rows, columns=["album", "band", "bought", "released", "own_before"])
D["lag"] = (D.bought - D.released) / ek.DAY
print(len(D), "pre-ship album purchases from", D.band.nunique(), "probed bands;", D.own_before.mean().round(3), "from a band owned before")
for own, g in D.groupby("own_before"):
    print(f"own band before={own}: n={len(g)}, lag days median {g.lag.median():.0f}; bought within 30 d of release {(g.lag.between(-1, 30)).mean():.0%}, within 90 d {(g.lag.between(-1, 90)).mean():.0%}, preorder {(g.lag < -1).mean():.0%}")
# feed size: releases per probed band per 90 days in 2025-2026
r = [sum(1 for e, t in d if ek.ms("2025-01-01") <= t < ek.ms("2026-07-01")) / 6 for d in disc.values()]
print(f"releases per probed band per quarter (2025-01..2026-06): mean {np.mean(r):.2f}, median {np.median(r):.2f}")
