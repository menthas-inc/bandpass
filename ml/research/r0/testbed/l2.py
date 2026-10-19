"""L2 (prereg addendum 5) as a 0-call PoC on the current snapshot: labels ranked over real-label entities only
(band-fallback entities never candidates), RP3beta(0.5, 0) against popularity frozen per metric, T1, T2, T3 and the
person's pre-ship origins.

    ml/bin/py research/r0/testbed/l2.py data/snapshots/crawl-20261017T154616.db > research/r0/testbed/l2.md
"""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek, baselines as bl

W = ek.load_world(sys.argv[1])
POPS = {"recall@20": 365, "recall@100": 120, "auc": 730}
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"


def run(G, cases):
    G.excluded = set(G.excluded) | {j for j, e in enumerate(G.ents) if not e.startswith("l")}
    cases = [ek.Case(x.fan, x.history, [t for t in x.targets if t.startswith("l")], x.self_row, x.origin, x.tag) for x in cases]
    cases = [x for x in cases if x.targets]
    H, selves = G.hist([x.history for x in cases]), [x.self_row for x in cases]
    out = {"rp3": ek.evaluate(G, cases, bl.rp3beta(G, H, selves, 0.5, 0.0), "rp3")}
    for m, w in POPS.items():
        out[m] = ek.evaluate(G, cases, bl.popularity(G, H, selves, w), f"pop|w={w}")
    return out


print("| Set | Cases | Targets | RP3 R@20 / R@100 / AUC | R@20 vs pop 365d | R@100 vs pop 120d | AUC vs pop 730d |\n|---|---|---|---|---|---|---|")
sets = {}
for tag, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
    G = ek.as_of(W, ek.ms(T), "label")
    sets[tag] = run(G, ek.fan_cases(W, G))
parts = [run(G, [x]) for G, x in ek.person_cases(W, "label", post_ship=False) if any(t.startswith("l") for t in x.targets)]
sets["person pre"] = {k: pd.concat([p[k] for p in parts]) for k in parts[0]}
for tag, r in sets.items():
    s = ek.summary(r["rp3"], 500)
    print(f"| {tag} | {s['cases']} | {s['targets']} | {100 * s['recall@20'][0]:.2f} / {100 * s['recall@100'][0]:.2f} / {100 * s['auc'][0]:.1f} | "
          + " | ".join(c(ek.paired(r["rp3"], r[m], m)) for m in POPS) + " |")
