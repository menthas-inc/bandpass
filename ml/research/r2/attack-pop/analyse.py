"""A (exposure strata) and C (AUC) from rows_<variant>.parquet; B (variants) with the full run as reference.
    ml/bin/py research/r2/attack-pop/analyse.py full [K K2 ...]"""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/attack-pop/"
FL = pd.read_parquet(D + "flags.parquet")
BASE = "pop2|w=30,g=0.5"; XS = ["rp3|a=0.5,b=0", "ease|l=3000", "012", "ctl|own", "pop|w=60"]
rng = np.random.default_rng(0)

def load(v, tie):
    R = pd.read_parquet(f"{D}rows_{v}.parquet"); R = R[(R.tie == tie) & (R.tag == "pre")]
    R = R.merge(FL[["origin", "target", "E", "U0", "F90", "Bnew"]], on=["origin", "target"], how="left")
    R["hit"] = (R["rank"].fillna(1e9) < 100).astype(float); R["hit20"] = (R["rank"].fillna(1e9) < 20).astype(float)
    return R

def per_cart(R, m, metric):
    g = R[m].groupby(["ranker", "origin"])[metric].mean().unstack(0)
    return g

def diff(pc, a, b, boot=4000):
    d = (pc[a] - pc[b]).dropna().values * 100
    if len(d) == 0: return (np.nan,) * 4
    B = d[rng.integers(0, len(d), (boot, len(d)))].mean(1)
    return d.mean(), np.percentile(B, 2.5), np.percentile(B, 97.5), len(d)

def fmt(t): return f"{t[0]:+6.2f} [{t[1]:+6.2f}, {t[2]:+6.2f}] n={t[3]}" if t[3] == t[3] else "n/a"

def micro(R, m, a, b):
    x = R[m & (R.ranker == a)].set_index(["origin", "target"]).hit; y = R[m & (R.ranker == b)].set_index(["origin", "target"]).hit.reindex(x.index)
    return f"{int(x.sum())} vs {int(y.sum())} of {len(x)} (only-a {int(((x>0)&(y==0)).sum())}, only-b {int(((x==0)&(y>0)).sum())})"

def strata(R):
    return {"all": R.target == R.target, "E": R.E == True, "U": R.E == False, "U0": R.U0 == True,
            "U&2024+": (R.E == False) & (R.origin >= ek.ms("2024-01-01")), "all&2024+": R.origin >= ek.ms("2024-01-01")}

def report(v, tie="idx", metrics=("hit",)):
    R = load(v, tie)
    print(f"\n######## {v}  tie={tie}  carts {R.origin.nunique()}  rankers {sorted(R.ranker.unique())}")
    print("reach ceiling (in-universe share of targets):", {k: round(R[m & (R.ranker == BASE)].in_universe.mean() * 100, 1) for k, m in strata(R).items()})
    for metric in metrics:
        for k, m in strata(R).items():
            pc = per_cart(R, m, metric)
            lv = {n: round(pc[n].mean() * 100, 2) for n in pc.columns}
            print(f"[{metric}] {k:10s} level {lv}")
            for x in XS + (["htpop2"] if "htpop2" in pc else []):
                if x in pc:
                    t = diff(pc, BASE, x); se = (t[2] - t[1]) / 3.92
                    print(f"     pop2 - {x:14s} {fmt(t)}  MDE {2.8*se:.2f}  micro {micro(R, m, BASE, x) if metric == 'hit' else ''}")
    # A-int: per cart with both strata
    pe, pu = per_cart(R, R.E == True, "hit"), per_cart(R, R.E == False, "hit")
    for x in XS:
        if x in pe:
            dd = ((pe[BASE] - pe[x]) - (pu[BASE] - pu[x])).dropna().values * 100
            B = dd[rng.integers(0, len(dd), (4000, len(dd)))].mean(1)
            print(f"  A-int (E - U) of pop2 - {x:14s} {dd.mean():+.2f} [{np.percentile(B,2.5):+.2f}, {np.percentile(B,97.5):+.2f}] carts {len(dd)}")
    return R

if __name__ == "__main__":
    for v in sys.argv[1:]:
        report(v, "idx", ("hit", "hit20"))
        report(v, "seed0", ("hit", "auc"))
