"""Round 0's shared crawl (the plan review of 2026-10-17): enqueue once, before any agent runs.

- The person: their own collection at 100 a page, their wishlist, their follows.
- Their buyer lists again, now with every buyer's mod_date (the 20-item graph stored them undated), newest purchases first.
- 100-item pages for a random 1,000 of the crawled fans (fixed hash order), to test whether co-purchase structure exists at all.
- A first random reference sample from outside the ego graph: discover's random slice for each top-level genre.

Run on the host (stdlib only): python3 ml/harness/seed_round0.py
"""
import glob, hashlib, json, os, urllib.request

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
x = json.load(open(max(glob.glob(os.path.join(ML, "data", "exports", "bandpass-export-*.json")), key=os.path.getmtime)))
st, g = x["storage"], x["graph"]
ck = max((k for k in st if k.startswith("collection:")), key=lambda k: st[k].get("writtenAt", 0))
fan, c = int(ck.split(":")[1]), st[ck]
when = c.get("purchasedAt", {})
R = "round0"

jobs = [
    {"endpoint": "collection_items", "params": {"fan_id": fan}, "pages": 40, "priority": 8, "requester": f"{R}-person"},
    {"endpoint": "wishlist_items", "params": {"fan_id": fan}, "pages": 5, "priority": 8, "requester": f"{R}-person"},
    {"endpoint": "following_fans", "params": {"fan_id": fan}, "priority": 8, "requester": f"{R}-person"},
    {"endpoint": "followers", "params": {"fan_id": fan}, "priority": 8, "requester": f"{R}-person"},
    {"endpoint": "following_bands", "params": {"fan_id": fan}, "pages": 10, "priority": 8, "requester": f"{R}-person"},
]
# Buyer lists with dates: newest purchases first (priority 7 for the last two years), wishlist after; two pages (1,000 buyers).
newest = max(when.values()) if when else 0
for k in sorted(c["owned"], key=lambda k: -when.get(k, 0)) + c.get("wishlisted", []):
    jobs.append({"endpoint": "collectors", "params": {"tralbum_type": k[0], "tralbum_id": int(k[1:])}, "pages": 2, "max_age_s": 0,
                 "priority": 7 if when.get(k, 0) > newest - 2 * 365 * 86_400_000 else 6, "requester": f"{R}-buyers"})
# 100-item pages for a fixed random 1,000 of the crawled fans.
crawled = sorted((f["fanId"] for f in g["fans"] if f["fanId"] != fan), key=lambda i: hashlib.md5(f"round0:{i}".encode()).hexdigest())[:1000]
jobs += [{"endpoint": "collection_items", "params": {"fan_id": i}, "max_age_s": 0, "priority": 5, "requester": f"{R}-pages100"} for i in crawled]
# A random reference sample outside the ego graph: discover's random slice, two pages per top-level genre.
GENRES = ["electronic", "rock", "metal", "alternative", "hip-hop-rap", "experimental", "punk", "folk", "pop", "ambient", "soundtrack", "world", "jazz",
          "acoustic", "funk", "r-b-soul", "devotional", "classical", "reggae", "country", "spoken-word", "blues", "latin"]
jobs += [{"endpoint": "discover", "params": {"tag_norm_names": [t], "slice": "rand"}, "pages": 2, "priority": 4, "requester": f"{R}-reference"} for t in GENRES]

ids = []
for i in range(0, len(jobs), 500):
    req = urllib.request.Request("http://127.0.0.1:8787/api/jobs", data=json.dumps(jobs[i:i + 500]).encode(), headers={"Content-Type": "application/json"})
    ids += json.load(urllib.request.urlopen(req))["ids"]
print(f"enqueued {len(ids)} jobs (more pages follow as answers arrive)")
