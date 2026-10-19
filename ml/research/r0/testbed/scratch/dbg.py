import sys; sys.path.insert(0,"/work")
from lib import evalkit as ek
import pandas as pd
print([str(pd.Timestamp(o,unit="ms").date()) for o in ek.person_origins()])
from lib.bpdata import load_export
x=load_export(); o=x.owned; o["t"]=pd.to_datetime(o.purchased_at,unit="ms")
print(o[(o.t>="2025-09-01")&(o.t<"2026-08-01")].groupby(o.t.dt.to_period("M")).size())
print(o[o.t>="2025-01-01"].groupby(o.t.dt.date).size().to_string())
print("distinct days all time", o.t.dt.date.nunique(), "purchases", len(o))
