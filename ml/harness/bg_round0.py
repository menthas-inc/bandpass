"""Background crawl from round 0's evidence (2026-10-17), at priority -1 so every agent probe goes first.

1. 100-item pages for every fan in the export's graph (the 1,000 already fetched are reused from cache, no call).
2. 100-item pages for new fans from the person's dated buyer lists who bought 5 or more of the person's items
   (round 0: page value stops rising past about 5 shared; above that, newest buyers first), up to MAX_NEW.

Run on the host (stdlib only): python3 ml/harness/bg_round0.py
"""
import glob, json, os, sqlite3, urllib.request
from collections import Counter

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_NEW = 6_000
x = json.load(open(max(glob.glob(os.path.join(ML, "data", "exports", "bandpass-export-*.json")), key=os.path.getmtime)))
st, g = x["storage"], x["graph"]
ck = max((k for k in st if k.startswith("collection:")), key=lambda k: st[k].get("writtenAt", 0))
person, c = int(ck.split(":")[1]), st[ck]
mine = {int(k[1:]) for k in c["owned"] + c.get("wishlisted", [])}
in_graph = {f["fanId"] for f in g["fans"]}

db = sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)
shared, newest = Counter(), {}
for params, body in db.execute("select params, body from responses where endpoint = 'collectors' and outcome = 'ok'"):
    p, b = json.loads(params), json.loads(body)
    if p["tralbum_id"] not in mine:
        continue
    for t in (b.get("results") if p.get("token") else b.get("thumbs")) or []:
        fid = t.get("fan_id")
        if not fid or fid == person:
            continue
        shared[fid] += 1
        newest[fid] = max(newest.get(fid, ""), t.get("mod_date") or "")
fetched = {json.loads(p)["fan_id"] for (p,) in db.execute("select params from responses where endpoint = 'collection_items' and outcome = 'ok'")}

def page(fid):
    return {"endpoint": "collection_items", "params": {"fan_id": fid}, "priority": -1, "requester": "bg-round0"}

first = [page(f) for f in sorted(in_graph, key=lambda f: -shared.get(f, 0)) if f != person]
new = sorted((f for f, n in shared.items() if n >= 5 and f not in in_graph and f not in fetched), key=lambda f: newest[f], reverse=True)
print(f"graph fans {len(first)}; new candidates with 5+ shared: {len(new)} (taking {min(len(new), MAX_NEW)})")
jobs = first + [page(f) for f in new[:MAX_NEW]]
ids = []
for i in range(0, len(jobs), 500):
    req = urllib.request.Request("http://127.0.0.1:8787/api/jobs", data=json.dumps(jobs[i:i + 500]).encode(), headers={"Content-Type": "application/json"})
    ids += json.load(urllib.request.urlopen(req))["ids"]
print(f"enqueued {len(ids)} jobs at priority -1 (cached pages complete at once)")
