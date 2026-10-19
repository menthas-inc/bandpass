import sys; sys.path.insert(0,"/work")
import pandas as pd
from lib import evalkit as ek
d = pd.read_parquet(sys.argv[1])
res = []
for n, g in d.groupby("ranker"):
    m = ek.case_metrics(g)[list(ek.METRICS)].mean()
    res.append((n, *m.values))
print(pd.DataFrame(res, columns=["ranker", *ek.METRICS]).sort_values("recall@20", ascending=False).round(4).to_string())
