"""Quarterly origins (round 0) against cart origins on the pinned snapshot: same rankers, pre-ship, every unit."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
s_ = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
print("| unit | origins | cases | targets | pop w=60 R@100 | pop w=365 R@100 | ceiling | median days origin->purchase |\n|---|---|---|---|---|---|---|---|")
for unit in ek.UNITS:
    for name, orig in (("quarterly 2024-01..2026-07", None), ("carts since 2024", cart_origins(W.owned, "2024-01-01"))):
        rows = {60: [], 365: []}
        lag = []
        for G, c in ek.person_cases(W, unit, origins=orig, post_ship=False):
            H = G.hist([c.history])
            for w in rows:
                rows[w].append(ek.evaluate(G, [c], bl.popularity(G, H, [-1], w)))
            to = ek.unit_of(W, unit)
            lag += [(at - c.origin) / ek.DAY for k, at in W.owned.items() if at >= c.origin and to(k) in set(c.targets)]
        a, b = ek.summary(pd.concat(rows[60])), ek.summary(pd.concat(rows[365]))
        print(f"| {unit} | {name} | {a['cases']} | {a['targets']} | {s_(a['recall@100'])} | {s_(b['recall@100'])} | {s_(a['ceiling'])} | {pd.Series(lag).median():.0f} |")
