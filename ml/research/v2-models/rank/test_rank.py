"""uv run -q --with numpy --with pandas --with scipy --with lightgbm python ml/research/v2-models/rank/test_rank.py"""
import os, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "bench"), os.path.join(HERE, "..", "..", "..", "local"), os.path.join(HERE, "..", "local")]   # the repo's ml/local, or the image's /app/local
import rank as R, recs

D = R.DAY
T = R.day_ms("2026-06-01")


def world(seed=0, fans=90, albums=420, each=40):
    """A graph large enough for the night's code (it takes the top 300 of the walk): every fan buys `each` albums at
    random days from 200 before T to 25 after; an album's band is its id mod 60."""
    rng = np.random.default_rng(seed)
    rows = [(f, int(a), float(a % 60), T + int(d) * D) for f in range(1, fans + 1)
            for a, d in zip(rng.choice(np.arange(1, albums + 1), each, replace=False), rng.integers(-200, 25, each))]
    C = pd.DataFrame(rows, columns=["fan_id", "album", "band_id", "t"]).assign(label_id=np.nan)
    return C.sort_values("t", kind="stable").reset_index(drop=True)


def quiet():
    recs.log = lambda *a: None


def test_grid_is_shared_and_its_labels_end_before_the_cutoff():
    g = R.grid(["2026-08-15", "2026-09-15", "2026-10-15"])
    assert g["2026-10-15"] == ["2026-05-03", "2026-06-02", "2026-07-02", "2026-08-01", "2026-08-31"]   # the night's own five: 45 days back, 30 apart
    assert g["2026-09-15"] == ["2026-04-03", "2026-05-03", "2026-06-02", "2026-07-02", "2026-08-01"]
    assert g["2026-08-15"] == ["2026-03-04", "2026-04-03", "2026-05-03", "2026-06-02", "2026-07-02"]
    for gate, days in g.items():
        assert all(R.day_ms(d) + (R.HORIZON + R.SLACK) * D <= R.day_ms(gate) for d in days)
    assert len({d for days in g.values() for d in days}) == 7


def test_more_cutoffs_and_fewer_fans_come_from_the_same_grid_and_sample():
    g = R.grid(["2026-08-15", "2026-10-15"], n=8)
    assert g["2026-10-15"][-5:] == R.grid(["2026-10-15"])["2026-10-15"] and g["2026-10-15"][0] == "2026-02-02" and len(g["2026-08-15"]) == 8
    C = world(fans=400, each=12)
    C["t"] = np.where(np.arange(len(C)) % 7 == 0, T + 3 * D, T - 5 * D)                 # every fan has purchases before T, most one after
    many = recs.sample_fans(C, T, 0, ("train",), 10_000, "2026-06-01")
    few = recs.sample_fans(C, T, 0, ("train",), 20, "2026-06-01")
    assert len(many) > 60 and len(few) == 20 and R.first_fans(many, "2026-06-01", 20) == set(few)   # the night's own smaller sample
    assert R.first_fans(many, "2026-07-01", 20) != set(few)                             # the order is the cutoff's own


def test_table_reads_nothing_from_T_on_but_the_label():
    quiet()
    C = world(); first = C.groupby("album").t.min(); fans = [1, 2, 3, 4, 5]
    F = R.table(C, T, fans, first)
    before = set(zip(C.fan_id[C.t < T], C.album[C.t < T]))
    bought = set(zip(C.fan_id[(C.t >= T) & (C.t < T + 30 * D)], C.album[(C.t >= T) & (C.t < T + 30 * D)]))
    pairs = list(zip(F.fan, F.album))
    assert set(F.fan) == set(fans) and len(pairs) == len(set(pairs)) and not set(pairs) & before          # one row a candidate, never an owned album
    assert F.y.sum() > 0 and [int(y) for y in F.y] == [int(p in bought) for p in pairs]                    # the label is the next 30 days' purchases, exactly
    past = C[C.t < T]
    G = R.table(past, T, fans, past.groupby("album").t.min())                                             # the same world with its future removed
    cols = [c for c in F.columns if c != "y"]
    pd.testing.assert_frame_equal(F[cols], G[cols])
    assert G.y.sum() == 0


