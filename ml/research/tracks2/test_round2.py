"""uvx --with numpy --with pandas python ml/research/tracks2/test_round2.py"""
import numpy as np
import contexts as K

e = np.eye(4, dtype=np.float32)
V = np.vstack([np.zeros(4, np.float32), e, (e[0] + e[1]) / np.sqrt(2)])    # row 0 padding; rows 1-4 axes; row 5 between 1 and 2
same = lambda a, b: np.allclose(a, b, atol=1e-6)

# the case's own fan is left out of a seed's buyers and a scene's holders; a group with no one else has no vector
U = e.copy(); p = np.arange(4)
g, key = np.array([7, 7, 7, 8]), np.array([10, 11, 12, 13])
s, n = K.loo_sum(g, key, p, U, np.array([7, 7, 8, 9]), np.array([11, 99, 13, 10]))
assert n.tolist() == [2, 3, 0, 0], n
assert same(s[0], e[0] + e[2]) and same(s[1], e[0] + e[1] + e[2]) and same(s[2], 0) and same(s[3], 0), s
assert K.loo_sum(g, key, np.array([0, 1, -1, 3]), U, np.array([7]), np.array([99]))[1].tolist() == [2], "a member with no vector is not counted"

# the case album is left out of the scene's mean (and of the weighted one, by its weight)
rows = np.array([1, 2, 3]); S = K.group_sums(V, rows, np.zeros(3, int), 1)
v, ok = K.leave_album_out(S, np.array([0, 0]), np.array([2, 0]), V)
assert ok.all() and same(v[0], (e[0] + e[2]) / np.sqrt(2)), "album 2 is out"
assert same(v[1], np.array([1, 1, 1, 0]) / np.sqrt(3)), "an album with no row was never in the sum"
w = np.array([0, 1, 5, 1]); Sw = K.group_sums(V, rows, np.zeros(3, int), 1, w=w[rows])
v, ok = K.leave_album_out(Sw, np.array([0]), np.array([2]), V, w=w)
assert same(v[0], (e[0] + e[2]) / np.sqrt(2)), "weighted: its own weight is taken out too"
assert not K.leave_album_out(K.group_sums(V, [2], [0], 1), np.array([0]), np.array([2]), V)[1].any(), "a scene of one album, left out, has no vector"

# last20: the newest k holdings with a vector, per owner
owner = np.array([0, 0, 0, 1, 1]); t = np.array([1, 3, 2, 5, 4]); r = np.array([1, 2, 3, 4, 0])
L, ok = K.last_mean(owner, t, r, V, 3, k=2)
assert ok.tolist() == [True, True, False] and same(L[0], (e[1] + e[2]) / np.sqrt(2)) and same(L[1], e[3]), "row 0 has no vector; owner 2 has nothing"

# near10: the k holdings nearest the case album, never the case album itself
item = np.array([2, 3, 4, 1, 5]); ptr = np.array([0, 3, 5])              # fan 0 holds rows 2,3,4; fan 1 holds rows 1,5
cv = np.array([V[5]]); m, ok = K.nearest_mean(np.array([0]), cv, ptr, item, V, k=1); assert ok.all()
assert same(m[0], e[1]), "nearest to the vector between axes 0 and 1 is axis 1 (row 2)"
m, _ = K.nearest_mean(np.array([1]), cv, ptr, item, V, k=1, skip=np.array([5]))
assert same(m[0], e[0]), "the case album's own row is never taken"
m, _ = K.nearest_mean(np.array([1]), cv, ptr, item, V, k=2)
assert same(m[0], (e[0] + V[5]) / np.linalg.norm(e[0] + V[5])), "two nearest: the album itself (1.0) and axis 0 (.71)"
many = np.array([0, 1, 0, 1]); m, _ = K.nearest_mean(many, np.repeat(cv, 4, 0), ptr, item, V, k=1, chunk=2)
assert same(m[0], e[1]) and same(m[1], V[5]) and same(m[2], e[1]) and same(m[3], V[5]), "chunks of a few cases give the same answer"

# paired: a case with no vector under any one definition leaves all of them
d = {"a": (np.array([3, 1, 2]), np.array([[3, 0], [1, 0], [2, 0]], np.float32)), "b": (np.array([2, 3, 4]), np.array([[0, 2], [0, 3], [0, 4]], np.float32))}
ids, vec = K.pair(d)
assert ids.tolist() == [2, 3] and vec["a"][:, 0].tolist() == [2, 3] and vec["b"][:, 1].tolist() == [2, 3], (ids, vec)

# a cap by a fixed seed, per group, the same whatever the order the rows come in
grp = np.repeat([1, 2], [10, 3]); key = np.arange(13)
c = K.cap_sample(grp, key, 4, seed=0)
assert c[grp == 1].sum() == 4 and c[grp == 2].sum() == 3
o = np.random.default_rng(1).permutation(13); assert (K.cap_sample(grp[o], key[o], 4, seed=0) == c[o]).all()

# mean_album: the track's buyers' sum plus k times the album's mean, cosine with the context; under the floor, no score
S_, A_ = np.array([[2., 0], [0, 2], [1, 0]]), np.array([[0, 1.], [0, 1], [0, 1]]); ctx = np.array([[0, 1.]] * 3)
sc = K.mean_album_score(S_, np.array([2, 2, 1]), A_, 3.0, ctx, floor=2)
assert np.isnan(sc[2]) and np.allclose(sc[:2], [3 / np.hypot(2, 3), 1.0]), sc

# count_mean: n exp(b d), d = sum (z - the album's mean z over all its track buyers) / (n + k)
import pandas as pd, pick as P
def pr(*rows): return pd.DataFrame(rows, columns=["case", "track", "z"])
Y = pr(*[(1, 10, 1.0)] * 3, *[(1, 11, -1.0)] * 3, (1, 12, 0.5))         # track 12 is under the floor of 2, but its buyer counts in the album's mean
sc = lambda b, k=3.0, X=Y: K.count_mean(X, b, k, 2).set_index("track").score
assert sorted(sc(1.0).index) == [10, 11], "floor 2 on n"
r0, rs = sc(0.0), P.rstar(Y).set_index("track").score
assert np.allclose(r0.sort_index(), rs.sort_index()) and r0.tolist() == [3.0, 3.0], "b = 0 is rstar"
assert sc(1.0)[10] > sc(1.0)[11], "two tracks of equal count: the nearer wins"
m = (3 * 1.0 - 3 * 1.0 + 0.5) / 7; assert abs(sc(1.0)[10] - 3 * np.exp((3 * (1.0 - m)) / 6)) < 1e-9, "the mean takes in the buyer under the floor"
two = pr(*[(1, 1, 1.0)] * 2, *[(1, 2, 1.0)] * 20, *[(1, 3, -1.0)] * 22); s2 = K.count_mean(two, 1.0, 10.0, 2).set_index("track").score
d2, d20 = 2 * (1 - 0.0) / 12, 20 * (1 - 0.0) / 30                      # album mean is 0 (22 at +1, 22 at -1)
assert abs(s2[1] / 2 - np.exp(d2)) < 1e-9 and abs(s2[2] / 20 - np.exp(d20)) < 1e-9 and s2[1] / 2 < s2[2] / 20, "k holds a few near buyers back more than many"

# the locked bucket is never built without the flag
K.guard(60, 70, False); K.guard(80, 100, True)
for lo, hi in ((80, 100), (60, 100), (70, 81)):
    try: K.guard(lo, hi, False); raise SystemExit("guard let it through")
    except PermissionError: pass
print("ok")
