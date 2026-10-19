"""Tables for H23 from out/nextpop-rows.csv."""
import os
import numpy as np, pandas as pd
OUT = "/work/research/r1/crawl/out"
d = pd.read_csv(os.path.join(OUT, "nextpop-rows.csv"))
rng = np.random.default_rng(0)
def ob(x, B=10000):
    x = np.asarray(x, float); m = x[rng.integers(0, len(x), (B, len(x)))].mean(1)
    return f"{x.mean() * 100:+.2f} [{np.quantile(m, .025) * 100:+.2f}, {np.quantile(m, .975) * 100:+.2f}]"
r = d[d.ranker != "y"].copy(); r["r"] = r.hits / r.targets
per = r.groupby(["i", "arm", "ranker"]).r.mean().unstack("arm")
L = ["## H23: a page of the next population (offworld current overlap 5+) against a graph page, snapshot 194849, admissibility s_T >= 5\n",
     f"m (offworld-5+ fans admissible) per origin: {d[d.arm == 'A'].groupby('i').m.first().tolist()}\n",
     "| ranker | A (graph) | B (swap m for next) | B - A [95%] | B - base (marginal of next) | A - base (marginal of graph) | alone: next - graph |", "|---|---|---|---|---|---|---|"]
for k in ("pop60", "rp3", "ease"):
    p = per.xs(k, level="ranker")
    L.append(f"| {k} | {p.A.mean() * 100:.2f} | {p.B.mean() * 100:.2f} | {ob(p.B - p.A)} | {ob(p.B - p.base)} | {ob(p.A - p.base)} | {ob(p.alone_off - p.alone_ws)} |")
y = d[d.ranker == "y"].pivot_table(index="i", columns="arm", values=["hits", "targets", "ceil"])
yo, yw = y["hits"]["y_off5"] / y["targets"]["y_off5"], y["hits"]["y_ws"] / y["targets"]["y_ws"]
L.append(f"\nTargets per page before T (reach, per 100 pages): next {yo.mean() * 100:.2f}, graph {yw.mean() * 100:.2f}, difference {ob(yo - yw)}; "
         f"mean s_T next {y['ceil']['y_off5'].mean():.1f} vs graph {y['ceil']['y_ws'].mean():.1f}")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "nextpop.md"), "w").write(txt + "\n")
