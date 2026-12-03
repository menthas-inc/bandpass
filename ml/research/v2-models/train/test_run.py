"""A run's self-check: two tiny runs on CPU, and every recorded signal read back from the run folder.
`python ml/research/v2-models/train/test_run.py` (torch, lightning, tensorboard, numpy, pandas, scipy)."""
import glob, json, os, sys, tempfile, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "bench"), os.path.join(HERE, "..", "..", "..", "cg")]   # the model's code is production's since spec 025 (ml/cg)
import bench as B, data as D, run as R  # noqa: E402

DAY = D.DAY
T = 2_000 * DAY


def world(seed=0):
    """Two scenes of 15 albums each; a fan buys inside one scene, a cart a week, before and after T."""
    rng = np.random.default_rng(seed); rows = []
    for f in range(1, 61):
        scene = f % 2
        for w in range(8):
            for a in rng.choice(15, 2, replace=False):
                band = scene * 10 + a % 3 if a < 10 else 1000 + scene * 15 + a      # albums 10 to 14 are each their own band: new-band targets
                rows.append((f, 100 + scene * 15 + a, band, T + (w - 6) * 7 * DAY + rng.integers(0, 3_600_000)))
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": t} for f, a, b, t in rows])
    return C.sort_values("t").drop_duplicates(["fan_id", "album"])


def read(run_dir):
    m = pd.read_csv(os.path.join(run_dir, "csv", "metrics.csv"))
    return m, json.load(open(os.path.join(run_dir, "card.json")))


def test_overfit_run_records_everything():
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat, fans=range(1, 11))
    with tempfile.TemporaryDirectory() as d:
        card = R.fit({"epochs": 150, "batch": 16, "uniform": 16, "lr": 0.03, "warmup": 5, "dim": 16, "log_every": 5, "hist_every": 50, "workers": 0, "name": "overfit"},
                     cat, fans, {"overfit": True}, d, card={"commit": "test"}, accelerator="cpu")
        m, read_card = read(d)
        last = m.ffill().iloc[-1]
        assert last["val/hidden_first"] == 1.0 and last[R.MONITOR] == 1.0, last[["val/hidden_first", R.MONITOR]]   # ten fans, learned by heart
        assert m["train/loss"].dropna().iloc[-1] < 0.1 < m["train/loss"].dropna().iloc[0]
        for col in ("train/loss", "train/temperature", "train/positive_first", "train/owned_negatives", "lr-AdamW", "grad/emb_id", "weight/emb_id",
                    "update/emb_id", "grad/emb_band", "grad/age", "val/masked_loss", "health/item_effective_rank", "health/item_norm_by_popularity"):
            assert col in m and m[col].notna().any(), col
        assert m["update/emb_id"].dropna().gt(0).all() and m["grad/emb_id"].dropna().gt(0).all()
        assert glob.glob(os.path.join(d, "tb", "events.out.tfevents.*")) and os.path.exists(os.path.join(d, "ckpt", "last.ckpt"))
        assert read_card == card and card["commit"] == "test" and card["config"]["name"] == "overfit" and card["cutoff"] == str(np.datetime64(T, "ms"))[:10]
        assert card["stopped_early"] is False and card["epochs_run"] == 150 and card["sizes"]["id"] == 30


def test_correction_strength_scales_the_log_counts():
    import torch
    C = world(); cat = D.Catalog(C, T)
    cfg = {**R.DEFAULTS, "batch": 16, "uniform": 8, "dim": 8}
    full = R.CG(cfg, cat, {"overfit": True}).logq[cat.ids]
    p = torch.as_tensor(cat.count[cat.ids], dtype=torch.float); p = p / p.sum()
    assert torch.allclose(full, torch.log(16 * p + 8 / len(cat.ids)))            # expected draws of each album among a step's negatives
    assert torch.allclose(R.CG({**cfg, "correction": 0.5}, cat, {"overfit": True}).logq[cat.ids], 0.5 * full)
    assert (R.CG({**cfg, "correction": 0.0}, cat, {"overfit": True}).logq[cat.ids] == 0).all()
    assert full.max() > full.min()                                               # a popular album is corrected more than a rare one


