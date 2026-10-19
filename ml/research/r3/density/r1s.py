import sys, glob; sys.path.insert(0, "/work")
import pandas as pd
from lib.bpdata import load_export
O = "/work/research/r3/density/out/"
x = load_export(); own = set(x.owned.key) | set(x.wished)
L = pd.concat([pd.read_parquet(f, columns=["key", "fan"]) for f in sorted(glob.glob(O + "lmem-*.parquet"))])
R = pd.concat([pd.read_parquet(f, columns=["endpoint", "fan"]) for f in sorted(glob.glob(O + "resp-*.parquet"))])
paged = set(R.fan[R.endpoint == "collection_items"])
m = L[L.key.isin(own)].drop_duplicates()
s = m.groupby("fan").size()
u = s[~s.index.isin(paged)]
print("ring-1 fans", len(s), "unpaged", len(u)); print(u.value_counts().sort_index().head(10).to_string())
