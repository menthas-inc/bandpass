"""Per-doubling gains and the two full-size variants from run.py's output, case-bootstrapped.  ml/bin/py research/lead/slope/analyse.py RH"""
import sys
import numpy as np, pandas as pd

X = pd.read_parquet(f"/work/research/lead/slope/out/{sys.argv[1]}.parquet")
rng = np.random.default_rng(0)
fr = X[X.graph.str.startswith("frac")]
base = max(("pop", "pop60"), key=lambda k: fr[k].mean())
X["d"] = X["RP3*"] - X[base]
X["key"] = X.fan.astype(str) + ":" + X.origin.astype(str)
W = X.pivot_table(index="key", columns="graph", values="d")
fans = X.groupby("graph").fans.first()
F = sorted([g for g in W.columns if g.startswith("frac")], key=lambda g: fans[g])
x = np.log2(fans[F].values)
B = rng.integers(0, len(W), (2000, len(W)))
M = W.values
cols = list(W.columns)
def stat(f):
    v = f(M); bs = np.array([f(M[b]) for b in B]); return f"{v*100:+.2f} [{np.percentile(bs,2.5)*100:+.2f}, {np.percentile(bs,97.5)*100:+.2f}]"
ix = lambda g: cols.index(g)
print(f"protocol {sys.argv[1]}, cases {len(W)}, baseline {base}; RP3* minus {base}, R@100 points")
for g in F:
    print(f"  {g}  {fans[g]:>7} fans  {W[g].mean()*100:+.2f}")
print("slope per doubling, all fractions:", stat(lambda m: np.polyfit(x, np.nanmean(m[:, [ix(g) for g in F]], 0), 1)[0]))
for a, b in zip(F[:-1], F[1:]):
    print(f"  {fans[a]:>7} -> {fans[b]:>7}:", stat(lambda m: np.nanmean(m[:, ix(b)] - m[:, ix(a)]) / (np.log2(fans[b]) - np.log2(fans[a]))))
print("upper three fractions, slope:", stat(lambda m: np.polyfit(x[-3:], np.nanmean(m[:, [ix(g) for g in F[-3:]]], 0), 1)[0]))
full = F[-1]
for g in ("newest100", "active1y"):
    print(f"{g} minus full graph:", stat(lambda m: np.nanmean(m[:, ix(g)] - m[:, ix(full)])))
