"""The inputs' self-check on a hand-built fan: `python ml/research/v2-models/train/test_data.py` (numpy, pandas, torch)."""
import os, sys
import numpy as np, pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data as D  # noqa: E402

H, DAY = 3_600_000, D.DAY
T0 = 1_000 * DAY
T = T0 + 100 * DAY


def world():
    rows = [  # fan, album, band, ms from T0
        (1, 10, 100, 0), (1, 11, 100, H), (1, 12, 200, 10 * DAY), (1, 13, 200, 10 * DAY + 2 * H), (1, 14, 300, 30 * DAY),
        (1, 15, 300, 101 * DAY),                            # after the cutoff: never an input
        (2, 12, 200, 5 * DAY), (2, 10, 100, 50 * DAY),
    ]
    for f in range(3, 7):                                   # four more buyers each: 10, 12 and 14 reach five before T
        rows += [(f, 10, 100, f * DAY), (f, 12, 200, f * DAY + 10 * H), (f, 14, 300, f * DAY + 20 * DAY)]
    rows += [(f, 16, 400, 90 * DAY) for f in range(3, 7)] + [(2, 16, 400, 102 * DAY)]   # 16: four buyers before T, a fifth after
    genre = {10: 7.0, 12: 7.0, 14: 8.0}
    return pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "genre_id": genre.get(a, np.nan), "t": T0 + d} for f, a, b, d in rows])


def setup():
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat)
    return C, cat, fans, {a: int(cat.rows([a])[0]) for a in (10, 11, 12, 13, 14, 15, 16)}


def test_catalog_as_of_T():
    _, cat, _, r = setup()
    assert r[15] == 0 and r[16] > 0                                              # sold only after T: not in the catalogue
    assert cat.id_of[0] == 0 and cat.band_of[0] == 0                             # row 0 is padding
    assert [cat.id_of[r[a]] > 0 for a in (10, 11, 12, 13, 14, 16)] == [True, False, True, False, True, False]   # 16's fifth buyer came after T
    assert cat.count[r[16]] == 4 and cat.count[r[10]] == 6                       # 10: fans 1 to 6, all before T
    assert cat.sizes == {"id": 3, "band": 4, "label": 0, "genre": 2}
    assert cat.band_of[r[10]] == cat.band_of[r[11]] != cat.band_of[r[12]] and cat.genre_of[r[11]] == 0   # unknown genre is 0
    assert cat.ids.tolist() == sorted(r[a] for a in (10, 12, 14))


def test_carts():
    _, _, fans, r = setup()
    i = int(np.flatnonzero(fans.fans == 1)[0]); item, t, cart, has_id = fans.of(i)
    assert item.tolist() == [r[a] for a in (10, 11, 12, 13, 14)] and (t < T).all()   # 15 is past the cutoff
    assert cart.tolist() == [0, 0, 1, 1, 2] and has_id.tolist() == [True, False, True, False, True]
    j = int(np.flatnonzero(fans.fans == 2)[0])
    assert fans.of(j)[2].tolist() == [0, 1]                                      # the next fan's carts start again at 0


def test_take_is_the_same_fans():
    _, _, fans, _ = setup()
    sub = fans.take([4, 0])
    assert sub.fans.tolist() == [fans.fans[4], fans.fans[0]] and len(sub) == 2
    for k, i in enumerate((4, 0)):
        assert all((a == b).all() for a, b in zip(sub.of(k), fans.of(i)))


def test_newest_cart_hidden():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0])
    ex = D.example(fans, i, np.random.default_rng(0), hide="newest", context="all")
    assert ex["pos"] == r[14] and ex["hidden"].tolist() == [r[14]]
    assert sorted(ex["ctx"].tolist()) == sorted(r[a] for a in (10, 11, 12, 13))
    assert (ex["age"] >= 14).all()                                               # every context purchase is before the hidden cart


