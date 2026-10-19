"""Tables for E1 from out/e1-rows.csv and out/e1-boots.pkl. Hits per 100 calls, pre-ship.

    ml/bin/py research/r2/crawl-clean/e1_report.py
"""
import os, pickle, sys
import numpy as np, pandas as pd
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
d = pd.read_csv(os.path.join(OUT, "e1-rows.csv"))
B = pickle.load(open(os.path.join(OUT, "e1-boots.pkl"), "rb"))
rng = np.random.default_rng(0)


def ob(x, n=10000):
    x = np.asarray(x, float); m = x[rng.integers(0, len(x), (n, len(x)))].mean(1)
    return x.mean(), np.quantile(m, .025), np.quantile(m, .975)


def two(mode, a, z, ii, b, n=4000):
    D = np.array([(B[(mode, a, i, b)] - B[(mode, z, i, b)]) / b * 100 for i in ii])   # origins x draws
    o = rng.integers(0, len(ii), (n, len(ii))); k = rng.integers(1, D.shape[1], n)
    v = D[o, k[:, None]].mean(1)
    return np.quantile(v, .025), np.quantile(v, .975)


f = lambda t: f"{t[0]:+.2f} [{t[1]:+.2f}, {t[2]:+.2f}]"
L = []
PAIRS = [("runpy", "shipped"), ("runpy", "census0"), ("runpy", "l150order"), ("census0", "l150order"), ("runpy20", "census0"),
         ("census0", "shipped"), ("l150order", "shipped"), ("lists150", "shipped"), ("shipped-held", "shipped"), ("runpy", "shipped-held"),
         ("census-int", "census0"), ("census-int", "l150order"), ("v2", "shipped"), ("v2", "census-int"), ("v2", "runpy")]
if "v2-plan" in set(d.rule):
    PAIRS += [("v2-plan", "shipped"), ("v2-plan", "runpy"), ("v2-plan", "shipped-held")]
for kind in ("quarter", "cart"):
    p = d[(d["mode"] == "prereg") & (d.kind == kind) & (d.tag == "pre")]
    ii = sorted(p.i.unique())
    L.append(f"\n### {kind} origins, pre-ship (n = {len(ii)}), estimator prereg\n")
    L.append("| rule | " + " | ".join(f"{b} hits/100 calls" for b in (500, 1000, 2000)) + " | fallback share at 1,000 (cell-band, pooled) | lists read at 1,000 |")
    L.append("|---|---|---|---|---|---|")
    for r in sorted(p.rule.unique()):
        q = p[p.rule == r]
        lv = [(q[q.budget == b].V / b * 100).mean() for b in (500, 1000, 2000)]
        q1 = q[q.budget == 1000]
        tot = q1[["lev0", "lev1", "lev2"]].sum()
        L.append(f"| {r} | " + " | ".join(f"{v:.2f}" for v in lv) + f" | {tot.lev1 / tot.sum():.0%}, {tot.lev2 / tot.sum():.0%} | {q1.lists.mean():.0f} |")
    L.append("\n| difference | budget | origin-level 95% | two-level 95% (origins, pages) | cell estimator | zero-none estimator |")
    L.append("|---|---|---|---|---|---|")
    for a, z in PAIRS:
        if a not in set(p.rule) or z not in set(p.rule):
            continue
        for b in (500, 1000, 2000):
            row = []
            for mode in ("prereg", "cell", "zero-none"):
                q = d[(d["mode"] == mode) & (d.kind == kind) & (d.tag == "pre") & (d.budget == b)].pivot_table(index="i", columns="rule", values="V")
                row.append(ob((q[a] - q[z]).values / b * 100))
            lo, hi = two("prereg", a, z, ii, b)
            L.append(f"| {a} - {z} | {b} | {f(row[0])} | [{lo:+.2f}, {hi:+.2f}] | {f(row[1])} | {f(row[2])} |")
t = "\n".join(L)
print(t)
open(os.path.join(OUT, "e1.md"), "w").write(t + "\n")
