"""K8 robustness (not preregistered): TC gains over draws 0-2 of each policy, with a two-level interval."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg

delta = lambda d: d["RP3*"].values - d[max(("pop", "pop60"), key=lambda c: d[c].mean())].values
D = {0: pd.read_parquet(dg.OUT + "tc.parquet"), 1: pd.read_parquet(dg.OUT + "tc_d1.parquet"), 2: pd.read_parquet(dg.OUT + "tc_d2.parquet")}
POL = ["uniform", "design-v3", "overlap-first", "ring-pages", "v0", "ring-lists"]
cuts = sorted(D[0].cut.unique())
G = {}   # policy -> cut -> draws x cases
for p in POL:
    G[p] = {}
    for c in cuts:
        rs = []
        for dr, X in D.items():
            X = X[X.cut == c].sort_values("fan")
            if (X.policy == p).any():
                rs.append(delta(X[X.policy == p]) - delta(X[X.policy == "base"]))
        G[p][c] = np.stack(rs)
rng = np.random.default_rng(0)
def two(a, b, n=1000):
    pt = np.mean([G[a][c].mean() - (G[b][c].mean() if b else 0) for c in cuts]); bs = []
    for _ in range(n):
        v = []
        for c in cuts:
            nc = G[a][c].shape[1]; i = rng.integers(0, nc, nc)
            A = G[a][c][rng.integers(0, len(G[a][c]), len(G[a][c]))][:, i].mean()
            Bv = G[b][c][rng.integers(0, len(G[b][c]), len(G[b][c]))][:, i].mean() if b else 0
            v.append(A - Bv)
        bs.append(np.mean(v))
    return f"{pt * 100:+.2f} [{np.percentile(bs, 2.5) * 100:+.2f}, {np.percentile(bs, 97.5) * 100:+.2f}]"
lines = ["# K8 robustness: TC over draws 0-2 (not preregistered; K8 itself was read on draw 0)\n", "| policy | draws | mean gain over cutoffs (two-level) | per draw: cutoffs below v0 |", "| --- | --- | --- | --- |"]
for p in POL:
    below = [sum(G[p][c][k].mean() < G["v0"][c][k].mean() for c in cuts) for k in range(min(len(G[p][cuts[0]]), len(G["v0"][cuts[0]])))] if p != "v0" else "-"
    lines.append(f"| {p} | {len(G[p][cuts[0]])} | {two(p, None)} | {below} |")
for a, b in (("uniform", "v0"), ("uniform", "overlap-first"), ("uniform", "ring-pages"), ("ring-pages", "v0"), ("v0", "ring-lists"), ("ring-pages", "overlap-first")):
    lines.append(f"\n{a} minus {b}: {two(a, b)}")
txt = "\n".join(lines); print(txt); open(dg.OUT + "tc_draws.md", "w").write(txt + "\n")
