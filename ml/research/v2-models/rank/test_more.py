"""uv run -q --with numpy --with pandas --with scipy python ml/research/v2-models/rank/test_more.py

Each source and feature of more.py is cut at T: a purchase planted after T changes nothing, and the same purchase planted
before T does change what that piece says (so the plant reaches it and a missing cut would let it through)."""
import os, sys
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "bench"), os.path.join(HERE, "..", "..", "..", "local"), os.path.join(HERE, "..", "local")]
import more as M, recs
from test_rank import world, T, D

recs.log = lambda *a: None
FAN = 1


def setup():
    C = world(seed=3, fans=90, albums=420, each=40)
    C = C[C.t < T].reset_index(drop=True)                       # nothing after T but what a test plants
    rng = np.random.default_rng(0)
    fans, albums = np.sort(C.fan_id.unique()), np.sort(C.album.unique())
    unit = lambda n: (lambda x: (x / np.linalg.norm(x, axis=1, keepdims=True)).astype(np.float32))(rng.normal(size=(n, 8)))
    return C, unit(len(fans) + 1), pd.Index(np.r_[fans, 9999]), unit(len(albums) + 1), pd.Index(np.r_[albums, 8888])


C0, U, UI, V, VI = setup()


def run(C, fans=(FAN, 2, 3)):
    g = recs.Graph(C, T)
    base = {f: g.ents[:5] for f in fans}
    Mx, new = M.build(g, C, T, list(fans), base, U, UI, V, VI, temp=0.07)
    return Mx.sort_values(["fan", "album"]).reset_index(drop=True), new


def plant(C, rows):
    P = pd.DataFrame(rows, columns=["fan_id", "album", "t"]).assign(band_id=lambda d: (d.album % 60).astype(float), label_id=np.nan)
    return pd.concat([C, P[C.columns]], ignore_index=True).sort_values("t", kind="stable").reset_index(drop=True)


def other_and_album():
    """A co-buyer of FAN and a graph album FAN does not hold and the co-buyer has not bought."""
    mine = set(C0.album[C0.fan_id == FAN])
    held = C0.album.value_counts()
    u = int(C0[C0.album.isin(mine) & (C0.fan_id != FAN)].fan_id.iloc[0])
    theirs = set(C0.album[C0.fan_id == u])
    z = int(next(a for a in held.index[held >= 2] if a not in mine and a not in theirs))
    return u, z


BASE = run(C0)


def same(C, cols):
    got, new = run(C)
    pd.testing.assert_frame_equal(got[["fan", "album", *cols]], BASE[0][["fan", "album", *cols]])
    assert {f: sorted(v) for f, v in new.items()} == {f: sorted(v) for f, v in BASE[1].items()}


def moved(C, cols):
    got, _ = run(C)
    a, b = got.set_index(["fan", "album"])[cols], BASE[0].set_index(["fan", "album"])[cols]
    return not a.reindex(b.index).fillna(-1).equals(b.fillna(-1)) or len(a) != len(b)


def own_purchase(dt):
    mine = set(C0.album[C0.fan_id == FAN]); held = C0.album.value_counts()
    z = int(next(a for a in held.index[held >= 2] if a not in mine))
    return plant(C0, [(FAN, z, T + dt)])


def test_walk_with_the_graphs_own_edges_is_the_nights_walk():
    g = recs.Graph(C0, T)
    import scipy.sparse as sp
    H = sp.csr_matrix(np.eye(3, len(g.ents), dtype=np.float32)); selves = g.row.get_indexer([FAN, 2, 77777])
    W = M.Walks(g)
    np.testing.assert_allclose(W.run(H, selves, g.X, [W.step2(g.X)])[0], g.walk(H, selves), rtol=1e-6)


def test_wdecay_reads_no_own_purchase_from_T_on():
    same(own_purchase(D), ["src_wdecay"])
    assert moved(own_purchase(-D), ["src_wdecay"])


def test_xsim_reads_no_own_purchase_from_T_on():
    same(own_purchase(D), M.XSIM)
    assert moved(own_purchase(-D), M.XSIM)


