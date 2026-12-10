"""The candidate model's training as the night runs it (spec 025): `python ml/cg/test_fit.py` (torch, lightning, safetensors, numpy, pandas).
No benchmark is on the path here: a run that reached for it would fail to import it."""
import json, os, sys, tempfile, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data as D, run as R  # noqa: E402

DAY = D.DAY
T = 2_000 * DAY


def world(seed=0):
    rng = np.random.default_rng(seed); rows = []
    for f in range(1, 41):
        for w in range(6):
            for a in rng.choice(12, 2, replace=False):
                rows.append((f, 100 + (f % 2) * 12 + a, (f % 2) * 10 + a % 3, T + (w - 6) * 7 * DAY + rng.integers(0, 3_600_000)))
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": t} for f, a, b, t in rows])
    return C.sort_values("t").drop_duplicates(["fan_id", "album"])


def test_a_training_with_no_validation_keeps_its_last_step_as_numbers_and_needs_no_benchmark():
    from safetensors.torch import load_file
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat)
    cfg = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit(cfg, cat, fans, None, d, accelerator="cpu")
        assert "bench" not in sys.modules                                   # never reached for
        assert sorted(os.listdir(d)) == ["card.json", "csv", "weights.safetensors"], os.listdir(d)   # the weights, the card, the loss by step; no checkpoint, no pickle
        w = load_file(os.path.join(d, "weights.safetensors"))
        assert w and all(np.isfinite(v.numpy()).all() for v in w.values())
        assert card["last_saved"] and card["steps"] == 2 * (len(fans) // 16) and json.load(open(os.path.join(d, "card.json")))["steps"] == card["steps"]
        L = R.lists(card["config"], cat, fans, os.path.join(d, "weights.safetensors"), k=3)
        assert set(L.fan) == set(fans.fans.tolist()) and (L.groupby("fan").cg_top.max() == 3).all()


def test_a_training_whose_container_is_taken_back_goes_on_from_its_last_kept_epoch():
    """Modal can take a container back at any time and starts the function again (a GPU function cannot opt out). A training
    keeps a checkpoint every `keep_every` epochs and says so through `kept` (the volume's commit); started again in the same
    folder it goes on from there, ends on the same step as one never stopped, and leaves no checkpoint behind."""
    from safetensors.torch import load_file
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat); per = len(fans) // 16
    cfg = {"epochs": 6, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "keep_every": 2}
    with tempfile.TemporaryDirectory() as d:
        kept, seen = [], []
        was = R.CG.on_train_epoch_start
        def taken_back(self):
            seen.append(self.current_epoch)
            if self.current_epoch == 5: raise RuntimeError("taken back")
        R.CG.on_train_epoch_start = taken_back
        try:
            try: R.fit(cfg, cat, fans, None, d, accelerator="cpu", kept=lambda: kept.append(sorted(os.listdir(os.path.join(d, "resume")))))
            except RuntimeError as e: assert str(e) == "taken back"
            else: raise AssertionError("the first run was not stopped")
        finally: R.CG.on_train_epoch_start = was
        assert kept == [["last.ckpt"], ["last.ckpt"]], kept                  # after epochs 2 and 4: one file, written over
        assert not os.path.exists(os.path.join(d, "weights.safetensors"))
        seen.clear(); R.CG.on_train_epoch_start = lambda self: seen.append(self.current_epoch)
        try: card = R.fit(cfg, cat, fans, None, d, accelerator="cpu")
        finally: R.CG.on_train_epoch_start = was
        assert seen == [4, 5], seen                                         # epochs 0 to 3 were not trained again
        assert (card["steps"], card["resumed_at"]) == (6 * per, 4 * per), card
        assert sorted(os.listdir(d)) == ["card.json", "csv", "weights.safetensors"], os.listdir(d)
        w = load_file(os.path.join(d, "weights.safetensors")); assert all(np.isfinite(v.numpy()).all() for v in w.values())
    with tempfile.TemporaryDirectory() as d:                                # a run never stopped says so, and a run told to keep nothing keeps nothing
        assert R.fit({**cfg, "epochs": 2}, cat, fans, None, d, accelerator="cpu")["resumed_at"] is None
        calls = []; R.fit({**cfg, "epochs": 2, "keep_every": 0}, cat, fans, None, os.path.join(d, "none"), accelerator="cpu", kept=lambda: calls.append(1)); assert not calls


