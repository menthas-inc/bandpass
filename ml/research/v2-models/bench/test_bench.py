"""The benchmark's self-check, on hand-built fans: `python ml/research/v2-models/bench/test_bench.py` (numpy, pandas, scipy)."""
import os, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "..", "..", "local")]
import bench as B  # noqa: E402

D = B.DAY
T = 1_000 * D


def world():
    rows = [  # fan, album, band, days from T
        (1, 10, 100, -100), (1, 11, 100, -10), (1, 12, 100, 1), (1, 20, 200, 5), (1, 13, 100, 40),
        (1, 10, 100, 3),                                    # bought again after T: owned, never a target
        (2, 20, 200, -200), (2, 10, 100, 2),
        (3, 10, 100, 3),                                    # no history: not a case
    ]
    return pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "t": T + d * D} for f, a, b, d in rows])


def test_a_single_is_an_album_of_one_track():
    P = pd.DataFrame([  # fan, type, item, album (the builder's fold), band, purchased
        (1, "a", 10, 10.0, 100, T - 5 * D), (1, "t", 501, 10.0, 100, T - 9 * D),      # a track of album 10, bought before the album
        (1, "t", 777, np.nan, 100, T - 3 * D),                                          # a standalone single
        (2, "t", 777, np.nan, 100, T - 2 * D), (2, "t", 502, 11.0, 100, None),          # no purchase date: not a purchase
        (3, "a", 777, 777.0, 300, T - 1 * D),                                           # an album whose id is the single's track id
    ], columns=["fan_id", "item_type", "item_id", "album", "band_id", "purchased"]).assign(label_id=np.nan, genre_id=5.0, is_person=False)
    C = B.purchases(P)
    assert sorted(zip(C.fan_id, C.album)) == [(1, -777), (1, 10), (2, -777), (3, 777)]   # the single is -777, apart from album 777
    assert int(C[(C.fan_id == 1) & (C.album == 10)].t.iloc[0]) == T - 9 * D               # folded to the album at its first purchase
    assert list(C.columns) == ["fan_id", "album", "band_id", "label_id", "genre_id", "t", "is_person"]
    cs = B.cases(pd.concat([C, pd.DataFrame([{"fan_id": 3, "album": -777, "band_id": 100.0, "t": T + D}])]), T, [3])
    assert cs.targets.single.tolist() == [True] and B.per_fan(cs, np.array([True]), "single").to_dict() == {3: 1.0}


def test_cases_cut_at_T():
    cs = B.cases(world(), T, [1, 2, 3])
    assert set(zip(cs.targets.fan, cs.targets.album)) == {(1, 12), (1, 20), (2, 10)}, cs.targets   # 13 is past the horizon, 3 has no history
    assert cs.hist[1][0].tolist() == [10, 11] and (cs.hist[1][1] < T).all()                          # nothing dated T or later in a history
    assert cs.fans.tolist() == [1, 2]
    t = cs.targets.set_index(["fan", "album"])
    assert (t.loc[(1, 12), "new_band"], t.loc[(1, 12), "young"], t.loc[(1, 12), "buyers"]) == (False, True, 0)   # first sold after T: young, no buyers as of T
    assert (t.loc[(1, 20), "new_band"], t.loc[(1, 20), "young"], t.loc[(1, 20), "buyers"]) == (True, False, 1)
    assert (t.loc[(2, 10), "new_band"], t.loc[(2, 10), "young"], t.loc[(2, 10), "buyers"]) == (True, False, 1)   # fan 3's later purchase is not a buyer as of T
    assert t.loc[(1, 12), "hist_len"] == 2


def test_recall_and_strata():
    cs = B.cases(world(), T, [1, 2])
    r = B.ranks(cs, {1: [20, 99, 12], 2: [99]})
    by = dict(zip(zip(cs.targets.fan, cs.targets.album), r))
    assert by[(1, 20)] == 0 and by[(1, 12)] == 2 and by[(2, 10)] == np.inf
    assert B.per_fan(cs, r < 2).to_dict() == {1: 0.5, 2: 0.0}
    assert B.per_fan(cs, r < 3, "own_band").to_dict() == {1: 1.0}             # fan 2 has no own-band target: left out
    assert B.per_fan(cs, r < 3, "new_band").to_dict() == {1: 1.0, 2: 0.0}
    assert B.per_fan(cs, r < 2, "buyers_0_4").to_dict() == {1: 0.5, 2: 0.0}      # 12 has no buyer as of T and is not in the top two
    assert B.per_fan(cs, r < 2, "buyers_1_4").to_dict() == {1: 1.0, 2: 0.0}      # the thin albums alone: bought before T, by under five
    out = B.row("m", [(cs, {1: [20, 99, 12], 2: [99]})])
    assert out["metrics"]["all"]["recall@100"][0] == 50.0 and out["fans"] == 2 and out["targets"] == 3


