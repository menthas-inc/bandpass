import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("/work/research/r3/embed/out/rh_base.parquet")
for n, g in R.groupby("ranker"):
    for b in ("val", "train"):
        cm = ek.case_metrics(g[g.tag == b])
        print(n, b, len(cm), "R@100 %.4f R@20 %.4f ceil %.3f" % (cm["recall@100"].mean(), cm["recall@20"].mean(), cm["ceiling"].mean()))
