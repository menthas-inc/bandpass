"""How many buyer-list calls does it take to find the high-overlap fans? Lists are fully cached for the person's items (round0-buyers,
dated), so this replay is uncensored. For k lists read (newest purchases first, as shipped, or in random order), rank all buyers by
overlap counted on those k lists and measure recall of the fans whose overlap on all lists is >= 5 (the band where page value
plateaus, pagevalue-dose). As of a cutoff T: only items bought before T, memberships before T.
ml/bin/py research/r0/replay/listcurve.py   (SNAP=...)"""
import os, sys, random
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from collections import Counter
import snapworld, run, sim
from lib.bpdata import load_export

x = load_export()
W = snapworld.world_from_snapshot(os.environ.get("SNAP"), 100, x)
for label, T in (("now", 10**15), ("2025-07-01", run.ms(2025, 7))):
    seeds = [k for k, t in sorted(W.owned, key=lambda z: -z[1]) if t < T and k in W.lists]
    mem = {k: [f for f, m in W.lists[k] if m is None or m < T] for k in seeds}
    full = Counter(f for k in seeds for f in mem[k])
    target = {f for f, s in full.items() if s >= 5}
    print(f"\n{label}: {len(seeds)} seed lists, {sum(W.list_cost(k) for k in seeds)} calls for all, {len(full)} buyers, {len(target)} with overlap >= 5")
    print("| order | lists read | calls | buyers seen | top-N by partial overlap (N = |target|): recall of overlap>=5 | candidates with partial overlap>=2 | their recall | their precision |")
    print("|---|---|---|---|---|---|---|---|")
    for order in ("newest", "random"):
        seq = seeds if order == "newest" else random.Random(0).sample(seeds, len(seeds))
        for k in (25, 50, 100, 200, 400, 800, len(seq)):
            k = min(k, len(seq))
            part = Counter(f for s in seq[:k] for f in mem[s])
            top = {f for f, _ in sorted(part.items(), key=lambda z: (-z[1], sim.h(f"t:{z[0]}")))[:len(target)]}
            c2 = {f for f, s in part.items() if s >= 2}
            print(f"| {order} | {k} | {sum(W.list_cost(s) for s in seq[:k])} | {len(part)} | {len(top & target) / max(1, len(target)):.2f} | {len(c2)} | {len(c2 & target) / max(1, len(target)):.2f} | {len(c2 & target) / max(1, len(c2)):.2f} |")
