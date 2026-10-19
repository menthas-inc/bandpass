import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("/work/research/r3/fix-012/out/smoke_rh.parquet")
M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20", "ceiling"]] for n, g in R.groupby("ranker")}, axis=1)
print((100 * M.xs("recall@100", axis=1, level=1).mean()).round(2).sort_values().to_string())
print("ceiling", 100 * M[("012f", "ceiling")].mean())
