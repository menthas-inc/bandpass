"""The cut (task 1): a fan's ten as a cut of the scene tree.
Run: uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 python ml/research/scenes2/test_cut.py"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cut import Tree, cut, cut_share, assign, own_count  # noqa: E402

# Leaves 0..7. Jazz (8) holds leaves 0, 1. Electronic (11) holds dub techno (9: leaves 2, 3) and bass (10: leaves 4, 5).
# Pop (12) holds leaves 6, 7. Root 13 above all three genres.
#   leaf:   0  1  2  3  4  5  6  7 | 8  9 10 11 12 13
PARENT = [8, 8, 9, 9, 10, 10, 12, 12, 13, 11, 11, 13, 13, -1]
POP = np.array([100, 100, 100, 100, 100, 100, 200, 200])   # everyone's purchases per leaf
T = Tree(np.array(PARENT), POP)


def fan(**by_leaf):
    c = np.zeros(8, dtype=np.int64)
    for k, v in by_leaf.items(): c[int(k[1:])] = v
    return c


# 1. Four jazz albums, spread as everyone's are, and 600 electronic ones, nearly all in one dub techno leaf and one bass
#    leaf: jazz stays whole, electronic is split down to where the fan is specific.
f = fan(l0=2, l1=2, l2=480, l3=10, l4=100, l5=10)
c = cut(T, f, k=10)
assert 8 in c, c                       # "Jazz", whole
assert 11 not in c and 2 in c and 4 in c, c   # electronic split to the leaves the fan lives in
assert all(T.count(f, n) > 0 for n in c), c   # no node of the fan's with none of their purchases

# 2. A fan whose purchases follow everyone's inside every node gets no split below the top.
g = fan(l0=10, l1=10, l2=10, l3=10, l4=10, l5=10, l6=20, l7=20)
assert sorted(cut(T, g, k=10)) == [8, 11, 12], cut(T, g, k=10)

# 3. Too few purchases to pass the test: no split, however skewed.
h = fan(l2=3)
assert cut(T, h, k=10) == [11], cut(T, h, k=10)

# 4. Never more than k: with k = 2 the fan of case 1 keeps two nodes, its largest first.
c2 = cut(T, f, k=2)
assert len(c2) <= 2 and c2[0] == 11, c2

# 5. A split that would pass k splits partly: the fan's biggest child comes out, the parent stays as "the rest of it".
c3 = cut(T, f, k=3)
assert len(c3) == 3 and 8 in c3, c3
assert assign(T, c3, 3) in c3          # every leaf the fan touches maps to one of their nodes, or to nothing

# 6. assign: a leaf maps to its nearest ancestor in the cut, and to None outside it.
assert assign(T, [8, 9, 10], 1) == 8 and assign(T, [8, 9, 10], 3) == 9 and assign(T, [8, 9, 10], 6) is None
assert assign(T, [11, 2], 2) == 2 and assign(T, [11, 2], 3) == 11   # a split-out child wins over the rest of its parent

# 7. The fan's largest node comes first.
assert T.count(f, c[0]) == max(T.count(f, n) for n in c), c
# 8. cut_share (the person's rule, 2026-12-05): a node splits only where its second-largest part holds at least `share`
#    of the fan's purchases in it; 80/20 stays whole. Electronic in case 1 is 490 dub techno to 110 bass (18%): whole at
#    30%, split at 15%; dub techno below is 480 to 10 and stays whole either way.
assert sorted(cut_share(T, f, share=0.3)) == [8, 11], cut_share(T, f, share=0.3)
assert sorted(cut_share(T, f, share=0.15)) == [8, 9, 10], cut_share(T, f, share=0.15)
assert sorted(cut_share(T, fan(l2=100, l4=100), share=0.3)) == [2, 4]           # 50/50: two scenes, each down to the leaf it is all in
assert cut_share(T, fan(l2=80, l4=20), share=0.3) == [11]                         # 80/20: one
assert cut_share(T, fan(l2=2, l4=2), share=0.3) == [11]                           # too few to split at all
# ... jazz at 40/35 splits; electronic's 25, all in leaf 2, moves down to it.
q2 = cut_share(T, fan(l0=40, l1=35, l2=25), share=0.3)
assert sorted(q2) == [0, 1, 2], q2
# ... a node whose purchases all sit in one child moves down to it (nothing lost), at the same minimum count.
assert cut_share(T, fan(l2=100), share=0.3) == [2], cut_share(T, fan(l2=100), share=0.3)
assert cut_share(T, fan(l2=3), share=0.3) == [11]
# ... never more than k, the fan's largest first; every node holds some of their purchases.
assert cut_share(T, f, share=0.15, k=2) == [9, 10], cut_share(T, f, share=0.15, k=2)
assert all(T.count(f, n) > 0 for n in cut_share(T, f, share=0.15))
# 9. Two levels of "the rest of it": scene 6 holds 5 (leaves 0, 1, 2) and leaves 3, 4. A fan at 40/40/10 in 5, 50 in
#    3 and 10 in 4 splits 6 into 5 and 3 (6 keeps leaf 4's 10), then 5 into 0 and 1 (5 keeps leaf 2's 10). Each node's
#    own count is what no node of the cut below it holds, counted once.
T9 = Tree(np.array([5, 5, 5, 6, 6, 6, 7, -1]), np.full(5, 100))
f9 = np.array([40, 40, 10, 50, 10])
c9 = [0, 1, 3, 5, 6]
assert sorted(cut_share(T9, f9, share=0.3)) == [0, 1, 2, 3, 4]      # (and the rests, each all in one leaf, move down to it)
tot9 = T9.totals(f9.astype(float))
assert [own_count(T9, tot9, c9, n) for n in (6, 5, 3, 0, 1)] == [10, 10, 50, 40, 40], [own_count(T9, tot9, c9, n) for n in (6, 5)]
print("cut: all passed")
