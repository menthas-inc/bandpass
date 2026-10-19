"""Descriptive look at the listen log (sessions by gap, hours) and the stored result record. No test is run."""
import sys; sys.path.insert(0, "/work")
import pandas as pd, numpy as np
from lib.bpdata import load_export
x = load_export(); L = x.listens.sort_values("at").reset_index(drop=True)
print(L.columns.tolist(), len(L))
L["ts"] = pd.to_datetime(L["at"], unit="ms")
print(L.ts.dt.hour.value_counts().sort_index().to_dict())
gap = L["at"].diff().fillna(1e18) / 3.6e6
for g in (1, 3, 6, 12):
    s = (gap > g).cumsum(); print("gap", g, "h sessions", s.max(), "plays per session", L.groupby(s).size().tolist())
print(L.origin.value_counts(dropna=False).to_dict())
st = x.raw["storage"]
print([k for k in st if k.startswith("recommend:")])
r = st[f"recommend:result:{x.fan_id}"]; print(r.keys(), r["settings"], pd.Timestamp(r["generatedAt"], unit="ms"), len(r["releases"]))
print(r["releases"][0].keys())
print({k: (v if not isinstance(v, (list, dict)) else type(v).__name__) for k, v in st.get(f"recommend:pass:{x.fan_id}", {}).items()})