def test_pick_takes_whole_windows_of_one_half():
    val = [f for f in range(1, 4000) if B.bucket(f) == "val"]
    sel, con = [f for f in val if B.half(f) == "select"][:6], [f for f in val if B.half(f) == "confirm"][0]
    rows = [(f, a, -10 * a) for f in sel + [con] for a in range(1, 6)] + [(f, 9, 3) for f in sel[:5] + [con]]   # sel[5] buys nothing after T
    rows += [(sel[4], 8, -1)]
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": 1.0, "t": T + d * D} for f, a, d in rows])
    C = C[~((C.fan_id == sel[3]) & (C.album < 3))]                               # sel[3]: three purchases before T, under the floor
    seen = {f: T + 31 * D for f in sel + [con]}; seen[sel[2]] = T + 20 * D       # sel[2] was last read before the window closed
    got = B.pick(C, T, seen, 10, person=sel[1])
    assert got == sorted([sel[0], sel[4]]), (got, sel)                           # not the person, the unread, the thin, the idle, or the other half
    assert B.pick(C, T, seen, 10, which="confirm") == [con]
    assert len(B.pick(C, T, seen, 1, person=sel[1])) == 1 and B.pick(C, T, seen, 1, person=sel[1])[0] in got   # a cap keeps a hash-chosen subset


def test_a_set_is_scored_by_membership():
    cs = B.cases(world(), T, [1, 2])
    far = {1: list(range(1000, 1400)) + [12, 20], 2: [10]}                       # fan 1's targets sit past position 300
    assert B.row("set", [(cs, far)], ks=(None,))["metrics"]["all"]["recall@any"][0] == 100.0
    assert B.row("list", [(cs, far)])["metrics"]["all"]["recall@300"][0] == 50.0


def test_boot_draws_fans_whole():
    a = pd.Series({1: 1.0, 2: 0.0}); b = pd.Series({1: 1.0, 3: 0.0})
    m, lo, hi = B.boot([a, b])
    assert m == 50.0 and lo <= m <= hi and B.boot([a, b]) == [m, lo, hi]      # the same seed, the same interval
    # one fan at four cutoffs is one draw: with a single fan every resample is that fan, so the interval has no width
    assert B.boot([pd.Series({7: v}) for v in (1.0, 0.0, 1.0, 0.0)]) == [50.0, 50.0, 50.0]


def test_adds_is_budget_matched():
    cs = B.cases(world(), T, [1, 2])
    base, new = {1: [20], 2: []}, {1: [12], 2: [10]}
    got = B.adds([(cs, base, new, {"c": {1: [99], 2: [10]}})])
    assert got["adds"][0] == 25.0 and got["against"] == "c" and got["base"][0] == 25.0     # fan 1: 1.0 against 0.5; fan 2: 1.0 against 1.0
    # a control as good as the model leaves it nothing, however much the union gained
    assert B.adds([(cs, base, new, {"same": new})])["adds"][0] == 0.0
    # the better control is the one that counts
    two = B.adds([(cs, base, new, {"weak": {1: [99], 2: [98]}, "strong": {1: [12], 2: [98]}})])
    assert two["against"] == "strong" and two["adds"][0] == 50.0 and two["each"]["weak"][0] == 75.0


def test_versus_averages_seeds_then_pairs_fans():
    cs = B.cases(world(), T, [1, 2])                                             # targets: fan 1: 12 (own band) and 20; fan 2: 10
    hit, miss, half = {1: [12, 20], 2: [10]}, {1: [99], 2: [98]}, {1: [12], 2: [98]}
    a = [[(cs, hit)], [(cs, miss)]]                                              # arm A, two seeds: one perfect, one empty: 0.5 a fan
    b = [[(cs, half)]]                                                           # arm B, one seed: fan 1 0.5, fan 2 0
    assert B.versus(a, b)[0] == 25.0                                             # fan 1: 0.5 - 0.5; fan 2: 0.5 - 0
    assert B.versus(a, a) == [0.0, 0.0, 0.0] and B.versus(b, a)[0] == -25.0
    assert B.versus(a, b, k=1)[0] == 12.5                                        # at one album a fan, the perfect seed gets half of fan 1
    assert B.versus(a, b, stratum="own_band")[0] == -50.0 and B.versus(a, b, stratum="new_band")[0] == 50.0
    assert B.versus(a, b, base=[{1: [20], 2: []}])[0] == 12.5                    # with today's candidates under both: fan 1 0.75 - 1, fan 2 0.5 - 0
    assert B.versus(a, b, k=1, base=[{1: [], 2: []}])[0] == 12.5                 # only an arm's top k join the candidates: fan 1's second album does not


