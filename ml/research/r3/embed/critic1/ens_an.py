"""Critic 1: tables for ens.py. Deltas vs rp3 a0.5 b0.25 and the author's RRF fold-in vs the best rp3 variant/fusion.
    ml/bin/py research/r3/embed/critic1/ens_an.py rh|rhc"""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"; C = "/work/research/r3/embed/critic1/"
mode = sys.argv[1]
ST = pickle.load(open(O + f"split_{mode}.pkl", "rb"))["strata"]
E = pd.read_parquet(C + f"{mode}_ens.parquet")
F = pd.concat([pd.read_parquet(O + f"{mode}_k10_final_ials_d256_a0.01_l0.01_e16_fold_{b}.parquet") for b in ("val", "train")])
B = pd.read_parquet(O + f"{mode}_base.parquet")
R = pd.concat([E, F[F.ranker == "blend_rrf_fold"], B[B.ranker == "rp3_b0.25"]])
CM = {n: ek.case_metrics(g).set_index("fan") for n, g in R.groupby("ranker")}
h7 = set(pd.read_parquet(O + "rh_trunc.parquet").fan.unique())
rnd = np.random.default_rng(0)
def ci(v):
    i = rnd.integers(0, len(v), (2000, len(v))); b = v[i].mean(1)
    return f"{100*v.mean():+.2f} [{100*np.quantile(b,.025):+.2f}, {100*np.quantile(b,.975):+.2f}]"
ref = "rp3_a0.5_b0.25"
d = (CM[ref]["recall@100"] - CM["rp3_b0.25"].loc[CM[ref].index, "recall@100"]).abs().max()
print(mode, "parity of my rp3 a0.5 b0.25 with the author's rp3_b0.25 (max abs diff):", d)
var = [n for n in CM if n.startswith("rp3_a") or n.startswith("rrf_")]
for st, bk, drop in (("uniform", "val", ()), ("uniform", "train", ()), ("uniform", "train", h7), ("R0", "train", ())):
    ff = [f for f in CM[ref].index if CM[ref].loc[f, "tag"] == bk and any(s == st for s, _ in ST.get(f, [])) and f not in drop]
    print(f"\n{st} {bk}{' minus H7' if drop else ''} n={len(ff)}")
    for n in var + ["blend_rrf_fold"]:
        line = f"  {n:34s} R@100 {100*CM[n].loc[ff,'recall@100'].mean():6.2f}"
        if n != ref:
            for m in ("recall@100", "recall@20", "ndcg@20"):
                line += f" | d{m[:-1] if m.endswith('@') else m} vs ref " + ci((CM[n].loc[ff, m] - CM[ref].loc[ff, m]).values)
        print(line)
    # the author's fusion against the best rp3-only alternative chosen on uniform val (here: per stratum, oracle-ish)
    best = max(var, key=lambda n: CM[n].loc[ff, "recall@100"].mean())
    print(f"  blend_rrf_fold - {best} (best rp3-only arm on THIS set, favours the baseline): R@100 " + ci((CM['blend_rrf_fold'].loc[ff, 'recall@100'] - CM[best].loc[ff, 'recall@100']).values))
