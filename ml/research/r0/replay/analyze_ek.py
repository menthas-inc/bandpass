"""Tables for the evalkit-scored replay: curves, paired differences to `shipped` and to `null-pages`, gain per 100 calls,
order stability on 50% worlds, the shuffled control, transfer. Uses evalkit's own resampling (fans; the person's origins
then targets) on hit indicators averaged over replay seeds.

    ml/bin/py research/r0/replay/analyze_ek.py <depth> [compare-depth]
"""
from __future__ import annotations
import os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
from scipy.stats import kendalltau

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
J = {m: i for i, m in enumerate(ek.METRICS)}
BOOT = 1000


def load(tag):
    p = os.path.join(OUT, f"{tag}.csv.gz")
    if not os.path.exists(p):
        return None
    d = pd.read_csv(p)
    d["pop"] = np.where(d["pop"] == "person", "person-" + d["tag"].astype(str), d["pop"])
    return d


def mean_M(d):
    """Seed-averaged target matrix (rows in evalkit's order) and the case codes."""
    Ms, codes, ref = [], None, None
    for s, x in d.groupby("seed"):
        rows, c, M = ek._prep(x.drop(columns=["seed"]))
        if ref is None:
            ref, codes = rows[["fan", "origin", "target"]].values, c
        assert (rows[["fan", "origin", "target"]].values == ref).all()
        Ms.append(M)
    return np.mean(Ms, 0), codes, d.fan.nunique() == 1


def point(M, codes):
    return ek._vals(M, codes, int(codes.max()) + 1).mean(0)


def diff(a, b, metric):
    Ma, codes, person = a
    Mb = b[0]
    Ba, Bb = ek._boot([Ma, Mb], codes, person, BOOT, 0)
    j = J[metric]
    d = Ba[:, j] - Bb[:, j]
    return point(Ma, codes)[j] - point(Mb, codes)[j], np.quantile(d, 0.025), np.quantile(d, 0.975)


def f(t):
    return f"{t[0]*100:.2f} [{t[1]*100:.2f}, {t[2]*100:.2f}]"


def ci(m):
    M, codes, person = m
    B = ek._boot([M], codes, person, BOOT, 0)[0]
    p = point(M, codes)
    return {k: (p[j], np.quantile(B[:, j], 0.025), np.quantile(B[:, j], 0.975)) for k, j in J.items()}


def tables(d, title):
    out = [f"## {title}"]
    for pop in ("person-pre", "person-post", "fans", "offworld", "ego-out"):
        dp = d[d["pop"] == pop]
        if dp.empty:
            continue
        n_cases = dp.groupby(["fan", "origin"]).ngroups
        out.append(f"\n### {pop}: {n_cases} cases, {dp.target.nunique()} targets, {dp.seed.nunique()} replay seeds; frozen-universe reach {dp.groupby(['fan','origin','target']).in_U.first().mean()*100:.1f}%\n")
        out.append("| policy | budget | lists | pages | ceiling (policy reach) | rp3 r@20 | rp3 r@100 | pop r@100 | ceiling - shipped | rp3 r@100 - shipped | ceiling - null-pages | rp3 r@100 - null-pages |")
        out.append("|---|---|---|---|---|---|---|---|---|---|---|---|")
        cache = {}
        for (pol, b), x in dp.groupby(["policy", "budget"]):
            for r in ("rp3", "pop"):
                cache[(pol, b, r)] = mean_M(x[x.ranker == r])
        for pol in [p for p in ("shipped", "overlap", "uniform", "recency", "proportional", "pages-first", "lists100", "null-pages") if p in set(dp.policy)]:
            for b in sorted(dp.budget.unique()):
                x = dp[(dp.policy == pol) & (dp.budget == b)]
                c3, cp = ci(cache[(pol, b, "rp3")]), ci(cache[(pol, b, "pop")])
                cells = [f(c3["ceiling"]), f(c3["recall@20"]), f(c3["recall@100"]), f(cp["recall@100"])]
                for base in ("shipped", "null-pages"):
                    if pol == base or (base, b, "rp3") not in cache:
                        cells += ["", ""]
                    else:
                        cells += [f(diff(cache[(pol, b, "rp3")], cache[(base, b, "rp3")], "ceiling")), f(diff(cache[(pol, b, "rp3")], cache[(base, b, "rp3")], "recall@100"))]
                out.append(f"| {pol} | {b} | {x.lists.mean():.0f} | {x.pages.mean():.0f} | " + " | ".join(cells) + " |")
        out.append("\nCeiling gain per 100 calls (percentage points):\n\n| policy | 250-500 | 500-1000 | 1000-2000 |\n|---|---|---|---|")
        for pol in sorted(set(dp.policy)):
            m = {b: point(*cache[(pol, b, "rp3")][:2])[J["ceiling"]] for b in sorted(dp.budget.unique())}
            out.append(f"| {pol} | " + " | ".join(f"{(m[b2]-m[b1])/(b2-b1)*1e4:.3f}" for b1, b2 in ((250, 500), (500, 1000), (1000, 2000))) + " |")
    return "\n".join(out)


