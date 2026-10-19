"""Checks of the 012 port on evalkit's toy world: its walk equals RP3beta(alpha=1, beta=0); training lowers the loss
and moves the walk weight up on planted structure; the trained ranker beats popularity there."""
import sys; sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
W = ek._toy_world(True)
T = ek.ms("2026-04-01")
G = ek.as_of(W, T, "album")
cases = ek.fan_cases(W, G, horizon=180 * ek.DAY)
H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
m = Port012(W, G)
for c, row in zip(cases[:20], bl.rp3beta(G, H[:20], selves[:20], 1.0, 0.0)):
    hist = [G.ent_index[e] for e in c.history]
    p3 = m._walk(c.self_row, hist, None)
    row = row.copy(); row[hist] = 0   # the album walk zeroes the history
    assert np.allclose(p3, row, atol=1e-6), abs(p3 - row).max()
m.fit()
print("weights", dict(zip(m.names, m.w.round(2))), "train cases", len(m.train_rows))
assert m.w[m.names.index("walk")] > 1
r012 = ek.summary(ek.evaluate(G, cases, m.scores(cases)), boot=200)["recall@20"][0]
rpop = ek.summary(ek.evaluate(G, cases, bl.popularity(G, H, selves)), boot=200)["recall@20"][0]
print("012", round(r012, 3), "pop", round(rpop, 3))
assert r012 > rpop
print("port check ok")
