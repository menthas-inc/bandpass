"""The round's automatic measures (task 2). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 python ml/research/scenes2/test_metrics.py"""
import math, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cut import Tree  # noqa: E402
from metrics import lift, blob_share, blob_albums, largest_share, best_match, kept, stability  # noqa: E402

# Two top scenes (4, 5) over four leaves; everyone's purchases spread evenly.
T = Tree(np.array([4, 4, 5, 5, -1, -1]), np.array([100, 100, 100, 100]))

# 1. Lift: a fan whose ten is {leaf 0} and who buys there next gets log(P_fan / P_pop) per purchase.
hist = np.array([9, 0, 0, 0])
got = lift(T, [0], hist, np.array([0, 0]), a=1.0)
p_pop = 0.25; p_fan = (9 + 1.0 * p_pop) / (9 + 1.0)
assert math.isclose(got, math.log(p_fan / p_pop), rel_tol=1e-9), got
# ... and a purchase outside the ten counts against: the rest is likelier for everyone than for this fan.
out = lift(T, [0], hist, np.array([3]), a=1.0)
assert math.isclose(out, math.log(((0 + 0.75) / 10) / 0.75), rel_tol=1e-9) and out < 0, out
# A cut that holds everything says nothing: lift 0.
assert math.isclose(lift(T, [4, 5], np.array([5, 5, 5, 5]), np.array([0, 2]), a=1.0), 0.0, abs_tol=1e-12)

# 2. Band blobs: the share of leaves (of at least `least` albums) whose one band holds over half.
leaf = np.array([0, 0, 0, 0, 1, 1, 1, 1, 2, 2])
band = np.array([7, 7, 7, 8, 1, 2, 3, 4, 9, 9])
assert blob_share(leaf, band, least=4) == 0.5            # leaf 0 is one band's (3 of 4); leaf 1 is not; leaf 2 is too small to count
# ... and by albums: the share of all albums that sit in such a leaf (leaf 0's 4 of 10). Many small one-band leaves
# hold few albums; the first real arm had 41% of its leaves so and few of its albums.
assert blob_albums(leaf, band, least=4) == 0.4

# 3. The largest leaf's share of albums.
assert largest_share(leaf) == 0.4

# 4. Best-match Jaccard per cluster of a, against b.
a = np.array([0, 0, 0, 1, 1, 1])
b = np.array([5, 5, 5, 5, 6, 6])
m = best_match(a, b)
assert np.allclose(m, [3 / 4, 2 / 3]), m                  # cluster 0 best meets 5 (3 of 4), cluster 1 best meets 6 (2 of 3)
assert np.allclose(best_match(a, a), [1, 1])
# -1 is "in no node" and is never a cluster.
assert np.allclose(best_match(np.array([0, 0, -1]), np.array([3, 3, 3])), [2 / 3])

# 5. How many of a fan's nodes stay the same node (best-match Jaccard at least 0.75) under another tree.
assert kept(a, b, 0.75) == 1 and kept(a, a, 0.75) == 2
# 6. Two arms' trees compared: leaves by best match, and the person's nodes as album sets. Same tree, one album moved
# from leaf 3 to leaf 0, and album 8 (unplaced in a) placed in leaf 1 in b, so it counts against: leaves 2/3, 2/3, 1,
# 1/2; the person's nodes 4 and 5 meet theirs at 4/6 and 3/4.
P = np.array([4, 4, 5, 5, -1, -1])
la, lb = np.array([0, 0, 1, 1, 2, 2, 3, 3, -1]), np.array([0, 0, 1, 1, 2, 2, 3, 0, 1])
st = stability(P, la, [4, 5], P, lb, [4, 5])
assert np.allclose(st["person"], [4 / 6, 0.75], atol=1e-3) and st["person_kept"] == 1 and st["person_half"] == 2, st
assert math.isclose(st["leaves_median"], 2 / 3) and st["leaves_kept"] == 0.25, st
print("metrics: all passed")
