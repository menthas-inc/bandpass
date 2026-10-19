"""What the 100-item pages bought: the person's reach ceiling with 0, 250, 500 and 1,000 of the round0-pages100 fans
upgraded from their 20-item page (the export's, month-dated) to their 100-item page (exact dates), nested random
subsets, 5 seeds. One call per fan, so the slope is ceiling points per call. Replay by construction: every answer is
cached; nothing is fetched.

    ml/bin/py research/r0/testbed/ceiling_gain.py data/snapshots/<snap>.db > research/r0/testbed/out/ceiling_gain.md
"""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import load_export

W = ek.load_world(sys.argv[1])
x = load_export()
p20 = pd.DataFrame([(int(r.fan_id), r.key, ek._month_end(r.month), "p20") for r in x.edges.itertuples() if r.fan_id in W.pages100 and r.month == r.month and r.month],
                   columns=["fan", "key", "t", "src"])
base = W.edges[W.edges.src != "p100"]
up = W.edges[W.edges.src == "p100"]
fans = np.array(sorted(W.pages100))
LEVELS = (0, 250, 500, 1000)
res = []
for seed in range(5):
    order = np.random.default_rng(seed).permutation(fans)
    for n in LEVELS:
        if seed and n in (0, 1000):
            continue  # the same world for every seed
        chosen = set(order[:n])
        e = pd.concat([base, up[up.fan.isin(chosen)], p20[~p20.fan.isin(chosen)]], ignore_index=True)
        for unit in ek.UNITS:
            for G, c in ek.person_cases(W, unit, edges=e):
                inu = sum(t in G.ent_index for t in c.targets)
                res.append((seed, n, unit, c.origin, c.tag, len(c.targets), inu))
d = pd.DataFrame(res, columns=["seed", "fans", "unit", "origin", "tag", "targets", "in_universe"])
d["ceiling"] = d.in_universe / d.targets
print("# Reach ceiling of the person's holdout against how many fans have 100-item pages\n")
print("Macro mean over origins of the share of targets in the as-of universe (%); mean over 5 nested random orders.\n")
print("| Unit | Tag | " + " | ".join(f"{n} fans" for n in LEVELS) + " | Points per 100 calls (0 to 1,000) |")
print("|---|---|" + "---|" * (len(LEVELS) + 1))
for u in ek.UNITS:
    for tag in ("pre", "post"):
        g = d[(d.unit == u) & (d.tag == tag)]
        m = g.groupby(["fans", "seed"]).ceiling.mean().groupby("fans").mean()
        print(f"| {u} | {tag} | " + " | ".join(f"{100 * m.get(n, np.nan):.1f}" for n in LEVELS) + f" | {100 * (m[1000] - m[0]) / 10:.2f} |")
