"""Cache the world of the pinned snapshot and a per-key text table (titles, band names, genre, why) from every page."""
import sys, json, sqlite3, pickle, time
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
OUT = "/work/research/r1/content/out"
import os; os.makedirs(OUT, exist_ok=True)
t0 = time.time()
W = ek.load_world(SNAP)
pickle.dump(W, open(f"{OUT}/world.pkl", "wb"))
print("world", round(time.time() - t0), "s", len(W.edges), "edges", len(W.meta), "keys")
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
rows = {}
for ep in ("collection_items", "wishlist_items"):
    for p, b, _ in responses(conn, ep):
        for it in b.get("items", []):
            k = f"{it['tralbum_type']}{it['tralbum_id']}"
            r = rows.setdefault(k, {"key": k})
            for f in ("item_title", "album_title", "band_name", "featured_track_title", "genre_id", "band_id", "album_id", "label", "also_collected_count"):
                if it.get(f) not in (None, "", "None") and f not in r:
                    r[f] = it[f]
            if it.get("why"):
                r.setdefault("why", []).append(it["why"])
T = pd.DataFrame(list(rows.values()))
T["n_why"] = T["why"].map(lambda w: len(w) if isinstance(w, list) else 0)
T["why"] = T["why"].map(lambda w: " | ".join(w) if isinstance(w, list) else "")
T.to_parquet(f"{OUT}/keytext.parquet")
print(len(T), "keys with text;", (T.n_why > 0).mean(), "share with a why;", T.label.notna().mean(), "label")
# requesters of each collection page: which population a fan came from
src = pd.read_sql("select json_extract(r.params,'$.fan_id') fan, j.requester from responses r join jobs j on j.response_id = r.id where r.endpoint='collection_items' and r.outcome='ok'", conn)
src.to_parquet(f"{OUT}/page_sources.parquet")
print(src.groupby("requester").fan.nunique())
