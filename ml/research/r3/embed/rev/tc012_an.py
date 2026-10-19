"""TC tables for addendum 7: RRF(012f, iALS) against 012f, EASE 1000 and rp3 b0.25 on the strict TC graphs, fan x cutoff
two-way bootstrap (tc_analyse.twoway). 0 calls.   ml/bin/py research/r3/embed/rev/tc012_an.py"""
import glob, sys
sys.path.insert(0, "/work/research/r3/embed/rev")
from common import *


def twoway(d, fans, Ts, B=1000, seed=0):
    rnd = np.random.default_rng(seed); uf, fi = np.unique(fans, return_inverse=True); ut, ti = np.unique(Ts, return_inverse=True)
    out = []
    for _ in range(B):
        w = np.bincount(rnd.integers(0, len(uf), len(uf)), minlength=len(uf))[fi] * np.bincount(rnd.integers(0, len(ut), len(ut)), minlength=len(ut))[ti]
        out.append((w * d).sum() / max(w.sum(), 1))
    return np.quantile(out, [.025, .975])


P = sorted(glob.glob(RO + "tc012_*.parquet")); TC = pd.concat([pd.read_parquet(p) for p in P])
print("cutoffs", len(P))
key = TC[TC.ranker == "012f"].groupby(["fan", "origin"])["T"].first()
cm = {n: ek.case_metrics(g).set_index(["fan", "origin"]).join(key).reset_index() for n, g in TC.groupby("ranker")}
BASE = ("012f", "ease1000", "rp3_b0.25")
for st in ("uniform", "R0", "ooe"):
    b0 = cm["012f"]; m = b0.fan.map(lambda f: any(s == st for s, _ in ST.get(int(f), []))).values
    val = m & (b0.tag.values == "val")
    best = max(BASE, key=lambda n: cm[n]["recall@100"].values[val].mean())
    print(f"\n{st}: {m.sum()} carts, {b0.fan[m].nunique()} fans; levels R@100 " + ", ".join(f"{n} {100 * cm[n]['recall@100'].values[m].mean():.2f}" for n in cm) + f"; best baseline on val carts: {best}")
    for a in ("rrf012_k10_w0.5",):
        for b in BASE:
            for met in ("recall@100", "recall@20"):
                x, y = cm[a][m], cm[b][m]; assert (x.fan.values == y.fan.values).all()
                d = (x[met] - y[met]).values; lo, hi = twoway(d, y.fan.values, y["T"].values)
                print(f"  {a} - {b} {met}: {100 * d.mean():+.2f} [{100 * lo:+.2f}, {100 * hi:+.2f}]")
