"""Tables for H24 and H25 from out/h24-rows.csv and out/h25-rows.csv (origin-level 95% bootstrap, pre-ship)."""
import numpy as np, pandas as pd
OUT = "/work/research/r1/crawl/out"
rng = np.random.default_rng(0)
def ob(x, sc=100, B=10000, lv=.95):
    x = np.asarray(x, float); m = x[rng.integers(0, len(x), (B, len(x)))].mean(1); a = (1 - lv) / 2
    return f"{x.mean() * sc:+.2f} [{np.quantile(m, a) * sc:+.2f}, {np.quantile(m, 1 - a) * sc:+.2f}]"
d = pd.read_csv(f"{OUT}/h24-rows.csv")
d["h100"] = d.V / d.budget
L = ["## H24: census-random on the open population, designval estimator, pre-ship album (9 origins), origin-level 95%\n",
     "| comparison | budget | hits per 100 calls | thinned pop60 R@100 |", "|---|---|---|---|"]
for a, z in (("census-random", "shipped"), ("census-random", "lists150"), ("lists150", "shipped")):
    for b in (500, 1000, 2000):
        p = d[d.budget == b].pivot_table(index="i", columns="rule", values=["h100", "thin_r100"])
        L.append(f"| {a} - {z} | {b} | {ob(p['h100'][a] - p['h100'][z])} | {ob(p['thin_r100'][a] - p['thin_r100'][z])} |")
lv = d.groupby(["rule", "budget"])[["h100", "thin_r100", "pages"]].mean()
lv[["h100", "thin_r100"]] *= 100
L += ["\nLevels (mean over origins):\n", lv.round(2).to_string()]
e = pd.read_csv(f"{OUT}/h25-rows.csv")
M = ["n_alb2", "n_alb5", "n_core2", "n_core3", "n_core5", "n_epn", "alb2", "alb3", "alb5", "core2", "core3", "core5", "epn", "deg1", "cyc4", "core2_popdeg", "pop60", "rp3", "ceil", "pages"]
g = e.groupby(["rule", "i", "budget"])[M].mean().reset_index()
L += ["\n## H25: density on the frozen export universe (5,001 graph fans, 20-item pages), pre-ship, mean over origins\n",
      g.groupby(["budget", "rule"])[M].mean().round(3).to_string(max_cols=40, line_width=250),
      "\nDifferences against shipped, origin-level 95% (R@100 and ceiling in points; density measures in their units):\n",
      "| rule - shipped | budget | non-owned 2-core | non-owned 3-core | non-owned 5-core | edges per node (non-owned) | deg1 share (points) | cyc4 | pop60 R@100 | RP3 R@100 | ceiling | 2-core mean degree |", "|---|---|---|---|---|---|---|---|---|---|---|---|"]
for r in ("density-greedy", "census-random", "lists150", "uniform"):
    for b in (500, 1000, 2000):
        p = g[g.budget == b].pivot_table(index="i", columns="rule", values=M)
        dd = lambda m: p[m][r] - p[m]["shipped"]
        L.append(f"| {r} | {b} | {ob(dd('n_core2'), 1)} | {ob(dd('n_core3'), 1)} | {ob(dd('n_core5'), 1)} | {ob(dd('n_epn'), 1)} | {ob(dd('deg1'))} | {ob(dd('cyc4'), 1)} | {ob(dd('pop60'))} | {ob(dd('rp3'))} | {ob(dd('ceil'))} | {ob(dd('core2_popdeg'), 1)} |")
p = g[g.budget == 1000].pivot_table(index="i", columns="rule", values=M)
L += ["\nPrimary (1,000 calls) density-greedy - census-random: " + ", ".join(f"{m} {ob(p[m]['density-greedy'] - p[m]['census-random'], 100 if m in ('pop60', 'rp3', 'ceil') else 1)}" for m in ("n_core2", "pop60", "rp3"))]
txt = "\n".join(L); print(txt); open(f"{OUT}/replay_cr.md", "w").write(txt + "\n")
