"""Why the 012 port reaches 4% of the album fan task's targets: its pool cut. For 40 validation fans, the targets in the
pool before the cut (everything the sources offer) and after it (the top 1,000 by the prior), and each feature's share
of the prior's variance in the pool."""
import sys; sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek
import lib.port012 as P
W = ek.load_world(sys.argv[1])
G = ek.as_of(W, ek.ms("2026-07-01"), "album")
cases = ek.fan_cases(W, G)[:40]
m = P.Port012(W, G, W.follows)
before = after = tot = 0; var = []
for c in cases:
    hist = [G.ent_index[e] for e in c.history]
    E, R = m._rows(c.self_row, hist, None, 10**9, [], None)
    E2, _ = m._rows(c.self_row, hist, None, P.SCORE_CANDIDATES, [], None)
    tg = {G.ent_index[t] for t in c.targets if t in G.ent_index}
    before += len(tg & set(E.tolist())); after += len(tg & set(E2.tolist())); tot += len(c.targets)
    prior = np.delete(R, 1, 1)
    var.append(np.var(prior, 0) / max(np.var(prior.sum(1)), 1e-12))
    print(len(E), "pool;", len(tg & set(E.tolist())), "targets before the cut,", len(tg & set(E2.tolist())), "after")
names = [n for n in m.names if n != "pop"]
print("targets in pool before the cut", before / tot, "after", after / tot)
print("feature variance / prior variance:", dict(zip(names, np.mean(var, 0).round(3))))
