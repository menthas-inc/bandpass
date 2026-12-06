"""The arm runner (task 3) on a planted graph. Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 --with scipy==1.18.1 --with igraph==1.0.0 --with leidenalg==0.12.0 python ml/research/scenes2/test_arm.py"""
import json, os, sys, tempfile, time
import numpy as np
import igraph as ig

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arm  # noqa: E402
from metrics import best_match  # noqa: E402

rng = np.random.default_rng(0)
G, S, N = 3, 2, 150                          # 3 genres, 2 scenes each, 150 albums a scene
n = G * S * N
scene = np.repeat(np.arange(G * S), N); genre = scene // S


def knn(k=20):
    """Each album's k nearest: mostly its scene, some its genre, a few anywhere."""
    nbr = np.empty((n, k), np.int32); w = np.empty((n, k), np.float32)
    for i in range(n):
        same = np.flatnonzero(scene == scene[i]); gen = np.flatnonzero((genre == genre[i]) & (scene != scene[i])); anyw = np.arange(n)
        pick = np.concatenate([rng.choice(same[same != i], 14, replace=False), rng.choice(gen, 5, replace=False), rng.choice(anyw[anyw != i], 1)])
        nbr[i] = pick; w[i] = np.concatenate([np.full(14, 0.9), np.full(5, 0.5), np.full(1, 0.1)])
    return nbr, w


