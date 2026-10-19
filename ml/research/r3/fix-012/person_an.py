"""A6 table: the person's carts (exposure-confounded diagnostic). Per-cart R@100 / R@20, paired against RP3 b 0.2 by a
cart bootstrap (2,000, seed 0), and Kendall tau with the fan RH order (train uniform) over the same rankers.
    ml/bin/py research/r3/fix-012/person_an.py   -> out/tables_person.md"""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
L = []; say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
P = pd.read_parquet(D + "person.parquet")
for tag in ("pre", "post"):
    X = P[P.tag == tag]
    if X.empty:
        continue
    for met in ("recall@100", "recall@20"):
        M = 100 * pd.concat({n: ek.case_metrics(g).set_index("origin")[met] for n, g in X.groupby("ranker")}, axis=1)
        say(f"- person {tag} ({len(M)} carts, {X[X.ranker == 'rp3b0.2'].shape[0]} targets) {met}:", M.mean().round(2).to_dict())
        if len(M) > 1:
            rng = np.random.default_rng(0)
            for a in ("012s", "blend", "ease1000", "pop60m"):
                if a not in M:
                    continue
                d = (M[a] - M["rp3b0.2"]).dropna().values
                B = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
                say(f"  - {a} - rp3b0.2: {d.mean():+.2f} [{np.quantile(B, .025):+.2f}, {np.quantile(B, .975):+.2f}]")
S = pd.read_parquet(D + "strata.parquet"); f = set(S[(S.bucket == "train") & (S.stratum == "uniform")].fan)
R = pd.concat([pd.read_parquet(D + p) for p in ("rh.parquet", "rh_ease.parquet", "rh_blend.parquet")]); R = R[R.fan.isin(f)]
fan = {n: 100 * ek.case_metrics(g)["recall@100"].mean() for n, g in R.groupby("ranker")}
fan["012s"] = fan["012f"]  # the person's served 012 stands for 012f in the fan order
pre = P[P.tag == "pre"]
per = {n: 100 * ek.case_metrics(g)["recall@100"].mean() for n, g in pre.groupby("ranker")}
ks = [n for n in per if n in fan]
say(f"- Kendall tau, fan RH (train uniform) vs the person's pre-ship carts, R@100 over {ks}: %+.2f" % kendalltau([fan[n] for n in ks], [per[n] for n in ks])[0])
open(D + "tables_person.md", "w").write("\n".join(L) + "\n")