def test_hard_negatives_enter_the_loss():
    import torch
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat, fans=range(1, 21)); hard = D.Hard(cat, fans)
    rng = np.random.default_rng(0)
    batch = D.collate([D.example(fans, i, rng, hard=hard, hard_kind="twostep", hard_n=4) for i in range(len(fans))])
    cfg = {**R.DEFAULTS, "batch": 16, "uniform": 8, "dim": 8, "correction": 0.0, "hard": "twostep", "hard_n": 4}
    torch.manual_seed(0); m = R.CG(cfg, cat, {"overfit": True})
    torch.manual_seed(1); with_hard = m._loss(batch)[0]
    hl, hv = m._hard
    assert hl.shape == (len(batch["pos"]), 4) and hv.any() and not (batch["hard"] == batch["pos"][:, None]).any()
    plain = {k: v for k, v in batch.items() if k != "hard"}
    torch.manual_seed(1); without = m._loss(plain)[0]                                # the same uniform draw, the fans' own negatives left out
    assert with_hard > without                                                       # more negatives in the softmax: the loss can only rise
    gone = dict(batch, hard=torch.zeros_like(batch["hard"]))                         # all padding: as if there were none
    torch.manual_seed(1); assert torch.allclose(m._loss(gone)[0], without, atol=1e-6)
    with tempfile.TemporaryDirectory() as d:
        R.fit({"epochs": 3, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 1, "hist_every": 50, "workers": 0, "correction": 0.0,
               "hard": "exposed", "hard_n": 4}, cat, fans, {"overfit": True}, d, accelerator="cpu")
        mm, _ = read(d)
        assert mm["train/hard_found"].dropna().between(0, 1).all() and mm["train/hard_found"].dropna().max() > 0 and "train/hard_above_positive" in mm


def test_topology_options_train_and_layers_get_their_own_rate():
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat, fans=range(1, 21))
    with tempfile.TemporaryDirectory() as d:
        card = R.fit({"epochs": 30, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 1, "hist_every": 50, "workers": 0, "correction": 0.5,
                      "untied": True, "fan_mlp": 16, "item_mix": "gate"}, cat, fans, {"overfit": True}, d, accelerator="cpu")
        m, _ = read(d)
        for col in ("grad/held_id", "grad/gate", "grad/mlp", "update/mlp", "lr-AdamW/pg1", "lr-AdamW/pg2"):
            assert col in m and m[col].notna().any(), col
        both = m[["lr-AdamW/pg1", "lr-AdamW/pg2"]].dropna()
        assert np.allclose(both["lr-AdamW/pg2"] * 10, both["lr-AdamW/pg1"])            # the layers at a tenth of the tables' rate, all the way
        assert m["grad/mlp"].dropna().gt(0).any() and m["grad/gate"].dropna().gt(0).any()
        assert m["train/loss"].dropna().iloc[-1] < m["train/loss"].dropna().iloc[0] and card["config"]["untied"] is True
    with tempfile.TemporaryDirectory() as d:
        R.fit({"epochs": 2, "batch": 16, "uniform": 8, "dim": 8, "log_every": 1, "workers": 0, "fan_mlp": 16, "lr": 0.02, "lr_dense": 0.005},
              cat, fans, {"overfit": True}, d, accelerator="cpu")
        m, _ = read(d)
        both = m[["lr-AdamW/pg1", "lr-AdamW/pg2"]].dropna()
        assert np.allclose(both["lr-AdamW/pg2"] * 4, both["lr-AdamW/pg1"])             # or at the rate it is given
        assert m["grad/emb_id"].dropna().gt(0).any()                                    # ids learn when they are shown
    with tempfile.TemporaryDirectory() as d:
        card = R.fit({"epochs": 2, "batch": 16, "uniform": 8, "dim": 8, "log_every": 1, "workers": 0, "lr": 0.02, "id_drop": 1.0},
                     cat, fans, {"overfit": True}, d, accelerator="cpu")
        m, _ = read(d)
        assert card["config"]["id_drop"] == 1.0 and m["grad/emb_id"].dropna().eq(0).all()   # every id hidden in training: the id table gets no gradient
        assert m["grad/emb_band"].dropna().gt(0).any()                                  # and the band has to carry the album