def test_extra_candidates_get_every_feature_and_none_leaves_the_night_as_it_is():
    quiet()
    C = world(fans=120, albums=1500, each=60).assign(ent=lambda c: c.album); first = C.groupby("album").t.min()
    A = pd.DataFrame({"ent_type": "a", "ent_id": first.index.to_numpy(), "first_purchase": first.to_numpy()})
    g = recs.Graph(C, T); fans = [1, 2, 3]
    F0 = recs.cases(g, C, fans, A)
    pd.testing.assert_frame_equal(F0, recs.cases(g, C, fans, A, extra=None))               # no argument, no change
    mine = set(F0.album[F0.fan == 1]); owned = set(C.album[(C.fan_id == 1) & (C.t < T)])
    new = [int(a) for a in g.ents if a not in mine and a not in owned][:2]                # two the night's sources did not list for fan 1
    assert len(new) == 2 and "src_extra" not in F0
    already = int(F0.album[F0.fan == 1].iloc[0])
    F1 = recs.cases(g, C, fans, A, extra={1: np.array(new + [already, next(iter(owned)), 10**9])})   # with one already listed, one owned, one unknown
    one = F1[F1.fan == 1]
    assert set(one.album) == mine | set(new)                                              # the two join; the owned and the unknown do not
    assert set(one.album[one.src_extra == 1]) == set(new) | {already}                     # the flag says which rows the outside list named
    assert one[one.album.isin(new)][["rp3_b02", "rp3_rank", "pop", "age_days", "blend"]].notna().all().all()   # and they carry the night's features
    assert not one[one.album.isin(new)][["src_walk", "src_ease", "src_new"]].any().any()
    rest = F1[F1.fan != 1].drop(columns="src_extra").reset_index(drop=True)
    pd.testing.assert_frame_equal(rest, F0[F0.fan != 1].reset_index(drop=True))            # a fan with no extra list is untouched
    assert (F1.src_extra[F1.fan != 1] == 0).all()


def test_the_candidate_models_columns_join_a_table_row_for_row():
    F = pd.DataFrame({"fan": [7, 7, 7, 8], "album": [1, 2, 3, 1], "src_extra": [1, 0, 1, 0], "rp3": [.1, .2, .3, .4]})
    L = pd.DataFrame({"fan": [7, 7, 7, 8, 8], "album": [1, 2, 3, 1, 9], "cg": [0.5, 0.9, 0.1, 0.3, 0.8], "cg_top": [2, 1, 0, 0, 1], "thin_top": [0, 0, 1, 0, 0]})
    G = R.with_cg(F, L)
    assert G[["fan", "album"]].values.tolist() == F[["fan", "album"]].values.tolist() and "src_extra" not in G   # the table's rows, no more and no fewer
    assert G.cg_rank.tolist() == [2, 1, 3, 1] and G.src_cg.tolist() == [1, 1, 0, 0] and G.src_thin.tolist() == [0, 0, 1, 0]
    assert {k: v.tolist() for k, v in R.extras(L, thin=False).items()} == {7: [1, 2], 8: [9]}
    assert {k: v.tolist() for k, v in R.extras(L, thin=True).items()} == {7: [1, 2, 3], 8: [9]}
    assert {k: v.tolist() for k, v in R.extras(L, thin=True, cg_k=1, thin_k=0).items()} == {7: [2], 8: [9]}   # the first of the model's list, none of the thin one
    try: R.with_cg(F, L[L.album != 3]); raise SystemExit("a candidate with no score passed")
    except AssertionError: pass
    M = R.with_cg(F, L[L.album != 3], missing=True)                                        # a week-old model has no score for an album it never saw (S3)
    assert M[["fan", "album"]].values.tolist() == F[["fan", "album"]].values.tolist() and np.isnan(M.cg[2]) and np.isnan(M.cg_rank[2])
    assert M.cg_rank[[0, 1, 3]].tolist() == [2, 1, 1] and M.src_cg.tolist() == [1, 1, 0, 0] and M.src_thin.tolist() == [0, 0, 0, 0]
    T2 = pd.DataFrame({"fan": [7, 7, 7, 7], "album": [1, 2, 3, 4], "src_walk": [1, 0, 0, 0], "src_ease": 0, "src_new": 0, "src_cg": [0, 1, 0, 1], "src_thin": [0, 0, 1, 1]})
    D2 = R.drop_thin_only(T2)
    assert D2.album.tolist() == [1, 2, 4] and "src_thin" not in D2                         # only the row no other source named goes


