"""Synthesis 1: the consolidated crawl for round two's exploration data (requester synthesis-r1), sized on the round-2 pin.

Writes plan-jobs.json (enqueued from the host) and design-r1.csv (every sampled unit: part, id, stratum size, pi).
    ml/bin/py research/r1/synthesis/make_plan.py
"""
import csv, json, hashlib, os, sqlite3, sys
from collections import Counter
sys.path.insert(0, "/work")
from lib import bpdata

OUT = os.path.dirname(os.path.abspath(__file__))
SNAP = "/work/data/snapshots/crawl-20261017T222218.db"
REQ, PRI = "synthesis-r1", 0
h = lambda salt, x: hashlib.md5(f"synthesis-r1:{salt}:{x}".encode()).hexdigest()
db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
x = bpdata.load_export(); me = x.fan_id
mine = {int(k[1:]) for k in list(x.owned.key) + list(x.wished)}
jobs, design = [], []

# first pages held (any outcome) and every fan with a collection_items job of any state
first = {}
for p, b, o in db.execute("select params, body, outcome from responses where endpoint='collection_items'"):
    q = json.loads(p)
    if "older_than_token" not in q:
        j = json.loads(b) if o == "ok" else {}
        first[int(q["fan_id"])] = (o, j.get("items") or [], bool(j.get("more_available")))
jobbed = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from jobs where endpoint='collection_items'")}

# 1. The rest of the person's follow list (supply critic 2, loop notes: 10 pages held, more_available true, oldest 2019-12-31).
last = None
for p, b in db.execute("select params, body from responses where endpoint='following_bands' and json_extract(params,'$.fan_id')=? and outcome='ok' order by fetched_at", (me,)):
    j = json.loads(b); last = j.get("last_token") if j.get("more_available") else None
if last:
    jobs.append({"endpoint": "following_bands", "params": {"fan_id": me, "older_than_token": last}, "pages": 40, "priority": PRI, "requester": REQ})
    design.append(("person-follows-rest", me, 1, 1.0))

# 2. Second collection pages for a hash half of the world sample (the whole-collection limit, steer 2), pi known.
R0 = sorted(int(f) for (f,) in db.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok'"))
more = [f for f in R0 if first.get(f, ("", [], False))[2]]
take = sorted(more, key=lambda f: h("page2", f))[:500]
jobs += [{"endpoint": "collection_items", "params": {"fan_id": f}, "pages": 2, "priority": PRI, "requester": REQ} for f in take]
design += [("world-page2", f, len(more), len(take) / len(more)) for f in take]

# 3. Whole buyer lists for the person's items whose held list is at the cap (steer 2; 1,000-buyer cap undercounts overlap).
pages = Counter(); capped = {}
for p, b in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
    q = json.loads(p)
    if q["tralbum_id"] in mine:
        k = (q["tralbum_type"], q["tralbum_id"]); pages[k] += 1
        jb = json.loads(b)
        if jb.get("more_thumbs_available") or jb.get("more_available"): capped[k] = capped.get(k, 0) + 1
cap = sorted(k for k in pages if capped.get(k, 0) >= pages[k] and pages[k] >= 2)  # every held page (2+) says more: the deepest one too
jobs += [{"endpoint": "collectors", "params": {"tralbum_type": t, "tralbum_id": i}, "pages": 10, "priority": PRI, "requester": REQ} for t, i in cap]
design += [("list-whole", f"{t}{i}", len(cap), 1.0) for t, i in cap]

# 4. The next population: buyers with current shared >= 5 that no job has ever covered (bg-round0's cut drops them, pi = 0).
shared = Counter(); seen = set()
for p, b in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
    q = json.loads(p)
    if q["tralbum_id"] in mine:
        jb = json.loads(b)
        for t in (jb.get("thumbs") or jb.get("results") or []):
            f = t.get("fan_id")
            if f and f != me and (f, q["tralbum_type"], q["tralbum_id"]) not in seen:
                seen.add((f, q["tralbum_type"], q["tralbum_id"])); shared[int(f)] += 1
pool = sorted(f for f, s in shared.items() if s >= 5 and f not in jobbed and f not in first)
take = sorted(pool, key=lambda f: h("next5", f))[:1200]
jobs += [{"endpoint": "collection_items", "params": {"fan_id": f}, "priority": PRI, "requester": REQ} for f in take]
design += [("next-5plus", f, len(pool), len(take) / max(len(pool), 1)) for f in take]

# 5. Discographies outside the feed: bands on graph pages the person neither owns nor follows, by ego band popularity.
own_b = {int(b) for b in x.items.drop_duplicates("key").set_index("key").reindex(list(x.owned.key)).band_id.dropna()}
for f, (o, items, _) in first.items():
    if f == me:
        own_b |= {int(it["band_id"]) for it in items if it.get("band_id")}
fol = set()
for (b,) in db.execute("select body from responses where endpoint='following_bands' and json_extract(params,'$.fan_id')=? and outcome='ok'", (me,)):
    fol |= {int(it["band_id"]) for it in (json.loads(b).get("followeers") or []) if it.get("band_id")}
held = {int(json.loads(p)["band_id"]) for (p,) in db.execute("select params from jobs where endpoint='band_details'")}
fans_of = Counter()
for f, (o, items, _) in first.items():
    if f != me:
        for b in {int(it["band_id"]) for it in items if it.get("band_id")}: fans_of[b] += 1
cand = [b for b, n in fans_of.items() if n >= 2 and b not in own_b and b not in fol and b not in held]
top = sorted(cand, key=lambda b: (-fans_of[b], h("bt", b)))[:300]
rest = sorted(set(cand) - set(top), key=lambda b: h("bu", b))[:700]
jobs += [{"endpoint": "band_details", "params": {"band_id": b}, "priority": PRI, "requester": REQ} for b in top + rest]
design += [("band-top300", b, len(cand), 1.0) for b in top] + [("band-uniform", b, len(cand) - len(top), len(rest) / max(len(cand) - len(top), 1)) for b in rest]

json.dump(jobs, open(f"{OUT}/plan-jobs.json", "w"))
with open(f"{OUT}/design-r1.csv", "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["part", "id", "stratum_size", "pi"]); w.writerows(design)
calls = Counter()
for j in jobs:
    part = j["endpoint"] + (" x" + str(j.get("pages", 1)) if j.get("pages", 1) > 1 else "")
    calls[part] += 1
print("jobs", len(jobs), dict(calls))
print("follow token", bool(last), "| R0 with more", len(more), "| capped lists", len(cap), "of", len(pages), "| next5 pool", len(pool), "| band cand", len(cand), "own", len(own_b), "fol", len(fol), "top fans", [fans_of[b] for b in top[:3]], top and fans_of[top[-1]])