d = tempfile.mkdtemp(); out = tempfile.mkdtemp()
nbr, w = knn()
np.savez(os.path.join(d, "graph-co.npz"), nbr=nbr, w=w)
np.savez(os.path.join(d, "albums.npz"), id=np.arange(n) + 1000, band=np.arange(n) // 3, buyers=np.full(n, 10))
# Fans: each lives in one scene (history and future), a few strays elsewhere; the person lives in scenes 0 and 3.
hist, fut = [], []
for f in range(300):
    s = f % (G * S); home = np.flatnonzero(scene == s)
    hist.append(np.concatenate([rng.choice(home, 20), rng.choice(n, 2)])); fut.append(rng.choice(home, 3))
ptr = lambda xs: np.concatenate([[0], np.cumsum([len(x) for x in xs])])
person = np.concatenate([rng.choice(np.flatnonzero(scene == 0), 60), rng.choice(np.flatnonzero(scene == 3), 30)])
np.savez(os.path.join(d, "fans-a.npz"), hist_ptr=ptr(hist), hist=np.concatenate(hist), fut_ptr=ptr(fut), fut=np.concatenate(fut), person=person)

cfg = {"graph": "co", "k": 20, "leaves": 6, "tree": "leiden"}
RULES = {"min_leaves": 3, "largest": 0.5, "blobs": 0.1}     # the real rules are for a catalogue, not 900 albums
t0 = time.time(); r = arm.run(cfg, d, out, sample="a", rules=RULES)
leaf = np.load(os.path.join(out, arm.key(cfg, "a"), "tree.npz"))["leaf"]

# 1. The leaves find the planted scenes.
assert np.median(best_match(scene, leaf)) >= 0.9, best_match(scene, leaf)
# 2. The tree joins scenes of a genre: the person's two scenes are in different genres, so their cut keeps them apart.
assert r["leaves"] >= 5 and r["kill"] == [], r
assert len(r["person"]["nodes"]) >= 2, r["person"]
# 3. Fans who live in one scene: their cut predicts their next purchases far better than everyone's spread.
assert r["lift"] > 1.0, r["lift"]
# 4. The result is on disk under the arm's key, and a second call with the same arm does nothing.
assert json.load(open(os.path.join(out, arm.key(cfg, "a"), "result.json")))["lift"] == r["lift"]
r2 = arm.run(cfg, os.path.join(d, "gone"), out, sample="a", rules=RULES)     # no data: only the kept result can answer
assert r2 == r
# 5. The other tree builder runs on the same leaves (kept once a graph and a resolution) and also passes.
r3 = arm.run({**cfg, "tree": "linkage"}, d, out, sample="a", rules=RULES)
assert r3["kill"] == [] and r3["lift"] > 1.0, r3
assert os.path.exists(os.path.join(out, "leaves", arm.leaves_key(cfg)))
# 6. The real rules kill this toy catalogue (six leaves, each a sixth of it), and say why.
r4 = arm.run({**cfg, "tree": "linkage"}, d, tempfile.mkdtemp(), sample="a")
assert "too few leaves" in r4["kill"] and "largest leaf" in r4["kill"], r4["kill"]
# 7. The resolution search interpolates count against γ in log-log, inside the bracket: from 602 clusters at γ 1 and
#    6,790 at γ 100 (the first real arm, 2026-12-05) the next try for 1,000 is near γ 2.6, not halfway at γ 10.
import math  # noqa: E402
nxt = arm.next_gamma([(0.0, 602), (2.0, 6790)], 1000)
assert abs(nxt - math.log10(2.62)) < 0.05, nxt
assert arm.next_gamma([(0.0, 602)], 1000) == 2.0 and arm.next_gamma([(0.0, 5000)], 1000) == -2.0   # one point: a step of 100 toward it
assert 2.0 < arm.next_gamma([(0.0, 10), (2.0, 20)], 1000) <= 4.0                                    # both below: on past the higher, within one step
# 8. An arm runs as its own process (Modal's heartbeat cannot get through while Leiden holds the interpreter: the first
#    real arm was killed for it, 2026-12-05), leaving the same result on disk for the parent to read.
import subprocess  # noqa: E402
out3 = tempfile.mkdtemp()
subprocess.run([sys.executable, arm.__file__, json.dumps(cfg), d, out3, "a", json.dumps(RULES)], check=True, capture_output=True)
assert json.load(open(os.path.join(out3, arm.key(cfg, "a"), "result.json")))["lift"] == r["lift"]
# 9. An album with no edge at all (no co-buyer among the training fans) is placed in no leaf (-1) and counted apart,
#    instead of standing as a scene of one at every level of the tree (the first real arm: 1,327 of them).
d2 = tempfile.mkdtemp()
np.savez(os.path.join(d2, "graph-co.npz"), nbr=np.vstack([nbr, np.full((1, nbr.shape[1]), -1, np.int32)]), w=np.vstack([w, np.zeros((1, w.shape[1]), np.float32)]))
np.savez(os.path.join(d2, "albums.npz"), id=np.arange(n + 1) + 1000, band=np.arange(n + 1) // 3, buyers=np.full(n + 1, 10))
z = dict(np.load(os.path.join(d, "fans-a.npz"))); z["fut"] = z["fut"].copy(); z["fut"][0] = n                       # one future purchase lands on it
np.savez(os.path.join(d2, "fans-a.npz"), **z)
out4 = tempfile.mkdtemp(); r9 = arm.run(cfg, d2, out4, sample="a", rules=RULES)
leaf9 = np.load(os.path.join(out4, arm.key(cfg, "a"), "tree.npz"))["leaf"]
assert leaf9[n] == -1 and r9["unplaced"] == 1 and r9["leaves"] == r["leaves"] and r9["kill"] == [], r9
# 10. The search stops where the count no longer moves (the leaf graph's tree step ran γ down to 1e-42 at 1,330), and
#     stays inside 1e-4 to 1e4.
assert arm.next_gamma([(0.0, 1775), (-2.0, 1433), (-4.0, 1330)], 384) is None          # at the edge: nowhere left to go
assert arm.next_gamma([(0.0, 1330), (-2.0, 1330)], 384) is None                         # flat: γ does nothing here
assert arm.next_gamma([(3.0, 10)], 1000) == 4.0
# 11. The cut's size is the arm's `cut` (10 when absent, so Round A's keys stand): at 1 the person, in two scenes, gets one node.
r11 = arm.run({**cfg, "tree": "linkage", "cut": 1}, d, out, sample="a", rules=RULES)
assert len(r11["person"]["nodes"]) == 1 and r11["cut_size"] <= 1 and len(r3["person"]["nodes"]) >= 2, (r11["person"], r3["person"])
# 11b. Inside a bracket two equal counts on one side are no reason to stop: 6 at γ 1, then 1 and 1 below, aiming at 3,
#      tries again between (a leaf's parts were all left whole by this, 2026-12-05).
x11 = arm.next_gamma([(0.0, 6), (-2.0, 1), (-0.77, 1)], 3)
assert x11 is not None and -0.77 < x11 < 0.0, x11
# 12. Sub-leaves (the two-stage atlas, 2026-12-05): inside each leaf, Leiden again at about `sub` albums a part. Two
#     tight groups of 30 in one leaf come apart; a leaf under twice `sub` stays whole; an unplaced album stays out.
ga = ig.Graph.Full(30) + ig.Graph.Full(30) + ig.Graph.Full(8); ga.add_edges([(0, 30)]); ga.es["weight"] = 1.0
coarse = np.array([0] * 60 + [1] * 8 + [-1]); ga.add_vertices(1)
fine, up = arm.subleaves(ga, coarse, sub=30)
assert len(set(fine[:30])) == 1 and len(set(fine[30:60])) == 1 and fine[0] != fine[30], fine
assert len(set(fine[60:68])) == 1 and fine[68] == -1 and list(up) == [coarse[np.flatnonzero(fine == f)[0]] for f in range(len(up))], (fine, up)
# ... and an arm with `sub` has them as its leaves, each under its leaf (now a node), the kill rules still on the leaves.
r12 = arm.run({**cfg, "tree": "linkage", "sub": 50}, d, out, sample="a", rules=RULES)
t12 = np.load(os.path.join(out, arm.key({**cfg, "tree": "linkage", "sub": 50}, "a"), "tree.npz"))
F = int(t12["leaf"].max()) + 1
assert r12["sub_leaves"] == F > r3["leaves"] and r12["leaves"] == r3["leaves"] and r12["kill"] == [], r12
assert (t12["parent"][:F] >= F).all() and r12["lift"] > 1.0, (t12["parent"][:F], r12["lift"])
# 13. The cut by the person's rule (`split`: share) runs on the same arm and keeps every fan's cut to `cut` nodes.
r13 = arm.run({**cfg, "tree": "linkage", "sub": 50, "split": "share"}, d, out, sample="a", rules=RULES)
assert r13["kill"] == [] and r13["cut_size"] <= 10 and r13["lift"] > 1.0, r13
# ... and the person, 60 albums spread over scene 0's parts, is cut into those parts, not left at the genre above.
assert max(r13["person"]["nodes"]) < max(r12["person"]["nodes"]) and len(r13["person"]["nodes"]) > len(r12["person"]["nodes"]), (r12["person"], r13["person"])
print("arm: all passed")