def test_labels_take_a_window_and_grades_and_a_longer_window_trains_further_back():
    quiet()
    C = world(); first = C.groupby("album").t.min()
    F = R.table(C, T, [1, 2, 3, 4, 5, 6], first)
    assert R.label(F, C, T).tolist() == F.y.tolist()                                       # at 30 days, the night's own label
    wide = R.label(F, C, T, days=10)
    assert 0 < wide.sum() < F.y.sum() and not (wide & ~F.y.astype(bool)).any()             # a shorter window keeps a part of them
    G = pd.DataFrame({"y": [1, 1, 1, 0, 0], "own_band": [0.0, 0.7, 0.7, 0.0, 0.7], "pop": np.log1p([200, 49, 50, 3, 3])})
    assert R.graded(G, ["new_band"]).tolist() == [2, 1, 1, 0, 0] and R.graded(G, ["niche"]).tolist() == [1, 2, 1, 0, 0]
    assert R.graded(G, ["new_band", "niche"]).tolist() == [2, 2, 1, 0, 0]                  # a row not bought is never raised
    g30, g60 = R.grid(["2026-10-15"]), R.grid(["2026-10-15"], n=4, lag=60)
    assert g60["2026-10-15"] == g30["2026-10-15"][:4] and all(R.day_ms(d) + (60 + R.SLACK) * D <= R.day_ms("2026-10-15") for d in g60["2026-10-15"])


def test_a_fans_taste_is_read_from_before_T_and_set_against_each_row():
    rows = [(1, 10, 100, 7.0, -40), (2, 10, 100, 7.0, -100), (1, 11, 101, 7.0, -10), (1, 12, 102, np.nan, -200), (1, 13, 103, 8.0, 5)]
    rows += [(f, 10, 100, 7.0, -50) for f in range(3, 60)]                                # album 10 has 59 buyers before T; 11 and 12 one each
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": l, "t": T + d * D} for f, a, b, l, d in rows])
    first = C.groupby("album").t.min()
    fan = R.fan_features(C, T, [1, 2], first)
    one = fan.loc[1]
    assert np.isclose(one.fan_pop, (np.log1p(59) + 2 * np.log1p(1)) / 3) and np.isclose(one.fan_niche, 2 / 3)   # three albums before T; the one after T is not seen
    assert np.isclose(one.fan_age, 0.0) and np.isclose(fan.loc[2].fan_age, 0.0) and np.isclose(one.fan_label, 0.5)   # he bought 11 and 12 the day they first sold; two of his three have a label, the same one
    assert np.isclose(one.fan_rate, np.log1p(2))                                          # two purchases in the last 90 days
    pd.testing.assert_frame_equal(fan, R.fan_features(C[C.t < T], T, [1, 2], first))       # nothing from T on is read
    F = pd.DataFrame({"fan": [1, 2], "album": [99, 99], "pop": np.float32([np.log1p(59), 0.0]), "age_days": np.float32([30, 30])})
    G = R.with_fan(F, fan)
    assert np.isclose(G.pop_gap[0], np.log1p(59) - one.fan_pop) and np.isclose(G.age_gap[0], 30.0) and set(R.FAN_FEATURES) <= set(G.columns)


