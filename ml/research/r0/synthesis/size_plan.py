"""Synthesis 0: size the next crawl against what bg-round0 already fetches. Reads the pinned snapshot only.

    ml/bin/py research/r0/synthesis/size_plan.py
"""
import json, os, pickle, sqlite3, sys
from collections import Counter
sys.path.insert(0, "/work")
from lib import bpdata

SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
x = bpdata.load_export()
st = x.storage if hasattr(x, "storage") else None
print("export fields", [k for k in vars(x)][:20])
fetched = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from responses where endpoint='collection_items' and outcome='ok'")}
bg = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from jobs where requester='bg-round0'")}
bg_q = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from jobs where requester='bg-round0' and state!='done'")}
print(f"pages fetched {len(fetched)}; bg-round0 fans {len(bg)} (not done {len(bg_q)})")
# H14 exact picks (replay, seed 0, origins 2025-10, 2026-07, post-ship, 1,000 calls)
res = pickle.load(open("/work/research/r0/replay/out/designval-album-replays.pkl", "rb"))
u = {}
for rule, seed, i, by in res:
    if seed == 0 and i in (7, 8, 9):
        u.setdefault(rule, set()).update(by[1000][1])
allf = set().union(*u.values())
print(f"H14 picks union {len(allf)}; not fetched {len(allf - fetched)}; not fetched and not in bg {len(allf - fetched - bg)}; per rule residual " + ", ".join(f"{r} {len(s - fetched - bg)}" for r, s in u.items()))
# overlap strata among buyers of the person's lists (current, dated lists)
person = int(max((k for k in x.storage if k.startswith("collection:")), key=lambda k: x.storage[k].get("writtenAt", 0)).split(":")[1]) if hasattr(x, "storage") else None
st = x.raw["storage"]
owned_keys = list(x.owned.key)
mine = {int(k[1:]) for k in owned_keys + list(x.wished)}
shared = Counter()
for params, body in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
    p, b = json.loads(params), json.loads(body)
    if p["tralbum_id"] not in mine:
        continue
    for t in (b.get("thumbs") or b.get("results") or []):
        if t.get("fan_id") and t["fan_id"] != x.fan_id:
            shared[int(t["fan_id"])] += 1
band = lambda s: "1" if s == 1 else "2-4" if s <= 4 else "5-9" if s <= 9 else "10+"
tot, inbg, infetch = Counter(), Counter(), Counter()
for f, s in shared.items():
    tot[band(s)] += 1; inbg[band(s)] += f in bg; infetch[band(s)] += f in fetched
for b in ("1", "2-4", "5-9", "10+"):
    print(f"overlap {b}: buyers {tot[b]}, in bg-round0 {inbg[b]}, fetched now {infetch[b]}, outside both {tot[b] - len([f for f, s in shared.items() if band(s) == b and (f in bg or f in fetched)])}")
items = x.items.drop_duplicates("key").set_index("key")
own_bands = {int(items.loc[k, "band_id"]) for k in owned_keys if k in items.index and items.loc[k, "band_id"]}
bandkeys = {int(k.split(":")[1]) for k in st if k.startswith("band:")}
print(f"person owned bands {len(own_bands)}; band: discographies in export {len(bandkeys)}; owned bands without one {len(own_bands - bandkeys)}")
rel = [k for k in st if k.startswith("release:")]
print(f"release: entries in export {len(rel)}; owned keys {len(owned_keys)}")
labs = Counter()
for k in rel:
    v = st[k]
    lid = (v.get("labelId") or v.get("label_id")) if isinstance(v, dict) else None
    if lid: labs[lid] += 1
print(f"releases with a label id {sum(labs.values())}, distinct labels {len(labs)}; sample release fields {list(st[rel[0]].keys())[:25] if rel else None}")
