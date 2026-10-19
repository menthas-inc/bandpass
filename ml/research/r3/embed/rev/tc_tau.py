"""Critique-1 test 4: RH-vs-TC Kendall tau with the fold-in RH rows (the first report used the transductive ones), and
the fusion minus pop60m under TC, two-way. 0 calls.   ml/bin/py research/r3/embed/rev/tc_tau.py"""
import glob, sys
sys.path.insert(0, "/work/research/r3/embed/rev"); sys.path.insert(0, "/work/research/r3/embed")
from scipy.stats import kendalltau
from common import *
import tc_analyse as T   # its tables and the two-way bootstrap (rerun on import; it rewrites out/tables_tc.md unchanged)
R = stored("rh")
F = "ials_d256_a0.01_l0.01_e16_fold"
M = {"pop60m": "pop60m", "rp3_b0.25": "rp3_b0.25", "rp3_b0.5": "rp3_b0.5", "ials": F, "ials_pop0.1": F + "_pop0.1",
     "blend_rrf": "blend_rrf_fold", "blend_z0.25": "blend_z0.25_fold"}
for st in ("uniform", "R0", "ooe"):
    rh = {}
    for n, rn in M.items():
        c = ek.case_metrics(R[R.ranker == rn]); c = c[c.fan.map(lambda f: any(s == st for s, _ in ST.get(int(f), [])))]
        rh[n] = c["recall@100"].mean()
    ks = sorted(set(rh) & set(T.order_tc[st]))
    print(f"{st}: tau (fold-in RH) {kendalltau([rh[k] for k in ks], [T.order_tc[st][k] for k in ks]).statistic:+.2f}; RH order {sorted(ks, key=lambda k: -rh[k])}")
    b = T.cm["pop60m"]; m = b.fan.map(lambda f: any(s == st for s, _ in ST.get(int(f), []))).values
    x = T.cm["blend_rrf"][m]; bb = b[m]; assert (x.fan.values == bb.fan.values).all()
    for met in ("recall@100", "recall@20"):
        d = (x[met] - bb[met]).values; lo, hi = T.twoway(d, bb.fan.values, bb["T"].values)
        print(f"  TC fusion - pop60m {met}: {100 * d.mean():+.2f} [{100 * lo:+.2f}, {100 * hi:+.2f}]")