def test_hits_count_bought_candidates_in_each_fans_top_k():
    F = pd.DataFrame({"fan": [7, 7, 7, 8, 8, 9], "album": [1, 2, 3, 4, 5, 6], "y": [2, 0, 1, 1, 0, 0]})
    s = [0.9, 0.8, 0.1, 0.2, 0.7, 0.5]
    assert R.hits(F, s, k=1) == (1 + 0 + 0) / 3 and R.hits(F, s, k=2) == (1 + 1 + 0) / 3 and R.hits(F, s, k=3) == (2 + 1 + 0) / 3   # a fan with nothing bought counts as zero
    assert R.hits(F, s, k=3, only=[False, True, True, True, True, True]) == (1 + 1 + 0) / 3   # one kind of purchase alone
    assert R.better_everywhere([2, 3, 4], [1, 2, 3]) and not R.better_everywhere([2, 3, 3], [1, 2, 3]) and not R.better_everywhere([9, 9, 2], [1, 2, 3])


def test_a_wide_table_is_cut_to_any_number_a_source_and_the_nights_constants_come_back():
    quiet()
    C = world(fans=120, albums=1500, each=60); first = C.groupby("album").t.min()
    before = recs.N_WALK, recs.N_EASE
    narrow, wide = R.table(C, T, [1, 2], first), R.table(C, T, [1, 2], first, wide=450)
    assert (recs.N_WALK, recs.N_EASE) == before == (300, 300) and len(wide) > len(narrow)   # more candidates, and the night's 300 put back
    F = pd.DataFrame({"fan": 7, "album": [1, 2, 3, 4, 5, 6], "src_walk": [1, 1, 0, 0, 0, 0], "rp3_rank": [1, 5, 9, 9, 9, 9],
                      "src_ease": [0, 1, 1, 0, 0, 0], "ease_rank": [9, 2, 4, 9, 9, 9], "src_new": [0, 0, 0, 0, 0, 1],
                      "cg_top": [0, 0, 0, 2, 0, 0], "thin_top": [0, 0, 0, 0, 3, 0]})
    a = R.take(F, walk=3, ease=3, cg=1, thin=1)
    assert a.album.tolist() == [1, 2, 6] and a.src_walk.tolist() == [1, 0, 0] and a.src_ease.tolist() == [0, 1, 0]   # 2 stays by EASE alone and says so; the new release is never cut
    b = R.take(F, walk=9, ease=9, cg=2, thin=3)
    assert b.album.tolist() == [1, 2, 3, 4, 5, 6] and b.src_cg.tolist() == [0, 0, 0, 1, 0, 0] and b.src_thin.tolist() == [0, 0, 0, 0, 1, 0]
    G = pd.DataFrame({"fan": [7, 7, 8], "album": [1, 2, 1], "cg_top": [1, 0, 0], "thin_top": [0, 0, 0], "cg": [1.0, 0.5, 0.2]})
    assert "cg_top" in R.with_cg(G[["fan", "album"]], G, keep_tops=True) and "cg_top" not in R.with_cg(G[["fan", "album"]], G)


def test_a_finished_fit_is_kept_for_a_restart_and_only_for_the_same_job():
    import json, tempfile
    job = {"name": "x", "arm": "a", "release": "v1", "cutoffs": ["2026-08-15"], "seed": 1, "commit": "abc", "config": {"fans": 3000}}
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "a-s1.json")
        assert R.kept(f, job) is None                                                       # nothing kept yet
        R.keep(f, job, {"row": {"name": "x/a"}, "minutes": 3.0})
        assert R.kept(f, job) == {"row": {"name": "x/a"}, "minutes": 3.0}                   # the same job again: its result, no fit
        assert R.kept(f, {**job, "commit": "def"}) == {"row": {"name": "x/a"}, "minutes": 3.0}   # the restart may carry another commit string; the work is the same
        assert R.kept(f, {**job, "config": {"fans": 12000}}) is None and R.kept(f, {**job, "seed": 2}) is None   # another configuration or seed is another fit
        assert R.kept(f, {**job, "cutoffs": ["2026-09-15"]}) is None and R.kept(f, {**job, "val_kind": "confirm"}) is None
        open(f, "w").write("{half")                                                         # a file cut off mid-write is nothing kept
        assert R.kept(f, job) is None


