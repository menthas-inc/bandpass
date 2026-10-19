"""H19: does the order of crawl configurations by reach ceiling agree with their order by the person's pop60 R@100?
Pairs of configurations at equal budget only (both rise with budget, which would inflate any pooled tau). Stratified
Kendall tau = (concordant - discordant) / pairs, over every equal-budget pair in H14a (thinned rules), the order test,
H18 (fresh fans) and H14 (exact picks, partial). Pre-ship, album, origin means."""
import os, itertools
import numpy as np, pandas as pd
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
groups = []
d = pd.read_csv(os.path.join(OUT, "h14a-rows.csv"), keep_default_na=False)
d = d[(d.tag == "pre") & (d.variant == "rule") & (d.ranker == "pop60")]
for b, g in d.groupby("b"):
    m = g.assign(r=g.hits100 / g.ntg, c=g.ceil / g.ntg).groupby("rule")[["r", "c"]].mean()
    groups.append((f"H14a b={b}", m))
r = pd.read_csv(os.path.join(OUT, "order-rank.csv"))
r = r[r.ranker == "pop60"]
for N, g in r.groupby("N"):
    groups.append((f"order N={N}", g.assign(r=g.hits100 / g.ntg, c=g.ceil / g.ntg).groupby("order")[["r", "c"]].mean()))
h = pd.read_csv(os.path.join(OUT, "h18-rows.csv"))
h["kind"] = h.arm.where(~h.arm.str.startswith("random"), "random")
for N, g in h.groupby("N"):
    groups.append((f"H18 N={N}", g.assign(r=g.hits100 / g.ntg, c=g.ceil / g.ntg).groupby("kind")[["r", "c"]].mean()))
x = pd.read_csv(os.path.join(OUT, "h14-rows.csv"))
x = x[(x.unit == "album") & (x.ranker == "pop60") & (x.tag == "pre")]
for b, g in x.groupby("b"):
    groups.append((f"H14 exact b={b}", g.assign(r=g.hits100 / g.ntg, c=g.ceil / g.ntg).groupby("rule")[["r", "c"]].mean()))
con = dis = tie = 0
lines = ["## H19: equal-budget pairs, sign of the ceiling difference against sign of the pop60 R@100 difference\n", "| group | configurations (R@100 % / ceiling %) | concordant | discordant | tied |", "|---|---|---|---|---|"]
for name, m in groups:
    c_ = d_ = t_ = 0
    for a, b in itertools.combinations(m.index, 2):
        s = np.sign(m.r[a] - m.r[b]) * np.sign(m.c[a] - m.c[b])
        c_ += s > 0; d_ += s < 0; t_ += s == 0
    con += c_; dis += d_; tie += t_
    lines.append(f"| {name} | " + "; ".join(f"{k} {m.r[k] * 100:.2f}/{m.c[k] * 100:.1f}" for k in m.index) + f" | {c_} | {d_} | {t_} |")
n = con + dis + tie
lines.append(f"\nStratified tau (ties count zero): ({con} - {dis}) / {n} = {(con - dis) / n:.2f}. Prediction tau < 0.33; reward fitted to reach only if >= 0.6.")
txt = "\n".join(lines); print(txt); open(os.path.join(OUT, "h19.md"), "w").write(txt + "\n")
