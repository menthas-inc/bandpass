"""The review set from an arm's kept tree (task 8). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 python ml/research/scenes2/test_review.py"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reviewset import make  # noqa: E402

# Two scenes (nodes 4, 5) over four leaves; 40 albums, ten a leaf; album -1 rows are singles (tracks).
parent = np.array([4, 4, 5, 5, -1, -1])
leaf = np.repeat([0, 1, 2, 3], 10)
ids = np.arange(1, 41); ids[39] = -77                     # the last row is a track bought on its own
buyers = np.arange(40, 0, -1); buyers[39] = 100          # row 0 the most bought in scene 4; the track in scene 5
person = np.array([0, 1, 2, 20, 21])                      # three in scene 4, two in scene 5
names = {f"a{i}": {"title": f"T{i}", "artist": f"B{i % 3}", "art": i} for i in range(1, 40)} | {"t77": {"title": "Single", "artist": "B0", "art": 77}}
S, key = make("demo", parent, leaf, person, [4, 5], buyers, ids, names, np.random.default_rng(0), own=2, size=6, odd=5)

rec = [n for n in S["nodes"] if n["ask"] == "recognise"]; intr = [n for n in S["nodes"] if n["ask"] == "intrusion"]
# 1. One recognise and one intrusion screen a node, recognise first.
assert [n["ask"] for n in S["nodes"]] == ["recognise", "recognise", "intrusion", "intrusion"], S["nodes"]
# 2. Recognise: up to `own` of the person's albums in the node (most bought first), then the node's most bought, `size` in all.
assert [i["key"] for i in rec[0]["items"]] == ["a1", "a2", "a4", "a5", "a6", "a7"], rec[0]["items"]
assert [i["key"] for i in rec[1]["items"]][:2] == ["a21", "a22"] and len(rec[1]["items"]) == 6
# 2b. Each recognise screen says how many of the node's albums are the person's, and how many it holds.
assert (rec[0]["mine"], rec[0]["size"], rec[1]["mine"], rec[1]["size"]) == (3, 20, 2, 20), rec[0]
# 3. Names: the node's top artists by buyers.
assert rec[0]["names"][0] == "B1", rec[0]["names"]
# 4. Intrusion: `odd` from the node, not the person's, and one from the person's other node; the key says which.
for n in intr:
    ks = [i["key"] for i in n["items"]]; odd = key[n["id"]]
    assert len(ks) == 6 and odd in ks and len(set(ks)) == 6, ks
    assert (int(odd[1:]) > 20) == n["id"].endswith("4"), (n["id"], odd)   # scene 4's odd one is from scene 5's albums, and back
    assert not {f"a{p + 1}" for p in person} & (set(ks) - {odd}), ks
# 5. A track bought on its own is a "t" key, and the answer key never reaches the set.
assert [i["key"] for i in rec[1]["items"]][2] == "t77", rec[1]["items"]
assert "odd" not in str(S) and all(set(i) - {"lead"} == {"key", "title", "artist", "art", "url"} for n in S["nodes"] for i in n["items"])
# 6. An album whose lead track is known starts there; one without has no lead. Recognise alone: no intrusion screens.
names["a1"]["track"] = 501
S2, key2 = make("demo", parent, leaf, person, [4, 5], buyers, ids, names, np.random.default_rng(0), own=2, size=6, odd=5, intrusion=False)
first = S2["nodes"][0]["items"]
assert first[0]["lead"] == 501 and "lead" not in first[1], first[:2]
assert [n["ask"] for n in S2["nodes"]] == ["recognise", "recognise"] and key2 == {}, S2["nodes"]
assert [i["key"] for i in first] == [i["key"] for i in rec[0]["items"]]      # the same screens, so answers given stay valid
assert S["name"] == "demo" and S["minutes"] >= 1
print("review: all passed")
