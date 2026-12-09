"""uv run -q --with numpy --with pandas --with scipy --with pyarrow python ml/research/v2-models/train/test_likearms.py"""
import os, sys
import numpy as np, pandas as pd
from scipy.stats import rankdata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "bench"), os.path.join(HERE, "..", "..", "..", "local"), os.path.join(HERE, "..", "..", "like")]
if os.environ.get("LIKEARMS_DIR"):                      # the red check: the same tests against a mutated copy
    sys.path.insert(0, os.environ["LIKEARMS_DIR"])
import likearms as L  # noqa: E402
import server_check as S  # noqa: E402

DAY, H = L.DAY, 3_600_000
T = 100 * DAY


def fixture(extra=()):
    """Seed 1, bought before T by fans 1..30. Fans 1..10 bought album 2 within a day of it (one cart); fans 11..20 bought
    album 3 months before; fan 0 (the asker) holds album 9 (also held by 31, 32), and after T buys 1 and 2 in one cart."""
    rows = [(f, 1, T - 20 * DAY + f * H) for f in range(1, 31)]
    rows += [(f, 2, T - 20 * DAY + f * H + 2 * H) for f in range(1, 11)]
    rows += [(f, 3, T - 90 * DAY) for f in range(11, 21)]
    rows += [(f, 4, T - 50 * DAY) for f in range(1, 31, 3)]
    rows += [(f, 9, T - 60 * DAY) for f in (0, 31, 32)]
    rows += [(0, 1, T + 3 * DAY), (0, 2, T + 3 * DAY + 5 * H)]
    rows += list(extra)
    C = pd.DataFrame(rows, columns=["fan_id", "album", "t"]).assign(band_id=1.0, label_id=1.0, genre_id=1.0, is_person=False)
    return C.sort_values("t", kind="stable").drop_duplicates(["fan_id", "album"]).reset_index(drop=True)


def planted():
    """After the cutoff, albums that ALREADY exist before it (the album set does not move): the seed's buyers buy 4 and 3 together,
    fans of album 3 buy 2, and a fan nobody had read buys 1, 2, 3 in a cart."""
    return [(f, a, T + 1 * DAY + a * H) for f in range(1, 11) for a in (4, 3)] + [(f, 2, T + 4 * DAY) for f in range(11, 21)] + [(50, a, T + 2 * DAY + a * H) for a in (1, 2, 3)] + [(21, 2, T + 5 * DAY), (21, 3, T + 5 * DAY + H)]


def arms_for(C, taste=True):
    g = L.Graph(C, T, S)
    fr, seed_e = g.fans.get_loc(0), g.ents.get_loc(1)
    t = None
    if taste:
        t = np.random.default_rng(0).uniform(0.1, 1.0, len(g.ents)) + 2.0
    return g, L.arms(g, fr, seed_e, t, np.union1d(g.X[fr].indices, [seed_e]))


def test_rrf_is_the_old_rrf_over_the_listed_albums():
    a, b = np.array([3.0, 2.0, 0.0, 1.0, 2.0]), np.array([0.0, 5.0, 4.0, 0.0, 5.0])
    old = np.zeros(5)
    for s in (a, b):
        r = rankdata(-s, method="ordinal"); old += np.where(s > 0, 1.0 / (60 + r), 0.0)       # surfaces.rrf
    assert np.allclose(L.rrf(a, b), old)


def test_the_walk_is_todays_engine_and_the_grid_holds_it():
    C = fixture()
    g, A = arms_for(C, taste=False)
    X, Xt, Xp, fans, ents = S.graphs(C, T)
    XT, XTt = X.T.tocsr(), Xt.T.tocsr(); gpop = np.asarray(X.sum(0)).ravel()
    seed = ents.get_loc(1); fr = fans.get_loc(0); col = XT[seed]; me = col.indices != fr
    old = S.conditions(X, Xt, Xp, gpop, seed, col.indices[me], XTt[seed].data[me], fans.to_numpy(), T)
    assert np.allclose(A["server_recent"], old["server_recent"]) and A["server_recent"].max() > 0
    assert np.allclose(A["grid_t730_b0.2"], old["server_recent_tau730"])
    assert not np.allclose(A["grid_t90_b0.5"], A["server_recent"])