def test_forward_run_scores_on_the_benchmark_and_stops_early():
    C = world(); cat = D.Catalog(C, T)
    val_fans = [f for f in range(1, 61) if f % 3 == 0]
    cs = B.cases(C, T, val_fans)
    train = D.Fans(C, cat, fans=[f for f in range(1, 61) if f % 3])
    val = {"cases": cs, "fans": D.Fans(C, cat, fans=cs.fans), "base": {int(f): np.array([], int) for f in cs.fans},
           "controls": {"none": {int(f): np.array([], int) for f in cs.fans}}}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit({"epochs": 40, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 5, "dim": 16, "log_every": 2, "hist_every": 20, "workers": 0, "patience": 3,
                      "k": 2, "depth": 1, "heads": 2, "val_every": 1.0}, cat, train, val, d, accelerator="cpu")
        m, _ = read(d)
        for col in (R.MONITOR, "val/recall100", "val/recall300_new_band", "val/adds300", "health/vector_cosine", "health/vector_share_max", "grad/layer_0", "grad/queries"):
            assert col in m and m[col].notna().any(), col
        assert m[R.MONITOR].max() == 100.0            # 30 albums: any top 300 holds every target, so the forward metric is at its ceiling
        assert m["val/recall100"].max() == 100.0 and card["stopped_early"] is True and card["epochs_run"] < 40
        assert m["val/adds300"].dropna().iloc[-1] == 100.0     # against an empty base and an empty control, all of it is added
        import pickle
        ranked = pickle.load(open(os.path.join(d, "ranked.pkl"), "rb"))                 # the best checkpoint's lists, as the leaderboard will read them
        assert set(ranked) == set(cs.fans.tolist()) and card["row"]["recall@300"][0] == 100.0
        own = {f: set(cs.hist[f][0].tolist()) for f in ranked}
        assert all(not own[f] & set(r.tolist()) for f, r in ranked.items())             # nothing a fan holds is in their list


def thin_world():
    """`world` with two albums of two buyers each before T (no id of their own), each bought by a validation fan after T."""
    rows = [(2, 900, 0, -20), (4, 900, 0, -19), (1, 901, 10, -20), (3, 901, 10, -19), (6, 900, 0, 1), (9, 901, 10, 1)]
    more = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": T + d * DAY} for f, a, b, d in rows])
    return pd.concat([world(), more]).sort_values("t")


def test_pool_all_draws_hides_and_lists_albums_with_no_id():
    import torch
    C = thin_world(); cat = D.Catalog(C, T); thin = cat.rows([900, 901])
    assert (cat.id_of[thin] == 0).all() and cat.sizes["id"] == 30
    cfg = {**R.DEFAULTS, "batch": 16, "uniform": 8, "dim": 8}
    ids, every = R.CG(cfg, cat, {"overfit": True}), R.CG({**cfg, "pool": "all"}, cat, {"overfit": True})
    assert len(ids.ids) == 30 and not set(thin) & set(ids.ids.tolist())                 # as before: a list is drawn from albums with an id
    assert len(every.ids) == 32 and set(thin) <= set(every.ids.tolist())                # every album sold before T
    assert torch.isfinite(every.logq[thin]).all() and (every.at[thin] >= 0).all()       # a thin album has its expected draws and its place among the scores
    p = torch.as_tensor(cat.count[1:], dtype=torch.float); p = p / p.sum()
    assert torch.allclose(every.logq[1:], torch.log(16 * p + 8 / 32))                   # the correction counts every album in the pool
    fans = D.Fans(C, cat, fans=[1, 2, 3, 4])
    hidden = lambda c: {int(e["pos"]) for i in range(4) for e in (R.Examples(fans, c)[i] for _ in range(80)) if e is not None}
    assert not set(thin) & hidden(cfg) and set(thin) <= hidden({**cfg, "pool": "all"})  # and can be the album that is hidden


