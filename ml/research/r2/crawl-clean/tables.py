"""Tables for E3 (transfer), E4 (breadth), E5 (H23-clean), E6 (density), E7 (depth). Cart-level primary.

    ml/bin/py research/r2/crawl-clean/tables.py e3|e4|e5|e6|e7 [csv suffix]
"""
import os, sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
rng = np.random.default_rng(0)
NAMED = open(os.path.join(OUT, "e3-named.txt")).read().strip()


def ob(x, n=10000):
    x = np.asarray(x, float); x = x[np.isfinite(x)]
    if not len(x):
        return np.nan, np.nan, np.nan
    m = x[rng.integers(0, len(x), (n, len(x)))].mean(1)
    return x.mean(), np.quantile(m, .025), np.quantile(m, .975)


f = lambda t, s=100: f"{t[0] * s:+.2f} [{t[1] * s:+.2f}, {t[2] * s:+.2f}]"


def e3():
    import lib.evalkit as ek
    fan = pd.read_csv(os.path.join(OUT, "e3-fan.csv")).groupby("ranker").r100.mean()
    P = pickle.load(open(os.path.join(OUT, "e3-person.pkl"), "rb"))
    L = []
    for kind in ("cart", "quarter"):
        per = {}
        for (k, o, n), rr in P.items():
            if k == kind and (rr.tag == "pre").all():
                per.setdefault(n, []).append((rr["rank"].astype(float) < 100).mean())
        pm = {n: np.mean(v) for n, v in per.items()}
        tau = ek.kendall(fan.to_dict(), pm)
        L.append(f"{kind}: Kendall tau (fan validation vs person pre-ship R@100, {len(pm)} configs) = {tau:+.2f}; person best {max(pm, key=pm.get)} {max(pm.values()) * 100:.2f}, named {NAMED} {pm[NAMED] * 100:.2f}, popall {pm['popall'] * 100:.2f}")
    t = "\n".join(L); print(t); open(os.path.join(OUT, "e3.md"), "w").write(t + "\n")


def e4():
    d = pd.read_csv(os.path.join(OUT, "e4-breadth.csv")); d["r"] = d.hits / d.targets
    L = []
    for kind in ("cart", "quarter"):
        q = d[(d.kind == kind) & (d.tag == "pre")]
        L.append(f"\n### E4 breadth, {kind} origins pre-ship ({q.ci.nunique()})\n")
        L.append("| ranker | 200 | 400 | 700 | world all | +off 5+ | +off 2-4 | +off 1 | H27a world all - 200, two-level | micro hits all vs 200 |")
        L.append("|---|---|---|---|---|---|---|---|---|---|")
        for rk in q.ranker.unique():
            z = q[q.ranker == rk]
            sub = lambda N: z[z.set.str.startswith("h") & (z.N == N)]
            lv = [sub(N).r.mean() * 100 for N in (200, 400, 700)] + [z[z.set == s].r.mean() * 100 for s in ("world", "+off5+", "+off2-4", "+off1")]
            A = sub(200).pivot_table(index="set", columns="ci", values="r").sort_index(axis=1).values
            fr = z[z.set == "world"].sort_values("ci").r.values
            K, n = A.shape
            g = np.array([(fr[o] - A[s][:, o].mean(0)).mean() for o, s in zip(rng.integers(0, n, (4000, n)), rng.integers(0, K, (4000, K)))])
            hits = (z[z.set == "world"].hits.sum(), sub(200).groupby("set").hits.sum().mean())
            L.append(f"| {rk} | " + " | ".join(f"{v:.2f}" for v in lv) + f" | {f(((fr - A.mean(0)).mean(), *np.quantile(g, [.025, .975])))} | {hits[0]} vs {hits[1]:.1f} |")
        # H27b: per 100 pages, each off step against the world's last step
        L.append("\nPer 100 pages added (named ranker), paired per origin: step - world's 700 -> all step\n")
        L.append("| step | pages added | step per 100 pages | world 700 -> all per 100 pages | difference |")
        L.append("|---|---|---|---|---|")
        z = q[q.ranker == NAMED]
        w7 = z[z.set.str.startswith("h") & (z.N == 700)].groupby("ci").r.mean()
        wa = z[z.set == "world"].set_index("ci")
        ws = (wa.r - w7) / ((wa.N - 700) / 100)
        prev = wa
        for s in ("+off5+", "+off2-4", "+off1"):
            cur = z[z.set == s].set_index("ci")
            st = (cur.r - prev.r) / ((cur.N - prev.N) / 100)
            L.append(f"| {s} | {int((cur.N - prev.N).iloc[0])} | {f(ob(st.values))} | {f(ob(ws.values))} | {f(ob((st - ws).values))} |")
            prev = cur
    t = "\n".join(L); print(t); open(os.path.join(OUT, "e4.md"), "w").write(t + "\n")