def test_a_cart_is_chained_by_gaps_of_72_hours_or_less():
    rows = [(1, 1, 0), (1, 2, 10 * H), (1, 3, 80 * H), (1, 4, 300 * H), (2, 1, 0), (2, 5, 100 * H)]
    C = pd.DataFrame(rows, columns=["fan_id", "album", "t"])
    X, Xt, Xp, fans, ents = S.graphs(C, 10**9)
    g = type("G", (), {})(); n = Xt
    order = np.lexsort((n.data, np.repeat(np.arange(n.shape[0]), np.diff(n.indptr))))
    import scipy.sparse as sp
    Xs = sp.csr_matrix((n.data[order], n.indices[order], n.indptr), shape=n.shape)
    c = L.cart_count(Xs, ents.get_loc(1))
    got = {int(ents[i]): int(c[i]) for i in np.flatnonzero(c)}
    assert got == {2: 1, 3: 1}            # 3 is 70 h after 2, so it chains; 4 is 220 h on; fan 2's 5 is 100 h from the seed


def test_ruler_2_takes_a_cart_after_the_cutoff_with_two_albums_of_two_buyers_each():
    C = fixture()
    g = L.Graph(C, T, S)
    rows_of = np.ones(len(g.ents), int)
    cs = L.r2_cases(g, C, -1, rows_of, lambda f: "val", lambda f: "select", 10)
    assert [c["fan"] for c in cs] == [0]                       # fan 0 only: 1 and 2 have 30 and 10 buyers
    c = cs[0]; assert {int(g.ents[c["seed"]]), int(g.ents[c["targets"][0]])} == {1, 2} and len(c["targets"]) == 1
    again = L.r2_cases(g, C, -1, rows_of, lambda f: "val", lambda f: "select", 10)[0]
    assert again["seed"] == c["seed"]                          # a hash, not a draw
    assert L.r2_cases(g, C, -1, rows_of, lambda f: "val", lambda f: "confirm", 10) == []   # a confirm fan is never a case
    assert L.r2_cases(g, C, 0, rows_of, lambda f: "val", lambda f: "select", 10) == []     # nor the person


def test_nothing_after_the_cutoff_moves_any_arm():
    g0, a0 = arms_for(fixture())
    g1, a1 = arms_for(fixture(planted()))
    assert (g0.ents == g1.ents).all()
    assert set(a0) == set(a1) and {"server_recent", "cart", "step2", "two_step", "rrf_cart", "rrf_taste", "rrf3", "walk01", "e_rrf", "e_rrf2", "b_walk01", "b_e_rrf", "b_e_rrf2"} <= set(a0)
    for k in a0:
        assert np.array_equal(a0[k], a1[k]), k
    assert a0["cart"].max() > 0 and a0["step2"].max() > 0     # the arms are alive in this fixture, so equality means something
    assert np.array_equal(g0.age, g1.age) and np.array_equal(g0.band, g1.band)
    banned = np.union1d(g0.X[g0.fans.get_loc(0)].indices, [g0.ents.get_loc(1)])
    r0 = L.recalls(a0["rrf3"], banned, np.array([g0.ents.get_loc(2)])); r1 = L.recalls(a1["rrf3"], banned, np.array([g1.ents.get_loc(2)]))
    assert r0 == r1


def test_the_candidate_table_is_cut_the_same_way():
    for C in (fixture(), fixture(planted())):
        g = L.Graph(C, T, S)
        case = {"fan": 0, "fr": g.fans.get_loc(0), "seed": g.ents.get_loc(1), "targets": np.array([g.ents.get_loc(2)]), "bucket": "x", "buyers": 29}
        taste = np.random.default_rng(0).uniform(0.1, 1.0, len(g.ents)) + 2.0
        rec, cand = L.case_row(g, case, taste)
        if "first" not in globals():
            globals()["first"] = (rec, cand)
        else:
            r0, c0 = globals()["first"]
            assert rec == r0 and cand.equals(c0)
    assert cand.y.sum() == 1 and set(L.FEATURES) <= set(cand.columns)


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