def test_a_finished_runs_weights_are_scored_under_another_pool():
    import pickle
    C = thin_world(); cat = D.Catalog(C, T)
    val_fans = [f for f in range(1, 61) if f % 3 == 0]
    cs = B.cases(C, T, val_fans)
    train = D.Fans(C, cat, fans=[f for f in range(1, 61) if f % 3])
    val = {"cases": cs, "fans": D.Fans(C, cat, fans=cs.fans), "base": {int(f): np.array([], int) for f in cs.fans},
           "controls": {"none": {int(f): np.array([], int) for f in cs.fans}}}
    cfg = {"epochs": 3, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0}
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as e:
        first = R.fit(cfg, cat, train, val, d, accelerator="cpu")
        a = pickle.load(open(os.path.join(d, "ranked.pkl"), "rb"))
        assert not any({900, 901} & set(r.tolist()) for r in a.values()) and first["row"]["recall@300"][0] < 100.0   # the two thin targets cannot be listed
        best = [f for f in glob.glob(os.path.join(d, "ckpt", "*.ckpt")) if not f.endswith("last.ckpt")][0]
        card = R.fit({**cfg, "pool": "all"}, cat, train, val, e, accelerator="cpu", weights=best)
        b = pickle.load(open(os.path.join(e, "ranked.pkl"), "rb"))
        assert card["steps"] == 0 and card["weights"] == best and card["config"]["pool"] == "all" and json.load(open(os.path.join(e, "card.json"))) == card
        assert 900 in b[6] and 901 in b[9] and card["row"]["recall@300"][0] == 100.0    # 32 albums: with the thin ones in the pool every target is listed
        for f in a:                                                                      # the same weights: the albums with an id keep their order
            assert [x for x in b[f].tolist() if x not in (900, 901)] == a[f].tolist(), f


def test_list_from_last_draws_the_list_from_the_last_step():
    import pickle, torch
    C = world(); cat = D.Catalog(C, T)
    cs = B.cases(C, T, [f for f in range(1, 61) if f % 3 == 0])
    train = D.Fans(C, cat, fans=[f for f in range(1, 61) if f % 3])
    val = {"cases": cs, "fans": D.Fans(C, cat, fans=cs.fans), "base": {int(f): np.array([], int) for f in cs.fans},
           "controls": {"none": {int(f): np.array([], int) for f in cs.fans}}}
    cfg = {"epochs": 4, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100}
    lists = lambda d: pickle.load(open(os.path.join(d, "ranked.pkl"), "rb"))
    step = lambda f: torch.load(f, map_location="cpu", weights_only=False)["global_step"]
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as e, tempfile.TemporaryDirectory() as g:
        card = R.fit({**cfg, "list_from": "last"}, cat, train, val, d, accelerator="cpu")
        last = os.path.join(d, "ckpt", "last.ckpt"); best = [f for f in glob.glob(os.path.join(d, "ckpt", "*.ckpt")) if not f.endswith("last.ckpt")][0]
        assert step(best) < step(last) == card["steps"] and card["config"]["list_from"] == "last"   # 30 albums: recall is at its ceiling from the first check, so "best" is the first
        at_last = R.fit(cfg, cat, train, val, e, accelerator="cpu", weights=last)
        R.fit(cfg, cat, train, val, g, accelerator="cpu", weights=best)
        mine, b, c = lists(d), lists(e), lists(g)
        assert all(mine[f].tolist() == b[f].tolist() for f in mine)                     # the run's list is the last step's
        assert any(mine[f].tolist() != c[f].tolist() for f in mine)                     # and not the best checkpoint's
        assert at_last["weights_step"] == card["steps"]                                 # a scored checkpoint says which step it is