def test_walk_recent_reads_no_edge_from_T_on():
    u, z = other_and_album()
    same(plant(C0, [(u, z, T + D)]), ["wr180", "wr365", "src_wr180", "src_wr365"])
    assert moved(plant(C0, [(u, z, T - D)]), ["wr180", "wr365"])


def test_nbr_recent_reads_no_edge_from_T_on():
    u, z = other_and_album()
    same(plant(C0, [(u, z, T + D)]), M.NBR)
    assert moved(plant(C0, [(u, z, T - D)]), M.NBR)


def test_knn_reads_no_neighbour_purchase_from_T_on():
    u, z = other_and_album()
    same(plant(C0, [(u, z, T + D)]), ["knn", "src_knn"])
    assert moved(plant(C0, [(u, z, T - D)]), ["knn"])


def test_cart_reads_no_purchase_from_T_on():
    seed = int(C0[C0.fan_id == FAN].sort_values("t").album.iloc[-1])           # FAN's newest purchase: a cart seed
    u = int(next(f for f in UI[:-1] if f != FAN and not ((C0.fan_id == f) & (C0.album == seed)).any()))
    mine, held = set(C0.album[C0.fan_id == FAN]), C0.album.value_counts()
    z = int(next(a for a in held.index[held >= 2] if a not in mine and not ((C0.fan_id == u) & (C0.album == a)).any()))
    Cs = plant(C0, [(u, seed, T - 3_600_000)])                                 # u's newest cart opens an hour before T with FAN's seed
    global BASE
    keep, BASE = BASE, run(Cs)
    try:
        same(plant(Cs, [(u, z, T + 3_600_000)]), ["cart", "src_cart"])         # an hour after T: the same cart, were carts read past T
        cart = lambda C: run(C)[0].set_index(["fan", "album"]).cart.get((FAN, z), 0.0)
        assert cart(plant(Cs, [(u, z, T - 2 * 3_600_000)])) > cart(Cs)        # before T it is one more co-cart for (FAN, z)
    finally:
        BASE = keep


def test_new_rows_are_the_sources_and_flags_say_which():
    got, new = BASE
    for f, albums in new.items():
        rows = got[(got.fan == f) & got.album.isin(albums)]
        assert len(rows) == len(albums) and (rows[M.FLAGS].sum(axis=1) > 0).all()
    assert all(got[c].nunique() > 1 for c in M.SCORES + M.XSIM + M.NBR), got.nunique()
    assert got.cg_new.notna().all()


def test_rerank_gives_a_built_table_its_own_ranks_and_take_keeps_more_sources_rows():
    import rank as R
    C = world(seed=3)
    was, recs.EASE_ITEMS = recs.EASE_ITEMS, 50                                         # most candidates outside EASE's core: no score, as on the real tables
    try:
        F = R.table(C, T, [1, 2, 3], C.groupby("album").t.min())
    finally:
        recs.EASE_ITEMS = was
    assert F.ease.isna().any() and F.ease.notna().any()
    F["cg"] = np.random.default_rng(1).normal(size=len(F)).astype(np.float32)
    F["cg_rank"] = F.groupby("fan").cg.rank(ascending=False).astype(np.float32)        # as recs2.with_cg ranks it
    G = R.rerank(F.sample(frac=1, random_state=0)).loc[F.index]
    for c in ("rp3_rank", "ease_rank", "cg_rank"):
        np.testing.assert_array_equal(G[c].to_numpy(), F[c].to_numpy().astype(np.float32), err_msg=c)
    W = F.assign(cg_top=0, thin_top=0, src_knn=np.int8(0)); W.loc[W.index[:3], ["src_walk", "src_ease", "src_new"]] = 0
    W.loc[W.index[:2], "src_knn"] = 1
    assert len(R.take(W)) == len(W) - 3 and len(R.take(W, more=("src_knn",))) == len(W) - 1


