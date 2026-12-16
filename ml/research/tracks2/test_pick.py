"""python3 ml/research/tracks2/test_pick.py"""
import numpy as np, pandas as pd
import pick as P

T = pd.DataFrame({"case": [1, 1, 1], "track": [10, 11, 12], "num": [1, 2, 3], "featured": [False, True, False], "hit": [False, False, True]})
def pairs(*rows): return pd.DataFrame(rows, columns=["case", "track", "z", "held"])
got = lambda s: int(P.choose(T, s).track.iloc[0])
ten, twelve = [(1, 10, -1.0, False)] * 4, [(1, 12, 1.0, True)] * 3
X = pairs(*ten, *twelve)
assert got(None) == 11, "no evidence: featured"
assert got(P.rstar(X)) == 10, "most bought"
assert got(P.soft(X, 0.0)) == 10, "no weight is most bought"
assert got(P.soft(X, 1.0)) == 12 and got(P.linear(X, 0.5)) == 12 and got(P.held(X, 1.0)) == 12, "nearer buyers win"
assert got(P.rstar(X, floor=4)) == 10 and got(P.soft(X, 4.0, floor=4)) == 10, "a track under the floor has no evidence, however near"
assert got(P.rstar(X, floor=5)) == 11, "nothing over the floor: featured"
assert got(P.rstar(pairs(*ten, *[(1, 12, 1.0, True)] * 4))) == 10, "a tie without the featured track: the lower number"
assert got(P.rstar(pairs(*ten, *[(1, 11, 1.0, True)] * 4))) == 11, "a tie with the featured track: featured"
assert got(P.rstar(pairs((1, 12, 1.0, True)))) == 11 and got(P.rstar(pairs(*twelve[:2]))) == 12, "one buyer is no evidence, two are"
fan = pd.Series([7, 7, 8], index=[1, 2, 3])
r = P.paired(pd.Series([1, 1, 0], index=[1, 2, 3]), pd.Series([0, 0, 0], index=[1, 2, 3]), fan)
assert r["diff"] == 50.0 and r["fans"] == 2, r    # a fan counts once, however many cases
rng = np.random.default_rng(0); a, b = rng.normal(0, .1, (9, 4)), rng.normal(0, .1, (9, 4)); t = np.repeat([1, 2], 9)
assert P.spread(np.r_[a, b + 3], t) > 50 > P.spread(np.r_[a, b], t)
assert np.isnan(P.spread(a, np.repeat([1], 9)))
print("ok")