def test_random_cart_hidden_never_leaks():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0]); rng = np.random.default_rng(1)
    seen, after = set(), False
    for _ in range(200):
        ex = D.example(fans, i, rng, hide="random", context="all")
        assert not set(ex["ctx"]) & set(ex["hidden"])                            # a cart sibling of the positive is never context
        assert set(ex["ctx"]) | set(ex["hidden"]) == {r[a] for a in (10, 11, 12, 13, 14)}
        assert ex["pos"] in (r[10], r[12], r[14]) and ex["pos"] in ex["hidden"]  # only an album with its own id is a positive
        seen.add(ex["pos"]); after |= bool((ex["age"] <= 12).any())
    assert seen == {r[10], r[12], r[14]} and after                               # with all other carts as context, some are from after


def test_context_before_only():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0]); rng = np.random.default_rng(2)
    seen = set()
    for _ in range(100):
        ex = D.example(fans, i, rng, hide="random", context="before")
        assert (ex["age"] >= 14).all()                                           # nothing from after the hidden cart
        seen.add(ex["pos"])
    assert seen == {r[12], r[14]}                                                # the first cart has nothing before it: never hidden


def test_truncation_keeps_the_newest():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0]); rng = np.random.default_rng(3)
    lens = set()
    for _ in range(100):
        ex = D.example(fans, i, rng, hide="newest", context="all", truncate=1.0)
        lens.add(len(ex["ctx"]))
        assert ex["ctx"].tolist() == [r[a] for a in (10, 11, 12, 13)][-len(ex["ctx"]):]   # the purchases nearest the hidden cart survive
    assert lens == {1, 2, 3, 4}
    assert len(D.example(fans, i, rng, hide="newest", max_len=2)["ctx"]) == 2


def test_nothing_to_hide():
    C, cat, _, _ = setup()
    one = D.Fans(pd.DataFrame([{"fan_id": 9, "album": 10, "band_id": 100.0, "label_id": np.nan, "t": T0}]), cat)
    assert D.example(one, 0, np.random.default_rng(0)) is None                   # a single cart leaves no context


def test_serving_and_ages():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0])
    s = D.serving(fans, i, T)
    assert s["ctx"].tolist() == [r[a] for a in (10, 11, 12, 13, 14)] and (s["age"] >= 14).all()
    b = D.age_bucket(np.array([-5000, -30, -1, 0, 1, 30, 5000]))
    assert b.tolist() == sorted(b.tolist()) and b.min() >= 0 and b.max() == 26 and 13 not in b
    assert D.age_bucket(np.array([0]))[0] == 14 and D.age_bucket(np.array([-1]))[0] == 11


def test_example_carries_its_reference_date():
    _, _, fans, r = setup(); i = int(np.flatnonzero(fans.fans == 1)[0])
    ex = D.example(fans, i, np.random.default_rng(0), hide="newest")
    assert ex["ref"] == T0 + 30 * DAY                                            # the hidden cart's first purchase: the date the fan side's ages count from
    out = D.collate([ex, D.example(fans, i, np.random.default_rng(0), hide="newest")])
    assert out["ref"].tolist() == [T0 + 30 * DAY] * 2
    assert "ref" not in D.collate([D.serving(fans, i, T)])                       # at serving the date is the cutoff, not a batch's


def test_album_times_are_read_from_purchases_before_the_cutoff_only():
    C, cat, _, r = setup()
    first, keys = D.album_times(C, cat)
    assert first[r[10]] == T0 and first[r[12]] == T0 + 3 * DAY + 10 * H and first[r[14]] == T0 + 23 * DAY and first[r[16]] == T0 + 90 * DAY
    assert len(first) == len(cat.count) and (first[1:] < T).all()
    rows, t = keys >> 42, keys & ((1 << 42) - 1)
    assert (np.diff(keys) >= 0).all() and len(keys) == int(cat.count.sum())    # every sale before T once, sorted by album then date
    assert (t[rows == r[16]] == T0 + 90 * DAY).all() and (rows == r[16]).sum() == 4     # 16's fifth sale, after T, is not read
    assert (t < T).all()


