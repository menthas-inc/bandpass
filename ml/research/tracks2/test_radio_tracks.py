"""uvx --with numpy --with pandas python ml/research/tracks2/test_radio_tracks.py"""
import numpy as np, pandas as pd
import radio_tracks as RT

same = lambda a, b: np.allclose(a, b, atol=1e-6)

# score: b = 0 is the count; equal counts, the nearer wins; k holds back few buyers
def D(*rows): return pd.DataFrame(rows, columns=["case", "track", "n", "near"])
d = D((1, 10, 3, .9), (1, 11, 3, .1), (1, 12, 1, .5), (2, 20, 4, .3), (2, 21, 6, .7))
s0 = RT.radio_score(d, 0.0, 3.0, 2).set_index("track").score
assert s0.to_dict() == {10: 3.0, 11: 3.0, 20: 4.0, 21: 6.0}, "b = 0 is rstar's count, and a track with 1 buyer has none"
s1 = RT.radio_score(d, 1.0, 3.0, 2).set_index("track").score
assert s1[10] > s1[11], "equal counts: the nearer wins"
e = D((1, 1, 2, .9), (1, 2, 20, .9), (1, 3, 5, .1), (2, 4, 4, .5), (2, 5, 4, .1))
r10 = RT.radio_score(e, 1.0, 10.0, 2).set_index("track").score; r0 = RT.radio_score(e, 1.0, 0.0, 2).set_index("track").score
assert same(r0[1] / 2, r0[2] / 20) and r10[1] / 2 < r10[2] / 20, "k holds back 2 very near buyers more than 20"
n = D((1, 1, 3, np.nan), (1, 2, 5, np.nan)); assert RT.radio_score(n, 2.0, 3.0, 2).score.tolist() == [3.0, 5.0], "no radio: the count"

# rstar track of an album: floor, ties to the lower id
ec = pd.DataFrame({"album": [1, 1, 2, 3, 3], "track": [11, 12, 21, 31, 32], "n": [4, 4, 1, 2, 5]})
assert RT.rstar_tracks(ec, 2).set_index("album").track.to_dict() == {1: 11, 3: 32}, "album 2 has no track over the floor"

# the case album is never among the radio tracks; a track the case's fan bought is left out, for that case only
rk = np.arange(4)
v = RT.radio_valid(rk, np.array([1, -1]), (np.array([], int), np.array([], int)))
assert v[0].tolist() == [True, False, True, True], "the case album's own place is out"
assert v[1].all(), "an album not in the list takes nothing out"
v = RT.radio_valid(rk, np.array([-1, -1]), (np.array([1]), np.array([2])))
assert v.sum(1).tolist() == [4, 3] and not v[1, 2] and v[0, 2], "only the case's own fan's purchase is left out, for that case"

# near: the mean of the 10 nearest valid; centre: cosine to the mean of the valid
ang = np.linspace(0, 1.5, 12); R = np.c_[np.cos(ang), np.sin(ang)].astype(np.float32); c = np.array([[1.0, 0.0]], np.float32)
near, centre = RT.nearness(c, R, np.ones((1, 12), bool), 10)
assert same(near, np.cos(ang[:10]).mean()), "the 10 nearest of 12 are the first ten"
valid = np.ones((1, 12), bool); valid[0, 0] = False
near, _ = RT.nearness(c, R, valid, 10); assert same(near, np.cos(ang[1:11]).mean()), "an invalid column is never used, the next nearest takes its place"
_, centre = RT.nearness(c, R, np.ones((1, 12), bool), 10); m = R.sum(0); assert same(centre, m[0] / np.linalg.norm(m))
assert np.isnan(RT.nearness(c, R, np.zeros((1, 12), bool), 10)[0]).all()

