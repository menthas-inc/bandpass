"""Report H14a and the thinned curve (H16) from out/h14a-rows.csv. Runs on the host or in the image (numpy, pandas)."""
import os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def origin_boot(d, B=10000, seed=0, level=0.95):
    d = np.asarray(d, float)
    m = d[np.random.default_rng(seed).integers(0, len(d), (B, len(d)))].mean(1)
    a = (1 - level) / 2
    return d.mean(), np.quantile(m, a), np.quantile(m, 1 - a)


f = lambda t: f"{t[0] * 100:+.2f} [{t[1] * 100:+.2f}, {t[2] * 100:+.2f}]"
d = pd.read_csv(os.path.join(OUT, "h14a-rows.csv"), keep_default_na=False)  # "null" is a variant, not NA
d["r100"] = d.hits100 / d.ntg
d["ceil_r"] = d.ceil / d.ntg
m = d.groupby(["rule", "i", "tag", "b", "variant", "ranker"])[["r100", "ceil_r", "nfans", "hits100"]].mean().reset_index()
pre = sorted(m[m.tag == "pre"].i.unique())
L = []
P = lambda *a: L.append(" ".join(str(x) for x in a))
def vec(rule, b, ranker, variant="rule", col="r100", origins=pre):
    s = m[(m.rule == rule) & (m.b == b) & (m.ranker == ranker) & (m.variant == variant)].set_index("i")[col]
    return s.reindex(origins).values

P("## H14a: thinned-sample downstream, album, person pre-ship (9 origins), R@100 points\n")
P("Per rule and budget: mean over origins of per-origin R@100 (seed-averaged), ceiling, thinned fans in graph (mean over origins).\n")
P("| rule | budget | pop60 R@100 | EASE 1e4 | RP3 (0.5,0) | ceiling | fans |\n|---|---|---|---|---|---|---|")
for r in ("shipped", "pages-first", "lists150"):
    for b in (500, 1000, 2000):
        P(f"| {r} | {b} | " + " | ".join(f"{vec(r, b, k).mean() * 100:.2f}" for k in ("pop60", "ease", "rp3")) + f" | {vec(r, b, 'pop60', col='ceil_r').mean() * 100:.1f} | {vec(r, b, 'pop60', col='nfans').mean():.0f} |")
P("\nPaired differences against shipped, origin-level bootstrap (10,000 draws of the 9 origins). Decision: pop60 at 1,000 with the 97.5% interval (Bonferroni over two).\n")
P("| ranker | difference | budget | 95% | 97.5% (decision at 1,000) | ceiling diff 95% |\n|---|---|---|---|---|---|")
for k in ("pop60", "ease", "rp3"):
    for a in ("lists150", "pages-first"):
        for b in (500, 1000, 2000):
            dd = vec(a, b, k) - vec("shipped", b, k)
            dc = vec(a, b, k, col="ceil_r") - vec("shipped", b, k, col="ceil_r")
            P(f"| {k} | {a} - shipped | {b} | {f(origin_boot(dd))} | {f(origin_boot(dd, level=0.975))} | {f(origin_boot(dc))} |")
P("\nVolume null (composition test): rule - the same number of uniform admissible world-sample fans, with the rule's lists.\n")
P("| ranker | rule | budget | rule - null 95% | ceiling diff 95% |\n|---|---|---|---|---|")
for k in ("pop60", "ease"):
    for a in ("shipped", "pages-first", "lists150"):
        for b in (1000, 2000):
            dd = vec(a, b, k) - vec(a, b, k, "null")
            dc = vec(a, b, k, col="ceil_r") - vec(a, b, k, "null", col="ceil_r")
            P(f"| {k} | {a} | {b} | {f(origin_boot(dd))} | {f(origin_boot(dc))} |")
P("\nChance control at shipped, seed 0, 2,000 calls (shuffled page items across fans, degree kept):\n")
for k in ("pop60", "rp3"):
    s = d[(d.rule == "shipped") & (d.seed == 0) & (d.b == 2000) & (d.ranker == k) & d.i.isin(pre)].pivot_table(index="i", columns="variant", values="r100")
    P(f"- {k}: real {s['rule'].mean() * 100:.2f}, shuffled {s['shuffled'].mean() * 100:.2f}, shuffled - real {f(origin_boot(s['shuffled'] - s['rule']))}")
P("\nH16 marginal value per 1,000 calls (pop60, same rule, later budget - earlier), origin-level 95%; futility bound 0.5 R@100 points per 1,000 calls.\n")
P("| rule | step | gain per 1,000 calls | ceiling gain per 1,000 |\n|---|---|---|---|")
for r in ("shipped", "pages-first", "lists150"):
    for b0, b1 in ((500, 1000), (1000, 2000)):
        sc = 1000 / (b1 - b0)
        g = origin_boot((vec(r, b1, "pop60") - vec(r, b0, "pop60")) * sc)
        gc = origin_boot((vec(r, b1, "pop60", col="ceil_r") - vec(r, b0, "pop60", col="ceil_r")) * sc)
        P(f"| {r} | {b0} to {b1} | {f(g)} | {f(gc)} |")
P("\nPost-ship origin (one cart, no interval), pop60 R@100 by budget: " + "; ".join(f"{r} " + "/".join(f"{vec(r, b, 'pop60', origins=[9])[0] * 100:.1f}" for b in (500, 1000, 2000)) for r in ("shipped", "pages-first", "lists150")))
txt = "\n".join(L)
print(txt)
open(os.path.join(OUT, "h14a.md"), "w").write(txt + "\n")