def hard_world():
    """Fan 1 holds A (band 100) and B (band 200). Band 100 also has C (5 buyers) and D (thin); fans 2 to 6 hold A, C and E (band 300)."""
    rows = [(1, 10, 100, 0), (1, 20, 200, 10 * DAY)]                                 # ten days apart: each purchase its own cart
    for f in range(2, 7):
        rows += [(f, 10, 100, f * H), (f, 11, 100, f * H + 10 * DAY), (f, 30, 300, f * H + 20 * DAY)]
    rows += [(2, 12, 100, 50 * DAY), (7, 20, 200, 0), (7, 40, 400, 10 * DAY)]        # D (12): one buyer; fan 7 shares B with fan 1 and holds F (40), thin
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": T0 + d} for f, a, b, d in rows])
    cat = D.Catalog(C, T); fans = D.Fans(C, cat)
    return cat, fans, D.Hard(cat, fans), {a: int(cat.rows([a])[0]) for a in (10, 11, 12, 20, 30, 40)}


def test_exposed_negatives_are_the_fans_bands_unheld_albums():
    cat, fans, hard, r = hard_world(); i = int(np.flatnonzero(fans.fans == 1)[0]); rng = np.random.default_rng(0)
    seen = set()
    for _ in range(50):
        got = hard.draw(i, rng, "exposed", 4)
        assert got.shape == (4,) and len(set(got[got > 0])) == (got > 0).sum()       # each once, zeros pad the rest
        seen |= set(got[got > 0].tolist())
    assert seen == {r[11]}        # C: band 100, five buyers, not held. Not A or B (held), not D (no id), not E (a band the fan does not buy)


def test_twostep_negatives_are_what_co_holders_hold():
    cat, fans, hard, r = hard_world(); i = int(np.flatnonzero(fans.fans == 1)[0]); rng = np.random.default_rng(0)
    seen = set()
    for _ in range(80):
        seen |= set(hard.draw(i, rng, "twostep", 4).tolist()) - {0}
    assert seen == {r[11], r[30]}  # C and E, through the fans who share A. Not F (40): fan 7 shares B, but F has no id. Never what fan 1 holds
    lone = D.Hard(cat, fans).draw(int(np.flatnonzero(fans.fans == 7)[0]), rng, "exposed", 3)
    assert lone.tolist() == [0, 0, 0]                                               # fan 7's bands have nothing else with an id: all padding


def test_example_carries_hard_negatives():
    cat, fans, hard, r = hard_world(); i = int(np.flatnonzero(fans.fans == 2)[0]); rng = np.random.default_rng(0)
    ex = D.example(fans, i, rng, hard=hard, hard_kind="twostep", hard_n=3)
    assert ex["hard"].shape == (3,) and not set(ex["hard"].tolist()) & (set(ex["ctx"].tolist()) | set(ex["hidden"].tolist()))
    assert "hard" not in D.example(fans, i, rng)
    out = D.collate([D.example(fans, j, rng, hard=hard, hard_kind="exposed", hard_n=3) for j in range(len(fans))])
    assert out["hard"].shape == (len(out["pos"]), 3)


def test_collate_pads():
    _, _, fans, _ = setup(); rng = np.random.default_rng(0)
    out = D.collate([D.example(fans, i, rng, hide="newest") for i in range(len(fans))] + [None])
    assert out["ctx"].shape == out["age"].shape and out["ctx"].shape[0] == len(out["pos"]) == out["hidden"].shape[0]
    assert (out["age"][out["ctx"] == 0] == 0).all()


