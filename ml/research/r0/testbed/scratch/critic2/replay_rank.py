"""Critic 2: does the page upgrade move the person's ranking, not only the ceiling? Replays replay2's edge swap
(0 / 500 / 1,000 of the pages100 fans upgraded, random seed 0) under strict admissibility and scores the person's
pre-ship album origins with the frozen rankers. Paired across levels (same origins, same targets). 0 calls."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import load_export

W = ek.load_world(sys.argv[1])
x = load_export()
p20 = pd.DataFrame([(int(r.fan_id), r.key, ek._month_end(r.month), "p20") for r in x.edges.itertuples() if r.fan_id in W.pages100 and r.month == r.month and r.month],
                   columns=["fan", "key", "t", "src"])
E = pd.concat([W.edges, p20], ignore_index=True)
P100 = np.array(sorted(W.pages100))
order = np.random.default_rng(0).permutation(P100)
unit = sys.argv[2] if len(sys.argv) > 2 else "album"
RANK = {"pop|w=60": lambda G, H: bl.popularity(G, H, [-1], 60), "pop|w=120": lambda G, H: bl.popularity(G, H, [-1], 120),
        "pop|w=365": lambda G, H: bl.popularity(G, H, [-1], 365), "pop|w=None": lambda G, H: bl.popularity(G, H, [-1], None),
        "rp3|a=0.5,b=0.0": lambda G, H: bl.rp3beta(G, H, [-1], 0.5, 0.0), "rp3|a=0.75,b=0.0": lambda G, H: bl.rp3beta(G, H, [-1], 0.75, 0.0)}
rows = {}
for n in (0, 500, 1000):
    chosen = set(order[:n])
    keep = ~((E.src == "p100") & ~E.fan.isin(chosen)) & ~((E.src == "p20") & E.fan.isin(chosen))
    out = {k: [] for k in RANK}
    for G, c in ek.person_cases(W, unit, post_ship=False, edges=E[keep], strict=True):
        H = G.hist([c.history])
        for k, f in RANK.items():
            out[k].append(ek.evaluate(G, [c], f(G, H), k))
    for k in RANK:
        rows[(n, k)] = pd.concat(out[k])
    print(f"level {n} done", file=sys.stderr, flush=True)

print(f"## {unit}, person pre-ship, strict, random seed 0\n")
print("| ranker | level | R@20 | R@100 | AUC | ceiling | reached |\n|---|---|---|---|---|---|---|")
for (n, k), r in rows.items():
    s = ek.summary(r, boot=500)
    print(f"| {k} | {n} | " + " | ".join(f"{100 * s[m][0]:.2f}" for m in ("recall@20", "recall@100", "auc", "ceiling", "reached")) + " |")
print("\nPaired, level 1000 minus level 0 (same targets):\n\n| ranker | R@20 | R@100 | AUC |\n|---|---|---|---|")
for k in RANK:
    cells = []
    for m in ("recall@20", "recall@100", "auc"):
        d = ek.paired(rows[(1000, k)], rows[(0, k)], m, boot=1000)
        cells.append(f"{100 * d[0]:+.2f} [{100 * d[1]:+.2f}, {100 * d[2]:+.2f}]")
    print(f"| {k} | " + " | ".join(cells) + " |")
print("\nPaired, best co-purchase minus best popularity, per level:\n\n| level | rp3(0.5,0) - pop120 R@100 | rp3(0.5,0) - pop365 AUC |\n|---|---|---|")
for n in (0, 500, 1000):
    a = ek.paired(rows[(n, "rp3|a=0.5,b=0.0")], rows[(n, "pop|w=120")], "recall@100", boot=1000)
    b = ek.paired(rows[(n, "rp3|a=0.5,b=0.0")], rows[(n, "pop|w=365")], "auc", boot=1000)
    print(f"| {n} | {100*a[0]:+.2f} [{100*a[1]:+.2f}, {100*a[2]:+.2f}] | {100*b[0]:+.2f} [{100*b[1]:+.2f}, {100*b[2]:+.2f}] |")
