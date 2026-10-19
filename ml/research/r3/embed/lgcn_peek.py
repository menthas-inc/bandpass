import sys, glob, pickle; sys.path.insert(0, "/work")
import pandas as pd, numpy as np
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
ST = pickle.load(open(O + "split_rh.pkl", "rb"))["strata"]
B = pd.read_parquet(O + "rh_base.parquet"); L = pd.read_parquet(O + "rh_k10_lgcn_lr0.05_l20.0001_e35.parquet")
for st in ("uniform", "R0", "ooe"):
    for bk in ("val", "train"):
        f = lambda R: R[(R.tag == bk) & R.fan.map(lambda x: any(s == st for s, _ in ST.get(int(x), [])))]
        a, b = f(L), f(B[B.ranker == "rp3_b0.25"])
        d = ek.paired(a, b, "recall@100", boot=1000); s = ek.summary(a, boot=10)
        print(st, bk, "lgcn R@100 %.2f" % (100 * s["recall@100"][0]), "delta %+.2f [%+.2f, %+.2f]" % tuple(100 * np.array(d)))
