import sys, pickle, json, sqlite3
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
snap = os.environ["SNAP"]
c = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
ok = {}
for p, b in c.execute("select params, body from responses where endpoint='collection_items' and outcome='ok'"):
    ok[int(json.loads(p)["fan_id"])] = len(json.loads(b).get("items") or [])
bgq = {int(json.loads(p)["fan_id"]) for (p,) in c.execute("select params from jobs where requester='bg-round0' and state='queued'")}
res = pickle.load(open(PKL, "rb"))
miss = set()
for r, s, i, by in res:
    if s == 0 and i in (7, 8, 9):
        P = by[1000][1]
        n = len(P); empty = sum(1 for f in P if f in ok and ok[f] == 0); q = sum(1 for f in P if f not in ok and f in bgq); other = sum(1 for f in P if f not in ok and f not in bgq)
        miss |= {f for f in P if f not in ok}
        print(r, i, "picks", n, "page with items", sum(1 for f in P if ok.get(f, 0) > 0), "empty/private", empty, "in bg queue", q, "neither", other)
print("distinct missing picks", len(miss), "of which in bg queue", len(miss & bgq))
