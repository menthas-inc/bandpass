"""Self-check: rp3_two with X1 = X2 = G.X equals baselines.rp3beta(beta=0), fan and person cases."""
import sys, types; sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek, baselines as bl
src = open("research/r1/structure/run.py").read()
ns = {}
exec(src.split("def rp3_two")[0].split("SNAP =")[0] + "def rp3_two" + src.split("def rp3_two")[1].split("def recent_X")[0], ns)
W = ek._toy_world(True); G = ek.as_of(W, ek.ms("2026-04-01"), "album")
cases = ek.fan_cases(W, G, horizon=180 * ek.DAY)
H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
for a in (0.5, 1.0):
    A = ns["rp3_two"](G, H, selves, a, G.X, G.X); B = bl.rp3beta(G, H, selves, a, 0.0)
    assert np.allclose(A, B, atol=1e-6), abs(A - B).max()
    sel = [-1] * len(cases)
    assert np.allclose(ns["rp3_two"](G, H, sel, a, G.X, G.X), bl.rp3beta(G, H, sel, a, 0.0), atol=1e-6)
print("rp3_two ok")