def test_the_nights_port_builds_the_arms_table():
    """Research 3's port (ml/local/recs2.py: sourced, more, widen, cut) against this round's own build of `cg2+src5` (more.build
    and the steps of train/app.py ar_table, restated here), on one small world: the same rows, every feature the arm read
    equal. The model's lists are made from the vectors (cg = U.V / temp, as the round checked the kept lists against them)."""
    import rank as R, recs2 as R2
    C = C0.assign(ent=C0.album); fans = [FAN, 2, 3, 4]; temp = 0.07              # `ent`, the scenes' item, as rank.table passes it
    A = pd.DataFrame({"ent_type": "a", "ent_id": np.sort(C.album.unique()), "first_purchase": C.groupby("album").t.min().sort_index().to_numpy()})
    was = (recs.N_WALK, recs.N_EASE, recs.EASE_ITEMS, R2.N_CG, R2.N_THIN)
    recs.N_WALK, recs.N_EASE, recs.EASE_ITEMS, R2.N_CG, R2.N_THIN = 30, 30, 200, 20, 10     # short lists, so the sources add rows to a 420-album world
    try:
        g = recs.Graph(C, T)
        rows = []
        for f in fans:
            mine = set(C.album[(C.fan_id == f) & (C.t < T)]); alb = np.array([a for a in g.ents if a not in mine])
            s = (V[VI.get_indexer(alb)] @ U[UI.get_loc(f)]) / temp; o = np.argsort(-s, kind="stable")
            top_, thin_ = np.zeros(len(alb), int), np.zeros(len(alb), int); top_[o[:20]] = np.arange(1, 21); thin_[o[20:30]] = np.arange(1, 11)
            rows.append(pd.DataFrame({"fan": f, "album": alb, "cg": s.astype(np.float32), "cg_top": top_, "thin_top": thin_}))
        L = pd.concat(rows, ignore_index=True)
        F0 = recs.cases(g, C, fans, A, extra=R2.extras(L, thin=True, cg_k=20, thin_k=10))
        # the round's: the kept table, more.build over it, the added rows from their own cases call, the reference's ranks kept, take
        base = R2.with_cg(F0, L, keep_tops=True)
        Mx, new = M.build(g, C, T, fans, {int(f): x.album.to_numpy() for f, x in base.groupby("fan")}, U, UI, V, VI, temp)
        assert new, "the sources add rows here"
        N = recs.cases(g, C, sorted(new), A, extra=new)
        N = N.merge(pd.DataFrame([(f, a) for f, v in new.items() for a in v], columns=["fan", "album"]), on=["fan", "album"]).drop(columns="src_extra")
        N = N.assign(src_walk=np.int8(0), src_ease=np.int8(0), src_new=np.int8(0), cg_top=0, thin_top=0, src_cg=np.int8(0), src_thin=np.int8(0), cg=np.nan)
        F = pd.concat([base.assign(old=True), N.assign(old=False)], ignore_index=True).merge(Mx, on=["fan", "album"], how="left", validate="one_to_one")
        F["cg"] = np.where(F.old, F.cg, F.cg_new).astype(np.float32)
        F = F.drop(columns=["old", "cg_new"]); F["cg_rank"] = F.cg_rank.fillna(F.cg.groupby(F.fan.to_numpy()).rank(ascending=False)).astype(np.float32)
        want = R.take(F, walk=30, ease=30, cg=20, thin=10, more=tuple(M.FLAGS))
        # the night's
        got = R2.cut(R2.with_cg(R2.widen(F0, g, C, A, R2.sourced(g, C, U, UI)), L, keep_tops=True, missing=True))
    finally:
        recs.N_WALK, recs.N_EASE, recs.EASE_ITEMS, R2.N_CG, R2.N_THIN = was
    cols = list(dict.fromkeys(recs.FEATURES + R2.CG_FEATURES + R2.SRC_FEATURES))
    a, b = got.sort_values(["fan", "album"]).reset_index(drop=True), want.sort_values(["fan", "album"]).reset_index(drop=True)
    assert len(a) > len(base) and (a[["fan", "album"]].to_numpy() == b[["fan", "album"]].to_numpy()).all(), (len(a), len(b))
    pd.testing.assert_frame_equal(a[cols], b[cols], check_dtype=False, rtol=1e-5, atol=1e-6)


if __name__ == "__main__":
    for n, f in list(globals().items()):
        if n.startswith("test_"):
            f(); print("ok", n)