def late_world():
    """world() and album 999, first sold a week before T to six fans: in a cart of four weeks before T it did not exist yet."""
    C = world()
    late = pd.DataFrame([{"fan_id": f, "album": 999, "band_id": 50.0, "label_id": np.nan, "t": T - 7 * DAY + f * 60_000} for f in range(1, 7)])
    return pd.concat([C, late]).sort_values("t").drop_duplicates(["fan_id", "album"]).reset_index(drop=True)


def timed(C, cat):
    cat.first, cat.sales = D.album_times(C, cat)
    return cat


def test_an_album_first_sold_after_an_examples_date_is_never_its_negative():
    import torch
    C = late_world(); cat = timed(C, D.Catalog(C, T)); late, old = (int(x) for x in cat.rows([999, 100]))
    assert cat.id_of[late] > 0
    m = R.CG({**R.DEFAULTS, "batch": 2, "uniform": 64, "dim": 8, "album_age": True}, cat, {"overfit": True})
    # Row 0 bought 999 a day before T; row 1's hidden cart is four weeks before T, when 999 had no sale. Neither holds 100.
    b = {"ctx": torch.tensor([[old + 1, 0], [old + 2, 0]]), "age": torch.tensor([[15, 0], [15, 0]]), "pos": torch.tensor([late, old]),
         "hidden": torch.tensor([[late], [old]]), "ref": torch.tensor([T - DAY, T - 28 * DAY])}
    for seed in range(5):
        torch.manual_seed(seed)
        _, _, _, valid, mine = m._loss(b)
        neg = m._neg
        assert not valid[1][neg == late].any()                                   # never a negative for the example dated before its first sale
        assert valid[0][neg == old].all()                                        # an album that existed at both dates stays a negative for the row that does not hold it
        born = cat.first[m.ids.numpy()] < T - 28 * DAY                          # every album with a sale before row 1's date, and not its own
        cols = torch.as_tensor(born)[m.at[neg].clamp(min=0)] & (neg != old) & (neg != old + 2)
        assert valid[1][cols].all()
    plain = R.CG({**R.DEFAULTS, "batch": 2, "uniform": 64, "dim": 8}, cat, {"overfit": True})
    torch.manual_seed(0); _, _, _, valid, _ = plain._loss(b)
    assert valid[1][plain._neg == late].all()                                    # off by default: the plain model masks nothing new