def forward_world(C):
    cat = D.Catalog(C, T)
    cs = B.cases(C, T, [f for f in range(1, 61) if f % 3 == 0])
    train = D.Fans(C, cat, fans=[f for f in range(1, 61) if f % 3])
    return cat, cs, train, {"cases": cs, "fans": D.Fans(C, cat, fans=cs.fans), "base": {int(f): np.array([], int) for f in cs.fans},
                            "controls": {"none": {int(f): np.array([], int) for f in cs.fans}}}


def test_each_check_is_scored_on_two_halves_and_the_card_says_what_choosing_on_one_buys():
    cat, cs, train, val = forward_world(thin_world())                                   # two targets no list can hold: recall is under its ceiling
    cfg = {"epochs": 3, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit(cfg, cat, train, val, d, accelerator="cpu")
        m, _ = read(d)
        checks = m.dropna(subset=[R.MONITOR])
        fans = sorted(set(cs.targets.fan.tolist()))
        na = sum(R.side(f) for f in fans); nb = len(fans) - na
        assert na > 0 and nb > 0 and len(checks) == 3
        both = (na * checks["val/recall300_a"] + nb * checks["val/recall300_b"]) / (na + nb)
        assert np.allclose(both, checks[R.MONITOR]) and checks[R.MONITOR].max() < 100.0   # the two halves are the whole, fan for fan
        assert card["pick"] == R.pick(checks["val/recall300_a"], checks["val/recall300_b"]) and card["pick"]["checks"] == 3
    # Half a peaks at its second check, where b is at its worst; b peaks at its last. Chosen on a, b reads 1 against its last 4;
    # chosen on b, a reads its own last. On the half that chose, the same checks look 3 and 0 better than the last.
    assert R.pick([1, 5, 2], [3, 1, 4]) == {"gain": -1.5, "on_itself": 1.5, "checks": 3, "best_check": [1, 2]}


def test_a_run_whose_container_is_taken_back_goes_on_with_its_checks_and_its_tail():
    """A GPU function cannot opt out of being taken back (Modal). A measured run that goes on from its kept checkpoint has every
    check it made before (the two halves, the tail's average), not only those after: they ride in the checkpoint."""
    cat, cs, train, val = forward_world(thin_world())
    cfg = {"epochs": 4, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100, "keep_every": 1, "avg_tail": 1.0, "list_from": "last"}
    with tempfile.TemporaryDirectory() as d:
        was = R.CG.on_train_epoch_start
        def taken_back(self):
            if self.current_epoch == 3: raise RuntimeError("taken back")
        R.CG.on_train_epoch_start = taken_back
        try:
            try: R.fit(cfg, cat, train, val, d, accelerator="cpu")
            except RuntimeError as e: assert str(e) == "taken back"
            else: raise AssertionError("the first run was not stopped")
        finally: R.CG.on_train_epoch_start = was
        assert os.path.exists(os.path.join(d, "resume", "last.ckpt"))
        card = R.fit(cfg, cat, train, val, d, accelerator="cpu")
        assert card["resumed_at"] == 3 * (len(train) // 16) and card["epochs_run"] == 4
        assert card["pick"]["checks"] == 4 and card["avg"]["checks"] == 4, (card["pick"], card["avg"]["checks"])
        assert not os.path.exists(os.path.join(d, "resume")) and os.path.exists(os.path.join(d, "ckpt", "last.ckpt"))


def test_avg_tail_averages_the_tail_checks_weights_and_lists_from_them():
    import pickle, torch
    cat, cs, train, val = forward_world(world())
    cfg = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100, "list_from": "last"}
    lists = lambda d, name="ranked.pkl": pickle.load(open(os.path.join(d, name), "rb"))
    sd = lambda f: torch.load(f, map_location="cpu", weights_only=False)["state_dict"]
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as e:
        card = R.fit({**cfg, "avg_tail": 1.0}, cat, train, val, d, accelerator="cpu")   # both checks: the end of each epoch
        first = sd([f for f in glob.glob(os.path.join(d, "ckpt", "*.ckpt")) if not f.endswith("last.ckpt")][0]); last = sd(os.path.join(d, "ckpt", "last.ckpt"))
        avg = torch.load(os.path.join(d, "ckpt", "avg.pt"), map_location="cpu")
        k = "m.emb.band.weight"
        assert not torch.equal(first[k], last[k]) and torch.allclose(avg[k], (first[k] + last[k]) / 2, atol=1e-6)   # the mean of the two checks' weights
        assert card["avg"]["checks"] == 2 and "recall@300" in card["avg"]["row"]["all"] and "buyers_5_49" in card["avg"]["row"]
        assert any(lists(d)[f].tolist() != lists(d, "ranked_avg.pkl")[f].tolist() for f in lists(d))    # a different list from the last step's
        L = R.lists(card["config"], cat, val["fans"], os.path.join(d, "ckpt", "avg.pt"), k=5)     # the averaged weights as a source for the ranker
        for f, x in L[L.cg_top > 0].sort_values("cg_top").groupby("fan"):
            assert x.album.tolist() == lists(d, "ranked_avg.pkl")[f][:5].tolist(), f       # the same list the run drew from them
        one = R.fit({**cfg, "avg_tail": 0.01}, cat, train, val, e, accelerator="cpu")   # the tail is the last check alone
        assert one["avg"]["checks"] == 1 and all(lists(e)[f].tolist() == lists(e, "ranked_avg.pkl")[f].tolist() for f in lists(e))
        assert "avg" not in R.fit(cfg, cat, train, val, tempfile.mkdtemp(), accelerator="cpu")           # off unless asked


def test_lists_give_the_ranker_the_models_top_albums_its_thin_ones_and_its_score_for_any_candidate():
    import pickle
    C = thin_world(); cat, cs, train, val = forward_world(C)
    cfg = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100, "list_from": "last"}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit(cfg, cat, train, val, d, accelerator="cpu")
        ranked = pickle.load(open(os.path.join(d, "ranked.pkl"), "rb"))                 # the run's own list: the same weights, albums with an id
        fans = val["fans"]; own = {int(f): set(cs.hist[f][0].tolist()) for f in fans.fans}
        some = [int(a) for a in cat.albums[:6]]                                         # six albums the catalogue knows, beside the two thin ones and one it does not
        want = {int(f): np.array([a for a in (900, 901, *some, 10**9) if a not in own[int(f)]]) for f in fans.fans}
        L = R.lists(card["config"], cat, fans, os.path.join(d, "ckpt", "last.ckpt"), want, k=5)
        assert not L.duplicated(["fan", "album"]).any() and set(L.fan) == set(own)
        for f, x in L.groupby("fan"):
            top = x[x.cg_top > 0].sort_values("cg_top")
            assert top.album.tolist() == ranked[f][:5].tolist() and top.cg_top.tolist() == [1, 2, 3, 4, 5]   # the model's first five, in its order
            assert top.cg.is_monotonic_decreasing and not set(x.album) & own[f]         # best first; nothing the fan holds
            thin = x[x.thin_top > 0]
            assert set(thin.album) == {900, 901} - own[f] and not (thin.cg_top > 0).any()   # the two albums with no id, in a list of their own
            asked = set(want[f].tolist()) - {10**9}
            assert len(asked) >= 3 and asked <= set(x.album) and 10**9 not in set(x.album) and x.cg.notna().all()   # a score for every candidate asked for that the catalogue knows


