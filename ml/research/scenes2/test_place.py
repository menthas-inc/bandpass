"""Freeze-and-place (task 1; LOG.md "the round opens" background, the person's placement rule). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 python ml/research/scenes2/test_place.py"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import place, measure  # noqa: E402

# 1. The placement rule on 8 placed albums (sub-leaves 0: 0-3, 1: 4-7) and one unplaced (8), with another graph's
#    neighbour rows (-1 padded):
frozen = np.array([0, 0, 0, 0, 1, 1, 1, 1, -1])
nbr = np.array([[1, 2, 3], [0, 2, -1], [0, 4, 5], [4, 5, 6], [5, 6, 7], [4, 6, 7], [4, 5, 7], [4, 5, 6], [0, 1, 4]])
out, moved = place(frozen, nbr)
# album 0: all three neighbours in its own leaf 0 -> stays.
assert out[0] == 0
# album 1: its two valid neighbours (one is padding) are both in its own leaf 0 -> stays, padding ignored.
assert out[1] == 0
# album 2: 2 of 3 neighbours (exactly the margin, 2/3) sit in leaf 1, a different leaf from its own 0 -> moves.
assert out[2] == 1
# album 3: all neighbours in leaf 1 -> moves.
assert out[3] == 1
# albums 4-7: each mostly among its own leaf 1's other members -> stay.
assert list(out[4:8]) == [1, 1, 1, 1]
# album 8: unplaced, 2 of 3 neighbours in leaf 0 -> joins leaf 0 (no margin needed to join, only to move once placed).
assert out[8] == 0
assert moved == 3, moved           # albums 2, 3 and 8

# 2. Below the margin, a placed album stays even though another leaf is its single largest group: three leaves of
#    two albums each, album 3 (leaf 1) has one neighbour in leaf 0, one in its own leaf 1, two in leaf 2 (top, but
#    only half) -> stays. Every other album's only neighbour is its own leaf-mate -> stays trivially.
frozen2 = np.array([0, 0, 1, 1, 2, 2])
nbr2 = np.array([[1, -1, -1, -1], [0, -1, -1, -1], [3, -1, -1, -1], [0, 2, 4, 5], [5, -1, -1, -1], [4, -1, -1, -1]])
out2, moved2 = place(frozen2, nbr2)
assert out2[3] == 1 and moved2 == 0, (out2, moved2)
# a margin loose enough for a half-share (0.5) moves it to the leaf its neighbours mostly sit in (leaf 2).
out3, moved3 = place(frozen2, nbr2, margin=0.5)
assert out3[3] == 2 and moved3 == 1, (out3, moved3)

# 3. `measure` reproduces arm.run's own numbers for a tree it did not build itself (sanity: same arithmetic).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tempfile
import arm  # noqa: E402

rng = np.random.default_rng(0)
G, S, N = 2, 2, 60
n = G * S * N
scene = np.repeat(np.arange(G * S), N)


def knn(k=10):
    nbr = np.empty((n, k), np.int32); w = np.empty((n, k), np.float32)
    for i in range(n):
        same = np.flatnonzero(scene == scene[i])
        pick = rng.choice(same[same != i], k, replace=False)
        nbr[i] = pick; w[i] = 0.9
    return nbr, w


d, out_dir = tempfile.mkdtemp(), tempfile.mkdtemp()
nbr_, w_ = knn()
np.savez(os.path.join(d, "graph-co.npz"), nbr=nbr_, w=w_)
buyers = np.full(n, 10)
np.savez(os.path.join(d, "albums.npz"), id=np.arange(n) + 1000, band=np.arange(n) // 3, buyers=buyers)
hist, fut = [], []
for f in range(100):
    s = f % (G * S); home = np.flatnonzero(scene == s)
    hist.append(rng.choice(home, 15)); fut.append(rng.choice(home, 3))
ptr = lambda xs: np.concatenate([[0], np.cumsum([len(x) for x in xs])])
person = rng.choice(np.flatnonzero(scene == 0), 20)
fz = {"hist_ptr": ptr(hist), "hist": np.concatenate(hist), "fut_ptr": ptr(fut), "fut": np.concatenate(fut), "person": person}
np.savez(os.path.join(d, "fans-a.npz"), **fz)

cfg = {"graph": "co", "k": 10, "leaves": 4, "tree": "linkage"}
r = arm.run(cfg, d, out_dir, sample="a", rules={"min_leaves": 2, "largest": 1.0, "blobs": 1.0})
t = np.load(os.path.join(out_dir, arm.key(cfg, "a"), "tree.npz"))
got = measure(t["parent"], t["leaf"], buyers, fz, k=10)
assert math.isclose(got["lift"], r["lift"], rel_tol=1e-9), (got["lift"], r["lift"])
assert math.isclose(got["cut_size"], r["cut_size"], rel_tol=1e-9), (got["cut_size"], r["cut_size"])
assert got["person"]["nodes"] == r["person"]["nodes"], (got["person"], r["person"])

# 4. `measure` on a worse tree (every album in one leaf: no scene information at all) scores lower.
flat_leaf = np.zeros(n, np.int64)
worse = measure(np.array([-1]), flat_leaf, buyers, fz, k=10)
assert worse["lift"] < got["lift"], (worse["lift"], got["lift"])
print("place: all passed")