def test_a_week_old_catalogue_serves_a_later_day_with_what_it_knew():
    rows = [(1, 10, 5), (2, 10, 5), (1, 11, 6), (1, 12, 12), (1, 10**6, 13), (2, 11, 12), (3, 10, 16)]   # fan, album, day
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": 1.0, "label_id": np.nan, "t": d * DAY} for f, a, d in rows])
    cat = D.Catalog(C, 10 * DAY, min_buyers=1)                # the model's day: it knows albums 10 and 11
    Cs, later = D.stale(C, cat, 15 * DAY)                     # served five days on
    assert cat.T == 10 * DAY and later.T == 15 * DAY and later.albums is cat.albums        # a copy with the day moved, the same albums
    F = D.Fans(Cs, later, fans=[1, 2, 3])
    assert F.fans.tolist() == [1, 2] and (F.item > 0).all()   # nobody whose first purchase is after the serving day; no album the model never saw
    assert F.of(0)[0].tolist() == cat.rows([10, 11]).tolist() and F.of(1)[0].tolist() == cat.rows([10, 11]).tolist()   # fan 2's purchase of day 12 is read


def test_a_catalogue_saved_and_loaded_is_the_same_and_one_built_later_is_not():
    import tempfile
    rows = [(f, a, 10 + a % 3, 5) for a in (20, 21, 22, 23) for f in range(1, 7)] + [(1, 30, 99, 6), (2, 31, np.nan, 6)]      # fan, album, band, day
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "genre_id": float(a % 2), "t": d * DAY} for f, a, b, d in rows])
    cat = D.Catalog(C, 10 * DAY)
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "catalog.npz"); cat.save(f); back = D.Catalog.load(f)
        z = np.load(f, allow_pickle=False)                    # arrays of numbers and nothing else: a file that cannot be code (025 AC-3)
        assert not any(z[k].dtype == object for k in z.files)
    for k in ("albums", "count", "id_of", "ids", "band_of", "label_of", "genre_of"):
        assert np.array_equal(getattr(back, k), getattr(cat, k)), k
    assert (back.T, back.sizes, back.vocab) == (cat.T, cat.sizes, cat.vocab) and back.rows([23, 20, 31, 777]).tolist() == cat.rows([23, 20, 31, 777]).tolist()
    assert back.tensors().keys() == cat.tensors().keys() and all(np.array_equal(back.tensors()[k], cat.tensors()[k]) for k in cat.tensors())
    # The ids each code stands for are kept, so an album the catalogue never saw can be given its band's, label's and genre's code (025 AC-5).
    assert back.codes("band", [10.0, 12.0, 99.0, 555.0, np.nan]).tolist() == [int(cat.band_of[cat.rows([21])[0]]), int(cat.band_of[cat.rows([20])[0]]), int(cat.band_of[cat.rows([30])[0]]), 0, 0]
    assert back.codes("genre", [0.0, 1.0, 7.0]).tolist() == [int(cat.genre_of[cat.rows([20])[0]]), int(cat.genre_of[cat.rows([21])[0]]), 0] and back.codes("label", [3.0]).tolist() == [0]
    # Built again from a release that has since learned of an older album, every later album's place moves: why it is kept and never rebuilt (AC-2).
    later = D.Catalog(pd.concat([C, pd.DataFrame([{"fan_id": 9, "album": 5, "band_id": 1.0, "label_id": np.nan, "genre_id": 0.0, "t": 4 * DAY}])]), 10 * DAY)
    assert later.rows([20]).tolist() != cat.rows([20]).tolist()


def test_fans_saved_and_loaded_are_the_same():
    import tempfile
    rows = [(1, 10, 5), (2, 10, 5), (1, 11, 6), (2, 11, 9), (3, 10, 7)]
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": 1.0, "label_id": np.nan, "t": d * DAY} for f, a, d in rows])
    cat = D.Catalog(C, 10 * DAY, min_buyers=1); F = D.Fans(C, cat)
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "fans.npz"); F.save(f); back = D.Fans.load(f); np.load(f, allow_pickle=False)
    for k in ("fans", "ptr", "item", "t", "cart", "has_id"):
        assert np.array_equal(getattr(back, k), getattr(F, k)), k
    assert len(back) == 3 and [x.tolist() for x in back.of(1)] == [x.tolist() for x in F.of(1)]


