"""Curves, paired differences to `shipped`, gain per 100 calls, order stability. ml/bin/py research/r0/replay/analyze.py <world>"""
from __future__ import annotations
import os, sys
import numpy as np, pandas as pd
from scipy.stats import kendalltau

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
SHIP_MS = 1789084800000  # 2026-09-11 UTC
METRICS = ("reach", "walk_r20", "walk_r100", "pop_r100")
B = 2000
rng = np.random.default_rng(0)


def tag(d):
    d = d.copy()
    d["pop"] = np.where((d["pop"] == "person") & (d["T"] >= SHIP_MS), "person-post", d["pop"])
    return d


def mat(d, metric):
    """case x seed matrix for one policy and budget."""
    return d.pivot_table(index="case_id", columns="seed", values=metric, aggfunc="mean")


def boot_mean(m):
    v = m.to_numpy()
    c = rng.integers(0, v.shape[0], (B, v.shape[0]))
    s = rng.integers(0, v.shape[1], (B, v.shape[1]))
    means = np.array([v[ci][:, si].mean() for ci, si in zip(c, s)])
    return v.mean(), *np.percentile(means, [2.5, 97.5])


def boot_diff(a, b):
    """Paired over cases (the same resampled cases for both), seeds resampled independently per policy."""
    a, b = a.loc[b.index.intersection(a.index)], b.loc[b.index.intersection(a.index)]
    va, vb = a.to_numpy(), b.to_numpy()
    n = va.shape[0]
    out = []
    for _ in range(B):
        ci = rng.integers(0, n, n)
        out.append(va[ci][:, rng.integers(0, va.shape[1], va.shape[1])].mean() - vb[ci][:, rng.integers(0, vb.shape[1], vb.shape[1])].mean())
    return va.mean() - vb.mean(), *np.percentile(out, [2.5, 97.5])


def fmt(t, pct=True):
    k = 100 if pct else 1
    return f"{t[0]*k:.2f} [{t[1]*k:.2f}, {t[2]*k:.2f}]"


def curves(d, variant="full"):
    d = tag(d[d.variant == variant])
    d["case_id"] = d["T"].astype(str) + ":" + d["case"].astype(str)
    lines = []
    for pop in ("person", "person-post", "fans", "ego-out"):
        dp = d[d["pop"] == pop]
        if dp.empty:
            continue
        lines.append(f"\n### {pop} ({dp.case_id.nunique()} cases, {dp.seed.nunique()} replay seeds), % with 95% bootstrap over cases x seeds\n")
        lines.append("| policy | budget | lists | pages | reach | walk r@20 | walk r@100 | pop r@100 | diff reach vs shipped | diff walk r@100 vs shipped |")
        lines.append("|---|---|---|---|---|---|---|---|---|---|")
        for pol in dp.policy.unique():
            for b in sorted(dp.budget.unique()):
                x = dp[(dp.policy == pol) & (dp.budget == b)]
                base = dp[(dp.policy == "shipped") & (dp.budget == b)]
                cells = [fmt(boot_mean(mat(x, m))) for m in METRICS]
                diffs = ["" if pol == "shipped" else fmt(boot_diff(mat(x, m), mat(base, m))) for m in ("reach", "walk_r100")]
                lines.append(f"| {pol} | {b} | {x.lists.mean():.0f} | {x.pages.mean():.0f} | " + " | ".join(cells + diffs) + " |")
        lines.append("\nGain in reach per 100 calls (percentage points), mean over cases and seeds:\n")
        lines.append("| policy | 250-500 | 500-1000 | 1000-2000 |")
        lines.append("|---|---|---|---|")
        for pol in dp.policy.unique():
            m = dp[dp.policy == pol].groupby("budget")["reach"].mean()
            g = [(m[b2] - m[b1]) / (b2 - b1) * 100 * 100 for b1, b2 in ((250, 500), (500, 1000), (1000, 2000))]
            lines.append(f"| {pol} | " + " | ".join(f"{x:.3f}" for x in g) + " |")
    return "\n".join(lines)


def order(d, pop, metric, budget):
    x = tag(d)
    x = x[(x["pop"] == pop) & (x.budget == budget)]
    return x.groupby("policy")[metric].mean()


def tau(a, b):
    k = a.index.intersection(b.index)
    return kendalltau(a[k], b[k]).statistic


def stability(main, nested):
    lines = ["\n### Order stability: Kendall tau of the policy order, 50% world vs full world\n", "| pop | metric | budget | tau per subsample | mean |", "|---|---|---|---|---|"]
    for pop in ("person", "fans", "ego-out"):
        for metric in ("reach", "walk_r100"):
            for b in (500, 1000, 2000):
                full = order(main[main.variant == "full"], pop, metric, b)
                if full.empty:
                    continue
                ts = [tau(order(nested[nested.variant == v], pop, metric, b), full) for v in sorted(nested.variant.unique())]
                lines.append(f"| {pop} | {metric} | {b} | {', '.join(f'{t:.2f}' for t in ts)} | {np.nanmean(ts):.2f} |")
    return "\n".join(lines)


