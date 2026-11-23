"""Live check of the crawl change of 2026-11-20 (lead): what each refresh and ring-2 page brought, against the prediction.
Reads the newest snapshot and the planner's log.csv; 0 calls. Run: ml/bin/py research/lead/slope/live_check.py"""
import csv, glob, json, os, sys
from email.utils import parsedate_to_datetime
sys.path.insert(0, "/work")
import pandas as pd
from lib.body import connect
snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
db = connect(snap)
ids = lambda b: {f"{i.get('tralbum_type')}{i.get('tralbum_id')}" for i in b.get("items") or []}
def when(i):
    try: return parsedate_to_datetime(i["purchased"]).timestamp() * 1000
    except (KeyError, TypeError, ValueError): return None
START = int(pd.Timestamp("2026-11-20T15:00Z").timestamp() * 1000)
end = db.execute("select max(fetched_at) from responses").fetchone()[0]
out, seen = [], set()
for n, r in enumerate(csv.DictReader(open("/work/data/policies/ring1/log.csv"))):
    at, kind = int(r["at"]), r["kind"]
    if kind not in ("refresh", "page") or at < START - 86_400_000: continue
    fan = int(r["key"])
    rows = db.execute("select fetched_at, outcome, unz(body) from responses where key = ? order by fetched_at", (f'collection_items {{"fan_id":{fan}}}',)).fetchall()
    new = [x for x in rows if x[0] >= at and x[1] == "ok"]
    old = [x for x in rows if x[0] < at and x[1] == "ok"]
    if not new:
        out.append((at, kind, r["parent"], float(r["reward"]), None, None, None, len(old), None, None, None, 0)); continue
    b = json.loads(new[0][2]); I = ids(b)
    o = json.loads(old[-1][2]) if old else {}
    O = ids(o)
    age = (new[0][0] - old[-1][0]) / 86_400_000 if old else None
    dated = [w for i in b.get("items") or [] if (w := when(i))]
    # items bought after the old page was read: what the prediction is about
    after = sum(w > old[-1][0] for w in dated) if old else None
    back = sum(i not in O for i in I)
    out.append((at, kind, r["parent"], float(r["reward"]), back, after, len(I), len(old), age, bool(b.get("more_available")), len(O), len(new)))
d = pd.DataFrame(out, columns="at kind arm pred new after n olds age more n_old reads".split())
d.to_parquet("/work/research/lead/slope/out/live.parquet")
print(os.path.basename(snap), "to", pd.Timestamp(end, unit="ms"))
for k, g in d.groupby("kind"):
    a = g[g.new.notna()]
    print(f"\n{k}: picked {len(g):,}, answered {len(a):,}, read more than once since {int((a.reads > 1).sum())}")
    print("  with no earlier page:", int((a.olds == 0).sum()), " new items mean", round(a.new.mean(), 2), "median", a.new.median(), "zero", round((a.new == 0).mean(), 3))
d["day"] = pd.to_datetime(d["at"], unit="ms").dt.strftime("%m-%d")
r = d[(d.kind == "refresh") & d.new.notna()]
print("\nrefresh by day\n", r.groupby("day").agg(n=("new", "size"), pred=("pred", "mean"), new=("new", "mean"), after=("after", "mean"), zero=("new", lambda s: (s == 0).mean()), age=("age", "median"), age_min=("age", "min")).round(2))
print("\nrefresh by predicted\n", r.groupby(pd.cut(r.pred, [0, 4, 6, 10, 20, 40, 99, 100])).agg(n=("new", "size"), pred=("pred", "mean"), new=("new", "mean"), after=("after", "mean"), zero=("new", lambda s: (s == 0).mean())).round(2))
print("\nall 100 items new (a gap may be left):", int(((r.new == r.n) & (r.n >= 100)).sum()), "of", len(r), "; total new", int(r.new.sum()), "bought since", int(r.after.sum()))
p = d[(d.kind == "page") & d.new.notna()]
print("\npages by day and arm\n", p.groupby(["day", "arm"]).agg(n=("new", "size"), items=("n", "mean"), empty=("n", lambda s: (s == 0).mean()), olds=("olds", "mean")).round(2))
