"""Self-check: AlbumStage.at() with a case's exclusions equals a stage built with them; within() keeps n and puts a
featured, most-bought track first."""
import sys; sys.argv = ["x", "check"]
sys.path.insert(0, "/work/research/r2/tracks")
exec(open("/work/research/r2/tracks/tracks.py").read().split('if mode == "person":')[0])
import numpy as np
Ga = ek.as_of(W, ek.ms("2025-06-14"), "album")
rng = np.random.default_rng(1)
for w in (60, None):
    st = AlbumStage(Ga, set(), w)
    excl = set(int(j) for j in st.order[rng.integers(0, 300, 25)])
    ref = AlbumStage(Ga, excl, w)
    for j in st.order[:400]:
        a = Ga.ents[j]
        r1, s1 = st.at(a, excl)
        if j in excl:
            assert r1 is None
            continue
        r2, s2 = ref.at(a, set())
        assert r1 == r2 and s1 == s2, (a, r1, r2, s1, s2)
a = next(a for a, tl in TL.items() if len(tl) >= 4)
ks = list(TL[a])
n, wr, src = within(a, set(), lambda k: 5.0 if k == ks[2] else 0.0, [ks[2], ks[0]])
assert n == len(TL[a]) and src == "tl" and wr[ks[2]]["rstar"] == 0 and wr[ks[2]]["buyers"] == 0
n2, wr2, _ = within(a, {ks[2]}, lambda k: 0.0, [ks[0]])
assert n2 == n - 1
print("check ok")
