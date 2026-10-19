"""Critic 1 reanalysis from the author's rows: reproduce the headline deltas, the clean train subset (minus H7's fans),
the per-stratum best baseline, and the RRF arm against the transductive RRF. 0 calls.
    ml/bin/py research/r3/embed/critic1/re.py rh|rhc"""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
mode = sys.argv[1]
ST = pickle.load(open(O + f"split_{mode}.pkl", "rb"))["strata"]
B = pd.read_parquet(O + f"{mode}_base.parquet")
F = pd.concat([pd.read_parquet(O + f"{mode}_k10_final_ials_d256_a0.01_l0.01_e16{s}_{b}.parquet") for s in ("", "_fold") for b in ("val", "train")])
R = pd.concat([B, F])
CM = {n: ek.case_metrics(g).set_index("fan") for n, g in R.groupby("ranker")}
h7 = set(pd.read_parquet(O + "rh_trunc.parquet").fan.unique())
rnd = np.random.default_rng(0)
def ci(v):
    i = rnd.integers(0, len(v), (2000, len(v))); b = v[i].mean(1)
    return f"{100*v.mean():+.2f} [{100*np.quantile(b,.025):+.2f}, {100*np.quantile(b,.975):+.2f}]"
def fans(st, bk, drop=()):
    f = CM["rp3_b0.25"]; return [x for x in f.index if f.loc[x, "tag"] == bk and any(s == st for s, _ in ST.get(x, [])) and x not in drop]
A = "blend_rrf_fold"
print(mode, "H7 fans", len(h7))
for st in ("uniform", "R0", "ooe"):
    for bk in ("val", "train"):
        for drop, lab in (((), ""), (h7, " minus H7 fans")):
            if lab and not (st == "uniform" and bk == "train"):
                continue
            ff = fans(st, bk, drop)
            if not ff or not set(ff) <= set(CM[A].index):
                continue
            means = {b: CM[b].loc[ff, "recall@100"].mean() for b in ("pop60m", "rp3_b0.0", "rp3_b0.25", "rp3_b0.5")}
            line = [f"{st} {bk}{lab} n={len(ff)}", "levels " + " ".join(f"{k} {100*v:.2f}" for k, v in means.items())]
            for b in ("rp3_b0.25", "rp3_b0.5"):
                for m in ("recall@100", "recall@20", "ndcg@20"):
                    line.append(f"{A}-{b} {m} " + ci((CM[A].loc[ff, m] - CM[b].loc[ff, m]).values))
            line.append(f"{A}-blend_rrf(transductive) R@100 " + ci((CM[A].loc[ff, "recall@100"] - CM["blend_rrf"].loc[ff, "recall@100"]).values))
            print("\n  ".join(line))