def test_pool_thin_lists_only_the_albums_with_no_id():
    import pickle
    C = thin_world(); cat = D.Catalog(C, T); thin = set(cat.rows([900, 901]).tolist())
    cfg = {**R.DEFAULTS, "batch": 16, "uniform": 8, "dim": 8}
    assert set(R.CG({**cfg, "pool": "thin"}, cat, {"overfit": True}).ids.tolist()) == thin   # the pool is the albums without an id, and nothing else
    val_fans = [f for f in range(1, 61) if f % 3 == 0]
    cs = B.cases(C, T, val_fans)
    train = D.Fans(C, cat, fans=[f for f in range(1, 61) if f % 3])
    val = {"cases": cs, "fans": D.Fans(C, cat, fans=cs.fans), "base": {int(f): np.array([], int) for f in cs.fans},
           "controls": {"none": {int(f): np.array([], int) for f in cs.fans}}}
    fit = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0}
    with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as e:
        R.fit(fit, cat, train, val, d, accelerator="cpu")
        best = [f for f in glob.glob(os.path.join(d, "ckpt", "*.ckpt")) if not f.endswith("last.ckpt")][0]
        R.fit({**fit, "pool": "thin"}, cat, train, val, e, accelerator="cpu", weights=best)
        b = pickle.load(open(os.path.join(e, "ranked.pkl"), "rb"))
        assert all(set(r.tolist()) <= {900, 901} for r in b.values()) and 900 in b[6] and 901 in b[9]   # a list of thin albums alone finds both thin targets


