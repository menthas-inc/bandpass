"""H3b probe (prereg): second pages for up to 300 random val uniform cases with more available and no second page yet.
Token = the last item's own token (Bandcamp's last_token points at the twentieth). Writes out/probe-jobs.json."""
import sys, json, sqlite3; sys.path.insert(0, "/work/research/r3/density")
import pandas as pd, dg
W = dg.world(); R = pd.concat([pd.read_parquet(f) for f in sorted(__import__("glob").glob(dg.OUT + "resp-*.parquet"))])
cases = [c for c in W["cases"] if c.deep is None]
newest = R[(R.endpoint == "collection_items") & ~R.deep].sort_values("rid").drop_duplicates("fan", keep="last").set_index("fan")
pick = sorted((dg.md5(f"r3-density-probe:{c.fan}"), c.fan) for c in cases if newest.loc[c.fan, "more"])
db = sqlite3.connect(f"file:{dg.os.environ.get('BP_PIN', '/work/data/snapshots/crawl-20261018T183556.db')}?mode=ro", uri=True)
jobs = []
for _, f in pick:
    rid = int(newest.loc[f, "rid"])
    tok = db.execute("select json_extract(body, '$.items[#-1].token') from responses where id = ?", (rid,)).fetchone()[0]
    if tok:
        jobs.append({"endpoint": "collection_items", "params": {"fan_id": int(f), "older_than_token": tok}, "priority": 2, "requester": "r3-density"})
    if len(jobs) >= 300:
        break
print("val cases without a second page", len(cases), "with more", len(pick), "jobs", len(jobs))
json.dump(jobs, open(dg.OUT + "probe-jobs.json", "w"))
