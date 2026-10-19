"""Synthesis 3 crawl plan, built on the round-4 pin crawl-20261019T093224 (0 calls here; it writes the jobs and the design).
    ml/bin/py research/r3/synthesis/make_plan.py  -> research/r3/synthesis/{plan-jobs.json, design-r3.csv}

A. K9 now, not after five days of v1 (r3-density addendum 2, critique 2 N4): first pages of unpaged fans in v1's three
   arms, built exactly as policies/ring1/run.py plan() builds them (same hashes, so the halves match v1's), N_ARM each:
     R1U  ring-1 (named on a list of the person's items), hash half < 0.5, hash order: a uniform sample of that half;
     R1O  ring-1, the other half, most lists of the person's items first (the s >= 2 prefix critique 2 asks to score);
     R2   not ring-1, on >= 3 held lists, most lists first (v0's page reward).
   Holdout-file fans are left out of every arm (critique 2 N7). Every arm page is fetched after the pin, so the common
   base for scoring is the pin itself.
B. The age route's reach kill, in critique 2's form: tralbum_details for a hash sample of N_DATE undated targets that are
   not in G at T and are by a band the fan owned before T (train and val; locked never), so the release-timing share
   (released before cart start minus 0 / 7 days) is estimated on random undated targets, not on the dated 29%.
   Dates stratify targets only; they never enter a ranker."""
import csv, hashlib, json, sqlite3, sys
from collections import Counter
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/policies/ring1")
import pandas as pd
from run import hv, MIN_LISTS, own_keys   # v1's own hash and threshold: the arms are v1's arms

PIN = "/work/data/snapshots/crawl-20261019T093224.db"
O = "/work/research/r3/synthesis/"
N_ARM, N_DATE, REQ, PRIO = 1200, 400, "synthesis-r3", 0
db = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)

# --- A. arms
paged = {int(f) for (f,) in db.execute("select distinct json_extract(params,'$.fan_id') from responses where endpoint='collection_items' and outcome='ok'")}
own = own_keys()
# distinct (list, fan) pairs in SQLite's temp store, not in Python (millions of pairs; 3 GB container)
db.execute("pragma temp_store = file")
db.execute("create temp table own(k text primary key)"); db.executemany("insert into own values (?)", [(k,) for k in own])
sel = """select json_extract(r.params,'$.tralbum_type')||json_extract(r.params,'$.tralbum_id') k, json_extract(t.value,'$.fan_id') f
         from responses r, json_each(r.body,'{}') t where r.endpoint='collectors' and r.outcome='ok'"""
db.execute(f"create temp table p as select distinct k, f from ({sel.format('$.thumbs')} union all {sel.format('$.results')}) where f is not null")
held = Counter({int(f): n for f, n in db.execute("select f, count(*) from p group by f") if int(f) not in paged})   # as ring1 bootstrap(): lists naming an unpaged fan
ring1 = Counter({int(f): n for f, n in db.execute("select f, count(*) from p join own using (k) group by f")})
hold = set(pd.read_csv("/work/data/holdout/holdout-2026-10-18-5000.csv").iloc[:, 0].astype(int))
r1 = [(f, n) for f, n in ring1.items() if f not in paged and f not in hold]
arms = {"R1U": [f for _, f in sorted((hv("ring1", f), f) for f, n in r1 if hv("arm", f) < 0.5)],
        "R1O": [f for *_, f in sorted((-n, hv("ring1", f), f) for f, n in r1 if hv("arm", f) >= 0.5)],
        "R2": [f for *_, f in sorted((-n, hv("page", f), f) for f, n in held.items() if n >= MIN_LISTS and f not in ring1 and f not in hold)]}
frame = {a: len(v) for a, v in arms.items()}
print("paged", len(paged), "ring-1 unpaged", len(r1), "frames", frame, flush=True)
rows, jobs = [], []
for a, fans in arms.items():
    assert len(fans) >= N_ARM, (a, len(fans))
    for rank, f in enumerate(fans[:N_ARM]):
        s = ring1.get(f, 0) if a != "R2" else held[f]
        rows.append({"part": "A", "arm": a, "id": f, "rank": rank, "lists": s, "frame": frame[a], "hash_arm": round(hv("arm", f), 8)})
        jobs.append({"endpoint": "collection_items", "params": {"fan_id": f}, "priority": PRIO, "requester": REQ})
assert not ({r["id"] for r in rows if r["arm"] == "R1U"} & {r["id"] for r in rows if r["arm"] == "R1O"})
print({a: (min(r["lists"] for r in rows if r["arm"] == a), max(r["lists"] for r in rows if r["arm"] == a)) for a in arms})

# --- B. dating sample
X = pd.read_parquet("/work/research/r3/age-route/out/reach_rows.parquet")
X = X[X.bucket.isin(["train", "val"]) & ~X.inG & X.ownband & X.rel_age_at_T.isna()]
tg = sorted(set(X.target), key=lambda k: hashlib.md5(f"synthesis-r3:date:{k}".encode()).hexdigest())
print("undated owned-band not-in-G targets", len(tg), "(rows", len(X), ")", flush=True)
want = set(tg[:3 * N_DATE])  # head of the hash order; band ids come from any page item
band = {}
for typ, tid, b in db.execute("""select json_extract(j.value,'$.tralbum_type'), json_extract(j.value,'$.tralbum_id'), json_extract(j.value,'$.band_id')
                                 from responses r, json_each(r.body,'$.items') j where r.endpoint='collection_items' and r.outcome='ok'"""):
    k = f"{typ}{tid}"
    if k in want and b:
        band.setdefault(k, int(b))
done = {f"{t}{i}" for t, i in db.execute("select json_extract(params,'$.tralbum_type'), json_extract(params,'$.tralbum_id') from responses where endpoint='tralbum_details' and outcome='ok'")}
pick = [k for k in tg[:3 * N_DATE] if k in band and k not in done][:N_DATE]
pi = len(pick) / len(tg)
for rank, k in enumerate(pick):
    rows.append({"part": "B", "arm": "date", "id": k, "rank": rank, "lists": "", "frame": len(tg), "hash_arm": round(pi, 6)})
    jobs.append({"endpoint": "tralbum_details", "params": {"band_id": band[k], "tralbum_type": k[0], "tralbum_id": int(k[1:])}, "priority": PRIO, "requester": REQ})
print("dating sample", len(pick), "of", len(tg), "pi", round(pi, 4), "already dated skipped", sum(k in done for k in tg[:3 * N_DATE]))

json.dump(jobs, open(O + "plan-jobs.json", "w"))
with open(O + "design-r3.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print("jobs", len(jobs))