def test_a_training_without_validation_ends_on_the_weights_the_measured_training_ends_on():
    """Spec 025: the night trains with no validation fans (there are none for today). One epoch, so the research run's one
    validation comes after its last step: the two must then hold the same weights, and list the same albums."""
    import torch
    from safetensors.torch import load_file
    C = thin_world(); cat, cs, train, val = forward_world(C)
    cfg = {"epochs": 1, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "val_every": 1.0, "patience": 100, "list_from": "last", "seed": 3}
    with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
        R.fit(cfg, cat, train, val, a, accelerator="cpu")
        card = R.fit(cfg, cat, train, None, b, accelerator="cpu")
        assert card["steps"] > 1 and card["last_saved"] and not os.path.exists(os.path.join(b, "ckpt")) and not glob.glob(os.path.join(b, "*.pkl"))   # no checkpoint, no pickle
        was = torch.load(os.path.join(a, "ckpt", "last.ckpt"), map_location="cpu", weights_only=False)["state_dict"]
        now = load_file(os.path.join(b, "weights.safetensors"))
        assert now and all(torch.equal(was[k], v) for k, v in now.items()), "the same training, step for step"
        # Listed from the saved weights and a catalogue read back from its file, as the night will.
        cat.save(os.path.join(b, "catalog.npz")); back = D.Catalog.load(os.path.join(b, "catalog.npz"))
        fans = val["fans"]; want = {int(f): cat.albums[:6] for f in fans.fans}
        L1 = R.lists(card["config"], cat, fans, os.path.join(a, "ckpt", "last.ckpt"), want, k=5)
        L2 = R.lists(card["config"], back, fans, os.path.join(b, "weights.safetensors"), want, k=5)
        assert len(L1) and L1.equals(L2)


def test_the_nights_reading_of_purchases_is_the_benchmarks():
    """Spec 025: ml/cg reads a release for the weekly training without the benchmark; it must read what the round measured on."""
    rng = np.random.default_rng(0); n = 400
    P = pd.DataFrame({"fan_id": rng.integers(1, 30, n), "item_type": rng.choice(["a", "t", "p"], n, p=[0.6, 0.35, 0.05]), "item_id": rng.integers(1, 80, n),
                      "album": np.where(rng.random(n) < 0.7, rng.integers(1, 40, n).astype(float), np.nan), "band_id": rng.integers(1, 9, n).astype(float),
                      "label_id": np.where(rng.random(n) < 0.3, 5.0, np.nan), "genre_id": rng.integers(0, 4, n).astype(float),
                      "purchased": np.where(rng.random(n) < 0.9, rng.integers(1, 50, n) * float(DAY), np.nan), "is_person": rng.random(n) < 0.05})
    a, b = D.purchases(P), B.purchases(P)
    assert len(a) > 50 and (a.album < 0).any() and a.equals(b)


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