def transfer(main):
    lines = ["\n### Transfer: Kendall tau between populations' policy orders (full world)\n", "| metric | budget | fans vs person | ego-out vs person |", "|---|---|---|---|"]
    for metric in ("reach", "walk_r100"):
        for b in (500, 1000, 2000):
            p = order(main, "person", metric, b)
            f = order(main, "fans", metric, b)
            o = order(main, "ego-out", metric, b)
            lines.append(f"| {metric} | {b} | {tau(f, p):.2f} | {tau(o, p) if not o.empty else float('nan'):.2f} |")
    return "\n".join(lines)


def control(ctrl):
    ctrl = tag(ctrl)
    lines = ["\n### Chance control: shuffled page keys (degree kept)\n", "| pop | policy | budget | reach | walk r@100 | pop r@100 |", "|---|---|---|---|---|---|"]
    for (pop, pol, b), x in ctrl[ctrl.budget.isin([1000, 2000])].groupby(["pop", "policy", "budget"]):
        lines.append(f"| {pop} | {pol} | {b} | {x.reach.mean()*100:.2f} | {x.walk_r100.mean()*100:.2f} | {x.pop_r100.mean()*100:.2f} |")
    return "\n".join(lines)


def structure(main, ctrl):
    """Structure-attributable reach and walk recall: real minus the degree-kept shuffle, same policy and budget, paired over cases."""
    a, c = tag(main[main.variant == "full"]), tag(ctrl)
    for d in (a, c):
        d["case_id"] = d["T"].astype(str) + ":" + d["case"].astype(str)
    lines = ["\n### Structure-attributable: real minus shuffled (degree kept), percentage points, 95% bootstrap over cases\n",
             "| pop | policy | budget | reach real | reach shuffled | reach diff | walk r@100 diff |", "|---|---|---|---|---|---|---|"]
    for (pop, pol, b), x in a.groupby(["pop", "policy", "budget"]):
        y = c[(c["pop"] == pop) & (c.policy == pol) & (c.budget == b)]
        if y.empty or b not in (500, 1000, 2000):
            continue
        cells = []
        for m in ("reach", "walk_r100"):
            xm, ym = x.groupby("case_id")[m].mean(), y.groupby("case_id")[m].mean()
            k = xm.index.intersection(ym.index)
            dv = (xm[k] - ym[k]).to_numpy()
            bs = [dv[rng.integers(0, len(dv), len(dv))].mean() for _ in range(B)]
            cells.append((dv.mean(), *np.percentile(bs, [2.5, 97.5])))
        lines.append(f"| {pop} | {pol} | {b} | {x.reach.mean()*100:.2f} | {y.reach.mean()*100:.2f} | {fmt(cells[0])} | {fmt(cells[1])} |")
    return "\n".join(lines)


def inclusion_pi(w):
    """Monte-Carlo inclusion probability of each fan per policy and budget (share of replay seeds that fetched it), global run."""
    p = os.path.join(OUT, f"{w}-main-calls.csv.gz")
    if not os.path.exists(p):
        return
    d = pd.read_csv(p)
    d = d[d.kind == "page"]
    n_seeds = d.groupby("policy").seed.nunique()
    rows = []
    for b in (250, 500, 1000, 2000):
        x = d[d.call <= b].groupby(["policy", "target"]).agg(n=("seed", "nunique"), reason=("reason", "first"), via=("via", "first"), shared=("shared", "median")).reset_index()
        x["pi"] = x.n / x.policy.map(n_seeds)
        x["budget"] = b
        rows.append(x)
    pd.concat(rows).rename(columns={"target": "fan_id"}).to_csv(os.path.join(OUT, f"{w}-pi.csv.gz"), index=False)


if __name__ == "__main__":
    w = sys.argv[1]
    rd = lambda s: pd.read_csv(os.path.join(OUT, f"{w}-{s}.csv")) if os.path.exists(os.path.join(OUT, f"{w}-{s}.csv")) else None
    main, nested, ctrl = rd("main"), rd("nested"), rd("control")
    parts = [f"# Replay results, world `{w}`", curves(main)]
    if nested is not None:
        parts.append(stability(main, nested))
    parts.append(transfer(main))
    if ctrl is not None:
        parts.append(structure(main, ctrl))
        parts.append(control(ctrl))
    inclusion_pi(w)
    text = "\n".join(parts)
    open(os.path.join(OUT, f"{w}-results.md"), "w").write(text)
    print(text)
