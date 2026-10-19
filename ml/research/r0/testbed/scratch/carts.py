import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
W = ek.load_world("data/snapshots/crawl-20261017T154616.db")
to = ek.unit_of(W, "label")
d = pd.read_parquet("research/r0/testbed/out/person_label.parquet")
d = d[(d.tag == "pre") & d.target.str.startswith("l")].drop_duplicates(["origin", "target"])
days = set(); per = []
for o, t in zip(d.origin, d.target):
    ts = sorted(at for k, at in W.owned.items() if to(k) == t and at >= o)
    days.add(ts[0] // ek.DAY); per.append(pd.Timestamp(o, unit="ms").date())
print("targets", len(d), "distinct purchase days", len(days), "per origin", pd.Series(per).value_counts().sort_index().to_dict())
