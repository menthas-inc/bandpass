import sys; sys.path.insert(0, "/work")
import pandas as pd, numpy as np, json, sqlite3
from lib.bpdata import load_export, responses
x = load_export()
c = sqlite3.connect("file:/work/data/crawl.db?mode=ro", uri=True)
when = dict(zip(x.owned.key, x.owned.purchased_at))
rows=[]; n=0; full=0
for p, b, at in responses(c, "collectors"):
    k = f"{p['tralbum_type']}{p['tralbum_id']}"
    th = b.get("thumbs", [])
    n+=1
    for t in th:
        rows.append((k, int(t["fan_id"]), pd.to_datetime(t["mod_date"]).value//10**6, "token" in p))
d = pd.DataFrame(rows, columns=["key","fan","mod","page2"])
print("lists", n, "memberships", len(d), "keys", d.key.nunique())
d["bought"] = d.key.map(when)
print("person in lists", (d.fan==x.fan_id).sum())
per = d.groupby("key").agg(n=("fan","size"), oldest=("mod","min"), bought=("bought","first"))
print("buyers per key", per.n.describe().to_string())
print("share of keys whose oldest kept buyer is after the person's purchase (truncated)", (per.oldest > per.bought).mean())
# membership dates before person's purchase vs after
print("membership before person's purchase share", (d["mod"] < d["bought"]).mean())
# page items: purchased dates
r = list(responses(c, "collection_items"))
print("collection_items answers", len(r), "fans", len({p['fan_id'] for p,_,_ in r}))
it = pd.DataFrame([dict(fan=int(i["fan_id"]), key=f"{i['tralbum_type']}{i['tralbum_id']}", purchased=i.get("purchased"), album_id=i.get("album_id"), label_id=i.get("label_id"), genre_id=i.get("genre_id"), band_id=i.get("band_id")) for p,b,_ in r for i in b["items"]])
for col in ("album_id","label_id","genre_id"):
    print(col, "filled", (it[col].notna() & (it[col]!="None") & (it[col]!=None)).mean())
print(it.groupby("fan").size())
