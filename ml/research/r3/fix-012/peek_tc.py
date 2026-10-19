"""Interim look at TC levels before EASE lands (not a result)."""
import glob, sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
S = pd.read_parquet("/work/research/r3/fix-012/out/strata.parquet")
R = pd.concat([pd.read_parquet(p) for p in glob.glob("/work/research/r3/fix-012/out/tc_*[0-9].parquet")])
for b, st in (("train", "uniform"), ("val", "uniform")):
    f = set(S[(S.bucket == b) & (S.stratum == st)].fan)
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20", "ceiling", "reached"]] for n, g in R[R.fan.isin(f)].groupby("ranker")}, axis=1)
    print(b, st, len(M), "cases"); print((100 * M.mean()).unstack().round(2).sort_values("recall@100").to_string())
