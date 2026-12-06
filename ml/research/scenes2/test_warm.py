"""Warm-started Leiden (experiment 2, the stability round). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 --with igraph==1.0.0 --with leidenalg==0.12.0 python ml/research/scenes2/test_warm.py"""
import os, sys
import numpy as np
import igraph as ig

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arm  # noqa: E402
import warm  # noqa: E402
from warm import leiden_warm  # noqa: E402
from metrics import best_match  # noqa: E402

# 0. Wiring: the given initial membership (not None, not the identity the library defaults to) reaches
#    leidenalg's own call, every try.
captured = []
orig = warm.la.find_partition


def fake(g, cls, weights=None, resolution_parameter=None, seed=None, initial_membership=None):
    captured.append(list(initial_membership) if initial_membership is not None else None)
    class R: membership = list(initial_membership)
    return R()


warm.la.find_partition = fake
try:
    leiden_warm(ig.Graph.Full(6), 2, initial=[0, 0, 0, 1, 1, 1], tries=1, quiet=True)
finally:
    warm.la.find_partition = orig
assert captured == [[0, 0, 0, 1, 1, 1]], captured

rng = np.random.default_rng(0)
S, N = 4, 60                                   # 4 planted scenes, 60 albums each, fully separated
n = S * N
scene = np.repeat(np.arange(S), N)
g = ig.Graph()
for s in range(S): g += ig.Graph.Full(N)
g.es["weight"] = 1.0

# 1. Warm-started from the planted scenes themselves, at the right resolution on the first try (no bisection room):
# the optimiser keeps (or stays close to) what it was handed.
warm = leiden_warm(g, S, initial=scene, tries=1)
assert np.median(best_match(scene, warm)) >= 0.9, best_match(scene, warm)

# 2. Warm-started from a bad initial partition (everyone in one cluster), the bisection still finds the planted
#    scenes: a wrong start does not strand it.
bad = np.zeros(n, np.int64)
cold_like = leiden_warm(g, S, initial=bad, quiet=True)
assert np.median(best_match(scene, cold_like)) >= 0.9, best_match(scene, cold_like)

# 3. Reaches the same place as a cold start (arm.leiden) on the same graph and target.
cold = arm.leiden(g, S, quiet=True)
assert np.median(best_match(cold, warm)) >= 0.9, best_match(cold, warm)
print("warm: all passed")
