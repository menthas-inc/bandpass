"""Probe of the frozen world's censoring: 100-item pages for 200 buyers drawn uniformly from the person's buyer lists among
the buyers the shipped crawl never fetched (requester r0-replay). Run on the host: python3 ml/research/r0/replay/offworld.py"""
import csv, glob, json, os, random, urllib.request
from collections import Counter
ML = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
x = json.load(open(max(glob.glob(os.path.join(ML, "data", "exports", "bandpass-export-*.json")), key=os.path.getmtime)))
st, g = x["storage"], x["graph"]
person = int(max((k for k in st if k.startswith("collection:")), key=lambda k: st[k].get("writtenAt", 0)).split(":")[1])
world = {f["fanId"] for f in g["fans"]} | {person}
shared = Counter(int(f) for k, v in st.items() if k.startswith("collectors:") for f in v.get("fanIds", []))
pool = sorted(f for f in shared if f not in world)
drawn = random.Random(20261017).sample(pool, 200)
with open(os.path.join(OUT, "offworld-design.csv"), "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["fan_id", "shared", "pi"])
    for f in drawn:
        w.writerow([f, shared[f], 200 / len(pool)])
req = urllib.request.Request("http://127.0.0.1:8787/api/jobs", data=json.dumps([{"endpoint": "collection_items", "params": {"fan_id": f}, "pages": 1, "priority": 3, "requester": "r0-replay"} for f in drawn]).encode(), headers={"Content-Type": "application/json"})
print(len(json.load(urllib.request.urlopen(req))["ids"]), "enqueued; pool", len(pool), "shared dist of drawn", sorted(Counter(shared[f] for f in drawn).items()))
