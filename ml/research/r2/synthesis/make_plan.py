"""Synthesis 2: the consolidated crawl for round three (requester synthesis-r2), sized on the round-3 pin.

Writes plan-jobs.json (enqueued from the host) and design-r2.csv (every sampled unit: part, id, stratum, stratum size, pi).
    ml/bin/py research/r2/synthesis/make_plan.py
Parts:
  A. design-v3 (r2-crawl-clean) run once as a frozen design, TARGET 800 a band instead of 1,000 to fit 4,000 calls:
     HEAD (s >= 10) census, S59 / S24 / S1 Bernoulli at logged pi. Frame from this pin (bg-round0 has drained).
  B. K9 dating (r2-beyond-feed addendum 6, critic 2's cheaper form): tralbum_details for every undated uniform-val target
     album that rp3 and pop60 disagree on, plus a hash sample of 400 of the other undated ones. Dates stratify targets only;
     no ranker may read them (critic 2 issue 3, the K10 leak).
  C. Wishlists of the uniform holdout's val-bucket fans that have a first page (BRIEF, random-holdout steer item 4:
     discovery time = earliest of wishlist-added and purchase).
"""
import csv, json, hashlib, os, sqlite3, sys
from collections import Counter
import numpy as np, pandas as pd
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/policies/design-v3")
from lib import evalkit as ek
import run as dv3

OUT = os.path.dirname(os.path.abspath(__file__))
SNAP = "/work/data/snapshots/crawl-20261018T041843.db"
REQ, PRI = "synthesis-r2", 0
h = lambda salt, x: int(hashlib.md5(f"synthesis-r2:{salt}:{x}".encode()).hexdigest(), 16) / 2 ** 128
db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
jobs, design = [], []

# A. design-v3, frozen here
dv3.TARGET = 800
shared, paged, jobbed = dv3.frontier(SNAP)
fr = dv3.freeze(shared, set(paged) | jobbed); fr["s"] = {str(f): shared[f] for f in fr["frame"]}
picks = dv3.plan_order(shared, fr, set(), 10 ** 9)
for f, st, s, pi, rk, hh in picks:
    jobs.append({"endpoint": "collection_items", "params": {"fan_id": int(f)}, "priority": PRI, "requester": REQ})
    design.append(("A-design-v3", f, st, fr["size"][st], pi, s, rk))
print("A", fr["size"], {k: round(v, 5) for k, v in fr["p"].items()}, Counter(p[1] for p in picks))

# B. K9 dating sample
R = pd.read_parquet("/work/research/r2/beyond-feed/rows_C2.parquet")
U = R[(R.tag == "uniform") & R.age_d.isna()]
hit = U.assign(hit=U["rank"].fillna(np.inf) < 100).pivot_table(index=["origin", "fan", "target"], columns="ranker", values="hit", aggfunc="first")
disc = sorted(set(t for (_, _, t), r in hit.iterrows() if bool(r["rp3"]) != bool(r["pop|w=60"])))
rest = sorted(set(U.target) - set(disc), key=lambda t: h("k9", t))
N_REST = 400
band = {}
for (b,) in db.execute("select body from responses where endpoint='collection_items' and outcome='ok'"):
    for it in (json.loads(b).get("items") or []):
        aid = it.get("album_id") or (it.get("tralbum_id") if it.get("tralbum_type") == "a" else None)
        if aid and it.get("band_id"):
            band.setdefault(int(aid), int(it["band_id"]))
dated = {int(json.loads(p)["tralbum_id"]) for (p,) in db.execute("select params from responses where endpoint='tralbum_details' and outcome='ok'")}
nb = Counter()
for part, ts, pi in (("B-k9-discordant", disc, 1.0), ("B-k9-random", rest[:N_REST], N_REST / len(rest))):
    for t in ts:
        a = int(t[1:])
        if a in dated: nb["cached"] += 1; continue
        if a not in band: nb["no band"] += 1; continue
        jobs.append({"endpoint": "tralbum_details", "params": {"band_id": band[a], "tralbum_type": "a", "tralbum_id": a}, "priority": PRI, "requester": REQ})
        design.append((part, t, "undated-uniform-val", len(disc) if pi == 1 else len(rest), pi, "", ""))
        nb[part] += 1
print("B", len(disc), "discordant,", len(rest), "other undated;", dict(nb))

# C. wishlists, uniform holdout val fans with a first page
H = pd.read_csv("/work/data/holdout/holdout-2026-10-18.csv")
have = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from responses where endpoint='wishlist_items'")}
val = [int(f) for f in H.fan_id if ek.bucket(int(f)) == "val" and int(f) in paged]
nc = 0
for f in val:
    if f in have: continue
    jobs.append({"endpoint": "wishlist_items", "params": {"fan_id": f}, "priority": PRI, "requester": REQ})
    design.append(("C-wishlist-uniform-val", f, "uniform-val", len(val), 1.0, "", "")); nc += 1
print("C", len(val), "uniform val fans with a page,", nc, "to fetch")

json.dump(jobs, open(f"{OUT}/plan-jobs.json", "w"))
with open(f"{OUT}/design-r2.csv", "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["part", "id", "stratum", "stratum_size", "pi", "shared_at_freeze", "rank"]); w.writerows(design)
print("jobs", len(jobs), Counter(j["endpoint"] for j in jobs))
