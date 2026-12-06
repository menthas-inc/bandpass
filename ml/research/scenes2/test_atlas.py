"""Summaries of every node of the atlas, for naming (2026-12-05). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 python ml/research/scenes2/test_atlas.py"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas import under, summarise  # noqa: E402

# Four sub-leaves (0..3) under two leaves (4: 0, 1; 5: 2, 3), one family above both (6).
parent = np.array([4, 4, 5, 5, 6, 6, -1])
M = under(parent, 4)
# 1. Each node holds the sub-leaves below it, itself included when it is one.
assert M.shape == (7, 4) and M[4].toarray().ravel().tolist() == [1, 1, 0, 0] and M[6].sum() == 4 and M[2].toarray().ravel().tolist() == [0, 0, 1, 0]

# Eight albums, two a sub-leaf; one unplaced. Artists: A, A, B, B | C, C, D, E (by album). Tags by album.
fine = np.array([0, 0, 1, 1, 2, 2, 3, 3, -1])
buyers = np.array([50, 40, 30, 20, 10, 9, 8, 7, 100])
artist = np.array(["A", "A", "B", "B", "C", "C", "D", "E", "Z"], dtype=object)
title = np.array([f"t{i}" for i in range(9)], dtype=object)
tags = [(0, "dub", False), (1, "dub", False), (2, "dub", False), (4, "acid", False), (5, "acid", False), (6, "acid", False), (0, "berlin", True), (4, "detroit", True)]
S = summarise(M, fine, buyers, artist, title, tags, top=2)
# 2. A leaf's albums and artists are its sub-leaves', artists ranked by their buyers.
assert S[4]["albums"] == 4 and S[4]["artists"] == ["A", "B"] and S[6]["albums"] == 8, S[4]
# 3. Its top albums are its most bought, wherever they sit below it.
assert S[6]["top"] == ["A - t0", "A - t1"] and S[5]["top"] == ["C - t4", "C - t5"], S[5]
# 4. Tags: the share of the node's tagged albums, and times over the whole atlas's rate; places apart.
assert S[4]["tags"]["dub"] == [1.0, 2.0] and "acid" not in S[4]["tags"] and S[4]["places"] == {"berlin": 0.33}, S[4]
assert S[5]["tags"]["acid"] == [1.0, 2.0], S[5]
# 5. The unplaced album counts nowhere.
assert "Z" not in S[6]["artists"]
print("atlas: all passed")