# halves: a pick is made from half A; a half B buyer changes nothing in it; an album counts only where every arm's track has a B buyer
import hashlib
isA = lambda f: int(hashlib.md5(f"salt{f}".encode()).hexdigest(), 16) % 2 == 0           # the hash, written out here on its own
def picks_from(E):                                           # what round 3 does: split, then pick on A alone
    A = E[RT.split_a(E.fan.to_numpy(), "salt")]
    return RT.rstar_tracks(A.groupby(["album", "track"]).size().rename("n").reset_index(), 2).set_index("album").track.to_dict()
a_fans, b_fans = [f for f in range(400) if isA(f)], [f for f in range(400) if not isA(f)]
E1 = pd.DataFrame({"fan": a_fans[:3] + a_fans[3:5], "track": [1, 1, 1, 2, 2], "album": 7})
E2 = pd.concat([E1, pd.DataFrame({"fan": b_fans[:9], "track": 2, "album": 7})], ignore_index=True)
assert picks_from(E1) == {7: 1} and picks_from(E2) == {7: 1}, "nine buyers in half B do not move the pick"
fans = np.arange(200); a = RT.split_a(fans, "salt"); assert 60 < a.sum() < 140 and (a == RT.split_a(fans, "salt")).all() and (a != RT.split_a(fans, "other")).any()
nb = pd.Series({10: 4, 11: 0, 12: 2})
pk = {"rstar": pd.Series([11, 10, 12], index=[0, 1, 2]), "near": pd.Series([10, 11, 12], index=[0, 1, 2])}
assert RT.counted(pk, nb).tolist() == [False, False, True], "one arm's track with no B buyer drops the album for all"

# consistency: the mean cosine over all pairs; the same picks give a difference of exactly 0; the mixed part
import pick as P
W = np.array([[1, 0], [0, 1], [1, 0], [0, 1]], np.float32); grp = np.array([0, 0, 0, 0])
assert same(RT.radio_consistency(W, grp, 1), [2 / 6]), "pairs: (0,2) and (1,3) at 1, four at 0"
assert np.isnan(RT.radio_consistency(W[:2], grp[:2], 1)).all(), "under 3 albums no figure"
mp = RT.mixed_part(W, grp, 1, np.array([True, False, False, False])); assert same(mp, [1 / 3]), "album 0 to the others: 1, 0, 0"
rid = np.repeat(np.arange(30), 4); Wr = np.tile(W, (30, 1)); c1 = pd.Series(RT.radio_consistency(Wr, rid, 30), index=range(30)); c2 = c1.copy()
r = P.paired(c1, c2, pd.Series(range(30), index=range(30)))
assert r["diff"] == 0.0 and r["lo"] == 0.0 and r["hi"] == 0.0, r

# the guard: 70-79 only with --read, 80-99 never
RT.guard(60, 70, False); RT.guard(70, 80, True)
for lo, hi, rd in ((70, 80, False), (60, 80, False), (80, 100, False), (80, 100, True), (60, 100, True)):
    try: RT.guard(lo, hi, rd); raise SystemExit(f"guard let {lo}-{hi} through")
    except PermissionError: pass
# addendum 6: a track of many noisy buyers is no more consistent than one of two, where the unit cosine says it is
_r = np.random.default_rng(0); _u = lambda m: (lambda x: x / np.linalg.norm(x, axis=1, keepdims=True))(np.array([1.0, 0, 0, 0]) + _r.normal(0, 1, (m, 4)))
_q = {n: np.array([_u(n).mean(0) for _ in range(4000)]) for n in (2, 60)}; _g = np.zeros(4000, int); _c = lambda W: RT.radio_consistency(W, _g, 1)[0]
assert abs(_c(_q[2]) - _c(_q[60])) < 0.02, (_c(_q[2]), _c(_q[60]))
_n = {n: q / np.linalg.norm(q, axis=1, keepdims=True) for n, q in _q.items()}; assert _c(_n[60]) - _c(_n[2]) > 0.1, "the old measure favours many buyers"
print("ok")
