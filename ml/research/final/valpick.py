"""Before the locked bucket: the best baseline per protocol and stratum on val, from fix-012's stored rows. 0 calls.
    ml/bin/py research/final/valpick.py -> research/final/out/valpick.csv"""
import glob, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"; O = "/work/research/final/out/"; os.makedirs(O, exist_ok=True)
S = pd.read_parquet(D + "strata.parquet")
BASE = ["pop60m", "rp3b0.0", "rp3b0.25", "012f", "ease300", "ease1000", "ease3000"]


def load(mode):
    if mode == "tc":
        ps = [p for p in glob.glob(D + "tc_*.parquet") if "blend" not in p]
    else:
        ps = [D + f"{mode}{x}.parquet" for x in ("", "_ease", "_ease300", "_ease3000")]
    R = pd.concat([pd.read_parquet(p) for p in ps if os.path.exists(p)])
    return R.assign(ranker=R.ranker.replace({"ease": "ease1000"}))


out = []
for mode in ("rh", "rhc", "tc"):
    R = load(mode); R = R[R.ranker.isin(BASE)]
    for st in ("uniform", "R0", "ooe"):
        s = S[(S.bucket == "val") & (S.stratum == st)]; w = dict(zip(s.fan, 1 / s.pi))
        Rs = R[R.fan.isin(w)]
        common = set.intersection(*[set(zip(g.fan, g.origin)) for _, g in Rs.groupby("ranker")])
        Rs = Rs[[k in common for k in zip(Rs.fan, Rs.origin)]]
        lv = {}
        for n, g in Rs.groupby("ranker"):
            m = ek.case_metrics(g); wt = m.fan.map(w).values
            lv[n] = 100 * (m["recall@100"].values * wt).sum() / wt.sum()
        best = max(lv, key=lv.get)
        out.append((mode, st, len(common), best, round(lv[best], 3), " ".join(f"{k}={v:.2f}" for k, v in sorted(lv.items(), key=lambda x: -x[1]))))
        print(out[-1], flush=True)
pd.DataFrame(out, columns=["protocol", "stratum", "cases", "best", "level", "all"]).to_csv(O + "valpick.csv", index=False)
