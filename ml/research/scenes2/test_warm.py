"""Warm-started Leiden (experiment 2, the stability round). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 --with igraph==1.0.0 --with leidenalg==0.12.0 python ml/research/scenes2/test_warm.py"""
import json, os, sys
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
warm_out = leiden_warm(g, S, initial=scene, tries=1)
assert np.median(best_match(scene, warm_out)) >= 0.9, best_match(scene, warm_out)

# 2. Warm-started from a bad initial partition (everyone in one cluster), the bisection still finds the planted
#    scenes: a wrong start does not strand it.
bad = np.zeros(n, np.int64)
cold_like = leiden_warm(g, S, initial=bad, quiet=True)
assert np.median(best_match(scene, cold_like)) >= 0.9, best_match(scene, cold_like)

# 3. Reaches the same place as a cold start (arm.leiden) on the same graph and target.
cold = arm.leiden(g, S, quiet=True)
assert np.median(best_match(cold, warm_out)) >= 0.9, best_match(cold, warm_out)

# 4. `two_stage`, warm-started from the planted scenes, builds a two-stage tree over a real album graph (not the
# bare clique graph above): the same genre/scene structure test_arm.py uses, with one album unplaced.
import os as _os  # noqa: E402
import tempfile
from warm import two_stage  # noqa: E402

rng = np.random.default_rng(1)
G2, S2, N2 = 2, 2, 60
n2 = G2 * S2 * N2
scene2 = np.repeat(np.arange(G2 * S2), N2)


def knn2(k=15):
    nbr = np.empty((n2, k), np.int32); w = np.empty((n2, k), np.float32)
    for i in range(n2):
        same = np.flatnonzero(scene2 == scene2[i])
        nbr[i] = rng.choice(same[same != i], k, replace=False); w[i] = 0.9
    return nbr, w


d2 = tempfile.mkdtemp()
nbr2_, w2_ = knn2()
# one album with no edges at all: unplaced in both the cold and the warm build.
nbr2_ = np.vstack([nbr2_, np.full((1, nbr2_.shape[1]), -1, np.int32)]); w2_ = np.vstack([w2_, np.zeros((1, w2_.shape[1]), np.float32)])
np.savez(_os.path.join(d2, "graph-co.npz"), nbr=nbr2_, w=w2_)
buyers2 = np.full(n2 + 1, 10)
np.savez(_os.path.join(d2, "albums.npz"), id=np.arange(n2 + 1) + 1000, band=np.arange(n2 + 1) // 3, buyers=buyers2)

cfg2 = {"graph": "co", "k": 15, "leaves": 4, "tree": "linkage", "sub": 20}
cold_leaf_raw = arm.leiden(arm.album_graph(d2, "co", 15), 4, quiet=True)      # the "frozen" atlas's own leaves

# 4a. Wiring: two_stage hands its own `initial_leaf` (not some other array) to leiden_warm, with the arm's target.
calls = []
orig_warm = warm.leiden_warm


def spy(g, target, initial, **kw):
    calls.append((target, list(initial)))
    return orig_warm(g, target, initial, **kw)


warm.leiden_warm = spy
try:
    two_stage(cfg2, d2, initial_leaf=cold_leaf_raw)
finally:
    warm.leiden_warm = orig_warm
assert calls == [(4, cold_leaf_raw.tolist())], calls

parent2, fine2, unplaced2 = two_stage(cfg2, d2, initial_leaf=cold_leaf_raw)
assert unplaced2 == 1 and fine2[n2] == -1, (unplaced2, fine2[n2])
# sub-leaves nest inside the leaves, so each should sit wholly inside one scene (purity), not match it one for one.
truth = np.r_[scene2, -1]; placed_mask = fine2 >= 0; labels, truths = fine2[placed_mask], truth[placed_mask]
purity = sum(np.unique(truths[labels == lbl], return_counts=True)[1].max() for lbl in np.unique(labels)) / placed_mask.sum()
assert purity >= 0.9, purity

# 5. two_stage runs as its own process (Modal's heartbeat cannot get through while Leiden holds the interpreter:
# warm_two_stage was killed for it, 2026-12-05), leaving the same tree on disk for the parent to read.
import subprocess  # noqa: E402

initial_path = _os.path.join(d2, "initial.npy"); np.save(initial_path, cold_leaf_raw)
out3 = tempfile.mkdtemp()
subprocess.run([sys.executable, warm.__file__, json.dumps(cfg2), d2, out3, initial_path], check=True, capture_output=True)
t3 = np.load(_os.path.join(out3, "tree.npz")); r3 = json.load(open(_os.path.join(out3, "result.json")))
assert r3["unplaced"] == unplaced2 and np.array_equal(t3["leaf"], fine2) and np.array_equal(t3["parent"], parent2), r3
print("warm: all passed")
