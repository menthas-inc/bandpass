"""The fan holdout (2026-10-18, the person's call): 2,000 fans drawn uniformly from every buyer of the person's items,
not ranked by overlap with the person, each with a 100-item page. Fans already fetched are skipped. The inclusion
probability is logged beside the sample (data/holdout/holdout-2026-10-18.csv), so evaluation can weight by design.

Run on the host (stdlib only): python3 ml/harness/holdout.py
"""
import csv, glob, hashlib, json, os, sqlite3, sys, urllib.request

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ML)
from lib.body import text   # bodies are stored deflated (ml/AFTER-R3.md)
# Round 3 (2026-10-18 afternoon): 5,000, the same hash order over the pool as it is now, its own file.
N = int(sys.argv[1]) if len(sys.argv) > 1 else 2_000
OUT = f"holdout-2026-10-18{'' if N == 2_000 else f'-{N}'}.csv"
x = json.load(open(max(glob.glob(os.path.join(ML, "data", "exports", "bandpass-export-*.json")), key=os.path.getmtime)))
st = x["storage"]
ck = max((k for k in st if k.startswith("collection:")), key=lambda k: st[k].get("writtenAt", 0))
person, c = int(ck.split(":")[1]), st[ck]
mine = {int(k[1:]) for k in c["owned"] + c.get("wishlisted", [])}

db = sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)
pool = set()
for params, body in db.execute("select params, body from responses where endpoint = 'collectors' and outcome = 'ok'"):
    p, b = json.loads(params), json.loads(text(body))
    if p["tralbum_id"] in mine:
        pool.update(t["fan_id"] for t in ((b.get("results") if p.get("token") else b.get("thumbs")) or []) if t.get("fan_id") and t["fan_id"] != person)
fetched = {json.loads(p)["fan_id"] for (p,) in db.execute("select params from responses where endpoint = 'collection_items' and outcome = 'ok'")}
# A fixed hash order over the whole pool: a uniform sample, reproducible, independent of overlap.
order = sorted(pool, key=lambda f: hashlib.md5(f"holdout-2026-10-18:{f}".encode()).hexdigest())
sample = order[:N]
new = [f for f in sample if f not in fetched]
pi = N / len(pool)
os.makedirs(os.path.join(ML, "data", "holdout"), exist_ok=True)
with open(os.path.join(ML, "data", "holdout", OUT), "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["fan_id", "pi", "already_fetched"])
    for f in sample: w.writerow([f, f"{pi:.6f}", int(f in fetched)])
jobs = [{"endpoint": "collection_items", "params": {"fan_id": f}, "priority": 1, "requester": "holdout"} for f in new]
ids = []
for i in range(0, len(jobs), 500):
    req = urllib.request.Request("http://127.0.0.1:8787/api/jobs", data=json.dumps(jobs[i:i + 500]).encode(), headers={"Content-Type": "application/json"})
    ids += json.load(urllib.request.urlopen(req))["ids"]
print(f"pool {len(pool):,} buyers; sample {N} (pi {pi:.4f}); already fetched {N - len(new)}; enqueued {len(ids)} at priority 1")
