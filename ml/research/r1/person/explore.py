"""Explore the person's dated history: carts, units, what the snapshot holds about the person's own items."""
import sys, json, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import load_export, responses
SNAP = "data/snapshots/crawl-20261017T184704.db"
x = load_export()
person = x.fan_id
o = x.owned.dropna().copy()
o["t"] = pd.to_datetime(o.purchased_at, unit="ms", utc=True)
print("owned", len(x.owned), "dated", len(o), "tracks", (o.key.str[0] == "t").sum())
o["day"] = o.t.dt.floor("D")
days = o.groupby("day").size()
print("purchase days", len(days))
# carts: gaps between successive purchases
ts = np.sort(o.purchased_at.values)
gaps = np.diff(ts) / 3.6e6
for thr in (1, 6, 24, 72):
    print(f"sessions with gap>{thr}h:", (gaps > thr).sum() + 1)
since = o[o.t >= "2024-01-01"]
print(since.groupby("day").size().to_string())
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
n = 0
for p, b, at in responses(conn, "collection_items"):
    if int(p.get("fan_id", 0)) == person:
        n += 1
        if n == 1:
            it = b["items"][0]
            print("person page keys", sorted(it.keys()))
            print({k: it[k] for k in it if k in ("price", "currency", "purchased", "tralbum_type", "label", "label_id", "genre_id", "is_purchasable", "item_type", "also_collected_count", "featured_track_duration", "sale_item_type")})
print("person collection pages", n)
for ep in ("tralbum_details", "band_details", "wishlist_items", "following_bands"):
    print(ep, conn.execute("select count(*) from responses where endpoint=? and outcome='ok'", (ep,)).fetchone())
