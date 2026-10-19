import sys; sys.path.insert(0, "/work")
import pandas as pd, json
from lib.bpdata import load_export
x = load_export(); st = x.raw["storage"]
L = x.listens
print(L.origin.astype(str).value_counts().to_dict()); print(L.followed.astype(str).value_counts().to_dict()); print(L.outcome.value_counts().to_dict())
L["day"] = pd.to_datetime(L["at"], unit="ms").dt.date
print(L.groupby("day").size().to_dict())
print(L.groupby(["day", L.origin.astype(str)]).size().unstack(fill_value=0))
m = st["metrics:9000001"]; print(type(m), (list(m)[:10] if isinstance(m, dict) else m[:3]))
print(json.dumps(m)[:1500])
