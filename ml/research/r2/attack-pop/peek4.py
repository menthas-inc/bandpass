import sys; sys.path.insert(0, "/work")
import json, collections, pandas as pd
from lib.bpdata import load_export
x = load_export(); st = x.raw["storage"]
w = st["walk:9000001"]; print({k: (v if not isinstance(v, list) else len(v)) for k, v in w.items()})
S = pd.DataFrame(w["stories"]); print(S.columns.tolist()); print(S.storyType.value_counts().to_dict())
S["d"] = pd.to_datetime(S.storyDate, unit="s").dt.date
print(S.groupby("storyType").d.agg(["min", "max"]))
print("distinct keys", S.key.nunique(), "fans", S.fanId.nunique())
print(S[S.storyType != "fp"].head(3).to_dict("records"))
fol = set(x.following); print("person follows (export)", len(fol), "story fans in follows", len(set(S.fanId.dropna().astype(int)) & fol))
o = x.owned.dropna(); o["d"] = pd.to_datetime(o.purchased_at, unit="ms")
post = o[o.d >= "2026-09-11"]; print("post-ship purchases", len(post), post.d.dt.date.value_counts().sort_index().to_dict())
print("post purchases in stories:", len(set(post.key) & set(S.key)))
c = st["collection:9000001"]; print([k for k in c]); print({k: (len(v) if hasattr(v, "__len__") else v) for k, v in c.items()})
