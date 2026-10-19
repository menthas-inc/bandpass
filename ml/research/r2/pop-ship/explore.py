"""Exploration on the pin (0 calls): world size, R0, carts since 2021, wishlist dates, owned-band discography coverage."""
import sys, sqlite3, pickle, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
t0 = time.time()
W = ek.load_world(PIN)
pickle.dump(W, open("/work/research/r2/pop-ship/world.pkl", "wb"))
print("world", len(W.edges), "pages100", len(W.pages100), "min_shared", W.min_shared, f"{time.time()-t0:.0f}s")
con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
print("R0", len(R0))
c21 = ek.cart_origins(W, "2021-01-01"); c24 = ek.cart_origins(W, "2024-01-01")
print("carts since 2021", len(c21), "pre-ship", sum(t < ek.SHIP for t in c21), "since 2024", len(c24))
w = pd.Series(W.wished)
print("wished", len(w), "dated", (w > 0).sum(), "range", pd.to_datetime(w[w > 0].min(), unit="ms"), pd.to_datetime(w[w > 0].max(), unit="ms"))
print("wished also owned", sum(k in W.owned for k in W.wished))
from supply import discographies, person_meta
disc = discographies(PIN); pband, plabel = person_meta(W)
ob = set(pband.values())
print("discographies", len(disc), "owned seller bands", len(ob), "covered", len(ob & set(disc)))
print("follows (person, dated)", len(W.follows), sum(v > 0 for v in W.follows.values()))