def order(d, pop, metric, b, ranker="rp3"):
    x = d[(d["pop"] == pop) & (d.budget == b) & (d.ranker == ranker)]
    return {p: point(*mean_M(y)[:2])[J[metric]] for p, y in x.groupby("policy")}


def tau(a, b):
    k = sorted(set(a) & set(b))
    return kendalltau([a[i] for i in k], [b[i] for i in k]).statistic if len(k) > 2 else float("nan")


if __name__ == "__main__":
    depth = sys.argv[1]
    full = load(f"ek{depth}-full")
    parts = [f"# Replay scored with evalkit, depth {depth}", tables(full, f"World: round0-pages100 fans at {depth} items, dated lists")]
    subs = [load(f"ek{depth}-sub{i}") for i in range(1, 5)]
    subs = [s for s in subs if s is not None]
    if subs:
        parts.append("\n## Order stability: Kendall tau, 50% world vs full\n\n| pop | metric | budget | taus | mean |\n|---|---|---|---|---|")
        for pop in ("person-pre", "person-post", "fans"):
            for metric in ("ceiling", "recall@100"):
                for b in (500, 1000, 2000):
                    ts = [tau(order(s, pop, metric, b), order(full, pop, metric, b)) for s in subs]
                    parts.append(f"| {pop} | {metric} | {b} | {', '.join(f'{t:.2f}' for t in ts)} | {np.nanmean(ts):.2f} |")
    parts.append("\n## Transfer: Kendall tau between populations' policy orders\n\n| metric | budget | fans vs person-pre | fans vs person-post | offworld vs person-post | ego-out vs person-post |\n|---|---|---|---|---|---|")
    for metric in ("ceiling", "recall@100"):
        for b in (500, 1000, 2000):
            o = {p: order(full, p, metric, b) for p in ("person-pre", "person-post", "fans", "offworld", "ego-out")}
            parts.append(f"| {metric} | {b} | {tau(o['fans'], o['person-pre']):.2f} | {tau(o['fans'], o['person-post']):.2f} | {tau(o['offworld'], o['person-post']):.2f} | {tau(o['ego-out'], o['person-post']):.2f} |")
    sh = load(f"ek{depth}-shuffled")
    if sh is not None:
        parts.append("\n## Chance control: rp3 on the shuffled graph (evalkit.shuffle_X) minus real, same policy and budget\n\n| pop | policy | budget | rp3 r@100 real | shuffled | shuffled - real |\n|---|---|---|---|---|---|")
        for pop in ("person-pre", "person-post", "fans"):
            for pol in sorted(set(sh.policy)):
                for b in (1000, 2000):
                    a = full[(full["pop"] == pop) & (full.policy == pol) & (full.budget == b) & (full.ranker == "rp3") & full.seed.isin(set(sh.seed))]
                    s = sh[(sh["pop"] == pop) & (sh.policy == pol) & (sh.budget == b) & (sh.ranker == "rp3")]
                    if a.empty or s.empty:
                        continue
                    ma, ms_ = mean_M(a), mean_M(s)
                    parts.append(f"| {pop} | {pol} | {b} | {point(*ma[:2])[J['recall@100']]*100:.2f} | {point(*ms_[:2])[J['recall@100']]*100:.2f} | {f(diff(ms_, ma, 'recall@100'))} |")
    if len(sys.argv) > 2:
        other = load(f"ek{sys.argv[2]}-full")
        parts.append(f"\n## Depth: {depth} vs {sys.argv[2]} items, same fans, same policy\n\n| pop | policy | budget | ceiling {depth} | ceiling {sys.argv[2]} | ratio | rp3 r@100 {depth} | rp3 r@100 {sys.argv[2]} |\n|---|---|---|---|---|---|---|---|")
        for pop in ("person-pre", "person-post", "fans"):
            for pol in ("shipped", "pages-first", "null-pages"):
                for b in (1000, 2000):
                    a = full[(full["pop"] == pop) & (full.policy == pol) & (full.budget == b) & (full.ranker == "rp3")]
                    o = other[(other["pop"] == pop) & (other.policy == pol) & (other.budget == b) & (other.ranker == "rp3")]
                    if a.empty or o.empty:
                        continue
                    pa, po = point(*mean_M(a)[:2]), point(*mean_M(o)[:2])
                    parts.append(f"| {pop} | {pol} | {b} | {pa[J['ceiling']]*100:.2f} | {po[J['ceiling']]*100:.2f} | {pa[J['ceiling']]/max(po[J['ceiling']],1e-9):.2f} | {pa[J['recall@100']]*100:.2f} | {po[J['recall@100']]*100:.2f} |")
    text = "\n".join(parts)
    open(os.path.join(OUT, f"ek{depth}-results.md"), "w").write(text)
    print(text)