def test_albums_the_catalogue_never_saw_are_appended_with_what_it_knows_of_them():
    rows = [(f, a, 10 + a % 3, 5) for a in (20, 21, 22) for f in range(1, 7)]
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": 7.0 if a == 20 else np.nan, "genre_id": 1.0, "t": d * DAY} for f, a, b, d in rows])
    cat = D.Catalog(C, 10 * DAY)
    ext = cat.appended([50, -9, 51], band=[11.0, 999.0, np.nan], label=[7.0, np.nan, np.nan], genre=[1.0, 1.0, 8.0])      # a known band and label; a single of an unknown band; nothing known
    n = len(cat.albums)
    assert ext.rows([20, 21, 22]).tolist() == cat.rows([20, 21, 22]).tolist() and ext.rows([50, -9, 51]).tolist() == [n + 1, n + 2, n + 3]     # appended, never inserted
    assert ext.id_of[n + 1:].tolist() == [0, 0, 0] and ext.count[n + 1:].tolist() == [0, 0, 0] and ext.ids.tolist() == cat.ids.tolist()      # no id of their own; the listed pool is as it was
    assert ext.band_of[n + 1:].tolist() == [int(cat.band_of[cat.rows([22])[0]]), 0, 0]                 # album 22's band is 10 + 22 % 3 = 11
    assert ext.label_of[n + 1:].tolist() == [int(cat.label_of[cat.rows([20])[0]]), 0, 0] and ext.genre_of[n + 1:].tolist() == [int(cat.genre_of[1]), int(cat.genre_of[1]), 0]
    assert ext.sizes == cat.sizes and ext.T == cat.T and len(cat.albums) == n and all(len(v) == n + 4 for v in ext.tensors().values())   # the tables do not grow; the original is untouched
    assert cat.appended([], band=[], label=[], genre=[]).rows([20]).tolist() == cat.rows([20]).tolist()


def test_purchases_are_read_as_the_round_reads_them():
    P = pd.DataFrame([
        {"fan_id": 1, "item_type": "a", "item_id": 10, "album": 10.0, "band_id": 1.0, "label_id": np.nan, "genre_id": 2.0, "purchased": 5 * DAY, "is_person": False},
        {"fan_id": 1, "item_type": "t", "item_id": 77, "album": 10.0, "band_id": 1.0, "label_id": np.nan, "genre_id": 2.0, "purchased": 3 * DAY, "is_person": False},     # a track of that album, bought earlier
        {"fan_id": 1, "item_type": "t", "item_id": 88, "album": np.nan, "band_id": 4.0, "label_id": np.nan, "genre_id": np.nan, "purchased": 6 * DAY, "is_person": False},  # sold on its own
        {"fan_id": 2, "item_type": "a", "item_id": 11, "album": 11.0, "band_id": 1.0, "label_id": np.nan, "genre_id": 2.0, "purchased": np.nan, "is_person": True},         # undated: not a purchase
        {"fan_id": 2, "item_type": "p", "item_id": 12, "album": np.nan, "band_id": 1.0, "label_id": np.nan, "genre_id": 2.0, "purchased": 7 * DAY, "is_person": True},      # no album and not a track: nothing
    ])
    C = D.purchases(P)
    assert C[["fan_id", "album", "t"]].values.tolist() == [[1, 10, 3 * DAY], [1, -88, 6 * DAY]]        # the album at its first purchase; the single as minus its id
    assert C.album.dtype == np.int64 and list(C.columns) == ["fan_id", "album", "band_id", "label_id", "genre_id", "t", "is_person"]


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