def test_a_tried_setting_is_held_by_the_whole_of_its_job_and_a_pass_counts_its_starts():
    import tempfile
    job = {"name": "x", "release": "v1", "cutoffs": ["2026-08-15"], "config": {"table": "pick"}, "params": {"num_leaves": 31}, "at": [100, 200], "seed": 0, "gates": ["2026-08-15"]}
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "tune")
        assert R.held(f, job) is None
        R.hold(f, job, {"at": {"100": 1.5}})
        assert R.held(f, job) == {"at": {"100": 1.5}} and R.held(f, dict(reversed(list(job.items())))) == {"at": {"100": 1.5}}   # the same job, its keys in any order
        for other in ({"params": {"num_leaves": 63}}, {"at": [100]}, {"seed": 1}, {"gates": None}, {"config": {"table": "wide"}}):
            assert R.held(f, {**job, **other}) is None, other                                # anything else of it is another trial
        assert len(os.listdir(f)) == 1
        # A pass counts its starts where its next container reads them, and one start too many is refused (R5b: two restarts from nothing, a third queued).
        assert [R.started(d, 3) for _ in range(4)] == [1, 2, 3, None]
        R.ended(d); assert R.started(d, 3) == 1


def test_ranked_orders_each_fan_by_score():
    F = pd.DataFrame({"fan": [7, 7, 7, 8, 8], "album": [1, 2, 3, 4, 5]})
    r = R.ranked(F, [0.1, 0.9, 0.5, 2.0, 3.0], k=2)
    assert r[7].tolist() == [2, 3] and r[8].tolist() == [5, 4]


def test_bag_averages_the_scores_before_ranking():
    F = pd.DataFrame({"fan": [7, 7, 7, 8, 8], "album": [1, 2, 3, 4, 5]})
    a, b = [3.0, 0.0, 1.0, 1.0, 0.0], [0.0, 4.0, 1.0, 0.0, 3.0]    # means 1.5, 2, 1 and 0.5, 1.5: neither fit's own order
    r = R.ranked(F, R.bag([a, b]))
    assert r[7].tolist() == [2, 1, 3] and r[8].tolist() == [5, 4]


def test_fit_is_the_nights_and_repeats_with_its_seed():
    try: import lightgbm                                     # macOS wheels want libomp from Homebrew; the image has it
    except OSError: print("skipped here (no libomp): runs on Modal, app.py::rank_check"); return
    quiet()
    C = world(seed=1); first = C.groupby("album").t.min()
    F = R.table(C, T, list(range(1, 61)), first)
    a = R.fit([F], seed=0, n_estimators=20, min_child_samples=5); b = R.fit([F], seed=0, n_estimators=20, min_child_samples=5)
    up = R.fit([F], seed=0, grade=["new_band"], gain=4.0, n_estimators=20, min_child_samples=5)
    assert up.get_params()["label_gain"] == [0, 1, 4.0] and not np.array_equal(up.predict(F[recs.FEATURES]), a.predict(F[recs.FEATURES]))   # the grades reach the fit
    pa, pb = a.predict(F[recs.FEATURES]), b.predict(F[recs.FEATURES])
    assert len(pa) == len(F) and np.isfinite(pa).all() and np.array_equal(pa, pb) and pa.std() > 0
    got = a.get_params()
    assert got["objective"] == "lambdarank" and got["num_leaves"] == 63 and got["lambdarank_truncation_level"] == 100 and got["n_estimators"] == 20


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
