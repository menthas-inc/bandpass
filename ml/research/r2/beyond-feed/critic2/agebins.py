"""critic-2: the 14-day Old threshold on fans: rp3 and own-new-mix against pop60 by release age at purchase."""
import numpy as np, pandas as pd
from scipy.stats import binomtest
def prep(R):
    R = R.copy(); R["hit"] = R["rank"].astype(float).fillna(np.inf) < 100
    return R.sort_values(["ranker", "origin", "fan", "target"])


def cmp(sub, a, b, cl, boot=10000):
    A, B = sub[sub.ranker == a], sub[sub.ranker == b]
    assert (A[["origin", "fan", "target"]].values == B[["origin", "fan", "target"]].values).all()
    ha, hb = A.hit.values, B.hit.values
    if not len(ha):
        return "no targets"
    x, y = int((ha & ~hb).sum()), int((~ha & hb).sum())
    g = pd.DataFrame({"c": A[cl].values, "a": ha, "b": hb}).groupby("c").agg(a=("a", "sum"), b=("b", "sum"), n=("a", "size"))
    i = np.random.default_rng(0).integers(0, len(g), (boot, len(g)))
    dm = 100 * (g.a.values[i].sum(1) - g.b.values[i].sum(1)) / g.n.values[i].sum(1)
    return (f"{100 * (ha.sum() - hb.sum()) / len(ha):+.2f} [{np.quantile(dm, .025):+.2f}, {np.quantile(dm, .975):+.2f}] "
            f"({int(ha.sum())} vs {int(hb.sum())} of {len(ha)}, {len(g)} clusters), {x}:{y} p {binomtest(x, x + y).pvalue if x + y else 1:.2f}")


D = "/work/research/r2/beyond-feed/"
R = prep(pd.read_parquet(D + "rows_C2.parquet")).rename(columns={"tag": "stratum"}); R["cl"] = R.fan
bins = [(14, 60), (60, 365), (365, 1e9), (30, 1e9), (60, 1e9)]
for st in ("uniform", "R0"):
    S = R[R.stratum == st]
    for lo, hi in bins:
        sub = S[(S.age_d > lo) & (S.age_d <= hi)]
        n = int((sub.ranker == "pop|w=60").sum())
        print(f"{st} age ({lo:g}, {hi:g}] d, {n} targets")
        for a, b in (("rp3", "pop|w=60"), ("own-new-mix", "pop|w=60"), ("own-new-mix", "rp3"), ("ease", "pop|w=60")):
            print(f"  - {a} - {b}: {cmp(sub, a, b, 'cl')}")
