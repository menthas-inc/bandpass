"""E1 follow-up (exploratory, not in prereg): which surface could have shown the exposed purchases: followed fan, followed band, neither."""
import json, sys, pickle, sqlite3, collections
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
P = pd.read_csv("/work/research/r1/loop/e1_purchases.csv")
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
fb = {}
import datetime as dt
FMT = "%d %b %Y %H:%M:%S GMT"
for p, b in conn.execute("select params, body from responses where endpoint='following_bands' and outcome='ok'"):
    p, b = json.loads(p), json.loads(b)
    if int(p.get("fan_id", 0)) != W.person: continue
    for f in b.get("followeers", []) + b.get("followees", []) if isinstance(b, dict) else []:
        bid = f.get("band_id") or f.get("id")
        df = f.get("date_followed")
        if bid and df: fb[str(bid)] = int(dt.datetime.strptime(df, FMT).replace(tzinfo=dt.timezone.utc).timestamp() * 1000)
print("followed bands", len(fb))
band = W.meta["band"].to_dict()
lab = W.meta["label"].to_dict()
P["band"] = P.key.map(lambda k: band.get(k, "")[1:])
P["label"] = P.key.map(lambda k: lab.get(k, "")[1:])
P["followed_band"] = [(fb.get(b, 9e18) < t) or (fb.get(l, 9e18) < t) for b, l, t in zip(P.band, P.label, P.t)]
P["followed_band_after"] = [(b in fb or l in fb) and not fb_ for b, l, fb_ in zip(P.band, P.label, P.followed_band)]
print("followed after purchase:", int(P.followed_band_after.sum()), "dates of follows after SHIP:", sum(v >= ek.SHIP for v in fb.values()))
owned_before = {k for k, t in W.owned.items() if t < ek.SHIP}
own_bands = {band.get(k, "")[1:] for k in owned_before}
P["own_band"] = P.band.isin(own_bands)
A = P.groupby("album").agg(exposed=("exposed", "any"), ff=("followed_fan", "any"), fbnd=("followed_band", "any"), ob=("own_band", "any"))
A["neither"] = ~A.ff & ~A.fbnd
print(A[A.exposed][["ff", "fbnd", "ob", "neither"]].sum().to_dict(), "of", int(A.exposed.sum()), "exposed albums")
# in the as-of SHIP universe (recs could show it)?
G = ek.as_of(W, ek.SHIP, "album")
A["in_U"] = [a in G.ent_index for a in A.index]
print(pd.crosstab([A.exposed, A.neither], A.in_U))
# how many distinct days/sessions did the person play before the cart
print("first-play hour histogram", pd.cut(P.first_play_h, [0, 1, 3, 6, 12, 25]).value_counts().sort_index().to_dict())
