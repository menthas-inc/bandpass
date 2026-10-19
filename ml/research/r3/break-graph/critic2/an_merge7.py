import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/break-graph/out/"
F = pd.read_parquet(O + "fans.parquet"); uni = set(F[(F.stratum == "uniform") & (F.bucket == "train")].fan)
MET = ["recall@100", "recall@20", "ndcg@20"]
cm = lambda R: pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[MET] * 100 for n, g in R.groupby("ranker")}, axis=1)
C = pd.read_parquet(O + "critic2_merge7_train.parquet"); C = C[C.fan.isin(uni)]
fw = pd.read_parquet(O + "fwd2_train.parquet"); fw = fw[fw.fan.isin(uni) & fw.ranker.isin(["rp3@s", "RP3*@s", "merge50@s", "pop7@s"])]
ind = C[C.ranker == "rp3@s_indep"]; C = C[C.ranker != "rp3@s_indep"]
# (b) strict walk check: same targets, same ranks?
j = ind.merge(fw[fw.ranker == "rp3@s"], on=["fan", "origin", "target"], suffixes=("_i", "_f"))
print("strict check rows", len(j), "cases", j.fan.nunique(), "hist_lost", ind.groupby("fan").hist_lost.first().tolist())
print(" rank equal", (j.rank_i.fillna(-1) == j.rank_f.fillna(-1)).mean(), "hit100 equal", ((j.rank_i.fillna(1e9) < 100) == (j.rank_f.fillna(1e9) < 100)).mean())
print(j[["fan", "rank_i", "rank_f"]].to_string())
M = cm(pd.concat([C, fw])).dropna()
print("cases", len(M))
lev = {n: M[(n, "recall@100")].mean() for n in M.columns.get_level_values(0).unique()}
for n, v in sorted(lev.items(), key=lambda x: -x[1]): print(f"  {n} {v:.2f}")
def boot(a, b, met="recall@100"):
    d = (M[(a, met)] - M[(b, met)]).groupby(level=0).mean().values; rng = np.random.default_rng(0)
    B = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
    return f"{d.mean():+.2f} [{np.quantile(B,.025):+.2f}, {np.quantile(B,.975):+.2f}]"
best = max([n for n in lev if n.startswith("m")], key=lev.get)
print("best critic merge", best)
for g in ("rp3@s", "RP3*@s"):
    for b in (best, "merge50@s"):
        print(g, "-", b, "R@100", boot(g, b), "R@20", boot(g, b, "recall@20"), "nDCG@20", boot(g, b, "ndcg@20"))
print(best, "- merge50@s", boot(best, "merge50@s"))
