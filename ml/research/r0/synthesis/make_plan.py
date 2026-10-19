"""Synthesis 0: the consolidated crawl for round one's data (requester synthesis-r0), from the pinned snapshot.

Writes plan-jobs.json (the jobs, enqueued from the host) and design-r0.csv (every sampled unit with its stratum,
stratum size and inclusion probability, so later rounds can weight by design).

    ml/bin/py research/r0/synthesis/make_plan.py
"""
import csv, json, os, pickle, random, sqlite3, sys
from collections import Counter, defaultdict
sys.path.insert(0, "/work")
from lib import bpdata

OUT = os.path.dirname(os.path.abspath(__file__))
SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
REQ, PRI = "synthesis-r0", 0
rng = random.Random(20261017)
db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
x = bpdata.load_export(); st = x.raw["storage"]
owned_keys = list(x.owned.key)
mine = {int(k[1:]) for k in owned_keys + list(x.wished)}
fetched = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from responses where endpoint='collection_items' and outcome='ok'")}
bg = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from jobs where requester='bg-round0'")}
jobs, design = [], []
page = lambda f: {"endpoint": "collection_items", "params": {"fan_id": f}, "priority": PRI, "requester": REQ}

# 1. H14 (replay amendment 4): exact picks of shipped, pages-first, lists150 (seed 0, 1,000 calls, origins 2025-10, 2026-07, post-ship)
#    that neither the snapshot nor bg-round0 covers.
res = pickle.load(open("/work/research/r0/replay/out/designval-album-replays.pkl", "rb"))
picks = set()
for rule, seed, i, by in res:
    if seed == 0 and i in (7, 8, 9):
        picks |= set(by[1000][1])
h14 = sorted(picks - fetched - bg)
jobs += [page(f) for f in h14]
design += [("h14-exact-picks", f, "", len(h14), 1.0) for f in h14]

# 2. Off-world design sample: buyers on the person's dated lists outside the snapshot and bg-round0, stratified by current overlap.
shared = Counter()
for params, body in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
    p, b = json.loads(params), json.loads(body)
    if p["tralbum_id"] in mine:
        for t in (b.get("thumbs") or b.get("results") or []):
            if t.get("fan_id") and t["fan_id"] != x.fan_id:
                shared[int(t["fan_id"])] += 1
strata = defaultdict(list)
for f, s in shared.items():
    if f not in fetched and f not in bg:
        strata["1" if s == 1 else "2-4" if s <= 4 else "5+"].append(f)
for h, n in (("1", 200), ("2-4", 400), ("5+", 200)):
    pool = sorted(strata[h]); take = sorted(rng.sample(pool, min(n, len(pool))))
    jobs += [page(f) for f in take if f not in set(h14)]
    design += [(f"offworld-overlap-{h}", f, "", len(pool), len(take) / len(pool)) for f in take]

# 3. Supply: every owned band's discography (band_details, full, with release dates) and the labels on the person's own pages.
items = x.items.drop_duplicates("key").set_index("key")
own_bands = {int(items.loc[k, "band_id"]) for k in owned_keys if k in items.index and items.loc[k, "band_id"]}
labels = set()
for params, body in db.execute("select params, body from responses where endpoint='collection_items' and outcome='ok'"):
    if int(json.loads(params)["fan_id"]) != x.fan_id:
        continue
    for it in (json.loads(body).get("items") or []):
        if it.get("label_id"):
            labels.add(int(it["label_id"]))
done_bands = {int(json.loads(p)["band_id"]) for (p,) in db.execute("select params from responses where endpoint='band_details' and outcome='ok'")}
bands = sorted((own_bands | labels) - done_bands)
jobs += [{"endpoint": "band_details", "params": {"band_id": b}, "priority": PRI, "requester": REQ} for b in bands]
design += [("band-owned" if b in own_bands else "label-owned", b, "", len(bands), 1.0) for b in bands]

# 4. Content: tralbum_details (tags, label_id, release_date, about) for a uniform sample of the album 2-core on 100-item pages.
deg, meta = Counter(), {}
for params, body in db.execute("select params, body from responses where endpoint='collection_items' and outcome='ok'"):
    fid = int(json.loads(params)["fan_id"])
    seen = set()
    for it in (json.loads(body).get("items") or []):
        aid = it.get("album_id") or (it.get("tralbum_id") if it.get("tralbum_type") == "a" else None)
        if aid and it.get("band_id") and aid not in seen:
            seen.add(aid); deg[aid] += 1; meta[aid] = int(it["band_id"])
core = sorted(a for a, d in deg.items() if d >= 2 and a not in mine)
take = sorted(rng.sample(core, min(500, len(core))))
jobs += [{"endpoint": "tralbum_details", "params": {"band_id": meta[a], "tralbum_type": "a", "tralbum_id": a}, "priority": PRI, "requester": REQ} for a in take]
design += [("album-2core-sample", a, meta[a], len(core), len(take) / len(core)) for a in take]

# 5. Supply: discover's new slice, one page per genre of round 0's reference.
tags = [json.loads(p)["tag_norm_names"][0] for (p,) in db.execute("select distinct params from jobs where endpoint='discover'")]
jobs += [{"endpoint": "discover", "params": {"tag_norm_names": [t], "slice": "new"}, "priority": PRI, "requester": REQ} for t in sorted(set(tags))]

# 6. Content and labels for the person's own history and holdout: tralbum_details for every owned release (album, or the
#    track's album when known, else the track) that the export holds no release entry for. Capped so the plan stays <= 4,000.
have_rel = {k.split(":", 1)[1] for k in st if k.startswith("release:")}
own_rel = {}
when = dict(zip(x.owned.key, x.owned.purchased_at.fillna(0)))
for k in sorted(owned_keys, key=lambda k: -when.get(k, 0)):  # newest purchases first: the holdout origins are 2024 onward
    if k not in items.index or not items.loc[k, "band_id"]:
        continue
    r = items.loc[k]; aid = r.album_id if r.type == "t" and r.album_id == r.album_id and r.album_id else None
    key = f"a{int(aid)}" if aid else k
    if key not in have_rel and k not in have_rel and key not in own_rel:
        own_rel[key] = int(r.band_id)
own = list(own_rel)[: max(0, 4000 - len(jobs) - 1)]
jobs += [{"endpoint": "tralbum_details", "params": {"band_id": own_rel[k], "tralbum_type": k[0], "tralbum_id": int(k[1:])}, "priority": PRI, "requester": REQ} for k in own]
design += [("person-owned-release-newest-first", k, own_rel[k], len(own_rel), 1.0) for k in own]
print(f"owned releases without a release entry {len(own_rel)}, taking {len(own)}")

jobs = list({(j["endpoint"], json.dumps(j["params"], sort_keys=True)): j for j in jobs}.values())  # a sampled 2-core album can be an owned track's album
json.dump(jobs, open(f"{OUT}/plan-jobs.json", "w"))
with open(f"{OUT}/design-r0.csv", "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["stratum", "id", "band_id", "stratum_size", "pi"]); w.writerows(design)
c = Counter(j["endpoint"] for j in jobs)
print(f"h14 {len(h14)}; offworld strata sizes " + ", ".join(f"{h} {len(v)}" for h, v in strata.items()) + f"; bands {len(own_bands)} owned + {len(labels - own_bands)} labels -> {len(bands)}; album 2-core {len(core)}; discover {len(set(tags))}")
print(f"jobs {len(jobs)} by endpoint {dict(c)}")
