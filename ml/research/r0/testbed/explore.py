import sys; sys.path.insert(0, "/work")
import pandas as pd, numpy as np, json
from lib.bpdata import load_export
x = load_export()
o = x.owned.copy()
o["t"] = pd.to_datetime(o.purchased_at, unit="ms")
print("owned", len(o), "dated", o.purchased_at.notna().sum(), "tracks", (o.key.str[0]=="t").sum())
print(o.groupby(o.t.dt.year).size().to_string())
print("since 2026-09-11", (o.t >= "2026-09-11").sum(), "last", o.t.max())
print("by quarter last 3y"); print(o[o.t>="2023-07-01"].groupby(o.t.dt.to_period("Q")).size().to_string())
e = x.edges
print("edges", len(e), "fans", e.fan_id.nunique(), "months", e.month.describe())
print(e.month.value_counts().sort_index().tail(30).to_string())
print("buyers", len(x.buyers), x.buyers.key.nunique(), x.buyers.fan_id.nunique())
print("fans source", x.fans.source.value_counts().to_string())
print("follows", len(x.follows), "following", len(x.following))
st = x.raw["storage"]
print("storage prefixes", pd.Series([k.split(":")[0] for k in st]).value_counts().to_string())
