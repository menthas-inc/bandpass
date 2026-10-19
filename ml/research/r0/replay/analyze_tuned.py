"""H13 (prereg amendment 3): does the replay's reach gain move the tuned baselines' person recall@100?
Reads out/ek100-full-tuned-<unit>-strict.csv.gz (and the -shuffled- one) from replay_ek.py with TUNED=1 STRICT=1 UNIT=<unit>.

    ml/bin/py research/r0/replay/analyze_tuned.py album track
"""
from __future__ import annotations
import os, sys
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import lib.evalkit as ek
from analyze_ek import load, mean_M, diff, point, J, f, OUT


def origin_boot(a, b, metric, boot=2000, seed=0):
    """Cluster bootstrap over origins only (a cart is one draw), recall pooled as the mean of per-origin recall."""
    (Ma, codes, _), (Mb, _, _) = a, b
    n = int(codes.max()) + 1
    Va, Vb = ek._vals(Ma, codes, n)[:, J[metric]], ek._vals(Mb, codes, n)[:, J[metric]]
    r = np.random.default_rng(seed)
    d = [(Va[p] - Vb[p]).mean() for p in r.integers(0, n, (boot, n))]
    return np.quantile(d, 0.025), np.quantile(d, 0.975)


out = ["# H13: the replay's reach gain against tuned baselines (strict world, min_shared 9)"]
for unit in sys.argv[1:] or ["album"]:
    d = load(f"ek100-full-tuned-{unit}-strict")
    if d is None:
        continue
    out.append(f"\n## {unit}\n")
    for pop in ("person-pre", "person-post", "fans"):
        dp = d[d["pop"] == pop]
        out.append(f"\n### {pop}: {dp.groupby(['fan', 'origin']).ngroups} cases, {dp.groupby(['fan','origin','target']).ngroups} targets\n")
        out.append("| ranker | budget | shipped r@100 | pages-first r@100 | lists150 r@100 | null-pages r@100 | pages-first - shipped [evalkit] | [origins only] | lists150 - shipped | ceiling pages-first - shipped |")
        out.append("|---|---|---|---|---|---|---|---|---|---|")
        for rk in sorted(set(dp.ranker)):
            for b in (500, 1000, 2000):
                m = {p: mean_M(dp[(dp.policy == p) & (dp.budget == b) & (dp.ranker == rk)]) for p in ("shipped", "pages-first", "lists150", "null-pages")
                     if not dp[(dp.policy == p) & (dp.budget == b) & (dp.ranker == rk)].empty}
                if "shipped" not in m or "pages-first" not in m:
                    continue
                r = {p: point(*m[p][:2])[J["recall@100"]] * 100 for p in m}
                cells = [f"{r.get(p, float('nan')):.2f}" for p in ("shipped", "pages-first", "lists150", "null-pages")]
                cells.append(f(diff(m["pages-first"], m["shipped"], "recall@100")))
                if pop.startswith("person"):
                    lo, hi = origin_boot(m["pages-first"], m["shipped"], "recall@100")
                    cells.append(f"[{lo*100:.2f}, {hi*100:.2f}]")
                else:
                    cells.append("")
                cells.append(f(diff(m["lists150"], m["shipped"], "recall@100")) if "lists150" in m else "")
                cells.append(f(diff(m["pages-first"], m["shipped"], "ceiling")))
                out.append(f"| {rk} | {b} | " + " | ".join(cells) + " |")
    sh = load(f"ek100-shuffled-tuned-{unit}-strict")
    if sh is not None:
        out.append(f"\n### Chance control, {unit}: tuned RP3beta on the degree-kept shuffle vs real, shipped at 2,000 calls\n\n| pop | real r@100 | shuffled r@100 | shuffled - real |\n|---|---|---|---|")
        for pop in ("person-pre", "person-post", "fans"):
            s = sh[(sh["pop"] == pop) & (sh.budget == 2000)]
            if s.empty:
                continue
            ms_, mr = mean_M(s[s.ranker == "rp3"]), mean_M(s[s.ranker == "rp3-real"])
            out.append(f"| {pop} | {point(*mr[:2])[J['recall@100']]*100:.2f} | {point(*ms_[:2])[J['recall@100']]*100:.2f} | {f(diff(ms_, mr, 'recall@100'))} |")
text = "\n".join(out)
open(os.path.join(OUT, "tuned-results.md"), "w").write(text + "\n")
print(text)
