"""Names for the scenes report (host, stdlib): album titles and band and label names from the crawl's fan pages.
The dataset keeps ids only; these names stay in data/scenes/ on the laptop. Run: python3 ml/research/lead/scenes/names.py"""
import json, os, sqlite3, sys

ML = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, ML)
from lib.body import text

albums, bands, labels = {}, {}, {}
db = sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)
for (b,) in db.execute("select body from responses where endpoint = 'collection_items' and outcome = 'ok'"):
    for it in json.loads(text(b)).get("items", []):
        a = (it.get("album_id") or it["tralbum_id"]) if it["tralbum_type"] == "t" else it["tralbum_id"]
        if a and a not in albums:
            albums[a] = [it.get("album_title") or it.get("item_title") or "", it.get("band_name") or ""]
        if it.get("band_id") and it.get("band_name"): bands[it["band_id"]] = it["band_name"]
        if it.get("label_id") and it.get("label"): labels[it["label_id"]] = it["label"]
os.makedirs(os.path.join(ML, "data", "scenes"), exist_ok=True)
json.dump({"albums": albums, "bands": bands, "labels": labels}, open(os.path.join(ML, "data", "scenes", "names.json"), "w"))
print(f"{len(albums):,} albums, {len(bands):,} bands, {len(labels):,} labels")
