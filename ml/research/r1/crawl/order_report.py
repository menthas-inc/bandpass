import os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def origin_boot(d, B=10000, seed=0, level=0.95):
    d = np.asarray(d, float)
    m = d[np.random.default_rng(seed).integers(0, len(d), (B, len(d)))].mean(1)
    return d.mean(), np.quantile(m, (1 - level) / 2), np.quantile(m, 1 - (1 - level) / 2)
f = lambda t: f"{t[0] * 100:+.2f} [{t[1] * 100:+.2f}, {t[2] * 100:+.2f}]"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
d = pd.read_csv(os.path.join(OUT, "order-fans.csv")).rename(columns={"sT": "shared"})
L = []
P = L.append
P("## Fan order (world sample, pre-ship origins): targets per 100 pages, top share by reward minus the population mean\n")
P("| population | reward | top 25% lift | top 50% lift | population mean |\n|---|---|---|---|---|")
for pop, sub in (("all admissible", d), ("s_T >= 5", d[d.shared >= 5]), ("all, whole collection on page", d[d.full]), ("s_T >= 5, whole collection", d[(d.shared >= 5) & d.full])):
    for r in ("recent", "shared", "core"):
        out = []
        for q in (0.25, 0.5):
            lift = []
            for i, g in sub.groupby("i"):
                g = g.sort_values([r, "h"], ascending=[False, True])
                n = max(1, int(len(g) * q))
                lift.append(g.y.iloc[:n].mean() - g.y.mean())
            out.append(f(origin_boot(lift)))
        P(f"| {pop} (n/origin ~{len(sub) / sub.i.nunique():.0f}) | {r} | {out[0]} | {out[1]} | {sub.groupby('i').y.mean().mean() * 100:.2f} |")
r = pd.read_csv(os.path.join(OUT, "order-rank.csv"))
r["r100"] = r.hits100 / r.ntg; r["c"] = r.ceil / r.ntg
P("\n## The same orders on the person's R@100 (top N world-sample pages + their as-of list memberships), order - random, origin-level 95%\n")
P("| ranker | N | order | R@100 diff | ceiling diff | random R@100 / ceiling |\n|---|---|---|---|---|---|")
for k in ("pop60", "ease"):
    for N in sorted(r.N.unique()):
        s = r[(r.ranker == k) & (r.N == N)].pivot_table(index="i", columns="order", values=["r100", "c"])
        for o in ("recent", "shared", "core"):
            P(f"| {k} | {N} | {o} | {f(origin_boot(s['r100'][o] - s['r100']['random']))} | {f(origin_boot(s['c'][o] - s['c']['random']))} | {s['r100']['random'].mean() * 100:.2f} / {s['c']['random'].mean() * 100:.1f} |")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "order.md"), "w").write(txt + "\n")