def test_reach_takes_recall_apart_by_kind():
    rows = [(1, 10, 100, -100), (1, 12, 100, 1), (1, 20, 200, 5), (1, 30, 300, 6), (1, 31, 400, 7),   # fan 1 holds band 100; buys 12, 20, 30, 31
            (2, 20, 200, -200), (2, 10, 100, 2),                                                      # fan 2 holds band 200; buys 10
            (3, 20, 200, -9), (4, 20, 200, -9), (5, 20, 200, -9), (6, 20, 200, -9), (7, 30, 300, -9)] # album 20: five buyers before T; 30: one
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "t": T + d * D} for f, a, b, d in rows])
    cs = B.cases(C, T, [1, 2])
    t = cs.targets.set_index(["fan", "album"])
    known = np.array([a in (12, 30) for a in cs.targets.album])                  # band 100 and 300 sold before T; 31's band 400 did not
    kind = pd.Series(B.kinds(cs.targets, known), index=t.index)
    assert kind[(1, 20)] == "id, 5 to 49 buyers" and kind[(1, 30)] == "thin, another band" and kind[(2, 10)] == "thin, another band"
    assert kind[(1, 12)] == "unseen, a band the fan holds" and kind[(1, 31)] == "unseen, band unseen too"
    lists = {"a": {1: [20, 30], 2: [10]}, "b": {1: [20], 2: []}}
    out = B.reach([(cs, {k: np.isfinite(B.ranks(cs, l)) for k, l in lists.items()}, kind.to_numpy())])
    assert sum(v["share"] for v in out.values()) == 100.0 and out["thin, another band"]["share"] == 62.5      # fan 1: 1 of 4; fan 2: 1 of 1; over two fans
    for l in lists:                                                              # a list's points over the kinds are its recall
        assert round(sum(v[l]["points"] for v in out.values()), 2) == B.row(l, [(cs, lists[l])], ks=(None,))["metrics"]["all"]["recall@any"][0]
    assert out["thin, another band"]["a"] == {"points": 62.5, "within": 100.0} and out["thin, another band"]["b"]["points"] == 0.0
    import pickle
    assert b"numpy" not in pickle.dumps(out)                                     # plain types: a client without numpy has to unpickle it
    assert out["id, 5 to 49 buyers"]["targets"] == 1 and out["unseen, band unseen too"]["a"]["within"] == 0.0
    two = B.reach([(cs, {"a": np.ones(len(cs.targets), bool)}, kind.to_numpy())] * 2)                         # a second cutoff: the weights halve
    assert two["thin, another band"]["share"] == 62.5 and two["thin, another band"]["targets"] == 4


def test_halves_and_top():
    hs = [B.half(f) for f in range(2000)]
    assert 900 < hs.count("select") < 1100 and B.half(5) == B.half(5)
    v = np.array([1.0, -np.inf, 3.0, 2.0])
    assert B.top(v, 2).tolist() == [2, 3] and B.top(v, 10).tolist() == [2, 3, 0]   # never an infinite score, short vectors are fine


def test_sources_as_of_T():
    import recs
    rows = []                                               # fans 1..6 own album 1; 1..5 also 2; 4..6 also 3; fan 9 is the case: owns 1
    for f in range(1, 7): rows.append((f, 1, 100, -50))
    for f in range(1, 6): rows.append((f, 2, 200, -40))
    for f in range(4, 7): rows.append((f, 3, 300, -30))
    rows += [(9, 1, 100, -20), (9, 2, 200, 3)]
    rows += [(1, 4, 100, -5), (2, 4, 100, -4)]              # album 4: band 100's new release, first sold 5 days before T
    rows += [(1, 5, 500, 2), (2, 5, 500, 2), (3, 5, 500, 2)]   # album 5 exists only after T
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": T + d * D} for f, a, b, d in rows])
    cs = B.cases(C, T, [9]); g = recs.Graph(C, T); first = C.groupby("album").t.min()
    src = B.sources(g, cs, first, log=lambda *a: None)
    assert 5 not in g.ents and all(5 not in src[k][9] for k in src)             # an album first sold after T is in no list
    assert all(1 not in src[k][9] for k in src)                                  # nor is what the fan owns
    assert src["walk"][9][0] == 2 and src["ease"][9][0] == 2                     # the co-purchase of album 1
    assert 4 in src["new"][9] and src["own_band"][9].tolist() == [4]             # band 100's new release, the fan's only owned band
    base, ctl = B.today(src)
    assert set(base[9]) >= {2, 4} and set(ctl) == {"walk_next", "ease_next"}


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
