import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("/work/research/r1/supply/rows_album.parquet")
out = {}
for n in ("S-mix", "pop|w=60", "S-first", "ctl|own", "S+F-mix"):
    c = ek.case_metrics(R[R.ranker == n]); out[n] = (100 * c.set_index(c.origin.map(lambda o: str(pd.Timestamp(o, unit='ms').date())))["recall@100"]).round(1)
print(pd.DataFrame(out))