def e5(tag="pin"):
    d = pd.read_csv(os.path.join(OUT, f"e5-nextpop-{tag}.csv")); d["r"] = d.hits / d.targets
    d["arm"] = d.set.str.replace(r"\d+$", "", regex=True)
    L = []
    for kind in ("cart", "quarter"):
        q = d[(d.kind == kind) & (d.tag == "pre")]
        per = q.groupby(["ci", "arm", "ranker"]).r.mean().unstack("arm")
        m = q[q.arm == "A"].groupby("ci").N.first().tolist()
        L.append(f"\n### E5 (H23-clean, {tag}), {kind} origins pre-ship; m (off 5+ fans admissible at s_T >= 5) per origin: {m}\n")
        L.append("| ranker | A | B | B - A | B - base | A - base | alone: off - world | micro hits B vs A |")
        L.append("|---|---|---|---|---|---|---|---|")
        for rk in q.ranker.unique():
            p = per.xs(rk, level="ranker")
            hb = q[(q.ranker == rk) & (q.arm == "B")].groupby("ci").hits.mean().sum(); ha = q[(q.ranker == rk) & (q.arm == "A")].hits.sum()
            L.append(f"| {rk} | {p.A.mean() * 100:.2f} | {p.B.mean() * 100:.2f} | {f(ob(p.B - p.A))} | {f(ob(p.B - p.base))} | {f(ob(p.A - p.base))} | {f(ob(p.alone_off - p.alone_ws))} | {hb:.1f} vs {ha} |")
    t = "\n".join(L); print(t); open(os.path.join(OUT, f"e5-{tag}.md"), "w").write(t + "\n")


def e6():
    d = pd.read_csv(os.path.join(OUT, "e6-density.csv")); d["r"] = d.hits / d.targets
    L = []
    dens = ["core2", "core3", "core5", "alb2", "epn", "deg1", "cyc4", "core2_fulldeg"]
    for kind in ("cart", "quarter"):
        q = d[(d.kind == kind) & (d.tag == "pre")]
        L.append(f"\n### E6 density, {kind} origins pre-ship ({q.ci.nunique()}); universe size per origin {sorted(q.groupby('ci').universe.first().tolist())}\n")
        for b in (250, 500, 1000):
            z = q[(q.budget == b)]
            L.append(f"\nBudget {b}\n")
            L.append("| rule | " + " | ".join(dens) + " | " + " | ".join(f"R@100 {r}" for r in z.ranker.unique()) + " |")
            L.append("|---|" + "---|" * (len(dens) + z.ranker.nunique()))
            for rule in z.rule.unique():
                y = z[z.rule == rule]
                dv = y[y.ranker == NAMED][dens].mean()
                L.append(f"| {rule} | " + " | ".join(f"{dv[c]:.2f}" if c in ("epn", "deg1") else f"{dv[c]:.0f}" for c in dens) + " | " +
                         " | ".join(f"{y[y.ranker == r].r.mean() * 100:.2f}" for r in z.ranker.unique()) + " |")
        L.append("\nPrimary and comparisons (per origin, mean over salts), cart-level 95%\n")
        L.append("| difference | budget | core2 | named R@100 | popall R@100 |")
        L.append("|---|---|---|---|---|")
        for a, zr in (("density-greedy", "census0"), ("density-greedy", "l150order"), ("census0", "uniform"), ("runpy", "census0"), ("census0", "shipped-held"), ("l150order", "census0")):
            for b in (250, 500, 1000):
                y = q[q.budget == b]
                g = lambda rule, rk, col: y[(y.rule == rule) & (y.ranker == rk)].groupby("ci")[col].mean()
                c2 = g(a, NAMED, "core2") - g(zr, NAMED, "core2")
                rn = g(a, NAMED, "r") - g(zr, NAMED, "r")
                rp = g(a, "popall", "r") - g(zr, "popall", "r")
                L.append(f"| {a} - {zr} | {b} | {f(ob(c2.values), 1)} | {f(ob(rn.values))} | {f(ob(rp.values))} |")
    t = "\n".join(L); print(t); open(os.path.join(OUT, "e6.md"), "w").write(t + "\n")


def e7():
    d = pd.read_csv(os.path.join(OUT, "e7-depth.csv")); d["r"] = d.hits / d.targets
    L = []
    for kind in ("cart", "quarter"):
        q = d[(d.kind == kind) & (d.tag == "pre")]
        L.append(f"\n### E7 depth (page 2 for {q.n_p2.max()} world-sample fans), {kind} pre-ship\n")
        L.append("| ranker | page 1 | pages 1+2 | difference | per 100 extra calls | micro hits |")
        L.append("|---|---|---|---|---|---|")
        for rk in q.ranker.unique():
            p = q[q.ranker == rk].pivot_table(index="ci", columns="arm", values="r")
            h = q[q.ranker == rk].groupby("arm").hits.sum()
            n2 = q.n_p2.max()
            L.append(f"| {rk} | {p.p1.mean() * 100:.2f} | {p.p12.mean() * 100:.2f} | {f(ob(p.p12 - p.p1))} | {f(ob((p.p12 - p.p1) / (n2 / 100)))} | {h.get('p12', 0)} vs {h.get('p1', 0)} |")
    t = "\n".join(L); print(t); open(os.path.join(OUT, "e7.md"), "w").write(t + "\n")


if __name__ == "__main__":
    {"e3": e3, "e4": e4, "e5": lambda: e5(*sys.argv[2:]), "e6": e6, "e7": e7}[sys.argv[1]]()
