import sys; sys.path.insert(0,"/work")
import pandas as pd
from lib.bpdata import load_export
L=load_export().listens
L["day"]=pd.to_datetime(L["at"],unit="ms").dt.date
print(L.groupby("day").size())
print("origin cols", [c for c in L.columns])
print(L.origin.value_counts(dropna=False) if "origin" in L else "no origin")
print(L["at"].min(), L["at"].max())