def test_the_month_of_sales_on_a_grid_is_the_exact_count_at_the_grid_and_age_is_the_same_at_any_date():
    import torch
    C = late_world(); cat = timed(C, D.Catalog(C, T))
    cfg = {**R.DEFAULTS, "dim": 8, "album_age": True}
    exact, grid = R.CG({**cfg, "album_vel": True}, cat, {"overfit": True}), R.CG({**cfg, "album_vel": "grid"}, cat, {"overfit": True})
    rows = exact.ids
    on = torch.tensor([T - k * 30 * DAY for k in range(0, 8)])                  # the grid's own dates: the cutoff and every 30 days before it
    (ea, ev), ealive = exact._times(on, rows); (ga, gv), galive = grid._times(on, rows)
    assert torch.equal(ev[1], gv[1]) and torch.equal(ea[1], ga[1]) and torch.equal(ealive, galive)
    assert (ev[1] > 0).any() and len(set(ev[1].flatten().tolist())) > 2          # the fixture has sales to count, in several buckets
    off = torch.tensor([T - 3 * DAY - 7, T - 40 * DAY + 11, T - 200 * DAY])     # between grid dates: the age is still exact; the sales are the last whole cell's
    (ea, _), ealive = exact._times(off, rows); (ga, gv), galive = grid._times(off, rows)
    assert torch.equal(ea[1], ga[1]) and torch.equal(ealive, galive)
    keys = cat.sales; at, t = keys >> 42, keys & ((1 << 42) - 1)
    for i, ref in enumerate(off.tolist()):
        k = -(-(T - ref) // (30 * DAY))                                           # the newest cell that ends at or before ref
        hi = T - k * 30 * DAY
        n = torch.tensor([((at == r) & (t >= hi - 30 * DAY) & (t < hi)).sum() for r in rows.tolist()])
        assert hi <= ref and torch.equal(gv[1][i], R.vel_of(n)), i                # never a sale at or after ref
    with torch.no_grad(): exact.m.alb_age.weight.normal_(); exact.m.alb_vel.weight.normal_()
    grid.load_state_dict(exact.state_dict())
    assert torch.allclose(grid.scored(rows), exact.scored(rows))                 # at the cutoff the two are one


def test_a_seven_day_grid_reads_the_newest_whole_week_before_the_date():
    import torch
    C = late_world(); cat = timed(C, D.Catalog(C, T))
    grid = R.CG({**R.DEFAULTS, "dim": 8, "album_age": True, "album_vel": "grid", "vel_cell_days": 7}, cat, {"overfit": True})
    rows = grid.ids; keys = cat.sales; at, t = keys >> 42, keys & ((1 << 42) - 1)
    refs = [T, T - 1, T - 3 * DAY, T - 7 * DAY, T - 10 * DAY + 5, T - 29 * DAY]
    (_, (_, gv)), _ = grid._times(torch.tensor(refs), rows)
    late = int(np.flatnonzero(cat.albums == 999)[0]) + 1
    for i, ref in enumerate(refs):
        k = -(-(T - ref) // (7 * DAY)); hi = T - k * 7 * DAY
        n = torch.tensor([((at == r) & (t >= hi - 7 * DAY) & (t < hi)).sum() for r in rows.tolist()])
        assert hi <= ref and torch.equal(gv[i], R.vel_of(n)), i
    assert gv[0][rows == late].item() == R.vel_of(torch.tensor(6)).item()     # at T: 999's six sales, all in the last week


def test_leaving_out_an_examples_own_sale_drops_a_positive_with_no_sale_before_its_date():
    import torch
    C = late_world(); cat = timed(C, D.Catalog(C, T)); late, old = (int(x) for x in cat.rows([999, 100]))
    first_late = int(cat.first[late])
    cfg = {**R.DEFAULTS, "batch": 2, "uniform": 64, "dim": 8, "album_age": True, "album_vel": "grid"}
    # Row 0's hidden cart is 999's first sale (its own purchase); row 1 is an ordinary example.
    b = {"ctx": torch.tensor([[old + 1, 0], [old + 2, 0]]), "age": torch.tensor([[15, 0], [15, 0]]), "pos": torch.tensor([late, old]),
         "hidden": torch.tensor([[late], [old]]), "ref": torch.tensor([first_late, T - 28 * DAY])}
    one = {k: v[1:] for k, v in b.items()}
    loo = R.CG({**cfg, "album_loo": True}, cat, {"overfit": True})
    torch.manual_seed(0); both = loo._loss(b)[0]; dropped = float(loo._pos_unborn)
    torch.manual_seed(0); alone = loo._loss(one)[0]
    assert torch.allclose(both, alone, atol=1e-6) and dropped == 0.5   # row 0 is left out: its positive had no sale before its date
    keep = R.CG(cfg, cat, {"overfit": True})
    keep.load_state_dict(loo.state_dict())
    torch.manual_seed(0); assert not torch.allclose(keep._loss(b)[0], alone, atol=1e-4)   # off (the default): the row is trained on, its age 0


def test_serving_ages_and_sales_count_from_the_cutoff():
    import torch
    C = late_world(); cat = timed(C, D.Catalog(C, T))
    m = R.CG({**R.DEFAULTS, "dim": 8, "album_age": True, "album_vel": True}, cat, {"overfit": True})
    with torch.no_grad(): m.m.alb_age.weight.normal_(); m.m.alb_vel.weight.normal_()
    rows = m.ids
    days = (T - cat.first[rows.numpy()]) // DAY                               # whole days
    age = np.minimum(np.floor(np.log2(days + 1)), 12).astype(int)
    keys = cat.sales; at, t = keys >> 42, keys & ((1 << 42) - 1)
    n = np.array([((at == r) & (t >= T - 30 * DAY) & (t < T)).sum() for r in rows.numpy()])
    vel = np.where(n == 0, 0, np.floor(np.log2(np.maximum(n, 1))) + 1).astype(int)
    want = m.m.items(rows) + m.m.alb_age.weight[torch.as_tensor(age)] + m.m.alb_vel.weight[torch.as_tensor(vel)]
    assert torch.allclose(m.scored(rows), want, atol=1e-6)
    late = int(np.flatnonzero(cat.albums == 999)[0]) + 1
    assert age[rows.numpy() == late][0] == 2 and vel[rows.numpy() == late][0] == 3      # six whole days old (log2 of 7), six sales in the month (4 to 7)
    plain = R.CG({**R.DEFAULTS, "dim": 8}, cat, {"overfit": True})
    assert torch.equal(plain.scored(rows), plain.m.items(rows))               # off: the album vector is its parts, as before


def test_an_aged_model_learns_a_handful_of_fans_by_heart():
    C = late_world(); cat = timed(C, D.Catalog(C, T)); fans = D.Fans(C, cat, fans=range(1, 11))
    with tempfile.TemporaryDirectory() as d:
        R.fit({"epochs": 150, "batch": 16, "uniform": 16, "lr": 0.03, "warmup": 5, "dim": 16, "log_every": 5, "hist_every": 0, "workers": 0, "keep_every": 0,
               "album_age": True, "album_vel": True}, cat, fans, {"overfit": True}, d, accelerator="cpu")
        m = pd.read_csv(os.path.join(d, "csv", "metrics.csv"))
        loss = m["train/loss"].dropna()
        assert loss.iloc[-1] < 0.1 < loss.iloc[0], (loss.iloc[0], loss.iloc[-1])
        assert m["val/masked_loss"].dropna().iloc[-1] < 0.1 and m["train/positive_first"].dropna().iloc[-1] == 1.0
        assert m["grad/album_age"].dropna().gt(0).any() and m["grad/album_vel"].dropna().gt(0).any()   # the new tables learn
        assert "train/unborn_negatives" in m


def test_k_vectors_are_fused_in_turn_without_an_album_twice():
    assert R.round_robin([np.array([1, 2, 3, 4]), np.array([1, 5, 6, 7]), np.array([2, 8, 9, 10])], 6).tolist() == [1, 5, 2, 3, 6, 8]   # two from each
    assert R.round_robin([np.array([1, 2]), np.array([1, 2])], 4).tolist() == [1, 2]                                                   # fewer than asked: what there is
    import torch
    from safetensors.torch import load_model
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat)
    cfg = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "k": 2, "heads": 2, "log_every": 2, "workers": 0, "keep_every": 0, "k_fuse": "rr"}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit(cfg, cat, fans, None, d, accelerator="cpu")
        w = os.path.join(d, "weights.safetensors")
        L = R.lists(card["config"], cat, fans, w, k=6)
        model = R.CG({**R.DEFAULTS, **card["config"], "pool": "all"}, cat, {"overfit": True}); load_model(model, w); model.eval()
        b = D.collate([D.serving(fans, i, T) for i in range(len(fans))])
        with torch.no_grad():
            u = model.m.fans(b["ctx"], b["age"]); V = model.m.items(model.ids)
            at = model.at[b["ctx"]]                                          # a pad (-1) must not clear what position 0 holds: amax, not a plain scatter
            held = torch.zeros(len(fans), len(model.ids)).scatter_reduce_(1, at.clamp(min=0), (at >= 0).float(), "amax") > 0
            drop = held | ~torch.as_tensor(cat.id_of[model.ids.numpy()] > 0)[None]
            per = [(torch.nn.functional.normalize(u[:, k], dim=-1) @ torch.nn.functional.normalize(V, dim=-1).T).masked_fill(drop, float("-inf")) for k in range(2)]
        for j, fan in enumerate(fans.fans):
            ranks = [np.array([i for i in s[j].argsort(descending=True).numpy() if np.isfinite(s[j, i].item())]) for s in per]
            want = cat.albums[model.ids.numpy()[R.round_robin(ranks, 6)] - 1]
            got = L[(L.fan == fan) & (L.cg_top > 0)].sort_values("cg_top").album.to_numpy()
            assert got.tolist() == want.tolist(), (fan, got, want)
        plain = R.lists({**card["config"], "k_fuse": "max"}, cat, fans, w, k=6)
        assert not plain[plain.cg_top > 0].sort_values(["fan", "cg_top"]).album.tolist() == L[L.cg_top > 0].sort_values(["fan", "cg_top"]).album.tolist()


def test_weight_decay_on_the_tables_alone_and_none_by_default():
    C = world(); cat = D.Catalog(C, T)
    m = R.CG({**R.DEFAULTS, "dim": 8, "depth": 1, "heads": 2}, cat, {"overfit": True})
    g = m.param_groups()
    assert [x.get("weight_decay") for x in g] == [None, None] and sum(len(x["params"]) for x in g) == len(list(m.parameters()))   # as before: the optimiser's own (0)
    w = R.CG({**R.DEFAULTS, "dim": 8, "depth": 1, "heads": 2, "wd_tables": 0.1}, cat, {"overfit": True})
    g = w.param_groups(); tables = {id(p) for p in w.m.emb.parameters()}
    assert [x.get("weight_decay") for x in g] == [None, None, 0.1] and {id(p) for p in g[2]["params"]} == tables
    assert sum(len(x["params"]) for x in g) == len(list(w.parameters())) and not tables & {id(p) for x in g[:2] for p in x["params"]}


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
