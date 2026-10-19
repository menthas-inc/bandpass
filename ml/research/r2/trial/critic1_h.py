"""Critic 1: what share of plays the listen log attributes to a recs origin, since origin logging began. Descriptive."""
import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib.bpdata import load_export
x = load_export(); L = x.listens.sort_values("at").reset_index(drop=True)
L["ts"] = pd.to_datetime(L["at"], unit="ms")
print("plays", len(L), "span", L.ts.min(), L.ts.max())
print("origin counts", L.origin.value_counts(dropna=False).to_dict())
o = L[L.origin.notna()]
if len(o):
    t0 = o["at"].min(); after = L[L["at"] >= t0]
    print("first origin", pd.Timestamp(t0, unit="ms"), "plays since", len(after), ">=30s since", int((after.seconds >= 30).sum()),
          "origin-tagged since", len(o), ">=30s origin-tagged", int((o.seconds >= 30).sum()))
    print(o[["ts", "origin", "seconds"]].to_string())
print("plays per day", L.groupby(L.ts.dt.date).size().to_dict())
print(">=30s plays per day", L[L.seconds >= 30].groupby(L.ts.dt.date).size().to_dict())
