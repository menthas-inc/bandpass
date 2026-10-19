import sys; sys.path.insert(0, "/work")
import pandas as pd, json
from lib.bpdata import load_export
x = load_export(); st = x.raw["storage"]
L = x.listens
print(L.columns.tolist(), len(L)); print(L.head(3).to_dict("records"))
for c in L.columns:
    if L[c].dtype == object: print(c, L[c].astype(str).value_counts().head(12).to_dict())
res = st[f"recommend:result:{x.fan_id}"]; print({k: (v if not isinstance(v, list) else len(v)) for k, v in res.items()})
print(res["releases"][0])
ps = st[f"recommend:pass:{x.fan_id}"]; print({k: (type(v).__name__, len(v) if hasattr(v, "__len__") else v) for k, v in ps.items()})
print([k for k in st if k.startswith("recommend")][:20])
print([k for k in st if k.startswith("metrics")][:5], [k.split(":")[0] for k in st][:0])
import collections; print(collections.Counter(k.split(":")[0] for k in st))
